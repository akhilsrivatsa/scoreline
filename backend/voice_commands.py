from dataclasses import dataclass, replace
import re
from typing import Literal
from alphatex import FormattedBarVariation

VoiceActionType = Literal[
    "select_variation",
    "commit_bar",
    "undo_bar",
    "record_bar",
    "simulate_bar",
    "play_score",
    "stop_score",
    "set_tempo",
    "unrecognized",
]

SPOKEN_WORD_TO_NUMBER: dict[str, int] = {
    "one": 1,
    "first": 1,
    "two": 2,
    "second": 2,
    "three": 3,
    "third": 3,
    "four": 4,
    "fourth": 4,
    "five": 5,
    "fifth": 5,
    "six": 6,
    "sixth": 6,
    "seven": 7,
    "seventh": 7,
    "eight": 8,
    "eighth": 8,
    "nine": 9,
    "ninth": 9,
    "ten": 10,
    "tenth": 10,
    "eleven": 11,
    "eleventh": 11,
    "twelve": 12,
    "twelfth": 12,
    "thirteen": 13,
    "thirteenth": 13,
    "fourteen": 14,
    "fourteenth": 14,
    "fifteen": 15,
    "fifteenth": 15,
    "sixteen": 16,
    "sixteenth": 16,
    "seventeen": 17,
    "seventeenth": 17,
}


@dataclass(frozen=True)
class VoiceSessionState:
    """
    Current state of the guitarist's bar-by-bar tabbing session.

    Fields:
        - committed_bars_alphatex (list[str]): Bars already locked into the song score.
        - active_bar_variations (list[FormattedBarVariation]): The 3-5 fretboard options for the bar just played.
        - selected_option_number (int): Which `option_number` (1..N) is currently selected for the active bar.
        - beats_per_minute (float): Current metronome tempo in BPM.
    """
    committed_bars_alphatex: list[str]
    active_bar_variations: list[FormattedBarVariation]
    selected_option_number: int = 1
    beats_per_minute: float = 92.0


@dataclass(frozen=True)
class VoiceCommandResult:
    """
    Result of applying a spoken hands-free voice command to `VoiceSessionState`.

    Fields:
        - action_type (VoiceActionType): The detected command category.
        - updated_state (VoiceSessionState): The new session state after applying the command.
        - status_message (str): Human-readable confirmation shown in the studio HUD.
    """
    action_type: VoiceActionType
    updated_state: VoiceSessionState
    status_message: str


def extract_number_from_words_or_digits(text_fragment: str) -> int | None:
    """
    What it does:
        Extracts an integer from a spoken phrase that may be transcribed by Web Speech
        either as digits (`"12"`, `"12th"`, `"2"`) or as English number words
        (`"twelve"`, `"twelfth"`, `"two"`).

    Inputs:
        - text_fragment (str): Lowercase text snippet from a voice transcript.

    Outputs:
        - int | None: The extracted integer, or `None` if no number is present.

    Use Cases:
        - Allows natural speech recognition outputs like "option two", "option 2",
          "twelfth fret", or "12th fret" to resolve to the exact same integer (`2` or `12`).

    Example:
        Input:
            extract_number_from_words_or_digits("option two")
            extract_number_from_words_or_digits("at the 12th fret")
        Output:
            2
            12
    """
    digit_match = re.search(r"\b(\d+)(?:st|nd|rd|th)?\b", text_fragment)
    if digit_match is not None:
        return int(digit_match.group(1))

    for word_token in re.findall(r"[a-z]+", text_fragment.lower()):
        if word_token in SPOKEN_WORD_TO_NUMBER:
            return SPOKEN_WORD_TO_NUMBER[word_token]

    return None


