import {
  BufferGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute,
  Group, IcosahedronGeometry, InstancedMesh, Mesh, MeshStandardMaterial, Object3D,
  PlaneGeometry, SphereGeometry,
} from 'three';

export const HUB_ISLANDS = [
  { radius: 13, height: 7, x: 6, z: -5 },
  { radius: 18, height: 12, x: -16, z: -24 },
  { radius: 19, height: 13, x: 21, z: -32 },
] as const;

type Island = typeof HUB_ISLANDS[number];

function coast(angle: number) {
  return .78 + .09 * Math.cos(angle * 3) + .05 * Math.sin(angle * 7);
}

function elevation(u: number, v: number, height: number) {
  const inland = Math.max(0, 1 - Math.hypot(u, v) / coast(Math.atan2(v, u)));
  const ridge = .8 + .28 * Math.cos(9 * u + 2 * v) * Math.sin(7 * v - u) + .08 * Math.cos(24 * u - 31 * v);
  return height * Math.pow(inland, 1.55) * ridge - .32;
}

export function beachPoint(island: Island, angle: number, depth: number) {
  const r = coast(angle) * (1 - depth);
  const u = Math.cos(angle) * r, v = Math.sin(angle) * r;
  return { x: island.x + u * island.radius, y: elevation(u, v, island.height), z: island.z + v * island.radius };
}

