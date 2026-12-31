/**
 * Adaptive render quality shared by every WebGL scene on the TV.
 *
 * `?quality=high|medium|low` pins a tier (persisted in localStorage), `?quality=auto` clears the pin.
 * In auto mode the initial tier comes from device hints and a frame-time governor steps it down when
 * sustained frame time is poor, and cautiously back up after long smooth periods.
 */
export type QualityTier = 'high' | 'medium' | 'low';
export type QualityMode = 'auto' | 'fixed';

export const QUALITY_STORAGE_KEY = 'sn-party-games:quality';
const TIERS: readonly QualityTier[] = ['low', 'medium', 'high'];
const isTier = (value: unknown): value is QualityTier => value === 'high' || value === 'medium' || value === 'low';

/** Upper bound on device pixel ratio per tier; low renders at 1 (or 0.85 on 1x screens). */
export const TIER_PIXEL_RATIO: Record<QualityTier, number> = { high: 2, medium: 1.25, low: .85 };
/** Suggested shadow map edge length per tier (0 = shadows off). */
export const TIER_SHADOW_MAP: Record<QualityTier, number> = { high: 1024, medium: 512, low: 0 };

function readStorage(): string | null {
  try { return localStorage.getItem(QUALITY_STORAGE_KEY); } catch { return null; }
}
function writeStorage(value: QualityTier | null) {
  try {
    if (value) localStorage.setItem(QUALITY_STORAGE_KEY, value);
    else localStorage.removeItem(QUALITY_STORAGE_KEY);
  } catch { /* storage unavailable (private mode, TV browsers) */ }
}

/** Device-hint guess used when no explicit tier is chosen. */
export function detectQualityTier(): QualityTier {
  if (typeof window === 'undefined') return 'medium';
  const nav = navigator as Navigator & { deviceMemory?: number };
  const cores = nav.hardwareConcurrency || 4;
  const memory = nav.deviceMemory ?? 4;
  const dpr = window.devicePixelRatio || 1;
  const pixels = (window.screen?.width || window.innerWidth) * (window.screen?.height || window.innerHeight) * dpr * dpr;
  const tvLike = /smart-?tv|tizen|webos|netcast|hbbtv|bravia|aft[a-z]|crkey|roku/i.test(nav.userAgent || '');
  if (cores <= 2 || memory <= 1 || (tvLike && (cores <= 4 || memory <= 2))) return 'low';
  if (tvLike || cores <= 4 || memory <= 2 || pixels > 3840 * 2160) return 'medium';
  return 'high';
}

let resolved: { tier: QualityTier; mode: QualityMode } | null = null;

/** Resolves the initial tier once per page load (URL param > stored choice > auto detect). */
export function getInitialQuality(): { tier: QualityTier; mode: QualityMode } {
  if (resolved) return { ...resolved };
  let param: string | null = null;
  try { param = new URLSearchParams(window.location.search).get('quality')?.toLowerCase() ?? null; } catch { /* no window */ }
  if (isTier(param)) writeStorage(param);
  else if (param === 'auto') writeStorage(null);
  const pinned = isTier(param) ? param : param === 'auto' ? null : readStorage();
  resolved = isTier(pinned) ? { tier: pinned, mode: 'fixed' } : { tier: detectQualityTier(), mode: 'auto' };
  return { ...resolved };
}

/** Pixel ratio for a tier, never above `cap` (scene specific budget) nor the device ratio. */
export function pixelRatioForTier(tier: QualityTier, cap = Infinity) {
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
  const ratio = tier === 'low' ? (dpr > 1 ? 1 : TIER_PIXEL_RATIO.low) : Math.min(dpr, TIER_PIXEL_RATIO[tier]);
  return Math.max(.5, Math.min(ratio, cap));
}

