<?php
/**
 * consult.php — 1:1 상담 신청 페이지
 * 스팸봇 차단: Honeypot + 시간검증 + 전화번호 정규식 + IP 제한 + reCAPTCHA v3
 */
// include_once('./_common.php');

// ── HTTPS 강제 + 보안 헤더 (2026-09-07 실측 발견, trial.php와 같은 회차) ──────
// ★.htaccess의 보안 설정이 통째로 죽어 있었다★ 실제 서버는 nginx라(실측:
//   Server: nginx) Apache 전용인 .htaccess를 읽지 않는다 - 이름·전화번호를
//   입력하는 이 페이지가 http://(평문)로도 그대로 열렸다. 진단 스크립트로
//   `$_SERVER['HTTPS']`가 https/http를 정확히 가르는 것을 확인한 뒤 넣었다.
// ── 189회차: finqai.php와 같은 이유·같은 회차 — 카페24 기본 도메인
//   (alphakai.cafe24.com)도 이 파일을 그대로 서빙하는데, 그 도메인에서는
//   api.krai.co.kr CORS가 막혀 있다(운영 설정, 이 레인 범위 밖). 이름·
//   전화번호를 받는 신청 폼이 그 깨진 도메인에서 열리는 것을 막는다.
if (($_SERVER['HTTPS'] ?? '') !== 'on' || ($_SERVER['HTTP_HOST'] ?? '') !== 'xn--ai-ro2im86dohhp4oltbovl.com') {
    header('Location: https://xn--ai-ro2im86dohhp4oltbovl.com' . $_SERVER['REQUEST_URI'], true, 301);
    exit;
}
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('X-XSS-Protection: 1; mode=block');
header('Referrer-Policy: strict-origin-when-cross-origin');

$recaptcha_site_key   = getenv('RECAPTCHA_SITE_KEY')   ?: '';
$recaptcha_secret_key = getenv('RECAPTCHA_SECRET_KEY') ?: '';
$use_recaptcha = !empty($recaptcha_site_key) && !empty($recaptcha_secret_key);

