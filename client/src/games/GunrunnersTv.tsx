import { useEffect, useRef } from 'react';
import {
  GUNRUNNERS_LAP_LENGTH, GUNRUNNERS_ROAD_HALF_WIDTH, gunrunnersTrackBend, t,
  type GunrunnersRacer, type GunrunnersView, type Language, type RoomTheme,
} from '@sn-party-games/shared';
import './gunrunners.css';

const COLORS = ['#ec8743', '#65c9c4', '#d2bd62', '#c87383', '#aa94cc', '#92b973', '#d7d0bc', '#db9e68'];
const WIDTH = 640;
const HEIGHT = 360;
const VISIBLE_DISTANCE = 1500;

function trackPosition(distance: number): number {
  return ((distance % GUNRUNNERS_LAP_LENGTH) + GUNRUNNERS_LAP_LENGTH) % GUNRUNNERS_LAP_LENGTH;
}

function relativeDistance(from: number, to: number): number {
  return trackPosition(to - trackPosition(from));
}

function car(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string, shield: boolean) {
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
  ctx.fillStyle = color;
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
  ctx.restore();
}

function drawRace(canvas: HTMLCanvasElement, view: GunrunnersView, racer: GunrunnersRacer, theme: RoomTheme) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const night = theme === 'night';
  const sky = ctx.createLinearGradient(0, 0, 0, 150);
  sky.addColorStop(0, night ? '#132541' : '#4696b2');
  sky.addColorStop(1, night ? '#55767a' : '#f5bc7e');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = '#ffe5ab';
  ctx.beginPath(); ctx.arc(520, 47, night ? 15 : 24, 0, Math.PI * 2); ctx.fill();
  for (let layer = 0; layer < 2; layer++) {
    ctx.fillStyle = night ? ['#475967', '#35434a'][layer] : ['#ae7562', '#795b4b'][layer];
    ctx.beginPath(); ctx.moveTo(0, 150);
    for (let x = 0; x <= WIDTH; x += 16) {
      ctx.lineTo(x, 84 + layer * 19 - 15 * Math.sin(x * .018 + layer * 2) - 7 * Math.cos(x * .053));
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

  type ObjectToDraw = { distance: number; lane: number; kind: 'pickup' | 'wreck' | 'slick' | 'rocket' | 'racer'; index?: number; racer?: GunrunnersRacer };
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
  view.racers.forEach((other, index) => {
    if (other.id !== racer.id && other.connected && !other.dnf) objects.push({
      distance: relativeDistance(racer.distance, other.distance), lane: other.lane, kind: 'racer', index, racer: other,
    });
  });
  for (const object of objects.filter((entry) => entry.distance > 3 && entry.distance < VISIBLE_DISTANCE).sort((a, b) => b.distance - a.distance)) {
    const point = project(object.distance, object.lane);
    const size = Math.max(.12, point.scale * 1.4);
    if (object.kind === 'racer' && object.racer) {
      car(ctx, point.x, point.y, size, COLORS[(object.index ?? 0) % COLORS.length], object.racer.shielded);
      ctx.fillStyle = '#fff2d6'; ctx.font = `bold ${Math.max(9, size * 15)}px sans-serif`; ctx.textAlign = 'center';
      ctx.fillText(object.racer.name, point.x, point.y - size * 35);
    } else if (object.kind === 'pickup') {
      ctx.save(); ctx.translate(point.x, point.y - 20 * size); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#d7ad50'; ctx.fillRect(-10 * size, -10 * size, 20 * size, 20 * size);
      ctx.strokeStyle = '#ffefab'; ctx.lineWidth = Math.max(1, 2 * size); ctx.strokeRect(-10 * size, -10 * size, 20 * size, 20 * size); ctx.restore();
    } else if (object.kind === 'slick') {
      ctx.fillStyle = '#181b1c'; ctx.beginPath(); ctx.ellipse(point.x, point.y, 22 * size, 6 * size, 0, 0, Math.PI * 2); ctx.fill();
    } else if (object.kind === 'wreck') {
      ctx.fillStyle = '#48312b'; ctx.fillRect(point.x - 16 * size, point.y - 18 * size, 32 * size, 18 * size);
      ctx.fillStyle = '#8e5438'; ctx.fillRect(point.x - 12 * size, point.y - 23 * size, 24 * size, 6 * size);
    } else {
      ctx.fillStyle = '#f3a347'; ctx.beginPath(); ctx.arc(point.x, point.y - 8 * size, 6 * size, 0, Math.PI * 2); ctx.fill();
    }
  }
  car(ctx, WIDTH / 2, HEIGHT - 5, 1.8, COLORS[view.racers.findIndex((entry) => entry.id === racer.id) % COLORS.length], racer.shielded);
  if (racer.boosting) {
    ctx.fillStyle = '#f9ba56'; ctx.beginPath(); ctx.moveTo(WIDTH / 2 - 9, HEIGHT - 5);
    ctx.lineTo(WIDTH / 2, HEIGHT - 23); ctx.lineTo(WIDTH / 2 + 9, HEIGHT - 5); ctx.fill();
  }
}

function DriverView({ racer, view, language: lang, theme }: { racer: GunrunnersRacer; view: GunrunnersView; language: Language; theme: RoomTheme }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current) drawRace(canvas.current, view, racer, theme);
  }, [view, racer, theme]);
  return <section className="gr-driver">
    <canvas ref={canvas} width={WIDTH} height={HEIGHT} aria-label={`${racer.name} race view`} />
    <div className="gr-driver-top"><strong>{racer.name}</strong>
      <span aria-label={t(lang, 'grPosition', { position: racer.position, total: view.racers.length })}>P{racer.position}/{view.racers.length}</span>
      <span aria-label={t(lang, 'grLap', { lap: racer.lap, total: view.laps })}>{lang === 'pt' ? 'V' : 'L'}{racer.lap}/{view.laps}</span>
    </div>
    <div className="gr-driver-bottom">
      <span>{Math.round(racer.speed)} km/h</span>
      <span>{racer.dnf ? t(lang, 'grDnf') : racer.finishedAt !== null ? t(lang, 'grFinish') : racer.driftCharge >= 700 ? t(lang, 'grDriftReady') : ''}</span>
    </div>
  </section>;
}

export function GunrunnersTv({ view, language: lang, theme }: { view: GunrunnersView; language: Language; theme: RoomTheme }) {
  const racers = view.racers.filter((racer) => racer.connected);
  const columns = racers.length <= 4 ? 2 : racers.length <= 6 ? 3 : 4;
  return <div className="gr-tv">
    <header className="gr-tv-header"><strong>GUNRUNNERS</strong><span>{t(lang, 'grTrack')} · {t(lang, 'grRaceLaps', { total: view.laps })}</span></header>
    {view.stage === 'finished' ? <div className="gr-results">
      <h1>{t(lang, 'grFinished')}</h1>
      <ol>{[...view.racers].sort((a, b) => a.position - b.position).map((racer) =>
        <li key={racer.id}><strong>{racer.name}</strong><span>{racer.dnf ? t(lang, 'grDnf') : `${((racer.finishedAt ?? 0) / 1000).toFixed(2)}s`}</span></li>)}</ol>
    </div> : <div className="gr-grid" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {racers.map((racer) => <DriverView key={racer.id} racer={racer} view={view} language={lang} theme={theme} />)}
      {(view.stage === 'countdown' || view.raceMs < 1000) && <div className="gr-countdown" aria-live="polite">
        {view.stage === 'countdown' ? Math.ceil(view.countdownMs / 1000) : t(lang, 'grGo')}
      </div>}
    </div>}
  </div>;
}
