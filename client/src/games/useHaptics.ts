import { useEffect, useRef } from 'react';
import type { DoodlePrivateView, ParanormalPrivateView, RoomState } from '@sn-party-games/shared';

const PATTERNS = {
  tap: 25,
  turn: [70, 50, 70],
  hit: 40,
  down: [160, 60, 220],
  good: [30, 40, 30],
  bad: [90, 50, 90],
} satisfies Record<string, number | number[]>;

export type HapticPattern = keyof typeof PATTERNS;

/** Vibrates the phone where supported. Silently does nothing on iOS Safari and desktop browsers. */
export function haptic(pattern: HapticPattern): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  if (document.visibilityState !== 'visible') return;
  try {
    navigator.vibrate(PATTERNS[pattern]);
  } catch {
    // Some browsers throw before the first user gesture.
  }
}

interface HapticState {
  game: string | null;
  myTowerTurn: boolean;
  paranormalAct: string | null;
  doodleTurn: string | null;
  triviaQuestion: string | null;
  triviaReveal: string | null;
  reaction: string | null;
  health: number | null;
  alive: boolean | null;
  spinning: boolean;
}

function capture(room: RoomState, playerId: string, paranormal: ParanormalPrivateView | null, doodle: DoodlePrivateView | null): HapticState {
  const trivia = room.game;
  const racer = room.reactionRace?.racers.find((entry) => entry.id === playerId);
  const survivor = room.deadshift?.players.find((entry) => entry.id === playerId);
  return {
    game: room.phase === 'playing' ? room.selectedGameId : null,
    myTowerTurn: room.tower?.activeId === playerId && room.tower.stage === 'turn',
    paranormalAct: paranormal?.canAct ? `${room.paranormal?.stage}` : null,
    doodleTurn: doodle && (doodle.role === 'drawer' || doodle.role === 'artist') ? `${room.doodle?.stage}:${room.doodle?.drawerId}` : null,
    triviaQuestion: trivia?.stage === 'question' ? `${trivia.act}:${trivia.questionNumber}` : null,
    triviaReveal: trivia?.stage === 'reveal' && trivia.reveal ? `${trivia.act}:${trivia.questionNumber}:${trivia.reveal.correctIds.includes(playerId)}` : null,
    reaction: racer && racer.status !== 'waiting' ? `${room.reactionRace?.round}:${racer.status}` : null,
    health: survivor?.health ?? null,
    alive: survivor?.alive ?? null,
    spinning: room.gunrunners?.racers.find((entry) => entry.id === playerId)?.spinning ?? false,
  };
}

/** The strongest buzz warranted by the change between two states, if any. */
export function hapticFor(before: HapticState, after: HapticState): HapticPattern | null {
  if (before.alive && after.alive === false) return 'down';
  if (after.game && after.game !== before.game) return 'turn';
  if (after.myTowerTurn && !before.myTowerTurn) return 'turn';
  if (after.paranormalAct && after.paranormalAct !== before.paranormalAct) return 'turn';
  if (after.doodleTurn && after.doodleTurn !== before.doodleTurn) return 'turn';
  if (after.triviaReveal && after.triviaReveal !== before.triviaReveal) return after.triviaReveal.endsWith('true') ? 'good' : 'bad';
  if (after.reaction && after.reaction !== before.reaction) return after.reaction.endsWith('reacted') ? 'good' : 'bad';
  if (after.alive && before.alive === false) return 'good';
  // Bucketed so steady damage buzzes in pulses rather than every tick.
  if (before.health !== null && after.health !== null && Math.ceil(after.health / 20) < Math.ceil(before.health / 20)) return 'hit';
  if (after.spinning && !before.spinning) return 'hit';
  if (after.triviaQuestion && after.triviaQuestion !== before.triviaQuestion) return 'tap';
  return null;
}

/** Buzzes the phone for turns, hits and results. The first render only records the current state. */
export function useControllerHaptics(room: RoomState | null, playerId: string | null, paranormal: ParanormalPrivateView | null, doodle: DoodlePrivateView | null) {
  const previous = useRef<HapticState | null>(null);
  useEffect(() => {
    if (!room || !playerId) {
      previous.current = null;
      return;
    }
    const next = capture(room, playerId, paranormal, doodle);
    const pattern = previous.current && !room.paused ? hapticFor(previous.current, next) : null;
    previous.current = next;
    if (pattern) haptic(pattern);
  }, [room, playerId, paranormal, doodle]);
}
