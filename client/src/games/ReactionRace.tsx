import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import {
  REACTION_RACE_DISTANCE, localizeServerError, t,
  type Language, type Player, type ReactionRacer, type ReactionRaceView, type ReactionScenario, type TranslationKey,
} from '@sn-party-games/shared';
import { socket } from '../lib/socket';
import { Character, characterLook } from './Character';
import type { RaceFilm, RaceShot } from './reaction-race-film';
import './reaction-race.css';

const SCENARIOS: Record<ReactionScenario, { title: TranslationKey; waiting: TranslationKey; cue: TranslationKey }> = {
  start: { title: 'rrStart', waiting: 'rrWaitStart', cue: 'rrCueStart' },
  brake: { title: 'rrBrake', waiting: 'rrWaitBrake', cue: 'rrCueBrake' },
  shift: { title: 'rrShift', waiting: 'rrWaitShift', cue: 'rrCueShift' },
  dodge: { title: 'rrDodge', waiting: 'rrWaitDodge', cue: 'rrCueDodge' },
};

const SYNC_BURST = 5;
const SYNC_REFRESH_BURST = 3;
const SYNC_INTERVAL_MS = 10000;
const SYNC_KEEP = 12;
const SYNC_BEST = 3;

interface ClockSample { rtt: number; offset: number }

/**
 * Estimates the offset from this phone's performance.now() to the server's clock.
 * Pings are sent back to back (the server measures round trips from that spacing),
 * and the offset is the median of the lowest-RTT samples, which are least skewed by
 * queuing delays.
 */
function useServerClock(enabled: boolean) {
  const offset = useRef<number | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let running = false;
    const samples: ClockSample[] = [];
    const ping = () => new Promise<ClockSample | null>((resolve) => {
      const sentAt = performance.now();
      socket.timeout(1000).emit('player:clock-sync', sentAt, (err, serverNow) => {
        const receivedAt = performance.now();
        if (err || typeof serverNow !== 'number' || !Number.isFinite(serverNow)) return resolve(null);
        resolve({ rtt: receivedAt - sentAt, offset: serverNow - (sentAt + receivedAt) / 2 });
      });
    });
    const burst = async (count: number) => {
      if (running || !socket.connected) return;
      running = true;
      try {
        for (let i = 0; i < count && !disposed; i++) {
          const sample = await ping();
          if (!sample) break;
          samples.push(sample);
          if (samples.length > SYNC_KEEP) samples.shift();
        }
        const best = [...samples].sort((a, b) => a.rtt - b.rtt).slice(0, SYNC_BEST).map((sample) => sample.offset).sort((a, b) => a - b);
        if (best.length && !disposed) offset.current = best[Math.floor(best.length / 2)];
      } finally { running = false; }
    };
    const resync = () => { samples.length = 0; void burst(SYNC_BURST); };
    void burst(SYNC_BURST);
    const interval = setInterval(() => void burst(SYNC_REFRESH_BURST), SYNC_INTERVAL_MS);
    socket.on('connect', resync);
    return () => {
      disposed = true;
      clearInterval(interval);
      socket.off('connect', resync);
    };
  }, [enabled]);
  return offset;
}

function racerStatus(racer: ReactionRacer, lang: Language): string {
  if (!racer.connected) return t(lang, 'rrDisconnected');
  if (racer.status === 'early') return t(lang, 'rrEarly');
  if (racer.status === 'missed') return t(lang, 'rrMissed');
  if (racer.status === 'reacted') return t(lang, 'rrReacted', { ms: racer.reactionMs ?? 0, distance: racer.movement });
  return '';
}

function Cinema({ shot }: { shot: RaceShot }) {
  const host = useRef<HTMLDivElement>(null);
  const film = useRef<RaceFilm>(null);
  const latest = useRef(shot);
  useLayoutEffect(() => {
    latest.current = shot;
    film.current?.setShot(shot);
  }, [shot]);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let disposed = false;
    let requested = false;
    let mount: typeof import('./reaction-race-film').mountRaceFilm | undefined;
    let visible = !('IntersectionObserver' in window);
    const sync = () => {
      film.current?.setVisible(visible);
      if (disposed || !visible || document.hidden) return;
      if (mount) {
        film.current = mount(element, latest.current, visible);
        mount = undefined;
      }
      if (requested) return;
      requested = true;
      void import('./reaction-race-film').then(({ mountRaceFilm }) => {
        mount = mountRaceFilm;
        sync();
      }).catch(() => { /* Keep the DOM scene if the optional chunk cannot load. */ });
    };

    const observer = 'IntersectionObserver' in window ? new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    }) : null;
    observer?.observe(element);
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      disposed = true;
      observer?.disconnect();
      document.removeEventListener('visibilitychange', sync);
      film.current?.dispose();
      film.current = null;
    };
  }, []);

  return <div className="rr-cinema" ref={host} />;
}

