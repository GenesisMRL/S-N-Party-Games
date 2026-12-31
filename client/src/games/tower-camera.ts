import { TOWER_CELL, TOWER_HEIGHT, TOWER_WIDTH } from '@sn-party-games/shared';

export function fitTowerCamera(points: { x: number; y: number }[]) {
  if (!points.length) return { x: 0, y: 0, scale: 1 };
  const width = TOWER_WIDTH * TOWER_CELL, height = TOWER_HEIGHT * TOWER_CELL;
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
  const scale = Math.min(2.6, width / (right - left + 210), height / (bottom - top + 155));
  const centerX = (left + right - width / scale) / 2;
  return {
    x: scale < 1 ? centerX : Math.max(0, Math.min(width - width / scale, centerX)),
    y: Math.min(height - height / scale, (top + bottom - height / scale) / 2),
    scale,
  };
}
