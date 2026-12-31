import {
  AmbientLight, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight,
  DodecahedronGeometry, FogExp2, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera,
  PlaneGeometry, Scene, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, WebGLRenderer,
} from 'three';
import {
  GUNRUNNERS_LAP_LENGTH, GUNRUNNERS_ROAD_HALF_WIDTH, gunrunnersTrackBend, gunrunnersTrackTurn,
  type GunrunnersHazard, type GunrunnersView, type Player, type RoomTheme,
} from '@sn-party-games/shared';
import { characterLook } from './Character';
import { createQualityGovernor } from '../lib/renderQuality';

const scale = .05;
const halfRoad = GUNRUNNERS_ROAD_HALF_WIDTH * scale;
const roadStep = 35;
const segments = 52;
const bend = (distance: number) => gunrunnersTrackBend(distance) * 25;
const relative = (position: number, origin: number) =>
  ((position - origin + GUNRUNNERS_LAP_LENGTH / 2) % GUNRUNNERS_LAP_LENGTH + GUNRUNNERS_LAP_LENGTH) %
    GUNRUNNERS_LAP_LENGTH - GUNRUNNERS_LAP_LENGTH / 2;

export function mountWasteland(grid: HTMLDivElement, canvas: HTMLCanvasElement) {
  // Renders are driven by state updates, so the governor is fed scheduling latency plus CPU render time.
  const quality = createQualityGovernor({ downMs: 28, upMs: 14, onChange: () => schedule() });
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: quality.tier !== 'low', powerPreference: 'low-power' });
  } catch (error) {
    console.warn('Gunrunners 3D could not start; using the 2D race views.', error);
    return null;
  }
  const scene = new Scene();
  const camera = new PerspectiveCamera(60, 1, .1, 150);
  const haze = new FogExp2('#cc9270', .022);
  scene.fog = haze;
  const sky = new Color();
  scene.background = sky;
  const sun = new DirectionalLight('#ffdbab', 2.4);
  sun.position.set(-12, 9, -15);
  const fill = new AmbientLight('#bed7ff', 1.4);
  scene.add(sun, fill);
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<MeshStandardMaterial | MeshBasicMaterial>();
  function geometry<T extends BufferGeometry>(value: T) { geometries.add(value); return value; }
  function material(color: string, metalness = 0, roughness = .86) {
    const result = new MeshStandardMaterial({ color, metalness, roughness, flatShading: true });
    materials.add(result);
    return result;
  }
  function glow(color: string, opacity = 1) {
    const result = new MeshBasicMaterial({ color, opacity, transparent: opacity !== 1, depthWrite: opacity === 1 });
    materials.add(result);
    return result;
  }
  const box = geometry(new BoxGeometry());
  const rock = geometry(new DodecahedronGeometry(1));
  const tire = geometry(new CylinderGeometry(1, 1, 1, 12).rotateZ(Math.PI / 2));
  const sphere = geometry(new SphereGeometry(1, 14, 9));
  const plane = geometry(new PlaneGeometry().rotateX(-Math.PI / 2));
  function mesh(parent: Scene | Group, shape: BufferGeometry, surface: MeshStandardMaterial | MeshBasicMaterial,
    x: number, y: number, z: number, width: number, height: number, depth: number) {
    const part = new Mesh(shape, surface);
    part.position.set(x, y, z);
    part.scale.set(width, height, depth);
    parent.add(part);
    return part;
  }
  const steel = material('#414142', .56, .46);
  const alloy = material('#a49d88', .62, .43);
  const rubber = material('#222126');
  const glass = material('#284650', .35, .19);
  const rear = glow('#ff6738');
  const shadow = glow('#211616', .4);
  const sand = material('#966448');
  mesh(scene, plane, sand, 0, -.035, -43, 250, 1, 170);

  const asphalt = material('#ffffff');
  asphalt.vertexColors = true;
  const strip = geometry(new BufferGeometry());
  const lanes = [-halfRoad - .38, -halfRoad, halfRoad, halfRoad + .38];
  const points = new Float32Array(segments * 3 * 18);
  const colors = new Float32Array(points.length);
  strip.setAttribute('position', new BufferAttribute(points, 3));
  strip.setAttribute('color', new BufferAttribute(colors, 3));
  const normals = new Float32Array(points.length);
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
  strip.setAttribute('normal', new BufferAttribute(normals, 3));
  mesh(scene, strip, asphalt, 0, .005, 0, 1, 1, 1).frustumCulled = false;
  const roadColors = ['#403d3e', '#423f40', '#794439', '#c4aa8c'].map((value) => new Color(value));
  const dashPaint = material('#aa8e65');
  const lines = Array.from({ length: 28 }, () => mesh(scene, box, dashPaint, 0, .013, 0, .10, .018, 2));
  const gantry = new Group();
  for (const x of [-halfRoad - .7, halfRoad + .7]) {
    mesh(gantry, box, steel, x, 2.45, 0, .24, 4.9, .28);
    mesh(gantry, box, alloy, x, .48, 0, .68, .96, .65);
  }
  mesh(gantry, box, steel, 0, 4.62, 0, halfRoad * 2 + 1.65, .34, .4);
  for (let i = 0; i < 16; i++) {
    mesh(gantry, box, i % 2 ? alloy : steel, (i - 7.5) * .24, 4.38, .21, .24, .38, .04);
  }
  scene.add(gantry);

  const ochre = material('#a06448');
  const shale = material('#64484a');
  const rust = material('#854231', .26);
  const mesa = geometry(new CylinderGeometry(.66, 1, 1, 8));
  const ranks = Array.from({ length: 8 }, (_, i) => {
    const badge = document.createElement('canvas');
    badge.width = 128; badge.height = 64;
    const ctx = badge.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#181821'; ctx.fillRect(12, 8, 104, 48);
      ctx.strokeStyle = '#f6c176'; ctx.lineWidth = 3; ctx.strokeRect(12, 8, 104, 48);
      ctx.font = 'bold 34px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff4d6';
      ctx.fillText(`P${i + 1}`, 64, 44);
    }
    const texture = new CanvasTexture(badge);
    texture.colorSpace = SRGBColorSpace;
    return new SpriteMaterial({ map: texture, depthWrite: false });
  });
  const cliffs = Array.from({ length: 28 }, (_, index) => {
    const prop = new Group();
    const tall = index % 4 === 1;
    for (let i = 0; i < 3; i++) {
      const boulder = mesh(prop, tall ? mesa : rock, i === 1 ? shale : ochre, tall ? .15 * i : (i - 1) * 1.05,
        tall ? 1.2 + i * 1.85 : .28, 0, tall ? 3.8 - i * .55 : 1.3 + i * .2,
        tall ? 2.7 - i * .2 : .7 + i * .25, tall ? 3 - i * .4 : 1.5);
      boulder.rotation.set(tall ? 0 : i * .49, index * .64, tall ? 0 : i * .28);
    }
    if (index % 5 === 0) {
      mesh(prop, box, rust, 0, 2.1, 0, 3, 1.45, .22);
      for (const x of [-1.25, 1.25]) mesh(prop, box, steel, x, 1, 0, .15, 2, .14);
      for (let i = 0; i < 6; i++) {
        mesh(prop, box, alloy, -1.08 + i * .43, 2.1, .125, .15, 1.18, .025).rotation.z = -.48;
      }
    }
    scene.add(prop);
    return prop;
  });

  function buggy() {
    const group = new Group();
    const body = material('#bf572d', .49, .43);
    mesh(group, plane, shadow, 0, .022, 0, 2.45, 1, 3.2);
    const chassis = new Group();
    group.add(chassis);
    mesh(chassis, box, steel, 0, .46, 0, 1.62, .40, 2.64);
    mesh(chassis, sphere, body, 0, .68, -.61, .83, .25, .79).rotation.x = -.10;
    mesh(chassis, box, glass, 0, .99, -.09, 1.08, .50, .81).rotation.x = -.18;
    mesh(chassis, box, body, 0, 1.25, -.04, 1.18, .15, .95);
    mesh(chassis, sphere, alloy, 0, .91, .50, .51, .29, .45);
    mesh(chassis, box, steel, 0, .48, 1.38, 2.0, .22, .21);
    for (const side of [-1, 1]) {
      mesh(chassis, box, body, side * .77, .70, .29, .29, .42, 1.61);
      mesh(chassis, box, rear, side * .60, .65, 1.35, .30, .11, .10);
      mesh(chassis, sphere, alloy, side * .56, .64, -1.32, .16, .10, .12);
      mesh(chassis, box, alloy, side * .44, .68, 1.28, .12, .13, .52);
      mesh(chassis, box, steel, side * .55, 1.05, .50, .115, .65, .115).rotation.z = side * -.16;
    }
    const wheels: { pivot: Group; wheel: Group; front: boolean }[] = [];
    for (const x of [-1, 1]) for (const z of [-.88, .91]) {
      const pivot = new Group(), wheel = new Group();
      pivot.position.set(x, .44, z);
      mesh(wheel, tire, rubber, 0, 0, 0, .40, .44, .44);
      mesh(wheel, tire, alloy, x * .20, 0, 0, .045, .24, .24);
      mesh(wheel, tire, steel, x * .23, 0, 0, .035, .12, .12);
      for (let i = 0; i < 6; i++) {
        const spoke = i * Math.PI / 3;
        mesh(wheel, box, steel, x * .225, Math.cos(spoke) * .17, Math.sin(spoke) * .17, .044, .11, .045).rotation.x = spoke;
      }
      pivot.add(wheel);
      group.add(pivot);
      wheels.push({ pivot, wheel, front: z < 0 });
    }
    const shield = mesh(group, sphere, glow('#78dfff', .24), 0, .8, 0, 1.45, 1.17, 1.75);
    const flames = [-1, 1].map((side) => mesh(chassis, rock, glow('#ffc063'), side * .44, .68, 1.65, .12, .12, .60));
    const dust = Array.from({ length: 6 }, () => mesh(group, rock, glow('#bb8e6e', .32), 0, 0, 0, 1, 1, 1));
    const rank = new Sprite(ranks[0]);
    rank.position.set(0, 1.92, 0);
    rank.scale.set(.93, .465, 1);
    group.add(rank);
    scene.add(group);
    return { group, chassis, wheels, shield, flames, dust, body, rank };
  }
  const cars = Array.from({ length: 8 }, buggy);
  const pickupBody = material('#ba782e', .28);
  const signal = glow('#ffe4a0');
  const oil = material('#232833', .47, .24);
  function marker(type: GunrunnersHazard | 'pickup' | 'rocket') {
    const group = new Group();
    if (type === 'pickup') {
      mesh(group, box, pickupBody, 0, 0, 0, 1.14, 1, 1.14);
      for (const x of [-.34, .34]) mesh(group, box, signal, x, 0, 0, .085, 1.04, 1.16);
    } else if (type === 'slick') {
      mesh(group, sphere, oil, 0, .015, 0, 1.48, .016, 1.12);
      mesh(group, sphere, oil, -.32, .017, .74, .82, .016, .62);
    } else if (type === 'wreck') {
      mesh(group, box, rust, 0, .44, 0, 2.48, .66, 1.62).rotation.y = .34;
      mesh(group, box, steel, 0, .86, -.15, 1.36, .44, .92).rotation.z = -.32;
      for (const x of [-1.09, 1.09]) mesh(group, tire, rubber, x, .36, .49, .31, .36, .36);
    } else if (type === 'barricade') {
      mesh(group, box, rust, 0, .35, 0, 2.5, .70, .8);
      for (const x of [-.85, -.3, .25, .8]) mesh(group, box, alloy, x, .38, .42, .17, .57, .025).rotation.z = -.45;
    } else if (type === 'tires') {
      for (let i = 0; i < 5; i++) mesh(group, tire, rubber, (i % 3 - 1) * .60, .16 + Math.floor(i / 3) * .27,
        i % 2 * .31, .24, .38, .38).rotation.z = Math.PI / 2;
    } else if (type === 'gravel') {
      for (let i = 0; i < 11; i++) mesh(group, rock, i % 2 ? shale : alloy, (i % 5 - 2) * .49, .06,
        (i % 3 - 1) * .48, .25, .07, .19);
    } else {
      mesh(group, rock, alloy, 0, 0, 0, .18, .18, .68);
      mesh(group, rock, rear, 0, 0, .76, .13, .13, .48);
    }
    scene.add(group);
    return group;
  }
  const pickups: Group[] = [];
  const obstacles: Record<GunrunnersHazard, Group[]> = { wreck: [], slick: [], barricade: [], tires: [], gravel: [] };
  const rockets: Group[] = [];
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let latest: { view: GunrunnersView; players: Player[]; theme: RoomTheme } | undefined;
  let frame = 0;
  let requestedAt = 0;
  let lost = false;

  function render() {
    frame = 0;
    if (!latest || lost || document.hidden) return;
    const lowQuality = quality.tier === 'low';
    const { view, players, theme } = latest;
    const width = grid.clientWidth;
    const height = grid.clientHeight;
    if (!width || !height) return;
    const ratio = quality.pixelRatio(Math.min(1.25, 1600 / width, 900 / height));
    if (canvas.width !== Math.floor(width * ratio) || canvas.height !== Math.floor(height * ratio)) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
    }
    renderer.setScissorTest(false);
    renderer.clear();
    renderer.setScissorTest(true);
    const night = theme === 'night';
    sky.set(night ? '#36485a' : '#cc9270');
    haze.color.copy(sky);
    sand.color.set(night ? '#604c4c' : '#966448');
    sun.color.set(night ? '#afcfff' : '#ffdbab');
    sun.intensity = night ? 1.75 : 2.4;
    const bounds = grid.getBoundingClientRect();
    const slots = grid.querySelectorAll<HTMLElement>('[data-driver]');
    const time = view.raceMs / 1000;
    const reduced = motion.matches;
    const pickupEntries = view.pickups.filter((pickup) => pickup.available);
    const obstacleTypes = Object.keys(obstacles) as GunrunnersHazard[];
    const obstacleEntries = obstacleTypes.map((type) => view.hazards.filter((item) => item.type === type));
    for (const slot of slots) {
      const driver = view.racers.find((entry) => entry.id === slot.dataset.driver);
      if (!driver) continue;
      const rect = slot.getBoundingClientRect();
      const left = rect.left - bounds.left;
      const top = rect.top - bounds.top;
      if (!rect.width || !rect.height || top >= height || top + rect.height <= 0) continue;
      const origin = driver.distance;
      const center = bend(origin);
      const start = Math.floor(origin / roadStep) * roadStep - roadStep * 3;
      let offset = 0;
      for (let i = 0; i < segments; i++) {
        const a = start + i * roadStep;
        const b = a + roadStep;
        for (let j = 0; j < lanes.length - 1; j++) {
          const shade = roadColors[(j === 1 ? 0 : 2) + (Math.floor(a / 90) & 1)];
          for (let vertex = 0; vertex < 6; vertex++) {
            const at = vertex === 0 || vertex === 1 || vertex === 4 ? a : b;
            const edge = vertex === 1 || vertex >= 4 ? j + 1 : j;
            points[offset] = bend(at) - center + lanes[edge];
            points[offset + 1] = 0;
            points[offset + 2] = -(at - origin) * scale;
            colors[offset++] = shade.r;
            colors[offset++] = shade.g;
            colors[offset++] = shade.b;
          }
        }
      }
      strip.attributes.position.needsUpdate = true;
      strip.attributes.color.needsUpdate = true;
      const finish = relative(0, origin);
      gantry.visible = finish > -130 && finish < 1500;
      gantry.position.set(bend(origin + finish) - center, 0, -finish * scale);
      lines.forEach((line, i) => {
        const at = Math.floor(origin / 120) * 120 + (Math.floor(i / 2) - 1) * 120;
        line.position.set(bend(at) - center + (i % 2 ? 1.84 : -1.84), .013, -(at - origin) * scale);
        line.rotation.y = -gunrunnersTrackTurn(at) * .58;
      });
      cliffs.forEach((prop, i) => {
        const at = Math.floor(origin / 100) * 100 + (Math.floor(i / 2) - 1) * 100;
        prop.position.set(bend(at) - center + (i % 2 ? 1 : -1) * (8.5 + i % 4 * 1.8),
          0, -(at - origin) * scale);
        prop.rotation.y = i * .7;
      });
      function place(pool: Group[], entries: { lane: number; distance: number }[], type: GunrunnersHazard | 'pickup' | 'rocket') {
        while (pool.length < entries.length) pool.push(marker(type));
        pool.forEach((prop, i) => {
          const entry = entries[i];
          prop.visible = Boolean(entry);
          if (!entry) return;
          const distance = relative(entry.distance, origin);
          prop.visible = distance > -100 && distance < 1450;
          prop.position.set(bend(origin + distance) - center + entry.lane * scale,
            type === 'pickup' ? .85 + (reduced ? 0 : Math.sin(time * 4 + i) * .14) : type === 'rocket' ? .63 : 0,
            -distance * scale);
          prop.rotation.y = type === 'pickup' ? (reduced ? 0 : time * 1.4) + i : 0;
        });
      }
      place(pickups, pickupEntries, 'pickup');
      obstacleTypes.forEach((type, i) => place(obstacles[type], obstacleEntries[i], type));
      place(rockets, view.rockets, 'rocket');
      cars.forEach((car, index) => {
        const racer = view.racers[index];
        car.group.visible = !!racer?.connected && !racer.dnf;
        if (!racer || !car.group.visible) return;
        const distance = relative(racer.distance, origin);
        const offRoad = Math.abs(racer.lane) > GUNRUNNERS_ROAD_HALF_WIDTH;
        car.group.visible = distance > -95 && distance < 1450;
        car.group.position.set(bend(origin + distance) - center + racer.lane * scale, 0, -distance * scale);
        const steering = Math.max(-.55, Math.min(.55, racer.lateralSpeed / 125));
        const heading = Math.atan2(bend(racer.distance + 18) - bend(racer.distance), 18 * scale);
        car.group.rotation.y = -heading - steering * (racer.drifting ? 1.05 : .55) + (!reduced && racer.spinning ? time * 10 : 0);
        car.chassis.position.y = reduced ? 0 : Math.sin(racer.distance * .19) * (offRoad ? .068 : .018);
        car.chassis.rotation.z = reduced ? 0 : -steering * (racer.drifting ? .26 : .13);
        car.wheels.forEach(({ pivot, wheel, front }) => {
          pivot.rotation.y = front ? -steering * .72 : 0;
          wheel.rotation.x = reduced ? 0 : -racer.distance * scale / .44;
        });
        car.rank.material = ranks[racer.position - 1];
        car.body.color.set(characterLook(players.find((player) => player.id === racer.id)?.character).outfit);
        car.shield.visible = racer.shielded;
        car.flames.forEach((flame, i) => {
          flame.visible = racer.boosting;
          flame.scale.z = reduced ? .6 : .5 + Math.sin(time * 29 + i) * .22;
        });
        car.dust.forEach((puff, i) => {
          puff.visible = !reduced && !lowQuality && racer.speed > 15 && (offRoad || racer.drifting);
          const age = (time * 2.8 + i / car.dust.length) % 1;
          puff.position.set((i % 2 ? 1 : -1) * (1 + age * .43), .24 + age * .3, 1.4 + age * 2.1);
          puff.scale.setScalar(.12 + age * .40);
        });
      });
      const cameraLane = driver.lane * scale;
      camera.position.set(cameraLane * .88, 3.8, 6.35);
      camera.lookAt((bend(origin + 200) - center) * .44 + cameraLane, 1.15, -12);
      camera.aspect = rect.width / rect.height;
      camera.updateProjectionMatrix();
      // Draw every driver's camera into its own rectangle without allocating more WebGL contexts.
      renderer.setViewport(left, height - top - rect.height, rect.width, rect.height);
      renderer.setScissor(left, Math.max(0, height - top - rect.height), rect.width,
        Math.min(height, top + rect.height) - Math.max(0, top));
      renderer.render(scene, camera);
    }
    grid.dataset.sceneReady = 'true';
    if (requestedAt) quality.sample(performance.now() - requestedAt);
  }
  function schedule() {
    if (frame || lost || document.hidden) return;
    requestedAt = performance.now();
    frame = requestAnimationFrame(render);
  }
  function lose(event: Event) {
    event.preventDefault();
    lost = true;
    delete grid.dataset.sceneReady;
  }
  function restore() { lost = false; schedule(); }
  const resize = new ResizeObserver(schedule);
  resize.observe(grid);
  grid.addEventListener('scroll', schedule, { passive: true });
  document.addEventListener('visibilitychange', schedule);
  motion.addEventListener('change', schedule);
  canvas.addEventListener('webglcontextlost', lose);
  canvas.addEventListener('webglcontextrestored', restore);
  return {
    draw(view: GunrunnersView, players: Player[], theme: RoomTheme) {
      latest = { view, players, theme };
      schedule();
    },
    dispose() {
      cancelAnimationFrame(frame);
      quality.dispose();
      delete grid.dataset.sceneReady;
      resize.disconnect();
      grid.removeEventListener('scroll', schedule);
      document.removeEventListener('visibilitychange', schedule);
      motion.removeEventListener('change', schedule);
      canvas.removeEventListener('webglcontextlost', lose);
      canvas.removeEventListener('webglcontextrestored', restore);
      geometries.forEach((value) => value.dispose());
      materials.forEach((value) => value.dispose());
      ranks.forEach((material) => { material.map?.dispose(); material.dispose(); });
      renderer.dispose();
    },
  };
}
