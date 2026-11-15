/**
 * Multi-instrument profile definitions.
 *
 * Keeps Scoreline instrument-agnostic: fretted instruments (Guitar, Bass, Ukulele)
 * carry open-string MIDI tunings for the Viterbi fretboard solver, while non-fretted
 * instruments (Piano, Saxophone, Violin) map pitches directly to standard notation
 * with optional concert-to-written transposition.
 */

export type InstrumentFamily = 'fretted' | 'keyboard' | 'wind' | 'bowed';

export interface InstrumentProfile {
  id: string;
  name: string;
  family: InstrumentFamily;
  clef: 'G2' | 'F4' | 'grand';
  /** Show tablature staff alongside standard notation */
  showTablature: boolean;
  /**
   * Open-string MIDI pitches ordered from String 1 (highest pitch) to String N (lowest pitch).
   * Matches Guitar Pro and AlphaTex string numbering conventions.
   * Empty for non-fretted instruments.
   */
  tuningMidi: readonly number[];
  /** Maximum playable fret (0 for non-fretted instruments) */
  fretCount: number;
  /** Semitones added to concert pitch to produce written notation (e.g. +9 for Eb Alto Sax) */
  transposeSemitones: number;
  /** Maximum comfortable fret span between index and pinky for a single chord/shape */
  maxFretSpan: number;
}

export interface FretPosition {
  /** 1-based string number (1 = highest-pitched string, 6 = low E on standard guitar) */
  stringNumber: number;
  /** 0 = open string, 1..fretCount = fretted note */
  fret: number;
  /** Resulting concert MIDI pitch */
  midiPitch: number;
}

const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export const INSTRUMENT_PROFILES: Record<string, InstrumentProfile> = {
  'guitar-6-standard': {
    id: 'guitar-6-standard',
    name: '6-String Guitar (Standard E)',
    family: 'fretted',
    clef: 'G2',
    showTablature: true,
    // String 1..6: E4(64), B3(59), G3(55), D3(50), A2(45), E2(40)
    tuningMidi: [64, 59, 55, 50, 45, 40],
    fretCount: 24,
    transposeSemitones: 0,
    maxFretSpan: 5,
  },
  'guitar-6-drop-d': {
    id: 'guitar-6-drop-d',
    name: '6-String Guitar (Drop D)',
    family: 'fretted',
    clef: 'G2',
    showTablature: true,
    // String 1..6: E4(64), B3(59), G3(55), D3(50), A2(45), D2(38)
    tuningMidi: [64, 59, 55, 50, 45, 38],
    fretCount: 24,
    transposeSemitones: 0,
    maxFretSpan: 5,
  },
  'guitar-7-standard': {
    id: 'guitar-7-standard',
    name: '7-String Guitar (Standard B)',
    family: 'fretted',
    clef: 'G2',
    showTablature: true,
    tuningMidi: [64, 59, 55, 50, 45, 40, 35],
    fretCount: 24,
    transposeSemitones: 0,
    maxFretSpan: 5,
  },
  'bass-4-standard': {
    id: 'bass-4-standard',
    name: '4-String Bass (Standard)',
    family: 'fretted',
    clef: 'F4',
    showTablature: true,
    // String 1..4: G2(43), D2(38), A1(33), E1(28)
    tuningMidi: [43, 38, 33, 28],
    fretCount: 21,
    transposeSemitones: 0,
    maxFretSpan: 4,
  },
  'piano-standard': {
    id: 'piano-standard',
    name: 'Piano / Keys',
    family: 'keyboard',
    clef: 'grand',
    showTablature: false,
    tuningMidi: [],
    fretCount: 0,
    transposeSemitones: 0,
    maxFretSpan: 0,
  },
  'alto-sax-eb': {
    id: 'alto-sax-eb',
    name: 'Alto Saxophone (Eb)',
    family: 'wind',
    clef: 'G2',
    showTablature: false,
    tuningMidi: [],
    fretCount: 0,
    transposeSemitones: 9,
    maxFretSpan: 0,
  },
};

/** Convert MIDI note number (e.g. 64) to AlphaTex-compatible scientific pitch (e.g. "E4"). */
export function midiToNoteName(midi: number): string {
  const rounded = Math.round(midi);
  const pitchClass = ((rounded % 12) + 12) % 12;
  const octave = Math.floor(rounded / 12) - 1;
  return `${NOTE_NAMES_SHARP[pitchClass]}${octave}`;
}

/** Enumerate all valid (string, fret) locations for a single concert MIDI pitch. */
export function getCandidatePositions(
  midiPitch: number,
  profile: InstrumentProfile
): FretPosition[] {
  if (profile.family !== 'fretted') {
    return [];
  }

  const positions: FretPosition[] = [];
  for (let idx = 0; idx < profile.tuningMidi.length; idx++) {
    const openMidi = profile.tuningMidi[idx]!;
    const fret = midiPitch - openMidi;
    if (fret >= 0 && fret <= profile.fretCount) {
      positions.push({
        stringNumber: idx + 1,
        fret,
        midiPitch,
      });
    }
  }
  return positions;
}
