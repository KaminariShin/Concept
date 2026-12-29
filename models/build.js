// 3D-модели района: чанк — это массив зданий разного размера, а леса стоят НА домах.
// Уровни — типы поверхностей, вплетённые друг в друга:
//   0 — фасады и промежутки (стены, трубы-переходы, уступы) — падение смертельно,
//   1 — крыши (основной путь по крышам разной высоты),
//   2 — леса на фасадах и быт (настилы, перила, сетки, кондиционеры),
//   3 — техника и огрызки лесов (краны, подвесные площадки, обломки).
import * as THREE from 'three';
import { PAL, tube, label, voidGrid, v3, seeded } from './lib.js?v=10';

const MAT = {
  concrete: 0x6d7279,
  concreteDark: 0x53585f,
  roof: 0x858a91,
  roofEdge: 0x9ba1a8,
  glass: 0x33434f,
  steel: 0x8d98a4,
  scaffold: 0x7c8794,
  plank: 0x9c9180,
  beamFast: 0x7fc0e0,
  grip: PAL.orange,
  danger: PAL.red,
  hub: PAL.green,
  free: 0x6f767e,
};

const LEVEL = {
  zero: 0xff6a45,
  roofs: PAL.orange,
  decks: 0x8fd0c8,
  cranes: 0x7fd4ff,
};

function stdMat(color, emissive = 0.3, opacity = 1) {
  const e = typeof emissive === 'number' && isFinite(emissive) ? Math.max(emissive, 0.24) : 0.24;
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
  if (opts.rotX) m.rotation.x = opts.rotX;
  if (opts.rotZ) m.rotation.z = opts.rotZ;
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

/* ---------- дом ---------- */
function building(g, b) {
  box(g, b.x, b.h / 2, b.z, b.w, b.h, b.d, b.tone || MAT.concrete);
  const step = 3.1;
  const n = Math.max(3, Math.floor((b.h - 2) / step));
  for (let i = 1; i <= n; i++) {
    box(g, b.x, i * step, b.z, b.w + 0.22, 0.85, b.d + 0.22, MAT.glass, { emissive: 0.16 });
  }
  // парапет
  const p = 0.9;
  box(g, b.x, b.h + p / 2, b.z - b.d / 2 + 0.35, b.w, p, 0.7, MAT.roofEdge);
  box(g, b.x, b.h + p / 2, b.z + b.d / 2 - 0.35, b.w, p, 0.7, MAT.roofEdge);
  box(g, b.x - b.w / 2 + 0.35, b.h + p / 2, b.z, 0.7, p, b.d, MAT.roofEdge);
  box(g, b.x + b.w / 2 - 0.35, b.h + p / 2, b.z, 0.7, p, b.d, MAT.roofEdge);
  box(g, b.x, b.h + 0.12, b.z, b.w - 0.5, 0.24, b.d - 0.5, MAT.roof);
}

/* ---------- быт на крыше ---------- */
function roofClutter(g, x, y, z, rnd) {
  pipe(g, v3(x + 3, y, z - 3), v3(x + 3, y + 2.4, z - 3), 0.9, MAT.steel);
  box(g, x - 4, y + 0.7, z + 2, 2.2, 1.4, 2.2, MAT.concreteDark);
  pipe(g, v3(x - 5, y, z - 2), v3(x - 5, y + 4.8, z - 2), 0.1, MAT.steel);
  if (rnd() > 0.5) {
    pipe(g, v3(x, y + 1.4, z + 5), v3(x + 10, y + 1.4, z + 5), 0.04, MAT.steel); // бельевая верёвка
  }
}

/* ---------- леса НА здании: приставляются к фасаду ---------- */
function scaffoldOn(g, b, side = 1, levels = 3, deckH = 3.2) {
  const w = 2.6;
  const x = b.x + side * (b.w / 2 + w / 2);
  const d = Math.max(8, b.d * 0.7);
  const y0 = Math.max(4, b.h - levels * deckH - 2);
  const h = levels * deckH + 2;

  // стойки
  [-1, 1].forEach((sx) => {
    [-1, 1].forEach((sz) => {
      pipe(g, v3(x + sx * w * 0.42, y0, b.z + sz * d * 0.42), v3(x + sx * w * 0.42, y0 + h, b.z + sz * d * 0.42), 0.11, MAT.scaffold);
    });
  });

  for (let i = 1; i <= levels; i++) {
    const y = y0 + i * deckH;
    box(g, x, y, b.z, w, 0.14, d, MAT.plank, { emissive: 0.28 });
    // перила со стороны улицы
    pipe(g, v3(x + side * w * 0.42, y + 0.95, b.z - d / 2), v3(x + side * w * 0.42, y + 0.95, b.z + d / 2), 0.06, MAT.scaffold);
    // зацепки по краю настила
    box(g, x + side * w * 0.42, y + 1.1, b.z, 0.16, 0.16, d * 0.9, MAT.grip, { emissive: 0.85 });
  }

  // раскос
  box(g, x + side * (w / 2), y0 + h / 2, b.z, 0.1, Math.hypot(h, d) * 0.85, 0.1, MAT.scaffold, { rotX: Math.atan2(h, d) });

  // сетка на фасаде
  const net = new THREE.Mesh(
    new THREE.PlaneGeometry(d, h),
    new THREE.MeshBasicMaterial({ color: 0x9fb2bd, transparent: true, opacity: 0.09, side: THREE.DoubleSide })
  );
  net.position.set(x + side * (w / 2 + 0.05), y0 + h / 2, b.z);
  net.rotation.y = Math.PI / 2;
  g.add(net);

  return { x, y0, h, d, levels, deckH, side };
}

/* ---------- переправа между крышами ---------- */
function bridge(g, a, b, width = 2.4) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 1) return;
  const mid = a.clone().addScaledVector(dir, 0.5);
  const rotY = Math.atan2(dir.x, dir.z);
  const pitch = Math.atan2(dir.y, Math.hypot(dir.x, dir.z));
  const plank = new THREE.Mesh(new THREE.BoxGeometry(width, 0.2, len), stdMat(MAT.plank, 0.3));
  plank.position.copy(mid);
  plank.rotation.y = rotY;
  plank.rotation.x = -pitch;
  g.add(plank);
  const off = new THREE.Vector3(Math.cos(rotY) * width * 0.5, 0, -Math.sin(rotY) * width * 0.5);
  [-1, 1].forEach((s) => {
    pipe(g, a.clone().addScaledVector(off, s).add(v3(0, 1.0, 0)), b.clone().addScaledVector(off, s).add(v3(0, 1.0, 0)), 0.06, MAT.scaffold);
  });
}

