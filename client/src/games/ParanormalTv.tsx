import { lazy, Suspense, type ComponentType } from 'react';
import { Character, characterLook } from './Character';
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
import { villageCue } from './paranormal-cues';
import type { VillageSceneCue } from './ParanormalVillageScene';
import './paranormal.css';

const VillageScene = lazy<ComponentType<VillageSceneCue>>(() => import('./ParanormalVillageScene').catch((error: unknown) => {
  console.warn('Paranormal Village 3D could not load; using village artwork.', error);
  return { default: () => null };
}));

interface Props {
  view: ParanormalView;
  players: Player[];
  language: Language;
  paused: boolean;
}

export function ParanormalTv({ view, players, language: lang, paused }: Props) {
  const remaining = useCountdown(view.endsInMs);
  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? t(lang, 'someone');
  const namesOf = (ids: string[]) => ids.map(nameOf).join(', ');
  const { light, loss } = villageCue(view);
  const isNight = light === 'night';
  const alive = new Set(view.aliveIds);
  const awaiting = new Set(view.awaitingIds);
  const done = new Set(view.doneIds);
  const ready = new Set(view.readyIds);
  const abstain = new Set(view.abstainIds);

  return (
    <div className="pv pv-cinematic" data-light={light} data-paused={paused}>
      <header className="pv-village">
        <Suspense fallback={null}><VillageScene light={light} loss={loss} paused={paused} /></Suspense>
        <div className="pv-village-heading">
          <strong>Paranormal Village</strong>
          <h1>{headline(view, lang)}</h1>
        </div>
        <TriviaClock remaining={remaining} lang={lang} />
      </header>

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
        <Announcement key={loss ?? 'public'} announcement={view.announcement} view={view} nameOf={nameOf} lang={lang} loss={loss !== null} />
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
            !isNight && awaiting.has(id) && !done.has(id) ? 'awaiting' : '',
            !isNight && ready.has(id) ? 'ready' : '',
          ].join(' ');
          return (
            <li key={id} className={classes}>
              <VillagePortrait player={players.find((p) => p.id === id)} />
              <div className="pv-card-caption">
                <strong>{nameOf(id)}</strong>
                {isAlive ? !isNight && (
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
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function VillagePortrait({ player }: { player: Player | undefined }) {
  const { gear, outfit, skin, trim } = characterLook(player?.character);
  return <svg className="pv-portrait" viewBox="0 0 46 53" width="46" height="53" aria-hidden="true">
    <path d="M1 52V22a22 22 0 0 1 44 0v30Z" fill="#192531" stroke="#ad8c69" />
    <path d="M4 51V24a19 19 0 0 1 38 0v27Z" fill="#35414b" />
    <path d="M7 51v-7q1-8 12-10h8q10 3 12 10v7Z" fill={outfit} />
    <path d="M14 37q8 6 18 0l-3 14h-7z" fill="#202c35" opacity=".65" />
    <path d="M13 18q0-13 10-13 11 0 11 13l1 14-9 5-13-3z" fill={trim} />
    <path d="M15 19q5 0 11-5l6 6-1 8q-2 8-8 8t-8-8Z" fill={skin} />
    {gear === 0 && <path d="M11 18q3-13 12-13t12 15l-9-5-7 6-5 10z" fill={trim} stroke="#c3a78a" strokeOpacity=".35" />}
    {gear === 1 && <path d="M10 19q3-14 14-14 8 0 10 10l5 4-11-1-18 4z" fill={outfit} stroke="#31272b" strokeWidth="1.5" />}
    {gear === 2 && <path d="M11 18q1-10 12-10 9 0 11 10l-13-3z" fill="#e1cfb1" />}
    <path d="M17 24h2m8 0h2m-8 6h4" stroke="#342929" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M7 51h32" stroke="#171e28" strokeWidth="2" />
  </svg>;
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
  loss: boolean;
}

function Announcement({ announcement, view, nameOf, lang, loss }: AnnouncementProps) {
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
    <ul className={`pv-announce${loss ? ' pv-public-loss' : ''}`}>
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
