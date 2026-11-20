import React, { useEffect, useRef, useState } from "react";
import * as alphaTab from "@coderline/alphatab";

const BACKEND_API_BASE_URL = "http://localhost:8000";

export interface FormattedBarVariation {
  option_number: number;
  start_fret: number;
  start_string: number;
  alphatex_bar: string;
}

const INITIAL_SCORE_ALPHATEX = `\\title "Another Day Solo (Scoreline Studio)"
\\tempo 92
\\staff{score tabs}
\\tuning E4 B3 G3 D3 A2 E2
.
\\ts 4 4 :1 r`;

/**
 * What it does:
 *     Builds the full multi-bar AlphaTex score string by combining all locked-in
 *     bars (`committedBarsAlphatex`) with the currently highlighted variation
 *     from `activeBarVariations` (if a bar is currently being reviewed).
 *
 * Inputs:
 *     - committedBarsAlphatex (string[]): Bars already locked into the song.
 *     - activeBarVariations (FormattedBarVariation[]): The 3-5 neck options for the current bar.
 *     - selectedOptionNumber (number): Which 1-based option is currently highlighted.
 *     - beatsPerMinute (number): Song tempo in BPM.
 *
 * Outputs:
 *     - string: Complete AlphaTex document ready for AlphaTab engraving and playback.
 *
 * Use Cases:
 *     - Updates the main Guitar Pro score canvas immediately whenever the user
 *       switches from Option 1 to Option 2 ("12th fret") or commits a bar ("Next bar").
 *
 * Example:
 *     Input:
 *         buildPreviewScoreAlphatex([":8 12.2{d ac b (0 4)}"], [], 1, 92)
 *     Output:
 *         '\\title "Another Day Solo (Scoreline Studio)"\\n\\tempo 92\\n...\\n\\ts 4 4 :8 12.2{d ac b (0 4)}'
 */
export function buildPreviewScoreAlphatex(
  committedBarsAlphatex: string[],
  activeBarVariations: FormattedBarVariation[],
  selectedOptionNumber: number,
  beatsPerMinute: number
): string {
  const previewBars: string[] = [...committedBarsAlphatex];
  if (activeBarVariations.length > 0) {
    const selectedVariation =
      activeBarVariations.find(
        (variation) => variation.option_number === selectedOptionNumber
      ) ?? activeBarVariations[0];
    previewBars.push(selectedVariation.alphatex_bar);
  }

  const joinedBars = previewBars.length > 0 ? previewBars.join(" | ") : ":1 r";
  const roundedTempo = Math.round(beatsPerMinute);
  return [
    '\\title "Another Day Solo (Scoreline Studio)"',
    `\\tempo ${roundedTempo}`,
    "\\staff{score tabs}",
    "\\tuning E4 B3 G3 D3 A2 E2",
    ".",
    `\\ts 4 4 ${joinedBars}`,
  ].join("\n");
}

/**
 * What it does:
 *     Renders the main Scoreline Guitar Studio interface:
 *     1. Initializes `@coderline/alphatab` inside `scoreContainerRef` to engrave
 *        standard notation + 6-string guitar tablature and load the SoundFont synth.
 *     2. Connects to the Python FastAPI backend (`POST /api/simulate-bar` and
 *        `POST /api/voice-command`) to generate the 3-5 fretboard variations across
 *        the 24-fret neck and switch/commit them via voice or click.
 *
 * Inputs:
 *     - None (top-level React component).
 *
 * Outputs:
 *     - React.JSX.Element: The rendered Guitar Tab Studio page.
 *
 * Use Cases:
 *     - Main studio workspace for bar-by-bar guitar tab creation.
 *
 * Example:
 *     Input:
 *         <App />
 *     Output:
 *         Interactive Guitar Pro score view + 3-5 Fretboard Variation Picker cards + Voice Command bar.
 */
