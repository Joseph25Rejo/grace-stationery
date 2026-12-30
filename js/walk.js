// The walk: a small shop built in three.js, driven by one number.
// Scroll sets t (0 = street, 1 = counter). The camera, shutter, doors,
// machines and captions all read that same t, so scrolling up rewinds it.
import * as THREE from 'three';
import { RoundedBoxGeometry } from '../vendor/RoundedBoxGeometry.js';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

const hero = document.getElementById('walk');
const stage = hero.querySelector('.stage');
const canvas = stage.querySelector('canvas');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

const C = {
  maroon: '#7D0620', ink: '#34506B', cream: '#FBF7F0', yellow: '#FFD84D',
  pink: '#FF8FB0', sky: '#DCEEFF', butter: '#FFF1C2', kraft: '#C9A57A',
  wood: '#A9714B', leaf: '#5E8C6A', blue: '#6FA4D6', white: '#FFFFFF'
};

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const span = (t, a, b) => clamp((t - a) / (b - a));
const smooth = x => x * x * (3 - 2 * x);

// Seeded so the shelves are stocked the same way on every visit.
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = list => list[Math.floor(rand() * list.length)];

/* ---------- renderer ---------- */

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  window.noWalk();
  throw e;
}
const small = Math.min(innerWidth, innerHeight) < 700;
renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 1.75));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 80);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;

/* ---------- materials and helpers ---------- */

const mats = new Map();
function mat(color, rough = 0.78, metal = 0) {
  const key = color + rough + metal;
  if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
  return mats.get(key);
}
const glow = color => new THREE.MeshBasicMaterial({ color });

const geos = new Map();
function cached(key, make) {
  if (!geos.has(key)) geos.set(key, make());
  return geos.get(key);
}
const boxGeo = (w, h, d, r) => cached(`b${w},${h},${d},${r}`, () =>
  r ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d));
const cylGeo = (rt, rb, h, s = 20) => cached(`c${rt},${rb},${h},${s}`, () => new THREE.CylinderGeometry(rt, rb, h, s));
const ballGeo = r => cached(`s${r}`, () => new THREE.SphereGeometry(r, 20, 14));

function mesh(parent, geo, material, x, y, z) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
const box = (p, w, h, d, color, x, y, z, r = 0) => mesh(p, boxGeo(w, h, d, r), typeof color === 'string' ? mat(color) : color, x, y, z);
const cyl = (p, rt, rb, h, color, x, y, z, s) => mesh(p, cylGeo(rt, rb, h, s), typeof color === 'string' ? mat(color) : color, x, y, z);
const ball = (p, r, color, x, y, z) => mesh(p, ballGeo(r), typeof color === 'string' ? mat(color) : color, x, y, z);

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}
function plane(parent, w, h, tex, x, y, z, opts = {}) {
  const material = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, ...opts });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function label(text, { w = 640, h = 160, bg = C.cream, fg = C.ink, font = '700 70px Fraunces', radius = 30 } = {}) {
  return canvasTexture(w, h, g => {
    g.fillStyle = bg;
    g.beginPath(); g.roundRect(0, 0, w, h, radius); g.fill();
    g.fillStyle = fg;
    g.font = font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 4, w - 40);
  });
}

// Soft round blob used for lamp halos and the light spilling onto the road.
const haloTex = canvasTexture(256, 256, g => {
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0, 'rgba(255,214,150,1)');
  grd.addColorStop(0.45, 'rgba(255,196,120,.35)');
  grd.addColorStop(1, 'rgba(255,196,120,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
});
const additive = { blending: THREE.AdditiveBlending, depthWrite: false };

/* ---------- products ---------- */

const bright = [C.maroon, C.ink, C.yellow, C.pink, C.blue, C.leaf, C.butter, C.white];

