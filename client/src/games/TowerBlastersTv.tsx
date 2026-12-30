import { useEffect, useRef } from 'react';
import {
  TOWER_CELL, TOWER_GRAVITY, TOWER_HEIGHT, TOWER_TEAM_COLORS, TOWER_WIDTH, t, towerShotSpeed, type Language, type TowerView,
} from '@sn-party-games/shared';
import './tower-blasters.css';

export function TowerBlastersTv({ view, language: lang }: { view: TowerView; language: Language }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const width = TOWER_WIDTH * TOWER_CELL;
    const height = TOWER_HEIGHT * TOWER_CELL;
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#183652'); sky.addColorStop(1, '#e1a777');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#d9c3a0';
    ctx.beginPath(); ctx.arc(width - 135, 95, 48, 0, Math.PI * 2); ctx.fill();
    const terrain = atob(view.terrain);
    for (let y = 0; y < TOWER_HEIGHT; y++) {
      for (let x = 0; x < TOWER_WIDTH; x++) {
        const index = y * TOWER_WIDTH + x;
        if (!(terrain.charCodeAt(index >> 3) & (1 << (index & 7)))) continue;
        const above = index - TOWER_WIDTH;
        const surface = y === 0 || !(terrain.charCodeAt(above >> 3) & (1 << (above & 7)));
        ctx.fillStyle = surface ? '#8bb46b' : (x * 7 + y * 11) % 17 === 0 ? '#946b4f' : '#70513e';
        ctx.fillRect(x * TOWER_CELL, y * TOWER_CELL, TOWER_CELL, TOWER_CELL);
      }
    }
    ctx.fillStyle = '#e9c95f';
    for (const coin of view.coins) {
      ctx.beginPath(); ctx.arc(coin.x, coin.y, 5, 0, Math.PI * 2); ctx.fill();
    }
    const active = view.players.find((player) => player.id === view.activeId);
    if (active && view.stage === 'turn' && active.alive) {
      const angle = view.aim.angle * Math.PI / 180;
      const speed = towerShotSpeed(view.aim.power);
      ctx.fillStyle = '#fff4cd';
      for (let i = 1; i <= 8; i++) {
        const time = i * .12;
        const x = active.x + Math.cos(angle) * (18 + speed * time);
        const y = active.y - Math.sin(angle) * (18 + speed * time) + TOWER_GRAVITY / 2 * time * time;
        ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill();
      }
    }
    view.players.forEach((player, index) => {
      if (!player.alive) return;
      ctx.fillStyle = player.team === null ? TOWER_TEAM_COLORS[index % TOWER_TEAM_COLORS.length] : TOWER_TEAM_COLORS[player.team];
      ctx.beginPath(); ctx.arc(player.x, player.y, 9, 0, Math.PI * 2); ctx.fill();
      if (player.shield) { ctx.strokeStyle = '#91eaff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(player.x, player.y, 14, 0, Math.PI * 2); ctx.stroke(); }
      if (player.id === view.activeId && view.stage === 'turn') {
        ctx.fillStyle = '#ffe27b'; ctx.beginPath(); ctx.moveTo(player.x, player.y - 20);
        ctx.lineTo(player.x - 6, player.y - 30); ctx.lineTo(player.x + 6, player.y - 30); ctx.fill();
      }
      ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3;
      ctx.strokeStyle = '#17202a'; ctx.fillStyle = '#fff';
      const label = `${player.name} ${player.health}`;
      ctx.strokeText(label, player.x, player.y - 34); ctx.fillText(label, player.x, player.y - 34);
    });
    if (view.projectile) {
      ctx.fillStyle = '#ffdb78';
      ctx.beginPath(); ctx.arc(view.projectile.x, view.projectile.y, 5, 0, Math.PI * 2); ctx.fill();
    }
    if (view.explosion) {
      ctx.fillStyle = `rgba(255, 164, 60, ${view.explosion.remainingMs / 900})`;
      ctx.beginPath(); ctx.arc(view.explosion.x, view.explosion.y, view.explosion.radius, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffec9e'; ctx.lineWidth = 3; ctx.stroke();
    }
  }, [view]);
  const current = view.players.find((player) => player.id === view.activeId);
  const winners = view.players.filter((player) => view.winnerIds.includes(player.id)).map((player) => player.name).join(', ');
  return <div className="tb-tv">
    <header><strong>TOWER BLASTERS</strong><span>{view.stage === 'finished' ? t(lang, 'tbResults') :
      view.stage === 'turn' ? `${t(lang, 'tbTurn', { name: current?.name ?? '?' })} · ${(view.remainingMs / 1000).toFixed(1)}s` : t(lang, 'tbResolving')}</span></header>
    <canvas ref={canvas} width={TOWER_WIDTH * TOWER_CELL} height={TOWER_HEIGHT * TOWER_CELL} aria-label="Tower Blasters battlefield" />
    {view.stage === 'finished' && <h2>{winners ? t(lang, 'tbWinners', { names: winners }) : t(lang, 'tbDraw')}</h2>}
    <div className="tb-roster">{view.players.map((player, index) => <span key={player.id}
      style={{ borderColor: player.team === null ? TOWER_TEAM_COLORS[index % TOWER_TEAM_COLORS.length] : TOWER_TEAM_COLORS[player.team] }}>
      {player.name} · {player.alive ? `${player.health} HP · ${player.coins}` : t(lang, 'tbOut')}
    </span>)}</div>
  </div>;
}