export function App(): React.JSX.Element {
  const scoreContainerRef = useRef<HTMLDivElement | null>(null);
  const alphaTabApiRef = useRef<alphaTab.AlphaTabApi | null>(null);

  const [committedBarsAlphatex, setCommittedBarsAlphatex] = useState<string[]>([]);
  const [activeBarVariations, setActiveBarVariations] = useState<FormattedBarVariation[]>([]);
  const [selectedOptionNumber, setSelectedOptionNumber] = useState<number>(1);
  const [beatsPerMinute, setBeatsPerMinute] = useState<number>(92);
  const [fullScoreAlphatex, setFullScoreAlphatex] = useState<string>(INITIAL_SCORE_ALPHATEX);
  const [voiceCommandInput, setVoiceCommandInput] = useState<string>("");
  const [statusMessage, setStatusMessage] = useState<string>(
    "Ready — Simulate or record a bar, then say 'Option 2', '12th fret', or 'Next bar'."
  );
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // Initialize AlphaTab once when the component mounts
  useEffect(() => {
    if (!scoreContainerRef.current) {
      return;
    }

    const settings = new alphaTab.Settings();
    settings.core.tex = true;
    settings.player.enablePlayer = true;
    settings.player.enableCursor = true;
    settings.player.soundFont = "/soundfont/sonivox.sf2";

    const apiInstance = new alphaTab.AlphaTabApi(scoreContainerRef.current, settings);
    alphaTabApiRef.current = apiInstance;
    apiInstance.tex(INITIAL_SCORE_ALPHATEX);

    return () => {
      apiInstance.destroy();
      alphaTabApiRef.current = null;
    };
  }, []);

  // Re-render AlphaTab score whenever fullScoreAlphatex changes
  useEffect(() => {
    if (alphaTabApiRef.current) {
      alphaTabApiRef.current.tex(fullScoreAlphatex);
    }
  }, [fullScoreAlphatex]);

  /**
   * What it does:
   *     Calls `POST /api/simulate-bar` on the Python backend to synthesize either
   *     Bar 55 (bends, slide & hammer-ons) or Bar 57 (15-note ascending shred run)
   *     from Dream Theater's "Another Day" solo and populate the 3-5 fretboard variations.
   *
   * Inputs:
   *     - presetName ("another_day_bar_55" | "another_day_bar_57_shred"): Which test bar to synthesize.
   *
   * Outputs:
   *     - Promise<void>: Updates `activeBarVariations`, `selectedOptionNumber`, and `fullScoreAlphatex`.
   *
   * Use Cases:
   *     - Allows testing the entire audio-to-tab and fretboard variation selector in 1 click without a guitar.
   *
   * Example:
   *     Input:
   *         await handleSimulateGuitarBar("another_day_bar_55")
   *     Output:
   *         Loads 4 playable neck variations (Frets 7, 12, 16, 21) into the Variation Picker.
   */
  async function handleSimulateGuitarBar(
    presetName: "another_day_bar_55" | "another_day_bar_57_shred"
  ): Promise<void> {
    setIsLoading(true);
    try {
      const response = await fetch(`${BACKEND_API_BASE_URL}/api/simulate-bar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preset_name: presetName,
          beats_per_minute: beatsPerMinute,
        }),
      });
      const responseData = await response.json();
      const variations: FormattedBarVariation[] = responseData.variations ?? [];
      setActiveBarVariations(variations);

      // Default to Option 2 (12th/13th fret position) if available, otherwise Option 1
      const defaultOptionNumber = variations.length >= 2 ? variations[1].option_number : 1;
      setSelectedOptionNumber(defaultOptionNumber);

      const updatedPreviewScore = buildPreviewScoreAlphatex(
        committedBarsAlphatex,
        variations,
        defaultOptionNumber,
        beatsPerMinute
      );
      setFullScoreAlphatex(updatedPreviewScore);
      setStatusMessage(
        `Generated ${variations.length} fretboard options across the neck. Say "Option 1..${variations.length}", "12th fret", or "Next bar".`
      );
    } catch (error) {
      setStatusMessage(
        `Could not reach Python backend at ${BACKEND_API_BASE_URL}. Make sure 'uvicorn server:app --reload' is running.`
      );
    } finally {
      setIsLoading(false);
    }
  }

  /**
   * What it does:
   *     Sends a spoken or typed voice command (e.g., "12th fret", "Option 2", "Next bar", "Undo")
   *     to `POST /api/voice-command` on the Python backend and updates the studio state.
   *
   * Inputs:
   *     - spokenTranscript (string): The voice command text to execute.
   *
   * Outputs:
   *     - Promise<void>: Updates `committedBarsAlphatex`, `activeBarVariations`, `selectedOptionNumber`, and `fullScoreAlphatex`.
   *
   * Use Cases:
   *     - Triggered by the hands-free Web Speech listener, quick-command chips, or command input box.
   *
   * Example:
   *     Input:
   *         await handleExecuteVoiceCommand("12th fret")
   *     Output:
   *         Highlights the 12th-fret variation and re-renders the AlphaTab score.
   */
  async function handleExecuteVoiceCommand(spokenTranscript: string): Promise<void> {
    if (!spokenTranscript.trim()) {
      return;
    }
    setIsLoading(true);
    try {
      const response = await fetch(`${BACKEND_API_BASE_URL}/api/voice-command`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          spoken_transcript: spokenTranscript,
          committed_bars_alphatex: committedBarsAlphatex,
          active_bar_variations: activeBarVariations,
          selected_option_number: selectedOptionNumber,
          beats_per_minute: beatsPerMinute,
        }),
      });
      const responseData = await response.json();

      if (responseData.action_type === "simulate_bar") {
        await handleSimulateGuitarBar("another_day_bar_55");
        return;
      }
      if (responseData.action_type === "play_score") {
        alphaTabApiRef.current?.playPause();
        setStatusMessage("Playing score via AlphaTab synth...");
        return;
      }
      if (responseData.action_type === "stop_score") {
        alphaTabApiRef.current?.stop();
        setStatusMessage("Stopped score playback.");
        return;
      }

      setCommittedBarsAlphatex(responseData.committed_bars_alphatex ?? []);
      setActiveBarVariations(responseData.active_bar_variations ?? []);
      setSelectedOptionNumber(responseData.selected_option_number ?? 1);
      setBeatsPerMinute(responseData.beats_per_minute ?? beatsPerMinute);
      setFullScoreAlphatex(responseData.full_score_alphatex ?? fullScoreAlphatex);
      setStatusMessage(responseData.status_message ?? "Applied voice command.");
      setVoiceCommandInput("");
    } catch (error) {
      setStatusMessage(`Error sending command to backend at ${BACKEND_API_BASE_URL}.`);
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="studio-container">
      {/* Top Studio Header */}
      <header className="studio-header">
        <div>
          <h1 className="studio-title">Scoreline</h1>
          <p className="studio-subtitle">
            Hands-Free Bar-by-Bar Guitar Tab Studio • {beatsPerMinute} BPM •{" "}
            {committedBarsAlphatex.length} {committedBarsAlphatex.length === 1 ? "Bar" : "Bars"} Locked
          </p>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className="button-primary"
            disabled={isLoading}
            onClick={() => handleSimulateGuitarBar("another_day_bar_55")}
          >
            Simulate Bar 55 (Bends & Hammer-Ons)
          </button>
          <button
            type="button"
            className="button-secondary"
            disabled={isLoading}
            onClick={() => handleSimulateGuitarBar("another_day_bar_57_shred")}
          >
            Simulate Bar 57 (15-Note Shred Run)
          </button>
          <button
            type="button"
            className="button-secondary"
            onClick={() => alphaTabApiRef.current?.playPause()}
          >
            ▶ Play / Pause Tab
          </button>
        </div>
      </header>

      {/* Voice Status & Command Bar */}
      <section className="voice-command-panel">
        <div className="status-banner">{statusMessage}</div>

        <form
          className="voice-form"
          onSubmit={(event) => {
            event.preventDefault();
            handleExecuteVoiceCommand(voiceCommandInput);
          }}
        >
          <input
            type="text"
            className="voice-input"
            placeholder='Speak or type a voice command: "Option 2", "12th fret", "Next bar", "Undo"...'
            value={voiceCommandInput}
            onChange={(event) => setVoiceCommandInput(event.target.value)}
          />
          <button type="submit" className="button-primary" disabled={isLoading}>
            Run Command
          </button>
        </form>

        <div className="voice-quick-chips">
          <span className="chips-label">Hands-Free Voice Commands:</span>
          {["12th fret", "7th fret", "Option 1", "Option 2", "Next bar", "Undo"].map(
            (chipCommand) => (
              <button
                key={chipCommand}
                type="button"
                className="voice-chip"
                onClick={() => handleExecuteVoiceCommand(chipCommand)}
              >
                "{chipCommand}"
              </button>
            )
          )}
        </div>
      </section>

      {/* 3-5 Fretboard Variations Picker Cards */}
      {activeBarVariations.length > 0 && (
        <section className="variations-section">
          <h2 className="section-heading">
            Detected {activeBarVariations.length} Playable Fretboard Positions Across the 24-Fret Neck
            (Say <em>"Option 1..{activeBarVariations.length}"</em> or <em>"12th fret"</em>, then{" "}
            <em>"Next bar"</em>)
          </h2>
          <div className="variations-grid">
            {activeBarVariations.map((variation) => {
              const isSelected = variation.option_number === selectedOptionNumber;
              return (
                <div
                  key={variation.option_number}
                  className={`variation-card ${isSelected ? "variation-card-selected" : ""}`}
                  onClick={() =>
                    handleExecuteVoiceCommand(`Option ${variation.option_number}`)
                  }
                >
                  <div className="variation-card-header">
                    <span className="variation-option-badge">
                      Option {variation.option_number}
                    </span>
                    <span className="variation-fret-label">
                      Starts at Fret {variation.start_fret} (String {variation.start_string})
                    </span>
                  </div>
                  <code className="variation-alphatex-code">{variation.alphatex_bar}</code>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Main AlphaTab Guitar Pro Score & Tab Canvas */}
      <main className="score-canvas-wrapper">
        <div ref={scoreContainerRef} className="alphatab-surface" />
      </main>
    </div>
  );
}
