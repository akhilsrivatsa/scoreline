import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  extractBarSlice,
  getCandidatePositions,
  INSTRUMENT_PROFILES,
  midiToNoteName,
  quantizeNotesToBars,
  replaceBarSlice,
  serializeScoreToAlphaTex,
  solveBarsForInstrument,
} from './index.js';

describe('Scoreline Engine — Slice 1', () => {
  it('enumerates all 5 fretboard locations of E4 (MIDI 64) on Standard 6-String Guitar', () => {
    const guitar = INSTRUMENT_PROFILES['guitar-6-standard']!;
    const positions = getCandidatePositions(64, guitar);

    assert.equal(midiToNoteName(64), 'E4');
    assert.deepEqual(
      positions.map((p) => ({ string: p.stringNumber, fret: p.fret })),
      [
        { string: 1, fret: 0 },  // High E open
        { string: 2, fret: 5 },  // B string 5th fret
        { string: 3, fret: 9 },  // G string 9th fret
        { string: 4, fret: 14 }, // D string 14th fret
        { string: 5, fret: 19 }, // A string 19th fret
        { string: 6, fret: 24 }, // Low E 24th fret
      ]
    );
  });

  it('quantizes slightly human-loose timings onto a clean 120 BPM 4/4 beat grid without micro-rests', () => {
    // At 120 BPM: 1 quarter = 0.5s, 1 eighth = 0.25s
    const bars = quantizeNotesToBars(
      [
        { startSec: 0.012, durationSec: 0.23, midiPitch: 57 }, // A3 on beat 1 (slightly late by 12ms)
        { startSec: 0.244, durationSec: 0.26, midiPitch: 60 }, // C4 on "and" of 1
        { startSec: 0.509, durationSec: 0.48, midiPitch: 62, bendSemitones: 2 }, // D4 bent whole-step on beat 2
      ],
      { bpm: 120, timeSignature: [4, 4] }
    );

    assert.equal(bars.length, 1);
    const events = bars[0]!.events;

    // Expect: :8 A3, :8 C4, :4 D4(bend), :2 rest -> total 16 sixteenth-steps
    assert.equal(events.reduce((s, e) => s + e.durationSteps, 0), 16);
    assert.equal(events[0]?.denominator, 8);
    assert.equal(events[0]?.notes[0]?.midiPitch, 57);
    assert.equal(events[1]?.denominator, 8);
    assert.equal(events[1]?.notes[0]?.midiPitch, 60);
    assert.equal(events[2]?.denominator, 4);
    assert.equal(events[2]?.notes[0]?.bendSemitones, 2);
    assert.equal(events[3]?.denominator, 2);
    assert.equal(events[3]?.notes.length, 0); // Trailing half-note rest
  });

  it('Viterbi solver shifts the exact same melody to different strings when given a hand-zone constraint', () => {
    const guitar = INSTRUMENT_PROFILES['guitar-6-standard']!;
    // A minor pentatonic lick: A3(57) -> C4(60) -> D4(62) -> E4(64)
    const quantized = quantizeNotesToBars(
      [
        { startSec: 0.0, durationSec: 0.5, midiPitch: 57 },
        { startSec: 0.5, durationSec: 0.5, midiPitch: 60 },
        { startSec: 1.0, durationSec: 0.5, midiPitch: 62 },
        { startSec: 1.5, durationSec: 0.5, midiPitch: 64 },
      ],
      { bpm: 120, timeSignature: [4, 4] }
    );

    // Case A: Webcam / user locks hand into 5th-position box (frets 5..8)
    const fifthPos = solveBarsForInstrument(quantized, guitar, [
      { startBar: 0, endBar: 0, minFret: 5, maxFret: 8 },
    ]);
    const fifthFrets = fifthPos[0]!.events.map((e) => ({
      s: e.notes[0]!.stringNumber,
      f: e.notes[0]!.fret,
    }));
    // Every note must sit cleanly inside frets 5..8 (7.4 -> 5.3 -> 7.3 -> 5.2)!
    for (const nf of fifthFrets) {
      assert.ok(nf.f! >= 5 && nf.f! <= 8, `Expected fret in 5..8, got ${nf.f}`);
    }

    // Case B: Webcam / user locks hand into 9th-12th position box (frets 9..12)
    const tenthPos = solveBarsForInstrument(quantized, guitar, [
      { startBar: 0, endBar: 0, minFret: 9, maxFret: 12 },
    ]);
    const tenthFrets = tenthPos[0]!.events.map((e) => ({
      s: e.notes[0]!.stringNumber,
      f: e.notes[0]!.fret,
    }));
    for (const nf of tenthFrets) {
      assert.ok(nf.f! >= 9 && nf.f! <= 12, `Expected fret in 9..12, got ${nf.f}`);
    }
  });

  it('supports non-fretted transposing instruments (Eb Alto Saxophone +9 semitones) through the exact same pipeline', () => {
    const altoSax = INSTRUMENT_PROFILES['alto-sax-eb']!;
    // Concert Eb4 (MIDI 63) sounds as written C5 (MIDI 72) on Eb Alto Sax!
    const quantized = quantizeNotesToBars(
      [{ startSec: 0.0, durationSec: 2.0, midiPitch: 63 }],
      { bpm: 120, timeSignature: [4, 4] }
    );
    const solved = solveBarsForInstrument(quantized, altoSax);
    const tex = serializeScoreToAlphaTex(solved, altoSax, {
      title: 'Sax Lead',
      bpm: 120,
      timeSignature: [4, 4],
    });

    assert.equal(solved[0]!.events[0]!.notes[0]!.writtenNoteName, 'C5');
    assert.ok(tex.includes('\\staff{score}'));
    assert.ok(!tex.includes('\\tuning'));
    assert.ok(tex.includes(':1 C5'));
  });

  it('serializes bends & palm mutes and supports bar-scoped Voice/Cmd+K splicing', () => {
    const guitar = INSTRUMENT_PROFILES['guitar-6-standard']!;
    const quantized = quantizeNotesToBars(
      [
        // Bar 1: Palm-muted open E5 power chord (E2=40, B2=47)
        { startSec: 0.0, durationSec: 1.0, midiPitch: 40, palmMute: true },
        { startSec: 0.0, durationSec: 1.0, midiPitch: 47, palmMute: true },
        // Bar 2 (starts at 2.0s at 120 BPM): C#4 (MIDI 61 = 6th fret G string) bent whole-step (+2)
        { startSec: 2.0, durationSec: 1.0, midiPitch: 61, bendSemitones: 2 },
      ],
      { bpm: 120, timeSignature: [4, 4] }
    );

    const solved = solveBarsForInstrument(quantized, guitar, [
      { startBar: 1, endBar: 1, minFret: 5, maxFret: 8 },
    ]);
    const tex = serializeScoreToAlphaTex(solved, guitar, {
      title: 'Voice Edit Demo',
      bpm: 120,
      timeSignature: [4, 4],
    });

    assert.ok(tex.includes('6.3{b (0 4)}'), `Expected 6th-fret G-string whole-step bend in:\n${tex}`);

    // Simulate Voice Command on Bar 2: "Move the bend from 6th fret to 8th fret going to 10th"
    const bar2Slice = extractBarSlice(tex, 2, 2);
    assert.equal(bar2Slice.selectedBars.length, 1);

    const updatedBar2 = bar2Slice.selectedBars[0]!.replace('6.3{b (0 4)}', '8.3{b (0 4)}');
    const updatedDoc = replaceBarSlice(tex, 2, 2, updatedBar2);

    assert.ok(updatedDoc.includes('8.3{b (0 4)}'));
    assert.ok(!updatedDoc.includes('6.3{b (0 4)}'));
    // Bar 1 stays completely untouched!
    assert.equal(extractBarSlice(updatedDoc, 1, 1).selectedBars[0], extractBarSlice(tex, 1, 1).selectedBars[0]);
  });

  it('supports slow-down shred capture (e.g. playing a 180 BPM 16th-note run at 0.5x = 90 BPM)', () => {
    const guitar = INSTRUMENT_PROFILES['guitar-6-standard']!;
    // At 180 BPM * 0.5x = 90 BPM capture click: 1 quarter = 0.6667s, 1 sixteenth = 0.1667s!
    const stepSec = 60 / 90 / 4;
    const shredNotes = [57, 59, 60, 62].map((midiPitch, i) => ({
      startSec: i * stepSec,
      durationSec: stepSec,
      midiPitch,
    }));

    const quantized = quantizeNotesToBars(shredNotes, {
      bpm: 180,
      captureSpeedRatio: 0.5,
      timeSignature: [4, 4],
    });
    const solved = solveBarsForInstrument(quantized, guitar, [
      { startBar: 0, endBar: 0, minFret: 5, maxFret: 8 },
    ]);
    const tex = serializeScoreToAlphaTex(solved, guitar, {
      title: 'Shred Run',
      bpm: 180,
      timeSignature: [4, 4],
    });

    // Output score is stamped at full 180 BPM with four crisp 16th notes!
    assert.ok(tex.includes('\\tempo 180'));
    assert.equal(solved[0]!.events[0]!.denominator, 16);
    assert.equal(solved[0]!.events[3]!.denominator, 16);
  });
});
