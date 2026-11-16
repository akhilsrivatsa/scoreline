from dataclasses import dataclass
from audio_detector import DetectedGuitarNote

# Lookup table of standard guitar tab note lengths in quarter-note beats and their AlphaTex tokens
MUSICAL_DURATION_GRID_IN_BEATS: list[tuple[float, str]] = [
    (0.125, ":32"),          # Thirty-second note (1/8 of a beat)
    (1.0 / 6.0, ":16{tu 3}"),  # Sixteenth-note triplet / sextuplet (6 notes per beat)
    (0.25, ":16"),           # Sixteenth note (1/4 of a beat)
    (1.0 / 3.0, ":8{tu 3}"),   # Eighth-note triplet (3 notes per beat)
    (0.50, ":8"),            # Eighth note (1/2 of a beat)
    (0.75, ":8{d}"),         # Dotted eighth note (3/4 of a beat)
    (1.00, ":4"),            # Quarter note (1 full beat)
    (1.50, ":4{d}"),         # Dotted quarter note (1.5 beats)
    (2.00, ":2"),            # Half note (2 beats)
    (3.00, ":2{d}"),         # Dotted half note (3 beats)
    (4.00, ":1"),            # Whole note (4 beats / full 4/4 bar)
]


@dataclass(frozen=True)
class QuantizedBarEvent:
    """
    A single rhythm-quantized musical event (either a played guitar note or a silent rest)
    locked onto the metronome beat grid.

    Fields:
        - is_rest (bool): `True` if this event is a silent rest, `False` if it is a guitar note.
        - start_beat (float): Beat position inside the bar where this event starts (e.g., 0.0, 0.75).
        - duration_in_beats (float): Quantized musical duration in quarter-note beats (e.g., 0.25, 0.75).
        - alphatex_duration_token (str): AlphaTex rhythm symbol (e.g., ":16", ":8{d}", ":16{tu 3}", ":4").
        - detected_note (DetectedGuitarNote | None): The underlying `DetectedGuitarNote` (or `None` for a rest).
    """
    is_rest: bool
    start_beat: float
    duration_in_beats: float
    alphatex_duration_token: str
    detected_note: DetectedGuitarNote | None = None


def seconds_to_beats(time_in_seconds: float, beats_per_minute: float) -> float:
    """
    What it does:
        Converts wall-clock time in seconds into quarter-note beats at the given
        metronome tempo (`beats_per_minute`).

    Inputs:
        - time_in_seconds (float): Time or duration in seconds (e.g., 0.6522 seconds).
        - beats_per_minute (float): Metronome tempo in BPM (e.g., 92.0 BPM).

    Outputs:
        - float: Number of quarter-note beats (`time_in_seconds / (60.0 / beats_per_minute)`).

    Use Cases:
        - Translates raw audio timestamps (`start_seconds`, `end_seconds`) from `audio_detector.py`
          into metronome beat coordinates so we can snap them to musical note values.

    Example:
        Input:
            seconds_to_beats(time_in_seconds=0.6521739, beats_per_minute=92.0)
            seconds_to_beats(time_in_seconds=0.50, beats_per_minute=120.0)
        Output:
            1.0
            1.0
    """
    if beats_per_minute <= 0:
        raise ValueError(f"beats_per_minute must be positive, got {beats_per_minute}.")
    seconds_per_beat = 60.0 / beats_per_minute
    return time_in_seconds / seconds_per_beat


def snap_beats_to_musical_duration(raw_duration_in_beats: float) -> tuple[float, str]:
    """
    What it does:
        Snaps a raw, slightly human-jittered beat duration (such as `0.73` beats or `0.17` beats)
        to the nearest standard musical notation duration in `MUSICAL_DURATION_GRID_IN_BEATS`
        and returns both the exact beat float and its AlphaTex duration token.

    Inputs:
        - raw_duration_in_beats (float): Unquantized duration measured in quarter-note beats.

    Outputs:
        - tuple[float, str]: `(quantized_duration_in_beats, alphatex_duration_token)`.

    Use Cases:
        - Eliminates "64th-note rhythm soup" by snapping human timing jitter onto clean
          Guitar Pro note values (quarter, dotted 8th, 8th, 16th, 16th-triplet, etc.).

    Example:
        Input:
            snap_beats_to_musical_duration(0.74)   # Almost 0.75 beats (dotted 8th)
            snap_beats_to_musical_duration(0.168)  # Almost 1/6 beat (16th-note triplet)
        Output:
            (0.75, ":8{d}")
            (0.16666666666666666, ":16{tu 3}")
    """
    closest_duration_beats, closest_alphatex_token = min(
        MUSICAL_DURATION_GRID_IN_BEATS,
        key=lambda grid_entry: abs(grid_entry[0] - raw_duration_in_beats),
    )
    return closest_duration_beats, closest_alphatex_token


