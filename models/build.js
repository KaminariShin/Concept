// 3D-модели района из примитивов: крыши, стены, трубы, краны, провалы.
// buildRecorded — записанный формат (GENERATION.md): 6 чанков, слои 0–3, перепад 8 м.
// buildHybrid   — вариант из обсуждения (нить + свободное окружение), в документы не внесён.
import * as THREE from 'three';
import { PAL, tube, wireBox, ring, label, voidGrid, v3, seeded } from './lib.js?v=7';

/* ---------- материалы ---------- */
const MAT = {
  concrete: 0x565c66,
  roofBase: 0x6a6f78,   // слой 2: тёплый нейтральный
  roofBuffer: 0x4a6172, // слой 1: холодный синеватый
  wall: 0x717885,
  glass: 0x3d5566,
  steel: 0x8792a0,
  beamFast: 0x7fc0e0,   // слой 3: голубой металл
  grip: PAL.orange,
  danger: PAL.red,
  hub: PAL.green,
};

export const LAYER = {
  buffer: 0x6fa6c8,
  base: PAL.orange,
  fast: 0x7fd4ff,
};

function stdMat(color, emissive = 0.35, opacity = 1) {
  const e = typeof emissive === 'number' && isFinite(emissive) ? Math.max(emissive, 0.3) : 0.3;
  const o = typeof opacity === 'number' && isFinite(opacity) ? opacity : 1;
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.8,
    metalness: 0.08,
    emissive: new THREE.Color(color),
    emissiveIntensity: e,
    transparent: o < 1,
    opacity: o,
  });
}

/* ---------- примитивы ---------- */
function box(g, x, y, z, w, h, d, color, opts = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stdMat(color, opts.emissive, opts.opacity));
  m.position.set(x, y, z);
  if (opts.rotY) m.rotation.y = opts.rotY;
  if (opts.rotZ) m.rotation.z = opts.rotZ;
  g.add(m);
  return m;
}

function roof(g, cx, topY, cz, w, d, color) {
  return box(g, cx, topY - 0.5, cz, w, 1.0, d, color);
}

function wall(g, cx, baseY, cz, len, h, rotY = 0, color = MAT.wall) {
  return box(g, cx, baseY + h / 2, cz, len, h, 0.6, color, { rotY });
}

function grip(g, cx, y, cz, len, rotY = 0) {
  return box(g, cx, y + 0.16, cz, len, 0.32, 0.32, MAT.grip, { rotY, emissive: 0.85 });
}

function pipe(g, a, b, r, color = MAT.steel, opacity = 1) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), stdMat(color, 0.2, opacity));
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  g.add(m);
  return m;
}

/* наклонный пандус: связь между слоями */
function ramp(g, x, y1, z, len, rise, w, rotY = 0, color = MAT.concrete) {
  const ang = Math.atan2(rise, len);
  const m = box(g, x, y1 + rise / 2, z, Math.hypot(len, rise), 0.4, w, color, { rotZ: ang, rotY });
  return m;
}

/* объём слоя: полупрозрачная плита + яркий каркас.
   Именно это делает слоистость явной. */
function layerBand(g, cy, height, color) {
  const w = 46;
  const d = 46;
  const fill = new THREE.Mesh(
    new THREE.BoxGeometry(w, height, d),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.045, depthWrite: false })
  );
  fill.position.set(0, cy, 0);
  g.add(fill);

  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(w, height, d)),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.65 })
  );
  edges.position.set(0, cy, 0);
  g.add(edges);
}

/* кран */
function crane(g, x, baseY, z, height = 14, rotY = 0) {
  const grp = new THREE.Group();
  grp.position.set(x, baseY, z);
  grp.rotation.y = rotY;
  pipe(grp, v3(0, 0, 0), v3(0, height, 0), 0.45, MAT.steel);
  box(grp, 6, height, 0, 15, 0.8, 1.1, MAT.beamFast, { emissive: 0.3 });
  box(grp, -3.4, height, 0, 6.5, 1.0, 1.4, MAT.concrete);
  pipe(grp, v3(12, height, 0), v3(12, height - 6, 0), 0.07, MAT.steel);
  box(grp, 12, height - 6.4, 0, 1.1, 0.9, 1.1, MAT.grip, { emissive: 0.8 });
  g.add(grp);
  return grp;
}

