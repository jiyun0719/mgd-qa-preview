// B2~5F 7개 층의 3D 셸·테마 공간·화장실/수유실/미화실을 절차적으로 짓는다.
// 각 층은 하나의 THREE.Group 으로 묶여 층 이동 시 visible 만 전환된다(렉 방지).
import * as THREE from 'three';
import * as TEX from './textures.js';
import { L, STAIRS, EXP, spreadGroup, spreadRect, FLOORS, FLOOR_BY_ID, floorY, stripSpans, CEIL_HOLES, PRAMP, B1_STAIRS, B1_HOLE, B1_HOLES, ELEV_CAB, REST_BLOCKS, REST_ANNEX_D } from './layout.js';
import { mountGLB } from './glb.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

// 사각 영역에서 구멍(h)을 빼고 남은 사각형 조각들
export function rectMinusHole(x1, x2, z1, z2, h) {
  if (!h || h.x2 <= x1 || h.x1 >= x2 || h.z2 <= z1 || h.z1 >= z2) return [[x1, x2, z1, z2]];
  const hx1 = Math.max(x1, h.x1), hx2 = Math.min(x2, h.x2), hz1 = Math.max(z1, h.z1), hz2 = Math.min(z2, h.z2);
  const out = [];
  if (hz1 - z1 > 0.05) out.push([x1, x2, z1, hz1]);
  if (z2 - hz2 > 0.05) out.push([x1, x2, hz2, z2]);
  if (hx1 - x1 > 0.05) out.push([x1, hx1, hz1, hz2]);
  if (x2 - hx2 > 0.05) out.push([hx2, x2, hz1, hz2]);
  return out;
}

const cache = new Map();
function boxGeo(w, h, d) {
  const k = `${w.toFixed(2)}|${h.toFixed(2)}|${d.toFixed(2)}`;
  if (!cache.has(k)) cache.set(k, new THREE.BoxGeometry(w, h, d));
  return cache.get(k);
}
function addBox(parent, w, h, d, mat, x, y, z, o = {}) {
  const m = new THREE.Mesh(boxGeo(w, h, d), mat);
  m.position.set(x, y, z);
  if (o.ry) m.rotation.y = o.ry;
  if (o.rx) m.rotation.x = o.rx;
  m.castShadow = o.cast !== false;
  m.receiveShadow = o.receive !== false;
  parent.add(m);
  return m;
}
function plane(w, h, mat, o = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.rotation.x = o.rx ?? 0; m.rotation.y = o.ry ?? 0;
  m.castShadow = false; m.receiveShadow = o.receive ?? true;
  return m;
}
function signMat(tex, i = 0.6) {
  return new THREE.MeshStandardMaterial({
    map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: i,
    roughness: 0.55, metalness: 0.08,
    transparent: true, depthWrite: false, alphaTest: 0.01,
    side: THREE.DoubleSide,
  });
}
// 간판 — 투명 배경 스카시 레터링. 3D 평면 비율에 캔버스를 맞춰 글자 찌그러짐을 없앤다.
function signPlane(w, h, main, sub, o = {}) {
  const { glow = 0.5, px, mesh = {}, ...tex } = o;
  // d22: 전 층 간판 공통 해상도 규칙 — 최소 512px · 200px/m · 최대 1536px (textures.js SIGN)
  const res = TEX.signRes(w, h, px);
  const t = TEX.signTexAspect(main, sub, w / h, { px: res, ...tex });
  const m = plane(w, h, signMat(t, glow), { receive: false, ...mesh });
  m.userData.sign = { main, sub: sub || '', tone: tex.tone || 'light', w, h, aspect: +(w / h).toFixed(3), tex: [t.image.width, t.image.height] };
  return m;
}

/* ================= P1: B1 정적 메시 병합 =================
   재질별·공간 구역별로 정적 불투명 메시를 하나의 BufferGeometry 로 합쳐 draw call 을 줄인다.
   · 분리 유지: 유리/투명, 발광(emissive), 간판(투명 텍스처), GLB 마운트(glbMount:/glb:), 상품 슬롯·하이라이트,
     상호작용(W.interactables), InstancedMesh, userData.noMerge(코드 폴백 빵·과일) — 손대지 않는다.
   · castShadow/receiveShadow 플래그가 다르면 다른 버킷으로 합쳐 그림자 캐스터 구성을 보존한다.
   · opts.zone(x,z) 로 공간 구역을 나눠 구역별로 합친다 → 프러스텀 컬링 유지. */
export function mergeStaticGroup(root, opts = {}) {
  const skipSet = opts.skip || null;
  const zoneOf = opts.zone || (() => 'all');
  const stats = { before: 0, removed: 0, merged: 0, materials: 0, zones: {} };
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const wp = new THREE.Vector3();
  const collect = (o) => {
    if (o.userData && o.userData.noMerge) return;
    if (o.name && (o.name.startsWith('glbMount:') || o.name.startsWith('glb:'))) return;
    if (o.isInstancedMesh) return;
    if (skipSet && skipSet.has(o)) return;
    if (o.isMesh) {
      stats.before++;
      const m = o.material;
      let ok = !o.isSkinnedMesh && m && !Array.isArray(m) && o.visible !== false && o.frustumCulled !== false;
      if (ok && (m.transparent || (m.opacity !== undefined && m.opacity < 0.999) || (m.alphaTest || 0) > 0)) ok = false;
      if (ok && m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.01 && (m.emissiveIntensity === undefined ? 1 : m.emissiveIntensity) > 0.05) ok = false;
      if (ok && o.userData && (o.userData.sign || o.userData.glb)) ok = false;
      if (ok && (!o.geometry || !o.geometry.attributes || !o.geometry.attributes.position || !o.geometry.attributes.normal)) ok = false;
      if (ok) {
        let g = o.geometry.clone();
        const rel = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
        g.applyMatrix4(rel);
        if (g.index) { const ng = g.toNonIndexed(); g.dispose(); g = ng; }
        for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
        if (!g.attributes.uv) {
          const n = g.attributes.position.count;
          g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
        }
        wp.setFromMatrixPosition(o.matrixWorld);
        const zone = zoneOf(wp.x, wp.z);
        const key = `${m.uuid}|${zone}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}`;
        let b = buckets.get(key);
        if (!b) { b = { material: m, zone, cast: !!o.castShadow, receive: !!o.receiveShadow, geoms: [], meshes: [] }; buckets.set(key, b); }
        b.geoms.push(g); b.meshes.push(o);
      }
    }
    for (const c of o.children) collect(c);
  };
  collect(root);
  let removed = 0;
  for (const b of buckets.values()) {
    let merged = null;
    try { merged = mergeGeometries(b.geoms, false); } catch (e) { merged = null; }
    if (!merged) { for (const gg of b.geoms) gg.dispose(); continue; }
    merged.computeBoundingSphere(); merged.computeBoundingBox();
    const mesh = new THREE.Mesh(merged, b.material);
    mesh.name = 'b1-merged';
    mesh.castShadow = b.cast; mesh.receiveShadow = b.receive;
    mesh.matrixAutoUpdate = false;
    mesh.userData.b1Merged = { count: b.geoms.length, zone: b.zone };
    root.add(mesh);
    for (const o of b.meshes) { if (o.parent) o.parent.remove(o); removed++; }
    for (const gg of b.geoms) gg.dispose();
    stats.merged++; stats.materials++;
    stats.zones[b.zone] = (stats.zones[b.zone] || 0) + b.geoms.length;
  }
  stats.removed = removed;
  return stats;
}

/* ================= 재질 ================= */
function themeMaterials(def, M) {
  const t = def.theme;
  // Phase A: 층별 포인트 색 대비 정리 — 공용 3색(크림·딥그린·골드) 위에 층별 포인트 하나씩만 얹는다.
  if (t === 'food') {
    // g9 B1 식품관 — 대형 그레이 스톤 타일(약 0.9m) + 웜화이트 벽 + 차콜 포인트(#262626)
    //   ※ B1 전용 재질 (themeMaterials('food') 는 B1 에서만 호출 — 다른 층 톤에 영향 없음)
    return {
      floor: new THREE.MeshPhysicalMaterial({ map: TEX.stoneTileTex(), color: 0xffffff, roughness: 0.5, metalness: 0.04, clearcoat: 0.3, clearcoatRoughness: 0.3, envMapIntensity: 0.75 }),
      wall: new THREE.MeshStandardMaterial({ color: 0xe4d8c2, roughness: 0.9 }),
      accent: new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.55, metalness: 0.35 }),   // B1 포인트: 차콜 스틸
      cove: new THREE.MeshStandardMaterial({ color: 0xfff3e0, emissive: 0xffd9a6, emissiveIntensity: 1.6, roughness: 0.5 }),
    };
  }
  if (t === 'living') {
    return {
      floor: new THREE.MeshPhysicalMaterial({ map: TEX.parquetTex(), color: 0xdcc6a8, roughness: 0.5, clearcoat: 0.3, envMapIntensity: 0.7 }),
      wall: new THREE.MeshStandardMaterial({ color: 0xf3ecdf, roughness: 0.9 }),
      accent: new THREE.MeshStandardMaterial({ color: 0x2a5244, roughness: 0.48, metalness: 0.2 }),   // 3F 포인트: 딥그린 + 골드
      cove: new THREE.MeshStandardMaterial({ color: 0xfff4e4, emissive: 0xffe2b4, emissiveIntensity: 1.5, roughness: 0.5 }),
    };
  }
  if (t === 'culture') {
    return {
      floor: new THREE.MeshPhysicalMaterial({ color: 0xe0d6e4, roughness: 0.5, clearcoat: 0.3, envMapIntensity: 0.6 }),
      wall: new THREE.MeshStandardMaterial({ color: 0xefe8f2, roughness: 0.92 }),
      accent: new THREE.MeshStandardMaterial({ color: 0x5c3a5e, roughness: 0.48, metalness: 0.15 }),  // 4F 포인트: 플럼(밝은 벽과 대비)
      cove: new THREE.MeshStandardMaterial({ color: 0xfdf0ff, emissive: 0xe8c2f0, emissiveIntensity: 1.4, roughness: 0.5 }),
    };
  }
  if (t === 'cinema') {
    // 5F 는 다른 층보다 어둡게 보였다 — 벽·바닥 알베도를 올리고 거칠기를 낮춰
    // 간접광이 벽에 부딪혀 퍼지게 한다.
    // 2026-12-15: 분홍 빛을 한 단계 죽인 차분한 시네마 톤(버건디 + 웜 그레이지).
    return {
      floor: new THREE.MeshStandardMaterial({ color: 0x564845, roughness: 0.84, envMapIntensity: 0.7 }),
      wall: new THREE.MeshStandardMaterial({ color: 0x6a5c54, roughness: 0.88, envMapIntensity: 0.65 }),
      accent: new THREE.MeshStandardMaterial({ color: 0xd8b46c, roughness: 0.28, metalness: 0.72 }),   // 5F 포인트: 골드 + 딥그린 소품
      cove: new THREE.MeshStandardMaterial({ color: 0xffe2b4, emissive: 0xffc078, emissiveIntensity: 1.8, roughness: 0.5 }),
    };
  }
  if (t === 'parking') {
    return {
      floor: new THREE.MeshStandardMaterial({ map: TEX.asphaltTex(), color: 0x8a8a90, roughness: 0.96 }),
      wall: new THREE.MeshStandardMaterial({ color: 0x8c8a86, roughness: 0.95 }),
      accent: new THREE.MeshStandardMaterial({ color: 0xd8b24a, roughness: 0.5 }),
      cove: new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0xffe6bc, emissiveIntensity: 1.2, roughness: 0.5 }),
    };
  }
  return {
    floor: new THREE.MeshPhysicalMaterial({ color: 0xe9e2d4, roughness: 0.5, clearcoat: 0.3 }),
    wall: new THREE.MeshStandardMaterial({ color: 0xefe8da, roughness: 0.9 }),
    accent: new THREE.MeshStandardMaterial({ color: 0xc9a45c, roughness: 0.4, metalness: 0.6 }),
    cove: new THREE.MeshStandardMaterial({ color: 0xfff4e0, emissive: 0xffe2b4, emissiveIntensity: 1.5, roughness: 0.5 }),
  };
}

/* ================= 메인 ================= */
export function buildFloors(scene, W) {
  const M = W.M;
  W.floorGroups = {};
  W.floorCeils = {};
  W.floorLights = {};
  W.floorDefs = FLOOR_BY_ID;
  W.restrooms = {};

  // 1F·2F 는 기존 월드를 쓰므로 그룹만 만들어 두고, 부스·계산대를 나중에 옮겨 담는다.
  for (const def of FLOORS) {
    const g = new THREE.Group();
    g.name = 'floor-' + def.id;
    scene.add(g);
    W.floorGroups[def.id] = g;
    W.floorCeils[def.id] = [];
    W.floorLights[def.id] = [];
  }
  // 2F 천장(ceil2F)은 반드시 배열 초기화 뒤에 넣는다 — 앞에 넣으면 아래 루프가 [] 로 덮어써
  //   2F 화장실 탑뷰에서 천장이 그대로 남아 베이지색으로 가려졌다.
  if (W.ceil2F && W.ceil2F.length) W.floorCeils['2F'] = W.ceil2F.slice();

  for (const id of ['B2', 'B1', '3F', '4F', '5F']) buildFloor(scene, W, FLOOR_BY_ID[id], M);

  // d38: 화장실·수유실·미화실은 6개 층 모두 동쪽 외벽 안쪽으로 매립 — 문틀·간판만 외벽에서 0.35m 돌출,
  //   내부 공간은 외벽 밖으로 4.8m 깊이 파고든다. (REST_BLOCKS 좌표)
  for (const fid of ['1F', '2F', '3F', '4F', '5F', 'B1']) {
    const rb = REST_BLOCKS[fid];
    W.restrooms[fid] = buildRestroomUnit(scene, W, {
      floor: FLOOR_BY_ID[fid].code, x1: rb.x1, x2: rb.x2, z1: rb.z1, z2: rb.z2, id: fid, label: fid, wallX: rb.wallX, embedded: true,
    });
  }

  // 1F·2F 는 메인 월드라 층그룹 Y가 0 이지만, 엘리베이터 코어는 7개 층 모두 같은 위치에 있어야 한다
  buildElevatorCore(scene, W, FLOOR_BY_ID['1F'], W.floorGroups['1F'], M);
  const g2f = new THREE.Group(); g2f.position.y = FLOOR_BY_ID['2F'].y; W.floorGroups['2F'].add(g2f);
  buildElevatorCore(scene, W, FLOOR_BY_ID['2F'], g2f, M);

  // 1F 화장실 안내 지점(손님 AI가 쓰는 좌표) — 유닛 서쪽 문 앞(새 매립 문틀 앞 = x1 - 0.9)
  W.restroom = { x: REST_BLOCKS['1F'].x1 - 0.9, z: -3.4, door: { x: REST_BLOCKS['1F'].x1 - 0.9, z: -3.4 }, floor: 0 };

  W.floorByName = (code) => FLOORS.find((f) => f.code === code) || FLOORS[2];

  W.setFloorView = (code) => {
    // Phase A: 3F~5F 아트리움 난간에서 내려다볼 때 1F·2F 매장(부스·간판·진열장)도 보이게 유지한다.
    //   대신 비현재 층은 castShadow/receiveShadow를 꺼 렉을 줄인다(캐시 목록 토글 — 매 프레임 traverse 없음).
    const lookDown = code === 3 || code === 4 || code === 5;
    for (const def of FLOORS) {
      const pair12 = (code === 0 || code === 1) && (def.code === 0 || def.code === 1);
      // 4F·5F 난간에서 내려다볼 때 아래층(1F·2F·3F…) 바닥이 모두 보이게 — 3F 가 숨겨져 아트리움 둘레가 검은 허공으로 보이던 문제
      const fromAbove = lookDown && def.code < code && def.code >= 0 && def.code !== 2;
      const on = def.code === code || pair12 || fromAbove;
      const g = W.floorGroups[def.id];
      if (g) g.visible = on;
      for (const l of W.floorLights[def.id] || []) l.visible = on;
      if (g && on) {
        if (!g.userData._shCache) {
          const list = [];
          g.traverse((o) => { if (o.isMesh) { if (o.userData._c0 === undefined) o.userData._c0 = o.castShadow; if (o.userData._r0 === undefined) o.userData._r0 = o.receiveShadow; list.push(o); } });
          g.userData._shCache = list;
        }
        const cur = (def.code === code) || (code === 1 && def.code === 0) || (code === 2 && (def.code === 0 || def.code === 1));
        for (const m of g.userData._shCache) {
          m.castShadow = cur && m.userData._c0;
          m.receiveShadow = cur && m.userData._r0;
        }
      }
    }
    // 1F·2F 부스/계산대/화장실은 그룹으로 옮겨 두었으므로 그룹 visible 로 함께 꺼진다
    if (W.setFloor2Lights) W.setFloor2Lights(code === 1 || code === 2);
    // 화장실 블록 자리(동쪽 외벽) 개구부 덮개 — 블록이 속한 층 그룹이 숨겨질 때만 덮는다
    if (W.towerRestFills) for (const f of W.towerRestFills) {
      const fg = W.floorGroups[f.fid];
      f.group.visible = !(fg && fg.visible);
    }
    W.viewFloor = code;
  };

  // 천장 오픈 탑뷰 — 위에서 내려다보므로 모든 층의 천장과 위층 슬래브를 숨긴다.
  //   예전엔 현재 층 천장만 숨겨, 1F 화장실 탑뷰를 위에서 보면 2F 천장(7.75m)이 덮고 있었다(제보 25)
  //   탑뷰 위층은 통째로 숨긴다 — 2F 바닥에 선 부스가 아래층 화장실을 가린다.
  W.setTopView = (on, code) => {
    const c = code == null ? 0 : code;
    const baseY = floorY(c);
    for (const def of FLOORS) {
      for (const m of W.floorCeils[def.id] || []) m.visible = !on;
      const g = W.floorGroups[def.id];
      if (g && on) g.visible = !(def.y > baseY + 0.01);
    }
    // 2F 슬래브(층간 바닥)는 1F·B1 탑뷰에서는 가림막이지만, 2F 이상 탑뷰에서는 지금 내려다보는 바닥이라 남긴다
    for (const m of W.topBlockers || []) m.visible = !(on && baseY < floorY(1) - 0.01);
    // 상층부 외관 타워(밴드·옥상)는 탑뷰 카메라 위/주변을 덮으므로 통째로 숨겼다가 복구
    if (W.tower && W.tower.group) {
      if (on) W.tower.group.visible = false;
      else { W.tower.group.visible = true; if (W.setTowerHeight) W.setTowerHeight(W.towerCount || 0); }
    }
    if (!on) W.setFloorView(c === 2 ? 2 : (c == null ? 0 : c));
  };

  W.setFloorView(0);
  return W;
}

/* ================= 층 하나 ================= */
function buildFloor(scene, W, def, M) {
  const y = def.y;
  const g = W.floorGroups[def.id];
  g.position.y = y; // 층 높이만큼 그룹을 올리고 내부는 로컬 좌표로 짓는다
  const T = themeMaterials(def, M);
  // d35: B2 지하주차장은 건물 외곽과 별도로 지하에 훨씬 넓은 전용 외곽을 쓴다.
  const FB = def.id === 'B2' ? L.b2 : L.floor;
  const X1 = def.id === 'B2' ? FB.x1 : FB.x1 + 0.4, X2 = def.id === 'B2' ? FB.x2 : FB.x2 - 0.4;
  const Z1 = def.id === 'B2' ? FB.z1 : FB.z1 + 0.4, Z2 = def.id === 'B2' ? FB.z2 : FB.z2 + 0.9;
  const H = 3.55;
  const isBasement = def.code < 0;
  const A = L.atrium;
  const RB = REST_BLOCKS[def.id] || null;   // d38: 이 층 화장실 매립 블록(없으면 null — 2F·1F는 별도 셸)

  // ── 바닥
  const slab = (x1, x2, z1, z2) => {
    if (x2 - x1 < 0.05 || z2 - z1 < 0.05) return;
    const p = plane(x2 - x1, z2 - z1, T.floor, { rx: -Math.PI / 2 });
    p.position.set((x1 + x2) / 2, 0.01, (z1 + z2) / 2);
    g.add(p);
    // 걸레받이
    addBox(g, x2 - x1, 0.12, 0.06, T.accent, (x1 + x2) / 2, 0.06, z1 + 0.03, { receive: false });
  };
  // 3F 이상은 아트리움 보이드가 2F 천장에서 닫혔었다 — 지금은 5F 바닥까지 똑같이 뚫어
  //   1층에서 위층까지 시원하게 올려다보이게 한다(제보 24). 둘레에는 층마다 난간을 두른다.
  const atriumOpen = def.code >= 3;
  const aParts = (x1, x2, z1, z2) => {
    if (!atriumOpen) return [[x1, x2, z1, z2]];
    const out = [];
    const ax1 = Math.max(x1, A.x1), ax2 = Math.min(x2, A.x2);
    const az1 = Math.max(z1, A.z1), az2 = Math.min(z2, A.z2);
    out.push([x1, x2, z1, az1]);
    out.push([x1, x2, az2, z2]);
    out.push([x1, ax1, az1, az2]);
    out.push([ax2, x2, az1, az2]);
    return out.filter(([a, b, c, d]) => b - a > 0.05 && d - c > 0.05);
  };
  // B1 바닥은 구멍 없이 꽉 찬 나무 마루로 깐다(지윤 님 제보: 에스컬레이터 밑에 허연 회색 구멍이 보였다).
  //   개구부(B1_HOLE)는 1F 바닥과 B1 천장에만 뚫려 있다.
  for (const [a, b, c, d] of aParts(X1, X2, Z1, Z2)) slab(a, b, c, d);
  // d38: 화장실 블록 바닥 — 동쪽 외벽 밖으로 파고든 몸체+부속(수유실·미화실) 자리
  if (RB) slab(X2, RB.x2 + 0.2, RB.z1 - 0.15, RB.az2 + 0.15);

  // ── 외벽 + 천장
  addBox(g, X2 - X1, H, 0.22, T.wall, 0, H / 2, Z1 - 0.11);
  if (def.code === 3 || def.code === 4 || def.code === 5) {
    // Phase A: 3F·4F·5F 남쪽 정면 외벽에 큰 창 개구부(허리 0.95m~상단 2.95m)를 뚫고 투명 유리를 끼운다.
    //   예전엔 통짜 회색 벽 + 바깥 리본 판이라 창밖 도시가 전혀 보이지 않았다.
    const sill = 0.95, head = 2.95;
    const wallS = new THREE.MeshStandardMaterial({ color: 0xeee5d3, roughness: 0.9 });
    addBox(g, X2 - X1, sill, 0.22, wallS, 0, sill / 2, Z2 + 0.11, { receive: true });
    addBox(g, X2 - X1, H - head, 0.22, wallS, 0, (H + head) / 2, Z2 + 0.11, { receive: true });
    const winMat = new THREE.MeshPhysicalMaterial({ color: 0xcfe6f4, roughness: 0.04, metalness: 0.0, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.6 });
    // 벽 기둥(창 사이) — d31: 개구부 폭을 기둥 안쪽 경계에서 정확히 계산해 창틀(상·하·좌·우)이
    //   개구부 끝 벽면까지 꼭 닿게 한다(예전엔 paneW 5.9 고정이라 끝에서 0.07~0.2m씩 모자라고
    //   프레임이 벽면보다 0.07m 안쪽에 박혀 원근상 끊겨 보였다).
    const pierW = 0.66;
    const pierXs = [-16.9, -10.05, -3.35, 3.35, 10.05, 16.9];
    for (const px of pierXs) addBox(g, pierW, head - sill, 0.26, wallS, px, (sill + head) / 2, Z2 + 0.11, { receive: true });
    const openings = [];
    for (let i = 0; i < pierXs.length - 1; i++) {
      const a = pierXs[i] + pierW / 2, b = pierXs[i + 1] - pierW / 2;
      if (b - a > 0.2) openings.push([a, b]);
    }
    // 창틀은 벽·기둥 안쪽 면(Z2-0.02)보다 살짝 앞으로 나오게(Z2-0.02 중심, 깊이 0.14) 둔다.
    const frameZ = Z2 - 0.02, frameD = 0.14, frameT = 0.07;
    for (const [x1, x2] of openings) {
      const w = x2 - x1, cx = (x1 + x2) / 2;
      const pane = plane(w, head - sill, winMat, { receive: false });
      pane.position.set(cx, (sill + head) / 2, Z2 + 0.06);
      pane.castShadow = false;
      g.add(pane);
      // 황동 창틀 — 상·하 가로대는 개구부 폭 그대로, 좌·우 세로대는 개구부 양끝에 정확히 붙인다
      addBox(g, w, frameT, frameD, M.brassDim, cx, sill + frameT / 2, frameZ, { receive: false, cast: false });
      addBox(g, w, frameT, frameD, M.brassDim, cx, head - frameT / 2, frameZ, { receive: false, cast: false });
      addBox(g, frameT, head - sill, frameD, M.brassDim, x1 + frameT / 2, (sill + head) / 2, frameZ, { receive: false, cast: false });
      addBox(g, frameT, head - sill, frameD, M.brassDim, x2 - frameT / 2, (sill + head) / 2, frameZ, { receive: false, cast: false });
      // 내부 세로 몰리언 2개 — 개구부를 3등분
      for (const t of [1 / 3, 2 / 3]) addBox(g, 0.05, head - sill - frameT * 2, frameD * 0.8, M.brassDim, x1 + w * t, (sill + head) / 2, frameZ, { receive: false, cast: false });
      // 창턱 선반 — 개구부 폭 + 양끝 기둥 안쪽까지
      addBox(g, w + 0.12, 0.05, 0.34, M.marblePlain, cx, sill - 0.025, Z2 - 0.05, { receive: false, cast: false });
    }
  } else {
    addBox(g, X2 - X1, H, 0.22, T.wall, 0, H / 2, Z2 + 0.11);
  }
  addBox(g, 0.22, H, Z2 - Z1, T.wall, X1 - 0.11, H / 2, (Z1 + Z2) / 2);
  if (def.id === 'B2') {
    // B2 동벽 — 야외 광장에서 내려오는 경사로 출입구(폭 2.7m)를 뚫는다(제보 14)
    // 램프 착지대 ↔ B2 주차장 개구부 — 착지대 깊이에 맞춰 넓게(PRAMP.open) 뚫는다
    const dz1 = PRAMP.open.z1, dz2 = PRAMP.open.z2, dh = 2.9;
    const seg = (za, zb) => { if (zb - za > 0.05) addBox(g, 0.22, H, zb - za, T.wall, X2 + 0.11, H / 2, (za + zb) / 2); };
    seg(Z1, dz1);
    seg(dz2, Z2);
    addBox(g, 0.22, H - dh, dz2 - dz1, T.wall, X2 + 0.11, dh + (H - dh) / 2, (dz1 + dz2) / 2);
    // 문틀 마감
    addBox(g, 0.3, dh, 0.16, M.brassDim, X2 + 0.11, dh / 2, dz1, { receive: false });
    addBox(g, 0.3, dh, 0.16, M.brassDim, X2 + 0.11, dh / 2, dz2, { receive: false });
    addBox(g, 0.3, 0.16, dz2 - dz1, M.brassDim, X2 + 0.11, dh, (dz1 + dz2) / 2, { receive: false });
  } else if (RB) {
    // d38: 동쪽 외벽 — 화장실 블록 자리는 문틀 뒤로 뚫고(0~3.12m) 북·남 + 상단 띠로 나눠 세운다
    const hz1 = RB.z1 - 0.10, hz2 = RB.az2 + 0.10, hy = 3.12;
    const seg = (za, zb) => { if (zb - za > 0.03) addBox(g, 0.22, H, zb - za, T.wall, X2 + 0.11, H / 2, (za + zb) / 2); };
    seg(Z1, hz1); seg(hz2, Z2);
    addBox(g, 0.22, H - hy, hz2 - hz1, T.wall, X2 + 0.11, hy + (H - hy) / 2, (hz1 + hz2) / 2);
  } else {
    addBox(g, 0.22, H, Z2 - Z1, T.wall, X2 + 0.11, H / 2, (Z1 + Z2) / 2);
  }
  // 시네마(5F)는 검은 천장이 층을 어둡게 보이게 했다 — 밝은 로즈 그레이 천장을 따로 쓴다
  // g9: B1 식품관 — 차콜(#262626) 노출 천장(블랙 트러스·레일 스포트라이트는 buildB1Modern 에서)
  const ceilMat = def.id === 'B1'
    // P1: B1 천장 과도한 어두움 완화 — 차콜 토만 유지하고 알베도를 올려 반사광·트러스가 읽히게(실사 톤 유지)
    ? new THREE.MeshStandardMaterial({ color: 0x47443f, roughness: 0.9, metalness: 0.1, emissive: 0x14120f, emissiveIntensity: 0.6, side: THREE.DoubleSide })
    : def.theme === 'cinema'
    ? new THREE.MeshStandardMaterial({ color: 0x9a908c, roughness: 0.9, emissive: 0x3a3230, emissiveIntensity: 0.16, side: THREE.DoubleSide })
    : M.ceiling;
  const addCeil = (x1, x2, z1, z2) => {
    if (x2 - x1 < 0.05 || z2 - z1 < 0.05) return;
    const p = plane(x2 - x1, z2 - z1, ceilMat, { rx: Math.PI / 2, receive: false });
    p.position.set((x1 + x2) / 2, H, (z1 + z2) / 2);
    g.add(p);
    W.floorCeils[def.id].push(p);
  };
  if (def.id === 'B1') {
    // B1 천장 — d37: 양쪽 웰 아래 1F↔B1 에스컬레이터가 천장을 뚫고 올라가는 구간을 비운다
    //   (램프면+난간이 B1 천장(-0.45)보다 위로 올라오는 z 구간 ≈ z1-0.12 ~ z1+4.6)
    let parts = [[X1, X2, Z1, Z2]];
    for (const s of B1_STAIRS) {
      // 1F↔B1 에스컬레이터 전체 경사 구간(z1~z2) 위를 뚫는다 — 예전엔 z1+4.6 까지만 뚫려
      //   에스컬레이터 중간~끝을 흰 천장판이 덮고 있었다(사용자 제보).
      const h = { x1: s.x1 - 0.08, x2: s.x2 + 0.08, z1: s.z1 - 0.12, z2: s.z2 + 0.05 };
      parts = parts.flatMap(([a, b, c, d]) => rectMinusHole(a, b, c, d, h));
    }
    for (const [a, b, c, d] of parts) addCeil(a, b, c, d);
  } else {
    addCeil(X1, X2, Z1, Z2);
  }
  if (atriumOpen) {
    // 천장도 같은 구멍을 뚫는다 — 이미 깔은 판을 지우고 조각으로 다시 깐다 (최상층 5F 천장은 닫아 둔다)
    if (def.code < 5) {
      const old = W.floorCeils[def.id].pop();
      if (old) { g.remove(old); old.geometry.dispose(); }
      for (const [a, b, c, d] of aParts(X1, X2, Z1, Z2)) addCeil(a, b, c, d);
    }
    // 층 둘레 난간 (유리 + 황동 핸드레일) — 아래층에서 올려다봐도, 이 층에서 내려다봐도 안전하게
    const railY = 0;
    const rail = (x1, x2, z1, z2) => {
      const w = x2 - x1, d = z2 - z1;
      const glass = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w, 0.04), 0.9, Math.max(d, 0.04)), M.glass);
      glass.position.set((x1 + x2) / 2, railY + 0.52, (z1 + z2) / 2);
      glass.castShadow = false; glass.receiveShadow = false;
      g.add(glass);
      addBox(g, Math.max(w, 0.06), 0.06, Math.max(d, 0.06), M.brassDim, (x1 + x2) / 2, railY + 0.99, (z1 + z2) / 2, { receive: false });
      W.addCollider(x1 - 0.03, x2 + 0.03, z1 - 0.03, z2 + 0.03, { floor: def.code, tag: 'atrium-rail' });
    };
    rail(A.x1, A.x2, A.z1 - 0.07, A.z1);
    rail(A.x1, A.x2, A.z2, A.z2 + 0.07);
    rail(A.x1 - 0.07, A.x1, A.z1, A.z2);
    rail(A.x2, A.x2 + 0.07, A.z1, A.z2);
  }

  // ── 층 콜라이더 (외벽) — 서벽은 엘리베이터 카 자리(ELEV_CAB z 범위)를 비워 둔다(d20).
  //   예전엔 서벽 한 줄이 카 문 개구부까지 막아 문이 열려도 들어갈 수 없었다.
  const EZ1 = ELEV_CAB.z1 - 0.16, EZ2 = ELEV_CAB.z2 + 0.16;
  W.addCollider(X1 - 0.3, X1 + 0.1, Z1, EZ1, { floor: def.code, tag: 'wall' });
  W.addCollider(X1 - 0.3, X1 + 0.1, EZ2, Z2, { floor: def.code, tag: 'wall' });
  if (def.id === 'B2') {
    W.addCollider(X2 - 0.1, X2 + 0.3, Z1, PRAMP.open.z1, { floor: def.code, tag: 'wall' });
    W.addCollider(X2 - 0.1, X2 + 0.3, PRAMP.open.z2, Z2, { floor: def.code, tag: 'wall' });
  } else if (RB) {
    // d38: 동쪽 외벽 콜라이더도 화장실 블록 개구부만 비운다(블록 자신의 벽·문 콜라이더가 그 안을 맡는다)
    const hz1 = RB.z1 - 0.10, hz2 = RB.az2 + 0.10;
    if (hz1 - Z1 > 0.05) W.addCollider(X2 - 0.1, X2 + 0.3, Z1, hz1, { floor: def.code, tag: 'wall' });
    if (Z2 - hz2 > 0.05) W.addCollider(X2 - 0.1, X2 + 0.3, hz2, Z2, { floor: def.code, tag: 'wall' });
  } else {
    W.addCollider(X2 - 0.1, X2 + 0.3, Z1, Z2, { floor: def.code, tag: 'wall' });
  }
  W.addCollider(X1, X2, Z1 - 0.3, Z1 + 0.1, { floor: def.code, tag: 'wall' });
  W.addCollider(X1, X2, Z2 - 0.1, Z2 + 0.3, { floor: def.code, tag: 'wall' });

  // ── 코브 조명 — 아트리움 보이드 위를 가로지르지 않게 구간을 나눠 배치
  //   g9: B1 은 차콜 노출 천장 + 레일 스포트라이트로 대체(아래 buildFoodHall → buildB1Modern)
  const coveHoles = def.code >= 3 ? [CEIL_HOLES[0]] : [];
  if (def.id !== 'B1') for (const x of [-8.4, -2.8, 2.8, 8.4]) {
    for (const [za, zb] of stripSpans('z', x, -0.5 - (Z2 - Z1 - 3.4) / 2, -0.5 + (Z2 - Z1 - 3.4) / 2, 0.08, coveHoles)) {
      addBox(g, 0.08, 0.05, zb - za, T.cove, x, H - 0.1, (za + zb) / 2, { cast: false, receive: false });
    }
  }
  if (def.id !== 'B1') for (const z of (def.id === 'B2' ? [-27.0, -21.0, -15.0, -9.0, -3.0, 3.0, 9.0, 15.0, 21.0, 27.0] : [-9.0, -3.0, 3.0, 9.0])) {
    for (const [xa, xb] of stripSpans('x', z, -(X2 - X1 - 3.0) / 2, (X2 - X1 - 3.0) / 2, 0.08, coveHoles)) {
      addBox(g, xb - xa, 0.05, 0.08, T.cove, (xa + xb) / 2, H - 0.1, z, { cast: false, receive: false });
    }
  }
  const lights = [];
  const cine = def.theme === 'cinema';
  const b1 = def.id === 'B1';
  // g9: B1 식품관 — 차콜 천장이라 환경광은 약간 낮추고, 진열대(상품) 위 따뜻한 집중 포인트광(3000~3500K 톤)을 강화
  const amb = new THREE.HemisphereLight(cine ? 0xd6c8c2 : 0xfff2e0, cine ? 0x8f8a86 : 0x8a8078, cine ? 3.6 : b1 ? 2.1 : 2.5);
  amb.position.set(0, H - 0.2, 0);
  g.add(amb);
  const amb2 = new THREE.AmbientLight(b1 ? 0xfff0dc : 0xfff4e8, cine ? 3.2 : b1 ? 1.7 : 2.0);
  g.add(amb2);
  lights.push(amb, amb2);
  const b1Spots = [[-8.0, 16.0], [2.2, 16.0], [12.6, -15.6], [-7.0, -16.8], [0.0, 9.6], [11.5, 2.0]];
  const ptSpots = b1 ? b1Spots : [[-8.0, 7.0], [-8.0, -6.0], [8.0, -6.0], [8.0, 7.0], [0, 0.5]];
  for (const [x, z] of ptSpots) {
    const l = new THREE.PointLight(b1 ? 0xffdfb5 : cine ? 0xffcf9a : 0xffeed6, b1 ? 62 : cine ? 115 : 52, b1 ? 20 : 36, 2);
    l.position.set(x, H - (b1 ? 0.62 : 0.55), z);
    if (b1) l.castShadow = false;
    g.add(l);
    lights.push(l);
  }
  // 밤 시간대 실내 보광(applySkyTime)이 되돌릴 수 있게 기준 세기를 남긴다
  for (const l of lights) l.userData.baseI = l.intensity;
  // 시네마(5F) 벽면 간접조명 — 벽 상단 코브 아래에 발광 띠를 붙여 벽이 검게 죽지 않게 한다
  if (cine) {
    const wash = new THREE.MeshBasicMaterial({ color: 0xffdca8, transparent: true, opacity: 0.5, depthWrite: false });
    for (const z of [-10.5, -5.0, 0.5, 6.0]) {
      for (const [wx, ry] of [[X1 + 0.02, Math.PI / 2], [X2 - 0.02, -Math.PI / 2]]) {
        const w = plane(4.6, 0.5, wash, { ry, receive: false });
        w.position.set(wx, H - 0.52, z);
        g.add(w);
      }
    }
    for (const x of [-6.0, 0.0, 6.0]) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.6), new THREE.MeshBasicMaterial({ color: 0xffe4bc, transparent: true, opacity: 0.42, depthWrite: false }));
      panel.rotation.x = Math.PI / 2;
      panel.position.set(x, H - 0.05, -1.0);
      g.add(panel);
      const panel2 = panel.clone();
      panel2.position.set(x, H - 0.05, -11.6);
      g.add(panel2);
    }
  }
  W.floorLights[def.id] = lights;
  // 천장 라이트 패널(발광) — 어두운 층이 검게 죽지 않게 (d35: B2는 확장 구역 전체에 추가)
  const panelSpots = def.id === 'B2'
    ? [[-9, -27], [9, -27], [-9, -15], [9, -15], [-9, -3], [9, -3], [-9, 9], [9, 9], [-9, 21], [9, 21], [0, 7.75]]
    : [[-6.5, -6.0], [6.5, -6.0], [-6.5, 6.0], [6.5, 6.0], [0, 0]];
  if (def.id !== 'B1') for (const [px, pz] of panelSpots) {   // g9: B1 은 레일 스포트라이트로 대체
    addBox(g, 2.2, 0.04, 0.5, M.lightPanel, px, H - 0.06, pz, { cast: false, receive: false });
  }

  // ── 층 사인 (남쪽 벽) — 둘 중 하나만 남겨 겹치지 않게 한다
  const s = signPlane(5.2, 1.0, `${def.id} ${def.en}`, null, {
    tone: def.theme === 'cinema' ? 'light' : 'dark', bar: true, glow: 0.3, mesh: { ry: Math.PI },
  });
  s.position.set(0, 2.85, Z2 - 0.02);
  g.add(s);

  // ── 엘리베이터 코어 (모든 층 공통 위치)
  buildElevatorCore(scene, W, def, g, M);

  // ── 테마별 공간
  //    손으로 찍어 둔 소품 좌표(설계 좌표)를 확장 배율만큼 바깥으로 펼친다.
  //    구조물(외벽·슬래브·천장·엘리베이터)은 L 값으로 이미 확장된 좌표라 건드리지 않는다.
  const cg = new THREE.Group();
  g.add(cg);
  const origAdd = W.addCollider;
  W._rawAddCollider = origAdd;      // g9: 월드 좌표(확장 배율 미적용)로 콜라이더를 거는 B1 식품관 빌더용
  if (def.theme !== 'parking') {
    // Phase A: 예전 spreadRect 는 중심만 ×1.35 하고 크기는 그대로 둬 가구 내부 파트와 어긋났다.
    //   cg.scale(×1.35, 1, ×1.35) 로 위치·크기를 함께 확장하므로 콜라이더도 양 끝점을 그대로 ×1.35 한다.
    W.addCollider = (x1, x2, z1, z2, o = {}) => origAdd(x1 * EXP, x2 * EXP, z1 * EXP, z2 * EXP, o);
  }
  try {
    if (def.theme === 'food') buildFoodHall(scene, W, def, cg, M, T);
    else if (def.theme === 'living') buildLivingHall(scene, W, def, cg, M, T);
    else if (def.theme === 'culture') buildCultureHall(scene, W, def, cg, M, T);
    else if (def.theme === 'cinema') buildCinema(scene, W, def, cg, M, T);
    else if (def.theme === 'parking') buildGarage(scene, W, def, g, M, T);
  } finally {
    W.addCollider = origAdd;
  }
  // Phase A 근본 수정: spreadGroup(개별 오브젝트 위치만 ×1.35 → 복합 가구 파트 분리) 대신
  //   테마 홀 전체 그룹을 X·Z로 균일 확장한다 — 상판·다리·측면 기둥·로프가 함께 움직여 절대 떨어지지 않는다.
  if (def.theme !== 'parking') cg.scale.set(EXP, 1, EXP);
  void spreadGroup; void spreadRect;

  // ── 바닥 분수/광장 소품은 1F 야외라 여기선 생략
  void isBasement;
}

