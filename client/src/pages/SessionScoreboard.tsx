import { useState } from 'react';
import { localizeServerError, t, type Language, type Player, type SessionStandings } from '@sn-party-games/shared';
import { socket } from '../lib/socket';
import { Character } from '../games/Character';

type Standing = { player: Player; points: number; place: number };

/** Players ranked by party points; tied players share a place. */
export function rankStandings(session: SessionStandings, players: Player[]): Standing[] {
  const sorted = players
    .map((player) => ({ player, points: session.scores[player.id] ?? 0 }))
    .sort((a, b) => b.points - a.points || a.player.name.localeCompare(b.player.name));
  return sorted.map((entry, index) => ({
    ...entry,
    place: index > 0 && sorted[index - 1].points === entry.points ? sorted.findIndex((other) => other.points === entry.points) + 1 : index + 1,
  }));
}

export function SessionScoreboard({ session, players, language, connected }: {
  session: SessionStandings; players: Player[]; language: Language; connected: boolean;
}) {
  const [podium, setPodium] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const standings = rankStandings(session, players);
  if (players.length === 0) return null;

  function reset() {
    socket.emit('tv:reset-session', (result) => {
      if (!result.ok) return setError(localizeServerError(language, result.error));
      setError(null);
      setPodium(false);
    });
  }

  const top = standings.filter((entry) => entry.points > 0).slice(0, 3);
  return <section className="party-standings" aria-labelledby="party-standings-title">
    <header>
      <h2 id="party-standings-title">{t(language, 'partyStandings')}</h2>
      <small>{(session.gamesPlayed === 1 ? t(language, 'partyOneGamePlayed') : t(language, 'partyGamesPlayed', { count: session.gamesPlayed }))}</small>
    </header>
    {session.gamesPlayed === 0 ? <p className="muted">{t(language, 'partyNoScores')}</p> : <>
      <ol>
        {standings.slice(0, 8).map(({ player, points, place }) => {
          const award = session.lastAwards?.[player.id];
          return <li key={player.id} data-place={place}>
            <span className="party-place">{place}</span>
            <Character player={player} />
            <span className="party-name">{player.name}</span>
            {award ? <span className="party-award">+{award}</span> : null}
            <strong>{t(language, 'partyPoints', { points })}</strong>
          </li>;
        })}
      </ol>
      <button type="button" className="btn" disabled={!connected} onClick={() => setPodium(true)}>{t(language, 'partyEndNight')}</button>
    </>}
    {podium && <div className="party-podium" role="dialog" aria-modal="true" aria-labelledby="party-podium-title">
      <div className="party-podium-card">
        <p className="eyebrow">{(session.gamesPlayed === 1 ? t(language, 'partyOneGamePlayed') : t(language, 'partyGamesPlayed', { count: session.gamesPlayed }))}</p>
        <h2 id="party-podium-title">{t(language, 'partyChampions')}</h2>
        <ol className="party-podium-steps">
          {[top[1], top[0], top[2]].map((entry, index) => entry && <li key={entry.player.id} className={`party-step party-step-${entry.place}`}
            style={{ gridColumn: index + 1, gridRow: 1, animationDelay: `${[0.5, 1, 0][index]}s` }}>
            <Character player={entry.player} className="party-podium-character" />
            <strong>{entry.player.name}</strong>
            <span>{t(language, 'partyPoints', { points: entry.points })}</span>
            <div className="party-step-block">{entry.place}</div>
          </li>)}
        </ol>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="party-podium-actions">
          <button type="button" className="btn" onClick={() => setPodium(false)}>{t(language, 'partyKeepPlaying')}</button>
          <button type="button" className="btn primary" disabled={!connected} onClick={reset}>{t(language, 'partyResetScores')}</button>
        </div>
      </div>
    </div>}
  </section>;
}

/** Banner over a finished game naming the party points it awarded. */
export function PartyAwards({ session, players, language }: { session: SessionStandings; players: Player[]; language: Language }) {
  if (!session.lastAwards) return null;
  const awarded = players
    .filter((player) => session.lastAwards?.[player.id])
    .sort((a, b) => (session.lastAwards?.[b.id] ?? 0) - (session.lastAwards?.[a.id] ?? 0));
  if (awarded.length === 0) return null;
  return <aside className="party-awards" role="status">
    <strong>{t(language, 'partyStandings')}</strong>
    <ul>{awarded.slice(0, 6).map((player) => <li key={player.id}>
      <Character player={player} />{player.name}
      <span>{t(language, 'partyAward', { points: session.lastAwards?.[player.id] ?? 0 })}</span>
    </li>)}</ul>
  </aside>;
}
