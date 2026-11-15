/**
 * Biomechanical + Vision Viterbi Solver (Multi-Instrument).
 *
 * - For non-fretted instruments (Piano, Saxophone, Violin), maps concert pitches directly
 *   to written notation (applying concert-to-written transposition such as +9 for Eb Alto Sax).
 * - For fretted instruments (Guitar, Bass, Ukulele), runs dynamic programming (Viterbi)
 *   over all playable (string, fret) voicings to minimize hand jumps, impossible stretches,
 *   and violations of webcam/user hand-zone constraints.
 */

import {
  getCandidatePositions,
  InstrumentProfile,
  midiToNoteName,
} from './instruments.js';
import { QuantizedBar, QuantizedPitch } from './rhythmQuantizer.js';

export interface HandZoneConstraint {
  /** Inclusive 0-based start bar */
  startBar: number;
  /** Inclusive 0-based end bar */
  endBar: number;
  /** Lowest fret observed by webcam or requested by user */
  minFret: number;
  /** Highest fret observed by webcam or requested by user */
  maxFret: number;
  /** Penalty multiplier per fret outside [minFret, maxFret] (default 8.0) */
  penaltyPerFret?: number;
}

export interface SolvedNote {
  concertMidi: number;
  writtenMidi: number;
  writtenNoteName: string;
  /** Present for fretted instruments (1 = highest string) */
  stringNumber?: number;
  /** Present for fretted instruments (0 = open string) */
  fret?: number;
  bendSemitones?: number;
  palmMute?: boolean;
  slideToNext?: boolean;
  hammerOnOrPullOff?: boolean;
}

export interface SolvedBeatEvent {
  barIndex: number;
  startStepInBar: number;
  durationSteps: number;
  denominator: 1 | 2 | 4 | 8 | 16;
  dotted: boolean;
  tiedFromPrev?: boolean;
  /** Empty array = rest */
  notes: SolvedNote[];
}

export interface SolvedBar {
  barIndex: number;
  events: SolvedBeatEvent[];
}

interface VoicingCandidate {
  notes: SolvedNote[];
  /** Mean fret of non-open notes, or null if all notes are open strings */
  anchorFret: number | null;
  /** Fret span among non-open notes */
  frettedSpan: number;
  /** Average string number used */
  meanString: number;
}

/** Fold an out-of-range MIDI pitch by octaves into the fretted instrument's playable range. */
function clampPitchToInstrument(midiPitch: number, profile: InstrumentProfile): number {
  if (profile.tuningMidi.length === 0) return midiPitch;
  const minMidi = Math.min(...profile.tuningMidi);
  const maxMidi = Math.max(...profile.tuningMidi) + profile.fretCount;
  let adjusted = midiPitch;
  while (adjusted < minMidi && adjusted + 12 <= maxMidi) adjusted += 12;
  while (adjusted > maxMidi && adjusted - 12 >= minMidi) adjusted -= 12;
  return adjusted;
}

/** Generate all biomechanically playable (string, fret) assignments for a single beat event. */
function enumerateVoicings(
  pitches: readonly QuantizedPitch[],
  profile: InstrumentProfile
): VoicingCandidate[] {
  const results: VoicingCandidate[] = [];
  const usedStrings = new Set<number>();
  const current: SolvedNote[] = [];

  function backtrack(noteIdx: number, minFretted: number, maxFretted: number): void {
    if (noteIdx === pitches.length) {
      const fretted = current.filter((n) => (n.fret ?? 0) > 0).map((n) => n.fret!);
      const anchorFret =
        fretted.length > 0
          ? fretted.reduce((sum, f) => sum + f, 0) / fretted.length
          : null;
      const frettedSpan = fretted.length > 1 ? maxFretted - minFretted : 0;
      const meanString =
        current.reduce((sum, n) => sum + (n.stringNumber ?? 1), 0) / current.length;

      results.push({
        notes: [...current].sort((a, b) => (b.stringNumber ?? 0) - (a.stringNumber ?? 0)),
        anchorFret,
        frettedSpan,
        meanString,
      });
      return;
    }

    const qp = pitches[noteIdx]!;
    const playableMidi = clampPitchToInstrument(qp.midiPitch, profile);
    const candidates = getCandidatePositions(playableMidi, profile);

    for (const pos of candidates) {
      if (usedStrings.has(pos.stringNumber)) continue;

      const nextMin = pos.fret > 0 ? Math.min(minFretted, pos.fret) : minFretted;
      const nextMax = pos.fret > 0 ? Math.max(maxFretted, pos.fret) : maxFretted;
      if (pos.fret > 0 && nextMin <= nextMax && nextMax - nextMin > profile.maxFretSpan) {
        continue;
      }

      usedStrings.add(pos.stringNumber);
      const writtenMidi = playableMidi + profile.transposeSemitones;
      current.push({
        concertMidi: playableMidi,
        writtenMidi,
        writtenNoteName: midiToNoteName(writtenMidi),
        stringNumber: pos.stringNumber,
        fret: pos.fret,
        bendSemitones: qp.bendSemitones,
        palmMute: qp.palmMute,
        slideToNext: qp.slideToNext,
      });

      backtrack(noteIdx + 1, nextMin, nextMax);

      current.pop();
      usedStrings.delete(pos.stringNumber);
    }
  }

  backtrack(0, Infinity, -Infinity);
  return results;
}

