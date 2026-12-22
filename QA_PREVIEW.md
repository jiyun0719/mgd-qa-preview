# MGD-012 실플레이 QA 프리뷰 (08fc141)

- **프리뷰 주소**: https://jiyun0719.github.io/mgd-qa-preview/
- **기준 버전**: `feat/integration-mgd008-mgd009` @ `08fc141` (`08fc141f3540967d5809fefd494aa04251280311`, 2026-12-22) — MGD-012 FB-012-FIX-01 공용 `returnUnits` 호출자 원자성 보완 반영
- **용도**: MGD-012(뮤즈 전체 실플레이 QA) 전용. 실제 라이브 게임(`https://jiyun0719.github.io/jiyomi/dept-store-3d-demo/`)과 `jiyun0719/jiyomi` `main` 브랜치는 변경하지 않았습니다.
- **최종 승인·라이브 배포 아님**: 이 프리뷰는 QA 테스트 환경이며 게임 최종 승인이나 라이브 배포가 아닙니다.

## 테스트 저장 데이터 분리

- 이 저장소는 라이브 게임 저장소(`jiyun0719/jiyomi`)와 완전히 별도인 공개 저장소(`jiyun0719/mgd-qa-preview`, GitHub Pages 무료)입니다.
- GitHub Pages 프로젝트 페이지는 `https://jiyun0719.github.io` 원본을 공유하므로, 저장 데이터는 **코드 내 키 접두사**로 완전히 분리했습니다.
  - 프리뷰 게임이 쓰는 모든 키(localStorage 저장·백업·직전본·거래 메타·설정, sessionStorage 폰트 리로드, 초대코드 등)는 `mgd_preview_08fc141_` 접두사가 붙습니다.
  - 라이브 게임의 저장 키(`grand-dept-save-v1` 등)는 프리뷰가 읽지도 쓰지도 않습니다.
  - 이전 프리뷰 버전(`4d6233c`·`a0a8a8d`·`bdd8b89`)의 접두사 키(`mgd_preview_4d6233c_`·`mgd_preview_a0a8a8d_`·`mgd_preview_bdd8b89_`)는 이 버전이 읽지 않습니다.
- 프리뷰의 초기화 기능은 `mgd_preview_08fc141_` 접두사가 붙은 키만 지우므로, 같은 브라우저에서 라이브 게임을 함께 플레이해도 라이브 세이브는 지워지지 않습니다.

## 테스트 데이터 초기화

1. 화면 왼쪽 아래 배지 `🧪 QA 프리뷰 · 08fc141 · 테스트 저장소 분리됨` 옆의 **`🧹 테스트 데이터 초기화`** 버튼 클릭 → localStorage·sessionStorage 중 **`mgd_preview_08fc141_` 접두사가 붙은 키만** 비우고 새로고침(접두사 없는 다른 키는 보존).
2. 또는 주소 뒤에 `?reset=1`을 붙여 접속: `https://jiyun0719.github.io/mgd-qa-preview/?reset=1` → 같은 초기화 후 주소에서 `reset=1`을 제거하고 정상 로드.

## 수정 이력