const makers = {
  books(g, x, y, w) {
    for (let at = x; at < x + w - 0.08;) {
      const t = 0.035 + rand() * 0.04, h = 0.24 + rand() * 0.13;
      box(g, t, h, 0.24, pick(bright), at + t / 2, y + h / 2, 0);
      box(g, t + 0.002, 0.02, 0.242, C.cream, at + t / 2, y + h * 0.75, 0);
      at += t + 0.006;
    }
  },
  penCups(g, x, y, w) {
    for (let at = x + 0.1; at < x + w - 0.08; at += 0.26) {
      cyl(g, 0.07, 0.06, 0.15, pick(bright), at, y + 0.075, 0.02);
      for (let i = 0; i < 6; i++) {
        const pen = cyl(g, 0.008, 0.008, 0.2, pick(bright), at + (rand() - 0.5) * 0.08, y + 0.2, 0.02 + (rand() - 0.5) * 0.06, 6);
        pen.rotation.z = (rand() - 0.5) * 0.35;
      }
    }
  },
  notebooks(g, x, y, w) {
    for (let at = x + 0.13; at < x + w - 0.11; at += 0.3) {
      const n = 3 + Math.floor(rand() * 4);
      for (let i = 0; i < n; i++) {
        box(g, 0.22, 0.035, 0.28, pick(bright), at + (rand() - 0.5) * 0.02, y + 0.02 + i * 0.037, 0, 0.008);
      }
    }
  },
  bags(g, x, y, w) {
    for (let at = x + 0.2; at < x + w - 0.16; at += 0.46) {
      const c = pick([C.blue, C.pink, C.maroon, C.leaf, C.yellow]);
      box(g, 0.34, 0.38, 0.2, c, at, y + 0.19, 0, 0.09);
      box(g, 0.24, 0.17, 0.05, C.cream, at, y + 0.12, 0.11, 0.025);
      const strap = mesh(g, cached('strap', () => new THREE.TorusGeometry(0.07, 0.012, 8, 20, Math.PI)), mat(C.ink), at, y + 0.38, 0);
      strap.rotation.z = 0;
    }
  },
  files(g, x, y, w) {
    for (let at = x + 0.05; at < x + w - 0.06; at += 0.085) {
      const c = pick([C.ink, C.ink, C.maroon, C.kraft, C.blue]);
      box(g, 0.07, 0.36, 0.26, c, at, y + 0.18, 0, 0.006);
      box(g, 0.045, 0.1, 0.004, C.cream, at, y + 0.24, 0.132);
      if (rand() < 0.12) at += 0.1;
    }
  },
  reams(g, x, y, w) {
    for (let at = x + 0.18; at < x + w - 0.16; at += 0.38) {
      const n = 1 + Math.floor(rand() * 4);
      for (let i = 0; i < n; i++) {
        box(g, 0.32, 0.075, 0.27, C.white, at, y + 0.04 + i * 0.078, 0, 0.008);
        box(g, 0.1, 0.077, 0.272, pick([C.blue, C.maroon, C.yellow]), at, y + 0.04 + i * 0.078, 0);
      }
    }
  },
  paints(g, x, y, w) {
    const hues = ['#D7263D', '#F46036', '#FFD84D', '#5E8C6A', '#2E86AB', '#34506B', '#8E5AA8', '#FF8FB0'];
    let i = 0;
    for (let at = x + 0.06; at < x + w - 0.04; at += 0.105, i++) {
      const c = hues[i % hues.length];
      cyl(g, 0.042, 0.042, 0.12, c, at, y + 0.06, 0.05);
      cyl(g, 0.022, 0.022, 0.035, C.white, at, y + 0.138, 0.05);
      cyl(g, 0.043, 0.043, 0.04, C.cream, at, y + 0.06, 0.05);
    }
  },
  rolls(g, x, y, w) {
    for (let at = x + 0.07; at < x + w - 0.06; at += 0.13) {
      const h = 0.34 + rand() * 0.1;
      const tube = cyl(g, 0.045, 0.045, h, pick(bright), at, y + h / 2, 0);
      tube.rotation.z = (rand() - 0.5) * 0.1;
    }
  },
  gifts(g, x, y, w) {
    for (let at = x + 0.16; at < x + w - 0.14; at += 0.34) {
      const s = 0.18 + rand() * 0.1;
      const c = pick([C.pink, C.maroon, C.yellow, C.blue, C.cream]);
      const ribbon = c === C.maroon ? C.yellow : C.maroon;
      box(g, s, s, s, c, at, y + s / 2, 0, 0.012);
      box(g, s * 0.14, s + 0.004, s + 0.004, ribbon, at, y + s / 2, 0);
      box(g, s + 0.004, s * 0.14, s + 0.004, ribbon, at, y + s / 2, 0);
      ball(g, s * 0.1, ribbon, at - s * 0.09, y + s + 0.015, 0);
      ball(g, s * 0.1, ribbon, at + s * 0.09, y + s + 0.015, 0);
    }
  },
  novelties(g, x, y, w) {
    for (let at = x + 0.14; at < x + w - 0.12; at += 0.27) {
      if (rand() < 0.5) {
        // snow globe
        cyl(g, 0.07, 0.085, 0.06, C.maroon, at, y + 0.03, 0);
        ball(g, 0.085, mat(C.sky, 0.05, 0.3), at, y + 0.13, 0);
      } else {
        // little potted plant
        cyl(g, 0.065, 0.045, 0.1, C.kraft, at, y + 0.05, 0);
        for (let i = 0; i < 6; i++) ball(g, 0.038, C.leaf, at + (rand() - 0.5) * 0.09, y + 0.13 + rand() * 0.07, (rand() - 0.5) * 0.08);
      }
    }
  },
  toys(g, x, y, w) {
    let i = Math.floor(rand() * 4);
    for (let at = x + 0.2; at < x + w - 0.16; at += 0.4, i++) {
      const kind = i % 4;
      if (kind === 0) {
        // teddy
        ball(g, 0.11, C.kraft, at, y + 0.11, 0);
        ball(g, 0.085, C.kraft, at, y + 0.27, 0.01);
        ball(g, 0.033, C.kraft, at - 0.065, y + 0.34, 0);
        ball(g, 0.033, C.kraft, at + 0.065, y + 0.34, 0);
        ball(g, 0.034, C.butter, at, y + 0.25, 0.082);
        ball(g, 0.011, C.ink, at - 0.03, y + 0.29, 0.087);
        ball(g, 0.011, C.ink, at + 0.03, y + 0.29, 0.087);
        ball(g, 0.012, C.ink, at, y + 0.262, 0.115);
      } else if (kind === 1) {
        // toy car
        box(g, 0.3, 0.09, 0.15, C.maroon, at, y + 0.09, 0, 0.035);
        box(g, 0.15, 0.08, 0.13, C.sky, at - 0.02, y + 0.165, 0, 0.03);
        for (const dx of [-0.09, 0.09]) {
          const wheel = cyl(g, 0.045, 0.045, 0.17, C.ink, at + dx, y + 0.045, 0);
          wheel.rotation.x = Math.PI / 2;
        }
      } else if (kind === 2) {
        ball(g, 0.13, C.yellow, at, y + 0.13, 0);
        const band = mesh(g, cached('band', () => new THREE.TorusGeometry(0.128, 0.014, 8, 32)), mat(C.maroon), at, y + 0.13, 0);
        band.rotation.x = 1.2;
      } else {
        // building blocks
        box(g, 0.12, 0.12, 0.12, C.pink, at - 0.065, y + 0.06, 0, 0.012);
        box(g, 0.12, 0.12, 0.12, C.blue, at + 0.065, y + 0.06, 0, 0.012);
        box(g, 0.12, 0.12, 0.12, C.leaf, at, y + 0.18, 0, 0.012).rotation.y = 0.5;
      }
    }
  }
};

