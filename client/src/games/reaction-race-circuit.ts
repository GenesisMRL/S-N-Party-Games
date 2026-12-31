import * as T from 'three';

const Y_AXIS = new T.Vector3(0, 1, 0);

function box(parent: T.Object3D, material: T.Material, w: number, h: number, d: number, x: number, y: number, z: number) {
  const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function loft(parent: T.Object3D, material: T.Material, sections: [number, number, number, number][]) {
  const vertices: number[] = [];
  const indices: number[] = [];
  for (const [z, width, base, top] of sections) {
    const bevel = (top - base) * .27;
    vertices.push(
      -width * .84, base, z, width * .84, base, z, width, base + bevel, z, width, top - bevel, z,
      width * .72, top, z, -width * .72, top, z, -width, top - bevel, z, -width, base + bevel, z,
    );
  }
  const end = (sections.length - 1) * 8;
  for (let i = 1; i < 7; i++) indices.push(0, i + 1, i, end, end + i, end + i + 1);
  for (let ring = 0; ring < end; ring += 8) {
    for (let k = 0; k < 8; k++) {
      const a = ring + k;
      const b = ring + (k + 1) % 8;
      indices.push(a, b, b + 8, a, b + 8, a + 8);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  parent.add(new T.Mesh(geometry, material));
}

function material(color: number, roughness = .58, metalness = 0) {
  return new T.MeshStandardMaterial({ color, roughness, metalness });
}

function makeCar(scene: T.Scene, color: number, stalled = false) {
  const car = new T.Group();
  scene.add(car);
  const paint = material(color, .26, .32);
  const carbon = material(0x171d24, .52, .2);
  const glass = material(0x172b38, .2, .28);
  const stripe = material(stalled ? 0x798986 : 0xe7d1aa, .4, .14);
  const rubber = material(0x151515, .96);
  const alloy = material(0xa6a8a2, .31, .55);
  const tail = new T.MeshStandardMaterial({ color: 0x9e1520, emissive: 0xff100c, emissiveIntensity: .65 });
  const shift = new T.MeshStandardMaterial({ color: 0x625f4e, emissive: 0xffb52a, emissiveIntensity: 0 });

  loft(car, paint, [[-2.45, .99, .27, .49], [-1.89, 1.14, .22, .65], [-.73, 1.03, .22, .70],
    [.60, 1.07, .23, .79], [1.32, 1.2, .24, .81], [2.28, 1.15, .26, .68]]);
  loft(car, glass, [[-1.10, .54, .62, .68], [-.40, .65, .67, 1.20], [.48, .64, .70, 1.22], [1.29, .49, .69, .77]]);
  loft(car, paint, [[-.35, .50, 1.15, 1.21], [.44, .48, 1.16, 1.23], [.79, .37, 1.03, 1.09]]);
  box(car, stripe, .22, .045, .78, 0, 1.208, .04);
  box(car, stripe, .22, .03, .64, 0, .66, -1.68);
  box(car, carbon, 2.38, .1, .34, 0, .24, -2.29);
  box(car, carbon, 2.21, .22, .19, 0, .45, 2.24);
  box(car, carbon, 2.45, .085, .47, 0, 1.06, 1.95);
  box(car, stripe, 2.38, .022, .065, 0, 1.109, 2.17);
  for (const side of [-1, 1]) {
    box(car, carbon, .12, .39, .17, side * .72, .87, 1.99);
    box(car, paint, .07, .21, .55, side * 1.20, 1.10, 1.95);
    box(car, tail, .59, .086, .039, side * .72, .59, 2.28);
    box(car, carbon, .10, .105, .055, side * .71, .59, 2.30);
    box(car, carbon, .19, .095, 1.67, side * 1.02, .25, -.07);
  }
  if (!stalled) box(car, shift, .44, .042, .046, 0, .72, 2.23);

  const tire = new T.CylinderGeometry(.405, .405, .29, 22);
  const hub = new T.CylinderGeometry(.24, .24, .31, 12);
  const wheels: T.Group[] = [];
  for (const x of [-1.07, 1.07]) {
    for (const z of [-1.56, 1.42]) {
      const wheel = new T.Group();
      wheel.position.set(x, .41, z);
      for (const [geo, mat] of [[tire, rubber], [hub, alloy]] as const) {
        const mesh = new T.Mesh(geo, mat);
        mesh.rotation.z = Math.PI / 2;
        wheel.add(mesh);
      }
      const inset = box(wheel, carbon, .022, .10, .31, Math.sign(x) * .162, 0, 0);
      inset.rotation.x = .55;
      car.add(wheel);
      wheels.push(wheel);
    }
  }

  const shadow = new T.Mesh(new T.PlaneGeometry(3.9, 6.3), new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 vUv;
      void main() { gl_FragColor = vec4(.015, .016, .025, 0.74 * (1.0 - smoothstep(.19, .5, length(vUv - .5)))); }`,
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = .019;
  scene.add(shadow);
  return { car, tail, shift, wheels, shadow };
}

function makeSky(scene: T.Scene) {
  const sky = new T.Mesh(new T.SphereGeometry(195, 24, 12), new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: {
      horizon: { value: new T.Color(0xe49d73) },
      zenith: { value: new T.Color(0x162e49) },
    },
    vertexShader: `varying vec3 direction;
      void main() { direction = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 direction; uniform vec3 horizon; uniform vec3 zenith;
      void main() {
        vec3 ray = normalize(direction);
        float rise = smoothstep(-.01, .44, ray.y);
        float sun = max(dot(ray, normalize(vec3(-.43, .105, -1.0))), 0.0);
        vec3 sky = mix(horizon, zenith, rise) + vec3(1., .48, .22) * (pow(sun, 43.) * .28 + smoothstep(.9991, .99935, sun) * 1.6);
        gl_FragColor = vec4(sky, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = -10;
  scene.add(sky);
  return sky.material.uniforms;
}

function makeAsphalt() {
  const side = 128;
  const data = new Uint8Array(side * side * 4);
  let seed = 109;
  for (let i = 0; i < data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const grain = 65 + (seed >>> 27);
    data.set([grain, grain + 2, grain + 6, 255], i);
  }
  const texture = new T.DataTexture(data, side, side);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.repeat.set(16, 100);
  texture.generateMipmaps = true;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return new T.MeshStandardMaterial({ map: texture, roughness: .88 });
}

export function makeCircuit() {
  const scene = new T.Scene();
  const fog = new T.FogExp2(0x8c8583, .017);
  scene.fog = fog;
  const sky = makeSky(scene);
  scene.add(new T.HemisphereLight(0xffdfc4, 0x657185, 2.1));
  const sunlight = new T.DirectionalLight(0xffbf89, 3.2);
  sunlight.position.set(-5.4, 4.1, -8.7);
  scene.add(sunlight);
  const softbox = new T.DirectionalLight(0xadceff, 1.7);
  softbox.position.set(6, 5, 6);
  scene.add(softbox);

  const ground = new T.Mesh(new T.PlaneGeometry(310, 270), material(0x424e42));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -.06, -62);
  scene.add(ground);
  const road = new T.Mesh(new T.PlaneGeometry(13, 238), makeAsphalt());
  road.rotation.x = -Math.PI / 2;
  road.position.z = -66;
  scene.add(road);
  const ivory = material(0xe2dac0);
  const scarlet = material(0xbb4229);
  const steel = material(0x757f81, .61, .38);
  const darkSteel = material(0x303a43, .68, .25);
  for (const side of [-1, 1]) {
    box(scene, ivory, .09, .016, 210, side * 5.94, .014, -60);
    box(scene, steel, .17, .24, 212, side * 7.09, .64, -63);
    box(scene, steel, .12, .105, 212, side * 7.10, .85, -63);
  }

  const dummy = new T.Object3D();
  const instances = (geometry: T.BufferGeometry, mat: T.Material, count: number,
    position: (index: number) => [number, number, number], angle = (_index: number) => 0) => {
    const mesh = new T.InstancedMesh(geometry, mat, count);
    for (let i = 0; i < count; i++) {
      dummy.position.set(...position(i));
      dummy.quaternion.setFromAxisAngle(Y_AXIS, angle(i));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    scene.add(mesh);
    return mesh;
  };
  for (const [offset, color] of [[0, scarlet], [1.4, ivory]] as const) {
    instances(new T.BoxGeometry(.37, .045, 1.4), color, 134, (i) =>
      [Math.sign(i % 2 - .5) * 6.3, .02, 27 - Math.floor(i / 2) * 2.8 - offset]);
  }
  instances(new T.BoxGeometry(.13, .86, .14), darkSteel, 110, (i) =>
    [Math.sign(i % 2 - .5) * 7.1, .43, 35 - Math.floor(i / 2) * 3.4]);
  const dashes = instances(new T.BoxGeometry(.085, .016, 2.28), ivory, 36, (i) => [0, .013, 39 - i * 6]);
  const trees = material(0x283e36);
  const pine = new T.LatheGeometry([
    new T.Vector2(.11, 0), new T.Vector2(.12, 1.05), new T.Vector2(1.38, 1.22),
    new T.Vector2(.70, 2.74), new T.Vector2(1.02, 2.55), new T.Vector2(.38, 4.15),
    new T.Vector2(.61, 3.98), new T.Vector2(.014, 5.85),
  ], 7);
  const forest = instances(pine, trees, 116, (i) =>
    [Math.sign(i % 2 - .5) * (10.4 + (i * 13 % 22)), -.06, 14 - Math.floor(i / 2) * 3.25 + (i * 29 % 11)],
    (i) => i * 1.63);
  for (let i = 0; i < forest.count; i++) {
    const height = .57 + (i * 47 % 107) / 100;
    forest.getMatrixAt(i, dummy.matrix);
    dummy.matrix.scale(new T.Vector3(height, height, height));
    forest.setMatrixAt(i, dummy.matrix);
    forest.setColorAt(i, new T.Color().setRGB(.53 + (i * 31 % 35) / 100, .61 + (i * 47 % 42) / 100, .62 + (i * 43 % 43) / 100));
  }
  instances(new T.DodecahedronGeometry(22, 1), material(0x596568), 11, (i) =>
    [-112 + i * 23, -18 + i * 31 % 10, -109 - i * 41 % 25], (i) => i * 1.91);

  const gantry = new T.Group();
  gantry.position.z = -9;
  scene.add(gantry);
  for (const x of [-6.7, 6.7]) box(gantry, darkSteel, .28, 4.4, .28, x, 2.2, 0);
  box(gantry, steel, 13.65, .22, .49, 0, 4.31, 0);
  box(gantry, darkSteel, 5.15, .62, .36, 0, 3.95, .18);
  const lamps = new T.MeshStandardMaterial({ color: 0xfa2e23, emissive: 0xff190c, emissiveIntensity: 2.7 });
  for (let i = -2; i < 3; i++) {
    const light = new T.Mesh(new T.CylinderGeometry(.195, .195, .14, 18), lamps);
    light.rotation.x = Math.PI / 2;
    light.position.set(i * .91, 3.95, .40);
    gantry.add(light);
  }
  instances(new T.BoxGeometry(.41, .02, .32), ivory, 15, (i) => [-5.95 + i * .82, .02, -.7])
    .layers.set(1);

  const brakeBoards = new T.Group();
  scene.add(brakeBoards);
  const amber = new T.MeshStandardMaterial({ color: 0xffbb4e, emissive: 0xff7812, emissiveIntensity: .15 });
  for (let i = 0; i < 3; i++) {
    const x = -6.75;
    const z = -10 - i * 4.05;
    box(brakeBoards, darkSteel, 1.25, .68, .13, x, 1.27, z);
    box(brakeBoards, amber, .38, .06, .015, x, 1.37, z + .073).rotation.z = -.55;
    box(brakeBoards, amber, .38, .06, .015, x, 1.17, z + .073).rotation.z = .55;
  }

  const racer = makeCar(scene, 0xdb562e);
  const obstacle = makeCar(scene, 0x406575, true);
  obstacle.car.position.set(-.6, 0, -9.8);
  obstacle.car.rotation.y = .5;
  obstacle.shadow.position.set(-.6, .019, -9.8);
  const debris = new T.Group();
  scene.add(debris);
  box(debris, darkSteel, .58, .08, .17, -.78, .08, -6.97).rotation.y = .71;
  box(debris, amber, .24, .047, .14, .42, .068, -8.13).rotation.y = -.48;
  box(debris, darkSteel, .21, .075, .13, -1.95, .07, -7.72).rotation.y = -.16;
  box(obstacle.car, amber, .23, .086, .022, 0, .48, 2.36);
  obstacle.car.visible = obstacle.shadow.visible = debris.visible = false;
  return { scene, fog, sky, dashes, gantry, lamps, brakeBoards, amber, racer, obstacle, debris };
}