/** Local ergonomic + vision cost of choosing a specific voicing at barIndex. */
function computeObservationCost(
  voicing: VoicingCandidate,
  barIndex: number,
  constraints: readonly HandZoneConstraint[]
): number {
  let cost = 0;

  // 1. Chord stretch penalty
  cost += voicing.frettedSpan * 1.4;

  // 2. Mild preference against unnecessarily high dusty frets (>15) unless constrained
  if (voicing.anchorFret !== null && voicing.anchorFret > 15) {
    cost += (voicing.anchorFret - 15) * 0.35;
  }

  // 3. Bends on open strings are physically impossible on standard guitars (barring whammy/nut press)
  for (const n of voicing.notes) {
    if (n.bendSemitones && n.bendSemitones > 0 && n.fret === 0) {
      cost += 50;
    }
  }

  // 4. Webcam / User Hand-Zone Constraint penalty
  for (const zone of constraints) {
    if (barIndex >= zone.startBar && barIndex <= zone.endBar) {
      const weight = zone.penaltyPerFret ?? 8.0;
      for (const n of voicing.notes) {
        const fret = n.fret ?? 0;
        // If zone explicitly demands fretted position (minFret > 0), also penalize open strings slightly
        // so closed shapes in 5th/7th position win over open strings when the hand is clearly fretting.
        if (fret === 0 && zone.minFret > 1) {
          cost += weight * 0.75;
        } else if (fret < zone.minFret) {
          cost += (zone.minFret - fret) * weight;
        } else if (fret > zone.maxFret) {
          cost += (fret - zone.maxFret) * weight;
        }
      }
    }
  }

  return cost;
}

/** Biomechanical transition cost between consecutive voiced events. */
function computeTransitionCost(
  prev: VoicingCandidate,
  prevEffectiveFret: number,
  curr: VoicingCandidate
): number {
  let cost = 0;

  // Open strings leave the fretting hand parked where it already was (pedal-point riffs!)
  if (curr.anchorFret !== null) {
    const shift = Math.abs(curr.anchorFret - prevEffectiveFret);
    // Small shifts within a 4-fret hand box are nearly free; big neck jumps are expensive
    cost += shift <= 2 ? shift * 0.6 : 1.2 + (shift - 2) * 2.4;
  }

  // Smooth string-crossing preference
  const stringJump = Math.abs(curr.meanString - prev.meanString);
  if (stringJump > 1) {
    cost += (stringJump - 1) * 0.9;
  }

  return cost;
}

/**
 * Solve optimal instrument notation / fretboard fingerings across quantized bars.
 */
