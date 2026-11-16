from dataclasses import dataclass
from typing import Literal
import numpy as np

DEFAULT_SAMPLE_RATE = 22050
ANOTHER_DAY_SOLO_BEATS_PER_MINUTE = 92.0

# Standard 6-string guitar open-string MIDI pitches ordered from String 1 (High E) to String 6 (Low E)
STANDARD_GUITAR_OPEN_STRING_MIDI: dict[int, int] = {
    1: 64,  # String 1: High E (E4)
    2: 59,  # String 2: B (B3)
    3: 55,  # String 3: G (G3)
    4: 50,  # String 4: D (D3)
    5: 45,  # String 5: A (A2)
    6: 40,  # String 6: Low E (E2)
}

ArticulationType = Literal[
    "picked",
    "hammer_on",
    "pull_off",
    "slide",
    "bend",
    "bend_and_release",
    "bend_vibrato",
    "vibrato",
]
PickIntensity = Literal["none", "soft", "normal", "accent"]

PICK_INTENSITY_TO_GAIN: dict[PickIntensity, float] = {
    "none": 0.72,    # Legato (hammer-on / pull-off) sustains strong lead tone without a pick spike
    "soft": 0.45,
    "normal": 0.78,
    "accent": 1.00,
}


@dataclass(frozen=True)
class SyntheticNoteRecipe:
    """
    Recipe for a single guitar note in our synthetic test audio generator,
    written directly in guitar tab coordinates (`string_number`, `fret_number`)
    and musical beat durations (`duration_in_beats`).

    Fields:
        - string_number (int): Guitar string from 1 (High E) to 6 (Low E).
        - fret_number (int): Fret number from 0 (open string) to 24.
        - duration_in_beats (float): Rhythmic length of the note in quarter-note beats:
            * 1.0 = quarter note
            * 0.75 = dotted eighth note
            * 0.5 = eighth note
            * 0.25 = sixteenth note
            * 1.0 / 6.0 = sixteenth-note triplet (sextuplet, 6 notes per beat)
        - articulation (ArticulationType):
            * "picked": Normal picked note with a pick attack transient
            * "hammer_on" / "pull_off": Smooth legato transition without a pick attack
            * "slide": Smooth pitch glide across frets
            * "bend": Smooth S-curve bend up to `+bend_semitones` and hold
            * "bend_and_release": Smooth S-curve bend up to `+bend_semitones`, hold, and release back to base fret
            * "bend_vibrato": Smooth S-curve bend up to `+bend_semitones` with expressive vibrato at the top
            * "vibrato": Fretted note with delayed, upward-only guitar string vibrato
        - pick_intensity (PickIntensity): "none", "soft", "normal", or "accent".
        - bend_semitones (float): Semitones to bend or slide (e.g., 2.0 = full bend, 1.0 = half bend, -5.0 = slide down 5 frets).
        - rest_beats_before (float): Optional silent beats (rest) before this note starts (default 0.0).
    """
    string_number: int
    fret_number: int
    duration_in_beats: float
    articulation: ArticulationType = "picked"
    pick_intensity: PickIntensity = "normal"
    bend_semitones: float = 0.0
    rest_beats_before: float = 0.0


def beats_to_seconds(duration_in_beats: float, beats_per_minute: float) -> float:
    """
    What it does:
        Converts a musical duration measured in quarter-note beats into exact wall-clock
        time in seconds at the given metronome tempo (`beats_per_minute`).

    Inputs:
        - duration_in_beats (float): Number of quarter-note beats (e.g., 1.0 for a quarter note,
          0.25 for a 16th note, 1.0/6.0 for a 16th-note triplet).
        - beats_per_minute (float): Metronome tempo in BPM (e.g., 92.0 for Dream Theater's "Another Day").

    Outputs:
        - float: Exact duration in seconds (`duration_in_beats * (60.0 / beats_per_minute)`).

    Use Cases:
        - Translates Guitar Pro rhythm notation (quarter, 8th, 16th, triplets) into exact
          audio sample timestamps locked to the metronome.

    Example:
        Input:
            beats_to_seconds(duration_in_beats=1.0, beats_per_minute=92.0)   # 1 quarter-note beat at 92 BPM
            beats_to_seconds(duration_in_beats=0.25, beats_per_minute=120.0) # 1 sixteenth note at 120 BPM
        Output:
            0.6521739130434783
            0.125
    """
    if beats_per_minute <= 0:
        raise ValueError(f"beats_per_minute must be positive, got {beats_per_minute}.")
    seconds_per_beat = 60.0 / beats_per_minute
    return duration_in_beats * seconds_per_beat


