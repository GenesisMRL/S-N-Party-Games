import { useEffect, useRef } from 'react';
import {
  AmbientLight, BoxGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight,
  FogExp2, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Scene,
  SphereGeometry, WebGLRenderer,
} from 'three';

function island(radius: number, height: number, x: number, z: number) {
  const ground = new PlaneGeometry(radius * 2, radius * 2, 64, 64);
  ground.rotateX(-Math.PI / 2);
  const points = ground.attributes.position;
  const colors: number[] = [];
  const sand = new Color('#cead75');
  const canopy = new Color('#305c42');
  const rock = new Color('#646866');
  for (let i = 0; i < points.count; i++) {
    const u = points.getX(i) / radius;
    const v = points.getZ(i) / radius;
    const angle = Math.atan2(v, u);
    const coast = .78 + .09 * Math.cos(angle * 3) + .05 * Math.sin(angle * 7);
    const inland = Math.max(0, 1 - Math.hypot(u, v) / coast);
    const ridge = .8 + .28 * Math.cos(9 * u + 2 * v) * Math.sin(7 * v - u)
      + .08 * Math.cos(24 * u - 31 * v);
    points.setY(i, height * Math.pow(inland, 1.55) * ridge - .32);
    const color = sand.clone().lerp(canopy, Math.min(1, Math.max(0, (inland - .12) * 6)))
      .lerp(rock, Math.max(0, (inland - .49) * 1.8));
    colors.push(color.r, color.g, color.b);
  }
  const colorAttribute = points.clone();
  colorAttribute.array.set(colors);
  ground.setAttribute('color', colorAttribute);
  ground.computeVertexNormals();
  const mesh = new Mesh(ground, new MeshStandardMaterial({ vertexColors: true, roughness: .95 }));
  mesh.position.set(x, 0, z);
  return mesh;
}

function beachPalms() {
  const grove = new Group();
  const bark = new MeshStandardMaterial({ color: '#725743' });
  const leaves = new MeshStandardMaterial({ color: '#294e38' });
  const trunk = new CylinderGeometry(.045, .12, 1.7, 7);
  const frond = new SphereGeometry(1, 8, 4);
  for (let i = 0; i < 13; i++) {
    const palm = new Group();
    const stem = new Mesh(trunk, bark);
    stem.position.y = .8;
    stem.rotation.z = .13;
    palm.add(stem);
    for (let j = 0; j < 6; j++) {
      const leaf = new Mesh(frond, leaves);
      const angle = j * Math.PI / 3 + i;
      leaf.position.set(-.12 + Math.cos(angle) * .43, 1.65 + (j % 2) * .11, Math.sin(angle) * .43);
      leaf.rotation.y = -angle;
      leaf.rotation.z = -.26;
      leaf.scale.set(.65, .06, .16);
      palm.add(leaf);
    }
    palm.position.set(6 + Math.sin(i * 2.4) * 3, .26 + (i % 3) * .08, 3.2 + Math.cos(i * 2.4) * 1.2);
    palm.scale.setScalar(.66 + (i % 5) * .16);
    grove.add(palm);
  }
  return grove;
}

