import { useEffect, useState, type FormEvent } from 'react';
import {
  t,
  type DoodleAction,
  type DoodlePrivateView,
  type DoodleDuelView,
  type Language,
  type Player,
} from '@sn-party-games/shared';
import { useCountdown } from './useCountdown';
import { DoodleBoard } from './DoodleBoard';
import './doodle.css';

interface Props {
  playerId: string;
  players: Player[];
  view: DoodleDuelView;
  secret: DoodlePrivateView | null;
  language: Language;
  onAction: (action: DoodleAction) => Promise<string | null>;
}

export function DoodleController({ playerId, players, view, secret, language: lang, onAction }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<number[] | null>(null);
  const [guess, setGuess] = useState('');
  const [tool, setTool] = useState<'draw' | 'erase'>('draw');
  const remaining = useCountdown(view.endsInMs);
  const seconds = remaining === null ? null : Math.ceil(remaining / 1000);

  // A drawn line only lasts for its own turn, so drop it when the turn moves on.
  useEffect(() => {
    setPending(null);
  }, [view.stage, view.lap, view.round, view.turnPlayerId]);

  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? t(lang, 'someone');

  const run = async (action: DoodleAction): Promise<boolean> => {
    setError(null);
    const err = await onAction(action);
    setError(err);
    return err === null;
  };

  const submitGuess = async (event: FormEvent) => {
    event.preventDefault();
    const text = guess.trim();
    if (!text) return;
    if (await run({ type: 'guess', text })) setGuess('');
  };

  const header = (
    <div className="dd-bar">
      <span>{view.phase === 1 ? t(lang, 'doodleTitlePhase1') : t(lang, 'doodleTitlePhase2')}</span>
      {seconds !== null && <span className="timer">{seconds}</span>}
    </div>
  );

  if (view.stage === 'finished') {
    const won = view.winnerIds.includes(playerId);
    return (
      <div className="dd-controller">
        <p className="eyebrow">{t(lang, 'gameOver')}</p>
        <h1>{won ? t(lang, 'youWon') : t(lang, 'betterLuck')}</h1>
        <p className="muted">{t(lang, view.winner === 'group' ? 'doodleWinGroup' : 'doodleWinImpostors')}</p>
      </div>
    );
  }

  if (!secret) {
    return <p className="muted">{t(lang, 'pvWaitingOthers')}</p>;
  }

  const isActive = view.activeIds.includes(playerId);
  if (!isActive) {
    return (
      <div className="dd-controller">
        {header}
        <h1>{t(lang, 'doodleSpectator')}</h1>
        <DoodleBoard strokes={view.strokes} />
      </div>
    );
  }

  const gotIt = view.guesses.some((g) => g.playerId === playerId && g.correct);
  const role = secretRoleLine(secret, lang);
  const impostorGuessLabel = secret.role === 'impostor' ? t(lang, 'doodleGuessAsImpostor') : undefined;

  return (
    <div className="dd-controller">
      {header}

      {view.stage === 'p1-pick' &&
        (secret.wordOptions ? (
          <>
            <h2>{t(lang, 'doodleChooseWord')}</h2>
            <div className="dd-words">
              {secret.wordOptions.map((word, index) => (
                <button key={word} type="button" className="btn primary" onClick={() => run({ type: 'pick-word', index })}>
                  {word}
                </button>
              ))}
            </div>
          </>
        ) : (
          <p className="muted">{view.drawerId && t(lang, 'doodleChoosingWord', { name: nameOf(view.drawerId) })}</p>
        ))}

      {view.stage === 'p1-draw' && (
        <>
          {secret.canDraw && secret.word && <h2>{t(lang, 'doodleDrawWord', { word: secret.word })}</h2>}
          {gotIt && <h2>{t(lang, 'doodleGotIt')}</h2>}
          {!secret.canDraw && !gotIt && secret.canGuess && <h2>{t(lang, 'doodleWatchGuess')}</h2>}
          {view.hint && !secret.canDraw && <p className="dd-hint">{t(lang, 'doodleWordHint', { hint: view.hint })}</p>}
          <DoodleBoard
            strokes={view.strokes}
            interactive={secret.canDraw}
            tool={tool}
            onStroke={(points) => run({ type: 'stroke', points, tool })}
          />
          {secret.canDraw && <div className="dd-words">
            <button type="button" className={`btn ${tool === 'draw' ? 'primary' : 'secondary'}`} aria-pressed={tool === 'draw'} onClick={() => setTool('draw')}>{t(lang, 'doodlePen')}</button>
            <button type="button" className={`btn ${tool === 'erase' ? 'primary' : 'secondary'}`} aria-pressed={tool === 'erase'} onClick={() => setTool('erase')}>{t(lang, 'doodleEraser')}</button>
          </div>}
          {secret.canDraw && <p className="muted small">{t(lang, 'doodleDrawHint')}</p>}
          {secret.canGuess && !gotIt && <GuessForm value={guess} onChange={setGuess} onSubmit={submitGuess} lang={lang} />}
        </>
      )}

      {view.stage === 'p1-reveal' && (
        <>
          <h2>{t(lang, 'doodleRevealed', { word: view.revealedWord ?? '' })}</h2>
          {view.firstCorrectId && <p className="dd-ok">{t(lang, 'doodleFirstGuess', { name: nameOf(view.firstCorrectId) })}</p>}
        </>
      )}

      {view.stage === 'p2-draw' && (
        <>
          {role && <p className="dd-role">{role}</p>}
          <p className="muted small">{t(lang, 'doodleLap', { lap: view.lap })}</p>
          {secret.canDraw && view.turnPlayerId === playerId ? (
            <>
              <h2>{t(lang, 'doodleYourTurn')}</h2>
              <DoodleBoard
                strokes={view.strokes}
                draft={pending}
                interactive={pending === null}
                onStroke={(points) => setPending(points)}
              />
              {pending ? (
                <div className="dd-words">
                  <button type="button" className="btn secondary" onClick={() => setPending(null)}>
                    {t(lang, 'doodleUndo')}
                  </button>
                  <button type="button" className="btn primary" onClick={() => run({ type: 'stroke', points: pending })}>
                    {t(lang, 'doodleSendLine')}
                  </button>
                </div>
              ) : null}
            </>
          ) : (
            <>
              <h2>{view.turnPlayerId && t(lang, 'doodleTurnOf', { name: nameOf(view.turnPlayerId) })}</h2>
              <DoodleBoard strokes={view.strokes} />
            </>
          )}
          {secret.canGuess && (
            <GuessForm value={guess} onChange={setGuess} onSubmit={submitGuess} lang={lang} label={impostorGuessLabel} />
          )}
        </>
      )}

      {view.stage === 'p2-discuss' && (
        <>
          {role && <p className="dd-role">{role}</p>}
          <h2>{t(lang, 'doodleDiscuss')}</h2>
          <DoodleBoard strokes={view.strokes} />
          {secret.canGuess && (
            <GuessForm value={guess} onChange={setGuess} onSubmit={submitGuess} lang={lang} label={impostorGuessLabel} />
          )}
        </>
      )}

      {view.stage === 'p2-vote' && (
        <>
          {role && <p className="dd-role">{role}</p>}
          <h2>{t(lang, 'doodleVoteTitle')}</h2>
          {secret.canVote && secret.hasVoted && <p className="muted">{t(lang, 'doodleVoteCast')}</p>}
          {secret.canVote && !secret.hasVoted && (
            <div className="dd-vote">
              {secret.voteTargetIds.map((id) => (
                <button key={id} type="button" className="btn primary" onClick={() => run({ type: 'vote', targetId: id })}>
                  {nameOf(id)}
                </button>
              ))}
              <button type="button" className="btn secondary" onClick={() => run({ type: 'vote', targetId: null })}>
                {t(lang, 'doodleSkipVote')}
              </button>
            </div>
          )}
        </>
      )}

      {view.stage === 'p2-eject' && (
        <>
          {view.ejected ? (
            <h2 className={view.ejected.wasImpostor ? 'impostor' : ''}>
              {view.ejected.wasImpostor
                ? t(lang, 'doodleEjectedImpostor', { name: nameOf(view.ejected.playerId) })
                : t(lang, 'doodleEjectedInnocent', { name: nameOf(view.ejected.playerId) })}
            </h2>
          ) : (
            <h2>{t(lang, 'doodleNoEjection')}</h2>
          )}
        </>
      )}

      {error && <p className="error">{error}</p>}
    </div>
  );
}

function secretRoleLine(secret: DoodlePrivateView, lang: Language): string | null {
  if (secret.role === 'impostor') return t(lang, 'doodleYouAreImpostor');
  if (secret.role === 'artist' && secret.word) return t(lang, 'doodleYouAreArtist', { word: secret.word });
  return null;
}

function GuessForm({
  value,
  onChange,
  onSubmit,
  lang,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  lang: Language;
  label?: string;
}) {
  return (
    <form className="stack dd-guess" onSubmit={onSubmit}>
      {label && <p className="muted small">{label}</p>}
      <input
        className="input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t(lang, 'doodleGuessPlaceholder')}
        maxLength={60}
        autoComplete="off"
      />
      <button type="submit" className="btn primary" disabled={value.trim().length === 0}>
        {t(lang, 'doodleGuessButton')}
      </button>
    </form>
  );
}
