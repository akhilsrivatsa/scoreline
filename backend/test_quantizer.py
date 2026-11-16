import numpy as np
from audio_detector import DetectedGuitarNote, detect_notes_from_audio
from quantizer import (
    QuantizedBarEvent,
    quantize_detected_notes,
    seconds_to_beats,
    snap_beats_to_musical_duration,
)
from synth_guitar import (
    ANOTHER_DAY_SOLO_BEATS_PER_MINUTE,
    DEFAULT_SAMPLE_RATE,
    SyntheticNoteRecipe,
    synthesize_guitar_bar,
)


def test_seconds_to_beats_and_snap_to_musical_duration():
    assert np.isclose(seconds_to_beats(60.0 / 92.0, beats_per_minute=92.0), 1.0)
    assert snap_beats_to_musical_duration(0.74) == (0.75, ":8{d}")
    assert snap_beats_to_musical_duration(0.26) == (0.25, ":16")
    duration_beats, token = snap_beats_to_musical_duration(0.169)
    assert np.isclose(duration_beats, 1.0 / 6.0)
    assert token == ":16{tu 3}"


def test_quantize_another_day_bar_55_from_audio():
    """
    End-to-end test: synthesizes Bar 55 of Dream Theater's "Another Day" solo at 92 BPM,
    runs `detect_notes_from_audio()`, and verifies that `quantize_detected_notes()`
    recovers the exact Guitar Pro rhythm tokens (`:8{d}`, `:16`, `:8{d}`, `:8{d}`, `:8`,
    and four `:16` notes totaling 4.0 beats)!
    """
    bar_55_recipe = [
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
    bar_55_audio = synthesize_guitar_bar(bar_55_recipe, beats_per_minute=ANOTHER_DAY_SOLO_BEATS_PER_MINUTE)
    detected_notes = detect_notes_from_audio(bar_55_audio, sample_rate=DEFAULT_SAMPLE_RATE)
    quantized_events = quantize_detected_notes(
        detected_notes,
        beats_per_minute=ANOTHER_DAY_SOLO_BEATS_PER_MINUTE,
    )

    assert len(quantized_events) == 9
    assert all(not event.is_rest for event in quantized_events)

    # Verify exact AlphaTex rhythm tokens match Bar 55 of the Guitar Pro tab
    assert [event.alphatex_duration_token for event in quantized_events] == [
        ":8{d}",
        ":16",
        ":8{d}",
        ":8{d}",
        ":8",
        ":16",
        ":16",
        ":16",
        ":16",
    ]

    # Verify total bar length is exactly 4.0 beats (one full 4/4 bar)
    total_bar_beats = sum(event.duration_in_beats for event in quantized_events)
    assert np.isclose(total_bar_beats, 4.0)


def test_quantizer_inserts_rest_when_silent_gap_exists():
    # Quarter-note rest from 0.0s to 0.5s at 120 BPM, followed by a quarter note from 0.5s to 1.0s
    notes_after_rest = [
        DetectedGuitarNote(
            midi_pitch=62,
            start_seconds=0.50,
            end_seconds=1.00,
            articulation="picked",
            pick_intensity="normal",
        )
    ]
    events = quantize_detected_notes(notes_after_rest, beats_per_minute=120.0)
    assert len(events) == 2
    assert events[0] == QuantizedBarEvent(
        is_rest=True,
        start_beat=0.0,
        duration_in_beats=1.0,
        alphatex_duration_token=":4",
        detected_note=None,
    )
    assert events[1].is_rest is False
    assert events[1].start_beat == 1.0
    assert events[1].alphatex_duration_token == ":4"
