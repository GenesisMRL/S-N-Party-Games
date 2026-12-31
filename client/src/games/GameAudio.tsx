import { useEffect, useRef, useState } from 'react';
import { t, type Language } from '@sn-party-games/shared';

type Game = 'race' | 'tower' | 'deadshift' | 'gunrunners' | 'trivia';
const themes: Record<Game, { beat: number; notes: number[]; voice: OscillatorType }> = {
  race: { beat: .28, notes: [45, 57, 48, 57, 52, 60, 55, 60], voice: 'triangle' },
  tower: { beat: .39, notes: [43, 55, 46, 58, 48, 55, 41, 53], voice: 'triangle' },
  deadshift: { beat: .45, notes: [33, 45, 33, 40, 35, 47, 33, 39], voice: 'sine' },
  gunrunners: { beat: .24, notes: [40, 52, 43, 52, 45, 55, 38, 50], voice: 'sawtooth' },
  trivia: { beat: .34, notes: [48, 55, 60, 64, 50, 57, 62, 65], voice: 'triangle' },
};

function tone(ctx: AudioContext, at: number, note: number, duration: number, level: number, voice: OscillatorType, end = note) {
  const osc = ctx.createOscillator(), envelope = ctx.createGain();
  osc.type = voice;
  osc.frequency.setValueAtTime(440 * 2 ** ((note - 69) / 12), at);
  osc.frequency.exponentialRampToValueAtTime(440 * 2 ** ((end - 69) / 12), at + duration);
  envelope.gain.setValueAtTime(.0001, at);
  envelope.gain.exponentialRampToValueAtTime(level, at + .015);
  envelope.gain.exponentialRampToValueAtTime(.0001, at + duration);
  osc.connect(envelope).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + duration);
}

export function GameAudio({ game, cue, actionCount = 0, paused, language }: {
  game: Game; cue: string; actionCount?: number; paused: boolean; language: Language;
}) {
  const context = useRef<AudioContext | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [failed, setFailed] = useState(false);
  const lastCue = useRef(cue);
  const lastAction = useRef(actionCount);
  const actionTime = useRef(0);

  useEffect(() => () => {
    if (context.current) void context.current.close().catch((error: unknown) => console.warn('Game audio could not close:', error));
    context.current = null;
  }, []);

  useEffect(() => {
    const ctx = context.current;
    if (!ctx || !enabled || paused) return;
    const { beat, notes, voice } = themes[game];
    let next = ctx.currentTime + .06;
    let step = 0;
    const timer = window.setInterval(() => {
      if (document.hidden || ctx.state !== 'running') { next = ctx.currentTime + .06; return; }
      next = Math.max(next, ctx.currentTime + .01);
      if (next > ctx.currentTime + .11) return;
      tone(ctx, next, notes[step % notes.length], beat * .85, voice === 'sawtooth' ? .019 : .04, voice);
      if (step % 2 === 0) tone(ctx, next, notes[step % notes.length] - 12, .14, .035, 'sine');
      step++;
      next += beat;
    }, 40);
    return () => window.clearInterval(timer);
  }, [enabled, game, paused]);

  useEffect(() => {
    const changed = cue !== lastCue.current;
    lastCue.current = cue;
    const ctx = context.current;
    if (!changed || !enabled || paused || !ctx || document.hidden) return;
    const at = ctx.currentTime + .008;
    if (cue.startsWith('hit:')) tone(ctx, at, 55, .16, .08, 'triangle', 27);
    else if (cue.startsWith('shot:')) tone(ctx, at, 74, .09, .055, 'sawtooth', 42);
    else if (cue.startsWith('go:')) {
      tone(ctx, at, 81, .22, .09, 'square');
      tone(ctx, at + .11, 86, .23, .065, 'triangle');
    } else {
      tone(ctx, at, 67, .18, .07, 'triangle');
      tone(ctx, at + .11, 74, .3, .06, 'triangle');
    }
  }, [cue, enabled, paused]);

  useEffect(() => {
    const changed = actionCount !== lastAction.current;
    lastAction.current = actionCount;
    const ctx = context.current;
    if (!changed || !enabled || paused || !ctx || document.hidden || ctx.currentTime - actionTime.current < .10) return;
    actionTime.current = ctx.currentTime;
    const shot = game === 'deadshift';
    tone(ctx, ctx.currentTime + .008, shot ? 72 : 49, shot ? .08 : .16, .055, shot ? 'sawtooth' : 'triangle', 26);
  }, [actionCount, enabled, game, paused]);

  async function toggle() {
    if (enabled) {
      setEnabled(false);
      return;
    }
    try {
      const ctx = context.current ?? new AudioContext();
      context.current = ctx;
      await ctx.resume();
      setFailed(false);
      setEnabled(true);
    } catch (error) {
      console.warn('Game audio is unavailable:', error);
      setFailed(true);
    }
  }

  return <>
    <button type="button" className="btn" aria-pressed={enabled} onClick={() => void toggle()}>{t(language, 'gameAudio')}</button>
    {failed && <small className="error" role="status">{t(language, 'gameAudioUnavailable')}</small>}
  </>;
}
