import { useEffect, useRef, useState, type PointerEvent } from 'react';
import {
  TOWER_COSTS, t, type Language, type TowerInput, type TowerShopItem, type TowerView, type TowerWeapon, type TranslationKey,
} from '@sn-party-games/shared';
import { socket } from '../lib/socket';
import './tower-blasters.css';

const names: Record<TowerShopItem | 'launcher', TranslationKey> = {
  launcher: 'tbLauncher', grenade: 'tbGrenade', heavy: 'tbHeavy', heal: 'tbHeal', shield: 'tbShield',
};

function MoveButton({ direction, label, onMove }: { direction: number; label: string; onMove: (value: number) => void }) {
  const pointer = useRef<number | null>(null);
  function release(event: PointerEvent<HTMLButtonElement>) {
    if (pointer.current !== event.pointerId) return;
    pointer.current = null;
    onMove(0);
  }
  return <button type="button" className="tb-button" onPointerDown={(event) => {
    if (pointer.current !== null) return;
    event.preventDefault();
    pointer.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    onMove(direction);
  }} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>{label}</button>;
}

export function TowerBlastersController({ playerId, view, language: lang }: {
  playerId: string; view: TowerView; language: Language;
}) {
  const [angle, setAngle] = useState(45);
  const [power, setPower] = useState(70);
  const [weapon, setWeapon] = useState<TowerWeapon>('launcher');
  const [error, setError] = useState<string | null>(null);
  const move = useRef(0);
  const input = useRef<TowerInput>({ move: 0, angle, power, weapon });
  input.current = { move: move.current, angle, power, weapon };
  const player = view.players.find((entry) => entry.id === playerId);
  const active = view.stage === 'turn' && view.activeId === playerId && !!player?.alive;

  useEffect(() => {
    if (!active) return;
    setAngle(45);
    setPower(70);
    setWeapon('launcher');
    move.current = 0;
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
      if (!result.ok) setError(result.error);
    });
  }

  function fire() {
    setError(null);
    socket.emit('player:tower-fire', input.current, (result) => {
      if (!result.ok) setError(result.error);
    });
  }

  function jump() {
    setError(null);
    socket.emit('player:tower-jump', (result) => {
      if (!result.ok) setError(result.error);
    });
  }

  if (!player) return null;
  const current = view.players.find((entry) => entry.id === view.activeId);
  return <div className="tb-controller">
    <header><strong>TOWER BLASTERS</strong><span>{t(lang, 'tbHealth')}: {player.health}</span><span>{t(lang, 'tbCoins')}: {player.coins}</span></header>
    <h2>{!player.alive ? t(lang, 'tbOut') : view.stage === 'finished' ? t(lang, 'tbResults') :
      active ? `${t(lang, 'tbYourTurn')} · ${(view.remainingMs / 1000).toFixed(1)}s` :
      view.stage === 'turn' ? t(lang, 'tbWaiting', { name: current?.name ?? '?' }) : t(lang, 'tbResolving')}</h2>
    {active && <section className="tb-controls">
      <p>{t(lang, 'tbHint')}</p>
      <div className="tb-move">
        <MoveButton direction={-1} label={`◀ ${t(lang, 'tbLeft')}`} onMove={(value) => { move.current = value; input.current.move = value; }} />
        <MoveButton direction={1} label={`${t(lang, 'tbRight')} ▶`} onMove={(value) => { move.current = value; input.current.move = value; }} />
      </div>
      <button type="button" className="tb-button" onClick={jump}>{t(lang, 'tbJump')}</button>
      <label>{t(lang, 'tbAim')}: {angle}°
        <input type="range" min="0" max="180" value={angle} onChange={(event) => setAngle(Number(event.target.value))} />
      </label>
      <label>{t(lang, 'tbPower')}: {power}%
        <input type="range" min="25" max="100" value={power} onChange={(event) => setPower(Number(event.target.value))} />
      </label>
      <label>{t(lang, 'tbWeapon')}
        <select value={weapon} onChange={(event) => setWeapon(event.target.value as TowerWeapon)}>
          <option value="launcher">{t(lang, 'tbLauncher')} ∞</option>
          <option value="grenade" disabled={!player.inventory.grenade}>{t(lang, 'tbGrenade')} ({player.inventory.grenade})</option>
          <option value="heavy" disabled={!player.inventory.heavy}>{t(lang, 'tbHeavy')} ({player.inventory.heavy})</option>
        </select>
      </label>
      <button type="button" className="tb-fire" onClick={fire}>{t(lang, 'tbFire')}</button>
    </section>}
    {error && <p className="error" role="alert">{error}</p>}
    {player.alive && view.stage !== 'finished' && <section className="tb-shop">
      <h3>{t(lang, 'tbShop')}</h3>
      <div>{(['grenade', 'heavy', 'heal', 'shield'] as const).map((item) =>
        <button key={item} type="button" className="tb-button" disabled={player.coins < TOWER_COSTS[item] ||
          (item === 'heal' && player.health >= 100) || (item === 'shield' && player.shield)}
          onClick={() => buy(item)}>{t(lang, names[item])} · {TOWER_COSTS[item]}</button>)}</div>
    </section>}
  </div>;
}