/* ---------- the building ---------- */

const world = new THREE.Group();   // never moves: merged into a few draw calls
const live = new THREE.Group();    // shutter, doors, machines, lamps
scene.add(world, live);

const HALF = 3.7;      // half width of the shop
const BACK = -16.4;    // back wall
const CEIL = 3.6;

function tiles(a, b, size, repeatX, repeatY) {
  const tex = canvasTexture(size, size, g => {
    const n = 4, s = size / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      g.fillStyle = (i + j) % 2 ? a : b;
      g.fillRect(i * s, j * s, s, s);
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 });
}

function buildStreet() {
  scene.background = canvasTexture(8, 512, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#141D33');
    sky.addColorStop(0.45, '#34506B');
    sky.addColorStop(0.62, '#A8627A');
    sky.addColorStop(0.75, '#E7A67E');
    sky.addColorStop(1, '#E7A67E');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
  });

  // road and pavement
  box(world, 60, 0.1, 22, '#2B2E3A', 0, -0.11, 12);
  box(world, 14, 0.1, 2.6, tiles('#8C7F78', '#958880', 256, 14, 2.6), 0, -0.05, 1.3);
  box(world, 14, 0.12, 0.2, '#C9BBAA', 0, -0.05, 2.7);
  for (let x = -18; x < 19; x += 3) box(world, 1.4, 0.01, 0.14, '#C8B45A', x, -0.055, 6.4);

  // Padma Building: two piers, the upper floor and a parapet
  const wall = '#B98F7C';
  for (const s of [-1, 1]) {
    box(world, 1.5, 3.1, 0.4, wall, s * 3.55, 1.55, 0);
    box(world, 1.62, 0.3, 0.5, '#6E4F4A', s * 3.55, 0.15, 0);
  }
  box(world, 8.6, 3.9, 0.4, wall, 0, 5.05, -0.08);
  box(world, 8.9, 0.22, 0.7, '#E9D9C4', 0, 7.05, 0);
  for (const x of [-2.6, 0, 2.6]) {
    box(world, 1.3, 1.0, 0.06, '#E9D9C4', x, 6.3, 0.13);
    box(world, 1.12, 0.84, 0.04, glow(x === 0 ? '#FFD79A' : '#4A5678'), x, 6.3, 0.17);
    box(world, 0.05, 0.84, 0.03, '#E9D9C4', x, 6.3, 0.2);
  }

  // neighbours, kept dim so the shop reads first
  for (const [x, w, h, c] of [[-6.6, 4.4, 5.6, '#4F5070'], [6.7, 4.6, 6.4, '#5B4A66'], [-11.2, 4.6, 4.4, '#3C3F5C'], [11.6, 5, 4.8, '#3A3D58']]) {
    box(world, w, h, 0.4, c, x, h / 2, -0.4);
    box(world, w * 0.6, 2.1, 0.05, '#2A2C40', x, 1.05, -0.18);
    for (let k = -1; k <= 1; k += 2) box(world, 0.8, 0.9, 0.05, glow(rand() < 0.4 ? '#C99A6B' : '#2D3450'), x + k * w * 0.22, h - 1.2, -0.18);
  }

  // street lamp and two planters
  cyl(world, 0.05, 0.07, 3.6, '#222636', -5.2, 1.8, 2.1);
  ball(world, 0.17, glow('#FFE2A8'), -5.2, 3.7, 2.1);
  plane(live, 2.2, 2.2, haloTex, -5.2, 3.7, 2.2, additive);
  for (const x of [-3.45, 3.45]) {
    cyl(world, 0.26, 0.19, 0.46, C.maroon, x, 0.23, 0.62);
    for (let i = 0; i < 22; i++) ball(world, 0.11, C.leaf, x + (rand() - 0.5) * 0.4, 0.55 + rand() * 0.45, 0.62 + (rand() - 0.5) * 0.3);
  }

  const spill = plane(live, 7, 4.5, haloTex, 0, 0.012, 1.1, { ...additive, opacity: 0.42 });
  spill.rotation.x = -Math.PI / 2;
}

