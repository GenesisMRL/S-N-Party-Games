import { useState } from 'react';
import {
  t,
  type Language,
  type ParanormalAction,
  type ParanormalPrivateView,
  type ParanormalRole,
  type ParanormalStage,
  type ParanormalView,
  type Player,
} from '@sn-party-games/shared';
import { useCountdown } from './useCountdown';
import { roleDesc, roleName } from './paranormal-labels';
import './paranormal.css';

interface Props {
  playerId: string;
  players: Player[];
  view: ParanormalView;
  secret: ParanormalPrivateView | null;
  language: Language;
  onAction: (action: ParanormalAction) => Promise<string | null>;
}

const NIGHT_STAGES: ParanormalStage[] = [
  'night-cupid',
  'night-actor',
  'night-monkey',
  'night-seer',
  'night-spy',
  'night-wolves',
  'night-mother',
  'night-witch',
  'night-colossus',
];

export function ParanormalController({ playerId, players, view, secret, language: lang, onAction }: Props) {
  const [error, setError] = useState<string | null>(null);
  const remaining = useCountdown(view.endsInMs);
  const seconds = remaining === null ? null : Math.ceil(remaining / 1000);

  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? t(lang, 'someone');

  const run = async (action: ParanormalAction) => {
    setError(null);
    const err = await onAction(action);
    if (err) setError(err);
  };

  if (!secret) {
    return <p className="muted">{t(lang, 'pvWaitingOthers')}</p>;
  }

  if (view.stage === 'finished') {
    const won = view.winnerIds.includes(playerId);
    return (
      <>
        <p className="eyebrow">{t(lang, 'gameOver')}</p>
        <h1>{won ? t(lang, 'youWon') : t(lang, 'betterLuck')}</h1>
        <p className="muted">{t(lang, 'pvYourRole', { role: roleName(lang, secret.role) })}</p>
      </>
    );
  }

  const header = (
    <div className="pv-bar">
      <span>{roleName(lang, secret.role)}</span>
      {seconds !== null && <span className="timer">{seconds}</span>}
    </div>
  );

  const isDeadSpectator = !secret.alive && view.stage !== 'hunter' && view.stage !== 'scapegoat';
  if (isDeadSpectator) {
    return (
      <>
        {header}
        <h1>{t(lang, 'pvOut')}</h1>
        <p className="muted">{t(lang, 'pvSpectator')}</p>
        <RoleSummary secret={secret} nameOf={nameOf} lang={lang} />
        {error && <p className="error">{error}</p>}
      </>
    );
  }

  // Keyed so that local selections reset whenever the server moves to a new step.
  const stepKey = `${view.stage}:${view.night}:${view.voteRound}:${secret.monkeyDecide}`;

  return (
    <>
      {header}
      {secret.muted && <p className="notice">{t(lang, 'pvMuted')}</p>}
      <PhaseBody
        key={stepKey}
        view={view}
        secret={secret}
        playerId={playerId}
        lang={lang}
        nameOf={nameOf}
        onAction={run}
      />
      {error && <p className="error">{error}</p>}
    </>
  );
}

interface PhaseProps {
  view: ParanormalView;
  secret: ParanormalPrivateView;
  playerId: string;
  lang: Language;
  nameOf: (id: string) => string;
  onAction: (action: ParanormalAction) => Promise<void>;
}

