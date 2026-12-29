import { useEffect, useMemo, useState } from 'react';

/**
 * Turns the server's relative "ends in" time into a live countdown.
 * Returns milliseconds remaining, or null when there is no active timer.
 */
export function useCountdown(endsInMs: number | null): number | null {
  // Anchor to the local clock when the server's relative value arrives, so client and server clocks never need to match.
  const endAt = useMemo(() => (endsInMs === null ? null : Date.now() + endsInMs), [endsInMs]);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (endAt === null) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [endAt]);

  return endAt === null ? null : Math.max(0, endAt - now);
}