function buildSignboard(banner) {
  // the shop's real banner, framed and lit from above
  box(world, 5.9, 2.78, 0.14, '#3A0410', 0, 4.55, 0.18, 0.04);
  banner.colorSpace = THREE.SRGBColorSpace;
  banner.anisotropy = renderer.capabilities.getMaxAnisotropy();
  plane(live, 5.72, 5.72 / (1950 / 900), banner, 0, 4.55, 0.26);
  for (const x of [-2, 0, 2]) {
    box(world, 0.05, 0.05, 0.5, '#222636', x, 6.02, 0.3);
    box(world, 0.36, 0.09, 0.14, '#222636', x, 5.99, 0.55, 0.03);
    plane(live, 1.9, 1.3, haloTex, x, 5.75, 0.3, { ...additive, opacity: 0.22 });
  }
}

let shutter, doors, openSign;

function buildEntrance() {
  box(world, 5.8, 0.34, 0.46, '#4A2B33', 0, 3.05, 0.06, 0.04);   // shutter housing
  for (const x of [-2.86, 2.86]) box(world, 0.12, 2.9, 0.3, '#4A2B33', x, 1.45, 0.05);

  const slats = canvasTexture(64, 512, (g, w, h) => {
    for (let y = 0; y < h; y += 32) {
      const grd = g.createLinearGradient(0, y, 0, y + 32);
      grd.addColorStop(0, '#9AA4B5'); grd.addColorStop(0.5, '#6C778B'); grd.addColorStop(1, '#4A5366');
      g.fillStyle = grd;
      g.fillRect(0, y, w, 32);
    }
  });
  shutter = new THREE.Group();
  const sheet = mesh(shutter, new THREE.BoxGeometry(5.6, 2.9, 0.05), new THREE.MeshStandardMaterial({ map: slats, roughness: 0.45, metalness: 0.4 }), 0, -1.45, 0);
  box(shutter, 5.6, 0.1, 0.1, '#333B4D', 0, -2.9, 0);
  box(shutter, 0.5, 0.05, 0.06, C.yellow, 0, -2.78, 0.07);
  sheet.receiveShadow = false;
  shutter.position.set(0, 2.9, 0.16);
  live.add(shutter);

  // two fixed glass panes and two doors hinged outward-in
  const glass = new THREE.MeshPhysicalMaterial({ color: '#CFE6FF', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.12, depthWrite: false });
  const frame = mat('#C79A55', 0.35, 0.75);
  const pane = (parent, w, x) => {
    const p = mesh(parent, new THREE.BoxGeometry(w, 2.72, 0.02), glass, x, 1.38, 0);
    p.castShadow = false;
    for (const dx of [-w / 2, w / 2]) box(parent, 0.055, 2.8, 0.06, frame, x + dx, 1.4, 0);
    for (const y of [0.04, 2.76]) box(parent, w, 0.08, 0.06, frame, x, y, 0);
  };
  pane(live, 1.3, -2.15);
  pane(live, 1.3, 2.15);
  doors = [-1, 1].map(side => {
    const hinge = new THREE.Group();
    hinge.position.set(side * 1.48, 0, 0);
    pane(hinge, 1.45, -side * 0.74);
    box(hinge, 0.04, 0.5, 0.08, frame, -side * 1.34, 1.25, 0.05);
    live.add(hinge);
    return hinge;
  });

  const open = isOpenNow();
  openSign = plane(doors[1], 0.62, 0.22, label(open ? 'OPEN' : 'CLOSED', {
    w: 310, h: 110, font: '700 64px "DM Sans"', bg: open ? C.yellow : C.maroon, fg: open ? C.ink : C.white, radius: 55
  }), -0.74, 1.75, 0.05);
}

function isOpenNow() {
  const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const h = d.getHours() + d.getMinutes() / 60;
  return d.getDay() !== 0 && h >= 8.5 && h < 20.5;
}

function buildRoom() {
  const depth = -BACK;
  box(world, HALF * 2, 0.1, depth, tiles('#D9C2A0', '#E8D7BB', 256, 5, 11), 0, -0.05, -depth / 2);
  const ceiling = box(world, HALF * 2 + 0.3, 0.1, depth, '#EFE4D2', 0, CEIL + 0.05, -depth / 2);
  ceiling.castShadow = false;
  for (const s of [-1, 1]) {
    const w = box(world, 0.15, CEIL, depth, '#F3E3CB', s * (HALF + 0.07), CEIL / 2, -depth / 2);
    w.castShadow = false;
    box(world, 0.05, 0.16, depth, C.maroon, s * (HALF - 0.02), 3.05, -depth / 2);
  }
  box(world, HALF * 2, CEIL, 0.15, '#EBD6B8', 0, CEIL / 2, BACK - 0.07);

  // runner leading to the counter
  box(world, 1.5, 0.012, 11.6, '#8C2B3F', 0, 0.006, -6.6);
  for (const x of [-0.66, 0.66]) box(world, 0.04, 0.014, 11.6, C.yellow, x, 0.007, -6.6);

  // pendant lamps down the aisle
  for (let z = -2.4; z > -12; z -= 3.1) {
    cyl(world, 0.008, 0.008, 0.24, '#2F3344', 0, CEIL - 0.12, z, 6);
    const shade = cyl(world, 0.09, 0.3, 0.22, C.maroon, 0, CEIL - 0.34, z, 28);
    shade.castShadow = false;
    ball(world, 0.09, glow('#FFF0CF'), 0, CEIL - 0.46, z).castShadow = false;
    plane(live, 1.3, 1.3, haloTex, 0, CEIL - 0.48, z + 0.05, { ...additive, opacity: 0.4 });
  }
}

