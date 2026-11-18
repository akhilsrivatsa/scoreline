from dataclasses import dataclass
from guitar import BarFretboardVariation, FrettedGuitarNote
from quantizer import QuantizedBarEvent


@dataclass(frozen=True)
class FormattedBarVariation:
    """
    A playable fretboard variation for a single bar formatted into AlphaTex notation,
    ready to be displayed in the UI and selected by voice.

    Fields:
        - option_number (int): 1-based option index ("Option 1", "Option 2").
        - start_fret (int): Anchor fret of the first note ("7th fret", "12th fret").
        - start_string (int): Starting string number (1..6).
        - alphatex_bar (str): Single-bar AlphaTex notation string (e.g., ":8 12.2{d ac b (0 4)} :16 12.2{b (0 4)} ...").
    """
    option_number: int
    start_fret: int
    start_string: int
    alphatex_bar: str


def split_duration_token_and_modifier(alphatex_duration_token: str) -> tuple[str, str | None]:
    """
    What it does:
        Splits a quantized duration token (such as `":8{d}"` or `":16{tu 3}"`) into its
        base AlphaTex duration prefix (`":8"`, `":16"`) and its optional curly-brace
        duration modifier (`"d"` for dotted, `"tu 3"` for triplet).

    Inputs:
        - alphatex_duration_token (str): Duration token from `QuantizedBarEvent` (e.g., `":8{d}"`, `":16"`).

    Outputs:
        - tuple[str, str | None]: `(base_duration_prefix, optional_modifier)`.

    Use Cases:
        - In AlphaTex syntax, `:8` goes BEFORE the note (`fret.string`), while `{d}` or
          `{tu 3}` goes INSIDE the `{...}` effect block after the note (`:8 12.2{d b (0 4)}`).

    Example:
        Input:
            split_duration_token_and_modifier(":8{d}")
            split_duration_token_and_modifier(":16")
        Output:
            (":8", "d")
            (":16", None)
    """
    if "{" in alphatex_duration_token and alphatex_duration_token.endswith("}"):
        open_brace_index = alphatex_duration_token.index("{")
        base_duration_prefix = alphatex_duration_token[:open_brace_index]
        modifier_content = alphatex_duration_token[open_brace_index + 1 : -1]
        return base_duration_prefix, modifier_content
    return alphatex_duration_token, None


def format_bar_variation_to_alphatex(
    quantized_events: list[QuantizedBarEvent],
    fretboard_variation: BarFretboardVariation,
) -> str:
    """
    What it does:
        Combines a bar's rhythm-quantized events (`quantized_events` from `quantizer.py`)
        with one physical fretboard path (`fretboard_variation` from `guitar.py`) and
        outputs the single-bar AlphaTex tab string:
        1. Emits rests as `<duration> r` (e.g., `:4 r` or `:8 r{d}`).
        2. Emits each guitar note as `<duration> <fret>.<string>` followed by its merged
           `{...}` articulation block:
           - `"d"` for dotted notes, `"tu 3"` for triplets
           - `"ac"` for accented pick strokes (`pick_intensity == "accent"`)
           - `"h"` on a note when the *next* played note is a `"hammer_on"` or `"pull_off"`
           - `"sl"` on a slide note
           - `"v"` for vibrato
           - `"b (0 <quarter_tones>)"` for string bends (1 semitone = 2 quarter-tones, full bend = 4).

    Inputs:
        - quantized_events (list[QuantizedBarEvent]): Rhythm events for the bar from `quantize_detected_notes()`.
        - fretboard_variation (BarFretboardVariation): Solved `(string_number, fret_number)` path from `guitar.py`.

    Outputs:
        - str: Valid single-bar AlphaTex string ready for `@coderline/alphatab`.

    Use Cases:
        - Converts each of the 3-5 neck options for a recorded bar into AlphaTex tab text.

    Example:
        Input:
            # Dotted 8th full bend at Fret 12 String 2 followed by 16th full bend at Fret 12 String 2
            format_bar_variation_to_alphatex(bar_55_events[:2], variation_12th_fret)
        Output:
            ":8 12.2{d ac b (0 4)} :16 12.2{b (0 4)}"
    """
    played_note_events = [event for event in quantized_events if not event.is_rest and event.detected_note is not None]
    if len(played_note_events) != len(fretboard_variation.fretted_notes):
        raise ValueError(
            f"Mismatch between played note count ({len(played_note_events)}) "
            f"and fretted_notes count ({len(fretboard_variation.fretted_notes)})."
        )

    alphatex_tokens: list[str] = []
    played_note_index = 0

    for event in quantized_events:
        base_duration_prefix, duration_modifier = split_duration_token_and_modifier(
            event.alphatex_duration_token
        )

        if event.is_rest or event.detected_note is None:
            if duration_modifier:
                alphatex_tokens.append(f"{base_duration_prefix} r{{{duration_modifier}}}")
            else:
                alphatex_tokens.append(f"{base_duration_prefix} r")
            continue

        detected_note = event.detected_note
        fretted_note: FrettedGuitarNote = fretboard_variation.fretted_notes[played_note_index]

        effect_annotations: list[str] = []
        if duration_modifier is not None:
            effect_annotations.append(duration_modifier)

        if detected_note.pick_intensity == "accent":
            effect_annotations.append("ac")

        # In AlphaTex, {h} (hammer-on / pull-off) is placed on the note that initiates the slur to the next note
        if played_note_index + 1 < len(played_note_events):
            next_detected_note = played_note_events[played_note_index + 1].detected_note
            if next_detected_note is not None and next_detected_note.articulation in ("hammer_on", "pull_off"):
                effect_annotations.append("h")

        if detected_note.articulation == "vibrato":
            effect_annotations.append("v")
        elif detected_note.articulation == "slide":
            effect_annotations.append("sl")
        elif detected_note.articulation == "bend" and detected_note.bend_semitones > 0.0:
            # AlphaTex bend units are quarter-tones (1 semitone = 2 quarter-tones, full step = 4)
            quarter_tone_units = int(round(detected_note.bend_semitones * 2.0))
            effect_annotations.append(f"b (0 {quarter_tone_units})")

        note_position_token = f"{fretted_note.fret_number}.{fretted_note.string_number}"
        if effect_annotations:
            merged_effects = " ".join(effect_annotations)
            alphatex_tokens.append(f"{base_duration_prefix} {note_position_token}{{{merged_effects}}}")
        else:
            alphatex_tokens.append(f"{base_duration_prefix} {note_position_token}")

        played_note_index += 1

    return " ".join(alphatex_tokens)


