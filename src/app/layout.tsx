import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Scoreline — Cursor for Sheet Music & Playthrough-to-Tab Studio',
  description:
    'Multi-instrument Playthrough-to-Score transcription studio with Hands-Free Voice Editing, Biomechanical Viterbi Fretboard Solving, and Guitar Pro (.gp) / PDF / MusicXML export.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-950 font-sans text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
