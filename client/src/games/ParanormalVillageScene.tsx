import { useEffect, useRef } from 'react';
import {
  AmbientLight, BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, Float32BufferAttribute,
  FogExp2, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PerspectiveCamera, Scene,
  SphereGeometry, WebGLRenderer, type Material, type Matrix4,
} from 'three';
import type { VillageLight } from './paranormal-cues';
import { createQualityGovernor } from '../lib/renderQuality';

export interface VillageSceneCue {
  light: VillageLight;
  loss: string | null;
  paused: boolean;
}

const lighting = {
  dusk: { sky: '#615776', key: '#ffc297', ground: '#604b4d', sun: '#ffc298', fill: 1.15, intensity: 1.85, lanterns: 1.05 },
  night: { sky: '#273952', key: '#92b6ff', ground: '#303b4e', sun: '#c4e0ff', fill: .74, intensity: 1.2, lanterns: 2.8 },
  morning: { sky: '#a29c99', key: '#ffd0a1', ground: '#6f6159', sun: '#ffdfa8', fill: 1.42, intensity: 2.15, lanterns: .32 },
};
const duration = 1350;

function mountVillage(canvas: HTMLCanvasElement) {
  // Cues are short, so judge them on a shorter window; the session tier carries across scenes.
  const quality = createQualityGovernor({ windowMs: 800, onChange: () => resize() });
  const renderer = new WebGLRenderer({ canvas, antialias: quality.tier !== 'low' });
  const scene = new Scene();
  const sky = new Color();
  const fog = new FogExp2(sky, .043);
  scene.background = sky;
  scene.fog = fog;
  const camera = new PerspectiveCamera(35, 1, .1, 120);
  const fill = new AmbientLight('#d5ddf7');
  const key = new DirectionalLight();
  const rim = new DirectionalLight('#91b1df', 1.2);
  rim.position.set(6, 6, -7);
  scene.add(fill, key, rim);

  const box = new BoxGeometry();
  const cone = new ConeGeometry(1, 1, 7);
  const disc = new CylinderGeometry(1, 1, 1, 14);
  const globe = new SphereGeometry(1, 20, 12);
  const gableVertices = [[-.5, 0, .5], [.5, 0, .5], [0, 1, .5], [-.5, 0, -.5], [.5, 0, -.5], [0, 1, -.5]];
  const gableFaces = [0, 1, 2, 4, 3, 5, 3, 4, 1, 3, 1, 0, 3, 0, 2, 3, 2, 5, 1, 4, 5, 1, 5, 2];
  const gable = new BufferGeometry();
  gable.setAttribute('position', new Float32BufferAttribute(gableFaces.flatMap((i) => gableVertices[i]), 3));
  gable.computeVertexNormals();
  const surface = (color: string) => new MeshStandardMaterial({ color, roughness: .87 });
  const stone = surface('#5c6066'), mortar = surface('#8e837b'), beam = surface('#4c3638');
  const walls = [surface('#b7a294'), surface('#92746a'), surface('#a58872')];
  const slate = surface('#394457'), terracotta = surface('#593f4a'), trim = surface('#785448');
  const hedge = surface('#253b3e'), pine = surface('#31484a'), path = surface('#7a6a67'), ground = surface('#604b4d');
  const grass = surface('#45544c'), hill = surface('#252f44');
  const lantern = new MeshStandardMaterial({ color: '#ffc17a', emissive: '#ff9b4e', roughness: .6 });
  const sunMaterial = new MeshBasicMaterial({ fog: false });
  const sun = new Mesh(globe, sunMaterial);
  sun.scale.setScalar(1.1);
  scene.add(sun);
  const dummy = new Object3D();
  const groups = new Map<BufferGeometry, Map<Material, Matrix4[]>>();
  function part(geometry: BufferGeometry, material: Material,
    x: number, y: number, z: number, w: number, h: number, d: number, roll = 0, yaw = 0) {
    let materials = groups.get(geometry);
    if (!materials) groups.set(geometry, materials = new Map());
    let matrices = materials.get(material);
    if (!matrices) materials.set(material, matrices = []);
    dummy.position.set(x, y, z);
    dummy.scale.set(w, h, d);
    dummy.rotation.set(0, yaw, roll, 'YXZ');
    dummy.updateMatrix();
    matrices.push(dummy.matrix.clone());
  }

  function cottage(x: number, z: number, w: number, h: number, d: number, index: number) {
    const roof = index % 3 === 1 ? terracotta : slate;
    const wall = walls[index % walls.length];
    const ridge = w * .57;
    const facade = z + d / 2;
    const angle = Math.atan2(ridge, w / 2);
    const slope = Math.hypot(w / 2, ridge);
    part(box, stone, x, .19, z, w + .13, .38, d + .17);
    part(box, wall, x, h / 2 + .22, z, w, h, d);
    part(gable, wall, x, h + .22, z, w, ridge, d);
    for (const side of [-1, 1]) {
      part(box, roof, x + side * w / 4, h + .29 + ridge / 2, z, slope + .31, .12, d + .46, -side * angle);
      for (let row = 1; row < 5; row++) {
        const f = row / 5;
        part(box, trim, x + side * (f * w / 2), h + .36 + ridge * (1 - f), z, .045, .052, d + .49, -side * angle);
      }
      part(box, beam, x + side * (w * .46), h / 2 + .22, facade + .03, .14, h, .09);
      part(box, beam, x + side * w * .31, h + .02, facade + .051, .10, h * .53, .065, side * .56);
      const pane = x + side * w * .26;
      part(box, beam, pane, h * .64, facade + .065, .57, .68, .11);
      part(box, lantern, pane, h * .64, facade + .13, .4, .49, .03);
      part(box, beam, pane, h * .64, facade + .155, .042, .51, .045);
      part(box, beam, pane, h * .64, facade + .155, .42, .045, .045);
      part(box, trim, pane, h * .64 - .34, facade + .135, .62, .08, .27);
    }
    part(box, beam, x, h + .24, facade + .05, w + .08, .16, .15);
    part(box, beam, x, h * .83 + ridge * .36, facade + .038, .13, h * .44 + ridge * .72, .07);
    part(box, beam, x, .66, facade + .068, .62, 1.25, .12);
    part(box, trim, x, .64, facade + .135, .45, 1.14, .045);
    part(box, stone, x + w * .31, h + ridge * .7, z - d * .19, .45, 1.1, .46);
    part(box, mortar, x + w * .31, h + ridge * .7 + .57, z - d * .19, .58, .12, .58);
  }

  part(box, ground, 0, -.31, -8, 100, .6, 87);
  for (let i = 0; i < 10; i++) {
    const side = i % 2 ? -1 : 1;
    const row = Math.floor(i / 2);
    cottage(side * (4.9 + row * 2.45), 1.8 - row * 3.1, 3.35 + (i % 3) * .48, 2.05 + (i % 4) * .3, 2.9 + (i % 3) * .28, i);
  }
  cottage(0, -13.1, 4.65, 3.6, 4, 2);
  part(box, stone, .1, 5, -14.1, 1.3, 2.6, 1.3);
  part(cone, slate, .1, 6.93, -14.1, 1.22, 1.85, 1.22, 0, Math.PI / 4);
  part(box, lantern, .1, 5.63, -13.43, .32, .62, .055);

  for (let i = 0; i < 40; i++) {
    const z = 9 - i * .58;
    const x = Math.sin(i * .123) * .78;
    for (let j = -2; j <= 2; j++) {
      part(disc, (i + j) % 4 === 0 ? mortar : path, x + j * (.44 + .12 * Math.cos(i * .2)), -.015, z + Math.sin(j * i) * .14,
        .18 + Math.abs(Math.sin(i + j)) * .13, .12, .21 + (i % 3) * .045, 0, i * .8);
    }
  }
  part(disc, stone, -.82, .35, -1.8, .91, .7, .91);
  part(disc, mortar, -.82, .7, -1.8, 1.02, .14, 1.02);
  part(disc, hedge, -.82, .78, -1.8, .76, .025, .76);
  for (const [x, z] of [[-2.95, 4.6], [3.15, 2.3], [-3, -6.5], [2.4, -10]]) {
    part(box, trim, x, 1.17, z, .14, 2.35, .14);
    part(box, beam, x, 2.33, z, .42, .075, .42);
    part(box, lantern, x, 2.12, z, .27, .39, .27);
    part(box, beam, x, 1.91, z, .38, .08, .38);
  }
  for (let i = 0; i < 58; i++) {
    const side = i % 2 ? -1 : 1;
    const x = side * (7.5 + (i * 13 % 115) / 5);
    const z = -4 - (i * 31 % 226) / 7;
    const h = 2.6 + (i % 9) * .39;
    part(box, beam, x, h * .25, z, .19, h * .52, .22);
    for (let crown = 0; crown < 3; crown++) {
      const scale = 1 - crown * .18;
      part(cone, i % 3 === 0 ? pine : hedge, x, h * (.52 + crown * .2), z, h * .28 * scale, h * .60 * scale, h * .25 * scale, .06, i);
    }
    part(disc, grass, x * .67, .005, z + 6, .9, .06, .55);
  }
  for (let i = 0; i < 9; i++) {
    part(cone, hill, (i - 4) * 7.3, 1.2, -42 - (i % 3) * 4, 8.7, 10.5 + i % 4 * 3, 10, .16, i);
  }
  const batches: InstancedMesh<BufferGeometry, Material>[] = [];
  for (const [geometry, materials] of groups) {
    for (const [material, matrices] of materials) {
      const mesh = new InstancedMesh(geometry, material, matrices.length);
      matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
      mesh.instanceMatrix.needsUpdate = true;
      scene.add(mesh);
      batches.push(mesh);
    }
  }

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const tint = new Color();
  let cue: VillageSceneCue | undefined, previousLight: VillageLight = 'dusk';
  let frame = 0, previousTime = 0, elapsed = duration, width = 0, height = 0, ratio = 0;
  let lossCue = false;
  function draw() {
    if (!cue || !width || !height || renderer.getContext().isContextLost()) return;
    const phase = motion.matches ? 1 : Math.min(elapsed / duration, 1);
    const ease = 1 - (1 - phase) ** 3;
    const before = lighting[previousLight], after = lighting[cue.light];
    const mix = (a: number, b: number) => a + (b - a) * ease;
    const dip = lossCue ? Math.sin(phase * Math.PI) : 0;
    const isNight = cue.light === 'night';
    const night = mix(previousLight === 'night' ? 1 : 0, isNight ? 1 : 0);
    sky.set(before.sky).lerp(tint.set(after.sky), ease);
    fog.color.copy(sky);
    fog.density = .035 + night * .013 + dip * .007;
    ground.color.set(before.ground).lerp(tint.set(after.ground), ease);
    fill.intensity = mix(before.fill, after.fill) - dip * .19;
    key.color.set(before.key).lerp(tint.set(after.key), ease);
    key.intensity = mix(before.intensity, after.intensity);
    key.position.set(-7 + night * 12, 4 + night * 3, -1);
    sunMaterial.color.set(before.sun).lerp(tint.set(after.sun), ease);
    sun.position.set(-10 + 19 * night, 7 + 4 * night, -34);
    lantern.emissiveIntensity = mix(before.lanterns, after.lanterns) * (1 - dip * .44);
    camera.position.set(1.75 + phase * .54, 4.3 + dip * .1, 14 + (1 - ease) * 1.25);
    camera.lookAt(0, 3, -8);
    renderer.render(scene, camera);
    canvas.dataset.ready = 'true';
  }
  function tick(now: number) {
    if (previousTime) {
      quality.sample(now - previousTime);
      elapsed += Math.min(now - previousTime, 50);
    }
    previousTime = now;
    draw();
    if (elapsed < duration) frame = requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);
    previousTime = 0;
    if (motion.matches) elapsed = duration;
    draw();
    if (cue && !cue.paused && !document.hidden && elapsed < duration) frame = requestAnimationFrame(tick);
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const r = quality.pixelRatio(Math.min(1.5, 1600 / w, 520 / h));
    if (w !== width || h !== height || r !== ratio) {
      width = w; height = h; ratio = r;
      renderer.setPixelRatio(r);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = Math.max(19, Math.min(42, 105 / camera.aspect));
      camera.updateProjectionMatrix();
    }
    draw();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  motion.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  resize();
  return {
    update(next: VillageSceneCue) {
      const lightChanged = !!cue && cue.light !== next.light;
      const newLoss = next.loss !== null && next.loss !== cue?.loss;
      if (!cue || lightChanged || newLoss) {
        previousLight = cue?.light ?? next.light;
        elapsed = cue ? 0 : duration;
        lossCue = newLoss;
      }
      cue = next;
      sync();
    },
    dispose() {
      quality.dispose();
      delete canvas.dataset.ready;
      cancelAnimationFrame(frame);
      observer.disconnect();
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      batches.forEach((batch) => batch.dispose());
      groups.forEach((_, geometry) => geometry.dispose());
      new Set(batches.map((batch) => batch.material)).forEach((material) => material.dispose());
      globe.dispose();
      sunMaterial.dispose();
      renderer.dispose();
    },
  };
}

export default function ParanormalVillageScene({ light, loss, paused }: VillageSceneCue) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof mountVillage>>(null);
  const cue = useRef({ light, loss, paused });
  useEffect(() => {
    cue.current = { light, loss, paused };
    scene.current?.update(cue.current);
  }, [light, loss, paused]);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const dispose = () => {
      scene.current?.dispose();
      scene.current = null;
    };
    const start = () => {
      try {
        scene.current = mountVillage(element);
        scene.current.update(cue.current);
      } catch (error) {
        dispose();
        console.warn('Paranormal Village 3D could not start; using village artwork.', error);
      }
    };
    const lost = (event: Event) => {
      event.preventDefault();
      dispose();
    };
    element.addEventListener('webglcontextlost', lost);
    element.addEventListener('webglcontextrestored', start);
    start();
    return () => {
      element.removeEventListener('webglcontextlost', lost);
      element.removeEventListener('webglcontextrestored', start);
      dispose();
    };
  }, []);
  return <canvas className="pv-village-canvas" ref={canvas} aria-hidden="true" />;
}
