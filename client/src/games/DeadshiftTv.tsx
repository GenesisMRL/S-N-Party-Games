import { t, type DeadshiftView, type Language, type Player, type RoomTheme } from '@sn-party-games/shared';
import { DeadshiftArena } from './DeadshiftArena';
import './deadshift.css';

const COLORS = ['#62d1e8', '#f4b65d', '#a8dd79', '#ed7e95', '#bd99ec', '#e9da75', '#75dbc1', '#f29267'];

export function DeadshiftTv({ view, players, language: lang, theme }: { view: DeadshiftView; players: Player[]; language: Language; theme: RoomTheme }) {
  return (
    <div className="ds-tv">
      <header className="ds-tv-header">
        <strong>DEADSHIFT <span> / {view.team}</span></strong>
        <span>{view.stage === 'break' ? t(lang, 'dsBreak', { seconds: Math.ceil(view.breakMs / 1000) }) : t(lang, 'dsRound', { round: view.round })}</span>
        <span>{t(lang, 'dsKilled', { kills: view.kills })}</span>
      </header>
      {view.stage !== 'finished' && <DeadshiftArena view={view} players={players} theme={theme} />}
      <div className="ds-tv-players">
        {view.players.filter((p) => p.connected).map((player, index) => (
          <span key={player.id} style={{ borderColor: COLORS[index % COLORS.length] }}>
            {players.find((p) => p.id === player.id)?.name}: ${player.money} · {Math.ceil(player.health)} HP
          </span>
        ))}
      </div>
      {view.stage === 'finished' && (
        <div className="ds-result">
          <h1>{t(lang, 'dsWiped')}</h1>
          <p>{t(lang, 'dsSurvived', { rounds: view.roundsSurvived })} · {t(lang, 'dsKilled', { kills: view.kills })}</p>
          <h2>{t(lang, 'dsLeaderboard')}</h2>
          {view.leaderboardError && <p className="error">{view.leaderboardError}</p>}
          {!view.leaderboard.length && <p>{t(lang, 'dsNoScores')}</p>}
          <ol>{view.leaderboard.slice(0, 10).map((entry, index) => (
            <li key={index}><b>{entry.team}</b> · {entry.map} · {t(lang, 'dsSurvived', { rounds: entry.rounds })} · {t(lang, 'dsKilled', { kills: entry.kills })}</li>
          ))}</ol>
        </div>
      )}
      {view.stage !== 'finished' && view.leaderboardError && <p className="error">{view.leaderboardError}</p>}
    </div>
  );
}
