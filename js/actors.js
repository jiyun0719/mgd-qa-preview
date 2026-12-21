// 사람다운 비율의 3D 휴머노이드 — 관절 그룹·얼굴·헤어·백화점 착장·직원 유니폼
import * as THREE from 'three';
import { bubbleTex, blobShadowTex, vipBadgeTex, openRunBadgeTex, textureFrom } from './textures.js';
import { surfaceY, inRamp, nearestStair, STAIRS, B1_STAIRS, nearestB1Stair } from './layout.js';
const isRampLayer = (l) => l === 2 || l === 7;
import { attachPerson, personLook, poseSkinned, preloadPeople, peopleFailed } from './people.js';
import { buildCarModel } from './carmodel.js';

const bubbleCache = new Map();
function getBubble(text) {
  if (!bubbleCache.has(text)) bubbleCache.set(text, bubbleTex(text));
  return bubbleCache.get(text);
}
const R = (a) => a[Math.floor(Math.random() * a.length)];
const rnd = (a, b) => a + Math.random() * (b - a);

const matCache = new Map();
function mat(color, rough = 0.7, metal = 0.02) {
  const k = color + '|' + rough + '|' + metal;
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: rough, metalness: metal, envMapIntensity: 0.55 }));
  return matCache.get(k);
}
const geoCache = new Map();
function geo(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
}
function capsule(key, r, len) {
  return geo(key, () => new THREE.CapsuleGeometry(r, len, 5, 12));
}

const SKIN = ['#f1d3b8', '#e8c1a0', '#d9a97f', '#c68f66', '#a8734f', '#f6ddc6'];
const HAIRC = ['#1c1512', '#2e211a', '#3f2c1f', '#151515', '#5a4030', '#7a5a3a', '#8f8f8f', '#4a2a24'];
const COAT = ['#c9b18c', '#3b4250', '#5a4a3a', '#2e3a34', '#7a3b3b', '#8a8f96', '#4a4f5a', '#b9a88e', '#6b5b7a', '#2f3b45'];
const KNIT = ['#cbbfa6', '#8f9aa8', '#a8857a', '#5c6a5a', '#d8cfc0', '#7a6a86', '#3f4a58', '#b9876a'];
const BOTTOM = ['#2b3242', '#3a3a3a', '#4b4038', '#2f3b45', '#5a4a3a', '#1f2228', '#6b6459'];
const SHOES = ['#1b1b1e', '#3a2a1e', '#8f8375', '#25262a'];
const BAGS = ['#3a2a1e', '#7a5a3a', '#1f1f22', '#a8825a', '#5a4a5a', '#cbbfa6'];
const HAIRSTYLE = ['bob', 'long', 'ponytail', 'crop', 'wavy', 'bun', 'part'];

function shade(hex, f) {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
  const b = Math.min(255, Math.round((n & 255) * f));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

function mesh(geometry, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  return m;
}

/* ============ 사람 모델 ============ */
const SKIN2 = ['#f3dcc6', '#eccdb2', '#dfb693', '#cfa079', '#b98a63', '#f7e3d0'];
const HAIR2 = ['#1e1714', '#2f231b', '#3d2d21', '#161616', '#5a4230', '#7a5c40', '#8d8d8d', '#462822'];
const COAT2 = ['#d8c6a8', '#46505e', '#6b5a48', '#33433c', '#8a4b48', '#9aa0a6', '#596070', '#c8b89c', '#7a6a88', '#3a4652'];
const KNIT2 = ['#d6ccb6', '#9aa4b2', '#b59284', '#66755f', '#e2d9ca', '#8a7a96', '#48545f', '#c4967a'];
const BOTTOM2 = ['#333a4a', '#43434a', '#544940', '#39434f', '#67564a', '#262a30', '#79705f'];
const SHOES2 = ['#232326', '#40301f', '#9a9082', '#2c2d31'];
const BAGS2 = ['#43301f', '#8a6a48', '#26262a', '#b08d5f', '#6a5a68', '#d6cbb8'];
const HAIRSTYLE2 = ['bob', 'long', 'ponytail', 'crop', 'wavy', 'bun', 'part'];

function lathe(key, pts, seg = 20) {
  return geo(key, () => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg));
}

