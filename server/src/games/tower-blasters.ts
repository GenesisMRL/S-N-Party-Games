import {
  TOWER_CELL, TOWER_COSTS, TOWER_GRAVITY, TOWER_HEIGHT, TOWER_TURN_MS, TOWER_WIDTH, towerShotSpeed,
  type Player, type TowerInput, type TowerPlayer, type TowerSetup, type TowerShopItem, type TowerView, type TowerWeapon,
} from '../shared.js';

const WIDTH = TOWER_WIDTH * TOWER_CELL;
const HEIGHT = TOWER_HEIGHT * TOWER_CELL;
const RADIUS = 8;
const MOVE_SPEED = 90;
const INPUT_TIMEOUT = 350;
const KILL_REWARD = 30;
const COIN_VALUE = 10;
const WEAPONS: Record<TowerWeapon, { radius: number; damage: number }> = {
  launcher: { radius: 48, damage: 48 }, grenade: { radius: 65, damage: 55 }, heavy: { radius: 85, damage: 75 },
};

interface Fighter extends TowerPlayer {
  lastAim: Pick<TowerInput, 'angle' | 'power'>;
  vx: number;
  vy: number;
  lastMove: number;
  move: number;
  fallStart: number;
}
interface Projectile { x: number; y: number; vx: number; vy: number; weapon: TowerWeapon; owner: string; age: number }
interface Coin { id: number; x: number; y: number; vy: number }

export class TowerBlasters {
  private readonly terrain = new Uint8Array(TOWER_WIDTH * TOWER_HEIGHT);
  private readonly players: Fighter[];
  private readonly order: string[];
  private readonly wallets = new Map<string, number>();
  private readonly coins: Coin[] = [];
  private stage: TowerView['stage'] = 'turn';
  private activeIndex = 0;
  private remainingMs = TOWER_TURN_MS;
  private aim: TowerInput = { move: 0, angle: 45, power: 70, weapon: 'launcher' };
  private projectile: Projectile | null = null;
  private explosion: { x: number; y: number; radius: number; until: number } | null = null;
  private time = 0;
  private settleMs = 0;
  private damageOwner: string | null = null;
  private winnerIds: string[] = [];
  private timer: NodeJS.Timeout | null = null;
  private paused = false;
  private lastTick = 0;

