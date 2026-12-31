import {
  AmbientLight, BoxGeometry, BufferGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide,
  Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, OrthographicCamera,
  RingGeometry, Scene, SphereGeometry, WebGLRenderer,
} from 'three';
import { TOWER_CELL, TOWER_HEIGHT, TOWER_TEAM_COLORS, TOWER_WIDTH, type Player, type RoomTheme, type TowerView } from '@sn-party-games/shared';
import { characterLook } from './Character';
import type { fitTowerCamera } from './tower-camera';
import { createQualityGovernor } from '../lib/renderQuality';

export function towerCellSolid(terrain: string, col: number, row: number): boolean {
  if (col < 0 || col >= TOWER_WIDTH || row < 0 || row >= TOWER_HEIGHT) return false;
  const index = row * TOWER_WIDTH + col;
  return Boolean(terrain.charCodeAt(index >> 3) & (1 << (index & 7)));
}

export function buildTerrainRelief(terrain: string, night: boolean): BufferGeometry {
  const points: number[] = [];
  const colors: number[] = [];
  const layers = (night ? ['#6c6862', '#675451', '#493e47'] : ['#a08665', '#85634d', '#564952']).map((color) => new Color(color));
  const moss = new Color(night ? '#426b5f' : '#65835a');
  const shade = new Color();
  type Vertex = [number, number, number];
  function face(a: Vertex, b: Vertex, c: Vertex, d: Vertex, color: Color) {
    points.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = 0; i < 6; i++) colors.push(color.r, color.g, color.b);
  }
  for (let row = 0; row < TOWER_HEIGHT; row++) {
    for (let col = 0; col < TOWER_WIDTH; col++) {
      if (!towerCellSolid(terrain, col, row)) continue;
      const x = col * TOWER_CELL;
      const y = -row * TOWER_CELL;
      const xx = x + TOWER_CELL;
      const yy = y - TOWER_CELL;
      const top = !towerCellSolid(terrain, col, row - 1);
      const layer = Math.max(0, Math.floor((row + Math.sin(col * .17) * 2) / 10)) % layers.length;
      const color = layers[layer];
      const a: Vertex = [x, y, 0], b: Vertex = [x, yy, 0], c: Vertex = [xx, yy, 0], d: Vertex = [xx, y, 0];
      // The front face is the collision plane. Relief is shallow and behind it.
      const back = ([px, py]: Vertex): Vertex => [px + 3, py + 4, -26];
      shade.copy(color).multiplyScalar(.82 + ((row * 73 + col * 37) % 19) * .017);
      face(a, b, c, d, shade);
      if (top) face(d, back(d), back(a), a, moss);
      if (!towerCellSolid(terrain, col - 1, row)) face(a, back(a), back(b), b, shade.multiplyScalar(.72));
      if (!towerCellSolid(terrain, col + 1, row)) face(c, back(c), back(d), d, shade.copy(color).multiplyScalar(.82));
      if (!towerCellSolid(terrain, col, row + 1)) face(b, back(b), back(c), c, shade.copy(color).multiplyScalar(.55));
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function mountTowerDiorama(canvas: HTMLCanvasElement) {
  // Draws follow state updates, so the governor is fed the CPU cost of each draw.
  const quality = createQualityGovernor({ downMs: 12, upMs: 4, onChange: () => repaint() });
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: quality.tier !== 'low', powerPreference: 'low-power' });
  const scene = new Scene();
  const camera = new OrthographicCamera(0, 1, 0, -1, 1, 500);
  const key = new DirectionalLight('#ffe3b4', 2.45);
  key.position.set(-80, 140, 110);
  const fill = new AmbientLight('#bed7ff', 1.65);
  scene.add(key, fill);
  const stone = new MeshStandardMaterial({ vertexColors: true, roughness: .95, side: DoubleSide });
  const ground = new Mesh(new BufferGeometry(), stone);
  scene.add(ground);
  const box = new BoxGeometry();
  const sphere = new SphereGeometry(1, 10, 7);
  const cylinder = new CylinderGeometry(1, 1, 1, 12).rotateX(Math.PI / 2);
  const ring = new RingGeometry(.93, 1, 36);
  const steel = new MeshStandardMaterial({ color: '#35404b', metalness: .35, roughness: .52 });
  const brass = new MeshStandardMaterial({ color: '#a7844b', metalness: .45, roughness: .46 });
  const visor = new MeshStandardMaterial({ color: '#accdd4', metalness: .22, roughness: .28 });
  const gold = new MeshStandardMaterial({ color: '#ffd47c', emissive: '#916018', emissiveIntensity: .6 });
  const flame = new MeshBasicMaterial({ color: '#ffcb79' });
  const shield = new MeshBasicMaterial({ color: '#9beaff', opacity: .8, transparent: true });
  const blast = new MeshBasicMaterial({ color: '#ffb369', opacity: .75, transparent: true, depthWrite: false });
  function part(parent: Group | Scene, shape: BufferGeometry, material: MeshStandardMaterial | MeshBasicMaterial,
    x: number, y: number, z: number, sx: number, sy: number, sz: number) {
    const mesh = new Mesh(shape, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    parent.add(mesh);
    return mesh;
  }
  const suits = Array.from({ length: 20 }, () => {
    const group = new Group();
    const legs = new Group();
    group.add(legs);
    const armor = new MeshStandardMaterial({ roughness: .58 });
    const helmet = new MeshStandardMaterial({ roughness: .5 });
    const boots = [-1, 1].map((side) => {
      part(group, sphere, armor, side * 6.3, 0, 1.5, 3.8, 4.5, 3);
      return part(legs, sphere, steel, side * 4.5, -5, 1.5, 3, 4, 4.5);
    });
    part(group, sphere, armor, 0, 1.5, 1, 6.5, 6, 4.8);
    part(group, box, steel, 0, 2, -3, 9.5, 9, 3);
    part(group, box, brass, 0, 2, 5, 6, 4, 1.5);
    part(group, box, steel, 0, -.5, 5.4, 8, 1.2, 1);
    part(group, sphere, helmet, 0, 9.5, 1.4, 6, 6, 5.2);
    part(group, box, visor, 0, 10, 5.7, 8, 2.8, 2);
    const launcher = new Group();
    part(launcher, cylinder, steel, 8, 0, 7, 3, 3, 15).rotation.y = Math.PI / 2;
    part(launcher, cylinder, brass, 14.5, 0, 7, 3.5, 3.5, 2).rotation.y = Math.PI / 2;
    group.add(launcher);
    const muzzle = part(launcher, sphere, flame, 17, 0, 7, 3, 2, 2);
    const barrier = part(group, ring, shield, 0, 3, 8, 15, 15, 1);
    scene.add(group);
    return { group, armor, helmet, launcher, barrier, boots, muzzle };
  });
  const tokens: Mesh[] = [];
  const shell = part(scene, sphere, flame, 0, 0, 9, 6, 3.1, 3.1);
  const trail = Array.from({ length: 8 }, (_, i) =>
    part(scene, sphere, flame, 0, 0, 8, 3 - i * .29, 3 - i * .29, 2));
  const shock = part(scene, ring, blast, 0, 0, 10, 1, 1, 1);
  const shards = Array.from({ length: 14 }, () => part(scene, box, brass, 0, 0, 11, 1, 1, 1));
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let terrainKey = '';
  let history: { x: number; y: number }[] = [];
  let lastBlast: { x: number; y: number; remainingMs: number } | null = null;
  let explosionDuration = 1;
  let latest: Parameters<typeof draw> | undefined;
  const stride = new Map<string, { x: number; phase: number }>();
  const repaint = () => { if (latest) draw(...latest); };
  const observer = new ResizeObserver(repaint);
  observer.observe(canvas);
  motion.addEventListener('change', repaint);
  document.addEventListener('visibilitychange', repaint);
  function draw(view: TowerView, players: Player[], theme: RoomTheme, terrain: string, frame: ReturnType<typeof fitTowerCamera>) {
      latest = [view, players, theme, terrain, frame];
      if (document.hidden || renderer.getContext().isContextLost()) return;
      const started = performance.now();
      const lowQuality = quality.tier === 'low';
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (!width || !height) return;
      const ratio = quality.pixelRatio(Math.min(1.5, 1920 / width, 1080 / height));
      if (ratio !== renderer.getPixelRatio()) renderer.setPixelRatio(ratio);
      if (canvas.width !== Math.floor(width * ratio) || canvas.height !== Math.floor(height * ratio)) renderer.setSize(width, height, false);
      camera.position.set(frame.x, -frame.y, 100);
      camera.right = TOWER_WIDTH * TOWER_CELL / frame.scale;
      camera.bottom = -(TOWER_HEIGHT * TOWER_CELL / frame.scale);
      camera.updateProjectionMatrix();
      const night = theme === 'night';
      key.color.set(night ? '#b7cef9' : '#ffe3b4');
      fill.intensity = night ? 1.28 : 1.65;
      const nextKey = `${theme}:${view.terrain}`;
      if (nextKey !== terrainKey) {
        terrainKey = nextKey;
        ground.geometry.dispose();
        ground.geometry = buildTerrainRelief(terrain, night);
      }
      suits.forEach(({ group, armor, helmet, launcher, barrier, boots, muzzle }, i) => {
        const player = view.players[i];
        group.visible = !!player?.alive;
        if (!player?.alive) return;
        const look = characterLook(players.find((member) => member.id === player.id)?.character);
        const previous = stride.get(player.id);
        const distance = previous ? player.x - previous.x : 0;
        const phase = (previous?.phase ?? 0) + Math.abs(distance) * .19;
        stride.set(player.id, { x: player.x, phase });
        const step = motion.matches || Math.abs(distance) < .1 ? 0 : Math.sin(phase);
        group.position.set(player.x, -player.y + Math.abs(step) * .65, 5);
        group.rotation.z = -step * Math.sign(distance) * .08;
        boots.forEach((boot, index) => { boot.position.y = -5 + step * (index ? 1 : -1) * 1.6; });
        armor.color.set(player.team === null ? TOWER_TEAM_COLORS[i % TOWER_TEAM_COLORS.length] : TOWER_TEAM_COLORS[player.team]);
        helmet.color.set(look.trim);
        launcher.rotation.z = player.id === view.activeId ? view.aim.angle * Math.PI / 180 : .64;
        launcher.scale.x = view.aim.weapon === 'heavy' && player.id === view.activeId ? 1.2 : 1;
        muzzle.visible = !motion.matches && player.id === view.activeId && !!view.projectile &&
          Math.hypot(view.projectile.x - player.x, view.projectile.y - player.y) < 70;
        launcher.position.x = muzzle.visible ? -Math.cos(launcher.rotation.z) * 2 : 0;
        launcher.position.y = muzzle.visible ? -Math.sin(launcher.rotation.z) * 2 : 0;
        barrier.visible = player.shield;
      });
      while (tokens.length < view.coins.length) tokens.push(part(scene, cylinder, gold, 0, 0, 5, 4.8, 4.8, 2.4));
      tokens.forEach((token, i) => {
        const coin = view.coins[i];
        token.visible = !!coin;
        if (coin) {
          token.position.set(coin.x, -coin.y, 5);
          token.rotation.y = motion.matches ? 0 : .35 + i % 4 * .2;
        }
      });
      const projectile = view.projectile;
      shell.visible = !!projectile;
      if (projectile) {
        const prev = history[0];
        if (!prev || prev.x !== projectile.x || prev.y !== projectile.y) {
          history.unshift({ x: projectile.x, y: projectile.y });
          history.length = Math.min(history.length, trail.length + 1);
          if (prev) shell.rotation.z = Math.atan2(prev.y - projectile.y, projectile.x - prev.x);
        }
        shell.position.set(projectile.x, -projectile.y, 9);
      } else history = [];
      trail.forEach((mesh, i) => {
        const point = history[i + 1];
        mesh.visible = !!point && !motion.matches && !(lowQuality && i % 2);
        if (point) mesh.position.set(point.x, -point.y, 8);
      });
      const impact = view.explosion;
      shock.visible = !!impact;
      if (impact) {
        if (!lastBlast || impact.x !== lastBlast.x || impact.y !== lastBlast.y || impact.remainingMs > lastBlast.remainingMs) {
          explosionDuration = Math.max(1, impact.remainingMs);
        }
        const elapsed = Math.max(0, 1 - impact.remainingMs / explosionDuration);
        const radius = impact.radius * (motion.matches ? 1 : .18 + .82 * elapsed);
        shock.position.set(impact.x, -impact.y, 10);
        shock.scale.set(radius, radius, 1);
        blast.opacity = motion.matches ? .7 : .85 * (1 - elapsed);
        shards.forEach((chunk, i) => {
          chunk.visible = !motion.matches && !(lowQuality && i % 2);
          const angle = i * 2.4;
          const distance = elapsed * impact.radius * (.45 + i % 4 * .16);
          chunk.position.set(impact.x + Math.cos(angle) * distance, -impact.y + Math.sin(angle) * distance + Math.sin(elapsed * Math.PI) * 16, 11);
          chunk.rotation.set(i, 0, elapsed * 6 + i);
          chunk.scale.setScalar((3 + i % 4) * Math.max(.05, 1 - elapsed));
        });
      } else shards.forEach((chunk) => { chunk.visible = false; });
      lastBlast = impact;
      renderer.render(scene, camera);
      quality.sample(performance.now() - started);
  }
  return {
    draw,
    dispose() {
      quality.dispose();
      observer.disconnect();
      motion.removeEventListener('change', repaint);
      document.removeEventListener('visibilitychange', repaint);
      [ground.geometry, box, sphere, cylinder, ring].forEach((shape) => shape.dispose());
      [stone, steel, brass, visor, gold, flame, shield, blast].forEach((material) => material.dispose());
      suits.forEach(({ armor, helmet }) => { armor.dispose(); helmet.dispose(); });
      renderer.dispose();
    },
  };
}