function makePersonPrimitive(cfg = {}) {
  const role = cfg.role || 'customer';
  const isStaff = role === 'staff';
  const isVip = role === 'vip';
  const grade = cfg.grade || 1;
  const g = new THREE.Group();

  const sex = cfg.sex || (Math.random() > 0.5 ? 'f' : 'm');
  const skin = cfg.skin || R(SKIN2);
  const hairColor = cfg.hairColor || R(HAIR2);
  const height = cfg.height || (sex === 'f' ? rnd(0.96, 1.015) : rnd(0.99, 1.05));
  const build = cfg.build || rnd(0.95, 1.06);

  let outerColor, bottomColor, shoeColor, hairStyle, bagColor = null, hasGlasses = Math.random() < 0.13, hasBag = false;
  let outfit = cfg.outfit || R(['trench', 'coat', 'knit', 'suit', 'dress', 'shirt']);
  if (sex === 'm' && outfit === 'dress') outfit = 'suit';
  if (isVip) { outfit = 'trench'; outerColor = R(['#c9a45c', '#2f2a24', '#6b5640']); hasBag = true; bagColor = '#2f2a24'; hasGlasses = Math.random() < 0.35; hairStyle = R(['bob', 'long', 'bun', 'part']); }
  if (isStaff) {
    outfit = 'uniform';
    outerColor = grade >= 3 ? '#2f2e38' : grade === 2 ? '#2b3c4e' : '#7a7166';
    bottomColor = grade >= 3 ? '#2b2a30' : '#333a4a';
    shoeColor = '#232326';
    hasGlasses = Math.random() < 0.2;
    hasBag = false;
    hairStyle = R(['bob', 'ponytail', 'crop', 'bun', 'part']);
  } else if (!isVip) {
    outerColor = R(COAT2);
    bottomColor = R(BOTTOM2);
    shoeColor = R(SHOES2);
    hairStyle = R(HAIRSTYLE2);
    hasBag = Math.random() < 0.55;
    bagColor = R(BAGS2);
    if (outfit === 'dress') bottomColor = null;
  }
  if (!bottomColor) bottomColor = R(BOTTOM2);

  const skinM = mat(skin, 0.78);
  const hairM = mat(hairColor, 0.86);
  const outerM = mat(outerColor, 0.82);
  const bottomM = mat(bottomColor, 0.88);
  const shoeM = mat(shoeColor, 0.55, 0.12);
  const shirtM = mat('#f6f2ea', 0.75);

  const body = new THREE.Group();
  g.add(body);

  /* --- 다리 (힙 → 무릎 → 발) --- */
  const legs = [], knees = [];
  const legSleeve = outfit === 'dress' ? skinM : bottomM;
  for (const s of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(s * 0.086 * build, 0.92, 0);
    const thigh = mesh(geo('thigh2', () => new THREE.CapsuleGeometry(0.072 * build, 0.30, 6, 14)), legSleeve, 0, -0.20, 0);
    thigh.castShadow = true;
    hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    const kneeBall = mesh(geo('kneeball', () => new THREE.SphereGeometry(0.058 * build, 12, 10)), legSleeve, 0, 0.0, 0);
    kneeBall.scale.set(1, 0.9, 0.95);
    knee.add(kneeBall);
    const shin = mesh(geo('shin2', () => new THREE.CapsuleGeometry(0.053 * build, 0.27, 6, 14)), legSleeve, 0, -0.19, 0);
    shin.castShadow = true;
    knee.add(shin);
    const ankle = mesh(geo('ankle2', () => new THREE.CylinderGeometry(0.042, 0.048, 0.07, 12)), skinM, 0, -0.36, 0);
    knee.add(ankle);
    const shoe = mesh(geo('shoe2', () => new THREE.BoxGeometry(0.096, 0.062, 0.235)), shoeM, 0, -0.405, 0.045);
    shoe.castShadow = true;
    knee.add(shoe);
    const toe = mesh(geo('toe2', () => new THREE.SphereGeometry(0.052, 12, 10)), shoeM, 0, -0.405, 0.155);
    toe.scale.set(0.92, 0.55, 0.9);
    knee.add(toe);
    hip.add(knee);
    body.add(hip);
    legs.push(hip); knees.push(knee);
  }

  /* --- 골반 · 허리 (끊김 없이) --- */
  const pelvis = mesh(geo('pelvis2', () => new THREE.SphereGeometry(0.17, 20, 14)), outfit === 'dress' ? outerM : bottomM, 0, 0.94, 0);
  pelvis.scale.set(build, 0.72, 0.66);
  pelvis.castShadow = true;
  body.add(pelvis);

  const spine = new THREE.Group();
  spine.position.set(0, 0.96, 0);
  body.add(spine);

  /* --- 상체: 부드러운 라테이드 실루엣 (가슴→허리→어깨) --- */
  const chest = new THREE.Group();
  chest.position.y = 0.10;
  spine.add(chest);
  const torsoPts = [
    [0.001, -0.09], [0.112, -0.08], [0.140, -0.02], [0.144, 0.06],
    [0.132, 0.14], [0.136, 0.22], [0.150, 0.30], [0.162, 0.36],
    [0.158, 0.40], [0.128, 0.425], [0.070, 0.435], [0.001, 0.435],
  ];
  const torso = mesh(lathe('torso3', torsoPts), outfit === 'dress' ? outerM : outerM, 0, 0, 0);
  torso.scale.set(build, 1, 0.60);
  torso.castShadow = true; torso.receiveShadow = true;
  chest.add(torso);
  // 셔츠 깃 (V)
  const collar = mesh(geo('vcollar', () => new THREE.ConeGeometry(0.062, 0.14, 8, 1, true)), shirtM, 0, 0.345, 0.036);
  collar.rotation.x = 0.18; collar.scale.set(build, 1, 0.55);
  collar.material.side = THREE.DoubleSide;
  chest.add(collar);
  // 재킷 라펠
  if (outfit === 'suit' || outfit === 'uniform' || outfit === 'trench' || outfit === 'coat') {
    for (const s of [-1, 1]) {
      const lapel = mesh(geo('lapel2', () => new THREE.BoxGeometry(0.058, 0.24, 0.014)), mat(shade(outerColor, 0.9), 0.78), s * 0.074, 0.27, 0.086);
      lapel.rotation.z = s * 0.22; lapel.rotation.y = s * 0.16; lapel.rotation.x = -0.06;
      chest.add(lapel);
      const shoulderSeam = mesh(geo('seam', () => new THREE.BoxGeometry(0.02, 0.16, 0.014)), mat(shade(outerColor, 0.86), 0.8), s * 0.145, 0.30, 0.05);
      shoulderSeam.rotation.z = s * 0.2;
      chest.add(shoulderSeam);
    }
    for (let i = 0; i < 2; i++) {
      const btn = mesh(geo('btn2', () => new THREE.SphereGeometry(0.011, 10, 8)), mat('#c9a45c', 0.35, 0.5), 0.016, 0.17 - i * 0.08, 0.098);
      chest.add(btn);
    }
  }
  if (outfit === 'knit') {
    const rib = mesh(geo('knitcollar2', () => new THREE.TorusGeometry(0.072, 0.024, 8, 18)), mat(shade(outerColor, 1.06), 0.9), 0, 0.375, 0.012);
    rib.rotation.x = Math.PI / 2; rib.scale.set(build, 1, 1);
    chest.add(rib);
    for (let i = 0; i < 5; i++) {
      const line = mesh(geo('knitline', () => new THREE.BoxGeometry(0.003, 0.22, 0.004)), mat(shade(outerColor, 0.9), 0.9), -0.06 + i * 0.03, 0.16, 0.095);
      chest.add(line);
    }
  }
  // 트렌치 벨트 · 코트 자락
  if (outfit === 'trench' || outfit === 'coat') {
    const belt = mesh(geo('belt2', () => new THREE.CylinderGeometry(0.152, 0.152, 0.04, 20)), mat(shade(outerColor, 0.6), 0.7), 0, 0.02, 0);
    belt.scale.z = 0.66;
    spine.add(belt);
    const buckle = mesh(geo('buckle2', () => new THREE.BoxGeometry(0.045, 0.03, 0.012)), mat('#c9a45c', 0.35, 0.6), 0, 0.02, 0.098);
    spine.add(buckle);
    const skirt = mesh(lathe('coatskirt2', [[0.15, 0], [0.165, -0.10], [0.19, -0.26], [0.205, -0.38], [0.20, -0.40]]), mat(outerColor, 0.85), 0, 0.0, 0);
    skirt.material.side = THREE.DoubleSide;
    skirt.scale.z = 0.72;
    spine.add(skirt);
  }
  if (outfit === 'dress') {
    const skirt = mesh(lathe('dresskirt2', [[0.145, 0], [0.16, -0.10], [0.20, -0.26], [0.235, -0.42], [0.232, -0.44]]), mat(outerColor, 0.85), 0, 0.0, 0);
    skirt.material.side = THREE.DoubleSide;
    skirt.scale.z = 0.8;
    spine.add(skirt);
  }

  /* --- 어깨 · 팔 (둥근 어깨캡 + 이어진 소매) --- */
  const shoulders = [], elbows = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group();
    sh.position.set(s * 0.152 * build, 0.345, 0);
    const cap = mesh(geo('shoulder2', () => new THREE.SphereGeometry(0.060, 14, 12)), outerM, 0, 0.0, 0);
    cap.scale.set(0.98, 0.80, 0.92); cap.castShadow = true;
    sh.add(cap);
    const upper = mesh(geo('upperarm2', () => new THREE.CapsuleGeometry(0.044 * build, 0.20, 6, 14)), outerM, 0, -0.135, 0);
    upper.castShadow = true;
    sh.add(upper);
    const el = new THREE.Group();
    el.position.set(0, -0.255, 0);
    const forearmM = (outfit === 'shirt' || outfit === 'dress') ? skinM : outerM;
    const ball = mesh(geo('elbowball', () => new THREE.SphereGeometry(0.046, 12, 10)), forearmM, 0, 0, 0);
    ball.scale.set(1, 0.95, 0.95);
    el.add(ball);
    const fore = mesh(geo('forearm2', () => new THREE.CapsuleGeometry(0.040 * build, 0.175, 6, 14)), forearmM, 0, -0.115, 0);
    fore.castShadow = true;
    el.add(fore);
    const wrist = mesh(geo('wrist', () => new THREE.SphereGeometry(0.032, 10, 8)), skinM, 0, -0.212, 0);
    wrist.scale.set(1, 0.85, 1);
    el.add(wrist);
    const hand = mesh(geo('hand2', () => new THREE.BoxGeometry(0.05, 0.095, 0.034)), skinM, 0, -0.268, 0.004);
    hand.castShadow = true;
    el.add(hand);
    sh.add(el);
    chest.add(sh);
    shoulders.push(sh); elbows.push(el);
  }

  /* --- 목 · 머리 --- */
  const neck = mesh(geo('neck2', () => new THREE.CylinderGeometry(0.042, 0.050, 0.12, 14)), skinM, 0, 0.408, 0.004);
  neck.scale.set(build, 1, 0.9);
  chest.add(neck);
  const head = new THREE.Group();
  head.position.set(0, 0.462, 0);
  chest.add(head);
  // 두개골 (달걀형) + 턱
  const skull = mesh(geo('skull2', () => new THREE.SphereGeometry(0.103, 24, 18)), skinM, 0, 0.076, 0);
  skull.scale.set(0.94, 1.08, 0.97); skull.castShadow = true;
  head.add(skull);
  const jaw = mesh(geo('jaw2', () => new THREE.SphereGeometry(0.078, 18, 14)), skinM, 0, 0.026, 0.012);
  jaw.scale.set(0.92, 0.82, 0.9);
  head.add(jaw);
  const chin = mesh(geo('chin', () => new THREE.SphereGeometry(0.04, 14, 10)), skinM, 0, -0.004, 0.048);
  chin.scale.set(0.9, 0.8, 0.8);
  head.add(chin);
  // 귀
  for (const s of [-1, 1]) {
    const ear = mesh(geo('ear2', () => new THREE.SphereGeometry(0.021, 10, 8)), skinM, s * 0.092, 0.072, 0.0);
    ear.scale.set(0.42, 1.05, 0.72);
    head.add(ear);
  }
  // 눈 (흰자 + 홍채 + 눈꺼풀)
  const eyeWhiteM = mat('#f9f7f3', 0.35);
  const irisM = mat(cfg.eyeColor || R(['#3a2a1e', '#241a14', '#4a6a7a', '#5a4a2a']), 0.28);
  for (const s of [-1, 1]) {
    const white = mesh(geo('eyew2', () => new THREE.SphereGeometry(0.019, 12, 10)), eyeWhiteM, s * 0.037, 0.086, 0.086);
    white.scale.set(1, 0.62, 0.55);
    head.add(white);
    const iris = mesh(geo('iris2', () => new THREE.SphereGeometry(0.0098, 10, 8)), irisM, s * 0.037, 0.086, 0.0955);
    iris.scale.set(1, 1, 0.5);
    head.add(iris);
    const pupil = mesh(geo('pupil', () => new THREE.SphereGeometry(0.0042, 8, 6)), mat('#1a1410', 0.3), s * 0.037, 0.086, 0.0995);
    pupil.scale.set(1, 1, 0.5);
    head.add(pupil);
    const lid = mesh(geo('lid2', () => new THREE.BoxGeometry(0.042, 0.0055, 0.007)), mat(shade(skin, 0.9), 0.75), s * 0.037, 0.0968, 0.0915);
    lid.rotation.z = s * 0.08;
    head.add(lid);
    const brow = mesh(geo('brow2', () => new THREE.BoxGeometry(0.036, 0.0055, 0.006)), hairM, s * 0.038, 0.109, 0.0905);
    brow.rotation.z = s * 0.1;
    head.add(brow);
  }
  // 코
  const nose = mesh(geo('nose2', () => new THREE.ConeGeometry(0.0125, 0.032, 8)), mat(shade(skin, 1.02), 0.75), 0, 0.064, 0.094);
  nose.rotation.x = Math.PI / 2.05;
  head.add(nose);
  // 입술
  const lipM = mat(cfg.lip || (sex === 'f' ? '#c08079' : '#ab746d'), 0.62);
  const lips = mesh(geo('lips2', () => new THREE.SphereGeometry(0.017, 12, 8)), lipM, 0, 0.036, 0.0905);
  lips.scale.set(1.7, 0.42, 0.5);
  head.add(lips);

  /* --- 헤어: 두피를 감싸는 캡 + 스타일 --- */
  const capGeo = geo('haircap2', () => new THREE.SphereGeometry(0.104, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.4));
  const cap = mesh(capGeo, hairM, 0, 0.075, -0.008);
  cap.scale.set(1.07, 1.05, 1.07);
  head.add(cap);
  // 뒷머리 (목덜미)
  const nape = mesh(geo('nape', () => new THREE.SphereGeometry(0.098, 18, 14, Math.PI * 0.15, Math.PI * 1.7, 0, Math.PI * 0.62)), hairM, 0, 0.06, -0.012);
  nape.scale.set(1.03, 1.12, 1.0);
  head.add(nape);
  const sideLock = (s, len = 0.10, sx = 0.075) => {
    const lock = mesh(geo('sidelock' + len.toFixed(2), () => new THREE.CapsuleGeometry(0.026, len, 6, 12)), hairM, s * sx, 0.05 - len * 0.35, 0.004);
    lock.scale.set(0.75, 1, 0.9);
    head.add(lock);
  };
  if (hairStyle === 'bob') {
    for (const s of [-1, 1]) sideLock(s, 0.11, 0.078);
    const back = mesh(geo('bobback2', () => new THREE.SphereGeometry(0.099, 16, 12)), hairM, 0, 0.045, -0.028);
    back.scale.set(0.97, 1.15, 0.78);
    head.add(back);
  } else if (hairStyle === 'long') {
    for (const s of [-1, 1]) sideLock(s, 0.15, 0.08);
    const back = mesh(geo('longback2', () => new THREE.CapsuleGeometry(0.075, 0.24, 8, 14)), hairM, 0, -0.055, -0.052);
    back.scale.set(1.05, 1, 0.55);
    head.add(back);
  } else if (hairStyle === 'ponytail') {
    for (const s of [-1, 1]) sideLock(s, 0.075, 0.078);
    const tie = mesh(geo('tie2', () => new THREE.SphereGeometry(0.024, 10, 8)), hairM, 0, 0.052, -0.105);
    head.add(tie);
    const tail = mesh(geo('tail2', () => new THREE.CapsuleGeometry(0.028, 0.20, 8, 12)), hairM, 0, -0.04, -0.145);
    tail.rotation.x = -0.28;
    tail.scale.set(1, 1, 0.8);
    head.add(tail);
  } else if (hairStyle === 'crop') {
    cap.scale.set(0.97, 0.96, 1.0);
  } else if (hairStyle === 'wavy') {
    for (let i = 0; i < 6; i++) {
      const a = -1.35 + i * 0.54;
      const curl = mesh(geo('curl2', () => new THREE.SphereGeometry(0.042, 12, 10)), hairM, Math.sin(a) * 0.088, 0.03 - Math.abs(i - 2.5) * 0.012, Math.cos(a) * 0.045 - 0.03);
      curl.scale.set(1, 1.35, 0.85);
      head.add(curl);
    }
    const back = mesh(geo('waveback2', () => new THREE.SphereGeometry(0.098, 16, 12)), hairM, 0, 0.035, -0.045);
    back.scale.set(1.0, 1.3, 0.7);
    head.add(back);
  } else if (hairStyle === 'bun') {
    const bun = mesh(geo('bun2', () => new THREE.SphereGeometry(0.046, 14, 12)), hairM, 0, 0.105, -0.082);
    bun.scale.set(1, 0.95, 0.9);
    head.add(bun);
    for (const s of [-1, 1]) sideLock(s, 0.06, 0.08);
  } else if (hairStyle === 'part') {
    for (const s of [-1, 1]) {
      const half = mesh(geo('parthalf2', () => new THREE.SphereGeometry(0.103, 18, 14, 0, Math.PI, 0, Math.PI * 0.5)), hairM, s * 0.008, 0.086, 0);
      half.scale.set(1.0, 0.92, 1.02);
      half.rotation.y = s > 0 ? Math.PI : 0;
      head.add(half);
    }
    sideLock(1, 0.09, 0.085);
  }

  /* --- 안경 (얇은 프레임) --- */
  if (hasGlasses) {
    const frameM = mat(isVip ? '#c9a45c' : '#3a3a3e', 0.35, 0.45);
    for (const s of [-1, 1]) {
      const rim = mesh(geo('grim2', () => new THREE.TorusGeometry(0.026, 0.0032, 5, 18)), frameM, s * 0.037, 0.086, 0.091);
      rim.scale.set(1.12, 0.92, 1);
      head.add(rim);
      const arm = mesh(geo('garm', () => new THREE.BoxGeometry(0.0035, 0.0035, 0.085)), frameM, s * 0.077, 0.088, 0.05);
      head.add(arm);
    }
    const bridge = mesh(geo('bridge2', () => new THREE.BoxGeometry(0.016, 0.003, 0.003)), frameM, 0, 0.09, 0.093);
    head.add(bridge);
  }

  /* --- 직원 명찰 · 배지 --- */
  if (isStaff) {
    const tag = mesh(geo('nametag2', () => new THREE.BoxGeometry(0.05, 0.022, 0.004)), mat('#f7f1e4', 0.5), 0.082, 0.265, 0.088);
    tag.rotation.z = -0.04;
    chest.add(tag);
    const gradeColor = grade >= 3 ? '#e8c98a' : grade === 2 ? '#c9ccd2' : '#c58b62';
    for (let i = 0; i < 3; i++) {
      const star = mesh(geo('star2', () => new THREE.BoxGeometry(0.008, 0.008, 0.003)), mat(gradeColor, 0.4, 0.5), 0.068 + i * 0.011, 0.288, 0.089);
      star.visible = i < grade;
      chest.add(star);
    }
    const scarf = mesh(geo('scarf2', () => new THREE.TorusGeometry(0.06, 0.010, 6, 18)), mat(grade >= 3 ? '#8a1f2a' : '#7a3b4a', 0.75), 0, 0.383, 0.006);
    scarf.rotation.x = Math.PI / 2;
    scarf.scale.set(build, 1, 0.9);
    chest.add(scarf);
  }

  /* --- 가방 --- */
  if (hasBag) {
    const bagM = mat(bagColor || '#3a2a1e', 0.62, 0.04);
    const bag = new THREE.Group();
    bag.position.set(0.205, 0.9, 0.03);
    const bodyB = mesh(geo('bagbody2', () => new THREE.BoxGeometry(0.15, 0.19, 0.065)), bagM, 0, 0, 0);
    bodyB.castShadow = true;
    bag.add(bodyB);
    const flap = mesh(geo('bagflap2', () => new THREE.BoxGeometry(0.155, 0.085, 0.012)), mat(shade(bagColor || '#3a2a1e', 0.82), 0.55), 0, 0.038, 0.038);
    bag.add(flap);
    const handle = mesh(geo('baghandle2', () => new THREE.TorusGeometry(0.055, 0.007, 5, 16, Math.PI)), bagM, 0, 0.095, 0);
    bag.add(handle);
    body.add(bag);
    g.userData.bag = bag;
  }

  g.scale.setScalar(height);
  g.userData = {
    ...g.userData,
    role, sex, legs, knees, shoulders, elbows, chest, spine, head, body, hairStyle, isStaff, grade,
    phase: Math.random() * 6.28, vip: isVip,
    outerColor, bottomColor, skin, hairColor,
  };
  return g;
}

