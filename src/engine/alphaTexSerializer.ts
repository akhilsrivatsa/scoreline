/**
 * Bidirectional AlphaTex Serializer & Bar-Scoped Diff Helper.
 *
 * AlphaTex is Scoreline's "source code for sheet music":
 * - Fretted instruments serialize as `fret.string` (e.g., `8.3{b (0 4)}`)
 * - Non-fretted instruments serialize as pitched notes (e.g., `E4`, `C#5`)
 * - Bar-level slicing (`extractBarSlice` / `replaceBarSlice`) powers scoped Voice & Cmd+K edits.
 */

import { InstrumentProfile, midiToNoteName } from './instruments.js';
import { SolvedBar, SolvedBeatEvent, SolvedNote } from './viterbiSolver.js';

export interface ScoreMetadata {
  title: string;
  artist?: string;
  bpm: number;
  timeSignature: readonly [number, number];
}

/** Format a single note's effect annotations (`{b (0 4) pm h s}`). */
function formatNoteEffects(note: SolvedNote, tiedFromPrev?: boolean): string {
  const effects: string[] = [];

  if (tiedFromPrev) {
    effects.push('-');
  }
  if (note.bendSemitones && note.bendSemitones > 0) {
    // AlphaTex bend units are quarter-tones: 1 semitone = 2, whole-step (2 semitones) = 4
    const quarterTones = Math.round(note.bendSemitones * 2);
    effects.push(`b (0 ${quarterTones})`);
  }
  if (note.palmMute) {
    effects.push('pm');
  }
  if (note.slideToNext) {
    effects.push('sl');
  }
  if (note.hammerOnOrPullOff) {
    effects.push('h');
  }

  return effects.length > 0 ? `{${effects.join(' ')}}` : '';
}

function serializeSingleNote(
  note: SolvedNote,
  profile: InstrumentProfile,
  tiedFromPrev?: boolean
): string {
  const fx = formatNoteEffects(note, tiedFromPrev);
  if (profile.family === 'fretted') {
    return `${note.fret ?? 0}.${note.stringNumber ?? 1}${fx}`;
  }
  return `${note.writtenNoteName}${fx}`;
}

function serializeBeatEvent(event: SolvedBeatEvent, profile: InstrumentProfile): string {
  const dotSuffix = event.dotted ? '{d}' : '';

  if (event.notes.length === 0) {
    return `:${event.denominator} r${dotSuffix}`;
  }

  if (event.notes.length === 1) {
    const n = event.notes[0]!;
    // Combine dotted flag into note effects if both exist
    const base = serializeSingleNote(n, profile, event.tiedFromPrev);
    if (!event.dotted) {
      return `:${event.denominator} ${base}`;
    }
    if (base.endsWith('}')) {
      return `:${event.denominator} ${base.slice(0, -1)} d}`;
    }
    return `:${event.denominator} ${base}{d}`;
  }

  // Polyphonic chord: `(0.6 2.5 2.4){pm}`
  const chordBody = event.notes
    .map((n) =>
      profile.family === 'fretted'
        ? `${n.fret ?? 0}.${n.stringNumber ?? 1}`
        : n.writtenNoteName
    )
    .join(' ');

  const sharedFlags: string[] = [];
  if (event.dotted) sharedFlags.push('d');
  if (event.tiedFromPrev) sharedFlags.push('-');
  if (event.notes.some((n) => n.palmMute)) sharedFlags.push('pm');

  const chordFx = sharedFlags.length > 0 ? `{${sharedFlags.join(' ')}}` : '';
  return `:${event.denominator} (${chordBody})${chordFx}`;
}

/** Serialize solved bars + instrument profile into a complete AlphaTex document. */
export function serializeScoreToAlphaTex(
  bars: readonly SolvedBar[],
  profile: InstrumentProfile,
  meta: ScoreMetadata
): string {
  const headerLines: string[] = [
    `\\title "${meta.title.replace(/"/g, '\\"')}"`,
  ];
  if (meta.artist) {
    headerLines.push(`\\artist "${meta.artist.replace(/"/g, '\\"')}"`);
  }
  headerLines.push(`\\tempo ${meta.bpm}`);

  if (profile.family === 'fretted') {
    const tuningNames = profile.tuningMidi.map(midiToNoteName).join(' ');
    headerLines.push(`\\staff{score tabs}`);
    headerLines.push(`\\tuning ${tuningNames}`);
    if (profile.clef === 'F4') {
      headerLines.push(`\\clef F4`);
    }
  } else {
    headerLines.push(`\\staff{score}`);
    if (profile.clef === 'F4') {
      headerLines.push(`\\clef F4`);
    }
  }

  headerLines.push('.');

  const [num, den] = meta.timeSignature;
  const barStrings = bars.map((bar, idx) => {
    const tsPrefix = idx === 0 ? `\\ts ${num} ${den} ` : '';
    const eventsStr = bar.events.map((ev) => serializeBeatEvent(ev, profile)).join(' ');
    return `${tsPrefix}${eventsStr}`;
  });

  return `${headerLines.join('\n')}\n${barStrings.join(' |\n')}`;
}

export interface AlphaTexBarSlice {
  header: string;
  bars: string[];
  selectedBars: string[];
  /** 1-based inclusive start bar */
  startBarNumber: number;
  /** 1-based inclusive end bar */
  endBarNumber: number;
}

/**
 * Split an AlphaTex document into its header (before `.`) and individual measures (`|`),
 * extracting a 1-based bar slice for scoped Voice / Cmd+K editing.
 */
export function extractBarSlice(
  alphaTex: string,
  startBarNumber: number,
  endBarNumber: number
): AlphaTexBarSlice {
  const dotMatch = alphaTex.match(/\n\.\s*\n/);
  let header = '';
  let body = alphaTex;

  if (dotMatch && dotMatch.index !== undefined) {
    const splitPos = dotMatch.index + dotMatch[0].length;
    header = alphaTex.slice(0, splitPos).trimEnd();
    body = alphaTex.slice(splitPos);
  }

  const bars = body
    .split('|')
    .map((b) => b.trim())
    .filter((b) => b.length > 0);

  const clampedStart = Math.max(1, Math.min(startBarNumber, bars.length || 1));
  const clampedEnd = Math.max(clampedStart, Math.min(endBarNumber, bars.length || 1));

  return {
    header,
    bars,
    selectedBars: bars.slice(clampedStart - 1, clampedEnd),
    startBarNumber: clampedStart,
    endBarNumber: clampedEnd,
  };
}

/**
 * Splice updated bar AlphaTex strings back into the original document cleanly.
 */
export function replaceBarSlice(
  alphaTex: string,
  startBarNumber: number,
  endBarNumber: number,
  replacementBarsTex: string
): string {
  const slice = extractBarSlice(alphaTex, startBarNumber, endBarNumber);
  const newBars = replacementBarsTex
    .split('|')
    .map((b) => b.trim())
    .filter((b) => b.length > 0);

  const mergedBars = [
    ...slice.bars.slice(0, slice.startBarNumber - 1),
    ...newBars,
    ...slice.bars.slice(slice.endBarNumber),
  ];

  const bodyStr = mergedBars.join(' |\n');
  return slice.header ? `${slice.header}\n${bodyStr}` : bodyStr;
}