function vent(g, x, y, z) {
  pipe(g, v3(x, y, z), v3(x, y + 1.8, z), 0.8, MAT.steel);
  g.add(ring(v3(x, y + 2.0, z), 1.15, MAT.danger, 0.9, 0.15, false));
}

function player(g, x, y, z) {
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 1.05, 4, 10), stdMat(0xf2f3f5, 0.5));
  body.position.set(x, y + 0.85, z);
  g.add(body);
  const l = label('игрок', 0xf2f3f5, 22);
  l.position.set(x, y + 2.4, z);
  g.add(l);
}

/* ---------- открытый чанк: 48 × 20 × 48 ---------- */
function chunkOpen(g) {
  // объёмы слоёв: буфер 0–6, base 6–14, fast 14–20
  layerBand(g, 3, 6, LAYER.buffer);
  layerBand(g, 10, 8, LAYER.base);
  layerBand(g, 17, 6, LAYER.fast);

  /* --- слой 1: буфер, ниже и уже --- */
  roof(g, -9, 5, -10, 22, 15, MAT.roofBuffer);
  roof(g, 12, 5, 6, 13, 11, MAT.roofBuffer);
  // провал в пустоту между буферными крышами
  g.add(ring(v3(2, 4.2, -3), 2.0, MAT.danger, 0.85, 0.18, false));

  /* --- слой 2: base, основной путь --- */
  roof(g, -13, 10, -7, 19, 13, MAT.roofBase);
  roof(g, 7, 12, 3, 18, 14, MAT.roofBase);
  // зазор 3 м между крышами, зацепки по краю
  grip(g, -3.0, 10, -3.5, 4.0, Math.PI / 2);
  grip(g, -3.0, 10, 2.0, 4.0, Math.PI / 2);
  grip(g, -1.4, 12, 8, 4.0, 0);

  // стены: wall-run и угол
  wall(g, -5, 10, 12, 26, 5, 0, MAT.wall);
  grip(g, -5, 15, 12, 24, 0);
  wall(g, 11, 10, -9, 14, 5, Math.PI / 2, MAT.wall);
  grip(g, 11, 15, -9, 12, Math.PI / 2);

  // трубы через провал
  pipe(g, v3(-3, 11.4, -6), v3(1, 13.4, 6), 0.3, MAT.steel);
  pipe(g, v3(-3, 12.0, -1), v3(1, 13.9, 8), 0.26, MAT.steel);

  // связь буфер → base (пандус) и base → fast (труба-наклон)
  ramp(g, -19, 5.2, 3, 9, 4.8, 3, 0, MAT.concrete);
  pipe(g, v3(15, 13.2, 8), v3(10, 17.4, 6), 0.35, MAT.beamFast);

  /* --- слой 3: fast, узкие балки над пустотой --- */
  box(g, -5, 17.6, -3, 22, 0.6, 1.4, MAT.beamFast, { emissive: 0.4 });
  box(g, 9, 18.2, 6, 16, 0.6, 1.2, MAT.beamFast, { emissive: 0.4 });
  pipe(g, v3(-16, 17.6, -3), v3(-16, 4.6, -3), 0.2, MAT.steel);
  pipe(g, v3(17, 18.2, 6), v3(17, 4.6, 6), 0.2, MAT.steel);

  // детали
  vent(g, 13, 12, 9);
  crane(g, -18, 5, 16, 11, -0.4);

  const line = tube(
    [v3(-20, 10.6, -11), v3(-8, 10.8, -2), v3(2, 12.6, 4), v3(15, 12.6, 8)],
    PAL.orange, 0.14, 0.95
  );
  if (line) g.add(line);
}

