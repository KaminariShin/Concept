// Две 3D-модели района:
//  buildRecorded — по записанному формату (GENERATION.md §3.6–3.7, четыре линии, слои 0–3);
//  buildHybrid   — версия из обсуждения (базовая нить + свободное окружение), в документы НЕ внесена.
import * as THREE from 'three';
import { PAL, tube, slab, wireBox, ring, label, voidGrid, v3, seeded } from './lib.js';

/* ------------------------------------------------------------------ */
/* МОДЕЛЬ 1. Записанный формат                                         */
/*  6 чанков: 4 открытых и 2 коридорных, слои 0–3,                   */
/*  base в слое 2, буфер в слое 1, fast в слое 3, до 3 путей в слое.   */
/* ------------------------------------------------------------------ */
export function buildRecorded(scene) {
  const R = 82;
  const step = 0.62;
  const baseEnds = [];
  const bufferEnds = [];
  const fastEnds = [];
  const centers = [];

  const road = new THREE.Group();
  scene.add(road);

  for (let i = 0; i < 6; i++) {
    const a = 0.55 + i * step;
    const cx = Math.cos(a) * R;
    const cz = Math.sin(a) * R;
    const y0 = i * 16;
    const open = i % 3 !== 2; // каждый третий чанк — коридорный
    const w = open ? 48 : 26;
    const d = open ? 48 : 26;
    const h = open ? 26 : 14;
    centers.push(v3(cx, y0 + h / 2, cz));

    road.add(wireBox(v3(cx, y0 + h / 2, cz), [w, h, d], PAL.wire, open ? 0.5 : 0.4));

    /* --- слой 2: base --- */
    const basePts = [
      v3(cx - w * 0.38, y0 + 12, cz - d * 0.30),
      v3(cx - w * 0.12, y0 + 13, cz + d * 0.10),
      v3(cx + w * 0.12, y0 + 14, cz - d * 0.16),
      v3(cx + w * 0.38, y0 + 15, cz + d * 0.26),
    ];
    const base = tube(basePts, PAL.orange, 0.85);
    if (base) road.add(base);
    baseEnds.push({ start: basePts[0], end: basePts[basePts.length - 1] });

    // второй путь в слое 2 (до трёх путей на слой)
    const baseAlt = basePts.map((p, k) => v3(p.x + 9, p.y - 0.6, p.z - 13 + k * 1.5));
    const baseAltTube = tube(baseAlt, PAL.orange, 0.42, 0.35);
    if (baseAltTube) road.add(baseAltTube);

    // зацепки
    basePts.forEach((p) => {
      const g = slab(v3(p.x, p.y + 1.1, p.z), [1.9, 1.3, 1.9], PAL.orange, 1, 0.75);
      road.add(g);
    });

    /* --- слой 1: буфер (виляет сильнее) --- */
    const bufPts = [
      v3(cx - w * 0.46, y0 + 4.5, cz - d * 0.44),
      v3(cx - w * 0.18, y0 + 4.8, cz + d * 0.34),
      v3(cx + w * 0.06, y0 + 5.1, cz - d * 0.36),
      v3(cx + w * 0.30, y0 + 5.4, cz + d * 0.30),
      v3(cx + w * 0.48, y0 + 5.7, cz - d * 0.10),
    ];
    const buf = tube(bufPts, PAL.buffer, 0.6, 0.85);
    if (buf) road.add(buf);
    bufferEnds.push({ start: bufPts[0], end: bufPts[bufPts.length - 1] });

    // второй путь буфера
    const bufAlt = bufPts.map((p, k) => v3(p.x - 12, p.y - 0.8, p.z + 10 - k));
    const bufAltTube = tube(bufAlt, PAL.buffer, 0.35, 0.32);
    if (bufAltTube) road.add(bufAltTube);

    /* --- слой 3: fast (прямее, выше) --- */
    const fastPts = [
      v3(cx - w * 0.34, y0 + 21, cz - d * 0.22),
      v3(cx + w * 0.02, y0 + 22, cz - d * 0.04),
      v3(cx + w * 0.36, y0 + 23, cz + d * 0.20),
    ];
    const fast = tube(fastPts, PAL.fast, 0.6);
    if (fast) road.add(fast);
    fastEnds.push({ start: fastPts[0], end: fastPts[fastPts.length - 1] });

    // второй путь fast
    const fastAlt = fastPts.map((p, k) => v3(p.x + 11, p.y - 0.5, p.z + 12 + k));
    const fastAltTube = tube(fastAlt, PAL.fast, 0.35, 0.3);
    if (fastAltTube) road.add(fastAltTube);

    /* --- опасность: провал в слой 0 --- */
    if (i === 1 || i === 4) {
      const p = basePts[2];
      const fall = tube([p, v3(p.x, -30, p.z)], PAL.red, 0.35, 0.55);
      if (fall) road.add(fall);
      road.add(ring(v3(p.x, p.y - 0.4, p.z), 2.2, PAL.red, 0.9, 0.25, false));
    }
  }

  /* стыки между чанками */
  for (let i = 0; i < 5; i++) {
    const b = tube([baseEnds[i].end, baseEnds[i + 1].start], PAL.orange, 0.5, 0.7);
    if (b) road.add(b);
    const u = tube([bufferEnds[i].end, bufferEnds[i + 1].start], PAL.buffer, 0.4, 0.6);
    if (u) road.add(u);
    const f = tube([fastEnds[i].end, fastEnds[i + 1].start], PAL.fast, 0.45, 0.75);
    if (f) road.add(f);
  }

  /* арка-хаб в конце района */
  const last = centers[centers.length - 1];
  road.add(ring(v3(last.x, last.y + 16, last.z), 9, PAL.green, 1, 0.8, true));
  const archLabel = label('ХАБ · шансы +10 с', PAL.green, 40);
  archLabel.position.set(last.x, last.y + 30, last.z);
  road.add(archLabel);

  /* пустота */
  scene.add(voidGrid(-32, 560));

  /* подписи слоёв */
  const c0 = centers[0];
  const layerLabels = [
    ['СЛОЙ 3 · FAST', PAL.fast, 24],
    ['СЛОЙ 2 · BASE', PAL.orange, 14],
    ['СЛОЙ 1 · БУФЕР (виляет, свои риски)', PAL.buffer, 4],
    ['СЛОЙ 0 · ПУСТОТА (смертельно)', PAL.red, -26],
  ];
  layerLabels.forEach(([text, color, y]) => {
    const l = label(text, color, 36);
    l.position.set(c0.x - 78, y + 6, c0.z + 40);
    scene.add(l);
  });

  const title = label('РАЙОН ПО ЗАПИСАННОМУ ФОРМАТУ · 6 чанков · слои 0–3', 0xffffff, 40);
  title.position.set(0, 118, -40);
  scene.add(title);

  return { centers };
}