/* ============ 인물 ============ */
// 실사 비율 Rocketbox 아바타(people.js)를 그룹에 붙인다. 모델을 못 받으면 기본 프리미티브 인물로 대체.
export function makePerson(cfg = {}) {
  const look = personLook(cfg);
  const g = new THREE.Group();
  g.scale.setScalar(1);
  g.userData = {
    role: look.role, sex: look.sex, isStaff: look.role === 'staff', grade: cfg.grade || 1,
    vip: look.role === 'vip', phase: Math.random() * 6.28, look,
    outerColor: look.top, bottomColor: look.bottom, skin: look.skin, hairColor: look.hair,
  };
  if (peopleFailed()) {
    const p = makePersonPrimitive(cfg);
    return p;
  }
  preloadPeople();
  attachPerson(g, look);
  g.userData.speed = cfg.speed || 1.2;
  return g;
}

/* ============ 걷기 · 대기 · 업무 · 좌식 포즈 ============ */
export function poseHuman(ud, t, mode, dt, phase) {
  if (!ud) return;
  if (ud.skinned) { poseSkinned(ud, t, mode, dt, ud.speed || 1.2); return; }
  if (!ud.legs || !ud.knees || !ud.shoulders) return;   // 리그가 아직 없는(로딩 중) 인물
  const p = ud.phase;
  const walk = mode === 'walk' ? 1 : 0;
  ud.walkBlend = (ud.walkBlend ?? 0) + (walk - (ud.walkBlend ?? 0)) * Math.min(1, dt * 9);
  const w = ud.walkBlend;
  const sw = Math.sin(p) * 0.62 * w;
  ud.legs[0].rotation.x = sw;
  ud.legs[1].rotation.x = -sw;
  const kneeL = Math.max(0, Math.sin(p + 1.2)) * 0.55 * w;
  const kneeR = Math.max(0, Math.sin(p + 1.2 + Math.PI)) * 0.55 * w;
  ud.knees[0].rotation.x = kneeL;
  ud.knees[1].rotation.x = kneeR;
  ud.shoulders[0].rotation.x = -sw * 0.72;
  ud.shoulders[1].rotation.x = sw * 0.72;
  ud.shoulders[0].rotation.z = 0.06 + Math.abs(sw) * 0.1;
  ud.shoulders[1].rotation.z = -0.06 - Math.abs(sw) * 0.1;
  ud.elbows[0].rotation.x = -0.12 - Math.max(0, -sw) * 0.5;
  ud.elbows[1].rotation.x = -0.12 - Math.max(0, sw) * 0.5;
  ud.spine.rotation.z = Math.sin(p) * 0.02 * w;
  ud.spine.rotation.x = 0.02 + w * 0.02;
  ud.chest.position.y = 0.10 + Math.abs(Math.sin(p)) * 0.012 * w;
  ud.head.rotation.y = Math.sin(t * 0.6 + ud.phase) * 0.08 * (1 - w);

  if (mode === 'idle') {
    ud.shoulders[0].rotation.z = 0.07 + Math.sin(t * 0.9) * 0.012;
    ud.shoulders[1].rotation.z = -0.07 - Math.sin(t * 0.9) * 0.012;
    ud.chest.position.y = 0.10 + Math.sin(t * 1.1) * 0.003;
    ud.head.rotation.y = Math.sin(t * 0.5 + ud.phase) * 0.16;
    ud.chest.rotation.y = Math.sin(t * 0.4 + ud.phase) * 0.05;
  } else if (mode === 'work') {
    const a = Math.sin(t * 5.2 + ud.phase);
    ud.shoulders[1].rotation.x = -0.55 + a * 0.32;
    ud.elbows[1].rotation.x = -0.7 + a * 0.25;
    ud.shoulders[0].rotation.x = -0.2 + Math.sin(t * 2.2) * 0.05;
    ud.head.rotation.x = 0.22;
    ud.chest.rotation.y = -0.08;
  } else if (mode === 'sit') {
    ud.legs[0].rotation.x = -1.45; ud.legs[1].rotation.x = -1.45;
    ud.knees[0].rotation.x = 1.35; ud.knees[1].rotation.x = 1.35;
    ud.shoulders[0].rotation.x = -0.35; ud.shoulders[1].rotation.x = -0.3;
    ud.elbows[0].rotation.x = -0.7; ud.elbows[1].rotation.x = -0.65;
    ud.spine.rotation.x = 0.04;
    ud.head.rotation.y = Math.sin(t * 0.7) * 0.2;
  } else if (mode === 'scan') {
    const a = Math.sin(t * 6.4 + ud.phase);
    ud.shoulders[1].rotation.x = -0.9 + a * 0.4;
    ud.elbows[1].rotation.x = -0.6;
    ud.head.rotation.x = 0.25;
  }
  if (mode !== 'sit') {
    ud.body.position.y = Math.abs(Math.sin(p * 2)) * 0.02 * w;
  }
}

