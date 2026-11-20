from dataclasses import asdict
import io
from typing import Literal
import wave
from fastapi import FastAPI, File, Form, UploadFile
from fastapi.middleware.cors import CORSMiddleware
import numpy as np
from pydantic import BaseModel

from alphatex import (
    FormattedBarVariation,
    assemble_full_score_alphatex,
    format_all_bar_variations_to_alphatex,
)
from audio_detector import DEFAULT_SAMPLE_RATE, detect_notes_from_audio
from guitar import generate_bar_fretboard_variations
from quantizer import quantize_detected_notes
from synth_guitar import (
    ANOTHER_DAY_SOLO_BEATS_PER_MINUTE,
    SyntheticNoteRecipe,
    synthesize_guitar_bar,
)
from voice_commands import VoiceSessionState, apply_voice_command

app = FastAPI(title="Scoreline Guitar API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class SimulateBarRequest(BaseModel):
    preset_name: Literal["another_day_bar_55", "another_day_bar_57_shred"] = "another_day_bar_55"
    beats_per_minute: float = ANOTHER_DAY_SOLO_BEATS_PER_MINUTE


class BarVariationPayload(BaseModel):
    option_number: int
    start_fret: int
    start_string: int
    alphatex_bar: str


class VoiceCommandRequest(BaseModel):
    spoken_transcript: str
    committed_bars_alphatex: list[str] = []
    active_bar_variations: list[BarVariationPayload] = []
    selected_option_number: int = 1
    beats_per_minute: float = ANOTHER_DAY_SOLO_BEATS_PER_MINUTE


def run_audio_to_bar_variations_pipeline(
    audio_waveform: np.ndarray,
    sample_rate: int,
    beats_per_minute: float,
    latency_offset_milliseconds: float = 0.0,
) -> list[FormattedBarVariation]:
    """
    What it does:
        Runs the complete 4-stage Scoreline guitar transcription pipeline on a 1-bar
        audio waveform:
        1. `detect_notes_from_audio()`: Detects pitches, start/end times, pick intensity,
           hammer-ons/pull-offs, slides, vibrato, and bends.
        2. `quantize_detected_notes()`: Snaps timestamps onto the metronome beat grid.
        3. `generate_bar_fretboard_variations()`: Solves the 3-5 playable `(string, fret)`
           variations across the 24-fret guitar neck.
        4. `format_all_bar_variations_to_alphatex()`: Formats each variation into AlphaTex.

    Inputs:
        - audio_waveform (np.ndarray): 1D `float32` array of guitar audio samples.
        - sample_rate (int): Audio sample rate in Hz (e.g., 22,050 Hz).
        - beats_per_minute (float): Metronome tempo in BPM (e.g., 92.0 BPM).
        - latency_offset_milliseconds (float): Optional microphone latency offset in ms.

    Outputs:
        - list[FormattedBarVariation]: Array of 3-5 playable fretboard variations with AlphaTex.

    Use Cases:
        - Shared pipeline called by both `POST /api/analyze-bar` (live microphone audio)
          and `POST /api/simulate-bar` (synthetic test guitar audio).

    Example:
        Input:
            variations = run_audio_to_bar_variations_pipeline(bar_55_audio, 22050, 92.0)
        Output:
            [FormattedBarVariation(option_number=1, start_fret=7, ...), FormattedBarVariation(option_number=2, start_fret=12, ...)]
    """
    detected_notes = detect_notes_from_audio(audio_waveform, sample_rate=sample_rate)
    if not detected_notes:
        return []

    quantized_events = quantize_detected_notes(
        detected_notes=detected_notes,
        beats_per_minute=beats_per_minute,
        latency_offset_milliseconds=latency_offset_milliseconds,
    )
    fretboard_variations = generate_bar_fretboard_variations(detected_notes)
    return format_all_bar_variations_to_alphatex(quantized_events, fretboard_variations)


def decode_wav_bytes_to_float32_mono(wav_bytes: bytes) -> tuple[np.ndarray, int]:
    """
    What it does:
        Decodes raw `.wav` file bytes (16-bit PCM mono or stereo) into a normalized
        1D `float32` NumPy audio array in `[-1.0, 1.0]` and returns its sample rate.

    Inputs:
        - wav_bytes (bytes): Raw binary contents of a `.wav` audio recording.

    Outputs:
        - tuple[np.ndarray, int]: `(audio_waveform_float32, sample_rate_hertz)`.

    Use Cases:
        - Converts the 1-bar `.wav` uploaded by the browser microphone into a NumPy array
          for `run_audio_to_bar_variations_pipeline()`.

    Example:
        Input:
            waveform, sample_rate = decode_wav_bytes_to_float32_mono(uploaded_wav_bytes)
        Output:
            (array([0.0, 0.12, -0.08, ...], dtype=float32), 22050)
    """
    with wave.open(io.BytesIO(wav_bytes), "rb") as wav_file:
        channel_count = wav_file.getnchannels()
        sample_rate_hertz = wav_file.getframerate()
        frame_count = wav_file.getnframes()
        raw_pcm_bytes = wav_file.readframes(frame_count)

    int16_samples = np.frombuffer(raw_pcm_bytes, dtype=np.int16).astype(np.float32) / 32768.0
    if channel_count > 1:
        int16_samples = int16_samples.reshape(-1, channel_count).mean(axis=1)
    return int16_samples, sample_rate_hertz


def build_preset_recipe(
    preset_name: Literal["another_day_bar_55", "another_day_bar_57_shred"],
) -> list[SyntheticNoteRecipe]:
    """
    What it does:
        Returns the `SyntheticNoteRecipe` list for one of our built-in Dream Theater
        "Another Day" solo test bars (`bar_55` melodic bends/slide/hammer-ons, or
        `bar_57_shred` 15-note ascending 3-note-per-string sextuplet run).

    Inputs:
        - preset_name (Literal["another_day_bar_55", "another_day_bar_57_shred"]): Name of the test bar preset.

    Outputs:
        - list[SyntheticNoteRecipe]: Note recipes for `synthesize_guitar_bar()`.

    Use Cases:
        - Powers `POST /api/simulate-bar` so the user can test the entire UI and voice
          selection flow without holding a guitar.

    Example:
        Input:
            build_preset_recipe("another_day_bar_55")
        Output:
            [SyntheticNoteRecipe(string_number=2, fret_number=12, duration_in_beats=0.75, ...), ...]
    """
    if preset_name == "another_day_bar_57_shred":
        triplet_beats = 1.0 / 6.0
        return [
            SyntheticNoteRecipe(string_number=5, fret_number=13, duration_in_beats=triplet_beats, articulation="picked"),
            SyntheticNoteRecipe(string_number=5, fret_number=14, duration_in_beats=triplet_beats, articulation="hammer_on", pick_intensity="none"),
            SyntheticNoteRecipe(string_number=5, fret_number=16, duration_in_beats=triplet_beats, articulation="hammer_on", pick_intensity="none"),
            SyntheticNoteRecipe(string_number=4, fret_number=13, duration_in_beats=triplet_beats, articulation="picked"),
            SyntheticNoteRecipe(string_number=4, fret_number=15, duration_in_beats=triplet_beats, articulation="hammer_on", pick_intensity="none"),
            SyntheticNoteRecipe(string_number=4, fret_number=16, duration_in_beats=triplet_beats, articulation="hammer_on", pick_intensity="none"),
            SyntheticNoteRecipe(string_number=3, fret_number=14, duration_in_beats=triplet_beats, articulation="picked"),
            SyntheticNoteRecipe(string_number=3, fret_number=16, duration_in_beats=triplet_beats, articulation="hammer_on", pick_intensity="none"),
            SyntheticNoteRecipe(string_number=3, fret_number=18, duration_in_beats=triplet_beats, articulation="hammer_on", pick_intensity="none"),
            SyntheticNoteRecipe(string_number=2, fret_number=16, duration_in_beats=triplet_beats, articulation="picked"),
            SyntheticNoteRecipe(string_number=2, fret_number=17, duration_in_beats=triplet_beats, articulation="hammer_on", pick_intensity="none"),
            SyntheticNoteRecipe(string_number=2, fret_number=19, duration_in_beats=triplet_beats, articulation="hammer_on", pick_intensity="none"),
            SyntheticNoteRecipe(string_number=1, fret_number=16, duration_in_beats=triplet_beats, articulation="picked"),
            SyntheticNoteRecipe(string_number=1, fret_number=18, duration_in_beats=triplet_beats, articulation="hammer_on", pick_intensity="none"),
            SyntheticNoteRecipe(string_number=1, fret_number=19, duration_in_beats=triplet_beats, articulation="hammer_on", pick_intensity="none"),
        ]

    return [
        SyntheticNoteRecipe(string_number=2, fret_number=12, duration_in_beats=0.75, articulation="bend", pick_intensity="accent", bend_semitones=2.0),
        SyntheticNoteRecipe(string_number=2, fret_number=12, duration_in_beats=0.25, articulation="bend", pick_intensity="normal", bend_semitones=2.0),
        SyntheticNoteRecipe(string_number=2, fret_number=12, duration_in_beats=0.75, articulation="vibrato", pick_intensity="normal"),
        SyntheticNoteRecipe(string_number=3, fret_number=11, duration_in_beats=0.75, articulation="bend_and_release", pick_intensity="normal", bend_semitones=1.0),
        SyntheticNoteRecipe(string_number=3, fret_number=11, duration_in_beats=0.50, articulation="slide", pick_intensity="normal", bend_semitones=-5.0),
        SyntheticNoteRecipe(string_number=4, fret_number=8,  duration_in_beats=0.25, articulation="picked", pick_intensity="normal"),
        SyntheticNoteRecipe(string_number=4, fret_number=9,  duration_in_beats=0.25, articulation="hammer_on", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=4, fret_number=11, duration_in_beats=0.25, articulation="hammer_on", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=3, fret_number=8,  duration_in_beats=0.25, articulation="picked", pick_intensity="normal"),
    ]


@app.post("/api/simulate-bar")
def simulate_guitar_bar_endpoint(request: SimulateBarRequest) -> dict[str, object]:
    """
    What it does:
        Synthesizes a 1-bar guitar audio waveform (`another_day_bar_55` or `another_day_bar_57_shred`)
        and runs it through `run_audio_to_bar_variations_pipeline()`, returning the array
        of 3-5 playable fretboard variations in AlphaTex format.

    Inputs:
        - request (SimulateBarRequest): JSON body with `preset_name` and `beats_per_minute`.

    Outputs:
        - dict[str, object]: JSON response containing `variations` (`list[dict]`) and `beats_per_minute`.

    Use Cases:
        - Lets the user say "Simulate bar" (or click Simulate) in the frontend to test the
          entire 4-5 variation picker and AlphaTab score without picking up a guitar.

    Example:
        Input:
            POST /api/simulate-bar {"preset_name": "another_day_bar_55", "beats_per_minute": 92.0}
        Output:
            {"beats_per_minute": 92.0, "variations": [{"option_number": 1, "start_fret": 7, ...}, {"option_number": 2, "start_fret": 12, ...}]}
    """
    recipe = build_preset_recipe(request.preset_name)
    audio_waveform = synthesize_guitar_bar(recipe, beats_per_minute=request.beats_per_minute)
    variations = run_audio_to_bar_variations_pipeline(
        audio_waveform=audio_waveform,
        sample_rate=DEFAULT_SAMPLE_RATE,
        beats_per_minute=request.beats_per_minute,
    )
    return {
        "beats_per_minute": request.beats_per_minute,
        "variations": [asdict(variation) for variation in variations],
    }


@app.post("/api/analyze-bar")
async def analyze_recorded_bar_endpoint(
    audio_file: UploadFile = File(...),
    beats_per_minute: float = Form(92.0),
    latency_offset_milliseconds: float = Form(30.0),
) -> dict[str, object]:
    """
    What it does:
        Accepts a 1-bar `.wav` audio upload from the guitarist's microphone, decodes it
        to `float32` PCM, and runs `run_audio_to_bar_variations_pipeline()` to return
        all 3-5 playable fretboard variations across the 24-fret neck.

    Inputs:
        - audio_file (UploadFile): Uploaded `.wav` recording of 1 guitar bar.
        - beats_per_minute (float): Metronome tempo in BPM (default 92.0).
        - latency_offset_milliseconds (float): Browser mic latency compensation (default 30.0 ms).

    Outputs:
        - dict[str, object]: JSON response with `variations` (`list[dict]`) and `beats_per_minute`.

    Use Cases:
        - Called automatically at the end of every 1-bar microphone recording in the React studio.

    Example:
        Input:
            POST /api/analyze-bar (multipart form with `audio_file=bar1.wav`, `beats_per_minute=92.0`)
        Output:
            {"beats_per_minute": 92.0, "variations": [{"option_number": 1, "start_fret": 7, ...}, ...]}
    """
    wav_bytes = await audio_file.read()
    audio_waveform, sample_rate_hertz = decode_wav_bytes_to_float32_mono(wav_bytes)
    variations = run_audio_to_bar_variations_pipeline(
        audio_waveform=audio_waveform,
        sample_rate=sample_rate_hertz,
        beats_per_minute=beats_per_minute,
        latency_offset_milliseconds=latency_offset_milliseconds,
    )
    return {
        "beats_per_minute": beats_per_minute,
        "variations": [asdict(variation) for variation in variations],
    }


@app.post("/api/voice-command")
def process_voice_command_endpoint(request: VoiceCommandRequest) -> dict[str, object]:
    """
    What it does:
        Processes a hands-free spoken command (such as *"Option 2"*, *"12th fret"*,
        *"Next bar"*, *"Undo"*, *"Record bar"*, or *"Play"*) against the current session
        state and returns the updated state plus the assembled multi-bar `full_score_alphatex`.

    Inputs:
        - request (VoiceCommandRequest): JSON body with `spoken_transcript` and current session state.

    Outputs:
        - dict[str, object]: JSON response with `action_type`, `status_message`, updated
          session fields, and `full_score_alphatex` (including a live preview of the currently
          selected active bar variation!).

    Use Cases:
        - Powers the hands-free voice loop in the React studio.

    Example:
        Input:
            POST /api/voice-command {"spoken_transcript": "12th fret", "active_bar_variations": [...]}
        Output:
            {"action_type": "select_variation", "selected_option_number": 2, "status_message": "Selected Option 2...", "full_score_alphatex": "..."}
    """
    domain_variations = [
        FormattedBarVariation(
            option_number=item.option_number,
            start_fret=item.start_fret,
            start_string=item.start_string,
            alphatex_bar=item.alphatex_bar,
        )
        for item in request.active_bar_variations
    ]
    current_state = VoiceSessionState(
        committed_bars_alphatex=request.committed_bars_alphatex,
        active_bar_variations=domain_variations,
        selected_option_number=request.selected_option_number,
        beats_per_minute=request.beats_per_minute,
    )
    command_result = apply_voice_command(request.spoken_transcript, current_state)
    updated_state = command_result.updated_state

    # Build full score preview: committed bars + currently highlighted active bar variation (if any)
    preview_bars = list(updated_state.committed_bars_alphatex)
    if updated_state.active_bar_variations:
        active_choice = next(
            (
                v
                for v in updated_state.active_bar_variations
                if v.option_number == updated_state.selected_option_number
            ),
            updated_state.active_bar_variations[0],
        )
        preview_bars.append(active_choice.alphatex_bar)

    full_score_alphatex = assemble_full_score_alphatex(
        bars_alphatex=preview_bars,
        beats_per_minute=updated_state.beats_per_minute,
    )

    return {
        "action_type": command_result.action_type,
        "status_message": command_result.status_message,
        "committed_bars_alphatex": updated_state.committed_bars_alphatex,
        "active_bar_variations": [asdict(v) for v in updated_state.active_bar_variations],
        "selected_option_number": updated_state.selected_option_number,
        "beats_per_minute": updated_state.beats_per_minute,
        "full_score_alphatex": full_score_alphatex,
    }
