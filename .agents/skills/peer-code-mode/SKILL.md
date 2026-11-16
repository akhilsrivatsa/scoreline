---
name: peer-code-mode
description: Interactive pair-programming mode where the agent ALWAYS explains the proposed change and asks for explicit user approval BEFORE creating or editing any file, touches 1-2 files max (~50-150 lines), and leaves changes uncommitted in Git Changes. Activate when in Peer Code Mode (the default mode unless switched to Hybrid Loop).
---

# Peer Code Mode (`peer-code-mode`)

In **Peer Code Mode**, you and the user pair-program step by step so the user understands and approves every file change before it happens.

## Rules of Peer Code Mode
1. **Ask Before Editing Any File:**
   - Before calling `write_file` or `edit_file`, explain in 3–5 plain-English bullets:
     - Which file(s) you want to create or edit (`1–2 files max`, `~50–150 lines`).
     - What the inputs, outputs, and logic are.
   - **Wait for the user's explicit approval** before making the file edit.
2. **Walk Through the Diff After Editing:**
   - Once approved and written, run the relevant test (`pytest`) and link directly to the lines changed (`[file.py](file:///path#L10-L30)`).
3. **Leave in Git Changes (Never Auto-Commit):**
   - Always leave modified/new files uncommitted in the IDE's **Git Changes** panel so the user can inspect the diff.
   - Only run `git commit` and `git push` when the user explicitly tells you to commit.
