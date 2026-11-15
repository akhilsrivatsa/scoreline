/**
 * Metronome-Locked Beat-Grid Quantizer.
 *
 * Converts raw millisecond/second note detections (e.g. from @spotify/basic-pitch)
 * into clean musical beat positions and rhythmic denominators (whole, half, quarter,
 * 8th, 16th) organized bar-by-bar, preventing unreadable micro-rest clutter.
 */

export interface RawNoteInput {
  /** Onset timestamp in seconds from start of recording */
  startSec: number;
  /** Duration in seconds */
  durationSec: number;
  /** Concert MIDI pitch (e.g. 64 = E4) */
  midiPitch: number;
  /** Optional pitch bend peak in semitones (e.g. +2 = whole-step bend up) */
  bendSemitones?: number;
  /** Optional palm-mute flag from spectral decay heuristic */
  palmMute?: boolean;
  /** Optional slide-in / legato hint */
  slideToNext?: boolean;
  /** Detection confidence [0..1] */
  confidence?: number;
}

export interface QuantizeConfig {
  /** Target score tempo in beats per minute (e.g. 180 BPM) */
  bpm: number;
  /**
   * Optional slow-down capture multiplier in (0, 1] (e.g. 0.5 or 0.7 for fast shred passages).
   * Metronome & onset grid run at `bpm * captureSpeedRatio`, while output score keeps full `bpm`.
   */
  captureSpeedRatio?: number;
  /** Time signature [numerator, denominator], e.g. [4, 4] or [3, 4] */
  timeSignature: readonly [number, number];
  /** Count-in offset in seconds before Bar 1 Beat 1 */
  countInSec?: number;
  /** Grid resolution per quarter note: 4 = 16th notes (default), 2 = 8th notes */
  stepsPerQuarter?: 2 | 4;
  /** Minimum confidence threshold to keep a note */
  minConfidence?: number;
}

export interface QuantizedPitch {
  midiPitch: number;
  bendSemitones?: number;
  palmMute?: boolean;
  slideToNext?: boolean;
}

/** A single rhythmic event (single note, chord, or rest) inside a bar. */
export interface QuantizedBeatEvent {
  /** 0-based bar index */
  barIndex: number;
  /** Grid step offset from start of bar (in 16th-note steps when stepsPerQuarter = 4) */
  startStepInBar: number;
  /** Length in grid steps */
  durationSteps: number;
  /** Standard notation denominator: 1 (whole), 2 (half), 4 (quarter), 8 (eighth), 16 (sixteenth) */
  denominator: 1 | 2 | 4 | 8 | 16;
  /** True if duration is dotted (1.5x base denominator) */
  dotted: boolean;
  /** True if tied from previous split fragment */
  tiedFromPrev?: boolean;
  /** Empty array represents a musical rest */
  notes: QuantizedPitch[];
}

export interface QuantizedBar {
  barIndex: number;
  events: QuantizedBeatEvent[];
}

interface CleanDurationChunk {
  steps: number;
  denominator: 1 | 2 | 4 | 8 | 16;
  dotted: boolean;
}

/**
 * Valid single-symbol musical durations measured in 16th-note steps (where 1 quarter = 4 steps).
 * Ordered largest-first so greedy decomposition produces minimal, readable notation.
 */
const READABLE_CHUNKS_16TH: readonly CleanDurationChunk[] = [
  { steps: 16, denominator: 1, dotted: false }, // Whole note
  { steps: 12, denominator: 2, dotted: true },  // Dotted half
  { steps: 8, denominator: 2, dotted: false },  // Half note
  { steps: 6, denominator: 4, dotted: true },  // Dotted quarter
  { steps: 4, denominator: 4, dotted: false },  // Quarter note
  { steps: 3, denominator: 8, dotted: true },  // Dotted eighth
  { steps: 2, denominator: 8, dotted: false },  // Eighth note
  { steps: 1, denominator: 16, dotted: false }, // Sixteenth note
];

/** Decompose an arbitrary step count (in 16th-note units) into standard readable note values. */
export function decomposeStepsToDurations(stepsIn16ths: number): CleanDurationChunk[] {
  const result: CleanDurationChunk[] = [];
  let remaining = Math.max(0, Math.round(stepsIn16ths));

  while (remaining > 0) {
    const chunk = READABLE_CHUNKS_16TH.find((c) => c.steps <= remaining);
    if (!chunk) break;
    result.push(chunk);
    remaining -= chunk.steps;
  }
  return result;
}

/**
 * Quantize raw note detections onto a sample-accurate metronome grid and partition into bars.
 */
