import { useEffect, useRef, useState } from 'react';
import {
  TOWER_CELL, TOWER_GRAVITY, TOWER_HEIGHT, TOWER_TEAM_COLORS, TOWER_TEAM_SYMBOLS, TOWER_WIDTH, t, towerShotSpeed, type Language, type Player, type RoomTheme, type TowerView,
} from '@sn-party-games/shared';
import { Character, paintCharacter } from './Character';
import { fitTowerCamera } from './tower-camera';
import type { mountTowerDiorama } from './tower-diorama';
import './tower-blasters.css';

const width = TOWER_WIDTH * TOWER_CELL;
const height = TOWER_HEIGHT * TOWER_CELL;
type Point = { x: number; y: number };

function isSolid(terrain: string, x: number, y: number) {
  if (x < 0 || x >= width || y < 0 || y >= height) return false;
  const index = Math.floor(y / TOWER_CELL) * TOWER_WIDTH + Math.floor(x / TOWER_CELL);
  return Boolean(terrain.charCodeAt(index >> 3) & (1 << (index & 7)));
}

function shotPreview(view: TowerView, player: Point & { id: string }, terrain: string): Point[] {
  const angle = view.aim.angle * Math.PI / 180;
  const speed = towerShotSpeed(view.aim.power);
  const points: Point[] = [];
  for (let i = 1; i <= 800; i++) {
    const time = i / 100;
    const travel = 18 + speed * time;
    const point = { x: player.x + Math.cos(angle) * travel, y: player.y - Math.sin(angle) * travel + TOWER_GRAVITY / 2 * time * time };
    if (point.x < 0 || point.x >= width || point.y >= height) {
      points.push({ x: Math.max(0, Math.min(width, point.x)), y: Math.min(height, point.y) });
      break;
    }
    if (isSolid(terrain, point.x, point.y) || view.players.some((other) =>
      other.alive && (other.id !== player.id || time > .35) && Math.hypot(other.x - point.x, other.y - point.y) < 12)) {
      points.push(point);
      break;
    }
    if (i % 8 === 0) points.push(point);
  }
  return points;
}

