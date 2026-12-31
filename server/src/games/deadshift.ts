import {
  DEADSHIFT_COSTS, DEADSHIFT_MAPS, DEADSHIFT_MAX_UPGRADE, DEADSHIFT_WEAPONS,
  type DeadshiftAction, type DeadshiftEnemyType, type DeadshiftInput, type DeadshiftLeaderboardEntry,
  type DeadshiftMap, type DeadshiftPlayer, type DeadshiftUpgrade, type DeadshiftView, type DeadshiftWeapon,
} from '../shared.js';
import { readDeadshiftLeaderboard, saveDeadshiftScore } from './deadshift-leaderboard.js';

const BREAK_MS = 30_000;
const PLAYER_SPEED = 190;
const BULLET_SPEED = 720;
const INPUT_TIMEOUT = 500;
const WEAPON_IDS: DeadshiftWeapon[] = ['pistol', 'shotgun', 'rifle', 'smg'];
const UPGRADE_IDS: DeadshiftUpgrade[] = ['damage', 'fireRate', 'reload', 'magazine'];
const ENEMIES: Record<DeadshiftEnemyType, { health: number; speed: number; damage: number; reward: number; radius: number }> = {
  walker: { health: 65, speed: 63, damage: 11, reward: 55, radius: 19 },
  runner: { health: 48, speed: 112, damage: 9, reward: 70, radius: 15 },
  brute: { health: 260, speed: 39, damage: 24, reward: 180, radius: 27 },
};

interface PlayerState extends DeadshiftPlayer {
  input: DeadshiftInput;
  lastInput: number;
  nextShot: number;
  reloadUntil: number;
}
interface Enemy {
  id: number; type: DeadshiftEnemyType; x: number; y: number; health: number; maxHealth: number; nextAttack: number;
}
interface Bullet {
  id: number; x: number; y: number; dx: number; dy: number; damage: number; owner: string; life: number;
}
interface Turret { id: number; x: number; y: number; owner: string; nextShot: number }

function freshUpgrades(): DeadshiftPlayer['upgrades'] {
  return Object.fromEntries(WEAPON_IDS.map((id) =>
    [id, { damage: 0, fireRate: 0, reload: 0, magazine: 0 }]
  )) as DeadshiftPlayer['upgrades'];
}

function vector(x: number, y: number): [number, number] {
  const length = Math.hypot(x, y);
  return length > 1 ? [x / length, y / length] : [x, y];
}

export class DeadShift {
  private readonly players: PlayerState[];
  private readonly map: DeadshiftMap;
  private readonly open = new Set<string>();
  private readonly enemies: Enemy[] = [];
  private readonly bullets: Bullet[] = [];
  private readonly explosions: { id: number; x: number; y: number; until: number }[] = [];
  private readonly turrets: Turret[] = [];
  private stage: DeadshiftView['stage'] = 'wave';
  private round = 1;
  private roundsSurvived = 0;
  private kills = 0;
  private time = 0;
  private breakUntil = 0;
  private remaining = 0;
  private nextSpawn = 0;
  private nextId = 1;
  private timer: NodeJS.Timeout | null = null;
  private paused = false;
  private lastTick = 0;
  private disposed = false;
  private leaderboard: DeadshiftLeaderboardEntry[] = [];
  private leaderboardError: string | null = null;

  constructor(
    playerIds: string[],
    private readonly team: string,
    private readonly onChange: () => void,
    map: DeadshiftMap = DEADSHIFT_MAPS[0],
  ) {
    this.map = map;
    this.open.add(map.startSection);
    this.players = playerIds.map((id, index) => ({
      id, x: map.spawn.x + Math.cos(index * Math.PI * 2 / playerIds.length) * 65,
      y: map.spawn.y + Math.sin(index * Math.PI * 2 / playerIds.length) * 65,
      angle: 0, health: 100, armor: 0, money: 200, kills: 0, alive: true, connected: true,
      weapon: 'pistol', weapons: ['pistol'], ammo: DEADSHIFT_WEAPONS.pistol.magazine, reloading: false,
      grenades: 1, medkits: 1, upgrades: freshUpgrades(),
      input: { moveX: 0, moveY: 0, aimX: 0, aimY: 0 }, lastInput: 0, nextShot: 0, reloadUntil: 0,
    }));
    void readDeadshiftLeaderboard().then((entries) => {
      if (this.disposed || this.stage === 'finished') return;
      this.leaderboard = entries;
      this.onChange();
    }).catch((error: unknown) => {
      console.error('DeadShift leaderboard could not be read:', error);
      if (this.disposed || this.stage === 'finished') return;
      this.leaderboardError = 'Leaderboard could not be loaded or saved. Check the server logs.';
      this.onChange();
    });
    this.prepareWave();
  }