/* ================= 엘리베이터 코어 ================= */
function buildElevatorCore(scene, W, def, g, M) {
  // Phase A — 엘리베이터 카 내부를 불투명 마감(미러·대리석·조명)으로 닫고, 자동문은 문틀 뒤 포켓으로 수납한다.
  //   · 예전: 카 벽이 투명 유리(opacity 0.14)라 홀 반대편까지 뚫려 보였고(제보), 문짝이 열리며 층 선택 패널을 덮었다.
  const DX = -6.24;
  const x1 = -12.05 + DX, x2 = -10.45 + DX, z1 = ELEV_CAB.z1, z2 = ELEV_CAB.z2;  // 카 내부 z 폭 1.6m (ELEV_CAB와 동일)
  const cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
  const H = 3.55;
  const steel = new THREE.MeshStandardMaterial({ color: 0xc3c7cd, metalness: 0.88, roughness: 0.26 });
  const steelDark = new THREE.MeshStandardMaterial({ color: 0x767c85, metalness: 0.8, roughness: 0.38 });
  const cabH = 2.42;                         // 카 내부 천장 높이
  const dw = 1.52, dh = 2.16;                // 문 개구부 폭·높이
  // ── 샤프트 외피 — 외벽과 카 사이 빈틈 없이 감싸 밀착(외벽 밖으로 나온 뒤쪽도 석재로 마감)
  addBox(g, 0.16, H, z2 - z1 + 0.44, M.facadeStone, x1 - 0.13, H / 2, cz, { receive: false, cast: false });
  addBox(g, x2 - x1 + 0.46, H, 0.16, M.facadeStone, cx, H / 2, z1 - 0.13, { receive: false, cast: false });
  addBox(g, x2 - x1 + 0.46, H, 0.16, M.facadeStone, cx, H / 2, z2 + 0.13, { receive: false, cast: false });
  addBox(g, x2 - x1 + 0.46, 0.16, z2 - z1 + 0.44, M.facadeStone, cx, H - 0.08, cz, { receive: false, cast: false });
  // ── 카 내부 마감
  // 뒷벽(서): 미러 패널 3장 + 황동 몰딩
  const backX = x1 + 0.05;
  const backW = z2 - z1 - 0.16;
  for (let i = 0; i < 3; i++) {
    const zc = z1 + 0.08 + backW * ((i + 0.5) / 3);
    addBox(g, 0.03, 2.06, backW / 3 - 0.06, M.mirror, backX, 1.15, zc, { receive: false, cast: false });
  }
  for (const zz of [z1 + 0.08, z1 + 0.08 + backW / 3, z1 + 0.08 + backW * 2 / 3, z2 - 0.08]) addBox(g, 0.055, 2.26, 0.05, M.brass, backX + 0.015, 1.2, zz, { receive: false, cast: false });
  addBox(g, 0.06, 0.08, z2 - z1 - 0.1, M.brass, backX + 0.01, 0.09, cz, { receive: false, cast: false });
  addBox(g, 0.06, 0.08, z2 - z1 - 0.1, M.brass, backX + 0.01, 2.24, cz, { receive: false, cast: false });
  // 좌우(남·북) 벽: 크림 대리석 + 딥그린 띠 + 황동 핸드레일
  for (const sz of [z1 + 0.045, z2 - 0.045]) {
    addBox(g, x2 - x1 - 0.08, 2.3, 0.07, M.marblePlain, cx, 1.18, sz, { receive: false, cast: false });
    addBox(g, x2 - x1 - 0.12, 0.12, 0.085, M.deepGreen, cx, 0.86, sz, { receive: false, cast: false });
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, x2 - x1 - 0.56, 8), M.brass);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(cx, 0.99, sz + (sz < cz ? 0.085 : -0.085));
    g.add(rail);
  }
  // 바닥(대리석) · 천장(발광 패널 + 황동 프레임)
  addBox(g, x2 - x1 - 0.04, 0.07, z2 - z1 - 0.04, M.marblePlain, cx, 0.045, cz, { receive: true, cast: false });
  addBox(g, x2 - x1 - 0.06, 0.05, z2 - z1 - 0.06, M.lightPanel, cx, cabH + 0.005, cz, { receive: false, cast: false });
  for (const zz of [z1 + 0.06, z2 - 0.06]) addBox(g, x2 - x1 - 0.04, 0.06, 0.1, M.brass, cx, cabH - 0.03, zz, { receive: false, cast: false });
  // ── 앞면(x2) 스틸 벽 — 문 개구부(폭 dw)만 비우고 좌·우 포켓 패널 + 상부 판
  const FX = x2 + 0.07, FT = 0.14;
  const openingZ1 = cz - dw / 2 - 0.05, openingZ2 = cz + dw / 2 + 0.05;   // 문틀 바깥 끝
  const pocketSpan = 0.86;                                                // 열린 문짝(0.71m)이 완전히 숨는 폭
  // 북쪽 포켓 패널 / 남쪽 포켓 패널
  addBox(g, FT, dh + 0.12, pocketSpan, steel, FX, (dh + 0.12) / 2, openingZ1 - pocketSpan / 2, { receive: false });
  addBox(g, FT, dh + 0.12, pocketSpan, steel, FX, (dh + 0.12) / 2, openingZ2 + pocketSpan / 2, { receive: false });
  // 상부 판 (문 위 + 천장까지)
  addBox(g, FT, H - dh - 0.12, z2 - z1 + pocketSpan * 2 + 0.2, steel, FX, (H + dh + 0.12) / 2, cz, { receive: false });
  // 포켓 패널 세로 황동 인레이
  for (const zc of [openingZ1 - pocketSpan + 0.12, openingZ2 + pocketSpan - 0.12]) addBox(g, 0.03, dh, 0.07, M.brassDim, FX + 0.075, dh / 2 + 0.04, zc, { receive: false });
  // 문틀 — 황동
  addBox(g, 0.14, 0.1, dw + 0.2, M.brass, x2 + 0.145, dh + 0.05, cz, { receive: false });
  for (const s of [-1, 1]) addBox(g, 0.14, dh, 0.1, M.brass, x2 + 0.145, dh / 2, cz + s * (dw / 2 + 0.05), { receive: false });
  // 문 안쪽 어두운 문턱
  addBox(g, 0.16, 0.03, dw, M.stoneTop, x2 + 0.08, 0.015, cz, { receive: false, cast: false });
  // ── 양문형 슬라이딩 도어 — 닫히면 가운데 세로 틈이 또렷한 두 짝, 열리면 문틀 뒤 포켓으로 밀려 숨는다
  const leafW = dw / 2 - 0.04;
  const doorGlass = new THREE.MeshStandardMaterial({ color: 0x2a3138, roughness: 0.12, metalness: 0.55, transparent: true, opacity: 0.9 });
  const leafX = x2 + 0.20;
  const pocketX = 0.135;                     // 열릴 때 뒤(-x)로 들어가 스틸 패널 뒤에 숨는 깊이
  W.elevatorDoorSets = W.elevatorDoorSets || [];
  for (const s of [-1, 1]) {
    const closedZ = cz + s * (0.035 + leafW / 2);
    const openZ = closedZ + s * (leafW * 0.92);
    const leafG = new THREE.Group();
    leafG.position.set(0, 0, closedZ);
    g.add(leafG);
    addBox(leafG, 0.07, dh - 0.06, leafW, steel, leafX, dh / 2, 0, { receive: false });
    addBox(leafG, 0.012, dh - 0.06, 0.012, steelDark, leafX + 0.038, dh / 2, -s * (leafW / 2 - 0.04), { receive: false });
    addBox(leafG, 0.012, dh - 0.06, 0.012, steelDark, leafX + 0.038, dh / 2, s * (leafW / 2 - 0.04), { receive: false });
    const win = plane(0.24, 0.96, doorGlass, { ry: Math.PI / 2, receive: false });
    win.position.set(leafX + 0.037, 1.42, 0);
    leafG.add(win);
    addBox(leafG, 0.075, 0.16, leafW - 0.06, M.brassDim, leafX + 0.004, 0.24, 0, { receive: false });
    // 포켓에 들어가면 완전히 숨도록 가시성도 함께 내린다(사이드 컷 방지)
    W.elevatorDoorSets.push({ floor: def.code, group: leafG, closedZ, openZ, open: 0, side: s, pocketX, leafX });
  }
  // 문 위 상인방 — 황동 판 위에 ELEVATOR 레터링 + 층수/▲▼ 표시등
  addBox(g, 0.16, 0.74, dw + 0.34, M.brass, x2 + 0.24, dh + 0.37, cz, { receive: false });
  addBox(g, 0.19, 0.03, dw + 0.36, M.brassDim, x2 + 0.25, dh + 0.75, cz, { receive: false });
  const lintel = signPlane(dw * 0.9, 0.2, 'ELEVATOR', null, { tone: 'light', glow: 0.55, px: 512, mesh: { ry: Math.PI / 2 } });
  lintel.position.set(x2 + 0.33, dh + 0.54, cz);
  g.add(lintel);
  // 층 표시등 — 어두운 유리 판에 밝은 글씨로 ▲ 층 ▼
  addBox(g, 0.012, 0.26, 1.06, new THREE.MeshStandardMaterial({ color: 0x0d0f12, roughness: 0.6, metalness: 0.25 }), x2 + 0.322, dh + 0.16, cz, { receive: false });
  const indTex = TEX.signTexAspect(`▲   ${def.id}   ▼`, null, 0.96 / 0.24, { tone: 'light', px: TEX.signRes(0.96, 0.24), glow: 1.0, serif: false });
  const ind = plane(0.96, 0.22, signMat(indTex, 1.0), { ry: Math.PI / 2, receive: false });
  ind.position.set(x2 + 0.332, dh + 0.16, cz);
  g.add(ind);
  // ── 층 선택 패널 — 스틸 벽 바깥면(FX+FT/2=0.14) 앞에 실제로 보이게 올린다(예전엔 벽 속에 묻혀 안 보였다)
  const panelZ = openingZ2 + pocketSpan + 0.36;       // 문틀·포켓에서 0.36m 떨어진 오른쪽 벽면
  const pX = FX + FT / 2;
  addBox(g, 0.03, 1.1, 0.5, new THREE.MeshStandardMaterial({ color: 0x1b2a25, roughness: 0.5, metalness: 0.4, emissive: 0x0d1a15, emissiveIntensity: 0.4 }), pX + 0.012, 1.3, panelZ, { receive: false, cast: false });
  addBox(g, 0.035, 0.045, 0.54, M.brass, pX + 0.015, 1.87, panelZ, { receive: false, cast: false });
  addBox(g, 0.035, 0.045, 0.54, M.brass, pX + 0.015, 0.73, panelZ, { receive: false, cast: false });
  const panelMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.16, side: THREE.DoubleSide });
  const panel = plane(0.5, 1.05, panelMat, { ry: Math.PI / 2, receive: false });
  panel.position.set(pX + 0.03, 1.3, panelZ);
  panel.userData = { kind: 'floorpanel' };
  g.add(panel);
  W.interactables.push(panel);
  const ps = signPlane(0.46, 0.42, 'E', 'B2 — 5F', { tone: 'light', px: 256, glow: 0.9, mesh: { ry: Math.PI / 2 } });
  ps.position.set(pX + 0.035, 1.38, panelZ);
  g.add(ps);
  // 호출 버튼 — 황동 판 + 점등 링 (패널 아래)
  addBox(g, 0.05, 0.3, 0.18, M.brass, pX + 0.02, 0.56, panelZ, { receive: false, cast: false });
  const btn = new THREE.Mesh(new THREE.CircleGeometry(0.045, 16), new THREE.MeshBasicMaterial({ color: 0xffd27a }));
  btn.rotation.y = Math.PI / 2; btn.position.set(pX + 0.048, 0.6, panelZ);
  g.add(btn);
  // 상인방 위 캐노피
  addBox(g, 0.34, 0.06, dw + 0.3, M.brass, x2 + 0.24, dh + 0.86, cz, { receive: false, cast: false });
  // ── 카 콜라이더 분할 (d20) — 예전엔 샤프트 전체(문 앞 포함)를 한 덩어리로 막아
  //    문이 열려도 플레이어·NPC 가 들어가지 못했다. 이제 벽·포켓 패널만 막고 문 개구부와 카 내부는 통행 가능.
  //    닫힌 문은 가동 콜라이더(elevator-door)가 막고, 문이 열리면 updateElevatorDoors 가 active=false 로 풀어 준다.
  const CT = 0.16;
  W.addCollider(x1 - CT, x1 + 0.04, z1 - CT, z2 + CT, { floor: def.code, tag: 'elevator' });                                          // 뒤벽(미러)
  W.addCollider(x1 - CT, x2 + CT, z1 - CT, z1 + 0.05, { floor: def.code, tag: 'elevator' });                                          // 북측 벽
  W.addCollider(x1 - CT, x2 + CT, z2 - 0.05, z2 + CT, { floor: def.code, tag: 'elevator' });                                          // 남측 벽
  W.addCollider(x2 - 0.02, x2 + CT, openingZ1 - pocketSpan - 0.05, openingZ1 - 0.02, { floor: def.code, tag: 'elevator' });        // 북측 포켓(스틸 벽)
  W.addCollider(x2 - 0.02, x2 + CT, openingZ2 + 0.02, openingZ2 + pocketSpan + 0.25, { floor: def.code, tag: 'elevator' });        // 남측 포켓(스틸 벽)
  const doorCol = W.addCollider(x2 + 0.12, x2 + 0.26, openingZ1 - 0.04, openingZ2 + 0.04, { floor: def.code, tag: 'elevator-door' });
  W.elevatorDoorCols = W.elevatorDoorCols || [];
  W.elevatorDoorCols.push({ floor: def.code, col: doorCol });
  // 1F/2F 기존 월드의 엘리베이터 좌표와 맞춘다
  if (!W.elevatorPad) W.elevatorPad = { x: -16.4, z: -2.5 };
}

/* ================= B1 푸드코트 · 식품관 ================= */
/* P1: 음식 재질 공유 캐시 — 예전에는 디시 메시마다 같은 색 재질을 새로 만들어(341개 재질) 병합이 불가능했다.
   색·거칠기로 1개씩만 만들어 12세트가 함께 쓰면 재질별 병합으로 draw call 이 대폭 줄어든다. */
const DISH_MAT_CACHE = new Map();
function dishMat(c, r = 0.65, side = 0) {
  const k = c + '|' + r + '|' + side;
  let m = DISH_MAT_CACHE.get(k);
  if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: r }); if (side) m.side = side; DISH_MAT_CACHE.set(k, m); }
  return m;
}
/* B1 푸드홀 테이블 음식 — 얕은 접시+원판 1개 대신 오목한 볼/돌돌 감긴 면/고기·채소까지 갖춘 3종 디시 */
function makeDishMesh(kind, parent, x, y, z) {
  const grp = new THREE.Group(); grp.position.set(x, y, z); parent.add(grp);
  const mat = dishMat;   // P1: 색·거칠기 기준 공유 재질(같은 값이면 같은 재질 객체)
  const porcelain = mat(0xf7f3ea, 0.32), porcelainRim = mat(0xe6dcc8, 0.4);
  const porcelainBack = dishMat(0xe6dcc8, 0.4, THREE.BackSide);   // 안쪽 면 전용 — 공유 재질의 side 를 바꾸지 않는다
  // 공용: 넓은 베이스 접시 + 앞쪽 황동 림
  const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.155, 0.012, 26), porcelain); basePlate.position.y = 0.006; grp.add(basePlate);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.166, 0.006, 6, 28), porcelainRim); rim.rotation.x = Math.PI / 2; rim.position.y = 0.013; grp.add(rim);
  if (kind === 0) {
    // 🍚 리조또 — 오목한 파스타 볼 + 봉긋한 크림 밥알 더미 + 새우·버섯·아스파라거스·허브
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.085, 0.055, 24, 1, true), porcelain); bowl.position.y = 0.04; grp.add(bowl);
    const bowlIn = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.08, 0.05, 24, 1, true), porcelainBack); bowlIn.position.y = 0.041; grp.add(bowlIn);
    const rice = new THREE.Mesh(new THREE.SphereGeometry(0.093, 16, 10), mat(0xf4e7c6, 0.85)); rice.scale.set(1, 0.52, 1); rice.position.y = 0.062; grp.add(rice);
    const rng = (seed) => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
    const R = rng(kind + 11);
    for (let i = 0; i < 16; i++) { const a = R() * 6.28, rr = R() * 0.07; const g1 = new THREE.Mesh(new THREE.SphereGeometry(0.009 + R() * 0.004, 6, 5), mat(i % 3 ? 0xf6ecd2 : 0xe8dab8, 0.8)); g1.position.set(Math.cos(a) * rr, 0.086 + R() * 0.018, Math.sin(a) * rr); grp.add(g1); }
    for (let i = 0; i < 3; i++) { const sh = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), mat(0xf0a070, 0.55)); sh.scale.set(1.35, 0.62, 0.86); sh.position.set(-0.045 + i * 0.045, 0.108, -0.02 + (i % 2) * 0.03); grp.add(sh); const tail = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.03, 6), mat(0xf08a5a, 0.6)); tail.rotation.z = 1.2; tail.position.set(sh.position.x - 0.028, 0.108, sh.position.z); grp.add(tail); }
    for (let i = 0; i < 3; i++) { const msc = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 6), mat(0x8a6a4a, 0.8)); msc.scale.y = 0.45; msc.position.set(0.02 + i * 0.02, 0.106, 0.035 - (i % 2) * 0.045); grp.add(msc); }
    for (let i = 0; i < 2; i++) { const asp = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.075, 6), mat(0x6aa343, 0.7)); asp.rotation.z = Math.PI / 2 + 0.2; asp.rotation.y = i * 1.1; asp.position.set(-0.01 + i * 0.02, 0.118, 0.0 - i * 0.03); grp.add(asp); }
    for (let i = 0; i < 3; i++) { const hb = new THREE.Mesh(new THREE.SphereGeometry(0.01, 5, 4), mat(0x4f8a3c, 0.8)); hb.scale.set(1.4, 0.3, 0.8); hb.position.set(0.035 - i * 0.03, 0.125, 0.02 * i); grp.add(hb); }
  } else if (kind === 1) {
    // 🍝 파스타 — 돌돌 감긴 토러스 면발 클러스터 + 붉은 토마토 소스 + 방울토마토 + 바질 잎
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.10, 0.05, 26, 1, true), porcelain); bowl.position.y = 0.038; grp.add(bowl);
    const bowlIn = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.095, 0.046, 26, 1, true), porcelainBack); bowlIn.position.y = 0.039; grp.add(bowlIn);
    const sauce = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.1, 0.02, 24), mat(0xc8402c, 0.55)); sauce.position.y = 0.052; grp.add(sauce);
    const pasta = mat(0xf2d68a, 0.6), pasta2 = mat(0xf7e2a8, 0.55);
    for (let i = 0; i < 5; i++) {
      const R = 0.03 + i * 0.013, tor = new THREE.Mesh(new THREE.TorusGeometry(R, 0.0085, 6, 18), i % 2 ? pasta : pasta2);
      tor.rotation.x = Math.PI / 2 + (i % 2 ? 0.16 : -0.12); tor.rotation.z = i * 0.5; tor.position.set((i % 2 ? 0.012 : -0.01), 0.075 + i * 0.008, (i % 3 - 1) * 0.01); grp.add(tor);
    }
    for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.4; const tc = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), mat(0xd8362c, 0.4)); tc.scale.y = 0.9; tc.position.set(Math.cos(a) * 0.088, 0.088, Math.sin(a) * 0.088); grp.add(tc); const cal = new THREE.Mesh(new THREE.ConeGeometry(0.007, 0.007, 4), mat(0x4f8a3c, 0.8)); cal.position.set(tc.position.x, 0.108, tc.position.z); grp.add(cal); }
    for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 5), mat(0x3f7a34, 0.75)); b.scale.set(1.5, 0.22, 0.9); b.rotation.y = i * 0.9; b.position.set(0.02 - i * 0.03, 0.118, 0.025 * (i - 1)); grp.add(b); }
    for (let i = 0; i < 6; i++) { const a = i * 1.05; const gr = new THREE.Mesh(new THREE.SphereGeometry(0.005, 5, 4), mat(0xf7e6b0, 0.7)); gr.position.set(Math.cos(a) * 0.07, 0.111, Math.sin(a) * 0.07); grp.add(gr); }
  } else {
    // 🥩 스테이크 & 샐러드 — 깊은 접시 + 두툼한 스테이크 + 그릴 자국 + 감자·방울토마토·샐러드 잎
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.125, 0.02, 26), porcelain); plate.position.y = 0.022; grp.add(plate);
    const steak = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), mat(0x7a3d26, 0.72)); steak.scale.set(1.45, 0.52, 1.0); steak.position.set(-0.025, 0.062, -0.01); grp.add(steak);
    for (let i = 0; i < 4; i++) { const gs = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.004, 0.095 - i * 0.006), mat(0x3a1e12, 0.8)); gs.position.set(-0.078 + i * 0.032, 0.094, -0.012); gs.rotation.y = 0.5; grp.add(gs); }
    for (let i = 0; i < 4; i++) { const pt = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), mat(0xc99a4a, 0.75)); pt.scale.set(1, 0.6, 1); pt.position.set(-0.03 + (i % 2) * 0.05, 0.052, 0.085 - i * 0.012); grp.add(pt); }
    for (let i = 0; i < 3; i++) { const a = 0.6 + i * 0.65; const tc = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), mat(0xd8362c, 0.4)); tc.position.set(0.085 + Math.cos(a) * 0.035, 0.052, 0.02 + Math.sin(a) * 0.05); grp.add(tc); }
    for (let i = 0; i < 5; i++) { const lf = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 5), mat(i % 2 ? 0x4f8a3c : 0x6aa343, 0.8)); lf.scale.set(1.1, 0.22, 0.75); lf.rotation.y = i * 0.8; lf.position.set(0.065 + (i % 2) * 0.03, 0.05 + i * 0.006, -0.07 + i * 0.018); grp.add(lf); }
    for (let i = 0; i < 2; i++) { const sprig = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.05, 5), mat(0x3f7a34, 0.8)); sprig.rotation.z = 0.8 + i * 0.5; sprig.position.set(-0.01 + i * 0.02, 0.108, -0.03); grp.add(sprig); }
  }
  return grp;
}

