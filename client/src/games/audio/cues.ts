import type { DoodleDuelView, ParanormalView } from '@sn-party-games/shared';
import { villageCue } from '../paranormal-cues';

/** `light|stage|night|voteRound|loss|winner` — compact so GameAudio can diff it against the previous cue. */
export function paranormalAudioCue(view: Pick<ParanormalView, 'stage' | 'night' | 'announcement' | 'voteRound' | 'winner'>) {
  const { light, loss } = villageCue(view);
  return [light, view.stage, view.night, view.voteRound, loss ?? '', view.winner ?? ''].join('|');
}

/** `stage|round|lap|correctGuesses|ejected|winner`. */
export function doodleAudioCue(view: Pick<DoodleDuelView, 'stage' | 'round' | 'lap' | 'guesses' | 'ejected' | 'winner'>) {
  const correct = view.guesses.filter((guess) => guess.correct).length;
  const ejected = view.ejected ? `${view.ejected.playerId}:${view.ejected.wasImpostor ? 1 : 0}` : '';
  return [view.stage, view.round, view.lap, correct, ejected, view.winner ?? ''].join('|');
}

export function parseParanormalCue(cue: string) {
  const [light = '', stage = '', night = '', voteRound = '', loss = '', winner = ''] = cue.split('|');
  return { light, stage, night, voteRound, loss, winner };
}

export function parseDoodleCue(cue: string) {
  const [stage = '', round = '', lap = '', correct = '0', ejected = '', winner = ''] = cue.split('|');
  return { stage, round, lap, correct: Number(correct) || 0, ejected, winner };
}
