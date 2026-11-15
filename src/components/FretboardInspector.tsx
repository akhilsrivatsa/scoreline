'use client';

import React, { useMemo } from 'react';
import {
  extractBarSlice,
  InstrumentProfile,
  midiToNoteName,
  refretAlphaTexBarToZone,
  replaceBarSlice,
  shiftStringSamePitch,
} from '@/engine';

interface FretboardInspectorProps {
  alphaTex: string;
  selectedBar: number;
  profile: InstrumentProfile;
  handZone: readonly [number, number] | null;
  onChangeHandZone: (zone: readonly [number, number] | null) => void;
  onApplyBarEdit: (updatedTex: string, summary: string) => void;
}

const POSITION_PRESETS: { label: string; min: number; max: number }[] = [
  { label: 'Open (0–4)', min: 0, max: 4 },
  { label: '5th Pos (5–9)', min: 5, max: 9 },
  { label: '7th Pos (7–11)', min: 7, max: 11 },
  { label: '9th Pos (9–13)', min: 9, max: 13 },
  { label: '12th Pos (12–16)', min: 12, max: 16 },
];

export function FretboardInspector({
  alphaTex,
  selectedBar,
  profile,
  handZone,
  onChangeHandZone,
  onApplyBarEdit,
}: FretboardInspectorProps) {
  // Parse active (string, fret) notes inside selectedBar so they glow on the visual neck!
  const activeBarNotes = useMemo(() => {
    if (profile.family !== 'fretted') return new Map<string, string>();
    const slice = extractBarSlice(alphaTex, selectedBar, selectedBar);
    const text = slice.selectedBars[0] ?? '';
    const map = new Map<string, string>();
    const regex = /(\b\d+)\.(\d+)/g;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      const fret = parseInt(m[1]!, 10);
      const str = parseInt(m[2]!, 10);
      const openMidi = profile.tuningMidi[str - 1];
      if (openMidi !== undefined) {
        map.set(`${str}:${fret}`, midiToNoteName(openMidi + fret));
      }
    }
    return map;
  }, [alphaTex, selectedBar, profile]);

  if (profile.family !== 'fretted') {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 px-4 py-3 text-xs text-slate-300 print:hidden">
        <div className="flex items-center justify-between">
          <span>
            <strong className="text-white">{profile.name}</strong> · Standard Notation Mode
            {profile.transposeSemitones !== 0
              ? ` (Auto Transposition: +${profile.transposeSemitones} semitones concert → written)`
              : ' (Concert Pitch)'}
          </span>
          <span className="text-slate-400">No fretboard ambiguity — direct pitch-to-staff mapping active</span>
        </div>
      </div>
    );
  }

  const maxVisibleFret = 18;
  const frets = Array.from({ length: maxVisibleFret + 1 }, (_, i) => i);
  const markerFrets = new Set([3, 5, 7, 9, 12, 15, 17]);

  const handlePositionRefret = (min: number, max: number, label: string) => {
    onChangeHandZone([min, max]);
    const slice = extractBarSlice(alphaTex, selectedBar, selectedBar);
    const barTex = slice.selectedBars[0] ?? '';
    const nextBar = refretAlphaTexBarToZone(barTex, profile, min, max);
    if (nextBar !== barTex) {
      const nextDoc = replaceBarSlice(alphaTex, selectedBar, selectedBar, nextBar);
      onApplyBarEdit(nextDoc, `Re-solved Bar ${selectedBar} into ${label} (same exact pitches)`);
    }
  };

  const handleShiftString = (delta: 1 | -1) => {
    const slice = extractBarSlice(alphaTex, selectedBar, selectedBar);
    const barTex = slice.selectedBars[0] ?? '';
    const nextBar = shiftStringSamePitch(barTex, profile, delta);
    if (nextBar !== barTex) {
      const nextDoc = replaceBarSlice(alphaTex, selectedBar, selectedBar, nextBar);
      onApplyBarEdit(
        nextDoc,
        `Shifted Bar ${selectedBar} ${delta === 1 ? 'down to thicker string' : 'up to thinner string'} (pitch preserved)`
      );
    }
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3.5 print:hidden">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold text-slate-200">
            Bar {selectedBar} Fretboard Solver
          </span>
          <span className="text-slate-500">·</span>
          <span className="text-slate-400">
            Click a neck zone to re-fret Bar {selectedBar} without changing pitches:
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {POSITION_PRESETS.map((p) => {
            const active = handZone?.[0] === p.min && handZone?.[1] === p.max;
            return (
              <button
                key={p.label}
                type="button"
                onClick={() => handlePositionRefret(p.min, p.max, p.label)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {p.label}
              </button>
            );
          })}
          <div className="ml-1 flex items-center gap-1 border-l border-slate-700 pl-2">
            <button
              type="button"
              onClick={() => handleShiftString(-1)}
              title="Move notes to adjacent higher-pitched string keeping exact pitch"
              className="rounded bg-slate-800 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-700"
            >
              String ↑
            </button>
            <button
              type="button"
              onClick={() => handleShiftString(1)}
              title="Move notes to adjacent lower-pitched string keeping exact pitch"
              className="rounded bg-slate-800 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-700"
            >
              String ↓
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Fretboard Grid */}
      <div className="overflow-x-auto">
        <div className="min-w-[680px] rounded-lg border border-amber-950/60 bg-gradient-to-b from-stone-900 to-stone-950 px-2 py-2">
          {profile.tuningMidi.map((openMidi, idx) => {
            const strNum = idx + 1;
            return (
              <div key={strNum} className="flex items-center">
                <div className="w-10 pr-2 text-right font-mono text-[10px] font-semibold text-amber-300/90">
                  {midiToNoteName(openMidi)}
                </div>
                <div className="grid flex-1" style={{ gridTemplateColumns: `repeat(${frets.length}, minmax(0, 1fr))` }}>
                  {frets.map((fret) => {
                    const noteLabel = activeBarNotes.get(`${strNum}:${fret}`);
                    const inZone = handZone ? fret >= handZone[0] && fret <= handZone[1] : false;
                    return (
                      <div
                        key={fret}
                        className={`relative flex h-5 items-center justify-center border-r ${
                          fret === 0 ? 'border-r-2 border-r-amber-200/70 bg-stone-950/70' : 'border-r-stone-700/70'
                        } ${inZone ? 'bg-indigo-500/10' : ''}`}
                      >
                        {/* Guitar string wire */}
                        <div
                          className="w-full bg-stone-400/50"
                          style={{ height: `${Math.max(1, Math.min(3, 1 + idx * 0.32))}px` }}
                        />
                        {noteLabel ? (
                          <span className="absolute z-10 flex h-4 min-w-[20px] items-center justify-center rounded-full bg-indigo-500 px-1 font-mono text-[9px] font-bold text-white shadow ring-1 ring-indigo-300">
                            {fret}
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {/* Fret numbers row */}
          <div className="mt-1 flex items-center">
            <div className="w-10" />
            <div className="grid flex-1" style={{ gridTemplateColumns: `repeat(${frets.length}, minmax(0, 1fr))` }}>
              {frets.map((f) => (
                <div
                  key={f}
                  className={`text-center font-mono text-[9px] ${
                    markerFrets.has(f) ? 'font-bold text-amber-300/90' : 'text-stone-500'
                  }`}
                >
                  {f}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