function buildFoodHall(scene, W, def, g, M, T) {
  const y = def.y;
  // 카운터 뒤 주방 벽 — 예전 배치(설계 z -14.15 → 확장 후 월드 z -19.1)가 북벽 부스(베이커리·델리·그로서·스시)의
  //   진열대를 뚫고 지나가, 진열 상품(치즈 등)이 이 월넛 벽에 가려 보이지 않았다(지윤 님 제보).
  //   부스 뒤 백패널·북벽이 이미 마감을 하므로 이 잘못 놓인 벽은 뺐다.
  void y;
  void T;
  // 푸드홀 식탁 12세트 — 카운터·대기줄 앞을 비우고 넓은 중앙 홀(x ±4.9 · z -8.2~3.2 설계 좌표)에 여유 있게 펼친다.
  //   world 기준: x -6.6 / 0 / 6.6 · z -11.1 / -5.9 / -0.8 / 4.3 (세트 간 5m 이상). W.tables 에 등록해 손님이 앉아 먹는다.
  const spots = [];
  for (const x of [-4.9, 0, 4.9]) for (const z of [-8.2, -4.4, -0.6, 3.2]) spots.push([x, z]);
  // P1: 12세트가 함께 쓰는 공유 재질(예전엔 테이블마다 새 재질) — 재질별 병합을 위해
  const trayMat = new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.5 });
  const cupMat = new THREE.MeshStandardMaterial({ color: 0xe8dfcc, roughness: 0.55 });
  for (const [x, z] of spots) {
    // ── 푸드코트 식탁 — 상판 1.1m, 다리 4개 (g9: 흰 스톤 상판 + 차콜 스틸 다리로 식품관 톤 통일)
    addBox(g, 1.1, 0.06, 1.1, M.ivory, x, 0.74, z);
    addBox(g, 1.14, 0.025, 1.14, M.charcoal, x, 0.765, z, { receive: false });
    for (const [dx, dz] of [[-0.46, -0.46], [0.46, -0.46], [-0.46, 0.46], [0.46, 0.46]]) {
      addBox(g, 0.07, 0.72, 0.07, M.darkMetal, x + dx, 0.36, z + dz, { receive: false });
      addBox(g, 0.11, 0.03, 0.11, M.darkMetal, x + dx, 0.015, z + dz, { receive: false });
    }
    // 쟁반 · 접시 · 음료컵 · 냅킨
    const trayX = x - 0.24, trayZ = z + 0.16;
    addBox(g, 0.46, 0.03, 0.34, M.steel, trayX, 0.785, trayZ, { receive: false });
    addBox(g, 0.34, 0.024, 0.26, trayMat, trayX, 0.805, trayZ, { receive: false });
    // 🍽️ 접시 위 실제 음식 모델 — 리조또 / 파스타 / 스테이크 샐러드 (테이블마다 번갈아)
    const dish = makeDishMesh((Math.round(x + 10) + Math.round(z + 10)) % 3, g, trayX - 0.06, 0.84, trayZ);
    dish.rotation.y = ((Math.round(x * 3 + z * 7) % 7) - 3) * 0.3;
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.036, 0.13, 12), cupMat);
    cup.position.set(x + 0.2, 0.83, z - 0.2); g.add(cup);
    addBox(g, 0.02, 0.12, 0.02, M.ivory, x + 0.2, 0.95, z - 0.2, { receive: false });
    addBox(g, 0.14, 0.06, 0.14, M.ivory, x + 0.06, 0.79, z - 0.28, { receive: false });
    // ── 의자 2개 — 테이블을 향해 마주 앉게 배치(등판이 바깥쪽) + 등록용 좌석 좌표
    const seats = [];
    for (const s of [-1, 1]) {
      const cx = x + s * 0.92;
      const yaw = s < 0 ? Math.PI / 2 : -Math.PI / 2;   // 왼쪽 의자 = +x(테이블) 쪽, 오른쪽 의자 = -x 쪽
      const ch = new THREE.Group(); ch.position.set(cx, 0, z); ch.rotation.y = yaw; g.add(ch);
      addBox(ch, 0.44, 0.05, 0.42, M.walnutLight, 0, 0.45, 0, { receive: false });
      addBox(ch, 0.44, 0.46, 0.06, M.walnutLight, 0, 0.70, -0.2, { receive: false });
      for (const [ox, oz] of [[-0.17, -0.16], [0.17, -0.16], [-0.17, 0.16], [0.17, 0.16]]) {
        addBox(ch, 0.04, 0.45, 0.04, M.darkMetal, ox, 0.225, oz, { receive: false });
      }
      seats.push({ x: cx * EXP, z: z * EXP, yaw });
      // P1: 의자 충돌 추가 — 예전엔 콜라이더가 없어 의자 위로 걸어 올라섰다(좌석 0.44×0.42 · 회전 후 x 0.42 × z 0.44)
      W.addCollider(cx - 0.24, cx + 0.24, z - 0.26, z + 0.26, { floor: def.code, tag: 'chair' });
    }
    W.addCollider(x - 0.56, x + 0.56, z - 0.56, z + 0.56, { floor: def.code, tag: 'table' });
    // 손님 착석용 테이블 등록(월드 좌표 · B1 레이어 -1)
    W.tables.push({ x: x * EXP, z: z * EXP, floor: def.code, seats, booth: 'b1' });
  }
  // 시장 진열 (중앙 아일랜드) — 나무 바구니·트레이 위에 꼭지·잎사귀가 달린 과일 / 베이커리·디저트 +
  //   캔버스 텍스처 메뉴 간판(FRESH FRUIT · PATISSERIE · BAKERY). 예전의 단색 구슬 + 빈 흰 팻말 교체.
  const mkFruitMats = (hex, rough = 0.62) => ({ m: new THREE.MeshStandardMaterial({ color: hex, roughness: rough }), hex });
  const leafM = new THREE.MeshStandardMaterial({ color: 0x4f8a3c, roughness: 0.85 });
  const stemM = new THREE.MeshStandardMaterial({ color: 0x5a4026, roughness: 0.9 });
  const fruitMats = {
    apple: mkFruitMats(0xc9342c), orange: mkFruitMats(0xe8922a), pear: mkFruitMats(0xc9c34a), lemon: mkFruitMats(0xf2d646),
    grape: mkFruitMats(0x6a3a8a), peach: mkFruitMats(0xe8a07a), kiwi: mkFruitMats(0x8a6a4a), lime: mkFruitMats(0x6aa23a),
  };
  const addLeaf = (f, size, rot = 0.5) => {
    const lf = new THREE.Mesh(new THREE.SphereGeometry(size, 6, 4), leafM);
    lf.scale.set(1.5, 0.28, 0.7); lf.position.set(size * 0.9, size * 1.9, 0); lf.rotation.z = -rot; f.add(lf);
  };
  const addStem = (f, h, r = 0.008) => {
    const st = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.7, r, h, 5), stemM);
    st.position.y = h * 0.5; f.add(st); return st;
  };
  const makeFruit = (kind) => {
    const f = new THREE.Group();
    const M1 = fruitMats[kind].m;
    if (kind === 'apple' || kind === 'peach') {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), M1); b.scale.y = 0.92; f.add(b);
      addStem(f, 0.03); addLeaf(f, 0.024); if (kind === 'peach') b.material = new THREE.MeshStandardMaterial({ color: 0xe8a07a, roughness: 0.72 });
    } else if (kind === 'orange' || kind === 'lime') {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), M1); b.scale.y = 0.95; f.add(b);
      addStem(f, 0.018, 0.006); addLeaf(f, 0.02, 0.8);
    } else if (kind === 'pear') {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 8), M1); b.scale.set(0.9, 1.22, 0.9); f.add(b);
      addStem(f, 0.035); addLeaf(f, 0.02);
    } else if (kind === 'lemon') {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), M1); b.scale.set(1.25, 0.9, 0.9); f.add(b);
      addLeaf(f, 0.018, 0.9);
    } else if (kind === 'grape') {
      for (let k = 0; k < 9; k++) {
        const g1 = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 5), M1);
        const a = k * 2.4, rr = 0.045 * Math.sqrt(k / 9);
        g1.position.set(Math.cos(a) * rr, 0.06 - Math.floor(k / 3) * 0.032 + Math.sin(a) * rr * 0.4, Math.sin(a) * rr);
        f.add(g1);
      }
      addStem(f, 0.03, 0.006); addLeaf(f, 0.026, 0.5);
    }
    return f;
  };
  const makeBakery = (kind) => {
    const f = new THREE.Group();
    if (kind === 'baguette') {
      const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.2, 5, 8), new THREE.MeshStandardMaterial({ color: 0xc9863a, roughness: 0.85 }));
      b.rotation.z = Math.PI / 2; b.rotation.y = 0.35; b.position.y = 0.04; f.add(b);
      for (let k = -1; k <= 1; k++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.05), new THREE.MeshStandardMaterial({ color: 0xe8c58a, roughness: 0.8 })); s.position.set(k * 0.055, 0.072, 0); s.rotation.y = 0.35; f.add(s); }
    } else if (kind === 'croissant') {
      const c = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.03, 8, 14, Math.PI * 1.05), new THREE.MeshStandardMaterial({ color: 0xd9963f, roughness: 0.8 }));
      c.rotation.x = Math.PI / 2; c.position.y = 0.04; f.add(c);
    } else if (kind === 'cupcake') {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.038, 0.06, 12), new THREE.MeshStandardMaterial({ color: 0xf2d9a8, roughness: 0.7 })); cup.position.y = 0.03; f.add(cup);
      const top = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf6e6ee, roughness: 0.6 })); top.scale.y = 0.7; top.position.y = 0.085; f.add(top);
      const ch = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 5), new THREE.MeshStandardMaterial({ color: 0xc8322e, roughness: 0.5 })); ch.position.y = 0.13; f.add(ch);
    } else if (kind === 'tart') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.056, 0.03, 14), new THREE.MeshStandardMaterial({ color: 0xc98a4a, roughness: 0.85 })); base.position.y = 0.02; f.add(base);
      const fill = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.016, 14), new THREE.MeshStandardMaterial({ color: 0xf2d06a, roughness: 0.6 })); fill.position.y = 0.044; f.add(fill);
      for (let k = 0; k < 4; k++) { const berry = new THREE.Mesh(new THREE.SphereGeometry(0.013, 6, 5), new THREE.MeshStandardMaterial({ color: 0xb8302c, roughness: 0.5 })); berry.position.set(Math.cos(k * 1.57) * 0.025, 0.058, Math.sin(k * 1.57) * 0.025); f.add(berry); }
    } else {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshStandardMaterial({ color: 0xdca85a, roughness: 0.85 })); bun.scale.set(1.1, 0.62, 0.95); bun.position.y = 0.036; f.add(bun);
    }
    return f;
  };
  // 실사형 GLB 베이커리·디저트 (1차) — 트레이/바구니 윗면(surfaceY)에 바닥 min.y 를 정확히 맞춰 얹는다(파묻힘 방지)
  const BAKERY_GLB = {
    croissant: { key: 'croissant_1k', size: [0.19, 0.07, 0.11], mode: 'contain' },
    baguette: { key: 'crusty-bread-loaf', size: [0.21, 0.06, 0.07], mode: 'stretch' },
    bun: { key: 'bread-roll', size: [0.15, 0.09, 0.15], mode: 'fitXH' },
    tart: { key: 'apple-pie', size: [0.19, 0.06, 0.19], mode: 'fitXH' },
    cupcake: { key: 'cheesecake-slice', size: [0.19, 0.13, 0.19], mode: 'fitXH', maxD: 0.19 },
    cake: { key: 'strawberry-layer-cake', size: [0.2, 0.14, 0.2], mode: 'contain' },
  };
  // g9: 기존 일률적 갈색 중앙 매대 4개(STANDS) 제거 → 식품관 전용 빌더로 교체
  //   (B1 월드 좌표 · W.floorGroups['B1'] 그룹 · 천장 디테일은 W.floorCeils['B1'] 에 등록해 탑뷰에서 함께 숨김)
  buildB1Modern(scene, W, def, M, T, { makeFruit, makeBakery, BAKERY_GLB });
  // 푸드홀 사인 — 주방벽(2.7m)에 붙인 탓에 부스(2.95m) 뒤로 가려 잘렸다.
  //   부스 상단과 천장(3.55m) 사이 높이에 매달아 어느 통로에서도 온전히 보이게 한다.
  const s = signPlane(5.0, 0.42, 'B1 FOOD HALL', 'FRESH MARKET · BAKERY · WINE', { tone: 'light', glow: 0.45 });
  s.position.set(-4.6, 3.16, -13.0);
  g.add(s);
  for (const sx of [-6.9, -2.3]) addBox(g, 0.04, 0.4, 0.04, M.brassDim, sx, 3.34, -13.0, { receive: false });
  // 분리수거함 — 본체 + 뚜껑 + 투입구 + 분류 라벨
  const binCols = ['#3a6a8a', '#4a8a5a', '#8a6a3a'];
  const binNames = ['GENERAL', 'PLASTIC', 'CAN'];
  for (let i = 0; i < 3; i++) {
    const bz = -10.2 + i * 0.6;
    addBox(g, 0.46, 0.78, 0.42, M.steel, 12.0, 0.39, bz, { receive: false });
    addBox(g, 0.5, 0.06, 0.46, new THREE.MeshStandardMaterial({ color: binCols[i], roughness: 0.6 }), 12.0, 0.81, bz, { receive: false });
    addBox(g, 0.24, 0.05, 0.05, M.charcoal, 12.0, 0.85, bz, { receive: false });
    const lbl = plane(0.3, 0.1, new THREE.MeshStandardMaterial({ map: TEX.signTexAspect(binNames[i], '', 3, { tone: 'light', px: TEX.signRes(0.3, 0.1), glow: 0.4 }) }), { ry: -Math.PI / 2, receive: false });
    lbl.position.set(11.76, 0.5, bz); g.add(lbl);
  }
  W.addCollider(11.7, 12.3, -10.5, -9.2, { floor: def.code, tag: 'trash' });
  /* P1: 식탁 12세트·분리수거함 등 B1 푸드홀 정적 메시를 재질별로 병합(유리·간판·코드 폴백 빵·과일은 분리 유지). */
  W.b1TableMerge = mergeStaticGroup(g, { skip: new Set(W.interactables || []) });
  void T;
}

/* ================= g9: B1 식품관 — 월드 좌표 전용 빌더 =================
   · W.floorGroups['B1'] 그룹에 직접 넣어 층 전환·shadow 캐시와 함께 움직인다(그룹 로컬 y: 0 = B1 바닥).
   · 천장 트러스·배관·레일·배너·스포트는 ceilG 에 모아 W.floorCeils['B1'] 에 등록한다 → setTopView(true)에서 천장과 함께 숨겨진다.
   · 콜라이더는 확장 배율 미적용 월드 좌표 그대로 W._rawAddCollider 로 건다(기존 부스·에스컬레이터·엘리베이터·화장실 좌표 불간섭).
   · 기준 팔레트: 차콜 #262626 · 적벽돌 #925747 · 우드 #A47C52 · 스톤 #92918D · 웜화이트 #F3E5CF */