  start(): void {
    this.lastTick = Date.now();
    this.timer = setInterval(() => {
      const now = Date.now();
      if (!this.paused) this.advance(Math.min(100, now - this.lastTick));
      this.lastTick = now;
      if (!this.paused) this.onChange();
    }, 50);
  }

  dispose(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.disposed = true;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.lastTick = Date.now();
    if (paused) for (const player of this.players) {
      player.input = { moveX: 0, moveY: 0, aimX: 0, aimY: 0 };
    }
  }

  setInput(id: string, input: DeadshiftInput): void {
    const player = this.players.find((p) => p.id === id && p.connected && p.alive);
    if (!player || !input || ![input.moveX, input.moveY, input.aimX, input.aimY].every(Number.isFinite)) return;
    const [moveX, moveY] = vector(input.moveX, input.moveY);
    const [aimX, aimY] = vector(input.aimX, input.aimY);
    player.input = { moveX, moveY, aimX, aimY };
    player.lastInput = this.time;
  }

  removePlayer(id: string): void {
    const player = this.players.find((p) => p.id === id);
    if (!player) return;
    player.connected = false;
    player.alive = false;
    if (this.stage !== 'finished' && !this.players.some((p) => p.alive && p.connected)) this.finish();
  }

  act(id: string, action: DeadshiftAction): string | null {
    const player = this.players.find((p) => p.id === id && p.connected);
    if (!player || !player.alive || this.stage === 'finished') return 'You cannot act right now.';
    if (!action || typeof action !== 'object') return 'Invalid action.';
    switch (action.type) {
      case 'grenade':
        if (player.grenades < 1) return 'No grenades left.';
        player.grenades--;
        this.explosions.push({ id: this.nextId++, x: player.x + Math.cos(player.angle) * 100, y: player.y + Math.sin(player.angle) * 100, until: this.time + 400 });
        for (const enemy of [...this.enemies]) {
          if (Math.hypot(enemy.x - (player.x + Math.cos(player.angle) * 100), enemy.y - (player.y + Math.sin(player.angle) * 100)) < 150) {
            this.damageEnemy(enemy, 150, player.id);
          }
        }
        return null;
      case 'heal':
        if (player.medkits < 1) return 'No health kits left.';
        if (player.health >= 100) return 'Health is already full.';
        player.medkits--;
        player.health = Math.min(100, player.health + 60);
        return null;
      case 'buy': {
        if (!(['grenade', 'medkit', 'armor', 'turret'] as string[]).includes(action.item)) return 'Unknown item.';
        if (action.item === 'armor' && player.armor >= 100) return 'Armor is already full.';
        if (action.item === 'turret' && this.turrets.length >= 12) return 'Turret limit reached.';
        const cost = DEADSHIFT_COSTS[action.item];
        if (player.money < cost) return 'Not enough money.';
        player.money -= cost;
        if (action.item === 'grenade') player.grenades++;
        if (action.item === 'medkit') player.medkits++;
        if (action.item === 'armor') player.armor = Math.min(100, player.armor + 50);
        if (action.item === 'turret') this.turrets.push({ id: this.nextId++, x: player.x, y: player.y, owner: player.id, nextShot: this.time });
        return null;
      }
      case 'buy-weapon':
        if (!WEAPON_IDS.includes(action.weapon)) return 'Unknown weapon.';
        if (player.weapons.includes(action.weapon)) return 'You already own this weapon.';
        if (player.money < DEADSHIFT_WEAPONS[action.weapon].cost) return 'Not enough money.';
        player.money -= DEADSHIFT_WEAPONS[action.weapon].cost;
        player.weapons.push(action.weapon);
        this.equip(player, action.weapon, true);
        return null;
      case 'equip':
        if (!player.weapons.includes(action.weapon)) return 'You do not own this weapon.';
        if (player.weapon !== action.weapon) this.equip(player, action.weapon, false);
        return null;
      case 'upgrade': {
        if (!UPGRADE_IDS.includes(action.upgrade)) return 'Unknown upgrade.';
        const level = player.upgrades[player.weapon][action.upgrade];
        if (level >= DEADSHIFT_MAX_UPGRADE) return 'Upgrade is at maximum level.';
        const cost = DEADSHIFT_COSTS.upgrade * (level + 1);
        if (player.money < cost) return 'Not enough money.';
        player.money -= cost;
        player.upgrades[player.weapon][action.upgrade]++;
        return null;
      }
      case 'open': {
        const section = this.map.sections.find((s) => s.id === action.sectionId);
        if (!section || this.open.has(section.id) || !section.neighbors.some((id) => this.open.has(id))) return 'Section cannot be opened.';
        if (player.money < section.cost) return 'Not enough money.';
        player.money -= section.cost;
        this.open.add(section.id);
        return null;
      }
      default:
        return 'Unknown action.';
    }
  }