// One wall bay: a timber frame, four shelves of stock and a hanging sign.
function bay(side, z0, z1, title, rows, tint) {
  const width = Math.abs(z1 - z0) - 0.18;
  const g = new THREE.Group();
  g.position.set(side * (HALF - 0.24), 0, (z0 + z1) / 2);
  g.rotation.y = -side * Math.PI / 2;   // +z of the group faces the aisle
  box(g, width, 2.55, 0.04, tint, 0, 1.4, -0.2);
  for (const x of [-width / 2, width / 2]) box(g, 0.07, 2.62, 0.46, C.wood, x, 1.34, 0);
  const levels = [0.14, 0.74, 1.34, 1.94];
  levels.forEach((y, i) => {
    box(g, width, 0.05, 0.46, C.wood, 0, y, 0);
    const shelf = new THREE.Group();
    shelf.position.set(0, y + 0.025, 0.02);
    makers[rows[i]](shelf, -width / 2 + 0.08, 0, width - 0.16);
    g.add(shelf);
  });
  box(g, width + 0.07, 0.07, 0.48, C.wood, 0, 2.65, 0);
  plane(g, Math.min(width * 0.86, 1.9), Math.min(width * 0.86, 1.9) / 4, label(title), 0, 2.96, 0.12);
  world.add(g);
}

function buildShelves() {
  bay(-1, -1.0, -4.4, 'Stationery', ['reams', 'notebooks', 'penCups', 'books'], '#DCEEFF');
  bay(-1, -4.5, -7.9, 'School supplies', ['bags', 'bags', 'notebooks', 'penCups'], '#FFF1C2');
  bay(-1, -8.0, -11.4, 'Office supplies', ['reams', 'files', 'files', 'penCups'], '#F1E9DB');
  bay(1, -1.0, -3.5, 'Novelties', ['books', 'novelties', 'novelties', 'gifts'], '#F1E9DB');
  bay(1, -3.6, -6.1, 'Art & craft', ['rolls', 'paints', 'paints', 'rolls'], '#FFF1C2');
  bay(1, -6.2, -8.7, 'Gifts', ['gifts', 'gifts', 'novelties', 'gifts'], '#FFE1EA');
  bay(1, -8.8, -11.4, 'Toys', ['toys', 'toys', 'toys', 'toys'], '#DCEEFF');
}

/* ---------- the counter and its three machines ---------- */

const machines = {};

function buildCounter() {
  const z = -13.6;
  box(world, 6.6, 0.92, 0.85, C.maroon, 0, 0.46, z, 0.03);
  box(world, 6.85, 0.08, 1.05, '#E9D3AE', 0, 0.96, z, 0.02);
  for (let x = -3; x <= 3; x += 0.5) box(world, 0.03, 0.74, 0.02, '#9B2439', x, 0.46, z + 0.43);

  const signs = [['Xerox', -2], ['Lamination', 0], ['Spiral binding', 2]];
  for (const [name, x] of signs) {
    plane(live, 1.35, 0.3, label(name, { w: 540, h: 120, bg: C.yellow, font: '700 62px Fraunces' }), x, 0.56, z + 0.445);
  }

  // back wall: paper stock and the shop name
  const back = new THREE.Group();
  back.position.set(0, 0, BACK + 0.25);
  for (const y of [1.15, 1.75]) {
    box(back, 6.6, 0.05, 0.4, C.wood, 0, y, 0);
    for (const x of [-3.2, -1.6]) makers.reams(back, x, y + 0.025, 1.5);
    for (const x of [0.15, 1.75]) makers.files(back, x, y + 0.025, 1.45);
  }
  world.add(back);
  plane(live, 2.9, 0.95, canvasTexture(880, 290, g => {
    g.fillStyle = C.maroon;
    g.beginPath(); g.roundRect(0, 0, 880, 290, 40); g.fill();
    g.fillStyle = C.white;
    g.textAlign = 'center';
    g.font = '170px "Great Vibes"';
    g.fillText('Grace', 440, 175);
    g.font = '700 38px "DM Sans"';
    g.letterSpacing = '12px';
    g.fillText('STATIONERY & XEROX', 446, 245);
  }), 0, 2.72, BACK + 0.05);

  // odds and ends between the machines
  const top = new THREE.Group();
  top.position.set(0, 1.0, z);
  makers.penCups(top, -1.2, 0, 0.4);
  makers.penCups(top, 0.8, 0, 0.4);
  makers.notebooks(top, -3.25, 0, 0.45);
  makers.gifts(top, 2.75, 0, 0.45);
  const brass = mat('#C79A55', 0.3, 0.85);
  cyl(top, 0.09, 0.1, 0.02, brass, 1.0, 0.01, 0.3);
  mesh(top, cached('bell', () => new THREE.SphereGeometry(0.075, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2)), brass, 1.0, 0.02, 0.3);
  ball(top, 0.018, brass, 1.0, 0.105, 0.3);
  world.add(top);

  buildCopier(-2, z);
  buildLaminator(0, z);
  buildBinder(2, z);
}

