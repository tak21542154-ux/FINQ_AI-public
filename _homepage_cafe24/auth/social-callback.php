<?php
/**
 * auth/social-callback.php — 소셜 로그인(카카오·네이버·구글) 완료 뒤 도착하는 자리
 *
 * ── 왜 생겼나 (2026-11-02) ──────────────────────────────────────────────────
 * 백엔드 `social_auth.py` 는 로그인 성공 뒤 `FRONTEND_CALLBACK_URL#access_token=…
 * &refresh_token=…&user_id=…` 로 돌려보내는데, 그 주소가 서버 설정에 **아예
 * 비어 있어서(placeholder)** 모든 소셜 로그인이 "콜백 주소 미설정"으로 503 이었다
 * (실측 — 카카오·네이버·구글 셋 다 같은 사유로 막혀 있었다). 그 설정값이 가리킬
 * 실제 페이지가 저장소에 **0곳**이었다 — 그래서 값만 넣어도 받을 곳이 없었다.
 * 이 파일이 그 "받을 곳"이다.
 *
 * ── 토큰은 프래그먼트(#)에 있다 ──────────────────────────────────────────────
 * 프래그먼트는 서버로 전송되지 않는다(Referer·access 로그에도 안 남음) — 그래서
 * 이 파일은 서버 쪽에서 토큰을 볼 수도, 저장할 수도 없다. 전부 브라우저 JS가
 * `location.hash` 를 읽어서 처리한다.
 *
 * ── 이 페이지가 «하지 않는» 것(§178 — 지어내지 않는다) ───────────────────────
 * 소셜 로그인은 계정을 만들고 로그인만 시킨다(`social_auth.py` 의
 * `_get_or_create_user` — 이름·이메일·계좌(Account)만 보장). **무료체험
 * 신청(`/api/v1/trial/register`)은 이름·이메일·전화번호·증권사를 따로 받는
 * 별도 절차**이고, 소셜 로그인만으로는 그 정보가 없다. 그래서 이 페이지는
 * "체험이 시작됐습니다"라고 말하지 않는다 — "로그인됐습니다. 체험 신청(연락처
 * 등록)은 이어서 해주세요"라고만 말한다.
 *
 * ── 토큰을 어디에도 남기지 않는다 ────────────────────────────────────────────
 * localStorage/sessionStorage 에도 저장하지 않는다. 이 도메인에는 그 토큰을
 * 쓸 웹앱이 없고(웹 트레이딩은 별도 호스팅 전), 안 쓰는 값을 남겨 두는 것은
 * 보안감사(2026-11-02)가 지적한 "안 읽는 자리에 평문 자격증명을 남긴다" 패턴과
 * 같은 종류다. 화면에 뜨는 즉시 주소창 해시도 지운다(history.replaceState).
 */
