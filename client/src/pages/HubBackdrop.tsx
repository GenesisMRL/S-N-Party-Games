import { useEffect, useRef } from 'react';
import {
  BoxGeometry, ConeGeometry, CylinderGeometry, DirectionalLight, FogExp2, Group, HemisphereLight,
  InstancedMesh, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, TorusGeometry, WebGLRenderer,
} from 'three';
import { coastalHabitat, coastalWildlife, HUB_ISLANDS, islandTerrain } from './hub-island';
import { beachFires, islandSky } from './hub-lighting';
import { coastalWater } from './hub-water';
import { createQualityGovernor, TIER_SHADOW_MAP, type QualityTier } from '../lib/renderQuality';

export default function HubBackdrop({ night = false }: { night?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    // The backdrop loop is capped near 30fps, so judge frames against that budget.
    const quality = createQualityGovernor({ downMs: 42, upMs: 35, onChange: (tier) => applyQuality(tier) });
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas: element, alpha: true, antialias: quality.tier !== 'low' });
    } catch (error) {
      console.warn('Island backdrop could not start; using static artwork.', error);
      return;
    }

    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    const scene = new Scene();
    scene.fog = new FogExp2(night ? '#273653' : '#c69088', night ? .014 : .0125);
    const camera = new PerspectiveCamera(38, 1, .1, 140);
    const fill = new HemisphereLight(night ? '#aac9ff' : '#ffdbc5', night ? '#536897' : '#b3959f', night ? .94 : 1.34);
    const key = new DirectionalLight(night ? '#a1bdff' : '#ffb670', night ? 1.38 : 2.15);
    key.position.set(night ? -12 : 23, night ? 16 : 12, night ? -12 : 3);
    key.target.position.set(6, 0, -4);
    key.castShadow = true;
    const shadowCamera = key.shadow.camera;
    shadowCamera.left = shadowCamera.bottom = -13;
    shadowCamera.right = shadowCamera.top = 13;
    shadowCamera.far = 47;
    key.shadow.normalBias = .045;
    const shadowQuality = (tier: QualityTier) => {
      const mapSize = TIER_SHADOW_MAP[tier];
      key.castShadow = mapSize > 0;
      if (mapSize && key.shadow.mapSize.x !== mapSize) {
        key.shadow.map?.dispose();
        key.shadow.map = null;
        key.shadow.mapSize.set(mapSize, mapSize);
      }
      renderer.shadowMap.needsUpdate = true;
    };
    shadowQuality(quality.tier);
    const wildlife = coastalWildlife();
    const water = coastalWater(night);
    const sky = islandSky(night);
    const fires = night ? beachFires() : null;
    scene.add(fill, key, key.target, ...HUB_ISLANDS.map(islandTerrain), coastalHabitat(), water.mesh, wildlife.group, sky.group);
    if (fires) scene.add(fires.group);

    const beacon = new Group();
    const stone = new MeshStandardMaterial({ color: '#ceb69b', roughness: .88 });
    const trim = new MeshStandardMaterial({ color: '#51443f', roughness: .72 });
    const copper = new MeshStandardMaterial({ color: '#865249', roughness: .72 });
    const tower = new Mesh(new CylinderGeometry(.25, .48, 3.18, 32), stone);
    tower.position.y = 1.59;
    const lamp = new Mesh(new CylinderGeometry(.26, .26, .39, 20), new MeshStandardMaterial({
      color: '#ffd4a2', emissive: '#ffb565', emissiveIntensity: night ? 2.7 : .37,
    }));
    lamp.position.y = 3.4;
    const roof = new Mesh(new ConeGeometry(.36, .34, 24), copper);
    roof.position.y = 3.75;
    const balcony = new Mesh(new CylinderGeometry(.44, .36, .12, 32), trim);
    balcony.position.y = 3.15;
    const rail = new Mesh(new TorusGeometry(.407, .012, 6, 32), trim);
    rail.rotation.x = Math.PI / 2;
    rail.position.y = 3.32;
    const mullion = new CylinderGeometry(.018, .018, .42, 8);
    const railPost = new CylinderGeometry(.012, .012, .17, 7);
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI / 5;
      const frame = new Mesh(mullion, trim);
      frame.position.set(.267 * Math.cos(a), 3.4, .267 * Math.sin(a));
      const post = new Mesh(railPost, trim);
      post.position.set(.405 * Math.cos(a), 3.24, .405 * Math.sin(a));
      beacon.add(frame, post);
    }
    const windowGeometry = new BoxGeometry(.091, .18, .023);
    for (const [i, y] of [1.12, 1.98, 2.66].entries()) {
      const window = new Mesh(windowGeometry, trim);
      const angle = (i - 1) * .52;
      const radius = .48 - .23 * y / 3.18;
      window.position.set(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
      window.rotation.y = angle;
      beacon.add(window);
    }
    beacon.position.set(11, .38, -1.6);
    tower.castShadow = tower.receiveShadow = true;
    beacon.add(tower, lamp, roof, balcony, rail);

    const pier = new Group();
    const timber = new MeshStandardMaterial({ color: '#584533', roughness: .94 });
    const planks = new BoxGeometry(.95, .09, .16);
    const post = new CylinderGeometry(.06, .08, .85, 6);
    for (let i = 0; i < 30; i++) {
      const step = new Mesh(planks, timber);
      step.position.z = i * .17;
      step.rotation.y = Math.sin(i * 2.8) * .03;
      step.scale.x = 1 + .042 * Math.sin(i * 3.2);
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

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let last = 0;
    let elapsed = 0;
    let lost = false;
    const draw = () => {
      if (lost) return;
      const time = motion.matches ? 0 : elapsed;
      const azimuth = .17 * Math.sin(time * .085);
      const portraitOffset = Math.max(0, 1 - camera.aspect) * 5.5;
      water.update(time);
      wildlife.update(time);
      camera.position.set(portraitOffset + 31 * Math.sin(azimuth), 8.3, -7 + 31 * Math.cos(azimuth));
      camera.lookAt(portraitOffset, 2.45, -7);
      sky.update(camera);
      fires?.update(time, camera);
      renderer.render(scene, camera);
    };
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - last < 32) return;
      elapsed += last ? Math.min((now - last) / 1000, .1) : 0;
      if (last) quality.sample(now - last);
      last = now;
      draw();
    };
    const sync = () => {
      cancelAnimationFrame(frame);
      last = 0;
      quality.reset();
      if (lost || document.hidden) return;
      if (motion.matches) {
        elapsed = 0;
        draw();
      } else {
        frame = requestAnimationFrame(tick);
      }
    };
    const size = () => {
      const { clientWidth: width, clientHeight: height } = element;
      if (!width || !height || lost) return;
      renderer.setPixelRatio(quality.pixelRatio(Math.min(1.5, 1920 / width, 1080 / height)));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      draw();
      element.dataset.ready = 'true';
    };
    function applyQuality(tier: QualityTier) {
      shadowQuality(tier);
      size();
    }
    const contextLost = (event: Event) => {
      event.preventDefault();
      lost = true;
      delete element.dataset.ready;
      sync();
    };
    const contextRestored = () => {
      lost = false;
      renderer.shadowMap.needsUpdate = true;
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
      quality.dispose();
      observer.disconnect();
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      element.removeEventListener('webglcontextlost', contextLost);
      element.removeEventListener('webglcontextrestored', contextRestored);
      delete element.dataset.ready;
      const meshes = new Set(scene.getObjectsByProperty('isMesh', true).filter((object) => object instanceof Mesh));
      meshes.forEach((mesh) => { if (mesh instanceof InstancedMesh) mesh.dispose(); });
      new Set([...meshes].map((mesh) => mesh.geometry)).forEach((geometry) => geometry.dispose());
      new Set([...meshes].map((mesh) => mesh.material)).forEach((material) => material.dispose());
      renderer.dispose();
    };
  }, [night]);

  return <canvas className="hub-backdrop" ref={canvas} aria-hidden="true" />;
}