function buildB1Modern(scene, W, def, M, T, H_) {
  const { makeFruit, makeBakery, BAKERY_GLB } = H_ || {};
  const g = new THREE.Group();
  g.name = 'b1-modern-foodhall';
  W.floorGroups['B1'].add(g);
  const ceilG = new THREE.Group();
  ceilG.name = 'b1-ceiling-detail';
  g.add(ceilG);
  if (W.floorCeils && W.floorCeils['B1']) W.floorCeils['B1'].push(ceilG);   // 탑뷰에서 함께 숨김
  const rawCol = W._rawAddCollider || W.addCollider;
  const col = (x1, x2, z1, z2, tag) => rawCol(x1, x2, z1, z2, { floor: -1, tag: tag || 'b1-g9' });

  const X1 = -17.15, X2 = 17.15, Z1 = -19.85, Z2 = 21.15, H = 3.55;

  // ── B1 전용 재질 (다른 층에 재사용하지 않음)
  const oak = new THREE.MeshStandardMaterial({ map: TEX.woodTex('#a47c52', [1.4, 1.4], 53), roughness: 0.56, metalness: 0.02 });
  const oakLight = new THREE.MeshStandardMaterial({ map: TEX.woodTex('#b68d5f', [1.5, 1.5], 61), roughness: 0.6, metalness: 0.02 });
  const darkWood = new THREE.MeshStandardMaterial({ map: TEX.woodTex('#3f2b1d', [1.2, 1.2], 31), roughness: 0.52, metalness: 0.03 });
  const whiteStone = new THREE.MeshPhysicalMaterial({ color: 0xf3e5cf, roughness: 0.24, metalness: 0.02, clearcoat: 0.5, clearcoatRoughness: 0.18, envMapIntensity: 0.85 });
  const marbleBase = new THREE.MeshPhysicalMaterial({ map: (M.marblePlain && M.marblePlain.map) || null, color: 0xeee8dc, roughness: 0.28, metalness: 0.02, clearcoat: 0.55, clearcoatRoughness: 0.16, envMapIntensity: 0.9 });
  const blackSteel = new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.4, metalness: 0.72, envMapIntensity: 0.9 });
  const blackMatte = new THREE.MeshStandardMaterial({ color: 0x1a1a1d, roughness: 0.68, metalness: 0.32 });
  const ledWarm = new THREE.MeshStandardMaterial({ color: 0xffe1b0, emissive: 0xffcc88, emissiveIntensity: 1.85, roughness: 0.5 });
  const glass = M.glassCase;
  const brickT = TEX.brickTex(); brickT.repeat.set(1, 4);
  const brickMat = new THREE.MeshStandardMaterial({ map: brickT, roughness: 0.9, metalness: 0.02 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f6a41, roughness: 0.86 });
  const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x2f5636, roughness: 0.88 });
  const whiteTile = new THREE.MeshStandardMaterial({ color: 0xf1eadc, roughness: 0.55, metalness: 0.02 });
  const steelM = M.steel;
  const meshT = TEX.meshTex();
  const meshMat = new THREE.MeshStandardMaterial({ map: meshT, color: 0x2a2a2e, roughness: 0.6, metalness: 0.45, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, depthWrite: false });

  /* ---------- 공용 소품 헬퍼 ---------- */
  const flat = { cast: false, receive: false };
  const addSign = (w, h, main, sub, o = {}) => {
    const { glow = 0.85, backlight = true, ...rest } = o;
    // P1: B1 간판 가독성 — 해상도를 240px/m(최소 768 · 최대 1536)로 올려 원거리 글자 번짐을 줄인다
    const res = Math.min(1536, Math.max(768, Math.round(w * 240)));
    const m = signPlane(w, h, main, sub, { tone: 'light', plate: true, glow, px: res, ...rest });
    return m;
  };
  const addBanner = (x, y, z, w, h, main, sub, faceZ = true) => {
    // 양면 배너: 앞뒤를 1.5cm 띄운 단면(FrontSide) 평면 2장으로 글자가 겹쳐 사라지지 않게 한다
    const tex = TEX.signTexAspect(main, sub, w / h, { tone: 'light', plate: true, px: 768, glow: 0.35 });
    const mat = signMat(tex, 0.6); mat.side = THREE.FrontSide;
    const off = 0.014;
    for (const ry of faceZ ? [0, Math.PI] : [Math.PI / 2, -Math.PI / 2]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      const dz = faceZ ? (ry === 0 ? off : -off) : 0, dx = faceZ ? 0 : (ry === Math.PI / 2 ? off : -off);
      p.position.set(x + dx, y, z + dz); p.rotation.y = ry; p.receiveShadow = false; p.castShadow = false;
      p.userData.sign = { main, sub: sub || '', tone: 'light', w, h };
      ceilG.add(p);
    }
    if (faceZ) addBox(ceilG, w, h, 0.016, blackMatte, x, y, z, flat); else addBox(ceilG, 0.016, h, w, blackMatte, x, y, z, flat);
    // 매다는 봉 (천장 → 배너 상단)
    const rodTop = H - y - h / 2;
    for (const sx of [-w * 0.36, w * 0.36]) addBox(ceilG, 0.025, rodTop + 0.04, 0.025, blackSteel, x + (faceZ ? sx : 0), y + h / 2 + (rodTop + 0.04) / 2, z + (faceZ ? 0 : sx), flat);
    addBox(ceilG, faceZ ? w + 0.08 : 0.03, 0.03, faceZ ? 0.03 : w + 0.08, blackSteel, x, y + h / 2 + 0.02, z, flat);
  };
  // 블랙 스틸 문/창 프레임
  const frameBar = (parent, w, h, d, x, y, z, o) => addBox(parent, w, h, d, blackSteel, x, y, z, o || flat);

  /* ============================================================
     1) 천장 — 블랙 노출 트러스 · 환기 덕트 · 배관 · 레일 스포트라이트
     ============================================================ */
  /* P1 최적화: 천장 트러스·레일·덕트는 InstancedMesh(단위 박스·단위 원통)로,
     스포트라이트 헤드(바디·링·스텝)는 인스턴스 3개로 모은다 — 한 번에 1 draw call 씩(기존 스포트만 117개 메시). */
  const ceilBoxM = [], ceilDuctM = [], spotBodyM = [], spotLensM = [], spotStemM = [];
  const _o = new THREE.Object3D(); const _q = new THREE.Quaternion(); const _e = new THREE.Euler();
  const instBoxM = (w, h, d, x, y, z) => { _o.position.set(x, y, z); _o.rotation.set(0, 0, 0); _o.scale.set(w, h, d); _o.updateMatrix(); ceilBoxM.push(_o.matrix.clone()); };
  for (const z of [-17.4, -12.4, -7.2, -2.0, 3.2, 8.4, 13.6, 18.8]) {
    for (const [xa, xb] of stripSpans('x', z, X1 + 0.3, X2 - 0.3, 0.1, B1_HOLES)) {
      instBoxM(xb - xa, 0.18, 0.10, (xa + xb) / 2, 3.40, z);
      instBoxM(xb - xa, 0.045, 0.24, (xa + xb) / 2, 3.30, z);
    }
  }
  for (const x of [-10.6, -5.3, 0, 5.3, 10.6]) instBoxM(0.10, 0.16, Z2 - Z1 - 0.7, x, 3.42, (Z1 + Z2) / 2);
  const addDuct = (z, r, xa, xb) => {
    const a = xa === undefined ? X1 + 0.5 : xa, b = xb === undefined ? X2 - 0.5 : xb;
    _o.position.set((a + b) / 2, 3.26, z); _o.rotation.set(0, 0, Math.PI / 2); _o.scale.set(r, b - a, r); _o.updateMatrix();
    ceilDuctM.push(_o.matrix.clone());
  };
  addDuct(-14.7, 0.10); addDuct(15.9, 0.11); addDuct(-9.6, 0.05); addDuct(6.8, 0.05); addDuct(1.1, 0.035);

  const spotHead = (x, y, z, rx = 0, rz = 0) => {
    _q.setFromEuler(_e.set(rx, 0, rz));
    const base = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(1, 1, 1));
    spotBodyM.push(base.clone());
    spotLensM.push(base.clone().multiply(new THREE.Matrix4().makeTranslation(0, -0.08, 0)));
    spotStemM.push(base.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.14, 0)));
  };
  const railX = (x1, x2, z, step, y = 3.12) => {
    instBoxM(x2 - x1, 0.05, 0.05, (x1 + x2) / 2, y, z);
    for (let x = x1 + 0.55; x <= x2 - 0.4; x += step) spotHead(x, y - 0.10, z);
  };
  const railZ = (z1, z2, x, step, y = 3.12) => {
    instBoxM(0.05, 0.05, z2 - z1, x, y, (z1 + z2) / 2);
    for (let z = z1 + 0.55; z <= z2 - 0.4; z += step) spotHead(x, y - 0.10, z);
  };
  railX(-14.2, 8.0, -16.2, 1.9);            // 북쪽 베이커리·델리·그로서·스시 진열대
  railX(-4.6, 4.6, 10.6, 1.3);              // 푸드코트 바
  railX(-11.6, 6.2, 17.5, 1.75);            // 베이커리·프로모션 아일랜드
  railX(10.8, 15.4, -17.8, 1.5);            // 와인 백바
  railZ(13.9, 19.0, 15.9, 1.5);             // 음료 냉장고 줄

  /* ============================================================
     2) 적벽돌 기둥 (0.8×0.8m) + 블랙 스틸 프레임
     ============================================================ */
  const brickCols = [[-1.6, 14.6], [-9.8, 6.2], [9.8, 6.2], [-9.8, -12.9], [9.8, -12.9]];
  for (const [cx, cz] of brickCols) {
    addBox(g, 0.80, H, 0.80, brickMat, cx, H / 2, cz);
    addBox(g, 0.90, 0.26, 0.90, blackSteel, cx, 0.13, cz);
    addBox(g, 0.88, 0.10, 0.88, blackSteel, cx, H - 0.05, cz, flat);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) addBox(g, 0.05, H - 0.36, 0.05, blackSteel, cx + sx * 0.405, (H - 0.36) / 2 + 0.26, cz + sz * 0.405, flat);
    col(cx - 0.43, cx + 0.43, cz - 0.43, cz + 0.43, 'pillar');
  }
  // FRESH MARKET 기둥 사인 (중앙 기둥 남쪽 면 — 에스컬레이터에서 내려와 마주 보는 면)
  {
    const fs = addSign(0.66, 0.9, 'FRESH', 'MARKET\nDAILY', { glow: 0.6 });
    fs.position.set(-1.6, 1.68, 14.6 + 0.405); g.add(fs);
    addBox(g, 0.72, 0.04, 0.04, ledWarm, -1.6, 2.16, 14.6 + 0.41, flat);
    addBox(g, 0.72, 0.04, 0.04, ledWarm, -1.6, 1.20, 14.6 + 0.41, flat);
  }

  /* ============================================================
     3) BAKERY — 대리석 하단 + 유리 쇼케이스 + 우드 트레이 + 하단 웜 LED + BAKERY 간판
        (좌측 전경 아일랜드 + 서벽 실사형 GLB 쇼케이스 열)
     ============================================================ */
  {
    const bw = 5.2, bd = 1.5, bx = -8.0, bz = 16.0;
    addBox(g, bw + 0.02, 0.10, bd + 0.02, blackSteel, bx, 0.05, bz);
    addBox(g, bw, 0.84, bd, marbleBase, bx, 0.52, bz);
    // 하단 웜 LED 라인 (마블 베이스 위·아래)
    addBox(g, bw - 0.08, 0.04, 0.03, ledWarm, bx, 0.13, bz + bd / 2 + 0.02, flat);
    addBox(g, bw + 0.04, 0.032, 0.03, ledWarm, bx, 0.915, bz + bd / 2 + 0.045, flat);
    addBox(g, bw + 0.08, 0.05, bd + 0.08, whiteStone, bx, 0.965, bz);
    // 유리 쇼케이스 (경사 전면 유리 · 블랙 스틸 프레임)
    const gw = bw - 0.16, y0 = 0.99, gh = 1.02;
    const back = plane(gw, gh, glass, { receive: false }); back.position.set(bx, y0 + gh / 2, bz - bd / 2 + 0.10); g.add(back);
    // 내부 웜 백패널 — 밝은 홀 배경에 빵·케이크가 묻히지 않게 쇼케이스 안쪽에 따뜻한 판을 세운다
    addBox(g, gw - 0.02, gh - 0.04, 0.015, new THREE.MeshStandardMaterial({ color: 0xf7ead4, emissive: 0xffd9a8, emissiveIntensity: 0.34, roughness: 0.82 }), bx, y0 + gh / 2, bz - bd / 2 + 0.14, flat);
    const slant = plane(gw, 1.12, glass, { receive: false }); slant.rotation.x = -0.347; slant.position.set(bx, y0 + gh / 2, bz + bd / 2 - 0.28); g.add(slant);
    for (const sx of [-1, 1]) addBox(g, 0.025, gh, bd - 0.2, glass, bx + sx * gw / 2, y0 + gh / 2, bz - 0.02, { cast: false, receive: false });
    addBox(g, gw, 0.02, bd - 0.32, glass, bx, y0 + gh + 0.01, bz - 0.04, { cast: false, receive: false });
    frameBar(g, gw + 0.06, 0.05, 0.05, bx, y0 + gh + 0.02, bz + 0.27);
    frameBar(g, gw + 0.06, 0.05, 0.05, bx, y0, bz + bd / 2 - 0.55);
    for (const dx of [-gw / 2, -gw / 6, gw / 6, gw / 2]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.12, 0.035), blackSteel);
      post.position.set(bx + dx, y0 + gh / 2, bz + bd / 2 - 0.28); post.rotation.x = -0.347; post.castShadow = false; g.add(post);
      const postB = new THREE.Mesh(new THREE.BoxGeometry(0.04, gh, 0.04), blackSteel);
      postB.position.set(bx + dx, y0 + gh / 2, bz - bd / 2 + 0.10); postB.castShadow = false; g.add(postB);
    }
    // 2단 우드 트레이 (윗면 y = 1.20 · 1.58 — 서 있는 눈높이(1.63m) 아래로 낮춰 안쪽 빵이 가려지지 않게)
    const trayRows = [1.20, 1.58];
    const itemZ = bz + 0.04;
    for (const ty of trayRows) {
      addBox(g, gw - 0.10, 0.045, 0.62, oak, bx, ty - 0.022, bz - 0.04);
      addBox(g, gw - 0.10, 0.028, 0.025, oakLight, bx, ty + 0.014, bz + 0.255);
      addBox(g, gw - 0.10, 0.028, 0.025, oakLight, bx, ty + 0.014, bz - 0.335);
      addBox(g, gw - 0.12, 0.02, 0.03, ledWarm, bx, ty + 0.17, bz + 0.20, flat);   // 단별 은은한 내부 조명
    }
    // 진열 빵·케이크 — bbox 바닥 정렬로 트레이 윗면에 정확히 얹는다
    const kinds1 = ['baguette', 'croissant', 'bun', 'croissant', 'sourdough', 'bun', 'baguette', 'croissant'];
    const kinds2 = ['tart', 'cupcake', 'cake', 'tart', 'cupcake', 'cake', 'tart'];
    const kinds3 = ['cake', 'tart', 'croissant', 'cupcake', 'bun'];
    const n1 = kinds1.length, n2 = kinds2.length;
    // 저비용 규칙: 빵·케이크는 코드 메시(폴백)로 깔고, 눈에 띄는 칸만 실사형 GLB 로 교체(로딩 시 코드 메시 숨김)
    const addBaked = (kind, x, y, z, yaw, useGlb) => {
      let code = null;
      if (makeBakery) {
        code = makeBakery(kind === 'sourdough' ? 'bun' : kind);
        code.scale.setScalar(1.28);
        const bb = new THREE.Box3().setFromObject(code);
        const minY = Number.isFinite(bb.min.y) ? bb.min.y : 0;
        code.position.set(x, y - minY, z); code.rotation.y = yaw; code.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
        code.userData.noMerge = true;   // P1: GLB 로딩 시 invisible 로 바뀌는 코드 폴백 — 병합 제외
        g.add(code);
      }
      if (useGlb) {
        const gk = BAKERY_GLB && (BAKERY_GLB[kind] || BAKERY_GLB.bun);
        if (gk) mountGLB(g, gk.key, { position: [x, y, z], yaw, size: gk.size, mode: gk.mode || 'fitXH', maxD: gk.maxD, castShadow: false, receiveShadow: false, onApplied: () => { if (code) code.visible = false; } });
      }
    };
    for (let i = 0; i < n1; i++) addBaked(kinds1[i], bx - gw / 2 + 0.36 + i * ((gw - 0.6) / (n1 - 0.2)), trayRows[0], itemZ, i % 2 ? 0.25 : -0.15, i === 1 || i === 4 || i === 6);
    for (let i = 0; i < n2; i++) addBaked(kinds2[i], bx - gw / 2 + 0.42 + i * ((gw - 0.7) / (n2 - 0.3)), trayRows[1], itemZ, i % 2 ? -0.2 : 0.2, i === 2 || i === 5);
    // 쇼케이스 지붕 위 — 우드 바구니 + 빵·케이크
    const roofY = y0 + gh + 0.03;
    for (let i = 0; i < 5; i++) {
      const rx = bx - gw / 2 + 0.55 + i * ((gw - 1.0) / 4);
      addBox(g, 0.52, 0.14, 0.42, oakLight, rx, roofY + 0.07, bz - 0.02);
      addBox(g, 0.56, 0.025, 0.46, blackSteel, rx, roofY + 0.15, bz - 0.02, flat);
      addBaked(kinds3[i], rx, roofY + 0.16, bz - 0.02, i * 0.7, false);
    }
    // BAKERY 간판 (블랙 백라이트 · 아치형 상단 캡)
    addBox(g, 3.5, 0.08, 0.10, blackSteel, bx, 2.10, bz - 0.22, flat);
    const sg = addSign(3.4, 0.64, 'BAKERY', 'FRESH BREAD · CAKE · DESSERT', { glow: 0.9 });
    sg.position.set(bx, 2.50, bz - 0.22); g.add(sg);
    addBox(g, 3.46, 0.04, 0.05, ledWarm, bx, 2.165, bz - 0.19, flat);
    // 미닫이 손잡이
    for (const sx of [-0.9, 0.9]) addBox(g, 0.025, 0.34, 0.03, blackSteel, bx + sx, 1.32, bz + bd / 2 - 0.27, flat);
    col(bx - bw / 2 - 0.06, bx + bw / 2 + 0.06, bz - bd / 2 - 0.06, bz + bd / 2 + 0.06, 'bakery-island');
  }
  // 서벽 BAKERY GLB 쇼케이스 열 (앞면 +x · z 14.35~20.9)
  {
    const wx = -16.72, ry = Math.PI / 2;
    const row = [
      ['wicker-basket-display', 14.8, [0.9, 1.1, 0.48], 0.9],
      ['bread-shelf-bakery', 15.95, [1.3, 1.9, 0.50], 1.3],
      ['pastry-case', 17.35, [1.36, 1.56, 0.9], 1.36],
      ['cake-showcase', 18.52, [0.84, 1.8, 0.8], 0.84],
      ['bread-display-bay', 19.55, [1.06, 1.52, 0.56], 1.06],
      ['wicker-basket-display', 20.5, [0.9, 1.1, 0.48], 0.9],
    ];
    for (const [key, z, size, maxW] of row) mountGLB(g, key, { position: [wx + (key === 'pastry-case' ? 0.04 : 0), 0, z], yaw: ry, size, mode: 'height', maxW, castShadow: false, receiveShadow: false });
    addBox(g, 0.03, 0.04, 6.5, ledWarm, -16.26, 0.10, 17.7, flat);
    // 서벽 상단 BAKERY 백라이트 간판
    const sg = addSign(3.9, 0.56, 'BAKERY', 'FRESH BREAD · DAILY', { glow: 0.9 });
    sg.position.set(-17.0, 2.62, 17.6); sg.rotation.y = Math.PI / 2; g.add(sg);
    addBox(g, 0.04, 0.05, 3.96, ledWarm, -16.98, 2.30, 17.6, flat);
    col(-17.15, -16.15, 14.3, 20.95, 'bakery-wall');
  }

  /* ============================================================
     4) FRESH MARKET — 적벽돌 기둥 + 우드 경사 과일 진열대 + 원목 크레이트·라탄 바구니
     ============================================================ */
  {
    // 경사 과일 진열대 (실사형 produce-display) — 중앙
    const px = 1.35, pz = 16.2;
    mountGLB(g, 'produce-display', { position: [px, 0, pz], size: [3.15, 1.5, 1.16], mode: 'height', maxW: 3.15, castShadow: false, receiveShadow: false });
    // 하단 웜 LED 라인 (진열대 받침 앞)
    addBox(g, 2.9, 0.035, 0.035, ledWarm, px, 0.12, pz + 0.60, flat);
    // 원목 크레이트·라탄 바구니 클러스터 (오른쪽 앞)
    mountGLB(g, 'wicker-basket-display', { position: [4.15, 0, 16.45], size: [0.95, 1.16, 0.5], mode: 'height', maxW: 0.95, castShadow: false, receiveShadow: false });
    mountGLB(g, 'apple-crate', { position: [3.0, 0, 17.2], yaw: -0.28, size: [0.64, 0.46, 0.52], mode: 'contain', castShadow: false, receiveShadow: false });
    mountGLB(g, 'vegetable-crate', { position: [3.72, 0, 17.28], yaw: 0.24, size: [0.6, 0.43, 0.43], mode: 'contain', castShadow: false, receiveShadow: false });
    mountGLB(g, 'dovetail-wooden-crate', { position: [5.0, 0, 16.35], yaw: Math.PI / 2 + 0.16, size: [0.6, 0.48, 1.15], mode: 'contain', castShadow: false, receiveShadow: false });
    mountGLB(g, 'wicker_basket_01_1k', { position: [5.2, 0, 17.35], yaw: 0.4, size: [0.62, 0.19, 0.48], mode: 'stretch', castShadow: false, receiveShadow: false });
    // 바구니·크레이트 위 과일 — bbox 로 바닥을 맞춰 얹는다 (파묻힘 방지)
    if (makeFruit) {
      const drop = (kind, x, y, z, ry) => {
        const f = makeFruit(kind);
        const bb = new THREE.Box3().setFromObject(f);
        const minY = Number.isFinite(bb.min.y) ? bb.min.y : 0;
        f.position.set(x, y - minY, z); f.rotation.y = ry || 0; f.userData.noMerge = true;   // P1: 코드 메시 — 병합 제외
        g.add(f);
      };
      drop('orange', 3.0, 0.385, 17.2, 0.4); drop('apple', 3.14, 0.385, 17.08, 1.1); drop('lemon', 2.86, 0.385, 17.1, 0.2);
      drop('lime', 3.72, 0.365, 17.28, 0.5); drop('pear', 3.84, 0.365, 17.2, 1.4); drop('apple', 3.62, 0.365, 17.16, 2.1);
      drop('orange', 5.2, 0.135, 17.35, 0.2); drop('apple', 5.08, 0.135, 17.44, 1.2); drop('peach', 5.3, 0.135, 17.42, 0.7);
      drop('grape', 4.5, 0.15, 17.15, 0.6); drop('peach', 4.32, 0.15, 17.2, 1.5);
    }
    // FRESH MARKET 메뉴 태그 (양면)
    const fx = addSign(1.7, 0.34, 'FRESH MARKET', 'APPLE · CITRUS · SEASONAL', { glow: 0.55 });
    fx.position.set(px, 0.72, pz + 0.64); g.add(fx);
    col(-0.25, 6.1, 15.5, 17.72, 'fresh-market');
  }

  /* ============================================================
     5) FOOD COURT — 화이트 상판 + 다크우드 ㄷ자 바 카운터 · 원형 우드 스툴 · 블랙 메쉬 상부 조명 선반
     ============================================================ */
  {
    const barTopY = 1.05, cW = 0.70;
    // 백월(키친 월) + 오픈키친 창
    addBox(g, 7.8, 2.28, 0.2, whiteTile, 0, 1.14, 8.65);
    addBox(g, 3.4, 0.9, 0.05, new THREE.MeshStandardMaterial({ color: 0x33251c, emissive: 0xffb36a, emissiveIntensity: 0.42, roughness: 0.85 }), 0, 1.62, 8.77, flat);
    frameBar(g, 3.5, 0.07, 0.08, 0, 2.10, 8.79);
    frameBar(g, 3.5, 0.07, 0.08, 0, 1.15, 8.79);
    for (const fx of [-1.72, 0, 1.72]) frameBar(g, 0.07, 0.92, 0.08, fx, 1.62, 8.79);
    /* P1: 빈 패널 콘텐츠 — 오픈키친 창 안쪽(개구부 x ±1.65 · y 1.2~2.05)에 선반·항아리·팬·접시·펜던트 조명을 넣는다.
       (정적·불투명은 마지막 병합에 함께 들어가고, 발광 펜던트 2개만 별도 메시로 남는다) */
    {
      const _bm = new Map();   // 같은 색·거칠기 재질 공유 → 정적 메시 병합에 포함되도록
      const bm = (hex, r = 0.55, m = 0.05) => { const k = hex + '|' + r + '|' + m; if (!_bm.has(k)) _bm.set(k, new THREE.MeshStandardMaterial({ color: hex, roughness: r, metalness: m })); return _bm.get(k); };
      const shelfO = bm(0x8a6a44, 0.72, 0.04);
      for (const sy of [1.50, 1.82]) addBox(g, 3.2, 0.035, 0.07, shelfO, 0, sy, 8.80, flat);
      // 상단 선반 — 항아리·캔·병
      const jarCols = [0xd9b26a, 0xa8623c, 0xe8dcc0, 0x7d8a5a, 0xc94f3d, 0xe3c27d, 0x8f6b46, 0xf1e6cf];
      for (let i = 0; i < 9; i++) {
        const jx = -1.45 + i * 0.36, jr = 0.055 + (i % 3) * 0.012, jh = 0.13 + (i % 2) * 0.05;
        const jar = new THREE.Mesh(new THREE.CylinderGeometry(jr * 0.86, jr, jh, 10), bm(jarCols[i % jarCols.length], 0.55));
        jar.position.set(jx, 1.84 + jh / 2, 8.83); jar.castShadow = false; g.add(jar);
      }
      // 중단 선반 — 접시 더미·볼·냄비
      for (let i = 0; i < 3; i++) { const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.12, 0.035, 14), bm(0xf3eee2, 0.35)); pl.position.set(-1.25 + i * 0.02, 1.535 + i * 0.036, 8.84); pl.castShadow = false; g.add(pl); }
      for (let i = 0; i < 2; i++) { const bw2 = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 6, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), bm(0xe9e2d2, 0.4)); bw2.position.set(-0.85 + i * 0.2, 1.60, 8.85); bw2.castShadow = false; g.add(bw2); }
      for (const [px2, pr] of [[-0.25, 0.1], [0.2, 0.085], [0.9, 0.12]]) { const pot2 = new THREE.Mesh(new THREE.CylinderGeometry(pr, pr * 0.94, 0.11, 14), steelM); pot2.position.set(px2, 1.575, 8.85); pot2.castShadow = false; g.add(pot2); }
      for (let i = 0; i < 4; i++) { const bt = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.17, 8), bm([0x3a5a2e, 0x6b3a24, 0x2f4a44, 0x8a6a2a][i], 0.3)); bt.position.set(1.18 + i * 0.11, 1.61, 8.85); bt.castShadow = false; g.add(bt); }
      // 하단 — 밥솥·큰 냄비 개수대 옆 실루엣
      addBox(g, 0.34, 0.2, 0.16, bm(0xd9d4c8, 0.4, 0.3), -1.15, 1.30, 8.85, flat);
      addBox(g, 0.5, 0.14, 0.16, blackSteel, 0.75, 1.27, 8.85, flat);
      // 팬 걸이 레일 + 프라이팬 3개(벽면 판) — 개구부 안쪽 상단
      addBox(g, 1.5, 0.025, 0.025, blackSteel, 0.6, 2.00, 8.86, flat);
      for (const [hx, hr] of [[0.05, 0.11], [0.55, 0.125], [1.05, 0.1]]) {
        const pan = new THREE.Mesh(new THREE.CylinderGeometry(hr, hr, 0.03, 16), blackMatte); pan.rotation.x = Math.PI / 2; pan.position.set(hx, 1.90, 8.87); pan.castShadow = false; g.add(pan);
        addBox(g, 0.03, 0.11, 0.02, blackSteel, hx, 2.02, 8.87, flat);
      }
      // 웜 펜던트 램프 2개(발광)
      for (const lx of [-0.9, 0.9]) { const pl2 = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), ledWarm); pl2.position.set(lx, 1.99, 8.84); pl2.castShadow = false; g.add(pl2); }
    }
    // 키친 조리기구 실루엣 (냄비·그릇·스팀)
    for (const [kx, kr, kh] of [[-1.1, 0.15, 0.2], [-0.65, 0.12, 0.16], [0.8, 0.17, 0.24], [1.3, 0.1, 0.14]]) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(kr, kr * 0.92, kh, 14), steelM); pot.position.set(kx, 1.14 + kh / 2, 8.95); pot.castShadow = false; g.add(pot);
    }
    // ㄷ자 바 카운터: 북(백) 구간 + 서·동 팔 (열린 쪽은 남쪽)
    addBox(g, 7.8, 0.08, cW + 0.04, blackSteel, 0, 0.04, 9.13, flat);
    addBox(g, 7.8, 0.90, cW, darkWood, 0, 0.53, 9.13);
    addBox(g, 8.0, 0.07, 0.84, whiteStone, 0, barTopY, 9.13);
    for (const sx of [-1, 1]) {
      const ax = sx * 3.55;
      addBox(g, cW + 0.04, 0.08, 2.17, blackSteel, ax, 0.04, 10.565, flat);
      addBox(g, cW, 0.90, 2.17, darkWood, ax, 0.53, 10.565);
      addBox(g, 0.84, 0.07, 2.25, whiteStone, ax, barTopY, 10.565);
      // 세로 우드 슬랫(기둥 사이) — 다크우드 베이스 앞면 디테일
      for (let i = 0; i < 7; i++) addBox(g, 0.035, 0.82, 0.02, oak, ax + sx * (cW / 2 + 0.005), 0.53, 9.62 + i * 0.30, flat);
      // 외측 하단 웜 LED 라인
      addBox(g, 0.03, 0.035, 2.1, ledWarm, ax + sx * (cW / 2 + 0.02), 0.11, 10.56, flat);
      addBox(g, 0.03, 0.03, 2.0, ledWarm, ax + sx * (cW / 2 + 0.03), 0.93, 10.56, flat);
      addBox(g, cW, 0.03, 0.03, ledWarm, ax, 0.93, 11.67, flat);
    }
    for (let i = 0; i < 24; i++) addBox(g, 0.035, 0.82, 0.02, oak, -3.6 + i * 0.31, 0.53, 9.49, flat);   // 백 구간 슬랫
    // 바 카운터 상판 조미료·냅킨
    addBox(g, 0.3, 0.16, 0.2, oakLight, -2.6, barTopY + 0.115, 9.13);
    addBox(g, 0.26, 0.12, 0.18, steelM, 0.2, barTopY + 0.095, 9.13, flat);
    addBox(g, 0.24, 0.2, 0.2, oakLight, 2.6, barTopY + 0.135, 9.13);

    // 원형 우드 스툴 (바깥쪽)
    const stool = (x, z) => {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.065, 18), oak); s.position.set(x, 0.63, z); s.castShadow = false; g.add(s);
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.015, 6, 18), blackSteel); r.rotation.x = Math.PI / 2; r.position.set(x, 0.44, z); r.castShadow = false; g.add(r);
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.58, 10), blackSteel); p.position.set(x, 0.30, z); p.castShadow = false; g.add(p);
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.18, 0.03, 16), blackSteel); b.position.set(x, 0.015, z); b.castShadow = false; g.add(b);
    };
    for (const z of [9.95, 10.65, 11.35]) { stool(-4.55, z); stool(4.55, z); }
    stool(-3.55, 12.35); stool(3.55, 12.35);

    // 블랙 철제 메쉬 상부 조명 선반 (캐비닛) — 백월 위
    const cage = { x1: -4.25, x2: 4.25, z1: 8.30, z2: 9.52, y1: 2.28, y2: 2.98 };
    const cw = cage.x2 - cage.x1, cd = cage.z2 - cage.z1, cy = (cage.y1 + cage.y2) / 2, ch = cage.y2 - cage.y1;
    for (const [fx, fz] of [[cage.x1, cage.z1], [cage.x2, cage.z1], [cage.x1, cage.z2], [cage.x2, cage.z2], [0, cage.z1], [0, cage.z2]]) frameBar(g, 0.055, ch + 0.04, 0.055, fx, cy, fz);
    frameBar(g, cw + 0.06, 0.055, 0.055, 0, cage.y2, (cage.z1 + cage.z2) / 2);
    frameBar(g, cw + 0.06, 0.055, 0.055, 0, cage.y1, (cage.z1 + cage.z2) / 2);
    frameBar(g, 0.055, 0.055, cd + 0.06, cage.x1, cage.y2, (cage.z1 + cage.z2) / 2);
    frameBar(g, 0.055, 0.055, cd + 0.06, cage.x2, cage.y2, (cage.z1 + cage.z2) / 2);
    frameBar(g, 0.055, 0.055, cd + 0.06, cage.x1, cage.y1, (cage.z1 + cage.z2) / 2);
    frameBar(g, 0.055, 0.055, cd + 0.06, cage.x2, cage.y1, (cage.z1 + cage.z2) / 2);
    const mFront = new THREE.Mesh(new THREE.PlaneGeometry(cw - 0.06, ch - 0.06), meshMat); mFront.position.set(0, cy, cage.z2); g.add(mFront);
    const mBack = mFront.clone(); mBack.position.z = cage.z1; g.add(mBack);
    const mLeft = new THREE.Mesh(new THREE.PlaneGeometry(cd - 0.06, ch - 0.06), meshMat); mLeft.rotation.y = Math.PI / 2; mLeft.position.set(cage.x1, cy, (cage.z1 + cage.z2) / 2); g.add(mLeft);
    const mRight = mLeft.clone(); mRight.position.x = cage.x2; g.add(mRight);
    const mTop = new THREE.Mesh(new THREE.PlaneGeometry(cw - 0.06, cd - 0.06), meshMat); mTop.rotation.x = Math.PI / 2; mTop.position.set(0, cage.y2, (cage.z1 + cage.z2) / 2); g.add(mTop);
    // 캐비닛 안 소품 — 바구니·냄비·병 (상부 선반)
    for (const [bx2, br] of [[-3.2, 0.24], [-1.9, 0.2], [0.1, 0.26], [1.9, 0.22], [3.3, 0.24]]) {
      const bk = new THREE.Mesh(new THREE.CylinderGeometry(br, br * 0.82, 0.34, 14), oakLight); bk.position.set(bx2, cage.y1 + 0.04 + 0.17, 8.9); bk.castShadow = false; g.add(bk);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(br, 0.02, 6, 16), oak); rim.rotation.x = Math.PI / 2; rim.position.set(bx2, cage.y1 + 0.04 + 0.34, 8.9); rim.castShadow = false; g.add(rim);
    }
    // 캐비닛 하단 웜 LED 라인 + 다운 스포트 4개
    addBox(g, cw - 0.12, 0.035, 0.04, ledWarm, 0, cage.y1 - 0.03, cage.z2 + 0.03, flat);
    for (const sx of [-3.1, -1.05, 1.05, 3.1]) spotHead(sx, cage.y1 - 0.08, cage.z2 - 0.08);
    // FOOD COURT 간판
    const sg = addSign(3.4, 0.5, 'FOOD COURT', 'OPEN KITCHEN · DELI', { glow: 0.9 });
    sg.position.set(0, 3.23, 9.5); g.add(sg);
    addBox(g, 3.46, 0.035, 0.05, ledWarm, 0, 2.97, 9.53, flat);
    // 그리너리 (캐비닛 위 모서리)
    for (const [lx, lz, ls] of [[-3.95, 8.55, 0.26], [3.95, 8.55, 0.26], [-3.9, 9.3, 0.2], [3.9, 9.3, 0.2]]) {
      const lf = new THREE.Mesh(new THREE.SphereGeometry(ls, 8, 6), leafMat); lf.scale.set(1.1, 0.7, 1.0); lf.position.set(lx, cage.y2 + 0.16, lz); lf.castShadow = false; g.add(lf);
    }
    col(-3.95, 3.95, 8.45, 9.52, 'food-court-bar');
    col(-3.95, -3.15, 9.52, 11.72, 'food-court-bar');
    col(3.15, 3.95, 9.52, 11.72, 'food-court-bar');
  }

  /* ============================================================
     6) BEVERAGE — 세로형 유리 도어 음료 냉장고 줄 (동벽 · 남쪽 구역)
     ============================================================ */
  {
    const row = [
      ['upright-freezer', 14.42], ['upright-freezer', 15.42], ['upright-freezer', 16.42],
      ['drink-cooler-outdoor', 17.46], ['upright-freezer', 18.48],
    ];
    for (const [key, z] of row) {
      mountGLB(g, key, { position: [16.58, 0, z], yaw: -Math.PI / 2, size: [0.95, 2.06, 0.92], mode: 'height', maxW: 0.98, castShadow: false, receiveShadow: false });
    }
    // 냉장고 하단 받침 · LED 라인
    addBox(g, 0.9, 0.08, 4.9, blackSteel, 16.62, 0.04, 16.45, flat);
    addBox(g, 0.035, 0.035, 4.7, ledWarm, 16.15, 0.115, 16.45, flat);
    const sg = addSign(3.9, 0.5, 'BEVERAGE', 'COLD DRINKS · DAILY', { glow: 0.9 });
    sg.position.set(16.86, 2.48, 16.45); sg.rotation.y = -Math.PI / 2; g.add(sg);
    addBox(g, 0.04, 0.04, 3.96, ledWarm, 16.83, 2.20, 16.45, flat);
    col(16.1, 17.15, 13.9, 19.0, 'beverage-wall');
  }

  /* ============================================================
     7) WINE & LIQUOR — 블랙 스틸 + 월넛 백바 선반 빽빽 진열 + 프로모션 우드 박스 아일랜드
     ============================================================ */
  {
    // 백바 6베이 (북벽 동쪽 · 앞면 +z)
    const bays = ['bar-back-spirit', 'bar-mirrored-bay', 'bar-bottle-steps', 'bar-glass-run', 'bar-fridge-bay', 'bar-back-spirit'];
    for (let i = 0; i < bays.length; i++) {
      const bx = 9.6 + i * 1.2;
      mountGLB(g, bays[i], { position: [bx, 0, -19.5], size: [1.19, 2.36, 0.46], mode: 'height', maxW: 1.19, castShadow: false, receiveShadow: false });
    }
    // 백바 상단 WINE & LIQUOR 간판 + 웜 라인
    const sg = addSign(6.5, 0.62, 'WINE & LIQUOR', 'SPIRITS · CHAMPAGNE · GIFT', { glow: 0.95 });
    sg.position.set(12.6, 3.02, -19.14); g.add(sg);
    addBox(g, 6.56, 0.04, 0.05, ledWarm, 12.6, 2.68, -19.12, flat);
    col(8.95, 16.25, -19.85, -19.15, 'wine-wall');
    // 동벽 와인 디스플레이 랙 3대 (앞면 -x)
    for (const z of [-18.4, -17.15, -15.9]) {
      mountGLB(g, 'bar-wine-rack', { position: [16.74, 0, z], yaw: -Math.PI / 2, size: [1.12, 1.56, 0.38], mode: 'height', maxW: 1.12, castShadow: false, receiveShadow: false });
    }
    addBox(g, 0.03, 0.04, 3.7, ledWarm, 16.44, 0.10, -17.15, flat);
    col(16.35, 17.15, -19.2, -15.2, 'wine-rack-wall');

    // 프로모션 우드 박스 아일랜드 (동측 통로 13.4, -11.0 — 기둥 라인 앞)
    const ix = 13.4, iz = -11.0;   // P1: 적벽돌 기둥(9.8,-12.9) 뒤를 벗어나 홀 중앙에서도 PROMOTION 간판이 가리지 않게 남쪽으로 이동
    // 1단 원목 크레이트 3개 + 2단 2개
    mountGLB(g, 'dovetail-wooden-crate', { position: [ix - 1.15, 0, iz], yaw: Math.PI / 2, size: [0.6, 0.48, 1.12], mode: 'contain', castShadow: false, receiveShadow: false });
    mountGLB(g, 'dovetail-wooden-crate', { position: [ix + 1.15, 0, iz], yaw: Math.PI / 2, size: [0.6, 0.48, 1.12], mode: 'contain', castShadow: false, receiveShadow: false });
    addBox(g, 1.08, 0.48, 1.5, oak, ix, 0.24, iz);
    addBox(g, 1.12, 0.05, 1.54, blackSteel, ix, 0.025, iz, flat);
    addBox(g, 0.74, 0.48, 0.9, oakLight, ix - 0.78, 0.72, iz);
    addBox(g, 0.74, 0.34, 0.9, oak, ix, 0.65, iz);
    addBox(g, 0.74, 0.48, 0.9, oakLight, ix + 0.78, 0.72, iz);
    addBox(g, 2.3, 0.04, 0.98, ledWarm, ix, 0.50, iz, flat);
    // 프로모션 헤더 보드
    const pr = addSign(2.5, 0.52, 'PROMOTION', 'WINE · SPARKLING · GIFT', { glow: 0.95 });
    pr.position.set(ix, 1.95, iz + 0.02); g.add(pr);   // P1: 히어로 병(상단 1.48m)과 겹치지 않게 상향
    for (const sx of [-1.15, 1.15]) addBox(g, 0.04, 1.12, 0.04, blackSteel, ix + sx, 1.34, iz, flat);
    addBox(g, 2.56, 0.04, 0.05, ledWarm, ix, 1.65, iz + 0.03, flat);
    // P1: 홀 중앙·서쪽(적벽돌 기둥 9.8,-12.9 뒤편)에서도 읽히도록 서향 간판 추가
    const prW = addSign(1.9, 0.42, 'PROMOTION', 'WINE · GIFT', { glow: 0.95 });
    prW.position.set(ix - 1.17, 1.78, iz); prW.rotation.y = -Math.PI / 2; g.add(prW);
    addBox(g, 0.04, 0.04, 1.96, ledWarm, ix - 1.20, 1.54, iz, flat);
    // 히어로 실사 상품 — 샴페인 아이스 버킷 + 골드 선물박스
    mountGLB(g, 'grab3d-champagne-ice-bucket', { position: [ix + 0.55, 0.97, iz + 0.1], size: [0.36, 0.44, 0.38], mode: 'contain', castShadow: false, receiveShadow: false });
    mountGLB(g, 'new-year-champagne-bottle', { position: [ix + 0.55, 1.06, iz + 0.1], yaw: 0.3, size: [0.14, 0.42, 0.14], mode: 'height', maxW: 0.14, maxD: 0.14, castShadow: false, receiveShadow: false });
    mountGLB(g, 'gold-gift-box', { position: [ix - 0.75, 0.96, iz + 0.12], yaw: 0.35, size: [0.3, 0.32, 0.3], mode: 'contain', castShadow: false, receiveShadow: false });
    mountGLB(g, 'gold-gift-box', { position: [ix - 0.22, 0.96, iz + 0.28], yaw: -0.2, size: [0.24, 0.26, 0.24], mode: 'contain', castShadow: false, receiveShadow: false });
    mountGLB(g, 'green-wine-bottle', { position: [ix - 0.95, 0.96, iz - 0.24], size: [0.1, 0.34, 0.1], mode: 'height', maxW: 0.095, maxD: 0.095, castShadow: false, receiveShadow: false });
    mountGLB(g, 'glass-whiskey-bottle', { position: [ix + 0.15, 0.96, iz - 0.22], yaw: 0.4, size: [0.13, 0.32, 0.13], mode: 'height', maxW: 0.12, maxD: 0.12, castShadow: false, receiveShadow: false });
    mountGLB(g, 'brown-beer-bottle', { position: [ix + 0.95, 0.96, iz + 0.3], yaw: -0.2, size: [0.08, 0.3, 0.08], mode: 'height', maxW: 0.08, maxD: 0.08, castShadow: false, receiveShadow: false });
    mountGLB(g, 'champagne-flute', { position: [0.55, 1.05, 9.13], yaw: 0.2, size: [0.085, 0.22, 0.085], mode: 'height', maxW: 0.085, maxD: 0.085, castShadow: false, receiveShadow: false });
    col(ix - 1.95, ix + 1.95, iz - 0.85, iz + 0.85, 'wine-promo');
  }

  /* ---------- 좌판(인스턴싱) 병 진열 — 백바 선반 · 프로모션 아일랜드 · 와인 랙 (저비용: InstancedMesh 3개) ---------- */
  {
    const bottles = [];
    const push = (x, y, z, type, s = 1) => bottles.push({ x, y, z, type, s });
    // 백바 6베이 — 선반 3단에 빽빽하게 (앞면 z = -19.24 근처)
    const bTypes = ['red', 'wine', 'whis', 'champ', 'beer', 'spark'];
    for (let i = 0; i < 6; i++) {
      const bx = 9.6 + i * 1.2;
      for (let row = 0; row < 3; row++) {
        const y = [1.02, 1.42, 1.80][row];
        const n = 7;
        for (let k = 0; k < n; k++) {
          const x = bx - 0.48 + k * (0.96 / (n - 1));
          const t = bTypes[(i * 3 + row * 2 + k) % bTypes.length];
          push(x, y, -19.30 + (k % 2) * 0.015, t, row === 2 ? 0.92 : 1);
        }
      }
    }
    // 프로모션 아일랜드 위 병 진열
    const ix = 13.4, iz = -11.0;   // P1: 적벽돌 기둥(9.8,-12.9) 뒤를 벗어나 홀 중앙에서도 PROMOTION 간판이 가리지 않게 남쪽으로 이동
    for (let k = 0; k < 6; k++) { push(ix - 0.98 + k * 0.17, 0.49, iz + 0.42, k % 2 ? 'red' : 'wine'); push(ix - 0.98 + k * 0.17, 0.49, iz - 0.42, k % 2 ? 'spark' : 'champ'); }
    for (let k = 0; k < 3; k++) { push(ix - 0.84 + k * 0.17, 0.97, iz + 0.36, k % 2 ? 'whis' : 'red'); push(ix - 0.2 + k * 0.17, 0.97, iz + 0.36, k % 2 ? 'champ' : 'wine'); }
    // 동벽 와인 랙 앞쪽 병
    for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) push(16.55, 0.35 + r * 0.36, -18.85 + k * 0.17, k % 2 ? 'red' : 'wine');
    for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) push(16.55, 0.35 + r * 0.36, -17.6 + k * 0.17, k % 2 ? 'wine' : 'spark');
    for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) push(16.55, 0.35 + r * 0.36, -16.35 + k * 0.17, k % 2 ? 'champ' : 'red');

    const COL = { red: [0x4a1f24, 0xf0e2c4], wine: [0x2c4a2a, 0xe8d9b0], whis: [0x7a4a1e, 0xf4ecd8], champ: [0x24391f, 0xd9b45e], beer: [0x5a3416, 0xe8dcc0], spark: [0x3f5a36, 0xefe6c4] };
    const bodyG = new THREE.CylinderGeometry(0.034, 0.036, 0.25, 8); bodyG.translate(0, 0.125, 0);
    const neckG = new THREE.CylinderGeometry(0.012, 0.017, 0.10, 6); neckG.translate(0, 0.30, 0);
    const labelG = new THREE.CylinderGeometry(0.0355, 0.0375, 0.085, 8); labelG.translate(0, 0.115, 0);
    const bMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.26, metalness: 0.2 });
    const nMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.32, metalness: 0.4 });
    const lMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62 });
    const bodies = new THREE.InstancedMesh(bodyG, bMat, bottles.length);
    const necks = new THREE.InstancedMesh(neckG, nMat, bottles.length);
    const labels = new THREE.InstancedMesh(labelG, lMat, bottles.length);
    const dummy = new THREE.Object3D(); const cc = new THREE.Color();
    for (let i = 0; i < bottles.length; i++) {
      const b = bottles[i];
      dummy.position.set(b.x, b.y, b.z); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(b.s); dummy.updateMatrix();
      bodies.setMatrixAt(i, dummy.matrix); necks.setMatrixAt(i, dummy.matrix); labels.setMatrixAt(i, dummy.matrix);
      const pal = COL[b.type] || COL.wine;
      bodies.setColorAt(i, cc.setHex(pal[0])); labels.setColorAt(i, cc.setHex(pal[1]));
    }
    for (const im of [bodies, necks, labels]) { im.castShadow = false; im.receiveShadow = false; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; g.add(im); }
  }

  /* ============================================================
     8) 신선·델리 아일랜드 — 델리 카운터(실사형) · 오픈 칠러(유제품)
     ============================================================ */
  {
    // bo_deli 앞 델리 카운터 (실사형 GLB · 3.02×1.61)
    mountGLB(g, 'deli-counter', { position: [-6.4, 0, -15.4], size: [2.9, 1.56, 0.9], mode: 'height', maxW: 2.9, castShadow: false, receiveShadow: false });
    addBox(g, 2.9, 0.03, 0.03, ledWarm, -6.4, 0.10, -14.93, flat);
    col(-7.9, -4.9, -15.9, -14.9, 'deli-island');
    // bo_grocer 앞 오픈 칠러 2대 (유제품 냉장)
    mountGLB(g, 'refrigerated-display', { position: [0.35, 0, -15.0], size: [1.52, 2.02, 0.84], mode: 'height', maxW: 1.52, castShadow: false, receiveShadow: false });
    mountGLB(g, 'refrigerated-display', { position: [1.95, 0, -15.0], size: [1.52, 2.02, 0.84], mode: 'height', maxW: 1.52, castShadow: false, receiveShadow: false });
    addBox(g, 3.1, 0.035, 0.035, ledWarm, 1.15, 0.1, -14.58, flat);
    col(-0.45, 2.75, -15.45, -14.55, 'chiller-island');
  }

  /* ============================================================
     9) 그리너리 화분 · 행잉 배너
     ============================================================ */
  {
    const pots = [[-3.05, 14.25, 0.8], [8.4, 14.25, 0.85], [16.15, -13.55, 0.9], [6.0, 17.85, 0.7], [-12.1, 14.7, 0.7]];
    for (const [px, pz, sc] of pots) {
      // 화분(GL B) + 잎 클러스터(코드) — 잎이 화분 위로 풍성하게 올라오게
      const pb = new THREE.Mesh(new THREE.CylinderGeometry(0.26 * sc, 0.2 * sc, 0.5 * sc, 12), new THREE.MeshStandardMaterial({ color: 0xb56b45, roughness: 0.85 }));
      pb.position.set(px, 0.25 * sc, pz); pb.castShadow = false; g.add(pb);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * sc, 0.27 * sc, 0.07 * sc, 12), new THREE.MeshStandardMaterial({ color: 0xc27a52, roughness: 0.8 }));
      rim.position.set(px, 0.5 * sc, pz); rim.castShadow = false; g.add(rim);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025 * sc, 0.035 * sc, 0.55 * sc, 6), new THREE.MeshStandardMaterial({ color: 0x5a4026, roughness: 0.9 }));
      stem.position.set(px, 0.72 * sc, pz); stem.castShadow = false; g.add(stem);
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9, rr = (0.12 + (i % 3) * 0.09) * sc;
        const lf = new THREE.Mesh(new THREE.SphereGeometry((0.2 - (i % 2) * 0.04) * sc, 7, 5), i % 2 ? leafMat : leafMat2);
        lf.scale.set(1.35, 0.55, 0.9); lf.rotation.z = (i % 2 ? 1 : -1) * 0.45; lf.rotation.y = a;
        lf.position.set(px + Math.cos(a) * rr, (0.88 + (i % 3) * 0.14) * sc, pz + Math.sin(a) * rr); lf.castShadow = false; g.add(lf);
      }
    }
    // 천장 행잉 배너 (도착 구역 → 안쪽으로 시선 유도)
    addBanner(0.6, 2.58, 17.3, 1.02, 1.72, 'B1 FOOD HALL', 'FRESH MARKET\nBAKERY · WINE', true);
    addBanner(-3.4, 2.60, 17.1, 0.92, 1.58, 'FRESH MARKET', 'PRODUCE · DAILY', true);
    addBanner(9.0, 2.60, 17.1, 0.92, 1.58, 'BEVERAGE', 'COLD DRINKS · DAILY', true);
  }

  /* ============================================================
     P1: 천장 인스턴스 생성 + 정적 메시 병합
     · 천장 디테일(ceilG) 은 따로 병합해 ceilG 안에 둔다 — 탑뷰(setTopView)에서 천장과 함께 숨겨지도록.
     · 메인 g 는 ceilG 서브트리를 빼고 병합(중복 방지).
     ============================================================ */
  const addInstanced = (geo, mat, mats, parent) => {
    if (!mats.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = false; im.receiveShadow = false;
    im.computeBoundingSphere && im.computeBoundingSphere();
    parent.add(im);
    return im;
  };
  addInstanced(new THREE.BoxGeometry(1, 1, 1), blackMatte, ceilBoxM, ceilG);                 // 트러스트·레일
  addInstanced(new THREE.CylinderGeometry(1, 1, 1, 10), blackMatte, ceilDuctM, ceilG);          // 환기 덕트
  addInstanced(new THREE.CylinderGeometry(0.055, 0.048, 0.15, 10), blackMatte, spotBodyM, ceilG); // 스포트 바디
  addInstanced(new THREE.CylinderGeometry(0.043, 0.043, 0.014, 10), ledWarm, spotLensM, ceilG);   // 스포트 렌즈(발광 별도 유지)
  addInstanced(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6), blackMatte, spotStemM, ceilG);  // 스포트 스텝
  const skipMerge = new Set(W.interactables || []);
  const zoneNMS = (x, z) => (z < 6.0 ? 'north' : 'south');
  const ceilStats = mergeStaticGroup(ceilG, { skip: skipMerge });
  const mainStats = mergeStaticGroup(g, { skip: new Set([...skipMerge, ceilG]), zone: zoneNMS });
  W.b1MergeStats = { ceil: ceilStats, main: mainStats, instances: { trussRail: ceilBoxM.length, ducts: ceilDuctM.length, spots: spotBodyM.length } };
}