def apply_voice_command(
    spoken_transcript: str,
    current_state: VoiceSessionState,
) -> VoiceCommandResult:
    """
    What it does:
        Parses a guitarist's hands-free spoken voice command (`spoken_transcript`) and
        updates `current_state` deterministically in <1 millisecond:
        1. **Select Variation by Option Number** (*"Option 2"*, *"Option two"*, *"Pick option 3"*):
           Switches `selected_option_number` to that option in `active_bar_variations`.
        2. **Select Variation by Fret Position** (*"12th fret"*, *"7th position"*, *"Start at fret 13"*):
           Finds the variation in `active_bar_variations` whose `start_fret` is closest to
           the spoken fret number and selects it!
        3. **Commit / Advance Bar** (*"Next bar"*, *"Keep"*, *"Keep bar"*, *"Lock it"*):
           Appends the currently selected variation's `alphatex_bar` to `committed_bars_alphatex`
           and clears `active_bar_variations` ready for the next bar.
        4. **Undo / Delete Bar** (*"Undo"*, *"Delete bar"*, *"Remove last bar"*):
           Pops the most recently committed bar from `committed_bars_alphatex`.
        5. **Transport & Recording Triggers** (*"Record bar"*, *"Redo bar"*, *"Simulate bar"*,
           *"Play"*, *"Stop"*, *"Tempo 100"*):
           Returns the corresponding `action_type` so the studio UI starts recording or playback.

    Inputs:
        - spoken_transcript (str): Raw text string from Web Speech API or voice command input.
        - current_state (VoiceSessionState): Current session state (`committed_bars_alphatex`,
          `active_bar_variations`, `selected_option_number`, `beats_per_minute`).

    Outputs:
        - VoiceCommandResult: Contains `action_type`, `updated_state`, and `status_message`.

    Use Cases:
        - Enables 100% hands-free tab creation while the player's hands stay on the guitar neck.

    Example:
        Input:
            result = apply_voice_command("12th fret", current_state)
        Output:
            VoiceCommandResult(
                action_type="select_variation",
                updated_state=VoiceSessionState(..., selected_option_number=2),
                status_message="Selected Option 2 (starting at Fret 12, String 2).",
            )
    """
    normalized_text = spoken_transcript.strip().lower()
    if not normalized_text:
        return VoiceCommandResult(
            action_type="unrecognized",
            updated_state=current_state,
            status_message="No voice command detected.",
        )

    # 1. Select by Option Number ("option 2", "option two")
    if "option" in normalized_text:
        option_index = normalized_text.index("option")
        requested_option = extract_number_from_words_or_digits(normalized_text[option_index:])
        if requested_option is not None and current_state.active_bar_variations:
            matching_variation = next(
                (v for v in current_state.active_bar_variations if v.option_number == requested_option),
                None,
            )
            if matching_variation is not None:
                return VoiceCommandResult(
                    action_type="select_variation",
                    updated_state=replace(current_state, selected_option_number=matching_variation.option_number),
                    status_message=(
                        f"Selected Option {matching_variation.option_number} "
                        f"(starting at Fret {matching_variation.start_fret}, String {matching_variation.start_string})."
                    ),
                )

    # 2. Select by Fret / Position ("12th fret", "7th position", "fret 13")
    if ("fret" in normalized_text or "position" in normalized_text) and current_state.active_bar_variations:
        requested_fret = extract_number_from_words_or_digits(normalized_text)
        if requested_fret is not None:
            closest_variation = min(
                current_state.active_bar_variations,
                key=lambda variation: abs(variation.start_fret - requested_fret),
            )
            return VoiceCommandResult(
                action_type="select_variation",
                updated_state=replace(current_state, selected_option_number=closest_variation.option_number),
                status_message=(
                    f"Selected Option {closest_variation.option_number} "
                    f"(starting at Fret {closest_variation.start_fret}, String {closest_variation.start_string})."
                ),
            )

    # 3. Commit active bar and move to next bar ("next bar", "keep", "lock")
    if any(phrase in normalized_text for phrase in ("next bar", "keep", "lock", "save bar", "commit")):
        if not current_state.active_bar_variations:
            return VoiceCommandResult(
                action_type="unrecognized",
                updated_state=current_state,
                status_message="No active bar to commit yet — say 'Record bar' first.",
            )
        chosen_variation = next(
            (
                v
                for v in current_state.active_bar_variations
                if v.option_number == current_state.selected_option_number
            ),
            current_state.active_bar_variations[0],
        )
        new_committed_bars = [*current_state.committed_bars_alphatex, chosen_variation.alphatex_bar]
        return VoiceCommandResult(
            action_type="commit_bar",
            updated_state=replace(
                current_state,
                committed_bars_alphatex=new_committed_bars,
                active_bar_variations=[],
                selected_option_number=1,
            ),
            status_message=f"Locked in Bar {len(new_committed_bars)} (Option {chosen_variation.option_number}, Fret {chosen_variation.start_fret}).",
        )

    # 4. Undo / Delete last committed bar ("undo", "delete bar", "remove bar")
    if any(phrase in normalized_text for phrase in ("undo", "delete bar", "remove bar", "clear bar")):
        if current_state.active_bar_variations:
            return VoiceCommandResult(
                action_type="undo_bar",
                updated_state=replace(current_state, active_bar_variations=[], selected_option_number=1),
                status_message="Cleared current un-committed bar options.",
            )
        if current_state.committed_bars_alphatex:
            remaining_bars = current_state.committed_bars_alphatex[:-1]
            return VoiceCommandResult(
                action_type="undo_bar",
                updated_state=replace(current_state, committed_bars_alphatex=remaining_bars),
                status_message=f"Removed last bar ({len(remaining_bars)} bars remaining).",
            )

    # 5. Tempo change ("tempo 92", "92 bpm")
    if "tempo" in normalized_text or "bpm" in normalized_text:
        requested_tempo = extract_number_from_words_or_digits(normalized_text)
        if requested_tempo is not None and 30 <= requested_tempo <= 260:
            return VoiceCommandResult(
                action_type="set_tempo",
                updated_state=replace(current_state, beats_per_minute=float(requested_tempo)),
                status_message=f"Set metronome tempo to {requested_tempo} BPM.",
            )

    # 6. Simulate bar (for testing without a guitar)
    if "simulate" in normalized_text or "test bar" in normalized_text or "demo bar" in normalized_text:
        return VoiceCommandResult(
            action_type="simulate_bar",
            updated_state=current_state,
            status_message="Simulating guitar bar take...",
        )

    # 7. Record bar / Redo bar
    if any(phrase in normalized_text for phrase in ("record", "redo", "retake", "again")):
        return VoiceCommandResult(
            action_type="record_bar",
            updated_state=current_state,
            status_message="Starting 4-beat metronome count-in to record bar...",
        )

    # 8. Playback controls ("play", "stop")
    if "stop" in normalized_text or "pause" in normalized_text:
        return VoiceCommandResult(
            action_type="stop_score",
            updated_state=current_state,
            status_message="Stopped playback.",
        )
    if "play" in normalized_text or "listen" in normalized_text:
        return VoiceCommandResult(
            action_type="play_score",
            updated_state=current_state,
            status_message="Playing guitar tab...",
        )

    return VoiceCommandResult(
        action_type="unrecognized",
        updated_state=current_state,
        status_message=f"Did not recognize voice command: '{spoken_transcript}'.",
    )
