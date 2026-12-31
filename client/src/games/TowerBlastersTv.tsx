import { useEffect, useRef } from 'react';
import {
  TOWER_CELL, TOWER_GRAVITY, TOWER_HEIGHT, TOWER_TEAM_COLORS, TOWER_WIDTH, t, towerShotSpeed, type Language, type RoomTheme, type TowerView,
} from '@sn-party-games/shared';
import './tower-blasters.css';

export function TowerBlastersTv({ view, language: lang, theme }: { view: TowerView; language: Language; theme: RoomTheme }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const width = TOWER_WIDTH * TOWER_CELL;
    const height = TOWER_HEIGHT * TOWER_CELL;
    const night = theme === 'night';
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
    for (let layer = 0; layer < 2; layer++) {
      ctx.fillStyle = night ? ['#315564', '#244957'][layer] : ['#7fb9af', '#4b9185'][layer];
      ctx.beginPath(); ctx.moveTo(0, height);
      for (let x = 0; x <= width + 18; x += 18) {
        ctx.lineTo(x, height * (.53 + layer * .12) + Math.cos(x * .011 + layer * 3) * 31 + Math.sin(x * .025) * 15);
      }
      ctx.lineTo(width, height); ctx.closePath(); ctx.fill();
    }
    const terrain = atob(view.terrain);
    for (let y = 0; y < TOWER_HEIGHT; y++) {
      for (let x = 0; x < TOWER_WIDTH; x++) {
        const index = y * TOWER_WIDTH + x;
        if (!(terrain.charCodeAt(index >> 3) & (1 << (index & 7)))) continue;
        const above = index - TOWER_WIDTH;
        const surface = y === 0 || !(terrain.charCodeAt(above >> 3) & (1 << (above & 7)));
        const px = x * TOWER_CELL, py = y * TOWER_CELL;
        const fleck = (x * 7 + y * 11) % 17;
        ctx.fillStyle = fleck < 3 ? '#9a7155' : (y + Math.floor(x / 8)) % 10 < 3 ? '#78513e' : '#866047';
        ctx.fillRect(px, py, TOWER_CELL, TOWER_CELL);
        if (surface) {
          ctx.fillStyle = night ? '#4a896d' : '#73ae63';
          ctx.fillRect(px, py, TOWER_CELL, Math.min(4, TOWER_CELL));
          ctx.fillStyle = night ? '#76b38b' : '#b5d17b';
          ctx.fillRect(px, py, TOWER_CELL, 1);
        } else if (fleck === 7) {
          ctx.fillStyle = '#d9ad7e66'; ctx.fillRect(px + 1, py + 1, 2, 1);
        }
      }
    }
    for (const coin of view.coins) {
      ctx.fillStyle = '#e9c95f';
      ctx.beginPath(); ctx.arc(coin.x, coin.y, 5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#915514'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = '#fff2a1'; ctx.fillRect(coin.x - 1, coin.y - 3, 2, 5);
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
      ctx.strokeStyle = '#23353d'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#fbf3d9'; ctx.fillRect(player.x - 5, player.y - 4, 10, 4);
      ctx.fillStyle = '#263841'; ctx.fillRect(player.x - 2, player.y - 4, 2, 3); ctx.fillRect(player.x + 2, player.y - 4, 2, 3);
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
  }, [view, theme]);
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
