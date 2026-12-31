import { useEffect, useRef, useState } from 'react';
import { t, type Language } from '@sn-party-games/shared';
import { ambience, burst, mallet, pad, tone, type AmbienceKind } from './audio/synth';
import { parseDoodleCue, parseParanormalCue } from './audio/cues';

export { doodleAudioCue, paranormalAudioCue } from './audio/cues';

export type GameAudioGame = 'race' | 'tower' | 'deadshift' | 'gunrunners' | 'trivia' | 'paranormal' | 'doodle' | 'lobby';

type Mood =
  | 'race' | 'tower' | 'deadshift' | 'gunrunners' | 'trivia' | 'lobby'
  | 'paranormal-dusk' | 'paranormal-night' | 'paranormal-day' | 'paranormal-end'
  | 'doodle-play' | 'doodle-suspense' | 'doodle-end';

interface Theme {
  beat: number;
  /** MIDI notes; 0 is a rest. */
  notes: number[];
  voice: OscillatorType | 'mallet';
  level: number;
  bass?: boolean;
  /** Pad chord per 8 steps. */
  chords?: number[][];
}

const themes: Record<Mood, Theme | null> = {
  race: { beat: .28, notes: [45, 57, 48, 57, 52, 60, 55, 60], voice: 'triangle', level: .04, bass: true },
  tower: { beat: .39, notes: [43, 55, 46, 58, 48, 55, 41, 53], voice: 'triangle', level: .04, bass: true },
  deadshift: { beat: .45, notes: [33, 45, 33, 40, 35, 47, 33, 39], voice: 'sine', level: .04, bass: true },
  gunrunners: { beat: .24, notes: [40, 52, 43, 52, 45, 55, 38, 50], voice: 'sawtooth', level: .019, bass: true },
  trivia: { beat: .34, notes: [48, 55, 60, 64, 50, 57, 62, 65], voice: 'triangle', level: .04, bass: true },
  lobby: {
    beat: .42, notes: [67, 0, 72, 74, 0, 76, 74, 0, 72, 0, 69, 67, 0, 64, 67, 0], voice: 'mallet', level: .022,
    chords: [[55, 60, 64], [53, 57, 60], [57, 60, 64], [55, 59, 62]],
  },
  'paranormal-dusk': { beat: .7, notes: [57, 0, 60, 0, 64, 0, 63, 0], voice: 'sine', level: .02 },
  'paranormal-night': { beat: .62, notes: [57, 0, 60, 0, 0, 56, 0, 0, 57, 0, 63, 0, 62, 0, 0, 0], voice: 'sine', level: .022 },
  'paranormal-day': {
    beat: .38, notes: [60, 64, 67, 72, 69, 67, 64, 62, 65, 69, 72, 69, 67, 64, 62, 67], voice: 'mallet', level: .032, bass: true,
    chords: [[48, 55, 64], [53, 57, 65]],
  },
  'paranormal-end': null,
  'doodle-play': { beat: .2, notes: [72, 0, 76, 79, 77, 0, 74, 0, 71, 0, 74, 77, 76, 0, 72, 0], voice: 'mallet', level: .036, bass: true },
  'doodle-suspense': { beat: .32, notes: [69, 0, 72, 0, 68, 0, 71, 0], voice: 'triangle', level: .026, bass: true },
  'doodle-end': null,
};

function moodFor(game: GameAudioGame, cue: string): Mood {
  if (game === 'paranormal') {
    const { light, stage } = parseParanormalCue(cue);
    return stage === 'finished' ? 'paranormal-end' : light === 'night' ? 'paranormal-night' : light === 'dusk' ? 'paranormal-dusk' : 'paranormal-day';
  }
  if (game === 'doodle') {
    const { stage } = parseDoodleCue(cue);
    return stage === 'finished' ? 'doodle-end' : stage.startsWith('p2-') && stage !== 'p2-draw' ? 'doodle-suspense' : 'doodle-play';
  }
  return game;
}

function ambienceFor(mood: Mood): AmbienceKind | null {
  if (mood === 'lobby') return 'island';
  if (mood === 'paranormal-night') return 'night';
  if (mood === 'paranormal-dusk') return 'dusk';
  if (mood === 'paranormal-day' || mood === 'paranormal-end') return 'day';
  return null;
}

