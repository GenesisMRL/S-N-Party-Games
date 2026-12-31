import { BoxGeometry, Group, InstancedMesh, Matrix4, Vector3, type BufferGeometry, type Material } from 'three';
import type { DeadshiftSection, DeadshiftView } from '@sn-party-games/shared';

type Surface = (color: string, emissive?: string) => Material;

export function createDistrict(box: BoxGeometry, sphere: BufferGeometry, cylinder: BufferGeometry, surface: Surface) {
  const concrete = surface('#505960');
  const asphalt = surface('#303840');
  const roof = surface('#292d34');
  const metal = surface('#343f45');
  const glass = surface('#9d9667', '#614a21');
  const dark = surface('#20252a');
  const rust = surface('#714236');
  const paint = surface('#aea283');
  const warning = surface('#9b622f');
  const steel = surface('#586c71');
  const red = surface('#a6372e', '#951d16');
  const blue = surface('#558caa', '#20547e');
  const faded = surface('#6b6d59');
  const seal = surface('#464b51');
  const leaves = surface('#3c5240');
  const lamp = surface('#ffd69a', '#bd7828');
  const cargo = [rust, steel, warning];
  const matrix = new Matrix4();

  function build(ground: Group, view: Pick<DeadshiftView, 'map' | 'openSections'>) {
    const batches = new Map<BufferGeometry, Map<Material, Matrix4[]>>();
    const scale = new Vector3();
    function block(material: Material, x: number, y: number, z: number, w: number, h: number, d: number,
      shape: BufferGeometry = box, turn = 0) {
      const instance = matrix.makeRotationZ(turn).scale(scale.set(w, h, d)).setPosition(x, y, z).clone();
      let shapes = batches.get(shape);
      if (!shapes) { shapes = new Map(); batches.set(shape, shapes); }
      const batch = shapes.get(material);
      if (batch) batch.push(instance);
      else shapes.set(material, [instance]);
    }

    function building(section: DeadshiftSection, x: number, z: number, facing: number, alongX: boolean, index: number) {
      const height = 50 + (index * 23 + section.id.length * 11) % 46;
      const clinic = section.id === 'clinic';
      const industrial = section.id === 'depot' || section.id === 'docks';
      const local = (material: Material, u: number, y: number, v: number, w: number, h: number, d: number) =>
        alongX ? block(material, x + u, y, z + v * facing, w, h, d)
          : block(material, x + v * facing, y, z + u, d, h, w);
      local(clinic ? concrete : industrial ? metal : rust, 0, height / 2, 0, 142, height, 99);
      local(roof, 0, height, 0, 145, 5, 102);
      for (const edge of [-49, 49]) local(concrete, 0, height + 4, edge, 145, 8, 3);
      for (const edge of [-71, 71]) local(concrete, edge, height + 4, 0, 3, 8, 99);
      for (const u of [-44, 17]) {
        local(metal, u, height + 8, -8, 23, 12, 21);
        for (let i = 0; i < 4; i++) local(dark, u - 7 + i * 5, height + 14, -8, 2, 1, 15);
      }
      if (industrial) {
        local(dark, 0, 16, 50, 78, 31, 2);
        for (let i = 0; i < 8; i++) local(steel, 0, 4 + i * 3.2, 51, 74, .65, .9);
      } else {
        for (const u of [-48, -16, 16, 48]) {
          for (let y = 24; y < height - 12; y += 21) {
            local(dark, u, y, 50, 20, 13, 2);
            if ((u + y + index) % 4 !== 0) local(glass, u, y + 1, 51, 16, 9, 1.2);
            local(concrete, u, y - 6, 52, 22, 2, 4);
          }
        }
      }
      if (clinic) {
        local(red, 0, height + 3, 16, 9, 1, 28);
        local(red, 0, height + 3, 16, 28, 1, 9);
      }
    }

    for (const section of view.map.sections.filter((part) => view.openSections.includes(part.id))) {
      const { x, y, width, height } = section;
      const cx = x + width / 2;
      const cz = y + height / 2;
      for (const axis of ['x', 'z'] as const) {
        const alongX = axis === 'x';
        for (const side of [-1, 1]) {
          const dx = alongX ? 0 : side * width;
          const dz = alongX ? side * height : 0;
          const neighbor = view.map.sections.find((part) => part.x === x + dx && part.y === y + dz);
          if (neighbor && view.openSections.includes(neighbor.id)) continue;
          const outward = (alongX ? cz + dz / 2 : cx + dx / 2);
          const place = (material: Material, at: number, level: number, depth: number, w: number, h: number, d: number) => {
            if (alongX) block(material, cx + at, level, outward + side * depth, w, h, d);
            else block(material, outward + side * depth, level, cz + at, d, h, w);
          };
          for (let i = -4; i <= 4; i++) {
            if (neighbor && Math.abs(i) < 2) continue;
            place(concrete, i * 99, 9, 12, 94, 18, 19);
            place(metal, i * 99, 19, 12, 91, 4, 11);
            place(i % 2 ? warning : paint, i * 99, 15, 2, 35, 4, 1);
          }
          if (neighbor) {
            place(metal, 0, 19, 15, 270, 38, 22);
            for (let i = -5; i <= 5; i++) place(i % 2 ? warning : dark, i * 23, 27, 3, 20, 7, 2);
            for (const end of [-1, 1]) {
              place(concrete, end * 145, 29, 15, 24, 58, 25);
              place(red, end * 145, 60, 15, 12, 5, 12);
            }
          }
          for (const [i, offset] of [-332, -162, 162, 332].entries()) {
            building(section, alongX ? cx + offset : outward + side * 77,
              alongX ? outward + side * 77 : cz + offset, -side, alongX, i);
          }
          if (section.id === 'docks' || section.id === 'depot') {
            for (let i = 0; i < 4; i++) {
              const center = 208 + i * 49;
              place(cargo[i % cargo.length], center, 18, 36, 45, 36, 34);
              for (let rib = -2; rib <= 2; rib++) place(steel, center + rib * 8, 18, 18, 1.7, 34, 2);
            }
          }
        }
      }
      for (const side of [-1, 1]) {
        block(asphalt, cx + side * 193, 1, cz, 3, 1, 414);
        for (const offset of [-346, -218, 228, 348]) {
          block(dark, cx + side * 104, 3, cz + offset, 13, .7, 20);
          for (let bar = -3; bar <= 3; bar++) block(steel, cx + side * 104, 3.5, cz + offset + bar * 2.4, 10, .45, .6);
        }
      }
      for (const side of [-1, 1]) {
        block(seal, cx + side * 177, 2.45, cz + 127, 108, .6, 32);
        for (let i = 0; i < 7; i++) block(i % 2 ? faded : dark, cx + side * 177 - 45 + i * 15, 2.9, cz + 127, 8, .45, 28);
        const pad = cx + side * 173;
        const z = cz - 152;
        for (const direction of [-1, 1]) {
          block(faded, pad + direction * 42, 2.35, z, 2.7, .45, 58);
          block(faded, pad, 2.35, z + direction * 29, 86, .45, 2.7);
        }
        block(concrete, pad, 2.31, z, 34, .4, 5);
        block(concrete, pad, 2.31, z, 5, .4, 24);
      }
      if (section.id === view.map.startSection) {
        for (const side of [-1, 1]) {
          block(steel, cx + side * 322, 20, cz + 473, 40, 35, 30);
          block(side < 0 ? red : blue, cx + side * 322, 41, cz + 473, 11, 6, 9);
        }
      }
    }
    for (const { type, sectionId, x, y: z, width: w, height: d } of view.map.obstacles ?? []) {
      if (!view.openSections.includes(sectionId)) continue;
      if (type === 'building') {
        block(concrete, x, 26, z, w, 52, d);
        block(roof, x, 53, z, w + 3, 5, d + 3);
        block(steel, x - w * .22, 59, z, 27, 9, 22);
        for (const side of [-1, 1]) for (let i = -2; i <= 2; i++) {
          block(dark, x + i * w / 6, 27, z + side * (d / 2 + 1), w / 9, 12, 3);
          if (i % 2 === 0) block(glass, x + i * w / 6, 28, z + side * (d / 2 + 3), w / 12, 7, 1);
        }
      } else if (type === 'car') {
        const horizontal = w > d;
        const sx = horizontal ? 1 : 0, sz = 1 - sx;
        block(dark, x, 5, z, w * .95, 8, d * .95);
        block(rust, x, 10, z, w * .50, 9, d * .50, sphere);
        block(glass, x, 18, z, w * (horizontal ? .24 : .42), 8, d * (horizontal ? .42 : .24), sphere);
        block(steel, x, 22, z, w * (horizontal ? .16 : .35), 4, d * (horizontal ? .35 : .16), sphere);
        for (const a of [-1, 1]) for (const b of [-1, 1]) {
          block(dark, x + a * w * (horizontal ? .28 : .42), 6, z + b * d * (horizontal ? .42 : .28), 6, 6, 6, sphere);
          block(a > 0 ? lamp : red, x + sx * a * w * .44 + sz * b * w * .25, 10,
            z + sz * a * d * .44 + sx * b * d * .25, 3.8, 2.8, 3.8, sphere);
        }
      } else if (type === 'lamp' || type === 'signal') {
        block(concrete, x, 2, z, w, 4, d, cylinder);
        block(steel, x, 30, z, 2.4, 58, 2.4, cylinder);
        block(metal, x + 7, 57, z, 15, 2, 2);
        block(dark, x + 14, 55, z, 7, type === 'lamp' ? 5 : 14, 7);
        block(type === 'lamp' ? lamp : red, x + 14, 52, z + 4, 3.3, 3.3, 3.3, sphere);
      } else if (type === 'planter') {
        block(concrete, x, 3, z, w, 6, d);
        block(leaves, x, 6, z, w - 9, 2, d - 9);
        for (const side of [-1, 1]) {
          block(rust, x + side * w * .23, 16, z, 3, 30, 3, cylinder);
          block(leaves, x + side * w * .23, 36, z, 23, 18, 19, sphere);
        }
      } else if (type === 'bin') {
        block(metal, x, 9, z, w / 2, 18, d / 2, cylinder);
        block(steel, x, 19, z, w / 2 + 1, 2, d / 2 + 1, cylinder);
      } else {
        block(rust, x, 11, z, w, 22, d);
        for (const side of [-1, 1]) block(steel, x + side * w * .33, 22, z, 3, 2, d + 1);
      }
    }
    for (const [shape, materials] of batches) for (const [material, transforms] of materials) {
      const instances = new InstancedMesh(shape, material, transforms.length);
      transforms.forEach((transform, index) => instances.setMatrixAt(index, transform));
      instances.instanceMatrix.needsUpdate = true;
      ground.add(instances);
    }
  }

  return build;
}

export function clearDistrict(group: Group) {
  for (const object of group.children) if (object instanceof InstancedMesh) object.dispose();
  group.clear();
}

export function weatheredRoad(context: CanvasRenderingContext2D) {
  for (let i = 0; i < 75; i++) {
    const x = (i * 73 + 23) % 256;
    const y = (i * 43 + 89) % 256;
    const width = 4 + i % 23;
    const height = 2 + i % 9;
    context.fillStyle = i % 5 === 0 ? '#757d8360' : '#35384024';
    context.beginPath();
    context.ellipse(x, y, width, height, i * .23, 0, Math.PI * 2);
    context.fill();
  }
}