  constructor(players: Pick<Player, 'id' | 'name'>[], private readonly setup: TowerSetup, private readonly onChange: () => void, random = Math.random) {
    const phase = random() * Math.PI * 2;
    const relief = 7 + random() * 7;
    const frequency = .04 + random() * .025;
    const towerCenters = [Math.round(TOWER_WIDTH * (.24 + random() * .12)), Math.round(TOWER_WIDTH * (.66 + random() * .12))];
    const heights: number[] = [];
    for (let x = 0; x < TOWER_WIDTH; x++) {
      const desired = Math.round(41 + Math.sin(x * frequency + phase) * relief + Math.sin(x * .13 - phase) * 4);
      const previous = heights[x - 1] ?? desired;
      heights.push(Math.max(previous - 1, Math.min(previous + 1, desired)));
    }
    for (const center of towerCenters) {
      const top = heights[center] - 13;
      for (let x = center - 7; x <= center + 7; x++) {
        const distance = Math.abs(x - center);
        heights[x] = Math.min(heights[x], top + Math.max(0, distance - 3) * 2 - (distance === 3 ? 2 : 0));
      }
    }
    const spawnXs = players.map((_, index) => Math.round(4 + index * (TOWER_WIDTH - 9) / (players.length - 1)));
    for (const x of spawnXs) {
      const ground = heights[x];
      for (let i = Math.max(0, x - 1); i <= Math.min(TOWER_WIDTH - 1, x + 1); i++) heights[i] = ground;
    }
    for (let x = 0; x < TOWER_WIDTH; x++) {
      for (let y = heights[x]; y < TOWER_HEIGHT; y++) this.terrain[y * TOWER_WIDTH + x] = 1;
    }
    for (const center of towerCenters) {
      const floor = Math.min(TOWER_HEIGHT - 3, Math.max(heights[center - 13], heights[center + 13]) + 3);
      for (let x = center - 15; x <= center + 15; x++) {
        const flank = Math.abs(x - center);
        const arch = floor - Math.round(8 + 4 * (1 - flank / 15));
        const ceiling = flank >= 12 ? Math.min(arch, heights[x]) : arch;
        for (let y = ceiling; y < floor; y++) this.terrain[y * TOWER_WIDTH + x] = 0;
      }
    }
    this.players = players.map((player, index) => {
      const team = setup.teamCount ? setup.teams[player.id] : null;
      const key = team === null ? player.id : `team:${team}`;
      if (!this.wallets.has(key)) this.wallets.set(key, 30);
      let ground = heights[spawnXs[index]];
      while (ground < TOWER_HEIGHT - 1 && !this.terrain[ground * TOWER_WIDTH + spawnXs[index]]) ground++;
      return {
        ...player, team, x: (spawnXs[index] + .5) * TOWER_CELL, y: ground * TOWER_CELL - RADIUS,
        health: 100, alive: true, connected: true, coins: 30, shield: false, inventory: { grenade: 0, heavy: 0 },
        vx: 0, vy: 0, lastMove: -INPUT_TIMEOUT, move: 0, fallStart: 0, lastAim: { angle: 45, power: 70 },
      };
    });
    const queues = setup.teamCount
      ? Array.from({ length: setup.teamCount }, (_, team) => this.players.filter((player) => player.team === team).map((player) => player.id))
      : this.players.map((player) => [player.id]);
    this.order = [];
    while (queues.some((queue) => queue.length)) {
      for (const queue of queues) {
        const id = queue.shift();
        if (id) this.order.push(id);
      }
    }
    for (let i = 0; i < 16; i++) {
      const start = Math.floor(i * TOWER_WIDTH / 16);
      const x = Math.max(2, Math.min(TOWER_WIDTH - 3, start + Math.floor(random() * 10)));
      this.coins.push({ id: i, x: (x + .5) * TOWER_CELL, y: heights[x] * TOWER_CELL - 10, vy: 0 });
    }
  }

  start(): void {
    this.lastTick = Date.now();
    this.timer = setInterval(() => {
      const now = Date.now();
      if (!this.paused) this.advance(Math.min(100, now - this.lastTick));
      this.lastTick = now;
      if (!this.paused) this.onChange();
      if (this.stage === 'finished') this.dispose();
    }, 50);
  }

  dispose(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.lastTick = Date.now();
    if (paused) for (const player of this.players) player.move = 0;
  }

  setInput(id: string, input: TowerInput): void {
    const player = this.active();
    if (!player || player.id !== id || this.stage !== 'turn' || !this.validInput(input)) return;
    player.move = Math.max(-1, Math.min(1, input.move));
    player.lastMove = this.time;
    this.aim = { move: player.move, angle: Math.max(0, Math.min(180, input.angle)), power: Math.max(25, Math.min(100, input.power)), weapon: input.weapon };
    player.lastAim = { angle: this.aim.angle, power: this.aim.power };
  }

  fire(id: string, input: TowerInput): string | null {
    const player = this.active();
    if (!player || player.id !== id || this.stage !== 'turn') return 'It is not your turn.';
    if (!this.validInput(input)) return 'Invalid shot.';
    const weapon = input.weapon;
    if (weapon !== 'launcher' && player.inventory[weapon] <= 0) return 'Weapon is out of ammunition.';
    if (weapon !== 'launcher') player.inventory[weapon]--;
    const angle = Math.max(0, Math.min(180, input.angle)) * Math.PI / 180;
    const speed = towerShotSpeed(input.power);
    this.aim = { move: 0, angle: Math.max(0, Math.min(180, input.angle)), power: Math.max(25, Math.min(100, input.power)), weapon };
    player.lastAim = { angle: this.aim.angle, power: this.aim.power };
    this.projectile = {
      x: player.x + Math.cos(angle) * 18, y: player.y - Math.sin(angle) * 18,
      vx: Math.cos(angle) * speed, vy: -Math.sin(angle) * speed, weapon, owner: id, age: 0,
    };
    player.move = 0;
    this.stage = 'projectile';
    this.onChange();
    return null;
  }

