import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { GAMES, LANGUAGES, LANGUAGE_LABELS, MAX_NAME_LENGTH, TOWER_TEAM_COLORS, TOWER_TEAM_SYMBOLS, localizeServerError, t, type DoodleAction, type Language, type DoodlePrivateView, type ParanormalAction, type ParanormalPrivateView, type Result, type RoomPreview, type RoomState } from '@sn-party-games/shared';
import { socket } from '../lib/socket';
import { useRoomTheme } from '../lib/roomTheme';
import type { TriviaAction } from '../games/TriviaRoyaleController';
import { useControllerHaptics } from '../games/useHaptics';

// Each game's controller loads only when that game starts.
const TriviaRoyaleController = lazy(() => import('../games/TriviaRoyaleController').then((module) => ({ default: module.TriviaRoyaleController })));
const ParanormalController = lazy(() => import('../games/ParanormalController').then((module) => ({ default: module.ParanormalController })));
const DoodleController = lazy(() => import('../games/DoodleController').then((module) => ({ default: module.DoodleController })));
const DeadshiftController = lazy(() => import('../games/DeadshiftController').then((module) => ({ default: module.DeadshiftController })));
const GunrunnersController = lazy(() => import('../games/GunrunnersController').then((module) => ({ default: module.GunrunnersController })));
const TowerBlastersController = lazy(() => import('../games/TowerBlastersController').then((module) => ({ default: module.TowerBlastersController })));
const ReactionRaceController = lazy(() => import('../games/ReactionRace').then((module) => ({ default: module.ReactionRaceController })));

const NAME_STORAGE_KEY = 'sn-party-games:player-name';
const RESUME_TOKEN_PREFIX = 'sn-party-games:resume:';
const LANGUAGE_STORAGE_KEY = 'sn-party-games:phone-language';

function storedLanguage(): Language | null {
  const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
  return LANGUAGES.includes(stored as Language) ? stored as Language : null;
}

/** Lets each phone pick its own language; the TV keeps the room language. */
function PhoneLanguage({ value, onChange }: { value: Language; onChange: (language: Language) => void }) {
  return <div className="language-toggle phone-language" role="group" aria-label={t(value, 'phoneLanguage')}>
    {LANGUAGES.map((code) => <button key={code} type="button" className={`btn ${value === code ? 'primary' : ''}`}
      aria-pressed={value === code} onClick={() => onChange(code)}>{LANGUAGE_LABELS[code]}</button>)}
  </div>;
}