function arpeggio(ctx: AudioContext, out: AudioNode, at: number, notes: number[], gap: number, level: number, voice: OscillatorType | 'mallet' = 'triangle') {
  notes.forEach((note, index) => {
    if (voice === 'mallet') mallet(ctx, out, at + index * gap, note, level);
    else tone(ctx, out, at + index * gap, note, gap * 2.2, level, voice);
  });
}

function bell(ctx: AudioContext, out: AudioNode, at: number, note: number, level: number) {
  tone(ctx, out, at, note, 2.2, level, 'sine', note, .005);
  tone(ctx, out, at, note + 12, 1.4, level * .4, 'sine', note + 12, .005);
  tone(ctx, out, at, note + 19, .9, level * .25, 'sine', note + 19, .005);
}

function paranormalSfx(ctx: AudioContext, out: AudioNode, at: number, previous: string, cue: string) {
  const before = parseParanormalCue(previous), now = parseParanormalCue(cue);
  if (now.stage === 'finished' && before.stage !== 'finished') {
    if (now.winner === 'werewolves') {
      arpeggio(ctx, out, at, [57, 60, 63, 66], .16, .05);
      tone(ctx, out, at + .7, 57, 1.6, .045, 'triangle', 69, .4);
      tone(ctx, out, at + .7, 33, 1.8, .07, 'sine', 28);
    } else {
      const root = now.winner === 'lovers' ? 65 : 60;
      arpeggio(ctx, out, at, [root, root + 4, root + 7, root + 12], .12, .06, 'mallet');
      pad(ctx, out, at + .5, [root - 12, root + 4, root + 7, root + 12], 2.4, .05);
    }
    return;
  }
  let delay = 0;
  if (now.light !== before.light && now.light === 'night') {
    arpeggio(ctx, out, at, [64, 60, 57, 52], .18, .045);
    tone(ctx, out, at, 40, 1.2, .07, 'sine', 28);
    delay = .9;
  } else if (now.light !== before.light && now.light === 'morning') {
    arpeggio(ctx, out, at, [60, 64, 67, 72], .12, .05, 'mallet');
    delay = .8;
  }
  if (now.loss && now.loss !== before.loss) {
    bell(ctx, out, at + delay, 45, .08);
    bell(ctx, out, at + delay + 1.1, 44, .07);
    return;
  }
  if (delay) return;
  if (now.stage === 'vote' && (before.stage !== 'vote' || now.voteRound !== before.voteRound)) {
    for (const offset of [0, .28]) {
      burst(ctx, out, at + offset, .25, .1, 140, 'lowpass');
      tone(ctx, out, at + offset, 40, .22, .07, 'sine', 30);
    }
  } else if (now.stage !== before.stage) {
    tone(ctx, out, at, 69, .35, .025, 'sine');
  }
}

function doodleSfx(ctx: AudioContext, out: AudioNode, at: number, previous: string, cue: string) {
  const before = parseDoodleCue(previous), now = parseDoodleCue(cue);
  if (now.correct > before.correct && now.stage === before.stage && now.round === before.round) {
    arpeggio(ctx, out, at, [76, 79, 84], .07, .07, 'mallet');
    tone(ctx, out, at + .21, 96, .3, .02, 'sine');
  }
  if (now.stage === before.stage) return;
  if (now.stage === 'finished') {
    if (now.winner === 'impostors') {
      arpeggio(ctx, out, at, [67, 63, 60], .16, .05);
      tone(ctx, out, at + .5, 55, .9, .05, 'triangle', 50);
    } else {
      arpeggio(ctx, out, at, [72, 76, 79, 84], .1, .06, 'mallet');
      pad(ctx, out, at + .4, [60, 64, 67, 72], 2, .05);
      burst(ctx, out, at + .4, .5, .03, 6000, 'highpass');
    }
  } else if (now.stage === 'p1-reveal' || now.stage === 'p2-eject') {
    for (let i = 0; i < 9; i++) burst(ctx, out, at + i * .045, .05, .025 + i * .006, 300, 'lowpass');
    const reveal = at + .45;
    if (now.stage === 'p2-eject' && now.ejected) {
      if (now.ejected.endsWith(':1')) arpeggio(ctx, out, reveal, [72, 76, 79, 84], .09, .06, 'mallet');
      else for (const [index, note] of [67, 66, 65].entries()) tone(ctx, out, reveal + index * .22, note, .3, .045, 'triangle', note - (index === 2 ? 3 : 0));
    } else {
      arpeggio(ctx, out, reveal, [72, 76, 79], .05, .06, 'mallet');
    }
  } else if (now.stage === 'p1-draw' || now.stage === 'p2-draw') {
    tone(ctx, out, at, 72, .1, .05, 'sine', 84);
    tone(ctx, out, at + .1, 84, .14, .035, 'sine');
  } else if (now.stage === 'p2-vote') {
    arpeggio(ctx, out, at, [69, 72], .1, .05);
  }
}

