import { t, type DoodleDuelView, type Language, type Player } from '@sn-party-games/shared';
import { useCountdown } from './useCountdown';
import { DoodleBoard } from './DoodleBoard';
import { Character } from './Character';
import './doodle.css';

interface Props {
  view: DoodleDuelView;
  players: Player[];
  language: Language;
}

export function DoodleTv({ view, players, language: lang }: Props) {
  const remaining = useCountdown(view.endsInMs);
  const seconds = remaining === null ? null : Math.ceil(remaining / 1000);
  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? t(lang, 'someone');
  const isFinished = view.stage === 'finished';

  const title = isFinished
    ? t(lang, 'gameOver')
    : view.phase === 1
      ? t(lang, 'doodleTitlePhase1')
      : t(lang, 'doodleTitlePhase2');

  const scoreRows = [...players].sort((a, b) => (view.scores[b.id] ?? 0) - (view.scores[a.id] ?? 0));

  return (
    <div className="dd">
      <div className="dd-bar">
        <span>
          {title}
          {!isFinished && view.phase === 1 && ` · ${t(lang, 'doodleRound', { round: view.round, total: view.totalRounds })}`}
        </span>
        {seconds !== null && <span className="timer">{seconds}</span>}
      </div>

      <div className="dd-main">
        <DoodleBoard strokes={view.strokes} />

        <aside className="dd-side">
          {view.stage === 'p1-pick' && view.drawerId && (
            <p className="dd-status">{t(lang, 'doodleChoosingWord', { name: nameOf(view.drawerId) })}</p>
          )}

          {view.stage === 'p1-draw' && (
            <>
              {view.drawerId && <p className="dd-status">{t(lang, 'doodleIsDrawing', { name: nameOf(view.drawerId) })}</p>}
              {view.hint && <p className="dd-hint">{t(lang, 'doodleWordHint', { hint: view.hint })}</p>}
              <GuessList view={view} nameOf={nameOf} />
            </>
          )}

          {view.stage === 'p1-reveal' && (
            <>
              <p className="dd-status">{t(lang, 'doodleRevealed', { word: view.revealedWord ?? '' })}</p>
              {view.firstCorrectId ? (
                <p className="dd-ok">{t(lang, 'doodleFirstGuess', { name: nameOf(view.firstCorrectId) })}</p>
              ) : (
                <p className="muted">{t(lang, 'doodleNoGuess')}</p>
              )}
            </>
          )}

          {view.phase === 2 && !isFinished && (
            <>
              <p className="dd-status">{t(lang, 'doodleLap', { lap: view.lap })}</p>
              <p className="muted">{t(lang, 'doodleImpostorCount', { count: view.impostorCount })}</p>
            </>
          )}

          {view.stage === 'p2-draw' && view.turnPlayerId && (
            <p className="dd-status">{t(lang, 'doodleTurnOf', { name: nameOf(view.turnPlayerId) })}</p>
          )}

          {view.stage === 'p2-discuss' && <p className="dd-status">{t(lang, 'doodleDiscuss')}</p>}

          {view.stage === 'p2-vote' && (
            <>
              <p className="dd-status">{t(lang, 'doodleVoteTv', { done: view.votedIds.length, total: view.activeIds.length })}</p>
              <p className="muted">{t(lang, 'doodleVoteTitle')}</p>
            </>
          )}

          {view.stage === 'p2-eject' && (
            <>
              {view.ejected ? (
                <p className={`dd-status ${view.ejected.wasImpostor ? 'impostor' : ''}`}>
                  {view.ejected.wasImpostor
                    ? t(lang, 'doodleEjectedImpostor', { name: nameOf(view.ejected.playerId) })
                    : t(lang, 'doodleEjectedInnocent', { name: nameOf(view.ejected.playerId) })}
                </p>
              ) : (
                <p className="dd-status">{t(lang, 'doodleNoEjection')}</p>
              )}
            </>
          )}

          {isFinished && (
            <>
              <p className="dd-status">{t(lang, view.winner === 'group' ? 'doodleWinGroup' : 'doodleWinImpostors')}</p>
              <p className="muted">{t(lang, 'doodleImpostorsWere', { names: view.impostorIds.map(nameOf).join(', ') })}</p>
              {view.revealedWord && <p className="dd-hint">{t(lang, 'doodleRevealed', { word: view.revealedWord })}</p>}
            </>
          )}
        </aside>
      </div>

      <div className="dd-scores">
        <strong>{t(lang, 'doodleScores')}</strong>
        {scoreRows.map((player) => (
          <span key={player.id} className={`chip ${view.ejectedIds.includes(player.id) ? 'out' : ''}`}>
            <span className="character-name"><Character player={player} />{player.name}</span> · {view.scores[player.id] ?? 0}
          </span>
        ))}
      </div>
    </div>
  );
}

function GuessList({ view, nameOf }: { view: DoodleDuelView; nameOf: (id: string) => string }) {
  if (view.guesses.length === 0) return null;
  return (
    <ul className="dd-guesses">
      {view.guesses.map((guess, i) => (
        <li key={i} className={guess.correct ? 'ok' : ''}>
          {guess.correct ? `✓ ${nameOf(guess.playerId)}` : `${nameOf(guess.playerId)}: ${guess.text}`}
        </li>
      ))}
    </ul>
  );
}
