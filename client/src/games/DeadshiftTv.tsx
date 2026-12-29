import { useEffect, useRef } from 'react';
import { t, type DeadshiftView, type Language, type Player } from '@sn-party-games/shared';
import './deadshift.css';

const COLORS = ['#62d1e8', '#f4b65d', '#a8dd79', '#ed7e95', '#bd99ec', '#e9da75', '#75dbc1', '#f29267'];

export function DeadshiftTv({ view, players, language: lang }: { view: DeadshiftView; players: Player[]; language: Language }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const width = 1280;
    const height = 720;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#080b0c';
    ctx.fillRect(0, 0, width, height);
    const visible = view.players.filter((p) => p.connected);
    const xs = visible.map((p) => p.x);
    const ys = visible.map((p) => p.y);
    const minX = Math.min(...xs, view.map.spawn.x);
    const maxX = Math.max(...xs, view.map.spawn.x);
    const minY = Math.min(...ys, view.map.spawn.y);
    const maxY = Math.max(...ys, view.map.spawn.y);
    const scale = Math.min(width / Math.max(850, maxX - minX + 500), height / Math.max(650, maxY - minY + 500));
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(scale, scale);
    ctx.translate(-(minX + maxX) / 2, -(minY + maxY) / 2);

    for (const section of view.map.sections) {
      if (!view.openSections.includes(section.id)) continue;
      ctx.fillStyle = section.id === 'yard' ? '#30312a' : '#292d29';
      ctx.fillRect(section.x, section.y, section.width, section.height);
      ctx.fillStyle = '#252927';
      ctx.fillRect(section.x + section.width * 0.3, section.y, section.width * 0.4, section.height);
      ctx.strokeStyle = '#45473b';
      ctx.lineWidth = 2;
      for (let x = section.x + 100; x < section.x + section.width; x += 100) {
        ctx.beginPath(); ctx.moveTo(x, section.y); ctx.lineTo(x, section.y + section.height); ctx.stroke();
      }
      for (let y = section.y + 100; y < section.y + section.height; y += 100) {
        ctx.beginPath(); ctx.moveTo(section.x, y); ctx.lineTo(section.x + section.width, y); ctx.stroke();
      }
      ctx.setLineDash([35, 38]);
      ctx.strokeStyle = '#68634a';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(section.x + section.width / 2, section.y); ctx.lineTo(section.x + section.width / 2, section.y + section.height); ctx.stroke();
      ctx.setLineDash([]);
      for (let i = 0; i < 75; i++) {
        const x = section.x + ((i * 173 + section.id.length * 91) % section.width);
        const y = section.y + ((i * 317 + section.id.length * 43) % section.height);
        ctx.fillStyle = i % 9 === 0 ? '#593d32' : i % 3 === 0 ? '#363a30' : '#242622';
        ctx.beginPath(); ctx.ellipse(x, y, 4 + i % 10, 2 + i % 5, i, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#656758';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText(section.name.toUpperCase(), section.x + 30, section.y + 40);
    }

    for (const turret of view.turrets) {
      ctx.fillStyle = '#a7b6ac';
      ctx.fillRect(turret.x - 12, turret.y - 12, 24, 24);
      ctx.fillStyle = '#313f3d';
      ctx.fillRect(turret.x - 5, turret.y - 5, 10, 10);
    }
    for (const enemy of view.enemies) {
      const radius = enemy.type === 'brute' ? 27 : enemy.type === 'runner' ? 15 : 19;
      ctx.fillStyle = '#171a15';
      ctx.beginPath(); ctx.ellipse(enemy.x + 5, enemy.y + 8, radius * 1.15, radius * .75, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = enemy.type === 'brute' ? '#854847' : enemy.type === 'runner' ? '#9a7a5a' : '#66765d';
      ctx.beginPath(); ctx.arc(enemy.x, enemy.y, radius, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#a4a183';
      ctx.beginPath(); ctx.arc(enemy.x, enemy.y - radius * .2, radius * .42, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#a63d30';
      ctx.fillRect(enemy.x - radius * .25, enemy.y - radius * .25, 4, 3);
      ctx.fillRect(enemy.x + radius * .12, enemy.y - radius * .25, 4, 3);
      ctx.fillStyle = '#481e1e';
      ctx.fillRect(enemy.x - radius, enemy.y - radius - 9, radius * 2, 4);
      ctx.fillStyle = '#cf7655';
      ctx.fillRect(enemy.x - radius, enemy.y - radius - 9, radius * 2 * Math.max(0, enemy.health / enemy.maxHealth), 4);
    }
    ctx.fillStyle = '#ffe39a';
    for (const bullet of view.bullets) {
      ctx.beginPath(); ctx.arc(bullet.x, bullet.y, 4, 0, Math.PI * 2); ctx.fill();
    }
    for (const explosion of view.explosions) {
      ctx.fillStyle = `rgba(255, 142, 54, ${explosion.remainingMs / 700})`;
      ctx.beginPath(); ctx.arc(explosion.x, explosion.y, 150 * (1 - explosion.remainingMs / 800), 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffd183';
      ctx.lineWidth = 5;
      ctx.stroke();
    }
    view.players.forEach((player, index) => {
      if (!player.connected) return;
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(player.angle);
      ctx.fillStyle = '#111812';
      ctx.beginPath(); ctx.ellipse(4, 7, 18, 12, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = player.alive ? COLORS[index % COLORS.length] : '#665b5b';
      ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#303d35';
      ctx.fillRect(6, -4, 22, 8);
      ctx.fillStyle = '#c9c5aa';
      ctx.beginPath(); ctx.arc(-2, 0, 7, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.textAlign = 'center';
      ctx.font = 'bold 17px sans-serif';
      ctx.fillStyle = '#fff';
      ctx.fillText(`${players.find((p) => p.id === player.id)?.name ?? '?'}${player.alive ? '' : ' ☠'}`, player.x, player.y - 25);
      ctx.fillStyle = '#542929';
      ctx.fillRect(player.x - 20, player.y + 21, 40, 4);
      ctx.fillStyle = '#83cc8e';
      ctx.fillRect(player.x - 20, player.y + 21, 40 * player.health / 100, 4);
    });
    ctx.restore();
  }, [view, players]);

  return (
    <div className="ds-tv">
      <header className="ds-tv-header">
        <strong>DEADSHIFT <span> / {view.team}</span></strong>
        <span>{view.stage === 'break' ? t(lang, 'dsBreak', { seconds: Math.ceil(view.breakMs / 1000) }) : t(lang, 'dsRound', { round: view.round })}</span>
        <span>{t(lang, 'dsKilled', { kills: view.kills })}</span>
      </header>
      {view.stage !== 'finished' && <canvas ref={canvas} width={1280} height={720} className="ds-arena" aria-label="DeadShift arena" />}
      <div className="ds-tv-players">
        {view.players.filter((p) => p.connected).map((player, index) => (
          <span key={player.id} style={{ borderColor: COLORS[index % COLORS.length] }}>
            {players.find((p) => p.id === player.id)?.name}: ${player.money} · {Math.ceil(player.health)} HP
          </span>
        ))}
      </div>
      {view.stage === 'finished' && (
        <div className="ds-result">
          <h1>{t(lang, 'dsWiped')}</h1>
          <p>{t(lang, 'dsSurvived', { rounds: view.roundsSurvived })} · {t(lang, 'dsKilled', { kills: view.kills })}</p>
          <h2>{t(lang, 'dsLeaderboard')}</h2>
          {view.leaderboardError && <p className="error">{view.leaderboardError}</p>}
          {!view.leaderboard.length && <p>{t(lang, 'dsNoScores')}</p>}
          <ol>{view.leaderboard.slice(0, 10).map((entry, index) => (
            <li key={index}><b>{entry.team}</b> · {entry.map} · {t(lang, 'dsSurvived', { rounds: entry.rounds })} · {t(lang, 'dsKilled', { kills: entry.kills })}</li>
          ))}</ol>
        </div>
      )}
      {view.stage !== 'finished' && view.leaderboardError && <p className="error">{view.leaderboardError}</p>}
    </div>
  );
}
