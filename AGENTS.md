# Scoreline Engineering Guidelines

## Context & Architecture Docs
- Start by reading [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md) (what is built in V1 and how each slice connects) and [docs/PRODUCT_AND_ARCHITECTURE.md](docs/PRODUCT_AND_ARCHITECTURE.md) (product thesis + Phase 2–4 roadmap for live lesson rooms, AI wrong-note flagging, scheduling, and payments).
- For `AlphaTex` syntax rules, read [.agents/skills/alphatex/SKILL.md](.agents/skills/alphatex/SKILL.md).

## Collaboration & Code Velocity Rules
- **No Black-Box Dumps:** Build in small, reviewable vertical slices (2-4 files per slice). Explain data flow and trade-offs clearly before moving to the next slice, and leave changes cleanly inspectable via `git diff`.
- **Engine Purity:** Core algorithms (`src/engine/` — `InstrumentProfile`, Viterbi fretboard solver, beat-grid quantizer, `AlphaTex` serializer/bar-slicer) must be pure TypeScript modules with zero React/DOM dependencies and unit tests (`npm test`).
- **Multi-Instrument Ready:** Never hardcode 6-string standard guitar. Route string count, open-string MIDI pitches, clef, transposition, and tab/notation flags through `InstrumentProfile`.
- **Compiler-Checked AI Edits:** Any LLM or voice-generated `AlphaTex` diff must be validated against AlphaTab's parser before mutating studio state, with previous state pushed onto the undo stack.
- **Raw Instrument Audio:** Always disable browser voice filters (`echoCancellation: false`, `noiseSuppression: false`, `autoGainControl: false`) when capturing musical instruments.

## Local Environment Notes
- **Node Version:** Use Node `20.20.2` (`.nvmrc`; installed at `~/.nvm/versions/node/v20.20.2/bin`).
- **Gemini SDK:** Always use `@google/genai` (`ai.interactions.create` with `gemini-3.8-flash` and `store: false`), never the deprecated `@google/generative-ai` package.