function PhaseBody({ view, secret, playerId, lang, nameOf, onAction }: PhaseProps) {
  const stage = view.stage;

  if (stage === 'roles') {
    return (
      <>
        <p className="eyebrow">{t(lang, 'pvRolesHeadline')}</p>
        <RoleSummary secret={secret} nameOf={nameOf} lang={lang} />
        <p className="muted">{t(lang, 'pvRolesPhone')}</p>
        {secret.canAct && (
          <button type="button" className="btn primary" onClick={() => onAction({ type: 'ready' })}>
            {t(lang, 'pvReadyButton')}
          </button>
        )}
      </>
    );
  }

  if (NIGHT_STAGES.includes(stage) && !secret.canAct) {
    return (
      <>
        <h1>{t(lang, 'pvSleep')}</h1>
        <RoleSummary secret={secret} nameOf={nameOf} lang={lang} />
      </>
    );
  }

  switch (stage) {
    case 'night-cupid':
      return (
        <PickSheet
          title={t(lang, 'pvCupidPrompt')}
          candidates={secret.targetIds}
          nameOf={nameOf}
          lang={lang}
          min={2}
          max={2}
          onSubmit={(ids) => onAction({ type: 'cupid', lovers: [ids[0], ids[1]] })}
        />
      );

    case 'night-actor':
      return <ActorSheet secret={secret} lang={lang} onAction={onAction} />;

    case 'night-monkey':
      if (secret.monkeyDecide) {
        return (
          <div className="stack">
            <h2>{t(lang, 'pvMonkeyFound', { role: roleName(lang, lastFound(secret)) })}</h2>
            <button type="button" className="btn primary" onClick={() => onAction({ type: 'monkey-continue', keepGoing: true })}>
              {t(lang, 'pvKeepGoing')}
            </button>
            <button type="button" className="btn" onClick={() => onAction({ type: 'monkey-continue', keepGoing: false })}>
              {t(lang, 'pvStopLooking')}
            </button>
          </div>
        );
      }
      return (
        <PickSheet
          title={t(lang, 'pvMonkeyPrompt')}
          candidates={secret.targetIds}
          nameOf={nameOf}
          lang={lang}
          min={1}
          max={1}
          onSubmit={(ids) => onAction({ type: 'monkey', targetId: ids[0] })}
        />
      );

    case 'night-seer':
      return (
        <PickSheet
          title={t(lang, 'pvSeerPrompt')}
          candidates={secret.targetIds}
          nameOf={nameOf}
          lang={lang}
          min={1}
          max={1}
          onSubmit={(ids) => onAction({ type: 'seer', targetId: ids[0] })}
        />
      );

    case 'night-spy':
      return (
        <div className="stack">
          <h2>{t(lang, 'pvSpyPrompt')}</h2>
          <button type="button" className="btn primary" onClick={() => onAction({ type: 'spy', spy: true })}>
            {t(lang, 'pvSpyYes')}
          </button>
          <button type="button" className="btn" onClick={() => onAction({ type: 'spy', spy: false })}>
            {t(lang, 'pvSpyNo')}
          </button>
        </div>
      );

    case 'night-wolves':
      return (
        <>
          <p className="muted">{t(lang, 'pvPack', { names: secret.allyIds.map(nameOf).join(', ') || '—' })}</p>
          <PickSheet
            title={t(lang, 'pvWolvesPrompt')}
            candidates={secret.targetIds}
            nameOf={nameOf}
            lang={lang}
            min={1}
            max={1}
            onSubmit={(ids) => onAction({ type: 'wolf-vote', targetId: ids[0] })}
          />
        </>
      );

    case 'night-mother':
      return (
        <PickSheet
          title={t(lang, 'pvMotherPrompt')}
          candidates={secret.targetIds}
          nameOf={nameOf}
          lang={lang}
          min={1}
          max={1}
          onSubmit={(ids) => onAction({ type: 'mother', targetId: ids[0] })}
        />
      );

    case 'night-witch':
      return <WitchSheet secret={secret} lang={lang} nameOf={nameOf} onAction={onAction} />;

    case 'night-colossus':
      return (
        <PickSheet
          title={t(lang, 'pvColossusPrompt')}
          candidates={secret.targetIds}
          nameOf={nameOf}
          lang={lang}
          min={1}
          max={1}
          onSubmit={(ids) => onAction({ type: 'colossus', targetId: ids[0] })}
        />
      );

    case 'dawn':
    case 'reveal':
      return <h1>{t(lang, 'pvDayBreaks', { night: view.night })}</h1>;

    case 'debate': {
      const iAmReady = view.readyIds.includes(playerId);
      const canReady = view.aliveIds.includes(playerId);
      return (
        <div className="stack">
          <h2>{t(lang, 'pvDebateHeadline')}</h2>
          <p className="muted">{t(lang, 'pvDebateTv')}</p>
          {canReady &&
            (iAmReady ? (
              <p className="notice">{t(lang, 'pvWaitingOthers')}</p>
            ) : (
              <button type="button" className="btn primary" onClick={() => onAction({ type: 'ready' })}>
                {t(lang, 'pvReadyButton')}
              </button>
            ))}
        </div>
      );
    }

    case 'vote':
      return <VoteSheet secret={secret} lang={lang} nameOf={nameOf} onAction={onAction} />;

    case 'devoted':
      if (!secret.canAct || !secret.devotedRole) return <h1>{t(lang, 'pvWaitingOthers')}</h1>;
      return (
        <div className="stack">
          <h2>{t(lang, 'pvDevotedPrompt', { role: roleName(lang, secret.devotedRole) })}</h2>
          <button type="button" className="btn primary" onClick={() => onAction({ type: 'devoted', take: true })}>
            {t(lang, 'pvTake')}
          </button>
          <button type="button" className="btn" onClick={() => onAction({ type: 'devoted', take: false })}>
            {t(lang, 'pvLeave')}
          </button>
        </div>
      );

    case 'hunter':
      if (!secret.canAct) return <h1>{t(lang, 'pvWaitingOthers')}</h1>;
      return (
        <PickSheet
          title={t(lang, 'pvHunterPrompt')}
          candidates={secret.targetIds}
          nameOf={nameOf}
          lang={lang}
          min={1}
          max={1}
          onSubmit={(ids) => onAction({ type: 'hunter', targetId: ids[0] })}
        />
      );

    case 'scapegoat':
      if (!secret.canAct) return <h1>{t(lang, 'pvWaitingOthers')}</h1>;
      return (
        <PickSheet
          title={t(lang, 'pvScapegoatPrompt', { max: secret.pickCount })}
          candidates={secret.targetIds}
          nameOf={nameOf}
          lang={lang}
          min={0}
          max={secret.pickCount}
          onSubmit={(ids) => onAction({ type: 'scapegoat', abstainIds: ids })}
        />
      );

    default:
      return <h1>{t(lang, 'pvWaitingOthers')}</h1>;
  }
}

