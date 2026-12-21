// 실사형(Realistic PBR) CC0 .glb 자산 로더 — 1차 교체 (진열대·쇼케이스·행거·거울·마네킹 + 1F/B1 핵심 상품)
// · assets/glb/ 에 있는 웹 최적화 GLB 를 한 번만 받아 템플릿으로 캐시하고, 사용처마다 clone(지오메트리·재질 공유)해서 쓴다.
// · 로딩 중/실패 시에는 호출한 쪽의 기존 코드 메시가 그대로 남는다(폴백) — 게임이 멈추지 않는다.
// · 모든 인스턴스는 [w,h,d] 목표 크기로 정규화하고 바닥 y=0 · x/z 중심 기준으로 맞춘다.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/meshopt_decoder.module.js';
import * as SkeletonUtils from '../vendor/SkeletonUtils.js';

const BASE = './assets/glb/';

/* key = assets/glb/{key}.glb — src = 원본 바운딩박스(m) 근사치(로드 전 크기 계산용, 로드 후 실측값으로 대체) */
export const GLB = {
  // ── 에스컬레이터 (g5 실사형 교체 — 1F↔2F 2대 · 1F↔B1 2대 공용 · 먼저 로드)
  //   원본 grab3d Escalator(CC0)를 게임 램프 규격에 맞게 가공: 폭 1.0 · 디딤판 상승 1.0(아래 착지판 0, 위 착지판 1) ·
  //   경사 구간 z∈[-1,1](2단위), 양끝 착지판은 0.06 비율로 압축(층 바닥 위에 짧게 얹힘). 딥그린·황동·스틸 재색.
  //   배치는 mountEscalatorGLB() 가 램프 폭·층간 상승·경사 길이에 맞춰 stretch 스케일한다.
  'escalator-realistic': { file: 'escalator-realistic.glb', src: [1.0, 1.42, 2.12], fixture: true },
  // ── 진열대 · 쇼케이스 · 행거 · 거울 · 마네킹 (1차 우선)
  'island-display-table': { file: 'island-display-table.glb', src: [1.8, 0.9, 0.9], exclude: [/Device.?screens/i, /Dummy.?devices/i, /Security.?stands/i, /Blank.?sign/i], fixture: true },
  'glass-jewelry-display-case': { file: 'glass-jewelry-display-case.glb', src: [1.386, 1.012, 0.655], fixture: true },
  'wooden_display_shelves_01_1k': { file: 'wooden_display_shelves_01_1k.glb', src: [0.372, 1.556, 1.078], fixture: true },
  'steel_frame_shelves_03_1k': { file: 'steel_frame_shelves_03_1k.glb', src: [2.351, 2.312, 0.721], fixture: true },
  'modern_wooden_cabinet_1k': { file: 'modern_wooden_cabinet_1k.glb', src: [2.44, 0.68, 0.52], fixture: true },
  'open-clothes-rail': { file: 'open-clothes-rail.glb', src: [1.34, 1.672, 0.48], fixture: true },
  'grab3d-clothes-rack': { file: 'grab3d-clothes-rack.glb', src: [1.17, 1.675, 0.46], fixture: true },
  'ornate_mirror_01_1k': { file: 'ornate_mirror_01_1k.glb', src: [0.486, 0.744, 0.026], fixture: true },
  'dressing-table-mirror': { file: 'dressing-table-mirror.glb', src: [0.949, 1.903, 0.852], fixture: true },
  'full-length-floor-mirror': { file: 'full-length-floor-mirror.glb', src: [0.626, 1.894, 0.477], fixture: true },
  'dress-form-mannequin': { file: 'dress-form-mannequin.glb', src: [0.495, 1.906, 0.531], fixture: true },
  // ── 1F 뷰티 · 패션 & B1 푸드 핵심 상품
  'perfume-bottle': { file: 'perfume-bottle.glb', src: [0.092, 0.112, 0.058] },
  'lipstick': { file: 'lipstick.glb', src: [0.098, 0.09, 0.09] },
  'cosmetic-jar': { file: 'cosmetic-jar.glb', src: [0.149, 0.046, 0.093] },
  'pump-bottle': { file: 'pump-bottle.glb', src: [0.06, 0.164, 0.067] },
  'shampoo-bottle': { file: 'shampoo-bottle.glb', src: [0.068, 0.212, 0.043] },
  'cosmetic-squeeze-tube': { file: 'cosmetic-squeeze-tube.glb', src: [0.832, 1.891, 0.531] },
  'handbag': { file: 'handbag.glb', src: [0.299, 0.38, 0.138] },
  'high-heels': { file: 'high-heels.glb', src: [0.243, 0.137, 0.265] },
  'sneaker': { file: 'sneaker.glb', src: [0.285, 0.127, 0.331] },
  'shoe': { file: 'shoe.glb', src: [0.249, 0.101, 0.318] },
  'sunglasses': { file: 'sunglasses.glb', src: [0.159, 0.053, 0.139] },
  'wristwatch': { file: 'wristwatch.glb', src: [0.042, 0.01, 0.255] },
  'croissant_1k': { file: 'croissant_1k.glb', src: [0.2, 0.062, 0.076] },
  'strawberry-layer-cake': { file: 'strawberry-layer-cake.glb', src: [1.894, 1.314, 1.869] },
  'pasta-plate': { file: 'pasta-plate.glb', src: [0.263, 0.07, 0.263] },
  'sushi-set': { file: 'sushi-set.glb', src: [0.3, 0.063, 0.14] },
  'ramen-bowl': { file: 'ramen-bowl.glb', src: [0.208, 0.118, 0.23] },
  'wine_bottles_01_1k': { file: 'wine_bottles_01_1k.glb', src: [0.676, 0.331, 0.081] },
  // B1 베이커리·디저트 (사용자 제보: BAKERY 트레이 파묻힘 → 실사형 베이커리 GLB 로 교체)
  'crusty-bread-loaf': { file: 'crusty-bread-loaf.glb', src: [1.898, 1.0, 1.887] },
  'bread-roll': { file: 'bread-roll.glb', src: [1.9, 1.223, 1.905] },
  'apple-pie': { file: 'apple-pie.glb', src: [1.892, 0.59, 1.893] },
  'cheesecake-slice': { file: 'cheesecake-slice.glb', src: [1.608, 1.071, 1.892] },
  // ── 3F 리빙 · 주방 · 가전 · 가구 · 오브제 (2차 교체)
  'flat-screen-tv': { file: 'flat-screen-tv.glb', src: [1.892, 1.311, 0.403] },
  'double-door-refrigerator': { file: 'double-door-refrigerator.glb', src: [0.901, 1.921, 0.792] },
  'front-load-washing-machine': { file: 'front-load-washing-machine.glb', src: [1.361, 1.933, 1.34] },
  'tower-air-purifier': { file: 'tower-air-purifier.glb', src: [0.22, 0.58, 0.224] },
  'wall-air-conditioner': { file: 'wall-air-conditioner.glb', src: [1.89, 0.721, 0.598] },
  'portable-speaker': { file: 'portable-speaker.glb', src: [1.899, 0.835, 0.776] },
  'beige-three-seat-sofa': { file: 'beige-three-seat-sofa.glb', src: [1.902, 0.86, 0.859] },
  'armchair_01_1k': { file: 'armchair_01_1k.glb', src: [0.848, 1.065, 0.766] },
  'wooden_table_01_1k': { file: 'wooden_table_01_1k.glb', src: [1.8, 0.549, 0.657] },
  'side_table_01_1k': { file: 'side_table_01_1k.glb', src: [0.55, 0.551, 0.45] },
  'reed-diffuser': { file: 'reed-diffuser.glb', src: [0.146, 0.349, 0.145] },
  'ceramic_vase_01_1k': { file: 'ceramic_vase_01_1k.glb', src: [0.204, 0.4, 0.204] },
  'large-terracotta-plant-pot': { file: 'large-terracotta-plant-pot.glb', src: [1.895, 1.606, 1.895] },
  'glass-candle-jar': { file: 'glass-candle-jar.glb', src: [1.899, 1.186, 1.889] },
  'tea_set_01_1k': { file: 'tea_set_01_1k.glb', src: [0.918, 0.165, 0.484] },
  'tea-cup-and-saucer': { file: 'tea-cup-and-saucer.glb', src: [1.897, 0.969, 1.896] },
  'ceramic_pot_1k': { file: 'ceramic_pot_1k.glb', src: [0.656, 0.372, 0.502] },
  'throw_pillows_01_1k': { file: 'throw_pillows_01_1k.glb', src: [1.022, 0.45, 0.627] },
  'modern-floor-lamp': { file: 'modern-floor-lamp.glb', src: [0.576, 1.907, 0.574] },
  // ── 4F 도서 · 컬처 · 키즈 (2차 교체)
  'hardcover-book': { file: 'hardcover-book.glb', src: [1.442, 1.915, 1.717] },
  'composition-notebook': { file: 'composition-notebook.glb', src: [1.413, 1.903, 0.272] },
  // 볼펜 모델은 원본에서 YZ 평면 45° 대각선 자세 → quat 으로 X축(수평)으로 눕혀서 상품 칸에 맞춘다
  'ballpoint-pen': { file: 'ballpoint-pen.glb', src: [2.58, 0.31, 0.31], quat: [0, 0.516219, 0.493483, 0.699995] },
  'plush-teddy-bear-white': { file: 'plush-teddy-bear-white.glb', src: [1.649, 1.911, 1.314] },
  'black-baseball-cap': { file: 'black-baseball-cap.glb', src: [1.218, 1.063, 1.903] },
  'wooden-chess-set': { file: 'wooden-chess-set.glb', src: [1.9, 0.385, 1.896] },
  // ── B1 잔여 식품 · 델리 (2차 교체)
  'milk-carton': { file: 'milk-carton.glb', src: [0.829, 1.894, 0.825] },
  'egg-carton': { file: 'egg-carton.glb', src: [1.896, 1.158, 1.544] },
  'grab3d-salad-bowl': { file: 'grab3d-salad-bowl.glb', src: [0.256, 0.147, 0.256] },
  'sesame-bagel': { file: 'sesame-bagel.glb', src: [1.9, 0.774, 1.902] },
  // ── B1 식품관 인테리어 (g9 실사형 CC0 교체 — 진열대·쇼케이스·주류 백바) ──
  //   텍스처는 기존 규칙 그대로: fixture 512px · 상품 256px 축소 + ImageBitmap.close()
  'deli-counter': { file: 'deli-counter.glb', src: [1.25, 1.306, 0.964], fixture: true },
  'refrigerated-display': { file: 'refrigerated-display.glb', src: [1.501, 2.201, 0.826], fixture: true },
  'bread-shelf-bakery': { file: 'bread-shelf-bakery.glb', src: [1.25, 1.84, 0.482], fixture: true },
  'upright-freezer': { file: 'upright-freezer.glb', src: [0.816, 2.02, 0.912], fixture: true },
  'drink-cooler-outdoor': { file: 'drink-cooler-outdoor.glb', src: [0.928, 1.946, 0.832], fixture: true },
  'produce-display': { file: 'produce-display.glb', src: [2.5, 1.32, 1.02], fixture: true },
  'vegetable-crate': { file: 'vegetable-crate.glb', src: [0.5, 0.359, 0.35], fixture: true },
  'apple-crate': { file: 'apple-crate.glb', src: [0.525, 0.394, 0.442], fixture: true },
  'dovetail-wooden-crate': { file: 'dovetail-wooden-crate.glb', src: [0.529, 0.464, 1.166], fixture: true },
  'wicker_basket_01_1k': { file: 'wicker_basket_01_1k.glb', src: [0.383, 0.117, 0.295], fixture: true },
  'pastry-case': { file: 'pastry-case.glb', src: [1.201, 1.389, 0.791], fixture: true },
  'cake-showcase': { file: 'cake-showcase.glb', src: [0.7, 1.6, 0.69], fixture: true },
  'bread-display-bay': { file: 'bread-display-bay.glb', src: [1.0, 1.45, 0.53], fixture: true },
  'wicker-basket-display': { file: 'wicker-basket-display.glb', src: [0.8, 1.049, 0.44], fixture: true },
  'bar-back-spirit': { file: 'bar-back-spirit.glb', src: [1.2, 2.2, 0.42], fixture: true },
  'bar-bottle-steps': { file: 'bar-bottle-steps.glb', src: [1.2, 2.2, 0.42], fixture: true },
  'bar-wine-rack': { file: 'bar-wine-rack.glb', src: [1.027, 1.4, 0.36], fixture: true },
  'bar-glass-run': { file: 'bar-glass-run.glb', src: [1.2, 2.2, 0.42], fixture: true },
  'bar-mirrored-bay': { file: 'bar-mirrored-bay.glb', src: [1.2, 2.2, 0.42], fixture: true },
  'bar-fridge-bay': { file: 'bar-fridge-bay.glb', src: [1.208, 2.2, 0.436], fixture: true },
  'espresso-machine': { file: 'espresso-machine.glb', src: [0.78, 0.64, 0.62], fixture: true },
  // B1 주류·선물 상품 (실사형 GLB)
  'glass-whiskey-bottle': { file: 'glass-whiskey-bottle.glb', src: [1.017, 1.887, 0.803] },
  'brown-beer-bottle': { file: 'brown-beer-bottle.glb', src: [0.492, 1.897, 0.491] },
  'champagne-flute': { file: 'champagne-flute.glb', src: [0.576, 1.899, 0.574] },
  'gold-gift-box': { file: 'gold-gift-box.glb', src: [1.412, 1.919, 1.405] },
  'grab3d-champagne-ice-bucket': { file: 'grab3d-champagne-ice-bucket.glb', src: [0.246, 0.311, 0.257] },
  'green-wine-bottle': { file: 'green-wine-bottle.glb', src: [0.518, 1.888, 0.517] },
  'new-year-champagne-bottle': { file: 'new-year-champagne-bottle.glb', src: [0.637, 1.905, 0.637] },
};

