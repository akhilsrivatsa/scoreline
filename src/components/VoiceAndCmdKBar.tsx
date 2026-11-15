'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, Command, Loader2, Mic, MicOff, RotateCcw, Send } from 'lucide-react';
import { extractBarSlice, TransportAction, VoiceCommandResult } from '@/engine';

interface DiffState {
  barRangeLabel: string;
  beforeTex: string;
  afterTex: string;
  previousFullTex: string;
  explanation: string;
  source: 'local-grammar' | 'gemini';
}

interface VoiceAndCmdKBarProps {
  alphaTex: string;
  selectedBar: number;
  instrumentId: string;
  isRecordingInstrument: boolean;
  geminiApiKey: string;
  onApplyEdit: (nextAlphaTex: string, summary: string) => void;
  onRevertEdit: (prevAlphaTex: string) => void;
  onTransportAction: (action: TransportAction, summary: string) => void;
}

const EXAMPLE_COMMANDS = [
  'In bar 2 move the bend from 6th fret to 8th fret going to 10th',
  'Move bar 1 to 7th position',
  'Add palm mute to bar 1',
  'Make bar 1 hammer-ons',
  'Repeat bar 1',
  'Play at half speed',
];

export function VoiceAndCmdKBar({
  alphaTex,
  selectedBar,
  instrumentId,
  isRecordingInstrument,
  geminiApiKey,
  onApplyEdit,
  onRevertEdit,
  onTransportAction,
}: VoiceAndCmdKBarProps) {
  const [prompt, setPrompt] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [voiceActive, setVoiceActive] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastDiff, setLastDiff] = useState<DiffState | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);
  const latestStateRef = useRef({ alphaTex, selectedBar, instrumentId, geminiApiKey });
  latestStateRef.current = { alphaTex, selectedBar, instrumentId, geminiApiKey };

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Automatic Mic Mode Guard: pause SpeechRecognition whenever guitar recording starts!
  useEffect(() => {
    if (isRecordingInstrument && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore already stopped
      }
    }
  }, [isRecordingInstrument]);

  const executeCommand = async (rawCommand: string) => {
    const trimmed = rawCommand.trim();
    if (!trimmed) return;

    setIsLoading(true);
    setErrorMsg(null);
    const {
      alphaTex: currentDoc,
      selectedBar: bar,
      instrumentId: instId,
      geminiApiKey: apiKey,
    } = latestStateRef.current;

    try {
      const res = await fetch('/api/ai/edit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { 'x-gemini-api-key': apiKey } : {}),
        },
        body: JSON.stringify({
          alphaTex: currentDoc,
          command: trimmed,
          startBar: bar,
          endBar: bar,
          instrumentId: instId,
        }),
      });

      const data = (await res.json()) as VoiceCommandResult;

      if (!data.handled) {
        setErrorMsg(data.reason);
        return;
      }

      if (data.kind === 'transport') {
        onTransportAction(data.transport, data.explanation);
        setPrompt('');
        return;
      }

      const beforeSlice = extractBarSlice(currentDoc, data.startBarNumber, data.endBarNumber);
      setLastDiff({
        barRangeLabel:
          data.startBarNumber === data.endBarNumber
            ? `Bar ${data.startBarNumber}`
            : `Bars ${data.startBarNumber}–${data.endBarNumber}`,
        beforeTex: beforeSlice.selectedBars.join(' | '),
        afterTex: data.updatedBarsTex.replace(/\n/g, ' '),
        previousFullTex: currentDoc,
        explanation: data.explanation,
        source: data.source,
      });

      onApplyEdit(data.updatedAlphaTex, data.explanation);
      setPrompt('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to run musical command');
    } finally {
      setIsLoading(false);
    }
  };

  const toggleHandsFreeVoice = () => {
    if (voiceActive) {
      setVoiceActive(false);
      setLiveTranscript('');
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      return;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setErrorMsg('Web Speech API is supported in Chrome / Edge / Safari. Use the Cmd+K bar in other browsers.');
      return;
    }

    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (event: any) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript: string = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          setLiveTranscript('');
          void executeCommand(transcript);
        } else {
          interim += transcript;
        }
      }
      if (interim) setLiveTranscript(interim);
    };

    rec.onerror = () => {
      setVoiceActive(false);
    };

    rec.onend = () => {
      setLiveTranscript('');
    };

    recognitionRef.current = rec;
    rec.start();
    setVoiceActive(true);
    setErrorMsg(null);
  };

  return (
    <div className="rounded-xl border border-indigo-500/30 bg-slate-900/95 p-3.5 shadow-lg print:hidden">
      <div className="flex flex-col gap-2.5 md:flex-row md:items-center">
        {/* Hands-Free Voice Toggle */}
        <button
          type="button"
          disabled={isRecordingInstrument}
          onClick={toggleHandsFreeVoice}
          className={`inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition disabled:opacity-40 ${
            voiceActive
              ? 'animate-pulse bg-emerald-500 text-slate-950 shadow-sm'
              : 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
          }`}
        >
          {voiceActive ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4 text-slate-400" />}
          {isRecordingInstrument
            ? 'Voice Paused (Recording Instrument)'
            : voiceActive
              ? 'Hands-Free Listening...'
              : 'Hands-Free Voice Edit'}
        </button>

        {/* Cmd+K Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void executeCommand(prompt);
          }}
          className="relative flex flex-1 items-center"
        >
          <span className="pointer-events-none absolute left-3 inline-flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
            <Command className="h-2.5 w-2.5" />K
          </span>
          <input
            ref={inputRef}
            type="text"
            value={liveTranscript || prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={`Speak or type edit for Bar ${selectedBar} — e.g. "Move the bend from 6th fret to 8th fret going to 10th"`}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-14 pr-20 text-xs text-slate-100 placeholder-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
          <button
            type="submit"
            disabled={isLoading || !(liveTranscript || prompt).trim()}
            className="absolute right-1.5 inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-indigo-500 disabled:opacity-40"
          >
            {isLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3 w-3" />}
            Apply
          </button>
        </form>
      </div>

      {/* Quick Test Command Chips */}
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-medium text-slate-500">Try 1-click voice edits:</span>
        {EXAMPLE_COMMANDS.map((cmd) => (
          <button
            key={cmd}
            type="button"
            onClick={() => void executeCommand(cmd)}
            className="rounded-full border border-slate-800 bg-slate-950/90 px-2.5 py-0.5 text-[11px] text-slate-300 transition hover:border-indigo-500/50 hover:text-indigo-300"
          >
            &ldquo;{cmd}&rdquo;
          </button>
        ))}
      </div>

      {errorMsg ? (
        <div className="mt-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">
          {errorMsg}
        </div>
      ) : null}

      {/* Cursor-Style Before / After Bar Diff Preview */}
      {lastDiff ? (
        <div className="mt-3 rounded-lg border border-emerald-500/30 bg-slate-950 p-3 text-xs">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                DIFF · {lastDiff.barRangeLabel}
              </span>
              <span className="text-slate-200">{lastDiff.explanation}</span>
              <span className="font-mono text-[10px] text-slate-500">
                ({lastDiff.source === 'local-grammar' ? '<1ms local AST' : 'gemini-3.8-flash'})
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setLastDiff(null)}
                className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-500"
              >
                <Check className="h-3 w-3" /> Keep
              </button>
              <button
                type="button"
                onClick={() => {
                  onRevertEdit(lastDiff.previousFullTex);
                  setLastDiff(null);
                }}
                className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-700"
              >
                <RotateCcw className="h-3 w-3" /> Revert
              </button>
            </div>
          </div>

          <div className="grid gap-1 font-mono text-[11px]">
            <div className="rounded bg-rose-950/50 px-2.5 py-1 text-rose-300">
              - {lastDiff.beforeTex}
            </div>
            <div className="rounded bg-emerald-950/50 px-2.5 py-1 text-emerald-300">
              + {lastDiff.afterTex}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
