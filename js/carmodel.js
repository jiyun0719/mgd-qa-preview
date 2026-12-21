// 세단/SUV 형태의 자동차 메시 — 주차 차량·주행 차량이 함께 쓴다.
import * as THREE from 'three';

const geoCache = new Map();
function g(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
}
function box(w, h, d, matl, x, y, z, rx = 0) {
  const m = new THREE.Mesh(g(`b${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d)), matl);
  m.position.set(x, y, z);
  if (rx) m.rotation.x = rx;
  return m;
}

/* color: 차체 색. 옵션: { suv: true } */
export function buildCarModel(color, opts = {}) {
  const car = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: 0.24, metalness: 0.62, envMapIntensity: 1.35 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1b2733, roughness: 0.08, metalness: 0.55, transparent: true, opacity: 0.88, envMapIntensity: 1.5 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x131417, roughness: 0.62, metalness: 0.25 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xc8ccd2, roughness: 0.22, metalness: 0.92, envMapIntensity: 1.6 });
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xb9bec4, roughness: 0.28, metalness: 0.9, envMapIntensity: 1.4 });

  const LEN = opts.suv ? 4.44 : 4.34;
  const WID = opts.suv ? 1.86 : 1.8;
  const wheelR = opts.suv ? 0.37 : 0.34;

  // ── 하부 · 벨트라인 (허리 높이에서 살짝 좁아지는 보디)
  const sill = box(WID - 0.04, 0.3, LEN, darkMat, 0, 0.42, 0);
  sill.castShadow = true; car.add(sill);
  const lower = box(WID, 0.3, LEN - 0.06, bodyMat, 0, 0.62, 0);
  lower.castShadow = true; car.add(lower);
  const belt = box(WID - 0.03, 0.2, LEN - 0.3, bodyMat, 0, 0.84, 0);
  car.add(belt);

  // ── 본넷(앞) · 트렁크(뒤) — 낮게 떨어지는 라인
  const hood = box(WID - 0.12, 0.1, 1.16, bodyMat, 0, 0.94, LEN / 2 - 0.66, 0.045);
  hood.castShadow = true; car.add(hood);
  const trunk = box(WID - 0.14, 0.12, opts.suv ? 0.5 : 0.86, bodyMat, 0, 0.95, -LEN / 2 + (opts.suv ? 0.3 : 0.5), -0.03);
  trunk.castShadow = true; car.add(trunk);
  // 앞 범퍼 · 뒤 범퍼
  const bumperF = box(WID - 0.02, 0.28, 0.16, bodyMat, 0, 0.52, LEN / 2 + 0.02);
  car.add(bumperF);
  const bumperR = box(WID - 0.02, 0.26, 0.14, bodyMat, 0, 0.5, -LEN / 2 - 0.02);
  car.add(bumperR);

  // ── 캐빈: 경사진 앞·뒤 유리 + 지붕
  const roofZ = opts.suv ? -0.28 : -0.2;
  const roofY = opts.suv ? 1.46 : 1.34;
  const windshield = box(WID - 0.24, 0.66, 0.06, glassMat, 0, 1.14, LEN / 2 - 1.42, -0.62);
  car.add(windshield);
  const rearGlass = box(WID - 0.26, 0.56, 0.06, glassMat, 0, 1.16, roofZ - 1.02, 0.55);
  car.add(rearGlass);
  // 측면 유리 (앞·뒤 문)
  for (const sx of [-1, 1]) {
    const side = box(0.05, 0.44, opts.suv ? 2.44 : 2.2, glassMat, sx * (WID / 2 - 0.13), 1.13, roofZ - 0.12);
    car.add(side);
    // 도어 라인 · 손잡이
    car.add(box(0.03, 0.5, 0.02, darkMat, sx * (WID / 2 - 0.005), 0.72, 0.34));
    car.add(box(0.03, 0.5, 0.02, darkMat, sx * (WID / 2 - 0.005), 0.72, -0.98));
    car.add(box(0.035, 0.05, 0.2, chromeMat, sx * (WID / 2 - 0.01), 0.9, 0.12));
    car.add(box(0.035, 0.05, 0.2, chromeMat, sx * (WID / 2 - 0.01), 0.9, -1.2));
    // 사이드 미러
    const arm = box(0.16, 0.04, 0.05, darkMat, sx * (WID / 2 + 0.06), 1.0, 0.78);
    car.add(arm);
    const mir = box(0.1, 0.09, 0.16, bodyMat, sx * (WID / 2 + 0.14), 1.0, 0.74);
    car.add(mir);
    // 휠 아치 (검은 테두리)
    for (const wz of [1.34, -1.34]) car.add(box(0.06, 0.5, 0.92, darkMat, sx * (WID / 2 - 0.02), wheelR + 0.16, wz));
  }
  const roof = box(WID - 0.3, 0.08, opts.suv ? 2.3 : 1.98, bodyMat, 0, roofY, roofZ);
  roof.castShadow = true; car.add(roof);
  // 기둥 (A·B·C 필러)
  for (const sx of [-1, 1]) {
    for (const [pz, pw] of [[roofZ + (opts.suv ? 1.02 : 0.92)], [roofZ], [roofZ - 1.0]]) {
      car.add(box(0.06, 0.5, 0.07, bodyMat, sx * (WID / 2 - 0.16), 1.12, pz));
    }
  }

  // ── 앞: 라디에이터 그릴 · 헤드라이트 · 번호판
  car.add(box(WID * 0.52, 0.17, 0.06, darkMat, 0, 0.62, LEN / 2 + 0.06));
  for (const i of [-1, 0, 1]) car.add(box(0.04, 0.15, 0.03, chromeMat, i * (WID * 0.14), 0.62, LEN / 2 + 0.09));
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff6da });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xd8301f });
  for (const sx of [-1, 1]) {
    car.add(box(0.42, 0.12, 0.05, headMat, sx * (WID * 0.31), 0.82, LEN / 2 + 0.055));
    car.add(box(0.38, 0.1, 0.04, tailMat, sx * (WID * 0.3), 0.88, -LEN / 2 - 0.045));
  }
  car.add(box(0.42, 0.12, 0.02, new THREE.MeshStandardMaterial({ color: 0xf6f6f2, roughness: 0.6 }), 0, 0.5, LEN / 2 + 0.1));
  car.add(box(0.34, 0.1, 0.02, new THREE.MeshStandardMaterial({ color: 0xf6f6f2, roughness: 0.6 }), 0, 0.66, -LEN / 2 - 0.09));

  // ── 바퀴 (타이어 + 은색 림 + 스포크)
  const wheels = [];
  for (const [sx, sz] of [[-1, 1.34], [1, 1.34], [-1, -1.34], [1, -1.34]]) {
    const wz = sz * (opts.suv ? 1.02 : 1);
    const tyre = new THREE.Mesh(g(`tyre${wheelR}`, () => new THREE.CylinderGeometry(wheelR, wheelR, 0.24, 20)), tyreMat);
    tyre.rotation.z = Math.PI / 2;
    tyre.position.set(sx * (WID / 2 - 0.09), wheelR, wz);
    tyre.castShadow = true;
    car.add(tyre);
    const rim = new THREE.Mesh(g(`rim${wheelR}`, () => new THREE.CylinderGeometry(wheelR * 0.58, wheelR * 0.58, 0.25, 18)), rimMat);
    rim.rotation.z = Math.PI / 2;
    rim.position.copy(tyre.position);
    car.add(rim);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const spoke = box(0.26, 0.05, 0.05, chromeMat, 0, 0, 0);
      spoke.position.set(tyre.position.x, wheelR + Math.cos(a) * wheelR * 0.34, wz + Math.sin(a) * wheelR * 0.34);
      spoke.rotation.x = a;
      car.add(spoke);
    }
    wheels.push(tyre);
  }
  car.userData.wheels = wheels;
  car.userData.length = LEN;
  car.userData.width = WID;
  return car;
}
