// 사계절 · 날씨 · 시즌 수요 — 7일마다 계절이 바뀌고 날씨가 배경·손님·상품 수요에 영향을 준다.
import * as THREE from 'three';
import * as TEX from './textures.js';
import { L } from './layout.js';

/* ===== 실내에는 절대 들어오지 않게 — 파티클은 실외(건물 바깥)에서만 ===== */
const OUT = { x1: L.floor.x1 - 0.7, x2: L.floor.x2 + 0.7, z1: L.floor.z1 - 0.7, z2: L.floor.z2 + 0.7 };
function outdoorXZ(x, z) {
  if (x < OUT.x1 || x > OUT.x2 || z < OUT.z1 || z > OUT.z2) return [x, z];
  const dFront = OUT.z2 - z, dBack = z - OUT.z1, dLeft = x - OUT.x1, dRight = OUT.x2 - x;
  const m = Math.min(dFront, dBack, dLeft, dRight);
  if (m === dFront) return [x, OUT.z2 + 1.2 + Math.random() * 4.5];
  if (m === dBack) return [x, OUT.z1 - 1.2 - Math.random() * 4.5];
  if (m === dLeft) return [OUT.x1 - 1.2 - Math.random() * 4.5, z];
  return [OUT.x2 + 1.2 + Math.random() * 4.5, z];
}

export const SEASONS = [
  { id: 'spring', kr: '봄', en: 'Spring', icon: '🌸', days: 7, bg: 0x2a2c3a, fog: 0x8a8a9a, sun: 0xffe6c8, sunI: 2.1, sky: '#cfe4f2', accent: '#e8a0c0', ground: 0xe8dcc8 },
  { id: 'summer', kr: '여름', en: 'Summer', icon: '☀️', days: 7, bg: 0x1a2430, fog: 0x9ab0c0, sun: 0xfff2d8, sunI: 2.5, sky: '#a8d0ee', accent: '#3a8a6a', ground: 0xd8d4c4 },
  { id: 'autumn', kr: '가을', en: 'Autumn', icon: '🍁', days: 7, bg: 0x2c1e16, fog: 0xa87a58, sun: 0xffd2a0, sunI: 1.9, sky: '#e8c8a0', accent: '#c96a2a', ground: 0xc8b090 },
  { id: 'winter', kr: '겨울', en: 'Winter', icon: '❄️', days: 7, bg: 0x1a1c26, fog: 0x9aa8b8, sun: 0xdfe8ff, sunI: 1.5, sky: '#dce6f2', accent: '#7fa8d8', ground: 0xe8e8ec },
];
export const WEATHER = {
  clear: { kr: '맑음', icon: '☀' },
  petals: { kr: '벚꽃 흩날림', icon: '🌸' },
  rain: { kr: '소나기', icon: '🌧' },
  leaves: { kr: '단풍 바람', icon: '🍁' },
  snow: { kr: '눈', icon: '❄' },
};

export function seasonIndex(day) { return Math.floor((Math.max(1, day) - 1) / 7) % 4; }
export function seasonOf(day) { return SEASONS[seasonIndex(day)].id; }
export function seasonInfo(day) { return SEASONS[seasonIndex(day)]; }
export function weatherOf(day, seasonId) {
  const h = (day * 2654435761) % 100;
  if (seasonId === 'spring') return h < 35 ? 'petals' : 'clear';
  if (seasonId === 'summer') return h < 30 ? 'rain' : 'clear';
  if (seasonId === 'autumn') return h < 35 ? 'leaves' : 'clear';
  if (seasonId === 'winter') return h < 45 ? 'snow' : 'clear';
  return 'clear';
}

// 시즌 상품 — 이 상품들은 해당 계절에 수요 보너스를 받는다
export const SEASON_PRODUCTS = {
  spring: ['blouse', 'tart', 'perfume', 'sticker', 'cake', 'necklace'],
  summer: ['americano', 'salad', 'sandal', 'leggings', 'milk', 'croissant'],
  autumn: ['throw', 'tea_set', 'candle', 'magazine', 'cheese', 'wine'],
  winter: ['puffer', 'ramen', 'gift_set', 'bedding', 'cake', 'soup'],
};

export function demandMul(pid, seasonId) {
  const list = SEASON_PRODUCTS[seasonId] || [];
  return list.includes(pid) ? 1.42 : 1.0;
}

