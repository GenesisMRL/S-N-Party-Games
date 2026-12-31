import { useEffect, useRef, useState, type PointerEvent } from 'react';
import './touch-controls.css';

const CENTER = { x: 0, y: 0 };

export function Thumbstick({ label, icon, axis = 'both', onChange }: {
  label: string; icon: string; axis?: 'horizontal' | 'both'; onChange: (x: number, y: number) => void;
}) {
  const [offset, setOffset] = useState(CENTER);
  const grip = useRef<{ id: number; x: number; y: number; radius: number } | null>(null);
  const element = useRef<HTMLDivElement>(null);
  const change = useRef(onChange);
  change.current = onChange;

  useEffect(() => {
    const reset = () => {
      const current = grip.current;
      if (!current) return;
      grip.current = null;
      if (element.current?.hasPointerCapture(current.id)) element.current.releasePointerCapture(current.id);
      setOffset(CENTER);
      change.current(0, 0);
    };
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', reset);
    return () => {
      window.removeEventListener('blur', reset);
      document.removeEventListener('visibilitychange', reset);
      if (grip.current) change.current(0, 0);
    };
  }, []);

  function move(event: PointerEvent<HTMLDivElement>) {
    const current = grip.current;
    if (current?.id !== event.pointerId) return;
    const x = (event.clientX - current.x) / current.radius;
    const y = axis === 'horizontal' ? 0 : (event.clientY - current.y) / current.radius;
    const distance = Math.hypot(x, y);
    const scale = Math.max(1, distance);
    setOffset({ x: x / scale, y: y / scale });
    const strength = Math.max(0, (Math.min(distance, 1) - .12) / .88);
    change.current(distance ? x / distance * strength : 0, distance ? y / distance * strength : 0);
  }

  function stop(event: PointerEvent<HTMLDivElement>) {
    if (grip.current?.id !== event.pointerId) return;
    grip.current = null;
    setOffset(CENTER);
    change.current(0, 0);
  }

  return <div className="thumbstick-wrap">
    <div ref={element} className="thumbstick" role="application" aria-label={label} onPointerDown={(event) => {
      if (grip.current || event.button !== 0) return;
      event.preventDefault();
      grip.current = { id: event.pointerId, x: event.clientX, y: event.clientY, radius: event.currentTarget.clientWidth * .28 };
      event.currentTarget.setPointerCapture(event.pointerId);
    }} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}>
      <div className="thumbstick-knob" style={{ transform: `translate(${offset.x * 62}%, ${offset.y * 62}%)` }} aria-hidden="true">{icon}</div>
    </div>
    <strong>{label}</strong>
  </div>;
}
