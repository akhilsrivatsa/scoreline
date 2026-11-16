import numpy as np
from synth_guitar import (
    ANOTHER_DAY_SOLO_BEATS_PER_MINUTE,
    DEFAULT_SAMPLE_RATE,
    SyntheticNoteRecipe,
    beats_to_seconds,
    midi_to_hertz,
    string_and_fret_to_midi,
    synthesize_guitar_bar,
)


def build_another_day_full_solo_bars_53_to_62() -> list[SyntheticNoteRecipe]:
    """
    What it does:
        Builds the complete 9-bar guitar solo from Dream Theater's "Another Day"
        (John Petrucci, 92 BPM in 4/4 time) matching Bars 53 through 62 of the
        Guitar Pro tab screenshot:
        - Bar 53 Pickup + Bar 54: Expressive B-string Fret 11 full bends and Fret 9 releases.
        - Bar 55: B-string Fret 12 full bends + vibrato, G-string Fret 11 half bend,
          slide down to Fret 6, and D-string 8-9-11 hammer-on phrase.
        - Bar 56: G-string Fret 9 vibrato, B-string 12, G-string 8 quarter-bend + vibrato,
          and 8-9-11-9-8 legato turn into D-string 11.
        - Bar 57: D-string 11-9-7 triplet pull-offs, A-string 9/11\\9 slide, and the
          15-note ascending 3-note-per-string sextuplet shred run across Strings 5 -> 1.
        - Bar 58: Three High-E Fret 21 full bends + vibrato, followed by 19/21 pickup.
        - Bar 59: High-E Fret 21 full bend, 1.5-step bend (+3.0 semitones), vibrato,
          and 19-18-19-21 melodic phrase.
        - Bar 60: Cascading multi-string legato sequence (Strings 1 -> 5 -> 1).
        - Bar 61 -> Bar 62 (Chorus): B-string 22 vibrato, two-string descending slide
          cascade (Fret 21 all the way down to Fret 2), and rapid B-string pull-off
          cascade resolving on Fret 2 in Bar 62.

    Inputs:
        - None.

    Outputs:
        - list[SyntheticNoteRecipe]: Complete sequence of 113 `SyntheticNoteRecipe` objects
          representing the full solo passage.

    Use Cases:
        - Comprehensive end-to-end test fixture covering every guitar technique in a real
          progressive rock solo: full bends, 1.5-step bends, half/quarter bends, slides,
          vibrato, hammer-ons, pull-offs, and fast 3-note-per-string sextuplet runs.

    Example:
        Input:
            solo_notes = build_another_day_full_solo_bars_53_to_62()
        Output:
            [SyntheticNoteRecipe(string_number=2, fret_number=11, duration_in_beats=0.5, ...), ...]
    """
    thirty_second_note_beats = 0.125
    sixteenth_triplet_beats = 1.0 / 6.0
    sixteenth_note_beats = 0.25
    eighth_note_beats = 0.50
    dotted_eighth_note_beats = 0.75
    quarter_note_beats = 1.00
    dotted_quarter_note_beats = 1.50
    half_note_beats = 2.00

    solo_notes: list[SyntheticNoteRecipe] = [
        # --- BAR 53 PICKUP + BAR 54: Opening Bend & Release Theme ---
        SyntheticNoteRecipe(string_number=2, fret_number=11, duration_in_beats=eighth_note_beats, articulation="bend", pick_intensity="accent", bend_semitones=2.0),
        SyntheticNoteRecipe(string_number=2, fret_number=11, duration_in_beats=dotted_quarter_note_beats, articulation="bend_and_release", pick_intensity="normal", bend_semitones=2.0),
        SyntheticNoteRecipe(string_number=2, fret_number=9,  duration_in_beats=sixteenth_note_beats, articulation="pull_off", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=2, fret_number=11, duration_in_beats=dotted_quarter_note_beats, articulation="bend_and_release", pick_intensity="accent", bend_semitones=2.0),
        SyntheticNoteRecipe(string_number=3, fret_number=9,  duration_in_beats=eighth_note_beats, articulation="vibrato", pick_intensity="normal"),

        # --- BAR 55: Fret 12 Full Bends, Half-Bend & Release on 11, Slide to 6, and 8-9-11 Hammer-Ons ---
        SyntheticNoteRecipe(string_number=2, fret_number=12, duration_in_beats=dotted_eighth_note_beats, articulation="bend", pick_intensity="accent", bend_semitones=2.0),
        SyntheticNoteRecipe(string_number=2, fret_number=12, duration_in_beats=sixteenth_note_beats, articulation="bend", pick_intensity="normal", bend_semitones=2.0),
        SyntheticNoteRecipe(string_number=2, fret_number=12, duration_in_beats=dotted_eighth_note_beats, articulation="vibrato", pick_intensity="normal"),
        SyntheticNoteRecipe(string_number=3, fret_number=11, duration_in_beats=dotted_eighth_note_beats, articulation="bend_and_release", pick_intensity="normal", bend_semitones=1.0),
        SyntheticNoteRecipe(string_number=3, fret_number=11, duration_in_beats=eighth_note_beats, articulation="slide", pick_intensity="normal", bend_semitones=-5.0),
        SyntheticNoteRecipe(string_number=4, fret_number=8,  duration_in_beats=sixteenth_note_beats, articulation="picked", pick_intensity="normal"),
        SyntheticNoteRecipe(string_number=4, fret_number=9,  duration_in_beats=sixteenth_note_beats, articulation="hammer_on", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=4, fret_number=11, duration_in_beats=sixteenth_note_beats, articulation="hammer_on", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=3, fret_number=8,  duration_in_beats=sixteenth_note_beats, articulation="picked", pick_intensity="normal"),

        # --- BAR 56: Melodic Vibrato & G-String Legato Turn ---
        SyntheticNoteRecipe(string_number=3, fret_number=9,  duration_in_beats=dotted_eighth_note_beats, articulation="vibrato", pick_intensity="normal"),
        SyntheticNoteRecipe(string_number=2, fret_number=12, duration_in_beats=sixteenth_note_beats, articulation="picked", pick_intensity="normal"),
        SyntheticNoteRecipe(string_number=3, fret_number=8,  duration_in_beats=sixteenth_note_beats, articulation="bend", pick_intensity="normal", bend_semitones=0.5),
        SyntheticNoteRecipe(string_number=3, fret_number=8,  duration_in_beats=dotted_eighth_note_beats, articulation="vibrato", pick_intensity="normal"),
        SyntheticNoteRecipe(string_number=3, fret_number=8,  duration_in_beats=sixteenth_note_beats, articulation="picked", pick_intensity="normal"),
        SyntheticNoteRecipe(string_number=3, fret_number=9,  duration_in_beats=sixteenth_note_beats, articulation="hammer_on", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=3, fret_number=11, duration_in_beats=sixteenth_note_beats, articulation="hammer_on", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=3, fret_number=9,  duration_in_beats=sixteenth_note_beats, articulation="pull_off", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=3, fret_number=8,  duration_in_beats=sixteenth_note_beats, articulation="pull_off", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=4, fret_number=11, duration_in_beats=dotted_eighth_note_beats, articulation="picked", pick_intensity="normal"),

        # --- BAR 57 (Part 1): Pull-Offs & A-String Slide ---
        SyntheticNoteRecipe(string_number=4, fret_number=11, duration_in_beats=sixteenth_triplet_beats, articulation="picked", pick_intensity="normal"),
        SyntheticNoteRecipe(string_number=4, fret_number=9,  duration_in_beats=sixteenth_triplet_beats, articulation="pull_off", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=4, fret_number=7,  duration_in_beats=sixteenth_triplet_beats, articulation="pull_off", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=5, fret_number=11, duration_in_beats=sixteenth_note_beats, articulation="picked", pick_intensity="normal"),
        SyntheticNoteRecipe(string_number=4, fret_number=7,  duration_in_beats=sixteenth_note_beats, articulation="picked", pick_intensity="normal"),
        SyntheticNoteRecipe(string_number=5, fret_number=9,  duration_in_beats=sixteenth_note_beats, articulation="slide", pick_intensity="normal", bend_semitones=2.0),
        SyntheticNoteRecipe(string_number=5, fret_number=11, duration_in_beats=sixteenth_note_beats, articulation="slide", pick_intensity="none", bend_semitones=-2.0),
        SyntheticNoteRecipe(string_number=5, fret_number=9,  duration_in_beats=eighth_note_beats, articulation="vibrato", pick_intensity="normal"),
    ]

    # --- BAR 57 (Part 2): 15-Note Ascending 3-Note-Per-String Sextuplet Shred Run ---
    shred_run_positions: list[tuple[int, int, str]] = [
        (5, 13, "picked"), (5, 14, "hammer_on"), (5, 16, "hammer_on"),  # A string: 13 - 14 - 16
        (4, 13, "picked"), (4, 15, "hammer_on"), (4, 16, "hammer_on"),  # D string: 13 - 15 - 16
        (3, 14, "picked"), (3, 16, "hammer_on"), (3, 18, "hammer_on"),  # G string: 14 - 16 - 18 (green cursor!)
        (2, 16, "picked"), (2, 17, "hammer_on"), (2, 19, "hammer_on"),  # B string: 16 - 17 - 19
        (1, 16, "picked"), (1, 18, "hammer_on"), (1, 19, "hammer_on"),  # e string: 16 - 18 - 19
    ]
    for note_index, (string_number, fret_number, articulation_name) in enumerate(shred_run_positions):
        solo_notes.append(
            SyntheticNoteRecipe(
                string_number=string_number,
                fret_number=fret_number,
                duration_in_beats=sixteenth_triplet_beats,
                articulation=articulation_name,  # type: ignore[arg-type]
                pick_intensity="normal" if articulation_name == "picked" else "none",
                rest_beats_before=sixteenth_note_beats if note_index == 0 else 0.0,
            )
        )

    # --- BAR 58: High-E Fret 21 Full Bends (3rd bend has Vibrato at the top!) & Pickup ---
    solo_notes.extend([
        SyntheticNoteRecipe(string_number=1, fret_number=21, duration_in_beats=dotted_eighth_note_beats, articulation="bend", pick_intensity="accent", bend_semitones=2.0),
        SyntheticNoteRecipe(string_number=1, fret_number=21, duration_in_beats=dotted_eighth_note_beats, articulation="bend", pick_intensity="accent", bend_semitones=2.0),
        SyntheticNoteRecipe(string_number=1, fret_number=21, duration_in_beats=quarter_note_beats, articulation="bend_vibrato", pick_intensity="accent", bend_semitones=2.0),
        SyntheticNoteRecipe(string_number=2, fret_number=19, duration_in_beats=sixteenth_note_beats, articulation="slide", pick_intensity="normal", bend_semitones=2.0, rest_beats_before=sixteenth_note_beats),
        SyntheticNoteRecipe(string_number=1, fret_number=19, duration_in_beats=sixteenth_note_beats, articulation="picked", pick_intensity="accent"),
        SyntheticNoteRecipe(string_number=1, fret_number=21, duration_in_beats=sixteenth_note_beats, articulation="picked", pick_intensity="accent"),

        # --- BAR 59: Full Bend, 1.5-Step Screaming Bend & Release (+3 Semitones), and High Melody ---
        SyntheticNoteRecipe(string_number=1, fret_number=21, duration_in_beats=dotted_eighth_note_beats, articulation="bend", pick_intensity="accent", bend_semitones=2.0),
        SyntheticNoteRecipe(string_number=1, fret_number=21, duration_in_beats=eighth_note_beats, articulation="bend_and_release", pick_intensity="accent", bend_semitones=3.0),
        SyntheticNoteRecipe(string_number=1, fret_number=21, duration_in_beats=quarter_note_beats, articulation="vibrato", pick_intensity="normal"),
        SyntheticNoteRecipe(string_number=1, fret_number=19, duration_in_beats=sixteenth_note_beats, articulation="picked", pick_intensity="normal"),
        SyntheticNoteRecipe(string_number=1, fret_number=18, duration_in_beats=eighth_note_beats, articulation="pull_off", pick_intensity="none"),
        SyntheticNoteRecipe(string_number=1, fret_number=19, duration_in_beats=sixteenth_note_beats, articulation="picked", pick_intensity="normal"),
        SyntheticNoteRecipe(string_number=1, fret_number=21, duration_in_beats=eighth_note_beats, articulation="picked", pick_intensity="normal"),
    ])

    # --- BAR 60: Cascading Multi-String Arpeggio / Legato Sequence ---
    bar_60_sequence: list[tuple[int, int, float, str]] = [
        (1, 19, sixteenth_note_beats, "picked"), (1, 16, sixteenth_triplet_beats, "pull_off"),
        (2, 19, sixteenth_triplet_beats, "picked"), (2, 16, sixteenth_triplet_beats, "pull_off"),
        (3, 18, sixteenth_note_beats, "picked"),
        (2, 19, sixteenth_note_beats, "picked"), (2, 16, sixteenth_triplet_beats, "pull_off"),
        (3, 18, sixteenth_triplet_beats, "picked"), (3, 16, sixteenth_triplet_beats, "pull_off"),
        (4, 18, sixteenth_note_beats, "picked"),
        (3, 18, sixteenth_note_beats, "picked"), (3, 16, sixteenth_note_beats, "pull_off"),
        (4, 16, sixteenth_note_beats, "vibrato"),
        (4, 16, sixteenth_triplet_beats, "picked"), (4, 18, sixteenth_triplet_beats, "hammer_on"), (4, 16, sixteenth_triplet_beats, "pull_off"),
        (5, 18, sixteenth_note_beats, "picked"),
        (3, 16, sixteenth_triplet_beats, "picked"), (3, 18, sixteenth_triplet_beats, "slide"), (3, 20, sixteenth_triplet_beats, "picked"),
        (2, 19, sixteenth_triplet_beats, "picked"), (2, 21, sixteenth_triplet_beats, "hammer_on"),
        (1, 19, sixteenth_note_beats, "picked"),
    ]
    for string_number, fret_number, duration_beats, articulation_name in bar_60_sequence:
        solo_notes.append(
            SyntheticNoteRecipe(
                string_number=string_number,
                fret_number=fret_number,
                duration_in_beats=duration_beats,
                articulation=articulation_name,  # type: ignore[arg-type]
                pick_intensity="normal" if articulation_name == "picked" else "none",
                bend_semitones=2.0 if articulation_name == "slide" else 0.0,
            )
        )

    # --- BAR 61 -> BAR 62 (Chorus): Whole-Neck Descending Slide & Pull-Off Cascade ---
    bar_61_to_62_cascade: list[tuple[int, int, float, str, float]] = [
        (2, 22, eighth_note_beats, "vibrato", 0.0),
        (2, 19, thirty_second_note_beats, "picked", 0.0),
        (1, 21, thirty_second_note_beats, "picked", 0.0),
        (2, 19, sixteenth_note_beats, "slide", -2.0),  # 19 \ 17
        (1, 19, thirty_second_note_beats, "picked", 0.0),
        (2, 17, sixteenth_note_beats, "slide", -3.0),  # 17 \ 14
        (1, 16, thirty_second_note_beats, "picked", 0.0),
        (2, 14, sixteenth_note_beats, "slide", -2.0),  # 14 \ 12
        (1, 14, thirty_second_note_beats, "picked", 0.0),
        (2, 12, sixteenth_note_beats, "slide", -3.0),  # 12 \ 9
        (1, 11, thirty_second_note_beats, "picked", 0.0),
        (2, 9,  sixteenth_note_beats, "slide", -2.0),  # 9 \ 7
        # Final rapid single-string legato cascade down the B string into Bar 62 Chorus
        (2, 9,  thirty_second_note_beats, "picked", 0.0),
        (2, 7,  thirty_second_note_beats, "slide", 0.0),
        (2, 5,  thirty_second_note_beats, "slide", 0.0),
        (2, 7,  thirty_second_note_beats, "picked", 0.0),
        (2, 5,  thirty_second_note_beats, "slide", 0.0),
        (2, 4,  thirty_second_note_beats, "pull_off", 0.0),
        (2, 5,  thirty_second_note_beats, "hammer_on", 0.0),
        (2, 4,  thirty_second_note_beats, "pull_off", 0.0),
        (2, 5,  thirty_second_note_beats, "hammer_on", 0.0),
        (2, 4,  thirty_second_note_beats, "pull_off", 0.0),
        (2, 0,  thirty_second_note_beats, "pull_off", 0.0),
        (2, 4,  thirty_second_note_beats, "hammer_on", 0.0),
        (2, 5,  thirty_second_note_beats, "hammer_on", 0.0),
        (2, 12, thirty_second_note_beats, "hammer_on", 0.0),  # Tapped 12th fret ("T" in screenshot!)
        (2, 5,  thirty_second_note_beats, "pull_off", 0.0),
        (2, 4,  thirty_second_note_beats, "pull_off", 0.0),
        (2, 0,  thirty_second_note_beats, "pull_off", 0.0),
        (2, 2,  thirty_second_note_beats, "hammer_on", 0.0),
        # Bar 62 Chorus resolution note: sustained Fret 2 on B string ("You won't find it here")
        (2, 2,  half_note_beats, "vibrato", 0.0),
    ]
    for string_number, fret_number, duration_beats, articulation_name, bend_amount in bar_61_to_62_cascade:
        solo_notes.append(
            SyntheticNoteRecipe(
                string_number=string_number,
                fret_number=fret_number,
                duration_in_beats=duration_beats,
                articulation=articulation_name,  # type: ignore[arg-type]
                pick_intensity="normal" if articulation_name in ("picked", "vibrato", "slide") else "none",
                bend_semitones=bend_amount,
            )
        )

    return solo_notes