const page = canvasTexture(256, 360, g => {
  g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, 256, 360);
  g.fillStyle = C.maroon; g.fillRect(30, 36, 130, 20);
  g.fillStyle = '#B9C6D6';
  for (let y = 90; y < 320; y += 30) g.fillRect(30, y, y % 90 ? 196 : 150, 10);
});
const paperMat = new THREE.MeshStandardMaterial({ map: page, roughness: 0.9 });
const sheetGeo = new THREE.BoxGeometry(0.3, 0.006, 0.42);

function buildCopier(x, z) {
  box(live, 0.92, 0.3, 0.68, '#E8E6E0', x, 1.15, z, 0.05);
  box(live, 0.94, 0.05, 0.7, '#3E4658', x, 1.31, z, 0.02);
  box(live, 0.62, 0.012, 0.46, mat('#BFD9F2', 0.1, 0.2), x - 0.08, 1.342, z);
  const scan = box(live, 0.035, 0.012, 0.46, glow('#FFF3A0'), x - 0.36, 1.35, z);
  const light = plane(live, 0.5, 0.7, haloTex, x, 1.42, z, additive);
  light.rotation.x = -Math.PI / 2;
  const lid = new THREE.Group();
  lid.position.set(x - 0.08, 1.35, z - 0.25);
  box(lid, 0.66, 0.045, 0.5, '#E8E6E0', 0, 0.02, 0.25, 0.02);
  live.add(lid);
  box(live, 0.18, 0.015, 0.1, glow('#9FE0B0'), x + 0.32, 1.345, z + 0.22);
  box(live, 0.4, 0.02, 0.5, '#3E4658', x + 0.64, 1.1, z);
  const copies = Array.from({ length: 6 }, () => {
    const s = mesh(live, sheetGeo, paperMat, x + 0.3, 1.13, z);
    s.rotation.y = Math.PI / 2;
    return s;
  });
  machines.copier = { x, scan, light, lid, copies };
}

function buildLaminator(x, z) {
  box(live, 0.82, 0.2, 0.34, '#3E4658', x, 1.1, z, 0.08);
  box(live, 0.6, 0.02, 0.05, glow('#FFB27A'), x, 1.205, z);
  box(live, 0.5, 0.015, 0.34, '#C7CFD8', x, 1.07, z + 0.34);
  box(live, 0.5, 0.015, 0.34, '#C7CFD8', x, 1.07, z - 0.34);
  const card = new THREE.Group();
  mesh(card, sheetGeo, paperMat, 0, 0, 0);
  const film = box(card, 0.35, 0.012, 0.47, new THREE.MeshPhysicalMaterial({ color: '#BFE0FF', roughness: 0.03, transparent: true, opacity: 0.45, clearcoat: 1 }), 0, 0.004, 0);
  film.castShadow = false;
  card.position.set(x, 1.215, z - 0.45);
  live.add(card);
  machines.laminator = { card, film, z };
}

function buildBinder(x, z) {
  const book = new THREE.Group();
  book.position.set(x, 1.0, z + 0.04);
  book.rotation.x = 0.95;               // tipped up so the coil is easy to see
  box(book, 0.5, 0.06, 0.66, C.white, 0, 0.06, 0, 0.008);
  const cover = box(book, 0.52, 0.016, 0.68, C.maroon, 0, 0.1, 0);
  const name = plane(book, 0.3, 0.12, canvasTexture(300, 120, g => {
    g.fillStyle = '#FFFFFF'; g.font = '92px "Great Vibes"'; g.textAlign = 'center';
    g.fillText('Grace', 150, 88);
  }), 0.02, 0.111, -0.05);
  name.rotation.x = -Math.PI / 2;
  const ring = new THREE.TorusGeometry(0.045, 0.009, 8, 22);
  const rings = Array.from({ length: 12 }, (_, i) => {
    const r = mesh(book, ring, mat('#C9D1DC', 0.25, 0.9), -0.255, 0.075, -0.29 + i * 0.053);
    return r;
  });
  live.add(book);
  box(live, 0.72, 0.12, 0.22, '#3E4658', x, 1.06, z - 0.36, 0.03);
  machines.binder = { cover, name, rings };
}

/* ---------- lights ---------- */

function buildLights() {
  scene.add(new THREE.HemisphereLight('#FFF4E2', '#6E5A6A', 1.15));

  const sun = new THREE.DirectionalLight('#FFE3BE', 1.35);
  sun.position.set(3.5, 11, 9);
  sun.target.position.set(0, 0, -5);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 14, bottom: -14, near: 1, far: 40 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  for (const [x, y, z, i] of [[0, 2.7, -3.5, 7], [0, 2.7, -8.5, 7], [0, 2.8, -13, 9]]) {
    const l = new THREE.PointLight('#FFD9A0', i, 9, 1.6);
    l.position.set(x, y, z);
    scene.add(l);
  }
}

