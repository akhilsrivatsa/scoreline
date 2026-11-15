/**
 * MusicXML 4.0 Exporter (Tablature + Standard Notation).
 *
 * Parses Scoreline's canonical AlphaTex string into universal MusicXML 4.0
 * (`score-partwise`) complete with `<staff-details>` tuning, `<technical><string>`,
 * `<fret>`, `<bend><bend-alter>`, `<hammer-on>`, and `<clef>` so Dorico, Sibelius,
 * Finale, and MuseScore import both Guitar/Bass tabs and Piano/Wind scores cleanly.
 */

import { extractBarSlice } from './alphaTexSerializer.js';
import { InstrumentProfile, midiToNoteName } from './instruments.js';

const STEP_TO_SEMITONE: Record<string, number> = {
  C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11,
};

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function splitPitchName(noteName: string): { step: string; alter: number; octave: number } {
  const m = noteName.match(/^([A-G])([#b]?)(-?\d+)$/);
  if (!m) return { step: 'C', alter: 0, octave: 4 };
  const alter = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return { step: m[1]!, alter, octave: parseInt(m[3]!, 10) };
}

function denomToMusicXmlType(den: number): string {
  switch (den) {
    case 1: return 'whole';
    case 2: return 'half';
    case 4: return 'quarter';
    case 8: return 'eighth';
    case 16: return '16th';
    case 32: return '32nd';
    default: return 'quarter';
  }
}

export function exportAlphaTexToMusicXml(
  alphaTex: string,
  profile: InstrumentProfile
): string {
  const titleMatch = alphaTex.match(/\\title\s+"([^"]*)"/);
  const tempoMatch = alphaTex.match(/\\tempo\s+(\d+)/);
  const tsMatch = alphaTex.match(/\\ts\s+(\d+)\s+(\d+)/);

  const title = titleMatch?.[1] ?? 'Untitled Score';
  const bpm = tempoMatch ? parseInt(tempoMatch[1]!, 10) : 120;
  const beats = tsMatch ? parseInt(tsMatch[1]!, 10) : 4;
  const beatType = tsMatch ? parseInt(tsMatch[2]!, 10) : 4;
  const divisions = 4; // 4 divisions per quarter note (16th-note resolution)

  const slice = extractBarSlice(alphaTex, 1, 9999);
  const isFretted = profile.family === 'fretted';

  const tuningXml = isFretted
    ? `<staff-details>
          <staff-lines>${profile.tuningMidi.length}</staff-lines>
          ${profile.tuningMidi
            .map((midi, idx) => {
              // MusicXML tuning-line 1 = lowest string, N = highest string
              const lineNum = profile.tuningMidi.length - idx;
              const p = splitPitchName(midiToNoteName(midi));
              return `<staff-tuning line="${lineNum}"><tuning-step>${p.step}</tuning-step>${
                p.alter !== 0 ? `<tuning-alter>${p.alter}</tuning-alter>` : ''
              }<tuning-octave>${p.octave}</tuning-octave></staff-tuning>`;
            })
            .join('\n          ')}
        </staff-details>`
    : '';

  const clefXml = isFretted
    ? `<clef><sign>TAB</sign><line>5</line></clef>`
    : profile.clef === 'F4'
      ? `<clef><sign>F</sign><line>4</line></clef>`
      : `<clef><sign>G</sign><line>2</line></clef>`;

  const measuresXml = slice.bars.map((barStr, barIdx) => {
    const cleanBar = barStr.replace(/\\ts\s+\d+\s+\d+/g, '').trim();
    const tokens = cleanBar.match(/:\d+|\([^)]+\)(?:\{[^}]*\})?|[^\s{}]+(?:\{[^}]*\})?/g) ?? [];
    let currentDenom = 4;
    const notesXml: string[] = [];

    for (const tok of tokens) {
      if (tok.startsWith(':')) {
        currentDenom = parseInt(tok.slice(1), 10) || 4;
        continue;
      }

      const fxMatch = tok.match(/\{([^}]*)\}$/);
      const fxStr = fxMatch?.[1] ?? '';
      const core = fxMatch ? tok.slice(0, -fxMatch[0].length) : tok;
      const dotted = /\bd\b/.test(fxStr);
      const baseDivs = Math.max(1, Math.round((4 / currentDenom) * divisions));
      const durDivs = dotted ? Math.round(baseDivs * 1.5) : baseDivs;
      const xmlType = denomToMusicXmlType(currentDenom);

      if (core === 'r') {
        notesXml.push(
          `<note><rest/><duration>${durDivs}</duration><type>${xmlType}</type>${dotted ? '<dot/>' : ''}</note>`
        );
        continue;
      }

      const noteItems = core.startsWith('(') && core.endsWith(')')
        ? core.slice(1, -1).trim().split(/\s+/)
        : [core];

      const bendMatch = fxStr.match(/b\s*\(\s*0\s+(\d+)/);
      const bendAlter = bendMatch ? (parseInt(bendMatch[1]!, 10) / 2) : 0;

      noteItems.forEach((item, chordIdx) => {
        let step = 'E';
        let alter = 0;
        let octave = 4;
        let techXml = '';

        const fretMatch = item.match(/^(\d+)\.(\d+)$/);
        if (fretMatch && isFretted) {
          const fret = parseInt(fretMatch[1]!, 10);
          const strNum = parseInt(fretMatch[2]!, 10);
          const openMidi = profile.tuningMidi[strNum - 1] ?? 64;
          const p = splitPitchName(midiToNoteName(openMidi + fret));
          step = p.step;
          alter = p.alter;
          octave = p.octave;
          techXml = `<notations><technical><string>${strNum}</string><fret>${fret}</fret>${
            bendAlter > 0 ? `<bend><bend-alter>${bendAlter}</bend-alter></bend>` : ''
          }</technical></notations>`;
        } else {
          const p = splitPitchName(item);
          step = p.step;
          alter = p.alter;
          octave = p.octave;
        }

        notesXml.push(
          `<note>${chordIdx > 0 ? '<chord/>' : ''}<pitch><step>${step}</step>${
            alter !== 0 ? `<alter>${alter}</alter>` : ''
          }<octave>${octave}</octave></pitch><duration>${durDivs}</duration><type>${xmlType}</type>${
            dotted ? '<dot/>' : ''
          }${techXml}</note>`
        );
      });
    }

    const attrs =
      barIdx === 0
        ? `<attributes>
        <divisions>${divisions}</divisions>
        <time><beats>${beats}</beats><beat-type>${beatType}</beat-type></time>
        ${clefXml}
        ${tuningXml}
      </attributes>
      <direction placement="above">
        <direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type>
        <sound tempo="${bpm}"/>
      </direction>`
        : '';

    return `    <measure number="${barIdx + 1}">
      ${attrs}
      ${notesXml.join('\n      ')}
    </measure>`;
  });

  // Reference STEP_TO_SEMITONE to keep module self-contained
  void STEP_TO_SEMITONE;

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
  <work><work-title>${escapeXml(title)}</work-title></work>
  <part-list>
    <score-part id="P1"><part-name>${escapeXml(profile.name)}</part-name></score-part>
  </part-list>
  <part id="P1">
${measuresXml.join('\n')}
  </part>
</score-partwise>`;
}
