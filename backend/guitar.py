from dataclasses import dataclass

# Standard 6-string guitar tuning ordered from String 1 (High E) to String 6 (Low E).
# MIDI numbers: E4=64, B3=59, G3=55, D3=50, A2=45, E2=40
STANDARD_TUNING: dict[int, int] = {
    1: 64,  # High E (E4)
    2: 59,  # B (B3)
    3: 55,  # G (G3)
    4: 50,  # D (D3)
    5: 45,  # A (A2)
    6: 40,  # Low E (E2)
}

MAX_FRET = 24


@dataclass(frozen=True)
class FrettedNote:
    midi_pitch: int
    string: int  # 1 (High E) to 6 (Low E)
    fret: int    # 0 (open) to 24


@dataclass(frozen=True)
class BarVariation:
    option_number: int       # 1-based index for voice ("Option 1", "Option 2")
    start_fret: int          # Anchor fret for voice ("7th fret", "12th fret")
    start_string: int        # Starting string (1..6)
    notes: list[FrettedNote]


def find_candidates(
    midi_pitch: int,
    tuning: dict[int, int] = STANDARD_TUNING,
) -> list[FrettedNote]:
    """Return every valid (string, fret) on the neck that produces `midi_pitch`."""
    candidates: list[FrettedNote] = []
    for string_num, open_midi in tuning.items():
        fret = midi_pitch - open_midi
        if 0 <= fret <= MAX_FRET:
            candidates.append(
                FrettedNote(midi_pitch=midi_pitch, string=string_num, fret=fret)
            )
    return candidates


def solve_bar_frets(
    midi_pitches: list[int],
    start_fret: int = 7,
    start_string: int | None = None,
    tuning: dict[int, int] = STANDARD_TUNING,
) -> list[FrettedNote]:
    """
    Map a bar's MIDI pitches to (string, fret) positions starting near `start_fret`.
    As each note is placed, the hand anchor updates smoothly for the next note.
    """
    solved: list[FrettedNote] = []
    current_fret = start_fret
    current_string = start_string

    for i, pitch in enumerate(midi_pitches):
        candidates = find_candidates(pitch, tuning)
        if not candidates:
            raise ValueError(f"MIDI pitch {pitch} is out of range for this guitar tuning.")

        def score_candidate(c: FrettedNote) -> float:
            # If the user explicitly specified start_string for the very first note, honor it
            if i == 0 and start_string is not None and c.string == start_string:
                return -1000.0

            # Primary cost: distance in frets from where our hand currently sits
            fret_distance = abs(c.fret - current_fret)

            # Small tie-breaker: prefer staying on or near the current string
            string_distance = (
                abs(c.string - current_string) * 0.25 if current_string is not None else 0.0
            )
            return fret_distance + string_distance

        best = min(candidates, key=score_candidate)
        solved.append(best)

        # Update rolling hand position (open strings don't yank the fretting hand to fret 0)
        if best.fret > 0:
            current_fret = best.fret
        current_string = best.string

    return solved


def generate_bar_variations(
    midi_pitches: list[int],
    tuning: dict[int, int] = STANDARD_TUNING,
    max_stretch: int = 6,
) -> list[BarVariation]:
    """
    Generate all playable ways (typically 3-5) to play a bar across the 24-fret neck,
    ordered from lowest starting fret to highest starting fret.
    """
    if not midi_pitches:
        return []

    first_note_candidates = sorted(
        find_candidates(midi_pitches[0], tuning),
        key=lambda c: (c.fret, c.string),
    )

    variations: list[BarVariation] = []
    for candidate in first_note_candidates:
        notes = solve_bar_frets(
            midi_pitches,
            start_fret=candidate.fret,
            start_string=candidate.string,
            tuning=tuning,
        )
        # Filter out positions that force an awkward jump (> max_stretch frets between adjacent fretted notes)
        fretted_jumps = [
            abs(b.fret - a.fret)
            for a, b in zip(notes, notes[1:])
            if a.fret > 0 and b.fret > 0
        ]
        if any(jump > max_stretch for jump in fretted_jumps):
            continue

        variations.append(
            BarVariation(
                option_number=len(variations) + 1,
                start_fret=candidate.fret,
                start_string=candidate.string,
                notes=notes,
            )
        )

    return variations

