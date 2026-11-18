from audio_detector import detect_notes_from_audio
from guitar import (
    find_candidate_positions,
    generate_bar_fretboard_variations,
    solve_bar_fretboard_path,
)
from synth_guitar import (
    ANOTHER_DAY_SOLO_BEATS_PER_MINUTE,
    DEFAULT_SAMPLE_RATE,
    SyntheticNoteRecipe,
    synthesize_guitar_bar,
)


def test_find_candidate_positions_for_b4():
    # B4 (MIDI 71) exists on: String 1 Fret 7, String 2 Fret 12, String 3 Fret 16, String 4 Fret 21
    candidates = find_candidate_positions(71)
    assert [(c.string_number, c.fret_number) for c in candidates] == [
        (1, 7),
        (2, 12),
        (3, 16),
        (4, 21),
    ]


def test_another_day_bar_55_generates_exact_petrucci_12th_fret_variation():
    """
    End-to-end test: synthesizes Bar 55 of Dream Theater's "Another Day" solo,
    detects the notes from audio, generates the fretboard variations array, and verifies
    that selecting the 12th-fret option (`start_fret == 12`) recovers John Petrucci's
    exact `(string_number, fret_number)` tab from the screenshot!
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

    variations = generate_bar_fretboard_variations(detected_notes)
    assert len(variations) >= 2

    # Teacher says "12th fret" (or selects the variation with start_fret == 12)
    twelfth_fret_variation = next(v for v in variations if v.start_fret == 12)
    assert [(n.string_number, n.fret_number) for n in twelfth_fret_variation.fretted_notes] == [
        (2, 12),
        (2, 12),
        (2, 12),
        (3, 11),
        (3, 11),
        (4, 8),
        (4, 9),
        (4, 11),
        (3, 8),
    ]


def test_another_day_bar_57_shred_run_solves_3_notes_per_string_at_13th_fret():
    """
    Verifies that the 15-note ascending 3-note-per-string sextuplet run from Bar 57
    (starting at String 5, Fret 13) solves to the exact 3-note-per-string pattern
    across Strings 5 -> 4 -> 3 -> 2 -> 1 when the 13th-fret variation is chosen!
    """
    sixteenth_triplet_beats = 1.0 / 6.0
    bar_57_shred_recipe = [
        SyntheticNoteRecipe(string_number=5, fret_number=13, duration_in_beats=sixteenth_triplet_beats, articulation="picked"),
        SyntheticNoteRecipe(string_number=5, fret_number=14, duration_in_beats=sixteenth_triplet_beats, articulation="hammer_on", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=5, fret_number=16, duration_in_beats=sixteenth_triplet_beats, articulation="hammer_on", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=4, fret_number=13, duration_in_beats=sixteenth_triplet_beats, articulation="picked"),
        SyntheticNoteRecipe(string_number=4, fret_number=15, duration_in_beats=sixteenth_triplet_beats, articulation="hammer_on", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=4, fret_number=16, duration_in_beats=sixteenth_triplet_beats, articulation="hammer_on", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=3, fret_number=14, duration_in_beats=sixteenth_triplet_beats, articulation="picked"),
        SyntheticNoteRecipe(string_number=3, fret_number=16, duration_in_beats=sixteenth_triplet_beats, articulation="hammer_on", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=3, fret_number=18, duration_in_beats=sixteenth_triplet_beats, articulation="hammer_on", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=2, fret_number=16, duration_in_beats=sixteenth_triplet_beats, articulation="picked"),
        SyntheticNoteRecipe(string_number=2, fret_number=17, duration_in_beats=sixteenth_triplet_beats, articulation="hammer_on", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=2, fret_number=19, duration_in_beats=sixteenth_triplet_beats, articulation="hammer_on", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=1, fret_number=16, duration_in_beats=sixteenth_triplet_beats, articulation="picked"),
        SyntheticNoteRecipe(string_number=1, fret_number=18, duration_in_beats=sixteenth_triplet_beats, articulation="hammer_on", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=1, fret_number=19, duration_in_beats=sixteenth_triplet_beats, articulation="hammer_on", pick_intensity="none"),
    ]
    shred_audio = synthesize_guitar_bar(bar_57_shred_recipe, beats_per_minute=ANOTHER_DAY_SOLO_BEATS_PER_MINUTE)
    detected_notes = detect_notes_from_audio(shred_audio, sample_rate=DEFAULT_SAMPLE_RATE)
    variations = generate_bar_fretboard_variations(detected_notes)

    thirteenth_fret_variation = next(v for v in variations if v.start_fret == 13)
    assert [(n.string_number, n.fret_number) for n in thirteenth_fret_variation.fretted_notes] == [
        (note.string_number, note.fret_number) for note in bar_57_shred_recipe
    ]