/* ================= 3F 리빙 · 가전관 ================= */
function buildLivingHall(scene, W, def, g, M, T) {
  // 리빙 거실 다이오라마
  const rug = plane(6.2, 4.2, M.carpet, { rx: -Math.PI / 2 });
  rug.position.set(-7.4, 0.03, 3.0);
  g.add(rug);
  const sofa = new THREE.Group(); sofa.position.set(-7.4, 0, 2.0); sofa.rotation.y = Math.PI; g.add(sofa);
  // 3F 리빙 거실 — 소파가 커피 테이블(z 0.5, 북쪽)을 바라보게 180° 돌렸다(지윤 님 제보).
  addBox(sofa, 2.6, 0.42, 0.95, M.cloth, 0, 0.3, 0);
  addBox(sofa, 2.6, 0.6, 0.22, M.cloth, 0, 0.62, -0.38);
  for (const s of [-1, 1]) addBox(sofa, 0.24, 0.55, 0.95, M.cloth, s * 1.16, 0.55, 0);   // 팔걸이를 몸통 안쪽에 물려 결합
  for (let i = 0; i < 3; i++) addBox(sofa, 0.74, 0.15, 0.85, M.ivory, -0.84 + i * 0.84, 0.52, 0, { receive: false });
  W.addCollider(-8.7, -6.1, 1.5, 2.5, { floor: def.code, tag: 'sofa' });
  addBox(g, 1.5, 0.06, 0.8, M.walnutLight, -7.4, 0.42, 0.5);
  // 다리를 상판 모서리 안쪽(10cm 여유)에 물리고 상판 밑 프레임으로 이어 준다
  for (const [dx, dz] of [[-0.64, -0.29], [0.64, -0.29], [-0.64, 0.29], [0.64, 0.29]]) addBox(g, 0.05, 0.39, 0.05, M.darkMetal, -7.4 + dx, 0.195, 0.5 + dz, { receive: false });
  for (const dz of [-0.29, 0.29]) addBox(g, 1.32, 0.05, 0.05, M.walnut, -7.4, 0.365, 0.5 + dz, { receive: false });
  for (const dx of [-0.64, 0.64]) addBox(g, 0.05, 0.05, 0.62, M.walnut, -7.4 + dx, 0.365, 0.5, { receive: false });
  W.addCollider(-8.2, -6.6, 0.1, 0.9, { floor: def.code, tag: 'table' });
  // TV 월 — 서쪽 벽에 납작하게(두께 0.12m) 붙인다. 벽 필라스터(z=-9·-3·3·9)를 피해 z=6.2 로 옮겼다.
  //   (예전엔 가로·세로가 뒤바뀌어 벽에서 2.9m 튀어나와 포스터를 뚫었다)
  addBox(g, 0.12, 1.66, 2.42, M.charcoal, -12.48, 1.45, 6.2, { receive: false });
  addBox(g, 0.16, 0.06, 2.5, M.brassDim, -12.46, 2.30, 6.2, { receive: false });
  addBox(g, 0.16, 0.06, 2.5, M.brassDim, -12.46, 0.60, 6.2, { receive: false });
  const tvTex = TEX.posterTex(11);
  const tvScr = plane(2.1, 1.2, new THREE.MeshStandardMaterial({ map: tvTex, emissive: 0xffffff, emissiveMap: tvTex, emissiveIntensity: 0.35, roughness: 0.35 }), { ry: Math.PI / 2, receive: false });
  tvScr.position.set(-12.41, 1.55, 6.2); g.add(tvScr);
  W.addCollider(-12.62, -12.36, 4.7, 7.7, { floor: def.code, tag: 'display' });
  // 침실 세트
  const bed = new THREE.Group(); bed.position.set(-10.2, 0, -6.0); g.add(bed);
  addBox(bed, 2.1, 0.32, 2.6, M.walnut, 0, 0.24, 0);
  addBox(bed, 1.95, 0.24, 2.4, M.ivory, 0, 0.5, 0, { receive: false });
  addBox(bed, 2.1, 0.9, 0.14, M.walnut, 0, 0.66, -1.3);
  W.addCollider(-11.3, -9.1, -7.3, -4.7, { floor: def.code, tag: 'bed' });
  // ── 키친 쇼룸 (KITCHEN LAB 앞) — 아일랜드 조리대 2대
  //    대리석 상판 위에 인덕션 쿡탑(화구 링)·스텐 냄비·프라이팬·싱크볼·ㄱ자 수전·도마·커피머신·식기를 올린다.
  const kitchenIsland = (x, z, w) => {
    const topY = 0.94;
    addBox(g, w, 0.88, 1.0, M.ivory, x, 0.44, z);
    addBox(g, w + 0.06, 0.07, 1.06, M.marble, x, topY, z, { receive: false });
    // 서랍 손잡이 · 하부 홈
    for (let i = 0; i < 3; i++) {
      // 도어 3짝 중심 = 몸통 3등분의 가운데(x - w/3, x, x + w/3) — 예전엔 i=2 가 x+w/2 로 튀어나갔다
      const dcx = x - w / 3 + i * (w / 3);
      addBox(g, w / 3 - 0.08, 0.5, 0.02, M.cream, dcx, 0.52, z + 0.505, { receive: false });
      addBox(g, w / 6, 0.025, 0.04, M.brassDim, dcx, 0.68, z + 0.52, { receive: false });
    }
    addBox(g, w, 0.06, 0.06, M.darkMetal, x, 0.06, z + 0.5, { receive: false });
    // 인덕션 쿡탑 (검은 유리 + 동그란 화구 링 4구 + 터치 버튼)
    const hobW = Math.min(1.1, w * 0.42);
    const hobX = x - w / 2 + hobW / 2 + 0.18;
    addBox(g, hobW, 0.022, 0.62, new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.18, metalness: 0.45 }), hobX, topY + 0.048, z - 0.02, { receive: false });
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x8a2a2a, emissive: 0x5a1414, emissiveIntensity: 0.6, roughness: 0.4 });
    for (const [dx, dz, r] of [[-0.26, -0.14, 0.11], [0.26, -0.14, 0.09], [-0.26, 0.16, 0.09], [0.26, 0.16, 0.11]]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.008, 6, 20), ringMat);
      ring.rotation.x = Math.PI / 2; ring.position.set(hobX + dx, topY + 0.061, z - 0.02 + dz); g.add(ring);
    }
    for (let i = 0; i < 4; i++) addBox(g, 0.05, 0.006, 0.02, new THREE.MeshBasicMaterial({ color: 0xffb060 }), hobX + 0.3, topY + 0.06, z - 0.24 + i * 0.05, { receive: false });
    // 냄비 · 프라이팬
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.14, 0.17, 16), M.steel);
    pot.position.set(hobX - 0.26, topY + 0.15, z + 0.14); g.add(pot);
    const potLid = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.152, 0.02, 16), M.steel);
    potLid.position.set(hobX - 0.26, topY + 0.245, z + 0.14); g.add(potLid);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), M.charcoal);
    knob.position.set(hobX - 0.26, topY + 0.265, z + 0.14); g.add(knob);
    const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.045, 18), M.charcoal);
    pan.position.set(hobX + 0.26, topY + 0.085, z - 0.14); g.add(pan);
    addBox(g, 0.22, 0.022, 0.035, M.charcoal, hobX + 0.55, topY + 0.09, z - 0.14, { receive: false });
    // 싱크볼 + ㄱ자 수전
    const sinkX = x + w / 2 - 0.62;
    addBox(g, 0.52, 0.03, 0.4, M.steel, sinkX, topY + 0.04, z + 0.06, { receive: false });
    addBox(g, 0.44, 0.12, 0.32, new THREE.MeshStandardMaterial({ color: 0x9aa2a8, roughness: 0.25, metalness: 0.85 }), sinkX, topY + 0.055, z + 0.06, { receive: false });
    const faucetBase = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.06, 12), M.steel);
    faucetBase.position.set(sinkX, topY + 0.07, z - 0.16); g.add(faucetBase);
    const faucetPost = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 10), M.steel);
    faucetPost.position.set(sinkX, topY + 0.24, z - 0.16); g.add(faucetPost);
    addBox(g, 0.02, 0.02, 0.28, M.steel, sinkX, topY + 0.40, z - 0.05, { receive: false });
    addBox(g, 0.02, 0.09, 0.02, M.steel, sinkX, topY + 0.36, z + 0.08, { receive: false });
    // 도마 · 식기 · 커피머신
    addBox(g, 0.34, 0.028, 0.22, plainColor('#c9a06a', M), x + 0.1, topY + 0.05, z + 0.26, { receive: false });
    for (let i = 0; i < 2; i++) {
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.02, 16), M.ivory);
      plate.position.set(x + w / 2 - 0.55 + i * 0.02, topY + 0.06 + i * 0.022, z - 0.28); g.add(plate);
    }
    if (w > 2) {
      addBox(g, 0.34, 0.4, 0.3, M.charcoal, x + w / 2 - 0.3, topY + 0.22, z + 0.28, { receive: false });
      addBox(g, 0.3, 0.1, 0.02, new THREE.MeshStandardMaterial({ color: 0x2a2e33, emissive: 0x8a6a2a, emissiveIntensity: 0.5, roughness: 0.4 }), x + w / 2 - 0.3, topY + 0.3, z + 0.44, { receive: false });
      addBox(g, 0.24, 0.02, 0.2, M.steel, x + w / 2 - 0.3, topY + 0.03, z + 0.18, { receive: false });
    }
    W.addCollider(x - w / 2, x + w / 2, z - 0.52, z + 0.52, { floor: def.code, tag: 'display' });
  };
  kitchenIsland(6.8, -5.6, 3.2);
  kitchenIsland(11.0, -8.4, 1.6);
  // ── 중앙 리빙 쇼룸 — 다이닝 아일랜드 + 펜던트 + 플로어 램프 + 플랜터 (휑하던 중앙 채우기)
  const rug2 = plane(5.0, 3.4, M.carpet, { rx: -Math.PI / 2 });
  rug2.position.set(0.4, 0.028, 4.2); g.add(rug2);
  addBox(g, 2.6, 0.07, 1.3, M.walnutLight, 0.4, 0.76, 4.2, { receive: true });
  addBox(g, 2.64, 0.02, 1.34, M.brass, 0.4, 0.80, 4.2, { receive: false });
  for (const [dx, dz] of [[-1.1, -0.5], [1.1, -0.5], [-1.1, 0.5], [1.1, 0.5]]) {
    addBox(g, 0.08, 0.73, 0.08, M.walnut, 0.4 + dx, 0.365, 4.2 + dz, { receive: false });
  }
  for (const dz of [-0.5, 0.5]) addBox(g, 2.3, 0.07, 0.07, M.walnutLight, 0.4, 0.69, 4.2 + dz, { receive: false });
  W.addCollider(-0.92, 1.72, 3.53, 4.87, { floor: def.code, tag: 'table' });
  // 의자 6개
  for (const [cx, cz, ry] of [[-0.9, 4.2, Math.PI / 2], [1.7, 4.2, -Math.PI / 2], [0.4, 2.9, 0], [0.4, 5.5, Math.PI], [-0.35, 3.3, 0.7], [1.15, 5.1, -2.4]]) {
    const ch = new THREE.Group(); ch.position.set(cx, 0, cz); ch.rotation.y = ry; g.add(ch);
    addBox(ch, 0.44, 0.06, 0.44, M.cloth, 0, 0.45, 0, { receive: false });
    addBox(ch, 0.44, 0.46, 0.06, M.cloth, 0, 0.68, -0.19, { receive: false });
    for (const [ox, oz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) addBox(ch, 0.04, 0.44, 0.04, M.darkMetal, ox, 0.22, oz, { receive: false });
  }
  // 테이블 소품 — 접시·컵·작은 화병
  for (const [dx, dz] of [[-0.7, -0.25], [0.0, 0.2], [0.7, -0.2]]) {
    const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.12, 0.02, 16), M.ivory);
    pl.position.set(0.4 + dx, 0.82, 4.2 + dz); g.add(pl);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.08, 12), M.cream);
    cup.position.set(0.4 + dx + 0.04, 0.86, 4.2 + dz + 0.06); g.add(cup);
  }
  const vase3 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.22, 12), M.vaseGlass || M.ivory);
  vase3.position.set(0.9, 0.9, 4.5); g.add(vase3);
  // 펜던트 조명 (테이블 위) — 얇은 줄 + 황동 갓 + 발광
  const pend = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.3, 6), M.brassDim);
  pend.position.set(0.4, 2.85, 4.2); g.add(pend);
  const shade3 = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.2, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0xf6ecd8, emissive: 0xffdcae, emissiveIntensity: 1.0, roughness: 0.6, side: THREE.DoubleSide }));
  shade3.position.set(0.4, 2.12, 4.2); g.add(shade3);
  const pl3 = new THREE.PointLight(0xffdca8, 6.5, 5.2, 2); pl3.position.set(0.4, 2.0, 4.2); g.add(pl3);
  // 플로어 램프 2
  for (const [lx, lz] of [[-3.0, 6.6], [3.2, 1.0]]) {
    addBox(g, 0.34, 0.04, 0.34, M.brassDim, lx, 0.02, lz, { receive: false });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.5, 8), M.brass);
    pole.position.set(lx, 0.77, lz); g.add(pole);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.27, 0.26, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0xf3e6cc, emissive: 0xffd8a0, emissiveIntensity: 0.95, roughness: 0.7, side: THREE.DoubleSide }));
    shade.position.set(lx, 1.62, lz); g.add(shade);
    W.addCollider(lx - 0.2, lx + 0.2, lz - 0.2, lz + 0.2, { floor: def.code, tag: 'lamp' });
  }
  // 플랜터 2
  for (const [px, pz] of [[4.6, 7.0], [-3.6, -0.8]]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.52, 16), M.stoneTop);
    pot.position.set(px, 0.26, pz); g.add(pot);
    for (let i = 0; i < 6; i++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), M.leaf);
      const a = (i / 6) * Math.PI * 2;
      leaf.position.set(px + Math.cos(a) * 0.16, 0.72 + Math.sin(i * 1.9) * 0.2, pz + Math.sin(a) * 0.16);
      leaf.scale.set(1, 0.7, 0.85); g.add(leaf);
    }
    W.addCollider(px - 0.34, px + 0.34, pz - 0.34, pz + 0.34, { floor: def.code, tag: 'plant' });
  }
  // 라운지 + 안내 — 부스 앞 통로에 매단 간판(부스 측벽에 가리지 않게)
  hallSign(g, M, '3F LIVING & APPLIANCE', 'LIVING HALL', 6.6, -12.2, 3.55);
  // d30: 아트리움 주변·서쪽 벽면·남쪽 로비의 빈 공간에 리빙·가전 쇼룸 채우기
  buildLivingShowroom(g, W, M, def);
  for (const [x, z] of [[-11.8, 12.0], [11.8, 12.0]]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.3, 0.6, 16), T.accent);
    pot.position.set(x, 0.3, z); pot.castShadow = true; g.add(pot);
    for (let i = 0; i < 7; i++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), M.leaf);
      const a = (i / 7) * Math.PI * 2;
      leaf.position.set(x + Math.cos(a) * 0.24, 1.1 + Math.sin(i * 1.7) * 0.26, z + Math.sin(a) * 0.24);
      leaf.scale.set(1, 0.65, 0.8); leaf.castShadow = true; g.add(leaf);
    }
    W.addCollider(x - 0.4, x + 0.4, z - 0.4, z + 0.4, { floor: def.code, tag: 'plant' });
  }
}

/* ================= 3F 리빙·가전 쇼룸 확장 (d30) =================
   아트리움 주변·서쪽(왼쪽) 벽면·남쪽 로비의 텅 빈 공간을 리빙·가전 테마 쇼룸으로 채운다.
   · 남서쪽: 침실 + 드레스룸(옷장·화장대·전신거울)
   · 남쪽 중앙: 소파·러그·플로어 램프 라운지
   · 남동쪽: 원형 다이닝 세트 + 펜던트 + 진열장
   · 북서쪽(아트리움 서편·벽면): 대형 TV·오디오 홈시어터 월
   · 아트리움 동쪽: 미니 소파 코너
   · 곳곳에 화분·카펫
   좌표는 확장 후 월드 좌표로 적고, 이 안에서 설계 좌표(÷EXP)로 바꿔 기존 addBox·콜라이더 래퍼(×EXP)를 탄다. */
function buildLivingShowroom(g, W, M, def) {
  const fl = def.code;
  const X = (v) => v / EXP;
  const bx = (w, h, d, mat, x, y, z, o) => addBox(g, w / EXP, h, d / EXP, mat, X(x), y, X(z), o);
  const col = (x1, x2, z1, z2, tag) => W.addCollider(x1 / EXP, x2 / EXP, z1 / EXP, z2 / EXP, { floor: fl, tag });
  const grp = (x, z, ry = 0) => {
    const gg = new THREE.Group(); gg.position.set(X(x), 0, X(z)); gg.rotation.y = ry; g.add(gg); return gg;
  };
  const gbx = (gg, w, h, d, mat, lx, y, lz, o) => addBox(gg, w / EXP, h, d / EXP, mat, X(lx), y, X(lz), o);
  const rugRect = (w, d, mat, x, z, y = 0.024) => {
    const p = plane(w / EXP, d / EXP, mat, { rx: -Math.PI / 2 });
    p.position.set(X(x), y, X(z)); g.add(p); return p;
  };
  const rugRound = (r, mat, x, z, y = 0.024) => {
    const p = new THREE.Mesh(new THREE.CircleGeometry(r / EXP, 40), mat);
    p.rotation.x = -Math.PI / 2; p.position.set(X(x), y, X(z)); p.receiveShadow = true; g.add(p); return p;
  };
  const sands = new THREE.MeshStandardMaterial({ color: 0xc9b79a, roughness: 0.98 });
  const taupe = new THREE.MeshStandardMaterial({ color: 0xa89684, roughness: 0.98 });
  const slateRug = new THREE.MeshStandardMaterial({ color: 0x8d8f96, roughness: 0.98 });
  const sageRug = new THREE.MeshStandardMaterial({ color: 0x8d9a8b, roughness: 0.98 });
  const sageCloth = new THREE.MeshStandardMaterial({ color: 0x6f7f6a, roughness: 0.9 });
  const sandCloth = new THREE.MeshStandardMaterial({ color: 0xb9a58c, roughness: 0.9 });
  const navyCloth = new THREE.MeshStandardMaterial({ color: 0x44525e, roughness: 0.9 });

  const potPlant = (x, z, h = 1.3, potR = 0.3) => {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(potR / EXP, potR * 0.82 / EXP, 0.52, 16), M.stoneTop);
    pot.position.set(X(x), 0.26, X(z)); pot.castShadow = true; g.add(pot);
    const soil = new THREE.Mesh(new THREE.CylinderGeometry((potR - 0.03) / EXP, (potR - 0.03) / EXP, 0.04, 14), M.soil);
    soil.position.set(X(x), 0.52, X(z)); g.add(soil);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, (h - 0.55) * 0.55, 8), M.walnut);
    trunk.position.set(X(x), 0.54 + (h - 0.55) * 0.28, X(z)); g.add(trunk);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.24, 9, 7), M.leaf);
      leaf.scale.set(1, 0.68, 0.82);
      leaf.position.set(X(x + Math.cos(a) * 0.2), 0.95 + (h - 0.95) * (0.45 + 0.5 * Math.abs(Math.sin(i * 1.7))), X(z + Math.sin(a) * 0.2));
      leaf.castShadow = true; g.add(leaf);
    }
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), M.leaf);
    top.scale.set(1, 0.8, 1); top.position.set(X(x), h * 0.86, X(z)); g.add(top);
    col(x - 0.4, x + 0.4, z - 0.4, z + 0.4, 'plant');
  };
  const floorLamp = (x, z, lit = true) => {
    bx(0.34, 0.05, 0.34, M.brassDim, x, 0.025, z, { receive: false });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.5, 8), M.brass);
    pole.position.set(X(x), 0.78, X(z)); g.add(pole);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.28, 0.28, 18, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xf3e6cc, emissive: 0xffd8a0, emissiveIntensity: 0.95, roughness: 0.7, side: THREE.DoubleSide }));
    shade.position.set(X(x), 1.64, X(z)); g.add(shade);
    if (lit) { const pl = new THREE.PointLight(0xffdca8, 4.2, 4.6, 2); pl.position.set(X(x), 1.55, X(z)); g.add(pl); }
    col(x - 0.2, x + 0.2, z - 0.2, z + 0.2, 'lamp');
  };
  // 소파 — 로컬 -z 가 등받이(회전 0 이면 +z 남쪽을 바라봄)
  const sofa3 = (x, z, ry, cloth) => {
    const s = grp(x, z, ry);
    gbx(s, 2.6, 0.4, 0.95, M.walnut, 0, 0.2, 0);
    gbx(s, 2.56, 0.14, 0.9, cloth, 0, 0.42, 0.01, { receive: false });
    gbx(s, 2.6, 0.62, 0.22, cloth, 0, 0.66, -0.37);
    for (const sd of [-1, 1]) gbx(s, 0.22, 0.56, 0.95, cloth, sd * 1.19, 0.5, 0);
    for (let i = 0; i < 3; i++) gbx(s, 0.735, 0.15, 0.84, M.ivory, -0.735 + i * 0.735, 0.55, 0.02, { receive: false });
    for (let i = 0; i < 3; i++) gbx(s, 0.70, 0.4, 0.14, M.ivory, -0.735 + i * 0.735, 0.82, -0.24, { receive: false });
    gbx(s, 0.52, 0.36, 0.14, sandCloth, -0.86, 0.78, -0.1, { receive: false });
    gbx(s, 0.52, 0.36, 0.14, sageCloth, 0.86, 0.78, -0.1, { receive: false });
    return s;
  };
  const loveseat = (x, z, ry, cloth) => {
    const s = grp(x, z, ry);
    gbx(s, 1.75, 0.36, 0.82, M.walnut, 0, 0.18, 0);
    gbx(s, 1.75, 0.16, 0.8, cloth, 0, 0.42, 0, { receive: false });
    gbx(s, 1.75, 0.5, 0.18, cloth, 0, 0.62, -0.32);
    for (const sd of [-1, 1]) gbx(s, 0.16, 0.44, 0.8, cloth, sd * 0.8, 0.5, 0);
    for (let i = 0; i < 2; i++) gbx(s, 0.72, 0.14, 0.7, M.ivory, -0.36 + i * 0.72, 0.55, 0.03, { receive: false });
    gbx(s, 0.46, 0.34, 0.13, navyCloth, -0.34, 0.78, -0.18, { receive: false });
    return s;
  };
  // 의자 — 로컬 -z 가 등받이
  const chair = (x, z, ry, cloth = M.cloth) => {
    const c = grp(x, z, ry);
    gbx(c, 0.46, 0.06, 0.44, cloth, 0, 0.45, 0, { receive: false });
    gbx(c, 0.44, 0.46, 0.06, cloth, 0, 0.68, -0.19, { receive: false });
    for (const [ox, oz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) gbx(c, 0.04, 0.44, 0.04, M.darkMetal, ox, 0.22, oz, { receive: false });
  };
  const coffeeTable = (x, z, w, d, h = 0.42) => {
    bx(w, 0.06, d, M.walnutLight, x, h, z);
    bx(w + 0.04, 0.02, d + 0.04, M.brass, x, h + 0.04, z, { receive: false });
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) bx(0.05, h - 0.06, 0.05, M.darkMetal, x + dx * (w / 2 - 0.14), (h - 0.06) / 2, z + dz * (d / 2 - 0.14), { receive: false });
    for (const dz of [-1, 1]) bx(w - 0.24, 0.05, 0.05, M.walnut, x, h - 0.065, z + dz * (d / 2 - 0.14), { receive: false });
    for (const dx of [-1, 1]) bx(0.05, 0.05, d - 0.24, M.walnut, x + dx * (w / 2 - 0.14), h - 0.065, z, { receive: false });
    col(x - w / 2, x + w / 2, z - d / 2, z + d / 2, 'table');
  };
  const books = (x, y, z) => { // 테이블 위 잡지·책
    bx(0.34, 0.03, 0.26, sandCloth, x, y + 0.015, z, { receive: false });
    bx(0.30, 0.03, 0.22, sageCloth, x + 0.02, y + 0.045, z + 0.01, { receive: false });
    bx(0.24, 0.03, 0.18, M.ivory, x - 0.03, y + 0.075, z - 0.01, { receive: false });
  };
  const tableLamp = (x, z, y = 0.46) => {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.045, 14), M.brassDim); base.position.set(X(x), y + 0.02, X(z)); g.add(base);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.3, 8), M.brass); stem.position.set(X(x), y + 0.19, X(z)); g.add(stem);
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 0.18, 14, 1, true), new THREE.MeshStandardMaterial({ color: 0xf6ecd8, emissive: 0xffdca8, emissiveIntensity: 0.8, roughness: 0.7, side: THREE.DoubleSide }));
    sh.position.set(X(x), y + 0.4, X(z)); g.add(sh);
  };

  /* ── A. 침실·드레스룸 쇼룸 (남서쪽 — x -16.6~-8.2 · z 11.8~19.8) ── */
  rugRect(5.6, 4.3, sands, -12.2, 14.2, 0.026);
  // 침대 (머리판 서벽 x=-16.9)
  bx(2.6, 0.30, 2.1, M.walnut, -15.2, 0.23, 14.2);
  bx(2.42, 0.24, 1.96, M.ivory, -15.24, 0.5, 14.2, { receive: false });
  bx(0.14, 1.08, 2.1, M.walnut, -16.44, 0.72, 14.2);
  bx(0.16, 0.06, 2.16, M.brass, -16.42, 1.28, 14.2, { receive: false });
  gbx(grp(-15.95, 13.72), 0.42, 0.16, 0.68, M.ivory, 0, 0.68, 0, { receive: false });
  gbx(grp(-15.95, 14.68), 0.42, 0.16, 0.68, M.ivory, 0, 0.68, 0, { receive: false });
  // 베드 러너 — 매트리스(x -16.45~-14.03 · z 13.22~15.18) 안에 맞물리게 배치하고 양옆으로 살짝 감싼다
  bx(0.62, 0.07, 1.90, sageCloth, -14.50, 0.645, 14.2, { receive: false });
  for (const sd of [-1, 1]) bx(0.62, 0.20, 0.03, sageCloth, -14.50, 0.54, 14.2 + sd * 0.965, { receive: false });
  col(-16.5, -13.9, 13.15, 15.25, 'bed');
  // 협탁 + 작은 조명
  bx(0.52, 0.5, 0.5, M.walnut, -16.25, 0.25, 12.55);
  bx(0.56, 0.04, 0.54, M.brass, -16.25, 0.52, 12.55, { receive: false });
  tableLamp(-16.25, 12.55, 0.54);
  col(-16.52, -15.98, 12.28, 12.82, 'table');
  // 옷장 (남쪽 벽 — 창턱 아래 낮은 옷장 + 거울문)
  bx(3.3, 2.05, 0.62, M.walnut, -13.9, 1.025, 19.45);
  bx(3.36, 0.06, 0.66, M.brass, -13.9, 2.08, 19.45, { receive: false });
  bx(3.3, 0.08, 0.64, M.brassDim, -13.9, 0.06, 19.45, { receive: false });
  for (let i = 0; i < 4; i++) {
    const dx = -13.9 - 1.22 + i * 0.81;
    bx(0.72, 1.62, 0.05, i % 2 ? M.walnutLight : M.deepGreenMatte, dx, 1.15, 19.13, { receive: false });
    bx(0.04, 0.5, 0.05, M.brass, dx + 0.26, 1.2, 19.1, { receive: false });
    if (i % 2 === 1) bx(0.5, 0.95, 0.02, M.mirror, dx, 1.3, 19.1, { receive: false });
  }
  col(-15.6, -12.2, 19.1, 19.8, 'display');
  // 화장대 + 벽거울 + 스툴
  bx(1.6, 0.07, 0.52, M.marblePlain, -10.2, 0.76, 19.45);
  bx(0.5, 0.72, 0.46, M.walnutLight, -10.82, 0.36, 19.45);
  bx(0.5, 0.72, 0.46, M.walnutLight, -9.58, 0.36, 19.45);
  bx(0.05, 0.7, 0.08, M.brass, -10.2, 0.76, 19.68, { receive: false });
  const vMir = plane(1.0, 1.25, M.mirror, { ry: Math.PI, receive: false });
  vMir.position.set(X(-10.2), 1.62, X(19.83)); g.add(vMir);
  bx(1.08, 0.05, 0.06, M.brass, -10.2, 2.27, 19.81, { receive: false });
  bx(1.08, 0.05, 0.06, M.brass, -10.2, 0.97, 19.81, { receive: false });
  tableLamp(-10.75, 19.45, 0.8);
  // 스툴
  const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.44, 14), sageCloth);
  stool.position.set(X(-10.2), 0.22, X(18.72)); g.add(stool);
  const stoolLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 8), M.brass);
  stoolLeg.position.set(X(-10.2), 0.03, X(18.72)); g.add(stoolLeg);
  col(-11.05, -9.35, 19.15, 19.8, 'display');
  col(-10.44, -9.96, 18.48, 18.96, 'table');
  // 전신 거울 (서벽)
  bx(0.07, 2.0, 0.86, M.brass, -17.04, 1.12, 17.4, { receive: false });
  const fMir = plane(0.72, 1.86, M.mirror, { ry: Math.PI / 2, receive: false });
  fMir.position.set(X(-16.98), 1.12, X(17.4)); g.add(fMir);
  // 벤치 (침대 발치)
  bx(0.5, 0.08, 1.5, sandCloth, -13.2, 0.44, 14.2, { receive: false });
  for (const sd of [-1, 1]) bx(0.44, 0.4, 0.1, M.walnut, -13.2, 0.2, 14.2 + sd * 0.62);
  col(-13.48, -12.92, 13.4, 15.0, 'bench');
  floorLamp(-8.9, 16.9);
  potPlant(-8.4, 19.25, 1.25);

  /* ── B. 소파·러그·플로어 램프 라운지 (남쪽 중앙 — x -3.4~3.4 · z 12.3~17.2) ── */
  rugRect(6.2, 4.7, taupe, -0.1, 14.7, 0.03);
  rugRect(5.6, 4.1, sands, -0.1, 14.7, 0.032);
  sofa3(-0.1, 12.85, 0, sageCloth);
  col(-1.45, 1.25, 12.35, 13.35, 'sofa');
  coffeeTable(-0.1, 14.35, 1.5, 0.8, 0.42);
  books(-0.1, 0.45, 14.35);
  // 사이드 테이블 + 램프 (소파 오른쪽)
  const sideT = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 18), M.walnutLight);
  sideT.position.set(X(1.95), 0.5, X(12.85)); g.add(sideT);
  const sideTp = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.48, 10), M.brassDim);
  sideTp.position.set(X(1.95), 0.25, X(12.85)); g.add(sideTp);
  tableLamp(1.95, 12.85, 0.53);
  col(1.65, 2.25, 12.55, 13.15, 'table');
  loveseat(0.45, 16.35, Math.PI, navyCloth);
  col(-0.45, 1.35, 15.9, 16.8, 'sofa');
  floorLamp(-3.0, 13.35);
  floorLamp(3.05, 16.65);
  // 소파 앞 카펫 위 작은 벤치/오토만
  const ott = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.34, 18), sandCloth);
  ott.position.set(X(2.0), 0.17, X(15.55)); g.add(ott);
  col(1.58, 2.42, 15.13, 15.97, 'table');
  potPlant(3.35, 11.6, 1.15);

  /* ── C. 원형 다이닝 세트 + 진열장 (남동쪽 — x 6.2~15 · z 12.4~17.2) ── */
  rugRound(2.35, sands, 10.5, 14.8, 0.026);
  const dt = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.07, 36), M.walnutLight);
  dt.position.set(X(10.5), 0.77, X(14.8)); dt.castShadow = true; dt.receiveShadow = true; g.add(dt);
  const dtRim = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.03, 8, 40), M.brass);
  dtRim.rotation.x = Math.PI / 2; dtRim.position.set(X(10.5), 0.8, X(14.8)); g.add(dtRim);
  const dtPed = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 0.72, 16), M.walnut);
  dtPed.position.set(X(10.5), 0.37, X(14.8)); g.add(dtPed);
  col(9.55, 11.45, 13.85, 15.75, 'table');
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const cx = 10.5 + Math.cos(a) * 1.42, cz = 14.8 + Math.sin(a) * 1.42;
    chair(cx, cz, Math.atan2(10.5 - cx, 14.8 - cz), sandCloth);   // 로컬 -z 등받이 → 등이 바깥으로, atan2(dx,dz) 로 중심을 바라봄
    col(cx - 0.26, cx + 0.26, cz - 0.26, cz + 0.26, 'chair');
  }
  // 테이블 위 소품 — 접시·잔·화병
  for (const [dx, dz] of [[-0.35, -0.2], [0.3, 0.25], [0.25, -0.35], [-0.3, 0.3]]) {
    const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.13, 0.02, 16), M.ivory);
    pl.position.set(X(10.5 + dx), 0.815, X(14.8 + dz)); g.add(pl);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.09, 12), M.cream);
    cup.position.set(X(10.5 + dx + 0.06), 0.86, X(14.8 + dz + 0.05)); g.add(cup);
  }
  const dv = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.085, 0.24, 12), M.brass);
  dv.position.set(X(10.5), 0.92, X(14.8)); g.add(dv);
  for (let i = 0; i < 4; i++) {
    const fl2 = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), sageCloth);
    const a = i * 1.6;
    fl2.position.set(X(10.5) + Math.cos(a) * 0.07, 1.09 + (i % 2) * 0.05, X(14.8) + Math.sin(a) * 0.07); g.add(fl2);
  }
  // 펜던트 조명 (천장 H=3.55)
  const pendRod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.15, 6), M.brassDim);
  pendRod.position.set(X(10.5), 2.98, X(14.8)); g.add(pendRod);
  const pendShade = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.52, 0.34, 26, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xf6ecd8, emissive: 0xffdcae, emissiveIntensity: 1.05, roughness: 0.6, side: THREE.DoubleSide }));
  pendShade.position.set(X(10.5), 2.28, X(14.8)); g.add(pendShade);
  const pendDisc = new THREE.Mesh(new THREE.CircleGeometry(0.25, 20), M.lightPanel);
  pendDisc.rotation.x = Math.PI / 2; pendDisc.position.set(X(10.5), 2.24, X(14.8)); g.add(pendDisc);
  const pl2 = new THREE.PointLight(0xffdca8, 8.5, 6.4, 2); pl2.position.set(X(10.5), 2.1, X(14.8)); g.add(pl2);
  // 진열장 (동쪽 벽 — 화장실 블록 남쪽 빈 벽면)
  bx(0.52, 2.0, 1.9, M.walnut, 16.86, 1.0, 14.4);
  bx(0.56, 0.07, 1.96, M.brass, 16.84, 2.03, 14.4, { receive: false });
  bx(0.5, 1.7, 0.04, M.deepGreenMatte, 16.58, 1.05, 14.4, { receive: false });
  for (const dz of [-0.46, 0.46]) {
    bx(0.4, 0.05, 0.86, M.brassDim, 16.62, 0.72, 14.4 + dz, { receive: false });
    bx(0.4, 0.05, 0.86, M.brassDim, 16.62, 1.32, 14.4 + dz, { receive: false });
    const v1 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.32, 14), M.ivory); v1.position.set(X(16.6), 0.9, X(14.4 + dz)); g.add(v1);
    const v2 = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.24, 14), sageCloth); v2.position.set(X(16.6), 1.47, X(14.4 + dz)); g.add(v2);
  }
  col(16.55, 17.15, 13.4, 15.4, 'display');
  potPlant(13.7, 12.4, 1.3);
  potPlant(6.3, 17.45, 1.2);

  /* ── D. 대형 TV·오디오 홈시어터 월 (북서쪽 — 아트리움 서편 벽면 · x -17~-12.3 · z -13.8~-10.2) ── */
  rugRect(3.4, 3.3, slateRug, -14.4, -12.0, 0.026);
  // 미디어 콘솔 (서벽)
  bx(0.56, 0.48, 2.9, M.walnut, -16.73, 0.27, -12.0);
  bx(0.62, 0.05, 2.98, M.brass, -16.72, 0.53, -12.0, { receive: false });
  bx(0.05, 0.34, 2.9, M.charcoal, -16.46, 0.27, -12.0, { receive: false });
  for (const dz of [-1.1, -0.2, 0.7]) bx(0.03, 0.03, 0.5, M.brass, -16.43, 0.3, -12.0 + dz, { receive: false });
  col(-17.05, -16.4, -13.5, -10.5, 'display');
  // 대형 TV (벽걸이) — 베젤 1.5×2.66(월드), 화면은 베젤 안쪽에 사방 6cm 여백으로 딱 맞춘다.
  //   2026-12-20: 예전엔 화면 평면 폭을 EXP 확장 배율로 나누지 않아 3.19m 폭으로 베젤 밖까지 삐져나오고,
  //   하단 금테(y=1.24)가 화면을 관통했다 → 화면을 베젤 내부(2.54×1.38)로 줄이고 금테를 베젤 상·하단으로 정합.
  bx(0.1, 1.5, 2.66, M.charcoal, -17.04, 1.62, -12.0, { receive: false });
  bx(0.12, 0.06, 2.74, M.brassDim, -17.03, 2.4, -12.0, { receive: false });    // 상단 금테 — 베젤 윗변(2.37) 위
  bx(0.12, 0.06, 2.74, M.brassDim, -17.03, 0.84, -12.0, { receive: false });   // 하단 금테 — 베젤 아랫변(0.87) 아래(화면을 가리지 않음)
  const tvTex = TEX.posterPhotoTex(14);
  const tv2 = plane(2.54 / EXP, 1.38, new THREE.MeshStandardMaterial({ map: tvTex, emissive: 0xffffff, emissiveMap: tvTex, emissiveIntensity: 0.42, roughness: 0.3 }), { ry: Math.PI / 2, receive: false });
  tv2.position.set(X(-16.978), 1.62, X(-12.0)); g.add(tv2);
  // 타워 스피커 2대 + 사운드바 + 서브우퍼
  for (const dz of [-1.85, 1.85]) {
    bx(0.46, 1.32, 0.42, M.charcoal, -16.82, 0.66, -12.0 + dz);
    for (const [yy, rr] of [[0.95, 0.12], [0.52, 0.15], [1.16, 0.06]]) {
      const drv = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, 0.03, 18), M.darkMetal);
      drv.rotation.z = Math.PI / 2; drv.position.set(X(-16.58), yy, X(-12.0 + dz)); g.add(drv);
    }
    col(-17.05, -16.58, -12.0 + dz - 0.22, -12.0 + dz + 0.22, 'display');
  }
  bx(0.24, 0.12, 1.7, M.charcoal, -16.4, 0.62, -12.0, { receive: false });
  bx(0.6, 0.5, 0.6, M.charcoal, -16.78, 0.25, -10.55);   // 서브우퍼
  // 관람 소파 (스크린을 서쪽으로 바라봄 → rotation -PI/2)
  loveseat(-13.35, -12.0, -Math.PI / 2, M.cloth);
  col(-13.78, -12.92, -12.9, -11.1, 'sofa');
  // 사이드 테이블
  bx(0.42, 0.44, 0.42, M.walnutLight, -13.3, 0.22, -13.35);
  col(-13.52, -13.08, -13.57, -13.13, 'table');
  floorLamp(-12.5, -10.35);
  potPlant(-12.6, -13.3, 1.15);

  /* ── E. 미니 소파 코너 (아트리움 동쪽 — x 4.6~8.4 · z -6.3~-3.2) ── */
  rugRect(3.4, 2.7, taupe, 6.2, -4.95, 0.026);
  loveseat(6.2, -5.62, 0, sandCloth);
  col(5.32, 7.08, -6.06, -5.18, 'sofa');
  const ct2 = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.05, 22), M.walnutLight);
  ct2.position.set(X(6.2), 0.42, X(-4.5)); ct2.castShadow = true; g.add(ct2);
  const ctp2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.4, 10), M.darkMetal);
  ctp2.position.set(X(6.2), 0.2, X(-4.5)); g.add(ctp2);
  col(5.74, 6.66, -4.96, -4.04, 'table');
  floorLamp(7.95, -5.45);
  potPlant(4.65, -5.95, 1.05);
  // 러너 카펫 — 북쪽 부스 → 중앙 다이닝으로 이어지는 통로
  rugRect(2.3, 2.2, sageRug, 0.5, 11.15, 0.026);
  potPlant(-7.0, 10.6, 1.1);   // 다이닝↔라운지 사이 모서리
}

