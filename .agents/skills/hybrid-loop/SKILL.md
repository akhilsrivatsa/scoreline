---
name: hybrid-loop
description: Autonomous execution mode where the agent works through tasks end-to-end (writing code, running pytest, and fixing issues autonomously without asking permission before each file edit). Activate when the user requests "hybrid loop" or autonomous task execution.
---

# Hybrid Loop Mode (`hybrid-loop`)

In **Hybrid Loop Mode**, the agent executes the requested task(s) autonomously end-to-end without pausing to ask permission before every file edit.

## Rules of Hybrid Loop Mode
1. **Autonomous Build-Test-Fix Loop:**
   - Create and edit the necessary files for the assigned task(s) directly.
   - Run automated tests (`pytest` / build checks) and iterate autonomously until all tests pass.
2. **Keep Code Modular & Readable:**
   - Even when running autonomously, keep individual files small, well-structured, and easy to understand, and provide a clear summary with file links when the loop finishes.
3. **Git Handling:**
   - Leave completed changes in **Git Changes** for inspection unless the user explicitly asks to auto-commit/push at the end of the loop.
