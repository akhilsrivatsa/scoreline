# Scoreline Engineering Guidelines

## 1. Agreed Tech Stack & Architecture
- **Backend (`backend/`):** Python 3.12 (`FastAPI`, `pytest`, `numpy`, `librosa`). Owns all guitar domain logic: tuning & fretboard math, Viterbi `(string, fret)` path solver, rhythm quantizer, audio pitch/bend detection, `AlphaTex` tab generation, and Voice/LLM tab edits.
- **Frontend (`frontend/`):** Plain React + HTML/CSS + TypeScript compiled with Vite, plus `@coderline/alphatab` for rendering and playing back Guitar Pro notation.
- **Guitar-Only Scope:** Focus strictly on **Guitar** (Standard, Drop D, Half-Step Down, 7-String, etc.).
- **100% Hands-Free Voice Input:** The player's hands are holding the guitar. Avoid requiring keyboard or mouse input during tab creation — recording bars, choosing among the 4–5 generated fretboard variations (*"Option 2"*, *"7th fret"*), and editing tabs must all work by voice.
- **Bar-by-Bar Workflow:** Optimize for recording 1 bar (or short lick) at a time and cutting tab-writing time by 90%.

## 2. Workflow Modes (`peer-code-mode` vs. `hybrid-loop`)
The user can switch between two workflow skills at any time:
- **Peer Code Mode (Default — [.agents/skills/peer-code-mode/SKILL.md](.agents/skills/peer-code-mode/SKILL.md)):**
  - **Always ask for approval BEFORE creating or editing any file.**
  - Explain **what** we are building, **why**, and **inputs/outputs** in plain English first (`1–2 files`, `~50–150 lines max`).
  - Leave modified/new files uncommitted in the IDE's **Git Changes** panel. Only run `git commit` and `git push` after the user explicitly approves.
- **Hybrid Loop Mode ([.agents/skills/hybrid-loop/SKILL.md](.agents/skills/hybrid-loop/SKILL.md)):**
  - Activated when the user says *"use hybrid loop"* (or asks to run tasks autonomously).
  - Execute tasks end-to-end autonomously (write files, run `pytest`, fix issues until green) without asking before each file edit, then present a clear walkthrough of the changes.

## 3. Code Documentation & Naming Standard (`function-docstrings`)
- Always follow [.agents/skills/function-docstrings/SKILL.md](.agents/skills/function-docstrings/SKILL.md):
  - **Zero Abbreviated Variable Names:** Never use short forms like `env`, `sec`, `idx`, `n`, `t`, `rng`, `freq`, or `hf`. Always write out full, readable words (`attack_envelope`, `duration_seconds`, `start_sample_index`, `time_in_seconds`, `frequencies_in_hertz`).
  - **Complete Function Docstrings:** Every function must document: (1) **What it does**, (2) **Inputs**, (3) **Outputs**, (4) **Use Cases**, and (5) **Concrete Example of Input and Output**.