if (($_SERVER['HTTPS'] ?? '') !== 'on' || ($_SERVER['HTTP_HOST'] ?? '') !== 'xn--ai-ro2im86dohhp4oltbovl.com') {
    // ★프래그먼트는 리다이렉트에도 살아남는다★ Location 에 #이 없으면 브라우저가
    //   원래 요청의 프래그먼트를 그대로 들고 간다(표준 동작) — 토큰이 끊기지 않는다.
    header('Location: https://xn--ai-ro2im86dohhp4oltbovl.com' . $_SERVER['REQUEST_URI'], true, 301);
    exit;
}
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('X-XSS-Protection: 1; mode=block');
header('Referrer-Policy: strict-origin-when-cross-origin');
?>
<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>로그인 완료 | 핀큐AI</title>
  <!-- 토큰이 실릴 수 있는 주소라 검색엔진·캐시에 안 잡히게 한다. -->
  <meta name="robots" content="noindex, nofollow">
  <link rel="canonical" href="https://xn--ai-ro2im86dohhp4oltbovl.com/auth/social-callback.php">
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%23e94560'/%3E%3Ctext x='16' y='23' font-size='21' text-anchor='middle' fill='white' font-family='Georgia,serif' font-style='italic' font-weight='bold'%3E%CE%B1%3C/text%3E%3C/svg%3E">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/css/alpha-custom.css?v=20261102a">
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #1a1a2e; word-break: keep-all; overflow-wrap: break-word; }
    .cb-icon { font-size: 40px; text-align: center; margin-bottom: 10px; }
    .cb-msg { text-align: center; font-size: .95rem; color: #e2e8f0; margin-bottom: 6px; line-height: 1.6; }
    .cb-sub { text-align: center; font-size: .82rem; color: #8888aa; margin-bottom: 22px; line-height: 1.7; }
    .cb-actions { display: flex; flex-direction: column; gap: 10px; }
    .cb-skeleton { opacity: .55; }
  </style>
</head>
<body>

<div class="alpha-page">
  <div class="alpha-container" style="max-width:420px">

    <div class="alpha-page-title">
      <a href="/finqai.php" class="alpha-back-home">← 핀큐AI 홈으로</a>
      <h1 id="cbTitle">확인하는 중…</h1>
      <div class="alpha-accent-line"></div>
    </div>

    <div class="alpha-card">
      <div class="cb-icon" id="cbIcon">⏳</div>
      <p class="cb-msg" id="cbMsg">로그인 결과를 확인하고 있습니다…</p>
      <p class="cb-sub" id="cbSub"></p>

      <div class="cb-actions" id="cbActions" style="display:none"></div>
    </div>

  </div>
</div>

<script>
/* ★서버는 이 토큰을 모른다★ 전부 location.hash(프래그먼트) — 클라이언트 JS에만 보인다.
   읽은 즉시 화면을 갱신하고, 주소창에서는 지운다(history.replaceState) — 뒤로가기나
   주소 복사로 남의 화면에 토큰이 노출되는 것을 막는다. */
(function () {
  var API_BASE = 'https://api.krai.co.kr';

  var titleEl = document.getElementById('cbTitle');
  var iconEl = document.getElementById('cbIcon');
  var msgEl = document.getElementById('cbMsg');
  var subEl = document.getElementById('cbSub');
  var actionsEl = document.getElementById('cbActions');

  function showActions(buttons) {
    actionsEl.innerHTML = '';
    buttons.forEach(function (b) {
      var a = document.createElement('a');
      a.href = b.href;
      a.className = 'alpha-btn ' + (b.cls || 'alpha-btn-secondary');
      a.style.width = '100%';
      a.style.display = 'flex';
      a.textContent = b.label;
      actionsEl.appendChild(a);
    });
    actionsEl.style.display = 'flex';
  }

  function showFailure() {
    titleEl.textContent = '로그인 정보를 찾을 수 없습니다';
    iconEl.textContent = '⚠️';
    msgEl.textContent = '이 화면은 소셜 로그인 뒤에만 정상적으로 열립니다.';
    subEl.textContent = '카카오·네이버·구글 로그인 버튼으로 다시 시도해 주세요.';
    showActions([
      { href: '/trial.php', label: '무료체험 신청으로 돌아가기', cls: 'alpha-btn-primary' },
    ]);
  }

  // ── 해시 파싱 ──────────────────────────────────────────────────────────────
  var hash = (location.hash || '').replace(/^#/, '');
  if (!hash) { showFailure(); return; }

  var params = {};
  hash.split('&').forEach(function (pair) {
    var i = pair.indexOf('=');
    if (i < 0) return;
    try {
      params[decodeURIComponent(pair.slice(0, i))] = decodeURIComponent(pair.slice(i + 1));
    } catch (e) { /* 깨진 조각은 무시 — 아래서 못 찾은 것으로 처리 */ }
  });

  // ★주소창에서 즉시 지운다★ 토큰을 읽었든 못 읽었든, 해시는 더 이상 필요 없다.
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* 무시 */ }

  if (params.social_error) {
    titleEl.textContent = '소셜 로그인을 진행할 수 없습니다';
    iconEl.textContent = '⚠️';
    msgEl.textContent = params.social_error;
    subEl.textContent = '직접 입력으로 신청을 이어가실 수 있습니다.';
    showActions([
      { href: '/trial.php', label: '직접 입력으로 계속하기', cls: 'alpha-btn-primary' },
    ]);
    return;
  }

  var accessToken = params.access_token;
  if (!accessToken) { showFailure(); return; }

  // ── 성공 — /api/auth/me 로 이름만 확인(값 저장은 안 함, 1회성 조회) ─────────
  titleEl.textContent = '로그인됐습니다';
  iconEl.textContent = '✅';
  msgEl.textContent = '소셜 계정으로 로그인됐습니다.';
  subEl.innerHTML =
    '무료체험(7일)은 연락처 등록이 아직 필요합니다 — 아래에서 이어서 진행해 주세요.' +
    '<br>이미 핀큐AI 앱이 있다면 같은 소셜 계정으로 앱에서도 로그인됩니다.';
  showActions([
    { href: '/trial.php', label: '무료체험 신청 이어서 하기', cls: 'alpha-btn-primary' },
    { href: '/download.php', label: '핀큐AI 다운로드', cls: 'alpha-btn-secondary' },
  ]);

  fetch(API_BASE + '/api/auth/me', {
    headers: { Authorization: 'Bearer ' + accessToken },
  })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (me) {
      var name = me && (me.username || me.full_name);
      if (name) msgEl.textContent = '안녕하세요, ' + name + '님 — 로그인됐습니다.';
    })
    .catch(function () { /* 이름을 못 가져와도 로그인 자체는 이미 끝났다 — 무시 */ });

  // 토큰 변수는 여기서 더 쓰지 않는다 — 어디에도 저장하지 않는다(위 머리말 참고).
})();
</script>

<!-- 방문 트래킹 비콘 (유입경로·UTM 수집) — 토큰은 절대 안 보냄, 페이지 조회만. -->
<script src="/js/finq-track.js?v=20261102a"></script>
</body>
</html>
