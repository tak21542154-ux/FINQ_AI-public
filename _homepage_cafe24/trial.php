<?php
/**
 * trial.php — 무료체험 신청 페이지 (Self-contained)
 * 스팸봇 차단: Honeypot + 시간검증 + 전화번호 정규식 + IP 제한 + reCAPTCHA v3
 *
 * 2026-05-10: 그누보드 _common.php / common.php 의존성 완전 제거.
 * trial.php 는 그누보드 함수 (sql_*, $member 등) 사용 안 함 → 독립 실행.
 */

// ── HTTPS 강제 + 보안 헤더 (2026-09-07 실측 발견) ────────────────────────────
// ★.htaccess의 보안 설정이 통째로 죽어 있었다★ 이 파일 바로 옆 .htaccess에
//   HTTPS 리다이렉트·X-Frame-Options 등이 이미 적혀 있는데, 실제 서버는
//   Apache가 아니라 nginx다(`curl -I` 실측: Server: nginx) — .htaccess는
//   Apache 전용이라 nginx는 그 파일을 아예 읽지 않는다. 그래서 이름·전화번호를
//   입력하는 이 페이지가 http://(암호화 안 됨)로도 그대로 열렸다(실측:
//   http:// 로 진짜 페이지 본문이 200으로 그대로 나옴 - 평문 전송).
// ★리다이렉트 무한루프를 만들지 않는다★ 배포 전 진단 스크립트로 실제
//   `$_SERVER['HTTPS']`가 https는 'on', http는 미설정으로 정확히 갈리는 것을
//   확인한 뒤에만 넣었다(추측 아님).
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

// ── reCAPTCHA v3 설정 (사이트 키 없으면 비활성) ──────────────────────────────
$recaptcha_site_key   = getenv('RECAPTCHA_SITE_KEY')   ?: '';
$recaptcha_secret_key = getenv('RECAPTCHA_SECRET_KEY') ?: '';
$use_recaptcha = !empty($recaptcha_site_key) && !empty($recaptcha_secret_key);

// ── IP 제한 (파일 기반 단순 구현) ────────────────────────────────────────────
function alpha_check_ip_limit(string $ip, int $max = 3, int $window = 300): bool {
    $dir  = sys_get_temp_dir() . '/alpha_ip_limit';
    if (!is_dir($dir)) mkdir($dir, 0700, true);
    $file = $dir . '/' . md5($ip) . '.json';
    $now  = time();

    $data = [];
    if (file_exists($file)) {
        $data = json_decode(file_get_contents($file), true) ?: [];
    }
    // 윈도우 밖 항목 제거
    $data = array_filter($data, function ($t) use ($now, $window) { return ($now - $t) < $window; });
    $data = array_values($data);

    if (count($data) >= $max) return false; // 차단

    $data[] = $now;
    file_put_contents($file, json_encode($data), LOCK_EX);
    return true;
}

// ── reCAPTCHA v3 검증 ─────────────────────────────────────────────────────
function alpha_verify_recaptcha(string $token, string $secret): bool {
    $resp = file_get_contents(
        'https://www.google.com/recaptcha/api/siteverify?secret=' . urlencode($secret) . '&response=' . urlencode($token)
    );
    if (!$resp) return false;
    $json = json_decode($resp, true);
    return !empty($json['success']) && ($json['score'] ?? 0) >= 0.5;
}

