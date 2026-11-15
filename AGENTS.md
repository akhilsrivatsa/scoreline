# Scoreline Engineering Guidelines

## Context & Architecture Docs
- Start by reading [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md) (what is built in V1 and how each slice connects) and [docs/PRODUCT_AND_ARCHITECTURE.md](docs/PRODUCT_AND_ARCHITECTURE.md) (product thesis + Phase 2–4 roadmap for live lesson rooms, AI wrong-note flagging, scheduling, and payments).
- Always follow [.agents/skills/incremental-pairing/SKILL.md](.agents/skills/incremental-pairing/SKILL.md) so the user understands every step before and after code is written.
- For `AlphaTex` syntax rules, read [.agents/skills/alphatex/SKILL.md](.agents/skills/alphatex/SKILL.md).

## Collaboration & Code Velocity Rules
- **Always Understandable (No Code Dumps):** Follow the `incremental-pairing` skill strictly. Limit changes to **1–2 files (~50–150 lines max)** per turn. Explain inputs, outputs, and trade-offs in plain English before moving to the next step, and pause for confirmation between steps.
- **Guitar-Only Focus:** Focus strictly on **Guitar** (6-string standard, Drop D, alternate guitar tunings, 7-string). Still route string count and open-string MIDI pitches through `InstrumentProfile` (rather than hardcoding 6 strings), but do not add non-guitar instruments (piano, horns, etc.).
- **Engine Purity:** Core algorithms (`src/engine/` — guitar `InstrumentProfile`, Viterbi fretboard solver, beat-grid quantizer, `AlphaTex` serializer/bar-slicer) must be pure TypeScript modules with zero React/DOM dependencies and unit tests (`npm test`).
- **Compiler-Checked AI Edits:** Any LLM or voice-generated `AlphaTex` diff must be validated against AlphaTab's parser before mutating studio state, with previous state pushed onto the undo stack.
- **Raw Instrument Audio:** Always disable browser voice filters (`echoCancellation: false`, `noiseSuppression: false`, `autoGainControl: false`) when capturing guitar audio.

## Local Environment Notes
- **Node Version:** Use Node `20.20.2` (`.nvmrc`; installed at `~/.nvm/versions/node/v20.20.2/bin`).
- **Gemini SDK:** Always use `@google/genai` (`ai.interactions.create` with `gemini-3.8-flash` and `store: false`), never the deprecated `@google/generative-ai` package.