function defaultSfx(ctx: AudioContext, out: AudioNode, at: number, cue: string) {
  if (cue.startsWith('hit:')) tone(ctx, out, at, 55, .16, .08, 'triangle', 27);
  else if (cue.startsWith('shot:')) tone(ctx, out, at, 74, .09, .055, 'sawtooth', 42);
  else if (cue.startsWith('go:')) {
    tone(ctx, out, at, 81, .22, .09, 'square');
    tone(ctx, out, at + .11, 86, .23, .065, 'triangle');
  } else {
    tone(ctx, out, at, 67, .18, .07, 'triangle');
    tone(ctx, out, at + .11, 74, .3, .06, 'triangle');
  }
}

// One context for the whole page, so audio keeps playing when TvScreen remounts GameAudio for a new game.
let sharedContext: AudioContext | null = null;
const PREF_KEY = 'sn-party-games:audio';

function readPref(): 'on' | 'off' | null {
  try {
    const value = localStorage.getItem(PREF_KEY);
    return value === 'on' || value === 'off' ? value : null;
  } catch { return null; }
}

function writePref(value: 'on' | 'off') {
  try { localStorage.setItem(PREF_KEY, value); } catch { /* storage unavailable */ }
}

async function startContext() {
  const ctx = sharedContext ?? new AudioContext();
  sharedContext = ctx;
  await ctx.resume();
  return ctx;
}

/** Audio is wanted if the user turned it on before, or by default in the lobby unless they muted it. */
const wantsAudio = (game: GameAudioGame) => {
  const pref = readPref();
  return pref === 'on' || (pref === null && game === 'lobby');
};

