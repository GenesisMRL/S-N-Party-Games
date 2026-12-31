/** Small Web Audio building blocks. Everything is synthesized; there are no audio files. */

export const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);

export function tone(
  ctx: AudioContext, out: AudioNode, at: number, note: number, duration: number, level: number,
  voice: OscillatorType, end = note, attack = .015,
) {
  const osc = ctx.createOscillator(), envelope = ctx.createGain();
  osc.type = voice;
  osc.frequency.setValueAtTime(hz(note), at);
  osc.frequency.exponentialRampToValueAtTime(hz(end), at + duration);
  envelope.gain.setValueAtTime(.0001, at);
  envelope.gain.exponentialRampToValueAtTime(level, at + Math.min(attack, duration * .5));
  envelope.gain.exponentialRampToValueAtTime(.0001, at + duration);
  osc.connect(envelope).connect(out);
  osc.start(at);
  osc.stop(at + duration);
}

/** Mallet hit: fundamental plus a quiet high partial, like a marimba bar. */
export function mallet(ctx: AudioContext, out: AudioNode, at: number, note: number, level: number) {
  tone(ctx, out, at, note, .5, level, 'sine', note, .004);
  tone(ctx, out, at, note + 24, .09, level * .25, 'sine', note + 24, .002);
}

/** Soft sustained chord with a slow attack, filtered so it sits behind everything else. */
export function pad(ctx: AudioContext, out: AudioNode, at: number, notes: number[], duration: number, level: number) {
  const filter = ctx.createBiquadFilter(), envelope = ctx.createGain();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  envelope.gain.setValueAtTime(.0001, at);
  envelope.gain.exponentialRampToValueAtTime(level, at + duration * .35);
  envelope.gain.exponentialRampToValueAtTime(.0001, at + duration);
  filter.connect(envelope).connect(out);
  for (const [index, note] of notes.entries()) {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = hz(note);
    osc.detune.value = index % 2 ? 6 : -6;
    osc.connect(filter);
    osc.start(at);
    osc.stop(at + duration + .02);
  }
}

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();
function noiseBuffer(ctx: AudioContext) {
  let buffer = noiseBuffers.get(ctx);
  if (!buffer) {
    buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noiseBuffers.set(ctx, buffer);
  }
  return buffer;
}

/** Short filtered noise hit (drums, scratches, swooshes). */
export function burst(
  ctx: AudioContext, out: AudioNode, at: number, duration: number, level: number,
  frequency: number, type: BiquadFilterType = 'bandpass', q = 1,
) {
  const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), envelope = ctx.createGain();
  source.buffer = noiseBuffer(ctx);
  filter.type = type;
  filter.frequency.value = frequency;
  filter.Q.value = q;
  envelope.gain.setValueAtTime(.0001, at);
  envelope.gain.exponentialRampToValueAtTime(level, at + .006);
  envelope.gain.exponentialRampToValueAtTime(.0001, at + duration);
  source.connect(filter).connect(envelope).connect(out);
  source.start(at, Math.random() * 1.5);
  source.stop(at + duration + .02);
}

export type AmbienceKind = 'island' | 'night' | 'dusk' | 'day';

