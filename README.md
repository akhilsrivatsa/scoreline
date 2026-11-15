# Scoreline

**Playthrough-to-Score Studio & Voice-First AI Notation Editor ("Cursor for Sheet Music & Tabs").**

Built multi-instrument from day one: **6/7-String Guitar, Drop D Guitar, 4-String Bass, Piano, and Transposing Winds (Eb Alto Saxophone)**.

## Quick Start

```bash
cd ~/Projects/scoreline
nvm use          # Uses Node 20.20.2 (.nvmrc)
npm run dev      # Opens http://localhost:3000 (or pass -- -p 3010)
```

## Documentation
- **[docs/WALKTHROUGH.md](docs/WALKTHROUGH.md):** V1 commit-by-commit guide, end-to-end data flow, and 5 quick UI tests.
- **[docs/PRODUCT_AND_ARCHITECTURE.md](docs/PRODUCT_AND_ARCHITECTURE.md):** Core product thesis ("Cursor for Sheet Music & Tabs") and Phase 2–4 roadmap (online music lesson room, AI mistake detection, practice homework, scheduling & payments).

Run strict TypeScript check and unit tests:
```bash
npm run typecheck
npm test
```

## Architecture & File Map

### 1. Pure TypeScript Musical Engine (`src/engine/`)
Zero React/DOM dependencies — 100% unit-tested (`10/10` passing):
- `instruments.ts` — `InstrumentProfile` definitions (tunings, string counts, clefs, `+9` Eb transposition) & fretboard position enumerator.
- `pitchDetector.ts` — High-speed (`6ms` hop) McLeod Pitch Method (NSDF) fundamental frequency detector + shred plateau vs. smooth bend (`+1..3` semitones) & palm-mute segmenter.
- `rhythmQuantizer.ts` — Sample-accurate metronome beat-grid quantizer with **`captureSpeedRatio`** (`0.5x` / `0.75x` / `1.0x` slow-down shred capture) and readable duration decomposition.
- `viterbiSolver.ts` — Dynamic-programming shortest-path `(string, fret)` solver minimizing hand stretches, neck jumps, and webcam/user `HandZoneConstraint` penalties (with direct clef pass-through for Piano/Winds).
- `alphaTexSerializer.ts` — Bidirectional `Score` ↔ `AlphaTex` serializer plus `extractBarSlice` / `replaceBarSlice` for bar-scoped diffs.
- `voiceCommandEngine.ts` — `<1ms` offline deterministic voice/text command parser (bend relocation, neck position re-fretting, string shifting, palm mutes, hammer-ons, vibrato, slides, transposing, bar repeats, and hands-free transport).
- `musicXmlExporter.ts` — Native MusicXML 4.0 (`score-partwise`) serializer with guitar `<string>`, `<fret>`, and `<bend-alter>` technical tags.
- `presets.ts` — Built-in multi-instrument demo scores (Blues Bend Lesson, 176 BPM Neoclassical Shred, Drop-D Pedal Riff, Eb Alto Sax Bebop Line).

### 2. Studio Web Application (`src/app/` & `src/components/`)
- `src/app/api/ai/edit/route.ts` — Runs deterministic local grammar first, escalating open-ended musical prompts to Gemini (`@google/genai`, `gemini-3.8-flash`, `store: false` structured JSON).
- `src/components/PlaythroughRecorder.tsx` — Raw instrument `WebAudio` capture (`echoCancellation/noiseSuppression/autoGainControl: false`), click track, `0.5x–1.0x` capture speed, webcam neck-zone framing guide, and 1-click synthetic guitar DSP test.
- `src/components/VoiceAndCmdKBar.tsx` — Hands-free Web Speech copilot (auto-paused while recording instrument audio) + `Cmd+K` bar + Cursor-style red/green bar diff preview.
- `src/components/ScoreCanvas.tsx` — `@coderline/alphatab` Bravura engraving, SoundFont synth player, `.gp` (Guitar Pro 7/8) binary exporter, and `.gp` file importer.
- `src/components/FretboardInspector.tsx` — Interactive 18-fret visualizer with 1-click Position Re-Fretter (`Open`, `5th`, `7th`, `9th`, `12th`) and pitch-preserving string shifting.
- `src/components/LessonNotesPanel.tsx` — Live AlphaTex source split-pane + bar-pinned Teacher & AI Mistake Flag lesson notes.