export const FIXTURE_KEYS = Object.keys(GLB).filter((k) => GLB[k].fixture);
export const PRODUCT_KEYS = Object.keys(GLB).filter((k) => !GLB[k].fixture);

/* 원본 [bw,bh,bd] 를 목표 [w,h,d] 에 맞출 때의 배율과 실제 크기
   mode: contain(박스 안에 균등 축소) · fitXH(너비·높이만 맞추고 깊이는 자연 비율) ·
         height(높이 기준, maxW/maxD 상한) · width(너비 기준) · stretch(박스에 비균등 맞춤) */
export function fitDims(bw, bh, bd, target, opts = {}) {
  const [w, h, d] = target || [bw, bh, bd];
  const mode = opts.mode || 'contain';
  if (mode === 'stretch') return { kx: w / bw, ky: h / bh, kz: d / bd, dims: [w, h, d] };
  let k;
  if (mode === 'height') {
    k = h / bh;
    if (opts.maxW) k = Math.min(k, opts.maxW / bw);
    if (opts.maxD) k = Math.min(k, opts.maxD / bd);
  } else if (mode === 'width') {
    k = w / bw;
    if (opts.maxH) k = Math.min(k, opts.maxH / bh);
    if (opts.maxD) k = Math.min(k, opts.maxD / bd);
  } else if (mode === 'fitXH') {
    k = Math.min(w / bw, h / bh);
    if (opts.maxD) k = Math.min(k, opts.maxD / bd);
  } else {
    k = Math.min(w / bw, h / bh, d / bd);
  }
  k = Math.max(k, 1e-5);
  return { kx: k, ky: k, kz: k, dims: [bw * k, bh * k, bd * k] };
}