/** The Wise Monkey's latest discovery. Shown only on the monkey's own phone. */
function lastFound(secret: ParanormalPrivateView): ParanormalRole {
  return secret.reveals[secret.reveals.length - 1]?.role ?? 'simple-villager';
}

function RoleSummary({ secret, nameOf, lang }: { secret: ParanormalPrivateView; nameOf: (id: string) => string; lang: Language }) {
  return (
    <div className="pv-role-card">
      <h2>{roleName(lang, secret.role)}</h2>
      <p className="muted">{roleDesc(lang, secret.role)}</p>
      <p className="small">
        {t(lang, secret.team === 'werewolves' ? 'pvTeamWerewolves' : 'pvTeamVillagers')}
        {secret.loverId && ` · ${t(lang, 'pvLover', { name: nameOf(secret.loverId) })}`}
      </p>
      {secret.reveals.length > 0 && (
        <p className="small">
          {t(lang, 'pvKnown', {
            list: secret.reveals.map((r) => t(lang, 'pvRevealLine', { name: nameOf(r.id), role: roleName(lang, r.role) })).join('; '),
          })}
        </p>
      )}
    </div>
  );
}

interface PickSheetProps {
  title: string;
  candidates: string[];
  nameOf: (id: string) => string;
  lang: Language;
  min: number;
  max: number;
  onSubmit: (ids: string[]) => Promise<void>;
  /** Extra choices shown after the candidates, such as Abstain. */
  extra?: { id: string; label: string }[];
}

/** Select-then-confirm picker for one or more players. */
function PickSheet({ title, candidates, nameOf, lang, min, max, onSubmit, extra = [] }: PickSheetProps) {
  const [picks, setPicks] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const toggle = (id: string) => {
    setPicks((current) => {
      if (current.includes(id)) return current.filter((x) => x !== id);
      if (max === 1) return [id];
      return current.length < max ? [...current, id] : current;
    });
  };

  const valid = picks.length >= min && picks.length <= max;
  const submit = async () => {
    setBusy(true);
    await onSubmit(picks);
    setBusy(false);
  };

  return (
    <div className="stack">
      <h2>{title}</h2>
      {max > 1 && <p className="muted small">{t(lang, 'pvPicked', { picked: picks.length, max })}</p>}
      <div className="pv-picks">
        {candidates.map((id) => (
          <button
            key={id}
            type="button"
            className={`pv-pick ${picks.includes(id) ? 'selected' : ''}`}
            aria-pressed={picks.includes(id)}
            onClick={() => toggle(id)}
          >
            {nameOf(id)}
          </button>
        ))}
        {extra.map((option) => (
          <button
            key={option.id}
            type="button"
            className={`pv-pick ${picks.includes(option.id) ? 'selected' : ''}`}
            aria-pressed={picks.includes(option.id)}
            onClick={() => toggle(option.id)}
          >
            {option.label}
          </button>
        ))}
      </div>
      <button type="button" className="btn primary" disabled={!valid || busy} onClick={submit}>
        {t(lang, 'pvConfirm')}
      </button>
    </div>
  );
}