- **2026-12-22 `08fc141` 반영**: 게임 파일을 `feat/integration-mgd008-mgd009` `08fc141` 로 갱신했습니다(MGD-012 FB-012-FIX-01 공용 `returnUnits` 호출자 원자성 보완 — `returnItemUnit`의 UID 마킹·`dayReturns`를 물리 반환+원장 확정 후로 이동하고 실패 시 매대 추가·UID 마킹 원복, `returnBasket`·`returnShopliftTaken`은 성공 항목만 1회 제거해 실패 항목·나머지 보존, `applySave` `load_unpaid`도 동일 롤백. `a8f9388`의 `returnUnits` 원자 계약·직원 fallback 원장 1회·중복 0, `4d6233c`의 `setCarry` 정리 예외 분리, `a0a8a8d`의 FIX2·`1eaf285` `del_m_01` 제거·`b2dca82` P1·P2 포함). 프리뷰 저장 키 접두사도 `mgd_preview_08fc141_` 로 올렸습니다(이전 `4d6233c` 프리뷰 저장과 분리).
- **2026-12-22 `4d6233c` 반영**: 게임 파일을 `feat/integration-mgd008-mgd009` `4d6233c` 로 갱신했습니다(MGD-012 FB-012-FIX-01 경계 보완 — `stockerReturnCarried` 반환 확정 후 `setCarry(null)` 정리 예외에도 원장·실재고 12 보존, 소지 상태만 해제하고 해고 계속 진행, 12+12=24 중복 방지. `a0a8a8d`의 FIX2·`1eaf285` `del_m_01` 제거·`b2dca82` P1·P2 포함). 프리뷰 저장 키 접두사도 `mgd_preview_4d6233c_` 로 올렸습니다(이전 `a0a8a8d` 프리뷰 저장과 분리).
- **2026-12-21 `a0a8a8d` 반영**: 게임 파일을 `feat/integration-mgd008-mgd009` `a0a8a8d` 로 갱신했습니다(MGD-012 FIX2 — 대기열 공간 부족 중복 배정 차단 `queueHasSpace`, `fireStaff` 재고 반환 실패 시 해고 중단/보존, 해고 안내 `오늘 마감 정산부터`, `1eaf285`의 정문 광장 `del_m_01` 상주 NPC 제거, `b2dca82`의 P1·P2 수정 포함).
- **2026-12-21 P1 수정 (`v2`)**: `qa-preview.js` `clearPreviewStorage()`에서 `sessionStorage.clear()`를 제거하고 localStorage·sessionStorage 모두 접두사가 붙은 키만 삭제하도록 변경했습니다. (이전 버전은 초기화 시 같은 출처의 접두사 없는 sessionStorage 키까지 삭제했습니다.)
- 검증: `qa-preview.test.mjs`(Node 모의 저장소 단위 테스트) + 배포 URL Playwright 실접속(HTTP 200, 콘솔·페이지 오류 0, 비접두사 local/session 키 보존, 접두사 키 삭제 — 버튼·`?reset=1` 둘 다).

## 08fc141에서 바뀐 것 (4d6233c 대비)

- `js/game.js`: FB-012-FIX-01 공용 `returnUnits` 호출자 원자성 보완 2커밋분(`a8f9388`·`08fc141`) 반영 — `returnUnits` 물리 추가+원장 1회 원자 계약, 실패 시 부스/overflow 완전 롤백·예외 전파, `stockerReturnCarried` 대체 부스/overflow fallback의 중복 원장 제거, `returnItemUnit` UID 마킹·통계 후기록+롤백, `returnBasket`·`returnShopliftTaken` 성공 항목만 제거, `applySave` `load_unpaid` 동일 롤백. `4d6233c` 원본과 접두사 외 동일.
- `js/economy.js`, `js/game.js`: 저장 키 문자열 리터럴 12곳에 `mgd_preview_08fc141_` 접두사 부여 (위 분리 목적).
- `index.html`: 프리뷰 메타 태그 2개(`mgd-preview-version=08fc141`, `mgd-preview-storage-prefix=mgd_preview_08fc141_`) + `qa-preview.js` 로드 추가.
- `qa-preview.js`: 프리뷰 배지·초기화 버튼·`?reset=1` 처리 전용 보조 스크립트(게임 로직 미개입) — 버전·접두사만 `08fc141` / `mgd_preview_08fc141_`로 갱신.
- `qa-preview.test.mjs`: 테스트 접두사 `mgd_preview_08fc141_`로 갱신.
- 그 외 파일(3D 자산·vendor·fonts·README·나머지 js)은 `08fc141` 원본과 동일합니다. (단위 테스트 폴더 `tests/`, `qa_lab.py`, `__pycache__`는 정적 배포에서 제외)