/* ---------- труба-переход между фасадами (уровень 0) ---------- */
function facadeCable(g, a, b, r = 0.16) {
  pipe(g, a, b, r, MAT.steel);
}

/* ---------- уступ на фасаде (уровень 0) ---------- */
function ledge(g, x, y, z, len, rotY = 0) {
  box(g, x, y, z, len, 0.3, 1.1, MAT.roofEdge, { rotY });
  box(g, x, y + 0.35, z, len * 0.9, 0.16, 0.16, MAT.grip, { rotY, emissive: 0.8 });
}

/* ---------- техника ---------- */
function crane(g, x, z, baseY, height = 15, rotY = 0) {
  const grp = new THREE.Group();
  grp.position.set(x, baseY, z);
  grp.rotation.y = rotY;
  pipe(grp, v3(0, 0, 0), v3(0, height, 0), 0.45, MAT.scaffold);
  box(grp, 7, height, 0, 18, 0.85, 1.1, MAT.beamFast, { emissive: 0.4 });
  box(grp, -3.6, height, 0, 7, 1.0, 1.5, MAT.concreteDark);
  pipe(grp, v3(14, height, 0), v3(14, height - 7, 0), 0.05, MAT.steel);
  box(grp, 14, height - 7.6, 0, 3.0, 0.35, 2.2, MAT.plank, { emissive: 0.32 });
  [-1, 1].forEach((s) => pipe(grp, v3(14 + s * 1.3, height - 7.4, 0), v3(14 + s * 1.3, height, 0), 0.045, MAT.steel));
  g.add(grp);
  return grp;
}

function scaffoldStubs(g, x, y, z, rnd) {
  for (let i = 0; i < 3; i++) {
    const px = x + (rnd() - 0.5) * 7;
    const pz = z + (rnd() - 0.5) * 7;
    const hh = 1.4 + rnd() * 3.2;
    pipe(g, v3(px, y, pz), v3(px, y + hh, pz), 0.09, MAT.scaffold);
    if (rnd() > 0.5) box(g, px, y + hh, pz, 3.2, 0.1, 0.14, MAT.steel, { rotY: rnd() * 3 });
  }
}

function gapMarker(g, x, y, z, r = 2.0) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.16, 6, 20), new THREE.MeshBasicMaterial({ color: MAT.danger }));
  m.position.set(x, y, z);
  m.rotation.x = -Math.PI / 2;
  g.add(m);
  return m;
}

function player(g, x, y, z) {
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 1.05, 4, 10), stdMat(0xf2f3f5, 0.55));
  body.position.set(x, y + 0.85, z);
  g.add(body);
  const l = label('игрок', 0xf2f3f5, 18);
  l.position.set(x, y + 2.2, z);
  g.add(l);
}

