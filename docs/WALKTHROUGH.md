# Scoreline V1 — Engineering Walkthrough & Codebase Guide

**Repository:** `/Users/akhil/Projects/scoreline`  
**Local Dev Server:** `npm run dev` (or `npm run dev -- -p 3010`)

---

## 1. End-to-End Data Flow

```mermaid
flowchart LR
    MIC["1. Raw Mic / DI PCM (Voice Filters OFF)"] --> DSP["2. NSDF Pitch & Bend Detector (6ms hop)"]
    DSP --> Q["3. Beat-Grid Quantizer (0.5x-1.0x Capture Speed)"]
    CAM["Webcam Neck Zone [minFret, maxFret]"] --> VIT["4. Viterbi Path Solver (Multi-Instrument)"]
    Q --> VIT
    VIT --> ATEX["5. Canonical AlphaTex Source"]
    VOICE["Hands-Free Voice / Cmd+K Diffs"] <--> ATEX
    ATEX --> OUT["6. AlphaTab Score + Synth + .gp / PDF / MusicXML"]
```

---

## 2. Commit-by-Commit Code Tour (`git log`)

Instead of a monolithic dump, the repository separates the **pure math/DSP engine** (`src/engine/`) from the **Next.js + AlphaTab Studio UI** (`src/components/`, `src/app/`):

### Slice 1 — Multi-Instrument Profiles, Quantizer, Viterbi Solver & `AlphaTex` (`31733e0`)
- **[src/engine/instruments.ts](../src/engine/instruments.ts):** Defines `InstrumentProfile` across both **fretted** instruments (`6-String Standard`, `Drop D`, `7-String`, `4-String Bass`) and **non-fretted** instruments (`Piano`, `Eb Alto Saxophone` with `+9` semitone concert-to-written transposition).
- **[src/engine/rhythmQuantizer.ts](../src/engine/rhythmQuantizer.ts):** Snaps raw note timings onto a metronome-locked 16th-note grid, supports **`captureSpeedRatio`** (`0.5x` / `0.75x` / `1.0x` so fast `180 BPM` shred runs can be tracked cleanly at half speed while outputting `\tempo 180`), and decomposes durations/rests into clean notation symbols.
- **[src/engine/viterbiSolver.ts](../src/engine/viterbiSolver.ts):** Dynamic-programming shortest-path `(string, fret)` solver (`solveBarsForInstrument`). Prunes `>5`-fret stretches, preserves hand anchor position across open-string pedal notes (`0.6`), locks tied notes to the same string, and enforces webcam/user `HandZoneConstraint` boxes.
- **[src/engine/alphaTexSerializer.ts](../src/engine/alphaTexSerializer.ts):** Converts solved bars into `AlphaTex` (`fret.string` + quarter-tone bends `8.3{b (0 4)}`) and provides `extractBarSlice` / `replaceBarSlice` for bar-scoped diffs.

### Slice 2 — Fast Shred/Bend DSP, Voice Command Grammar & MusicXML 4.0 (`cdb1ef7`)
- **[src/engine/pitchDetector.ts](../src/engine/pitchDetector.ts):** Pure TypeScript **McLeod Pitch Method (Normalized Square Difference Function, NSDF)** with parabolic peak interpolation at a `6ms` hop:
  - Separates **discrete fretted pitch plateaus** (`>=35ms`, catching 16+ notes/sec legato/shred runs without needing strong pick transients) from **continuous smooth pitch ramps** on a single onset (auto-classified as half/whole-step string bends).
