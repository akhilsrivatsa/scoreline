from alphatex import FormattedBarVariation
from voice_commands import (
    VoiceSessionState,
    apply_voice_command,
    extract_number_from_words_or_digits,
)


def build_sample_bar_55_variations() -> list[FormattedBarVariation]:
    return [
        FormattedBarVariation(
            option_number=1,
            start_fret=7,
            start_string=1,
            alphatex_bar=":8 7.1{d ac b (0 4)} :16 7.1{b (0 4)} :8 7.1{d v}",
        ),
        FormattedBarVariation(
            option_number=2,
            start_fret=12,
            start_string=2,
            alphatex_bar=":8 12.2{d ac b (0 4)} :16 12.2{b (0 4)} :8 12.2{d v}",
        ),
        FormattedBarVariation(
            option_number=3,
            start_fret=16,
            start_string=3,
            alphatex_bar=":8 16.3{d ac b (0 4)} :16 16.3{b (0 4)} :8 16.3{d v}",
        ),
    ]


def test_extract_number_from_words_or_digits():
    assert extract_number_from_words_or_digits("option two") == 2
    assert extract_number_from_words_or_digits("option 3") == 3
    assert extract_number_from_words_or_digits("starting at the 12th fret") == 12
    assert extract_number_from_words_or_digits("twelfth fret") == 12


def test_voice_select_variation_by_option_and_by_fret_then_commit():
    initial_state = VoiceSessionState(
        committed_bars_alphatex=[],
        active_bar_variations=build_sample_bar_55_variations(),
        selected_option_number=1,
        beats_per_minute=92.0,
    )

    # 1. Teacher says "Option three"
    result_option_3 = apply_voice_command("Option three", initial_state)
    assert result_option_3.action_type == "select_variation"
    assert result_option_3.updated_state.selected_option_number == 3

    # 2. Teacher says "Actually 12th fret" -> selects Option 2 (start_fret == 12)
    result_fret_12 = apply_voice_command("Actually 12th fret", result_option_3.updated_state)
    assert result_fret_12.action_type == "select_variation"
    assert result_fret_12.updated_state.selected_option_number == 2

    # 3. Teacher says "Next bar" -> commits Option 2 into committed_bars_alphatex
    result_commit = apply_voice_command("Next bar", result_fret_12.updated_state)
    assert result_commit.action_type == "commit_bar"
    assert result_commit.updated_state.committed_bars_alphatex == [
        ":8 12.2{d ac b (0 4)} :16 12.2{b (0 4)} :8 12.2{d v}"
    ]
    assert result_commit.updated_state.active_bar_variations == []

    # 4. Teacher says "Undo" -> removes the committed bar
    result_undo = apply_voice_command("Undo", result_commit.updated_state)
    assert result_undo.action_type == "undo_bar"
    assert result_undo.updated_state.committed_bars_alphatex == []


def test_voice_record_play_and_tempo_commands():
    state = VoiceSessionState(committed_bars_alphatex=[], active_bar_variations=[])

    assert apply_voice_command("Record bar", state).action_type == "record_bar"
    assert apply_voice_command("Simulate bar", state).action_type == "simulate_bar"
    assert apply_voice_command("Play", state).action_type == "play_score"
    assert apply_voice_command("Stop", state).action_type == "stop_score"

    tempo_result = apply_voice_command("Set tempo 110", state)
    assert tempo_result.action_type == "set_tempo"
    assert tempo_result.updated_state.beats_per_minute == 110.0
