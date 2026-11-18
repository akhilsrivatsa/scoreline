from alphatex import (
    assemble_full_score_alphatex,
    format_all_bar_variations_to_alphatex,
    split_duration_token_and_modifier,
)
from audio_detector import detect_notes_from_audio
from guitar import generate_bar_fretboard_variations
from quantizer import quantize_detected_notes
from synth_guitar import (
    ANOTHER_DAY_SOLO_BEATS_PER_MINUTE,
    DEFAULT_SAMPLE_RATE,
    SyntheticNoteRecipe,
    synthesize_guitar_bar,
)


def test_split_duration_token_and_modifier():
    assert split_duration_token_and_modifier(":8{d}") == (":8", "d")
    assert split_duration_token_and_modifier(":16{tu 3}") == (":16", "tu 3")
    assert split_duration_token_and_modifier(":4") == (":4", None)


def test_end_to_end_audio_to_alphatex_on_another_day_bar_55():
    """
    Full pipeline test from raw audio waveform -> detected notes -> rhythm quantizer ->
    24-fret variation solver -> formatted AlphaTex tab string on Bar 55 of
    Dream Theater's "Another Day" solo!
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
    # 1. Synthesize 1 bar of guitar audio at 92 BPM
    bar_55_audio = synthesize_guitar_bar(bar_55_recipe, beats_per_minute=ANOTHER_DAY_SOLO_BEATS_PER_MINUTE)

    # 2. Detect notes, articulations, and bends from raw audio
    detected_notes = detect_notes_from_audio(bar_55_audio, sample_rate=DEFAULT_SAMPLE_RATE)

    # 3. Quantize timings onto the 92 BPM metronome beat grid
    quantized_events = quantize_detected_notes(
        detected_notes,
        beats_per_minute=ANOTHER_DAY_SOLO_BEATS_PER_MINUTE,
    )

    # 4. Generate all playable fretboard variations across the 24-fret neck
    fretboard_variations = generate_bar_fretboard_variations(detected_notes)

    # 5. Format all fretboard variations into AlphaTex tab strings
    formatted_options = format_all_bar_variations_to_alphatex(quantized_events, fretboard_variations)
    assert len(formatted_options) >= 2

    # Select the 12th-fret variation (John Petrucci's actual neck position)
    petrucci_12th_fret_option = next(opt for opt in formatted_options if opt.start_fret == 12)
    assert petrucci_12th_fret_option.alphatex_bar == (
        ":8 12.2{d ac b (0 4)} "
        ":16 12.2{b (0 4)} "
        ":8 12.2{d v} "
        ":8 11.3{d b (0 2)} "
        ":8 11.3{sl} "
        ":16 8.4{h} "
        ":16 9.4{h} "
        ":16 11.4 "
        ":16 8.3"
    )

    # 6. Verify full score assembly
    full_score = assemble_full_score_alphatex(
        [petrucci_12th_fret_option.alphatex_bar],
        beats_per_minute=ANOTHER_DAY_SOLO_BEATS_PER_MINUTE,
        song_title="Another Day Solo",
    )
    assert '\\title "Another Day Solo"' in full_score
    assert "\\tempo 92" in full_score
    assert petrucci_12th_fret_option.alphatex_bar in full_score
