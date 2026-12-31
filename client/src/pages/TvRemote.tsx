import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  DEADSHIFT_TEAM_NAME_LENGTH, GAMES, LANGUAGES, LANGUAGE_LABELS, TOWER_TEAM_COLORS, TOWER_TEAM_SYMBOLS,
  localizeServerError, paranormalSetupError, towerSetupValid, t,
  type Language, type Result, type RoomState, type TowerTeamCount,
} from '@sn-party-games/shared';
import { socket } from '../lib/socket';
import { RoomThemeButton, useRoomTheme } from '../lib/roomTheme';
import { ParanormalLobbySetup } from '../games/ParanormalTv';
import { TriviaRules } from '../games/TriviaRoyaleTv';
import { ManagePlayers } from './KickButton';

export function TvRemote() {
  const { code = '' } = useParams();
  const [room, setRoom] = useState<RoomState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(socket.connected);
  const [teamName, setTeamName] = useState('');
  const languageRef = useRef<Language>(room?.language ?? 'en');
  languageRef.current = room?.language ?? 'en';
  useRoomTheme(room?.theme);

  useEffect(() => {
    const token = window.location.hash.slice(1);
    const onState = (state: RoomState) => setRoom(state);
    const onClosed = (reason: string) => { setRoom(null); setError(localizeServerError(languageRef.current, reason)); };
    const onConnect = () => {
      setConnected(true);
      socket.emit('remote:join', { code, token }, (result) => {
        if (result.ok) { setRoom(result.data); setError(null); }
        else { setRoom(null); setError(localizeServerError(lang, result.error)); }
      });
    };
    const onDisconnect = () => setConnected(false);
    socket.on('room:state', onState);
    socket.on('room:closed', onClosed);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.connect();
    if (socket.connected) onConnect();
    return () => {
      socket.off('room:state', onState);
      socket.off('room:closed', onClosed);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.disconnect();
    };
  }, [code]);

  useEffect(() => { setTeamName(room?.deadshiftTeam ?? ''); }, [room?.deadshiftTeam]);
  const lang = room?.language ?? 'en';
  const done = (result: Result<null>) => setError(result.ok ? null : localizeServerError(lang, result.error));
  if (!room) return <main className="mobile-controller controller center"><h1>{error ?? t(lang, 'remoteConnecting')}</h1><Link to="/">{t(lang, 'backHome')}</Link></main>;

  const selected = GAMES.find((game) => game.id === room.selectedGameId);
  const gameFinished =
    room.game?.stage === 'finished' ||
    room.paranormal?.stage === 'finished' ||
    room.doodle?.stage === 'finished' ||
    room.deadshift?.stage === 'finished' ||
    room.gunrunners?.stage === 'finished' ||
    room.tower?.stage === 'finished' ||
    room.reactionRace?.stage === 'finished';
  const towerReady = towerSetupValid(room.towerSetup, room.players.map((player) => player.id));
  const canStart = !!selected && room.players.length >= selected.minPlayers && room.players.length <= selected.maxPlayers
    && (selected.id !== 'paranormal-village' || paranormalSetupError(room.players.length, room.paranormalSpecials) === null)
    && (selected.id !== 'deadshift' || !!teamName.trim())
    && (selected.id !== 'tower-blasters' || towerReady);

  function start() {
    if (selected?.id === 'deadshift') {
      socket.emit('tv:set-deadshift-team', teamName, (result) => {
        done(result);
        if (result.ok) socket.emit('tv:start-game');
      });
    } else socket.emit('tv:start-game');
  }

  return <main className="mobile-controller controller remote-controller">
    <h1>{t(lang, 'tvRemote')}</h1>
    <p>{t(lang, 'roomLabel')} {room.code} · {t(lang, 'playersHeading', { count: room.players.length })}</p>
    <RoomThemeButton room={room} connected={connected} />
    {!connected && <p className="error">{t(lang, 'reconnecting')}</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {room.phase === 'playing' ? <div className={`stack${gameFinished ? ' tv-actions-finished' : ''}`}>
      <h2>{room.paused ? t(lang, 'paused') : selected?.name}</h2>
      {room.game?.stage === 'rules' && <TriviaRules key={room.game.act} view={room.game} lang={lang} canContinue={connected && !room.paused} />}
      <button className="btn primary" type="button" disabled={!connected} onClick={() => socket.emit('tv:set-paused', !room.paused, done)}>
        {t(lang, room.paused ? 'resume' : 'pause')}
      </button>
      <button className="btn back-to-lobby" type="button" disabled={!connected} onClick={() => socket.emit('tv:back-to-lobby')}>{t(lang, gameFinished ? 'returnToLobby' : 'backToLobby')}</button>
      <ManagePlayers players={room.players} language={lang} disabled={!connected} />
    </div> : <>
      <div className="language-toggle">
        {LANGUAGES.map((language: Language) => <button key={language} className={`btn ${lang === language ? 'primary' : ''}`} type="button" aria-pressed={lang === language} onClick={() => socket.emit('tv:set-language', language, done)}>{LANGUAGE_LABELS[language]}</button>)}
      </div>
      <h2>{t(lang, 'pickGame')}</h2>
      <div className="remote-games">
        {GAMES.map((game) => <button key={game.id} type="button" className={`btn ${game.id === room.selectedGameId ? 'primary' : ''}`} onClick={() => socket.emit('tv:select-game', game.id)}>{game.name}</button>)}
      </div>
      {selected?.id === 'paranormal-village' && <ParanormalLobbySetup specials={room.paranormalSpecials} playerCount={room.players.length} language={lang} />}
      {selected?.id === 'deadshift' && <label className="stack">{t(lang, 'dsTeamName')}<input className="input" value={teamName} onChange={(event) => setTeamName(event.target.value)} maxLength={DEADSHIFT_TEAM_NAME_LENGTH} placeholder={t(lang, 'dsTeamPlaceholder')} /></label>}
      {selected?.id === 'tower-blasters' && <section className="tb-lobby">
        <h3>{t(lang, 'tbMode')}</h3>
        <div className="tb-mode-options">{([0, 2, 3, 4] as TowerTeamCount[]).map((count) => <button key={count} type="button" className={`btn ${room.towerSetup.teamCount === count ? 'primary' : ''}`} aria-pressed={room.towerSetup.teamCount === count} onClick={() => socket.emit('tv:set-tower-mode', count, done)}>{count === 0 ? t(lang, 'tbFree') : t(lang, 'tbTeams', { count })}</button>)}</div>
        {room.towerSetup.teamCount > 0 && <><p>{t(lang, 'tbChooseTeam')}</p><ul>{room.players.map((player) => {
          const team = room.towerSetup.teams[player.id];
          return <li key={player.id} style={{ color: team === undefined ? undefined : TOWER_TEAM_COLORS[team] }}>{player.name} · {team === undefined ? '—' : `${TOWER_TEAM_SYMBOLS[team]} ${t(lang, 'tbTeam', { number: team + 1 })}`}</li>;
        })}</ul>{!towerReady && <p className="error">{t(lang, 'tbTeamsNeeded')}</p>}</>}
      </section>}
      <button type="button" className="btn primary start" disabled={!connected || !canStart} onClick={start}>{selected ? t(lang, 'startGame', { name: selected.name }) : t(lang, 'pickGameToStart')}</button>
      <ManagePlayers players={room.players} language={lang} disabled={!connected} />
    </>}
  </main>;
}
