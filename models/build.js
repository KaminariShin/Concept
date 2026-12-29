// 3D-модели района из примитивов: крыши, стены, трубы, краны, провалы.
// buildRecorded — записанный формат (GENERATION.md): 6 чанков, слои 0–3.
// buildHybrid   — вариант из обсуждения (нить + свободное окружение), в документы не внесён.
import * as THREE from 'three';
import { PAL, tube, wireBox, ring, label, voidGrid, v3, seeded } from './lib.js?v=6';

/* ---------- материалы ---------- */
const MAT = {
  concrete: 0x3f454e,
  roof: 0x4a525c,
  roofLow: 0x363d45,
  wall: 0x565e69,
  glass: 0x2b3a48,
  steel: 0x707b88,
  beam: 0x8b9db0,
  grip: PAL.orange,
  danger: PAL.red,
  hub: PAL.green,
};

function stdMat(color, emissive = 0.35, opacity = 1) {
  // ВАЖНО: undefined из opts не должен превращаться в NaN —
  // иначе emissiveIntensity = NaN и геометрия рисуется чёрной.
  const e = typeof emissive === 'number' && isFinite(emissive) ? Math.max(emissive, 0.35) : 0.35;
  const o = typeof opacity === 'number' && isFinite(opacity) ? opacity : 1;
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.8,
    metalness: 0.1,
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
  g.add(m);
  return m;
}

/* крыша: topY — верхняя плоскость */
function roof(g, cx, topY, cz, w, d, color = MAT.roof) {
  return box(g, cx, topY - 0.6, cz, w, 1.2, d, color);
}

/* стена: baseY — низ */
function wall(g, cx, baseY, cz, len, h, rotY = 0, color = MAT.wall) {
  return box(g, cx, baseY + h / 2, cz, len, h, 0.7, color, { rotY });
}

/* оранжевая зацепка по краю */
function grip(g, cx, y, cz, len, rotY = 0) {
  return box(g, cx, y + 0.18, cz, len, 0.36, 0.36, MAT.grip, { rotY, emissive: 0.75 });
}

/* цилиндр между точками (трубы, тросы, мачты) */
function pipe(g, a, b, r, color = MAT.steel, opacity = 1) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(r, r, len, 8);
  const m = new THREE.Mesh(geo, stdMat(color, 0.15, opacity));
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  g.add(m);
  return m;
}

/* кран: мачта, стрела, трос, крюк */
function crane(g, x, baseY, z, height = 18, rotY = 0) {
  const grp = new THREE.Group();
  grp.position.set(x, baseY, z);
  grp.rotation.y = rotY;
  // мачта
  pipe(grp, v3(0, 0, 0), v3(0, height, 0), 0.55, MAT.steel);
  // стрела
  box(grp, 7, height, 0, 18, 0.9, 1.3, MAT.beam, { emissive: 0.2 });
  box(grp, -4, height, 0, 8, 1.2, 1.6, MAT.concrete);
  // трос и крюк
  pipe(grp, v3(14, height, 0), v3(14, height - 7, 0), 0.08, MAT.steel);
  box(grp, 14, height - 7.4, 0, 1.2, 1.0, 1.2, MAT.grip, { emissive: 0.7 });
  g.add(grp);
  return grp;
}

/* вентиляция: труба с красным кольцом (пар) */
function vent(g, x, y, z) {
  pipe(g, v3(x, y, z), v3(x, y + 2.4, z), 0.9, MAT.steel);
  const r = ring(v3(x, y + 2.6, z), 1.3, MAT.danger, 0.9, 0.18, false);
  g.add(r);
}

/* игрок для масштаба */
function player(g, x, y, z) {
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.35, 1.1, 4, 10),
    stdMat(0xe8e9ec, 0.35)
  );
  body.position.set(x, y + 0.9, z);
  g.add(body);
  const l = label('игрок', 0xe8e9ec, 26);
  l.position.set(x, y + 2.6, z);
  g.add(l);
}

