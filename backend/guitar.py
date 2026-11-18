from dataclasses import dataclass
from audio_detector import DetectedGuitarNote

# Standard 6-string guitar tuning ordered from String 1 (High E) to String 6 (Low E)
STANDARD_GUITAR_TUNING: dict[int, int] = {
    1: 64,  # String 1: High E (E4)
    2: 59,  # String 2: B (B3)
    3: 55,  # String 3: G (G3)
    4: 50,  # String 4: D (D3)
    5: 45,  # String 5: A (A2)
    6: 40,  # String 6: Low E (E2)
}

MAXIMUM_FRET_NUMBER = 24


@dataclass(frozen=True)
class FrettedGuitarNote:
    """
    A single guitar note assigned to a specific physical `(string_number, fret_number)`
    on the guitar neck.

    Fields:
        - midi_pitch (int): Integer MIDI note number (e.g., 71 = B4).
        - string_number (int): Guitar string from 1 (High E) to 6 (Low E).
        - fret_number (int): Fret number from 0 (open string) to 24.
    """
    midi_pitch: int
    string_number: int
    fret_number: int


@dataclass(frozen=True)
class BarFretboardVariation:
    """
    One complete, playable way to fret all the notes of a bar in a specific neck position.

    Fields:
        - option_number (int): 1-based option index for hands-free voice selection ("Option 1", "Option 2").
        - start_fret (int): Starting fret of the first note for voice selection ("7th fret", "12th fret").
        - start_string (int): Starting string of the first note (1..6).
        - fretted_notes (list[FrettedGuitarNote]): The `(string_number, fret_number)` for every note in the bar.
    """
    option_number: int
    start_fret: int
    start_string: int
    fretted_notes: list[FrettedGuitarNote]


def find_candidate_positions(
    midi_pitch: int,
    open_string_tuning: dict[int, int] = STANDARD_GUITAR_TUNING,
    minimum_fret: int = 0,
    maximum_fret: int = MAXIMUM_FRET_NUMBER,
) -> list[FrettedGuitarNote]:
    """
    What it does:
        Finds every valid `(string_number, fret_number)` across the 6 guitar strings
        that produces the target `midi_pitch` within `[minimum_fret, maximum_fret]`.

    Inputs:
        - midi_pitch (int): Target MIDI note number (e.g., 71 for B4, 62 for D4).
        - open_string_tuning (dict[int, int]): Mapping from `string_number` (1..6) to its
          open-string MIDI pitch (defaults to standard E-A-D-G-B-E tuning).
        - minimum_fret (int): Lowest allowed fret number (default 0).
        - maximum_fret (int): Highest allowed fret number (default 24).

    Outputs:
        - list[FrettedGuitarNote]: All valid `(string_number, fret_number)` candidates.

    Use Cases:
        - Enumerates the 3 to 5 physical locations on the fretboard where a note can be played.

    Example:
        Input:
            find_candidate_positions(62)  # D4
        Output:
            [
                FrettedGuitarNote(midi_pitch=62, string_number=2, fret_number=3),
                FrettedGuitarNote(midi_pitch=62, string_number=3, fret_number=7),
                FrettedGuitarNote(midi_pitch=62, string_number=4, fret_number=12),
                FrettedGuitarNote(midi_pitch=62, string_number=5, fret_number=17),
                FrettedGuitarNote(midi_pitch=62, string_number=6, fret_number=22),
            ]
    """
    candidate_positions: list[FrettedGuitarNote] = []
    for string_number, open_string_midi in open_string_tuning.items():
        fret_number = midi_pitch - open_string_midi
        if minimum_fret <= fret_number <= maximum_fret:
            candidate_positions.append(
                FrettedGuitarNote(
                    midi_pitch=midi_pitch,
                    string_number=string_number,
                    fret_number=fret_number,
                )
            )
    return candidate_positions


