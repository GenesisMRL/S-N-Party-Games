import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { DeadshiftView, Player, RoomTheme } from '@sn-party-games/shared';
import { characterLook } from './Character';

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
  private lastBullets = new Map<number, { x: number; y: number }>();
  private sectionKey = '';
  private latest: { view: DeadshiftView; players: Player[] } | null = null;
  private observer: ResizeObserver;
  private ambient = new THREE.HemisphereLight('#a9c5be', '#29231c', 1.8);
  private keyLight = new THREE.DirectionalLight('#c3d6c6', 2);
  private fog = new THREE.FogExp2('#101817', 0.00016);
  private box = this.geometry(new THREE.BoxGeometry(1, 1, 1));
  private sphere = this.geometry(new THREE.SphereGeometry(1, 10, 8));
  private cylinder = this.geometry(new THREE.CylinderGeometry(1, 1, 1, 10));
  private lightPool = this.geometry(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  private materials = {
    asphalt: this.material('#333730'),
    road: this.material('#252a28'),
    curb: this.material('#6f6a66'),
    facade: this.material('#343939'),
    roof: this.material('#282f30'),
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
    smoke: this.material('#52514c'),
    dead: this.material('#665b5b'),
    players: COLORS.map((color) => this.material(color)),
  };

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene.fog = this.fog;
    this.keyLight.position.set(-500, 1400, -800);
    this.scene.add(this.ambient, this.keyLight, this.ground, this.objects);
    const asphalt = this.createAsphalt();
    this.materials.asphalt.map = asphalt;
    this.materials.road.map = asphalt;
    this.pool = this.createPool();
    this.observer = new ResizeObserver(() => this.render());
    this.observer.observe(canvas);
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
    this.pool.opacity = night ? .95 : .55;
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
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    parent.add(mesh);
    return mesh;
  }

  update(view: DeadshiftView, players: Player[]): void {
    this.latest = { view, players };
    const key = `${view.map.id}:${view.openSections.join(',')}`;
    if (key !== this.sectionKey) {
      this.sectionKey = key;
      this.ground.clear();
      const open = view.map.sections.filter((s) => view.openSections.includes(s.id));
      for (const section of open) {
        const x = section.x + section.width / 2;
        const z = section.y + section.height / 2;
        this.mesh(this.ground, this.box, this.materials.asphalt, x, -8, z, section.width, 16, section.height);
        this.mesh(this.ground, this.box, this.materials.road, x, 1, z, 220, 2, section.height);
        this.mesh(this.ground, this.box, this.materials.road, x, 1, z, section.width, 2, 175);
        for (const alley of [-270, 270]) {
          this.mesh(this.ground, this.box, this.materials.road, x + alley, 1, z, 76, 2, section.height);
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
          // Keep buildings beyond the walkable perimeter so they never block players or navigation.
          const edge = x + side * section.width / 2;
          if (!open.some((other) => other.y === section.y && other.x === section.x + side * section.width)) {
            for (const [i, offset] of [-335, -175, 175, 335].entries()) {
              const tall = 49 + (i * 13 + section.id.length * 7) % 38;
              this.mesh(this.ground, this.box, this.materials.facade, edge + side * 56, tall / 2, z + offset, 108, tall, 121);
              this.mesh(this.ground, this.box, this.materials.roof, edge + side * 56, tall, z + offset, 116, 5, 130);
              for (let w = -1; w <= 1; w++) this.mesh(this.ground, this.box, this.materials.window, edge + side * 1.8, tall * .63, z + offset + w * 32, 1, 10, 15);
              this.mesh(this.ground, this.box, this.materials.debris, edge + side * 72, tall + 8, z + offset, 28, 12, 31);
            }
          }
        }
        for (let i = 0; i < 50; i++) {
          const x = section.x + ((i * 173 + section.id.length * 91) % section.width);
          const z = section.y + ((i * 317 + section.id.length * 43) % section.height);
          this.mesh(this.ground, this.box, i % 7 === 0 ? this.materials.blood : this.materials.debris, x, 2, z, 7 + i % 12, 2, 4 + i % 8);
        }
      }
    }

    this.objects.clear();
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
      const figure = new THREE.Group();
      figure.position.set(player.x, 0, player.y);
      figure.rotation.y = -player.angle;
      this.objects.add(figure);
      this.mesh(figure, this.box, this.materials.dark, 0, 8, -7, 11, 16, 10);
      this.mesh(figure, this.box, this.materials.dark, 0, 8, 7, 11, 16, 10);
      this.mesh(figure, this.box, body, 0, 29, 0, 21, 28, 27);
      this.mesh(figure, this.sphere, kit.skin, 0, 52, 0, 9, 9, 9);
      this.mesh(figure, look.gear === 1 ? this.sphere : this.box, kit.trim, -2, 58, 0, 10, 5, 10);
      this.mesh(figure, this.box, kit.trim, -10, 28, 0, 8, 20, 20);
      this.mesh(figure, this.box, body, 5, 31, -17, 15, 8, 7);
      this.mesh(figure, this.box, body, 5, 31, 17, 15, 8, 7);
      this.mesh(figure, this.box, this.materials.dark, 23, 32, 0, 28, 6, 6);
      const name = member?.name ?? '?';
      const text = `${name}${player.alive ? '' : ' (down)'}  ${Math.ceil(player.health)} HP`;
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
          ctx.strokeText(text, 256, 53); ctx.fillText(text, 256, 53);
        }
        const texture = new THREE.CanvasTexture(canvas);
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
        sprite.scale.set(150, 23, 1);
        label = { sprite, text, texture };
        this.labels.set(player.id, label);
      }
      label.sprite.position.set(player.x, 79, player.y);
      this.objects.add(label.sprite);
    });
    for (const [id, label] of this.labels) {
      if (!usedLabels.has(id)) { label.sprite.material.dispose(); label.texture.dispose(); this.labels.delete(id); }
    }
    for (const enemy of view.enemies) {
      const size = enemy.type === 'brute' ? 26 : enemy.type === 'runner' ? 14 : 18;
      const figure = new THREE.Group();
      figure.position.set(enemy.x, 0, enemy.y);
      const target = view.players.filter((p) => p.connected && p.alive)
        .reduce<typeof view.players[number] | null>((nearest, p) => !nearest || Math.hypot(p.x - enemy.x, p.y - enemy.y) < Math.hypot(nearest.x - enemy.x, nearest.y - enemy.y) ? p : nearest, null);
      if (target) figure.rotation.y = -Math.atan2(target.y - enemy.y, target.x - enemy.x);
      this.objects.add(figure);
      this.mesh(figure, this.box, this.materials.dark, 0, size * .35, -size * .35, size * .5, size * .7, size * .45);
      this.mesh(figure, this.box, this.materials.dark, 0, size * .35, size * .35, size * .5, size * .7, size * .45);
      this.mesh(figure, this.box, this.materials[enemy.type], 0, size * 1.15, 0, size, size, size * 1.4);
      this.mesh(figure, this.sphere, this.materials.skin, 0, size * 1.95, 0, size * .45, size * .45, size * .45);
      this.mesh(figure, this.box, this.materials[enemy.type], size * .6, size * 1.3, -size * .8, size * 1.1, size * .3, size * .3);
      this.mesh(figure, this.box, this.materials[enemy.type], size * .6, size * 1.3, size * .8, size * 1.1, size * .3, size * .3);
      this.mesh(this.objects, this.box, this.materials.blood, enemy.x, size * 2.9, enemy.y, size * 2, 4, 3);
      this.mesh(this.objects, this.box, this.materials.players[1], enemy.x - size * (1 - enemy.health / enemy.maxHealth), size * 2.9 + 1, enemy.y, size * 2 * Math.max(0, enemy.health / enemy.maxHealth), 4, 4);
    }
    for (const turret of view.turrets) {
      this.mesh(this.objects, this.box, this.materials.turret, turret.x, 10, turret.y, 24, 20, 24);
      this.mesh(this.objects, this.cylinder, this.materials.dark, turret.x, 25, turret.y, 8, 12, 8);
    }
    for (const bullet of view.bullets) {
      const previous = this.lastBullets.get(bullet.id);
      const dx = previous ? bullet.x - previous.x : 0;
      const dz = previous ? bullet.y - previous.y : 0;
      const tracer = this.mesh(this.objects, this.box, this.materials.bullet, bullet.x - dx / 3, 18, bullet.y - dz / 3,
        Math.max(5, Math.hypot(dx, dz) * .75), 2.4, 2.4);
      tracer.rotation.y = -Math.atan2(dz, dx);
    }
    this.lastBullets = new Map(view.bullets.map((bullet) => [bullet.id, bullet]));
    for (const explosion of view.explosions) {
      const life = 1 - explosion.remainingMs / 800;
      const glow = Math.max(20, 290 * Math.sin(life * Math.PI));
      this.mesh(this.objects, this.lightPool, this.pool, explosion.x, 4, explosion.y, glow, 1, glow);
      for (let i = 0; i < 10; i++) {
        const angle = i * 2.4;
        const distance = life * (36 + (i * 17) % 102);
        const size = (11 + i % 4 * 3) * Math.sin(life * Math.PI);
        this.mesh(this.objects, this.sphere, life < .48 ? this.materials.explosion : this.materials.smoke,
          explosion.x + Math.cos(angle) * distance, 6 + Math.sin(life * Math.PI) * (18 + i * 4),
          explosion.y + Math.sin(angle) * distance, size, size, size);
      }
    }
    this.render();
  }

  private render(): void {
    if (!this.latest) return;
    const { view } = this.latest;
    const width = Math.max(1, this.canvas.clientWidth), height = Math.max(1, this.canvas.clientHeight);
    fitArenaCamera(this.camera, view.players.filter((p) => p.connected), view.map.spawn, width / height);
    const ratio = this.renderer.getPixelRatio();
    if (this.canvas.width !== Math.floor(width * ratio) || this.canvas.height !== Math.floor(height * ratio)) {
      this.renderer.setSize(width, height, false);
    }
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.observer.disconnect();
    for (const label of this.labels.values()) { label.sprite.material.dispose(); label.texture.dispose(); }
    for (const resource of this.resources) resource.dispose();
    this.renderer.dispose();
  }
}

export function DeadshiftArena({ view, players, theme }: { view: DeadshiftView; players: Player[]; theme: RoomTheme }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const arena = useRef<Arena | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!canvas.current) return;
    try { arena.current = new Arena(canvas.current); }
    catch (err) { console.error('Unable to initialize the DeadShift 3D renderer:', err); setError(true); }
    return () => { arena.current?.dispose(); arena.current = null; };
  }, []);

  useEffect(() => { arena.current?.setTheme(theme); }, [theme]);
  useEffect(() => { arena.current?.update(view, players); }, [view, players]);
  return <>{error && <p className="error">Unable to initialize the DeadShift 3D renderer. Please enable WebGL.</p>}<canvas ref={canvas} width={1280} height={720} className="ds-arena" aria-label="DeadShift 3D arena" /></>;
}
