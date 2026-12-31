import {
  GUNRUNNERS_LAPS, GUNRUNNERS_LAP_LENGTH, GUNRUNNERS_ROAD_HALF_WIDTH, gunrunnersTrackTurn,
  type GunrunnersHazard, type GunrunnersInput, type GunrunnersItem, type GunrunnersRacer, type GunrunnersView, type Player,
} from '../shared.js';

const COUNTDOWN_MS = 3000;
const INPUT_TIMEOUT = 500;
const MAX_RACE_MS = 5 * 60_000;
const FINISH_GRACE_MS = 45_000;
const NEUTRAL: GunrunnersInput = { steer: 0, accelerate: false, brake: false, drift: false };

interface Racer extends GunrunnersRacer {
  input: GunrunnersInput;
  lastInput: number;
  accelerateSince: number | null;
  boostUntil: number;
  shieldUntil: number;
  spinUntil: number;
  invulnerableUntil: number;
  roughUntil: number;
}

interface Pickup { id: number; distance: number; lane: number; availableAt: number }
interface Hazard { id: number; distance: number; lane: number; type: GunrunnersHazard; owner: string | null; expires: number }
interface Rocket { id: number; distance: number; lane: number; owner: string; expires: number }

function trackPosition(distance: number): number {
  return ((distance % GUNRUNNERS_LAP_LENGTH) + GUNRUNNERS_LAP_LENGTH) % GUNRUNNERS_LAP_LENGTH;
}

function crossed(previous: number, current: number, target: number): boolean {
  const next = target + (Math.floor((previous - target) / GUNRUNNERS_LAP_LENGTH) + 1) * GUNRUNNERS_LAP_LENGTH;
  return current >= next;
}

export class Gunrunners {
  private readonly racers: Racer[];
  private readonly pickups: Pickup[];
  private readonly hazards: Hazard[] = [
    { id: 1, distance: 940, lane: -65, type: 'wreck', owner: null, expires: Infinity },
    { id: 2, distance: 1710, lane: 62, type: 'tires', owner: null, expires: Infinity },
    { id: 3, distance: 2590, lane: -52, type: 'gravel', owner: null, expires: Infinity },
    { id: 4, distance: 3100, lane: 0, type: 'barricade', owner: null, expires: Infinity },
    { id: 5, distance: 4140, lane: 63, type: 'wreck', owner: null, expires: Infinity },
    { id: 6, distance: 4550, lane: -58, type: 'gravel', owner: null, expires: Infinity },
  ];
  private readonly rockets: Rocket[] = [];
  private readonly collisionTimes = new Map<string, number>();
  private collisionCount = 0;
  private stage: GunrunnersView['stage'] = 'countdown';
  private time = 0;
  private raceStartedAt = COUNTDOWN_MS;
  private firstFinishAt: number | null = null;
  private nextId = 100;
  private timer: NodeJS.Timeout | null = null;
  private paused = false;
  private lastTick = 0;

  constructor(players: Pick<Player, 'id' | 'name'>[], private readonly onChange: () => void, private readonly random = Math.random) {
    this.racers = players.map((player, index) => ({
      ...player, distance: -Math.floor(index / 4) * 55, lane: (index % 4 - 1.5) * 50,
      speed: 0, lateralSpeed: 0, position: index + 1, lap: 1, connected: true, finishedAt: null, dnf: false,
      item: null, boosting: false, shielded: false, spinning: false, drifting: false, driftCharge: 0,
      input: { ...NEUTRAL }, lastInput: -INPUT_TIMEOUT, accelerateSince: null,
      boostUntil: 0, shieldUntil: 0, spinUntil: 0, invulnerableUntil: 0, roughUntil: 0,
    }));
    this.pickups = [500, 1400, 2300, 3520, 4360].flatMap((distance, row) =>
      [-75, 0, 75].map((lane, column) => ({ id: row * 3 + column, distance, lane, availableAt: 0 })),
    );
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
    if (paused) for (const racer of this.racers) {
      racer.input = { ...NEUTRAL };
      racer.accelerateSince = null;
    }
  }