/* 로드 전에도 계산 가능한 정규화 크기(products.js 의 칸 간격 맞춤용) */
export function glbEffectiveSize(key, target, opts = {}) {
  const def = GLB[key];
  const t = templates.get(key);
  const src = t ? [t.size.x, t.size.y, t.size.z] : (def ? def.src : null);
  if (!src) return target;
  return fitDims(src[0], src[1], src[2], target, opts).dims;
}

/* ================= 상태 · 로더 ================= */
const templates = new Map();     // key -> { key, scene, size, min, center, srcSize }
const inflight = new Map();      // key -> Promise
const failed = new Set();
const pending = new Map();       // key -> Set<cb>
let _loader = null;
const stats = { loaded: [], failed: [], loadedBytes: 0, instances: 0, productSwaps: 0, texShrunk: 0 };

/* 회전된 메시는 geometry.boundingBox 꼭짓점 변환(Box3.setFromObject)이 AABB 를 크게 부풀린다.
   quat 로 자세를 돌린 모델은 정점을 직접 변환해 정확한 바운딩박스를 잰다(로드 시 1회). */
function accurateBox(root) {
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); box.expandByPoint(v); }
  });
  return box;
}

function getLoader() {
  if (!_loader) {
    _loader = new GLTFLoader();
    try { _loader.setMeshoptDecoder(MeshoptDecoder); } catch (e) { /* noop */ }
  }
  return _loader;
}

