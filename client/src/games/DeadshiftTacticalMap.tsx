import { deadshiftGate, t, type DeadshiftView, type Language } from '@sn-party-games/shared';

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
      {view.map.obstacles?.filter(({ sectionId }) => view.openSections.includes(sectionId)).map((o) =>
        <rect key={`${o.x}:${o.y}`} x={o.x - o.width / 2} y={o.y - o.height / 2} width={o.width} height={o.height}
          fill={o.type === 'planter' ? '#546c4d' : '#596366'} stroke="#adb0a5" strokeWidth="2" />)}
      {sections.flatMap((side) => view.map.sections.filter((next) => !view.openSections.includes(next.id) && side.neighbors.includes(next.id)).map((next) => {
        const gate = deadshiftGate(side, next);
        return <circle key={`${side.id}:${next.id}`} cx={gate.x} cy={gate.y} r={dot * 1.5} fill="#f3bd68" stroke="#382d23" strokeWidth={dot / 3} />;
      }))}
      {view.explosions.map((blast) => <circle key={blast.id} cx={blast.x} cy={blast.y} r="126" fill="none" stroke="#db9559" strokeWidth={dot / 2} />)}
      {view.bullets.map((bullet) => <line key={bullet.id} x1={bullet.x} y1={bullet.y} x2={bullet.x - Math.cos(bullet.angle) * dot * 2}
        y2={bullet.y - Math.sin(bullet.angle) * dot * 2} stroke="#ffe49e" strokeWidth={dot / 4} />)}
      {view.impacts.map((impact) => <circle key={impact.id} cx={impact.x} cy={impact.y} r={dot * .75}
        opacity={impact.remainingMs / 450} fill={impact.kind === 'blood' ? '#b54e4c' : '#ffd283'} />)}
      {view.turrets.map((turret) => <rect key={turret.id} x={turret.x - dot} y={turret.y - dot} width={dot * 2} height={dot * 2} fill="#c6d8d1" />)}
      {view.enemies.map((enemy) => <circle key={enemy.id} cx={enemy.x} cy={enemy.y} r={dot * (enemy.type === 'brute' ? 1.8 : 1)} fill={enemy.type === 'runner' ? '#f6bc73' : '#f37f68'} />)}
      {view.players.filter((player) => player.connected).map((player) => <g key={player.id} transform={`translate(${player.x} ${player.y})`}>
        <circle r={dot * 1.4} fill={player.alive ? '#91e6f4' : '#778795'} stroke="#101c29" strokeWidth={dot / 3} />
        {player.alive && <path d={`M0 0h${dot * 2.45}`} transform={`rotate(${player.angle * 180 / Math.PI})`} stroke="#e0fbff" strokeWidth={dot / 2.2} />}
      </g>)}
    </svg>
  </section>;
}