export function islandTerrain({ radius, height, x, z }: Island) {
  const ground = new PlaneGeometry(radius * 2, radius * 2, 96, 96);
  ground.rotateX(-Math.PI / 2);
  const points = ground.attributes.position;
  const colors = new Float32Array(points.count * 3);
  const wet = new Color('#a28255'), sand = new Color('#e5ca93'), grass = new Color('#637b42');
  const forest = new Color('#365f3e'), rock = new Color('#79776a'), color = new Color();
  for (let i = 0; i < points.count; i++) {
    const u = points.getX(i) / radius, v = points.getZ(i) / radius;
    const y = elevation(u, v, height);
    const variation = .5 + .27 * Math.sin(u * 34 + v * 20) * Math.cos(v * 42 - u * 11) + .16 * Math.sin(u * 131 + v * 111);
    points.setY(i, y);
    color.copy(wet).lerp(sand, Math.min(1, Math.max(0, y * 5 + .1)))
      .lerp(grass, Math.min(1, Math.max(0, (y - .47 - variation * .31) * 2)))
      .lerp(forest, Math.min(.95, Math.max(0, (y - 1) * .55 + variation * .2)))
      .lerp(rock, Math.min(.68, Math.max(0, (y - 3.2) * .27)) * variation)
      .multiplyScalar(.86 + variation * .28);
    color.toArray(colors, i * 3);
  }
  ground.setAttribute('color', new Float32BufferAttribute(colors, 3));
  ground.computeVertexNormals();
  const mesh = new Mesh(ground, new MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  mesh.position.set(x, 0, z);
  mesh.receiveShadow = true;
  return mesh;
}

function palmLeaf() {
  const points: number[] = [];
  const colors: number[] = [];
  const arc = (u: number) => .48 * Math.sin(u * Math.PI) - u * .53;
  const triangle = (a: number[], b: number[], c: number[], light: number) => {
    points.push(...a, ...b, ...c);
    for (let i = 0; i < 9; i++) colors.push(light);
  };
  for (let i = 0; i < 23; i++) {
    const u = i / 23, next = (i + 1) / 23;
    const width = Math.pow(Math.sin(Math.PI * u), .8) * .32;
    const root = [u * 1.5, arc(u), 0];
    const join = [next * 1.5, arc(next), 0];
    for (const sign of [-1, 1]) {
      const fold = [u * 1.5 + width * .40, arc(u) + .022, width * sign * .54];
      const shoulder = [u * 1.5 + width * .29, arc(u) - .035, width * sign * .56];
      const tip = [u * 1.5 + width * 1.08, arc(u) - width * .44, width * sign];
      triangle(root, fold, shoulder, .93);
      triangle(shoulder, fold, tip, .86);
      triangle(root, join, fold, .85);
      triangle(join, tip, fold, .76);
    }
    triangle([root[0], root[1], -.016], [root[0], root[1], .016], join, 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function palmTrunk() {
  const geometry = new CylinderGeometry(.47, 1, 1, 12, 40);
  const points = geometry.attributes.position;
  const colors = new Float32Array(points.count * 3);
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), y = points.getY(i), z = points.getZ(i);
    const u = y + .5;
    const ring = Math.round(u * 40) % 4;
    const bulge = ring === 1 ? 1.056 : 1;
    points.setXYZ(i, x * bulge - u ** 2 * 1.8, y, z * bulge);
    colors.fill(ring === 1 ? .75 : ring === 2 ? .91 : 1, i * 3, i * 3 + 3);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function broadleaf() {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([
    0, 0, 0, .38, 0, -.26, .48, .12, 0,
    .38, 0, -.26, 1, -.06, 0, .48, .12, 0,
    1, -.06, 0, .38, 0, .26, .48, .12, 0,
    .38, 0, .26, 0, 0, 0, .48, .12, 0,
  ], 3));
  geometry.computeVertexNormals();
  return geometry;
}

function scallopShell() {
  const points: number[] = [];
  const point = (r: number, index: number) => {
    const a = (index / 18 - .5) * 2.45;
    const rib = index % 2 ? .82 : 1;
    return [Math.sin(a) * r * rib, (.17 * Math.sin(r * Math.PI) + .065 * r * rib), Math.cos(a) * r * rib];
  };
  for (let band = 0; band < 4; band++) for (let i = 0; i < 18; i++) {
    const a = point(band / 4, i), b = point(band / 4, i + 1);
    const c = point((band + 1) / 4, i), d = point((band + 1) / 4, i + 1);
    points.push(...a, ...c, ...d, ...a, ...d, ...b);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function coastalHabitat() {
  const group = new Group();
  const dummy = new Object3D();
  const color = new Color();
  let seed = 89173;
  const random = () => {
    seed = seed * 16807 % 2147483647;
    return seed / 2147483647;
  };
  const batch = (geometry: Mesh['geometry'], capacity: number, material = new MeshStandardMaterial({ roughness: .88 })) => {
    const mesh = new InstancedMesh(geometry, material, capacity);
    mesh.count = 0;
    group.add(mesh);
    return mesh;
  };
  const foliage = new MeshStandardMaterial({ side: DoubleSide, roughness: .86, vertexColors: true });
  const trunks = batch(palmTrunk(), 24, new MeshStandardMaterial({ roughness: .89, vertexColors: true }));
  const fronds = batch(palmLeaf(), 210, foliage);
  const crownGeometry = new IcosahedronGeometry(1, 2);
  const crownPoints = crownGeometry.attributes.position;
  for (let i = 0; i < crownPoints.count; i++) {
    const x = crownPoints.getX(i), y = crownPoints.getY(i), z = crownPoints.getZ(i);
    const r = 1 + .14 * Math.sin(x * 13 + y * 7) * Math.cos(z * 11 - y * 8);
    crownPoints.setXYZ(i, r * x, r * y, r * z);
  }
  const crowns = batch(crownGeometry, 620);
  const leaves = batch(broadleaf(), 2000, new MeshStandardMaterial({ side: DoubleSide, roughness: .72 }));
  const grass = batch(new ConeGeometry(1, 1, 4), 390);
  const stones = batch(new IcosahedronGeometry(1, 1), 104);
  const shells = batch(scallopShell(), 130, new MeshStandardMaterial({ side: DoubleSide, roughness: .55 }));
  const put = (mesh: InstancedMesh, shade: string, x: number, y: number, z: number, sx: number, sy: number, sz: number,
    yaw = 0, roll = 0, pitch = 0) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(pitch, yaw, roll);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(mesh.count, dummy.matrix);
    mesh.setColorAt(mesh.count++, color.set(shade));
  };
  const greens = ['#214a30', '#376b3f', '#517442', '#678345', '#375930'];
  const palms = ['#2b5935', '#396d3d', '#567e45', '#486e36'];
  for (const [index, island] of HUB_ISLANDS.entries()) {
    const featured = index === 0;
    for (let i = 0; i < (featured ? 24 : 0); i++) {
      const a = i * 2.399, at = beachPoint(island, a, .23 + random() * .23);
      const h = 1.15 + random() * 1.45, thickness = h * (.058 + random() * .028);
      const direction = a + .6;
      put(trunks, '#92775b', at.x, at.y + h * .5, at.z, thickness, h, thickness, direction);
      for (let j = 0; j < 8; j++) {
        const size = (.58 + random() * .6) * h * .62;
        put(fronds, palms[j % palms.length], at.x - 1.8 * thickness * Math.cos(direction), at.y + h,
          at.z + 1.8 * thickness * Math.sin(direction), size, size, size,
          a + j * Math.PI / 4, (j % 3 - 1) * .18);
      }
    }
    for (let i = 0; i < (featured ? 133 : 81); i++) {
      const at = beachPoint(island, random() * Math.PI * 2, .22 + random() * .73);
      const s = .16 + random() * (featured ? .46 : .54);
      const tree = i % 4 === 0;
      const base = tree ? .93 : .34;
      put(crowns, greens[i % greens.length], at.x, at.y + s * base, at.z, s * 1.11, s * (tree ? 1.12 : .61), s * .9, random() * 6);
      if (featured) {
        put(crowns, greens[(i + 2) % greens.length], at.x + s * .69, at.y + s * (tree ? 1.37 : .39), at.z - s * .49,
          s * .72, s * .64, s * .74, random() * 6);
        for (let j = 0; j < 14; j++) {
          const a = i + 2.399 * j, height = .14 + (j % 5) * .24;
          const r = s * (.55 + .3 * Math.sin(height * 3));
          const scale = s * (.53 + .2 * Math.sin(i + j * 2));
          put(leaves, greens[(i + j) % greens.length], at.x + r * Math.cos(a), at.y + s * (base + height), at.z + r * Math.sin(a),
            scale, scale, scale, -a, .37 - height * .32);
        }
      }
    }
    for (let i = 0; i < (featured ? 96 : 0); i++) {
      const at = beachPoint(island, i * 2.399, .18 + random() * .18);
      if (at.y < .12) continue;
      for (let j = 0; j < 4; j++) {
        const h = .07 + random() * .28;
        put(grass, greens[(i + j) % greens.length], at.x + (random() - .5) * .28, at.y + h * .43, at.z + (random() - .5) * .31,
          h * .14, h, h * .15, random() * 6, .35 * (random() - .5));
      }
    }
    for (let i = 0; i < (featured ? 62 : 16); i++) {
      const at = beachPoint(island, random() * Math.PI * 2, .09 + random() * .59);
      const s = .06 + random() ** 3 * .58;
      put(stones, i % 2 ? '#777568' : '#969180', at.x, at.y + s * .16, at.z, s, s * .52, s * .9, random() * 6, .4);
    }
  }
  const shades = ['#efdfb9', '#fbecd4', '#d99979', '#ba805c'];
  for (let i = 0; i < 126; i++) {
    // Favor the near beach so shells read from the lobby camera.
    const at = beachPoint(HUB_ISLANDS[0], .3 + random() * 2.3, .125 + random() * .095);
    if (at.y < .05 || at.y > .38) continue;
    const s = .045 + random() ** 2 * .135;
    put(shells, shades[i % shades.length], at.x, at.y + .025, at.z, s, s, s, random() * Math.PI * 2);
  }
  for (const mesh of [trunks, fronds, crowns]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  }
  return group;
}

export function coastalWildlife() {
  const group = new Group();
  const bodyGeometry = new SphereGeometry(1, 16, 10);
  const plumage = new MeshStandardMaterial({ color: '#e8e4d7', roughness: .9, side: DoubleSide });
  const tip = new MeshStandardMaterial({ color: '#40464b', roughness: .85, side: DoubleSide });
  const claw = new MeshStandardMaterial({ color: '#b56542', roughness: .7 });
  const shell = new MeshStandardMaterial({ color: '#a94b32', roughness: .67 });
  const limb = new CylinderGeometry(.65, 1, 1, 5);
  const wingGeometry = new BufferGeometry();
  wingGeometry.setAttribute('position', new Float32BufferAttribute([
    .05, 0, -.10, .45, .05, -.13, .37, 0, .13, .05, 0, -.10, .37, 0, .13, .05, 0, .12,
  ], 3));
  wingGeometry.computeVertexNormals();
  const wingtip = new BufferGeometry();
  wingtip.setAttribute('position', new Float32BufferAttribute([.45, .05, -.13, .73, -.04, -.04, .37, 0, .13], 3));
  wingtip.computeVertexNormals();
  const birds = Array.from({ length: 5 }, (_, i) => {
    const bird = new Group();
    const body = new Mesh(bodyGeometry, plumage);
    body.scale.set(.09, .08, .28);
    const wings = [-1, 1].map((side) => {
      const wing = new Group();
      wing.add(new Mesh(wingGeometry, plumage), new Mesh(wingtip, tip));
      wing.scale.x = side;
      bird.add(wing);
      return wing;
    });
    bird.add(body);
    bird.scale.setScalar(.68 + i % 3 * .13);
    group.add(bird);
    return { bird, wings };
  });
  const crabs = Array.from({ length: 4 }, () => {
    const crab = new Group();
    const body = new Mesh(bodyGeometry, shell);
    body.scale.set(.14, .063, .095);
    body.position.y = .08;
    crab.add(body);
    const legs = [-1, 1].flatMap((side) => Array.from({ length: 3 }, (_, i) => {
      const leg = new Mesh(limb, claw);
      leg.position.set(side * .128, .043, (i - 1) * .055);
      leg.scale.set(.021, .13, .021);
      leg.rotation.z = side * 1.11;
      crab.add(leg);
      return { leg, side };
    }));
    for (const side of [-1, 1]) {
      const pincer = new Mesh(bodyGeometry, claw);
      pincer.scale.set(.061, .031, .078);
      pincer.position.set(.13 * side, .105, -.14);
      crab.add(pincer);
    }
    group.add(crab);
    return { crab, legs };
  });
  function update(time: number) {
    birds.forEach(({ bird, wings }, i) => {
      const a = time * (.23 + i * .013) + i * .53;
      bird.position.set(6 + Math.cos(a) * (10.4 + i * .9), 4.6 + i * .43 + Math.sin(a * 2 + i) * .34, -4 + Math.sin(a) * 6.7);
      bird.rotation.y = Math.atan2(Math.sin(a) * (10.4 + i * .9), -Math.cos(a) * 6.7);
      bird.rotation.z = .14;
      const flap = Math.sin(time * 8 + i * 1.6) * (.17 + .13 * Math.sin(time * .65 + i));
      wings.forEach((wing, side) => { wing.rotation.z = side ? flap : -flap; });
    });
    crabs.forEach(({ crab, legs }, i) => {
      const angle = .62 + i * .46 + Math.sin(time * .55 + i * 1.5) * .095;
      const at = beachPoint(HUB_ISLANDS[0], angle, .192 + i % 2 * .01);
      crab.position.set(at.x, Math.max(.03, at.y), at.z);
      crab.rotation.y = -angle + Math.PI / 2;
      legs.forEach(({ leg, side }, j) => { leg.rotation.y = side * .24 * Math.sin(time * 13 + j); });
    });
  }
  update(0);
  return { group, update };
}
