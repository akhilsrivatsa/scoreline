import { RawNoteInput } from './rhythmQuantizer.js';

export interface PitchDetectorOptions {
  minFreqHz?: number;
  maxFreqHz?: number;
  hopMs?: number;
  windowMs?: number;
  minNoteMs?: number;
  clarityThreshold?: number;
  rmsGate?: number;
}

export function freqToMidiFloat(freqHz: number): number {
  return 69 + 12 * Math.log2(freqHz / 440);
}

/** McLeod Pitch Method (NSDF) single-window fundamental frequency estimator. */
export function detectWindowPitchHz(
  samples: Float32Array,
  startIdx: number,
  windowLength: number,
  sampleRate: number,
  minFreqHz: number,
  maxFreqHz: number
): { freqHz: number | null; clarity: number; rms: number } {
  let energySum = 0;
  for (let i = 0; i < windowLength; i++) {
    const s = samples[startIdx + i] ?? 0;
    energySum += s * s;
  }
  const rms = Math.sqrt(energySum / windowLength);
  if (rms < 1e-4) return { freqHz: null, clarity: 0, rms };

  const minTau = Math.max(2, Math.floor(sampleRate / maxFreqHz));
  const maxTau = Math.min(windowLength - 2, Math.ceil(sampleRate / minFreqHz));
  const nsdf = new Float32Array(maxTau + 2);

  for (let tau = minTau - 1; tau <= maxTau + 1; tau++) {
    let acf = 0;
    let norm = 0;
    const limit = windowLength - tau;
    for (let j = 0; j < limit; j++) {
      const a = samples[startIdx + j]!;
      const b = samples[startIdx + j + tau]!;
      acf += a * b;
      norm += a * a + b * b;
    }
    nsdf[tau] = norm > 1e-9 ? (2 * acf) / norm : 0;
  }

  let searchStart = minTau;
  while (searchStart < maxTau && nsdf[searchStart]! > 0 && nsdf[searchStart]! >= nsdf[searchStart - 1]!) {
    searchStart++;
  }

  const peaks: { tau: number; val: number }[] = [];
  let globalMax = 0;
  for (let tau = searchStart; tau <= maxTau; tau++) {
    const curr = nsdf[tau]!;
    if (curr > 0 && curr >= nsdf[tau - 1]! && curr >= nsdf[tau + 1]!) {
      peaks.push({ tau, val: curr });
      if (curr > globalMax) globalMax = curr;
    }
  }
  if (peaks.length === 0 || globalMax <= 0) return { freqHz: null, clarity: 0, rms };

  const chosen = peaks.find((p) => p.val >= globalMax * 0.88) ?? peaks[0]!;
  const yPrev = nsdf[chosen.tau - 1]!;
  const yCurr = nsdf[chosen.tau]!;
  const yNext = nsdf[chosen.tau + 1]!;
  const denom = yPrev - 2 * yCurr + yNext;
  const delta = Math.abs(denom) > 1e-9 ? (0.5 * (yPrev - yNext)) / denom : 0;
  const refinedTau = chosen.tau + Math.max(-0.5, Math.min(0.5, delta));

  return { freqHz: sampleRate / refinedTau, clarity: Math.min(1, Math.max(0, yCurr)), rms };
}

/** Extract note events (pitches, fast legato steps, bends, and palm mutes) from mono PCM. */
export function transcribeMonoPcmToNotes(
  pcm: Float32Array,
  sampleRate: number,
  options: PitchDetectorOptions = {}
): RawNoteInput[] {
  const minFreqHz = options.minFreqHz ?? 38;
  const maxFreqHz = options.maxFreqHz ?? 1400;
  const hopMs = options.hopMs ?? 6;
  const windowMs = options.windowMs ?? 28;
  const minNoteMs = options.minNoteMs ?? 35;
  const clarityThreshold = options.clarityThreshold ?? 0.78;
  const rmsGate = options.rmsGate ?? 0.012;

  const hopSamples = Math.max(1, Math.round((hopMs / 1000) * sampleRate));
  const windowSamples = Math.max(64, Math.round((windowMs / 1000) * sampleRate));
  const minFrames = Math.max(2, Math.ceil(minNoteMs / hopMs));
  if (pcm.length < windowSamples) return [];

  const frames: { timeSec: number; rms: number; midiFloat: number | null }[] = [];
  for (let start = 0; start + windowSamples <= pcm.length; start += hopSamples) {
    const { freqHz, clarity, rms } = detectWindowPitchHz(pcm, start, windowSamples, sampleRate, minFreqHz, maxFreqHz);
    const voiced = freqHz !== null && clarity >= clarityThreshold && rms >= rmsGate;
    frames.push({ timeSec: start / sampleRate, rms, midiFloat: voiced && freqHz ? freqToMidiFloat(freqHz) : null });
  }

  const notes: RawNoteInput[] = [];
  const hopSec = hopSamples / sampleRate;
  let segStart = -1;
  let baseMidi = 0;
  let peakRms = 0;
  let contour: number[] = [];

  const flush = (endIdx: number) => {
    if (segStart >= 0 && endIdx - segStart >= minFrames && contour.length > 0) {
      const startSec = frames[segStart]!.timeSec;
      const durationSec = (endIdx - segStart) * hopSec;
      const head = contour.slice(0, Math.min(5, contour.length)).slice().sort((a, b) => a - b);
      const midiPitch = Math.round(head[Math.floor(head.length / 2)]!);
      const rawBend = Math.max(...contour) - midiPitch;
      const bendSemitones = rawBend >= 0.75 ? Math.round(rawBend * 2) / 2 : undefined;
      const decayIdx = Math.min(endIdx - 1, segStart + Math.round(90 / hopMs));
      const tailRms = frames[decayIdx]?.rms ?? peakRms;
      const palmMute = midiPitch <= 55 && durationSec <= 0.35 && tailRms < peakRms * 0.32 ? true : undefined;
      notes.push({ startSec, durationSec, midiPitch, bendSemitones, palmMute, confidence: 0.9 });
    }
    segStart = -1;
    contour = [];
    peakRms = 0;
  };

  for (let i = 0; i < frames.length; i++) {
    const f = frames[i]!;
    if (f.midiFloat === null) {
      flush(i);
      continue;
    }
    if (segStart < 0) {
      segStart = i;
      baseMidi = Math.round(f.midiFloat);
      peakRms = f.rms;
      contour = [f.midiFloat];
      continue;
    }
    const prevRms = frames[i - 1]!.rms;
    const rePlucked = prevRms > 0 && f.rms > prevRms * 1.65 && contour.length >= minFrames;
    const cand = Math.round(f.midiFloat);
    const next1 = frames[i + 1]?.midiFloat;
    const jump = Math.abs(f.midiFloat - contour[contour.length - 1]!);
    const stepPlateau =
      cand !== baseMidi &&
      (jump >= 0.75 || baseMidi - f.midiFloat >= 0.8) &&
      next1 != null &&
      Math.abs(next1 - cand) <= 0.35;

    if (rePlucked || stepPlateau) {
      flush(i);
      segStart = i;
      baseMidi = cand;
      peakRms = f.rms;
      contour = [f.midiFloat];
    } else {
      if (f.rms > peakRms) peakRms = f.rms;
      contour.push(f.midiFloat);
    }
  }
  flush(frames.length);
  return notes;
}