function ActorSheet({
  secret,
  lang,
  onAction,
}: {
  secret: ParanormalPrivateView;
  lang: Language;
  onAction: (action: ParanormalAction) => Promise<void>;
}) {
  const [choice, setChoice] = useState<ParanormalRole | 'none' | null>(null);
  return (
    <div className="stack">
      <h2>{t(lang, 'pvActorPrompt')}</h2>
      <div className="pv-picks">
        {secret.actorChoices.map((role) => (
          <button
            key={role}
            type="button"
            className={`pv-pick ${choice === role ? 'selected' : ''}`}
            aria-pressed={choice === role}
            onClick={() => setChoice(role)}
          >
            {roleName(lang, role)}
          </button>
        ))}
        <button
          type="button"
          className={`pv-pick ${choice === 'none' ? 'selected' : ''}`}
          aria-pressed={choice === 'none'}
          onClick={() => setChoice('none')}
        >
          {t(lang, 'pvNoEmblem')}
        </button>
      </div>
      <button
        type="button"
        className="btn primary"
        disabled={choice === null}
        onClick={() => choice && onAction({ type: 'actor', role: choice === 'none' ? null : choice })}
      >
        {t(lang, 'pvConfirm')}
      </button>
    </div>
  );
}

function WitchSheet({
  secret,
  lang,
  nameOf,
  onAction,
}: {
  secret: ParanormalPrivateView;
  lang: Language;
  nameOf: (id: string) => string;
  onAction: (action: ParanormalAction) => Promise<void>;
}) {
  const [heal, setHeal] = useState(false);
  const [poisonId, setPoisonId] = useState<string | null>(null);

  return (
    <div className="stack">
      <h2>{secret.victimId ? t(lang, 'pvWitchVictim', { name: nameOf(secret.victimId) }) : t(lang, 'pvWitchNoVictim')}</h2>
      {secret.healAvailable && secret.victimId && (
        <>
          <p className="muted">{t(lang, 'pvWitchHealPrompt')}</p>
          <button type="button" className={`btn ${heal ? 'primary' : ''}`} aria-pressed={heal} onClick={() => setHeal(!heal)}>
            {t(lang, 'pvWitchHeal')}
          </button>
        </>
      )}
      {secret.poisonAvailable && (
        <>
          <p className="muted">{t(lang, 'pvWitchPoisonPrompt')}</p>
          <div className="pv-picks">
            {secret.targetIds.map((id) => (
              <button
                key={id}
                type="button"
                className={`pv-pick ${poisonId === id ? 'selected' : ''}`}
                aria-pressed={poisonId === id}
                onClick={() => setPoisonId(poisonId === id ? null : id)}
              >
                {t(lang, 'pvWitchPoison', { name: nameOf(id) })}
              </button>
            ))}
          </div>
        </>
      )}
      <button type="button" className="btn primary" onClick={() => onAction({ type: 'witch', heal, poisonId })}>
        {t(lang, 'pvConfirm')}
      </button>
    </div>
  );
}

function VoteSheet({
  secret,
  lang,
  nameOf,
  onAction,
}: {
  secret: ParanormalPrivateView;
  lang: Language;
  nameOf: (id: string) => string;
  onAction: (action: ParanormalAction) => Promise<void>;
}) {
  if (!secret.canVote) {
    return <h2>{t(lang, 'pvVoted')}</h2>;
  }
  return (
    <div className="stack">
      <h2>{t(lang, 'pvVoteTv')}</h2>
      <p className="muted">{t(lang, 'pvVoteHint')}</p>
      {secret.judgeAvailable && (
        <>
          <p className="muted small">{t(lang, 'pvJudgeHint')}</p>
          <button type="button" className="btn" onClick={() => onAction({ type: 'judge' })}>
            {t(lang, 'pvJudgeCall')}
          </button>
        </>
      )}
      <PickSheet
        title={t(lang, 'pvVoteTv')}
        candidates={secret.targetIds}
        nameOf={nameOf}
        lang={lang}
        min={1}
        max={1}
        extra={[{ id: '__abstain__', label: t(lang, 'pvAbstain') }]}
        onSubmit={(ids) => onAction({ type: 'vote', targetId: ids[0] === '__abstain__' ? null : ids[0] })}
      />
    </div>
  );
}