/* ================= 4F 컬처 · 키즈관 ================= */
function buildCultureHall(scene, W, def, g, M, T) {
  // ── 북 카페 열람석 — 상판 + 4다리 + 등받이 의자(좌판·등판·4다리)
  for (const [x, z] of [[-10.6, 4.4], [-7.6, 4.4], [-4.6, 4.4]]) {
    addBox(g, 2.2, 0.07, 0.9, M.walnutLight, x, 0.74, z, { receive: true });
    for (const [dx, dz] of [[-1.0, -0.38], [1.0, -0.38], [-1.0, 0.38], [1.0, 0.38]]) {
      addBox(g, 0.07, 0.71, 0.07, M.darkMetal, x + dx, 0.355, z + dz, { receive: false });
    }
    for (const s of [-1, 1]) {
      const cxx = x + s * 0.82, czz = z + 0.86;
      addBox(g, 0.42, 0.05, 0.42, T.accent, cxx, 0.45, czz, { receive: false });
      addBox(g, 0.42, 0.40, 0.06, T.accent, cxx, 0.66, czz + 0.20, { receive: false });
      for (const [ox, oz] of [[-0.16, -0.16], [0.16, -0.16], [-0.16, 0.16], [0.16, 0.16]]) {
        addBox(g, 0.04, 0.43, 0.04, M.darkMetal, cxx + ox, 0.215, czz + oz, { receive: false });
      }
    }
    // 상판 소품 — 책 한 권 + 작은 화분 + 트레이
    addBox(g, 0.20, 0.035, 0.14, M.brass, x - 0.55, 0.79, z + 0.05, { receive: false });
    const bk = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.03, 0.13), plainColor('#8a2a34', M));
    bk.position.set(x - 0.55, 0.82, z + 0.05); g.add(bk);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.12, 10), M.stoneTop);
    pot.position.set(x + 0.6, 0.83, z - 0.1); g.add(pot);
    const fol = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), M.leaf);
    fol.position.set(x + 0.6, 0.95, z - 0.1); fol.scale.set(1, 0.8, 1); g.add(fol);
    W.addCollider(x - 1.12, x + 1.12, z - 0.48, z + 0.48, { floor: def.code, tag: 'table' });
    W.addCollider(x - 1.05, x + 1.05, z + 0.6, z + 1.1, { floor: def.code, tag: 'chair' });
  }
  // ── 책장 — 원목 몸체 + 선반 판 + 높낮이·색이 다른 책
  const bookCols = ['#8a2a34', '#2b4a6a', '#c9a45c', '#3a5a3a', '#6a4a8a', '#d8cfc0', '#a8405c', '#2a2a2e', '#5a7a8a'];
  for (const [x, w] of [[-11.6, 1.8], [6.2, 2.4], [10.4, 1.8]]) {   // Phase A: 가운데 책장(x 0.4)이 아트리움 위에 떠 있던 문제 → 동측으로
    const d = 0.42, z0 = -8.2;
    addBox(g, w, 2.46, 0.06, M.walnut, x, 1.23, z0 - d / 2 + 0.03);
    addBox(g, w, 0.1, d, M.walnut, x, 0.05, z0);
    addBox(g, w, 0.08, d, M.walnut, x, 2.44, z0);
    for (const sx of [-1, 1]) addBox(g, 0.06, 2.46, d, M.walnut, x + sx * (w / 2 - 0.03), 1.23, z0);
    for (let r = 0; r < 4; r++) {
      const sy = 0.46 + r * 0.58;
      addBox(g, w - 0.12, 0.05, d - 0.04, M.walnutLight, x, sy, z0 + 0.01);
      let px = x - w / 2 + 0.13, i = 0;
      while (px < x + w / 2 - 0.16) {
        const seed = (i * 37 + r * 17) % 11;
        const bw = 0.045 + (seed % 4) * 0.014;
        const bh = 0.22 + (seed % 6) * 0.022;
        const lean = seed % 7 === 0;
        const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.22 + (seed % 3) * 0.02),
          plainColor(bookCols[(seed + r) % bookCols.length], M));
        b.position.set(px + bw / 2, sy + 0.025 + bh / 2, z0 + 0.02);
        if (lean) b.rotation.z = 0.16;
        g.add(b);
        // 책등 제목 띠
        const band = new THREE.Mesh(new THREE.BoxGeometry(bw * 1.02, 0.018, 0.222),
          plainColor('#e8dcc0', M));
        band.position.set(px + bw / 2, sy + 0.025 + bh * 0.72, z0 + 0.02);
        band.rotation.z = lean ? 0.16 : 0;
        g.add(band);
        px += bw + 0.012 + (seed % 5 === 0 ? 0.09 : 0);
        i++;
      }
    }
    W.addCollider(x - w / 2 - 0.05, x + w / 2 + 0.05, z0 - 0.25, z0 + 0.25, { floor: def.code, tag: 'shelf' });
  }
  // ── 키즈 놀이방 — 쿠션 벽 볼풀 + 키즈 라운지
  const play = new THREE.Group(); play.position.set(6.6, 0, 5.4); g.add(play);
  const radius = 2.1;
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xe8b8b0, roughness: 0.9 });
  // 바닥 쿠션(바깥 링) — 열린 원통
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.52, 28, 1, true), rimMat);
  rim.position.y = 0.26; rim.material.side = THREE.DoubleSide; play.add(rim);
  const rimTop = new THREE.Mesh(new THREE.TorusGeometry(radius - 0.02, 0.09, 8, 30), rimMat);
  rimTop.rotation.x = Math.PI / 2; rimTop.position.y = 0.52; play.add(rimTop);
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(radius - 0.04, radius - 0.12, 0.30, 28), new THREE.MeshStandardMaterial({ color: 0xb8a8d8, roughness: 0.95 }));
  basin.position.y = 0.15; play.add(basin);
  const ballMats = ['#e8899a', '#f2c94c', '#7fc4e8', '#9ad98a', '#c9a0e8'];
  // 공은 볼풀 내벽 안쪽에만, 바닥(분지 상단 0.30m)에 1~2단으로 쌓아 둔다
  //   예전엔 반경을 넉넉히 잡고 y 를 0.34~0.49 로 띄워 둠어서, 테두리 밖 허공이나 바닥 위에 뜬 공처럼 보였다.
  const BALL_R = 0.105;
  const pitFloor = 0.30;                       // 분지(원통) 윗면
  const innerR = radius - 0.14;                // 내벽 안쪽
  for (let i = 0; i < 34; i++) {
    const layer = i % 3;                       // 0단·1단·2단
    const a = (i / 34) * Math.PI * 2 * 3.1;
    const maxR = Math.max(0.18, innerR - BALL_R - layer * BALL_R * 1.15);
    const r = maxR * Math.sqrt(((i * 37) % 101) / 101);   // 가운데가 큼직하게 퍼지도록
    const b = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 10, 8), new THREE.MeshStandardMaterial({ color: ballMats[i % 5], roughness: 0.45 }));
    b.position.set(Math.cos(a) * r, pitFloor + BALL_R + layer * BALL_R * 1.5, Math.sin(a) * r);
    play.add(b);
  }
  W.addCollider(4.35, 8.85, 3.15, 7.65, { floor: def.code, tag: 'ballpit' });
  // 키즈 라운지 — 둥근 러그 + 낮은 원목 테이블(다리) + 파스텔 쿠션
  const rug = plane(3.6, 2.6, new THREE.MeshStandardMaterial({ color: 0xefe2cf, roughness: 0.98 }), { rx: -Math.PI / 2 });
  rug.position.set(6.6, 0.03, -1.2); g.add(rug);
  const tt = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.07, 24), M.walnutLight);
  tt.position.set(6.6, 0.44, -1.2); g.add(tt);
  for (const [dx, dz] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) {
    addBox(g, 0.07, 0.42, 0.07, M.darkMetal, 6.6 + dx, 0.21, -1.2 + dz, { receive: false });
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const cx2 = 6.6 + Math.cos(a) * 1.15, cz2 = -1.2 + Math.sin(a) * 0.85;
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.34, 16), new THREE.MeshStandardMaterial({ color: ['#e8b8b0', '#b8c8e8', '#c8e0b8', '#f0dcb0'][i], roughness: 0.9 }));
    st.position.set(cx2, 0.17, cz2); g.add(st);
    const cu = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshStandardMaterial({ color: ['#f0d0c8', '#cfd8f0', '#d8ecd0', '#f6e8c8'][i], roughness: 0.95 }));
    cu.scale.y = 0.45; cu.position.set(cx2, 0.38, cz2); g.add(cu);
  }
  W.addCollider(5.8, 7.4, -2.0, -0.4, { floor: def.code, tag: 'table' });
  // 파티션
  addBox(g, 0.12, 2.5, 8.0, M.ivory, 3.4, 1.25, 4.6);
  W.addCollider(3.25, 3.55, 0.6, 8.6, { floor: def.code, tag: 'wall' });
  // 층 사인 — 부스 앞 통로 쪽에 매단 간판(천장 조명과 겹치지 않게)
  // ── 중앙 컬처 쇼룸 — 신간 평대 2 · 피규어 유리 쇼케이스 · 키즈 블록 코너 · 플랜터 (휑한 중앙 채우기)
  const bookCols4 = ['#8a2a34', '#2b4a6a', '#c9a45c', '#3a5a3a', '#6a4a8a', '#a8405c', '#2a2a2e', '#5a7a8a'];
  const newsTable = (tx, tz, tw, td) => {
    addBox(g, tw, 0.6, td, M.walnutLight, tx, 0.32, tz, { receive: true });
    addBox(g, tw + 0.08, 0.05, td + 0.08, M.walnutLight, tx, 0.64, tz, { receive: false });
    addBox(g, tw - 0.1, 0.02, td - 0.1, M.carpet, tx, 0.665, tz, { receive: false });
    // 책을 낮게 쌓아 평대로 — 등(색 띠)이 보이게 세워 꽂는다
    const rows = 2, cols = Math.max(4, Math.round(tw / 0.34));
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i < cols; i++) {
        const seed = (i * 7 + r * 5 + Math.round(tx * 10)) % 11;
        const bw = 0.045 + (seed % 3) * 0.012;
        const bh = 0.2 + (seed % 4) * 0.02;
        const bx = tx - tw / 2 + 0.24 + i * ((tw - 0.44) / (cols - 1));
        const bz = tz - td / 2 + 0.22 + r * (td - 0.42);
        const bk = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.2), plainColor(bookCols4[(seed + r) % bookCols4.length], M));
        bk.position.set(bx, 0.68 + bh / 2, bz); bk.rotation.y = (r ? 0.06 : -0.04); g.add(bk);
        addBox(g, bw * 1.04, 0.016, 0.202, M.cream, bx, 0.68 + bh * 0.74, bz, { receive: false });
      }
    }
    // 소품 — 북마크 카드 · 작은 화분
    addBox(g, 0.16, 0.02, 0.11, M.brass, tx + tw / 2 - 0.28, 0.69, tz + td / 2 - 0.2, { receive: false });
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.12, 10), M.stoneTop);
    pot.position.set(tx - tw / 2 + 0.2, 0.73, tz + td / 2 - 0.18); g.add(pot);
    const fol = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), M.leaf);
    fol.position.set(tx - tw / 2 + 0.2, 0.84, tz + td / 2 - 0.18); fol.scale.set(1, 0.8, 1); g.add(fol);
    W.addCollider(tx - tw / 2 - 0.05, tx + tw / 2 + 0.05, tz - td / 2 - 0.05, tz + td / 2 + 0.05, { floor: def.code, tag: 'display' });
  };
  newsTable(-1.6, 1.4, 2.3, 1.15);
  newsTable(0.6, 5.6, 1.9, 1.0);
  // 피규어·굿즈 유리 쇼케이스
  const scz = -3.4, scx = 6.9, scw = 2.6;   // Phase A: 아트리움 개구부 한가운데 → 동측 슬래브 위로 이동
  addBox(g, scw, 0.62, 0.6, M.walnut, scx, 0.31, scz);
  addBox(g, scw + 0.06, 0.05, 0.66, M.brass, scx, 0.645, scz, { receive: false });
  const caseGlass4 = new THREE.Mesh(new THREE.BoxGeometry(scw - 0.08, 0.95, 0.54), M.glassCase);
  caseGlass4.position.set(scx, 1.15, scz); g.add(caseGlass4);
  addBox(g, scw + 0.04, 0.04, 0.62, M.brassDim, scx, 1.64, scz, { receive: false });
  for (let i = 0; i < 5; i++) {
    const px = scx - scw / 2 + 0.3 + i * ((scw - 0.6) / 4);
    addBox(g, 0.24, 0.05, 0.24, M.brassDim, px, 0.72, scz, { receive: false });
    const fig = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.22, 8), plainColor(['#d97a3a', '#5a9ad8', '#9ad98a', '#e8a0c0', '#f2c94c'][i], M));
    fig.position.set(px, 0.86, scz); g.add(fig);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), plainColor('#f0d6be', M));
    head.position.set(px, 1.0, scz); g.add(head);
  }
  const caseLight = new THREE.PointLight(0xffe2b8, 4.5, 3.2, 2);
  caseLight.position.set(scx, 1.56, scz); g.add(caseLight);
  W.addCollider(scx - scw / 2 - 0.06, scx + scw / 2 + 0.06, scz - 0.36, scz + 0.36, { floor: def.code, tag: 'display' });
  // 키즈 블록 코너 — 컬러 러그 + 블록 테이블 + 인형
  const kx = -1.8, kz = 7.0;
  const kRug = plane(3.0, 2.2, new THREE.MeshStandardMaterial({ color: 0xe8dfd0, roughness: 0.98 }), { rx: -Math.PI / 2 });
  kRug.position.set(kx, 0.026, kz); g.add(kRug);
  addBox(g, 1.2, 0.34, 0.9, M.walnutLight, kx, 0.2, kz);
  addBox(g, 1.24, 0.04, 0.94, M.brassDim, kx, 0.39, kz, { receive: false });
  for (let i = 0; i < 9; i++) {
    const blk = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), plainColor(['#e8899a', '#f2c94c', '#7fc4e8', '#9ad98a', '#c9a0e8'][i % 5], M));
    blk.position.set(kx - 0.3 + (i % 3) * 0.22, 0.49 + Math.floor(i / 3) * 0.17, kz - 0.2 + (Math.floor(i / 3) % 2) * 0.25);
    blk.rotation.y = i * 0.3; g.add(blk);
  }
  for (const [px, pz, col] of [[kx - 1.0, kz + 0.6, '#e8c8b0'], [kx + 1.0, kz - 0.6, '#f0d8e0']]) {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), plainColor(col, M));
    body.position.set(px, 0.18, pz); body.scale.set(1, 0.92, 0.9); g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), plainColor(col, M));
    head.position.set(px, 0.4, pz + 0.02); g.add(head);
    for (const ex of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), plainColor(col, M));
      ear.position.set(px + ex * 0.075, 0.49, pz + 0.02); g.add(ear);
    }
    for (const ex of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 5), plainColor('#3a2f28', M));
      eye.position.set(px + ex * 0.04, 0.42, pz + 0.115); g.add(eye);
    }
  }
  W.addCollider(kx - 0.7, kx + 0.7, kz - 0.52, kz + 0.52, { floor: def.code, tag: 'display' });
  // 플랜터 2
  for (const [px, pz] of [[5.2, -6.4], [2.2, 8.4]]) {   // Phase A: 화분(-2.6,-6.4)이 아트리움 위 → 5.2,-6.4
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.52, 16), M.stoneTop);
    pot.position.set(px, 0.26, pz); g.add(pot);
    for (let i = 0; i < 6; i++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), M.leaf);
      const a = (i / 6) * Math.PI * 2;
      leaf.position.set(px + Math.cos(a) * 0.16, 0.72 + Math.sin(i * 1.9) * 0.2, pz + Math.sin(a) * 0.16);
      leaf.scale.set(1, 0.7, 0.85); g.add(leaf);
    }
    W.addCollider(px - 0.34, px + 0.34, pz - 0.34, pz + 0.34, { floor: def.code, tag: 'plant' });
  }
  hallSign(g, M, '4F CULTURE & KIDS', 'CULTURE HALL', 6.6, -12.2, 3.55);
  void M; void T;
}

// 부스 앞 통로에 매다는 층 안내 간판 — 천장에서 내려오는 황동 지지대 포함
function hallSign(g, M, main, sub, x, z, ceilY) {
  const y = 2.72, h = 0.62, w = 4.2;
  // d22: 층 안내 간판도 공통 해상도 규칙(200px/m → 840px)으로 통일
  const tex = TEX.signTexAspect(main, sub, w / h, { tone: 'light', plate: true, px: TEX.signRes(w, h), glow: 0.55 });   // 어두운 매달림 판 위 밝은 크림/골드 글씨
  const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35, roughness: 0.55, metalness: 0.08, side: THREE.FrontSide });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  panel.position.set(x, y, z);
  panel.userData.sign = { main, sub, w, h, aspect: +(w / h).toFixed(3), tex: [tex.image.width, tex.image.height], kind: 'hall' };
  g.add(panel);
  // 뒤쪽에서 봐도 글자가 뒤집히지 않게 반대면 판을 따로 붙인다(예: 5F VIP LOUNGE)
  const panelBack = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  panelBack.position.set(x, y, z - 0.012); panelBack.rotation.y = Math.PI;
  panelBack.userData.sign = panel.userData.sign;
  g.add(panelBack);
  addBox(g, w + 0.06, 0.05, 0.05, M.brassDim, x, y + h / 2 + 0.03, z, { receive: false });
  addBox(g, w + 0.06, 0.05, 0.05, M.brassDim, x, y - h / 2 - 0.03, z, { receive: false });
  for (const s of [-1, 1]) addBox(g, 0.035, Math.max(0.15, ceilY - y - h / 2), 0.035, M.brassDim, x + s * (w / 2 - 0.18), (ceilY + y + h / 2) / 2, z, { receive: false });
}

function plainColor(hex, M) {
  return new THREE.MeshStandardMaterial({ color: new THREE.Color(hex), roughness: 0.82, metalness: 0.02 });
}