function Scene({ shot }: { shot: RaceShot }) {
  const { scenario, stage } = shot;
  const active = stage === 'signal';
  const held = stage === 'finished' || stage === 'result';
  return <div className={`rr-scene rr-scene--${scenario} ${active ? 'active' : ''}`} aria-hidden="true">
    <Cinema shot={shot} />
    <div key={shot.round} className={`rr-scene-road ${held ? 'rr-scene-held' : ''}`}>
      <div className="rr-scene-lines" /><div className="rr-scene-car"><Car color="#f36a43" /></div>
    </div>
    {scenario === 'start' && <div className="rr-cue-mark rr-lights">{Array.from({ length: 5 }, (_, i) => <i key={i} />)}</div>}
    {scenario === 'brake' && <div className="rr-cue-mark rr-sign">↱</div>}
    {scenario === 'shift' && <div className="rr-cue-mark rr-shift">4 <span>→</span> 5</div>}
    {scenario === 'dodge' && <svg className="rr-cue-mark rr-hazard" viewBox="0 0 140 70">
      <path d="M0 56h140" stroke="#adb9b3" strokeWidth="3" strokeDasharray="12 7" />
      <path d="M47 48l6-14 17-5 17 7 11 12v5H47z" fill="#a84935" stroke="#f6c68b" strokeWidth="2" />
      <path d="M60 31l5 8 8-7 6 8" fill="none" stroke="#252f36" strokeWidth="3" />
      <circle cx="55" cy="53" r="6" fill="#161c22" /><circle cx="90" cy="53" r="6" fill="#161c22" />
      <path d="M25 51l5-8 7 8zm83 2l6-7 7 7z" fill="#ffce55" />
      <path d="M74 24q-10-6 0-12m8 13q10-6 3-16" fill="none" stroke="#8f9da2" strokeWidth="4" />
    </svg>}
  </div>;
}

function Car({ color }: { color: string }) {
  return <svg viewBox="0 0 64 30" className="rr-car" aria-hidden="true">
    <path d="M7 3h12v5H7zm0 19h12v5H7zm36-19h12v5H43zm0 19h12v5H43z" fill="#141b25" />
    <path d="M4 13h8l6-6h24l8 5 11 2v3l-11 2-8 5H18l-6-6H4z" fill={color} stroke="#fff" strokeWidth="1.5" />
    <path d="M25 10h13l5 5-5 5H25l-4-5z" fill="#182939" />
    <path d="M24 13h16l-3-2H26z" fill="#a5d6dd" />
    <path d="M13 14h6m25 1h14M21 21h19" stroke="#1b303a" strokeOpacity=".4" />
    <path d="M8 9v12M52 10v10" stroke="#f8f2d5" strokeWidth="2" />
  </svg>;
}