def string_and_fret_to_midi(
    string_number: int,
    fret_number: int,
    open_string_midi_tuning: dict[int, int] = STANDARD_GUITAR_OPEN_STRING_MIDI,
) -> int:
    """
    What it does:
        Converts a guitar tab position (`string_number` and `fret_number`) into its
        exact MIDI note number by adding `fret_number` to the open string's MIDI pitch.

    Inputs:
        - string_number (int): Guitar string number from 1 (High E) to 6 (Low E).
        - fret_number (int): Fret number on the neck from 0 (open string) to 24.
        - open_string_midi_tuning (dict[int, int]): Mapping from string number to open
          string MIDI pitch (defaults to standard tuning E-A-D-G-B-E).

    Outputs:
        - int: The resulting MIDI note number (e.g., String 3 Fret 18 -> 55 + 18 = 73).

    Use Cases:
        - Lets us write test tabs directly from Guitar Pro screenshots using `(string_number, fret_number)`
          without doing manual note-name or MIDI mental math.

    Example:
        Input:
            string_and_fret_to_midi(string_number=3, fret_number=7)   # G string, 7th fret (D4)
            string_and_fret_to_midi(string_number=1, fret_number=21)  # High E string, 21st fret (C#6)
        Output:
            62
            85
    """
    if string_number not in open_string_midi_tuning:
        raise ValueError(f"Invalid string_number {string_number}. Expected 1 through 6.")
    if not (0 <= fret_number <= 24):
        raise ValueError(f"Invalid fret_number {fret_number}. Expected 0 through 24.")
    return open_string_midi_tuning[string_number] + fret_number


def midi_to_hertz(midi_pitch: float | np.ndarray) -> float | np.ndarray:
    """
    What it does:
        Converts a MIDI note number (or array of fractional MIDI numbers during a bend)
        into its physical sound wave frequency in Hertz (cycles per second) using standard
        12-tone equal temperament tuned to A4 (MIDI 69) = 440 Hertz.

    Inputs:
        - midi_pitch (float | np.ndarray): Single MIDI note number (e.g., 69) or a NumPy array
          of fractional MIDI pitches over time (e.g., [62.0, 62.5, 63.0, 64.0] during a bend).

    Outputs:
        - float | np.ndarray: Frequency in Hertz matching the input shape.

    Use Cases:
        - Used by `synthesize_guitar_bar()` to know what frequency to oscillate the guitar
          string wave at for any given fret or continuous string bend.

    Example:
        Input:
            midi_to_hertz(69)
            midi_to_hertz(40)  # Open Low E string (String 6, Fret 0)
        Output:
            440.0
            82.4068892282175
    """
    return 440.0 * (2.0 ** ((np.asarray(midi_pitch) - 69.0) / 12.0))


