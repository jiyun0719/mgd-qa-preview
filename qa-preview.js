/* MGD-012 QA 프리뷰 전용 보조 스크립트 (게임 로직과 무관)
 *  - 버전: bdd8b89 (feat/integration-mgd008-mgd009)
 *  - 저장소 분리: 모든 게임 저장 키는 'mgd_preview_bdd8b89_' 접두사만 사용한다.
 *    (GitHub Pages 프로젝트 페이지는 jiyun0719.github.io 원본을 공유하므로,
 *     라이브 게임 저장 키와는 접두사로 완전히 분리되며 이 스크립트는 접두사가 붙은 키만 지운다.)
 *  - 초기화: 상단 🧹 버튼 클릭 또는 URL 뒤에 ?reset=1 을 붙여 접속.
 */
(function () {
  'use strict';
  var PREVIEW_VERSION = 'bdd8b89';
  var PREVIEW_PREFIX = 'mgd_preview_bdd8b89_';

  function clearPreviewStorage() {
    var removed = { local: 0, session: 0 };
    try {
      var lkeys = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(PREVIEW_PREFIX) === 0) lkeys.push(k);
      }
      for (var a = 0; a < lkeys.length; a++) {
        localStorage.removeItem(lkeys[a]);
        removed.local++;
      }
    } catch (e) {}
    try {
      var skeys = [];
      for (var j = 0; j < sessionStorage.length; j++) {
        var sk = sessionStorage.key(j);
        if (sk && sk.indexOf(PREVIEW_PREFIX) === 0) skeys.push(sk);
      }
      for (var b = 0; b < skeys.length; b++) {
        sessionStorage.removeItem(skeys[b]);
        removed.session++;
      }
      // sessionStorage 는 이 탭 전용이므로 남은 세션 값도 함께 정리한다.
      sessionStorage.clear();
    } catch (e) {}
    return removed;
  }

  function cleanUrl() {
    try {
      var u = new URL(location.href);
      u.searchParams.delete('reset');
      return u.pathname + (u.search || '') + (u.hash || '');
    } catch (e) {
      return location.pathname;
    }
  }

  var hasResetParam = false;
  try {
    hasResetParam = new URLSearchParams(location.search).get('reset') === '1';
  } catch (e) {}
  if (hasResetParam) {
    clearPreviewStorage();
    try { history.replaceState(null, '', cleanUrl()); } catch (e) {}
  }

  function doReset() {
    clearPreviewStorage();
    try { location.replace(cleanUrl()); } catch (e) { location.reload(); }
  }

  window.__QA_PREVIEW__ = {
    version: PREVIEW_VERSION,
    prefix: PREVIEW_PREFIX,
    reset: doReset,
    clear: clearPreviewStorage
  };

  function mountBar() {
    if (document.getElementById('qaPreviewBar')) return;
    var style = document.createElement('style');
    style.id = 'qaPreviewStyle';
    style.textContent = [
      '#qaPreviewBar{position:fixed;left:12px;bottom:12px;z-index:100000;',
      'display:flex;align-items:center;gap:6px;padding:3px 5px 3px 10px;max-width:calc(100vw - 24px);',
      'background:rgba(16,13,10,0.9);border:1px solid rgba(201,164,92,0.75);border-radius:999px;',
      'box-shadow:0 4px 16px rgba(0,0,0,0.4);color:#f6ecda;font:500 11px/1.35 Pretendard,"Malgun Gothic",sans-serif;',
      'letter-spacing:0;white-space:nowrap;pointer-events:none;user-select:none;}',
      '#qaPreviewBar .qa-pb-ver code{font:600 11px/1 ui-monospace,Menlo,Consolas,monospace;color:#ffd88a;}',
      '#qaPreviewBar .qa-pb-sep{color:#c9a45c;}',
      '#qaPreviewBar .qa-pb-note{color:#d9c6a3;}',
      '#qaPreviewBar button{flex:none;cursor:pointer;pointer-events:auto;border:1px solid rgba(201,164,92,0.85);border-radius:999px;',
      'padding:3px 8px;background:#2a2116;color:#f6ecda;font:600 11px/1.2 Pretendard,"Malgun Gothic",sans-serif;white-space:nowrap;}',
      '#qaPreviewBar button:hover{background:#3a2e1e;border-color:#ffd88a;}',
      '@media (max-width:720px){#qaPreviewBar{left:8px;right:8px;bottom:82px;max-width:none;justify-content:center;gap:5px;padding:3px 4px 3px 8px;font-size:10px;}',
      '#qaPreviewBar .qa-pb-note{display:none;}#qaPreviewBar button{font-size:10px;padding:3px 7px;}}'
    ].join('');
    document.head.appendChild(style);
    var bar = document.createElement('div');
    bar.id = 'qaPreviewBar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'MGD-012 QA 프리뷰 환경 안내');
    bar.setAttribute('data-version', PREVIEW_VERSION);
    bar.innerHTML = '<span class="qa-pb-badge">🧪 QA 프리뷰</span>' +
      '<span class="qa-pb-sep">·</span>' +
      '<span class="qa-pb-ver"><code>' + PREVIEW_VERSION + '</code></span>' +
      '<span class="qa-pb-sep">·</span>' +
      '<span class="qa-pb-note">테스트 저장소 분리됨</span>' +
      '<button id="qaResetBtn" type="button" title="이 프리뷰의 테스트 저장 데이터(접두사 ' + PREVIEW_PREFIX + ')만 비우고 새로고침합니다">🧹 테스트 데이터 초기화</button>';
    document.body.appendChild(bar);
    var btn = document.getElementById('qaResetBtn');
    if (btn) {
      btn.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
      btn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); doReset(); });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountBar);
  else mountBar();
})();