/* ============ NPC 실시간 장애물 회피(스티어링·슬라이딩) + 스턱 탈출 ============
   · 전방(최대 1.05m)에 콜라이더·다른 NPC가 보이면 직진을 멈추고 좌/우 ±30°·±60°·±90°를
     레이(박스) 체크해 뚫린 쪽으로 부드럽게 조향한다.
   · 콜라이더 경계에 닿으면 축 분리·접선 슬라이딩으로 미끄러진다(정면으로 박아 멈추지 않는다).
   · 1.25초 동안 0.15m도 못 움직이면 스턱 — 그 층의 열린 통로 노드를 중간 경유지로 빠져나온다.
   · 모든 검사는 층별 콜라이더 캐시를 쓰는 가벼운 2D AABB 뿐이다. */
const STEER_DEG = Math.PI / 180;
const STEER_OFFSETS = [30 * STEER_DEG, -30 * STEER_DEG, 60 * STEER_DEG, -60 * STEER_DEG, 90 * STEER_DEG, -90 * STEER_DEG];
const STEER_LOOK = 1.05;      // 전방 감지 거리(m)
const STEER_SENSE_R = 0.30;   // 전방 박스 반경(m)
const STEER_TURN = 5.4;       // 조향각 보간 속도(rad/s)
const STEER_PROBE = 0.95;     // ±30/60/90° 후보 레이 길이(m)
const NPC_HALF_W = 0.50;      // 다른 NPC를 피할 때 옆 반폭(m)
const STUCK_WINDOW = 1.25;    // 스턱 판정 창(초)
const STUCK_MIN_MOVE = 0.15;  // 이 창에서 이만큼도 못 움직이면 갇힘(m)

/* 전방에 있는 다른 NPC(손님·진열 직원·캐셔·플레이어)까지의 거리 — 없으면 maxD */
function npcAheadDist(self, game, ly, x, z, ux, uz, maxD, halfW = NPC_HALF_W) {
  const G = game.G || game;
  let best = maxD;
  const test = (o) => {
    if (!o || o === self || o.alive === false) return;
    const ol = (o.layer !== undefined) ? o.layer : 0;
    if (ol !== ly) return;
    const px = o.pos ? o.pos.x : o.x, pz = o.pos ? o.pos.z : o.z;
    const rx = px - x, rz = pz - z;
    const along = rx * ux + rz * uz;
    if (along <= 0.05 || along >= best) return;
    if (Math.abs(rx * uz - rz * ux) < halfW) best = along;
  };
  if (G && G.customers) for (const o of G.customers) test(o);
  if (G && G.staff) {
    if (G.staff.stocker) test(G.staff.stocker);
  }
  if (G && G.boothStaff) {
    for (const k in G.boothStaff) { const st = G.boothStaff[k]; if (st && st.actor) test(st.actor); }
  }
  // 상주 NPC(경비원·배달원) — 1F(layer 0)
  for (const a of (game.ambient || [])) {
    if (a && a.group) test({ pos: a.group.position, layer: 0, alive: true });
  }
  const pl = game.player;
  if (pl && pl.layer === undefined && pl.floor === ly) {
    const rx = pl.pos.x - x, rz = pl.pos.z - z;
    const along = rx * ux + rz * uz;
    if (along > 0.05 && along < best && Math.abs(rx * uz - rz * ux) < 0.82) best = along;
  }
  return best;
}

