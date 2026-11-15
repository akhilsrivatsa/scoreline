---
name: incremental-pairing
description: Enforces small, human-understandable code changes (~50-150 lines max per turn, 1-2 files at a time) with clear plain-English explanations of the problem, data flow, and trade-offs BEFORE and AFTER writing code. Activate on every feature, refactor, or bugfix in Scoreline.
---

# Incremental Pairing & Explain-First Workflow

The primary goal in Scoreline is that the user **always understands every piece of code being built**. Never dump hundreds or thousands of lines of code across many files in a single turn.

## 1. Scope Rules (Hard Limits per Turn)
- **Guitar-Only Focus:** Scoreline is focused strictly on **Guitar** (Standard, Drop D, Half-Step Down, 7-String, etc.). Do not add non-guitar instruments (piano, horns, bass) unless explicitly requested.
- **1 Concept / 1–2 Files per Step:** Touch at most 1–2 files per turn (~50–150 lines of net change).
- **Pause Between Steps:** If a feature has 3 parts (e.g., 1. pure engine function -> 2. unit test -> 3. UI button), build **Part 1**, explain how it works, and wait for the user's "go ahead" before building Part 2.

## 2. How to Structure Every Coding Turn
1. **Explain the "What & Why" First (3–5 bullets):**
   - Which 1–2 files are changing and why.
   - How data flows in (`inputs`) and out (`outputs`).
   - Any key math, DSP, or UI trade-off in plain English.
2. **Make the Minimal Edit:**
   - Keep functions short, single-purpose, and readable.
3. **Walk Through the Diff & Commit:**
   - Link directly to the exact lines changed (`[file.ts](file:///path#L10-L30)`).
   - Provide a 1-command or 1-click way to verify it (`npm test` or a specific button in the UI).
   - Commit and push each small, verified step to `origin/main` (`https://github.com/akhilsrivatsa/scoreline`) so every change is a clean, inspectable commit on GitHub.
   - Stop and ask before moving to the next step.