/* ================= 5F 영화관 · VIP ================= */
function buildCinema(scene, W, def, g, M, T) {
  // 이 홀은 빌드 후 spreadGroup(×1.35)으로 펼쳐지므로, 벽 좌표도 설계 좌표로 나눠 써야 한다
  //   (예전엔 최종 좌표를 그대로 넣어 스콘스·벽워시가 외벽 밖 허공에 떠 있었다 — 제보 11)
  const X1 = (L.floor.x1 + 0.46) / EXP, X2 = (L.floor.x2 - 0.46) / EXP;
  // 카펫 러너(로비 카펫) — d33: 5F 바닥 아트리움 개구부(z -11.88~-2.70 · x -5.67~3.78)를 덮지 않게
  //   남쪽 로비 쪽으로 물린다. 예전엔 이 러너가 보이드 위를 그대로 가로질러, 아래층(3F·4F)에서 올려다보면
  //   젖은 빨강 판 같은 "큰 검은 판"으로 아트리움을 가로막았다.
  const runner = plane(5.2, 12, new THREE.MeshStandardMaterial({ map: TEX.carpetTex(), color: 0x5e2a32, roughness: 0.95 }), { rx: -Math.PI / 2 });
  runner.position.set(-1.0, 0.03, 4.6); g.add(runner);
  const lobbyRug = plane(7.0, 4.0, new THREE.MeshStandardMaterial({ color: 0x6a5850, roughness: 0.98 }), { rx: -Math.PI / 2 });
  lobbyRug.position.set(0.6, 0.028, 1.0); g.add(lobbyRug);
  // 벽 사콘
  const sconce = new THREE.MeshStandardMaterial({ color: 0xffe0b0, emissive: 0xffb060, emissiveIntensity: 1.6, roughness: 0.4 });
  for (const z of [-9.0, -5.0, -1.0, 3.0, 10.5, 13.0]) {
    for (const x of [X1 + 0.06, X2 - 0.06]) addBox(g, 0.1, 0.5, 0.14, sconce, x, 2.15, z, { cast: false, receive: false });
  }
  /* ── 매표소 — 카운터를 뒤쪽 벽(z 8.3)으로 물려 앞 로비·대기 동선을 넓힌다 */
  const TKZ = 8.3;
  addBox(g, 3.2, 1.1, 0.8, M.walnut, -9.6, 0.55, TKZ);
  addBox(g, 3.3, 0.08, 0.9, M.brass, -9.6, 1.12, TKZ, { receive: false });
  addBox(g, 3.0, 0.9, 0.08, M.glass, -9.6, 1.92, TKZ + 0.46, { receive: false });
  W.addCollider(-11.3, -7.9, TKZ - 0.5, TKZ + 0.5, { floor: def.code, tag: 'counters' });
  for (const s of [-1, 1]) {
    const mx = -9.6 + s * 0.42;
    addBox(g, 0.1, 0.3, 0.28, M.darkMetal, mx, 1.27, TKZ - 0.08, { receive: false });
    const scr = plane(0.42, 0.26, new THREE.MeshStandardMaterial({ color: 0x16202c, emissive: 0x2a6a9a, emissiveIntensity: 0.55, roughness: 0.3 }), { receive: false });
    scr.position.set(mx, 1.5, TKZ - 0.12); scr.rotation.x = -0.22; g.add(scr);
  }
  addBox(g, 0.24, 0.12, 0.18, M.charcoal, -8.6, 1.2, TKZ - 0.12, { receive: false });   // 카드단말기
  addBox(g, 0.34, 0.34, 0.4, M.steel, -10.55, 1.3, TKZ - 0.1, { receive: false });      // 발권기
  const slot = plane(0.26, 0.03, new THREE.MeshBasicMaterial({ color: 0xffe0a0 }), { receive: false });
  slot.position.set(-10.55, 1.44, TKZ + 0.11); g.add(slot);
  // 상영 시간표 — 카운터 왼쪽 구석의 작고 단정한 데스크 스탠드(밝은 아이보리/골드 글씨, 어두운 판).
  //   예전엔 1.9×0.9m 검은 판이 카운터 정면과 TICKET BOX 간판을 가렸다.
  const schedTex = TEX.signTexAspect('NOW SHOWING', 'SCREEN 1  10:30 · 13:10 · 16:40 · 19:50\nSCREEN 2  11:20 · 14:00 · 17:30 · 20:40', 0.86 / 0.42, { tone: 'light', plate: true, px: 1024, glow: 0.75 });
  const schedMat = new THREE.MeshStandardMaterial({ map: schedTex, emissive: 0xffffff, emissiveMap: schedTex, emissiveIntensity: 0.55, roughness: 0.6 });
  const sched = plane(0.86, 0.42, schedMat, { receive: false });
  sched.position.set(-10.86, 1.42, TKZ - 0.2); sched.rotation.y = Math.PI; g.add(sched);
  const schedBack = plane(0.86, 0.42, schedMat, { receive: false });
  schedBack.position.set(-10.86, 1.42, TKZ - 0.176); schedBack.rotation.y = 0; g.add(schedBack);
  addBox(g, 0.9, 0.03, 0.09, M.walnut, -10.86, 1.19, TKZ - 0.19, { receive: false });
  for (const sx of [-0.36, 0.36]) addBox(g, 0.03, 0.2, 0.03, M.brassDim, -10.86 + sx, 1.3, TKZ - 0.19, { receive: false });
  // TICKET 간판 — 카운터 페시아 앞으로 0.07m 띄워 z-fighting 없이
  addBox(g, 3.3, 0.6, 0.14, M.charcoal, -9.6, 2.58, TKZ - 0.34, { receive: false });
  const tsign = signPlane(3.0, 0.46, 'TICKET BOX', 'BOX OFFICE · SHOWTIMES', { tone: 'light', plate: true, glow: 0.85 });
  tsign.position.set(-9.6, 2.58, TKZ - 0.42); tsign.rotation.y = Math.PI; g.add(tsign);          // 손님 정면(북쪽 · 엘리베이터 쪽 · 판 앞면 7.89m 밖)
  const tsignB = signPlane(3.0, 0.46, 'TICKET BOX', 'BOX OFFICE · SHOWTIMES', { tone: 'light', plate: true, glow: 0.85 });
  tsignB.position.set(-9.6, 2.58, TKZ - 0.26); g.add(tsignB);                                    // 반대쪽(남쪽 로비)에서도 읽히게

  /* ── 팝콘 · 스낵 바 — 매표소와 나란히 뒤로 물린다 */
  const PCZ = 8.5;
  addBox(g, 3.0, 1.05, 1.4, M.charcoal, -5.4, 0.52, PCZ);
  addBox(g, 3.1, 0.08, 1.5, M.brass, -5.4, 1.08, PCZ, { receive: false });
  W.addCollider(-6.9, -3.9, PCZ - 0.75, PCZ + 0.75, { floor: def.code, tag: 'counters' });
  // 🍿 팝콘 컵 — 빨간/흰 세로 줄무늬 + POPCORN 라벨 캔버스 텍스처(이전엔 포스터 텍스처가 감겨 있었음)
  const popCupMat = new THREE.MeshStandardMaterial({ map: TEX.popcornCupTex(), roughness: 0.72 });
  const popRimMat = new THREE.MeshStandardMaterial({ color: 0xf4efe2, roughness: 0.6 });
  const kernMats = [0xf7e7b4, 0xfdf3d0, 0xf0d48a, 0xfff8e6].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.92 }));
  const popcornHeap = (px, py, pz, spread, seed = 1) => {
    // 크고 작은 아이보리/버터색 알갱이 12~15개를 봉긋하게 수북이
    for (let k = 0; k < 14; k++) {
      const a = k * 2.399 + seed, rr = spread * Math.sqrt((k + 0.5) / 14);
      const r = 0.036 + ((k * 7 + seed) % 4) * 0.008;
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), kernMats[(k + seed) % kernMats.length]);
      m.position.set(px + Math.cos(a) * rr, py + 0.02 + ((k * 5) % 4) * 0.016 + (3 - rr / Math.max(0.01, spread)) * 0.004, pz + Math.sin(a) * rr);
      m.scale.y = 0.86; m.castShadow = false; g.add(m);
    }
  };
  for (let i = 0; i < 3; i++) {
    const bx = -6.3 + i * 0.9;
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.125, 0.34, 20), popCupMat);
    cup.position.set(bx, 1.27, PCZ - 0.1); g.add(cup);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.012, 6, 20), popRimMat);
    rim.rotation.x = Math.PI / 2; rim.position.set(bx, 1.44, PCZ - 0.1); g.add(rim);
    popcornHeap(bx, 1.44, PCZ - 0.1, 0.15, i + 1);
  }
  // 유리 팝콘 머신 (뒤쪽) — 안을 버터색 팝콘 알갱이 더미로 채운다(하얀 구 소품 제거)
  addBox(g, 1.5, 0.5, 0.6, M.steel, -5.4, 1.32, PCZ + 0.35, { receive: false });
  const glassBox = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.5, 0.5), new THREE.MeshPhysicalMaterial({ color: 0xd8e6ea, roughness: 0.08, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false }));
  glassBox.position.set(-5.4, 1.84, PCZ + 0.35); g.add(glassBox);
  for (let k = 0; k < 24; k++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.048 + (k % 3) * 0.008, 7, 5), kernMats[k % kernMats.length]);
    m.position.set(-6.04 + (k % 8) * 0.18, 1.62 + (k % 2 ? 0.05 : 0), PCZ + 0.24 + Math.floor(k / 8) * 0.16); m.scale.y = 0.85; g.add(m);
  }
  addBox(g, 1.6, 0.06, 0.6, M.brass, -5.4, 2.12, PCZ + 0.35, { receive: false });
  // 음료 컵 3개(빨대)
  for (let i = 0; i < 3; i++) {
    const cup2 = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.06, 0.22, 12), new THREE.MeshStandardMaterial({ color: ['#c83a3a', '#2a5a8a', '#e8dfcc'][i], roughness: 0.5 }));
    cup2.position.set(-4.35, 1.22, PCZ - 0.25 + i * 0.22); g.add(cup2);
    addBox(g, 0.012, 0.22, 0.012, M.ivory, -4.35, 1.4, PCZ - 0.25 + i * 0.22, { receive: false });
  }
  addBox(g, 3.1, 0.6, 0.14, M.charcoal, -5.4, 2.58, PCZ - 0.42, { receive: false });
  const psign = signPlane(2.8, 0.46, 'SNACK BAR', 'POPCORN · DRINKS', { tone: 'light', plate: true, glow: 0.85 });
  psign.position.set(-5.4, 2.58, PCZ - 0.50); psign.rotation.y = Math.PI; g.add(psign);          // 손님 정면(북쪽 · 판 앞면 8.01m 밖)
  const psignB = signPlane(2.8, 0.46, 'SNACK BAR', 'POPCORN · DRINKS', { tone: 'light', plate: true, glow: 0.85 });
  psignB.position.set(-5.4, 2.58, PCZ - 0.34); g.add(psignB);                                    // 남쪽 로비에서도 보이게
  // 매점 메뉴 보드 — 손님(북쪽)을 향해 회전
  const menuB = signPlane(1.5, 0.5, 'MENU', 'POPCORN 5,000 · COLA 3,000\nCOMBO 8,000', { tone: 'light', plate: true, glow: 0.7 });   // 투명 판 위 흰 글씨 → 어두운 불투명 판+골드 테두리로 가독성 확보
  menuB.position.set(-4.15, 1.85, PCZ - 0.78); menuB.rotation.y = Math.PI; g.add(menuB);
  // 카운터 앞 대기선 (황동 바닥 인레이)
  for (const z of [TKZ + 1.1, PCZ + 1.1]) {
    const line = plane(6.2, 0.05, new THREE.MeshStandardMaterial({ color: 0xc9a45c, roughness: 0.4, metalness: 0.5 }), { rx: -Math.PI / 2, receive: false });
    line.position.set(-7.5, 0.035, z); g.add(line);
  }
  /* ── VIP 대기줄 스탠션 — 바닥에 파묻히던 로프를 기둥 높이(1.0m)에 맞춘다 */
  const VIPZ = 4.4;
  const postXs = [-8.4, -4.0];
  for (const px of postXs) {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.22, 0.06, 16), M.brassDim);
    base.position.set(px, 0.03, VIPZ); g.add(base);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 1.0, 10), M.brass);
    pole.position.set(px, 0.53, VIPZ); g.add(pole);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), M.brass);
    top.position.set(px, 1.06, VIPZ); g.add(top);
    W.addCollider(px - 0.2, px + 0.2, VIPZ - 0.2, VIPZ + 0.2, { floor: def.code, tag: 'stanchion' });
  }
  // 로프 — 기둥 꼭대기(1.06m)에 걸고 아래로 U자 처짐. Torus 반원은 기본이 위로 볼록이라
  //   rotation.z = π 로 뒤집지 않으면 로프가 기둥 위 허공으로 솟는 아치가 된다(5F VIP 라운지 제보).
  const span = Math.abs(postXs[1] - postXs[0]);
  const rope = new THREE.Mesh(new THREE.TorusGeometry(span / 2, 0.028, 6, 28, Math.PI), M.cloth);
  rope.position.set((postXs[0] + postXs[1]) / 2, 1.06, VIPZ);
  rope.rotation.z = Math.PI;                     // 반원을 아래로 뒤집어 매다는 방향으로
  rope.scale.set(1, 0.2, 1);                     // 처짐 깊이 = 반지름 × 0.2 (약 0.44m)
  g.add(rope);

  /* ── SCREEN 1·2관 입구 — 원목 프레임 + 어두운 유리 양문 + 손잡이 + 상단 사인 + 스콘스 */
  const doorZ = -10.5;   // 확장 배율(1.35) 적용 후 -14.2 — 상영관 입구
  const doorGlass = new THREE.MeshStandardMaterial({ color: 0x1a2430, roughness: 0.12, metalness: 0.35, transparent: true, opacity: 0.86, emissive: 0x0a1a2a, emissiveIntensity: 0.25 });
  for (const [i, sx] of [[0, -6.0], [1, 1.2]]) {
    // 벽 패널(원목) + 포털 프레임
    addBox(g, 3.6, 3.0, 0.16, M.walnut, sx, 1.5, doorZ + 0.1, { receive: false });
    addBox(g, 3.7, 0.1, 0.24, M.brassDim, sx, 2.52, doorZ + 0.16, { receive: false });
    for (const s of [-1, 1]) addBox(g, 0.12, 2.5, 0.24, M.brassDim, sx + s * 1.72, 1.25, doorZ + 0.16, { receive: false });
    // 양문 (어두운 유리 + 황동 테두리 + 손잡이)
    for (const s of [-1, 1]) {
      const dx = sx + s * 0.53;
      const leaf = plane(1.0, 2.1, doorGlass, { receive: false });
      leaf.position.set(dx, 1.05, doorZ + 0.21); g.add(leaf);
      addBox(g, 1.06, 0.06, 0.07, M.brassDim, dx, 2.1, doorZ + 0.21, { receive: false });
      addBox(g, 1.06, 0.06, 0.07, M.brassDim, dx, 0.03, doorZ + 0.21, { receive: false });
      addBox(g, 0.06, 2.1, 0.07, M.brassDim, dx + s * 0.53, 1.05, doorZ + 0.21, { receive: false });
      addBox(g, 0.03, 0.72, 0.05, M.brass, dx - s * 0.12, 1.05, doorZ + 0.26, { receive: false });
      // 유리 안쪽 상영관 번호
      const tag = signPlane(0.42, 0.2, `${i + 1}`, null, { tone: 'light', glow: 0.4, serif: false, px: 256 });
      tag.position.set(dx, 1.62, doorZ + 0.22); g.add(tag);
    }
    // 상단 사인 — 헤더 패널보다 앞으로 0.08m 띄워 잘리지 않게
    addBox(g, 3.6, 0.78, 0.16, M.charcoal, sx, 2.86, doorZ + 0.12, { receive: false });
    addBox(g, 3.7, 0.05, 0.2, M.brassDim, sx, 3.26, doorZ + 0.12, { receive: false });
    const num = signPlane(2.9, 0.5, `SCREEN ${i + 1}`, `AUDI ${i + 1} · 30 SEATS`, { tone: 'light', glow: 0.6 });
    num.position.set(sx, 2.86, doorZ + 0.205); g.add(num);
    // 상영 중 표시등 + 양옆 스콘스
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshStandardMaterial({ color: 0xff5040, emissive: 0xff3020, emissiveIntensity: 1.2, roughness: 0.4 }));
    lamp.position.set(sx + 1.52, 3.02, doorZ + 0.22); g.add(lamp);
    for (const s of [-1, 1]) addBox(g, 0.1, 0.46, 0.12, sconce, sx + s * 2.02, 2.05, doorZ + 0.18, { cast: false, receive: false });
    // 문 양옆 벽만 막고 가운데(문)는 통행 가능 — 상영관에 실제로 들어갈 수 있게
    W.addCollider(sx - 1.8, sx - 0.95, doorZ - 0.1, doorZ + 0.28, { floor: def.code, tag: 'wall' });
    W.addCollider(sx + 0.95, sx + 1.8, doorZ - 0.1, doorZ + 0.28, { floor: def.code, tag: 'wall' });
  }
  // ── 북벽(상영관 앞벽) — 예전엔 문 패널만 있고 벽이 없어, 포스터가 허공에 떠 있었다(제보 11)
  //    홀 폭 전체에 벽을 세우고 상영관 문 자리만 뚫는다. 포스터는 이 벽면에 밀착시킨다.
  //    벽은 문 패널( doorZ+0.1 ) 뒤·상영관 앞벽( doorZ ) 앞에 끼워 넣어 z-fighting 을 피한다.
  const wallH = 3.2;
  const doorGap = 1.46;      // 문 개구부 반폭(설계 좌표)
  const doorCx = [-6.0, 1.2];
  const WALLZ = doorZ - 0.25;
  const wallSpans = [];
  {
    let left = X1 + 0.05;
    for (const dx of doorCx) {
      wallSpans.push([left, dx - doorGap]);
      left = dx + doorGap;
    }
    wallSpans.push([left, X2 - 0.05]);
  }
  for (const [a, b] of wallSpans) {
    if (b - a < 0.05) continue;
    addBox(g, b - a, wallH, 0.2, M.wallWarm, (a + b) / 2, wallH / 2, WALLZ, { receive: true });
    // 상단 몰딩
    addBox(g, b - a, 0.06, 0.26, M.brassDim, (a + b) / 2, wallH - 0.03, WALLZ, { receive: false });
    // 하단 걸레받이
    addBox(g, b - a, 0.12, 0.24, M.walnut, (a + b) / 2, 0.06, WALLZ, { receive: false });
  }
  // ── 북벽 영화 포스터 액자 (문과 겹치지 않는 자리에 벽면 밀착 — 허공에 뜨지 않게)
  const posterX = [-11.4, -9.4, -3.0, 3.4, 5.6, 7.6, 9.4];
  posterX.forEach((px, i) => {
    addBox(g, 1.05, 1.55, 0.06, M.gold, px, 1.95, WALLZ + 0.14, { receive: false });
    const p = plane(0.92, 1.42, new THREE.MeshStandardMaterial({ map: TEX.moviePosterTex(i), roughness: 0.85 }), { receive: false });
    p.position.set(px, 1.95, WALLZ + 0.18); g.add(p);
  });
  /* ── 로비 라운지 (중앙) — 소파 + 테이블 */
  for (const [x, z, ry] of [[-1.4, 2.2, Math.PI], [2.6, 2.2, Math.PI], [0.6, -0.8, 0]]) {
    const c = new THREE.Group(); c.position.set(x, 0, z); c.rotation.y = ry; g.add(c);
    addBox(c, 1.3, 0.4, 0.8, M.cloth, 0, 0.28, 0);
    addBox(c, 1.3, 0.55, 0.18, M.cloth, 0, 0.58, -0.31);
    for (const s of [-1, 1]) addBox(c, 0.2, 0.52, 0.8, M.cloth, s * 0.54, 0.48, 0);   // 팔걸이를 몸통 안쪽으로 물림
    W.addCollider(x - 0.7, x + 0.7, z - 0.45, z + 0.45, { floor: def.code, tag: 'sofa' });
  }
  addBox(g, 1.2, 0.07, 0.7, M.marbleDark, 0.6, 0.42, 0.7);
  for (const [dx, dz] of [[-0.50, -0.26], [0.50, -0.26], [-0.50, 0.26], [0.50, 0.26]]) addBox(g, 0.06, 0.36, 0.06, M.brass, 0.6 + dx, 0.18, 0.7 + dz, { receive: false });
  for (const dz of [-0.26, 0.26]) addBox(g, 1.04, 0.05, 0.05, M.brassDim, 0.6, 0.36, 0.7 + dz, { receive: false });
  W.addCollider(0.0, 1.2, 0.3, 1.1, { floor: def.code, tag: 'table' });
  /* ── VIP 라운지 */
  const rug = plane(6.4, 4.0, new THREE.MeshStandardMaterial({ color: 0x2e3a34, roughness: 0.98 }), { rx: -Math.PI / 2 });
  rug.position.set(-6.2, 0.04, 0.2); g.add(rug);
  for (const [x, z, ry] of [[-8.2, -0.6, 0], [-4.2, -0.6, 0], [-6.2, 1.4, Math.PI]]) {
    const c = new THREE.Group(); c.position.set(x, 0, z); c.rotation.y = ry; g.add(c);
    addBox(c, 1.3, 0.42, 0.8, M.cloth, 0, 0.3, 0);
    addBox(c, 1.3, 0.55, 0.18, M.cloth, 0, 0.6, -0.31);
    for (const s of [-1, 1]) addBox(c, 0.2, 0.52, 0.8, M.cloth, s * 0.54, 0.5, 0);
    W.addCollider(x - 0.7, x + 0.7, z - 0.45, z + 0.45, { floor: def.code, tag: 'sofa' });
  }
  addBox(g, 1.2, 0.06, 0.7, M.marbleDark, -6.2, 0.42, 0.2);
  for (const [dx, dz] of [[-0.50, -0.26], [0.50, -0.26], [-0.50, 0.26], [0.50, 0.26]]) addBox(g, 0.06, 0.36, 0.06, M.brass, -6.2 + dx, 0.18, 0.2 + dz, { receive: false });
  for (const dz of [-0.26, 0.26]) addBox(g, 1.04, 0.05, 0.05, M.brassDim, -6.2, 0.36, 0.2 + dz, { receive: false });
  // VIP 사인 — 천장에서 매단다
  hallSign(g, M, 'VIP LOUNGE', '5F · INVITATION ONLY', -6.2, 2.9, 3.55);
  // ── 상영관 2관 — 좌석 60석(관당 30석, 인스턴싱)
  buildAuditoriums((W.floorGroups && W.floorGroups[def.id]) || scene, W, M);
  void T;
}

/* ================= B2 지하 주차장 ================= */
// d35: 지윤 님 "주차장 넓게해줘" · 램프 입구 앞 기둥 막힘 · 차로 간격 좁음.
//   외곽: x -17.15~17.15, z -35.25~33.65 (약 34m × 69m) — 위층 건물보다 지하로 길게 넓힌다.
//   차칸 줄: 차길이 5.0m(앞쪽 2.5m), 차로는 모두 7m 이상 확보. 램프 출입문(z 6.40~9.10) 정면
//   z 4.25~11.25 는 통째로 빈 진입 차로로 두어 차가 들어와 바로 주차할 수 있게 한다.
//   기둥은 차로가 아닌 줄과 줄이 등지는 선(맞닿은 차칸 뒤쪽)과 차선 경계 위에만 둔다.
const B2_ROWS = [
  [-32.25, 1], [-20.25, -1], [-15.25, 1], [-3.25, -1], [1.75, 1],   // 북쪽 블록
  [13.75, -1], [18.75, 1], [30.75, -1],                                 // 남쪽 블록 (사이 z 4.25~11.25 = 진입 차로)
];
const B2_BAY_XS = Array.from({ length: 10 }, (_, i) => -13.5 + i * 3.0);  // -13.5 … 13.5 (폭 3.0m)
const B2_PILLAR_Z = [-17.75, -0.75, 16.25];                               // 줄과 줄이 맞닥뜨리는 선
const B2_PILLAR_X = [-15, -9, -3, 3, 9, 15];                              // 차칸 경계선 위
const H_PILLAR = 3.55;                                                    // B2 층고(천장까지)

function buildGarage(scene, W, def, g, M, T) {
  const bays = [];
  for (const [z0, dir] of B2_ROWS) {
    for (const x of B2_BAY_XS) bays.push({ x, z: z0, dir });
  }
  // 주차선 · 휠 스토퍼
  for (const b of bays) {
    const front = b.z + (b.dir > 0 ? 2.5 : -2.5);
    addBox(g, 2.7, 0.012, 0.1, M.ivory, b.x, 0.02, front, { receive: false, cast: false });
    addBox(g, 0.1, 0.012, 5.0, M.ivory, b.x - 1.4, 0.02, b.z, { receive: false, cast: false });
    addBox(g, 0.1, 0.012, 5.0, M.ivory, b.x + 1.4, 0.02, b.z, { receive: false, cast: false });
    addBox(g, 1.3, 0.09, 0.22, M.steel, b.x, 0.05, b.z + (b.dir > 0 ? 2.2 : -2.2), { receive: false, cast: false });
  }
  // 기둥 — 차로 밖(맞닿은 차칸 뒤쪽 경계)에만 배치. 램프 입구 앞 진입 차로(z 4.25~11.25) 안에는 기둥이 없다.
  const pillars = [];
  for (const z of B2_PILLAR_Z) for (const x of B2_PILLAR_X) pillars.push([x, z]);
  const colSigns = [];
  let lab = 0;
  for (const [x, z] of pillars) {
    addBox(g, 0.72, H_PILLAR, 0.72, new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.9 }), x, H_PILLAR / 2, z);
    addBox(g, 0.85, 0.18, 0.85, T.accent, x, 0.1, z, { receive: false });
    // 천장까지 닿는 머리띠
    addBox(g, 0.86, 0.14, 0.86, T.accent, x, 3.55 - 0.07, z, { receive: false, cast: false });
    W.addCollider(x - 0.4, x + 0.4, z - 0.4, z + 0.4, { floor: def.code, tag: 'pillar' });
    colSigns.push([x, z, String.fromCharCode(65 + (lab % 3)) + (Math.floor(lab / 3) + 1)]);
    lab++;
  }
  // 주차된 차량 — 줄마다 고르게(진입 차로·기둥 자리는 피한다)
  const colors = [0x2c3a4a, 0x8a2a2a, 0xe8e8e4, 0x3a3a40, 0x5a6a7a, 0xc9b18c, 0x3c4a58];
  const carIdx = [1, 6, 9, 14, 18, 21, 26, 30, 36, 41, 47, 52, 58, 61, 66, 72, 77, 79];
  for (let i = 0; i < carIdx.length; i++) {
    const b = bays[carIdx[i]];
    if (!b) continue;
    const car = new THREE.Group(); car.position.set(b.x, 0, b.z); g.add(car);
    addBox(car, 1.7, 0.62, 3.9, new THREE.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.35, metalness: 0.4 }), 0, 0.62, 0);
    addBox(car, 1.55, 0.5, 2.0, new THREE.MeshStandardMaterial({ color: 0x1a2028, roughness: 0.15, metalness: 0.3 }), 0, 1.14, -0.2, { receive: false });
    for (const [wx, wz] of [[-0.85, 1.3], [0.85, 1.3], [-0.85, -1.3], [0.85, -1.3]]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.18, 14), M.black);
      wheel.rotation.z = Math.PI / 2; wheel.position.set(wx, 0.3, wz); car.add(wheel);
    }
    if (b.dir < 0) car.rotation.y = Math.PI;
    W.addCollider(b.x - 0.9, b.x + 0.9, b.z - 2.0, b.z + 2.0, { floor: def.code, tag: 'parked-car', active: true });
  }
  // 기둥 번호 표지
  for (const [x, z, name] of colSigns) {
    const tg = signPlane(0.5, 0.22, `B2-${name}`, null, { tone: 'light', plate: true, glow: 0.4, serif: false, px: 256 });
    tg.position.set(x, 2.3, z + 0.38); g.add(tg);
    const tg2 = signPlane(0.5, 0.22, `B2-${name}`, null, { tone: 'light', plate: true, glow: 0.4, serif: false, px: 256 });
    tg2.position.set(x + 0.38, 2.3, z); tg2.rotation.y = Math.PI / 2; g.add(tg2);
  }
  // 진입로 화살표 · 사인 — 램프에서 들어와 바로 서쪽으로 빠지는 진입 차로(z 7.75)에 그린다
  for (let i = 0; i < 9; i++) {
    addBox(g, 1.6, 0.012, 0.28, T.accent, 10 - i * 3, 0.03, 7.75, { receive: false, cast: false });
  }
  const ps = signPlane(5.2, 0.9, 'P B2', 'UNDERGROUND PARKING · 80 BAYS', { tone: 'dark', glow: 0.3 });
  ps.position.set(0, 2.7, -34.4);
  g.add(ps);
  const ps2 = signPlane(4.2, 0.7, 'P B2', 'EXIT → RAMP', { tone: 'dark', glow: 0.3 });
  ps2.position.set(0, 2.7, 32.9); ps2.rotation.y = Math.PI;
  g.add(ps2);
  // 확장 구역 보광 — W.floorLights['B2']에 넣어 층 전환·밤 보정이 함께 동작
  const lights = W.floorLights[def.id] || (W.floorLights[def.id] = []);
  for (const [x, z] of [[-8, -27], [8, -27], [-8, -15], [8, -15], [-8, -4], [8, 0], [-8, 10], [8, 10], [-8, 22], [8, 22], [8, 30], [-8, 30]]) {
    const l = new THREE.PointLight(0xffeed6, 46, 34, 2);
    l.position.set(x, 3.0, z);
    g.add(l); lights.push(l);
    l.userData.baseI = l.intensity;
  }
  void M;
}

/* ================= 5F 상영관 (관당 30석) ================= */
function buildAuditoriums(host, W, M) {
  const rooms = [
    { cx: -8.1, w: 5.8, label: 'AUDI 1' },
    { cx: 1.7, w: 5.8, label: 'AUDI 2' },
  ];
  const zFront = -14.15, zBack = -19.75;
  const seatGeo = new THREE.BoxGeometry(0.52, 0.12, 0.5);
  const backGeo = new THREE.BoxGeometry(0.52, 0.62, 0.12);
  const legGeo = new THREE.BoxGeometry(0.09, 0.36, 0.09);
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x7a2230, roughness: 0.85 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.55, metalness: 0.5 });
  const screenMat = new THREE.MeshStandardMaterial({ color: 0xe8ecf2, roughness: 0.9, emissive: 0x59606c, emissiveIntensity: 0.35 });
  for (const rm of rooms) {
    const x1 = rm.cx - rm.w / 2, x2 = rm.cx + rm.w / 2;
    // 상영관 벽 — 입구 쪽만 열어 두고 나머지는 막는다
    addBox(host, rm.w, 3.2, 0.18, M.wallWarm, rm.cx, 1.6, zBack - 0.09, { receive: true });
    for (const [wx, side] of [[x1, -1], [x2, 1]]) {
      addBox(host, 0.18, 3.2, zFront - zBack, M.wallWarm, wx, 1.6, (zFront + zBack) / 2, { receive: true });
      W.addCollider(wx - 0.12, wx + 0.12, zBack, zFront, { floor: 5, tag: 'auditorium-wall' });
    }
    // 앞벽 — 문 양옆만 (문은 열어 둔다)
    addBox(host, 1.1, 3.2, 0.16, M.wallWarm, x1 + 0.55, 1.6, zFront, { receive: true });
    addBox(host, 1.1, 3.2, 0.16, M.wallWarm, x2 - 0.55, 1.6, zFront, { receive: true });
    addBox(host, rm.w, 0.6, 0.16, M.wallWarm, rm.cx, 2.9, zFront, { receive: true });
    // 천장 — 어두운 상영관 톤
    const ac = plane(rm.w, zFront - zBack, new THREE.MeshStandardMaterial({ color: 0x241f22, roughness: 0.95 }), { rx: Math.PI / 2, receive: false });
    ac.position.set(rm.cx, 3.15, (zFront + zBack) / 2);
    host.add(ac);
    // 스크린
    const scr = plane(rm.w - 0.9, 2.05, screenMat, { receive: false });
    scr.position.set(rm.cx, 1.9, zBack + 0.02);
    host.add(scr);
    addBox(host, rm.w - 0.7, 0.16, 0.16, M.charcoal, rm.cx, 0.88, zBack + 0.06, { receive: false });
    // 경사 바닥 — 뒤로 갈수록 올라간다
    const rake = plane(rm.w, zFront - zBack, new THREE.MeshStandardMaterial({ color: 0x3a3034, roughness: 0.95 }), { rx: -Math.PI / 2 + 0.06 });
    rake.position.set(rm.cx, 0.28, (zFront + zBack) / 2);
    host.add(rake);
    // 좌석 30석 — 5열 × 6석 (InstancedMesh 3개로 draw call 억제)
    const rows = 5, cols = 6;
    const seatCount = rows * cols;
    const seats = new THREE.InstancedMesh(seatGeo, seatMat, seatCount);
    const backs = new THREE.InstancedMesh(backGeo, seatMat, seatCount);
    const legs = new THREE.InstancedMesh(legGeo, frameMat, seatCount * 2);
    seats.castShadow = backs.castShadow = false;
    seats.receiveShadow = backs.receiveShadow = false;
    const mtx = new THREE.Matrix4();
    let li = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const k = r * cols + c;
        const sx = rm.cx - (rm.w - 1.5) / 2 + (c * (rm.w - 1.5)) / (cols - 1);
        const sz = zFront - 0.9 - r * 0.86;
        const sy = 0.34 + r * 0.075;
        mtx.makeTranslation(sx, sy, sz);
        seats.setMatrixAt(k, mtx);
        mtx.makeTranslation(sx, sy + 0.3, sz - 0.22);
        backs.setMatrixAt(k, mtx);
        for (const dx of [-0.2, 0.2]) {
          mtx.makeTranslation(sx + dx, sy - 0.24, sz);
          legs.setMatrixAt(li++, mtx);
        }
      }
    }
    seats.instanceMatrix.needsUpdate = true;
    backs.instanceMatrix.needsUpdate = true;
    legs.instanceMatrix.needsUpdate = true;
    host.add(seats, backs, legs);
    // 좌석 콜라이더 — 무대 쪽 통로만 남긴다
    W.addCollider(x1 + 0.4, x2 - 0.4, zBack + 0.4, zFront - 0.7, { floor: 5, tag: 'auditorium-seats' });
    // 입구 안내
    const sgn = signPlane(2.2, 0.36, rm.label, '30 SEATS · SCREEN', { tone: 'light', glow: 0.5 });
    sgn.position.set(rm.cx, 3.34, zBack + 0.12);
    host.add(sgn);
  }
}