export function TowerBlastersTv({ view, players, language: lang, theme }: { view: TowerView; players: Player[]; language: Language; theme: RoomTheme }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const relief = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<ReturnType<typeof mountTowerDiorama>>(null);
  const [sceneReady, setSceneReady] = useState(false);
  const ground = useRef<{ key: string; layer: HTMLCanvasElement } | null>(null);
  useEffect(() => {
    const target = relief.current;
    if (!target) return;
    let active = true;
    const dispose = () => {
      renderer.current?.dispose();
      renderer.current = null;
    };
    const lost = (event: Event) => {
      event.preventDefault();
      // Discard GPU caches while the context is lost, before valid handles can be created again.
      dispose();
      setSceneReady(false);
    };
    const start = () => {
      void import('./tower-diorama').then(({ mountTowerDiorama }) => {
        if (!active || renderer.current) return;
        renderer.current = mountTowerDiorama(target);
        setSceneReady(true);
      }).catch((error: unknown) => console.warn('Tower Blasters 3D could not load; using the 2D battlefield.', error));
    };
    target.addEventListener('webglcontextlost', lost);
    target.addEventListener('webglcontextrestored', start);
    start();
    return () => {
      active = false;
      target.removeEventListener('webglcontextlost', lost);
      target.removeEventListener('webglcontextrestored', start);
      dispose();
    };
  }, []);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const night = theme === 'night';
    const terrain = atob(view.terrain);
    const active = view.players.find((player) => player.id === view.activeId && player.alive);
    const path = active && view.stage === 'turn' ? shotPreview(view, active, terrain) : [];
    const subject = view.projectile ?? view.explosion;
    const aim = path.at(-1);
    const camera = fitTowerCamera(view.stage === 'finished' ? [] : [
      ...(active ? [active] : []),
      ...(subject ? [subject] : aim ? [aim, ...path.filter((_, i) => i % 4 === 0)] : []),
    ]);
    if (sceneReady) renderer.current?.draw(view, players, theme, terrain, camera);
    ctx.clearRect(0, 0, width, height);
    if (!sceneReady) {
      const sky = ctx.createLinearGradient(0, 0, 0, height);
      sky.addColorStop(0, night ? '#112644' : '#55aec9');
      sky.addColorStop(1, night ? '#427581' : '#fff1be');
      ctx.fillStyle = sky; ctx.fillRect(0, 0, width, height);
      const halo = ctx.createRadialGradient(width - 135, 95, 18, width - 135, 95, 94);
      halo.addColorStop(0, '#fff3c9ae'); halo.addColorStop(1, '#fff3c900');
      ctx.fillStyle = halo; ctx.fillRect(width - 229, 1, 188, 188);
      ctx.fillStyle = night ? '#f6edce' : '#ffe5a0';
      ctx.beginPath(); ctx.arc(width - 135, 95, night ? 26 : 40, 0, Math.PI * 2); ctx.fill();
      if (night) {
        ctx.fillStyle = '#fff4d7b0';
        for (let i = 0; i < 42; i++) ctx.fillRect(i * 83 % width, (i * 43) % 200, i % 4 === 0 ? 2 : 1, 1);
      }
      for (let layer = 0; layer < 3; layer++) {
        ctx.fillStyle = night ? ['#426581', '#315564', '#244957'][layer] : ['#a1c9bf', '#7fb9af', '#4b9185'][layer];
        ctx.beginPath(); ctx.moveTo(0, height);
        for (let x = 0; x <= width + 18; x += 18) {
          const px = x + camera.x * (.08 + layer * .08);
          ctx.lineTo(x, height * (.42 + layer * .13) + Math.cos(px * .011 + layer * 3) * 34 + Math.sin(px * .025) * 18);
        }
        ctx.lineTo(width, height); ctx.closePath(); ctx.fill();
      }
      const terrainKey = `${theme}:${view.terrain}`;
      if (ground.current?.key !== terrainKey) {
        const layer = document.createElement('canvas');
        layer.width = width; layer.height = height;
        const paint = layer.getContext('2d');
        if (!paint) throw new Error('Unable to paint the Tower Blasters terrain');
        const dirt = paint.createLinearGradient(0, 180, 0, height);
        dirt.addColorStop(0, night ? '#854f4e' : '#b47c53');
        dirt.addColorStop(1, night ? '#332c46' : '#503743');
        for (let y = 0; y < TOWER_HEIGHT; y++) {
          for (let x = 0; x < TOWER_WIDTH; x++) {
            const px = x * TOWER_CELL, py = y * TOWER_CELL;
            if (!isSolid(terrain, px, py)) continue;
            const surface = !isSolid(terrain, px, py - 1);
            const fleck = (x * 7 + y * 11) % 17;
            paint.fillStyle = dirt;
            paint.fillRect(px, py, TOWER_CELL, TOWER_CELL);
            paint.fillStyle = (y + Math.floor(2 * Math.sin(x * .13))) % 9 < 3 ? '#e6ae792c' : '#2c1e3024';
            paint.fillRect(px, py, TOWER_CELL, TOWER_CELL);
            if (surface) {
              paint.fillStyle = night ? '#42745f' : '#518655';
              paint.fillRect(px, py, TOWER_CELL, 4);
              paint.fillStyle = night ? '#7cad85' : '#bed985';
              paint.fillRect(px, py, TOWER_CELL, 1);
              if (fleck < 4) paint.fillRect(px + 4, py - 3, 2, 4);
            } else if (fleck === 7) {
              paint.fillStyle = '#eed2ac77'; paint.fillRect(px + 1, py + 2, 3, 2);
            }
            if (!isSolid(terrain, px - 1, py)) {
              paint.fillStyle = '#281c3459'; paint.fillRect(px, py + 1, 2, TOWER_CELL - 1);
            }
          }
        }
        ground.current = { key: terrainKey, layer };
      }
    }
    ctx.save();
    ctx.scale(camera.scale, camera.scale);
    ctx.translate(-camera.x, -camera.y);
    if (!sceneReady && ground.current) ctx.drawImage(ground.current.layer, 0, 0);
    for (const coin of sceneReady ? [] : view.coins) {
      ctx.fillStyle = '#e9c95f';
      ctx.beginPath(); ctx.arc(coin.x, coin.y, 5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#915514'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = '#fff2a1'; ctx.fillRect(coin.x - 1, coin.y - 3, 2, 5);
    }
    ctx.fillStyle = '#fff4cdb0';
    for (const { x, y } of path) {
      ctx.beginPath(); ctx.arc(x, y, 2.4, 0, Math.PI * 2); ctx.fill();
    }
    if (aim) {
      ctx.strokeStyle = '#fff4cd'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(aim.x, aim.y, 9, 0, Math.PI * 2); ctx.stroke();
    }
    view.players.forEach((player, index) => {
      if (!player.alive) return;
      ctx.fillStyle = player.team === null ? TOWER_TEAM_COLORS[index % TOWER_TEAM_COLORS.length] : TOWER_TEAM_COLORS[player.team];
      ctx.beginPath(); ctx.ellipse(player.x, player.y + 7, 12, 3, 0, 0, Math.PI * 2); ctx.fill();
      if (!sceneReady) paintCharacter(ctx, player.x, player.y, 24, players.find((entry) => entry.id === player.id)?.character);
      if (!sceneReady && player.shield) { ctx.strokeStyle = '#91eaff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(player.x, player.y, 14, 0, Math.PI * 2); ctx.stroke(); }
      if (player.id === view.activeId && view.stage === 'turn') {
        ctx.fillStyle = '#ffe27b'; ctx.beginPath(); ctx.moveTo(player.x, player.y - 20);
        ctx.lineTo(player.x - 6, player.y - 30); ctx.lineTo(player.x + 6, player.y - 30); ctx.fill();
      }
      ctx.font = `bold ${15 / camera.scale}px sans-serif`; ctx.textAlign = 'center'; ctx.lineWidth = 3 / camera.scale;
      ctx.strokeStyle = '#17202a'; ctx.fillStyle = '#fff';
      const label = `${player.name} ${player.health}`;
      ctx.strokeText(label, player.x, player.y - 34); ctx.fillText(label, player.x, player.y - 34);
    });
    if (!sceneReady && view.projectile) {
      ctx.fillStyle = '#ffdb78';
      ctx.beginPath(); ctx.arc(view.projectile.x, view.projectile.y, 5, 0, Math.PI * 2); ctx.fill();
    }
    if (!sceneReady && view.explosion) {
      const burst = ctx.createRadialGradient(view.explosion.x, view.explosion.y, 1, view.explosion.x, view.explosion.y, view.explosion.radius);
      const alpha = view.explosion.remainingMs / 600;
      burst.addColorStop(0, `rgba(255, 245, 180, ${alpha})`);
      burst.addColorStop(.35, `rgba(255, 155, 67, ${alpha})`);
      burst.addColorStop(1, 'rgba(144, 53, 38, 0)');
      ctx.fillStyle = burst;
      ctx.beginPath(); ctx.arc(view.explosion.x, view.explosion.y, view.explosion.radius, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = `rgba(255, 235, 153, ${alpha * .65})`; ctx.lineWidth = 3; ctx.stroke();
    }
    ctx.restore();
  }, [view, players, theme, sceneReady]);
  const current = view.players.find((player) => player.id === view.activeId);
  const winners = view.players.filter((player) => view.winnerIds.includes(player.id)).map((player) => player.name).join(', ');
  return <div className="tb-tv">
    <header><strong>TOWER BLASTERS</strong><span>{view.stage === 'finished' ? t(lang, 'tbResults') :
      view.stage === 'turn' ? `${t(lang, 'tbTurn', { name: current?.name ?? '?' })} · ${(view.remainingMs / 1000).toFixed(1)}s` : t(lang, 'tbResolving')}</span></header>
    <div className={`tb-battlefield${sceneReady ? ' tb-relief-ready' : ''}`}>
      <canvas ref={relief} className="tb-relief" aria-hidden="true" />
      <canvas ref={canvas} width={width} height={height} aria-label="Tower Blasters battlefield" />
    </div>
    {view.stage === 'finished' && <h2>{winners ? t(lang, 'tbWinners', { names: winners }) : t(lang, 'tbDraw')}</h2>}
    <div className="tb-roster">{view.players.map((player, index) => <span key={player.id} className="character-name"
      style={{ borderColor: player.team === null ? TOWER_TEAM_COLORS[index % TOWER_TEAM_COLORS.length] : TOWER_TEAM_COLORS[player.team] }}>
      <Character player={players.find((entry) => entry.id === player.id)} />
      {player.team !== null && <span className="tb-team-symbol" style={{ color: TOWER_TEAM_COLORS[player.team] }}
        aria-label={t(lang, 'tbTeam', { number: player.team + 1 })}>{TOWER_TEAM_SYMBOLS[player.team]}</span>}
      <span className="tb-roster-name" title={player.name}>{player.name}</span>
      <span className="tb-roster-stats">{player.alive ? `${player.health} HP · ${player.coins}` : t(lang, 'tbOut')}</span>
    </span>)}</div>
  </div>;
}
