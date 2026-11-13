# Scoreline

Playthrough-to-Score Studio & Voice-First AI Music Notation Editor ("Cursor for Sheet Music & Tabs").

Built multi-instrument from day one: Guitar (6/7/8-string), Bass (4/5-string), Ukulele, Piano, Horns/Woodwinds, and Strings.

## Core Pipeline
1. **Capture:** Raw instrument `WebAudio` + sample-accurate metronome + optional webcam hand-zone guide
2. **Transcribe:** Pitch/onset extraction + Beat-Grid Quantizer + Biomechanical Viterbi Solver (for fretted instruments) or Direct Clef Mapper (for non-fretted instruments)
3. **Edit:** Bidirectional `AlphaTex` <-> Score AST with Hands-Free Voice Commands & `Cmd+K` diffs
4. **Export:** Native Guitar Pro (`.gp`), Engraved PDF, and MusicXML 4.0
