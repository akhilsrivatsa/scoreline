from guitar import FrettedNote, find_candidates, generate_bar_variations, solve_bar_frets


def test_find_candidates_for_d4():
    # D4 is MIDI 62 -> B string fret 3, G string fret 7, D string fret 12, A string fret 17, Low E fret 22
    candidates = find_candidates(62)
    assert [(c.string, c.fret) for c in candidates] == [
        (2, 3),
        (3, 7),
        (4, 12),
        (5, 17),
        (6, 22),
    ]


def test_same_lick_solves_differently_by_start_fret():
    # Lick: D4 (62), E4 (64), G4 (67), A4 (69)
    lick_pitches = [62, 64, 67, 69]

    # Case 1: Teacher says "Lick starting at 7th fret"
    at_7th = solve_bar_frets(lick_pitches, start_fret=7)
    assert [(n.string, n.fret) for n in at_7th] == [
        (3, 7),   # D4 on G string, fret 7
        (3, 9),   # E4 on G string, fret 9
        (2, 8),   # G4 on B string, fret 8
        (2, 10),  # A4 on B string, fret 10
    ]

    # Case 2: Teacher says "Play that same lick up at 12th fret"
    at_12th = solve_bar_frets(lick_pitches, start_fret=12)
    assert [(n.string, n.fret) for n in at_12th] == [
        (4, 12),  # D4 on D string, fret 12
        (4, 14),  # E4 on D string, fret 14
        (3, 12),  # G4 on G string, fret 12
        (3, 14),  # A4 on G string, fret 14
    ]


def test_generate_bar_variations_returns_all_neck_options():
    # Lick: D4 (62), E4 (64), G4 (67), A4 (69)
    variations = generate_bar_variations([62, 64, 67, 69])

    # D4 starts on frets 3, 7, 12, 17, 22 across strings 2..6
    assert [v.option_number for v in variations] == [1, 2, 3, 4, 5]
    assert [v.start_fret for v in variations] == [3, 7, 12, 17, 22]

    # Option 2 is the 7th-fret G-string box
    opt2 = variations[1]
    assert opt2.start_fret == 7
    assert [(n.string, n.fret) for n in opt2.notes] == [(3, 7), (3, 9), (2, 8), (2, 10)]

