<?php
/**
 * download.php — 앱 다운로드 페이지
 * 그누보드5 추가 파일. Standalone.
 */
// include_once('./_common.php');

// ── HTTPS 강제 + 보안 헤더 (2026-09-07 실측 발견, trial.php와 같은 회차) ──────
// 실행파일을 내려받는 페이지가 http://(평문)로도 그대로 열렸다 - 다른 3개
// 페이지와 같은 이유(.htaccess는 nginx가 안 읽음). 진단 스크립트로 확인 후 넣음.
// ── 189회차: finqai.php와 같은 이유·같은 회차 — 카페24 기본 도메인
//   (alphakai.cafe24.com)도 이 파일을 그대로 서빙하는데, 그 도메인에서는
//   api.krai.co.kr CORS가 막혀 있다(운영 설정, 이 레인 범위 밖). 정식
//   도메인으로 돌려보낸다(실제 다운로드 파일 경로는 도메인과 무관하게
//   같은 파일트리를 쓰므로 영향 없음).
if (($_SERVER['HTTPS'] ?? '') !== 'on' || ($_SERVER['HTTP_HOST'] ?? '') !== 'xn--ai-ro2im86dohhp4oltbovl.com') {
    header('Location: https://xn--ai-ro2im86dohhp4oltbovl.com' . $_SERVER['REQUEST_URI'], true, 301);
    exit;
}
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('X-XSS-Protection: 1; mode=block');
header('Referrer-Policy: strict-origin-when-cross-origin');

/* ── 다운로드 URL 설정 (실제 배포 시 수정) ── */
$urls = [
  'google_play'  => 'https://play.google.com/store/apps/details?id=com.alphasystem.ai',
  'app_store'    => 'https://apps.apple.com/kr/app/alphasystem/id0000000000',
  'pc_program'   => '/downloads/AlphaSystem_Setup_latest.exe',   // 알파시스템(기존 제품)
  'finq_pc'      => '/downloads/FINQ-AI-Setup-latest.exe',       // 핀큐AI(신규 제품) — 별개 다운로드
  'web_app'      => 'https://app.alphasystem.ai',
  'qr_image'     => '', // 실제 QR 이미지 경로 설정
];

/* ── PC 설치파일 실제 존재 여부(서버측 자동 감지) ──
   파일이 서버 /downloads 에 있으면 버튼 활성화, 없으면 '준비 중' 으로 표시.
   → 알파시스템 exe 를 나중에 업로드하면 코드 수정 없이 자동으로 활성화된다. */
$doc_root = $_SERVER['DOCUMENT_ROOT'] ?? '';
function _pc_ready($doc_root, $url) {
  if ($doc_root === '') return true; // 경로 확인 불가 환경에선 기존대로 노출
  return is_file($doc_root . $url);
}
$finq_ready  = _pc_ready($doc_root, $urls['finq_pc']);

/* ── 모바일 앱·웹 배포 상태 (§178) ──
   2026-08-23 실제 확인 결과:
     · Google Play — com.finqai.app / com.alphasystem.trading / com.alphasystem.ai 모두 404
     · App Store  — 'alphasystem' · 'finqai' 검색 결과 없음(기존 링크의 id0000000000 은 플레이스홀더)
     · app.alphasystem.ai — DNS 미등록(접속 불가)
   즉 아직 어느 스토어에도 게시되지 않았다. **없는 것을 받을 수 있는 것처럼 안내하지 않는다.**
   실제 게시되면 아래 값을 true 로 바꾸고 $urls 의 주소를 실제 것으로 교체할 것. */
$android_ready = false;   // Google Play 게시되면 true
$ios_ready     = false;   // App Store 게시되면 true
$web_ready     = false;   // 웹 버전 도메인 연결되면 true
$alpha_ready = _pc_ready($doc_root, $urls['pc_program']);

