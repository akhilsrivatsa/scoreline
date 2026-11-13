---
name: alphatex
description: Authoritative quick-reference for AlphaTex sheet music & tablature syntax (@coderline/alphatab) used across Scoreline's serializer, parser validator, and Voice / Cmd+K AI edits. Activate whenever generating, parsing, or diffing AlphaTex notation.
---

# AlphaTex Notation Reference (Scoreline)

Scoreline uses **AlphaTex** (`@coderline/alphatab`) as its human-readable, diffable text representation of musical scores across both **fretted instruments** (Guitar, Bass, Ukulele) and **non-fretted instruments** (Piano, Horns, Strings).

## 1. Document Structure
Every AlphaTex document splits into **Metadata Header** and **Bars Body** separated by a standalone period `.`:

```text
\title "Song Title"
\tempo 120
\staff{score tabs}
\tuning E4 B3 G3 D3 A2 E2
.
\ts 4 4 :8 5.3 7.3 8.3{b (0 4)} :4 5.3 | :2 (0.6 2.5 2.4){pm} :2 r
```

- **Header metadata:**
  - `\title "..."`, `\artist "..."`, `\tempo <BPM>`
  - `\staff{score tabs}` for fretted instruments; `\staff{score}` for non-fretted standard notation.
  - `\tuning <String1> ... <StringN>` ordered **highest string (1) to lowest string (N)** (e.g., Standard 6-String Guitar: `E4 B3 G3 D3 A2 E2`).
  - `\clef G2` (treble, default) or `\clef F4` (bass).
- **Header terminator:** A standalone `.` before bar 1.
- **Bar separator:** `|` separates measures.

## 2. Durations & Rests
- `:1` (whole), `:2` (half), `:4` (quarter), `:8` (eighth), `:16` (sixteenth), `:32` (thirty-second).
- Duration persists for subsequent notes until a new `:N` token appears.
- Rests: `r` (e.g., `:4 r` = quarter rest).
- Dotted duration: `{d}` on the note/rest/chord (e.g., `:4 5.3{d}`).
- Tuplets: `{tu 3}` (triplets).

## 3. Notes & Chords
- **Fretted (`fret.string`):** `7.3` = **7th fret on string 3** (G string). `0.6` = open 6th string.
- **Non-fretted (`PitchOctave`):** `C4`, `F#4`, `Eb5`.
- **Chords:** Group simultaneous notes in parentheses: `(0.6 2.5 2.4)` or `(C4 E4 G4)`.

## 4. Articulations & Effects (`{...}` after note or chord)
- **Bend (`b`):** Units are **quarter-tones** (`1 semitone = 2`, `whole step / 2 semitones = 4`, `1.5 steps = 6`):
  - Bend up whole step from fret 8 to pitch of fret 10: `8.3{b (0 4)}`
  - Bend up and release: `8.3{b (0 4 0)}`
  - Pre-bend whole step: `8.3{b (4 4)}`
- **Palm Mute:** `{pm}`
- **Hammer-On / Pull-Off:** `{h}` (placed on the first note of the legato pair)
- **Slide:** `{sl}` (legato slide to next note)
- **Vibrato:** `{v}`
- **Tied Note:** `{-}` on the destination note (e.g., tying across a barline).
