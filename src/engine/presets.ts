export interface ScorePreset {
  id: string;
  label: string;
  subtitle: string;
  instrumentId: string;
  bpm: number;
  timeSignature: readonly [number, number];
  alphaTex: string;
}

export const SCORE_PRESETS: readonly ScorePreset[] = [
  {
    id: 'blues-bend-lesson',
    label: 'Blues Bend Lesson',
    subtitle: '6-String Guitar · Try saying: "In bar 2 move the bend from 6th fret to 8th fret going to 10th"',
    instrumentId: 'guitar-6-standard',
    bpm: 112,
    timeSignature: [4, 4],
    alphaTex: [
      '\\title "A Minor Blues Lesson"',
      '\\artist "Teacher Demo"',
      '\\tempo 112',
      '\\staff{score tabs}',
      '\\tuning E4 B3 G3 D3 A2 E2',
      '.',
      '\\ts 4 4 :8 5.4 7.4 5.3 7.3 :4 5.2 8.2 |',
      ':2 6.3{b (0 4)} :4 5.3{v} :4 r |',
      ':8 (0.5 2.4){pm} (0.5 2.4){pm} (0.5 4.4) (0.5 2.4){pm} :2 (0.5 2.4 2.3)',
    ].join('\n'),
  },
  {
    id: 'gus-drax-shred',
    label: 'Neoclassical Shred (176 BPM)',
    subtitle: '6-String Guitar · 3-Notes-Per-String E Harmonic Minor Lead',
    instrumentId: 'guitar-6-standard',
    bpm: 176,
    timeSignature: [4, 4],
    alphaTex: [
      '\\title "Neoclassical Shred Etude"',
      '\\artist "Lead Study (0.6x Capture -> 176 BPM)"',
      '\\tempo 176',
      '\\staff{score tabs}',
      '\\tuning E4 B3 G3 D3 A2 E2',
      '.',
      '\\ts 4 4 :16 7.5{h} 9.5{h} 10.5 7.4{h} 9.4{h} 10.4 7.3{h} 9.3{h} 11.3 8.2{h} 10.2{h} 12.2 8.1{h} 11.1{h} 12.1 14.1 |',
      ':2 15.1{b (0 4) v} :2 12.1{v}',
    ].join('\n'),
  },
  {
    id: 'drop-d-riff',
    label: 'Prog Metal Drop-D Riff',
    subtitle: 'Drop D Guitar · Pedal-point palm mutes + 7th-position voicings',
    instrumentId: 'guitar-6-drop-d',
    bpm: 138,
    timeSignature: [4, 4],
    alphaTex: [
      '\\title "Drop D Pedal Riff"',
      '\\tempo 138',
      '\\staff{score tabs}',
      '\\tuning E4 B3 G3 D3 A2 D2',
      '.',
      '\\ts 4 4 :16 0.6{pm} 0.6{pm} :8 7.4 :16 0.6{pm} 0.6{pm} :8 8.4 :16 0.6{pm} 0.6{pm} :8 10.4 7.3 |',
      ':4 (0.6 0.5 0.4) :8 0.6{pm} 0.6{pm} :2 (3.6 3.5 3.4)',
    ].join('\n'),
  },
  {
    id: 'alto-sax-etude',
    label: 'Jazz Motif (Alto Sax Eb)',
    subtitle: 'Non-fretted Standard Notation · Auto +9 semitone Eb transposition',
    instrumentId: 'alto-sax-eb',
    bpm: 128,
    timeSignature: [4, 4],
    alphaTex: [
      '\\title "Bebop Line (Eb Alto Sax)"',
      '\\tempo 128',
      '\\staff{score}',
      '.',
      '\\ts 4 4 :8 C5 D5 E5 G5 A5 G5 F#5 G5 |',
      ':4 B5 :4 A5 :2 G5{v}',
    ].join('\n'),
  },
];
