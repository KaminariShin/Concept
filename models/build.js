// 3D-модели района из примитивов — город, а не полки.
// Слои не полосами, а типами поверхностей, вплетёнными друг в друга:
//   0 — фасады и промежутки между домами (смертельно),
//   1 — крыши,
//   2 — строительные леса и бытовые элементы,
//   3 — огрызки лесов и строительная техника.
// buildRecorded — записанный формат (6 чанков-зданий).
// buildHybrid   — вариант из обсуждения (нить + свободное окружение), в документы не внесён.
import * as THREE from 'three';
import { PAL, tube, label, voidGrid, v3, seeded } from './lib.js?v=8';

const MAT = {
  concrete: 0x6d7279,
  concreteDark: 0x565b62,
  roof: 0x83888f,
  roofEdge: 0x9aa0a7,
  glass: 0x33434f,
  steel: 0x8d98a4,
  scaffold: 0x7c8794,
  plank: 0x9a8f7c,
  beamFast: 0x7fc0e0,
  grip: PAL.orange,
  danger: PAL.red,
  hub: PAL.green,
  free: 0x8a8478,
};

const LAYER = {
  zero: 0xff5a3c,
  roofs: PAL.orange,
  scaffolding: 0x8fd0c8,
  equipment: 0x7fd4ff,
};

function stdMat(color, emissive = 0.32, opacity = 1) {
  const e = typeof emissive === 'number' && isFinite(emissive) ? Math.max(emissive, 0.26) : 0.26;
  const o = typeof opacity === 'number' && isFinite(opacity) ? opacity : 1;
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.82,
    metalness: 0.08,
    emissive: new THREE.Color(color),
    emissiveIntensity: e,
    transparent: o < 1,
    opacity: o,
  });
}

function box(g, x, y, z, w, h, d, color, opts = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stdMat(color, opts.emissive, opts.opacity));
  m.position.set(x, y, z);
  if (opts.rotY) m.rotation.y = opts.rotY;
  if (opts.rotZ) m.rotation.z = opts.rotZ;
  if (opts.rotX) m.rotation.x = opts.rotX;
  g.add(m);
  return m;
}

function pipe(g, a, b, r, color = MAT.steel, opacity = 1) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 0.01) return null;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), stdMat(color, 0.2, opacity));
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  g.add(m);
  return m;
}

function plate(g, x, y, z, w, h, d, color, opacity) {
  return box(g, x, y, z, w, h, d, color, { opacity });
}

/* ---------- здание ---------- */
function building(g, { x, z, w, d, h, floors = 0 }) {
  const body = box(g, x, h / 2, z, w, h, d, MAT.concrete);
  // этажные полосы стекла
  const step = 3.1;
  const n = Math.floor((h - 2) / step);
  for (let i = 1; i <= n; i++) {
    box(g, x, i * step, z, w + 0.25, 0.9, d + 0.25, MAT.glass, { emissive: 0.18 });
  }
  // парапет
  box(g, x, h + 0.5, z - d / 2 + 0.4, w, 1.0, 0.8, MAT.roofEdge);
  box(g, x, h + 0.5, z + d / 2 - 0.4, w, 1.0, 0.8, MAT.roofEdge);
  box(g, x - w / 2 + 0.4, h + 0.5, z, 0.8, 1.0, d, MAT.roofEdge);
  box(g, x + w / 2 - 0.4, h + 0.5, z, 0.8, 1.0, d, MAT.roofEdge);
  // крыша
  box(g, x, h + 0.15, z, w - 0.4, 0.3, d - 0.4, MAT.roof);
  return body;
}

/* бытовые элементы крыши: бак, антенна, вентиляция */
function roofClutter(g, x, y, z) {
  pipe(g, v3(x + 3, y, z - 3), v3(x + 3, y + 2.6, z - 3), 1.0, MAT.steel);
  box(g, x - 4, y + 0.8, z + 2, 2.4, 1.6, 2.4, MAT.concreteDark);
  pipe(g, v3(x - 6, y, z - 2), v3(x - 6, y + 5.5, z - 2), 0.12, MAT.steel);
  box(g, x - 6, y + 4.2, z - 2, 2.2, 0.16, 0.16, MAT.steel);
}