export function isGLBLoaded(key) { return templates.has(key); }
export function glbTemplate(key) { return templates.get(key) || null; }

/* 템플릿이 준비되면 cb(template) 호출. 이미 있으면 즉시, 실패한 키는 호출 안 함(폴백 유지) */
export function onGLB(key, cb) {
  if (templates.has(key)) { try { cb(templates.get(key)); } catch (e) { console.warn('[glb] cb', key, e); } return; }
  if (failed.has(key) || !GLB[key]) return;
  if (!pending.has(key)) pending.set(key, new Set());
  pending.get(key).add(cb);
  // 주의: 여기서 자동으로 loadGLB 를 부르지 않는다 — 로딩은 preloadGLBs() 가 한 개씩 순서대로 담당한다
  //   (상품 메시를 만들 때마다 즉시 받으면 동시 요청·메모리 급증으로 모바일/소프트웨어 렌더러가 버티지 못한다)
}

export function loadGLB(key) {
  if (templates.has(key)) return Promise.resolve(templates.get(key));
  if (failed.has(key) || !GLB[key]) return Promise.resolve(null);
  if (inflight.has(key)) return inflight.get(key);
  const def = GLB[key];
  const p = new Promise((resolve) => {
    getLoader().load(
      BASE + def.file,
      (gltf) => {
        try {
          const scene = gltf.scene;
          // 쓰지 않는 부속(전자제품 더미 등)은 템플릿 단계에서 제거
          if (def.exclude && def.exclude.length) {
            const rm = [];
            scene.traverse((o) => { if (o.name && def.exclude.some((r) => r.test(o.name))) rm.push(o); });
            for (const o of rm) if (o.parent) o.parent.remove(o);
          }
          // 재질 경량화 — KHR_materials_transmission(유리 쇼케이스·와인병)과 MeshPhysicalMaterial 은
          //   전사(transmission) 렌더 패스·무거운 셰이더를 유발해 모바일/소프트웨어 렌더러에서 프레임을 갉아먹는다.
          //   템플릿 단계에서 MeshStandardMaterial + 일반 알파 투명으로 바꿔 같은 유리 느낌을 유지한다(모든 인스턴스 공유).
          {
            const seen = new Map();
            const convert = (m) => {
              if (!m || !m.isMaterial) return m;
              if (seen.has(m)) return seen.get(m);
              let out = m;
              if (m.isMeshPhysicalMaterial) {
                const glassy = (m.transmission || 0) > 0.05 || (m.opacity !== undefined && m.opacity < 0.98 && m.transparent);
                out = new THREE.MeshStandardMaterial({
                  name: m.name, color: m.color ? m.color.clone() : new THREE.Color(0xffffff),
                  roughness: glassy ? Math.min(m.roughness, 0.12) : m.roughness, metalness: m.metalness,
                  map: m.map || null, normalMap: m.normalMap || null, roughnessMap: m.roughnessMap || null, metalnessMap: m.metalnessMap || null,
                  aoMap: m.aoMap || null, aoMapIntensity: m.aoMapIntensity, emissive: m.emissive ? m.emissive.clone() : new THREE.Color(0x000000),
                  emissiveMap: m.emissiveMap || null, emissiveIntensity: m.emissiveIntensity,
                  alphaMap: m.alphaMap || null, side: m.side, transparent: glassy ? true : m.transparent, opacity: glassy ? Math.min(m.opacity, 0.42) : m.opacity,
                  depthWrite: glassy ? false : m.depthWrite, envMapIntensity: m.envMapIntensity,
                });
                if (m.normalScale) out.normalScale.copy(m.normalScale);
                if (glassy) { out.roughness = Math.min(out.roughness, 0.1); }
              } else if ((m.transmission || 0) > 0.05) {
                m.transmission = 0; m.transparent = true; m.opacity = Math.min(m.opacity, 0.42); m.depthWrite = false; m.roughness = Math.min(m.roughness, 0.1);
                out = m;
              }
              seen.set(m, out);
              return out;
            };
            // 텍스처 메모리 절약 — GLB 텍스처를 진열대 512px · 상품 256px 로 한 번만 줄여 GPU 메모리·모바일 로딩을 가볍게
            //   축소한 원본 ImageBitmap 은 닫아서(close) 디코드 메모리를 바로 비운다(같은 이미지를 쓰는 텍스처는 캔버스를 공유).
            const TEX_MAX = def.fixture ? 512 : 256;
            const shrunk = new Map();     // tex -> 경량 텍스처
            const canvases = new Map();   // 원본 이미지 -> 축소 캔버스(공유)
            const releaseImgs = new Set();
            const shrink = (tex, max = TEX_MAX) => {
              if (!tex || !tex.image) return tex;
              if (shrunk.has(tex)) return shrunk.get(tex);
              const img = tex.image;
              const iw = img.width || 0, ih = img.height || 0;
              if (!iw || !ih || Math.max(iw, ih) <= max) { shrunk.set(tex, tex); return tex; }
              try {
                let c = canvases.get(img);
                if (!c) {
                  const sc = max / Math.max(iw, ih);
                  c = document.createElement('canvas');
                  c.width = Math.max(1, Math.round(iw * sc)); c.height = Math.max(1, Math.round(ih * sc));
                  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                  canvases.set(img, c);
                  if (typeof img.close === 'function') releaseImgs.add(img);
                }
                const nt = new THREE.Texture(c);
                nt.name = tex.name; nt.flipY = tex.flipY; nt.colorSpace = tex.colorSpace;
                nt.wrapS = tex.wrapS; nt.wrapT = tex.wrapT; nt.magFilter = tex.magFilter; nt.minFilter = THREE.LinearMipmapLinearFilter;
                nt.generateMipmaps = true; nt.anisotropy = Math.min(tex.anisotropy, 4); nt.channel = tex.channel;
                nt.offset.copy(tex.offset); nt.repeat.copy(tex.repeat); nt.rotation = tex.rotation; nt.center.copy(tex.center);
                nt.needsUpdate = true;
                stats.texShrunk++;
                shrunk.set(tex, nt);
                return nt;
              } catch (e) { shrunk.set(tex, tex); return tex; }
            };
            const TEX_KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap'];
            scene.traverse((o) => {
              if (!o.isMesh || !o.material) return;
              const conv = (m) => {
                const out = convert(m);
                if (out && out.isMaterial) for (const k of TEX_KEYS) if (out[k]) out[k] = shrink(out[k]);
                return out;
              };
              o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
            });
            for (const img of releaseImgs) { try { img.close(); } catch (e) { /* noop */ } }
            releaseImgs.clear(); canvases.clear();
          }
          // def.quat 가 있으면 원본 자세를 먼저 돌린다(대각선으로 놓인 모델을 축에 맞춤)
          if (def.quat) {
            try { scene.quaternion.set(def.quat[0], def.quat[1], def.quat[2], def.quat[3]); } catch (e) { /* noop */ }
          }
          scene.updateMatrixWorld(true);
          const box = def.quat ? accurateBox(scene) : new THREE.Box3().setFromObject(scene);
          const size = box.getSize(new THREE.Vector3());
          const center = box.getCenter(new THREE.Vector3());
          const t = { key, scene, size, min: box.min.clone(), center };
          if (!(size.x > 0 && size.y > 0 && size.z > 0)) throw new Error('빈 바운딩박스');
          templates.set(key, t);
          stats.loaded.push(key);
          const cbs = pending.get(key); pending.delete(key);
          if (cbs) for (const cb of [...cbs]) { try { cb(t); } catch (e) { console.warn('[glb] cb', key, e); } }
          resolve(t);
        } catch (e) {
          failed.add(key); stats.failed.push(key);
          console.warn('[glb] 처리 실패', key, e && e.message || e);
          resolve(null);
        }
      },
      undefined,
      (err) => {
        failed.add(key); stats.failed.push(key);
        console.warn('[glb] 로드 실패', key, err && err.message || err);
        resolve(null);
      },
    );
  });
  inflight.set(key, p);
  return p;
}

