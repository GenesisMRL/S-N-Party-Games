import { createContext, useContext, useEffect, useMemo, useState } from 'react';

export const PauseContext = createContext(false);

/**
 * Turns the server's relative "ends in" time into a live countdown.
 * Returns milliseconds remaining, or null when there is no active timer.
 */
export function useCountdown(endsInMs: number | null): number | null {
  const paused = useContext(PauseContext);
  // Anchor to the local clock when the server's relative value arrives, so client and server clocks never need to match.
  const endAt = useMemo(() => (endsInMs === null ? null : Date.now() + endsInMs), [endsInMs, paused]);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (endAt === null || paused) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [endAt, paused]);

  return paused ? endsInMs : endAt === null ? null : Math.max(0, endAt - now);
}