def solve_bar_fretboard_path(
    detected_notes: list[DetectedGuitarNote],
    start_fret: int = 7,
    start_string: int | None = None,
    open_string_tuning: dict[int, int] = STANDARD_GUITAR_TUNING,
) -> list[FrettedGuitarNote]:
    """
    What it does:
        Maps a sequence of `DetectedGuitarNote`s inside a bar to natural `(string_number, fret_number)`
        positions anchored around `start_fret`:
        1. Honors `start_string` for the very first note if specified.
        2. Enforces physical guitar rules:
           - `"hammer_on"` and `"pull_off"` notes MUST stay on the same string as the previous note
             (because a left-hand slur happens on a single string!).
           - `"slide"` notes must start on a fret where the slide destination
             (`fret_number + bend_semitones`) stays on the neck (`0..24`).
           - `"bend"` notes cannot be played on an open string (`fret_number >= 1`).
        3. Picks the candidate closest to the player's current hand anchor (`current_fret`)
           and updates the rolling hand anchor smoothly from note to note.

    Inputs:
        - detected_notes (list[DetectedGuitarNote]): Chronological notes detected in the bar.
        - start_fret (int): Initial fretting-hand anchor fret (e.g., 7 for 7th position, 12 for 12th).
        - start_string (int | None): Optional explicit string (1..6) for the first note.
        - open_string_tuning (dict[int, int]): Guitar tuning dictionary (default `STANDARD_GUITAR_TUNING`).

    Outputs:
        - list[FrettedGuitarNote]: One `FrettedGuitarNote` per input note in `detected_notes`.

    Use Cases:
        - Solves the exact strings and frets for a bar given a starting neck position.

    Example:
        Input:
            # D-string hammer-on phrase: Fret 8 (MIDI 58) -> Fret 9 (MIDI 59) -> Fret 11 (MIDI 61)
            notes = [
                DetectedGuitarNote(midi_pitch=58, start_seconds=0.0, end_seconds=0.2, articulation="picked", pick_intensity="normal"),
                DetectedGuitarNote(midi_pitch=59, start_seconds=0.2, end_seconds=0.4, articulation="hammer_on", pick_intensity="none"),
                DetectedGuitarNote(midi_pitch=61, start_seconds=0.4, end_seconds=0.6, articulation="hammer_on", pick_intensity="none"),
            ]
            solve_bar_fretboard_path(notes, start_fret=8)
        Output:
            [
                FrettedGuitarNote(midi_pitch=58, string_number=4, fret_number=8),
                FrettedGuitarNote(midi_pitch=59, string_number=4, fret_number=9),
                FrettedGuitarNote(midi_pitch=61, string_number=4, fret_number=11),
            ]
    """
    solved_notes: list[FrettedGuitarNote] = []
    current_fret = start_fret
    current_string = start_string

    for note_index, note in enumerate(detected_notes):
        minimum_allowed_fret = 1 if note.articulation == "bend" else 0
        candidates = find_candidate_positions(
            midi_pitch=note.midi_pitch,
            open_string_tuning=open_string_tuning,
            minimum_fret=minimum_allowed_fret,
        )

        # Filter out slide positions whose slide destination would fall off the neck (< 0 or > 24)
        if note.articulation == "slide" and note.bend_semitones != 0.0:
            valid_slide_candidates = [
                candidate
                for candidate in candidates
                if 0 <= candidate.fret_number + int(round(note.bend_semitones)) <= MAXIMUM_FRET_NUMBER
            ]
            if valid_slide_candidates:
                candidates = valid_slide_candidates

        if not candidates:
            raise ValueError(f"MIDI pitch {note.midi_pitch} is out of range for this guitar tuning.")

        def compute_position_cost(candidate: FrettedGuitarNote) -> float:
            # 1. Honor explicit start_string on the very first note of the bar
            if note_index == 0 and start_string is not None and candidate.string_number == start_string:
                return -1000.0

            # 2. Hammer-ons and pull-offs physically occur on the SAME string as the previous note
            if (
                note_index > 0
                and note.articulation in ("hammer_on", "pull_off")
                and current_string is not None
                and candidate.string_number == current_string
            ):
                return -500.0 + abs(candidate.fret_number - current_fret)

            # 3. Standard hand-box distance cost: fret stretch + small string-crossing tie-breaker
            fret_distance = abs(candidate.fret_number - current_fret)
            string_distance = (
                abs(candidate.string_number - current_string) * 0.35
                if current_string is not None
                else 0.0
            )
            return fret_distance + string_distance

        best_candidate = min(candidates, key=compute_position_cost)
        solved_notes.append(best_candidate)

        if best_candidate.fret_number > 0:
            # If the note slid to a new fret, update the hand anchor to the slide destination fret.
            # On hammer-ons/pull-offs, the fingers reach inside the current hand box without shifting the hand anchor!
            if note.articulation == "slide" and note.bend_semitones != 0.0:
                current_fret = best_candidate.fret_number + int(round(note.bend_semitones))
            elif note.articulation not in ("hammer_on", "pull_off"):
                current_fret = best_candidate.fret_number
        current_string = best_candidate.string_number

    return solved_notes