/* ================= 층 우선 로딩 (P0: WebGL 컨텍스트 안정성) =================
   모든 GLB 를 한꺼번에 받지 않고 "지금 서 있는 층"의 키를 먼저, 다른 층 키는 그 층에 들어갈 때
   이어서 받는다(층별 지연 로딩) → 한 세션에 동시에 올라가는 텍스처 메모리 피크를 낮춘다.
   registerGLBFloorMap(map) 의 key→floorId[] 에 없는 키(에스컬레이터 등 공용)는 항상 먼저 받는다. */
let _keyFloors = new Map();     // key -> Set<floorId>
export function registerGLBFloorMap(map) {
  _keyFloors = new Map();
  for (const [k, fs] of Object.entries(map || {})) {
    const set = new Set((fs || []).filter(Boolean));
    if (set.size) _keyFloors.set(k, set);
  }
  return _keyFloors.size;
}
/* 해당 층에서 필요한 키 + 공용 키(진열대 우선 → 상품 순, 레지스트리 순서 유지) */
export function glbFloorKeys(floorId) {
  const out = Object.keys(GLB).filter((k) => {
    const fs = _keyFloors.get(k);
    return !fs || !floorId || fs.has(floorId);
  });
  out.sort((a, b) => (GLB[b].fixture ? 1 : 0) - (GLB[a].fixture ? 1 : 0));
  return out;
}
export function glbFloorMapInfo() {
  const byKey = {}; const byFloor = {};
  for (const [k, s] of _keyFloors) { byKey[k] = [...s]; for (const f of s) (byFloor[f] = byFloor[f] || []).push(k); }
  return { mapped: _keyFloors.size, byFloor: Object.fromEntries(Object.entries(byFloor).map(([f, a]) => [f, a.length])), byKey };
}

