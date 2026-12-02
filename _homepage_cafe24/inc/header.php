<?php
/**
 * inc/header.php — 공통 헤더 (그누보드5 제거, standalone)
 * $page_title, $meta_desc 를 include 전에 설정하면 자동 반영
 */
// ── 189회차: HTTPS 강제 + 정식 도메인 강제 ──────────────────────────────────
// ★실측(188회차)★ 이 헤더를 쓰는 doc/experience.php는 HTTPS 강제가 아예
//   없었다 — finqai.php·trial.php·consult.php·download.php는 180회차부터
//   이미 있는데 이 파일만 빠져 있었다(이름·전화번호를 받는 폼인데 평문
//   전송 가능). 카페24 기본 도메인(alphakai.cafe24.com)에서도 같은 파일이
//   그대로 열리는데, 그 도메인은 api.krai.co.kr CORS가 막혀 있다(운영
//   설정, 이 레인 범위 밖) — 정식 도메인으로 같이 돌려보낸다.
// ★무한루프 없음★ 다른 네 페이지와 같은 방식으로 진단 파일로 먼저 확인한
//   조건(정식 도메인+https 인 요청은 조건에 안 걸림).
if (($_SERVER['HTTPS'] ?? '') !== 'on' || ($_SERVER['HTTP_HOST'] ?? '') !== 'xn--ai-ro2im86dohhp4oltbovl.com') {
    header('Location: https://xn--ai-ro2im86dohhp4oltbovl.com' . ($_SERVER['REQUEST_URI'] ?? '/'), true, 301);
    exit;
}
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('X-XSS-Protection: 1; mode=block');
header('Referrer-Policy: strict-origin-when-cross-origin');

$site_name  = '한국AI투자센터';
$page_title = $page_title ?? '알파시스템 AI 시스템 트레이딩';
$meta_desc  = $meta_desc  ?? '하루 5분, 회원이 직접 설정하는 AI 시스템 트레이딩. 알파시스템으로 체계적인 주식 투자를 시작하세요.';
$og_url     = (isset($_SERVER['HTTPS']) ? 'https' : 'http') . '://' . ($_SERVER['HTTP_HOST'] ?? '') . ($_SERVER['REQUEST_URI'] ?? '/');
// 190회차: finqai.php·trial.php·consult.php·download.php와 같은 이유 — 이
// 헤더를 쓰는 페이지(doc/experience.php 등)엔 canonical 링크가 아예 없었다.
// 위쪽 리다이렉트(189회차)를 지난 뒤라 호스트는 이미 정식 도메인 확정이라,
// 쿼리스트링만 떼면 된다(검색엔진에 추적 파라미터 붙은 주소를 "진짜"로
// 알리지 않기 위함 — 표준 관행).
$canonical_url = 'https://xn--ai-ro2im86dohhp4oltbovl.com' . strtok($_SERVER['REQUEST_URI'] ?? '/', '?');
?>
<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title><?= htmlspecialchars($page_title) ?> | <?= $site_name ?></title>
  <meta name="description" content="<?= htmlspecialchars($meta_desc) ?>">
  <meta name="robots" content="index, follow">
  <link rel="canonical" href="<?= htmlspecialchars($canonical_url) ?>">

  <!-- Open Graph -->
  <meta property="og:type"        content="website">
  <meta property="og:title"       content="<?= htmlspecialchars($page_title) ?> | <?= $site_name ?>">
  <meta property="og:description" content="<?= htmlspecialchars($meta_desc) ?>">
  <meta property="og:url"         content="<?= htmlspecialchars($og_url) ?>">
  <meta property="og:image"       content="/images/og-default.jpg">
  <meta property="og:locale"      content="ko_KR">

  <!-- Twitter Card -->
  <meta name="twitter:card"        content="summary_large_image">
  <meta name="twitter:title"       content="<?= htmlspecialchars($page_title) ?>">
  <meta name="twitter:description" content="<?= htmlspecialchars($meta_desc) ?>">

  <!-- 파비콘 -->
  <link rel="icon" href="/images/favicon.ico" type="image/x-icon">
  <link rel="apple-touch-icon" href="/images/apple-touch-icon.png">

  <!-- Google Fonts -->
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;600;700;800&display=swap" rel="stylesheet">

  <!-- CSS — 커스텀 standalone 홈페이지 전용 병합본(공유 그누보드 CSS와 충돌 방지) -->
  <link rel="stylesheet" href="/css/homepage.css?v=20260715">
</head>
<body>

<!-- ── 사이트 헤더 ── -->
<header class="site-header">
  <div class="header-inner">

    <a href="/" class="logo" aria-label="홈으로">
      <span class="logo-badge">ALPHA</span>
      <span><?= $site_name ?></span>
    </a>

    <nav class="site-nav noscript-fallback" id="site-nav" aria-label="메인 메뉴">
      <a href="/">홈</a>
      <a href="/doc/alpha.php">ALPHA 소개</a>
      <a href="/doc/experience.php">무료체험</a>
      <a href="/doc/consultant.php">컨설턴트</a>
      <a href="/download.php">앱 다운로드</a>
      <a href="/finqai.php" style="color:#e94560;font-weight:800">🆕 핀큐AI 바로가기</a>
      <a href="/trial.php" class="nav-cta">7일 무료체험</a>
    </nav>

    <!-- 모바일 햄버거 -->
    <button class="hamburger" id="hamburger" aria-label="메뉴 열기" aria-expanded="false" aria-controls="site-nav">
      <span></span><span></span><span></span>
    </button>

    <!-- 192회차: finqai.php가 171회차에 고친 것과 같은 결함 — 768px 이하에서
         .site-nav는 기본 display:none이고 .open(JS 전용)으로만 보인다.
         자바스크립트가 꺼진 채 좁은 화면으로 오면 메뉴 전체(7일 무료체험
         CTA 포함)에 닿을 길이 0개였다. 새 마크업 0줄(위 nav에 클래스 하나만
         얹었다) — 자바스크립트가 있으면 <noscript> 내용 자체가 렌더되지
         않아 기존 동작에 영향 0. -->
    <noscript><style>@media(max-width:768px){.site-nav.noscript-fallback{display:flex!important}}</style></noscript>

  </div>
</header>

<script>
(function(){
  var btn = document.getElementById('hamburger');
  var nav = document.getElementById('site-nav');
  if(btn && nav){
    /* 191회차: finqai.php(184회차)가 겪은 것과 같은 결함 — 이 메뉴는 연 뒤에
       Esc로 닫는 길이 0개였다(184회차보다도 더 기본형: 메뉴 안 링크를 눌러도
       닫히지 않았다). 마우스 없이(키보드·스크린리더) 쓰는 손님은 다시 햄버거
       버튼을 정확히 눌러야만 닫혔다. 닫을 때 포커스를 버튼으로 되돌린다. */
    function closeMenu(returnFocus){
      nav.classList.remove('open');
      btn.setAttribute('aria-expanded', 'false');
      if (returnFocus) btn.focus();
    }
    btn.addEventListener('click', function(){
      var open = nav.classList.toggle('open');
      btn.setAttribute('aria-expanded', open);
    });
    nav.querySelectorAll('a').forEach(function(a){
      a.addEventListener('click', function(){ closeMenu(false); });
    });
    document.addEventListener('keydown', function(e){
      if (e.key === 'Escape' && nav.classList.contains('open')) closeMenu(true);
    });
  }
})();
</script>