export function solveBarsForInstrument(
  quantizedBars: readonly QuantizedBar[],
  profile: InstrumentProfile,
  constraints: readonly HandZoneConstraint[] = []
): SolvedBar[] {
  // Fast path for non-fretted instruments (Piano, Alto Sax, Violin, etc.)
  if (profile.family !== 'fretted') {
    return quantizedBars.map((bar) => ({
      barIndex: bar.barIndex,
      events: bar.events.map((ev) => ({
        barIndex: ev.barIndex,
        startStepInBar: ev.startStepInBar,
        durationSteps: ev.durationSteps,
        denominator: ev.denominator,
        dotted: ev.dotted,
        tiedFromPrev: ev.tiedFromPrev,
        notes: ev.notes.map((n) => {
          const writtenMidi = n.midiPitch + profile.transposeSemitones;
          return {
            concertMidi: n.midiPitch,
            writtenMidi,
            writtenNoteName: midiToNoteName(writtenMidi),
            bendSemitones: n.bendSemitones,
          };
        }),
      })),
    }));
  }

  // Collect all non-rest note events across the score for global Viterbi path optimization
  interface IndexedEventRef {
    barIdx: number;
    eventIdx: number;
    barNumber: number;
    tiedFromPrev: boolean;
    candidates: VoicingCandidate[];
  }

  const voicedRefs: IndexedEventRef[] = [];
  quantizedBars.forEach((bar, barIdx) => {
    bar.events.forEach((ev, eventIdx) => {
      if (ev.notes.length > 0) {
        const candidates = enumerateVoicings(ev.notes, profile);
        if (candidates.length > 0) {
          voicedRefs.push({
            barIdx,
            eventIdx,
            barNumber: bar.barIndex,
            tiedFromPrev: Boolean(ev.tiedFromPrev),
            candidates,
          });
        }
      }
    });
  });

  if (voicedRefs.length === 0) {
    return quantizedBars.map((bar) => ({
      barIndex: bar.barIndex,
      events: bar.events.map((ev) => ({ ...ev, notes: [] })),
    }));
  }

  // Viterbi DP tables: dpCost[t][k], backPtr[t][k], effectiveHandFret[t][k]
  const T = voicedRefs.length;
  const dpCost: number[][] = [];
  const backPtr: number[][] = [];
  const effectiveFrets: number[][] = [];

  // Initialize t = 0
  const firstRef = voicedRefs[0]!;
  dpCost.push(
    firstRef.candidates.map((c) => computeObservationCost(c, firstRef.barNumber, constraints))
  );
  backPtr.push(firstRef.candidates.map(() => -1));
  effectiveFrets.push(firstRef.candidates.map((c) => c.anchorFret ?? 3));

  // Forward pass t = 1..T-1
  for (let t = 1; t < T; t++) {
    const currRef = voicedRefs[t]!;
    const prevRef = voicedRefs[t - 1]!;
    const currCosts: number[] = [];
    const currBack: number[] = [];
    const currEffFret: number[] = [];

    for (let k = 0; k < currRef.candidates.length; k++) {
      const currCand = currRef.candidates[k]!;
      const obsCost = computeObservationCost(currCand, currRef.barNumber, constraints);

      let bestPrevCost = Infinity;
      let bestPrevIdx = 0;

      for (let j = 0; j < prevRef.candidates.length; j++) {
        const prevCand = prevRef.candidates[j]!;
        const prevFret = effectiveFrets[t - 1]![j]!;

        // Tied notes MUST stay on the exact same string/fret as the note they tie from!
        let transCost: number;
        if (currRef.tiedFromPrev) {
          const sameVoicing =
            currCand.notes.length === prevCand.notes.length &&
            currCand.notes.every(
              (n, idx) =>
                n.stringNumber === prevCand.notes[idx]?.stringNumber &&
                n.fret === prevCand.notes[idx]?.fret
            );
          transCost = sameVoicing ? 0 : 1000;
        } else {
          transCost = computeTransitionCost(prevCand, prevFret, currCand);
        }

        const total = dpCost[t - 1]![j]! + transCost + obsCost;
        if (total < bestPrevCost) {
          bestPrevCost = total;
          bestPrevIdx = j;
        }
      }

      currCosts.push(bestPrevCost);
      currBack.push(bestPrevIdx);
      currEffFret.push(currCand.anchorFret ?? effectiveFrets[t - 1]![bestPrevIdx]!);
    }

    dpCost.push(currCosts);
    backPtr.push(currBack);
    effectiveFrets.push(currEffFret);
  }

  // Backtrack optimal path from T - 1 -> 0
  const chosenVoicings = new Array<VoicingCandidate>(T);
  const lastRow = dpCost[T - 1]!;
  let bestLastIdx = 0;
  for (let k = 1; k < lastRow.length; k++) {
    if (lastRow[k]! < lastRow[bestLastIdx]!) {
      bestLastIdx = k;
    }
  }

  let cursorIdx = bestLastIdx;
  for (let t = T - 1; t >= 0; t--) {
    chosenVoicings[t] = voicedRefs[t]!.candidates[cursorIdx]!;
    cursorIdx = backPtr[t]![cursorIdx]!;
  }

  // Reconstruct SolvedBar[] with chosen fingerings
  const refLookup = new Map<string, VoicingCandidate>();
  voicedRefs.forEach((ref, t) => {
    refLookup.set(`${ref.barIdx}:${ref.eventIdx}`, chosenVoicings[t]!);
  });

  return quantizedBars.map((bar, barIdx) => ({
    barIndex: bar.barIndex,
    events: bar.events.map((ev, eventIdx) => {
      const chosen = refLookup.get(`${barIdx}:${eventIdx}`);
      return {
        barIndex: ev.barIndex,
        startStepInBar: ev.startStepInBar,
        durationSteps: ev.durationSteps,
        denominator: ev.denominator,
        dotted: ev.dotted,
        tiedFromPrev: ev.tiedFromPrev,
        notes: chosen ? chosen.notes.map((n) => ({ ...n })) : [],
      };
    }),
  }));
}
