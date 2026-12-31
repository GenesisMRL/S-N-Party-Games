import { useState } from 'react';
import { localizeServerError, t, type Language, type Player, type TranslationKey, type TriviaRoyaleView } from '@sn-party-games/shared';
import { socket } from '../lib/socket';
import { Character } from './Character';
import { useCountdown } from './useCountdown';
import './trivia-royale.css';

const LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
export const ACT_KEYS: Record<number, TranslationKey> = { 1: 'actTheme', 2: 'actBet', 3: 'actTower' };
const RULES = { 1: 'triviaRules1', 2: 'triviaRules2', 3: 'triviaRules3' } as const;

export function TriviaClock({ remaining, lang }: { remaining: number | null; lang: Language }) {
  if (remaining === null) return null;
  const seconds = Math.ceil(remaining / 1000);
  return <span className={`timer ${seconds <= 3 ? 'urgent' : ''}`} role="timer"
    aria-label={t(lang, 'triviaSeconds', { seconds })}>{seconds}<small>s</small></span>;
}

export function TriviaRules({ view, lang, canContinue }: { view: TriviaRoyaleView; lang: Language; canContinue?: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  return <section className="trivia-rules">
    <span className="eyebrow">{t(lang, 'triviaPhaseRules')}</span>
    <h2>{t(lang, ACT_KEYS[view.act])}</h2>
    <p>{t(lang, RULES[view.act])}</p>
    {canContinue === undefined ? <small>{t(lang, 'triviaWaitHost')}</small> :
      <button className="btn primary" type="button" disabled={!canContinue || pending} onClick={() => {
        setPending(true);
        setError(null);
        socket.timeout(4000).emit('tv:trivia-continue', view.act, (err, result) => {
          setPending(false);
          if (err) setError(t(lang, 'connectionExpired'));
          else if (!result.ok) setError(localizeServerError(lang, result.error));
        });
      }}>{t(lang, 'triviaContinue')}</button>}
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}

interface Props {
  view: TriviaRoyaleView;
  players: Player[];
  language: Language;
  canContinue: boolean;
}

export function TriviaRoyaleTv({ view, players, language: lang, canContinue }: Props) {
  const remaining = useCountdown(view.endsInMs);
  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? t(lang, 'someone');
  const ranked = [...players].sort((a, b) => (view.scores[b.id] ?? 0) - (view.scores[a.id] ?? 0));

  const counter =
    view.stage === 'theme-vote'
      ? t(lang, 'themeVoteShort')
      : view.totalQuestions === null
      ? t(lang, 'questionOpen', { number: view.questionNumber })
      : t(lang, 'questionOf', { number: view.questionNumber, total: view.totalQuestions });
  const roundPart = view.act === 1 ? `${t(lang, 'roundOf', { round: view.round ?? 0, total: view.totalRounds })} · ` : '';

  if (view.stage === 'rules') return <TriviaRules key={view.act} view={view} lang={lang} canContinue={canContinue} />;

  return (
    <div className="trivia">
      <div className="trivia-bar">
        <span>
          {t(lang, ACT_KEYS[view.act])} · {roundPart}
          {counter}
        </span>
        <TriviaClock remaining={remaining} lang={lang} />
      </div>

      {view.stage === 'finished' && <Finished view={view} nameOf={nameOf} ranked={ranked} lang={lang} />}

      {view.stage === 'theme-vote' && (
        <>
          <h2 className="trivia-headline">{t(lang, 'themeVoteHeadline')}</h2>
          <div className="choices">
            {(view.themeOptions ?? []).map((theme, index) => (
              <div key={theme} className="choice theme-card">
                <span className="choice-label">{LABELS[index]}</span>
                <span className="choice-text">{theme}</span>
                <span className="choice-count">{view.themeVotes?.[index] ?? 0}</span>
              </div>
            ))}
          </div>
          <p className="trivia-status">
            {t(lang, 'votedCount', { voted: view.votedIds.length, total: view.activeIds.length })}
          </p>
        </>
      )}

      {view.stage === 'bet' && (
        <>
          <p className="trivia-status">{t(lang, 'themeHeading')}</p>
          <h2 className="trivia-headline">{view.theme}</h2>
          <p className="trivia-status">
            {t(lang, 'betsLocked', { done: view.betIds.length, total: view.activeIds.length })}
          </p>
          <Scoreboard view={view} nameOf={nameOf} ranked={ranked} lang={lang} />
        </>
      )}

      {(view.stage === 'question' || view.stage === 'reveal') && view.question && (
        <>
          <h2 className="trivia-question">{view.question.text}</h2>
          <ul className="choices">
            {view.question.choices.map((choice, index) => {
              const isCorrect = view.reveal?.correctIndex === index;
              const count = view.reveal?.choiceCounts[index];
              const cls = view.reveal ? (isCorrect ? 'correct' : 'wrong') : '';
              return (
                <li key={index} className={`choice ${cls}`}>
                  <span className="choice-label">{LABELS[index]}</span>
                  <span className="choice-text">{choice}</span>
                  {count !== undefined && <span className="choice-count">{count}</span>}
                </li>
              );
            })}
          </ul>
          {view.stage === 'question' && (
            <p className="trivia-status">
              {t(lang, 'answeredCount', { done: view.answeredIds.length, total: view.activeIds.length })}
            </p>
          )}
          {view.stage === 'reveal' && view.reveal && (
            <Deltas view={view} nameOf={nameOf} ranked={ranked} lang={lang} />
          )}
        </>
      )}

      {view.stage === 'target' && (
        <>
          <h2 className="trivia-headline">
            {view.targetPickerId
              ? t(lang, 'picksToTopple', { name: nameOf(view.targetPickerId) })
              : t(lang, 'someone')}
          </h2>
          {view.act !== 3 && <Scoreboard view={view} nameOf={nameOf} ranked={ranked} lang={lang} />}
        </>
      )}

      {view.act === 3 && view.stage !== 'theme-vote' && view.stage !== 'bet' && (
        <Towers view={view} nameOf={nameOf} players={players} lang={lang} />
      )}
    </div>
  );
}

interface SubProps {
  view: TriviaRoyaleView;
  nameOf: (id: string) => string;
  ranked: Player[];
  lang: Language;
}

function Scoreboard({ view, nameOf, ranked, lang }: SubProps) {
  return (
    <ul className="scoreboard">
      {ranked.map((p) => {
        const out = !view.activeIds.includes(p.id);
        const note = view.eliminatedIds.includes(p.id) ? t(lang, 'fell') : view.leftIds.includes(p.id) ? t(lang, 'left') : '';
        return (
          <li key={p.id} className={out ? 'left' : ''}>
            <span className="character-name"><Character player={p} />{nameOf(p.id)}</span>
            <small>{note}</small>
            <strong>{Math.round(view.scores[p.id] ?? 0)}</strong>
          </li>
        );
      })}
    </ul>
  );
}

function Deltas({ view, nameOf, ranked, lang }: SubProps) {
  const reveal = view.reveal;
  if (!reveal) return null;
  return (
    <ul className="scoreboard">
      {ranked.map((p) => {
        const delta = Math.round(reveal.deltas[p.id] ?? 0);
        const score = Math.round(view.scores[p.id] ?? 0);
        const note =
          reveal.targetedId === p.id
            ? t(lang, 'toppled')
            : reveal.correctIds.includes(p.id)
              ? t(lang, 'correctNote')
              : '';
        return (
          <li key={p.id}>
            <span className="character-name"><Character player={p} />{nameOf(p.id)}</span>
            <small>{note}{note && ' · '}{t(lang, 'scoreDelta', { delta: delta > 0 ? `+${delta}` : delta })}</small>
            <strong>{score}</strong>
          </li>
        );
      })}
    </ul>
  );
}

function Towers({ view, nameOf, players, lang }: Omit<SubProps, 'ranked'> & { players: Player[] }) {
  const max = Math.max(1, ...players.map((p) => view.scores[p.id] ?? 0));
  const toppled = view.reveal?.targetedId ?? null;
  return (
    <div className="towers">
      {players.map((p) => {
        const height = Math.round(view.scores[p.id] ?? 0);
        const active = view.activeIds.includes(p.id);
        const eliminated = view.eliminatedIds.includes(p.id);
        const pct = Math.max(2, (height / max) * 100);
        const classes = ['tower'];
        if (!active) classes.push('left');
        if (eliminated) classes.push('fallen');
        if (p.id === toppled) classes.push('toppled');
        if (view.targetPickerId === p.id) classes.push('picker');
        return (
          <div key={p.id} className={classes.join(' ')}>
            <span className="tower-score">{eliminated ? t(lang, 'fell') : height}</span>
            <div className="tower-track">
              <div className="tower-bar" style={{ height: `${pct}%` }} />
            </div>
            <span className="tower-name"><Character player={p} />{nameOf(p.id)}</span>
          </div>
        );
      })}
    </div>
  );
}

function Finished({ view, nameOf, ranked, lang }: SubProps) {
  const winners = view.winnerIds.map(nameOf).join(' & ');
  return (
    <>
      <h2 className="trivia-headline">{winners ? t(lang, 'winsGame', { names: winners }) : t(lang, 'noWinner')}</h2>
      <Scoreboard view={view} nameOf={nameOf} ranked={ranked} lang={lang} />
    </>
  );
}