  setInput(id: string, input: GunrunnersInput): void {
    const racer = this.racers.find((entry) => entry.id === id && entry.connected && entry.finishedAt === null && !entry.dnf);
    if (!racer || !input || !Number.isFinite(input.steer) ||
      typeof input.accelerate !== 'boolean' || typeof input.brake !== 'boolean' || typeof input.drift !== 'boolean') return;
    if (input.accelerate && !racer.input.accelerate) racer.accelerateSince = this.time;
    if (!input.accelerate) racer.accelerateSince = null;
    racer.input = { steer: Math.max(-1, Math.min(1, input.steer)), accelerate: input.accelerate, brake: input.brake, drift: input.drift };
    racer.lastInput = this.time;
  }

  act(id: string, action: 'item' | 'recover'): string | null {
    const racer = this.racers.find((entry) => entry.id === id && entry.connected && !entry.dnf && entry.finishedAt === null);
    if (!racer || this.stage !== 'racing') return 'You cannot act right now.';
    if (action === 'recover') {
      racer.lane = 0;
      racer.speed = 0;
      racer.lateralSpeed = 0;
      racer.spinUntil = this.time + 1000;
      racer.driftCharge = 0;
      racer.drifting = false;
      return null;
    }
    if (action !== 'item') return 'Invalid action.';
    if (!racer.item) return 'No power-up available.';
    const item = racer.item;
    racer.item = null;
    if (item === 'nitro') racer.boostUntil = Math.max(racer.boostUntil, this.time + 2200);
    if (item === 'shield') racer.shieldUntil = this.time + 6000;
    if (item === 'slick') this.hazards.push({
      id: this.nextId++, distance: trackPosition(racer.distance - 45), lane: racer.lane,
      type: 'slick', owner: racer.id, expires: this.time + 25_000,
    });
    if (item === 'rocket') this.rockets.push({
      id: this.nextId++, distance: racer.distance + 30, lane: racer.lane, owner: racer.id, expires: this.time + 6000,
    });
    if (item === 'pulse') {
      for (const target of this.racers) {
        if (target.id !== id && target.connected && !target.dnf && target.finishedAt === null &&
          target.distance > racer.distance && target.distance - racer.distance < 450) this.hit(target);
      }
    }
    return null;
  }

  removePlayer(id: string): void {
    const racer = this.racers.find((entry) => entry.id === id);
    if (!racer) return;
    racer.connected = false;
    if (racer.finishedAt === null) racer.dnf = true;
    this.finishIfNeeded();
  }

  advance(milliseconds: number): void {
    if (!Number.isFinite(milliseconds) || milliseconds <= 0) return;
    let remaining = milliseconds;
    while (remaining > 0 && this.stage !== 'finished') {
      const step = Math.min(50, remaining);
      remaining -= step;
      this.tick(step);
    }
  }

  view(): GunrunnersView {
    const ranking = this.ranking();
    return {
      stage: this.stage,
      countdownMs: Math.max(0, COUNTDOWN_MS - this.time),
      raceMs: Math.max(0, this.time - this.raceStartedAt),
      collisionCount: this.collisionCount,
      laps: GUNRUNNERS_LAPS,
      racers: this.racers.map((racer) => ({
        id: racer.id, name: racer.name, distance: racer.distance, lane: racer.lane, speed: racer.speed, lateralSpeed: racer.lateralSpeed,
        position: ranking.indexOf(racer) + 1, lap: Math.min(GUNRUNNERS_LAPS, Math.floor(Math.max(0, racer.distance) / GUNRUNNERS_LAP_LENGTH) + 1),
        connected: racer.connected, finishedAt: racer.finishedAt, dnf: racer.dnf, item: racer.item,
        boosting: racer.boostUntil > this.time, shielded: racer.shieldUntil > this.time,
        spinning: racer.spinUntil > this.time, drifting: racer.drifting, driftCharge: racer.driftCharge,
      })),
      pickups: this.pickups.map(({ id, distance, lane, availableAt }) => ({ id, distance, lane, available: availableAt <= this.time })),
      hazards: this.hazards.map(({ id, distance, lane, type }) => ({ id, distance, lane, type })),
      rockets: this.rockets.map(({ id, distance, lane }) => ({ id, distance: trackPosition(distance), lane })),
    };
  }

