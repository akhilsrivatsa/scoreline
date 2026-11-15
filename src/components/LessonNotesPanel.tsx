'use client';

import React, { useState } from 'react';
import { Code2, MessageSquarePlus, Pin } from 'lucide-react';

export interface BarCoachingNote {
  id: string;
  barNumber: number;
  author: 'Teacher' | 'AI Mistake Flag';
  text: string;
  timestamp: string;
}

interface LessonNotesPanelProps {
  alphaTex: string;
  selectedBar: number;
  notes: readonly BarCoachingNote[];
  onChangeAlphaTex: (newTex: string) => void;
  onAddCoachingNote: (barNumber: number, text: string) => void;
  onSelectBar: (barNumber: number) => void;
}

export function LessonNotesPanel({
  alphaTex,
  selectedBar,
  notes,
  onChangeAlphaTex,
  onAddCoachingNote,
  onSelectBar,
}: LessonNotesPanelProps) {
  const [tab, setTab] = useState<'code' | 'lesson'>('code');
  const [draftNote, setDraftNote] = useState('');

  return (
    <aside className="flex w-full flex-col rounded-xl border border-slate-800 bg-slate-900/95 lg:w-80 print:hidden">
      <div className="flex border-b border-slate-800 p-1.5 text-xs">
        <button
          type="button"
          onClick={() => setTab('code')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 font-medium transition ${
            tab === 'code' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Code2 className="h-3.5 w-3.5 text-indigo-400" />
          AlphaTex Code
        </button>
        <button
          type="button"
          onClick={() => setTab('lesson')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 font-medium transition ${
            tab === 'lesson' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Pin className="h-3.5 w-3.5 text-amber-400" />
          Lesson Notes ({notes.length})
        </button>
      </div>

      {tab === 'code' ? (
        <div className="flex flex-1 flex-col p-3">
          <div className="mb-2 flex items-center justify-between text-[11px] text-slate-400">
            <span>Live Bidirectional Score Source</span>
            <span className="font-mono text-indigo-400">fret.string</span>
          </div>
          <textarea
            value={alphaTex}
            onChange={(e) => onChangeAlphaTex(e.target.value)}
            spellCheck={false}
            aria-label="AlphaTex Score Source"
            className="min-h-[300px] flex-1 resize-none rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-xs leading-relaxed text-emerald-300 focus:border-indigo-500 focus:outline-none"
          />
          <p className="mt-2 text-[11px] text-slate-500">
            Every Voice, Cmd+K, or Fretboard edit updates this source code cleanly and compiles straight to Guitar Pro (`.gp`).
          </p>
        </div>
      ) : (
        <div className="flex flex-1 flex-col p-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!draftNote.trim()) return;
              onAddCoachingNote(selectedBar, draftNote.trim());
              setDraftNote('');
            }}
            className="mb-3 flex gap-1.5"
          >
            <input
              type="text"
              value={draftNote}
              onChange={(e) => setDraftNote(e.target.value)}
              placeholder={`Pin teacher note to Bar ${selectedBar}...`}
              className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              Pin
            </button>
          </form>

          <div className="flex-1 space-y-2 overflow-y-auto">
            {notes.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => onSelectBar(n.barNumber)}
                className={`w-full rounded-lg border p-2.5 text-left text-xs transition ${
                  selectedBar === n.barNumber
                    ? 'border-indigo-500/50 bg-indigo-500/10'
                    : 'border-slate-800 bg-slate-950/80 hover:border-slate-700'
                }`}
              >
                <div className="mb-1 flex items-center justify-between">
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                      n.author === 'AI Mistake Flag'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-indigo-500/20 text-indigo-300'
                    }`}
                  >
                    Bar {n.barNumber} · {n.author}
                  </span>
                  <span className="text-[10px] text-slate-500">{n.timestamp}</span>
                </div>
                <p className="text-slate-300">{n.text}</p>
              </button>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
