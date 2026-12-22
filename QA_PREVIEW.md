# MGD-006 1F A안 1~4단계 QA 프리뷰 (1bf41ad)

- **프리뷰 주소**: https://jiyun0719.github.io/mgd-qa-preview/
- **기준 버전**: `feat/mgd006-1f-stage` @ `1bf41ad` (`1bf41adbc657558c26a9c98815574f10486976f1`, 부모 `08fc141`, 2026-12-22) — MGD-006 1F A안 v2 1~4단계 확장 로컬 구현
- **용도**: MGD-006 1F A안 1~4단계 확장 테스트 전용. 실제 라이브 게임(`https://jiyun0719.github.io/jiyomi/dept-store-3d-demo/`)과 `jiyun0719/jiyomi` `main` 브랜치는 변경하지 않았습니다.
- **최종 승인·라이브 배포 아님**: 이 프리뷰는 QA 테스트 환경이며 게임 최종 승인이나 라이브 배포가 아닙니다.

## 1bf41ad에서 바뀐 것 (08fc141 대비)

- `js/layout.js`: `F1_STAGES`(1~4단계, 비용 0 / 10,000 / 15,000 / 10,000 = 35,000원 잠정), `F1_STAGE_ZONES`(55.45 / 62.07 / 70.06 / 47.46 = **4단계 전체 235.04㎡**), `F1_STAGE_BARRIERS` 16(두께 0.08m, 1단계 가림막 12 + 3단계 가림막 4), `F1_STAGE_FURNITURE` 16(본체·접근·직원 띠), `f1StageAt`·`f1StageGate`·`resolveF1SaveState` 추가.
- `js/store.js`: `buildF1Stage` — 가림막(프로스트 패널+황동 레일·양면 안내 시트)과 단계 가구를 기존 프리미티브로만 렌더(신규 GLB·모델 0), 본체 AABB 콜라이더. `W.applyF1Stage`(단계 전환·철거 애니메이션)·`W.f1StageInfo`.
- `js/pathfind.js`: `NavWorld.l0Gate` — 1F 잠긴 단계 구역 통행 불가(`inRegion`).
- `js/game.js`: `G.f1Stage`/`G.f1Legacy` 단일 권위, `G.zones.fashion`은 4단계에서 파생(이중 권위 없음), `buyF1Stage`(고유 txId·사전 검증·`spendCash` 1회·실패 시 롤백), `buyExpansion('fashion'/'f1'/'f1:N')` 위임, `applySave` 구세이브 이관(`fashion=true` → 4단계 무상 인정, `fashion=false` → starter 권리 보존), `saveGame` `f1Stage`·`f1Legacy` 선택 필드, 태블릿 확장 1~4단계 카드, 1F 도면 단계 표시, 잠금 경계 안내, QA 훅(`f1Stage`/`f1Buy`/`f1Point`/`invSnapshot`).
- `tests/mgd006_f1stage_unit_test.mjs`: 단위·시나리오 25검증(정적 배포에는 미포함).
- **참고(범위 구분)**: 1F A안의 계산대 F·가구는 **공간·가구만 구현**이며 **POS·대기열·직원 기능은 아직 연동되지 않았습니다**. 3단계 조명은 시각 확인 대상입니다. 단계 비용(총 35,000원)은 잠정입니다.
- **보존**: `bo_lum`(ID·진열 29칸·창고 6칸·brand lumiere)·`bo_atelier`·기존 고정물·2F/B1 개방 조건(`fashion`)·후반 확장비·3F 정책·SAVE_VERSION 2 무변경. `products.js`·`economy.js` 무변경.

## 테스트 저장 데이터 분리

- 이 저장소는 라이브 게임 저장소(`jiyun0719/jiyomi`)와 완전히 별도인 공개 저장소(`jiyun0719/mgd-qa-preview`, GitHub Pages 무료)입니다.
- GitHub Pages 프로젝트 페이지는 `https://jiyun0719.github.io` 원본을 공유하므로, 저장 데이터는 **코드 내 키 접두사**로 완전히 분리했습니다.
  - 프리뷰 게임이 쓰는 모든 키(localStorage 저장·백업·직전본·거래 메타·설정, sessionStorage 폰트 리로드, 초대코드 등)는 `mgd_preview_1bf41ad_` 접두사가 붙습니다.
  - 라이브 게임의 저장 키(`grand-dept-save-v1` 등)는 프리뷰가 읽지도 쓰지도 않습니다.
  - 이전 프리뷰 버전(`08fc141`·`4d6233c`·`a0a8a8d`·`bdd8b89`)의 접두사 키(`mgd_preview_08fc141_`·`mgd_preview_4d6233c_`·`mgd_preview_a0a8a8d_`·`mgd_preview_bdd8b89_`)는 이 버전이 읽지 않습니다.
- 프리뷰의 초기화 기능은 `mgd_preview_1bf41ad_` 접두사가 붙은 키만 지우므로, 같은 브라우저에서 라이브 게임을 함께 플레이해도 라이브 세이브는 지워지지 않습니다.

## 테스트 데이터 초기화

1. 화면 왼쪽 아래 배지 `🧪 QA 프리뷰 · 1bf41ad · 테스트 저장소 분리됨` 옆의 **`🧹 테스트 데이터 초기화`** 버튼 클릭 → localStorage·sessionStorage 중 **`mgd_preview_1bf41ad_` 접두사가 붙은 키만** 비우고 새로고침(접두사 없는 다른 키는 보존).
2. 또는 주소 뒤에 `?reset=1`을 붙여 접속: `https://jiyun0719.github.io/mgd-qa-preview/?reset=1` → 같은 초기화 후 주소에서 `reset=1`을 제거하고 정상 로드.

## 수정 이력

- **2026-12-22 `1bf41ad` 반영**: 게임 파일을 `feat/mgd006-1f-stage` `1bf41ad`(부모 `08fc141`)로 갱신했습니다 — MGD-006 1F A안 v2 1~4단계 확장(단계 권위·가림막 16·가구 16·동선 게이트·구세이브 이관). 프리뷰 저장 키 접두사도 `mgd_preview_1bf41ad_` 로 올렸습니다(이전 `08fc141` 프리뷰 저장과 분리).
- **2026-12-22 `08fc141` 반영**: MGD-012 FB-012-FIX-01 공용 `returnUnits` 호출자 원자성 보완.
- **2026-12-22 `4d6233c` 반영**: FB-012-FIX-01 경계 보완(`stockerReturnCarried` 반환 확정 후 `setCarry(null)` 예외에도 원장·실재고 12 보존).
- **2026-12-21 `a0a8a8d` 반영**: MGD-012 FIX2(대기열 공간 부족 중복 배정 차단 `queueHasSpace`, `fireStaff` 재고 반환 실패 시 해고 중단/보존, `del_m_01` 상주 NPC 제거, P1·P2 수정).
- **2026-12-21 P1 수정 (`v2`)**: `qa-preview.js` `clearPreviewStorage()`에서 `sessionStorage.clear()`를 제거하고 localStorage·sessionStorage 모두 접두사가 붙은 키만 삭제하도록 변경했습니다.
- 검증: `qa-preview.test.mjs`(Node 모의 저장소 단위 테스트 9/9) + 배포 URL Playwright 실접속(HTTP 200, 콘솔·페이지 오류 0, 비접두사 local/session 키 보존, 접두사 키 삭제 — 버튼·`?reset=1` 둘 다).
