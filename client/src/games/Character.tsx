import { PLAYER_COLORS, PLAYER_MARKS, playerColorIndex, playerMarkIndex, type Player, type PlayerMark } from '@sn-party-games/shared';

const MARK_PATHS: Record<PlayerMark, string> = {
  circle: 'M0-3a3 3 0 1 0 0 6a3 3 0 1 0 0-6z',
  triangle: 'M0-3.4L3.2 2.6H-3.2z',
  square: 'M-2.7-2.7h5.4v5.4h-5.4z',
  diamond: 'M0-3.6L3.6 0L0 3.6L-3.6 0z',
  star: 'M0-3.6l1 2.3 2.5.2-1.9 1.6.6 2.5L0 1.6l-2.2 1.4.6-2.5L-3.5-1.1l2.5-.2z',
  plus: 'M-1-3.4h2v2.4h2.4v2H1v2.4h-2V1h-2.4v-2H-1z',
  hexagon: 'M-1.7-3h3.4L3.4 0L1.7 3h-3.4L-3.4 0z',
  ring: 'M0-3.4a3.4 3.4 0 1 0 0 6.8a3.4 3.4 0 1 0 0-6.8zM0-1.6a1.6 1.6 0 1 1 0 3.2a1.6 1.6 0 1 1 0-3.2z',
};

export function characterLook(seed = 0) {
  const outfits = PLAYER_COLORS;
  const skins = ['#f0c099', '#cf9166', '#a16b51', '#704638', '#d4a080', '#f7d8b6'];
  const gear = (seed >>> 12) % 3;
  return {
    outfit: outfits[playerColorIndex(seed)] as string,
    mark: PLAYER_MARKS[playerMarkIndex(seed)],
    skin: skins[(seed >>> 3) % skins.length],
    trim: ['#30282b', '#5a3d2c', '#d3b077', '#25404a'][(seed >>> 8) % 4],
    gear,
  };
}

export function Character({ player, className = '' }: { player: Player | undefined; className?: string }) {
  if (!player) return null;
  const { outfit, skin, trim, gear, mark } = characterLook(player.character);
  return <svg className={`player-character ${className}`} viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
    <rect x="1" y="1" width="30" height="30" rx="8" fill="#172c35" stroke={outfit} strokeWidth="2" />
    <path d="M5 30v-4q0-5 8-6h6q8 1 8 6v4z" fill={outfit} />
    <path d="M12 30v-8l4 4 4-4v8" fill="#182c35" opacity=".5" />
    <rect x="8" y="7" width="16" height="15" rx="6" fill={skin} />
    <path d={gear === 0 ? 'M7 14V9q1-6 10-6 7 0 8 8l-10-1-4 4z' : gear === 1 ?
      'M6 12v-2q1-7 10-7t10 7v2z' : 'M7 12V8q3-5 9-5t9 5v4l-3-3H10z'} fill={trim} />
    {gear === 1 && <path d="M9 10h16" stroke={outfit} strokeWidth="2" />}
    {gear === 2 ? <rect x="9" y="13" width="14" height="4" rx="2" fill="#183841" /> :
      <path d="M12 15h1m6 0h1" stroke="#26252b" strokeWidth="2" strokeLinecap="round" />}
    <path d="M14 19h4" stroke="#462f2c" strokeLinecap="round" />
    <g className="player-mark" transform="translate(26.5 26.5)">
      <circle r="5" fill="#101c24" stroke={outfit} strokeWidth="1.2" />
      <path d={MARK_PATHS[mark]} fill="#fff" fillRule="evenodd" />
    </g>
  </svg>;
}

export function paintCharacter(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, seed?: number) {
  const { outfit, skin, trim, gear } = characterLook(seed);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 32, size / 32);
  ctx.strokeStyle = '#172831';
  ctx.lineWidth = 2;
  ctx.fillStyle = outfit;
  ctx.beginPath(); ctx.roundRect(-10, -1, 20, 13, 5); ctx.fill(); ctx.stroke();
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.roundRect(-8, -15, 16, 16, 5); ctx.fill(); ctx.stroke();
  ctx.fillStyle = trim;
  ctx.beginPath(); ctx.roundRect(-9, -17, 18, gear === 0 ? 8 : 10, [5, 5, 1, 1]); ctx.fill();
  ctx.fillStyle = '#172831';
  if (gear === 2) ctx.fillRect(-6, -8, 12, 4);
  else { ctx.fillRect(-4, -7, 2, 2); ctx.fillRect(2, -7, 2, 2); }
  ctx.restore();
}
