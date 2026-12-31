import * as T from 'three';
import type { ReactionRaceView, ReactionScenario } from '@sn-party-games/shared';
import { makeCircuit } from './reaction-race-circuit';
import { createQualityGovernor } from '../lib/renderQuality';

export type RaceShot = Pick<ReactionRaceView, 'round' | 'scenario' | 'stage'> & { paused: boolean };
export interface RaceFilm {
  setShot: (shot: RaceShot) => void;
  setVisible: (visible: boolean) => void;
  dispose: () => void;
}

const SHOTS: Record<ReactionScenario, {
  camera: [number, number, number];
  aim: [number, number, number];
  horizon: number;
  sky: number;
  fog: number;
}> = {
  start: { camera: [3.7, 2.35, 7.7], aim: [-.25, .48, -3.1], horizon: 0xe9a17c, sky: 0x253349, fog: 0x918182 },
  brake: { camera: [-5.64, 1.91, 6.9], aim: [.85, .58, -4.05], horizon: 0xe5ae79, sky: 0x4c3a40, fog: 0x9a8b7c },
  shift: { camera: [3.95, 1.35, 5.95], aim: [-.45, .72, -2.55], horizon: 0xba9ca1, sky: 0x243761, fog: 0x6a728c },
  dodge: { camera: [3.9, 3.85, 7.3], aim: [.1, .35, -4.5], horizon: 0xb6b8ad, sky: 0x1d4459, fog: 0x7d969a },
};

const smooth = (value: number) => T.MathUtils.smoothstep(value, 0, 1);
const MAX_PIXELS = 500_000;
const FRAME_INTERVAL = 1000 / 30;

