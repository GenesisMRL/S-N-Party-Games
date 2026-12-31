import { useLayoutEffect, useState } from 'react';
import { localizeServerError, t, type RoomState } from '@sn-party-games/shared';
import { socket } from './socket';

export function useRoomTheme(theme: RoomState['theme'] = 'day') {
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    return () => { delete document.documentElement.dataset.theme; };
  }, [theme]);
}

export function RoomThemeButton({ room, connected }: { room: RoomState; connected: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const night = room.theme === 'night';
  return <div className="theme-control">
    <button className="btn theme-button" type="button" disabled={!connected} onClick={() => {
      setError(null);
      socket.emit('tv:set-theme', night ? 'day' : 'night', (result) => {
        if (!result.ok) setError(localizeServerError(room.language, result.error));
      });
    }}>
      <span aria-hidden="true">{night ? '☀' : '☾'}</span> {t(room.language, night ? 'switchToDay' : 'switchToNight')}
    </button>
    {error && <small className="error" role="alert">{error}</small>}
  </div>;
}