def build_note_pitch_curve_in_midi(
    note: SyntheticNoteRecipe,
    base_midi_pitch: int,
    time_in_seconds: np.ndarray,
    note_duration_seconds: float,
) -> np.ndarray:
    """
    What it does:
        Constructs the sample-by-sample MIDI pitch contour for a single guitar note,
        modeling realistic guitar finger physics:
        - `"bend"`: Smooth cosine S-curve ramp up to `+bend_semitones` and hold.
        - `"bend_and_release"`: Smooth cosine S-curve up to `+bend_semitones`, brief hold at
          the peak, and smooth cosine release back down to the starting fret.
        - `"bend_vibrato"`: Smooth cosine S-curve up to `+bend_semitones`, followed by
          expressive rock vibrato oscillating at the top of the bend.
        - `"slide"`: Smooth glide across frets over the middle of the note.
        - `"vibrato"`: Upward-only pitch modulation (`0.0` to `+0.30` semitones at 5.8 Hertz)
          that eases in gradually over the first 100ms, just like a real fretted string.

    Inputs:
        - note (SyntheticNoteRecipe): The note recipe containing `articulation` and `bend_semitones`.
        - base_midi_pitch (int): Starting MIDI note number of `(string_number, fret_number)`.
        - time_in_seconds (np.ndarray): Array of timestamps in seconds from `0.0` to `note_duration_seconds`.
        - note_duration_seconds (float): Total duration of the note in seconds.

    Outputs:
        - np.ndarray: Array of instantaneous MIDI pitches matching the length of `time_in_seconds`.

    Use Cases:
        - Called by `synthesize_guitar_bar()` to give bends, releases, slides, and vibratos
          natural human pitch contours instead of robotic step/linear jumps.

    Example:
        Input:
            note = SyntheticNoteRecipe(string_number=2, fret_number=11, duration_in_beats=1.5, articulation="bend_and_release", bend_semitones=2.0)
            curve = build_note_pitch_curve_in_midi(note, base_midi_pitch=70, time_in_seconds=np.linspace(0, 1.0, 5), note_duration_seconds=1.0)
        Output:
            array([70.0, 71.3, 72.0, 71.1, 70.0])  # Rises smoothly from 70 to 72 and releases back to 70
    """
    pitch_curve_in_midi = np.full(len(time_in_seconds), float(base_midi_pitch), dtype=np.float64)
    normalized_progress = time_in_seconds / max(note_duration_seconds, 1e-6)

    if note.articulation == "bend" and note.bend_semitones != 0.0:
        # Smooth S-curve bend up over 10%..55% of the note, then hold steady at target pitch
        upward_linear_progress = np.clip((normalized_progress - 0.08) / 0.45, 0.0, 1.0)
        smooth_s_curve = 0.5 * (1.0 - np.cos(np.pi * upward_linear_progress))
        pitch_curve_in_midi += note.bend_semitones * smooth_s_curve

    elif note.articulation == "bend_and_release" and note.bend_semitones != 0.0:
        # Smooth S-curve up (8%..42%), hold at peak (42%..58%), smooth S-curve release down (58%..92%)
        upward_progress = np.clip((normalized_progress - 0.08) / 0.34, 0.0, 1.0)
        downward_progress = np.clip((normalized_progress - 0.58) / 0.34, 0.0, 1.0)
        upward_s_curve = 0.5 * (1.0 - np.cos(np.pi * upward_progress))
        downward_s_curve = 0.5 * (1.0 - np.cos(np.pi * downward_progress))
        pitch_curve_in_midi += note.bend_semitones * (upward_s_curve - downward_s_curve)

    elif note.articulation == "bend_vibrato" and note.bend_semitones != 0.0:
        # Smooth S-curve up (6%..35%), then add wide rock vibrato at the top of the held bend
        upward_progress = np.clip((normalized_progress - 0.06) / 0.29, 0.0, 1.0)
        upward_s_curve = 0.5 * (1.0 - np.cos(np.pi * upward_progress))
        top_vibrato_fade_in = np.clip((normalized_progress - 0.35) / 0.15, 0.0, 1.0)
        top_vibrato_semitones = (
            0.32
            * top_vibrato_fade_in
            * 0.5
            * (1.0 - np.cos(2.0 * np.pi * 5.8 * time_in_seconds))
        )
        pitch_curve_in_midi += note.bend_semitones * upward_s_curve + top_vibrato_semitones

    elif note.articulation == "slide" and note.bend_semitones != 0.0:
        # Hold starting fret until 35% of note, then glide quickly across frets
        slide_progress = np.clip((normalized_progress - 0.35) / 0.35, 0.0, 1.0)
        smooth_slide_curve = 0.5 * (1.0 - np.cos(np.pi * slide_progress))
        pitch_curve_in_midi += note.bend_semitones * smooth_slide_curve

    elif note.articulation == "vibrato":
        # Guitar string vibrato only bends upward above the fret (0.0 to +0.30 semitones) and eases in over 100ms
        vibrato_fade_in = np.minimum(1.0, time_in_seconds / 0.10)
        upward_only_vibrato_wave = 0.5 * (1.0 - np.cos(2.0 * np.pi * 5.8 * time_in_seconds))
        pitch_curve_in_midi += 0.30 * vibrato_fade_in * upward_only_vibrato_wave

    return pitch_curve_in_midi