/* 게임 진입 후 백그라운드 순차 로딩 — 진열대(우선) → 상품. 하나씩 받아 준비되는 대로 즉시 교체된다.
   preloadGLBs(keys) 로 원하는 키만 뒤에 덧붙일 수도 있다(예: 특정 층 진입 시). */
let _queue = [], _running = false, _preload = null;
export function preloadGLBs(keys) {
  const list = (keys && keys.length ? keys : [...FIXTURE_KEYS, ...PRODUCT_KEYS]);
  for (const k of list) if (GLB[k] && !_queue.includes(k) && !templates.has(k) && !failed.has(k)) _queue.push(k);
  if (!_running) {
    _running = true;
    _preload = (async () => {
      while (_queue.length) {
        const key = _queue.shift();
        try { await loadGLB(key); } catch (e) { /* warn inside */ }
        await new Promise((r) => setTimeout(r, 40));
      }
      _running = false;
      return stats;
    })();
  }
  return _preload;
}

/* ================= 인스턴스 생성 ================= */
/* 템플릿 clone — 지오메트리·재질·텍스처는 공유하고 노드/트랜스폼만 복제한다.
   반환: 바닥 y=0, x/z 중심, 목표 크기로 스케일된 Group. 템플릿이 아직 없으면 null. */
export function makeGLBInstance(key, opts = {}) {
  const t = templates.get(key);
  if (!t) return null;
  const obj = SkeletonUtils.clone(t.scene);
  const f = fitDims(t.size.x, t.size.y, t.size.z, opts.size, opts);
  obj.scale.set(f.kx, f.ky, f.kz);
  obj.position.set(-t.center.x * f.kx, -t.min.y * f.ky, -t.center.z * f.kz);
  const holder = new THREE.Group();
  holder.name = 'glb:' + key;
  holder.add(obj);
  const cast = !!opts.castShadow, receive = !!opts.receiveShadow;
  const maxTris = opts.shadowMaxTris === undefined ? 8000 : opts.shadowMaxTris;
  obj.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = cast;
    o.receiveShadow = receive;
    // 아주 무거운 장식 메시는 그림자 패스에서 제외(프레임 보호)
    if (cast && o.geometry) {
      const n = o.geometry.index ? o.geometry.index.count : (o.geometry.attributes.position ? o.geometry.attributes.position.count : 0);
      if (n / 3 > maxTris) o.castShadow = false;
    }
    // 상품 메시에 붙던 불필요한 이름표(재질 name)는 유지, transparent 정렬은 그대로 둔다
  });
  holder.userData.glb = { key, dims: f.dims.map((v) => +v.toFixed(4)), src: [t.size.x, t.size.y, t.size.z].map((v) => +v.toFixed(4)) };
  stats.instances++;
  return holder;
}