/* ---------- коридорный чанк: 28 × 16 × 28 ---------- */
function chunkCorridor(g) {
  layerBand(g, 2, 4, LAYER.buffer);
  layerBand(g, 7, 6, LAYER.base);
  layerBand(g, 12, 4, LAYER.fast);

  // нижний этаж (буфер, без смертельных провалов)
  roof(g, 0, 4, 0, 26, 26, MAT.roofBuffer);
  // основной пол
  roof(g, 0, 8, 0, 26, 26, MAT.roofBase);
  // потолок и стены
  box(g, 0, 15, 0, 26, 0.8, 26, MAT.concrete);
  wall(g, 0, 8, -12.4, 26, 7, 0, MAT.wall);
  wall(g, 0, 8, 12.4, 9, 7, 0, MAT.wall);
  wall(g, 9, 8, 12.4, 7, 7, 0, MAT.wall);
  wall(g, -12.4, 8, 0, 26, 7, Math.PI / 2, MAT.glass);
  wall(g, 12.4, 8, 0, 26, 7, Math.PI / 2, MAT.glass);

  // перегородка с проёмом
  wall(g, 0, 8, -6, 8, 7, 0, MAT.wall);
  wall(g, 0, 8, 7, 10, 7, 0, MAT.wall);
  grip(g, 0, 14.6, -6, 7, 0);
  grip(g, 0, 14.6, 7, 9, 0);

  // верхний ярус: узкий мостик
  box(g, -1, 12.2, 0, 20, 0.5, 2.2, MAT.beamFast, { emissive: 0.4 });
  ramp(g, 9, 8.4, 4, 6, 3.6, 2.6, 0, MAT.concrete);
  ramp(g, -8, 4.4, -6, 7, 3.4, 3, 0, MAT.concrete);

  // ступени и короб вентиляции
  for (let k = 0; k < 4; k++) {
    box(g, 7 - k * 1.2, 8.3 + k * 0.5, 2, 2.8, 0.5, 4.5, MAT.concrete);
  }
  box(g, -5, 13.6, 4, 2.8, 1.4, 11, MAT.steel, { emissive: 0.2 });
  pipe(g, v3(-10, 12.4, -10), v3(-10, 12.4, 10), 0.35, MAT.steel);

  const line = tube([v3(-11, 8.5, 9), v3(0, 8.5, 0), v3(10, 8.5, -9)], PAL.orange, 0.13, 0.95);
  if (line) g.add(line);
}

/* ---------- сборка: записанный формат ---------- */
export function buildRecorded(scene) {
  const group = new THREE.Group();
  scene.add(group);

  const R = 84;
  const step = 0.62;
  const CHUNK = 20;
  const DELTA = 8; // перепад высоты между чанками
  const entries = [];

  for (let i = 0; i < 6; i++) {
    const a = 0.55 + i * step;
    const cx = Math.cos(a) * R;
    const cz = Math.sin(a) * R;
    const y0 = i * DELTA;
    const open = i % 3 !== 2;

    const g = new THREE.Group();
    g.position.set(cx, y0, cz);
    g.rotation.y = -a;
    group.add(g);

    if (open) chunkOpen(g);
    else chunkCorridor(g);

    if (i === 0) player(g, -17, 10, -9);

    g.add(wireBox(v3(0, CHUNK / 2, 0), [open ? 48 : 30, CHUNK, open ? 48 : 30], 0x3a424c, 0.22));

    entries.push(v3(cx, y0 + (open ? 10 : 8), cz));

    if (i === 5) {
      g.add(ring(v3(0, 24, 0), 7, PAL.green, 1, 0.6, true));
      const l = label('ХАБ · +10 с за шанс', PAL.green, 30);
      l.position.set(0, 32, 0);
      g.add(l);
    }
  }

  for (let i = 0; i < 5; i++) {
    const t = tube([entries[i], entries[i + 1]], PAL.orange, 0.18, 0.5);
    if (t) group.add(t);
  }

  scene.add(voidGrid(-18, 620));

  const c0 = v3(Math.cos(0.55) * R, 0, Math.sin(0.55) * R);
  const layers = [
    ['СЛОЙ 3 · FAST · балки 14–20 м', LAYER.fast, 22],
    ['СЛОЙ 2 · BASE · крыши 6–14 м', LAYER.base, 12],
    ['СЛОЙ 1 · БУФЕР · крыши 0–6 м', LAYER.buffer, 4],
    ['СЛОЙ 0 · ПУСТОТА', MAT.danger, -12],
  ];
  layers.forEach(([text, color, y]) => {
    const l = label(text, color, 28);
    l.position.set(c0.x - 58, y, c0.z + 30);
    scene.add(l);
  });

  const title = label('РАЙОН · ЗАПИСАННЫЙ ФОРМАТ · перепад между чанками 8 м', 0xffffff, 30);
  title.position.set(0, 92, -24);
  scene.add(title);

  return { group };
}