/* 목표 지점을 향해 한 걸음 — 막히면 조향하고 닿으면 슬라이딩한다. */
function npcSteerStep(self, game, dt, target, ly, step, radius, useNpc = true) {
  const nav = game.nav;
  const px = self.pos.x, pz = self.pos.z;
  const dx = target.x - px, dz = target.z - pz;
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-4) return;
  const ux = dx / dist, uz = dz / dist;
  const look = Math.min(STEER_LOOK, dist + 0.12);   // 목표를 살짝 지난 곳까지만 본다(목표 뒤 벽 때문에 목표 앞에서 돌지 않게)
  let wantAng = 0;
  const fwdCol = nav.clearDist(ly, px, pz, ux, uz, look, STEER_SENSE_R);
  const npcMax = Math.min(look, STEER_PROBE);
  const fwdNpc = useNpc ? npcAheadDist(self, game, ly, px, pz, ux, uz, npcMax) : npcMax;
  const blocked = fwdCol < look - 1e-4 || fwdNpc < npcMax - 1e-4;
  if (blocked) {
    const probe = Math.min(STEER_PROBE, Math.max(0.45, dist + 0.1));
    let best = null;
    for (const off of STEER_OFFSETS) {
      const ca = Math.cos(off), sa = Math.sin(off);
      const rx = ux * ca - uz * sa, rz = ux * sa + uz * ca;
      const cl = nav.clearDist(ly, px, pz, rx, rz, probe, 0.28);
      const nl = useNpc ? npcAheadDist(self, game, ly, px, pz, rx, rz, probe) : probe;
      const freeD = Math.min(cl, nl);
      if (freeD < Math.min(0.35, probe * 0.6)) continue;
      const absDeg = Math.abs(off) / STEER_DEG;
      let score = freeD - absDeg * 3.5e-3;             // 30° −0.105 · 60° −0.21 · 90° −0.315
      if ((self._steerAng || 0) * off > 0) score += 0.12;   // 같은 쪽 유지 — 좌우로 떨지 않게
      if (!best || score > best.score) best = { off, score };
    }
    if (best) wantAng = best.off;
    else wantAng = self._steerAng || 90 * STEER_DEG;    // 사방 막힘 — 직전 조향(없으면 오른쪽) 유지
    // 좁은 코너에서 ±30/60/90° 가 매 프레임 뒤집히며 빙빙 도는 것을 막는다:
    //   회피 방향을 정하면 1.6초 동안 락(lock)해서 한 방향으로 확실히 빠져나오게 한다.
    self._avoidHold = 0.22;
    if (!((self._avoidLockT || 0) > 0.35)) { self._avoidLockAng = wantAng; self._avoidLockT = 1.6; }
  } else if (self._avoidHold > 0) {
    self._avoidHold -= dt;
    wantAng = self._steerAng || 0;
  }
  if ((self._avoidLockT || 0) > 0) {
    self._avoidLockT -= dt;
    if (self._avoidLockT > 0) wantAng = (self._avoidLockAng ?? wantAng);
  }
  let da = wantAng - (self._steerAng || 0);
  const maxTurn = STEER_TURN * dt;
  if (da > maxTurn) da = maxTurn; else if (da < -maxTurn) da = -maxTurn;
  self._steerAng = (self._steerAng || 0) + da;
  if (!blocked && self._avoidHold <= 0 && Math.abs(self._steerAng) < 0.004) self._steerAng = 0;
  const ca = Math.cos(self._steerAng), sa = Math.sin(self._steerAng);
  const vx = ux * ca - uz * sa, vz = ux * sa + uz * ca;
  const can = (x, z) => nav.pointFree(ly, x, z, radius) && !(self.blockedByPlayer && self.blockedByPlayer(x, z, ly));
  const mx = vx * step, mz = vz * step;
  let ox = 0, oz = 0;
  if (can(px + mx, pz + mz)) { ox = mx; oz = mz; }
  else {
    // 축 분리 슬라이딩 — 벽에 정면으로 박지 않고 남은 축으로 접선 이동
    if (can(px + mx, pz)) ox = mx;
    if (can(px + ox, pz + mz)) oz = mz;
    if (!ox && !oz) {
      const sign = self._steerAng >= 0 ? 1 : -1;
      const tx = -uz * sign, tz = ux * sign;
      if (can(px + tx * step, pz)) ox = tx * step;
      if (can(px + ox, pz + tz * step)) oz = tz * step;
      if (!ox && !oz) {
        if (can(px - tx * step, pz)) ox = -tx * step;
        if (can(px + ox, pz - tz * step)) oz = -tz * step;
      }
      if (ox || oz) self._steerAng = sign * 90 * STEER_DEG;   // 접선 방향 고정
    }
  }
  self.pos.x = px + ox; self.pos.z = pz + oz;
  self._moveAng = Math.atan2(vx, vz);
}

/* 스턱 판정 창 — 1.25초마다 창 시작점 대비 0.15m 미만이면 true */
function npcStuckTick(self, dt) {
  if (self._stuckSX === undefined) { self._stuckSX = self.pos.x; self._stuckSZ = self.pos.z; self._stuckT = 0; return false; }
  self._stuckT = (self._stuckT || 0) + dt;
  if (self._stuckT < STUCK_WINDOW) return false;
  const moved = Math.hypot(self.pos.x - self._stuckSX, self.pos.z - self._stuckSZ);
  self._stuckT = 0; self._stuckSX = self.pos.x; self._stuckSZ = self.pos.z;
  return moved < STUCK_MIN_MOVE;
}

function npcApplyPath(self, points, cb, layerHint) {
  const mapped = points.map((p) => ({ x: p.x, z: p.z, layer: p.layer ?? layerHint ?? self.layer }));
  self.path = mapped;
  self.onArrive = cb || null;
  self.moving = mapped.length > 0;
  self._steerAng = 0; self._avoidHold = 0;
  self._avoidLockT = 0; self._avoidLockAng = 0;
  self._stuckT = 0; self._stuckSX = undefined; self._stuckSZ = undefined;
}

/* 스턱 탈출 — 몸이 콜라이더 안이면 가장 가까운 열린 칸으로, 아니면 이 층의 열린 통로
   노드(웨이포인트) 중 가장 가까운 곳을 중간 경유지로 잡아 빠져나온 뒤 원래 목적지로 잇는다. */
function npcRecoverStuck(self, game, radius) {
  const nav = game.nav;
  const dest = self.dest ? { ...self.dest } : null;
  const origCb = self.onArrive;
  if (self.escapeToFreeNode && self.escapeToFreeNode()) {
    if (dest) {
      const p = nav.findPath(self.pos.x, self.pos.z, self.layer, dest.x, dest.z, dest.layer ?? self.layer);
      if (p && p.length) { npcApplyPath(self, p, origCb, dest.layer ?? self.layer); self.dest = dest; }
    } else if (origCb) { self.onArrive = origCb; }
    return true;
  }
  const via = nav.escapeWaypoint(self.layer, self.pos.x, self.pos.z, radius);
  if (!via) {
    if (dest) {
      const p = nav.findPath(self.pos.x, self.pos.z, self.layer, dest.x, dest.z, dest.layer ?? self.layer);
      if (p && p.length) { npcApplyPath(self, p, origCb, dest.layer ?? self.layer); self.dest = dest; }
    }
    return false;
  }
  const p1 = nav.findPath(self.pos.x, self.pos.z, self.layer, via.x, via.z, self.layer);
  if (!p1 || !p1.length) return false;
  npcApplyPath(self, p1, () => {
    if (self.alive === false) return;
    if (dest) {
      const p2 = nav.findPath(self.pos.x, self.pos.z, self.layer, dest.x, dest.z, dest.layer ?? self.layer);
      if (p2 && p2.length) { npcApplyPath(self, p2, origCb, dest.layer ?? self.layer); self.dest = dest; return; }
    }
    // 재경로 실패 — 경유지(통로 한복판)에서 도착 콜백을 부르지 않는다(MGD-009: 가짜 도착 금지).
    // 호출자(updateCustomers 의 browse watchdog 등)가 이 상태를 보고 안전하게 복귀한다.
    self._arriveFailed = true;
    self.onArrive = null;
    self.moving = false;
    self.path = [];
  }, self.layer);
  if (dest) self.dest = dest;
  return true;
}

