'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FileDown,
  FileUp,
  KeyRound,
  Music2,
  Pause,
  Play,
  Printer,
  Redo2,
  Repeat,
  Square,
  Undo2,
} from 'lucide-react';
import {
  exportAlphaTexToMusicXml,
  INSTRUMENT_PROFILES,
  SCORE_PRESETS,
  TransportAction,
} from '@/engine';
import { ScoreCanvas, ScoreCanvasHandle } from '@/components/ScoreCanvas';
import { FretboardInspector } from '@/components/FretboardInspector';
import { PlaythroughRecorder } from '@/components/PlaythroughRecorder';
import { VoiceAndCmdKBar } from '@/components/VoiceAndCmdKBar';
import { BarCoachingNote, LessonNotesPanel } from '@/components/LessonNotesPanel';

const INITIAL_PRESET = SCORE_PRESETS[0]!;

const INITIAL_NOTES: BarCoachingNote[] = [
  {
    id: 'n1',
    barNumber: 2,
    author: 'AI Mistake Flag',
    text: 'Student attempt: bent G-string 6th fret ~40 cents flat and rushed beat 3.',
    timestamp: 'Lesson Recap',
  },
  {
    id: 'n2',
    barNumber: 2,
    author: 'Teacher',
    text: 'Support your ring finger with middle + index when bending up a whole step.',
    timestamp: 'Pinned Tip',
  },
];