/* 부모 밑에 고정 장식(진열대·거울·행거 등)을 바로 마운트한다.
   · opts.position [x,y,z] · opts.yaw · opts.size [w,h,d] · opts.mode · opts.castShadow/receiveShadow
   · opts.onApplied(inst, holder) — GLB 가 실제로 붙은 순간에만 호출(기존 코드 메시 숨김 등)
   반환: placeholder Group (부모에 이미 추가됨) */
export function mountGLB(parent, key, opts = {}) {
  const holder = new THREE.Group();
  holder.name = 'glbMount:' + key;
  if (opts.position) {
    const p = opts.position;
    if (Array.isArray(p)) holder.position.set(p[0], p[1], p[2]); else holder.position.copy(p);
  }
  if (opts.yaw) holder.rotation.y = opts.yaw;
  parent.add(holder);
  const apply = () => {
    if (holder.userData.glbApplied) return true;
    const inst = makeGLBInstance(key, opts);
    if (!inst) return false;
    // inst 자체도 바닥 y=0 기준이므로 holder 위치가 곧 받침 높이
    holder.add(inst);
    holder.userData.glbApplied = true;
    try { if (opts.onApplied) opts.onApplied(inst, holder); } catch (e) { console.warn('[glb] onApplied', key, e); }
    return true;
  };
  if (!apply()) onGLB(key, () => { if (!holder.userData.glbApplied) apply(); });
  return holder;
}

