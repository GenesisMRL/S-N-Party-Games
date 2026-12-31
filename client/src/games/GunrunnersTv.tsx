import { useEffect, useRef, useState } from 'react';
import {
  GUNRUNNERS_LAP_LENGTH, GUNRUNNERS_ROAD_HALF_WIDTH, gunrunnersTrackBend, t,
  type GunrunnersHazard, type GunrunnersRacer, type GunrunnersView, type Language, type Player, type RoomTheme,
} from '@sn-party-games/shared';
import { Character, characterLook, paintCharacter } from './Character';
import type { mountWasteland } from './gunrunners-scene';
import './gunrunners.css';

const WIDTH = 640;
const HEIGHT = 360;
const VISIBLE_DISTANCE = 1500;

function trackPosition(distance: number): number {
  return ((distance % GUNRUNNERS_LAP_LENGTH) + GUNRUNNERS_LAP_LENGTH) % GUNRUNNERS_LAP_LENGTH;
}

function relativeDistance(from: number, to: number): number {
  return trackPosition(to - trackPosition(from));
}

function car(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string, shield: boolean, character?: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.fillStyle = '#11182082';
  ctx.beginPath(); ctx.ellipse(0, -6, 28, 12, 0, 0, Math.PI * 2); ctx.fill();
  if (shield) {
    ctx.strokeStyle = '#91e6f0';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, -13, 27, 21, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.fillStyle = '#151516';
  ctx.fillRect(-25, -14, 9, 17); ctx.fillRect(16, -14, 9, 17);
  const paint = ctx.createLinearGradient(-23, -29, 22, 1);
  paint.addColorStop(0, '#f2b981');
  paint.addColorStop(.38, color);
  paint.addColorStop(1, '#37302e');
  ctx.fillStyle = paint;
  ctx.beginPath(); ctx.moveTo(-21, -2); ctx.lineTo(-18, -22); ctx.lineTo(-10, -31);
  ctx.lineTo(10, -31); ctx.lineTo(18, -22); ctx.lineTo(21, -2); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#292a29';
  ctx.fillRect(-13, -25, 26, 9);
  ctx.fillStyle = '#a4cac87a'; ctx.fillRect(-11, -24, 21, 2);
  ctx.fillStyle = '#fff6db55'; ctx.fillRect(-16, -14, 32, 2);
  ctx.fillStyle = '#adad98';
  ctx.fillRect(-18, -7, 36, 3);
  ctx.fillStyle = '#e05b37';
  ctx.fillRect(-17, -11, 6, 3); ctx.fillRect(11, -11, 6, 3);
  ctx.fillStyle = '#b7a48a';
  ctx.fillRect(-16, -29, 32, 2);
  if (character !== undefined) paintCharacter(ctx, 0, -26, 15, character);
  ctx.restore();
}

function drawRace(canvas: HTMLCanvasElement, view: GunrunnersView, racer: GunrunnersRacer, theme: RoomTheme, players: Player[]) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const night = theme === 'night';
  const sky = ctx.createLinearGradient(0, 0, 0, 150);
  sky.addColorStop(0, night ? '#132541' : '#4696b2');
  sky.addColorStop(1, night ? '#55767a' : '#f5bc7e');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const glow = ctx.createRadialGradient(520, 47, 7, 520, 47, 93);
  glow.addColorStop(0, '#ffe4adbb'); glow.addColorStop(1, '#ffe4ad00');
  ctx.fillStyle = glow; ctx.fillRect(427, 0, 186, 139);
  ctx.fillStyle = '#ffe5ab';
  ctx.beginPath(); ctx.arc(520, 47, night ? 15 : 24, 0, Math.PI * 2); ctx.fill();
  for (let layer = 0; layer < 3; layer++) {
    ctx.fillStyle = night ? ['#536576', '#475967', '#35434a'][layer] : ['#ca9078', '#ae7562', '#795b4b'][layer];
    ctx.beginPath(); ctx.moveTo(0, 150);
    for (let x = 0; x <= WIDTH; x += 16) {
      const parallax = x + racer.distance * (.006 + layer * .007);
      ctx.lineTo(x, 76 + layer * 14 - 15 * Math.sin(parallax * .018 + layer * 2) - 7 * Math.cos(parallax * .053));
    }
    ctx.lineTo(WIDTH, 150); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = night ? '#554547' : '#9b6946'; ctx.fillRect(0, 139, WIDTH, HEIGHT - 139);

  function project(distance: number, lane = 0) {
    const scale = 1 / (1 + distance / 210);
    const half = WIDTH * (.035 + .42 * scale);
    const curve = (gunrunnersTrackBend(racer.distance + distance) - gunrunnersTrackBend(racer.distance)) * WIDTH * .16 * (1 - scale);
    const center = WIDTH / 2 + curve - racer.lane / GUNRUNNERS_ROAD_HALF_WIDTH * half * .85;
    return { x: center + lane / GUNRUNNERS_ROAD_HALF_WIDTH * half * .85, y: HEIGHT * .29 + HEIGHT * .68 * scale, half, scale, center };
  }

  for (let d = VISIBLE_DISTANCE; d > 0; d -= 40) {
    const far = project(d);
    const near = project(Math.max(0, d - 40));
    const band = Math.floor((racer.distance + d) / 100);
    ctx.fillStyle = night ? (band % 2 ? '#66504b' : '#70574e') : (band % 2 ? '#9a6241' : '#a66f4b');
    ctx.beginPath(); ctx.moveTo(0, far.y); ctx.lineTo(WIDTH, far.y); ctx.lineTo(WIDTH, near.y); ctx.lineTo(0, near.y); ctx.fill();
    ctx.fillStyle = band % 2 ? '#bcb09a' : '#783d31';
    ctx.beginPath(); ctx.moveTo(far.center - far.half * 1.1, far.y); ctx.lineTo(far.center + far.half * 1.1, far.y);
    ctx.lineTo(near.center + near.half * 1.1, near.y); ctx.lineTo(near.center - near.half * 1.1, near.y); ctx.fill();
    ctx.fillStyle = band % 2 ? '#44403c' : '#4a4540';
    ctx.beginPath(); ctx.moveTo(far.center - far.half, far.y); ctx.lineTo(far.center + far.half, far.y);
    ctx.lineTo(near.center + near.half, near.y); ctx.lineTo(near.center - near.half, near.y); ctx.fill();
    ctx.strokeStyle = '#171d2160'; ctx.lineWidth = Math.max(.5, near.scale * 3);
    for (const fraction of [-.65, .65]) {
      ctx.beginPath(); ctx.moveTo(far.center + far.half * fraction, far.y);
      ctx.lineTo(near.center + near.half * fraction, near.y); ctx.stroke();
    }
    if (band % 2 === 0) {
      ctx.strokeStyle = '#a69a73'; ctx.lineWidth = Math.max(1, near.scale * 3);
      for (const fraction of [-.33, .33]) {
        ctx.beginPath(); ctx.moveTo(far.center + far.half * fraction, far.y);
        ctx.lineTo(near.center + near.half * fraction, near.y); ctx.stroke();
      }
    }
  }

  type ObjectToDraw = { distance: number; lane: number; kind: GunrunnersHazard | 'pickup' | 'rocket' | 'racer' | 'scenery'; racer?: GunrunnersRacer };
  const objects: ObjectToDraw[] = [];
  for (const pickup of view.pickups) if (pickup.available) objects.push({
    distance: relativeDistance(racer.distance, pickup.distance), lane: pickup.lane, kind: 'pickup',
  });
  for (const hazard of view.hazards) objects.push({
    distance: relativeDistance(racer.distance, hazard.distance), lane: hazard.lane, kind: hazard.type,
  });
  for (const rocket of view.rockets) objects.push({
    distance: relativeDistance(racer.distance, rocket.distance), lane: rocket.lane, kind: 'rocket',
  });
  for (let i = 0; i < Math.ceil(VISIBLE_DISTANCE / 105); i++) {
    const marker = Math.floor(racer.distance / 105) + i;
    objects.push({ distance: marker * 105 - racer.distance, lane: (marker % 2 ? -1 : 1) * GUNRUNNERS_ROAD_HALF_WIDTH * (1.42 + marker % 4 * .2), kind: 'scenery' });
  }
  view.racers.forEach((other) => {
    if (other.id !== racer.id && other.connected && !other.dnf) objects.push({
      distance: relativeDistance(racer.distance, other.distance), lane: other.lane, kind: 'racer', racer: other,
    });
  });
  for (const object of objects.filter((entry) => entry.distance > 3 && entry.distance < VISIBLE_DISTANCE).sort((a, b) => b.distance - a.distance)) {
    const point = project(object.distance, object.lane);
    const size = Math.max(.12, point.scale * 1.4);
    if (object.kind === 'racer' && object.racer) {
      const character = players.find((player) => player.id === object.racer?.id)?.character;
      car(ctx, point.x, point.y, size, characterLook(character).outfit, object.racer.shielded, character);
      ctx.fillStyle = '#fff2d6'; ctx.font = `bold ${Math.max(9, size * 15)}px sans-serif`; ctx.textAlign = 'center';
      ctx.fillText(`P${object.racer.position} · ${object.racer.name}`, point.x, point.y - size * 35);
    } else if (object.kind === 'pickup') {
      ctx.save(); ctx.translate(point.x, point.y - 20 * size); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#d7ad50'; ctx.fillRect(-10 * size, -10 * size, 20 * size, 20 * size);
      ctx.strokeStyle = '#ffefab'; ctx.lineWidth = Math.max(1, 2 * size); ctx.strokeRect(-10 * size, -10 * size, 20 * size, 20 * size); ctx.restore();
    } else if (object.kind === 'slick') {
      ctx.fillStyle = '#181b1c'; ctx.beginPath(); ctx.ellipse(point.x, point.y, 22 * size, 6 * size, 0, 0, Math.PI * 2); ctx.fill();
    } else if (object.kind === 'barricade') {
      ctx.fillStyle = '#9b432f'; ctx.fillRect(point.x - 20 * size, point.y - 16 * size, 40 * size, 16 * size);
      ctx.fillStyle = '#e9c18a';
      for (let i = -2; i < 2; i++) ctx.fillRect(point.x + i * 8 * size, point.y - 14 * size, 4 * size, 11 * size);
    } else if (object.kind === 'tires' || object.kind === 'gravel') {
      ctx.fillStyle = object.kind === 'tires' ? '#1e2125' : '#b4a28d';
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.ellipse(point.x + (i % 3 - 1) * 11 * size, point.y - (i < 3 ? 5 : 10) * size,
          (object.kind === 'tires' ? 7 : 4) * size, 3 * size, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (object.kind === 'wreck') {
      ctx.fillStyle = '#48312b'; ctx.fillRect(point.x - 16 * size, point.y - 18 * size, 32 * size, 18 * size);
      ctx.fillStyle = '#8e5438'; ctx.fillRect(point.x - 12 * size, point.y - 23 * size, 24 * size, 6 * size);
    } else if (object.kind === 'scenery') {
      ctx.save(); ctx.translate(point.x, point.y); ctx.scale(size, size);
      ctx.fillStyle = '#291e235c'; ctx.beginPath(); ctx.ellipse(9, -1, 21, 6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = night ? '#53636a' : '#ba8663';
      ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(-8, -20); ctx.lineTo(3, -27); ctx.lineTo(15, -13); ctx.lineTo(17, 0); ctx.fill();
      ctx.fillStyle = night ? '#27343d' : '#805943';
      ctx.beginPath(); ctx.moveTo(3, -27); ctx.lineTo(15, -13); ctx.lineTo(17, 0); ctx.lineTo(3, 0); ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle = '#ffc66b'; ctx.shadowColor = '#ff7536'; ctx.shadowBlur = 12 * size;
      ctx.beginPath(); ctx.arc(point.x, point.y - 8 * size, 6 * size, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
  const character = players.find((player) => player.id === racer.id)?.character;
  const offRoad = Math.abs(racer.lane) > GUNRUNNERS_ROAD_HALF_WIDTH;
  if (offRoad || racer.driftCharge > 0 || racer.boosting) {
    for (let i = 0; i < 15; i++) {
      const life = ((view.raceMs / 550 + i / 15) % 1);
      const x = WIDTH / 2 + (i % 2 ? -29 : 29) * (1 + life * .75);
      const y = HEIGHT - 26 + life * 26;
      const radius = 3 + life * 10;
      ctx.fillStyle = racer.boosting ? `rgba(255,176,77,${.8 * (1 - life)})` : `rgba(229,190,152,${.35 * (1 - life)})`;
      ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
    }
  }
  car(ctx, WIDTH / 2, HEIGHT - 8, 1.8, characterLook(character).outfit, racer.shielded, character);
  ctx.fillStyle = '#f9d99d'; ctx.font = 'bold 20px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(`P${racer.position}`, WIDTH / 2, HEIGHT - 76);
  if (racer.boosting) {
    ctx.fillStyle = '#f9ba56'; ctx.beginPath(); ctx.moveTo(WIDTH / 2 - 9, HEIGHT - 5);
    ctx.lineTo(WIDTH / 2, HEIGHT - 23); ctx.lineTo(WIDTH / 2 + 9, HEIGHT - 5); ctx.fill();
  }
}

function DriverView({ racer, view, language: lang, theme, players, sceneReady }: { racer: GunrunnersRacer; view: GunrunnersView; language: Language; theme: RoomTheme; players: Player[]; sceneReady: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!sceneReady && canvas.current) drawRace(canvas.current, view, racer, theme, players);
  }, [view, racer, theme, players, sceneReady]);
  return <section className="gr-driver" data-driver={racer.id} aria-label={`${racer.name} race view`}>
    <canvas ref={canvas} width={WIDTH} height={HEIGHT} aria-label={`${racer.name} race view`} />
    <div className="gr-driver-top"><strong className="character-name"><Character player={players.find((player) => player.id === racer.id)} />{racer.name}</strong>
      <span aria-label={t(lang, 'grPosition', { position: racer.position, total: view.racers.length })}>P{racer.position}/{view.racers.length}</span>
      <span aria-label={t(lang, 'grLap', { lap: racer.lap, total: view.laps })}>{lang === 'pt' ? 'V' : 'L'}{racer.lap}/{view.laps}</span>
    </div>
    <div className="gr-driver-bottom">
      <span>{Math.round(racer.speed)} km/h</span>
      <span>{racer.dnf ? t(lang, 'grDnf') : racer.finishedAt !== null ? t(lang, 'grFinish') : racer.driftCharge >= 700 ? t(lang, 'grDriftReady') : ''}</span>
    </div>
  </section>;
}

type Props = { view: GunrunnersView; players: Player[]; language: Language; theme: RoomTheme };

function RaceGrid({ view, players, language: lang, theme }: Props) {
  const grid = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<ReturnType<typeof mountWasteland>>(null);
  const latest = useRef({ view, players, theme });
  const [sceneReady, setSceneReady] = useState(false);
  const racers = view.racers.filter((racer) => racer.connected);
  const columns = racers.length === 1 ? 1 : racers.length <= 4 ? 2 : racers.length <= 6 ? 3 : 4;
  useEffect(() => {
    latest.current = { view, players, theme };
    renderer.current?.draw(view, players, theme);
  }, [view, players, theme]);
  useEffect(() => {
    const element = grid.current;
    const target = canvas.current;
    if (!element || !target) return;
    let active = true;
    const observer = new MutationObserver(() => setSceneReady(element.hasAttribute('data-scene-ready')));
    observer.observe(element, { attributeFilter: ['data-scene-ready'] });
    void import('./gunrunners-scene').then(({ mountWasteland }) => {
      if (!active) return;
      renderer.current = mountWasteland(element, target);
      const state = latest.current;
      renderer.current?.draw(state.view, state.players, state.theme);
    }).catch((error: unknown) => console.warn('Gunrunners 3D could not load; using the 2D race views.', error));
    return () => {
      active = false;
      observer.disconnect();
      renderer.current?.dispose();
      renderer.current = null;
    };
  }, []);
  return <div ref={grid} className="gr-grid" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
    <canvas ref={canvas} className="gr-wasteland" aria-hidden="true" />
    {racers.map((racer) => <DriverView key={racer.id} racer={racer} view={view} language={lang} theme={theme} players={players} sceneReady={sceneReady} />)}
    {(view.stage === 'countdown' || view.raceMs < 1000) && <div className="gr-countdown" aria-live="polite">
      {view.stage === 'countdown' ? Math.ceil(view.countdownMs / 1000) : t(lang, 'grGo')}
    </div>}
  </div>;
}

export function GunrunnersTv({ view, players, language: lang, theme }: Props) {
  return <div className="gr-tv">
    <header className="gr-tv-header"><strong>GUNRUNNERS</strong><span>{t(lang, 'grTrack')} · {t(lang, 'grRaceLaps', { total: view.laps })}</span></header>
    {view.stage === 'finished' ? <div className="gr-results">
      <h1>{t(lang, 'grFinished')}</h1>
      <ol>{[...view.racers].sort((a, b) => a.position - b.position).map((racer) =>
        <li key={racer.id}><strong>{racer.name}</strong><span>{racer.dnf ? t(lang, 'grDnf') : `${((racer.finishedAt ?? 0) / 1000).toFixed(2)}s`}</span></li>)}</ol>
    </div> : <RaceGrid view={view} language={lang} theme={theme} players={players} />}
  </div>;
}