/* леса на фасаде: стойки, настилы, раскосы, сетка */
function scaffold(g, { x, z, w, d, y0, h, along = 'z' }) {
  const halfW = w / 2;
  const halfD = d / 2;
  const corners =
    along === 'z'
      ? [
          [x - halfW, z - halfD],
          [x - halfW, z + halfD],
          [x + halfW, z - halfD],
          [x + halfW, z + halfD],
        ]
      : [
          [x - halfW, z - halfD],
          [x + halfW, z - halfD],
          [x - halfW, z + halfD],
          [x + halfW, z + halfD],
        ];

  corners.forEach(([cx, cz]) => pipe(g, v3(cx, y0, cz), v3(cx, y0 + h, cz), 0.14, MAT.scaffold));

  const levels = 3;
  for (let i = 1; i <= levels; i++) {
    const y = y0 + (h * i) / (levels + 1);
    // настилы
    box(g, x, y, z, w, 0.16, d, MAT.plank, { emissive: 0.25 });
    // перила
    pipe(g, v3(x - halfW, y + 1.0, z - halfD), v3(x + halfW, y + 1.0, z - halfD), 0.08, MAT.scaffold);
    pipe(g, v3(x - halfW, y + 1.0, z + halfD), v3(x + halfW, y + 1.0, z + halfD), 0.08, MAT.scaffold);
  }

  // раскосы по одной стороне
  const braceH = h / 2;
  box(g, x - halfW, y0 + braceH, z, 0.12, Math.hypot(braceH, w) * 0.9, 0.12, MAT.scaffold, {
    rotZ: Math.atan2(w, braceH),
  });

  // сетка
  const net = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ color: 0x9fb2bd, transparent: true, opacity: 0.10, side: THREE.DoubleSide })
  );
  net.position.set(x, y0 + h / 2, z + halfD + 0.1);
  g.add(net);
}

/* переправа между крышами: мостки, труба, перила */
function bridge(g, a, b, width = 2.4, withRails = true) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const mid = a.clone().addScaledVector(dir, 0.5);
  const ang = Math.atan2(dir.y, Math.hypot(dir.x, dir.z));
  const rotY = Math.atan2(dir.x, dir.z);
  const plank = new THREE.Mesh(new THREE.BoxGeometry(width, 0.22, len), stdMat(MAT.plank, 0.28));
  plank.position.copy(mid);
  plank.rotation.y = rotY;
  plank.rotation.x = -ang;
  g.add(plank);
  if (withRails) {
    const off = new THREE.Vector3(Math.cos(rotY) * width * 0.5, 0, -Math.sin(rotY) * width * 0.5);
    [-1, 1].forEach((s) => {
      const p1 = a.clone().addScaledVector(off, s).add(v3(0, 1.0, 0));
      const p2 = b.clone().addScaledVector(off, s).add(v3(0, 1.0, 0));
      pipe(g, p1, p2, 0.07, MAT.scaffold);
    });
  }
}

/* техника: кран с подвесной площадкой */
function crane(g, x, z, baseY, height = 16, rotY = 0) {
  const grp = new THREE.Group();
  grp.position.set(x, baseY, z);
  grp.rotation.y = rotY;
  pipe(grp, v3(0, 0, 0), v3(0, height, 0), 0.5, MAT.scaffold);
  box(grp, 8, height, 0, 20, 0.9, 1.2, MAT.beamFast, { emissive: 0.35 });
  box(grp, -4, height, 0, 8, 1.1, 1.6, MAT.concreteDark);
  pipe(grp, v3(16, height, 0), v3(16, height - 8, 0), 0.06, MAT.steel);
  box(grp, 16, height - 8.6, 0, 3.2, 0.4, 2.4, MAT.plank, { emissive: 0.3 });
  [-1, 1].forEach((s) => {
    pipe(grp, v3(16 + s * 1.4, height - 8.4, 0), v3(16 + s * 1.4, height, 0), 0.05, MAT.steel);
  });
  g.add(grp);
  return grp;
}

/* огрызки леса: обломанные стойки и балки на крыше */
function scaffoldStubs(g, x, y, z, rnd) {
  for (let i = 0; i < 3; i++) {
    const px = x + (rnd() - 0.5) * 8;
    const pz = z + (rnd() - 0.5) * 8;
    const hh = 1.5 + rnd() * 3.5;
    pipe(g, v3(px, y, pz), v3(px, y + hh, pz), 0.1, MAT.scaffold);
    if (rnd() > 0.5) {
      box(g, px, y + hh, pz, 3.4, 0.12, 0.16, MAT.steel, { rotY: rnd() * 3 });
    }
  }
}

/* фасадные зацепки: оранжевые полосы по стенам */
function facadeGrips(g, x, y, z, len, rotY = 0) {
  box(g, x, y, z, len, 0.22, 0.22, MAT.grip, { rotY, emissive: 0.9 });
}

/* маркер смертельного промежутка */
function gapDanger(g, x, y, z, r = 2.2) {
  const m = new THREE.Mesh(
    new THREE.TorusGeometry(r, 0.18, 6, 22),
    new THREE.MeshBasicMaterial({ color: MAT.danger })
  );
  m.position.set(x, y, z);
  m.rotation.x = -Math.PI / 2;
  g.add(m);
  return m;
}

