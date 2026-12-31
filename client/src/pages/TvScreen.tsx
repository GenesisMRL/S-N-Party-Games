import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  GAMES,
  localizeServerError,
  DEADSHIFT_TEAM_NAME_LENGTH,
  LANGUAGES,
  LANGUAGE_LABELS,
  paranormalSetupError,
  towerSetupValid,
  TOWER_TEAM_COLORS,
  TOWER_TEAM_SYMBOLS,
  type TowerTeamCount,
  t,
  type Language,
  type RoomState,
} from '@sn-party-games/shared';
import { socket } from '../lib/socket';
import { RoomThemeButton, useRoomTheme } from '../lib/roomTheme';
import { Character } from '../games/Character';
import { PauseContext } from '../games/useCountdown';
import { GameAudio, doodleAudioCue, paranormalAudioCue } from '../games/GameAudio';
import { KickButton, ManagePlayers } from './KickButton';
import { PartyAwards, SessionScoreboard } from './SessionScoreboard';
import './hub.css';

// Each game's TV view loads only when that game starts.
const TriviaRoyaleTv = lazy(() => import('../games/TriviaRoyaleTv').then((module) => ({ default: module.TriviaRoyaleTv })));
const ParanormalTv = lazy(() => import('../games/ParanormalTv').then((module) => ({ default: module.ParanormalTv })));
const ParanormalLobbySetup = lazy(() => import('../games/ParanormalTv').then((module) => ({ default: module.ParanormalLobbySetup })));
const DoodleTv = lazy(() => import('../games/DoodleTv').then((module) => ({ default: module.DoodleTv })));
const GunrunnersTv = lazy(() => import('../games/GunrunnersTv').then((module) => ({ default: module.GunrunnersTv })));
const TowerBlastersTv = lazy(() => import('../games/TowerBlastersTv').then((module) => ({ default: module.TowerBlastersTv })));
const ReactionRaceTv = lazy(() => import('../games/ReactionRace').then((module) => ({ default: module.ReactionRaceTv })));
const DeadshiftTv = lazy(() => import('../games/DeadshiftTv').then((module) => ({ default: module.DeadshiftTv })));
const HubBackdrop = lazy(() => import('./HubBackdrop'));
const HOST_SESSION_KEY = 'sn-party-games:host-resume';
const TEXT_SIZE_KEY = 'sn-party-games:tv-text';

/** Larger TV text for reading from the sofa. Scales every rem-based size on the page. */
function useLargeText() {
  const [large, setLarge] = useState(() => localStorage.getItem(TEXT_SIZE_KEY) === 'large');
  useEffect(() => {
    const root = document.documentElement;
    if (large) root.dataset.textSize = 'large';
    else delete root.dataset.textSize;
    localStorage.setItem(TEXT_SIZE_KEY, large ? 'large' : 'normal');
    return () => { delete root.dataset.textSize; };
  }, [large]);
  return [large, setLarge] as const;
}

