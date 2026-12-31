import { lazy, Suspense, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ROOM_CODE_LENGTH } from '@sn-party-games/shared';
import './hub.css';

const HubBackdrop = lazy(() => import('./HubBackdrop'));

export function Landing() {
  const navigate = useNavigate();
  const [code, setCode] = useState('');

  function handleJoin(event: FormEvent) {
    event.preventDefault();
    const trimmed = code.trim().toUpperCase();
    if (trimmed) navigate(`/join/${trimmed}`);
  }

  return (
    <main className="landing cinematic-hub">
      <Suspense fallback={null}><HubBackdrop /></Suspense>
      <header className="hub-hero">
        <h1 className="logo">S&N Party Games</h1>
        <p className="tagline">Party games on the big screen, controlled from your phone.</p>
      </header>

      <div className="cards">
        <section className="card">
          <h2>Host on the TV</h2>
          <p>Open a room on the big screen and let everyone scan the QR code.</p>
          <button type="button" className="btn primary" onClick={() => navigate('/tv')}>
            Start a room
          </button>
        </section>

        <form className="card" onSubmit={handleJoin}>
          <h2>Join a room</h2>
          <p>Type the code shown on the TV.</p>
          <input
            className="input code-input"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="ABCD"
            maxLength={ROOM_CODE_LENGTH}
            autoCapitalize="characters"
            autoComplete="off"
            aria-label="Room code"
          />
          <button type="submit" className="btn primary" disabled={code.trim().length !== ROOM_CODE_LENGTH}>
            Join
          </button>
        </form>
      </div>
    </main>
  );
}