export default function HubBackdrop({ night = false }: { night?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas: element, alpha: true, antialias: true });
    } catch (error) {
      console.warn('Island backdrop could not start; using static artwork.', error);
      return;
    }

    const scene = new Scene();
    scene.fog = new FogExp2(night ? '#233e59' : '#9db8b5', .018);
    const camera = new PerspectiveCamera(38, 1, .1, 140);
    const fill = new AmbientLight(night ? '#bbd7ff' : '#effaff', night ? 1 : 1.55);
    const key = new DirectionalLight(night ? '#96bfff' : '#ffd09a', night ? 1.2 : 2.6);
    key.position.set(-16, 11, -9);
    scene.add(fill, key, island(13, 7, 6, -5), island(18, 12, -16, -24), island(19, 13, 21, -32), beachPalms());

    const waterGeometry = new PlaneGeometry(190, 160, 90, 75);
    waterGeometry.rotateX(-Math.PI / 2);
    const water = new Mesh(waterGeometry, new MeshStandardMaterial({
      color: night ? '#143f54' : '#298289', metalness: .24, roughness: .43, flatShading: true,
    }));
    water.position.z = -55;
    scene.add(water);

    const beacon = new Group();
    const tower = new Mesh(new CylinderGeometry(.25, .48, 3.3, 10), new MeshStandardMaterial({ color: '#cabb9e' }));
    tower.position.y = 1.65;
    const lamp = new Mesh(new CylinderGeometry(.32, .32, .36, 10), new MeshStandardMaterial({
      color: '#ffd4a2', emissive: '#ffac56', emissiveIntensity: night ? 2 : .55,
    }));
    lamp.position.y = 3.4;
    const roof = new Mesh(new ConeGeometry(.44, .42, 10), new MeshStandardMaterial({ color: '#39454b' }));
    roof.position.y = 3.79;
    beacon.position.set(11, .38, -1.6);
    beacon.add(tower, lamp, roof);

    const pier = new Group();
    const timber = new MeshStandardMaterial({ color: '#584533', roughness: .94 });
    const planks = new BoxGeometry(.95, .09, .16);
    const post = new CylinderGeometry(.06, .08, .85, 6);
    for (let i = 0; i < 30; i++) {
      const step = new Mesh(planks, timber);
      step.position.z = i * .17;
      step.rotation.y = Math.sin(i * 2.8) * .03;
      pier.add(step);
      if (i % 6 === 0) {
        for (const x of [-.38, .38]) {
          const pile = new Mesh(post, timber);
          pile.position.set(x, -.21, step.position.z);
          pier.add(pile);
        }
      }
    }
    pier.position.set(10, .25, 2.8);
    pier.rotation.y = -.25;
    scene.add(beacon, pier);

    const glint = new Mesh(new CircleGeometry(3, 40), new MeshStandardMaterial({
      color: night ? '#ddeaff' : '#fff1cc', emissive: night ? '#bbccef' : '#ffd6aa',
      emissiveIntensity: 1, fog: false,
    }));
    glint.position.set(-19, 12, -76);
    scene.add(glint);

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const vertices = waterGeometry.attributes.position;
    let frame = 0;
    let last = 0;
    let elapsed = 0;
    let lost = false;
    const draw = () => {
      if (lost) return;
      for (let i = 0; i < vertices.count; i++) {
        const x = vertices.getX(i);
        const z = vertices.getZ(i);
        vertices.setY(i, Math.sin(x * .58 + z * .68 - elapsed) * .10 + Math.cos(z * 1.2 - elapsed * 1.3) * .055);
      }
      vertices.needsUpdate = true;
      camera.position.set(Math.sin(elapsed * .17) * .8, 7, 24);
      camera.lookAt(0, 2.8, -9);
      renderer.render(scene, camera);
    };
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - last < 32) return;
      elapsed += last ? Math.min((now - last) / 1000, .1) : 0;
      last = now;
      draw();
    };
    const sync = () => {
      cancelAnimationFrame(frame);
      last = 0;
      if (!lost && !motion.matches && !document.hidden) frame = requestAnimationFrame(tick);
    };
    const size = () => {
      const { clientWidth: width, clientHeight: height } = element;
      if (!width || !height || lost) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5, 1920 / width, 1080 / height));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      draw();
      element.dataset.ready = 'true';
    };
    const contextLost = (event: Event) => {
      event.preventDefault();
      lost = true;
      delete element.dataset.ready;
      sync();
    };
    const contextRestored = () => {
      lost = false;
      size();
      sync();
    };
    const observer = new ResizeObserver(size);
    observer.observe(element);
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    element.addEventListener('webglcontextlost', contextLost);
    element.addEventListener('webglcontextrestored', contextRestored);
    size();
    sync();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      element.removeEventListener('webglcontextlost', contextLost);
      element.removeEventListener('webglcontextrestored', contextRestored);
      delete element.dataset.ready;
      const meshes = new Set(scene.getObjectsByProperty('isMesh', true).filter((object) => object instanceof Mesh));
      new Set([...meshes].map((mesh) => mesh.geometry)).forEach((geometry) => geometry.dispose());
      new Set([...meshes].map((mesh) => mesh.material)).forEach((material) => material.dispose());
      renderer.dispose();
    };
  }, [night]);

  return <canvas className="hub-backdrop" ref={canvas} aria-hidden="true" />;
}
