import { useEffect, useRef } from 'react';
import {
  AmbientLight, BoxGeometry, CanvasTexture, CylinderGeometry, DirectionalLight, Group, Mesh, MeshStandardMaterial,
  OrthographicCamera, Scene, SRGBColorSpace, TorusGeometry, WebGLRenderer, type BufferGeometry,
} from 'three';
import { createQualityGovernor } from '../lib/renderQuality';

export interface DeskCue {
  reveal: boolean;
  paused: boolean;
}

function woodTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Doodle Duel could not create the desk texture.');
  const boards = ['#7a4834', '#915940', '#82513a', '#986144', '#88533c'];
  boards.forEach((base, row) => {
    const top = row * 52;
    ctx.fillStyle = base;
    ctx.fillRect(0, top, 512, 52);
    ctx.fillStyle = '#362723';
    ctx.fillRect(0, top, 512, 2);
    ctx.fillStyle = '#e5ac6d5f';
    ctx.fillRect(0, top + 2, 512, 1);
    for (let i = 0; i < 35; i++) {
      ctx.strokeStyle = i % 3 === 0 ? '#321e252e' : '#f8bf8136';
      ctx.beginPath();
      ctx.moveTo(0, top + 4 + i * 1.28);
      for (let x = 8; x <= 512; x += 8) {
        const phase = x * .014 + i * .41 + row * 2;
        ctx.lineTo(x, top + 4 + i * 1.28 + Math.sin(phase) * 2.2 + Math.sin(phase * 2.6) * .75);
      }
      ctx.stroke();
    }
  });
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function mountDesk(canvas: HTMLCanvasElement) {
  const wood = woodTexture();
  // The stamp cue is short, so judge it on a short window; the session tier carries across scenes.
  const quality = createQualityGovernor({ windowMs: 500, onChange: () => resize() });
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: quality.tier !== 'low' });
  } catch (error) {
    wood.dispose();
    throw error;
  }
  renderer.setClearColor('#694634');
  const scene = new Scene();
  const camera = new OrthographicCamera(-6, 6, 4, -4, .1, 60);
  camera.position.set(0, 15, 2.1);
  camera.lookAt(0, 0, 0);
  const key = new DirectionalLight('#ffe3b2', 3.15);
  key.position.set(-5, 6, -7);
  const bounce = new DirectionalLight('#b4c4e3', 1.15);
  bounce.position.set(7, 4, 4);
  scene.add(key, bounce, new AmbientLight('#f0d7bc', 1.08));

  const box = new BoxGeometry(), cylinder = new CylinderGeometry(1, 1, 1, 24);
  const pencil = new CylinderGeometry(1, 1, 1, 6), point = new CylinderGeometry(0, 1, 1, 6);
  const handle = new TorusGeometry(1, .18, 8, 24);
  const materials: MeshStandardMaterial[] = [];
  function surface(color: string, roughness = .77, metalness = 0) {
    const result = new MeshStandardMaterial({ color, roughness, metalness });
    materials.push(result);
    return result;
  }
  const desk = surface('#dad1c3');
  desk.map = wood;
  const paint = ['#e1a954', '#205b69', '#ab4941', '#588362'].map((color) => surface(color, .45));
  const brass = surface('#c59858', .46, .55), graphite = surface('#252d35'), wooden = surface('#dfae7d');
  const rubber = surface('#ce7866'), paper = surface('#e9dbbd'), leather = surface('#54433c');
  const cupGlaze = surface('#426973', .28), coffee = surface('#502c26', .5);
  const shadow = surface('#52372e');
  function part(parent: Scene | Group, geometry: BufferGeometry, material: MeshStandardMaterial,
    x: number, y: number, z: number, sx: number, sy: number, sz: number) {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    parent.add(mesh);
    return mesh;
  }
  part(scene, box, desk, 0, -.26, 0, 21, .5, 10);

  const tools = new Group();
  for (let i = 0; i < 4; i++) {
    const pen = new Group();
    pen.rotation.x = Math.PI / 2;
    pen.rotation.z = .97 + i * .13;
    pen.position.set((i - 1.5) * .25, .16 + i * .018, (i - 1) * .38);
    part(pen, pencil, paint[i], 0, 0, 0, .09, 2.04, .09);
    part(pen, pencil, brass, 0, -.93, 0, .093, .25, .093);
    part(pen, pencil, rubber, 0, -1.11, 0, .09, .18, .09);
    part(pen, point, wooden, 0, 1.135, 0, .09, .24, .09);
    part(pen, point, graphite, 0, 1.24, 0, .035, .12, .035);
    tools.add(pen);
  }
  part(tools, box, shadow, -.09, .005, .12, 1.34, .035, 2.16).rotation.y = -.36;
  part(tools, box, rubber, .3, .11, 1.31, .54, .23, .79).rotation.y = -.2;
  part(tools, box, paper, .3, .12, 1.31, .56, .24, .46).rotation.y = -.2;
  scene.add(tools);

  const cup = new Group();
  part(cup, cylinder, shadow, .08, .016, .06, .94, .08, .74);
  part(cup, cylinder, cupGlaze, 0, .28, 0, .62, .53, .62);
  part(cup, cylinder, coffee, 0, .55, 0, .54, .018, .54);
  const rim = part(cup, handle, cupGlaze, 0, .56, 0, .575, .575, .22);
  rim.rotation.x = Math.PI / 2;
  part(cup, handle, cupGlaze, .66, .32, .03, .31, .24, .22);
  scene.add(cup);

  const stamp = new Group();
  part(stamp, box, shadow, .1, .02, .02, .73, .035, .56);
  part(stamp, box, leather, 0, .105, 0, .77, .19, .56);
  part(stamp, cylinder, brass, 0, .28, 0, .19, .18, .19);
  part(stamp, cylinder, wooden, 0, .5, 0, .3, .27, .3);
  const slips = new Group();
  for (let i = 0; i < 3; i++) {
    part(slips, box, paper, 0, .045 + i * .03, .045 * i, 1.38, .025, 1.04).rotation.y = i * .12;
  }
  for (let i = 0; i < 4; i++) {
    part(slips, box, paint[1], -.05 - (i % 2) * .13, .121, -.18 + i * .14, .87 - (i % 2) * .25, .003, .019).rotation.y = .24;
  }
  stamp.position.set(-.42, 0, .53);
  slips.add(stamp);
  slips.rotation.y = -.15;
  scene.add(slips);

  let cue: DeskCue | undefined, width = 0, height = 0, ratio = 0;
  let elapsed = 600, last = 0, frame = 0;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  function draw() {
    if (!width || !height || renderer.getContext().isContextLost()) return;
    const progress = motion.matches ? 1 : Math.min(elapsed / 600, 1);
    stamp.position.y = progress < .55 ? Math.sin(progress / .55 * Math.PI) * .53 : 0;
    stamp.rotation.z = Math.sin(progress * Math.PI * 2) * (1 - progress) * .16;
    renderer.render(scene, camera);
    canvas.dataset.ready = 'true';
  }
  function tick(now: number) {
    if (last) {
      quality.sample(now - last);
      elapsed += Math.min(now - last, 50);
    }
    last = now;
    draw();
    if (elapsed < 600) frame = requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);
    last = 0;
    if (motion.matches) elapsed = 600;
    draw();
    if (cue && !cue.paused && !document.hidden && elapsed < 600) frame = requestAnimationFrame(tick);
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const r = quality.pixelRatio(Math.min(1.5, 1440 / w, 850 / h));
    if (w !== width || h !== height || ratio !== r) {
      width = w; height = h; ratio = r;
      renderer.setPixelRatio(r);
      renderer.setSize(w, h, false);
      const span = 4 * w / h;
      camera.left = -span;
      camera.right = span;
      camera.updateProjectionMatrix();
      tools.position.set(-span + .9, 0, .87);
      cup.position.set(span - .93, 0, -2.52);
      slips.position.set(span - .94, 0, 1.67);
      const propsFit = span >= 5.2;
      tools.visible = cup.visible = slips.visible = propsFit;
    }
    draw();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  document.addEventListener('visibilitychange', sync);
  motion.addEventListener('change', sync);
  resize();
  return {
    update(next: DeskCue) {
      if (next.reveal && !cue?.reveal) elapsed = 0;
      cue = next;
      sync();
    },
    dispose() {
      quality.dispose();
      delete canvas.dataset.ready;
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      motion.removeEventListener('change', sync);
      [box, cylinder, pencil, point, handle, wood, ...materials].forEach((resource) => resource.dispose());
      renderer.dispose();
    },
  };
}

export default function DoodleDesk({ reveal, paused }: DeskCue) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const desk = useRef<ReturnType<typeof mountDesk>>(null);
  const cue = useRef({ reveal, paused });
  useEffect(() => {
    cue.current = { reveal, paused };
    desk.current?.update(cue.current);
  }, [reveal, paused]);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const dispose = () => {
      desk.current?.dispose();
      desk.current = null;
    };
    const start = () => {
      try {
        desk.current = mountDesk(element);
        desk.current.update(cue.current);
      } catch (error) {
        dispose();
        console.warn('Doodle Duel 3D could not start; using desk artwork.', error);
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
  return <canvas className="dd-desk-canvas" ref={canvas} aria-hidden="true" />;
}