export function mountRaceFilm(host: HTMLDivElement, initial: RaceShot, isVisible: boolean): RaceFilm | null {
  // Frames are capped at 30fps, so judge them against that budget.
  const quality = createQualityGovernor({ downMs: 42, upMs: 35, onChange: () => applyDensity() });
  const canvas = document.createElement('canvas');
  const context = (() => {
    try { return canvas.getContext('webgl2', { alpha: false, antialias: quality.tier !== 'low', powerPreference: 'low-power' }); }
    catch { return null; }
  })();
  if (!context) return null;

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const camera = new T.PerspectiveCamera(36, 1, .15, 205);
  let renderer: T.WebGLRenderer | undefined;
  let circuit: ReturnType<typeof makeCircuit> | undefined;
  let resize: ResizeObserver | undefined;
  let shot = initial;
  let visible = isVisible;
  let disposed = false;
  let frame = 0;
  let lastFrame: number | undefined;
  let elapsed = 0;
  let dashOffset = 0;
  let haveSeenSignal = initial.stage === 'signal';
  let width = 0;
  let height = 0;
  let density = 1;

  function stopFrames() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    lastFrame = undefined;
    quality.reset();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    quality.dispose();
    stopFrames();
    resize?.disconnect();
    motion.removeEventListener('change', refresh);
    document.removeEventListener('visibilitychange', refresh);
    window.removeEventListener('resize', refresh);
    canvas.removeEventListener('webglcontextlost', dispose);
    delete host.dataset.ready;
    canvas.remove();
    if (circuit) {
      const geometries = new Set<T.BufferGeometry>();
      const materials = new Set<T.Material>();
      circuit.scene.traverse((object) => {
        if (object instanceof T.InstancedMesh) object.dispose();
        if (!(object instanceof T.Mesh)) return;
        geometries.add(object.geometry);
        for (const mat of Array.isArray(object.material) ? object.material : [object.material]) materials.add(mat);
      });
      for (const geometry of geometries) geometry.dispose();
      for (const mat of materials) {
        if (mat instanceof T.MeshStandardMaterial) mat.map?.dispose();
        mat.dispose();
      }
    }
    renderer?.dispose();
    if (!context!.isContextLost()) context!.getExtension('WEBGL_lose_context')?.loseContext();
  }

  function draw() {
    if (!renderer || !circuit || !width || !height || disposed) return;
    const { scenario, stage } = shot;
    const active = stage === 'signal';
    const settled = stage === 'result' || stage === 'finished';
    const outcomePose = active || (settled && haveSeenSignal);
    const time = motion.matches ? 0 : elapsed;
    const beat = outcomePose ? (motion.matches ? 1 : smooth(time / .56)) : 0;
    const profile = SHOTS[scenario];
    const { racer, obstacle } = circuit;
    circuit.sky.horizon.value.setHex(profile.horizon);
    circuit.sky.zenith.value.setHex(profile.sky);
    circuit.fog.color.setHex(profile.fog);
    circuit.gantry.visible = scenario === 'start' && !settled;
    circuit.lamps.color.setHex(active ? 0x382820 : 0xff3627);
    circuit.lamps.emissiveIntensity = active ? 0 : 2.7;
    circuit.brakeBoards.visible = scenario === 'brake';
    circuit.amber.emissiveIntensity = active ? 1.12 : .15;
    obstacle.car.visible = obstacle.shadow.visible = circuit.debris.visible = scenario === 'dodge' && outcomePose;
    obstacle.tail.emissiveIntensity = 3.2;
    racer.tail.emissiveIntensity = scenario === 'brake' && active ? 2.8 : .65;
    racer.shift.emissiveIntensity = scenario === 'shift' && active ? 3.8 : 0;

    let x = -.58;
    let z = 0;
    let pitch = 0;
    let yaw = 0;
    let roll = 0;
    let roadSlip = time * 8;
    let cameraAdvance = 0;
    switch (scenario) {
      case 'start':
        z = -15 * beat * beat;
        pitch = .046 * beat;
        roadSlip = 0;
        cameraAdvance = z * .68;
        camera.layers.enable(1);
        break;
      case 'brake':
        z = -2.25 * beat;
        pitch = outcomePose ? -.105 + .07 * beat : 0;
        roadSlip = outcomePose ? (motion.matches ? 0 : 1.6 * (1 - Math.exp(-5 * time))) : time * 9;
        cameraAdvance = z * .48;
        camera.layers.disable(1);
        break;
      case 'shift':
        z = -7.5 * beat;
        pitch = outcomePose ? .06 * Math.sin(beat * Math.PI) : 0;
        roadSlip = time * (outcomePose ? 14 : 9);
        cameraAdvance = z * .87;
        camera.layers.disable(1);
        break;
      case 'dodge':
        x += 3.45 * smooth(motion.matches && outcomePose ? 1 : outcomePose ? time / .34 : 0);
        z = -11.9 * beat;
        yaw = -.38 * Math.sin(beat * Math.PI);
        roll = -.085 * Math.sin(beat * Math.PI);
        cameraAdvance = z * .68;
        camera.layers.disable(1);
        break;
    }

    circuit.dashes.position.z = motion.matches ? 0 : (dashOffset + roadSlip) % 6;
    racer.car.position.set(x, 0, z);
    racer.car.rotation.set(pitch, yaw, roll);
    racer.shadow.position.set(x, .019, z);
    racer.shadow.rotation.z = yaw;
    for (const wheel of racer.wheels) wheel.rotation.x = (roadSlip - z) / .405;
    const [cx, cy, cz] = profile.camera;
    const [ax, ay, az] = profile.aim;
    const breathing = Math.sin(time * 1.65) * .075;
    camera.position.set(cx + breathing + (x + .58) * .55, cy, cz + cameraAdvance);
    camera.lookAt(ax + (x + .58) * .80, ay, az + cameraAdvance);
    renderer.render(circuit.scene, camera);
    if (!host.dataset.ready) host.dataset.ready = 'true';
  }

  function canDraw() {
    return !disposed && visible && !document.hidden;
  }

  function animate() {
    return canDraw() && !motion.matches && !shot.paused && width > 0 && height > 0
      && ((shot.stage === 'signal' && (shot.scenario !== 'start' || elapsed < .6))
        || (shot.stage === 'waiting' && shot.scenario !== 'start'));
  }

  function tick(now: number) {
    frame = 0;
    if (!animate()) { stopFrames(); return; }
    try {
      if (lastFrame === undefined || now - lastFrame >= FRAME_INTERVAL - 1) {
        if (lastFrame !== undefined) quality.sample(now - lastFrame);
        elapsed += lastFrame === undefined ? 0 : Math.min(.075, (now - lastFrame) / 1000);
        lastFrame = now;
        draw();
      }
      if (animate()) frame = requestAnimationFrame(tick);
    } catch { dispose(); }
  }

  function targetDensity(w: number, h: number) {
    return quality.pixelRatio(Math.min(1.5, Math.sqrt(MAX_PIXELS / (w * h))));
  }

  // Quality changes mid-animation only resize the drawing buffer; the running loop keeps going.
  function applyDensity() {
    if (!renderer || !width || !height || disposed) return;
    density = targetDensity(width, height);
    renderer.setPixelRatio(density);
    renderer.setSize(width, height, false);
  }

  function refresh() {
    if (!canDraw()) { stopFrames(); return; }
    try {
      const w = host.clientWidth;
      const h = host.clientHeight;
      const scale = targetDensity(w, h);
      if (w !== width || h !== height || scale !== density) {
        width = w;
        height = h;
        density = scale;
        if (w && h) {
          renderer?.setPixelRatio(scale);
          renderer?.setSize(w, h, false);
          camera.aspect = w / h;
          camera.fov = T.MathUtils.clamp(31 + (camera.aspect - 3.1) * 2.4, 29, 38);
          camera.updateProjectionMatrix();
        }
      }
      draw();
      if (!animate()) stopFrames();
      else if (!frame) frame = requestAnimationFrame(tick);
    } catch { dispose(); }
  }

  try {
    renderer = new T.WebGLRenderer({ canvas, context });
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    circuit = makeCircuit();
    host.append(canvas);
    canvas.addEventListener('webglcontextlost', dispose);
    motion.addEventListener('change', refresh);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('resize', refresh);
    if ('ResizeObserver' in window) {
      resize = new ResizeObserver(refresh);
      resize.observe(host);
    }
    refresh();
  } catch {
    dispose();
    return null;
  }
  return {
    setShot(next) {
      const newRound = next.round !== shot.round || next.scenario !== shot.scenario;
      const newStage = next.stage !== shot.stage;
      if (!newRound && !newStage && next.paused === shot.paused) return;
      if (newRound || (newStage && (next.stage === 'waiting' || next.stage === 'signal'))) {
        dashOffset = !newRound && shot.stage === 'waiting' && next.stage === 'signal'
          ? elapsed * (shot.scenario === 'brake' || shot.scenario === 'shift' ? 9 : 8) % 6
          : 0;
        elapsed = 0;
        stopFrames();
        haveSeenSignal = next.stage === 'signal';
      }
      shot = next;
      refresh();
    },
    setVisible(next) {
      if (visible === next) return;
      visible = next;
      refresh();
    },
    dispose,
  };
}
