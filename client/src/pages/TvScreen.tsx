import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  GAMES,
  DEADSHIFT_TEAM_NAME_LENGTH,
  LANGUAGES,
  LANGUAGE_LABELS,
  paranormalSetupError,
  t,
  type Language,
  type RoomState,
} from '@sn-party-games/shared';
import { socket } from '../lib/socket';
import { TriviaRoyaleTv } from '../games/TriviaRoyaleTv';
import { ParanormalLobbySetup, ParanormalTv } from '../games/ParanormalTv';
import { DoodleTv } from '../games/DoodleTv';
import { DeadshiftTv } from '../games/DeadshiftTv';

export function TvScreen() {
  const [room, setRoom] = useState<RoomState | null>(null);
  const [network, setNetwork] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [teamName, setTeamName] = useState('');
  const [setupError, setSetupError] = useState<string | null>(null);

  const createRoom = useCallback(() => {
    setError(null);
    socket.emit('tv:create-room', (result) => {
      if (result.ok) setRoom(result.data);
      else setError(result.error);
    });
  }, []);

  useEffect(() => {
    const onState = (state: RoomState) => setRoom(state);
    const onClosed = (reason: string) => {
      setRoom(null);
      setError(reason);
    };

    socket.on('room:state', onState);
    socket.on('room:closed', onClosed);
    socket.connect();
    socket.once('connect', createRoom);
    if (socket.connected) createRoom();

    fetch('/api/network')
      .then((res) => res.json())
      .then((body: { ip: string }) => setNetwork(body.ip))
      .catch(() => setNetwork(window.location.hostname));

    return () => {
      socket.off('room:state', onState);
      socket.off('room:closed', onClosed);
      socket.disconnect();
    };
  }, [createRoom]);

  // Phones must reach the server over the LAN, so the QR code uses the machine's LAN address
  // rather than whatever host the TV browser happens to be using.
  const port = window.location.port ? `:${window.location.port}` : '';
  const joinUrl = room && network ? `${window.location.protocol}//${network}${port}/join/${room.code}` : null;

  useEffect(() => {
    if (!joinUrl) return;
    QRCode.toDataURL(joinUrl, { margin: 1, width: 520 }).then(setQrDataUrl);
  }, [joinUrl]);

  if (!room) {
    return (
      <main className="tv tv-center">
        <h1>{error ?? t('en', 'openingRoom')}</h1>
        {error && (
          <button type="button" className="btn primary" onClick={createRoom}>
            {t('en', 'createNewRoom')}
          </button>
        )}
        <Link to="/">{t('en', 'backHome')}</Link>
      </main>
    );
  }

  const lang = room.language;
  const selectedGame = GAMES.find((game) => game.id === room.selectedGameId);
  const isParanormal = selectedGame?.id === 'paranormal-village';
  const isDeadshift = selectedGame?.id === 'deadshift';
  const canStart =
    !!selectedGame &&
    room.players.length >= selectedGame.minPlayers &&
    room.players.length <= selectedGame.maxPlayers &&
    (!isParanormal || paranormalSetupError(room.players.length, room.paranormalSpecials) === null) &&
    (!isDeadshift || teamName.trim().length > 0);

  function startGame() {
    setSetupError(null);
    if (!isDeadshift) return socket.emit('tv:start-game');
    socket.emit('tv:set-deadshift-team', teamName, (result) => {
      if (!result.ok) setSetupError(result.error);
      else socket.emit('tv:start-game');
    });
  }

  if (room.phase === 'playing') {
    return (
      <main className="tv">
        {room.paranormal ? (
          <ParanormalTv view={room.paranormal} players={room.players} language={lang} />
        ) : room.game ? (
          <TriviaRoyaleTv view={room.game} players={room.players} language={lang} />
        ) : room.doodle ? (
          <DoodleTv view={room.doodle} players={room.players} language={lang} />
        ) : room.deadshift ? (
          <DeadshiftTv view={room.deadshift} players={room.players} language={lang} />
        ) : (
          <div className="tv-center">
            <p className="eyebrow">{t(lang, 'nowPlaying')}</p>
            <h1>{selectedGame?.name}</h1>
            <p className="muted">{t(lang, 'notBuilt')}</p>
          </div>
        )}
        <button type="button" className="btn back-to-lobby" onClick={() => socket.emit('tv:back-to-lobby')}>
          {t(lang, 'backToLobby')}
        </button>
      </main>
    );
  }

  return (
    <main className="tv lobby">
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
      </section>

      <section className="lobby-main">
        <h2>{t(lang, 'playersHeading', { count: room.players.length })}</h2>
        <ul className="player-list">
          {room.players.length === 0 && <li className="muted">{t(lang, 'waitingForPlayers')}</li>}
          {room.players.map((player) => (
            <li key={player.id} className="chip">
              {player.name}
            </li>
          ))}
        </ul>

        <div className="lobby-heading">
          <h2>{t(lang, 'pickGame')}</h2>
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
        </div>
        <div className="game-grid">
          {GAMES.map((game) => (
            <button
              key={game.id}
              type="button"
              className={`game-card ${room.selectedGameId === game.id ? 'selected' : ''}`}
              onClick={() => socket.emit('tv:select-game', game.id)}
            >
              <strong>{game.name}</strong>
              <span>{game.description}</span>
              <small>{t(lang, 'playersRange', { min: game.minPlayers, max: game.maxPlayers })}</small>
            </button>
          ))}
        </div>

        {isParanormal && (
          <ParanormalLobbySetup specials={room.paranormalSpecials} playerCount={room.players.length} language={lang} />
        )}

        {isDeadshift && (
          <label className="stack">
            {t(lang, 'dsTeamName')}
            <input className="input" value={teamName} onChange={(event) => setTeamName(event.target.value)} maxLength={DEADSHIFT_TEAM_NAME_LENGTH} placeholder={t(lang, 'dsTeamPlaceholder')} />
          </label>
        )}
        {setupError && <p className="error">{setupError}</p>}
        <button type="button" className="btn primary start" disabled={!canStart} onClick={startGame}>
          {selectedGame
            ? canStart
              ? t(lang, 'startGame', { name: selectedGame.name })
              : isDeadshift && !teamName.trim() && room.players.length >= selectedGame.minPlayers && room.players.length <= selectedGame.maxPlayers
              ? t(lang, 'dsTeamPlaceholder')
              : t(lang, 'gameNeedsPlayers', { name: selectedGame.name, min: selectedGame.minPlayers, max: selectedGame.maxPlayers })
            : t(lang, 'pickGameToStart')}
        </button>
      </section>
    </main>
  );
}
