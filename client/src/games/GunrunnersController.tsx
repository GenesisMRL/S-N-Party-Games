import { useEffect, useRef, useState, type PointerEvent } from 'react';
import {
  t, type GunrunnersInput, type GunrunnersItem, type GunrunnersView, type Language, type TranslationKey,
} from '@sn-party-games/shared';
import { socket } from '../lib/socket';
import './gunrunners.css';

const itemNames: Record<GunrunnersItem, TranslationKey> = {
  nitro: 'grNitro', rocket: 'grRocket', slick: 'grSlick', shield: 'grShield', pulse: 'grPulse',
};
type Control = 'left' | 'right' | 'accelerate' | 'brake' | 'drift';
type HeldControls = Record<Control, boolean>;

function emptyControls(): HeldControls {
  return { left: false, right: false, accelerate: false, brake: false, drift: false };
}

function HoldButton({ label, className, disabled, onHold }: {
  label: string; className: string; disabled: boolean; onHold: (held: boolean) => void;
}) {
  const pointer = useRef<number | null>(null);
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
      event.currentTarget.setPointerCapture(event.pointerId);
      setPressed(true);
      onHold(true);
    }}
    onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>{label}</button>;
}

export function GunrunnersController({ playerId, view, language: lang }: {
  playerId: string; view: GunrunnersView; language: Language;
}) {
  const held = useRef<HeldControls>(emptyControls());
  const [error, setError] = useState<string | null>(null);
  const racer = view.racers.find((entry) => entry.id === playerId);

  function send() {
    const buttons = held.current;
    const input: GunrunnersInput = {
      steer: Number(buttons.right) - Number(buttons.left),
      accelerate: buttons.accelerate, brake: buttons.brake, drift: buttons.drift,
    };
    socket.volatile.emit('player:gunrunners-input', input);
  }

  useEffect(() => {
    const timer = setInterval(send, 80);
    const stop = () => {
      held.current = emptyControls();
      socket.emit('player:gunrunners-input', { steer: 0, accelerate: false, brake: false, drift: false });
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
      if (!result.ok) setError(result.error);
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
      <div className="gr-phone-status">
        <span>{view.stage === 'countdown' ? `${t(lang, 'grGetReady')} · ${Math.ceil(view.countdownMs / 1000)}` : `${Math.round(racer.speed)} km/h`}</span>
        <strong>{racer.item ? t(lang, itemNames[racer.item]) : t(lang, 'grNoItem')}</strong>
        {racer.driftCharge >= 700 && <span>{t(lang, 'grDriftReady')}</span>}
      </div>
      <div className="gr-phone-actions">
        <button type="button" onClick={() => act('recover')} disabled={view.stage !== 'racing'}>{t(lang, 'grRecover')}</button>
        <button type="button" onClick={() => act('item')} disabled={!racer.item || view.stage !== 'racing'}>{t(lang, 'grUse')}</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <p className="gr-phone-hint">{t(lang, view.stage === 'countdown' ? 'grStartHint' : 'grHint')}</p>
      <div className="gr-driving">
        <div className="gr-steering">
          <HoldButton className="gr-left" label={`◀ ${t(lang, 'grLeft')}`} disabled={disabled} onHold={(down) => change('left', down)} />
          <HoldButton className="gr-right" label={`${t(lang, 'grRight')} ▶`} disabled={disabled} onHold={(down) => change('right', down)} />
          <HoldButton className="gr-drift" label={t(lang, 'grDrift')} disabled={disabled} onHold={(down) => change('drift', down)} />
        </div>
        <div className="gr-pedals">
          <HoldButton className="gr-gas" label={t(lang, 'grAccelerate')} disabled={disabled} onHold={(down) => change('accelerate', down)} />
          <HoldButton className="gr-brake" label={t(lang, 'grBrake')} disabled={disabled} onHold={(down) => change('brake', down)} />
        </div>
      </div>
    </>}
  </div>;
}
