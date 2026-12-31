import { lazy, Suspense, useState, type ComponentType } from 'react';
import { TRIVIA_TOWER_MAX, localizeServerError, t, type Language, type Player, type RoomTheme, type TranslationKey, type TriviaRoyaleView } from '@sn-party-games/shared';
import { socket } from '../lib/socket';
import { Character } from './Character';
import type { StudioCue } from './TriviaStudio';
import { useCountdown } from './useCountdown';
import './trivia-royale.css';

const LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
export const ACT_KEYS: Record<number, TranslationKey> = { 1: 'actTheme', 2: 'actBet', 3: 'actTower' };
const RULES = { 1: 'triviaRules1', 2: 'triviaRules2', 3: 'triviaRules3' } as const;
const Studio = lazy<ComponentType<StudioCue>>(() => import('./TriviaStudio').catch((error: unknown) => {
  console.warn('Trivia Royale 3D could not load; using studio artwork.', error);
  return { default: () => null };
}));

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
  theme: RoomTheme;
  paused: boolean;
}

export function TriviaRoyaleTv({ view, players, language: lang, canContinue, theme, paused }: Props) {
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

  const popup = (view.stage === 'question' || view.stage === 'reveal') && view.question;
  const correctPlayer = view.reveal?.firstCorrectId ? players.find(({ id }) => id === view.reveal?.firstCorrectId) : undefined;

  return (
    <div className="trivia trivia-broadcast" data-act={view.act} data-stage={view.stage} data-paused={paused}>
      <header className="trivia-studio">
        <Suspense fallback={null}><Studio act={view.act} stage={view.stage} theme={theme} paused={paused} /></Suspense>
        <div className="trivia-studio-brand">
          <strong>Trivia Royale</strong>
          <span>{t(lang, ACT_KEYS[view.act])}{view.stage !== 'rules' && view.stage !== 'finished' && ` · ${roundPart}${counter}`}</span>
        </div>
        <TriviaClock remaining={remaining} lang={lang} />
      </header>

      <div className="trivia-body">
        <section className="trivia-stage">
          {view.stage === 'rules' && <TriviaRules key={view.act} view={view} lang={lang} canContinue={canContinue} />}

          {view.stage === 'finished' && <Finished view={view} nameOf={nameOf} ranked={ranked} lang={lang} />}

          {view.stage === 'theme-vote' && (
            <>
              <h2 className="trivia-headline">{t(lang, 'themeVoteHeadline')}</h2>
              <div className="choices">
                {(view.themeOptions ?? []).map((option, index) => (
                  <div key={option} className="choice theme-card">
                    <span className="choice-label">{LABELS[index]}</span>
                    <span className="choice-text">{option}</span>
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
            </>
          )}

          {view.stage === 'target' && (
            <h2 className="trivia-headline">
              {view.targetPickerId ? t(lang, 'picksToTopple', { name: nameOf(view.targetPickerId) }) : t(lang, 'someone')}
            </h2>
          )}

          {view.act === 3 && view.stage !== 'rules' && view.stage !== 'finished' && (
            <Towers view={view} nameOf={nameOf} players={players} lang={lang} />
          )}

          {popup && view.question && (
            <aside className="trivia-popup" data-stage={view.stage} aria-live="polite">
              <div className="trivia-popup-card" key={`${view.act}:${view.round}:${view.questionNumber}`}>
                {view.theme && <p className="trivia-popup-theme">{view.theme}</p>}
                <h2 className="trivia-question">{view.question.text}</h2>
                <ul className="choices trivia-question-choices">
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
                  <div className="trivia-result">
                    <p>{t(lang, 'correctNote')}: <strong>{view.question.choices[view.reveal.correctIndex]}</strong></p>
                    {correctPlayer ? <div className="trivia-fastest">
                      <span>{t(lang, 'triviaFastestCorrect')}</span>
                      <strong className="character-name"><Character player={correctPlayer} />{correctPlayer.name}</strong>
                    </div> : <p>{t(lang, 'triviaNoCorrect')}</p>}
                  </div>
                )}
              </div>
            </aside>
          )}
        </section>

        <aside className="trivia-standings" aria-label={t(lang, 'partyStandings')}>
          <Scoreboard view={view} nameOf={nameOf} ranked={ranked} lang={lang} />
        </aside>
      </div>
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
  const reveal = view.stage === 'reveal' || view.stage === 'finished' ? view.reveal : null;
  return (
    <ul className="scoreboard">
      {ranked.map((p, index) => {
        const out = !view.activeIds.includes(p.id);
        const delta = Math.round(reveal?.deltas[p.id] ?? 0);
        const note = view.eliminatedIds.includes(p.id) ? t(lang, 'fell')
          : view.leftIds.includes(p.id) ? t(lang, 'left')
          : reveal?.targetedId === p.id ? t(lang, 'toppled')
          : view.answeredIds.includes(p.id) && view.stage === 'question' ? '✓'
          : '';
        const score = Math.round(view.scores[p.id] ?? 0);
        return (
          <li key={p.id} className={[out ? 'left' : '', delta > 0 ? 'trivia-gain' : delta < 0 ? 'trivia-loss' : ''].join(' ').trim() || undefined}
            data-rank={index + 1}>
            <span className="character-name"><Character player={p} />{nameOf(p.id)}</span>
            {(note || (reveal && delta !== 0)) && <small key={`${view.questionNumber}:${delta}`}>
              {note}{note && reveal && delta !== 0 && ' · '}{reveal && delta !== 0 && t(lang, 'scoreDelta', { delta: delta > 0 ? `+${delta}` : delta })}
            </small>}
            <strong>{score}</strong>
            {view.act === 3 && view.stage !== 'rules' && <span className="scoreboard-meter" aria-hidden="true">
              <span style={{ width: `${Math.min(100, (score / TRIVIA_TOWER_MAX) * 100)}%` }} />
            </span>}
          </li>
        );
      })}
    </ul>
  );
}

function Towers({ view, nameOf, players, lang }: Omit<SubProps, 'ranked'> & { players: Player[] }) {
  const reveal = view.stage === 'reveal' ? view.reveal : null;
  return (
    <div className="towers">
      {players.map((p) => {
        const height = Math.round(view.scores[p.id] ?? 0);
        const active = view.activeIds.includes(p.id);
        const eliminated = view.eliminatedIds.includes(p.id);
        const toppled = reveal?.targetedId === p.id;
        const delta = Math.round(reveal?.deltas[p.id] ?? 0);
        const pct = eliminated ? 4 : Math.max(2, Math.min(100, ((view.scores[p.id] ?? 0) / TRIVIA_TOWER_MAX) * 100));
        const classes = ['tower'];
        if (!active) classes.push('left');
        if (eliminated) classes.push('fallen');
        if (view.targetPickerId === p.id) classes.push('picker');
        return (
          <div key={p.id} className={classes.join(' ')}>
            <span className="tower-score">{eliminated ? t(lang, 'fell') : height}</span>
            <div className="tower-track">
              <div className="tower-bar" style={{ height: `${pct}%` }}>
                {toppled && <span key={view.questionNumber} className="tower-impact" aria-hidden="true" />}
              </div>
            </div>
            <span className="tower-name"><Character player={p} />{nameOf(p.id)}</span>
            {reveal && <small key={view.questionNumber}
              className={`tower-delta ${delta > 0 ? 'gain' : delta < 0 ? 'loss' : ''}`}>
              {toppled ? t(lang, 'toppled') : reveal.correctIds.includes(p.id) ? t(lang, 'correctNote') : ''}
              <span>{t(lang, 'scoreDelta', { delta: delta > 0 ? `+${delta}` : delta })}</span>
            </small>}
          </div>
        );
      })}
    </div>
  );
}

function Finished({ view, nameOf, ranked, lang }: SubProps) {
  const winners = view.winnerIds.map(nameOf).join(' & ');
  return (
    <div className="trivia-finished">
      <h2 className="trivia-headline">{winners ? t(lang, 'winsGame', { names: winners }) : t(lang, 'noWinner')}</h2>
      <div className="trivia-winners">
        {ranked.filter((p) => view.winnerIds.includes(p.id)).map((p) => <Character key={p.id} player={p} className="trivia-winner-character" />)}
      </div>
    </div>
  );
}
