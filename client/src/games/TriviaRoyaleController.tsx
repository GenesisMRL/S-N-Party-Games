import { useState } from 'react';
import { t, type Language, type Player, type TriviaRoyaleView } from '@sn-party-games/shared';
import { useCountdown } from './useCountdown';
import { ACT_KEYS, TriviaClock, TriviaRules } from './TriviaRoyaleTv';
import './trivia-royale.css';

export type TriviaAction =
  | { type: 'vote'; index: number }
  | { type: 'bet'; amount: number }
  | { type: 'answer'; choice: number }
  | { type: 'target'; playerId: string };

interface Props {
  playerId: string;
  players: Player[];
  view: TriviaRoyaleView;
  language: Language;
  onAction: (action: TriviaAction) => Promise<string | null>;
}

const LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

export function TriviaRoyaleController({ playerId, players, view: roomView, language: lang, onAction }: Props) {
  // Questions and themes follow this phone's language, which may differ from the TV's.
  const view = { ...roomView, ...(roomView.translations?.[lang] ?? {}) };
  const [error, setError] = useState<string | null>(null);
  const [betInput, setBetInput] = useState('');
  const remaining = useCountdown(view.endsInMs);

  const run = async (action: TriviaAction) => {
    setError(null);
    const err = await onAction(action);
    if (err) setError(err);
  };

  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? t(lang, 'someone');
  const score = Math.round(view.scores[playerId] ?? 0);
  const isActive = view.activeIds.includes(playerId);
  const isEliminated = view.eliminatedIds.includes(playerId);
  const isOut = !isActive || isEliminated;
  const counter =
    view.stage === 'theme-vote'
      ? t(lang, 'themeVoteShort')
      : view.totalQuestions === null
      ? t(lang, 'questionOpen', { number: view.questionNumber })
      : t(lang, 'questionOf', { number: view.questionNumber, total: view.totalQuestions });

  if (view.stage === 'rules') return <TriviaRules key={view.act} view={view} lang={lang} />;

  if (view.stage === 'finished') {
    const won = view.winnerIds.includes(playerId);
    return (
      <>
        <p className="eyebrow">{t(lang, 'gameOver')}</p>
        <h1>{won ? t(lang, 'youWon') : t(lang, 'betterLuck')}</h1>
        <p className="muted">{t(lang, 'yourScore', { score })}</p>
      </>
    );
  }

  const header = (
    <div className="trivia-bar">
      <span>
        {t(lang, ACT_KEYS[view.act])} · {counter}
      </span>
      <TriviaClock remaining={remaining} lang={lang} />
    </div>
  );

  if (isOut && view.act === 3) {
    return (
      <>
        {header}
        <h1>{t(lang, 'youFell')}</h1>
        <p className="muted">{t(lang, 'spectate')}</p>
      </>
    );
  }

  if (view.stage === 'theme-vote') {
    const voted = view.votedIds.includes(playerId);
    return (
      <>
        {header}
        <h1>{t(lang, 'themeVoteHeadline')}</h1>
        <p className="muted">{t(lang, 'themeVoteController', { count: view.totalQuestions ?? 10 })}</p>
        {voted ? (
          <p className="notice">{t(lang, 'voteIn')}</p>
        ) : (
          <div className="stack">
            {(view.themeOptions ?? []).map((theme, index) => (
              <button key={theme} className="btn choice-btn" onClick={() => run({ type: 'vote', index })}>
                <span className="choice-label">{LABELS[index]}</span> {theme}
              </button>
            ))}
          </div>
        )}
        {error && <p className="error">{error}</p>}
      </>
    );
  }

  if (view.stage === 'bet') {
    const locked = view.betIds.includes(playerId);
    const max = Math.max(0, score);
    const submit = () => {
      const amount = Number(betInput);
      if (!Number.isInteger(amount) || amount < 0 || amount > max) {
        setError(t(lang, 'betRangeError', { max }));
        return;
      }
      run({ type: 'bet', amount });
    };
    return (
      <>
        {header}
        <p className="eyebrow">{t(lang, 'themeLabel', { theme: view.theme ?? '' })}</p>
        <h1>{t(lang, 'placeBet')}</h1>
        <p className="muted">{t(lang, 'youHavePoints', { score })}</p>
        {locked ? (
          <p className="notice">{t(lang, 'lockedIn')}</p>
        ) : (
          <div className="stack">
            <input
              className="input big-input"
              type="number"
              inputMode="numeric"
              min={0}
              max={max}
              value={betInput}
              onChange={(e) => setBetInput(e.target.value)}
            />
            <div className="row">
              <button className="btn" onClick={() => setBetInput(String(Math.floor(max / 2)))}>
                {t(lang, 'half')}
              </button>
              <button className="btn" onClick={() => setBetInput(String(max))}>
                {t(lang, 'allIn')}
              </button>
            </div>
            <button className="btn primary" onClick={submit}>
              {t(lang, 'lockBet')}
            </button>
          </div>
        )}
        {error && <p className="error">{error}</p>}
      </>
    );
  }

  if (view.stage === 'question' || view.stage === 'reveal') {
    const answered = view.answeredIds.includes(playerId);
    const reveal = view.reveal;
    const wasCorrect = reveal?.correctIds.includes(playerId) ?? false;
    const wasWrong = reveal?.wrongIds.includes(playerId) ?? false;
    const toppled = reveal?.targetedId === playerId;
    return (
      <>
        {header}
        {view.act === 3 && <p className="muted">{t(lang, 'towerHeightHint', { score })}</p>}
        {view.question && <h2 className="trivia-question">{view.question.text}</h2>}
        {view.stage === 'question' && !answered && (
          <div className="stack">
            {view.question?.choices.map((choice, index) => (
              <button key={index} className="btn choice-btn" onClick={() => run({ type: 'answer', choice: index })}>
                <span className="choice-label">{LABELS[index]}</span> {choice}
              </button>
            ))}
          </div>
        )}
        {view.stage === 'question' && answered && <p className="notice">{t(lang, 'lockedIn')}</p>}
        {view.stage === 'reveal' && reveal && (
          <>
            <p className={`notice ${wasCorrect ? 'good' : ''}`}>
              {wasCorrect ? t(lang, 'correct') : wasWrong ? t(lang, 'wrong') : t(lang, 'tooSlow')}
            </p>
            <p className="muted">
              {t(lang, 'answerIs', { answer: view.question?.choices[reveal.correctIndex] ?? '' })}
            </p>
            {toppled && <p className="notice">{t(lang, 'toppledYou')}</p>}
          </>
        )}
        {error && <p className="error">{error}</p>}
      </>
    );
  }

  if (view.stage === 'target') {
    if (view.targetPickerId === playerId) {
      const targets = view.activeIds.filter((id) => id !== playerId);
      return (
        <>
          {header}
          <h1>{t(lang, 'topplePrompt')}</h1>
          <div className="stack">
            {targets.map((id) => (
              <button key={id} className="btn choice-btn" onClick={() => run({ type: 'target', playerId: id })}>
                {nameOf(id)} · {Math.round(view.scores[id] ?? 0)}
              </button>
            ))}
          </div>
          {error && <p className="error">{error}</p>}
        </>
      );
    }
    return (
      <>
        {header}
        <h1>
          {view.targetPickerId ? t(lang, 'isToppling', { name: nameOf(view.targetPickerId) }) : t(lang, 'hangTight')}
        </h1>
        <p className="muted">{t(lang, 'hangTight')}</p>
      </>
    );
  }

  return (
    <>
      {header}
      <p className="muted">{t(lang, 'hangTight')}</p>
    </>
  );
}
