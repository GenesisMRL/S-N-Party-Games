import { useEffect, useRef, useState, type PointerEvent } from 'react';
import {
  DEADSHIFT_COSTS, DEADSHIFT_MAX_UPGRADE, DEADSHIFT_WEAPONS, t,
  type DeadshiftAction, type DeadshiftInput, type DeadshiftUpgrade, type DeadshiftView,
  type DeadshiftWeapon, type Language, type TranslationKey,
} from '@sn-party-games/shared';
import { socket } from '../lib/socket';
import './deadshift.css';

const weaponNames: Record<DeadshiftWeapon, TranslationKey> = {
  pistol: 'dsPistol', shotgun: 'dsShotgun', rifle: 'dsRifle', smg: 'dsSmg',
};
const upgradeNames: Record<DeadshiftUpgrade, TranslationKey> = {
  damage: 'dsDamage', fireRate: 'dsFireRate', reload: 'dsReload', magazine: 'dsMagazine',
};

function Stick({ label, onChange }: { label: string; onChange: (x: number, y: number) => void }) {
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const pointer = useRef<number | null>(null);
  function update(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    let x = (event.clientX - rect.left - rect.width / 2) / (rect.width * 0.4);
    let y = (event.clientY - rect.top - rect.height / 2) / (rect.height * 0.4);
    const length = Math.hypot(x, y);
    if (length > 1) { x /= length; y /= length; }
    setPosition({ x, y });
    onChange(x, y);
  }
  function release(event: PointerEvent<HTMLDivElement>) {
    if (pointer.current !== event.pointerId) return;
    pointer.current = null;
    setPosition({ x: 0, y: 0 });
    onChange(0, 0);
  }
  return (
    <div className="ds-stick-wrap">
      <div className="ds-stick" role="application" aria-label={label}
        onPointerDown={(event) => {
          if (pointer.current !== null) return;
          pointer.current = event.pointerId;
          event.currentTarget.setPointerCapture(event.pointerId);
          update(event);
        }}
        onPointerMove={(event) => { if (pointer.current === event.pointerId) update(event); }}
        onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>
        <div className="ds-stick-knob" style={{ transform: `translate(${position.x * 40}px, ${position.y * 40}px)` }} />
      </div>
      <span>{label}</span>
    </div>
  );
}

export function DeadshiftController({ playerId, view, language: lang }: { playerId: string; view: DeadshiftView; language: Language }) {
  const [shop, setShop] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<DeadshiftInput>({ moveX: 0, moveY: 0, aimX: 0, aimY: 0 });
  const player = view.players.find((p) => p.id === playerId);

  useEffect(() => {
    const send = () => socket.volatile.emit('player:deadshift-input', input.current);
    const timer = setInterval(send, 80);
    const stop = () => {
      input.current = { moveX: 0, moveY: 0, aimX: 0, aimY: 0 };
      socket.emit('player:deadshift-input', input.current);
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

  function run(action: DeadshiftAction) {
    setError(null);
    socket.emit('player:deadshift', action, (result) => {
      if (!result.ok) setError(result.error);
    });
  }
  if (!player) return null;
  const disabled = !player.alive || view.stage === 'finished';

  return (
    <div className="ds-controller">
      <div className="ds-actions">
        <button type="button" onClick={() => run({ type: 'grenade' })} disabled={disabled || player.grenades === 0}>{t(lang, 'dsGrenade')} · {player.grenades}</button>
        <button type="button" onClick={() => {
          input.current = { moveX: 0, moveY: 0, aimX: 0, aimY: 0 };
          setShop(!shop);
        }}>{t(lang, shop ? 'dsClose' : 'dsShop')}</button>
        <button type="button" onClick={() => run({ type: 'heal' })} disabled={disabled || player.medkits === 0}>{t(lang, 'dsHeal')} · {player.medkits}</button>
      </div>
      <div className="ds-status">
        <b>{t(lang, 'dsRound', { round: view.round })} {view.stage === 'break' && ` · ${Math.ceil(view.breakMs / 1000)}s`}</b>
        <span>{t(lang, 'dsHealth')}: {Math.ceil(player.health)} · {t(lang, 'dsArmor')}: {Math.ceil(player.armor)} · ${player.money}</span>
        <span>{t(lang, weaponNames[player.weapon])} · {player.reloading ? t(lang, 'dsReloading') : `${t(lang, 'dsAmmo')}: ${player.ammo}`}</span>
        {!player.alive && view.stage !== 'finished' && <strong>{t(lang, 'dsDown')}</strong>}
        {view.stage === 'finished' && <strong>{t(lang, 'dsWiped')} · {t(lang, 'dsSurvived', { rounds: view.roundsSurvived })}</strong>}
        {error && <span className="error" role="alert">{error}</span>}
      </div>
      {shop ? (
        <div className="ds-shop">
          <h3>{t(lang, 'dsWeapons')}</h3>
          {(Object.keys(DEADSHIFT_WEAPONS) as DeadshiftWeapon[]).map((weapon) => {
            const owned = player.weapons.includes(weapon);
            return <button key={weapon} disabled={disabled || weapon === player.weapon} onClick={() => run(owned ? { type: 'equip', weapon } : { type: 'buy-weapon', weapon })}>
              {t(lang, weaponNames[weapon])} · {owned ? t(lang, weapon === player.weapon ? 'dsEquipped' : 'dsEquip') : `$${DEADSHIFT_WEAPONS[weapon].cost}`}
            </button>;
          })}
          <h3>{t(lang, 'dsEquipment')}</h3>
          {(['grenade', 'medkit', 'armor', 'turret'] as const).map((item) => {
            const label = { grenade: 'dsGrenade', medkit: 'dsMedkit', armor: 'dsArmor', turret: 'dsTurret' } as const;
            return <button key={item} disabled={disabled} onClick={() => run({ type: 'buy', item })}>{t(lang, label[item])} · ${DEADSHIFT_COSTS[item]}</button>;
          })}
          <h3>{t(lang, 'dsUpgrades')}</h3>
          {(Object.keys(upgradeNames) as DeadshiftUpgrade[]).map((upgrade) => {
            const level = player.upgrades[player.weapon][upgrade];
            return <button key={upgrade} disabled={disabled || level >= DEADSHIFT_MAX_UPGRADE} onClick={() => run({ type: 'upgrade', upgrade })}>
              {t(lang, upgradeNames[upgrade])} {level}/{DEADSHIFT_MAX_UPGRADE} · {level >= DEADSHIFT_MAX_UPGRADE ? t(lang, 'dsMax') : `$${DEADSHIFT_COSTS.upgrade * (level + 1)}`}
            </button>;
          })}
          <h3>{t(lang, 'dsSections')}</h3>
          {view.map.sections.filter((section) => !view.openSections.includes(section.id) && section.neighbors.some((id) => view.openSections.includes(id))).map((section) => (
            <button key={section.id} disabled={disabled} onClick={() => run({ type: 'open', sectionId: section.id })}>{section.name} · ${section.cost}</button>
          ))}
        </div>
      ) : (
        <>
          <p className="ds-hint">{t(lang, 'dsInstructions')}</p>
          <div className="ds-sticks">
            <Stick label={t(lang, 'dsMove')} onChange={(x, y) => { input.current.moveX = x; input.current.moveY = y; }} />
            <Stick label={t(lang, 'dsAim')} onChange={(x, y) => { input.current.aimX = x; input.current.aimY = y; }} />
          </div>
        </>
      )}
    </div>
  );
}
