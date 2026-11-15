import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  applyLocalVoiceCommand,
  exportAlphaTexToMusicXml,
  INSTRUMENT_PROFILES,
  shiftStringSamePitch,
  transcribeMonoPcmToNotes,
} from './index.js';

function synthHarmonicTone(
  pcm: Float32Array,
  sampleRate: number,
  startSec: number,
  durSec: number,
  freqAtProgress: (t01: number) => number
): void {
  const startIdx = Math.round(startSec * sampleRate);
  const total = Math.round(durSec * sampleRate);
  let phase = 0;
  for (let i = 0; i < total && startIdx + i < pcm.length; i++) {
    const t01 = i / total;
    const hz = freqAtProgress(t01);
    phase += (2 * Math.PI * hz) / sampleRate;
    const env = Math.min(1, i / 80) * Math.min(1, (total - i) / 120);
    pcm[startIdx + i] = env * (0.65 * Math.sin(phase) + 0.25 * Math.sin(2 * phase));
  }
}

describe('Scoreline Engine — Slice 2 (DSP Pitch, Shred, Voice & MusicXML)', () => {
  it('transcribes fast 16th-note legato/shred runs (~75ms per note) from raw PCM audio', () => {
    const sr = 22050;
    const pcm = new Float32Array(sr * 1);
    // A3 (220Hz), B3 (246.94Hz), C4 (261.63Hz), D4 (293.66Hz) at 80ms each with zero silence gap!
    const freqs = [220.0, 246.94, 261.63, 293.66];
    freqs.forEach((hz, idx) => {
      synthHarmonicTone(pcm, sr, 0.05 + idx * 0.08, 0.08, () => hz);
    });

    const detected = transcribeMonoPcmToNotes(pcm, sr, { hopMs: 6, minNoteMs: 35 });
    assert.deepEqual(
      detected.map((n) => n.midiPitch),
      [57, 59, 60, 62]
    );
  });

  it('detects a smooth whole-step string bend (+2 semitones) on a single onset', () => {
    const sr = 22050;
    const pcm = new Float32Array(sr * 1);
    // Pluck C#4 (MIDI 61 = 277.18Hz) and bend smoothly up +2 semitones to D#4 (311.13Hz)
    synthHarmonicTone(pcm, sr, 0.05, 0.45, (t01) => {
      const ramp = t01 < 0.2 ? 0 : Math.min(1, (t01 - 0.2) / 0.45);
      return 277.18 * Math.pow(2, (2 * ramp) / 12);
    });

    const detected = transcribeMonoPcmToNotes(pcm, sr);
    assert.equal(detected.length, 1);
    assert.equal(detected[0]!.midiPitch, 61);
    assert.equal(detected[0]!.bendSemitones, 2);
  });

  it('executes natural-language voice commands ("move the bend from 6th fret to 8th fret going to 10th")', () => {
    const guitar = INSTRUMENT_PROFILES['guitar-6-standard']!;
    const doc = [
      '\\title "Lesson"',
      '\\tempo 120',
      '\\staff{score tabs}',
      '\\tuning E4 B3 G3 D3 A2 E2',
      '.',
      '\\ts 4 4 :4 5.4 7.4 5.3 7.3 |',
      ':2 6.3{b (0 4)} :2 5.3',
    ].join('\n');

    const res = applyLocalVoiceCommand(
      doc,
      'In bar 2 move the bend from 6th fret to 8th fret going to 10th',
      1,
      1,
      guitar
    );

    assert.equal(res.handled, true);
    if (res.handled && res.kind === 'edit_bars') {
      assert.ok(res.updatedBarsTex.includes('8.3{b (0 4)}'));
      assert.ok(res.updatedAlphaTex.includes(':4 5.4 7.4 5.3 7.3'));
    }

    // Same-pitch string shift: 5th fret B string (5.2 = E4) -> 9th fret G string (9.3 = E4)!
    assert.equal(shiftStringSamePitch(':4 5.2', guitar, 1), ':4 9.3');
  });

  it('exports valid MusicXML 4.0 with guitar <string>, <fret>, and <bend-alter> tags', () => {
    const guitar = INSTRUMENT_PROFILES['guitar-6-standard']!;
    const doc = [
      '\\title "Blues Study"',
      '\\tempo 110',
      '\\staff{score tabs}',
      '\\tuning E4 B3 G3 D3 A2 E2',
      '.',
      '\\ts 4 4 :2 8.3{b (0 4)} :2 (0.6 2.5)',
    ].join('\n');

    const xml = exportAlphaTexToMusicXml(doc, guitar);
    assert.ok(xml.includes('<score-partwise version="4.0">'));
    assert.ok(xml.includes('<string>3</string><fret>8</fret><bend><bend-alter>2</bend-alter></bend>'));
    assert.ok(xml.includes('<chord/>'));
  });
});