// ── POST 처리 (서버측 검증) ──────────────────────────────────────────────────
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    header('Content-Type: application/json; charset=utf-8');

    // 1) Honeypot
    if (!empty($_POST['website_url'])) {
        http_response_code(400);
        echo json_encode(['ok' => false, 'message' => 'Bot detected.']);
        exit;
    }

    // 2) 시간 기반 검증 (3초 이내 = 봇)
    $form_loaded = (int)($_POST['_form_loaded'] ?? 0);
    if ($form_loaded > 0 && (time() - $form_loaded) < 3) {
        http_response_code(400);
        echo json_encode(['ok' => false, 'message' => '잠시 후 다시 시도해주세요.']);
        exit;
    }

    // 3) IP 제한
    $client_ip = $_SERVER['HTTP_X_FORWARDED_FOR'] ?? $_SERVER['REMOTE_ADDR'] ?? '';
    $client_ip = trim(explode(',', $client_ip)[0]);
    if (!alpha_check_ip_limit($client_ip)) {
        http_response_code(429);
        echo json_encode(['ok' => false, 'message' => '잠시 후 다시 시도해주세요. (요청 한도 초과)']);
        exit;
    }

    // 4) 전화번호 정규식 (010-XXXX-XXXX)
    $phone = trim($_POST['phone'] ?? '');
    if (!preg_match('/^010-\d{4}-\d{4}$/', $phone)) {
        http_response_code(422);
        echo json_encode(['ok' => false, 'message' => '전화번호 형식이 올바르지 않습니다. (예: 010-1234-5678)']);
        exit;
    }

    // 5) reCAPTCHA v3 (키 있을 때만)
    if ($use_recaptcha) {
        $recaptcha_token = $_POST['recaptcha_token'] ?? '';
        if (!alpha_verify_recaptcha($recaptcha_token, $recaptcha_secret_key)) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'message' => '보안 인증에 실패했습니다. 다시 시도해주세요.']);
            exit;
        }
    }

    // ── 백엔드 API 프록시 (선택 사항: PHP가 직접 API 호출) ──
    // 필요 시 curl로 /api/v1/trial/register 호출
    // 현재는 프론트엔드 JS가 직접 API 호출하므로 여기서는 검증만
    echo json_encode(['ok' => true, 'message' => 'validated']);
    exit;
}
?>
<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>무료체험 신청 | 한국AI투자센터 알파시스템</title>
  <meta name="description" content="알파시스템 AI 시스템 트레이딩 무료체험을 신청하세요. 7일 무료, 카드 등록 불필요.">
  <!-- 190회차: finqai.php는 이미 쓰는데 이 페이지엔 없었다 — 189회차가 카페24
       기본 도메인을 정식 도메인으로 리다이렉트하기 시작했지만, 검색엔진에
       "이 주소가 진짜다"라고 직접 알려 두면 중복 콘텐츠 판정을 한 겹 더
       막는다(표준 관행, finqai.php와 같은 방식 — 쿼리스트링 없는 고정 주소). -->
  <link rel="canonical" href="https://xn--ai-ro2im86dohhp4oltbovl.com/trial.php">

  <!-- ★finqai.php엔 있는데 이 페이지엔 없었다(favicon과 같은 회차, 같은 이유)★
       카카오톡·문자로 이 신청서 링크를 공유하면 미리보기 카드가 텅 비어
       뜬다 - 제목·설명·이미지가 하나도 없어서다. finqai.php가 이미 쓰는
       브랜드 이미지(images/og-finqai.jpg, 실측 200 확인)를 그대로 재사용
       하고, 제목·설명만 이 페이지 것으로 채운다 - 새 이미지 자산 없음. -->
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="핀큐AI">
  <meta property="og:title" content="무료체험 신청 | 핀큐AI">
  <meta property="og:description" content="알파시스템 AI 시스템 트레이딩 무료체험을 신청하세요. 7일 무료, 카드 등록 불필요.">
  <meta property="og:url" content="https://xn--ai-ro2im86dohhp4oltbovl.com/trial.php">
  <meta property="og:image" content="https://xn--ai-ro2im86dohhp4oltbovl.com/images/og-finqai.jpg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="핀큐AI — 규칙을 정하면, 나머지는 핀큐AI가">
  <meta property="og:locale" content="ko_KR">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="무료체험 신청 | 핀큐AI">
  <meta name="twitter:description" content="알파시스템 AI 시스템 트레이딩 무료체험을 신청하세요. 7일 무료, 카드 등록 불필요.">
  <meta name="twitter:image" content="https://xn--ai-ro2im86dohhp4oltbovl.com/images/og-finqai.jpg">

  <!-- ★finqai.php엔 있는데 이 페이지엔 없었다★ 개인정보(이름·전화번호)를 입력하는
       바로 그 화면인데 브라우저 탭엔 아무 브랜드 표시가 없었다 - 신청서를 열어 둔
       탭이 여러 개일 때 어느 게 핀큐AI인지 구분도 안 됐다. finqai.php와 같은
       인라인 SVG(외부 파일 요청 0건, 새 이미지 자산 없음)를 그대로 옮긴다. -->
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

  <!-- Google Fonts -->
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;600;700&display=swap" rel="stylesheet">
  <?php if ($use_recaptcha): ?>
  <script src="https://www.google.com/recaptcha/api.js?render=<?= htmlspecialchars($recaptcha_site_key) ?>"></script>
  <?php endif; ?>

  <!-- 알파 커스텀 CSS -->
  <!-- 182회차: 이 파일은 캐시 제어 헤더가 없어(ETag만) 방금 고친 내용이
       기존 방문자의 캐시에 얼마간 남을 수 있다 — 174/176회차가 JS에
       쓴 것과 같은 방식으로 버전 문자열을 붙여 새로 받게 한다. -->
  <link rel="stylesheet" href="/css/alpha-custom.css?v=20260911a">

  <style>
    /* 칸 아래 한 줄 설명 — 「왜 이걸 묻는지·안 정했으면 어떻게 하는지」 */
    .field-hint{margin:4px 0 6px;font-size:12px;line-height:1.65;color:#8b95a1}
    .field-hint b{color:#4e5968}
    /* 막는 것이 아니라 알리는 것이라 붉은 경고색을 쓰지 않는다 — 아래 .finq-warnsum 과 같은 결 */
    .field-hint.warn{color:#ffd970}
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #1a1a2e; word-break: keep-all; overflow-wrap: break-word; }

    /* 신청 직전 요약 — 막는 것이 아니라 알리는 것이라 붉은 경고색을 쓰지 않는다 */
    .finq-warnsum {
      margin: 0 0 12px;
      padding: 12px 14px;
      border-radius: 8px;
      background: rgba(255,193,7,.08);
      border: 1px solid rgba(255,193,7,.32);
      color: #ffd970;
      font-size: .86rem;
      line-height: 1.6;
    }
    .finq-warnsum a {
      color: #ffd970;
      font-weight: 700;
      text-decoration: underline;
    }

    .badge-free {
      display: inline-block;
      background: linear-gradient(135deg, #e94560, #c73652);
      color: #fff;
      font-size: .75rem;
      font-weight: 700;
      padding: 3px 10px;
      border-radius: 20px;
      letter-spacing: .05em;
      margin-bottom: 10px;
    }

    .benefits {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
      justify-content: center;
      margin-top: 16px;
    }

    .benefit-item {
      background: rgba(0,212,170,.08);
      border: 1px solid rgba(0,212,170,.25);
      border-radius: 20px;
      padding: 5px 14px;
      font-size: .8rem;
      color: #00d4aa;
    }

    .divider {
      border: none;
      border-top: 1px solid rgba(255,255,255,.08);
      margin: 28px 0;
    }

    .agree-row {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      font-size: .88rem;
      color: #8888aa;
      line-height: 1.5;
    }

    .agree-row input[type="checkbox"] {
      width: 18px;
      height: 18px;
      margin-top: 2px;
      accent-color: #e94560;
      flex-shrink: 0;
    }

    .agree-row a {
      color: #e94560;
      text-decoration: underline;
    }

    .trust-row {
      display: flex;
      gap: 16px;
      justify-content: center;
      flex-wrap: wrap;
      margin-top: 20px;
    }

    .trust-item {
      font-size: .8rem;
      color: #8888aa;
      display: flex;
      align-items: center;
      gap: 4px;
    }

    /* SNS 로그인 버튼 */
    .social-desc {
      text-align: center;
      font-size: .92rem;
      color: #cdd6e4;
      margin: 6px 0 0;
      letter-spacing: -0.01em;
    }
    .social-desc strong { color: #ff5b7f; font-weight: 800; }
    .social-login {
      display: flex;
      flex-direction: row;
      flex-wrap: nowrap;
      gap: 8px;
      margin: 24px 0 8px;
    }
    .social-login a {
      flex: 1 1 0;
      min-width: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 14px 6px;
      border-radius: 8px;
      font-size: .86rem;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      text-decoration: none;
      transition: opacity .2s, transform .1s;
      cursor: pointer;
    }
    .social-login a:hover { opacity: .88; transform: translateY(-1px); }
    .btn-kakao { background: #FEE500; color: #191919; }
    .btn-naver { background: #03C75A; color: #fff; }
    .btn-google { background: #fff; color: #333; border: 1px solid #dadce0; }

    .social-divider {
      display: flex;
      align-items: center;
      gap: 12px;
      margin: 20px 0;
      color: #8888aa;
      font-size: .82rem;
    }
    .social-divider::before,
    .social-divider::after {
      content: '';
      flex: 1;
      border-top: 1px solid rgba(255,255,255,.1);
    }
  </style>
</head>
<body>

<div class="alpha-page">
  <div class="alpha-container">

    <!-- 타이틀 -->
    <div class="alpha-page-title">
      <!-- 182회차: 이 페이지로 바로 들어온 손님(카톡·문자 링크)이 홈으로
           돌아갈 길이 0개였다 — alpha-custom.css의 .alpha-back-home 참고. -->
      <a href="/finqai.php" class="alpha-back-home">← 핀큐AI 홈으로</a>
      <span class="badge-free">7일 무료체험</span>
      <h1>알파시스템 무료체험 신청</h1>
      <p class="subtitle">정해둔 규칙대로 움직이는 시스템 트레이딩. 신청 후 1영업일 내 연락드립니다.</p>
      <div class="alpha-accent-line"></div>

      <div class="benefits">
        <span class="benefit-item">✅ 카드 등록 불필요</span>
        <span class="benefit-item">📈 실전 계좌 연동</span>
        <span class="benefit-item">🔒 개인정보 보호</span>
        <span class="benefit-item">💬 1:1 전담 지원</span>
      </div>
    </div>

    <!-- 카드 -->
    <div class="alpha-card">
      <!-- SNS 1초 가입 -->
      <p class="social-desc">소셜 아이디로 <strong>1초</strong> 만에 로그인 · 회원가입</p>
      <div class="social-login">
        <a href="https://api.krai.co.kr/api/auth/kakao" class="btn-kakao" aria-label="카카오로 시작하기">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="#191919" aria-hidden="true"><path d="M12 3.2C6.9 3.2 2.7 6.5 2.7 10.6c0 2.6 1.7 4.9 4.3 6.2-.2.7-.7 2.5-.8 2.9-.1.5.2.5.4.4.2-.1 2.5-1.7 3.5-2.4.6.1 1.2.1 1.8.1 5.1 0 9.3-3.3 9.3-7.4S17.1 3.2 12 3.2z"/></svg>
          <span>카카오</span>
        </a>
        <a href="https://api.krai.co.kr/api/auth/naver" class="btn-naver" aria-label="네이버로 시작하기">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="#fff" aria-hidden="true"><path d="M4 3h5.4l5 7.3V3H20v18h-5.4l-5-7.3V21H4z"/></svg>
          <span>네이버</span>
        </a>
        <a href="https://api.krai.co.kr/api/auth/google" class="btn-google" aria-label="구글로 시작하기">
          <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path fill="#4285F4" d="M22.5 12.2c0-.7-.1-1.4-.2-2.1H12v3.9h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.2-4.8 3.2-7.8z"/><path fill="#34A853" d="M12 23c2.9 0 5.4-1 7.2-2.6l-3.6-2.7c-1 .7-2.3 1.1-3.6 1.1-2.8 0-5.2-1.9-6-4.5H2.3v2.8A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M6 14.3a6.6 6.6 0 0 1 0-4.2V7.3H2.3a11 11 0 0 0 0 9.8z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3 .6 4.1 1.6l3.1-3.1A11 11 0 0 0 2.3 7.3L6 10.1C6.8 7.5 9.2 5.4 12 5.4z"/></svg>
          <span>구글</span>
        </a>
      </div>

      <div class="social-divider">또는 직접 입력</div>
      <!-- 핀큐AI 랜딩(#builder)에서 만든 규칙을 이어서 보여준다 — 읽기 전용 안내.
           폼 로직·전송 payload 는 건드리지 않는다(과거 폼 크래시 이력 때문에 최소 개입). -->
      <div id="finq-rule-context" style="display:none;margin:0 0 18px;padding:14px 16px;border:1px solid #ffd4dd;background:#fff5f7;border-radius:14px">
        <div style="font-size:12px;font-weight:800;color:#c92a49;letter-spacing:.02em">선택하신 규칙</div>
        <div id="finq-rule-text" style="font-size:14px;color:#3b4351;margin-top:6px;line-height:1.6;font-weight:600"></div>
        <div id="finq-check-line" style="display:none;font-size:12.5px;color:#666f7d;margin-top:8px;line-height:1.6"></div>
        <div style="font-size:11.5px;color:#8b95a1;margin-top:8px">체험 신청 후 이 규칙으로 바로 설정해 보실 수 있습니다. 구성 예시이며 수익을 보장하지 않습니다.</div>
        <div id="finq-rule-sent-note" style="display:none;font-size:11.5px;color:#8b95a1;margin-top:4px">📎 위 내용은 신청서에 함께 담겨 상담 담당자에게 전달됩니다.</div>
        <!-- 신청 전 점검 — 랜딩 '이 설정에서 알아둘 것' 과 같은 말을 한다.
             ★고른 것이 안 쓰이는 경우를 여기서 한 번 더 말한다★ 위 규칙 문장은 모순을
             피하려고 그 항목을 **감춘다**. 감추기만 하면 "내가 고른 게 어디 갔지" 가 된다. -->
        <style>
          #finq-audit .fix{display:inline-block;margin-top:6px;padding:5px 10px;min-height:28px;
            border:1px solid #c92a49;border-radius:7px;background:#fff;color:#c92a49;
            font-size:11.5px;font-weight:800;text-decoration:none;line-height:1.4}
          #finq-audit .fix:hover{background:#c92a49;color:#fff}
          #finq-audit .fix:focus-visible{outline:3px solid #c92a49;outline-offset:2px}
        </style>
        <div id="finq-audit" style="display:none;margin-top:10px;border-top:1px dashed #ffd4dd;padding-top:10px">
          <div style="font-size:11.5px;font-weight:800;color:#c92a49">신청 전 알아둘 것</div>
          <ul id="finq-audit-list" style="list-style:none;margin:6px 0 0;padding:0"></ul>
          <!-- 걸린 것만 보여 주면 "확인을 한 건가, 걸릴 게 없던 건가" 를 알 수 없다.
               랜딩과 같은 방식으로 확인한 것도 남긴다. -->
          <div id="finq-checked" style="display:none;margin-top:8px;padding-top:8px;
               border-top:1px dotted #ffd4dd">
            <b id="finq-checked-head" style="display:block;font-size:11px;font-weight:800;
               color:#8b95a1;margin-bottom:5px"></b>
            <ul id="finq-checked-list" style="list-style:none;margin:0;padding:0;
               display:flex;flex-wrap:wrap;gap:4px 10px"></ul>
          </div>
          <div id="finq-audit-note" style="font-size:11px;color:#8b95a1;margin-top:6px;line-height:1.55"></div>
        </div>
      </div>


      <!-- 164회차: 이 신청서는 alpha-trial.js 가 submit 을 가로채 fetch 로 보낸다
           (action 속성이 없다) — 그 스크립트가 어떤 이유로든 안 실행되면(자바스크립트
           꺼짐 등) 버튼을 눌러도 GET 으로 이 페이지가 그대로 다시 열릴 뿐, 신청이
           실제로 접수됐는지 아무 말도 없다. 있는 그대로 미리 알린다 —
           noscript 는 자바스크립트가 꺼져 있을 때만 화면에 보인다. -->
      <noscript>
        <div style="background:#fff5f7;border:1px solid #ffd4dd;border-radius:14px;padding:16px 18px;margin-bottom:18px;font-size:13.5px;color:#3b4351;line-height:1.7">
          이 신청서는 자바스크립트가 필요합니다. 브라우저 설정에서 자바스크립트를 켜신 뒤 다시 열어 주세요 — 꺼진 채로는 버튼을 눌러도 신청이 접수되지 않습니다.
        </div>
      </noscript>
      <form id="alpha-trial-form" class="alpha-form" novalidate>
        <!-- Honeypot (봇 차단) -->
        <input type="text" name="website_url" style="display:none" tabindex="-1" autocomplete="off">
        <!-- 폼 로드 시간 (시간 기반 봇 차단) -->
        <input type="hidden" name="_form_loaded" id="_form_loaded" value="">
        <!-- 첫 유입 UTM/세션 (finq-track.js 가 채움 → 가입 귀속) -->
        <input type="hidden" name="utm_source"   id="ft_utm_source"   value="">
        <input type="hidden" name="utm_medium"   id="ft_utm_medium"   value="">
        <input type="hidden" name="utm_campaign" id="ft_utm_campaign" value="">
        <input type="hidden" name="referrer"     id="ft_referrer"     value="">
        <input type="hidden" name="session_id"   id="ft_session_id"   value="">
        <!-- 랜딩 규칙 맥락 (아래 스크립트가 화이트리스트로만 채움 → 백엔드가 다시 검증) -->
        <input type="hidden" name="rule_asset"       id="rc_asset"    value="">
        <!-- 분할 횟수(1~20). 랜딩이 칩 세 개(1·3·5)만 주던 것을 열면서 함께 넘긴다. -->
        <input type="hidden" name="rule_splits"      id="rc_splits"   value="">
        <!-- 추적 손절(트레일링) 발동 %·거리 % — 랜딩이 고른 값. 둘은 짝으로만 의미가 있다. -->
        <!-- 차수 물타기 — 시간 분할과 다른 방식이라 상담에서 반드시 구분되어야 한다 -->
        <input type="hidden" name="rule_px_pct"      id="rc_px_pct"    value="">
        <!-- 절반매도·반복매매 — 랜딩에 없던 두 가지. 상담에서 구분되어야 한다 -->
        <input type="hidden" name="rule_hold"        id="rc_hold"      value="">
        <!-- 자동보유선 — 켜면 목표·절반매도·추적·보유선이 쓰이지 않는다. 상담에서 중요 -->
        <input type="hidden" name="rule_ah_first"    id="rc_ah_first"  value="">
        <input type="hidden" name="rule_ah_step"     id="rc_ah_step"   value="">
        <input type="hidden" name="rule_ah_scale"    id="rc_ah_scale"  value="">
        <input type="hidden" name="rule_ssell"       id="rc_ssell"     value="">
        <input type="hidden" name="rule_ssell_gap"   id="rc_ssell_gap" value="">
        <input type="hidden" name="rule_half"        id="rc_half"      value="">
        <input type="hidden" name="rule_recur"       id="rc_recur"     value="">
        <input type="hidden" name="rule_dca_tiers"   id="rc_dca_tiers" value="">
        <input type="hidden" name="rule_dca_drop"    id="rc_dca_drop"  value="">
        <input type="hidden" name="rule_dca_mult"    id="rc_dca_mult"  value="">
        <input type="hidden" name="rule_tr_arm"      id="rc_tr_arm"   value="">
        <input type="hidden" name="rule_tr_dist"     id="rc_tr_dist"  value="">
        <input type="hidden" name="rule_entry"       id="rc_entry"    value="">
        <input type="hidden" name="rule_exec"        id="rc_exec"     value="">
        <input type="hidden" name="rule_risk"        id="rc_risk"     value="">
        <input type="hidden" name="rule_entry2"      id="rc_entry2"   value="">
        <input type="hidden" name="rule_win"         id="rc_win"      value="">
        <input type="hidden" name="rule_strict"      id="rc_strict"   value="">
        <input type="hidden" name="rule_bar"         id="rc_bar"      value="">
        <input type="hidden" name="rule_gap"         id="rc_gap"      value="">
        <input type="hidden" name="rule_tp"          id="rc_tp"       value="">
        <input type="hidden" name="rule_market"      id="rc_market"   value="">
        <input type="hidden" name="rule_market_name" id="rc_mkname"   value="">
        <input type="hidden" name="rule_days"        id="rc_days"     value="">
        <input type="hidden" name="rule_hits"        id="rc_hits"     value="">
        <input type="hidden" name="rule_scan"        id="rc_scan"     value="">
        <input type="hidden" name="rule_from"        id="rc_from"     value="">
        <!-- 화면이 찾아낸 문제(코드만). 상담 담당자가 "이 분은 이런 설정으로 신청했다" 를
             바로 알 수 있어야 한다. 값은 백엔드가 다시 화이트리스트로 거른다. -->
        <input type="hidden" name="rule_warns"       id="rc_warns"    value="">

        <div class="form-group">
          <label for="trial-name">이름 <span class="required">*</span></label>
          <input
            type="text"
            id="trial-name"
            name="name"
            placeholder="홍길동"
            maxlength="30"
            autocomplete="name"
            required>
        </div>

        <div class="form-group">
          <label for="trial-investment">총투자금 (만원) <span class="required">*</span></label>
          <p class="field-hint">7일 무료체험은 <b>모의투자</b>로 시작하니, 
            정하지 않으셨으면 <b>「아직 정하지 않았습니다」</b> 를 고르셔도 됩니다.</p>
          <!-- ★모의투자 체험인데 «얼마 있는지» 를 반드시 적게 하고 있었다★
               7일 무료체험은 모의투자로 제공되는데, 이 칸에는 「500만원 이하」 아래가 없어
               아직 정하지 않은 사람은 **없는 금액을 골라야** 했다. 지어내게 만드는 칸이다.
               ★칸을 없애지 않는다★ 상담에 필요한 정보다 — 다만 **정직하게 고를 길**을 연다. -->
          <select id="trial-investment" name="investment" required>
            <option value="">투자금 규모를 선택하세요</option>
            <option value="undecided">아직 정하지 않았습니다 (모의투자로 먼저)</option>
            <option value="500">500만원 이하</option>
            <option value="1000">500~1,000만원</option>
            <option value="3000">1,000~3,000만원</option>
            <option value="5000">3,000~5,000만원</option>
            <option value="10000">5,000만원~1억</option>
            <option value="10001">1억 이상</option>
          </select>
        </div>

        <div class="form-group">
          <label for="trial-phone">연락처 <span class="required">*</span></label>
          <input
            type="tel"
            id="trial-phone"
            name="phone"
            placeholder="010-0000-0000"
            maxlength="15"
            autocomplete="tel"
            data-phone-format
            required>
          <!-- ★다 채우고 눌러야 알던 자리다★ 서버는 `010-XXXX-XXXX` 만 받는데(422),
               화면은 [신청] 을 누른 뒤에야 그 말을 했다 — 방문자는 총투자금·증권사·
               약관까지 다 채우고 나서 폼 맨 위로 되돌아와야 했다. 이 줄은 치는 중에
               `js/alpha-trial.js` 의 `phoneFieldNotice()` 가 채운다. 막지는 않는다
               (버튼은 그대로 열려 있고, 걸러 내는 판정은 종전과 한 글자도 같다). -->
          <p id="trial-phone-notice" class="field-hint" style="display:none" aria-live="polite"></p>
        </div>

        <div class="form-group">
          <label for="trial-broker">이용 중인 증권사·거래소 <span class="required">*</span></label>
          <p class="field-hint">계좌가 없어도 시작하실 수 있습니다 — 프로그램의 증권사 연동 화면에 
            <b>「나중에 연동하기(모의)」</b> 가 있습니다.</p>
          <!-- ★페이지는 초보에게 «모의투자로 익힌 뒤 실계좌를 연동하세요» 라고 해 놓고,
               이 칸은 **이미 증권사가 있어야** 넘어가게 돼 있었다★ 「기타」 는 있었지만
               그건 «다른 곳» 이지 «아직 없음» 이 아니다. 계좌가 없는 사람은 **없는 것을
               고르거나 포기**해야 했다.
               ★제품이 이미 그렇게 돼 있다★ 설치 화면에 「나중에 연동하기(모의)」 가 실제로 있다
               (`login/Step2Broker.tsx` · 87회차 확인). 신청서만 그 사실과 다른 말을 하고 있었다. -->
          <select id="trial-broker" name="broker" required>
            <option value="">증권사를 선택하세요</option>
            <option value="none">아직 없습니다 (모의투자로 시작)</option>
            <optgroup label="주요 증권사">
              <option value="koreainvest">한국투자증권</option>
              <option value="miraeasset">미래에셋증권</option>
              <option value="nh">NH투자증권</option>
              <option value="samsung">삼성증권</option>
              <option value="meritz">메리츠증권</option>
              <option value="kb">KB증권</option>
              <option value="hana">하나증권</option>
              <option value="kiwoom">키움증권</option>
              <option value="shinhan">신한투자증권</option>
              <option value="daishin">대신증권</option>
            </optgroup>
            <optgroup label="그 외 증권사">
              <option value="kyobo">교보증권</option>
              <option value="yuanta">유안타증권</option>
              <option value="hyundai">현대차증권</option>
              <option value="hi">하이투자증권</option>
              <option value="ibk">IBK투자증권</option>
              <option value="bnk">BNK투자증권</option>
              <option value="db">DB증권</option>
              <option value="eugene">유진투자증권</option>
              <option value="hanwha">한화투자증권</option>
              <option value="ls">LS증권</option>
              <option value="daol">다올투자증권</option>
              <option value="bookook">부국증권</option>
              <option value="shinyoung">신영증권</option>
              <option value="sk">SK증권</option>
              <option value="cape">케이프투자증권</option>
              <option value="toss">토스증권</option>
              <option value="kakaopay">카카오페이증권</option>
              <option value="woori">우리투자증권</option>
              <option value="koreaasset">코리아에셋투자증권</option>
            </optgroup>
            <!-- 204회차: /api/public/supported-brokers 실측 — 해외주식(us_stock)
                 자산군 자체가 이 드롭다운에 통째로 없었다. 다만 그 자산군의 5곳
                 중 3곳(TD Ameritrade·인터랙티브 브로커스·Charles Schwab)은
                 백엔드 자체 주석(`unified_registry.py:104~111`,
                 `US_STOCK_NO_ADAPTER`, 2026-09-10 기록)이 "어댑터 파일이 0건이라
                 실제로는 Alpaca API로 잘못 나간다"고 이미 밝혀 둔 자리다 — PC·폰
                 앱도 그래서 그 셋을 화면에서 뺐다. 여기 홈페이지에도 **그 둘만**
                 넣는다(Alpaca·한국투자증권(해외주식) — 실제 전용 코드 경로가
                 있는 것만, `unified_registry.py:372,567`). 나머지 셋은 실제로
                 작동하지 않는 것을 광고하지 않기 위해 넣지 않는다(§178). -->
            <optgroup label="해외주식">
              <option value="alpaca">Alpaca</option>
              <option value="kis_us">한국투자증권(해외주식)</option>
            </optgroup>
            <optgroup label="국내 코인거래소">
              <option value="upbit">업비트</option>
              <option value="bithumb">빗썸</option>
              <option value="coinone">코인원</option>
              <option value="korbit">코빗</option>
              <option value="gopax">고팍스</option>
            </optgroup>
            <optgroup label="해외 코인거래소">
              <option value="binance">바이낸스</option>
              <option value="coinbase">코인베이스</option>
              <option value="okx">OKX</option>
              <option value="bybit">바이빗</option>
              <!-- 199회차: finqai.php의 #brokers·실제 레지스트리 매핑(bybit → 바이빗,
                   12628행)·이 파일 자신의 브로커 대조 로직(1649행 SUPPORTED_ALIAS)이
                   전부 "바이빗"을 쓰는데, 이 드롭다운 표시 글자만 옛 철자
                   "바이비트"였다(143회차가 #presets 요약 칩에서는 이미 고쳤지만
                   이 자리는 못 미쳤다). 값(value="bybit")은 그대로 — 표시 글자만
                   맞춘다(추가 전용). -->

              <option value="kraken">크라켄</option>
              <option value="gate">게이트</option>
              <option value="kucoin">쿠코인</option>
              <option value="cryptocom">크립토닷컴</option>
              <option value="htx">HTX</option>
              <option value="bitget">비트겟</option>
              <option value="mexc">MEXC</option>
            </optgroup>
            <optgroup label="코인 선물거래소">
              <!-- 203회차: /api/public/supported-brokers 실측 — 글로벌 선물 4곳
                   (바이낸스·바이빗·OKX·탭비트) 중 탭비트만 이 칸에 없었다. 실제로
                   연동돼 있는 곳인데 손님이 고를 수 없어 "기타"를 고르거나 다른
                   거래소로 잘못 표시될 수 있었다 — 아래 SUPPORTED_ALIAS에도 같이
                   더한다(추가 전용, 나머지 옵션·순서는 그대로). -->
              <option value="tapbit">탭비트</option>
              <option value="bingx">BingX</option>
              <option value="bitmex">BitMEX</option>
              <option value="deribit">Deribit</option>
              <option value="hyperliquid">하이퍼리퀴드</option>
              <option value="dydx">dYdX</option>
              <option value="phemex">Phemex</option>
            </optgroup>
            <option value="other">기타</option>
          </select>
          <!-- 144회차: 이 목록은 "이용 중인 곳"을 묻는 칸이라 아직 연동 안 된 곳도 그대로
               둔다(87회차 확인 — 신청을 막지 않는다). 그런데 고른 뒤에는 아무 말도 없어서,
               연동 안 된 곳을 고른 사람은 상담 전화를 받고서야 알게 됐다. finqai.php의
               「내 증권사, 되나요?」가 쓰는 것과 같은 공개 API로 실제 연동 여부만 조용히
               알려 준다 — 신청을 막지 않고, 지어내지 않고(§178, 못 불러오면 그냥 비운다). -->
          <p id="trial-broker-note" class="field-hint" style="display:none" aria-live="polite"></p>
        </div>

        <hr class="divider">

        <div class="form-group">
          <div class="agree-row">
            <input type="checkbox" id="trial-agree" name="agree" required>
            <!-- 145회차: /privacy · /terms 는 실제로 없는 경로였다 — 카페24가 이런 경우
                 «오류안내 페이지» 를 **200으로** 돌려줘서(실측: curl), 화면은 링크가 살아
                 있는 것처럼 보이지만 눌러 보면 약관 대신 오류 페이지가 뜬다. 신청 동의
                 칸에서 «동의합니다» 옆 링크가 정작 그 문서를 못 보여 주고 있었다 —
                 내일부터 실사용자가 결제하는 시점 직전에 발견됐다. finqai.php 꼬리말이
                 이미 쓰는 진짜 경로(같은 그누보드 게시물)로 맞춘다. -->
            <label for="trial-agree" style="text-transform:none;color:#8888aa;font-weight:400;letter-spacing:0;">
              <a href="/bbs/content.php?co_id=privacy" target="_blank">개인정보처리방침</a> 및
              <a href="/bbs/content.php?co_id=provision" target="_blank">이용약관</a>에 동의합니다.
              무료체험 안내 및 서비스 정보 수신에 동의합니다. <span class="required">*</span>
            </label>
          </div>
        </div>

        <!-- ★걸리는 것을 알고도 그냥 신청하게 두지 않는다★ 위 점검 상자와 이 버튼은 503px 떨어져
             있어(실측), 버튼을 볼 때는 경고가 화면 밖이다. 그대로 신청하면 체험 계좌에서 주문이
             나가지 않아 **첫 경험이 실패**한다. 막지는 않되(고객의 선택이다) 여기서 한 번 더 말한다. -->
        <div id="finq-warnsum" class="finq-warnsum" style="display:none"></div>

        <button type="submit" id="trial-submit-btn" class="alpha-btn alpha-btn-primary">
          무료체험 신청하기 →
        </button>

        <!-- 알림 영역 -->
        <div id="trial-alert" class="alpha-alert" role="alert"></div>

        <!-- 신청 직후 안내 — 성공했을 때만 보인다.
             ★막다른 길이었다★ 지금까지는 "영업일 1일 이내로 연락드리겠습니다" 한 줄만 뜨고
             폼이 비워졌다. 전환의 가장 중요한 순간에 방문자는 무엇을 기다려야 하는지,
             방금 만든 규칙이 어떻게 되는지 알 수 없었다.
             ★없는 것을 약속하지 않는다★ 계정·비밀번호는 지금 화면에 주지 않는다(실제로
             신청 직후 회원에게 전달되지 않는다). 상담에서 안내한다고 그대로 적는다. -->
        <div id="trial-next" style="display:none;margin-top:18px;padding:18px 20px;border:1px solid #ffd4dd;
             background:#fff5f7;border-radius:14px" role="status" aria-live="polite">
          <div style="font-size:15px;font-weight:800;color:#1b1f27;margin-bottom:12px">이제 이렇게 진행됩니다</div>
          <ol style="margin:0;padding-left:20px;font-size:13.5px;color:#3b4351;line-height:1.9">
            <!-- ★서버가 이미 아이디를 지어 뒀다★ 응답(`TrialRegisterResponse.username`)에 담겨
                 오는데 이 화면이 그려 주지 않으면 고객이 제 아이디를 **볼 자리가 0곳**이 된다
                 (`.ai-team/TASKS.md` 조각 ᵈʳᵛ-ᵗʳˡⁱᵈ). 값이 없으면(옛 백엔드 등) 줄 자체를 숨긴다. -->
            <li id="trial-next-username" style="display:none"><b>아이디: <span id="trial-next-username-value"></span></b> —
                상담 전 로그인에 쓰이니 기억해 두세요.</li>
            <li><b>영업일 1일 이내 연락</b> — 남겨 주신 번호로 상담 담당자가 전화드립니다.</li>
            <li><b>상담에서 계정·설치를 안내</b>드립니다. 7일 무료체험은 <b>모의투자</b>로 시작합니다.</li>
            <li id="trial-next-rule" style="display:none"><b>방금 만드신 규칙이 함께 전달됩니다</b> —
                상담 담당자가 위 내용을 보고 연락드립니다.</li>
          </ol>
          <div style="margin-top:14px;font-size:12.5px;color:#666f7d;line-height:1.7">
            <!-- ★돌아가는 길에서 규칙이 사라졌다★ 맨 주소로 보내면 방금 신청한 그 규칙을
                 랜딩에서 처음부터 다시 골라야 한다. 들고 온 쿼리를 그대로 돌려보내면
                 랜딩이 그 설정으로 복원한다(아래 「고르신 규칙 그대로」 와 같은 방식). -->
            기다리시는 동안 <a id="finq-more-check" href="/finqai.php#ruleCheck" style="color:#e94560;font-weight:700">실제 시세로 조건을 더 확인</a>해 보실 수 있습니다.
            연락처가 잘못되었거나 문의가 있으시면 아래 채널로 알려 주세요.
            <!-- 2026-10-18 토니 지시: 대표번호(1833-2018) 삭제, 고객센터 채널은
                 네이버 톡톡·홈페이지 상담 신청으로 일원화. -->
            <div style="margin-top:8px">
              💬 <a href="https://talk.naver.com/ct/w4p219" target="_blank" rel="noopener" style="color:#e94560;font-weight:700;text-decoration:none;border-bottom:1px solid #e94560">네이버 톡톡</a>
              &nbsp;|&nbsp;
              <a href="/consult.php" style="color:#e94560;font-weight:700;text-decoration:none;border-bottom:1px solid #e94560">1:1 상담 신청</a>으로 문의해주세요
            </div>
          </div>
        </div>

      </form>

      <div class="trust-row">
        <span class="trust-item">🔒 SSL 암호화 전송</span>
        <span class="trust-item">🛡️ 개인정보 안전 보호</span>
        <span class="trust-item">📞 1영업일 내 연락</span>
      </div>
    </div>

  </div>
</div>

<!-- 방문 트래킹 비콘 (유입경로·UTM 수집) -->
<script src="/js/finq-track.js?v=20260906a"></script>

<!-- 무료체험 폼 AJAX -->
<!-- ★버전 쿼리 필수★ 이 파일이 바뀌어도 방문자 브라우저는 옛 사본을 계속 쓴다.
     실제로 규칙 맥락 전달을 배포한 직후 라이브에서 히든 필드는 채워졌는데 payload 에는
     안 실리는 것을 확인했다 — 원인이 이 캐시였다. 파일을 고치면 이 숫자도 올린다. -->
<script src="/js/alpha-trial.js?v=20260911e"></script>

<script>
(function () {
  // 폼 로드 시간 기록
  var loaded = Math.floor(Date.now() / 1000);
  var loadedEl = document.getElementById('_form_loaded');
  if (loadedEl) loadedEl.value = loaded;

  // 첫 유입 UTM/세션 → hidden input 채우기 (가입 귀속용)
  try {
    if (typeof window.finqFirstTouch === 'function') {
      var ft = window.finqFirstTouch();
      var map = {
        ft_utm_source: ft.utm_source, ft_utm_medium: ft.utm_medium,
        ft_utm_campaign: ft.utm_campaign, ft_referrer: ft.referrer,
        ft_session_id: ft.session_id
      };
      Object.keys(map).forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.value = map[id] || '';
      });
    }
  } catch (e) { /* 무시 */ }

  <?php if ($use_recaptcha): ?>
  // reCAPTCHA v3 토큰 발급 (제출 직전)
  var trialForm = document.getElementById('alpha-trial-form');
  if (trialForm) {
    trialForm.addEventListener('submit', function (e) {
      // alpha-trial.js submit 보다 먼저 캡처하지 않도록 capture: false 유지
      var tokenInput = document.querySelector('input[name="recaptcha_token"]');
      if (!tokenInput) {
        tokenInput = document.createElement('input');
        tokenInput.type = 'hidden';
        tokenInput.name = 'recaptcha_token';
        trialForm.appendChild(tokenInput);
      }
      grecaptcha.ready(function () {
        grecaptcha.execute('<?= htmlspecialchars($recaptcha_site_key) ?>', {action: 'trial_submit'}).then(function (token) {
          tokenInput.value = token;
        });
      });
    }, true);
  }
  <?php endif; ?>
}());
</script>

<script>
/* ── 연락처: 적는 동안 형식을 맞춘다 ──────────────────────────────────────
   ★서버는 `010-XXXX-XXXX` 만 받는다(형식이 다르면 422 로 거부한다).★ 그런데 화면은
   제출을 누르기 전까지 **아무 말도 하지 않았고**, 하이픈 없이 `01012345678` 로 적는 사람은
   맞는 번호인데도 거부당했다 — 신청서를 다 채운 사람이 마지막에 튕기는 자리다.

   ★서버 규칙은 그대로 둔다★ 여기서 하는 일은 **적는 동안 같은 형식으로 맞춰 주는 것**과,
   그래도 형식이 아니면 **제출 전에 그 자리에서 말해 주는 것**뿐이다.
   ★지어내지 않는다★ 숫자를 바꾸거나 빠진 자리를 채우지 않는다 — 하이픈만 넣는다. */
(function () {
  var el = document.getElementById('trial-phone');
  if (!el) return;
  var OK = /^010-\d{4}-\d{4}$/;

  function say() {
    var v = el.value.trim();
    /* 비어 있으면 `required` 가 알아서 말한다 — 두 곳이 겹쳐 말하지 않는다 */
    if (!v) { el.setCustomValidity(''); return; }
    el.setCustomValidity(OK.test(v)
      ? ''
      : '휴대폰 번호를 010-1234-5678 형식으로 적어 주세요.');
  }

  /* ★하이픈 넣기는 이미 `js/alpha-trial.js` 가 하고 있다★ 18회차에 그것을 **확인하지 않고**
     같은 일을 여기에 또 넣었다. 두 핸들러가 같은 값을 고치면 커서가 튄다 — 걷어내고,
     **원래 없던 것만** 남긴다: 제출 전에 `010-XXXX-XXXX` 형식인지 말해 주는 일.
     (`alpha-trial.js` 의 `validate()` 는 `/^[\d\-+\s]{9,15}$/` 로 느슨해 `02-123-4567` 도
     통과시키는데, 그러면 **PHP 가 422 로 거부**한다. 그 갭만 메운다.) */
  el.addEventListener('input', say);
  el.addEventListener('blur', say);
  say();
}());
</script>

<script>
/* 랜딩 규칙 빌더 → 무료체험 컨텍스트 표시 (읽기 전용).
   URL 파라미터는 화이트리스트로만 해석하고, 없거나 이상하면 아무것도 하지 않는다. */
(function () {
  try {
    var q = new URLSearchParams(location.search);
    var GAP_L = { '30': '30초 간격', '300': '5분 간격', '1800': '30분 간격', '3600': '1시간 간격' };
    var TP_L = { '2': '목표 +2% / 손절 -1.5%', '3': '목표 +3% / 손절 -2%',
                 '5': '목표 +5% / 손절 -3%', '10': '목표 +10% / 손절 -5%' };
    var L = {
      asset: { stock: '주식', coin: '코인' },
      entry: { rsi: 'RSI 과매도 반등', golden: '골든크로스', volume: '거래량 돌파',
               volatility: '변동성 돌파', bollinger: '볼린저밴드 하단 반등', macd: 'MACD 상향 돌파',
               px_below: '지정가 아래로 오면', px_above: '지정가 위로 가면' },
      exec:  { split: '3회 분할 매수', once: '한 번에 매수', split5: '5회 분할 매수' },
      risk:  { both: '목표·손절 자동 청산', target: '목표 도달 청산',
               trailing: '추적 손절(트레일링)', stop: '손절만 설정' }
    };
    /* ★숫자가 왔으면 숫자로 말한다★ L.exec 는 1·3·5 짜리 문구뿐이라, 7회로 고르고 온
       사람에게 '3회 분할 매수' 라고 적게 된다 — 상담 자료가 사실과 어긋난다. */
    var spQ = parseInt(q.get('sp'), 10);
    var spOk = (isFinite(spQ) && spQ >= 1 && spQ <= 20);
    var parts = [];
    ['asset', 'entry', 'exec', 'risk'].forEach(function (k) {
      var v = q.get(k);
      if (k === 'exec' && spOk) {
        parts.push(spQ === 1 ? '한 번에 매수' : (spQ + '회 분할 매수'));
        return;
      }
      if (v && Object.prototype.hasOwnProperty.call(L[k], v)) parts.push(L[k][v]);
    });
    if (parts.length < 4) return;               /* 일부만 오면 표시하지 않는다 */
    /* ★분할은 '초' 단위 시간 분할이다★ 며칠에 걸친 것으로 읽히지 않게 간격까지 적는다. */
    var gapQ = q.get('gap');
    if (GAP_L[gapQ]) parts.push(GAP_L[gapQ]);
    /* ★자동보유선은 매도를 전담한다★ 목표·절반매도·추적·보유선이 쓰이지 않는다 */
    var afQ = q.get('af'), asQ = q.get('as'), acQ = q.get('ac');
    var ahOn = (['2','3','5'].indexOf(afQ) >= 0 && ['2','3','5'].indexOf(asQ) >= 0
                && ['20','30','50'].indexOf(acQ) >= 0);
    if (ahOn) {
      parts.push('자동보유선 첫 목표 +' + afQ + '% · ' + asQ + '%씩 상향 · 단계마다 ' + acQ + '% 매도(목표·절반매도·추적·보유선 대체)');
    }
    /* ★보유선은 손절을 대체한다★ '손절 -1.5%' 와 나란히 적으면 상담이 어긋난다 */
    var hlQ = q.get('hl');
    /* ★자동보유선이 켜지면 보유선도 쓰이지 않는다★ 둘을 함께 적으면 상담 자료가
       스스로 모순된다("보유선 대체" 라고 해 놓고 "보유선 -10%" 를 적었다 — 실측). */
    if (!ahOn && ['3','5','10','20'].indexOf(hlQ) >= 0) {
      parts.push('보유선 -' + hlQ + '%(손절 대체)');
    }
    /* 분할 매도 — '분할 매수' 와 짝이다. 청산이 한 번에 끝나지 않는다는 뜻 */
    var ssQ = q.get('ss'), sgQ = q.get('sg');
    if (['3','5','10'].indexOf(ssQ) >= 0 && GAP_L[sgQ]) {
      parts.push('청산 ' + ssQ + '회 분할(' + GAP_L[sgQ] + ')');
    }
    /* 절반매도·반복매매는 '한 번 사고 끝' 이 아니라는 뜻이라 상담에서 중요하다 */
    var hfQ = q.get('hf'), rcQ = q.get('rc');
    /* 자동보유선이 절반매도도 대체한다 — 같은 이유로 숫자를 적지 않는다 */
    if (!ahOn && ['1','2','3','5'].indexOf(hfQ) >= 0) parts.push('절반매도 평단 +' + hfQ + '%');
    if (['0','3','5','10'].indexOf(rcQ) >= 0) {
      parts.push('반복매매 ' + (rcQ === '0' ? '만료까지 제한 없음' : rcQ + '회'));
    }
    /* 지정가는 '몇 %' 가 함께 있어야 상담이 된다 */
    var pxpQ = q.get('pxp');
    var entQ = q.get('entry');
    if ((entQ === 'px_below' || entQ === 'px_above') && ['1','3','5','10'].indexOf(pxpQ) >= 0) {
      parts.push('지금 가격 대비 ' + (entQ === 'px_below' ? '-' : '+') + pxpQ + '%');
    }
    /* 차수 물타기는 '분할 매수' 와 완전히 다른 방식이다 — 문구에서 반드시 구분한다 */
    var dctQ = q.get('dct'), dcdQ = q.get('dcd'), dcmQ = q.get('dcm');
    if (['2','3','5','10'].indexOf(dctQ) >= 0 && ['1','2','3','5'].indexOf(dcdQ) >= 0
        && ['1','1.5','2'].indexOf(dcmQ) >= 0) {
      parts.push('차수 물타기 최대 ' + dctQ + '차 · 직전 체결가 대비 -' + dcdQ + '% 마다 · 금액 ' + dcmQ + '배');
    }
    /* 추적 손절은 숫자가 있어야 의미가 있다 — '추적 손절' 네 글자만으로는 상담이 안 된다 */
    var traQ = q.get('tra'), trdQ = q.get('trd');
    /* ★자동보유선이 켜지면 추적 손절도 쓰이지 않는다★ '추적 대체' 라고 해 놓고 숫자를
       그대로 적으면 상담 자료가 스스로 모순된다(실측 — 세 번째로 같은 유형이었다).
       고른 값이 어디 갔는지는 아래 '신청 전 알아둘 것' 이 이유와 함께 말해 준다. */
    if (!ahOn && ['0.5', '1', '2', '3'].indexOf(traQ) >= 0 && ['0.3', '0.5', '1', '2'].indexOf(trdQ) >= 0) {
      parts.push('추적 손절 발동 +' + traQ + '% · 고점 대비 -' + trdQ + '%');
    }
    var tpQ = q.get('tp');
    /* ★보유선이 있으면 손절은 쓰이지 않는다★ 둘을 나란히 적으면 상담 자료가 스스로
       모순된다("보유선 -10%(손절 대체)" 와 "손절 -1.5%" 가 한 줄에 같이 나왔다 — 실측).
       그때는 목표만 적는다. */
    if (TP_L[tpQ]) {
      var holdUsed = (['3', '5', '10', '20'].indexOf(q.get('hl')) >= 0);
      /* 자동보유선이 켜지면 목표도 쓰이지 않는다 — 손절만 급락 안전장치로 남는다 */
      if (ahOn) parts.push('손절 -' + ({'2':'1.5','3':'2','5':'3','10':'5'}[tpQ] || '?') + '%(급락 안전장치)');
      else parts.push(holdUsed ? ('목표 +' + tpQ + '%') : TP_L[tpQ]);
    }
    var box = document.getElementById('finq-rule-context');
    var txt = document.getElementById('finq-rule-text');
    if (!box || !txt) return;
    txt.textContent = parts.join('  ·  ');
    box.style.display = 'block';

    /* 랜딩에서 '실제 시세로 확인' 까지 하고 온 경우, 무엇으로 확인했는지 이어서 보여준다.
       상담 시 "이 분은 삼성전자 90일로 확인해 봤다" 는 맥락이 그대로 이어진다.
       값은 화이트리스트로만 해석하고, 하나라도 이상하면 표시하지 않는다. */
    try {
      var MK = {
        'KRW-BTC': '비트코인', 'KRW-ETH': '이더리움', 'KRW-XRP': '리플', 'KRW-SOL': '솔라나',
        '005930': '삼성전자', '000660': 'SK하이닉스', '035420': 'NAVER', '005380': '현대차',
        'AAPL': '애플', 'NVDA': '엔비디아', 'TSLA': '테슬라', 'BTCUSDT': 'BTC(글로벌)'
      };
      /* ★종목 목록이 13개뿐이었다★ 랜딩이 국내주식 전 종목으로 열린 뒤로는, 검색해서
         확인하고 온 사람의 맥락이 여기서 통째로 사라졌다(MK 에 없으니 줄 자체를 안 띄웠다).
         6자리 코드는 랜딩이 함께 보내 준 이름(mkn)을 쓴다. 이름이 없으면 코드라도 보여 준다.
         textContent 로만 넣으므로 값이 그대로 화면에 들어가도 스크립트가 되지 않는다. */
      var STRICT_L = { loose: '느슨하게', tight: '엄격하게', custom: '직접 조정' };
      var mk = q.get('mk'), days = parseInt(q.get('days'), 10), hits = parseInt(q.get('hits'), 10);
      var mkName = MK[mk];
      if (!mkName && mk && (/^[0-9]{6}$/.test(mk) || /^[A-Z]{1,5}$/.test(mk) ||
                            /^KRW-[A-Z0-9]{2,12}$/.test(mk) || /^[A-Z0-9]{2,20}USDT$/.test(mk))) {
        var given = (q.get('mkn') || '').slice(0, 20).replace(/[<>]/g, '').trim();
        mkName = given || mk;
      }
      var line = document.getElementById('finq-check-line');
      if (line && mk && mkName && [90, 180, 365].indexOf(days) >= 0 && hits >= 0) {
        var e2 = q.get('e2'), win = parseInt(q.get('win'), 10);
        var combo = (e2 && L.entry[e2]) ? (' + ' + L.entry[e2] + (win > 0 ? (' (' + win + '일 이내)') : ' (같은 날)')) : '';
        var st = q.get('st');
        var stTxt = STRICT_L[st] ? (' · 조건 강도 ' + STRICT_L[st]) : '';
        /* 같은 규칙도 일봉과 주봉은 성격이 완전히 다르다 — 상담에 그대로 필요하다. */
        var barQ = q.get('bar');
        var BAR_L = { day: ' (일봉)', week: ' (주봉)', month: ' (월봉)' };
        var barTxt = BAR_L[barQ] || '';
        /* ★주봉이면 성립 횟수의 단위도 '주' 다★ '6일' 이라고 적으면 실제 판정과 어긋난다. */
        var hitU = (barQ === 'month') ? '개월' : ((barQ === 'week') ? '주' : '일');
        /* 여러 종목을 한꺼번에 훑어본 사람은 더 깊게 본 것이다 — 상담에 그대로 쓰인다. */
        var scanN = parseInt(q.get('scan'), 10);
        var scanTxt = (scanN > 0 && scanN <= 200) ? (' · 다른 ' + scanN + '종목도 함께 확인함') : '';
        line.textContent = '실제 시세로 확인함 — ' + mkName + ' 최근 ' + days + '일' + barTxt + combo + stTxt +
                           ' 에서 조건 성립 ' + hits + hitU + scanTxt + ' (매매 결과·수익률 아님)';
        line.style.display = 'block';
      }
    } catch (e) { /* 표시 실패가 신청을 막지 않는다 */ }
  } catch (e) { /* 표시 실패가 신청을 막지 않는다 */ }
}());
</script>

<script>
/* 신청 전 점검 — 랜딩 '이 설정에서 알아둘 것'(#rcAudit)과 **같은 말**을 한다 (2026-08-26).
 *
 * 왜 필요한가
 *   위 규칙 문장은 모순을 피하려고 안 쓰이는 항목을 **감춘다**(자동보유선을 켜면 목표·절반매도·
 *   추적·보유선을, 보유선을 켜면 손절을). 감추기만 하면 방문자는 "내가 고른 게 왜 없지" 가 되고,
 *   더 나쁘게는 **여전히 쓰인다고 믿은 채** 신청한다. 그래서 감춘 이유를 여기서 말해 준다.
 *
 * 원칙
 *   · 랜딩과 **같은 문장**을 쓴다. 다르게 쓰면 한 사람이 두 화면에서 다른 말을 듣는다.
 *   · 시세·요율이 필요한 줄은 **가져와야만** 적는다. 못 가져오면 그 줄은 빼고 사유를 남긴다(§178).
 *   · 이 상자가 실패해도 신청은 그대로 되어야 한다 — 전부 try/catch, 폼 로직은 건드리지 않는다.
 */
(function () {
  var RULES_API = 'https://api.krai.co.kr/api/public/market-rules';
  var CANDLE_API = 'https://api.krai.co.kr/api/public/daily-candles';
  var MK = { upbit: 'coin_krw', kr: 'kr_stock', us: 'us_stock',
             spot: 'global_spot', futures: 'global_futures' };
  var KRW = { upbit: 1, kr: 1 };

  function won(v) {
    if (!isFinite(v)) return '—';
    return Math.round(v).toLocaleString('ko-KR') + '원';
  }
  /* ★통화 이름은 자산군마다 다르다★ 해외주식은 달러, 글로벌은 USDT 다.
     `currency` 만 보고 'KRW 아니면 USDT' 로 적으면 해외주식에 USDT 라고 쓰게 된다
     (다섯 자산군을 돌려 보는 검증에서 실제로 잡혔다). */
  /* 지금 링크의 값들을 그대로 두고 한 칸만 바꿔 랜딩으로 되돌려 보낸다.
     ★값을 지어내지 않는다★ 원래 링크에 없던 항목은 넣지 않는다 — 랜딩이 그 항목을
     '고르지 않음' 으로 다루도록 두는 편이 맞다. */
  /* 신청 뒤 «조건을 더 확인» 으로 돌아갈 때도 들고 온 설정을 그대로 돌려보낸다.
     ★값을 지어내지 않는다★ 받은 쿼리를 그대로 넘길 뿐이다(랜딩이 화이트리스트로 다시 거른다). */
  (function backKeepRule() {
    try {
      var a = document.getElementById('finq-more-check');
      if (!a || !location.search) return;
      a.setAttribute('href', '/finqai.php' + location.search + '#ruleCheck');
    } catch (e) { /* 링크를 못 고쳐도 화면은 그대로 동작한다 */ }
  }());

  function fixHref(q, key, val) {
    try {
      var q2 = new URLSearchParams(q.toString());
      var was = q.get(key);
      q2.set(key, String(val));
      q2.set('from', 'trialfix');
      /* ★무엇을 바꿨는지도 함께 보낸다★ 값만 바꿔 보내면 돌아간 사람은
         "왜 값이 달라졌지?" 가 된다. 랜딩이 그대로 말해 줄 수 있게 담는다.
         (랜딩은 이 값도 화이트리스트로 다시 거른다 — 그대로 믿지 않는다) */
      if (was) q2.set('fx', key + ':' + was + ':' + val);
      return '/finqai.php?' + q2.toString() + '#builder';
    } catch (e) { return ''; }
  }

  /* ★랜딩과 같은 식이어야 한다★ 두 화면이 다른 금액을 말하면 방문자는 어느 쪽을
     믿어야 할지 모른다. 교차 검증기가 두 값을 맞춰 본다.
     ★투자금으로 풀리지 않는 것은 넣지 않는다★ 차수 물타기가 그렇다 —
       1회 금액 = 투자금 ÷ 분할 횟수라 투자금을 늘리면 필요액도 같이 늘어난다. */
  function minCapital(rule, ref, splits, q) {
    if (!rule || !isFinite(ref) || ref <= 0 || !(splits >= 1)) return null;
    var need = 0, why = '';
    var bump = function (v, reason) {
      if (isFinite(v) && v > need) { need = v; why = reason; }
    };
    var unitName = rule.integer_qty ? '주' : '개';

    var perMin = 0;
    if (rule.integer_qty) perMin = Math.max(perMin, ref);
    if (rule.min_order_amount > 0) perMin = Math.max(perMin, rule.min_order_amount);
    if (perMin > 0) {
      bump(perMin * splits,
           (splits > 1 ? (splits + '회로 나눠 사려면 1회가 ') : '1회 주문이 ') +
           ((rule.integer_qty && ref >= rule.min_order_amount)
              ? ('1' + unitName + ' 값 이상') : '최소 주문금액 이상') + ' 이어야 합니다');
    }

    var sc = parseInt(q.get('ss'), 10);
    if (isFinite(sc) && sc > 1) {
      var byMin = (rule.min_order_amount > 0) ? (sc * rule.min_order_amount) : 0;
      var byQty = rule.integer_qty ? (sc * ref) : 0;
      var v = Math.max(byMin, byQty);
      if (v > 0) {
        bump(v, '청산을 ' + sc + '조각으로 나누려면 조각마다 ' +
             (byQty >= byMin ? ('1' + unitName + ' 이상') : '최소 주문금액 이상') + ' 이어야 합니다');
      }
    }

    var ac = parseFloat(q.get('ac'));
    if (rule.min_order_amount > 0 && isFinite(ac) && ac > 0 && ac < 100 &&
        q.get('af') && q.get('as')) {
      var frac = (ac / 100) * Math.pow(1 - ac / 100, 5);
      if (frac > 0) {
        bump(rule.min_order_amount / frac,
             '자동보유선이 6단계까지 갈 때도 그 단계에서 파는 금액이 최소 주문금액을 넘어야 합니다');
      }
    }
    return need > 0 ? { need: need, why: why } : null;
  }

  function curName(src, rule) {
    if (rule.currency === 'KRW') return '원';
    return (src === 'us') ? '달러' : 'USDT';
  }

  /* 최소 주문금액은 정수다 — fmtNum 처럼 소수를 붙이면 없는 자릿수를 말하게 된다
     (랜딩 비교표에서 '10.0USDT' 로 나왔던 것과 같은 문제) */
  function minTxt(src, rule) {
    var mo = Number(rule.min_order_amount || 0);
    var t = (mo >= 1000) ? Math.round(mo).toLocaleString('ko-KR') : String(parseFloat(mo.toFixed(2)));
    return t + (rule.currency === 'KRW' ? '원' : (' ' + curName(src, rule)));
  }

  function dur(sec) {
    var h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
    if (h && m) return h + '시간 ' + m + '분';
    if (h) return h + '시간';
    return m + '분';
  }

  /* ★찾아낸 문제를 신청서에도 담는다★ 화면은 "그 매도가 거부됩니다" 라고 말해 주는데,
     그 사실이 **신청서에는 하나도 실리지 않았다** — 상담 담당자는 같은 문제를 처음부터
     다시 찾아야 했다. 문장이 아니라 **코드**만 담는다(길이·형식이 흔들리지 않게).
     ★없는 문제를 담지 않는다★ 화면에 뜬 것만, 그리고 화면과 같은 판정으로만 담는다. */
  var WARN_CODE = [
    [/자동보유선이 매도를 전담/, 'ah_replaces'],
    [/보유선이 손절을 대체/, 'hold_replaces'],
    [/레버리지/, 'leverage'],
    [/주문이 거부됩니다/, 'min_order'],
    [/주문이 나가지 않습니다/, 'under_one'],
    [/그 매도가 거부됩니다/, 'min_sell'],
    [/하루 장에 다 나가지 못합니다/, 'over_session'],
    [/차까지만<\/b> 채울 수 있습니다/, 'tier_budget'],
    [/투자금이 최소 .* 이어야 합니다/, 'min_capital'],
    [/금액·수량 점검은 하지 않았습니다/, 'skipped_fx']
  ];

  function warnsSync(items) {
    try {
      var el = document.getElementById('rc_warns');
      if (!el) return;
      var codes = [];
      items.forEach(function (it) {
        WARN_CODE.forEach(function (pair) {
          if (pair[0].test(it.t) && codes.indexOf(pair[1]) < 0) codes.push(pair[1]);
        });
      });
      el.value = codes.join(',');
    } catch (e) { /* 담기 실패가 신청을 막지 않는다 */ }
  }

  function drawChecked(chk) {
    var box = document.getElementById('finq-checked');
    var head = document.getElementById('finq-checked-head');
    var list = document.getElementById('finq-checked-list');
    if (!box || !head || !list) return;
    if (!chk || !chk.length) { box.style.display = 'none'; list.innerHTML = ''; return; }
    var hits = 0, oks = 0;
    chk.forEach(function (x) { if (x.s === 'hit') hits++; else if (x.s === 'ok') oks++; });
    head.textContent = '확인한 것 ' + chk.length + '가지 — 걸림 ' + hits +
                       ' · 이상 없음 ' + oks + ' · 해당 없음 ' + (chk.length - hits - oks) +
                       '(고르지 않으신 설정)';
    list.innerHTML = chk.map(function (x) {
      var color = x.s === 'hit' ? '#c0392b' : '#8b95a1';
      var w = x.s === 'hit' ? '800' : '600';
      var pre = x.s === 'hit' ? '! ' : (x.s === 'ok' ? '\u2713 ' : '\u2013 ');
      return '<li style="font-size:11px;font-weight:' + w + ';color:' + color +
             ';line-height:1.6">' + pre + x.n + '</li>';
    }).join('');
    box.style.display = 'block';
  }

  /* 신청 버튼 바로 위 요약 — ★같은 판정을 두 번 계산하지 않는다★ 위 점검 목록이 이미 고른
     `warn` 들을 그대로 센다. 따로 세면 두 곳이 다른 개수를 말하는 날이 온다.
     ★막지 않는다★ 알고 신청하는 것은 고객의 선택이다. 다만 모르고 신청하게 두지 않는다. */
  function drawWarnSum(items) {
    var el = document.getElementById('finq-warnsum');
    if (!el) return;
    var warns = (items || []).filter(function (it) { return it.k === 'warn'; });
    if (!warns.length) { el.style.display = 'none'; el.innerHTML = ''; return; }
    el.innerHTML = '지금 설정에는 <b>걸리는 것이 ' + warns.length + '가지</b> 있습니다 — ' +
      '그대로 신청하시면 체험 계좌에서 <b>주문이 나가지 않을 수 있습니다</b>. ' +
      '<a href="#finq-audit">위에서 무엇이 걸리는지 보기</a> ' +
      '<span style="opacity:.85">(그래도 신청하실 수 있고, 상담 때 같이 봐 드립니다.)</span>';
    el.style.display = 'block';
  }

  function draw(items, reason, chk) {
    var box = document.getElementById('finq-audit');
    var list = document.getElementById('finq-audit-list');
    var note = document.getElementById('finq-audit-note');
    drawWarnSum(items);
    if (!box || !list) return;
    if (!items.length && !reason) { box.style.display = 'none'; return; }
    list.innerHTML = items.map(function (it) {
      var color = it.k === 'warn' ? '#a5342a' : '#4b5563';
      var bg = it.k === 'warn' ? '#fff4f3' : '#fafafa';
      var bd = it.k === 'warn' ? '#f3c9c4' : '#eceff3';
      var mark = it.k === 'warn' ? '!' : '·';
      /* ★체험 화면에는 칩이 없다★ 그래서 여기서는 값을 바꿀 수 없다 —
         **그 설정을 담아 랜딩으로 되돌려 보내는 링크**가 답이다.
         랜딩은 쿼리로 들어온 값을 다시 화이트리스트로 걸러 복원하고 바로 확인까지 돈다. */
      return '<li style="position:relative;padding:7px 9px 7px 24px;margin-bottom:5px;' +
             'border-radius:7px;font-size:12px;font-weight:600;line-height:1.6;color:' + color +
             ';background:' + bg + ';border:1px solid ' + bd + '">' +
             '<span style="position:absolute;left:9px;top:7px;font-weight:800">' + mark + '</span>' +
             it.t +
             (it.fix ? ('<br><a class="fix" href="' + it.fix.href + '">' + it.fix.label + '</a>') : '') +
             '</li>';
    }).join('');
    if (note) note.textContent = reason || '';
    warnsSync(items);
    drawChecked(chk);
    box.style.display = 'block';
  }

  try {
    var q = new URLSearchParams(location.search);
    var afQ = q.get('af'), asQ = q.get('as'), acQ = q.get('ac');
    var ahOn = (['2', '3', '5'].indexOf(afQ) >= 0 && ['2', '3', '5'].indexOf(asQ) >= 0
                && ['20', '30', '50'].indexOf(acQ) >= 0);
    var hlQ = q.get('hl');
    var holdOn = (['3', '5', '10', '20'].indexOf(hlQ) >= 0);
    var tpQ = q.get('tp');
    var SL = { '2': '1.5', '3': '2', '5': '3', '10': '5' };
    var slQ = SL[tpQ];
    var hfQ = q.get('hf'), traQ = q.get('tra'), trdQ = q.get('trd');
    var items = [];
    /* ★랜딩과 같은 이름·같은 세 가지 상태★ 걸림(!) · 이상 없음(✓) · 해당 없음(–).
       '해당 없음' 을 '이상 없음' 으로 적지 않는다 — 안 고른 설정은 검사한 게 아니다. */
    var chk = [];
    var mark = function (name, state) { chk.push({ n: name, s: state }); };

    /* (0) 이 자산군, 체험 중에 실계좌로 되나 ---------------------------------
       ★신청 직전 화면이 이 말을 한 번도 한 적이 없다★ (실측: `trial.php` 에 '실계좌' 라는
       글자 자체가 없었다.) 랜딩은 요금표와 연동 목록에서 두 번 말하지만,
       **빌더에서 바로 신청하러 온 사람은 그 문단을 지나쳐 온다.**
       체험 등급의 실계좌 자산군은 국내주식·코인 둘뿐이고(`LICENSE_TIERS['trial'].asset_classes`),
       모의는 다섯 자산군이 다 열려 있다(`asset_classes_mock`). 그 차이를 모른 채 해외주식·글로벌로
       규칙을 만들어 오면, 신청한 뒤에야 「등급 업그레이드가 필요합니다」 를 만난다.
       ★겁주지 않는다★ 체험 자체는 모의투자라 이 자산군도 그대로 써 볼 수 있다 —
       할 수 있는 것을 먼저 적고, 안 되는 것을 그 다음에 적는다.
       ★자산군을 안 들고 왔으면 아무 말도 하지 않는다★ 지어내지 않는다. */
    var ASSET = { upbit: '코인', kr: '국내주식', us: '해외주식',
                  spot: '글로벌 현물', futures: '글로벌 선물' };
    /* 체험 등급에서 실계좌로 연동되는 자산군 — 랜딩 요금표와 **같은 기준**.
       (원화 자산군 판정 `KRW` 와 우연히 같은 두 개지만 **뜻이 다르다**. 따로 둔다.) */
    var LIVE_OK = { upbit: 1, kr: 1 };
    /* 다섯 이름 모두 받침으로 끝나 은/을 로 붙는다(코인·주식·현물·선물) — 조사 분기가 필요 없다. */
    var srcQ = q.get('src'), assetName = ASSET[srcQ] || '';
    if (!assetName) {
      mark('체험 중 실계좌', 'na');
    } else if (LIVE_OK[srcQ]) {
      mark('체험 중 실계좌', 'ok');
      items.push({ k: 'mute', t: '<b>' + assetName + '</b> 은 <b>체험 중에도 실계좌 연동</b>이 ' +
        '가능한 자산군입니다. 체험 자체는 <b>모의투자</b>로 시작하니, 먼저 돌려 보고 정하시면 됩니다.' });
    } else {
      mark('체험 중 실계좌', 'hit');
      items.push({ k: 'mute', t: '무료체험은 <b>모의투자</b>라 <b>' + assetName + '</b> 도 ' +
        '그대로 써 보실 수 있습니다. 다만 <b>체험 중 실계좌 연동은 국내주식·코인까지</b>라, ' +
        '<b>' + assetName + '</b> 은 체험 기간에 <b>실계좌로는 연결되지 않습니다</b> — ' +
        '실계좌 연동은 상담에서 안내드립니다.',
        /* `live=1` 은 «체험이 끝난 뒤 실계좌로 연동하고 싶다» 는 뜻이다 — 상담 화면이 그 문장을 만든다 */
        fix: { href: '/consult.php?cat=pricing&live=1&asset=' + encodeURIComponent(assetName),
               label: '이 자산군으로 상담 남기기' } });
    }

    /* (1) 고른 것이 쓰이지 않는 경우 — 랜딩과 같은 문장 */
    if (ahOn && slQ) {
      var unused = ['목표 +' + tpQ + '%'];
      if (['1', '2', '3', '5'].indexOf(hfQ) >= 0) unused.push('절반매도 +' + hfQ + '%');
      if (['0.5', '1', '2', '3'].indexOf(traQ) >= 0 && ['0.3', '0.5', '1', '2'].indexOf(trdQ) >= 0) {
        unused.push('추적 손절');
      }
      if (holdOn) unused.push('보유선 -' + hlQ + '%');
      mark('대체 관계', 'hit');
      items.push({ k: 'mute', t: '<b>자동보유선이 매도를 전담합니다.</b> 그래서 ' +
        unused.join(' · ') + ' 은(는) <b>쓰이지 않습니다.</b> 급락 대비로 <b>손절 -' + slQ +
        '%</b> 만 함께 작동합니다.' });
    } else if (holdOn && slQ) {
      mark('대체 관계', 'hit');
      items.push({ k: 'mute', t: '<b>보유선이 손절을 대체합니다.</b> 고르신 손절 -' + slQ +
        '% 는 쓰이지 않고 <b>보유선 -' + hlQ + '%</b> 에서 끊습니다 — ' +
        '한 번에 잃을 수 있는 금액이 그만큼 커집니다.' });
    } else {
      mark('대체 관계', 'na');
    }

    /* (2) 투자금을 몇 번에 나눠 넣는지 — 시세가 없어도 말할 수 있다 */
    /* ★`inv` 는 상담 자료의 «칸»(500 = 500만원 이하)이라 금액 계산에 쓰면 안 된다★
       금액 점검은 아래 `invK`(점검 전용 정확한 금액)로만 한다. 없으면 점검하지 않는다 —
       구간의 위·아래 끝을 금액인 척 쓰면 없는 경고를 만들거나 있는 경고를 감춘다. */
    var spQ = parseInt(q.get('sp'), 10);
    var splits = (isFinite(spQ) && spQ >= 1 && spQ <= 20) ? spQ : 0;
    var per = 0;

    /* ★랜딩에서 환율을 넣으신 분★ 달러 자산군도 금액 점검을 할 수 있다.
       ★지어내지 않는다★ 값이 없거나 100~10,000원 밖이면 예전처럼 점검을 건너뛴다.
       ★상담 자료와 섞지 않는다★ `invk` 는 점검 전용이라 총투자금 칸(`inv`)을 고르지 않는다. */
    var fxQ = parseFloat(q.get('fx'));
    var fxOk = (isFinite(fxQ) && fxQ >= 100 && fxQ <= 10000) ? fxQ : 0;
    var invkQ = parseFloat(q.get('invk'));
    /* ★`invk` 는 환율이 있을 때만 오는 값이 아니다★ 원화 자산군에서도 «점검 전용 정확한
       금액» 으로 온다. 예전에는 `fxOk` 가 있어야만 받아, 원화 자산군은 **구간(`inv`)을
       금액으로 착각한 채** 점검했다 — 「투자금 500원 … 주문이 거부됩니다」(라이브 실측). */
    var invK = (isFinite(invkQ) && invkQ > 0) ? invkQ : 0;
    var perK = (invK && splits) ? (invK / splits) : 0;
    per = perK;      /* 원화도 정확한 금액으로 — 판정식은 그대로 둔다 */
    if (per > 0 && splits > 1) {
      items.push({ k: 'mute', t: '투자금 ' + won(invK) + ' 을 ' + splits + '번에 나눠 <b>1회 ' +
        won(per) + '</b> 씩 주문합니다.' });
    }

    if (items.length) draw(items, '');   /* 아직 시세·요율 전 — 확인 목록은 검사 뒤에 */

    /* (3) 시세·요율이 필요한 줄 — 가져와야만 적는다 */
    var src = q.get('src'), mk = q.get('mk');
    if (!MK[src] || !mk) {
      /* ★조용한 것과 괜찮은 것은 다르다★ 빌더에서 바로 신청하러 오면 종목이 없어
         최소 주문금액·1주 미만·왕복 비용·레버리지를 **하나도 점검하지 못한다**. 그런데 화면은
         아무 말도 하지 않아, 규칙 요약만 보고 "걸리는 게 없구나" 로 읽힌다(14회차에 `src` 가
         빠졌을 때와 똑같이 위험한 침묵이다).
         ★맨손으로 온 사람에게는 그대로 조용하다★ 규칙조차 없으면 할 말이 없다 — 지어내지 않는다. */
      /* ★'투자금을 넣었는가' 로 가르면 안 된다★ 빌더에서 바로 오면 투자금도 없어서
         `items` 가 비고, 그러면 정작 안내가 필요한 사람에게 안 뜬다(실측으로 잡았다).
         **규칙을 골라 온 사람인가**(진입 조건이 실려 있는가)로 가른다. */
      if (q.get('entry')) {
        items.push({ k: 'mute', t: '아직 <b>종목을 고르지 않으셔서</b> 최소 주문금액 · 1' +
          '주(개) 미만 · 왕복 비용 · 레버리지는 <b>점검하지 못했습니다</b> — ' +
          '없는 값을 지어내지 않습니다. 종목까지 확인해 보시면 이 자리에 그 결과가 담깁니다.',
          /* ★고르던 것을 잃지 않게 한다★ 그냥 `#builder` 로 보내면 빈 화면이 열려
             방금 만든 규칙을 처음부터 다시 골라야 한다. **들고 온 쿼리를 그대로** 넘기면
             랜딩이 그 설정으로 복원한다(tp·sp·gap·hl·ss/sg·af/as/ac·dct/dcd/dcm·tra/trd·pxp…).
             ★지어내지 않는다★ 여기서 값을 만들지 않고, 받은 것을 그대로 돌려보낸다. */
          fix: { href: '/finqai.php' + (location.search || '') + '#builder',
                 label: '고르신 규칙 그대로 종목까지 확인해 보기' } });
        draw(items, '');
      }
      return;                                    /* 시세가 없으니 여기서 끝난다 */
    }
    var gapQ = parseInt(q.get('gap'), 10);
    var dctQ = q.get('dct'), dcdQ = q.get('dcd'), dcmQ = q.get('dcm');
    var dcaOn = (['2', '3', '5', '10'].indexOf(dctQ) >= 0 && ['1', '2', '3', '5'].indexOf(dcdQ) >= 0
                 && ['1', '1.5', '2'].indexOf(dcmQ) >= 0);
    /* ★환산 투자금도 시세가 있어야 잰다★ 이 줄이 원화 투자금만 보고 있어서, 환율을 넣고 와도
       시세를 안 받아 `priceOk` 가 false 가 되고 점검이 조용히 건너뛰어졌다(실측으로 잡았다). */
    var needPrice = (per > 0) || (perK > 0) || dcaOn;
    var jobs = [fetch(RULES_API).then(function (r) { return r.json(); })];
    jobs.push(needPrice
      ? fetch(CANDLE_API + '?code=' + encodeURIComponent(mk) + '&days=20&market=' + MK[src])
          .then(function (r) { return r.json(); })
      : Promise.resolve(null));

    Promise.all(jobs).then(function (got) {
      var rule = ((got[0] || {}).rules || {})[src];
      if (!rule) { draw(items, '주문 규칙을 불러오지 못해 금액 점검은 생략했습니다.'); return; }
      var rows = (got[1] || {}).candles || [];
      var ref = rows.length ? Number(rows[rows.length - 1].close) : 0;
      var priceOk = isFinite(ref) && ref > 0;
      var qUnit = rule.integer_qty ? '주' : '개';
      var krw = !!KRW[src];

      /* 최소 주문금액 · 1주 미만 — 랜딩과 같은 판단.
         ★환율이 있으면 달러 자산군도 원화로 환산해 같은 길을 태운다★ 판단을 두 벌로 나누면
         한쪽만 고치게 된다. 값만 원화로 바꾸고 **판정식은 그대로** 둔다. */
      var useFx = (!krw && perK > 0 && priceOk);
      var amtW = invK;
      var perW = krw ? per : perK;
      var refW = krw ? ref : (ref * fxOk);
      var minW = krw ? rule.min_order_amount : (rule.min_order_amount * fxOk);
      if ((krw && per > 0 && priceOk) || useFx) {
        mark('최소 주문금액', rule.min_order_amount > 0
          ? ((perW < minW) ? 'hit' : 'ok') : 'na');
        mark('1' + qUnit + ' 미만', rule.integer_qty
          ? ((Math.floor(perW / refW) <= 0) ? 'hit' : 'ok') : 'na');
        if (rule.min_order_amount > 0 && perW < minW) {
          items.push({ k: 'warn', t: '1회 주문금액 ' + won(perW) + ' 이 ' + rule.label +
            ' 최소 주문금액 ' + won(minW) + ' 에 못 미쳐 <b>주문이 거부됩니다.</b>' });
        } else if (rule.integer_qty && Math.floor(perW / refW) <= 0) {
          var okSp = Math.floor(amtW / refW);      /* 투자금 ÷ 1주 값 = 최대 분할 횟수 */
          items.push({ k: 'warn', t: '1회 주문금액 ' + won(perW) + ' 이 1' + qUnit + ' 값(' +
            won(refW) + ')에 못 미쳐 <b>주문이 나가지 않습니다.</b> 투자금을 늘리거나 분할 횟수를 줄여 주세요.',
            fix: (okSp >= 1 && okSp < splits)
              ? { href: fixHref(q, 'sp', okSp), label: '분할을 ' + okSp + '회로 줄여 다시 확인' } : null });
        }
        /* ★어느 환율로 잰 값인지 같은 자리에서 밝힌다★ 원화처럼 보이는 숫자가 사실은 환산값이다 */
        if (useFx) {
          items.push({ k: 'mute', t: '위 금액은 <b>' + curName(src, rule) + '</b> 값을 ' +
            '<b>직접 넣으신 환율 ' + Math.round(fxOk).toLocaleString('ko-KR') + '원</b>으로 환산한 것입니다 — ' +
            '화면이 환율을 지어내지 않습니다. 실제 환전에는 스프레드가 붙어 이보다 불리할 수 있고, ' +
            '증권사 환전 수수료는 위 비용에 들어 있지 않습니다.' });
        }
      }

      /* ★체험 화면은 비용을 한 번도 말한 적이 없다★ 상담 전에 알아야 하는 사실이고,
         자산군마다 두 배 넘게 차이 난다(국내주식은 매도세 0.15% 가 붙는다). */
      var fee = Number(rule.commission_rate || 0) * 100;
      var tax = Number(rule.sell_tax_rate || 0) * 100;
      var trim = function (v) { return String(parseFloat(v.toFixed(4))); };
      items.push({ k: 'mute', t: rule.label + ' 은 사고 다시 팔 때 <b>왕복 ' +
        trim(2 * fee + tax) + '%</b> 가 듭니다 (수수료 ' + trim(fee) + '%×2' +
        (tax > 0 ? (' + 매도세 ' + trim(tax) + '%') : '') +
        ' · 무료체험 모의투자 계좌 기준).' });

      /* ★체험 화면은 손실을 한 번도 말한 적이 없다★ 상담 전에 가장 먼저 알아야 하는
         숫자인데, 지금까지는 규칙 문장에 '손절 -2%' 라고만 적혀 있었다. 퍼센트만 보면
         얼마인지 감이 오지 않는다 — 랜딩과 **같은 식**으로 금액까지 말한다.
         ★실제로 끊기는 선으로 계산한다★ 보유선을 켜면 보유선, 자동보유선을 켜면 손절. */
      if (krw && per > 0 && priceOk && slQ) {
        var slPct = (!ahOn && holdOn) ? parseFloat(hlQ) : parseFloat(slQ);
        var qty1 = rule.integer_qty ? Math.floor(per / ref) : (per / ref);
        var totQty = qty1 * splits;
        if (totQty > 0 && isFinite(slPct) && slPct > 0) {
          var buyAmt = totQty * ref;
          var slPx = ref * (1 - slPct / 100);
          var sellAmt = totQty * slPx;
          var lossAll = (buyAmt - sellAmt) +
                        buyAmt * rule.commission_rate +
                        sellAmt * rule.commission_rate +
                        sellAmt * rule.sell_tax_rate;
          var lossR = buyAmt > 0 ? (lossAll / buyAmt) : 0;
          var lineName = (!ahOn && holdOn) ? ('보유선 -' + hlQ + '%') : ('손절 -' + slQ + '%');
          items.push({ k: 'mute', t: '<b>' + lineName + '</b> 에 걸리면 손실은 <b>' + won(lossAll) +
            '</b> (들어간 돈 ' + won(buyAmt) + ' 의 ' + (lossR * 100).toFixed(2) +
            '%, 사고파는 비용 포함) 입니다.' });
          /* 연달아 걸리면 — 예측이 아니라 곱셈이다. 랜딩과 같은 말을 한다. */
          if (lossR > 0 && lossR < 1) {
            var left3 = Math.pow(1 - lossR, 3);
            items.push({ k: 'mute', t: '<b>3번 연속</b>이면 <b>' + won(buyAmt * (1 - left3)) +
              '</b> (' + ((1 - left3) * 100).toFixed(2) + '%) 이고, 제자리로 돌아오려면 <b>+' +
              ((1 / left3 - 1) * 100).toFixed(2) + '%</b> 가 올라야 합니다 — ' +
              '<b>그렇게 된다는 예측이 아니라</b> 그 일이 일어나면 산수로 얼마인지입니다.' });
          }
        }
      }

      /* ★레버리지는 통화와 상관없이 말할 수 있는 사실이다★ 글로벌 선물은 3배다.
         금액을 못 말한다고 이 사실까지 빠지면, 가장 위험한 자산군에서 화면이 가장 조용해진다.
         (랜딩 손실 한도가 이걸 몰라 손실을 3분의 1 로 말하던 것을 방금 회차에 고쳤다) */
      /* ★환율로 이미 잰 경우를 빼야 한다★ 안 그러면 위에서 판정한 항목을 여기서 'na' 로
         **한 번 더** 적어 목록에 같은 이름이 두 줄 생긴다(실측으로 잡았다). */
      if (!(krw && per > 0 && priceOk) && !useFx) {
        /* 통화가 달라 금액을 못 재면 '이상 없음' 이 아니라 '해당 없음' 이다 */
        mark('최소 주문금액', 'na');
        mark('1' + qUnit + ' 미만', 'na');
      }

      /* ★막힌다는 말로 끝내지 않는다★ 얼마면 되는지까지 말한다(랜딩과 같은 문장) */
      if (krw && per > 0 && priceOk) {
        var cap = minCapital(rule, ref, splits, q);
        if (cap) {
          var capOk = invK > 0 && invK >= cap.need;
          items.push({ k: capOk ? 'mute' : 'warn',
            t: (capOk
                 ? ('지금 투자금이면 이 설정이 다 돌아갑니다 — 최소 <b>' + won(cap.need) +
                    '</b> 이상이면 됩니다')
                 : ('이 설정이 다 돌아가려면 투자금이 최소 <b>' + won(cap.need) +
                    '</b> 이어야 합니다 (지금 ' + won(invK) + ')')) +
               ' · ' + cap.why + '.' });
          mark('필요 투자금', capOk ? 'ok' : 'hit');
        } else {
          mark('필요 투자금', 'na');
        }
      } else {
        mark('필요 투자금', 'na');
      }

      var levN = Number(rule.leverage || 1);
      mark('레버리지', (levN > 1) ? 'hit' : 'na');
      if (levN > 1) {
        items.push({ k: 'warn', t: '<b>' + rule.label + '은 레버리지 ' + levN + '배</b>입니다 — ' +
          '같은 가격 움직임에도 <b>이익도 손실도 ' + levN + '배</b>로 커지고, 실제로 묶이는 돈은 ' +
          '주문금액의 <b>' + levN + '분의 1</b>입니다.' });
      }

      /* ★금액 점검을 건너뛰었으면 그렇게 말한다★ 달러 자산군은 신청서의 투자금(원화)과
         통화가 달라 1회 금액·손실을 계산하지 않는다. 아무 말도 안 하면 '걸리는 게 없다' 로
         읽힌다 — 조용한 것과 괜찮은 것은 다르다(§178). */
      if (!krw && !useFx) {
        items.push({ k: 'mute', t: '이 자산군은 <b>' + curName(src, rule) +
          '</b> 로 거래돼 신청서의 투자금(원화)과 통화가 다릅니다 — ' +
          '<b>금액·수량 점검은 하지 않았습니다</b>(환율을 지어내지 않습니다). ' +
          (rule.min_order_amount > 0
            ? ('참고로 최소 주문금액은 <b>' + minTxt(src, rule) + '</b> 입니다.')
            : '') });
      }

      /* 분할이 하루 장을 넘긴다 */
      if (!(splits > 1 && isFinite(gapQ) && gapQ > 0 && !rule.always_open)) {
        mark('분할 매수 시간', 'na');
      }
      if (splits > 1 && isFinite(gapQ) && gapQ > 0 && !rule.always_open) {
        var totalS = (splits - 1) * gapQ, sess = Number(rule.session_seconds || 0);
        mark('분할 매수 시간', (sess > 0) ? ((totalS > sess) ? 'hit' : 'ok') : 'na');
        if (sess > 0 && totalS > sess) {
          var GAPS = [3600, 1800, 300, 30], okGap = 0;
          for (var gi = 0; gi < GAPS.length; gi++) {
            if ((splits - 1) * GAPS[gi] <= sess) { okGap = GAPS[gi]; break; }
          }
          items.push({ k: 'warn', t: '분할 매수가 다 나가는 데 <b>' + dur(totalS) +
            '</b> 이 걸리는데 ' + rule.label + ' 정규장은 <b>' + dur(sess) +
            '</b> 입니다 — <b>하루 장에 다 나가지 못합니다.</b>',
            fix: okGap ? { href: fixHref(q, 'gap', okGap), label: '간격을 ' + dur(okGap) + ' 으로 좁혀 다시 확인' } : null });
        }
      }

      /* ★파는 쪽도 최소 주문금액에 걸린다★ 랜딩이 회차 29에서 연 점검인데 체험에는 없었다.
         모의투자 계좌의 판정은 매수·매도를 가리지 않는다 — 조각이 작으면 그 매도가 거부된다. */
      if (!(krw && per > 0 && priceOk && rule.min_order_amount > 0)) mark('청산 조각', 'na');
      if (krw && per > 0 && priceOk && rule.min_order_amount > 0) {
        var scT = parseInt(q.get('ss'), 10);
        if (!(isFinite(scT) && scT > 1)) mark('청산 조각', 'na');
        if (isFinite(scT) && scT > 1) {
          var totT = (rule.integer_qty ? Math.floor(per / ref) : (per / ref)) * splits;
          var eachT = rule.integer_qty ? Math.floor(totT / scT) : (totT / scT);
          mark('청산 조각', (totT > 0 && eachT * ref < rule.min_order_amount) ? 'hit' : 'ok');
          if (totT > 0 && eachT * ref < rule.min_order_amount) {
            var SS2 = [10, 5, 3], okSs2 = 0;
            for (var s2 = 0; s2 < SS2.length; s2++) {
              var q3 = rule.integer_qty ? Math.floor(totT / SS2[s2]) : (totT / SS2[s2]);
              if (q3 * ref >= rule.min_order_amount) { okSs2 = SS2[s2]; break; }
            }
            items.push({ k: 'warn', t: '청산을 ' + scT + '조각으로 나누면 한 조각이 <b>' +
              won(eachT * ref) + '</b> 인데, ' + rule.label + ' 최소 주문금액은 ' +
              won(rule.min_order_amount) + ' 입니다 — <b>그 매도가 거부됩니다.</b>',
              fix: (okSs2 && okSs2 < scT)
                ? { href: fixHref(q, 'ss', okSs2), label: '조각을 ' + okSs2 + '회로 줄여 다시 확인' } : null });
          }
        }
      }

      /* 차수 물타기를 투자금으로 못 채운다 — 랜딩과 **같은 산수** */
      if (!(krw && dcaOn && per > 0 && priceOk)) mark('물타기 예산', 'na');
      if (krw && dcaOn && per > 0 && priceOk) {
        var tiers = parseInt(dctQ, 10), drop = parseFloat(dcdQ), mult = parseFloat(dcmQ);
        var px = ref, amtT = per, spent = 0, overAt = 0;
        for (var t = 1; t <= tiers; t++) {
          if (t > 1) { px = px * (1 - drop / 100); amtT = amtT * mult; }
          var qy = rule.integer_qty ? Math.floor(amtT / px) : (amtT / px);
          spent += qy * px;
          if (!overAt && invK > 0 && spent > invK) overAt = t;
        }
        mark('물타기 예산', overAt ? 'hit' : 'ok');
        if (overAt) {
          var DCT2 = [10, 5, 3, 2], okDct2 = 0, fitN2 = overAt - 1;
          for (var d2 = 0; d2 < DCT2.length; d2++) {
            if (DCT2[d2] <= fitN2) { okDct2 = DCT2[d2]; break; }
          }
          items.push({ k: 'warn', t: '차수 물타기를 ' + tiers + '차까지 채우려면 <b>' + won(spent) +
            '</b> 이 필요한데 투자금은 ' + won(invK) + ' 입니다 — <b>' + fitN2 +
            '차까지만</b> 채울 수 있습니다. <b>투자금을 늘려도 해결되지 않습니다</b> — ' +
            '1회 금액이 투자금 ÷ 분할 횟수라 필요액도 같이 늘어납니다. ' +
            '<b>차수를 줄이거나 분할 횟수를 늘려</b> 주세요.',
            fix: (okDct2 && okDct2 < tiers)
              ? { href: fixHref(q, 'dct', okDct2), label: '차수를 ' + okDct2 + '차로 줄여 다시 확인' } : null });
        }
      }

      var why = '';
      if (needPrice && !priceOk) why = '시세를 불러오지 못해 수량·금액 점검은 생략했습니다.';
      draw(items, why, chk);
    }).catch(function () {
      draw(items, '주문 규칙을 불러오지 못해 금액 점검은 생략했습니다.');
    });
  } catch (e) { /* 점검 실패가 신청을 막지 않는다 */ }
}());
</script>

<script>
/* 랜딩 규칙 맥락 → 신청서 히든 필드 (2026-08-25)
 *
 * 왜
 *   지금까지 이 페이지는 규칙을 **보여주기만** 했다. 신청 버튼을 누르면 이름·연락처·증권사만
 *   백엔드로 갔고, 랜딩에서 규칙을 만들고 실제 시세로 확인까지 해 본 맥락은 그 자리에서
 *   사라졌다. 상담원은 "이 분이 무엇을 보고 왔는지" 를 전혀 모른 채 전화를 걸었다.
 *
 * 원칙
 *   · 위 표시 스크립트와 **독립**으로 돈다 — 하나가 예외로 죽어도 다른 하나는 산다.
 *   · 화이트리스트에 없는 값은 **그 칸만 비운다**(신청 자체를 막지 않는다).
 *   · 값을 지어내지 않는다. 확인을 안 하고 온 사람은 종목·기간 칸이 빈 채로 간다.
 *   · 브라우저 값은 참고용이다 — 백엔드가 같은 화이트리스트로 다시 거른다.
 */
(function () {
  try {
    var q = new URLSearchParams(location.search);
    var SET = {
      asset:  ['stock', 'coin'],
      entry:  ['rsi', 'golden', 'volume', 'volatility', 'bollinger', 'macd',
               'px_below', 'px_above'],
      exec:   ['split', 'once', 'split5'],
      risk:   ['both', 'target', 'trailing', 'stop'],
      st:     ['loose', 'base', 'tight', 'custom'],
      bar:    ['day', 'week', 'month'],
      from:   ['builder', 'check', 'scan']
    };
    function put(id, v) {
      var el = document.getElementById(id);
      if (el && v) { el.value = v; return true; }
      return false;
    }
    function pick(param, allowed) {
      var v = q.get(param);
      return (v && allowed.indexOf(v) >= 0) ? v : '';
    }
    function num(param, lo, hi) {
      var n = parseInt(q.get(param), 10);
      return (isFinite(n) && n >= lo && n <= hi) ? String(n) : '';
    }

    var filled = 0;
    filled += put('rc_asset',  pick('asset', SET.asset))  ? 1 : 0;
    filled += put('rc_entry',  pick('entry', SET.entry))  ? 1 : 0;
    filled += put('rc_exec',   pick('exec',  SET.exec))   ? 1 : 0;
    filled += put('rc_risk',   pick('risk',  SET.risk))   ? 1 : 0;
    filled += put('rc_entry2', pick('e2',    SET.entry))  ? 1 : 0;
    filled += put('rc_strict', pick('st',    SET.st))     ? 1 : 0;
    filled += put('rc_bar',    pick('bar',   SET.bar))    ? 1 : 0;
    /* 분할 매수 간격(초) — 랜딩이 고를 수 있는 값만 */
    var gapV = q.get('gap');
    if (['30', '300', '1800', '3600'].indexOf(gapV) >= 0) filled += put('rc_gap', gapV) ? 1 : 0;
    /* 자동보유선 — 셋이 다 있을 때만 */
    var afV = q.get('af'), asV = q.get('as'), acV = q.get('ac');
    if (['2','3','5'].indexOf(afV) >= 0 && ['2','3','5'].indexOf(asV) >= 0
        && ['20','30','50'].indexOf(acV) >= 0) {
      filled += put('rc_ah_first', afV) ? 1 : 0;
      filled += put('rc_ah_step', asV) ? 1 : 0;
      filled += put('rc_ah_scale', acV) ? 1 : 0;
    }
    /* 보유선 — 손절을 대체하는 값이라 상담에서 반드시 구분되어야 한다 */
    var hlV = q.get('hl');
    if (['3', '5', '10', '20'].indexOf(hlV) >= 0) filled += put('rc_hold', hlV) ? 1 : 0;
    /* 분할 매도 — 조각 수와 간격은 짝이다 */
    var ssV = q.get('ss'), sgV = q.get('sg');
    if (['3', '5', '10'].indexOf(ssV) >= 0 && ['30', '300', '1800', '3600'].indexOf(sgV) >= 0) {
      filled += put('rc_ssell', ssV) ? 1 : 0;
      filled += put('rc_ssell_gap', sgV) ? 1 : 0;
    }
    /* 절반매도 · 반복매매 — 화면 칩에 있는 값만. 0 도 뜻이 있는 값이다(무제한) */
    var hfV = q.get('hf');
    if (['1', '2', '3', '5'].indexOf(hfV) >= 0) filled += put('rc_half', hfV) ? 1 : 0;
    var rcV = q.get('rc');
    if (['0', '3', '5', '10'].indexOf(rcV) >= 0) filled += put('rc_recur', rcV) ? 1 : 0;
    /* 지정가 기준 % — 조건이 지정가일 때만 뜻이 있다 */
    var pxpV = q.get('pxp');
    if (['1', '3', '5', '10'].indexOf(pxpV) >= 0) filled += put('rc_px_pct', pxpV) ? 1 : 0;
    /* 차수 물타기 — 셋이 다 있을 때만. 반쪽은 엔진이 켜지 않는다 */
    var DT = ['2', '3', '5', '10'], DD = ['1', '2', '3', '5'], DM = ['1', '1.5', '2'];
    var dt = q.get('dct'), dd = q.get('dcd'), dm = q.get('dcm');
    if (DT.indexOf(dt) >= 0 && DD.indexOf(dd) >= 0 && DM.indexOf(dm) >= 0) {
      filled += put('rc_dca_tiers', dt) ? 1 : 0;
      filled += put('rc_dca_drop', dd) ? 1 : 0;
      filled += put('rc_dca_mult', dm) ? 1 : 0;
    }
    /* 추적 손절 — 랜딩 칩에 있는 값만, 그리고 **둘 다 있을 때만** 담는다 */
    var TR_ARM = ['0.5', '1', '2', '3'], TR_DIST = ['0.3', '0.5', '1', '2'];
    var trArm = q.get('tra'), trDist = q.get('trd');
    if (TR_ARM.indexOf(trArm) >= 0 && TR_DIST.indexOf(trDist) >= 0) {
      filled += put('rc_tr_arm', trArm) ? 1 : 0;
      filled += put('rc_tr_dist', trDist) ? 1 : 0;
    }
    /* 분할 횟수 — 프로그램이 실제로 받는 범위(1~20)와 같게 거른다 */
    filled += put('rc_splits', num('sp', 1, 20)) ? 1 : 0;
    /* 목표 수익 %(손절은 짝으로 정해진다) — 랜딩이 고를 수 있는 값만 */
    var tpV = q.get('tp');
    if (['2', '3', '5', '10'].indexOf(tpV) >= 0) filled += put('rc_tp', tpV) ? 1 : 0;
    filled += put('rc_from',   pick('from',  SET.from))   ? 1 : 0;
    filled += put('rc_win',    num('win', 0, 30))         ? 1 : 0;
    filled += put('rc_hits',   num('hits', 0, 2000))      ? 1 : 0;
    filled += put('rc_scan',   num('scan', 1, 200))       ? 1 : 0;

    /* 기간은 랜딩이 실제로 쓰는 세 가지만 — 다른 값이 오면 확인 맥락이 아니다 */
    var days = parseInt(q.get('days'), 10);
    if ([90, 180, 365].indexOf(days) >= 0) filled += put('rc_days', String(days)) ? 1 : 0;

    /* 종목코드는 랜딩·백엔드와 같은 형태만 (국내6자리 / 미국 / 업비트원화 / 글로벌USDT) */
    var mk = (q.get('mk') || '').trim().toUpperCase();
    if (/^([0-9]{6}|[A-Z]{1,5}|KRW-[A-Z0-9]{2,12}|[A-Z0-9]{2,20}USDT)$/.test(mk)) {
      filled += put('rc_market', mk) ? 1 : 0;
      var nm = (q.get('mkn') || '').replace(/[<>]/g, '').trim().slice(0, 20);
      if (nm) put('rc_mkname', nm);
    }

    /* 랜딩 '주문 계획' 에서 투자금을 넣어 본 사람은 그 금액을 여기서 다시 고르지 않아도 된다.
       ★선택지는 이 화면의 <option> 에서 읽는다★ 값을 여기 베껴 두면 선택지를 고칠 때
       조용히 어긋난다. 목록에 없는 값이면 아무것도 하지 않는다(임의로 가까운 칸을 고르지 않는다).
       ★원화만 넘어온다★ 랜딩이 달러 자산군에서는 inv 를 붙이지 않는다 — 환율을 지어내야 하기 때문. */
    var invV = q.get('inv');
    if (invV) {
      var sel = document.getElementById('trial-investment');
      if (sel && !sel.value) {
        for (var oi = 0; oi < sel.options.length; oi++) {
          if (sel.options[oi].value === invV) { sel.value = invV; break; }
        }
      }
    }

    /* ★실제로 담긴 게 있을 때만 '전달됩니다' 라고 적는다★ 아무것도 안 담겼는데
       전달한다고 써 두면 그 자체가 거짓 표시다. */
    if (filled > 0) {
      var note = document.getElementById('finq-rule-sent-note');
      if (note) note.style.display = 'block';
    }
  } catch (e) { /* 맥락 전달 실패가 신청을 막지 않는다 */ }
}());
</script>

<!-- 144회차: 고른 증권사·거래소가 지금 실계좌 연동 목록에 있는지 조용히 알려 준다.
     finqai.php의 「내 증권사, 되나요?」(#brokers)와 같은 공개 API를 쓴다 — 목록이
     늘거나 줄면 이 판정도 저절로 따라간다. 신청은 절대 막지 않는다(연동 안 된 곳을
     골라도 제출 가능 — 87회차 원칙 그대로). 못 불러오면 아무 말도 하지 않는다(§178,
     추측으로 "안 된다"고 잘못 말하지 않기 위해서). -->
<script>
(function () {
  var sel = document.getElementById('trial-broker');
  var note = document.getElementById('trial-broker-note');
  if (!sel || !note) return;

  /* 화면의 <option value="..."> 은 영문 슬러그, 레지스트리는 한글·영문 실명이다.
     찾은 것만 대응을 걸어 두고, 표에 없는 슬러그는 "연동 안 됨"으로 본다 —
     지어내지 않고, 실제로 확인된 것만 "됨" 이라 말한다. */
  var SUPPORTED_ALIAS = {
    /* Q-122(2026-10-27): miraeasset·samsung·nh·daishin 네 키를 제거했다 — 백엔드가
       `STOCK_NO_ENDPOINT`(unified_registry.py)로 이 네 증권사의 계좌 생성 자체를
       400 으로 막는데(앱키 주소 이름 조회 실패·OCX 는 키움 컨트롤 한 벌뿐), 공개
       `/api/public/supported-brokers` 는 이 표를 거르지 않아 이름이 그대로 나온다.
       그 이름을 여기서 "연동되는 곳"으로 다시 긍정하면 고객이 API 키까지 발급받은
       뒤 계좌 생성에서 거절당한다(§178) — 네 키를 빼면 아래 "아직 목록에 없다"
       안내로 떨어진다. */
    koreainvest: ['한국투자증권'],
    kiwoom: ['키움증권'],
    db: ['DB증권'], ls: ['LS증권'], toss: ['토스증권'],
    upbit: ['업비트'], bithumb: ['빗썸'], coinone: ['코인원'],
    binance: ['바이낸스(현물)', '바이낸스'], coinbase: ['코인베이스'],
    okx: ['OKX(현물)', 'OKX'], bybit: ['바이빗(현물)', '바이빗'],
    kraken: ['크라켄'], kucoin: ['쿠코인'],
    /* 203회차: 탭비트가 드롭다운엔 있는데 이 대조표엔 없어, 실제로 연동된
       손님이 골라도 "연동 안 됨" 안내가 잘못 뜰 뻔했다 — 글로벌 선물에만
       있다(현물 별칭 없음, /api/public/supported-brokers 실측). */
    tapbit: ['탭비트'],
    /* 204회차: 해외주식 드롭다운을 새로 추가하며 같이 넣는다 — 안 넣으면
       방금 넣은 두 옵션도 탭비트와 같은 함정에 걸린다. */
    alpaca: ['Alpaca'], kis_us: ['한국투자증권(해외주식)']
  };

  /* 206회차: 연동되는 곳을 고르면 이 칸은 조용히 숨어 버렸다(위 144회차 주석
     "지원되는 곳은 조용히") — 그런데 신청 다음 단계는 회원 본인이 그 거래소
     사이트에서 API 키를 직접 발급받아 오는 것이라, 정작 "어디서 받나" 를
     아무도 안 알려 주고 있었다. 오늘 같은 회차에서 폰 앱(`alpha-mobile/
     app/instance-add.tsx`, PC `brokerCatalog.ts` 의 `BROKER_GUIDE_URL` 24곳을
     그대로 옮긴 값)에 먼저 이 안내를 붙였다 — 같은 표를 홈페이지 값으로만
     다시 타이핑한다(주소를 지어내지 않는다, §178). 표에 없는 나머지(NH·대신·
     토스 등 국내 3곳)는 PC·폰에도 없는 자리라 이번에도 링크를 보태지 않는다. */
  var GUIDE_URL = {
    koreainvest: 'https://apiportal.koreainvestment.com/',
    kiwoom: 'https://openapi.kiwoom.com/',
    /* 208회차: 207회차가 남긴 잠정값(회사 홈페이지)을 진짜 개발자 포털로 교체한다.
       `openapi.db-fi.com` 은 인증서 호스트 불일치로 못 쓴다(207회차, BACKLOG
       ㋐-2ᵇᵇ²). WebSearch로 찾은 `openapi.dbsec.co.kr/about-openapi` 를 Paseo
       실브라우저로 직접 열어 확인 — 제목 「DB증권 OPEN API」, 메뉴에 「API
       사용신청」이 있는 진짜 개발자 포털(200, 인증서 정상). PC(`brokerCatalog.ts`)·
       폰(`brokerGuideUrl.ts`)은 아직 옛 `openapi.db-fi.com` 값을 쓰고 있어
       BACKLOG에 이 실측값을 남겨 같이 갱신하도록 넘긴다. */
    db: 'https://openapi.dbsec.co.kr/about-openapi',
    ls: 'https://openapi.ls-sec.co.kr/',
    kis_us: 'https://apiportal.koreainvestment.com/',
    alpaca: 'https://alpaca.markets/',
    upbit: 'https://upbit.com/mypage/open_api_management',
    /* 2026-09-16 실측: 옛 값 `/openapi` 는 404, `/api-keys` 는 200 이라도
       `coinone.co.kr/404` 로 보내진다. 아래 둘은 그날 직접 열어 확인한 값이고
       PC(`brokerCatalog.ts`)·폰(`brokerGuideUrl.ts`) 두 벌과 같다. */
    bithumb: 'https://www.bithumb.com/react/api-support/management-api',
    coinone: 'https://coinone.co.kr/mypage/api',
    binance: 'https://www.binance.com/en/my/settings/api-management',
    bybit: 'https://www.bybit.com/app/user/api-management',
    okx: 'https://www.okx.com/account/my-api',
    tapbit: 'https://www.tapbit.com/',
    coinbase: 'https://www.coinbase.com/settings/api',
    kraken: 'https://www.kraken.com/u/security/api',
    kucoin: 'https://www.kucoin.com/account/api'
  };

  var allNames = null; // 못 불러오면 null 로 남겨 판정을 보류한다(추측 금지)
  fetch('https://api.krai.co.kr/api/public/supported-brokers', { mode: 'cors' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      if (!d || !d.groups) return;
      var names = [];
      d.groups.forEach(function (g) { (g.brokers || []).forEach(function (n) { names.push(n); }); });
      allNames = names;
      renderNote(); // 이미 골라 놓고 기다리던 사람에게도 뒤늦게 알려 준다
    })
    .catch(function () { /* 조용히 실패 — 잘못된 안내보다 안내 없음이 낫다(§178) */ });

  function renderNote() {
    var v = sel.value;
    if (!v || v === 'none' || v === 'other' || !allNames) { note.style.display = 'none'; return; }
    var aliases = SUPPORTED_ALIAS[v];
    var known = !!aliases && aliases.some(function (a) { return allNames.indexOf(a) !== -1; });
    if (known) {
      var guide = GUIDE_URL[v];
      if (!guide) { note.style.display = 'none'; return; } // 발급 링크가 없는 곳은 이전처럼 조용히
      var host = guide.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
      note.innerHTML = '연동되는 곳입니다 — 이 거래소·증권사 API 키는 ' +
        '<a href="' + guide + '" target="_blank" rel="noopener" style="color:inherit;font-weight:700;text-decoration:underline">' +
        host + '</a>에서 발급받으실 수 있습니다.';
      note.style.display = 'block';
      return;
    }
    /* 155회차: "상담에서 다시 확인해 드립니다"라고 말만 하고 누를 곳이 없었다 —
       consult.php의 「증권사 연동」(cat=broker) 칸으로 잇는다. ask= 에는 고른
       옵션의 화면 글자(한글 이름)를 그대로 싣는다 — finqai.php의 「내 증권사,
       되나요?」 검색이 이미 쓰는 것과 같은 파라미터라 상담 화면에 같은 방식으로
       채워진다. 옵션 텍스트는 이 파일이 직접 적어 둔 고정 목록이라 안전하다. */
    var brokerLabel = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].textContent : '';
    note.innerHTML = '이 거래소·증권사는 아직 실계좌 연동 목록에 없습니다 — 모의투자로 먼저 시작하실 수 있고, 연동 여부는 ' +
      '<a href="/consult.php?cat=broker&ask=' + encodeURIComponent(brokerLabel) + '" style="color:inherit;font-weight:700;text-decoration:underline">상담으로 다시 확인</a>해 드립니다.';
    note.style.display = 'block';
  }

  sel.addEventListener('change', renderNote);
}());
</script>
</body>
</html>
