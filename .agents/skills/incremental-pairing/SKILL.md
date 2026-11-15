---
name: incremental-pairing
description: Enforces small, human-understandable code changes (~50-150 lines max per turn, 1-2 files at a time) with clear plain-English explanations of the problem, data flow, and trade-offs BEFORE and AFTER writing code. Activate on every feature, refactor, or bugfix in Scoreline.
---

# Incremental Pairing & Explain-First Workflow

The primary goal in Scoreline is that the user **always understands every piece of code being built** and makes every architectural decision. Never dump hundreds or thousands of lines of code across many files in a single turn.

## 1. Scope Rules (Hard Limits per Turn)
- **Align Before Coding:** Agree on language, backend, libraries, and file structure before writing implementation code.
- **Guitar-Only Focus:** Scoreline is focused strictly on **Guitar**.
- **1 Concept / 1–2 Files per Step:** Touch at most 1–2 files per turn (~50–150 lines of net change).
- **Pause Between Steps:** Build one piece at a time, explain how it works, verify it, commit it, and wait for the user's "go ahead" before building the next piece.

## 2. How to Structure Every Coding Turn
1. **Explain the "What & Why" First (3–5 bullets):**
   - Which 1–2 files are changing and why.
   - How data flows in (`inputs`) and out (`outputs`).
   - Any key math, DSP, or architecture trade-off in plain English.
2. **Make the Minimal Edit:**
   - Keep functions short, single-purpose, and readable.
3. **Walk Through the Diff & Commit:**
   - Link directly to the exact lines changed (`[file](file:///path#L10-L30)`).
   - Provide a 1-command way to verify it.
   - Commit and push each verified step to `origin/main` (`https://github.com/akhilsrivatsa/scoreline`).
   - Stop and ask before moving to the next step.