def format_all_bar_variations_to_alphatex(
    quantized_events: list[QuantizedBarEvent],
    fretboard_variations: list[BarFretboardVariation],
) -> list[FormattedBarVariation]:
    """
    What it does:
        Formats every `BarFretboardVariation` in the variations array (`Option 1..N`)
        into a `FormattedBarVariation` containing its ready-to-render `alphatex_bar` string.

    Inputs:
        - quantized_events (list[QuantizedBarEvent]): Rhythm-quantized events for the bar.
        - fretboard_variations (list[BarFretboardVariation]): All playable neck variations from `guitar.py`.

    Outputs:
        - list[FormattedBarVariation]: Array of formatted options (`option_number`, `start_fret`, `start_string`, `alphatex_bar`).

    Use Cases:
        - Returned by the backend API so the frontend can immediately render all 3-5 neck
          options and switch between them when the user says "Option 2" or "12th fret".

    Example:
        Input:
            format_all_bar_variations_to_alphatex(bar_55_events, bar_55_variations)
        Output:
            [
                FormattedBarVariation(option_number=1, start_fret=7, start_string=1, alphatex_bar=":8 7.1{d ac b (0 4)} ..."),
                FormattedBarVariation(option_number=2, start_fret=12, start_string=2, alphatex_bar=":8 12.2{d ac b (0 4)} ..."),
            ]
    """
    formatted_variations: list[FormattedBarVariation] = []
    for variation in fretboard_variations:
        alphatex_bar_string = format_bar_variation_to_alphatex(quantized_events, variation)
        formatted_variations.append(
            FormattedBarVariation(
                option_number=variation.option_number,
                start_fret=variation.start_fret,
                start_string=variation.start_string,
                alphatex_bar=alphatex_bar_string,
            )
        )
    return formatted_variations


def assemble_full_score_alphatex(
    bars_alphatex: list[str],
    beats_per_minute: float = 120.0,
    song_title: str = "Scoreline Guitar Session",
) -> str:
    """
    What it does:
        Wraps a list of single-bar AlphaTex strings (`bars_alphatex`) with the standard
        6-string guitar AlphaTex metadata header (`\\title`, `\\tempo`, `\\staff{score tabs}`,
        `\\tuning E4 B3 G3 D3 A2 E2`) and joins the bars with ` | ` measure separators.

    Inputs:
        - bars_alphatex (list[str]): List of single-bar AlphaTex strings in chronological order.
        - beats_per_minute (float): Song tempo in BPM (default 120.0).
        - song_title (str): Title displayed at the top of the engraved sheet music.

    Outputs:
        - str: Complete AlphaTex document string ready for `@coderline/alphatab`.

    Use Cases:
        - Builds the master multi-bar Guitar Pro score as the guitarist locks in Bar 1, Bar 2, Bar 3...

    Example:
        Input:
            assemble_full_score_alphatex([":4 7.3 9.3 8.2 10.2"], beats_per_minute=92.0, song_title="Another Day Solo")
        Output:
            '\\title "Another Day Solo"\\n\\tempo 92\\n\\staff{score tabs}\\n\\tuning E4 B3 G3 D3 A2 E2\\n.\\n\\ts 4 4 :4 7.3 9.3 8.2 10.2'
    """
    integer_tempo = int(round(beats_per_minute))
    header_lines = [
        f'\\title "{song_title}"',
        f"\\tempo {integer_tempo}",
        "\\staff{score tabs}",
        "\\tuning E4 B3 G3 D3 A2 E2",
        ".",
    ]
    joined_bars = " | ".join(bars_alphatex) if bars_alphatex else ":1 r"
    return "\n".join(header_lines) + f"\n\\ts 4 4 {joined_bars}"
