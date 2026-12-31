import { useState, type PointerEvent } from 'react';
import { DOODLE_CANVAS_SIZE, type DoodleStroke } from '@sn-party-games/shared';

// The server accepts at most 400 numbers (200 points) per stroke, and rejects strokes shorter than one segment.
const MAX_POINTS = 200;
const MIN_STEP = 8;
const MIN_NUMBERS = 4;

interface Props {
  strokes: DoodleStroke[];
  /** A line the player has drawn but not sent yet. */
  draft?: number[] | null;
  interactive?: boolean;
  tool?: 'draw' | 'erase';
  onStroke?: (points: number[]) => void;
}

function toPoints(flat: number[]): string {
  const pairs: string[] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) pairs.push(`${flat[i]},${flat[i + 1]}`);
  return pairs.join(' ');
}

export function DoodleBoard({ strokes, draft = null, interactive = false, tool = 'draw', onStroke }: Props) {
  const [live, setLive] = useState<number[] | null>(null);

  const toCanvas = (event: PointerEvent<SVGSVGElement>): [number, number] => {
    const rect = event.currentTarget.getBoundingClientRect();
    const clamp = (value: number) => Math.min(DOODLE_CANVAS_SIZE, Math.max(0, Math.round(value)));
    return [
      clamp(((event.clientX - rect.left) / rect.width) * DOODLE_CANVAS_SIZE),
      clamp(((event.clientY - rect.top) / rect.height) * DOODLE_CANVAS_SIZE),
    ];
  };

  const handleDown = (event: PointerEvent<SVGSVGElement>) => {
    if (!interactive) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const [x, y] = toCanvas(event);
    setLive([x, y]);
  };

  const handleMove = (event: PointerEvent<SVGSVGElement>) => {
    if (!live || live.length >= MAX_POINTS * 2) return;
    const [x, y] = toCanvas(event);
    const dx = x - live[live.length - 2];
    const dy = y - live[live.length - 1];
    if (dx * dx + dy * dy < MIN_STEP * MIN_STEP) return;
    setLive([...live, x, y]);
  };

  const handleUp = () => {
    if (!live) return;
    setLive(null);
    if (live.length >= MIN_NUMBERS) onStroke?.(live);
  };

  return (
    <svg
      className={`dd-board ${interactive ? 'interactive' : ''}`}
      viewBox={`0 0 ${DOODLE_CANVAS_SIZE} ${DOODLE_CANVAS_SIZE}`}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
    >
      <rect className="dd-paper" width={DOODLE_CANVAS_SIZE} height={DOODLE_CANVAS_SIZE} />
      {strokes.map((stroke, i) => (
        <polyline key={i} className={stroke.tool === 'erase' ? 'eraser' : undefined} points={toPoints(stroke.points)} />
      ))}
      {draft && <polyline className="draft" points={toPoints(draft)} />}
      {live && <polyline className={tool === 'erase' ? 'eraser' : 'draft'} points={toPoints(live)} />}
      <image className="dd-paper-grain" href="/textures/grain.svg" width={DOODLE_CANVAS_SIZE} height={DOODLE_CANVAS_SIZE} />
    </svg>
  );
}