export function ReactionRaceTv({ view, players, language: lang, paused }: { view: ReactionRaceView; players: Player[]; language: Language; paused: boolean }) {
  const scenario = SCENARIOS[view.scenario];
  const winner = view.racers.find((racer) => racer.id === view.winnerId);
  const heading = view.stage === 'finished'
    ? winner ? t(lang, 'rrWinner', { name: winner.name }) : t(lang, 'rrNoWinner')
    : view.stage === 'signal' ? t(lang, scenario.cue)
    : view.stage === 'result' ? t(lang, 'rrNext') : t(lang, scenario.waiting);
  return <div className={`rr-tv ${paused ? 'rr-paused' : ''}`}>
    <header className="rr-header"><strong>REACTION RACE</strong><span>{t(lang, 'rrRound', { round: view.round })} · {t(lang, scenario.title)}</span></header>
    <section className="rr-banner" aria-live="polite">
      <h1>{heading}</h1>
    </section>
    {(view.stage === 'waiting' || view.stage === 'signal') && <section className={`rr-cue-overlay${view.stage === 'signal' ? ' signal' : ''}`} aria-label={t(lang, scenario.title)}>
      <Scene shot={{ round: view.round, scenario: view.scenario, stage: view.stage, paused }} />
      <div className="rr-cue-caption"><span>{t(lang, scenario.title)}</span><strong>{heading}</strong></div>
    </section>}
    <div className="rr-track" data-large-roster={view.racers.length > 10}>
      {view.racers.map((racer) => {
        const progress = racer.distance / REACTION_RACE_DISTANCE * 100;
        const player = players.find((entry) => entry.id === racer.id);
        return <div className={`rr-lane ${racer.connected ? '' : 'disconnected'}`} key={racer.id}>
          <div className="rr-driver"><strong className="character-name"><Character player={player} /><span title={racer.name}>{racer.name}</span></strong><small>{racerStatus(racer, lang)}</small></div>
          <div className="rr-road" aria-label={`${racer.name}: ${t(lang, 'rrDistance', { distance: racer.distance, total: REACTION_RACE_DISTANCE })}`}>
            <div className="rr-finish-line" />
            <div className="rr-car-position" style={{ left: `${progress}%`, transform: `translate(-${progress}%, -50%)` }}>
              <Car color={characterLook(player?.character).outfit} />
              <Character player={player} className="rr-cockpit" />
            </div>
          </div>
        </div>;
      })}
    </div>
  </div>;
}

export function ReactionRaceController({ view, playerId, language: lang, connected }: {
  view: ReactionRaceView; playerId: string; language: Language; connected: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setPending(false); setError(null); }, [view.round]);
  const clockOffset = useServerClock(connected && view.stage !== 'finished');
  const racer = view.racers.find((entry) => entry.id === playerId);
  if (!racer) return null;
  const scenario = SCENARIOS[view.scenario];
  const canPress = connected && !pending && racer.status === 'waiting' && (view.stage === 'waiting' || view.stage === 'signal');
  const winner = view.racers.find((entry) => entry.id === view.winnerId);
  const status = view.stage === 'finished'
    ? winner ? t(lang, 'rrWinner', { name: winner.name }) : t(lang, 'rrNoWinner')
    : racerStatus(racer, lang) || (view.stage === 'signal' ? t(lang, scenario.cue) : view.stage === 'result' ? t(lang, 'rrNext') : t(lang, scenario.waiting));

  function press(event: MouseEvent) {
    // Event timestamps share performance.now()'s time origin and mark the actual tap.
    const now = performance.now();
    const tappedAt = event.timeStamp > 0 && event.timeStamp <= now && now - event.timeStamp < 1000 ? event.timeStamp : now;
    if (!canPress) return;
    setPending(true);
    setError(null);
    const offset = clockOffset.current;
    const payload = offset === null ? { round: view.round } : { round: view.round, pressedAt: Math.round(tappedAt + offset) };
    socket.timeout(4000).emit('player:reaction', payload, (err, result) => {
      setPending(false);
      if (err) setError(t(lang, 'connectionExpired'));
      else if (!result.ok) setError(localizeServerError(lang, result.error));
    });
  }

  return <div className="rr-phone">
    <header className="rr-header"><strong>REACTION RACE</strong><span>{t(lang, 'rrRound', { round: view.round })}</span></header>
    {view.stage !== 'finished' && <button type="button" className={`rr-button${view.stage === 'signal' ? ' signal' : ''}`} disabled={!canPress} onClick={press}>
      {t(lang, 'rrReactButton')}
    </button>}
    {view.stage === 'finished' && <h2>{t(lang, 'rrFinished')}</h2>}
    <h2>{t(lang, scenario.title)}</h2>
    <p className="rr-phone-status" aria-live="polite">{status}</p>
    <div className="rr-telemetry">
      <p>{t(lang, 'rrDistance', { distance: racer.distance, total: REACTION_RACE_DISTANCE })}</p>
      <progress value={racer.distance} max={REACTION_RACE_DISTANCE} aria-label={t(lang, 'rrDistance', { distance: racer.distance, total: REACTION_RACE_DISTANCE })} />
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    <p className="rr-help">{t(lang, 'rrInstructions')}</p>
  </div>;
}