/* ---------- массив строений в чанке ---------- */
function tryLayout(rnd, count) {
  const placed = [];
  let guard = 0;
  while (placed.length < count && guard < 500) {
    guard++;
    const w = 12 + Math.round(rnd() * 13);
    const d = 12 + Math.round(rnd() * 13);
    const x = (rnd() - 0.5) * 40;
    const z = (rnd() - 0.5) * 40;
    const ok = placed.every(
      (b) => Math.abs(x - b.x) > (w + b.w) / 2 + 1.5 || Math.abs(z - b.z) > (d + b.d) / 2 + 1.5
    );
    if (ok) placed.push({ x, z, w, d });
  }
  return placed;
}

function massif(group, cx, cz, baseH, rnd, tag) {
  const count = 4 + (rnd() > 0.45 ? 1 : 0);
  const layout = tryLayout(rnd, count);
  const bs = layout.map((b, i) => ({
    x: cx + b.x,
    z: cz + b.z,
    w: b.w,
    d: b.d,
    h: baseH + i * 2 + Math.round(rnd() * 6),
    tone: i % 2 ? MAT.concrete : MAT.concreteDark,
  }));

  bs.forEach((b) => building(group, b));

  // уровень 1: крыши и переправы
  const byX = bs.slice().sort((a, b) => a.x - b.x);
  for (let i = 0; i < byX.length - 1; i++) {
    const a = byX[i];
    const b = byX[i + 1];
    const gap = Math.max(0, Math.abs(b.x - a.x) - (a.w + b.w) / 2);
    if (gap <= 12) {
      bridge(group, v3(a.x + a.w / 2 - 0.5, a.h + 0.2, a.z), v3(b.x - b.w / 2 + 0.5, b.h + 0.2, b.z), 2.2);
    }
  }

  bs.forEach((b) => {
    box(group, b.x, b.h + 1.05, b.z - b.d / 2 + 0.35, b.w - 3, 0.18, 0.18, MAT.grip, { emissive: 0.85 });
    roofClutter(group, b.x, b.h + 0.2, b.z, rnd);
  });

  // уровень 0: фасадные уступы и трубы между домами
  bs.forEach((b, i) => {
    const side = i % 2 ? 1 : -1;
    for (let k = 0; k < 2; k++) {
      const y = 6 + k * 7 + Math.round(rnd() * 3);
      if (y < b.h - 2) {
        ledge(group, b.x, y, b.z + side * (b.d / 2 + 0.6), Math.min(6, b.w * 0.4), 0);
      }
    }
  });
  for (let i = 0; i < byX.length - 1; i++) {
    const a = byX[i];
    const b = byX[i + 1];
    const yLow = Math.min(a.h, b.h) - 9;
    facadeCable(
      group,
      v3(a.x + a.w / 2, yLow, a.z + 2),
      v3(b.x - b.w / 2, yLow - 1.5, b.z + 2),
      0.15
    );
    facadeCable(
      group,
      v3(a.x + a.w / 2, yLow - 5, a.z - 3),
      v3(b.x - b.w / 2, yLow - 6.5, b.z - 3),
      0.12
    );
    gapMarker(group, (a.x + a.w / 2 + b.x - b.w / 2) / 2, 0.8, (a.z + b.z) / 2);
  }

  // уровень 2: леса на трёх домах массива
  const tallest = bs.slice().sort((a, b) => b.h - a.h);
  scaffoldOn(group, tallest[0], 1, 3, 3.2);
  if (tallest[1]) scaffoldOn(group, tallest[1], -1, 3, 3.0);
  if (tallest[2]) scaffoldOn(group, tallest[2], 1, 2, 2.8);

  // уровень 3: техника и обломки
  crane(group, tallest[0].x + tallest[0].w / 2 + 6, tallest[0].z, tallest[0].h, 13, 0.4);
  if (tallest[1]) scaffoldStubs(group, tallest[1].x, tallest[1].h + 0.4, tallest[1].z, rnd);

  if (tag) {
    const l = label(`${tag} · массив ${bs.length} домов`, 0xd6dbe0, 20);
    l.position.set(cx, baseH + 26, cz + 24);
    group.add(l);
  }

  return { bs, tallest };
}

