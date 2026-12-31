import { Character } from './Character';
import {
  PARANORMAL_SPECIALS,
  paranormalSetupError,
  paranormalWerewolfCount,
  t,
  type Language,
  type ParanormalAnnouncement,
  type ParanormalRole,
  type ParanormalView,
  type Player,
} from '@sn-party-games/shared';
import { socket } from '../lib/socket';
import { useCountdown } from './useCountdown';
import { TriviaClock } from './TriviaRoyaleTv';
import { roleName } from './paranormal-labels';
import './paranormal.css';

interface Props {
  view: ParanormalView;
  players: Player[];
  language: Language;
}

export function ParanormalTv({ view, players, language: lang }: Props) {
  const remaining = useCountdown(view.endsInMs);
  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? t(lang, 'someone');
  const namesOf = (ids: string[]) => ids.map(nameOf).join(', ');
  const isNight = view.stage.startsWith('night');
  const alive = new Set(view.aliveIds);
  const awaiting = new Set(view.awaitingIds);
  const done = new Set(view.doneIds);
  const ready = new Set(view.readyIds);
  const abstain = new Set(view.abstainIds);

  return (
    <div className="pv">
      <div className={`pv-bar${isNight ? ' pv-night' : ''}`}>
        <span>{headline(view, lang)}</span>
        <TriviaClock remaining={remaining} lang={lang} />
      </div>

      {view.stage === 'finished' && (
        <div className="pv-winner">
          <h2>{winnerText(view, lang)}</h2>
          <p className="muted">{t(lang, 'pvWinners', { names: namesOf(view.winnerIds) })}</p>
        </div>
      )}

      {view.stage === 'roles' && <p className="pv-status">{t(lang, 'pvRolesTv')}</p>}
      {view.stage === 'debate' && (
        <p className="pv-status">
          {t(lang, 'pvDebateTv')} · {t(lang, 'pvReadyCount', { done: view.readyIds.length, total: view.aliveIds.length })}
        </p>
      )}
      {view.stage === 'vote' && (
        <p className="pv-status">
          {t(lang, 'pvVoteTv')} · {t(lang, 'pvDoneCount', { done: view.doneIds.length, total: view.awaitingIds.length })}
        </p>
      )}
      {view.stage === 'hunter' && <p className="pv-status">{t(lang, 'pvHunterTv')}</p>}
      {view.stage === 'devoted' && <p className="pv-status">{t(lang, 'pvDevotedTv')}</p>}
      {view.stage === 'scapegoat' && <p className="pv-status">{t(lang, 'pvScapegoatTv')}</p>}

      {!isNight && view.announcement && view.stage !== 'finished' && (
        <Announcement announcement={view.announcement} view={view} nameOf={nameOf} lang={lang} />
      )}

      {view.stage === 'reveal' && Object.keys(view.voteCounts).length > 0 && (
        <ul className="pv-tally">
          <li className="pv-tally-title">{t(lang, 'pvVoteTally')}</li>
          {Object.entries(view.voteCounts)
            .sort(([, a], [, b]) => b - a)
            .map(([id, count]) => (
              <li key={id}>
                <span className="character-name"><Character player={players.find((p) => p.id === id)} />{nameOf(id)}</span>
                <strong>{count}</strong>
              </li>
            ))}
        </ul>
      )}

      <ul className="pv-grid">
        {view.playerIds.map((id) => {
          const isAlive = alive.has(id);
          const revealed = view.revealedRoles[id];
          const classes = [
            'pv-card',
            isAlive ? '' : 'out',
            awaiting.has(id) && !done.has(id) ? 'awaiting' : '',
            ready.has(id) ? 'ready' : '',
          ].join(' ');
          return (
            <li key={id} className={classes}>
              <strong className="character-name"><Character player={players.find((p) => p.id === id)} />{nameOf(id)}</strong>
              {isAlive ? (
                <small>
                  {ready.has(id) && <span className="pv-tag">✓</span>}
                  {done.has(id) && view.stage === 'vote' && <span className="pv-tag">🗳</span>}
                  {abstain.has(id) && <span className="pv-tag">∅</span>}
                </small>
              ) : (
                <small>
                  {t(lang, 'pvOut')}
                  {revealed ? ` · ${roleName(lang, revealed)}` : ''}
                </small>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function headline(view: ParanormalView, lang: Language): string {
  switch (view.stage) {
    case 'roles':
      return t(lang, 'pvRolesHeadline');
    case 'dawn':
      return t(lang, 'pvDayBreaks', { night: view.night });
    case 'debate':
      return t(lang, 'pvDebateHeadline');
    case 'vote':
    case 'reveal':
      return t(lang, 'pvVoteHeadline', { round: Math.max(1, view.voteRound) });
    case 'finished':
      return t(lang, 'gameOver');
    default:
      return view.stage.startsWith('night') ? t(lang, 'pvNightFalls', { night: view.night }) : t(lang, 'pvDayBreaks', { night: view.night });
  }
}

function winnerText(view: ParanormalView, lang: Language): string {
  if (view.winner === 'werewolves') return t(lang, 'pvWinWerewolves');
  if (view.winner === 'lovers') return t(lang, 'pvWinLovers');
  return t(lang, 'pvWinVillagers');
}

interface AnnouncementProps {
  announcement: ParanormalAnnouncement;
  view: ParanormalView;
  nameOf: (id: string) => string;
  lang: Language;
}

function Announcement({ announcement, view, nameOf, lang }: AnnouncementProps) {
  const lines: string[] = [];
  const deaths = announcement.deathIds;

  if (announcement.kind === 'dawn') {
    lines.push(deaths.length ? t(lang, 'pvDied', { names: deaths.map(nameOf).join(', ') }) : t(lang, 'pvDawnNone'));
  }
  if (announcement.kind === 'vote' && deaths.length > 0) {
    lines.push(t(lang, deaths.length === 1 ? 'pvEliminated' : 'pvEliminatedPlural', { names: deaths.map(nameOf).join(', ') }));
  }
  if (announcement.kind === 'hunter' && deaths.length > 0) {
    lines.push(t(lang, 'pvHunterShot', { names: deaths.map(nameOf).join(', ') }));
  }
  if (announcement.tie) {
    if (deaths.length > 0) lines.push(t(lang, 'pvTieScapegoat'));
    else lines.push(view.stage === 'vote' ? t(lang, 'pvTieRevote') : t(lang, 'pvTieNobody'));
  }
  if (announcement.pardonedId) lines.push(t(lang, 'pvPardoned', { name: nameOf(announcement.pardonedId) }));
  for (const id of announcement.absorbedIds) lines.push(t(lang, 'pvAbsorbed', { name: nameOf(id) }));
  if (announcement.bearGrowl) lines.push(t(lang, 'pvBearGrowl'));
  for (const id of deaths) {
    const role: ParanormalRole | undefined = view.revealedRoles[id];
    if (role) lines.push(t(lang, 'pvWasRole', { name: nameOf(id), role: roleName(lang, role) }));
  }

  if (lines.length === 0) return null;
  return (
    <ul className="pv-announce">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

interface SetupProps {
  specials: ParanormalRole[];
  playerCount: number;
  language: Language;
}

/** Lobby panel where the host picks which special roles to deal in Paranormal Village. */
export function ParanormalLobbySetup({ specials, playerCount, language: lang }: SetupProps) {
  const setupError = paranormalSetupError(playerCount, specials);
  const werewolves = paranormalWerewolfCount(playerCount);

  const toggle = (role: ParanormalRole) => {
    const next = specials.includes(role) ? specials.filter((r) => r !== role) : [...specials, role];
    socket.emit('tv:set-paranormal-specials', next, () => undefined);
  };

  return (
    <section className="pv-setup">
      <div className="pv-setup-heading">
        <h3>{t(lang, 'pvSpecialsHeading')}</h3>
        {werewolves !== null && <span className="muted">{t(lang, 'pvWerewolfCount', { count: werewolves })}</span>}
      </div>
      <p className="muted">{t(lang, 'pvSpecialsHint')}</p>
      <div className="pv-toggles">
        {PARANORMAL_SPECIALS.map((role) => (
          <button
            key={role}
            type="button"
            className={`btn pv-toggle ${specials.includes(role) ? 'primary' : ''}`}
            aria-pressed={specials.includes(role)}
            onClick={() => toggle(role)}
          >
            {roleName(lang, role)}
          </button>
        ))}
      </div>
      {setupError && <p className="error">{t(lang, 'pvSetupError', { players: playerCount, max: setupError.max })}</p>}
    </section>
  );
}