export function Controller() {
  const { code = '' } = useParams();
  const roomCode = code.toUpperCase();

  const [name, setName] = useState(() => localStorage.getItem(NAME_STORAGE_KEY) ?? '');
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [preview, setPreview] = useState<RoomPreview | null>(null);
  const [secret, setSecret] = useState<ParanormalPrivateView | null>(null);
  const [doodleSecret, setDoodleSecret] = useState<DoodlePrivateView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [closedReason, setClosedReason] = useState<string | null>(null);
  const [kicked, setKicked] = useState(false);
  const [phoneLanguage, setPhoneLanguage] = useState<Language | null>(storedLanguage);
  const [connected, setConnected] = useState(socket.connected);
  useRoomTheme(room?.theme ?? preview?.theme);
  useControllerHaptics(room, playerId, secret, doodleSecret);
  const lang = phoneLanguage ?? room?.language ?? preview?.language ?? 'en';
  const choosePhoneLanguage = (language: Language) => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    setPhoneLanguage(language);
  };
  const languageRef = useRef(lang);
  languageRef.current = lang;

  useEffect(() => {
    let connectedOnce = false;
    const onState = (state: RoomState) => {
      setRoom(state);
      setPreview({ code: state.code, phase: state.phase, language: state.language, theme: state.theme, selectedGameId: state.selectedGameId });
    };
    const resume = () => {
      socket.emit('player:preview-room', roomCode, (result) => {
        if (result.ok) setPreview(result.data);
        else setError(localizeServerError(languageRef.current, result.error));
      });
      const resumeToken = localStorage.getItem(`${RESUME_TOKEN_PREFIX}${roomCode}`);
      if (!resumeToken) return;
      socket.emit('player:join', {
        roomCode,
        name: localStorage.getItem(NAME_STORAGE_KEY) ?? '',
        resumeToken,
      }, (result) => {
        if (result.ok) {
          setError(null);
          setPlayerId(result.data.playerId);
          setRoom(result.data.state);
          setPreview({
            code: result.data.state.code,
            phase: result.data.state.phase,
            language: result.data.state.language,
            theme: result.data.state.theme,
            selectedGameId: result.data.state.selectedGameId,
          });
        } else {
          setError(localizeServerError(languageRef.current, result.error));
        }
      });
    };
    const onConnect = () => {
      setConnected(true);
      if (connectedOnce && !socket.recovered) {
        setPlayerId(null);
        setRoom(null);
        setSecret(null);
        setDoodleSecret(null);
      }
      resume();
      connectedOnce = true;
    };
    const onDisconnect = () => setConnected(false);
    const onSecret = (view: ParanormalPrivateView) => setSecret(view);
    const onDoodleSecret = (view: DoodlePrivateView) => setDoodleSecret(view);
    const onClosed = (reason: string) => {
      setClosedReason(localizeServerError(languageRef.current, reason));
      setPlayerId(null);
      setRoom(null);
      setSecret(null);
      setDoodleSecret(null);
    };

    socket.on('room:state', onState);
    socket.on('paranormal:private', onSecret);
    socket.on('doodle:private', onDoodleSecret);
    const onKicked = () => {
      localStorage.removeItem(`${RESUME_TOKEN_PREFIX}${roomCode}`);
      setKicked(true);
      setPlayerId(null);
      setRoom(null);
      setSecret(null);
      setDoodleSecret(null);
    };
    socket.on('room:closed', onClosed);
    socket.on('player:kicked', onKicked);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.connect();
    if (socket.connected) onConnect();

    return () => {
      socket.off('room:state', onState);
      socket.off('paranormal:private', onSecret);
      socket.off('doodle:private', onDoodleSecret);
      socket.off('room:closed', onClosed);
      socket.off('player:kicked', onKicked);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.disconnect();
    };
  }, [roomCode]);

  // Secret roles only exist while a Paranormal Village game is running.
  useEffect(() => {
    if (!room?.paranormal) setSecret(null);
  }, [room?.paranormal]);

  useEffect(() => {
    if (!room?.doodle) setDoodleSecret(null);
  }, [room?.doodle]);

  function handleJoin(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    setError(null);
    socket.emit('player:join', {
      roomCode,
      name: trimmed,
      resumeToken: localStorage.getItem(`${RESUME_TOKEN_PREFIX}${roomCode}`) ?? undefined,
    }, (result) => {
      if (result.ok) {
        setKicked(false);
        localStorage.setItem(NAME_STORAGE_KEY, trimmed);
        localStorage.setItem(`${RESUME_TOKEN_PREFIX}${roomCode}`, result.data.resumeToken);
        setPlayerId(result.data.playerId);
        setRoom(result.data.state);
        setPreview({
          code: result.data.state.code,
          phase: result.data.state.phase,
          language: result.data.state.language,
          theme: result.data.state.theme,
          selectedGameId: result.data.state.selectedGameId,
        });
      } else {
        setError(localizeServerError(lang, result.error));
      }
    });
  }

  function handleTriviaAction(action: TriviaAction): Promise<string | null> {
    return new Promise((resolve) => {
      const done = (result: Result<null>) => resolve(result.ok ? null : localizeServerError(lang, result.error));
      switch (action.type) {
        case 'vote':
          socket.emit('player:vote', { index: action.index }, done);
          break;
        case 'bet':
          socket.emit('player:bet', { amount: action.amount }, done);
          break;
        case 'answer':
          socket.emit('player:answer', { choice: action.choice }, done);
          break;
        case 'target':
          socket.emit('player:target', { playerId: action.playerId }, done);
          break;
      }
    });
  }

  function handleParanormalAction(action: ParanormalAction): Promise<string | null> {
    return new Promise((resolve) => {
      socket.emit('player:paranormal', action, (result: Result<null>) => resolve(result.ok ? null : localizeServerError(lang, result.error)));
    });
  }

  function handleDoodleAction(action: DoodleAction): Promise<string | null> {
    return new Promise((resolve) => {
      socket.emit('player:doodle', action, (result: Result<null>) => resolve(result.ok ? null : localizeServerError(lang, result.error)));
    });
  }

  if (closedReason) {
    return (
      <main className="mobile-controller controller center">
        <h1>{t(lang, 'roomClosed')}</h1>
        <p className="muted">{closedReason}</p>
        <Link className="btn primary" to="/">
          {t(lang, 'backHome')}
        </Link>
      </main>
    );
  }

  if (kicked && (!playerId || !room)) {
    return (
      <main className="mobile-controller controller center">
        <h1>{t(lang, 'kickedTitle')}</h1>
        <p className="muted">{t(lang, 'kickedHint', { code: roomCode })}</p>
        <button type="button" className="btn primary" onClick={() => setKicked(false)}>{t(lang, 'joinAgain')}</button>
        <Link to="/">{t(lang, 'backHome')}</Link>
      </main>
    );
  }

  if (!playerId || !room) {
    return (
      <main className="mobile-controller controller center">
        <PhoneLanguage value={lang} onChange={choosePhoneLanguage} />
        <p className="eyebrow">{t(lang, 'roomLabel')}</p>
        <h1 className="room-code-big">{roomCode}</h1>
        <form className="stack" onSubmit={handleJoin}>
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t(lang, 'yourName')}
            maxLength={MAX_NAME_LENGTH}
            autoComplete="nickname"
            autoFocus
          />
          <button type="submit" className="btn primary" disabled={name.trim().length === 0}>
            {t(lang, 'joinGame')}
          </button>
        </form>
        {error && <p className="error">{error}</p>}
      </main>
    );
  }

  if (room.paused) {
    return <main className="mobile-controller controller controller-paused center" role="status">
      <section className="controller-paused-card">
        <p className="eyebrow">{t(lang, 'gameInProgress')}</p>
        <h1>{t(lang, 'paused')}</h1>
        <p className="muted">{t(lang, 'pausedHint')}</p>
      </section>
    </main>;
  }

  const selectedGame = GAMES.find((game) => game.id === room.selectedGameId);
  const reconnecting = !connected && <p className="error" role="status">
    {room.phase === 'playing' && selectedGame ? t(lang, 'reconnectingTo', { game: selectedGame.name }) : t(lang, 'reconnecting')}
  </p>;
  const loading = <p className="muted controller-loading" aria-busy="true">{selectedGame?.name}</p>;

  if (room.phase === 'playing' && room.deadshift) {
    return <main className="mobile-controller ds-controller-main">
      {reconnecting}
      <Suspense fallback={loading}><DeadshiftController playerId={playerId} view={room.deadshift} language={lang} /></Suspense>
    </main>;
  }

  if (room.phase === 'playing' && room.gunrunners) {
    return <main className="mobile-controller gr-controller-main">
      {reconnecting}
      <Suspense fallback={loading}><GunrunnersController playerId={playerId} view={room.gunrunners} language={lang} /></Suspense>
    </main>;
  }

  if (room.phase === 'playing' && room.tower) {
    return <main className="mobile-controller tb-controller-main">
      {reconnecting}
      <Suspense fallback={loading}><TowerBlastersController playerId={playerId} view={room.tower} language={lang} /></Suspense>
    </main>;
  }

  if (room.phase === 'playing' && room.reactionRace) {
    return <main className="mobile-controller">
      {reconnecting}
      <Suspense fallback={loading}><ReactionRaceController playerId={playerId} view={room.reactionRace} language={lang} connected={connected} /></Suspense>
    </main>;
  }

  return (
    <main className="mobile-controller controller center">
      {reconnecting}
      {room.phase === 'playing' ? (
        <Suspense fallback={loading}>{room.paranormal ? (
          <ParanormalController
            playerId={playerId}
            players={room.players}
            view={room.paranormal}
            secret={secret}
            language={lang}
            onAction={handleParanormalAction}
          />
        ) : room.game ? (
          <TriviaRoyaleController
            playerId={playerId}
            players={room.players}
            view={room.game}
            language={lang}
            onAction={handleTriviaAction}
          />
        ) : room.doodle ? (
          <DoodleController
            playerId={playerId}
            players={room.players}
            view={room.doodle}
            secret={doodleSecret}
            language={lang}
            onAction={handleDoodleAction}
          />
        ) : (
          <>
            <p className="eyebrow">{t(lang, 'gameInProgress')}</p>
            <h1>{selectedGame?.name}</h1>
            <p className="muted">{t(lang, 'notBuilt')}</p>
          </>
        )}</Suspense>
      ) : (
        <>
          <p className="eyebrow">{t(lang, 'youreIn', { name: room.players.find((p) => p.id === playerId)?.name ?? '' })}</p>
          <h1>{selectedGame ? selectedGame.name : t(lang, 'waitingForGame')}</h1>
          <p className="muted">{selectedGame ? selectedGame.description[lang] : t(lang, 'hostPicking')}</p>
          <PhoneLanguage value={lang} onChange={choosePhoneLanguage} />
          {selectedGame?.id === 'tower-blasters' && room.towerSetup.teamCount > 0 && <>
            <p>{t(lang, 'tbChooseTeam')}</p>
            <div className="tb-mode-options">
              {Array.from({ length: room.towerSetup.teamCount }, (_, team) => (
                <button key={team} type="button" className={`btn ${room.towerSetup.teams[playerId] === team ? 'primary' : ''}`}
                  style={{ borderColor: TOWER_TEAM_COLORS[team] }}
                  aria-pressed={room.towerSetup.teams[playerId] === team}
                  onClick={() => socket.emit('player:tower-team', team, (result) => setError(result.ok ? null : localizeServerError(lang, result.error)))}>
                  <span aria-hidden="true">{TOWER_TEAM_SYMBOLS[team]}</span> {t(lang, 'tbTeam', { number: team + 1 })}
                </button>
              ))}
            </div>
            {error && <p className="error" role="alert">{error}</p>}
          </>}
        </>
      )}

      <p className="muted small">{t(lang, 'playerCount', { count: room.players.length, code: room.code })}</p>
      <ul className="player-list">
        {room.players.map((player) => (
          <li key={player.id} className={`chip ${player.id === playerId ? 'me' : ''}`}>
            {player.name}
          </li>
        ))}
      </ul>
    </main>
  );
}
