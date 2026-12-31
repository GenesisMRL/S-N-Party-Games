import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { type DeadshiftView, type Language, type Player, type RoomTheme } from '@sn-party-games/shared';
import { characterLook } from './Character';
import { clearDistrict, createDistrict, weatheredRoad } from './deadshift-district';
import { DeadshiftTacticalMap } from './DeadshiftTacticalMap';
import { createQualityGovernor } from '../lib/renderQuality';

const COLORS = ['#62d1e8', '#f4b65d', '#a8dd79', '#ed7e95', '#bd99ec', '#e9da75', '#75dbc1', '#f29267'];

export function fitArenaCamera(camera: THREE.OrthographicCamera, positions: { x: number; y: number }[], spawn: { x: number; y: number }, aspect: number): void {
  const visible = positions.length ? positions : [spawn];
  const xs = visible.map((p) => p.x), zs = visible.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minZ = Math.min(...zs), maxZ = Math.max(...zs);
  const margin = 220;
  const halfHeight = Math.max(260, (maxZ - minZ + margin * 2) / 2, (maxX - minX + margin * 2) / (2 * aspect));
  camera.left = -halfHeight * aspect; camera.right = halfHeight * aspect;
  camera.top = halfHeight; camera.bottom = -halfHeight;
  const x = (minX + maxX) / 2, z = (minZ + maxZ) / 2;
  camera.position.set(x, 1800, z + 1100);
  camera.lookAt(x, 0, z);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

class Arena {
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 10000);
  private renderer: THREE.WebGLRenderer;
  private ground = new THREE.Group();
  private objects = new THREE.Group();
  private resources: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[] = [];
  private labels = new Map<string, { sprite: THREE.Sprite; text: string; texture: THREE.CanvasTexture }>();
  private characterMaterials = new Map<number, { outfit: THREE.Material; trim: THREE.Material; skin: THREE.Material }>();
  private lastActors = new Map<string | number, { x: number; y: number; stride: number }>();
  private reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private dynamicMeshes: THREE.Mesh[] = [];
  private dynamicGroups: THREE.Group[] = [];
  private meshIndex = 0;
  private groupIndex = 0;
  private buildingFrame = false;
  private sectionKey = '';
  private latest: { view: DeadshiftView; players: Player[] } | null = null;
  private observer: ResizeObserver;
  contextLost = false;
  // Frames follow state updates, so the governor is fed the CPU cost of rebuilding and drawing each one.
  private quality = createQualityGovernor({ downMs: 14, upMs: 5, onChange: () => this.render() });
  private ambient = new THREE.HemisphereLight('#a9c5be', '#29231c', 1.8);
  private keyLight = new THREE.DirectionalLight('#c3d6c6', 2);
  private fog = new THREE.FogExp2('#101817', 0.00016);
  private box = this.geometry(new THREE.BoxGeometry(1, 1, 1));
  private sphere = this.geometry(new THREE.SphereGeometry(1, 14, 10));
  private cylinder = this.geometry(new THREE.CylinderGeometry(1, 1, 1, 10));
  private armorShape = this.geometry(new THREE.IcosahedronGeometry(1, 2));
  private limb = this.geometry(new THREE.CapsuleGeometry(.5, 1, 4, 8));
  private shockwave = this.geometry(new THREE.RingGeometry(.88, 1, 36).rotateX(-Math.PI / 2));
  private lightPool = this.geometry(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  private dressDistrict = createDistrict(this.box, this.sphere, this.cylinder, (color, emissive) => this.material(color, emissive));
  private materials = {
    asphalt: this.material('#333730'),
    road: this.material('#252a28'),
    curb: this.material('#6f6a66'),
    window: this.material('#9b6b42', '#8e3d13'),
    marking: this.material('#756c4c'),
    debris: this.material('#555446'),
    blood: this.material('#572d29'),
    dark: this.material('#222a27'),
    skin: this.material('#aaab8b'),
    walker: this.material('#728265'),
    runner: this.material('#a18463'),
    brute: this.material('#834c48'),
    turret: this.material('#9aaea4'),
    bullet: this.material('#ffe39a', '#b26b20'),
    explosion: this.material('#ffc369', '#e6570f'),
    spark: this.material('#ffd59b', '#a24820'),
    visor: this.material('#89a8a3', '#294648'),
    armor: this.material('#707d7b'),
    smoke: this.material('#52514c'),
    dead: this.material('#665b5b'),
    players: COLORS.map((color) => this.material(color)),
  };
  private shadow = new THREE.MeshBasicMaterial({ color: '#131b20', transparent: true, opacity: .46, depthWrite: false });
  private shadowShape = this.geometry(new THREE.CircleGeometry(.5, 16).rotateX(-Math.PI / 2));

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.quality.tier !== 'low' });
    this.resources.push(this.shadow);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.16;
    this.scene.fog = this.fog;
    this.keyLight.position.set(-500, 1400, -800);
    this.scene.add(this.ambient, this.keyLight, this.ground, this.objects);
    this.observer = new ResizeObserver(() => this.render());
    try {
      const asphalt = this.createAsphalt();
      this.materials.asphalt.map = asphalt;
      this.materials.road.map = asphalt;
      this.pool = this.createPool();
      this.observer.observe(canvas);
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  private pool: THREE.MeshBasicMaterial;

  private createPool() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to paint the arena lighting');
    const falloff = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    falloff.addColorStop(0, '#ffd89ad9');
    falloff.addColorStop(.4, '#f4a55752');
    falloff.addColorStop(1, '#f4a55700');
    ctx.fillStyle = falloff;
    ctx.fillRect(0, 0, 64, 64);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: .63 });
    this.resources.push(map, material);
    return material;
  }

  setTheme(theme: RoomTheme): void {
    const night = theme === 'night';
    const color = night ? '#0b1821' : '#283b3c';
    this.renderer.setClearColor(color);
    this.fog.color.set(color);
    this.ambient.color.set(night ? '#83b9cc' : '#c7e5d9');
    this.keyLight.color.set(night ? '#a7c7ed' : '#ffe0ae');
    this.keyLight.intensity = night ? 1.5 : 2.4;
    this.pool.opacity = night ? .92 : .66;
    this.render();
  }

  private createAsphalt(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to paint the arena texture');
    ctx.fillStyle = '#d6d3cc';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = i % 3 ? '#584e3f36' : '#fffaf255';
      ctx.fillRect((i * 73 + Math.floor(i / 13) * 29) % 256, (i * 47 + Math.floor(i / 31) * 11) % 256, 1 + i % 3, 1);
    }
    weatheredRoad(ctx);
    ctx.strokeStyle = '#70695788';
    ctx.beginPath(); ctx.moveTo(20, 33); ctx.lineTo(48, 61); ctx.lineTo(45, 80); ctx.lineTo(76, 104);
    ctx.moveTo(48, 61); ctx.lineTo(64, 59); ctx.lineTo(81, 69); ctx.stroke();
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(3, 3);
    this.resources.push(texture);
    return texture;
  }

  private geometry<T extends THREE.BufferGeometry>(value: T): T {
    this.resources.push(value);
    return value;
  }

  private material(color: string, emissive = '#000000'): THREE.MeshStandardMaterial {
    const value = new THREE.MeshStandardMaterial({ color, emissive, roughness: 0.9 });
    this.resources.push(value);
    return value;
  }

  private mesh(parent: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material,
    x: number, y: number, z: number, width: number, height: number, depth: number): THREE.Mesh {
    let mesh: THREE.Mesh;
    if (this.buildingFrame) {
      const index = this.meshIndex++;
      mesh = this.dynamicMeshes[index] ?? (this.dynamicMeshes[index] = new THREE.Mesh(geometry, material));
      mesh.geometry = geometry;
      mesh.material = material;
      mesh.rotation.set(0, 0, 0);
    } else mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    parent.add(mesh);
    return mesh;
  }

  private figure(x: number, y: number, angle: number, radius: number) {
    this.mesh(this.objects, this.shadowShape, this.shadow, x, 3.8, y, radius * 2.2, 1, radius * 1.65);
    const index = this.groupIndex++;
    const group = this.dynamicGroups[index] ?? (this.dynamicGroups[index] = new THREE.Group());
    group.clear();
    group.position.set(x, 0, y);
    group.rotation.set(0, angle, 0);
    this.objects.add(group);
    return group;
  }

  update(view: DeadshiftView, players: Player[]): void {
    this.latest = { view, players };
    const key = `${view.map.id}:${view.openSections.join(',')}`;
    if (key !== this.sectionKey) {
      this.sectionKey = key;
      clearDistrict(this.ground);
      const open = view.map.sections.filter((s) => view.openSections.includes(s.id));
      for (const section of open) {
        const x = section.x + section.width / 2;
        const z = section.y + section.height / 2;
        this.mesh(this.ground, this.box, this.materials.asphalt, x, -8, z, section.width, 16, section.height);
        this.mesh(this.ground, this.box, this.materials.road, x, 1, z, 220, 2, section.height);
        this.mesh(this.ground, this.box, this.materials.road, x, .95, z, section.width, 2, 175);
        for (const alley of [-270, 270]) {
          this.mesh(this.ground, this.box, this.materials.road, x + alley, .9, z, 76, 2, section.height);
          for (const wing of [-1, 1]) {
            this.mesh(this.ground, this.box, this.materials.curb, x + alley + wing * 44, 1.5, z, 9, 3, section.height);
          }
        }
        for (let offset = -section.height / 2 + 38; offset < section.height / 2; offset += 87) {
          if (Math.abs(offset) < 110) continue;
          this.mesh(this.ground, this.box, this.materials.marking, x, 3, z + offset, 5, 1, 39);
          this.mesh(this.ground, this.box, this.materials.marking, x + offset, 3, z, 37, 1, 4);
        }
        for (const side of [-1, 1]) {
          for (let i = -4; i <= 4; i++) {
            this.mesh(this.ground, this.box, this.materials.curb, x + i * 19, 3, z + side * 111, 9, 1, 26);
          }
          for (const row of [-315, -155, 155, 315]) {
            const lightX = x + side * 120;
              this.mesh(this.ground, this.lightPool, this.pool, lightX - side * 29, 4, z + row, 184, 1, 154);
            this.mesh(this.ground, this.cylinder, this.materials.dark, lightX, 26, z + row, 2.5, 52, 2.5);
            this.mesh(this.ground, this.box, this.materials.window, lightX - side * 8, 52, z + row, 18, 4, 7);
          }
        }
        for (let i = 0; i < 50; i++) {
          const x = section.x + ((i * 173 + section.id.length * 91) % section.width);
          const z = section.y + ((i * 317 + section.id.length * 43) % section.height);
          this.mesh(this.ground, this.box, i % 7 === 0 ? this.materials.blood : this.materials.debris, x, 2, z, 7 + i % 12, 2, 4 + i % 8);
        }
      }
      this.dressDistrict(this.ground, view);
    }

    const started = performance.now();
    const lowQuality = this.quality.tier === 'low';
    this.objects.clear();
    this.meshIndex = 0;
    this.groupIndex = 0;
    this.buildingFrame = true;
    const actorPositions = new Map<string | number, { x: number; y: number; stride: number }>();
    const step = (id: string | number, x: number, y: number) => {
      const prior = this.lastActors.get(id);
      const distance = prior ? Math.hypot(x - prior.x, y - prior.y) : 0;
      const stride = (prior?.stride ?? 0) + Math.min(distance, 28) * .075;
      actorPositions.set(id, { x, y, stride });
      return this.reducedMotion.matches || distance < .1 ? 0 : Math.sin(stride);
    };
    const usedLabels = new Set<string>();
    view.players.forEach((player, index) => {
      if (!player.connected) return;
      const member = players.find((p) => p.id === player.id);
      const seed = member?.character ?? index;
      const look = characterLook(seed);
      let kit = this.characterMaterials.get(seed);
      if (!kit) {
        kit = { outfit: this.material(look.outfit), trim: this.material(look.trim), skin: this.material(look.skin) };
        this.characterMaterials.set(seed, kit);
      }
      const body = player.alive ? kit.outfit : this.materials.dead;
      const figure = this.figure(player.x, player.y, -player.angle, 18);
      const stride = step(player.id, player.x, player.y);
      if (!player.alive) {
        figure.rotation.z = Math.PI / 2;
        figure.position.y = 14;
      }
      for (const side of [-1, 1]) {
        this.mesh(figure, this.limb, this.materials.dark, stride * side * 6, 12, side * 8, 9, 12, 8).rotation.z = stride * side * .43;
        this.mesh(figure, this.box, this.materials.armor, 4 + stride * side * 8, 4, side * 8, 13, 7, 9);
        this.mesh(figure, this.armorShape, body, 4, 36, side * 13, 8, 8, 8);
        this.mesh(figure, this.box, kit.trim, 12, 31, side * 12, 16, 6, 7).rotation.y = side * -.40;
        this.mesh(figure, this.box, kit.trim, -8, 27, side * 8, 12, 16, 8);
      }
      this.mesh(figure, this.armorShape, body, 0, 30, 0, 12, 16, 16);
      this.mesh(figure, this.box, player.armor > 0 ? this.materials.armor : kit.trim, 7, 34, 0, 8, 16, 21);
      this.mesh(figure, this.sphere, kit.skin, 1, 48, 0, 8, 9, 8);
      this.mesh(figure, this.armorShape, look.gear === 1 ? kit.trim : body, -1, 53, 0, 10, 8, 10);
      this.mesh(figure, this.box, this.materials.visor, 7, 50, 0, 4, 4, 13);
      const length = player.weapon === 'pistol' ? 13 : player.weapon === 'smg' ? 22 : 34;
      const gun = this.mesh(figure, this.box, this.materials.dark, 14 + length / 2, 33, 0, length, 6, 6);
      if (player.reloading) gun.rotation.z = -.45;
      const name = member?.name ?? '?';
      const text = `${name}  ${Math.ceil(player.health)} HP`;
      usedLabels.add(player.id);
      let label = this.labels.get(player.id);
      if (!label || label.text !== text) {
        if (label) { label.sprite.material.dispose(); label.texture.dispose(); }
        const canvas = document.createElement('canvas');
        canvas.width = 512; canvas.height = 80;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.font = 'bold 36px sans-serif'; ctx.textAlign = 'center';
          ctx.lineWidth = 6; ctx.strokeStyle = '#101514'; ctx.fillStyle = '#ffffff';
          ctx.strokeText(text, 256, 53, 488); ctx.fillText(text, 256, 53, 488);
        }
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
        sprite.scale.set(150, 23, 1);
        label = { sprite, text, texture };
        this.labels.set(player.id, label);
      }
      label.sprite.position.set(player.x, player.alive ? 79 : 33, player.y);
      this.objects.add(label.sprite);
    });
    for (const [id, label] of this.labels) {
      if (!usedLabels.has(id)) { label.sprite.material.dispose(); label.texture.dispose(); this.labels.delete(id); }
    }
    const targets = view.players.filter((p) => p.connected && p.alive);
    for (const enemy of view.enemies) {
      const size = enemy.type === 'brute' ? 26 : enemy.type === 'runner' ? 14 : 18;
      const target = targets.reduce<typeof view.players[number] | null>((nearest, p) => !nearest || Math.hypot(p.x - enemy.x, p.y - enemy.y) < Math.hypot(nearest.x - enemy.x, nearest.y - enemy.y) ? p : nearest, null);
      const figure = this.figure(enemy.x, enemy.y, target ? -Math.atan2(target.y - enemy.y, target.x - enemy.x) : 0, size);
      const stride = step(enemy.id, enemy.x, enemy.y);
      const brute = enemy.type === 'brute';
      const runner = enemy.type === 'runner';
      const hide = this.materials[enemy.type];
      this.mesh(figure, this.armorShape, hide, runner ? size * .24 : 0, size * 1.3, 0,
        size * .62, size * .72, size * (brute ? .92 : .57)).rotation.z = runner ? -.55 : -.12;
      this.mesh(figure, this.sphere, this.materials.skin, size * (runner ? .66 : .29), size * 1.91, 0, size * .39, size * .43, size * .40);
      for (const side of [-1, 1]) {
        this.mesh(figure, this.limb, this.materials.dark, size * stride * side * .27, size * .40,
          size * side * .31, size * .34, size * .44, size * .31).rotation.z = stride * side * (runner ? .94 : .53);
        const armX = size * (brute ? .28 : runner ? .31 + stride * side * .37 : .56);
        this.mesh(figure, this.armorShape, hide, armX, size * 1.23, side * size * (brute ? .91 : .65),
          size * (brute ? .55 : 1.22), size * (brute ? .76 : .27), size * (brute ? .45 : .27)).rotation.z = brute ? -.27 : stride * side * .37;
        this.mesh(figure, this.box, this.materials.spark, size * (runner ? .98 : .60), size * 1.99, size * side * .15, 2.5, 2.2, 3);
      }
      if (enemy.health < enemy.maxHealth || brute) {
        const health = Math.max(0, enemy.health / enemy.maxHealth);
        this.mesh(this.objects, this.box, this.materials.blood, enemy.x, size * 2.9, enemy.y, size * 2, 3.4, 3);
        this.mesh(this.objects, this.box, this.materials.players[1], enemy.x - size * (1 - health), size * 2.9 + 1, enemy.y, size * 2 * health, 3.4, 4);
      }
    }
    this.lastActors = actorPositions;
    for (const turret of view.turrets) {
      const target = view.enemies.reduce<DeadshiftView['enemies'][number] | undefined>((near, enemy) =>
        !near || Math.hypot(enemy.x - turret.x, enemy.y - turret.y) < Math.hypot(near.x - turret.x, near.y - turret.y) ? enemy : near, undefined);
      const base = this.figure(turret.x, turret.y, target ? -Math.atan2(target.y - turret.y, target.x - turret.x) : 0, 15);
      this.mesh(base, this.box, this.materials.dark, 0, 5, 0, 25, 8, 22);
      this.mesh(base, this.cylinder, this.materials.turret, 0, 12, 0, 7, 13, 7);
      this.mesh(base, this.box, this.materials.turret, 2, 23, 0, 15, 11, 17);
      for (const z of [-5, 5]) this.mesh(base, this.box, this.materials.dark, 13, 26, z, 17, 3, 3);
      this.mesh(base, this.box, this.materials.visor, 2, 29, 0, 7, 2, 4);
    }
    for (const bullet of view.bullets) {
      const length = this.reducedMotion.matches ? 14 : 38;
      this.mesh(this.objects, this.sphere, this.materials.bullet, bullet.x - Math.cos(bullet.angle) * length / 2, 22,
        bullet.y - Math.sin(bullet.angle) * length / 2, length / 2, .75, .75).rotation.y = -bullet.angle;
    }
    for (const impact of view.impacts) {
      const blood = impact.kind === 'blood';
      const life = 1 - impact.remainingMs / 450;
      if (blood) this.mesh(this.objects, this.sphere, this.materials.blood, impact.x, .85, impact.y, 13 * (1 - life * .4), .45, 9);
      if (this.reducedMotion.matches) continue;
      for (let i = 0; i < (blood ? 6 : 4) / (lowQuality ? 2 : 1); i++) {
        const angle = impact.id * 2.4 + i * 2.399;
        const distance = life * (22 + i * 4);
        const size = Math.max(.18, (blood ? 2.6 : 1.8) * (1 - life));
        this.mesh(this.objects, this.sphere, blood ? this.materials.blood : this.materials.spark,
          impact.x + Math.cos(angle) * distance, 5 + Math.sin(life * Math.PI) * (blood ? 21 : 12),
          impact.y + Math.sin(angle) * distance, size, size, size);
      }
    }
    for (const explosion of view.explosions) {
      const life = THREE.MathUtils.clamp(1 - explosion.remainingMs / 400, 0, 1);
      const radius = this.reducedMotion.matches ? 92 : 36 + life * 98;
      this.mesh(this.objects, this.shockwave, this.materials.spark, explosion.x, 5, explosion.y, radius, 1, radius);
      if (this.reducedMotion.matches) continue;
      const flash = Math.max(18, (1 - life) * 142);
      this.mesh(this.objects, this.lightPool, this.pool, explosion.x, 4, explosion.y, flash, 1, flash);
      for (let i = 0; i < (lowQuality ? 4 : 8); i++) {
        const angle = i * 2.4;
        const distance = life * (36 + (i * 17) % 102);
        const size = (5 + i % 4 * 2) * Math.sin(life * Math.PI);
        this.mesh(this.objects, this.armorShape, life < .48 ? this.materials.explosion : this.materials.smoke,
          explosion.x + Math.cos(angle) * distance, 6 + Math.sin(life * Math.PI) * (18 + i * 4),
          explosion.y + Math.sin(angle) * distance, size, size, size);
      }
    }
    this.buildingFrame = false;
    this.render();
    this.quality.sample(performance.now() - started);
  }

  private render(): void {
    if (!this.latest || this.contextLost || document.hidden) return;
    const { view } = this.latest;
    const width = Math.max(1, this.canvas.clientWidth), height = Math.max(1, this.canvas.clientHeight);
    fitArenaCamera(this.camera, view.players.filter((p) => p.connected), view.map.spawn, width / height);
    const ratio = this.quality.pixelRatio(Math.min(1.5, 1920 / width, 1080 / height));
    if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio);
    if (this.canvas.width !== Math.floor(width * ratio) || this.canvas.height !== Math.floor(height * ratio)) {
      this.renderer.setSize(width, height, false);
    }
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.quality.dispose();
    this.observer.disconnect();
    clearDistrict(this.ground);
    for (const label of this.labels.values()) { label.sprite.material.dispose(); label.texture.dispose(); }
    for (const resource of this.resources) resource.dispose();
    this.renderer.dispose();
  }
}

export function DeadshiftArena({ view, players, theme, language }: { view: DeadshiftView; players: Player[]; theme: RoomTheme; language: Language }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const arena = useRef<Arena | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    try { arena.current = new Arena(element); }
    catch (err) { console.error('Unable to initialize the DeadShift 3D renderer:', err); setError(true); }
    const lost = (event: Event) => {
      event.preventDefault();
      if (arena.current) arena.current.contextLost = true;
      setError(true);
    };
    const restored = () => {
      if (!arena.current) return;
      arena.current.contextLost = false;
      setError(false);
    };
    element.addEventListener('webglcontextlost', lost);
    element.addEventListener('webglcontextrestored', restored);
    return () => {
      element.removeEventListener('webglcontextlost', lost);
      element.removeEventListener('webglcontextrestored', restored);
      arena.current?.dispose();
      arena.current = null;
    };
  }, []);

  useEffect(() => { arena.current?.setTheme(theme); }, [theme]);
  useEffect(() => { if (!error) arena.current?.update(view, players); }, [view, players, error]);
  return <>
    {error && <DeadshiftTacticalMap view={view} language={language} />}
    <canvas hidden={error} ref={canvas} width={1280} height={720} className="ds-arena" aria-label="DeadShift 3D" />
  </>;
}