/* ============ 손님 ============ */
export class Customer {
  constructor(game, opts = {}) {
    this.game = game;
    this.scene = game.scene;
    this.vip = !!opts.vip;
    this.shady = !!opts.shady;
    this.child = !!opts.child;
    // 🏃 오픈런 손님 — 정문 앞 대기줄 → 영업 오픈 순간 돌진 입장, 구매 +1~2개 · 평판 보너스 +1~2 PT
    this.openRunner = !!opts.openRunner;
    this.rush = false;
    this.openRunPaid = false;
    this.openRunQty = 0;
    this.openRunPt = 1 + (Math.random() < 0.5 ? 1 : 0);
    this.group = makePerson({ role: this.vip ? 'vip' : 'customer', sex: opts.sex, child: this.child });
    this.scene.add(this.group);
    this.group.position.set(opts.x ?? 0, 0, opts.z ?? 26);
    this.group.rotation.y = opts.yaw ?? Math.PI;
    this.speed = rnd(0.92, 1.12) * (this.vip ? 0.95 : 1);
    this.path = [];
    this.layer = opts.layer ?? 0;
    this.onArrive = null;
    this.moving = false;
    this.state = 'enter';
    this.basket = [];
    this.wants = this.child ? 1 : this.vip ? 3 + Math.floor(Math.random() * 3) : 1 + (Math.random() > 0.55 ? 1 : 0);
    if (this.child) this.speed *= 1.06;
    const promo = game && game.G && game.G.promo;
    if (promo && promo.active) this.wants = Math.max(this.wants, Math.ceil(this.wants * 1.4) + 1);
    this.wantsGift = this.vip ? true : Math.random() < 0.34;
    if (this.openRunner) this.wantsGift = false;   // 오픈런 손님은 한정 상품 사재기 모드 — 선물 포장 요청 없음
    this.patience = 999;
    this.alive = true;
    this.trail = [];
    this.trailT = 0;
    this.bubbleTimer = 0;
    this.sprite = null;
    this.car = null;
    this.carBay = null;
    this.browseCount = 0;
    this.lane = Math.random() < 0.5 ? -1 : 1;   // 정문 통과 레인 — 좌/우로 갈라 겹쳐 맴돌지 않게
    this._stuckFor = 0;
    this._stuckT = 0;
    this._stuckSX = undefined;
    this._stuckSZ = undefined;
    this._lastX = 0;
    this._lastZ = 0;
    this._steerAng = 0;
    this._avoidHold = 0;
    this._moveAng = null;
    this.ate = false;
    this.satisfied = false;
    this.startedShopping = false;
    this.zone = null;

    const shadowMat = new THREE.MeshBasicMaterial({ map: blobShadowTex(), transparent: true, opacity: 0.36, depthWrite: false });
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.82), shadowMat);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.014;
    this.shadow.renderOrder = 2;
    this.shadow.material.depthTest = true;
    this.group.add(this.shadow);

    if (this.vip) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: vipBadgeTex(), transparent: true, depthWrite: false }));
      sp.scale.set(0.34, 0.17, 1);
      sp.position.set(0, 1.92, 0);
      sp.renderOrder = 5;
      this.group.add(sp);
      this.vipSprite = sp;
    }
    if (this.openRunner) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: openRunBadgeTex(), transparent: true, depthWrite: false }));
      sp.scale.set(0.46, 0.23, 1);
      sp.position.set(0, 1.92, 0);
      sp.renderOrder = 5;
      this.group.add(sp);
      this.openRunSprite = sp;
    }
  }

  get pos() { return this.group.position; }

  setPath(points, cb, layerHint = null) {
    this.path = points.map((p) => ({ x: p.x, z: p.z, layer: p.layer ?? layerHint ?? this.layer }));
    this.onArrive = cb || null;
    this.moving = this.path.length > 0;
    this._stuckT = 0; this._stuckSX = undefined; this._steerAng = 0; this._avoidHold = 0;
    if (this.path.length) this.dest = { ...this.path[this.path.length - 1] };
  }

  /* 사장님(플레이어) 몸을 통과하지 못하게 — 최소 접근 거리 0.95m */
  blockedByPlayer(x, z, ly) {
    const pl = this.game.player;
    if (!pl || pl.floor !== ly) return false;
    const pl_ = pl.pos || pl;
    return Math.hypot(x - pl_.x, z - pl_.z) < 0.95;
  }

  repath() {
    if (!this.dest || !this.moving) return;
    const p = this.game.nav.findPath(this.pos.x, this.pos.z, this.layer, this.dest.x, this.dest.z, this.dest.layer);
    if (p && p.length) { this.path = p; this.moving = true; }
    else { this.moving = false; this.path = []; }
  }

  /* 서로 겹치지 않게 부드럽게 밀어낸다 (반경 0.84m) — 에스컬레이터 램프 위에서는 제자리 고정 */
  separate(dt) {
    // 1F 출입구 통로에서는 밀어내기 반경·세기를 낮춰 두 손님이 서로 길을 막고 빙빙 돌지 않게
    const doorZone = this.layer === 0 && Math.abs(this.pos.z - 13.5) < 4.8 && Math.abs(this.pos.x) < 6.0;
    const R = doorZone ? 0.5 : 0.84;
    if (isRampLayer(this.layer)) {
      // 램프(폭 2m)에서는 옆으로 밀리면 난간에 끼어 멈춘다 — 한 줄로만 서고 서로 밀지 않는다(제보 22·23)
      const S = this.layer === 7 ? nearestB1Stair(this.pos.x, this.pos.z) : nearestStair(this.pos.x, this.pos.z);
      if (S) this.pos.x = Math.min(Math.max(this.pos.x, S.x1 + 0.45), S.x2 - 0.45);
      return;
    }
    let ax = 0, az = 0, n = 0;
    for (const o of this.game.customers) {
      if (o === this || !o.alive || o.layer !== this.layer) continue;
      const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > R || d < 0.0001) continue;
      const w = (R - d) / R;
      ax += (dx / d) * w; az += (dz / d) * w; n++;
    }
    // 플레이어와도 떨어진다 — 손님이 사장님 몸속에 서서 시야를 가리지 않도록(최소 접근 1.1m)
    const pl = this.game.player;
    if (pl && pl.floor === this.layer) {
      const dx = this.pos.x - pl.pos.x, dz = this.pos.z - pl.pos.z;
      const d = Math.hypot(dx, dz);
      const Rp = 1.12;
      if (d < Rp && d > 0.0001) {
        const w = (Rp - d) / Rp;
        ax += (dx / d) * w * 1.7; az += (dz / d) * w * 1.7; n++;
      }
    }
    // 상주 NPC(경비원·배달원)와도 서로 몸이 겹치지 않게 부드럽게 밀어낸다
    const amb = this.game.ambient || [];
    if (this.layer === 0) {
      for (const a of amb) {
        if (!a || !a.group) continue;
        const dx = this.pos.x - a.group.position.x, dz = this.pos.z - a.group.position.z;
        const d = Math.hypot(dx, dz);
        const Ra = 0.95;
        if (d < Ra && d > 0.0001) { const w = (Ra - d) / Ra; ax += (dx / d) * w; az += (dz / d) * w; n++; }
      }
    }
    if (!n) return;
    // 정문 통로(폭 9m · 문 안팎)에서는 반발력을 낮춰 서로 밀어내며 맴돌지 않게 하되,
    //   몸이 겹칠 정도로 가까우면(0.5m 이내) 반발력을 오히려 세게 준다 — 완전 겹침 방지
    const atDoor = this.layer === 0 && Math.abs(this.pos.z - 14) < 3.6 && Math.abs(this.pos.x) < 5.4;
    let nearest = 9;
    for (const o of this.game.customers) {
      if (o === this || !o.alive || o.layer !== this.layer) continue;
      nearest = Math.min(nearest, Math.hypot(this.pos.x - o.pos.x, this.pos.z - o.pos.z));
    }
    // Phase A: 문 앞이라도 서로 몸이 겹치지 않게 — 가까울수록 반발력을 키운다(뭉침 제거)
    const k = Math.min(1, dt * 7) * (doorZone ? 0.4 : (nearest < 0.55 ? 2.1 : nearest < 0.8 ? 1.2 : 0.9));
    const nx = this.pos.x + ax * k, nz = this.pos.z + az * k;
    const ly = this.layer;
    if (this.game.nav.pointFree(ly, nx, this.pos.z, 0.2)) this.pos.x = nx;
    if (this.game.nav.pointFree(ly, this.pos.x, nz, 0.2)) this.pos.z = nz;
  }

  /* 콜라이더(매대·계산대·벽)에 몸이 끼었거나 갈 수 있는 칸이 없을 때
     가장 가까운 열린 노드로 즉시 빼낸다. 1.5초 이상 제자리면 이걸 부른다. */
  escapeToFreeNode() {
    const nav = this.game.nav;
    if (nav.pointFree(this.layer, this.pos.x, this.pos.z, 0.24) && !nav.insideCollider(this.layer, this.pos.x, this.pos.z, 0.02)) return false;
    let nf = nav.nearestFree(this.layer, this.pos.x, this.pos.z);
    if (!nf) {
      // 지금 층에서 못 찾으면 1F 바닥으로 내려보낸다
      this.layer = 0;
      nf = nav.nearestFree(0, 0, 13.2);
    }
    if (!nf) return false;
    const nx = nav.cx(nf.i), nz = nav.cz(nf.j);
    this.pos.x = nx; this.pos.z = nz;
    this.group.position.set(nx, this.group.position.y, nz);
    this.path = [];
    this.moving = false;
    return true;
  }

  goTo(x, z, layer, cb) {
    const path = this.game.nav.findPath(this.pos.x, this.pos.z, this.layer, x, z, layer ?? this.layer);
    // 경로 실패 시 도착 콜백(cb)을 절대 부르지 않는다(MGD-009) — 호출자는 반환값 false 로 실패를 처리한다
    if (!path || !path.length) { this.moving = false; this.path = []; this.onArrive = null; return false; }
    this.setPath(path, cb, layer ?? this.layer);
    return true;
  }

  bubble(text, seconds = 2.6, gold = false) {
    if (this.sprite) { this.group.remove(this.sprite); this.sprite.material.dispose(); this.sprite = null; }
    const m = new THREE.SpriteMaterial({ map: getBubble(text), transparent: true, depthWrite: false });
    if (gold) m.color.setHex(0xffe3a8);
    const sp = new THREE.Sprite(m);
    sp.scale.set(1.2, 0.52, 1);
    // d18: VIP 배지(1.92m)·퍼스널 쇼퍼 왕관(2.06~2.18m)과 겹치지 않게 말풍선을 그 위로 올린다.
    //   (예전 1.98m 에서는 왕관·VIP 배지가 말풍선 글자를 가렸다)
    sp.position.set(0, this.vip ? 2.62 : (this.openRunSprite ? 2.36 : 1.98), 0);
    sp.renderOrder = 6;
    this.group.add(sp);
    this.sprite = sp;
    this.bubbleTimer = seconds;
  }

  update(dt, t) {
    if (!this.alive) return;
    if (!this.moving || !isRampLayer(this.layer)) this.separate(dt);   // 이동 중에도(램프 제외) 서로 겹치지 않게
    if (this.moving && this.path.length) {
      let target = this.path[0];
      let dx = target.x - this.pos.x, dz = target.z - this.pos.z;
      let dist = Math.hypot(dx, dz);
      if (dist < 0.45) {
        this.layer = target.layer;
        this.path.shift();
        this._steerAng = 0; this._avoidHold = 0; this._avoidLockT = 0; this._avoidLockAng = 0;
        if (!this.path.length) {
          this.moving = false;
          this._stuckT = 0; this._stuckSX = undefined;
          const cb = this.onArrive; this.onArrive = null;
          if (cb) cb(this);
        }
        target = this.path[0];
        this._stuckT = 0; this._stuckSX = undefined;   // 경유지 하나 건넜다 — 스턱 창 새로 시작
        if (target) { dx = target.x - this.pos.x; dz = target.z - this.pos.z; dist = Math.hypot(dx, dz); }
      }
      if (target && dist >= 0.45) {
        // ── 스턱 감지: 1.25초 동안 0.15m도 못 움직였으면 갇힘 → 열린 통로 노드로 탈출
        if (npcStuckTick(this, dt)) {
          const onRampNow = isRampLayer(this.layer) || (isRampLayer(target.layer) && this.game.nav.pointFree(target.layer, this.pos.x, this.pos.z, 0.24));
          if (onRampNow) {
            // 램프에서 멈추면 제자리에서 빼내지 말고, 지금 향하는 쪽(위/아래)으로 다시 길을 낸다
            //   d37: 2F 램프(layer 2)도 B1 램프(layer 7)도 위쪽(2F·1F)이 z 감소(북)다
            const goingUp = target.z < this.pos.z;
            const ly0 = isRampLayer(this.layer) ? this.layer : target.layer;
            const p2 = this.game.nav.findPath(this.pos.x, this.pos.z, ly0, this.pos.x, this.pos.z + (goingUp ? -1.0 : 1.0) * 2.4, ly0);
            if (p2 && p2.length) {
              const origCb = this.onArrive, dest0 = this.dest ? { ...this.dest } : null;
              npcApplyPath(this, p2, () => {
                if (this.alive === false) return;
                if (dest0) {
                  const p3 = this.game.nav.findPath(this.pos.x, this.pos.z, this.layer, dest0.x, dest0.z, dest0.layer ?? this.layer);
                  if (p3 && p3.length) { this.setPath(p3, origCb, dest0.layer ?? this.layer); this.dest = dest0; return; }
                }
                // 램프에서 재경로 실패 — 도착 콜백을 부르지 않는다(MGD-009: 가짜 도착 금지)
                this._arriveFailed = true;
                this.onArrive = null;
                this.moving = false;
                this.path = [];
              }, ly0);
              this.dest = dest0;
            } else if (this.dest) this.repath();
          } else {
            npcRecoverStuck(this, this.game, 0.24);
          }
        }
        if (this.moving && this.path.length) {
          const t2 = this.path[0];
          const ddx = t2.x - this.pos.x, ddz = t2.z - this.pos.z;
          const d2 = Math.hypot(ddx, ddz);
          if (d2 >= 0.45) {
            const nav = this.game.nav;
            const tgtLayer = t2.layer;
            const thisRamp = isRampLayer(this.layer), tgtRamp = isRampLayer(tgtLayer);
            let tl = tgtLayer;
            // 램프 입구·출구 길목 — 서로 다른 층(층↔램프) 사이를 넘어갈 때
            //   · 층→램프: 아직 램프 영역에 못 들어섰으면 지금 층 기준으로 램프 입구까지 조향해 걷는다
            //   · 램프→층: 아직 층 바닥이 막혀 있으면 램프 위에서 계속 쐐기처럼 빠져나온다
            let approach = false;
            if (!thisRamp && tgtRamp) {
              if (!nav.pointFree(tgtLayer, this.pos.x, this.pos.z, 0.24)) { tl = this.layer; approach = true; }
            } else if (thisRamp && !tgtRamp) {
              if (!nav.pointFree(tgtLayer, this.pos.x, this.pos.z, 0.24)) tl = this.layer;
            }
            const rampMove = thisRamp || (tgtRamp && tl === tgtLayer);
            const rampBoost = ((isRampLayer(this.layer) || isRampLayer(tgtLayer)) && this.game.G && (this.game.G.transport.escalator || this.layer === 7 || tgtLayer === 7)) ? 1.45 : 1;
            // Phase C — 타임세일 중에는 손님 걸음이 빨라진다(구매 가속 연출)
            const saleBoost = (this.game.G && this.game.G.sale && this.game.G.sale.active) ? 1.15 : 1;
            // 🏃 오픈런 돌진 — 매대에 도착(browse)할 때까지 빠르게 달린다
            const rushBoost = this.rush ? 1.75 : 1;
            const step = Math.min(d2, this.speed * dt * this.game.speedScale * rampBoost * saleBoost * rushBoost);
            if (rampMove) {
              // 램프 위·길목은 옆으로 새지 않게 기존 축 분리 이동 그대로
              const nx = this.pos.x + (ddx / d2) * step;
              const nz = this.pos.z + (ddz / d2) * step;
              if (this.game.nav.pointFree(tl, nx, this.pos.z, 0.24) && !this.blockedByPlayer(nx, this.pos.z, tl)) this.pos.x = nx;
              if (this.game.nav.pointFree(tl, this.pos.x, nz, 0.24) && !this.blockedByPlayer(this.pos.x, nz, tl)) this.pos.z = nz;
              this._moveAng = Math.atan2(ddx, ddz);
            } else {
              // 실시간 장애물 회피(스티어링) + 경계 슬라이딩 — 램프 입구로 들어가는 길목도 포함
              npcSteerStep(this, this.game, dt, t2, tl, step, 0.24, true);
            }
            const wantYaw = (this._moveAng !== null && this._moveAng !== undefined) ? this._moveAng : Math.atan2(ddx, ddz);
            let diff = wantYaw - this.group.rotation.y;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            this.group.rotation.y += diff * Math.min(1, dt * 6);   // 완만한 회전 보간
            this.group.userData.phase += dt * this.speed * (this.rush ? 1.5 : 1) * 6.4;
            this.group.userData.phase2 = this.group.userData.phase;
          }
        }
      }
    }
    const gy = surfaceY(this.pos.x, this.pos.z, this.layer);
    this.group.position.y = gy;
    if (this.shadow) this.shadow.position.y = 0.012;
    // 애니메이션 LOD — 화면 밖·먼 손님은 3프레임에 한 번만 포즈 갱신
    this._animTick = (this._animTick || 0) + 1;
    const near = this.group.userData.near !== false;
    if (near || this._animTick % 3 === 0) {
      poseHuman(this.group.userData, t, this.moving ? 'walk' : (this.state === 'sit' ? 'sit' : 'idle'), near ? dt : dt * 3);
    }
    if (this.sprite) {
      this.bubbleTimer -= dt;
      if (this.bubbleTimer <= 0) { this.group.remove(this.sprite); this.sprite.material.dispose(); this.sprite = null; }
    }
    this.trailT -= dt;
    if (this.trailT <= 0) {
      this.trailT = 0.2;
      this.trail.push({ x: this.pos.x, z: this.pos.z, layer: this.layer, t });
      if (this.trail.length > 900) this.trail.shift();
    }
  }

  dispose() {
    this.alive = false;
    this.scene.remove(this.group);
  }
}

