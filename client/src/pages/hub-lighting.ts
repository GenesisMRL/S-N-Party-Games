import {
  Color, CylinderGeometry, Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  Object3D, PerspectiveCamera, PlaneGeometry, PointLight, ShaderMaterial, SphereGeometry,
} from 'three';
import { beachPoint, HUB_ISLANDS } from './hub-island';

export function islandSky(night: boolean) {
  const group = new Group();
  const disc = new Mesh(new PlaneGeometry(23, 23), new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      core: { value: new Color(night ? '#e5e9f4' : '#fff1be') },
      halo: { value: new Color(night ? '#9eb6ff' : '#ff994f') },
      moon: { value: Number(night) },
    },
    vertexShader: `
      varying vec2 discUv;
      void main() {
        discUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 core, halo;
      uniform float moon;
      varying vec2 discUv;
      void main() {
        float radius = length(discUv);
        float disc = 1.0 - smoothstep(.225, .25, radius);
        float corona = exp(-radius * 4.9) * (1.0 - smoothstep(.68, 1.0, radius));
        float maria = exp(-128.0 * dot(discUv - vec2(-.07, .065), discUv - vec2(-.07, .065)))
          + .65 * exp(-260.0 * dot(discUv - vec2(.09, .04), discUv - vec2(.09, .04)))
          + .48 * exp(-185.0 * dot(discUv - vec2(-.014, -.11), discUv - vec2(-.014, -.11)));
        vec3 color = mix(halo, core * (1.0 - moon * (.055 + .26 * maria)), disc);
        gl_FragColor = vec4(color, disc + (1.0 - disc) * corona * mix(2.4, .94, moon));
        #include <colorspace_fragment>
      }
    `,
  }));
  disc.position.set(night ? -7 : 12, night ? 20 : 10, -85);
  group.add(disc);
  if (night) {
    const stars = new InstancedMesh(new SphereGeometry(1, 5, 3), new MeshBasicMaterial({ fog: false }), 164);
    const dummy = new Object3D();
    const color = new Color();
    for (let i = 0; i < stars.count; i++) {
      const azimuth = (i / stars.count - .5) * 1.84;
      const elevation = .065 + .35 * ((i * .61803398875) % 1);
      dummy.position.set(Math.sin(azimuth) * 108, 5 + Math.sin(elevation) * 108, -Math.cos(azimuth) * 108 + 9);
      dummy.scale.setScalar(i % 11 === 0 ? .158 : .082 + (i % 7) * .009);
      dummy.updateMatrix();
      stars.setMatrixAt(i, dummy.matrix);
      stars.setColorAt(i, color.set(i % 4 === 0 ? '#ffe4be' : '#c8dcff').multiplyScalar(.57 + .43 * ((i * .783) % 1)));
    }
    group.add(stars);
  }
  return { group, update: (camera: PerspectiveCamera) => disc.quaternion.copy(camera.quaternion) };
}

export function beachFires() {
  const group = new Group();
  const log = new CylinderGeometry(.052, .075, .58, 9);
  const wood = new MeshStandardMaterial({ color: '#322119', roughness: 1 });
  const stone = new SphereGeometry(1, 12, 8);
  const rock = new MeshStandardMaterial({ color: '#71625b', roughness: .93 });
  const flameGeometry = new PlaneGeometry(1.7, 1.85);
  const fires = [1.01, 2.16].map((angle, index) => {
    const fire = new Group();
    const at = beachPoint(HUB_ISLANDS[0], angle, .19);
    fire.position.set(at.x, at.y, at.z);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      const ring = new Mesh(stone, rock);
      ring.position.set(Math.sin(a) * .31, .035, Math.cos(a) * .31);
      ring.scale.set(.115, .079 + .024 * (i % 3), .101);
      fire.add(ring);
    }
    for (let i = 0; i < 3; i++) {
      const trunk = new Mesh(log, wood);
      trunk.rotation.set(Math.PI / 2.35, i * Math.PI / 3, 0, 'YXZ');
      trunk.position.y = .071;
      fire.add(trunk);
    }
    const flame = new Mesh(flameGeometry, new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time: { value: index * 3.14 } },
      vertexShader: `
        varying vec2 flameUv;
        void main() {
          flameUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float time;
        varying vec2 flameUv;
        void main() {
          float y = (flameUv.y - .35) / .48;
          float x = flameUv.x - .5;
          float sway = y * (.043 * sin(y * 10.0 - time * 8.0) + .022 * sin(y * 22.0 - time * 11.0));
          float width = .16 * pow(max(0.0, 1.0 - y), 1.16);
          float tongues = sin(x * 56.0 - y * 17.0 + time * 8.0) * .18;
          float edge = smoothstep(width, width + .04, abs(x + sway));
          float core = (1.0 - edge) * (1.0 - smoothstep(.48, .95, y + tongues));
          float sides = (1.0 - smoothstep(.02, .10, abs(abs(x) - .10 + sway * 1.6)))
            * (1.0 - smoothstep(.22, .58, y + .14 * sin(x * 37.0 + time * 9.0)));
          float flame = max(core, sides * .81) * smoothstep(-.08, .045, y);
          float glow = exp(-length(vec2(x * 5.0, (flameUv.y - .44) * 4.0)) * 3.5) * .67;
          float ember = 0.0;
          for (int i = 0; i < 6; i++) {
            float j = float(i);
            float age = fract(time * (.44 + .037 * j) + j * .173);
            vec2 spark = vec2(.5 + age * (.08 * sin(j * 7.3) + .04 * sin(age * 5.0 + j)), .42 + age * .53);
            ember += (1.0 - smoothstep(.006, .018, distance(flameUv, spark))) * (1.0 - age);
          }
          vec3 color = mix(vec3(1.0, .13, .015), vec3(1.0, .83, .4), flame * (1.0 - .66 * max(0.0, y)));
          gl_FragColor = vec4(color, clamp(flame + glow + ember, 0.0, 1.0));
          #include <colorspace_fragment>
        }
      `,
    }));
    flame.position.y = .75;
    const light = new PointLight('#ff8c43', 12, 5.5, 2);
    light.position.y = .56;
    fire.add(flame, light);
    group.add(fire);
    return { flame, light };
  });
  return {
    group,
    update(time: number, camera: PerspectiveCamera) {
      fires.forEach(({ flame, light }, index) => {
        const t = time + index * 3.14;
        flame.quaternion.copy(camera.quaternion);
        flame.material.uniforms.time.value = t;
        light.intensity = 12 + 1.3 * Math.sin(t * 11) + 1.7 * Math.sin(t * 4.6);
      });
    },
  };
}