def generate_bar_fretboard_variations(
    detected_notes: list[DetectedGuitarNote],
    open_string_tuning: dict[int, int] = STANDARD_GUITAR_TUNING,
    maximum_fret_stretch: int = 6,
) -> list[BarFretboardVariation]:
    """
    What it does:
        Generates the array of all playable fretboard variations (typically 3 to 5 options)
        for a bar across the 24-fret guitar neck, ordered from lowest starting fret to
        highest starting fret:
        1. Finds every valid `(string_number, fret_number)` where the first note of the bar
           can be played.
        2. Calls `solve_bar_fretboard_path()` anchored from each starting candidate.
        3. Filters out any variation that requires an unplayable hand jump (`> maximum_fret_stretch`
           frets between consecutive fretted notes) or splits a hammer-on/pull-off across different strings.
        4. Labels the surviving playable variations as `Option 1`, `Option 2`, `Option 3`...
           so the guitarist or teacher can select the exact neck position by voice!

    Inputs:
        - detected_notes (list[DetectedGuitarNote]): Chronological notes detected in the bar.
        - open_string_tuning (dict[int, int]): Guitar tuning dictionary (default `STANDARD_GUITAR_TUNING`).
        - maximum_fret_stretch (int): Maximum allowed fret jump between adjacent notes (default 6 frets).

    Outputs:
        - list[BarFretboardVariation]: Array of 3 to 5 playable `BarFretboardVariation` objects.

    Use Cases:
        - Powers Scoreline's hands-free voice position selector ("Option 2", "12th fret").

    Example:
        Input:
            # Bar 55 of "Another Day" starting on B4 (MIDI 71)
            variations = generate_bar_fretboard_variations(bar_55_detected_notes)
        Output:
            [
                BarFretboardVariation(option_number=1, start_fret=7, start_string=1, ...),
                BarFretboardVariation(option_number=2, start_fret=12, start_string=2, ...),  # Petrucci's actual 12th-fret position!
                BarFretboardVariation(option_number=3, start_fret=16, start_string=3, ...),
            ]
    """
    if not detected_notes:
        return []

    first_note = detected_notes[0]
    minimum_first_fret = 1 if first_note.articulation == "bend" else 0
    first_note_candidates = sorted(
        find_candidate_positions(
            midi_pitch=first_note.midi_pitch,
            open_string_tuning=open_string_tuning,
            minimum_fret=minimum_first_fret,
        ),
        key=lambda candidate: (candidate.fret_number, candidate.string_number),
    )

    variations: list[BarFretboardVariation] = []

    for starting_candidate in first_note_candidates:
        solved_path = solve_bar_fretboard_path(
            detected_notes=detected_notes,
            start_fret=starting_candidate.fret_number,
            start_string=starting_candidate.string_number,
            open_string_tuning=open_string_tuning,
        )

        # Verify every hammer-on/pull-off stayed on the same string and no fret jump exceeds maximum_fret_stretch
        is_physically_playable = True
        for index in range(1, len(solved_path)):
            previous_fretted = solved_path[index - 1]
            current_fretted = solved_path[index]
            previous_detected = detected_notes[index - 1]
            current_detected = detected_notes[index]

            if (
                current_detected.articulation in ("hammer_on", "pull_off")
                and current_fretted.string_number != previous_fretted.string_number
            ):
                is_physically_playable = False
                break

            effective_previous_fret = (
                previous_fretted.fret_number + int(round(previous_detected.bend_semitones))
                if previous_detected.articulation == "slide"
                else previous_fretted.fret_number
            )
            if effective_previous_fret > 0 and current_fretted.fret_number > 0:
                if abs(current_fretted.fret_number - effective_previous_fret) > maximum_fret_stretch:
                    is_physically_playable = False
                    break

        if not is_physically_playable:
            continue

        variations.append(
            BarFretboardVariation(
                option_number=len(variations) + 1,
                start_fret=starting_candidate.fret_number,
                start_string=starting_candidate.string_number,
                fretted_notes=solved_path,
            )
        )

    return variations