/* ============ 길거리 행인 ============ */
export class Walker {
  constructor(game, opts = {}) {
    this.game = game;
    this.scene = game.scene;
    this.group = makePerson({ role: 'customer', sex: opts.sex });
    this.group.position.set(opts.x ?? 0, opts.y ?? 0, opts.z ?? 28);
    this.scene.add(this.group);
    this.y = opts.y ?? 0;
    this.dir = opts.dir || 1;
    this.group.rotation.y = this.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    this.speed = rnd(0.75, 1.15);
    // 한 방향으로만 걷는다 — 끝까지 지나가면 반대편 끝에서 새 행인처럼 다시 등장
    this.min = -46;
    this.max = 46;
    this.state = 'walk';
    this.wait = 0;
    this.alive = true;
    this.entering = false;
    this.lane = opts.lane || null;
    // 그림자
    const shadowMat = new THREE.MeshBasicMaterial({ map: blobShadowTex(), transparent: true, opacity: 0.28, depthWrite: false });
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.75), shadowMat);
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.015;
    this.group.add(sh);
  }
  get pos() { return this.group.position; }
  update(dt, t) {
    if (this.state === 'walk') {
      this.pos.x += this.dir * this.speed * dt;      // 유턴하지 않고 끝까지 지나간 뒤 화면 밖 반대편에서 이어서 걷는다.
      // 방향(dir)은 그대로 두고 위치만 옮긴다 — dir까지 뒤집으면 다음 프레임에
      // 반대쪽 조건이 바로 걸려 min↔max를 매 프레임 순간이동(지진 진동)한다.
      if (this.dir > 0 && this.pos.x > this.max) {
        this.pos.x = this.min - Math.random() * 6;
      } else if (this.dir < 0 && this.pos.x < this.min) {
        this.pos.x = this.max + Math.random() * 6;
      }
      if (Math.random() < dt * 0.05) { this.state = 'idle'; this.wait = 0.6 + Math.random() * 1.8; }
    } else if (this.state === 'idle') {
      this.wait -= dt;
      if (this.wait <= 0) this.state = 'walk';
    }
    // 바닥 높이 — 보도·광장 포장(0.16m) 위를 걷는다. 예전엔 y=0 고정이라 발이 포장 속에 파묻혔다(제보 18)
    this.group.position.y = this.y;
    poseHuman(this.group.userData, t, this.state === 'walk' ? 'walk' : 'idle', dt);
  }
  dispose() {
    this.alive = false;
    this.scene.remove(this.group);
  }
}

