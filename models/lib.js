// Общие утилиты для 3D-моделей районов.
// Палитра совпадает с CONCEPT.md §9: оранжевый — путь и зацепки,
// красный — опасность, зелёный — арка, жёлтый — предметы и метки,
// пурпурный — финиш. Служебные цвета: голубой — fast-слой, серый — буфер.
import * as THREE from 'three';

export const PAL = {
  orange: 0xff7a1c,
  red: 0xff2d2d,
  green: 0x27d97f,
  yellow: 0xffd23f,
  purple: 0xa44bff,
  fast: 0x7fd4ff,
  buffer: 0x9aa4b0,
  wire: 0x39414c,
  dim: 0x6b7480,
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function std(color, opacity = 1, emissive = 0.25) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.72,
    metalness: 0.08,
    emissive: new THREE.Color(color),
    emissiveIntensity: emissive,
    transparent: opacity < 1,
    opacity,
  });
}

function flat(color, opacity = 1) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: opacity < 1,
    opacity,
  });
}

/* Труба по точкам — основной способ рисовать маршрут. */
export function tube(points, color, radius = 0.6, opacity = 1) {
  if (points.length < 2) return null;
  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.15);
  const geo = new THREE.TubeGeometry(curve, Math.max(12, points.length * 10), radius, 6, false);
  return new THREE.Mesh(geo, flat(color, opacity));
}

/* Плита-платформа. */
export function slab(pos, size, color, opacity = 1, emissive = 0.25) {
  const [w, h, d] = size;
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), std(color, opacity, emissive));
  m.position.set(pos.x, pos.y, pos.z);
  return m;
}

/* Каркас чанка. */
export function wireBox(center, size, color = PAL.wire, opacity = 0.55) {
  const [w, h, d] = size;
  const g = new THREE.BoxGeometry(w, h, d);
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(g),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity })
  );
  edges.position.copy(center);
  return edges;
}

/* Кольцо: арка, точка воссоединения, маркер. */
export function ring(pos, radius, color, opacity = 1, tubeR = 0.7, vertical = true) {
  const geo = new THREE.TorusGeometry(radius, tubeR, 8, 32);
  const m = new THREE.Mesh(geo, flat(color, opacity));
  m.position.copy(pos);
  if (vertical) m.rotation.y = Math.PI / 2;
  else m.rotation.x = -Math.PI / 2;
  return m;
}

/* Текстовая подпись в мире. */
export function label(text, color = 0xffffff, fontSize = 44) {
  const pad = 24;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = `${fontSize}px ui-monospace, Consolas, monospace`;
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + pad * 2;
  const h = fontSize + pad * 2;
  canvas.width = w;
  canvas.height = h;
  const c2 = canvas.getContext('2d');
  c2.font = font;
  c2.fillStyle = 'rgba(10,12,15,0.65)';
  c2.fillRect(0, 0, w, h);
  c2.fillStyle = `#${new THREE.Color(color).getHexString()}`;
  c2.textBaseline = 'middle';
  c2.fillText(text, pad, h / 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })
  );
  const scale = 0.035 * h;
  sprite.scale.set((w / h) * scale, scale, 1);
  return sprite;
}

/* Сетка пустоты (слой 0). */
export function voidGrid(y = -34, size = 520) {
  const grid = new THREE.GridHelper(size, 26, 0x5a2222, 0x2e1616);
  grid.position.y = y;
  grid.userData.ignoreFit = true; // сетка не должна растягивать кадр
  return grid;
}

/* Камера-орбита + рендер-цикл. */
export function createViewer(canvas, opts = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0e1013);
  scene.fog = new THREE.Fog(0x0e1013, 1400, 4200); // туман не должен гасить геометрию в кадре

  const camera = new THREE.PerspectiveCamera(48, 1, 0.5, 4000);

  scene.add(new THREE.AmbientLight(0xffffff, 0.85));
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x191b20, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 2.0);
  key.position.set(140, 260, 90);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x88aaff, 0.8);
  rim.position.set(-180, 90, -140);
  scene.add(rim);

  const tgt = opts.target instanceof THREE.Vector3
    ? opts.target.clone()
    : opts.target
      ? new THREE.Vector3(opts.target.x || 0, opts.target.y || 0, opts.target.z || 0)
      : new THREE.Vector3(0, 70, 0);
  const home = {
    target: tgt,
    dist: opts.dist || 320,
    az: opts.az || 0.7,
    el: opts.el || 0.42,
  };
  const st = { ...home, auto: opts.auto !== false };

  function apply() {
    const x = st.dist * Math.cos(st.el) * Math.sin(st.az);
    const y = st.dist * Math.sin(st.el);
    const z = st.dist * Math.cos(st.el) * Math.cos(st.az);
    camera.position.set(st.target.x + x, st.target.y + y, st.target.z + z);
    camera.lookAt(st.target);
  }

  function resize() {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointerup', (e) => {
    dragging = false;
    try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    st.az -= (e.clientX - lastX) * 0.006;
    st.el = clamp(st.el + (e.clientY - lastY) * 0.005, 0.03, 1.45);
    lastX = e.clientX;
    lastY = e.clientY;
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    st.dist = clamp(st.dist * Math.exp(e.deltaY * 0.0012), 60, 1200);
  }, { passive: false });

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();
  apply();

  let raf = 0;
  function loop() {
    if (st.auto) st.az += 0.0018;
    apply();
    renderer.render(scene, camera);
    raf = requestAnimationFrame(loop);
  }

  return {
    scene,
    camera,
    renderer,
    start() { if (!raf) loop(); },
    setAuto(v) { st.auto = v; },
    isAuto() { return st.auto; },
    reset() {
      st.az = home.az;
      st.el = home.el;
      st.dist = home.dist;
      st.target.copy(home.target);
      apply();
    },
    /* Подогнать камеру под содержимое — сетка пустоты игнорируется. */
    fitScene(padding = 1.25) {
      const box = new THREE.Box3();
      const tmp = new THREE.Box3();
      scene.traverse((o) => {
        if (!o.isMesh && !o.isSprite && !o.isLine) return;
        if (o.userData && o.userData.ignoreFit) return;
        tmp.setFromObject(o);
        if (!tmp.isEmpty()) box.union(tmp);
      });
      if (box.isEmpty()) return;
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const radius = size.length() * 0.5;
      const fov = (camera.fov * Math.PI) / 180;
      st.target.copy(center);
      st.dist = Math.max(80, (radius / Math.sin(fov / 2)) * padding);
      apply();
    },
    stop() { cancelAnimationFrame(raf); raf = 0; },
  };
}

export function v3(x, y, z) {
  return new THREE.Vector3(x, y, z);
}

export function seeded(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