def quantize_detected_notes(
    detected_notes: list[DetectedGuitarNote],
    beats_per_minute: float,
    latency_offset_milliseconds: float = 0.0,
) -> list[QuantizedBarEvent]:
    """
    What it does:
        Takes the chronological list of `DetectedGuitarNote`s from `audio_detector.py` and
        snaps every note's start time and duration onto the metronome beat grid:
        1. Subtracts `latency_offset_milliseconds` (to compensate for browser mic delay) and
           converts `start_seconds` / `end_seconds` into beats via `seconds_to_beats()`.
        2. If a silent gap (`>= 0.22` beats) exists before a note starts, automatically inserts
           a quantized Rest event (`is_rest=True`).
        3. For legato/consecutive notes where the gap to the next note is tiny (`< 0.22` beats),
           measures the note duration smoothly up to the next note's onset so fast runs
           never get fragmented by analysis window boundaries.
        4. Calls `snap_beats_to_musical_duration()` on each note to assign its clean
           `duration_in_beats` and `alphatex_duration_token`.

    Inputs:
        - detected_notes (list[DetectedGuitarNote]): Notes detected by `detect_notes_from_audio()`.
        - beats_per_minute (float): Metronome tempo in BPM (e.g., 92.0 BPM).
        - latency_offset_milliseconds (float): Microphone buffer latency to subtract from timestamps
          (default 0.0 milliseconds).

    Outputs:
        - list[QuantizedBarEvent]: Sequence of rhythm-quantized notes and rests ready to be
          combined with fretboard positions and formatted into AlphaTex tabs.

    Use Cases:
        - Step 3 of Scoreline's pipeline (`audio_detector.py` -> `quantizer.py` -> `alphatex.py`).

    Example:
        Input:
            notes = [
                DetectedGuitarNote(midi_pitch=71, start_seconds=0.0, end_seconds=0.49, articulation="bend", pick_intensity="accent", bend_semitones=2.0),
                DetectedGuitarNote(midi_pitch=71, start_seconds=0.49, end_seconds=0.65, articulation="bend", pick_intensity="normal", bend_semitones=2.0),
            ]
            quantize_detected_notes(notes, beats_per_minute=92.0)
        Output:
            [
                QuantizedBarEvent(is_rest=False, start_beat=0.0, duration_in_beats=0.75, alphatex_duration_token=":8{d}", detected_note=notes[0]),
                QuantizedBarEvent(is_rest=False, start_beat=0.75, duration_in_beats=0.25, alphatex_duration_token=":16", detected_note=notes[1]),
            ]
    """
    if not detected_notes:
        return []

    latency_offset_seconds = latency_offset_milliseconds / 1000.0
    quantized_events: list[QuantizedBarEvent] = []
    current_beat_cursor = 0.0

    for note_index, current_note in enumerate(detected_notes):
        adjusted_start_seconds = max(0.0, current_note.start_seconds - latency_offset_seconds)
        adjusted_end_seconds = max(adjusted_start_seconds, current_note.end_seconds - latency_offset_seconds)

        raw_start_beat = seconds_to_beats(adjusted_start_seconds, beats_per_minute)

        # 1. Insert a Rest event if there is a genuine silent gap (>= 0.22 beats) before this note
        silent_gap_beats = raw_start_beat - current_beat_cursor
        if silent_gap_beats >= 0.22:
            rest_duration_beats, rest_token = snap_beats_to_musical_duration(silent_gap_beats)
            quantized_events.append(
                QuantizedBarEvent(
                    is_rest=True,
                    start_beat=round(current_beat_cursor, 4),
                    duration_in_beats=rest_duration_beats,
                    alphatex_duration_token=rest_token,
                    detected_note=None,
                )
            )
            current_beat_cursor += rest_duration_beats

        # 2. Determine where this note ends: if the next note starts right after it (< 0.22 beat gap),
        # use the next note's onset as the exact boundary so consecutive notes lock together seamlessly
        if note_index + 1 < len(detected_notes):
            next_note_start_seconds = max(
                0.0, detected_notes[note_index + 1].start_seconds - latency_offset_seconds
            )
            next_note_start_beat = seconds_to_beats(next_note_start_seconds, beats_per_minute)
            raw_end_beat = seconds_to_beats(adjusted_end_seconds, beats_per_minute)
            if abs(next_note_start_beat - raw_end_beat) < 0.22:
                effective_end_beat = next_note_start_beat
            else:
                effective_end_beat = raw_end_beat
        else:
            effective_end_beat = seconds_to_beats(adjusted_end_seconds, beats_per_minute)

        raw_note_duration_beats = max(0.10, effective_end_beat - raw_start_beat)
        quantized_duration_beats, alphatex_token = snap_beats_to_musical_duration(raw_note_duration_beats)

        quantized_events.append(
            QuantizedBarEvent(
                is_rest=False,
                start_beat=round(current_beat_cursor, 4),
                duration_in_beats=quantized_duration_beats,
                alphatex_duration_token=alphatex_token,
                detected_note=current_note,
            )
        )
        current_beat_cursor += quantized_duration_beats

    return quantized_events
