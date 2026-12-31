import { useEffect, useRef, useState } from 'react';
import {
  TOWER_COSTS, TOWER_TURN_MS, localizeServerError, t, type Language, type TowerInput, type TowerShopItem, type TowerView, type TowerWeapon, type TranslationKey,
} from '@sn-party-games/shared';
import { socket } from '../lib/socket';
import { Thumbstick } from './Thumbstick';
import './tower-blasters.css';

const names: Record<TowerShopItem | 'launcher', TranslationKey> = {
  launcher: 'tbLauncher', grenade: 'tbGrenade', heavy: 'tbHeavy', heal: 'tbHeal', shield: 'tbShield',
};

export function TowerBlastersController({ playerId, view, language: lang }: {
  playerId: string; view: TowerView; language: Language;
}) {
  const [angle, setAngle] = useState(45);
  const [power, setPower] = useState(70);
  const [weapon, setWeapon] = useState<TowerWeapon>('launcher');
  const [shop, setShop] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const move = useRef(0);
  const jumping = useRef(false);
  const input = useRef<TowerInput>({ move: 0, angle, power, weapon });
  input.current = { move: move.current, angle, power, weapon };
  const player = view.players.find((entry) => entry.id === playerId);
  const active = view.stage === 'turn' && view.activeId === playerId && !!player?.alive;
  const serverAim = useRef(view.aim);
  serverAim.current = view.aim;

  useEffect(() => {
    if (!active) return;
    const { angle, power, weapon } = serverAim.current;
    setAngle(angle);
    setPower(power);
    setWeapon(weapon);
    input.current = { move: 0, angle, power, weapon };
    move.current = 0;
    jumping.current = false;
  }, [active, view.activeId]);

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => socket.volatile.emit('player:tower-input', input.current), 80);
    const stop = () => {
      move.current = 0;
      input.current.move = 0;
      socket.emit('player:tower-input', input.current);
    };
    window.addEventListener('blur', stop);
    document.addEventListener('visibilitychange', stop);
    return () => {
      clearInterval(timer);
      window.removeEventListener('blur', stop);
      document.removeEventListener('visibilitychange', stop);
      stop();
    };
  }, [active]);

  function buy(item: TowerShopItem) {
    setError(null);
    socket.emit('player:tower-buy', item, (result) => {
      if (!result.ok) setError(localizeServerError(lang, result.error));
    });
  }

  function fire() {
    setError(null);
    socket.emit('player:tower-fire', input.current, (result) => {
      if (!result.ok) setError(localizeServerError(lang, result.error));
    });
  }

  function jump() {
    setError(null);
    socket.emit('player:tower-jump', (result) => {
      if (!result.ok) setError(localizeServerError(lang, result.error));
    });
  }

  function walk(x: number, y: number) {
    move.current = x;
    input.current.move = x;
    const up = y < -.55;
    if (up && !jumping.current) jump();
    jumping.current = up;
  }

  function aim(x: number, y: number) {
    const strength = Math.hypot(x, y);
    if (strength < .12) return;
    const direction = Math.round(Math.atan2(Math.max(0, -y), x) * 180 / Math.PI);
    const force = Math.round(25 + 75 * strength);
    input.current.angle = direction;
    input.current.power = force;
    setAngle(direction);
    setPower(force);
  }

  if (!player) return null;
  const current = view.players.find((entry) => entry.id === view.activeId);
  return <div className="tb-controller">
    <header><strong>TOWER BLASTERS</strong><span>{t(lang, 'tbHealth')}: {player.health}</span><span>{t(lang, 'tbCoins')}: {player.coins}</span></header>
    <h2>{!player.alive ? t(lang, 'tbOut') : view.stage === 'finished' ? t(lang, 'tbResults') :
      active ? `${t(lang, 'tbYourTurn')} · ${(view.remainingMs / 1000).toFixed(1)}s` :
      view.stage === 'turn' ? t(lang, 'tbWaiting', { name: current?.name ?? '?' }) : t(lang, 'tbResolving')}</h2>
    {active && <section className="tb-controls">
      <p>{t(lang, 'tbStickHint')}</p>
      <progress className="tb-turn-meter" max={TOWER_TURN_MS} value={view.remainingMs} aria-label={t(lang, 'triviaSeconds', { seconds: Math.ceil(view.remainingMs / 1000) })} />
      <div className="tb-touch-board">
        <div className="tb-mobility">
          <Thumbstick icon="↥" label={`${t(lang, 'tbMove')} / ${t(lang, 'tbJump')}`} onChange={walk} />
        </div>
        <div className="tb-center-actions">
          <button type="button" className="tb-fire" onClick={fire}>{t(lang, 'tbFire')}</button>
          <button type="button" className="tb-button" aria-expanded={shop} onClick={() => setShop(!shop)}>{t(lang, 'tbShop')}</button>
          <label>{t(lang, 'tbWeapon')}
            <select value={weapon} onChange={(event) => {
              const value = event.target.value;
              if (value === 'launcher' || value === 'grenade' || value === 'heavy') setWeapon(value);
            }}>
              <option value="launcher">{t(lang, 'tbLauncher')} ∞</option>
              <option value="grenade" disabled={!player.inventory.grenade}>{t(lang, 'tbGrenade')} ({player.inventory.grenade})</option>
              <option value="heavy" disabled={!player.inventory.heavy}>{t(lang, 'tbHeavy')} ({player.inventory.heavy})</option>
            </select>
          </label>
        </div>
        <div className="tb-aim-panel">
          <Thumbstick icon="⊕" label={t(lang, 'tbAim')} onChange={aim} />
          <output>{angle}° · {power}%</output>
        </div>
      </div>
    </section>}
    {error && <p className="error" role="alert">{error}</p>}
    {!active && player.alive && view.stage !== 'finished' &&
      <button type="button" className="tb-button tb-open-shop" aria-expanded={shop} onClick={() => setShop(!shop)}>{t(lang, 'tbShop')}</button>}
    {shop && player.alive && view.stage !== 'finished' && <section className="tb-shop">
      <h3>{t(lang, 'tbShop')}</h3>
      <div>{(['grenade', 'heavy', 'heal', 'shield'] as const).map((item) =>
        <button key={item} type="button" className="tb-button" disabled={player.coins < TOWER_COSTS[item] ||
          (item === 'heal' && player.health >= 100) || (item === 'shield' && player.shield)}
          onClick={() => buy(item)}>{t(lang, names[item])} · {TOWER_COSTS[item]}</button>)}</div>
    </section>}
  </div>;
}
