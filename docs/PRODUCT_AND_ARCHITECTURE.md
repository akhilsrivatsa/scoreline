# Scoreline — Product Vision, Architecture & Multi-Phase Roadmap

*Multi-Instrument Playthrough-to-Score Studio, Voice-First AI Notation Editor ("Cursor for Sheet Music & Tabs"), and Verticalized Online Music Lesson Platform.*

---

## 1. Core Thesis ("Cursor for Music Notation")

Musicians, guitar teachers, and creators (think technical players like Gus Drax) can play their parts effortlessly, yet spend **2–4 hours per song** clicking notes into Guitar Pro or juggling fragmented lesson workflows.

Pure black-box "MP3-to-Tab" tools fail because:
1. **Fretboard Ambiguity:** One pitch maps to 5–6 `(string, fret)` positions; audio-only models pick unplayable stretches.
2. **Rhythm Soup:** Unquantized transcription creates unreadable 64th-note rests.
3. **Hands-Full Editing Friction:** Holding an instrument makes mouse-and-menu editing miserable.

**Scoreline solves all three together:**
- **Controlled Multimodal Input:** Raw DI/mic audio (`voice filters off`) + sample-accurate metronome (`0.5x / 0.75x / 1.0x` slow-down capture for 16-notes/sec shred runs) + webcam `[minFret, maxFret]` neck-zone constraint + biomechanical Viterbi solver.
- **Hands-Free Voice & `Cmd+K` Bar Diffs:** An 85–90% draft becomes a 10-minute finished score when the player keeps their hands on the neck and speaks natural musician edits (*"In bar 2 move the bend from 6th fret to 8th fret going to 10th"*, *"Move bar 1 to 7th position"*, *"Palm mute the low E notes"*), reviewing Cursor-style red/green `AlphaTex` bar diffs.
- **Multi-Instrument Foundation:** Built around `InstrumentProfile` from day one (6/7/8-string guitars, alternate tunings, bass, piano, and transposing horns like Eb Alto Sax) with native `.gp` (Guitar Pro 7/8), MusicXML 4.0, and engraved PDF output.

---

## 2. Roadmap Beyond V1: Verticalized Online Music Education OS

Today, online 1-on-1 music lessons are stitched together across generic tools:
- **WhatsApp / SMS** for scheduling & rescheduling
- **Zoom / Google Meet** (whose noise-suppression destroys instrument sustain & overtones)
- **Messenger / Email / PDFs** for sending homework tabs & backing tracks
- **PayPal / Venmo** for manual per-lesson payments

Existing music-lesson wrappers (e.g., Muzie.live, RockOutLoud) stop at basic video + file sharing—none turn live playing into structured notation or track student note accuracy automatically.

### Phase 2 — Real-World Hardware Calibration & Polyphonic ML Upgrade
- **Live Guitar DI / Audio Interface Calibration:** Tune NSDF onset/bend thresholds against real electric/acoustic guitar takes; add WebWorker polyphonic `@spotify/basic-pitch` + MediaPipe `HandLandmarker` WebGPU automatic fret-zone tracking.
- **Synced Playthrough Video Scrubber:** Record the webcam video alongside the take so clicking any bar jumps both the score cursor and the video to that exact measure, with `Real Audio / Synth / 50-50 Split` monitoring.

### Phase 3 — Live 1-on-1 Music Lesson Room ("Zoom Built for Musicians")
- **Musician-Grade WebRTC Audio/Video:** Low-latency stereo instrument mode (`echoCancellation: false`, `noiseSuppression: false`, `autoGainControl: false`) + dedicated speech mic ducking.
- **Live Teacher → Tab Generation:** When the teacher demonstrates a lick on camera ("play it like this"), Scoreline automatically transcribes that demonstration straight onto the shared lesson canvas as playable tab + synced video loop.
- **AI Student Mistake Detection & Coaching Notes:** As the student plays an assigned bar back, Scoreline compares the student's live pitch/rhythm stream against the target `AlphaTex` bar—automatically flagging wrong notes, flat bends, or rushed 16ths on the exact beat and attaching timestamped teacher + AI coaching notes (`LessonNotesPanel`).

### Phase 4 — Teacher Business & Student Practice Loop
- **Interactive Homework Assignments:** Students get a practice link after every lesson with the exact bars demonstrated in class, `0.5x -> 1.0x` tempo ramp challenges, and automatic accuracy/streak tracking before next week's lesson.
- **Integrated Scheduling & Payments:** Built-in lesson booking calendar + Stripe/PayPal recurring billing so teachers replace WhatsApp + Zoom + Messenger + PayPal with one workspace.
