import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { DeadshiftView, Player, RoomTheme } from '@sn-party-games/shared';

const COLORS = ['#62d1e8', '#f4b65d', '#a8dd79', '#ed7e95', '#bd99ec', '#e9da75', '#75dbc1', '#f29267'];

export function fitArenaCamera(camera: THREE.OrthographicCamera, positions: { x: number; y: number }[], spawn: { x: number; y: number }, aspect: number): void {
  const xs = positions.map((p) => p.x), zs = positions.map((p) => p.y);
  const minX = Math.min(...xs, spawn.x), maxX = Math.max(...xs, spawn.x);
  const minZ = Math.min(...zs, spawn.y), maxZ = Math.max(...zs, spawn.y);
  const halfHeight = Math.max(400, (maxZ - minZ + 500) / 2, (maxX - minX + 500) / (2 * aspect));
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
  private sectionKey = '';
  private latest: { view: DeadshiftView; players: Player[] } | null = null;
  private observer: ResizeObserver;
  private ambient = new THREE.HemisphereLight('#a9c5be', '#29231c', 1.8);
  private keyLight = new THREE.DirectionalLight('#c3d6c6', 2);
  private fog = new THREE.FogExp2('#101817', 0.00016);
  private box = this.geometry(new THREE.BoxGeometry(1, 1, 1));
  private sphere = this.geometry(new THREE.SphereGeometry(1, 10, 8));
  private cylinder = this.geometry(new THREE.CylinderGeometry(1, 1, 1, 10));
  private materials = {
    asphalt: this.material('#333730'),
    road: this.material('#252a28'),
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
    explosion: this.material('#ff8c35', '#a33208'),
    dead: this.material('#665b5b'),
    players: COLORS.map((color) => this.material(color)),
  };

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.scene.fog = this.fog;
    this.keyLight.position.set(-500, 1400, -800);
    this.scene.add(this.ambient, this.keyLight, this.ground, this.objects);
    const asphalt = this.createAsphalt();
    this.materials.asphalt.map = asphalt;
    this.materials.road.map = asphalt;
    this.observer = new ResizeObserver(() => this.render());
    this.observer.observe(canvas);
  }

  setTheme(theme: RoomTheme): void {
    const night = theme === 'night';
    const color = night ? '#0b1821' : '#283b3c';
    this.renderer.setClearColor(color);
    this.fog.color.set(color);
    this.ambient.color.set(night ? '#83b9cc' : '#c7e5d9');
    this.keyLight.color.set(night ? '#a7c7ed' : '#ffe0ae');
    this.keyLight.intensity = night ? 1.5 : 2.4;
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
      for (const section of view.map.sections.filter((s) => view.openSections.includes(s.id))) {
        this.mesh(this.ground, this.box, this.materials.asphalt, section.x + section.width / 2, -8, section.y + section.height / 2, section.width, 16, section.height);
        this.mesh(this.ground, this.box, this.materials.road, section.x + section.width / 2, 1, section.y + section.height / 2, section.width * 0.4, 2, section.height);
        for (let z = section.y + 35; z < section.y + section.height - 30; z += 95) {
          this.mesh(this.ground, this.box, this.materials.marking, section.x + section.width / 2, 3, z, 4, 1, 42);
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
      const body = player.alive ? this.materials.players[index % COLORS.length] : this.materials.dead;
      const figure = new THREE.Group();
      figure.position.set(player.x, 0, player.y);
      figure.rotation.y = -player.angle;
      this.objects.add(figure);
      this.mesh(figure, this.box, this.materials.dark, 0, 8, -7, 11, 16, 10);
      this.mesh(figure, this.box, this.materials.dark, 0, 8, 7, 11, 16, 10);
      this.mesh(figure, this.box, body, 0, 29, 0, 21, 28, 27);
      this.mesh(figure, this.sphere, this.materials.skin, 0, 52, 0, 9, 9, 9);
      this.mesh(figure, this.box, body, 5, 31, -17, 15, 8, 7);
      this.mesh(figure, this.box, body, 5, 31, 17, 15, 8, 7);
      this.mesh(figure, this.box, this.materials.dark, 23, 32, 0, 28, 6, 6);
      const name = players.find((p) => p.id === player.id)?.name ?? '?';
      const text = `${name}${player.alive ? '' : ' (down)'}  ${Math.ceil(player.health)} HP`;
      usedLabels.add(player.id);
      let label = this.labels.get(player.id);
      if (!label || label.text !== text) {
        if (label) { label.sprite.material.dispose(); label.texture.dispose(); }
        const canvas = document.createElement('canvas');
        canvas.width = 512; canvas.height = 64;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.font = 'bold 28px sans-serif'; ctx.textAlign = 'center';
          ctx.lineWidth = 5; ctx.strokeStyle = '#101514'; ctx.fillStyle = '#ffffff';
          ctx.strokeText(text, 256, 42); ctx.fillText(text, 256, 42);
        }
        const texture = new THREE.CanvasTexture(canvas);
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
        sprite.scale.set(150, 19, 1);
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
    for (const bullet of view.bullets) this.mesh(this.objects, this.sphere, this.materials.bullet, bullet.x, 18, bullet.y, 5, 5, 5);
    for (const explosion of view.explosions) {
      const radius = 150 * (1 - explosion.remainingMs / 800);
      this.mesh(this.objects, this.sphere, this.materials.explosion, explosion.x, 15, explosion.y, radius, radius * 0.25, radius);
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