  private tick(ms: number): void {
    this.time += ms;
    for (const racer of this.racers) {
      if (this.time - racer.lastInput > INPUT_TIMEOUT) {
        racer.input = { ...NEUTRAL };
        racer.accelerateSince = null;
      }
    }
    if (this.stage === 'countdown') {
      if (this.time < COUNTDOWN_MS) return;
      this.stage = 'racing';
      for (const racer of this.racers) {
        if (!racer.input.accelerate || racer.accelerateSince === null) continue;
        if (racer.accelerateSince >= COUNTDOWN_MS - 900) racer.boostUntil = this.time + 1800;
        else racer.spinUntil = this.time + 900;
      }
    }
    const seconds = ms / 1000;
    for (const racer of this.racers) {
      if (!racer.connected || racer.dnf || racer.finishedAt !== null) continue;
      const previous = racer.distance;
      const offRoad = Math.abs(racer.lane) > GUNRUNNERS_ROAD_HALF_WIDTH;
      const maxSpeed = offRoad ? 75 : racer.roughUntil > this.time ? 100 : racer.boostUntil > this.time ? 235 : 170;
      if (racer.spinUntil > this.time) racer.speed = Math.max(0, racer.speed - 260 * seconds);
      else if (racer.input.brake) racer.speed = Math.max(-65, racer.speed - 180 * seconds);
      else if (racer.input.accelerate) racer.speed = Math.min(maxSpeed, racer.speed + 85 * seconds);
      else racer.speed = Math.sign(racer.speed) * Math.max(0, Math.abs(racer.speed) - 40 * seconds);
      if (racer.speed > maxSpeed) racer.speed = Math.max(maxSpeed, racer.speed - 100 * seconds);
      const drifting = racer.input.drift && Math.abs(racer.input.steer) > .2 && racer.speed > 70 && racer.spinUntil <= this.time;
      const steer = racer.spinUntil <= this.time ? racer.input.steer : 0;
      const curve = gunrunnersTrackTurn(racer.distance + 180) - gunrunnersTrackTurn(racer.distance);
      const desired = steer * Math.min(108, Math.abs(racer.speed) * .72) * Math.sign(racer.speed) -
        curve * Math.abs(racer.speed) * (drifting ? .16 : .07);
      const grip = drifting ? 3.8 : Math.abs(steer) > .05 ? 11 : 17;
      racer.lateralSpeed += (desired - racer.lateralSpeed) * (1 - Math.exp(-grip * seconds));
      const lane = racer.lane + racer.lateralSpeed * seconds;
      racer.lane = Math.max(-180, Math.min(180, lane));
      if (lane !== racer.lane) racer.lateralSpeed = 0;
      if (drifting) racer.driftCharge = Math.min(3000, racer.driftCharge + ms);
      else if (racer.drifting) {
        if (racer.driftCharge >= 700) racer.boostUntil = this.time + (racer.driftCharge >= 1800 ? 1900 : 1000);
        racer.driftCharge = 0;
      }
      racer.drifting = drifting;
      racer.distance = Math.max(-150, racer.distance + racer.speed * seconds);
      for (const pickup of this.pickups) {
        if (!racer.item && pickup.availableAt <= this.time && Math.abs(racer.lane - pickup.lane) < 34 &&
          crossed(previous, racer.distance, pickup.distance)) {
          racer.item = this.drawItem(racer);
          pickup.availableAt = this.time + 5000;
        }
      }
      for (const hazard of this.hazards) {
        const range = hazard.type === 'gravel' ? 45 : hazard.type === 'barricade' ? 38 : 32;
        if (hazard.owner !== racer.id && Math.abs(racer.lane - hazard.lane) < range && crossed(previous, racer.distance, hazard.distance)) {
          if (hazard.type === 'gravel' || hazard.type === 'tires') {
            racer.roughUntil = this.time + (hazard.type === 'tires' ? 1250 : 800);
            racer.speed *= hazard.type === 'tires' ? .66 : .8;
          } else this.hit(racer);
        }
      }
      if (racer.distance >= GUNRUNNERS_LAP_LENGTH * GUNRUNNERS_LAPS) {
        racer.distance = GUNRUNNERS_LAP_LENGTH * GUNRUNNERS_LAPS;
        racer.finishedAt = this.time - this.raceStartedAt;
        if (this.firstFinishAt === null) this.firstFinishAt = this.time;
      }
    }
    this.collideRacers();
    this.moveRockets(seconds);
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      if (this.hazards[i].expires <= this.time) this.hazards.splice(i, 1);
    }
    this.finishIfNeeded();
  }

  private ranking(): Racer[] {
    return [...this.racers].sort((a, b) => {
      if (a.dnf !== b.dnf) return a.dnf ? 1 : -1;
      if (a.finishedAt !== null && b.finishedAt !== null) return a.finishedAt - b.finishedAt;
      if (a.finishedAt !== null) return -1;
      if (b.finishedAt !== null) return 1;
      return b.distance - a.distance;
    });
  }

  private drawItem(racer: Racer): GunrunnersItem {
    const position = this.ranking().indexOf(racer);
    const pool: GunrunnersItem[] = position === 0
      ? ['slick', 'slick', 'shield', 'rocket', 'nitro']
      : ['nitro', 'nitro', 'rocket', 'rocket', 'pulse', 'shield', 'slick'];
    return pool[Math.min(pool.length - 1, Math.floor(this.random() * pool.length))];
  }

  private hit(racer: Racer): void {
    if (racer.invulnerableUntil > this.time) return;
    racer.invulnerableUntil = this.time + 1200;
    if (racer.shieldUntil > this.time) {
      racer.shieldUntil = 0;
      return;
    }
    racer.spinUntil = this.time + 1200;
    racer.boostUntil = 0;
    racer.speed *= .3;
    racer.drifting = false;
    racer.driftCharge = 0;
  }

  private collideRacers(): void {
    const active = this.racers.filter((racer) => racer.connected && !racer.dnf && racer.finishedAt === null);
    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const a = active[i];
        const b = active[j];
        const key = [a.id, b.id].sort().join(':');
        const gap = trackPosition(a.distance - b.distance);
        if (Math.min(gap, GUNRUNNERS_LAP_LENGTH - gap) >= 32 || Math.abs(a.lane - b.lane) >= 30 ||
          (this.collisionTimes.get(key) ?? 0) > this.time) continue;
        this.collisionTimes.set(key, this.time + 800);
        this.collisionCount++;
        const direction = a.lane <= b.lane ? -1 : 1;
        a.lane = Math.max(-180, Math.min(180, a.lane + direction * 14));
        b.lane = Math.max(-180, Math.min(180, b.lane - direction * 14));
        a.lateralSpeed = direction * 38;
        b.lateralSpeed = -direction * 38;
        a.speed *= .88;
        b.speed *= .88;
      }
    }
  }

  private moveRockets(seconds: number): void {
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const rocket = this.rockets[i];
      if (rocket.expires <= this.time) { this.rockets.splice(i, 1); continue; }
      const target = this.racers.filter((racer) => racer.id !== rocket.owner && racer.connected && !racer.dnf &&
        racer.finishedAt === null && racer.distance >= rocket.distance - 30 && racer.distance - rocket.distance < 1000)
        .sort((a, b) => a.distance - b.distance)[0];
      if (target) rocket.lane += Math.max(-100 * seconds, Math.min(100 * seconds, target.lane - rocket.lane));
      const previous = rocket.distance;
      rocket.distance += 280 * seconds;
      if (target && target.distance >= previous - 20 && target.distance <= rocket.distance + 20 && Math.abs(target.lane - rocket.lane) < 30) {
        this.hit(target);
        this.rockets.splice(i, 1);
      }
    }
  }

  private finishIfNeeded(): void {
    if (this.stage === 'finished') return;
    if (this.racers.every((racer) => racer.finishedAt !== null || racer.dnf) ||
      (this.stage === 'racing' && (this.time - this.raceStartedAt >= MAX_RACE_MS ||
        (this.firstFinishAt !== null && this.time - this.firstFinishAt >= FINISH_GRACE_MS)))) {
      for (const racer of this.racers) if (racer.finishedAt === null) racer.dnf = true;
      this.stage = 'finished';
    }
  }
}