/* ============ 직원 ============ */
export class Staff {
  constructor(game, role, grade = 1) {
    this.game = game;
    this.scene = game.scene;
    this.role = role; // 'cashier' | 'stocker'
    this.grade = grade;
    this.group = makePerson({ role: 'staff', grade, sex: role === 'cashier' ? 'f' : 'm' });
    this.scene.add(this.group);
    this.group.position.set(-6.4, 0, 6.2);
    this.speed = 0.95 + grade * 0.12;
    this.path = [];
    this.layer = 0;
    this.onArrive = null;
    this.moving = false;
    this.state = 'idle';
    this.fatigue = 0;
    this.carry = null;
    this.task = null;
    this.restTimer = 0;
    this.workTimer = 0;
    this.scanT = 0;
    this.facing = 0;
    this.dest = null;
    this._steerAng = 0;
    this._avoidHold = 0;
    this._stuckT = 0;
    this._stuckSX = undefined;
    this._stuckSZ = undefined;
    this._moveAng = null;

    const shadowMat = new THREE.MeshBasicMaterial({ map: blobShadowTex(), transparent: true, opacity: 0.34, depthWrite: false });
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), shadowMat);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.014;
    this.group.add(this.shadow);
  }

  get pos() { return this.group.position; }

  /* 사장님(플레이어) 몸을 통과하지 못하게 — 직원도 최소 0.95m 거리 유지 */
  blockedByPlayer(x, z, ly) {
    const pl = this.game.player;
    if (!pl || pl.floor !== ly) return false;
    return Math.hypot(x - pl.pos.x, z - pl.pos.z) < 0.95;
  }

  speedMul() {
    return 1 - this.fatigue * 0.4;
  }

  /* 콜라이더(매대·계산대·벽)에 몸이 끼었거나 갈 수 있는 칸이 없을 때
     가장 가까운 열린 노드로 즉시 빼낸다. 1.5초 이상 제자리면 이걸 부른다. */
  escapeToFreeNode() {
    const nav = this.game.nav;
    if (nav.pointFree(this.layer, this.pos.x, this.pos.z, 0.24) && !nav.insideCollider(this.layer, this.pos.x, this.pos.z, 0.02)) return false;
    let nf = nav.nearestFree(this.layer, this.pos.x, this.pos.z);
    if (!nf) {
      // 지금 층에서 못 찾으면 1F 바닥으로 내려보낸다
      this.layer = 0;
      nf = nav.nearestFree(0, 0, 13.2);
    }
    if (!nf) return false;
    const nx = nav.cx(nf.i), nz = nav.cz(nf.j);
    this.pos.x = nx; this.pos.z = nz;
    this.group.position.set(nx, this.group.position.y, nz);
    this.path = [];
    this.moving = false;
    return true;
  }

  goTo(x, z, layer, cb) {
    const path = this.game.nav.findPath(this.pos.x, this.pos.z, this.layer, x, z, layer ?? this.layer);
    // 경로 실패 시 도착 콜백(cb)을 부르지 않는다(MGD-009)
    if (!path || !path.length) { this.moving = false; this.path = []; this.onArrive = null; return false; }
    this.path = path.map((p) => ({ ...p }));
    this.onArrive = cb || null;
    this.moving = true;
    this.dest = { x, z, layer: layer ?? this.layer };
    this._arriveFailed = false;   // 새 경로 출발 — 이전 재경로 실패 플래그 초기화(MGD-009)
    this._stuckT = 0; this._stuckSX = undefined; this._steerAng = 0; this._avoidHold = 0;
    return true;
  }

  faceTo(x, z) {
    const yaw = Math.atan2(x - this.pos.x, z - this.pos.z);
    let d = yaw - this.group.rotation.y;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    this.group.rotation.y += d * 0.25;
  }

  update(dt, t) {
    if (this.moving && this.path.length) {
      let target = this.path[0];
      let dx = target.x - this.pos.x, dz = target.z - this.pos.z;
      let dist = Math.hypot(dx, dz);
      if (dist < 0.14) {
        this.layer = target.layer;
        this.path.shift();
        this._steerAng = 0; this._avoidHold = 0;
        if (!this.path.length) {
          this.moving = false;
          this._stuckT = 0; this._stuckSX = undefined;
          const cb = this.onArrive; this.onArrive = null;
          if (cb) cb(this);
        }
        target = this.path[0];
        if (target) { dx = target.x - this.pos.x; dz = target.z - this.pos.z; dist = Math.hypot(dx, dz); this._stuckT = 0; this._stuckSX = undefined; }
      }
      if (target && dist >= 0.14) {
        // 직원도 손님·플레이어·콜라이더를 피해 부드럽게 조향·슬라이딩 (스턱 시 열린 통로로 탈출)
        if (npcStuckTick(this, dt)) npcRecoverStuck(this, this.game, 0.28);
        if (this.moving && this.path.length) {
          const t2 = this.path[0];
          const ddx = t2.x - this.pos.x, ddz = t2.z - this.pos.z;
          const d2 = Math.hypot(ddx, ddz);
          if (d2 >= 0.14) {
            const st2 = Math.min(d2, this.speed * this.speedMul() * dt);
            const nav = this.game.nav;
            const tgtLayer = t2.layer;
            const thisRamp = isRampLayer(this.layer), tgtRamp = isRampLayer(tgtLayer);
            let tl = tgtLayer;
            // 램프 입구·출구 길목 — 손님과 같은 규칙 (층→램프 입구는 현재 층으로 접근, 램프→층은 램프 위에서 빠져나옴)
            if (!thisRamp && tgtRamp) {
              if (!nav.pointFree(tgtLayer, this.pos.x, this.pos.z, 0.28)) tl = this.layer;
            } else if (thisRamp && !tgtRamp) {
              if (!nav.pointFree(tgtLayer, this.pos.x, this.pos.z, 0.28)) tl = this.layer;
            }
            const rampMove = thisRamp || (tgtRamp && tl === tgtLayer);
            if (rampMove) {
              // 램프 위·길목은 기존 축 분리 이동 (옆으로 새지 않게)
              const nx = this.pos.x + (ddx / d2) * st2, nz = this.pos.z + (ddz / d2) * st2;
              if (nav.pointFree(tl, nx, this.pos.z, 0.28)) this.pos.x = nx;
              if (nav.pointFree(tl, this.pos.x, nz, 0.28)) this.pos.z = nz;
              this._moveAng = Math.atan2(ddx, ddz);
            } else {
              npcSteerStep(this, this.game, dt, t2, tl, st2, 0.28, true);
            }
            const wantYaw = (this._moveAng !== null && this._moveAng !== undefined) ? this._moveAng : Math.atan2(ddx, ddz);
            let diff = wantYaw - this.group.rotation.y;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            this.group.rotation.y += diff * Math.min(1, dt * 8);
            this.group.userData.phase += dt * this.speed * 6.2;
          }
        }
      }
    }
    this.group.position.y = surfaceY(this.pos.x, this.pos.z, this.layer);
    const mode = this.moving ? 'walk' : (this.state === 'sit' ? 'sit' : (this.state === 'work' ? 'work' : 'idle'));
    poseHuman(this.group.userData, t, mode, dt);
    // 상자를 들었을 때는 오른팔을 앞으로 내려 든 자세로 고정 (프리미티브 인물만 — 실사 모델은 기본 자세 유지)
    if (this.carry && !this.group.userData.skinned && this.group.userData.shoulders) {
      const ud = this.group.userData;
      ud.shoulders[1].rotation.x = -0.62;
      ud.elbows[1].rotation.x = -0.42;
    }
    if (this.group.userData) this.group.userData.carryPose = !!this.carry;
    if (this.carry) {
      // 진열 직원이 드는 상자 — 예전엔 가슴 앞 1.08m 허공에 떠서 팔과 따로 놀았다(제보 20).
      //   작은 쇼핑백으로 줄이고 허리 높이·몸 앞으로 붙여 든 것처럼 보이게 한다.
      const yaw = this.group.rotation.y;
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      const gy = surfaceY(this.pos.x, this.pos.z, this.layer);
      const bob = Math.sin(this.group.userData.phase || 0) * 0.015;
      this.carry.position.set(this.pos.x + fx * 0.33, gy + 0.96 + bob, this.pos.z + fz * 0.33);
      this.carry.rotation.y = yaw;
    }
  }

  setCarry(obj) {
    if (this.carry) { this.scene.remove(this.carry); this.carry = null; }
    this.carry = obj;
    if (this.group && this.group.userData) this.group.userData.carryPose = !!obj;
    if (obj) {
      obj.scale.setScalar(0.72);   // 소형 택배 크기(0.30×0.22×0.24m) — 가슴 앞 높이에 밀착
      this.scene.add(obj);
    }
  }
}

/* ============ 자동차 ============ */
export function makeCar(color, opts = {}) {
  return buildCarModel(color, opts);
}