function player(g, x, y, z) {
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 1.05, 4, 10), stdMat(0xf2f3f5, 0.5));
  body.position.set(x, y + 0.85, z);
  g.add(body);
  const l = label('игрок', 0xf2f3f5, 20);
  l.position.set(x, y + 2.3, z);
  g.add(l);
}

/* ------------------------------------------------------------------ */
/* Записанный формат: 6 зданий-чанков, подъём по крышам и лесам        */
/* ------------------------------------------------------------------ */
export function buildRecorded(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const rnd = seeded(4242);

  const B = [
    { x: 0, z: 0, w: 40, d: 30, h: 26 },    // Ч1 · 8 этажей
    { x: 44, z: 8, w: 36, d: 28, h: 30 },   // Ч2
    { x: 84, z: -4, w: 40, d: 30, h: 34 },  // Ч3
    { x: 84, z: -48, w: 40, d: 30, h: 34 }, // Ч4
    { x: 44, z: -58, w: 36, d: 28, h: 38 }, // Ч5
    { x: 0, z: -46, w: 40, d: 30, h: 42 },  // Ч6 · 13 этажей
  ];

  B.forEach((b) => building(group, b));

  /* ---- слой 1: крыши и связи между ними ---- */
  B.forEach((b) => {
    // оранжевые зацепки по краю крыши
    facadeGrips(group, b.x, b.h + 1.0, b.z - b.d / 2 + 0.5, b.w - 4, 0);
    facadeGrips(group, b.x - b.w / 2 + 0.5, b.h + 1.0, b.z, b.d - 4, Math.PI / 2);
    roofClutter(group, b.x, b.h + 0.3, b.z);
  });

  // маленькие просветы: переправа досками
  bridge(group, v3(20, 26, 0), v3(26, 30, 4), 2.6);
  bridge(group, v3(62, 30, 6), v3(64, 34, 0), 2.4);
  // большой просвет 14 м: длинная переправа с прогибом
  bridge(group, v3(84, 34, -19), v3(84, 34, -33), 2.2);
  bridge(group, v3(64, 34, -46), v3(62, 38, -52), 2.4);
  bridge(group, v3(26, 38, -60), v3(20, 42, -52), 2.6);

  // смертельные промежутки между домами
  gapDanger(group, 23, 0.6, 4);
  gapDanger(group, 84, 0.6, -26, 2.6);
  gapDanger(group, 23, 0.6, -52);

  /* ---- слой 2: леса и бытовые элементы ---- */
  scaffold(group, { x: 21, z: 4, w: 4, d: 8, y0: 20, h: 12 });
  scaffold(group, { x: 63, z: 3, w: 4, d: 9, y0: 24, h: 12 });
  scaffold(group, { x: 84, z: -26, w: 6, d: 6, y0: 28, h: 8 });
  scaffold(group, { x: 63, z: -49, w: 4, d: 9, y0: 30, h: 12 });
  scaffold(group, { x: 21, z: -56, w: 4, d: 8, y0: 34, h: 12 });

  // быт: бельевые верёвки, кондиционеры, антенны
  B.forEach((b, i) => {
    const y = b.h + 2.2;
    pipe(group, v3(b.x - b.w / 2 + 3, y, b.z + b.d / 2 - 1), v3(b.x + b.w / 2 - 3, y, b.z + b.d / 2 - 1), 0.05, MAT.steel);
    if (i % 2 === 0) {
      box(group, b.x + 6, b.h + 1.2, b.z - 6, 1.6, 1.1, 1.0, MAT.concreteDark);
    }
  });

  /* ---- слой 3: техника и огрызки лесов ---- */
  crane(group, 84, -4, 34, 18, 0.5);
  crane(group, 0, -46, 42, 16, -0.6);
  scaffoldStubs(group, 84, 34.3, -48, rnd);
  scaffoldStubs(group, 0, 42.3, -46, rnd);
  scaffoldStubs(group, 44, 30.3, 8, rnd);

  /* ---- игрок в начале маршрута ---- */
  player(group, -12, 26.3, 6);

  /* ---- подписи чанков и слоёв ---- */
  B.forEach((b, i) => {
    const l = label(`Ч${i + 1} · ${Math.round(b.h / 3.1)} эт. · крыша ${b.h} м`, 0xd8dde2, 22);
    l.position.set(b.x, b.h + 8, b.z + b.d / 2 + 2);
    group.add(l);
  });

  const legend = [
    ['1 · КРЫШИ', LAYER.roofs, v3(-34, 30, 26)],
    ['2 · ЛЕСА И БЫТ', LAYER.scaffolding, v3(-34, 24, 38)],
    ['3 · ТЕХНИКА', LAYER.equipment, v3(-34, 60, 10)],
    ['0 · ФАСАДЫ И ПРОМЕЖУТКИ', LAYER.zero, v3(-34, 4, 46)],
  ];
  legend.forEach(([text, color, pos]) => {
    const l = label(text, color, 26);
    l.position.copy(pos);
    group.add(l);
  });

  const title = label('РАЙОН · ЗАПИСАННЫЙ ФОРМАТ · 6 зданий, подъём 26 → 42 м', 0xffffff, 28);
  title.position.set(40, 78, -8);
  scene.add(title);

  /* маршрут base тонкой линией */
  const route = [
    v3(0, 26.6, 0),
    v3(23, 27, 4),
    v3(44, 30.6, 8),
    v3(64, 34.6, 0),
    v3(84, 34.6, -20),
    v3(84, 34.6, -33),
    v3(64, 38.6, -52),
    v3(20, 42.6, -52),
    v3(0, 42.6, -46),
  ];
  const t = tube(route, PAL.orange, 0.16, 0.75);
  if (t) group.add(t);

  scene.add(voidGrid(-1.2, 420));
  scene.userData.focus = v3(40, 30, -20);
  return { group };
}