export interface QualityGovernorOptions {
  /** Called after the tier changes; resize the renderer and toggle expensive effects here. */
  onChange?: (tier: QualityTier, previous: QualityTier) => void;
  /** Wall-clock window used for the frame-time average (ms). */
  windowMs?: number;
  /** Minimum samples in a window before it is judged. */
  minSamples?: number;
  /** Average frame time that triggers a step down (ms). */
  downMs?: number;
  /** Average frame time considered comfortably smooth (ms). */
  upMs?: number;
  /** Continuous smooth time required before stepping up in auto mode (ms). */
  upAfterMs?: number;
  /** Minimum time between tier changes (ms). */
  cooldownMs?: number;
  /** Lowest tier the governor may pick (e.g. scenes that already throttle). */
  minTier?: QualityTier;
}

export interface QualityGovernor {
  readonly tier: QualityTier;
  readonly mode: QualityMode;
  /**
   * Feed one frame-cost sample: the time since the previous rendered frame for rAF loops, or the
   * measured latency/render cost for event-driven scenes. Returns true if the tier changed.
   */
  sample(deltaMs: number): boolean;
  /** Pixel ratio for the current tier, clamped by a scene-specific cap. */
  pixelRatio(cap?: number): number;
  /** Forget timing history (after pauses, context loss, resize). */
  reset(): void;
  dispose(): void;
}

// The tier auto mode settled on is shared so the next scene starts where the last one ended.
let sessionTier: QualityTier | null = null;

export function createQualityGovernor(options: QualityGovernorOptions = {}): QualityGovernor {
  const {
    onChange, windowMs = 2000, minSamples = 12, downMs = 24, upMs = 14, upAfterMs = 20000, cooldownMs = 4000,
    minTier = 'low',
  } = options;
  const initial = getInitialQuality();
  const mode = initial.mode;
  let tier: QualityTier = mode === 'auto' && sessionTier ? sessionTier : initial.tier;
  if (TIERS.indexOf(tier) < TIERS.indexOf(minTier)) tier = minTier;
  let sum = 0;
  let count = 0;
  let windowStart = 0;
  let lastSampleAt = 0;
  let lastChange = -Infinity;
  let smoothSince = -1;
  let disposed = false;
  // Highest tier known to be smooth; retrying above it requires a much longer smooth spell.
  let ceiling: QualityTier = 'high';

  const now = () => performance.now();
  const change = (next: QualityTier) => {
    const previous = tier;
    tier = next;
    lastChange = now();
    smoothSince = -1;
    sum = count = 0;
    windowStart = lastChange;
    if (mode === 'auto') sessionTier = next;
    onChange?.(next, previous);
  };

  const reset = () => {
    sum = count = 0;
    windowStart = now();
    smoothSince = -1;
  };

  return {
    get tier() { return tier; },
    mode,
    sample(deltaMs) {
      if (disposed || mode === 'fixed' || !(deltaMs > 0)) return false;
      const clock = now();
      const gap = clock - lastSampleAt;
      lastSampleAt = clock;
      // Long gaps are pauses (hidden tab, idle scenes, throttled loops), not slow frames.
      if (deltaMs > 250 || gap > 1000) { reset(); return false; }
      sum += deltaMs;
      count++;
      if (clock - windowStart < windowMs || count < minSamples) return false;
      const average = sum / count;
      sum = count = 0;
      windowStart = clock;
      if (clock - lastChange < cooldownMs) return false;
      const index = TIERS.indexOf(tier);
      if (average > downMs && index > TIERS.indexOf(minTier)) {
        ceiling = TIERS[index - 1];
        change(TIERS[index - 1]);
        return true;
      }
      if (average < upMs && index < TIERS.length - 1) {
        if (smoothSince < 0) smoothSince = clock;
        const required = TIERS.indexOf(ceiling) <= index ? upAfterMs * 3 : upAfterMs;
        if (clock - smoothSince >= required) {
          change(TIERS[index + 1]);
          return true;
        }
      } else {
        smoothSince = -1;
      }
      return false;
    },
    pixelRatio(cap = Infinity) {
      return pixelRatioForTier(tier, cap);
    },
    reset,
    dispose() {
      disposed = true;
    },
  };
}