/** Starts a looping ambience bed. Returns a stop function that fades it out and releases every node. */
export function ambience(ctx: AudioContext, out: AudioNode, kind: AmbienceKind): () => void {
  const bed = ctx.createGain();
  const sources: AudioScheduledSourceNode[] = [];
  const timers = new Set<number>();
  let stopped = false;
  const now = ctx.currentTime;
  bed.gain.setValueAtTime(.0001, now);
  bed.gain.exponentialRampToValueAtTime(1, now + 2);
  bed.connect(out);

  function lfo(rate: number, depth: number, target: AudioParam) {
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.frequency.value = rate;
    gain.gain.value = depth;
    osc.connect(gain).connect(target);
    osc.start();
    sources.push(osc);
  }

  /** Looping filtered noise whose level (and optionally filter) swells slowly. */
  function noiseLayer(type: BiquadFilterType, frequency: number, level: number, swellRate: number, swellDepth: number, sweep = 0) {
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    source.buffer = noiseBuffer(ctx);
    source.loop = true;
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = type === 'bandpass' ? .8 : .7;
    gain.gain.value = level;
    source.connect(filter).connect(gain).connect(bed);
    source.start(ctx.currentTime, Math.random() * 1.5);
    sources.push(source);
    lfo(swellRate, swellDepth, gain.gain);
    if (sweep) lfo(swellRate * .7, sweep, filter.frequency);
  }

  function drone(notes: number[], level: number) {
    const filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    gain.gain.value = level;
    filter.connect(gain).connect(bed);
    for (const [index, note] of notes.entries()) {
      const osc = ctx.createOscillator();
      osc.type = index ? 'triangle' : 'sine';
      osc.frequency.value = hz(note);
      osc.detune.value = index % 2 ? 7 : -5;
      osc.connect(filter);
      osc.start();
      sources.push(osc);
    }
    lfo(.11, level * .4, gain.gain);
  }

  /** Calls `event` at random intervals while the bed plays and the tab is visible. */
  function every(min: number, max: number, event: () => void) {
    const schedule = () => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        if (stopped) return;
        if (!document.hidden && ctx.state === 'running') event();
        schedule();
      }, (min + Math.random() * (max - min)) * 1000);
      timers.add(id);
    };
    schedule();
  }

  function bird(level: number) {
    const at = ctx.currentTime + .02, base = 90 + Math.random() * 8, calls = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < calls; i++) tone(ctx, bed, at + i * .13, base, .09, level, 'sine', base + 4 + Math.random() * 3, .01);
  }

  function howl() {
    const at = ctx.currentTime + .02, osc = ctx.createOscillator(), vibrato = ctx.createOscillator();
    const vibratoDepth = ctx.createGain(), filter = ctx.createBiquadFilter(), envelope = ctx.createGain();
    const level = .008 + Math.random() * .008, pitch = .85 + Math.random() * .3;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(300 * pitch, at);
    osc.frequency.exponentialRampToValueAtTime(540 * pitch, at + 1.1);
    osc.frequency.setValueAtTime(540 * pitch, at + 1.9);
    osc.frequency.exponentialRampToValueAtTime(280 * pitch, at + 3.6);
    vibrato.frequency.value = 5;
    vibratoDepth.gain.value = 7;
    vibrato.connect(vibratoDepth).connect(osc.frequency);
    filter.type = 'lowpass';
    filter.frequency.value = 1100;
    envelope.gain.setValueAtTime(.0001, at);
    envelope.gain.exponentialRampToValueAtTime(level, at + .7);
    envelope.gain.setValueAtTime(level, at + 2.4);
    envelope.gain.exponentialRampToValueAtTime(.0001, at + 3.6);
    osc.connect(filter).connect(envelope).connect(bed);
    for (const node of [osc, vibrato]) { node.start(at); node.stop(at + 3.7); }
  }

  if (kind === 'island') {
    noiseLayer('lowpass', 520, .014, .085, .011);
    noiseLayer('bandpass', 1800, .003, .13, .0025);
    every(6, 14, () => bird(.007));
  } else if (kind === 'night' || kind === 'dusk') {
    noiseLayer('bandpass', 420, kind === 'night' ? .016 : .01, .07, .009, 240);
    drone([33, 40, 45], kind === 'night' ? .02 : .012);
    every(kind === 'night' ? 13 : 22, kind === 'night' ? 26 : 40, howl);
  } else {
    noiseLayer('lowpass', 900, .006, .09, .004);
    every(4, 10, () => bird(.006));
  }

  return () => {
    if (stopped) return;
    stopped = true;
    for (const id of timers) window.clearTimeout(id);
    timers.clear();
    const at = ctx.currentTime;
    bed.gain.cancelScheduledValues(at);
    bed.gain.setValueAtTime(Math.max(bed.gain.value, .0001), at);
    bed.gain.exponentialRampToValueAtTime(.0001, at + .8);
    for (const source of sources) {
      try { source.stop(at + .85); } catch { /* already stopped */ }
    }
    window.setTimeout(() => bed.disconnect(), 1000);
  };
}
