# Scoreline — Master Product & Engineering Plan

## 1. Product Goal & Core Thesis
- **Mission:** Cut the time it takes guitarists and guitar teachers to write Guitar Pro tabs by **90%** (turning a 2-hour clicking session into a 10-minute playing + speaking session).
- **Why Existing "AI Tab" Tools Fail:** They try to transcribe an entire mixed MP3 with drifting tempo, drums/bass bleed, and 1 guessed fretboard path—producing 60% accurate "rhythm soup" that takes longer to fix than writing from scratch.
- **How Scoreline Wins (3 Core Constraints):**
  1. **Bar-by-Bar Capture with Locked Metronome:** Record **1 bar (or short lick) at a time** against our sample-accurate click track (`16 slots` per `4/4` bar) so note start, note end, durations (`:4`, `:8`, `:16`), and rests (`r`) are deterministic.
  2. **Array of 4–5 Fretboard Variations:** Any lick only has **3 to 5 playable positions** across a 24-fret guitar neck. Instead of guessing one position and getting it wrong, Scoreline generates **all 4–5 playable neck options** (`Option 1: 3rd fret`, `Option 2: 7th fret`, `Option 3: 12th fret`, etc.).
  3. **100% Hands-Free Voice Control:** A guitarist's hands are holding the guitar and pick. Every action—recording a bar, selecting *"Option 2"* or *"7th fret"*, adding a bend/slide/hammer-on, undoing, or advancing to *"Next bar"*—works by voice with zero keyboard or mouse required.

---

## 2. Agreed Tech Stack & Architecture
- **Backend (`backend/` — Pure Stateless Python 3.12 API):**
  - `FastAPI` + `pytest` + `numpy` + `librosa`
  - Built API-first so the exact same backend can power our web studio, a live Twitch/YouTube OBS overlay, a YouTube lesson Chrome extension, or B2B API licensing.
- **Frontend (`frontend/` — Plain React + HTML/CSS + TypeScript via Vite):**
  - `@coderline/alphatab` for Guitar Pro sheet music/tab rendering, SoundFont synth playback, and `.gp` file export.
  - Browser Web Audio API (`echoCancellation/noiseSuppression/autoGainControl: false`) + Web Speech API for hands-free voice control.

```mermaid
flowchart LR
    AUDIO["1 Bar Guitar Audio (.wav) + BPM"] --> DET["Task 2: Pitch, Pick & Articulation Detector"]
    DET -- "Notes + Start/End Sec" --> QUANT["Task 3: 16-Slot Metronome Quantizer"]
    DET -- "MIDI Pitches" --> FRET["Task 4: 24-Fret Variations Generator (4-5 Options)"]
    QUANT & FRET --> ATEX["Task 5: AlphaTex Tab Serializer"]
    ATEX --> API["Task 6: FastAPI + Voice Command Engine"]
    API --> UI["Task 7 & 8: React + AlphaTab UI + Hands-Free Voice"]
```

---

## 3. Guitar Physics & Testing Strategy (No Live Guitar Required to Iterate)
To test quickly without picking up a physical guitar on every code change—while avoiding "fake beep" blind spots—we will test against **two tiers of audio fixtures**:
1. **Tier A — Synthetic Guitar Articulation Suite (`backend/test_fixtures.py`):**
   - Generates plucked guitar waveforms (`1x, 2x, 3x` string harmonics + exponential decay) for specific techniques:
     - **Picked notes with dynamics:** Soft vs. normal vs. accented pick strokes.
     - **Legato (Hammer-On / Pull-Off):** Instant pitch step (`+1..4` or `-1..4` semitones) with **no pick transient spike**.
     - **String Bends:** Single pick attack followed by a smooth continuous frequency ramp (`+1` or `+2` semitones) passing through microtones.
     - **Vibrato:** Periodic `4–7 Hz` pitch oscillation (`±0.25` semitones) around a central fret.
2. **Tier B — Real Recorded Guitar `.wav` Clips (`backend/sample_wavs/`):**
   - Short 1-bar real clean electric/acoustic guitar `.wav` clips (from open guitar datasets like IDMT-SMT-Guitar / GuitarSet) covering real pick noise (`3–8 kHz` transient burst), string ring bleed, and real bends/hammer-ons/slides.

---

## 4. Step-by-Step Build Checklist (1–2 Files per Step, ~50–150 Lines Max)

### Phase 1 — Audio & Articulation Detection
- [ ] **Task 1: Guitar Test Audio Suite (`backend/synth_guitar.py` + real `.wav` fixtures)**
  - Generate repeatable 1-bar `.wav` arrays for: (a) 4 picked notes on the beat, (b) a legato hammer-on/pull-off phrase, (c) a whole-step bend, and (d) rests/staccato notes.