/* ---------- сборка: вариант из обсуждения ---------- */
export function buildHybrid(scene) {
  const group = new THREE.Group();
  scene.add(group);

  const R = 96;
  const step = 0.52;
  const DELTA = 8;
  const nodes = [];
  const rnd = seeded(20261227);

  for (let i = 0; i < 10; i++) {
    const a = -0.45 + i * step;
    const cx = Math.cos(a) * R;
    const cz = Math.sin(a) * R;
    const y0 = i * DELTA;
    const baseY = y0 + 10;
    const g = new THREE.Group();
    g.position.set(cx, y0, cz);
    g.rotation.y = -a;
    group.add(g);

    layerBand(g, 3, 5, LAYER.buffer);
    layerBand(g, 9, 6, LAYER.base);
    layerBand(g, 15, 5, LAYER.fast);

    // нить: крыша, стена, зацепки
    roof(g, 0, 10, 0, 20, 15, MAT.roofBase);
    wall(g, 0, 10, -8, 20, 5, 0, MAT.wall);
    grip(g, 0, 15, -8, 18, 0);
    grip(g, -9.4, 10, 0, 4, Math.PI / 2);
    if (i % 3 === 0) crane(g, 12, 10, -10, 10, 0.5);
    if (i % 4 === 1) vent(g, -12, 10, 8);

    nodes.push(v3(cx, baseY, cz));

    // свободное окружение: крыши выше и ниже
    const clusters = [
      { dx: 24, dy: 6, dz: 16 },
      { dx: -26, dy: -5, dz: -14 },
    ];
    if (i % 3 === 1) clusters.push({ dx: -16, dy: 3, dz: 27 });

    clusters.forEach((c) => {
      const ty = 10 + c.dy;
      roof(g, c.dx, ty, c.dz, 13, 11, MAT.roofBuffer);
      grip(g, c.dx - 5.5, ty, c.dz, 3, Math.PI / 2);
      if (rnd() > 0.5) wall(g, c.dx, ty, c.dz + 5, 9, 4, 0, MAT.wall);
      if (rnd() > 0.6) g.add(ring(v3(c.dx + 4, ty - 1, c.dz - 4), 1.8, MAT.danger, 0.8, 0.18, false));
      const link = tube([v3(0, 10.8, 0), v3(c.dx, ty + 0.8, c.dz)], PAL.yellow, 0.14, 0.35);
      if (link) g.add(link);
    });

    if (i % 2 === 0) g.add(ring(v3(0, 12.4, 0), 3.6, PAL.yellow, 0.95, 0.26, true));
  }

  scene.add(voidGrid(-22, 700));

  const l1 = label('НИТЬ · 10 чанков · провалидирована', PAL.orange, 30);
  l1.position.set(nodes[1].x - 46, nodes[1].y + 14, nodes[1].z + 26);
  scene.add(l1);

  const l2 = label('СВОБОДНОЕ ОКРУЖЕНИЕ · после нити', PAL.yellow, 28);
  l2.position.set(nodes[4].x + 16, nodes[4].y + 26, nodes[4].z + 20);
  scene.add(l2);

  const l3 = label('кольца · воссоединение ≤40 м', PAL.yellow, 24);
  l3.position.set(nodes[6].x - 26, nodes[6].y + 16, nodes[6].z + 22);
  scene.add(l3);

  const title = label('ВАРИАНТ ИЗ ОБСУЖДЕНИЯ · нить + окружение', 0xffffff, 30);
  title.position.set(0, 120, -34);
  scene.add(title);

  return { group };
}