/* ------------------------------------------------------------------ */
/* Вариант из обсуждения: нить из 10 зданий + свободное окружение      */
/* ------------------------------------------------------------------ */
export function buildHybrid(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const rnd = seeded(20261227);

  const spine = [];
  for (let i = 0; i < 10; i++) {
    const x = i * 38;
    const z = Math.sin(i * 0.9) * 18;
    const h = 24 + i * 2;
    spine.push({ x, z, w: 32, d: 26, h });
    building(group, spine[i]);
    facadeGrips(group, x, h + 1.0, z - 13 + 0.5, 28, 0);
    roofClutter(group, x, h + 0.3, z);
    if (i > 0) {
      const p = spine[i - 1];
      bridge(group, v3(p.x + 16, p.h + 0.6, p.z), v3(x - 16, h + 0.6, z), 2.4);
    }
    if (i % 3 === 1) scaffold(group, { x: x + 18, z: z + 2, w: 4, d: 7, y0: h - 8, h: 10 });
    if (i % 4 === 2) crane(group, x, z, h, 14, 0.4);
  }

  /* свободное окружение: недостроенные коробки вокруг нити */
  for (let i = 0; i < 10; i++) {
    const s = spine[i];
    const count = i % 3 === 1 ? 2 : 1;
    for (let k = 0; k < count; k++) {
      const offX = (rnd() - 0.5) * 44;
      const offZ = (rnd() > 0.5 ? 1 : -1) * (26 + rnd() * 16);
      const h = 16 + Math.floor(rnd() * 5) * 3;
      const bx = s.x + offX;
      const bz = s.z + offZ;
      // недостроенная коробка: бетон без крыши
      box(group, bx, h / 2, bz, 22, h, 20, MAT.concreteDark);
      box(group, bx, h - 0.1, bz, 22, 1.2, 20, MAT.concrete);
      scaffold(group, { x: bx, z: bz, w: 24, d: 22, y0: h - 8, h: 7 });
      if (rnd() > 0.4) {
        crane(group, bx, bz, h + 1, 10, rnd() * 3);
      }
      // связь с нитью
      const link = tube([v3(s.x, s.h + 0.6, s.z), v3(bx, h + 0.6, bz)], PAL.yellow, 0.12, 0.3);
      if (link) group.add(link);
      group.add((() => {
        const m = new THREE.Mesh(
          new THREE.TorusGeometry(2.6, 0.14, 6, 20),
          new THREE.MeshBasicMaterial({ color: PAL.yellow, transparent: true, opacity: 0.9 })
        );
        m.position.set(bx, h + 1.4, bz);
        m.rotation.x = -Math.PI / 2;
        return m;
      })());
    }
  }

  scene.add(voidGrid(-1.2, 520));

  const l1 = label('НИТЬ · 10 зданий · провалидирована', PAL.orange, 28);
  l1.position.set(spine[1].x, spine[1].h + 12, spine[1].z + 16);
  group.add(l1);

  const l2 = label('СВОБОДНОЕ ОКРУЖЕНИЕ · недострой и техника', PAL.yellow, 26);
  l2.position.set(spine[4].x, 52, spine[4].z + 34);
  group.add(l2);

  const title = label('ВАРИАНТ ИЗ ОБСУЖДЕНИЯ · нить + окружение', 0xffffff, 28);
  title.position.set(spine[4].x, 66, spine[4].z);
  scene.add(title);

  scene.userData.focus = v3(spine[5].x, 26, 0);
  return { group };
}