- [ ] **Task 2: Guitar Note, Pick-Attack & Articulation Detector (`backend/audio_detector.py` + `backend/test_audio_detector.py`)**
  - **Inputs:** Raw audio samples (`float32`), `sample_rate`, `bpm`.
  - **Outputs:** List of `DetectedNote` objects containing:
    - `midi_pitch` (int)
    - `start_sec` and `end_sec` (float)
    - `pick_intensity` (`"soft" | "normal" | "accent" | "none"`)
    - `articulation` (`"picked" | "hammer_on" | "pull_off" | "bend" | "vibrato"`)
    - `bend_semitones` (float, e.g. `0.0`, `1.0`, `2.0`)
  - **How it works:** Combines `librosa.pyin` (harmonic pitch tracking resistant to 12-fret octave glitches) with high-frequency onset flux (`3–8 kHz` pick-click detector) to separate picked notes from hammer-ons/pull-offs and continuous bends.

### Phase 2 — Metronome Quantization & 24-Fret Variations
- [ ] **Task 3: 16-Slot Metronome Grid Quantizer (`backend/quantizer.py` + `backend/test_quantizer.py`)**
  - **Inputs:** List of `DetectedNote` (`start_sec`, `end_sec`), `bpm`, `latency_offset_ms` (default `30ms` for browser mic buffer compensation).
  - **Outputs:** Quantized events (`start_slot` `0..15`, `duration_slots`, `alphatex_duration` like `:4`, `:8`, `:16`, plus auto-inserted rests `r` for silent slots).
- [ ] **Task 4: 24-Fret Variations Generator (`backend/guitar.py` + `backend/test_guitar.py`)**
  - **Inputs:** List of `DetectedNote` pitches + guitar tuning (`Standard E`, `Drop D`, `Eb Standard`, `7-String`).
  - **Outputs:** Array of **3–5 playable `BarVariation`s** across the 24-fret neck (`Option 1` through `Option 5`), ordered from lowest starting fret to highest starting fret, filtering out impossible `>6`-fret stretches.
- [ ] **Task 5: AlphaTex Tab Formatter (`backend/alphatex.py` + `backend/test_alphatex.py`)**
  - **Inputs:** The 3–5 `BarVariation`s + quantized durations & articulations (`{b (0 4)}` for bends, `{h}` for hammer-ons/pull-offs, `{v}` for vibrato, `{pm}` for palm mute).
  - **Outputs:** Ready-to-render `AlphaTex` bar strings for each option, plus full multi-bar score assembly.

### Phase 3 — Voice Commands & FastAPI Backend
- [ ] **Task 6: Hands-Free Voice Command Parser (`backend/voice_commands.py` + `backend/test_voice_commands.py`)**
  - **Inputs:** Spoken transcript + current bar state (`variations` array + committed bars).
  - **Supported Voice Commands:**
    - **Select Neck Position:** *"Option 1..5"*, *"7th fret"*, *"12th fret"*
    - **Bar Navigation:** *"Record bar"*, *"Redo bar"*, *"Keep"* / *"Next bar"*, *"Delete bar"*
    - **Quick Articulation Tweaks:** *"Bend note 3"*, *"Hammer on note 1"*, *"Slide note 2"*, *"Palm mute"*
    - **Playback:** *"Play"*, *"Stop"*, *"Half speed"*, *"Tempo 100"*
- [ ] **Task 7: FastAPI Server (`backend/server.py` + `backend/test_server.py`)**
  - `POST /api/analyze-bar`: Accepts a 1-bar `.wav` upload + `bpm` (+ optional `default_start_fret` carried over from previous bar) → returns the 4–5 fretboard options with `AlphaTex` and detected articulations.
  - `POST /api/simulate-bar`: Runs one of our built-in test guitar licks (picked, legato, or bend) through the full pipeline so the frontend can be tested with 1 voice command/click and no guitar.
  - `POST /api/voice-command`: Applies a spoken voice command and returns the updated score state.

### Phase 4 — React + AlphaTab Hands-Free Studio (`frontend/`)
- [ ] **Task 8: Minimal React + Vite + AlphaTab Score View (`frontend/src/App.tsx`)**
  - Renders the main multi-bar Guitar Pro score at the top (`@coderline/alphatab`) and displays the **4–5 Fretboard Option Cards** (`Option 1: Fret 3`, `Option 2: Fret 7`, etc.) below for the active bar.
- [ ] **Task 9: Metronome Count-In & 1-Bar Raw Guitar Recorder (`frontend/src/BarRecorder.tsx`)**
  - Plays a 4-beat WebAudio click count-in (`1, 2, 3, 4`), records exactly 1 bar of raw guitar audio (`echoCancellation/noiseSuppression/autoGainControl: false`), and sends the `.wav` to `POST /api/analyze-bar`.
- [ ] **Task 10: Always-On Hands-Free Voice Controller (`frontend/src/VoiceController.tsx`)**
  - Listens continuously via Web Speech API for voice commands, automatically muting speech recognition during the 4-beat count-in and 1-bar guitar recording window so guitar notes never trigger false voice commands.
