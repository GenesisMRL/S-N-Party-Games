import { t, type DeadshiftView, type Language, type Player, type RoomTheme } from '@sn-party-games/shared';
import { DeadshiftArena } from './DeadshiftArena';
import { Character, characterLook } from './Character';
import './deadshift.css';

function localizeMapName(name: string, lang: Language): string {
  const key = name === 'Quarantine District' ? 'dsMapQuarantine'
    : name === 'Yard' ? 'dsMapYard'
      : name === 'Depot' ? 'dsMapDepot'
        : name === 'Clinic' ? 'dsMapClinic'
          : name === 'Streets' ? 'dsMapStreets'
            : name === 'Docks' ? 'dsMapDocks' : null;
  return key ? t(lang, key) : name;
}

export function DeadshiftTv({ view, players, language: lang, theme }: { view: DeadshiftView; players: Player[]; language: Language; theme: RoomTheme }) {
  return (
    <div className="ds-tv">
      <header className="ds-tv-header">
        <strong>DEADSHIFT <span> / {view.team}</span></strong>
        <span>{view.stage === 'break' ? t(lang, 'dsBreak', { seconds: Math.ceil(view.breakMs / 1000) }) : t(lang, 'dsRound', { round: view.round })}</span>
        <span>{t(lang, 'dsKilled', { kills: view.kills })}</span>
      </header>
      {view.stage !== 'finished' && <DeadshiftArena view={view} players={players} theme={theme} language={lang} />}
      <div className="ds-tv-players">
        {view.players.filter((p) => p.connected).map((player) => {
          const member = players.find((p) => p.id === player.id);
          return <span key={player.id} className="character-name" style={{ borderColor: characterLook(member?.character).outfit }}>
            <Character player={member} />{member?.name}: ${player.money} · {Math.ceil(player.health)} HP
          </span>;
        })}
      </div>
      {view.stage === 'finished' && (
        <div className="ds-result">
          <h1>{t(lang, 'dsWiped')}</h1>
          <p>{t(lang, 'dsSurvived', { rounds: view.roundsSurvived })} · {t(lang, 'dsKilled', { kills: view.kills })}</p>
          <h2>{t(lang, 'dsLeaderboard')}</h2>
          {view.leaderboardError && <p className="error">{view.leaderboardError}</p>}
          {!view.leaderboard.length && <p>{t(lang, 'dsNoScores')}</p>}
          <ol>{view.leaderboard.slice(0, 10).map((entry, index) => (
            <li key={index}><b>{entry.team}</b> · {localizeMapName(entry.map, lang)} · {t(lang, 'dsSurvived', { rounds: entry.rounds })} · {t(lang, 'dsKilled', { kills: entry.kills })}</li>
          ))}</ol>
        </div>
      )}
      {view.stage !== 'finished' && view.leaderboardError && <p className="error">{view.leaderboardError}</p>}
    </div>
  );
}
