import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import {
  applyLocalVoiceCommand,
  extractBarSlice,
  INSTRUMENT_PROFILES,
  replaceBarSlice,
} from '@/engine';

interface EditRequestBody {
  alphaTex: string;
  command: string;
  startBar: number;
  endBar: number;
  instrumentId: string;
}

const SYSTEM_INSTRUCTION = `You are Scoreline's musical notation & Guitar Pro AlphaTex compiler.
Given a score header, selected AlphaTex bar(s), and a spoken or typed musician command, return JSON matching the schema.

AlphaTex Rules:
- Fretted notes: fret.string (e.g., 8.3 = 8th fret on string 3; string 1 = highest pitch string).
- Non-fretted notes: Scientific pitch (e.g., C4, F#5, Eb4).
- Durations: :1 (whole), :2 (half), :4 (quarter), :8 (eighth), :16 (sixteenth). Rests: r.
- Chords: (0.6 2.5 2.4) or (C4 E4 G4).
- Effects in braces after note/chord:
  - Bend (quarter-tones, 2 = half-step, 4 = whole-step): 8.3{b (0 4)}
  - Palm mute: {pm}, Hammer-on/pull-off: {h}, Slide: {sl}, Vibrato: {v}, Dotted: {d}
- Separate multiple bars with " | ". Never include the document header or "." in updatedBarsTex.`;

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as EditRequestBody;
    const { alphaTex, command, startBar = 1, endBar = 1, instrumentId } = body;
    const profile =
      INSTRUMENT_PROFILES[instrumentId] ?? INSTRUMENT_PROFILES['guitar-6-standard']!;

    // 1. Fast deterministic local grammar (<1ms, works without API key)
    const localResult = applyLocalVoiceCommand(
      alphaTex,
      command,
      startBar,
      endBar,
      profile
    );
    if (localResult.handled) {
      return NextResponse.json(localResult);
    }

    // 2. Open-ended musical transformations via Gemini Interactions API (gemini-3.8-flash)
    const headerKey = req.headers.get('x-gemini-api-key')?.trim();
    const apiKey = headerKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        {
          handled: false,
          reason:
            'Add a GEMINI_API_KEY in Studio Settings (or .env.local) for open-ended AI rewrites. Built-in voice commands (bends, position shifts, palm mute, legato, vibrato, slides, transposing, repeats, play/stop/undo) work offline automatically!',
        },
        { status: 200 }
      );
    }

    const slice = extractBarSlice(alphaTex, startBar, endBar);
    const ai = new GoogleGenAI({ apiKey });

    const prompt = [
      `Instrument: ${profile.name} (${profile.family})`,
      `Score Header:\n${slice.header}`,
      `Selected Bars (${slice.startBarNumber} to ${slice.endBarNumber}):\n${slice.selectedBars.join(' |\n')}`,
      `Musician Command: "${command}"`,
    ].join('\n\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-3.8-flash',
      system_instruction: SYSTEM_INSTRUCTION,
      input: prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['edit_bars', 'transport'] },
            updatedBarsTex: { type: 'string' },
            transportType: { type: 'string', enum: ['play', 'stop', 'undo', 'redo', 'record'] },
            explanation: { type: 'string' },
          },
          required: ['action', 'explanation'],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text ?? '{}') as {
      action?: 'edit_bars' | 'transport';
      updatedBarsTex?: string;
      transportType?: 'play' | 'stop' | 'undo' | 'redo' | 'record';
      explanation?: string;
    };

    if (parsed.action === 'transport' && parsed.transportType) {
      return NextResponse.json({
        handled: true,
        kind: 'transport',
        transport: { type: parsed.transportType },
        explanation: parsed.explanation ?? `Executed ${parsed.transportType}.`,
        source: 'gemini',
      });
    }

    if (parsed.updatedBarsTex && parsed.updatedBarsTex.trim().length > 0) {
      const cleanedBars = parsed.updatedBarsTex.trim();
      const updatedAlphaTex = replaceBarSlice(
        alphaTex,
        slice.startBarNumber,
        slice.endBarNumber,
        cleanedBars
      );
      return NextResponse.json({
        handled: true,
        kind: 'edit_bars',
        updatedAlphaTex,
        updatedBarsTex: cleanedBars,
        startBarNumber: slice.startBarNumber,
        endBarNumber: slice.endBarNumber,
        explanation: parsed.explanation ?? 'Updated selected bars with Gemini.',
        source: 'gemini',
      });
    }

    return NextResponse.json({
      handled: false,
      reason: 'Model did not return updated AlphaTex bars.',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ handled: false, reason: message }, { status: 500 });
  }
}