export function TvScreen() {
  const [room, setRoom] = useState<RoomState | null>(null);
  const [network, setNetwork] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [teamName, setTeamName] = useState('');
  const [setupError, setSetupError] = useState<string | null>(null);
  const [connected, setConnected] = useState(socket.connected);
  const [remoteToken, setRemoteToken] = useState<string | null>(null);
  const [remoteQr, setRemoteQr] = useState<string | null>(null);
  const [largeText, setLargeText] = useLargeText();
  useRoomTheme(room?.theme);
  const languageRef = useRef<Language>('en');
  if (room) languageRef.current = room.language;

  const createRoom = useCallback(() => {
    setError(null);
    socket.timeout(5000).emit('tv:create-room', (timeout, result) => {
      if (timeout) setError(t(languageRef.current, 'hostConnectionExpired'));
      else if (!result.ok) setError(localizeServerError(languageRef.current, result.error));
      else {
        const { hostResumeToken, ...state } = result.data;
        sessionStorage.setItem(HOST_SESSION_KEY, hostResumeToken);
        setRoom(state);
      }
    });
  }, []);

  useEffect(() => {
    let activeConnection: string | undefined;
    const onState = (state: RoomState) => setRoom(state);
    const onConnect = () => {
      if (activeConnection === socket.id) return;
      activeConnection = socket.id;
      setConnected(true);
      if (socket.recovered) return;
      const token = sessionStorage.getItem(HOST_SESSION_KEY);
      if (!token) return createRoom();
      socket.timeout(5000).emit('tv:resume-room', token, (timeout, result) => {
        if (timeout) {
          setRoom(null);
          setError(t(languageRef.current, 'hostConnectionExpired'));
        } else if (!result.ok) {
          setRoom(null);
          setError(localizeServerError(languageRef.current, result.error));
        } else {
          setError(null);
          setRoom(result.data);
        }
      });
    };
    const onDisconnect = () => {
      activeConnection = undefined;
      setConnected(false);
    };
    const onClosed = (reason: string) => {
      setRoom(null);
      setError(localizeServerError(languageRef.current, reason));
    };

    socket.on('room:state', onState);
    socket.on('room:closed', onClosed);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.connect();
    if (socket.connected) onConnect();

    if (['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)) {
      fetch('/api/network')
        .then((res) => {
          if (!res.ok) throw new Error('Network address unavailable');
          return res.json();
        })
        .then((body: { ip: string }) => setNetwork(body.ip))
        .catch(() => setNetwork(window.location.hostname));
    } else {
      setNetwork(window.location.hostname);
    }

    return () => {
      socket.off('room:state', onState);
      socket.off('room:closed', onClosed);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.disconnect();
    };
  }, [createRoom]);

  // Only localhost needs replacing; public and LAN hosts already point at the client.
  const port = window.location.port ? `:${window.location.port}` : '';
  const joinUrl = room && network ? `${window.location.protocol}//${network}${port}/join/${room.code}` : null;

  useEffect(() => {
    if (!joinUrl) return;
    QRCode.toDataURL(joinUrl, { margin: 1, width: 520 }).then(setQrDataUrl);
  }, [joinUrl]);

  useEffect(() => {
    if (!room?.code || !connected) return;
    socket.emit('tv:remote-token', (result) => {
      if (result.ok) setRemoteToken(result.data);
      else setSetupError(localizeServerError(room?.language ?? 'en', result.error));
    });
  }, [room?.code, connected]);

  useEffect(() => {
    setTeamName(room?.deadshiftTeam ?? '');
  }, [room?.deadshiftTeam]);

  const remoteUrl = room && network && remoteToken
    ? `${window.location.protocol}//${network}${port}/remote/${room.code}#${remoteToken}` : null;
  useEffect(() => {
    if (!remoteUrl) { setRemoteQr(null); return; }
    let active = true;
    QRCode.toDataURL(remoteUrl, { margin: 1, width: 300 })
      .then((url) => { if (active) setRemoteQr(url); })
      .catch((err: unknown) => { console.error('Unable to generate TV remote QR:', err); if (active) setSetupError('Unable to generate TV remote QR.'); });
    return () => { active = false; };
  }, [remoteUrl]);

  if (!room) {
    return (
      <main className="tv tv-center cinematic-hub opening-room">
        <section className="opening-card" aria-live="polite" aria-busy={!error}>
          <span className="opening-sun" aria-hidden="true" />
          <p className="eyebrow">S&amp;N Party Games</p>
          <h1 className={error ? 'opening-error' : undefined}>{error ?? t(languageRef.current, 'openingRoom')}</h1>
          {!error && <>
            <p className="muted">{t(languageRef.current, 'openingRoomHint')}</p>
            <div className="opening-dots" aria-hidden="true"><span /><span /><span /></div>
          </>}
          {error && (
            <button type="button" className="btn primary" onClick={createRoom}>
              {t(languageRef.current, 'createNewRoom')}
            </button>
          )}
          <Link className="opening-home" to="/">{t(languageRef.current, 'backHome')}</Link>
        </section>
      </main>
    );
  }

  const lang = room.language;
  const remoteCode = (
    <aside className={`remote-qr ${room.phase === 'playing' ? 'remote-qr-playing' : ''}`}>
      <strong>{t(lang, 'tvRemoteQr')}</strong>
      {remoteQr && <img src={remoteQr} alt={t(lang, 'tvRemote')} />}
      <small>{t(lang, 'tvRemoteWarning')}</small>
    </aside>
  );
  const selectedGame = GAMES.find((game) => game.id === room.selectedGameId);
  const gameFinished =
    room.game?.stage === 'finished' ||
    room.paranormal?.stage === 'finished' ||
    room.doodle?.stage === 'finished' ||
    room.deadshift?.stage === 'finished' ||
    room.gunrunners?.stage === 'finished' ||
    room.tower?.stage === 'finished' ||
    room.reactionRace?.stage === 'finished';
  const isParanormal = selectedGame?.id === 'paranormal-village';
  const isDeadshift = selectedGame?.id === 'deadshift';
  const isTower = selectedGame?.id === 'tower-blasters';
  const towerReady = towerSetupValid(room.towerSetup, room.players.map((player) => player.id));
  const canStart =
    !!selectedGame &&
    room.players.length >= selectedGame.minPlayers &&
    room.players.length <= selectedGame.maxPlayers &&
    (!isParanormal || paranormalSetupError(room.players.length, room.paranormalSpecials) === null) &&
    (!isDeadshift || teamName.trim().length > 0) &&
    (!isTower || towerReady);

  function startGame() {
    setSetupError(null);
    if (!isDeadshift) return socket.emit('tv:start-game');
    socket.emit('tv:set-deadshift-team', teamName, (result) => {
      if (!result.ok) setSetupError(localizeServerError(lang, result.error));
      else socket.emit('tv:start-game');
    });
  }

  if (room.phase === 'playing') {
    const audio = room.reactionRace ? {
      game: 'race' as const, cue: `${room.reactionRace.stage === 'signal' ? 'go' : room.reactionRace.stage}:${room.reactionRace.round}`,
    } : room.game ? {
      game: 'trivia' as const, cue: `${room.game.stage}:${room.game.act}:${room.game.round}:${room.game.questionNumber}`,
    } : room.tower ? {
      game: 'tower' as const, cue: `${room.tower.explosion ? 'hit' : room.tower.projectile ? 'shot' : room.tower.stage}:${room.tower.activeId}`,
    } : room.gunrunners ? {
      game: 'gunrunners' as const, cue: `${room.gunrunners.stage === 'racing' ? 'go:' : ''}${room.gunrunners.stage}:${Math.ceil(room.gunrunners.countdownMs / 1000)}`,
      actionCount: room.gunrunners.collisionCount,
    } : room.paranormal ? {
      game: 'paranormal' as const, cue: paranormalAudioCue(room.paranormal), endsInMs: room.paranormal.endsInMs,
    } : room.doodle ? {
      game: 'doodle' as const, cue: doodleAudioCue(room.doodle), endsInMs: room.doodle.endsInMs,
      actionCount: room.doodle.strokes.length,
    } : room.deadshift ? {
      game: 'deadshift' as const, cue: room.deadshift.explosions.length ? `hit:${room.deadshift.explosions.at(-1)?.id}` :
        `${room.deadshift.stage}:${room.deadshift.round}:${room.deadshift.kills}`,
      actionCount: room.deadshift.shotCount,
    } : null;
    return (
      <main className={`tv tv-playing${room.gunrunners ? ' gr-tv-shell' : ''}${room.game ? ' trivia-tv-shell' : ''}`}>
        {!connected && <p className="error" role="status">{t(lang, 'reconnectingTo', { game: selectedGame?.name ?? '' })}</p>}
        <PauseContext.Provider value={room.paused}>
        <Suspense fallback={<div className="tv-center game-loading" aria-busy="true"><p>{selectedGame?.name}</p></div>}>
        {room.paranormal ? (
          <ParanormalTv view={room.paranormal} players={room.players} language={lang} paused={room.paused} />
        ) : room.game ? (
          <TriviaRoyaleTv view={room.game} players={room.players} language={lang} canContinue={connected && !room.paused}
            theme={room.theme} paused={room.paused} />
        ) : room.doodle ? (
          <DoodleTv view={room.doodle} players={room.players} language={lang} paused={room.paused} />
        ) : room.deadshift ? (
          <DeadshiftTv view={room.deadshift} players={room.players} language={lang} theme={room.theme} />
        ) : room.gunrunners ? (
          <GunrunnersTv view={room.gunrunners} players={room.players} language={lang} theme={room.theme} />
        ) : room.tower ? (
          <TowerBlastersTv view={room.tower} players={room.players} language={lang} theme={room.theme} />
        ) : room.reactionRace ? (
          <ReactionRaceTv view={room.reactionRace} players={room.players} language={lang} paused={room.paused} />
        ) : (
          <div className="tv-center">
            <p className="eyebrow">{t(lang, 'nowPlaying')}</p>
            <h1>{selectedGame?.name}</h1>
            <p className="muted">{t(lang, 'notBuilt')}</p>
          </div>
        )}
        </Suspense>
        </PauseContext.Provider>
        {gameFinished && <PartyAwards session={room.session} players={room.players} language={lang} />}
        {room.paused && <div className="pause-banner" role="status">{t(lang, 'paused')}</div>}
        {room.paused && <ManagePlayers players={room.players} language={lang} disabled={!connected} />}
        <div className={`tv-actions${gameFinished ? ' tv-actions-finished' : ''}`}>
          <button type="button" className="btn back-to-lobby" onClick={() => socket.emit('tv:back-to-lobby')}>
            {t(lang, gameFinished ? 'returnToLobby' : 'backToLobby')}
          </button>
          <RoomThemeButton room={room} connected={connected} />
          {audio && <GameAudio key={audio.game} {...audio} paused={room.paused} language={lang} />}
        </div>
        {remoteCode}
      </main>
    );
  }

  return (
    <main className="tv lobby cinematic-hub">
      <Suspense fallback={null}><HubBackdrop night={room.theme === 'night'} /></Suspense>
      {!connected && <p className="error" role="status">{t(lang, 'reconnecting')}</p>}
      <section className="join-panel">
        <p className="eyebrow">{t(lang, 'joinAt')}</p>
        {qrDataUrl ? (
          <img className="qr" src={qrDataUrl} alt={t(lang, 'qrAlt', { code: room.code })} />
        ) : (
          <div className="qr placeholder" />
        )}
        <p className="join-url">{joinUrl}</p>
        <p className="room-code">
          {t(lang, 'roomLabel')} <strong>{room.code}</strong>
        </p>
        {remoteCode}
      </section>

      <section className="lobby-main">
        <h2>{t(lang, 'playersHeading', { count: room.players.length })}</h2>
        <ul className="player-list">
          {room.players.length === 0 && <li className="muted">{t(lang, 'waitingForPlayers')}</li>}
          {room.players.map((player) => (
            <li key={player.id} className="chip character-name">
              <Character player={player} />
              {player.name}
              <KickButton player={player} language={lang} disabled={!connected} onError={setSetupError} />
            </li>
          ))}
        </ul>
        <SessionScoreboard session={room.session} players={room.players} language={lang} connected={connected} />

        <div className="lobby-heading">
          <h2>{t(lang, 'pickGame')}</h2>
          <div className="lobby-tools">
            <div className="language-toggle" role="group" aria-label={t(lang, 'languageHeading')}>
              {LANGUAGES.map((code: Language) => (
                <button
                  key={code}
                  type="button"
                  className={`btn ${lang === code ? 'primary' : ''}`}
                  aria-pressed={lang === code}
                  onClick={() => socket.emit('tv:set-language', code, () => undefined)}
                >
                  {LANGUAGE_LABELS[code]}
                </button>
              ))}
            </div>
            <RoomThemeButton room={room} connected={connected} />
            <button type="button" className={`btn text-size-toggle${largeText ? ' primary' : ''}`} aria-pressed={largeText}
              onClick={() => setLargeText(!largeText)}>
              <span aria-hidden="true">Aa</span> {t(lang, 'largeText')}
            </button>
            <GameAudio game="lobby" cue="lobby" paused={false} language={lang} />
          </div>
        </div>
        <div className="game-grid">
          {GAMES.map((game) => (
            <button
              key={game.id}
              type="button"
              className={`game-card game-card--${game.id} ${room.selectedGameId === game.id ? 'selected' : ''}`}
              aria-pressed={room.selectedGameId === game.id}
              onClick={() => socket.emit('tv:select-game', game.id)}
            >
              <strong>{game.name}</strong>
              <span>{game.description[lang]}</span>
              <small>{t(lang, 'playersRange', { min: game.minPlayers, max: game.maxPlayers })}</small>
            </button>
          ))}
        </div>

        {isParanormal && (
          <Suspense fallback={null}><ParanormalLobbySetup specials={room.paranormalSpecials} playerCount={room.players.length} language={lang} /></Suspense>
        )}

        {isDeadshift && (
          <label className="stack">
            {t(lang, 'dsTeamName')}
            <input className="input" value={teamName} onChange={(event) => setTeamName(event.target.value)} maxLength={DEADSHIFT_TEAM_NAME_LENGTH} placeholder={t(lang, 'dsTeamPlaceholder')} />
          </label>
        )}
        {isTower && (
          <section className="tb-lobby">
            <h3>{t(lang, 'tbMode')}</h3>
            <div className="tb-mode-options">
              {([0, 2, 3, 4] as TowerTeamCount[]).map((count) => (
                <button key={count} type="button" className={`btn ${room.towerSetup.teamCount === count ? 'primary' : ''}`}
                  aria-pressed={room.towerSetup.teamCount === count}
                  onClick={() => socket.emit('tv:set-tower-mode', count, (result) => setSetupError(result.ok ? null : localizeServerError(lang, result.error)))}>
                  {count === 0 ? t(lang, 'tbFree') : t(lang, 'tbTeams', { count })}
                </button>
              ))}
            </div>
            {room.towerSetup.teamCount > 0 && <>
              <p>{t(lang, 'tbChooseTeam')}</p>
              <ul>{room.players.map((player) => {
                const team = room.towerSetup.teams[player.id];
                return <li key={player.id} style={{ color: team === undefined ? undefined : TOWER_TEAM_COLORS[team] }}>
                  {player.name} · {team === undefined ? '—' : `${TOWER_TEAM_SYMBOLS[team]} ${t(lang, 'tbTeam', { number: team + 1 })}`}
                </li>;
              })}</ul>
              {!towerReady && <p className="error">{t(lang, 'tbTeamsNeeded')}</p>}
            </>}
          </section>
        )}
        {setupError && <p className="error">{setupError}</p>}
        <button type="button" className="btn primary start" disabled={!canStart} onClick={startGame}>
          {selectedGame
            ? canStart
              ? t(lang, 'startGame', { name: selectedGame.name })
              : isDeadshift && !teamName.trim() && room.players.length >= selectedGame.minPlayers && room.players.length <= selectedGame.maxPlayers
              ? t(lang, 'dsTeamPlaceholder')
              : isTower && !towerReady && room.players.length >= selectedGame.minPlayers
              ? t(lang, 'tbTeamsNeeded')
              : t(lang, 'gameNeedsPlayers', { name: selectedGame.name, min: selectedGame.minPlayers, max: selectedGame.maxPlayers })
            : t(lang, 'pickGameToStart')}
        </button>
      </section>
    </main>
  );
}
