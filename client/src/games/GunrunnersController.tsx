import { useEffect, useRef, useState, type PointerEvent } from 'react';
import {
  localizeServerError, t, type GunrunnersInput, type GunrunnersItem, type GunrunnersView, type Language, type TranslationKey,
} from '@sn-party-games/shared';
import { socket } from '../lib/socket';
import { Thumbstick } from './Thumbstick';
import './gunrunners.css';

const itemNames: Record<GunrunnersItem, TranslationKey> = {
  nitro: 'grNitro', rocket: 'grRocket', slick: 'grSlick', shield: 'grShield', pulse: 'grPulse',
};
type Control = 'accelerate' | 'brake' | 'drift';
const neutral = () => ({ steer: 0, accelerate: false, brake: false, drift: false });

function HoldButton({ label, className, disabled, onHold, onSlide }: {
  label: string; className: string; disabled: boolean; onHold: (held: boolean) => void; onSlide?: (up: boolean) => void;
}) {
  const pointer = useRef<number | null>(null);
  const startY = useRef(0);
  const [pressed, setPressed] = useState(false);
  const onHoldRef = useRef(onHold);
  onHoldRef.current = onHold;
  useEffect(() => {
    const reset = () => {
      if (pointer.current === null) return;
      pointer.current = null;
      setPressed(false);
      onHoldRef.current(false);
    };
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', reset);
    return () => {
      window.removeEventListener('blur', reset);
      document.removeEventListener('visibilitychange', reset);
    };
  }, []);
  function release(event: PointerEvent<HTMLButtonElement>) {
    if (pointer.current !== event.pointerId) return;
    pointer.current = null;
    setPressed(false);
    onHold(false);
  }
  return <button type="button" className={`gr-control ${className} ${pressed ? 'pressed' : ''}`} disabled={disabled}
    onPointerDown={(event) => {
      if (pointer.current !== null) return;
      event.preventDefault();
      pointer.current = event.pointerId;
      startY.current = event.clientY;
      event.currentTarget.setPointerCapture(event.pointerId);
      setPressed(true);
      onHold(true);
    }}
    onPointerMove={(event) => {
      if (pointer.current === event.pointerId && onSlide) onSlide(startY.current - event.clientY >= 25);
    }}
    onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>{label}</button>;
}

export function GunrunnersController({ playerId, view, language: lang }: {
  playerId: string; view: GunrunnersView; language: Language;
}) {
  const held = useRef<GunrunnersInput>(neutral());
  const pedalDrift = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const racer = view.racers.find((entry) => entry.id === playerId);

  function send() {
    socket.volatile.emit('player:gunrunners-input', { ...held.current, drift: held.current.drift || pedalDrift.current });
  }

  useEffect(() => {
    const timer = setInterval(send, 80);
    const stop = () => {
      held.current = neutral();
      pedalDrift.current = false;
      socket.emit('player:gunrunners-input', held.current);
    };
    window.addEventListener('blur', stop);
    document.addEventListener('visibilitychange', stop);
    return () => {
      clearInterval(timer);
      window.removeEventListener('blur', stop);
      document.removeEventListener('visibilitychange', stop);
      stop();
    };
  }, []);

  function change(control: Control, down: boolean) {
    held.current[control] = down;
    send();
  }

  function act(action: 'item' | 'recover') {
    setError(null);
    socket.emit('player:gunrunners-action', action, (result) => {
      if (!result.ok) setError(localizeServerError(lang, result.error));
    });
  }

  if (!racer) return null;
  const disabled = racer.finishedAt !== null || racer.dnf || view.stage === 'finished';
  return <div className="gr-controller">
    <header className="gr-controller-header">
      <strong>GUNRUNNERS</strong>
      <span>{t(lang, 'grPosition', { position: racer.position, total: view.racers.length })}</span>
      <span>{t(lang, 'grLap', { lap: racer.lap, total: view.laps })}</span>
    </header>
    {disabled ? <div className="gr-phone-result">
      <h1>{racer.dnf ? t(lang, 'grDnf') : t(lang, 'grFinish')}</h1>
      <p>{t(lang, 'grPosition', { position: racer.position, total: view.racers.length })}</p>
      {view.stage !== 'finished' && <p>{t(lang, 'grWaiting')}</p>}
    </div> : <>
      <section className="gr-cockpit">
        <div className="gr-phone-status">
          <span className="gr-speed">{view.stage === 'countdown' ? `${t(lang, 'grGetReady')} · ${Math.ceil(view.countdownMs / 1000)}` : <><b>{Math.round(racer.speed)}</b> km/h</>}</span>
          {racer.driftCharge >= 700 && <span>{t(lang, 'grDriftReady')}</span>}
        </div>
        <div className="gr-phone-actions">
          <button type="button" onClick={() => act('recover')} disabled={view.stage !== 'racing'}>{t(lang, 'grRecover')}</button>
          <button type="button" className="gr-item" onClick={() => act('item')} disabled={!racer.item || view.stage !== 'racing'}>{racer.item ? `${t(lang, 'grUse')} · ${t(lang, itemNames[racer.item])}` : t(lang, 'grNoItem')}</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <p className="gr-phone-hint">{t(lang, view.stage === 'countdown' ? 'grStartHint' : 'grHint')}</p>
      </section>
      <div className="gr-driving">
        <div className="gr-steering">
          <Thumbstick axis="horizontal" icon="↔" label={t(lang, 'grSteer')} onChange={(x) => { held.current.steer = x; send(); }} />
          <HoldButton className="gr-drift" label={t(lang, 'grDrift')} disabled={disabled} onHold={(down) => change('drift', down)} />
        </div>
        <div className="gr-pedals">
          <HoldButton className="gr-gas" label={t(lang, 'grAccelerate')} disabled={disabled} onHold={(down) => {
            if (!down) pedalDrift.current = false;
            change('accelerate', down);
          }} onSlide={(up) => {
            if (pedalDrift.current === up) return;
            pedalDrift.current = up;
            send();
          }} />
          <HoldButton className="gr-brake" label={t(lang, 'grBrake')} disabled={disabled} onHold={(down) => change('brake', down)} />
        </div>
      </div>
    </>}
  </div>;
}