/* ---------- открытый чанк ---------- */
function chunkOpen(g, baseY) {
  // основной путь: две крыши с провалом
  roof(g, -13, baseY, -7, 20, 16, MAT.roof);
  roof(g, 8, baseY + 2, 3, 22, 18, MAT.roof);

  // стены для wall-run и угла
  wall(g, -5, baseY - 1, 13, 28, 9, 0, MAT.wall);
  grip(g, -5, baseY + 8.2, 13, 26, 0);
  wall(g, 11, baseY + 1, -8, 16, 8, Math.PI / 2, MAT.wall);
  grip(g, 11, baseY + 9.2, -8, 14, Math.PI / 2);

  // зацепки на краю провала
  grip(g, -3.2, baseY, -2, 3.4, Math.PI / 2);
  grip(g, -3.2, baseY, 3, 3.4, Math.PI / 2);
  grip(g, 0.4, baseY + 2, 9, 3.4, 0);

  // трубы через провал
  pipe(g, v3(-3, baseY + 1.4, -5), v3(1, baseY + 2.2, 6), 0.32, MAT.steel);
  pipe(g, v3(-3, baseY + 2.0, -1), v3(1, baseY + 2.6, 8), 0.28, MAT.steel);

  // буферный слой: крыши ниже и с провалом между ними
  roof(g, -8, baseY - 7, -10, 24, 18, MAT.roofLow);
  roof(g, 12, baseY - 6, 5, 16, 14, MAT.roofLow);
  const v = ring(v3(2, baseY - 6.6, -3), 2.4, MAT.danger, 0.85, 0.22, false);
  g.add(v);

  // fast-слой: узкие балки над пустотой
  box(g, -6, baseY + 9.5, -3, 24, 0.7, 1.6, MAT.beam, { emissive: 0.25 });
  box(g, 8, baseY + 10.2, 6, 18, 0.7, 1.4, MAT.beam, { emissive: 0.25 });
  pipe(g, v3(-16, baseY + 9.5, -3), v3(-16, baseY - 6, -3), 0.25, MAT.steel);
  pipe(g, v3(14, baseY + 10.2, 6), v3(14, baseY - 6, 6), 0.25, MAT.steel);

  // вентиляция и кран
  vent(g, 14, baseY + 2, 10);
  crane(g, -18, baseY - 1, 14, 16, -0.4);

  // линия base тонкой подсветкой поверх крыш
  const line = tube(
    [v3(-20, baseY + 0.5, -12), v3(-8, baseY + 0.6, -2), v3(2, baseY + 2.4, 4), v3(16, baseY + 2.5, 8)],
    PAL.orange,
    0.16,
    0.9
  );
  if (line) g.add(line);
}

/* ---------- коридорный чанк ---------- */
function chunkCorridor(g, baseY) {
  // пол и потолок
  roof(g, 0, baseY, 0, 26, 26, MAT.concrete);
  box(g, 0, baseY + 6.2, 0, 26, 1.0, 26, MAT.concrete);

  // боковые стены с проёмами
  wall(g, 0, baseY, -12.6, 26, 6, 0, MAT.wall);
  wall(g, 0, baseY, 12.6, 10, 6, 0, MAT.wall);
  wall(g, 9, baseY, 12.6, 8, 6, 0, MAT.wall);
  wall(g, -12.6, baseY, 0, 26, 6, Math.PI / 2, MAT.glass);
  wall(g, 12.6, baseY, 0, 26, 6, Math.PI / 2, MAT.glass);

  // перегородка с проёмом
  wall(g, 0, baseY, -6, 8, 6, 0, MAT.wall);
  wall(g, 0, baseY, 7, 10, 6, 0, MAT.wall);
  grip(g, 0, baseY + 5.9, -6, 7, 0);
  grip(g, 0, baseY + 5.9, 7, 9, 0);

  // ступени
  for (let k = 0; k < 4; k++) {
    box(g, 8 - k * 1.4, baseY + 0.3 + k * 0.55, 2, 3.2, 0.6, 5, MAT.concrete);
  }

  // короб вентиляции под потолком
  box(g, -5, baseY + 5.2, 4, 3.2, 1.6, 12, MAT.steel, { emissive: 0.18 });

  // труба вдоль стены
  pipe(g, v3(-10, baseY + 4.4, -10), v3(-10, baseY + 4.4, 10), 0.4, MAT.steel);

  const line = tube([v3(-11, baseY + 0.5, 9), v3(0, baseY + 0.6, 0), v3(10, baseY + 0.6, -9)], PAL.orange, 0.15, 0.9);
  if (line) g.add(line);
}