  jump(id: string): string | null {
    const player = this.active();
    if (!player || player.id !== id || this.stage !== 'turn' || !player.alive) return 'It is not your turn.';
    if (player.vy !== 0 || !this.solid(player.x, player.y + RADIUS + 1)) return 'You cannot jump in midair.';
    player.vy = -245;
    player.fallStart = player.y;
    return null;
  }

  buy(id: string, item: TowerShopItem): string | null {
    const player = this.players.find((entry) => entry.id === id && entry.connected && entry.alive);
    if (!player || this.stage === 'finished') return 'You cannot buy items right now.';
    if (!Object.hasOwn(TOWER_COSTS, item)) return 'Invalid item.';
    if (item === 'heal' && player.health >= 100) return 'Health is already full.';
    if (item === 'shield' && player.shield) return 'Shield is already active.';
    const key = this.walletKey(player);
    const balance = this.wallets.get(key) ?? 0;
    if (balance < TOWER_COSTS[item]) return 'Not enough coins.';
    this.wallets.set(key, balance - TOWER_COSTS[item]);
    if (item === 'heal') player.health = Math.min(100, player.health + 40);
    else if (item === 'shield') player.shield = true;
    else player.inventory[item]++;
    this.onChange();
    return null;
  }

  removePlayer(id: string): void {
    const player = this.players.find((entry) => entry.id === id);
    if (!player) return;
    player.connected = false;
    player.alive = false;
    if (this.stage !== 'projectile' && this.stage !== 'settling' && this.checkWinner()) return;
    if (this.stage === 'turn' && this.active()?.id === id) this.nextTurn();
  }

  advance(ms: number): void {
    if (!Number.isFinite(ms) || ms <= 0) return;
    while (ms > 0 && this.stage !== 'finished') {
      const step = Math.min(50, ms);
      ms -= step;
      this.tick(step);
    }
  }

  view(): TowerView {
    const bytes = Buffer.alloc(Math.ceil(this.terrain.length / 8));
    for (let i = 0; i < this.terrain.length; i++) if (this.terrain[i]) bytes[i >> 3] |= 1 << (i & 7);
    return {
      stage: this.stage, terrain: bytes.toString('base64'),
      players: this.players.map((player) => ({
        id: player.id, name: player.name, team: player.team, x: player.x, y: player.y,
        health: player.health, alive: player.alive, connected: player.connected,
        coins: this.wallets.get(this.walletKey(player)) ?? 0, shield: player.shield, inventory: { ...player.inventory },
      })),
      coins: this.coins.map(({ id, x, y }) => ({ id, x, y })),
      projectile: this.projectile ? { x: this.projectile.x, y: this.projectile.y, weapon: this.projectile.weapon } : null,
      explosion: this.explosion && this.explosion.until > this.time
        ? { x: this.explosion.x, y: this.explosion.y, radius: this.explosion.radius, remainingMs: this.explosion.until - this.time }
        : null,
      activeId: this.stage === 'finished' ? null : this.active()?.id ?? null,
      remainingMs: this.remainingMs,
      aim: { angle: this.aim.angle, power: this.aim.power, weapon: this.aim.weapon },
      winnerIds: [...this.winnerIds], teamCount: this.setup.teamCount,
    };
  }

  private validInput(input: TowerInput): boolean {
    return !!input && Number.isFinite(input.move) && Number.isFinite(input.angle) && Number.isFinite(input.power) &&
      (input.weapon === 'launcher' || input.weapon === 'grenade' || input.weapon === 'heavy');
  }

  private active(): Fighter | undefined {
    return this.players.find((player) => player.id === this.order[this.activeIndex]);
  }

  private walletKey(player: Fighter): string {
    return player.team === null ? player.id : `team:${player.team}`;
  }

  private solid(x: number, y: number): boolean {
    if (x < 0 || x >= WIDTH || y < 0) return false;
    if (y >= HEIGHT) return false;
    return !!this.terrain[Math.floor(y / TOWER_CELL) * TOWER_WIDTH + Math.floor(x / TOWER_CELL)];
  }

