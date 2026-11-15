# Scoreline Engineering Guidelines

## 1. Agreed Tech Stack & Architecture
- **Backend (`backend/`):** Python 3.12 (`FastAPI`, `pytest`, `numpy`, `librosa`). Owns all guitar domain logic: tuning & fretboard math, Viterbi `(string, fret)` path solver, rhythm quantizer, audio pitch/bend detection, `AlphaTex` tab generation, and Voice/LLM tab edits.
- **Frontend (`frontend/`):** Plain React + HTML/CSS + TypeScript compiled with Vite, plus `@coderline/alphatab` for rendering and playing back Guitar Pro notation.
- **Guitar-Only Scope:** Focus strictly on **Guitar** (Standard, Drop D, Half-Step Down, 7-String, etc.).

## 2. Core Collaboration Rules
- **Always Understandable (No Code Dumps):** Follow [.agents/skills/incremental-pairing/SKILL.md](.agents/skills/incremental-pairing/SKILL.md) on every turn:
  - Touch at most **1–2 files (~50–150 lines max)** per step.
  - Explain **what** we are building, **why**, and **inputs/outputs** in plain English before and after writing code.
  - Commit and push each verified step to `origin/main` and pause for confirmation before moving to the next step.
