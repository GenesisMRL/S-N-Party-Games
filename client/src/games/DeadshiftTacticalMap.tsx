import { t, type DeadshiftView, type Language } from '@sn-party-games/shared';

export function DeadshiftTacticalMap({ view, language }: { view: DeadshiftView; language: Language }) {
  const sections = view.map.sections.filter((section) => view.openSections.includes(section.id));
  const left = Math.min(...sections.map((s) => s.x)) - 40;
  const top = Math.min(...sections.map((s) => s.y)) - 40;
  const width = Math.max(...sections.map((s) => s.x + s.width)) - left + 40;
  const height = Math.max(...sections.map((s) => s.y + s.height)) - top + 40;
  const dot = Math.max(width, height) / 98;
  return <section className="ds-tactical">
    <p role="status">{t(language, 'dsTacticalFallback')}</p>
    <svg className="ds-arena" viewBox={`${left} ${top} ${width} ${height}`} role="img" aria-label={t(language, 'dsTacticalMap')}>
      {sections.map((section) => <g key={section.id}>
        <rect x={section.x} y={section.y} width={section.width} height={section.height} fill="#343f45" stroke="#75847f" strokeWidth="5" />
        <path d={`M${section.x} ${section.y + section.height / 2}h${section.width}M${section.x + section.width / 2} ${section.y}v${section.height}`} stroke="#242b2e" strokeWidth="118" />
      </g>)}
      {view.explosions.map((blast) => <circle key={blast.id} cx={blast.x} cy={blast.y} r="126" fill="none" stroke="#db9559" strokeWidth={dot / 2} />)}
      {view.bullets.map((bullet) => <circle key={bullet.id} cx={bullet.x} cy={bullet.y} r={dot / 3} fill="#ffe49e" />)}
      {view.turrets.map((turret) => <rect key={turret.id} x={turret.x - dot} y={turret.y - dot} width={dot * 2} height={dot * 2} fill="#c6d8d1" />)}
      {view.enemies.map((enemy) => <circle key={enemy.id} cx={enemy.x} cy={enemy.y} r={dot * (enemy.type === 'brute' ? 1.8 : 1)} fill={enemy.type === 'runner' ? '#f6bc73' : '#f37f68'} />)}
      {view.players.filter((player) => player.connected).map((player) => <g key={player.id} transform={`translate(${player.x} ${player.y})`}>
        <circle r={dot * 1.4} fill={player.alive ? '#91e6f4' : '#778795'} stroke="#101c29" strokeWidth={dot / 3} />
        {player.alive && <path d={`M0 0h${dot * 2.45}`} transform={`rotate(${player.angle * 180 / Math.PI})`} stroke="#e0fbff" strokeWidth={dot / 2.2} />}
      </g>)}
    </svg>
  </section>;
}