/* ── 핀큐AI 버전 — 서버 매니페스트에서 읽는다 (§178) ──────────────────────────
   ★손으로 적은 버전은 반드시 낡는다★ 이 페이지에는 'v1.0.2' 라고 적혀 있었는데
   서버가 실제로 주는 파일은 **v1.0.34** 였다(2026-08-25 실측, 32판 차이).
   방문자는 그걸 보고 "개발이 멈췄나" 로 읽거나, 받은 파일이 1.0.2 인 줄 알게 된다.

   자동 업데이트용 `latest.yml`(electron-updater)이 이미 같은 폴더에 올라간다.
   그것을 그대로 읽어 쓴다 — 배포할 때마다 페이지가 저절로 맞는다.

   ★대조해서 맞을 때만 쓴다★ 매니페스트의 size 와 실제 `-latest.exe` 크기가 다르면
   둘이 어긋난 것이다. 그때는 버전을 말하지 않는다(틀린 버전을 말하느니 안 말한다). */
function _finq_release($doc_root) {
  $out = ['version' => '', 'date' => '', 'size' => 0, 'sha' => '', 'ok' => false];
  if ($doc_root === '') return $out;
  $yml = $doc_root . '/downloads/latest.yml';
  $exe = $doc_root . '/downloads/FINQ-AI-Setup-latest.exe';
  if (!is_file($yml) || !is_file($exe)) return $out;
  $txt = @file_get_contents($yml);
  if ($txt === false) return $out;

  if (preg_match('/^version:\s*([0-9][0-9A-Za-z.\-]*)/m', $txt, $m)) $out['version'] = $m[1];
  if (preg_match('/^\s*size:\s*([0-9]+)/m', $txt, $m))                $out['size']    = (int)$m[1];
  if (preg_match("/^releaseDate:\s*'?([0-9]{4}-[0-9]{2}-[0-9]{2})/m", $txt, $m)) $out['date'] = $m[1];
  if (preg_match('/^sha512:\s*(\S+)/m', $txt, $m))                     $out['sha']     = $m[1];

  $real = @filesize($exe);
  /* 크기가 일치할 때만 '이 파일이 그 버전' 이라고 말할 수 있다 */
  $out['ok'] = ($out['version'] !== '' && $real !== false && $out['size'] > 0 && $real === $out['size']);
  if ($out['ok']) $out['size'] = $real;
  return $out;
}
$finq_rel = _finq_release($doc_root);
$finq_mb  = $finq_rel['ok'] ? number_format($finq_rel['size'] / 1048576, 0) : '';
?>
<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>앱 다운로드 | 한국AI투자센터 알파시스템</title>
  <meta name="description" content="핀큐AI · 알파시스템 PC 프로그램을 다운로드하세요. Android · iOS · 웹 버전은 준비 중입니다.">
  <!-- 190회차: trial.php와 같은 이유·같은 회차 -->
  <link rel="canonical" href="https://xn--ai-ro2im86dohhp4oltbovl.com/download.php">

  <!-- finqai.php와 같은 이유(favicon과 같은 회차) - 카카오톡·문자로 공유하면
       미리보기 카드가 텅 비어 뜬다. 같은 브랜드 이미지 재사용, 새 자산 없음. -->
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="핀큐AI">
  <meta property="og:title" content="앱 다운로드 | 핀큐AI">
  <meta property="og:description" content="핀큐AI · 알파시스템 PC 프로그램을 다운로드하세요. Android · iOS · 웹 버전은 준비 중입니다.">
  <meta property="og:url" content="https://xn--ai-ro2im86dohhp4oltbovl.com/download.php">
  <meta property="og:image" content="https://xn--ai-ro2im86dohhp4oltbovl.com/images/og-finqai.jpg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="핀큐AI — 규칙을 정하면, 나머지는 핀큐AI가">
  <meta property="og:locale" content="ko_KR">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="앱 다운로드 | 핀큐AI">
  <meta name="twitter:description" content="핀큐AI · 알파시스템 PC 프로그램을 다운로드하세요. Android · iOS · 웹 버전은 준비 중입니다.">
  <meta name="twitter:image" content="https://xn--ai-ro2im86dohhp4oltbovl.com/images/og-finqai.jpg">

  <!-- finqai.php와 같은 이유(같은 회차, trial.php 참고) - 실행파일을 내려받는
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

  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #1a1a2e; word-break: keep-all; overflow-wrap: break-word; }

    .platform-section {
      margin-bottom: 28px;
    }

    .section-label {
      font-size: .78rem;
      text-transform: uppercase;
      letter-spacing: .1em;
      color: #8888aa;
      margin-bottom: 12px;
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .section-label::after {
      content: '';
      flex: 1;
      height: 1px;
      background: rgba(255,255,255,.08);
    }

    /* 200회차: PC 프로그램 칸이 "Win 10/11 · 64bit"라는 작은 글자로만 알려 주고
       있었다 — Mac·리눅스 데스크톱으로 온 손님이 그 작은 글자를 못 보고
       강조된 「핀큐AI · Windows」 버튼을 눌러 실행 안 되는 exe만 받는 막다른
       길이었다. 버튼은 그대로 두고(추가 전용 — 다른 이유로 내려받을 수도
       있다), 그 위에만 눈에 띄는 안내를 추가한다. */
    .os-notice {
      background: rgba(255,217,112,.08);
      border: 1px solid rgba(255,217,112,.25);
      border-radius: 10px;
      padding: 12px 16px;
      margin-bottom: 14px;
      font-size: .82rem;
      color: #ffd970;
      line-height: 1.6;
    }

    .version-info {
      text-align: center;
      margin-top: 12px;
      font-size: .78rem;
      color: #8888aa;
    }

    .qr-section {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      padding: 24px;
      background: rgba(255,255,255,.03);
      border-radius: 10px;
      border: 1px dashed rgba(255,255,255,.1);
      margin-top: 24px;
    }

    .qr-section p {
      font-size: .85rem;
      color: #8888aa;
      text-align: center;
    }

    .web-btn-row {
      margin-top: 12px;
    }
  </style>
</head>
<body>

<div class="alpha-page">
  <div class="alpha-container">

    <!-- 타이틀 -->
    <div class="alpha-page-title">
      <!-- 182회차: trial.php·consult.php와 같은 이유·같은 회차 — 이 페이지도
           홈으로 돌아가는 링크가 0개였다. -->
      <a href="/finqai.php" class="alpha-back-home">← 핀큐AI 홈으로</a>
      <h1>📲 프로그램 다운로드</h1>
      <p class="subtitle">핀큐AI · 알파시스템 — 원하시는 제품을 선택해 설치하세요</p>
      <div class="alpha-accent-line"></div>
    </div>

    <div class="alpha-card">

      <!-- 모바일 앱 -->
      <div class="platform-section">
        <div class="section-label">📱 모바일 앱</div>
        <div class="download-grid">

          <!-- Google Play -->
          <?php if ($android_ready): ?>
          <a href="<?= htmlspecialchars($urls['google_play']) ?>"
             target="_blank" rel="noopener"
             class="download-item"
             onclick="trackDownload('google_play')">
            <span class="icon">🤖</span>
            <span class="label">Google Play</span>
            <span class="sub">Android 8.0 이상</span>
          </a>
          <?php else: ?>
          <a href="#" class="download-item" style="opacity:.45;cursor:not-allowed;"
             title="스토어 등록 준비 중" onclick="return false;">
            <span class="icon">🤖</span>
            <span class="label">Google Play</span>
            <span class="sub">준비 중</span>
          </a>
          <?php endif; ?>

          <!-- App Store -->
          <?php if ($ios_ready): ?>
          <a href="<?= htmlspecialchars($urls['app_store']) ?>"
             target="_blank" rel="noopener"
             class="download-item"
             onclick="trackDownload('app_store')">
            <span class="icon">🍎</span>
            <span class="label">App Store</span>
            <span class="sub">iOS 14.0 이상</span>
          </a>
          <?php else: ?>
          <a href="#" class="download-item" style="opacity:.45;cursor:not-allowed;"
             title="스토어 등록 준비 중" onclick="return false;">
            <span class="icon">🍎</span>
            <span class="label">App Store</span>
            <span class="sub">준비 중</span>
          </a>
          <?php endif; ?>

        </div>
        <p class="version-info"><?php if ($android_ready || $ios_ready): ?>최신 버전: v2.4.1 (2026.03)<?php else: ?>모바일 앱은 스토어 등록 준비 중입니다. PC 프로그램으로 먼저 이용하실 수 있습니다.<?php endif; ?></p>
      </div>

      <!-- PC 프로그램 — 핀큐AI(신규) / 알파시스템(기존) 별개 제품, 각각 다운로드 -->
      <div class="platform-section">
        <div class="section-label">💻 PC 프로그램</div>
        <p id="os-notice" class="os-notice" style="display:none" role="status" aria-live="polite"></p>
        <div class="download-grid">

          <!-- 핀큐AI (신규 제품) -->
          <?php if ($finq_ready): ?>
          <a href="<?= htmlspecialchars($urls['finq_pc']) ?>"
             class="download-item"
             style="border:1px solid #e94560;box-shadow:0 0 0 1px rgba(233,69,96,.25);"
             onclick="trackDownload('finq_windows')">
            <span class="icon">💎</span>
            <span class="label">핀큐AI · Windows</span>
            <span class="sub">Win 10/11 · 64bit<?php if ($finq_rel['ok']): ?> · v<?= htmlspecialchars($finq_rel['version']) ?> · 약 <?= $finq_mb ?>MB<?php else: ?> · 최신<?php endif; ?></span>
          </a>
          <?php else: ?>
          <a href="#" class="download-item" style="opacity:.45;cursor:not-allowed;" title="준비 중">
            <span class="icon">💎</span>
            <span class="label">핀큐AI · Windows</span>
            <span class="sub">준비 중</span>
          </a>
          <?php endif; ?>

          <!-- 알파시스템 (기존 제품) -->
          <?php if ($alpha_ready): ?>
          <a href="<?= htmlspecialchars($urls['pc_program']) ?>"
             class="download-item"
             onclick="trackDownload('alpha_windows')">
            <span class="icon">🅰️</span>
            <span class="label">알파시스템 · Windows</span>
            <span class="sub">Win 10/11 · 64bit</span>
          </a>
          <?php else: ?>
          <a href="#" class="download-item" style="opacity:.45;cursor:not-allowed;" title="설치파일 준비 중">
            <span class="icon">🅰️</span>
            <span class="label">알파시스템 · Windows</span>
            <span class="sub">준비 중</span>
          </a>
          <?php endif; ?>

        </div>
        <p class="version-info"><?php if ($finq_rel['ok']): ?>핀큐AI <b>v<?= htmlspecialchars($finq_rel['version']) ?></b>(자동 업데이트)<?php if ($finq_rel['date']): ?> · <?= htmlspecialchars($finq_rel['date']) ?> 배포<?php endif; ?> · 약 <?= $finq_mb ?>MB<?php else: ?>핀큐AI(자동 업데이트) — 버전 정보를 읽지 못했습니다<?php endif; ?> · 알파시스템 — 두 제품은 별개이며 각각 설치됩니다</p>
        <?php if ($finq_rel['ok'] && $finq_rel['sha']): ?>
        <!-- 받은 파일이 맞는지 직접 확인할 수 있게 — 80MB 짜리 실행파일이다.
             PowerShell: Get-FileHash -Algorithm SHA512 <파일> 로 대조(표기는 Base64). -->
        <details class="version-info" style="margin-top:6px">
          <summary style="cursor:pointer">받은 파일이 맞는지 확인하려면 (SHA-512)</summary>
          <!-- 215회차: 값만 보여 주고 «옮겨 적는 법»은 손님 몫이었다 — 128자리 문자열을
               손으로 긁어 복사하다 앞뒤 한 글자를 놓치면 «다르다»는 걱정을 만든다.
               버튼 하나만 더한다(추가 전용, 기존 값·문구 0줄 변경). Clipboard API가
               없는 환경(HTTP·구형 브라우저)에서는 조용히 무효화되고 기존처럼 직접
               긁어 복사할 수 있다 — 실패해도 화면이 깨지지 않는다. -->
          <code id="finqShaValue" style="display:block;word-break:break-all;margin-top:6px;font-size:11px;line-height:1.5"><?= htmlspecialchars($finq_rel['sha']) ?></code>
          <button type="button" id="finqShaCopyBtn" class="alpha-btn alpha-btn-secondary" style="margin-top:6px;padding:6px 14px;font-size:12px;display:inline-flex;width:auto">📋 값 복사</button>
          <span style="display:block;margin-top:4px">자동 업데이트가 쓰는 값과 같습니다. 값이 다르면 내려받다 손상된 것이니 다시 받아 주세요.</span>
        </details>
        <?php endif; ?>

        <!-- ★버전·크기·해시까지 알려 주면서, 정작 «더블클릭하면 무엇이 뜨는가» 는 말한 적이 없다★
             핀큐AI 설치파일에는 **코드 서명 인증서가 붙어 있지 않다**(실측:
             `alpha-desktop/package.json` 의 `build.win` 에 certificateFile·sign·forceCodeSigning 이
             하나도 없다). 서명이 없는 설치파일을 윈도우에서 실행하면 **파란 «Windows의 PC 보호»**
             창이 뜨고, 그 창의 기본 버튼은 **「실행 안 함」** 이다 — 여기서 대부분 멈춘다.
             ★겁을 주지도, 숨기지도 않는다★ 무엇이 뜨는지 그대로 적고, 왜 그런지도 적고,
             **받은 파일이 진짜인지 확인하는 법**(위 SHA-512)으로 잇는다(§178).
             ★나머지는 설치 설정에서 확인한 사실★ nsis: oneClick=true(한 번에 설치) ·
             perMachine=false(관리자 권한 안 물음) · runAfterFinish=true(끝나면 바로 실행). -->
        <details class="version-info" style="margin-top:8px">
          <summary style="cursor:pointer"><b>설치할 때 윈도우가 이렇게 물어봅니다</b> — 미리 보고 가세요</summary>
          <ol style="margin:8px 0 0;padding-left:18px;line-height:1.9">
            <li>브라우저가 <b>「일반적으로 다운로드되지 않는 파일」</b> 이라고 할 수 있습니다 →
                <b>계속</b>(또는 <b>유지</b>)을 누르시면 됩니다.</li>
            <li>받은 파일을 실행하면 파란 <b>「Windows의 PC 보호」</b> 창이 뜹니다 →
                <b>추가 정보</b> 를 누르고 <b>실행</b> 을 누르십시오.
                <span style="color:#8b95a1">(그 창의 기본 버튼은 「실행 안 함」 입니다.)</span></li>
            <li>설치는 <b>한 번에</b> 끝나고 <b>관리자 권한을 묻지 않습니다</b>. 끝나면 <b>바로 실행</b>됩니다.</li>
          </ol>
          <p style="margin:10px 0 0;line-height:1.8">
            <b>왜 그런 창이 뜨나요?</b> 이 설치파일에는 <b>코드 서명 인증서가 아직 붙어 있지 않습니다.</b>
            윈도우는 서명이 없는 프로그램에 항상 이 경고를 띄웁니다 — <b>파일이 잘못됐다는 뜻이 아닙니다.</b>
            그래도 받은 파일이 진짜인지 확인하고 싶으시면 <b>위의 SHA-512 값</b>을 대조해 보십시오.
            <span style="color:#8b95a1">(PowerShell: <code>Get-FileHash -Algorithm SHA512 파일경로</code>)</span>
          </p>
          <p style="margin:8px 0 0;line-height:1.8">
            받고 나서 무엇부터 하는지는 <a href="/finqai.php#get"><b>「받고 나서, 처음 다섯 걸음」</b></a> 에 적어 두었습니다.
          </p>
        </details>
      </div>

      <!-- 웹 버전 -->
      <div class="platform-section">
        <div class="section-label">🌐 웹 버전</div>
        <?php if ($web_ready): ?>
        <a href="<?= htmlspecialchars($urls['web_app']) ?>"
           target="_blank" rel="noopener"
           class="alpha-btn alpha-btn-green web-btn-row"
           style="width:100%;display:flex;"
           onclick="trackDownload('web_app')">
          🚀 &nbsp;웹 버전 바로 시작하기
        </a>
        <p class="version-info" style="margin-top:8px;">설치 불필요 · Chrome / Edge / Safari 지원</p>
        <?php else: ?>
        <a href="#" class="alpha-btn alpha-btn-green web-btn-row"
           style="width:100%;display:flex;opacity:.45;cursor:not-allowed;"
           title="웹 버전 준비 중" onclick="return false;">
          🚀 &nbsp;웹 버전 준비 중
        </a>
        <p class="version-info" style="margin-top:8px;">웹 버전은 준비 중입니다. PC 프로그램으로 먼저 이용하실 수 있습니다.</p>
        <?php endif; ?>
      </div>

      <!-- QR 코드 -->
      <div class="qr-section">
        <?php if (!empty($urls['qr_image'])): ?>
          <img src="<?= htmlspecialchars($urls['qr_image']) ?>" alt="앱 다운로드 QR" width="140" height="140" style="border-radius:8px;">
        <?php else: ?>
          <div class="qr-placeholder">
            <span class="qr-icon">▦</span>
            <span>QR 코드<br>준비 중</span>
          </div>
        <?php endif; ?>
        <p>📱 스마트폰으로 QR 스캔 → 앱 바로 설치</p>
      </div>

    </div>

    <!-- 154회차: "설치 문의"라고 이름 붙여 놓고 정작 상담 화면에 문의 유형이
         "무료체험"(기본값)으로 열렸다 — 148회차의 「기술 지원」 칩이 정확히 이
         자리인데 연결이 안 돼 있었다. consult.php의 prefillFromQuery 가 이미
         받는 ?cat= 그대로 붙인다(153회차가 이 경로에 문의 유형별 안내 문구도
         맞춰 둬서, 오면 바로 "어떤 화면에서 어떤 문제가" 안내를 본다). -->
    <!-- 지원 안내 -->
    <div style="text-align:center; margin-top:20px; color:#8888aa; font-size:.85rem; line-height:1.8;">
      설치 문의: <a href="/consult.php?cat=technical" style="color:#e94560;">1:1 상담 신청</a> &nbsp;|&nbsp;
      무료체험: <a href="/trial.php" style="color:#e94560;">7일 무료체험</a>
    </div>

  </div>
</div>

<script>
/* ★"필요 시 구현"이라 적힌 채 아무 일도 안 했다★ gtag 는 이 사이트 어디에도 없어서
   (grep 0건), 다운로드 버튼 클릭 신호는 여태 한 건도 안 남았다 — 어느 플랫폼을
   많이 누르는지, 준비 중 버튼에 얼마나 헛클릭이 나는지 전부 안 보이는 채였다.
   ★새 수집 방식을 만들지 않는다★ finq-track.js(비콘)가 이미 쓰는 것과 같은
   sendBeacon → /api/track 경로를 그대로 쓴다. event 는 백엔드 화이트리스트
   (pageview·signup_start·app_open·custom)에 맞춰 'custom'으로 보내고, 어느
   플랫폼인지는 path 에 적어 서버 스키마를 하나도 안 건드린다.
   ★실패해도 다운로드를 막지 않는다★ 전 구간 try/catch. */
function trackDownload(platform) {
  if (typeof gtag === 'function') {
    gtag('event', 'download_click', { platform: platform });
  }
  try {
    var ft = (typeof window.finqFirstTouch === 'function') ? window.finqFirstTouch() : {};
    var body = JSON.stringify({
      event: 'custom',
      path: '/downloads/click/' + platform,
      utm_source: ft.utm_source || '',
      utm_medium: ft.utm_medium || '',
      utm_campaign: ft.utm_campaign || '',
      utm_term: ft.utm_term || '',
      utm_content: ft.utm_content || '',
      session_id: ft.session_id || ''
    });
    if (navigator && typeof navigator.sendBeacon === 'function') {
      navigator.sendBeacon('https://api.krai.co.kr/api/track', new Blob([body], { type: 'text/plain' }));
    }
  } catch (e) { /* 트래킹 실패가 다운로드를 막지 않는다 */ }
}

/* 200회차: Mac·리눅스 데스크톱 손님에게 PC 프로그램이 Windows 전용임을
   미리 알린다. ★막지 않는다★ 버튼은 그대로 눌리고 그대로 받아진다 —
   다른 PC로 옮겨 쓰려는 등 정당한 이유가 있을 수 있다(추측 금지, §178).
   ★모바일은 뺀다★ 이미 위에 모바일 앱 전용 칸(준비 중)이 따로 있어
   똑같은 안내를 두 번 줄 필요가 없다. `navigator.userAgent` 문자열
   검사는 완벽하지 않지만(위장 가능) 여긴 보안 판단이 아니라 「미리
   알려 주는」 용도라 그 정도로 충분하다. */
(function () {
  try {
    var ua = navigator.userAgent || '';
    var isMobile = /iPhone|iPad|iPod|Android/i.test(ua);
    var isMac = /Macintosh|Mac OS X/i.test(ua) && !isMobile;
    var isLinux = /Linux/i.test(ua) && !isMobile && !/Android/i.test(ua);
    if (isMobile) return;
    var notice = document.getElementById('os-notice');
    if (!notice) return;
    if (isMac) {
      notice.textContent = '⚠️ Mac을 사용 중이신 것으로 보입니다 — 핀큐AI PC 프로그램은 현재 Windows 전용입니다. Mac·웹 버전은 준비 중이며, 그동안은 이 페이지 위쪽 "핀큐AI 홈으로"에서 웹으로 규칙을 확인해 보실 수 있습니다.';
      notice.style.display = 'block';
    } else if (isLinux) {
      notice.textContent = '⚠️ 핀큐AI PC 프로그램은 현재 Windows 전용입니다. 리눅스를 사용 중이시면 Windows PC에서 받아 주세요.';
      notice.style.display = 'block';
    }
  } catch (e) { /* 안내 실패가 다운로드를 막지 않는다 */ }
})();

/* 215회차: SHA-512 값을 눌러서 복사한다 — 128자리 문자열을 손으로 긁어 복사하다
   앞뒤 한 글자를 놓치면 "다르다"고 잘못 걱정하게 된다. Clipboard API가 없는
   환경(HTTP·구형 브라우저)에서는 버튼을 조용히 숨긴다 — 실패 상태를 보여주지
   않는다(§178, 안 되면 안 된다고 말하지 않고 그냥 원래 하던 대로 두게 한다). */
(function () {
  var btn = document.getElementById('finqShaCopyBtn');
  var code = document.getElementById('finqShaValue');
  if (!btn || !code) return;
  if (!(navigator.clipboard && navigator.clipboard.writeText)) {
    btn.style.display = 'none';
    return;
  }
  var defaultLabel = btn.textContent;
  var resetT = null;
  btn.addEventListener('click', function () {
    navigator.clipboard.writeText(code.textContent || '').then(function () {
      if (resetT) clearTimeout(resetT);
      btn.textContent = '✅ 복사됨';
      resetT = setTimeout(function () { btn.textContent = defaultLabel; }, 2000);
    }).catch(function () { /* 실패해도 값은 화면에 그대로 있다 — 직접 긁어 복사할 수 있다 */ });
  });
})();
</script>

<!-- 방문 트래킹 비콘 (유입경로·UTM 수집) -->
<script src="/js/finq-track.js?v=20260906a"></script>
</body>
</html>