/* ---------- сборка района по записанному формату ---------- */
export function buildRecorded(scene) {
  const group = new THREE.Group();
  scene.add(group);

  const R = 84;
  const step = 0.62;
  const chunkH = 26;
  const entries = [];

  for (let i = 0; i < 6; i++) {
    const a = 0.55 + i * step;
    const cx = Math.cos(a) * R;
    const cz = Math.sin(a) * R;
    const y0 = i * 17;
    const open = i % 3 !== 2;

    const g = new THREE.Group();
    g.position.set(cx, y0, cz);
    g.rotation.y = -a;
    group.add(g);

    if (open) chunkOpen(g, 12);
    else chunkCorridor(g, 10);

    // игрок для масштаба — на первой крыше
    if (i === 0) player(g, -18, 12, -10);

    // каркас чанка
    g.add(wireBox(v3(0, chunkH / 2, 0), [open ? 48 : 28, chunkH, open ? 48 : 28], PAL.wire, 0.28));

    entries.push(v3(cx, y0 + (open ? 12 : 10), cz));

    // арка-хаб в конце
    if (i === 5) {
      const arch = ring(v3(0, 30, 0), 8, PAL.green, 1, 0.7, true);
      g.add(arch);
      const l = label('ХАБ · +10 с за шанс', PAL.green, 34);
      l.position.set(0, 40, 0);
      g.add(l);
    }
  }

  // стыки между чанками — тонкая линия, чтобы читалась непрерывность
  for (let i = 0; i < 5; i++) {
    const t = tube([entries[i], entries[i + 1]], PAL.orange, 0.22, 0.55);
    if (t) group.add(t);
  }

  scene.add(voidGrid(-26, 640));

  // подписи слоёв над первым чанком
  const c0 = v3(Math.cos(0.55) * R, 0, Math.sin(0.55) * R);
  const layers = [
    ['СЛОЙ 3 · FAST (балки над пустотой)', PAL.fast, 26],
    ['СЛОЙ 2 · BASE (крыши, стены, зацепки)', PAL.orange, 16],
    ['СЛОЙ 1 · БУФЕР (нижние крыши, свои провалы)', PAL.buffer, 2],
    ['СЛОЙ 0 · ПУСТОТА', PAL.red, -24],
  ];
  layers.forEach(([text, color, y]) => {
    const l = label(text, color, 32);
    l.position.set(c0.x - 62, y + 8, c0.z + 34);
    scene.add(l);
  });

  const title = label('РАЙОН ПО ЗАПИСАННОМУ ФОРМАТУ · 6 чанков', 0xffffff, 36);
  title.position.set(0, 118, -30);
  scene.add(title);

  return { group };
}

/* ---------- вариант из обсуждения ---------- */
export function buildHybrid(scene) {
  const group = new THREE.Group();
  scene.add(group);

  const R = 96;
  const step = 0.52;
  const nodes = [];
  const rnd = seeded(20261227);

  for (let i = 0; i < 10; i++) {
    const a = -0.45 + i * step;
    const cx = Math.cos(a) * R;
    const cz = Math.sin(a) * R;
    const y0 = i * 14;
    const baseY = y0 + 12;
    const g = new THREE.Group();
    g.position.set(cx, y0, cz);
    g.rotation.y = -a;
    group.add(g);

    // нить: крыша, стена, зацепки
    roof(g, 0, baseY, 0, 20, 16, MAT.roof);
    wall(g, 0, baseY, -8, 20, 7, 0, MAT.wall);
    grip(g, 0, baseY + 6.4, -8, 18, 0);
    grip(g, -9.4, baseY, 0, 4, Math.PI / 2);

    if (i % 3 === 0) crane(g, 12, baseY, -10, 14, 0.5);
    if (i % 4 === 1) vent(g, -12, baseY, 8);

    nodes.push(v3(cx, baseY, cz));

    // свободное окружение: крыши выше и ниже, с провалами
    const clusters = [
      { dx: 26, dy: 12, dz: 18 },
      { dx: -28, dy: -8, dz: -16 },
    ];
    if (i % 3 === 1) clusters.push({ dx: -18, dy: 6, dz: 30 });

    clusters.forEach((c) => {
      const ty = baseY + c.dy;
      roof(g, c.dx, ty, c.dz, 14, 12, MAT.roofLow);
      grip(g, c.dx - 6, ty, c.dz, 3, Math.PI / 2);
      if (rnd() > 0.5) wall(g, c.dx, ty, c.dz + 6, 10, 5, 0, MAT.wall);
      // редкий провал в свободной зоне
      if (rnd() > 0.55) {
        g.add(ring(v3(c.dx + 4, ty - 1, c.dz - 4), 2, MAT.danger, 0.8, 0.2, false));
      }
      // связь с нитью помечается кольцом на крыше нити
      const link = tube([v3(0, baseY + 1, 0), v3(c.dx, ty + 1, c.dz)], PAL.yellow, 0.16, 0.35);
      if (link) g.add(link);
    });

    if (i % 2 === 0) {
      const r = ring(v3(0, baseY + 2.4, 0), 4.2, PAL.yellow, 0.95, 0.3, true);
      g.add(r);
    }
  }

  scene.add(voidGrid(-30, 700));

  const l1 = label('НИТЬ · 10 базовых чанков · провалидирована', PAL.orange, 34);
  l1.position.set(nodes[1].x - 50, nodes[1].y + 18, nodes[1].z + 30);
  scene.add(l1);

  const l2 = label('СВОБОДНОЕ ОКРУЖЕНИЕ · генерируется после нити', PAL.yellow, 32);
  l2.position.set(nodes[4].x + 20, nodes[4].y + 34, nodes[4].z + 24);
  scene.add(l2);

  const l3 = label('кольца · воссоединение ≤40 м', PAL.yellow, 26);
  l3.position.set(nodes[6].x - 30, nodes[6].y + 20, nodes[6].z + 26);
  scene.add(l3);

  const title = label('ВАРИАНТ ИЗ ОБСУЖДЕНИЯ · нить + окружение', 0xffffff, 36);
  title.position.set(0, 152, -40);
  scene.add(title);

  return { group };
}
