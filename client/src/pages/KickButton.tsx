import { useEffect, useState } from 'react';
import { localizeServerError, t, type Language, type Player } from '@sn-party-games/shared';
import { socket } from '../lib/socket';
import { Character } from '../games/Character';

/** Two-step remove button: the first press asks for confirmation, which expires after a few seconds. */
export function KickButton({ player, language, disabled, onError }: {
  player: Player;
  language: Language;
  disabled?: boolean;
  onError?: (message: string | null) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(timer);
  }, [confirming]);

  return <button type="button" className={`kick-button${confirming ? ' confirming' : ''}`} disabled={disabled}
    aria-label={t(language, confirming ? 'kickConfirm' : 'kickPlayer', { name: player.name })}
    title={t(language, 'kickPlayer', { name: player.name })}
    onClick={() => {
      if (!confirming) return setConfirming(true);
      setConfirming(false);
      socket.emit('tv:kick-player', player.id, (result) => onError?.(result.ok ? null : localizeServerError(language, result.error)));
    }}>
    {confirming ? t(language, 'kickConfirm', { name: player.name }) : <span aria-hidden="true">✕</span>}
  </button>;
}

/** Player list with remove buttons, used on the paused TV and on the TV remote. */
export function ManagePlayers({ players, language, disabled }: { players: Player[]; language: Language; disabled?: boolean }) {
  const [error, setError] = useState<string | null>(null);
  if (players.length === 0) return null;
  return <section className="manage-players">
    <h3>{t(language, 'managePlayers')}</h3>
    <ul>
      {players.map((player) => <li key={player.id}>
        <span className="character-name"><Character player={player} />{player.name}</span>
        <KickButton player={player} language={language} disabled={disabled} onError={setError} />
      </li>)}
    </ul>
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}