export default function ScorelineStudioPage() {
  const [instrumentId, setInstrumentId] = useState<string>(INITIAL_PRESET.instrumentId);
  const [bpm, setBpm] = useState<number>(INITIAL_PRESET.bpm);
  const [alphaTex, setAlphaTex] = useState<string>(INITIAL_PRESET.alphaTex);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);

  const [selectedBar, setSelectedBar] = useState<number>(2);
  const [barCount, setBarCount] = useState<number>(3);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);
  const [looping, setLooping] = useState<boolean>(false);
  const [isRecordingInstrument, setIsRecordingInstrument] = useState<boolean>(false);
  const [handZone, setHandZone] = useState<readonly [number, number] | null>([5, 9]);
  const [coachingNotes, setCoachingNotes] = useState<BarCoachingNote[]>(INITIAL_NOTES);
  const [toast, setToast] = useState<string | null>(null);

  const [showKeyModal, setShowKeyModal] = useState<boolean>(false);
  const [geminiApiKey, setGeminiApiKey] = useState<string>('');

  const canvasRef = useRef<ScoreCanvasHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const profile = useMemo(
    () => INSTRUMENT_PROFILES[instrumentId] ?? INSTRUMENT_PROFILES['guitar-6-standard']!,
    [instrumentId]
  );

  useEffect(() => {
    const savedKey = window.localStorage.getItem('scoreline_gemini_key') ?? '';
    if (savedKey) setGeminiApiKey(savedKey);
  }, []);

  const showStatus = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 4000);
  };

  const commitAlphaTexChange = (nextTex: string, summary?: string) => {
    if (nextTex === alphaTex) return;
    setUndoStack((prev) => [...prev.slice(-29), alphaTex]);
    setRedoStack([]);
    setAlphaTex(nextTex);
    if (summary) showStatus(summary);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1]!;
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, alphaTex]);
    setAlphaTex(prev);
    showStatus('Undid last change');
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1]!;
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((s) => [...s, alphaTex]);
    setAlphaTex(next);
    showStatus('Redid change');
  };

  // Global Cmd+Z / Cmd+Shift+Z shortcuts when not typing in an input/textarea
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const handleSelectPreset = (presetId: string) => {
    const found = SCORE_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setInstrumentId(found.instrumentId);
    setBpm(found.bpm);
    setSelectedBar(1);
    commitAlphaTexChange(found.alphaTex, `Loaded preset: ${found.label}`);
  };

  const handleChangeInstrument = (newId: string) => {
    const nextProfile = INSTRUMENT_PROFILES[newId];
    if (!nextProfile) return;
    setInstrumentId(newId);

    // Update staff & tuning header in AlphaTex if switching between fretted tunings
    if (nextProfile.family === 'fretted') {
      const notes = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
      const tuningStr = nextProfile.tuningMidi
        .map((m) => `${notes[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`)
        .join(' ');
      let updated = alphaTex;
      if (/\\tuning\s+[^\n]+/.test(updated)) {
        updated = updated.replace(/\\tuning\s+[^\n]+/, `\\tuning ${tuningStr}`);
      }
      commitAlphaTexChange(updated, `Switched instrument to ${nextProfile.name}`);
    } else {
      showStatus(`Switched profile to ${nextProfile.name}`);
    }
  };

  const handleChangeBpm = (nextBpm: number) => {
    const clamped = Math.max(40, Math.min(260, nextBpm));
    setBpm(clamped);
    const updated = alphaTex.replace(/\\tempo\s+\d+/, `\\tempo ${clamped}`);
    if (updated !== alphaTex) {
      setAlphaTex(updated);
    }
  };

  const handleTransportAction = (action: TransportAction, summary: string) => {
    showStatus(summary);
    if (action.type === 'undo') {
      handleUndo();
    } else if (action.type === 'redo') {
      handleRedo();
    } else if (action.type === 'stop') {
      canvasRef.current?.stop();
    } else if (action.type === 'play') {
      if (action.speed) {
        setPlaybackSpeed(action.speed);
        canvasRef.current?.setPlaybackSpeed(action.speed);
      }
      if (action.barNumber) {
        setSelectedBar(action.barNumber);
      }
      canvasRef.current?.playPause();
    }
  };

  const handleExportMusicXml = () => {
    const xml = exportAlphaTexToMusicXml(alphaTex, profile);
    const blob = new Blob([xml], { type: 'application/vnd.recordare.musicxml+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'scoreline-score.musicxml';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showStatus('Exported MusicXML 4.0 (.musicxml)');
  };

  const handleExportGuitarPro = () => {
    const ok = canvasRef.current?.exportGuitarPro('scoreline-score.gp');
    if (ok) showStatus('Exported native Guitar Pro 7/8 (.gp) file');
  };

  const handleImportGpFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = new Uint8Array(await file.arrayBuffer());
    canvasRef.current?.loadGuitarProBuffer(buf);
    showStatus(`Imported ${file.name}`);
    e.target.value = '';
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      {/* Top Studio Header & Export Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/95 px-4 py-2.5 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-3">
          {/* Brand + Demo Switcher */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 shadow-sm">
                <Music2 className="h-4 w-4 text-white" />
              </div>
              <div>
                <span className="text-sm font-bold tracking-tight text-white">Scoreline</span>
                <span className="ml-2 rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-indigo-300">
                  STUDIO V1
                </span>
              </div>
            </div>

            <select
              aria-label="Demo Score Preset"
              onChange={(e) => handleSelectPreset(e.target.value)}
              defaultValue={INITIAL_PRESET.id}
              className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
            >
              {SCORE_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  Demo: {p.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Instrument Profile"
              value={instrumentId}
              onChange={(e) => handleChangeInstrument(e.target.value)}
              className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
            >
              {Object.values(INSTRUMENT_PROFILES).map((inst) => (
                <option key={inst.id} value={inst.id}>
                  {inst.name}
                </option>
              ))}
            </select>
          </div>

          {/* Center Transport & Tempo */}
          <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1">
            <button
              type="button"
              onClick={() => canvasRef.current?.playPause()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 fill-current" />}
              {isPlaying ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              onClick={() => canvasRef.current?.stop()}
              aria-label="Stop playback"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <Square className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setLooping((l) => !l)}
              title="Toggle Loop"
              className={`rounded-lg p-1.5 transition ${
                looping ? 'bg-indigo-500/20 text-indigo-300' : 'text-slate-400 hover:bg-slate-800'
              }`}
            >
              <Repeat className="h-3.5 w-3.5" />
            </button>

            <div className="mx-1 h-4 w-px bg-slate-800" />

            <label className="flex items-center gap-1 text-xs text-slate-400">
              <span>BPM</span>
              <input
                type="number"
                min={40}
                max={260}
                value={bpm}
                onChange={(e) => handleChangeBpm(parseInt(e.target.value, 10) || 120)}
                className="w-14 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-center font-mono text-xs text-white"
              />
            </label>

            <select
              aria-label="Playback Speed"
              value={playbackSpeed}
              onChange={(e) => setPlaybackSpeed(parseFloat(e.target.value))}
              className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono text-xs text-slate-200"
            >
              <option value={0.5}>0.5x Slow</option>
              <option value={0.75}>0.75x Practice</option>
              <option value={1}>1.0x Tempo</option>
              <option value={1.25}>1.25x Fast</option>
            </select>

            <div className="mx-1 h-4 w-px bg-slate-800" />

            <label className="flex items-center gap-1 text-xs text-slate-400">
              <span>Bar</span>
              <select
                aria-label="Target Bar"
                value={selectedBar}
                onChange={(e) => setSelectedBar(parseInt(e.target.value, 10))}
                className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono text-xs text-indigo-300"
              >
                {Array.from({ length: Math.max(barCount, selectedBar, 1) }, (_, i) => i + 1).map(
                  (b) => (
                    <option key={b} value={b}>
                      #{b}
                    </option>
                  )
                )}
              </select>
            </label>

            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              title="Undo (Cmd+Z)"
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-30"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              title="Redo (Cmd+Shift+Z)"
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-30"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Right: Import / Pro Exports / Gemini Key */}
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".gp,.gp3,.gp4,.gp5,.gpx,.xml,.musicxml"
              onChange={handleImportGpFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              <FileUp className="h-3.5 w-3.5 text-slate-400" />
              Open .gp
            </button>

            <button
              type="button"
              onClick={handleExportGuitarPro}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-500"
            >
              <Download className="h-3.5 w-3.5" />
              Export .gp
            </button>

            <button
              type="button"
              onClick={handleExportMusicXml}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              <FileDown className="h-3.5 w-3.5 text-indigo-400" />
              MusicXML
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              <Printer className="h-3.5 w-3.5 text-slate-400" />
              PDF
            </button>

            <button
              type="button"
              onClick={() => setShowKeyModal((v) => !v)}
              title="Configure optional Gemini API key for open-ended AI rewrites"
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                geminiApiKey
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              AI Key
            </button>
          </div>
        </div>
      </header>

      {/* Optional API Key Bar */}
      {showKeyModal ? (
        <div className="border-b border-slate-800 bg-slate-900 px-4 py-2.5 print:hidden">
          <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-300">
              <strong>Optional Gemini API Key (`gemini-3.8-flash`):</strong> Stored only in your local browser for open-ended musical prompts. Common voice edits (bends, position re-fretting, palm mute, slides, repeats) already work 100% offline!
            </span>
            <div className="flex items-center gap-2">
              <input
                type="password"
                value={geminiApiKey}
                onChange={(e) => {
                  setGeminiApiKey(e.target.value);
                  window.localStorage.setItem('scoreline_gemini_key', e.target.value);
                }}
                placeholder="AIza..."
                className="w-64 rounded border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono text-xs text-white"
              />
              <button
                type="button"
                onClick={() => setShowKeyModal(false)}
                className="rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Main Studio Workspace */}
      <main className="mx-auto flex w-full max-w-[1520px] flex-1 flex-col gap-3 p-4">
        {/* Stage 1: Playthrough Capture + Slow-Down Shred + Webcam Neck Guide */}
        <PlaythroughRecorder
          profile={profile}
          bpm={bpm}
          timeSignature={[4, 4]}
          handZone={handZone}
          onSelectHandZone={setHandZone}
          onRecordingStateChange={setIsRecordingInstrument}
          onTranscribedScore={(newTex, summary) => {
            setSelectedBar(2);
            commitAlphaTexChange(newTex, summary);
          }}
        />

        {/* Stage 2: Hands-Free Voice Copilot + Cmd+K Diff Bar */}
        <VoiceAndCmdKBar
          alphaTex={alphaTex}
          selectedBar={selectedBar}
          instrumentId={instrumentId}
          isRecordingInstrument={isRecordingInstrument}
          geminiApiKey={geminiApiKey}
          onApplyEdit={(nextTex, summary) => commitAlphaTexChange(nextTex, summary)}
          onRevertEdit={(prevTex) => {
            setAlphaTex(prevTex);
            showStatus('Reverted edit');
          }}
          onTransportAction={handleTransportAction}
        />

        {/* Stage 3: Score Canvas + Split AlphaTex / Lesson Notes Drawer */}
        <div className="flex flex-1 flex-col gap-3 lg:flex-row">
          <ScoreCanvas
            ref={canvasRef}
            alphaTex={alphaTex}
            selectedBar={selectedBar}
            playbackSpeed={playbackSpeed}
            looping={looping}
            onSelectBar={setSelectedBar}
            onPlayStateChange={setIsPlaying}
            onBarCountChange={setBarCount}
            onImportedAlphaTex={(tex, _title, importedBpm) => {
              setBpm(importedBpm);
              commitAlphaTexChange(tex);
            }}
          />

          <LessonNotesPanel
            alphaTex={alphaTex}
            selectedBar={selectedBar}
            notes={coachingNotes}
            onChangeAlphaTex={(tex) => commitAlphaTexChange(tex)}
            onSelectBar={setSelectedBar}
            onAddCoachingNote={(barNumber, text) => {
              setCoachingNotes((prev) => [
                {
                  id: `note-${Date.now()}`,
                  barNumber,
                  author: 'Teacher',
                  text,
                  timestamp: 'Just now',
                },
                ...prev,
              ]);
              showStatus(`Pinned coaching note to Bar ${barNumber}`);
            }}
          />
        </div>

        {/* Stage 4: Interactive Fretboard Position Solver */}
        <FretboardInspector
          alphaTex={alphaTex}
          selectedBar={selectedBar}
          profile={profile}
          handZone={handZone}
          onChangeHandZone={setHandZone}
          onApplyBarEdit={(nextTex, summary) => commitAlphaTexChange(nextTex, summary)}
        />
      </main>

      {/* Floating Status Toast */}
      {toast ? (
        <div className="fixed bottom-4 right-4 z-40 rounded-lg border border-indigo-500/40 bg-slate-900/95 px-3.5 py-2 text-xs font-medium text-indigo-200 shadow-xl backdrop-blur print:hidden">
          {toast}
        </div>
      ) : null}
    </div>
  );
}
