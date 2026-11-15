/**
 * Deterministic Voice & Cmd+K Musical Command Engine.
 *
 * Translates natural musician speech ("move the bend from 6th fret to 8th fret going to 10th",
 * "shift bar 2 to 7th position", "add palm mute", "play at half speed", "undo") into
 * instant, deterministic AlphaTex AST mutations or transport actions in <1ms offline,
 * while complex open-ended prompts escalate seamlessly to Gemini (`gemini-3.8-flash`).
 */

import { extractBarSlice, replaceBarSlice } from './alphaTexSerializer.js';
import { getCandidatePositions, InstrumentProfile, midiToNoteName } from './instruments.js';

export type TransportAction =
  | { type: 'play'; speed?: number; barNumber?: number }
  | { type: 'stop' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'record' };

export type VoiceCommandResult =
  | {
      handled: true;
      kind: 'edit_bars';
      updatedAlphaTex: string;
      updatedBarsTex: string;
      startBarNumber: number;
      endBarNumber: number;
      explanation: string;
      source: 'local-grammar' | 'gemini';
    }
  | {
      handled: true;
      kind: 'transport';
      transport: TransportAction;
      explanation: string;
      source: 'local-grammar' | 'gemini';
    }
  | {
      handled: false;
      reason: string;
    };

/** Parse spoken ordinals/numbers ("6th", "eighth", "10", "bar two") into integers. */
const WORD_NUMBERS: Record<string, number> = {
  zero: 0, open: 0,
  one: 1, first: 1, '1st': 1,
  two: 2, second: 2, '2nd': 2,
  three: 3, third: 3, '3rd': 3,
  four: 4, fourth: 4,
  five: 5, fifth: 5,
  six: 6, sixth: 6,
  seven: 7, seventh: 7,
  eight: 8, eighth: 8,
  nine: 9, ninth: 9,
  ten: 10, tenth: 10,
  eleven: 11, eleventh: 11,
  twelve: 12, twelfth: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20,
};

function parseSpokenNumber(token: string | undefined): number | null {
  if (!token) return null;
  const clean = token.toLowerCase().trim();
  if (clean in WORD_NUMBERS) return WORD_NUMBERS[clean]!;
  const numMatch = clean.match(/^(\d+)(?:st|nd|rd|th)?$/);
  return numMatch ? parseInt(numMatch[1]!, 10) : null;
}

function appendEffectToToken(effectBody: string | undefined, flag: string): string {
  const existing = (effectBody ?? '').trim();
  const parts = existing ? existing.split(/\s+/) : [];
  if (!parts.includes(flag)) parts.push(flag);
  return `{${parts.join(' ')}}`;
}

/** Shift every fretted note in an AlphaTex snippet into [minFret, maxFret] while preserving exact concert pitch! */
export function refretAlphaTexBarToZone(
  barsTex: string,
  profile: InstrumentProfile,
  minFret: number,
  maxFret: number
): string {
  if (profile.family !== 'fretted') return barsTex;
  const center = (minFret + maxFret) / 2;

  return barsTex.replace(/(\b\d+)\.(\d+)/g, (full, fretStr: string, strStr: string) => {
    const fret = parseInt(fretStr, 10);
    const stringNum = parseInt(strStr, 10);
    const openMidi = profile.tuningMidi[stringNum - 1];
    if (openMidi === undefined) return full;

    const concertMidi = openMidi + fret;
    const candidates = getCandidatePositions(concertMidi, profile);
    if (candidates.length === 0) return full;

    const best = candidates.slice().sort((a, b) => {
      const aIn = a.fret >= minFret && a.fret <= maxFret ? 0 : 1;
      const bIn = b.fret >= minFret && b.fret <= maxFret ? 0 : 1;
      if (aIn !== bIn) return aIn - bIn;
      return Math.abs(a.fret - center) - Math.abs(b.fret - center);
    })[0]!;

    return `${best.fret}.${best.stringNumber}`;
  });
}

/** Shift fretted notes onto an adjacent string (`deltaString = +1` lower string, `-1` higher string) keeping exact pitch. */
export function shiftStringSamePitch(
  barsTex: string,
  profile: InstrumentProfile,
  deltaString: 1 | -1
): string {
  if (profile.family !== 'fretted') return barsTex;

  return barsTex.replace(/(\b\d+)\.(\d+)/g, (full, fretStr: string, strStr: string) => {
    const fret = parseInt(fretStr, 10);
    const stringNum = parseInt(strStr, 10);
    const targetString = stringNum + deltaString;
    const currOpen = profile.tuningMidi[stringNum - 1];
    const targetOpen = profile.tuningMidi[targetString - 1];
    if (currOpen === undefined || targetOpen === undefined) return full;

    const newFret = currOpen + fret - targetOpen;
    if (newFret < 0 || newFret > profile.fretCount) return full;
    return `${newFret}.${targetString}`;
  });
}