/* ------------------------------------------------------------------ */
/* МОДЕЛЬ 2. Из обсуждения: базовая нить + свободное окружение        */
/*  В документы не внесена — это вариант на посмотреть.               */
/* ------------------------------------------------------------------ */
export function buildHybrid(scene) {
  const R = 96;
  const step = 0.52;
  const nodes = [];
  const group = new THREE.Group();
  scene.add(group);

  /* нить: 10 базовых чанков */
  for (let i = 0; i < 10; i++) {
    const a = -0.45 + i * step;
    const cx = Math.cos(a) * R;
    const cz = Math.sin(a) * R;
    const y0 = i * 13;
    const n = v3(cx + Math.sin(a) * 5, y0 + 11, cz + Math.cos(a) * 5);
    nodes.push(n);

    group.add(wireBox(v3(cx, y0 + 11, cz), [40, 22, 40], PAL.wire, 0.45));
    group.add(slab(v3(n.x, n.y - 1.6, n.z), [14, 1.4, 14], PAL.orange, 1, 0.35));
    group.add(slab(v3(n.x, n.y + 0.2, n.z), [2.4, 1.0, 2.4], PAL.orange, 1, 0.8));

    // точка воссоединения каждые 2 чанка
    if (i % 2 === 0) {
      group.add(ring(v3(n.x, n.y + 2.4, n.z), 4.2, PAL.yellow, 0.9, 0.35, true));
    }
  }

  const spine = tube(nodes, PAL.orange, 1.15);
  if (spine) group.add(spine);

  /* свободное окружение вокруг нити */
  const rnd = seeded(20261227);
  nodes.forEach((n, i) => {
    const a = -0.45 + i * step;
    const tang = v3(Math.cos(a), 0, -Math.sin(a));
    const clusters = [
      v3(n.x + tang.x * 30, n.y + 16, n.z + tang.z * 30),
      v3(n.x - tang.x * 32, n.y - 12, n.z - tang.z * 32),
    ];
    if (i % 3 === 1) {
      clusters.push(v3(n.x - tang.z * 34, n.y + 6, n.z + tang.x * 34));
    }

    clusters.forEach((c) => {
      group.add(slab(c, [3, 1.2, 3], PAL.yellow, 0.9, 0.4));
      const link = tube([n, c], PAL.yellow, 0.28, 0.35);
      if (link) group.add(link);

      const pts = [c];
      const count = 3;
      for (let k = 0; k < count; k++) {
        const p = v3(
          c.x + (rnd() - 0.5) * 26,
          c.y + (rnd() - 0.5) * 9,
          c.z + (rnd() - 0.5) * 26
        );
        pts.push(p);
        group.add(slab(p, [8, 1.3, 8], PAL.yellow, 0.85, 0.3));
      }
      const path = tube(pts, PAL.yellow, 0.36, 0.55);
      if (path) group.add(path);

      // редкий смертельный провал в свободной зоне
      if (rnd() > 0.55) {
        const p = pts[pts.length - 1];
        const fall = tube([p, v3(p.x, -34, p.z)], PAL.red, 0.25, 0.45);
        if (fall) group.add(fall);
      }
    });
  });

  scene.add(voidGrid(-36, 620));

  /* подписи */
  const l1 = label('НИТЬ: 10 базовых чанков · провалидирована', PAL.orange, 40);
  l1.position.set(nodes[1].x - 70, nodes[1].y + 22, nodes[1].z + 40);
  scene.add(l1);

  const l2 = label('СВОБОДНОЕ ОКРУЖЕНИЕ: генерация после нити', PAL.yellow, 38);
  l2.position.set(nodes[3].x + 40, nodes[3].y + 44, nodes[3].z + 40);
  scene.add(l2);

  const l3 = label('точки воссоединения ≤40 м', PAL.yellow, 30);
  l3.position.set(nodes[5].x - 20, nodes[5].y + 26, nodes[5].z + 30);
  scene.add(l3);

  const title = label('ВАРИАНТ ИЗ ОБСУЖДЕНИЯ · нить + свободное окружение', 0xffffff, 40);
  title.position.set(0, 150, -60);
  scene.add(title);

  return { nodes };
}