// Collapse everything that never moves into one mesh per material.
function bake(group) {
  group.updateMatrixWorld(true);
  const buckets = new Map();
  const keep = [];
  group.traverse(o => {
    if (!o.isMesh) return;
    if (o.material.map && o.material.isMeshBasicMaterial) { keep.push(o); return; }
    const key = o.material.uuid + o.castShadow;
    if (!buckets.has(key)) buckets.set(key, { material: o.material, cast: o.castShadow, list: [] });
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    g.clearGroups();
    buckets.get(key).list.push(g);
  });
  const out = new THREE.Group();
  for (const { material, cast, list } of buckets.values()) {
    const m = new THREE.Mesh(mergeGeometries(list), material);
    m.castShadow = cast;
    m.receiveShadow = true;
    out.add(m);
    list.forEach(g => g.dispose());
  }
  keep.forEach(o => out.attach(o));
  scene.remove(group);
  scene.add(out);
}

/* ---------- camera path ---------- */

// t, camera position, look-at point, screen shift (x, y) wide, screen shift (x, y) tall
const KEYS = [
  [0.00, [0, 2.0, 13.2], [0, 3.15, 0], [0.19, 0.0], [0, 0.16]],
  [0.09, [0, 1.85, 8.0], [0, 2.6, 0], [0.06, 0.0], [0, 0.08]],
  [0.19, [0, 1.65, 1.1], [0, 1.6, -6], [0, 0], [0, 0]],
  [0.29, [0.9, 1.7, -1.7], [-3.4, 1.35, -5.0], [0, 0], [0, 0.1]],
  [0.39, [0.8, 1.7, -5.6], [-3.4, 1.35, -8.9], [0, 0], [0, 0.1]],
  [0.50, [-0.8, 1.7, -3.4], [3.4, 1.35, -6.4], [0, 0], [0, 0.1]],
  [0.60, [-0.7, 1.65, -7.0], [3.4, 1.2, -10.0], [0, 0], [0, 0.1]],
  [0.70, [-1.8, 1.98, -11.9], [-1.95, 1.1, -13.6], [0.17, 0], [0, 0.15]],
  [0.79, [0.08, 1.98, -11.9], [0, 1.1, -13.6], [0.17, 0], [0, 0.15]],
  [0.88, [1.85, 1.98, -11.9], [1.95, 1.1, -13.6], [0.17, 0], [0, 0.15]],
  [0.97, [0, 2.0, -8.8], [0, 1.6, -16], [0, 0.13], [0, 0.11]],
  [1.00, [0, 2.0, -8.8], [0, 1.6, -16], [0, 0.13], [0, 0.11]]
];

const track = KEYS.map(k => [...k[1], ...k[2], ...k[3], ...k[4]]);
const times = KEYS.map(k => k[0]);

// Monotone cubic (Fritsch-Carlson): glides through keys without overshooting.
const slopes = track[0].map((_, c) => {
  const d = times.slice(1).map((t, i) => (track[i + 1][c] - track[i][c]) / (t - times[i]));
  const m = times.map((_, i) => (i === 0 || i === times.length - 1 || d[i - 1] * d[i] <= 0) ? 0 : (d[i - 1] + d[i]) / 2);
  d.forEach((s, i) => {
    if (!s) { m[i] = m[i + 1] = 0; return; }
    const a = m[i] / s, b = m[i + 1] / s, h = Math.hypot(a, b);
    if (h > 3) { m[i] = 3 * a * s / h; m[i + 1] = 3 * b * s / h; }
  });
  return m;
});

const pose = new Array(track[0].length);
function samplePose(t) {
  let i = 0;
  while (i < times.length - 2 && t > times[i + 1]) i++;
  const h = times[i + 1] - times[i];
  const u = clamp((t - times[i]) / h);
  const u2 = u * u, u3 = u2 * u;
  for (let c = 0; c < pose.length; c++) {
    pose[c] = (2 * u3 - 3 * u2 + 1) * track[i][c] + (u3 - 2 * u2 + u) * h * slopes[c][i]
      + (-2 * u3 + 3 * u2) * track[i + 1][c] + (u3 - u2) * h * slopes[c][i + 1];
  }
  return pose;
}

let width = 1, height = 1, tall = false;

function resize() {
  width = stage.clientWidth;
  height = stage.clientHeight;
  tall = width / height < 0.85;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.fov = tall ? 66 : width / height < 1.4 ? 52 : 45;
}

const target = new THREE.Vector3();
function placeCamera(t, px, py) {
  const p = samplePose(t);
  let [x, y, z, lx, ly, lz, sx, sy, tx, ty] = p;
  // narrow screens stand further back so the signboard still fits
  if (tall) {
    z += 2.2 * (1 - span(t, 0, 0.18));
    z += 0.9 * span(t, 0.62, 0.69) * (1 - span(t, 0.9, 0.96));
  }
  camera.position.set(x + px, y + py, z);
  target.set(lx, ly, lz);
  camera.lookAt(target);
  const shiftX = tall ? tx : sx, shiftY = tall ? ty : sy;
  // a negative offset moves the subject right and down on screen
  camera.setViewOffset(width, height, -shiftX * width, shiftY * height, width, height);
}

/* ---------- everything that moves ---------- */