/* ------------------------------------------------------------------ */
export function buildRecorded(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const rnd = seeded(90210);

  const spine = [];
  for (let i = 0; i < 6; i++) {
    const cx = i * 58;
    const cz = i % 2 ? 8 : -8;
    const baseH = 18 + i * 4;
    const { tallest } = massif(group, cx, cz, baseH, rnd, `Ч${i + 1}`);
    spine.push(tallest[0]);
  }

  // связи между массивами: крыши, фасады, кабели
  for (let i = 0; i < spine.length - 1; i++) {
    const a = spine[i];
    const b = spine[i + 1];
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    if (dist < 42) {
      bridge(group, v3(a.x + a.w / 2 - 0.4, a.h + 0.2, a.z), v3(b.x - b.w / 2 + 0.4, b.h + 0.2, b.z), 2.2);
    }
    // уровень 0: кабели и трубы между массивами
    facadeCable(group, v3(a.x + a.w / 2, a.h - 11, a.z + 3), v3(b.x - b.w / 2, b.h - 12, b.z + 3), 0.16);
    facadeCable(group, v3(a.x + a.w / 2, a.h - 17, a.z - 4), v3(b.x - b.w / 2, b.h - 18, b.z - 4), 0.12);
    gapMarker(group, (a.x + b.x) / 2, 0.8, (a.z + b.z) / 2, 2.6);
  }

  const lowest = spine.slice().sort((a, b) => a.h - b.h)[0];
  player(group, lowest.x - 3, lowest.h + 0.3, lowest.z + 3);

  // маршрут уровня 1
  const route = spine.map((b) => v3(b.x, b.h + 1.3, b.z));
  const t = tube(route, PAL.orange, 0.14, 0.45);
  if (t) group.add(t);

  scene.add(voidGrid(-1.2, 520));

  const legend = [
    ['1 · КРЫШИ', LEVEL.roofs, v3(-30, 30, 26)],
    ['2 · ЛЕСА НА ДОМАХ', LEVEL.decks, v3(-30, 22, 34)],
    ['3 · ТЕХНИКА', LEVEL.cranes, v3(-30, 52, 18)],
    ['0 · ФАСАДЫ И ПРОМЕЖУТКИ', LEVEL.zero, v3(-30, 6, 40)],
  ];
  legend.forEach(([text, color, pos]) => {
    const l = label(text, color, 24);
    l.position.copy(pos);
    group.add(l);
  });

  const title = label('РАЙОН · 6 ЧАНКОВ-МАССИВОВ · крыши 18 → 42 м', 0xffffff, 26);
  title.position.set(200, 66, -4);
  scene.add(title);

  scene.userData.focus = v3(190, 24, 0);
  return { group };
}

/* ------------------------------------------------------------------ */
export function buildHybrid(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const rnd = seeded(20261227);

  const spine = [];
  for (let i = 0; i < 8; i++) {
    const cx = i * 60;
    const cz = Math.sin(i * 0.8) * 14;
    const baseH = 18 + i * 3;
    const res = massif(group, cx, cz, baseH, rnd, `нить ${i + 1}`);
    spine.push(res.bs[0]);
  }

  // свободное окружение: недострой и отдельные коробки вокруг нити
  for (let i = 0; i < 8; i++) {
    const s = spine[i];
    const n = i % 3 === 1 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const bx = s.x + (rnd() - 0.5) * 50;
      const bz = s.z + (rnd() > 0.5 ? 1 : -1) * (34 + rnd() * 14);
      const h = 12 + Math.floor(rnd() * 6) * 3;
      box(group, bx, h / 2, bz, 20, h, 18, MAT.free);
      box(group, bx, h - 0.2, bz, 20, 1.0, 18, MAT.concreteDark);
      scaffoldOn(group, { x: bx, z: bz, w: 20, d: 18, h }, 1, 2, 3);
      if (rnd() > 0.45) crane(group, bx, bz, h + 1, 9, rnd() * 3);
      const link = tube([v3(s.x, s.h + 0.8, s.z), v3(bx, h + 0.8, bz)], PAL.yellow, 0.11, 0.28);
      if (link) group.add(link);
      const ringM = new THREE.Mesh(
        new THREE.TorusGeometry(2.4, 0.13, 6, 20),
        new THREE.MeshBasicMaterial({ color: PAL.yellow, transparent: true, opacity: 0.9 })
      );
      ringM.position.set(bx, h + 1.2, bz);
      ringM.rotation.x = -Math.PI / 2;
      group.add(ringM);
    }
  }

  scene.add(voidGrid(-1.2, 560));

  const l1 = label('НИТЬ · 8 массивов · провалидирована', PAL.orange, 26);
  l1.position.set(spine[1].x, spine[1].h + 14, spine[1].z + 16);
  group.add(l1);

  const l2 = label('СВОБОДНОЕ ОКРУЖЕНИЕ · недострой, леса, краны', PAL.yellow, 24);
  l2.position.set(spine[4].x, 44, spine[4].z + 30);
  group.add(l2);

  const title = label('ВАРИАНТ ИЗ ОБСУЖДЕНИЯ · нить + окружение', 0xffffff, 26);
  title.position.set(spine[4].x, 60, spine[4].z);
  scene.add(title);

  scene.userData.focus = v3(spine[4].x, 24, 0);
  return { group };
}