export function quantizeNotesToBars(
  rawNotes: readonly RawNoteInput[],
  config: QuantizeConfig
): QuantizedBar[] {
  const countInSec = config.countInSec ?? 0;
  const stepsPerQuarter = config.stepsPerQuarter ?? 4;
  const minConfidence = config.minConfidence ?? 0.2;
  const [beatsPerBar, beatUnit] = config.timeSignature;

  // Convert time signature into 16th-note steps per bar (e.g. 4/4 -> 16, 3/4 -> 12, 7/8 -> 14)
  const quartersPerBar = beatsPerBar * (4 / beatUnit);
  const stepsPerBar16th = Math.round(quartersPerBar * 4);
  const stepResolution16th = 4 / stepsPerQuarter; // 1 for 16th grid, 2 for 8th grid
  const speedRatio = Math.max(0.25, Math.min(2.0, config.captureSpeedRatio ?? 1.0));
  const captureBpm = config.bpm * speedRatio;
  const secPerQuarter = 60 / captureBpm;
  const secPer16th = secPerQuarter / 4;

  // 1. Filter and snap onsets/durations to grid steps (measured in 16ths)
  const snapped = rawNotes
    .filter((n) => (n.confidence ?? 1) >= minConfidence && n.startSec >= countInSec - secPer16th * 0.5)
    .map((n) => {
      const relSec = Math.max(0, n.startSec - countInSec);
      const rawStart16th = relSec / secPer16th;
      const start16th =
        Math.round(rawStart16th / stepResolution16th) * stepResolution16th;

      const rawDur16th = Math.max(stepResolution16th, n.durationSec / secPer16th);
      const dur16th = Math.max(
        stepResolution16th,
        Math.round(rawDur16th / stepResolution16th) * stepResolution16th
      );

      return {
        start16th,
        dur16th,
        pitch: {
          midiPitch: Math.round(n.midiPitch),
          bendSemitones: n.bendSemitones,
          palmMute: n.palmMute,
          slideToNext: n.slideToNext,
        } satisfies QuantizedPitch,
      };
    })
    .sort((a, b) => a.start16th - b.start16th || a.pitch.midiPitch - b.pitch.midiPitch);

  if (snapped.length === 0) {
    return [
      {
        barIndex: 0,
        events: decomposeStepsToDurations(stepsPerBar16th).map((c, idx) => ({
          barIndex: 0,
          startStepInBar: idx === 0 ? 0 : stepsPerBar16th - c.steps,
          durationSteps: c.steps,
          denominator: c.denominator,
          dotted: c.dotted,
          notes: [],
        })),
      },
    ];
  }

  // 2. Group simultaneous onsets into chords/events
  const groupedByOnset = new Map<number, { dur16th: number; notes: QuantizedPitch[] }>();
  for (const item of snapped) {
    const existing = groupedByOnset.get(item.start16th);
    if (!existing) {
      groupedByOnset.set(item.start16th, {
        dur16th: item.dur16th,
        notes: [item.pitch],
      });
    } else {
      // Deduplicate identical MIDI pitches at the exact same onset
      if (!existing.notes.some((p) => p.midiPitch === item.pitch.midiPitch)) {
        existing.notes.push(item.pitch);
        existing.dur16th = Math.max(existing.dur16th, item.dur16th);
      }
    }
  }

  const onsetTimeline = Array.from(groupedByOnset.entries())
    .map(([start16th, val]) => ({ start16th, ...val }))
    .sort((a, b) => a.start16th - b.start16th);

  // Truncate overlapping durations at the next voice/chord onset so monophonic/homophonic lines stay clean
  for (let i = 0; i < onsetTimeline.length - 1; i++) {
    const curr = onsetTimeline[i]!;
    const next = onsetTimeline[i + 1]!;
    const gap = next.start16th - curr.start16th;
    if (curr.dur16th > gap) {
      curr.dur16th = gap;
    }
  }

  const lastEvent = onsetTimeline[onsetTimeline.length - 1]!;
  const totalBars = Math.max(
    1,
    Math.ceil((lastEvent.start16th + lastEvent.dur16th) / stepsPerBar16th)
  );

  // 3. Slice timeline cleanly into bars, filling gaps with clean rests and splitting ties across barlines
  const bars: QuantizedBar[] = [];
  for (let barIdx = 0; barIdx < totalBars; barIdx++) {
    const barStart = barIdx * stepsPerBar16th;
    const barEnd = barStart + stepsPerBar16th;
    const events: QuantizedBeatEvent[] = [];
    let cursor = barStart;

    for (const item of onsetTimeline) {
      const itemEnd = item.start16th + item.dur16th;
      if (itemEnd <= barStart || item.start16th >= barEnd) {
        continue;
      }

      const clippedStart = Math.max(barStart, item.start16th);
      const clippedEnd = Math.min(barEnd, itemEnd);

      // Emit rest chunks if cursor precedes this note
      if (clippedStart > cursor) {
        const restChunks = decomposeStepsToDurations(clippedStart - cursor);
        for (const rc of restChunks) {
          events.push({
            barIndex: barIdx,
            startStepInBar: cursor - barStart,
            durationSteps: rc.steps,
            denominator: rc.denominator,
            dotted: rc.dotted,
            notes: [],
          });
          cursor += rc.steps;
        }
      }

      // Emit note chunks (tying if split across multiple chunks or across barline)
      const noteChunks = decomposeStepsToDurations(clippedEnd - clippedStart);
      const tiedAcrossBar = item.start16th < barStart;
      noteChunks.forEach((nc, chunkIdx) => {
        events.push({
          barIndex: barIdx,
          startStepInBar: cursor - barStart,
          durationSteps: nc.steps,
          denominator: nc.denominator,
          dotted: nc.dotted,
          tiedFromPrev: chunkIdx > 0 || tiedAcrossBar,
          notes: item.notes,
        });
        cursor += nc.steps;
      });
    }

    // Pad trailing silence to complete the bar
    if (cursor < barEnd) {
      const tailChunks = decomposeStepsToDurations(barEnd - cursor);
      for (const tc of tailChunks) {
        events.push({
          barIndex: barIdx,
          startStepInBar: cursor - barStart,
          durationSteps: tc.steps,
          denominator: tc.denominator,
          dotted: tc.dotted,
          notes: [],
        });
        cursor += tc.steps;
      }
    }

    bars.push({ barIndex: barIdx, events });
  }

  return bars;
}