def synthesize_guitar_bar(
    notes: list[SyntheticNoteRecipe],
    beats_per_minute: float = ANOTHER_DAY_SOLO_BEATS_PER_MINUTE,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
) -> np.ndarray:
    """
    What it does:
        Acts as a "virtual test guitarist" that plays a sequence of `SyntheticNoteRecipe`
        notes locked to a metronome tempo (`beats_per_minute`) and returns the resulting
        guitar audio waveform (`float32` PCM samples):
        1. Advances a beat cursor (`current_beat_position`) through the notes and converts
           each note's start beat and `duration_in_beats` into exact seconds.
        2. Calls `build_note_pitch_curve_in_midi()` for realistic S-curve bends,
           bend-and-releases, slides, and upward-only guitar vibrato.
        3. Preserves continuous wave phase (`running_phase_in_radians`) across legato notes
           so hammer-ons, pull-offs, and slides sound like one continuously vibrating string.
        4. Uses a sustained electric lead guitar envelope (so held notes stay rich and full)
           and adds a 12-millisecond high-frequency (4,500 Hertz) pick-scrape burst ONLY on
           `"picked"` / bent notes—omitting the pick click on `"hammer_on"` and `"pull_off"` notes.

    Inputs:
        - notes (list[SyntheticNoteRecipe]): Sequential guitar tab notes with their
          `string_number`, `fret_number`, `duration_in_beats`, and `articulation`.
        - beats_per_minute (float): Metronome tempo in BPM (default 92.0 BPM for "Another Day").
        - sample_rate (int): Audio samples per second (default 22,050 samples per second).

    Outputs:
        - np.ndarray: 1D NumPy array of `float32` audio samples in the range [-1.0, 1.0]
          spanning the exact total beat duration of the passage.

    Use Cases:
        - Automated `pytest` testing of `audio_detector.py` and `quantizer.py` with real
          BPM-locked Guitar Pro passages (such as John Petrucci's "Another Day" solo).

    Example:
        Input:
            notes = [
                SyntheticNoteRecipe(string_number=4, fret_number=8, duration_in_beats=0.25, articulation="picked"),
                SyntheticNoteRecipe(string_number=4, fret_number=9, duration_in_beats=0.25, articulation="hammer_on", pick_intensity="none"),
            ]
            audio_waveform = synthesize_guitar_bar(notes, beats_per_minute=120.0, sample_rate=22050)
        Output:
            np.ndarray(shape=(5512,), dtype=float32)
    """
    total_beats = sum(note.rest_beats_before + note.duration_in_beats for note in notes)
    total_duration_seconds = beats_to_seconds(total_beats, beats_per_minute)
    total_sample_count = max(1, int(round(total_duration_seconds * sample_rate)))

    audio_waveform = np.zeros(total_sample_count, dtype=np.float32)
    random_number_generator = np.random.default_rng(seed=42)

    current_beat_position = 0.0
    running_phase_in_radians = 0.0

    for note in notes:
        if note.rest_beats_before > 0:
            current_beat_position += note.rest_beats_before
            running_phase_in_radians = 0.0

        note_start_seconds = beats_to_seconds(current_beat_position, beats_per_minute)
        note_duration_seconds = beats_to_seconds(note.duration_in_beats, beats_per_minute)
        current_beat_position += note.duration_in_beats

        base_midi_pitch = string_and_fret_to_midi(note.string_number, note.fret_number)
        start_sample_index = max(0, int(round(note_start_seconds * sample_rate)))
        end_sample_index = min(
            total_sample_count,
            int(round((note_start_seconds + note_duration_seconds) * sample_rate)),
        )
        note_sample_count = end_sample_index - start_sample_index
        if note_sample_count <= 0:
            continue

        time_in_seconds = np.arange(note_sample_count, dtype=np.float64) / sample_rate

        # 1. Build realistic guitar pitch curve (S-curve bends, bend-and-release, upward vibrato)
        pitch_curve_in_midi = build_note_pitch_curve_in_midi(
            note=note,
            base_midi_pitch=base_midi_pitch,
            time_in_seconds=time_in_seconds,
            note_duration_seconds=note_duration_seconds,
        )

        # 2. Convert instantaneous frequency (Hertz) to continuous phase angle (radians)
        frequencies_in_hertz = midi_to_hertz(pitch_curve_in_midi)
        phase_in_radians = (
            running_phase_in_radians
            + 2.0 * np.pi * np.cumsum(frequencies_in_hertz) / sample_rate
        )
        running_phase_in_radians = float(phase_in_radians[-1] % (2.0 * np.pi))

        # 3. Plucked guitar harmonic series (fundamental + 2nd, 3rd, 4th harmonics)
        harmonic_waveform = (
            1.00 * np.sin(phase_in_radians)
            + 0.45 * np.sin(2.0 * phase_in_radians)
            + 0.22 * np.sin(3.0 * phase_in_radians)
            + 0.10 * np.sin(4.0 * phase_in_radians)
        )

        # 4. Sustained electric lead guitar envelope (keeps 65% sustain floor instead of dying out)
        is_legato_note = note.articulation in ("hammer_on", "pull_off")
        amplitude_gain = PICK_INTENSITY_TO_GAIN["none" if is_legato_note else note.pick_intensity]

        attack_duration_seconds = 0.002 if not is_legato_note else 0.001
        attack_envelope = np.minimum(1.0, time_in_seconds / attack_duration_seconds)
        sustain_decay_envelope = 0.65 + 0.35 * np.exp(-2.0 * time_in_seconds / max(note_duration_seconds, 0.25))

        # Tiny 3ms release taper at the very end of the note to prevent audio clicks
        release_taper_samples = min(note_sample_count // 4, max(1, int(0.003 * sample_rate)))
        release_envelope = np.ones(note_sample_count, dtype=np.float64)
        release_envelope[-release_taper_samples:] = np.linspace(1.0, 0.85, release_taper_samples)

        note_signal = amplitude_gain * attack_envelope * sustain_decay_envelope * release_envelope * harmonic_waveform

        # Add high-frequency pick-scrape burst (4,500 Hertz) on the first 12ms of picked notes
        if not is_legato_note:
            pick_click_sample_count = min(note_sample_count, int(0.012 * sample_rate))
            click_time_in_seconds = time_in_seconds[:pick_click_sample_count]
            pick_click_burst = (
                amplitude_gain
                * 0.35
                * np.exp(-click_time_in_seconds / 0.003)
                * np.sin(2.0 * np.pi * 4500.0 * click_time_in_seconds)
                * (0.6 + 0.4 * random_number_generator.standard_normal(pick_click_sample_count))
            )
            note_signal[:pick_click_sample_count] += pick_click_burst

        audio_waveform[start_sample_index:end_sample_index] += note_signal.astype(np.float32)

    # Normalize only if clipping (> 1.0) would occur so relative pick dynamics stay intact
    peak_amplitude = float(np.max(np.abs(audio_waveform)))
    if peak_amplitude > 1.0:
        audio_waveform /= peak_amplitude
    return audio_waveform
