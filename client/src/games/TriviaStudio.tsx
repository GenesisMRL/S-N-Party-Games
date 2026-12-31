import { useEffect, useRef } from 'react';
import type { RoomTheme, TriviaAct, TriviaStage } from '@sn-party-games/shared';
import {
  AmbientLight, BoxGeometry, Color, CylinderGeometry, DirectionalLight, Group, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, OctahedronGeometry, OrthographicCamera,
  Scene, TorusGeometry, WebGLRenderer,
} from 'three';
import { createQualityGovernor } from '../lib/renderQuality';

export interface StudioCue {
  act: TriviaAct;
  stage: TriviaStage;
  theme: RoomTheme;
  paused: boolean;
}

const accents = ['#7df0dd', '#ffc87c', '#9eb6ff'] as const;
const cueLength = 950;

function mountStudio(canvas: HTMLCanvasElement) {
  // Cues are short, so judge them on a shorter window; the session tier carries across scenes.
  const quality = createQualityGovernor({ windowMs: 800, onChange: () => resize() });
  const renderer = new WebGLRenderer({ canvas, antialias: quality.tier !== 'low', alpha: true });
  const scene = new Scene();
  const camera = new OrthographicCamera(-12, 12, 2.8, -2.8, .1, 80);
  const key = new DirectionalLight('#ffe3b7', 3.2);
  key.position.set(-4, 7, 7);
  const rim = new DirectionalLight('#75c8ff', 2);
  rim.position.set(6, 3, -6);
  const fill = new AmbientLight('#d3e2ff', 1.15);
  scene.add(key, rim, fill);

  const box = new BoxGeometry();
  const drum = new CylinderGeometry(1, 1, 1, 40);
  const hoop = new TorusGeometry(1, .018, 6, 64);
  const crystal = new OctahedronGeometry();
  const shell = new MeshStandardMaterial({ color: '#253a55', roughness: .48, metalness: .5 });
  const brass = new MeshStandardMaterial({ color: '#e2a353', roughness: .31, metalness: .62 });
  const enamel = new MeshStandardMaterial({ color: '#399d99', roughness: .43, metalness: .25 });
  const dark = new MeshStandardMaterial({ color: '#0d192a', roughness: .66 });
  const lamp = new MeshBasicMaterial({ color: accents[0] });
  const pattern = new MeshBasicMaterial({ color: '#b0bfe4' });
  type StudioMaterial = typeof shell | typeof lamp;
  function model(parent: Group | Scene, shape: typeof box | typeof drum | typeof hoop | typeof crystal,
    material: StudioMaterial, x: number, y: number, z: number, w: number, h: number, d: number) {
    const part = new Mesh(shape, material);
    part.position.set(x, y, z);
    part.scale.set(w, h, d);
    parent.add(part);
    return part;
  }

  const set = new Group();
  scene.add(set);
  model(set, box, dark, 0, -.16, -1.5, 58, .25, 16);
  model(set, drum, shell, 0, .13, 0, 3.22, .32, 2.24);
  model(set, drum, lamp, 0, .29, 0, 2.99, .05, 2.02);
  model(set, drum, dark, 0, .35, 0, 2.92, .09, 1.97);
  model(set, drum, brass, 0, .45, 0, 1.37, .16, 1.37);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 13; i++) {
      const x = side * (3.4 + i * .89);
      model(set, box, i % 3 === 0 ? brass : shell, x, 2.1, -3.2 - i * .12, .09, 4.35, .29);
      if (i % 2 === 0) model(set, box, lamp, x, 2.46, -3.03 - i * .12, .035, 2.9 - (i % 3) * .32, .03);
      if (i % 3 === 0) {
        model(set, box, shell, x, 4.15, -.5, .61, .32, .46);
        model(set, box, pattern, x, 4.01, -.37, .47, .085, .32);
      }
    }
  }
  for (const scale of [2.4, 2.8, 3.15]) {
    model(set, hoop, scale === 2.8 ? lamp : brass, 0, 2.05, -2.65, scale, scale, 1);
  }

  const deck = new Group();
  for (let i = 0; i < 3; i++) {
    const card = new Group();
    card.position.set((i - 1) * .65, 1.63 - Math.abs(i - 1) * .14, i === 1 ? .35 : 0);
    card.rotation.z = (1 - i) * .31;
    model(card, box, brass, 0, 0, 0, .87, 1.4, .11);
    model(card, box, enamel, 0, 0, .06, .74, 1.26, .04);
    model(card, crystal, lamp, 0, .12, .12, .27, .39, .061);
    model(card, box, pattern, 0, -.36, .088, .35, .039, .015);
    deck.add(card);
  }

  const wager = new Group();
  for (let pile = 0; pile < 3; pile++) {
    for (let i = 0; i < 3 + pile * 3; i++) {
      const x = (pile - 1) * .69 + Math.sin(i * 3) * .043;
      const y = .64 + i * .145;
      const z = pile === 1 ? -.17 : .26;
      model(wager, drum, brass, x, y, z, .48, .13, .48);
      model(wager, drum, enamel, x, y + .048, z, .38, .048, .38);
    }
  }
  const coin = model(wager, drum, brass, -.42, 1.92, .5, .49, .13, .49);
  coin.rotation.x = 1.18;

  const towers = new Group();
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * .74;
    const z = i === 1 ? -.28 : .13;
    const floors = i === 1 ? 7 : i === 2 ? 5 : 4;
    for (let level = 0; level < floors; level++) {
      const y = .64 + level * .26;
      model(towers, box, shell, x, y, z, .6, .24, .61);
      model(towers, box, level % 3 === 0 ? brass : lamp, x, y + .04, z + .313, .45, .057, .028);
    }
    model(towers, crystal, brass, x, .66 + floors * .26, z, .29, .3, .29);
  }
  const props = [deck, wager, towers] as const;
  set.add(...props);

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const tint = new Color();
  const highlight = new Color('#fff1bb');
  let cue: StudioCue | undefined;
  let width = 0, height = 0, ratio = 0;
  let elapsed = cueLength, previous = 0, frame = 0;
  function draw() {
    if (!cue || !width || !height || renderer.getContext().isContextLost()) return;
    const pose = motion.matches ? 1 : Math.min(elapsed / cueLength, 1);
    const settle = (1 - pose) ** 3;
    const reveal = cue.stage === 'reveal' || cue.stage === 'finished';
    const pulse = reveal ? Math.sin(pose * Math.PI) * .65 : 0;
    const night = cue.theme === 'night';
    fill.intensity = night ? .72 : 1.22;
    key.intensity = (night ? 2.6 : 3.2) + pulse;
    lamp.color.copy(tint.set(accents[cue.act - 1])).lerp(highlight, pulse);
    const active = cue.act - 1;
    props.forEach((prop, i) => { prop.visible = i === active; });
    const prop = props[active];
    prop.position.y = reveal ? pulse * .14 : -settle * .32;
    prop.rotation.y = -.22 + settle * .73;
    coin.rotation.z = .38 + settle * 1.1;
    camera.position.set(.9 + settle * .54, 4.6, 12);
    camera.lookAt(0, 1.58, -1.05);
    renderer.render(scene, camera);
    canvas.dataset.ready = 'true';
  }
  function sync() {
    cancelAnimationFrame(frame);
    previous = 0;
    draw();
    if (cue && !cue.paused && !motion.matches && !document.hidden && elapsed < cueLength) {
      frame = requestAnimationFrame(tick);
    }
  }
  function tick(now: number) {
    if (previous) {
      quality.sample(now - previous);
      elapsed += Math.min(now - previous, 50);
    }
    previous = now;
    draw();
    if (elapsed < cueLength) frame = requestAnimationFrame(tick);
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const r = quality.pixelRatio(Math.min(1.5, 1600 / w, 420 / h));
    if (w !== width || h !== height || r !== ratio) {
      width = w; height = h; ratio = r;
      renderer.setPixelRatio(r);
      renderer.setSize(w, h, false);
      camera.right = 2.8 * w / h;
      camera.left = -camera.right;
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
    update(next: StudioCue) {
      if (!cue || cue.act !== next.act || (cue.stage !== next.stage && (next.stage === 'reveal' || next.stage === 'finished'))) {
        elapsed = motion.matches ? cueLength : 0;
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
      [box, drum, hoop, crystal, shell, brass, enamel, dark, lamp, pattern].forEach((resource) => resource.dispose());
      renderer.dispose();
    },
  };
}

export default function TriviaStudio({ act, stage, theme, paused }: StudioCue) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const studio = useRef<ReturnType<typeof mountStudio>>(null);
  const cue = useRef<StudioCue>({ act, stage, theme, paused });
  useEffect(() => {
    cue.current = { act, stage, theme, paused };
    studio.current?.update(cue.current);
  }, [act, stage, theme, paused]);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const dispose = () => {
      studio.current?.dispose();
      studio.current = null;
    };
    const start = () => {
      try {
        studio.current = mountStudio(element);
        studio.current.update(cue.current);
      } catch (error) {
        dispose();
        console.warn('Trivia Royale 3D could not start; using studio artwork.', error);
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
  return <canvas className="trivia-studio-canvas" ref={canvas} aria-hidden="true" />;
}