function alpha_consult_check_ip(string $ip, int $max = 3, int $window = 300): bool {
    $dir  = sys_get_temp_dir() . '/alpha_ip_limit';
    if (!is_dir($dir)) mkdir($dir, 0700, true);
    $file = $dir . '/c_' . md5($ip) . '.json';
    $now  = time();
    $data = file_exists($file) ? (json_decode(file_get_contents($file), true) ?: []) : [];
    $data = array_values(array_filter($data, function ($t) use ($now, $window) { return ($now - $t) < $window; }));
    if (count($data) >= $max) return false;
    $data[] = $now;
    file_put_contents($file, json_encode($data), LOCK_EX);
    return true;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    header('Content-Type: application/json; charset=utf-8');

    if (!empty($_POST['website_url'])) {
        http_response_code(400); echo json_encode(['ok' => false, 'message' => 'Bot detected.']); exit;
    }
    $form_loaded = (int)($_POST['_form_loaded'] ?? 0);
    if ($form_loaded > 0 && (time() - $form_loaded) < 3) {
        http_response_code(400); echo json_encode(['ok' => false, 'message' => '잠시 후 다시 시도해주세요.']); exit;
    }
    $client_ip = trim(explode(',', $_SERVER['HTTP_X_FORWARDED_FOR'] ?? $_SERVER['REMOTE_ADDR'] ?? '')[0]);
    if (!alpha_consult_check_ip($client_ip)) {
        http_response_code(429); echo json_encode(['ok' => false, 'message' => '잠시 후 다시 시도해주세요. (요청 한도 초과)']); exit;
    }
    $phone = trim($_POST['phone'] ?? '');
    if (!preg_match('/^010-\d{4}-\d{4}$/', $phone)) {
        http_response_code(422); echo json_encode(['ok' => false, 'message' => '전화번호 형식이 올바르지 않습니다. (예: 010-1234-5678)']); exit;
    }
    if ($use_recaptcha) {
        $token = $_POST['recaptcha_token'] ?? '';
        $resp  = file_get_contents('https://www.google.com/recaptcha/api/siteverify?secret=' . urlencode($recaptcha_secret_key) . '&response=' . urlencode($token));
        $j     = $resp ? json_decode($resp, true) : [];
        if (empty($j['success']) || ($j['score'] ?? 0) < 0.5) {
            http_response_code(400); echo json_encode(['ok' => false, 'message' => '보안 인증 실패. 다시 시도해주세요.']); exit;
        }
    }
    echo json_encode(['ok' => true, 'message' => 'validated']);
    exit;
}
?>
<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>1:1 상담 신청 | 한국AI투자센터 알파시스템</title>
  <meta name="description" content="알파시스템 전문 상담사와 1:1 상담을 신청하세요. 영업일 기준 24시간 내 연락드립니다.">
  <!-- 190회차: trial.php와 같은 이유·같은 회차 -->
  <link rel="canonical" href="https://xn--ai-ro2im86dohhp4oltbovl.com/consult.php">

  <!-- finqai.php와 같은 이유(favicon과 같은 회차) - 카카오톡·문자로 공유하면
       미리보기 카드가 텅 비어 뜬다. 같은 브랜드 이미지 재사용, 새 자산 없음. -->
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="핀큐AI">
  <meta property="og:title" content="1:1 상담 신청 | 핀큐AI">
  <meta property="og:description" content="알파시스템 전문 상담사와 1:1 상담을 신청하세요. 영업일 기준 24시간 내 연락드립니다.">
  <meta property="og:url" content="https://xn--ai-ro2im86dohhp4oltbovl.com/consult.php">
  <meta property="og:image" content="https://xn--ai-ro2im86dohhp4oltbovl.com/images/og-finqai.jpg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="핀큐AI — 규칙을 정하면, 나머지는 핀큐AI가">
  <meta property="og:locale" content="ko_KR">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="1:1 상담 신청 | 핀큐AI">
  <meta name="twitter:description" content="알파시스템 전문 상담사와 1:1 상담을 신청하세요. 영업일 기준 24시간 내 연락드립니다.">
  <meta name="twitter:image" content="https://xn--ai-ro2im86dohhp4oltbovl.com/images/og-finqai.jpg">

  <!-- finqai.php와 같은 이유(같은 회차, trial.php 참고) - 개인정보를 입력하는
       화면인데 브라우저 탭 브랜드 표시가 없었다. 같은 인라인 SVG 그대로. -->
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%23e94560'/%3E%3Ctext x='16' y='23' font-size='21' text-anchor='middle' fill='white' font-family='Georgia,serif' font-style='italic' font-weight='bold'%3E%CE%B1%3C/text%3E%3C/svg%3E">

  <!-- Google Analytics(GA4) — 2026-09-06 회장님 속성 생성·측정ID 발급, 유입·전환 분석용 추가 -->
  <link rel="preconnect" href="https://www.googletagmanager.com">
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-PN5L0N0RPV"></script>
  <script>
    var dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('js', new Date());
    gtag('config', 'G-PN5L0N0RPV');
  </script>

  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;600;700&display=swap" rel="stylesheet">
  <!-- 182회차: trial.php와 같은 이유 — 캐시 버스팅 버전 문자열 추가 -->
  <link rel="stylesheet" href="/css/alpha-custom.css?v=20260911a">
  <?php if ($use_recaptcha): ?>
  <script src="https://www.google.com/recaptcha/api.js?render=<?= htmlspecialchars($recaptcha_site_key) ?>"></script>
  <?php endif; ?>

  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #1a1a2e; word-break: keep-all; overflow-wrap: break-word; }

    .contact-methods {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
      justify-content: center;
      margin-top: 16px;
    }

    .contact-method {
      background: rgba(255,255,255,.05);
      border: 1px solid rgba(255,255,255,.1);
      border-radius: 20px;
      padding: 6px 16px;
      font-size: .82rem;
      color: #e8e8f0;
    }

    /* 칸 아래 한 줄 — trial.php 와 같은 꼴. 붉은 «오류»색(#e94560)이 아니라
       노랑(#ffd970)이다: 막는 것이 아니라 미리 알리는 것이기 때문이다. */
    .field-hint      { margin: 4px 0 0; font-size: .78rem; line-height: 1.65; color: #8888aa; }
    .field-hint.warn { color: #ffd970; }

    .char-count {
      text-align: right;
      font-size: .78rem;
      color: #8888aa;
      margin-top: 4px;
    }

    .char-count.near-limit { color: #f5a623; }
    .char-count.at-limit   { color: #e94560; }

    .category-chips {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 16px;
    }

    .chip {
      padding: 6px 14px;
      border-radius: 20px;
      border: 1px solid rgba(255,255,255,.15);
      font-size: .82rem;
      color: #8888aa;
      cursor: pointer;
      transition: all .2s;
      background: transparent;
      font-family: inherit;
    }

    .chip.selected,
    .chip:hover {
      border-color: #e94560;
      color: #e94560;
      background: rgba(233,69,96,.1);
    }
  </style>
</head>
<body>

<div class="alpha-page">
  <div class="alpha-container">

    <!-- 타이틀 -->
    <div class="alpha-page-title">
      <!-- 182회차: trial.php와 같은 이유·같은 회차 — 이 페이지는 홈으로
           돌아가는 링크가 0개였다. -->
      <a href="/finqai.php" class="alpha-back-home">← 핀큐AI 홈으로</a>
      <h1>💬 1:1 상담 신청</h1>
      <p class="subtitle">전문 상담사가 직접 연락드립니다. 영업일 기준 24시간 내 응대.</p>
      <div class="alpha-accent-line"></div>

      <div class="contact-methods">
        <!-- 2026-10-18 토니 지시: 대표번호를 전부 치웠다 — 전화 상담 채널이
             실제로 없는데 뱃지로 있다고 말하면 §178 위반이라 이 뱃지를 뺐다. -->
        <span class="contact-method">💬 카카오톡</span>
        <span class="contact-method">📧 이메일</span>
        <span class="contact-method">📱 문자 안내</span>
      </div>
    </div>

    <div class="alpha-card">
      <!-- 164회차: trial.php와 같은 이유 — 이 신청서도 자바스크립트가 fetch로
           보낸다(action 속성 없음). 꺼져 있으면 있는 그대로 미리 알린다. -->
      <noscript>
        <div style="background:rgba(233,69,96,.08);border:1px solid rgba(233,69,96,.3);border-radius:14px;padding:16px 18px;margin-bottom:18px;font-size:13.5px;color:#e8e8f0;line-height:1.7">
          이 신청서는 자바스크립트가 필요합니다. 브라우저 설정에서 자바스크립트를 켜신 뒤 다시 열어 주세요 — 꺼진 채로는 버튼을 눌러도 신청이 접수되지 않습니다.
        </div>
      </noscript>
      <form id="alpha-consult-form" class="alpha-form" novalidate>
        <!-- Honeypot -->
        <input type="text" name="website_url" style="display:none" tabindex="-1" autocomplete="off">
        <!-- 폼 로드 시간 -->
        <input type="hidden" name="_form_loaded" id="_consult_form_loaded" value="">

        <!-- 문의 유형 -->
        <div class="form-group">
          <label>문의 유형</label>
          <div class="category-chips" id="category-chips">
            <button type="button" class="chip selected" data-value="trial">무료체험</button>
            <button type="button" class="chip" data-value="pricing">요금 안내</button>
            <!-- 148회차: 내일(2026-09-07)부터 실사용자가 결제를 시작한다 — "요금 안내"는
                 결제 전 문의이고, 결제 후 문제(청구·환불·영수증 등)를 물어볼 자리가 없었다.
                 백엔드(consult.py:22)의 category 는 자유 문자열이라 새 값을 더해도
                 기존 값·라우팅을 건드리지 않는다(추가 전용). -->
            <button type="button" class="chip" data-value="billing">결제 문의</button>
            <button type="button" class="chip" data-value="technical">기술 지원</button>
            <button type="button" class="chip" data-value="broker">증권사 연동</button>
            <button type="button" class="chip" data-value="other">기타</button>
          </div>
          <input type="hidden" id="consult-category" name="category" value="trial">
        </div>

        <div class="form-group">
          <label for="consult-name">이름 <span class="required">*</span></label>
          <input
            type="text"
            id="consult-name"
            name="name"
            placeholder="홍길동"
            maxlength="30"
            autocomplete="name"
            required>
        </div>

        <div class="form-group">
          <label for="consult-phone">연락처 <span class="required">*</span></label>
          <input
            type="tel"
            id="consult-phone"
            name="phone"
            placeholder="010-0000-0000"
            maxlength="15"
            autocomplete="tel"
            data-phone-notice="consult-phone-notice"
            data-phone-format
            required>
          <!-- 186회차: 여기도 [신청] 을 눌러야 첫 칸이 틀렸다는 말을 들었다.
               이 줄은 치는 중에 `js/alpha-trial.js` 의 `phoneFieldNotice()` 가
               채운다(그 파일의 `init()` 은 무료체험 폼이 없으면 조용히 빠진다 —
               규칙 사본을 늘리지 않으려고 그 한 벌을 불러 쓴다). 막지는 않는다:
               버튼은 그대로 열려 있고, 걸러 내는 판정은 아래 제출 검사와
               서버 `enforce_phone()` 그대로다. -->
          <p id="consult-phone-notice" class="field-hint" style="display:none" aria-live="polite"></p>
        </div>

        <div class="form-group">
          <label for="consult-message">문의 내용 <span class="required">*</span></label>
          <textarea
            id="consult-message"
            name="message"
            placeholder="궁금하신 내용을 자세히 적어주세요. 빠르고 정확한 답변을 드리겠습니다."
            maxlength="1000"
            rows="5"
            required></textarea>
          <div class="char-count" id="msg-char-count">0 / 1000</div>
        </div>

        <!-- 159회차: 이 신청서는 이름·연락처·문의 내용을 실제로 백엔드에 전송하는데,
             페이지 어디에도 개인정보처리방침을 알리는 곳이 없었다(grep 0건) —
             finqai.php 꼬리말·trial.php 동의칸은 이미 있는데 이 페이지만 빠졌다.
             새 필수 동의칸을 만들지는 않는다(제출 흐름·검증을 바꾸는 더 큰 결정이라
             한 회차에서 함부로 하지 않는다) — 대신 finqai.php 꼬리말이 쓰는 것과
             같은 진짜 경로로 안내만 덧붙인다(145회차가 확인한 실제 존재 페이지). -->
        <p style="text-align:center;font-size:.76rem;color:#8888aa;margin:0 0 10px;line-height:1.6">
          신청 시 입력하신 정보는 상담 답변을 위해서만 쓰입니다 —
          <a href="/bbs/content.php?co_id=privacy" target="_blank" style="color:#8888aa;text-decoration:underline">개인정보처리방침</a> 참고
        </p>

        <button type="submit" id="consult-submit-btn" class="alpha-btn alpha-btn-primary">
          상담 신청하기 →
        </button>

        <!-- 알림 영역 -->
        <div id="consult-alert" class="alpha-alert" role="alert"></div>

      </form>
    </div>

    <!-- 2026-10-18 토니 지시: 대표번호(1833-2018) 삭제, 고객센터 채널은
         네이버 톡톡·상담 신청서로 일원화. -->
    <div style="text-align:center;margin-top:16px;font-size:.82rem;color:#8888aa;line-height:1.9;">
      지금 바로 연락하고 싶으시면 →
      <a href="https://talk.naver.com/ct/w4p219" target="_blank" rel="noopener"
         style="color:#e8e8f0;font-weight:700;text-decoration:none;border-bottom:1px solid #4a4a6a;">
        💬 네이버 톡톡</a>으로 문의해주세요
      <br><span style="font-size:.92em;">상담 신청서를 남기시면 <b style="color:#c9c9dd;">영업일 기준 24시간 안에</b> 연락드립니다.</span>
    </div>

  </div>
</div>

<!-- 방문 트래킹 비콘 (유입경로·UTM 수집) -->
<script src="/js/finq-track.js?v=20260906a"></script>

<!-- 186회차: 전화번호 «칸 아래 한 줄» 한 벌만 쓰려고 부른다. 이 파일의
     무료체험 제출 경로(`init()`)는 `#alpha-trial-form` 이 없는 이 페이지에서
     조용히 빠진다 — 아래 인라인 스크립트의 제출·하이픈·422 표시를 건드리지 않는다. -->
<script src="/js/alpha-trial.js?v=20260911e"></script>

<script>
(function () {
  'use strict';

  // 폼 로드 시간 기록
  var _loadedEl = document.getElementById('_consult_form_loaded');
  if (_loadedEl) _loadedEl.value = Math.floor(Date.now() / 1000);

  var API_ENDPOINT = 'https://api.krai.co.kr/api/v1/consult/submit';

  /* ── 카테고리 칩 ── */
  var chips     = document.querySelectorAll('#category-chips .chip');
  var catInput  = document.getElementById('consult-category');
  var msgArea   = document.getElementById('consult-message');

  /* 153회차: 문의 유형을 골라도 아래 칸은 항상 같은 문구("궁금하신 내용을
     자세히...")였다 — 특히 「결제 문의」는 결제일·금액·주문번호가 있어야
     빨리 확인되는데, 그걸 미리 알려 주는 곳이 없었다. 이미 입력한 글자를
     지우지 않는다(placeholder 는 값이 비어 있을 때만 화면에 보인다 —
     안전하게 바꿔도 사용자가 쓰던 내용은 그대로다). 표에 없는 유형(trial·
     other)은 기존 문구 그대로 둔다(추가 전용). */
  var MSG_HINT = {
    pricing:   '관심 있으신 요금제나 궁금하신 가격을 적어주세요.',
    billing:   '결제일·금액·주문번호(있으시면)를 함께 적어주시면 더 빠르게 확인해드립니다.',
    technical: '어떤 화면에서 어떤 문제가 있었는지 최대한 자세히 적어주세요.',
    broker:    '확인하고 싶은 증권사·거래소 이름을 적어주세요.'
  };
  var msgDefaultPlaceholder = msgArea.placeholder;

  chips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      chips.forEach(function (c) { c.classList.remove('selected'); });
      this.classList.add('selected');
      catInput.value = this.dataset.value;
      msgArea.placeholder = MSG_HINT[this.dataset.value] || msgDefaultPlaceholder;
    });
  });

  /* ── 글자 수 카운터 ── */
  var charCnt  = document.getElementById('msg-char-count');

  msgArea.addEventListener('input', function () {
    var len = this.value.length;
    charCnt.textContent = len + ' / 1000';
    charCnt.className = 'char-count' +
      (len >= 1000 ? ' at-limit' : len >= 800 ? ' near-limit' : '');
  });

  /* -- 랜딩에서 들고 온 질문을 다시 치게 하지 않는다 -----------------------
     핀큐AI 랜딩의 「내 증권사, 되나요?」 에서 목록에 없는 이름이 나오면
     /consult.php?cat=broker&ask=<이름> 으로 온다. 문의 유형과 내용을 미리 채워 두고,
     ★고쳐 쓸 수 있게★ 둔다(자동 제출은 하지 않는다). 이미 쓰던 글이 있으면 건드리지 않는다. */
  (function prefillFromQuery() {
    function qp(k) {
      var m = new RegExp('[?&]' + k + '=([^&]*)').exec(location.search || '');
      if (!m) return '';
      try { return decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch (e) { return ''; }
    }
    var cat = qp('cat').replace(/[^a-z]/g, '');
    var ask = qp('ask').replace(/[<>"'\\]/g, '').trim().slice(0, 40);
    /* 요금표에서 온 사람은 «어느 요금제» 를, 규칙 빌더를 거친 사람은 «무엇을 만들어 봤는지» 를
       들고 온다. 상담사가 «무엇을 보고 오셨는지» 를 처음부터 다시 묻지 않게 한다. */
    function qs(k, n) { return qp(k).replace(/[<>"'\\]/g, '').trim().slice(0, n); }
    var plan = qs('plan', 20), rule = qs('rule', 80), asset = qs('asset', 20), item = qs('item', 30);
    var live = qp('live').replace(/[^01]/g, '');
    if (!cat && plan) cat = 'pricing';
    if (cat) {
      chips.forEach(function (c) {
        if (c.dataset && c.dataset.value === cat) {
          chips.forEach(function (x) { x.classList.remove('selected'); });
          c.classList.add('selected');
          catInput.value = cat;
          /* 153회차: 링크로 미리 고른 유형도 손으로 클릭했을 때와 같은 안내를 본다 */
          msgArea.placeholder = MSG_HINT[cat] || msgDefaultPlaceholder;
        }
      });
    }
    var lines = [], ctx = [];
    if (plan) lines.push('「' + plan + '」 요금제를 문의드립니다.');
    /* 체험 신청 화면의 「이 자산군은 체험 중 실계좌로 연결되지 않습니다」 에서 온 사람.
       자산군 이름만 덜렁 남기지 않고 **무엇을 묻는지**를 문장으로 연다.
       (이름 뒤에 조사를 붙이지 않는다 — 어떤 이름이 와도 어색해지지 않게.) */
    if (live === '1' && asset) {
      lines.push('체험이 끝난 뒤 「' + asset + '」 실계좌 연동을 문의드립니다. 가능한 요금제를 안내해 주세요.');
    }
    if (ask) lines.push('「' + ask + '」 연동을 문의드립니다. 지원 예정이 있는지 알려 주세요.');
    /* live 문장이 이미 자산군을 말했으면 괄호에서 또 말하지 않는다 */
    if (asset && live !== '1') ctx.push('자산군 ' + asset);
    if (item) ctx.push('확인해 본 종목 ' + item);
    if (rule) ctx.push('만들어 본 규칙 ' + rule);
    if (ctx.length) lines.push('(핀큐AI 화면에서 ' + ctx.join(' · ') + ')');
    if (lines.length && msgArea && !msgArea.value) {
      msgArea.value = lines.join('\n');
      charCnt.textContent = msgArea.value.length + ' / 1000';
    }
  }());

  /* ── 전화번호 포맷 ──
     ★192회차: 인라인 사본을 지우고 칸의 `data-phone-format` 표식으로
     `js/alpha-trial.js` 의 `initPhoneFormatters()` 에 맡겼다. 같은 규칙이 또
     갈라지지 않고, 그 한 벌에만 있던 둘을 이 폼도 받는다 —
     ㉩ 값이 안 바뀌면 칸에 다시 넣지 않는다(가운데를 고치던 커서가 끝으로
     튀지 않는다) ㉰ `blur` 에서도 고친다(자동완성으로 채워져 `input` 을 못
     받는 브라우저가 있다). ★표식과 인라인은 둘 중 하나만★ — 둘 다 있으면
     한 칸에서 핸들러 둘이 같이 돌고, 둘 다 없으면 하이픈이 아예 안 붙는다. */

  /* ── 알림 ── */
  var alertEl = document.getElementById('consult-alert');
  function showAlert(type, msg) {
    alertEl.className = 'alpha-alert alpha-alert-' + type + ' show';
    alertEl.innerHTML = (type === 'success' ? '✅ ' : '⚠️ ') + msg;
    alertEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /* ── 제출 ── */
  var form = document.getElementById('alpha-consult-form');
  var btn  = document.getElementById('consult-submit-btn');

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    alertEl.className = 'alpha-alert';

    var data = {
      category: catInput.value,
      name:     form.querySelector('[name="name"]').value.trim(),
      phone:    form.querySelector('[name="phone"]').value.trim(),
      message:  form.querySelector('[name="message"]').value.trim(),
    };

    /* 첫 유입 UTM/세션 병합 (가입·문의 귀속용) */
    try {
      if (typeof window.finqFirstTouch === 'function') {
        var ft = window.finqFirstTouch();
        data.utm_source   = ft.utm_source;
        data.utm_medium   = ft.utm_medium;
        data.utm_campaign = ft.utm_campaign;
        data.referrer     = ft.referrer;
        data.session_id   = ft.session_id;
      }
    } catch (e) { /* 무시 */ }

    /* 허니팟 - 사람은 볼 수 없는 칸(위 히든 입력). 값이 있을 때만 실어 보내고,
       봇인지 아닌지는 서버가 정한다(브라우저에서 판정하면 봇이 코드를 읽고 우회한다). */
    try {
      var _hpEl = form.querySelector('[name="website_url"]');
      var _hp = _hpEl ? String(_hpEl.value || '').trim() : '';
      if (_hp) data.website_url = _hp;
    } catch (e) { /* 무시 */ }

    /* ── 너무 빠른 제출 감지(최소 방어선, 172회차) ──────────────────────────
       trial.php의 알파-트라이얼.js에 같은 회차에 넣은 것과 같은 방어다.
       consult.php 맨 위 PHP POST 핸들러의 "폼을 연 지 3초 안 제출은 막는다"
       로직(_form_loaded)이 실제 신청(이 fetch)에서는 안 거쳐서 죽어 있었다
       (honeypot·IP 횟수제한도 같은 PHP 블록 안에서 같이 죽어 있음 - BACKLOG
       기록, 서버 쪽 조치 필요). 자바스크립트를 실행하지 않는 스팸은 못
       막는다 - 페이지를 열자마자 제출되는 가장 단순한 자동 제출만 거른다. */
    var _loaded = parseInt((_loadedEl && _loadedEl.value) || '', 10);
    if (_loaded && (Math.floor(Date.now() / 1000) - _loaded) < 2) {
      showAlert('error', '잠시 후 다시 시도해주세요.');
      return;
    }
    /* ★서버도 같은 값을 봐야 뜻이 있다(BACKLOG P00 조각 ④)★ 위 판정은
       자바스크립트를 실행하는 제출만 거른다 — API 주소를 바로 두드리는 요청은
       이 블록을 건너뛴다. 그 요청까지 막으려면 이 칸이 payload 에 실려야
       한다(`lead_spam_guard.enforce_submit_timing`). 값이 없으면 안 싣는다. */
    if (_loaded) data.form_loaded = _loaded;

    /* 유효성 검사 */
    if (data.name.length < 2)   { showAlert('error', '이름을 2자 이상 입력해주세요.'); return; }
    if (!/^010-\d{4}-\d{4}$/.test(data.phone)) {
      showAlert('error', '전화번호 형식이 올바르지 않습니다. (예: 010-1234-5678)'); return;
    }
    if (data.message.length < 10) { showAlert('error', '문의 내용을 10자 이상 입력해주세요.'); return; }

    btn.disabled    = true;
    btn.textContent = '⏳ 전송 중...';

    fetch(API_ENDPOINT, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body:    JSON.stringify(data),
    })
      .then(function (res) { return res.json().then(function (b) { return { ok: res.ok, body: b }; }); })
      .then(function (r) {
        btn.disabled    = false;
        btn.textContent = '상담 신청하기 →';
        if (r.ok) {
          showAlert('success', '상담 신청이 완료되었습니다! 담당자가 곧 연락드리겠습니다. 📞');
          /* trial.php와 같은 이유(같은 회차) - GA4엔 page_view만 잡히고 실제 전환은
             안 잡히고 있었다. 개인정보는 절대 안 싣는다 - 신청이 있었다는 사실만. */
          try { if (typeof gtag === 'function') gtag('event', 'generate_lead', { event_category: 'consult_signup' }); } catch (e) {}
          form.reset();
          catInput.value = 'trial';
          chips.forEach(function (c) { c.classList.remove('selected'); });
          chips[0].classList.add('selected');
          charCnt.textContent = '0 / 1000';
        } else {
          /* 182회차: trial.php의 alpha-trial.js에 같은 회차 같은 이유로 넣은 것과
             같은 고침 — FastAPI HTTPException은 `detail` 필드로 오는데(curl 실측
             확인) 여기는 `message`만 읽어 consult.py:95·97 같은 구체적 안내가
             한 번도 뜨지 않고 매번 "서버 오류"로 뭉개졌다. 422 배열은 그대로
             보여주면 더 나쁘니 문자열일 때만 쓴다. */
          var _detail = r.body && r.body.detail;
          var _msg = (typeof _detail === 'string' && _detail) ? _detail
            : (r.body && typeof r.body.message === 'string' && r.body.message) ? r.body.message
            : '서버 오류가 발생했습니다. 다시 시도해주세요.';
          showAlert('error', _msg);
        }
      })
      .catch(function () {
        btn.disabled    = false;
        btn.textContent = '상담 신청하기 →';
        /* 개발 환경 fallback */
        if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
          showAlert('success', '[DEV] 상담 신청 성공 시뮬레이션 ✅ (API 미연결)');
          form.reset();
        } else {
          showAlert('error', '네트워크 오류가 발생했습니다. 인터넷 연결을 확인해주세요.');
        }
      });
  });
}());
</script>

</body>
</html>