- **[src/engine/voiceCommandEngine.ts](../src/engine/voiceCommandEngine.ts):** `<1ms` offline deterministic musician grammar (`applyLocalVoiceCommand`, `refretAlphaTexBarToZone`, `shiftStringSamePitch`). Handles bend relocation (*"In bar 2 move the bend from 6th fret to 8th fret going to 10th"*), position shifts (*"Move bar 1 to 7th position"*), palm mutes, hammer-ons, slides, vibrato, octave/semitone transposing, bar duplication, and transport (*"Play at half speed"*, *"Undo"*).
- **[src/engine/musicXmlExporter.ts](../src/engine/musicXmlExporter.ts):** Serializes `AlphaTex` into valid **MusicXML 4.0** (`<staff-tuning>`, `<technical><string>`, `<fret>`, `<bend-alter>`) for Sibelius, Dorico, Finale, and MuseScore.
- **Unit Tests:** [src/engine/engine.test.ts](../src/engine/engine.test.ts) + [src/engine/dspAndVoice.test.ts](../src/engine/dspAndVoice.test.ts) (`10/10` passing).

### Slice 3 & 4 — Interactive Next.js Studio, AlphaTab Synth & Exports (`a38069f`)
- **[src/app/api/ai/edit/route.ts](../src/app/api/ai/edit/route.ts):** `/api/ai/edit` runs `applyLocalVoiceCommand` first (`<1ms`, zero API key needed), and escalates open-ended musical prompts to `@google/genai` (`gemini-3.8-flash`, `interactions.create` with `store: false` and structured JSON schema).
- **[src/components/ScoreCanvas.tsx](../src/components/ScoreCanvas.tsx):** `@coderline/alphatab` Bravura engraving + `sonivox.sf2` SoundFont synth playback + binary **Guitar Pro 7/8 (`.gp`)** export (`Gp7Exporter`) & `.gp` file import.
- **[src/components/PlaythroughRecorder.tsx](../src/components/PlaythroughRecorder.tsx):** Raw instrument capture (`echoCancellation/noiseSuppression/autoGainControl: false`), click track, `0.5x / 0.75x / 1.0x` capture speed, webcam neck-zone framing overlay, and a **1-click "Simulate Guitar Take (DSP Test)"** button that synthesizes harmonic guitar PCM (with a whole-step bend) and runs the full DSP → Viterbi → Score pipeline live.
- **[src/components/VoiceAndCmdKBar.tsx](../src/components/VoiceAndCmdKBar.tsx):** Hands-Free Web Speech copilot (automatically paused whenever recording guitar audio) + `⌘K` prompt bar + **Cursor-style Red/Green Bar Diff banner** with Keep/Revert.
- **[src/components/FretboardInspector.tsx](../src/components/FretboardInspector.tsx) & [src/components/LessonNotesPanel.tsx](../src/components/LessonNotesPanel.tsx):** Interactive 18-fret neck visualizer with 1-click neck-zone re-fretting, pitch-preserving string shift (`String ↑/↓`), live `AlphaTex` code split-pane, and bar-pinned teacher/AI lesson coaching notes.

---

## 3. Five Quick Smoke Tests in the UI

1. **Voice / `Cmd+K` Bend Edit:** Click the chip **`"In bar 2 move the bend from 6th fret to 8th fret going to 10th"`** → verify red/green bar diff (`- :2 6.3{b (0 4)}` → `+ :2 8.3{b (0 4)}`) and instant score re-engraving.
2. **Raw Audio → Tab DSP Without Hardware:** Click **`Simulate Guitar Take (DSP Test)`** → generates `22,050 Hz` harmonic guitar PCM with timing jitter + Bar 2 whole-step bend and solves into playable tab.
3. **Position Re-Fretting:** Click **`5th Pos (5–9)`** vs. **`9th Pos (9–13)`** or **`String ↑ / ↓`** in the Fretboard Solver bar to shift string/fret assignments while preserving concert pitches.
4. **Multi-Instrument Mode:** Switch preset dropdown to **`Demo: Neoclassical Shred (176 BPM)`** (with `0.5x Slow` synth) or **`Demo: Jazz Motif (Alto Sax Eb)`**.
5. **Exports:** Click **`Export .gp`**, **`MusicXML`**, or **`Print / PDF`** in the top-right header.