function pose3d(t) {
  // half down on arrival, rolled away by the time you reach the step
  shutter.scale.y = 0.34 * (1 - smooth(span(t, 0, 0.075))) + 0.03;
  shutter.visible = t < 0.09;

  const swing = smooth(span(t, 0.07, 0.17)) * 1.75;
  doors[0].rotation.y = swing;
  doors[1].rotation.y = -swing;

  const { copier, laminator, binder } = machines;
  const scan = span(t, 0.645, 0.74);
  const pass = (scan * 3) % 1;
  copier.scan.position.x = copier.x - 0.36 + pass * 0.56;
  copier.light.material.opacity = scan > 0 && scan < 1 ? 0.75 : 0;
  copier.light.position.x = copier.scan.position.x;
  copier.lid.rotation.x = -smooth(1 - span(t, 0.62, 0.66)) * 1.1;
  copier.copies.forEach((s, i) => {
    const out = smooth(clamp(scan * 7 - i));
    s.visible = out > 0.01;
    s.position.x = copier.x + 0.28 + out * 0.38;
    s.position.y = 1.12 + i * 0.008 + Math.sin(out * Math.PI) * 0.05;
  });

  const feed = smooth(span(t, 0.745, 0.835));
  laminator.card.position.z = laminator.z - 0.45 + feed * 0.9;
  laminator.card.position.y = 1.1 + Math.sin(feed * Math.PI) * 0.125;
  laminator.film.visible = laminator.card.position.z > laminator.z;

  const coil = span(t, 0.835, 0.92);
  binder.rings.forEach((r, i) => {
    const k = smooth(clamp(coil * 15 - i));
    r.visible = k > 0.01;
    r.scale.setScalar(0.4 + k * 0.6);
  });
}

/* ---------- captions and rail ---------- */

const captions = [...stage.querySelectorAll('[data-from]')].map(el => ({
  el, from: +el.dataset.from, to: +el.dataset.to, on: null
}));
const dots = [...stage.querySelectorAll('.rail button')];

function overlay(t) {
  for (const c of captions) {
    const on = t >= c.from && t <= c.to;
    if (on !== c.on) {
      c.on = on;
      c.el.classList.toggle('on', on);
      c.el.inert = !on;
    }
  }
  let current = 0;
  dots.forEach((d, i) => { if (t >= +d.dataset.at - 0.05) current = i; });
  dots.forEach((d, i) => d.setAttribute('aria-current', i === current ? 'step' : 'false'));
  stage.style.setProperty('--t', t.toFixed(4));
}

/* ---------- scroll and loop ---------- */

const travel = () => hero.offsetHeight - stage.offsetHeight;
const wanted = () => clamp((scrollY - hero.offsetTop) / travel());

dots.forEach(d => d.addEventListener('click', () => {
  scrollTo({ top: hero.offsetTop + travel() * +d.dataset.at, behavior: reduced.matches ? 'instant' : 'smooth' });
}));

const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
if (matchMedia('(hover: hover)').matches) {
  addEventListener('pointermove', e => {
    pointer.x = e.clientX / innerWidth - 0.5;
    pointer.y = e.clientY / innerHeight - 0.5;
  }, { passive: true });
}

let t = 0, last = 0, drawn = '', visible = true, shadowT = -1;

function frame(now) {
  requestAnimationFrame(frame);
  if (!visible) return;
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
  last = now;

  const goal = wanted();
  const ease = reduced.matches ? 1 : 1 - Math.exp(-dt / 0.16);
  t += (goal - t) * ease;
  if (Math.abs(goal - t) < 0.0004) t = goal;

  pointer.sx += (pointer.x - pointer.sx) * 0.05;
  pointer.sy += (pointer.y - pointer.sy) * 0.05;
  const calm = reduced.matches ? 0 : 1;
  const px = pointer.sx * 0.28 * calm, py = -pointer.sy * 0.16 * calm;

  overlay(t);

  // only draw when something on screen has actually changed
  const state = `${t.toFixed(5)}|${px.toFixed(3)}|${py.toFixed(3)}|${width}x${height}`;
  if (state === drawn) return;
  drawn = state;

  pose3d(t);
  placeCamera(t, px, py);
  // shadows don't depend on the camera: redraw only while doors or machines move
  const moving = t < 0.18 ? t : t < 0.62 ? 0.18 : Math.min(t, 0.93);
  if (Math.abs(moving - shadowT) > 0.004) {
    renderer.shadowMap.needsUpdate = true;
    shadowT = moving;
  }
  renderer.render(scene, camera);
}

async function start() {
  // canvas signs need the web fonts, but never wait more than 2.5s for them
  await Promise.race([
    Promise.all(['700 70px Fraunces', '700 60px "DM Sans"', '170px "Great Vibes"'].map(f => document.fonts.load(f))),
    new Promise(r => setTimeout(r, 2500))
  ]).catch(() => {});
  const banner = await new THREE.TextureLoader().loadAsync('assets/grace-banner.png');

  buildStreet();
  buildSignboard(banner);
  buildEntrance();
  buildRoom();
  buildShelves();
  buildCounter();
  buildLights();
  bake(world);

  resize();
  new ResizeObserver(() => { resize(); drawn = ''; }).observe(stage);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; drawn = ''; }).observe(hero);

  // build every shader now, so nothing stalls halfway down the aisle
  pose3d(0.7);
  placeCamera(0.7, 0, 0);
  renderer.compile(scene, camera);
  renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);

  t = wanted();
  renderer.shadowMap.needsUpdate = true;
  requestAnimationFrame(now => {
    frame(now);
    hero.classList.add('ready');
  });
}

start().catch(err => {
  console.error(err);
  window.noWalk();
});