def test_beats_to_seconds_at_92_bpm():
    assert np.isclose(beats_to_seconds(duration_in_beats=1.0, beats_per_minute=92.0), 60.0 / 92.0)
    assert np.isclose(beats_to_seconds(duration_in_beats=4.0, beats_per_minute=92.0), 240.0 / 92.0)


def test_another_day_full_solo_bars_53_to_62_synthesizes():
    solo_notes = build_another_day_full_solo_bars_53_to_62()
    assert len(solo_notes) == 114

    total_beats = sum(note.rest_beats_before + note.duration_in_beats for note in solo_notes)
    solo_audio_waveform = synthesize_guitar_bar(
        solo_notes,
        beats_per_minute=ANOTHER_DAY_SOLO_BEATS_PER_MINUTE,
    )
    expected_duration_seconds = beats_to_seconds(total_beats, ANOTHER_DAY_SOLO_BEATS_PER_MINUTE)
    expected_sample_count = int(round(expected_duration_seconds * DEFAULT_SAMPLE_RATE))
    assert solo_audio_waveform.shape == (expected_sample_count,)
    assert solo_audio_waveform.dtype == np.float32
    assert 0.5 < float(np.max(np.abs(solo_audio_waveform))) <= 1.0


def test_picked_versus_legato_attack_signature():
    bar_audio_waveform = synthesize_guitar_bar(
        [
            SyntheticNoteRecipe(
                string_number=4,
                fret_number=8,
                duration_in_beats=0.25,
                articulation="picked",
                pick_intensity="accent",
            ),
            SyntheticNoteRecipe(
                string_number=4,
                fret_number=9,
                duration_in_beats=0.25,
                articulation="hammer_on",
                pick_intensity="none",
            ),
        ],
        beats_per_minute=ANOTHER_DAY_SOLO_BEATS_PER_MINUTE,
    )
    attack_window_sample_count = int(0.012 * DEFAULT_SAMPLE_RATE)
    picked_high_frequency_energy = float(
        np.mean(np.diff(bar_audio_waveform[:attack_window_sample_count]) ** 2)
    )
    second_note_start_seconds = beats_to_seconds(0.25, ANOTHER_DAY_SOLO_BEATS_PER_MINUTE)
    hammer_on_start_sample_index = int(round(second_note_start_seconds * DEFAULT_SAMPLE_RATE))
    hammer_on_high_frequency_energy = float(
        np.mean(
            np.diff(
                bar_audio_waveform[
                    hammer_on_start_sample_index : hammer_on_start_sample_index + attack_window_sample_count
                ]
            )
            ** 2
        )
    )
    assert picked_high_frequency_energy > hammer_on_high_frequency_energy * 2.5
