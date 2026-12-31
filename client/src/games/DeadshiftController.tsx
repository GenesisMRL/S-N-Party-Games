import { useEffect, useRef, useState } from 'react';
import {
  DEADSHIFT_COSTS, DEADSHIFT_MAX_UPGRADE, DEADSHIFT_WEAPONS, nearDeadshiftGate, localizeServerError, t,
  type DeadshiftAction, type DeadshiftInput, type DeadshiftUpgrade, type DeadshiftView,
  type DeadshiftWeapon, type Language, type TranslationKey,
} from '@sn-party-games/shared';
import { socket } from '../lib/socket';
import { Thumbstick } from './Thumbstick';
import './deadshift.css';

const weaponNames: Record<DeadshiftWeapon, TranslationKey> = {
  pistol: 'dsPistol', shotgun: 'dsShotgun', rifle: 'dsRifle', smg: 'dsSmg',
};
const upgradeNames: Record<DeadshiftUpgrade, TranslationKey> = {
  damage: 'dsDamage', fireRate: 'dsFireRate', reload: 'dsReload', magazine: 'dsMagazine',
};
const sectionNames: Record<string, TranslationKey> = {
  yard: 'dsMapYard', depot: 'dsMapDepot', clinic: 'dsMapClinic', streets: 'dsMapStreets', docks: 'dsMapDocks',
};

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
      if (!result.ok) setError(localizeServerError(lang, result.error));
    });
  }
  if (!player) return null;
  const disabled = !player.alive || view.stage === 'finished';
  const gate = view.map.sections.find((section) => !view.openSections.includes(section.id) &&
    view.map.sections.some((side) => section.neighbors.includes(side.id) && view.openSections.includes(side.id) &&
      nearDeadshiftGate(player, section, side)));

  return (
    <div className="ds-controller">
      <div className="ds-actions">
        <button type="button" onClick={() => run({ type: 'grenade' })} disabled={disabled || player.grenades === 0}><span aria-hidden="true">✹</span>{t(lang, 'dsGrenade')} <b>{player.grenades}</b></button>
        <button type="button" onClick={() => {
          input.current = { moveX: 0, moveY: 0, aimX: 0, aimY: 0 };
          setShop(!shop);
        }}>{t(lang, shop ? 'dsClose' : 'dsShop')}</button>
        <button type="button" onClick={() => run({ type: 'heal' })} disabled={disabled || player.medkits === 0}><span aria-hidden="true">✚</span>{t(lang, 'dsHeal')} <b>{player.medkits}</b></button>
      </div>
      <div className="ds-status">
        <b>{t(lang, 'dsRound', { round: view.round })} {view.stage === 'break' && ` · ${Math.ceil(view.breakMs / 1000)}s`}</b>
        <label className="ds-health">{t(lang, 'dsHealth')} {Math.ceil(player.health)} <meter min={0} max={100} value={player.health} /></label>
        <span>{t(lang, 'dsArmor')}: {Math.ceil(player.armor)} · ${player.money}</span>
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
        </div>
      ) : !disabled && (
        <>
          <div className="ds-gate">
            {gate ? <button type="button" className="btn primary" disabled={player.money < gate.cost} onClick={() => run({ type: 'open', sectionId: gate.id })}>
              {t(lang, 'dsGate', { name: sectionNames[gate.id] ? t(lang, sectionNames[gate.id]) : gate.name, cost: gate.cost })}
            </button> : <p className="ds-hint">{t(lang, view.openSections.length < view.map.sections.length ? 'dsGateHint' : 'dsInstructions')}</p>}
          </div>
          <div className="ds-sticks">
            <Thumbstick icon="✥" label={t(lang, 'dsMove')} onChange={(x, y) => { input.current.moveX = x; input.current.moveY = y; }} />
            <Thumbstick icon="⊕" label={t(lang, 'dsAim')} onChange={(x, y) => { input.current.aimX = x; input.current.aimY = y; }} />
          </div>
        </>
      )}
    </div>
  );
}