/* ================= 날씨 연출 ================= */
export class WeatherFX {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'weather-fx';
    scene.add(this.group);
    this.mode = 'clear';
    this.season = 'spring';
    this.t = 0;
    this.items = [];
    this.props = new THREE.Group();
    this.group.add(this.props);

    // 파티클 텍스처 — 단순 원형 점 대신 실루엣(단풍잎·벚꽃잎·눈송이·반짝임)
    const mkTex = (color, soft = true) => {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const x = c.getContext('2d');
      const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, color); g.addColorStop(soft ? 0.5 : 0.85, color); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, 64, 64);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    };
    const mkShapeTex = (draw) => {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const x = c.getContext('2d');
      x.clearRect(0, 0, 128, 128);
      draw(x);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
    };
    // 🍁 단풍잎 실루엣 — 주황·붉은·노랑 톤이 섞이도록 입자마다 색을 바꿔 그린다(여러 장을 PointsMaterial color 로 틴트)
    const leafPath = (x, cx, cy, r, rot, fill) => {
      x.save(); x.translate(cx, cy); x.rotate(rot);
      x.beginPath();
      const pts = [[0, -1.0], [0.22, -0.42], [0.72, -0.55], [0.46, -0.06], [0.98, 0.12], [0.42, 0.34], [0.6, 0.82], [0.2, 0.52], [0.06, 0.98], [-0.06, 0.98], [-0.2, 0.52], [-0.6, 0.82], [-0.42, 0.34], [-0.98, 0.12], [-0.46, -0.06], [-0.72, -0.55], [-0.22, -0.42]];
      pts.forEach(([px, py], i) => { const X = px * r, Y = py * r; if (i === 0) x.moveTo(X, Y); else x.lineTo(X, Y); });
      x.closePath(); x.fillStyle = fill; x.fill();
      x.strokeStyle = 'rgba(90,30,10,0.5)'; x.lineWidth = r * 0.06;
      x.beginPath(); x.moveTo(0, -r * 0.9); x.lineTo(0, r * 0.95); x.stroke();
      x.restore();
    };
    this.texLeaf = mkShapeTex((x) => {
      const tones = ['#e8892b', '#d1451f', '#f2c23a', '#c96a1e'];
      leafPath(x, 64, 62, 48, -0.25, tones[0]);
      leafPath(x, 30, 88, 20, -0.9, tones[1]);
      leafPath(x, 98, 86, 22, 0.8, tones[2]);
      leafPath(x, 92, 34, 14, 1.6, tones[3]);
    });
    // 🌸 벚꽃잎 실루엣 — 끝이 살짝 갈라진 분홍 꽃잎
    this.texPink = mkShapeTex((x) => {
      const petal = (cx, cy, r, rot, col) => {
        x.save(); x.translate(cx, cy); x.rotate(rot);
        x.beginPath(); x.moveTo(0, r);
        x.bezierCurveTo(r * 0.95, r * 0.3, r * 0.7, -r * 0.75, r * 0.16, -r);
        x.lineTo(0, -r * 0.72); x.lineTo(-r * 0.16, -r);
        x.bezierCurveTo(-r * 0.7, -r * 0.75, -r * 0.95, r * 0.3, 0, r);
        x.closePath(); x.fillStyle = col; x.fill();
        x.restore();
      };
      petal(46, 58, 40, -0.35, '#ffd0de');
      petal(86, 70, 32, 0.55, '#ffb6cf');
      petal(74, 34, 24, 1.3, '#ffe3ec');
    });
    // ❄️ 눈송이 실루엣 — 6갈래 가지
    this.texSnow = mkShapeTex((x) => {
      x.translate(64, 64); x.strokeStyle = '#ffffff'; x.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        x.save(); x.rotate((i / 6) * Math.PI * 2);
        x.lineWidth = 8; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -52); x.stroke();
        x.lineWidth = 5;
        for (const [y, l] of [[-24, 14], [-38, 10]]) { x.beginPath(); x.moveTo(0, y); x.lineTo(l, y - l * 0.7); x.moveTo(0, y); x.lineTo(-l, y - l * 0.7); x.stroke(); }
        x.restore();
      }
      x.fillStyle = '#ffffff'; x.beginPath(); x.arc(0, 0, 7, 0, Math.PI * 2); x.fill();
    });
    // ✨ 여름 반짝임 실루엣
    this.texSpark = mkShapeTex((x) => {
      x.translate(64, 64);
      const g = x.createRadialGradient(0, 0, 0, 0, 0, 60);
      g.addColorStop(0, 'rgba(255,252,220,1)'); g.addColorStop(0.25, 'rgba(255,240,170,0.85)'); g.addColorStop(1, 'rgba(255,240,170,0)');
      x.fillStyle = g; x.beginPath();
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, r = i % 2 ? 14 : 58; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      x.closePath(); x.fill();
    });
    this.texRain = mkTex('rgba(190,220,255,0.7)', false);

    this.systems = {};
    for (const [id, tex, n, size] of [['petals', this.texPink, 260, 0.24], ['leaves', this.texLeaf, 180, 0.36], ['snow', this.texSnow, 420, 0.17], ['sparkle', this.texSpark, 140, 0.14]]) {
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const [px, pz] = outdoorXZ((Math.random() - 0.5) * 46, (Math.random() - 0.5) * 46 + 20);
        pos[i * 3] = px;
        pos[i * 3 + 1] = Math.random() * 22;
        pos[i * 3 + 2] = pz;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({ map: tex, size, transparent: true, opacity: 0.9, depthWrite: false, sizeAttenuation: true });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      pts.visible = false;
      this.group.add(pts);
      this.systems[id] = pts;
    }
    // 비 — 선분
    const rn = 300;
    const rgeo = new THREE.BufferGeometry();
    const rpos = new Float32Array(rn * 6);
    for (let i = 0; i < rn; i++) {
      const [x, z] = outdoorXZ((Math.random() - 0.5) * 44, (Math.random() - 0.5) * 44 + 20);
      const y = Math.random() * 20;
      rpos[i * 6] = x; rpos[i * 6 + 1] = y; rpos[i * 6 + 2] = z;
      rpos[i * 6 + 3] = x + 0.05; rpos[i * 6 + 4] = y - 0.55; rpos[i * 6 + 5] = z;
    }
    rgeo.setAttribute('position', new THREE.BufferAttribute(rpos, 3));
    const rain = new THREE.LineSegments(rgeo, new THREE.LineBasicMaterial({ color: 0xbcd8f0, transparent: true, opacity: 0.55 }));
    rain.frustumCulled = false;
    rain.visible = false;
    this.group.add(rain);
    this.systems.rain = rain;

    // 계절 소품 — 벚꽃 나무 / 단풍 나무 / 겨울 대형 트리(야외)
    this.springTrees = this.mkTrees(0xe8a8c0, 6);
    this.autumnTrees = this.mkTrees(0xc9702a, 4);
    this.winterTree = this.mkWinterTree();
    this.props.add(this.springTrees, this.autumnTrees, this.winterTree);
    this.springTrees.visible = this.autumnTrees.visible = this.winterTree.visible = false;
  }

  // 계절 가로수 — 주차 칸을 비켜 인도·화단 가장자리에만 심는다
  mkTrees(color, n) {
    const g = new THREE.Group();
    const tones = [color, this.mix(color, 0xffffff, 0.18), this.mix(color, 0x7a4a58, 0.16)];
    const leafMats = tones.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.82, flatShading: true }));
    const barkMat = new THREE.MeshStandardMaterial({ color: 0x53402f, roughness: 0.95, flatShading: true });
    // 주차 칸(x -19.5~19.5) 밖·주변 상가 건물(x 21~·z 7~19, x -34~·z 22~)을 뚫지 않는 자리.
    //   예전 좌표(±22.6, 17.4~23.4)는 상가 벽 안쪽이라 나무가 건물을 관통했다.
    // 동쪽 (20.9, 21.2)·(20.9, 26.2)는 지하주차장 램프 입구 한가운데를 막고 있어 서쪽 화단으로 옮겼다
    const spots = [[-20.9, 21.2], [-20.9, 26.2], [-23.0, 21.4], [-23.0, 26.0]];
    for (let i = 0; i < Math.min(n, spots.length); i++) {
      const [x, z] = spots[i];
      const tr = new THREE.Group();
      tr.position.set(x, 0, z);
      tr.rotation.y = i * 1.1;
      const sc = 0.94 + (i % 3) * 0.07;
      tr.scale.setScalar(sc);
      // 줄기 + 갈라지는 가지
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.2, 2.15, 7), barkMat);
      trunk.position.y = 1.08; trunk.castShadow = true; tr.add(trunk);
      for (let b = 0; b < 4; b++) {
        const ang = (b / 4) * Math.PI * 2 + 0.5;
        const len = 1.05 + (b % 2) * 0.35;
        const br = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.085, len, 6), barkMat);
        br.position.set(Math.cos(ang) * len * 0.32, 2.0 + b * 0.1, Math.sin(ang) * len * 0.32);
        br.rotation.z = Math.cos(ang) * 0.62;
        br.rotation.x = -Math.sin(ang) * 0.62;
        br.castShadow = true; tr.add(br);
        // 잔가지 끝 잎 덩어리
        const cl = new THREE.Mesh(new THREE.IcosahedronGeometry(0.52 + (b % 3) * 0.12, 1), leafMats[b % 3]);
        cl.position.set(Math.cos(ang) * len * 0.86, 2.42 + (b % 2) * 0.22, Math.sin(ang) * len * 0.86);
        cl.scale.set(1, 0.78, 1); cl.castShadow = true; tr.add(cl);
      }
      // 위쪽 다층 수관 — 작은 잎 덩어리를 겹쳐 자연스러운 윤곽
      const crown = [[0, 2.95, 0, 0.78], [0.42, 2.72, 0.20, 0.56], [-0.40, 2.78, -0.16, 0.60], [0.10, 3.24, -0.24, 0.46], [-0.12, 3.10, 0.34, 0.42]];
      crown.forEach(([dx, y, dz, r], k) => {
        const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), leafMats[k % 3]);
        m.position.set(dx, y, dz);
        m.scale.set(1.12, 0.82, 1.12);
        m.castShadow = true;
        tr.add(m);
      });
      // 꽃잎 톤 변화 — 수관(잎 덩어리) 안쪽에만 붙여 허공에 뜬 꽃 덩어리가 없게
      for (let k = 0; k < 12; k++) {
        const ang = k * 2.4, rr = 0.2 + (k % 4) * 0.14;
        const petal = new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 0), leafMats[1]);
        petal.position.set(Math.cos(ang) * rr, 2.62 + (k % 5) * 0.1, Math.sin(ang) * rr);
        tr.add(petal);
      }
      g.add(tr);
    }
    return g;
  }

  mix(a, b, t) {
    const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
    const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
    return ((Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t));
  }

  mkWinterTree() {
    const g = new THREE.Group();
    g.position.set(-2.6, 0, 0.4);   // 1F 중앙 로비(아트리움 남쪽 가장자리) — 에스컬레이터·카운터 앞 통로를 막지 않는 자리
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.4, 10), new THREE.MeshStandardMaterial({ color: 0x4a3424, roughness: 0.9 }));
    trunk.position.y = 0.7; g.add(trunk);
    const lm = new THREE.MeshStandardMaterial({ color: 0x1f5a3a, roughness: 0.85 });
    for (let i = 0; i < 4; i++) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(1.7 - i * 0.34, 1.5, 14), lm);
      c.position.y = 1.5 + i * 0.8; c.castShadow = true; g.add(c);
    }
    for (let i = 0; i < 26; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), new THREE.MeshStandardMaterial({ color: i % 3 ? 0xffd27a : 0xff6a6a, emissive: 0xffc060, emissiveIntensity: 0.6 }));
      const a = Math.random() * Math.PI * 2, r = Math.random() * 1.4, yy = 1.0 + Math.random() * 2.9;
      b.position.set(Math.cos(a) * r * (1 - yy / 7), yy, Math.sin(a) * r * (1 - yy / 7));
      g.add(b);
    }
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), new THREE.MeshStandardMaterial({ color: 0xffe9a0, emissive: 0xffd060, emissiveIntensity: 1.5 }));
    star.position.y = 4.6; g.add(star);
    return g;
  }

  set(scene, W, season, weather) {
    this.season = season;
    this.mode = weather;
    for (const k of ['petals', 'leaves', 'snow', 'sparkle', 'rain']) if (this.systems[k]) this.systems[k].visible = false;
    const w = weather === 'clear' ? null : weather;
    if (w && this.systems[w]) this.systems[w].visible = true;
    // 여름 맑은 날 — 반짝임 입자
    if (season === 'summer' && (!w || w === 'clear') && this.systems.sparkle) this.systems.sparkle.visible = true;
    this.springTrees.visible = season === 'spring';
    this.autumnTrees.visible = season === 'autumn';
    this.winterTree.visible = season === 'winter';
    const info = SEASONS.find((s) => s.id === season) || SEASONS[0];
    if (scene.fog) scene.fog.color.setHex(weather === 'rain' ? 0x6a7a88 : weather === 'snow' ? 0xc8d4e0 : info.fog);
    scene.background = new THREE.Color(weather === 'rain' ? 0x3a4450 : weather === 'snow' ? 0x66707c : info.bg);
    if (W && W.sun) {
      W.sun.color.setHex(info.sun);
      W.sun.intensity = weather === 'rain' ? info.sunI * 0.55 : weather === 'snow' ? info.sunI * 0.8 : info.sunI;
    }
    if (W && W.sky && W.sky.material) {
      W.sky.material.color = new THREE.Color(weather === 'rain' ? 0x8a98a8 : weather === 'snow' ? 0xdce6f2 : info.sky);
    }
  }

  update(dt, pos) {
    this.t += dt;
    const wrap = (arr, n, speed, spread, base, sway) => {
      for (let i = 0; i < n; i++) {
        const k = i * 3;
        arr[k + 1] -= speed * dt;
        arr[k] += Math.sin(this.t * 0.9 + i) * sway * dt;
        if (arr[k + 1] < -1) {
          arr[k + 1] = base;
          const [nx, nz] = outdoorXZ(pos.x + (Math.random() - 0.5) * spread, pos.z + (Math.random() - 0.5) * spread);
          arr[k] = nx;
          arr[k + 2] = nz;
        }
      }
    };
    const center = (pts, spread, height) => {
      const arr = pts.geometry.attributes.position.array;
      for (let i = 0; i < pts.geometry.attributes.position.count; i++) {
        const k = i * 3;
        const inside = arr[k] > OUT.x1 && arr[k] < OUT.x2 && arr[k + 2] > OUT.z1 && arr[k + 2] < OUT.z2;
        if (inside || Math.abs(arr[k] - pos.x) > spread || Math.abs(arr[k + 2] - pos.z) > spread) {
          const [nx, nz] = outdoorXZ(pos.x + (Math.random() - 0.5) * spread, pos.z + (Math.random() - 0.5) * spread);
          arr[k] = nx; arr[k + 2] = nz;
        }
        if (arr[k + 1] > height) arr[k + 1] = Math.random() * 3;
      }
    };
    if (this.systems.petals && this.systems.petals.visible) {
      const p = this.systems.petals;
      wrap.call(this, p.geometry.attributes.position.array, p.geometry.attributes.position.count, 0.55, 44, 16, 0.6);
      center(p, 22, 18);
      p.geometry.attributes.position.needsUpdate = true;
      p.rotation.y = this.t * 0.05;
    }
    if (this.systems.leaves && this.systems.leaves.visible) {
      const p = this.systems.leaves;
      wrap.call(this, p.geometry.attributes.position.array, p.geometry.attributes.position.count, 0.75, 40, 14, 0.9);
      center(p, 20, 16);
      p.geometry.attributes.position.needsUpdate = true;
    }
    if (this.systems.snow && this.systems.snow.visible) {
      const p = this.systems.snow;
      wrap.call(this, p.geometry.attributes.position.array, p.geometry.attributes.position.count, 0.9, 44, 16, 0.35);
      center(p, 22, 18);
      p.geometry.attributes.position.needsUpdate = true;
    }
    if (this.systems.sparkle && this.systems.sparkle.visible) {
      const p = this.systems.sparkle;
      wrap.call(this, p.geometry.attributes.position.array, p.geometry.attributes.position.count, 0.12, 30, 8, 0.5);
      center(p, 16, 10);
      p.geometry.attributes.position.needsUpdate = true;
      p.material.opacity = 0.55 + Math.sin(this.t * 2.4) * 0.25;
    }
    if (this.systems.rain && this.systems.rain.visible) {
      const p = this.systems.rain;
      const arr = p.geometry.attributes.position.array;
      for (let i = 0; i < arr.length / 6; i++) {
        const k = i * 6;
        const dy = 16 * 0.016 * (dt / 0.016);
        arr[k + 1] -= dy; arr[k + 4] -= dy;
        if (arr[k + 1] < -1) {
          const y = 16 + Math.random() * 6;
          const [nx, nz] = outdoorXZ(pos.x + (Math.random() - 0.5) * 40, pos.z + (Math.random() - 0.5) * 40);
          arr[k] = nx; arr[k + 3] = nx + 0.05;
          arr[k + 2] = nz; arr[k + 5] = nz;
          arr[k + 1] = y; arr[k + 4] = y - 0.55;
        }
      }
      p.geometry.attributes.position.needsUpdate = true;
    }
  }
}
