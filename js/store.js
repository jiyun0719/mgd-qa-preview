// 백화점 건물(1F·2F·에스컬레이터·주차장·외부 도심)을 절차적으로 짓는다.
import * as THREE from 'three';
import * as TEX from './textures.js';
import { L, STAIRS, EXP, ex, ez, spreadGroup, spreadRect, surfaceY, rampY, FACE_YAW, localToWorld, boothModule, shelfSpanLocal, floorY, floorOf, FLOORS, stripSpans, CEIL_HOLES, PRAMP, pRampY, B1_STAIRS, B1_HOLE, B1_HOLES, b1RampY, ELEV_CAB, REST_BLOCKS, EAST_WALL_FACE, FLOOR_BY_ID, F1_STAGE_BARRIERS, F1_STAGE_FURNITURE } from './layout.js';
import { BOOTHS, BY_ID, BRAND_BY_ID, DECOR, CCTV_SPOTS, POPUP_SPOT, buildItemMesh, productEffSize } from './products.js';
import { mountGLB, onGLB, mountEscalatorGLB } from './glb.js';
import { buildFloors, applyRestroomState, rectMinusHole, mergeStaticGroup } from './floors.js';
import { buildCarModel } from './carmodel.js';

const geoCache = new Map();
function boxGeo(w, h, d) {
  const k = `${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(k);
}
function addBox(parent, w, h, d, matl, x, y, z, opts = {}) {
  const m = new THREE.Mesh(boxGeo(w, h, d), matl);
  m.position.set(x, y, z);
  if (opts.ry) m.rotation.y = opts.ry;
  if (opts.rx) m.rotation.x = opts.rx;
  if (opts.rz) m.rotation.z = opts.rz;
  m.castShadow = opts.cast !== false;
  m.receiveShadow = opts.receive !== false;
  parent.add(m);
  return m;
}
function plane(w, h, matl, opts = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), matl);
  m.rotation.x = opts.rx ?? 0;
  m.rotation.y = opts.ry ?? 0;
  m.rotation.z = opts.rz ?? 0;
  m.castShadow = false;
  m.receiveShadow = opts.receive ?? true;
  return m;
}
function signMat(tex, intensity = 0.5) {
  return new THREE.MeshStandardMaterial({
    map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: intensity,
    roughness: 0.55, metalness: 0.08,
    transparent: true, depthWrite: false, alphaTest: 0.01,
    side: THREE.DoubleSide,
  });
}
// 간판 — 투명 배경 스카시 레터링. 3D 평면(w×h) 비율에 캔버스를 맞춰 글자 찌그러짐을 없앤다.
//   o.tone 'light'(어두운 배경 위 밝은 글자) / 'dark'(밝은 벽 위 진한 글자), o.glow 발광 강도
/* 양면 간판 — 앞/뒤 각각 정방향 텍스처를 가진 독립 평면 2장 (뒤에서 봐도 글자가 좌우 반전되지 않는다) */
function signBoth(w, h, main, sub, o = {}) {
  const g = new THREE.Group();
  const f = signPlane(w, h, main, sub, o);
  f.material.side = THREE.FrontSide; f.position.z = 0.012; g.add(f);
  const b = signPlane(w, h, main, sub, o);
  b.material.side = THREE.FrontSide; b.rotation.y = Math.PI; b.position.z = -0.012; g.add(b);
  return g;
}
function signPlane(w, h, main, sub, o = {}) {
  const { glow = 0.5, px, mesh = {}, ...tex } = o;
  // d22: 전 층 간판 공통 해상도 규칙 — 최소 512px · 200px/m · 최대 1536px (textures.js SIGN)
  const res = TEX.signRes(w, h, px);
  const t = TEX.signTexAspect(main, sub, w / h, { px: res, ...tex });
  const m = plane(w, h, signMat(t, glow), { receive: false, ...mesh });
  m.userData.sign = { main, sub: sub || '', tone: tex.tone || 'light', w, h, aspect: +(w / h).toFixed(3), tex: [t.image.width, t.image.height] };
  return m;
}
// 2F 사인 띠 — 2F 슬래브 앞면에 다는 마감 띠. 천장 조명·격자 바를 이 구간에서는 끊어 글씨를 가리지 않게 한다.
const FASCIA = { x1: -12.6, x2: -6.0, z1: 1.79, z2: 2.03, y: 3.56 };
// 큰 사각형에서 구멍 사각형들을 빼고 남은 조각들을 돌려준다 (천장·슬래브 개구부용)
function rectsMinus(base, holes) {
  let rects = [base];
  for (const h of holes) {
    const out = [];
    for (const r of rects) {
      if (h.x2 <= r.x1 || h.x1 >= r.x2 || h.z2 <= r.z1 || h.z1 >= r.z2) { out.push(r); continue; }
      if (h.x1 > r.x1) out.push({ x1: r.x1, x2: h.x1, z1: r.z1, z2: r.z2 });
      if (h.x2 < r.x2) out.push({ x1: h.x2, x2: r.x2, z1: r.z1, z2: r.z2 });
      const cx1 = Math.max(r.x1, h.x1), cx2 = Math.min(r.x2, h.x2);
      if (h.z1 > r.z1) out.push({ x1: cx1, x2: cx2, z1: r.z1, z2: h.z1 });
      if (h.z2 < r.z2) out.push({ x1: cx1, x2: cx2, z1: h.z2, z2: r.z2 });
    }
    rects = out;
  }
  return rects.filter((r) => r.x2 - r.x1 > 0.1 && r.z2 - r.z1 > 0.1);
}

const blobTex = TEX.blobShadowTex();
// z 방향 벽(고정 x · 두께 thick)을 y·z 직사각 개구부(holes: [{z1,z2,y1,y2}])를 빼고 조각으로 세운다
function wallSegZ(parent, { x, thick, z1, z2, y1, y2, mat, holes = [], opts = {} }) {
  const cuts = new Set([z1, z2]);
  for (const h of holes) {
    if (h.z2 > z1 + 0.01 && h.z1 < z2 - 0.01) { cuts.add(Math.max(z1, h.z1)); cuts.add(Math.min(z2, h.z2)); }
  }
  const zs = [...cuts].sort((a, b) => a - b);
  for (let i = 0; i < zs.length - 1; i++) {
    const za = zs[i], zb = zs[i + 1];
    if (zb - za < 0.03) continue;
    const zc = (za + zb) / 2;
    const blocks = holes
      .filter((h) => h.z1 < zb - 0.02 && h.z2 > za + 0.02)
      .map((h) => [Math.max(y1, h.y1), Math.min(y2, h.y2)])
      .filter(([a, b]) => b > a + 0.02)
      .sort((a, b) => a[0] - b[0]);
    let cur = y1;
    for (const [ha, hb] of blocks) {
      if (ha > cur + 0.03) addBox(parent, thick, ha - cur, zb - za, mat, x, (cur + ha) / 2, zc, opts);
      cur = Math.max(cur, hb);
    }
    if (y2 > cur + 0.03) addBox(parent, thick, y2 - cur, zb - za, mat, x, (cur + y2) / 2, zc, opts);
  }
}
function contactShadow(scene, w, d, x, z, opacity = 0.4) {
  const mat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity, depthWrite: false });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0.01, z);
  m.renderOrder = 1;
  scene.add(m);
  return m;
}

export function buildStore(scene, renderer) {
  const W = {
    scene, renderer,
    shelves: [], interactables: [], colliders: [], anims: [], booths: [], partitions: [],
    registers: [], cctvs: [], decorSlots: [], tables: [], staffRoom: {},
    lights: {}, time: 0, storeName: 'MAISON LUMIÈRE',
  };
  W.M = makeMaterials();
  const M = W.M;
  W.buildProp = makePropFactory(scene, W, M);

  W.addCollider = (x1, x2, z1, z2, opts = {}) => {
    const c = { x1: Math.min(x1, x2), x2: Math.max(x1, x2), z1: Math.min(z1, z2), z2: Math.max(z1, z2), floor: opts.floor ?? null, tag: opts.tag || 'wall', active: opts.active !== false, kind: opts.kind || 'static' };
    W.colliders.push(c);
    return c;
  };
  W.addAnim = (dur, fn, done) => {
    const a = { t: 0, dur, fn, done };
    W.anims.push(a);
    return a;
  };

  // 손으로 찍어 둔 1F·2F 소품/가구는 '설계 좌표'다 — 확장 배율만큼 바깥으로 펼쳐 놓는다.
  //   (구조물은 L 값으로 이미 확장 좌표. 부스는 products.js 에서 확장 좌표로 직접 지정)
  const content = (fn) => {
    const g = new THREE.Group();
    scene.add(g);
    const orig = W.addCollider;
    W.addCollider = (x1, x2, z1, z2, o = {}) => orig(...spreadRect(x1, x2, z1, z2), o);
    try { fn(g); } finally { W.addCollider = orig; }
    spreadGroup(g);
    return g;
  };
  buildEnvironment(scene, W);
  buildShell(scene, W, M);
  buildLighting(scene, W, M);
  buildShaft(scene, W, M);
  buildStairs(scene, W, M);
  buildB1Escalator(scene, W, M);
  mountEscalatorsGLB(scene, W);
  buildPartitions(scene, W, M);
  buildBooths(scene, W, M);
  buildBoothCounters(scene, W, M);
  content((g) => buildFoodCourt(g, W, M));
  content((g) => buildFloor2(g, W, M));
  W.staffRoom = staffRestSpot();
  buildDecorSlots(scene, W, M);
  buildPopup(scene, W, M);
  buildCCTVSpots(scene, W, M);
  buildEntrance(scene, W, M);
  content((g) => buildLuxuryFillers(g, W, M));
  buildParking(scene, W, M);
  buildExterior(scene, W, M);
  buildTower(scene, W, M);

  /* ================= Phase C — 타임세일 간판 =================
     · 세일 중: 입구·홀에 매다는 TIME SALE 배너 표시 + 기존 간판 emissiveIntensity 강조(광원 추가 없음)
     · 종료 시: 배너 숨김 + 모든 간판 발광 강도를 원래 값(base) 그대로 원복 */
  buildSaleBanners(scene, W, M);
  W.signGlowMats = [];
  {
    const seen = new Set();
    scene.traverse((o) => {
      const m = o && o.material;
      if (!m || seen.has(m) || typeof m.emissiveIntensity !== 'number') return;
      if (o.userData && o.userData.sign) { seen.add(m); W.signGlowMats.push({ mat: m, base: m.emissiveIntensity }); }
    });
    for (const m of [W.fasciaMat, W.innerSignMat]) {
      if (m && !seen.has(m)) { seen.add(m); W.signGlowMats.push({ mat: m, base: m.emissiveIntensity }); }
    }
  }

  W.update = (dt, t, playerPos, doorNear) => {
    W.time = t;
    // 자동문
    if (W.autoDoor) {
      const near = doorNear;
      W.autoDoor.open += ((near ? 1 : 0) - W.autoDoor.open) * Math.min(1, dt * 9.5);
      for (const p of W.autoDoor.panels) {
        const dir = p.userData.dir;
        p.position.x = p.userData.baseX + dir * 1.9 * W.autoDoor.open;
      }
    }
    // 파티션 애니메이션
    for (const p of W.partitions) {
      if (!p.moving) continue;
      p.t += dt;
      const k = Math.min(1, p.t / 1.3);
      const e = k * k * (3 - 2 * k);
      for (const g of p.groups) g.position.y = g.userData.baseY + e * 3.6;
      if (k >= 1) {
        p.moving = false;
        for (const g of p.groups) g.visible = false;
        for (const c of p.colliders) c.active = false;
      }
    }
    // 애니메이션
    for (let i = W.anims.length - 1; i >= 0; i--) {
      const a = W.anims[i];
      a.t += dt;
      const k = Math.min(1, a.t / a.dur);
      a.fn(k);
      if (k >= 1) { a.done && a.done(); W.anims.splice(i, 1); }
    }
    // CCTV LED 점멸
    for (const c of W.cctvs) {
      if (c.active && c.led) c.led.material.color.setHex(Math.sin(t * 4.2) > 0 ? 0xff3020 : 0x521008);
    }
    // 에스컬레이터 트레드 이동 (1F↔2F · 1F↔B1)
    if (W.escalatorTreads || W.b1Treads) {
      W.escOffset = ((W.escOffset || 0) + dt * 0.55) % 1;
      for (const rec of [...(W.escalatorTreads || []), ...(W.b1Treads || [])]) {
        const S = rec.stair, tr = rec.mesh;
        // 상행(UP, isUp)은 램프 위쪽(z1·북)으로 — t 감소. 하행(DOWN)은 아래쪽(z2·남)으로 — t 증가.
        //   1F↔2F 램프도, 1F↔B1 램프도 윗끝이 z1(북) · 아랫끝이 z2(남)이라 두 층이 같은 규칙이다.
        const adv = S.isUp ? 1 - W.escOffset : W.escOffset;
        const t = ((rec.i / rec.n) + adv) % 1;
        const z = S.z1 + (S.z2 - S.z1) * t;
        tr.position.z = z;
        tr.position.y = (rec.yFn || rampY)(z) + 0.045;
      }
    }
    // 샹들리에 회전
    if (W.chandelier) W.chandelier.rotation.y = t * 0.05;
    // 실사형 에스컬레이터 — 손잡이 빛줄기 흐름(트레드 진행 느낌). UP 은 offset↑ → 북(꼭대기)으로 흐른다
    if (W.escGlide) {
      W.escGlide.t += dt;
      const o = W.escGlide.t * W.escGlide.speed;
      W.escGlide.texUp.offset.y = o % 1;
      W.escGlide.texDn.offset.y = (-o) % 1;
    }
    if (W.atriumMobile) W.atriumMobile.rotation.y = t * 0.08;
    if (W.updateFountain) W.updateFountain(dt);
    // 조명 미세 흔들림
    if (W.lightStripMat) W.lightStripMat.emissiveIntensity = 1.5 + Math.sin(t * 3.1) * 0.04;
    // 타임세일 중 간판 발광 펄스 — 끄면 setSaleMode(false)가 원래 값(base)으로 되돌린다
    if (W.saleOn && W.signGlowMats) {
      const k = 1.72 + Math.sin(t * 5.4) * 0.16;
      for (const s of W.signGlowMats) s.mat.emissiveIntensity = s.base * k + 0.16;
    }
  };

  W.setStoreName = (name) => {
    W.storeName = name;
    if (W.fasciaMat) {
      const tex = TEX.signTexAspect(name, 'DEPARTMENT STORE · 1F', 14.4 / 1.7, { tone: 'dark', bar: true, px: TEX.signRes(14.4, 1.7) });
      W.fasciaMat.map = tex; W.fasciaMat.emissiveMap = tex; W.fasciaMat.needsUpdate = true;
    }
    if (W.innerSignMat) {
      const small = TEX.signTexAspect(name, 'WELCOME · 1F', 8.8 / 0.85, { tone: 'dark', bar: true, px: TEX.signRes(8.8, 0.85) });
      W.innerSignMat.map = small; W.innerSignMat.emissiveMap = small; W.innerSignMat.needsUpdate = true;
    }
  };

  W.activateBooths = (brandId) => {
    for (const b of W.booths) {
      if (b.brand !== brandId) continue;
      b.group.visible = true;
      b.group.scale.set(1, 0.02, 1);
      W.addAnim(0.5, (k) => { b.group.scale.y = 0.02 + k * 0.98; }, () => b.group.scale.y = 1);
      for (const s of b.shelves) { s.active = true; }
      for (const c of b.colliders) c.active = true;
      for (const r of W.registers) {
        if (r.booth !== b) continue;
        r.active = true;
        r.group.visible = true;
        if (r.marker) r.marker.root.visible = true;
        for (const c of r.colliders) c.active = true;
      }
    }
  };

  W.isBoothActive = (brandId) => W.booths.some((b) => b.brand === brandId && b.group.visible);

  // 브랜드 부스 1개씩 꾸미기 — 패널 색 · 톤 조명 · 바닥 톤
  W.applyBrandStyle = (boothId, st = {}) => {
    const b = W.booths.find((x) => x.id === boothId);
    if (!b) return false;
    const t = b.group.userData.styleTargets || {};
    if (st.panel && t.panelMat) t.panelMat.color.set(st.panel);
    if (st.base && t.baseMat) t.baseMat.color.set(st.base);
    if (st.tint && t.toneMat) {
      t.toneMat.color.set(st.tint);
      t.toneMat.emissive.set(st.tint);
      t.toneMat.emissiveIntensity = st.dim ? 0.55 : 1.15;
      if (t.toneStrip) t.toneStrip.visible = true;
    }
    b.style = { ...(b.style || {}), ...st };
    return true;
  };

  W.openPartition = (id) => {
    const p = W.partitions.find((x) => x.id === id);
    if (!p || p.open) return;
    p.open = true;
    p.moving = true;
    p.t = 0;
    for (const c of p.colliders) c.active = false;
    W.navDirty = true;
  };

  W.activateRegister = (id) => {
    const r = W.registers.find((x) => x.def.id === id);
    if (!r) return;
    r.group.visible = true;
    r.active = true;
    if (r.marker) r.marker.root.visible = true;
    for (const c of r.colliders) c.active = true;
  };

  W.installDecor = (id) => {
    const d = W.decorSlots.find((x) => x.id === id);
    if (!d) return;
    d.group.visible = true;
    d.installed = true;
    if (d.collider) d.collider.active = true;
    d.group.scale.set(1, 0.4, 1);
    W.addAnim(0.45, (k) => { d.group.scale.y = 0.4 + k * 0.6; }, () => d.group.scale.y = 1);
    if (id === 'chandelier') W.chandelier = d.group;
  };

  /* 타임세일 간판 모드 — 켜면 배너 표시 + 간판 발광 강조, 끄면 정확히 원복 */
  W.setSaleMode = (on) => {
    W.saleOn = !!on;
    if (W.saleGroup) W.saleGroup.visible = !!on;
    for (const s of (W.signGlowMats || [])) s.mat.emissiveIntensity = on ? (s.base * 1.88 + 0.2) : s.base;
    if (W.saleBannerMat) W.saleBannerMat.emissiveIntensity = on ? 0.72 : 0.42;
    return W.saleOn;
  };

  W.installCCTV = (id) => {
    const c = W.cctvs.find((x) => x.id === id);
    if (!c) return;
    c.active = true;
    c.group.visible = true;
    c.group.scale.setScalar(0.4);
    W.addAnim(0.4, (k) => { c.group.scale.setScalar(0.4 + k * 0.6); });
  };

  W.setPopupBrand = (name, kor, color) => {
    if (!W.popup) return;
    const tex = TEX.signTexAspect(name, 'POP-UP STORE', W.popup.aspect || 2.2, { tone: 'dark' });
    W.popup.signMat.map = tex;
    W.popup.signMat.emissiveMap = tex;
    W.popup.signMat.needsUpdate = true;
  };
  W.setPopupOpen = (on) => {
    if (!W.popup) return;
    W.popup.group.visible = on;
    W.popup.collider.active = on;
    W.popup.open = on;
    if (on) {
      W.popup.group.scale.set(1, 0.3, 1);
      W.addAnim(0.5, (k) => { W.popup.group.scale.y = 0.3 + k * 0.7; }, () => W.popup.group.scale.y = 1);
    }
  };
  W.installEscalator = () => {
    if (W.escalator) return;
    const g = new THREE.Group();
    scene.add(g);
    W.escalatorTreads = [];
    for (const S of STAIRS) {
      // 상행(UP)·하행(DOWN) 분리 — 좌측(L)은 1F→2F 상행, 우측(R)은 2F→1F 하행
      S.isUp = S.side === 'L';
      const run = Math.hypot(S.z2 - S.z1, S.rise);
      const ang = Math.atan2(S.rise, S.z2 - S.z1);
      // 측면 패널
      for (const sx of [S.x1 + 0.14, S.x2 - 0.14]) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.0, run), M.deepGreen);
        panel.position.set(sx, S.rise * 0.5 + 0.55, (S.z1 + S.z2) / 2);
        panel.rotation.x = ang;
        panel.castShadow = false; panel.receiveShadow = false;
        g.add(panel);
        const band = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, run), M.brass);
        band.position.set(sx, S.rise * 0.5 + 1.12, (S.z1 + S.z2) / 2);
        band.rotation.x = ang;
        g.add(band);
      }
      // 움직이는 트레드 — 정적 계단 발판을 숨기고, 트레드가 빈틈없이 이어지며 램프 표면을 따라간다
      for (let i = 0; i < 30; i++) {
        const treadD = (S.z2 - S.z1) / 30 + 0.02;
        const t = new THREE.Mesh(new THREE.BoxGeometry(S.width - 0.18, 0.035, treadD), M.ivory);
        t.castShadow = false; t.receiveShadow = false;
        t.position.set((S.x1 + S.x2) / 2, 0.03, S.z1 + (S.z2 - S.z1) * (i / 30));
        t.rotation.x = ang;
        // 앞날 황동 노징 — 트레드와 함께 움직여 깜박임이 없다
        const nose = new THREE.Mesh(new THREE.BoxGeometry(S.width - 0.2, 0.012, 0.04), M.brassDim);
        nose.position.set(0, 0.026, -0.16);
        nose.castShadow = false; nose.receiveShadow = false;
        t.add(nose);
        const rivet = new THREE.Mesh(new THREE.BoxGeometry(S.width - 0.2, 0.004, 0.3), M.steel);
        rivet.position.set(0, -0.018, 0.02);
        rivet.castShadow = false; rivet.receiveShadow = false;
        t.add(rivet);
        g.add(t);
        W.escalatorTreads.push({ mesh: t, stair: S, i, n: 30 });
      }
      // 트레드 아래 경사 데크(빈틈으로 보이는 바닥) — 램프 면보다 살짝 아래
      {
        const deck = new THREE.Mesh(new THREE.BoxGeometry(S.width - 0.2, 0.06, run), M.steel);
        deck.position.set((S.x1 + S.x2) / 2, S.rise * 0.5 - 0.03, (S.z1 + S.z2) / 2);
        deck.rotation.x = ang;
        deck.castShadow = false; deck.receiveShadow = false;
        g.add(deck);
      }
      // 모터 하우징 — 바닥보다 높은 검은 블록은 지나가는 손님의 발을 파묻게 했다.
      //   에스컬레이터 진입부와 같은 높이의 얇은 스틸 문턱으로 깐다.
      //   2026-12-19: 4cm 두께 밝은 스틸 판이 따뜻한 조명에서 '떠 있는 흰 판'처럼 보이던 문제 →
      //   바닥과 같은 높이(0.012m)의 얇은 아이보리 착지판(계단 디딤판과 같은 톤) + 황동 노징으로 낮춰 밀착시킨다.
      addBox(g, S.width - 0.1, 0.012, 0.9, M.ivory, (S.x1 + S.x2) / 2, 0.006, S.z2 - 0.46, { receive: true, cast: false });
      addBox(g, S.width - 0.1, 0.024, 0.08, M.brassDim, (S.x1 + S.x2) / 2, 0.012, S.z2 - 0.02, { receive: false, cast: false });
      // 1F 승강구 간판 — 1F 손님(남쪽 z+)을 향하도록 정방향(+z). rotation.y=PI 로 두면 뒤집힌 글자가 보였다.
      const sign = signPlane(2.1, 0.52, S.isUp ? 'ESCALATOR ▲ UP' : 'ESCALATOR ▼ DOWN', S.isUp ? 'TO 2F FASHION' : 'TO 1F LOBBY', { tone: 'light', plate: true, glow: 0.8 });
      sign.position.set((S.x1 + S.x2) / 2, 2.32, S.z2 - 0.42);
      sign.material.side = THREE.FrontSide;
      scene.add(sign);
      // 2F 승강구 사인은 buildShaft 에서 좌(UP)·우(DOWN) 방향별로 이미 세웠다(d37)
    }
    W.escalator = g;
    // 정적 계단 발판은 숨긴다 — 움직이는 트레드와 교차하며 떨리는 원인이었다(제보 21)
    if (W.stairSteps) W.stairSteps.visible = false;
    // 실사형 에스컬레이터 GLB 가 이미 적용됐으면 코드 메쉬는 통째로 숨긴다(간판 sign 은 g 바깥 scene 에 있어 그대로 남는다)
    if (W.escalatorGLB && W.escalatorGLB.applied) { g.visible = false; if (W.stairs) W.stairs.visible = false; }
  };

  W.installElevator = () => {
    if (W.elevatorPad) return;
    const g = new THREE.Group();
    scene.add(g);
    // 샤프트를 외벽 뒤로 밀어 넣는다 — 매장 안에는 문·층표시등·호출 패널만 벽면과 나란히 보이게
    const DX = -6.41;
    const x1 = -12.0 + DX, x2 = -10.6 + DX, z1 = -3.2, z2 = -1.8;
    const pad = { x: x2 + 0.45, z: -2.5 };
    W.elevatorPad = pad;
    const cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
    // 샤프트 (1F·2F) + 층 선택 패널
    for (const lv of [{ id: '1F', y: 0 }, { id: '2F', y: L.floor.h1 }]) {
      const y0 = lv.y;
      addBox(g, x2 - x1, L.floor.h1, 0.06, M.glass, cx, y0 + L.floor.h1 / 2, z1, { receive: false });
      addBox(g, x2 - x1, L.floor.h1, 0.06, M.glass, cx, y0 + L.floor.h1 / 2, z2, { receive: false });
      addBox(g, 0.06, L.floor.h1, z2 - z1, M.glass, x1, y0 + L.floor.h1 / 2, cz, { receive: false });
      const doorTex = TEX.signTexAspect(lv.id, 'ELEVATOR', 0.62 / 2.0, { tone: 'light', plate: true, px: TEX.signRes(0.62, 2.0) });
      const doorMat = new THREE.MeshStandardMaterial({ map: doorTex, emissive: 0xffffff, emissiveMap: doorTex, emissiveIntensity: 0.7, roughness: 0.5, metalness: 0.4 });
      for (const s of [-1, 1]) {
        const d1 = plane(0.62, 2.0, doorMat, { ry: Math.PI / 2, receive: false });
        d1.position.set(x2 + 0.02, y0 + 1.05, cz + s * 0.33);
        g.add(d1);
      }
      const ind = plane(0.5, 0.22, new THREE.MeshBasicMaterial({ color: 0xffc35a }), { ry: Math.PI / 2, receive: false });
      ind.position.set(x2 + 0.03, y0 + 2.35, cz);
      g.add(ind);
      const panel = plane(0.5, 1.05, new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.16, side: THREE.DoubleSide }), { ry: Math.PI / 2, receive: false });
      panel.position.set(x2 + 0.05, y0 + 1.25, cz + 1.25);
      panel.userData = { kind: 'floorpanel' };
      g.add(panel);
      W.interactables.push(panel);
      const ps = signPlane(0.42, 0.22, 'E', null, { tone: 'light', px: 256, glow: 0.8, mesh: { ry: Math.PI / 2 } });
      ps.position.set(x2 + 0.04, y0 + 2.0, cz + 1.25);
      g.add(ps);
      W.addCollider(x1 - 0.05, x2 + 0.03, z1 - 0.05, z2 + 0.05, { floor: lv.y ? 1 : 0, tag: 'elevator' });
    }
    addBox(g, x2 - x1 + 0.2, 0.3, z2 - z1 + 0.2, M.charcoal, cx, L.floor.h2 - 0.2, cz, { receive: false });
    const sgn = signPlane(1.6, 0.46, 'ELEVATOR', 'B2 ↔ 5F', { tone: 'light', glow: 0.6 });
    sgn.position.set(x2 + 0.05, 2.95, cz);
    sgn.rotation.y = Math.PI / 2;
    g.add(sgn);
    W.elevator = g;
  };

  W.setLoungeLevel = (lvl) => {
    if (W.loungeLv2) W.loungeLv2.visible = lvl >= 2;
    if (W.loungeLv3) W.loungeLv3.visible = lvl >= 3;
  };

  W.setFloor2Lights = (on) => {
    if (!W.lights.floor2) return;
    for (const l of W.lights.floor2) l.intensity = on ? l.userData.max : 0;
    if (W.lights.floor2Cove) W.lights.floor2Cove.emissiveIntensity = on ? 1.5 : 0.0;
  };

  W.setZoneLights = (zone, on) => {
    const arr = W.lights[zone];
    if (!arr) return;
    for (const l of arr) {
      const mx = l.userData.max || 6;
      l.userData.max = mx;
      l.intensity = on ? mx : 0;
    }
    if (W.zoneCove && W.zoneCove[zone]) W.zoneCove[zone].emissiveIntensity = on ? 1.5 : 0.08;
  };

  W.setFloor2Lights(false);
  W.setZoneLights('fashion', false);
  W.setZoneLights('food', true);   // 1F 뒤쪽은 이제 상시 오픈 라운지
  W.setLoungeLevel(1);

  // ── B2~5F 7개 층 + 화장실 시스템
  buildFloors(scene, W);
  if (W.ceil1F && W.floorCeils) W.floorCeils['1F'] = (W.floorCeils['1F'] || []).concat(W.ceil1F);
  W.applyRestroom = applyRestroomState;

  // 1F·2F 부스·계산대를 층 그룹으로 옮겨 담는다(층 전환 시 함께 꺼짐)
  for (const b of W.booths) {
    const fg = W.floorGroups[b.floorId || '1F'];
    if (!fg) continue;
    fg.add(b.group);
    b.group.position.set(b.x, floorY(b.floor) - (fg.position.y || 0), b.z); // 층 그룹 기준 로컬 좌표
  }
  for (const r of W.registers) {
    const b = r.booth;
    const fid = b ? (b.floorId || '1F') : '1F';
    const fg = W.floorGroups[fid];
    if (!fg || !r.group) continue;
    const wy = r.group.position.y;
    fg.add(r.group);
    r.group.position.set(r.def?.cx ?? r.group.position.x, wy - (fg.position.y || 0), r.def?.cz ?? r.group.position.z);
  }
  if (W.elevator) W.floorGroups['1F'].add(W.elevator);

  // MGD-006 1F A안 — 1~4단계 가림막(16개)·단계 가구(16종). 기본 상태 = 1단계(가림막 전체 활성·가구 숨김)
  buildF1Stage(scene, W, M);

  buildGLBFixtures(scene, W, M);
  tameEnvironment(scene);
  return W;
}

/* ================= 실사형 GLB 고정 집기 (2F·B1 벽면 갭 — 월드 좌표 · 층 그룹과 같은 방식으로 scene 에 둔다) =================
   · 기존 부스/매대·통행 콜라이더와 겹치지 않는 벽면 빈 곳에만 둔다. 콜라이더도 함께 추가해 관통하지 않게. */
function buildGLBFixtures(scene, W, M) {
  // 2F 북벽 갭(bo_street 과 bo_sport 사이 x -2.5~2.1) — 강철 프레임 + 원목 선반 진열대
  {
    const g = new THREE.Group(); g.position.set(-0.2, floorY(1), -19.56); scene.add(g);
    mountGLB(g, 'steel_frame_shelves_03_1k', { position: [0, 0, 0], size: [2.2, 2.3, 0.7], mode: 'height', maxW: 2.2, castShadow: true, receiveShadow: true, shadowMaxTris: 5000 });
    W.addCollider(-1.32, 0.92, -19.92, -19.18, { floor: 1, tag: 'glb-shelf-2f' });
  }
  // B1 북동쪽 벽면 캐비닛·원목 선반장은 g9 WINE & LIQUOR 코너(floors.js buildB1Modern)로 교체됨
}

/* ================= 재질 ================= */
function makeMaterials() {
  const fm = TEX.marbleFloorMaps();
  const brass = TEX.brassTex();
  const steel = TEX.steelTex();
  const wall = TEX.wallTex();
  const ceil = TEX.ceilingTex();
  const walnut = TEX.woodTex('#3f2b1d', [1.6, 1.6], 31);
  const oak = TEX.woodTex('#7b5b3c', [2, 2], 47);
  const fluted = TEX.flutedTex('#efe7d8', 12);
  const stone = TEX.stoneTex('#2b2b30');
  const terrazzo = TEX.terrazzoTex();
  const M = {};
  // 바닥 — 크림 대리석 (광택 + 은은한 결)
  M.floor = new THREE.MeshPhysicalMaterial({
    map: fm.map, color: 0xc3b8a4, roughnessMap: fm.roughnessMap, roughness: 1.0, metalness: 0.02,
    clearcoat: 0.7, clearcoatRoughness: 0.10, envMapIntensity: 1.15,
    side: THREE.DoubleSide,   // Phase A: B2·B1에서 위층 바닥 아랫면이 뻥 뚫려 보이지 않게 양면
  });
  M.floor2 = new THREE.MeshPhysicalMaterial({
    map: TEX.parquetTex(), roughness: 0.62, metalness: 0.02, clearcoat: 0.25, clearcoatRoughness: 0.35, envMapIntensity: 0.55,
    side: THREE.DoubleSide,
  });
  M.brass = new THREE.MeshStandardMaterial({ map: brass, color: 0xf3dcae, roughness: 0.26, metalness: 0.95, envMapIntensity: 1.35 });
  M.brassDim = new THREE.MeshStandardMaterial({ map: brass, color: 0xbb9a5c, roughness: 0.42, metalness: 0.85, envMapIntensity: 1.0 });
  M.steel = new THREE.MeshStandardMaterial({ map: steel, roughness: 0.28, metalness: 0.9, envMapIntensity: 1.2 });
  M.darkMetal = new THREE.MeshStandardMaterial({ color: 0x24232a, roughness: 0.38, metalness: 0.75 });
  M.black = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.5, metalness: 0.35 });
  M.wall = new THREE.MeshStandardMaterial({ map: wall, color: 0xd9cfbb, roughness: 0.94, metalness: 0.0 });
  M.wallWarm = new THREE.MeshStandardMaterial({ color: 0xe8dfcd, roughness: 0.86 });
  M.wallPanel = new THREE.MeshStandardMaterial({ map: fluted, color: 0xf6efe1, roughness: 0.66, metalness: 0.02, envMapIntensity: 0.7 });
  // Phase A: 천장은 고주파 텍스처를 뺀 매끈한 크림 톤 + 양면(DoubleSide) — 아래에서 올려다볼 때 무아레·뒷면 컬링 없음
  M.ceiling = new THREE.MeshStandardMaterial({ map: ceil, color: 0xf2ecdf, roughness: 0.96, side: THREE.DoubleSide });
  M.ceilingCoffer = new THREE.MeshStandardMaterial({ map: ceil, color: 0xf4efe4, roughness: 0.96, side: THREE.DoubleSide });
  M.ceiling2 = new THREE.MeshStandardMaterial({ color: 0xe8e0d0, roughness: 0.95, side: THREE.DoubleSide });
  M.cream = new THREE.MeshStandardMaterial({ color: 0xefe7d8, roughness: 0.74 });
  M.ivory = new THREE.MeshStandardMaterial({ color: 0xf6f0e4, roughness: 0.6 });
  M.marble = new THREE.MeshPhysicalMaterial({ map: fluted, color: 0xf7f1e5, roughness: 0.24, metalness: 0.02, clearcoat: 0.6, clearcoatRoughness: 0.12, envMapIntensity: 1.1 });
  M.marblePlain = new THREE.MeshPhysicalMaterial({ map: fm.map, color: 0xf8f3e9, roughness: 0.2, metalness: 0.02, clearcoat: 0.65, clearcoatRoughness: 0.1, envMapIntensity: 1.15 });
  M.marbleDark = new THREE.MeshPhysicalMaterial({ map: stone, color: 0x4a4a52, roughness: 0.22, metalness: 0.1, clearcoat: 0.6, envMapIntensity: 1.0 });
  // 파사드 밴드 — 예전 검은 석재 띠가 '정문 위 검정 띠'로 보였다 → 밝은 트래버틴
  M.facadeStone = new THREE.MeshStandardMaterial({ map: wall, color: 0xe4d9c4, roughness: 0.72, metalness: 0.06 });
  M.stoneTop = new THREE.MeshPhysicalMaterial({ map: stone, color: 0x3c3c42, roughness: 0.18, metalness: 0.12, clearcoat: 0.7, clearcoatRoughness: 0.1, envMapIntensity: 1.1 });
  M.terrazzo = new THREE.MeshStandardMaterial({ map: terrazzo, color: 0xf3ece0, roughness: 0.4, metalness: 0.02, envMapIntensity: 0.7 });
  M.charcoal = new THREE.MeshStandardMaterial({ color: 0x221f1c, roughness: 0.72 });
  M.walnut = new THREE.MeshStandardMaterial({ map: walnut, color: 0x6f5136, roughness: 0.55, metalness: 0.02, envMapIntensity: 0.6 });
  M.walnutLight = new THREE.MeshStandardMaterial({ map: oak, color: 0x8f6b46, roughness: 0.5, metalness: 0.02, envMapIntensity: 0.6 });
  M.glass = new THREE.MeshPhysicalMaterial({
    color: 0xe4eef0, roughness: 0.03, metalness: 0.0, transparent: true, opacity: 0.13,
    side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 2.4, clearcoat: 1, clearcoatRoughness: 0.02,
  });
  M.glassCase = new THREE.MeshPhysicalMaterial({
    color: 0xe6f2f4, roughness: 0.04, metalness: 0.0, transparent: true, opacity: 0.09,
    side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 2.6,
  });
  M.lightPanel = new THREE.MeshStandardMaterial({ color: 0xfffaf0, emissive: 0xfff0d8, emissiveIntensity: 1.5, roughness: 0.4 });
  M.lightStrip = new THREE.MeshStandardMaterial({ color: 0xfff8ea, emissive: 0xffe2b8, emissiveIntensity: 1.9, roughness: 0.5 });
  M.mirror = new THREE.MeshStandardMaterial({ color: 0xe6eef0, roughness: 0.04, metalness: 0.96, envMapIntensity: 2.0 });
  M.cloth = new THREE.MeshStandardMaterial({ color: 0x6f5548, roughness: 0.9 });
  M.leaf = new THREE.MeshStandardMaterial({ color: 0x35563a, roughness: 0.8 });
  M.soil = new THREE.MeshStandardMaterial({ color: 0x2a1f16, roughness: 0.95 });
  M.paper = new THREE.MeshStandardMaterial({ color: 0xe8dfcc, roughness: 0.9 });
  M.screen = new THREE.MeshBasicMaterial({ color: 0x9fffc4 });
  M.red = new THREE.MeshBasicMaterial({ color: 0xff3020 });
  M.gold = new THREE.MeshStandardMaterial({ color: 0xd9b45e, roughness: 0.2, metalness: 0.95, envMapIntensity: 1.4 });
  // ── Phase A 공용 팔레트 (크림 · 딥그린 · 골드) — 로비·복도·에스컬레이터·엘리베이터 프레임 등 '공용 건축'에만 쓴다.
  //    브랜드 부스 로고·고유색·진열 상품 색은 절대 이 재질로 덮지 않는다(카운터 경계 분리).
  M.deepGreen = new THREE.MeshStandardMaterial({ color: 0x1d3b31, roughness: 0.46, metalness: 0.18, envMapIntensity: 0.85 });
  M.deepGreenMatte = new THREE.MeshStandardMaterial({ color: 0x22423a, roughness: 0.8, metalness: 0.05 });
  M.creamSmooth = new THREE.MeshStandardMaterial({ color: 0xf0e8d8, roughness: 0.88, side: THREE.DoubleSide });
  M.carpet = new THREE.MeshStandardMaterial({ map: TEX.carpetTex(), color: 0x9a9a9a, roughness: 0.98 });
  M.cardboard = new THREE.MeshStandardMaterial({ map: TEX.cardboardTex ? TEX.cardboardTex() : null, color: 0xcba879, roughness: 0.9 });
  M.hoarding = new THREE.MeshStandardMaterial({ map: TEX.hoardingTex(), color: 0xffffff, roughness: 0.55, metalness: 0.2, envMapIntensity: 0.9, emissive: 0x120f0c, emissiveIntensity: 0.5 });
  M.invisible = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
  M.cove = new THREE.MeshStandardMaterial({ color: 0xfff6e6, emissive: 0xffdcae, emissiveIntensity: 1.7, roughness: 0.5 });
  M.coveCool = new THREE.MeshStandardMaterial({ color: 0xf2f7ff, emissive: 0xdfeaff, emissiveIntensity: 1.2, roughness: 0.5 });
  return M;
}

/* ================= 환경맵 ================= */
function buildEnvironment(scene, W) {
  const canvas = TEX.envCanvas();
  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(W.renderer);
  const rt = pmrem.fromEquirectangular(tex);
  pmrem.dispose();
  tex.dispose();
  scene.environment = rt.texture;
  W.envRT = rt;
}

/* ================= 외곽 ================= */
function buildShell(scene, W, M) {
  scene.background = new THREE.Color(0x0b0d12);
  scene.fog = new THREE.Fog(0x1a1a22, 60, 150);
  const F = L.floor;

  // 1F 바닥 — 양쪽 1F↔2F 웰 아래로 옮긴 1F↔B1 에스컬레이터 구멍(B1_HOLES)을 빼고 깐다(d37)
  const B1_FLOOR_HOLES = B1_HOLES.map((s) => ({ x1: s.x1 - 0.05, x2: s.x2 + 0.05, z1: s.z1, z2: s.z2 }));
  for (const r of rectsMinus({ x1: F.x1, x2: F.x2, z1: F.z1, z2: F.z2 }, B1_FLOOR_HOLES)) {
    const floor = plane(r.x2 - r.x1, r.z2 - r.z1, M.floor, { rx: -Math.PI / 2 });
    floor.position.set((r.x1 + r.x2) / 2, 0, (r.z1 + r.z2) / 2);
    floor.receiveShadow = true;
    scene.add(floor);
  }
  // 1F 화장실 블록이 외벽을 뚫고 밖으로 파고들 수 있게 외벽에 개구부(d38)
  const RB1 = REST_BLOCKS['1F'], RB2 = REST_BLOCKS['2F'];
  const SHELL_E_HOLES = [
    { z1: RB1.z1 - 0.12, z2: RB1.az2 + 0.12, y1: 0, y2: 3.12 },
    { z1: RB2.z1 - 0.12, z2: RB2.az2 + 0.12, y1: F.h1, y2: F.h1 + 3.12 },
  ];

  // 외벽 (남쪽은 입구 개구부)
  const H = F.h2;
  addBox(scene, F.x2 - F.x1 + 0.6, H, 0.3, M.wall, 0, H / 2, F.z1 - 0.15);
  addBox(scene, 0.3, H, F.z2 - F.z1 + 0.6, M.wall, F.x1 - 0.15, H / 2, 0);
  wallSegZ(scene, { x: F.x2 + 0.15, thick: 0.3, z1: F.z1 - 0.3, z2: F.z2 + 0.3, y1: 0, y2: H, mat: M.wall, holes: SHELL_E_HOLES });
  const d = L.door;
  // 남벽 — 1F 쇼윈도(0.42~3.58m)와 2F 정면 통유리(5.50~7.42m) 자리는 벽을 비우고 유리만 남긴다.
  //   예전엔 남벽이 통짜라 유리 뒤가 벽으로 막혀, 안에서는 뿌연 판처럼 보이고 밖 풍경이 전혀 비치지 않았다.
  const win1 = { y1: 0.42, y2: 3.58 };     // 1F 양옆 쇼유리
  const win2 = { y1: 5.50, y2: 7.42 };     // 2F 정면 통유리
  const southWall = (x1, x2, y1, y2) => {
    if (x2 - x1 < 0.05 || y2 - y1 < 0.03) return;
    addBox(scene, x2 - x1, y2 - y1, 0.3, M.wall, (x1 + x2) / 2, (y1 + y2) / 2, F.z2 + 0.15);
  };
  for (const [xa, xb] of [[F.x1, d.x1], [d.x2, F.x2]]) {
    southWall(xa, xb, 0, win1.y1);           // 유리 아래 걸레받이
    southWall(xa, xb, win1.y2, win2.y1);     // 1F·2F 사이 파사드
    southWall(xa, xb, win2.y2, H);           // 창 위 머리 벽
  }

  // 서벽 — 엘리베이터 카가 매립된 자리(ELEV_CAB z 범위)는 비워 둔다(d20).
  //   이 벽 콜라이더는 전 층(floor:null)이라 카 문 개구부까지 막고 있었다 그 자리는 엘리베이터 코어가 자기 벽 콜라이더로 막는다.
  // d35: 이 외곽 벽 콜라이더는 1F 전용이다(floor 0). 예전엔 floor 미지정=전 층이라
  //   지하로 넓힌 B2 안(z ±20 부근)에 보이지 않는 벽 사각형이 생겨 주차장을 가로질러 막았다.
  W.addCollider(F.x1 - 0.5, F.x1 + 0.35, F.z1, ELEV_CAB.z1 - 0.16, { floor: 0, tag: 'wall' });
  W.addCollider(F.x1 - 0.5, F.x1 + 0.35, ELEV_CAB.z2 + 0.16, F.z2, { floor: 0, tag: 'wall' });
  // 동벽 — B2 지하주차장 경사로 출입구 자리(z 6.4~9.1)와 1F·2F 화장실 블록 개구부는 비워 둔다(제보 14·d38)
  W.addCollider(F.x2 - 0.35, F.x2 + 0.5, F.z1, PRAMP.door.z1, { floor: 0, tag: 'wall' });
  W.addCollider(F.x2 - 0.35, F.x2 + 0.5, PRAMP.door.z2, F.z2, { floor: 0, tag: 'wall' });
  // 화장실 블록 z 구간만 빼고 동쪽 외벽 콜라이더를 다시 건다(1F 블록은 floor 0 — z -6.72~1.70 비움)
  W.colliders = W.colliders.filter((c) => !(c.tag === 'wall' && c.floor === 0 && Math.abs(c.x1 - (F.x2 - 0.35)) < 0.02));
  {
    const zr = [[F.z1, RB1.z1 - 0.12], [RB1.az2 + 0.12, PRAMP.door.z1], [PRAMP.door.z2, F.z2]];
    for (const [za, zb] of zr) if (zb - za > 0.05) W.addCollider(F.x2 - 0.35, F.x2 + 0.5, za, zb, { floor: 0, tag: 'wall' });
  }
  W.addCollider(F.x1, F.x2, F.z1 - 0.5, F.z1 + 0.35, { floor: 0, tag: 'wall' });
  W.addCollider(F.x1, d.x1, F.z2 - 0.25, F.z2 + 0.3, { floor: 0, tag: 'wall' });
  W.addCollider(d.x2, F.x2, F.z2 - 0.25, F.z2 + 0.3, { floor: 0, tag: 'wall' });

  // 하단 우드 베이스 · 상단 크라운
  for (const yy of [0.09]) {
    addBox(scene, F.x2 - F.x1, 0.18, 0.06, M.walnut, 0, yy, F.z2 - 0.03, { receive: false });
  }
  addBox(scene, F.x2 - F.x1, 0.1, 0.08, M.brass, 0, H - 0.3, F.z2 - 0.06, { receive: false });

  // 1F 천장 (계단 샤프트는 비움)
  //   gy 를 2F 슬래브 바로 아래(0.09m)까지 내려 슬래브 바닥과의 z-fighting 깜빡임을 없앤다.
  //   2F 슬래브가 열린 로비(z > slabZMax) 위로는 1F 천장을 깔지 않는다 — 2F 난간에서 내려다보면 뚫려 있다.
  const gy = F.h1 - 0.09;
  const OPEN_LOBBY = { x1: -20, x2: 20, z1: F.slabZMax, z2: F.z2 + 1 };
  const ceilMat = M.ceiling;
  W.ceil1F = W.ceil1F || [];
  const addCeil = (x1, x2, z1, z2) => {
    const p = plane(x2 - x1, z2 - z1, ceilMat, { rx: Math.PI / 2, receive: false });
    p.position.set((x1 + x2) / 2, gy, (z1 + z2) / 2);
    scene.add(p);
    W.ceil1F.push(p);
  };
  const AT = L.atrium;
  addCeil(F.x1, AT.x1, F.z1, F.slabZMax);
  addCeil(AT.x2, F.x2, F.z1, F.slabZMax);
  addCeil(AT.x1, AT.x2, F.z1, AT.z1);
  addCeil(AT.x1, AT.x2, AT.z2, F.slabZMax);

  // 천장 코브 조명 — 아트리움·에스컬레이터 개구부와 2F 사인 띠 위를 가로지르지 않게 잘라 배치한다
  //   (FASCIA 띠는 천장 밑까지 올라오므로 그 구간에는 조명·격자 바를 넣지 않는다)
  const stripHoles = CEIL_HOLES.concat([{ x1: FASCIA.x1, x2: FASCIA.x2, z1: FASCIA.z1, z2: FASCIA.z2 }, OPEN_LOBBY]);
  for (const x of [-13.0, -6.2, 6.2, 13.0]) {
    for (const [za, zb] of stripSpans('z', x, -19.4, 1.9, 0.08, stripHoles)) {
      addBox(scene, 0.1, 0.06, zb - za, M.lightStrip, x, gy - 0.08, (za + zb) / 2, { cast: false, receive: false });
    }
  }
  for (const z of [-16.5, -7.0, -1.0]) {
    for (const [xa, xb] of stripSpans('x', z, -16.6, 16.6, 0.08, stripHoles)) {
      addBox(scene, xb - xa, 0.06, 0.1, M.lightStrip, (xa + xb) / 2, gy - 0.08, z, { cast: false, receive: false });
    }
  }
  W.lightStripMat = M.lightStrip;

  // 천장 코퍼 · 다운라이트
  buildCeilingDetail(scene, M, F, gy);

  // 로비 매트
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 3.0), new THREE.MeshStandardMaterial({ map: TEX.matTex(), roughness: 0.95 }));
  // 안쪽(매장)에서 정문을 바라보는 시점에 글자가 바로 읽히도록 180° 회전
  mat.rotation.set(-Math.PI / 2, 0, Math.PI); mat.position.set(0, 0.014, 18.1); mat.receiveShadow = true;
  scene.add(mat);

  // 기둥 — 플루티드 대리석 + 황동 베이스·캐피털 + 업라이트
  // 정문 발판 앞 로비를 비우기 위해 앞쪽 기둥은 좌우로 물린다
  const colSpots = [[-9.0, 16.5], [9.0, 16.5], [-12.7, 0.8], [10.8, 1.2]];
  for (const [x, z] of colSpots) {
    const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
    addBox(g, 0.66, 0.16, 0.66, M.charcoal, 0, 0.08, 0);
    addBox(g, 0.58, 0.24, 0.58, M.stoneTop, 0, 0.28, 0, { receive: false });
    // d36: 기동은 베이스(0.40m)부터 천장(gy)까지 끊김 없이 닿게 쌓는다 — 예전엔 3.55m 기준으로 지어
    //   천장이 3.91m 로 내려온 뒤 상단 캐피탈 위 0.34m 가 허공에 끊겨 보였다.
    const shaftTop = gy - 0.16;                      // 캐피탈이 앉을 높이
    const shaftH = shaftTop - 0.40;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, shaftH, 20), M.marble);
    col.position.y = 0.40 + shaftH / 2; col.castShadow = true; col.receiveShadow = true; g.add(col);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.275, 0.275, 0.05, 20), M.brass);
    band.position.y = 0.42; g.add(band);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.26, 0.18, 20), M.brassDim);
    cap.position.y = gy - 0.08; g.add(cap);            // 0.16~0.18m 두께 — 윗면이 천장 gy 에 딱 닿는다
    // 기동 상단 업라이트 링 — 천장에 빛이 번진다
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.30, 0.02, 6, 28), M.cove);
    ring.rotation.x = Math.PI / 2; ring.position.y = gy - 0.22; g.add(ring);
    // 1F 기둥 — floor 를 비우면 2F~5F·B1 내비까지 막아 '투명 벽'이 된다
    W.addCollider(x - 0.35, x + 0.35, z - 0.35, z + 0.35, { floor: 0, tag: 'pillar' });
  }
  // 벽면 마감 (우드 웨인스코트 · 황동 리빌 · 플루티드 필라스터 · 크라운)
  buildWallTrim(scene, M, F, gy);

  // 벽 포스터 (동벽 포스터는 화장실 블록 자리여서 뺐다 — d38)
  // 벽 포스터 — 백킹 판과 겹쳐 z-fighting 하지 않게 실내 쪽으로 8cm 띄우고, 실내를 향하게 돌린다
  const posters = [
    { x: -17.28, z: 6.4, ry: Math.PI / 2, seed: 1, bx: -17.40, bz: 6.4, bw: 0.05, bd: 1.5 },
    { x: -11.1, z: 19.96, ry: Math.PI, seed: 3, bx: -11.1, bz: 20.08, bw: 1.5, bd: 0.05 },
    // 2026-12-19: 화보 포스터 4종 중 향수(seed 0 = poster_perfume)가 어디에도 걸리지 않아 남쪽 벽 동측(서측과 대칭)에 건다
    { x: 11.1, z: 19.96, ry: Math.PI, seed: 0, bx: 11.1, bz: 20.08, bw: 1.5, bd: 0.05 },
  ];
  for (const q of posters) {
    addBox(scene, q.bw, 2.1, q.bd, M.charcoal, q.bx, 2.0, q.bz, { receive: false });
    const p = plane(1.4, 2.0, new THREE.MeshStandardMaterial({ map: TEX.posterPhotoTex(q.seed), roughness: 0.8 }), { ry: q.ry, receive: false });
    p.position.set(q.x, 2.0, q.z);
    scene.add(p);
  }
}


/* ================= 벽 마감 ================= */
function buildWallTrim(scene, M, F, gy) {
  const H = F.h2;
  const panelH = 0.95;
  // d38: 동쪽 벽은 1F 화장실 블록 자리(1F 높이)를 비우고 구간으로 나눠 붙인다
  const RB1 = REST_BLOCKS['1F'];
  const eastSpans = [
    [F.z1, RB1.z1 - 0.14],
    [RB1.az2 + 0.14, F.z2],
  ].filter(([a, b]) => b - a > 0.4);
  const walls = [
    { axis: 'x', at: F.z1, from: F.x1, to: F.x2, n: 1 },              // 북
    { axis: 'x', at: F.z2, from: F.x1, to: L.door.x1, n: -1 },        // 남(좌)
    { axis: 'x', at: F.z2, from: L.door.x2, to: F.x2, n: -1 },        // 남(우)
    { axis: 'z', at: F.x1, from: F.z1, to: F.z2, n: 1 },              // 서
    ...eastSpans.map(([a, b]) => ({ axis: 'z', at: F.x2, from: a, to: b, n: -1 })),  // 동(화장실 블록 비움)
  ];
  for (const w of walls) {
    const len = Math.abs(w.to - w.from);
    if (len < 0.4) continue;
    const c = (w.from + w.to) / 2;
    const off = 0.055 * w.n;
    const place = (thick, y, h, mat, extra = 0) => {
      if (w.axis === 'x') addBox(scene, len, h, thick, mat, c, y, w.at + off + extra * w.n, { receive: false });
      else addBox(scene, thick, h, len, mat, w.at + off + extra * w.n, y, c, { receive: false });
    };
    // Phase A — 공용 로비·복도 웨인스코트: 딥그린 락커 + 황동 리빌(크림 벽·골드 몰딩과 3색 통일)
    place(0.07, panelH / 2, panelH, M.deepGreen);
    // 황동 리빌
    place(0.085, panelH + 0.03, 0.035, M.brass);
    // 상단 몰딩
    place(0.12, H - 0.42, 0.14, M.cream);
    place(0.14, H - 0.5, 0.03, M.brassDim);
    // 웨인스코트 세로 황동 조인트
    const step = 2.6;
    const n = Math.max(1, Math.round(len / step));
    for (let i = 0; i <= n; i++) {
      const t = w.from + ((w.to - w.from) * i) / n;
      if (w.axis === 'x') addBox(scene, 0.035, panelH, 0.09, M.brass, t, panelH / 2, w.at + off, { receive: false });
      else addBox(scene, 0.09, panelH, 0.035, M.brass, w.at + off, panelH / 2, t, { receive: false });
    }
    // 플루티드 필라스터 (벽면 리듬)
    const pn = Math.max(1, Math.round(len / 6.2));
    for (let i = 1; i < pn; i++) {
      const t = w.from + ((w.to - w.from) * i) / pn;
      if (w.axis === 'x') {
        addBox(scene, 0.62, H - 0.6, 0.1, M.wallPanel, t, (H - 0.6) / 2, w.at + off + 0.03 * w.n, { receive: false });
        addBox(scene, 0.7, 0.1, 0.14, M.brassDim, t, 0.06, w.at + off, { receive: false });
      } else {
        addBox(scene, 0.1, H - 0.6, 0.62, M.wallPanel, w.at + off + 0.03 * w.n, (H - 0.6) / 2, t, { receive: false });
        addBox(scene, 0.14, 0.1, 0.7, M.brassDim, w.at + off, 0.06, t, { receive: false });
      }
    }
  }
}

/* ================= 천장 코퍼 · 다운라이트 ================= */
function buildCeilingDetail(scene, M, F, gy) {
  const sx1 = F.x1 + 1.0, sx2 = F.x2 - 1.0;
  const sz1 = F.z1 + 1.0, sz2 = F.z2 - 1.0;
  const A = L.atrium, S = L.stair;
  // 2F 슬래브가 열린 로비(z > slabZMax) 위에는 1F 천장 부속(다운라이트·격자)을 두지 않는다
  const blocked = (x, z) =>
    z > F.slabZMax - 0.1 ||
    (x > A.x1 - 0.6 && x < A.x2 + 0.6 && z > A.z1 - 0.6 && z < A.z2 + 0.6) ||
    (x > S.x1 - 0.4 && x < S.x2 + 0.4 && z > S.z1 - 0.4 && z < S.z2 + 0.4);
  // 다운라이트 (작은 원형 발광 + 주변 링)
  const discGeo = new THREE.CircleGeometry(0.085, 14);
  const ringGeo = new THREE.RingGeometry(0.10, 0.135, 18);
  const ringMat = new THREE.MeshStandardMaterial({ color: 0xcbb287, roughness: 0.35, metalness: 0.9, side: THREE.DoubleSide });
  const stepX = 2.55, stepZ = 2.55;
  for (let x = sx1; x <= sx2 + 0.001; x += stepX) {
    for (let z = sz1; z <= sz2 + 0.001; z += stepZ) {
      if (blocked(x, z)) continue;
      const d = new THREE.Mesh(discGeo, M.lightPanel);
      d.rotation.x = Math.PI / 2; d.position.set(x, gy - 0.035, z);
      scene.add(d);
      const r = new THREE.Mesh(ringGeo, ringMat);
      r.rotation.x = Math.PI / 2; r.position.set(x, gy - 0.030, z);
      scene.add(r);
    }
  }
  // 코퍼 프레임 (천장 격자 라인) — 개구부·2F 사인 띠 위를 가로지르지 않게 구간을 나눠 배치
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x6b5a42, roughness: 0.45, metalness: 0.6 });
  const gridHoles = CEIL_HOLES.concat([{ x1: FASCIA.x1, x2: FASCIA.x2, z1: FASCIA.z1, z2: FASCIA.z2 }, { x1: -20, x2: 20, z1: F.slabZMax, z2: F.z2 + 1 }]);
  for (let x = sx1; x <= sx2 + 0.001; x += stepX) {
    for (const [za, zb] of stripSpans('z', x, sz1, sz2, 0.08, gridHoles)) {
      addBox(scene, 0.05, 0.03, zb - za, frameMat, x, gy - 0.03, (za + zb) / 2, { cast: false, receive: false });
    }
  }
  for (let z = sz1; z <= sz2 + 0.001; z += stepZ) {
    for (const [xa, xb] of stripSpans('x', z, sx1, sx2, 0.08, gridHoles)) {
      addBox(scene, xb - xa, 0.03, 0.05, frameMat, (xa + xb) / 2, gy - 0.03, z, { cast: false, receive: false });
    }
  }
}

/* ================= 바닥 라이트 풀 ================= */
function buildLightPools(scene) {
  const tex = TEX.glowTex();
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffe6c0 });
  const geo = new THREE.PlaneGeometry(5.2, 5.2);
  const spots = [
    [0, 12.2], [-6.4, 12.2], [6.4, 12.2],
    [-8.0, 6.2], [-8.0, 9.4], [4.4, 5.8], [4.4, 9.2],
    [-3.0, -5.4], [-3.0, -11.0],
  ];
  for (const [x, z] of spots) {
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.02, z);
    m.renderOrder = 1;
    scene.add(m);
  }
}

/* ================= 환경광 세기 조절 ================= */
// 환경맵(IBL)이 모든 확산 재질을 밝히면 장면이 밋밋해진다.
// 금속만 반사를 온전히 받고, 천·대리석·목재는 은은하게만 받도록 낮춘다.
function tameEnvironment(scene) {
  const seen = new Set();
  scene.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of list) {
      if (!m || seen.has(m)) continue;
      seen.add(m);
      if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) {
        const metal = m.metalness ?? 0;
        if (metal < 0.5) m.envMapIntensity = Math.min(m.envMapIntensity ?? 1, 0.18);
        else m.envMapIntensity = Math.min(m.envMapIntensity ?? 1, 1.25);
      }
    }
  });
}


/* ================= 고급 집기 · 그린 · 아트 ================= */
function buildLuxuryFillers(scene, W, M) {
  // 대형 화분 + 관엽식물 — 정문 진입 동선을 비키게 벽 가장자리로만 둔다
  // Phase A: 에스컬레이터 옆 화장실 복도(x≈12)를 가로막던 화분 3개는 뺀다 — 복도 통행을 완전히 비운다
  // 2026-12-19: 에스컬레이터 옆 좁은 복도(동쪽 x≈16.9) 화분 2개 제거 — 통로를 막던 문제
  const plantSpots = [
    [-5.55, 12.55, 0.85],
  ];
  for (const [x, z, sc] of plantSpots) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    scene.add(g);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.30 * sc, 0.24 * sc, 0.52 * sc, 18), M.stoneTop);
    pot.position.y = 0.26 * sc; pot.castShadow = true; pot.receiveShadow = true; g.add(pot);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.30 * sc, 0.022 * sc, 6, 22), M.brassDim);
    lip.rotation.x = Math.PI / 2; lip.position.y = 0.52 * sc; g.add(lip);
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.27 * sc, 0.27 * sc, 0.03, 16), M.soil);
    soil.position.y = 0.52 * sc; g.add(soil);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.035 * sc, 0.055 * sc, 0.85 * sc, 8), new THREE.MeshStandardMaterial({ color: 0x4a3624, roughness: 0.9 }));
    trunk.position.y = 0.95 * sc; trunk.castShadow = true; g.add(trunk);
    const rnd2 = (a, b) => a + Math.random() * (b - a);
    for (let i = 0; i < 9; i++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(rnd2(0.20, 0.32) * sc, 8, 6), M.leaf);
      const a = (i / 9) * Math.PI * 2 + Math.random();
      leaf.position.set(Math.cos(a) * rnd2(0.06, 0.30) * sc, 1.5 * sc + rnd2(-0.12, 0.34) * sc, Math.sin(a) * rnd2(0.06, 0.30) * sc);
      leaf.scale.set(1, rnd2(0.7, 1.1), 1);
      leaf.castShadow = true;
      g.add(leaf);
    }
    W.addCollider(x - 0.34 * sc, x + 0.34 * sc, z - 0.34 * sc, z + 0.34 * sc, { floor: 0, tag: 'planter' });
  }

  // 벤치 (월넛 + 크림 쿠션) — 정문 통로를 막지 않게 벽 가장자리로 옮겼다
  const bench = (x, z, ry) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
    addBox(g, 1.85, 0.12, 0.62, M.walnut, 0, 0.40, 0);
    addBox(g, 1.75, 0.10, 0.55, M.ivory, 0, 0.50, 0, { receive: false });
    for (const s2 of [-1, 1]) addBox(g, 0.10, 0.34, 0.52, M.brassDim, s2 * 0.80, 0.18, 0, { receive: false });
    addBox(g, 1.85, 0.04, 0.05, M.brass, 0, 0.34, 0.30, { receive: false });
    W.addCollider(x - 0.95, x + 0.95, z - 0.36, z + 0.36, { floor: 0, tag: 'bench' });
  };
  // Phase A: 1F 계단 옆 RESTROOM 복도 한가운데 떠 있던 벤치(11.9, 8.0) 제거 — 통로를 가로막았다

  // 월 아트 (골드 프레임 + 추상 캔버스)
  const art = (x, y, z, ry, seed) => {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; scene.add(g);
    addBox(g, 1.55, 2.05, 0.09, M.gold, 0, 0, 0, { receive: false });
    const tex = TEX.posterPhotoTex(seed);
    const canvas = plane(1.36, 1.86, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82 }), { receive: false });
    canvas.position.z = 0.055;
    g.add(canvas);
    addBox(g, 1.62, 0.05, 0.16, M.brassDim, 0, -1.06, 0.02, { receive: false });
  };
  // 필라스터는 z=-9,-3,3,9 에 서므로 액자는 그 사이 빈 벽면에만 건다
  art(12.92, 2.15, 11.6, -Math.PI / 2, 2);
  // 서벽 액자는 부티크(bo_lum·bo_botan·bo_chic)가 벽을 차지해 안에서 보이지 않는다 — 제거

  // (허공에 뜬 액자·화장실 벽을 뚫던 아트월/층안내판은 제거 — 벽면에 붙은 것만 남긴다)
  // 층 안내판 — 서벽 부티크(bo_lum z 8.1~13.5 / bo_botan z -0.5~4.9) 사이 빈 벽면으로 옮겨 캐노피에 가리지 않게 한다
  // Phase A — 층 안내 디렉토리: 영문 통일 7개 층 + 딥그린 판·골드 레터링
  addBox(scene, 0.06, 1.78, 2.34, M.deepGreen, -12.90, 2.55, 6.5, { receive: false, cast: false });
  addBox(scene, 0.08, 0.05, 2.4, M.brass, -12.895, 3.46, 6.5, { receive: false, cast: false });
  addBox(scene, 0.08, 0.05, 2.4, M.brass, -12.895, 1.64, 6.5, { receive: false, cast: false });
  const guide = signPlane(2.2, 1.6, 'FLOOR GUIDE', 'B2 PARKING\nB1 FOOD HALL\n1F BEAUTY & LUXURY\n2F FASHION HALL\n3F LIVING & APPLIANCE\n4F CULTURE & KIDS\n5F CINEMA & VIP', { tone: 'light', glow: 0.45, px: 1024 });
  guide.position.set(-12.86, 2.55, 6.5);
  guide.rotation.y = Math.PI / 2;
  scene.add(guide);

  // 입구 중앙 마네킹 단상은 제거 — 정문 동선·시야를 비운다
}

function buildMannequinPodium(scene, W, M, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  scene.add(g);
  // 3단 원형 대리석 단상 + 황동 링
  const b1 = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.18, 0.16, 36), M.stoneTop);
  b1.position.y = 0.08; b1.castShadow = true; b1.receiveShadow = true; g.add(b1);
  const b2 = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.06, 0.16, 36), M.marblePlain);
  b2.position.y = 0.24; b2.castShadow = true; g.add(b2);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.04, 0.025, 6, 40), M.brass);
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.32; g.add(ring);
  // 단상 위 마네킹 2구 (서로 다른 방향)
  const m1 = makeMannequin(M);
  m1.position.set(-0.34, 0.32, 0.10); m1.rotation.y = 0.34; g.add(m1);
  const m2 = makeMannequin(M, 'gown');
  m2.position.set(0.40, 0.32, -0.12); m2.rotation.y = -2.5; m2.scale.setScalar(0.98); g.add(m2);
  W.addCollider(x - 1.16, x + 1.16, z - 1.16, z + 1.16, { floor: 0, tag: 'podium' });
  // 단상 사인 — 바닥에 눕힌 작은 황동 명판
  const pl = signPlane(1.1, 0.14, 'MANNEQUIN', '1F LUXURY', { tone: 'light', glow: 0.2, px: 512 });
  pl.position.set(0, 0.335, 0.98);
  pl.rotation.x = -Math.PI / 2;
  g.add(pl);
  return g;
}

/* ================= 조명 ================= */
function buildLighting(scene, W, M) {
  // 얕고 따뜻한 실내광 — 밝기보다 대비와 깊이를 살린다
  const hemi = new THREE.HemisphereLight(0xb9cddc, 0x2e2418, 0.26);
  scene.add(hemi);
  W.hemi = hemi;
  // 실내 기본광 — 너무 어두워 매장이 갈색으로 죽던 문제(제보 26) 완화. 저사양 모드 밝기 보정(game.js applyLowSpecVisuals)이 참조한다
  W.indoorAmb = new THREE.AmbientLight(0xffeed6, 0.19);
  scene.add(W.indoorAmb);
  W.outdoorAmb = new THREE.AmbientLight(0xfff2e0, 0.42);
  scene.add(W.outdoorAmb);

  const sun = new THREE.DirectionalLight(0xffdfb4, 0.75);
  sun.position.set(9, 16, 24);
  sun.target.position.set(0, 0, 2);
  sun.castShadow = true;
  // Phase A(성능·떨림 방지): 2048 → 1024 로 줄이고 그림자 범위도 건물+광장에 맞게 조여 texel 밀도를 유지.
  //   광원·타겟은 고정 좌표(카메라 추적 없음) — 그림자 경계가 매 프레임 흔들리지 않는다.
  sun.shadow.mapSize.set(1024, 1024);
  sun.position.set(24, 46, 62);
  sun.target.position.set(0, 0, 2);
  sun.shadow.camera.left = -27; sun.shadow.camera.right = 27;
  sun.shadow.camera.top = 40; sun.shadow.camera.bottom = -32;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 170;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.045;   // 천장·벽 줄무늬(섀도우 아크네)·접촉면 떨림 억제
  sun.shadow.radius = 2;
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun); scene.add(sun.target);
  W.sun = sun;

  // 로비 다운라이트 풀
  const down = (x, z, color = 0xffe7c2, intensity = 12, dist = 11) => {
    const l = new THREE.PointLight(color, intensity, dist, 2);
    l.position.set(x, 3.35, z);
    l.userData.max = intensity;   // 존 조명 on/off 시 복원할 기준값 (없으면 intensity가 undefined가 된다)
    scene.add(l);
    return l;
  };
  const add = (zone, l) => { (W.lights[zone] = W.lights[zone] || []).push(l); return l; };
  add('lobby', down(0, 12.2, 0xffe9c6, 3.2, 13));
  add('lobby', down(-6.4, 12.2, 0xffe6bd, 2.4, 10));
  add('lobby', down(6.4, 12.2, 0xffe6bd, 2.4, 10));
  // 1F 뷰티관(서벽 부티크 3) · 명품관(동측 플래그십 + 북 갤러리 3)
  add('starter', down(-8.6, 10.6, 0xffe4bb, 4.0, 13));
  add('starter', down(-8.6, 2.2, 0xffe4bb, 4.0, 13));
  add('starter', down(-8.6, -6.6, 0xffe4bb, 3.8, 13));
  add('fashion', down(5.6, 5.4, 0xffe2b8, 4.0, 13));
  add('fashion', down(-4.0, -10.4, 0xffe2b8, 6.4, 14));
  add('fashion', down(4.2, -10.4, 0xffe2b8, 6.4, 14));
  add('fashion', down(9.6, -10.4, 0xffe2b8, 5.6, 12));
  add('food', down(-3.0, -5.4, 0xffe6c2, 6.0, 15));
  add('food', down(-9.2, -2.2, 0xffe6c2, 4.0, 12));

  // 상단 코브에서 떨어지는 부드러운 확산광
  const wash = new THREE.SpotLight(0xfff0d4, 5.2, 26, Math.PI * 0.42, 0.9, 1.6);
  wash.position.set(0, 3.9, 11.0);
  wash.target.position.set(0, 0, 6.0);
  scene.add(wash); scene.add(wash.target);

  // 2F 조명 (해금 시 점등)
  const f2 = [];
  for (const [x, z] of [[-7, -6], [6, -6], [-7, -12], [6, -12]]) {
    const l = new THREE.PointLight(0xffe8c8, 4, 12, 2);
    l.position.set(x, 7.0, z);
    l.userData.max = 10;
    scene.add(l);
    f2.push(l);
  }
  W.lights.floor2 = f2;
  const cove2 = M.cove.clone();
  W.lights.floor2Cove = cove2;
  for (const x of [-9, -3, 3, 9]) {
    // 아트리움 개구부 위를 가로지르지 않게 구간을 나눠 배치 (x ±3 이 개구부 안을 지나던 문제)
    for (const [za, zb] of stripSpans('z', x, -13.4, 0.6, 0.1, [CEIL_HOLES[0]])) addBox(scene, 0.1, 0.06, zb - za, cove2, x, 7.55, (za + zb) / 2, { cast: false, receive: false });
  }

  W.zoneCove = {};
  // 바닥 라이트 풀 (다운라이트가 대리석에 떨어지는 느낌)
  buildLightPools(scene);
}

/* ================= 계단 · 2F ================= */
function buildShaft(scene, W, M) {
  const F = L.floor;
  W.floor2Gate = [];
  // ── 좌·우 대칭 에스컬레이터 웰 (양옆)
  for (const S of STAIRS) {
    // 웰 측벽 — 천장까지 세우지 않고 2F 난간 높이까지 + 유리 (로비가 답답하지 않게)
    for (const [wx, side] of [[S.x1 - 0.09, -1], [S.x2 + 0.09, 1]]) {
      addBox(scene, 0.16, 1.15, S.z2 - S.z1, M.wallWarm, wx, 0.58, (S.z1 + S.z2) / 2);
      const gl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.7, S.z2 - S.z1), M.glass);
      gl.position.set(wx, 2.3, (S.z1 + S.z2) / 2);
      scene.add(gl);
      addBox(scene, 0.06, 0.05, S.z2 - S.z1, M.brassDim, wx, 3.68, (S.z1 + S.z2) / 2, { receive: false });
      // 층을 지정하지 않으면 B1·B2·3F~5F 격자에도 '보이지 않는 벽'이 생긴다 — 1F·2F 에만 건다
      W.addCollider(wx - 0.10, wx + 0.10, S.z1 - 0.1, S.z2, { floor: 0, tag: 'wall' });
      W.addCollider(wx - 0.10, wx + 0.10, S.z1 - 0.1, S.z2, { floor: 1, tag: 'wall' });
    }
    // d37: 램프 아래 북쪽 막던 벽을 없앴다 — 이제 이 웰 북쪽 끝에서 지하(B1) 에스컬레이터를 타고 내린다
    // 2F 잠금 게이트 — 2F 계약 전에는 램프 입구를 완전히 막는다 (계약하면 비활성)
    W.floor2Gate.push(
      W.addCollider(S.x1 - 0.02, S.x2 + 0.02, S.z2 - 0.16, S.z2 + 0.16, { floor: 0, tag: 'floor2-gate' }),
      W.addCollider(S.x1, S.x2, S.z1 - 0.02, S.z1 + 0.22, { floor: 1, tag: 'floor2-gate' }),
    );
    // 램프 머리 위 헤더 + 층 안내 사인 — 좌(UP)·우(DOWN) 방향을 확실히 나눠 적는다(d37)
    const headY = 3.55, headW = S.x2 - S.x1, headZ = S.z2 - 0.14;
    addBox(scene, headW + 0.6, 0.95, 0.2, M.wallWarm, (S.x1 + S.x2) / 2, headY, headZ, { receive: false });
    addBox(scene, headW + 0.6, 0.05, 0.24, M.brassDim, (S.x1 + S.x2) / 2, headY + 0.48, headZ, { receive: false });
    addBox(scene, headW + 0.6, 0.05, 0.24, M.brassDim, (S.x1 + S.x2) / 2, headY - 0.48, headZ, { receive: false });
    // 2026-12-19: 헤더 크림 간판은 1F 입구 검은 간판(buildStairs)과 2중으로 겹쳐 보여 제거 — 헤더 판자·황동 띠만 남긴다
    // 2F 승강구 위 사인(북쪽 -z 를 바라봄) — 도착(UP) / 2F 탑승구(DOWN)
    const top = signPlane(2.1, 0.52, S.isUp ? '▲ UP · 2F ARRIVAL' : '▼ DOWN · FROM 2F', S.isUp ? 'ESCALATOR ▲ UP' : 'ESCALATOR ▼ DOWN', { tone: 'light', plate: true, glow: 0.75 });
    top.position.set((S.x1 + S.x2) / 2, 4.0 + 2.2, S.z1 + 0.24);
    top.rotation.y = Math.PI;
    top.material.side = THREE.FrontSide;
    scene.add(top);
  }

  // 2F 슬래브 — 중앙 아트리움(보이드)을 비워 둔다
  const A = L.atrium;
  const slabPiece = (x1, x2, z1, z2) => {
    if (x2 - x1 < 0.05 || z2 - z1 < 0.05) return;
    const p = plane(x2 - x1, z2 - z1, M.floor2, { rx: -Math.PI / 2 });
    p.position.set((x1 + x2) / 2, F.h1 + 0.02, (z1 + z2) / 2);
    p.receiveShadow = true;
    scene.add(p);
    // 슬래브 두께
    addBox(scene, x2 - x1, 0.22, 0.1, M.cream, (x1 + x2) / 2, F.h1 - 0.1, z1 + 0.05, { receive: false });
    addBox(scene, 0.1, 0.22, z2 - z1, M.cream, x1 + 0.05, F.h1 - 0.1, (z1 + z2) / 2, { receive: false });
  };
  slabPiece(F.x1, A.x1, F.z1, F.slabZMax);
  slabPiece(A.x2, F.x2, F.z1, F.slabZMax);
  slabPiece(A.x1, A.x2, F.z1, A.z1);
  slabPiece(A.x1, A.x2, A.z2, F.slabZMax);
  buildAtrium(scene, W, M, A);
  // 1F 탑뷰에서 위를 가리는 2F 슬래브는 따로 기억해 두었다가 숨긴다
  W.topBlockers = W.topBlockers || [];
  scene.traverse((o) => {
    if (o.isMesh && o.geometry && o.geometry.type === 'PlaneGeometry' && Math.abs(o.rotation.x + Math.PI / 2) < 0.01 && Math.abs(o.position.y - (F.h1 + 0.02)) < 0.03) W.topBlockers.push(o);
  });
  // 슬래브 하단 마감
  addBox(scene, F.x2 - F.x1, 0.18, 0.14, M.cream, 0, F.h1 - 0.09, F.slabZMax - 0.07, { receive: false });

  // ── 2F 난간 — 슬래브 앞 가장자리를 따라, 두 에스컬레이터 승강구만 비운다
  const railRun = (xa, xb) => {
    if (xb - xa < 0.3) return;
    const c = (xa + xb) / 2, len = xb - xa;
    addBox(scene, len, 0.06, 0.06, M.brassDim, c, F.h1 + 1.02, F.slabZMax - 0.05, { receive: false });
    const g = new THREE.Mesh(new THREE.BoxGeometry(len, 0.9, 0.03), M.glass);
    g.position.set(c, F.h1 + 0.5, F.slabZMax - 0.05);
    scene.add(g);
    for (let x = xa + 0.2; x <= xb - 0.1; x += 1.1) {
      addBox(scene, 0.04, 1.0, 0.04, M.brassDim, x, F.h1 + 0.5, F.slabZMax - 0.05, { receive: false, cast: false });
    }
    W.addCollider(xa, xb, F.slabZMax - 0.12, F.slabZMax + 0.02, { floor: 1, tag: 'railing' });
  };
  const [SL, SR] = STAIRS;
  railRun(F.x1 + 0.1, SL.x1 - 0.1);
  railRun(SL.x2 + 0.1, SR.x1 - 0.1);
  railRun(SR.x2 + 0.1, F.x2 - 0.1);

  // 2F 천장 — 중앙 아트리움 자리를 비워 둔다. 이 구멍이 있어야 1F부터 5F까지 보이드가 이어진다(제보 24).
  const ceil2Parts = [];
  const c2add = (x1, x2, z1, z2) => {
    if (x2 - x1 < 0.05 || z2 - z1 < 0.05) return;
    const p = plane(x2 - x1, z2 - z1, M.ceiling2, { rx: Math.PI / 2, receive: false });
    p.position.set((x1 + x2) / 2, F.h2, (z1 + z2) / 2);
    scene.add(p);
    ceil2Parts.push(p);
  };
  c2add(F.x1, A.x1, F.z1, F.slabZMax);
  c2add(A.x2, F.x2, F.z1, F.slabZMax);
  c2add(A.x1, A.x2, F.z1, A.z1);
  c2add(A.x1, A.x2, A.z2, F.slabZMax);
  // 2F 남쪽 천장 (보이드 위) — 이 띠가 빠져 있어서 2F에서 위를 올려다보면 하늘이 뚫려 보였다
  const c2s = plane(F.x2 - F.x1, F.z2 - F.slabZMax, M.ceiling2, { rx: Math.PI / 2, receive: false });
  c2s.position.set(0, F.h2, (F.slabZMax + F.z2) / 2);
  scene.add(c2s);
  W.ceil2F = (W.ceil2F || []).concat(ceil2Parts, [c2s]);
  for (const x of [-13, -5, 5, 13]) addBox(scene, 0.1, 0.06, F.z2 - F.slabZMax - 1.4, M.cove, x, F.h2 - 0.16, (F.slabZMax + F.z2) / 2, { cast: false, receive: false });
  // Phase A: 1F 천장 라인 조명과 겹쳐 있던 옛 중앙 '2F FASHION / FASHION HALL' 간판·아치 잔재 제거.
  //   (지금은 양옆 에스컬레이터 입구 헤더에 '2F FASHION ↑ ESCALATOR' 사인이 따로 있다)
}

/* ================= 중앙 아트리움 ================= */
function buildAtrium(scene, W, M, A) {
  const y2 = L.floor.h1;
  const cx = (A.x1 + A.x2) / 2, cz = (A.z1 + A.z2) / 2;
  // 2F 난간 (유리 + 황동 핸드레일) — 네 면
  const rail = (x1, x2, z1, z2, axis) => {
    const w = x2 - x1, d = z2 - z1;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w, 0.04), 0.92, Math.max(d, 0.04)), M.glass);
    glass.position.set((x1 + x2) / 2, y2 + 0.5, (z1 + z2) / 2);
    scene.add(glass);
    const len = axis === 'x' ? w : d;
    addBox(scene, axis === 'x' ? len : 0.07, 0.06, axis === 'x' ? 0.07 : len, M.brassDim, (x1 + x2) / 2, y2 + 0.98, (z1 + z2) / 2, { receive: false });
    addBox(scene, axis === 'x' ? len : 0.05, 0.05, axis === 'x' ? 0.05 : len, M.cove, (x1 + x2) / 2, y2 + 0.96, (z1 + z2) / 2, { cast: false, receive: false });
    W.addCollider(x1 - 0.04, x2 + 0.04, z1 - 0.04, z2 + 0.04, { floor: 1, tag: 'atrium-rail' });
  };
  // d33: 2F 난간은 아트리움 개구부 둘레에 두른다.
  rail(A.x1, A.x2, A.z1 - 0.06, A.z1, 'x');
  rail(A.x1, A.x2, A.z2, A.z2 + 0.06, 'x');
  rail(A.x1 - 0.06, A.x1, A.z1, A.z2, 'z');
  rail(A.x2, A.x2 + 0.06, A.z1, A.z2, 'z');
  // 1F 바닥 대리석 인레이 (원형 문양 + 황동 링)
  const inlay = new THREE.Mesh(new THREE.CircleGeometry(4.3, 48), new THREE.MeshPhysicalMaterial({ color: 0xfbf7ef, roughness: 0.12, clearcoat: 0.8, envMapIntensity: 1.2 }));
  inlay.rotation.x = -Math.PI / 2;
  inlay.position.set(cx, 0.022, cz);
  scene.add(inlay);
  for (const [r, t] of [[4.3, 0.06], [3.1, 0.045], [1.7, 0.04]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 64), M.brass);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(cx, 0.03, cz);
    scene.add(ring);
  }
  const star = new THREE.Mesh(new THREE.CircleGeometry(0.85, 8), new THREE.MeshPhysicalMaterial({ color: 0x2b2b30, roughness: 0.2, metalness: 0.3, clearcoat: 0.7 }));
  star.rotation.x = -Math.PI / 2; star.position.set(cx, 0.031, cz);
  scene.add(star);
  // 매달린 은빛 모빌 (시즌 오브제)
  const mob = new THREE.Group();
  mob.position.set(cx, 6.05, cz);
  scene.add(mob);
  const silver = new THREE.MeshStandardMaterial({ color: 0xdfe4ea, roughness: 0.18, metalness: 0.9, envMapIntensity: 1.4 });
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.5 - i * 0.42, 0.035, 8, 48), silver);
    ring.rotation.x = Math.PI / 2; ring.rotation.y = i * 0.5;
    ring.position.y = i * 0.34 - 0.34;
    mob.add(ring);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + i * 0.4;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.085 - i * 0.014, 12, 10), silver);
      ball.position.set(Math.cos(a) * (1.5 - i * 0.42), i * 0.34 - 0.3 - 0.1, Math.sin(a) * (1.5 - i * 0.42));
      mob.add(ball);
    }
  }
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.7, 6), M.steel);
  cable.position.y = 0.9; mob.add(cable);
  const glow = new THREE.PointLight(0xfff3dd, 12, 14, 2);
  glow.position.set(cx, 5.2, cz);
  scene.add(glow);
  W.atriumMobile = mob;
  W.atrium = { x1: A.x1, x2: A.x2, z1: A.z1, z2: A.z2, cx, cz };
}

function buildStairs(scene, W, M) {
  const H = L.floor.h1;
  const steps = 26;
  const g = new THREE.Group(); scene.add(g);
  // 계단 발판은 따로 묶어 둔다 — 에스컬레이터를 사면 이 정적 계단을 숨기고 트레드만 돌린다
  //   (예전엔 정적 계단과 움직이는 트레드가 같은 자리에서 교차하며 스텝이 덜덜 떨렸다 — 제보 21)
  const stepG = new THREE.Group(); g.add(stepG);
  W.stairSteps = stepG;
  for (const S of STAIRS) {
    const total = S.z2 - S.z1;
    const stepD = total / steps;
    for (let i = 0; i < steps; i++) {
      const z = S.z2 - stepD * (i + 0.5);
      const y = rampY(z);
      // 발판이 그림자를 만들고 받으면서 경사 계단에 검은 줄무늬(아크네)가 생겼다 — 둘 다 끈다
      const st = addBox(stepG, S.width - 0.1, 0.06, stepD + 0.01, M.cream, (S.x1 + S.x2) / 2, y - 0.03, z, { receive: false, cast: false });
      st.material = i % 2 ? M.cream : M.ivory;
      addBox(stepG, S.width - 0.1, 0.05, 0.035, M.brassDim, (S.x1 + S.x2) / 2, y - 0.005, z - stepD / 2 + 0.02, { receive: false, cast: false });
      // 디딤판 아래를 밝은 아이보리로 채우고, 앞면 단(riser)을 따로 세워 검은 틈이 보이지 않게
      addBox(stepG, S.width - 0.12, 0.26, stepD + 0.02, M.ivory, (S.x1 + S.x2) / 2, y - 0.16, z, { receive: false, cast: false });
      addBox(stepG, S.width - 0.1, 0.2, 0.05, M.cream, (S.x1 + S.x2) / 2, y - 0.13, z - stepD / 2 + 0.01, { receive: false, cast: false });
    }
    // Phase A: 좌·우 측면 패널/난간은 통과 불가 — 1F·2F 레이어에 측면 콜라이더(남쪽 승강구·북쪽 하차구는 열림)
    for (const sx of [S.x1, S.x2]) {
      W.addCollider(sx - 0.15, sx + 0.15, S.z1, S.z2, { floor: 0, tag: 'escalator-side' });
      W.addCollider(sx - 0.15, sx + 0.15, S.z1, S.z2, { floor: 1, tag: 'escalator-side' });
    }
    // 측면 핸드레일 · 수직 기둥 — 같은 그룹 g 에 넣어 실사형 GLB 적용 시 정적 계단과 함께 숨긴다
    for (const x of [S.x1 + 0.05, S.x2 - 0.05]) {
      const rail = addBox(g, 0.05, 0.05, Math.hypot(total, H), M.brassDim, x, H * 0.5 + 0.95, (S.z1 + S.z2) / 2, { receive: false });
      rail.rotation.x = Math.atan2(H, total);
      for (let i = 0; i <= 8; i++) {
        const z = S.z1 + (total / 8) * i;
        addBox(g, 0.04, 1.0, 0.04, M.brassDim, x, rampY(z) + 0.5, z, { receive: false, cast: false });
      }
    }
  }
  // 에스컬레이터 느낌의 검은 트레드 라인
  W.stairs = g;
}

/* ================= 1F ↔ B1 푸드홀 에스컬레이터 =================
   d37: 양쪽 1F↔2F 에스컬레이터 웰 바로 아래에 나란히 매립한다(옛 동북쪽 돌출 구조물 제거).
   · 서쪽 웰 = 1F→B1 하행(DOWN) : 북쪽(z1) 1F 입구 → 남쪽(z2) B1 도착
   · 동쪽 웰 = B1→1F 상행(UP)   : 남쪽(z2) B1 입구 → 북쪽(z1) 1F 도착
   위 1F↔2F 램프와 반대 경사로 엇갈려 지나가며, 내려가는 동안 머리 위로 4m 여유가 유지된다. */
function buildB1Escalator(scene, W, M) {
  const steps = 30;
  const rise = 4.0;
  const g = new THREE.Group(); scene.add(g);
  W.b1Treads = [];
  for (const S of B1_STAIRS) {
    const cx = (S.x1 + S.x2) / 2;
    const total = S.z2 - S.z1;                     // z1(북·1F) → z2(남·B1)
    const stepD = total / steps;
    const ang = Math.atan2(rise, total);           // z 가 커질수록 y 가 낮아진다 → rotation.x = +ang
    // 정적 발판
    for (let i = 0; i < steps; i++) {
      const z = S.z1 + stepD * (i + 0.5);
      const y = b1RampY(z);
      addBox(g, S.width - 0.1, 0.06, stepD + 0.01, i % 2 ? M.cream : M.ivory, cx, y - 0.03, z, { receive: false, cast: false });
      addBox(g, S.width - 0.1, 0.05, 0.035, M.brassDim, cx, y - 0.005, z + stepD / 2 - 0.02, { receive: false, cast: false });
      addBox(g, S.width - 0.12, 0.26, stepD + 0.02, M.ivory, cx, y - 0.16, z, { receive: false, cast: false });
      addBox(g, S.width - 0.1, 0.2, 0.05, M.cream, cx, y - 0.13, z + stepD / 2 - 0.01, { receive: false, cast: false });
    }
    // 측면 패널(딥그린+골드 밴드) · 핸드레일 — 위 1F↔2F 램프와 같은 규격
    for (const sx of [S.x1 + 0.06, S.x2 - 0.06]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.0, Math.hypot(total, rise)), M.deepGreen);
      panel.position.set(sx, -rise * 0.5 + 0.55, (S.z1 + S.z2) / 2);
      panel.rotation.x = ang; panel.castShadow = false; panel.receiveShadow = false; g.add(panel);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, Math.hypot(total, rise)), M.brass);
      band.position.set(sx, -rise * 0.5 + 1.12, (S.z1 + S.z2) / 2);
      band.rotation.x = ang; g.add(band);
      for (let i = 0; i <= 6; i++) {
        const z = S.z1 + (total / 6) * i;
        addBox(g, 0.045, 1.0, 0.045, M.brassDim, sx, b1RampY(z) + 0.5, z, { receive: false, cast: false });
      }
    }
    // 움직이는 트레드 — 상행(UP)은 z1(1F) 쪽으로, 하행(DOWN)은 z2(B1) 쪽으로 흐른다
    for (let i = 0; i < steps; i++) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(S.width - 0.18, 0.035, stepD + 0.02), M.ivory);
      t.castShadow = false; t.receiveShadow = false;
      t.rotation.x = ang;
      t.position.set(cx, 0.03, S.z1 + total * (i / steps));
      const nose = new THREE.Mesh(new THREE.BoxGeometry(S.width - 0.2, 0.012, 0.04), M.brassDim);
      nose.position.set(0, 0.026, stepD * 0.45); nose.castShadow = false; nose.receiveShadow = false; t.add(nose);
      g.add(t);
      W.b1Treads.push({ mesh: t, stair: S, i, n: steps, yFn: b1RampY });
    }
    // 승강구 문턱 — 1F(북 z1) 와 B1(남 z2). 2026-12-19: 두터운 밝은 스틸 판이 공중에 뜬 흰 발판처럼 보이던 문제 →
    //   바닥과 같은 높이(0.012m)의 얇은 아이보리 착지판 + 황동 노징으로 밀착시킨다.
    addBox(g, S.width - 0.1, 0.012, 0.85, M.ivory, cx, 0.006, S.z1 - 0.42, { receive: true, cast: false });
    addBox(g, S.width - 0.1, 0.024, 0.08, M.brassDim, cx, 0.012, S.z1 - 0.02, { receive: false, cast: false });
    addBox(g, S.width - 0.1, 0.012, 0.9, M.ivory, cx, -3.994, S.z2 + 0.46, { receive: true, cast: false });
    addBox(g, S.width - 0.1, 0.024, 0.08, M.brassDim, cx, -3.988, S.z2 + 0.02, { receive: false, cast: false });
    // 1F 승강구 간판(북쪽 -z 를 바라봄) — 하행: TO B1 / 상행: FROM B1
    //   간판은 g 바깥(scene)에 둔다 — 실사형 GLB 적용으로 코드 에스컬레이터 메쉬(g)를 숨겨도 간판은 남는다.
    const s1 = signPlane(2.1, 0.52, S.isUp ? 'ESCALATOR ▲ UP' : 'ESCALATOR ▼ DOWN', S.isUp ? 'FROM B1 FOOD HALL' : 'TO B1 FOOD HALL', { tone: 'light', plate: true, glow: 0.85 });
    s1.position.set(cx, 2.42, S.z1 - 0.06);
    s1.rotation.y = Math.PI;
    s1.material.side = THREE.FrontSide;
    scene.add(s1);
    addBox(g, 0.05, 2.3, 0.05, M.brassDim, S.x1 + 0.1, 1.15, S.z1 - 0.04, { receive: false });
    addBox(g, 0.05, 2.3, 0.05, M.brassDim, S.x2 - 0.1, 1.15, S.z1 - 0.04, { receive: false });
    // B1 승강구 간판(남쪽 +z 를 바라봄) — 상행: UP · 1F LOBBY / 하행: DOWN · B1 FOOD HALL
    const s2 = signPlane(2.1, 0.52, S.isUp ? '▲ UP · 1F LOBBY' : '▼ DOWN · B1 FOOD HALL', S.isUp ? 'ESCALATOR · UP' : 'ESCALATOR · DOWN', { tone: 'light', plate: true, glow: 0.85 });
    s2.position.set(cx, -0.9, S.z2 + 0.05);
    s2.material.side = THREE.FrontSide;
    scene.add(s2);
    addBox(g, 0.05, 2.5, 0.05, M.brassDim, S.x1 + 0.1, -2.75, S.z2 + 0.03, { receive: false });
    addBox(g, 0.05, 2.5, 0.05, M.brassDim, S.x2 - 0.1, -2.75, S.z2 + 0.03, { receive: false });
  }
  // ── 콜라이더 ──
  //   1F(층 0): 웰 개구부는 북쪽(z1) 입구 0.5m 만 열고 막는다 — 그 안으로 들어서면 inB1Ramp 가 레이어 7로 올린다
  //   B1(층 -1): 남쪽(z2) 출구 0.55m 만 열고 막는다
  for (const S of B1_STAIRS) {
    // 1F: 북쪽(z1) 1F→B1 입구 0.5m 만 열고 막는다. 남쪽(z2) 끝은 1F→2F 승강구 앞 0.65m 를 비워
    //   걸어 들어가 1F↔2F 램프로 올라가는 길(레이어 0 → 2)이 막히지 않게 한다.
    W.addCollider(S.x1, S.x2, S.z1 + 0.5, S.z2 - 0.65, { floor: 0, tag: 'b1-stair-hole' });
    W.addCollider(S.x1 - 0.05, S.x1 + 0.42, S.z1 - 0.05, S.z1 + 0.5, { floor: 0, tag: 'b1-stair-edge' });
    W.addCollider(S.x2 - 0.42, S.x2 + 0.05, S.z1 - 0.05, S.z1 + 0.5, { floor: 0, tag: 'b1-stair-edge' });
    // P2: 1F 남쪽(z2) 끝은 아래 B1 램프의 출구 쪽이다. 예전에는 이 자리에 폭 0.42m 의 b1-stair-edge 콜라이더를
    //   좌우에 달아 1F→2F 에스컬레이터 하단 입구(폭 2m)의 자유 통행 폭을 약 0.5m로 좁혔다.
    //   1F 쪽 측면 보호는 위 1F↔2F 램프의 escalator-side 콜라이더(±0.15m)가 이미 담당하므로 남쪽 가장자리 콜라이더를 뺀다.
    //   (B1 레이어의 남쪽 출구 가장자리 콜라이더는 아래에 그대로 유지)
    // B1: 상단~머리 높이 확보 구간(z ≤ z1+5.05 ≈ 7.4m, 여유 1.9m)은 에스컬레이터 아래로 통행 가능 — 낮은 하단 구간만 막는다
    W.addCollider(S.x1 - 0.05, S.x2 + 0.05, S.z1 + 5.05, S.z2 - 0.55, { floor: -1, tag: 'b1-stair-hole' });
    W.addCollider(S.x1 - 0.05, S.x1 + 0.42, S.z2 - 0.55, S.z2 + 0.05, { floor: -1, tag: 'b1-stair-edge' });
    W.addCollider(S.x2 - 0.42, S.x2 + 0.05, S.z2 - 0.55, S.z2 + 0.05, { floor: -1, tag: 'b1-stair-edge' });
  }
  W.b1Escalator = g;
}

/* ================= 실사형 에스컬레이터 GLB (g5 — 1F↔2F 2대 · 1F↔B1 2대) =================
   · GLB 로드가 끝나면 기존 코드 메쉬(정적 계단·핸드레일·움직이는 트레드·딥그린 패널)를 숨기고
     실사형 .glb 로 대체한다. 로딩 중·실패(?noglb=1 포함)에는 기존 코드 메쉬가 그대로 폴백으로 남는다.
   · 걷기 바닥 높이(rampY · b1RampY) · inRamp/inB1Ramp · 콜라이더 · UP/DOWN 간판은 건드리지 않는다.
   · 배치: 정규화 모델(폭 1.0 · 디딤판 상승 1.0 · 경사 z∈[-1,1])을 각 램프의 폭 · 층간 높이 · 경사 길이에
     stretch 스케일로 맞춘다. 아래 착지판은 1F/B1 바닥 위 1.5cm, 위 착지판은 2F/1F 바닥 위 2.5cm 로 얹힌다. */
function mountEscalatorsGLB(scene, W) {
  const units = [
    ...STAIRS.map((S) => ({ x1: S.x1, x2: S.x2, z1: S.z1, z2: S.z2, yBottom: 0.015, rise: S.rise + 0.03 })),
    ...B1_STAIRS.map((S) => ({ x1: S.x1, x2: S.x2, z1: S.z1, z2: S.z2, yBottom: -4.0 + 0.015, rise: S.rise })),
  ];
  const state = W.escalatorGLB = { total: units.length, mounted: 0, applied: false, holders: [] };
  const onApplied = () => {
    state.mounted++;
    if (state.applied) return;
    state.applied = true;      // 같은 템플릿이라 첫 인스턴스가 붙는 순간 4대가 함께 준비된다 — 코드 메쉬를 숨긴다
    if (W.stairs) W.stairs.visible = false;
    if (W.escalator) W.escalator.visible = false;
    if (W.b1Escalator) W.b1Escalator.visible = false;
    if (W.escGlide) for (const s of W.escGlide.list) s.visible = true;   // 흐름 빛줄기는 GLB 가 붙은 뒤에만 보인다
  };
  for (const u of units) {
    state.holders.push(mountEscalatorGLB(scene, 'escalator-realistic', { ...u, castShadow: false, receiveShadow: true, onApplied }));
  }
  // 트레드 진행 느낌 유지 — 실사 GLB 는 정지 메쉬라, 옮기던 트레드의 '움직임'을 손잡이 꼭대기를 흐르는 은은한 빛줄기(합성광)로 살린다.
  //   UP 은 꼭대기(북·-z), DOWN 은 아래(남·+z) 방향으로 흐른다. 텍스처 offset 만 굴려 비용이 거의 없다.
  {
    const cv = document.createElement('canvas'); cv.width = 8; cv.height = 128;
    const c2 = cv.getContext('2d');
    const gr = c2.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0.0, 'rgba(255,240,210,0)'); gr.addColorStop(0.40, 'rgba(255,240,210,0)');
    gr.addColorStop(0.58, 'rgba(255,247,228,0.95)'); gr.addColorStop(0.74, 'rgba(255,240,210,0)'); gr.addColorStop(1.0, 'rgba(255,240,210,0)');
    c2.fillStyle = gr; c2.fillRect(0, 0, 8, 128);
    const mkTex = () => {
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const texUp = mkTex(), texDn = mkTex();
    const mkMat = (tex) => new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const matUp = mkMat(texUp), matDn = mkMat(texDn);
    const glide = W.escGlide = { t: 0, texUp, texDn, list: [], speed: 0.62 };
    // 손잡이 직선 구간 — 정규화 모델 실측: 손잡이 꼭대기 y = 램프선 + 0.395, x = ±0.395(폭 1.0 기준), 직선 z_n ∈ [-0.95, 0.72]
    for (const u of [...STAIRS, ...B1_STAIRS]) {
      const isB1 = B1_STAIRS.includes(u);
      const yB = isB1 ? -4.0 + 0.015 : 0.015, rise = isB1 ? u.rise : u.rise + 0.03;
      const run = u.z2 - u.z1, cx = (u.x1 + u.x2) / 2, w = u.x2 - u.x1;
      const zc = u.z1 + run * 0.4425, len = Math.hypot(run * 0.835, rise * 0.835), ang = Math.atan2(rise, run);
      const tex = u.isUp ? texUp : texDn, mat = u.isUp ? matUp : matDn;
      tex.repeat.set(1, Math.max(1, Math.round(len / 2.2)));
      for (const sx of [-0.395, 0.395]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.012, len), mat);
        strip.position.set(cx + sx * w, yB + rise * (1 - 0.4425) + rise * 0.395 + 0.012, zc);
        strip.rotation.x = ang;
        strip.renderOrder = 3;
        strip.castShadow = false; strip.receiveShadow = false;
        strip.visible = false;            // 폴백(코드 메쉬) 위에 뜨지 않게 GLB 적용 전까진 숨김
        scene.add(strip);
        glide.list.push(strip);
      }
    }
  }
}

/* ================= 파티션 ================= */
function buildPartitions(scene, W, M) {
  const mk = (cfg) => {
    const { id, axis, at, from, to, floor = 0, hoarding = true, label = 'COMING SOON', sub = '확장 공사 중' } = cfg;
    const p = { id, groups: [], colliders: [], open: false, moving: false, t: 0 };
    const len = Math.abs(to - from);
    const cx = axis === 'x' ? (from + to) / 2 : at;
    const cz = axis === 'x' ? at : (from + to) / 2;
    const g = new THREE.Group();
    const baseY = floor === 1 ? L.floor.h1 : 0;
    g.position.y = baseY;
    g.userData.baseY = baseY;
    scene.add(g);
    const h = 2.7;
    // 유리 + 황동 프레임
    const glass = new THREE.Mesh(new THREE.BoxGeometry(axis === 'x' ? len : 0.06, h - 0.3, axis === 'x' ? 0.06 : len), M.glass);
    glass.position.set(cx, h / 2, cz);
    g.add(glass);
    // 하부 대리석 플린스 + 얇은 황동 프레임 (무겁지 않게)
    addBox(g, axis === 'x' ? len : 0.14, 0.24, axis === 'x' ? 0.14 : len, M.stoneTop, cx, 0.12, cz, { receive: false });
    addBox(g, axis === 'x' ? len : 0.05, 0.035, axis === 'x' ? 0.05 : len, M.brassDim, cx, 0.255, cz, { receive: false });
    addBox(g, axis === 'x' ? len : 0.05, 0.035, axis === 'x' ? 0.05 : len, M.brassDim, cx, h - 0.12, cz, { receive: false });
    const nMull = Math.max(1, Math.round(len / 2.1));
    for (let s = 0; s <= nMull; s++) {
      const t = s / nMull;
      const px = axis === 'x' ? from + (to - from) * t : at;
      const pz = axis === 'x' ? at : from + (to - from) * t;
      addBox(g, 0.035, h - 0.3, 0.035, M.brassDim, px, h / 2, pz, { receive: false });
    }
    if (hoarding) {
      const hbW = Math.min(len * 0.7, 4.2);
      const hbMat = new THREE.MeshStandardMaterial({ map: TEX.hoardingTex(label, sub), roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide, envMapIntensity: 0.5 });
      const hb = plane(hbW, 2.05, hbMat, { receive: false });
      hb.position.set(cx, 1.42, cz);
      hb.rotation.y = axis === 'x' ? 0 : Math.PI / 2;
      g.add(hb);
      // 패널 황동 테두리 (테두리만 — 판 전체를 덮지 않는다)
      addBox(g, axis === 'x' ? hbW + 0.08 : 0.05, 0.055, axis === 'x' ? 0.05 : hbW + 0.08, M.brassDim, cx, 2.46, cz, { receive: false });
      addBox(g, axis === 'x' ? hbW + 0.08 : 0.05, 0.055, axis === 'x' ? 0.05 : hbW + 0.08, M.brassDim, cx, 0.38, cz, { receive: false });
      for (const sgn of [-1, 1]) {
        const px = axis === 'x' ? cx + sgn * (hbW / 2 + 0.02) : cx;
        const pz = axis === 'x' ? cz : cz + sgn * (hbW / 2 + 0.02);
        addBox(g, axis === 'x' ? 0.05 : 0.05, 2.1, axis === 'x' ? 0.05 : 0.05, M.brassDim, px, 1.42, pz, { receive: false });
      }
    }
    const col = W.addCollider(
      axis === 'x' ? from : at - 0.12, axis === 'x' ? to : at + 0.12,
      axis === 'x' ? at - 0.12 : from, axis === 'x' ? at + 0.12 : to,
      { floor, tag: 'partition-' + id },
    );
    p.colliders.push(col);
    p.groups.push(g);
    W.partitions.push(p);
    return p;
  };

  // 1F 는 벽 부티크가 공간을 나누므로 가벽(패션관·스타터 코너)을 두지 않는다.
  //   남은 가벽은 2F 계단 입구 하나 — 2F 계약 전에는 램프를 막는다.
  for (const [i, S] of STAIRS.entries()) {
    mk({ id: 'stairs' + (i ? 'R' : 'L'), axis: 'x', at: S.z2 - 0.5, from: S.x1, to: S.x2, label: '2F', sub: 'FASHION HALL · COMING SOON' });
    const stairP = W.partitions.find((p) => p.id === 'stairs' + (i ? 'R' : 'L'));
    // d37: 이 가벽(z≈13.0)은 1F 층만 막는다 — 예전처럼 전 층(null)을 막으면 웰 아래로 지나가는
    //   1F↔B1 에스컬레이터(레이어 7·B1) 통행까지 막혀 버린다
    for (const c of stairP.colliders) c.floor = 0;
  }
}

/* ================= MGD-006 1F A안 — 1~4단계 가림막 · 단계 가구 =================
   좌표·치수의 유일한 출처는 layout.js F1_STAGE_BARRIERS·F1_STAGE_FURNITURE (뮤즈 v2 권위값).
   · 가림막 16개(1단계 12 · 3단계 4, 두께 0.08m) — until 단계 이상에서 철거(충돌 비활성 + 패널 제거)
     비차단 2번: 2단계 해금 시 대기 회랑 측벽·z=13.5 전면(1단계 구간)까지 전부 철거(until: 2).
   · 단계 가구 16종 — 해금 전 숨김·무충돌, 해금 시 표시 + 본체(body) AABB 만 콜라이더(접근 공간은 비충돌)
   · 신규 GLB·신규 모델 0 — 기존 재질·프리미티브만 사용. bo_lum·bo_atelier 등 보존 자산은 건드리지 않는다. */
function buildF1Stage(scene, W, M) {
  const fg = (W.floorGroups && W.floorGroups['1F']) || scene;
  const S = { current: 1, barriers: [], furniture: [] };
  W.f1Stage = S;

  // ── 가림막 (프로스트 패널 + 황동 레일·몰딩)
  const panelMat = new THREE.MeshStandardMaterial({ color: 0xefe7d8, roughness: 0.5, metalness: 0.08, envMapIntensity: 0.7 });
  const hoardMats = {
    2: new THREE.MeshStandardMaterial({ map: TEX.hoardingTex('1F EXTENSION', 'NEXT STAGE · COMING SOON'), roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide, envMapIntensity: 0.5 }),
    4: new THREE.MeshStandardMaterial({ map: TEX.hoardingTex('1F LUXURY', '4TH STAGE · COMING SOON'), roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide, envMapIntensity: 0.5 }),
  };
  for (const b of F1_STAGE_BARRIERS) {
    const [x1, x2, z1, z2] = b.rect;
    const w = x2 - x1, d = z2 - z1;
    const len = Math.max(w, d), alongX = w >= d;
    const g = new THREE.Group();
    g.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2);
    fg.add(g);
    // 하부 플린스 · 프로스트 패널 · 상단 황동 레일
    addBox(g, w, 0.12, d, M.stoneTop, 0, 0.06, 0, { receive: false });
    addBox(g, w, 2.28, d, panelMat, 0, 0.12 + 1.14, 0, { cast: false, receive: false });
    addBox(g, alongX ? w : Math.max(w, 0.10), 0.045, alongX ? Math.max(d, 0.10) : d, M.brassDim, 0, 2.42, 0, { receive: false });
    // 기둥 몰딩
    const nMull = Math.max(1, Math.round(len / 1.9));
    for (let i = 0; i <= nMull; i++) {
      const t = i / nMull;
      const px = alongX ? -w / 2 + w * t : 0, pz = alongX ? 0 : -d / 2 + d * t;
      addBox(g, alongX ? 0.045 : Math.max(w, 0.10), 2.28, alongX ? Math.max(d, 0.10) : 0.045, M.brassDim, px, 0.12 + 1.14, pz, { receive: false });
    }
    // 긴 패널에만 양면 안내 시트 (짧은 구간은 패널만)
    if (len >= 1.3) {
      const hbW = Math.min(len - 0.12, 3.4), hbH = Math.min(1.7, hbW * 0.5);
      const hbMat = hoardMats[b.until] || hoardMats[2];
      for (const side of [1, -1]) {
        const hb = plane(hbW, hbH, hbMat, { receive: false });
        if (alongX) { hb.position.set(0, 1.28, side * (d / 2 + 0.006)); if (side < 0) hb.rotation.y = Math.PI; }
        else { hb.position.set(side * (w / 2 + 0.006), 1.28, 0); hb.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2; }
        g.add(hb);
      }
    }
    const col = W.addCollider(x1, x2, z1, z2, { floor: 0, tag: 'f1stage-barrier-' + b.id, active: true, kind: 'f1stage-barrier' });
    S.barriers.push({ id: b.id, section: b.section, until: b.until, rect: [x1, x2, z1, z2], group: g, colliders: [col] });
  }

  // ── 단계 가구 16종 (본체 중심 로컬 좌표로 프리미티브 조립)
  const addCyl = (g, r, h, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), mat);
    m.position.set(x, y, z); m.castShadow = false; m.receiveShadow = false; g.add(m); return m;
  };
  const frontSign = (g, dir, w, d, y, text) => {
    const horiz = dir === '+z' || dir === '-z';
    const sw = Math.min((horiz ? w : d) * 0.72, 1.5);
    if (sw < 0.3) return;
    const s = signPlane(sw, 0.17, text, null, { tone: 'light', glow: 0.35, px: 256 });
    const e = 0.014;
    if (dir === '+z') s.position.set(0, y, d / 2 + e);
    else if (dir === '-z') { s.position.set(0, y, -d / 2 - e); s.rotation.y = Math.PI; }
    else if (dir === '+x') { s.position.set(w / 2 + e, y, 0); s.rotation.y = Math.PI / 2; }
    else { s.position.set(-w / 2 - e, y, 0); s.rotation.y = -Math.PI / 2; }
    g.add(s);
  };
  for (const f of F1_STAGE_FURNITURE) {
    const [x1, x2, z1, z2] = f.body;
    const w = x2 - x1, d = z2 - z1, cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.visible = false;
    fg.add(g);
    // 접근 방향 (본체 중심 → 첫 접근 공간)
    const a = f.access[0];
    const dx = (a[0] + a[1]) / 2 - cx, dz = (a[2] + a[3]) / 2 - cz;
    const adir = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? '+x' : '-x') : (dz > 0 ? '+z' : '-z');
    const title = f.kind === 'desk' ? 'CONSULTING' : f.kind === 'checkout' ? 'CHECKOUT F' : /bag/.test(f.id) ? 'LEATHER' : 'PERFUME';
    if (f.kind === 'display') {
      addBox(g, w, 0.82, d, M.walnut, 0, 0.41, 0);
      addBox(g, w + 0.04, 0.05, d + 0.04, M.brassDim, 0, 0.845, 0, { receive: false });
      addBox(g, w - 0.14, 0.02, d - 0.14, M.marblePlain, 0, 0.88, 0, { receive: false });
      for (let i = 0; i < 3; i++) {
        const px = (i - 1) * (w / 3.3);
        addBox(g, 0.24, 0.26, Math.min(0.2, d - 0.14), [M.deepGreen, M.cloth, M.gold][i % 3], px, 1.02, 0, { receive: false, cast: false });
      }
      frontSign(g, adir, w, d, 0.7, title);
    } else if (f.kind === 'counter' || f.kind === 'checkout') {
      addBox(g, w, 0.9, d, M.walnut, 0, 0.45, 0);
      addBox(g, w + 0.06, 0.05, d + 0.06, M.marblePlain, 0, 0.925, 0, { receive: false });
      addBox(g, w + 0.02, 0.05, d + 0.02, M.brassDim, 0, 0.05, 0, { receive: false });
      if (f.kind === 'checkout') {
        // POS 모니터 (직원 쪽 = 접근 반대편)
        const sx = adir === '-x' ? 0.12 : adir === '+x' ? -0.12 : 0;
        const sz = adir === '-z' ? 0.12 : adir === '+z' ? -0.12 : 0;
        addBox(g, sx ? 0.05 : 0.42, 0.3, sx ? 0.42 : 0.05, M.black, sx, 1.12, sz, { receive: false });
      }
      frontSign(g, adir, w, d, 0.55, title);
    } else if (f.kind === 'tester') {
      addBox(g, w, 0.86, d, M.marblePlain, 0, 0.43, 0);
      addBox(g, w + 0.03, 0.04, d + 0.03, M.brass, 0, 0.88, 0, { receive: false });
      const along = w >= d;
      for (let i = -1; i <= 1; i++) {
        const px = along ? i * (w / 3.4) : 0, pz = along ? 0 : i * (d / 3.4);
        addCyl(g, 0.05, 0.16, M.glassCase, px, 0.98, pz);
      }
      // 중앙 유리 라이저 (거울·안내)
      addBox(g, along ? w * 0.5 : 0.06, 0.34, along ? 0.06 : d * 0.5, M.glassCase, 0, 1.07, 0, { cast: false, receive: false });
      frontSign(g, adir, w, d, 0.62, 'TESTER');
    } else if (f.kind === 'showcase') {
      addBox(g, w, 0.42, d, M.walnut, 0, 0.21, 0);
      addBox(g, w + 0.03, 0.04, d + 0.03, M.brassDim, 0, 0.44, 0, { receive: false });
      addBox(g, w - 0.04, 0.95, d - 0.04, M.glassCase, 0, 0.44 + 0.475, 0, { cast: false, receive: false });
      addBox(g, w, 0.04, d, M.brass, 0, 1.41, 0, { receive: false });
      const along = w >= d;
      for (let i = -1; i <= 1; i += 2) {
        const px = along ? i * (w / 4) : 0, pz = along ? 0 : i * (d / 4);
        addBox(g, 0.16, 0.16, 0.14, i < 0 ? M.gold : M.deepGreen, px, 0.72, pz, { receive: false, cast: false });
      }
    } else if (f.kind === 'desk') {
      addBox(g, w, 0.74, d, M.walnut, 0, 0.37, 0);
      addBox(g, w + 0.05, 0.05, d + 0.05, M.marblePlain, 0, 0.765, 0, { receive: false });
      addBox(g, w * 0.35, 0.04, Math.min(0.24, d * 0.5), M.paper, 0, 0.81, 0, { receive: false, cast: false });
      frontSign(g, adir, w, d, 0.52, title);
    }
    const col = W.addCollider(x1, x2, z1, z2, { floor: 0, tag: 'f1stage-furn-' + f.id, active: false, kind: 'f1stage-furn' });
    S.furniture.push({ id: f.id, stage: f.stage, name: f.name, kind: f.kind, body: [x1, x2, z1, z2], group: g, colliders: [col] });
  }

  /* 단계 적용 — stage 1..4 (실제 개방 단계). opts.animate 면 방금 개방된 가림막을 위로 들어올려 철거하고
     새 가구를 팝업시킨다. 가림막·가구 콜라이더 활성 상태는 항상 여기서만 바뀐다. */
  W.applyF1Stage = (stage, opts = {}) => {
    const st = Math.max(1, Math.min(4, Math.round(Number(stage)) || 1));
    const animate = !!opts.animate;
    const prev = S.current || 1;
    for (const b of S.barriers) {
      const on = st < b.until;
      for (const c of b.colliders) c.active = on;
      if (on) {
        b.group.visible = true;
        b.group.position.y = 0;
      } else if (b.group.visible) {
        if (animate && prev < b.until && !b.group.userData.animating) {
          b.group.userData.animating = true;
          W.addAnim(0.85, (k) => { b.group.position.y = k * k * 3.2; }, () => { b.group.visible = false; b.group.position.y = 0; b.group.userData.animating = false; });
        } else if (!b.group.userData.animating) { b.group.visible = false; b.group.position.y = 0; }
      }
    }
    for (const f of S.furniture) {
      const on = st >= f.stage;
      for (const c of f.colliders) c.active = on;
      if (on) {
        if (!f.group.visible) {
          f.group.visible = true;
          if (animate) {
            f.group.scale.set(1, 0.02, 1);
            W.addAnim(0.5, (k) => { f.group.scale.y = 0.02 + k * 0.98; }, () => { f.group.scale.y = 1; });
          } else f.group.scale.set(1, 1, 1);
        }
      } else { f.group.visible = false; f.group.scale.set(1, 1, 1); }
    }
    S.current = st;
    W.navDirty = true;
    return st;
  };
  W.f1StageInfo = () => ({
    current: S.current,
    barriers: S.barriers.map((b) => ({ id: b.id, section: b.section, until: b.until, rect: b.rect.slice(), active: b.colliders.every((c) => c.active !== false), visible: b.group.visible })),
    furniture: S.furniture.map((f) => ({ id: f.id, stage: f.stage, name: f.name, kind: f.kind, body: f.body.slice(), visible: f.group.visible, active: f.colliders.every((c) => c.active !== false) })),
  });
  return S;
}

/* ================= 부스 전용 카운터 ================= */
function buildBoothCounters(scene, W, M) {
  for (const b of W.booths) {
    const m = b.mod;
    const yaw = FACE_YAW[b.face];
    const y0 = b.floorY;
    const g = new THREE.Group();
    g.position.set(m.counter.x, y0, m.counter.z);
    g.rotation.y = yaw;
    g.visible = false;
    scene.add(g);
    const CW = L.module.counter.w, CD = L.module.counter.d;
    // 카운터 본체
    addBox(g, CW, 0.86, CD, M.walnut, 0, 0.43, 0);
    addBox(g, CW + 0.05, 0.09, CD + 0.05, M.charcoal, 0, 0.06, 0);
    addBox(g, CW + 0.1, 0.05, CD + 0.1, M.brass, 0, 0.89, 0, { receive: false });
    addBox(g, CW - 0.06, 0.44, 0.03, M.walnutLight, 0, 0.5, CD / 2 + 0.015);
    // 브랜드 플레이트 (손님 쪽) — 월넛 카운터 위 진한 판이므로 밝은 레터링 한 줄만
    const brand = BY_ID[b.levels[0].pid];
    const plate = signPlane(CW * 0.86, 0.19, brand.brandName, null, { tone: 'light', px: 512, glow: 0.45 });
    plate.position.set(0, 0.62, CD / 2 + 0.035);
    g.add(plate);
    // POS 모니터 (캐셔 쪽) — Phase C: 마커에 선 계산원 시선(아래 37°~42°)이 벨트에 닿는 길을 가리지 않도록
    //   ① 모니터를 위로 올리고(화면 중심 1.63m · 하단 1.50m) ② 오른쪽 끝(+0.25)으로 비켜 달았다.
    //   예전엔 화면 하단이 1.22m·중앙 정렬이라 벨트 상품 대부분이 모니터 뒤에 가려졌다.
    //   카운터 오른쪽 끝으로 비켜 썬 덕에 손님 쪽에서 캐셔 NPC 얼굴도 가리지 않는다.
    // 상단 간판 판자(2.13m) 아래에 짧은 행잉 암으로 매다는 방식 — 카운터 위 세로 기둥이 없어야
    //   벨트 왼쪽 칸(+0.30) 시선을 가리지 않는다.
    addBox(g, 0.04, 0.38, 0.04, M.darkMetal, 0.25, 1.94, -0.17);
    addBox(g, 0.16, 0.04, 0.04, M.darkMetal, 0.19, 2.10, -0.17, { receive: false });
    // POS 모니터 하우징 — 얇게(0.03) 두고 화면판을 계산원 쪽(−z)과 손님 쪽(+z) 양면에 따로 붙인다.
    //   검은 박스 현상 근본 원인: 예전엔 화면판이 계산원 쪽(−z) 한 면뿐이라 손님 쪽·옆 각도에서
    //   앞면 컬링(FrontSide)으로 화면이 사라지고 검은 하우징 박스만 보였다. 양면 모두 같은 캔버스 텍스처를 공유한다.
    addBox(g, 0.44, 0.30, 0.03, M.black, 0.25, 1.63, -0.14);
    const pcanvas = TEX.posCanvas();
    TEX.drawPOS(pcanvas.ctx, 512, 320, { lines: [], total: 0, customer: false });
    const ptex = new THREE.CanvasTexture(pcanvas.canvas);
    ptex.colorSpace = THREE.SRGBColorSpace;
    ptex.anisotropy = 8;
    // 항상 밝은 크림 바탕: 무광원 MeshBasicMaterial + toneMapped:false (ACES 노출·저사양·조명과 무관하게 원본 색 그대로)
    const pmat = new THREE.MeshBasicMaterial({ map: ptex, toneMapped: false });
    const screen = plane(0.40, 0.25, pmat, { receive: false });
    screen.position.set(0.25, 1.63, -0.162);      // 하우징 앞면(−0.155)보다 7mm 앞
    screen.rotation.y = Math.PI;
    g.add(screen);
    const screenBack = plane(0.40, 0.25, pmat, { receive: false });
    screenBack.position.set(0.25, 1.63, -0.118);  // 하우징 뒷면(−0.125)보다 7mm 앞 — 손님 쪽 정면
    g.add(screenBack);
    // 카드 단말기·현금 트레이 (양면 — 계산원 쪽·손님 쪽 어느 쪽에서 조준해도 결제 판정)
    //   Phase C: 벨트 왼쪽 칸(-0.30)을 가리지 않게 카운터 왼쪽 끝(-0.41)으로 붙였다.
    addBox(g, 0.17, 0.05, 0.12, M.darkMetal, -0.41, 0.94, 0.04);
    addBox(g, 0.15, 0.11, 0.09, M.black, -0.41, 1.02, 0.02);
    const cs2 = plane(0.11, 0.055, new THREE.MeshBasicMaterial({ color: 0x9fffc4, side: THREE.DoubleSide, toneMapped: false }), { receive: false });
    cs2.position.set(-0.41, 1.03, 0.07);
    g.add(cs2);
    // 현금 트레이
    const cash = plane(0.16, 0.09, new THREE.MeshBasicMaterial({ color: 0xe8c98a, toneMapped: false }), { receive: false });
    cash.position.set(-0.40, 0.925, -0.08);
    cash.rotation.x = -Math.PI / 2;
    g.add(cash);
    // 클릭 판정 확대용 보이지 않는 히트 박스 — 작은 카드 단말·현금 트레이·POS 모니터를 마우스로 직접 눌러도 잡히게.
    //   (카드·현금 히트 박스는 서로 겹치지 않게 분리 — 현금 트레이 레이에 카드 판정이 먼저 걸리지 않도록)
    const mkHit = (w, h, d, x, y, z, kind) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false }));
      m.position.set(x, y, z);
      m.userData = { kind, reg: r };
      g.add(m);
      W.interactables.push(m);
      return m;
    };
    // 영수증 · 봉투 (벨트 오른쪽 칸을 가리지 않게 카운터 오른쪽 끝으로)
    addBox(g, 0.14, 0.12, 0.14, M.ivory, 0.40, 0.98, -0.10, { receive: false });
    addBox(g, 0.16, 0.24, 0.03, M.paper, 0.41, 1.06, 0.03, { receive: false });
    // 매다는 사인 — 예전엔 글자만 허공에 떠 있어 간판으로 보이지 않았다(제보 31).
    //   카운터 위 판자에 레터링을 앉히고 황동 지지대로 받친다.
    //   Y(지윤 님 제보): 판자가 낮아(1.56~1.92m) 뒤에 선 캐셔 NPC 의 얼굴을 통째로 가렸다 →
    //   지지대를 길게 올려 판자를 2.15m 위로 올렸다(캐셔 얼굴·상반신이 정면에서 또렷이 보임).
    for (const sx of [-1, 1]) addBox(g, 0.03, 1.34, 0.03, M.brassDim, sx * (CW / 2 - 0.022), 1.58, -0.20, { receive: false });
    addBox(g, CW * 1.02, 0.34, 0.05, M.walnut, 0, 2.32, -0.20, { receive: false });
    addBox(g, CW * 1.05, 0.035, 0.07, M.brass, 0, 2.51, -0.20, { receive: false });
    addBox(g, CW * 1.05, 0.035, 0.07, M.brass, 0, 2.13, -0.20, { receive: false });
    const sgn = signPlane(CW * 0.88, 0.19, brand.brandName, null, { tone: 'light', px: 512, glow: 0.4 });
    sgn.position.set(0, 2.32, -0.172);
    g.add(sgn);
    // 벨트(카운터 위 스캔 자리) — 상품을 키워 간격을 0.30m 로 넓혔다
    const belt = [];
    for (const dx of [-0.30, 0, 0.30]) {
      const p = localToWorld(b, m.counterLocal.x + dx, m.counterLocal.z);
      belt.push({ x: p.x, z: p.z });
    }
    const def = {
      id: 'c_' + b.id, kind: 'staff', label: `${brand.brandName} 카운터`,
      boothId: b.id, brand: b.brand, zone: b.zone,
      cx: m.counter.x, cz: m.counter.z, w: m.cw, d: m.cd, yaw,
      player: m.player, customer: m.customer, faceYaw: yaw + Math.PI,
      queueMax: L.module.queueMax, floor: m.floor,
      beltY: y0 + 0.93, beltZ: m.counter.z,
    };
    const r = { def, group: g, active: false, colliders: [], belt, beltY: def.beltY, booth: b, queueSlots: m.queue };
    screen.userData = { kind: 'pos', reg: r };
    screenBack.userData = { kind: 'pos', reg: r };
    W.interactables.push(screen);
    W.interactables.push(screenBack);
    r.pos = { tex: ptex, canvas: pcanvas.canvas, ctx: pcanvas.ctx, screen, screenBack, mat: pmat };
    cs2.userData = { kind: 'card', reg: r };
    W.interactables.push(cs2);
    r.cardScreen = cs2;
    cash.userData = { kind: 'cash', reg: r };
    W.interactables.push(cash);
    r.hitOf = {
      pos: mkHit(0.46, 0.33, 0.08, 0.25, 1.63, -0.14, 'pos'),
      card: mkHit(0.20, 0.17, 0.14, -0.41, 1.01, 0.03, 'card'),
      cash: mkHit(0.20, 0.04, 0.11, -0.40, 0.935, -0.09, 'cash'),
    };
    // 바닥 마커 '여기에 서서 계산' — 플레이어가 서야 하는 자리(m.player)에 원형 글로우 + 머리 위 안내 표지
    const mdx = m.player.x - m.counter.x, mdz = m.player.z - m.counter.z;
    const cyaw = Math.cos(yaw), syaw = Math.sin(yaw);
    const mlx = mdx * cyaw - mdz * syaw, mlz = mdx * syaw + mdz * cyaw;
    const mg = new THREE.Group();
    mg.position.set(mlx, 0.015, mlz);
    mg.visible = false;                             // 레지스터가 활성일 때만 (activateBooths/activateRegister)
    const discMat = new THREE.MeshBasicMaterial({ map: TEX.checkoutMarkerTex(), transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
    const disc = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), discMat);
    disc.rotation.x = -Math.PI / 2;
    disc.renderOrder = 3;
    mg.add(disc);
    const labelMat = new THREE.SpriteMaterial({ map: TEX.checkoutLabelTex(), transparent: true, depthWrite: false });
    const label = new THREE.Sprite(labelMat);
    label.scale.set(0.88, 0.22, 1);
    label.position.set(0, 1.62, 0);
    label.renderOrder = 4;
    mg.add(label);
    g.add(mg);
    r.marker = { root: mg, disc, label, discMat, labelMat, baseY: 0.015 };
    const col = W.addCollider(m.counter.x - m.cw / 2 - 0.02, m.counter.x + m.cw / 2 + 0.02, m.counter.z - m.cd / 2 - 0.02, m.counter.z + m.cd / 2 + 0.02, {
      floor: m.floor, tag: 'register-' + def.id, active: false, kind: 'register',
    });
    r.colliders.push(col);
    W.registers.push(r);
  }
}


/* ================= B1 식품관 — 부스 ID별 전용 집기 (g9) =================
   cfg.kind === 'food' 인 B1 부스를 부스 ID별로 차별화한다.
   · 기존 3단 진열 레벨(lv.y) · 슬롯 좌표(z=0.31) · 수용량은 그대로 보존한다.
   · 선반 판 윗면을 상품 바닥(lv.y + 0.026)에 정확히 맞춰 상품이 뜨거나 파묻히지 않게 한다.
   · 블랙 스틸 #262626 · 우드 #A47C52 · 웜화이트 #F3E5CF 팔레트 통일, 하단 웜 LED 라인. */
let _fbMat = null;
function foodBoothMats(M) {
  if (_fbMat) return _fbMat;
  _fbMat = {
    oak: new THREE.MeshStandardMaterial({ map: TEX.woodTex('#a47c52', [1.3, 1.3], 53), roughness: 0.55, metalness: 0.02 }),
    oakLight: new THREE.MeshStandardMaterial({ map: TEX.woodTex('#b68d5f', [1.4, 1.4], 61), roughness: 0.58, metalness: 0.02 }),
    darkWood: new THREE.MeshStandardMaterial({ map: TEX.woodTex('#3f2b1d', [1.2, 1.2], 31), roughness: 0.52, metalness: 0.03 }),
    black: new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.42, metalness: 0.7, envMapIntensity: 0.9 }),
    white: new THREE.MeshPhysicalMaterial({ color: 0xf3e5cf, roughness: 0.25, metalness: 0.02, clearcoat: 0.5, clearcoatRoughness: 0.2, envMapIntensity: 0.85 }),
    marble: new THREE.MeshPhysicalMaterial({ map: M.marblePlain.map, color: 0xeee8dc, roughness: 0.28, metalness: 0.02, clearcoat: 0.55, clearcoatRoughness: 0.16, envMapIntensity: 0.9 }),
    steel: M.steel,
    led: new THREE.MeshStandardMaterial({ color: 0xffe1b0, emissive: 0xffcc88, emissiveIntensity: 1.85, roughness: 0.5 }),
    ledCool: new THREE.MeshStandardMaterial({ color: 0xe8f3ff, emissive: 0xcfe4ff, emissiveIntensity: 1.6, roughness: 0.5 }),
    glass: M.glassCase,
    tile: new THREE.MeshStandardMaterial({ color: 0xf1eadc, roughness: 0.55, metalness: 0.02 }),
    panelWarm: new THREE.MeshStandardMaterial({ color: 0xf1e6d0, emissive: 0xffe2b8, emissiveIntensity: 0.32, roughness: 0.8 }),
    panelDark: new THREE.MeshStandardMaterial({ color: 0x2b2620, emissive: 0x4a3826, emissiveIntensity: 0.4, roughness: 0.8 }),
    panelCool: new THREE.MeshStandardMaterial({ color: 0xeef4f6, emissive: 0xd8ecff, emissiveIntensity: 0.5, roughness: 0.8 }),
    panelWine: new THREE.MeshStandardMaterial({ color: 0x2f2a24, emissive: 0x6a4a26, emissiveIntensity: 0.45, roughness: 0.78 }),
    kDark: new THREE.MeshStandardMaterial({ color: 0x2d241c, roughness: 0.8, emissive: 0xffb86a, emissiveIntensity: 0.25 }),
  };
  return _fbMat;
}

function buildFoodBooth(group, cfg, M, w, d, h) {
  const F = foodBoothMats(M);
  const flat = { cast: false, receive: false };
  const STYLE = { bo_cafe: 'cafe', bo_trat: 'trattoria', bo_green: 'produce', bo_gift: 'wine', bo_bakery: 'bakery', bo_deli: 'deli', bo_grocer: 'dairy', bo_sushi: 'sushi' }[cfg.id] || 'generic';
  const backPanel = cfg._backPanel;
  // 스타일별 백패널 톤
  if (backPanel) {
    if (STYLE === 'wine') { backPanel.color.setHex(0x2f2a24); backPanel.emissive.setHex(0x6a4a26); backPanel.emissiveIntensity = 0.32; }
    else if (STYLE === 'dairy') { backPanel.color.setHex(0xeef2f4); backPanel.emissive.setHex(0xd8ecff); backPanel.emissiveIntensity = 0.4; }
    else if (STYLE === 'trattoria' || STYLE === 'sushi') { backPanel.color.setHex(0xeae2d2); backPanel.emissive.setHex(0xffe6c2); backPanel.emissiveIntensity = 0.3; }
    else { backPanel.color.setHex(0xf0e3c8); backPanel.emissive.setHex(0xffe4b8); backPanel.emissiveIntensity = 0.36; }
  }
  const baseMatx = {
    bakery: F.oak, cafe: F.marble, trattoria: F.steel, produce: F.black, wine: F.black, deli: F.steel, dairy: F.white, sushi: F.oak, generic: F.oak,
  }[STYLE];
  const topMatx = (STYLE === 'trattoria' || STYLE === 'deli') ? F.steel : (STYLE === 'wine' || STYLE === 'produce') ? F.darkWood : F.white;
  const shelfMatx = (STYLE === 'trattoria' || STYLE === 'deli' || STYLE === 'dairy') ? F.steel : (STYLE === 'wine') ? F.oak : (STYLE === 'bakery' || STYLE === 'cafe' || STYLE === 'sushi') ? F.oak : F.oakLight;
  const ledStrip = (STYLE === 'dairy') ? F.ledCool : F.led;

  // ── 하부 캐비닛 (블랙 스틸 킥 + 음식별 하부장 + 상판 + 하단 웜 LED)
  addBox(group, w - 0.06, 0.08, d - 0.04, F.black, 0, 0.04, 0, flat);
  addBox(group, w - 0.1, 0.88, d - 0.08, baseMatx, 0, 0.52, 0);
  addBox(group, w, 0.06, d, topMatx, 0, 1.0, 0.0);
  addBox(group, w - 0.2, 0.03, 0.025, F.led, 0, 0.115, d / 2 + 0.005, flat);          // 하단 간접 LED
  addBox(group, w - 0.14, 0.028, 0.025, F.led, 0, 0.955, d / 2 + 0.008, flat);       // 상판 아래 웜 LED 라인
  // 하부장 표면 디테일 (스타일별)
  if (STYLE === 'bakery' || STYLE === 'cafe' || STYLE === 'sushi') {
    for (let i = 0; i < 9; i++) addBox(group, 0.035, 0.80, 0.02, STYLE === 'cafe' ? F.oakLight : F.oakLight, -w / 2 + 0.36 + i * ((w - 0.72) / 8), 0.52, d / 2 - 0.035, flat);
    addBox(group, w - 0.16, 0.045, 0.03, F.black, 0, 0.93, d / 2 - 0.025, flat);
  } else if (STYLE === 'wine' || STYLE === 'produce') {
    for (let i = 0; i < 6; i++) addBox(group, 0.9 - 0.05 * (i % 2), 0.02, 0.02, F.oak, 0, 0.31 + i * 0.10, d / 2 - 0.035, flat);
    for (const sx of [-1, 1]) addBox(group, 0.045, 0.86, 0.035, F.black, sx * (w / 2 - 0.12), 0.52, d / 2 - 0.03, flat);
  } else if (STYLE === 'trattoria' || STYLE === 'deli' || STYLE === 'dairy') {
    for (let i = 0; i < 4; i++) {
      const dx = -w / 2 + 0.5 + i * ((w - 0.7) / 3);
      addBox(group, (w - 0.7) / 3 - 0.1, 0.6, 0.025, STYLE === 'dairy' ? F.white : F.tile, dx, 0.54, d / 2 - 0.035, flat);
      addBox(group, (w - 0.7) / 3 - 0.3, 0.025, 0.04, F.steel, dx, 0.76, d / 2 - 0.015, flat);
    }
  }

  // ── 진열 단 받침판 — 윗면을 상품 바닥(lv.y + 0.026)에 정확히 맞춘다
  for (const lv of cfg.levels) {
    const topY = lv.y + 0.026;
    addBox(group, w - 0.22, 0.05, d * 0.84, shelfMatx, 0, topY - 0.025, 0.08);
    addBox(group, w - 0.22, 0.045, 0.03, STYLE === 'dairy' ? F.white : (STYLE === 'wine' ? F.black : F.oakLight), 0, topY + 0.012, 0.50, flat);   // 앞 턱
    addBox(group, w - 0.30, 0.025, 0.03, ledStrip, 0, topY - 0.062, 0.44, flat);    // 단별 조명 스트립
  }

  // ── 스타일별 상부 구조 (유리 쇼케이스 · 경사 유리 냉장 쇼케이스 · 냉장고 도어 · 와인 선반)
  const yTop = (cfg.levels[cfg.levels.length - 1].y || 1.68) + 0.42;
  if (STYLE === 'bakery' || STYLE === 'cafe' || STYLE === 'deli' || STYLE === 'trattoria' || STYLE === 'sushi') {
    // 경사 유리 쇼케이스 (앞면이 위로 기우는 슬랜트 유리 + 블랙/스틸 프레임)
    const gw = w - 0.26, gh = 1.14, y0 = 1.03, yc = y0 + gh / 2;
    const back = plane(gw, gh, F.glass, { receive: false }); back.position.set(0, yc, -0.14); group.add(back);
    const slant = plane(gw, 1.12, F.glass, { receive: false }); slant.rotation.x = -0.347; slant.position.set(0, yc, d / 2 - 0.29); group.add(slant);
    for (const sx of [-1, 1]) addBox(group, 0.025, gh, d - 0.30, F.glass, sx * (gw / 2), yc, 0.02, flat);
    addBox(group, gw, 0.022, d - 0.5, F.glass, 0, yTop, 0.0, flat);
    const frameM = (STYLE === 'trattoria' || STYLE === 'deli') ? F.steel : F.black;
    for (const dx of [-gw / 2, 0, gw / 2]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.12, 0.04), frameM);
      post.position.set(dx, yc, d / 2 - 0.29); post.rotation.x = -0.347; post.castShadow = false; group.add(post);
    }
    addBox(group, gw + 0.06, 0.05, 0.05, frameM, 0, yTop + 0.02, d / 2 - 0.47);
    addBox(group, gw + 0.06, 0.05, 0.05, frameM, 0, y0, d / 2 - 0.11);
    addBox(group, gw + 0.06, 0.05, 0.05, frameM, 0, yTop + 0.02, -0.14);
    // 상단 내부 코브 조명
    addBox(group, w - 0.4, 0.03, 0.05, ledStrip, 0, yTop - 0.05, -0.02, flat);
  } else if (STYLE === 'wine') {
    // 블랙 스틸 세로 기둥 + 원목 선반 + 간접조명 (와인 셀러)
    for (const sx of [-1, -0.36, 0.36, 1]) addBox(group, 0.045, 1.75, 0.045, F.black, sx * (w / 2 - 0.14), 1.86, d / 2 - 0.06, flat);
    addBox(group, w - 0.2, 0.05, 0.05, F.black, 0, 2.72, d / 2 - 0.06, flat);
    addBox(group, w - 0.2, 0.05, 0.05, F.black, 0, 2.02, d / 2 - 0.06, flat);
    addBox(group, w - 0.3, 0.03, 0.04, F.led, 0, 2.66, d / 2 - 0.02, flat);
    addBox(group, w - 0.3, 0.03, 0.04, F.led, 0, 1.97, d / 2 - 0.02, flat);
    // 상단 와인잔 걸이
    for (let i = 0; i < 6; i++) {
      const gx = -w / 2 + 0.55 + i * ((w - 1.1) / 5);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 6), F.steel); stem.position.set(gx, 2.42, 0.16); stem.castShadow = false; group.add(stem);
      const bowl = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.13, 10), F.glass); bowl.position.set(gx, 2.30, 0.16); bowl.castShadow = false; group.add(bowl);
    }
  } else if (STYLE === 'dairy') {
    // 세로형 유리 도어 냉장 진열장 (화이트 프레임 + 유리 도어 + 쿨 LED 내부 조명)
    const y0 = 1.03, gh = 1.75, yc = y0 + gh / 2;
    addBox(group, w - 0.2, 0.07, d - 0.1, F.white, 0, y0 + 0.02, 0.02);
    addBox(group, w - 0.2, 0.07, d - 0.1, F.white, 0, y0 + gh, 0.02);
    for (const sx of [-1, 1]) {
      addBox(group, 0.07, gh, d - 0.1, F.white, sx * (w / 2 - 0.14), yc, 0.02);
      addBox(group, 0.025, gh - 0.14, 0.025, F.ledCool, sx * (w - 0.2) / 2 * 0.9, yc, -0.30, flat);   // 내부 LED 바
    }
    for (const sx of [-1, 1]) {
      const door = plane((w - 0.3) / 2 - 0.02, gh - 0.12, F.glass, { receive: false });
      door.position.set(sx * ((w - 0.3) / 4), yc, d / 2 - 0.02); group.add(door);
      addBox(group, 0.04, gh - 0.1, 0.04, F.steel, sx * 0.06, yc, d / 2 - 0.01, flat);   // 도어 손잡이/중앙 기둥
      addBox(group, 0.035, 0.55, 0.035, F.steel, sx * 0.16, yc + 0.1, d / 2 + 0.02, flat);
    }
    addBox(group, w - 0.26, 0.05, 0.05, F.white, 0, y0 + gh + 0.03, d / 2 - 0.04, flat);
    addBox(group, w - 0.36, 0.03, 0.05, F.ledCool, 0, y0 + gh - 0.06, 0.06, flat);
  } else if (STYLE === 'produce') {
    // 원목 경사형 농산물 진열대: 블랙 스틸 하부 + 단별 경사 원목 크레이트 + 하단 LED
    for (const lv of cfg.levels) {
      const fy = lv.y + 0.10;
      addBox(group, w - 0.24, 0.16, 0.04, F.oak, 0, lv.y - 0.01, d / 2 - 0.04);          // 크레이트 앞판
      addBox(group, w - 0.24, 0.16, 0.04, F.oak, 0, lv.y + 0.10, -0.28);                   // 뒷판
      addBox(group, w - 0.3, 0.03, 0.04, F.led, 0, fy - 0.15, d / 2 - 0.02, flat);
    }
    for (const sx of [-1, 1]) addBox(group, 0.05, 1.78, 0.05, F.black, sx * (w / 2 - 0.13), 1.90, d / 2 - 0.04, flat);
    addBox(group, w - 0.2, 0.05, 0.05, F.black, 0, 2.78, d / 2 - 0.04, flat);
    addBox(group, w - 0.3, 0.035, 0.04, F.led, 0, 2.72, d / 2 - 0.02, flat);
  }

  // ── 스타일별 조리·소품 집기
  if (STYLE === 'cafe') {
    // 에스프레소 머신 (실사형 GLB) — 진열 span 바깥 오른쪽 카운터 쪽
    mountGLB(group, 'espresso-machine', { position: [w / 2 - 0.66, 1.03, -0.02], size: [0.72, 0.6, 0.56], mode: 'fitXH', castShadow: false, receiveShadow: false });
    for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.11, 10), F.white); c.position.set(w / 2 - 1.32 + (i % 2) * 0.1, 1.09 + Math.floor(i / 2) * 0.11, 0.06); c.castShadow = false; group.add(c); }
    addBox(group, 0.42, 0.045, 0.3, F.oakLight, w / 2 - 1.3, 1.06, 0.24, flat);
  } else if (STYLE === 'trattoria') {
    for (const sx of [-1, 1]) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.17, 12), F.steel); pot.position.set(sx * (w / 2 - 0.55), 1.115, 0.18); pot.castShadow = false; group.add(pot);
    }
    addBox(group, 0.46, 0.035, 0.26, F.oakLight, 0, 1.05, 0.2, flat);
    for (const sx of [-0.9, 0.9]) addBox(group, 0.04, 0.36, 0.04, F.steel, sx, 2.14, -d / 2 + 0.16, flat);
    addBox(group, 2.0, 0.04, 0.04, F.steel, 0, 2.32, -d / 2 + 0.16, flat);
    for (let i = 0; i < 3; i++) { const ln = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.085, 0.03, 12), F.steel); ln.rotation.x = Math.PI / 2; ln.position.set(-0.5 + i * 0.5, 2.2, -d / 2 + 0.19); ln.castShadow = false; group.add(ln); }
  } else if (STYLE === 'sushi') {
    // 오픈키친 창 (웜 조명 recess) + 스테인리스 조리대 + 원목 카운터
    addBox(group, w * 0.6, 0.5, 0.05, F.kDark, 0, 2.40, -d / 2 + 0.14, flat);
    addBox(group, w * 0.6 + 0.08, 0.05, 0.07, F.black, 0, 2.68, -d / 2 + 0.15, flat);
    addBox(group, w * 0.6 + 0.08, 0.05, 0.07, F.black, 0, 2.14, -d / 2 + 0.15, flat);
    for (const sx of [-1, 1]) { const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.16, 12), F.steel); pot.position.set(sx * 0.55, 1.11, 0.2); pot.castShadow = false; group.add(pot); }
    addBox(group, 0.5, 0.03, 0.25, F.oakLight, 0, 1.045, 0.18, flat);
    for (let i = 0; i < 4; i++) addBox(group, 0.03, 0.14, 0.03, F.steel, -0.45 + i * 0.3, 1.12, -0.2, flat);
  } else if (STYLE === 'deli') {
    // 스테인리스 조리 공간 — 웜홀드 팬 2개 + 집게 거치대
    for (const sx of [-0.8, 0.8]) addBox(group, 0.5, 0.07, 0.32, F.steel, sx * (w / 5), 1.06, 0.16);
    for (let i = 0; i < 3; i++) addBox(group, 0.035, 0.3, 0.035, F.steel, 1.4 + i * 0.1, 1.13, 0.05, flat);
  } else if (STYLE === 'dairy') {
    // 우유팩·병 실루엣 (냉장고 안쪽 위쪽)
    for (let i = 0; i < 5; i++) { const bx = -w / 2 + 0.7 + i * 0.62; const b = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.2, 10), F.white); b.position.set(bx, 1.73, -0.06); b.castShadow = false; group.add(b); }
  } else if (STYLE === 'produce') {
    // 바구니 소품
    for (const sx of [-1, 1]) { const bk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.16, 12), F.oakLight); bk.position.set(sx * (w / 2 - 0.65), 2.86, 0.1); bk.castShadow = false; group.add(bk); }
  } else if (STYLE === 'wine') {
    // 상단 선반 위 와인박스·버킷 실루엣
    addBox(group, 0.5, 0.26, 0.26, F.oakLight, -w / 2 + 0.7, 2.85, 0.05);
    addBox(group, 0.42, 0.22, 0.24, F.darkWood, w / 2 - 0.7, 2.83, 0.05);
  }
  // ── 메뉴 보드 (기존 규격 유지)
  const b0 = BY_ID[cfg.levels[0].pid];
  const menuW = Math.min(w * 0.6, 2.3), menuH = 0.46;
  const menuMap = TEX.menuBoardTex(b0.brandName, b0.deptName, cfg.levels.map((l) => [BY_ID[l.pid].shortEn || BY_ID[l.pid].short, BY_ID[l.pid].price.toLocaleString()]));
  const menu = plane(menuW, menuH, new THREE.MeshStandardMaterial({ map: menuMap, roughness: 0.8, emissive: 0xffffff, emissiveIntensity: 0.12, emissiveMap: menuMap }), { receive: false });
  menu.position.set(0, 2.22, -d / 2 + 0.19);
  group.add(menu);
  addBox(group, menuW + 0.06, 0.035, 0.03, F.black, 0, 2.22 + menuH / 2 + 0.02, -d / 2 + 0.19, flat);
  // 냅킨·집게 통
  addBox(group, 0.2, 0.1, 0.16, F.ivory || F.white, -w * 0.28, 1.06, 0.38, flat);
}

/* ================= 부스 ================= */
function buildBooths(scene, W, M) {
  for (const cfg of BOOTHS) {
    if (cfg.kind === 'boutique' || cfg.kind === 'boutique-lux') { buildBoutique(scene, W, M, cfg); continue; }
    const faceYaw = FACE_YAW[cfg.face];
    const fl = cfg.floor === undefined ? 0 : cfg.floor;
    const fdef = floorOf(fl);
    const y0 = floorY(fl);
    const brandInfo = require_brand(cfg.brand);
    const zone = brandInfo ? brandInfo.zone : 'starter';
    const group = new THREE.Group();
    group.position.set(cfg.x, y0, cfg.z);
    group.rotation.y = faceYaw;
    scene.add(group);
    const mod = boothModule({ ...cfg, floor: fl });
    const w = cfg.w, d = cfg.d;
    const h = cfg.kind === 'fashion' ? 3.25 : cfg.kind === 'living' ? 3.7 : cfg.kind === 'food' ? 2.95 : 2.45;
    group.visible = false;

    // 백패널 · 브랜드 플레이트 — 브랜드별 꾸미기를 위해 재질을 부스마다 따로 둔다
    const brand = BY_ID[cfg.levels[0].pid];
    const panelMat = (cfg.kind === 'food' ? M.walnut : M.cream).clone();
    // 푸드홀(62 B1) — 예전엔 백패널이 짙은 월넛+무광이라 진열대 안이 새까맸다.(지윤 님 제보)
    //   밝은 크림-오크 톤 + 약한 자체발광으로 진열 상품이 또렷이 보이게.
    if (cfg.kind === 'food') {
      panelMat.color.setHex(0xe6d3b0);
      panelMat.emissive = new THREE.Color(0xfff0d8);
      panelMat.emissiveIntensity = 0.42;
    }
    addBox(group, w, h, 0.12, panelMat, 0, h / 2, -d / 2 + 0.06);
    const baseMat = (cfg.kind === 'fashion' ? M.walnut : cfg.kind === 'food' ? M.walnut : M.ivory).clone();
    // 브랜드 톤 스트립 (기본은 숨김 — 꾸미기에서 색을 고르면 켜진다)
    const toneMat = new THREE.MeshStandardMaterial({ color: 0xffe8c8, emissive: 0xffe8c8, emissiveIntensity: 1.0, roughness: 0.5 });
    const toneStrip = addBox(group, w - 0.24, 0.03, 0.035, toneMat, 0, h - 0.11, d / 2 - 0.03, { cast: false, receive: false });
    toneStrip.visible = false;
    group.userData.styleTargets = { panelMat, baseMat, toneMat, toneStrip };
    // 매장 상단 레터링 — 백패널(밝은 크림)에 바로 붙는 스카시 글자. 검정 밴드는 두지 않는다.
    const isIsland = cfg.kind === 'beauty';
    if (!isIsland) {
      const header = signPlane(w * 0.8, cfg.kind === 'food' ? 0.34 : 0.4, brand.brandName, `${brand.deptName} · ${fdef.id}`, { tone: cfg.kind === 'food' ? 'light' : 'dark', glow: 0.25 });
      // 백패널 앞면에서 6cm 띄워 z-fighting 없이, 음식 부스는 h-0.28 로 올린다
      header.position.set(0, cfg.kind === 'food' ? h - 0.26 : h - 0.46, -d / 2 + 0.16);
      group.add(header);
    }
    // 좌우 대리석 파티션 + 황동 몰딩 + 입구 아치 (뷰티 코너는 벽 없이 오픈 아일랜드)
    for (const sx of isIsland ? [] : [-1, 1]) {
      const px = sx * (w / 2 - 0.04);
      addBox(group, 0.09, h, d + 0.06, M.marble, px, h / 2, 0, { receive: true });
      addBox(group, 0.115, 0.06, d + 0.09, M.brassDim, px, h - 0.04, 0, { receive: false });
      addBox(group, 0.115, 0.1, d + 0.09, M.brassDim, px, 0.05, 0, { receive: false });
      addBox(group, 0.13, 2.48, 0.13, M.brassDim, px, 1.24, d / 2 - 0.03, { receive: false });
    }
    if (isIsland) {
      // 오픈 아일랜드 쇼케이스 — 낮은 대리석 베이스 + 유리 케이스 + 매장 위 사인
      addBox(group, w + 0.12, 0.34, d + 0.2, M.marble, 0, 0.17, 0);
      addBox(group, w + 0.16, 0.05, d + 0.24, M.brass, 0, 0.36, 0, { receive: false });
      for (const sx of [-1, 1]) addBox(group, 0.05, 2.7, 0.05, M.brassDim, sx * (w / 2 - 0.05), 1.45, 0.02, { receive: false });
      const capSign = signPlane(w * 0.88, 0.44, brand.brandName, `${brand.deptName} · ${fdef.id}`, { tone: 'dark', glow: 0.22 });
      capSign.position.set(0, 2.68, 0.05);
      group.add(capSign);
      for (const sx of [-0.5, 0.5]) {
        // 백패널을 직접 때리지 않게 낮추고 매장 앞쪽으로 뺀다 (LUMIÈRE 레터링 눈뽕 방지)
        const lt = new THREE.PointLight(0xfff0d8, 2.2, 3.6, 2);
        lt.position.set(sx * w * 0.3, 2.25, 0.95);
        group.add(lt);
      }
    } else {
      addBox(group, w + 0.02, 0.075, 0.075, M.brassDim, 0, 2.5, d / 2 - 0.03, { receive: false });
      addBox(group, w - 0.3, 0.03, 0.05, M.cove, 0, 2.44, d / 2 + 0.02, { cast: false, receive: false });
    }
    // 입구 매트
    addBox(group, w - 0.5, 0.014, 0.5, M.carpet, 0, 0.012, d / 2 + 0.28, { cast: false, receive: true });
    // 프레임
    addBox(group, w, 0.1, d, M.brassDim, 0, 0.05, 0, { receive: false });
    for (const s of [-1, 1]) addBox(group, 0.06, h, d, M.brassDim, (s * (w / 2 - 0.03)), h / 2, 0, { receive: false });

    if (cfg.kind === 'beauty') {
      addBox(group, w - 0.1, 0.9, d - 0.1, M.ivory, 0, 0.45, 0);
      addBox(group, w - 0.06, 0.05, d - 0.04, M.brass, 0, 0.92, 0, { receive: false });
      // 후면 백라이트 패널
      const glowPanel = plane(w * 0.86, 1.9, new THREE.MeshStandardMaterial({ color: 0xf6ecd8, emissive: 0xffe8c2, emissiveIntensity: 0.34, roughness: 0.7 }), { receive: false });
      glowPanel.position.set(0, 1.6, -d / 2 + 0.125);
      group.add(glowPanel);
      for (const lv of cfg.levels) {
        if (lv.y > 1.2) addBox(group, w - 0.3, 0.04, d * 0.5, M.brassDim, 0, lv.y - 0.06, 0.02, { receive: false });
      }
      // 소형 거울
      const mirror = plane(0.34, 0.5, M.mirror, { receive: false });
      mirror.position.set(w * 0.33, 1.9, -d / 2 + 0.14);
      group.add(mirror);
      for (let i = 0; i < 3; i++) {
        addBox(group, w * 0.7, 0.03, 0.05, M.cove, 0, 1.75 + i * 0.0, 0.12, { cast: false, receive: false });
        break;
      }
    } else if (cfg.kind === 'fashion') {
      addBox(group, w, 0.12, d, M.walnut, 0, 0.06, 0, { receive: false });
      let railDone = false;   // 실사형 옷 행거는 가장 낮은 옷걸이 단 한 곳에만 (서 있는 행거 GLB)
      for (const lv of cfg.levels) {
        const lvProd = BY_ID[lv.pid];
        if (lvProd && lvProd.kind === 'garment') {
          // 행거형 의류 칸 — 가로 선반을 빼고 상단 행거 봉만 둔다(옷이 판을 관통하지 않게)
          addBox(group, w - 0.2, 0.03, 0.4, M.walnutLight, 0, lv.y - 0.03, -d * 0.18);
          const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, w - 0.24, 11), M.brass);
          rod.rotation.z = Math.PI / 2; rod.position.set(0, lv.y + 0.60, 0.34);
          group.add(rod);
          const rodStrip = addBox(group, w - 0.2, 0.035, 0.035, M.lightStrip, 0, lv.y + 0.67, 0.34, { cast: false, receive: false });
          // 1차 실사형 교체: 낮은 옷걸이 단(lv.y=1.05) — 부스 바닥 플린스(0.12) 위에 서는 open-clothes-rail 로 봉·조명 스트립 교체
          //   높이 = 기존 봉 높이(lv.y+0.60) - 0.12 → 상품 옷걸이 높이와 정렬, 너비는 진열 span 에 맞춤(maxW)
          if (!railDone && lv.y < 1.4) {
            railDone = true;
            const sp = shelfSpanLocal(cfg);
            mountGLB(group, 'open-clothes-rail', {
              position: [(sp.x1 + sp.x2) / 2, 0.12, 0.34], size: [w, lv.y + 0.60 - 0.12, 0.5], mode: 'height', maxW: (sp.x2 - sp.x1) + 0.22,
              castShadow: true, receiveShadow: false, shadowMaxTris: 2000,
              onApplied: () => { rod.visible = false; rodStrip.visible = false; },
            });
          }
          continue;
        }
        addBox(group, w - 0.2, 0.06, d * 0.72, M.walnutLight, 0, lv.y - 0.05, 0.02);
        addBox(group, w - 0.2, 0.02, d * 0.74, M.brass, 0, lv.y - 0.012, 0.02, { receive: false });
        addBox(group, w - 0.2, 0.035, 0.035, M.lightStrip, 0, lv.y - 0.09, d * 0.34, { cast: false, receive: false });
      }
      // 마네킹은 다단 진열판 안에 세우면 판을 관통한다 — 부스 안 마네킹을 빼고
      //   진열판 위에는 소품 트레이만 놓는다 (마네킹은 꾸미기 소품으로 바닥에 따로 배치)
      addBox(group, w * 0.5, 0.05, d * 0.4, M.brass, w * 0.2, cfg.levels[0].y - 0.02, 0.02, { receive: false });
      for (const s of [-1, 1]) addBox(group, 0.05, h - 0.3, 0.05, M.brassDim, s * (w / 2 - 0.12), h / 2, d / 2 - 0.05, { receive: false });
    } else if (cfg.kind === 'food') {
      // g9: B1 식품관 — 부스 ID별 전용 집기 (베이커리·케이크 쇼케이스 / 델리 냉장 쇼케이스 / 과일 원목 진열 / 음료 냉장고 / 와인 셀러 / 오픈키친)
      cfg._backPanel = panelMat;
      buildFoodBooth(group, cfg, M, w, d, h);
    } else if (cfg.kind === 'living') {
      addBox(group, w, 0.14, d, M.walnutLight, 0, 0.07, 0, { receive: false });
      for (const lv of cfg.levels) {
        addBox(group, w - 0.2, 0.05, d * 0.7, M.walnut, 0, lv.y - 0.04, 0.02);
        addBox(group, w - 0.2, 0.02, d * 0.72, M.brass, 0, lv.y - 0.005, 0.02, { receive: false });
      }
      const rug = plane(w * 0.8, d * 0.5, M.carpet, { rx: -Math.PI / 2, receive: true });
      rug.position.set(0, 0.02, d * 0.1);
      group.add(rug);
    }
    group.updateMatrixWorld(true);

    // 전용 스톡 랙(창고) — 부스 안쪽 한쪽 끝
    const rack = buildStockRack(group, M, mod, cfg, fl, W);

    // shelves + slots (스톡 랙 반대쪽에 진열)
    const shelves = [];
    const spanInfo = shelfSpanLocal(cfg);
    const sx1 = spanInfo.x1, sx2 = spanInfo.x2;
    const span = sx2 - sx1, midX = (sx1 + sx2) / 2;
    cfg.levels.forEach((lv, li) => {
      const prod = BY_ID[lv.pid];
      const slots = [];
      const locals = [];
      for (let i = 0; i < lv.slots; i++) {
        const t = (i + 0.5) / lv.slots;
        // food 부스는 상품을 선반 앞쪽(황동 턱 바로 뒤)에 올려 아래에서 올려다볼 때 턱에 가려 파묻힌 것처럼 보이지 않게
        const local = new THREE.Vector3(sx1 + span * t, lv.y + 0.008 + (cfg.kind === 'food' ? 0.018 : 0), cfg.kind === 'food' ? 0.31 : cfg.kind === 'beauty' && lv.y > 1.2 ? -0.05 : 0.02);
        const world = group.localToWorld(local.clone());
        world.y = group.position.y + local.y;
        slots.push(world);
        locals.push(local);
      }
      const s = {
        id: cfg.id + '_' + li, boothId: cfg.id, brand: cfg.brand, productId: null, tier: prod.id,
        rod: prod.kind === 'garment',   // 옷걸이 봉 단 — 선반 판이 없으니 옷걸이 상품만
        zone, floor: fl,
        max: lv.slots, items: [], slots, localSlots: locals, active: false, level: li, y: lv.y,
        label: prod.short, booth: cfg, group, slotPid: new Array(lv.slots).fill(null), everStocked: false,
      };
      // 인터랙션 타깃
      const target = new THREE.Mesh(new THREE.BoxGeometry(span * 1.05, 0.4, d * 0.7), M.invisible);
      target.position.set(midX, lv.y - 0.1, 0.1);
      target.userData = { kind: 'shelf', shelf: s };
      group.add(target);
      W.interactables.push(target);
      // 하이라이트
      const hMat = new THREE.MeshBasicMaterial({ color: 0xffcf6a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const hl = new THREE.Mesh(new THREE.PlaneGeometry(span * 0.95, 0.36), hMat);
      hl.position.set(midX, lv.y + 0.06, d / 2 + 0.02);
      group.add(hl);
      s.highlight = hl; s.hlMat = hMat; s.target = target;
      // 빈 칸(슬롯) 목록
      s.emptySlots = () => {
        const out = [];
        for (let i = 0; i < s.max; i++) if (s.slotPid[i] == null) out.push(i);
        return out;
      };
      // 상품을 특정 칸에 진열한다 (칸 번호 없으면 빈 칸 아무 데나)
      s.addItem = (animate = true, pid = null, slotIndex = null) => {
        if (!s.active) return false;
        const p = pid || s.productId || s.tier;
        if (!p) return false;
        // 선반 판이 있는 단에 긴 옷걸이 상품을 꽂으면 옷이 판을 뚫는다 → 거절(다른 칸으로)
        if (BY_ID[p] && BY_ID[p].kind === 'garment' && !s.rod) return false;
        let si = slotIndex;
        if (si == null) {
          const empties = s.emptySlots();
          if (!empties.length) return false;
          si = empties[0];
        }
        if (si < 0 || si >= s.max || s.slotPid[si] != null) return false;
        const prod = BY_ID[p];
        const mesh = buildItemMeshSafe(prod);
        const local = s.localSlots[si];
        mesh.position.copy(local);
        // 자로 잰 듯 가지런히 — 흩뿌리기·랜덤 회전 없이 칸 중앙에 정면 정렬.
        // 칸이 많을수록 상품을 조금씩 줄이고, 칸 간격보다 넓은 상품은 더 줄여
        //   이웃 칸·옆 기둥·가벽을 뚫지 않게 한다.
        let SC = s.max <= 6 ? 1.38 : 1.38 * Math.pow(6 / s.max, 0.55);
        SC = fitScaleToSlots(s.localSlots, SC, prod);
        // 옷걸이형은 봉 앞으로 내밀고 높이를 줄여 위 선반 판을 뚫지 않게 한다
        if (prod.kind === 'garment') { mesh.position.z += 0.32; SC = Math.min(SC, 0.95); }
        mesh.rotation.y = Math.PI;
        mesh.userData.slotIndex = si;
        mesh.userData.pid = p;
        mesh.userData.shelfRef = s;
        group.add(mesh);
        s.items.push(mesh);
        s.slotPid[si] = p;
        s.productId = p;
        s.label = prod.short;
        s.everStocked = true;          // 한 번이라도 진열된 적 있어야 ‘품절’로 센다 (빈 새 진열대는 품절 아님)
        mesh.scale.setScalar(SC);
        if (animate) {
          mesh.scale.setScalar(0.05);
          W.addAnim(0.24, (k) => { mesh.scale.setScalar((0.05 + k * 0.95 + Math.sin(k * Math.PI) * 0.05) * SC); }, () => mesh.scale.setScalar(SC));
        }
        return true;
      };
      // 재고 0이 된 칸은 다시 '비어 있음'으로 돌아간다
      s.takeItem = (pid = null) => {
        const cand = s.items.filter((m) => !pid || m.userData.pid === pid);
        if (!cand.length) return null;
        const mesh = cand[Math.floor(Math.random() * cand.length)];
        const idx = s.items.indexOf(mesh);
        if (idx >= 0) s.items.splice(idx, 1);
        const si = mesh.userData.slotIndex;
        if (!s.items.some((m) => m.userData.slotIndex === si)) s.slotPid[si] = null;
        const got = mesh.userData.pid;
        W.addAnim(0.2, (k) => { mesh.scale.setScalar(1 - k); }, () => group.remove(mesh));
        if (!s.items.length) { s.productId = null; s.label = ''; }
        else if (s.productId === got && !s.items.some((m) => m.userData.pid === got)) s.productId = s.items[0].userData.pid;
        return got;
      };
      s.pickPid = () => (s.items.length ? s.items[Math.floor(Math.random() * s.items.length)].userData.pid : null);
      s.free = () => s.emptySlots().length;
      s.accepts = (pid) => (!BY_ID[pid] || BY_ID[pid].kind !== 'garment' || s.rod) && (s.emptySlots().length > 0 || s.slotPid.includes(pid));
      s.clearItems = () => {
        for (const m of [...s.items]) group.remove(m);
        s.items = [];
        s.slotPid.fill(null);
        s.productId = null;
        s.everStocked = false;        // 재고를 창고로 되돌리는 등 ‘비운’ 상태는 품절이 아니다
      };
      shelves.push(s);
      W.shelves.push(s);
    });
    // 입구 스탠드 지점
    for (const s of shelves) {
      s.stand = { x: mod.stand.x, z: mod.stand.z, yaw: faceYaw + Math.PI };
    }
    // 콜라이더
    const halfW = (cfg.face === 'S' || cfg.face === 'N') ? w / 2 : d / 2;
    const halfD = (cfg.face === 'S' || cfg.face === 'N') ? d / 2 : w / 2;
    const col = W.addCollider(cfg.x - halfW - 0.04, cfg.x + halfW + 0.04, cfg.z - halfD - 0.04, cfg.z + halfD + 0.04, {
      floor: fl, tag: 'booth-' + cfg.id, active: false, kind: 'booth',
    });
    /* P1: B1 식품 부스의 정적 고정물(하부장·진열 단·프레임·창고 벽)을 재질별로 병합한다.
       이 시점의 부스 그룹에는 상품 슬롯 아이템·재고 상자(나중에 동적 추가)가 없고, 하이라이트(투명)·상호작용
       타깃(W.interactables)·유리·발광 LED·메뉴판·간판(투명)·GLB 마운트는 mergeStaticGroup 이 분리 유지한다. */
    if (fdef.id === 'B1') {
      W.boothMerge = W.boothMerge || {};
      W.boothMerge[cfg.id] = mergeStaticGroup(group, { skip: new Set(W.interactables || []) });
    }
    W.booths.push({
      ...cfg, group, shelves, colliders: [col], mod, rack,
      floorY: y0, floor: fl, floorId: fdef.id,
      zone,
    });
  }
}

function require_brand(id) {
  return BRAND_BY_ID[id] || null;
}

/* ================= 1F 부티크 프리팹 (1구역 1브랜드) =================
   · 벽면 풀 진열장 8칸(3+3+2) + 중앙 아일랜드 매대 6칸 = 14칸
   · 대리석·유리·골드 톤, 벽면 백월 스카시 로고, 테스터·거울, 하부 스톡 캐비닛
   · 아일랜드 사방 1.8m 통로 — 진열장·아일랜드·옆 파티션에만 콜라이더(부스 안쪽은 걷는다)
   · 작은 소품은 castShadow=false (PC 프레임 보호) */
const BQ = { wallD: 0.52, islandW: 2.0, islandD: 1.2, islandH: 0.95, aisle: 1.8, sideZ: 1.7 };

function buildBoutique(scene, W, M, cfg) {
  const fl = cfg.floor === undefined ? 0 : cfg.floor;
  const fdef = floorOf(fl);
  const y0 = floorY(fl);
  const faceYaw = FACE_YAW[cfg.face];
  const lux = cfg.kind === 'boutique-lux';
  const brand = BY_ID[cfg.levels[0].pid];
  const binfo = BRAND_BY_ID[brand.brand];
  const zone = binfo ? binfo.zone : 'starter';
  const w = cfg.w, d = cfg.d;
  const group = new THREE.Group();
  group.position.set(cfg.x, y0, cfg.z);
  group.rotation.y = faceYaw;
  group.visible = false;
  scene.add(group);
  const mod = boothModule({ ...cfg, floor: fl });
  const bo = { colliders: [] };

  const H = lux ? 2.86 : 2.52;           // 벽면 진열장 높이
  const D = BQ.wallD;
  const zB = -d / 2;                     // 건물 벽 쪽
  const zF = zB + D;                     // 진열장 앞면
  const islW = BQ.islandW, islD = BQ.islandD, islH = BQ.islandH;
  const islZ = zF + BQ.aisle + islD / 2; // 아일랜드 중심 (뒤 1.8m 확보)
  const yCanopy = 3.58;
  const flat = { cast: false, receive: false };
  const wDisp = 4.0;                     // 벽면 진열장 몸통 폭 (양옆은 대리석 아트 패널)
  const shelfW = wDisp - 0.34;
  const shelfZ = zF + 0.05;

  // ── 바닥 인서트 (브랜드 구역)
  const inset = plane(w - 0.12, d - 0.12, lux ? M.floor2 : M.marblePlain, { rx: -Math.PI / 2, receive: true });
  inset.position.set(0, 0.016, 0);
  group.add(inset);
  // 입구 황동 문턱
  addBox(group, w - 1.1, 0.026, 0.10, M.brass, 0, 0.02, d / 2 - 0.05, flat);

  // ── 벽면 진열장: 백패널 + 백라이트 니치 + 상단 크라운
  addBox(group, w, H, 0.07, M.cream, 0, H / 2, zB + 0.035);
  const nicheMat = new THREE.MeshStandardMaterial({ color: 0xfdf8ee, emissive: 0xffe7c2, emissiveIntensity: 0.42, roughness: 0.75 });
  const nicheH = H - 1.26;
  const niche = plane(wDisp - 0.26, nicheH, nicheMat, { receive: false });
  niche.position.set(0, 0.96 + nicheH / 2, zB + 0.076);
  group.add(niche);
  // 진열장 몸통 좌우 + 양옆 대리석 아트 패널
  for (const sx of [-1, 1]) {
    addBox(group, 0.09, H, D, lux ? M.walnut : M.marble, sx * (wDisp / 2 - 0.045), H / 2, zB + D / 2);
    addBox(group, (w - wDisp) / 2 - 0.05, H - 0.1, D - 0.04, lux ? M.wallPanel : M.wallPanel, sx * (wDisp / 2 + (w - wDisp) / 4), (H - 0.1) / 2, zB + D / 2 - 0.02, { cast: true, receive: true });
    addBox(group, (w - wDisp) / 2 - 0.02, 0.03, D, M.brassDim, sx * (wDisp / 2 + (w - wDisp) / 4), H - 0.03, zB + D / 2, flat);
  }
  addBox(group, w, 0.20, D + 0.05, M.cream, 0, H - 0.10, zB + D / 2);
  addBox(group, w + 0.03, 0.035, D + 0.07, M.brass, 0, H + 0.015, zB + D / 2, flat);
  // 하부 스톡 캐비닛 (앞면 열림)
  addBox(group, wDisp, 0.10, D, M.walnut, 0, 0.05, zB + D / 2);
  addBox(group, wDisp, 0.06, D - 0.02, M.brassDim, 0, 0.95, zB + D / 2);
  // S1: 캐비닛 안이 너무 어두워 상자가 안 보이던 문제 — 밝은 우드 백판(약한 자체발광) + 중간 조명 스트립 추가
  const cabBackMat = M.walnutLight.clone();
  cabBackMat.color.setHex(0xb9986c);
  cabBackMat.emissive = new THREE.Color(0xfff0d8);
  cabBackMat.emissiveIntensity = 0.32;
  addBox(group, wDisp - 0.10, 0.86, 0.03, cabBackMat, 0, 0.52, zB + 0.11, flat);
  addBox(group, wDisp - 0.26, 0.02, 0.03, M.lightStrip, 0, 0.86, zB + D - 0.06, flat);
  addBox(group, wDisp - 0.26, 0.02, 0.03, M.lightStrip, 0, 0.50, zB + D - 0.07, flat);
  for (const sx of [-0.66, 0.66]) addBox(group, 0.035, 0.84, D - 0.08, M.brassDim, sx, 0.52, zB + D / 2 - 0.02, flat);

  // ── 벽면 진열 선반 3단 — 단의 상품이 옷걸이형(garment)이면 선반 판을 빼고 행거 봉만 둔다
  //   (예전엔 코트·원피스가 아래 선반 판을 그대로 뚫고 내려왔다)
  for (const lv of cfg.levels) {
    const lvP = BY_ID[lv.pid];
    if (lvP && lvP.kind === 'garment') {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, shelfW, 10), M.brass);
      rod.rotation.z = Math.PI / 2;
      rod.position.set(0, lv.y + 0.60, shelfZ + 0.46);
      group.add(rod);
      addBox(group, shelfW, 0.03, 0.035, M.lightStrip, 0, lv.y + 0.67, shelfZ + 0.46, flat);
      addBox(group, shelfW, 0.05, 0.42, M.brassDim, 0, lv.y - 0.62, shelfZ + 0.16, { cast: false, receive: true });
      continue;
    }
    addBox(group, shelfW, 0.045, 0.42, M.brassDim, 0, lv.y - 0.02, shelfZ + 0.16, { cast: false, receive: true });
    addBox(group, shelfW - 0.18, 0.022, 0.04, M.lightStrip, 0, lv.y - 0.075, shelfZ + 0.315, flat);
  }

  // 진열 칸 단상 — 상품마다 작은 황동 플린스 (옷걸이 단은 봉에 거니 생략)
  for (const lv of cfg.levels) {
    const lvP0 = BY_ID[lv.pid];
    if (lvP0 && lvP0.kind === 'garment') continue;
    const n = lv.slots;
    const span = shelfW - 0.72;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      addBox(group, 0.30, 0.026, 0.26, M.brassDim, -span / 2 + span * t, lv.y + 0.014, shelfZ + 0.16, flat);
    }
  }

  // ── 백월 스카시 로고 (발광 패널 + 금속 레터링)
  const logoY = H + 0.46;
  addBox(group, w * 0.82, 0.76, 0.05, M.ivory, 0, logoY, zB + 0.10, flat);
  addBox(group, w * 0.82 + 0.04, 0.028, 0.065, M.brass, 0, logoY + 0.39, zB + 0.10, flat);
  addBox(group, w * 0.82 + 0.04, 0.028, 0.065, M.brass, 0, logoY - 0.39, zB + 0.10, flat);
  const logo = signPlane(w * 0.76, 0.54, brand.brandName, `${brand.deptName} · ${fdef.id}`, { tone: 'dark', glow: 0.3 });
  logo.position.set(0, logoY, zB + 0.13);
  group.add(logo);

  // ── 옆 파티션 (부티크 경계) + 상단 캐노피
  for (const sx of [-1, 1]) {
    addBox(group, 0.10, 2.46, BQ.sideZ, lux ? M.walnut : M.marble, sx * (w / 2 - 0.05), 1.23, zB + BQ.sideZ / 2);
    addBox(group, 0.14, 0.05, BQ.sideZ + 0.02, M.brass, sx * (w / 2 - 0.05), 2.48, zB + BQ.sideZ / 2, flat);
    addBox(group, 0.16, 0.08, BQ.sideZ + 0.02, M.brassDim, sx * (w / 2 - 0.05), 0.04, zB + BQ.sideZ / 2, flat);
  }
  addBox(group, w + 0.16, 0.14, d + 0.16, M.cream, 0, yCanopy, 0, { cast: false, receive: true });
  // 2026-12-19: 캐노피 윗면 마감 — 2F(에스컬레이터 상단)에서 내려다보면 맨 크림 판 윗면이 '떠 있는 회색 슬래브'처럼 보였다.
  //   딥그린 지붕 + 황동 테두리로 마감해 2F에서도 부티크 지붕으로 읽히게 한다(1F 아래에서는 안 보임).
  addBox(group, w - 0.12, 0.05, d - 0.12, M.deepGreen, 0, yCanopy + 0.095, 0, { cast: false, receive: false });
  for (const [bw, bd, bx, bz] of [[w - 0.02, 0.07, 0, d / 2 - 0.06], [w - 0.02, 0.07, 0, -d / 2 + 0.06], [0.07, d - 0.18, w / 2 - 0.06, 0], [0.07, d - 0.18, -w / 2 + 0.06, 0]]) {
    addBox(group, bw, 0.07, bd, M.brassDim, bx, yCanopy + 0.10, bz, { cast: false, receive: false });
  }
  addBox(group, w - 0.3, 0.03, 0.05, M.cove, 0, yCanopy - 0.10, d / 2 - 0.35, flat);
  addBox(group, w - 0.3, 0.03, 0.05, M.cove, 0, yCanopy - 0.10, zB + 0.30, flat);

  // ── 중앙 아일랜드 매대 (테스터 · 거울 · 6칸)
  const ig = new THREE.Group();
  ig.position.set(0, 0, islZ);
  group.add(ig);
  // 실사형 1차 교체: 아일랜드 몸통은 GLB 로 바뀐다(준비 전·실패 시 아래 대리석 몸통이 폴백)
  const islBody = [];
  islBody.push(addBox(ig, islW + 0.08, 0.07, islD + 0.08, M.brassDim, 0, 0.035, 0, flat));
  islBody.push(addBox(ig, islW, islH - 0.10, islD, M.marblePlain, 0, (islH - 0.10) / 2 + 0.07, 0));
  islBody.push(addBox(ig, islW + 0.10, 0.06, islD + 0.10, M.marblePlain, 0, islH, 0, { cast: true, receive: true }));
  islBody.push(addBox(ig, islW + 0.12, 0.025, islD + 0.12, M.brass, 0, islH - 0.035, 0, flat));
  const iPlate = signPlane(islW * 0.62, 0.17, brand.brandName, null, { tone: 'light', glow: 0.35, px: 512 });
  iPlate.position.set(0, islH - 0.34, islD / 2 + 0.012);
  ig.add(iPlate);
  // 뒤쪽 유리 라이저 + 거울 + 테스터 트레이
  const rz = -islD / 2 + 0.11;
  addBox(ig, islW - 0.36, 0.32, 0.05, M.glassCase, 0, islH + 0.18, rz, flat);
  addBox(ig, islW - 0.34, 0.04, 0.20, M.brassDim, 0, islH + 0.35, rz, flat);
  const mir = plane(islW - 0.52, 0.24, M.mirror, { receive: false });
  mir.position.set(0, islH + 0.19, rz + 0.035);
  ig.add(mir);
  for (const sx of [-1, 1]) addBox(ig, 0.035, 0.32, 0.05, M.brassDim, sx * (islW / 2 - 0.20), islH + 0.18, rz, flat);
  // 라이저 위 테스터 3병 + 카드
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.12, 10), M.glassCase);
    b.position.set(-0.42 + i * 0.24, islH + 0.42, rz);
    b.castShadow = false; b.receiveShadow = false;
    ig.add(b);
  }
  const tester = signPlane(0.40, 0.10, 'TESTER', null, { tone: 'light', glow: 0.25, serif: false, px: 256 });
  tester.position.set(islW * 0.30, islH - 0.19, islD / 2 + 0.014);
  ig.add(tester);
  // 아일랜드 좌우 모서리 화장품 스탠드 (작은 그림자 없는 소품) — GLB 상판(0.98m) 위 높이로
  addBox(ig, 0.30, 0.02, 0.24, M.brassDim, -islW / 2 + 0.28, islH + 0.04, -0.18, flat);
  addBox(ig, 0.30, 0.02, 0.24, M.brassDim, islW / 2 - 0.28, islH + 0.04, -0.18, flat);

  /* 실사형 아일랜드 GLB — 뷰티 부티크 = island-display-table(전자제품 더미 제거) · 명품 부티크 = glass-jewelry-display-case
     · 크기 [islW=2.0, 0.98, 1.08] · 상판 0.98m(기존 상판 윗면 0.98 · 상품 슬롯 0.995 와 정합) · 앞면 +0.54
     · 붙으면 대리석 몸통을 숨기고 브랜드 명판·TESTER 표기를 새 앞면에 맞춘다(라이저는 기존 rz 그대로 새 깊이 안에 들어온다) */
  {
    const ISL_D2 = 1.08, frontZ = ISL_D2 / 2;
    mountGLB(ig, lux ? 'glass-jewelry-display-case' : 'island-display-table', {
      position: [0, 0, 0], size: [islW, 0.98, ISL_D2], mode: 'stretch', castShadow: true, receiveShadow: false,
      onApplied: () => {
        for (const m of islBody) m.visible = false;
        iPlate.position.z = frontZ + 0.012;
        tester.position.z = frontZ + 0.014;
      },
    });
    // 명품 부티크 아일랜드 앞 띠(슬롯과 겹치지 않는 모서리)에 선글라스 실물 소품 2점
    if (lux) {
      mountGLB(ig, 'sunglasses', { position: [-0.80, 0.985, 0.43], yaw: 0.42, size: [0.20, 0.07, 0.175], mode: 'contain', castShadow: false, receiveShadow: false });
      mountGLB(ig, 'sunglasses', { position: [0.82, 0.985, 0.42], yaw: -0.5, size: [0.20, 0.07, 0.175], mode: 'contain', castShadow: false, receiveShadow: false });
    }
  }
  // 벽면 진열장 양옆 대리석 아트 패널에 실사형 벽걸이 거울 (ornate_mirror_01_1k · 높이 1.0m)
  for (const sx of [-1, 1]) {
    mountGLB(group, 'ornate_mirror_01_1k', {
      position: [sx * (wDisp / 2 + (w - wDisp) / 4), 1.12, zF - 0.02], yaw: 0,
      size: [0.66, 1.0, 0.04], mode: 'height', castShadow: false, receiveShadow: false,
    });
  }

  group.updateMatrixWorld(true);

  // ── 스톡 캐비닛 6칸 (진열장 하부)
  const rack = { slots: [], boxes: [] };
  const rackYs = [0.58, 0.12];   // S1: 위 칸(손닿는 높이)부터 채운다 — 예전엔 맨 아래 0.12m 부터 차서 어두운 바닥 쪽 상자가 안 보였다
  for (const y of rackYs) for (const sx of [-1.2, 0, 1.2]) rack.slots.push({ local: new THREE.Vector3(sx, y, zB + 0.34) });
  rack.group = group;
  rack.shelfYs = rackYs;
  mod.boxStand = localToWorld(cfg, 0, zF + 0.92);

  // ── 진열대(벽면 8칸 + 아일랜드 6칸)
  const shelves = [];
  // P1: 월드 좌표로 변환 — 예전엔 부티크만 로컬(0, z) 스탠드라 손님 시선·도난 마커·재고 직원 좌표가 어긋났다
  const _wsW = localToWorld(cfg, 0, zF + 1.16);
  const wallStand = { x: _wsW.x, z: _wsW.z, yaw: faceYaw + Math.PI };
  cfg.levels.forEach((lv, li) => {
    const n = lv.slots;
    const locals = [];
    const span = shelfW - 0.36;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      locals.push(new THREE.Vector3(-span / 2 + span * t, lv.y + 0.012, shelfZ + 0.16));
    }
    shelves.push(makeShelfObj(W, group, {
      id: cfg.id + '_' + li, level: li, brand: cfg.brand, boothId: cfg.id, zone, floor: fl,
      tier: lv.pid, label: BY_ID[lv.pid].short, localSlots: locals, stand: wallStand, cfg,
      hl: { w: shelfW * 0.98, h: 0.32, x: 0, y: lv.y + 0.05, z: zF + 0.40 },
      aim: { w: shelfW * 1.05, h: 0.38, d: 0.5, x: 0, y: lv.y - 0.06, z: shelfZ + 0.16 },
      itemScale: 2.2,
    }));
  });
  // Phase A: 아일랜드 매대도 촘촘하게 — 2줄 × 4개 = 8칸(한 줄에 같은 상품만)
  const islLocals = [];
  for (let r = 0; r < 2; r++) {
    for (let i = 0; i < 4; i++) {
      islLocals.push(new THREE.Vector3(-0.72 + i * 0.48, islH + 0.045, islZ + (r === 0 ? 0.26 : -0.14)));
    }
  }
  shelves.push(makeShelfObj(W, group, {
    id: cfg.id + '_island', level: 3, brand: cfg.brand, boothId: cfg.id, zone, floor: fl,
    tier: cfg.island.pid, label: BY_ID[cfg.island.pid].short, localSlots: islLocals, cfg, island: true,
    stand: (() => { const w = localToWorld(cfg, 0, islZ + islD / 2 + 0.62); return { x: w.x, z: w.z, yaw: faceYaw + Math.PI }; })(),
    hl: { w: islW - 0.2, h: islD - 0.2, x: 0, y: islH + 0.06, z: islZ, flat: true },
    aim: { w: islW + 0.1, h: 0.52, d: islD + 0.1, x: 0, y: islH - 0.04, z: islZ },
    itemScale: 1.7,
  }));
  for (const sh of shelves) W.shelves.push(sh);

  // ── 콜라이더: 진열장 · 아일랜드 · 옆 파티션 (부스 안쪽은 통행)
  const addRect = (lx1, lx2, lz1, lz2, tag) => {
    const yaw = group.rotation.y;
    const co = Math.cos(yaw), sn = Math.sin(yaw);
    const pts = [[lx1, lz1], [lx1, lz2], [lx2, lz1], [lx2, lz2]].map(([lx, lz]) => [cfg.x + lx * co + lz * sn, cfg.z - lx * sn + lz * co]);
    const xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]);
    bo.colliders.push(W.addCollider(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), { floor: fl, tag, active: false, kind: 'booth' }));
  };
  // Phase A: 선반 판 깊이(0.42m)까지 콜라이더를 늘려 플레이어가 진열장 안으로 파고들지 못하게 한다
  addRect(-w / 2, w / 2, zB - 0.05, zF + 0.46, 'booth-display-' + cfg.id);
  addRect(-islW / 2 - 0.12, islW / 2 + 0.12, islZ - islD / 2 - 0.12, islZ + islD / 2 + 0.12, 'booth-island-' + cfg.id);
  for (const sx of [-1, 1]) addRect(sx * (w / 2 - 0.10), sx * (w / 2), zB, zB + BQ.sideZ, 'booth-side-' + cfg.id);

  W.booths.push({
    ...cfg, group, shelves, colliders: bo.colliders, mod, rack,
    floorY: y0, floor: fl, floorId: fdef.id, zone, boutique: true,
  });
}

/* 부티크·부스 공용 진열대 객체 — buildBooths 의 진열대와 같은 API */
function makeShelfObj(W, group, o) {
  const localSlots = o.localSlots;
  const n = localSlots.length;
  const slots = localSlots.map((v) => {
    const wv = group.localToWorld(v.clone());
    wv.y = group.position.y + v.y;
    return wv;
  });
  const s = {
    id: o.id, boothId: o.boothId, brand: o.brand, productId: null, tier: o.tier, zone: o.zone, floor: o.floor,
    max: n, items: [], slots, localSlots, active: false, level: o.level || 0, y: localSlots[0].y,
    label: o.label, booth: o.cfg, group, slotPid: new Array(n).fill(null), everStocked: false,
    stand: o.stand || { x: group.position.x, z: group.position.z, yaw: group.rotation.y + Math.PI },
    isIsland: !!o.island,
  };
  // 조준 타깃
  const aim = o.aim;
  const target = new THREE.Mesh(new THREE.BoxGeometry(aim.w, aim.h, aim.d), M_INVISIBLE());
  target.position.set(aim.x, aim.y, aim.z);
  target.userData = { kind: 'shelf', shelf: s };
  group.add(target);
  W.interactables.push(target);
  // 하이라이트
  const hMat = new THREE.MeshBasicMaterial({ color: 0xffcf6a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const hl = o.hl.flat ? new THREE.Mesh(new THREE.PlaneGeometry(o.hl.w, o.hl.h), hMat) : new THREE.Mesh(new THREE.PlaneGeometry(o.hl.w, o.hl.h), hMat);
  if (o.hl.flat) hl.rotation.x = -Math.PI / 2;
  hl.position.set(o.hl.x, o.hl.y, o.hl.z);
  group.add(hl);
  s.highlight = hl; s.hlMat = hMat; s.target = target;

  s.emptySlots = () => { const out = []; for (let i = 0; i < s.max; i++) if (s.slotPid[i] == null) out.push(i); return out; };
  s.addItem = (animate = true, pid = null, slotIndex = null) => {
    if (!s.active) return false;
    const p = pid || s.productId || s.tier;
    if (!p) return false;
    // 한 선반(1단)에는 한 가지 상품만 — 다른 상품이 이미 진열돼 있으면 거부한다
    if (s.items.some((m) => m.userData.pid !== p)) return false;
    let si = slotIndex;
    if (si == null) { const empties = s.emptySlots(); if (!empties.length) return false; si = empties[0]; }
    if (si < 0 || si >= s.max || s.slotPid[si] != null) return false;
    const prod = BY_ID[p];
    const mesh = buildItemMeshSafe(prod);
    mesh.position.copy(s.localSlots[si]);
    let base = o.itemScale || 1.38;
    let SC = s.max <= 6 ? base : base * Math.pow(6 / s.max, 0.55);
    SC = fitScaleToSlots(s.localSlots, SC, prod);
    // 옷걸이형은 봉 앞(shelfZ+0.46)으로 내밀고 높이를 줄여 위 선반 판을 뚫지 않게 한다
    if (prod.kind === 'garment') { mesh.position.z += 0.30; SC = Math.min(SC, 0.95); }
    mesh.rotation.y = Math.PI;
    mesh.userData.slotIndex = si;
    mesh.userData.pid = p;
    mesh.userData.shelfRef = s;
    group.add(mesh);
    s.items.push(mesh);
    s.slotPid[si] = p;
    s.productId = p;
    s.label = prod.short;
    s.everStocked = true;
    mesh.scale.setScalar(SC);
    if (animate) {
      mesh.scale.setScalar(0.05);
      W.addAnim(0.24, (k) => { mesh.scale.setScalar((0.05 + k * 0.95 + Math.sin(k * Math.PI) * 0.05) * SC); }, () => mesh.scale.setScalar(SC));
    }
    return true;
  };
  s.takeItem = (pid = null) => {
    const cand = s.items.filter((m) => !pid || m.userData.pid === pid);
    if (!cand.length) return null;
    const mesh = cand[Math.floor(Math.random() * cand.length)];
    const idx = s.items.indexOf(mesh);
    if (idx >= 0) s.items.splice(idx, 1);
    const si = mesh.userData.slotIndex;
    if (!s.items.some((m) => m.userData.slotIndex === si)) s.slotPid[si] = null;
    const got = mesh.userData.pid;
    W.addAnim(0.2, (k) => { mesh.scale.setScalar(1 - k); }, () => group.remove(mesh));
    if (!s.items.length) { s.productId = null; s.label = ''; }
    else if (s.productId === got && !s.items.some((m) => m.userData.pid === got)) s.productId = s.items[0].userData.pid;
    return got;
  };
  s.pickPid = () => (s.items.length ? s.items[Math.floor(Math.random() * s.items.length)].userData.pid : null);
  s.free = () => s.emptySlots().length;
  s.accepts = (pid) => s.emptySlots().length > 0 || s.slotPid.includes(pid);
  s.clearItems = () => {
    for (const m of [...s.items]) group.remove(m);
    s.items = [];
    s.slotPid.fill(null);
    s.productId = null;
    s.everStocked = false;
  };
  return s;
}

/* 칸 간격·양끝 여유에 맞춰 상품 스케일을 줄인다 — 선반 밖/기둥 안으로 삐져나오지 않게 */
function fitScaleToSlots(localSlots, base, prod) {
  if (!localSlots || localSlots.length < 2 || !prod || !prod.size) return base;
  // 가장 가까운 두 칸 사이 거리(같은 줄 안에서)를 기준으로 한다
  let step = 1e9;
  for (let i = 0; i < localSlots.length; i++) {
    for (let j = i + 1; j < localSlots.length; j++) {
      const a = localSlots[i], b = localSlots[j];
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      if (d > 0.01 && d < step) step = d;
    }
  }
  if (!(step < 1e8)) return base;
  // 실사형 GLB 로 교체된 상품은 정규화된 실제 크기(glbEffSize)로 간격을 맞춘다
  const sz = productEffSize(prod);
  const widest = Math.max(sz[0], sz[2], 0.02);
  const fit = (step * 0.88) / widest;
  return Math.min(base, Math.max(0.35, fit));
}

let _invMat = null;
function M_INVISIBLE() {
  if (!_invMat) _invMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
  return _invMat;
}

/* 전용 스톡룸 — 부스 옆 가벽 뒤 직원 전용 공간 (홀에서는 선반·박스가 보이지 않는다)
   · 부스 옆 통로 쪽에 3면 가벽(대리석 아트월) + 안쪽 가림벽, 문은 앞 모서리 0.6m 하나뿐
   · 문 옆에 작은 STAFF 표식, 안쪽에 스톡 랙 6칸 */
function buildStockRack(group, M, mod, cfg, is2F, W) {
  const R = L.module.rack;
  // 건물 내부 가용 경계 (벽 두께 0.3 + 여유) — 확장 배율이 바뀌어도 여기만 따라가면 된다
  const IN_X1 = L.floor.x1 + 0.62, IN_X2 = L.floor.x2 - 0.62;
  const IN_Z1 = L.floor.z1 + 0.62, IN_Z2 = L.floor.z2 - 0.62;
  const rack = { slots: [], boxes: [] };
  const cs = mod.cs;
  const side = -cs;                            // 랙이 놓이는 쪽
  const edge = side * (cfg.w / 2);             // 부스 옆면
  const bw = 1.40, bd = cfg.d + 0.5, bh = 2.28;   // d20/S1: 폭 1.24→1.40 — 창고 안 동선이 좁아 벽에 끼던 문제
  let cx = edge + side * (bw / 2);             // 스톡룸 중심
  // 부스가 외벽에 붙어 있으면 창고가 벽 밖으로 삐져나가 상자가 안 보인다 → 안쪽으로 당긴다
  const yawW = group.rotation.y;
  const ccos = Math.cos(yawW), csin = Math.sin(yawW);
  const toWorldX = (lx, lz) => group.position.x + lx * ccos + lz * csin;
  const toWorldZ = (lx, lz) => group.position.z - lx * csin + lz * ccos;
  const roomHalf = bw / 2, roomHalfD = (cfg.d + 0.5) / 2;
  // Phase A — 창고를 2D 로 안전 배치: 가로(옆) 우선, 벽에 막히면 앞뒤(z)로도 당긴다.
  //   예전엔 x 만 옮겨서 북벽 부스(3F TECHNO 등) 창고가 부스 진열대를 관통했다.
  let lz = 0.06;
  const halfXw = Math.abs(ccos) > 0.5 ? roomHalf : roomHalfD;
  const halfZw = Math.abs(ccos) > 0.5 ? roomHalfD : roomHalf;
  for (let it = 0; it < 24; it++) {
    const wx = toWorldX(cx, lz), wz = toWorldZ(cx, lz);
    let dxw = 0, dzw = 0;
    if (wx - halfXw < IN_X1) dxw = IN_X1 - (wx - halfXw);
    if (wx + halfXw > IN_X2) dxw = IN_X2 - (wx + halfXw);
    if (wz - halfZw < IN_Z1) dzw = IN_Z1 - (wz - halfZw);
    if (wz + halfZw > IN_Z2) dzw = IN_Z2 - (wz + halfZw);
    if (Math.abs(dxw) < 1e-4 && Math.abs(dzw) < 1e-4) break;
    // 월드 이동량 → 부스 로컬 이동량 (역회전)
    const dlx = dxw * ccos - dzw * csin;
    const dlz = dxw * csin + dzw * ccos;
    cx += dlx; lz += dlz;
    // 부스 옆에 붙어 있게 유지(부스 몸체 안으로는 절대 못 들어간다)
    const minSide = cfg.w / 2 + roomHalf + 0.02;
    if (side > 0) cx = Math.max(cx, minSide); else cx = Math.min(cx, -minSide);
  }
  const g = new THREE.Group();
  g.position.set(cx, 0, lz);
  group.add(g);

  const c = side;                              // 바깥 방향 부호
  const half = bw / 2, halfD = bd / 2;
  // 창고 안쪽은 홀 조명이 안 들어와 새까매서 상자가 안 보였다 —
  //   벽 재질에 약한 자체 발광을 주고 천장에 발광 패널을 크게 깐다.
  const roomWall = M.marble.clone();
  roomWall.emissive = new THREE.Color(0xffeacb);
  roomWall.emissiveIntensity = 0.22;
  // 바깥 가벽
  addBox(g, 0.07, bh, bd, roomWall, c * half, bh / 2, 0);
  addBox(g, 0.11, 0.05, bd + 0.02, M.brassDim, c * half, bh - 0.03, 0, { receive: false });
  // 뒤 가벽
  addBox(g, bw, bh, 0.07, roomWall, 0, bh / 2, -halfD);
  // 부스 쪽 가벽
  addBox(g, 0.07, bh, bd, roomWall, -c * half, bh / 2, 0);
  // 앞면 가벽 — 출입구 1.24m 를 비운다 (예전 0.95m — 문폭이 좁아 상자를 들고 들어가다 벽에 끼었다)
  const DOOR_GAP = 1.24;
  addBox(g, bw - DOOR_GAP, bh, 0.07, M.marble, -c * (half - (bw - DOOR_GAP) / 2), bh / 2, halfD);
  addBox(g, bw - DOOR_GAP + 0.02, 0.05, 0.11, M.brassDim, -c * (half - (bw - DOOR_GAP) / 2), bh - 0.03, halfD, { receive: false });
  // 문 안쪽 가림벽은 없앴다 — 문으로 들어서면 상자가 보여야 집을 수 있다
  // 상단 캡
  addBox(g, bw + 0.02, 0.05, bd + 0.02, M.walnutLight, 0, bh, 0, { receive: false });

  // ── 스톡 랙 6칸 (뒤쪽 벽에 붙여)
  const rw = Math.min(R.w, bw - 0.18), rd = R.d, rh = R.h;
  const rg = new THREE.Group();
  rg.position.set(0, 0, -halfD + 0.30);
  g.add(rg);
  for (const sx of [-1, 1]) addBox(rg, 0.05, rh, rd, M.brassDim, sx * (rw / 2 - 0.03), rh / 2, 0, { receive: false });
  addBox(rg, rw, 0.06, rd + 0.02, M.brassDim, 0, rh - 0.03, 0, { receive: false });
  addBox(rg, rw, 0.05, rd + 0.02, M.brassDim, 0, 0.02, 0, { receive: false });
  addBox(rg, rw - 0.08, 0.05, 0.03, M.brassDim, 0, rh * 0.5, -rd / 2 + 0.02, { receive: false });
  const shelfYs = [0.24, 0.86, 1.48];
  for (const y of shelfYs) addBox(rg, rw - 0.06, 0.035, rd - 0.03, M.walnutLight, 0, y, 0, { receive: false });
  const stockSign = signPlane(rw * 0.8, 0.085, 'STOCK', null, { tone: 'dark', px: 512, glow: 0.1, serif: false });
  stockSign.position.set(0, rh + 0.06, 0.26);
  rg.add(stockSign);
  const rackZ = lz - halfD + 0.30;
  // 상자 자리 — 눈높이(위 칸)부터 채운다. 예전엔 맨 아래 칸(0.24m)부터 차서 어두운 바닥 쪽 상자가 안 보였다.
  //   높이는 선반 판 윗면에 딱 닿게(+0.02), 앞쪽으로 살짝 내밀어 문 앞에서도 보이게(rackZ+0.04).
  for (let r = shelfYs.length - 1; r >= 0; r--) {
    for (const sx of [-1, 1]) {
      rack.slots.push({ local: new THREE.Vector3(cx + sx * 0.27, shelfYs[r] + 0.02, rackZ + 0.04) });
    }
  }
  rack.group = rg;
  rack.shelfYs = shelfYs;

  // ── 출입구 쪽 STAFF 표식 + 조명
  const staff = signPlane(0.44, 0.12, 'STAFF', null, { tone: 'light', glow: 0.35, serif: false });
  staff.position.set(c * (half - 0.26), 1.62, halfD + 0.045);
  g.add(staff);
  // 창고 안은 발광 패널로 밝힌다 (포인트 라이트는 개수 부담이 커서 쓰지 않는다)
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(bw - 0.12, bd - 0.2), new THREE.MeshBasicMaterial({ color: 0xfff3dc }));
  glow.rotation.x = Math.PI / 2;
  glow.position.set(0, bh - 0.06, 0);
  g.add(glow);
  const glow2 = new THREE.Mesh(new THREE.PlaneGeometry(bw - 0.3, 0.9), new THREE.MeshBasicMaterial({ color: 0xffe9c8, transparent: true, opacity: 0.55, depthWrite: false }));
  glow2.position.set(0, 1.45, -halfD + 0.05);
  g.add(glow2);

  // ── 콜라이더 (가벽 4면 + 가림벽, 문은 열어 둔다)
  if (W) {
    const worldRect = (lx1, lx2, lz1, lz2) => {
      const yaw = group.rotation.y;
      const co = Math.cos(yaw), sn = Math.sin(yaw);
      const pts = [[lx1, lz1], [lx1, lz2], [lx2, lz1], [lx2, lz2]].map(([lx, lz]) => [
        group.position.x + lx * co + lz * sn,
        group.position.z - lx * sn + lz * co,
      ]);
      const xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]);
      return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    };
    const wall = (lx1, lx2, lz1, lz2) => {
      const [x1, x2, z1, z2] = worldRect(lx1, lx2, lz1, lz2);
      W.addCollider(x1, x2, z1, z2, { floor: cfg.floor || 0, tag: 'stock-wall' });
    };
    wall(cx + c * half - 0.035, cx + c * half + 0.035, lz - halfD, lz + halfD);
    wall(cx - half, cx + half, lz - halfD - 0.04, lz - halfD + 0.05);
    wall(cx - c * half - 0.035, cx - c * half + 0.035, -halfD, halfD);
    const fx1 = -c * half, fx2 = c * (half - DOOR_GAP);
    wall(cx + Math.min(fx1, fx2), cx + Math.max(fx1, fx2), halfD - 0.05, halfD + 0.05);
  }
  return rack;
}

function buildItemMeshSafe(p) {
  try { return buildItemMesh(p); } catch (e) { return new THREE.Group(); }
}

function makeMannequin(M, variant = 'tailored') {
  // 테일러드 토르소 마네킹 — 샴페인 골드 스틸 스탠드 + LatheGeometry(둥근 어깨·잘록한 허리·골반) + 재킷 라펠/벨트/스커트
  const g = new THREE.Group();
  const linen = new THREE.MeshStandardMaterial({ color: variant === 'gown' ? 0x2f3b34 : 0xe9dfcf, roughness: 0.74 });
  const clothM = new THREE.MeshStandardMaterial({ color: variant === 'gown' ? 0x5c3a5e : 0x6b5440, roughness: 0.82 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xd9bb82, metalness: 0.9, roughness: 0.24 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xc9a45c, metalness: 0.9, roughness: 0.22 });
  // 스틸 베이스 + 기둥
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.24, 0.035, 26), steel); base.position.y = 0.018; g.add(base);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.012, 6, 26), brass); ring.rotation.x = Math.PI / 2; ring.position.y = 0.036; g.add(ring);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.02, 0.82, 12), steel); pole.position.y = 0.44; g.add(pole);
  // 토르소 (Lathe — 아래에서 위 순서로 [반지름, y])
  const pts = [[0.175, 0.96], [0.215, 1.02], [0.212, 1.12], [0.17, 1.26], [0.152, 1.36], [0.168, 1.44], [0.215, 1.56], [0.236, 1.68], [0.224, 1.76], [0.16, 1.82], [0.062, 1.855]];
  const torso = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 30), linen);
  torso.scale.z = 0.68; g.add(torso);
  // 목 캡
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.06, 0.05, 16), brass); neck.position.y = 1.875; g.add(neck);
  // 스커트 플레어 (속이 빈 원뿔 껍질) — 허리에서 자연스럽게 퍼진다
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.155, variant === 'gown' ? 0.34 : 0.27, variant === 'gown' ? 0.92 : 0.62, 28, 1, true), clothM);
  skirt.scale.z = 0.78; skirt.position.y = variant === 'gown' ? 0.66 : 0.82; g.add(skirt);
  if (variant === 'gown') { const hem = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.012, 6, 28), brass); hem.rotation.x = Math.PI / 2; hem.scale.z = 0.78; hem.position.y = 0.2; g.add(hem); }
  // 재킷 라펠 2장 (앞쪽 +z)
  for (const sx of [-1, 1]) {
    const lap = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.34, 0.016), clothM);
    lap.position.set(sx * 0.062, 1.62, 0.168); lap.rotation.z = sx * 0.3; lap.rotation.x = -0.08; g.add(lap);
  }
  const placket = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.36, 0.014), clothM); placket.position.set(0, 1.5, 0.172); g.add(placket);
  // 벨트 + 버클
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.158, 0.158, 0.045, 24, 1, true), brass); belt.scale.z = 0.7; belt.position.y = 1.4; g.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.016), brass); buckle.position.set(0, 1.4, 0.118); g.add(buckle);
  // 어깨 캡 (매끈한 둥근 어깨 마감)
  for (const sx of [-1, 1]) { const sh = new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 10), linen); sh.scale.z = 0.7; sh.position.set(sx * 0.2, 1.765, 0); g.add(sh); }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  // 실사형 마네킹(드레스 폼) — 준비되면 기존 코드 마네킹을 숨기고 같은 자리·높이(1.9m)로 교체
  mountGLB(g, 'dress-form-mannequin', {
    position: [0, 0, 0], size: [0.6, 1.9, 0.6], mode: 'height', castShadow: true, receiveShadow: false,
    onApplied: () => { for (const c of g.children) if (c.isMesh) c.visible = false; },
  });
  return g;
}

/* ================= 푸드코트 ================= */
function buildFoodCourt(scene, W, M) {
  // 1F 뒤쪽(z<0)은 푸드코트를 걷어내고 오픈 아트리움 라운지로 쓴다 (푸드홀은 B1 전용)
  // 1F 뒤쪽은 명품관 북 갤러리가 들어가므로 라운지는 아트리움 동측 한 곳만 남긴다
  const groups = [[5.4, -4.2]];
  for (const [x, z] of groups) {
    const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
    const rug = plane(3.6, 2.4, M.carpet, { rx: -Math.PI / 2, receive: true });
    rug.position.y = 0.018; g.add(rug);
    // 라운지 소파 + 사이드 테이블 + 화분
    // 소파 — 좌석 몸통(2.2) 안쪽으로 팔걸이를 5cm 물려 붙이고(분리돼 보이던 문제) 하부 프레임으로 하나로 묶는다
    addBox(g, 2.26, 0.1, 0.9, M.walnut, 0, 0.06, -0.55);
    addBox(g, 2.2, 0.42, 0.85, M.cloth, 0, 0.3, -0.55);
    addBox(g, 2.2, 0.5, 0.22, M.cloth, 0, 0.72, -0.95);
    for (const sx of [-1, 1]) {
      addBox(g, 0.22, 0.58, 0.9, M.cloth, sx * 1.03, 0.42, -0.55);
      addBox(g, 0.4, 0.1, 0.88, M.cloth, sx * 0.82, 0.66, -0.55, { receive: false });   // 좌석 쿠션(팔걸이에 맞닿게)
    }
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 20), M.marble);
    top.position.set(0, 0.46, 0.55); top.castShadow = true; g.add(top);
    addBox(g, 0.09, 0.44, 0.09, M.brassDim, 0, 0.22, 0.55, { receive: false });
    const pl = makePlant(M, 1.45); pl.position.set(1.55, 0, 0.5); g.add(pl);
    W.addCollider(x - 1.15, x + 1.15, z - 1.0, z - 0.1, { floor: 0, tag: 'bench' });
    W.addCollider(x + 1.25, x + 1.85, z + 0.2, z + 0.8, { floor: 0, tag: 'planter' });
    W.addCollider(x - 0.48, x + 0.48, z + 0.07, z + 1.03, { floor: 0, tag: 'table' });
    contactShadow(scene, 2.6, 2.0, x, z - 0.6, 0.28);
  }
  // 아트리움 라운지 — 소파 앞에 두는 안내 스탠드(대리석 받침 + 황동 기둥 + 불투명 명판)
  const stand = new THREE.Group();
  stand.position.set(3.95, 0, -4.25);
  stand.rotation.y = -Math.PI / 2;
  scene.add(stand);
  addBox(stand, 0.62, 0.07, 0.42, M.marblePlain, 0, 0.035, 0, { receive: true });
  addBox(stand, 0.5, 0.03, 0.32, M.brass, 0, 0.075, 0, { receive: false });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 1.32, 10), M.brassDim);
  post.position.y = 0.74; stand.add(post);
  addBox(stand, 1.02, 0.46, 0.05, M.walnut, 0, 1.54, 0.03, { receive: false });
  addBox(stand, 1.06, 0.05, 0.07, M.brass, 0, 1.78, 0.03, { receive: false });
  addBox(stand, 1.06, 0.05, 0.07, M.brass, 0, 1.30, 0.03, { receive: false });
  const st = signPlane(0.96, 0.4, 'LOUNGE', 'REST AREA', { tone: 'light', px: 512, glow: 0.45 });
  st.position.set(0, 1.54, 0.061);
  stand.add(st);
  W.addCollider(3.68, 4.22, -4.48, -4.02, { floor: 0, tag: 'sign-stand' });
}

/* ================= 샹들리에 · CCTV 모델 ================= */
/* 2단 황동 링 + 크리스탈 드롭 + 촛불 전구 — 예전엔 천장에 금색 링 하나뿐이었다.
   천장(y=0)에 매달린 기준으로 아래로 약 0.75m 내려온다. */
function makeChandelierMesh(M) {
  const g = new THREE.Group();
  const brass = M.brass;
  const brassDim = M.brassDim;
  // 천장 고정 원판 + 체인
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.06, 20), brassDim);
  plate.position.y = -0.03; g.add(plate);
  for (let i = 0; i < 3; i++) {
    const link = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.011, 6, 10), brass);
    link.rotation.x = i % 2 ? Math.PI / 2 : 0;
    link.position.y = -0.09 - i * 0.06; g.add(link);
  }
  // 중앙 샤프트
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.038, 0.30, 12), brass);
  stem.position.y = -0.34; g.add(stem);
  // 1단(큰) · 2단(작은) 황동 링
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.032, 10, 40), brass);
  ring1.rotation.x = Math.PI / 2; ring1.position.y = -0.49; g.add(ring1);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.40, 0.026, 10, 32), brass);
  ring2.rotation.x = Math.PI / 2; ring2.position.y = -0.70; g.add(ring2);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), brass);
  cap.position.y = -0.76; g.add(cap);
  // 링 연결 살대
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.46, 6), brassDim);
    arm.position.set(Math.cos(a) * 0.30, -0.60, Math.sin(a) * 0.30);
    arm.rotation.z = Math.cos(a) * 0.62; arm.rotation.x = -Math.sin(a) * 0.62;
    g.add(arm);
  }
  // 크리스탈 드롭 — 링 아래로 늘어지는 유리 기둥
  const crystal = new THREE.MeshStandardMaterial({ color: 0xf2f6ff, roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.82, emissive: 0xcfe2ff, emissiveIntensity: 0.35 });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const r = 0.60;
    const len = 0.16 + (i % 3) * 0.07;
    const drop = new THREE.Mesh(new THREE.OctahedronGeometry(0.026, 0), crystal);
    drop.scale.set(1, len / 0.026 * 0.5, 1);
    drop.position.set(Math.cos(a) * r, -0.52 - len * 0.5, Math.sin(a) * r);
    g.add(drop);
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), crystal);
    bead.position.set(Math.cos(a) * r, -0.50, Math.sin(a) * r);
    g.add(bead);
  }
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.15;
    const drop = new THREE.Mesh(new THREE.OctahedronGeometry(0.02, 0), crystal);
    drop.scale.set(1, 3.2, 1);
    drop.position.set(Math.cos(a) * 0.38, -0.76, Math.sin(a) * 0.38);
    g.add(drop);
  }
  // 촛불형 전구 — 1단 링 위에 12개
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff0cc });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const x = Math.cos(a) * 0.62, z = Math.sin(a) * 0.62;
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.022, 0.05, 10), brass);
    cup.position.set(x, -0.46, z); g.add(cup);
    const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.09, 8), new THREE.MeshStandardMaterial({ color: 0xfdf6e8, roughness: 0.6 }));
    candle.position.set(x, -0.40, z); g.add(candle);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), bulbMat);
    bulb.position.set(x, -0.345, z); g.add(bulb);
  }
  // 은은한 중심 발광
  const halo = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffe6b8, transparent: true, opacity: 0.30, depthWrite: false }));
  halo.position.y = -0.5; g.add(halo);
  const l = new THREE.PointLight(0xffdca0, 12, 8, 2);
  l.position.y = -0.55; g.add(l);
  return g;
}

/* L자 브래킷 + 각도 꺾인 바디 + 렌즈 경통 + 빨간 녹화 LED — '볼트'처럼 보이던 CCTV 교체.
   벽/기둥 상단(y=0)에 붙는 기준으로 +z 를 바라본다. */
function makeCctvMesh(M) {
  const g = new THREE.Group();
  const dark = M.charcoal || M.black;
  const metal = new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 0.85, roughness: 0.3 });
  // 벽면 고정판 + L자 브래킷
  addBox(g, 0.1, 0.14, 0.03, metal, 0, 0, 0.015, { receive: false });
  addBox(g, 0.035, 0.035, 0.22, metal, 0, -0.01, 0.13, { receive: false });
  addBox(g, 0.08, 0.05, 0.06, dark, 0, -0.045, 0.24, { receive: false });
  // 카메라 바디 (아래로 18° 꺾임)
  const body = new THREE.Group();
  body.position.set(0, -0.085, 0.26);
  body.rotation.x = 0.32;
  g.add(body);
  addBox(body, 0.12, 0.115, 0.26, new THREE.MeshStandardMaterial({ color: 0xe6e4de, roughness: 0.55, metalness: 0.15 }), 0, 0, 0.10, { receive: false });
  addBox(body, 0.125, 0.02, 0.2, metal, 0, 0.062, 0.10, { receive: false });   // 상단 후드
  // 렌즈 경통 + 유리
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.1, 14), dark);
  barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.005, 0.26); body.add(barrel);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.042, 16), new THREE.MeshStandardMaterial({ color: 0x0a1622, roughness: 0.06, metalness: 0.5, emissive: 0x14314a, emissiveIntensity: 0.5 }));
  lens.position.set(0, 0.005, 0.312); body.add(lens);
  const ringLens = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.007, 6, 18), metal);
  ringLens.position.set(0, 0.005, 0.309); body.add(ringLens);
  // 빨간 녹화 LED + 점멸
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2e20 }));
  led.position.set(-0.045, 0.03, 0.235); body.add(led);
  const ledGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: (typeof TEX !== 'undefined' && TEX.glowTex) ? TEX.glowTex() : null, color: 0xff4030, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  ledGlow.scale.set(0.16, 0.16, 1);
  ledGlow.position.set(-0.045, 0.03, 0.24); body.add(ledGlow);
  // 케이블
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 6), dark);
  cable.position.set(0.04, -0.03, 0.05); cable.rotation.x = 0.5; g.add(cable);
  g.userData.led = led;
  g.userData.ledGlow = ledGlow;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  return g;
}

function makePlant(M, scale = 1) {
  const g = new THREE.Group();
  // (Phase A 성능) 화분·잎은 장식 소품 — 그림자 캐스터를 만들지 않는다
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.5, 16), new THREE.MeshStandardMaterial({ color: 0x8a7a66, roughness: 0.8 }));
  pot.position.y = 0.25; pot.castShadow = false; g.add(pot);
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.05, 16), M.soil);
  soil.position.y = 0.5; g.add(soil);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.7, 8), new THREE.MeshStandardMaterial({ color: 0x4a3624, roughness: 0.9 }));
  trunk.position.y = 0.82; g.add(trunk);
  for (let i = 0; i < 9; i++) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), M.leaf);
    const a = (i / 9) * Math.PI * 2;
    leaf.position.set(Math.cos(a) * 0.2, 1.05 + Math.sin(i * 1.7) * 0.22, Math.sin(a) * 0.2);
    leaf.scale.set(1, 0.6, 0.8); leaf.castShadow = false;
    g.add(leaf);
  }
  g.scale.setScalar(scale);
  return g;
}

/* ================= 2F ================= */
function buildFloor2(scene, W, M) {
  const F = L.floor;
  // 2F 라운지 (소파 · 테이블 · 러그)
  const lx = 5.6, lz = -5.0;
  // 러그가 검은 판처럼 보이던 문제 — 밝은 웜그레이 톤으로 (제보 28 '우측 검은 바')
  const rug = plane(5.0, 3.6, new THREE.MeshStandardMaterial({ color: 0x9b8a76, roughness: 0.98 }), { rx: -Math.PI / 2, receive: true });
  rug.position.set(lx, F.h1 + 0.035, lz); scene.add(rug);
  const sofa = new THREE.Group(); sofa.position.set(lx, F.h1, lz + 1.1); sofa.rotation.y = Math.PI; scene.add(sofa);
  // 2F 라운지 소파 — 좌판(쿠션)이 북쪽 커피 테이블(lz-0.1)을 바라보고 등받이가 바깥(남)을 향하게 180° 돌렸다(지윤 님 제보).
  // 2026-12-20: 코드 블록 소파 → 실사형 GLB(beige-three-seat-sofa) 교체. 콜라이더·위치·회전은 그대로,
  //   GLB 로딩 전/실패 시엔 아래 코드 소파(sofaCode)가 폴백으로 남는다. 바닥은 그룹 y=F.h1 에 맞춰 정렬.
  const sofaCode = new THREE.Group(); sofa.add(sofaCode);
  addBox(sofaCode, 2.4, 0.36, 0.95, M.walnut, 0, 0.18, 0);                      // 베이스(바닥까지)
  addBox(sofaCode, 2.36, 0.12, 0.9, M.cloth, 0, 0.42, 0);                       // 좌판 프레임
  for (const s of [-1, 1]) addBox(sofaCode, 0.22, 0.62, 0.95, M.cloth, s * 1.06, 0.5, 0);   // 팔걸이(몸통 안쪽으로 5cm 물려 결합)
  addBox(sofaCode, 2.4, 0.62, 0.2, M.cloth, 0, 0.72, -0.38);                    // 등받이
  // 쿠션 3개 — 틈 없이 맞대어 깐다
  for (let i = 0; i < 3; i++) addBox(sofaCode, 0.728, 0.16, 0.84, M.ivory, -0.732 + i * 0.732, 0.55, 0.02, { receive: false });
  // 등쿠션 3개
  for (let i = 0; i < 3; i++) addBox(sofaCode, 0.7, 0.42, 0.16, M.ivory, -0.73 + i * 0.73, 0.82, -0.24, { receive: false });
  mountGLB(sofa, 'beige-three-seat-sofa', {
    position: [0, 0, 0], size: [2.4, 0.94, 0.98], mode: 'stretch', castShadow: true, receiveShadow: true, shadowMaxTris: 20000,
    onApplied: () => { sofaCode.visible = false; },
  });
  W.addCollider(lx - 1.25, lx + 1.25, lz + 0.62, lz + 1.58, { floor: 1, tag: 'sofa' });
  const table = new THREE.Group(); table.position.set(lx, F.h1, lz - 0.1); scene.add(table);
  addBox(table, 1.3, 0.06, 0.7, M.walnutLight, 0, 0.42, 0);
  // 다리를 상판 안쪽(8cm 이상 여유)에 확실히 물리고, 상판 밑 프레임(apron)으로 다리와 상판을 이어 준다
  for (const [dx, dz] of [[-0.54, -0.25], [0.54, -0.25], [-0.54, 0.25], [0.54, 0.25]]) addBox(table, 0.05, 0.39, 0.05, M.darkMetal, dx, 0.195, dz, { receive: false });
  for (const dz of [-0.25, 0.25]) addBox(table, 1.12, 0.05, 0.05, M.walnut, 0, 0.365, dz, { receive: false });
  for (const dx of [-0.54, 0.54]) addBox(table, 0.05, 0.05, 0.54, M.walnut, dx, 0.365, 0, { receive: false });
  W.addCollider(lx - 0.7, lx + 0.7, lz - 0.4, lz + 0.2, { floor: 1, tag: 'table' });
  // MODE M 진열대 정면을 가리던 화분은 빼고, 통로를 비키는 동쪽 구석에만 둔다
  for (const [x, z] of [[12.0, -12.6]]) {
    const p = makePlant(M, 1.5); p.position.set(x, F.h1, z); scene.add(p);
    W.addCollider(x - 0.42, x + 0.42, z - 0.42, z + 0.42, { floor: 1, tag: 'plant' });
  }
  // 실사형 1차: 2F 라운지 피팅 코너 — 옷 행거 · 전신 거울 · 드레싱 테이블 · 마네킹 (디자인 좌표, content 그룹이 ×1.35 확장)
  {
    const rack = new THREE.Group(); rack.position.set(8.60, F.h1, -4.10); rack.rotation.y = -Math.PI / 2; scene.add(rack);
    mountGLB(rack, 'grab3d-clothes-rack', { position: [0, 0, 0], size: [1.2, 1.66, 0.6], mode: 'height', castShadow: true, receiveShadow: false, shadowMaxTris: 20000 });
    W.addCollider(8.34, 8.86, -4.72, -3.50, { floor: 1, tag: 'lounge-rack' });
    const flm = new THREE.Group(); flm.position.set(8.60, F.h1, -5.60); flm.rotation.y = -Math.PI / 2 + 0.2; scene.add(flm);
    mountGLB(flm, 'full-length-floor-mirror', { position: [0, 0, 0], size: [0.7, 1.85, 0.6], mode: 'height', castShadow: true, receiveShadow: false, shadowMaxTris: 20000 });
    W.addCollider(8.24, 8.96, -5.96, -5.24, { floor: 1, tag: 'lounge-mirror' });
    const van = new THREE.Group(); van.position.set(9.35, F.h1, -7.20); van.rotation.y = -Math.PI / 2; scene.add(van);
    mountGLB(van, 'dressing-table-mirror', { position: [0, 0, 0], size: [0.85, 1.62, 0.8], mode: 'height', castShadow: true, receiveShadow: false, shadowMaxTris: 20000 });
    W.addCollider(8.96, 9.74, -7.62, -6.78, { floor: 1, tag: 'lounge-vanity' });
    const man = new THREE.Group(); man.position.set(8.15, F.h1, -2.95); man.rotation.y = 0.75; scene.add(man);
    const mane = makeMannequin(M); mane.scale.setScalar(0.98); man.add(mane);
    W.addCollider(7.85, 8.45, -3.25, -2.65, { floor: 1, tag: 'lounge-mannequin' });
  }
  // 2F 안내판
  const s2 = signPlane(3.2, 0.7, 'FASHION HALL', '2F · FASHION OBJECTS', { tone: 'dark', glow: 0.3 });
  s2.position.set(8.6, 6.4, -12.5);
  scene.add(s2);
}

/* ================= (직원휴게실 제거) ================= */
// 지윤 님 요청: 3D 매장의 직원휴게실을 없앴다. 직원 피로 회복 동선은 로비 벤치 자리로 옮긴다.
function staffRestSpot() {
  return { seat: { x: -14.3, z: 18.6, yaw: 0 }, idle: { x: -14.3, z: 17.6 } };
}

/* ================= 자유 소품 · CCTV 팩토리 (심즈식 배치용) ================= */
// game.js 의 자유 배치 모드가 프리뷰·실물 모두 이 팩토리를 쓴다.
function makePropFactory(scene, W, M) {
  const cctvMesh = () => makeCctvMesh(M);
  const builders = {
    cctv: cctvMesh,
    plant: () => makePlant(M, 1.15),
    tree: () => {
      const g = new THREE.Group();
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.28, 0.5, 16), M.stoneTop);
      pot.position.y = 0.25; g.add(pot);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.0, 8), new THREE.MeshStandardMaterial({ color: 0x4a3624, roughness: 0.9 }));
      trunk.position.y = 1.0; g.add(trunk);
      for (let i = 0; i < 3; i++) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.42 - i * 0.07, 12, 9), M.leaf);
        b.position.set(0, 1.45 + i * 0.36, 0); b.scale.set(1, 0.86, 1); g.add(b);
      }
      return g;
    },
    lamp: () => {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.05, 16), M.brassDim);
      base.position.y = 0.03; g.add(base);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.45, 10), M.brass);
      pole.position.y = 0.75; g.add(pole);
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.26, 0.3, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0xf6ecd8, emissive: 0xffdcae, emissiveIntensity: 0.9, roughness: 0.7, side: THREE.DoubleSide }));
      shade.position.y = 1.55; g.add(shade);
      const l = new THREE.PointLight(0xffdcae, 2.4, 3.6, 2);
      l.position.y = 1.45; g.add(l);
      return g;
    },
    bench: () => {
      const g = new THREE.Group();
      addBox(g, 1.4, 0.1, 0.5, M.walnut, 0, 0.42, 0);
      addBox(g, 1.32, 0.08, 0.44, M.ivory, 0, 0.5, 0, { receive: false });
      for (const s2 of [-1, 1]) addBox(g, 0.08, 0.32, 0.42, M.brassDim, s2 * 0.6, 0.17, 0, { receive: false });
      return g;
    },
    sofa: () => {
      const g = new THREE.Group();
      addBox(g, 1.75, 0.4, 0.82, M.cloth, 0, 0.3, 0);
      addBox(g, 1.75, 0.5, 0.18, M.cloth, 0, 0.6, -0.32);
      for (const s2 of [-1, 1]) addBox(g, 0.18, 0.44, 0.8, M.cloth, s2 * 0.8, 0.5, 0);
      for (let i = 0; i < 2; i++) addBox(g, 0.7, 0.12, 0.7, M.ivory, -0.35 + i * 0.7, 0.5, 0, { receive: false });
      return g;
    },
    rug: () => {
      const g = new THREE.Group();
      const p = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.4), new THREE.MeshStandardMaterial({ map: TEX.carpetTex(), color: 0xc9b79a, roughness: 0.95 }));
      p.rotation.x = -Math.PI / 2; p.position.y = 0.012; g.add(p);
      return g;
    },
    vase: () => {
      const g = new THREE.Group();
      const v = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.19, 0.42, 18), new THREE.MeshStandardMaterial({ color: 0xe8ddc8, roughness: 0.35, metalness: 0.1 }));
      v.position.y = 0.21; g.add(v);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.12, 14), new THREE.MeshStandardMaterial({ color: 0xe8ddc8, roughness: 0.35 }));
      neck.position.y = 0.47; g.add(neck);
      for (let i = 0; i < 5; i++) {
        const st = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.5, 5), M.leaf);
        st.position.set(Math.cos(i * 1.3) * 0.05, 0.72, Math.sin(i * 1.3) * 0.05);
        st.rotation.z = Math.cos(i * 1.3) * 0.22; g.add(st);
      }
      return g;
    },
    chandelier: () => makeChandelierMesh(M),
    /* Phase C — VIP 보상 해금 특별 장식 3종 */
    vipChandelier: () => {
      const g = makeChandelierMesh(M);
      g.scale.setScalar(1.28);
      const gold = new THREE.MeshStandardMaterial({ color: 0xf3d27a, metalness: 0.95, roughness: 0.16, emissive: 0xffcf70, emissiveIntensity: 0.85 });
      const crown = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.04, 12, 36), gold);
      crown.rotation.x = Math.PI / 2; crown.position.y = -0.86; g.add(crown);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.05, 0), gold);
        star.position.set(Math.cos(a) * 0.34, -0.86, Math.sin(a) * 0.34);
        g.add(star);
      }
      const drop = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), gold);
      drop.scale.set(1, 1.7, 1); drop.position.y = -1.02; g.add(drop);
      return g;
    },
    goldPlanter: () => {
      const g = new THREE.Group();
      const gold = new THREE.MeshStandardMaterial({ color: 0xe6c168, metalness: 0.92, roughness: 0.22 });
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.22, 0.62, 20), gold);
      pot.position.y = 0.31; g.add(pot);
      for (const yy of [0.3, 0.6]) {
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.285 - (yy > 0.4 ? 0.025 : 0), 0.022, 8, 26), M.brass);
        band.rotation.x = Math.PI / 2; band.position.y = yy; g.add(band);
      }
      const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.05, 18), M.soil);
      soil.position.y = 0.62; g.add(soil);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 0.72, 8), new THREE.MeshStandardMaterial({ color: 0x4a3624, roughness: 0.9 }));
      trunk.position.y = 0.98; g.add(trunk);
      for (let i = 0; i < 10; i++) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), M.leaf);
        const a = (i / 10) * Math.PI * 2;
        leaf.position.set(Math.cos(a) * 0.21, 1.2 + Math.sin(i * 1.7) * 0.24, Math.sin(a) * 0.21);
        leaf.scale.set(1, 0.6, 0.8); leaf.castShadow = false;
        g.add(leaf);
      }
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.4;
        const berry = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), gold);
        berry.position.set(Math.cos(a) * 0.26, 1.38 + (i % 2) * 0.12, Math.sin(a) * 0.26);
        g.add(berry);
      }
      return g;
    },
    banner: () => {
      const g = new THREE.Group();
      addBox(g, 1.6, 0.05, 0.05, M.brass, 0, -0.05, 0, { cast: false, receive: false });
      for (const sx of [-1, 1]) addBox(g, 0.018, 0.16, 0.018, M.brassDim, sx * 0.68, -0.13, 0, { cast: false, receive: false });
      const tex = TEX.signTexAspect('VIP DAY', 'GRAND REWARD · CELEBRATION', 1.5, { tone: 'light', px: 512, glow: 0.4 });
      const mat = signMat(tex, 0.42);
      const p = plane(1.5, 1.0, mat, { receive: false });
      p.position.set(0, -0.71, 0);
      g.add(p);
      addBox(g, 1.56, 0.05, 0.05, M.brass, 0, -1.23, 0, { cast: false, receive: false });
      return g;
    },
    stand: () => {
      const g = new THREE.Group();
      addBox(g, 0.7, 1.5, 0.07, M.stoneTop, 0, 0.78, 0);
      const p = signPlane(0.6, 1.2, 'SALE', 'SEASON OFFER', { tone: 'dark', px: 512, glow: 0.2 });
      p.position.set(0, 0.82, 0.045); g.add(p);
      addBox(g, 0.74, 0.05, 0.34, M.brassDim, 0, 0.03, 0.12, { receive: false });
      return g;
    },
  };
  return (kind) => {
    const fn = builders[kind] || builders.plant;
    const g = fn();
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  };
}

/* ================= 팝업존 ================= */
/* ================= 꾸미기 · CCTV ================= */
function buildDecorSlots(scene, W, M) {
  for (const d of DECOR) {
    // 1F↔B1 에스컬레이터 웰 개구부(B1_HOLES) 안에 걸리는 꾸미기 자리는 뺀다(d37: 양쪽 웰)
    if (d.kind === 'plant' && B1_HOLES.some((h) => d.x > h.x1 - 0.7 && d.x < h.x2 + 0.7 && d.z > h.z1 - 0.7 && d.z < h.z2 + 0.7)) continue;
    const g = new THREE.Group();
    g.position.set(d.x, d.y, d.z);
    scene.add(g);
    g.visible = false;
    let collider = null;
    if (d.kind === 'chandelier') {
      const ch = makeChandelierMesh(M);
      ch.scale.setScalar(1.15);
      g.add(ch);
    } else if (d.kind === 'plant') {
      const p = makePlant(M, 1.55); g.add(p);
      collider = W.addCollider(d.x - 0.42, d.x + 0.42, d.z - 0.42, d.z + 0.42, { floor: 0, tag: 'decor', active: false });
    } else if (d.kind === 'signboard') {
      // 안내 토템 — 대리석 기둥에 진한 브론즈 레터링 (검정 판 대신)
      addBox(g, 0.9, 1.6, 0.08, M.deepGreen, 0, 0.8, 0);
      addBox(g, 0.94, 0.05, 0.1, M.brass, 0, 1.61, 0, { receive: false });
      const p = signPlane(0.8, 1.4, 'DIRECTORY', 'B2 PARKING\nB1 FOOD HALL\n1F BEAUTY\n2F FASHION\n3F LIVING\n4F CULTURE\n5F CINEMA', { tone: 'light', px: 1024, glow: 0.4, align: 'center', mesh: { } });
      p.position.set(0, 0.85, 0.05); g.add(p);
      const p2 = p.clone(); p2.rotation.y = Math.PI; p2.position.z = -0.05; g.add(p2);
      collider = W.addCollider(d.x - 0.5, d.x + 0.5, d.z - 0.14, d.z + 0.14, { floor: 0, tag: 'decor', active: false });
    } else if (d.kind === 'mannequin') {
      const manne = makeMannequin(M); manne.scale.setScalar(1.05); g.add(manne);
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.12, 18), M.brassDim);
      pod.position.y = 0.06; g.add(pod);
      collider = W.addCollider(d.x - 0.36, d.x + 0.36, d.z - 0.36, d.z + 0.36, { floor: 0, tag: 'decor', active: false });
    }
    W.decorSlots.push({ ...d, group: g, collider, installed: false });
  }
}

/* ================= Phase C — 타임세일 배너 (세일 중에만 표시) ================= */
function buildSaleBanners(scene, W, M) {
  const g = new THREE.Group();
  g.name = 'sale-banners';
  g.visible = false;
  scene.add(g);
  const tex = TEX.saleBannerTex();
  const mat = signMat(tex, 0.42);
  W.saleBannerMat = mat;
  // 1F 2층 슬래브(4.0m) 아래에 현수하는 홍보 배너 — 2:1 비율(512×256)
  const spots = [
    { x: 0, y: 3.30, z: 17.0, w: 2.8, h: 1.4 },     // 정문 로비 — 들어오는 손님 정면
    { x: -0.9, y: 3.25, z: 7.6, w: 2.6, h: 1.3 },   // 1F 중앙 아트리움 복도
    { x: -0.9, y: 3.25, z: 0.9, w: 2.4, h: 1.2 },   // 1F 푸드코트 가는 길목
  ];
  for (const s of spots) {
    const p = plane(s.w, s.h, mat, { receive: false });
    p.position.set(s.x, s.y, s.z);
    g.add(p);
    // 뒷면용 한 장 더 — 실내에서 올려다보는 쪽(반대 방향)에서도 글자가 거울처럼 뒤집히지 않는다
    const pb = plane(s.w, s.h, mat, { receive: false });
    pb.rotation.y = Math.PI;
    pb.position.set(s.x, s.y, s.z - 0.006);
    g.add(pb);
    addBox(g, s.w + 0.14, 0.055, 0.055, M.brass, s.x, s.y + s.h / 2 + 0.035, s.z, { cast: false, receive: false });
    addBox(g, s.w + 0.14, 0.055, 0.055, M.brass, s.x, s.y - s.h / 2 - 0.035, s.z, { cast: false, receive: false });
    const top = s.y + s.h / 2 + 0.06;
    const rodH = Math.max(0.08, 4.0 - top);
    for (const sx of [-1, 1]) addBox(g, 0.018, rodH, 0.018, M.brassDim, s.x + sx * (s.w / 2 - 0.16), top + rodH / 2, s.z, { cast: false, receive: false });
  }
  W.saleGroup = g;
}

function buildPopup(scene, W, M) {
  const S = POPUP_SPOT;
  const g = new THREE.Group();
  g.position.set(S.x, 0, S.z);
  scene.add(g);
  g.visible = false;
  // 단상
  addBox(g, S.w + 0.2, 0.12, S.d + 0.2, M.walnut, 0, 0.06, 0);
  addBox(g, S.w + 0.24, 0.03, S.d + 0.24, M.brass, 0, 0.125, 0, { receive: false });
  // 배면 패널 — 검정 판 대신 밝은 대리석 벽
  addBox(g, S.w, 2.5, 0.14, M.marble, 0, 1.35, S.d / 2 - 0.07);
  addBox(g, S.w + 0.06, 0.04, 0.18, M.brassDim, 0, 2.6, S.d / 2 - 0.07, { receive: false });
  const popupAspect = (S.w * 0.92) / 1.5;
  const signTex = TEX.signTexAspect('POP-UP', 'LIMITED BRANDS', popupAspect, { tone: 'dark', glow: 0.2 });
  const signMat2 = signMat(signTex, 0.3);
  const sign = plane(S.w * 0.92, 1.5, signMat2, { receive: false });
  sign.position.set(0, 1.7, S.d / 2 - 0.16);
  sign.rotation.y = Math.PI;
  g.add(sign);
  W.popup = { group: g, signMat: signMat2, aspect: popupAspect, collider: null, open: false };
  // 카운터
  addBox(g, S.w, 0.9, 0.5, M.cream, 0, 0.57, -S.d / 2 + 0.3);
  addBox(g, S.w + 0.04, 0.05, 0.56, M.brass, 0, 1.04, -S.d / 2 + 0.3, { receive: false });
  // 진열 기둥(스탠드) + 상단 소품 — 박스가 기둥 윗면 중앙에 안착하도록 로컬 좌표를 맞춘다(허공 부유 제거)
  const cols = ['#d98a9a', '#e8c98a', '#8ab0c8', '#b0d0a0'];
  const standZ = S.d * 0.12;
  for (let i = 0; i < 2; i++) {
    const sx = -S.w * 0.28 + i * S.w * 0.56;
    addBox(g, 0.52, 0.92, 0.5, M.ivory, sx, 0.58, standZ, { receive: false });
    addBox(g, 0.46, 0.06, 0.44, M.brass, sx, 1.07, standZ, { receive: false });
    // 기둥 윗면(1.10) 위에 소형 패키지 2개씩 나란히 안착
    for (let k = 0; k < 2; k++) {
      const b = addBox(g, 0.17, 0.16, 0.17, new THREE.MeshStandardMaterial({ color: cols[(i * 2 + k) % 4], roughness: 0.6 }), sx + (k ? 0.1 : -0.1), 1.10 + 0.08, standZ, { receive: false });
      b.rotation.y = 0.18 * (k ? 1 : -1);
    }
    // 작은 디저트 돔 1개
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), new THREE.MeshStandardMaterial({ color: '#fbf4ec', roughness: 0.45, transparent: true, opacity: 0.85 }));
    dome.position.set(sx, 1.10 + 0.075, standZ + 0.16); g.add(dome);
  }
  // 후광 스트립
  addBox(g, S.w * 0.9, 0.05, 0.06, M.cove, 0, 2.55, -S.d / 2 + 0.4, { cast: false, receive: false });
  // 매다는 사인 — 천장에서 내려오는 얇은 아크릴 블레이드
  const hang = signPlane(1.8, 0.4, 'POP-UP ZONE', 'LIMITED TIME', { tone: 'light', plate: true, glow: 0.6 });
  hang.position.set(S.x, 2.95, S.z - 0.2);
  hang.rotation.y = Math.PI;
  scene.add(hang);
  // 바닥 표시
  const deco = plane(S.w + 1.2, 0.5, new THREE.MeshStandardMaterial({ color: 0xc9a45c, transparent: true, opacity: 0.25 }), { rx: -Math.PI / 2, receive: false });
  deco.position.set(S.x, 0.018, S.z - S.d / 2 - 0.5);
  scene.add(deco);
  W.popup.collider = W.addCollider(S.x - S.w / 2 - 0.08, S.x + S.w / 2 + 0.08, S.z - S.d / 2 - 0.08, S.z + S.d / 2 + 0.08, { floor: 0, tag: 'popup', active: false });
}

function buildCCTVSpots(scene, W, M) {
  for (const c of CCTV_SPOTS) {
    const g = new THREE.Group();
    g.position.set(c.x, c.y, c.z);
    g.rotation.y = c.yaw;
    scene.add(g);
    g.visible = false;
    const cam = makeCctvMesh(M);
    cam.position.set(0, 0.1, 0.02);
    g.add(cam);
    const led = cam.userData.led;
    W.cctvs.push({ ...c, group: g, led, cam, active: false });
  }
}

/* ================= 입구 · 외부 ================= */
function buildEntrance(scene, W, M) {
  const F = L.floor, d = L.door;
  // 유리 커튼월 (입구 좌우)
  for (const [x1, x2] of [[F.x1, d.x1], [d.x2, F.x2]]) {
    const w = x2 - x1, cx = (x1 + x2) / 2;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(w, 3.2, 0.05), M.glass);
    glass.position.set(cx, 2.0, F.z2); scene.add(glass);
    // Phase A — 입구 쇼윈도: 딥그린 몰리언 + 골드 캡(브랜드 간판과 겹치지 않는 공용 창틀만)
    const nMol = Math.round(w / 2.2);
    for (let i = 0; i <= nMol; i++) {
      const mx = x1 + (w / nMol) * i;
      addBox(scene, 0.14, 3.3, 0.16, M.deepGreen, mx, 2.0, F.z2, { receive: false });
      addBox(scene, 0.05, 3.3, 0.18, M.brass, mx, 2.0, F.z2, { receive: false });
    }
    addBox(scene, w, 0.5, 0.16, M.deepGreen, cx, 0.68, F.z2, { receive: false });
    addBox(scene, w, 0.08, 0.2, M.brass, cx, 0.96, F.z2, { receive: false });
    addBox(scene, w, 0.12, 0.16, M.deepGreen, cx, 3.6, F.z2, { receive: false });
    addBox(scene, w, 0.05, 0.18, M.brass, cx, 3.67, F.z2, { receive: false });
  }
  // 자동문
  W.autoDoor = { open: 0, panels: [] };
  const PANEL_W = 1.90;
  const mkDoor = (x, dir) => {
    const g = new THREE.Group();
    const glass = new THREE.Mesh(new THREE.BoxGeometry(PANEL_W - 0.16, 2.66, 0.05), M.glass);
    glass.position.set(0, 2.05, 0); g.add(glass);
    // 뚜렷한 딥그린 문틀 + 황금 트림 — 유리벽과 구분되는 자동문 문짝
    for (const s of [-1, 1]) {
      addBox(g, 0.13, 3.55, 0.11, M.deepGreen, s * (PANEL_W / 2 - 0.065), 1.86, 0, { receive: false });
      addBox(g, 0.035, 3.45, 0.12, M.brass, s * (PANEL_W / 2 - 0.065), 1.86, 0.01, { receive: false });
    }
    addBox(g, PANEL_W, 0.16, 0.12, M.deepGreen, 0, 3.55, 0, { receive: false });
    addBox(g, PANEL_W, 0.04, 0.13, M.brass, 0, 3.46, 0.01, { receive: false });
    // 하단 킥 패널(딥그린) + 황금 띠 — 문짝이 한눈에 보이게
    addBox(g, PANEL_W - 0.24, 0.62, 0.1, M.deepGreen, 0, 0.45, 0, { receive: false });
    addBox(g, PANEL_W - 0.24, 0.04, 0.115, M.brass, 0, 0.78, 0.005, { receive: false });
    addBox(g, PANEL_W, 0.1, 0.12, M.deepGreen, 0, 0.12, 0, { receive: false });
    // 중앙 미팅 스타일 — 문짝 가운데 세로 띠
    addBox(g, 0.05, 2.66, 0.06, M.deepGreen, 0, 2.05, 0, { receive: false });
    // 골드 손잡이 (양쪽면)
    for (const sz of [0.09, -0.09]) addBox(g, 0.04, 1.0, 0.04, M.brass, dir * (PANEL_W / 2 - 0.26), 1.45, sz, { receive: false });
    for (const sz of [0.09, -0.09]) for (const yy of [0.98, 1.92]) addBox(g, 0.05, 0.05, 0.08, M.brass, dir * (PANEL_W / 2 - 0.26), yy, sz * 0.5, { receive: false });
    g.position.set(x, 0, F.z2);
    g.userData.baseX = x;
    g.userData.dir = dir;
    scene.add(g);
    W.autoDoor.panels.push(g);
    return g;
  };
  // 6짝 대형 유리문 (좌우 3짝씩 슬라이딩)
  const doorCenters = [-4.75, -2.85, -0.95, 0.95, 2.85, 4.75];
  doorCenters.forEach((x, i) => mkDoor(x, x < 0 ? -1 : 1));
  W.autoDoor.left = W.autoDoor.panels[2];
  W.autoDoor.right = W.autoDoor.panels[3];
  // 유리문 시트지 (NOW OPEN · 영업시간) — 유리 위 크림 레터링
  const decalTex = TEX.signTexAspect('NOW OPEN', 'AM 10:00 — PM 08:00', 1, { tone: 'light', px: TEX.signRes(0.78, 0.78), glow: 0.4 });
  for (const [dx, s] of [[-0.95, -1], [0.95, 1]]) {
    const decal = plane(0.78, 0.78, new THREE.MeshStandardMaterial({ map: decalTex, transparent: true, depthWrite: false, emissive: 0xffffff, emissiveMap: decalTex, emissiveIntensity: 0.25 }), { receive: false });
    decal.position.set(dx, 2.15, 0.045);
    (s < 0 ? W.autoDoor.left : W.autoDoor.right).add(decal);
  }
  // 문 앞 황동 로고 라인
  addBox(scene, 6.2, 0.06, 0.06, M.gold, 0, 3.62, F.z2 + 0.02, { receive: false });
  addBox(scene, 12.6, 0.22, 0.32, M.steel, 0, 3.74, F.z2, { receive: false });
  // 상단 파사드 · 간판 — 검정 판 대신 석재 밴드 위 브론즈 레터링
  addBox(scene, 24, 1.7, 0.4, M.facadeStone, 0, 4.62, F.z2 + 0.3, { receive: false });
  addBox(scene, 24.2, 0.05, 0.44, M.brassDim, 0, 5.49, F.z2 + 0.3, { receive: false });
  addBox(scene, 24.2, 0.05, 0.44, M.brassDim, 0, 3.75, F.z2 + 0.3, { receive: false });
  const tex = TEX.signTexAspect(W.storeName, 'DEPARTMENT STORE · 1F', 19 / 1.7, { tone: 'dark', bar: true, px: TEX.signRes(19, 1.7) });
  W.fasciaMat = signMat(tex, 0.35);
  const fascia = plane(19, 1.7, W.fasciaMat, { receive: false });
  fascia.position.set(0, 4.62, F.z2 + 0.52);
  scene.add(fascia);
  // 내부 사인 — 문(높이 3.55m) 위로 올려 출입구를 가리지 않게 (문틀 3.74m 위 ~ 파사드 5.6m 사이)
  const innerPanelMat = new THREE.MeshStandardMaterial({ color: 0xf7f0de, emissive: 0xffe6bd, emissiveIntensity: 0.45, roughness: 0.8 });
  addBox(scene, 9.2, 0.95, 0.07, innerPanelMat, 0, 4.32, F.z2 - 0.05, { receive: false });
  addBox(scene, 9.3, 0.04, 0.10, M.brassDim, 0, 4.81, F.z2 - 0.05, { receive: false });
  addBox(scene, 9.3, 0.04, 0.10, M.brassDim, 0, 3.83, F.z2 - 0.05, { receive: false });
  const innerTex = TEX.signTexAspect(W.storeName, 'WELCOME · 1F', 8.8 / 0.85, { tone: 'dark', bar: false, px: TEX.signRes(8.8, 0.85) });
  W.innerSignMat = signMat(innerTex, 0.6);
  const inner = plane(8.8, 0.85, W.innerSignMat, { receive: false });
  inner.position.set(0, 4.32, F.z2 - 0.095); inner.rotation.y = Math.PI;
  scene.add(inner);
  // 캐노피 — 예전 검은 띠(charcoal)가 2F 난간에서 정문 위 검정 띠로 보였다 → 석재 + 황동 마감
  addBox(scene, 9.6, 0.16, 1.7, M.facadeStone, 0, 3.72, F.z2 + 1.15, { receive: false });
  addBox(scene, 9.7, 0.05, 1.74, M.brassDim, 0, 3.63, F.z2 + 1.15, { receive: false });
  // ── 2F 정면 유리 — 1F 커튼월과 한 면으로 이어지게 (파사드 밴드 위 5.5~7.4m)
  for (const [x1, x2] of [[F.x1, F.x2]]) {
    const w = x2 - x1, cx = (x1 + x2) / 2;
    const gl = new THREE.Mesh(new THREE.BoxGeometry(w, 1.92, 0.06), M.glass);
    gl.position.set(cx, 6.46, F.z2 - 0.02);
    scene.add(gl);
    const n = Math.max(3, Math.round(w / 2.2));
    for (let i = 0; i <= n; i++) addBox(scene, 0.09, 2.0, 0.13, M.brassDim, x1 + (w / n) * i, 6.46, F.z2 - 0.02, { receive: false });
    addBox(scene, w, 0.12, 0.15, M.brassDim, cx, 7.42, F.z2 - 0.02, { receive: false });
    addBox(scene, w, 0.12, 0.15, M.brassDim, cx, 5.50, F.z2 - 0.02, { receive: false });
  }
  // 입구 볼라드
  for (const sx of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.85, 12), M.brassDim);
    b.position.set(sx * 4.2, 0.43, F.z2 + 1.2); b.castShadow = false; scene.add(b);
    W.addCollider(sx * 4.2 - 0.14, sx * 4.2 + 0.14, F.z2 + 1.2 - 0.14, F.z2 + 1.2 + 0.14, { floor: 0, tag: 'bollard' });
  }
}

/* ================= 화장실 ================= */
function buildRestroom(scene, W, M) {
  const x1 = 9.2, x2 = 12.4, z1 = 11.2, z2 = 14.75;
  const g = new THREE.Group(); scene.add(g);
  // 바닥 (대리석 타일)
  const fl = plane(x2 - x1, z2 - z1, M.marble, { rx: -Math.PI / 2, receive: true });
  fl.position.set((x1 + x2) / 2, 0.024, (z1 + z2) / 2);
  scene.add(fl);
  // 벽 — 천장(4.0m)까지 올려 복도에 회색 상자가 놓인 느낌을 없앤다
  const WH = L.floor.h1;
  addBox(scene, 0.16, WH, z2 - z1, M.marble, x1, WH / 2, (z1 + z2) / 2);
  addBox(scene, 0.16, WH, 0.24, M.marble, 10.05, WH / 2, z1);
  addBox(scene, 1.1, WH, 0.24, M.marble, 11.85, WH / 2, z1);
  // 외벽 마감 — 매장 벽과 같은 크림 톤 + 황동 라인으로 벽체와 일체화
  addBox(scene, 0.05, WH - 0.1, z2 - z1 + 0.02, M.wallWarm, x1 - 0.1, WH / 2, (z1 + z2) / 2, { receive: false });
  addBox(scene, 0.06, 0.05, z2 - z1 + 0.04, M.brassDim, x1 - 0.13, 2.95, (z1 + z2) / 2, { receive: false });
  addBox(scene, x2 - x1 + 0.12, WH - 0.1, 0.06, M.wallWarm, (x1 + x2) / 2, WH / 2, z1 - 0.14, { receive: false });
  addBox(scene, x2 - x1 + 0.14, 0.05, 0.07, M.brassDim, (x1 + x2) / 2, 2.95, z1 - 0.17, { receive: false });
  // 출입 포털 (황동 프레임)
  for (const [px, pw] of [[x1 + 0.02, 0.09], [11.28, 0.09]]) addBox(scene, pw, 2.5, 0.16, M.brass, px, 1.25, z1 - 0.06, { receive: false });
  addBox(scene, 11.37 - x1, 0.1, 0.18, M.brass, (x1 + 11.28) / 2, 2.5, z1 - 0.06, { receive: false });
  // 천장 마감
  const rc = plane(x2 - x1, z2 - z1, M.ceiling, { rx: Math.PI / 2, receive: false });
  rc.position.set((x1 + x2) / 2, WH - 0.02, (z1 + z2) / 2);
  scene.add(rc);
  W.addCollider(x1 - 0.07, x1 + 0.07, z1, z2, { floor: 0, tag: 'restroom-wall' });
  W.addCollider(x1, 10.12, z1 - 0.12, z1 + 0.12, { floor: 0, tag: 'restroom-wall' });
  W.addCollider(11.3, x2, z1 - 0.12, z1 + 0.12, { floor: 0, tag: 'restroom-wall' });
  // 칸막이 3칸
  for (let i = 0; i < 3; i++) {
    const z = z1 + 0.75 + i * 1.0;
    addBox(scene, 1.15, 2.1, 0.06, M.marble, 11.82, 1.05, z, { receive: false });
    addBox(scene, 0.05, 2.0, 0.9, M.marble, 11.28, 1.0, z + 0.47, { receive: false });
    if (i === 0) addBox(scene, 1.15, 2.0, 0.05, M.marble, 11.82, 1.0, z - 0.02, { receive: false });
    W.addCollider(11.24, 12.4, z - 0.06, z + 0.06, { floor: 0, tag: 'restroom-stall', active: true });
    // 변기
    addBox(scene, 0.42, 0.4, 0.6, M.ivory, 12.0, 0.2, z + 0.45, { receive: false });
    addBox(scene, 0.36, 0.5, 0.14, M.ivory, 12.0, 0.62, z + 0.72, { receive: false });
  }
  addBox(scene, 0.06, 2.1, 3.0, M.marble, 11.24, 1.05, 12.75, { receive: false });
  W.addCollider(11.2, 11.28, 11.25, 14.25, { floor: 0, tag: 'restroom-stall' });
  // 세면대 · 거울
  for (const sx of [-0.45, 0.45]) {
    const cx = 10.65 + sx;
    addBox(scene, 0.7, 0.14, 0.5, M.marble, cx, 0.82, 14.35, { receive: false });
    addBox(scene, 0.09, 0.34, 0.09, M.steel, cx, 1.05, 14.55, { receive: false });
    const sink = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.14, 0.1, 16), M.ivory);
    sink.position.set(cx, 0.78, 14.35); g.add(sink);
    const mirror = plane(0.66, 0.9, M.mirror, { receive: false });
    mirror.position.set(cx, 1.7, 14.66);
    scene.add(mirror);
  }
  // 안내판 — 대리석 벽 위 진한 레터링 (양면)
  const signTex = TEX.signTexAspect('RESTROOM', 'MEN · WOMEN', 2.0 / 0.5, { tone: 'dark', px: TEX.signRes(2.0, 0.5), glow: 0.25 });
  const signMatR = signMat(signTex, 0.3);
  signMatR.side = THREE.DoubleSide;
  const sign = plane(2.0, 0.5, signMatR, { receive: false });
  sign.position.set(10.7, 2.9, z1 + 0.02);
  scene.add(sign);
  const sign2 = plane(2.0, 0.5, signMatR, { receive: false });
  sign2.position.set(10.7, 2.9, z1 - 0.02);
  sign2.rotation.y = Math.PI;
  scene.add(sign2);
  // 조명
  const rl = new THREE.PointLight(0xe8f6ff, 12, 7, 2);
  rl.position.set(10.7, 2.6, 12.9);
  scene.add(rl);
  // 복도 조명 (안내 간판이 잘 보이게)
  const cl = new THREE.PointLight(0xffe9c8, 7, 8, 2);
  cl.position.set(x1 - 1.1, 2.9, (z1 + z2) / 2);
  scene.add(cl);
  // 안내 매트
  addBox(scene, 1.1, 0.012, 0.6, M.carpet, 10.7, 0.028, z1 - 0.4, { cast: false, receive: true });
  W.restroom = { x: 10.7, z: 12.9, door: { x: 10.7, z: z1 - 0.6 } };
}


/* ================= 야외 광장 ↔ B2 지하주차장 경사로 =================
   광장 남동쪽(z 25.6, y 0)에서 건물 동쪽 옆면을 따라 B2 바닥(y -8)까지 내려간다.
   플레이어가 실제로 걸어 내려가 B2 동벽 개구부로 들어간다. */
function buildParkingRamp(scene, W, M) {
  const R = PRAMP;
  const len = R.zTop - R.zBot;
  const drop = R.yTop - R.yBot;                       // 8
  const ang = Math.atan2(drop, len);
  const cx = (R.x1 + R.x2) / 2, cz = (R.zTop + R.zBot) / 2;
  const g = new THREE.Group(); scene.add(g);

  // ── 경사로 바닥 (아스팔트 + 중앙 유도선)
  const rampMat = new THREE.MeshStandardMaterial({ map: TEX.asphaltTex(), color: 0x9b989c, roughness: 0.95, side: THREE.DoubleSide });
  const ramp = new THREE.Mesh(new THREE.PlaneGeometry(R.x2 - R.x1, Math.hypot(len, drop)), rampMat);
  ramp.rotation.x = -Math.PI / 2 - ang;
  ramp.position.set(cx, (R.yTop + R.yBot) / 2 - 0.02, cz);
  ramp.receiveShadow = true;
  g.add(ramp);
  // 노면 유도선
  for (let i = 0; i < 7; i++) {
    const z = R.zTop - len * (i / 7 + 0.05);
    const yy = pRampY(z) + 0.03;
    addBox(g, 0.14, 0.02, 1.5, M.ivory, cx - 1.5, yy, z, { receive: false, cast: false });
    addBox(g, 0.14, 0.02, 1.5, M.ivory, cx + 1.5, yy, z, { receive: false, cast: false });
  }
  // ── 옹벽 (양옆) + 상단 연석·난간
  for (const sx of [-1, 1]) {
    const wx = sx < 0 ? R.x1 - 0.2 : R.x2 + 0.2;
    addBox(g, 0.4, drop + 1.2, len + 0.4, M.wallWarm, wx, R.yBot / 2 + 0.3, cz, { receive: true });
    addBox(g, 0.5, 0.12, len + 0.4, M.brassDim, wx, 0.36, cz, { receive: false });
    // 지상 구간 난간 (구덩이로 떨어지지 않게)
    for (let i = 0; i <= 6; i++) {
      const z = R.zTop - (len + 0.2) * (i / 6);
      if (pRampY(z) < -1.4) continue;
      addBox(g, 0.06, 1.0, 0.06, M.brassDim, wx, 0.86, z, { receive: false });
    }
    addBox(g, 0.06, 0.06, len + 0.2, M.brassDim, wx, 1.34, cz, { receive: false });
  }
  // ── 램프 끝 착지대 (B2 바닥 높이) — 폭·깊이를 넓혀 정면이 막힌 느낌 없이 B2 주차장으로 바로 연결
  addBox(g, R.x2 - R.door.x + 0.1, 0.24, 4.9, rampMat, (R.door.x + R.x2) / 2, R.yBot + 0.1, 7.15, { receive: true });
  // 착지대 둘레 벽 (동쪽 외벽만 남기고 북쪽은 뒤로 물림 — 앞이 넓게 트여 보이게)
  addBox(g, 0.36, 3.4, 4.9, M.wallWarm, R.x2 + 0.18, R.yBot + 1.7, 7.15, { receive: false });
  addBox(g, R.x2 - R.door.x + 0.4, 3.4, 0.36, M.wallWarm, (R.door.x + R.x2) / 2, R.yBot + 1.7, 4.6, { receive: false });
  // 착지대 천장(밤하늘 노출 방지) — B2 천장과 같은 높이(-4.45)로 덮는다
  addBox(g, R.x2 - R.door.x + 0.45, 0.16, 5.0, M.ceiling2 || M.ceiling || M.wallWarm, (R.door.x + R.x2) / 2 + 0.12, R.yBot + 3.6, 7.15, { receive: false, cast: false });
  for (let i = 0; i < 2; i++) addBox(g, 0.9, 0.05, 0.28, M.lightPanel, (R.door.x + R.x2) / 2 + (i ? 1.0 : -1.0), R.yBot + 3.5, 7.15, { receive: false, cast: false });
  // ── 램프 입구 간판 (Phase A) — 딥그린 판 + 골드 프레임, 광장(남)과 램프 안(북) 양면에서 선명하게 보인다
  //    (예전엔 판이 램프 안쪽을 향해 광장에서는 빈 문틀처럼 보였다)
  addBox(g, 3.6, 1.06, 0.14, M.deepGreen, cx, 3.08, R.zTop - 0.12, { receive: false, cast: false });
  addBox(g, 3.72, 0.06, 0.18, M.brass, cx, 3.64, R.zTop - 0.12, { receive: false });
  addBox(g, 3.72, 0.06, 0.18, M.brass, cx, 2.52, R.zTop - 0.12, { receive: false });
  for (const sx of [-1, 1]) addBox(g, 0.1, 3.06, 0.1, M.darkMetal, cx + sx * 1.5, 1.53, R.zTop - 0.12, { receive: false });
  const mouthSign = signPlane(3.4, 0.92, 'PARKING B2', 'ENTRANCE · UNDERGROUND · 80 BAYS', { tone: 'light', glow: 0.95 });
  mouthSign.position.set(cx, 3.08, R.zTop - 0.12 + 0.08);
  g.add(mouthSign);
  const mouthSign2 = signPlane(3.4, 0.92, 'PARKING B2', 'DOWN RAMP · EXIT', { tone: 'light', glow: 0.95 });
  mouthSign2.position.set(cx, 3.08, R.zTop - 0.12 - 0.08);
  mouthSign2.rotation.y = Math.PI;
  g.add(mouthSign2);
  const arrow = signBoth(1.9, 0.5, 'P ▼ B2', 'DOWN RAMP', { tone: 'light', plate: true, glow: 0.7 });
  arrow.position.set(R.x1 - 0.42, 2.1, R.zTop - 1.2);
  arrow.rotation.y = -Math.PI / 2;
  g.add(arrow);
  // 램프 옹벽(양옆) — 1F 레이어 충돌: 난간·옹벽을 통과해 램프 구덩이로 들어가지 못하게 한다
  W.addCollider(R.x1 - 0.48, R.x1 + 0.06, R.zBot, R.zTop + 0.15, { floor: 0, tag: 'ramp-wall' });
  W.addCollider(R.x2 - 0.06, R.x2 + 0.48, R.zBot, R.zTop + 0.15, { floor: 0, tag: 'ramp-wall' });
  // ── 램프 조명 (점광 2개 — 그림자·셰이더 부하를 늘리지 않게 최소만)
  for (let i = 0; i < 2; i++) {
    const z = R.zTop - 3.0 - i * 7.0;
    const l = new THREE.PointLight(0xfff2da, 18, 20, 2);
    l.position.set(cx, pRampY(z) + 2.6, z);
    g.add(l);
    addBox(g, 0.9, 0.08, 0.3, M.lightPanel, cx, pRampY(z) + 2.9, z, { cast: false, receive: false });
  }
  // ── B2 동벽 개구부 문틀 (층 안쪽에서도 보이게 밝은 문)
  const doorZ1 = R.door.z1, doorZ2 = R.door.z2;
  const doorCz = (doorZ1 + doorZ2) / 2;
  addBox(g, 0.4, 0.3, doorZ2 - doorZ1 + 0.7, M.brass, R.door.x + 0.1, R.yBot + 2.62, doorCz, { receive: false });
  for (const zz of [doorZ1 - 0.16, doorZ2 + 0.16]) addBox(g, 0.4, 2.62, 0.24, M.brass, R.door.x + 0.1, R.yBot + 1.31, zz, { receive: false });
  addBox(g, 0.06, 0.66, 2.36, M.deepGreen, R.x2 - 0.02, R.yBot + 2.95, doorCz, { receive: false, cast: false });
  addBox(g, 0.08, 0.05, 2.4, M.brass, R.x2 - 0.02, R.yBot + 3.30, doorCz, { receive: false, cast: false });
  addBox(g, 0.08, 0.05, 2.4, M.brass, R.x2 - 0.02, R.yBot + 2.60, doorCz, { receive: false, cast: false });
  const inSign = signPlane(2.2, 0.54, 'PARKING B2', 'EXIT · RAMP UP TO PLAZA', { tone: 'light', glow: 0.95, mesh: { ry: -Math.PI / 2 } });
  inSign.position.set(R.x2 - 0.06, R.yBot + 2.95, doorCz);
  g.add(inSign);
  const doorLight = new THREE.PointLight(0xfff0cf, 11, 14, 2);
  doorLight.position.set(R.x2 - 1.2, R.yBot + 2.3, doorCz);
  g.add(doorLight);
  W.parkingRamp = { x: cx, zTop: R.zTop, zBot: R.zBot, w: R.x2 - R.x1 };
  void M;
}

function buildParking(scene, W, M) {
  const P = L.parking;
  // 주차 차로는 광장 앞쪽(남측)만 아스팔트 — 건물 앞 18m 는 보도 포장 광장으로 남긴다
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(P.x2 - P.x1 + 26, 12.4), new THREE.MeshStandardMaterial({ map: TEX.asphaltTex(), roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0.005, P.z2 - 5.6);
  ground.receiveShadow = true;
  scene.add(ground);
  // 앞 광장 포장 — 건물 남벽에서 18m, 두께 있는 석재 데크 (얇은 평면은 아스팔트와 겹쳐 보였다)
  const paveMat = new THREE.MeshStandardMaterial({ color: 0xd3ccba, roughness: 0.88, metalness: 0.02 });
  const paveW = PRAMP.x1 + 26;      // 왼쪽 조각 폭 (x -26 ~ 경사로 서벽)
  const pave = addBox(scene, paveW, 0.16, 5.4, paveMat, -26 + paveW / 2, 0.08, L.floor.z2 + 2.7, { receive: true });
  addBox(scene, 26 - PRAMP.x2, 0.16, 5.4, paveMat, PRAMP.x2 + (26 - PRAMP.x2) / 2, 0.08, L.floor.z2 + 2.7, { receive: true });
  // 중앙 보행로 — 주차 차로를 가로질러 도로까지
  const walkMid = addBox(scene, 18.6, 0.16, 12.4, paveMat, 0, 0.08, P.z2 - 5.9, { receive: true });
  void walkMid;
  // 횡단보도 줄무늬 — 도로를 가로지르는 띠(길이 z)에 줄무늬는 도로와 나란히(x) 놓여야 한다.
  //   예전엔 줄무늬가 도로 진행 방향으로 서 있어 연석과 엇갈려 보였다(제보 17).
  for (let i = 0; i < 9; i++) {
    addBox(scene, 4.6, 0.012, 0.55, M.ivory, 0, 0.068, 38.9 + i * 0.66, { receive: false, cast: false });
  }
  // 광장 벤치 2 + 화분 4
  for (const [bx, bz] of [[-7.5, 24.6], [7.5, 24.6]]) {
    addBox(scene, 2.4, 0.12, 0.7, M.walnut, bx, 0.42, bz, { cast: false });
    addBox(scene, 2.3, 0.1, 0.62, M.ivory, bx, 0.52, bz, { receive: false, cast: false });
    for (const sx of [-1, 1]) addBox(scene, 0.12, 0.36, 0.6, M.brassDim, bx + sx * 1.0, 0.2, bz, { receive: false, cast: false });
    W.addCollider(bx - 1.2, bx + 1.2, bz - 0.4, bz + 0.4, { floor: 0, tag: 'bench' });
  }
  // 화분은 주차 차로·진입로 안에 두지 않는다 — 건물 앞 보도 가장자리로 (제보 16)
  for (const [px, pz] of [[-11.5, 21.0], [11.5, 21.0], [-16.5, 21.0], [16.5, 21.0]]) {
    const pl = makePlant(M, 1.5); pl.position.set(px, 0, pz); scene.add(pl);
    W.addCollider(px - 0.45, px + 0.45, pz - 0.45, pz + 0.45, { floor: 0, tag: 'planter' });
  }
  // 주차선
  for (const b of P.bays) {
    addBox(scene, 2.5, 0.01, 0.1, M.ivory, b.x, 0.015, b.z - 2.3, { receive: false, cast: false });
    addBox(scene, 0.1, 0.01, 4.4, M.ivory, b.x - 1.25, 0.015, b.z, { receive: false, cast: false });
    addBox(scene, 0.1, 0.01, 4.4, M.ivory, b.x + 1.25, 0.015, b.z, { receive: false, cast: false });
  }
  // 휠 스토퍼
  for (const b of P.bays) {
    if (b.dir > 0) addBox(scene, 1.4, 0.1, 0.25, M.steel, b.x, 0.06, b.z - 1.9, { receive: false });
  }
  // 주차 칸에 세워 둔 손님 차량 — 영업 전에도 휑하지 않게
  const parkedCar = (bx, bz, color, flip) => {
    const g = buildCarModel(color, { suv: Math.random() < 0.34 });
    g.position.set(bx, 0, bz + 0.15);
    g.rotation.y = flip ? Math.PI : 0;
    scene.add(g);
    W.addCollider(bx - 1.05, bx + 1.05, bz - 2.15, bz + 2.15, { floor: 0, tag: 'parked-car' });
  };
  const parkColors = ['#dedad2', '#2a3038', '#7a2a30', '#3c4a58', '#b9b2a2'];
  const bayList = L.parking.bays;
  W.parkedBays = [];
  // 램프 정면(x 18.3~22.7)을 가리지 않는 칸에만 미리 세워 둔다 — 칸의 고유 번호(b.idx)로 고른다
  [0, 2, 5, 7, 101, 103, 104, 106].forEach((want, i) => {
    const b = bayList.find((x) => x.idx === want);
    if (!b || W.parkedBays.includes(b.idx)) return;
    if (b.x > 17.5 && b.z < 32) return;   // 램프 진입로(동쪽 앞줄)는 비워 둔다
    W.parkedBays.push(b.idx);
    parkedCar(b.x, b.z, parkColors[i % parkColors.length], b.dir < 0);
  });
  // 주차장 사인 — 바닥 기둥에 붙는 표지 (얇은 블레이드)
  const sign = signBoth(3.6, 0.8, 'P PARKING', 'CUSTOMER PARKING', { tone: 'light', plate: true, glow: 0.5 });
  sign.position.set(-18.6, 2.6, P.z1 + 0.6);
  scene.add(sign);
  // 입구 안내 — 앞(남쪽)·뒤(북쪽) 모두 정방향으로 읽히게 양면
  const arrows = signBoth(3.0, 0.6, 'ENTRANCE →', 'PARKING B2', { tone: 'light', plate: true, glow: 0.5 });
  arrows.position.set(16.4, 2.6, 24.0);
  scene.add(arrows);
  // 보행 통로
  const walk = new THREE.Mesh(new THREE.PlaneGeometry(13.0, 2.6), new THREE.MeshStandardMaterial({ color: 0xb9b4a8, roughness: 0.9 }));
  walk.rotation.x = -Math.PI / 2;
  walk.position.set(0, 0.02, L.floor.z2 + 1.2);
  walk.receiveShadow = true;
  scene.add(walk);
  // 경계 커브
  W.addCollider(P.x1 - 0.4, P.x1 + 0.1, P.z1, P.z2, { floor: 0, tag: 'curb' });
  W.addCollider(P.x2 - 0.1, P.x2 + 0.4, P.z1, P.z2, { floor: 0, tag: 'curb' });
  W.addCollider(P.x1, P.x2, P.z2 - 0.1, P.z2 + 0.3, { floor: 0, tag: 'curb' });
  // ── 야외 광장 ↔ B2 지하주차장 경사로 (동쪽 옆면) — 플레이어가 걸어서 오간다 (제보 14)
  buildParkingRamp(scene, W, M);
  // 1F 안내 — 엘리베이터 옆 '주차장은 B2'
  const inDoor = signBoth(1.9, 0.5, 'PARKING ▼ B2', 'ELEVATOR · WEST LOBBY', { tone: 'light', plate: true, glow: 0.6 });
  inDoor.position.set(-16.16, 2.55, 1.2);
  inDoor.rotation.y = Math.PI / 2;
  scene.add(inDoor);
  // 가로수 — 주차장 안(차로·주차칸)에 서 있던 나무를 주차장 바깥 화단 띠로 옮긴다 (제보 16)
  for (const [x, z] of [[-25.4, 22.6], [25.4, 22.6], [-25.4, 29.4], [25.4, 29.4], [-20.6, 21.2], [17.9, 21.6]]) {
    const p = makePlant(M, 1.3); p.position.set(x, 0, z); scene.add(p);
    W.addCollider(x - 0.4, x + 0.4, z - 0.4, z + 0.4, { floor: 0, tag: 'tree' });
  }
  for (const [x, z] of [[-24.0, 33.0], [24.0, 33.0]]) {
    addBox(scene, 0.14, 5.4, 0.14, M.darkMetal, x, 2.7, z, { receive: false });
    addBox(scene, 1.0, 0.1, 0.12, M.darkMetal, x - Math.sign(x) * 0.5, 5.32, z, { receive: false });
    addBox(scene, 0.36, 0.1, 0.34, M.darkMetal, x - Math.sign(x) * 0.95, 5.22, z, { receive: false });
    addBox(scene, 0.32, 0.06, 0.3, M.lightPanel, x - Math.sign(x) * 0.95, 5.16, z, { receive: false });
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glowTex(), color: 0xffe0a0, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.set(3.4, 3.4, 1); glow.position.set(x - Math.sign(x) * 0.95, 5.1, z); scene.add(glow);
    const pl = new THREE.PointLight(0xffd28a, 10, 12, 2);
    pl.position.set(x - Math.sign(x) * 0.95, 5.0, z); scene.add(pl);
  }
}

/* ================= 상층부 외관(타워) =================
   예전엔 1F·2F 골조(7.75m)까지만 보여 5층 건물이 2층처럼 낮아 보였다.
   3F·4F·5F 는 해금될 때마다 외벽 한 층(3.75m)이 실제로 올라가고, 옥상도 그 위로 따라 올라간다.
   ?master=1 (전 층 해금) 에서는 5층 전체 높이다. */
const TOWER = { band: 3.75, count: 3 };   // 3F · 4F · 5F
function buildTower(scene, W, M) {
  const F = L.floor;
  const baseY = F.h2;                     // 2F 골조 상단
  const X1 = F.x1 - 0.15, X2 = F.x2 + 0.15, Z1 = F.z1 - 0.15, Z2 = F.z2 + 0.15;
  const g = new THREE.Group();
  scene.add(g);
  const stone = new THREE.MeshStandardMaterial({ map: TEX.wallTex(), color: 0xd8cfbd, roughness: 0.9 });
  const stoneDark = new THREE.MeshStandardMaterial({ color: 0x8f887c, roughness: 0.92 });
  // 창밴드 — 검게 죽지 않게 밝은 청회색 유리(하늘 반사 톤)
  // Phase A: 3F~5F 리본 창을 불투명 판 → 투명 유리로 (실내 창 개구부 너머 도시 풍경이 보이게)
  const ribbon = new THREE.MeshPhysicalMaterial({ color: 0xcfe6f4, roughness: 0.05, metalness: 0.0, envMapIntensity: 1.6, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false });
  const bronze = new THREE.MeshStandardMaterial({ color: 0xb08a48, roughness: 0.32, metalness: 0.85 });
  W.towerBands = [];
  for (let i = 0; i < TOWER.count; i++) {
    const id = ['3F', '4F', '5F'][i];
    const y0 = baseY + i * TOWER.band;
    const bg = new THREE.Group();
    bg.position.y = y0;
    g.add(bg);
    const H = TOWER.band;
    // 외벽 4면 — 아래 1.0m 석재 띠 + 위 2.35m 유리 리본 + 상단 0.4m 석재 캡
    const face = (len, cx, cz, ry) => {
      const fg = new THREE.Group();
      fg.position.set(cx, 0, cz);
      fg.rotation.y = ry;
      bg.add(fg);
      addBox(fg, len, 1.0, 0.3, stone, 0, 0.5, 0, { receive: false, cast: false });
      addBox(fg, len, 2.35, 0.16, ribbon, 0, 1.0 + 2.35 / 2, 0, { receive: false, cast: false });
      addBox(fg, len, 0.4, 0.3, stone, 0, H - 0.2, 0, { receive: false, cast: false });
      // 세로 멀리언 · 가로 트랜섬 (외관 장식 — 그림자는 만들지 않는다)
      const n = Math.max(2, Math.round(len / 4.2));
      for (let k = 0; k <= n; k++) addBox(fg, 0.10, 2.35, 0.22, bronze, -len / 2 + (len / n) * k, 1.0 + 2.35 / 2, 0, { receive: false, cast: false });
      addBox(fg, len, 0.10, 0.22, bronze, 0, 1.0 + 2.35, 0, { receive: false, cast: false });
    };
    face(X2 - X1, 0, Z1, 0);                  // 북
    face(X2 - X1, 0, Z2, Math.PI);            // 남
    face(Z2 - Z1, X1, 0, -Math.PI / 2);       // 서
    // d38: 동쪽 면 — 화장실 블록이 외벽 밖으로 파고든 구간은 비우고 북·남 조각 + 상단 린텔로 세운다
    {
      const tFid = ['3F', '4F', '5F'][i];
      const tb = REST_BLOCKS[tFid];
      const hz1 = tb.z1 - 0.14, hz2 = tb.az2 + 0.14, hy = 3.12;
      face(Math.max(0.05, hz1 - Z1), X2, (Z1 + hz1) / 2, Math.PI / 2);
      face(Math.max(0.05, Z2 - hz2), X2, (hz2 + Z2) / 2, Math.PI / 2);
      const lg = new THREE.Group(); lg.position.set(X2, 0, (hz1 + hz2) / 2); lg.rotation.y = Math.PI / 2; bg.add(lg);
      addBox(lg, hz2 - hz1, H - hy, 0.3, stone, 0, hy + (H - hy) / 2, 0, { receive: false, cast: false });
      addBox(lg, hz2 - hz1, 0.4, 0.3, stone, 0, H - 0.2, 0, { receive: false, cast: false });
      addBox(lg, hz2 - hz1, 0.1, 0.22, bronze, 0, hy + 0.06, 0, { receive: false, cast: false });
      // 2026-12-19: 블록 자리 개구부 덮개 — 화장실 블록은 층 그룹(3F/4F/5F)과 함께 숨겨지므로,
      //   아래층(3F·4F)에서 위를 올려다보면 이 자리가 빈 구멍이 되어 밤하늘(검은 직사각형 판)이 보였다.
      //   같은 석재·리본창 마감의 덮개를 두고, 해당 층 그룹이 보일 때만 숨긴다(setFloorView).
      const fill = new THREE.Group(); fill.position.set(X2, 0, (hz1 + hz2) / 2); fill.rotation.y = Math.PI / 2; bg.add(fill);
      const fLen = hz2 - hz1;
      addBox(fill, fLen, 1.0, 0.3, stone, 0, 0.5, 0, { receive: false, cast: false });
      addBox(fill, fLen, 2.35, 0.16, ribbon, 0, 1.0 + 2.35 / 2, 0, { receive: false, cast: false });
      addBox(fill, fLen, 0.4, 0.3, stone, 0, H - 0.2, 0, { receive: false, cast: false });
      const fn = Math.max(2, Math.round(fLen / 4.2));
      for (let k = 0; k <= fn; k++) addBox(fill, 0.10, 2.35, 0.22, bronze, -fLen / 2 + (fLen / fn) * k, 1.0 + 2.35 / 2, 0, { receive: false, cast: false });
      addBox(fill, fLen, 0.10, 0.22, bronze, 0, 1.0 + 2.35, 0, { receive: false, cast: false });
      (W.towerRestFills = W.towerRestFills || []).push({ fid: tFid, group: fill });
    }
    // 모서리 기둥
    for (const [cx, cz] of [[X1, Z1], [X2, Z1], [X1, Z2], [X2, Z2]]) {
      addBox(bg, 0.55, H, 0.55, stoneDark, cx, H / 2, cz, { receive: false, cast: false });
      addBox(bg, 0.62, 0.08, 0.62, bronze, cx, H - 0.04, cz, { receive: false, cast: false });
    }
    // 층 표시등 (외벽 코너) — 밤에 층이 읽히게
    const plate = signPlane(1.5, 0.34, id, W.storeName || 'MAISON LUMIÈRE', { tone: 'light', glow: 0.5, px: 512 });
    plate.position.set(0, 1.55, Z2 + 0.22);
    bg.add(plate);
    W.towerBands.push({ id, group: bg, y0, top: y0 + H });
  }
  // 옥상 — 가장 높이 올라간 층 위로 따라 움직인다
  const roof = new THREE.Group();
  g.add(roof);
  const RF = Math.max(X2 - X1, Z2 - Z1);
  addBox(roof, X2 - X1 + 1.2, 0.5, Z2 - Z1 + 1.2, stoneDark, 0, 0.25, 0, { receive: false, cast: false });
  // 파라펫
  for (const [w, d, x, z] of [[X2 - X1 + 1.2, 0.4, 0, Z1 - 0.4], [X2 - X1 + 1.2, 0.4, 0, Z2 + 0.4], [0.4, Z2 - Z1 + 1.2, X1 - 0.4, 0], [0.4, Z2 - Z1 + 1.2, X2 + 0.4, 0]]) {
    addBox(roof, w, 1.0, d, stone, x, 1.0, z, { receive: false });
    addBox(roof, w + 0.08, 0.1, d + 0.08, bronze, x, 1.52, z, { receive: false });
  }
  // 옥상 설비 — 냉각탑 · 공조기 · 안테나
  for (const [x, z, w, d, h] of [[-9, 6, 4.2, 3.0, 1.6], [1.5, 9, 3.4, 2.4, 1.2], [9.5, -2, 2.6, 2.6, 2.2], [-6, -9, 3.8, 2.2, 1.0]]) {
    addBox(roof, w, h, d, stoneDark, x, 0.5 + h / 2, z, { receive: false });
    addBox(roof, w + 0.2, 0.12, d + 0.2, bronze, x, 0.5 + h + 0.06, z, { receive: false });
  }
  // Phase A: 옥상 남동쪽 모서리 위로 튀어나와 보이던 안테나 마스트·비콘 제거(사용자 제보 — 정면 외관 지붕 위 막대)
  void RF;

  W.tower = { group: g, roof, baseY };
  // n = 해금된 상층부 층수(0~3) · 0 이면 2F 골조까지만
  W.setTowerHeight = (n) => {
    const cnt = Math.max(0, Math.min(TOWER.count, n | 0));
    W.towerBands.forEach((b, i) => { b.group.visible = i < cnt; });
    roof.visible = true;                       // 옥상은 항상 있다 — 상층부가 없으면 2F 골조 위
    roof.position.y = baseY + cnt * TOWER.band;
    W.towerCount = cnt;
  };
  W.setTowerHeight(0);
}

function buildExterior(scene, W, M) {
  const P = L.parking;
  // 하늘
  const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 20), new THREE.MeshBasicMaterial({ map: TEX.skyTex(true), color: 0xbfd8f0, side: THREE.BackSide, fog: false }));
  scene.add(sky);
  W.sky = sky;
  // 바닥 지면 — 사방 320m, 어디서 봐도 끝자락이 보이지 않게.
  //   지하주차장 경사로가 내려가는 구덩이(HOLE)만 비워 두고 네 조각으로 깐다.
  const HOLE = { x1: PRAMP.x1 - 0.05, x2: PRAMP.x2 + 0.05, z1: PRAMP.door.z1 - 0.2, z2: PRAMP.zTop + 0.02 };
  const planeHole = (w, d, cx, cz, y, mat, hole, step = 0) => {
    const add = (x1, x2, z1, z2) => {
      if (x2 - x1 < 0.02 || z2 - z1 < 0.02) return;
      const p = new THREE.Mesh(new THREE.PlaneGeometry(x2 - x1, z2 - z1), mat);
      p.rotation.x = -Math.PI / 2;
      p.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
      scene.add(p);
    };
    const X1 = cx - w / 2, X2 = cx + w / 2, Z1 = cz - d / 2, Z2 = cz + d / 2;
    const vx1 = hole ? Math.max(X1, hole.x1) : X1, vx2 = hole ? Math.min(X2, hole.x2) : X1;
    const vz1 = hole ? Math.max(Z1, hole.z1) : Z1, vz2 = hole ? Math.min(Z2, hole.z2) : Z1;
    if (!hole) { add(X1, X2, Z1, Z2); return; }
    add(X1, X2, Z1, vz1);
    add(X1, X2, vz2, Z2);
    add(X1, vx1 - step, vz1, vz2);
    add(vx2 + step, X2, vz1, vz2);
  };
  // 지면 — 지하주차장 램프 구멍(HOLE)과 양쪽 1F↔B1 에스컬레이터 개구부(B1_HOLES) 자리를 모두 비운다.
  //   예전엔 이 아스팔트 판(y -0.06)이 에스컬레이터 구멍을 그대로 덮어, 1F 에스컬레이터 입구에서 검은 판만 보였다(지윤 님 제보).
  const B1_GAPS = B1_HOLES.map((h) => ({ x1: h.x1 - 0.12, x2: h.x2 + 0.12, z1: h.z1 - 0.12, z2: h.z2 + 0.12 }));
  for (const r of rectsMinus({ x1: -160, x2: 160, z1: -152, z2: 168 }, [{ ...HOLE }, ...B1_GAPS])) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(r.x2 - r.x1, r.z2 - r.z1), new THREE.MeshBasicMaterial({ color: 0x3a3d38 }));
    p.rotation.x = -Math.PI / 2;
    p.position.set((r.x1 + r.x2) / 2, -0.055, (r.z1 + r.z2) / 2);
    scene.add(p);
  }
  // 앞 광장 — 건물 남벽(20.25)에서 도로 앞(38.25)까지 18m 를 비운다
  const plazaMid = (L.floor.z2 + L.parking.roadZ) / 2;
  planeHole(320, L.parking.roadZ - L.floor.z2, 0, plazaMid, -0.03,
    new THREE.MeshBasicMaterial({ map: TEX.sidewalkTex(), color: 0x8a8478 }), HOLE);
  // 도로 — 양쪽 끝(-140~140)까지 길게 이어진다
  const road = new THREE.Mesh(new THREE.PlaneGeometry(300, 12), new THREE.MeshStandardMaterial({ map: TEX.asphaltTex(), roughness: 0.95 }));
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.002, P.roadZ + 6);
  scene.add(road);
  for (let i = -27; i <= 27; i++) addBox(scene, 2.4, 0.01, 0.16, M.ivory, i * 5.5, 0.02, P.roadZ + 6, { receive: false, cast: false });
  // 인도
  const walk = new THREE.Mesh(new THREE.PlaneGeometry(300, 2.6), new THREE.MeshStandardMaterial({ map: TEX.sidewalkTex(), roughness: 0.9 }));
  walk.rotation.x = -Math.PI / 2;
  walk.position.set(0, 0.03, P.roadZ - 1.3);
  scene.add(walk);
  addBox(scene, 300, 0.18, 0.25, M.steel, 0, 0.09, P.roadZ - 0.1, { receive: true });
  // 건너편 인도 · 경계석
  const walk2 = new THREE.Mesh(new THREE.PlaneGeometry(300, 3.0), new THREE.MeshStandardMaterial({ map: TEX.sidewalkTex(), roughness: 0.9 }));
  walk2.rotation.x = -Math.PI / 2;
  walk2.position.set(0, 0.03, P.roadZ + 13.6);
  scene.add(walk2);
  // 지역별 외부 풍경 그룹 (도심 / 소도시 / 분수 광장)
  const cityG = new THREE.Group(); scene.add(cityG);
  W.cityMats = [];   // 낮에는 창문 발광을 끄고 밤에만 켠다
  W.regionGroups = { city: cityG, town: new THREE.Group(), plaza: new THREE.Group() };
  scene.add(W.regionGroups.town); scene.add(W.regionGroups.plaza);
  const seeds = [3, 7, 11, 19, 23, 29, 31, 41, 43, 47];
  for (let i = 0; i < 10; i++) {
    const w = 8 + (i % 3) * 3.5, h = 12 + ((i * 7) % 6) * 4.5, d = 8;
    const x = -56 + i * 12.4;
    // 낮에도 하늘이 휑하지 않게 — 밝은 상가 외벽 + 밤에만 켜지는 창문 발광
    const tex = TEX.dayFacadeTex(seeds[i]);
    const litTex = TEX.buildingTex(seeds[i], 0.4 + (i % 3) * 0.12);
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: litTex, emissiveIntensity: 0.0, roughness: 0.9 });
    W.cityMats.push(mat);
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    b.position.set(x, h / 2, 70 + (i % 2) * 8);
    cityG.add(b);
  }
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const tex = TEX.dayFacadeTex(51 + i + (sx > 0 ? 5 : 0));
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });
      const b = new THREE.Mesh(new THREE.BoxGeometry(12, 16 + i * 4, 12), mat);
      b.position.set(sx * (44 + i * 14), 8 + i * 2, 44 + i * 12);
      cityG.add(b);
    }
  }
  // 주차장 좌우·뒤 외곽 상가 — 어느 각도에서도 휑한 지평선이 보이지 않게 감싼다
  const flank = [
    // [x, z, w, d, h, seed]
    [-30.5, 22.0, 9, 12, 10, 61], [-33.5, 34.0, 11, 14, 13, 62], [-38.0, 52.0, 12, 12, 16, 63],
    [30.5, 22.0, 9, 12, 9, 64], [33.5, 34.0, 11, 14, 12, 65], [38.0, 52.0, 12, 12, 15, 66],
    [-16.0, 62.0, 13, 10, 8, 67], [0.0, 64.0, 14, 10, 10, 68], [16.0, 62.0, 13, 10, 8, 69],
    [-52.0, 46.0, 14, 12, 12, 71], [52.0, 46.0, 14, 12, 11, 72],
    [-20.0, 72.0, 16, 12, 14, 73], [20.0, 72.0, 16, 12, 13, 74],
  ];
  const dayTexCache = new Map();
  for (const [bx, bz, bw, bd, bh, seed] of flank) {
    const key = seed % 4;
    if (!dayTexCache.has(key)) dayTexCache.set(key, TEX.dayFacadeTex(seed));
    const mat = new THREE.MeshStandardMaterial({ map: dayTexCache.get(key), roughness: 0.9, metalness: 0.02, color: 0xffffff });
    const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
    b.position.set(bx, bh / 2, bz);
    b.castShadow = false; b.receiveShadow = false;
    cityG.add(b);
    // 옥상 파라펫
    addBox(cityG, bw + 0.4, 0.45, bd + 0.4, M.cream, bx, bh + 0.2, bz, { receive: false });
    // 간판 (앞면) — 남쪽을 보는 상가는 회전
    const sign = signPlane(Math.min(bw * 0.72, 6.4), 1.0, ['MART', 'CAFE', 'SALON', 'BOOKS', 'HOTEL'][seed % 5], 'STREET', { tone: 'dark', glow: 0.16 });
    const southFace = bz < 22;
    sign.position.set(bx, 3.0, bz + (southFace ? bd / 2 + 0.14 : -bd / 2 - 0.14));
    if (!southFace) sign.rotation.y = Math.PI;
    cityG.add(sign);
  }
  // 주차장 서쪽 보도 + 경계석 + 볼라드 + 가로등 — 동쪽 보도·연석·볼라드는 램프 입구를 막고 있어 걷어냈다
  for (const sx of [-1]) {
    // Phase A: 동쪽 보도(·가로등·화분·볼라드)는 지하주차장 램프(x 18.3~22.7)와 겹쳐 공중에 떠 있었다 → 램프 바깥(동쪽)으로 옮긴다
    const wx = sx < 0 ? -20.8 : 26.6;
    const inner = sx < 0 ? -19.3 : 25.1;
    const bolX = sx < 0 ? -19.55 : 25.0;
    const walk = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 14.0), new THREE.MeshStandardMaterial({ map: TEX.sidewalkTex(), roughness: 0.9 }));
    walk.rotation.x = -Math.PI / 2;
    walk.position.set(wx, 0.03, 21.5);
    scene.add(walk);
    addBox(scene, 0.22, 0.16, 14.0, M.steel, inner, 0.08, 21.5, { receive: true });
    for (let i = 0; i < 4; i++) {
      const lz = 16.4 + i * 3.6;
      addBox(scene, 0.09, 4.6, 0.09, M.darkMetal, wx + sx * 0.6, 2.3, lz, { receive: false });
      addBox(scene, 0.9, 0.09, 0.09, M.darkMetal, wx + sx * 0.2, 4.55, lz, { receive: false });
      addBox(scene, 0.34, 0.1, 0.24, M.lightPanel, wx, 4.5, lz, { receive: false });
      const pl = makePlant(M, 1.25); pl.position.set(wx - sx * 0.7, 0, lz + 1.7); scene.add(pl);
      W.addCollider(wx - sx * 0.7 - 0.42, wx - sx * 0.7 + 0.42, lz + 1.7 - 0.42, lz + 1.7 + 0.42, { floor: 0, tag: 'planter' });
      for (const bz2 of [-0.5, 0.5]) {
        const bol = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.72, 10), M.brassDim);
        bol.position.set(bolX, 0.36, lz + bz2);
        bol.castShadow = false; scene.add(bol);
        W.addCollider(bolX - 0.13, bolX + 0.13, lz + bz2 - 0.13, lz + bz2 + 0.13, { floor: 0, tag: 'bollard' });
      }
    }
  }
  // 정문 앞 보도 볼라드 (차가 보도로 올라오지 못하게) — 콜라이더 포함
  for (let i = -4; i <= 4; i++) {
    const bx = i * 3.1;
    if (Math.abs(bx) < 4.6) continue;
    const bol = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.78, 10), M.brassDim);
    bol.position.set(bx, 0.39, P.z1 - 0.35);
    bol.castShadow = false; scene.add(bol);
    W.addCollider(bx - 0.14, bx + 0.14, P.z1 - 0.49, P.z1 - 0.21, { floor: 0, tag: 'bollard' });
  }
  const edge = new THREE.Mesh(new THREE.PlaneGeometry(30, 1.0), new THREE.MeshStandardMaterial({ map: TEX.sidewalkTex(), roughness: 0.9 }));
  edge.rotation.x = -Math.PI / 2;
  edge.position.set(0, 0.035, P.z1 - 0.9);
  scene.add(edge);

  // ── 지방 소도시: 낮은 집 · 언덕 · 나무
  const T = W.regionGroups.town;
  for (let i = 0; i < 12; i++) {
    const hx = -52 + i * 9.4, hz = 60 + (i % 3) * 9;
    const hh = 5 + (i % 3) * 1.6;
    addBox(T, 7, hh, 6, M.cream, hx, hh / 2, hz, { receive: false });
    const roof = new THREE.Mesh(new THREE.ConeGeometry(5.4, 2.6, 4), new THREE.MeshStandardMaterial({ color: 0x7a4a3a, roughness: 0.85 }));
    roof.position.set(hx, hh + 1.2, hz); roof.rotation.y = Math.PI / 4; T.add(roof);
    const tr = makePlant(M, 1.7); tr.position.set(hx + 4.2, 0, hz - 1.5); T.add(tr);
  }
  for (const [hx, hh, hz] of [[-40, 16, 86], [8, 22, 96], [44, 14, 82]]) {
    const hill = new THREE.Mesh(new THREE.SphereGeometry(hh, 20, 14), new THREE.MeshStandardMaterial({ color: 0x5a7a4a, roughness: 1 }));
    hill.position.set(hx, -hh * 0.45, hz); hill.scale.set(1.7, 1, 1);
    T.add(hill);
  }
  // ── 분수 광장: 넓은 대리석 광장 + 분수대 + 벤치
  //    분수대는 정문 바로 앞(z 20.4)을 가로막고 있었다 → 광장 안쪽(z 25.8)으로 옮기고
  //    지름도 줄여, 정문에서 10m 앞까지가 텅 빈 넓은 진입 광장이 되게 한다.
  const PZ = W.regionGroups.plaza;
  const FCX = 0, FCZ = 25.8, FS = 0.72;        // 분수 중심·축소율
  const apron = plane(30, 15, M.marble, { rx: -Math.PI / 2, receive: true });
  apron.position.set(0, 0.03, 22.0); PZ.add(apron);
  const fh = new THREE.Group();
  fh.position.set(FCX, 0, FCZ);
  fh.scale.setScalar(FS);
  PZ.add(fh);
  // ── 3단 석재 분수대 — 수반 턱 + 물웅덩이 + 중앙 수반
  const waterMat = new THREE.MeshPhysicalMaterial({ color: 0x8fc6e0, roughness: 0.03, metalness: 0.15, transparent: true, opacity: 0.86, envMapIntensity: 1.6, emissive: 0x184a63, emissiveIntensity: 0.5 });
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(3.35, 3.5, 0.62, 40, 1, true), M.marble);
  rim.position.set(0, 0.31, 0); rim.castShadow = true; fh.add(rim);
  const rimTop = new THREE.Mesh(new THREE.TorusGeometry(3.33, 0.11, 8, 48), M.stoneTop);
  rimTop.rotation.x = Math.PI / 2; rimTop.position.set(0, 0.62, 0); fh.add(rimTop);
  const floorOfBasin = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.3, 0.12, 40), M.marbleDark);
  floorOfBasin.position.set(0, 0.06, 0); fh.add(floorOfBasin);
  const water = new THREE.Mesh(new THREE.CylinderGeometry(3.26, 3.26, 0.06, 44), waterMat);
  water.position.set(0, 0.50, 0); fh.add(water);
  // 중앙 기둥 + 2단·3단 수반
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.62, 1.0, 24), M.marble);
  pedestal.position.set(0, 1.0, 0); pedestal.castShadow = true; fh.add(pedestal);
  const bowl2 = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.15, 0.34, 32), M.stoneTop);
  bowl2.position.set(0, 1.62, 0); bowl2.castShadow = true; fh.add(bowl2);
  const water2 = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.42, 0.05, 32), waterMat);
  water2.position.set(0, 1.79, 0); fh.add(water2);
  const stem2 = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.30, 0.55, 20), M.marble);
  stem2.position.set(0, 2.03, 0); fh.add(stem2);
  const bowl3 = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.55, 0.22, 26), M.stoneTop);
  bowl3.position.set(0, 2.38, 0); bowl3.castShadow = true; fh.add(bowl3);
  const water3 = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.04, 26), waterMat);
  water3.position.set(0, 2.49, 0); fh.add(water3);
  const nozzleTop = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.10, 0.22, 12), M.brass);
  nozzleTop.position.set(0, 2.60, 0); fh.add(nozzleTop);
  // 수중 은은한 조명
  for (const [dx, dz] of [[1.9, 1.9], [-1.9, -1.9]]) {
    const l = new THREE.PointLight(0x9fe0ff, 5.5, 6.0, 2);
    l.position.set(dx, 0.62, dz);
    fh.add(l);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.16, 12), new THREE.MeshBasicMaterial({ color: 0xd8f4ff }));
    disc.rotation.x = -Math.PI / 2; disc.position.set(dx, 0.54, dz); fh.add(disc);
  }
  // ── 물줄기 파티클 (중앙 제트 + 8방향 아치) — 분수 그룹 안 로컬 좌표
  const dropTex = TEX.glowTex ? TEX.glowTex() : null;
  const dropMat = new THREE.PointsMaterial({ map: dropTex, color: 0xdff2ff, size: 0.085, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  const ARCS = 8, PER = 16, JET = 46;
  const total = ARCS * PER + JET;
  const fgeo = new THREE.BufferGeometry();
  const fpos = new Float32Array(total * 3);
  fgeo.setAttribute('position', new THREE.BufferAttribute(fpos, 3));
  const fountain = new THREE.Points(fgeo, dropMat);
  fountain.frustumCulled = false;
  fh.add(fountain);
  const streams = [];
  for (let a = 0; a < ARCS; a++) {
    const ang = (a / ARCS) * Math.PI * 2;
    streams.push({ kind: 'arc', ang, phase: Math.random() });
  }
  const fx = { pts: fountain, geo: fgeo, streams, t: 0, dropTex };
  W.fountainFx = fx;
  W.fountainJet = bowl3;
  W.updateFountain = (dt) => {
    if (!fountain.visible) return;
    fx.t += dt;
    const p = fgeo.attributes.position.array;
    let i = 0;
    for (const st of streams) {
      for (let k = 0; k < PER; k++, i++) {
        const u = ((fx.t * 0.55 + st.phase + k / PER) % 1);
        const spread = 0.55 + u * 0.45;
        const r = 0.55 + u * 2.55;
        const y = 2.55 + Math.sin(u * Math.PI) * 1.15 - u * 1.95;
        p[i * 3] = Math.cos(st.ang) * r * spread;
        p[i * 3 + 1] = Math.max(0.55, y);
        p[i * 3 + 2] = Math.sin(st.ang) * r * spread;
      }
    }
    for (let k = 0; k < JET; k++, i++) {
      const u = ((fx.t * 1.15 + k / JET) % 1);
      const y = 2.62 + Math.sin(u * Math.PI) * 0.95 - u * 0.95;
      p[i * 3] = Math.cos(u * 9.0) * 0.06;
      p[i * 3 + 1] = Math.max(2.5, y);
      p[i * 3 + 2] = Math.sin(u * 9.0) * 0.06;
    }
    fgeo.attributes.position.needsUpdate = true;
  };
  // 광장 벤치 — 정문~분수 통로를 비우고, 광장 좌우 뒤편에만 놓는다
  W.plazaCols = [];
  for (const [bx, bz, ry] of [[-6.3, 20.6, Math.PI / 2], [6.3, 20.6, -Math.PI / 2]]) {
    const bench = new THREE.Group();
    bench.position.set(bx, 0, bz); bench.rotation.y = ry; PZ.add(bench);
    addBox(bench, 1.6, 0.12, 0.5, M.walnutLight, 0, 0.45, 0, { receive: false });
    addBox(bench, 0.12, 0.45, 0.42, M.darkMetal, -0.64, 0.22, 0, { receive: false });
    addBox(bench, 0.12, 0.45, 0.42, M.darkMetal, 0.64, 0.22, 0, { receive: false });
    addBox(bench, 0.12, 0.45, 0.42, M.darkMetal, 0, 0.22, 0, { receive: false });
    W.plazaCols.push(W.addCollider(bx - 0.32, bx + 0.32, bz - 0.85, bz + 0.85, { floor: 0, tag: 'plaza-bench', active: false }));
  }
  // 분수 콜라이더 — 축소·이동한 새 위치 기준 (x ±2.52, z 23.3~28.3)
  W.fountainCol = W.addCollider(FCX - 3.5 * FS, FCX + 3.5 * FS, FCZ - 3.5 * FS, FCZ + 3.5 * FS, { floor: 0, tag: 'fountain', active: false });
  W.setRegion = (id) => {
    const r = id || 'city';
    for (const k of Object.keys(W.regionGroups)) W.regionGroups[k].visible = (k === r);
    if (W.fountainCol) { W.fountainCol.active = (r === 'plaza'); }
    if (W.plazaCols) for (const c of W.plazaCols) c.active = (r === 'plaza');
    W.currentRegion = r;
    if (W.navDirty !== undefined) W.navDirty = true;
  };
  // 가로등 · 가로수 (도로변)
  for (let i = -11; i <= 11; i++) {
    if (i === 0) continue;   // x=0 기둥은 광장 분수대 정면에 겹쳐 보여 제외
    const x = i * 12;
    // 기둥 → 앞으로 뻗는 암 → 암 끝에 매달린 등 머리 (셋이 실제로 붙어 있게)
    addBox(scene, 0.14, 6.0, 0.14, M.darkMetal, x, 3.0, P.roadZ - 1.6, { receive: false });
    addBox(scene, 0.1, 0.12, 1.3, M.darkMetal, x, 5.94, P.roadZ - 1.6 + 0.65, { receive: false });
    addBox(scene, 0.34, 0.16, 0.46, M.darkMetal, x, 5.9, P.roadZ - 0.3, { receive: false });
    addBox(scene, 0.3, 0.06, 0.4, M.lightPanel, x, 5.8, P.roadZ - 0.3, { receive: false });
    const lampGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glowTex(), color: 0xffe0a0, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    lampGlow.scale.set(1.8, 1.8, 1); lampGlow.position.set(x, 5.75, P.roadZ - 0.3); scene.add(lampGlow);
    if (i % 2 === 0) {
      const p = makePlant(M, 1.5); p.position.set(x + 6, 0, P.roadZ - 3.4); scene.add(p);
      W.addCollider(x + 6 - 0.4, x + 6 + 0.4, P.roadZ - 3.8, P.roadZ - 3.0, { floor: 0, tag: 'tree' });
    }
  }
  // 건물 외벽 몰딩 · 간접등 — 민무늬 베이지 벽이 밋밋하지 않게
  //   ※ 2단계 2트랙(매장 1.35배 확장) 이후에도 이 띠만 옛 좌표(x = ±13.16)에 남아 있었다.
  //      그 값은 확장 전 외벽(반폭 13.0) 자리라 매장 안으로 들어와 26m 검은 석재 바와
  //      주름 패널·황동 기둥이 1F 홀을 가로질렀다. 지금 외벽(L.floor.x2) 바깥면에만 깐다.
  const OUTW = L.floor.x2 + 0.17;
  const bandZ1 = L.floor.z1 + 1.8, bandZ2 = L.floor.z2 - 1.8;
  const segN = Math.max(1, Math.round((bandZ2 - bandZ1) / 4.4));
  const segStep = (bandZ2 - bandZ1) / segN;
  for (const sx of [-1, 1]) {
    const wx = sx * OUTW;
    for (let i = 0; i < segN; i++) {
      const z = bandZ1 + segStep * (i + 0.5);
      addBox(scene, 0.08, 0.55, segStep - 0.4, M.marble, wx, 1.05, z, { receive: false });
      addBox(scene, 0.1, 0.06, segStep - 0.3, M.brassDim, wx, 1.36, z, { receive: false });
      addBox(scene, 0.08, 0.04, segStep - 0.5, M.cove, wx + sx * 0.03, 3.34, z, { cast: false, receive: false });
      addBox(scene, 0.06, 2.0, 0.16, M.brassDim, wx + sx * 0.02, 2.3, z - segStep / 2 + 0.25, { receive: false });
      addBox(scene, 0.06, 2.0, 0.16, M.brassDim, wx + sx * 0.02, 2.3, z + segStep / 2 - 0.25, { receive: false });
    }
    addBox(scene, 0.12, 0.22, bandZ2 - bandZ1, M.stoneTop, wx, 4.9, (bandZ1 + bandZ2) / 2, { receive: false });
  }
  // 구름
  for (let i = 0; i < 14; i++) {
    const c = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glowTex(), color: 0xf6e6d2, transparent: true, opacity: 0.28, depthWrite: false }));
    c.scale.set(22 + Math.random() * 26, 8 + Math.random() * 5, 1);
    c.position.set(-80 + Math.random() * 160, 24 + Math.random() * 18, 70 + Math.random() * 30);
    scene.add(c);
  }
  // 맞은편 상가 — 유리 쇼윈도 · 창문 불빛으로 밤에도 통짜 박스로 보이지 않게
  for (let i = 0; i < 4; i++) {
    const sx = -36 + i * 24;
    const facadeTex = TEX.dayFacadeTex(70 + i);
    const litTex2 = TEX.buildingTex(70 + i, 0.55);
    const facadeMat = new THREE.MeshStandardMaterial({ map: facadeTex, emissive: 0xffffff, emissiveMap: litTex2, emissiveIntensity: 0.0, roughness: 0.85 });
    W.cityMats.push(facadeMat);
    const b = new THREE.Mesh(new THREE.BoxGeometry(16, 9, 10), facadeMat);
    b.position.set(sx, 4.5, P.roadZ + 14);
    scene.add(b);
    // 1층 유리 쇼윈도 — 은은한 발광
    const winMat = new THREE.MeshStandardMaterial({ color: 0xffe8c0, emissive: 0xffd9a0, emissiveIntensity: 0.85, roughness: 0.25, metalness: 0.2 });
    for (let k = 0; k < 3; k++) {
      addBox(scene, 3.4, 2.3, 0.12, winMat, sx - 5.4 + k * 5.4, 1.45, P.roadZ + 9.0, { receive: false });
    }
    addBox(scene, 16.2, 0.25, 0.6, M.brassDim, sx, 3.05, P.roadZ + 8.95, { receive: false });
    const t = signPlane(11, 2.2, ['CAFE', 'MARKET', 'BOOKS', 'CINEMA'][i], 'STREET', { tone: 'light', glow: 0.45 });
    t.position.set(sx, 6.4, P.roadZ + 8.95);
    t.rotation.y = Math.PI;
    scene.add(t);
    // 상가 옆 가로수 (허공 방지 + 원경 실루엣)
    for (const dx of [-9.2, 9.2]) {
      const tr = makePlant(M, 1.9); tr.position.set(sx + dx, 0, P.roadZ + 9.6); scene.add(tr);
    }
  }
}
