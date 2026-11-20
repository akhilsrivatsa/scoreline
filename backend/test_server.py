import io
import wave
from fastapi.testclient import TestClient
import numpy as np

from server import app
from synth_guitar import (
    ANOTHER_DAY_SOLO_BEATS_PER_MINUTE,
    DEFAULT_SAMPLE_RATE,
    SyntheticNoteRecipe,
    synthesize_guitar_bar,
)

client = TestClient(app)


def test_simulate_bar_and_voice_command_flow():
    """
    Tests the complete API flow:
    1. POST `/api/simulate-bar` for Bar 55 of "Another Day" -> returns fretboard variations.
    2. POST `/api/voice-command` with "12th fret" -> selects the 12th-fret variation (Option 2).
    3. POST `/api/voice-command` with "Next bar" -> locks Option 2 into `committed_bars_alphatex`.
    """
    simulate_response = client.post(
        "/api/simulate-bar",
        json={"preset_name": "another_day_bar_55", "beats_per_minute": 92.0},
    )
    assert simulate_response.status_code == 200
    simulate_data = simulate_response.json()
    variations = simulate_data["variations"]
    assert len(variations) >= 2

    # 2. Voice command: "12th fret"
    select_response = client.post(
        "/api/voice-command",
        json={
            "spoken_transcript": "12th fret",
            "committed_bars_alphatex": [],
            "active_bar_variations": variations,
            "selected_option_number": 1,
            "beats_per_minute": 92.0,
        },
    )
    assert select_response.status_code == 200
    select_data = select_response.json()
    assert select_data["action_type"] == "select_variation"
    selected_option_number = select_data["selected_option_number"]
    chosen_variation = next(v for v in variations if v["option_number"] == selected_option_number)
    assert chosen_variation["start_fret"] == 12

    # 3. Voice command: "Next bar" -> locks in Bar 1
    commit_response = client.post(
        "/api/voice-command",
        json={
            "spoken_transcript": "Next bar",
            "committed_bars_alphatex": select_data["committed_bars_alphatex"],
            "active_bar_variations": select_data["active_bar_variations"],
            "selected_option_number": selected_option_number,
            "beats_per_minute": 92.0,
        },
    )
    assert commit_response.status_code == 200
    commit_data = commit_response.json()
    assert commit_data["action_type"] == "commit_bar"
    assert len(commit_data["committed_bars_alphatex"]) == 1
    assert "12.2{d ac b (0 4)}" in commit_data["full_score_alphatex"]


def test_analyze_recorded_wav_upload_endpoint():
    # Synthesize a short 2-note bar, encode as 16-bit PCM WAV bytes, and upload to /api/analyze-bar
    short_bar_recipe = [
        SyntheticNoteRecipe(string_number=4, fret_number=8, duration_in_beats=0.50, articulation="picked"),
        SyntheticNoteRecipe(string_number=4, fret_number=9, duration_in_beats=0.50, articulation="hammer_on", pick_intensity="none"),
    ]
    audio_waveform = synthesize_guitar_bar(short_bar_recipe, beats_per_minute=ANOTHER_DAY_SOLO_BEATS_PER_MINUTE)
    pcm16_samples = (np.clip(audio_waveform, -1.0, 1.0) * 32767).astype(np.int16)

    wav_buffer = io.BytesIO()
    with wave.open(wav_buffer, "wb") as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(DEFAULT_SAMPLE_RATE)
        wav_file.writeframes(pcm16_samples.tobytes())
    wav_buffer.seek(0)

    upload_response = client.post(
        "/api/analyze-bar",
        files={"audio_file": ("bar1.wav", wav_buffer.read(), "audio/wav")},
        data={"beats_per_minute": "92.0", "latency_offset_milliseconds": "0.0"},
    )
    assert upload_response.status_code == 200
    upload_data = upload_response.json()
    assert len(upload_data["variations"]) >= 2