export function GameAudio({ game, cue, actionCount = 0, endsInMs = null, paused, language }: {
  game: GameAudioGame;
  cue: string;
  actionCount?: number;
  /** Stage timer from the server; ticks during the last five seconds. */
  endsInMs?: number | null;
  paused: boolean;
  language: Language;
}) {
  const [enabled, setEnabled] = useState(() => wantsAudio(game) && sharedContext?.state === 'running');
  const [failed, setFailed] = useState(false);
  const output = useRef<GainNode | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  const lastCue = useRef(cue);
  const lastAction = useRef(actionCount);
  const actionTime = useRef(0);
  const mood = moodFor(game, cue);
  const bed = ambienceFor(mood);

  function out(ctx: AudioContext) {
    if (!output.current || output.current.context !== ctx) {
      output.current = ctx.createGain();
      output.current.gain.value = document.hidden ? 0 : 1;
      output.current.connect(ctx.destination);
    }
    return output.current;
  }

  useEffect(() => () => {
    const node = output.current;
    output.current = null;
    if (!node) return;
    node.gain.setTargetAtTime(0, node.context.currentTime, .05);
    window.setTimeout(() => node.disconnect(), 300);
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      const node = output.current;
      if (node) node.gain.setTargetAtTime(document.hidden ? 0 : 1, node.context.currentTime, .1);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // Browsers only allow audio after a user gesture, so wait for the first one before starting.
  useEffect(() => {
    if (enabled || !wantsAudio(game)) return;
    const events = ['pointerdown', 'keydown', 'touchend'] as const;
    const onGesture = (event: Event) => {
      if (event.target instanceof Node && button.current?.contains(event.target)) return;
      remove();
      startContext().then(() => {
        if (!wantsAudio(game)) return;
        writePref('on');
        setFailed(false);
        setEnabled(true);
      }).catch((error: unknown) => console.warn('Game audio is unavailable:', error));
    };
    const remove = () => events.forEach((name) => window.removeEventListener(name, onGesture));
    events.forEach((name) => window.addEventListener(name, onGesture));
    return remove;
  }, [enabled, game]);

  useEffect(() => {
    const ctx = sharedContext;
    const theme = themes[mood];
    if (!ctx || !enabled || paused || !theme) return;
    const target = out(ctx);
    const { beat, notes, voice, level, bass, chords } = theme;
    let next = ctx.currentTime + .06;
    let step = 0;
    const timer = window.setInterval(() => {
      if (document.hidden || ctx.state !== 'running') { next = ctx.currentTime + .06; return; }
      next = Math.max(next, ctx.currentTime + .01);
      if (next > ctx.currentTime + .11) return;
      const note = notes[step % notes.length];
      if (note) {
        if (voice === 'mallet') mallet(ctx, target, next, note, level);
        else tone(ctx, target, next, note, beat * .85, level, voice);
        if (bass && step % 2 === 0) tone(ctx, target, next, note - 12, .14, .035, 'sine');
      }
      if (chords && step % 8 === 0) pad(ctx, target, next, chords[(step / 8) % chords.length], beat * 8.4, .012);
      step++;
      next += beat;
    }, 40);
    return () => window.clearInterval(timer);
  }, [enabled, mood, paused]);

  useEffect(() => {
    const ctx = sharedContext;
    if (!ctx || !enabled || paused || !bed) return;
    return ambience(ctx, out(ctx), bed);
  }, [bed, enabled, paused]);

  useEffect(() => {
    const previous = lastCue.current;
    const changed = cue !== previous;
    lastCue.current = cue;
    const ctx = sharedContext;
    if (!changed || !enabled || paused || !ctx || document.hidden) return;
    const at = ctx.currentTime + .008, target = out(ctx);
    if (game === 'paranormal') paranormalSfx(ctx, target, at, previous, cue);
    else if (game === 'doodle') doodleSfx(ctx, target, at, previous, cue);
    else if (game !== 'lobby') defaultSfx(ctx, target, at, cue);
  }, [cue, enabled, game, paused]);

  useEffect(() => {
    const previous = lastAction.current;
    const changed = actionCount !== previous;
    lastAction.current = actionCount;
    const ctx = sharedContext;
    if (!changed || !enabled || paused || !ctx || document.hidden || ctx.currentTime - actionTime.current < .10) return;
    actionTime.current = ctx.currentTime;
    const at = ctx.currentTime + .008, target = out(ctx);
    if (game === 'doodle') {
      if (actionCount > previous) burst(ctx, target, at, .07, .03, 2600, 'bandpass', 1.5);
    } else if (game === 'paranormal') {
      tone(ctx, target, at, 48, .12, .04, 'sine', 40);
    } else {
      const shot = game === 'deadshift';
      tone(ctx, target, at, shot ? 72 : 49, shot ? .08 : .16, .055, shot ? 'sawtooth' : 'triangle', 26);
    }
  }, [actionCount, enabled, game, paused]);

  useEffect(() => {
    const ctx = sharedContext;
    if (!ctx || !enabled || paused || endsInMs === null || endsInMs <= 0) return;
    const endAt = performance.now() + endsInMs;
    let last = Math.ceil(endsInMs / 1000);
    const timer = window.setInterval(() => {
      const second = Math.ceil((endAt - performance.now()) / 1000);
      if (second >= last) return;
      last = second;
      if (second < 1 || second > 5 || document.hidden || ctx.state !== 'running') return;
      const at = ctx.currentTime + .008, target = out(ctx);
      if (game === 'paranormal') tone(ctx, target, at, second === 1 ? 52 : 45, .16, .05, 'sine', 40);
      else tone(ctx, target, at, second === 1 ? 91 : 84, .06, .045, 'triangle');
    }, 100);
    return () => window.clearInterval(timer);
  }, [enabled, endsInMs, game, paused]);

  async function toggle() {
    if (enabled) {
      writePref('off');
      setEnabled(false);
      return;
    }
    try {
      await startContext();
      writePref('on');
      setFailed(false);
      setEnabled(true);
    } catch (error) {
      console.warn('Game audio is unavailable:', error);
      setFailed(true);
    }
  }

  return <>
    <button ref={button} type="button" className="btn" aria-pressed={enabled} onClick={() => void toggle()}>{t(language, 'gameAudio')}</button>
    {failed && <small className="error" role="status">{t(language, 'gameAudioUnavailable')}</small>}
  </>;
}