  view(): DeadshiftView {
    return {
      stage: this.stage, round: this.round, roundsSurvived: this.roundsSurvived,
      breakMs: this.stage === 'break' ? Math.max(0, this.breakUntil - this.time) : 0,
      kills: this.kills, team: this.team, map: this.map, openSections: [...this.open],
      players: this.players.map(({ input: _input, lastInput: _lastInput, nextShot: _nextShot, reloadUntil: _reloadUntil, ...player }) => ({
        ...player, weapons: [...player.weapons], upgrades: structuredClone(player.upgrades),
      })),
      enemies: this.enemies.map(({ id, type, x, y, health, maxHealth }) => ({ id, type, x, y, health, maxHealth })),
      bullets: this.bullets.map(({ id, x, y }) => ({ id, x, y })),
      explosions: this.explosions.map(({ id, x, y, until }) => ({ id, x, y, remainingMs: Math.max(0, until - this.time) })),
      turrets: this.turrets.map(({ id, x, y }) => ({ id, x, y })),
      leaderboard: this.leaderboard, leaderboardError: this.leaderboardError,
    };
  }

  advance(ms: number): void {
    if (this.stage === 'finished' || ms <= 0) return;
    this.time += ms;
    const dt = ms / 1000;
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      if (this.explosions[i].until <= this.time) this.explosions.splice(i, 1);
    }
    if (this.stage === 'break' && this.time >= this.breakUntil) {
      this.round++;
      this.stage = 'wave';
      this.prepareWave();
    }
    for (const player of this.players) {
      if (!player.alive || !player.connected) continue;
      if (this.time - player.lastInput > INPUT_TIMEOUT) player.input = { moveX: 0, moveY: 0, aimX: 0, aimY: 0 };
      this.move(player, player.input.moveX * PLAYER_SPEED * dt, player.input.moveY * PLAYER_SPEED * dt, 14);
      if (player.reloading && this.time >= player.reloadUntil) {
        player.reloading = false;
        player.ammo = this.magazine(player);
      }
      if (Math.hypot(player.input.aimX, player.input.aimY) > 0.2) {
        player.angle = Math.atan2(player.input.aimY, player.input.aimX);
        if (this.stage === 'wave') this.shoot(player);
      }
    }
    if (this.stage !== 'wave') return;
    if (this.remaining > 0 && this.time >= this.nextSpawn) {
      this.spawn();
      this.remaining--;
      this.nextSpawn = this.time + Math.max(240, 650 - this.round * 12);
    }
    for (const turret of this.turrets) {
      const target = this.enemies.filter((enemy) => Math.hypot(enemy.x - turret.x, enemy.y - turret.y) < 400)
        .sort((a, b) => Math.hypot(a.x - turret.x, a.y - turret.y) - Math.hypot(b.x - turret.x, b.y - turret.y))[0];
      if (target && this.time >= turret.nextShot) {
        this.fire(turret.x, turret.y, Math.atan2(target.y - turret.y, target.x - turret.x), 18, turret.owner);
        turret.nextShot = this.time + 350;
      }
    }
    for (const bullet of [...this.bullets]) {
      const oldX = bullet.x;
      const oldY = bullet.y;
      bullet.x += bullet.dx * dt;
      bullet.y += bullet.dy * dt;
      bullet.life -= ms;
      const dx = bullet.x - oldX;
      const dy = bullet.y - oldY;
      const lengthSquared = dx * dx + dy * dy;
      const hit = this.enemies.map((enemy) => {
        const along = lengthSquared ? Math.max(0, Math.min(1, ((enemy.x - oldX) * dx + (enemy.y - oldY) * dy) / lengthSquared)) : 0;
        return { enemy, along, distance: Math.hypot(enemy.x - oldX - along * dx, enemy.y - oldY - along * dy) };
      }).filter(({ enemy, distance }) => distance <= ENEMIES[enemy.type].radius + 5)
        .sort((a, b) => a.along - b.along)[0]?.enemy;
      if (hit) this.damageEnemy(hit, bullet.damage, bullet.owner);
      if (hit || bullet.life <= 0 || !this.inside(bullet.x, bullet.y, 0)) this.bullets.splice(this.bullets.indexOf(bullet), 1);
    }
    for (const enemy of this.enemies) {
      const target = this.players.filter((p) => p.alive && p.connected)
        .sort((a, b) => Math.hypot(a.x - enemy.x, a.y - enemy.y) - Math.hypot(b.x - enemy.x, b.y - enemy.y))[0];
      if (!target) break;
      const distance = Math.hypot(target.x - enemy.x, target.y - enemy.y);
      if (distance > ENEMIES[enemy.type].radius + 14) {
        const waypoint = this.waypoint(enemy, target);
        const dx = waypoint.x - enemy.x;
        const dy = waypoint.y - enemy.y;
        const length = Math.hypot(dx, dy);
        if (length > 0) this.move(enemy, dx / length * ENEMIES[enemy.type].speed * dt, dy / length * ENEMIES[enemy.type].speed * dt, ENEMIES[enemy.type].radius);
      } else if (this.time >= enemy.nextAttack) {
        const damage = ENEMIES[enemy.type].damage * (1 + Math.min(1, (this.round - 1) * 0.04));
        const absorbed = Math.min(target.armor, damage * 0.6);
        target.armor -= absorbed;
        target.health = Math.max(0, target.health - (damage - absorbed));
        if (target.health <= 0) target.alive = false;
        enemy.nextAttack = this.time + 1000;
      }
    }
    if (!this.players.some((p) => p.alive && p.connected)) return this.finish();
    if (this.remaining === 0 && this.enemies.length === 0) this.clearWave();
  }

  private equip(player: PlayerState, weapon: DeadshiftWeapon, loaded: boolean): void {
    player.weapon = weapon;
    player.ammo = loaded ? this.magazine(player) : 0;
    player.reloading = !loaded;
    player.reloadUntil = this.time + DEADSHIFT_WEAPONS[weapon].reloadMs / (1 + player.upgrades[weapon].reload * 0.2);
    player.nextShot = this.time + 200;
  }

  private magazine(player: PlayerState): number {
    return Math.round(DEADSHIFT_WEAPONS[player.weapon].magazine * (1 + player.upgrades[player.weapon].magazine * 0.2));
  }

  private shoot(player: PlayerState): void {
    if (player.reloading || this.time < player.nextShot) return;
    const weapon = DEADSHIFT_WEAPONS[player.weapon];
    const upgrades = player.upgrades[player.weapon];
    for (let i = 0; i < weapon.pellets; i++) {
      const spread = weapon.pellets === 1 ? (Math.random() - 0.5) * weapon.spread : (i / (weapon.pellets - 1) - 0.5) * 2 * weapon.spread;
      this.fire(player.x, player.y, player.angle + spread, weapon.damage * (1 + upgrades.damage * 0.25), player.id);
    }
    player.ammo--;
    player.nextShot = this.time + weapon.fireMs / (1 + upgrades.fireRate * 0.18);
    if (player.ammo <= 0) {
      player.reloading = true;
      player.reloadUntil = this.time + weapon.reloadMs / (1 + upgrades.reload * 0.2);
    }
  }

  private fire(x: number, y: number, angle: number, damage: number, owner: string): void {
    this.bullets.push({ id: this.nextId++, x, y, dx: Math.cos(angle) * BULLET_SPEED, dy: Math.sin(angle) * BULLET_SPEED, damage, owner, life: 1300 });
  }

  private damageEnemy(enemy: Enemy, damage: number, owner: string): void {
    enemy.health -= damage;
    if (enemy.health > 0) return;
    const index = this.enemies.indexOf(enemy);
    if (index < 0) return;
    this.enemies.splice(index, 1);
    this.kills++;
    const player = this.players.find((p) => p.id === owner);
    if (player) {
      player.kills++;
      player.money += ENEMIES[enemy.type].reward;
    }
  }

  private inside(x: number, y: number, radius: number): boolean {
    return [[x - radius, y], [x + radius, y], [x, y - radius], [x, y + radius]].every(([px, py]) =>
      this.map.sections.some((s) => this.open.has(s.id) && px >= s.x && px <= s.x + s.width && py >= s.y && py <= s.y + s.height));
  }

  private move(entity: { x: number; y: number }, dx: number, dy: number, radius: number): void {
    if (this.inside(entity.x + dx, entity.y, radius)) entity.x += dx;
    if (this.inside(entity.x, entity.y + dy, radius)) entity.y += dy;
  }

  private waypoint(from: { x: number; y: number }, target: { x: number; y: number }): { x: number; y: number } {
    const sectionAt = (point: { x: number; y: number }) => this.map.sections.find((s) =>
      this.open.has(s.id) && point.x >= s.x && point.x <= s.x + s.width && point.y >= s.y && point.y <= s.y + s.height);
    const start = sectionAt(from);
    const end = sectionAt(target);
    if (!start || !end || start.id === end.id) return target;
    const queue = [{ id: start.id, first: '' }];
    const visited = new Set([start.id]);
    while (queue.length) {
      const current = queue.shift()!;
      const section = this.map.sections.find((s) => s.id === current.id)!;
      for (const next of section.neighbors) {
        if (!this.open.has(next) || visited.has(next)) continue;
        const first = current.first || next;
        if (next === end.id) {
          const nextSection = this.map.sections.find((s) => s.id === first)!;
          return { x: nextSection.x + nextSection.width / 2, y: nextSection.y + nextSection.height / 2 };
        }
        visited.add(next);
        queue.push({ id: next, first });
      }
    }
    return target;
  }

  private prepareWave(): void {
    const active = this.players.filter((p) => p.connected).length;
    this.remaining = Math.min(180, 4 + active * 3 + (this.round - 1) * (2 + active));
    this.nextSpawn = this.time + 1000;
  }

  private spawn(): void {
    const sections = this.map.sections.filter((section) => this.open.has(section.id));
    const section = sections[Math.floor(Math.random() * sections.length)];
    let x = section.x + 30;
    let y = section.y + 30;
    for (let i = 0; i < 20; i++) {
      x = section.x + 30 + Math.random() * (section.width - 60);
      y = section.y + 30 + Math.random() * (section.height - 60);
      if (this.players.filter((p) => p.alive && p.connected).every((p) => Math.hypot(p.x - x, p.y - y) > 300)) break;
    }
    const roll = Math.random();
    const type: DeadshiftEnemyType = this.round >= 3 && roll < Math.min(0.22, this.round * 0.025) ? 'brute'
      : this.round >= 2 && roll < 0.48 ? 'runner' : 'walker';
    const maxHealth = ENEMIES[type].health * (1 + (this.round - 1) * 0.09);
    this.enemies.push({ id: this.nextId++, type, x, y, health: maxHealth, maxHealth, nextAttack: this.time });
  }

  private clearWave(): void {
    this.roundsSurvived = this.round;
    this.stage = 'break';
    this.breakUntil = this.time + BREAK_MS;
    this.bullets.length = 0;
    for (const [index, player] of this.players.entries()) {
      if (!player.connected || player.alive) continue;
      player.alive = true;
      player.health = 100;
      player.armor = 0;
      player.x = this.map.spawn.x + Math.cos(index * Math.PI * 2 / this.players.length) * 65;
      player.y = this.map.spawn.y + Math.sin(index * Math.PI * 2 / this.players.length) * 65;
      player.input = { moveX: 0, moveY: 0, aimX: 0, aimY: 0 };
      player.weapons = ['pistol'];
      player.upgrades = freshUpgrades();
      this.equip(player, 'pistol', true);
    }
  }

  private finish(): void {
    if (this.stage === 'finished') return;
    this.stage = 'finished';
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    void saveDeadshiftScore({ team: this.team, map: this.map.name, rounds: this.roundsSurvived, kills: this.kills }).then((entries) => {
      this.leaderboard = entries;
      this.leaderboardError = null;
      if (!this.disposed) this.onChange();
    }).catch((error: unknown) => {
      console.error('DeadShift score could not be saved:', error);
      this.leaderboardError = 'Score could not be saved. Check the server logs.';
      if (!this.disposed) this.onChange();
    });
  }
}