/** Execute a spoken or typed musical command against the selected bar range of an AlphaTex document. */
export function applyLocalVoiceCommand(
  alphaTex: string,
  commandText: string,
  defaultStartBar: number,
  defaultEndBar: number,
  profile: InstrumentProfile
): VoiceCommandResult {
  const norm = commandText.trim().toLowerCase();
  if (!norm) return { handled: false, reason: 'Empty command' };

  // 1. Hands-Free Transport Commands
  if (/^(undo|undo that|revert)\b/.test(norm)) {
    return { handled: true, kind: 'transport', transport: { type: 'undo' }, explanation: 'Undid last edit.', source: 'local-grammar' };
  }
  if (/^(redo)\b/.test(norm)) {
    return { handled: true, kind: 'transport', transport: { type: 'redo' }, explanation: 'Redid edit.', source: 'local-grammar' };
  }
  if (/^(stop|pause)\b/.test(norm)) {
    return { handled: true, kind: 'transport', transport: { type: 'stop' }, explanation: 'Stopped playback.', source: 'local-grammar' };
  }
  if (/^(record|start recording|punch in)\b/.test(norm)) {
    return { handled: true, kind: 'transport', transport: { type: 'record' }, explanation: 'Started playthrough recording.', source: 'local-grammar' };
  }
  if (/^(play|loop)\b/.test(norm)) {
    const half = /half\s*speed|slow|0\.5/.test(norm);
    const barMatch = norm.match(/bar\s+(\w+)/);
    const barNumber = barMatch ? parseSpokenNumber(barMatch[1]) ?? undefined : undefined;
    return {
      handled: true,
      kind: 'transport',
      transport: { type: 'play', speed: half ? 0.5 : 1.0, barNumber },
      explanation: half ? 'Playing at 0.5x speed.' : 'Playing score.',
      source: 'local-grammar',
    };
  }

  // Extract explicit bar reference if spoken ("in bar 2", "bars 1 to 4")
  let startBar = defaultStartBar;
  let endBar = defaultEndBar;
  const rangeMatch = norm.match(/bars?\s+(\w+)\s*(?:to|through|-)\s*(\w+)/);
  const singleBarMatch = norm.match(/bar\s+(\w+)/);
  if (rangeMatch) {
    const s = parseSpokenNumber(rangeMatch[1]);
    const e = parseSpokenNumber(rangeMatch[2]);
    if (s !== null && e !== null) {
      startBar = s;
      endBar = e;
    }
  } else if (singleBarMatch) {
    const b = parseSpokenNumber(singleBarMatch[1]);
    if (b !== null) {
      startBar = b;
      endBar = b;
    }
  }

  const slice = extractBarSlice(alphaTex, startBar, endBar);
  const currentTex = slice.selectedBars.join(' |\n');
  let nextTex = currentTex;
  let explanation = '';

  // 2. Bend Relocation & Target Pitch ("move the bend from 6th fret to 8th fret going to 10th")
  const bendMove = norm.match(
    /bend.*?(?:from\s+)?(\w+)(?:\s*fret)?\s+to\s+(\w+)(?:\s*fret)?(?:\s+(?:going|up|bending)\s+to\s+(\w+))?/
  );
  if (bendMove) {
    const fromFret = parseSpokenNumber(bendMove[1]);
    const toFret = parseSpokenNumber(bendMove[2]);
    const targetFret = parseSpokenNumber(bendMove[3]);
    if (fromFret !== null && toFret !== null) {
      const semitones = targetFret !== null && targetFret > toFret ? targetFret - toFret : 2;
      const quarterTones = Math.max(1, Math.round(semitones * 2));
      const bendRegex = new RegExp(`\\b${fromFret}\\.(\\d+)(\\{[^}]*\\})?`, 'g');
      nextTex = currentTex.replace(bendRegex, (_m, strNum: string) => `${toFret}.${strNum}{b (0 ${quarterTones})}`);
      explanation =
        targetFret !== null
          ? `Moved bend from fret ${fromFret} to fret ${toFret} bending up to fret ${targetFret} (+${semitones} semitones).`
          : `Moved bend from fret ${fromFret} to fret ${toFret}.`;
    }
  }

  // 3. Position / Neck-Box Shifting ("move to 7th position", "shift to 5th fret position")
  if (!explanation) {
    const posMatch = norm.match(/(?:move|shift|play|put|refret).*?(\w+)\s+position/);
    if (posMatch) {
      const posFret = parseSpokenNumber(posMatch[1]);
      if (posFret !== null) {
        nextTex = refretAlphaTexBarToZone(currentTex, profile, posFret, posFret + 4);
        explanation = `Re-fretted bar${slice.startBarNumber !== slice.endBarNumber ? 's' : ''} into ${posFret}th position (frets ${posFret}–${posFret + 4}) preserving exact pitches.`;
      }
    }
  }

  // 4. Palm Muting / Hammer-Ons / Vibrato / Slides
  if (!explanation && /remove\s+palm\s*mut/.test(norm)) {
    nextTex = currentTex.replace(/\{([^}]*)\}/g, (_m, body: string) => {
      const cleaned = body.split(/\s+/).filter((t) => t && t !== 'pm').join(' ');
      return cleaned ? `{${cleaned}}` : '';
    });
    explanation = 'Removed palm muting.';
  } else if (!explanation && /palm\s*mut/.test(norm)) {
    const lowOnly = /low|open\s*e|pedal/.test(norm);
    nextTex = currentTex.replace(/(\b\d+\.\d+)(\{[^}]*\})?/g, (full, note: string, fx?: string) => {
      if (lowOnly && !/\.(5|6|7)$/.test(note)) return full;
      const body = fx ? fx.slice(1, -1) : undefined;
      return `${note}${appendEffectToToken(body, 'pm')}`;
    });
    explanation = lowOnly ? 'Added palm muting to low-string notes.' : 'Added palm muting.';
  } else if (!explanation && /hammer[\s-]*on|pull[\s-]*off|legato/.test(norm)) {
    nextTex = currentTex.replace(/(\b\d+\.\d+)(\{[^}]*\})?/g, (_full, note: string, fx?: string) => {
      const body = fx ? fx.slice(1, -1) : undefined;
      return `${note}${appendEffectToToken(body, 'h')}`;
    });
    explanation = 'Marked notes with legato hammer-on / pull-off articulation.';
  } else if (!explanation && /vibrato/.test(norm)) {
    nextTex = currentTex.replace(/(\b\d+\.\d+|[A-G]#?\d)(\{[^}]*\})?/g, (_full, note: string, fx?: string) => {
      const body = fx ? fx.slice(1, -1) : undefined;
      return `${note}${appendEffectToToken(body, 'v')}`;
    });
    explanation = 'Added vibrato.';
  } else if (!explanation && /\bslide\b/.test(norm)) {
    nextTex = currentTex.replace(/(\b\d+\.\d+)(\{[^}]*\})?/g, (_full, note: string, fx?: string) => {
      const body = fx ? fx.slice(1, -1) : undefined;
      return `${note}${appendEffectToToken(body, 'sl')}`;
    });
    explanation = 'Added legato slide articulation.';
  }

  // 5. Transpose Octave / Semitones (Works for both Guitar/Bass AND Piano/Sax!)
  if (!explanation && /octave\s+(up|down)|(?:up|down)\s+an?\s+octave|transpose\s+(up|down)\s+(\w+)/.test(norm)) {
    const down = /\bdown\b/.test(norm);
    const semiMatch = norm.match(/transpose\s+(?:up|down)\s+(\w+)/);
    const absSemi = semiMatch ? parseSpokenNumber(semiMatch[1]) ?? 12 : 12;
    const delta = down ? -absSemi : absSemi;

    if (profile.family === 'fretted') {
      nextTex = currentTex.replace(/(\b\d+)\.(\d+)/g, (full, fretStr: string, strStr: string) => {
        const fret = parseInt(fretStr, 10);
        const strNum = parseInt(strStr, 10);
        const openMidi = profile.tuningMidi[strNum - 1];
        if (openMidi === undefined) return full;
        const candidates = getCandidatePositions(openMidi + fret + delta, profile);
        if (candidates.length === 0) return full;
        const best = candidates.slice().sort((a, b) => Math.abs(a.fret - fret) - Math.abs(b.fret - fret))[0]!;
        return `${best.fret}.${best.stringNumber}`;
      });
    } else {
      const noteMap: Record<string, number> = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
      nextTex = currentTex.replace(/\b([A-G][#b]?)(-?\d)\b/g, (full, pc: string, octStr: string) => {
        const semi = noteMap[pc];
        if (semi === undefined) return full;
        const midi = (parseInt(octStr, 10) + 1) * 12 + semi + delta;
        return midiToNoteName(midi);
      });
    }
    explanation = `Transposed ${delta > 0 ? `+${delta}` : delta} semitones.`;
  }

  // 6. Repeat Bar(s) ("repeat this bar twice", "duplicate bar")
  if (!explanation && /\b(repeat|duplicate)\b/.test(norm)) {
    nextTex = `${currentTex} |\n${currentTex}`;
    explanation = `Duplicated bar${slice.startBarNumber !== slice.endBarNumber ? 's' : ''} ${slice.startBarNumber}–${slice.endBarNumber}.`;
  }

  if (!explanation || nextTex === currentTex) {
    return { handled: false, reason: 'Needs LLM interpretation for open-ended musical edit' };
  }

  const updatedAlphaTex = replaceBarSlice(alphaTex, slice.startBarNumber, slice.endBarNumber, nextTex);
  return {
    handled: true,
    kind: 'edit_bars',
    updatedAlphaTex,
    updatedBarsTex: nextTex,
    startBarNumber: slice.startBarNumber,
    endBarNumber: slice.endBarNumber,
    explanation,
    source: 'local-grammar',
  };
}
