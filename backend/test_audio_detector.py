from audio_detector import detect_notes_from_audio, estimate_frame_pitch_in_midi, hertz_to_midi
from synth_guitar import (
    ANOTHER_DAY_SOLO_BEATS_PER_MINUTE,
    DEFAULT_SAMPLE_RATE,
    SyntheticNoteRecipe,
    string_and_fret_to_midi,
    synthesize_guitar_bar,
)
import numpy as np


def test_hertz_to_midi_and_frame_pitch_estimator():
    assert np.isclose(hertz_to_midi(440.0), 69.0)
    time_in_seconds = np.arange(1024, dtype=np.float64) / DEFAULT_SAMPLE_RATE
    # Synthesize A4 (440 Hz) with strong 2nd harmonic to verify no +12 fret octave jump
    guitar_frame = np.sin(2.0 * np.pi * 440.0 * time_in_seconds) + 0.6 * np.sin(
        2.0 * np.pi * 880.0 * time_in_seconds
    )
    detected_midi = estimate_frame_pitch_in_midi(guitar_frame, sample_rate=DEFAULT_SAMPLE_RATE)
    assert np.isclose(detected_midi, 69.0, atol=0.1)


def test_detect_notes_on_another_day_bar_55():
    """
    Synthesizes Bar 55 of Dream Theater's "Another Day" solo at 92 BPM and verifies
    that `detect_notes_from_audio()` accurately recovers all 9 notes, their MIDI pitches,
    their bends (+2.0 full bends, +1.0 half bend), the -5.0 fret slide, vibrato, and
    the 8 -> 9 -> 11 hammer-on phrase!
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

    expected_midi_pitches = [
        string_and_fret_to_midi(note.string_number, note.fret_number) for note in bar_55_recipe
    ]
    assert [note.midi_pitch for note in detected_notes] == expected_midi_pitches

    # Check articulations: 2 full bends, 1 vibrato, 1 half-bend, 1 slide, then picked -> hammer_on -> hammer_on -> picked
    assert [note.articulation for note in detected_notes] == [
        "bend",
        "bend",
        "vibrato",
        "bend",
        "slide",
        "picked",
        "hammer_on",
        "hammer_on",
        "picked",
    ]

    # Check detected bend and slide semitone distances
    assert [note.bend_semitones for note in detected_notes] == [
        2.0,
        2.0,
        0.0,
        1.0,
        -5.0,
        0.0,
        0.0,
        0.0,
        0.0,
    ]

    # Check pick intensities (first note is accented, hammer-ons have "none")
    assert detected_notes[0].pick_intensity == "accent"
    assert detected_notes[6].pick_intensity == "none"
    assert detected_notes[7].pick_intensity == "none"


def test_detect_notes_on_another_day_bar_57_shred_run_and_bar_58_bends():
    """
    Synthesizes the fast 15-note ascending 3-note-per-string sextuplet shred run from Bar 57
    followed by Bar 58's High-E Fret 21 full bends at 92 BPM, and verifies that
    `detect_notes_from_audio()` recovers all 16 notes and their picked vs. hammer-on articulations.
    """
    sixteenth_triplet_beats = 1.0 / 6.0
    shred_and_bend_recipe = [
        # String 5 (A): 13 (picked) -> 14 (hammer_on) -> 16 (hammer_on)
        SyntheticNoteRecipe(string_number=5, fret_number=13, duration_in_beats=sixteenth_triplet_beats, articulation="picked"),
        SyntheticNoteRecipe(string_number=5, fret_number=14, duration_in_beats=sixteenth_triplet_beats, articulation="hammer_on", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=5, fret_number=16, duration_in_beats=sixteenth_triplet_beats, articulation="hammer_on", pick_intensity="none"),
        # String 4 (D): 13 (picked) -> 15 (hammer_on) -> 16 (hammer_on)
        SyntheticNoteRecipe(string_number=4, fret_number=13, duration_in_beats=sixteenth_triplet_beats, articulation="picked"),
        SyntheticNoteRecipe(string_number=4, fret_number=15, duration_in_beats=sixteenth_triplet_beats, articulation="hammer_on", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=4, fret_number=16, duration_in_beats=sixteenth_triplet_beats, articulation="hammer_on", pick_intensity="none"),
        # String 3 (G): 14 (picked) -> 16 (hammer_on) -> 18 (hammer_on)
        SyntheticNoteRecipe(string_number=3, fret_number=14, duration_in_beats=sixteenth_triplet_beats, articulation="picked"),
        SyntheticNoteRecipe(string_number=3, fret_number=16, duration_in_beats=sixteenth_triplet_beats, articulation="hammer_on", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=3, fret_number=18, duration_in_beats=sixteenth_triplet_beats, articulation="hammer_on", pick_intensity="none"),
        # String 2 (B): 16 (picked) -> 17 (hammer_on) -> 19 (hammer_on)
        SyntheticNoteRecipe(string_number=2, fret_number=16, duration_in_beats=sixteenth_triplet_beats, articulation="picked"),
        SyntheticNoteRecipe(string_number=2, fret_number=17, duration_in_beats=sixteenth_triplet_beats, articulation="hammer_on", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=2, fret_number=19, duration_in_beats=sixteenth_triplet_beats, articulation="hammer_on", pick_intensity="none"),
        # String 1 (e): 16 (picked) -> 18 (hammer_on) -> 19 (hammer_on) -> 21 (full bend)
        SyntheticNoteRecipe(string_number=1, fret_number=16, duration_in_beats=sixteenth_triplet_beats, articulation="picked"),
        SyntheticNoteRecipe(string_number=1, fret_number=18, duration_in_beats=sixteenth_triplet_beats, articulation="hammer_on", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=1, fret_number=19, duration_in_beats=sixteenth_triplet_beats, articulation="hammer_on", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=1, fret_number=21, duration_in_beats=0.75, articulation="bend", pick_intensity="accent", bend_semitones=2.0),
    ]
    shred_audio = synthesize_guitar_bar(shred_and_bend_recipe, beats_per_minute=ANOTHER_DAY_SOLO_BEATS_PER_MINUTE)
    detected_notes = detect_notes_from_audio(shred_audio, sample_rate=DEFAULT_SAMPLE_RATE)

    expected_midi_pitches = [
        string_and_fret_to_midi(note.string_number, note.fret_number) for note in shred_and_bend_recipe
    ]
    assert [note.midi_pitch for note in detected_notes] == expected_midi_pitches
    assert [note.articulation for note in detected_notes] == [note.articulation for note in shred_and_bend_recipe]
    assert detected_notes[-1].bend_semitones == 2.0

