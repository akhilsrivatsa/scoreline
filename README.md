# FretFlow

Playthrough-to-Tab Studio & Voice-First AI Tab Editor ("Cursor for Guitar Pro").

## Core Pipeline
1. **Capture:** Raw instrument `WebAudio` + sample-accurate metronome + webcam neck guide
2. **Transcribe:** `@spotify/basic-pitch` + MediaPipe `HandLandmarker` + Viterbi Fretboard Solver + Beat-Grid Quantizer
3. **Edit:** Bidirectional `AlphaTex` <-> Score AST with Hands-Free Voice Commands & `Cmd+K` diffs
4. **Export:** Native Guitar Pro (`.gp`), Engraved PDF, and MusicXML 4.0
