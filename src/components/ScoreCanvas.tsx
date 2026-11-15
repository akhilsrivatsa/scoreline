'use client';

import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';

export interface ScoreCanvasHandle {
  playPause: () => void;
  stop: () => void;
  setPlaybackSpeed: (speed: number) => void;
  exportGuitarPro: (filename?: string) => boolean;
  loadGuitarProBuffer: (buffer: Uint8Array) => void;
}

interface ScoreCanvasProps {
  alphaTex: string;
  selectedBar: number;
  playbackSpeed: number;
  looping: boolean;
  onSelectBar: (barNumber: number) => void;
  onPlayStateChange: (isPlaying: boolean) => void;
  onBarCountChange: (count: number) => void;
  onImportedAlphaTex?: (tex: string, title: string, bpm: number) => void;
}

export const ScoreCanvas = React.forwardRef<ScoreCanvasHandle, ScoreCanvasProps>(
  function ScoreCanvas(
    {
      alphaTex,
      selectedBar,
      playbackSpeed,
      looping,
      onSelectBar,
      onPlayStateChange,
      onBarCountChange,
      onImportedAlphaTex,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const viewportRef = useRef<HTMLDivElement | null>(null);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const apiRef = useRef<any>(null);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const alphaTabModuleRef = useRef<any>(null);
    const lastTexRef = useRef<string>('');
    const [isReady, setIsReady] = useState(false);
    const [renderError, setRenderError] = useState<string | null>(null);

    useImperativeHandle(ref, () => ({
      playPause: () => {
        if (apiRef.current) {
          apiRef.current.playPause();
        }
      },
      stop: () => {
        if (apiRef.current) {
          apiRef.current.stop();
        }
      },
      setPlaybackSpeed: (speed: number) => {
        if (apiRef.current) {
          apiRef.current.playbackSpeed = speed;
        }
      },
      exportGuitarPro: (filename = 'scoreline-export.gp') => {
        const api = apiRef.current;
        const alphaTab = alphaTabModuleRef.current;
        if (!api?.score || !alphaTab) return false;

        const exporter = new alphaTab.exporter.Gp7Exporter();
        const bytes: Uint8Array = exporter.export(api.score, api.settings);
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        const blob = new Blob([copy], { type: 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename.endsWith('.gp') ? filename : `${filename}.gp`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        return true;
      },
      loadGuitarProBuffer: (buffer: Uint8Array) => {
        const api = apiRef.current;
        const alphaTab = alphaTabModuleRef.current;
        if (!api || !alphaTab) return;

        const onLoaded = (score: { title?: string; tempo?: number }) => {
          try {
            const texExporter = new alphaTab.exporter.AlphaTexExporter();
            const exportedTex: string = texExporter.exportToString(score, api.settings);
            if (exportedTex && onImportedAlphaTex) {
              lastTexRef.current = exportedTex;
              onImportedAlphaTex(exportedTex, score.title || 'Imported Score', score.tempo || 120);
            }
          } catch {
            // Keep binary score rendered even if AlphaTex round-trip skips exotic GP tags
          }
          api.scoreLoaded.off(onLoaded);
        };
        api.scoreLoaded.on(onLoaded);
        api.load(buffer);
      },
    }));

    useEffect(() => {
      let disposed = false;

      async function bootAlphaTab() {
        if (!containerRef.current) return;
        const alphaTab = await import('@coderline/alphatab');
        if (disposed || !containerRef.current) return;
        alphaTabModuleRef.current = alphaTab;

        const settings = new alphaTab.Settings();
        settings.core.fontDirectory = '/alphatab/font/';
        settings.core.scriptFile = '/alphatab/alphaTab.min.js';
        settings.core.useWorkers = false;
        settings.display.layoutMode = alphaTab.LayoutMode.Page;
        settings.display.scale = 0.98;
        settings.player.enablePlayer = true;
        settings.player.enableCursor = true;
        settings.player.enableUserInteraction = true;
        settings.player.soundFont = '/alphatab/soundfont/sonivox.sf2';
        if (viewportRef.current) {
          settings.player.scrollElement = viewportRef.current;
        }

        const api = new alphaTab.AlphaTabApi(containerRef.current, settings);
        apiRef.current = api;

        api.renderFinished.on(() => {
          if (!disposed) {
            setIsReady(true);
            setRenderError(null);
          }
        });

        api.scoreLoaded.on((score: { masterBars?: unknown[] }) => {
          if (!disposed && score?.masterBars) {
            onBarCountChange(score.masterBars.length);
          }
        });

        api.playerStateChanged.on((args: { state: number }) => {
          if (!disposed) {
            onPlayStateChange(args.state === 1);
          }
        });

        api.beatMouseDown.on((beat: { voice?: { bar?: { index?: number } } }) => {
          const idx = beat?.voice?.bar?.index;
          if (typeof idx === 'number') {
            onSelectBar(idx + 1);
          }
        });

        api.error.on((err: Error) => {
          if (!disposed) {
            setRenderError(err?.message ?? 'AlphaTex syntax error');
          }
        });

        lastTexRef.current = alphaTex;
        api.tex(alphaTex);
      }

      void bootAlphaTab();

      return () => {
        disposed = true;
        if (apiRef.current) {
          apiRef.current.destroy();
          apiRef.current = null;
        }
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Update score whenever canonical AlphaTex changes
    useEffect(() => {
      const api = apiRef.current;
      if (api && alphaTex !== lastTexRef.current) {
        lastTexRef.current = alphaTex;
        setRenderError(null);
        api.tex(alphaTex);
      }
    }, [alphaTex]);

    useEffect(() => {
      if (apiRef.current) {
        apiRef.current.playbackSpeed = playbackSpeed;
      }
    }, [playbackSpeed]);

    useEffect(() => {
      if (apiRef.current) {
        apiRef.current.isLooping = looping;
      }
    }, [looping]);

    return (
      <div
        ref={viewportRef}
        className="relative flex-1 overflow-y-auto rounded-xl border border-slate-800 bg-white shadow-2xl print:border-none print:shadow-none"
      >
        {/* Top bar indicator strip */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-slate-50/95 px-4 py-2 text-xs text-slate-600 backdrop-blur print:hidden">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-600/20">
              Active Target: Bar {selectedBar}
            </span>
            <span className="text-slate-500">
              Click any measure on the sheet to target Voice or Cmd+K edits
            </span>
          </div>
          {!isReady ? (
            <span className="animate-pulse font-medium text-indigo-600">
              Loading engraving &amp; SoundFont synth...
            </span>
          ) : (
            <span className="font-mono text-[11px] text-emerald-700">
              ● Bravura Engraving + Synth Ready ({playbackSpeed}x)
            </span>
          )}
        </div>

        {renderError ? (
          <div className="mx-4 mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 print:hidden">
            <strong>AlphaTex Compiler Check:</strong> {renderError}
          </div>
        ) : null}

        <div
          ref={containerRef}
          id="scoreline-alphatab"
          className="min-h-[420px] p-4 text-slate-900"
        />
      </div>
    );
  }
);