/* ================= 화장실 · 수유실 · 미화실 ================= */
export function buildRestroomUnit(scene, W, opts) {
  const { floor, x1, x2, z1, z2, id, label } = opts;
  const embedded = !!opts.embedded;                    // d38: 동쪽 외벽 밖으로 파고든 매립형
  const wallX = opts.wallX !== undefined ? opts.wallX : x2 - 0.05;   // 외벽 안쪽 면(매립형)
  const y = floorY(floor);
  const g = new THREE.Group();
  g.name = 'restroom-' + id;
  // 층 그룹에 넣어 층 전환 시 함께 꺼진다
  const floorId = (Object.keys(FLOOR_BY_ID).find((k) => FLOOR_BY_ID[k].code === floor)) || '1F';
  const host = (W.floorGroups && W.floorGroups[floorId]) ? W.floorGroups[floorId] : scene;
  host.add(g);
  // 2F는 1F/2F 월드에서 층그룹 Y가 0이라, 유닛을 월드 층고만큼 올린다
  g.position.y = y - (host.position.y || 0);
  // 탑뷰에서 천장·지붕이 방을 가리지 않게 W.floorCeils 에 등록해 둔다(탑뷰에서는 숨김)
  const ceilHost = (W.floorCeils && W.floorCeils[floorId]) ? W.floorCeils[floorId] : [];
  const hideTop = (m) => { ceilHost.push(m); if (W.floorCeils && W.floorCeils[floorId] && ceilHost !== W.floorCeils[floorId]) W.floorCeils[floorId].push(m); return m; };

  const M = W.M;
  const w = x2 - x1, d = z2 - z1;
  const zm = z1 + d * 0.5;
  const tile = new THREE.MeshStandardMaterial({ color: 0xd2d8da, roughness: 0.42, metalness: 0.04 });
  const tileDark = new THREE.MeshStandardMaterial({ color: 0x9aa1a3, roughness: 0.6, emissive: 0x24282a, emissiveIntensity: 0.6 });
  const stone = M.facadeStone || M.wall;
  // 문틀 앞면(prefix) — 매립형은 x1(외벽에서 0.35m 앞), 홀 안에 따로 짓는 추가 화장실은 x1-0.06
  const prefix = embedded ? x1 : x1 - 0.06;
  const frontBack = embedded ? wallX + 0.04 : x1 + 0.06;   // 문틀 뒤 끝(외벽 안쪽에 꽉 물린다)
  const frontThick = frontBack - prefix;
  const frontMid = (prefix + frontBack) / 2;
  // 부속(수유실+미화실) 띠 — 본체 남쪽 z2+0.08 ~ z2+1.78
  const annexZ1 = z2 + 0.08, annexZ2 = z2 + 0.08 + REST_ANNEX_D;
  const DOOR = 0.55;       // 문 개구부 반폭(1.10m)

  // ── 바닥 타일 (본체 + 부속 띠)
  const fl = plane(w, d, tile, { rx: -Math.PI / 2 });
  fl.position.set((x1 + x2) / 2, 0.022, (z1 + z2) / 2);
  g.add(fl);
  const flA = plane(w, annexZ2 - annexZ1, tile, { rx: -Math.PI / 2 });
  flA.position.set((x1 + x2) / 2, 0.022, (annexZ1 + annexZ2) / 2);
  g.add(flA);

  // ── 서쪽 정면(문틀·간판 벽) — 남/여 문 자리만 뚫고 석재로 두껍게(외벽에서 0.35m 돌출 + 벽 두께만큼 안으로)
  const doorZm = zm - Math.min(1.05, d * 0.22);
  const doorZw = zm + Math.min(1.05, d * 0.22);
  const facadeSeg = (za, zb) => { if (zb - za > 0.04) addBox(g, frontThick, 2.95, zb - za, stone, frontMid, 1.475, (za + zb) / 2); };
  facadeSeg(z1, doorZm - DOOR);
  facadeSeg(doorZm + DOOR, doorZw - DOOR);
  facadeSeg(doorZw + DOOR, z2);
  for (const dz of [doorZm, doorZw]) {
    addBox(g, frontThick, 2.95 - 2.16, DOOR * 2, stone, frontMid, (2.95 + 2.16) / 2, dz);   // 문 위 상인방
    for (const s of [-1, 1]) addBox(g, frontThick + 0.03, 2.16, 0.06, M.brass, frontMid - 0.015, 1.08, dz + s * (DOOR + 0.03), { receive: false });   // 황동 문틀 기둥
    addBox(g, frontThick + 0.05, 0.06, DOOR * 2 + 0.12, M.brass, frontMid - 0.02, 2.16, dz, { receive: false });   // 상단 황동 문틀
  }
  // 정면 상단 처마 몰딩
  addBox(g, frontThick + 0.08, 0.08, z2 - z1 + 0.1, M.brass, frontMid - 0.03, 2.94, (z1 + z2) / 2, { receive: false });

  // 콜라이더 — 문이 있는 서쪽 정면은 두 문 자리를 비운다
  W.addCollider(x1 - 0.14, frontBack + 0.02, z1, doorZm - DOOR, { floor, tag: 'restroom-wall' });
  W.addCollider(x1 - 0.14, frontBack + 0.02, doorZm + DOOR, doorZw - DOOR, { floor, tag: 'restroom-wall' });
  W.addCollider(x1 - 0.14, frontBack + 0.02, doorZw + DOOR, z2, { floor, tag: 'restroom-wall' });
  // 남/여 칸막이 · 동/남/북 마감 벽
  addBox(g, w, 2.95, 0.12, tileDark, (x1 + x2) / 2, 1.475, zm);
  addBox(g, 0.12, 2.95, d, tileDark, x2 + 0.06, 1.475, (z1 + z2) / 2);
  addBox(g, w, 2.95, 0.12, tileDark, (x1 + x2) / 2, 1.475, z1 - 0.06);
  addBox(g, w, 2.95, 0.12, tileDark, (x1 + x2) / 2, 1.475, z2 + 0.06);
  W.addCollider(x1, x2, zm - 0.1, zm + 0.1, { floor, tag: 'restroom-wall' });
  W.addCollider(x1, x2, z1 - 0.14, z1 + 0.02, { floor, tag: 'restroom-wall' });
  W.addCollider(x1, x2, z2 - 0.02, z2 + 0.14, { floor, tag: 'restroom-wall' });
  W.addCollider(x2 - 0.02, x2 + 0.14, z1, z2, { floor, tag: 'restroom-wall' });
  // 부속(수유실·미화실) 바깥벽 — 남(z annexZ2) · 동(x2) · 개구부 없는 미화실 앞면 마감
  addBox(g, w, 2.95, 0.12, tileDark, (x1 + x2) / 2, 1.475, annexZ2 + 0.06);
  addBox(g, 0.12, 2.95, annexZ2 - annexZ1 + 0.12, tileDark, x2 + 0.06, 1.475, (annexZ1 + annexZ2) / 2);
  W.addCollider(x1, x2, annexZ2 - 0.02, annexZ2 + 0.14, { floor, tag: 'restroom-wall' });
  W.addCollider(x2 - 0.02, x2 + 0.14, annexZ1, annexZ2, { floor, tag: 'restroom-wall' });

  // 내부 천장(2.86) + 지붕 슬래브(2.92~3.12) — 탑뷰에서는 숨긴다
  const ceilBlk = plane(w, annexZ2 - z1, M.ceiling, { rx: Math.PI / 2, receive: false });
  ceilBlk.position.set((x1 + x2) / 2, 2.86, (z1 + annexZ2) / 2);
  g.add(hideTop(ceilBlk));
  const roofBlk = addBox(g, w + 0.24, 0.2, annexZ2 - z1 + 0.24, stone, (x1 + x2) / 2, 3.02, (z1 + annexZ2) / 2, { cast: false, receive: false });
  hideTop(roofBlk);

  // 매립형 외피 — 건물 외벽 밖으로 나온 동·북·남·바닥 면을 석재로 감싼다(외부에서 봐도 닫힌 볼륨)
  if (embedded) {
    const cxo = x2 + 0.13;
    addBox(g, 0.26, 3.12, annexZ2 - z1 + 0.3, stone, cxo, 1.56, (z1 + annexZ2) / 2);
    const cxN = (wallX - 0.03 + x2 + 0.26) / 2, wN = x2 + 0.26 - (wallX - 0.03);
    addBox(g, wN, 3.12, 0.26, stone, cxN, 1.56, z1 - 0.15);
    addBox(g, wN, 3.12, 0.26, stone, cxN, 1.56, annexZ2 + 0.15);
    // 바닥판(밑면 마감) — 외부에서 아래로 올려다봐도 내부가 뚫려 보이지 않게
    addBox(g, wN, 0.16, annexZ2 - z1 + 0.36, stone, cxN, -0.075, (z1 + annexZ2) / 2, { receive: false, cast: false });
  }

  // 출입문 — 복도에서 내부가 보이지 않게 불투명 도어 패널(남=블루 / 여=로즈) + 문틀·명판·바닥 매트
  const doorMatMen = new THREE.MeshStandardMaterial({ color: 0x8fb9d8, roughness: 0.42, metalness: 0.08 });
  const doorMatWomen = new THREE.MeshStandardMaterial({ color: 0xe0a3b8, roughness: 0.42, metalness: 0.08 });
  for (const [dz, which] of [[doorZm, 'MEN'], [doorZw, 'WOMEN']]) {
    addBox(g, 0.07, 2.10, 1.02, which === 'MEN' ? doorMatMen : doorMatWomen, prefix + 0.05, 1.06, dz, { receive: false });
    addBox(g, 0.05, 0.9, 0.03, M.brassDim, prefix + 0.01, 1.06, dz + 0.36, { receive: false });
    // 도어 명판 — MEN / WOMEN (정면 = 서쪽)
    const plqTex = TEX.signTexAspect(which, which === 'MEN' ? '♂ RESTROOM' : '♀ RESTROOM', 0.86 / 0.32, { tone: 'light', px: TEX.signRes(0.86, 0.32), glow: 0.8 });
    const plq = plane(0.78, 0.29, signMat(plqTex, 0.8), { ry: -Math.PI / 2, receive: false });
    plq.position.set(prefix + 0.01, 1.64, dz);
    g.add(plq);
    // 문 앞 바닥 색 띠 (남=파랑 / 여=분홍)
    const matStrip = plane(0.66, 1.0, new THREE.MeshBasicMaterial({ color: which === 'MEN' ? 0x4f8fd0 : 0xd06696 }), { rx: -Math.PI / 2, receive: false });
    matStrip.position.set(prefix - 0.40, 0.034, dz);
    g.add(matStrip);
  }
  // 복도 안내 간판 — 문 위 딥그린 판 + 골드 레터링(외벽에서 0.45m까지)
  addBox(g, 0.07, 0.52, 2.16, new THREE.MeshStandardMaterial({ color: 0x241f1a, roughness: 0.7 }), prefix - 0.035, 2.42, (doorZm + doorZw) / 2, { receive: false });
  addBox(g, 0.09, 0.04, 2.22, M.brassDim, prefix - 0.045, 2.71, (doorZm + doorZw) / 2, { receive: false });
  addBox(g, 0.09, 0.04, 2.22, M.brassDim, prefix - 0.045, 2.13, (doorZm + doorZw) / 2, { receive: false });
  const bigTex = TEX.signTexAspect(`RESTROOM · ${label}`, 'MEN · WOMEN · NURSING · JANITOR', 2.0 / 0.46, { tone: 'light', px: TEX.signRes(2.0, 0.46), glow: 0.9 });
  const big = plane(2.0, 0.46, signMat(bigTex, 0.9), { ry: -Math.PI / 2, receive: false });
  big.position.set(prefix - 0.075, 2.42, (doorZm + doorZw) / 2);
  g.add(big);
  // 바닥 안내 매트
  const mat2 = plane(0.72, 2.4, new THREE.MeshStandardMaterial({ color: 0x2a3238, roughness: 0.95 }), { rx: -Math.PI / 2 });
  mat2.position.set(prefix - 0.55, 0.03, (doorZm + doorZw) / 2);
  g.add(mat2);

  const mkRoom = (which, rz1, rz2) => {
    const stalls = [];
    const sinks = [];
    const rzc = (rz1 + rz2) / 2;
    const stallDepth = Math.min(1.25, (rz2 - rz1) * 0.62);
    // 3칸 슬롯 (동쪽 벽을 등지고 서쪽을 바라봄)
    for (let i = 0; i < 3; i++) {
      const sz = rz1 + (rz2 - rz1) * (0.19 + i * 0.27);
      const sx = x2 - stallDepth / 2 - 0.06;
      const st = new THREE.Group();
      g.add(st);
      const part = addBox(st, 0.05, 2.05, (rz2 - rz1) * 0.25, tile, sx, 1.03, sz - (rz2 - rz1) * 0.135, { receive: false });
      const part2 = addBox(st, 0.05, 2.05, (rz2 - rz1) * 0.25, tile, sx, 1.03, sz + (rz2 - rz1) * 0.135, { receive: false });
      const doorP = addBox(st, 0.04, 1.95, (rz2 - rz1) * 0.26, tileDark, sx - stallDepth / 2, 1.0, sz, { receive: false });
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.4, 14), M.ivory);
      bowl.position.set(sx + 0.18, 0.2, sz); st.add(bowl);
      const tank = addBox(st, 0.36, 0.35, 0.5, M.ivory, x2 - 0.2, 0.62, sz, { receive: false });
      const seat = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 6, 14), M.ivory);
      seat.rotation.x = Math.PI / 2; seat.position.set(sx + 0.18, 0.42, sz); st.add(seat);
      const bd = addBox(st, 0.24, 0.08, 0.3, new THREE.MeshStandardMaterial({ color: 0xe8f0f4, roughness: 0.25, metalness: 0.3 }), sx + 0.18, 0.35, sz + 0.24, { receive: false });
      bd.visible = false;
      st.visible = false;
      stalls.push({ group: st, parts: [part, part2, doorP, bowl, tank, seat], bidet: bd, pos: { x: sx, z: sz } });
      const col = W.addCollider(sx - stallDepth / 2, x2, sz - (rz2 - rz1) * 0.14, sz + (rz2 - rz1) * 0.14, { floor, tag: 'stall', active: false });
      stalls[stalls.length - 1].collider = col;
    }
    // 세면대 3개 — d38: 북쪽 벽(방 안쪽 북면)을 따라 넓게. 문 바로 앞(서쪽)·동쪽 변기 칸과 겹치지 않는다
    for (let i = 0; i < 3; i++) {
      const sx = x1 + 1.10 + i * 0.95;
      const sg = new THREE.Group(); g.add(sg);
      const counter = addBox(sg, 0.80, 0.10, 0.55, M.marble, sx, 0.84, rz1 + 0.30, { receive: false });
      const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.16, 0.12, 16), M.ivory);
      basin.position.set(sx, 0.8, rz1 + 0.32); sg.add(basin);
      const tap = addBox(sg, 0.05, 0.24, 0.05, M.steel, sx, 1.0, rz1 + 0.10, { receive: false });
      const mir = plane(0.62, 0.8, M.mirror, { receive: false });
      mir.position.set(sx, 1.65, rz1 - 0.04); g.add(mir);
      sg.visible = false;
      const scol = W.addCollider(sx - 0.42, sx + 0.42, rz1 - 0.05, rz1 + 0.62, { floor, tag: 'sink', active: false });
      sinks.push({ group: sg, parts: [counter, basin, tap], mirror: mir, pos: { x: sx, z: rz1 + 0.3 }, collider: scol });
    }
    // 탑뷰용 상시 바닥 가이드 — 남/여 방 색 타일과 변기 칸 경계선(어두운 줄눈)
    {
      const roomTint = new THREE.MeshStandardMaterial({ color: which === 'men' ? 0x5fa8e0 : 0xe07aa6, transparent: true, opacity: 0.2, roughness: 0.75, depthWrite: false });
      const tf = plane(w - 0.24, rz2 - rz1, roomTint, { rx: -Math.PI / 2, receive: false });
      tf.position.set((x1 + x2) / 2, 0.031, rzc);
      g.add(tf);
      const lineMat = new THREE.MeshBasicMaterial({ color: 0x39434d });
      for (let i = 0; i < 3; i++) {
        const sz = rz1 + (rz2 - rz1) * (0.19 + i * 0.27);
        for (const sg2 of [-1, 1]) {
          const ln = plane(stallDepth, 0.05, lineMat, { rx: -Math.PI / 2, receive: false });
          ln.position.set(x2 - stallDepth / 2 - 0.06, 0.036, sz + sg2 * (rz2 - rz1) * 0.135);
          g.add(ln);
        }
      }
      // 세면대 앞 경계선
      const sl = plane(3.0, 0.05, lineMat, { rx: -Math.PI / 2, receive: false });
      sl.position.set(x1 + 2.05, 0.036, rz1 + 0.66);
      g.add(sl);
    }
    // 핸드드라이기 (벽걸이 — 서쪽 실내 벽면)
    const dryer = new THREE.Group(); g.add(dryer);
    addBox(dryer, 0.26, 0.36, 0.18, M.steel, frontBack + 0.15, 1.15, rzc + 1.0, { receive: false });
    addBox(dryer, 0.2, 0.06, 0.22, M.darkMetal, frontBack + 0.19, 1.0, rzc + 1.0, { receive: false });
    dryer.visible = false;
    // 파우더룸 (여자 화장실 — 남쪽 벽 화장대 + 거울)
    const powder = new THREE.Group(); g.add(powder);
    if (which === 'women') {
      const px = x1 + 1.35, pz = rz2 - 0.32;
      addBox(powder, 1.4, 0.1, 0.55, M.marble, px, 0.86, pz, { receive: false });
      addBox(powder, 1.36, 0.8, 0.5, M.marble, px, 0.43, pz + 0.02, { receive: false });
      for (let i = 0; i < 3; i++) {
        const mir = plane(0.42, 0.75, M.mirror, { ry: Math.PI, receive: false });
        mir.position.set(px - 0.44 + i * 0.44, 1.6, rz2 + 0.09);
        powder.add(mir);
      }
      const stl = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.42, 12), M.cloth);
      stl.position.set(px, 0.21, pz - 0.62); powder.add(stl);
    }
    powder.visible = false;
    return { rz1, rz2, stalls, sinks, dryer, powder, bidetOn: false, dryerOn: false, powderOn: false };
  };
  const men = mkRoom('men', z1 + 0.12, zm - 0.12);
  const women = mkRoom('women', zm + 0.12, z2 - 0.12);

  // 방 표시 바닥
  for (const [rz1, rz2, col] of [[z1 + 0.12, zm - 0.12, 0x7fb6e8], [zm + 0.12, z2 - 0.12, 0xe8a0c0]]) {
    const p = plane(w * 0.5, 0.05, new THREE.MeshBasicMaterial({ color: col }), { rx: -Math.PI / 2 });
    p.position.set((x1 + x2) / 2 + 0.9, 0.028, (rz1 + rz2) / 2);
    g.add(p);
  }

  // ── 미화실 (청소도구함) — 부속 띠의 동쪽(수유실 뒤)
  const jan = new THREE.Group(); g.add(jan);
  const nw = Math.min(2.6, (w - 0.35) * 0.56);
  const nr = opts.nursingRect || { x1: x1 + 0.05, x2: x1 + 0.05 + nw, z1: annexZ1, z2: annexZ2 };
  const jr = opts.janitorRect || { x1: nr.x2 + 0.12, x2: x2 - 0.25, z1: annexZ1 + 0.02, z2: annexZ2 - 0.08 };
  const jx1 = jr.x1, jx2 = jr.x2, jz1 = jr.z1, jz2 = jr.z2;
  addBox(jan, jx2 - jx1, 2.3, 0.08, tileDark, (jx1 + jx2) / 2, 1.15, jz2, { receive: false });
  addBox(jan, 0.08, 2.3, jz2 - jz1, tileDark, jx1, 1.15, (jz1 + jz2) / 2, { receive: false });
  addBox(jan, jx2 - jx1, 2.3, 0.08, tileDark, (jx1 + jx2) / 2, 1.15, jz1, { receive: false });
  addBox(jan, 0.08, 2.3, jz2 - jz1, tileDark, jx2, 1.15, (jz1 + jz2) / 2, { receive: false });
  const jfloor = plane(jx2 - jx1, jz2 - jz1, tile, { rx: -Math.PI / 2 });
  jfloor.position.set((jx1 + jx2) / 2, 0.024, (jz1 + jz2) / 2); jan.add(jfloor);
  const jsign = signPlane(1.0, 0.3, 'JANITOR', 'CLEANING SUPPLIES', { tone: 'light', px: 512, glow: 0.5 });
  jsign.position.set((jx1 + jx2) / 2, 1.85, jz1 - 0.055);
  jan.add(jsign);
  for (let i = 0; i < 3; i++) addBox(jan, 0.28, 0.5, 0.3, M.steel, jx1 + 0.3 + i * 0.32, 0.25, jz2 - 0.35, { receive: false });
  addBox(jan, 0.5, 1.5, 0.35, new THREE.MeshStandardMaterial({ color: 0x4a7a8a, roughness: 0.6 }), jx2 - 0.32, 0.75, jz2 - 0.5, { receive: false });
  const janCol = W.addCollider(jx1, jx2, jz1, jz2, { floor, tag: 'janitor', active: false });
  jan.visible = false;

  // ── 수유실 (d38: 문틀·간판은 서쪽 정면(복도 쪽), 내부는 외벽 안쪽 깊이 매립)
  const nurse = new THREE.Group(); g.add(nurse);
  const nx1 = nr.x1, nx2 = nr.x2, nz1 = nr.z1, nz2 = nr.z2;
  const ncx = (nx1 + nx2) / 2, ncz = (nz1 + nz2) / 2, nW = nx2 - nx1, nD = nz2 - nz1;
  const NH = 2.6;
  const creamWall = new THREE.MeshStandardMaterial({ color: 0xf1e9d9, roughness: 0.86 });
  const woodFloor = new THREE.MeshStandardMaterial({ color: 0xc9a77c, roughness: 0.72 });
  const nFloor = plane(nW, nD, woodFloor, { rx: -Math.PI / 2, receive: true });
  nFloor.position.set(ncx, 0.026, ncz); nurse.add(nFloor);
  const nCeil = plane(nW, nD, M.ceiling, { rx: Math.PI / 2, receive: false });
  nCeil.position.set(ncx, NH, ncz); nurse.add(hideTop(nCeil));
  addBox(nurse, nW - 0.5, 0.04, nD - 0.5, M.lightPanel, ncx, NH - 0.04, ncz, { receive: false, cast: false });
  // 벽체 — 북(nz1)·동(nx2)·남(nz2) 통짜
  addBox(nurse, nW + 0.16, NH, 0.12, creamWall, ncx, NH / 2, nz1, { receive: true });
  addBox(nurse, 0.10, NH, nD, creamWall, nx2, NH / 2, ncz, { receive: true });
  addBox(nurse, nW + 0.16, NH, 0.12, creamWall, ncx, NH / 2, nz2, { receive: true });
  // 서쪽 정면 — 출입문(폭 0.92 · 높이 2.05) 자리를 비우고 좌·우 + 상부 (본체 문틀과 같은 석재 두께)
  const nDoorW = 0.92, nDoorH = 2.05, nDoorZ = ncz;
  const nSideD = Math.max(0.12, (nD - nDoorW) / 2);
  addBox(nurse, frontThick, NH + 0.1, nSideD, stone, frontMid, (NH + 0.1) / 2, nz1 + nSideD / 2, { receive: true });
  addBox(nurse, frontThick, NH + 0.1, nSideD, stone, frontMid, (NH + 0.1) / 2, nz2 - nSideD / 2, { receive: true });
  addBox(nurse, frontThick, NH + 0.1 - nDoorH, nDoorW, stone, frontMid, (NH + 0.1 + nDoorH) / 2, nDoorZ, { receive: true });
  // 수유실 뒤(미화실 앞) 남는 부속 앞면 마감
  if (annexZ2 - nx2 > 0.15) addBox(g, frontThick, 2.95, annexZ2 - nx2, stone, frontMid, 1.475, (nx2 + annexZ2) / 2, { receive: true });
  // 문틀(황동) + 문짝(딥그린) + 손잡이
  for (const s2 of [-1, 1]) addBox(nurse, 0.16, nDoorH + 0.06, 0.09, M.brass, prefix - 0.01, (nDoorH + 0.06) / 2, nDoorZ + s2 * (nDoorW / 2 + 0.03), { receive: false, cast: false });
  addBox(nurse, 0.16, 0.10, nDoorW + 0.24, M.brass, prefix - 0.01, nDoorH + 0.08, nDoorZ, { receive: false, cast: false });
  addBox(nurse, 0.22, 0.03, nDoorW + 0.24, M.stoneTop, prefix - 0.01, 0.015, nDoorZ, { receive: false, cast: false });
  addBox(nurse, 0.06, nDoorH - 0.04, nDoorW - 0.04, M.deepGreen, prefix + 0.05, nDoorH / 2 + 0.01, nDoorZ, { receive: true });
  addBox(nurse, 0.065, 0.7, nDoorW - 0.3, M.marblePlain, prefix + 0.048, 1.42, nDoorZ, { receive: false, cast: false });
  addBox(nurse, 0.05, 0.36, 0.05, M.brass, prefix + 0.01, 1.02, nDoorZ + nDoorW / 2 - 0.13, { receive: false, cast: false });
  addBox(nurse, 0.05, 0.05, 0.16, M.brass, prefix - 0.02, 1.02, nDoorZ + nDoorW / 2 - 0.13, { receive: false, cast: false });
  // 간판 — 문 위 서쪽 정면 딥그린 판 + 골드 레터링
  addBox(nurse, 0.07, 0.5, 1.56, M.deepGreen, prefix - 0.075, 2.36, nDoorZ, { receive: false, cast: false });
  addBox(nurse, 0.1, 0.04, 1.62, M.brass, prefix - 0.075, 2.63, nDoorZ, { receive: false, cast: false });
  addBox(nurse, 0.1, 0.04, 1.62, M.brass, prefix - 0.075, 2.09, nDoorZ, { receive: false, cast: false });
  const nsign = signPlane(1.46, 0.42, `NURSING ROOM · ${label}`, 'BABY CARE · PRIVATE', { tone: 'light', px: TEX.signRes(1.46, 0.42), glow: 0.9, mesh: { ry: -Math.PI / 2 } });
  nsign.position.set(prefix - 0.115, 2.36, nDoorZ);
  nurse.add(nsign);
  // ── 내부 소품 (개방 시 표시) — 문은 서쪽 중앙, 들어가면 북동쪽 소파 · 동쪽 기저귀 교환대 · 남서쪽 협탁
  const nurseInner = new THREE.Group(); nurse.add(nurseInner);
  const rugN = plane(1.15, 0.85, new THREE.MeshStandardMaterial({ color: 0xe8d8c8, roughness: 0.98 }), { rx: -Math.PI / 2, receive: true });
  rugN.position.set(ncx, 0.03, ncz); nurseInner.add(rugN);
  const nsx = nx1 + 1.52, nsz = nz1 + 0.46;
  addBox(nurseInner, 0.64, 0.3, 0.62, M.walnut, nsx, 0.27, nsz, { receive: true, cast: false });
  addBox(nurseInner, 0.6, 0.12, 0.56, M.cloth, nsx, 0.48, nsz, { receive: false, cast: false });
  addBox(nurseInner, 0.64, 0.5, 0.12, M.cloth, nsx, 0.78, nsz - 0.25, { receive: false, cast: false });
  for (const s2 of [-1, 1]) addBox(nurseInner, 0.1, 0.28, 0.56, M.walnutLight, nsx + s2 * 0.28, 0.56, nsz, { receive: false, cast: false });
  const nbx = nx2 - 0.46, nbz = ncz;
  addBox(nurseInner, 0.7, 0.78, 0.56, M.ivory, nbx, 0.39, nbz, { receive: true, cast: false });
  addBox(nurseInner, 0.74, 0.06, 0.6, M.brassDim, nbx, 0.81, nbz, { receive: false, cast: false });
  addBox(nurseInner, 0.66, 0.07, 0.52, new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.9 }), nbx, 0.86, nbz, { receive: false, cast: false });
  addBox(nurseInner, 0.7, 0.3, 0.04, M.ivory, nbx, 1.02, nbz - 0.26, { receive: false, cast: false });
  // 사이드 테이블 + 램프 (남서쪽)
  const stx = nx1 + 0.48, stz = nz2 - 0.42;
  addBox(nurseInner, 0.34, 0.04, 0.34, M.walnutLight, stx, 0.5, stz, { receive: false, cast: false });
  addBox(nurseInner, 0.05, 0.48, 0.05, M.brassDim, stx, 0.24, stz, { receive: false, cast: false });
  const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.14, 12), new THREE.MeshStandardMaterial({ color: 0xfff0d2, emissive: 0xffd9a0, emissiveIntensity: 0.8, roughness: 0.7 }));
  lampShade.position.set(stx, 0.66, stz); nurseInner.add(lampShade);
  addBox(nurseInner, 0.04, 0.14, 0.04, M.brassDim, stx, 0.58, stz, { receive: false, cast: false });
  // 벽 선반 (기저귀·물티 정리 — 북쪽 벽, 소파 위)
  addBox(nurseInner, 0.9, 0.04, 0.22, M.walnutLight, nsx, 1.5, nz1 + 0.18, { receive: false, cast: false });
  for (const [ox, col] of [[-0.26, '#e8dcc8'], [0.0, '#cfe0ea'], [0.26, '#e8dcc8']]) addBox(nurseInner, 0.18, 0.14, 0.14, new THREE.MeshStandardMaterial({ color: col, roughness: 0.8 }), nsx + ox, 1.59, nz1 + 0.18, { receive: false, cast: false });

  // 수유실 콜라이더 — 벽과 문(개방 전엔 문을 막고, 개방하면 들어갈 수 있다)
  W.addCollider(prefix - 0.1, frontBack + 0.02, nz1 - 0.1, nDoorZ - nDoorW / 2, { floor, tag: 'nursing-wall' });
  W.addCollider(prefix - 0.1, frontBack + 0.02, nDoorZ + nDoorW / 2, nz2 + 0.1, { floor, tag: 'nursing-wall' });
  W.addCollider(nx1, nx2, nz1 - 0.1, nz1 + 0.02, { floor, tag: 'nursing-wall' });
  W.addCollider(nx1, nx2, nz2 - 0.02, nz2 + 0.1, { floor, tag: 'nursing-wall' });
  W.addCollider(nx2 - 0.02, nx2 + 0.1, nz1, nz2, { floor, tag: 'nursing-wall' });
  const nurseDoorCol = W.addCollider(frontBack - 0.05, frontBack + 0.07, nDoorZ - nDoorW / 2, nDoorZ + nDoorW / 2, { floor, tag: 'nursing-door' });
  // 기저귀 교환대만 콜라이더(문으로 들어가 교환대 앞에서 멈춘다) — 소파·협탁은 시각 소품
  const nurseFurnCols = [
    W.addCollider(nbx - 0.4, nbx + 0.4, nbz - 0.32, nbz + 0.32, { floor, tag: 'nursing-furn', active: false }),
  ];

  // 조명 — 탑뷰에서 바닥이 타버리지 않게 강도를 낮춘다
  const rl = new THREE.PointLight(0xe8f6ff, 18, 11, 2);
  rl.position.set((x1 + x2) / 2, 2.6, (z1 + z2) / 2);
  g.add(rl);
  const rl2 = new THREE.PointLight(0xffffff, 12, 9, 2);
  rl2.position.set((x1 + x2) / 2, 2.4, z1 + 1.2);
  g.add(rl2);
  const rl3 = new THREE.PointLight(0xffffff, 12, 9, 2);
  rl3.position.set((x1 + x2) / 2, 2.4, z2 - 1.2);
  g.add(rl3);
  // 수유실·부속 띠 조명 (안이 어둡지 않게)
  const rl4 = new THREE.PointLight(0xfff2e0, 16, 9, 2);
  rl4.position.set((nx1 + nx2) / 2, 2.3, (nz1 + nz2) / 2);
  g.add(rl4);
  for (const l of [rl, rl2, rl3, rl4]) (W.floorLights[floorId] || []).push(l);

  const unit = {
    id, floor, group: g, x1, x2, z1, z2, az2: annexZ2, men, women, janitor: jan, nursing: nurse, nursingInner: nurseInner,
    janitorCol: janCol,
    nursingCol: nurseDoorCol, nurseFurnCols,
    janRect: { x1: jx1, x2: jx2, z1: jz1, z2: jz2 },
    nurseRect: { x1: nx1, x2: nx2, z1: nz1, z2: nz2 },
  };
  return unit;
}

// 화장실 상태(칸/비데/드라이어/파우더/수유실/미화실)를 3D에 반영한다
export function applyRestroomState(unit, st) {
  if (!unit || !st) return;
  for (const [room, n] of [[unit.men, st.men || 0], [unit.women, st.women || 0]]) {
    room.stalls.forEach((s, i) => {
      const on = i < n;
      s.group.visible = on;
      if (s.collider) s.collider.active = on;
    });
    room.sinks.forEach((s, i) => {
      const on = i < n;
      s.group.visible = on;
      if (s.mirror) s.mirror.visible = on;
      if (s.collider) s.collider.active = on;
    });
    const bidet = room === unit.men ? !!st.bidetMen : !!st.bidetWomen;
    for (const s of room.stalls) s.bidet.visible = bidet;
    room.dryer.visible = !!st.dryer;
    room.powder.visible = !!st.powder && room === unit.women;
  }
  if (unit.nursing) unit.nursing.visible = true;
  if (unit.nursingInner) unit.nursingInner.visible = !!st.nursing;
  if (unit.nursingCol) unit.nursingCol.active = !st.nursing;    // 개방 전에는 수유실 문을 막아 둔다
  if (unit.nurseFurnCols) for (const c of unit.nurseFurnCols) c.active = !!st.nursing;
  unit.janitor.visible = !!st.janitor;
  if (unit.janitorCol) unit.janitorCol.active = !!st.janitor;
  unit.state = { ...st };
}