/* 에스컬레이터 전용 배치 — 정규화 모델(x 폭 1.0 · y 디딤판 상승 1.0, 아래 착지판=0 · z 경사 ∈[-1,1], 꼭대기=-z)을
   게임 램프 규격에 맞춰 비균등 스케일(stretch)로 앉힌다.
   · opts: x1,x2(웰 폭) · z1(북·꼭대기), z2(남·아래) · yBottom(아래 착지판 윗면 월드 y) · rise(층간 상승)
   · 로드 전/실패 시엔 holder 만 있고 아무것도 그리지 않는다(호출한 쪽의 코드 메쉬가 폴백). */
export function mountEscalatorGLB(parent, key, opts = {}) {
  const holder = new THREE.Group();
  holder.name = 'glbEsc:' + key;
  parent.add(holder);
  const apply = () => {
    if (holder.userData.glbApplied) return true;
    const t = templates.get(key);
    if (!t) return false;
    const cx = (opts.x1 + opts.x2) / 2;
    const w = Math.abs(opts.x2 - opts.x1), run = Math.abs(opts.z2 - opts.z1), rise = opts.rise || 4.0;
    // z 경사 구간이 정규화 ±1(2단위)이므로 kz = run/2 → 경사 시작~끝이 정확히 z1..z2 에 닿는다.
    const ky = rise, kz = run / 2;
    const inst = makeGLBInstance(key, { size: [w, t.size.y * ky, t.size.z * kz], mode: 'stretch', castShadow: !!opts.castShadow, receiveShadow: opts.receiveShadow !== false });
    if (!inst) return false;
    // makeGLBInstance 는 min.y → 0 · x/z 중심 → 0 으로 맞추므로, 정규화 y=0(아래 착지판)이 yBottom 에 오도록 내린다.
    holder.position.set(cx, (opts.yBottom || 0) + t.min.y * ky, (opts.z1 + opts.z2) / 2);
    holder.add(inst);
    holder.userData.glbApplied = true;
    holder.userData.escalator = { w, run, rise, kx: w / t.size.x, ky, kz };
    try { if (opts.onApplied) opts.onApplied(inst, holder); } catch (e) { console.warn('[glb] onApplied', key, e); }
    return true;
  };
  if (!apply()) onGLB(key, () => { if (!holder.userData.glbApplied) apply(); });
  return holder;
}

/* 검수용 통계 */
export function glbInfo() {
  return {
    total: Object.keys(GLB).length,
    loaded: [...stats.loaded],
    failed: [...stats.failed],
    pending: [...pending.keys()].filter((k) => !templates.has(k)),
    inflight: [...inflight.keys()].filter((k) => !templates.has(k) && !failed.has(k)),
    instances: stats.instances,
    productSwaps: stats.productSwaps,
    texShrunk: stats.texShrunk,
    fixtureKeys: FIXTURE_KEYS,
    productKeys: PRODUCT_KEYS,
  };
}
export function noteProductSwap() { stats.productSwaps++; }

/* 상품용 — 루트 Group(기존 buildItemMesh 결과) 안을 GLB 인스턴스로 교체한다.
   로드 전/실패 시 기존 코드 메시가 그대로 남고, 로드되면 그때 한 번 갈아 끼운다. */
export function attachProductGLB(root, key, target, opts = {}) {
  const apply = () => {
    if (root.userData.glbApplied) return true;
    const inst = makeGLBInstance(key, { ...opts, size: target, castShadow: false, receiveShadow: false });
    if (!inst) return false;
    for (const c of [...root.children]) root.remove(c);
    root.add(inst);
    root.userData.glbApplied = true;
    root.userData.glbKey = key;
    noteProductSwap();
    return true;
  };
  if (apply()) return true;
  onGLB(key, () => { apply(); });
  return false;
}