  private groundAt(x: number, fromY: number, maxDrop: number): number | null {
    for (let y = Math.max(0, Math.floor(fromY)); y <= Math.min(HEIGHT - 1, fromY + maxDrop); y += 2) {
      if (this.solid(x, y)) return Math.floor(y / TOWER_CELL) * TOWER_CELL;
    }
    return null;
  }

  private tick(ms: number): void {
    this.time += ms;
    const dt = ms / 1000;
    const current = this.active();
    if (this.stage === 'turn' && current?.alive) {
      this.remainingMs = Math.max(0, this.remainingMs - ms);
      if (this.time - current.lastMove <= INPUT_TIMEOUT && current.move) {
        const nextX = Math.max(RADIUS, Math.min(WIDTH - RADIUS, current.x + current.move * MOVE_SPEED * dt));
        const ground = this.groundAt(nextX, current.y + RADIUS - 18, 30);
        if (current.vy !== 0) {
          if (!this.solid(nextX, current.y) && !this.solid(nextX, current.y - RADIUS + 1)) current.x = nextX;
        } else if (ground !== null && ground >= current.y + RADIUS - 18) {
          current.x = nextX;
          if (ground < current.y + RADIUS) current.y = ground - RADIUS;
        } else if (!this.solid(nextX, current.y)) {
          current.x = nextX;
        }
      }
      this.collect(current);
    }
    if (this.projectile) this.moveProjectile(dt, ms);
    for (const player of this.players) if (player.alive) this.fall(player, dt);
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const coin = this.coins[i];
      coin.vy = Math.min(450, coin.vy + TOWER_GRAVITY * dt);
      const ground = this.groundAt(coin.x, coin.y + 8, coin.vy * dt + 2);
      if (ground === null) coin.y += coin.vy * dt;
      else { coin.y = ground - 8; coin.vy = 0; }
      if (coin.y > HEIGHT + 10) this.coins.splice(i, 1);
    }
    if (this.stage === 'turn' && this.checkWinner()) return;
    if (this.stage === 'turn' && this.remainingMs === 0) this.nextTurn();
    if (this.stage === 'settling') {
      this.settleMs += ms;
      if (this.settleMs >= 800 && (this.players.every((player) => !player.alive || (player.vy === 0 && player.vx === 0)) || this.settleMs >= 5000)) this.nextTurn();
    }
  }

  private collect(player: Fighter): void {
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const coin = this.coins[i];
      if (Math.hypot(player.x - coin.x, player.y - coin.y) <= 23) {
        const key = this.walletKey(player);
        this.wallets.set(key, (this.wallets.get(key) ?? 0) + COIN_VALUE);
        this.coins.splice(i, 1);
      }
    }
  }

  private moveProjectile(dt: number, ms: number): void {
    const shot = this.projectile;
    if (!shot) return;
    shot.age += ms;
    const steps = Math.max(1, Math.ceil(Math.hypot(shot.vx * dt, shot.vy * dt) / 4));
    for (let i = 0; i < steps; i++) {
      shot.vy += TOWER_GRAVITY * dt / steps;
      shot.x += shot.vx * dt / steps;
      shot.y += shot.vy * dt / steps;
      const playerHit = this.players.some((player) => player.alive && (player.id !== shot.owner || shot.age > 350) &&
        Math.hypot(shot.x - player.x, shot.y - player.y) < RADIUS + 4);
      if (playerHit || this.solid(shot.x, shot.y)) {
        this.explode(shot);
        return;
      }
      if (shot.x < 0 || shot.x >= WIDTH || shot.y >= HEIGHT || shot.age >= 8000) {
        this.projectile = null;
        this.stage = 'settling';
        this.settleMs = 0;
        return;
      }
    }
  }

  private explode(shot: Projectile): void {
    const { radius, damage } = WEAPONS[shot.weapon];
    this.explosion = { x: shot.x, y: shot.y, radius, until: this.time + 600 };
    this.damageOwner = shot.owner;
    for (let y = Math.max(0, Math.floor((shot.y - radius) / TOWER_CELL)); y < Math.min(TOWER_HEIGHT, Math.ceil((shot.y + radius) / TOWER_CELL)); y++) {
      for (let x = Math.max(0, Math.floor((shot.x - radius) / TOWER_CELL)); x < Math.min(TOWER_WIDTH, Math.ceil((shot.x + radius) / TOWER_CELL)); x++) {
        if (Math.hypot((x + .5) * TOWER_CELL - shot.x, (y + .5) * TOWER_CELL - shot.y) < radius) this.terrain[y * TOWER_WIDTH + x] = 0;
      }
    }
    for (const player of this.players) {
      if (!player.alive) continue;
      const distance = Math.hypot(player.x - shot.x, player.y - shot.y);
      if (distance > radius + RADIUS) continue;
      const amount = Math.max(1, Math.round(damage * (1 - distance / (radius + RADIUS) * .65)));
      this.damage(player, amount, shot.owner);
      if (player.alive) {
        const strength = 1 - distance / (radius + RADIUS) * .5;
        player.vx = (player.x < shot.x ? -1 : 1) * 170 * strength;
        player.vy = -170 * strength;
        player.fallStart = player.y;
      }
    }
    this.projectile = null;
    this.stage = 'settling';
    this.settleMs = 0;
  }

  private fall(player: Fighter, dt: number): void {
    const previousY = player.y;
    const horizontalSteps = Math.max(1, Math.ceil(Math.abs(player.vx * dt) / 4));
    for (let i = 0; i < horizontalSteps; i++) {
      const nextX = player.x + player.vx * dt / horizontalSteps;
      if (this.solid(nextX, player.y) || this.solid(nextX, player.y - RADIUS + 1)) {
        player.vx = 0;
        break;
      }
      player.x = nextX;
    }
    player.vx *= Math.pow(.35, dt);
    if (Math.abs(player.vx) < 1) player.vx = 0;
    player.vy = Math.min(450, player.vy + TOWER_GRAVITY * dt);
    let nextY = player.y + player.vy * dt;
    if (player.vy >= 0) {
      const ground = this.groundAt(player.x, player.y + RADIUS, Math.max(2, nextY - player.y + 2));
      if (ground !== null) {
        nextY = ground - RADIUS;
        if (player.fallStart && nextY - player.fallStart > 100) this.damage(player, Math.floor((nextY - player.fallStart - 100) / 4), this.damageOwner);
        player.vy = 0;
        player.fallStart = 0;
      } else if (!player.fallStart) player.fallStart = previousY;
    }
    player.y = nextY;
    if (player.y > HEIGHT + 20) this.damage(player, 1000, this.damageOwner);
  }

  private damage(player: Fighter, amount: number, ownerId: string | null): void {
    if (player.shield) { player.shield = false; amount = Math.ceil(amount * .35); }
    player.health = Math.max(0, player.health - amount);
    if (player.health > 0) return;
    player.alive = false;
    const owner = this.players.find((entry) => entry.id === ownerId);
    if (owner && owner.id !== player.id && (owner.team === null || owner.team !== player.team)) {
      const key = this.walletKey(owner);
      this.wallets.set(key, (this.wallets.get(key) ?? 0) + KILL_REWARD);
    }
  }

  private checkWinner(): boolean {
    const survivors = this.players.filter((player) => player.alive && player.connected);
    const groups = new Set(survivors.map((player) => this.walletKey(player)));
    if (groups.size > 1) return false;
    const winningGroup = survivors[0] && this.walletKey(survivors[0]);
    this.winnerIds = winningGroup ? this.players.filter((player) => this.walletKey(player) === winningGroup).map((player) => player.id) : [];
    this.stage = 'finished';
    return true;
  }

  private nextTurn(): void {
    if (this.checkWinner()) return;
    for (let i = 0; i < this.order.length; i++) {
      this.activeIndex = (this.activeIndex + 1) % this.order.length;
      if (this.active()?.alive && this.active()?.connected) break;
    }
    this.stage = 'turn';
    this.remainingMs = TOWER_TURN_MS;
    this.damageOwner = null;
    this.aim = { move: 0, ...this.active()!.lastAim, weapon: 'launcher' };
  }
}
