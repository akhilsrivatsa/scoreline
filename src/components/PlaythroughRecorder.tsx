'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Mic, Radio, Sparkles, Square } from 'lucide-react';
import {
  HandZoneConstraint,
  InstrumentProfile,
  quantizeNotesToBars,
  serializeScoreToAlphaTex,
  solveBarsForInstrument,
  transcribeMonoPcmToNotes,
} from '@/engine';

interface PlaythroughRecorderProps {
  profile: InstrumentProfile;
  bpm: number;
  timeSignature: readonly [number, number];
  handZone: readonly [number, number] | null;
  onSelectHandZone: (zone: readonly [number, number] | null) => void;
  onRecordingStateChange: (recording: boolean) => void;
  onTranscribedScore: (alphaTex: string, summary: string) => void;
}

export function PlaythroughRecorder({
  profile,
  bpm,
  timeSignature,
  handZone,
  onSelectHandZone,
  onRecordingStateChange,
  onTranscribedScore,
}: PlaythroughRecorderProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [captureRatio, setCaptureRatio] = useState<number>(1.0);
  const [metronomeOn, setMetronomeOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(false);
  const [inputLevel, setInputLevel] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const pcmChunksRef = useRef<Float32Array[]>([]);
  const clickTimerRef = useRef<number | null>(null);
  const elapsedTimerRef = useRef<number | null>(null);

  // Clean up media streams on unmount
  useEffect(() => {
    return () => {
      stopAllStreams();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopAllStreams = () => {
    if (clickTimerRef.current) window.clearInterval(clickTimerRef.current);
    if (elapsedTimerRef.current) window.clearInterval(elapsedTimerRef.current);
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    if (audioCtxRef.current) {
      void audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
  };

  const toggleCamera = async () => {
    if (cameraOn) {
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
      setCameraOn(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 360 }, facingMode: 'user' },
      });
      camStreamRef.current = stream;
      setCameraOn(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      });
      if (!handZone && profile.family === 'fretted') {
        onSelectHandZone([5, 9]);
      }
    } catch {
      setStatusMsg('Camera permission denied — audio-only biomechanical Viterbi solver active.');
    }
  };

  const playClickBeep = (ctx: AudioContext, downbeat: boolean) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = downbeat ? 1120 : 760;
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.045);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.05);
  };

  const startLiveRecording = async () => {
    try {
      setStatusMsg(null);
      // CRITICAL: Disable voice filters so sustained guitar/piano tones are never gated!
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      micStreamRef.current = stream;

      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      pcmChunksRef.current = [];

      processor.onaudioprocess = (e) => {
        const input = e.inputBuffer.getChannelData(0);
        pcmChunksRef.current.push(new Float32Array(input));
        let sum = 0;
        for (let i = 0; i < input.length; i += 4) sum += input[i]! * input[i]!;
        setInputLevel(Math.min(1, Math.sqrt(sum / (input.length / 4)) * 6));
      };

      // Route through muted gain node so ScriptProcessor runs without speaker feedback loop
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;
      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(ctx.destination);

      if (metronomeOn) {
        const effectiveBpm = bpm * captureRatio;
        const beatMs = (60 / effectiveBpm) * 1000;
        let beatIdx = 0;
        playClickBeep(ctx, true);
        clickTimerRef.current = window.setInterval(() => {
          beatIdx = (beatIdx + 1) % timeSignature[0];
          playClickBeep(ctx, beatIdx === 0);
        }, beatMs);
      }

      setElapsedSec(0);
      elapsedTimerRef.current = window.setInterval(() => {
        setElapsedSec((s) => +(s + 0.1).toFixed(1));
      }, 100);

      setIsRecording(true);
      onRecordingStateChange(true);
    } catch {
      setStatusMsg('Microphone / audio interface permission was blocked. Try "Simulate Take" to test DSP!');
    }
  };

  const stopAndTranscribe = () => {
    const sampleRate = audioCtxRef.current?.sampleRate ?? 44100;
    const chunks = pcmChunksRef.current;
    stopAllStreams();
    setIsRecording(false);
    setInputLevel(0);
    onRecordingStateChange(false);

    const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
    if (totalLen < sampleRate * 0.25) {
      setStatusMsg('Take was too short (<0.25s). Play at least a few notes!');
      return;
    }

    const merged = new Float32Array(totalLen);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.length;
    }

    runDspPipeline(merged, sampleRate, 'Live Mic/DI Playthrough');
  };

  const runDspPipeline = (pcm: Float32Array, sampleRate: number, label: string) => {
    const t0 = performance.now();
    const rawNotes = transcribeMonoPcmToNotes(pcm, sampleRate, { hopMs: 6, minNoteMs: 35 });

    if (rawNotes.length === 0) {
      setStatusMsg('No clear pitched notes detected above noise gate. Check input gain or try Simulate Take.');
      return;
    }

    const quantized = quantizeNotesToBars(rawNotes, {
      bpm,
      captureSpeedRatio: captureRatio,
      timeSignature,
    });

    const constraints: HandZoneConstraint[] = handZone
      ? [{ startBar: 0, endBar: 999, minFret: handZone[0], maxFret: handZone[1] }]
      : [];

    const solved = solveBarsForInstrument(quantized, profile, constraints);
    const tex = serializeScoreToAlphaTex(solved, profile, {
      title: `${label} (${profile.name})`,
      bpm,
      timeSignature,
    });

    const ms = Math.round(performance.now() - t0);
    const summary = `Transcribed ${rawNotes.length} notes across ${solved.length} bar${
      solved.length === 1 ? '' : 's'
    } in ${ms}ms (${captureRatio}x capture → ${bpm} BPM)`;
    setStatusMsg(summary);
    onTranscribedScore(tex, summary);
  };

  /** Synthesizes realistic guitar harmonic PCM with human micro-timing + a Bar 2 whole-step bend! */
  const handleSimulatePlaythrough = () => {
    const sr = 22050;
    const effectiveBpm = bpm * captureRatio;
    const quarterSec = 60 / effectiveBpm;
    const eighthSec = quarterSec / 2;
    const totalSec = quarterSec * 8 + 0.3;
    const pcm = new Float32Array(Math.ceil(sr * totalSec));

    const synthNote = (startSec: number, durSec: number, baseMidi: number, bendSemis = 0) => {
      const startIdx = Math.round(startSec * sr);
      const count = Math.round(durSec * sr);
      const baseHz = 440 * Math.pow(2, (baseMidi - 69) / 12);
      let phase = 0;
      for (let i = 0; i < count && startIdx + i < pcm.length; i++) {
        const p = i / count;
        const bendProgress = bendSemis > 0 && p > 0.25 ? Math.min(1, (p - 0.25) / 0.45) : 0;
        const hz = baseHz * Math.pow(2, (bendSemis * bendProgress) / 12);
        phase += (2 * Math.PI * hz) / sr;
        const env = Math.min(1, i / 90) * Math.min(1, (count - i) / 180);
        const prevSample = pcm[startIdx + i] ?? 0;
        pcm[startIdx + i] = prevSample + env * (0.62 * Math.sin(phase) + 0.24 * Math.sin(2 * phase) + 0.09 * Math.sin(3 * phase));
      }
    };

    // Bar 1: A minor pentatonic phrase (A3=57, C4=60, D4=62, E4=64, G4=67, E4=64) with slight human timing jitter
    synthNote(0.01, eighthSec * 0.9, 57);
    synthNote(eighthSec * 1 + 0.008, eighthSec * 0.9, 60);
    synthNote(eighthSec * 2 - 0.006, eighthSec * 0.9, 62);
    synthNote(eighthSec * 3 + 0.009, eighthSec * 0.9, 64);
    synthNote(quarterSec * 2, quarterSec * 0.92, 67);
    synthNote(quarterSec * 3, quarterSec * 0.92, 64);

    // Bar 2: C#4 (MIDI 61 = 6th fret G string) bent whole-step (+2 semitones), resolved to C4 (60)!
    synthNote(quarterSec * 4 + 0.01, quarterSec * 1.9, 61, 2);
    synthNote(quarterSec * 6, quarterSec * 1.8, 57);

    runDspPipeline(pcm, sr, 'Simulated Playthrough');
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3.5 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left: Record / Simulate Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {!isRecording ? (
            <button
              type="button"
              onClick={startLiveRecording}
              className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-rose-500"
            >
              <Radio className="h-3.5 w-3.5" />
              Record Playthrough (Mic / DI)
            </button>
          ) : (
            <button
              type="button"
              onClick={stopAndTranscribe}
              className="inline-flex animate-pulse items-center gap-2 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 shadow-sm"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop &amp; Transcribe ({elapsedSec.toFixed(1)}s)
            </button>
          )}

          <button
            type="button"
            onClick={handleSimulatePlaythrough}
            disabled={isRecording}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-3 py-2 text-xs font-medium text-indigo-200 transition hover:bg-indigo-500/25 disabled:opacity-40"
          >
            <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
            Simulate Guitar Take (DSP Test)
          </button>

          <button
            type="button"
            onClick={toggleCamera}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition ${
              cameraOn
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {cameraOn ? <Camera className="h-3.5 w-3.5" /> : <CameraOff className="h-3.5 w-3.5" />}
            {cameraOn ? 'Neck Cam Active' : 'Enable Neck Cam'}
          </button>
        </div>

        {/* Right: Capture Speed Ratio (Shred Mode!) + Metronome Toggle */}
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5 rounded-lg bg-slate-950 px-2.5 py-1.5 ring-1 ring-slate-800">
            <span className="text-slate-400">Capture Speed:</span>
            {[1.0, 0.75, 0.5].map((ratio) => (
              <button
                key={ratio}
                type="button"
                onClick={() => setCaptureRatio(ratio)}
                className={`rounded px-2 py-0.5 font-mono text-[11px] font-semibold transition ${
                  captureRatio === ratio
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {ratio}x ({Math.round(bpm * ratio)} BPM)
              </button>
            ))}
          </div>

          <label className="flex cursor-pointer items-center gap-1.5 text-slate-300">
            <input
              type="checkbox"
              checked={metronomeOn}
              onChange={(e) => setMetronomeOn(e.target.checked)}
              className="rounded border-slate-700 bg-slate-800 text-indigo-600"
            />
            Click Track
          </label>
        </div>
      </div>

      {/* Live Input Meter or Status Toast */}
      {isRecording ? (
        <div className="mt-3 flex items-center gap-3">
          <Mic className="h-3.5 w-3.5 text-rose-400" />
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500 transition-all duration-75"
              style={{ width: `${Math.max(4, Math.round(inputLevel * 100))}%` }}
            />
          </div>
          <span className="font-mono text-[11px] text-slate-400">
            Raw Instrument Mode (Voice Filters OFF)
          </span>
        </div>
      ) : statusMsg ? (
        <div className="mt-2.5 flex items-center justify-between rounded-lg bg-slate-950/80 px-3 py-1.5 text-xs text-emerald-300 ring-1 ring-emerald-500/20">
          <span>✓ {statusMsg}</span>
        </div>
      ) : null}

      {/* Optional Webcam Fretboard Framing Overlay */}
      {cameraOn ? (
        <div className="mt-3 flex flex-wrap items-center gap-4 rounded-lg border border-slate-800 bg-slate-950 p-2.5">
          <div className="relative h-28 w-52 overflow-hidden rounded-md border border-emerald-500/40 bg-black">
            <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
            <div className="pointer-events-none absolute inset-x-3 top-1/2 -translate-y-1/2 rounded border border-dashed border-emerald-400/80 bg-emerald-500/10 py-3 text-center text-[10px] font-semibold text-emerald-200">
              Neck Guide · Frets {handZone?.[0] ?? 5}–{handZone?.[1] ?? 9}
            </div>
          </div>
          <div className="flex-1 text-xs text-slate-300">
            <p className="font-semibold text-emerald-300">Webcam Fretboard Zone Constraint Active</p>
            <p className="mt-0.5 text-slate-400">
              Locks Viterbi solver to Frets {handZone?.[0] ?? 5}–{handZone?.[1] ?? 9} during playthrough transcription so ambiguous pitches land on the exact strings your hand is at.
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
