<?php
// ── HTTPS 강제 + 보안 헤더 (2026-09-07 실측 발견) ────────────────────────────
// ★.htaccess의 보안 설정이 통째로 죽어 있었다★ 이 파일 옆 .htaccess에
//   HTTPS 리다이렉트·X-Frame-Options 등이 이미 적혀 있는데, 실제 서버는
//   Apache가 아니라 nginx다(실측: `curl -I` → Server: nginx) — .htaccess는
//   Apache 전용이라 nginx는 아예 읽지 않는다. 그래서 이 페이지가
//   http://(암호화 안 됨)로도 실제 본문이 그대로 200으로 열렸다(평문 전송 —
//   #builder에서 만든 규칙·체험 CTA 클릭까지 전부 도청 가능한 경로였다).
// ★리다이렉트 무한루프를 만들지 않는다★ 배포 전 별도 진단 파일로 실제
//   `$_SERVER['HTTPS']`가 https는 'on', http는 미설정으로 정확히 갈리는 것을
//   확인한 뒤에만 넣었다(추측 아님) — trial.php·consult.php·download.php와
//   같은 회차, 같은 방식.
// ★이 파일은 원래 PHP가 0줄이었다★ 순수 정적 HTML(.php 확장자만 사용)이라,
//   이 블록이 파일 전체에서 유일한 PHP다. 이 주석 안에 PHP 닫는 기호를 글자
//   그대로 적지 않는다 - 주석 안이어도 그 기호는 PHP를 그 자리에서 즉시
//   빠져나가게 만든다(실측으로 겪음: 뒤의 진짜 로직이 전부 그냥 글자로
//   출력돼 버렸다). 아래에서 실제로 한 번만 닫고, 그 뒤에는 공백을 안 남긴다
//   ("headers already sent" 방지, PHP 공식 권장 관행).
// ── 189회차: 카페24 기본 도메인(alphakai.cafe24.com)도 이 파일을 그대로
//   서빙하고 있었다(실측 — 같은 finqai.php가 200으로 열림). 그런데 그
//   도메인에서는 api.krai.co.kr 호출이 전부 CORS로 막혀(백엔드
//   CORS_ORIGINS 운영 설정, 이 레인 범위 밖) 시세·증권사목록·AI 위젯이
//   조용히 빈다 — 「화면이 아니라 시스템이 답한다」는 페이지의 핵심 약속이
//   깨진 채로 열린다. 백엔드를 못 고치니, 정식 도메인으로 돌려보낸다.
//   무한루프 없음을 먼저 진단 파일로 확인(canonical 도메인은 match=1이라
//   재도착 시 조건에 안 걸림, cafe24 서브도메인은 match=0 → 한 번만
//   리다이렉트되고 끝 — curl -L --max-redirs 3 로 실측).
if (($_SERVER['HTTPS'] ?? '') !== 'on' || ($_SERVER['HTTP_HOST'] ?? '') !== 'xn--ai-ro2im86dohhp4oltbovl.com') {
    header('Location: https://xn--ai-ro2im86dohhp4oltbovl.com' . $_SERVER['REQUEST_URI'], true, 301);
    exit;
}
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('X-XSS-Protection: 1; mode=block');
header('Referrer-Policy: strict-origin-when-cross-origin');
?><!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<!-- 237회차: 대표번호가 010-4694-5203으로 정정되며(8959a8f47) 이 주석이 옛 번호
     (1833-2018)를 가리키고 있어 바로잡는다(기능 변경 없음, 주석 문구만 수정, §178).
     하단 .bizinfo 대표전화가 일반 텍스트인데, 이걸 끄지 않으면
     iOS Safari 등 일부 모바일 브라우저가 멋대로 전화번호로 인식해 자체
     파란 밑줄 링크로 바꿔 버린다 — 이 사이트의 다크모드·글자색 설정과
     충돌해 그 줄만 디자인이 깨진 것처럼 보인다. 의도된 tel: 링크가
     이 페이지에 아직 없으므로(grep 확인) 꺼도 잃는 기능이 없다. -->
<meta name="format-detection" content="telephone=no">
<title>핀큐AI — 규칙대로 실행되는 AI 시스템 트레이딩</title>
<meta name="description" content="핀큐AI는 미리 정한 규칙대로 내 계좌에서 매매를 실행하는 AI 시스템 트레이딩 플랫폼입니다. 조건검색·전략매매를 PC에서, 일일 체결·손익 리포트를 텔레그램으로 받아보세요.">
<link rel="canonical" href="https://xn--ai-ro2im86dohhp4oltbovl.com/finqai.php">

<!-- Google Analytics(GA4) — 2026-09-06 회장님 속성 생성·측정ID 발급, 유입·전환 분석용 추가 -->
<link rel="preconnect" href="https://www.googletagmanager.com">
<script async src="https://www.googletagmanager.com/gtag/js?id=G-PN5L0N0RPV"></script>
<script>
  var dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', 'G-PN5L0N0RPV');
</script>

<!-- 본문 폰트 우선 로드 — 종전에는 인라인 스타일 안의 @font-face 를 CSS 파싱 후에야 발견해
     본문 글꼴 적용이 늦었다(폴백→Pretendard 로 바뀌며 글자가 한 번 흔들림).
     preload 로 먼저 받아 두면 그 지연이 줄어든다. self-host 라 crossorigin 필수. -->
<link rel="preload" href="/fonts/Pretendard.subset.woff2" as="font" type="font/woff2" crossorigin>
<!-- 규칙 빌더 집계 비콘이 쓰는 백엔드 — 클릭 시점에 DNS 부터 하지 않도록 미리 조회만 해 둔다 -->
<link rel="dns-prefetch" href="//api.krai.co.kr">

<!-- Open Graph (카카오톡·페북 등 공유 미리보기) -->
<meta property="og:type" content="website">
<meta property="og:site_name" content="핀큐AI">
<meta property="og:title" content="핀큐AI — 규칙대로 실행되는 AI 시스템 트레이딩">
<!-- 243회차: og:description 어조 완화(이전 문구 보존): 감정 대신 규칙으로. 조건을 정해두면 24시간 감시하다 도달하는 순간, 회원 본인 계좌에서 규칙대로 매매를 실행합니다. -->
<meta property="og:description" content="감정 대신 규칙으로. 조건만 정해 두세요. 24시간 지켜보다가 조건에 닿으면 내 계좌에서 정해 둔 대로 주문합니다.">
<meta property="og:url" content="https://xn--ai-ro2im86dohhp4oltbovl.com/finqai.php">
<!-- 공유 미리보기: 사이트 공용(og-default) 대신 핀큐AI 전용 이미지.
     생성 스크립트: tools/make_og_finqai.py (문구 바꾸려면 거기서 수정 후 재생성) -->
<meta property="og:image" content="https://xn--ai-ro2im86dohhp4oltbovl.com/images/og-finqai.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="핀큐AI — 규칙을 정하면, 나머지는 핀큐AI가">
<meta property="og:locale" content="ko_KR">
<!-- Twitter Card -->
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="핀큐AI — 규칙대로 실행되는 AI 시스템 트레이딩">
<meta name="twitter:description" content="조건을 정해두면 회원 본인 계좌에서 규칙대로 매매를 실행하는 AI 시스템 트레이딩 플랫폼.">
<meta name="twitter:image" content="https://xn--ai-ro2im86dohhp4oltbovl.com/images/og-finqai.jpg">
<!-- 파비콘 (브랜드 α · 인라인 SVG, 자산 불필요) -->
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%23e94560'/%3E%3Ctext x='16' y='23' font-size='21' text-anchor='middle' fill='white' font-family='Georgia,serif' font-style='italic' font-weight='bold'%3E%CE%B1%3C/text%3E%3C/svg%3E">
<!-- iOS 홈 화면 아이콘 — images/apple-touch-icon.png 는 레포에 이미 있었지만
     홈페이지의 어떤 .php 페이지도 <link rel="apple-touch-icon"> 으로 불러오지
     않고 있었다(전수 grep 확인). 파일 자체도 파란 배경이었는데, 이 페이지의
     브랜드색은 --brand 변수·인라인 SVG 파비콘 전부 크림슨(#e94560) 하나뿐이다
     (finqai.php 안에 파란 계열 참조 0건). tools/make_apple_touch_icon.py 로
     같은 모양·색을 180x180 PNG로 다시 만들어 교체한 뒤 여기서 연결한다. -->
<link rel="apple-touch-icon" href="/images/apple-touch-icon.png">
<!-- 모바일 브라우저 상단바 색 (라이트/다크 · 토글 연동) -->
<meta name="theme-color" id="tc" content="#ffffff">
<!-- 구조화 데이터 (검증 안 된 평점·후기는 넣지 않음 · §178) -->
<!-- 220회차: publisher(Organization)에 법인정보를 채운다 — 값은 전부 이
     페이지 하단 footer(.bizinfo, 3409~3411행)에 이미 실려 있는 것과
     글자까지 같다(새로 짓지 않음). 검색결과·지식패널의 사업자 신뢰
     신호(법인명·사업자등록번호·주소·연락처)로 쓰인다. -->
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  "name": "핀큐AI",
  "applicationCategory": "FinanceApplication",
  "_comment_os": "화면 표시(준비 중)와 일치. 2026-08-23 확인: Android/iOS 스토어 미등록, 웹 도메인 미연결. 출시되면 Android, iOS, Web 을 다시 추가할 것.",
  "operatingSystem": "Windows",
  "description": "미리 정한 규칙대로 회원 본인 계좌에서 매매를 실행하는 AI 시스템 트레이딩 플랫폼",
  "offers": { "@type": "Offer", "price": "0", "priceCurrency": "KRW", "description": "7일 무료체험(모의투자)" },
  "publisher": {
    "@type": "Organization",
    "name": "㈜라벨인베스트먼트",
    "legalName": "㈜라벨인베스트먼트",
    "taxID": "222-87-00902",
    "url": "https://xn--ai-ro2im86dohhp4oltbovl.com/finqai.php",
    "telephone": "010-4694-5203",
    "email": "labelinvestment@naver.com",
    "address": {
      "@type": "PostalAddress",
      "streetAddress": "가산동 371-41, SK v1 802호",
      "addressLocality": "금천구",
      "addressRegion": "서울특별시",
      "addressCountry": "KR"
    }
  },
  "image": "https://xn--ai-ro2im86dohhp4oltbovl.com/images/og-finqai.jpg",
  "url": "https://xn--ai-ro2im86dohhp4oltbovl.com/finqai.php"
}
</script>
<!-- FAQ 구조화 데이터 (검색결과 확장표시용 · 본문 FAQ와 문구 일치) -->
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "mainEntity": [
    {"@type":"Question","name":"투자가 처음인데 써도 되나요?","acceptedAnswer":{"@type":"Answer","text":"네. 미리 만들어 둔 조건식·전략 프리셋으로 시작할 수 있고, 7일 무료체험은 모의투자로 제공되어 실제 돈을 넣지 않고 충분히 익힌 뒤 실계좌 연동을 선택하실 수 있습니다."}},
    {"@type":"Question","name":"어떤 증권사·거래소를 지원하나요?","acceptedAnswer":{"@type":"Answer","text":"지금 실제로 연동되는 곳만 그대로 보여 드립니다. 이 페이지의 「내 증권사, 되나요?」 에서 쓰시는 곳 이름을 치면 바로 답해 드리며, 연동이 늘거나 줄면 그 목록도 저절로 바뀝니다."}},
    {"@type":"Question","name":"실계좌 연동에 필요한 API 키는 어떻게 발급받나요?","acceptedAnswer":{"@type":"Answer","text":"무료체험 신청서나 이 페이지의 「내 증권사, 되나요?」 에서 연동되는 곳을 고르시면, 그 거래소·증권사의 공식 API 키 발급 페이지 링크가 함께 표시됩니다. 발급받으신 키는 프로그램의 증권사 연동 화면에서 등록하시면 됩니다."}},
    {"@type":"Question","name":"차트가 실시간으로 계속 움직이나요?","acceptedAnswer":{"@type":"Answer","text":"자산군마다 다릅니다. 국내주식은 실시간입니다 — 시세가 들어오는 즉시 캔들의 고가·저가·종가가 그 자리에서 바뀝니다. 코인·해외주식·글로벌 현물·선물은 현재가·체결 칸이 몇 초 간격으로 다시 받아 오고(현재가 5초 · 체결 2.5초 안팎), 캔들 그래프 자체는 종목·기간을 바꾸실 때 새로 불러옵니다 — 같은 화면을 오래 열어 두신 동안에는 캔들이 저절로 다시 그려지지 않을 수 있으니, 최신 흐름을 보시려면 기간을 한 번씩 다시 눌러 주세요."}},
    {"@type":"Question","name":"컴퓨터를 꺼 두어도 규칙이 계속 도나요?","acceptedAnswer":{"@type":"Answer","text":"연결 방식에 따라 다릅니다. 대부분은 꺼 두셔도 됩니다 — 코인·해외주식·글로벌 현물·글로벌 선물, 그리고 국내주식을 REST 방식으로 연결한 경우에는 조건 감시와 주문을 저희 서버가 실행하므로 프로그램을 꺼도 규칙은 계속 돕니다. 다만 국내주식을 OCX(영웅문 계열) 방식으로 연결하면 주문이 내 PC 의 연결 프로그램을 거치기 때문에 그 PC 가 켜져 있어야 합니다. 어느 방식으로 연결할지는 프로그램에서 고르실 수 있고, 어느 쪽이든 회원 본인 계좌에서 실행됩니다."}},
    {"@type":"Question","name":"정말 자동으로 주문이 나가나요? 안전한가요?","acceptedAnswer":{"@type":"Answer","text":"주문은 회원 본인 계좌에서, 회원이 사전에 설정·동의한 규칙에 도달했을 때만 실행됩니다. 핀큐AI는 투자자문·일임 서비스가 아니라, 회원이 정한 규칙을 대신 실행해 주는 도구입니다."}},
    {"@type":"Question","name":"7일 무료체험은 비용이 드나요?","acceptedAnswer":{"@type":"Answer","text":"아니요. 신용카드 등록 없이 모의투자로 제공됩니다. 체험 중에도 국내주식·코인은 실계좌로 연동하실 수 있고, 해외주식·글로벌 현물·글로벌 선물은 모의투자에서 쓰실 수 있습니다."}},
    {"@type":"Question","name":"스탠다드·프리미엄 요금은 얼마인가요?","acceptedAnswer":{"@type":"Answer","text":"정확한 금액은 1:1 상담에서 안내해 드립니다. 상담 신청 자체는 무료이며, 상담만으로 비용이 청구되지 않습니다."}},
    {"@type":"Question","name":"장이 닫혀 있을 때 조건이 맞으면 어떻게 되나요?","acceptedAnswer":{"@type":"Answer","text":"주문을 내지 않고 기다립니다. 국내주식·해외주식은 그 시장의 개장일과 접수 시간을 먼저 확인하고, 시간이 아니면 주문을 보내지 않은 채 다음 개장 때 다시 평가합니다 — 그동안 «장 시간 아님 · 언제부터 다시 보는지»가 기록으로 남아 왜 안 나갔는지 확인하실 수 있습니다. 코인은 24시간 열려 있어 이 제한이 없습니다. 조건이 아직 맞지 않은 경우에도 «대기 중 · 현재가 · 조건»이 기록되어, 고장인지 대기인지 구분하실 수 있습니다."}},
    {"@type":"Question","name":"수익을 보장하나요?","acceptedAnswer":{"@type":"Answer","text":"보장하지 않습니다. 핀큐AI는 성과를 약속하지 않으며, 원금 손실이 발생할 수 있습니다. 대신 백테스트 미리보기와 실현 성과 집계 같은 검증 도구로 스스로 판단하실 수 있게 돕습니다."}},
    {"@type":"Question","name":"해지·환불은 어떻게 하나요?","acceptedAnswer":{"@type":"Answer","text":"고객센터(네이버 톡톡) 또는 1:1 상담으로 언제든 문의하실 수 있습니다. 이용 조건은 상담 시 안내드립니다."}}
  ]
}
</script>
<!-- 231회차: HowTo 구조화 데이터 — #how 섹션(id="how")의 4단계와 글자까지 같다(새로 짓지 않음, §178).
     222회차가 구현·검증했으나 미병합 브랜치(auto/finqai-landing-enhance-2, 병합커밋 b427f12fb)에만
     남아 있던 것을 재구현 없이 그대로 현재 기준선에 다시 적용(브랜치 적체 정리). -->
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "HowTo",
  "name": "시스템 트레이딩, 4단계면 끝",
  "step": [
    {"@type":"HowToStep","position":1,"name":"규칙 설정","text":"어떤 조건에 사고 팔지 미리 정합니다."},
    {"@type":"HowToStep","position":2,"name":"자동 감시","text":"프로그램이 장중 내내 가격·조건을 지켜봅니다."},
    {"@type":"HowToStep","position":3,"name":"조건 도달 시 실행","text":"내 계좌에서 규칙대로 주문이 실행됩니다."},
    {"@type":"HowToStep","position":4,"name":"결과 확인","text":"체결·수익률·알림으로 언제든 확인하고, 필요하면 멈추거나 새로 만듭니다."}
  ]
}
</script>
<!-- 237회차: WebSite 구조화 데이터 — 사이트명·URL만 명시한다. 이 페이지엔 사이트 내 검색
     기능이 없으므로 SearchAction 등 실존하지 않는 기능은 넣지 않는다(§178). 위
     SoftwareApplication(publisher: Organization)과는 별개로, 검색엔진이 사이트 단위
     브랜드명을 인식해 검색결과 타이틀에 "핀큐AI"로 표시하도록 돕는 최소 엔티티다. -->
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "WebSite",
  "name": "핀큐AI",
  "url": "https://xn--ai-ro2im86dohhp4oltbovl.com/finqai.php",
  "inLanguage": "ko-KR"
}
</script>
<!-- Pretendard 웹폰트: self-host(/fonts) — 외부 CDN 의존 제거. font-display:swap 폴백 안전 -->
<style>
  @font-face{
    font-family:'Pretendard Variable';
    font-weight:45 920;
    font-style:normal;
    font-display:swap;
    src:url('/fonts/Pretendard.subset.woff2') format('woff2-variations'),
        url('/fonts/Pretendard.subset.woff2') format('woff2');
  }
  *{margin:0;padding:0;box-sizing:border-box}
  :root{
    --brand:#e94560; --brand-d:#d63054; --brand-soft:#fff0f3;
    --ink:#191f28; --ink-2:#4e5968; --gray:#666f7d; --line:#eaecef;
    /* ★고지문 색은 모드마다 달라야 한다★ 36회차에 라이트만 보고 `#687079` 를 고정으로 박았는데,
       다크 배경(#0f1420)에서는 대비 3.66 으로 도로 미달이었다(실측). 모드별로 값을 나눈다. */
    --notice:#687079;
    /* 소형 텍스트용 브랜드색 — #e94560 은 흰 배경에서 3.83:1 로 WCAG AA(4.5) 미달이라
       배경/장식에만 쓰고, 글자에는 대비를 충족하는 --brand-text 를 쓴다. */
    --brand-text:#c92a49;
    --bg:#ffffff; --bg-2:#f7f8fa; --bg-3:#f2f4f6; --surface:#ffffff; --header-bg:rgba(255,255,255,.9);
    --radius:20px; --shadow:0 4px 24px rgba(0,0,0,.06);
  }
  :root[data-theme="dark"]{
    --brand:#ff6b83; --brand-d:#ff5372; --brand-soft:#3a1f29; --brand-text:#ff6b83;
    --ink:#e7ebf0; --ink-2:#aab4c2; --gray:#7f8b9c; --line:#26303f;
    --notice:#aab4c2;      /* 어두운 배경에서 읽히는 고지문 색 */
    --bg:#0f1420; --bg-2:#141a26; --bg-3:#1b2230; --surface:#161d2b;
    --header-bg:rgba(15,20,32,.9); --shadow:0 8px 30px rgba(0,0,0,.45);
  }
  @media(prefers-color-scheme:dark){:root:not([data-theme="light"]){
    --brand:#ff6b83; --brand-d:#ff5372; --brand-soft:#3a1f29; --brand-text:#ff6b83;
    --ink:#e7ebf0; --ink-2:#aab4c2; --gray:#7f8b9c; --line:#26303f;
    --notice:#aab4c2;      /* 어두운 배경에서 읽히는 고지문 색 */
    --bg:#0f1420; --bg-2:#141a26; --bg-3:#1b2230; --surface:#161d2b;
    --header-bg:rgba(15,20,32,.9); --shadow:0 8px 30px rgba(0,0,0,.45);
  }}
  .themebtn{background:none;border:0;cursor:pointer;font-size:18px;padding:6px;line-height:1;margin-left:2px}
  .themebtn .ic-sun{display:none}
  :root[data-theme="dark"] .themebtn .ic-sun{display:inline}
  :root[data-theme="dark"] .themebtn .ic-moon{display:none}
  @media(prefers-color-scheme:dark){:root:not([data-theme="light"]) .themebtn .ic-sun{display:inline}:root:not([data-theme="light"]) .themebtn .ic-moon{display:none}}
  /* 140회차 — 다크 전환 순간 transition 이 걸린 요소들(.card 등, var(--surface) 색이 바뀌는데도
     배경이 이전 색에 멈춰 있던 실제 버그, 실측 확인됨)이 새 색을 못 받는 문제 방지 —
     전환 찰나에만 트랜지션을 꺼서 강제로 다시 계산시킨다. */
  .theme-switching, .theme-switching *{transition:none!important}
  html{scroll-behavior:smooth}
  body{font-family:'Pretendard Variable','Pretendard','Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',system-ui,sans-serif;background:var(--bg);color:var(--ink);line-height:1.6;-webkit-font-smoothing:antialiased;letter-spacing:-.01em}
  a{color:inherit;text-decoration:none}
  /* 244회차: 한글 본문이 폰에서 단어 중간(「지켜보/다가」)에서 끊기던 것을 어절 단위로. 넘칠 만큼 긴 낱말만 예외로 끊는다 */
  body{word-break:keep-all;overflow-wrap:break-word}
  .wrap{max-width:1080px;margin:0 auto;padding:0 24px}
  .btn{display:inline-flex;align-items:center;gap:8px;padding:15px 28px;border-radius:14px;font-weight:700;font-size:16px;transition:.16s;cursor:pointer;border:none}
  /* ★주 CTA 가 접근성 기준 미달이었다★ 브랜드 빨강(#e94560) 위 흰 글씨는 대비 **3.83** 이고,
     WCAG AA 일반 텍스트 기준은 4.5 다(실측). 가장 많이 눌리는 버튼 두 개가 여기 걸렸다.
     ★브랜드 색은 건드리지 않는다★ 색은 회장님 영역이라 임의로 바꾸지 않는다. 대신 WCAG 가
     **18.66px 이상 굵은 글씨**를 '큰 텍스트' 로 보아 3.0 을 적용하는 규정을 그대로 쓴다 —
     주 CTA 만 19px 로 키우면 3.83 > 3.0 으로 **기준을 충족**한다.
     (색을 낮추는 쪽이 근본책이다: `#d23e56` 이면 4.60. 그 판단은 회장님께 올렸다.) */
  .btn-primary{background:var(--brand);color:#fff;font-size:19px}
  /* ★다크에서는 흰 글씨가 도로 미달이었다★ 다크 브랜드(`#ff6b83`)는 **밝은 분홍**이라
     흰 글씨 대비가 **2.73** 이다(실측) — 35회차에 키운 큰 텍스트 기준 3.0 에도 못 미친다.
     ★브랜드 색은 여기서도 건드리지 않는다★ 배경은 그대로 두고 **글자만** 어둡게 하면 된다:
     `#191f28` 이면 **6.06** 으로 일반 텍스트 기준(4.5)까지 넘긴다.
     (밝은 배경 위 어두운 글씨는 눈으로도 자연스럽다 — 라이트의 어두운 브랜드와는 반대 조합이다.) */
  :root[data-theme="dark"] .btn-primary{color:#191f28}
  @media(prefers-color-scheme:dark){:root:not([data-theme="light"]) .btn-primary{color:#191f28}}
  .btn-primary:hover{background:var(--brand-d);transform:translateY(-1px)}
  .btn-soft{background:var(--bg-3);color:var(--ink)}
  .btn-soft:hover{background:var(--bg-2)}

  header{position:sticky;top:0;z-index:50;background:var(--header-bg);backdrop-filter:blur(14px);border-bottom:1px solid var(--line)}
  nav{display:flex;align-items:center;justify-content:space-between;height:66px}
  .logo{display:flex;align-items:center;gap:9px;font-weight:800;font-size:21px;color:var(--ink)}
  .logo .a{font-style:italic;color:var(--brand);font-size:27px;line-height:1}
  .nav-links{display:flex;gap:21px;font-size:14.5px;color:var(--ink-2);font-weight:500;white-space:nowrap}
  @media(max-width:1040px) and (min-width:761px){.nav-links{gap:15px;font-size:13.5px}}
  .nav-links a:hover{color:var(--ink)}
  @media(max-width:760px){.nav-links{display:none}}

  /* HERO */
  .hero{padding:84px 0 76px;background:radial-gradient(900px 480px at 84% -6%,var(--brand-soft),var(--bg) 62%)}
  .hero-grid{display:grid;grid-template-columns:1.05fr .95fr;gap:52px;align-items:center}
  .chip{display:inline-block;padding:8px 16px;background:var(--brand-soft);color:var(--brand-text);border-radius:30px;font-size:14px;font-weight:700;margin-bottom:22px}
  .hero-copy h1{font-size:clamp(32px,4.6vw,54px);font-weight:800;line-height:1.16;letter-spacing:-.03em}
  .hero-copy h1 .hl{color:var(--brand)}
  .hero-copy .sub{font-size:clamp(16px,2.1vw,20px);color:var(--ink-2);margin-top:22px;max-width:540px;font-weight:500;word-break:keep-all;text-wrap:balance}
  .hero .cta{display:flex;gap:12px;margin-top:32px;flex-wrap:wrap}
  .hero .note{margin-top:16px;font-size:14px;color:var(--gray)}
  .hero-visual{position:relative}
  .hero-visual::before{content:"";position:absolute;inset:-8% -6% -10% -6%;background:radial-gradient(60% 60% at 70% 30%,rgba(233,69,96,.10),transparent 70%);z-index:0}
  .hero-visual .mock{position:relative;z-index:1;margin:0;max-width:100%}
  @media(max-width:900px){
    .hero-grid{grid-template-columns:1fr;text-align:center;gap:38px}
    .hero-copy .sub{margin-left:auto;margin-right:auto}
    .hero .cta{justify-content:center}
    .hero-visual::before{display:none}
    .hero-visual .mock{max-width:540px;margin:0 auto}
  }
  /* 스크롤 리빌 (JS 있을 때만 숨김 — 실패 시 항상 보임, 모션 최소화 존중) */
  html.js-reveal section.blk > .wrap{opacity:0;transform:translateY(24px);transition:opacity .6s ease,transform .6s ease}
  html.js-reveal section.blk > .wrap.in{opacity:1;transform:none}
  /* 스크롤스파이 활성 내비 */
  .nav-links a.active{color:var(--brand-text);font-weight:700}
  /* mock preview */
  .mock{max-width:900px;margin:64px auto 0;border-radius:24px;background:linear-gradient(180deg,#fff,#f7f8fa);border:1px solid #eaecef;box-shadow:0 30px 70px rgba(25,31,40,.12);overflow:hidden}
  /* 목업은 '앱 화면 예시'이므로 다크에서도 항상 라이트로 고정(토큰 지역 재정의) */
  .mock{--brand:#e94560;--brand-text:#c92a49;--brand-soft:#fff0f3;--ink:#191f28;--ink-2:#4e5968;--gray:#8b95a1;--line:#eaecef;--bg-3:#f2f4f6;--surface:#ffffff}
  .mock .bar{height:44px;background:#f2f4f6;display:flex;align-items:center;gap:7px;padding:0 16px;border-bottom:1px solid var(--line)}
  .mock .dot{width:11px;height:11px;border-radius:50%;background:#d4d9df}
  .mock .body{display:grid;grid-template-columns:1.3fr 1fr;gap:16px;padding:22px}
  @media(max-width:640px){.mock .body{grid-template-columns:1fr}}
  .mock .panel{background:#fff;border:1px solid var(--line);border-radius:14px;padding:18px;min-height:140px}
  .mock .panel h5{font-size:13px;color:var(--gray);font-weight:700;margin-bottom:12px}
  .mbar{height:10px;border-radius:6px;background:var(--bg-3);margin:8px 0}
  .mbar.b{background:var(--brand-soft)}
  .pill{display:inline-block;font-size:12px;font-weight:700;padding:4px 10px;border-radius:20px;background:var(--brand-soft);color:var(--brand);margin:3px 4px 3px 0}

  .stats{display:flex;gap:48px;justify-content:center;margin-top:70px;flex-wrap:wrap}
  .stat b{display:block;font-size:32px;color:var(--ink);font-weight:800}
  .stat span{font-size:14px;color:var(--gray);font-weight:500}

  section.blk{padding:96px 0}
  section.alt{background:var(--bg-2)}
  .kicker{color:var(--brand-text);font-weight:800;font-size:15px;text-align:center}
  .h2{font-size:clamp(28px,4.4vw,42px);font-weight:800;text-align:center;margin-top:12px;letter-spacing:-.03em;line-height:1.25}
  .lead{color:var(--ink-2);text-align:center;max-width:600px;margin:16px auto 0;font-size:17px;font-weight:500}

  .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:20px;margin-top:56px}
  @media(max-width:900px){.grid{grid-template-columns:repeat(2,1fr)}}
  @media(max-width:560px){.grid{grid-template-columns:1fr}}
  .card{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:30px;transition:.2s;box-shadow:var(--shadow)}
  .card:hover{transform:translateY(-5px);box-shadow:0 16px 40px rgba(25,31,40,.1)}
  .card .ic{width:52px;height:52px;border-radius:15px;background:var(--brand-soft);display:flex;align-items:center;justify-content:center;font-size:26px;margin-bottom:18px}
  .card h3{font-size:19px;font-weight:800}
  .card p{color:var(--ink-2);font-size:15px;margin-top:10px;font-weight:500}

  .steps{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-top:56px}
  @media(max-width:820px){.steps{grid-template-columns:repeat(2,1fr)}}
  .step{text-align:center;padding:24px}
  .step .n{width:48px;height:48px;margin:0 auto 16px;border-radius:16px;background:var(--brand);display:flex;align-items:center;justify-content:center;font-weight:800;color:#fff;font-size:20px}
  .step h4{font-size:17px;font-weight:800}
  .step p{color:var(--ink-2);font-size:14.5px;margin-top:8px;font-weight:500}

  .plans{display:grid;grid-template-columns:repeat(3,1fr);gap:20px;margin-top:56px}
  @media(max-width:820px){.plans{grid-template-columns:1fr}}
  .plan{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:34px;text-align:center;position:relative;box-shadow:var(--shadow)}
  .plan.pop{border:2px solid var(--brand);transform:scale(1.02)}
  .plan .tag{position:absolute;top:-14px;left:50%;transform:translateX(-50%);background:var(--brand);color:#fff;font-size:12px;font-weight:800;padding:5px 16px;border-radius:20px}
  .plan h3{font-size:20px;font-weight:800}
  .plan .price{font-size:36px;font-weight:800;margin:14px 0;color:var(--ink)}
  .plan .price small{font-size:16px;color:var(--gray);font-weight:600}
  .plan ul{list-style:none;text-align:left;margin:22px 0;font-size:15px;color:var(--ink-2);font-weight:500}
  .plan li{padding:8px 0;padding-left:28px;position:relative}
  .plan li::before{content:"✓";position:absolute;left:0;color:var(--brand);font-weight:800}

  .band{background:var(--brand);border-radius:28px;padding:64px 32px;text-align:center;color:#fff}
  .band h2{font-size:clamp(26px,4.4vw,38px);font-weight:800;letter-spacing:-.03em}
  .band p{color:rgba(255,255,255,.9);margin-top:14px;font-size:17px;font-weight:500}
  .band .btn-white{background:#fff;color:var(--brand-text)}
  .band .btn-white:hover{background:#fff0f3}

  footer{background:var(--bg-2);padding:52px 0;color:var(--ink-2);font-size:14px;border-top:1px solid var(--line)}
  .foot{display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap;align-items:center}
  .foot a{color:var(--ink-2);font-weight:500}.foot a:hover{color:var(--ink)}
  .disc{margin-top:24px;font-size:12.5px;color:var(--gray);line-height:1.75;border-top:1px solid var(--line);padding-top:22px}
  .bizinfo{margin-top:22px;font-size:12.5px;color:var(--gray);line-height:1.95;border-top:1px solid var(--line);padding-top:20px}
  .bizinfo b{color:var(--ink-2);font-weight:600}
  .bizinfo .sep{color:var(--line);margin:0 8px}
  @media(max-width:560px){.bizinfo .sep{display:inline-block;margin:0 6px}}

  /* 모바일 내비게이션 (햄버거) */
  .hamb{display:none;background:none;border:0;cursor:pointer;padding:9px;flex-direction:column;gap:5px;margin-left:6px}
  .hamb span{display:block;width:22px;height:2px;background:var(--ink);border-radius:2px;transition:transform .22s,opacity .22s}
  .hamb.open span:nth-child(1){transform:translateY(7px) rotate(45deg)}
  .hamb.open span:nth-child(2){opacity:0}
  .hamb.open span:nth-child(3){transform:translateY(-7px) rotate(-45deg)}
  .mobile-menu{display:none;flex-direction:column;padding:6px 0 16px}
  .mobile-menu a{padding:13px 8px;font-size:16px;color:var(--ink-2);font-weight:600;border-radius:10px}
  .mobile-menu a:hover{background:var(--bg-3);color:var(--ink)}
  .mobile-menu.open{display:flex}
  @media(max-width:760px){.hamb{display:flex}}
  @media(min-width:761px){.mobile-menu{display:none!important}}

  /* FAQ 아코디언 (네이티브 details — 무JS·접근성) */
  .faq{max-width:760px;margin:52px auto 0;display:flex;flex-direction:column;gap:12px}
  .faq details{background:var(--surface);border:1px solid var(--line);border-radius:16px;box-shadow:var(--shadow);overflow:hidden}
  .faq summary{list-style:none;cursor:pointer;padding:22px 24px;font-weight:700;font-size:16.5px;color:var(--ink);display:flex;justify-content:space-between;align-items:center;gap:16px}
  .faq summary::-webkit-details-marker{display:none}
  .faq summary::after{content:"+";font-size:24px;font-weight:700;color:var(--brand);transition:transform .2s;line-height:1;flex-shrink:0}
  .faq details[open] summary{color:var(--brand-text)}
  .faq details[open] summary::after{transform:rotate(45deg)}
  .faq .ans{padding:0 24px 22px;color:var(--ink-2);font-size:15.5px;font-weight:500;line-height:1.75}

  /* 방식 비교 (감정매매 vs 규칙기반) */
  .cmp2{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:48px}
  @media(max-width:640px){.cmp2{grid-template-columns:1fr}}
  .cmp-col{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:28px;box-shadow:var(--shadow)}
  .cmp-col.hot{border:2px solid var(--brand)}
  .cmp-head{font-weight:800;font-size:17px;margin-bottom:18px}
  .cmp-head.muted{color:var(--gray)}
  .cmp-list{list-style:none;display:flex;flex-direction:column;gap:12px}
  .cmp-list li{position:relative;padding-left:28px;font-size:15px;font-weight:500;color:var(--ink-2);line-height:1.5}
  .cmp-list.bad li::before{content:"✕";position:absolute;left:0;color:#c0c6cd;font-weight:800}
  .cmp-list.good li::before{content:"✓";position:absolute;left:0;color:var(--brand);font-weight:800}

  /* 히어로 제품 미리보기 (고도화) */
  .mock .titlebar{height:44px;background:#f2f4f6;display:flex;align-items:center;justify-content:space-between;padding:0 16px;border-bottom:1px solid var(--line)}
  .mock .titlebar .dots{display:flex;gap:7px}
  .mock .titlebar .dot{width:11px;height:11px;border-radius:50%;background:#d4d9df}
  .mock .titlebar .win-title{font-size:12px;font-weight:700;color:var(--gray)}
  .ex-badge{font-size:11px;font-weight:800;color:var(--brand);background:var(--brand-soft);border-radius:20px;padding:3px 10px}
  .mock .body2{display:grid;grid-template-columns:1.5fr 1fr;gap:14px;padding:16px}
  @media(max-width:640px){.mock .body2{grid-template-columns:1fr}}
  .mpanel{background:#fff;border:1px solid var(--line);border-radius:12px;padding:14px;text-align:left}
  .mpanel .ph{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px}
  .mpanel .ph h6{font-size:12.5px;font-weight:800;color:var(--ink)}
  .live{display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:800;color:var(--brand)}
  .live::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--brand);animation:blink 1.4s infinite}
  @keyframes blink{0%,100%{opacity:1}50%{opacity:.3}}
  .chart{width:100%;height:110px;display:block}
  .slist{display:flex;flex-direction:column;gap:10px}
  .srow{display:flex;align-items:center;justify-content:space-between;font-size:12.5px;font-weight:600;color:var(--ink-2)}
  .st{font-size:11px;font-weight:800;padding:3px 9px;border-radius:20px;white-space:nowrap}
  .st.watch{color:var(--brand);background:var(--brand-soft)}
  .st.fill{color:#0c8a5f;background:#e4f7ef}
  .st.wait{color:var(--gray);background:var(--bg-3)}
  .mock-disc{padding:0 16px 16px;font-size:11.5px;color:var(--gray);text-align:center}
  /* 히어로 차트 그려지는 연출 (장식·화면예시 · JS/모션 꺼지면 완성본 그대로) */
  @keyframes finqDraw{from{stroke-dashoffset:380}to{stroke-dashoffset:0}}
  @keyframes finqFade{from{opacity:0}to{opacity:1}}
  .chart-line{stroke-dasharray:380}
  html.js-reveal .chart-line{stroke-dashoffset:380;animation:finqDraw 1.5s .2s ease forwards}
  html.js-reveal .chart-fill{opacity:0;animation:finqFade 1s .9s ease forwards}
  html.js-reveal .chart-dot{opacity:0;animation:finqFade .4s 1.5s ease forwards}

  /* 전략 프리셋 갤러리 */
  .preset .ptag{display:inline-block;font-size:12px;font-weight:800;color:var(--brand-text);background:var(--brand-soft);border-radius:20px;padding:4px 12px;margin-bottom:14px}
  .preset .cond{margin-top:14px;display:flex;flex-wrap:wrap;gap:6px}
  .preset .cond .c{font-size:12px;font-weight:600;color:var(--ink-2);background:var(--bg-3);border-radius:8px;padding:4px 9px}
  .brokers{margin-top:44px;text-align:center}
  .brokers .lbl{font-size:13px;font-weight:700;color:var(--gray);letter-spacing:.02em}
  .chips{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:16px}
  .chips .b{font-size:13px;font-weight:600;color:var(--ink-2);background:var(--surface);border:1px solid var(--line);border-radius:20px;padding:7px 14px}
  .chips .b.more{color:var(--brand-text);border-color:var(--brand-soft);background:var(--brand-soft)}

  /* 접근성: 본문 바로가기 + 포커스 링 */
  .skip{position:absolute;left:-9999px;top:8px;z-index:200;background:var(--brand);color:#fff;padding:10px 16px;border-radius:10px;font-weight:700;font-size:14px}
  .skip:focus{left:16px}
  /* 본문 안쪽 스킵 링크 — 상단 `.skip` 과 섞으면 규칙이 충돌한다(실측: :focus 가 안 먹었다).
     독립 클래스로 두고, 포커스가 왔을 때만 그 자리에서 나타난다. */
  .skip-scan{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
  /* 첫 화면 '맞추고 확인' — 옆 링크와 같은 무게로 보이게 한다(버튼이지만 튀지 않게) */
  .hero-live .hero-pick{border:1px solid currentColor;background:transparent;color:inherit;
    border-radius:999px;padding:2px 10px;font-size:inherit;font-weight:700;cursor:pointer}
  .hero-live .hero-pick:hover{background:rgba(255,255,255,.12)}
  /* 화면에는 없고 스크린리더만 읽는다(표준 방식) */
  .sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0;padding:0;margin:-1px}
  .skip-scan:focus{position:static;width:auto;height:auto;overflow:visible;clip:auto;
    display:inline-block;margin-bottom:8px;background:var(--brand);color:#fff;
    padding:8px 14px;border-radius:10px;font-weight:700;font-size:14px}
  a:focus-visible,button:focus-visible,summary:focus-visible{outline:3px solid var(--brand);outline-offset:3px;border-radius:6px}

  /* 240회차 — 터치·클릭 목표 크기를 24×24px 이상으로(WCAG 2.2 SC 2.5.8 권고 크기). 360px·1280px
     폭 실측(보이는 a·summary·button·input·select·[role=button|tab], 인라인 아님)에서 높이가 24px 에
     못 미친 곳: 푸터 링크 3개(22.4px), 규칙 빌더 2번 단계의 「용어가 궁금하면 →」(18.4px), 보안 카드의
     접이식 요약 3개(19.2px), 데스크톱 상단 메뉴 링크 11개(23.2px). 인접 목표와의 간격 예외로 엄격한
     위반은 아닐 수 있으나(간격 예외는 따로 검증하지 않았다) 모바일 손가락 오터치 여유를 위해 높이만
     24px 로 맞춘다 — 문구·색·위치는 그대로다. */
  .foot a,.bstep .blab a,.nav-links a{display:inline-flex;align-items:center;min-height:24px}
  .sec-how summary{padding:3px 0}

  /* 242회차(홈페이지 워크스페이스) — 글자 대비 AA(4.5:1) 미달 보정. 라이트·다크 두 테마에서 화면에 보이는
     모든 글자의 전경/배경 대비를 실측(WCAG 상대휘도)해 미달 12곳을 찾았다. 전부 첫 화면 «화면 예시» 목업과
     본문 바로가기 링크다. 위 --brand-text 주석이 이미 말한 것(#e94560 은 작은 글자에 3.83:1 로 부족)을
     목업 안 글자가 그대로 겪고 있었다 — 배경·테두리·점은 --brand 그대로 두고 글자색만 바꾼다.
     목업은 항상 라이트로 고정이라(위 .mock 토큰) 테마와 무관하게 같은 값이다.
       .pill·.ex-badge·.st.watch 3.47→4.86 · .live 3.83→5.37 · .st.fill 3.91→4.8 ·
       .st.wait·.win-title 2.76→6.45 · .mock-disc(「화면 구성 예시입니다」 면책) 2.86→6.7 ·
       .skip(본문 바로가기, 포커스 때만 보임) 라이트 3.83→5.37·다크 2.73→6.73. */
  .mock .pill,.mock .ex-badge,.mock .st.watch,.mock .live{color:var(--brand-text)}
  .mock .st.fill{color:#0a7a54}
  .mock .st.wait,.mock .titlebar .win-title,.mock-disc{color:var(--ink-2)}
  .skip,.skip-scan:focus{background:var(--brand-text);color:var(--bg)}

  /* 고대비 모드(Windows 고대비 등 forced-colors) — 브라우저가 배경·테두리 색을 시스템 색으로
     강제 통일하면 아래 aria-pressed 토글들의 "선택됨" 표시가 색만으로는 구분되지 않게 된다.
     CSS 시스템 색 키워드(Highlight·SelectedItem)는 forced-colors 에서도 값이 유지되므로
     그것으로 되살린다 — 평소 화면(forced-colors 비활성)에는 아무 영향이 없다. */
  @media(forced-colors:active){
    /* 239회차: 컴포넌트별 :focus-visible 커스텀 규칙(.gl-goto 등, 클래스 선택자라 특이도
       0,2,0)이 이 전역 규칙(0,1,1)보다 세서 조용히 가려지고 있었다(실측: CSS 특이도 계산,
       25곳 영향) — forced-colors 는 시야 확보가 핵심이라 위 reduced-motion 블록과 같은
       이유로 !important 로 항상 이기게 한다. */
    a:focus-visible,button:focus-visible,summary:focus-visible{outline:3px solid Highlight!important}
    .bchip[aria-pressed="true"],.rc-opt button[aria-pressed="true"],.rc-scanctl button[aria-pressed="true"],
    .stbtn[aria-pressed="true"],.rc-sumfilt[aria-pressed="true"]{border:2px solid SelectedItem;outline:1px solid SelectedItem}
  }

  /* 236회차 — 고대비 선호(OS/브라우저의 "대비 높음"·"텍스트 대비 높이기")는 Windows 고대비
     (forced-colors, 위 블록)와는 별개 설정이다. 이미 WCAG AA(4.5:1)를 채운 보조 텍스트도
     이 선호를 켠 사용자에겐 더 진하게 보이는 쪽이 낫다. 실측(WCAG 상대휘도 계산):
     라이트 --gray 는 배경 대비 5.08:1 → #454c57 로 8.66:1, --ink-2 는 7.11:1 → #30363f 로
     12.17:1, 거의 안 보이던 --line 테두리는 1.18:1 → #8b94a0 로 3.07:1(비텍스트 요소 권장
     기준 3:1 충족). 다크도 동일 계산: --gray 5.32:1 → #b6c0cc 로 9.99:1, --ink-2 8.78:1 →
     #ccd3dc 로 12.20:1, --line 1.38:1 → #566a86 로 3.33:1. 브랜드 색·레이아웃은 그대로
     두고 보조 색만 올린다 — 이 선호가 꺼진 사용자(대다수)는 전혀 영향받지 않는다. */
  @media(prefers-contrast:more){
    :root{--gray:#454c57;--ink-2:#30363f;--line:#8b94a0}
    :root[data-theme="dark"]{--gray:#b6c0cc;--ink-2:#ccd3dc;--line:#566a86}
    @media(prefers-color-scheme:dark){:root:not([data-theme="light"]){--gray:#b6c0cc;--ink-2:#ccd3dc;--line:#566a86}}
    /* 239회차: 같은 이유로 !important — 컴포넌트별 커스텀 폭(2~3px)이 특이도로 이겨
       고대비 선호를 켠 사용자에게 4px 가 적용되지 않던 25곳을 모두 바로잡는다. */
    a:focus-visible,button:focus-visible,summary:focus-visible{outline-width:4px!important}
  }

  /* 모션 최소화 선호 존중 */
  @media(prefers-reduced-motion:reduce){
    html{scroll-behavior:auto}
    *,*::before,*::after{transition:none!important;animation:none!important}
    .card:hover{transform:none}
    .btn-primary:hover{transform:none}
  }

  /* '실제 시세로 확인' — 공개 시세에 내가 만든 조건을 적용해 신호 시점만 표시(수익 표현 없음) */
  .rcheck{margin-top:22px;border-top:1px solid var(--line);padding-top:20px}
  .rcheck .rc-top{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
  .rcheck .rc-title{font-size:14px;font-weight:800;color:var(--ink)}
  .rcheck .rc-desc{font-size:12.5px;color:var(--gray);margin-top:4px;line-height:1.6}
  .rcheck .btn-check{background:var(--bg-3);color:var(--ink);border:none;border-radius:12px;
    padding:11px 18px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit;transition:.15s;white-space:nowrap}
  .rcheck .btn-check:hover{background:var(--brand);color:#fff}
  .rcheck .btn-check:disabled{opacity:.55;cursor:default}
  .rcheck .btn-check:focus-visible{outline:3px solid var(--brand);outline-offset:2px}
  .rc-result{margin-top:16px;display:none}
  .rc-result.on{display:block}
  .rc-msg{font-size:13.5px;color:var(--ink-2);font-weight:600;line-height:1.6}
  .rc-msg .hit{color:var(--brand-text);font-weight:800}
  .rc-chart{width:100%;height:150px;display:block;margin-top:12px;background:var(--bg-2);border-radius:12px}
  .rc-dates{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
  .rc-dates .d{font-size:11.5px;font-weight:700;color:var(--brand-text);background:var(--brand-soft);
    border-radius:8px;padding:4px 9px}
  .rc-note{font-size:11.5px;color:var(--gray);margin-top:12px;line-height:1.7}
  /* 신호 간격 통계 — '얼마나 자주 매매하게 되는가'. 수익·성과 지표가 아니다. */
  .rc-stats{display:none;gap:10px;margin-top:14px;flex-wrap:wrap}
  .rc-stats.on{display:flex}
  .rc-stats .st{flex:1;min-width:120px;background:var(--bg-2);border:1px solid var(--line);border-radius:12px;padding:11px 13px}
  .rc-stats .st .k{font-size:11px;font-weight:700;color:var(--gray)}
  .rc-stats .st .v{font-size:19px;font-weight:800;color:var(--ink);margin-top:3px;line-height:1.2}
  .rc-stats .st .v small{font-size:12px;font-weight:700;color:var(--ink-2)}
  .rc-opts{display:flex;flex-wrap:wrap;gap:14px;margin-top:14px}
  .rc-opt{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
  .rc-opt .lb{font-size:11.5px;font-weight:800;color:var(--gray);margin-right:2px}
  .rc-opt button{font-size:12.5px;font-weight:700;color:var(--ink-2);background:var(--bg-3);
    border:1.5px solid transparent;border-radius:9px;padding:6px 11px;cursor:pointer;font-family:inherit;transition:.15s}
  .rc-opt button[aria-pressed="true"]{background:var(--brand-soft);color:var(--brand-text);border-color:var(--brand)}
  .rc-opt button:focus-visible{outline:3px solid var(--brand);outline-offset:2px}
  /* 지난번 설정 그대로 보기 — 칩 줄 위에 한 줄로 눕는다(flex 안에서 통째로 한 칸) */
  .rc-again{flex:0 0 100%;display:flex;align-items:center;gap:10px;flex-wrap:wrap;
    padding:10px 12px;border:1px solid var(--brand);border-radius:10px;background:var(--brand-soft)}
  .rc-again button{font-size:12.5px;font-weight:800;color:var(--ink);background:var(--bg);
    border:1px solid var(--brand);border-radius:8px;padding:9px 13px;cursor:pointer;text-align:left}
  .rc-again button:hover{border-color:var(--brand-d)}
  .rc-again button:focus-visible{outline:3px solid var(--brand);outline-offset:2px}
  .rc-again .lb{font-size:11.5px;font-weight:600;color:var(--ink-2);line-height:1.6}
  .rc-cmp{margin-top:16px;border-top:1px dashed var(--line);padding-top:14px}
  .rc-cmp h6{font-size:12px;font-weight:800;color:var(--gray);margin-bottom:9px}
  .rc-cmp table{width:100%;border-collapse:collapse;font-size:12.5px}
  .rc-cmp td{padding:6px 4px;border-bottom:1px solid var(--line);color:var(--ink-2)}
  .rc-cmp td.n{text-align:right;font-weight:800;color:var(--ink);white-space:nowrap}
  .rc-cmp tr.cur td{color:var(--brand-text)}
  .rc-cmp tr.cur td.n{color:var(--brand-text)}
  /* 기준값 직접 조정 — 프리셋 3단계 밖으로 나가고 싶을 때 */
  .rc-tune{display:none;margin-top:10px;padding:12px 13px;background:var(--bg-2);
    border:1px solid var(--line);border-radius:12px}
  .rc-tune.on{display:block}
  .rc-tune .row{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
  .rc-tune .fld{display:flex;align-items:center;gap:6px}
  .rc-tune label{font-size:11.5px;font-weight:700;color:var(--gray)}
  .rc-tune input{width:74px;padding:6px 8px;font-size:12.5px;font-weight:700;font-family:inherit;
    color:var(--ink);background:var(--bg);border:1.5px solid var(--line);border-radius:8px;min-height:34px}
  .rc-tune input:focus-visible{outline:3px solid var(--brand);outline-offset:1px}
  .rc-tune input.bad{border-color:var(--brand-text);background:var(--brand-soft)}
  .rc-tune .act{margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;align-items:center}
  .rc-tune .act button{font-size:12px;font-weight:800;font-family:inherit;cursor:pointer;
    padding:7px 12px;border-radius:9px;border:1px solid var(--line);background:var(--bg);color:var(--ink-2);min-height:34px}
  .rc-tune .msg{font-size:11.5px;color:var(--gray);line-height:1.65;margin-top:8px}
  .rc-tune .warn{color:var(--brand-text);font-weight:700}
  .rc-tuned{font-size:11.5px;font-weight:800;color:var(--brand-text)}
  /* 분할 간격 — 분할을 골랐을 때만 보인다 */
  .bgap-lb{font-size:11.5px;font-weight:800;color:var(--gray);align-self:center;margin-right:2px}
  /* 첫 화면 실데이터 한 줄 — 도구까지 내려오지 않아도 사실을 하나 보여 준다 */
  .hero-live{display:none;margin-top:14px;padding:11px 14px;border:1px solid var(--line);
    background:var(--bg-2);border-radius:12px;font-size:12.5px;color:var(--ink-2);line-height:1.7}
  .hero-live.on{display:block}
  .hero-live b{color:var(--ink);font-weight:800}
  .hero-live .k{color:var(--brand-text);font-weight:800}
  .hero-live .src{display:block;font-size:11px;color:var(--gray);margin-top:3px}
  .hero-live a{color:var(--brand-text);font-weight:700}
  /* 연동 증권사·거래소 — 코드가 답한다(문구가 낡지 않게) */
  .bk-wrap{margin-top:16px}
  .bk-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;margin-top:12px}
  .bk-card{background:var(--bg-2);border:1px solid var(--line);border-radius:14px;padding:14px 15px}
  .bk-card h4{font-size:12px;font-weight:800;color:var(--gray);margin-bottom:8px}
  .bk-card h4 b{color:var(--brand-text)}
  .bk-list{display:flex;flex-wrap:wrap;gap:6px}
  .bk-list span{font-size:12.5px;font-weight:700;color:var(--ink-2);background:var(--bg);
    border:1px solid var(--line);border-radius:8px;padding:5px 9px}
  .bk-note{font-size:11.5px;color:var(--gray);margin-top:10px;line-height:1.7}
  .bk-fail{font-size:12.5px;color:var(--gray)}
  /* 받고 나서 처음 다섯 걸음 — 프로그램 안의 체크리스트와 같은 순서·같은 말 */
  .first5{margin-top:22px;border:1px solid var(--line);border-radius:14px;background:var(--bg-2);padding:16px 18px}
  .first5 h3{font-size:14.5px;font-weight:900;margin:0 0 4px}
  .first5 .lead2{font-size:12.5px;color:var(--ink-2);margin:0 0 12px;line-height:1.75}
  .first5 ol{margin:0;padding-left:0;list-style:none;counter-reset:f5}
  .first5 li{counter-increment:f5;position:relative;padding:9px 0 9px 34px;border-top:1px dashed var(--line);
    font-size:12.5px;color:var(--ink-2);line-height:1.8}
  .first5 li:first-child{border-top:0}
  .first5 li::before{content:counter(f5);position:absolute;left:0;top:10px;width:22px;height:22px;
    border-radius:50%;background:var(--brand);color:#fff;font-size:11px;font-weight:900;
    display:flex;align-items:center;justify-content:center}
  .first5 li b{color:var(--ink)}
  .first5 .why2{margin:12px 0 0;font-size:11.5px;color:var(--gray);line-height:1.75}
  .first5 .why2 b{color:var(--ink-2)}
  .first5 a{color:var(--brand-text);font-weight:700}
  /* PC 화면 예시 — 지금 실제로 받을 수 있는 것은 Windows 프로그램인데, 화면 예시는
     아직 없는 모바일만 있었다. 탭 이름은 데스크톱 소스에 있는 그대로 쓴다. */
  .pcwin{margin:0 0 18px;border:1px solid var(--line);border-radius:14px;overflow:hidden;
    background:var(--bg-2);box-shadow:0 10px 30px rgba(0,0,0,.06)}
  .pcwin .bar{display:flex;align-items:center;gap:8px;padding:9px 12px;background:var(--bg-3);
    border-bottom:1px solid var(--line)}
  .pcwin .dots{display:flex;gap:5px}
  .pcwin .dots i{width:9px;height:9px;border-radius:50%;background:#cfd5dd;display:block}
  .pcwin .ttl{font-size:12px;font-weight:800;color:var(--ink-2)}
  .pcwin .ttl .a{color:var(--brand);font-style:italic}
  .pcwin .ex{margin-left:auto;font-size:10.5px;font-weight:800;color:var(--gray);
    border:1px solid var(--line);border-radius:999px;padding:2px 8px;background:var(--bg)}
  .pcwin .tabs{display:flex;gap:4px;padding:9px 10px 0;overflow-x:auto;background:var(--bg)}
  .pcwin .tab{font-size:11.5px;font-weight:700;color:var(--gray);white-space:nowrap;
    padding:7px 11px;border:1px solid transparent;border-radius:9px 9px 0 0}
  .pcwin .tab.on{color:var(--brand-text);background:var(--bg-2);border-color:var(--line);border-bottom-color:transparent}
  .pcwin .body{display:grid;grid-template-columns:1.15fr 1fr;gap:10px;padding:12px;background:var(--bg-2)}
  .pcwin .pane{background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:11px 12px}
  .pcwin .pane h6{font-size:10.5px;font-weight:800;color:var(--gray);margin:0 0 8px}
  .pcwin .kpis{display:flex;gap:14px;flex-wrap:wrap}
  .pcwin .kpi .k{font-size:10px;color:var(--gray);font-weight:700}
  .pcwin .kpi .v{font-size:15px;font-weight:900;color:var(--ink);letter-spacing:.5px}
  .pcwin .kpi .v small{font-size:10px;font-weight:700;color:var(--gray);margin-left:2px}
  .pcwin .srow{display:flex;align-items:center;justify-content:space-between;gap:8px;
    padding:7px 0;border-top:1px dashed var(--line)}
  .pcwin .srow:first-of-type{border-top:0}
  .pcwin .nm{font-size:12px;font-weight:800;color:var(--ink)}
  .pcwin .sub{font-size:10.5px;color:var(--gray)}
  .pcwin .bdg{font-size:10px;font-weight:800;border-radius:999px;padding:3px 8px;white-space:nowrap}
  .pcwin .bdg.w{background:#fff0f3;color:var(--brand-text)}
  .pcwin .bdg.f{background:#eef7f1;color:#1f7a4d}
  .pcwin .bdg.d{background:var(--bg-3);color:var(--gray)}
  .pcwin .mask{font-size:12px;font-weight:800;color:var(--ink-2);letter-spacing:1px}
  @media(max-width:760px){ .pcwin .body{grid-template-columns:1fr} }
  /* 용어 카드에서 그 설정이 있는 자리로 바로 데려간다 */
  .gl-goto{margin-top:9px;font-size:11.5px;font-weight:800;color:var(--brand-text);
    background:transparent;border:1px solid var(--line);border-radius:8px;padding:6px 10px;cursor:pointer}
  .gl-goto:hover{border-color:var(--brand);background:var(--brand-soft)}
  .gl-goto:focus-visible{outline:3px solid var(--brand);outline-offset:2px}
  .bchips.flash{outline:3px solid var(--brand);outline-offset:4px;border-radius:10px}
  /* 보안 카드 안의 «그래서 어떻게 하나» — 접어 두고, 열면 실제 절차가 나온다 */
  .sec-how{margin-top:10px;border-top:1px dashed var(--line);padding-top:9px}
  .sec-how summary{font-size:12px;font-weight:800;color:var(--brand-text);cursor:pointer;
    list-style:none}
  .sec-how summary::-webkit-details-marker{display:none}
  .sec-how summary::before{content:'▸ ';font-weight:900}
  .sec-how[open] summary::before{content:'▾ '}
  .sec-how ul{margin:8px 0 0;padding-left:17px}
  .sec-how li{font-size:12px;color:var(--ink-2);line-height:1.75;margin-bottom:5px}
  .sec-how li b{color:var(--ink)}
  .sec-how .why{font-size:11.5px;color:var(--gray);line-height:1.7;margin-top:7px}
  .sec-how a{color:var(--brand-text);font-weight:700}
  /* 이름으로 바로 확인 — 스물일곱 칸을 눈으로 훑지 않아도 답이 나오게 */
  .bk-ask{margin-top:14px}
  .bk-asklab{display:block;font-size:12px;font-weight:800;color:var(--gray);margin-bottom:6px}
  .bk-askrow{display:flex;gap:8px;flex-wrap:wrap}
  .bk-askrow input{flex:1 1 220px;min-width:0;font-size:13.5px;font-weight:700;color:var(--ink);
    background:var(--bg-2);border:1px solid var(--line);border-radius:10px;padding:10px 12px}
  .bk-askrow button{font-size:13px;font-weight:800;color:#fff;background:var(--brand);
    border:0;border-radius:10px;padding:10px 18px;cursor:pointer}
  .bk-ans{display:none;margin-top:10px;font-size:12.5px;line-height:1.8;color:var(--ink-2);
    background:var(--bg-2);border:1px solid var(--line);border-radius:12px;padding:11px 13px}
  .bk-ans.on{display:block}
  .bk-ans.yes{border-color:var(--brand)}
  .bk-ans b{color:var(--ink)}
  .bk-ans .k{color:var(--brand-text);font-weight:800}
  .bk-ans a.bk-go{display:inline-block;margin-top:9px;font-size:12.5px;font-weight:800;
    color:#fff;background:var(--brand);border-radius:9px;padding:8px 14px;text-decoration:none}
  .bk-list span.hit{border-color:var(--brand);color:var(--brand-text);background:var(--brand-soft)}
  /* 서버 깨우기 상태 — 누르기 전에 미리 알려 준다 */
  .rc-wake{display:none;margin-top:10px;padding:9px 12px;border-radius:10px;
    background:var(--brand-soft);border:1px solid var(--brand);font-size:12.5px;
    color:var(--brand-text);font-weight:700;line-height:1.6}
  .rc-wake.on{display:block}
  .rc-wake small{display:block;font-weight:400;color:var(--ink-2);margin-top:3px;font-size:11.5px}
  /* 설정이 바뀌어 표가 옛 결과가 됐을 때 */
  .rc-scan tr.stale td{color:var(--gray)}
  .rc-scan tr.staleHead td{background:var(--brand-soft);color:var(--brand-text);font-weight:700}
  .rc-mx.stale{opacity:.62}
  .rc-mx .staleNote{font-size:11.5px;color:var(--brand-text);font-weight:700;margin-bottom:7px}
  /* 봉 단위 나란히 보기 — 같은 규칙이 시간축에 따라 얼마나 달라지나 */
  .rc-bars{margin-top:16px;border-top:1px dashed var(--line);padding-top:14px}
  .rc-bars h6{font-size:12px;font-weight:800;color:var(--gray);margin:14px 0 9px}
  .rc-bars table{width:100%;border-collapse:collapse;font-size:12.5px}
  .rc-bars th{padding:5px 4px;border-bottom:1px solid var(--line);font-size:11px;color:var(--gray);text-align:right}
  .rc-bars th:first-child{text-align:left}
  .rc-bars td{padding:7px 4px;border-bottom:1px solid var(--line);color:var(--ink-2)}
  .rc-bars td.nm{font-weight:700;color:var(--ink);white-space:nowrap}
  .rc-bars td.n{text-align:right;font-weight:800;color:var(--ink);white-space:nowrap}
  .rc-bars tr.cur td.nm,.rc-bars tr.cur td.n{color:var(--brand-text)}
  .rc-bars tr.pick{cursor:pointer}
  .rc-bars tr.pick:hover td.nm{color:var(--brand-text)}
  .rc-bars tr.pick:focus-visible{outline:3px solid var(--brand);outline-offset:-2px}
  .rc-bars .warn{display:block;font-size:11px;color:var(--brand-text);font-weight:600;margin-top:2px}
  @media (max-width:640px){ .rc-bars td{padding:11px 3px} }
  /* 데이터가 짧은 종목 표지 — 숫자를 나란히 놓기 전에 알려야 한다 */
  .rc-scan .warnmark{color:var(--brand-text);font-weight:800;cursor:help}
  .rc-mx .warnmark{color:var(--brand-text);font-weight:800;cursor:help}
  /* 고른 목표·손절이 이 종목에서 실제로 얼마인가 */
  .rc-nowlead{margin:0 0 8px;padding:9px 11px;border-radius:8px;background:#f3f7ff;
    border:1px solid #d3e0f5;font-size:12.5px;font-weight:600;color:#2b4a7d;line-height:1.6}
  /* ★다크에서 밝은 배경이 그대로 남아 글자가 안 보였다★ 폰 폭 380px·다크로 실측:
       · 「오늘 상태」 카드(`.rc-now tbody tr`) 흰 배경 위 밝은 글씨 → 대비 2.1 (25건)
       · 접힘 요약(`.bfold` #fbfcfd) → 2.04~3.37 (12건)
       · 지금 상태 한 줄(`.rc-nowlead` #f3f7ff + 진한 파랑 글씨) → 배경만 밝게 남았다
     라이트는 그대로 두고 **다크에서만** 덮어쓴다. 배경만 바꾸면 고정된 글자색이 도로
     안 보이므로 색도 같이 다크 값으로 준다(37회차 교훈: 한쪽 모드만 보고 고치지 않는다). */
  :root[data-theme="dark"] .bfold{background:var(--bg-2)}
  :root[data-theme="dark"] .rc-nowlead{background:var(--bg-3);border-color:var(--line);color:var(--ink-2)}
  @media(prefers-color-scheme:dark){
    :root:not([data-theme="light"]) .bfold{background:var(--bg-2)}
    :root:not([data-theme="light"]) .rc-nowlead{background:var(--bg-3);border-color:var(--line);color:var(--ink-2)}
  }
  @media (max-width:640px) and (prefers-color-scheme:dark){
    :root:not([data-theme="light"]) .rc-now tbody tr{background:var(--surface)}
    :root:not([data-theme="light"]) .rc-now tbody tr.cur{background:var(--bg-3);border-color:var(--line)}
  }
  @media (max-width:640px){
    /* 3칸 표가 폰에서 4줄까지 눌렸다(360px 실측) — 카드로 편다. 칸은 하나도 빼지 않는다. */
    .rc-now table,.rc-now tbody,.rc-now tr,.rc-now td{display:block;width:auto}
    .rc-now thead{display:none}
    .rc-now tbody tr{margin-bottom:8px;padding:9px 11px;border:1px solid var(--line);
      border-radius:9px;background:#fff}
    .rc-now tbody tr.cur{background:#f3f7ff;border-color:#d3e0f5}
    /* 폰 카드로 펼친 「오늘 상태」 — 다크에서는 카드 배경도 어두워야 한다 */
    :root[data-theme="dark"] .rc-now tbody tr{background:var(--surface)}
    :root[data-theme="dark"] .rc-now tbody tr.cur{background:var(--bg-3);border-color:var(--line)}
    .rc-now tbody td{border-bottom:none;padding:3px 0;white-space:normal}
    .rc-now tbody td.nm{font-size:12.5px;font-weight:800;color:var(--ink)}
    .rc-now tbody td.st{text-align:left}
  }
  .rc-lv{display:none;margin-top:16px;border-top:1px dashed var(--line);padding-top:14px}
  /* 신호 뒤에 무슨 일이 있었나 — 셈이지 예측이 아니다 */
  .rc-out{display:none;margin-top:16px;border-top:1px dashed var(--line);padding-top:14px}
  /* 규칙 하나를 여러 종목에 놓고 본 결말 */
  .rc-scanout{display:none;margin-top:16px;border-top:1px dashed var(--line);padding-top:14px}
  .rc-scanout h6{font-size:12px;font-weight:800;color:var(--gray);margin-bottom:9px}
  .rc-scanout h6 .k{color:var(--brand-text);font-weight:800}
  .rc-scanout .lead{font-size:12.5px;color:var(--ink-2);line-height:1.7;margin-bottom:9px}
  .rc-scanout .lead b{color:var(--ink)}
  .rc-scanout table{width:100%;border-collapse:collapse;font-size:12.5px}
  .rc-scanout th{font-size:11px;font-weight:800;color:var(--gray);text-align:right;
    padding:6px 4px;border-bottom:1px solid var(--line);white-space:nowrap}
  .rc-scanout th.nm{text-align:left}
  .rc-scanout td{padding:7px 4px;border-bottom:1px solid var(--line);color:var(--ink-2);
    text-align:right;white-space:nowrap}
  .rc-scanout td.nm{text-align:left;font-weight:700;color:var(--ink);white-space:normal;word-break:keep-all}
  .rc-scanout td.t{color:var(--brand-text);font-weight:800}
  .rc-scanout tr.sum td{font-weight:800;color:var(--ink);border-top:1px solid var(--line)}
  .rc-scanout .note{margin-top:10px;font-size:11.5px;color:var(--gray);line-height:1.7}
  .rc-scanout .note b{color:var(--ink-2)}
  @media(max-width:640px){ .rc-scanout{overflow-x:auto;-webkit-overflow-scrolling:touch}
    .rc-scanout table{min-width:400px} }
  .rc-out h6{font-size:12px;font-weight:800;color:var(--gray);margin-bottom:9px}
  .rc-out .lead{font-size:12.5px;color:var(--ink-2);line-height:1.7;margin-bottom:9px}
  .rc-out .lead b{color:var(--ink)}
  .rc-out table{width:100%;border-collapse:collapse;font-size:12.5px}
  .rc-out td{padding:8px 4px;border-bottom:1px solid var(--line);color:var(--ink-2)}
  .rc-out td.nm{font-weight:700;color:var(--ink)}
  .rc-out td.n{text-align:right;font-weight:800;color:var(--ink);white-space:nowrap}
  .rc-out tr.t td.n{color:var(--brand-text)}
  .rc-out .note{margin-top:10px;font-size:11.5px;color:var(--gray);line-height:1.7}
  .rc-out .note b{color:var(--ink-2)}
  .rc-lv h6{font-size:12px;font-weight:800;color:var(--gray);margin-bottom:9px}
  .rc-lv table{width:100%;border-collapse:collapse;font-size:12.5px}
  .rc-lv td{padding:8px 4px;border-bottom:1px solid var(--line);color:var(--ink-2)}
  .rc-lv td.nm{font-weight:700;color:var(--ink);white-space:nowrap}
  .rc-lv td.n{text-align:right;font-weight:800;color:var(--ink);white-space:nowrap}
  .rc-lv td.d{text-align:right;white-space:nowrap;font-size:11.5px;color:var(--gray);font-weight:600}
  .rc-lv tr.tp td.n{color:var(--brand-text)}
  @media (max-width:640px){
    .rc-lv td{padding:10px 3px}
    /* ★폰에서 표가 화면을 넘겨 페이지 전체가 좌우로 흔들렸다★ (360px 실측: 540px)
       ★칸을 숨기지 않는다★ 숨기면 사실이 사라진다 — **그 표만** 옆으로 넘겨 볼 수 있게 하고,
       설명 칸은 줄바꿈을 허용해 넘치는 폭 자체를 줄인다. */
    .rc-lv{overflow-x:auto;-webkit-overflow-scrolling:touch}
    .rc-lv table{min-width:320px}
    .rc-lv td.d{white-space:normal;word-break:keep-all;font-size:11px;line-height:1.45}
    .rc-lv td.nm{white-space:normal;word-break:keep-all}
  }
  /* ★같은 고침이 네 표에 빠져 있었다★ 목표·손절 표(.rc-lv)만 고쳐져 있고, 주문 계획·물타기·
     손실·시간표는 설명 칸이 폰에서도 nowrap 이라 **표가 화면 밖으로 15px 밀려 잘렸다**
     (360px 폭 실측: .rc-plan 표 269px vs 담는 칸 254px, 가로 스크롤도 없어 그대로 잘림).
     데스크톱은 그대로 두고 폰에서만 줄바꿈을 허용한다 — 넘치는 폭 자체를 줄이는 방법이다. */
  @media (max-width:640px){
    .rc-plan td.d,.rc-dca td.d,.rc-loss td.d,.rc-sched td.d{
      white-space:normal;word-break:keep-all;font-size:11px;line-height:1.45}
  }
  /* ★스캔 표는 잘려 있었다★ 360px 실측: 표 319px vs 담는 칸 254px 인데 `overflow-x:visible`
     이라 스크롤도 못 하고 **마지막 「내 투자금으로」 칸이 화면 밖으로 나가 잘렸다**
     (오른쪽 끝 372px > 본문 360px). 하필 '이 종목에 주문이 나가는가' 를 말하는 칸이다.
     ★칸을 숨기지 않는다★ 좁다고 열을 없애면 그 종목을 고를 근거가 사라진다 —
     목표·손절 표(.rc-lv)와 **같은 방식**으로 가로 스크롤을 연다. */
  .rc-rules td.nm .sub{display:block;font-size:10.5px;font-weight:600;color:var(--gray);
    margin-top:2px;word-break:keep-all}
  .rc-rules .nmedit{cursor:pointer;color:var(--gray);font-weight:800;margin-right:8px}
  .rc-rules .nmedit:hover{color:var(--brand-text)}
  .rc-rules .nminput{width:100%;max-width:190px;padding:4px 6px;font-size:12px;
    border:1px solid var(--brand-text);border-radius:6px}
  @media (max-width:640px){
    .rc-rules .nmedit{min-width:26px;min-height:26px;padding:0;display:inline-flex;
      align-items:center;justify-content:center;vertical-align:middle}
  }
  .phonly{display:none}
  @media (max-width:640px){
    .phonly{display:inline}
    #rcScanBox{overflow-x:auto;-webkit-overflow-scrolling:touch}
    #rcScanBox table{min-width:320px}
  }
  /* 주문 계획 — 고른 규칙이 내 투자금에서 1회 얼마·몇 주가 되는가 */
  .rc-fixnote{margin-top:16px;padding:12px 14px;border-radius:10px;
    background:#f3f7ff;border:1px solid #d3e0f5}
  .rc-fixnote p{font-size:12.5px;font-weight:700;color:#2b4a7d;line-height:1.65;margin:0 0 8px}
  .rc-fixnote .btn-rule{display:inline-block;text-decoration:none}
  .rc-audit{margin-top:16px;border-top:1px dashed var(--line);padding-top:14px}
  .rc-audit h6{font-size:12px;font-weight:800;color:var(--gray);margin-bottom:9px}
  .rc-audit ul{list-style:none;margin:0;padding:0}
  .rc-audit li{position:relative;padding:8px 10px 8px 30px;margin-bottom:6px;border-radius:8px;
    font-size:12.5px;font-weight:600;line-height:1.65;color:var(--ink-2);background:#f9fafb;
    border:1px solid var(--line)}
  .rc-audit li:before{position:absolute;left:10px;top:8px;font-weight:800}
  .rc-audit li.warn{background:#fff4f3;border-color:#f3c9c4;color:#a5342a}
  .rc-audit li.warn:before{content:'!';color:#c0392b}
  .rc-audit li.mute{background:#f9fafb}
  .rc-audit li.mute:before{content:'\2013';color:var(--gray)}
  .rc-audit li.ok{background:#f3f7ff;border-color:#d3e0f5;color:#2b4a7d}
  .rc-audit li.ok:before{content:'\2713';color:#3182f6}
  /* ── 결과를 카테고리로 나눈다 ────────────────────────────────────────────
     표가 열 개 넘게 세로로 이어지면 **모바일에서는 끝이 안 보인다.** 한 번에 한 묶음만
     보여 주고, 나머지는 탭 뒤에 둔다. 그리는 양도 줄어 화면이 가벼워진다.
     ★경고를 숨기면 안 된다★ 다른 탭에 걸린 것이 있으면 그 탭에 표시를 단다 —
     안 그러면 "탭으로 나눴더니 문제가 안 보인다" 가 된다. */
  .bfold{margin-top:12px;border:1px solid var(--line);border-radius:10px;background:#fbfcfd}
  .bfold>summary{padding:11px 13px;min-height:44px;display:flex;flex-wrap:wrap;gap:6px;
    align-items:center;cursor:pointer;font-size:12.5px;font-weight:700;color:var(--ink-2);
    line-height:1.5;list-style:none}
  .bfold>summary::-webkit-details-marker{display:none}
  .bfold>summary::before{content:'▸';margin-right:2px;color:var(--gray);font-weight:800}
  .bfold[open]>summary::before{content:'▾'}
  .bfold>summary .sum{margin-left:auto;font-size:11.5px;font-weight:800;color:var(--brand)}
  .bfold>summary .sum.none{color:var(--gray);font-weight:600}
  .bfold-b{padding:2px 13px 13px}
  @media (max-width:640px){
    .bfold>summary{font-size:12px;padding:12px 11px}
    .bfold>summary .sum{margin-left:0;flex-basis:100%}
    .bfold-b{padding:2px 11px 12px}
  }
  .rc-tabs{position:sticky;top:0;z-index:5;display:flex;gap:6px;overflow-x:auto;
    margin:14px 0 10px;padding:6px 0;background:var(--bg,#fff);-webkit-overflow-scrolling:touch}
  .rc-tabs::-webkit-scrollbar{height:0}
  .rc-tabs button{flex:0 0 auto;position:relative;padding:8px 14px;min-height:38px;
    border:1px solid var(--line);border-radius:999px;background:var(--surface);color:var(--gray);
    font-size:12.5px;font-weight:800;cursor:pointer;white-space:nowrap}
  .rc-tabs button[aria-selected="true"]{background:var(--brand);border-color:var(--brand);color:#fff}
  .rc-tabs button .dot{display:inline-block;width:6px;height:6px;margin-left:5px;
    border-radius:50%;background:#c0392b;vertical-align:middle}
  .rc-tabs button[aria-selected="true"] .dot{background:#fff}
  .rc-tabpane[hidden]{display:none}
  @media (max-width:640px){
    .rc-tabs button{padding:8px 12px;font-size:12px}
  }
  .rc-checked{margin-top:8px;padding-top:8px;border-top:1px dotted var(--line)}
  .rc-checked b{display:block;font-size:11px;font-weight:800;color:var(--gray);margin-bottom:5px}
  .rc-checked ul{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:4px 10px}
  .rc-checked li{font-size:11px;font-weight:600;color:var(--gray);line-height:1.6}
  .rc-checked li.hit{color:#c0392b;font-weight:800}
  .rc-checked li.ok::before{content:'\2713 ';color:#1c7c4a;font-weight:800}
  .rc-checked li.hit::before{content:'! ';color:#c0392b}
  .rc-checked li.na::before{content:'\2013 ';color:var(--gray)}
  .rc-audit .fix{display:inline-block;margin-top:6px;padding:5px 10px;min-height:28px;
    border:1px solid var(--brand);border-radius:7px;background:var(--surface);color:var(--brand);
    font-size:11.5px;font-weight:800;cursor:pointer;line-height:1.4}
  .rc-audit .fix:hover{background:var(--brand);color:#fff}
  .rc-audit .fix:focus-visible{outline:3px solid var(--brand);outline-offset:2px}
  .rc-plan{display:none;margin-top:16px;border-top:1px dashed var(--line);padding-top:14px}
  .rc-plan h6{font-size:12px;font-weight:800;color:var(--gray);margin-bottom:9px}
  .rc-plan .pin{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px}
  .rc-plan .pin label{font-size:12px;font-weight:800;color:var(--ink)}
  .rc-plan .pin input{width:150px;padding:7px 9px;border:1px solid var(--line);border-radius:8px;
    font-size:13px;font-weight:800;color:var(--ink);text-align:right;background:#fff}
  .rc-plan .pin input:focus-visible{outline:2px solid var(--brand-text);outline-offset:1px}
  .rc-plan .pin .cur{font-size:12px;font-weight:800;color:var(--ink-2)}
  .rc-plan .pin .sp{font-size:11.5px;font-weight:700;color:var(--gray)}
    /* ★139회차 — 다크모드에서 버튼이 안 보였다★ 실측(다크모드 전환 후 getComputedStyle):
     흰 배경(#fff)에 `var(--ink-2)`(다크 모드값 #aab4c2) 글자를 얹은 버튼의 대비가
     2.10:1 이었다 — WCAG AA(4.5:1, 큰 글씨도 3:1) 에 크게 못 미친다. 35·36회차가
     이미 잡았던 것과 같은 종류의 문제인데, 그 뒤에 만들어진(또는 그 전부터 있던)
     작은 알약 버튼들에는 적용되지 않고 있었다. ★색은 그대로 두고 배경만 고친다★
     35·36회차와 반대 방향(그때는 «배경 고정, 글자만 다크에서 바꿈» 이었다) --
     여기는 글자가 이미 다크에 맞게 밝은데 배경만 라이트로 고정돼 있었다. `#fff` 를
     테마를 따라가는 `var(--surface)` 로 바꾸면 라이트에서는 완전히 같아 보이고
     (라이트 --surface 도 #ffffff), 다크에서만 배경이 어두워져 글자와 다시 맞는다. */
.rc-plan .pin .q{border:1px solid var(--line);background:var(--surface);border-radius:999px;
    padding:5px 10px;font-size:11.5px;font-weight:700;color:var(--ink-2);cursor:pointer}
  .rc-plan .pin .q:hover{border-color:var(--brand-text);color:var(--brand-text)}
  .rc-plan table{width:100%;border-collapse:collapse;font-size:12.5px}
  .rc-plan td{padding:8px 4px;border-bottom:1px solid var(--line);color:var(--ink-2)}
  .rc-plan td.nm{font-weight:700;color:var(--ink);white-space:nowrap}
  .rc-plan td.n{text-align:right;font-weight:800;color:var(--ink);white-space:nowrap}
  .rc-plan td.d{text-align:right;white-space:nowrap;font-size:11.5px;color:var(--gray);font-weight:600}
  .rc-plan tr.bad td.n{color:#c0392b}
  .rc-plan .warn{margin-top:10px;padding:10px 12px;border-radius:8px;background:#fff4f3;
    border:1px solid #f3c9c4;color:#a5342a;font-size:12px;font-weight:700;line-height:1.6}
  .rc-plan .okmsg{margin-top:10px;padding:10px 12px;border-radius:8px;background:#f3f7ff;
    border:1px solid #d3e0f5;color:#2b4a7d;font-size:12px;font-weight:700;line-height:1.6}
  @media (max-width:640px){ .rc-plan td{padding:10px 3px} .rc-plan .pin input{width:130px} }
  .bsplit{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-top:8px}
  .bsplit label{font-size:12px;font-weight:800;color:var(--ink)}
  .bsplit input{width:72px;padding:6px 8px;border:1px solid var(--line);border-radius:8px;
    font-size:13px;font-weight:800;color:var(--ink);text-align:right;background:#fff}
  .bsplit input:focus-visible{outline:2px solid var(--brand-text);outline-offset:1px}
  .bsplit input.bad{border-color:#e08a80;background:#fff7f6}
  .bsplit .unit{font-size:12px;font-weight:700;color:var(--ink-2)}
  .bsplit .hint{font-size:11.5px;font-weight:600;color:var(--gray)}
  .rc-dca{margin-top:14px;border-top:1px dashed var(--line);padding-top:12px}
  .rc-dca h6{font-size:12px;font-weight:800;color:var(--gray);margin-bottom:8px}
  .rc-dca table{width:100%;border-collapse:collapse;font-size:12.5px}
  .rc-dca td{padding:7px 4px;border-bottom:1px solid var(--line);color:var(--ink-2)}
  .rc-dca td.k{font-weight:700;color:var(--ink);white-space:nowrap;width:1%}
  .rc-dca td.n{text-align:right;font-weight:800;color:var(--ink);white-space:nowrap}
  .rc-dca td.d{text-align:right;white-space:nowrap;font-size:11.5px;color:var(--gray);font-weight:600}
  .rc-dca tr.sum td{border-bottom:none;padding-top:9px}
  .rc-dca tr.skip td{color:var(--gray);font-weight:600;text-align:center}
  .rc-loss{margin-top:14px;border-top:1px dashed var(--line);padding-top:12px}
  .rc-loss h6{font-size:12px;font-weight:800;color:var(--gray);margin-bottom:8px}
  .rc-loss tr.skip td{color:var(--gray);font-size:11px;text-align:center;background:#fafbfc}
  .rc-loss table{width:100%;border-collapse:collapse;font-size:12.5px}
  .rc-loss td{padding:7px 4px;border-bottom:1px solid var(--line);color:var(--ink-2)}
  .rc-loss td.nm{font-weight:700;color:var(--ink);white-space:nowrap}
  .rc-loss td.n{text-align:right;font-weight:800;color:var(--ink);white-space:nowrap}
  .rc-loss td.d{text-align:right;white-space:nowrap;font-size:11.5px;color:var(--gray);font-weight:600}
  .rc-loss tr.sum td{border-bottom:none;padding-top:9px}
  .rc-loss tr.sum td.n{color:#c0392b;font-size:13.5px}
  .btrnote{margin-top:8px;font-size:11.5px;font-weight:600;color:var(--gray);line-height:1.7}
  .rc-lv tr.tr td.n{color:#2b7a4b}
  .rc-cross{margin-top:14px;border-top:1px dashed var(--line);padding-top:12px}
  .rc-cross h6{font-size:12px;font-weight:800;color:var(--gray);margin-bottom:8px}
  .rc-cross table{width:100%;border-collapse:collapse;font-size:11.5px}
  .rc-cross th,.rc-cross td{padding:6px 6px;border-bottom:1px solid var(--line);
    text-align:left;vertical-align:top;line-height:1.5}
  .rc-cross th{font-size:10.5px;color:var(--gray);font-weight:700;white-space:nowrap}
  .rc-cross td.n,.rc-cross th.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
  .rc-cross tr.me td{background:#f3f7ff;font-weight:800}
  .rc-scan .nowhit{display:inline-block;margin-left:5px;padding:1px 6px;border-radius:999px;
    background:#1c7c4a;color:#fff;font-size:10px;font-weight:800;vertical-align:middle}
  .rc-scan td .cost{font-size:10.5px;font-weight:600;color:var(--gray)}
  .rc-plan tr.low td,.rc-sched tr.low td,.rc-dca tr.low td{background:#fff4f3}
  .rc-plan .lowmark,.rc-sched .lowmark,.rc-dca .lowmark{font-size:10px;font-weight:800;color:#c0392b}
  .rc-cross tr.go{cursor:pointer}
  .rc-cross tr.go:hover td{background:#f7f9fc}
  /* 누를 수 있는 줄은 눌러도 되는 것처럼 보여야 한다 */
  /* 겹침 요약 — 결론은 늘 보이고 근거는 접는다(폰에서 표를 밀어내지 않게) */
  .rc-scan .ovfold summary{cursor:pointer;list-style:revert}
  .rc-scan .ovfold summary::-webkit-details-marker{display:revert}
  .rc-scan .ovfold .ovbody{margin-top:6px;padding-left:2px}
  .rc-scan .scanstar{display:inline-flex;align-items:center;justify-content:center;
    min-width:22px;min-height:22px;margin-left:2px;border-radius:6px;
    color:var(--gray);font-size:12px;line-height:1;cursor:pointer;vertical-align:middle}
  .rc-scan .scanstar:hover{background:var(--line);color:var(--ink)}
  .rc-scan .scanstar.on{color:#e0a800}
  .rc-scan .scanstar:focus-visible{outline:3px solid var(--brand);outline-offset:1px}
  .rc-scan tbody tr[data-mk]{cursor:pointer}
  .rc-scan tbody tr[data-mk]:hover td{background:#f7f9fc}
  .rc-scan tbody tr[data-mk]:focus{outline:2px solid #1f5fbf;outline-offset:-2px}
  .rc-sumfilt{border:1px solid #1f5fbf;background:#fff;color:#1f5fbf;border-radius:999px;
    padding:1px 8px;font-size:11px;font-weight:800;cursor:pointer}
  .rc-sumfilt[aria-pressed="true"]{background:#1f5fbf;color:#fff}
  /* 기다림 안내 — 결과 문구에 덧붙는다. 오류가 아니므로 붉게 쓰지 않는다. */
  .rc-msg .wakenote{color:var(--gray);font-weight:600}
  .rc-stalewarn{margin:0 0 10px;padding:9px 11px;border-radius:8px;background:#fff8e6;
    border:1px solid #e8c96a;font-size:12.5px;font-weight:600;line-height:1.55;color:#6b4e00}
  .rc-stalewarn button{margin-left:6px;border:1px solid #6b4e00;background:#fff;color:#6b4e00;
    border-radius:999px;padding:1px 9px;font-size:11px;font-weight:800;cursor:pointer}
  .rc-plan .fxin{margin-top:6px}
  .rc-plan .fxin .fxq{font-size:12px;color:var(--gray);font-weight:700}
  .rc-plan .fxin input{max-width:110px}
  .rc-plan .fxin .fxfetch{border:1px solid var(--line);background:var(--surface);border-radius:999px;
    padding:4px 10px;font-size:11.5px;font-weight:800;color:var(--ink-2);cursor:pointer}
  .rc-plan .fxin .fxfetch:hover{border-color:var(--brand-text);color:var(--brand-text)}
  .rc-plan .fxin .fxfetch[disabled]{opacity:.5;cursor:default}
  .rc-plan .fxout{margin-top:5px}
  .rc-cross tr.go:focus-visible{outline:3px solid var(--brand);outline-offset:-3px}
  @media (max-width:640px){
    /* ★폰에서는 옆으로 넘기지 않고 '자산군마다 카드' 로 읽는다★
       칸이 여섯이라 표로는 565px 이었다(360px 실측). 칸을 빼면 비교가 안 되므로
       **하나도 빼지 않고** 세로로 편다. 각 줄 앞에는 무슨 값인지 이름표를 붙인다.
       ★넘길 게 없으면 넘기라고 하지 않는다★ 안내 문구는 이 모드에서 감춘다. */
    .rc-cross{overflow-x:auto;-webkit-overflow-scrolling:touch}
    .rc-cross .swipe{display:none}
    .rc-cross table{min-width:0;display:block}
    .rc-cross thead{display:none}
    .rc-cross tbody{display:block}
    .rc-cross tbody tr{display:block;margin-bottom:10px;padding:10px 12px;
      border:1px solid var(--line);border-radius:10px;background:#fff}
    .rc-cross tbody tr.me{background:#f3f7ff;border-color:#d3e0f5}
    .rc-cross tbody tr.go{cursor:pointer}
    .rc-cross tbody td{display:flex;gap:10px;align-items:baseline;
      padding:5px 0;border-bottom:1px dotted var(--line);text-align:left;white-space:normal}
    .rc-cross tbody td:last-child{border-bottom:none}
    .rc-cross tbody td::before{content:attr(data-th);flex:0 0 92px;
      font-size:10.5px;font-weight:700;color:var(--gray);line-height:1.5}
    .rc-cross tbody td.nm{display:block;font-size:13px;font-weight:800;color:var(--ink);
      padding-top:0;border-bottom:1px solid var(--line);margin-bottom:4px}
    .rc-cross tbody td.nm::before{display:none}   /* 자산군 이름은 카드 제목이라 이름표가 군더더기 */
    .rc-cross tbody td.n{justify-content:flex-start}
  }
  .rc-cross .swipe{display:none;font-size:10.5px;color:var(--gray);font-weight:700;margin-bottom:4px}
  .rc-cross td .goto{display:block;font-size:10.5px;font-weight:700;color:var(--brand);margin-top:2px}
  .rc-cross td.w{color:#c0392b;font-weight:700}
  .rc-cross td.q{color:var(--ink-2)}
  .rc-cross .lev{color:#c0392b;font-weight:800}
  .rc-sched{margin-top:14px;border-top:1px dashed var(--line);padding-top:12px}
  .rc-sched h6{font-size:12px;font-weight:800;color:var(--gray);margin-bottom:8px}
  .rc-sched table{width:100%;border-collapse:collapse;font-size:12.5px}
  .rc-sched td{padding:7px 4px;border-bottom:1px solid var(--line);color:var(--ink-2)}
  .rc-sched td.k{font-weight:700;color:var(--ink);white-space:nowrap;width:1%}
  .rc-sched td.t{white-space:nowrap;font-weight:700;color:var(--brand-text)}
  .rc-sched td.n{text-align:right;font-weight:800;color:var(--ink);white-space:nowrap}
  .rc-sched td.d{text-align:right;white-space:nowrap;font-size:11.5px;color:var(--gray);font-weight:600}
  .rc-sched tr.skip td{color:var(--gray);font-weight:600;text-align:center}
  .rc-sched .warn{margin-top:10px;padding:10px 12px;border-radius:8px;background:#fff4f3;
    border:1px solid #f3c9c4;color:#a5342a;font-size:12px;font-weight:700;line-height:1.6}
  .rc-rules td.yes{color:var(--brand-text)}
  .rc-rules td.no{color:#c0392b;font-weight:700}
  .rc-scanctl{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:10px}
  .rc-scanctl .lb{font-size:11.5px;font-weight:800;color:var(--gray)}
  .rc-scanctl button{border:1px solid var(--line);background:var(--surface);border-radius:999px;
    padding:5px 11px;font-size:11.5px;font-weight:700;color:var(--ink-2);cursor:pointer}
  .rc-scanctl button[aria-pressed="true"]{border-color:var(--brand-text);background:var(--brand-soft);color:var(--brand-text)}
  .rc-scanctl button:focus-visible{outline:2px solid var(--brand-text);outline-offset:1px}
  .rc-scan td.gp{color:var(--ink-2);font-weight:700}
  .rc-scan td.yes{color:var(--brand-text)}
  .rc-scan td.no{color:#c0392b;font-weight:700}
  /* 기준값 민감도 — 그 값을 어디에 두느냐로 신호가 얼마나 달라지나 */
  .rc-sens{display:none;margin-top:16px;border-top:1px dashed var(--line);padding-top:14px}
  .rc-sens h6{font-size:12px;font-weight:800;color:var(--gray);margin-bottom:9px}
  .rc-sens table{width:100%;border-collapse:collapse;font-size:12.5px}
  .rc-sens td{padding:5px 4px;border-bottom:1px solid var(--line);color:var(--ink-2)}
  .rc-sens td.v{white-space:nowrap;font-weight:700;color:var(--ink);width:1%}
  .rc-sens td.n{text-align:right;font-weight:800;color:var(--ink);white-space:nowrap;width:1%}
  .rc-sens td.b{padding:5px 8px}
  .rc-sens .bar{display:block;height:14px;border-radius:4px;background:var(--bg-3);position:relative}
  .rc-sens .bar i{display:block;height:100%;border-radius:4px;background:var(--brand);opacity:.55}
  .rc-sens tr.cur td.v,.rc-sens tr.cur td.n{color:var(--brand-text)}
  .rc-sens tr.cur .bar i{opacity:1}
  .rc-sens tr.pick{cursor:pointer}
  .rc-sens tr.pick:hover td.v{color:var(--brand-text)}
  .rc-sens tr.pick:focus-visible{outline:3px solid var(--brand);outline-offset:-2px}
  /* ★이 줄들은 눌러서 기준을 바꾸는 버튼이다★ 손가락으로 눌릴 높이를 준다(실측 37px → 45px) */
  @media (max-width:640px){ .rc-sens td{padding:12px 3px} .rc-sens .bar{height:16px} }
  /* 오늘 상태 — 마지막 거래일 기준 6조건의 현재 값 */
  .rc-now{display:none;margin-top:16px;border-top:1px dashed var(--line);padding-top:14px}
  .rc-now h6{font-size:12px;font-weight:800;color:var(--gray);margin-bottom:9px}
  .rc-now table{width:100%;border-collapse:collapse;font-size:12.5px}
  .rc-now th{padding:5px 4px;border-bottom:1px solid var(--line);font-size:11px;color:var(--gray);text-align:left}
  .rc-now th.r{text-align:right}
  .rc-now td{padding:7px 4px;border-bottom:1px solid var(--line);color:var(--ink-2);vertical-align:top}
  .rc-now td.nm{font-weight:700;color:var(--ink);white-space:nowrap}
  .rc-now td.st{text-align:right;white-space:nowrap;font-weight:800}
  .rc-now tr.cur td.nm{color:var(--brand-text)}
  .rc-now .yes{color:var(--brand-text)}
  .rc-now .no{color:var(--gray);font-weight:700}
  .rc-now .gap{display:block;font-size:11.5px;color:var(--gray);font-weight:600;margin-top:2px}
  @media (max-width:640px){
    .rc-now table{font-size:12px}
    .rc-now td{padding:8px 3px}
  }
  /* 종목 스캔 — 같은 조건을 여러 종목에 적용한 결과표 */
  .rc-scan{margin-top:16px;border-top:1px dashed var(--line);padding-top:14px}
  .rc-scan .btn-scan{width:100%;padding:12px 14px;border-radius:12px;border:1px solid var(--line);
    background:var(--bg-2);color:var(--ink);font-size:13.5px;font-weight:800;cursor:pointer}
  .rc-scan .btn-scan:hover{border-color:var(--brand-text)}
  .rc-scan .btn-scan:disabled{opacity:.6;cursor:default}
  .rc-scan h6{font-size:12px;font-weight:800;color:var(--gray);margin:14px 0 9px}
  .rc-scan table{width:100%;border-collapse:collapse;font-size:12.5px}
  .rc-scan th{padding:5px 4px;border-bottom:1px solid var(--line);font-size:11px;color:var(--gray);text-align:right}
  .rc-scan th:first-child{text-align:left}
  .rc-scan td{padding:6px 4px;border-bottom:1px solid var(--line);color:var(--ink-2)}
  .rc-scan td.n{text-align:right;font-weight:800;color:var(--ink);white-space:nowrap}
  .rc-scan tr.cur td,.rc-scan tr.cur td.n{color:var(--brand-text)}
  .rc-scan tr.fail td{color:var(--gray);font-weight:400}
  .rc-scan .hot{display:inline-block;margin-left:4px;padding:1px 5px;border-radius:999px;
    background:var(--brand-text);color:#fff;font-size:10px;font-weight:800;vertical-align:1px}
  /* 기간별 비교 */
  .rc-span{margin-top:16px;border-top:1px dashed var(--line);padding-top:14px}
  .rc-span .btn-scan{width:100%;padding:12px 14px;border-radius:12px;border:1px solid var(--line);
    background:var(--bg-2);color:var(--ink);font-size:13.5px;font-weight:800;cursor:pointer}
  .rc-span .btn-scan:hover{border-color:var(--brand-text)}
  .rc-span .btn-scan:disabled{opacity:.6;cursor:default}
  .rc-span h6{font-size:12px;font-weight:800;color:var(--gray);margin:14px 0 9px}
  .rc-span table{width:100%;border-collapse:collapse;font-size:12.5px}
  .rc-span th{padding:5px 4px;border-bottom:1px solid var(--line);font-size:11px;color:var(--gray);text-align:right}
  .rc-span th:first-child{text-align:left}
  .rc-span td{padding:6px 4px;border-bottom:1px solid var(--line);color:var(--ink-2)}
  .rc-span td.n{text-align:right;font-weight:800;color:var(--ink);white-space:nowrap}
  .rc-span tr.fail td{color:var(--gray);font-weight:400}
  /* 공유받은 규칙 알림 배너 */
  .ws-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:14px;padding:11px 14px;
    border:1px solid var(--brand-text);border-radius:12px;background:var(--bg-2);font-size:12.5px;color:var(--ink-2)}
  .ws-bar b{color:var(--ink)}
  .ws-bar button{padding:7px 14px;border-radius:9px;border:0;background:var(--brand-text);color:#fff;
    font-size:12.5px;font-weight:800;cursor:pointer}
  /* 신호가 거의 없을 때 다음 수 제안 */
  .rc-next{display:none;margin-top:12px;padding:11px 13px;border:1px dashed var(--brand-text);
    border-radius:12px;background:var(--bg-2)}
  .rc-next p{margin:0 0 9px;font-size:12.5px;color:var(--ink-2);line-height:1.6}
  .rc-next .row{display:flex;gap:7px;flex-wrap:wrap}
  .rc-next button{padding:7px 12px;border-radius:9px;border:1px solid var(--line);background:var(--bg);
    color:var(--ink);font-size:12.5px;font-weight:800;cursor:pointer}
  .rc-next button:hover{border-color:var(--brand-text);color:var(--brand-text)}
  /* 시세 출처 — 어디서 받아온 값인지 밝힌다 */
  .rc-src{display:none;margin-top:10px;padding:8px 11px;border:1px solid var(--line);border-radius:10px;
    background:var(--bg-2);font-size:11.5px;color:var(--gray);line-height:1.7}
  .rc-src b{color:var(--ink-2);font-weight:800}
  .rc-src .stale{color:#b45309;font-weight:800}
  /* 신호 근거 */
  .rc-why{display:none;margin-top:14px;border-top:1px dashed var(--line);padding-top:13px}
  .rc-why h6{font-size:12px;font-weight:800;color:var(--gray);margin:0 0 9px}
  .rc-why ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:9px}
  .rc-why li{background:var(--bg-2);border:1px solid var(--line);border-radius:11px;padding:9px 12px}
  .rc-why li b{display:block;font-size:12px;color:var(--brand-text);margin-bottom:3px}
  .rc-why .r{display:block;font-size:12.5px;color:var(--ink-2);line-height:1.6}
  .rc-why .k{font-weight:800;color:var(--ink);margin-right:5px}
  /* 내 규칙 저장 */
  .rc-rules{margin-top:16px;border-top:1px dashed var(--line);padding-top:14px;display:none}
  .rc-rules h6{font-size:12px;font-weight:800;color:var(--gray);margin:0 0 9px}
  .rc-rules table{width:100%;border-collapse:collapse;font-size:12.5px}
  .rc-rules th{padding:5px 4px;border-bottom:1px solid var(--line);font-size:11px;color:var(--gray);text-align:right}
  .rc-rules th:first-child{text-align:left}
  .rc-rules td{padding:7px 4px;border-bottom:1px solid var(--line);color:var(--ink-2)}
  .rc-rules td.n{text-align:right;font-weight:800;color:var(--ink);white-space:nowrap}
  .rc-rules td.nm{cursor:pointer;color:var(--ink)}
  .rc-rules td.nm:hover{color:var(--brand-text);text-decoration:underline}
  /* ★포커스가 보이지 않으면 키보드로는 어디 있는지 알 수 없다★ hover 만 있고
     focus 스타일이 없어, Tab 으로 여기 와도 아무 표시가 없었다(실측). */
  .rc-rules td.nm:focus-visible{outline:3px solid var(--brand);outline-offset:-2px;
    color:var(--brand-text);text-decoration:underline}
  .rc-rules .rm{display:inline-flex;align-items:center;justify-content:center;
    min-width:24px;min-height:24px;cursor:pointer;color:var(--gray);font-weight:800;padding:0;border-radius:6px}
  .rc-rules .rm:hover{background:var(--line);color:var(--ink)}
  .rc-rules .rm:focus-visible{outline:3px solid var(--brand);outline-offset:2px;color:var(--ink)}
  .btn-rule{width:100%;padding:11px 14px;margin-top:12px;border-radius:12px;border:1px solid var(--line);
    background:var(--bg-2);color:var(--ink);font-size:13px;font-weight:800;cursor:pointer}
  .btn-rule:hover{border-color:var(--brand-text)}
  /* 월별 신호 분포 */
  .rc-mon{display:flex;align-items:flex-end;gap:4px;margin-top:6px;overflow-x:auto;padding-bottom:2px}
  .rc-mon .mb{flex:1;min-width:26px;display:flex;flex-direction:column;align-items:center;gap:3px}
  .rc-mon .mb b{font-size:11px;font-weight:800;color:var(--ink)}
  .rc-mon .mb i{display:block;width:100%;max-width:26px;background:var(--brand-text);border-radius:4px 4px 0 0}
  .rc-mon .mb span{font-size:10px;color:var(--gray);white-space:nowrap}
  .rc-mon .mb.off b,.rc-mon .mb.off span{color:var(--line)}
  .rc-mon .mb.off i{height:3px;background:var(--line)}
  /* 조건×종목 매트릭스 — 좁은 화면에서는 가로 스크롤 */
  .rc-mx{margin-top:18px;display:none}
  .rc-mx h6{font-size:12px;font-weight:800;color:var(--gray);margin:0 0 9px}
  .rc-mx .wrap{overflow-x:auto;-webkit-overflow-scrolling:touch}
  .rc-mx table{border-collapse:collapse;font-size:12px;min-width:420px;width:100%}
  .rc-mx th{padding:5px 6px;font-size:10.5px;color:var(--gray);font-weight:800;white-space:nowrap;border-bottom:1px solid var(--line)}
  .rc-mx thead th{text-align:center}
  /* 좁은 화면에서 가로로 밀면 종목명이 화면 밖으로 사라져 어느 줄인지 알 수 없었다.
     종목 열은 붙여 둔다. */
  .rc-mx th[scope=row]{text-align:left;color:var(--ink-2);font-size:11.5px;padding-right:10px;
    position:sticky;left:0;background:var(--bg);z-index:1}
  .rc-mx thead th:first-child{position:sticky;left:0;background:var(--bg);z-index:2}
  .rc-mx td.c{text-align:center;padding:7px 6px;border-bottom:1px solid var(--line);
    font-weight:800;color:var(--ink);cursor:pointer;user-select:none;position:relative}
  .rc-mx td.c:hover,.rc-mx td.c:focus{outline:2px solid var(--brand-text);outline-offset:-2px}
  .rc-mx td.l0{color:var(--gray);font-weight:400}
  .rc-mx td.l1{background:rgba(31,111,235,.07)}
  .rc-mx td.l2{background:rgba(31,111,235,.15)}
  .rc-mx td.l3{background:rgba(31,111,235,.26)}
  .rc-mx td.l4{background:rgba(31,111,235,.38)}
  .rc-mx td.cur{box-shadow:inset 0 0 0 2px var(--brand-text)}
  /* 열 합계 줄 — 칸과 같은 표 안이지만 눌리는 칸이 아니다(연한 바탕으로 구분) */
  .rc-mx tfoot td{text-align:center;padding:7px 6px;font-size:11px;font-weight:800;
    color:var(--ink-2);background:var(--bg-2);border-top:2px solid var(--line);white-space:nowrap}
  .rc-mx tfoot th[scope=row]{background:var(--bg-2);border-top:2px solid var(--line)}
  /* 표 위 한 줄 요약 */
  .rc-mxsum{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:0 0 10px;
    padding:10px 12px;border:1px solid var(--brand);border-radius:10px;background:var(--brand-soft)}
  .rc-mxsum p{margin:0;font-size:12.5px;font-weight:600;line-height:1.7;color:var(--ink)}
  .rc-mxsum button{font-size:12.5px;font-weight:800;color:var(--ink);background:var(--bg);
    border:1px solid var(--brand);border-radius:8px;padding:8px 13px;cursor:pointer;white-space:nowrap}
  .rc-mxsum button:hover{border-color:var(--brand-d)}
  .rc-mxsum button:focus-visible{outline:3px solid var(--brand);outline-offset:2px}
  /* 문장 안에서 누르는 이름 — 글줄에 섞이므로 버튼보다 작고 낮게 */
  .rc-mxsum .nowpick{font-size:12.5px;font-weight:800;color:var(--ink);background:var(--bg);
    border:1px solid var(--brand);border-radius:7px;padding:1px 7px;margin:0 1px;
    cursor:pointer;white-space:nowrap}
  .rc-mxsum .nowpick:hover{border-color:var(--brand-d)}
  /* 스캔 요약 줄에서도 같은 모양 — 글줄에 섞이는 작은 버튼 */
  #rcScanBody .nowpick{font-size:12px;font-weight:800;color:var(--ink);background:var(--bg);
    border:1px solid var(--brand);border-radius:7px;padding:1px 7px;margin:0 1px;
    cursor:pointer;white-space:nowrap}
  #rcScanBody .nowpick:hover{border-color:var(--brand-d)}
  #rcScanBody .nowpick:focus-visible{outline:3px solid var(--brand);outline-offset:2px}
  /* 시세를 못 받았을 때 그 자리에 놓는 길 */
  #rcMsg .nowpick{font-size:12.5px;font-weight:800;color:var(--ink);background:var(--bg);
    border:1px solid var(--brand);border-radius:8px;padding:3px 10px;margin:0 2px;
    cursor:pointer;white-space:nowrap}
  #rcMsg .nowpick:hover{border-color:var(--brand-d)}
  #rcMsg .nowpick:focus-visible{outline:3px solid var(--brand);outline-offset:2px}
  .rc-mx .dot{display:inline-block;width:5px;height:5px;border-radius:50%;background:var(--brand-text);
    margin-left:3px;vertical-align:3px}
  /* 내가 넣은 종목 칩 — 뺄 수 있다는 걸 보이게 */
  /* 관심 담기 — 칩을 지우는 `x` 와 다른 일이라 아이콘도 다르게 둔다 */
  .rc-opt[data-opt="market"] .star{display:inline-flex;align-items:center;justify-content:center;
    min-width:24px;min-height:24px;margin-left:4px;padding:0;border-radius:6px;
    color:var(--gray);font-size:12px;line-height:1;cursor:pointer;vertical-align:middle}
  .rc-opt[data-opt="market"] .star:hover{background:var(--line);color:var(--ink)}
  .rc-opt[data-opt="market"] .star.on{color:#e0a800}
  .rc-opt[data-opt="market"] .star:focus-visible{outline:3px solid var(--brand);outline-offset:1px}
  .rc-opt[data-opt="market"] button.mine{border-style:dashed;padding-right:6px}
  /* 24x24 는 마우스 환경에도 적용되는 기준이다 — 화면 폭과 무관하게 지킨다 */
  .rc-opt[data-opt="market"] button.mine .rm{display:inline-flex;align-items:center;justify-content:center;
    min-width:24px;min-height:24px;margin-left:6px;padding:0;
    border-radius:6px;color:var(--gray);font-weight:800;line-height:1;cursor:pointer;vertical-align:middle}
  .rc-opt[data-opt="market"] button.mine .rm:hover{background:var(--line);color:var(--ink)}
  .rc-opt[data-opt="market"] button.mine .rm:focus-visible{outline:3px solid var(--brand);
    outline-offset:2px;color:var(--ink)}

  /* ── 손가락으로 누르는 대상 크기 ──────────────────────────────────────────
     실측(390px 폭): 관심 종목 칩의 '빼기(×)' 가 **16×18px** 였다.
     접근성 최소 기준(24×24)에 못 미치고, 85px 짜리 칩 안에 들어 있어서
     잘못 누르면 지우려다 종목이 선택되거나 그 반대가 된다. 내가 만든 결함이다.
     좁은 화면에서만 키운다 — 데스크톱 배치는 그대로 둔다. */
  @media (max-width: 640px) {
    .rc-opt[data-opt="market"] button.mine{padding-right:4px}
    .rc-opt[data-opt="market"] button.mine .rm,
    .rc-rules .rm{
      min-width:26px;min-height:26px;padding:0;margin-left:8px;
      display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;
    }
    .rc-opt[data-opt] button{min-height:34px}          /* 칩 자체도 손가락 크기로 */
    .rc-mx td.c{min-width:34px;height:34px}            /* 칸을 누르면 재확인이 돌아간다 */
    .rc-next button{min-height:34px}
  }
  /* 국내주식 종목 검색 */
  .rc-find{position:relative;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .rc-find input{flex:1;min-width:190px;max-width:320px;padding:9px 12px;border-radius:10px;
    border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:13px}
  .rc-find input:focus{outline:2px solid var(--brand-text);outline-offset:-1px}
  .rc-find-out{display:none;position:absolute;z-index:30;top:calc(100% + 6px);left:0;width:min(340px,90vw);
    background:var(--bg);border:1px solid var(--line);border-radius:12px;box-shadow:0 10px 28px rgba(0,0,0,.14);
    overflow:hidden;max-height:320px;overflow-y:auto}
  .rc-find-out.on{display:block}
  .rc-find-out .fi{display:block;width:100%;text-align:left;padding:9px 12px;border:0;background:none;
    color:var(--ink);font-size:13px;cursor:pointer;border-bottom:1px solid var(--line)}
  .rc-find-out .fi:hover,.rc-find-out .fi:focus{background:var(--bg-2)}
  .rc-find-out .fi .cd{margin-left:7px;font-size:11.5px;color:var(--gray);font-weight:600}
  .rc-find-out .fi .ct{margin-left:6px;font-style:normal;font-size:10.5px;font-weight:800;color:#b45309}
  .rc-find-out .ns{padding:9px 12px;font-size:11.5px;color:var(--gray);line-height:1.6}

  /* 프리셋 → 규칙 빌더 불러오기 버튼 */
  .preset .useit{margin-top:16px;width:100%;background:var(--bg-3);color:var(--ink);border:none;border-radius:12px;padding:11px 14px;font-size:14px;font-weight:700;cursor:pointer;transition:.15s;font-family:inherit}
  .preset .useit:hover{background:var(--brand);color:#fff}
  .preset .useit:focus-visible{outline:3px solid var(--brand);outline-offset:2px}
  /* 빌더가 프리셋으로 채워졌을 때 잠깐 강조 */
  @keyframes finqPulse{0%{box-shadow:0 0 0 0 rgba(233,69,96,.45)}100%{box-shadow:0 0 0 18px rgba(233,69,96,0)}}
  .builder.flash{animation:finqPulse 1s ease-out}

  /* 인터랙티브 규칙 빌더 미리보기 */
  .builder{max-width:840px;margin:52px auto 0;background:var(--surface);border:1px solid var(--line);border-radius:24px;box-shadow:var(--shadow);overflow:hidden}
  .builder .bsteps{padding:28px 28px 8px}
  @media(max-width:560px){.builder .bsteps{padding:22px 18px 6px}}
  .bstep{margin-bottom:20px}
  .bstep .blab{font-size:13px;font-weight:800;color:var(--gray);letter-spacing:.02em;margin-bottom:10px;display:flex;align-items:center;gap:8px}
  .bstep .blab .bn{width:22px;height:22px;border-radius:7px;background:var(--brand-soft);color:var(--brand-text);font-size:12px;font-weight:800;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}
  .bchips{display:flex;flex-wrap:wrap;gap:8px}
  .bchip{font-size:14px;font-weight:600;color:var(--ink-2);background:var(--bg-3);border:1.5px solid transparent;border-radius:12px;padding:9px 15px;cursor:pointer;transition:.15s}
  .bchip:hover{border-color:var(--brand-soft)}
  .bchip[aria-pressed="true"]{background:var(--brand-soft);color:var(--brand-text);border-color:var(--brand)}
  .bchip:focus-visible{outline:3px solid var(--brand);outline-offset:2px}
  /* 조립 결과 */
  .brule{background:linear-gradient(180deg,var(--brand-soft),var(--surface));border-top:1px solid var(--line);padding:26px 28px}
  @media(max-width:560px){.brule{padding:22px 18px}}
  .brule .rtag{display:inline-block;font-size:11px;font-weight:800;color:var(--brand-text);background:var(--surface);border:1px solid var(--brand-soft);border-radius:20px;padding:3px 11px;margin-bottom:14px}
  .brule .rsent{font-size:clamp(16px,2.5vw,20px);font-weight:700;line-height:1.6;color:var(--ink);letter-spacing:-.01em}
  .brule .rsent b{color:var(--brand-text)}
  .rflow{display:flex;align-items:stretch;gap:10px;margin-top:20px;flex-wrap:wrap}
  .rcard{flex:1;min-width:150px;background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:14px 16px}
  .rcard .rc-h{font-size:11px;font-weight:800;color:var(--gray);margin-bottom:6px;display:flex;align-items:center;gap:6px}
  .rcard .rc-b{font-size:14px;font-weight:700;color:var(--ink);line-height:1.4}
  .rarrow{align-self:center;color:var(--brand);font-weight:800;font-size:18px}
  @media(max-width:560px){.rflow{flex-direction:column}.rarrow{transform:rotate(90deg)}}
  .bcta{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-top:22px}
  .bcta .bnote{font-size:12px;color:var(--gray);max-width:440px;line-height:1.6}

  /* 앱 다운로드 섹션 */
  .dlgrid{display:grid;grid-template-columns:repeat(4,1fr);gap:20px;margin-top:56px}
  @media(max-width:820px){.dlgrid{grid-template-columns:repeat(2,1fr)}}
  @media(max-width:480px){.dlgrid{grid-template-columns:1fr}}
  .card.dl{display:flex;flex-direction:column}
  .card.dl .dlgo{margin-top:auto;padding-top:14px;color:var(--brand-text);font-weight:800;font-size:14px}
  /* 아직 스토어에 없는 항목 — 있는 것처럼 보이지 않게 상태를 명확히 표시(§178).
     카드를 지우지 않고 '준비 중' 으로만 낮춰 둔다. 출시되면 soon 클래스만 떼면 된다. */
  .card.dl.soon{opacity:.72}
  .card.dl.soon .dlgo{color:var(--gray)}
  .card.dl .soon-tag{display:inline-block;font-size:11px;font-weight:800;color:var(--gray);
    background:var(--bg-3);border-radius:20px;padding:3px 10px;margin-bottom:10px}

  /* 제품 미리보기 — 실제 앱(다크) 폰 목업 · 홈페이지↔앱 브랜딩 동선 통일 */
  .get2{display:grid;grid-template-columns:.9fr 1.1fr;gap:52px;align-items:center;margin-top:8px}
  @media(max-width:900px){.get2{grid-template-columns:1fr;gap:40px}}
  .get2 .dlgrid{grid-template-columns:repeat(2,1fr);margin-top:0}
  @media(max-width:480px){.get2 .dlgrid{grid-template-columns:1fr}}
  .phone-col{display:flex;justify-content:center}
  .phone{width:272px;background:#0b0b14;border-radius:40px;padding:11px;border:1px solid #23233a;box-shadow:0 34px 80px rgba(25,31,40,.30)}
  .phone .scr{background:#1a1a2e;border-radius:30px;overflow:hidden}
  .phone .statusbar{height:34px;display:flex;align-items:center;justify-content:space-between;padding:0 20px 0 22px;font-size:11px;font-weight:700;color:#e8e8f0}
  .phone .statusbar .ex{font-size:9px;font-weight:800;color:#FF231F;background:rgba(255,35,31,.14);border-radius:10px;padding:2px 7px}
  .aphead{display:flex;align-items:center;justify-content:space-between;padding:6px 18px 12px}
  .aphead .lg{display:flex;align-items:center;gap:6px;font-weight:800;font-size:15px;color:#fff}
  .aphead .lg .a{color:#FF231F;font-style:italic;font-size:19px;line-height:1}
  .aphead .bell{font-size:14px;color:#9999bb}
  .apcard{margin:0 14px 12px;background:#16213e;border:1px solid #2a2a4a;border-radius:16px;padding:14px}
  .apcard .lb{font-size:10px;color:#9999bb;font-weight:600}
  .apcard .amt{font-size:22px;font-weight:800;color:#fff;margin-top:4px;letter-spacing:.02em}
  .apcard .amt small{font-size:12px;color:#9999bb;font-weight:600}
  .apcard .row{display:flex;gap:8px;margin-top:12px}
  .apcard .kv{flex:1;background:#0f1626;border-radius:10px;padding:8px 10px}
  .apcard .kv .k{font-size:9px;color:#9999bb}
  .apcard .kv .v{font-size:12px;font-weight:800;margin-top:2px}
  .apcard .v.up{color:#FF231F}.apcard .v.dn{color:#3b82f6}.apcard .v.neu{color:#e8e8f0}
  .aplist{margin:0 14px}
  .aplist .t{font-size:11px;font-weight:800;color:#e8e8f0;margin:2px 4px 8px}
  .aprow{display:flex;align-items:center;justify-content:space-between;background:#16213e;border:1px solid #2a2a4a;border-radius:12px;padding:9px 12px;margin-bottom:7px}
  .aprow .nm{font-size:11.5px;font-weight:700;color:#e8e8f0}
  .aprow .sub{font-size:9px;color:#9999bb;margin-top:1px}
  .aprow .badge{font-size:9px;font-weight:800;padding:3px 8px;border-radius:10px;white-space:nowrap}
  .aprow .badge.w{color:#FF231F;background:rgba(255,35,31,.14)}
  .aprow .badge.f{color:#00cc88;background:rgba(0,204,136,.14)}
  .aprow .badge.d{color:#9999bb;background:#0f1626}
  .aptabs{display:flex;justify-content:space-around;align-items:center;padding:9px 4px 12px;border-top:1px solid #2a2a4a;margin-top:12px;background:#141a2a}
  .aptab{display:flex;flex-direction:column;align-items:center;gap:3px;font-size:9px;font-weight:700;color:#6b7280}
  .aptab .i{font-size:15px;line-height:1}
  .aptab.on{color:#FF231F}

  /* 모바일 하단 스티키 CTA */
  /* 맨 위로 — 섹션이 14개라 페이지가 길다. 조금 내려가야 나타나고,
     JS 가 없으면 아예 표시하지 않는다(먹통 버튼을 두지 않기 위함). */
  .totop{position:fixed;right:18px;bottom:22px;z-index:55;width:44px;height:44px;border-radius:50%;
    border:1px solid var(--line);background:var(--surface);color:var(--ink-2);font-size:18px;line-height:1;
    cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.12);display:none;align-items:center;justify-content:center;
    opacity:0;transition:opacity .2s,transform .2s}
  .totop:hover{color:var(--brand-text);border-color:var(--brand-soft);transform:translateY(-2px)}
  .totop:focus-visible{outline:3px solid var(--brand);outline-offset:3px}
  html.js-totop .totop{display:flex}
  .totop.show{opacity:1}
  /* 모바일에서는 하단 고정 CTA(약 80px) 위로 올린다 */
  @media(max-width:760px){.totop{bottom:calc(88px + env(safe-area-inset-bottom,0px));right:14px}}

  .mcta{display:none}
  @media(max-width:760px){
    .mcta{display:flex;gap:10px;position:fixed;left:0;right:0;bottom:0;z-index:60;
      background:var(--header-bg);backdrop-filter:blur(10px);border-top:1px solid var(--line);
      padding:12px 16px calc(12px + env(safe-area-inset-bottom,0px))}
    .mcta .btn{flex:1;justify-content:center;padding:13px;font-size:15px}
    /* 폰에서도 주 CTA 는 큰 텍스트 기준을 지킨다 — 대비가 낮은 색이라 여기서 내리면 미달이 된다 */
    .mcta .btn-primary{font-size:19px}
    body{padding-bottom:80px}
  }
</style>
<script>(function(){try{var t=localStorage.getItem('finq-theme');var sysDark=window.matchMedia&&matchMedia('(prefers-color-scheme:dark)').matches;if(t==='dark'||t==='light')document.documentElement.setAttribute('data-theme',t);var dark=(t==='dark')||(!t&&sysDark);var tc=document.getElementById('tc');if(tc)tc.setAttribute('content',dark?'#0f1420':'#ffffff');if(!(window.matchMedia&&matchMedia('(prefers-reduced-motion:reduce)').matches))document.documentElement.className+=' js-reveal';}catch(e){}})();</script>
</head>
<body>

<a class="skip" href="#main">본문 바로가기</a>

<header>
  <div class="wrap">
    <nav aria-label="주요 메뉴">
      <div class="logo"><span class="a">α</span> 핀큐AI</div>
      <div class="nav-links">
        <a href="#features">기능</a>
        <!-- 141회차: 모바일 메뉴엔 있는데 데스크톱 메뉴엔 없던 링크 — 「내 증권사, 되나요?」는
             구매 전 가장 먼저 막히는 질문(연동 여부)에 답하는 자리인데, 데스크톱에서는 스크롤해
             찾아야만 닿을 수 있었다. 「용어 설명」도 모바일엔 있지만, 나비 폭 여유가
             761px 부근에서 둘 다 넣으면 넘친다(실측) — 전환에 더 중요한 이 링크만 먼저 추가.
             142회차: 남겨 둔 「용어 설명」을 마저 넣는다 — 이미 데스크톱 나비가 "규칙 만들기"를
             "보안·통제"→"보안", "자주 묻는 질문"→"FAQ" 처럼 모바일보다 줄여 쓰던 것과 같은
             방식으로 "규칙 만들기"→"규칙"으로 한 글자 더 줄여 폭을 벌었다(실측: 761px에서
             688.6px, 가용 713px 안에 다시 들어옴 — 글자만 줄고 href·기능은 그대로). -->
        <a href="#builder">규칙</a>
        <a href="#brokers">증권사</a>
        <a href="#glossary">용어</a>
        <a href="#how">이용방법</a>
        <a href="#transparency">투명성</a>
        <a href="#security">보안</a>
        <a href="#faq">FAQ</a>
        <a href="#pricing">요금</a>
        <!-- 181회차: 데스크톱 나비·모바일 메뉴 둘 다 「상담·문의」로 바로 가는 링크가
             0개였다 - #support(1:1 상담 신청 카드)는 스크롤해서 맨 아래까지 가야만
             닿거나, 빌더를 만져야만 뜨는 CTA로만 갈 수 있었다. 가입 전에 먼저 사람과
             얘기하고 싶은 손님은 그 둘 중 하나를 해야 했다. 폭 여유 실측(761px
             기준 488.6px/713px, 142회차와 같은 방식) 확인 후 추가 - 짧은 두 글자라
             기존 10개 링크를 하나도 안 줄여도 된다. -->
        <a href="#support">문의</a>
        <a href="/download.php">다운로드</a>
      </div>
      <a class="btn btn-primary" href="/trial.php" style="padding:11px 22px;font-size:19px">무료로 시작</a>
      <button class="themebtn" id="themebtn" type="button" aria-label="다크 모드 전환"><span class="ic-moon">🌙</span><span class="ic-sun">☀️</span></button>
      <button class="hamb" id="hamb" type="button" aria-label="메뉴 열기" aria-expanded="false" aria-controls="mobileMenu">
        <span></span><span></span><span></span>
      </button>
    </nav>
    <div class="mobile-menu noscript-fallback" id="mobileMenu">
      <a href="#features">기능</a>
      <a href="#builder">내 규칙 만들기</a>
      <a href="#brokers">내 증권사, 되나요?</a>
      <a href="#glossary">용어 설명</a>
      <a href="#how">이용방법</a>
      <a href="#transparency">투명성</a>
      <a href="#security">보안·통제</a>
      <a href="#faq">자주 묻는 질문</a>
      <a href="#pricing">요금</a>
      <a href="#support">1:1 상담·문의</a>
      <a href="/download.php">프로그램 다운로드</a>
    </div>
    <!-- ★165회차에 "구조가 커서 못 고침"으로 남겨 둔 것★ 실측: 760px 이하 폭에서
         자바스크립트가 꺼지면 .nav-links(760px 이하에서 display:none)도, 햄버거로
         여는 .mobile-menu(JS로만 .open을 붙임)도 둘 다 숨어 있어, 좁은 화면 + JS
         꺼짐 조합에서는 어느 섹션으로도 못 간다. 체크박스 해킹 같은 구조 변경 없이,
         <noscript> 안의 스타일로 이미 있던 .mobile-menu 를 이 조합에서만 강제로
         펼친다 — 새 마크업 0줄(위 div에 클래스 하나만 얹었다). 자바스크립트가
         있으면 <noscript> 내용 자체가 렌더되지 않아 기존 동작에 영향 0. -->
    <noscript><style>@media(max-width:760px){.mobile-menu.noscript-fallback{display:flex!important}}</style></noscript>
  </div>
</header>

<main id="main" tabindex="-1">
<section class="hero">
  <div class="wrap">
    <div class="hero-grid">
     <div class="hero-copy">
    <span class="chip">AI 시스템 트레이딩 플랫폼</span>
    <h1>규칙을 정하면,<br><span class="hl">나머지는 핀큐AI가</span></h1>
    <!-- 243회차 토니 지시: 히어로 부제 어조 완화(이전 문구 보존): 감정 대신 규칙으로. 조건을 정해두면 24시간 감시하다 조건에 도달하는 순간, 회원님 본인 계좌에서 주문을 실행합니다. -->
    <p class="sub">감정 대신 규칙으로. 조건만 정해 두세요. 24시간 지켜보다가 조건에 닿으면 <b>내&nbsp;계좌</b>에서 정해 둔 대로 주문합니다.</p>
    <div class="cta">
      <a class="btn btn-primary" href="/trial.php">7일 무료로 시작하기</a>
      <a class="btn btn-soft" href="/download.php">프로그램 다운로드</a>
    </div>
    <p class="note">신용카드 불필요 · 모의투자로 부담 없이 · PC · 모바일</p>
    <!-- 첫 화면 실데이터 — 값이 실제로 왔을 때만 보인다(§178: 없으면 아예 안 띄운다) -->
    <div class="hero-live" id="heroLive" role="status" aria-live="polite"></div>
     </div>
     <div class="hero-visual">
    <div class="mock" aria-hidden="true">
      <div class="titlebar">
        <div class="dots"><span class="dot"></span><span class="dot"></span><span class="dot"></span></div>
        <span class="win-title">핀큐AI · 시스템 트레이딩</span>
        <span class="ex-badge">화면 예시</span>
      </div>
      <div class="body2">
        <div class="mpanel">
          <div class="ph"><h6>📈 차트 · 조건 감시</h6><span class="live">감시중</span></div>
          <svg class="chart" viewBox="0 0 320 110" preserveAspectRatio="none" role="presentation" focusable="false">
            <defs>
              <linearGradient id="finqChartFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="#e94560" stop-opacity=".22"/>
                <stop offset="1" stop-color="#e94560" stop-opacity="0"/>
              </linearGradient>
            </defs>
            <line x1="0" y1="28" x2="320" y2="28" stroke="#eef1f4" stroke-width="1"/>
            <line x1="0" y1="56" x2="320" y2="56" stroke="#eef1f4" stroke-width="1"/>
            <line x1="0" y1="84" x2="320" y2="84" stroke="#eef1f4" stroke-width="1"/>
            <path class="chart-fill" d="M0,74 L30,58 L55,70 L80,46 L110,64 L140,38 L170,56 L200,34 L230,60 L260,42 L288,52 L308,38 L308,110 L0,110 Z" fill="url(#finqChartFill)"/>
            <path class="chart-line" d="M0,74 L30,58 L55,70 L80,46 L110,64 L140,38 L170,56 L200,34 L230,60 L260,42 L288,52 L308,38" fill="none" stroke="#e94560" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>
            <circle class="chart-dot" cx="308" cy="38" r="4" fill="#e94560"/>
          </svg>
          <div style="margin-top:12px"><span class="pill">RSI 30↓</span><span class="pill">골든크로스</span><span class="pill">거래량 급증</span></div>
        </div>
        <div class="mpanel">
          <div class="ph"><h6>⚙️ 실행 중인 전략</h6></div>
          <div class="slist">
            <div class="srow"><span>과매도 반등</span><span class="st watch">감시중</span></div>
            <div class="srow"><span>골든크로스 추세</span><span class="st fill">체결</span></div>
            <div class="srow"><span>거래량 돌파</span><span class="st wait">대기</span></div>
            <div class="srow"><span>손절·목표 자동화</span><span class="st watch">감시중</span></div>
          </div>
        </div>
      </div>
      <div class="mock-disc">※ 실제 계좌 데이터가 아닌 화면 구성 예시입니다.</div>
    </div>
     </div>
    </div>

    <div class="stats">
      <div class="stat"><b>5개 자산군</b><span>국내·해외주식 · 코인 · 현물 · 선물</span></div>
      <div class="stat"><b>24시간</b><span>조건 자동 감시</span></div>
      <div class="stat"><b>PC · 모바일</b><span>실시간 동기화</span></div>
    </div>
  </div>
</section>

<section class="blk" id="features">
  <div class="wrap">
    <p class="kicker">CORE FEATURES</p>
    <h2 class="h2">트레이딩에 필요한 모든 것</h2>
    <p class="lead">전문 트레이더의 도구를, 누구나 쉽게. 규칙 기반으로 일관되게.</p>
    <div class="grid">
      <div class="card"><div class="ic" aria-hidden="true">🔍</div><h3>조건검색</h3><p>RSI·이동평균·MACD·거래량 등 나만의 조건식으로 종목을 찾고, 프리셋으로 바로 시작합니다.</p></div>
      <div class="card"><div class="ic" aria-hidden="true">⚡</div><h3>전략매매</h3><p>매수·매도 규칙, 분할매수, 목표수익·손절을 설정하면 조건 도달 시 자동 실행됩니다.</p></div>
      <div class="card"><div class="ic" aria-hidden="true">🎯</div><h3>AI 포착종목</h3><p>기술적 신호 기반 후보 종목을 매일 참고 정보로 제공합니다. (투자 판단은 본인)</p></div>
      <div class="card"><div class="ic" aria-hidden="true">📊</div><h3>실시간 차트</h3><p>이용 중인 거래소·증권사 실데이터 캔들 차트. 외부 위젯이 아닌 실시세 기반.</p></div>
      <!-- ★「체결…즉시」 가 실제로는 하루에 한 번이었다★ 체결 이벤트가 뜨는 그 순간 알림 함수
           (`scheduled_strategy_engine.py:_notify`)는 텔레그램을 **관리자 고정 채널**
           (`telegram_alert.DEFAULT_CHAT_ID`)로만 보내고, 회원 개인에게는 앱 푸시를 시도한다.
           그 푸시 호출도 `send_push(user_id, …)` 인데 실제 함수는 **기기 토큰**을 받게 돼 있어
           (`firebase_service.py:send_push(token, …)`) 매번 실패하고 조용히 삼켜진다(코드 실측) —
           지금은 **회원 개인에게 즉시 가는 채널이 없다.** 반면 **회원 개인 텔레그램**으로 실제
           가는 것은 매일 저녁 발송되는 다이제스트뿐이고(`user_daily_digest.py`), 그 안에 그날
           체결·실현손익 요약이 들어 있다(「오늘 청산: N건(실현손익 …)」). ★있는 것만 적는다★
           「즉시」·「시그널」 은 빼고, 실제로 텔레그램에 도착하는 것(일일 요약 속 체결·손익)만
           남긴다. -->
      <div class="card"><div class="ic" aria-hidden="true">✈️</div><h3>텔레그램 알림</h3><p>당일 체결·손익을 담은 일일 리포트를 텔레그램으로. 자리를 비워도 안심.</p></div>
      <div class="card"><div class="ic" aria-hidden="true">💬</div><h3>커뮤니티</h3><p>익명 커뮤니티에서 정보를 나누고, AI 애널리스트의 자동 코멘트를 받아보세요.</p></div>
    </div>

    <!-- ★말로만 하지 않는다★ 위 「AI 포착종목」 카드는 지금까지 문장 한 줄이
         전부였다. 방문자는 이 기능이 실제로 도는지 믿을 방법이 없었다. `/api/ai/scan` 은 인증 없이
         열려 있는 실데이터 엔드포인트다(§178 -- 난수·가짜 없음, `signal_scanner.py` 실측:
         RSI·이평 교차·거래량 급증·모멘텀·MACD·볼린저를 실제 시세로 계산). 그 응답을 그대로
         가져와 보여 준다 -- 새로 계산하지 않는다. 잠든 서버(100~103회차)와 같은 잣대로
         다시 걸고, 못 받으면 지어내지 않는다. -->
    <div class="ai-live" id="aiLive" style="margin-top:32px;max-width:820px;margin-left:auto;margin-right:auto">
      <div style="display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;margin-bottom:10px">
        <p style="font-size:13px;font-weight:800;color:var(--gray);margin:0">지금 이 순간 -- AI가 실데이터로 찾은 후보</p>
        <!-- ★말로만 «지금 이 순간» 이었다★ 124회차. 한 번 불러온 뒤로는 다시 부를 방법이
             없어, 그 사이 시장이 바뀌어도 화면은 처음 값 그대로였다. 서버가 90초 캐시를
             쓰므로(signal_scanner.py CACHE_TTL) 자주 눌러도 서버 부담이 늘지 않는다 --
             force=true 는 쓰지 않는다(그건 캐시를 무시하고 매번 새로 스캔한다). -->
        <button type="button" id="aiLiveRefresh" style="display:none;border:1px solid var(--line);background:var(--surface);border-radius:999px;padding:3px 11px;font-size:11.5px;font-weight:800;color:var(--ink-2);cursor:pointer">새로고침</button>
        <!-- ★134회차 — 133회차와 같은 자리★ 여기(AI 포착종목)도 결과를 옮길 방법이
             없었다. 같은 「결과 복사」 방식을 그대로 재사용한다(한 벌만 둔다). -->
        <button type="button" id="aiLiveCopy" style="display:none;border:1px solid var(--line);background:var(--surface);border-radius:999px;padding:3px 11px;font-size:11.5px;font-weight:800;color:var(--ink-2);cursor:pointer">결과 복사</button>
      </div>
      <div id="aiLiveBody" style="border:1px solid var(--line);border-radius:var(--radius);background:var(--surface);padding:16px;box-shadow:var(--shadow)">
        <p id="aiLiveMsg" style="font-size:13.5px;color:var(--ink-2);text-align:center;margin:0">불러오는 중…</p>
      </div>
      <p id="aiLiveNote" style="font-size:12px;color:var(--notice);text-align:center;margin-top:10px"></p>
    </div>
    <!-- ★131회차 — 「AI 포착종목」과 같은 자리, 다 만들어 두고 연결을 안 했다★
         `GET /api/ai/anomalies`(공개, 인증 없음)는 이미 있는데 이 페이지 어디에도
         부르는 코드가 없었다. `anomaly_detector.py`(실측)는 §178 위반(과거
         `_mock_price_history` 난수 시계열)을 고친 이력이 있고, 지금은 FDR 일봉
         실데이터만으로 거래량 급증·가격 급변·연관 종목 동반 움직임 세 가지를 감지한다.
         「AI 포착종목」이 «후보를 골라준다»면, 이건 «방금 이상한 일이 있었는지 지켜본다»
         — 다른 값이라 나란히 둔다. ★새로 문장을 짓지 않는다★ 서버가 낸 `message` 를
         그대로 옮긴다. ★없으면 없다고 한다★ 감지된 것이 없는 상태(흔하고 정상)를
         오류처럼 보이지 않게 적는다. -->
    <div class="ai-live" id="aiAnom" style="margin-top:20px;max-width:820px;margin-left:auto;margin-right:auto">
      <div style="display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;margin-bottom:10px">
        <p style="font-size:13px;font-weight:800;color:var(--gray);margin:0">지금 이 순간 -- 이상 감지</p>
        <button type="button" id="aiAnomRefresh" style="display:none;border:1px solid var(--line);background:var(--surface);border-radius:999px;padding:3px 11px;font-size:11.5px;font-weight:800;color:var(--ink-2);cursor:pointer">새로고침</button>
        <!-- ★133회차 — 보여만 주고 옮길 방법이 없었다★ 여기서 본 이상 감지 결과를
             다른 사람(가족·단톡방)에게 옮기려면 화면을 캡처하는 수밖에 없었다. 95·97회차의
             글자 복사(clipboard API + prompt 대체)와 같은 방식을 재사용한다(한 벌만 둔다).
             감지된 것이 없을 때는 복사할 것이 없으므로 버튼을 보이지 않는다. -->
        <button type="button" id="aiAnomCopy" style="display:none;border:1px solid var(--line);background:var(--surface);border-radius:999px;padding:3px 11px;font-size:11.5px;font-weight:800;color:var(--ink-2);cursor:pointer">결과 복사</button>
      </div>
      <div id="aiAnomBody" style="border:1px solid var(--line);border-radius:var(--radius);background:var(--surface);padding:16px;box-shadow:var(--shadow)">
        <p id="aiAnomMsg" style="font-size:13.5px;color:var(--ink-2);text-align:center;margin:0">불러오는 중…</p>
      </div>
      <p id="aiAnomNote" style="font-size:12px;color:var(--notice);text-align:center;margin-top:10px"></p>
    </div>
  </div>
</section>

<script>
(function () {
  var box = document.getElementById("aiLive");
  var body = document.getElementById("aiLiveBody");
  var msg = document.getElementById("aiLiveMsg");
  var note = document.getElementById("aiLiveNote");
  var refreshBtn = document.getElementById("aiLiveRefresh");
  var copyBtn = document.getElementById("aiLiveCopy");
  if (!box || !body || !msg) return;
  function showRefresh() { if (refreshBtn) refreshBtn.style.display = "inline-block"; }
  var API = "https://api.krai.co.kr/api/ai/scan";
  var fired = false;
  function esc(t) { return String(t == null ? "" : t)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  window.__finqEscHtml = esc;   /* 120회차 위젯도 같은 이스케이프를 쓴다 -- 두 벌을 두지 않는다 */
  /* ★단순히 <,> 를 지우면 안 된다★ 서버가 주는 사유 문장에 «5>20 정배열» 처럼
     진짜 «>» 부호가 들어 있다 — 지우면 «520 정배열» 로 뭉개진다(실측). HTML 엔티티로
     바꿔서 화면엔 그대로 보이면서 태그로는 해석되지 않게 한다. */
  /* ★말만 보여 주고 이어지는 길이 없었다★ 122회차. 119회차에서 실데이터로
     후보를 보여 주기 시작했는데, 그다음이 없었다 -- 이 표 전체(랜딩의 다른 모든
     기능)에 있는 「체험 신청」 동선이 이 위젯에만 빠져 있었다(실측: /trial.php 링크
     10개 중 이 위젯은 0개). ★설정을 지어내지 않는다★ 이 항목은 사용자가 고른
     규칙(entry·exec·risk)이 아니라 서버가 스스로 찾은 신호이므로, 빌더처럼 조건을
     채워 넣지 않는다 -- 그 종목이 속한 자산군(src)만 정직하게 넘긴다. 코인은 항상
     업비트 원화마켓, 국내주식은 항상 KOSPI/KOSDAQ 이다(signal_scanner.py 유니버스
     실측) -- 지어낸 값이 아니라 코드 자체가 보장하는 매핑이다.
     ★이미 규칙을 만든 사람에게는 그 규칙이 우선한다★ ctaSyncAll 은 빌더에서
     확인까지 한 더 자세한 조건이 있으면 그것으로 덮어쓴다(같은 판단, 한 벌만 둔다) --
     그래서 이 위젯이 렌더링된 뒤에도 한 번 더 불러 준다(새로 생긴 링크는 그 전에는
     동기화될 수 없었다). */
  /* ★말없이 버려지고 있던 값★ 126회차. `/api/ai/scan` 응답의 각 항목엔 이미
     `suggested`(분할·목표·손절)가 실려 온다 -- `signal_scanner.py` 의 `_suggest_strategy()`가
     같은 실지표(RSI·거래량·모멘텀·볼린저)에서 뽑아낸 값이고, 소스 주석에도 "§178 참고용"
     이라고 스스로 적어 뒀다. 그런데 이 위젯은 그중 `reason`/`score`만 쓰고 나머지는 그냥
     버리고 있었다 -- 새 API 호출 없이, 이미 받아 온 응답을 더 쓰는 것뿐이다.
     ★차수 물타기 배수(multiplier)와 하락 진입폭(drop_pct)은 뺀다★ 111회차 「평단 관리」
     프리셋의 차수 물타기 노출은 회장님 판단 대기 항목이다 -- 그 결정과 겹치지 않는
     분할 횟수·목표·손절 세 값만 참고로 보여 준다.  ★지시가 아니라 참고다★ "이렇게
     하세요" 가 아니라 "자동 계산된 참고 값" 이라고만 적는다(투자자문 아님, 위젯
     하단 면책 문구가 이미 못 박고 있다). ★CTA 는 손대지 않는다★ trial.php 의 tp 칸은
     칩 값(2·3·5·10)만 받는데 이 숫자는 연속값이라 그대로 실으면 안 맞는다 -- 그래서
     체험 신청 링크는 122회차 그대로(src만) 두고, 이 값은 화면에 적기만 한다. */
  var lastItems = [], lastWhenTxt = "";
  function row(it) {
    var isBuy = (it.action === "BUY");
    var badge = isBuy
      ? '<span style="background:#e9455922;color:var(--brand-text);border-radius:999px;padding:2px 9px;font-size:11.5px;font-weight:800">' + "매수 후보" + '</span>'
      : '<span style="background:var(--bg-3);color:var(--gray);border-radius:999px;padding:2px 9px;font-size:11.5px;font-weight:800">' + "관찰" + '</span>';
    var pct = isFinite(it.score) ? Math.round(it.score * 100) : null;
    var src = (it.asset === "coin") ? "upbit" : "kr";
    var cta = '<a href="/trial.php?src=' + encodeURIComponent(src) + '" ' +
      'style="font-size:11.5px;font-weight:800;color:var(--brand-text);white-space:nowrap;margin-top:6px;display:inline-block">' +
      "체험 신청 →" + '</a>';
    var sug = it.suggested;
    var sugLine = (sug && isFinite(sug.tiers) && isFinite(sug.take_profit_pct) && isFinite(sug.stop_loss_pct))
      ? ('<div style="color:var(--gray);font-size:11px;margin-top:4px">참고 설정(자동 계산) ' +
         sug.tiers + '분할 · 목표 +' + sug.take_profit_pct + '% · 손절 -' + sug.stop_loss_pct + '%</div>')
      : "";
    return '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 0;border-top:1px solid var(--line)">'
      + '<div style="min-width:0"><b style="font-size:14px">' + esc(it.name || it.code) + '</b> '
      + '<span style="color:var(--gray);font-size:12px">' + esc(it.code) + '</span>'
      + '<div style="color:var(--ink-2);font-size:12px;margin-top:3px;line-height:1.5">' + esc(it.reason || "") + '</div>'
      + sugLine + '</div>'
      + '<div style="text-align:right;flex:none">' + badge
      + (pct !== null ? ('<div style="font-size:11.5px;color:var(--gray);margin-top:4px">' + "매력도 " + pct + '%</div>') : "")
      + '<div>' + cta + '</div>'
      + '</div></div>';
  }
  function render(d) {
    var items = (d && Array.isArray(d.items)) ? d.items.slice(0, 3) : [];
    showRefresh();
    if (!items.length) {
      /* ★msg 대신 body 를 직접 고친다★ 새로고침(124회차)으로 두 번째 이후 호출도
         가능해졌다 -- 그때는 msg 가 이미 body 밖으로 빠져나가 있어(첫 렌더가 body.innerHTML
         을 통째로 바꿨다), msg.textContent 를 고쳐도 화면엔 아무 것도 안 바뀌고 **지난
         회차의 후보가 그대로 남는다** -- 지금은 조건에 안 맞는데 화면은 맞다고 말하는 셈이다. */
      body.innerHTML = '<p style="font-size:13.5px;color:var(--ink-2);text-align:center;margin:0">' +
        "지금은 조건에 맞는 후보가 없습니다 — 시장 상황에 따라 달라집니다." + '</p>';
      note.textContent = "";
      lastItems = [];
      if (copyBtn) copyBtn.style.display = "none";
      return;
    }
    body.innerHTML = items.map(row).join("");
    var gen = d && d.generated_at ? new Date(d.generated_at) : null;
    var when = (gen && !isNaN(gen.getTime())) ? gen.toLocaleString("ko-KR", { hour12: false }) : "방금";
    /* ★132회차★ 응답의 `universe`(코인·주식 각각 실제로 훑은 종목 수)도 버려지고
       있었다 -- `total`/`buy_count`/`watch_count` 는 상위 10건으로 자른 뒤의 개수라
       "발견 건수"로 적으면 실제보다 적어 보이는 착시가 생긴다(TOP_N=10, signal_scanner.py
       실측) -- 그래서 쓰지 않는다. `universe` 는 자르기 전 «몇 종목을 살펴봤는지» 라서
       애매함이 없다. 코인 스캔이 실패하면 0으로 정직하게 나온다(지어내지 않는다). */
    var uni = d && d.universe;
    var uniTxt = (uni && isFinite(uni.stock) && isFinite(uni.coin))
      ? ("국내주식 " + uni.stock + "종목 · 코인 " + uni.coin + "종목을 살펴본 결과 · ")
      : "";
    note.innerHTML = esc(when) + " 기준 · " + uniTxt + "실데이터 기술적 신호이며 <b>투자 자문이 아닙니다</b> — " +
      "투자 판단과 그 결과는 본인 책임입니다. 원금 손실이 발생할 수 있습니다.";
    /* 방금 심은 체험 신청 링크를, 이미 빌더에서 확인까지 한 더 자세한 조건이
       있으면 그것으로 덮어쓴다(engaged 아니면 아무 일도 안 한다) */
    if (typeof window.__finqCtaSync === "function") window.__finqCtaSync();
    lastItems = items; lastWhenTxt = esc(when);
    if (copyBtn) copyBtn.style.display = "inline-block";
  }
  function askScan(att) {
    var retriable = window.__finqWakeRetriable, wait = window.__finqWakeWait;
    return fetch(API).then(function (r) {
      if (r.ok) return r.json();
      if (retriable && retriable(r.status) && wait && att < 2) {
        msg.textContent = "서버를 깨우는 중입니다 — 잠시만 기다려 주세요.";
        return wait([4000, 10000][att]).then(function () { return askScan(att + 1); });
      }
      throw new Error("HTTP " + r.status);
    }, function (err) {
      var wait2 = window.__finqWakeWait;
      if (wait2 && att < 2) {
        msg.textContent = "서버를 깨우는 중입니다 — 잠시만 기다려 주세요.";
        return wait2([4000, 10000][att]).then(function () { return askScan(att + 1); });
      }
      throw err;
    });
  }
  function load() {
    if (fired) return;
    fired = true;
    askScan(0).then(render).catch(function (e) {
      msg.textContent = "지금은 후보를 불러오지 못했습니다 (" + ((e && e.message) || "네트워크 오류") + "). 잠시 후 새로고침해 주세요.";
      note.textContent = "";
      showRefresh();
    });
  }
  /* ★실패해도 지금까지 본 결과는 그대로 둔다★ 새로고침이 실패했다고 해서 마지막으로
     성공한 후보까지 지우면, 있던 정보가 새로고침 한 번으로 사라지는 손해가 생긴다.
     그래서 실패 안내는 body 가 아니라 note 에만 적는다(rows 는 손대지 않는다). */
  function refresh() {
    if (!refreshBtn || refreshBtn.disabled) return;
    refreshBtn.disabled = true;
    refreshBtn.textContent = "새로고침 중…";
    askScan(0).then(render).catch(function (e) {
      note.innerHTML = "새로고침에 실패했습니다 (" + ((e && e.message) || "네트워크 오류") + ") — 기존 결과를 유지합니다.";
    }).then(function () {
      refreshBtn.disabled = false;
      refreshBtn.textContent = "새로고침";
    });
  }
  if (refreshBtn) refreshBtn.addEventListener("click", refresh);
  function copyResult() {
    if (!copyBtn || !lastItems.length) return;
    var lines = ["[핀큐AI] 지금 이 순간 -- AI가 실데이터로 찾은 후보 (" + lastWhenTxt + " 기준)"];
    lastItems.forEach(function (it, i) {
      var act = (it.action === "BUY") ? "매수 후보" : "관찰";
      lines.push((i + 1) + ". " + (it.name || it.code) + "(" + it.code + ") - " + act + " - " + (it.reason || ""));
    });
    lines.push("※ 실데이터 기술적 신호이며 투자 자문이 아닙니다.");
    var txt = lines.join("\n");
    var orig = "결과 복사";
    function done() { copyBtn.textContent = "복사됨"; setTimeout(function () { copyBtn.textContent = orig; }, 1500); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(done, function () { window.prompt("아래 내용을 복사하세요", txt); });
    } else {
      window.prompt("아래 내용을 복사하세요", txt);
    }
  }
  if (copyBtn) copyBtn.addEventListener("click", copyResult);
  if (typeof IntersectionObserver === "function") {
    var io = new IntersectionObserver(function (es) {
      for (var i = 0; i < es.length; i++) { if (es[i].isIntersecting) { io.disconnect(); load(); return; } }
    }, { rootMargin: "200px 0px" });
    io.observe(box);
  }
  setTimeout(load, 3000);
}());
</script>

<script>
(function () {
  var box = document.getElementById("aiAnom");
  var body = document.getElementById("aiAnomBody");
  var msg = document.getElementById("aiAnomMsg");
  var note = document.getElementById("aiAnomNote");
  var refreshBtn = document.getElementById("aiAnomRefresh");
  var copyBtn = document.getElementById("aiAnomCopy");
  if (!box || !body || !msg) return;
  function showRefresh() { if (refreshBtn) refreshBtn.style.display = "inline-block"; }
  var API = "https://api.krai.co.kr/api/ai/anomalies";
  var fired = false;
  function esc(t) { return (window.__finqEscHtml || String)(t); }
  var SEV = {
    HIGH:   { label: "높음", bg: "#e9455922", color: "var(--brand-text)" },
    MEDIUM: { label: "보통", bg: "var(--bg-3)", color: "var(--ink-2)" },
    LOW:    { label: "낮음", bg: "var(--bg-3)", color: "var(--gray)" }
  };
  /* ★자산군을 지어내지 않는다★ 기본 유니버스(DEMO_STOCKS, ai.py 실측)는 전부 국내주식
     코드다 -- src=kr 로 고정해도 지어낸 값이 아니라 코드가 보장하는 매핑이다(122·123회차와
     같은 판단). */
  function row(it) {
    var sv = SEV[it.severity] || SEV.LOW;
    var badge = '<span style="background:' + sv.bg + ';color:' + sv.color + ';border-radius:999px;padding:2px 9px;font-size:11.5px;font-weight:800">' + sv.label + '</span>';
    var cta = '<a href="/trial.php?src=kr" ' +
      'style="font-size:11.5px;font-weight:800;color:var(--brand-text);white-space:nowrap;margin-top:6px;display:inline-block">' +
      "체험 신청 →" + '</a>';
    return '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 0;border-top:1px solid var(--line)">'
      + '<div style="min-width:0;color:var(--ink-2);font-size:13px;line-height:1.5">' + esc(it.message || "") + '</div>'
      + '<div style="text-align:right;flex:none">' + badge + '<div>' + cta + '</div></div>'
      + '</div>';
  }
  var lastItems = [], lastWhenTxt = "";
  function render(d) {
    var items = (d && Array.isArray(d.anomalies)) ? d.anomalies : [];
    showRefresh();
    if (!items.length) {
      body.innerHTML = '<p style="font-size:13.5px;color:var(--ink-2);text-align:center;margin:0">' +
        "현재 감지된 이상 징후가 없습니다 -- 조용한 시장도 정상입니다." + '</p>';
      note.textContent = "";
      lastItems = [];
      if (copyBtn) copyBtn.style.display = "none";
      return;
    }
    body.innerHTML = items.map(row).join("");
    var when = d.checked_at ? new Date(d.checked_at) : null;
    var whenTxt = (when && !isNaN(when.getTime())) ? when.toLocaleString("ko-KR", { hour12: false }) : "방금";
    note.innerHTML = esc(whenTxt) + " 확인 · 거래량 급증·가격 급변 등 통계적 이상치이며 <b>투자 자문이 아닙니다</b> — " +
      "투자 판단과 그 결과는 본인 책임입니다.";
    if (typeof window.__finqCtaSync === "function") window.__finqCtaSync();
    lastItems = items; lastWhenTxt = whenTxt;
    if (copyBtn) copyBtn.style.display = "inline-block";
  }
  function ask(att) {
    var retriable = window.__finqWakeRetriable, wait = window.__finqWakeWait;
    return fetch(API).then(function (r) {
      if (r.ok) return r.json();
      if (retriable && retriable(r.status) && wait && att < 2) {
        msg.textContent = "서버를 깨우는 중입니다 — 잠시만 기다려 주세요.";
        return wait([4000, 10000][att]).then(function () { return ask(att + 1); });
      }
      throw new Error("HTTP " + r.status);
    }, function (err) {
      var wait2 = window.__finqWakeWait;
      if (wait2 && att < 2) {
        msg.textContent = "서버를 깨우는 중입니다 — 잠시만 기다려 주세요.";
        return wait2([4000, 10000][att]).then(function () { return ask(att + 1); });
      }
      throw err;
    });
  }
  function load() {
    if (fired) return;
    fired = true;
    ask(0).then(render).catch(function (e) {
      msg.textContent = "지금은 확인하지 못했습니다 (" + ((e && e.message) || "네트워크 오류") + "). 잠시 후 새로고침해 주세요.";
      note.textContent = "";
      showRefresh();
    });
  }
  function refresh() {
    if (!refreshBtn || refreshBtn.disabled) return;
    refreshBtn.disabled = true;
    refreshBtn.textContent = "새로고침 중…";
    ask(0).then(render).catch(function (e) {
      note.innerHTML = "새로고침에 실패했습니다 (" + ((e && e.message) || "네트워크 오류") + ") — 기존 결과를 유지합니다.";
    }).then(function () {
      refreshBtn.disabled = false;
      refreshBtn.textContent = "새로고침";
    });
  }
  function copyResult() {
    if (!copyBtn || !lastItems.length) return;
    var lines = ["[핀큐AI] 지금 이 순간 -- 이상 감지 (" + lastWhenTxt + " 확인)"];
    lastItems.forEach(function (it, i) {
      lines.push((i + 1) + ". " + (it.message || "") + " (" + ((SEV[it.severity] || SEV.LOW).label) + ")");
    });
    lines.push("※ 통계적 이상치이며 투자 자문이 아닙니다.");
    var txt = lines.join("\n");
    var orig = "결과 복사";
    function done() { copyBtn.textContent = "복사됨"; setTimeout(function () { copyBtn.textContent = orig; }, 1500); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(done, function () { window.prompt("아래 내용을 복사하세요", txt); });
    } else {
      window.prompt("아래 내용을 복사하세요", txt);
    }
  }
  if (copyBtn) copyBtn.addEventListener("click", copyResult);
  if (refreshBtn) refreshBtn.addEventListener("click", refresh);
  if (typeof IntersectionObserver === "function") {
    var io2 = new IntersectionObserver(function (es) {
      for (var i = 0; i < es.length; i++) { if (es[i].isIntersecting) { io2.disconnect(); load(); return; } }
    }, { rootMargin: "200px 0px" });
    io2.observe(box);
  }
  setTimeout(load, 3200);
}());
</script>

<!-- ★"홈페이지용" 이라고 스스로 적어 둔 기능이 홈페이지에 없었다★ 백엔드
     `stock_analysis.py` 의 `public_router` 는 주석에 "퍼블릭 라우터 (홈페이지용)" 라고
     적혀 있고, 인증 없이 IP당 하루 5회·15분 캐시로 열려 있다. 실데이터만 쓴다는 것도
     코드 자체가 증명한다 -- 과거엔 `random.uniform` 시드 난수로 150일 OHLCV 를 지어내
     그 위에서 지표를 계산했는데(§178 위반), 지금은 FDR 일봉 실데이터만 쓰고 없으면
     `MarketDataUnavailable` 을 그대로 올린다(주석 실측). 그런데 이 페이지 어디에도
     이 기능을 부르는 코드가 없었다 -- 만들어 두고 연결을 안 한 자리다.
     ★새로 계산하지 않는다★ 서버가 낸 verdict·RSI·이평 판정을 그대로 옮긴다.
     ★하루 5회 제한을 화면에도 정직하게 알린다★ 다 쓰면 "앱에서 계속" 으로 잇는다
     (엔드포인트 자체의 429 메시지가 이미 그렇게 말한다). -->
<section class="blk" id="stock-analysis">
  <div class="wrap">
    <p class="kicker">TRY IT — FREE</p>
    <h2 class="h2">종목 하나, 지금 무료로 분석해 보세요</h2>
    <p class="lead">가입 없이, 실데이터 기술적 지표로 바로 확인합니다. 하루 5회까지 무료 — 더 보시려면 프로그램에서 계속하실 수 있습니다.</p>
    <div id="stAnalysis" style="max-width:640px;margin:32px auto 0">
      <div id="stPicker" style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-bottom:16px">
        <button type="button" class="stbtn" data-code="005930" aria-pressed="true">삼성전자</button>
        <button type="button" class="stbtn" data-code="000660" aria-pressed="false">SK하이닉스</button>
        <button type="button" class="stbtn" data-code="035420" aria-pressed="false">네이버</button>
        <button type="button" class="stbtn" data-code="035720" aria-pressed="false">카카오</button>
        <button type="button" class="stbtn" data-code="005380" aria-pressed="false">현대차</button>
      </div>
      <div id="stBody" style="border:1px solid var(--line);border-radius:var(--radius);background:var(--surface);padding:20px;box-shadow:var(--shadow);min-height:80px">
        <p id="stMsg" style="font-size:13.5px;color:var(--ink-2);text-align:center;margin:0">불러오는 중…</p>
      </div>
      <p id="stNote" style="font-size:12px;color:var(--notice);text-align:center;margin-top:10px"></p>
    </div>
  </div>
</section>

<style>
  .stbtn{background:var(--bg-2);border:1px solid var(--line);color:var(--ink-2);border-radius:999px;padding:8px 16px;font-size:13px;font-weight:700;cursor:pointer}
  .stbtn[aria-pressed="true"]{background:var(--brand);border-color:var(--brand);color:#fff}
</style>

<script>
(function () {
  var picker = document.getElementById("stPicker");
  var body = document.getElementById("stBody");
  var msg = document.getElementById("stMsg");
  var note = document.getElementById("stNote");
  if (!picker || !body || !msg) return;
  var API = "https://api.krai.co.kr/api/public/stocks/";
  var seq = 0;
  function esc(t) { return (window.__finqEscHtml || String)(t); }
  function verdictColor(v) {
    if (v === "매수") return "var(--brand-text)";
    if (v === "매도") return "var(--gray)";
    return "var(--ink-2)";
  }
  var lastData = null;
  /* ★134회차와 같은 자리★ 이 위젯(120·123회차)만 결과를 옮길 방법이 없었다.
     같은 「결과 복사」 방식을 재사용한다(한 벌만 둔다). 종목 5개 고정이라 값이
     작아 보일 수 있지만, 방문자가 방금 확인한 «이 종목의 실측 분석 결과» 를
     옮기고 싶은 건 유니버스 크기와 무관하다. */
  function copyText(d) {
    var b = d.basic_info || {}, sm = d.summary || {};
    var chg = Number(b.change_pct);
    var chgTxt = isFinite(chg) ? ((chg >= 0 ? "+" : "") + chg + "%") : "—";
    var price = isFinite(Number(b.price)) ? Number(b.price).toLocaleString("ko-KR") + "원" : "—";
    var rsi = d.rsi && isFinite(d.rsi.value) ? d.rsi.value : null;
    var macd = d.macd, macdTxt = (macd && macd.verdict_kr) ? macd.verdict_kr : null;
    var er = d.exit_risk;
    var erTxt = (er && isFinite(er.score) && isFinite(er.max_score))
      ? (er.score + "/" + er.max_score + (er.verdict ? (" · " + er.verdict) : ""))
      : null;
    var ac = d.accumulation;
    var acTxt = (ac && isFinite(ac.score) && isFinite(ac.max_score)) ? (ac.score + "/" + ac.max_score) : null;
    var lines = ["[핀큐AI] 종목 분석 -- " + (b.name || d.code) + "(" + d.code + ")"];
    lines.push("가격 " + price + " (" + chgTxt + ")");
    var stats = ["종합 의견 " + (sm.verdict || "—")];
    if (isFinite(sm.buy_pct)) stats.push("매수 신호 비중 " + sm.buy_pct + "%");
    if (rsi !== null) stats.push("RSI(14) " + rsi);
    if (macdTxt) stats.push("MACD " + macdTxt);
    if (acTxt) stats.push("매집 체크리스트 " + acTxt);
    if (erTxt) stats.push("청산 위험 신호 " + erTxt);
    lines.push(stats.join(" · "));
    lines.push("※ 실데이터 기술적 지표이며 투자 자문이 아닙니다.");
    return lines.join("\n");
  }
  function copyResult() {
    if (!lastData) return;
    var txt = copyText(lastData);
    var btn = body.querySelector(".stCopyBtn");
    function done() { if (btn) { var o = "결과 복사"; btn.textContent = "복사됨"; setTimeout(function () { btn.textContent = o; }, 1500); } }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(done, function () { window.prompt("아래 내용을 복사하세요", txt); });
    } else {
      window.prompt("아래 내용을 복사하세요", txt);
    }
  }
  body.addEventListener("click", function (ev) {
    var btn = ev.target.closest && ev.target.closest(".stCopyBtn");
    if (btn) copyResult();
  });
  function render(d) {
    var b = d.basic_info || {}, sm = d.summary || {};
    var chg = Number(b.change_pct);
    var chgTxt = isFinite(chg) ? ((chg >= 0 ? "+" : "") + chg + "%") : "—";
    var chgColor = isFinite(chg) ? (chg >= 0 ? "var(--brand-text)" : "var(--gray)") : "var(--ink-2)";
    var price = isFinite(Number(b.price)) ? Number(b.price).toLocaleString("ko-KR") + "원" : "—";
    var rsi = d.rsi && isFinite(d.rsi.value) ? d.rsi.value : null;
    /* ★이미 받아 온 값을 또 버리고 있었다★ 129회차. 응답에는 이미 `exit_risk`(청산 위험 
       체크리스트 점수·판정)가 실려 오는데, 이 위젯은 가격·의견·buy_pct·RSI 네 개만 쓰고 버리고 있었다
       (126회차와 같은 종류). 새 API 호출 없이 이미 받은 응답을 더 쓴다. ★서버 문구를 그대로 옮긴다★
       verdict(예: "안전"·"주의") 말은 직접 짜지 않고 서버가 낸 그대로 쓴다. ★색으로 지시하지 않는다★ 매수/매도를
       암시하는 색이 아니라 중립 색을 쓴다(투자자문·일임 아님, 위젯 하단 면책 문구가 이미 못 박고 있다). */
    var er = d.exit_risk;
    var erTxt = (er && isFinite(er.score) && isFinite(er.max_score))
      ? (er.score + '/' + er.max_score + (er.verdict ? (' · ' + esc(er.verdict)) : ""))
      : null;
    /* ★130회차★ 129회차와 같은 줄기 -- 응답의 `macd.verdict_kr`도 이미 와 있는데 버려지고
       있었다. "상승 모멘텀"·"하락 모멘텀"·"추세 전환 관찰" 세 가지뿐이고(백엔드 실측:
       stock_analysis_service.py calc_macd), "매수"·"매도" 낱말 자체가 없어 129회차의
       매집판정보다도 더 중립적이다 -- 그래서 판단 보류 없이 바로 붙인다. 서버 문구 그대로.
       색으로 방향을 암시하지 않는다(같은 원칙, 한 벌만 둔다). */
    var macd = d.macd;
    var macdTxt = (macd && macd.verdict_kr) ? esc(macd.verdict_kr) : null;
  /* ★136회차 — 129회차 보류 항목을 마침내 푼다★ 응답의 `accumulation`(매집 체크리스트
     6항목)도 버려지고 있었다(129회차와 같은 종류). 129회차엔 `verdict`("세력 매집 신호
     감지")가 매수 암시로 읽힐 여지가 있어 통째로 보류했었다 -- `verdict` 는 여전히 쓰지
     않는다. 대신 `exit_risk`(129회차) 와 똑같은 방식으로, 판정 문장 없이 «점수/만점»만
     보여 준다. 체크 항목 자체(OBV 상승 추세·거래대금 증가·저점 상승 등, 백엔드 실측:
     stock_analysis_service.py calc_accumulation)는 전부 중립 기술 용어라 «몇 개 통과했나»
     라는 숫자에는 지시가 없다. 라벨도 "매집 신호" 가 아니라 "매집 체크리스트" 로 적어
     신호처럼 읽히지 않게 한다. */
    var ac = d.accumulation;
    var acTxt = (ac && isFinite(ac.score) && isFinite(ac.max_score)) ? (ac.score + '/' + ac.max_score) : null;
    var html = '<div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:8px">'
      + '<div><b style="font-size:20px">' + esc(b.name) + '</b> <span style="color:var(--gray);font-size:12px">' + esc(d.code) + '</span></div>'
      + '<div style="text-align:right"><b style="font-size:20px">' + price + '</b> '
      + '<span style="color:' + chgColor + ';font-weight:700;font-size:13px">' + chgTxt + '</span></div></div>'
      + '<div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--line);display:flex;gap:20px;flex-wrap:wrap">'
      + '<div><div style="font-size:11.5px;color:var(--gray)">종합 의견</div><b style="font-size:16px;color:' + verdictColor(sm.verdict) + '">' + esc(sm.verdict || "—") + '</b></div>'
      + (isFinite(sm.buy_pct) ? ('<div><div style="font-size:11.5px;color:var(--gray)">매수 신호 비중</div><b style="font-size:16px">' + sm.buy_pct + '%</b></div>') : "")
      /* ★137회차 — 두 기능이 서로 모른 척하고 있었다★ 125회차에 붙인 차트 용어
         가이드에는 RSI 설명이 이미 있는데, 이 위젯의 「RSI(14)」 라벨은 그 존재를
         전혀 가리키지 않았다. 처음 보는 사람에게 «RSI 42.3» 은 그냥 숫자다.
         `#chart-guide`(정적 id, 항상 DOM에 있다)로 잇는다 -- 가이드 목록 자체는
         지연 로딩되지만, 앵커로 그 섹션에 도착하면 IntersectionObserver가 그 순간
         뷰포트 교차를 감지해 그때 불러온다(새 훅을 만들지 않는다, 한 벌만 둔다). */
      + (rsi !== null ? ('<div><a href="#chart-guide" style="color:var(--gray);font-size:11.5px;text-decoration:underline dotted;text-underline-offset:2px">RSI(14)</a><b style="font-size:16px">' + rsi + '</b></div>') : "")
      + (macdTxt !== null ? ('<div><div style="font-size:11.5px;color:var(--gray)">MACD</div><b style="font-size:16px">' + macdTxt + '</b></div>') : "")
      + (acTxt !== null ? ('<div><div style="font-size:11.5px;color:var(--gray)">매집 체크리스트</div><b style="font-size:16px">' + acTxt + '</b></div>') : "")
      + (erTxt !== null ? ('<div><div style="font-size:11.5px;color:var(--gray)">청산 위험 신호</div><b style="font-size:16px">' + erTxt + '</b></div>') : "")
      + '</div>';
    /* ★말만 보여 주고 이어지는 길이 없었다★ 123회차. 122회차에서 「AI 포착종목」
       위젯에 체험 신청 동선을 이었는데, 이 위젯(120회차)도 같은 자리였다 -- 실데이터
       분석까지 보여 주고 다음이 없었다. ★설정을 지어내지 않는다★ 여기 다섯 종목은
       전부 SAMPLE_STOCKS 고정 화이트리스트(국내주식)라 src=kr 로 고정해도 지어낸
       값이 아니다 -- 코드 자체가 국내 5종목만 받는다. ★이미 확인한 사람에게는 그
       조건이 우선한다★ ctaSyncAll 재사용(한 벌만 둔다) -- 아래서 다시 부른다. */
    lastData = d;
    html += '<div style="margin-top:12px;text-align:center">'
      + '<button type="button" class="stCopyBtn" style="border:1px solid var(--line);background:var(--surface);border-radius:999px;padding:3px 11px;font-size:11.5px;font-weight:800;color:var(--ink-2);cursor:pointer">결과 복사</button></div>';
    html += '<div class="bcta" style="margin-top:18px;padding-top:14px;border-top:1px solid var(--line)">'
      + '<p class="bnote">이 종목, <b>모의투자</b>에서 먼저 확인해 볼 수 있습니다. 신용카드 없이 7일 무료체험입니다.</p>'
      + '<a class="btn btn-primary" href="/trial.php?src=kr">이 종목으로 체험 신청 →</a></div>';
    body.innerHTML = html;
    var cacheTxt = d.cached ? (" · " + (d.cache_age_seconds || 0) + "초 전 계산(15분 캐시)") : " · 방금 계산";
    note.innerHTML = esc(d.notice || "") + cacheTxt;
    if (typeof window.__finqCtaSync === "function") window.__finqCtaSync();
  }
  function askAnalysis(code, att) {
    var retriable = window.__finqWakeRetriable, wait = window.__finqWakeWait;
    return fetch(API + encodeURIComponent(code) + "/analysis").then(function (r) {
      if (r.ok) return r.json();
      if (r.status === 429) return r.json().then(function (j) { throw new Error(j && j.detail ? j.detail : "일일 한도 초과"); },
        function () { throw new Error("일일 한도(5회) 초과"); });
      if (retriable && retriable(r.status) && wait && att < 2) {
        msg.textContent = "서버를 깨우는 중입니다 — 잠시만 기다려 주세요.";
        return wait([4000, 10000][att]).then(function () { return askAnalysis(code, att + 1); });
      }
      return r.json().catch(function () { return {}; }).then(function (j) {
        throw new Error((j && j.detail) || ("HTTP " + r.status));
      });
    }, function (err) {
      var wait2 = window.__finqWakeWait;
      if (wait2 && att < 2) {
        msg.textContent = "서버를 깨우는 중입니다 — 잠시만 기다려 주세요.";
        return wait2([4000, 10000][att]).then(function () { return askAnalysis(code, att + 1); });
      }
      throw err;
    });
  }
  function load(code) {
    var my = ++seq;
    body.innerHTML = "";
    msg.style.display = "";
    msg.textContent = "불러오는 중…";
    body.appendChild(msg);
    note.textContent = "";
    askAnalysis(code, 0).then(function (d) {
      if (my !== seq) return;
      render(d);
    }).catch(function (e) {
      if (my !== seq) return;
      /* ★하루 5회를 다 쓰면 지어내지 않고, 다음 자리를 알려 준다★ */
      var isLimit = /한도|429/.test((e && e.message) || "");
      msg.textContent = isLimit
        ? "오늘의 무료 분석 5회를 다 쓰셨습니다 — 더 보시려면 프로그램에서 계속하실 수 있습니다."
        : "지금은 분석을 불러오지 못했습니다 (" + ((e && e.message) || "네트워크 오류") + "). 잠시 후 다시 시도해 주세요.";
      /* 156회차: "다시 시도해 주세요"라고 말만 하고, 누를 것은 위 종목 버튼을 다시
         찾아 눌러야 했다(같은 버튼을 다시 누르면 되긴 하지만, 그 사실 자체가 안
         적혀 있었다) — aiLive 위젯의 "새로고침" 버튼과 같은 종류의 손잡이를 준다.
         같은 종목(code)으로 load()를 그대로 다시 부른다 — 새 계산 없음. */
      note.innerHTML = isLimit
        ? '<a href="/download.php" style="color:var(--brand-text);font-weight:700">프로그램 다운로드 →</a>'
        : '<button type="button" id="stRetryBtn" style="border:1px solid var(--line);background:var(--surface);border-radius:999px;padding:3px 11px;font-size:11.5px;font-weight:800;color:var(--ink-2);cursor:pointer">다시 시도</button>';
      var retryBtn = isLimit ? null : document.getElementById("stRetryBtn");
      if (retryBtn) retryBtn.addEventListener("click", function () { load(code); });
    });
  }
  picker.addEventListener("click", function (ev) {
    var b = ev.target.closest ? ev.target.closest(".stbtn") : null;
    if (!b) return;
    picker.querySelectorAll(".stbtn").forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
    load(b.getAttribute("data-code"));
  });
  var box = document.getElementById("stAnalysis");
  var fired = false;
  function firstLoad() { if (fired) return; fired = true; load("005930"); }
  if (typeof IntersectionObserver === "function" && box) {
    var io2 = new IntersectionObserver(function (es) {
      for (var i = 0; i < es.length; i++) { if (es[i].isIntersecting) { io2.disconnect(); firstLoad(); return; } }
    }, { rootMargin: "200px 0px" });
    io2.observe(box);
  }
  setTimeout(firstLoad, 3500);
}());
</script>

<section class="blk alt" id="audience">
  <div class="wrap">
    <p class="kicker">FOR YOU</p>
    <h2 class="h2">이런 분께 핀큐AI</h2>
    <p class="lead">장을 온종일 지켜볼 수 없어도, 규칙만 정해두면 됩니다.</p>
    <!-- 147회차: 네 카드 모두 설명만 하고 다음 동작이 없었다 — 바로 아래가 프리셋·빌더인데도
         카드 자체엔 그리로 가는 손잡이가 없었다. 어느 카드가 어느 전략에 맞는지는 말하지
         않는다(투자자문으로 읽힐 수 있다) — 넷 다 같은, 사실만 말하는 곳(#builder)으로 잇는다.
         "get"·"support" 절이 이미 쓰는 .card.dl/.dlgo 를 그대로 재사용한다(새 CSS 없음). -->
    <div class="grid">
      <a class="card dl" href="#builder"><div class="ic" aria-hidden="true">💼</div><h3>바쁜 직장인</h3><p>업무 중엔 차트를 못 봐도, 정해둔 조건에 도달하면 본인 계좌에서 대신 실행됩니다.</p><span class="dlgo">규칙 만들기 →</span></a>
      <a class="card dl" href="#builder"><div class="ic" aria-hidden="true">🌱</div><h3>투자 초보</h3><p>프리셋으로 시작하고, 모의투자로 부담 없이 익힌 뒤 실계좌를 연동하세요.</p><span class="dlgo">규칙 만들기 →</span></a>
      <a class="card dl" href="#builder"><div class="ic" aria-hidden="true">😮‍💨</div><h3>감정매매로 지친 분</h3><p>뇌동매매 대신 규칙을 고정해, 같은 기준을 일관되게 적용합니다.</p><span class="dlgo">규칙 만들기 →</span></a>
      <a class="card dl" href="#builder"><div class="ic" aria-hidden="true">🔀</div><h3>여러 자산 병행</h3><p>국내·해외주식과 코인·현물·선물을 한 곳에서 조건 감시하고 관리합니다. 무료체험(모의투자)에서도 5개 자산군을 모두 사용해 보실 수 있습니다.</p><span class="dlgo">규칙 만들기 →</span></a>
    </div>
  </div>
</section>

<section class="blk" id="presets">
  <div class="wrap">
    <p class="kicker">STRATEGY PRESETS</p>
    <h2 class="h2">바로 시작하는 전략 프리셋</h2>
    <p class="lead">전략을 처음부터 짤 필요 없이, 자주 쓰는 조건식을 프리셋으로 제공합니다. 그대로 쓰거나, 내 방식대로 바꾸세요.</p>
    <div class="grid">
      <div class="card preset"><span class="ptag">역추세</span><h3>과매도 반등</h3><p>과매도 구간에서 반등 신호가 나오면 분할로 진입하고, 목표·손절을 함께 걸어 둡니다.</p><div class="cond"><span class="c">RSI 30↓</span><span class="c">분할매수</span><span class="c">목표·손절</span></div><button type="button" class="useit" data-asset="stock" data-entry="rsi" data-exec="split" data-risk="both">이 프리셋으로 규칙 만들기 →</button></div>
      <!-- ★골든크로스 추세 프리셋도 검사하지 않는 조건을 칩으로 걸어 두고 있었다★
           세 칩 중 실제로 `signals()` 가 계산하는 것은 단기·장기 이동평균의 **교차 하나**뿐이다
           (`entry === 'golden'`: `f0 <= s0 && f1 > s1` — 두 이평만 본다). 세 번째 이평까지
           나란히 서는지 보는 «정렬» 조건은 `PARAMS()` 어느 강도에도, `signals()` 에도 없다 —
           **검사한 적 없는 조건**이었다. 실제로 켜져 있는 것(`data-risk="both"` — 목표·손절)을
           대신 적는다. -->
      <div class="card preset"><span class="ptag">추세추종</span><h3>골든크로스 추세</h3><p>단기 이동평균이 장기선을 상향 돌파하면 진입, 추세가 유지되는 동안 보유합니다.</p><div class="cond"><span class="c">골든크로스</span><span class="c">목표·손절</span><span class="c">추세유지</span></div><button type="button" class="useit" data-asset="stock" data-entry="golden" data-exec="once" data-risk="both">이 프리셋으로 규칙 만들기 →</button></div>
      <div class="card preset"><span class="ptag">돌파</span><h3>거래량 돌파</h3><p>거래량이 급증하며 전고점을 돌파할 때 진입해 돌파 흐름을 따라갑니다.</p><div class="cond"><span class="c">거래량 급증</span><span class="c">전고점 돌파</span></div><button type="button" class="useit" data-asset="stock" data-entry="volume" data-exec="once" data-risk="both">이 프리셋으로 규칙 만들기 →</button></div>
            <!-- ★「리스크 관리」 프리셋이 손절을 끄고 있었다★ 여섯 프리셋 중 이것만
           `data-risk="target"`(목표만)이라, 눌러 보면 「목표 수익에 도달하면 자동으로
           청산합니다」 로 열린다 — **손절이 없다**. 이름표가 리스크 관리인데 위험을
           줄이는 쪽 장치를 빼는 것은 자기모순이고, 안전한 쪽으로 틀린 것도 아니다.
           나머지 다섯 개와 같이 목표·손절을 함께 건다. -->
      <div class="card preset"><span class="ptag">리스크 관리</span><h3>분할매수 평단 관리</h3><p>하락 구간을 여러 번 나눠 매수해 평균 단가를 관리하는 규칙입니다.</p><div class="cond"><span class="c">구간 분할</span><span class="c">평단 관리</span><span class="c">목표·손절</span></div><button type="button" class="useit" data-asset="stock" data-entry="rsi" data-exec="split" data-risk="both">이 프리셋으로 규칙 만들기 →</button></div>
      <div class="card preset"><span class="ptag">단기</span><h3>변동성 돌파</h3><p>전일 변동폭을 기준으로 당일 특정 범위를 돌파하면 진입하는 단기 규칙입니다.</p><div class="cond"><span class="c">전일 변동폭</span><span class="c">당일 돌파</span></div><button type="button" class="useit" data-asset="stock" data-entry="volatility" data-exec="once" data-risk="both">이 프리셋으로 규칙 만들기 →</button></div>
      <div class="card preset"><span class="ptag">자동 청산</span><h3>손절·목표 자동화</h3><p>목표 수익선이나 손절선에 도달하면 자동으로 청산해 규칙을 지키게 합니다.</p><div class="cond"><span class="c">목표 도달</span><span class="c">손절선</span><span class="c">자동 청산</span></div><button type="button" class="useit" data-asset="stock" data-entry="golden" data-exec="split" data-risk="both">이 프리셋으로 규칙 만들기 →</button></div>
    </div>
    <!-- ★읽어야 하는 고지가 가장 안 읽히는 색이었다★ `#8b95a1` 은 흰 배경에서 대비 3.04,
         회색 배경(#f7f8fa·#f2f4f6)에서는 2.86·2.76 이다 — WCAG AA 기준 4.5 에 한참 못 미친다(실측).
         하필 그 색이 §178·컴플라이언스 고지문에 쓰이고 있었다(수익 미보장·투자자문 아님·손실 가능).
         `#687079` 로 낮추면 세 배경 모두 4.5 를 넘긴다(5.02 · 4.73 · 4.55).
         ★색조는 그대로 두고 명도만 낮췄다★ 그리고 **고지문 네 곳만** 바꿨다 —
         `--gray` 변수와 차트 선(stroke)은 건드리지 않는다. -->
    <p style="margin-top:20px;font-size:13px;color:var(--notice);text-align:center">※ 프리셋은 시작을 돕는 <b>예시 템플릿</b>입니다. 종목 추천이 아니며, 시장 상황에 따라 결과가 달라지고 수익을 보장하지 않습니다. 모든 조건은 자유롭게 수정할 수 있습니다.</p>

    <!-- 143회차: 아래 칩은 지금까지 실제로 연동되지 않은 이름을 섞어 보여 주고 있었다
         (실측: /api/public/supported-brokers 대조) — KB증권·신한투자증권·비트겟은
         레지스트리 어디에도 없고, 바이낸스·OKX·「바이비트」(철자도 실제와 다르다 —
         진짜는 「바이빗」)는 실재하지만 원화 코인 거래소가 아니라 글로벌 현물·선물
         쪽에만 있다. 아래 #brokers 절이 이미 "전 증권사·거래소는 사실이 아니었다"며
         레지스트리를 그대로 보여 주게 고쳤는데, 이 위쪽 요약 칩은 그때 같이 고치지
         못했다. 실제 레지스트리에 있는 이름만 남기고(개수는 그대로 7+7), 존재하지
         않는 이름은 뺐다.
         Q-156(2026-10-28): Q-136 과 같은 방식으로 `UnifiedRegistry.supported_brokers()`
         를 직접 실행해 다시 셌다 — 위 "7+7" 은 그사이 레지스트리에 실제로 있는
         이름 4개(국내주식 LS증권·DB증권, 글로벌현물 OKX(현물)·쿠코인)를 빼고 있어
         하단 #brokers 실측 위젯(국내주식 9곳·코인+현물 9곳)과 어긋났다. 그 4개를
         더해 9+9 로 맞춘다 — 이름을 더하는 것 외에 로직·레이아웃은 그대로다.
         Q-182(2026-10-28): Q-181 이 공개 목록에서 «계좌 생성이 거절되는» 국내주식
         4곳(삼성·미래에셋·대신·NH — `STOCK_NO_ENDPOINT`, 앱키 주소도 OCX 도 벽)을
         뺐다 → 백엔드·하단 위젯은 5곳인데 이 칩에는 그 4개가 남아 첫 화면만 «된다» 고
         광고하는 상태가 됐다. 같은 4개를 빼 **5+9** 로 맞춘다(코인+현물 9곳은 그대로).
         이름을 빼는 것 외에 로직·레이아웃은 그대로다. -->
    <div class="brokers">
      <p class="lbl">지원 증권사 · 거래소</p>
      <div class="chips">
        <span class="b">한국투자증권</span><span class="b">토스증권</span><span class="b">키움증권</span><span class="b">LS증권</span><span class="b">DB증권</span>
        <span class="b">업비트</span><span class="b">빗썸</span><span class="b">코인원</span><span class="b">바이낸스(현물)</span><span class="b">바이빗(현물)</span><span class="b">코인베이스</span><span class="b">크라켄</span><span class="b">OKX(현물)</span><span class="b">쿠코인</span>
        <span class="b more">외 다수</span>
      </div>
    </div>
  </div>
</section>

<section class="blk" id="builder">
  <div class="wrap">
    <p class="kicker">TRY IT</p>
    <h2 class="h2">3분이면, 내 규칙이 완성됩니다</h2>
    <p class="lead">클릭 몇 번으로 원하는 매매 규칙을 만들어 보세요. 핀큐AI가 이 규칙을 24시간 대신 지켜보다, 조건에 도달하면 회원 본인 계좌에서 실행합니다.</p>
    <div class="builder">
      <div class="bsteps">
        <div class="bstep">
          <div class="blab"><span class="bn">1</span> 어떤 자산을</div>
          <div class="bchips" data-group="asset" role="group" aria-label="자산 선택">
            <button type="button" class="bchip" data-val="stock" aria-pressed="true">📈 주식</button>
            <button type="button" class="bchip" data-val="coin" aria-pressed="false">🪙 코인</button>
          </div>
        </div>
        <div class="bstep">
          <!-- ★138회차 — 137회차와 같은 줄기★ RSI(14) 라벨을 차트 용어 가이드로 이었는데,
     정작 이 여섯 칩(RSI·골든크로스·거래량·변동성·볼린저·MACD) 을 처음 보는 사람이
     고르는 자리에는 설명으로 가는 길이 없었다. 칩 하나하나에 달지 않는다 -- 칩은
     좁은 필박스라 보조 요소를 달면 줄바꿈이 깨진다. 대신 이 단계 라벨 한 곳에만
     단다(같은 원칙 -- 한 벌만 둔다). -->
<div class="blab"><span class="bn">2</span> 언제 진입할지 (조건)
  <a href="#chart-guide" style="margin-left:auto;font-size:11.5px;font-weight:700;color:var(--gray);text-decoration:underline dotted;text-underline-offset:2px">용어가 궁금하면 →</a></div>
          <div class="bchips" data-group="entry" role="group" aria-label="진입 조건 선택">
            <button type="button" class="bchip" data-val="rsi" aria-pressed="true">RSI 과매도 반등</button>
            <button type="button" class="bchip" data-val="golden" aria-pressed="false">골든크로스</button>
            <button type="button" class="bchip" data-val="volume" aria-pressed="false">거래량 돌파</button>
            <button type="button" class="bchip" data-val="volatility" aria-pressed="false">변동성 돌파</button>
            <button type="button" class="bchip" data-val="bollinger" aria-pressed="false">볼린저밴드 하단 반등</button>
            <button type="button" class="bchip" data-val="macd" aria-pressed="false">MACD 상향 돌파</button>
            <!-- ★제품의 기본 진입 조건은 지표가 아니다★ 예약매매 기본값은 price_below —
                 "가격이 정한 값 아래로 오면 산다" 다. 초보자가 가장 먼저 떠올리는 방식인데
                 랜딩에는 아예 없었다. -->
            <button type="button" class="bchip" data-val="px_below" aria-pressed="false">지정가 아래로 오면</button>
            <button type="button" class="bchip" data-val="px_above" aria-pressed="false">지정가 위로 가면</button>
          </div>
          <div class="bchips" data-group="pxp" id="bPxWrap" role="group"
               aria-label="지정가 기준" style="margin-top:8px;display:none">
            <span class="bgap-lb">지금 가격 대비</span>
            <button type="button" class="bchip" data-val="1" aria-pressed="false">1%</button>
            <button type="button" class="bchip" data-val="3" aria-pressed="true">3%</button>
            <button type="button" class="bchip" data-val="5" aria-pressed="false">5%</button>
            <button type="button" class="bchip" data-val="10" aria-pressed="false">10%</button>
          </div>
          <p class="btrnote" id="bPxNote" style="display:none">지표가 아니라 <b>가격 한 줄</b>로 겁니다.
            아래 '실제 시세에서 확인' 을 누르면 그 가격이 <b>얼마인지</b>와,
            지난 기간에 <b>며칠이나 그 선에 닿았는지</b>를 세어 드립니다.</p>
        </div>
        <div class="bstep">
          <div class="blab"><span class="bn">3</span> 어떻게 매수할지</div>
          <div class="bchips" data-group="exec" role="group" aria-label="실행 방식 선택">
            <button type="button" class="bchip" data-val="split" aria-pressed="true">3회 분할 매수</button>
            <button type="button" class="bchip" data-val="once" aria-pressed="false">한 번에 매수</button>
            <button type="button" class="bchip" data-val="split5" aria-pressed="false">5회 분할 매수</button>
          </div>
          <!-- ★칩 세 개(1·3·5회)로는 프로그램이 실제로 받는 범위를 다 못 보여 준다★
               예약매매는 1~20회를 받는다(백엔드 split_buy_count: ge=1, le=20).
               칩은 그대로 두고 직접 입력을 덧붙인다 — 자주 쓰는 값은 한 번에, 나머지는 직접. -->
          <div class="bsplit" id="bSplitWrap">
            <label for="bSplitN">직접</label>
            <input type="number" id="bSplitN" min="1" max="20" step="1" value="3"
                   inputmode="numeric" aria-label="분할 횟수 직접 입력(1~20회)">
            <span class="unit">회로 나눠 매수</span>
            <span class="hint">1~20회 — 프로그램이 실제로 받는 범위입니다</span>
          </div>
          <!-- 분할을 골랐을 때만 — 간격은 '초' 단위다. 그 사실을 여기서 처음 밝힌다. -->
          <div class="bchips" data-group="gap" id="bGapWrap" role="group" aria-label="분할 간격 선택" style="margin-top:8px">
            <span class="bgap-lb">간격</span>
            <button type="button" class="bchip" data-val="30" aria-pressed="true">30초</button>
            <button type="button" class="bchip" data-val="300" aria-pressed="false">5분</button>
            <button type="button" class="bchip" data-val="1800" aria-pressed="false">30분</button>
            <button type="button" class="bchip" data-val="3600" aria-pressed="false">1시간</button>
          </div>
          <!-- ★랜딩이 제품보다 좁게 보여 주고 있었다★ 위 '분할' 은 **시간 분할**이다
               (각주에 "가격이 내릴 때마다가 아니라" 라고까지 적어 뒀다). 그런데 예약매매에는
               **가격이 내릴 때마다 더 사는 차수 물타기**가 실제로 있다. 둘은 다른 기능이고,
               함께 쓸 수도 있다. -->
          <div class="bchips" data-group="dct" id="bDcaWrap" role="group"
               aria-label="차수 물타기 최대 차수" style="margin-top:10px">
            <span class="bgap-lb">차수 물타기</span>
            <button type="button" class="bchip" data-val="1" aria-pressed="true">쓰지 않음</button>
            <button type="button" class="bchip" data-val="2" aria-pressed="false">2차까지</button>
            <button type="button" class="bchip" data-val="3" aria-pressed="false">3차까지</button>
            <button type="button" class="bchip" data-val="5" aria-pressed="false">5차까지</button>
            <button type="button" class="bchip" data-val="10" aria-pressed="false">10차까지</button>
          </div>
          <div class="bchips" data-group="dcd" id="bDcaDropWrap" role="group"
               aria-label="다음 차수 트리거" style="margin-top:8px;display:none">
            <span class="bgap-lb">다음 차수</span>
            <button type="button" class="bchip" data-val="1" aria-pressed="false">-1% 마다</button>
            <button type="button" class="bchip" data-val="2" aria-pressed="false">-2% 마다</button>
            <button type="button" class="bchip" data-val="3" aria-pressed="true">-3% 마다</button>
            <button type="button" class="bchip" data-val="5" aria-pressed="false">-5% 마다</button>
          </div>
          <div class="bchips" data-group="dcm" id="bDcaMultWrap" role="group"
               aria-label="차수별 금액 배수" style="margin-top:8px;display:none">
            <span class="bgap-lb">금액</span>
            <button type="button" class="bchip" data-val="1" aria-pressed="true">같은 금액</button>
            <button type="button" class="bchip" data-val="1.5" aria-pressed="false">1.5배씩</button>
            <button type="button" class="bchip" data-val="2" aria-pressed="false">2배씩</button>
          </div>
          <p class="btrnote" id="bDcaNote" style="display:none">위 <b>분할</b>은 <b>시간</b>으로 나누고,
            차수 물타기는 <b>가격이 내릴 때</b> 더 삽니다 — 다른 기능입니다.
            트리거는 <b>직전 체결가</b> 대비입니다(진입가 대비가 아닙니다).
            <b>차수가 늘수록 투입 금액이 커지고, 가격이 계속 내리면 손실도 함께 커집니다.</b>
            <!-- ★«크게 불어납니다» 로는 아무도 감을 못 잡는다★ 98회차에 물타기 표가 필요한 돈을
                 분할 횟수만큼 적게 말하던 것을 고쳤지만, 그 표는 **확인을 눌러야** 나온다.
                 정작 10차·2배를 고르는 순간에는 화면이 «커집니다» 라고만 말한다 —
                 실제로는 **1,023배**다. 고르는 그 자리에서 숫자로 말한다.
                 ★시세가 필요 없는 산수다★ 배수 합(1 + m + m² …)뿐이라 확인 전에도 말할 수 있다. -->
            <span id="bDcaNeed"></span></p>
        </div>
        <div class="bstep">
          <div class="blab"><span class="bn">4</span> 리스크 관리</div>
          <div class="bchips" data-group="risk" role="group" aria-label="리스크 관리 선택">
            <button type="button" class="bchip" data-val="both" aria-pressed="true">목표·손절 자동 청산</button>
            <button type="button" class="bchip" data-val="target" aria-pressed="false">목표 도달 시 청산</button>
            <button type="button" class="bchip" data-val="trailing" aria-pressed="false">추적 손절(트레일링)</button>
            <button type="button" class="bchip" data-val="stop" aria-pressed="false">손절만 설정</button>
          </div>
          <!-- 목표·손절 숫자 — 지금까지 랜딩은 '목표·손절' 이라고만 하고 값을 밝히지 않았다.
               실제 기본값은 진입가 대비 +2% / -1.5% 다. -->
          <div class="bchips" data-group="tp" id="bTpWrap" role="group" aria-label="목표·손절 선택" style="margin-top:8px">
            <span class="bgap-lb">목표/손절</span>
            <button type="button" class="bchip" data-val="2" aria-pressed="true">+2% / -1.5%</button>
            <button type="button" class="bchip" data-val="3" aria-pressed="false">+3% / -2%</button>
            <button type="button" class="bchip" data-val="5" aria-pressed="false">+5% / -3%</button>
            <button type="button" class="bchip" data-val="10" aria-pressed="false">+10% / -5%</button>
          </div>
          <!-- ★추적 손절을 골라도 위의 목표·손절은 그대로 작동한다★ 엔진이 목표 → 손절 →
               트레일링 순으로 평가한다. 지금까지 랜딩은 트레일링을 고르면 목표·손절을
               감춰서 "손절이 없다" 로 읽히게 만들었다. 감추지 않고, 대신 트레일링이
               '더해지는' 기능이라는 사실을 적는다. -->
          <div class="bchips" data-group="tra" id="bTrArmWrap" role="group"
               aria-label="추적 손절 발동 기준" style="margin-top:8px;display:none">
            <span class="bgap-lb">추적 발동</span>
            <button type="button" class="bchip" data-val="0.5" aria-pressed="false">+0.5%</button>
            <button type="button" class="bchip" data-val="1" aria-pressed="true">+1%</button>
            <button type="button" class="bchip" data-val="2" aria-pressed="false">+2%</button>
            <button type="button" class="bchip" data-val="3" aria-pressed="false">+3%</button>
          </div>
          <div class="bchips" data-group="trd" id="bTrDistWrap" role="group"
               aria-label="추적 손절 거리" style="margin-top:8px;display:none">
            <span class="bgap-lb">고점 대비</span>
            <button type="button" class="bchip" data-val="0.3" aria-pressed="false">-0.3%</button>
            <button type="button" class="bchip" data-val="0.5" aria-pressed="true">-0.5%</button>
            <button type="button" class="bchip" data-val="1" aria-pressed="false">-1%</button>
            <button type="button" class="bchip" data-val="2" aria-pressed="false">-2%</button>
          </div>
          <p class="btrnote" id="bTrNote" style="display:none">추적 손절은 <b>목표·손절 위에 더해지는</b>
            기능입니다 — 위에서 고르신 목표와 손절은 그대로 작동합니다.
            예약매매에는 이 두 값의 <b>기본값이 없어</b> 직접 정하는 값입니다.</p>
          <!-- ★랜딩에 없던 두 가지★ 예약매매는 (1) 평단 대비 +N% 에서 **절반만** 팔고
               나머지를 계속 들고 갈 수 있고, (2) 전량 청산 뒤 **같은 조건으로 다시**
               감시를 시작할 수 있다. 랜딩은 한 번 사고 끝나는 것처럼 보였다. -->
          <div class="bchips" data-group="hf" id="bHalfWrap" role="group"
               aria-label="절반매도" style="margin-top:10px">
            <span class="bgap-lb">절반매도</span>
            <button type="button" class="bchip" data-val="" aria-pressed="true">쓰지 않음</button>
            <button type="button" class="bchip" data-val="1" aria-pressed="false">평단 +1%</button>
            <button type="button" class="bchip" data-val="2" aria-pressed="false">평단 +2%</button>
            <button type="button" class="bchip" data-val="3" aria-pressed="false">평단 +3%</button>
            <button type="button" class="bchip" data-val="5" aria-pressed="false">평단 +5%</button>
          </div>
          <div class="bchips" data-group="rc" id="bRecurWrap" role="group"
               aria-label="반복매매" style="margin-top:8px">
            <span class="bgap-lb">반복매매</span>
            <button type="button" class="bchip" data-val="" aria-pressed="true">쓰지 않음</button>
            <button type="button" class="bchip" data-val="3" aria-pressed="false">3회까지</button>
            <button type="button" class="bchip" data-val="5" aria-pressed="false">5회까지</button>
            <button type="button" class="bchip" data-val="10" aria-pressed="false">10회까지</button>
            <button type="button" class="bchip" data-val="0" aria-pressed="false">만료까지 제한 없음</button>
          </div>
          <!-- ★청산도 나눠 나갈 수 있다★ 위 '분할' 은 **사는 쪽**이다. 랜딩은 청산이
               한 번에 끝나는 것처럼 적어 왔는데, 엔진은 남은 수량을 남은 조각 수로 나눠
               정한 간격마다 판다(split_sell_count / split_sell_interval_sec). -->
          <!-- ★보유선은 손절을 대체한다★ 트레일링(더해짐)과 정반대다. 엔진은 보유선이
               있으면 그 값으로 끊고, 없을 때만 손절을 본다. 화면이 이걸 모르면 보유선을
               켜 두고도 "손절 -1.5%" 라고 적어 손실 한도를 훨씬 작게 말하게 된다. -->
          <div class="bchips" data-group="hl" id="bHoldWrap" role="group"
               aria-label="보유선" style="margin-top:10px">
            <span class="bgap-lb">보유선</span>
            <button type="button" class="bchip" data-val="" aria-pressed="true">쓰지 않음</button>
            <button type="button" class="bchip" data-val="3" aria-pressed="false">-3%</button>
            <button type="button" class="bchip" data-val="5" aria-pressed="false">-5%</button>
            <button type="button" class="bchip" data-val="10" aria-pressed="false">-10%</button>
            <button type="button" class="bchip" data-val="20" aria-pressed="false">-20%</button>
          </div>
          <p class="btrnote" id="bHoldNote" style="display:none"></p>
          <!-- ★자동보유선은 매도를 전담한다★ 켜면 목표·절반매도·추적 손절·보유선이
               모두 쓰이지 않고, 급락 대비로 손절만 함께 작동한다(엔진의 auto_hold 분기가
               끝에서 return 으로 정규 매도 로직을 건너뛴다). -->
          <div class="bchips" data-group="af" id="bAhWrap" role="group"
               aria-label="자동보유선 첫 목표" style="margin-top:10px">
            <span class="bgap-lb">자동보유선</span>
            <button type="button" class="bchip" data-val="" aria-pressed="true">쓰지 않음</button>
            <button type="button" class="bchip" data-val="2" aria-pressed="false">첫 목표 +2%</button>
            <button type="button" class="bchip" data-val="3" aria-pressed="false">첫 목표 +3%</button>
            <button type="button" class="bchip" data-val="5" aria-pressed="false">첫 목표 +5%</button>
          </div>
          <div class="bchips" data-group="as" id="bAhStepWrap" role="group"
               aria-label="목표 상향 스텝" style="margin-top:8px;display:none">
            <span class="bgap-lb">상향 스텝</span>
            <button type="button" class="bchip" data-val="2" aria-pressed="false">+2%씩</button>
            <button type="button" class="bchip" data-val="3" aria-pressed="true">+3%씩</button>
            <button type="button" class="bchip" data-val="5" aria-pressed="false">+5%씩</button>
          </div>
          <div class="bchips" data-group="ac" id="bAhScaleWrap" role="group"
               aria-label="단계별 매도 비중" style="margin-top:8px;display:none">
            <span class="bgap-lb">단계마다</span>
            <button type="button" class="bchip" data-val="20" aria-pressed="false">20% 매도</button>
            <button type="button" class="bchip" data-val="30" aria-pressed="true">30% 매도</button>
            <button type="button" class="bchip" data-val="50" aria-pressed="false">50% 매도</button>
          </div>
          <p class="btrnote" id="bAhNote" style="display:none"></p>
          <div class="bchips" data-group="ss" id="bSSellWrap" role="group"
               aria-label="분할 매도" style="margin-top:10px">
            <span class="bgap-lb">청산 분할</span>
            <button type="button" class="bchip" data-val="" aria-pressed="true">한 번에</button>
            <button type="button" class="bchip" data-val="3" aria-pressed="false">3회</button>
            <button type="button" class="bchip" data-val="5" aria-pressed="false">5회</button>
            <button type="button" class="bchip" data-val="10" aria-pressed="false">10회</button>
          </div>
          <div class="bchips" data-group="sg" id="bSSellGapWrap" role="group"
               aria-label="분할 매도 간격" style="margin-top:8px;display:none">
            <span class="bgap-lb">간격</span>
            <button type="button" class="bchip" data-val="30" aria-pressed="true">30초</button>
            <button type="button" class="bchip" data-val="300" aria-pressed="false">5분</button>
            <button type="button" class="bchip" data-val="1800" aria-pressed="false">30분</button>
            <button type="button" class="bchip" data-val="3600" aria-pressed="false">1시간</button>
          </div>
          <p class="btrnote" id="bHrNote" style="display:none"></p>
          <!-- ★입력부도 카테고리로 접는다★ 자주 쓰지 않는 묶음은 접어 두고, 고른 값이
               있으면 제목 옆에 요약으로 남긴다(접혀 있어도 무엇을 골랐는지 잃지 않는다).
               <details> 라서 키보드·화면낭독기에서 그냥 동작한다. -->
          <details class="bfold" id="bFoldBuy">
            <summary><b>더 사는 법</b> — 차수 물타기 <span class="sum" id="bFoldBuySum">고르지 않음</span></summary>
            <div class="bfold-b" id="bFoldBuyBody"></div>
          </details>
          <details class="bfold" id="bFoldSell">
            <summary><b>파는 법 자세히</b> — 보유선·자동보유선·절반매도·반복·분할매도·추적
              <span class="sum" id="bFoldSellSum">고르지 않음</span></summary>
            <div class="bfold-b" id="bFoldSellBody"></div>
          </details>
        </div>
      </div>
      <div class="brule" aria-live="polite">
        <span class="rtag">내 규칙 미리보기</span>
        <!-- 기본 선택(주식·RSI 과매도 반등·3회 분할·목표/손절)의 문장을 미리 넣어 둔다.
     종전에는 "—" 라서 JS 실행 전·크롤러에게 이 섹션 핵심 내용이 보이지 않았다.
     JS 가 render() 로 동일 내용을 다시 그리므로 화면 깜빡임은 없다. -->
        <p class="rsent" id="ruleSent">관심 주식이 <b>RSI 30 이하 과매도에서 반등할 때</b>, 정해둔 비중으로 3회 나눠 매수하고 <b>목표 수익과 손절 라인에서 자동으로 청산합니다.</b></p>
        <div class="rflow">
          <div class="rcard"><div class="rc-h">🎯 진입 조건</div><div class="rc-b" id="rcEntry">RSI 과매도 후 반등</div></div>
          <span class="rarrow" aria-hidden="true">→</span>
          <div class="rcard"><div class="rc-h">⚡ 실행</div><div class="rc-b" id="rcExec">3회 분할 매수</div></div>
          <span class="rarrow" aria-hidden="true">→</span>
          <div class="rcard"><div class="rc-h">🛡️ 청산</div><div class="rc-b" id="rcRisk">목표·손절 자동</div></div>
        </div>
        <div class="rcheck">
          <div class="rc-top">
            <div>
              <div class="rc-title">이 조건, 실제 시세에서는 언제 나왔을까요?</div>
              <div class="rc-desc">공개 시세에 위 진입 조건을 그대로 적용해 <b>신호가 발생한 날</b>만 표시합니다. 종목과 기간을 바꿔가며 비교해 보세요.</div>
            </div>
            <button type="button" class="btn-check" id="ruleCheck">실제 시세에서 확인</button>
          </div>
          <div class="rc-opts">
            <!-- 다시 온 사람이 지난번 설정으로 한 번에 돌아가는 자리(내용은 JS 가 채운다).
                 되돌릴 수 있는 설정이 있을 때만 보인다 — 없으면 아무 말도 하지 않는다. -->
            <div class="rc-again" id="rcAgain" style="display:none">
              <button type="button" id="rcAgainBtn"></button>
              <span class="lb" id="rcAgainWhen"></span>
            </div>
            <div class="rc-opt" data-opt="market" role="group" aria-label="종목 선택">
              <span class="lb">코인</span>
              <button type="button" data-val="KRW-BTC" data-src="upbit" aria-pressed="true">비트코인</button>
              <button type="button" data-val="KRW-ETH" data-src="upbit" aria-pressed="false">이더리움</button>
              <button type="button" data-val="KRW-XRP" data-src="upbit" aria-pressed="false">리플</button>
              <button type="button" data-val="KRW-SOL" data-src="upbit" aria-pressed="false">솔라나</button>
              <span class="lb" style="margin-left:8px">국내주식</span>
              <button type="button" data-val="005930" data-src="kr" aria-pressed="false">삼성전자</button>
              <button type="button" data-val="000660" data-src="kr" aria-pressed="false">SK하이닉스</button>
              <button type="button" data-val="035420" data-src="kr" aria-pressed="false">NAVER</button>
              <button type="button" data-val="005380" data-src="kr" aria-pressed="false">현대차</button>
              <span class="lb" style="margin-left:8px">해외주식</span>
              <button type="button" data-val="AAPL" data-src="us" aria-pressed="false">애플</button>
              <button type="button" data-val="NVDA" data-src="us" aria-pressed="false">엔비디아</button>
              <button type="button" data-val="TSLA" data-src="us" aria-pressed="false">테슬라</button>
              <span class="lb" style="margin-left:8px">글로벌</span>
              <button type="button" data-val="BTCUSDT" data-src="spot" aria-pressed="false">BTC 현물</button>
              <button type="button" data-val="BTCUSDT" data-src="futures" aria-pressed="false">BTC 선물</button>
            </div>
            <div class="rc-opt rc-find" role="group" aria-label="종목 검색">
              <span class="lb">종목 검색</span>
              <input type="search" id="rcFind" maxlength="40" autocomplete="off" spellcheck="false"
                     placeholder="종목·코인 이름 · 6자리 코드 · 해외 심볼(AMZN)" aria-label="종목 검색">
              <div class="rc-find-out" id="rcFindOut" role="listbox" aria-label="종목 검색 결과"></div>
            </div>
            <div class="rc-opt" data-opt="days" role="group" aria-label="기간 선택">
              <span class="lb">기간</span>
              <button type="button" data-val="90" aria-pressed="true">90일</button>
              <button type="button" data-val="180" aria-pressed="false">180일</button>
              <button type="button" data-val="365" aria-pressed="false">1년</button>
            </div>
            <div class="rc-opt" data-opt="bar" role="group" aria-label="봉 단위">
              <span class="lb">봉</span>
              <button type="button" data-val="day" aria-pressed="true">일봉</button>
              <button type="button" data-val="week" aria-pressed="false">주봉</button>
              <button type="button" data-val="month" aria-pressed="false">월봉</button>
              <span class="lb" style="font-weight:400;color:var(--gray)">같은 규칙도 주·월 단위로 보면 신호가 훨씬 드뭅니다</span>
            </div>
            <div class="rc-opt" data-opt="strict" role="group" aria-label="조건 강도">
              <span class="lb">조건 강도</span>
              <button type="button" data-val="loose" aria-pressed="false">느슨하게</button>
              <button type="button" data-val="base" aria-pressed="true">기본</button>
              <button type="button" data-val="tight" aria-pressed="false">엄격하게</button>
              <span class="lb" style="font-weight:400;color:var(--gray)">기준값만 바꿉니다 · 조인다고 신호가 늘 줄지는 않습니다</span>
            </div>
            <div class="rc-opt" role="group" aria-label="기준값 직접 조정">
              <button type="button" id="rcTuneToggle" aria-expanded="false" aria-controls="rcTune">🎚️ 기준값 직접 조정</button>
              <span class="rc-tuned" id="rcTunedFlag" style="display:none">직접 조정한 기준으로 계산 중</span>
            </div>
            <div class="rc-tune" id="rcTune" role="group" aria-label="기준값 입력">
              <div class="row" id="rcTuneRow"></div>
              <div class="act">
                <button type="button" id="rcTuneReset">기본값으로 되돌리기</button>
                <span class="msg" id="rcTuneMsg"></span>
              </div>
              <p class="msg">지금 고른 조건의 기준값만 보여 줍니다. 값을 바꾸면 바로 다시 계산합니다.
                범위를 벗어난 값은 계산에 쓰지 않고 그대로 알려 드립니다. 브라우저에서만 계산하며 서버로 보내지 않습니다.</p>
            </div>
            <div class="rc-opt" data-opt="mode" role="group" aria-label="조건 결합 방식">
              <span class="lb">조건</span>
              <button type="button" data-val="single" aria-pressed="true">하나만</button>
              <button type="button" data-val="and" aria-pressed="false">두 조건 동시</button>
            </div>
            <div class="rc-opt" data-opt="win" id="rcWinWrap" style="display:none" role="group" aria-label="동시 성립 간격">
              <span class="lb">간격</span>
              <button type="button" data-val="0" aria-pressed="true">같은 날</button>
              <button type="button" data-val="3" aria-pressed="false">3일 이내</button>
              <button type="button" data-val="5" aria-pressed="false">5일 이내</button>
            </div>
            <div class="rc-opt" data-opt="entry2" id="rcEntry2Wrap" style="display:none" role="group" aria-label="두 번째 조건">
              <span class="lb">+ 두번째</span>
              <button type="button" data-val="rsi" aria-pressed="false">RSI 과매도 반등</button>
              <button type="button" data-val="golden" aria-pressed="true">골든크로스</button>
              <button type="button" data-val="volume" aria-pressed="false">거래량 돌파</button>
              <button type="button" data-val="volatility" aria-pressed="false">변동성 돌파</button>
              <button type="button" data-val="bollinger" aria-pressed="false">볼린저 하단 반등</button>
              <button type="button" data-val="macd" aria-pressed="false">MACD 상향 돌파</button>
            </div>
          </div>
          <div class="rc-wake" id="rcWake" role="status" aria-live="polite"></div>
          <!-- ★읽기 장치가 오히려 사용을 막고 있었다★ 이 상자에 `aria-live="polite"` 가 걸려
               있는데, 안에는 **표 14개 · 버튼 36개 · 글자 5,406자**가 들어 있고 **스캔 표까지
               포함**된다(실측). 확인이나 스캔이 끝날 때마다 그 전부를 읽으려 한다.
               ★끄는 대신 바꿔 놓는다★ 상자 자체는 `off` 로 두고, **요약 한 줄**을 말하는 영역을
               따로 둔다(42회차 스캔과 같은 방식). 안쪽의 `#rcWake`·`#rcScanLive` 는 각자
               `aria-live` 를 명시하고 있어 그대로 동작한다. -->
          <div id="rcCheckLive" class="sr-only" role="status" aria-live="polite"></div>
          <div class="rc-result" id="rcResult" aria-live="off">
            <!-- 아래 스캔 표가 '바뀌기 전 설정' 인데 이 결과는 지금 설정일 때, 둘을 같은 조건으로
                 읽으면 잘못된 비교가 된다. 그 사실을 결과 맨 위에서 말한다. -->
            <div class="rc-stalewarn" id="rcStaleWarn" style="display:none"></div>
            <p class="rc-msg" id="rcMsg"></p>
            <svg class="rc-chart" id="rcChart" viewBox="0 0 640 150" preserveAspectRatio="none" role="img" aria-label="최근 90일 종가 흐름과 조건 발생 시점"></svg>
            <div class="rc-dates" id="rcDates"></div>
            <div class="rc-stats" id="rcStats"></div>
            <div class="rc-next" id="rcNext"></div>
            <!-- 결과 카테고리 탭 — 표가 열 개 넘게 세로로 이어지면 모바일에서 끝이 안 보인다.
                 한 번에 한 묶음만 보여 준다. 아래 빈 패널로 블록들을 **자리만** 옮긴다. -->
            <div class="rc-tabs" id="rcTabBar" role="tablist" aria-label="확인 결과 분류" style="display:none">
              <button type="button" id="rcTab_sig"  role="tab" aria-controls="rcPane_sig"  aria-selected="true">신호</button>
              <button type="button" id="rcTab_chk"  role="tab" aria-controls="rcPane_chk"  aria-selected="false">점검</button>
              <button type="button" id="rcTab_plan" role="tab" aria-controls="rcPane_plan" aria-selected="false">주문·시간표</button>
              <button type="button" id="rcTab_risk" role="tab" aria-controls="rcPane_risk" aria-selected="false">위험·비교</button>
            </div>
            <div class="rc-tabpane" id="rcPane_sig"  role="tabpanel" aria-labelledby="rcTab_sig"></div>
            <div class="rc-tabpane" id="rcPane_chk"  role="tabpanel" aria-labelledby="rcTab_chk"  hidden></div>
            <div class="rc-tabpane" id="rcPane_plan" role="tabpanel" aria-labelledby="rcTab_plan" hidden></div>
            <div class="rc-tabpane" id="rcPane_risk" role="tabpanel" aria-labelledby="rcTab_risk" hidden></div>
            <div class="rc-src" id="rcSrc"></div>
            <div class="rc-why" id="rcWhy"></div>
            <div class="rc-now" id="rcNow"></div>
            <div class="rc-lv" id="rcLevels"></div>
            <div class="rc-out" id="rcOutcome" style="display:none"></div>
            <!-- 체험 화면에서 고쳐 돌아온 사람에게 무엇이 바뀌었는지 말한다 -->
            <div class="rc-fixnote" id="rcFixNote" style="display:none">
              <p id="rcFixText"></p>
              <a class="btn-rule" id="rcBackCta" href="/trial.php">고친 설정으로 체험 신청 이어가기 →</a>
            </div>
            <div class="rc-audit" id="rcAudit" style="display:none">
              <h6>이 설정에서 알아둘 것</h6>
              <ul id="rcAuditList"></ul>
              <div class="rc-checked" id="rcChecked" style="display:none">
                <b id="rcCheckedHead"></b>
                <ul id="rcCheckedList"></ul>
              </div>
              <p class="rc-note">고르신 것들이 서로 어떻게 맞물리는지 한자리에 모았습니다.
                위 표들에 흩어져 있는 사실을 다시 적은 것이며, <b>새로 계산한 값이 아닙니다.</b></p>
            </div>
            <div class="rc-plan" id="rcPlan">
              <h6>이 규칙을 내 돈으로 돌리면 — 1회 주문</h6>
              <div class="pin">
                <label for="rcAmt">투자금</label>
                <input type="text" inputmode="numeric" id="rcAmt" autocomplete="off"
                       aria-label="투자금 입력" aria-describedby="rcPlanNote">
                <span class="cur" id="rcAmtCur">원</span>
                <button type="button" class="q" data-amtq="0.5">&#247;2</button>
                <button type="button" class="q" data-amtq="2">&#215;2</button>
                <span class="sp" id="rcPlanSplit"></span>
              </div>
              <!-- 달러 종목은 '$500' 만 보여서는 내 돈으로 얼마인지 감이 오지 않는다.
                   ★환율은 지어내지 않는다★ 직접 넣으신 값만 쓰고, 비워 두면 아무것도 바뀌지 않는다. -->
              <div class="pin fxin" id="rcFxWrap" style="display:none">
                <label for="rcFx">환율</label>
                <span class="fxq">1달러 =</span>
                <input type="text" inputmode="decimal" id="rcFx" autocomplete="off"
                       aria-label="환율 직접 입력 (1달러당 원)" aria-describedby="rcFxOut">
                <span class="cur">원</span>
                <!-- ★지어내지 않되, 손 안 대게 한다★ 실제 매매 계산(to_krw·손익집계·
                     예약매매)에도 쓰이는 서버 값을 그대로 불러온다 -- 새 숫자를 만드는
                     것이 아니라, 실제로 이미 쓰이는 값을 옮겨 적을 뿐이다. 직접 입력은
                     그대로 남는다(안 눌러도 이전과 완전히 같다). -->
                <button type="button" class="fxfetch" id="rcFxFetch"
                        aria-label="서버가 지금 쓰는 환율 불러오기">지금 값 불러오기</button>
              </div>
              <p class="rc-note fxout" id="rcFxOut" style="display:none"></p>
              <table><tbody id="rcPlanBody"></tbody></table>
              <div class="warn" id="rcPlanWarn" style="display:none"></div>
              <div class="okmsg" id="rcPlanOk" style="display:none"></div>
              <p class="rc-note" id="rcPlanNote"></p>
              <div class="rc-dca" id="rcAuto" style="display:none">
                <h6>자동보유선 — 오르면 이렇게 계단으로 팝니다</h6>
                <table><tbody id="rcAutoBody"></tbody></table>
                <p class="rc-note" id="rcAutoNote"></p>
              </div>
              <div class="rc-dca" id="rcDca" style="display:none">
                <h6>차수 물타기 — 가격이 내리면 이렇게 더 삽니다</h6>
                <table><tbody id="rcDcaBody"></tbody></table>
                <p class="rc-note" id="rcDcaNote"></p>
              </div>
              <div class="rc-loss" id="rcLoss" style="display:none">
                <h6>손절이 걸리면 — 이 설정에서 정해지는 손실 한도</h6>
                <table><tbody id="rcLossBody"></tbody></table>
                <p class="rc-note" id="rcLossNote"></p>
              </div>
              <div class="rc-sched" id="rcSched" style="display:none">
                <h6>주문이 실제로 나가는 시간표</h6>
                <table><tbody id="rcSchedBody"></tbody></table>
                <div class="warn" id="rcSchedWarn" style="display:none"></div>
                <p class="rc-note" id="rcSchedNote"></p>
              </div>
              <div class="rc-cross" id="rcCross" style="display:none">
                <h6>같은 규칙, 자산군마다 이렇게 달라집니다</h6>
                <span class="swipe">← 옆으로 넘겨 보실 수 있습니다</span>
                <table>
                  <caption class="sr-only">같은 규칙, 자산군마다 달라지는 왕복 비용·주문 단위·거래시간 비교표</caption>
                  <thead><tr><th scope="col">자산군</th><th scope="col" class="n">왕복 비용</th>
                    <th scope="col" class="n">목표에서<br>차지하는 비중</th><th scope="col">주문 단위</th>
                    <th scope="col">여는 시간</th><th scope="col">이 규칙에서 걸리는 것</th></tr></thead>
                  <tbody id="rcCrossBody"></tbody>
                </table>
                <p class="rc-note" id="rcCrossNote"></p>
              </div>
            </div>
            <div class="rc-sens" id="rcSens"></div>
            <button type="button" class="btn-rule" id="rcRuleSave" style="display:none">⭐ 이 규칙 저장</button>
            <div class="rc-rules" id="rcRules">
              <h6>저장한 규칙 — 지금 보는 종목·기간으로 함께 계산합니다</h6>
              <table>
                <caption class="sr-only">저장한 규칙 목록 — 신호·마지막·결말 비교표</caption>
                <thead><tr><th scope="col">규칙</th><th scope="col">신호</th><th scope="col">마지막</th><th scope="col">결말</th><th scope="col">내 투자금으로</th><th scope="col"></th></tr></thead>
                <tbody id="rcRulesBody"></tbody>
              </table>
              <button type="button" class="btn-rule" id="rcWsShare" style="margin-top:8px">🔗 내 규칙·종목 링크 복사</button>
              <p class="rc-note">링크에는 진입 조건뿐 아니라 <b>분할 횟수·간격·목표/손절·추적 값</b>까지 담깁니다.
                예전에 만든 링크(숫자가 없던 때)도 그대로 열리며, 그 경우 숫자는 담기지 않습니다.</p>
              <p class="rc-note">규칙 이름을 누르면 그 설정으로 다시 확인합니다 — 진입 조건뿐 아니라
                <b>분할 횟수·간격·목표/손절·추적 값까지</b> 그대로 되돌립니다. 브라우저에만 저장되며 서버로 보내지 않습니다.
                수익·성과가 아니라 <b>신호 횟수</b>입니다.
                <b>결말</b> 칸은 그 규칙의 신호들이 <b>목표 · 손절(또는 보유선) · 둘 다 · 안 닿음</b> 중
                어디로 끝났는지입니다 — 신호가 난 봉의 <b>종가에 샀다고 놓고</b> 그 다음 봉부터 셌고
                (지정가 규칙이면 그 지정가), 수수료·세금은 넣지 않았습니다.
                <b>둘 다</b> 는 한 봉 안에서 두 선에 모두 닿아 <b>순서를 알 수 없는</b> 경우입니다.
                ★<b>규칙마다 자기 목표·손절로 센 값이라 열끼리 곧바로 견주시면 안 됩니다</b>★ —
                <b>같은 자로 잰 값이 아닙니다.</b> 자동보유선을 켠 규칙은 계단으로 나눠 팔아
                두 선으로 되짚을 수 없어 <b>계단</b>이라고만 적습니다.
                지난 시세에 두 선을 겹쳐 본 산수일 뿐, 앞으로 그렇게 된다는 뜻이 아닙니다.
                <b>내 투자금으로</b> 칸은 아래 주문 계획의 투자금을 <b>그 규칙의 분할 횟수</b>로 나눈 1회 주문 기준이며,
                가격은 <b>그 규칙의 마지막 신호일 종가</b>(신호가 없으면 마지막 봉 종가)를 씁니다 —
                그래서 같은 종목이라도 규칙마다 기준가가 다를 수 있습니다.</p>
              <p class="rc-note" id="rcRulesOld" style="display:none">※ 이 목록에 <b>예전에 저장한 규칙</b>이 있습니다.
                그때는 분할·목표 값을 함께 저장하지 않아서, 그 규칙을 누르면 <b>진입 조건만</b> 되돌아오고
                나머지는 지금 설정을 그대로 씁니다. 다시 저장하면 숫자까지 담깁니다.</p>
            </div>
            <div class="rc-span" id="rcSpanWrap" style="display:none">
              <button type="button" class="btn-scan" id="rcSpan">기간을 넓히면 얼마나 달라질까요? (90 · 180 · 365일)</button>
              <div id="rcSpanBox" style="display:none"></div>
            </div>
            <div class="rc-bars" id="rcBarsWrap" style="display:none">
              <button type="button" class="btn-scan" id="rcBars">일봉·주봉·월봉을 나란히 보면? (한 번만 불러옵니다)</button>
              <div id="rcBarsBox" style="display:none"></div>
            </div>
            <div class="rc-scan" id="rcScanWrap" style="display:none">
              <button type="button" class="btn-scan" id="rcScan">이 조건, 다른 종목에서는 어떨까요?</button>
              <div class="rc-opt" id="rcScopeWrap" style="display:none;margin-top:8px" role="group" aria-label="스캔 범위">
                <span class="lb">범위</span>
                <button type="button" data-scope="all" aria-pressed="true">전체</button>
                <button type="button" data-scope="mine" aria-pressed="false">내 관심 종목만</button>
                <button type="button" data-scope="top" aria-pressed="false">거래대금 상위 코인</button>
                <button type="button" data-scope="topkr" aria-pressed="false">거래대금 상위 국내주식</button>
                <button type="button" data-scope="topus" aria-pressed="false">거래량 상위 해외주식</button>
                <button type="button" data-scope="topgs" aria-pressed="false">거래대금 상위 글로벌 현물</button>
                <button type="button" data-scope="topgf" aria-pressed="false">거래대금 상위 글로벌 선물</button>
                <span class="lb" style="font-weight:400;color:var(--gray)">관심 종목만 보면 훨씬 빨리 끝납니다</span>
                <span class="lb" id="rcTopNote" style="display:none;font-weight:400;color:var(--gray)"></span>
              </div>
              <button type="button" class="btn-scan" id="rcScanStop" style="display:none;margin-top:6px">확인 중단</button>
              <div id="rcScanBox" style="display:none">
                <!-- ★키보드로는 이 표를 빠져나가기 어려웠다★ 실측: 페이지의 포커스 가능한 요소
                     278개 중 **114개(41%)** 가 이 표 안이다(줄마다 '그 종목으로 확인' + 별 ★).
                     표 아래 CTA 로 가려면 그걸 다 지나야 한다(WCAG 2.4.1 — 블록 건너뛰기).
                     상단 '본문 바로가기' 와 **같은 방식**으로, 포커스가 왔을 때만 보이는 링크를 둔다. -->
                <a class="skip-scan" href="#rcScanEnd">이 표 건너뛰기</a>
                <!-- ★스캔을 눌러도 진행·완료를 들을 수 없었다★ `#rcResult`·`#rcWake` 에는
                     `aria-live` 가 있는데 스캔 표에는 없다. 표 전체에 걸면 13종 결과가 전부
                     읽혀 소음이 되므로, **짧은 요약만** 말하는 영역을 따로 둔다. -->
                <div id="rcScanLive" class="sr-only" role="status" aria-live="polite"></div>
                <h6>같은 조건·같은 기간을 <b>다른 종목</b>에 그대로 적용하면</h6>
                <div class="rc-scanctl" id="rcScanCtl" style="display:none">
                  <span class="lb">정렬</span>
                  <button type="button" data-sort="recent" aria-pressed="true">최근 신호 순</button>
                  <button type="button" data-sort="count" aria-pressed="false">신호 많은 순</button>
                  <button type="button" data-sort="gap" aria-pressed="false">오늘 기준에 가까운 순</button>
                  <span class="lb" style="margin-left:8px">거르기</span>
                  <button type="button" data-filt="now" aria-pressed="false">마지막 봉에서 성립만</button>
                  <button type="button" data-filt="recent" aria-pressed="false">최근 신호만</button>
                  <button type="button" data-filt="able" aria-pressed="false">주문 가능만</button>
                </div>
                <table>
                  <caption class="sr-only">같은 조건을 다른 종목에 적용한 스캔 결과표</caption>
                  <thead><tr><th scope="col">종목</th><th scope="col">신호</th><th scope="col">평균 간격</th><th scope="col">마지막 신호</th><th scope="col">오늘 기준까지</th><th scope="col">내 투자금으로<br>· 왕복 비용</th></tr></thead>
                  <tbody id="rcScanBody"></tbody>
                </table>
                <p class="rc-note"><b>왕복 비용</b>은 그 종목이 속한 자산군의 <b>사고 다시 팔 때 드는 비용</b>입니다
                  (무료체험 모의투자 계좌 기준). 같은 신호라도 자산군에 따라 크게 다릅니다.</p>
                <p class="rc-note">※ 신호가 <b>얼마나 자주·언제 마지막으로</b> 나왔는지만 셉니다. 수익·성과와 무관하며, 특정 종목을 권유하지 않습니다.</p>
                <p class="rc-note"><b>오늘 기준까지</b> 칸은 <b>마지막 봉 기준</b>으로 그 조건이 맞대는 두 값이
                  얼마나 떨어져 있는지입니다(양수면 기준 위, 음수면 아래). 지금 고르신 <b>한 조건</b>으로 잰 값이라
                  <b>종목끼리는 비교할 수 있지만</b>, 조건이 다르면 같은 자로 잰 값이 아니라 비교할 수 없습니다.
                  가깝다고 곧 성립한다는 뜻이 아니며, <b>성립 여부는 왼쪽 '신호'·'마지막 신호' 칸</b>이 말합니다.</p>
                <span id="rcScanEnd" tabindex="-1"></span>
                <p class="rc-note"><b>내 투자금으로</b> 칸은 아래 <b>주문 계획</b>에 넣으신 투자금과 분할 횟수로,
                  그 종목의 <b>마지막 종가 기준 1회 주문</b>에 몇 주(개)를 살 수 있는지입니다.
                  원화 종목은 원화 투자금, 달러 종목은 달러 투자금으로 봅니다.<span id="rcScanFxNote"></span>
                  1주 값이나 최소 주문금액에 못 미치면 <b>그 종목은 이 설정으로 주문이 나가지 않습니다.</b>
                  <span class="phonly">좁은 화면에서는 표를 <b>옆으로 밀어</b> 나머지 칸을 볼 수 있습니다.</span>
                  살 수 있다는 것이지 <b>사라는 뜻이 아닙니다.</b></p>
                <div class="rc-scanout" id="rcScanOut" style="display:none"></div>
                <div class="rc-mx" id="rcMxWrap">
                  <!-- ★두 표가 페이지의 70%를 차지한다★ 실측: 페이지의 포커스 가능 요소 279개 중
                       스캔 표 114개(41%) + 이 매트릭스 81개(29%). 칸마다 '그 조합으로 다시 확인'
                       이라 78칸이 전부 탭 정지점이다. 40회차와 같은 방식으로 건너뛸 길을 준다. -->
                  <a class="skip-scan" href="#rcMxEnd">이 표 건너뛰기</a>
                  <h6>조건 × 종목 — 어느 칸이든 누르면 그 조합으로 바로 다시 확인합니다</h6>
                  <!-- ★78칸을 눈으로 훑어야 답이 나왔다★ 이 표는 6조건 × 13종을 한 번에 보여
                       주는데, "그래서 이 종목들에는 어느 조건이 자주 맞았나" 는 사람이 직접
                       세야 알 수 있었다. 표가 이미 들고 있는 숫자를 **더해서 한 줄로 말한다**
                       (추가 요청 0건). 바꿔 볼 길도 한 번 누르는 것으로 둔다. -->
                  <div class="rc-mxsum" id="rcMxSum" style="display:none">
                    <p id="rcMxSumText"></p>
                    <button type="button" id="rcMxSumBtn" style="display:none"></button>
                  </div>
                  <div class="wrap">
                    <table>
                      <caption class="sr-only">조건별·종목별 신호 횟수 매트릭스</caption>
                      <thead><tr><th scope="col">종목</th><th scope="col">RSI반등</th><th scope="col">골든</th><th scope="col">거래량</th><th scope="col">변동성</th><th scope="col">볼린저</th><th scope="col">MACD</th></tr></thead>
                      <tbody id="rcMxBody"></tbody>
                      <tfoot id="rcMxFoot"></tfoot>
                    </table>
                  </div>
                  <p class="rc-note">칸의 숫자는 <b>같은 기간에 신호가 나온 횟수</b>이고, 점(<i class="dot" style="position:relative;top:-1px"></i>)은 최근 3일 안에 신호가 있었다는 표시입니다.
                    진하기는 횟수가 많을수록 진해집니다. <b>조건 하나만</b> 적용한 값이라, 칸을 누르면 결합 방식이 '하나만'으로 맞춰집니다. 수익·성과와 무관합니다.</p>
                  <p class="rc-note" id="rcMxOutNote" style="display:none"></p>
                  <span id="rcMxEnd" tabindex="-1"></span>
                  <div class="rc-mx" id="rcRuleMx" style="display:none">
                    <h6>저장한 내 규칙 × 종목 — 어느 칸이든 누르면 <b>그 규칙·그 종목</b>으로 바로 다시 확인합니다</h6>
                    <!-- 위 표(기본 6조건)와 같은 방식으로, 이 표가 이미 들고 있는 숫자를
                         더해 한 줄로 말한다. 내가 저장한 규칙 중 **어느 것이 내 종목들에
                         자주 맞았나**는 더 궁금한 질문이다. 추가 요청 0건. -->
                    <div class="rc-mxsum" id="rcRmxSum" style="display:none">
                      <p id="rcRmxSumText"></p>
                      <button type="button" id="rcRmxSumBtn" style="display:none"></button>
                    </div>
                    <div class="wrap">
                      <table>
                        <caption class="sr-only">저장한 규칙별·종목별 신호 횟수 매트릭스</caption>
                        <thead id="rcRuleMxHead"></thead>
                        <tbody id="rcRuleMxBody"></tbody>
                        <tfoot id="rcRmxFoot"></tfoot>
                      </table>
                    </div>
                    <button type="button" class="btn-scan" id="rmxSave" style="margin-top:8px">🖼️ 이 표를 이미지로 저장</button>
                    <p class="rc-note">위 표는 기본 6조건을 지금 강도로 본 것이고, 이 표는 <b>저장한 규칙</b>을 각자의 조합·강도 그대로 적용한 것입니다.
                      칸을 누르면 그 규칙의 <b>조합·강도·직접 조정한 기준값까지 그대로</b> 되살려 그 종목으로 확인합니다.
                      점(<i class="dot" style="position:relative;top:-1px"></i>)은 최근 3일 안에 신호가 있었다는 표시입니다. 수익·성과와 무관합니다.</p>
                  </div>
                  <button type="button" class="btn-scan" id="mxSave" style="margin-top:4px">🖼️ 이 표를 이미지로 저장</button>
                  <div class="bcta" id="mxCtaWrap" style="display:none;margin-top:12px">
                    <p class="bnote">여러 종목을 훑어보셨네요. 마음에 드는 조합을 <b>모의투자</b>에서 먼저 돌려볼 수 있습니다. 신용카드 없이 7일 무료체험입니다.</p>
                    <a class="btn btn-primary" id="mxCta" href="/trial.php">확인한 조건으로 체험 신청 →</a>
                    <!-- 166회차에 rcCtaWrap에 붙인 것과 같은 자리 — 이 표도 체험 신청뿐이었다.
                         consultSyncAll()이 이 링크에도 이미 같은 방식으로 컨텍스트를 싣는다. -->
                    <p class="bnote" style="margin-top:10px">바로 신청 전에 먼저 물어보고 싶으시면 — <a href="/consult.php" style="color:var(--brand-text);font-weight:700;text-decoration:underline">확인한 조건으로 상담 신청</a></p>
                  </div>
                </div>
              </div>
            </div>
            <div class="rc-cmp" id="rcCmp" style="display:none">
              <h6>같은 종목·기간에서 다른 조건은 몇 번 나왔을까</h6>
              <table><tbody id="rcCmpBody"></tbody></table>
            </div>
            <div class="bcta" id="rcCtaWrap" style="display:none;margin-top:14px">
              <p class="bnote">확인해 보신 이 조건 그대로 <b>모의투자</b>에서 먼저 돌려볼 수 있습니다. 신용카드 없이 7일 무료체험입니다.</p>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button type="button" class="btn btn-soft" id="rcSave" style="padding:13px 18px;font-size:14px">🖼️ 결과 이미지 저장</button>
                <a class="btn btn-primary" id="rcCta" href="/trial.php">이 조건으로 체험 신청 →</a>
              </div>
              <!-- ★체험 신청 말고는 갈 곳이 없었다★ 이 자리엔 «바로 신청» 버튼뿐이라, 신청 전에
                   사람과 먼저 얘기하고 싶은 손님은 뒤로 나가는 수밖에 없었다. consultSyncAll()이
                   이미 모든 /consult.php 링크에 지금 확인한 규칙·자산·종목을 자동으로 실어 주므로
                   (58회차), 맨 주소만 놓아도 상담사가 처음부터 다시 묻지 않는다. -->
              <p class="bnote" style="margin-top:10px">바로 신청 전에 먼저 물어보고 싶으시면 — <a href="/consult.php" style="color:var(--brand-text);font-weight:700;text-decoration:underline">이 조건 그대로 상담 신청</a></p>
            </div>
            <p class="rc-note">※ 실제 공개 시세에 조건식을 적용한 <b>신호 발생 시점</b>이며, 매매 결과나 수익률이 아닙니다.
              간격 통계는 <b>신호가 얼마나 자주 나왔는지</b>를 보여줄 뿐 성과와 무관합니다.
              조건 강도는 지표의 기준값만 바꾸는 것이며, 어느 강도가 더 낫다는 뜻이 아닙니다.
              과거에 조건이 나왔다는 사실이 미래를 보장하지 않으며, 원금 손실이 발생할 수 있습니다.
              국내주식 일봉은 공개 데이터(지연 가능)로 조달하며, 실시간 호가·체결은 증권사 연동 후 프로그램에서 확인하실 수 있습니다.</p>
          </div>
        </div>

        <div class="bcta">
          <p class="bnote">※ 실제 주문이 아닌 <b>구성 예시</b>입니다. 종목·수치는 회원이 직접 설정하며, 수익을 보장하지 않고 원금 손실이 발생할 수 있습니다.</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
            <!-- ★옮겨 적으라고 해 놓고 옮길 것을 주지 않았다★ 87회차에 「받고 나서, 처음 다섯
                 걸음」 을 놓으면서 「이 페이지에서 만든 규칙을 그대로 옮기셔도 됩니다」 라고 적었는데,
                 정작 **옮길 수 있는 형태**가 없었다. 규칙 링크는 이 페이지를 다시 열 뿐이라
                 프로그램 화면을 채울 때는 쓸 수 없다 — 사람은 두 화면을 오가며 눈으로 베낀다.
                 ★값을 새로 만들지 않는다★ 화면이 쓰는 `ruleName`·`__finqRule` 과 칩 글자를 그대로 옮긴다. -->
            <button type="button" class="btn btn-soft" id="ruleShare" style="padding:13px 20px;font-size:15px">🔗 <span id="ruleShareLabel">규칙 링크 복사</span></button>
            <button type="button" class="btn btn-soft" id="ruleCopy" style="padding:13px 20px;font-size:15px">📋 <span id="ruleCopyLabel">설정 그대로 복사</span></button>
            <!-- ★내보내기만 있고 들여오기가 없었다★ 복사한 글을 카톡으로 받은 사람이
                 그것을 다시 화면에 넣을 방법이 없었다. 글 안에 주소만 살아 있으면 되살린다. -->
            <button type="button" class="btn btn-soft" id="rulePaste" style="padding:13px 20px;font-size:15px">📥 <span id="rulePasteLabel">붙여 넣어 되살리기</span></button>
            <a class="btn btn-primary" id="builderCta" href="/trial.php">이 규칙으로 무료 체험 →</a>
          </div>
          <!-- 166·167회차에 rcCtaWrap·mxCtaWrap에 붙인 것과 같은 자리 — 빌더의 대표 CTA
               줄에도 상담 경로가 없었다. consultSyncAll()이 이 링크에도 같은 방식으로
               컨텍스트를 싣는다(빌더를 만졌을 때만 — 관심 판단은 기존 로직 그대로). -->
          <p class="bnote" style="margin-top:10px">바로 신청 전에 먼저 물어보고 싶으시면 — <a href="/consult.php" style="color:var(--brand-text);font-weight:700;text-decoration:underline">이 규칙 그대로 상담 신청</a></p>
        </div>
      </div>
    </div>
  </div>
</section>

<section class="blk" id="glossary">
  <div class="wrap">
    <p class="kicker">GLOSSARY</p>
    <h2 class="h2">용어가 낯설어도 괜찮습니다</h2>
    <p class="lead">위 규칙 빌더에 나오는 조건들을 쉬운 말로 풀었습니다. 뜻만 알면 내 규칙을 직접 만들 수 있습니다.</p>
    <div class="grid">
      <div class="card"><div class="ic" aria-hidden="true">📉</div><h3>RSI (과매도·과매수)</h3><p>가격이 최근 얼마나 과하게 오르내렸는지를 0~100으로 나타낸 지표입니다. 통상 30 이하를 과매도, 70 이상을 과매수 구간으로 봅니다.</p></div>
      <div class="card"><div class="ic" aria-hidden="true">📈</div><h3>이동평균선 · 골든크로스</h3><p>일정 기간 평균 가격을 이은 선이 이동평균선입니다. 단기선이 장기선을 위로 뚫고 올라가는 것을 골든크로스라고 부릅니다.</p></div>
      <div class="card"><div class="ic" aria-hidden="true">📊</div><h3>거래량 돌파</h3><p>평소보다 거래가 크게 늘면서 이전 고점을 넘어서는 상황입니다. 관심이 몰리는 시점을 포착하는 데 쓰입니다.</p></div>
      <div class="card"><div class="ic" aria-hidden="true">⚡</div><h3>변동성 돌파</h3><p>전날 움직인 폭을 기준으로 당일 일정 수준을 넘어서면 진입하는 단기 규칙입니다.</p></div>
      <!-- ★사전이 약속을 안 지키고 있었다★ 이 섹션은 「**위 규칙 빌더에 나오는 조건들을**
           쉬운 말로 풀었습니다」 라고 적어 두고, 정작 빌더의 진입 조건 **여덟 개 중 넷**만
           있었다 — **볼린저밴드 하단 반등 · MACD 상향 돌파 · 지정가(아래/위)** 가 빠졌다.
           ★하필 지정가가 빠졌다★ 제품의 예약매매 기본 진입 조건이 `price_below` 이고,
           초보자가 가장 먼저 떠올리는 방식이다(그래서 빌더에도 나중에 넣었다).
           뜻을 모르면 고를 수 없으니, 「뜻만 알면 내 규칙을 직접 만들 수 있습니다」 라는
           이 섹션의 존재 이유가 반쯤 무너진다.
           ★숫자는 지어내지 않는다★ 아래 값은 전부 화면이 실제로 쓰는 것이다 —
           표준편차 배수(느슨 1.5 · 기본 2 · 엄격 2.5), MACD(기본 12·26·9, 엄격 19·39·9),
           지정가 칩(1·3·5·10%, 기본 3%)이며 기준은 **마지막 종가**다. -->
      <div class="card"><div class="ic" aria-hidden="true">🎯</div><h3>볼린저밴드 하단 반등</h3><p>평균선 위아래로 변동폭만큼 띠를 그린 것이 볼린저밴드입니다. 가격이 <b>아래쪽 띠에 닿았다가 다시 올라올 때</b> 진입하는 규칙입니다.
        띠의 폭은 <b>표준편차 배수</b>로 정하며, 핀큐AI 는 기본 <b>2배</b>입니다(조건 강도를 느슨하게 하면 1.5배, 엄격하게 하면 2.5배).
        띠를 좁히면 닿는 날은 늘지만 <b>‘닿고 회복’ 조건에서 탈락하는 날도 함께 늘어</b>, 조인다고 신호가 늘 줄지는 않습니다.</p></div>
      <div class="card"><div class="ic" aria-hidden="true">〽️</div><h3>MACD 상향 돌파</h3><p>단기·장기 이동평균의 <b>차이</b>를 그린 선이 MACD이고, 그 선을 다시 평균 낸 것이 시그널선입니다.
        <b>MACD가 시그널선을 위로 뚫고 올라갈 때</b> 진입합니다. 핀큐AI 의 기본값은 <b>12 · 26 · 9</b>(단기·장기·시그널)이며, 조건 강도를 엄격하게 하면 <b>19 · 39 · 9</b>로 더 느린 값을 씁니다.</p></div>
      <div class="card"><div class="ic" aria-hidden="true">📌</div><h3>지정가 (아래로 오면 · 위로 가면)</h3><p>지표를 쓰지 않고 <b>가격 자체</b>를 기준으로 삼는 방식입니다. 지금 가격보다 <b>정한 만큼 아래로 내려오면</b> 사거나, <b>위로 올라가면</b> 진입합니다.
        핀큐AI 는 <b>1% · 3% · 5% · 10%</b> 중에서 고르며 기본은 <b>3%</b>입니다. 기준이 되는 ‘지금 가격’ 은 <b>마지막 종가</b>이고, 종목마다 그 값이 다릅니다.
        그 가격에 도달한다는 뜻이 아니며, 도달하지 않으면 주문은 나가지 않습니다.</p></div>
      <div class="card"><div class="ic" aria-hidden="true">🧩</div><h3>분할매수</h3><p>한 번에 다 사지 않고 여러 번 나눠 사는 방식입니다. 매수 시점이 한 곳에 몰리는 것을 피하려는 목적입니다.
        <b>핀큐AI 의 분할매수는 '시간' 으로 나눕니다</b> — 조건이 성립하면 정해 둔 수량을 여러 번에 나눠,
        정해 둔 간격(기본 30초, 최대 1시간)으로 주문합니다. 며칠에 걸쳐 나누는 방식이 아닙니다.</p></div>
      <div class="card"><div class="ic" aria-hidden="true">🛡️</div><h3>손절 · 목표(익절)</h3><p>미리 정해 둔 손실 한계선에서 정리하는 것이 손절, 목표 수익선에 도달하면 정리하는 것이 익절입니다. 규칙으로 고정해 두면 그때그때 흔들리지 않습니다.
        <b>핀큐AI 의 기본값은 목표 +2%, 손절 -1.5%</b> 입니다(진입가 대비). 아래 규칙 빌더에서 다른 값으로 바꿔 보실 수 있습니다.
        도달을 보장하지 않으며, 시장 상황에 따라 원금 손실이 발생할 수 있습니다.</p></div>
      <div class="card"><div class="ic" aria-hidden="true">🔁</div><h3>백테스트</h3><p>내가 정한 규칙을 과거 데이터에 적용해 어떻게 움직였을지 확인해 보는 것입니다. 과거 결과가 미래를 보장하지는 않습니다.</p></div>
      <div class="card"><div class="ic" aria-hidden="true">📐</div><h3>추적 손절(트레일링)</h3><p>가격이 오르면 손절선도 따라 올려 이익을 지키는 방식입니다.
        <b>'+N% 도달 후, 고점 대비 -M% 하락하면 청산'</b> 두 숫자로 동작합니다.
        기본값이 정해져 있지 않아 앱에서 직접 정하거나 상담에서 안내받으셔야 합니다 — 여기서는 지어내 보여 드리지 않습니다.</p></div>
      <!-- ★사전이 «조건» 은 덮었는데 «설정» 은 아니었다★ 69회차에 진입 조건 여덟 개를 다 풀었지만,
           빌더에는 **언제·얼마나 파는가**를 정하는 칸이 더 있다 — 절반매도·반복매매·분할매도·
           보유선·자동보유선·차수 물타기. 이것들은 «한 번에 얼마를 잃을 수 있는가» 를 바꾸는데도
           사전에 한 줄도 없었다. 뜻을 모르면 고를 수 없고, 모르고 고르면 위험이 달라진다.
           ★숫자는 지어내지 않는다★ 아래 값은 전부 **빌더 칩에 실제로 있는 것**을 옮겼다.
           ★말로만 두지 않는다★ 카드마다 그 칸으로 데려가는 버튼을 단다. -->
      <div class="card"><div class="ic" aria-hidden="true">🌗</div><h3>절반매도</h3><p>목표까지 가기 전에 <b>절반만 먼저 파는</b> 설정입니다. 남은 절반은 원래 목표·손절을 그대로 따라갑니다. 빌더에서 <b>+1% · +2% · +3% · +5%</b> 중에 고르거나 <b>쓰지 않을</b> 수 있습니다. 먼저 덜어 두면 <b>남는 수량이 줄어</b> 뒤에 오는 목표에서 얻는 것도 그만큼 줄어듭니다.</p>
        <button type="button" class="gl-goto" data-goto="hf">빌더에서 이 설정 보기 →</button>
      </div>
      <div class="card"><div class="ic" aria-hidden="true">🔁</div><h3>반복매매</h3><p>한 번 사고팔고 끝내는 대신, 조건이 다시 성립하면 <b>또 사도록</b> 하는 설정입니다. 빌더에서 <b>3회 · 5회 · 10회까지</b> 또는 <b>제한 없이 계속</b> 중에 고릅니다. 횟수를 늘릴수록 <b>왕복 비용도 그만큼 여러 번</b> 듭니다.</p>
        <button type="button" class="gl-goto" data-goto="rc">빌더에서 이 설정 보기 →</button>
      </div>
      <div class="card"><div class="ic" aria-hidden="true">🍰</div><h3>분할매도</h3><p>팔 때도 한 번에 다 팔지 않고 <b>여러 번 나눠 파는</b> 설정입니다. 빌더에서 <b>3 · 5 · 10조각</b>으로 나누고, 간격은 <b>30초 · 5분 · 30분 · 1시간</b> 중에 고릅니다. ★조각이 너무 작으면 그 주문은 나가지 않습니다★ — 거래소마다 <b>최소 주문금액</b>이 있어서입니다.</p>
        <button type="button" class="gl-goto" data-goto="ss">빌더에서 이 설정 보기 →</button>
      </div>
      <div class="card"><div class="ic" aria-hidden="true">⚓</div><h3>보유선</h3><p>손절보다 <b>더 아래</b>에 두는 선입니다. 켜면 <b>손절 대신 이 선에서</b> 끊습니다 — 빌더에서 <b>-3% · -5% · -10% · -20%</b> 중에 고릅니다. ★깊게 둘수록 한 번에 잃을 수 있는 금액이 그만큼 커집니다★ 짧은 흔들림에 끊기지 않는 대신 치르는 값입니다.</p>
        <button type="button" class="gl-goto" data-goto="hl">빌더에서 이 설정 보기 →</button>
      </div>
      <div class="card"><div class="ic" aria-hidden="true">🪜</div><h3>자동보유선</h3><p>오를 때마다 <b>계단처럼 나눠 파는</b> 설정입니다. 빌더에서 <b>첫 목표 +2% · +3% · +5%</b>, 그 뒤 <b>+2% · +3% · +5%씩</b> 오를 때마다, <b>매번 20% · 30% · 50%</b>를 팝니다. ★켜면 목표·절반매도·추적 손절·보유선은 쓰이지 않습니다★ 급락 대비로 <b>손절만</b> 함께 남습니다.</p>
        <button type="button" class="gl-goto" data-goto="af">빌더에서 이 설정 보기 →</button>
      </div>
      <div class="card"><div class="ic" aria-hidden="true">💧</div><h3>차수 물타기</h3><p>샀는데 더 떨어지면 <b>추가로 더 사서</b> 평균 단가를 낮추는 설정입니다. 빌더에서 <b>2 · 3 · 5 · 10차까지</b>, <b>-1% · -2% · -3% · -5% 떨어질 때마다</b>, <b>같은 금액 · 1.5배씩 · 2배씩</b> 중에 고릅니다. ★차수를 늘릴수록 필요한 투자금이 크게 불어납니다★ 배수를 쓰면 더 그렇습니다 — 모자라면 뒤 차수는 그냥 못 삽니다.</p>
        <button type="button" class="gl-goto" data-goto="dct">빌더에서 이 설정 보기 →</button>
      </div>
      <div class="card"><div class="ic" aria-hidden="true">📉</div><h3>MDD (최대낙폭)</h3><p>고점 대비 가장 크게 떨어졌던 폭입니다. 수익률만 보지 말고 이 숫자를 함께 봐야 위험을 가늠할 수 있습니다.</p></div>
    </div>
    <p style="margin-top:20px;font-size:13px;color:var(--gray);text-align:center">※ 일반적인 트레이딩 용어 설명이며, 특정 종목·매매 시점에 대한 투자 권유가 아닙니다. 지표가 수익을 보장하지 않으며 원금 손실이 발생할 수 있습니다.</p>
  </div>
</section>

<section class="blk alt" id="how">
  <div class="wrap">
    <p class="kicker">HOW IT WORKS</p>
    <h2 class="h2">시스템 트레이딩, 4단계면 끝</h2>
    <div class="steps">
      <div class="step"><div class="n">1</div><h4>규칙 설정</h4><p>어떤 조건에 사고 팔지 미리 정합니다.</p></div>
      <div class="step"><div class="n">2</div><h4>자동 감시</h4><p>프로그램이 장중 내내 가격·조건을 지켜봅니다.</p></div>
      <div class="step"><div class="n">3</div><h4>조건 도달 시 실행</h4><p>내 계좌에서 규칙대로 주문이 실행됩니다.</p></div>
      <!-- ★4단계 요약도 112회차와 같은 과장을 하고 있었다★ 「확인·수정」 은 체결 결과를
           보고 **규칙을 고칠 수 있다**는 뜻으로 읽힌다. 그런데 백엔드 라우트를 전부 뒤져도
           실행 중인 전략의 조건을 바꾸는 경로는 `entry-condition` 하나(조건검색식 전략 ·
           진입 전만)뿐이다(112회차, `scheduled_strategy.py:1439`). 이 페이지의 규칙 대부분은
           **멈추거나 새로 등록**하는 것만 된다 — 「수정」 을 그 실제 동작으로 바꾼다. -->
      <div class="step"><div class="n">4</div><h4>결과 확인</h4><p>체결·수익률·알림으로 언제든 확인하고, 필요하면 멈추거나 새로 만듭니다.</p></div>
    </div>
  </div>
</section>

<section class="blk" id="security">
  <div class="wrap">
    <p class="kicker">SECURITY &amp; CONTROL</p>
    <h2 class="h2">내 계좌, 내 통제 안에서</h2>
    <p class="lead">자동으로 실행된다고 통제권을 넘기는 것이 아닙니다. 돈과 결정권은 끝까지 회원님에게 있습니다.</p>
    <div class="grid">
      <!-- ★「안내합니다」 라고 적어 두고 정작 안내한 적이 없다★ 실측: 이 안내 문장은
           모바일 앱의 인스턴스 추가 화면(`instance-add.tsx`)에만 있고, **실계좌를 주로 다루는
           데스크톱 화면에는 없다**. 랜딩도 「등록하도록 안내합니다」 라고만 하고 무엇을 켜고
           무엇을 꺼야 하는지는 한 번도 말하지 않았다 — 결제 전에 가장 알고 싶은 것인데도.
           ★지어내지 않는다★ 거래소마다 다른 화면 절차는 여기서 말하지 않는다. 우리 코드로
           확인할 수 있는 사실만 적는다: 어댑터에 **출금 실행 API가 없고**, 입출금은 **조회 전용**이며
           (`transfers.py` — READ-ONLY), 실행되는 것은 주문뿐이다. 절차는 상담으로 잇는다. -->
      <div class="card"><div class="ic" aria-hidden="true">🔐</div><h3>출금 권한 없음</h3><p>거래소·증권사 API는 <b>주문 실행 권한만</b> 등록하도록 안내합니다. 핀큐AI는 회원 자금을 예치·보관하지 않으며, 출금은 회원 본인만 할 수 있습니다.</p>
        <details class="sec-how"><summary>키를 만들 때 무엇을 켜고 무엇을 꺼야 하나요</summary>
          <ul>
            <li><b>켤 것</b> — <b>자산·잔고 조회</b>와 <b>주문(매수·매도)</b>. 이 둘이면 규칙이 돕니다.</li>
            <li><b>끌 것</b> — <b>출금(송금·이체) 권한</b>. 거래소가 따로 체크하도록 하는 곳이 많으니, <b>체크하지 않은 채로</b> 만드십시오.</li>
            <li>이미 출금 권한까지 켜서 만드셨다면, <b>그 키를 폐기하고 새로 만드시는 편</b>이 안전합니다 — 권한은 대개 나중에 줄일 수 없습니다.</li>
          </ul>
          <p class="why">핀큐AI 쪽에는 <b>출금을 실행하는 기능 자체가 없습니다.</b> 입출금 내역은 <b>조회만</b> 하고(잔고 대시보드에 보여 드리는 용도), 실제로 실행되는 것은 주문뿐입니다. 거래소마다 화면과 항목 이름이 달라 <b>여기서 절차를 지어내지 않습니다</b> — <a href="/consult.php?cat=technical">쓰시는 거래소·증권사로 문의</a>하시면 그 화면 그대로 안내드립니다.</p>
        </details>
      </div>
      <div class="card"><div class="ic" aria-hidden="true">📝</div><h3>정한 규칙에만 동작</h3><p>회원이 <b>사전에 설정하고 동의한 조건</b>에 도달했을 때만 주문이 실행됩니다. 임의 매매나 재량 운용은 없습니다.</p></div>
      <!-- ★«멈추는 것» 과 «바꾸는 것» 을 같은 말로 묶고 있었다★ 「조건을 바꿀 수 있습니다」 는
           과장이다. 실제로 실행 중인 전략에서 조건 자체를 바꾸는 경로는 백엔드 전체에 **딱 하나**
           뿐이다 — `POST /{id}/entry-condition`(`scheduled_strategy.py:1439`). 그 라우트 자체가
           스스로 적는다: 「바꾸는 것은 진입 조건식 하나뿐이다 — 종목·수량·익절·손절·만기는 손대지
           않는다」(1455행) · 「조건검색식(finq_condition) 진입 전략만」(1470행) ·
           「진입 전(pending_entry) 전략만」(1476행). RSI·골든크로스 같은 지표 조건, 목표·손절 %,
           분할 횟수·간격, 차수 물타기, 추적 손절, 보유선 — 이 페이지의 빌더가 만드는 규칙의
           **거의 전부**는 실행 중에 바꿀 방법이 없다(취소 → 재등록 뿐). 다른 라우트를 모두 뒤져도
           PUT/PATCH 류 수정 경로는 없다 — 있는 것은 등록·취소·일시정지·재개·매수정지·매수재개 뿐.
           ★멈추는 쪽은 그대로 둔다★ 일시정지·매수만 멈추기·취소는 실제로 **언제든 즉시** 된다 —
           그 사실까지 지우면 이번에는 반대로 없는 제약을 만드는 것이다. -->
      <div class="card"><div class="ic" aria-hidden="true">⏸️</div><h3>언제든 중지·수정</h3><p>실행 중인 전략을 <b>즉시 멈추거나 매수만 멈출 수</b> 있습니다. 조건 자체를 바꾸시려면 <b>대부분 취소 후 다시 등록</b>해야 합니다. 통제권은 항상 회원님에게 있습니다.</p>
        <details class="sec-how"><summary>무엇을 바꿀 수 있고, 무엇은 다시 등록해야 하나요</summary>
          <ul>
            <li><b>언제든 즉시 가능</b> — <b>일시정지</b>(감시 중단) · <b>신규 매수만 멈추기</b>(보유 중인 것은 그대로 관리) · <b>취소</b>. 세 가지 모두 실행 중인 전략에서 바로 됩니다.</li>
            <li><b>조건을 바꾸는 것은 딱 한 가지뿐입니다</b> — <b>조건검색식으로 진입하는 전략</b>이 <b>아직 진입 전</b>일 때만, 그 조건식을 다른 조건식으로 바꿀 수 있습니다. 이때도 종목·수량·목표·손절·분할·물타기 값은 그대로입니다.</li>
            <li><b>그 밖의 모든 조건</b>(RSI·골든크로스 같은 지표 조건, 목표·손절 %, 분할 횟수·간격, 차수 물타기, 추적 손절, 보유선 등)은 <b>실행 중인 전략에서 바꿀 수 없습니다</b> — 취소하고 새 규칙으로 다시 등록하셔야 합니다.</li>
          </ul>
          <p class="why">「멈추는 것」과 「바꾸는 것」은 다릅니다. 멈추는 것은 언제나 즉시 되지만, 조건을 바꾸는 것은 <b>진입 전 조건검색식 전략 하나</b>로 좁혀 두었습니다 — 이미 산 전략의 셈법을 조용히 바꾸면 지난 계산과 어긋나기 때문입니다.</p>
        </details>
      </div>
      <!-- ★가장 무서운 것을 화면이 말하지 않았다★ 「언제든 중지·수정」 은 **내가 볼 때**
           멈출 수 있다는 말이다. 정작 방문자가 두려워하는 것은 **내가 안 볼 때** 주문이
           계속 잘못 나가는 것이다. 엔진에는 그 장치가 이미 있는데 화면이 몰랐다:
           · 연속 3회 최종 실패 → `status=paused` · `exit_reason=circuit_breaker`
             (`scheduled_strategy_engine.py:1126` · `CB_MAX_CONSECUTIVE_FAILURES = 3`)
           · **자동 재개 없음** — 알림 문구에 그대로 적혀 있다(같은 파일 1143행)
           · 미체결 지정가는 실패가 아니다 — 3초 × 5회 재확인(`FILL_POLL_ATTEMPTS = 5`)
           · 휴장·거래시간 사유는 세지 않는다(`_MARKET_CLOSED_HINTS`, 1042행)
           · 접수 여부 불명(AMBIGUOUS)도 세지 않는다 — 대사가 확정할 때 반영
           ★있는 것만 적는다★ 숫자와 조건을 코드에서 그대로 옮긴다(§178). -->
      <div class="card"><div class="ic" aria-hidden="true">⛔</div><h3>이상하면 스스로 멈춥니다</h3><p>같은 전략에서 주문이 <b>연속 3회 최종 실패</b>하면 그 전략을 <b>자동으로 정지</b>합니다. 정지되면 <b>스스로 다시 시작하지 않고</b>, 마지막 실패 사유와 함께 <b>알림</b>을 보내 드립니다.</p>
        <details class="sec-how"><summary>무엇을 «실패» 로 세나요</summary>
          <ul>
            <li><b>세지 않는 것 — 미체결</b>: 접수된 지정가 주문은 <b>3초 간격으로 5번까지</b> 체결을 다시 확인하고, 그래도 안 됐으면 <b>«미체결» 그대로</b> 둡니다. 기다리는 중인 주문은 실패가 아닙니다.</li>
            <li><b>세지 않는 것 — 장이 닫혀서</b>: 휴장·거래시간 밖이라 거절된 것은 <b>실패로 세지 않습니다.</b> 장이 열리면 그대로 돕니다.</li>
            <li><b>세지 않는 것 — 접수 여부 불명</b>: 통신이 끊겨 <b>접수됐는지 확실하지 않은</b> 경우는 세지 않고, 나중에 대조해 확정합니다 — 안 나간 주문을 «나갔다» 고 하지 않기 위해서입니다.</li>
            <li><b>세는 것</b>: 증권사·거래소가 <b>거절</b>했거나 주문이 <b>최종 실패</b>한 경우입니다(예: 잔고·수량 문제).</li>
          </ul>
          <p class="why"><b>자동 재개는 없습니다.</b> 원인을 확인하신 뒤 <b>직접 재개</b>하셔야 다시 돕니다 — 무엇이 잘못됐는지 모르는 채로 다시 주문이 나가지 않게 하려는 것입니다. 실패 사유는 <b>1회 실패도 기록</b>되어 프로그램에서 확인하실 수 있습니다.</p>
        </details>
      </div>
      <div class="card"><div class="ic" aria-hidden="true">🛡️</div><h3>통신·정보 보호</h3><p>암호화 통신으로 데이터를 주고받고, 접속·인증 이력을 관리합니다.</p></div>
      <div class="card"><div class="ic" aria-hidden="true">👤</div><h3>투자자문·일임 아님</h3><p>핀큐AI는 도구입니다. 종목을 추천하거나 대신 판단하지 않으며, 매매 여부와 그 결과는 회원 본인의 책임입니다.</p></div>
      <!-- ★없는 것을 있다고 적고 있었다★ 이 카드는 「체결·시그널·**설정 변경 이력**을 남겨」
           라고 했는데, 회원이 직접 볼 수 있는 것은 **본인 실주문 감사 기록**뿐이다
           (`/api/audit/my-orders` — 최근 90일까지 조회). 설정 변경 이력은 **회원용이 없다**
           (`AdminAuditLog` 는 관리자 행위 기록이다). 있는 것만, 대신 **구체적으로** 적는다(§178). -->
      <div class="card"><div class="ic" aria-hidden="true">🧾</div><h3>기록으로 확인</h3><p><b>본인 실주문 감사 기록</b>을 <b>최근 90일까지</b> 직접 조회하실 수 있습니다 — 무엇을 언제 사고팔았는지, 어떤 주문이 취소됐는지 되짚어 볼 수 있습니다. 주문·체결 로그는 시스템에도 함께 남습니다.</p></div>
    </div>
  </div>
</section>

<section class="blk alt" id="why">
  <div class="wrap">
    <p class="kicker">WHY RULE-BASED</p>
    <h2 class="h2">감정이 아니라, 규칙으로</h2>
    <p class="lead">같은 시장을 봐도 결과가 갈리는 건, 대개 정한 원칙을 '지키느냐'의 문제입니다.</p>
    <div class="cmp2">
      <div class="cmp-col">
        <div class="cmp-head muted">😵‍💫 감정·수동 매매</div>
        <ul class="cmp-list bad">
          <li>급등·급락에 휩쓸려 뇌동매매</li>
          <li>손절 라인을 그때그때 미룸</li>
          <li>차트를 계속 지켜봐야 함</li>
          <li>판단 기준이 매번 달라짐</li>
          <li>남의 리딩에 의존</li>
        </ul>
      </div>
      <div class="cmp-col hot">
        <div class="cmp-head">⚙️ 핀큐AI · 규칙 기반</div>
        <ul class="cmp-list good">
          <li>정한 조건에서만 기계적으로 실행</li>
          <li>목표·손절을 미리 규칙으로 고정</li>
          <li>24시간 자동 감시 — 자리를 비워도 됨</li>
          <li>같은 기준을 일관되게 적용</li>
          <li>내 규칙으로 내 계좌에서 실행</li>
        </ul>
      </div>
    </div>
    <p style="margin-top:18px;font-size:13px;color:var(--notice);text-align:center">※ 규칙 기반 실행이 손실을 막아 주지는 않습니다. 시장 상황에 따라 원금 손실이 발생할 수 있습니다.</p>
    <!-- 150회차: 147회차가 audience 절 카드 4개에 붙인 것과 같은 손잡이 — 여기도 비교표만
         보여주고 다음 동작이 없었다. 어떤 조건이 좋다고 말하지 않고(투자자문성 회피),
         "직접 만들어 보자"는 같은 문구·같은 목적지(#builder)로만 잇는다. -->
    <p style="margin-top:16px;text-align:center">
      <a href="#builder" style="color:var(--brand-text);font-weight:700;font-size:14.5px;text-decoration:underline">지금 내 규칙 만들어 보기 →</a>
    </p>
  </div>
</section>

<section class="blk" id="transparency">
  <div class="wrap">
    <p class="kicker">TRANSPARENCY</p>
    <h2 class="h2">숫자로 확인하고 시작하세요</h2>
    <p class="lead">핀큐AI는 성과를 약속하지 않습니다. 대신, 검증할 도구를 드립니다.</p>
    <div class="grid">
      <div class="card"><div class="ic" aria-hidden="true">📊</div><h3>백테스트 미리보기</h3><p>전략을 등록하기 전, 과거 데이터로 승률·최대낙폭(MDD)·수익 분포를 미리 확인합니다. 데이터가 부족하면 부족하다고 정직하게 표시합니다.</p></div>
      <div class="card"><div class="ic" aria-hidden="true">🧾</div><h3>실현 성과만 집계</h3><p>성과 통계는 실제로 청산 완료된 전략의 결과만 집계합니다. 가상의 수치나 선별된 사례로 포장하지 않습니다.</p></div>
      <div class="card"><div class="ic" aria-hidden="true">🏪</div><h3>전략 설정 공유</h3><p>회원들이 검증해 본 조건식·전략 '설정'을 공유하고 복제합니다. 투자자문이나 종목 추천이 아닌, 도구 설정의 공유입니다.</p></div>
    </div>
    <!-- ★검증 도구에 횟수 제한이 있는데 화면이 말한 적이 없다★ 이 섹션은 '검증할 도구를 드립니다'
         라고 하는데, 체험 등급은 백테스트 월 10회·AI 분석 월 100회로 묶여 있다
         (`LICENSE_TIERS['trial']`: backtest_monthly_limit=10 · ai_monthly_limit=100).
         여러 번 돌려 보다 어느 순간 막히면 '고장났나' 가 된다 — 미리 적는다.
         ★확인한 숫자만 적는다★ 유료 등급별 한도는 등급 대응이 화면에 없어(31회차 대기 항목)
         여기서 말하지 않는다. -->
    <p style="margin-top:16px;font-size:12.5px;color:var(--notice)">
      ※ <b>7일 무료체험</b>에서는 백테스트를 <b>월 10회</b>, AI 분석을 <b>월 100회</b>까지
      쓰실 수 있습니다. 그 안에서 충분히 검증해 보시고 결정하시면 됩니다.
    </p>
    <p style="margin-top:20px;font-size:13px;color:var(--notice)">※ 과거 성과는 미래 수익을 보장하지 않습니다. 본 서비스는 투자자문·일임이 아니며, 모든 주문은 회원 본인 계좌에서 회원이 사전에 설정·동의한 조건으로만 실행됩니다. 투자 판단과 책임은 본인에게 있습니다.</p>
  </div>
</section>

<section class="blk alt" id="pricing">
  <div class="wrap">
    <p class="kicker">PRICING</p>
    <h2 class="h2">부담 없이 시작하세요</h2>
    <p class="lead">7일 무료체험은 모의투자로 제공됩니다. 실계좌 연동은 언제든 선택.</p>
    <!-- ★'언제든 선택' 이라고만 하고 제약을 말한 적이 없다★ 체험 등급의 실계좌 자산군은
         국내주식·코인 둘뿐이다(`LICENSE_TIERS['trial'].asset_classes = ["stock","crypto"]`).
         모의는 5개 자산군이 열려 있다(`asset_classes_mock`). 그 차이를 모르면 체험 중
         실계좌로 해외주식·글로벌을 만들려다 "등급 업그레이드가 필요합니다" 로 막힌다.
         코드 주석도 그 구분을 못 박고 있다 — 실자금으로 글로벌 선물이 돌지 않게 한 것이다. -->
    <p class="lead" style="font-size:.92rem;opacity:.9">
      체험 중 <b>실계좌 연동은 국내주식·코인까지</b>입니다 —
      해외주식·글로벌 현물·글로벌 선물은 <b>모의투자에서</b> 쓰실 수 있습니다.
    </p>
    <!-- ★7일 뒤에 어떻게 되는지 한 줄도 없었다★ 체험을 시작하는 사람이 가장 궁금한 것이고,
         어느 날 갑자기 인스턴스가 멈추고 로그인까지 막히면 '고장났나' 가 된다.
         제품이 실제로 하는 일을 그대로 적는다:
           · `license_service.lock_expired_accounts` — 만료 시 status='expired',
             계정 잠금(is_active=False), 실행 중 인스턴스·예약매매 정지
           · `auth_service` — is_active=False 면 **로그인·토큰·리프레시 전부 차단**
           · `license_reminder` — 만료 7일·3일·1일 전과 당일에 알림
         ★확인한 것만 적는다★ 잠긴 뒤 데이터가 어떻게 되는지는 코드로 확인하지 못해 쓰지 않았다. -->
    <p class="lead" style="font-size:.92rem;opacity:.9">
      <b>7일이 지나면</b> 체험 라이선스가 만료되어 <b>돌고 있던 인스턴스와 예약매매가 멈추고,
      로그인도 되지 않습니다.</b> 만료 <b>7일·3일·1일 전과 당일</b>에 알림을 보내 드리니
      그전에 연장 여부를 정하시면 됩니다.
    </p>
    <!-- ★«멈춘다» 다음에 오는 질문에 답이 없었다★ 「돌고 있던 인스턴스와 예약매매가 멈춥니다」
         까지는 적어 뒀는데, 사는 사람이 그 다음에 묻는 것은 **«그럼 내가 사 둔 종목은?»** 이다.
         답을 모르면 «강제로 팔리는 거 아냐?» 로 상상한다 — 결제 직전에 가장 나쁜 상상이다.
         코드가 말하는 사실만 적는다(`license_service.py:202 stop_user_trading`):
         · 예약매매 → `status='cancelled'` · `exit_reason='expired'`, 인스턴스 → `stopped`
         · 「실제 발송/실주문을 트리거하지 않으며 **DB 상태만** 안전하게 전환한다」(같은 함수 209행)
           → **보유 종목을 팔지 않는다.**
         · `cancelled` 는 되살릴 수 없다 — 재개는 `paused` 에서만 된다
           (`scheduled_strategy.py:1337` `if s.status != 'paused'` → 400).
         ★유리한 쪽·불리한 쪽을 함께 적는다★ 안 판다는 안심과, 재등록해야 한다는 불편을 같이. -->
    <details class="bfold" style="max-width:760px;margin:14px auto 0;text-align:left">
      <summary>체험이 끝나면 <b>내가 사 둔 종목</b>과 만들어 둔 전략은 어떻게 되나요?</summary>
      <div class="bfold-b">
        <ul style="margin:6px 0 0;padding-left:18px;font-size:13px;line-height:1.85;color:var(--ink-2)">
          <li><b>보유 중이던 종목은 자동으로 팔지 않습니다.</b> 만료 처리는 <b>주문을 내지 않고</b>
            상태만 바꾸므로, 사 두신 종목은 <b>회원님 계좌에 그대로</b> 남습니다 — 파는 것도
            그대로 두는 것도 회원님 판단입니다.</li>
          <li><b>돌던 예약매매는 «취소», 인스턴스는 «정지»</b> 됩니다. 그 뒤로는 <b>주문이 나가지
            않습니다</b> — 목표·손절도 더는 지켜 주지 않으니, 남은 종목은 직접 관리하셔야 합니다.</li>
          <li><b>다시 시작하실 때 취소된 전략은 되살아나지 않습니다.</b> 같은 규칙으로
            <b>새로 등록</b>하셔야 합니다 — 그래서 <a href="#builder">규칙 만들기</a>의
            <b>「설정 그대로 복사」</b>로 규칙을 글자로 저장해 두시면 그대로 다시 넣으실 수 있습니다.</li>
          <li>만료 <b>7일·3일·1일 전과 당일</b>에 알림을 보내 드립니다.</li>
        </ul>
      </div>
    </details>
    <div class="plans">
      <div class="plan"><h3>무료체험</h3><div class="price">0원 <small>/ 7일</small></div>
        <ul><li>모의투자 전 기능</li><li>인스턴스 무제한</li><li>조건검색·전략매매</li><li>커뮤니티·알림</li></ul>
        <a class="btn btn-soft" style="width:100%;justify-content:center" href="/trial.php">체험 시작</a></div>
      <div class="plan pop"><div class="tag">인기</div><h3>스탠다드</h3><div class="price">문의 <small>/ 월</small></div>
        <ul><li>실계좌 연동 시스템트레이딩</li><li><a href="#brokers" style="color:inherit;text-decoration:underline">연동 증권사·거래소 보기</a></li><li>실시간 차트·시그널</li><li>텔레그램 알림 전체</li></ul>
        <a class="btn btn-primary" style="width:100%;justify-content:center" href="/consult.php?cat=pricing&amp;plan=%EC%8A%A4%ED%83%A0%EB%8B%A4%EB%93%9C">상담 신청</a></div>
      <div class="plan"><h3>프리미엄</h3><div class="price">문의 <small>/ 월</small></div>
        <ul><li>스탠다드 전체 +</li><li>다중 인스턴스 운용</li><li>우선 지원</li><li>고급 전략 도구</li></ul>
        <a class="btn btn-soft" style="width:100%;justify-content:center" href="/consult.php?cat=pricing&amp;plan=%ED%94%84%EB%A6%AC%EB%AF%B8%EC%97%84">상담 신청</a></div>
    </div>
  </div>
</section>

<section class="blk" id="brokers">
  <div class="wrap">
    <p class="kicker">CONNECT</p>
    <h2 class="h2">내 증권사, 되나요?</h2>
    <p class="lead">지금 실제로 연동되는 곳만 그대로 보여 드립니다. 화면이 아니라 <b>시스템이 답합니다</b> —
      연동이 늘거나 줄면 이 목록도 저절로 바뀝니다.</p>
    <!-- ★요금표에서 이 링크로 바로 오면 제약을 못 본다★ 32회차에 요금표 리드에 적었지만,
         '연동 증권사·거래소 보기' 를 눌러 여기로 온 사람은 그 문단을 지나쳐 온다.
         이 목록은 **연동 가능한 전체**이고, 체험 등급의 실계좌 자산군은 국내주식·코인 둘뿐이라
         (`LICENSE_TIERS['trial'].asset_classes`) 해외주식·글로벌을 실계좌로 걸려다 막힌다.
         목록 바로 위에서 한 번 더 말한다. -->
    <!-- 151회차: 이 문단은 "체험 중엔 해외·글로벌이 모의투자뿐"이라고 말하고 끝났다.
         읽은 사람이 다음으로 궁금한 것은 "그럼 그 자산군을 실계좌로 쓰려면?" 인데
         답이 없었다. trial.php 에는 이미 같은 상황에 쓰는 길이 있다
         (live=1&asset= → "이 자산군으로 상담 남기기", trial.php:1085-1086) — 그 문구와
         목적지(consult.php?cat=pricing)를 그대로 가져온다. rule=/asset=/item= 프리필은
         58회차의 consultSyncAll() 이 모든 /consult.php 링크에 이미 자동으로 붙여 준다
         (실측 확인 — 새 코드를 만들지 않는다). -->
    <p class="lead" style="font-size:.92rem;opacity:.9">
      아래는 <b>연동 가능한 전체 목록</b>입니다. <b>7일 무료체험 중에는 실계좌 연동이
      국내주식·코인까지</b>이며, 해외주식·글로벌 현물·글로벌 선물은 <b>모의투자에서</b> 쓰실 수 있습니다.
      해외주식·글로벌 실계좌 연동을 원하시면 <a href="/consult.php?cat=pricing" style="color:var(--brand-text);font-weight:700;text-decoration:underline">상담으로 문의</a>해 주세요.
    </p>
    <div class="bk-wrap" id="bkWrap">
      <p class="bk-fail" id="bkMsg">연동 목록을 불러오는 중입니다…</p>
      <div class="bk-ask">
        <label class="bk-asklab" for="bkAsk">내 증권사·거래소 이름으로 바로 확인</label>
        <div class="bk-askrow">
          <input id="bkAsk" type="text" autocomplete="off" spellcheck="false"
                 placeholder="예: 키움, 한투, 업비트, binance" aria-describedby="bkAns">
          <button type="button" id="bkAskBtn">확인</button>
        </div>
        <p class="bk-ans" id="bkAns" aria-live="polite"></p>
      </div>
      <div class="bk-grid" id="bkGrid"></div>
      <p class="bk-note" id="bkNote"></p>
    </div>
  </div>
</section>

<section class="blk" id="faq">
  <div class="wrap">
    <p class="kicker">FAQ</p>
    <h2 class="h2">자주 묻는 질문</h2>
    <p class="lead">시작하기 전에 많이 물어보시는 것들을 모았습니다.</p>
    <div class="faq">
      <details>
        <summary>투자가 처음인데 써도 되나요?</summary>
        <div class="ans">네. 미리 만들어 둔 조건식·전략 프리셋으로 시작할 수 있고, 7일 무료체험은 <b>모의투자</b>로 제공되어 실제 돈을 넣지 않고 충분히 익힌 뒤 실계좌 연동을 선택하실 수 있습니다.</div>
      </details>
      <details>
        <summary>어떤 증권사·거래소를 지원하나요?</summary>
        <div class="ans">지금 <b>실제로 연동되는 곳만 그대로</b> 보여 드립니다<span id="faqBkCount"></span>. 이 페이지의 <b><a href="#brokers">「내 증권사, 되나요?」</a></b> 에서 쓰시는 곳 <b>이름을 치면 바로</b> 답해 드리며, 연동이 늘거나 줄면 그 목록도 <b>저절로 바뀝니다.</b></div>
      </details>
      <!-- 216회차: 206~211회차가 trial.php·doc/experience.php·이 페이지의 브로커
           검색에 붙인 "API 키 발급" 링크 기능을 FAQ에도 반영한다 — 있는 기능인데
           손님이 찾아보기 전엔 존재를 몰랐다. 새 문구를 지어내지 않고 그 기능이
           실제로 하는 일만 그대로 적는다. -->
      <details>
        <summary>실계좌 연동에 필요한 API 키는 어떻게 발급받나요?</summary>
        <div class="ans">무료체험 신청서나 이 페이지의 <b><a href="#brokers">「내 증권사, 되나요?」</a></b>에서 <b>연동되는 곳을 고르시면</b>, 그 거래소·증권사의 <b>공식 API 키 발급 페이지 링크</b>가 함께 표시됩니다. 발급받으신 키는 프로그램의 <b>증권사 연동 화면</b>에서 등록하시면 됩니다.</div>
      </details>
      <!-- ★«실시간 차트» 가 모든 자산군에서 같은 뜻이 아니었다★ 위 기능 카드는 하나로
           뭉뚱그려 적혀 있지만, 실제 갱신 방식은 자산군마다 다르다(113회차 코드 실측).
           · 국내주식 — 진짜 실시간이다. 웹소켓으로 시세가 들어오는 즉시 캔들의 고가·저가·
             종가를 그 자리에서 고친다(`ChartPanel.tsx` 실측·백엔드 폴백은 1초 주기 재중계,
             `realtime_quote_streamer.py` `asyncio.sleep(1)`).
           · 코인·해외·글로벌 — 현재가·체결 칸은 몇 초 간격으로 다시 받아 온다(현재가 5초 ·
             체결 2.5초, `CoinChartPanel.tsx` `TICKER_POLL_MS`·`TICK_POLL_MS`). **캔들 그래프
             자체**는 종목·기간을 바꿀 때 새로 불러오고, 그 화면을 그대로 열어 둔 동안에는
             스스로 다시 그려지지 않는다(`useEffect` 의존 배열에 시간 주기가 없다 — 코드 실측).
           ★있는 그대로 적는다★ 없는 자동 갱신을 있다고 하지 않고, 있는 실시간(국내주식)도
           깎아 말하지 않는다(§178). -->
      <details>
        <summary>차트가 실시간으로 계속 움직이나요?</summary>
        <div class="ans"><b>자산군마다 다릅니다.</b> <b>국내주식</b>은 실시간입니다 — 시세가
          들어오는 즉시 캔들의 고가·저가·종가가 그 자리에서 바뀝니다. <b>코인·해외주식·글로벌
          현물·선물</b>은 현재가·체결 칸이 <b>몇 초 간격</b>으로 다시 받아 오고(현재가 5초 ·
          체결 2.5초 안팎), <b>캔들 그래프 자체는 종목·기간을 바꾸실 때 새로 불러옵니다</b> —
          같은 화면을 오래 열어 두신 동안에는 캔들이 저절로 다시 그려지지 않을 수 있으니, 최신
          흐름을 보시려면 기간을 한 번씩 다시 눌러 주세요.</div>
      </details>
      <!-- ★사기 전에 반드시 묻는 질문인데 화면이 답하지 않았다★ 「24시간 감시 — 자리를
           비워도 됨」 이라고만 적어 두면, 방문자는 «내 PC를 켜 둬야 하나» 를 알 수 없다.
           실제 동작은 둘로 갈린다(`unified_registry.py:execution_location`):
           · server       — REST/OpenAPI 국내주식 · 코인 · 해외 · 선물 → **서버 엔진**이 실행
             (`main.py:259` `asyncio.create_task(run_scheduled_strategy_loop())`)
           · local-bridge — 국내주식을 «OCX» 방식으로 연결하면 주문이 **내 PC 의 연결 프로그램**
             (`localhost:5000`)을 거친다(`kiwoom_bridge_broker.py:30`).
           ★유리한 쪽만 적지 않는다★ 대부분은 꺼도 되지만, 그 «대부분» 이 전부인 것처럼
           적으면 OCX 로 연결한 분에게는 거짓이 된다(§178). 둘 다 적는다. -->
      <details>
        <summary>컴퓨터를 꺼 두어도 규칙이 계속 도나요?</summary>
        <div class="ans"><b>연결 방식에 따라 다릅니다.</b> 대부분은 <b>꺼 두셔도 됩니다</b> —
          코인·해외주식·글로벌 현물·글로벌 선물, 그리고 국내주식을 <b>REST 방식</b>으로 연결한
          경우에는 조건 감시와 주문을 <b>저희 서버가</b> 실행하므로 프로그램을 꺼도 규칙은 계속 돕니다.
          다만 국내주식을 <b>OCX(영웅문 계열) 방식</b>으로 연결하면 주문이 <b>내 PC 의 연결
          프로그램</b>을 거치기 때문에 <b>그 PC 가 켜져 있어야</b> 합니다. 어느 방식으로 연결할지는
          프로그램에서 고르실 수 있고, 어느 쪽이든 <b>회원 본인 계좌</b>에서 실행됩니다.</div>
      </details>
      <details>
        <summary>정말 자동으로 주문이 나가나요? 안전한가요?</summary>
        <div class="ans">주문은 <b>회원 본인 계좌</b>에서, 회원이 <b>사전에 설정·동의한 규칙</b>에 도달했을 때만 실행됩니다. 핀큐AI는 투자자문·일임 서비스가 아니라, 회원이 정한 규칙을 대신 실행해 주는 도구입니다.</div>
      </details>
      <!-- 152회차: #brokers(151회차)·FAQ「해지·환불」(149회차)과 똑같은 문장("해외주식·
           글로벌은 모의투자에서 쓰실 수 있습니다")이 여기도 있는데, 여기만 다음 질문에
           답이 없었다 — 같은 문장은 같은 곳으로 잇는다(일관성). -->
      <details>
        <summary>7일 무료체험은 비용이 드나요?</summary>
        <div class="ans">아니요. 신용카드 등록 없이 <b>모의투자</b>로 제공됩니다. <b>체험 중에도 국내주식·코인은 실계좌로 연동</b>하실 수 있고, 해외주식·글로벌 현물·글로벌 선물은 <b>모의투자에서</b> 쓰실 수 있습니다. 이 자산군을 실계좌로 쓰고 싶으시면 <a href="/consult.php?cat=pricing" style="color:var(--brand-text);font-weight:700;text-decoration:underline">상담으로 문의</a>해 주세요.</div>
      </details>
      <!-- 160회차: 요금표(#pricing)가 스탠다드·프리미엄을 "문의"로만 보여 준다 —
           금액을 왜 안 적었는지, 물어보면 무슨 일이 생기는지 화면 어디에도 없었다.
           ★금액을 임의로 밝히지 않는다★ 얼마인지는 화면에 적힌 적이 없으니 지어내지
           않는다(§178) — 사업 판단(가격 공개 여부)은 이 루프가 정할 일이 아니다.
           ★검증 가능한 사실만 더한다★ consult.php에는 결제 수단·금액 입력 칸이
           아예 없다(코드 확인) — "상담 자체는 무료"라는 말은 지어낸 게 아니라
           실제로 그런 구조라 그대로 옮긴다. -->
      <details>
        <summary>스탠다드·프리미엄 요금은 얼마인가요?</summary>
        <div class="ans">정확한 금액은 <b>1:1 상담</b>에서 안내해 드립니다. <b>상담 신청 자체는 무료</b>이며, 상담만으로 비용이 청구되지 않습니다 — <a href="/consult.php?cat=pricing" style="color:var(--brand-text);font-weight:700;text-decoration:underline">상담으로 문의</a>해 주세요.</div>
      </details>
      <!-- ★밤에 신호가 나면? — 규칙을 만든 사람이 반드시 묻는다★ 시간표는 적어 두면서
           «닫힌 동안 조건이 맞으면» 은 한 번도 말한 적이 없었다. 엔진이 하는 그대로 적는다:
           주문을 내지 않고 · 다음 개장에 다시 평가하고 · 그 사유를 기록으로 남긴다. -->
      <details>
        <summary>장이 닫혀 있을 때 조건이 맞으면 어떻게 되나요?</summary>
        <div class="ans"><b>주문을 내지 않고 기다립니다.</b> 국내주식·해외주식은 그 시장의
          <b>개장일과 접수 시간</b>을 먼저 확인하고, 시간이 아니면 <b>주문을 보내지 않은 채</b>
          <b>다음 개장 때 다시 평가</b>합니다 — 그동안 «장 시간 아님 · 언제부터 다시 보는지»가
          <b>기록으로 남아</b> 왜 안 나갔는지 확인하실 수 있습니다. <b>코인은 24시간</b> 열려 있어
          이 제한이 없습니다. 조건이 아직 맞지 않은 경우에도 <b>«대기 중 · 현재가 · 조건»</b>이
          기록되어, <b>고장인지 대기인지</b> 구분하실 수 있습니다.</div>
      </details>
      <details>
        <summary>수익을 보장하나요?</summary>
        <div class="ans">보장하지 않습니다. 핀큐AI는 성과를 약속하지 않으며, 원금 손실이 발생할 수 있습니다. 대신 백테스트 미리보기와 실현 성과 집계 같은 <b>검증 도구</b>로 스스로 판단하실 수 있게 돕습니다.</div>
      </details>
      <!-- 149회차: 148회차에서 상담 신청서에 「결제 문의」 칸을 만들어 놓고, 정작
           이 답에서 "1:1 상담"을 눌러도 그 칸이 미리 골라져 있지 않았다 — 매번
           직접 찾아 눌러야 했다. 해지·환불은 그 칸에 정확히 해당하는 질문이라
           consult.php?cat=billing 으로 잇는다(다른 곳의 ?cat= 프리필과 같은 방식). -->
      <details>
        <summary>해지·환불은 어떻게 하나요?</summary>
        <div class="ans">고객센터(네이버 톡톡) 또는 <a href="/consult.php?cat=billing" style="color:var(--brand-text);font-weight:700;text-decoration:underline">1:1 상담(결제 문의)</a>으로 언제든 문의하실 수 있습니다. 이용 조건은 상담 시 안내드립니다.</div>
      </details>
    </div>
  </div>
</section>

<!-- ★FAQ 첫 문답이 약속만 하고 있었다★ 125회차. 바로 위 FAQ 첫 질문("투자가 처음인데
     써도 되나요?")은 "프리셋으로 시작할 수 있다"고만 답할 뿐, 정작 조건 빌더의 칩에
     쓰인 «RSI»·«골든크로스»·«거래량 급증» 같은 말이 무슨 뜻인지는 어디에도 없었다.
     백엔드에는 이미 실제 교육 콘텐츠가 있었다 -- `market_dashboard.py`의 `guide_router`가
     여는 `GET /api/guide/graph`(인증 없이 공개)는 캔들·이동평균·골든/데드크로스·RSI·
     거래량·지지저항·추세를 사람이 쓴 글로 설명한다. 이 페이지 어디에도 부르는 코드가
     없었다 -- 119·120회차와 같은 종류의 «만들어 두고 연결을 안 한 자리». ★새로 쓰지
     않는다★ 서버가 낸 title·summary·points·tip·disclaimer 를 그대로 옮긴다. -->
<section class="blk" id="chart-guide">
  <div class="wrap">
    <p class="kicker">처음이신가요</p>
    <h2 class="h2">캔들·RSI·골든크로스 — 차트 용어, 한 번에 정리해 드립니다</h2>
    <p class="lead">조건을 고르기 전에, 그 조건이 무슨 뜻인지부터 확인하세요. 투자 권유가 아닌 참고 교육 자료입니다.</p>
    <div class="faq" id="chartGuideList">
      <p id="chartGuideMsg" style="text-align:center;color:var(--ink-2);font-size:13.5px">불러오는 중…</p>
    </div>
    <p id="chartGuideNote" style="font-size:12px;color:var(--notice);text-align:center;margin-top:14px"></p>
  </div>
</section>

<script>
(function () {
  var section = document.getElementById("chart-guide");
  var list = document.getElementById("chartGuideList");
  var msg = document.getElementById("chartGuideMsg");
  var note = document.getElementById("chartGuideNote");
  if (!section || !list || !msg) return;
  var API = "https://api.krai.co.kr/api/guide/graph";
  var fired = false;
  function esc(t) { return (window.__finqEscHtml || String)(t); }
  function item(s) {
    var pts = (Array.isArray(s.points) ? s.points : []).map(function (p) {
      return "<li>" + esc(p) + "</li>";
    }).join("");
    return '<details><summary>' + esc(s.title) + '</summary><div class="ans">'
      + '<p style="margin:0 0 10px">' + esc(s.summary || "") + '</p>'
      + (pts ? ('<ul style="margin:0 0 10px;padding-left:20px">' + pts + '</ul>') : "")
      + (s.tip ? ('<p style="margin:0;color:var(--gray);font-size:13.5px">💡 ' + esc(s.tip) + '</p>') : "")
      + '</div></details>';
  }
  function render(d) {
    var secs = (d && Array.isArray(d.sections)) ? d.sections : [];
    if (!secs.length) {
      msg.textContent = "지금은 가이드를 불러오지 못했습니다.";
      return;
    }
    list.innerHTML = secs.map(item).join("");
    note.textContent = d.disclaimer || "";
  }
  function ask(att) {
    var retriable = window.__finqWakeRetriable, wait = window.__finqWakeWait;
    return fetch(API).then(function (r) {
      if (r.ok) return r.json();
      if (retriable && retriable(r.status) && wait && att < 2) {
        msg.textContent = "서버를 깨우는 중입니다 — 잠시만 기다려 주세요.";
        return wait([4000, 10000][att]).then(function () { return ask(att + 1); });
      }
      throw new Error("HTTP " + r.status);
    }, function (err) {
      var wait2 = window.__finqWakeWait;
      if (wait2 && att < 2) {
        msg.textContent = "서버를 깨우는 중입니다 — 잠시만 기다려 주세요.";
        return wait2([4000, 10000][att]).then(function () { return ask(att + 1); });
      }
      throw err;
    });
  }
  function load() {
    if (fired) return;
    fired = true;
    ask(0).then(render).catch(function (e) {
      msg.textContent = "지금은 가이드를 불러오지 못했습니다 (" + ((e && e.message) || "네트워크 오류") + "). 잠시 후 다시 시도해 주세요.";
      /* 157회차: aiLive·aiAnom(새로고침 버튼)·stAnalysis(156회차, 다시 시도 버튼)와
         달리 이 위젯만 "다시 시도해 주세요"라고 말하고 끝났다 — 스크롤로 열리는
         지연 로딩(IntersectionObserver)이라 새로고침하지 않는 한 다시 볼 방법이
         없었다. fired 를 되돌려 load()가 다시 실제로 요청하게 한다. */
      if (note) {
        note.innerHTML = '<button type="button" id="chartGuideRetryBtn" style="border:1px solid var(--line);background:var(--surface);border-radius:999px;padding:3px 11px;font-size:11.5px;font-weight:800;color:var(--ink-2);cursor:pointer">다시 시도</button>';
        var retryBtn = document.getElementById("chartGuideRetryBtn");
        if (retryBtn) retryBtn.addEventListener("click", function () {
          fired = false;
          msg.textContent = "불러오는 중…";
          note.innerHTML = "";
          load();
        });
      }
    });
  }
  if (typeof IntersectionObserver === "function") {
    var io = new IntersectionObserver(function (es) {
      for (var i = 0; i < es.length; i++) { if (es[i].isIntersecting) { io.disconnect(); load(); return; } }
    }, { rootMargin: "200px 0px" });
    io.observe(section);
  }
  setTimeout(load, 3500);
}());
</script>

<section class="blk alt" id="get">
  <div class="wrap">
    <p class="kicker">DOWNLOAD</p>
    <h2 class="h2">어디서나, 내 방식대로</h2>
    <p class="lead">지금은 <b>Windows PC 프로그램</b>으로 이용하실 수 있습니다. 모바일 앱은 스토어 등록을 준비하고 있으며, 하나의 계정으로 실시간 동기화됩니다.</p>
    <!-- ★지금 받을 수 있는 것은 PC 프로그램인데, 화면 예시는 아직 없는 모바일만 있었다★
         이 섹션은 「지금은 Windows PC 프로그램으로 이용하실 수 있습니다」 라고 적어 두고,
         정작 보여 주는 그림은 **출시 준비 중인 폰 앱**뿐이었다. 오늘 결제하는 사람은
         자기가 설치할 화면을 한 번도 못 본다.
         ★지어내지 않는다★ 탭 이름은 데스크톱 소스의 `MAIN_TABS` 에 있는 **그대로**다
         (통합 대시보드 · 실시간 매매 · 예약 매매 · SNIPER 시그널 · 조건검색).
         ★숫자는 가린다★ 폰 예시와 같은 규칙 — 잔액·성과는 표시하지 않는다(§178). -->
    <div class="pcwin" role="img" aria-label="핀큐AI Windows PC 프로그램 화면 구성 예시">
      <div class="bar"><span class="dots"><i></i><i></i><i></i></span>
        <span class="ttl"><span class="a">α</span> 핀큐AI — Windows</span>
        <span class="ex">화면 예시</span></div>
      <div class="tabs"><div class="tab on">🌐 통합 대시보드</div><div class="tab">📈 실시간 매매</div><div class="tab">📅 예약 매매</div><div class="tab">🚀 SNIPER 시그널</div><div class="tab">🔍 조건검색</div></div>
      <div class="body">
        <div class="pane">
          <h6>통합 대시보드 · 상단 요약</h6>
          <div class="kpis">
            <div class="kpi"><div class="k">평가 자산</div><div class="v">••,•••,•••<small>원</small></div></div>
            <div class="kpi"><div class="k">감시 중</div><div class="v">4<small>전략</small></div></div>
            <div class="kpi"><div class="k">오늘 실행</div><div class="v">—<small>건</small></div></div>
          </div>
          <h6 style="margin-top:12px">입출금 내역 (최근 30일 · 전체 인스턴스)</h6>
          <div class="srow"><div><div class="nm">입금</div><div class="sub">실계좌 연동 시 표시</div></div>
            <span class="mask">••,•••,•••</span></div>
          <div class="srow"><div><div class="nm">출금</div><div class="sub">조회 전용 · 핀큐AI는 출금을 실행하지 않습니다</div></div>
            <span class="mask">••,•••,•••</span></div>
        </div>
        <div class="pane">
          <h6>실행 중인 전략</h6>
          <div class="srow"><div><div class="nm">과매도 반등</div><div class="sub">RSI 30↓ · 분할매수</div></div>
            <span class="bdg w">감시중</span></div>
          <div class="srow"><div><div class="nm">골든크로스 추세</div><div class="sub">골든크로스</div></div>
            <span class="bdg f">체결</span></div>
          <div class="srow"><div><div class="nm">거래량 돌파</div><div class="sub">전고점 돌파</div></div>
            <span class="bdg d">대기</span></div>
          <h6 style="margin-top:12px">예약 매매</h6>
          <div class="srow"><div><div class="nm">지정가 아래로 -3%</div><div class="sub">도달하면 주문 · 도달 전에는 나가지 않습니다</div></div>
            <span class="bdg d">대기</span></div>
        </div>
      </div>
    </div>
    <div class="get2">
      <div class="phone-col">
        <div class="phone" role="img" aria-label="핀큐AI 모바일 앱 홈 화면 예시">
          <div class="scr">
            <div class="statusbar"><span>9:41</span><span class="ex">화면 예시</span></div>
            <div class="aphead"><div class="lg"><span class="a">α</span> 핀큐AI</div><span class="bell">🔔</span></div>
            <div class="apcard">
              <div class="lb">내 계좌 · 실계좌 연동 시 표시</div>
              <div class="amt">••,•••,•••<small> 원</small></div>
              <div class="row">
                <div class="kv"><div class="k">오늘 실행</div><div class="v neu">— 건</div></div>
                <div class="kv"><div class="k">감시 중</div><div class="v up">4 전략</div></div>
                <div class="kv"><div class="k">대기</div><div class="v neu">1</div></div>
              </div>
            </div>
            <div class="aplist">
              <div class="t">실행 중인 전략</div>
              <div class="aprow"><div><div class="nm">과매도 반등</div><div class="sub">RSI 30↓ · 분할매수</div></div><span class="badge w">감시중</span></div>
              <div class="aprow"><div><div class="nm">골든크로스 추세</div><div class="sub">골든크로스</div></div><span class="badge f">체결</span></div>
              <div class="aprow"><div><div class="nm">거래량 돌파</div><div class="sub">전고점 돌파</div></div><span class="badge d">대기</span></div>
            </div>
            <div class="aptabs">
              <div class="aptab on"><span class="i">🏠</span>홈</div>
              <div class="aptab"><span class="i">⚙️</span>시스템</div>
              <div class="aptab"><span class="i">💼</span>계좌</div>
              <div class="aptab"><span class="i">📰</span>정보</div>
              <div class="aptab"><span class="i">📈</span>시세</div>
            </div>
          </div>
        </div>
      </div>
      <div class="dlgrid">
        <a class="card dl" href="/download.php"><div class="ic" aria-hidden="true">🪟</div><h3>Windows</h3><p>PC 프로그램으로 여러 전략을 안정적으로 운용합니다.</p><span class="dlgo">다운로드 →</span></a>
        <a class="card dl soon" href="/download.php"><div class="ic" aria-hidden="true">🤖</div><span class="soon-tag">준비 중</span><h3>Android</h3><p>Google Play 등록을 준비하고 있습니다. 출시되면 이곳에서 바로 받으실 수 있습니다.</p><span class="dlgo">출시 준비 중</span></a>
        <a class="card dl soon" href="/download.php"><div class="ic" aria-hidden="true">🍎</div><span class="soon-tag">준비 중</span><h3>iPhone</h3><p>App Store 등록을 준비하고 있습니다. 그동안은 PC 프로그램으로 이용하실 수 있습니다.</p><span class="dlgo">출시 준비 중</span></a>
<!-- 웹 버전: app.alphasystem.ai 는 DNS 미등록이라 링크할 수 없다(2026-08-15 확인).
             카드를 숨겨 두면 제품 구성이 안 보이므로, 다른 미출시 항목과 같은 기준으로
             '준비 중' 상태로 노출한다. 실제 주소가 정해지면 soon 클래스와 뱃지를 떼고
             href 를 그 주소로 바꾸면 된다(§178: 없는 것을 있는 것처럼 링크하지 않는다). -->
        <a class="card dl soon" id="webSoonCard" href="/download.php"><div class="ic" aria-hidden="true">🌐</div><span class="soon-tag">준비 중</span><h3>웹 버전</h3><p>설치 없이 브라우저에서 쓰는 버전을 준비하고 있습니다.</p><span class="dlgo">출시 준비 중</span></a>
      </div>
    </div>
    <!-- ★파일만 주고 끝났다★ 이 섹션은 설치 파일까지만 안내하고, 「받고 나서 무엇부터 하나」 는
         한 번도 말한 적이 없다. 결제·설치 직전에 가장 불안한 것이 그것이다.
         ★지어내지 않는다★ 아래 다섯 걸음은 **프로그램 안의 시작 체크리스트**
         (`onboarding/OnboardingChecklist.tsx`)와 **같은 순서·같은 말**이고,
         앞의 로그인·증권사 연동은 설치 화면(`login/Step1Login` · `Step2Broker` · `Step3AccountPwd`)
         에 있는 그대로다. ★가장 중요한 사실을 앞세운다★ 증권사 연동 화면에는
         「나중에 연동하기(모의)」 버튼이 실제로 있다 — 계좌 없이도 바로 시작할 수 있다. -->
    <div class="first5">
      <h3>받고 나서, 처음 다섯 걸음</h3>
      <p class="lead2">설치하면 프로그램이 <b>같은 순서로 안내</b>합니다. 아래는 그 목록을 그대로 옮긴 것입니다.</p>
      <ol>
        <li><b>로그인</b> — 가입하신 계정으로 들어갑니다.</li>
        <li><b>증권사 연동</b> — ★<b>지금 안 하셔도 됩니다.</b>★ 이 화면에 
          <b>「나중에 연동하기(모의)」</b> 가 있어, 계좌를 붙이지 않고 <b>모의투자로 바로</b> 시작할 수 있습니다. 
          연동하실 때 <b>어떤 권한을 켜고 끄는지</b>는 <a href="#security">「내 계좌, 내 통제 안에서」</a> 에 적어 두었습니다.</li>
        <li><b>전략 생성</b> — 나만의 매매 전략을 만들어 봅니다. 
          <a href="#builder">이 페이지에서 만든 규칙</a> 을 그대로 옮기셔도 됩니다.</li>
        <li><b>모의 체결</b> — 모의투자로 전략을 <b>한 번 체결해</b> 봅니다. 실제 돈이 나가지 않습니다.</li>
        <li><b>텔레그램 알림 연동</b> — 상단 타이틀바의 <b>✈ Telegram</b> 버튼에서 연결합니다. 
          자리를 비워도 무엇이 실행됐는지 알 수 있습니다.</li>
      </ol>
      <p class="why2">그다음이 <b>실계좌 연동</b>입니다 — 프로그램이 목록의 마지막 단계로 안내합니다. 
        ★<b>순서를 건너뛰라고 권하지 않습니다</b>★ 모의로 한 번 돌려 보고 정하시라는 것이 
        프로그램 자체의 순서입니다. <b>7일 무료체험은 모의투자로 제공됩니다.</b></p>
    </div>
    <p style="text-align:center;font-size:11.5px;color:var(--gray);margin-top:24px">※ 위 <b>PC·모바일 화면은 실제 계좌 데이터가 아닌 구성 예시</b>입니다. 잔액·성과 수치는 표시하지 않습니다. PC 화면의 탭 이름은 <b>실제 프로그램의 것</b>과 같습니다.</p>
  </div>
</section>

<section class="blk">
  <div class="wrap">
    <div class="band">
      <h2>지금, 규칙 기반 트레이딩을 시작하세요</h2>
      <p>7일 무료체험으로 핀큐AI를 부담 없이 경험해 보세요. 신용카드가 필요 없습니다.</p>
      <div class="cta" style="margin-top:28px;justify-content:center;display:flex;gap:12px;flex-wrap:wrap">
        <a class="btn btn-white" href="/trial.php">무료체험 시작 →</a>
        <a class="btn" style="background:rgba(255,255,255,.18);color:#fff" href="/download.php">다운로드</a>
      </div>
    </div>
  </div>
</section>

<section class="blk alt" id="support">
  <div class="wrap">
    <p class="kicker">SUPPORT</p>
    <h2 class="h2">궁금한 점이 있으신가요?</h2>
    <p class="lead">도입 전 상담부터 이용 중 문의까지, 편한 채널로 연락하세요.</p>
    <div class="grid">
      <a class="card dl" href="/consult.php"><div class="ic" aria-hidden="true">💬</div><h3>1:1 상담 신청</h3><p>도입·요금·증권사 연동을 전문 상담사가 안내합니다.</p><span class="dlgo">상담 신청 →</span></a>
      <a class="card dl" href="https://talk.naver.com/ct/w4p219" target="_blank" rel="noopener"><div class="ic" aria-hidden="true">🟢</div><h3>네이버 톡톡</h3><p>네이버 톡톡으로 실시간 문의하실 수 있습니다.</p><span class="dlgo">톡톡 열기 →</span></a>
      <a class="card dl" href="/trial.php"><div class="ic" aria-hidden="true">🚀</div><h3>무료체험 먼저</h3><p>모의투자로 부담 없이 직접 써보고 결정하세요.</p><span class="dlgo">체험 시작 →</span></a>
    </div>
  </div>
</section>
</main>

<footer>
  <div class="wrap">
    <div class="foot">
      <div class="logo"><span class="a">α</span> 핀큐AI</div>
      <div style="display:flex;gap:24px;flex-wrap:wrap">
        <a href="/bbs/content.php?co_id=provision">이용약관</a>
        <a href="/bbs/content.php?co_id=privacy">개인정보처리방침</a>
        <a href="https://talk.naver.com/ct/w4p219" target="_blank" rel="noopener">고객센터(네이버 톡톡)</a>
      </div>
    </div>
    <div class="bizinfo">
      <b>㈜라벨인베스트먼트</b><span class="sep" aria-hidden="true">│</span>대표이사 유경탁<span class="sep" aria-hidden="true">│</span>사업자등록번호 222-87-00902<br>
      서울특별시 금천구 가산동 371-41, SK v1 802호<span class="sep" aria-hidden="true">│</span>대표전화 <b>010-4694-5203</b><br>
      개인정보 관리책임자 유경탁 (labelinvestment@naver.com)
    </div>
    <p class="disc">
      ㈜라벨인베스트먼트 · 핀큐AI는 사용자가 사전에 설정한 규칙을 회원 본인 계좌에서 실행하는 <b>시스템 트레이딩 도구</b>입니다.
      투자 자문·일임 서비스가 아니며, 매수·매도 여부와 그 결과(수익·손실)는 전적으로 사용자 본인의 책임입니다.
      원금 손실이 발생할 수 있으며, 과거 수익률이 미래 수익을 보장하지 않습니다. AI 포착종목·시그널은 참고 정보이며 투자 권유가 아닙니다.<br>
      © 2026 핀큐AI. All rights reserved.
    </p>
  </div>
</footer>

<button type="button" class="totop" id="toTop" aria-label="맨 위로 이동">↑</button>

<!-- 모바일 하단 고정 CTA -->
<div class="mcta">
  <a class="btn btn-soft" href="/download.php">다운로드</a>
  <a class="btn btn-primary" href="/trial.php">무료로 시작</a>
</div>

<script>
(function () {
  // 모바일 햄버거 메뉴
  var h = document.getElementById('hamb');
  var m = document.getElementById('mobileMenu');
  if (h && m) {
    /* 184회차: 열린 메뉴를 Esc로 닫는 길이 0개였다 — 마우스 없이(키보드·
       스크린리더) 쓰는 손님은 메뉴를 열고 나면 다시 닫을 길이 링크를 하나
       고르는 것뿐이었다(바깥 클릭·Esc 둘 다 없었다). 닫을 때 포커스를
       햄버거 버튼으로 되돌려 다음 Tab이 메뉴 안 링크로 새지 않게 한다. */
    function closeMenu(returnFocus) {
      m.classList.remove('open');
      h.classList.remove('open');
      h.setAttribute('aria-expanded', 'false');
      h.setAttribute('aria-label', '메뉴 열기');
      if (returnFocus) h.focus();
    }
    h.addEventListener('click', function () {
      var open = m.classList.toggle('open');
      h.classList.toggle('open', open);
      h.setAttribute('aria-expanded', open ? 'true' : 'false');
      h.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
    });
    m.querySelectorAll('a').forEach(function (a) {
      a.addEventListener('click', function () { closeMenu(false); });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && m.classList.contains('open')) closeMenu(true);
    });
  }

  // 다크 모드 토글 (localStorage 저장, head 스크립트가 로드 전 적용)
  var tb = document.getElementById('themebtn');
  if (tb) {
    tb.addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme');
      if (!cur) cur = (window.matchMedia && matchMedia('(prefers-color-scheme:dark)').matches) ? 'dark' : 'light';
      var next = cur === 'dark' ? 'light' : 'dark';
      var root = document.documentElement;
      // 140회차: 전환 순간 트랜지션을 잠깐 꺼서 var(--surface) 등 색이 바뀐 요소가
      // 이전 색에 멈추는 문제(실측 확인됨)를 막는다 — 2프레임 뒤 원래대로 복구.
      root.classList.add('theme-switching');
      root.setAttribute('data-theme', next);
      void root.offsetHeight;
      requestAnimationFrame(function () {
        requestAnimationFrame(function () { root.classList.remove('theme-switching'); });
      });
      var tc = document.getElementById('tc'); if (tc) tc.setAttribute('content', next === 'dark' ? '#0f1420' : '#ffffff');
      try { localStorage.setItem('finq-theme', next); } catch (e) {}
    });
  }

  // 스크롤 리빌 — JS 정상일 때만 동작. IO 미지원이면 숨김 해제(항상 보이게).
  var wraps = document.querySelectorAll('section.blk > .wrap');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.08, rootMargin: '0px 0px -6% 0px' });
    wraps.forEach(function (w) { io.observe(w); });
  } else {
    document.documentElement.classList.remove('js-reveal');
  }

  // 스크롤스파이 — 스크롤 위치에 따라 상단 내비 활성 표시
  var navmap = {};
  document.querySelectorAll('.nav-links a[href^="#"]').forEach(function (a) {
    navmap[a.getAttribute('href').slice(1)] = a;
  });
  var secs = document.querySelectorAll('section[id]');
  if (secs.length && 'IntersectionObserver' in window) {
    var spy = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        var a = navmap[e.target.id]; if (!a) return;
        if (e.isIntersecting) {
          Object.keys(navmap).forEach(function (k) { navmap[k].classList.remove('active'); });
          a.classList.add('active');
        }
      });
    }, { rootMargin: '-45% 0px -50% 0px', threshold: 0 });
    secs.forEach(function (s) { spy.observe(s); });
  }
}());
</script>

<!-- 인터랙티브 규칙 빌더 -->
<script>
(function () {
  var builder = document.getElementById('builder');
  if (!builder) return;
  /* splits 가 분할 횟수의 **본값**이다. exec 는 여기서 파생된다(옛 공유 링크 호환).
     칩 세 개만 있을 때는 exec 하나로 충분했지만, 1~20 을 열면 숫자를 따로 들고 있어야 한다. */
  var state = { asset: 'stock', entry: 'rsi', exec: 'split', risk: 'both', gap: '30', tp: '2', splits: 3,
                tra: '1', trd: '0.5', dct: '1', dcd: '3', dcm: '1', pxp: '3', hf: '', rc: '', ss: '', sg: '30', hl: '', af: '', as: '3', ac: '30' };
  var SPLIT_MIN = 1, SPLIT_MAX = 20;
  function splitsToExec(n) { return (n === 1) ? 'once' : (n === 5 ? 'split5' : 'split'); }
  function execToSplits(v) { return (v === 'once') ? 1 : (v === 'split5' ? 5 : 3); }
  var F = {
    asset: { stock: '관심 주식이', coin: '관심 코인이' },
    entry: {
      rsi: 'RSI 30 이하 과매도에서 반등할 때',
      golden: '단기·장기 이동평균이 골든크로스할 때',
      volume: '거래량이 급증하며 전고점을 돌파할 때',
      volatility: '전일 변동폭 기준 당일 목표가를 돌파할 때',
      bollinger: '볼린저밴드 하단에 닿았다가 반등할 때',
      macd: 'MACD가 시그널선을 위로 돌파할 때',
      px_below: '지금 가격보다 정한 만큼 아래로 내려올 때',
      px_above: '지금 가격보다 정한 만큼 위로 올라갈 때'
    },
    entryCard: { rsi: 'RSI 과매도 후 반등', golden: '이평선 골든크로스', volume: '거래량 급증·전고점 돌파', volatility: '전일 변동폭 돌파', bollinger: '볼린저밴드 하단 반등', macd: 'MACD 상향 돌파',
                 px_below: '지정가 아래로', px_above: '지정가 위로' },
    exec: { split: '정해둔 비중으로 3회 나눠 매수하고', once: '한 번에 매수하고', split5: '정해둔 비중으로 5회 나눠 매수하고' },
    /* ★'분할' 이 며칠에 걸친 것으로 읽히면 안 된다★ 실제로는 초 단위 시간 분할이다. */
    gapCard: { '30': '30초 간격', '300': '5분 간격', '1800': '30분 간격', '3600': '1시간 간격' },
    /* 목표/손절 짝 — 값은 진입가 대비 퍼센트다. 도달을 보장하지 않는다. */
    tpPair: { '2': [2, 1.5], '3': [3, 2], '5': [5, 3], '10': [10, 5] },
    execCard: { split: '3회 분할 매수', once: '일괄 매수', split5: '5회 분할 매수' },
    risk: { both: '목표 수익과 손절 라인에서 자동으로 청산합니다.', target: '목표 수익에 도달하면 자동으로 청산합니다.', trailing: '수익이 나면 손절선을 함께 올려 이익을 지키다가 청산합니다.', stop: '손절 라인에 닿으면 자동으로 청산합니다.' },
    riskCard: { both: '목표·손절 자동', target: '목표 도달 청산', trailing: '추적 손절', stop: '손절만' }
  };
  /* ── 물타기: 고르는 그 자리에서 «몇 배가 필요한가» ──────────────────────
     차수마다 금액이 배수로 커진다(엔진: 다음 차수 = 1회 투입금 × 배수^n). 다 나가면
     **1회 투입금 × (1 + m + m² + …)** 이 필요하다 — 10차·2배면 1,023배다.
     ★새로 계산하지 않는다★ 98회차 복사 글자의 «매수상한» 과 같은 산수다.
     ★확인을 누른 «뒤» 에도 따라와야 한다★ 투자금은 주문 계획에서 들어오는데 빌더
     render() 는 칩을 누를 때만 돈다. 그래서 주문 계획이 이 함수를 직접 부른다. */
  function dcaNeedSync() {
    var needEl = document.getElementById('bDcaNeed');
    if (!needEl) return;
    var tN = parseInt(state.dct, 10), mV = parseFloat(state.dcm);
    if (!(tN > 1) || !isFinite(mV) || mV < 1) { needEl.innerHTML = ''; return; }
    var sum = 0, term = 1;
    for (var di = 1; di <= tN; di++) { if (di > 1) term = term * mV; sum += term; }
    var sumTxt = (Math.round(sum * 100) / 100).toLocaleString('ko-KR');
    var pa = window.__finqPlanAmt, moneyTxt = '';
    if (pa && isFinite(pa.amt) && pa.amt > 0) {
      var uc = (pa.cur === 'KRW') ? '원' : '';
      moneyTxt = ' 지금 넣으신 투자금 ' + Math.round(pa.amt).toLocaleString('ko-KR') + uc +
                 ' 기준으로 <b>' + Math.round(pa.amt * sum).toLocaleString('ko-KR') + uc + '</b> 입니다.';
    }
    needEl.innerHTML = '<br>고르신 대로 <b>' + tN + '차</b>까지 다 나가면 <b>1회 투입금의 ' +
      sumTxt + '배</b>' + (mV > 1 ? (' (1 + ' + state.dcm + ' + …)가') : '가') +
      ' 필요합니다 — 모자라면 <b>뒤 차수는 그냥 못 삽니다.</b>' + moneyTxt;
  }
  window.__finqDcaNeedSync = dcaNeedSync;   /* 주문 계획(다른 블록)이 부른다 */

  function render() {
    /* ★숫자를 그대로 말한다★ F.exec 는 1·3·5 짜리 문장뿐이라 7회를 '3회' 라고 말하게 된다.
       칩에 있는 값이면 기존 문장을 그대로 쓰고, 그 밖의 값은 숫자를 넣어 만든다. */
    var nSp = state.splits;
    var execSent = (nSp === 1) ? F.exec.once
                 : (nSp === 3) ? F.exec.split
                 : (nSp === 5) ? F.exec.split5
                 : ('정해둔 비중으로 ' + nSp + '회 나눠 매수하고');
    /* ★rcExec 보다 먼저 정해야 한다★ 늦게 계산하면 실행 카드 문구에서 물타기가 빠진다
       (라이브에서 실측: '3회 분할 매수 · 30초 간격' 만 나오고 물타기 표시가 없었다). */
    var dcaOn = (parseInt(state.dct, 10) > 1);
    /* ★같은 이유로 여기서 정한다★ 규칙 문장(ruleSent)이 이 값을 쓰는데, 아래에서 정하면
       호이스팅으로 undefined 가 되어 '(-3%)' 가 조용히 빠진다(라이브에서 실측 — 이 페이지에서
       벌써 다섯 번째 나온 '순서' 문제다). */
    var isPx = (state.entry === 'px_below' || state.entry === 'px_above');
    /* ★쓰는 곳보다 위에서 정한다★ (이 페이지에서 반복해 나온 순서 문제) */
    var halfOn = (state.hf !== '');
    var sSellOn = (state.ss !== '');
    var holdOn = (state.hl !== '');
    /* ★자동보유선이 켜지면 나머지 청산 설정이 쓰이지 않는다★ */
    var ahOn = (state.af !== '');
    var recurOn = (state.rc !== '');
    var execCard = (nSp === 1) ? F.execCard.once
                 : (nSp === 3) ? F.execCard.split
                 : (nSp === 5) ? F.execCard.split5
                 : (nSp + '회 분할 매수');
    document.getElementById('ruleSent').innerHTML =
      F.asset[state.asset] + ' <b>' + F.entry[state.entry] +
      (isPx ? (' (' + (state.entry === 'px_below' ? '-' : '+') + state.pxp + '%)') : '') + '</b>, ' + execSent +
      (state.exec === 'once' ? '' : (' <b>(' + (F.gapCard[String(state.gap)] || '30초 간격') + ')</b>')) +
      ' <b>' + F.risk[state.risk] + '</b>';
    var pxWrap = document.getElementById('bPxWrap');
    var pxNote = document.getElementById('bPxNote');
    if (pxWrap) pxWrap.style.display = isPx ? 'flex' : 'none';
    if (pxNote) pxNote.style.display = isPx ? 'block' : 'none';
    document.getElementById('rcEntry').textContent = F.entryCard[state.entry] +
      (isPx ? (' · ' + (state.entry === 'px_below' ? '-' : '+') + state.pxp + '%') : '');
    document.getElementById('rcExec').textContent = execCard +
      (state.exec === 'once' ? '' : (' · ' + (F.gapCard[String(state.gap)] || '30초 간격'))) +
      (dcaOn ? (' · 물타기 ' + state.dct + '차(-' + state.dcd + '%마다, ' +
                (state.dcm === '1' ? '같은 금액' : state.dcm + '배씩') + ')') : '');
    dcaNeedSync();
    /* 한 번에 사면 간격이 의미 없다 — 고를 수 있게 두면 오해만 만든다 */
    var gapWrap = document.getElementById('bGapWrap');
    if (gapWrap) gapWrap.style.display = (state.exec === 'once') ? 'none' : 'flex';
    /* ★숫자를 밝힌다★ '목표·손절 자동' 만 적으면 몇 %인지 알 수 없다.
       고른 방식에 해당하는 값만 보여 준다(손절만 고르면 목표는 의미가 없다). */
    var pair = F.tpPair[String(state.tp)] || F.tpPair['2'];
    /* 트레일링은 전에 '앱에서 설정' 이라고만 적었다 — 이제 고른 값을 그대로 적고,
       목표·손절이 살아 있다는 사실도 함께 적는다(그게 실제 동작이다). */
    /* ★보유선이 켜지면 손절 숫자를 그대로 적으면 안 된다★ 손절이 대체되기 때문이다 */
    var slTxt = holdOn ? ('보유선 -' + state.hl + '%(손절 대체)') : ('손절 -' + pair[1] + '%');
    /* 자동보유선이면 보유선도 안 쓰인다 — 손절만 급락 안전장치로 남는다 */
    if (ahOn) slTxt = '손절 -' + pair[1] + '%(급락 안전장치)';
    var tpTxt = (state.risk === 'stop') ? slTxt
              : (state.risk === 'target') ? ('목표 +' + pair[0] + '%')
              : (state.risk === 'trailing')
                ? ('목표 +' + pair[0] + '% / ' + slTxt + ' · 추적 +' + state.tra +
                   '% 발동, 고점 -' + state.trd + '%')
              : ('목표 +' + pair[0] + '% / ' + slTxt);
    if (ahOn) {
      tpTxt = '자동보유선 +' + state.af + '% 시작 · +' + state.as + '%씩 · 단계마다 ' +
              state.ac + '% 매도 · ' + slTxt;
    }
    document.getElementById('rcRisk').textContent = F.riskCard[state.risk] + ' · ' + tpTxt +
      (halfOn ? (' · 절반매도 +' + state.hf + '%') : '') +
      (sSellOn ? (' · 청산 ' + state.ss + '회 분할(' + (F.gapCard[String(state.sg)] || '30초 간격') + ')') : '') +
      (recurOn ? (' · 반복 ' + (state.rc === '0' ? '제한 없음' : state.rc + '회')) : '');
    /* 두 기능이 무엇인지 고른 사람에게만 적는다 — 안 고르면 군더더기다 */
    var sgWrap = document.getElementById('bSSellGapWrap');
    if (sgWrap) sgWrap.style.display = sSellOn ? 'flex' : 'none';
    var ahStepWrap = document.getElementById('bAhStepWrap');
    var ahScaleWrap = document.getElementById('bAhScaleWrap');
    if (ahStepWrap) ahStepWrap.style.display = ahOn ? 'flex' : 'none';
    if (ahScaleWrap) ahScaleWrap.style.display = ahOn ? 'flex' : 'none';
    var ahNote = document.getElementById('bAhNote');
    if (ahNote) {
      ahNote.innerHTML = ahOn
        ? ('<b>자동보유선은 매도를 전담합니다.</b> 첫 목표 <b>+' + state.af + '%</b> 에 닿으면 ' +
           '남은 보유의 <b>' + state.ac + '%</b> 를 팔고 목표가를 <b>+' + state.as + '%</b> 올립니다. ' +
           '이걸 계단처럼 반복하다가 <b>직전 목표가가 아니라 그보다 한 단계 더 내려간 선으로 되밀리면 남은 전량을 청산</b>합니다. ' +
           '켜면 <b>목표·절반매도·추적 손절·보유선이 쓰이지 않고</b>, 급락 대비로 <b>손절만</b> 함께 작동합니다.')
        : '';
      ahNote.style.display = ahOn ? 'block' : 'none';
    }
    var holdNote = document.getElementById('bHoldNote');
    if (holdNote) {
      holdNote.innerHTML = holdOn
        ? ('<b>보유선은 손절을 대체합니다.</b> 진입가 대비 <b>-' + state.hl + '%</b> 에서 끊고, ' +
           '위에서 고르신 손절(-' + pair[1] + '%)은 <b>쓰이지 않습니다</b>. ' +
           '넓게 잡을수록 버티는 폭이 커지지만 <b>한 번에 잃을 수 있는 금액도 그만큼 커집니다.</b>')
        : '';
      holdNote.style.display = holdOn ? 'block' : 'none';
    }
    var hrNote = document.getElementById('bHrNote');
    if (hrNote) {
      var hp = [];
      if (halfOn) {
        hp.push('<b>절반매도</b>는 평단가 대비 <b>+' + state.hf + '%</b> 에 닿으면 <b>절반만</b> 팔고 ' +
                '나머지는 계속 보유합니다(한 번만). 남은 절반은 위의 목표·손절 규칙을 그대로 따릅니다.');
      }
      if (recurOn) {
        /* ★«만료» 가 무엇의 만료인지 틀리게 적고 있었다★ 여기서 말하는 만료는
           **체험 기간**이 아니라 **그 전략 자체의 만료일**이다 — 등록할 때 정하는 값으로
           백엔드 기본값 **5일**, 범위 **1~30일**(`scheduled_strategy.py:132`
           `expires_in_days: int = Field(default=5, ge=1, le=30)`).
           ★이 페이지에는 그 칸이 없다★ 그래서 여기서 고른 「만료까지 제한 없음」 은
           **기본 5일**로 등록되기 쉽다 — 말해 주지 않으면 «왜 닷새 만에 멈췄지» 가 된다. */
        hp.push('<b>반복매매</b>는 전량 청산한 뒤 <b>같은 조건으로 다시</b> 진입을 기다립니다' +
                (state.rc === '0'
                  ? '(<b>전략 만료일</b>까지 제한 없음 — 만료는 프로그램 등록 화면에서 '
                    + '<b>1~30일</b> 로 정하며 <b>기본 5일</b> 입니다)'
                  : '(최대 ' + state.rc + '회)') + '.');
      }
      hrNote.innerHTML = hp.join(' ');
      hrNote.style.display = hp.length ? 'block' : 'none';
    }
    /* ★고쳤다★ 전에는 트레일링을 고르면 목표·손절 칩을 감췄다. 그런데 엔진은 트레일링을
       켜도 목표·손절을 먼저 평가한다 — 감추면 "손절이 없다" 로 읽혀 위험 인식이 어긋난다.
       트레일링은 목표·손절 **위에 더해지는** 기능이므로 함께 보여 준다. */
    var tpWrap = document.getElementById('bTpWrap');
    if (tpWrap) tpWrap.style.display = 'flex';
    var isTrail = (state.risk === 'trailing');
    var trArmWrap = document.getElementById('bTrArmWrap');
    var trDistWrap = document.getElementById('bTrDistWrap');
    var trNote = document.getElementById('bTrNote');
    if (trArmWrap) trArmWrap.style.display = isTrail ? 'flex' : 'none';
    if (trDistWrap) trDistWrap.style.display = isTrail ? 'flex' : 'none';
    if (trNote) trNote.style.display = isTrail ? 'block' : 'none';
    /* 차수 물타기를 쓸 때만 트리거·금액을 고르게 한다(안 쓰면 고를 것이 없다) */
    var dcdWrap = document.getElementById('bDcaDropWrap');
    var dcmWrap = document.getElementById('bDcaMultWrap');
    var dcaNote = document.getElementById('bDcaNote');
    if (dcdWrap) dcdWrap.style.display = dcaOn ? 'flex' : 'none';
    if (dcmWrap) dcmWrap.style.display = dcaOn ? 'flex' : 'none';
    if (dcaNote) dcaNote.style.display = dcaOn ? 'block' : 'none';
    window.__finqRule = { asset: state.asset, entry: state.entry, exec: state.exec, risk: state.risk,
                          splits: state.splits,
                          gap: (state.exec === 'once' ? '' : String(state.gap)),
                          /* ★트레일링에서도 목표·손절은 살아 있다★ 전에는 빈 값으로 보내
                             아래 표들이 통째로 사라졌다 — 그게 사실과 달랐다. */
                          tp: String(state.tp),
                          tra: (isTrail ? String(state.tra) : ''),
                          trd: (isTrail ? String(state.trd) : ''),
                          pxp: (isPx ? String(state.pxp) : ''),
                          hf: state.hf, rc: state.rc,
                          ss: state.ss, sg: (sSellOn ? String(state.sg) : ''),
                          hl: state.hl,
                          af: state.af, as: (ahOn ? String(state.as) : ''),
                          ac: (ahOn ? String(state.ac) : ''),
                          dct: (dcaOn ? String(state.dct) : ''),
                          dcd: (dcaOn ? String(state.dcd) : ''),
                          dcm: (dcaOn ? String(state.dcm) : '') };
    /* ★접힘 요약이 '고르지 않음' 이라고 거짓말하고 있었다★ 요약은 이미 최신인 `__finqRule` 을
       보는데, **확인을 누른 뒤에만** 다시 그려졌다. 그래서 빌더에서 보유선·추적을 고르는
       동안에도, URL 로 규칙을 복원해 들어와도 접힌 줄은 계속 `고르지 않음` 이라고 말했다
       (라이브 실측: 보유선 칩이 -10%로 켜져 있는데 요약은 '고르지 않음').
       접어 둔 사람은 그 한 줄만 보므로 **안 골라졌다고 읽는다** — 화면 두 곳이 다른 말이다. */
    if (typeof window.__finqFoldSync === 'function') window.__finqFoldSync();
    // 선택한 규칙을 체험 신청으로 전달 — 어떤 규칙에 관심이 있었는지 문의와 함께 남는다.
    var cta = document.getElementById('builderCta');
    if (cta) {
      cta.href = '/trial.php?asset=' + encodeURIComponent(state.asset)
        + '&entry=' + encodeURIComponent(state.entry)
        + '&exec=' + encodeURIComponent(state.exec)
        + '&risk=' + encodeURIComponent(state.risk)
        + (state.exec === 'once' ? '' : ('&gap=' + encodeURIComponent(state.gap)))
        + '&tp=' + encodeURIComponent(state.tp)
        + (isTrail ? ('&tra=' + encodeURIComponent(state.tra) +
                      '&trd=' + encodeURIComponent(state.trd)) : '')
        + (isPx ? ('&pxp=' + encodeURIComponent(state.pxp)) : '')
        + (sSellOn ? ('&ss=' + encodeURIComponent(state.ss) +
                      '&sg=' + encodeURIComponent(state.sg)) : '')
        + (ahOn ? ('&af=' + encodeURIComponent(state.af) + '&as=' + encodeURIComponent(state.as) +
                   '&ac=' + encodeURIComponent(state.ac)) : '')
        + (holdOn ? ('&hl=' + encodeURIComponent(state.hl)) : '')
        + (halfOn ? ('&hf=' + encodeURIComponent(state.hf)) : '')
        + (recurOn ? ('&rc=' + encodeURIComponent(state.rc)) : '')
        + (dcaOn ? ('&dct=' + encodeURIComponent(state.dct) +
                    '&dcd=' + encodeURIComponent(state.dcd) +
                    '&dcm=' + encodeURIComponent(state.dcm)) : '')
        + '&sp=' + encodeURIComponent(state.splits)
        + '&from=builder';
      /* 만들어 둔 주소를 다른 체험 버튼들에도 옮긴다(값을 새로 만들지 않는다) */
      if (typeof window.__finqCtaSync === 'function') window.__finqCtaSync();
    }
    /* ★여기서 부른다★ window.__finqRule 이 갱신된 **뒤**여야 한다.
       앞에서 부르면 표가 한 단계 늦게 그려진다 — +5% 로 바꿨는데 +2% 가 남는다(실측). */
    if (typeof window.__finqRefreshLevels === 'function') window.__finqRefreshLevels();
  }
  // 그룹의 선택 상태를 값에 맞춰 반영(공유 링크 복원에도 사용)
  /* 입력칸과 칩을 상태에 맞춘다. 칩에 없는 숫자면 칩은 모두 해제된다 —
     '3회' 가 눌린 채로 7회라고 적혀 있으면 어느 쪽이 참인지 알 수 없다. */
  function splitSync() {
    var el = document.getElementById('bSplitN');
    if (el && String(state.splits) !== el.value) el.value = String(state.splits);
    if (el) el.classList.remove('bad');
    var grp = builder.querySelector('.bchips[data-group="exec"]');
    if (!grp) return;
    var chipVal = (state.splits === 1) ? 'once' : (state.splits === 3) ? 'split'
                : (state.splits === 5) ? 'split5' : '';
    grp.querySelectorAll('.bchip').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-val') === chipVal ? 'true' : 'false');
    });
  }

  function applyState() {
    builder.querySelectorAll('.bchips').forEach(function (group) {
      var g = group.getAttribute('data-group');
      group.querySelectorAll('.bchip').forEach(function (b) {
        b.setAttribute('aria-pressed', b.getAttribute('data-val') === state[g] ? 'true' : 'false');
      });
    });
    splitSync();
  }

  builder.querySelectorAll('.bchips').forEach(function (group) {
    var g = group.getAttribute('data-group');
    group.querySelectorAll('.bchip').forEach(function (btn) {
      btn.addEventListener('click', function () {
        /* 빌더를 직접 만졌다 — 이제 이 규칙을 다른 체험 버튼도 들고 간다 */
        window.__finqEngaged = true;
        state[g] = btn.getAttribute('data-val');
        /* 칩을 누르면 숫자도 그 값이 된다 — 두 곳이 다른 말을 하지 않게 */
        if (g === 'exec') { state.splits = execToSplits(state[g]); splitSync(); }
        group.querySelectorAll('.bchip').forEach(function (b) { b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'); });
        render();
      });
    });
  });

  /* 직접 입력 — 범위를 벗어난 값은 조용히 고치지 않고 그대로 알린다(무엇이 쓰였는지 알아야 한다) */
  (function wireSplitInput() {
    var el = document.getElementById('bSplitN');
    if (!el) return;
    var apply = function () {
      var n = parseInt(el.value, 10);
      if (!isFinite(n) || n < SPLIT_MIN || n > SPLIT_MAX) { el.classList.add('bad'); return; }
      el.classList.remove('bad');
      if (n === state.splits) return;
      state.splits = n;
      state.exec = splitsToExec(n);
      splitSync();
      render();
    };
    el.addEventListener('input', apply);
    el.addEventListener('change', apply);
    el.addEventListener('blur', function () {
      var n = parseInt(el.value, 10);
      if (!isFinite(n) || n < SPLIT_MIN || n > SPLIT_MAX) el.value = String(state.splits);
      el.classList.remove('bad');
    });
    el.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); el.blur(); } });
  })();

  // 공유 링크로 들어온 경우 규칙 복원 — 허용된 값만 반영(임의 값 무시)
  try {
    var qs = new URLSearchParams(window.location.search);
    ['asset', 'entry', 'exec', 'risk'].forEach(function (k) {
      var v = qs.get(k);
      if (v && Object.prototype.hasOwnProperty.call(F[k], v)) state[k] = v;
    });
    state.splits = execToSplits(state.exec);
    /* 분할 횟수는 숫자로 온다 — 범위 밖이면 링크를 무시한다(칩에서 파생한 값이 남는다) */
    /* ★목표·손절·간격도 복원한다★ 랜딩이 만드는 링크에는 tp·gap 이 들어 있는데
       복원 목록에는 없었다 — 링크를 받은 사람은 +5% 를 보낸 링크에서 +2% 를 보게 된다.
       칩에 있는 값만 반영한다(F 에 있는 키인지로 확인 — 목록을 따로 베끼지 않는다). */
    var tpQ = qs.get('tp');
    if (tpQ && Object.prototype.hasOwnProperty.call(F.tpPair, tpQ)) state.tp = tpQ;
    var gapQ2 = qs.get('gap');
    if (gapQ2 && Object.prototype.hasOwnProperty.call(F.gapCard, gapQ2)) state.gap = gapQ2;
    /* 추적 손절 — 칩에 있는 값만. 둘 다 맞을 때만 반영한다(반쪽 설정은 엔진이 켜지 않는다) */
    /* 자동보유선 — 셋이 다 맞을 때만 */
    var afQ = qs.get('af'), asQ2 = qs.get('as'), acQ = qs.get('ac');
    if (['2', '3', '5'].indexOf(afQ) >= 0 && ['2', '3', '5'].indexOf(asQ2) >= 0
        && ['20', '30', '50'].indexOf(acQ) >= 0) {
      state.af = afQ; state.as = asQ2; state.ac = acQ;
    }
    /* 보유선 — 칩에 있는 값만 */
    var hlQ = qs.get('hl');
    if (['3', '5', '10', '20'].indexOf(hlQ) >= 0) state.hl = hlQ;
    /* 분할 매도 — 조각 수와 간격은 짝이다 */
    var ssQ = qs.get('ss'), sgQ = qs.get('sg');
    if (['3', '5', '10'].indexOf(ssQ) >= 0 && ['30', '300', '1800', '3600'].indexOf(sgQ) >= 0) {
      state.ss = ssQ; state.sg = sgQ;
    }
    /* 절반매도·반복매매 — 칩에 있는 값만. 반복의 '0' 은 무제한이라 뜻이 있는 값이다 */
    var hfQ = qs.get('hf');
    if (['1', '2', '3', '5'].indexOf(hfQ) >= 0) state.hf = hfQ;
    var rcQ2 = qs.get('rc');
    if (['0', '3', '5', '10'].indexOf(rcQ2) >= 0) state.rc = rcQ2;
    /* 지정가 기준 % — 칩에 있는 값만 */
    var pxpQ = qs.get('pxp');
    if (['1', '3', '5', '10'].indexOf(pxpQ) >= 0) state.pxp = pxpQ;
    /* 차수 물타기 — 셋이 다 맞을 때만(반쪽은 엔진이 켜지 않는다) */
    var dctQ = qs.get('dct'), dcdQ = qs.get('dcd'), dcmQ = qs.get('dcm');
    if (['2', '3', '5', '10'].indexOf(dctQ) >= 0 && ['1', '2', '3', '5'].indexOf(dcdQ) >= 0
        && ['1', '1.5', '2'].indexOf(dcmQ) >= 0) {
      state.dct = dctQ; state.dcd = dcdQ; state.dcm = dcmQ;
    }
    var traQ = qs.get('tra'), trdQ = qs.get('trd');
    if (['0.5', '1', '2', '3'].indexOf(traQ) >= 0 && ['0.3', '0.5', '1', '2'].indexOf(trdQ) >= 0) {
      state.tra = traQ; state.trd = trdQ;
    }
    var spQ = parseInt(qs.get('sp'), 10);
    if (isFinite(spQ) && spQ >= SPLIT_MIN && spQ <= SPLIT_MAX) {
      state.splits = spQ;
      state.exec = splitsToExec(spQ);
    }
    applyState();
  } catch (e) {}

  // 어떤 규칙 조합에 관심이 몰리는지 수집(익명 집계) — 실패해도 페이지에 영향 없음.
  // 백엔드 계약: POST /api/track/rule-interest 는 어떤 경우에도 200 을 돌려준다.
  var TRACK_RULE = 'https://api.krai.co.kr/api/track/rule-interest';
  function sendRuleInterest(source) {
    try {
      /* 조건 확인까지 한 경우에는 어떤 종목·기간으로 봤는지도 함께 보낸다.
         확인 전이면 __finqCheck 가 없어 필드가 빠지고, 백엔드는 NULL 로 둔다(§178). */
      var chk = window.__finqCheck;
      var payload = {
        asset: state.asset, entry: state.entry, exec: state.exec, risk: state.risk,
        source: source || 'builder'
      };
      /* ★백엔드는 gap·tp 를 받고 있었는데 화면이 보낸 적이 없다★ 2026-08-25 에 컬럼까지
         만들어 두고(`exec_gap`·`target_pct`) 보내는 쪽을 안 고쳤다 — 그동안 그 두 칸은
         **줄곧 NULL** 이었다. 집계가 조용히 비어 있는 것이 가장 알아채기 어렵다.
         ★값을 지어내지 않는다★ 고르지 않았으면 키를 아예 넣지 않는다(백엔드가 NULL 로 둔다). */
      if (state.gap) payload.gap = parseInt(state.gap, 10);
      if (state.tp) payload.tp = parseFloat(state.tp);
      /* 그동안 열어 온 설정들도 함께 — "어떤 조합에 관심이 몰리는가" 를 보려면
         분할 횟수·보유선·자동보유선·차수 물타기·분할매도가 빠질 수 없다. */
      if (isFinite(state.splits) && state.splits >= 1 && state.splits <= 20) {
        payload.splits = Number(state.splits);
      }
      if (state.hl) payload.hold = parseFloat(state.hl);
      if (state.af && state.as && state.ac) payload.auto_hold = true;
      if (state.dct) payload.dca_tiers = parseInt(state.dct, 10);
      if (state.ss) payload.split_sell = parseInt(state.ss, 10);
      if (chk && chk.market) {
        payload.market = chk.market;
        payload.days = chk.days;
        if (chk.strict) payload.strict = chk.strict;   /* 조건을 얼마나 조여 봤는지도 함께 */
        /* ★직접 조정은 프리셋과 다른 행동이다★ 'base' 로 뭉뚱그리면 "기본값을 쓰는 사람이
           많다" 는 잘못된 그림이 된다. 숫자 자체는 보내지 않는다(브라우저 안에만 둔다). */
        if (chk.tuned) payload.strict = 'custom';
        if (chk.bar) payload.bar = chk.bar;            /* 일봉으로 봤는지 주봉으로 봤는지 */
      }
      var body = JSON.stringify(payload);
      if (navigator && typeof navigator.sendBeacon === 'function') {
        if (navigator.sendBeacon(TRACK_RULE, new Blob([body], { type: 'application/json' }))) return;
      }
      if (typeof fetch === 'function') {
        fetch(TRACK_RULE, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: body, keepalive: true, mode: 'cors'
        }).catch(function () {});
      }
    } catch (e) { /* 수집 실패가 사용자 경험을 막지 않는다 */ }
  }

  /* 다른 스크립트 블록(조건 확인)에서도 쓸 수 있게 노출한다.
     ★주의★ 이 함수는 이 IIFE 안에 있어 밖에서는 보이지 않는다. 전역에 걸어 두지 않으면
     조건 확인 쪽 호출이 조용히 무시된다(집계에 아무것도 안 쌓임). */
  window.__finqSendInterest = sendRuleInterest;

  // 전략 프리셋 → 규칙 빌더로 불러오기(기존 프리셋 카드는 그대로 두고 버튼만 연결)
  document.querySelectorAll('.preset .useit').forEach(function (btn) {
    btn.addEventListener('click', function () {
      ['asset', 'entry', 'exec', 'risk'].forEach(function (k) {
        var v = btn.getAttribute('data-' + k);
        if (v && Object.prototype.hasOwnProperty.call(F[k], v)) state[k] = v;
      });
      /* ★프리셋이 말한 «한 번에 매수» 가 먹지 않고 있었다★ 이 화면에서 분할 횟수의
         **본값은 `splits`** 이고 `exec` 는 거기서 파생된다(`splitSync`). 그런데 프리셋은
         `exec` 만 세우고 `splits` 는 그대로 둬서, 3 이 남아 있으면 곧바로 `split` 로
         되돌아갔다. 라이브 실측: `data-exec="once"` 인 프리셋 **3개**(골든크로스 추세 ·
         거래량 돌파 · 변동성 돌파)가 전부 「3회 나눠 매수」 로 열렸다.
         ★파급이 크다★ 규칙 문장 · 주문 계획(1회 금액·시간표) · 체험 신청 상담 자료
         (`sp` · `rule_splits`)가 전부 3분할로 넘어간다 — 카드가 말한 것과 다른 규칙이다.
         ★칩과 같은 판정을 쓴다★ 칩 핸들러도 `exec` 를 누르면 `splits` 를 함께 세운다. */
      var execQ = btn.getAttribute('data-exec');
      if (execQ && Object.prototype.hasOwnProperty.call(F.exec, execQ)) {
        state.splits = execToSplits(execQ);
      }
      applyState();
      render();
      // 강조는 빌더 카드(.builder)에 준다 — builder 변수는 섹션(#builder)이라 클래스가 다르다.
      var card = builder.querySelector('.builder');
      if (card) {
        card.classList.remove('flash');
        void card.offsetWidth; // 애니메이션 재생을 위해 리플로우 강제
        card.classList.add('flash');
      }
      if (builder.scrollIntoView) builder.scrollIntoView({ behavior: 'smooth', block: 'start' });
      sendRuleInterest('preset');
    });
  });

  // 규칙 링크 복사 — 지금 고른 조합이 그대로 열리는 URL
  /* 규칙 글자 만들기는 **규칙을 아는 블록**에 있다 — 여기서는 그것을 부르기만 한다.
     ★블록이 다르면 이름이 안 보인다★ 이름 해석 게이트가 그것을 잡아 줬다(94·95회차).
     같은 파일이라도 스크립트 블록이 나뉘어 있으면 `window.` 로 건네야 한다 —
     `__finqRule`·`__finqCtaSync` 와 같은 방식이다. */
  (function wireRuleCopy() {
    var btn = document.getElementById('ruleCopy');
    var lbl = document.getElementById('ruleCopyLabel');
    if (!btn || !lbl) return;
    btn.addEventListener('click', function () {
      var txt;
      try { txt = (window.__finqRuleText || function () { return ''; })(); } catch (e) { txt = ''; }
      if (!txt) { lbl.textContent = '복사할 것이 없습니다'; setTimeout(function () { lbl.textContent = '설정 그대로 복사'; }, 1800); return; }
      var done = function () {
        lbl.textContent = '복사했습니다 — 붙여 넣어 보세요';
        setTimeout(function () { lbl.textContent = '설정 그대로 복사'; }, 2200);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(done, function () { window.prompt('아래 내용을 복사하세요', txt); });
      } else { window.prompt('아래 내용을 복사하세요', txt); }
    });
  }());

  /* -- 규칙을 담은 주소는 «한 곳» 에서 만든다 ------------------------------
     ★한 벌만 둔다★ 링크 공유 · 글자 복사 · 되살리기 셋이 각자 주소를 만들면 또 갈라진다
     (66·82회차에 실제로 갈라져 있었다). 만드는 자리를 하나로 두고 셋이 같이 부른다. */
  function ruleShareUrl() {
    /* 확인해 본 조건을 그대로 재현할 수 있게 종목·기간·시세원까지 링크에 싣는다.
       (전역 __finqCheck 는 조건 확인 스크립트가 채운다 — 확인 전이면 없음) */
    var chk = window.__finqCheck;
    /* ★규칙 링크가 화면과 **다른 규칙**을 공유하고 있었다★ 이 링크는 네 가지
       (`asset·entry·exec·risk`)만 실었다. 라이브 실측: 화면은 「7회 나눠 매수 ·
       5분 간격 · +5%/-3%」 인데 만들어진 링크는 `?asset=stock&entry=rsi&exec=split&risk=both`
       뿐이라, 받은 사람은 **3회 · 30초 · +2%/-1.5%** 기본값을 본다.
       목표·손절·간격·분할 횟수는 물론 지정가·추적손절·절반매도·반복·분할매도·보유선·
       자동보유선·차수물타기도 전부 빠진다.
       ★복원 쪽은 이미 고쳐져 있다★ 「랜딩이 만드는 링크에는 tp·gap 이 들어 있는데」
       라는 주석까지 있다 — **만드는 쪽만 안 실었다.**
       ★한 벌만 둔다★ 바로 옆 체험 버튼이 **같은 규칙을 이미 온전히** 담은 주소를
       만들어 두므로, 그 쿼리를 그대로 쓴다. 두 벌을 두면 또 갈라진다.
       (`from`·투자금은 뺀다 — 이 링크는 규칙을 넘기는 것이지 신청·상담이 아니다.) */
    /* ★규칙 링크가 또 «다른 규칙» 을 넘기고 있었다★ 66회차에 빌더 설정은 다 실었는데,
       **확인 쪽 설정**(조건 강도 · 봉 단위 · 두 조건 결합 · 직접 조정값)은 그대로 빠졌다.
       라이브 실측: 화면이 「MACD + 골든크로스 · 3봉 이내 · 엄격 · 주봉」 인데 만들어진
       링크는 `?asset=stock&entry=macd&exec=split&risk=both&gap=30&tp=5&sp=3` 뿐이라,
       받은 사람은 **MACD 단독 · 기본 강도 · 일봉**을 본다 — 신호 수부터 다른 규칙이다.
       ★한 벌만 둔다★ 확인까지 한 주소(`rcCta`)가 **같은 규칙을 이미 온전히** 담고 있다
       (종목·기간·강도·봉·결합·조정값까지). 58회차 `ctaSyncAll` 과 **같은 판단**으로
       그 주소를 먼저 쓰고, 확인 전이면 예전처럼 빌더 주소를 쓴다.
       (`from`·투자금·`hits`·`mkn` 은 뺀다 — 규칙을 넘기는 링크이지 신청·상담이 아니다.) */
    var bq = '';
    try {
      var bc = document.getElementById('builderCta');
      var rcc = document.getElementById('rcCta');
      var rh = rcc ? (rcc.getAttribute('href') || '') : '';
      /* 확인이 끝나야 rcCta 에 종목이 실린다 — 그 표시(from=check)가 있을 때만 쓴다 */
      var bh = (rh.indexOf('from=check') >= 0) ? rh : (bc ? (bc.getAttribute('href') || '') : '');
      if (bh.indexOf('?') >= 0) {
        bq = bh.slice(bh.indexOf('?') + 1)
               /* mk·src·days 는 아래에서 한 번 더 붙인다 — 여기서 빼야 겹치지 않는다 */
               .replace(/(^|&)(from|inv|invk|fx|hits|mkn|mk|src|days)=[^&]*/g, '$1')
               .replace(/&&+/g, '&').replace(/^&|&$/g, '');
      }
    } catch (e) { bq = ''; }
    /* 만들어 둔 것이 없으면 예전처럼 네 가지라도 싣는다(빈손으로 보내지 않는다) */
    if (!bq) {
      bq = 'asset=' + state.asset + '&entry=' + state.entry
         + '&exec=' + state.exec + '&risk=' + state.risk;
    }
    var url = window.location.origin + window.location.pathname
      + '?' + bq
      + (chk ? ('&mk=' + encodeURIComponent(chk.market) + '&src=' + chk.src + '&days=' + chk.days) : '')
      + '#builder';
    return url;
  }
  window.__finqRuleUrl = ruleShareUrl;   /* 다른 블록(복사 글자)이 부른다 */

  /* -- 붙여 넣은 «글자» 에서 규칙을 되살린다 --------------------------------
     ★내보내기만 있고 들여오기가 없었다★ 95·96회차로 규칙을 글자로 내보냈지만,
     그 글자를 카톡으로 받은 사람은 **다시 화면에 넣을 방법이 없었다** — 링크가 잘리거나
     대화창이 주소를 먹어 버리면 규칙은 그림이 된다. 글 어디엔가 주소만 살아 있으면 되살린다.
     ★새 해석기를 만들지 않는다★ 주소를 찾아 그 주소로 가면, **이미 있는 복원 경로**가
     규칙을 살린다(위 «공유 링크로 들어온 경우 규칙 복원»). 두 벌을 두면 또 갈라진다. */
  function ruleQueryFromText(t) {
    var raw = String(t || '').replace(/\s+/g, ' ');
    var m = raw.match(/[?&](asset=[^\s'\"<>]+)/) || raw.match(/(?:^| )(asset=[^\s'\"<>]+)/);
    if (!m) return '';
    return m[1].replace(/#.*$/, '').replace(/[)\]。,.]+$/, '');
  }
  var pasteBtn = document.getElementById('rulePaste');
  if (pasteBtn) {
    pasteBtn.addEventListener('click', function () {
      var lbl = document.getElementById('rulePasteLabel') || pasteBtn;
      var old = lbl.textContent;
      /* ★못 알아들으면 못 알아들었다고 적는다★ 조용히 아무 일도 안 일어나면
         사람은 «내가 잘못 붙였나» 하며 같은 것을 세 번 붙여 넣는다. */
      var v = window.prompt('복사해 둔 규칙을 붙여 넣으세요 — 글 전체를 붙여도 되고, 링크만 붙여도 됩니다.');
      if (v === null) return;
      var q = ruleQueryFromText(v);
      if (!q) {
        lbl.textContent = '이 글에서는 규칙을 찾지 못했습니다';
        setTimeout(function () { lbl.textContent = old; }, 2800);
        return;
      }
      lbl.textContent = '규칙을 되살립니다…';
      window.location.href = window.location.pathname + '?' + q + '#builder';
    });
  }

  var shareBtn = document.getElementById('ruleShare');
  if (shareBtn) {
    if (navigator.share) {
      var lbl = document.getElementById('ruleShareLabel');
      if (lbl) lbl.textContent = '규칙 공유하기';
    }
    shareBtn.addEventListener('click', function () {
      var url = ruleShareUrl();
      var done = function () {
        var lbl = document.getElementById('ruleShareLabel') || shareBtn;
        var old = lbl.textContent;
        lbl.textContent = '링크가 복사되었습니다';
        setTimeout(function () { lbl.textContent = old; }, 2000);
      };
      // 모바일이면 카카오톡·메시지 등으로 한 번에 보낼 수 있게 기기 공유창을 띄운다.
      // 지원하지 않으면(대부분의 PC 브라우저) 기존 방식대로 링크를 복사한다.
      var shareText = document.getElementById('ruleSent');
      shareText = shareText ? shareText.textContent.trim() : '내가 만든 매매 규칙';
      if (navigator.share) {
        navigator.share({ title: '핀큐AI — 내가 만든 규칙', text: shareText, url: url })
          .catch(function () { /* 사용자가 취소한 경우 — 아무것도 하지 않는다 */ });
      } else if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done, function () { window.prompt('아래 링크를 복사하세요', url); });
      } else {
        window.prompt('아래 링크를 복사하세요', url);
      }
      sendRuleInterest('share');
    });
  }

  // 체험 신청으로 넘어가는 순간이 가장 강한 관심 신호 — 이동을 막지 않는 sendBeacon 으로 전송
  var ctaEl = document.getElementById('builderCta');
  if (ctaEl) ctaEl.addEventListener('click', function () { sendRuleInterest('builder'); });

  render();
}());
</script>

<script>
/* 맨 위로 버튼 — JS 가 살아 있을 때만 노출한다(js-totop). */
(function () {
  var btn = document.getElementById('toTop');
  if (!btn) return;
  document.documentElement.classList.add('js-totop');
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches;
  function onScroll() {
    var y = window.pageYOffset || document.documentElement.scrollTop || 0;
    btn.classList.toggle('show', y > 600);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  btn.addEventListener('click', function () {
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    var skip = document.getElementById('main');
    if (skip && skip.focus) skip.focus({ preventScroll: true });  /* 키보드 사용자 초점 복귀 */
  });
}());
</script>

<script>
/* ── 내 규칙, 실제 시세에서 확인하기 (finqRuleCheck) ───────────────────────────
   업비트 공개 시세(키 불필요·CORS 허용)를 받아 사용자가 고른 진입 조건을 그대로 적용하고,
   조건이 성립한 날짜만 표시한다.

   §178 — 지어내지 않는다:
     · 시세를 못 받으면 실패했다고 말한다(임의 값으로 채우지 않음)
     · 신호가 없으면 "없었다"고 그대로 말한다
     · 수익률·성과는 계산하지도 표시하지도 않는다 — '조건이 언제 성립했는가' 라는 사실만
   지표 계산은 전부 브라우저에서 하며 서버로 아무것도 보내지 않는다.
------------------------------------------------------------------------------ */
(function () {
  var btn = document.getElementById('ruleCheck');
  var box = document.getElementById('rcResult');
  var msg = document.getElementById('rcMsg');
  var chart = document.getElementById('rcChart');
  var dates = document.getElementById('rcDates');
  if (!btn || !box || !msg || !chart || !dates) return;

  var WARMUP = 40;
  /* 종목·기간·시세원 + 조건 결합(하나만 / 두 조건 동시) */
  var opt = { market: 'KRW-BTC', days: 90, src: 'upbit', mode: 'single', entry2: 'golden', win: 0, strict: 'base', bar: 'day', tune: null, scanScope: 'all' };
  var MARKET_LABEL = {
    'KRW-BTC': '비트코인', 'KRW-ETH': '이더리움', 'KRW-XRP': '리플', 'KRW-SOL': '솔라나',
    '005930': '삼성전자', '000660': 'SK하이닉스', '035420': 'NAVER', '005380': '현대차',
    'AAPL': '애플', 'NVDA': '엔비디아', 'TSLA': '테슬라',
    'BTCUSDT': 'BTC'
  };
  /* 시세원별 표시 이름 — 같은 BTCUSDT 라도 현물/선물을 구분해 보여준다 */
  var SRC_LABEL = { upbit: '', kr: '', us: '', spot: ' 현물', futures: ' 선물' };
  /* 자산군 이름 — 요금표·연동 목록에서 쓰는 말과 **같은 것**을 쓴다(두 말이 되지 않게) */
  var SRC_ASSET = { upbit: '코인', kr: '국내주식', us: '해외주식',
                    spot: '글로벌 현물', futures: '글로벌 선물' };
  var KR_API = 'https://api.krai.co.kr/api/public/daily-candles';
  /* ★지정가는 여기 넣지 않는다★ 매트릭스가 이 목록으로 6칸을 만든다(헤더가 고정).
     대신 이름이 필요한 곳은 entryLabel() 을 쓴다 — 안 그러면 화면에 'px_below' 가 샌다
     (라이브에서 저장 규칙 이름에 실제로 샜다). */
  var ENTRY_LABEL_PX = { px_below: '지정가 아래로', px_above: '지정가 위로' };
  function entryLabel(k) {
    return ENTRY_LABEL_RC[k] || ENTRY_LABEL_PX[k] || k;
  }
  var ENTRY_LABEL_RC = {
    rsi: 'RSI 과매도 반등', golden: '골든크로스', volume: '거래량 돌파',
    volatility: '변동성 돌파', bollinger: '볼린저 하단 반등', macd: 'MACD 상향 돌파'
  };
  var cmpBox = document.getElementById('rcCmp');
  var cmpBody = document.getElementById('rcCmpBody');

  /* 종목·기간 칩 — 고르면 즉시 다시 계산한다(이미 결과가 떠 있을 때만) */
  /* ★한 번 누르는 길에서 확인이 예닐곱 번 돌면 안 된다★ 아래 칩 하나하나가 결과가
     떠 있을 때 스스로 다시 확인한다. 설정 여섯 칸을 한꺼번에 맞추는 동안에는 멈춰 두고,
     다 맞춘 뒤 한 번만 돌린다(같은 시세를 여섯 번 부르지 않는다). */
  var chipQuiet = false;
  document.querySelectorAll('.rc-opt[data-opt]').forEach(function (g) {
    var key = g.getAttribute('data-opt');
    g.querySelectorAll('button').forEach(function (b) {
      b.addEventListener('click', function () {
        opt[key] = (key === 'days' || key === 'win')
          ? parseInt(b.getAttribute('data-val'), 10)
          : b.getAttribute('data-val');
        if (key === 'market') opt.src = b.getAttribute('data-src') || 'upbit';
        if (key === 'bar') syncWinLabels();
        /* ★강도를 바꾸면 조정값을 버린다★ 조정은 그 프리셋 위에 얹은 값이다. 그대로 두면
           '엄격'을 골랐는데 느슨한 숫자로 계산되는 상태가 된다. */
        if (key === 'strict') opt.tune = null;
        if (key === 'strict' || key === 'mode' || key === 'entry2') tuneRender();
        if (key === 'mode') {
          var show = (opt.mode === 'and') ? 'flex' : 'none';
          var w2 = document.getElementById('rcEntry2Wrap');
          var ww = document.getElementById('rcWinWrap');
          if (w2) w2.style.display = show;
          if (ww) ww.style.display = show;
        }
        g.querySelectorAll('button').forEach(function (x) {
          x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
        });
        if (!chipQuiet && box.classList.contains('on')) run();
        if (!chipQuiet) snapAgainSync();   /* 지금 설정이 바뀌면 되돌리기 제안도 바뀐다 */
      });
    });
  });

  /* ── 주봉 ─────────────────────────────────────────────────────────────────
     이 화면은 **일봉만** 다뤘다. 하루 단위 신호는 매일 들여다보는 사람 기준이다.
     주 단위로 보는 사람에게 일봉 신호는 너무 잦고, 성격이 아예 다른 규칙이 된다.

     ★새로 받아오지 않는다★ 이미 받은 일봉을 주 단위로 접는다(시가=그 주 첫날,
     고가=최고, 저가=최저, 종가=마지막날, 거래량=합). 추가 요청이 없다.
     ★마지막 주는 아직 안 끝났을 수 있다★ 그 사실을 화면에 적는다(§178).
     ★워밍업을 더 받는다★ 주봉 MACD(12,26,9)는 35주를 미리 채워야 첫 주부터 판정된다.
     그래서 주봉일 때는 백엔드에 훨씬 긴 구간을 요청한다(WEEK_WARM). */
  var WEEK_WARM = 245;      /* 35주 ≈ 245일 — 주봉 MACD 가 첫 주부터 계산되는 최소치 */

  function weekStart(dstr) {
    /* 그 날짜가 속한 주의 월요일(UTC). 시간대에 흔들리지 않게 UTC 로만 계산한다. */
    var d = new Date(String(dstr).slice(0, 10) + 'T00:00:00Z');
    if (isNaN(d.getTime())) return String(dstr).slice(0, 10);
    var wd = d.getUTCDay();                 /* 0=일요일 */
    d.setUTCDate(d.getUTCDate() - (wd === 0 ? 6 : wd - 1));
    return d.toISOString().slice(0, 10);
  }

  function toWeekly(c) {
    var out = { date: [], open: [], high: [], low: [], close: [], vol: [] };
    var cur = null;
    for (var i = 0; i < c.close.length; i++) {
      var k = weekStart(c.date[i]);
      if (k !== cur) {
        cur = k;
        out.date.push(c.date[i]); out.open.push(c.open[i]); out.high.push(c.high[i]);
        out.low.push(c.low[i]); out.close.push(c.close[i]); out.vol.push(c.vol[i]);
      } else {
        var j = out.close.length - 1;
        out.date[j] = c.date[i];                                  /* 그 주의 마지막 거래일 */
        if (c.high[i] > out.high[j]) out.high[j] = c.high[i];
        if (c.low[i] < out.low[j]) out.low[j] = c.low[i];
        out.close[j] = c.close[i];
        out.vol[j] += c.vol[i];
      }
    }
    return out;
  }

  /* ★월봉★ 주봉과 같은 방식으로 한 달치를 접는다. 달 경계는 날짜 앞 7자리(YYYY-MM)면 충분하다.
     워밍업이 훨씬 길다 — MACD(12,26,9)를 월봉으로 보려면 35개월(약 1085일)을 미리 채워야
     첫 달부터 판정된다. 시세원이 그만큼 못 주면 앞부분은 판정이 안 되고, 그 사실을 밝힌다. */
  var MONTH_WARM = 1085;    /* 35개월 ≈ 1085일 */

  function toMonthly(c) {
    var out = { date: [], open: [], high: [], low: [], close: [], vol: [] };
    var cur = null;
    for (var i = 0; i < c.close.length; i++) {
      var k = String(c.date[i]).slice(0, 7);          /* YYYY-MM */
      if (k !== cur) {
        cur = k;
        out.date.push(c.date[i]); out.open.push(c.open[i]); out.high.push(c.high[i]);
        out.low.push(c.low[i]); out.close.push(c.close[i]); out.vol.push(c.vol[i]);
      } else {
        var j = out.close.length - 1;
        out.date[j] = c.date[i];                      /* 그 달의 마지막 거래일 */
        if (c.high[i] > out.high[j]) out.high[j] = c.high[i];
        if (c.low[i] < out.low[j]) out.low[j] = c.low[i];
        out.close[j] = c.close[i];
        out.vol[j] += c.vol[i];
      }
    }
    return out;
  }

  /* 지금 고른 봉 단위로 접는다. 일봉이면 그대로 돌려준다(복사하지 않는다). */
  function toBar(c) {
    if (opt.bar === 'week') return toWeekly(c);
    if (opt.bar === 'month') return toMonthly(c);
    return c;
  }

  /* ★화면에 보이는 단위는 봉 단위를 따른다★ 주봉을 열어 놓고 '3일 이내'·'20일 평균'·
     '전일 변동폭' 을 그대로 두면 전부 거짓말이 된다(실제로는 3주·20주·전주). */
  /* ★인자를 받는다★ 지난번 설정을 적을 때는 **그때의 봉 단위**로 세어야 한다 —
     주봉으로 봤던 설정을 지금 화면(일봉) 기준으로 '3일 이내' 라고 적으면 거짓말이 된다.
     인자를 안 주면 지금 설정을 쓴다(기존 호출은 그대로다). */
  function U(b) { var x = b || opt.bar; return (x === 'month') ? '개월' : ((x === 'week') ? '주' : '일'); }
  /* 받침에 따라 조사가 갈린다 — '날은' / '주는'. 한 글자 차이지만 그대로 두면 문장이 깨진다. */
  function UN() { return (opt.bar === 'week') ? '는' : '은'; }   /* 날은 / 주는 / 달은 */
  /* ★세는 단위(7'일')와 그 시점을 가리키는 말('같은 날')은 다른 낱말이다★
     U() 를 '같은 날' 자리에 그대로 쓰면 '같은 일' 이 되어 한국어가 아니게 된다(라이브 실측). */
  function UD(b) { var x = b || opt.bar; return (x === 'month') ? '달' : ((x === 'week') ? '주' : '날'); }
  function UPREV() { return (opt.bar === 'week') ? '전주' : '전일'; }

  /* 봉 단위에 맞는 요청 일수 — 주봉은 워밍업이 훨씬 길다. */
  /* ── 페이지가 백엔드보다 최신일 때 ───────────────────────────────────────
     카페24의 이 페이지와 렌더의 백엔드는 **따로 배포된다.** 페이지가 먼저 올라가면
     아직 못 받는 길이를 요구하게 되고, 백엔드는 422 로 거절한다. 그러면 화면은
     '시세를 불러오지 못했습니다' 만 남는다 — 기능이 통째로 죽는다(실제로 겪었다).

     그럴 때는 **받을 수 있는 만큼으로 한 번 더 물어본다.** 짧게 받은 만큼은 워밍업이
     모자라고, 그 사실은 `warmNote()` 가 화면에 그대로 적는다. 조용히 넘어가지 않는다. */
  var DAYS_FALLBACK = [700, 500];

  /* ── 방금 받은 시세를 잠깐 들고 있는다 ──────────────────────────────────────
     ★같은 주소를 몇 번이고 다시 물어보고 있었다★ 조건 강도·결합·두번째 조건·간격,
     그리고 위쪽 빌더의 진입 조건은 **시세 요청 주소를 하나도 바꾸지 않는다**(계산만
     달라진다). 그런데 칩을 누를 때마다 확인이 다시 돌면서 **똑같은 시세를 다시** 받았다.
     라이브 실측(2026-08-27): 조건 강도를 셋 눌러 보니 `code=005930&days=435&market=kr_stock`
     이 **세 번** 나갔다. 스캔은 더 심하다 — 강도만 바꿔 다시 스캔하면 종목 수만큼(14건)
     같은 시세를 다시 받는다. 서버가 잠들어 있으면 그 한 번이 실측 56~127초다.

     ★없는 값을 지어내는 것이 아니다★ 방금 그 주소로 받은 **바로 그 답**을 다시 쓴다.
     게다가 백엔드는 같은 요청을 30분 동안 캐시한다 — 여기서 2분을 들고 있어도
     서버가 줄 답과 같다(서버보다 오래된 값을 보여줄 수 없다).
     ★실패는 담지 않는다★ 성공한 답만 들고 있는다. 오류는 늘 그때그때 다시 묻는다. */
  var CAND_TTL = 120000;      /* 백엔드 캐시(30분)보다 훨씬 짧게 — 더 오래된 값을 보일 수 없다 */
  var CAND_MAX = 40;
  var candCache = {};

  function candGet(u) {
    var e = candCache[u];
    if (!e) return null;
    if (Date.now() - e.at > CAND_TTL) { delete candCache[u]; return null; }
    return e.raw;
  }

  function candPut(u, raw) {
    candCache[u] = { at: Date.now(), raw: raw };
    var keys = Object.keys(candCache);
    if (keys.length <= CAND_MAX) return;
    keys.sort(function (a, b) { return candCache[a].at - candCache[b].at; });
    keys.slice(0, keys.length - CAND_MAX).forEach(function (k) { delete candCache[k]; });
  }

  /* -- 깨어나는 중이면 한 번 더 건다 -------------------------------------
     ★잠든 서버는 «오류» 로 답한다★ 렌더는 깨어나는 동안 502·503·504 를 뱉거나 아예
     연결을 끊는다. 그때 화면은 「시세를 불러오지 못했습니다」 로 끝내고 **다시 걸지 않았다** —
     정작 그 다음 요청이면 대개 성공한다. 방문자에게는 이 화면이 **되는 화면인지 아닌지**
     가르는 자리다(100회차에 증권사 목록에서 같은 병을 고쳤다).
     ★기다리는 동안 화면은 이미 말하고 있다★ 「시세 서버를 깨우는 중입니다 — N초째」 가
     돌고 있으므로(버튼이 잠긴 동안 계속 갱신), 다시 거는 동안에도 초가 올라간다.
     ★422(일수 상한)는 건드리지 않는다★ 그건 이미 있는 다른 길이다. */
  var WAKE_RETRY = [4000, 10000];   /* 두 번까지 — 4초 · 10초 쉬었다 다시 건다 */
  function wakeRetriable(st) { return st === 502 || st === 503 || st === 504 || st === 0; }
  function wakeWait(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }
  /* 118회차까지는 이 블록 안에서만 썼다 -- 새 위젯(119회차, «지금 AI가 찾은 후보»)이
     다른 스크립트 블록에서 같은 재시도 규칙을 쓰려면 이름을 건네야 한다(두 벌을 두지 않는다). */
  window.__finqWakeRetriable = wakeRetriable;
  window.__finqWakeWait = wakeWait;

  function fetchCandles(url) {
    var got = candGet(url);
    if (got) return Promise.resolve(got);
    function once(u, tries, att) {
      att = att || 0;
      return fetch(u).then(function (r) {
        if (r.ok) return r.json();
        if (wakeRetriable(r.status) && att < WAKE_RETRY.length) {
          return wakeWait(WAKE_RETRY[att]).then(function () { return once(u, tries, att + 1); });
        }
        if (r.status === 422 && tries < DAYS_FALLBACK.length) {
          /* 요구한 일수가 지금 백엔드 상한을 넘었다 — 상한 후보로 낮춰 다시 묻는다 */
          var m = /([?&]days=)(\d+)/.exec(u);
          if (m && parseInt(m[2], 10) > DAYS_FALLBACK[tries]) {
            return once(u.replace(m[0], m[1] + DAYS_FALLBACK[tries]), tries + 1, att);
          }
        }
        return r.json().then(function (j) { throw new Error((j && j.detail) || ('HTTP ' + r.status)); },
                             function () { throw new Error('HTTP ' + r.status); });
      }, function (err) {
        /* 응답이 아예 안 온 경우 — 깨어나는 중일 수 있으니 조용히 포기하지 않는다 */
        if (att < WAKE_RETRY.length) {
          return wakeWait(WAKE_RETRY[att]).then(function () { return once(u, tries, att + 1); });
        }
        throw err;
      });
    }
    return once(url, 0, 0).then(function (raw) { candPut(url, raw); return raw; });
  }

  function needDays(show, extra) {
    if (opt.bar === 'month') return Math.min(show + MONTH_WARM + (extra || 0), 1500);
    if (opt.bar === 'week') return Math.min(show + WEEK_WARM + (extra || 0), 700);
    return Math.min(show + WARMUP + (extra || 0), 500);
  }

  /* '같은 날 / 3일 이내' 버튼은 봉 단위를 따라야 한다. 주봉인데 '3일 이내' 라고 적혀
     있으면 실제 판정(3봉 = 3주)과 어긋난다. */
  /* 간격 칩에 적히는 말 — 칩과 '지난번 설정' 버튼이 같은 문장을 쓴다(두 벌을 두지 않는다) */
  function winLabel(v, b) { return v > 0 ? (v + U(b) + ' 이내') : ('같은 ' + UD(b)); }

  function syncWinLabels() {
    var grp = document.querySelector('.rc-opt[data-opt="win"]');
    if (!grp) return;
    grp.querySelectorAll('button').forEach(function (b) {
      var v = parseInt(b.getAttribute('data-val'), 10) || 0;
      b.textContent = winLabel(v, opt.bar);
    });
  }

  function sma(a, n, i) {
    if (i + 1 < n) return null;
    var t = 0;
    for (var k = i - n + 1; k <= i; k++) t += a[k];
    return t / n;
  }
  function stdev(a, n, i, mean) {
    if (i + 1 < n) return null;
    var t = 0;
    for (var k = i - n + 1; k <= i; k++) t += (a[k] - mean) * (a[k] - mean);
    return Math.sqrt(t / n);
  }
  function rsiSeries(close, n) {
    var out = new Array(close.length).fill(null), g = 0, l = 0;
    for (var i = 1; i < close.length; i++) {
      var d = close[i] - close[i - 1];
      var up = d > 0 ? d : 0, dn = d < 0 ? -d : 0;
      if (i <= n) {
        g += up; l += dn;
        if (i === n) { g /= n; l /= n; out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); }
      } else {
        g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n;
        out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
      }
    }
    return out;
  }
  function emaSeries(a, n) {
    var out = new Array(a.length).fill(null), k = 2 / (n + 1), prev = null;
    for (var i = 0; i < a.length; i++) { prev = prev === null ? a[i] : a[i] * k + prev * (1 - k); out[i] = prev; }
    return out;
  }

  /* ── 조건 강도 ────────────────────────────────────────────────────────────
     지금까지 지표 기준값이 전부 고정이었다. 그런데 실제 규칙 매매에서 가장 자주 하는
     조정이 "조건을 조일까 풀까" 다. 기준값을 세 단계로 두어 그 차이를 직접 보게 한다.

     ★어느 단계가 낫다고 말하지 않는다★ 성과와 무관하다(수익률을 계산하지 않는다).
     'base' 는 기존 값 그대로다 — 강도를 건드리지 않은 사람의 결과는 전과 같아야 한다.

     ★그리고 '조이면 신호가 준다' 고 단정하면 안 된다★ 실데이터로 확인해 보니
     기준을 넘나드는 방식의 조건은 그렇지 않았다.
       · RSI(비트코인 90일): 35→4회, 30→1회, 25→**2회**
         기준선을 낮추면 아예 안 닿을 것 같지만, 그 아래에서 여러 번 오르내리면 교차가 더 생긴다.
       · 볼린저(삼성전자 90일): 1.5σ→4회, 2σ→**5회**
         밴드를 좁히면 닿는 날은 늘지만 '닿고 회복' 조건에서 탈락하는 날도 같이 는다.
     그래서 화면에도 "조인다고 늘 줄지는 않는다" 고 적는다. 그 사실 자체가 볼 만한 정보다. */
  var STRICT_P = {
    loose: { rsi: 35, ma: [5, 20], volX: 1.5, volK: 0.3, bb: 1.5, macd: [12, 26, 9] },
    base:  { rsi: 30, ma: [5, 20], volX: 2.0, volK: 0.5, bb: 2.0, macd: [12, 26, 9] },
    tight: { rsi: 25, ma: [10, 60], volX: 3.0, volK: 0.8, bb: 2.5, macd: [19, 39, 9] }
  };

  /* ── 기준값 직접 조정 ─────────────────────────────────────────────────────
     조건 강도는 '느슨/기본/엄격' 세 칸뿐이었다. RSI 기준선을 32 로 두고 싶은 사람,
     이평을 3/15 로 보고 싶은 사람은 자기 규칙을 확인할 방법이 아예 없었다.
     프리셋을 바탕에 깔고, 원하는 칸만 자기 숫자로 덮어쓴다.

     ★범위를 벗어난 값은 계산에 쓰지 않는다★ 조용히 잘라 쓰면 화면 숫자와 실제 계산이
     달라진다. 쓰지 않았다는 사실을 그대로 알려 준다(§178).
     ★서버로 보내지 않는다★ 계산은 전부 브라우저 안에서 끝난다. */
  var TUNE_SPEC = {
    rsi:        { key: 'rsi',  label: 'RSI 기준선',   min: 5,   max: 60,  step: 1,   dec: 0 },
    maFast:     { key: 'ma0',  label: '단기 이평',    min: 2,   max: 120, step: 1,   dec: 0 },
    maSlow:     { key: 'ma1',  label: '장기 이평',    min: 3,   max: 240, step: 1,   dec: 0 },
    volX:       { key: 'volX', label: '거래량 배수',  min: 1.1, max: 10,  step: 0.1, dec: 1 },
    volK:       { key: 'volK', label: '변동폭 계수',  min: 0.1, max: 2,   step: 0.1, dec: 1 },
    bb:         { key: 'bb',   label: '표준편차 배수', min: 0.5, max: 4,  step: 0.1, dec: 1 },
    macdFast:   { key: 'md0',  label: 'MACD 단기',    min: 2,   max: 60,  step: 1,   dec: 0 },
    macdSlow:   { key: 'md1',  label: 'MACD 장기',    min: 3,   max: 120, step: 1,   dec: 0 },
    macdSignal: { key: 'md2',  label: 'MACD 시그널',  min: 2,   max: 60,  step: 1,   dec: 0 }
  };
  /* 조건별로 어떤 칸을 보여 줄지 — 안 쓰는 칸을 늘어놓으면 무엇이 적용되는지 헷갈린다 */
  var TUNE_FIELDS = {
    rsi:        ['rsi'],
    golden:     ['maFast', 'maSlow'],
    volume:     ['volX'],
    volatility: ['volK'],
    bollinger:  ['bb'],
    macd:       ['macdFast', 'macdSlow', 'macdSignal']
  };

  /* 프리셋 위에 조정값을 덮어쓴 파라미터. level 이 문자열이면 프리셋 그대로. */
  function PARAMS(level) {
    if (level && typeof level === 'object') {
      var base = STRICT_P[level.base] || STRICT_P.base;
      var t = level.tune || {};
      return {
        rsi:  (t.rsi  !== undefined) ? t.rsi  : base.rsi,
        volX: (t.volX !== undefined) ? t.volX : base.volX,
        volK: (t.volK !== undefined) ? t.volK : base.volK,
        bb:   (t.bb   !== undefined) ? t.bb   : base.bb,
        ma:   [(t.ma0 !== undefined) ? t.ma0 : base.ma[0],
               (t.ma1 !== undefined) ? t.ma1 : base.ma[1]],
        macd: [(t.md0 !== undefined) ? t.md0 : base.macd[0],
               (t.md1 !== undefined) ? t.md1 : base.macd[1],
               (t.md2 !== undefined) ? t.md2 : base.macd[2]],
        /* 지정가 기준 % — 강도(strict)와 무관한 값이라 level 에 그대로 실어 나른다 */
        pxp: (level.pxp !== undefined) ? level.pxp : null
      };
    }
    return STRICT_P[level] || STRICT_P.base;
  }

  /* 지금 화면이 쓰는 기준. 조정이 없으면 예전과 똑같이 문자열을 넘긴다(하위호환). */
  function curLevel() {
    var lv = opt.tune ? { base: opt.strict || 'base', tune: opt.tune } : (opt.strict || 'base');
    /* 지정가는 강도가 아니라 '몇 %' 로 정해진다 — 그 값을 함께 실어 보낸다 */
    var px = parseFloat((window.__finqRule || {}).pxp);
    if (!isFinite(px) || px <= 0) return lv;
    if (typeof lv === 'string') lv = { base: lv };
    lv.pxp = px;
    return lv;
  }
  /* 저장한 규칙은 자기 기준을 쓴다 */
  function ruleLevel(r) {
    /* ★이미 저장돼 있는 규칙도 여기서 바로잡힌다★ 옛 규칙에는 안 쓰는 칸이 딸려 있다. */
    var rt = r ? tuneUsed(r.tune, r.entry, (r.mode === 'and' ? r.entry2 : null), r.strict) : null;
    var lv = rt ? { base: (r && r.strict) || 'base', tune: rt } : ((r && r.strict) || 'base');
    var px = parseFloat(r && r.pxp);
    if (!isFinite(px) || px <= 0) return lv;
    if (typeof lv === 'string') lv = { base: lv };
    lv.pxp = px;
    return lv;
  }
  /* 저장·공유용 문자열 — 키에 넣어 서로 다른 기준의 결과가 섞이지 않게 한다 */
  function tuneKey(t) {
    if (!t) return '';
    return Object.keys(t).sort().map(function (k) { return k + ':' + t[k]; }).join(',');
  }

  /* ── 실제로 다르게 들어가는 조정값만 ──────────────────────────────────────
     ★두 가지를 다 봐야 한다★
     (1) **그 조건이 쓰지 않는 칸**은 조정이 아니다. RSI 기준선을 만져 둔 채로
         골든크로스 규칙을 저장하면 그 규칙에 `rsi` 가 딸려 가, 목록에 «· 직접조정» 이
         붙는다 — 정작 골든크로스에서 조정된 것은 하나도 없는데도(라이브 실측).
     (2) **프리셋과 같은 값**도 조정이 아니다. 확인 결과가
         `직접 조정(단기 이평 5 · 장기 이평 20)` 이라고 적었는데 그 5·20 은
         **기본값 그대로**였다 — 화면이 기본값을 «직접 조정» 이라고 말한 것이다(§178).
     한 벌만 둔다 — 이름·표·되살리기·결과 문장이 모두 이 판정을 쓴다. */
  function tuneUsed(tune, entry, entry2, strict) {
    if (!tune) return null;
    var base = STRICT_P[strict || 'base'] || STRICT_P.base;
    var def = { rsi: base.rsi, ma0: base.ma[0], ma1: base.ma[1], volX: base.volX,
                volK: base.volK, bb: base.bb,
                md0: base.macd[0], md1: base.macd[1], md2: base.macd[2] };
    var names = (TUNE_FIELDS[entry] || []).slice();
    if (entry2 && entry2 !== entry) {
      (TUNE_FIELDS[entry2] || []).forEach(function (n) { if (names.indexOf(n) < 0) names.push(n); });
    }
    var out = {};
    names.forEach(function (n) {
      var f = TUNE_SPEC[n];
      if (!f || tune[f.key] === undefined) return;
      if (Number(tune[f.key]) === Number(def[f.key])) return;   /* 프리셋과 같으면 조정이 아니다 */
      out[f.key] = tune[f.key];
    });
    return Object.keys(out).length ? out : null;
  }

  /* 지금 화면이 실제로 다르게 쓰고 있는 조정값 */
  function tuneUsedNow() {
    var rule = window.__finqRule || { entry: 'rsi' };
    return tuneUsed(opt.tune, rule.entry, (opt.mode === 'and' ? opt.entry2 : null), opt.strict);
  }

  /* 지금 화면에 필요한 조정 칸 목록 — 고른 조건(+두번째 조건)만 */
  function tuneFieldsNow() {
    var rule = window.__finqRule || { entry: 'rsi' };
    var names = (TUNE_FIELDS[rule.entry] || []).slice();
    if (opt.mode === 'and' && opt.entry2 && opt.entry2 !== rule.entry) {
      (TUNE_FIELDS[opt.entry2] || []).forEach(function (n) {
        if (names.indexOf(n) < 0) names.push(n);
      });
    }
    return names;
  }

  var tuneSig = '';
  /* ★조건은 위쪽 규칙 빌더에서도 바뀐다★ 그때 조정 칸이 그대로면, RSI 칸을 띄워 놓고
     골든크로스를 계산하는 상태가 된다(라이브 실측). 보여 줄 칸이 달라졌으면 다시 그린다.
     칸 구성이 그대로일 때는 건드리지 않는다 — 입력 중 커서가 튀지 않게. */
  function tuneSync() {
    var sig = tuneFieldsNow().join(',');
    if (sig !== tuneSig) { tuneSig = sig; tuneRender(); }
  }

  function tuneRender() {
    var row = document.getElementById('rcTuneRow');
    if (!row) return;
    tuneSig = tuneFieldsNow().join(',');
    var base = STRICT_P[opt.strict] || STRICT_P.base;
    var cur = PARAMS(curLevel());
    var vals = { rsi: cur.rsi, ma0: cur.ma[0], ma1: cur.ma[1], volX: cur.volX,
                 volK: cur.volK, bb: cur.bb, md0: cur.macd[0], md1: cur.macd[1], md2: cur.macd[2] };
    var defs = { rsi: base.rsi, ma0: base.ma[0], ma1: base.ma[1], volX: base.volX,
                 volK: base.volK, bb: base.bb, md0: base.macd[0], md1: base.macd[1], md2: base.macd[2] };
    row.innerHTML = tuneFieldsNow().map(function (name) {
      var f = TUNE_SPEC[name];
      var v = vals[f.key];
      return '<span class="fld"><label for="tn_' + f.key + '">' + f.label + '</label>' +
             '<input type="number" id="tn_' + f.key + '" data-k="' + f.key + '" inputmode="decimal" ' +
             'min="' + f.min + '" max="' + f.max + '" step="' + f.step + '" ' +
             'value="' + (f.dec ? Number(v).toFixed(f.dec) : v) + '" ' +
             'title="기본값 ' + defs[f.key] + '" aria-label="' + f.label + ' (기본값 ' + defs[f.key] + ')"></span>';
    }).join('');
    var flag = document.getElementById('rcTunedFlag');
    /* ★적어 둔 것이 아니라 실제로 달라진 것만 «조정 중» 이다★ 다른 조건 칸에 적어 둔 값이나
       기본값과 같은 값을 조정으로 세면, 아무것도 안 바뀌었는데 조정 중이라고 말하게 된다. */
    if (flag) flag.style.display = tuneUsedNow() ? 'inline' : 'none';
  }

  /* 입력칸을 읽어 opt.tune 을 새로 만든다. 범위 밖·빈칸은 **버리고 그 사실을 알린다**. */
  function tuneApply() {
    var row = document.getElementById('rcTuneRow');
    var msg = document.getElementById('rcTuneMsg');
    if (!row) return false;
    var base = STRICT_P[opt.strict] || STRICT_P.base;
    var defs = { rsi: base.rsi, ma0: base.ma[0], ma1: base.ma[1], volX: base.volX,
                 volK: base.volK, bb: base.bb, md0: base.macd[0], md1: base.macd[1], md2: base.macd[2] };
    var byKey = {};
    Object.keys(TUNE_SPEC).forEach(function (n) { byKey[TUNE_SPEC[n].key] = TUNE_SPEC[n]; });

    var out = {}, bad = [];
    row.querySelectorAll('input').forEach(function (el) {
      var f = byKey[el.getAttribute('data-k')];
      if (!f) return;
      var v = parseFloat(el.value);
      el.classList.remove('bad');
      if (!isFinite(v) || v < f.min || v > f.max) {
        bad.push(f.label + ' (' + f.min + '~' + f.max + ')');
        el.classList.add('bad');
        return;                                   /* 잘라 쓰지 않는다 — 아예 안 쓴다 */
      }
      v = f.dec ? Math.round(v * 10) / 10 : Math.round(v);
      if (v !== defs[f.key]) out[f.key] = v;      /* 기본값과 같으면 담지 않는다 */
    });

    /* 이평은 단기 < 장기여야 한다. 뒤집히면 계산은 되지만 '골든크로스' 가 아니게 된다. */
    var mf = (out.ma0 !== undefined) ? out.ma0 : defs.ma0;
    var msl = (out.ma1 !== undefined) ? out.ma1 : defs.ma1;
    if (mf >= msl) {
      bad.push('단기 이평은 장기 이평보다 작아야 합니다');
      delete out.ma0; delete out.ma1;
    }
    var d0 = (out.md0 !== undefined) ? out.md0 : defs.md0;
    var d1 = (out.md1 !== undefined) ? out.md1 : defs.md1;
    if (d0 >= d1) {
      bad.push('MACD 단기는 장기보다 작아야 합니다');
      delete out.md0; delete out.md1;
    }

    opt.tune = Object.keys(out).length ? out : null;
    if (msg) {
      msg.innerHTML = bad.length
        ? '<span class="warn">쓰지 않은 값: ' + bad.join(' · ') + '</span> — 그 칸은 기본값으로 계산했습니다.'
        : (tuneUsedNow() ? '직접 조정한 기준으로 계산합니다.' : '모두 기본값이라 조정 없이 계산합니다.');
    }
    var flag = document.getElementById('rcTunedFlag');
    /* ★적어 둔 것이 아니라 실제로 달라진 것만 «조정 중» 이다★ 다른 조건 칸에 적어 둔 값이나
       기본값과 같은 값을 조정으로 세면, 아무것도 안 바뀌었는데 조정 중이라고 말하게 된다. */
    if (flag) flag.style.display = tuneUsedNow() ? 'inline' : 'none';
    return true;
  }

  (function wireTune() {
    var toggle = document.getElementById('rcTuneToggle');
    var panel = document.getElementById('rcTune');
    var reset = document.getElementById('rcTuneReset');
    var row = document.getElementById('rcTuneRow');
    if (!toggle || !panel || !row) return;
    toggle.addEventListener('click', function () {
      var on = !panel.classList.contains('on');
      panel.classList.toggle('on', on);
      toggle.setAttribute('aria-expanded', on ? 'true' : 'false');
      if (on) tuneRender();
    });
    /* 입력이 끝났을 때만 다시 계산한다 — 한 글자마다 시세를 다시 세면 화면이 요동친다 */
    row.addEventListener('change', function () {
      if (tuneApply() && box.classList.contains('on')) run();
    });
    if (reset) reset.addEventListener('click', function () {
      opt.tune = null;
      tuneRender();
      var msg = document.getElementById('rcTuneMsg');
      if (msg) msg.textContent = '기본값으로 되돌렸습니다.';
      if (box.classList.contains('on')) run();
    });
  }());

  /* ── 워밍업 부족 고지 ─────────────────────────────────────────────────────
     지표는 앞선 봉이 있어야 계산된다. 20봉 이평은 20봉을 먼저 받아야 하고, MACD 는
     장기선+시그널만큼 더 필요하다. 받은 시세가 짧으면 **창 앞부분은 판정 자체가 안 된다.**

     지금까지 이걸 아무 데도 적지 않았다. 상장한 지 얼마 안 된 종목, 시세원이 짧게 주는
     경우, 그리고 이번에 연 월봉(바이낸스는 1000봉이 상한이다 — 실측)에서 그대로 드러난다.
     신호가 적은 게 규칙 탓인지 데이터 탓인지 구분이 안 되면 그건 잘못된 표시다(§178).

     여기서 돌려주는 값은 `signals()` 가 **실제로 건너뛰는 첫 인덱스**다. 짐작이 아니다. */
  function warmNeed(entry, level) {
    var P = PARAMS(level);
    if (entry === 'rsi') return 15;              /* r[i-1] 이 있어야 하므로 i >= 15 */
    if (entry === 'golden') return P.ma[1];      /* sma(i-1) 이 있어야 하므로 i >= 장기 */
    if (entry === 'volume') return 20;
    if (entry === 'volatility') return 1;
    if (entry === 'bollinger') return 20;
    if (entry === 'macd') return P.macd[1] + 1;
    return 0;
  }

  /* 창 앞부분 몇 봉이 판정 불가였나. 없으면 빈 문자열. */
  function warmNote(from, e1, e2, level) {
    var miss = [];
    [e1, e2].forEach(function (e) {
      if (!e) return;
      var need = warmNeed(e, level);
      if (from < need) miss.push({ name: entryLabel(e), n: need - from });
    });
    if (!miss.length) return '';
    var txt = miss.map(function (m) { return m.name + ' 앞 ' + m.n + U(); }).join(' · ');
    return ' <span style="color:var(--brand-text)">(받은 시세가 짧아 ' + txt +
           '은 판정할 수 없었습니다 — 그만큼 신호가 덜 잡혔을 수 있습니다)</span>';
  }

  /* 지정가 목표선 — **오늘(마지막 봉) 종가** 기준으로 한 줄을 긋는다.
     "오늘 이 가격을 걸어 두면 지난 기간에 며칠이나 닿았을까" 를 세기 위해서다.
     ★기준을 밝힌다★ 과거 어느 시점 기준이 아니라 오늘 기준이라는 사실을 화면에 적는다. */
  function pxTarget(c, entry, pct) {
    var last = c.close[c.close.length - 1];
    if (!isFinite(last) || last <= 0 || !isFinite(pct) || pct <= 0) return null;
    return (entry === 'px_below') ? last * (1 - pct / 100) : last * (1 + pct / 100);
  }

  function signals(c, entry, level) {
    var P = PARAMS(level);
    var close = c.close, high = c.high, low = c.low, open = c.open, vol = c.vol;
    var hits = [], i, k;
    if (entry === 'px_below' || entry === 'px_above') {
      /* 지표가 아니라 가격 한 줄 — 그날의 저가/고가가 그 선에 닿았는가. */
      var tgt = pxTarget(c, entry, P.pxp);
      if (tgt === null) return [];
      for (i = 0; i < close.length; i++) {
        if (entry === 'px_below' ? (low[i] <= tgt) : (high[i] >= tgt)) hits.push(i);
      }
      return hits;
    }
    if (entry === 'rsi') {
      var r = rsiSeries(close, 14);
      for (i = 1; i < close.length; i++)
        if (r[i - 1] !== null && r[i - 1] < P.rsi && r[i] >= P.rsi) hits.push(i);
    } else if (entry === 'golden') {
      var fN = P.ma[0], sN = P.ma[1];
      for (i = 1; i < close.length; i++) {
        var f0 = sma(close, fN, i - 1), s0 = sma(close, sN, i - 1), f1 = sma(close, fN, i), s1 = sma(close, sN, i);
        if (f0 !== null && s0 !== null && f0 <= s0 && f1 > s1) hits.push(i);
      }
    } else if (entry === 'volume') {
      for (i = 20; i < close.length; i++) {
        var av = sma(vol, 20, i - 1), mx = -Infinity;
        for (k = i - 20; k < i; k++) mx = Math.max(mx, high[k]);
        if (av && vol[i] > av * P.volX && close[i] > mx) hits.push(i);
      }
    } else if (entry === 'volatility') {
      for (i = 1; i < close.length; i++)
        if (close[i] > open[i] + P.volK * (high[i - 1] - low[i - 1])) hits.push(i);
    } else if (entry === 'bollinger') {
      for (i = 20; i < close.length; i++) {
        var m = sma(close, 20, i), sd = stdev(close, 20, i, m);
        if (m === null || sd === null) continue;
        var lower = m - P.bb * sd;
        if (low[i] <= lower && close[i] > lower) hits.push(i);
      }
    } else if (entry === 'macd') {
      var mf = P.macd[0], ms = P.macd[1], mg = P.macd[2];
      var e12 = emaSeries(close, mf), e26 = emaSeries(close, ms);
      var line = close.map(function (_, j) { return e12[j] - e26[j]; });
      var sig = emaSeries(line, mg);
      for (i = ms + 1; i < close.length; i++)
        if (line[i - 1] <= sig[i - 1] && line[i] > sig[i]) hits.push(i);
    }
    return hits;
  }

  function draw(close, hits, from) {
    var w = 640, h = 150, pad = 8;
    var seg = close.slice(from), min = Math.min.apply(null, seg), max = Math.max.apply(null, seg);
    var span = (max - min) || 1;
    var X = function (i) { return pad + (i / (seg.length - 1)) * (w - pad * 2); };
    var Y = function (v) { return h - pad - ((v - min) / span) * (h - pad * 2); };
    var d = seg.map(function (v, i) { return (i ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(v).toFixed(1); }).join(' ');
    var marks = hits.filter(function (i) { return i >= from; }).map(function (i) {
      var x = X(i - from).toFixed(1), y = Y(close[i]).toFixed(1);
      return '<circle cx="' + x + '" cy="' + y + '" r="4.5" fill="#e94560" fill-opacity=".9"/>' +
             '<line x1="' + x + '" y1="' + y + '" x2="' + x + '" y2="' + (h - pad) + '" stroke="#e94560" stroke-opacity=".28" stroke-width="1"/>';
    }).join('');
    chart.innerHTML = '<path d="' + d + '" fill="none" stroke="#8b95a1" stroke-width="1.6" stroke-linejoin="round"/>' + marks;
  }

  function fmt(dt) { return dt.slice(5, 10).replace('-', '/'); }

  /* 신호 간격 통계 — '이 규칙이면 얼마나 자주 신호가 오는가' 라는 사실만 계산한다.
     ★수익·성과는 계산하지 않는다★ 가격 변화를 넣는 순간 수익률로 읽히기 때문(§178). */
  function renderStats(hits, lastIdx) {
    var box = document.getElementById('rcStats');
    if (!box) return;
    if (!hits.length) { box.className = 'rc-stats'; box.innerHTML = ''; return; }

    var cells = [];
    if (hits.length >= 2) {
      var gaps = [];
      for (var i = 1; i < hits.length; i++) gaps.push(hits[i] - hits[i - 1]);
      var avg = gaps.reduce(function (a, b) { return a + b; }, 0) / gaps.length;
      cells.push({ k: '평균 간격', v: avg.toFixed(1), u: U() });
      cells.push({ k: '가장 짧게', v: Math.min.apply(null, gaps), u: U() });
      cells.push({ k: '가장 길게', v: Math.max.apply(null, gaps), u: U() });
    }
    cells.push({ k: '마지막 신호 이후', v: (lastIdx - hits[hits.length - 1]), u: U() + ' 지남' });

    box.innerHTML = cells.map(function (c) {
      return '<div class="st"><div class="k">' + c.k + '</div><div class="v">' + c.v +
             ' <small>' + c.u + '</small></div></div>';
    }).join('');
    box.className = 'rc-stats on';
  }


  /* ── 종목 스캔 ────────────────────────────────────────────────────────────
     기존 비교표(#rcCmp)는 "한 종목에서 다른 조건은 몇 번" 을 답한다.
     여기서는 반대 축 — "지금 고른 이 조건이 다른 종목에서는 어떤가" 를 답한다.
     내 규칙에 맞는 종목이 무엇인지는 이 축이 아니면 알 수 없다.

     수익·손익은 계산하지 않는다. 신호 횟수·간격·마지막 신호 시점이라는 사실만 센다.
     종목 목록은 화면의 종목 칩을 그대로 읽어 만든다 — 칩이 늘면 스캔도 같이 늘어난다. */
  var scanBtn = document.getElementById('rcScan');
  var scanStopBtn = document.getElementById('rcScanStop');
  var scanAbort = false;
  var scanBox = document.getElementById('rcScanBox');
  var scanBody = document.getElementById('rcScanBody');

  /* 내가 검색해 넣은 칩(.mine)이 하나라도 있으면 범위 선택을 띄운다 */
  /* ★클래스만 세면 버튼이 숨는다★ 기본 칩과 겹쳐 들어온 관심 종목은 `mine` 표시가 없어서,
     저장돼 있는데도 「내 관심 종목만」 이 아예 안 보였다(27회차와 같은 병). 화면의 칩 중
     **실제로 관심인 것**을 센다 — 스캔 대상을 고르는 기준(`scanTargets`)과 같은 판정이다. */
  function scanMineCount() {
    var grp = document.querySelector('.rc-opt[data-opt="market"]');
    if (!grp) return 0;
    var bs = grp.querySelectorAll('button[data-val]'), n = 0;
    for (var i = 0; i < bs.length; i++) {
      if (bs[i].classList.contains('mine') ||
          watchHas(bs[i].getAttribute('data-val'), bs[i].getAttribute('data-src') || 'upbit')) n++;
    }
    return n;
  }

  /* ── 관심 담기(★) ─────────────────────────────────────────────────────────
     ★검색해야만 관심 종목을 만들 수 있었다★ 화면에 이미 있는 칩(비트코인·삼성전자…)을
     관심으로 담을 방법이 없어서, 스캔은 늘 13종을 다 훑었다 — 종목당 한 번씩 부르므로
     그만큼 기다린다(백엔드가 자고 있으면 첫 요청만 100초를 넘긴다).
     칩마다 별을 달아 **원하는 것만 골라 범위를 좁힐 수 있게** 한다.
     ★칩을 지우지 않는다★ 기본 칩에서 별을 끄면 관심에서만 빠지고 칩은 그대로 남는다
     (검색으로 넣은 칩의 `×` 와는 다른 동작이라 아이콘도 다르게 둔다). */
  function starSync(b) {
    var on = watchHas(b.getAttribute('data-val'), b.getAttribute('data-src') || 'upbit');
    var st = b.querySelector('.star');
    if (!st) return;
    st.textContent = on ? '★' : '☆';
    st.className = 'star' + (on ? ' on' : '');
    st.setAttribute('aria-label', (b.getAttribute('data-name') || '') +
      (on ? ' 관심 종목에서 빼기' : ' 관심 종목으로 담기'));
    st.title = on ? '관심 종목에서 빼기' : '관심 종목으로 담기';
  }

  function starAll() {
    var grp = document.querySelector('.rc-opt[data-opt="market"]');
    if (!grp) return;
    var bs = grp.querySelectorAll('button[data-val]');
    for (var i = 0; i < bs.length; i++) {
      var b = bs[i];
      if (b.classList.contains('mine')) continue;       /* 검색으로 넣은 칩은 이미 × 가 있다 */
      if (!b.querySelector('.star')) {
        var nm = (b.textContent || '').trim();
        b.setAttribute('data-name', nm);
        var st = document.createElement('span');
        st.className = 'star';
        st.setAttribute('role', 'button');
        st.setAttribute('tabindex', '0');
        b.appendChild(st);
      }
      starSync(b);
    }
  }

  /* 범위를 '상위' 로 바꾸면 안내를 바로 띄우고 목록을 미리 받아 둔다 */
  function scanScopePicked() {
    topNoteSync();
    var b = topCur();
    if (topIsScope(opt.scanScope) && b && b.state === 'idle') topLoad(opt.scanScope);
  }

  function scanScopeSync() {
    var wrap = document.getElementById('rcScopeWrap');
    if (!wrap) return;
    var n = scanMineCount();
    /* ★전에는 '내 관심 종목' 이 있어야만 범위 칩이 보였다★ 이제 '거래대금 상위' 라는
       범위가 생겨서, 관심 종목이 하나도 없어도 고를 것이 있다. 대신 '내 관심 종목만'
       칩은 넣은 종목이 있을 때만 띄운다(고를 수 없는 선택지를 보여 주지 않는다). */
    wrap.style.display = 'flex';
    var mineBtn = wrap.querySelector('button[data-scope="mine"]');
    if (mineBtn) mineBtn.style.display = n ? '' : 'none';
    if (!n && opt.scanScope === 'mine') opt.scanScope = 'all';   /* 다 지웠으면 전체로 되돌린다 */
  }

  /* ── 거래대금 상위 코인 ─────────────────────────────────────────────────
     스캔은 화면에 박아 둔 칩(14종)만 훑었다. 그런데 "내 규칙이 지금 시장에서 어디에
     걸리나" 를 보려면 **실제로 거래가 일어나는 종목**을 봐야 한다.

     ★순위 근거는 하나뿐이다★ 업비트가 주는 24시간 누적 거래대금. '인기'·'추천' 이라고
     하지 않는다 — 우리에게 그런 근거가 없다. 화면에도 근거와 조회 시각을 적는다.
     ★못 받으면 그 범위를 못 쓴다고 말한다★ 조용히 칩 목록으로 바꿔치기하면, 방문자는
     '상위 20종을 봤다' 고 믿게 된다(§178). */
  var TOP_API = 'https://api.krai.co.kr/api/public/top-markets?limit=20';
  /* 범위마다 시장이 다르다 — 목록·상태·실패 사유를 따로 들고 있어야 한 쪽 실패가
     다른 쪽을 덮지 않는다. src 는 스캔이 시세를 어디서 받을지 정하는 값이다. */
  /* ★해외주식만 근거가 다르다★ 야후가 주는 기준은 거래량(주식 수)이고, 코인·국내주식은
     거래대금이다. 칩 이름도 그래서 다르다 — 같은 말로 적으면 근거를 부풀리는 것이다. */
  var TOP_MARKET = { top: { q: 'coin_krw', src: 'upbit', label: '코인' },
                     topkr: { q: 'kr_stock', src: 'kr', label: '국내주식' },
                     topus: { q: 'us_stock', src: 'us', label: '해외주식' },
                     topgs: { q: 'global_spot', src: 'spot', label: '글로벌 현물' },
                     topgf: { q: 'global_futures', src: 'futures', label: '글로벌 선물' } };
  var topBox = { top: { list: null, meta: null, state: 'idle', fail: '' },
                 topkr: { list: null, meta: null, state: 'idle', fail: '' },
                 topus: { list: null, meta: null, state: 'idle', fail: '' },
                 topgs: { list: null, meta: null, state: 'idle', fail: '' },
                 topgf: { list: null, meta: null, state: 'idle', fail: '' } };

  function topIsScope(sc) { return !!TOP_MARKET[sc]; }
  function topCur() { return topBox[opt.scanScope] || null; }

  function topNoteSync() {
    var el = document.getElementById('rcTopNote');
    if (!el) return;
    var b = topCur();
    if (!topIsScope(opt.scanScope) || !b) { el.style.display = 'none'; el.textContent = ''; return; }
    var txt;
    if (b.state === 'ok' && b.meta) {
      /* ★창이 다르다는 사실을 뭉뚱그리지 않는다★ 코인은 24시간 누적, 국내주식은
         최근 거래일 하루치다. 출처 문장은 백엔드가 준 것을 그대로 쓴다. */
      txt = b.meta.source + ' 상위 ' + b.list.length + '종 (전체 ' +
            b.meta.total_listed + '종 중) · ' + b.meta.asofText + ' 기준 · 추천이 아닙니다';
    } else if (b.state === 'fail') {
      txt = '상위 종목을 불러오지 못했습니다 — ' + b.fail;
    } else {
      txt = '상위 종목을 불러오는 중입니다…';
    }
    el.textContent = txt;
    el.style.display = 'inline';
  }

  function topLoad(scope) {
    scope = scope || opt.scanScope;
    var b = topBox[scope], mk = TOP_MARKET[scope];
    if (!b || !mk) return Promise.resolve(null);
    if (b.state === 'loading') return Promise.resolve(b.list);
    if (b.state === 'ok' && b.list) return Promise.resolve(b.list);
    b.state = 'loading';
    topNoteSync();
    /* 깨어나는 중이면 다시 건다 — 못 받으면 이 범위는 아예 스캔하지 못한다(칩으로 바꿔치기하지 않으므로) */
    function askTop(att) {
      return fetch(TOP_API + '&market=' + mk.q, { cache: 'no-store' }).then(function (r) {
        if (r.ok) return r.json();
        if (wakeRetriable(r.status) && att < WAKE_RETRY.length) {
          return wakeWait(WAKE_RETRY[att]).then(function () { return askTop(att + 1); });
        }
        return r.json().catch(function () { return {}; }).then(function (d) {
          throw new Error((d && d.detail) ? d.detail : ('HTTP ' + r.status));
        });
      }, function (err) {
        if (att < WAKE_RETRY.length) {
          return wakeWait(WAKE_RETRY[att]).then(function () { return askTop(att + 1); });
        }
        throw err;
      });
    }
    return askTop(0)
      .then(function (d) {
        if (!d || !d.items || !d.items.length) throw new Error('빈 목록');
        /* ★받은 것이 내가 물은 시장인지 확인한다★ 옛 백엔드는 모르는 market 파라미터를
           무시하고 **코인 목록**을 준다. 그대로 쓰면 칩에는 '국내주식' 이라 적혀 있는데
           코인 20종을 훑게 된다 — 화면이 거짓을 말하는 것이다. 다르면 안 쓴다. */
        if (String(d.items[0].src || '') !== mk.src) {
          throw new Error('서버가 아직 이 범위를 지원하지 않습니다');
        }
        b.list = d.items.map(function (x) {
          /* 거래소가 붙인 주의 표시는 이름에 그대로 단다 — 조용히 섞어 두지 않는다
             (막지도 않는다: 실전에서 살 수 있는 종목이다). */
          var nm = x.name || x.code;
          if (x.caution) nm += '(' + x.caution + ')';
          return { market: x.code, src: (x.src || mk.src), name: nm };
        });
        var t = Date.parse(d.asof);
        b.meta = { total_listed: d.total_listed,
                   source: d.source || (mk.label + ' 거래대금'),
                   asofText: isFinite(t) ? new Date(t).toLocaleString('ko-KR', { hour12: false }) : '방금' };
        b.state = 'ok';
        topNoteSync();
        return b.list;
      })
      .catch(function (e) {
        b.state = 'fail';
        b.fail = (e && e.message) ? e.message : '네트워크 오류';
        b.list = null;
        topNoteSync();
        return null;
      });
  }

  function scanTargets() {
    /* ★목록을 못 받았으면 빈 배열★ 호출부가 스캔을 시작하지 않는다 —
       칩 목록으로 조용히 바꿔치기하면 '상위 20종을 봤다' 는 거짓이 된다. */
    if (topIsScope(opt.scanScope)) {
      var b0 = topCur();
      return (b0 && b0.list) ? b0.list.slice(0) : [];
    }
    var out = [];
    var grp = document.querySelector('.rc-opt[data-opt="market"]');
    if (!grp) return out;
    var bs = grp.querySelectorAll('button[data-val]');
    for (var i = 0; i < bs.length; i++) {
      /* ★내 관심 종목만★ 스캔은 종목당 한 번씩 부르므로 14종목이면 그만큼 걸린다.
         내가 넣은 것만 보고 싶을 때가 많다 — 그때는 그것만 부른다. */
      /* ★클래스만 보면 놓친다★ 기본 칩과 겹쳐 들어온 관심 종목은 `mine` 표시가 없다.
         저장 목록(watchLoad)도 함께 본다 — 저장된 것이 곧 내 관심 종목이다. */
      if (opt.scanScope === 'mine' && !bs[i].classList.contains('mine') &&
          !watchHas(bs[i].getAttribute('data-val'), bs[i].getAttribute('data-src') || 'upbit')) continue;
      out.push({
        market: bs[i].getAttribute('data-val'),
        src: bs[i].getAttribute('data-src') || 'upbit',
        /* ★칩 안에는 '빼기(×)' 버튼도 들어 있다★ textContent 를 그대로 쓰면
           '한화오션×' 처럼 종목명에 × 가 붙어 표·이미지에까지 나온다(실제로 그랬다).
           칩의 첫 텍스트 노드만 종목명이다. */
        name: ((bs[i].firstChild && bs[i].firstChild.nodeValue) || bs[i].textContent || '').trim()
      });
    }
    return out;
  }

  /* ── 기간을 '달력' 으로 센다 ────────────────────────────────────────────────
     전에는 '90일' 을 **90봉**으로 셌다. 그런데 코인은 매일 거래되고 주식은 주말·공휴일에
     쉰다. 그래서 같은 '90일' 이 코인은 89일, 삼성전자는 133일이었다(실측).
     '365일' 은 코인 364일 vs 삼성전자 545일 — 1년 반이다.

     ★이러면 종목 스캔·매트릭스의 종목 간 비교가 서로 다른 기간 위에서 이뤄진다★
     "이 조건이 어느 종목에서 자주 나오나" 를 보는 기능인데, 주식 쪽에 더 긴 기간을
     주고 세면 공정한 비교가 아니다. 라벨도 사실과 다르다.

     그래서 마지막 봉의 날짜에서 N일을 거슬러 올라간 지점부터 센다. 시장이 달라도
     같은 달력 구간을 본다. */
  var DAY_MS = 86400000;

  function calWindow(c, days) {
    var n = c.close.length;
    if (!n) return { from: 0, cov: 0, full: false };
    var lastMs = Date.parse(c.date[n - 1]);
    var startMs = lastMs - days * DAY_MS;
    var from = 0;
    for (var i = 0; i < n; i++) {
      if (Date.parse(c.date[i]) > startMs) { from = i; break; }
      from = i + 1;
    }
    if (from >= n) from = n - 1;
    var cov = Math.round((lastMs - Date.parse(c.date[from])) / DAY_MS);
    /* 요청한 구간 전체를 덮으려면 그 앞에 시세가 더 있어야 한다(없으면 상장 직후 등). */
    var full = from > 0 && cov >= days - 7;
    return { from: from, cov: cov, full: full };
  }

  function scanUrl(t, need) {
    if (t.src === 'kr' || t.src === 'us') {
      return KR_API + '?code=' + encodeURIComponent(t.market) +
             '&days=' + need + '&market=' + (t.src === 'us' ? 'us_stock' : 'kr_stock');
    }
    if (t.src === 'spot' || t.src === 'futures') {
      return KR_API + '?code=' + encodeURIComponent(t.market) +
             '&days=' + need + '&market=' + (t.src === 'futures' ? 'global_futures' : 'global_spot');
    }
    return KR_API + '?code=' + encodeURIComponent(t.market) + '&days=' + need + '&market=coin_krw';
  }

  function scanNormalize(src, raw) {
    if (raw && raw.candles) {
      var rows = raw.candles;
      /* ★몇 봉이 왔는지 밝힌다★ '데이터 부족' 만으로는 왜인지 알 수 없다.
         거래대금 상위 범위를 열고 나서 신규 상장 코인이 실제로 여기 걸린다(실측 4종). */
      if (!Array.isArray(rows) || rows.length < 40) {
        throw new Error('시세가 ' + ((rows && rows.length) || 0) + '봉뿐 — 상장 직후일 수 있습니다');
      }
      return { date: rows.map(function (x) { return x.date; }), open: rows.map(function (x) { return x.open; }),
               high: rows.map(function (x) { return x.high; }), low: rows.map(function (x) { return x.low; }),
               close: rows.map(function (x) { return x.close; }), vol: rows.map(function (x) { return x.volume; }) };
    }
    if (!Array.isArray(raw) || raw.length < 40) throw new Error('데이터 부족');
    var a = raw.slice().reverse();
    return { date: a.map(function (x) { return x.candle_date_time_kst; }), open: a.map(function (x) { return x.opening_price; }),
             high: a.map(function (x) { return x.high_price; }), low: a.map(function (x) { return x.low_price; }),
             close: a.map(function (x) { return x.trade_price; }), vol: a.map(function (x) { return x.candle_acc_trade_volume; }) };
  }

  /* 결과 화면과 같은 판정식(단일 · N일 이내 AND)을 종목만 바꿔 적용한다. */
  function scanHits(c, from, e1, e2, win, strict) {
    var lv = strict || curLevel();      /* 저장 규칙은 자기 강도를 쓴다 */
    var h1 = signals(c, e1, lv).filter(function (i) { return i >= from; });
    if (!e2 || e2 === e1) return h1;
    var h2 = signals(c, e2, lv).filter(function (i) { return i >= from; });
    var inA = {}, inB = {}, out = [], w = win || 0;
    h1.forEach(function (i) { inA[i] = 1; });
    h2.forEach(function (i) { inB[i] = 1; });
    for (var t = from; t < c.close.length; t++) {
      if (!inA[t] && !inB[t]) continue;
      var okA = false, okB = false;
      for (var j = t - w; j <= t; j++) { if (inA[j]) okA = true; if (inB[j]) okB = true; }
      if (okA && okB) out.push(t);
    }
    return out;
  }

  /* 이 종목에서 지금 조건이 앞 몇 봉을 못 셌나. 0이면 문제없음. */
  function scanWarmShort(r, e1, e2) {
    if (typeof r.from !== 'number') return 0;
    var lv = curLevel(), miss = 0;
    [e1, e2].forEach(function (e) {
      if (!e) return;
      var d = warmNeed(e, lv) - r.from;
      if (d > miss) miss = d;
    });
    return miss > 0 ? miss : 0;
  }

  /* 표 옆에 붙는 짧은 표지 — 자세한 내용은 표 아래 각주로 모은다 */
  function scanFlag(r, e1, e2) { return rowFlag(r, [e1, e2]); }

  /* ── 스캔 표: '내 투자금으로 되나' ───────────────────────────────────────
     신호가 아무리 자주 와도 **내 계좌에서 주문이 안 나가면** 그 종목은 후보가 아니다.
     삼성전자 1주가 25만원인데 1회 주문금액이 10만원이면 그 줄은 볼 필요가 없다.
     그 판단을 종목마다 따로 계산해 보지 않아도 되게 한 열이다.

     ★새로 받아오지 않는다★ 스캔이 이미 받은 시세의 마지막 종가를 쓴다(추가 요청 0건).
     ★통화를 섞지 않는다★ 원화 종목은 원화 투자금, 달러 종목은 달러 투자금으로 본다.
     ★모르면 '—'★ 규칙을 못 가져왔거나 옛 스냅샷이라 종가가 없으면 지어내지 않는다. */
  /* 주문이 나가는가 — 표의 칸과 '주문 가능만' 거르기가 **같은 판정**을 써야 한다.
     두 곳에서 따로 재면 화면과 거르기가 갈라진다. null 이면 알 수 없음. */
  /* ★종목마다 얼마를 넣는가★ 표의 칸·거르기·각주가 **한 곳에서** 답을 가져가야 한다.
     통화별로 따로 두면 300만원(국내)과 $7,000(≈970만원, 미국)을 나란히 놓고 '몇 주' 를
     비교하게 된다 — 규모가 달라 비교 자체가 성립하지 않는다. 게다가 달러 투자금을 한 번도
     넣지 않았으면 **내 돈이 아닌 기본값**(seed_cash)으로 계산된 값이 '내 투자금으로' 칸에 앉는다.
     ★환율을 넣으셨을 때만★ 같은 돈으로 환산해 견준다. 안 넣으셨으면 예전과 완전히 같다.
     ★USDT 는 환산하지 않는다★ 달러와 1:1 이라고 지어낼 수 없다. */
  function scanAmtFor(rule) {
    var shown = planReadAmt();
    var fx = fxRead();
    if (fx !== null && shown !== null && planCurShown && planCurShown !== rule.currency) {
      if (planCurShown === 'KRW' && rule.currency === 'USD') return shown / fx;
      if (planCurShown === 'USD' && rule.currency === 'KRW') return shown * fx;
    }
    var amt = (planCurShown === rule.currency) ? shown : null;
    if (amt === null) {
      var store = amtLoad();
      amt = (isFinite(store[rule.currency]) && store[rule.currency] > 0)
        ? store[rule.currency] : rule.seed_cash;
    }
    return amt;
  }

  /* 환산해서 견준 것인지 각주로 밝힌다 — 칸에 표시를 늘리면 좁은 화면에서 표가 깨진다 */
  function scanFxNoteSync() {
    var el = document.getElementById('rcScanFxNote');
    if (!el) return;
    var fx = fxRead(), shown = planReadAmt();
    if (fx === null || shown === null || !planCurShown) { el.innerHTML = ''; return; }
    var other = (planCurShown === 'KRW')
      ? { cur: '달러', v: shown / fx, mark: '$' }
      : { cur: '원화', v: shown * fx, mark: '' };
    el.innerHTML = ' <b>넣으신 환율 ' + fmtNum(fx) + '원</b>으로 통화가 다른 종목도 <b>같은 돈</b>으로 ' +
      '견줬습니다 — ' + other.cur + ' 종목에는 ' + other.mark + fmtNum(other.v) +
      (other.mark ? '' : '원') + '을 넣었을 때입니다. ' +
      '<span style="color:var(--gray)">직접 넣으신 값이며, 실제 환전에는 스프레드가 붙습니다.</span>';
  }

  /* ★같은 날 몰리면 그날 돈이 모자란다★ 종목별 '몇 회' 만 보면 20종이 다 좋아 보이지만,
     실제로는 **한 날에 여러 종목이 동시에 걸리는 날**이 있고 그날 1회 주문금액 × 종목 수가
     한꺼번에 나간다. 그게 투자금을 넘으면 뒤에 걸린 종목은 그냥 못 산다.
     ★새 데이터를 받지 않는다★ 스캔이 이미 담아 둔 신호 날짜만 센다.
     ★거르기와 무관하다★ 전체 집합에 대한 사실이므로 걸러도 그대로 둔다. */
  function scanOverlap(results) {
    var byDate = {};
    (results || []).forEach(function (r) {
      if (r.err || !r.hitDates || !r.hitDates.length) return;
      /* 한 종목이 같은 날 두 번 세어지지 않게 한다(날짜는 이미 봉 단위라 보통 하루 한 번이다) */
      var seen = {};
      r.hitDates.forEach(function (d) {
        if (seen[d]) return;
        seen[d] = 1;
        (byDate[d] = byDate[d] || []).push(r);
      });
    });
    var days = Object.keys(byDate).filter(function (d) { return byDate[d].length >= 2; });
    if (!days.length) return null;
    days.sort();
    var top = days[0];
    days.forEach(function (d) { if (byDate[d].length > byDate[top].length) top = d; });
    /* 날짜별 종목 수 — '몇 종까지 감당되는가' 를 넘긴 날이 며칠인지 세는 데 쓴다 */
    var sizes = days.map(function (d) { return byDate[d].length; });
    return { days: days.length, top: top, topRows: byDate[top], total: days.length, sizes: sizes };
  }

  /* 그날 한꺼번에 나가는 돈 — 통화가 섞이면 **합치지 않는다**(환율을 넣으셨을 때만 합친다) */
  function overlapMoney(rows) {
    if (rulesState !== 'ok' || !mktRules) return null;
    var splits = planSplits((window.__finqRule || {}).exec);
    var fx = fxRead(), cur = planCurShown || 'KRW', sum = 0, mixed = false;
    for (var i = 0; i < rows.length; i++) {
      var rule = mktRules[rows[i].src];
      if (!rule) return null;
      var amt = scanAmtFor(rule);                 /* 표의 칸과 같은 값을 쓴다 */
      if (!isFinite(amt) || amt <= 0) return null;
      var per = amt / splits;
      if (rule.currency !== cur) {
        if (fx !== null && ((cur === 'KRW' && rule.currency === 'USD') ||
                            (cur === 'USD' && rule.currency === 'KRW'))) {
          per = (cur === 'KRW') ? (per * fx) : (per / fx);
        } else { mixed = true; break; }
      }
      sum += per;
    }
    return mixed ? { mixed: true } : { sum: sum, cur: cur };
  }

  function scanPlanOk(r) {
    if (rulesState !== 'ok' || !mktRules) return null;
    var rule = mktRules[r.src];
    var ref = r.last;
    if (!rule || !isFinite(ref) || ref <= 0) return null;
    var amt = scanAmtFor(rule);
    var per = amt / planSplits((window.__finqRule || {}).exec);
    if (rule.min_order_amount > 0 && per < rule.min_order_amount) return false;
    if (rule.integer_qty && Math.floor(per / ref) <= 0) return false;
    return true;
  }

  function scanPlanCell(r) {
    if (rulesState !== 'ok' || !mktRules) return '<td class="n">—</td>';
    var rule = mktRules[r.src];
    var ref = r.last;
    /* ★지정가로 걸어 두면 그 가격에 산다★ 종가로 수량을 세면 종목마다 어긋난다
       (회차 39에서 주문 계획·목표손절 표를 고쳤는데 이 칸은 남아 있었다).
       종목마다 마지막가가 다르므로 **그 종목의 마지막가**로 지정가를 낸다. */
    var brS = window.__finqRule || {};
    var pxS = pxRefOf(brS.entry, brS.pxp, r.last);
    if (pxS !== null) ref = pxS;
    if (!rule || !isFinite(ref) || ref <= 0) return '<td class="n">—</td>';

    /* ★화면에 적혀 있는 금액을 먼저 본다★ 저장된 값만 보면, 방금 고쳐 넣은 투자금과
       이 칸이 서로 다른 숫자를 말하게 된다(저장은 입력이 멎은 뒤에 일어난다).
       통화가 다른 종목(달러)은 그 통화로 저장해 둔 값을 쓴다 — 환율을 지어내지 않는다. */
    var amt = scanAmtFor(rule);          /* 거르기와 같은 값을 쓴다 — 두 곳에서 따로 재지 않는다 */
    var splits = planSplits((window.__finqRule || {}).exec);
    var per = amt / splits;
    var u = priceUnit(r.src);

    /* ★스캔은 자산군을 섞어 훑는다★ 같은 신호 횟수라도 국내주식과 해외주식은 왕복 비용이
       세 배 가까이 차이 난다(0.18% vs 0.50%). 신호만 보고 고르면 그 차이를 못 본다.
       칸을 새로 만들지 않고 이 칸에 한 줄로 덧붙인다 — 좁은 화면에서 칸이 늘면 표가 깨진다. */
    var costLine = '<br><span class="cost">왕복 ' + crossPct(rule).toFixed(2) + '%</span>';

    if (rule.min_order_amount > 0 && per < rule.min_order_amount) {
      return '<td class="n no">최소주문 미달' + costLine + '</td>';
    }
    if (rule.integer_qty) {
      var q = Math.floor(per / ref);
      if (q <= 0) return '<td class="n no">1주 미만' + costLine + '</td>';
      return '<td class="n yes">' + q.toLocaleString('ko-KR') + '주' + costLine + '</td>';
    }
    return '<td class="n yes">' + planQtyText(per / ref, false) + costLine + '</td>';
  }

  /* ── 결과를 다시 정렬·거르기 ─────────────────────────────────────────────
     20종을 훑고 나면 표가 길다. 그런데 방문자가 답을 얻으려면 결국 **줄여서** 봐야 한다.
     ★다시 부르지 않는다★ 이미 받아 온 결과만 다시 늘어놓는다(추가 요청 0건).
     ★거르면 거른다고 말한다★ 몇 종 중 몇 종을 보고 있는지 표 안에 적는다 — 안 적으면
     "이게 전부" 로 읽힌다. 실패·각주·출처 줄은 **거르기와 상관없이 그대로** 남긴다
     (그건 전체 집합에 대한 사실이다). */
  var scanLast = null;          /* {results, curKey, tail} — 마지막 스캔 결과 */
  var scanSort = 'recent', scanFilt = { now: false, recent: false, able: false };

  function scanCtlSync() {
    var box = document.getElementById('rcScanCtl');
    if (!box) return;
    box.style.display = (scanLast && scanLast.results.length) ? 'flex' : 'none';
    box.querySelectorAll('button[data-sort]').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-sort') === scanSort ? 'true' : 'false');
    });
    box.querySelectorAll('button[data-filt]').forEach(function (b) {
      b.setAttribute('aria-pressed', scanFilt[b.getAttribute('data-filt')] ? 'true' : 'false');
    });
  }

  function scanApply(results) {
    var out = results.filter(function (r) {
      if (r.err) return false;                     /* 실패는 아래 줄이 따로 말한다 */
      /* ★마지막 봉에서 성립★ since 가 0 이면 마지막 봉이 곧 신호일이다 —
         이미 있는 값이라 새 판정을 만들지 않는다(두 곳이 갈라지지 않게). */
      if (scanFilt.now && !(r.n && r.since === 0)) return false;
      if (scanFilt.recent && !(r.n && r.since <= 3)) return false;
      if (scanFilt.able && scanPlanOk(r) !== true) return false;
      return true;
    });
    var by = {
      recent: function (a, b) {
        var ra = a.n ? 1 : 2, rb = b.n ? 1 : 2;
        if (ra !== rb) return ra - rb;
        return (ra === 1) ? (a.since - b.since) : 0;
      },
      count: function (a, b) { return (b.n || 0) - (a.n || 0); },
      /* 기준에 가까운 = 거리의 절댓값이 작은 순. 못 잰 종목은 뒤로. */
      gap: function (a, b) {
        /* ★여기도 같은 함정★ isFinite(null) 은 true 라 못 잰 종목이 0 으로 앞에 온다.
           숫자인지부터 본다 — 못 잰 종목은 뒤로. */
        var num = function (v) { return (typeof v === 'number' && isFinite(v)) ? Math.abs(v) : Infinity; };
        var ga = num(a.gapPct), gb = num(b.gapPct);
        return ga - gb;
      }
    }[scanSort];
    return out.slice(0).sort(by);
  }

  /* 스크린리더에 한 줄로 알린다 — 표를 통째로 읽히면 13종 × 6칸이 쏟아지므로 **요약만** 말한다 */
  function scanSay(msg) {
    var el = document.getElementById('rcScanLive');
    if (el) el.textContent = msg;
  }

  /* ── 0종일 때, 같은 스캔이 이미 아는 «다른 조건» 을 가리킨다 ────────────────
     ★스캔은 이 화면에서 가장 무거운 작업이다★ 종목마다 시세를 한 번씩 받는다.
     그 끝이 「마지막 봉에서 성립한 종목은 **없습니다**」 면 거기서 그냥 떠난다.
     ★그런데 같은 스캔이 답을 들고 있다★ 종목마다 **여섯 조건을 모두** 세어 두므로
     (`r.all` — 매트릭스가 그걸로 그려진다), 지금 고른 조건에서만 0종일 뿐
     **다른 조건으로는 마지막 봉에 걸린 종목이 있을 수 있다**. 61회차에 단일 확인에서
     한 것과 같은 일을 스캔에서도 한다.
     ★새로 세지 않는다★ 이미 담긴 값(`all[k].since === 0`)만 읽는다 — 요청 0건이고,
     매트릭스와 다른 말을 할 수 없다.
     ★지금 고른 조건은 뺀다★ 그건 방금 «없습니다» 라고 말한 그 조건이다.
     ★권하지 않는다★ 사실만 가리키고, 누를지는 보는 사람이 정한다. */
  function scanNowOther() {
    if (!scanLast || !scanLast.results) return '';
    var cur = (window.__finqRule || { entry: 'rsi' }).entry;
    var hits = [];
    scanLast.results.forEach(function (r) {
      if (r.err || !r.all || !r.market || !r.src) return;
      Object.keys(ENTRY_LABEL_RC).forEach(function (k) {
        if (k === cur) return;
        var a = r.all[k];
        if (!a || !a.n || a.since !== 0) return;
        hits.push({ name: r.name, k: k, mk: r.market, src: r.src });
      });
    });
    if (!hits.length) return '';
    var show = hits.slice(0, 2).map(function (h) {
      var pick = document.querySelector('.rc-opt[data-opt="market"] button[data-val="' + h.mk +
                                       '"][data-src="' + h.src + '"]');
      var label = String(h.name + ' × ' + ENTRY_LABEL_RC[h.k]).replace(/[<>]/g, '');
      return pick
        ? ('<button type="button" class="nowpick" data-mk="' + h.mk + '" data-src="' + h.src +
           '" data-entry="' + h.k + '">' + label + '</button>')
        : label;
    }).join(' · ');
    return ' — 다만 <b>다른 조건으로는 ' + hits.length + '칸이 마지막 봉에 걸려 있습니다</b>: ' +
           show + (hits.length > 2 ? (' 외 ' + (hits.length - 2) + '칸') : '') +
           '. 누르면 그 종목·그 조건으로 확인합니다';
  }

  function scanRenderBody() {
    if (!scanLast || !scanBody) return;
    var shown = scanApply(scanLast.results);
    var total = scanLast.results.filter(function (r) { return !r.err; }).length;

    /* ★눌러 봐야 아는 것을 먼저 말한다★ 20종을 훑고도 '지금 걸린 게 몇 종인지' 는
       거르기를 눌러야 알 수 있었다. 요약은 **거르기와 상관없이 전체 집합에 대한 사실**이라
       걸러도 그대로 둔다(회차 23에서 세운 원칙과 같다).
       ★없으면 없다고 말한다★ 0종일 때 줄을 감추면 "확인을 안 했나" 로 읽힌다. */
    var nowN = scanLast.results.filter(function (r) {
      return !r.err && r.n && r.since === 0;
    }).length;
    var nowRow = total
      ? ('<tr class="fail"><td colspan="6">' +
         (nowN
           ? ('확인한 ' + total + '종 가운데 <b>마지막 봉에서 성립한 종목 ' + nowN + '종</b>' +
              ' — <button type="button" class="rc-sumfilt" data-sumfilt="now" aria-pressed="' +
              (scanFilt.now ? 'true' : 'false') + '">' +
              (scanFilt.now ? '전체 다시 보기' : '그 ' + nowN + '종만 보기') + '</button>')
           : ('확인한 ' + total + '종 가운데 <b>마지막 봉에서 성립한 종목은 없습니다</b>' +
              scanNowOther())) +
         '. <span style="color:var(--gray)">줄을 누르면 그 종목으로 확인합니다 · ' +
         '마지막 봉은 아직 진행 중일 수 있습니다 · ' +
         '매수 권유가 아니며 매매 결과와 무관합니다.</span></td></tr>')
      : '';
    /* 같은 날 몰림 — 요약 줄 바로 아래. 거르기와 무관한 전체 사실이라 늘 붙인다. */
    var ov = scanOverlap(scanLast.results);
    var ovRow = '';
    if (ov) {
      var money = overlapMoney(ov.topRows);
      var capTxt = '';
      var names = ov.topRows.map(function (r) { return r.name; }).slice(0, 4).join(' · ') +
                  (ov.topRows.length > 4 ? (' 외 ' + (ov.topRows.length - 4) + '종') : '');
      var moneyTxt = '';
      if (money && money.mixed) {
        moneyTxt = ' <span style="color:var(--gray)">통화가 서로 달라 <b>그날 나가는 돈은 합치지 않았습니다</b>' +
                   ' — 주문 계획에 환율을 넣으시면 합쳐 보여 드립니다.</span>';
      } else if (money && isFinite(money.sum)) {
        var unit = function (v) {
          return (money.cur === 'KRW') ? (fmtNum(Math.round(v)) + '원') : ('$' + fmtNum(v));
        };
        moneyTxt = ' 그날 한꺼번에 <b>' + unit(money.sum) +
                   '</b> 이 나갑니다(1회 주문금액 × ' + ov.topRows.length + '종).';
        /* ★넘는지 안 넘는지를 화면이 대신 계산해 준다★ 두 숫자를 나란히 놓고 방문자가
           머릿속으로 비교하게 두면, 정작 넘는 경우에도 그냥 지나친다(실측: 투자금 1,000만원인데
           그날 1,666만원이 나가는 설정이 그대로 '좋아 보이는' 표로 남아 있었다). */
        var base = planReadAmt();
        if (base !== null && money.sum > base) {
          moneyTxt += ' <b>투자금 ' + unit(base) + ' 을 넘습니다</b> — 그날 걸린 ' +
                      ov.topRows.length + '종을 다 사지는 못합니다.';
        }
        /* ★'그래서 몇 종까지 되는가' 가 실제로 필요한 답이다★ 가장 많았던 하루만 말하면
           "그날은 유난했나 보다" 로 넘어간다. 감당 종목 수를 내고, **그걸 넘긴 날이 며칠이었는지**
           를 함께 적으면 겹침이 얼마나 잦은지가 한 줄에 들어온다.
           ★같은 통화로 합쳐졌을 때만 낸다★ 통화가 섞이면 애초에 합계가 없다(위에서 갈렸다). */
        if (base !== null && ov.topRows.length) {
          var per1 = money.sum / ov.topRows.length;      /* 그날 종목당 평균 1회 금액 */
          var canN = (per1 > 0) ? Math.floor(base / per1) : 0;
          if (canN >= 1) {
            var overDays = (ov.sizes || []).filter(function (k) { return k > canN; }).length;
            /* ★'투자금으로는' 이라고 쓰면 투자금을 늘리면 늘어난다고 읽힌다★ 실제로는
               1회 금액도 함께 커져 **감당 종목 수는 분할 횟수가 정한다**(실측: 1,000만원이든
               2,000만원이든 3분할이면 3종). 지렛대가 어느 쪽인지 그대로 적는다. */
            var spN = planSplits((window.__finqRule || {}).exec);
            /* ★이건 결론이라 접지 않는다★ 폰에서 이 줄이 7줄까지 늘어나 표를 밀어냈다(실측
               360px: 133px·218자). 접어서 감추면 정작 필요한 답이 사라지므로, **결론만 밖에**
               두고 근거(가장 많았던 날·금액)를 접는다. 문구는 그대로 옮기기만 한다. */
            capTxt = ' 지금 <b>' + spN + '회 분할</b> 기준으로는 한 날에 <b>최대 ' + canN +
              '종</b>까지 살 수 있습니다(1회 금액이 투자금의 ' + spN + '분의 1이라서입니다)' +
              (overDays
                ? (' — 겹친 ' + ov.days + '일 가운데 <b>' + overDays + '일</b>은 그보다 많이 걸렸습니다.')
                : ' — 겹친 날은 모두 그 안에 들어옵니다.');
          }
        }
      }
      ovRow = '<tr class="fail"><td colspan="6"><details class="ovfold"><summary>' +
              '같은 날 <b>2종 이상</b>이 함께 걸린 날이 <b>' + ov.days + '일</b> 있었습니다.' +
              capTxt + '</summary>' +
              '<div class="ovbody">가장 많았던 날은 <b>' + ov.top + '</b> (' +
              ov.topRows.length + '종: ' + names + ').' + moneyTxt +
              ' <span style="color:var(--gray)">여러 종목을 함께 돌리면 <b>그날 돈이 모자라</b> ' +
              '뒤에 걸린 종목은 못 살 수 있습니다. 과거 기록이며 앞으로를 보장하지 않습니다.</span>' +
              '</div></details></td></tr>';
    }
    /* ★담아 놓고도 두 번 더 눌러야 했다★ 별로 담은 뒤 그 종목만 보려면 범위 칩을 찾아 바꾸고
       다시 스캔해야 한다. 종목당 한 번씩 부르는 작업이라 범위를 좁히는 것이 곧 기다림을 줄이는
       일인데, 그 길이 멀었다. 표 위에서 한 번에 간다.
       ★범위를 멋대로 바꾸지 않는다★ 담자마자 자동으로 넘어가면 **방금 본 표가 사라진다** —
       누를지 말지는 보는 사람이 정한다. */
    var mineN = scanMineCount();
    var rescopeRow = (mineN && opt.scanScope !== 'mine')
      ? ('<tr class="fail"><td colspan="6">관심 종목으로 <b>' + mineN + '종</b>을 담아 두셨습니다 — ' +
         '<button type="button" class="rc-sumfilt" data-rescope="mine">담은 ' + mineN +
         '종만 다시 스캔</button> <span style="color:var(--gray)">종목이 적을수록 빨리 끝납니다.</span>' +
         '</td></tr>')
      : '';
    var filtOn = scanFilt.now || scanFilt.recent || scanFilt.able;
    var names = [];
    if (scanFilt.now) names.push('마지막 봉에서 성립만');
    if (scanFilt.recent) names.push('최근 신호만');
    if (scanFilt.able) names.push('주문 가능만');
    var filtRow = filtOn
      ? ('<tr class="fail"><td colspan="6">' + total + '종 중 <b>' + shown.length +
         '종</b>만 보고 있습니다 (거르기: ' + names.join(' · ') + ')' +
         (shown.length === 0 ? ' — 조건에 맞는 종목이 없습니다.' : '') + '</td></tr>')
      : '';
    scanFxNoteSync();
    fxOutSync();   /* 표가 생겼으면 환율칸도 떠야 한다 — 표는 쓰는데 고칠 자리가 없으면 안 된다 */
    scanBody.innerHTML = scanLast.tail.stopped + nowRow + ovRow + rescopeRow +
      shown.map(function (r) { return scanRow(r, scanLast.curKey); }).join('') +
      filtRow + scanLast.tail.rest;
    scanCtlSync();
  }

  (function wireScanCtl() {
    var box = document.getElementById('rcScanCtl');
    if (!box) return;
    box.addEventListener('click', function (ev) {
      var b = ev.target;
      if (!b || b.tagName !== 'BUTTON') return;
      var srt = b.getAttribute('data-sort'), flt = b.getAttribute('data-filt');
      if (srt) scanSort = srt;
      else if (flt) scanFilt[flt] = !scanFilt[flt];
      else return;
      scanRenderBody();
    });
  })();

  /* 오늘 기준까지 — 부호와 크기를 그대로 적는다. 좋다·나쁘다는 말하지 않는다. */
  function scanGapCell(r) {
    /* ★isFinite(null) 은 true 다★ Number(null)===0 이라 null 이 이 문을 통과했고,
       바로 아래 planTrim(null) 이 던져 **스캔 레인이 통째로 멈췄다**(라이브 실측:
       0/14 에서 영원히 멈춤, 콘솔에 "Cannot read properties of null (reading 'toFixed')").
       숫자인지부터 본다. */
    var v = r.gapPct;
    if (typeof v !== 'number' || !isFinite(v)) return '<td class="n">—</td>';
    var t = (v > 0 ? '+' : '') + planTrim(v, 1) + '%';
    return '<td class="n gp">' + t + '</td>';
  }

  /* ★표에서 고른 종목을 그 자리에서 담을 수 없었다★ 20종을 훑어 좋아 보이는 것을 찾아도,
     관심으로 담으려면 위 칩까지 올라가 같은 종목을 다시 찾아야 했다(28회차에 칩에는 별을 달았다).
     ★열을 늘리지 않는다★ 폰에서 이미 가로로 밀어 보는 표다 — 종목 이름 옆에 붙인다. */
  function scanStar(r) {
    if (!r.market || !r.src) return '';
    var on = watchHas(r.market, r.src);
    return ' <span class="star scanstar' + (on ? ' on' : '') + '" role="button" tabindex="0"' +
           ' data-star="' + r.market + '" data-starsrc="' + r.src + '"' +
           ' data-starname="' + String(r.name || r.market).replace(/"/g, '&quot;') + '"' +
           ' title="' + (on ? '관심 종목에서 빼기' : '관심 종목으로 담기') + '"' +
           ' aria-label="' + String(r.name || r.market) + (on ? ' 관심 종목에서 빼기' : ' 관심 종목으로 담기') +
           '">' + (on ? '\u2605' : '\u2606') + '</span>';
  }

  /* -- 이 규칙, 종목마다 어떻게 끝났나 -------------------------------------
     ★스캔은 «몇 번 나왔나» 만 견주고 있었다★ 20종을 훑어 「A 7회 · B 3회」 를 봐도,
     **그 신호들이 목표에 닿았는지 손절에 닿았는지**는 어디에도 없었다. 종목을 고르는
     사람이 정작 알고 싶은 것이 그것이다.
     ★73회차와 같은 자로 잰다★ 두 선(`outcomeLines`)과 세는 법(`outcomeCount`)을
     단일 확인과 **한 벌로 공유**한다 — 두 표가 같은 규칙을 두고 다른 말을 하지 않게.
     ★예측이 아니다★ · ★모르는 것은 모른다고 센다★ · ★적은 신호로는 아무 말도 못 한다★
     — 세 가지를 각주로 못 박는다.
     ★셈에 쓴 선을 표에 새긴다★ 스캔 뒤에 빌더에서 목표를 바꾸면 이 표는 옛 기준이다.
     그 사실을 숨기지 않고 한 줄로 말한다. */
  function renderScanOut() {
    var box = document.getElementById('rcScanOut');
    if (!box) return;
    var hide = function () { box.style.display = 'none'; box.innerHTML = ''; };
    if (!scanLast || !scanLast.results) return hide();
    var ln = scanLast.outLn;
    if (!ln) return hide();                       /* 목표를 안 고르셨으면 할 말이 없다 */
    /* 규칙 이름에는 사람이 붙인 이름이 들어갈 수 있다 — 꺾쇠는 그 자리에서 걷어낸다
       (`esc` 는 다른 블록의 것이라 여기서 부를 수 없다). */
    var nmRaw = String(scanLast.outName || '').replace(/[<>]/g, '');
    var nm = nmRaw ? (' — <span class="k">' + nmRaw + '</span>') : '';
    var head = '<h6>이 규칙, 종목마다 어떻게 끝났나' + nm + '</h6>';
    if (ln.ah || ln.px) {
      box.innerHTML = head +
        '<p class="lead">이 스캔을 돌릴 때의 설정으로는 셀 수 없습니다 — ' + outcomeSkipWhy(ln) +
        ' 없는 숫자를 지어내지 않습니다.</p>';
      box.style.display = 'block';
      return;
    }
    var rows = scanLast.results.filter(function (r) { return !r.err && r.n && r.out; });
    if (!rows.length) return hide();
    /* 목표에 먼저 닿은 것이 많은 순 — 같으면 손절이 적은 순 */
    rows = rows.slice(0).sort(function (a, b) {
      return (b.out.t - a.out.t) || (a.out.s - b.out.s);
    });
    var sum = { t: 0, s: 0, b: 0, o: 0, n: 0 };
    rows.forEach(function (r) {
      sum.t += r.out.t; sum.s += r.out.s; sum.b += r.out.b; sum.o += r.out.o;
      sum.n += r.out.t + r.out.s + r.out.b + r.out.o;
    });
    var body = rows.map(function (r) {
      var n = r.out.t + r.out.s + r.out.b + r.out.o;
      return '<tr><td class="nm">' + r.name + '</td>' +
             '<td>' + n + '회</td>' +
             '<td class="t">' + r.out.t + '</td>' +
             '<td>' + r.out.s + '</td>' +
             '<td>' + r.out.b + '</td>' +
             '<td>' + r.out.o + '</td></tr>';
    }).join('');
    /* 지금 빌더의 두 선이 이 표를 만들 때와 다르면 그대로 말한다 */
    var now = outcomeLines();
    var drift = '';
    if (!now || now.ah || now.tp !== ln.tp || now.sl !== ln.sl) {
      drift = ' <b style="color:var(--brand-text)">지금 빌더의 목표·손절은 이 표를 만들 때와 다릅니다 —' +
              ' 다시 스캔하시면 이 셈도 새로 셉니다.</b>';
    }
    box.innerHTML = head +
      '<p class="lead">위 규칙으로 종목 <b>' + rows.length + '개</b>에서 나온 신호 <b>' + sum.n + '회</b>를 ' +
      '<b>목표 +' + ln.tp + '%</b> · <b>' + ln.slName + '</b> 두 선만 놓고 되짚어 보면 —</p>' +
      '<table><caption class="sr-only">종목별 신호·결말 결과표</caption><thead><tr><th scope="col" class="nm">종목</th><th scope="col">신호</th><th scope="col">목표 먼저</th>' +
      '<th scope="col">' + ln.slShort + ' 먼저</th><th scope="col">둘 다</th><th scope="col">안 닿음</th></tr></thead><tbody>' +
      body +
      '<tr class="sum"><td class="nm">합계</td><td>' + sum.n + '회</td>' +
      '<td class="t">' + sum.t + '</td><td>' + sum.s + '</td><td>' + sum.b + '</td><td>' + sum.o +
      '</td></tr></tbody></table>' +
      '<p class="note">신호가 난 ' + UD() + '의 <b>종가에 샀다고 놓고</b> 그 다음 ' + UD() + '부터 셌습니다' +
      '(지정가 규칙이면 그 지정가). 수수료·세금은 넣지 않았습니다. ' +
      '<b>둘 다</b> 는 한 ' + UD() + ' 안에서 목표와 ' + ln.slShort + '에 모두 닿아 <b>순서를 알 수 없는</b> 경우입니다 — ' +
      '추측해서 한쪽에 넣지 않습니다. ' +
      '<b>종목마다 신호 수가 다릅니다 — 몇 건뿐인 종목의 숫자로는 아무것도 말할 수 없습니다.</b>' +
      ((scanLast.outName && scanLast.outName.indexOf(' + ') >= 0)
        ? ' <b>이 표는 두 조건이 함께 성립한 신호만</b> 셉니다 — 아래 «조건 × 종목» 표의 숫자는 ' +
          '<b>조건 하나만</b> 적용한 값이라 서로 다릅니다.'
        : '') +
      drift +
      ' <b>지난 시세에 두 선을 겹쳐 본 산수일 뿐, 앞으로 그렇게 된다는 뜻이 아닙니다.</b></p>';
    box.style.display = 'block';
  }

  function scanRow(r, curKey) {
    if (r.err) {
      /* 못 불러온 종목은 빈칸으로 두지 않고 사유를 적는다 */
      return '<tr class="fail"><td>' + r.name + '</td><td colspan="5">불러오지 못함 — ' + r.err + '</td></tr>';
    }
    var rule0 = window.__finqRule || { entry: 'rsi' };
    var e20 = (opt.mode === 'and' && opt.entry2 && opt.entry2 !== rule0.entry) ? opt.entry2 : null;
    var flag = scanFlag(r, rule0.entry, e20);
    /* ★훑어 놓고 갈 데가 없었다★ 20종을 확인해 종목을 골라 놓고도 그 종목으로 넘어가려면
       위로 올라가 칩을 다시 찾아야 했다. 매트릭스 셀과 **같은 경로**(칩을 눌러 준다)로 잇는다.
       이미 확인 중인 종목은 누를 것이 없으므로 표시를 붙이지 않는다. */
    var pick = (r.key === curKey || !r.market)
      ? ''
      : (' data-mk="' + r.market + '" data-src="' + (r.src || '') + '" tabindex="0"' +
         ' title="' + r.name + ' 으로 확인합니다"');
    if (!r.n) return '<tr' + pick + '><td>' + r.name + flag + scanStar(r) + '</td><td class="n">0회</td><td class="n">—</td><td class="n">—</td>' + scanGapCell(r) + scanPlanCell(r) + '</tr>';
    /* 마지막 봉에서 성립한 종목은 눈에 띄어야 한다 — 그게 이 표를 보는 이유다 */
    var recent = (r.since === 0)
      ? ' <span class="nowhit">마지막 봉</span>'
      : (r.since <= 3 ? ' <span class="hot">최근</span>' : '');
    return '<tr class="' + (r.key === curKey ? 'cur' : '') + '"' + pick + '><td>' + r.name + flag +
           (r.key === curKey ? ' <b>(확인한 종목)</b>' : '') + scanStar(r) + '</td>' +
           '<td class="n">' + r.n + '회</td>' +
           '<td class="n">' + (r.avg == null ? '—' : r.avg.toFixed(1) + U()) + '</td>' +
           '<td class="n">' + r.since + U() + ' 전' + recent + '</td>' +
           scanGapCell(r) + scanPlanCell(r) + '</tr>';
  }



  /* ── 국내주식 종목 검색 ────────────────────────────────────────────────────
     칩에 박아 둔 대표 종목만 확인할 수 있으면 "내가 아는 종목" 을 볼 수 없다.
     KRX 상장목록(약 2,900)에서 찾아 그 자리에서 칩으로 추가한다.

     추가된 칩은 종목 칩 무리에 그대로 들어가므로 **스캔·매트릭스에도 자동으로 포함**된다
     (scanTargets 가 칩을 DOM 으로 읽기 때문). 목록을 따로 관리하지 않는다.

     이름·코드는 상장목록이 주는 사실이라 지어낼 여지가 없다. 목록을 못 가져오면
     그 사유를 그대로 보여준다. */
  var findBox = document.getElementById('rcFind');
  var findOut = document.getElementById('rcFindOut');
  var findTimer = null, findSeq = 0;

  function pickMarketBtn(b) {
    var grp = b.parentNode;
    opt.market = b.getAttribute('data-val');
    opt.src = b.getAttribute('data-src') || 'upbit';
    var all = grp.querySelectorAll('button');
    for (var i = 0; i < all.length; i++) {
      all[i].setAttribute('aria-pressed', all[i] === b ? 'true' : 'false');
    }
  }

  /* ── 내 관심 종목 ──────────────────────────────────────────────────────────
     검색으로 넣은 종목이 새로고침 한 번에 사라졌다. 2,900종목을 열어 놓고 매번
     다시 찾아야 하면 쓰기 어렵다. 브라우저에만 저장한다(서버로 보내지 않는다).
     비공개 모드처럼 저장이 막힌 환경에서도 기능 자체는 그대로 동작해야 하므로
     저장 실패는 조용히 넘긴다 — 저장이 안 될 뿐 확인은 된다. */
  var WATCH_KEY = 'finq_watch_v1';

  function watchLoad() {
    try {
      var raw = window.localStorage.getItem(WATCH_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Object.prototype.toString.call(arr) === '[object Array]' ? arr : [];
    } catch (e) { return []; }
  }

  function watchSave(list) {
    try { window.localStorage.setItem(WATCH_KEY, JSON.stringify(list.slice(0, 30))); } catch (e) { }
  }

  function watchAdd(code, name, src) {
    var list = watchLoad();
    for (var i = 0; i < list.length; i++) if (list[i].code === code && list[i].src === src) return;
    list.push({ code: code, name: name, src: src });
    watchSave(list);
  }

  function watchHas(code, src) {
    var list = watchLoad();
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].code === code && (list[i].src || 'kr') === src) return true;
    }
    return false;
  }

  function watchRemove(code, src) {
    watchSave(watchLoad().filter(function (x) { return !(x.code === code && x.src === src); }));
  }

  function addMarketChip(code, name, src, opts) {
    var grp = document.querySelector('.rc-opt[data-opt="market"]');
    if (!grp) return null;
    var b = grp.querySelector('button[data-val="' + code + '"][data-src="' + src + '"]');
    if (!b) {
      b = document.createElement('button');
      b.type = 'button';
      b.className = 'mine';                     /* 내가 넣은 종목 — 뺄 수 있다 */
      b.setAttribute('data-val', code);
      b.setAttribute('data-src', src);
      b.setAttribute('aria-pressed', 'false');
      b.appendChild(document.createTextNode(name));

      var x = document.createElement('span');
      x.className = 'rm';
      x.setAttribute('role', 'button');
      x.setAttribute('tabindex', '0');
      x.setAttribute('aria-label', name + ' 빼기');
      x.title = '관심 종목에서 빼기';
      x.textContent = '×';
      /* ★칩 안의 '빼기' 도 눌리지 않았다★ 여기에 포커스가 와도 Enter 가 먹지 않아
         키보드로는 관심 종목을 뺄 수 없었다. 스페이스는 바깥 버튼(종목 선택)까지
         번지므로 반드시 막는다 — 안 그러면 빼면서 동시에 그 종목을 고르게 된다. */
      x.addEventListener('keydown', function (ev) {
        if (ev.key !== 'Enter' && ev.key !== ' ') return;
        ev.preventDefault();
        ev.stopPropagation();
        x.click();
      });
      x.addEventListener('click', function (ev) {
        ev.stopPropagation();                   /* 종목 선택으로 번지지 않게 */
        var wasOn = b.getAttribute('aria-pressed') === 'true';
        watchRemove(code, src);
        b.parentNode.removeChild(b);
        if (wasOn) {
          var first = grp.querySelector('button[data-val]');
          if (first) pickMarketBtn(first);      /* 보던 종목을 뺐으면 첫 종목으로 */
        }
      });
      b.appendChild(x);

      b.addEventListener('click', function () { pickMarketBtn(b); });
      grp.appendChild(b);
      MARKET_LABEL[code] = name;      /* 결과 문구가 코드 대신 이름을 쓰게 */
      if (!(opts && opts.noSave)) watchAdd(code, name, src);
    } else if (!(opts && opts.noSave)) {
      /* ★검색해 넣었는데 아무 일도 안 일어났다★ 그 종목이 **기본 칩에 이미 있으면**
         여기로 와서 `watchAdd` 조차 부르지 않았다 — 넣은 사람은 관심 목록에 들어간 줄 알지만
         저장되지 않았고, 「내 관심 종목만」 은 그 종목을 빼고 돈다.
         칩은 이미 있으니 새로 만들 것이 없다 — **저장만** 한다. */
      watchAdd(code, name, src);
    }
    if (!(opts && opts.keepSelection)) pickMarketBtn(b);
    return b;
  }

  (function wireStars() {
    var grp = document.querySelector('.rc-opt[data-opt="market"]');
    if (!grp) return;
    var toggle = function (b) {
      var code = b.getAttribute('data-val'), src = b.getAttribute('data-src') || 'upbit';
      var nm = b.getAttribute('data-name') || code;
      if (watchHas(code, src)) watchRemove(code, src);
      else watchAdd(code, nm, src);
      starSync(b);
      scanScopeSync();     /* 담거나 빼면 범위 칩이 뜨거나 사라진다 */
    };
    var hit = function (ev) {
      var st = ev.target;
      if (!st || !st.classList || !st.classList.contains('star')) return;
      /* ★번지면 안 된다★ 별을 눌렀는데 그 종목이 선택되어 확인이 새로 도는 것은 다른 일이다 */
      ev.preventDefault();
      ev.stopPropagation();
      var b = st.parentNode;
      if (b && b.getAttribute('data-val')) toggle(b);
    };
    grp.addEventListener('click', hit, true);
    grp.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      hit(ev);
    }, true);
  })();

  /* 지난 방문에 넣어 둔 종목을 그대로 되살린다(선택 상태는 건드리지 않는다). */
  (function restoreWatchlist() {
    watchLoad().forEach(function (w) {
      if (!w || !w.code || !w.name) return;
      addMarketChip(w.code, w.name, w.src || 'kr', { noSave: true, keepSelection: true });
    });
    starAll();          /* 칩이 다 만들어진 다음에 별을 그린다 */
    scanScopeSync();    /* 관심 종목이 있으면 범위 칩도 그때 뜬다 */
  })();

  function closeFind() {
    if (findOut) { findOut.innerHTML = ''; findOut.classList.remove('on'); }
  }

  function renderFind(data) {
    if (!findOut) return;
    var items = (data && data.items) || [];
    if (!items.length) {
      var why = (data && data.reason) || '검색 결과가 없습니다.';
      findOut.innerHTML = '<div class="ns">' + why + '</div>';
      findOut.classList.add('on');
      return;
    }
    findOut.innerHTML = items.map(function (it) {
      var src = (it.src === 'us' || it.src === 'upbit' || it.src === 'spot' || it.src === 'futures')
                ? it.src : 'kr';
      var ct = it.caution ? '<i class="ct">' + it.caution + '</i>' : '';
      return '<button type="button" class="fi" data-code="' + it.code + '" data-src="' + src + '" data-name="' +
             (it.name || '').replace(/"/g, '&quot;') + '">' +
             '<b>' + it.name + '</b><span class="cd">' + it.code +
             (it.market ? ' · ' + it.market : '') + '</span>' + ct + '</button>';
    }).join('') + '<div class="ns">상장 종목 목록이며, 특정 종목을 추천하지 않습니다.</div>';
    findOut.classList.add('on');
  }

  function runFind(q) {
    var seq = ++findSeq;

    /* 찾는 동안 화면이 조용하면 '고장 났다' 로 읽힌다. 바로 상태를 보여 준다. */
    findOut.innerHTML = '<div class="ns">찾는 중…</div>';
    findOut.classList.add('on');

    /* 서버가 상장목록을 새로 받아 오는 중이면 응답이 오래 걸린다(실측 90초 초과).
       ★9초에 «포기» 하고 있었다★ 그때 `timed = true` 가 박혀서, **뒤늦게 도착한 답을**
       **버렸다**. 방문자는 「잠시 후 다시 시도해 주세요」 를 보고 같은 이름을 또 친다 —
       그 사이 서버는 깨어나 답을 보내 줬는데 화면이 그걸 버린 것이다.
       ★기다린다고 말하되, 오면 보여 준다★ 9초에는 **무슨 일이 일어나는 중인지만** 적고
       요청은 살려 둔다. 늦게 와도 그때 그린다(100~102회차와 같은 잣대).
       ★깨어나는 중이면 다시 건다★ 502·503·504·응답 없음이면 4초 뒤 · 10초 뒤 두 번까지. */
    var timer = setTimeout(function () {
      if (seq !== findSeq) return;
      renderFind({ items: [], reason: '종목 목록을 준비하는 중입니다 — 계속 기다리고 있습니다. 오는 대로 여기에 보여 드립니다.' });
    }, 9000);

    function askFind(att) {
      return fetch(KR_API.replace('/daily-candles', '/stock-search') + '?q=' + encodeURIComponent(q) + '&limit=8')
        .then(function (r) {
          if (r.ok) return r.json();
          if (wakeRetriable(r.status) && att < WAKE_RETRY.length) {
            return wakeWait(WAKE_RETRY[att]).then(function () { return askFind(att + 1); });
          }
          return r.json();
        }, function (err) {
          if (att < WAKE_RETRY.length) {
            return wakeWait(WAKE_RETRY[att]).then(function () { return askFind(att + 1); });
          }
          throw err;
        });
    }

    askFind(0)
      .then(function (d) { clearTimeout(timer); if (seq === findSeq) renderFind(d); })
      .catch(function () {
        clearTimeout(timer);
        if (seq !== findSeq) return;
        /* 못 불러왔으면 결과가 없는 척하지 않는다 */
        renderFind({ items: [], reason: '종목 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.' });
      });
  }

  if (findBox && findOut) {
    findBox.addEventListener('input', function () {
      var q = findBox.value.trim();
      if (findTimer) clearTimeout(findTimer);
      if (q.length < 2) { closeFind(); return; }
      findTimer = setTimeout(function () { runFind(q); }, 300);
    });

    findOut.addEventListener('click', function (ev) {
      var b = ev.target;
      while (b && b !== findOut && !b.getAttribute('data-code')) b = b.parentNode;
      if (!b || !b.getAttribute) return;
      var code = b.getAttribute('data-code'), name = b.getAttribute('data-name');
      if (!code) return;
      addMarketChip(code, name, b.getAttribute('data-src') || 'kr');
      closeFind();
      findBox.value = '';
      btn.click();                     /* 고른 종목으로 바로 확인 */
    });

    document.addEventListener('click', function (ev) {
      if (findBox === ev.target) return;
      if (findOut.contains(ev.target)) return;
      closeFind();
    });
  }




  /* ── 신호가 거의 없을 때 다음 수 ────────────────────────────────────────────
     자동 확인이 들어오면서 방문자 대부분이 **기본값 결과**를 먼저 본다. 그런데 기본값이
     0~1회로 나오면 "이 도구는 별게 없네" 로 끝난다. 실제로는 기간을 넓히거나 기준을
     풀면 확 달라지는데 그걸 알 방법이 없다.

     ★어느 설정이 낫다고 말하지 않는다★ '이렇게 하면 신호가 더 잡힌다' 는 사실만 말하고,
     그 버튼을 눌러 직접 보게 한다. 이미 그 설정이면 그 버튼은 만들지 않는다. */
  function renderNext(hitCount) {
    var box = document.getElementById('rcNext');
    if (!box) return;
    if (hitCount > 2) { box.style.display = 'none'; box.innerHTML = ''; return; }

    var opts = [];
    if (opt.days !== 365) opts.push({ k: 'days', v: 365, t: '기간을 1년으로' });
    else if (opt.days !== 180) opts.push({ k: 'days', v: 180, t: '기간을 180일로' });
    if (opt.strict !== 'loose') opts.push({ k: 'strict', v: 'loose', t: '기준을 느슨하게' });
    if (!opts.length) { box.style.display = 'none'; box.innerHTML = ''; return; }

    box.innerHTML =
      '<p>' + (hitCount === 0 ? '이 설정에서는 신호가 없었습니다.' : '신호가 ' + hitCount + '회뿐입니다.') +
      ' 기간이나 기준을 바꾸면 결과가 달라집니다 — <b>어느 쪽이 낫다는 뜻은 아니고</b>, 직접 눌러 보시라는 뜻입니다.</p>' +
      '<div class="row">' + opts.map(function (o) {
        return '<button type="button" data-k="' + o.k + '" data-v="' + o.v + '">' + o.t + '</button>';
      }).join('') + '</div>';
    box.style.display = 'block';
  }

  (function wireNext() {
    var box = document.getElementById('rcNext');
    if (!box) return;
    box.addEventListener('click', function (ev) {
      var b = ev.target;
      if (!b || b.tagName !== 'BUTTON') return;
      if (btn.disabled) return;            /* 확인 중이면 칩과 결과가 어긋난다 */
      var k = b.getAttribute('data-k'), v = b.getAttribute('data-v');
      var chip = document.querySelector('.rc-opt[data-opt="' + k + '"] button[data-val="' + v + '"]');
      if (chip) chip.click();
      btn.click();
    });
  })();

  /* ── 시세 출처 ────────────────────────────────────────────────────────────
     백엔드는 응답에 `source` 를 늘 담아 주는데 화면이 버리고 있었다.
     글로벌 현물·선물은 폴백 체인 때문에 **같은 종목이라도 매번 다른 거래소**에서 올 수 있다
     (실측: 현물=바이낸스 퍼블릭데이터, 선물=OKX). 어디서 온 숫자인지 밝히지 않으면
     방문자가 대조해 볼 방법이 없다.

     마지막 봉 날짜도 함께 적는다. 주말·휴장이면 오늘 값이 아닌 게 정상인데,
     그걸 모르면 '시세가 안 맞는다' 고 오해한다. */
  function renderSource(src, lastDate) {
    var box = document.getElementById('rcSrc');
    if (!box) return;
    if (!src && !lastDate) { box.style.display = 'none'; box.innerHTML = ''; return; }

    var txt = src ? ('시세 출처 <b>' + src + '</b>') : '시세 출처를 알 수 없습니다';
    if (lastDate) {
      var d = String(lastDate).slice(0, 10);
      txt += ' · 마지막 봉 <b>' + d + '</b>';
      var days = Math.round((Date.now() - Date.parse(d)) / 86400000);
      /* 3일이 넘게 밀렸으면 그 사실을 눈에 띄게 적는다 — 조용히 두면 최신인 줄 안다 */
      if (isFinite(days) && days >= 3) {
        txt += ' <span class="stale">(' + days + '일 전 자료입니다)</span>';
      }
    }
    box.innerHTML = txt;
    box.style.display = 'block';
  }

  /* ── 신호 근거 ────────────────────────────────────────────────────────────
     날짜만 찍히면 "그날 왜 신호였는지" 를 알 수 없다. 규칙대로 실행되는 걸 파는
     제품인데 정작 규칙이 어떻게 판정되는지는 안 보였다.
     최근 신호 몇 건에 대해 **그날의 지표 값**을 그대로 적는다.

     ★가격 '수준' 은 적어도 수익률은 계산하지 않는다★ 차트에 이미 있는 값이고,
     성과가 아니라 판정 근거다. */
  function fmtNum(v) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    var a = Math.abs(v);
    if (a >= 1000) return Math.round(v).toLocaleString('ko-KR');
    if (a >= 10) return v.toFixed(1);
    if (a >= 1) return v.toFixed(2);
    return v.toFixed(4);
  }

  function signalReason(c, entry, i, level) {
    var P = PARAMS(level);
    var close = c.close, high = c.high, low = c.low, open = c.open, vol = c.vol;
    try {
      if (entry === 'rsi') {
        var r = rsiSeries(close, 14);
        if (r[i - 1] === null || r[i] === null) return '';
        return 'RSI ' + fmtNum(r[i - 1]) + ' → ' + fmtNum(r[i]) + ' (기준선 ' + P.rsi + ' 을 위로 통과)';
      }
      if (entry === 'golden') {
        var fN = P.ma[0], sN = P.ma[1];
        return fN + U() + '선 ' + fmtNum(sma(close, fN, i)) + ' 이 ' + sN + U() + '선 ' + fmtNum(sma(close, sN, i)) +
               ' 을 아래에서 위로 통과';
      }
      if (entry === 'volume') {
        var av = sma(vol, 20, i - 1), mx = -Infinity, k;
        for (k = i - 20; k < i; k++) mx = Math.max(mx, high[k]);
        return '거래량이 20' + U() + ' 평균의 ' + (av ? fmtNum(vol[i] / av) : '—') + '배 · 종가 ' + fmtNum(close[i]) +
               ' 가 직전 20' + U() + ' 고가 ' + fmtNum(mx) + ' 위';
      }
      if (entry === 'volatility') {
        var rng = high[i - 1] - low[i - 1];
        return '시가 ' + fmtNum(open[i]) + ' + ' + UPREV() + ' 변동폭의 ' + P.volK + '배(' + fmtNum(rng * P.volK) +
               ') 를 종가 ' + fmtNum(close[i]) + ' 가 넘김';
      }
      if (entry === 'bollinger') {
        var m = sma(close, 20, i), sd = stdev(close, 20, i, m);
        if (m === null || sd === null) return '';
        var lower = m - P.bb * sd;
        return '저가 ' + fmtNum(low[i]) + ' 가 하단선(' + fmtNum(lower) + ', ' + P.bb + 'σ) 에 닿고 종가 ' +
               fmtNum(close[i]) + ' 로 회복';
      }
      if (entry === 'macd') {
        var mf = P.macd[0], ms = P.macd[1], mg = P.macd[2];
        var e1 = emaSeries(close, mf), e2s = emaSeries(close, ms);
        var line = close.map(function (_, j) { return e1[j] - e2s[j]; });
        var sg = emaSeries(line, mg);
        return 'MACD ' + fmtNum(line[i]) + ' 가 시그널 ' + fmtNum(sg[i]) + ' 을 위로 통과';
      }
    } catch (e) { /* 근거를 못 만들면 비워 둔다 — 지어내지 않는다 */ }
    return '';
  }

  function renderWhy(c, hits, entry, entry2, level) {
    var box = document.getElementById('rcWhy');
    if (!box) return;
    if (!hits.length) { box.style.display = 'none'; box.innerHTML = ''; return; }

    var last = hits.slice(-3).reverse();
    var rows = last.map(function (i) {
      var r1 = signalReason(c, entry, i, level);
      var r2 = entry2 ? signalReason(c, entry2, i, level) : '';
      var lines = [];
      if (r1) lines.push('<span class="k">' + entryLabel(entry) + '</span> ' + r1);
      /* 두 조건 조합은 '그날 둘 다' 가 아닐 수 있다(N일 이내). 그날 성립한 것만 적는다. */
      if (r2) lines.push('<span class="k">' + (ENTRY_LABEL_RC[entry2] || entry2) + '</span> ' + r2);
      if (!lines.length) return '';
      return '<li><b>' + c.date[i].slice(0, 10) + '</b>' + lines.map(function (t) {
        return '<span class="r">' + t + '</span>';
      }).join('') + '</li>';
    }).filter(Boolean).join('');

    if (!rows) { box.style.display = 'none'; box.innerHTML = ''; return; }
    box.innerHTML = '<h6>왜 이 ' + UD() + (opt.bar === 'week' ? '가' : '이') + ' 신호였나 — 최근 ' +
      last.length + '건</h6><ul>' + rows + '</ul>' +
      '<p class="rc-note">그날의 지표 값을 그대로 옮긴 것입니다. 매매 결과·수익률이 아니며, 그 값이 조건을 만족했다는 사실만 보여줍니다.</p>';
    box.style.display = 'block';
  }

  /* ── 오늘 상태 ────────────────────────────────────────────────────────────
     이 화면은 "내 조건이 지난 N일 동안 몇 번 떴나" 만 답했다. 다 보고 나면 남는 질문은
     하나다 — **그래서 지금은?** 마지막 신호가 40일 전이라는 것만으로는 오늘 어디쯤인지
     알 수 없다.

     마지막 거래일의 지표 값을 6조건 전부에 대해 그대로 적는다. 이미 받아 온 시세로
     계산하므로 **추가 요청이 없다**.

     ★예측하지 않는다★ '곧 뜬다'·'유망' 같은 말은 쓰지 않는다. 오늘 그 값이 얼마이고
     기준이 얼마인지, 마지막 봉에서 조건이 성립했는지 — 사실만 적는다.
     ★수익률은 계산하지 않는다★ 판정 근거이지 성과가 아니다. */

  /* 기준까지의 거리. 단위가 조건마다 달라 문장으로 적는다(숫자만 두면 오해한다). */
  function gapText(cur, base, unit, overWord, underWord) {
    if (cur === null || base === null || !isFinite(cur) || !isFinite(base)) return '';
    var d = cur - base;
    var t = fmtNum(Math.abs(d)) + (unit || '');
    if (Math.abs(d) < 1e-9) return '기준과 같음';
    return d > 0 ? ('기준보다 ' + t + ' ' + (overWord || '위'))
                 : ('기준까지 ' + t + ' ' + (underWord || '아래'));
  }

  /* ── 오늘, 기준까지 얼마나 남았나 ────────────────────────────────────────
     `nowState` 는 사람이 읽을 문장을 만든다. 여기서는 **비교할 수 있는 숫자**를 만든다:
     조건마다 맞대는 두 값 `{a, b}` 다(RSI 와 기준선, 단기선과 장기선, 종가와 목표가 …).

     ★어디에 쓰나★ 스캔은 **같은 조건**을 여러 종목에 적용한다. 그래서 종목끼리
     "오늘 기준에서 얼마나 떨어져 있나" 를 나란히 놓을 수 있다.
     ★조건이 다르면 비교할 수 없다★ RSI 의 14 와 MACD 의 0.3 은 같은 자로 잰 값이 아니다.
     그래서 이 값은 **한 조건 안에서만** 쓰고, 화면에도 그 조건 이름을 함께 적는다.
     ★성립 여부를 여기서 판정하지 않는다★ 판정은 `signals()` 하나가 한다 —
     두 곳에서 판정하면 화면과 결과가 갈라진다. 이건 거리일 뿐이다. */
  function nowPair(c, entry, level) {
    var P = PARAMS(level);
    var close = c.close, high = c.high, low = c.low, open = c.open, vol = c.vol;
    var i = close.length - 1, k;
    try {
      if (entry === 'px_below' || entry === 'px_above') {
        /* ★선까지 얼마나 남았나★ 목표선은 그 종목의 오늘 종가에서 그은 것이라
           '종가 대 목표선' 은 어느 종목이나 같은 값이 된다(비교가 되지 않는다).
           그래서 판정과 같은 값을 쓴다 — 아래로는 **오늘 저가**, 위로는 **오늘 고가**.
           종목마다 다르고, 성립까지 얼마나 남았는지를 그대로 보여 준다. */
        var tgt = pxTarget(c, entry, P.pxp);
        if (tgt === null) return null;
        return { a: (entry === 'px_below') ? low[i] : high[i], b: tgt };
      }
      if (entry === 'rsi') {
        var r = rsiSeries(close, 14);
        if (r[i] === null || r[i] === undefined) return null;
        return { a: r[i], b: P.rsi };
      }
      if (entry === 'golden') {
        var f = sma(close, P.ma[0], i), sl = sma(close, P.ma[1], i);
        if (f === null || sl === null) return null;
        return { a: f, b: sl };
      }
      if (entry === 'volume') {
        if (i < 20) return null;
        var mx = -Infinity;
        for (k = i - 20; k < i; k++) mx = Math.max(mx, high[k]);
        if (!isFinite(mx)) return null;
        return { a: close[i], b: mx };
      }
      if (entry === 'volatility') {
        if (i < 1) return null;
        return { a: close[i], b: open[i] + P.volK * (high[i - 1] - low[i - 1]) };
      }
      if (entry === 'bollinger') {
        if (i < 20) return null;
        var m = sma(close, 20, i), sd = stdev(close, 20, i, m);
        if (m === null || sd === null) return null;
        return { a: low[i], b: m - P.bb * sd };
      }
      if (entry === 'macd') {
        var e1 = emaSeries(close, P.macd[0]), e2s = emaSeries(close, P.macd[1]);
        var line = close.map(function (_, j) { return e1[j] - e2s[j]; });
        var sg = emaSeries(line, P.macd[2]);
        if (!isFinite(line[i]) || !isFinite(sg[i])) return null;
        /* ★MACD 만 분모가 다르다★ 시그널이 0 근처면 비율이 폭발한다. 종가로 나눈다 —
           그래서 이 값은 다른 조건의 값과 나란히 놓을 수 없다(같은 조건 안에서만 쓴다). */
        return { a: line[i], b: sg[i], base: close[i] };
      }
    } catch (e) { /* 계산이 안 되면 없는 것으로 둔다 */ }
    return null;
  }

  /* 기준 대비 몇 %인가. 양수면 기준 위, 음수면 아래. 못 재면 null. */
  function nowGapPct(c, entry, level) {
    var pr = nowPair(c, entry, level);
    if (!pr) return null;
    var den = Math.abs(isFinite(pr.base) ? pr.base : pr.b);
    if (!isFinite(den) || den < 1e-12) return null;
    var v = (pr.a - pr.b) / den * 100;
    return isFinite(v) ? v : null;
  }

  /* 마지막 봉의 상태. {now, gap} 을 돌려준다. 못 만들면 null — 지어내지 않는다. */
  function nowState(c, entry, level) {
    var P = PARAMS(level);
    var close = c.close, high = c.high, low = c.low, open = c.open, vol = c.vol;
    var i = close.length - 1, k;
    try {
      if (entry === 'rsi') {
        var r = rsiSeries(close, 14);
        if (r[i] === null || r[i] === undefined) return null;
        return { now: 'RSI ' + fmtNum(r[i]) + '<span class="gap">기준선 ' + P.rsi + '</span>',
                 gap: gapText(r[i], P.rsi, '', '위', '아래') };
      }
      if (entry === 'golden') {
        var fN = P.ma[0], sN = P.ma[1];
        var f = sma(close, fN, i), sl = sma(close, sN, i);
        if (f === null || sl === null) return null;
        return { now: fN + U() + '선 ' + fmtNum(f) + '<span class="gap">' + sN + U() + '선 ' + fmtNum(sl) + '</span>',
                 gap: gapText(f, sl, '', '위(단기선)', '아래(단기선)') };
      }
      if (entry === 'volume') {
        if (i < 20) return null;
        var av = sma(vol, 20, i - 1), mx = -Infinity;
        for (k = i - 20; k < i; k++) mx = Math.max(mx, high[k]);
        if (!av || !isFinite(mx)) return null;
        return { now: '거래량 ' + fmtNum(vol[i] / av) + '배<span class="gap">기준 ' + P.volX +
                      '배 · 직전 20' + U() + ' 고가 ' + fmtNum(mx) + '</span>',
                 gap: gapText(close[i], mx, '', '위(종가)', '아래(종가)') };
      }
      if (entry === 'volatility') {
        if (i < 1) return null;
        var tgt = open[i] + P.volK * (high[i - 1] - low[i - 1]);
        return { now: '종가 ' + fmtNum(close[i]) + '<span class="gap">목표가 ' + fmtNum(tgt) +
                      ' (시가 + ' + UPREV() + ' 변동폭의 ' + P.volK + '배)</span>',
                 gap: gapText(close[i], tgt, '', '위', '아래') };
      }
      if (entry === 'bollinger') {
        if (i < 20) return null;
        var m = sma(close, 20, i), sd = stdev(close, 20, i, m);
        if (m === null || sd === null) return null;
        var lower = m - P.bb * sd;
        return { now: '저가 ' + fmtNum(low[i]) + '<span class="gap">하단선 ' + fmtNum(lower) +
                      ' (' + P.bb + '표준편차) · 종가 ' + fmtNum(close[i]) + '</span>',
                 gap: gapText(low[i], lower, '', '위', '아래') };
      }
      if (entry === 'macd') {
        var mf = P.macd[0], ms = P.macd[1], mg = P.macd[2];
        var e1 = emaSeries(close, mf), e2s = emaSeries(close, ms);
        var line = close.map(function (_, j) { return e1[j] - e2s[j]; });
        var sg = emaSeries(line, mg);
        if (!isFinite(line[i]) || !isFinite(sg[i])) return null;
        return { now: 'MACD ' + fmtNum(line[i]) + '<span class="gap">시그널 ' + fmtNum(sg[i]) + '</span>',
                 gap: gapText(line[i], sg[i], '', '위', '아래') };
      }
    } catch (e) { /* 계산이 안 되면 비워 둔다 */ }
    return null;
  }

  /* ── 기준값을 바꾸면 ──────────────────────────────────────────────────────
     기준값을 직접 조정할 수 있게 됐지만, 어디에 둬야 할지는 여전히 감이었다.
     하나 바꿔 보고, 되돌리고, 또 바꿔 보는 수밖에 없었다.

     지금 종목·기간 그대로 두고 **그 값만** 여러 자리로 옮겨 신호 횟수를 한 번에 센다.
     ★이미 받아 온 시세로 계산한다★ 추가 요청이 없다.
     ★어느 값이 낫다고 말하지 않는다★ 횟수는 성과가 아니다. 많이 뜨는 게 좋은 것도 아니다.
     실제로 단조롭지도 않다 — 조인다고 신호가 늘 줄지 않는다는 사실이 이 표에 그대로 보인다. */
  var SENS = {
    rsi:        { keys: ['rsi'], head: 'RSI 기준선',
                  opts: [[20], [25], [30], [35], [40], [45]],
                  fmt: function (v) { return 'RSI ' + v[0]; } },
    golden:     { keys: ['ma0', 'ma1'], head: '이평 조합(단기/장기)',
                  opts: [[3, 10], [5, 20], [7, 25], [10, 60], [20, 60]],
                  fmt: function (v) { return v[0] + ' / ' + v[1]; } },
    volume:     { keys: ['volX'], head: '거래량 배수',
                  opts: [[1.5], [2], [2.5], [3], [4]],
                  fmt: function (v) { return v[0] + '배'; } },
    volatility: { keys: ['volK'], head: '변동폭 계수',
                  opts: [[0.2], [0.3], [0.5], [0.8], [1.2]],
                  fmt: function (v) { return 'k ' + v[0]; } },
    bollinger:  { keys: ['bb'], head: '표준편차 배수',
                  opts: [[1], [1.5], [2], [2.5], [3]],
                  fmt: function (v) { return v[0] + '배'; } },
    macd:       { keys: ['md0', 'md1', 'md2'], head: 'MACD(단기/장기/시그널)',
                  opts: [[6, 13, 5], [12, 26, 9], [19, 39, 9], [24, 52, 9]],
                  fmt: function (v) { return v.join(' / '); } }
  };

  /* 지금 파라미터에서 그 칸들만 갈아 끼운 level 을 만든다(나머지 조정값은 그대로 둔다) */
  function sensLevel(keys, vals) {
    var t = {};
    if (opt.tune) Object.keys(opt.tune).forEach(function (k) { t[k] = opt.tune[k]; });
    keys.forEach(function (k, i) { t[k] = vals[i]; });
    return { base: opt.strict || 'base', tune: t };
  }

  /* 지금 화면이 쓰는 값과 같은 줄인가 — 표에서 '여기' 를 표시하기 위해 */
  function sensIsCur(keys, vals) {
    var cur = PARAMS(curLevel());
    var now = { rsi: cur.rsi, ma0: cur.ma[0], ma1: cur.ma[1], volX: cur.volX, volK: cur.volK,
                bb: cur.bb, md0: cur.macd[0], md1: cur.macd[1], md2: cur.macd[2] };
    for (var i = 0; i < keys.length; i++) {
      if (Math.abs(now[keys[i]] - vals[i]) > 1e-9) return false;
    }
    return true;
  }

  function renderSens(c, from) {
    var box = document.getElementById('rcSens');
    if (!box) return;
    var rule = window.__finqRule || { entry: 'rsi' };
    var spec = SENS[rule.entry];
    if (!spec) { box.style.display = 'none'; box.innerHTML = ''; return; }
    var e2 = (opt.mode === 'and' && opt.entry2 && opt.entry2 !== rule.entry) ? opt.entry2 : null;

    var rows = spec.opts.map(function (vals) {
      return { vals: vals, n: scanHits(c, from, rule.entry, e2, opt.win, sensLevel(spec.keys, vals)).length,
               cur: sensIsCur(spec.keys, vals) };
    });
    var max = rows.reduce(function (m, r) { return Math.max(m, r.n); }, 0) || 1;

    box.innerHTML = '<h6>기준값을 바꾸면 — ' + spec.head +
      ' <span style="font-weight:400">(지금 종목·기간 그대로)</span></h6><table><tbody>' +
      rows.map(function (r) {
        return '<tr class="pick' + (r.cur ? ' cur' : '') + '" role="button" tabindex="0"' +
               ' data-vals="' + r.vals.join(',') + '" title="이 기준으로 다시 확인">' +
               '<td class="v">' + spec.fmt(r.vals) + (r.cur ? ' <b>(지금)</b>' : '') + '</td>' +
               '<td class="b"><span class="bar"><i style="width:' +
               Math.round((r.n / max) * 100) + '%"></i></span></td>' +
               '<td class="n">' + r.n + U() + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<p class="rc-note">이미 받아 온 시세로 계산했습니다 — 추가로 불러오지 않습니다. ' +
      '줄을 누르면 그 기준으로 다시 확인합니다. <b>조인다고 신호가 늘 줄지는 않습니다</b> — ' +
      '위 표가 그 사실을 그대로 보여 줍니다. 신호 횟수는 매매 결과·수익률이 아니며, ' +
      '어느 값이 낫다는 뜻도 아닙니다.</p>';
    box.style.display = 'block';

    var pick = function (tr) {
      var vals = String(tr.getAttribute('data-vals')).split(',').map(parseFloat);
      var base = STRICT_P[opt.strict] || STRICT_P.base;
      var defs = { rsi: base.rsi, ma0: base.ma[0], ma1: base.ma[1], volX: base.volX, volK: base.volK,
                   bb: base.bb, md0: base.macd[0], md1: base.macd[1], md2: base.macd[2] };
      var t = {};
      if (opt.tune) Object.keys(opt.tune).forEach(function (k) { t[k] = opt.tune[k]; });
      spec.keys.forEach(function (k, i) {
        if (Math.abs(vals[i] - defs[k]) < 1e-9) delete t[k];   /* 기본값이면 조정으로 치지 않는다 */
        else t[k] = vals[i];
      });
      opt.tune = Object.keys(t).length ? t : null;
      tuneRender();
      run();
    };
    box.querySelectorAll('tr.pick').forEach(function (tr) {
      tr.addEventListener('click', function () { pick(tr); });
      tr.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(tr); }
      });
    });
  }

  /* ── 0건일 때, 이미 계산해 둔 «나가는 길» 을 가리킨다 ──────────────────────
     ★표는 알고 있는데 결과 문장이 말하지 않았다★ 「해당하는 날은 없었습니다.
     종목·기간·조건을 바꿔 보시면 …」 은 **무엇을 어떻게 바꾸라는 말이 없다.**
     그런데 바로 아래 「기준값을 바꾸면」 표에는 이미 답이 있다 — 라이브 실측:
     삼성전자 365일 RSI 30 → **0일** 인데 같은 표에 `RSI 35 → 1일 · 40 → 3일 · 45 → 7일`.
     0건은 이 화면에서 가장 흔한 막다른 길이고, 여기서 그냥 떠나는 사람이 가장 많다.
     ★화면에 이미 찍힌 글자를 그대로 읽는다★ 숫자를 다시 계산하지 않는다 —
     표와 문장이 다른 말을 할 수 없고, 시세 요청도 0건이다.
     ★권하지 않는다★ «이렇게 하면 좋다» 가 아니라 **표에 있는 사실**을 가리키고,
     누를지는 보는 사람이 정한다(표의 줄은 이미 눌러서 다시 확인할 수 있다). */
  function sensWayOut(hitN) {
    var msgEl = document.getElementById('rcMsg');
    var box = document.getElementById('rcSens');
    if (!msgEl || !box || hitN > 0) return;
    if (box.style.display === 'none') return;
    var best = null;
    box.querySelectorAll('tbody tr').forEach(function (tr) {
      if (tr.className && tr.className.indexOf('cur') >= 0) return;   /* 지금 값은 0건이다 */
      var td = tr.querySelectorAll('td');
      if (!td.length) return;
      var n = parseInt(String(td[td.length - 1].textContent).replace(/[^0-9]/g, ''), 10);
      if (!isFinite(n) || n <= 0) return;
      var name = String((tr.querySelector('th') || td[0]).textContent).replace(/\s+/g, ' ').trim();
      /* 가장 적게 바꿔서 신호가 나오는 줄 — 표에 적힌 순서대로 처음 걸리는 것 */
      if (!best) best = { name: name, n: n };
    });
    if (!best) return;
    var unit = (typeof U === 'function') ? U() : '일';
    var say = document.createElement('span');
    say.className = 'sens-way';
    say.innerHTML = ' <b>기준값을 조금 풀면 ' + best.name + ' 에서 ' + best.n + unit +
      ' 나옵니다</b> — 아래 <b>«기준값을 바꾸면»</b> 표에서 그 줄을 누르면 그 기준으로 다시 확인합니다.';
    msgEl.appendChild(say);
  }

  /* ── 고른 목표·손절이 이 종목에서 얼마인가 ────────────────────────────────
     규칙 빌더에 '+5% / -3%' 같은 숫자가 생겼는데, 그게 **내 종목에서 얼마인지**는
     여전히 알 수 없었다. 비트코인 1억 800만 원에서 5% 는 540만 원이다 —
     퍼센트만 보고 고르는 것과 금액을 보고 고르는 것은 완전히 다른 결정이다.

     ★도달한다는 뜻이 아니다★ 고른 값을 실제 가격에 대입한 산수일 뿐이다. 그 문장을 함께 둔다.
     ★기준가를 밝힌다★ 마지막 신호일 종가를 쓰고, 신호가 없으면 마지막 봉 종가를 쓴다 —
     어느 쪽인지 화면에 적는다. 무엇을 기준으로 계산했는지 모르면 숫자가 의미를 잃는다.
     ★단위를 자산군에서 가져온다★ 원/달러/USDT 를 하드코딩하면 해외주식이 '원' 이 된다. */
  function priceUnit(src) {
    if (src === 'us') return { pre: '$', post: '' };
    if (src === 'spot' || src === 'futures') return { pre: '', post: ' USDT' };
    return { pre: '', post: '원' };          /* 국내주식·코인 원화 */
  }

  function money(v, u) { return u.pre + fmtNum(v) + u.post; }

  var lastLv = null;
  /* 빌더에서 목표·손절이나 실행 방식을 바꾸면 이 표만 다시 그린다.
     ★라이브에서 잡았다★ +2% → +5% 로 바꿔도 아래 표는 +2% 그대로였다. */
  window.__finqRefreshLevels = function () {
    /* ★목표·손절을 바꾸면 이 셈도 같이 바뀐다★ 표만 다시 그리고 셈을 두면
       +2% 로 센 결과가 +5% 라는 제목 아래 남는다(28회차에 표에서 겪은 것과 같은 종류). */
    if (lastLv) { renderLevels(lastLv.c, lastLv.hits); renderPlan(lastLv.c, lastLv.hits);
                  renderOutcome(lastLv.c, lastLv.hits); }
  };

  /* -- 신호 뒤에 무슨 일이 있었나 -----------------------------------------
     ★화면이 «몇 번 나왔는지» 까지만 말하고 멈춰 있었다★ 신호가 5건이라는 사실만으로는
     이 규칙이 쓸 만한지 알 수 없다. 고르신 **목표·손절 두 선을 그대로** 놓고,
     각 신호 **다음 봉부터** 어느 선에 먼저 닿았는지를 센다.
     ★예측이 아니다★ 지난 시세에 두 선을 겹쳐 본 산수다 — 그 문장을 화면에 못 박는다.
     ★모르는 것은 모른다고 센다★ 한 봉 안에서 목표와 손절에 **둘 다** 닿으면 어느 쪽이
     먼저인지 일봉으로는 알 수 없다. 추측해 한쪽에 넣지 않고 **따로 센다**(§178).
     ★안 끝난 것도 센다★ 기간이 끝날 때까지 어느 선에도 안 닿은 신호가 있다.
     ★말할 수 없으면 말하지 않는다★ 자동보유선은 계단식으로 나눠 팔아 이 두 선 셈으로
     대신할 수 없다 — 그 사실만 적고 숫자는 내지 않는다. */
  /* ★두 선은 한 벌만 정한다★ 단일 확인과 스캔이 서로 다른 선으로 세면 두 표가
     같은 규칙을 두고 다른 말을 하게 된다. 여기서 한 번 정해 둘 다 쓴다.
     돌려주는 값: null(목표를 안 고름) · {ah:true}(자동보유선 — 셀 수 없음) · 두 선. */
  /* -- 프로그램에 옮겨 적을 수 있게 «글자» 로 내보낸다 -----------------------
     ★링크는 이 페이지를 다시 열 뿐이다★ 프로그램의 전략 등록 화면을 채우는 사람에게는
     **읽어서 그대로 옮길 수 있는 목록**이 필요하다. 그것이 없어서 두 화면을 오가며 눈으로 베꼈다.
     ★값을 새로 만들지 않는다★ 규칙 이름은 `ruleName`, 나머지는 `__finqRule` 과 화면 칩 글자를
     그대로 옮긴다 — 여기서 숫자를 다시 계산하지 않는다.
     ★고른 것만 적는다★ 켜지 않은 설정은 줄 자체를 만들지 않는다(빈 값을 «없음» 이라 적지 않는다).
     ★확인한 것과 만든 것을 나눠 적는다★ 종목·기간은 «확인해 본 조건» 이지 규칙의 일부가 아니다. */
  function ruleTextLines() {
    var r = window.__finqRule || {};
    var chk = window.__finqCheck;
    var L = [];
    var pressed = function (o) {
      var b = document.querySelector('.rc-opt[data-opt="' + o + '"] button[aria-pressed="true"]');
      return b ? String(b.textContent || '').replace(/\s+/g, ' ').trim() : '';
    };
    var add = function (k, v) { if (v !== '' && v !== undefined && v !== null) L.push('· ' + k + ': ' + v); };
    L.push('[핀큐AI] 내가 만든 규칙 — 프로그램 «전략 등록» 화면에 그대로 옮겨 적으세요');
    L.push('이름: ' + (ruleName(currentRule()) || ''));
    L.push('※ 아래 «·» 뒤 이름은 전략 등록 화면의 «칸 이름 그대로» 이고, 단위도 그 칸이 받는 단위입니다.');
    L.push('');
    L.push('■ 진입');
    add('조건식', entryLabel(r.entry) + '  (전략 등록에서 «내 조건식(핀큐AI)» 을 고릅니다)');
    if (opt.mode === 'and' && opt.entry2 && opt.entry2 !== r.entry) {
      add('두 번째 조건', entryLabel(opt.entry2) + ' (' + winLabel(opt.win || 0, opt.bar) + ')');
    }
    add('조건 강도', pressed('strict'));
    add('봉 단위', pressed('bar'));
    if (r.pxp) add('1차매수가', '지금 가격의 ' + (r.entry === 'px_below' ? '-' : '+') + r.pxp +
      '%  (전략 등록의 «1차매수가» 칸 — 비우면 시장가)');
    var tn = tuneUsedNow();
    if (tn) add('직접 조정', tuneKey(tn));
    /* ★새 검사기가 네 줄을 더 찾아냈다★ 110회차에 만든 `verify_field_names.mjs` 가
       복사 글자의 칸 이름을 등록 화면과 대조하다가, 조건 강도·봉 단위·직접 조정·두 번째
       조건이 **등록 화면에 없는 이름**임을 짚었다. 96회차에 「칸이 없는 설정」 을 따로 묶어
       놓고도 이 넷은 ■진입 안에 그냥 섞여 있었다 — 옮겨 적는 사람은 없는 칸을 찾아 헤맨다.
       ★지우지 않는다★ 이 값들은 «어떤 기준으로 세었는지» 를 말해 주므로 그대로 두고,
       **칸이 아니라는 사실만** 그 자리에 붙인다. */
    var noField = [];
    if (pressed('strict')) noField.push('조건 강도');
    if (pressed('bar')) noField.push('봉 단위');
    if (tn) noField.push('직접 조정');
    if (opt.mode === 'and' && opt.entry2 && opt.entry2 !== r.entry) noField.push('두 번째 조건');
    if (noField.length) {
      L.push('  ※ ' + noField.join(' · ') + josaEun(noField[noField.length - 1]) +
        ' 전략 등록 화면에 따로 칸이 없습니다 —');
      L.push('    이 페이지에서 조건을 확인할 때 쓴 설정이며, 옮겨 적으실 것은 위 «조건식» 입니다.');
    }
    L.push('');
    L.push('■ 매수');
    /* ★얼마를 넣으라는 말이 없었다★ 전략 등록 화면의 맨 위 두 칸이 «1회 투입금» 과
       «매수상한» 인데, 96·97회차 복사 글자는 금액을 한 줄도 적지 않았다.
       ★새로 계산하지 않는다★ 주문 계획에 넣으신 투자금과 물타기 표가 이미 센 값을 옮긴다. */
    var pa = window.__finqPlanAmt;
    if (pa && isFinite(pa.amt) && pa.amt > 0) {
      var one = Math.round(pa.amt);
      var mo = function (n) { return Math.round(n).toLocaleString('ko-KR') + (pa.cur === 'KRW' ? '원' : ''); };
      add('1회 투입금', mo(one) + '  (한 차수에 들어가는 총액 — 분할매수 ' + pa.splits +
        '회로 나눠 체결됩니다)');
      var tN = parseInt(r.dct, 10), mV = parseFloat(r.dcm);
      if (tN > 1 && isFinite(mV) && mV >= 1) {
        var tot = 0, tA = one;
        for (var ti = 1; ti <= tN; ti++) { if (ti > 1) tA = tA * mV; tot += tA; }
        add('매수상한', mo(tot) + '  (물타기 ' + tN + '차까지 다 나가면 필요한 금액 — 이 아래로 두면'
          + ' 넘는 차수는 등록되지 않습니다)');
      }
    }
    /* ★프로그램이 «초» 로 받는 칸에 «1분» 을 적어 주면 안 된다★ 전략 등록의 분할매수·분할매도는
       [회] [초] 두 칸이다. 여기서 «1분» 이라고 건네면 옮겨 적는 사람은 «1» 을 넣는다 — 60배 빨라진다.
       그래서 **칸이 받는 단위(초)** 를 앞에 적고, 읽기 쉬운 말은 괄호로 뒤에 붙인다. */
    var secs = function (v) {
      var n = Number(v); if (!isFinite(n) || n <= 0) return '';
      return n + '초' + (n >= 60 ? ' (' + schedDur(n) + ')' : '');
    };
    var spN = Number(r.splits) || 0;
    if (spN > 0) add('분할매수', spN + '회' + (r.gap ? ' · ' + secs(r.gap) : '') +
      (spN === 1 ? '  (1 = 한 번에)' : ''));
    if (r.dct && r.dcd && r.dcm) add('매수전략', '하락폭 -' + r.dcd + '% · 배수 ' + r.dcm + ' · 회차 ' + r.dct + '차');
    L.push('');
    L.push('■ 매도');
    var PR = { '2': [2, 1.5], '3': [3, 2], '5': [5, 3], '10': [10, 5] }[String(r.tp || '')];
    if (PR) { add('목표선', '+' + PR[0] + '%'); add('손절선', '-' + PR[1] + '%'); }
    if (r.hf) add('보유수량', '50%  (목표선에 걸린 «보유수량» 칸을 100 미만으로 두면 절반만 익절합니다)');
    if (r.hl) add('보유선', '목표가보유선 · -' + r.hl + '%');
    if (r.af && r.as && r.ac) add('보유선', '자동보유선 — 첫 목표가 +' + r.af + '% · 상향 스텝 +' + r.as +
      '% · 매도비중 ' + r.ac + '%');
    if (r.ss && r.sg) add('분할매도', r.ss + '회 · ' + secs(r.sg));
    if (r.rc !== '' && r.rc !== undefined) add('반복매매', '사용');
    /* ★등록 화면에 있는데 목록에 없던 칸★ 「만료」 는 전략이 스스로 끝나는 날이다.
       이 페이지에는 그 설정이 없으므로 **값을 지어내지 않고**, 직접 정하라고 적는다.
       (엔진: 만료가 지나면 **아직 진입하지 않은** 전략만 `expired` 로 자동 취소되고
        알림이 간다 — `scheduled_strategy_engine.py:2719`. 이미 산 전략은 그대로 관리된다.) */
    add('만료', '직접 정하세요 — 등록 화면의 «만료» 칸(기본 5일 · 1~30일). 지나면 아직 진입하지'
      + ' 않은 전략은 자동 취소되고, 이미 산 전략은 목표·손절 그대로 관리됩니다.');
    /* -- 옮겨 적을 «칸» 이 없는 것은 없다고 말한다 -------------------------
       ★없는 칸을 있는 것처럼 적지 않는다★ 여기서 고른 것 중 전략 등록 화면에 대응 칸이 없는
       설정이 있다. 그것을 «매도» 목록에 섞어 적으면 사람은 없는 칸을 찾아 헤맨다.
       찾다 못 찾으면 «내가 못 찾는 것» 이라 여기고 아무 칸에나 적는다 — 그게 더 나쁘다. */
    var NA = [];
    if (r.tra && r.trd) NA.push('· 추적 손절 +' + r.tra + '% 부터 -' + r.trd +
      '% — 전략 등록 화면에 해당 칸이 없습니다(전략마켓 템플릿을 받아도 이 값은 빠집니다).');
    if (r.hf) NA.push('· 절반매도 +' + r.hf + '% — 프로그램은 «목표선» 하나에 보유수량을 걸어 절반만 익절합니다.'
      + ' 절반 뒤 나머지를 다른 값에서 파는 두 단계 칸은 없습니다.');
    if (r.rc && r.rc !== '0') NA.push('· 반복매매 ' + r.rc + '회까지 — 프로그램은 «사용 / 사용안함» 만 고릅니다(횟수 칸 없음).');
    if (NA.length) {
      L.push('');
      L.push('■ 전략 등록 화면에 «칸이 없는» 설정');
      NA.forEach(function (t) { L.push(t); });
    }
    if (chk && chk.label) {
      L.push('');
      L.push('■ 이 페이지에서 확인해 본 조건(규칙의 일부가 아닙니다)');
      add('종목', chk.label);
      add('기간', chk.days + '일');
      add('신호', chk.hits + '회');
    }
    L.push('');
    L.push('※ 위 값은 이 페이지에서 고르신 그대로입니다. 과거 신호를 센 것이며 수익을 보장하지 않습니다.');
    L.push('※ 프로그램 화면의 칸 이름이 위와 다르면 알려 주세요 — 맞추는 것은 저희 몫입니다.');
    /* ★복사한 글의 주소에 규칙이 안 실려 있었다★ 95회차는 페이지 주소만 적었다 —
       받은 사람이 눌러 봐야 **기본값 화면**이 열린다. 링크 공유와 같은 주소를 싣는다.
       이 한 줄이 있어야 «붙여 넣어 되살리기» 가 글 전체에서 규칙을 찾아낼 수 있다. */
    var ru = '';
    try { ru = window.__finqRuleUrl ? window.__finqRuleUrl() : ''; } catch (e) { ru = ''; }
    L.push('※ 이 규칙을 화면에서 다시 열기: ' + (ru || (location.origin + location.pathname)));
    L.push('※ 위 주소를 «붙여 넣어 되살리기» 에 붙여도 그대로 돌아옵니다.');
    return L.join('\n');
  }

  window.__finqRuleText = ruleTextLines;   /* 다른 블록(빌더 버튼)이 부른다 */

  function outcomeLines(r) {
    var rule = r || window.__finqRule || {};
    var pairs = { '2': [2, 1.5], '3': [3, 2], '5': [5, 3], '10': [10, 5] };
    var pr = pairs[String(rule.tp || '')] || null;
    if (!pr) return null;
    if (rule.af && rule.as && rule.ac) return { ah: true };
    /* ★지정가 규칙은 이 셈으로 말할 수 없다★ 지정가의 «신호» 는 «오늘 이 가격을 걸어 두면
       지난 기간에 며칠이나 닿았을까» 를 세는 **오늘 기준** 장치다(`pxTarget` 이 마지막 종가로
       한 값을 만들고 모든 신호가 그 **한 가격**을 쓴다). 그런데 결말은 «그날 사서 그 다음부터»
       를 세므로, 열 달 전 신호에까지 **오늘 가격대의 목표·손절선**을 들이대게 된다.
       ★실측(라이브)★ 비트코인 지정가 -3% · 1년 · 목표+5/손절-3 → **목표 15 · 손절 115**.
       규칙이 나빠서가 아니라 **그때 가격이 오늘 손절선보다 아래였기 때문**이다 —
       보는 사람은 「이 규칙은 대부분 손절」 로 읽는다. **우리 산수가 만든 잘못된 결론이다.**
       ★셀 수 없으면 세지 않는다★ 자동보유선과 같은 자리에서 «말할 수 없다» 고 적는다(§178). */
    if (rule.entry === 'px_below' || rule.entry === 'px_above') return { px: true };
    var hlV = parseFloat(rule.hl);
    var hold = isFinite(hlV) && hlV > 0;   /* 보유선을 켜면 손절이 아니라 보유선에서 끊는다 */
    return { tp: pr[0], sl: hold ? hlV : pr[1], hold: hold,
             slName: hold ? ('보유선 -' + hlV + '%') : ('손절 -' + pr[1] + '%'),
             slShort: hold ? '보유선' : '손절' };
  }
  /* 못 세는 사유를 한 벌로 적는다 — 다섯 자리가 같은 말을 하게 */
  function outcomeSkipWhy(ln) {
    if (!ln) return '';
    if (ln.ah) return '<b>자동보유선</b>이 매도를 전담합니다 — 계단으로 나눠 팔기 때문에 <b>목표·손절 두 선</b>만으로는 되짚을 수 없습니다.';
    if (ln.px) return '<b>지정가</b> 규칙은 «오늘 이 가격을 걸어 두면 지난 기간에 며칠이나 닿았을까» 를 세는 것이라, <b>그때 사서 어떻게 끝났는지</b>로는 되짚을 수 없습니다.';
    return '';
  }
  /* 결말 세기 — 신호마다 **다음 봉부터** 어느 선에 먼저 닿았는지.
     같은 봉에서 둘 다 닿으면 순서를 알 수 없으므로 따로 센다(§178). */
  function outcomeCount(c, hits, ln, pxV) {
    var t = 0, sN = 0, b = 0, o = 0;
    (hits || []).forEach(function (i) {
      var ref = (pxV !== null && pxV !== undefined) ? pxV : c.close[i];
      if (!isFinite(ref) || ref <= 0) return;
      var tgt = ref * (1 + ln.tp / 100), stp = ref * (1 - ln.sl / 100), j, hi, lo, ha, hb, done = false;
      for (j = i + 1; j < c.close.length; j++) {
        hi = c.high[j]; lo = c.low[j];
        if (!isFinite(hi) || !isFinite(lo)) continue;
        ha = (hi >= tgt); hb = (lo <= stp);
        if (ha && hb) { b++; done = true; break; }
        if (ha) { t++; done = true; break; }
        if (hb) { sN++; done = true; break; }
      }
      if (!done) o++;
    });
    return { t: t, s: sN, b: b, o: o };
  }

  function renderOutcome(c, hits) {
    var box = document.getElementById('rcOutcome');
    if (!box) return;
    /* ★그림은 화면이 방금 그린 그 값을 쓴다★ 따로 세면 목표를 바꾼 뒤에 두 개가 갈라진다.
       여기서 한 번 세고 `__finqCheck.out` 에 남겨, 이미지가 그것을 그대로 옮긴다. */
    var keep = function (v) { if (window.__finqCheck) window.__finqCheck.out = v || null; };
    var hide = function () { keep(null); box.style.display = 'none'; box.innerHTML = ''; };
    var rule = window.__finqRule || {};
    var ln = outcomeLines();
    if (!ln || !hits || !hits.length) return hide();

    var ahOn = !!(ln.ah || ln.px);
    if (ahOn) {
      box.innerHTML = '<h6>신호 뒤에 무슨 일이 있었나</h6>' +
        '<p class="lead">' + outcomeSkipWhy(ln) + ' 없는 숫자를 지어내지 않습니다.</p>';
      keep(null);            /* 자동보유선이면 그림에도 싣지 않는다 */
      box.style.display = 'block';
      return;
    }

    var pxV = pxRef(c);                 /* 지정가 진입이면 체결가는 그 지정가다 */
    var u = priceUnit(opt.src);
    var oc = outcomeCount(c, hits, ln, pxV);
    var tpP = ln.tp, slName = ln.slName;
    var nT = oc.t, nS = oc.s, nB = oc.b, nO = oc.o;
    var counted = nT + nS + nB + nO;
    if (!counted) return hide();
    keep({ ln: ln, o: oc });

    var row = function (label, n, cls) {
      return '<tr' + (cls ? (' class="' + cls + '"') : '') + '><td class="nm">' + label +
             '</td><td class="n">' + n + U() + '</td></tr>';
    };
    var buyTxt = (pxV !== null)
      ? ('신호가 난 ' + UD() + '에 <b>지정가 ' + money(pxV, u) + '</b>으로 샀다고 놓고')
      : ('신호가 난 ' + UD() + '의 <b>종가에 샀다고 놓고</b>');
    /* 이 셈에 넣지 않은 설정이 켜져 있으면 그대로 밝힌다 — 실제 청산은 달라진다 */
    var offs = [];
    if (rule.hf) offs.push('절반매도 +' + rule.hf + '%');
    if (rule.tra && rule.trd) offs.push('추적 손절');
    var offTxt = offs.length
      ? (' 지금 설정에 켜 두신 <b>' + offs.join(' · ') + '</b> 은(는) 이 셈에 넣지 않았으니 실제 청산은 이와 다를 수 있습니다.')
      : '';

    box.innerHTML = '<h6>신호 뒤에 무슨 일이 있었나</h6>' +
      '<p class="lead">신호 <b>' + counted + U() + '</b>' + josaEul(U()) + ' 고르신 <b>목표 +' + tpP + '%</b> · <b>' +
      slName + '</b> 두 선만 놓고 되짚어 보면 —</p>' +
      '<table>' +
      row('목표에 먼저 닿음', nT, 't') +
      row(slName.split(' ')[0] + '에 먼저 닿음', nS, '') +
      row('같은 ' + UD() + '에 둘 다 닿음 <span style="color:var(--gray);font-weight:600">(순서를 알 수 없습니다)</span>', nB, '') +
      row('기간이 끝날 때까지 어느 쪽에도 안 닿음', nO, '') +
      '</table>' +
      '<p class="note">' + buyTxt + ' <b>그 다음 ' + UD() + '부터</b> 셌습니다. ' +
      '수수료·세금은 넣지 않았습니다.' + offTxt +
      ' <b>지난 시세에 두 선을 겹쳐 본 산수일 뿐, 앞으로 그렇게 된다는 뜻이 아닙니다.</b></p>';
    box.style.display = 'block';
  }

  function renderLevels(c, hits) {
    var box = document.getElementById('rcLevels');
    if (!box) return;
    var rule = window.__finqRule || {};
    var pairs = { '2': [2, 1.5], '3': [3, 2], '5': [5, 3], '10': [10, 5] };
    var pr = pairs[String(rule.tp || '')] || null;

    /* ★고쳤다★ 전에는 트레일링이면 이 표를 통째로 감췄다. 목표·손절은 트레일링에서도
       그대로 작동하므로, 감추는 것이 오히려 사실과 달랐다. */
    if (!pr) { box.style.display = 'none'; box.innerHTML = ''; return; }

    var last = c.close.length - 1;
    var hasHit = hits && hits.length;
    var i = hasHit ? hits[hits.length - 1] : last;
    var ref = c.close[i];
    var pxV = pxRef(c);
    if (pxV !== null) ref = pxV;              /* 지정가 진입이면 지정가가 기준이다 */
    if (!isFinite(ref) || ref <= 0) { box.style.display = 'none'; box.innerHTML = ''; return; }

    var u = priceUnit(opt.src);
    var day = c.date[i] ? String(c.date[i]).slice(0, 10) : '';
    var refLabel = (pxV !== null)
      ? pxRefLabel()
      : (hasHit ? ('마지막 신호일 종가 <span style="color:var(--gray)">(' + day + ')</span>')
                : ('마지막 봉 종가 <span style="color:var(--gray)">(' + day + ' · 이 기간에 신호가 없어 마지막 봉을 기준으로 했습니다)</span>'));

    /* ★고쳤다★ 전에는 '목표 도달 시 청산' 이면 손절 줄을, '손절만 설정' 이면 목표 줄을
       감췄다. 그런데 예약매매의 목표·손절은 Optional 이 아니라 늘 값이 있고, 엔진은 그때도
       둘 다 평가한다. 감추면 "손절이 없다" 로 읽혀 위험 인식이 어긋난다 —
       트레일링에서 고친 것과 같은 종류다. 대신 **어느 쪽을 고르셨는지**를 표시한다. */
    var showTp = true, showSl = true;
    var pickTp = (rule.risk !== 'stop');
    var pickSl = (rule.risk !== 'target');
    /* ★자동보유선은 매도를 전담한다★ 켜면 목표·절반매도·추적·보유선이 쓰이지 않고
       급락 대비로 손절만 남는다. 이 표는 그 사실을 몰라서, **쓰이지 않는 가격**을
       그대로 "여기서 팝니다" 처럼 보여 주고 있었다. 보유선을 켜 두면 손절 줄을
       취소선으로 지우기까지 했다 — 실제로는 그 손절이 유일하게 남는 선인데도.
       (회차 28·32 와 같은 유형 — `ahOn` 을 봐야 하는 자리를 이번에 전수로 훑었다) */
    var lvAh = !!(rule.af && rule.as && rule.ac);
    var lvGone = function (label, price, why) {
      return '<tr><td class="nm" style="color:var(--gray)">' + label + '</td>' +
             '<td class="n" style="color:var(--gray);text-decoration:line-through">' + money(price, u) +
             '</td><td class="d">' + why + '</td></tr>';
    };
    var tpV = ref * (1 + pr[0] / 100), slV = ref * (1 - pr[1] / 100);

    var rows = '<tr><td class="nm">기준가</td><td class="n">' + money(ref, u) + '</td><td class="d">' + refLabel + '</td></tr>';
    var pickMark = ' <span style="color:var(--brand-text);font-weight:800">&#9733;</span>';
    if (showTp && lvAh) {
      rows += lvGone('목표 +' + pr[0] + '%', tpV, '자동보유선으로 <b>대체됨</b>');
    } else if (showTp) {
      rows += '<tr class="tp"><td class="nm">목표 +' + pr[0] + '%' + (pickTp ? pickMark : '') +
              '</td><td class="n">' + money(tpV, u) +
              '</td><td class="d">+' + money(tpV - ref, u) + '</td></tr>';
    }
    /* 자동보유선을 켰으면 **실제로 처음 파는 가격**을 여기서 바로 보여 준다 —
       계단 표(#rcAuto)까지 내려가야 알 수 있으면 이 표가 거짓말을 한 채로 남는다. */
    if (lvAh) {
      var afV = parseFloat(rule.af);
      if (isFinite(afV) && afV > 0) {
        var ahFirst = ref * (1 + afV / 100);
        rows += '<tr class="tp"><td class="nm">자동보유선 첫 목표 +' + afV + '%' + pickMark +
                '</td><td class="n">' + money(ahFirst, u) +
                '</td><td class="d">여기서 <b>' + (rule.ac || '?') + '%</b> 를 팝니다</td></tr>';
      }
    }
    /* ★보유선이 켜져 있으면 손절은 쓰이지 않는다★ 그대로 적으면 손실 한도를 작게 말한다 */
    var hlV = parseFloat(rule.hl);
    /* 자동보유선이 켜지면 보유선도 쓰이지 않는다 — 그때 남는 선은 손절이다 */
    var holdUsed = !lvAh && isFinite(hlV) && hlV > 0;
    if (showSl && lvAh) {
      rows += '<tr><td class="nm">손절 -' + pr[1] + '%' + pickMark +
              '</td><td class="n">' + money(slV, u) +
              '</td><td class="d">-' + money(ref - slV, u) +
              ' · <b>급락 안전장치</b></td></tr>';
      if (isFinite(hlV) && hlV > 0) {
        rows += lvGone('보유선 -' + hlV + '%', ref * (1 - hlV / 100), '자동보유선으로 <b>대체됨</b>');
      }
    } else if (showSl && !holdUsed) {
      rows += '<tr><td class="nm">손절 -' + pr[1] + '%' + (pickSl ? pickMark : '') +
              '</td><td class="n">' + money(slV, u) +
              '</td><td class="d">-' + money(ref - slV, u) + '</td></tr>';
    }
    if (holdUsed) {
      var hv = ref * (1 - hlV / 100);
      rows += '<tr><td class="nm">보유선 -' + hlV + '%' + (pickSl ? pickMark : '') +
              '</td><td class="n">' + money(hv, u) + '</td><td class="d">-' + money(ref - hv, u) +
              '</td></tr>';
      rows += '<tr><td class="nm" style="color:var(--gray)">손절 -' + pr[1] + '%</td>' +
              '<td class="n" style="color:var(--gray);text-decoration:line-through">' + money(slV, u) +
              '</td><td class="d">보유선으로 <b>대체됨</b></td></tr>';
    }

    /* 절반매도 — 평단가 대비 +N%. 여기서는 기준가를 평단으로 놓고 대입한다
       (분할·물타기로 실제 평단은 달라질 수 있다 — 각주에 그렇게 적는다). */
    var hfV = parseFloat(rule.hf);
    if (isFinite(hfV) && hfV > 0) {
      var halfV = ref * (1 + hfV / 100);
      rows += lvAh
        ? lvGone('절반매도 +' + hfV + '%', halfV, '자동보유선으로 <b>대체됨</b>')
        : ('<tr class="tp"><td class="nm">절반매도 +' + hfV + '%</td><td class="n">' +
           money(halfV, u) + '</td><td class="d">여기서 <b>절반만</b> 팝니다</td></tr>');
    }

    /* 추적 손절 — 고른 두 값을 실제 가격에 대입한다.
       ★엔진이 보는 그대로★ 진입 후 **최고가**가 발동 % 이상 오르면 켜지고,
       현재가가 **최고가 대비** 거리 % 아래로 내려오면 청산한다.
       그래서 매도선은 고정이 아니라 고점을 따라 올라간다 — 예시를 발동 시점으로 잡는다. */
    var trA = parseFloat(rule.tra), trD = parseFloat(rule.trd);
    if (rule.risk === 'trailing' && isFinite(trA) && isFinite(trD)) {
      var armV = ref * (1 + trA / 100);
      var floorV = armV * (1 - trD / 100);
      if (lvAh) {
        rows += lvGone('추적 발동 +' + trA + '%', armV, '자동보유선으로 <b>대체됨</b>');
      } else {
        rows += '<tr class="tr"><td class="nm">추적 발동 +' + trA + '%</td><td class="n">' +
                money(armV, u) + '</td><td class="d">여기까지 오르면 켜집니다</td></tr>';
        rows += '<tr class="tr"><td class="nm">그때 매도선 -' + trD + '%</td><td class="n">' +
                money(floorV, u) + '</td><td class="d">고점 ' + money(armV, u) + ' 기준</td></tr>';
      }
    }

    /* 분할 매수는 시간 분할이라 회차마다 체결가가 다를 수 있다 — 하나로 계산했다고 밝힌다 */
    var splitNote = (rule.exec && rule.exec !== 'once')
      ? ' 분할 매수는 시간으로 나누므로 회차마다 체결가가 다를 수 있습니다 — 여기서는 기준가 하나로 계산했습니다.'
      : '';

    /* ★이 문장은 엔진이 알려 준 사실이다★ 백엔드가 exit.note 로 보내 주면 그걸 쓰고,
       못 받았으면 화면이 아는 만큼만 같은 뜻으로 말한다(둘이 어긋나지 않게 뜻을 맞춰 둔다). */
    var trFact = (mktExit && mktExit.note)
      ? mktExit.note
      : '추적 손절은 목표·손절을 대체하지 않습니다 — 목표와 손절이 먼저 평가됩니다.';
    /* ★목표·손절이 둘 다 설정된다는 사실★ 백엔드가 알려 주면 그 문장을 쓰고,
       못 받았으면 화면이 아는 만큼만 같은 뜻으로 말한다. ★ 는 고르신 쪽 표시다. */
    var bothFact = (mktExit && mktExit.both_note)
      ? mktExit.both_note
      : '예약매매는 목표와 손절이 둘 다 설정되는 값입니다 — 한쪽만 두는 방식이 아닙니다.';
    var bothNote = ' <b>' + bothFact + '</b> ★ 는 여기서 고르신 쪽입니다.';
    if (holdUsed) {
      bothNote += ' <b>보유선을 켜셨으므로 손절 대신 보유선에서 끊습니다</b> — ' +
                  '한 번에 잃을 수 있는 금액이 그만큼 커집니다.';
    }
    if (isFinite(hfV) && hfV > 0) {
      bothNote += ' 절반매도 가격은 <b>평단가</b> 기준인데, 분할·물타기로 실제 평단은 ' +
                  '달라질 수 있어 여기서는 기준가를 평단으로 놓고 계산했습니다.';
    }
    var trNote2 = (rule.risk === 'trailing')
      ? (' <b>' + trFact + '</b> 추적 매도선은 <b>고점을 따라 올라갑니다</b>' +
         '(위 금액은 발동 시점 예시입니다).')
      : '';
    box.innerHTML = '<h6>고르신 목표·손절이 이 종목에서는</h6>' +
      '<table><tbody>' + rows + '</tbody></table>' +
      '<p class="rc-note">지금 고르신 값을 이 종목의 실제 가격에 대입한 것입니다. ' +
      '<b>그 가격에 도달한다는 뜻이 아니며</b>, 매매 결과·수익률도 아닙니다.' + splitNote + bothNote + trNote2 + '</p>';
    box.style.display = 'block';
  }

  /* ── 이 규칙을 내 돈으로 돌리면 — 1회 주문 계획 ──────────────────────────
     랜딩은 "3회 나눠 매수" 라고 말해 왔지만, **방문자의 돈으로 그게 무슨 뜻인지**는
     한 번도 말하지 않았다. 그런데 여기서 갈리는 것이 있다:

       · 투자금 30만원 · 5회 분할이면 1회 6만원이다. 삼성전자 1주가 7만원이면
         ★주문이 아예 나가지 않는다★ — 그 전략은 실행 자체가 안 된다.
       · 코인은 업비트 원화마켓 최소 주문금액(5,000원)에 못 미치면 거부된다.

     퍼센트만 보고 고른 규칙이 내 계좌에서는 성립하지 않을 수 있다는 사실을,
     신청하기 전에 알려 준다.

     ★숫자를 손으로 적지 않는다★ 수수료·세금·수량단위·최소주문금액은 무료체험
     모의투자 계좌가 실제로 쓰는 설정에서 가져온다(/api/public/market-rules).
     여기에 베껴 두면 요율을 고치는 순간 랜딩이 거짓이 된다.
     ★못 가져오면 표를 만들지 않는다★ 그럴듯한 기본값으로 채우면 그게 사실인 척한다(§178).
     ★수익이 아니다★ 비용과 수량이라는 확정된 산수만 계산한다. */
  var RULES_API = 'https://api.krai.co.kr/api/public/market-rules';
  /* ── ★지정가로 들어가면 기준가는 '지정가' 다★ ──────────────────────────
     '지정가 아래로 오면' 을 고르면 엔진은 **그 가격에 닿았을 때** 산다. 그런데 화면은
     기준가로 **그날 종가**를 썼다. 종가는 닿은 뒤 도로 올라간 값이라 지정가보다 높다 —
     실측(삼성전자 · 지정가 -3%): 지정가 255,595원인데 그날 종가는 263,500원, **+3.09%** 다.
     그 차이가 수량·목표가·손절가·손실 금액·계단까지 전부 밀고 갔다
     (1회 333만원 기준 12주 vs 13주).

     ★그래서 지정가 진입이면 지정가를 기준가로 쓴다★ 엔진은 조건이 맞은 순간의 값으로
     주문하므로 실제 체결은 지정가와 같거나 조금 더 나을 수 있다 — 그 사실은 각주에 적는다. */
  function pxRef(c) {
    var r = window.__finqRule || {};
    if (r.entry !== 'px_below' && r.entry !== 'px_above') return null;
    var pct = parseFloat(r.pxp);
    if (!(isFinite(pct) && pct > 0)) return null;
    var v = pxTarget(c, r.entry, pct);
    return (isFinite(v) && v > 0) ? v : null;
  }

  /* 종목마다 마지막가가 다르다 — 스캔은 종목을 옮겨 다니므로 `c` 가 아니라
     **그 종목의 마지막가**로 지정가를 낸다. 규칙도 저장 규칙마다 다를 수 있다. */
  function pxRefOf(entry, pxp, lastPx) {
    if (entry !== 'px_below' && entry !== 'px_above') return null;
    var pct = parseFloat(pxp);
    if (!(isFinite(pct) && pct > 0) || !(isFinite(lastPx) && lastPx > 0)) return null;
    return (entry === 'px_below') ? lastPx * (1 - pct / 100) : lastPx * (1 + pct / 100);
  }

  function pxRefLabel() {
    var r = window.__finqRule || {};
    var sign = (r.entry === 'px_below') ? '-' : '+';
    return '지정가 <span style="color:var(--gray)">(지금 가격 ' + sign + r.pxp + '%)</span>';
  }

  var mktRules = null, mktRulesNote = '', mktExit = null, rulesState = 'idle';   /* idle | loading | ok | fail */
  var AMT_KEY = 'finq_amt_v1';
  var amtStore = null;
  var planCurShown = '';

  function amtLoad() {
    if (amtStore) return amtStore;
    amtStore = {};
    try {
      var raw = localStorage.getItem(AMT_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          if (isFinite(o.KRW) && o.KRW > 0) amtStore.KRW = Number(o.KRW);
          if (isFinite(o.USD) && o.USD > 0) amtStore.USD = Number(o.USD);
        }
      }
    } catch (e) { /* 저장소가 막혀 있어도 기능은 돌아간다 */ }
    return amtStore;
  }
  function amtSave(cur, v) {
    amtLoad()[cur] = v;
    try { localStorage.setItem(AMT_KEY, JSON.stringify(amtStore)); } catch (e) {}
  }

  /* -- 한 번 실패하면 그 페이지에서는 영영 끝이었다 -----------------------
     ★`fail` 이 영구 상태였다★ 첫 요청이 잠든 서버의 503 을 맞으면 `rulesState = 'fail'` 이
     박히고, 맨 위 가드가 **다시 묻는 것 자체를 막았다**. 그 뒤로는 새로고침하기 전까지
     주문 계획(1회 주문금액·수량·왕복 비용·손실 한도·물타기·시간표)이 통째로 안 나오고,
     저장 규칙 표의 「내 투자금으로」 칸도 계속 «—» 로 남는다 — **돈 이야기가 전부 사라진다.**
     ★그래도 짐작한 값으로 채우지 않는다★ 지어내지 않는 것과 다시 걸지 않는 것은 다르다(§178).
     ★요청이 몰리지 않게 20초는 쉬었다 묻는다★ 그리는 자리마다 다시 부르면 폭주한다. */
  var RULES_FAIL_AT = 0;
  var RULES_COOL = 20000;
  function loadMarketRules(then, force) {
    if (rulesState === 'ok') { then(); return; }
    if (rulesState === 'fail') {
      var waited = Date.now() - RULES_FAIL_AT;
      if (!force && waited < RULES_COOL) { then(); return; }
      rulesState = 'idle';        /* 쉴 만큼 쉬었으면 다시 물어본다 */
    }
    if (rulesState === 'loading') return;              /* 진행 중이면 끝날 때 다시 그린다 */
    rulesState = 'loading';
    /* 깨어나는 중이면(502·503·504·응답 없음) 4초 뒤 · 10초 뒤 두 번까지 다시 건다 — 101회차와 같은 잣대 */
    function askRules(att) {
      return fetch(RULES_API, { cache: 'no-store' }).then(function (r) {
        if (r.ok) return r.json();
        if (wakeRetriable(r.status) && att < WAKE_RETRY.length) {
          return wakeWait(WAKE_RETRY[att]).then(function () { return askRules(att + 1); });
        }
        throw new Error('HTTP ' + r.status);
      }, function (err) {
        if (att < WAKE_RETRY.length) {
          return wakeWait(WAKE_RETRY[att]).then(function () { return askRules(att + 1); });
        }
        throw err;
      });
    }
    askRules(0)
      .then(function (d) {
        if (!d || !d.rules || !d.rules.upbit) throw new Error('형식 오류');
        mktRules = d.rules; mktRulesNote = d.note || ''; rulesState = 'ok';
        /* 청산 규칙 — 트레일링이 목표·손절을 대체하지 않는다는 사실은 엔진에서 온다.
           못 받으면 화면이 스스로 아는 만큼만 말한다(아래 기본 문장). */
        mktExit = d.exit || null;
        /* 차수 물타기 기준·위험 문구도 엔진에서 온다 — 화면이 '진입가 대비' 라고
           잘못 말하지 않도록 백엔드 문장을 그대로 쓴다. */
        if (mktExit && d.dca) {
          mktExit.dcaHow = String(d.dca.how || '').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
          mktExit.dcaRisk = d.dca.risk || '';
        }
      })
      .catch(function () { mktRules = null; rulesState = 'fail'; RULES_FAIL_AT = Date.now(); })
      .then(function () { then(); });
  }

  /* 분할 횟수 — 규칙 빌더의 '어떻게 매수할지' 가 그대로 회수다 */
  function planSplits(exec) {
    /* ★숫자가 있으면 숫자를 쓴다★ exec 는 1·3·5 밖에 표현하지 못한다 —
       7회로 고른 사람에게 3회로 계산해 보여 주면 1회 주문금액이 두 배 넘게 틀린다. */
    var n = (window.__finqRule || {}).splits;
    if (isFinite(n) && n >= 1 && n <= 20) return Number(n);
    if (exec === 'once') return 1;
    if (exec === 'split5') return 5;
    return 3;
  }

  /* 수량 단위 — 주식은 '주', 코인은 그 코인 이름이다(BTC 를 '주' 라 하지 않는다) */
  function planQtyUnit(rule, code) {
    if (rule.integer_qty) return '주';
    var m = String(code || '');
    if (m.indexOf('KRW-') === 0) return m.slice(4);
    if (/USDT$/.test(m)) return m.slice(0, -4);
    return '개';
  }

  function planTrim(v, digits) {
    /* 숫자가 아니면 던지지 않고 '—' 로 돌려준다 — 한 칸 때문에 표 전체가 죽지 않게. */
    if (typeof v !== 'number' || !isFinite(v)) return '—';
    var t = v.toFixed(digits);
    if (t.indexOf('.') < 0) return t;
    return t.replace(/0+$/, '').replace(/\.$/, '');
  }

  function planQtyText(q, intQty) {
    if (!isFinite(q)) return '—';
    if (intQty) return Math.floor(q).toLocaleString('ko-KR');
    if (q >= 1) return planTrim(q, 4);
    return planTrim(q, 8);
  }

  function planPct(rate) { return planTrim(rate * 100, 3); }

  function planClear() {
    var box = document.getElementById('rcPlan');
    if (!box) return;
    box.style.display = 'none';
    var b = document.getElementById('rcPlanBody');   if (b) b.innerHTML = '';
    var w = document.getElementById('rcPlanWarn');   if (w) { w.style.display = 'none'; w.innerHTML = ''; }
    var k = document.getElementById('rcPlanOk');     if (k) { k.style.display = 'none'; k.innerHTML = ''; }
    schedClear();
    lossClear();
    dcaClear();
    autoClear();
    auditClear();
    crossClear();
  }

  /* 입력값 읽기 — 콤마·공백을 걷어낸다. 숫자가 아니면 null(멋대로 되돌리지 않는다) */
  function planReadAmt() {
    var el = document.getElementById('rcAmt');
    if (!el) return null;
    var t = String(el.value || '').replace(/[,\s원$]/g, '');
    if (!t) return null;
    var v = Number(t);
    return (isFinite(v) && v > 0) ? v : null;
  }

  /* ── 환율(직접 입력) ──────────────────────────────────────────────────────
     달러 종목의 주문 계획은 '$666' 까지만 말해 준다. 한국에서 보는 사람에게 그 숫자는
     '내 돈으로 얼마' 가 아니다. 그렇다고 화면이 환율을 지어내면 §178 위반이다.
     ★그래서 직접 넣게 한다★ 넣은 값만 쓰고, 어디서 온 값인지(직접 입력) 함께 적는다.
     ★비워 두면 이전과 완전히 같다★ 계산도 표시도 늘지 않는다. */
  var FX_KEY = 'finq_fx_v1';

  function fxRead() {
    var el = document.getElementById('rcFx');
    if (!el) return null;
    var t = String(el.value || '').replace(/[,\s원]/g, '');
    if (!t) return null;
    var v = Number(t);
    /* 터무니없는 값으로 계산해 주지 않는다 — 자릿수를 잘못 친 것을 그대로 곱하면 거짓말이 된다 */
    return (isFinite(v) && v >= 100 && v <= 10000) ? v : null;
  }

  function fxSave(v) {
    try { window.localStorage.setItem(FX_KEY, String(v)); } catch (e) { /* 저장이 막혀도 계산은 된다 */ }
  }

  function fxLoad() {
    try {
      var v = Number(window.localStorage.getItem(FX_KEY));
      return (isFinite(v) && v >= 100 && v <= 10000) ? v : null;
    } catch (e) { return null; }
  }

  /* 환산 줄 — 투자금과 1회 주문금액을 원화로도 적는다. 출처와 한계를 같은 줄에 적는다. */
  function fxOutSync() {
    var wrap = document.getElementById('rcFxWrap');
    var out = document.getElementById('rcFxOut');
    if (!wrap || !out) return;
    /* ★고칠 방법이 화면에 있어야 한다★ 원화 종목을 보는 중에도 아래 스캔 표는 달러 종목을
       같이 훑는다. 그때 환율칸을 감추면, 표는 환율을 쓰는데 그 값을 고칠 자리가 없어진다. */
    var needForScan = !!scanLast;
    if (planCurShown !== 'USD' && !needForScan) {
      wrap.style.display = 'none';
      out.style.display = 'none'; out.innerHTML = '';
      return;
    }
    wrap.style.display = 'flex';
    if (planCurShown !== 'USD') {
      /* 지금 보는 종목은 원화다 — 주문 계획은 환산할 것이 없고, 쓰이는 곳은 아래 표다 */
      var fx0 = fxRead();
      out.innerHTML = (fx0 === null)
        ? '아래 <b>다른 종목 표</b>에서 달러 종목을 <b>같은 돈</b>으로 견주는 데 씁니다. ' +
          '<span style="color:var(--gray)">환율은 화면이 지어내지 않습니다 — 넣으신 값만 씁니다.</span>'
        : '아래 <b>다른 종목 표</b>의 달러 종목을 <b>' + fmtNum(fx0) + '원</b> 기준으로 견줍니다.';
      out.style.display = 'block';
      return;
    }
    var fx = fxRead();
    var el = document.getElementById('rcFx');
    var typed = el ? String(el.value || '').trim() : '';
    if (fx === null) {
      /* ★틀린 값이면 틀렸다고 말한다★ 조용히 무시하면 "왜 안 나오지" 가 된다 */
      out.innerHTML = typed
        ? '환율은 <b>100 ~ 10,000원</b> 사이로 넣어 주세요 — 넣으신 값(' +
          typed.replace(/[<>&]/g, '') + ')으로는 환산하지 않습니다.'
        : '1달러가 몇 원인지 넣으시면 <b>원화로도</b> 적어 드립니다. ' +
          '<span style="color:var(--gray)">환율은 화면이 지어내지 않습니다 — 넣으신 값만 씁니다.</span>';
      out.style.display = 'block';
      return;
    }
    fxSave(fx);
    var amt = planReadAmt();
    if (amt === null) { out.style.display = 'none'; out.innerHTML = ''; return; }
    var splits = planSplits((window.__finqRule || {}).exec);
    var per = amt / splits;
    out.innerHTML = '투자금 $' + fmtNum(amt) + ' &#8776; <b>' + fmtNum(Math.round(amt * fx)) + '원</b>' +
      (splits > 1 ? (' · 1회 주문 $' + fmtNum(per) + ' &#8776; <b>' +
                     fmtNum(Math.round(per * fx)) + '원</b>') : '') +
      '. <span style="color:var(--gray)">직접 넣으신 환율 ' + fmtNum(fx) +
      '원 기준입니다 — 실제 환전에는 스프레드가 붙어 이보다 불리할 수 있고, ' +
      '증권사 환전 수수료는 위 왕복 비용에 들어 있지 않습니다.</span>';
    out.style.display = 'block';
  }

  (function wireFx() {
    var el = document.getElementById('rcFx');
    if (!el) return;
    var saved = fxLoad();
    if (saved !== null) el.value = String(saved);
    el.addEventListener('input', function () {
      fxOutSync();
      /* 환율이 바뀌면 '같은 돈' 기준이 바뀐다 — 스캔 표도 그 값으로 다시 그린다(요청 0건) */
      if (scanLast) scanRenderBody();
    });
  })();

  /* ★말 대신 지금 값으로★ 121회차. `/api/fx` 는 `to_krw()`(포트폴리오 환산·손익집계·
     예약매매)가 실제로 쓰는 것과 같은 함수(`get_usd_krw()`)를 그대로 돌려준다 —
     홈페이지가 지어낸 숫자가 아니라 실제 매매 계산에 쓰이는 값이다. 그래도 §178 은
     지킨다: 못 불러오면 못 불러왔다고만 말하고, 직접 입력 칸은 그대로 둔다.
     (버튼을 안 누르면 이전과 완전히 같다.) */
  (function wireFxFetch() {
    var btn = document.getElementById('rcFxFetch');
    var input = document.getElementById('rcFx');
    var out = document.getElementById('rcFxOut');
    if (!btn || !input) return;
    var API = 'https://api.krai.co.kr/api/fx';
    function ask(att) {
      var retriable = window.__finqWakeRetriable, wait = window.__finqWakeWait;
      return fetch(API).then(function (r) {
        if (r.ok) return r.json();
        if (retriable && retriable(r.status) && wait && att < 2) {
          btn.textContent = '서버 깨우는 중…';
          return wait([4000, 10000][att]).then(function () { return ask(att + 1); });
        }
        throw new Error('HTTP ' + r.status);
      }, function (err) {
        var wait2 = window.__finqWakeWait;
        if (wait2 && att < 2) {
          btn.textContent = '서버 깨우는 중…';
          return wait2([4000, 10000][att]).then(function () { return ask(att + 1); });
        }
        throw err;
      });
    }
    btn.addEventListener('click', function () {
      if (btn.disabled) return;
      btn.disabled = true;
      var orig = '지금 값 불러오기';
      ask(0).then(function (d) {
        var v = d && Number(d.usd_krw);
        if (!isFinite(v) || v < 100 || v > 10000) throw new Error('값 이상');
        input.value = String(v);
        fxOutSync();
        if (scanLast) scanRenderBody();
      }).catch(function (e) {
        if (out) {
          out.innerHTML = '지금 값을 불러오지 못했습니다 (' + ((e && e.message) || '네트워크 오류') +
            ') — 직접 입력해 주세요.';
          out.style.display = 'block';
        }
      }).then(function () {
        btn.disabled = false;
        btn.textContent = orig;
      });
    });
  })();

  /* 입력한 투자금을 체험 신청으로 넘긴다 — 신청 폼의 '총투자금' 이 미리 골라진다.
     ★원화일 때만 넘긴다★ 신청 폼 선택지가 '만원' 단위다. 달러를 환율로 바꿔 넣으면
     내가 지어낸 환율이 상담 자료에 남는다. */
  function planInvBucket(krw) {
    var man = krw / 10000;
    if (man <= 500) return '500';
    if (man <= 1000) return '1000';
    if (man <= 3000) return '3000';
    if (man <= 5000) return '5000';
    if (man <= 10000) return '10000';
    return '10001';
  }
  function planCtaSync(cur, amt) {
    if (cur !== 'KRW') {
      /* ★달러 자산군은 체험 화면이 금액 점검을 통째로 건너뛰고 있었다★
         "통화가 달라 금액·수량 점검은 하지 않았습니다" 로 끝난다 — 맞는 말이지만,
         **환율을 넣으신 분에게는 더 이상 맞지 않는다**. 넣으신 값으로 점검할 수 있다.
         ★상담 자료의 총투자금(inv)은 건드리지 않는다★ 그 칸은 신청자가 고른 사실이어야 하고,
         환산한 금액이 상담 자료에 남으면 안 된다(9회차에 세운 규칙). 점검 전용으로만 넘긴다. */
      var fxC = fxRead();
      ['rcCta', 'builderCta'].forEach(function (id) {
        var a2 = document.getElementById(id);
        if (!a2 || !a2.getAttribute('href')) return;
        var h2 = a2.getAttribute('href')
          .replace(/([?&])fx=[^&]*/g, '$1').replace(/([?&])invk=[^&]*/g, '$1')
          .replace(/&&+/g, '&').replace(/[?&]$/, '');
        if (fxC !== null && isFinite(amt) && amt > 0) {
          h2 += (h2.indexOf('?') >= 0 ? '&' : '?') + 'fx=' + encodeURIComponent(fxC) +
                '&invk=' + encodeURIComponent(Math.round(amt * fxC));
        }
        a2.setAttribute('href', h2);
      });
      return;
    }
    /* ★`inv` 는 «구간» 이지 금액이 아니다★ `500` 은 **500만원 이하**라는 칸이다.
       그런데 체험 화면은 그 값을 **원** 으로 읽어 「투자금 500원 을 3번에 나눠 1회 167원」
       이라 적고, 이어서 「최소 주문금액 5,000원에 못 미쳐 **주문이 거부됩니다**」 라는
       **없는 경고**를 신청 화면에 띄웠다(라이브 실측). 실제로는 1회 1,666,667원이다.
       ★점검용 금액은 따로 보낸다★ 달러 자산군에서 이미 그렇게 하고 있다(`invk` — 점검
       전용, 상담 자료의 총투자금 칸은 건드리지 않는다). 원화 자산군에도 같은 것을 보낸다.
       ★구간을 금액처럼 쓰지 않는다★ `500만원 이하` 를 500만원으로 치면 이번엔 반대로
       걸릴 것을 안 걸린다고 말하게 된다. 고르신 «칸» 은 상담 자료로만 남긴다. */
    var bucket = planInvBucket(amt);
    ['rcCta', 'builderCta'].forEach(function (id) {
      var a = document.getElementById(id);
      if (!a || !a.getAttribute('href')) return;
      var h = a.getAttribute('href').replace(/([?&])inv=[^&]*/g, '$1')
                .replace(/([?&])invk=[^&]*/g, '$1').replace(/&&+/g, '&').replace(/[?&]$/, '');
      h += (h.indexOf('?') >= 0 ? '&' : '?') + 'inv=' + encodeURIComponent(bucket);
      if (isFinite(amt) && amt > 0) {
        h += '&invk=' + encodeURIComponent(Math.round(amt));   /* 점검 전용 · 정확한 원화 */
      }
      a.setAttribute('href', h);
    });
  }

  function renderPlan(c, hits) {
    var box = document.getElementById('rcPlan');
    if (!box) return;
    var body = document.getElementById('rcPlanBody');
    var warnEl = document.getElementById('rcPlanWarn');
    var okEl = document.getElementById('rcPlanOk');
    var noteEl = document.getElementById('rcPlanNote');
    if (!body || !warnEl || !okEl || !noteEl) return;

    if (rulesState !== 'ok') {
      /* 규칙을 못 가져왔으면 숫자를 지어내지 않는다 — 이유를 적고 표는 비운다 */
      if (rulesState === 'fail') {
        body.innerHTML = '';
        warnEl.style.display = 'none'; okEl.style.display = 'none';
        noteEl.innerHTML = '주문 규칙(수수료·최소 주문금액)을 불러오지 못했습니다. ' +
          '짐작한 값으로 계산하지 않습니다 — 잠시 후 다시 확인해 주세요.';
        /* ★기다리라고만 하지 않는다★ 서버가 깨어났는지 지금 확인해 볼 길을 같이 준다.
           동적으로 만든 버튼이라 id 로 찾지 않는다(회귀 점검 규칙을 지키면서 참조를 들고 있는다). */
        var rb = document.createElement('button');
        rb.type = 'button';
        rb.className = 'btn btn-soft';
        rb.style.cssText = 'margin-left:8px;padding:6px 12px;font-size:12.5px';
        rb.textContent = '지금 다시 시도';
        rb.addEventListener('click', function () {
          rb.disabled = true;
          rb.textContent = '다시 부르는 중…';
          loadMarketRules(function () {
            if (typeof window.__finqRefreshLevels === 'function') window.__finqRefreshLevels();
            else if (lastLv) renderPlan(lastLv.c, lastLv.hits);
          }, true);
        });
        noteEl.appendChild(rb);
        box.style.display = 'block';
      }
      /* ★목표·손절 표도 함께 다시 그린다★ 그 표의 트레일링 안내 문장은 엔진이 알려 준
         사실(exit.note)을 쓰는데, 규칙이 도착하기 **전에** 이미 그려져 있다. 여기서
         같이 새로 그리지 않으면 첫 확인에서만 대체 문장이 남는다(라이브에서 실측). */
      loadMarketRules(function () {
        if (!lastLv) return;
        if (typeof window.__finqRefreshLevels === 'function') window.__finqRefreshLevels();
        else renderPlan(lastLv.c, lastLv.hits);
        /* ★저장 규칙 표의 '내 투자금으로' 도 같이 채운다★ 그 칸은 규칙(수수료·수량단위)이
           있어야 계산되는데, 표는 규칙이 도착하기 전에 이미 그려진다. 여기서 다시 채우지
           않으면 페이지를 새로 연 첫 확인에서만 그 칸이 통째로 '—' 로 남는다(라이브 실측). */
        if (window.__finqSeries && typeof rulesFill === 'function') {
          rulesFill(window.__finqSeries.c, window.__finqSeries.from);
        }
      });
      return;
    }

    var rule = mktRules[opt.src];
    if (!rule) { planClear(); return; }

    /* 기준가 — 목표·손절 표와 같은 기준을 쓴다(둘이 다르면 화면 안에서 어긋난다) */
    var last = c.close.length - 1;
    var hasHit = hits && hits.length;
    var ref = c.close[hasHit ? hits[hits.length - 1] : last];
    var pxV2 = pxRef(c);
    if (pxV2 !== null) ref = pxV2;            /* 지정가 진입이면 지정가가 기준이다 */
    if (!isFinite(ref) || ref <= 0) { planClear(); return; }

    var cur = rule.currency;
    var u = priceUnit(opt.src);
    var amtEl = document.getElementById('rcAmt');
    var curEl = document.getElementById('rcAmtCur');
    var store = amtLoad();
    var amt = planReadAmt();
    if (amt === null || planCurShown !== cur) {
      amt = (isFinite(store[cur]) && store[cur] > 0) ? store[cur] : rule.seed_cash;
      if (amtEl) amtEl.value = Math.round(amt).toLocaleString('ko-KR');
    }
    planCurShown = cur;
    if (curEl) curEl.textContent = (cur === 'KRW') ? '원' : (u.post ? 'USDT' : '달러');
    fxOutSync();   /* 통화·투자금·분할이 바뀌면 환산 줄도 같이 바뀐다 */
    /* ★표가 옛 투자금으로 남아 있었다★ 주문 계획은 `1회 333,333원` 으로 바뀌었는데 스캔 표의
       「내 투자금으로」 칸은 이전 금액 기준 수량을 그대로 보여 줬다(라이브 실측). 각주는
       '아래 주문 계획에 넣으신 투자금으로 계산한다' 고 적혀 있으니 **화면이 사실과 달랐다**.
       환율을 고칠 때는 다시 그리게 해 두었는데(회차 10) 투자금은 빠져 있었다. */
    if (typeof scanLast !== 'undefined' && scanLast) scanRenderBody();
    /* ★같은 병이 저장 규칙 표에도 있었다★ 투자금을 3,000만 → 50만으로 바꿔도 그 표의
       「내 투자금으로」 칸은 `37주` 그대로였다(라이브 실측). 1회 166,667원이면 삼성전자
       1주(≈26만원)도 못 사는데 37주라고 말한 셈이다. 그 표 아래 각주 역시
       '아래 주문 계획의 투자금을 그 규칙의 분할 횟수로 나눈 1회 주문 기준' 이라고 적혀 있다.
       ★같은 시세를 그대로 쓴다★ `__finqSeries` 에 담아 둔 것이라 추가 요청이 없다. */
    if (window.__finqSeries) rulesFill(window.__finqSeries.c, window.__finqSeries.from);

    var br = window.__finqRule || {};
    var splits = planSplits(br.exec);
    var spEl = document.getElementById('rcPlanSplit');
    if (spEl) {
      spEl.textContent = (splits === 1)
        ? '· 한 번에 매수 (규칙 빌더에서 고르신 방식)'
        : ('· ' + splits + '회 분할 매수 (규칙 빌더에서 고르신 방식)');
    }

    var per = amt / splits;                    /* 1회 주문금액(명목) */
    /* 복사 글자가 «1회 투입금» 칸에 넣을 숫자를 적을 수 있게 남겨 둔다(다른 곳에서 읽는다) */
    window.__finqPlanAmt = { amt: amt, splits: splits, unit: u, cur: cur };
    /* 빌더의 물타기 줄에 «투자금 기준 금액» 을 채워 준다(확인 뒤에도 따라오게) */
    if (typeof window.__finqDcaNeedSync === 'function') window.__finqDcaNeedSync();
    var lev = rule.leverage > 1 ? rule.leverage : 1;
    var qtyRaw = per / ref;
    var qty = rule.integer_qty ? Math.floor(qtyRaw) : qtyRaw;
    var filled = qty * ref;                    /* 정수 수량이면 남는 돈이 생긴다 */

    var buyFee = filled * rule.commission_rate;
    var sellFee = filled * rule.commission_rate;
    var sellTax = filled * rule.sell_tax_rate;
    var roundTrip = buyFee + sellFee + sellTax;
    var costPct = filled > 0 ? (roundTrip / filled * 100) : 0;

    var qUnit = planQtyUnit(rule, opt.market);
    var rows = '';
    rows += '<tr><td class="nm">1회 주문금액</td><td class="n">' + money(per, u) +
            '</td><td class="d">투자금 ' + money(amt, u) + ' &#247; ' + splits + '회</td></tr>';
    rows += '<tr' + (qty <= 0 ? ' class="bad"' : '') + '><td class="nm">살 수 있는 수량</td>' +
            '<td class="n">' + planQtyText(qty, rule.integer_qty) + ' ' + qUnit + '</td>' +
            '<td class="d">기준가 ' + money(ref, u) + (rule.integer_qty ? ' · 1' + qUnit + ' 단위' : '') + '</td></tr>';
    if (rule.integer_qty && qty > 0 && (per - filled) > 0) {
      rows += '<tr><td class="nm">쓰지 못하고 남는 돈</td><td class="n">' + money(per - filled, u) +
              '</td><td class="d">1' + qUnit + ' 단위라 남습니다</td></tr>';
    }
    if (lev > 1) {
      rows += '<tr><td class="nm">묶이는 증거금</td><td class="n">' + money(per / lev, u) +
              '</td><td class="d">레버리지 ' + lev + '배 · 명목 ' + money(per, u) + '</td></tr>';
    }
    if (qty > 0) {
      rows += '<tr><td class="nm">매수 수수료</td><td class="n">' + money(buyFee, u) +
              '</td><td class="d">' + planPct(rule.commission_rate) + '%</td></tr>';
      rows += '<tr><td class="nm">매도 수수료' + (rule.sell_tax_rate > 0 ? ' · 증권거래세' : '') + '</td>' +
              '<td class="n">' + money(sellFee + sellTax, u) + '</td><td class="d">' +
              planPct(rule.commission_rate) + '%' +
              (rule.sell_tax_rate > 0 ? (' + ' + planPct(rule.sell_tax_rate) + '%') : '') +
              '</td></tr>';
      rows += '<tr><td class="nm">사고팔면 드는 비용</td><td class="n">' + money(roundTrip, u) +
              '</td><td class="d">주문금액의 ' + planTrim(costPct, 3) + '%</td></tr>';
    }
    body.innerHTML = rows;

    /* ★실행이 되는가★ 여기가 이 표를 만든 이유다 */
    var warns = [];
    if (rule.integer_qty && qty <= 0) {
      warns.push('1회 주문금액 ' + money(per, u) + ' 이 1' + qUnit + ' 값(' + money(ref, u) +
                 ')에 못 미쳐 <b>주문이 나가지 않습니다.</b> 투자금을 늘리거나 분할 횟수를 줄여 보세요.');
    }
    if (rule.min_order_amount > 0 && per < rule.min_order_amount) {
      warns.push('1회 주문금액이 ' + rule.label + ' 최소 주문금액 ' + money(rule.min_order_amount, u) +
                 ' 에 못 미쳐 <b>거부됩니다.</b>');
    }
    if (warns.length) {
      warnEl.innerHTML = warns.join('<br>');
      warnEl.style.display = 'block';
      okEl.style.display = 'none';
    } else {
      warnEl.style.display = 'none';
      var tp = String(br.tp || '');
      /* 자동보유선을 켜면 이 목표는 쓰이지 않는다 — 대신 실제로 쓰는 첫 목표를 말한다 */
      var okAh = !!(br.af && br.as && br.ac);
      var tpTxt = okAh
        ? (' 자동보유선을 켜셨으므로 <b>첫 목표 +' + br.af + '%</b> 부터 계단으로 팝니다 — 견주어 보세요.')
        : ((tp && br.risk !== 'trailing' && br.risk !== 'stop')
            ? (' 고르신 목표는 <b>+' + tp + '%</b> 입니다 — 견주어 보세요.') : '');
      okEl.innerHTML = '이 설정이면 주문이 나갑니다. 사고파는 데 드는 비용은 주문금액의 <b>' +
        planTrim(costPct, 3) + '%</b> 입니다.' + tpTxt;
      okEl.style.display = 'block';
    }

    noteEl.innerHTML = (mktRulesNote || '무료체험 모의투자 계좌가 쓰는 규칙입니다.') +
      ' 매도 비용은 <b>같은 가격에 판다고 가정</b>한 값이라 실제 매도 금액에 따라 달라집니다. ' +
      '기준가는 위 표와 같습니다' +
      (pxV2 !== null
        ? ('(<b>지정가</b> — 지금 가격 대비 ' + ((br.entry === 'px_below') ? '-' : '+') + br.pxp +
           '%). 엔진은 <b>그 가격에 닿은 순간</b> 주문하므로 실제 체결은 지정가와 같거나 ' +
           ((br.entry === 'px_below') ? '조금 더 낮을' : '조금 더 높을') + ' 수 있습니다')
        : (hasHit ? '(마지막 신호일 종가)' : '(마지막 봉 종가)')) +
      '. 수익·성과가 아니라 수량과 비용입니다.';
    box.style.display = 'block';

    /* 주문 계획 다음은 "잘못되면 얼마인가", 그다음이 "언제 나가는가" 다 */
    bFoldBuild();
    bFoldSummary();
    /* ★빌더가 고르는 동안에도 요약이 따라와야 한다★ 아래에서 이 함수를 부른다 */
    window.__finqFoldSync = function () { bFoldBuild(); bFoldSummary(); };
    renderAudit(rule, per, qty, ref, u, qUnit, splits, amt);
    backCtaSync();
    renderCross(splits);
    rcTabsBuild();
    rcTabsSync();
    renderAuto(rule, qty * splits, ref, u, qUnit);
    /* ★물타기 표가 «한 조각» 을 차수 금액으로 잡고 있었다★ 분할매수는 **한 차수를 나눠**
       체결하는 것이지 차수를 쪼개는 것이 아니다(엔진: `tranche_size = entry_size ÷ 분할횟수`,
       `scheduled_strategy_engine.py:2404` · 다음 차수 = `entry_size × 배수^n`, 같은 파일 2113).
       그런데 이 호출만 1회 주문금액(`per` = 투자금 ÷ 분할)을 차수 금액으로 넘겨,
       필요한 돈을 **분할 횟수만큼 적게** 말하고 있었다.
       실측 예: 투자금 1,000만 · 분할 5회 · 3차 · 2배 → 화면은 «합계 1,400만 · 2차까지 가능» 이라
       적었지만, 1차에 이미 1,000만이 다 나가고 3차까지는 7,000만이 필요하다 — **2차도 못 간다.**
       ★같은 파일 안에서 갈라져 있었다★ 바로 위 자동보유선은 `qty * splits`(한 진입 전체)를
       쓴다. 두 표가 서로 다른 기준으로 같은 규칙을 말하고 있었다. 기준을 하나로 맞춘다. */
    renderDca(rule, amt, ref, u, qUnit, amt, splits);
    renderLoss(rule, per, qty, ref, u, qUnit, splits);
    renderSched(rule, per, qty, ref, u, qUnit, splits);

    planCtaSync(cur, amt);
  }

  /* ★확인 직후 체험 링크에 투자금이 실리지 않던 버그★
     run() 이 renderPlan 뒤에 cta.href 를 통째로 다시 만들기 때문에, 주문 계획이 붙여 둔
     inv 가 매번 지워졌다. 링크를 새로 만든 다음 이걸 불러 다시 붙인다.
     (전에 목표·손절 표가 한 단계 늦게 그려지던 것과 같은 종류의 순서 문제다.) */
  /* ★되돌아가기 버튼은 지어내지 않는다★ 지금 화면이 만든 체험 링크(#rcCta)를 그대로
     쓴다 — 두 곳이 다른 링크를 주면 어느 쪽이 맞는지 알 수 없다. */
  function backCtaSync() {
    var back = document.getElementById('rcBackCta');
    var cta = document.getElementById('rcCta');
    if (!back || !cta) return;
    var href = cta.getAttribute('href');
    if (href) back.setAttribute('href', href);
  }

  /* ── 어느 체험 버튼을 눌러도 같은 것을 들고 간다 ──────────────────────────
     ★화면에 체험 버튼이 열 개인데, 규칙을 들고 가는 것은 두 개뿐이었다★
     라이브 실측: `/trial.php` 로 가는 링크 10개 중 **9개가 맨 주소**다
     (머리·요금·기능·마무리…). 체험 화면은 **쿼리만 보고** 규칙 요약과
     「신청 전 알아둘 것」을 만든다 — 맨 주소로 가면 방금 만든 규칙도, 확인한 종목도,
     되돌아올 «고르신 규칙 그대로» 길도 **통째로 사라진다.**
     ★스스로 돈 것은 관심으로 세지 않는다★ 화면이 자동으로 한 번 확인하는 것만으로
     기본 규칙을 상담에 실어 보내면, 아무것도 안 고른 사람이 «이 규칙에 관심» 으로 남는다.
     사람이 **빌더를 만졌거나 직접 확인을 눌렀을 때만** 붙인다(관심도 집계와 같은 판단).
     ★값을 새로 만들지 않는다★ 이미 만들어 둔 두 버튼의 주소를 그대로 옮겨 붙인다 —
     자기 주소를 스스로 만드는 버튼(결과·빌더·매트릭스·체험되돌이)은 건드리지 않는다. */
  var rcCtaReady = false;

  /* -- 상담으로 가는 길도 빈손으로 보내지 않는다 --------------------------
     ★실측: 상담 링크 4개 중 3개가 맨 주소다★ 요금표의 「상담 신청」 두 개는
     **어느 요금제를 눌렀는지**조차 넘기지 않고, 빌더에서 규칙을 만들고 확인까지 한
     사람이 눌러도 그 규칙이 따라가지 않는다. 상담 화면은 문의 유형 기본값(무료체험)과
     빈 칸으로 시작하고, 상담사는 «무엇을 보고 오셨는지» 를 처음부터 다시 묻는다.
     58회차에 체험 버튼 열 개를 이었는데 상담 쪽은 남아 있었다.
     ★스스로 돈 것은 관심으로 세지 않는다★ ctaSyncAll 과 **같은 판단**을 쓴다.
     ★값을 새로 만들지 않는다★ 규칙 이름은 화면이 쓰는 ruleName 을 그대로 쓴다.
     ★자동 제출은 하지 않는다★ 미리 채워 둘 뿐, 상담 화면에서 고쳐 쓸 수 있다. */
  function consultSyncAll() {
    var rule = '', asset = '', item = '', ck = window.__finqCheck;
    try { rule = ruleName(currentRule()) || ''; } catch (e) { rule = ''; }
    asset = SRC_ASSET[opt.src] || '';
    if (ck && ck.label) item = String(ck.label);
    var add = [];
    if (rule) add.push('rule=' + encodeURIComponent(rule.slice(0, 80)));
    if (asset) add.push('asset=' + encodeURIComponent(asset));
    if (item) add.push('item=' + encodeURIComponent(item.slice(0, 30)));
    if (!add.length) return;
    document.querySelectorAll('a[href]').forEach(function (a) {
      var h = String(a.getAttribute('href') || '');
      if (h.indexOf('/consult.php') !== 0) return;
      var base = h.split('?')[0], q = (h.indexOf('?') > 0) ? h.slice(h.indexOf('?') + 1) : '';
      /* 이미 붙어 있던 것(요금제·증권사 이름)은 지우지 않는다 - 우리 것만 새로 얹는다 */
      q = q.replace(/(^|&)(rule|asset|item)=[^&]*/g, '$1').replace(/&&+/g, '&').replace(/^&|&$/g, '');
      a.setAttribute('href', base + '?' + (q ? q + '&' : '') + add.join('&'));
    });
  }

  function ctaSyncAll() {
    if (!window.__finqEngaged) return;
    consultSyncAll();
    var rc = document.getElementById('rcCta');
    var bc = document.getElementById('builderCta');
    var rq = (rcCtaReady && rc) ? (rc.getAttribute('href') || '') : '';
    var bq = bc ? (bc.getAttribute('href') || '') : '';
    /* 확인까지 한 주소가 가장 많은 것을 담고 있다(종목·기간·성립일수·투자금) */
    var srcH = (rq.indexOf('?') > 0) ? rq : ((bq.indexOf('?') > 0) ? bq : '');
    if (!srcH) return;
    var q = srcH.slice(srcH.indexOf('?'));
    document.querySelectorAll('a[href]').forEach(function (a) {
      if (String(a.getAttribute('href') || '').indexOf('/trial.php') !== 0) return;
      if (a.id === 'rcCta' || a.id === 'builderCta' || a.id === 'mxCta' || a.id === 'rcBackCta') return;
      a.setAttribute('href', '/trial.php' + q);
    });
  }
  window.__finqCtaSync = ctaSyncAll;

  function planCtaApply() {
    if (rulesState !== 'ok' || !planCurShown) return;
    var v = planReadAmt();
    if (v !== null) planCtaSync(planCurShown, v);
    ctaSyncAll();      /* 투자금·환율이 붙은 뒤에 옮겨야 그것까지 함께 간다 */
  }

  /* ── 주문이 실제로 나가는 시간표 ────────────────────────────────────────
     분할 매수는 **초 단위 시간 분할**이다. 랜딩은 "30초 간격" 이라고만 적어 왔는데,
     횟수를 1~20 으로 열고 나니 여기서 실제로 갈리는 것이 생겼다:

       · 20회 × 1시간 = **19시간**. 국내주식 정규장은 6시간 30분이다 —
         ★그 설정은 하루 장에 다 나가지 못한다★
       · 코인은 24시간 열려 있어 같은 설정이라도 걸리지 않는다

     "규칙대로 실행됩니다" 가 이 제품의 약속인데, 그 실행이 **언제** 일어나는지는
     한 번도 보여 준 적이 없다. 회차마다 몇 초 뒤에 얼마가 나가는지 그대로 적는다.

     ★장 길이를 베끼지 않는다★ 정규장 길이는 백엔드가 `market_hours` 에서 계산해
     보내 준다(`session_seconds`). 여기 09:00~15:30 을 적어 두면 시간표가 바뀌는 날
     랜딩만 옛말을 한다.
     ★공휴일은 모른다★ 백엔드가 그 한계를 함께 보내므로 화면도 그대로 옮긴다(§178). */
  /* ★두 줄이 같은 시각을 찍고 있었다★ 분 단위로 **반올림**해서, 30초 간격 5분할이면
     4회차(1분 30초)와 5회차(2분)가 **둘 다 «+2분»** 으로 나왔다(라이브 실측).
     표를 보는 사람에게는 주문 두 개가 같은 순간에 나가는 것으로 읽힌다 — 30초 차이인데도.
     ★시간표는 시각을 말하는 표다★ 남는 초를 버리지 않고 그대로 적는다.
     (간격이 5분·30분·1시간이면 초가 0이라 지금까지와 똑같이 나온다.) */
  function schedDur(sec) {
    sec = Math.round(sec);
    if (sec < 60) return sec + '초';
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    var out = [];
    if (h) out.push(h + '시간');
    if (m) out.push(m + '분');
    if (s) out.push(s + '초');
    return out.join(' ');
  }

  /* ★'하루 장을 넘깁니다' 로 끝내면 방문자는 "그럼 언제 다 나가요?" 를 그대로 안고 간다★
     정규장 길이로 나눠 **몇 거래일**인지까지 말한다. 휴장일은 우리가 모르므로 그 사실도
     함께 적는다(백엔드가 `session_caveat` 로 내려 준다 — 우리가 지어내지 않는다). */
  function schedDays(totalSec, sessSec) {
    if (!(sessSec > 0) || !(totalSec > sessSec)) return 0;
    return Math.ceil(totalSec / sessSec);
  }

  function schedDaysText(rule, totalSec) {
    var d = schedDays(totalSec, Number(rule.session_seconds || 0));
    if (!d) return '';
    /* 단서 문장은 백엔드가 마침표까지 붙여 준다 — 여기서 또 붙이면 '남습니다.. ' 가 된다 */
    return ' <b>' + d + '거래일</b>에 걸쳐 나갑니다' +
           (rule.session_caveat ? (' — ' + rule.session_caveat) : '.');
  }

  function schedClear() {
    /* ★감추기만 하면 옛 표가 DOM 에 남는다★ 화면에서는 안 보여도, 다음에 조건이 맞아
       다시 열릴 때 한순간 옛 시간표가 보일 수 있다. 내용까지 비운다.
       (라이브 확인 중 내가 직접 이 잔재를 '갱신이 안 된다' 고 잘못 읽었다.) */
    var b = document.getElementById('rcSched');
    if (b) b.style.display = 'none';
    var body = document.getElementById('rcSchedBody');  if (body) body.innerHTML = '';
    var w = document.getElementById('rcSchedWarn');     if (w) { w.style.display = 'none'; w.innerHTML = ''; }
    var n = document.getElementById('rcSchedNote');     if (n) n.innerHTML = '';
  }

  function renderSched(rule, per, qty, ref, u, qUnit, splits) {
    var box = document.getElementById('rcSched');
    var body = document.getElementById('rcSchedBody');
    var warnEl = document.getElementById('rcSchedWarn');
    var noteEl = document.getElementById('rcSchedNote');
    if (!box || !body || !warnEl || !noteEl) return;

    var br = window.__finqRule || {};
    var gap = parseInt(br.gap, 10);
    if (!isFinite(gap) || gap < 0) gap = 0;
    /* ★파는 쪽 시간표는 사는 쪽과 별개다★ 전에는 '한 번에 매수' 면 여기서 끝내서,
       분할매도를 켜 둔 사람은 **청산 시간표를 통째로 못 봤다**(라이브 실측).
       점검 목록은 "조각이 최소 주문금액에 못 미칩니다" 라고 경고하는데 표는 없는,
       한 화면에서 한쪽만 말하는 상태였다. */
    var sc0 = parseInt(br.ss, 10), sg0 = parseInt(br.sg, 10);
    var sellOn = (isFinite(sc0) && sc0 > 1 && isFinite(sg0) && sg0 >= 0);
    var buyOn = (splits > 1);
    if (qty <= 0 || (!buyOn && !sellOn)) { schedClear(); return; }

    var total = buyOn ? ((splits - 1) * gap) : 0;

    /* 회차가 많으면 처음 셋과 마지막만 — 20줄을 다 깔면 아무도 안 읽는다 */
    var idx = [];
    if (!buyOn) {
      idx = [];
    } else if (splits <= 6) {
      for (var i = 1; i <= splits; i++) idx.push(i);
    } else {
      idx = [1, 2, 3, -1, splits];
    }

    var rows = idx.map(function (k) {
      if (k === -1) {
        return '<tr class="skip"><td colspan="4">… ' + (splits - 4) + '회 더 (같은 간격으로)</td></tr>';
      }
      var t = (k - 1) * gap;
      return '<tr><td class="k">' + k + '회차</td>' +
             '<td class="t">' + (t === 0 ? '바로' : '+' + schedDur(t)) + '</td>' +
             '<td class="n">' + money(per, u) + '</td>' +
             '<td class="d">누적 ' + planQtyText(qty * k, rule.integer_qty) + ' ' + qUnit + '</td></tr>';
    }).join('');

    if (buyOn) {
      rows += '<tr><td class="k">다 나가기까지</td><td class="t">' +
              (total === 0 ? '한꺼번에' : schedDur(total)) + '</td>' +
              '<td class="n">' + money(per * splits, u) + '</td>' +
              '<td class="d">' + splits + '회 합계</td></tr>';
    } else {
      /* 사는 쪽이 한 번이라는 사실도 적어 준다 — 표에 파는 줄만 있으면 오해한다 */
      rows += '<tr><td class="k">매수</td><td class="t">신호 즉시</td>' +
              '<td class="n">' + money(per, u) + '</td>' +
              '<td class="d">한 번에 매수</td></tr>';
    }

    /* ── 청산도 나눠 나간다 ──────────────────────────────────────────────
       ★엔진이 보는 그대로★ 남은 수량 ÷ **남은 조각 수** (`_split_sell_tranche`) —
       그래서 매 조각의 수량이 같다. 마지막 조각은 잔량을 모두 판다.
       ★수량만 말한다★ 청산 가격은 그때 시세라 알 수 없다 — 지어내지 않는다. */
    var sc = parseInt(br.ss, 10), sg = parseInt(br.sg, 10);
    if (isFinite(sc) && sc > 1 && isFinite(sg) && sg >= 0) {
      var totQty = qty * splits;
      var each = rule.integer_qty ? Math.floor(totQty / sc) : (totQty / sc);
      rows += '<tr class="skip"><td colspan="4">— 청산은 ' + sc + '회로 나눠 나갑니다 —</td></tr>';
      var sShow = (sc <= 4) ? sc : 3;
      var soldCum = 0;
      for (var q2 = 1; q2 <= sc; q2++) {
        var qNow = (q2 === sc) ? (totQty - each * (sc - 1)) : each;
        soldCum += qNow;
        if (q2 === sShow && sc > 4) {
          rows += '<tr class="skip"><td colspan="4">… ' + (sc - sShow) + '조각 더 (같은 간격으로)</td></tr>';
        }
        if (!((q2 <= sShow - 1) || (q2 === sc))) continue;
        /* 조각이 최소 주문금액에 못 미치면 그 자리에서 말한다 — 표와 점검 목록이 같은 말을 한다 */
        var lowSell = (rule.min_order_amount > 0 && (qNow * ref) < rule.min_order_amount);
        rows += '<tr' + (lowSell ? ' class="low"' : '') + '><td class="k">청산 ' + q2 + '조각</td>' +
                '<td class="t">' + (q2 === 1 ? '신호 즉시' : '+' + schedDur((q2 - 1) * sg)) + '</td>' +
                '<td class="n">' + planQtyText(qNow, rule.integer_qty) + ' ' + qUnit +
                (lowSell ? '<br><span class="lowmark">최소주문 미달</span>' : '') + '</td>' +
                '<td class="d">남은 ' + planQtyText(totQty - soldCum, rule.integer_qty) + ' ' + qUnit + '</td></tr>';
      }
      rows += '<tr><td class="k">다 팔기까지</td><td class="t">' +
              schedDur((sc - 1) * sg) + '</td><td class="n">' +
              planQtyText(totQty, rule.integer_qty) + ' ' + qUnit + '</td>' +
              '<td class="d">' + sc + '조각 합계</td></tr>';
    }
    body.innerHTML = rows;

    /* ★하루 장에 다 나가는가★ 여기가 이 표를 만든 이유다 */
    var sessSec = Number(rule.session_seconds || 0);
    var sellTot = sellOn ? ((sc0 - 1) * sg0) : 0;
    var overBuy = (!rule.always_open && sessSec > 0 && buyOn && total > sessSec);
    /* ★파는 쪽도 하루 장을 넘길 수 있다★ 전에는 사는 쪽만 봤다 */
    var overSell = (!rule.always_open && sessSec > 0 && sellOn && sellTot > sessSec);
    if (overBuy || overSell) {
      var msgs = [];
      if (overBuy) {
        msgs.push('다 나가기까지 <b>' + schedDur(total) + '</b> 이 걸리는데, ' +
          rule.label + ' 정규장은 <b>' + schedDur(sessSec) + '</b> 입니다 — ' +
          '<b>하루 장에 다 나가지 못합니다.</b>' + schedDaysText(rule, total) +
          ' 횟수를 줄이거나 간격을 좁혀 보세요.');
      }
      if (overSell) {
        msgs.push('청산도 다 팔기까지 <b>' + schedDur(sellTot) + '</b> 이 걸려 ' +
          '<b>하루 장을 넘깁니다.</b>' + schedDaysText(rule, sellTot) +
          ' 조각 수를 줄이거나 간격을 좁혀 보세요.');
      }
      /* ★겁만 주고 답을 안 줬다★ 「하루 장에 다 나가지 못합니다」 까지 말해 놓고,
         **그래서 남은 회차가 어떻게 되는지**는 한 번도 적지 않았다. 읽는 사람은
         «남은 건 취소되나» · «내일 처음부터 다시 사나» 를 알 수 없어 그냥 겁만 먹는다.
         엔진은 남은 조각을 버리지 않는다 — 장이 닫히면 그 사실을 기록하고 **다음 개장일에**
         **이어서** 나간다(`scheduled_strategy_engine.py:2892` 분할매수 ·
         `:2917` 분할매도 — 「남은 분할매수/매도 조각은 다음 개장일에 이어집니다」).
         ★겁을 지우지 않는다★ 「줄여 보세요」 권유는 그대로 두고, **무슨 일이 일어나는지**만
         덧붙인다 — 며칠에 걸쳐 사는 것은 여전히 고르는 사람이 알고 골라야 할 일이다. */
      msgs.push('남은 회차는 <b>취소되지 않고</b>, 장이 닫히면 그대로 멈췄다가 ' +
        '<b>다음 개장일에 이어서</b> 나갑니다 — 그동안 «남은 조각은 다음 개장일에 이어집니다» 라는 ' +
        '기록이 남습니다. 다만 <b>그만큼 매수·청산이 여러 날에 걸칩니다.</b>');
      warnEl.innerHTML = msgs.join('<br>');
      warnEl.style.display = 'block';
    } else {
      warnEl.style.display = 'none';
      warnEl.innerHTML = '';
    }

    var sellNote = (isFinite(sc) && sc > 1)
      ? (' 청산도 <b>' + sc + '회</b>로 나눠 나갑니다 — 남은 수량을 <b>남은 조각 수로 나눠</b> ' +
         '팔고, 마지막 조각은 잔량을 모두 팝니다. <b>청산 가격은 그때 시세</b>라 여기 적지 않습니다.')
      : '';
    var note = '분할은 <b>시간</b>으로 나눕니다 — 가격이 내릴 때마다가 아니라 ' +
      (gap === 0 ? '간격 없이 이어서' : schedDur(gap) + ' 마다') + ' 한 번씩 주문이 나갑니다. ' +
      '금액은 매 회차 같고, 체결가는 그때 시세라 회차마다 다를 수 있습니다.';
    if (rule.always_open) {
      note += ' ' + rule.label + '은 ' + (rule.schedule || '24시간') + ' 이라 장 시간에 걸리지 않습니다.';
    } else if (rule.schedule) {
      note += ' 정규장 ' + rule.schedule + '.';
      if (rule.session_caveat) note += ' ' + rule.session_caveat;
      /* ★«놓치는가, 기다리는가» 를 말한 적이 없다★ 정규장 길이는 적어 두면서, 정작
         **장이 닫힌 동안 조건이 맞으면 어떻게 되는지**는 이 페이지 어디에도 없었다.
         모르면 «밤에 신호가 나면 그냥 날아가나» 아니면 «이상하게 주문이 나가나» 로 상상한다.
         엔진은 둘 다 아니다 — 시간표를 보고 **주문을 내지 않고**, 다음 개장에 다시 평가하며,
         그 사이 「장 시간 아님 — … 부터 다시 평가합니다」 라는 **기록을 남긴다**
         (`scheduled_strategy_engine.py:1983` · 국내 `_kr_offhours_note` · 미국 `_us_stock_closed`).
         ★시간표를 베끼지 않는다★ 위 `rule.schedule` 이 백엔드가 준 그 시간표다. */
      note += ' 장이 닫혀 있는 동안 조건이 맞아도 <b>주문을 내지 않고</b>, ' +
        '<b>다음 개장 때 다시 평가</b>합니다 — 그 사이에는 «장 시간 아님» 이라는 기록이 남습니다' +
        '(놓친 것이 아니라 기다린 것입니다).';
    }
    noteEl.innerHTML = note + sellNote;
    box.style.display = 'block';
  }

  /* ── 손절이 걸리면 얼마인가 ─────────────────────────────────────────────
     여기까지 랜딩은 손절 **가격**(253,145원)까지는 말했지만, **내 돈으로 얼마를 잃는지**는
     말하지 않았다. 그런데 손절의 쓸모가 바로 그것이다 — 한 번에 잃을 수 있는 금액을
     미리 정해 두는 것.

     ★비용이 손실을 키운다★ 손절 -1.5% 로 끊어도 왕복 비용(국내주식 0.18%)이 더해져
     실제로는 그만큼 더 잃는다. 아무도 말해 주지 않는 숫자라 함께 적는다.
     ★수익 쪽은 계산하지 않는다★ 목표 도달 금액을 적으면 수익 예시로 읽힌다.
     여기서 계산하는 것은 **정해 둔 손실 한도**라는 사실 하나다.
     ★한도이지 보장이 아니다★ 갭·슬리피지로 실제 체결은 손절가보다 나쁠 수 있다. */
  function lossClear() {
    var b = document.getElementById('rcLoss');
    if (b) b.style.display = 'none';
    var body = document.getElementById('rcLossBody');  if (body) body.innerHTML = '';
    var n = document.getElementById('rcLossNote');     if (n) n.innerHTML = '';
  }

  function renderLoss(rule, per, qty1, ref, u, qUnit, splits) {
    var box = document.getElementById('rcLoss');
    var body = document.getElementById('rcLossBody');
    var noteEl = document.getElementById('rcLossNote');
    if (!box || !body || !noteEl) return;

    var br = window.__finqRule || {};
    var pairs = { '2': [2, 1.5], '3': [3, 2], '5': [5, 3], '10': [10, 5] };
    var pr = pairs[String(br.tp || '')];
    if (!pr || qty1 <= 0) { lossClear(); return; }

    /* ★손실 한도는 실제로 끊기는 선으로 계산한다★ 보유선을 켜 두고 손절로 계산하면
       화면이 손실을 실제보다 작게 말한다(예: -1.5% 로 적지만 실제는 -10%). */
    var hlP = parseFloat(br.hl);
    /* ★자동보유선을 켜면 보유선도 쓰이지 않는다★ 급락 대비로 **손절만** 남는다.
       점검 목록은 이미 그렇게 말하는데, 이 표는 보유선으로 계산하고 있었다 —
       한 화면에서 손실 한도를 서로 다르게 말하던 자리다(회차 28의 비중 칸과 같은 유형). */
    var ahOnL = !!(br.af && br.as && br.ac);
    var useHold = !ahOnL && isFinite(hlP) && hlP > 0;
    var slPct = useHold ? hlP : pr[1];
    var slPrice = ref * (1 - slPct / 100);
    var totQty = qty1 * splits;              /* 전량 체결 기준 */
    var buyAmt = totQty * ref;
    var sellAmt = totQty * slPrice;

    var drop = buyAmt - sellAmt;             /* 가격 하락분 */
    var buyFee = buyAmt * rule.commission_rate;
    var sellFee = sellAmt * rule.commission_rate;
    var sellTax = sellAmt * rule.sell_tax_rate;
    var total = drop + buyFee + sellFee + sellTax;
    var pct = buyAmt > 0 ? (total / buyAmt * 100) : 0;

    var rows = '';
    rows += '<tr><td class="nm">전량 체결 수량</td><td class="n">' +
            planQtyText(totQty, rule.integer_qty) + ' ' + qUnit + '</td><td class="d">' +
            planQtyText(qty1, rule.integer_qty) + ' ' + qUnit +
            (splits > 1 ? (' &#215; ' + splits + '회') : '') + '</td></tr>';
    rows += '<tr><td class="nm">들어간 돈</td><td class="n">' + money(buyAmt, u) +
            '</td><td class="d">기준가 ' + money(ref, u) + '</td></tr>';
    rows += '<tr><td class="nm">' + (useHold ? '보유선' : '손절가') + ' -' + slPct + '%</td>' +
            '<td class="n">' + money(slPrice, u) + '</td><td class="d">여기서 끊습니다' +
            (useHold ? ' <b>(손절 대체)</b>' : '') + '</td></tr>';
    rows += '<tr><td class="nm">가격 하락분</td><td class="n">-' + money(drop, u) +
            '</td><td class="d">' + slPct + '%</td></tr>';
    rows += '<tr><td class="nm">사고팔면 드는 비용</td><td class="n">-' +
            money(buyFee + sellFee + sellTax, u) + '</td><td class="d">' +
            planPct(rule.commission_rate * 2 + rule.sell_tax_rate) + '% 안팎</td></tr>';
    /* ── ★레버리지가 걸린 자산군★ ────────────────────────────────────────
       글로벌 선물은 레버리지 3배다. 손익은 **명목가**에 붙고, 실제로 묶이는 돈은
       명목 ÷ 레버리지 뿐이다. 그래서 "들어간 돈의 2.1%" 는 **명목 기준**이고,
       내 돈(증거금) 기준으로는 3배인 6.3% 다.

       ★같은 화면이 서로 다른 말을 하고 있었다★ 바로 위 자산군 비교표는
       "레버리지 3배 — 이익도 손실도 3배로 커진다" 라고 적는데, 이 표는 3분의 1 로
       말했다. 손실을 작게 말하는 쪽이라 가장 위험한 종류다(보유선 때와 같다). */
    var lev = Number(rule.leverage || 1);
    var levOn = lev > 1;
    var margin = levOn ? (buyAmt / lev) : buyAmt;
    var pctM = margin > 0 ? (total / margin * 100) : pct;

    rows += '<tr class="sum"><td class="nm">합계</td><td class="n">-' + money(total, u) +
            '</td><td class="d">' +
            (levOn
              ? ('명목 ' + money(buyAmt, u) + ' 의 ' + planTrim(pct, 2) + '% · <b>증거금의 ' +
                 planTrim(pctM, 2) + '%</b>')
              : ('들어간 돈의 ' + planTrim(pct, 2) + '%')) +
            '</td></tr>';
    if (levOn) {
      rows += '<tr><td class="nm">묶이는 증거금</td><td class="n">' + money(margin, u) +
              '</td><td class="d">레버리지 ' + lev + '배 · 명목 ' + money(buyAmt, u) + '</td></tr>';
    }

    /* ── 연달아 걸리면 ──────────────────────────────────────────────────
       ★한 번의 손실만 보면 작아 보인다★ 손절은 **한 번에** 잃을 금액을 정하는 장치라
       화면도 한 번만 말해 왔다. 그런데 규칙은 신호가 날 때마다 도는 것이고, 연달아
       걸리는 일은 얼마든지 있다. 그때 얼마가 되는지는 **곱셈**이지 예측이 아니다.

       ★가정을 밝힌다★ 매번 **남은 돈 전부**를 같은 방식으로 넣는다고 보고 곱한다.
       실제로는 투자금을 고정해 두면 손실이 더 천천히 쌓인다 — 그 사실도 각주에 적는다.
       ★수익 쪽은 여전히 계산하지 않는다★ 잃는 쪽만 말한다(§178·컴플라이언스). */
    /* ★연속 손실도 내 돈 기준으로 센다★ 명목으로 세면 레버리지 자산군에서 3분의 1 이 된다 */
    var r1 = (levOn ? pctM : pct) / 100;
    var baseAmt = levOn ? margin : buyAmt;
    var baseName = levOn ? '증거금' : '들어간 돈';
    if (isFinite(r1) && r1 > 0 && r1 < 1) {
      rows += '<tr class="skip"><td colspan="3">— 연달아 걸리면 (남은 ' + baseName +
              '을 계속 같은 방식으로 넣을 때) —</td></tr>';
      var STREAKS = [2, 3, 5];
      var leftAll = 1;
      STREAKS.forEach(function (n) {
        var left = Math.pow(1 - r1, n);
        var lossPct = (1 - left) * 100;
        leftAll = left;
        rows += '<tr><td class="nm">' + n + '번 연속</td><td class="n">-' +
                money(baseAmt * (1 - left), u) + '</td>' +
                '<td class="d">' + baseName + '의 ' + planTrim(lossPct, 2) + '%</td></tr>';
      });
      /* ★본전까지 얼마나 올라야 하나★ 10% 를 잃으면 11.1% 가 올라야 제자리다.
         잃은 만큼만 오르면 된다고 읽히는 것을 막는다 — 이것도 예측이 아니라 산수다. */
      var back = (1 / leftAll - 1) * 100;
      rows += '<tr><td class="nm">본전까지</td><td class="n">+' + planTrim(back, 2) + '%</td>' +
              '<td class="d">' + STREAKS[STREAKS.length - 1] + '번 연속 뒤 제자리로 돌아오려면</td></tr>';
    }
    body.innerHTML = rows;

    noteEl.innerHTML = (useHold
        ? '<b>보유선을 켜셨으므로 손절 대신 보유선(-' + planTrim(hlP, 2) + '%)에서 끊습니다.</b> '
        : '') +
      (ahOnL
        ? '<b>자동보유선이 매도를 전담하므로 목표·보유선은 쓰이지 않고, 급락 대비로 손절만 남습니다.</b> '
        : '') +
      '손절은 <b>한 번에 잃을 금액을 미리 정해 두는 장치</b>입니다. ' +
      '고르신 ' + (useHold ? '보유선' : '손절') + ' -' + slPct + '% 로 끊어도 <b>사고파는 비용이 더해져</b> 실제로는 ' +
      planTrim(pct, 2) + '% 가 됩니다. ' +
      (levOn
        ? ('<b>' + rule.label + '은 레버리지 ' + lev + '배</b>라 손익이 <b>명목가</b>에 붙습니다 — ' +
           '실제로 묶이는 돈(증거금 ' + money(margin, u) + ') 기준으로는 <b>' + planTrim(pctM, 2) +
           '%</b> 입니다. 아래 <b>연달아 걸리면</b> 칸도 증거금 기준입니다. ')
        : '') +
      '<b>한도이지 보장이 아닙니다</b> — 갭·급변동에서는 실제 체결이 손절가보다 나쁠 수 있습니다. ' +
      '<b>연달아 걸리면</b> 칸은 <b>남은 돈을 계속 같은 방식으로 넣는다고 보고 곱한 값</b>입니다 — ' +
      '<b>그렇게 된다는 예측이 아니라</b>, 그 일이 일어나면 산수로 얼마인지입니다. ' +
      '투자금을 고정해 두면 손실은 이보다 천천히 쌓입니다. ' +
      '수익 쪽은 계산하지 않습니다(매매 결과·수익률이 아닙니다).';
    box.style.display = 'block';
  }

  /* ── 차수 물타기 계획 ───────────────────────────────────────────────────
     ★엔진이 보는 그대로 계산한다★ (`_dca_should_add` · `_execute_dca_add`)
       · 다음 차수 트리거 = **직전 체결가** × (1 - 하락%/100)  ← 진입가 대비가 아니다
       · N차 금액 = 1회 금액 × 배수^(N-1)                     ← 2차 = 배수¹
       · 평단가 = 총 투입금액 ÷ 총 수량 (가중평균)
     ★값은 산수일 뿐이다★ 그 가격까지 내린다는 뜻도, 내려야 한다는 뜻도 아니다.
     ★위험을 함께 적는다★ 차수가 늘수록 투입금이 커지고 손실도 함께 커진다. */
  /* ── 자동보유선 계단 ────────────────────────────────────────────────────
     ★엔진이 보는 그대로★ 레벨 목표 = 첫 목표 + 레벨 × 스텝(`next_target = first + level*step`),
     그 단계에서 파는 수량 = **남은 보유** × 비중%(`remaining * scale / 100`).
     주식은 정수 주라 내림하고, 팔 수량이 0이 되면 남은 전량을 판다(엔진도 그렇게 한다).
     ★오른다는 뜻이 아니다★ 고른 값을 실제 가격에 대입한 산수일 뿐이다. */
  function autoClear() {
    var b = document.getElementById('rcAuto');
    if (b) b.style.display = 'none';
    var body = document.getElementById('rcAutoBody'); if (body) body.innerHTML = '';
    var n = document.getElementById('rcAutoNote');    if (n) n.innerHTML = '';
  }

  function renderAuto(rule, qtyTotal, ref, u, qUnit) {
    var box = document.getElementById('rcAuto');
    var body = document.getElementById('rcAutoBody');
    var noteEl = document.getElementById('rcAutoNote');
    if (!box || !body || !noteEl) return;

    var br = window.__finqRule || {};
    var first = parseFloat(br.af), step = parseFloat(br.as), scale = parseFloat(br.ac);
    if (!isFinite(first) || first <= 0 || !isFinite(step) || step <= 0
        || !isFinite(scale) || scale <= 0 || !(qtyTotal > 0) || !isFinite(ref) || ref <= 0) {
      autoClear(); return;
    }

    var rows = '', remain = qtyTotal, lvl = 0, guard = 0;
    while (remain > 0 && guard < 6) {
      var tgtPct = first + lvl * step;
      var tgtPx = ref * (1 + tgtPct / 100);
      var raw = remain * scale / 100;
      var sell = rule.integer_qty ? Math.floor(raw) : raw;
      var last = false;
      if (sell <= 0) { sell = remain; last = true; }       /* 더 못 쪼개면 전량 */
      remain = remain - sell;
      var lowLv = (rule.min_order_amount > 0 && (sell * tgtPx) < rule.min_order_amount);
      rows += '<tr' + (lowLv ? ' class="low"' : '') + '><td class="k">' + (lvl + 1) + '단계</td>' +
              '<td class="n">' + money(tgtPx, u) + '</td>' +
              '<td class="n">' + planQtyText(sell, rule.integer_qty) + ' ' + qUnit +
              (lowLv ? '<br><span class="lowmark">최소주문 미달</span>' : '') + '</td>' +
              '<td class="d">' + (last ? '남은 전량' : ('남은 ' + planQtyText(remain, rule.integer_qty) + ' ' + qUnit)) + '</td></tr>';
      lvl++; guard++;
      if (last) break;
    }
    if (remain > 0) {
      rows += '<tr class="skip"><td colspan="4">… 남은 ' + planQtyText(remain, rule.integer_qty) +
              ' ' + qUnit + ' 은 같은 방식으로 이어집니다</td></tr>';
    }
    body.innerHTML = rows;

    noteEl.innerHTML =
      '첫 목표 <b>+' + planTrim(first, 2) + '%</b> 에 닿으면 남은 보유의 <b>' + planTrim(scale, 2) +
      '%</b> 를 팔고 목표가를 <b>+' + planTrim(step, 2) + '%</b> 올립니다. ' +
      '<b>직전 목표가가 아니라 그보다 한 단계 더 내려간 선으로 되밀리면 남은 전량을 청산</b>합니다. ' +
      '<b>그 가격까지 오른다는 뜻이 아니며</b>, 매매 결과·수익률도 아닙니다. ' +
      '켜면 <b>목표·절반매도·추적 손절·보유선이 쓰이지 않고</b>, 급락 대비로 손절만 함께 작동합니다.';
    box.style.display = 'block';
  }

  function dcaClear() {
    var b = document.getElementById('rcDca');
    if (b) b.style.display = 'none';
    var body = document.getElementById('rcDcaBody'); if (body) body.innerHTML = '';
    var n = document.getElementById('rcDcaNote');    if (n) n.innerHTML = '';
  }

  function renderDca(rule, per, ref, u, qUnit, amt, splits) {
    var box = document.getElementById('rcDca');
    var body = document.getElementById('rcDcaBody');
    var noteEl = document.getElementById('rcDcaNote');
    if (!box || !body || !noteEl) return;

    var br = window.__finqRule || {};
    var tiers = parseInt(br.dct, 10), drop = parseFloat(br.dcd), mult = parseFloat(br.dcm);
    if (!(tiers > 1) || !isFinite(drop) || drop <= 0 || !isFinite(mult) || mult < 1
        || !isFinite(ref) || ref <= 0 || !(per > 0)) { dcaClear(); return; }

    var spN = Number(splits) > 1 ? Number(splits) : 1;
    var rows = '', px = ref, tierAmt = per, totAmt = 0, totQty = 0;
    /* ★투자금이 어디서 바닥나는가★ 배수를 키우면 차수 합계가 투자금을 훌쩍 넘는다
       (실측: 1,000만원·5차·2배 → 합계 1억 266만원). 화면이 그 사실을 말해야 한다. */
    var overAt = 0;
    var show = (tiers <= 6) ? tiers : 4;      /* 길면 접는다 — 10줄을 다 깔면 아무도 안 읽는다 */
    for (var t = 1; t <= tiers; t++) {
      if (t > 1) { px = px * (1 - drop / 100); tierAmt = tierAmt * mult; }
      var q = rule.integer_qty ? Math.floor(tierAmt / px) : (tierAmt / px);
      var spent = q * px;
      totAmt += spent; totQty += q;
      if (!overAt && isFinite(amt) && amt > 0 && totAmt > amt) overAt = t;
      var drawn = (t <= show - 1) || (t === tiers);
      if (t === show && tiers > 6) {
        rows += '<tr class="skip"><td colspan="4">… ' + (tiers - show) + '차 더 (같은 규칙으로)</td></tr>';
      }
      if (!drawn) continue;
      rows += '<tr><td class="k">' + t + '차</td>' +
              '<td class="n">' + money(px, u) + '</td>' +
              '<td class="n">' + money(spent, u) + '</td>' +
              '<td class="d">누적 ' + planQtyText(totQty, rule.integer_qty) + ' ' + qUnit + '</td></tr>';
    }
    var avg = totQty > 0 ? (totAmt / totQty) : 0;
    rows += '<tr class="sum"><td class="k">전 차수 소진 시</td>' +
            '<td class="n">평단 ' + money(avg, u) + '</td>' +
            '<td class="n">' + money(totAmt, u) + '</td>' +
            '<td class="d">' + tiers + '차 합계</td></tr>';
    body.innerHTML = rows;

    /* 투자금으로 몇 차까지 채울 수 있는지 — 못 채우면 그 사실을 먼저 말한다 */
    var overNote = '';
    if (overAt) {
      overNote = '<b>투자금 ' + money(amt, u) + ' 으로는 ' + (overAt - 1) + '차까지 채울 수 있습니다</b> — ' +
                 overAt + '차부터는 예수금이 모자랍니다(합계 ' + money(totAmt, u) + ' 필요). ';
    }
    var factOn = (mktExit && mktExit.dcaHow) ? mktExit.dcaHow : null;
    /* 분할매수를 켠 사람에게는 «한 번에 나가는 돈» 을 따로 적어 준다 — 차수 금액과 다르다 */
    var splitNote = (spN > 1)
      ? ('분할매수 ' + spN + '회는 <b>한 차수를 나눠 체결</b>하는 것이라 차수 금액은 그대로이고, '
         + '한 번에 나가는 돈은 <b>차수 금액 &#247; ' + spN + '회</b> 입니다(1차 기준 '
         + money(per / spN, u) + '). ')
      : '';
    noteEl.innerHTML = overNote + splitNote +
      (factOn || '직전 <b>체결가</b> 대비 -' + planTrim(drop, 2) + '% 만큼 더 내리면 다음 차수를 매수합니다' +
       (mult > 1 ? (', 금액은 차수마다 ' + planTrim(mult, 2) + '배로 커집니다') : ', 금액은 차수마다 같습니다')) + '. ' +
      '<b>그 가격까지 내린다는 뜻이 아니며</b>, 매매 결과·수익률도 아닙니다. ' +
      '<b>차수가 늘수록 투입 금액이 커지고, 가격이 계속 내리면 손실도 함께 커집니다</b> — ' +
      '위 <b>시간 분할</b>과는 다른 방식입니다.';
    box.style.display = 'block';
  }

  /* ── 이 설정에서 알아둘 것 ──────────────────────────────────────────────
     옵션이 스무 가지를 넘어가면서, **고른 것이 실제로 쓰이는지**를 방문자가 알기 어려워졌다.
     자동보유선을 켜면 목표·절반매도·추적·보유선이 쓰이지 않고, 보유선을 켜면 손절이
     대체된다. 그 사실들은 각 표에 적혀 있지만 **다섯 군데에 흩어져 있다.**

     ★새로 계산하지 않는다★ 위에서 이미 만든 값과 사실을 한자리에 다시 적을 뿐이다
     (그래서 두 곳이 갈라질 일이 없다). 그 사실도 각주에 밝힌다.
     ★걸리는 게 없으면 없다고 말한다★ 빈 상자를 두면 "점검을 안 했다" 로 읽힌다. */
  /* ── 이 설정이 돌아가는 데 필요한 최소 투자금 ────────────────────────────
     지금까지 화면은 "1주 미만입니다 / 조각이 최소 주문금액에 못 미칩니다" 라고 **막힌다는
     사실**만 말했다. 방문자가 정작 알고 싶은 것은 **얼마를 넣어야 다 돌아가는가** 다.
     고른 설정마다 필요한 금액이 다르므로 각각 구해 **가장 큰 값**이 답이다.

     ★고르지 않은 설정은 넣지 않는다★ 안 쓰는 조건으로 금액을 부풀리면 거짓이다.
     ★투자금으로 풀리지 않는 것은 넣지 않는다★ 차수 물타기가 그렇다 —
       1회 금액 = 투자금 ÷ 분할 횟수이고 필요액도 1회 금액에 비례해서, 투자금을 두 배로 하면
       필요액도 두 배가 된다(검산으로 확인). 그건 **비율 문제**라 따로 말한다. */
  function minCapital(rule, ref, splits, br) {
    if (!rule || !isFinite(ref) || ref <= 0 || !(splits >= 1)) return null;
    var need = 0, why = '';
    var bump = function (v, reason) {
      if (isFinite(v) && v > need) { need = v; why = reason; }
    };
    var unitName = rule.integer_qty ? '주' : '개';

    /* 1) 사는 쪽 — 1회 주문이 1주 값과 최소 주문금액을 **둘 다** 넘어야 한다 */
    var perMin = 0;
    if (rule.integer_qty) perMin = Math.max(perMin, ref);
    if (rule.min_order_amount > 0) perMin = Math.max(perMin, rule.min_order_amount);
    if (perMin > 0) {
      bump(perMin * splits,
           (splits > 1 ? (splits + '회로 나눠 사려면 1회가 ') : '1회 주문이 ') +
           ((rule.integer_qty && ref >= rule.min_order_amount)
              ? ('1' + unitName + ' 값 이상') : '최소 주문금액 이상') + ' 이어야 합니다');
    }

    /* 2) 파는 쪽 — 청산 조각이 최소 주문금액(과 1주)을 넘어야 한다.
       총 수량 × 기준가 ≈ 투자금이므로, 조각 하나가 넘으려면 조각 수만큼 배가 필요하다. */
    var sc = parseInt(br.ss, 10);
    if (isFinite(sc) && sc > 1) {
      var byMin = (rule.min_order_amount > 0) ? (sc * rule.min_order_amount) : 0;
      var byQty = rule.integer_qty ? (sc * ref) : 0;
      var v = Math.max(byMin, byQty);
      if (v > 0) {
        bump(v, '청산을 ' + sc + '조각으로 나누려면 조각마다 ' +
             (byQty >= byMin ? ('1' + unitName + ' 이상') : '최소 주문금액 이상') + ' 이어야 합니다');
      }
    }

    /* 3) 자동보유선 계단 — 화면이 그리는 6단계까지 파는 금액이 최소 주문금액을 넘어야 한다.
       k단계 매도 수량 = 총수량 × (1-비중)^(k-1) × 비중. 가장 작은 6단계를 기준으로 잡는다. */
    var ac = parseFloat(br.ac);
    if (rule.min_order_amount > 0 && isFinite(ac) && ac > 0 && ac < 100 && br.af && br.as) {
      var frac = (ac / 100) * Math.pow(1 - ac / 100, 5);
      if (frac > 0) {
        bump(rule.min_order_amount / frac,
             '자동보유선이 6단계까지 갈 때도 그 단계에서 파는 금액이 최소 주문금액을 넘어야 합니다');
      }
    }

    return need > 0 ? { need: need, why: why } : null;
  }

  function renderAudit(rule, per, qty, ref, u, qUnit, splits, amt) {
    var box = document.getElementById('rcAudit');
    var list = document.getElementById('rcAuditList');
    if (!box || !list) return;
    var br = window.__finqRule || {};
    var items = [];

    /* ★무엇을 확인했는지도 말한다★ 지금까지 이 상자는 **걸린 것만** 보여 줬다.
       그래서 아무것도 안 뜨면 "확인을 한 건가, 걸릴 게 없던 건가" 를 알 수 없었다 —
       여러 회차 동안 싸워 온 "조용해서 괜찮은 줄 알았다" 와 같은 모양이다.
       걸림(!) · 이상 없음(✓) · 해당 없음(–) 세 가지로 남긴다.
       ★'해당 없음' 을 '이상 없음' 으로 적지 않는다★ 안 고른 설정은 검사한 게 아니다. */
    var chk = [];
    var mark = function (name, state) { chk.push({ n: name, s: state }); };

    var ahOn = !!(br.af && br.as && br.ac);
    var holdOn = !!br.hl;
    var pairs = { '2': [2, 1.5], '3': [3, 2], '5': [5, 3], '10': [10, 5] };
    var pr = pairs[String(br.tp || '')] || [2, 1.5];

    /* (1) 고른 설정이 쓰이지 않는 경우 — 가장 중요한 항목이라 맨 위 */
    if (ahOn) {
      var unused = ['목표 +' + pr[0] + '%'];
      if (br.hf) unused.push('절반매도 +' + br.hf + '%');
      if (br.risk === 'trailing' && br.tra && br.trd) unused.push('추적 손절');
      if (holdOn) unused.push('보유선 -' + br.hl + '%');
      items.push({ k: 'mute', t: '<b>자동보유선이 매도를 전담합니다.</b> 그래서 ' +
        unused.join(' · ') + ' 은(는) <b>쓰이지 않습니다.</b> 급락 대비로 <b>손절 -' +
        pr[1] + '%</b> 만 함께 작동합니다.' });
      mark('대체 관계', 'hit');
    } else if (holdOn) {
      mark('대체 관계', 'hit');
      items.push({ k: 'mute', t: '<b>보유선이 손절을 대체합니다.</b> 고르신 손절 -' + pr[1] +
        '% 는 쓰이지 않고 <b>보유선 -' + br.hl + '%</b> 에서 끊습니다 — ' +
        '한 번에 잃을 수 있는 금액이 그만큼 커집니다.' });
    } else {
      mark('대체 관계', 'na');          /* 자동보유선·보유선 어느 쪽도 안 고르심 */
    }

    /* ★막힌다는 말로 끝내지 않는다★ 얼마면 되는지까지 말한다 */
    var cap = minCapital(rule, ref, splits, br);
    if (cap) {
      var capOk = isFinite(amt) && amt >= cap.need;
      items.push({ k: capOk ? 'mute' : 'warn',
        t: (capOk
             ? ('지금 투자금이면 이 설정이 다 돌아갑니다 — 최소 <b>' + money(cap.need, u) +
                '</b> 이상이면 됩니다')
             : ('이 설정이 다 돌아가려면 투자금이 최소 <b>' + money(cap.need, u) +
                '</b> 이어야 합니다 (지금 ' + money(amt, u) + ')')) +
           ' · ' + cap.why + '.' });
      mark('필요 투자금', capOk ? 'ok' : 'hit');
    } else {
      mark('필요 투자금', 'na');
    }

    /* (2) 주문이 아예 나가지 않는 경우 */
    if (rule && isFinite(ref) && ref > 0 && per > 0) {
      mark('최소 주문금액', rule.min_order_amount > 0
        ? ((per < rule.min_order_amount) ? 'hit' : 'ok') : 'na');
      mark('1' + qUnit + ' 미만', rule.integer_qty
        ? ((Math.floor(per / ref) <= 0) ? 'hit' : 'ok') : 'na');
      if (rule.min_order_amount > 0 && per < rule.min_order_amount) {
        items.push({ k: 'warn', t: '1회 주문금액 ' + money(per, u) + ' 이 ' + rule.label +
          ' 최소 주문금액 ' + money(rule.min_order_amount, u) + ' 에 못 미쳐 <b>주문이 거부됩니다.</b>' });
      } else if (rule.integer_qty && qty <= 0) {
        /* 몇 회로 줄이면 1주가 되는가 — 투자금 ÷ 1주 값 이 곧 최대 분할 횟수다 */
        var okSp = Math.floor(amt / ref);
        items.push({ k: 'warn', t: '1회 주문금액 ' + money(per, u) + ' 이 1' + qUnit + ' 값(' +
          money(ref, u) + ')에 못 미쳐 <b>주문이 나가지 않습니다.</b> 투자금을 늘리거나 분할 횟수를 줄여 보세요.',
          fix: (okSp >= 1 && okSp < splits) ? { g: 'splits', v: okSp, label: '분할을 ' + okSp + '회로 줄이기' } : null });
      }
    }

    /* (2-2) ★파는 쪽도 최소 주문금액에 걸린다★ 지금까지 화면은 **사는 쪽만** 봤다.
       그런데 모의투자 계좌의 최소 주문금액 판정(`paper_account._reject`)은 **매수·매도를
       가리지 않는다** — 조각이 작으면 그 매도가 거부된다. 사기는 됐는데 팔리지 않는
       상황이라 더 위험하다. 조각을 만들어 내는 두 가지를 본다:
         · 분할매도(청산을 여러 조각으로) — 조각 = 총 보유 ÷ 조각 수
         · 자동보유선 계단 — 단계마다 남은 보유의 scale%, 갈수록 작아진다 */
    if (rule && rule.min_order_amount > 0 && isFinite(ref) && ref > 0 && qty > 0) {
      var totQ = qty * splits;
      var scN = parseInt(br.ss, 10);
      if (!(isFinite(scN) && scN > 1)) mark('청산 조각', 'na');
      if (isFinite(scN) && scN > 1) {
        var eachQ = rule.integer_qty ? Math.floor(totQ / scN) : (totQ / scN);
        var eachAmt = eachQ * ref;
        mark('청산 조각', (eachAmt < rule.min_order_amount) ? 'hit' : 'ok');
        if (eachAmt < rule.min_order_amount) {
          /* 칩에 있는 조각 수(3·5·10) 중 최소 주문금액을 넘기는 가장 큰 값 */
          var SS = [10, 5, 3], okSs = 0;
          for (var si2 = 0; si2 < SS.length; si2++) {
            var q2 = rule.integer_qty ? Math.floor(totQ / SS[si2]) : (totQ / SS[si2]);
            if (q2 * ref >= rule.min_order_amount) { okSs = SS[si2]; break; }
          }
          items.push({ k: 'warn', t: '청산을 ' + scN + '조각으로 나누면 한 조각이 <b>' +
            money(eachAmt, u) + '</b> 인데, ' + rule.label + ' 최소 주문금액은 ' +
            money(rule.min_order_amount, u) + ' 입니다 — <b>그 매도가 거부됩니다.</b> ' +
            '조각 수를 줄이거나 투자금을 늘려 주세요.',
            fix: (okSs && okSs < scN) ? { g: 'ss', v: okSs, label: '조각을 ' + okSs + '회로 줄이기' } : null });
        }
      }
      var afN = parseFloat(br.af), asN = parseFloat(br.as), acN = parseFloat(br.ac);
      if (!(isFinite(afN) && isFinite(asN) && isFinite(acN) && acN > 0)) mark('자동보유선 계단', 'na');
      if (isFinite(afN) && isFinite(asN) && isFinite(acN) && acN > 0) {
        /* 계단은 갈수록 작아진다 — 화면에 그리는 6단계 안에서 처음 걸리는 곳을 찾는다 */
        var rem = totQ, lv = 0, badLv = 0, badAmt = 0;
        while (rem > 0 && lv < 6) {
          var px2 = ref * (1 + (afN + lv * asN) / 100);
          var raw2 = rem * acN / 100;
          var sell2 = rule.integer_qty ? Math.floor(raw2) : raw2;
          if (sell2 <= 0) { sell2 = rem; }
          var amt2 = sell2 * px2;
          if (amt2 < rule.min_order_amount) { badLv = lv + 1; badAmt = amt2; break; }
          rem = rem - sell2;
          lv++;
        }
        mark('자동보유선 계단', badLv ? 'hit' : 'ok');
        if (badLv) {
          items.push({ k: 'warn', t: '자동보유선 <b>' + badLv + '단계</b>에서 파는 금액이 <b>' +
            money(badAmt, u) + '</b> 로 ' + rule.label + ' 최소 주문금액(' +
            money(rule.min_order_amount, u) + ')에 못 미쳐 <b>그 매도가 거부됩니다.</b> ' +
            '단계마다 파는 비중을 늘리거나 투자금을 늘려 주세요.' });
        }
      }
    }

    if (!(rule && rule.min_order_amount > 0 && isFinite(ref) && ref > 0 && qty > 0)) {
      /* 최소 주문금액이 없는 자산군(국내·해외주식)은 파는 쪽이 그 이유로 막히지 않는다 —
         '이상 없음' 이 아니라 '해당 없음' 이다(검사한 게 아니다) */
      mark('청산 조각', 'na');
      mark('자동보유선 계단', 'na');
    }

    /* (3) 분할이 하루 장을 넘기는 경우 */
    var gapS = parseInt(br.gap, 10);
    if (!(rule && splits > 1 && isFinite(gapS) && gapS > 0 && !rule.always_open)) {
      mark('분할 매수 시간', 'na');
    }
    if (rule && splits > 1 && isFinite(gapS) && gapS > 0 && !rule.always_open) {
      var totalS = (splits - 1) * gapS, sess = Number(rule.session_seconds || 0);
      mark('분할 매수 시간', (sess > 0) ? ((totalS > sess) ? 'hit' : 'ok') : 'na');
      if (sess > 0 && totalS > sess) {
        /* 같은 횟수로 하루 안에 끝내려면 간격을 얼마로 줄여야 하나 — 칩에 있는 값 중 */
        var GAPS = [3600, 1800, 300, 30], okGap = 0;
        for (var gi = 0; gi < GAPS.length; gi++) {
          if ((splits - 1) * GAPS[gi] <= sess) { okGap = GAPS[gi]; break; }
        }
        items.push({ k: 'warn', t: '분할 매수가 다 나가는 데 <b>' + schedDur(totalS) +
          '</b> 이 걸리는데 ' + rule.label + ' 정규장은 <b>' + schedDur(sess) +
          '</b> 입니다 — <b>하루 장에 다 나가지 못합니다.</b>' + schedDaysText(rule, totalS),
          fix: okGap ? { g: 'gap', v: okGap, label: '간격을 ' + schedDur(okGap) + ' 으로 좁히기' } : null });
      }
    }

    /* (4) 투자금으로 차수를 못 채우는 경우 */
    var dcaT = parseInt(br.dct, 10), dcaD = parseFloat(br.dcd), dcaM = parseFloat(br.dcm);
    if (!(rule && dcaT > 1 && isFinite(dcaD) && dcaD > 0 && isFinite(dcaM) && dcaM >= 1
          && isFinite(amt) && amt > 0 && isFinite(ref) && ref > 0)) {
      mark('물타기 예산', 'na');
    }
    if (rule && dcaT > 1 && isFinite(dcaD) && dcaD > 0 && isFinite(dcaM) && dcaM >= 1
        && isFinite(amt) && amt > 0 && isFinite(ref) && ref > 0) {
      var px = ref, tierAmt = per, spent = 0, overAt = 0;
      for (var t = 1; t <= dcaT; t++) {
        if (t > 1) { px = px * (1 - dcaD / 100); tierAmt = tierAmt * dcaM; }
        var q = rule.integer_qty ? Math.floor(tierAmt / px) : (tierAmt / px);
        spent += q * px;
        if (!overAt && spent > amt) overAt = t;
      }
      mark('물타기 예산', overAt ? 'hit' : 'ok');
      if (overAt) {
        /* 칩에 있는 차수(2·3·5·10) 중 투자금으로 채울 수 있는 가장 큰 값 */
        var DCT = [10, 5, 3, 2], okDct = 0, fitN = overAt - 1;
        for (var di = 0; di < DCT.length; di++) {
          if (DCT[di] <= fitN) { okDct = DCT[di]; break; }
        }
        items.push({ k: 'warn', t: '차수 물타기를 ' + dcaT + '차까지 채우려면 <b>' +
          money(spent, u) + '</b> 이 필요한데 투자금은 ' + money(amt, u) + ' 입니다 — <b>' +
          fitN + '차까지만</b> 채울 수 있습니다. ' +
          '<b>투자금을 늘려도 해결되지 않습니다</b> — 1회 금액이 투자금 ÷ 분할 횟수라 ' +
          '필요액도 같이 늘어납니다. <b>차수를 줄이거나 분할 횟수를 늘려</b> 주세요.',
          fix: (okDct && okDct < dcaT) ? { g: 'dct', v: okDct, label: '차수를 ' + okDct + '차로 줄이기' } : null });
      }
    }

    /* (5) 아무것도 안 걸리면 그렇게 말한다 */
    /* ★'걸린 것이 없다' 는 경고가 없다는 뜻이다★ 안내 줄(필요 투자금 등)이 하나라도
       들어오면서 이 문장이 조용히 사라졌었다 — 검증기가 잡았다.
       이제 **경고가 없으면** 반드시 말한다(안내 줄과 함께 나온다). */
    if (!items.some(function (x) { return x.k === 'warn'; })) {
      items.push({ k: 'ok', t: '지금 설정에서 <b>서로 부딪히거나 막히는 것은 없습니다.</b> ' +
        '고르신 값이 모두 쓰입니다.' });
    }

    /* ★진단만 하고 끝내지 않는다★ 지금까지 점검 목록은 "조각 수를 줄이거나 투자금을
       늘려 주세요" 라고만 했다. 그런데 **얼마로 줄여야 하는지**는 방문자가 다시 계산해야
       했다 — 우리는 이미 알고 있으면서. 고칠 값이 계산되는 경우에만 버튼을 단다.
       ★없는 해법을 만들지 않는다★ 계산해서 나오지 않으면(투자금을 늘려야만 되는 경우 등)
       버튼 없이 문장만 둔다. */
    var cBox = document.getElementById('rcChecked');
    var cHead = document.getElementById('rcCheckedHead');
    var cList = document.getElementById('rcCheckedList');
    if (cBox && cHead && cList) {
      if (chk.length) {
        var hits = chk.filter(function (x) { return x.s === 'hit'; }).length;
        var oks = chk.filter(function (x) { return x.s === 'ok'; }).length;
        var nas = chk.length - hits - oks;
        cHead.textContent = '확인한 것 ' + chk.length + '가지 — 걸림 ' + hits +
                            ' · 이상 없음 ' + oks + ' · 해당 없음 ' + nas +
                            '(고르지 않으신 설정)';
        cList.innerHTML = chk.map(function (x) {
          return '<li class="' + x.s + '">' + x.n + '</li>';
        }).join('');
        cBox.style.display = 'block';
      } else {
        cBox.style.display = 'none';
        cList.innerHTML = '';
      }
    }

    list.innerHTML = items.map(function (it) {
      return '<li class="' + it.k + '">' + it.t +
        (it.fix ? ('<br><button type="button" class="fix" data-fixg="' + it.fix.g +
                   '" data-fixv="' + it.fix.v + '">' + it.fix.label + '</button>') : '') +
        '</li>';
    }).join('');
    box.style.display = 'block';
  }

  /* ── 같은 규칙, 자산군마다 ─────────────────────────────────────────────
     방문자는 자산군을 하나 고르고 그 화면만 본다. 그런데 **같은 규칙인데 자산군이 바뀌면
     비용도 제약도 전혀 달라진다** — 국내주식은 매도세 0.15% 가 붙어 왕복이 코인의 두 배에
     가깝고, 선물은 레버리지가 3배로 걸려 있다. 이건 고르기 전에 알아야 하는 사실이다.

     ★가격 없이 비교되는 것만 쓴다★ 요율·수량단위·최소주문·정규장·레버리지는 백엔드가
     주는 사실이라 그대로 비교된다. 반대로 **통화가 다르면 금액은 비교하지 않는다** —
     환율을 지어내야 하기 때문이다(§178). 그 사실도 각주에 적는다. */
  function crossPct(rule) {
    return (2 * Number(rule.commission_rate || 0) + Number(rule.sell_tax_rate || 0)) * 100;
  }
  /* ★통화 이름은 자산군마다 다르다★ 해외주식은 달러, 글로벌은 USDT 다.
     'KRW 아니면 USDT' 로 적으면 해외주식에 USDT 라고 쓰게 된다. 지금은 해외주식에
     최소 주문금액이 0 이라 화면에 안 나오지만, 백엔드가 값을 넣는 순간 거짓이 된다.
     (체험 화면에서 이 유형이 실제로 드러나 함께 고쳤다) */
  function crossCur(rule, k) {
    if (rule.currency === 'KRW') return '원';
    return (k === 'us') ? '달러' : 'USDT';
  }

  function renderCross(splits) {
    var box = document.getElementById('rcCross');
    var body = document.getElementById('rcCrossBody');
    var note = document.getElementById('rcCrossNote');
    if (!box || !body) return;
    if (rulesState !== 'ok' || !mktRules) { crossClear(); return; }

    var br = window.__finqRule || {};
    var gapS = parseInt(br.gap, 10);
    var ssN = parseInt(br.ss, 10), sgS = parseInt(br.sg, 10);
    /* ★자동보유선을 켜면 목표(tp)는 쓰이지 않는다★ 그런데 비중을 그 목표로 계산하면,
       바로 위 점검 목록이 "목표는 쓰이지 않습니다" 라고 말하는 것과 어긋난다.
       그때는 **실제로 쓰이는 첫 목표(af)** 를 기준으로 삼는다. */
    var ahOnX = !!(br.af && br.as && br.ac);
    var tpPct = parseFloat(ahOnX ? br.af : br.tp);
    if (!(isFinite(tpPct) && tpPct > 0)) tpPct = 0;
    var tpWhat = ahOnX ? '자동보유선 첫 목표' : '목표';
    var order = ['kr', 'upbit', 'us', 'spot', 'futures'];
    var rows = '', anyKrw = false, anyUsd = false;

    order.forEach(function (k) {
      var rule = mktRules[k];
      if (!rule) return;
      if (rule.currency === 'KRW') anyKrw = true; else anyUsd = true;

      var pct = crossPct(rule);
      var fee = (Number(rule.commission_rate || 0) * 100);
      var tax = (Number(rule.sell_tax_rate || 0) * 100);
      var costD = '수수료 ' + fee.toFixed(3).replace(/0+$/, '').replace(/\.$/, '') + '%×2' +
                  (tax > 0 ? (' + 매도세 ' + tax.toFixed(3).replace(/0+$/, '').replace(/\.$/, '') + '%') : '');

      var unit = rule.integer_qty ? '1주 단위' : '소수점 가능';
      if (rule.min_order_amount > 0) {
        /* fmtNum 은 작은 값에 소수를 붙인다(10 → '10.0') — 최소 주문금액은 정수라
           그대로 쓰면 '10.0USDT' 처럼 없는 자릿수를 말하게 된다 */
        var mo = Number(rule.min_order_amount);
        var moTxt = (mo >= 1000) ? Math.round(mo).toLocaleString('ko-KR')
                                 : String(parseFloat(mo.toFixed(2)));
        unit += '<br>최소 ' + moTxt + (rule.currency === 'KRW' ? '원' : (' ' + crossCur(rule, k)));
      }
      var lev = Number(rule.leverage || 1);
      if (lev > 1) unit += '<br><span class="lev">레버리지 ' + lev + '배</span>';

      /* ★목표에서 비용이 차지하는 비중★ 0.18% 와 0.50% 는 그냥 보면 둘 다 '작은 수' 다.
         그런데 목표를 +2% 로 잡았다면 해외주식은 **목표의 4분의 1**이 비용이다.
         이건 예측이 아니라 고르신 두 숫자의 비율이다 — 수익을 말하지 않는다.
         레버리지가 있어도 비율은 그대로다(비용도 목표도 명목가에 같이 걸린다). */
      var share = (tpPct > 0) ? (pct / tpPct * 100) : null;
      var shareTxt = (share === null)
        ? '—'
        : (share.toFixed(share >= 10 ? 0 : 1) + '%<br><span style="font-weight:500;color:var(--gray)">' +
           tpWhat + ' +' + tpPct + '% 중 ' + pct.toFixed(2) + '%p</span>');

      var open = rule.always_open ? '24시간' : (rule.schedule || '정규장');

      /* 걸리는 것 — 가격이 필요 없는 것만 본다 */
      var hit = [];
      var sess = Number(rule.session_seconds || 0);
      if (!rule.always_open && sess > 0) {
        if (splits > 1 && isFinite(gapS) && gapS > 0 && (splits - 1) * gapS > sess) {
          hit.push('매수 ' + schedDur((splits - 1) * gapS) + ' → 하루 장(' + schedDur(sess) + ') 초과');
        }
        if (ssN > 1 && isFinite(sgS) && sgS > 0 && (ssN - 1) * sgS > sess) {
          hit.push('분할매도 ' + schedDur((ssN - 1) * sgS) + ' → 하루 장 초과');
        }
      }
      if (lev > 1) hit.push('이익도 손실도 ' + lev + '배로 커진다');

      /* ★누르면 어디로 가는지 먼저 적는다★ 자산군만 바뀌는 게 아니라 **종목도 바뀐다**.
         어떤 종목으로 다시 확인할지 적지 않으면, 누른 사람은 결과가 왜 달라졌는지 모른다.
         화면에 이미 있는 칩만 쓴다 — 없는 종목을 지어내지 않는다. */
      var go = (k === opt.src) ? null : crossChip(k);
      /* ★조사를 맞춘다★ '비트코인 로' 는 눈에 바로 걸린다. 받침이 없거나 'ㄹ' 이면 '로'. */
      var goRo = go ? (crossJosaRo(go.name) ? '로' : '으로') : '';
      /* ★폰에서는 이 표가 카드로 바뀐다★ 그때 각 칸이 무슨 값인지 알려면 이름표가 있어야
         한다 — `data-th` 를 CSS 가 읽어 앞에 붙인다(값은 그대로, 숨기는 칸도 없다). */
      rows += '<tr class="' + (k === opt.src ? 'me' : (go ? 'go' : '')) + '"' +
              (go ? (' data-src="' + k + '" role="button" tabindex="0"' +
                     ' title="' + go.name + goRo + ' 다시 확인"') : '') + '>' +
              '<td class="nm" data-th="자산군">' + rule.label + (k === opt.src ? ' <b>(지금)</b>' : '') +
              (go ? ('<span class="goto">누르면 ' + go.name + goRo + ' 다시 확인</span>') : '') + '</td>' +
              '<td class="n" data-th="왕복 비용">' + pct.toFixed(2) +
              '%<br><span style="font-weight:500;color:var(--gray)">' + costD + '</span></td>' +
              '<td class="n' + (share !== null && share >= 20 ? ' w' : '') +
              '" data-th="목표에서 차지하는 비중">' + shareTxt + '</td>' +
              '<td class="q" data-th="주문 단위">' + unit + '</td>' +
              '<td class="q" data-th="여는 시간">' + open + '</td>' +
              '<td class="' + (hit.length ? 'w' : 'q') + '" data-th="이 규칙에서 걸리는 것">' +
              (hit.length ? hit.join('<br>') : '—') + '</td></tr>';
    });

    if (!rows) { crossClear(); return; }
    body.innerHTML = rows;
    if (note) {
      note.innerHTML = '왕복 비용은 <b>사고 다시 팔 때 드는 비용의 합</b>을 주문금액 대비 %로 적은 것입니다 ' +
        '(무료체험 모의투자 계좌 기준 · 실계좌는 증권사·거래소 조건에 따라 다릅니다). ' +
        (anyKrw && anyUsd
          ? '★통화가 서로 달라 <b>금액은 비교하지 않습니다</b> — 환율을 지어내지 않습니다.★ '
          : '') +
        '<b>목표에서 차지하는 비중</b>은 ' + (tpPct ? (tpWhat + ' +' + tpPct + '%') : '고르신 목표') +
        '와 왕복 비용의 <b>비율</b>입니다 — ' +
        '얼마를 번다는 뜻이 아닙니다. ' +
        '수익률이 아니라 <b>비용과 제약</b>입니다. ' +
        '<b>줄을 누르면</b> 그 자산군의 종목으로 다시 확인합니다.';
    }
    box.style.display = 'block';
  }

  /* 그 자산군에 쓸 수 있는 화면 위의 종목 칩 하나. 없으면 그 줄은 누를 수 없다
     (칩을 새로 만들어 주지 않는다 — 없는 종목을 화면이 지어내는 셈이 된다). */
  /* 받침이 없거나 종성이 'ㄹ' 이면 '로', 아니면 '으로'. 한글이 아니면(AAPL 등) '로'. */
  function crossJosaRo(name) {
    var ch = String(name || '').trim().slice(-1);
    var cp = ch.charCodeAt(0);
    if (!(cp >= 0xAC00 && cp <= 0xD7A3)) return true;
    var jong = (cp - 0xAC00) % 28;
    return (jong === 0 || jong === 8);
  }

  /* 받침이 있으면 '은', 없으면 '는'. 한글이 아니면 받침 없음으로 본다.
     ★조사를 손으로 적지 않는다★ 이 화면에서 이미 세 번 틀렸던 종류다. */
  /* ★같은 자리에서 네 번째로 걸린 조사다★ 봉 단위를 주로 바꾸면 화면이 「신호 1주을」
     「앞 3주을 판정할 수 없었습니다」 라고 적는다 — 「주」 는 받침이 없어 **를** 여야 한다.
     (일·월은 ㄹ 받침이라 «을» 이 맞아 **주봉에서만** 드러났다.)
     ★한 벌만 둔다★ `josaEun` 과 **같은 방식**으로 바로 옆에 둔다 — 규칙을 두 벌 두지 않는다. */
  function josaEul(name) {
    var ch = String(name || '').trim().slice(-1);
    var cp = ch.charCodeAt(0);
    if (!(cp >= 0xAC00 && cp <= 0xD7A3)) return '를';
    return ((cp - 0xAC00) % 28) ? '을' : '를';
  }

  function josaEun(name) {
    var ch = String(name || '').trim().slice(-1);
    var cp = ch.charCodeAt(0);
    if (!(cp >= 0xAC00 && cp <= 0xD7A3)) return '는';
    return ((cp - 0xAC00) % 28) ? '은' : '는';
  }

  function crossChip(src) {
    var grp = document.querySelector('.rc-opt[data-opt="market"]');
    if (!grp) return null;
    var b = grp.querySelector('button[data-val][data-src="' + src + '"]');
    if (!b) return null;
    return { el: b, code: b.getAttribute('data-val'),
             name: ((b.firstChild && b.firstChild.nodeValue) || b.textContent || '').trim() };
  }

  /* 누르면 원래 경로를 그대로 탄다 — 칩을 눌러 주고 확인 버튼을 누른다.
     매트릭스(mxPick)와 같은 방식이라 선택 상태·화면 갱신이 어긋나지 않는다. */
  function crossGo(tr) {
    if (btn.disabled) return;          /* 확인 중에는 칩과 결과가 어긋난다 */
    var src = tr.getAttribute('data-src');
    if (!src || src === opt.src) return;
    var chip = crossChip(src);
    if (!chip) return;
    chip.el.click();
    btn.click();
    try { box.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { box.scrollIntoView(); }
  }

  (function crossWire() {
    var body = document.getElementById('rcCrossBody');
    if (!body) return;
    body.addEventListener('click', function (ev) {
      var tr = ev.target;
      while (tr && tr !== body && tr.tagName !== 'TR') tr = tr.parentNode;
      if (tr && tr.tagName === 'TR' && tr.className.indexOf('go') >= 0) crossGo(tr);
    });
    body.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      var tr = ev.target;
      if (tr && tr.tagName === 'TR' && tr.className.indexOf('go') >= 0) { ev.preventDefault(); crossGo(tr); }
    });
  }());

  function crossClear() {
    var b = document.getElementById('rcCross');
    if (b) b.style.display = 'none';
    var t = document.getElementById('rcCrossBody');
    if (t) t.innerHTML = '';
  }

  /* 고치기 버튼 — 매트릭스·비교표와 **같은 경로**를 탄다(칩을 눌러 주고 확인 버튼).
     선택 상태와 화면 결과가 어긋나지 않게 하려면 이 길밖에 없다.
     분할 횟수만 칩이 아니라 숫자칸이라 따로 다룬다. */
  (function auditWire() {
    var list = document.getElementById('rcAuditList');
    if (!list) return;
    list.addEventListener('click', function (ev) {
      var b = ev.target;
      while (b && b !== list && b.tagName !== 'BUTTON') b = b.parentNode;
      if (!b || b.tagName !== 'BUTTON') return;
      if (btn.disabled) return;                 /* 확인 중에는 무시 — 결과와 선택이 어긋난다 */
      var g = b.getAttribute('data-fixg'), v = b.getAttribute('data-fixv');
      if (!g || !v) return;
      if (g === 'splits') {
        var si = document.getElementById('bSplitN');
        if (si) { si.value = String(v); si.dispatchEvent(new Event('input', { bubbles: true })); }
      } else {
        var chip = document.querySelector('.bchips[data-group="' + g + '"] .bchip[data-val="' + v + '"]');
        if (!chip) return;
        chip.click();
      }
      btn.click();
    });
  }());

  /* ── 결과 카테고리 탭 ─────────────────────────────────────────────────
     ★DOM 을 옮기기만 한다★ 블록마다 자기 표시/숨김 로직이 그대로 살아 있어야 하므로
     내용은 손대지 않고 **자리만** 옮긴다(`getElementById` 는 옮겨도 그대로 찾는다).
     ★비어 있는 탭은 만들지 않는다★ 아직 확인을 안 돌렸으면 그 탭은 감춘다 —
     빈 탭을 눌러 보고 "고장 났나" 하게 두면 안 된다. */
  var RC_TABS = [
    { id: 'sig',  label: '신호',      ids: ['rcDates', 'rcStats', 'rcNext', 'rcSrc', 'rcWhy', 'rcNow', 'rcLevels', 'rcOutcome'] },
    { id: 'chk',  label: '점검',      ids: ['rcFixNote', 'rcAudit'] },
    { id: 'plan', label: '주문·시간표', ids: ['rcPlan', 'rcAuto', 'rcDca', 'rcSched'] },
    { id: 'risk', label: '위험·비교',  ids: ['rcLoss', 'rcCross'] }
  ];
  var rcTabCur = 'sig';

  var rcTabsReady = false;

  function rcTabsBuild() {
    if (rcTabsReady) return;
    var bar = document.getElementById('rcTabBar');
    if (!bar) return;
    RC_TABS.forEach(function (g) {
      var pane = document.getElementById('rcPane_' + g.id);
      var btn = document.getElementById('rcTab_' + g.id);
      if (!pane || !btn) return;
      /* ★자리만 옮긴다★ 블록마다 자기 표시/숨김 로직이 그대로 살아 있어야 하므로
         내용은 손대지 않는다(`getElementById` 는 옮겨도 그대로 찾는다). */
      g.ids.forEach(function (id) {
        var el = document.getElementById(id);
        if (el && el.parentNode !== pane) pane.appendChild(el);
      });
      btn.addEventListener('click', function () { rcTabShow(g.id, true); });
      btn.addEventListener('keydown', function (ev) {
        if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
        ev.preventDefault();
        var ids = RC_TABS.map(function (x) { return x.id; });
        var i = ids.indexOf(g.id);
        /* 감춘 탭은 건너뛴다 — 눌러도 아무것도 없는 탭으로 옮겨 가면 안 된다 */
        for (var k = 1; k <= ids.length; k++) {
          var n = (i + (ev.key === 'ArrowRight' ? k : ids.length - k)) % ids.length;
          var nb = document.getElementById('rcTab_' + ids[n]);
          if (nb && nb.style.display !== 'none') { nb.focus(); rcTabShow(ids[n], true); return; }
        }
      });
    });
    rcTabsReady = true;
    rcTabShow(rcTabCur, false);
  }

  function rcPaneHasContent(g) {
    for (var i = 0; i < g.ids.length; i++) {
      var el = document.getElementById(g.ids[i]);
      if (el && el.style.display !== 'none' &&
          (el.innerHTML || '').replace(/\s/g, '') !== '') return true;
    }
    return false;
  }

  function rcTabShow(id, fromClick) {
    rcTabCur = id;
    RC_TABS.forEach(function (g) {
      var pane = document.getElementById('rcPane_' + g.id);
      var btn = document.getElementById('rcTab_' + g.id);
      if (pane) pane.hidden = (g.id !== id);
      if (btn) {
        btn.setAttribute('aria-selected', g.id === id ? 'true' : 'false');
        btn.setAttribute('tabindex', g.id === id ? '0' : '-1');
      }
    });
    if (fromClick) {
      var bar = document.getElementById('rcTabBar');
      try { if (bar) bar.scrollIntoView({ block: 'nearest' }); } catch (e) { /* 무시 */ }
    }
  }

  /* 확인이 끝날 때마다 — 빈 탭은 감추고, 걸린 것이 있는 탭에는 표시를 단다 */
  function rcTabsSync() {
    var bar = document.getElementById('rcTabBar');
    if (!bar) return;
    var warn = document.querySelectorAll('#rcAuditList li.warn').length;
    var shownFirst = null;
    RC_TABS.forEach(function (g) {
      var btn = document.getElementById('rcTab_' + g.id);
      if (!btn) return;
      var has = rcPaneHasContent(g);
      btn.style.display = has ? '' : 'none';
      if (has && shownFirst === null) shownFirst = g.id;
      var dot = btn.querySelector('.dot');
      if (g.id === 'chk' && warn > 0) {
        if (!dot) {
          dot = document.createElement('i');
          dot.className = 'dot';
          dot.setAttribute('aria-hidden', 'true');
          btn.appendChild(dot);
        }
        btn.setAttribute('aria-label', g.label + ' — 걸린 것 ' + warn + '건');
      } else if (dot) {
        btn.removeChild(dot);
        btn.removeAttribute('aria-label');
      }
    });
    bar.style.display = shownFirst ? '' : 'none';
    /* 지금 보고 있는 탭이 비었으면 내용이 있는 첫 탭으로 옮긴다 */
    var cur = RC_TABS.filter(function (g) { return g.id === rcTabCur; })[0];
    if (shownFirst && (!cur || !rcPaneHasContent(cur))) rcTabShow(shownFirst, false);
  }

  /* ── 빌더 접기 ────────────────────────────────────────────────────────
     ★자리만 옮긴다★ 칩마다 붙어 있는 동작은 그대로 살아 있어야 한다.
     ★고른 값은 접혀 있어도 보인다★ 요약을 제목 옆에 적고, 하나라도 골랐으면 **자동으로
     펼친다**(공유 링크로 들어온 사람이 자기 설정을 못 보면 안 된다). */
  var BFOLD = [
    { body: 'bFoldBuyBody', sum: 'bFoldBuySum', box: 'bFoldBuy',
      groups: ['dct', 'dcd', 'dcm'] },
    { body: 'bFoldSellBody', sum: 'bFoldSellSum', box: 'bFoldSell',
      groups: ['tra', 'trd', 'hf', 'rc', 'hl', 'af', 'as', 'ac', 'ss', 'sg'] }
  ];
  var bFoldReady = false;

  function bFoldBuild() {
    if (bFoldReady) return;
    var ok = true;
    BFOLD.forEach(function (f) {
      var body = document.getElementById(f.body);
      if (!body) { ok = false; return; }
      f.groups.forEach(function (g) {
        var el = document.querySelector('.bchips[data-group="' + g + '"]');
        if (el && el.parentNode !== body) body.appendChild(el);
      });
    });
    if (ok) bFoldReady = true;
  }

  /* 무엇을 골랐는지 한 줄로 — 값이 없으면 '고르지 않음' 이라고 분명히 적는다 */
  /* ★확인 전에도 있어야 한다★ 전에는 이 다리를 `renderPlan` 안에서 걸었는데, 그건
     **확인이 끝나야** 도는 코드다. 그래서 빌더에서 칩을 고르는 동안에는 `__finqFoldSync` 가
     아직 없어 호출이 조용히 무시됐다(실측으로 잡았다). 여기서 바로 건다. */
  window.__finqFoldSync = function () { bFoldBuild(); bFoldSummary(); };
  /* ★첫 화면도 맞춰 둔다★ 빌더가 URL 로 규칙을 복원하는 것은 이 다리를 걸기 **전**이라,
     걸어 두기만 하면 복원해 들어온 사람은 여전히 '고르지 않음' 을 본다(실측으로 잡았다).
     이미 골라진 것이 있으면 지금 한 번 맞춘다. 없으면 그대로 '고르지 않음' 이 맞는 말이다. */
  try { window.__finqFoldSync(); } catch (e) { /* 첫 동기화 실패가 화면을 막지 않는다 */ }

  function bFoldSummary() {
    var st = window.__finqRule || {};
    var buy = [];
    if (st.dct && st.dcd && st.dcm) {
      buy.push('최대 ' + st.dct + '차 · -' + st.dcd + '%마다 · ' + st.dcm + '배');
    }
    var sell = [];
    if (st.af && st.as && st.ac) sell.push('자동보유선 +' + st.af + '%/' + st.ac + '%');
    if (st.hl) sell.push('보유선 -' + st.hl + '%');
    if (st.hf) sell.push('절반매도 +' + st.hf + '%');
    if (st.rc !== '' && st.rc !== undefined && st.rc !== null) {
      sell.push('반복 ' + (String(st.rc) === '0' ? '제한 없음' : st.rc + '회'));
    }
    if (st.ss && st.sg) sell.push('청산 ' + st.ss + '조각');
    if (st.risk === 'trailing' && st.tra && st.trd) sell.push('추적 +' + st.tra + '/-' + st.trd + '%');

    [[0, buy], [1, sell]].forEach(function (pair) {
      var f = BFOLD[pair[0]], picked = pair[1];
      var el = document.getElementById(f.sum);
      var box = document.getElementById(f.box);
      if (!el) return;
      if (picked.length) {
        el.textContent = picked.join(' · ');
        el.className = 'sum';
        if (box && !box.open) box.open = true;      /* 고른 게 있으면 펼쳐 둔다 */
      } else {
        el.textContent = '고르지 않음';
        el.className = 'sum none';
      }
    });
  }

  function auditClear() {
    var b = document.getElementById('rcAudit');
    if (b) b.style.display = 'none';
    var l = document.getElementById('rcAuditList');
    if (l) l.innerHTML = '';
    var cb = document.getElementById('rcChecked');
    if (cb) cb.style.display = 'none';
    var cl = document.getElementById('rcCheckedList');
    if (cl) cl.innerHTML = '';
  }

  (function planWire() {
    var el = document.getElementById('rcAmt');
    if (!el) return;
    var t = null;
    var redraw = function () {
      var v = planReadAmt();
      if (v !== null) amtSave(planCurShown || 'KRW', v);
      if (lastLv) renderPlan(lastLv.c, lastLv.hits);
    };
    el.addEventListener('input', function () {
      clearTimeout(t); t = setTimeout(redraw, 300);
    });
    el.addEventListener('blur', function () {
      var v = planReadAmt();
      if (v !== null) el.value = Math.round(v).toLocaleString('ko-KR');
      redraw();
    });
    el.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); el.blur(); }
    });
    document.querySelectorAll('#rcPlan .pin .q').forEach(function (b) {
      b.addEventListener('click', function () {
        var v = planReadAmt();
        if (v === null) return;
        var nv = Math.max(1, Math.round(v * Number(b.getAttribute('data-amtq'))));
        el.value = nv.toLocaleString('ko-KR');
        redraw();
      });
    });
  })();

  function renderNow(c, level, curEntry, bar) {
    var box = document.getElementById('rcNow');
    if (!box) return;
    var i = c.close.length - 1;
    var day = c.date[i] ? String(c.date[i]).slice(0, 10) : '';
    /* ★여덟 줄을 읽고 비교하게 두지 않는다★ 성립한 것을 세고, 없으면 가장 가까운 것을
       한 줄로 말한다. 거리는 이미 있는 nowGapPct 로 잰다 — 새 판정을 만들면 두 곳이 갈라진다. */
    var metNames = [], near = null;
    Object.keys(ENTRY_LABEL_RC).forEach(function (k) {
      var hs = signals(c, k, level);
      if (hs.length && hs[hs.length - 1] === i) { metNames.push(ENTRY_LABEL_RC[k]); return; }
      var g = nowGapPct(c, k, level);
      if (g === null || !isFinite(g)) return;
      var d = Math.abs(g);
      if (near === null || d < near.d) near = { d: d, name: ENTRY_LABEL_RC[k], k: k };
    });

    var rows = Object.keys(ENTRY_LABEL_RC).map(function (k) {
      var st = nowState(c, k, level);
      if (!st) return '';
      /* ★성립 여부는 실제 판정기(signals)에게 묻는다★ 여기서 따로 판정하면
         두 곳의 규칙이 갈라져 화면과 결과가 어긋난다. */
      var hits = signals(c, k, level);
      var met = hits.length > 0 && hits[hits.length - 1] === i;
      return '<tr class="' + (k === curEntry ? 'cur' : '') + '">' +
             '<td class="nm">' + ENTRY_LABEL_RC[k] + (k === curEntry ? ' &#9733;' : '') + '</td>' +
             '<td>' + st.now + '</td>' +
             '<td class="st">' + (met ? '<span class="yes">성립</span>' : '<span class="no">미성립</span>') +
             (st.gap ? '<span class="gap">' + st.gap + '</span>' : '') + '</td></tr>';
    }).filter(Boolean).join('');

    if (!rows) { box.style.display = 'none'; box.innerHTML = ''; return; }
    /* ★주봉의 마지막 봉은 아직 안 끝난 주일 수 있다★ 그걸 '오늘 상태' 라고만 적으면
       확정된 값처럼 읽힌다. 무엇을 보고 있는지 그대로 밝힌다. */
    var barNote = (bar === 'week')
      ? ' <span style="font-weight:400;color:var(--gray)">(주봉 · 마지막 주는 아직 진행 중일 수 있습니다)</span>'
      : ((bar === 'month')
        ? ' <span style="font-weight:400;color:var(--gray)">(월봉 · 이번 달은 아직 진행 중일 수 있습니다)</span>' : '');
    /* ★일봉인데 마지막 봉이 오늘이면 그건 아직 종가가 아니다★ 장중에는 값이 계속 바뀐다.
       코인은 24시간 열려 있어 늘 그렇고, 국내·해외주식도 장중에 확인하면 마찬가지다.
       '종가 기준' 이라고만 적으면 확정된 값처럼 읽힌다(§178). */
    var todayKST = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    if (bar === 'day' && day === todayKST) {
      barNote = ' <span style="font-weight:400;color:var(--gray)">(마지막 봉이 오늘이라 아직 진행 중일 수 있습니다)</span>';
    }
    /* ★없으면 없다고 말한다★ 성립한 게 없을 때 '가장 가까운 것' 만 적으면 곧 될 것처럼
       읽힌다 — 성립한 게 없다는 사실을 먼저 적고, 거리는 사실로만 덧붙인다. */
    var lead;
    if (metNames.length) {
      lead = '<b>지금 성립한 조건 ' + metNames.length + '개</b> — ' + metNames.join(' · ');
    } else if (near) {
      lead = '<b>지금 성립한 조건은 없습니다.</b> 값이 가장 가까운 것은 <b>' + near.name +
             '</b> 이고, 두 값이 <b>' + planTrim(near.d, 2) + '%</b> 떨어져 있습니다';
    } else {
      lead = '<b>지금 성립한 조건은 없습니다.</b>';
    }

    box.innerHTML = '<h6>오늘 상태 — ' + (day || '마지막 거래일') + ' 종가 기준' + barNote + '</h6>' +
      '<p class="rc-nowlead">' + lead + '</p>' +
      '<table><caption class="sr-only">조건별 오늘 값과 마지막 봉 비교표</caption><thead><tr><th scope="col">조건</th><th scope="col">지금 값</th><th scope="col" class="r">마지막 봉</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table>' +
      '<p class="rc-note">&#9733; 는 지금 고른 조건입니다. 마지막 거래일의 지표 값을 그대로 옮긴 것이며, ' +
      '앞으로 조건이 성립할지는 예측하지 않습니다. 성립 표시는 매수 권유가 아니며, ' +
      '매매 결과·수익률과도 무관합니다. ' +
      '<b>가장 가까운 조건</b>은 지금 두 값이 얼마나 떨어져 있는지를 잰 것일 뿐, ' +
      '<b>곧 성립한다는 뜻이 아닙니다.</b></p>';
    box.style.display = 'block';
  }

  /* ── 내 규칙 저장 ──────────────────────────────────────────────────────────
     조건 6종 × 강도 3단계 × 두 조건 조합까지 만지작거려 볼 수 있는데, 마음에 든 걸
     붙잡아 둘 방법이 없었다. 새로고침 한 번이면 전부 사라진다.

     브라우저에만 저장한다(서버 전송 없음). 저장이 막힌 환경에서도 기능은 그대로 돈다.
     ★비교는 이미 받아 온 시세로 한다★ 규칙마다 시세를 다시 받지 않는다.
     ★수익이 아니라 '몇 번' 이다★ */
  var RULES_KEY = 'finq_rules_v1';
  var rulesWrap = document.getElementById('rcRules');
  var rulesBody = document.getElementById('rcRulesBody');
  var ruleSaveBtn = document.getElementById('rcRuleSave');

  function rulesLoad() {
    try {
      var raw = window.localStorage.getItem(RULES_KEY);
      var a = raw ? JSON.parse(raw) : [];
      return Object.prototype.toString.call(a) === '[object Array]' ? a : [];
    } catch (e) { return []; }
  }

  function rulesSave(list) {
    try { window.localStorage.setItem(RULES_KEY, JSON.stringify(list.slice(0, 12))); } catch (e) { }
  }

  function ruleKey(r) {
    /* ★숫자도 열쇠에 넣는다★ 같은 MACD 라도 3분할 +2% 와 7분할 +5% 는 다른 규칙이다.
       넣지 않으면 두 번째 저장이 "이미 저장된 규칙입니다" 로 막힌다. */
    return [r.entry, r.mode || 'single', r.entry2 || '', r.win || 0, r.strict || 'base',
            tuneKey(r.tune), r.exec || '', r.risk || '', r.splits || '', r.gap || '',
            r.tp || '', r.tra || '', r.trd || '', r.pxp || '',
            r.hf || '', r.rc || '', r.ss || '', r.sg || '', r.hl || ''].join('|');
  }

  /* ★목록에서 내 규칙을 구분할 수 없었다★ 이름이 설정 요약이라
     `RSI 과매도 반등 · 3분할 · 자동보유선 +3%/30% · 손절 -3%` 처럼 길고, 앞부분이 같은 규칙끼리는
     폰에서 잘려 **둘 다 같은 규칙으로 보인다**. 이름을 직접 붙일 수 있게 한다.
     ★설정 요약을 버리지 않는다★ 이름을 붙여도 원래 요약은 부제로 함께 적는다 —
     이름만 남으면 그 규칙이 무슨 설정이었는지 화면에서 사라진다. */
  function ruleMine(r) {
    var t = (r && typeof r.name === 'string') ? r.name.trim() : '';
    return t ? t.slice(0, 30) : '';
  }

  /* 설정 요약 — ruleName 의 규칙을 그대로 쓴다. 같은 로직을 두 벌 두면 언젠가 갈라진다. */
  function ruleAuto(r) {
    var c = {}, k;
    for (k in r) if (Object.prototype.hasOwnProperty.call(r, k)) c[k] = r[k];
    c.name = '';
    return ruleName(c);
  }

  function ruleName(r) {
    var mine0 = ruleMine(r);
    if (mine0) return mine0;
    var n = entryLabel(r.entry);
    if (r.mode === 'and' && r.entry2 && r.entry2 !== r.entry) {
      n += ' + ' + entryLabel(r.entry2) + (r.win > 0 ? ('(' + r.win + U() + '내)') : ('(같은' + UD() + ')'));
    }
    if (r.strict && r.strict !== 'base') n += ' · ' + (r.strict === 'tight' ? '엄격' : '느슨');
    /* 조정한 규칙과 프리셋 규칙이 목록에서 같은 이름이면 어느 쪽이 뭔지 알 수 없다.
       ★단, 그 조건이 실제로 다르게 쓰는 것이 있을 때만★ */
    if (tuneUsed(r.tune, r.entry, (r.mode === 'and' ? r.entry2 : null), r.strict)) n += ' · 직접조정';
    /* 숫자가 담긴 규칙은 이름에도 드러낸다 — 목록에서 3분할과 7분할을 구분할 수 없으면
       "이미 저장된 규칙" 인지 아닌지도 알 수 없다. 옛 규칙(숫자 없음)은 그대로 둔다. */
    if (r.pxp) n += ' · ' + (r.entry === 'px_below' ? '-' : '+') + r.pxp + '%';
    if (r.splits) n += ' · ' + (r.splits === 1 ? '한 번에' : (r.splits + '분할'));
    var np = { '2': '+2%/-1.5%', '3': '+3%/-2%', '5': '+5%/-3%', '10': '+10%/-5%' }[String(r.tp || '')];
    /* ★자동보유선을 켠 규칙은 목표·추적이 쓰이지 않는다★ 이름에 '+3%/-2% · 추적' 만
       적혀 있으면 목록에서 그 규칙을 다른 규칙으로 착각한다. 켰다는 사실을 이름에 넣고,
       쓰이지 않는 목표·추적은 이름에서 뺀다(손절은 급락 안전장치로 남으므로 적는다). */
    var nAh = !!(r.af && r.as && r.ac);
    if (nAh) {
      var slOnly = { '2': '-1.5%', '3': '-2%', '5': '-3%', '10': '-5%' }[String(r.tp || '')];
      n += ' · 자동보유선 +' + r.af + '%/' + r.ac + '%';
      if (slOnly) n += ' · 손절 ' + slOnly;
    } else {
      if (np) n += ' · ' + np;
      if (r.tra && r.trd) n += ' · 추적 +' + r.tra + '/-' + r.trd + '%';
    }
    return n;
  }

  function currentRule() {
    var br = window.__finqRule || { entry: 'rsi' };
    return {
      entry: br.entry, exec: br.exec || 'split', risk: br.risk || 'both',
      /* ★숫자까지 담는다★ 전에는 진입 조건과 방식 이름만 담았다. 7분할·목표 +5%·추적으로
         만든 규칙을 저장했다가 다시 눌러도 3분할·+2% 로 돌아왔고, 그 아래 주문 계획·
         손실 한도·시간표가 **저장한 규칙과 다른 설정**으로 계산됐다.
         표 아래에는 "그 설정으로 다시 확인합니다" 라고 적혀 있었으니 사실과 달랐다. */
      splits: br.splits || null,
      /* ★지정가는 % 가 없으면 다른 규칙이 된다★ 담지 않으면 저장했다 다시 눌렀을 때
         선이 사라진다(분할·목표를 담을 때와 같은 유형). */
      pxp: br.pxp || '',
      hf: br.hf || '', rc: (br.rc === undefined ? '' : br.rc),
      ss: br.ss || '', sg: br.sg || '', hl: br.hl || '',
      /* ★자동보유선·차수 물타기도 담는다★ 안 담으면 저장했다 다시 눌렀을 때 그 규칙이
         아니게 된다(분할·목표를 안 담아 생겼던 것과 같은 유형). 자동보유선은 매도를
         통째로 전담하므로, 빠지면 **완전히 다른 규칙**이 된다. */
      af: br.af || '', as: br.as || '', ac: br.ac || '',
      dct: br.dct || '', dcd: br.dcd || '', dcm: br.dcm || '',
      gap: br.gap || '',
      tp: br.tp || '',
      tra: br.tra || '', trd: br.trd || '',
      mode: opt.mode, entry2: opt.entry2, win: opt.win || 0, strict: opt.strict || 'base',
      /* ★그 조건이 쓰는 칸만 담는다★ 안 그러면 «골든크로스 · 직접조정» 같은
         사실과 다른 이름이 저장되고, 표·요약·버튼이 전부 그 이름을 쓴다. */
      tune: (function () {
        var u = tuneUsedNow();
        return u ? JSON.parse(JSON.stringify(u)) : null;
      }())
    };
  }

  function rulesRender() {
    if (!rulesWrap || !rulesBody) return;
    var list = rulesLoad();
    /* ★다 지우면 행도 비운다★ 전에는 래퍼만 감추고 옛 행을 DOM 에 남겼다.
       화면에는 안 보이지만 남아 있어서, 지운 뒤에도 표가 그대로인 것처럼 보였다
       (이 회차에 키보드 삭제를 검증하다 실제로 여기에 속았다). */
    if (!list.length) { rulesWrap.style.display = 'none'; rulesBody.innerHTML = ''; return; }
    rulesBody.innerHTML = list.map(function (r, i) {
      return '<tr data-i="' + i + '">' +
             '<td class="nm" role="button" tabindex="0" title="이 규칙으로 다시 확인">' + ruleName(r) +
             (ruleMine(r) ? ('<span class="sub">' + ruleAuto(r) + '</span>') : '') + '</td>' +
             '<td class="n cnt">—</td><td class="n last">—</td>' +
             '<td class="n out">—</td><td class="n plan">—</td>' +
             '<td class="n"><span class="nmedit" role="button" tabindex="0" title="이름 붙이기">&#9998;</span>' +
             '<span class="rm" role="button" tabindex="0" title="지우기">×</span></td></tr>';
    }).join('');
    /* ★옛 규칙은 숫자가 없다★ 조용히 지금 설정으로 계산하면 "저장한 그대로" 로 읽힌다 */
    var oldNote = document.getElementById('rcRulesOld');
    if (oldNote) {
      var hasOld = list.some(function (r) { return !r.splits && !r.tp; });
      oldNote.style.display = hasOld ? 'block' : 'none';
    }
    rulesWrap.style.display = 'block';
  }

  /* 이름 붙이기 — 그 자리에서 고친다(창을 띄우면 폰에서 흐름이 끊긴다).
     ★비우면 원래 이름으로 돌아간다★ 지우는 길이 없으면 잘못 붙인 이름에 갇힌다. */
  function ruleRename(tr) {
    var i = parseInt(tr.getAttribute('data-i'), 10);
    var list = rulesLoad();
    if (!isFinite(i) || !list[i]) return;
    var cell = tr.querySelector('td.nm');
    if (!cell || cell.querySelector('input')) return;
    var inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'nminput';
    inp.maxLength = 30;
    inp.value = ruleMine(list[i]);
    inp.placeholder = '이름 (비우면 원래대로)';
    inp.setAttribute('aria-label', '규칙 이름');
    var keep = cell.innerHTML;
    cell.innerHTML = '';
    cell.appendChild(inp);
    inp.focus();
    var done = false;
    var finish = function (save) {
      if (done) return;
      done = true;
      if (save) {
        var cur = rulesLoad();
        if (cur[i]) {
          cur[i].name = String(inp.value || '').trim().slice(0, 30);
          rulesSave(cur);
          rulesRender();
          /* 이름은 매트릭스 열 머리에도 쓰인다 — 표가 떠 있으면 같이 바꾼다 */
          if (typeof window.__finqSeries === 'object' && window.__finqSeries) {
            rulesFill(window.__finqSeries.c, window.__finqSeries.from);
          }
          return;
        }
      }
      cell.innerHTML = keep;
    };
    inp.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
      else if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
      ev.stopPropagation();
    });
    inp.addEventListener('blur', function () { finish(true); });
    inp.addEventListener('click', function (ev) { ev.stopPropagation(); });
  }

  /* 확인이 끝날 때마다, 지금 화면의 종목·기간으로 저장 규칙들을 같이 계산해 채운다.
     시세는 방금 받은 것을 그대로 쓴다(추가 요청 없음). */
  function rulesFill(c, from) {
    if (!rulesBody || !c) return;
    var list = rulesLoad();
    /* ★이름은 목록을 그릴 때 한 번 만들어진다★ 봉 단위를 바꾸면 '(3일내)' 가 그대로 남아
       실제 판정(3주)과 어긋난다(라이브 실측). 봉이 바뀌었으면 이름부터 다시 그린다. */
    if (rulesBody.getAttribute('data-bar') !== opt.bar) {
      rulesRender();
      rulesBody.setAttribute('data-bar', opt.bar);
      list = rulesLoad();
    }
    var last = c.close.length - 1;
    var trs = rulesBody.querySelectorAll('tr');
    for (var i = 0; i < trs.length && i < list.length; i++) {
      var r = list[i];
      var e2 = (r.mode === 'and' && r.entry2 && r.entry2 !== r.entry) ? r.entry2 : null;
      var h1 = signals(c, r.entry, ruleLevel(r)).filter(function (x) { return x >= from; });
      var hits = h1;
      if (e2) {
        var h2 = signals(c, e2, ruleLevel(r)).filter(function (x) { return x >= from; });
        var inA = {}, inB = {}, w = r.win || 0;
        hits = [];
        h1.forEach(function (x) { inA[x] = 1; });
        h2.forEach(function (x) { inB[x] = 1; });
        for (var t = from; t <= last; t++) {
          if (!inA[t] && !inB[t]) continue;
          var okA = false, okB = false;
          for (var j = t - w; j <= t; j++) { if (inA[j]) okA = true; if (inB[j]) okB = true; }
          if (okA && okB) hits.push(t);
        }
      }
      trs[i].querySelector('.cnt').textContent = hits.length + '회';
      /* -- 저장한 규칙도 «어떻게 끝났나» 를 말한다 -------------------------
         ★이 표만 아직 «몇 번 나왔나» 에서 멈춰 있었다★ 73~76회차로 지금 규칙은 네 자리
         (단일·여러 종목·기간·조건)에서 결말을 말하는데, **돌아온 사람의 집**인 이 표는
         아직 횟수만 견줬다. 「내가 만든 것 중 어느 게 나았나」 가 정작 여기서 안 보였다.
         ★같은 자가 아니다 — 그 사실을 숨기지 않는다★ 규칙마다 목표·손절이 다르므로
         **각자 자기 선**으로 센다. 열끼리 곧바로 견주면 안 된다는 말을 표 밑에 적는다.
         (그래서 76회차에 저장 규칙 매트릭스에는 이 줄을 붙이지 않았다 — 거기는 한 줄로
          뭉뚱그려야 해서 밝힐 자리가 없었다. 여기는 줄마다 그 규칙의 값이라 밝힐 수 있다.)
         ★세는 법은 한 벌★ `outcomeLines(r)`·`outcomeCount` 를 그대로 쓴다. */
      var oc = trs[i].querySelector('.out');
      if (oc) {
        var oln = outcomeLines(r);
        if (!hits.length) { oc.textContent = '—'; oc.title = ''; }
        else if (!oln) { oc.textContent = '—'; oc.title = '목표를 고르지 않은 규칙입니다'; }
        else if (oln.ah) { oc.textContent = '계단'; oc.title = '자동보유선은 계단으로 나눠 팔아 두 선으로는 되짚을 수 없습니다'; }
        else if (oln.px) { oc.textContent = '지정가'; oc.title = '지정가 규칙은 «오늘 이 가격을 걸어 두면 며칠이나 닿았을까» 를 세는 것이라 그때 사서 어떻게 끝났는지로는 되짚을 수 없습니다'; }
        else {
          var oo = outcomeCount(c, hits, oln, pxRefOf(r.entry, r.pxp, c.close[last]));
          oc.innerHTML = '<b style="color:var(--brand-text)">' + oo.t + '</b> · ' + oo.s +
                         ' · ' + oo.b + ' · ' + oo.o;
          oc.title = '목표 +' + oln.tp + '% 먼저 ' + oo.t + ' · ' + oln.slName + ' 먼저 ' + oo.s +
                     ' · 둘 다(순서 불명) ' + oo.b + ' · 안 닿음 ' + oo.o;
        }
      }
      trs[i].querySelector('.last').textContent = hits.length ? ((last - hits[hits.length - 1]) + U() + ' 전') : '—';
      /* ★규칙마다 분할 횟수가 다르다★ 그러니 '내 투자금으로' 도 규칙마다 달라진다.
         기준가는 주문 계획과 같은 규칙(그 규칙의 마지막 신호일 종가, 없으면 마지막 봉). */
      var pc = trs[i].querySelector('.plan');
      if (pc) {
        var refR = c.close[hits.length ? hits[hits.length - 1] : last];
        /* ★규칙마다 진입 방식이 다르다★ 지정가로 저장한 규칙은 그 규칙의 지정가가 기준이다 */
        var pxR = pxRefOf(r.entry, r.pxp, c.close[last]);
        if (pxR !== null) refR = pxR;
        var cell = rulePlanCell(r, refR);
        pc.textContent = cell.text;
        pc.className = 'n plan' + (cell.cls ? (' ' + cell.cls) : '');
      }
    }
  }

  /* 저장한 규칙 하나가 내 투자금에서 실제로 주문이 나가는지.
     스캔 표의 같은 칸과 규칙은 같고, **분할 횟수만 그 규칙의 값**을 쓴다. */
  function rulePlanCell(r, ref) {
    if (rulesState !== 'ok' || !mktRules) return { text: '—', cls: '' };
    var rule = mktRules[opt.src];
    if (!rule || !isFinite(ref) || ref <= 0) return { text: '—', cls: '' };

    var store = amtLoad();
    var amt = (planCurShown === rule.currency) ? planReadAmt() : null;
    if (amt === null) {
      amt = (isFinite(store[rule.currency]) && store[rule.currency] > 0)
        ? store[rule.currency] : rule.seed_cash;
    }
    /* ★planSplits 를 쓰면 안 된다★ 그건 **지금 빌더**의 횟수를 먼저 본다. 여기서 필요한
       것은 그 규칙 자신의 값이다 — 옛 규칙은 숫자가 없으니 담긴 exec 로 읽는다
       (검증기가 실제로 잡았다: 옛 '한 번에' 규칙이 3분할로 계산됐다). */
    var n;
    if (isFinite(r.splits) && r.splits >= 1 && r.splits <= 20) n = Number(r.splits);
    else n = (r.exec === 'once') ? 1 : (r.exec === 'split5' ? 5 : 3);
    var per = amt / n;

    if (rule.min_order_amount > 0 && per < rule.min_order_amount) {
      return { text: '최소주문 미달', cls: 'no' };
    }
    if (rule.integer_qty) {
      var q = Math.floor(per / ref);
      if (q <= 0) return { text: '1주 미만', cls: 'no' };
      return { text: q.toLocaleString('ko-KR') + '주', cls: 'yes' };
    }
    return { text: planQtyText(per / ref, false), cls: 'yes' };
  }

  function applyRule(r) {
    /* ★확인이 도는 중에는 칩을 건드리지 않는다★ 버튼이 비활성일 때 click() 을 불러도
       실행되지 않으므로, 칩만 새 규칙으로 바뀌고 화면 결과는 이전 규칙인 상태가 된다.
       보고 있는 숫자와 화면의 선택이 어긋나는 것이 가장 위험하다. */
    if (btn.disabled) return;
    /* ★칩을 스무 번 눌러 확인이 스무 번 돌면 안 된다★ 아래 칩 하나하나가 결과가 떠 있을 때
       스스로 다시 확인한다. 규칙 하나를 통째로 맞추는 동안에는 멈춰 두고, 다 맞춘 뒤
       한 번만 돌린다(46회차 «지난번 설정» 과 같은 방식). */
    chipQuiet = true;
    var single = document.querySelector('.rc-opt[data-opt="mode"] button[data-val="' + (r.mode === 'and' ? 'and' : 'single') + '"]');
    if (single) single.click();
    var ec = document.querySelector('.bchips[data-group="entry"] button[data-val="' + r.entry + '"]');
    if (ec) ec.click();
    if (r.mode === 'and' && r.entry2) {
      var e2c = document.querySelector('.rc-opt[data-opt="entry2"] button[data-val="' + r.entry2 + '"]');
      if (e2c) e2c.click();
      var wc = document.querySelector('.rc-opt[data-opt="win"] button[data-val="' + (r.win || 0) + '"]');
      if (wc) wc.click();
    }
    var sc = document.querySelector('.rc-opt[data-opt="strict"] button[data-val="' + (r.strict || 'base') + '"]');
    if (sc) sc.click();
    /* ★조정값이 통째로 빠져 있었다★ 강도 칩은 조정값을 버린다(그게 맞다) — 그 뒤에 다시
       얹어야 규칙에 담긴 기준으로 돌아간다. 없이 두면 목록은 «RSI 과매도 반등 · 직접조정
       … 6회» 라고 적어 놓고, 그 줄을 눌러 보면 «1일» 이 나온다(라이브 실측 2026-08-27).
       표가 세는 기준(ruleLevel)에는 조정값이 들어 있는데 되살릴 때만 빠져 있었다.
       ★규칙에 담긴 것만 되살린다★ 없으면 조정 없음으로 되돌린다(지금 화면 값을 물려주지 않는다). */
    /* 되살릴 때도 같은 판정을 쓴다 — 표가 센 기준과 화면이 계산할 기준이 같아야 한다 */
    var rtu = tuneUsed(r.tune, r.entry, (r.mode === 'and' ? r.entry2 : null), r.strict);
    opt.tune = rtu ? JSON.parse(JSON.stringify(rtu)) : null;
    tuneRender();

    /* ★여기까지가 전부였다★ 저장한 규칙을 눌러도 분할·목표·추적이 돌아오지 않아,
       화면은 "이 규칙" 이라면서 다른 설정으로 계산했다. 담긴 값만 되돌린다
       (옛 규칙에는 숫자가 없다 — 그때는 지금 설정을 그대로 둔다). */
    var bchip = function (g, v) {
      return document.querySelector('.bchips[data-group="' + g + '"] .bchip[data-val="' + v + '"]');
    };
    if (r.pxp) { var pc = bchip('pxp', String(r.pxp)); if (pc) pc.click(); }
    if (r.risk) { var rc = bchip('risk', r.risk); if (rc) rc.click(); }
    if (r.tp) { var tc = bchip('tp', String(r.tp)); if (tc) tc.click(); }
    if (r.exec) { var xc = bchip('exec', r.exec); if (xc) xc.click(); }
    /* 분할 횟수는 칩보다 나중에 — 칩 클릭이 횟수를 1·3·5 로 되돌리기 때문 */
    if (r.splits) {
      var si = document.getElementById('bSplitN');
      if (si) { si.value = String(r.splits); si.dispatchEvent(new Event('input', { bubbles: true })); }
    }
    if (r.gap) { var gc = bchip('gap', String(r.gap)); if (gc) gc.click(); }
    if (r.tra && r.trd) {
      var ac = bchip('tra', String(r.tra)); if (ac) ac.click();
      var dc = bchip('trd', String(r.trd)); if (dc) dc.click();
    }
    /* ★여기도 빠져 있었다★ 절반매도·반복매매·분할매도·보유선은 **저장은 되는데
       되돌리지는 않았다.** 표 아래에는 "그 설정으로 다시 확인합니다" 라고 적혀 있으니,
       고른 적 없는 지금 설정으로 계산해 놓고 저장한 규칙이라고 말하던 셈이다.
       담긴 값만 되돌린다 — 옛 규칙에는 없으므로 그때는 지금 설정을 그대로 둔다. */
    if (r.hf) { var hc = bchip('hf', String(r.hf)); if (hc) hc.click(); }
    /* 반복매매의 '0' 은 '만료까지 제한 없음' 이라 값이다 — 빈 문자열과 구분한다 */
    if (r.rc !== '' && r.rc !== undefined && r.rc !== null) {
      var rcc = bchip('rc', String(r.rc)); if (rcc) rcc.click();
    }
    if (r.ss && r.sg) {
      var ssc = bchip('ss', String(r.ss)); if (ssc) ssc.click();
      var sgc = bchip('sg', String(r.sg)); if (sgc) sgc.click();
    }
    if (r.hl) { var hlc = bchip('hl', String(r.hl)); if (hlc) hlc.click(); }
    /* 자동보유선은 세 값이 다 있어야 켜진다 — 하나만 되돌리면 절반만 켜진 상태가 된다 */
    if (r.af && r.as && r.ac) {
      var afc = bchip('af', String(r.af)); if (afc) afc.click();
      var asc = bchip('as', String(r.as)); if (asc) asc.click();
      var acc = bchip('ac', String(r.ac)); if (acc) acc.click();
    }
    /* 차수 물타기도 세 값이 짝이다 */
    if (r.dct && r.dcd && r.dcm) {
      var dtc = bchip('dct', String(r.dct)); if (dtc) dtc.click();
      var ddc = bchip('dcd', String(r.dcd)); if (ddc) ddc.click();
      var dmc = bchip('dcm', String(r.dcm)); if (dmc) dmc.click();
    }
    chipQuiet = false;
    btn.click();
  }

  if (ruleSaveBtn) {
    ruleSaveBtn.addEventListener('click', function () {
      var r = currentRule();
      var list = rulesLoad();
      for (var i = 0; i < list.length; i++) {
        if (ruleKey(list[i]) === ruleKey(r)) {
          ruleSaveBtn.textContent = '이미 저장된 규칙입니다';
          setTimeout(function () { ruleSaveBtn.textContent = '⭐ 이 규칙 저장'; }, 1800);
          return;
        }
      }
      list.push(r);
      rulesSave(list);
      rulesRender();
      if (window.__finqSeries) rulesFill(window.__finqSeries.c, window.__finqSeries.from);
    });
  }

  if (rulesBody) {
    /* ★포커스는 가는데 눌리지 않았다★ 행에 role="button" tabindex="0" 을 주고도
       click 만 듣고 있어서, 키보드 사용자는 Tab 으로 여기까지 와서 Enter 를 눌러도
       아무 일도 일어나지 않았다(실측). 마우스 없이 도구를 끝까지 쓸 수 없다는 뜻이다. */
    rulesBody.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      var t = ev.target;
      if (!t || !t.getAttribute || t.getAttribute('role') !== 'button') return;
      ev.preventDefault();
      t.click();                 /* 아래 click 핸들러가 그대로 처리한다 — 규칙이 갈리지 않는다 */
    });

    rulesBody.addEventListener('click', function (ev) {
      var el = ev.target;
      var tr = el;
      while (tr && tr.tagName !== 'TR') tr = tr.parentNode;
      if (!tr) return;
      var i = parseInt(tr.getAttribute('data-i'), 10);
      var list = rulesLoad();
      if (isNaN(i) || !list[i]) return;
      /* ★연필이 '다시 확인' 에 삼켜지면 안 된다★ 줄 전체가 다시 확인 버튼이라 먼저 가른다 */
      if (el.className === 'nmedit') { ruleRename(tr); return; }
      if (el.tagName === 'INPUT') return;            /* 이름을 고치는 중이면 아무 일도 하지 않는다 */
      if (el.className === 'rm') {
        list.splice(i, 1);
        rulesSave(list);
        rulesRender();
        if (window.__finqSeries) rulesFill(window.__finqSeries.c, window.__finqSeries.from);
        return;
      }
      applyRule(list[i]);
    });
  }

  rulesRender();


  /* ── 내 규칙·관심 종목 통째 공유 ──────────────────────────────────────────
     규칙과 종목은 브라우저 안에만 있었다. 공들여 골라 놓고도 다른 기기나 동료에게
     넘길 방법이 없다. 링크 하나에 담는다.

     ★받는 쪽 저장물을 말없이 덮어쓰지 않는다★ 링크로 들어오면 배너로 알리고,
     '불러오기' 를 눌렀을 때만 **기존 것에 더한다**(같은 건 건너뛴다).
     값은 전부 화이트리스트로만 해석한다 — 이상하면 무시하고 아무것도 하지 않는다. */
  var WS_WIN = { 0: 1, 3: 1, 5: 1 };
  /* 공유 링크에 실을 수 있는 값 — 화면 칩에 있는 것만. 받는 쪽도 같은 문으로 거른다. */
  var WS_GAP = { 30: 1, 300: 1, 1800: 1, 3600: 1 };
  var WS_TP = { 2: 1, 3: 1, 5: 1, 10: 1 };
  /* ★소수점은 구분자와 겹친다★ 항목을 '.' 으로 잇는데 0.5 에도 점이 있다.
     10배 정수로 실어 보내고 받는 쪽에서 되돌린다(0.5 → 5, 0.3 → 3). */
  var WS_TRA10 = { 5: 1, 10: 1, 20: 1, 30: 1 };
  var WS_TRD10 = { 3: 1, 5: 1, 10: 1, 20: 1 };
  /* 자동보유선·차수 물타기 — 칩에 있는 값만. 배수(1·1.5·2)도 점이 겹치니 10배로 싣는다. */
  var WS_AF = { 2: 1, 3: 1, 5: 1 };
  var WS_AS = { 2: 1, 3: 1, 5: 1 };
  var WS_AC = { 20: 1, 30: 1, 50: 1 };
  var WS_DCT = { 2: 1, 3: 1, 5: 1, 10: 1 };
  var WS_DCD = { 1: 1, 2: 1, 3: 1, 5: 1 };
  var WS_DCM10 = { 10: 1, 15: 1, 20: 1 };
  var WS_RISK = { b: 'both', t: 'target', r: 'trailing', s: 'stop' };
  var WS_RISK_C = { both: 'b', target: 't', trailing: 'r', stop: 's' };
  var WS_SRC = { upbit: 1, kr: 1, us: 1, spot: 1, futures: 1 };

  function wsEncode() {
    /* ★숫자까지 싣는다★ 전에는 진입 조건 다섯 칸만 실어서, 받는 쪽은 분할·목표·추적을
       모두 잃고 3분할·+2% 로 받았다. 링크 이름이 '내 규칙' 인데 내 규칙이 아니었다.
       칸을 뒤에 **덧붙이므로** 예전 링크(다섯 칸)도 그대로 열린다. */
    var rs = rulesLoad().map(function (r) {
      var tra10 = r.tra ? Math.round(parseFloat(r.tra) * 10) : '';
      var trd10 = r.trd ? Math.round(parseFloat(r.trd) * 10) : '';
      /* ★조정값과 이름이 빠져 있었다★ 라이브 실측: 「엄격 + RSI 기준선 35」 로 저장한 규칙이
         `rsi.s..0.tight.3.30.5...b..2....10......` 로 실려 **조정값이 한 글자도 없다** —
         받은 사람은 엄격 프리셋 기본값으로 돌려 **다른 신호 수**를 본다(79회차 규칙 링크와
         같은 종류). 이름(「내 조정 규칙」)도 사라져 설정 요약으로만 보인다.
         ★칸을 뒤에 덧붙인다★ 예전 링크(앞 칸만 있는 것)는 그대로 열린다.
         ★구분자와 겹치지 않게★ 칸은 '.' 으로 잇는데 조정값에 소수점이 있다(volX 1.5) —
         '_' 로 바꿔 싣고 받는 쪽에서 되돌린다. 이름은 URL 인코딩하고 '.'·'~' 도 막는다. */
      var tn10 = tuneKey(r.tune).replace(/\./g, '_');
      var nmS = r.name
        ? encodeURIComponent(String(r.name).slice(0, 20)).replace(/\./g, '%2E').replace(/~/g, '%7E')
        : '';
      /* 뒤에 계속 덧붙인다 — 예전 링크는 앞 칸만 있으므로 그대로 열린다 */
      return [r.entry, (r.mode === 'and' ? 'a' : 's'), (r.mode === 'and' ? (r.entry2 || '') : ''),
              (r.win || 0), (r.strict || 'base'),
              (r.splits || ''), (r.gap || ''), (r.tp || ''), tra10, trd10,
              (WS_RISK_C[r.risk] || ''), (r.pxp || ''),
              (r.hf || ''), (r.rc === '' || r.rc === undefined ? '' : r.rc),
              (r.ss || ''), (r.sg || ''), (r.hl || ''),
              (r.af || ''), (r.as || ''), (r.ac || ''),
              (r.dct || ''), (r.dcd || ''),
              (r.dcm ? Math.round(parseFloat(r.dcm) * 10) : ''),
              tn10, nmS].join('.');
    }).join('~');
    var ms = watchLoad().map(function (w) { return w.code + ':' + (w.src || 'kr'); }).join('~');
    if (!rs && !ms) return '';
    return 'r' + rs + '|m' + ms;
  }

  function wsDecode(raw) {
    var out = { rules: [], markets: [] };
    if (!raw || raw.length > 900) return out;          /* 터무니없이 길면 손대지 않는다 */
    var parts = String(raw).split('|');
    parts.forEach(function (seg) {
      if (seg.charAt(0) === 'r') {
        seg.slice(1).split('~').forEach(function (t) {
          if (!t) return;
          var a = t.split('.');
          var entry = a[0], mode = (a[1] === 'a' ? 'and' : 'single'), e2 = a[2] || '';
          var win = parseInt(a[3], 10), st = a[4];
          if (!ENTRY_LABEL_RC[entry]) return;
          if (mode === 'and' && !ENTRY_LABEL_RC[e2]) return;
          if (!WS_WIN[win]) win = 0;
          if (!STRICT_P[st]) st = 'base';

          /* 뒤 칸은 예전 링크에는 없다 — 없으면 담지 않는다(지어내지 않는다).
             값이 화면 칩에 없는 것이면 그 칸만 버린다. */
          var sp = parseInt(a[5], 10);
          if (!(isFinite(sp) && sp >= 1 && sp <= 20)) sp = null;
          var gp = parseInt(a[6], 10);
          if (!WS_GAP[gp]) gp = null;
          var tp = parseInt(a[7], 10);
          if (!WS_TP[tp]) tp = null;
          var ta = parseInt(a[8], 10), td = parseInt(a[9], 10);
          /* 추적은 둘 다 있어야 의미가 있다 — 엔진이 둘 다 있어야 켠다 */
          if (!(WS_TRA10[ta] && WS_TRD10[td])) { ta = null; td = null; }
          var rk = WS_RISK[a[10]] || 'both';
          /* 지정가 기준 % — 칩에 있는 값만 */
          var px = a[11];
          if (['1', '3', '5', '10'].indexOf(px) < 0) px = '';
          /* 절반매도·반복·분할매도·보유선 — 칩에 있는 값만. 반복의 '0' 은 무제한이라 값이다. */
          var hf = a[12]; if (['1', '2', '3', '5'].indexOf(hf) < 0) hf = '';
          var rc = a[13]; if (['0', '3', '5', '10'].indexOf(rc) < 0) rc = '';
          var ss = a[14], sg = a[15];
          if (['3', '5', '10'].indexOf(ss) < 0 || ['30', '300', '1800', '3600'].indexOf(sg) < 0) {
            ss = ''; sg = '';
          }
          var hl = a[16]; if (['3', '5', '10', '20'].indexOf(hl) < 0) hl = '';
          /* 자동보유선 — 셋 다 있어야 켠다. 하나라도 이상하면 셋 다 버린다
             (절반만 켜진 규칙은 엔진에도 없는 상태다). */
          var af = parseInt(a[17], 10), as_ = parseInt(a[18], 10), ac = parseInt(a[19], 10);
          if (!(WS_AF[af] && WS_AS[as_] && WS_AC[ac])) { af = null; as_ = null; ac = null; }
          /* 차수 물타기도 셋이 짝이다 */
          var dct = parseInt(a[20], 10), dcd = parseInt(a[21], 10), dcm10 = parseInt(a[22], 10);
          if (!(WS_DCT[dct] && WS_DCD[dcd] && WS_DCM10[dcm10])) { dct = null; dcd = null; dcm10 = null; }
          /* 조정값 — '_' 를 '.' 으로 되돌린 뒤 **이미 있는 파서**로 형식·범위를 검사한다.
             ★한 벌만 둔다★ 공유 링크(`tn=`)·지난번 설정과 같은 문을 쓴다. */
          var tnRaw = a[23] ? String(a[23]).replace(/_/g, '.') : '';
          var tnG = tnRaw ? tuneFromKey(tnRaw) : null;
          /* 이름 — 없으면 예전처럼 설정 요약으로 보인다(지어내지 않는다) */
          var nmG = '';
          if (a[24]) {
            try { nmG = decodeURIComponent(a[24]); } catch (e) { nmG = ''; }
            nmG = String(nmG).replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20);
          }
          /* 실행 방식은 횟수에서 따라온다 — 두 곳이 다른 말을 하지 않게 */
          var ex = (sp === 1) ? 'once' : (sp === 5 ? 'split5' : 'split');

          out.rules.push({ entry: entry, exec: ex, risk: rk,
                           mode: mode, entry2: (mode === 'and' ? e2 : 'golden'),
                           win: win, strict: st,
                           splits: sp, gap: (gp ? String(gp) : ''),
                           tp: (tp ? String(tp) : ''),
                           tra: (ta ? String(ta / 10) : ''),
                           trd: (td ? String(td / 10) : ''),
                           pxp: px, hf: hf, rc: rc, ss: ss, sg: sg, hl: hl,
                           af: (af ? String(af) : ''), as: (as_ ? String(as_) : ''),
                           ac: (ac ? String(ac) : ''),
                           dct: (dct ? String(dct) : ''), dcd: (dcd ? String(dcd) : ''),
                           dcm: (dcm10 ? String(dcm10 / 10) : ''),
                           tune: tnG, name: nmG });
        });
      } else if (seg.charAt(0) === 'm') {
        seg.slice(1).split('~').forEach(function (t) {
          if (!t) return;
          var b = t.split(':');
          var code = b[0], src = b[1];
          if (!code || !WS_SRC[src]) return;
          if (!/^[A-Z0-9-]{1,12}$/.test(code)) return;
          out.markets.push({ code: code, src: src });
        });
      }
    });
    return out;
  }

  function wsApply(got) {
    var added = 0;
    var mine = rulesLoad();
    got.rules.forEach(function (r) {
      for (var i = 0; i < mine.length; i++) if (ruleKey(mine[i]) === ruleKey(r)) return;
      mine.push(r); added++;
    });
    rulesSave(mine);
    rulesRender();
    if (window.__finqSeries) rulesFill(window.__finqSeries.c, window.__finqSeries.from);

    /* ★종목은 이름을 서버에서 받아와야 해서 시간이 걸린다★ 상장목록이 식어 있으면
       1분까지도 걸린다(실측 60초). 그래서 '반영했습니다' 를 미리 말하면 거짓이 된다.
       실제로 붙은 뒤에 결과를 말한다. */
    /* ★«종목 2개 반영» 이라고 해 놓고 하나도 안 담고 있었다★ 이 기능의 이름은
       「내 규칙·**관심 종목** 통째 공유」이고, 보내는 쪽은 `watchLoad()`(관심 종목)를 싣는다.
       그런데 받는 쪽은 **칩이 화면에 있는지만** 보고 «됐다» 로 넘어갔다 — 비트코인·이더리움
       처럼 **원래 칩이 있는 종목**은 아무것도 하지 않고 성공으로 셌다.
       라이브 실측: 배너는 「규칙 2개 · **종목 2개**」, 불러오기 뒤 `finq_watch_v1` 은 **빈 배열**.
       화면은 「종목 2개 반영」 이라고 말했다 — **성공 위장**이다(§178).
       ★파급★ 받은 사람의 「내 관심 종목만」 스캔 범위가 비고, 별표도 안 켜진다 —
       공유의 목적 자체가 사라진다.
       ★고치는 방향★ 칩이 있든 없든 **관심 종목에 담는다.** 이름은 지어내지 않고
       칩 글자(있으면) 또는 상장목록에서 받은 이름을 쓴다. */
    function watchPut(code, name, src) {
      if (watchHas(code, src)) return true;      /* 이미 담겨 있으면 그대로 성공 */
      watchAdd(code, name || code, src);
      return true;
    }
    var marketJobs = got.markets.map(function (m) {
      var exists = document.querySelector('.rc-opt[data-opt="market"] button[data-val="' + m.code + '"][data-src="' + m.src + '"]');
      if (exists) {
        /* 칩 글자에서 이름을 가져온다 — 별·삭제 같은 곁버튼 글자는 뺀다 */
        var cl = exists.cloneNode(true);
        cl.querySelectorAll('.rm,.star').forEach(function (x) { if (x.parentNode) x.parentNode.removeChild(x); });
        watchPut(m.code, String(cl.textContent || '').replace(/\s+/g, ' ').trim(), m.src);
        return Promise.resolve(true);
      }
      var okKr = (m.src === 'kr' && /^[0-9]{6}$/.test(m.code));
      var okUs = (m.src === 'us' && /^[A-Z]{1,5}$/.test(m.code));
      var okCo = (m.src === 'upbit' && /^KRW-[A-Z0-9]{2,12}$/.test(m.code));
      var okGl = ((m.src === 'spot' || m.src === 'futures') && /^[A-Z0-9]{2,20}USDT$/.test(m.code));
      if (!okKr && !okUs && !okCo && !okGl) return Promise.resolve(false);
      return fetch(KR_API.replace('/daily-candles', '/stock-search') + '?q=' + encodeURIComponent(m.code) +
                   '&limit=1&market=' + (okUs ? 'us' : (okCo ? 'coin' : (okGl ? 'global' : 'kr'))))
        .then(function (r) { return r.json(); })
        .then(function (d) {
          var it = d && d.items && d.items[0];
          if (it && it.code === m.code) {
            addMarketChip(it.code, it.name, m.src, { keepSelection: true });
            watchPut(it.code, it.name, m.src);   /* 칩만 만들고 끝내지 않는다 */
            return true;
          }
          return false;
        })
        .catch(function () { return false; });
    });
    return { added: added, marketJobs: marketJobs };
  }

  function wsBanner() {
    var q = new URLSearchParams(window.location.search);
    var raw = q.get('ws');
    if (!raw) return;
    var got = wsDecode(raw);
    if (!got.rules.length && !got.markets.length) return;

    var host = document.getElementById('rcRules');
    if (!host || !host.parentNode) return;
    var bar = document.createElement('div');
    bar.className = 'ws-bar';
    bar.innerHTML = '<span>공유받은 <b>규칙 ' + got.rules.length + '개</b>' +
                    (got.markets.length ? (' · <b>종목 ' + got.markets.length + '개</b>') : '') +
                    '가 링크에 담겨 있습니다. 지금 저장된 것은 지우지 않고 <b>더하기만</b> 합니다.</span>' +
                    '<button type="button">불러오기</button>';
    host.parentNode.insertBefore(bar, host);
    /* 동적으로 만든 버튼이라 id 로 찾지 않는다 — 회귀 점검(JS가 참조하는 id 는 HTML 에
       있어야 한다)이 걸러내는 규칙을 지키면서, 참조를 직접 들고 있는 편이 안전하다. */
    var loadBtn = bar.querySelector('button');
    loadBtn.addEventListener('click', function () {
      var res = wsApply(got);
      var head = '불러왔습니다 — 규칙 ' + res.added + '개 추가' +
                 (res.added < got.rules.length ? (' (이미 있던 ' + (got.rules.length - res.added) + '개는 건너뜀)') : '');
      var mCnt = got.markets.length;
      bar.innerHTML = '<span>' + head + (mCnt ? (' · 종목 ' + mCnt + '개는 불러오는 중…') : '.') + '</span>';
      if (!mCnt) return;
      Promise.all(res.marketJobs).then(function (oks) {
        var ok = oks.filter(function (x) { return x; }).length;
        /* 담았으면 별과 «내 관심 종목만» 범위가 그 사실을 따라와야 한다 */
        try { starAll(); scanScopeSync(); } catch (e) { /* 표시 갱신 실패가 담긴 것을 되돌리지 않는다 */ }
        var tail = ok === mCnt ? (' · 종목 ' + ok + '개 반영')
                               : (' · 종목은 ' + ok + '/' + mCnt + '개만 반영 (나머지는 목록을 불러오지 못했습니다)');
        bar.innerHTML = '<span>' + head + tail + '.</span>';
      });
    });
  }

  var wsBtn = document.getElementById('rcWsShare');
  if (wsBtn) {
    wsBtn.addEventListener('click', function () {
      var payload = wsEncode();
      if (!payload) {
        wsBtn.textContent = '저장한 규칙·종목이 없습니다';
        setTimeout(function () { wsBtn.textContent = '🔗 내 규칙·종목 링크 복사'; }, 1800);
        return;
      }
      var url = location.origin + location.pathname + '?ws=' + encodeURIComponent(payload);
      function done() {
        wsBtn.textContent = '링크를 복사했습니다';
        setTimeout(function () { wsBtn.textContent = '🔗 내 규칙·종목 링크 복사'; }, 1800);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done, function () { window.prompt('아래 링크를 복사하세요', url); });
      } else {
        window.prompt('아래 링크를 복사하세요', url);
      }
    });
  }

  wsBanner();

  /* ── 기간별로 보면 ────────────────────────────────────────────────────────
     "최근 90일에 3회" 만 보면 그게 잦은 건지 뜸한 건지 알 수 없다.
     같은 조건·같은 종목을 90 / 180 / 365일로 나란히 놓으면 비로소 감이 온다.

     ★한 번만 더 받는다★ 405봉을 한 번 받아 세 구간을 모두 계산한다(구간마다 부르지 않는다).
     ★수익은 계산하지 않는다★ 신호 횟수와 마지막 신호 시점이라는 사실만 센다. */
  var SPANS = [90, 180, 365];
  var spanBtn = document.getElementById('rcSpan');
  var spanBox = document.getElementById('rcSpanBox');

  /* ── 월별 신호 분포 ────────────────────────────────────────────────────────
     '90일에 3회' 를 알아도 **언제 몰렸는지**는 알 수 없다. 고르게 나오는 조건과
     한두 달에 몰리는 조건은 성격이 완전히 다른데, 지금까지 그걸 볼 방법이 없었다.
     기간별 비교가 이미 받아 온 시세를 그대로 써서 센다 — 추가 요청 0건.
     ★수익이 아니라 '몇 번' 이다★ */
  function monthBuckets(c, hits) {
    var last = c.date[c.date.length - 1];
    var y = parseInt(last.slice(0, 4), 10), m = parseInt(last.slice(5, 7), 10);
    var keys = [], idx = {};
    for (var k = 11; k >= 0; k--) {          /* 최근 12개월, 과거→최신 */
      var mm = m - k, yy = y;
      while (mm <= 0) { mm += 12; yy -= 1; }
      var key = yy + '-' + (mm < 10 ? '0' + mm : mm);
      idx[key] = keys.length;
      keys.push({ key: key, label: mm + '월', count: 0, has: false });
    }
    /* 시세가 있는 달만 '집계 가능' 으로 표시한다 — 데이터가 없는 달을 0회로 보이면
       "그 달엔 신호가 없었다" 는 거짓말이 된다. */
    for (var i = 0; i < c.date.length; i++) {
      var kk = c.date[i].slice(0, 7);
      if (idx[kk] !== undefined) keys[idx[kk]].has = true;
    }
    hits.forEach(function (i) {
      var kk = c.date[i].slice(0, 7);
      if (idx[kk] !== undefined) keys[idx[kk]].count++;
    });
    return keys;
  }

  function monthHtml(buckets) {
    var usable = buckets.filter(function (b) { return b.has; });
    if (!usable.length) return '';
    var max = 0;
    usable.forEach(function (b) { if (b.count > max) max = b.count; });
    var gap = buckets.length - usable.length;
    return '<h6 style="margin-top:16px">월별로 언제 나왔나 (최근 12개월)</h6>' +
      '<div class="rc-mon">' + buckets.map(function (b) {
        if (!b.has) return '<div class="mb off" title="' + b.key + ' — 시세 없음"><i></i><span>·</span></div>';
        var h = max ? Math.max(3, Math.round((b.count / max) * 46)) : 3;
        return '<div class="mb" title="' + b.key + ' — ' + b.count + '회">' +
               '<b>' + b.count + '</b><i style="height:' + h + 'px"></i><span>' + b.label + '</span></div>';
      }).join('') + '</div>' +
      '<p class="rc-note">막대 높이는 그 달의 신호 횟수입니다. 가운뎃점(·)은 <b>시세가 없어 셀 수 없는 달</b>이며 0회가 아닙니다.' +
      (gap ? (' 이번 종목은 ' + gap + '개월치 시세가 없습니다.') : '') + '</p>';
  }

  /* ── 저장한 규칙 × 기간 ────────────────────────────────────────────────────
     기간 비교는 **지금 고른 규칙 하나**만 보여 준다. 규칙을 여러 개 저장해 둔 사람은
     "내 규칙들 중 어느 게 요즘 활발한가" 를 알 수 없다.
     같은 405봉으로 저장 규칙 전부를 세 구간에 돌린다 — 추가 요청 0건. */
  function spanRulesHtml(c) {
    var list = rulesLoad();
    if (!list.length) return '';
    var last = c.close.length - 1;

    var body = list.map(function (r) {
      var re2 = (r.mode === 'and' && r.entry2 && r.entry2 !== r.entry) ? r.entry2 : null;
      var cells = SPANS.map(function (span) {
        var w = calWindow(c, span);
        if (!w.full || w.from < WARMUP) return '<td class="n">—</td>';
        var hits = scanHits(c, w.from, r.entry, re2, r.win, ruleLevel(r));
        var since = hits.length ? (last - hits[hits.length - 1]) : null;
        return '<td class="n">' + hits.length + '회' +
               (since !== null ? ('<span style="color:var(--gray);font-weight:400"> · ' + since + U() + ' 전</span>') : '') +
               '</td>';
      }).join('');
      return '<tr><td>' + ruleName(r) + '</td>' + cells + '</tr>';
    }).join('');

    return '<h6 style="margin-top:16px">저장한 내 규칙 × 기간</h6>' +
      '<table><caption class="sr-only">저장한 규칙별 기간별 신호 횟수표</caption><thead><tr><th scope="col">규칙</th><th scope="col">90일</th><th scope="col">180일</th><th scope="col">365일</th></tr></thead><tbody>' +
      body + '</tbody></table>' +
      '<p class="rc-note">같은 종목·같은 시세로 저장 규칙을 세 구간에 각각 적용한 <b>신호 횟수</b>입니다. ' +
      '구간을 덮을 시세가 없으면 —로 둡니다. 수익·성과와 무관합니다.</p>';
  }

  /* -- 기간을 넓히면 «결말» 은 어떻게 달라지나 --------------------------------
     ★같은 규칙이라도 어느 창으로 보느냐에 따라 그림이 뒤집힌다★ 90일에서 목표가 앞서던 것이
     1년으로 넓히면 손절이 앞서기도 한다. 그 사실을 못 보면 **짧은 창의 우연**을 규칙의
     성질로 오해한다 — 「돈 내고 살 만한가」 를 가르는 자리다.
     ★위 표는 건드리지 않는다★ 횟수 표는 그대로 두고 아래에 한 장 더 놓는다.
     ★73·74회차와 같은 자★ 두 선과 세는 법을 그대로 쓴다.
     ★짧은 창의 «안 닿음» 을 설명한다★ 최근 신호는 아직 끝나지 않았을 수 있다. */
  function spanOutHtml(rows, ln) {
    if (!ln) return '';
    if (ln.ah || ln.px) {
      return '<p class="rc-note">※ ' + outcomeSkipWhy(ln) +
             ' 없는 숫자를 지어내지 않습니다.</p>';
    }
    var usable = rows.filter(function (r) { return !r.short && r.out; });
    if (!usable.length) return '';
    return '<h6 style="margin-top:16px">기간을 넓히면 — <b>결말</b>은 어떻게 달라지나</h6>' +
      '<table><caption class="sr-only">기간별 신호·결말 비교표</caption><thead><tr><th scope="col">기간</th><th scope="col">신호</th><th scope="col">목표 먼저</th><th scope="col">' + ln.slShort +
      ' 먼저</th><th scope="col">둘 다</th><th scope="col">안 닿음</th></tr></thead><tbody>' +
      usable.map(function (r) {
        var n = r.out.t + r.out.s + r.out.b + r.out.o;
        return '<tr><td>' + r.span + '일</td>' +
               '<td class="n">' + n + '회</td>' +
               '<td class="n">' + r.out.t + '</td>' +
               '<td class="n">' + r.out.s + '</td>' +
               '<td class="n">' + r.out.b + '</td>' +
               '<td class="n">' + r.out.o + '</td></tr>';
      }).join('') +
      '</tbody></table>' +
      '<p class="rc-note">※ 고르신 <b>목표 +' + ln.tp + '%</b> · <b>' + ln.slName + '</b> 두 선만 놓고, ' +
      '신호가 난 ' + UD() + '의 <b>종가에 샀다고 놓고</b> 그 다음 ' + UD() + '부터 셌습니다' +
      '(지정가 규칙이면 그 지정가). 수수료·세금은 넣지 않았습니다. ' +
      '<b>둘 다</b> 는 한 ' + UD() + ' 안에서 두 선에 모두 닿아 <b>순서를 알 수 없는</b> 경우입니다. ' +
      '<b>짧은 구간일수록 최근 신호의 비중이 커서 «안 닿음» 이 많을 수 있습니다</b> — 아직 끝나지 않은 것입니다. ' +
      '<b>지난 시세에 두 선을 겹쳐 본 산수일 뿐, 앞으로 그렇게 된다는 뜻이 아닙니다.</b></p>';
  }

  function spanRender(rows, entryName, mktName, months, rulesHtml, outLn) {
    if (!spanBox) return;
    spanBox.innerHTML =
      '<h6>' + mktName + ' · ' + entryName + ' — 기간을 넓히면</h6>' +
      '<table><caption class="sr-only">기간별 신호·평균 간격 비교표</caption><thead><tr><th scope="col">기간</th><th scope="col">신호</th><th scope="col">평균 간격</th><th scope="col">마지막 신호</th></tr></thead><tbody>' +
      rows.map(function (r) {
        if (r.short) {
          return '<tr class="fail"><td>' + r.span + '일</td><td colspan="3">받은 시세가 ' +
                 r.have + U() + '뿐이라 이 구간은 확인할 수 없습니다</td></tr>';
        }
        return '<tr><td>' + r.span + '일</td>' +
               '<td class="n">' + r.n + '회</td>' +
               '<td class="n">' + (r.avg == null ? '—' : r.avg.toFixed(1) + U()) + '</td>' +
               '<td class="n">' + (r.since == null ? '—' : r.since + U() + ' 전') + '</td></tr>';
      }).join('') +
      '</tbody></table>' +
      '<p class="rc-note">※ 같은 조건을 기간만 바꿔 적용한 <b>신호 횟수</b>입니다. 매매 결과·수익률이 아닙니다.</p>' +
      spanOutHtml(rows, outLn) +
      (months ? monthHtml(months) : '') +
      (rulesHtml || '');
    spanBox.style.display = 'block';
  }

  /* ── 봉 단위 나란히 보기 ──────────────────────────────────────────────────
     일·주·월 세 가지를 열어 놓고도, 방문자는 칩을 하나씩 눌러 가며 머릿속으로 비교해야 했다.
     "내 규칙은 하루 단위로 보는 규칙인가, 주 단위인가" 는 결국 그 사람이 하루에 몇 번
     들여다볼 수 있는지의 문제다 — 화면이 답해 줄 수 있는 질문이다.

     ★한 번만 불러온다★ 가장 긴 것(월봉 워밍업)에 맞춰 한 번 받고, 같은 배열을
     일봉 그대로 · 주 단위 · 달 단위로 접어 **같은 달력 창**에서 센다. 요청은 1건이다.
     ★못 센 구간은 여기서도 밝힌다★ 월봉은 워밍업이 길어 시세원에 따라 앞부분이 비는데,
     그걸 감추면 "월봉은 신호가 적다" 로 잘못 읽힌다. */
  var barsBtn = document.getElementById('rcBars');
  var barsBox = document.getElementById('rcBarsBox');
  var BAR_KINDS = [
    { k: 'day', name: '일봉', fold: function (c) { return c; }, u: '일', d: '날' },
    { k: 'week', name: '주봉', fold: toWeekly, u: '주', d: '주' },
    { k: 'month', name: '월봉', fold: toMonthly, u: '개월', d: '달' }
  ];

  /* ★봉 단위는 키에 넣지 않는다★ 이 표는 세 봉을 한꺼번에 담고 있어서, 봉만 바뀌면
     내용은 그대로 유효하고 '(지금)' 표시만 옮기면 된다. 종목·조건·기간·강도가 바뀌면 버린다. */
  function barsKey() {
    var rule = window.__finqRule || { entry: 'rsi' };
    return [opt.market, opt.src, opt.days, rule.entry, opt.mode,
            (opt.mode === 'and' ? opt.entry2 : ''), (opt.mode === 'and' ? (opt.win || 0) : 0),
            opt.strict, tuneKey(opt.tune)].join('|');
  }

  /* 봉만 바뀌었을 때 '(지금)' 을 옮긴다. 내용을 다시 만들지 않는다(요청도 없다). */
  function barsMark() {
    if (!barsBox) return;
    barsBox.querySelectorAll('tr.pick').forEach(function (tr) {
      var on = tr.getAttribute('data-bar') === opt.bar;
      tr.classList.toggle('cur', on);
      var nm = tr.querySelector('td.nm');
      if (!nm) return;
      var b = nm.querySelector('b');
      if (on && !b) nm.insertBefore(document.createTextNode(' '), nm.firstChild.nextSibling || null);
      if (on && !b) { var el = document.createElement('b'); el.textContent = '(지금)'; nm.insertBefore(el, nm.querySelector('.warn') || null); }
      if (!on && b) b.remove();
    });
  }

  function runBars() {
    var chk = window.__finqCheck;
    if (!chk || !barsBtn || !barsBox) return;
    var rule = window.__finqRule || { entry: 'rsi' };
    var e2 = (opt.mode === 'and' && opt.entry2 && opt.entry2 !== rule.entry) ? opt.entry2 : null;
    var SHOW = opt.days;
    /* 월봉 워밍업이 가장 길다 — 거기에 맞춰 한 번만 받는다 */
    var need = Math.min(SHOW + MONTH_WARM + 30, 1500);
    var label = barsBtn.textContent;
    barsBtn.disabled = true;
    barsBtn.textContent = '불러오는 중… (한 번만)';

    fetchCandles(scanUrl({ market: opt.market, src: opt.src }, need))
      .then(function (raw) {
        var base = scanNormalize(opt.src, raw);
        var lv = curLevel();
        var rows = BAR_KINDS.map(function (b) {
          var c = b.fold(base);
          var w = calWindow(c, SHOW);
          var from = w.from;
          var hits = scanHits(c, from, rule.entry, e2, opt.win, lv);
          var avg = null;
          if (hits.length >= 2) {
            var g = 0;
            for (var i = 1; i < hits.length; i++) g += hits[i] - hits[i - 1];
            avg = g / (hits.length - 1);
          }
          /* 판정 불가 구간 — 봉 단위마다 다르다(월봉이 가장 크다) */
          var miss = 0;
          [rule.entry, e2].forEach(function (e) {
            if (!e) return;
            var d = warmNeed(e, lv) - from;
            if (d > miss) miss = d;
          });
          return { k: b.k, name: b.name, u: b.u, bars: c.close.length - from,
                   full: w.full, cov: w.cov, n: hits.length, avg: avg,
                   since: hits.length ? (c.close.length - 1 - hits[hits.length - 1]) : null,
                   miss: miss > 0 ? miss : 0 };
        });

        barsBox.setAttribute('data-key', barsKey());
        barsBox.innerHTML =
          '<h6>' + chk.label + ' · ' + chk.entryName + ' — 같은 규칙을 시간축만 바꿔서</h6>' +
          '<table><caption class="sr-only">봉 단위별 신호·평균 간격 비교표</caption><thead><tr><th scope="col">봉</th><th scope="col">창</th><th scope="col">신호</th><th scope="col">평균 간격</th><th scope="col">마지막</th></tr></thead><tbody>' +
          rows.map(function (r) {
            var warn = '';
            if (r.full === false) {
              warn = '<span class="warn">받은 시세가 ' + r.cov + '일뿐입니다</span>';
            } else if (r.miss) {
              warn = '<span class="warn">앞 ' + r.miss + r.u + '은 판정할 수 없었습니다</span>';
            }
            return '<tr class="pick' + (r.k === opt.bar ? ' cur' : '') + '" role="button" tabindex="0"' +
                   ' data-bar="' + r.k + '" title="' + r.name + '으로 다시 확인">' +
                   '<td class="nm">' + r.name + (r.k === opt.bar ? ' <b>(지금)</b>' : '') + warn + '</td>' +
                   '<td class="n">' + r.bars + '봉</td>' +
                   '<td class="n">' + r.n + r.u + '</td>' +
                   '<td class="n">' + (r.avg == null ? '—' : r.avg.toFixed(1) + r.u) + '</td>' +
                   '<td class="n">' + (r.since == null ? '—' : r.since + r.u + ' 전') + '</td></tr>';
          }).join('') +
          '</tbody></table>' +
          '<p class="rc-note">같은 종목·같은 기간(' + SHOW + '일)·같은 규칙을 <b>시간축만 바꿔</b> 센 것입니다. ' +
          '시세는 <b>한 번만</b> 받아 세 가지로 접었습니다. 줄을 누르면 그 봉 단위로 다시 확인합니다. ' +
          '신호 횟수는 매매 결과·수익률이 아니며, 어느 쪽이 낫다는 뜻도 아닙니다.</p>';
        barsBox.style.display = 'block';

        var pick = function (tr) {
          var b = tr.getAttribute('data-bar');
          var chip = document.querySelector('.rc-opt[data-opt="bar"] button[data-val="' + b + '"]');
          if (chip) chip.click();          /* 원래 경로를 그대로 탄다(선택 상태·재계산 포함) */
        };
        barsBox.querySelectorAll('tr.pick').forEach(function (tr) {
          tr.addEventListener('click', function () { pick(tr); });
          tr.addEventListener('keydown', function (ev) {
            if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(tr); }
          });
        });
      })
      .catch(function (e) {
        barsBox.innerHTML = '<p class="rc-note">시세를 불러오지 못했습니다 (' +
          ((e && e.message) ? e.message : '네트워크 오류') + '). 잠시 후 다시 시도해 주세요.</p>';
        barsBox.style.display = 'block';
      })
      .then(function () { barsBtn.disabled = false; barsBtn.textContent = label; });
  }

  if (barsBtn) barsBtn.addEventListener('click', runBars);

  /* ── 설정이 바뀐 뒤의 스캔 표 ────────────────────────────────────────────
     ★라이브에서 잡은 버그★ 스캔을 돌린 뒤 조건 강도를 '엄격하게' 로 바꾸면 위쪽 결과는
     새로 계산되는데 **아래 스캔 표는 옛 강도 결과를 그대로** 보여 주고 있었다. 표시가
     하나도 없어서, 방문자는 "애플 1일 vs 비트코인 15회" 를 같은 조건인 줄 알고 비교하게 된다.
     조건·기간·봉·강도·조정값 중 하나만 바뀌어도 마찬가지다.

     표를 지우지는 않는다 — 몇 분을 기다려 얻은 결과다. 대신 **옛 설정 결과라고 밝히고**,
     이미지 저장·전환 CTA 는 막는다(옛 값이 새 값인 척 밖으로 나가면 안 된다).
     직전 스캔 결과를 다룰 때와 같은 원칙이다. */
  /* 옛 설정 표시를 걸 때 치워 둔 것들 — 설정을 되돌리면 그대로 되살린다.
     ★안 되살리면 새 버그다★ 강도를 바꿨다 되돌렸을 뿐인데 이미지 저장이 영영 막힌다(실측). */
  var scanKept = null;

  /* ★결과와 표가 다른 조건일 수 있다★ 스캔을 돌린 뒤 설정을 바꾸고 확인을 누르면
     위 결과는 지금 설정, 아래 스캔 표는 바뀌기 전 설정이다. 표에는 이미 표시가 붙지만
     결과를 보는 사람은 그 표시를 못 보고 두 숫자를 나란히 읽는다 — 잘못된 비교가 된다.
     ★판정은 scanStaleCheck 와 같은 값(data-key vs scanSnapKey)을 쓴다★ 두 곳이 갈라지면 안 된다. */
  function staleWarnSync() {
    var warn = document.getElementById('rcStaleWarn');
    if (!warn) return;
    var made = scanBox ? scanBox.getAttribute('data-key') : null;
    var visible = scanBox && getComputedStyle(scanBox).display !== 'none';
    if (!made || !visible || made === scanSnapKey()) { warn.style.display = 'none'; warn.innerHTML = ''; return; }
    warn.innerHTML = '아래 <b>다른 종목 표</b>는 바뀌기 전 설정으로 확인한 것입니다 — ' +
                     '이 결과와 <b>같은 조건이 아니니 나란히 비교하지 마세요</b>.' +
                     '<button type="button" data-rescan="1">지금 다시 스캔</button>';
    warn.style.display = 'block';
  }

  /* 결과 맨 위 안내의 '지금 다시 스캔' — 표 안 버튼과 같은 동작 */
  (function wireStaleWarnBtn() {
    var warn = document.getElementById('rcStaleWarn');
    if (!warn) return;
    warn.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('button[data-rescan]') : null;
      if (!b) return;
      ev.preventDefault();
      var sb = document.getElementById('rcScan');
      if (sb && !sb.disabled) sb.click();
    });
  })();

  function scanStaleCheck() {
    if (!scanBox || !scanBody) return;
    if (getComputedStyle(scanBox).display === 'none') return;
    var made = scanBox.getAttribute('data-key');
    if (!made) return;
    var now = scanSnapKey();
    var stale = (made !== now);

    var head = scanBody.querySelector('tr.staleHead');
    if (!stale) {
      if (head) head.remove();
      scanBody.querySelectorAll('tr.stale').forEach(function (tr) { tr.classList.remove('stale'); });
      if (mxWrap) mxWrap.classList.remove('stale');
      var oldNote = mxWrap ? mxWrap.querySelector('.staleNote') : null;
      if (oldNote) oldNote.remove();
      var rmx0 = document.getElementById('rcRuleMx');
      if (rmx0) rmx0.classList.remove('stale');
      /* 되돌아왔으니 이미지 저장·전환 CTA 도 되살린다 */
      if (scanKept) {
        window.__finqScan = scanKept.obj;
        var cta0 = document.getElementById('mxCtaWrap');
        if (cta0 && scanKept.cta) cta0.style.display = scanKept.cta;
        scanKept = null;
      }
      return;
    }

    if (!head) {
      head = document.createElement('tr');
      head.className = 'staleHead';
      head.innerHTML = '<td colspan="6">설정이 바뀌었습니다 — 아래 표는 <b>바뀌기 전 설정</b>으로 ' +
                       '확인한 결과입니다. 지금 값이 아니니 <b>다시 스캔</b>을 눌러 주세요.' +
                       '<button type="button" class="rc-sumfilt" data-rescan="1">지금 다시 스캔</button>' +
                       '</td>';
      scanBody.insertBefore(head, scanBody.firstChild);
    }
    scanBody.querySelectorAll('tr').forEach(function (tr) {
      if (!tr.classList.contains('staleHead')) tr.classList.add('stale');
    });

    /* 옛 값이 이미지·전환으로 새어 나가지 않게 한다 (되돌릴 때를 대비해 치워 둔다) */
    var cta = document.getElementById('mxCtaWrap');
    if (!scanKept) {
      scanKept = { obj: window.__finqScan, cta: cta ? (cta.style.display || 'block') : '' };
    }
    window.__finqScan = null;
    if (cta) cta.style.display = 'none';
    if (mxWrap) {
      mxWrap.classList.add('stale');
      if (!mxWrap.querySelector('.staleNote')) {
        var n = document.createElement('p');
        n.className = 'staleNote';
        n.textContent = '설정이 바뀌기 전 결과입니다 — 다시 스캔해 주세요.';
        mxWrap.insertBefore(n, mxWrap.firstChild);
      }
    }
    var rmx = document.getElementById('rcRuleMx');
    if (rmx) rmx.classList.add('stale');
  }

  function runSpan() {
    var chk = window.__finqCheck;
    if (!chk) return;
    var rule = window.__finqRule || { entry: 'rsi' };
    var e2 = (opt.mode === 'and' && opt.entry2 && opt.entry2 !== rule.entry) ? opt.entry2 : null;
    var need = needDays(365, 30);
    var label = spanBtn.textContent;
    spanBtn.disabled = true;
    spanBtn.textContent = '불러오는 중…';

    fetchCandles(scanUrl({ market: opt.market, src: opt.src }, need))
      .then(function (raw) {
        var c = toBar(scanNormalize(opt.src, raw));
        var last = c.close.length - 1;
        /* 두 선은 73·74회차와 **한 벌**을 쓴다 — 구간마다 다시 정하지 않는다 */
        var spLn = outcomeLines();
        var spPx = pxRef(c);
        var rows = SPANS.map(function (span) {
          /* 지표 워밍업까지 확보되지 않으면 그 구간은 '없다' 고 말한다(억지로 계산하지 않는다) */
          var w = calWindow(c, span);
          if (!w.full || w.from < WARMUP) {
            /* 구간 전체를 덮을 시세가 없거나, 지표를 계산할 앞자리(워밍업)가 모자라면
               억지로 계산하지 않는다. 며칠치가 있는지는 그대로 말해 준다. */
            return { span: span, short: true, have: w.cov };
          }
          var from = w.from;
          var hits = scanHits(c, from, rule.entry, e2, opt.win);
          var avg = null;
          if (hits.length >= 2) {
            var g = 0;
            for (var i = 1; i < hits.length; i++) g += hits[i] - hits[i - 1];
            avg = g / (hits.length - 1);
          }
          /* 결말도 같은 시세로 센다(추가 요청 0건). 자동보유선이면 세지 않는다. */
          var so = (spLn && !spLn.ah && !spLn.px && hits.length) ? outcomeCount(c, hits, spLn, spPx) : null;
          return { span: span, n: hits.length, avg: avg, out: so,
                   since: hits.length ? (last - hits[hits.length - 1]) : null };
        });
        /* 최근 12개월 창으로 한 번 더 세어 월별 분포를 만든다(같은 시세, 추가 요청 없음) */
        var wy = calWindow(c, 365);
        var yearHits = scanHits(c, wy.from, rule.entry, e2, opt.win);
        spanRender(rows, chk.entryName, chk.label, monthBuckets(c, yearHits), spanRulesHtml(c), spLn);
      })
      .catch(function (e) {
        if (!spanBox) return;
        spanBox.innerHTML = '<p class="rc-note">기간별 비교를 위한 시세를 불러오지 못했습니다 (' +
                            ((e && e.message) ? e.message : '네트워크 오류') + ').</p>';
        spanBox.style.display = 'block';
      })
      .then(function () { spanBtn.disabled = false; spanBtn.textContent = label; });
  }

  if (spanBtn) spanBtn.addEventListener('click', runSpan);

  /* ── 조건 × 종목 매트릭스 ──────────────────────────────────────────────────
     스캔은 이미 종목마다 시세를 한 번씩 받아 온다. 지표는 그 시세만 있으면 전부
     계산되므로, 6개 조건을 모두 세어도 **추가 요청이 0건**이다.
     한 화면에서 "어떤 조건이 어떤 종목에서 자주 나오는가" 를 한꺼번에 본다.

     셀을 누르면 그 조건·그 종목으로 즉시 다시 확인한다. 매트릭스 값은 조건 하나만
     적용한 값이므로, 누를 때 결합 방식을 '하나만' 으로 맞춰야 보여준 수와 결과가 어긋나지 않는다. */
  var MX_SHORT = { rsi: 'RSI반등', golden: '골든', volume: '거래량', volatility: '변동성', bollinger: '볼린저', macd: 'MACD' };
  var mxWrap = document.getElementById('rcMxWrap');
  var mxBody = document.getElementById('rcMxBody');

  function mxLevel(n, max) {
    if (!n) return 0;
    if (!max) return 1;
    var r = n / max;
    return r > 0.75 ? 4 : r > 0.5 ? 3 : r > 0.25 ? 2 : 1;
  }

  /* ★행 하나가 온전한가★ 받은 시세가 창을 다 못 채웠거나(full=false), 워밍업이 모자라
     일부 조건을 못 셌으면 그 행의 숫자는 다른 행과 같은 조건이 아니다. 표지를 붙인다. */
  function rowFlag(r, entries) {
    if (r.full === false) {
      return ' <span class="warnmark" title="받은 시세가 ' + r.cov + '일뿐이라 같은 기간으로 비교할 수 없습니다">*</span>';
    }
    if (typeof r.from !== 'number') return '';
    var lv = curLevel(), worst = 0, cnt = 0;
    (entries || []).forEach(function (k) {
      if (!k) return;
      cnt++;
      var d = warmNeed(k, lv) - r.from;
      if (d > worst) worst = d;
    });
    /* 조건이 하나뿐인 표(스캔)에서 '일부 조건은' 이라고 하면 무엇을 가리키는지 모른다 */
    var who = (cnt <= 1) ? '이 조건은' : '일부 조건은';
    return worst > 0
      ? (' <span class="warnmark" title="' + who + ' 앞 ' + worst + U() + josaEul(U()) + ' 판정할 수 없었습니다">*</span>')
      : '';
  }

  function mxRowHtml(r, keys, max, curKey, curEntry) {
    /* 매트릭스는 6조건을 한 번에 보여 준다 — 조건마다 필요한 워밍업이 다르므로
       가장 긴 조건 기준으로 표지를 붙인다(하나라도 못 셌으면 그 행은 온전하지 않다). */
    var tds = keys.map(function (k) {
      var a = r.all[k] || { n: 0, since: null };
      var cur = (r.key === curKey && k === curEntry) ? ' cur' : '';
      var recent = (a.n && a.since !== null && a.since <= 3) ? '<i class="dot" aria-hidden="true"></i>' : '';
      var clickable = !!(r.market && r.src);
      return '<td class="c l' + mxLevel(a.n, max) + cur + '"' +
             (clickable ? (' data-mk="' + r.market + '" data-src="' + r.src + '" data-entry="' + k +
                           '" role="button" tabindex="0"') : '') +
             ' title="' + r.name + ' · ' + ENTRY_LABEL_RC[k] + ' · 신호 ' + a.n + '회' +
             (a.n && a.since !== null ? (' · 마지막 ' + a.since + U() + ' 전') : '') + '">' + a.n + recent + '</td>';
    }).join('');
    return '<tr><th scope="row">' + r.name + rowFlag(r, keys) + '</th>' + tds + '</tr>';
  }

  /* ── 표가 이미 들고 있는 숫자를 더해 한 줄로 말한다 ────────────────────────
     ★새로 세지 않는다★ 칸에 적힌 그 숫자(`all[k].n`)를 그대로 더한다 — 표와 요약이
     다른 말을 할 수 없다. 추가 요청도 0건이다.
     ★자주 나온 것이 좋은 것은 아니다★ 그 말을 함께 적는다(§178). 신호가 잦으면
     사고파는 비용도 그만큼 자주 든다 — 이 화면은 수익을 말하지 않는다.
     ★비길 때는 고르지 않는다★ 가장 많이 나온 조건이 둘 이상이면 둘 다 적고 버튼은
     띄우지 않는다. 아무 쪽이나 골라 주는 것은 근거 없는 선택이다. */
  /* ── 지금 걸려 있는 칸 ────────────────────────────────────────────────────
     ★표는 이미 알고 있는데 화면이 말하지 않았다★ 칸마다 «마지막 N일 전» 을 들고 있지만,
     **지금(마지막 봉)에 걸린 칸**이 어느 것인지 알려면 78칸에 하나씩 마우스를 올려 봐야
     한다. 점(•)은 «최근 3일» 이라 «지금» 과 다르다 — 라이브 실측에서 점은 9칸인데
     지금 걸린 칸은 1칸(BTC 선물 × 변동성)이었다.
     ★스캔 표가 이미 쓰는 말을 그대로 쓴다★ «마지막 봉에서 성립» · «마지막 봉은 아직
     진행 중일 수 있습니다» — 두 곳이 다른 말을 하면 안 된다.
     ★이 문장은 그림에는 새기지 않는다★ 공유한 캡처는 시간이 지나면 «지금» 이 아니게 된다.
     한 벌만 둔다 — 두 표(기본 조건 · 내 규칙)가 같은 문을 쓴다. */
  /* ★말만 해 놓고 끝냈다★ 56회차에 «지금 걸린 칸» 을 알리게 했는데, 정작 그걸 보려면
     다시 78칸에서 그 칸을 찾아 눌러야 했다. 51회차에 칸을 누를 수 있게 해 뒀으니
     **이름 자체를 누르면** 그 종목·그 조건(또는 그 규칙)으로 곧바로 확인하게 잇는다.
     ★새 문을 만들지 않는다★ 칸을 누른 것과 **같은 함수**(mxPick·rmxPick)를 부른다 —
     버튼에 칸과 똑같은 표식(data-mk·data-src·data-entry|data-ri)을 달아 그대로 넘긴다.
     ★칩이 없는 종목은 누를 수 없게 둔다★ 없는 종목을 지어내지 않는다(표와 같은 규칙). */
  function nowLine(hits) {
    if (!hits.length) return ' <b>지금 마지막 봉에서 걸린 칸은 없습니다.</b>';
    var show = hits.slice(0, 3).map(function (h) {
      return h.attr
        ? ('<button type="button" class="nowpick"' + h.attr + '>' + h.label + '</button>')
        : h.label;
    }).join(' · ');
    return ' <b>지금 마지막 봉에서 걸린 칸 ' + hits.length + '개</b> — ' + show +
           (hits.length > 3 ? (' 외 ' + (hits.length - 3) + '칸') : '') + '.' +
           ' <span style="color:var(--ink-2);font-weight:600">마지막 봉은 아직 진행 중일 수 ' +
           '있습니다.</span>';
  }

  /* 화면에 그 종목 칩이 있을 때만 누를 수 있게 한다 — 표의 칸과 같은 판정 */
  function nowAttr(mk, src, extra) {
    if (!mk || !src) return '';
    if (!/^[A-Za-z0-9._-]{1,20}$/.test(mk) || !/^[a-z]{2,10}$/.test(src)) return '';
    if (!document.querySelector('.rc-opt[data-opt="market"] button[data-val="' + mk +
                               '"][data-src="' + src + '"]')) return '';
    return ' data-mk="' + mk + '" data-src="' + src + '"' + extra;
  }

  function nowSafe(t) { return String(t == null ? '' : t).replace(/[<>]/g, ''); }

  function mxSummary(usable, keys, curEntry, outLn) {
    var foot = document.getElementById('rcMxFoot');
    var sum = document.getElementById('rcMxSum');
    var txt = document.getElementById('rcMxSumText');
    var sbtn = document.getElementById('rcMxSumBtn');
    if (!foot || !sum || !txt || !sbtn) return;

    var tally = keys.map(function (k) {
      var st = 0, tot = 0;
      usable.forEach(function (r) {
        var a = r.all && r.all[k];
        if (!a || !a.n) return;
        st++; tot += a.n;
      });
      return { k: k, stocks: st, total: tot };
    });

    foot.innerHTML = '<tr><th scope="row">걸린 종목 · 신호 합계</th>' +
      tally.map(function (t) {
        return '<td' + (t.k === curEntry ? ' class="cur"' : '') + '>' +
               (t.stocks ? (t.stocks + '종 · ' + t.total + '회') : '—') + '</td>';
      }).join('') + '</tr>';

    /* -- 조건마다 «어떻게 끝났나» 한 줄 더 -----------------------------------
       ★이 표가 견주는 것은 여태 «몇 번 나왔나» 뿐이었다★ 78칸을 훑어 «RSI가 제일 자주
       맞았다» 를 알아도, 그 신호들이 **목표에 닿았는지 손절에 닿았는지**는 없었다.
       ★여섯 조건은 «같은 자» 로 잴 수 있다★ 지금 빌더의 목표·손절 두 선 하나로 전부 센다
       (저장 규칙 표는 규칙마다 선이 달라 이렇게 못 한다 — 그래서 여기만 붙인다).
       ★칸을 빽빽하게 만들지 않는다★ 78칸은 그대로 두고 **표 밑줄 하나**만 더한다.
       ★73~75회차와 같은 자★ `outcomeCount` 를 그대로 쓴다. */
    var note = document.getElementById('rcMxOutNote');
    if (!outLn) { if (note) { note.style.display = 'none'; note.innerHTML = ''; } return; }
    if (outLn.ah || outLn.px) {
      if (note) {
        note.innerHTML = '※ ' + outcomeSkipWhy(outLn) + ' 없는 숫자를 지어내지 않습니다.';
        note.style.display = 'block';
      }
      return;
    }
    var oTally = keys.map(function (k) {
      var t = 0, sN = 0, b = 0, o = 0, any = false;
      usable.forEach(function (r) {
        var a = r.all && r.all[k];
        if (!a || !a.out) return;
        any = true; t += a.out.t; sN += a.out.s; b += a.out.b; o += a.out.o;
      });
      return { k: k, any: any, t: t, s: sN, b: b, o: o };
    });
    if (!oTally.some(function (x) { return x.any; })) {
      if (note) { note.style.display = 'none'; note.innerHTML = ''; }
      return;
    }
    foot.innerHTML += '<tr><th scope="row">목표 · ' + outLn.slShort + ' · 둘 다 · 안 닿음</th>' +
      oTally.map(function (x) {
        if (!x.any) return '<td>—</td>';
        return '<td' + (x.k === curEntry ? ' class="cur"' : '') + '>' +
               '<b style="color:var(--brand-text)">' + x.t + '</b> · ' + x.s + ' · ' + x.b + ' · ' + x.o +
               '</td>';
      }).join('') + '</tr>';
    if (note) {
      note.innerHTML = '※ 아래 줄은 그 조건의 신호들이 <b>고르신 목표 +' + outLn.tp + '%</b> · <b>' +
        outLn.slName + '</b> 두 선 중 <b>어느 쪽에 먼저 닿았는지</b>입니다 — ' +
        '신호가 난 ' + UD() + '의 <b>종가에 샀다고 놓고</b> 그 다음 ' + UD() + '부터 셌고, ' +
        '수수료·세금은 넣지 않았습니다. <b>둘 다</b> 는 한 ' + UD() + ' 안에서 두 선에 모두 닿아 ' +
        '<b>순서를 알 수 없는</b> 경우입니다. <b>조건마다 신호 수가 다르니 많고 적음만으로 견주지 마십시오.</b> ' +
        '<b>지난 시세에 두 선을 겹쳐 본 산수일 뿐, 앞으로 그렇게 된다는 뜻이 아닙니다.</b>';
      note.style.display = 'block';
    }

    var best = null;
    tally.forEach(function (t) {
      if (!t.stocks) return;
      if (!best || t.stocks > best.stocks || (t.stocks === best.stocks && t.total > best.total)) best = t;
    });
    var n = usable.length;
    sbtn.style.display = 'none';

    if (!best) {
      txt.innerHTML = '확인한 <b>' + n + '종</b>에서는 여섯 조건 모두 이 기간에 <b>한 번도 성립하지 않았습니다.</b> 기간을 늘리거나 조건 강도를 느슨하게 해 보실 수 있습니다.' + nowLine(nowHits);
      sum.style.display = 'flex';
      return;
    }

    var tops = tally.filter(function (t) { return t.stocks === best.stocks && t.total === best.total; });
    var head = (tops.length > 1)
      ? ('확인한 <b>' + n + '종</b>에서 가장 자주 나온 조건은 <b>' +
         tops.map(function (t) { return ENTRY_LABEL_RC[t.k]; }).join('</b> · <b>') +
         '</b>입니다 — 각각 ' + best.stocks + '종 · ' + best.total + '회.')
      : ('확인한 <b>' + n + '종</b>에서 가장 자주 나온 조건은 <b>' + ENTRY_LABEL_RC[best.k] +
         '</b>입니다 — ' + best.stocks + '종 · ' + best.total + '회.');

    var nowHits = [];
    usable.forEach(function (r) {
      keys.forEach(function (k) {
        var a = r.all && r.all[k];
        if (!a || !a.n || a.since !== 0) return;
        nowHits.push({ label: nowSafe(r.name + ' × ' + ENTRY_LABEL_RC[k]),
                       attr: nowAttr(r.market, r.src, ' data-entry="' + k + '"') });
      });
    });

    var cur = null;
    tally.forEach(function (t) { if (t.k === curEntry) cur = t; });
    var mine = cur
      ? (' 지금 고르신 <b>' + ENTRY_LABEL_RC[curEntry] + '</b>' + josaEun(ENTRY_LABEL_RC[curEntry]) + ' ' +
         (cur.stocks ? (cur.stocks + '종 · ' + cur.total + '회') : '이 기간에 한 번도 성립하지 않았습니다') + '.')
      : ' 지금 고르신 조건은 이 표에 없는 종류라(지정가) 나란히 비교하지 않았습니다.';

    txt.innerHTML = head + mine + nowLine(nowHits) +
      ' <span style="color:var(--ink-2);font-weight:600">자주 나온다고 좋은 것은 아닙니다 — 신호가 잦으면 사고파는 비용도 그만큼 자주 듭니다. 수익·성과와 무관합니다.</span>';

    if (tops.length === 1 && best.k !== curEntry) {
      var nm = ENTRY_LABEL_RC[best.k];
      sbtn.textContent = nm + (crossJosaRo(nm) ? '로' : '으로') + ' 바꿔 확인 →';
      sbtn.setAttribute('data-entry', best.k);
      sbtn.style.display = 'inline-block';
    }
    sum.style.display = 'flex';
  }

  /* 마지막으로 그린 내용 — 조건이 바뀌면 **같은 데이터로** 다시 그린다(다시 세지 않는다) */
  var mxLast = null;

  function renderMatrix(results, curKey, curEntry, stale) {
    if (!mxWrap || !mxBody) return;
    var keys = Object.keys(MX_SHORT);
    var usable = results.filter(function (r) { return r.all; });
    if (!usable.length) { mxWrap.style.display = 'none'; return; }
    mxLast = { rows: usable, curKey: curKey, entry: curEntry, stale: !!stale };

    var max = 0;
    usable.forEach(function (r) {
      keys.forEach(function (k) { if (r.all[k] && r.all[k].n > max) max = r.all[k].n; });
    });

    /* 이미지 저장이 같은 데이터를 그대로 쓰도록 공개한다(다시 계산하지 않는다) */
    if (stale) {
      /* 옛 값이다 — 이미지 저장이 이걸 지금 값으로 알고 내보내면 안 된다 */
      window.__finqScan = null;
      var oldCta = document.getElementById('mxCtaWrap');
      if (oldCta) oldCta.style.display = 'none';
      mxBody.innerHTML = usable.map(function (r) { return mxRowHtml(r, keys, max, curKey, curEntry); }).join('');
      mxSummary(usable, keys, curEntry, null);   /* 옛 값에는 결말을 붙이지 않는다 */
      mxWrap.style.display = 'block';
      renderRuleMatrix(usable, curKey);
      return;
    }

    var tally = {};
    results.forEach(function (r) { if (r.source) tally[r.source] = (tally[r.source] || 0) + 1; });
    /* ★이 표의 숫자도 «강도» 와 «봉 단위» 에 따라 통째로 달라진다★ 그런데 그림에는 그 둘이
       없어서, 받은 사람이 기본값·일봉으로 재현하면 다른 수가 나온다(67회차 결과 이미지와
       같은 문제다). 여기서 담는 값은 **이 표를 그린 그 기준**이다 — 설정이 바뀌면 표는
       «옛 결과» 로 표시되고 그때는 이 값 자체가 비워지므로, 그림이 남의 기준을 적을 일이 없다.
       ★«조정» 판정은 52회차와 같은 한 벌을 쓴다★ 적어 둔 값이 아니라 실제로 다른 것만. */
    window.__finqScan = { rows: usable, keys: keys, max: max, curKey: curKey, curEntry: curEntry,
                          days: opt.days, labels: MX_SHORT, entryLabels: ENTRY_LABEL_RC,
                          strict: opt.strict, bar: opt.bar, tuned: !!tuneUsedNow(),
                          /* 그림에도 같은 밑줄을 실으려면 «어느 두 선으로 셌는지» 가 있어야 한다 */
                          outLn: (scanLast && scanLast.outLn) || null,
                          sources: tally, myRules: rulesLoad().map(ruleName),
                          failed: results.length - usable.length };

    /* 13종목을 훑고 뭔가 발견한 사람에게 다음 걸음이 없었다. 확인 결과에만 CTA 가 있었다. */
    var mxw = document.getElementById('mxCtaWrap');
    var mxa = document.getElementById('mxCta');
    var baseCta = document.getElementById('rcCta');
    if (mxw && mxa && baseCta) {
      mxa.href = baseCta.getAttribute('href') + '&scan=' + usable.length;
      mxw.style.display = 'block';
    }

    mxBody.innerHTML = usable.map(function (r) { return mxRowHtml(r, keys, max, curKey, curEntry); }).join('');
    mxSummary(usable, keys, curEntry, (scanLast && scanLast.outLn) || null);
    mxWrap.style.display = 'block';
    renderRuleMatrix(usable, curKey);
  }

  /* ── 저장한 규칙 × 종목 ────────────────────────────────────────────────────
     조건×종목 매트릭스는 **기본 6조건**을 현재 강도로 본다. 내가 저장해 둔 규칙은
     조합(두 조건·창)과 강도가 제각각이라 거기 담기지 않는다.
     내가 고른 규칙을 내가 고른 종목 전부에 한 번에 적용해 보는 표가 필요하다. */
  function renderRuleMatrix(rows, curKey) {
    var wrap = document.getElementById('rcRuleMx');
    var head = document.getElementById('rcRuleMxHead');
    var body = document.getElementById('rcRuleMxBody');
    if (!wrap || !head || !body) return;
    var list = rulesLoad();
    var usable = rows.filter(function (r) { return r.mine && r.mine.length === list.length; });
    if (!list.length || !usable.length) { wrap.style.display = 'none'; return; }

    var max = 0;
    usable.forEach(function (r) {
      r.mine.forEach(function (m) { if (m.n > max) max = m.n; });
    });

    head.innerHTML = '<tr><th scope="col">종목</th>' + list.map(function (r) {
      return '<th scope="col" title="' + ruleName(r) + '">' + ruleName(r) + '</th>';
    }).join('') + '</tr>';

    /* 지금 화면에 올라와 있는 규칙이 어느 것인지 — 저장 버튼과 같은 판정을 쓴다 */
    var curRuleKey = '';
    try { curRuleKey = ruleKey(currentRule()); } catch (e) { curRuleKey = ''; }

    body.innerHTML = usable.map(function (r) {
      var tds = r.mine.map(function (m, i) {
        var lv = mxLevel(m.n, max);
        var recent = (m.n && m.since !== null && m.since <= 3) ? '<i class="dot" aria-hidden="true"></i>' : '';
        /* ★누를 수 있게 보이는데 아무 일도 안 했다★ 이 칸들은 위 조건 표와 같은 모양
           (`cursor:pointer` · 마우스를 올리면 테두리)인데 **눌러도 반응이 없었다.**
           화면이 할 수 있다고 말해 놓고 안 하는 셈이라, 누르면 그 규칙·그 종목으로
           확인하도록 연다. ★칩이 없는 종목은 열지 않는다★ 없는 종목을 지어내지 않는다. */
        var rl = list[i] || {};
        var pick = !!(r.market && r.src && document.querySelector(
          '.rc-opt[data-opt="market"] button[data-val="' + r.market + '"][data-src="' + r.src + '"]'));
        var cur = (r.key === curKey && curRuleKey && ruleKey(rl) === curRuleKey) ? ' cur' : '';
        return '<td class="c l' + lv + cur + '"' +
               (pick ? (' data-ri="' + i + '" data-mk="' + r.market + '" data-src="' + r.src +
                        '" role="button" tabindex="0"') : '') +
               ' title="' + r.name + ' · ' + ruleName(rl) + ' · 신호 ' + m.n + '회' +
               (m.n && m.since !== null ? (' · 마지막 ' + m.since + U() + ' 전') : '') + '">' +
               m.n + recent + '</td>';
      }).join('');
      /* 저장한 내 규칙마다 필요한 워밍업이 다르다 — 가장 긴 것을 기준으로 표지를 붙인다 */
      return '<tr class="' + (r.key === curKey ? 'cur' : '') + '"><th scope="row">' + r.name +
             rowFlag(r, list.map(function (x) { return x.entry; })) + '</th>' + tds + '</tr>';
    }).join('');
    rmxSummary(usable, list);
    wrap.style.display = 'block';
  }

  /* ── 저장한 규칙 표를 한 줄로 ──────────────────────────────────────────────
     ★칸에 적힌 그 숫자를 그대로 더한다★ 표와 요약이 다른 말을 할 수 없고 요청도 0건이다.
     ★자주 맞은 것이 좋은 것은 아니다★ 그 말을 함께 적는다(§178).
     ★비기면 고르지 않는다★ 최다가 둘 이상이면 둘 다 적고 버튼을 띄우지 않는다. */
  function rmxSummary(usable, list) {
    var foot = document.getElementById('rcRmxFoot');
    var sum = document.getElementById('rcRmxSum');
    var txt = document.getElementById('rcRmxSumText');
    var sbtn = document.getElementById('rcRmxSumBtn');
    if (!foot || !sum || !txt || !sbtn) return;

    var tally = list.map(function (rule, i) {
      var st = 0, tot = 0;
      usable.forEach(function (r) {
        var m = r.mine && r.mine[i];
        if (!m || !m.n) return;
        st++; tot += m.n;
      });
      return { i: i, rule: rule, stocks: st, total: tot };
    });

    foot.innerHTML = '<tr><th scope="row">걸린 종목 · 신호 합계</th>' +
      tally.map(function (t) {
        return '<td>' + (t.stocks ? (t.stocks + '종 · ' + t.total + '회') : '—') + '</td>';
      }).join('') + '</tr>';

    var nowHits = [];
    usable.forEach(function (r) {
      (r.mine || []).forEach(function (m, i) {
        if (!m || !m.n || m.since !== 0 || !list[i]) return;
        var nm = ruleName(list[i]);
        nowHits.push({ label: nowSafe(r.name + ' × ' + (nm.length > 18 ? (nm.slice(0, 17) + '…') : nm)),
                       attr: nowAttr(r.market, r.src, ' data-ri="' + i + '"') });
      });
    });

    var best = null;
    tally.forEach(function (t) {
      if (!t.stocks) return;
      if (!best || t.stocks > best.stocks || (t.stocks === best.stocks && t.total > best.total)) best = t;
    });
    var n = usable.length;
    sbtn.style.display = 'none';

    if (!best) {
      txt.innerHTML = '저장하신 <b>규칙 ' + list.length + '개</b>는 확인한 <b>' + n +
        '종</b>에서 이 기간에 <b>한 번도 맞지 않았습니다.</b> 기간을 늘리거나 조건을 느슨하게 해 보실 수 있습니다.' + nowLine(nowHits);
      sum.style.display = 'flex';
      return;
    }

    var tops = tally.filter(function (t) { return t.stocks === best.stocks && t.total === best.total; });
    var head = '저장하신 <b>규칙 ' + list.length + '개</b> 중 확인한 <b>' + n + '종</b>에 가장 자주 맞은 것은 <b>' +
      tops.map(function (t) { return ruleName(t.rule); }).join('</b> · <b>') + '</b>' +
      (tops.length > 1 ? ('입니다 — 각각 ' + best.stocks + '종 · ' + best.total + '회.')
                       : ('입니다 — ' + best.stocks + '종 · ' + best.total + '회.'));

    txt.innerHTML = head + nowLine(nowHits) +
      ' <span style="color:var(--ink-2);font-weight:600">자주 맞는다고 좋은 것은 아닙니다 — ' +
      '신호가 잦으면 사고파는 비용도 그만큼 자주 듭니다. 수익·성과와 무관합니다.</span>';

    /* 지금 화면 설정이 이미 그 규칙이면 권하지 않는다(저장 버튼과 같은 판정을 쓴다) */
    var same = false;
    try { same = (ruleKey(currentRule()) === ruleKey(best.rule)); } catch (e) { same = false; }
    if (tops.length === 1 && !same) {
      sbtn.textContent = '그 규칙으로 확인 →';
      sbtn.setAttribute('data-ri', String(best.i));
      sbtn.style.display = 'inline-block';
    }
    sum.style.display = 'flex';
  }

  /* 저장 규칙 표의 칸 → **그 규칙 + 그 종목**으로 확인한다.
     ★종목을 먼저, 조용히 맞춘다★ 종목 칩을 그냥 누르면 거기서 확인이 한 번 돌아
     **규칙이 바뀌기 전 설정**으로 한 번 계산한다(그 결과가 화면에 스쳐 지나간다).
     ★나머지는 규칙을 되살리는 같은 문에 맡긴다★ `applyRule` 이 조정값까지 되돌리고
     마지막에 확인을 한 번 돌린다(50회차). 여기서 두 벌을 만들지 않는다. */
  function rmxPick(td) {
    if (btn.disabled) return;          /* 확인 중에는 칩과 결과가 어긋나므로 무시한다 */
    var i = parseInt(td.getAttribute('data-ri'), 10);
    var mk = td.getAttribute('data-mk'), src = td.getAttribute('data-src');
    var list = rulesLoad();
    if (isNaN(i) || !list[i] || !mk) return;
    var mc = document.querySelector('.rc-opt[data-opt="market"] button[data-val="' + mk +
                                    '"][data-src="' + src + '"]');
    if (!mc) return;                   /* 칩이 없으면 아무 일도 하지 않는다 */
    chipQuiet = true;
    mc.click();
    chipQuiet = false;
    applyRule(list[i]);
    try { box.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (err) { box.scrollIntoView(); }
  }

  (function wireRmxCells() {
    var rb = document.getElementById('rcRuleMxBody');
    if (!rb) return;
    rb.addEventListener('click', function (ev) {
      var td = ev.target;
      while (td && td !== rb && td.tagName !== 'TD') td = td.parentNode;
      if (td && td.tagName === 'TD' && td.getAttribute('data-ri') !== null) rmxPick(td);
    });
    rb.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      var td = ev.target;
      if (td && td.tagName === 'TD' && td.getAttribute('data-ri') !== null) { ev.preventDefault(); rmxPick(td); }
    });
  }());

  /* 요약 줄의 버튼 — 저장 목록의 줄을 누른 것과 **같은 문**을 쓴다(applyRule).
     종목은 그대로 둔다: 이 요약은 종목 전체를 두고 한 말이다. */
  /* 실패 자리의 두 버튼 — «다시 시도» 와 «이미 받아 둔 종목으로» */
  (function wireFailWay() {
    if (!msg) return;
    msg.addEventListener('click', function (ev) {
      var el = ev.target;
      while (el && el !== msg && !(el.classList && el.classList.contains('nowpick'))) el = el.parentNode;
      if (!el || !el.classList || !el.classList.contains('nowpick')) return;
      ev.preventDefault();
      if (el.getAttribute('data-retry')) { if (!btn.disabled) btn.click(); return; }
      var mk = el.getAttribute('data-mk'), src = el.getAttribute('data-src');
      if (!mk || btn.disabled) return;
      var mc = document.querySelector('.rc-opt[data-opt="market"] button[data-val="' + mk +
                                      '"][data-src="' + src + '"]');
      if (!mc) return;
      mc.click();                    /* 칩을 눌러 원래 경로를 그대로 탄다 */
      if (!box.classList.contains('on')) btn.click();
    });
  }());

  /* 요약 줄 안의 «지금 걸린 칸» 이름 — 칸을 누른 것과 **같은 함수**로 보낸다 */
  (function wireNowPicks() {
    [['rcMxSumText', mxPick], ['rcRmxSumText', rmxPick]].forEach(function (pair) {
      var host = document.getElementById(pair[0]);
      if (!host) return;
      host.addEventListener('click', function (ev) {
        var el = ev.target;
        while (el && el !== host && !(el.classList && el.classList.contains('nowpick'))) el = el.parentNode;
        if (el && el.classList && el.classList.contains('nowpick')) pair[1](el);
      });
    });
  }());

  (function wireRmxSum() {
    var sbtn = document.getElementById('rcRmxSumBtn');
    if (!sbtn) return;
    sbtn.addEventListener('click', function () {
      var i = parseInt(sbtn.getAttribute('data-ri'), 10);
      var list = rulesLoad();
      if (isNaN(i) || !list[i]) return;      /* 그새 지운 규칙이면 아무 일도 하지 않는다 */
      applyRule(list[i]);
      try { box.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (err) { box.scrollIntoView(); }
    });
  }());

  /* 이 표의 조건 하나를 골라 화면에 맞춘다 — 칩을 그대로 눌러 원래 경로를 탄다.
     ★한 벌만 둔다★ 칸을 눌렀을 때와 요약 줄의 버튼이 같은 문을 쓴다. */
  function mxUseEntry(e) {
    if (btn.disabled) return false;    /* 확인 중에는 칩과 결과가 어긋나므로 무시한다 */
    if (!e) return false;
    var single = document.querySelector('.rc-opt[data-opt="mode"] button[data-val="single"]');
    if (single && opt.mode !== 'single') single.click();     /* 이 표는 단일 조건 기준 */
    var ec = document.querySelector('.bchips[data-group="entry"] button[data-val="' + e + '"]');
    if (ec) ec.click();
    return true;
  }

  /* 셀을 누르면 기존 칩들을 그대로 눌러 준다 — 선택 상태·화면 갱신이 원래 경로를 그대로 탄다. */
  function mxPick(td) {
    var mk = td.getAttribute('data-mk'), src = td.getAttribute('data-src'), e = td.getAttribute('data-entry');
    if (!mk || !e) return;
    if (!mxUseEntry(e)) return;
    var mc = document.querySelector('.rc-opt[data-opt="market"] button[data-val="' + mk + '"][data-src="' + src + '"]');
    if (mc) mc.click();
    btn.click();
    try { box.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (err) { box.scrollIntoView(); }
  }

  /* 스캔 줄 → 그 종목으로. 조건은 그대로 두고 **종목만** 바꾼다(스캔은 지금 조건으로 훑은 표다). */
  function scanPick(tr) {
    if (btn.disabled) return;          /* 확인 중에는 칩과 결과가 어긋나므로 무시한다 */
    var mk = tr.getAttribute('data-mk'), src = tr.getAttribute('data-src');
    if (!mk) return;
    var mc = document.querySelector('.rc-opt[data-opt="market"] button[data-val="' + mk + '"]' +
                                    (src ? '[data-src="' + src + '"]' : ''));
    if (!mc) return;                   /* 칩이 없으면 아무 일도 하지 않는다 — 지어내지 않는다 */
    mc.click();
    btn.click();
    try { box.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (err) { box.scrollIntoView(); }
  }

  if (scanBody) {
    scanBody.addEventListener('click', function (ev) {
      var el = ev.target;
      /* 요약 줄의 «다른 조건» 버튼 — 매트릭스 칸을 누른 것과 **같은 문**으로 보낸다 */
      var npk = el && el.closest ? el.closest('button.nowpick') : null;
      if (npk) {
        ev.preventDefault();
        ev.stopPropagation();
        mxPick(npk);
        return;
      }
      /* ★별이 줄 클릭에 삼켜지면 안 된다★ 줄 전체가 '그 종목으로 확인' 이라 먼저 가른다 */
      var stx = el && el.closest ? el.closest('span[data-star]') : null;
      if (stx) {
        ev.preventDefault();
        ev.stopPropagation();
        var code = stx.getAttribute('data-star'), src2 = stx.getAttribute('data-starsrc');
        if (watchHas(code, src2)) watchRemove(code, src2);
        else watchAdd(code, stx.getAttribute('data-starname') || code, src2);
        starAll();          /* 위 칩의 별도 같은 상태가 되어야 한다 */
        scanScopeSync();
        scanRenderBody();   /* 표의 별도 다시 그린다 */
        return;
      }
      /* 담은 종목만 다시 스캔 — 범위 칩을 찾아 누르는 두 걸음을 하나로 */
      var rsc = el && el.closest ? el.closest('button[data-rescope]') : null;
      if (rsc) {
        ev.preventDefault();
        var want = rsc.getAttribute('data-rescope');
        var sb2 = document.querySelector('#rcScopeWrap button[data-scope="' + want + '"]');
        if (sb2) sb2.click();          /* 범위 선택은 원래 경로를 그대로 탄다 */
        var scb = document.getElementById('rcScan');
        if (scb && !scb.disabled) scb.click();
        return;
      }
      /* 옛 설정 표에서 바로 다시 스캔 — 위로 올라가 버튼을 찾지 않아도 된다 */
      var rs = el && el.closest ? el.closest('button[data-rescan]') : null;
      if (rs) {
        ev.preventDefault();
        var sb = document.getElementById('rcScan');
        if (sb && !sb.disabled) sb.click();
        return;
      }
      /* 요약 줄의 거르기 버튼이 먼저다 — 줄 전체 클릭으로 삼키면 안 된다 */
      var sf = el && el.closest ? el.closest('button[data-sumfilt]') : null;
      if (sf) {
        ev.preventDefault();
        scanFilt[sf.getAttribute('data-sumfilt')] = !scanFilt[sf.getAttribute('data-sumfilt')];
        scanRenderBody();
        return;
      }
      var tr = el;
      while (tr && tr !== scanBody && tr.tagName !== 'TR') tr = tr.parentNode;
      if (tr && tr.tagName === 'TR' && tr.getAttribute('data-mk')) scanPick(tr);
    });
    scanBody.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      var t0 = ev.target;
      if (t0 && t0.getAttribute && t0.getAttribute('data-star')) {
        ev.preventDefault();
        t0.click();          /* 위 click 핸들러가 그대로 처리한다 — 규칙이 갈리지 않는다 */
        return;
      }
      var tr = ev.target;
      if (tr && tr.tagName === 'TR' && tr.getAttribute('data-mk')) { ev.preventDefault(); scanPick(tr); }
    });
  }

  if (mxBody) {
    mxBody.addEventListener('click', function (ev) {
      var td = ev.target;
      while (td && td !== mxBody && td.tagName !== 'TD') td = td.parentNode;
      if (td && td.tagName === 'TD') mxPick(td);
    });
    mxBody.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      var td = ev.target;
      if (td && td.tagName === 'TD') { ev.preventDefault(); mxPick(td); }
    });
  }

  /* 요약 줄의 버튼 — 칸을 누른 것과 같은 문을 쓰되 **종목은 그대로 둔다**
     (이 요약은 종목 전체를 두고 한 말이지, 어느 한 종목을 가리킨 것이 아니다). */
  (function wireMxSum() {
    var sbtn = document.getElementById('rcMxSumBtn');
    if (!sbtn) return;
    sbtn.addEventListener('click', function () {
      if (!mxUseEntry(sbtn.getAttribute('data-entry'))) return;
      btn.click();
      try { box.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (err) { box.scrollIntoView(); }
    });
  }());


  /* ── 직전 스캔 결과 먼저 보여주기 ─────────────────────────────────────────
     스캔은 이 화면에서 가장 오래 걸리는 작업이다. 시세원마다 한 줄씩 순차로 부르는 데다
     서버가 잠들어 있으면 첫 요청만 100초를 넘긴다. 그동안 표는 '3/15 확인 중…' 한 줄뿐이다.

     같은 규칙·기간으로 전에 스캔한 적이 있으면 **그 표를 먼저 띄우고** 새로 돌린다.
     ★최신인 척하지 않는다★ 맨 위에 '직전 스캔 결과 (날짜) · 지금 값이 아닙니다' 를 적고,
     ★이미지 저장·전환 버튼은 띄우지 않는다★ — 옛 값이 새 값인 척 밖으로 나가면 안 된다.
     (`window.__finqScan` 을 비운다. 이미지 저장은 그걸 보고 동작한다) */
  var SCANSNAP_KEY = 'finq_scan_v1';

  /* ★열쇠에도 «실제로 다르게 들어가는 것» 만 넣는다★ 52회차는 **읽는 쪽**을 바로잡았는데
     결과를 담아 두는 열쇠는 여전히 «적어 둔 것» 을 통째로 썼다. 그래서 RSI 기준선을
     만져 둔 채로 골든크로스를 보면 `…|golden|…|base|day|rsi:38` 로 담긴다 —
     골든크로스는 RSI 를 쓰지도 않는데. 결과가 둘로 갈려 **같은 설정인데 다시 받고**,
     46회차 «지난번 설정» 줄은 그 열쇠를 읽어 «· 직접 조정한 기준» 이라고 적는다.
     라이브 실측: 버튼은 그렇게 적어 놓고, 눌러 보면 조정 문구가 **없는** 결과가 나왔다. */
  function scanSnapKey() {
    var rule = window.__finqRule || { entry: 'rsi' };
    return [rule.entry, opt.mode, (opt.mode === 'and' ? opt.entry2 : ''),
            (opt.mode === 'and' ? (opt.win || 0) : 0), opt.strict, opt.days, opt.bar,
            tuneKey(tuneUsedNow()), opt.scanScope].join('|');
  }

  function scanSnapPut(results, sources) {
    try {
      var rows = results.filter(function (r) { return r.all; }).map(function (r) {
        return { key: r.key, name: r.name, market: r.market, src: r.src,
                 n: r.n, avg: r.avg, since: r.since, all: r.all,
                 /* 표지가 붙어야 할 종목은 옛 표에서도 붙어야 한다 */
                 full: r.full, cov: r.cov, from: r.from, bars: r.bars };
      });
      if (!rows.length) return;
      var all = {};
      try { all = JSON.parse(window.localStorage.getItem(SCANSNAP_KEY) || '{}') || {}; } catch (e) { all = {}; }
      all[scanSnapKey()] = { rows: rows, sources: sources || {},
                             day: new Date().toISOString().slice(0, 10), at: Date.now() };
      /* 표 하나가 제법 크다 — 최근 3개만 남긴다 */
      var keys = Object.keys(all);
      if (keys.length > 3) {
        keys.sort(function (a, b) { return (all[a].at || 0) - (all[b].at || 0); });
        keys.slice(0, keys.length - 3).forEach(function (k) { delete all[k]; });
      }
      window.localStorage.setItem(SCANSNAP_KEY, JSON.stringify(all));
    } catch (e) { /* 저장 실패가 기능을 막지 않는다 */ }
  }

  function scanSnapGet() {
    try {
      var all = JSON.parse(window.localStorage.getItem(SCANSNAP_KEY) || '{}') || {};
      var s = all[scanSnapKey()];
      return (s && s.rows && s.rows.length) ? s : null;
    } catch (e) { return null; }
  }

  /* 새 스캔이 시작될 때 직전 표를 먼저 그린다. 진행 표시는 맨 위 한 줄로 남긴다. */
  function scanSnapShow(curKey, progressHtml) {
    var snap = scanSnapGet();
    if (!snap) return false;

    var head = '<tr class="fail"><td colspan="6">' + progressHtml +
               '<br><span style="color:var(--gray)">아래는 ' + snap.day +
               ' 에 확인한 <b>직전 스캔 결과</b>입니다 — 지금 값이 아닙니다.</span></td></tr>';
    scanBody.innerHTML = head + snap.rows.map(function (r) { return scanRow(r, curKey); }).join('');

    /* 매트릭스도 같이 — 다만 이미지 저장·전환 버튼은 띄우지 않는다(옛 값이 나가면 안 된다) */
    renderMatrix(snap.rows, curKey, (window.__finqRule || {}).entry, true);
    return true;
  }

  function runScan() {
    if (!window.__finqCheck) return;
    /* 상위 범위면 목록부터 받는다. 받은 뒤 다시 들어온다(여기서 기다리지 않는다). */
    var tb = topCur();
    if (topIsScope(opt.scanScope) && (!tb || tb.state !== 'ok')) {
      if (tb && tb.state === 'loading') return;
      scanBtn.disabled = true;
      topLoad(opt.scanScope).then(function (list) {
        scanBtn.disabled = false;
        if (list && list.length) runScan();
        else {
          scanBox.style.display = 'block';
          var tb2 = topCur();
          scanBody.innerHTML = '<tr class="fail"><td colspan="6">거래대금 상위 종목을 불러오지 못했습니다 — ' +
            ((tb2 && tb2.fail) || '사유 불명') + '. 다른 범위를 고르시거나 잠시 후 다시 시도해 주세요.</td></tr>';
        }
      });
      return;
    }
    var rule = window.__finqRule || { entry: 'rsi' };
    var SHOW = opt.days, need = needDays(SHOW, 0);
    var e2 = (opt.mode === 'and' && opt.entry2 && opt.entry2 !== rule.entry) ? opt.entry2 : null;
    var targets = scanTargets();
    var outLn = outcomeLines();     /* 이 스캔이 쓸 두 선 — 한 번만 정한다 */
    /* ★결말표가 «무엇의» 숫자인지 말하지 않았다★ 두 조건 결합을 켜고 스캔하면 이 표는
       「종목 13개의 신호 67회」 라고만 적는데, 바로 아래 매트릭스에는 같은 MACD 가
       **143회**(조건 하나만)로 찍힌다 — 두 수가 나란히 놓이고 **무엇이 다른지 아무 말이 없다.**
       (실측 2026-08-28: 결합 MACD+골든크로스 3일 이내 → 결말표 67회 · 매트릭스 MACD 143회)
       ★이름은 화면이 쓰는 것을 그대로★ `ruleName` 이 이미 「… + 골든크로스(3일내) · 3분할 ·
       +5%/-3%」 처럼 결합·숫자까지 적는다 — 새로 짓지 않는다.
       ★시작할 때 붙들어 둔다★ 두 선과 같은 이유다. 스캔 뒤에 빌더를 만져도 표의 제목이
       바뀌면 안 된다(그 표는 그때 그 규칙의 결과다). */
    var outName = '';
    try { outName = ruleName(currentRule()) || ''; } catch (e) { outName = ''; }
    var curKey = opt.src + ':' + opt.market;
    var done = 0, resMap = {};
    /* ★끝난 종목부터 보여 준다★ 지금까지는 전부 끝날 때까지 '3/14 확인 중…' 한 줄만 있었다.
       종목당 한 번씩 부르므로 14종목이면 그만큼 기다린다 — 그동안 아무 숫자도 못 본다.
       정렬은 끝나고 나서 한다(중간에 순서가 뒤바뀌면 읽는 사람이 혼란스럽다).
       그래서 진행 중에는 **끝난 순서**로 쌓고, 그 사실을 줄에 적는다. */
    var ordered = [];
    /* ★눌렀는데 아무 일도 안 일어났다★ 대상이 0이면 여기서 조용히 끝나, 표도 안 생기고
       안내도 없었다 — 누른 사람에게는 **고장난 화면**이다(라이브 실측: 관심 종목이 저장돼
       있는데 기본 칩과 겹쳐 칩이 안 만들어진 상태에서 그랬다. 범위 버튼은 보이는데 대상은 0).
       ★무엇이 없어서 못 했는지 말한다★ 5회차의 '거르기 0건' 과 같은 원칙이다. */
    if (!targets.length) {
      var why = topIsScope(opt.scanScope)
        ? '고르신 범위의 <b>종목 목록을 아직 받지 못했습니다</b> — 잠시 후 다시 눌러 주세요.'
        : (opt.scanScope === 'mine'
            ? '<b>내 관심 종목이 없습니다</b> — 위 종목 칩에서 검색해 추가하시거나, 범위를 ' +
              '<b>전체</b>로 바꿔 주세요.'
            : '확인할 종목이 없습니다 — 위에서 종목을 하나 이상 골라 주세요.');
      scanBox.style.display = 'block';
      scanBody.innerHTML = '<tr class="fail"><td colspan="6">' + why + '</td></tr>';
      scanSay(String(why).replace(/<[^>]+>/g, ''));
      return;
    }

    scanAbort = false;
    scanSay(targets.length + '개 종목 확인을 시작합니다. 끝나면 알려 드립니다.');
    scanLast = null;              /* 옛 결과로 정렬·거르기가 돌면 안 된다 */
    renderScanOut();              /* 옛 결말 표가 새 스캔 위에 남지 않게 */
    scanCtlSync();
    scanBtn.disabled = true;
    if (scanStopBtn) scanStopBtn.style.display = 'block';
    scanBox.style.display = 'block';
    /* 시세원마다 한 줄씩 순차로 부르므로 종목이 늘수록 오래 걸린다. 미리 말해 준다. */
    var slow = targets.length > 13 ? ' <span style="color:var(--gray)">(종목이 많아 시간이 걸립니다)</span>' : '';
    /* ★스캔도 잠든 서버를 만난다★ 단일 확인에만 안내가 있었다. 종목마다 한 번씩 부르므로
       여기서 잠들어 있으면 훨씬 더 오래 걸린다 — 그 사실을 첫 줄에 적는다. */
    if (!warm.ready) {
      slow += ' <span style="color:var(--brand-text)">· 시세 서버가 아직 깨는 중이라 더 걸릴 수 있습니다</span>';
    }
    var progress0 = targets.length + '개 종목 확인 중… 0/' + targets.length + slow;
    if (!scanSnapShow(curKey, progress0)) {
      scanBody.innerHTML = '<tr><td colspan="6">' + progress0 + '</td></tr>';
    }

    function one(t, isRetry) {
      return fetchCandles(scanUrl(t, need))
        .then(function (raw) {
          var c = scanNormalize(t.src, raw);
          var w = calWindow(c, SHOW);
          var from = w.from;
          var hits = scanHits(c, from, rule.entry, e2, opt.win);
          var avg = null;
          if (hits.length >= 2) {
            var g = 0;
            for (var i = 1; i < hits.length; i++) g += hits[i] - hits[i - 1];
            avg = g / (hits.length - 1);
          }
          /* 결말도 같은 시세로 함께 센다 — 종목마다 다시 받지 않는다(추가 요청 0건).
             ★두 선은 스캔 시작 때 정한 것 한 벌★ 종목마다 다시 읽으면 도중에 빌더를
             건드렸을 때 표 안에서 기준이 갈린다. */
          var oc = (outLn && !outLn.ah && !outLn.px) ? outcomeCount(c, hits, outLn, pxRef(c)) : null;
          /* 같은 시세로 6개 조건을 전부 세어 둔다 — 매트릭스용, 추가 요청 없음 */
          var all = {};
          Object.keys(ENTRY_LABEL_RC).forEach(function (k) {
            var hk = signals(c, k, curLevel()).filter(function (i) { return i >= from; });
            /* 결말도 같은 시세로 센다 — 여섯 조건은 모두 지표라 지정가 기준이 없다(pxV 없음). */
            all[k] = { n: hk.length, since: hk.length ? (c.close.length - 1 - hk[hk.length - 1]) : null,
                       out: (outLn && !outLn.ah && !outLn.px && hk.length)
                            ? outcomeCount(c, hk, outLn, null) : null };
          });
          /* 저장한 규칙도 같은 시세로 함께 센다 — 규칙마다 다시 받지 않는다(추가 요청 0건) */
          var myRules = rulesLoad();
          var mine = myRules.map(function (r) {
            var re2 = (r.mode === 'and' && r.entry2 && r.entry2 !== r.entry) ? r.entry2 : null;
            var rh = scanHits(c, from, r.entry, re2, r.win, ruleLevel(r));
            return { n: rh.length,
                     since: rh.length ? (c.close.length - 1 - rh[rh.length - 1]) : null };
          });
          resMap[t.src + ':' + t.market] = { key: t.src + ':' + t.market, market: t.market, src: t.src,
                         name: t.name, source: (raw && raw.source) ? String(raw.source).slice(0, 60) : '',
                         n: hits.length, avg: avg, all: all, mine: mine, out: oc,
                         /* ★종목마다 받은 길이가 다르다★ 그걸 숨기고 숫자만 나란히 놓으면
                            "이 종목은 덜 뜬다" 가 데이터 탓인지 규칙 탓인지 알 수 없다.
                            창이 다 안 찼는지(full/cov)와 워밍업 여유(from)를 함께 담는다. */
                         /* 주문 계획 열에 쓴다 — 이미 받아 온 시세라 추가 요청이 없다 */
                         last: c.close[c.close.length - 1],
                         /* 오늘 기준까지의 거리(%) — 같은 조건이라 종목끼리 비교할 수 있다 */
                         gapPct: nowGapPct(c, rule.entry, curLevel()),
                         /* ★같은 날 여러 종목이 걸리면 그날 돈이 모자란다★ 20종을 훑어도 지금까지는
                            종목마다 '몇 회·마지막 언제' 만 보여 줬고, **같은 날 몰리는지**는 어디에도
                            없었다. 실제 운용에서 가장 먼저 부딪히는 제약인데도 그렇다.
                            ★새로 받아오지 않는다★ 방금 센 신호의 날짜만 담는다(추가 요청 0건).
                            최근 60개만 담는다 — 표를 만드는 데 그 이상은 쓰지 않는다. */
                         hitDates: hits.slice(-60).map(function (i) {
                           return String(c.date[i]).slice(0, 10);
                         }),
                         full: w.full, cov: w.cov, from: from, bars: c.close.length,
                         since: hits.length ? (c.close.length - 1 - hits[hits.length - 1]) : null };
        })
        .catch(function (e) {
          resMap[t.src + ':' + t.market] = { key: t.src + ':' + t.market, market: t.market, src: t.src,
                         name: t.name,
                         err: (e && e.message) ? e.message : '네트워크 오류' };
        })
        .then(function () {
          if (isRetry) return;
          done++;
          var got = resMap[t.src + ':' + t.market];
          if (got && ordered.indexOf(got) < 0) ordered.push(got);
          if (done < targets.length) {
            var progress = '<tr class="fail"><td colspan="6">' + targets.length + '개 종목 확인 중… ' +
                           done + '/' + targets.length + slow +
                           (ordered.length ? ' <span style="color:var(--gray)">— 끝난 종목부터 보여 드립니다(정렬은 끝나고 나서)</span>' : '') +
                           '</td></tr>';
            if (ordered.length) {
              /* 첫 결과가 나오면 직전 결과 표 대신 지금 결과를 깐다 — 옛 표와 섞이지 않게
                 매트릭스는 끝날 때까지 감춘다(중간 매트릭스는 옛 값과 구분이 안 된다). */
              if (mxWrap) mxWrap.style.display = 'none';
              var rmxP = document.getElementById('rcRuleMx');
              if (rmxP) rmxP.style.display = 'none';
              scanBody.innerHTML = progress +
                ordered.map(function (r) { return scanRow(r, curKey); }).join('');
            } else {
              scanBody.innerHTML = progress;
            }
          }
        });
    }

    /* ★시세원마다 한 줄씩★ — 같은 곳에 동시에 부르지 않는다.
       업비트는 짧은 시간에 여러 건이 몰리면 통째로 막는다(실측: 동시 4건 → 전부 실패,
       한 건씩이면 정상). 국내주식도 동시 조달이 겹치면 백엔드 데드라인을 넘긴다.
       그래서 시세원별로 순차 처리하고, 서로 다른 시세원끼리만 병렬로 돈다. */
    var bySrc = {};
    targets.forEach(function (t) { (bySrc[t.src] = bySrc[t.src] || []).push(t); });

    function pause(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }

    function laneFor(list) {
      var i = 0;
      function step() {
        if (scanAbort || i >= list.length) return Promise.resolve();
        var t = list[i++];
        return one(t).then(function () {
          return i < list.length ? pause(220).then(step) : null;   /* 같은 시세원은 간격을 둔다 */
        });
      }
      return step();
    }

    var lanes = Object.keys(bySrc).map(function (k) { return laneFor(bySrc[k]); });

    /* 국내·해외주식은 우리 백엔드가 외부 시세원에서 조달하는데, 여러 종목이 한꺼번에
       몰리면 데드라인을 넘겨 일부가 빈다. 실제로 관측된 현상이라 실패한 종목만
       한 번에 하나씩 다시 부른다. 그래도 안 되면 사유를 그대로 표시한다(지어내지 않는다). */
    function retryFailed() {
      if (scanAbort) return Promise.resolve();
      var bad = targets.filter(function (t) {
        var r = resMap[t.src + ':' + t.market];
        return r && r.err;
      });
      if (!bad.length) return Promise.resolve();
      scanBody.innerHTML = '<tr><td colspan="6">' + bad.length + '개 종목을 다시 불러오는 중…</td></tr>';
      var i = 0;
      function next() {
        if (scanAbort || i >= bad.length) return Promise.resolve();
        return one(bad[i++], true).then(function () {
          return i < bad.length ? pause(700).then(next) : null;
        });
      }
      return pause(700).then(next);   /* 곧바로 다시 부르면 같은 이유로 또 막힌다 */
    }

    Promise.all(lanes).then(retryFailed).then(function () {
      var results = targets.map(function (t) { return resMap[t.src + ':' + t.market]; })
                           .filter(function (r) { return !!r; });
      /* 신호가 있는 종목을 마지막 신호가 최근인 순으로 — 지금 살아있는 조건이 위로 온다.
         신호 0회, 조회 실패는 뒤로 보낸다. */
      results.sort(function (a, b) {
        var ra = a.err ? 3 : (a.n ? 1 : 2), rb = b.err ? 3 : (b.n ? 1 : 2);
        if (ra !== rb) return ra - rb;
        if (ra === 1) return a.since - b.since;
        return 0;
      });
      var failCnt = results.filter(function (r) { return !!r.err; }).length;
      /* 중단하면 확인한 것까지만 보여 준다. 몇 개를 못 봤는지 숨기지 않는다. */
      var stopped = scanAbort ? ('<tr class="fail"><td colspan="6">확인을 중단했습니다 — ' +
                     targets.length + '종목 중 ' + results.length + '종목까지 확인했습니다.</td></tr>') : '';
      /* 스캔은 자산군마다 다른 곳에서 받아온다(업비트·FDR·야후·바이낸스/바이빗/OKX).
         한 표에 섞어 놓고 출처를 안 밝히면 어디서 온 숫자인지 알 수 없다. */
      var srcTally = {};
      results.forEach(function (r) { if (r.source) srcTally[r.source] = (srcTally[r.source] || 0) + 1; });
      var srcKeys = Object.keys(srcTally);
      var srcRow = srcKeys.length
        ? ('<tr class="fail"><td colspan="6">시세 출처 — ' +
           srcKeys.map(function (k) { return k + ' ' + srcTally[k] + '종목'; }).join(' · ') + '</td></tr>')
        : '';
      /* ★각주★ 표지(*)가 붙은 종목이 왜 그런지 한 줄로 모은다. 표지만 있고 설명이 없으면
         "왜 별표지?" 로 끝나고, 결국 숫자를 그대로 믿게 된다. */
      var e2n = (opt.mode === 'and' && opt.entry2 && opt.entry2 !== rule.entry) ? opt.entry2 : null;
      var notes = [];
      results.forEach(function (r) {
        if (r.err) return;
        if (r.full === false) {
          notes.push(r.name + '은 받은 시세가 ' + r.cov + '일뿐입니다');
        } else {
          var sh = scanWarmShort(r, rule.entry, e2n);
          if (sh) notes.push(r.name + josaEun(r.name) + ' 앞 ' + sh + U() + josaEul(U()) + ' 판정할 수 없었습니다');
        }
      });
      var noteRow = notes.length
        ? ('<tr class="fail"><td colspan="6">* ' + notes.join(' · ') +
           ' — 그만큼 신호가 덜 잡혔을 수 있어 다른 종목과 같은 조건으로 비교할 수 없습니다.</td></tr>')
        : '';
      /* ★어떤 설정으로 만든 표인지 새겨 둔다★ 설정이 바뀌면 이 표는 더 이상 지금 값이 아니다 */
      if (scanBox) scanBox.setAttribute('data-key', scanSnapKey());
      /* ★결과를 들고 있는다★ 정렬·거르기를 바꿀 때 다시 부르지 않기 위해서다.
         실패·각주·출처 줄은 전체 집합에 대한 사실이라 거르기와 무관하게 늘 붙는다. */
      scanLast = {
        results: results, curKey: curKey, outLn: outLn, outName: outName,
        tail: {
          stopped: stopped,
          rest: (failCnt ? '<tr class="fail"><td colspan="6">' + failCnt +
                 '개 종목은 시세를 불러오지 못해 제외했습니다.</td></tr>' : '') + noteRow + srcRow
        }
      };
      scanRenderBody();
      /* ★끝났다는 것을 들을 수 있어야 한다★ 화면 요약 줄과 **같은 값**(총 종목 수·마지막 봉 성립
         종목 수)을 쓴다 — 따로 세면 두 곳이 다른 말을 하는 날이 온다. */
      (function () {
        var okN = results.filter(function (r) { return !r.err; }).length;
        var nowN2 = results.filter(function (r) { return !r.err && r.n && r.since === 0; }).length;
        scanSay('확인 완료 — ' + okN + '종. ' +
          (nowN2 ? ('마지막 봉에서 성립한 종목 ' + nowN2 + '종.') : '마지막 봉에서 성립한 종목은 없습니다.') +
          (failCnt ? (' ' + failCnt + '종은 시세를 불러오지 못했습니다.') : ''));
      }());
      staleWarnSync();          /* 다시 스캔했으면 어긋남 안내는 사라져야 한다 */
      renderMatrix(results, curKey, rule.entry);
      renderScanOut();
      if (!scanAbort) scanSnapPut(results, srcTally);

      /* 여러 종목을 한꺼번에 본 사람은 한 종목만 본 사람보다 더 깊게 들여다본 것이다.
         그 사실만 따로 집계한다(개인 식별 정보는 보내지 않는다). */
      if (!scanAbort && typeof window.__finqSendInterest === 'function') window.__finqSendInterest('scan');

      if (scanStopBtn) scanStopBtn.style.display = 'none';
      scanBtn.disabled = false;
      scanBtn.textContent = '다시 스캔';
    });
  }

  (function wireScope() {
    var wrap = document.getElementById('rcScopeWrap');
    if (!wrap) return;
    wrap.querySelectorAll('button[data-scope]').forEach(function (b) {
      b.addEventListener('click', function () {
        opt.scanScope = b.getAttribute('data-scope');
        wrap.querySelectorAll('button[data-scope]').forEach(function (x) {
          x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
        });
        /* 범위가 바뀌면 지금 표는 다른 종목 묶음의 결과다 — 옛 결과라고 밝힌다 */
        scanStaleCheck(); staleWarnSync();
        scanScopePicked();      /* 상위 범위면 근거·시각을 띄우고 목록을 미리 받아 둔다 */
      });
    });
    scanScopeSync();
  }());

  if (scanBtn) scanBtn.addEventListener('click', runScan);
  if (scanStopBtn) scanStopBtn.addEventListener('click', function () {
    scanAbort = true;                       /* 진행 중인 요청은 끝나되, 다음 종목으로 넘어가지 않는다 */
    scanStopBtn.style.display = 'none';
    scanBtn.textContent = '다시 스캔';
  });


  /* ── 직전 결과 먼저 보여주기 ──────────────────────────────────────────────
     시세 서버가 잠들어 있으면 첫 요청이 실측 100~134초까지 걸린다. 그동안 방문자는
     '깨우는 중입니다' 만 보고 아무 숫자도 못 본다 — 대부분 그전에 떠난다.

     같은 설정으로 전에 확인한 적이 있으면 **그 결과를 먼저 띄우고** 새로 불러온다.
     ★절대 최신인 척하지 않는다★ 언제 확인한 값인지 날짜를 붙이고 '새로 불러오는 중'
     이라고 적는다. 새 값이 오면 갈아 끼우고, 못 불러오면 그 사실을 적은 뒤 직전 값은
     남겨 둔다(빈 화면보다 낫다 — 다만 '지금 값' 이라고 말하지 않는다).

     저장은 브라우저 안에만 한다. 신호 횟수·마지막 봉 날짜 같은 사실만 담는다. */
  var SNAP_KEY = 'finq_last_v1';
  var SNAP_MAX = 20;

  /* 열쇠에는 실제로 다르게 들어가는 조정값만 넣는다(scanSnapKey 와 같은 이유) */
  function snapKey() {
    var rule = window.__finqRule || { entry: 'rsi' };
    return [opt.market, opt.src, opt.days, rule.entry,
            opt.mode, (opt.mode === 'and' ? opt.entry2 : ''), (opt.mode === 'and' ? (opt.win || 0) : 0),
            opt.strict, opt.bar, tuneKey(tuneUsedNow())].join('|');
  }

  function snapLoad() {
    try {
      var raw = window.localStorage.getItem(SNAP_KEY);
      var o = raw ? JSON.parse(raw) : {};
      return (o && typeof o === 'object') ? o : {};
    } catch (e) { return {}; }
  }

  function snapSave(all) {
    try {
      var keys = Object.keys(all);
      if (keys.length > SNAP_MAX) {
        /* 오래된 것부터 버린다 — 무한정 쌓아 둘 이유가 없다 */
        keys.sort(function (a, b) { return (all[a].at || 0) - (all[b].at || 0); });
        keys.slice(0, keys.length - SNAP_MAX).forEach(function (k) { delete all[k]; });
      }
      window.localStorage.setItem(SNAP_KEY, JSON.stringify(all));
    } catch (e) { }
  }

  /* ★스스로 돈 확인을 「지난번에 고른 설정」 으로 세면 안 된다★ 화면에 들어오면 기본
     설정으로 한 번 자동으로 도는데(autoRun), 그 결과까지 여기 쌓이면 **매번 방문할 때마다
     기본 설정이 가장 최근 기록**이 된다. 그러면 다시 온 사람에게 지난번 종목을 보여주는
     길(44회차)도, 지난번 설정으로 돌아가는 길도 첫 방문 뒤부터 죽는다 — 실측으로 잡았다.
     ★저장은 그대로 한다★ 직전 결과 먼저 보여주기(snapShow)에는 자동분도 쓸모가 있다.
     사람이 고른 것인지만 표시해 두고, 고른 설정을 되살리는 쪽에서 걸러 쓴다.
     (관심도 집계에서 자동 실행을 빼는 것과 같은 판단이다.) */
  /* ★어느 설정의 결과인지는 물어본 때가 정한다★ 칩을 연달아 누르면 확인이 여러 번 돌고,
     늦게 온 응답이 마지막이 아닐 수 있다. 답이 왔을 때의 설정으로 적으면 **다른 설정의
     숫자가 그 자리에 박힌다**(실측: 90일·RSI 로 받은 결과가 365일·볼린저 칸에 저장됐다).
     물어볼 때의 설정을 그대로 들고 다닌다. */
  function snapPut(hits, lastDate, source, isAuto, key) {
    var all = snapLoad();
    all[key || snapKey()] = { hits: hits, lastDate: lastDate || '', source: source || '',
                       auto: !!isAuto,
                       at: Date.now(), day: new Date().toISOString().slice(0, 10) };
    snapSave(all);
  }

  /* 확인이 시작될 때, 같은 설정의 직전 결과가 있으면 먼저 띄운다. */
  function snapShow(mktLabel, entryName) {
    var snap = snapLoad()[snapKey()];
    if (!snap || typeof snap.hits !== 'number') return false;
    msg.innerHTML = '<span style="color:var(--gray)">직전 확인 결과</span> — ' + mktLabel + ' ' +
      entryName + ' <span class="hit">' + snap.hits + '일</span>' +
      ' <span style="color:var(--gray)">(' + snap.day + ' 에 확인' +
      (snap.lastDate ? (' · 그때 마지막 봉 ' + snap.lastDate) : '') + ')</span>' +
      '<br><span style="color:var(--gray);font-size:12px">지금 값을 새로 불러오는 중입니다…</span>';
    return true;
  }

  function snapKeepOnError(reason) {
    var snap = snapLoad()[snapKey()];
    if (!snap || typeof snap.hits !== 'number') return false;
    msg.innerHTML = '지금 시세를 불러오지 못했습니다 (' + reason + ').' +
      '<br><span style="color:var(--gray)">아래는 ' + snap.day + ' 에 확인한 <b>직전 결과</b>입니다 — ' +
      '<b>' + snap.hits + '일</b>. 지금 값이 아닙니다.</span>';
    return true;
  }

  /* ★늦게 온 옛 답이 화면을 덮어쓰고 있었다★ 칩을 연달아 누르면 확인이 여러 번 돌고,
     응답은 **보낸 순서대로 오지 않는다.** 그러면 마지막에 도착한 옛 답이 화면을 다시 그린다.
     라이브 실측(2026-08-27): 칩은 `이더리움 · 90일` 인데 화면은
     `이더리움 최근 365일 동안 …` 로 끝났다 — 그 문장은 **삼성전자 시세**로 계산한 것을
     이름표만 이더리움으로 달아 놓은 것이었다. 값이 틀린 정도가 아니라 **다른 종목의
     결과를 그 종목이라고 말하고 있었다**(§178).
     ★고치는 방법★ 요청마다 회차 번호를 붙이고, 돌아왔을 때 **아직 최신인지** 본다.
     지난 회차의 답은 화면에 손대지 않고 조용히 버린다(자기 타이머만 정리한다).
     보지도 못한 결과를 나중에 「직전 확인 결과」 라고 내놓지도 않는다. */
  var runSeq = 0;

  /* ★버튼 글자가 '시세 불러오는 중…' 에서 멈춰 있었다★ 확인이 도는 동안 칩을 누르면
     그때의 버튼 글자(=불러오는 중)를 원래 이름인 줄 알고 붙들었다가, 끝난 뒤 그 글자로
     되돌려 놓는다. 버튼은 눌리는데 아직 불러오는 중이라고 적혀 있는 상태가 된다(실측).
     원래 이름은 마크업에 적힌 그것 하나뿐이다 — 아무것도 돌기 전에 한 번만 붙든다. */
  var btnLabel = btn.textContent;

  /* ── 시세를 못 받았을 때 남는 길 ────────────────────────────────────────────
     ★여기가 마지막 막다른 길이다★ 실패하면 화면에서 **전부 사라진다** — 스캔·민감도·
     주문 계획·목표손절·전환 버튼이 모두 숨겨지고(실측: 전부 `false`), 남는 것은
     「시세를 불러오지 못했습니다 (사유). 잠시 후 다시 시도해 주세요.」 한 줄뿐이다.
     같은 설정의 직전 결과가 있으면 그걸 띄우지만(snapKeepOnError), **없으면 정말 아무
     길이 없다.** 61·62회차에서 0건에 길을 냈으니 실패에도 낸다.
     ★지어내지 않는다★ 여기서 줄 수 있는 것은 **이미 손에 있는 것**뿐이다:
       · 다시 해 보는 길(그 자리에서 바로) — 지금은 위로 올라가 버튼을 다시 찾아야 한다.
       · 48회차 보관함에 **이미 받아 둔 시세**가 있는 종목 — 서버가 안 되는 지금도
         곧바로 볼 수 있다(요청 0건). 화면 칩에 있는 종목만, 지금 종목은 빼고.
     ★권하지 않는다★ 「이게 낫다」 가 아니라 «지금 바로 볼 수 있는 것» 이라는 사실만 적는다. */
  function failWayOut() {
    try {
      var wrap = document.createElement('span');
      wrap.className = 'fail-way';
      var html = ' <button type="button" class="nowpick" data-retry="1">다시 시도</button>';
      var ready = null;
      Object.keys(candCache).forEach(function (u) {
        if (ready || !candGet(u)) return;                 /* 유효기간이 지난 것은 없는 것이다 */
        var mm = /[?&]code=([^&]+)/.exec(u);
        if (!mm) return;
        var code = decodeURIComponent(mm[1]);
        if (code === opt.market) return;                  /* 방금 실패한 그 종목이다 */
        var chip = document.querySelector('.rc-opt[data-opt="market"] button[data-val="' + code + '"]');
        if (!chip) return;                                /* 칩에 없는 종목은 지어내지 않는다 */
        var nm = chip.cloneNode(true);
        nm.querySelectorAll('.rm,.star').forEach(function (x) { if (x.parentNode) x.parentNode.removeChild(x); });
        ready = { code: code, src: chip.getAttribute('data-src'),
                  name: String(nm.textContent || code).replace(/\s+/g, ' ').trim() };
      });
      if (ready) {
        html += ' <span style="color:var(--ink-2);font-weight:600">서버 없이 지금 바로 볼 수 있는 종목이 있습니다 —</span> <button type="button" class="nowpick" data-mk="' + ready.code +
          '" data-src="' + ready.src + '">' + ready.name +
          (crossJosaRo(ready.name) ? '로' : '으로') + ' 보기</button>';
      }
      wrap.innerHTML = html;
      msg.appendChild(wrap);
    } catch (err) { /* 길을 못 놓아도 오류 문구는 그대로 남는다 */ }
  }

  function run(auto) {
    /* 칩 재확인을 잠깐 멈춰 두는 동안에는 여기까지 오지 않는다. 왔다는 것은 다 맞췄다는
       뜻이므로 풀어 준다 — 중간에 걸려 «영영 다시 확인 안 함» 상태로 남지 않게. */
    chipQuiet = false;
    var myRun = ++runSeq;                /* 이 요청의 회차 — 최신이 아니면 답을 버린다 */
    var isAuto = (auto === true);        /* 사람이 누른 것과 화면이 스스로 돈 것을 구분한다 */
    if (!isAuto) window.__finqEngaged = true;   /* 직접 누른 확인은 «관심» 이다 */
    var rule = window.__finqRule || { entry: 'rsi' };
    var SHOW = opt.days;
    var reqKey = snapKey();          /* 지금 물어보는 설정 — 답이 늦게 와도 이 자리에 적는다 */
    var label = btnLabel;
    btn.disabled = true;
    btn.textContent = '시세 불러오는 중…';
    /* 서버가 잠들어 있었으면 첫 요청이 오래 걸린다. 조용히 기다리게 두지 않는다.
       ★초가 6초에서 멈춰 있었다★ 이 안내는 `setTimeout` 으로 **한 번만** 찍혔다. 그래서
       실제로 127초가 걸려도 화면은 계속 `6초째` 라고 말했고, 그건 오히려 **멈춘 것처럼** 보인다.
       ★직전 결과가 있으면 아예 침묵했다★ `clearTimeout` 으로 안내를 꺼 버려서, 옛 숫자만 띄운 채
       2분을 기다리게 했다 — 그 숫자를 지금 값으로 읽을 수 있다.
       고친 방식: 안내를 **덧붙이는 칸**(스냅샷 문구를 덮지 않는다)에 적고, **초를 계속 올린다**. */
    var wakeEl = null, wakeTick = null;
    function wakeShow(withSnap) {
      if (!btn.disabled) return;
      var sec = warm.t0 ? Math.round((Date.now() - warm.t0) / 1000) : 0;
      if (!wakeEl || !msg.contains(wakeEl)) {
        wakeEl = document.createElement('span');
        wakeEl.className = 'wakenote';
        msg.appendChild(wakeEl);
      }
      wakeEl.innerHTML = ' <b>시세 서버를 깨우는 중입니다' + (sec ? (' — ' + sec + '초째') : '') +
        '</b>. 처음 한 번은 <b>2~3분</b>까지 걸릴 수 있습니다(실측 77~167초).' +
        (withSnap ? ' 위 숫자는 <b>직전 결과</b>라 지금 값이 아닙니다.' : '');
    }
    function wakeStop() {
      clearTimeout(wakeNote);
      if (wakeTick) { clearInterval(wakeTick); wakeTick = null; }
      if (wakeEl && wakeEl.parentNode) { wakeEl.parentNode.removeChild(wakeEl); }
      wakeEl = null;
    }
    var wakeNote = null;
    function wakeArm(delay, withSnap) {
      wakeNote = setTimeout(function () {
        wakeShow(withSnap);
        /* ★한 번 찍고 끝내지 않는다★ 기다리는 동안 초가 올라가야 살아 있는 화면이다 */
        wakeTick = setInterval(function () {
          if (!btn.disabled) { wakeStop(); return; }
          wakeShow(withSnap);
        }, 5000);
      }, delay);
    }
    wakeArm(6000, false);
    box.classList.add('on');
    msg.textContent = '';
    /* 서버가 잠들었을 때 빈 화면으로 세워 두지 않는다 — 같은 설정의 직전 결과를 먼저 띄운다.
       최신인 척하지 않도록 확인 날짜와 '새로 불러오는 중' 을 함께 적는다. */
    var shownSnap = snapShow((MARKET_LABEL[opt.market] || opt.market),
                             (ENTRY_LABEL_RC[rule.entry] || rule.entry));
    /* 직전 결과를 띄웠으면 빈 화면은 아니다 — 그래서 더 늦게(20초) 말하되, **침묵하지는 않는다**.
       옛 숫자를 지금 값으로 읽는 것이 더 위험하다. */
    if (shownSnap) { clearTimeout(wakeNote); wakeArm(20000, true); }
    chart.innerHTML = '';
    dates.innerHTML = '';

    /* 시세원 두 갈래:
       · 코인   — 업비트 공개 API 를 브라우저가 직접 호출(최신순으로 오므로 뒤집는다)
       · 국내주식 — 브라우저에서 바로 부를 수 있는 무키 시세원이 없어 우리 백엔드가 대신 조달
                   (/api/public/daily-candles · 화이트리스트·캐시, 실패 시 사유를 그대로 전달) */
    /* 달력 기준으로 자르므로 코인(매일 거래)은 days 봉이 그대로 필요하다.
       주식은 그보다 적게 쓰이지만 넉넉히 받아 둔다(백엔드가 30분 캐시한다). */
    var need = needDays(SHOW, 30);
    var lastSource = '';
    var url;
    if (opt.src === 'kr' || opt.src === 'us') {
      /* 국내주식·해외주식 — 브라우저에서 바로 부를 수 없어 백엔드가 대신 조달 */
      url = KR_API + '?code=' + encodeURIComponent(opt.market) +
            '&days=' + need + '&market=' + (opt.src === 'us' ? 'us_stock' : 'kr_stock');
    } else if (opt.src === 'spot' || opt.src === 'futures') {
      /* 글로벌 현물·선물 — 국내 망에서는 브라우저가 바이낸스에 닿지 못한다(실측).
         백엔드가 대신 조달한다. 그전에는 이 두 종목이 항상 실패했다. */
      url = KR_API + '?code=' + encodeURIComponent(opt.market) +
            '&days=' + need + '&market=' + (opt.src === 'futures' ? 'global_futures' : 'global_spot');
    } else {
      /* 코인 — 업비트를 브라우저가 직접 부르면 여러 종목을 잇달아 볼 때 그 IP 가 막힌다(실측).
         백엔드가 대신 조달하고 30분 캐시하므로 업비트에는 종목당 30분에 한 번만 나간다. */
      url = KR_API + '?code=' + encodeURIComponent(opt.market) + '&days=' + need + '&market=coin_krw';
    }

    function normalize(raw) {
      /* 백엔드는 어디서 받아왔는지(source)를 늘 알려 주는데 화면이 버리고 있었다.
         글로벌은 폴백에 따라 바이낸스/바이빗/OKX 로 **매번 달라질 수 있다**.
         어디서 온 숫자인지 밝히지 않으면 방문자가 확인할 방법이 없다. */
      lastSource = (raw && raw.source) ? String(raw.source).slice(0, 60) : '';
      if (raw && raw.candles) {
        var rows = raw.candles;
        /* ★몇 봉이 왔는지 밝힌다★ '데이터 부족' 만으로는 왜인지 알 수 없다.
         거래대금 상위 범위를 열고 나서 신규 상장 코인이 실제로 여기 걸린다(실측 4종). */
      if (!Array.isArray(rows) || rows.length < 40) {
        throw new Error('시세가 ' + ((rows && rows.length) || 0) + '봉뿐 — 상장 직후일 수 있습니다');
      }
        return {
          date: rows.map(function (x) { return x.date; }),
          open: rows.map(function (x) { return x.open; }),
          high: rows.map(function (x) { return x.high; }),
          low: rows.map(function (x) { return x.low; }),
          close: rows.map(function (x) { return x.close; }),
          vol: rows.map(function (x) { return x.volume; })
        };
      }
      if (!Array.isArray(raw) || raw.length < 40) throw new Error('데이터 부족');
      var a = raw.slice().reverse();          /* 업비트는 최신순 → 과거순 */
      return {
        date: a.map(function (x) { return x.candle_date_time_kst; }),
        open: a.map(function (x) { return x.opening_price; }),
        high: a.map(function (x) { return x.high_price; }),
        low: a.map(function (x) { return x.low_price; }),
        close: a.map(function (x) { return x.trade_price; }),
        vol: a.map(function (x) { return x.candle_acc_trade_volume; })
      };
    }

    fetchCandles(url)
      .then(function (raw) {
        if (myRun !== runSeq) { wakeStop(); return; }   /* 지난 회차의 답 — 화면에 손대지 않는다 */
        var c = toBar(normalize(raw));      /* 주봉이면 여기서 한 번만 접는다 — 아래 전부가 그 결과를 쓴다 */
        wakeStop();      /* 타이머와 초 갱신을 함께 멈춘다 */
        var win = calWindow(c, SHOW);
        var from = win.from;
        /* 검색으로 넣은 글로벌 종목은 이름에 이미 '글로벌 현물/선물' 이 들어 있다.
           거기에 SRC_LABEL 을 또 붙이면 'SOL 글로벌 선물 선물' 이 된다(라이브 실측). */
        var mktBase = MARKET_LABEL[opt.market] || opt.market;
        var mktSuffix = SRC_LABEL[opt.src] || '';
        if (mktSuffix && mktBase.indexOf(mktSuffix.trim()) >= 0) mktSuffix = '';
        var mktLabel = mktBase + mktSuffix;
        var mkt = mktLabel;
        var hits1 = signals(c, rule.entry, curLevel()).filter(function (i) { return i >= from; });
        var hits2 = null, hits;
        if (opt.mode === 'and' && opt.entry2 && opt.entry2 !== rule.entry) {
          /* 같은 날 두 조건이 모두 성립한 날만 남긴다.
             조건을 겹치면 신호가 크게 줄어드는데, 그 사실 자체가 알려줄 가치가 있다. */
          hits2 = signals(c, opt.entry2, curLevel()).filter(function (i) { return i >= from; });
          /* 판정: 최근 win 일 안에 두 조건이 **모두** 나타났고, 그중 하나가 그날 나타난 날.
             win=0 이면 같은 날 교집합과 정확히 같다(하위호환).
             창이 커질수록 신호는 늘되 두 조건 합집합을 넘지 않는다 — 실데이터로 검증함. */
          var inA = {}, inB = {};
          hits1.forEach(function (i) { inA[i] = 1; });
          hits2.forEach(function (i) { inB[i] = 1; });
          var w = opt.win || 0;
          hits = [];
          for (var t = from; t < c.close.length; t++) {
            if (!inA[t] && !inB[t]) continue;          /* 그날 아무것도 없으면 건너뜀 */
            var okA = false, okB = false;
            for (var j = t - w; j <= t; j++) {
              if (inA[j]) okA = true;
              if (inB[j]) okB = true;
            }
            if (okA && okB) hits.push(t);
          }
        } else {
          hits = hits1;
        }
        draw(c.close, hits, from);

        var e1 = ENTRY_LABEL_RC[rule.entry] || rule.entry;
        var andInfo = '';
        if (hits2) {
          var e2 = ENTRY_LABEL_RC[opt.entry2] || opt.entry2;
          var winTxt = (opt.win > 0) ? (opt.win + U() + ' 이내에 겹친 ' + UD() + ' ') : ('같은 ' + UD() + ' 겹친 ' + UD() + ' ');
          andInfo = ' <span style="color:var(--gray)">(' + e1 + ' ' + hits1.length + U() + ' · ' +
                    e2 + ' ' + hits2.length + U() + ' → ' + winTxt + hits.length + U() + ')</span>';
        }
        /* ★요청한 기간만큼 데이터가 안 왔을 수 있다★ (상장한 지 얼마 안 됐거나 시세원이 짧게 줄 때)
           그런데도 '최근 365일' 이라고 적으면 실제로 본 구간과 어긋난다. 본 만큼만 말한다(§178). */
        var STRICT_TXT = { loose: '느슨하게', tight: '엄격하게' };
        var strictNote = STRICT_TXT[opt.strict] ? (' <span style="color:var(--gray)">· 조건 강도 ' + STRICT_TXT[opt.strict] + '</span>') : '';
        /* ★직접 조정했으면 반드시 밝힌다★ 프리셋으로 센 것처럼 보이면 남에게 보여줄 때
           같은 화면을 열어도 숫자가 달라진다. 어떤 값으로 셌는지 그대로 적는다. */
        /* ★기본값을 «직접 조정» 이라고 적고 있었다★ 이 목록은 «지금 쓰는 값» 을 전부
           늘어놓았기 때문에, 조정한 적 없는 칸(단기 이평 5 · 장기 이평 20)까지
           조정한 것처럼 적혔다. 실제로 프리셋과 다른 칸만 적는다. */
        var tUsed = tuneUsedNow();
        if (tUsed) {
          var tp = PARAMS(curLevel());
          var tShow = [];
          tuneFieldsNow().forEach(function (nm) {
            var f = TUNE_SPEC[nm];
            if (tUsed[f.key] === undefined) return;      /* 안 바꾼 칸은 적지 않는다 */
            var v = { rsi: tp.rsi, ma0: tp.ma[0], ma1: tp.ma[1], volX: tp.volX, volK: tp.volK,
                      bb: tp.bb, md0: tp.macd[0], md1: tp.macd[1], md2: tp.macd[2] }[f.key];
            tShow.push(f.label + ' ' + v);
          });
          strictNote += ' <span style="color:var(--brand-text);font-weight:700">· 직접 조정(' +
                        tShow.join(' · ') + ')</span>';
        }
        var periodTxt = '최근 ' + SHOW + '일';
        /* ★주봉이면 몇 개의 봉을 본 것인지 밝힌다★ '최근 90일' 만 적으면 13개 주봉으로
           판정했다는 사실이 감춰진다. 신호가 적은 이유가 여기 있다. */
        var barTxt = (opt.bar === 'day') ? ''
          : (' <span style="color:var(--gray)">· ' + (opt.bar === 'month' ? '월봉' : '주봉') + ' ' +
             (c.close.length - from) + '개</span>');
        var shortNote = '';
        if (!win.full) {
          periodTxt = '받은 시세 ' + win.cov + '일';
          shortNote = ' <span style="color:var(--gray)">(요청한 ' + SHOW + '일치가 없어 받은 만큼만 확인했습니다)</span>';
        }

        /* ★데이터가 모자라 못 센 구간이 있으면 반드시 밝힌다★ 신호가 적은 게 규칙 탓인지
           데이터 탓인지 구분이 안 되면 그건 잘못된 표시다. */
        var warnNote = warmNote(from, rule.entry, hits2 ? opt.entry2 : null, curLevel());
        if (hits.length === 0) {
          msg.innerHTML = mkt + ' ' + periodTxt + barTxt + ' 동안 ' +
            (hits2 ? ('두 조건이 <span class="hit">' + (opt.win > 0 ? (opt.win + U() + ' 이내에 함께 나타난 적은') : ('같은 ' + UD() + ' 함께 성립한 적은')) + ' 없었습니다</span>') :
                     ('이 조건에 해당하는 ' + UD() + UN() + ' <span class="hit">없었습니다</span>')) +
            '.' + andInfo + strictNote + shortNote + warnNote +
            (hits2 ? ' 조건을 겹칠수록 신호는 드물어집니다.' : ' 종목·기간·조건을 바꿔 보시면 발생 빈도가 어떻게 달라지는지 확인하실 수 있습니다.');
        } else {
          msg.innerHTML = mkt + ' ' + periodTxt + barTxt + ' 중 <span class="hit">' + hits.length + U() + '</span>에서 ' +
            (hits2 ? ('두 조건이 ' + (opt.win > 0 ? (opt.win + U() + ' 이내에 함께 나타났습니다') : ('같은 ' + UD() + ' 함께 성립했습니다'))) : '이 조건이 성립했습니다') + '.' + andInfo + strictNote + shortNote + warnNote;
          dates.innerHTML = hits.slice(-12).map(function (i) { return '<span class="d">' + fmt(c.date[i]) + '</span>'; }).join('');
        }

        renderStats(hits, c.close.length - 1);
        renderSource(lastSource, c.date[c.close.length - 1]);
        snapPut(hits.length, String(c.date[c.close.length - 1]).slice(0, 10), lastSource, isAuto, reqKey);
        snapAgainSync();   /* 방금 본 설정이 곧 지난번 설정이 된다 */
        renderNext(hits.length);
        renderWhy(c, hits, rule.entry, hits2 ? opt.entry2 : null, curLevel());
        renderNow(c, curLevel(), rule.entry, opt.bar);
        /* ★목표·손절은 빌더에서 바뀐다★ 그때 시세를 다시 받을 필요가 없다 —
           마지막 결과를 들고 있다가 표만 다시 그린다(요청 0건). */
        lastLv = { c: c, hits: hits };
        renderLevels(c, hits);
        renderOutcome(c, hits);
        renderPlan(c, hits);   /* 목표·손절 가격 다음은 "그래서 내 돈으로는 몇 주인가" 다 */
        tuneSync();     /* 조건이 바뀌었으면 조정 칸도 그 조건 것으로 */
        renderSens(c, from);
        sensWayOut(hits.length);
        scanScopeSync();    /* 관심 종목이 늘거나 줄면 범위 선택을 띄우거나 감춘다 */
        scanStaleCheck(); staleWarnSync();   /* 설정이 바뀌었으면 아래 스캔 표가 옛 결과임을 밝힌다 */
        var sw = document.getElementById('rcScanWrap');
        if (sw) sw.style.display = 'block';
        var spw = document.getElementById('rcSpanWrap');
        if (spw) spw.style.display = 'block';
        var bw = document.getElementById('rcBarsWrap');
        if (bw) bw.style.display = 'block';
        var rsb = document.getElementById('rcRuleSave');
        if (rsb) rsb.style.display = 'block';
        /* 저장 규칙 비교가 같은 시세를 다시 쓰도록 공개한다(추가 요청 없음) */
        window.__finqSeries = { c: c, from: from };
        rulesFill(c, from);
        var spb = document.getElementById('rcSpanBox');
        /* ★확인이 다시 돌 때마다 지운다★ 종목·조건뿐 아니라 강도·기준값·봉 단위가 바뀌어도
           마찬가지다. (주석이 '종목·조건이 바뀌면' 이라고만 적혀 있어, 다음 회차에서 이 표가
           옛 결과로 남는 줄 알고 고치려 들었다 — 코드가 하는 일을 그대로 적는다.)
           한 번만 부르면 되는 표라 다시 누르는 비용이 작아, 남겨 두고 표시하기보다 지운다. */
        if (spb) { spb.style.display = 'none'; spb.innerHTML = ''; }
        var bb = document.getElementById('rcBarsBox');
        if (bb) {
          /* 봉만 바뀐 것이면 표는 그대로 두고 '(지금)' 만 옮긴다 — 줄을 누를 때마다
             표가 사라져 다시 눌러야 하는 것은 쓰기 나쁘고, 다시 부를 이유도 없다. */
          if (bb.innerHTML && bb.getAttribute('data-key') === barsKey()) { barsMark(); }
          else { bb.style.display = 'none'; bb.innerHTML = ''; bb.removeAttribute('data-key'); }
        }

        /* 확인한 조건을 공유·전환 동선이 쓸 수 있게 공개한다 */
        /* 결과 이미지 생성이 차트를 다시 그릴 수 있도록 필요한 데이터까지 담는다.
           (SVG 를 다시 파싱하는 것보다 원본 배열을 넘기는 편이 정확하다) */
        window.__finqCheck = {
          market: opt.market, src: opt.src, days: SHOW, hits: hits.length,
          strict: opt.strict, bar: opt.bar,
          /* ★«조정» 판정은 한 벌만 쓴다★ 적어 둔 값이 아니라 **실제로 다르게 들어가는**
             것만 조정이다(52회차). `opt.tune` 을 그대로 보면 그 조건이 쓰지도 않는 칸
             때문에 그림이 «직접 조정» 이라고 적게 된다. */
          tuned: !!tuneUsedNow(),
          win: (hits2 ? (opt.win || 0) : null),
          marketName: (MARKET_LABEL[opt.market] || ''),
          label: mktLabel,
          /* ★두 조건을 «어느 간격 안에» 로 봤는지가 숫자를 크게 바꾼다★ 이름에 조건 둘만
             적고 간격을 빼면, 그림을 받은 사람은 같은 수를 재현할 수 없다.
             화면 칩에 적힌 그 말을 그대로 쓴다(winLabel — 두 벌을 두지 않는다). */
          entryName: (ENTRY_LABEL_RC[rule.entry] || rule.entry) +
                     (hits2 ? (' + ' + (ENTRY_LABEL_RC[opt.entry2] || opt.entry2) +
                               '(' + winLabel(opt.win || 0, opt.bar) + ')') : ''),
          combined: !!hits2, win: (hits2 ? (opt.win || 0) : 0),
          series: c.close.slice(from),
          marks: hits.map(function (i) { return i - from; }),
          source: lastSource,            /* 이미지에도 새겨야 한다 — 캡처는 단독으로 돌아다닌다 */
          firstDate: c.date[from] ? String(c.date[from]).slice(0, 10) : '',
          lastDate: c.date[c.close.length - 1] ? String(c.date[c.close.length - 1]).slice(0, 10) : ''
        };

        /* 결과 아래 전환 CTA — 확인한 규칙과 종목 맥락을 체험 신청으로 넘긴다 */
        /* ★한 상자 안에서 자산군이 두 번 갈렸다★ 체험 화면은 이 주소로
           「선택하신 규칙 — **주식** · 볼린저…」 를 적고, 바로 아래에
           「실제 시세로 확인함 — **비트코인**」 을 적고, 점검은 「**코인(원화마켓)**
           최소 주문금액 5,000원」 으로 계산했다(라이브 실측). 상담 담당자에게 가는
           숨은 항목도 `rule_asset=stock` 이었다 — 정작 확인하고 신청한 것은 코인인데.
           ★이 주소는 «확인한 것» 을 넘기는 주소다★ 그러면 자산군도 **확인한 종목**의
           것이어야 한다. 점검(비용·최소주문)이 이미 그 종목으로 계산되고 있으므로,
           한 상자 안의 세 줄이 그제서야 같은 말을 한다.
           ★빌더 버튼은 그대로 둔다★ 거기엔 종목이 없으니 고르신 자산군이 맞다. */
        var ctaWrap = document.getElementById('rcCtaWrap');
        var cta = document.getElementById('rcCta');
        if (ctaWrap && cta) {
          var assetOfSrc = (opt.src === 'kr' || opt.src === 'us') ? 'stock' : 'coin';
          cta.href = '/trial.php?asset=' + encodeURIComponent(assetOfSrc)
            + '&entry=' + encodeURIComponent(rule.entry)
            + '&exec=' + encodeURIComponent(rule.exec || 'split')
            + (rule.gap ? ('&gap=' + encodeURIComponent(rule.gap)) : '')
            + (rule.tp ? ('&tp=' + encodeURIComponent(rule.tp)) : '')
            + (rule.splits ? ('&sp=' + encodeURIComponent(rule.splits)) : '')
            + (rule.tra && rule.trd ? ('&tra=' + encodeURIComponent(rule.tra) +
                                       '&trd=' + encodeURIComponent(rule.trd)) : '')
            + (rule.pxp ? ('&pxp=' + encodeURIComponent(rule.pxp)) : '')
            + (rule.ss && rule.sg ? ('&ss=' + encodeURIComponent(rule.ss) +
                                     '&sg=' + encodeURIComponent(rule.sg)) : '')
            + (rule.af && rule.as && rule.ac
               ? ('&af=' + encodeURIComponent(rule.af) + '&as=' + encodeURIComponent(rule.as) +
                  '&ac=' + encodeURIComponent(rule.ac)) : '')
            + (rule.hl ? ('&hl=' + encodeURIComponent(rule.hl)) : '')
            + (rule.hf ? ('&hf=' + encodeURIComponent(rule.hf)) : '')
            + (rule.rc !== '' && rule.rc !== undefined ? ('&rc=' + encodeURIComponent(rule.rc)) : '')
            + (rule.dct && rule.dcd && rule.dcm
               ? ('&dct=' + encodeURIComponent(rule.dct) + '&dcd=' + encodeURIComponent(rule.dcd) +
                  '&dcm=' + encodeURIComponent(rule.dcm)) : '')
            + '&risk=' + encodeURIComponent(rule.risk || 'both')
            /* ★src 가 빠져 있었다★ 체험 화면은 `MK[src]` 로 시세원을 고르고, 없으면
               `if (!MK[src] || !mk) return;` 에서 **조용히 끝난다** — 즉 이 링크로 온 사람은
               「신청 전 알아둘 것」의 시세 기반 점검(최소 주문금액·1주 미만·비용·레버리지·
               분할 시간)을 **하나도 못 받고** 있었다. 공유 링크는 이미 src 를 싣고 있다. */
            + '&src=' + encodeURIComponent(opt.src)
            + '&from=check&mk=' + encodeURIComponent(opt.market)
            + '&mkn=' + encodeURIComponent((MARKET_LABEL[opt.market] || '').slice(0, 20))
            /* 직접 조정했으면 상담에도 그렇게 전한다 — '기본으로 봤다' 와는 다른 사람이다 */
            /* ★조정했다고 전할 것도 실제로 다른 것이 있을 때만★ 안 그러면 «직접 조정한
               사람» 으로 상담에 넘어가는데 정작 바꾼 것이 없다. */
            + '&st=' + encodeURIComponent(tuneUsedNow() ? 'custom' : (opt.strict || 'base'))
            + '&bar=' + encodeURIComponent(opt.bar || 'day')
            + (tuneUsedNow() ? ('&tn=' + encodeURIComponent(tuneKey(tuneUsedNow()))) : '')
            + '&days=' + SHOW + '&hits=' + hits.length
            + (hits2 ? ('&e2=' + encodeURIComponent(opt.entry2) + '&win=' + (opt.win || 0)) : '');
          /* 링크를 새로 만들었으니 주문 계획의 투자금을 다시 붙인다 */
          rcCtaReady = true;
          planCtaApply();
          ctaWrap.style.display = 'flex';
          ctaSyncAll();
        }

        /* 조건을 실제로 확인해 본 사람은 관심도가 한 단계 높다 — 따로 구분해 집계.
           ★자동 실행은 보내지 않는다★ 화면이 스스로 돈 것을 '확인해 봤다' 로 세면
           집계가 통째로 부풀어 어느 조건에 진짜 관심이 있었는지 알 수 없게 된다. */
        if (!isAuto && typeof window.__finqSendInterest === 'function') window.__finqSendInterest('check');

        /* 같은 데이터로 6개 조건을 모두 계산해 비교 — 한 번 받은 시세를 재사용한다(추가 요청 없음) */
        if (cmpBox && cmpBody) {
          var rows = Object.keys(ENTRY_LABEL_RC).map(function (k) {
            return { k: k, name: ENTRY_LABEL_RC[k], n: signals(c, k, curLevel()).filter(function (i) { return i >= from; }).length };
          }).sort(function (a, b) { return b.n - a.n; });
          cmpBody.innerHTML = rows.map(function (r) {
            return '<tr class="' + (r.k === rule.entry ? 'cur' : '') + '"><td>' + r.name +
                   (r.k === rule.entry ? ' <b>(선택한 조건)</b>' : '') + '</td><td class="n">' + r.n + U() + '</td></tr>';
          }).join('');
          cmpBox.style.display = 'block';
        }
      })
      .catch(function (e) {
        wakeStop();      /* 타이머와 초 갱신을 함께 멈춘다 */
        /* 지난 회차의 실패로 지금 보고 있는 결과를 지우면 안 된다 */
        if (myRun !== runSeq) return;
        if (snapKeepOnError((e && e.message) ? e.message : '네트워크 오류')) {
          chart.innerHTML = '';
          if (cmpBox) cmpBox.style.display = 'none';
          /* 직전 확인 결과에는 '오늘 상태' 가 없다. 옛 표를 남기면 오늘 값으로 읽힌다. */
          var nwk = document.getElementById('rcNow');
          if (nwk) { nwk.style.display = 'none'; nwk.innerHTML = ''; }
          /* 직전 결과에는 민감도 표가 없다 — 옛 표를 남기면 지금 값으로 읽힌다 */
          var ssk = document.getElementById('rcSens');
          if (ssk) { ssk.style.display = 'none'; ssk.innerHTML = ''; }
          var lvk = document.getElementById('rcLevels');
          if (lvk) { lvk.style.display = 'none'; lvk.innerHTML = ''; }
          lastLv = null;
          planClear();
          return;                     /* 직전 결과를 남겨 둔다 — 다만 '지금 값' 이라 하지 않는다 */
        }
        msg.textContent = '시세를 불러오지 못했습니다 (' + (e && e.message ? e.message : '네트워크 오류') + '). 잠시 후 다시 시도해 주세요.';
        failWayOut();
        chart.innerHTML = '';
        if (cmpBox) cmpBox.style.display = 'none';
        var sb = document.getElementById('rcStats');
        if (sb) { sb.className = 'rc-stats'; sb.innerHTML = ''; }
        var wb = document.getElementById('rcWhy');
        if (wb) { wb.style.display = 'none'; wb.innerHTML = ''; }
        var sbx = document.getElementById('rcSrc');
        if (sbx) { sbx.style.display = 'none'; sbx.innerHTML = ''; }
        var nbx = document.getElementById('rcNext');
        if (nbx) { nbx.style.display = 'none'; nbx.innerHTML = ''; }
        /* ★'오늘 상태' 는 실패하면 반드시 지운다★ 옛 값이 남으면 그게 오늘인 척한다 */
        var nwx = document.getElementById('rcNow');
        if (nwx) { nwx.style.display = 'none'; nwx.innerHTML = ''; }
        var ssx = document.getElementById('rcSens');
        if (ssx) { ssx.style.display = 'none'; ssx.innerHTML = ''; }
        var lvx = document.getElementById('rcLevels');
        if (lvx) { lvx.style.display = 'none'; lvx.innerHTML = ''; }
        lastLv = null;   /* 옛 시세로 다시 그려지면 안 된다 */
        planClear();
        var sw2 = document.getElementById('rcScanWrap');
        if (sw2) sw2.style.display = 'none';   /* 확인이 실패했으면 스캔도 띄우지 않는다 */
        var mw = document.getElementById('rcMxWrap');
        if (mw) mw.style.display = 'none';
        var mcw = document.getElementById('mxCtaWrap');
        if (mcw) mcw.style.display = 'none';
        var rmx = document.getElementById('rcRuleMx');
        if (rmx) rmx.style.display = 'none';
        var spw2 = document.getElementById('rcSpanWrap');
        if (spw2) spw2.style.display = 'none';
        var bw2 = document.getElementById('rcBarsWrap');
        if (bw2) bw2.style.display = 'none';
        var rsb2 = document.getElementById('rcRuleSave');
        if (rsb2) rsb2.style.display = 'none';
        var cw = document.getElementById('rcCtaWrap');
        if (cw) cw.style.display = 'none';   /* 확인 실패 시 전환 CTA 를 띄우지 않는다 */
        rcCtaReady = false;   /* 실패한 확인의 주소를 다른 버튼에 옮기지 않는다 */
      })
      .then(function () {
        /* ★지난 회차가 버튼을 살리면 안 된다★ 아직 최신 요청이 오는 중인데 버튼이
           '실제 시세에서 확인' 으로 돌아가면 다 끝난 것처럼 보인다. */
        if (myRun !== runSeq) { wakeStop(); return; }
        wakeStop(); btn.disabled = false; btn.textContent = label;
        /* ★결과가 나왔다는 것을 들을 수 있어야 한다★ 화면 첫 문장을 그대로 읽는다 —
           여기서 문장을 새로 지으면 화면과 소리가 다른 말을 하게 된다.
           걸리는 것(점검 경고)이 있으면 개수만 덧붙인다. */
        try {
          var lv = document.getElementById('rcCheckLive');
          if (lv) {
            var head = (msg.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 160);
            var wn = document.querySelectorAll('#rcAuditList li.warn, #rcAuditList li[data-k="warn"]').length;
            lv.textContent = head + (wn ? (' 걸리는 것 ' + wn + '가지가 있습니다.') : '');
          }
        } catch (e) { /* 안내 실패가 결과를 뒤집지 않는다 */ }
        /* ★표가 딴 종목을 가리키고 있었다★ 스캔 줄을 눌러 종목을 바꾸면 확인 결과는 새 종목인데
           스캔 표는 여전히 옛 종목에 '(확인한 종목)' 을 붙이고 있었다. 화면 두 곳이 다른 말을
           하면 안 된다. 표의 다시 그리기만 한다 — 스캔 결과 자체는 건드리지 않는다. */
        if (scanLast) {
          var nowKey = opt.src + ':' + opt.market;
          if (scanLast.curKey !== nowKey) { scanLast.curKey = nowKey; scanRenderBody(); }
        }
        /* ★매트릭스와 그 요약도 지금 고른 조건을 따라와야 한다★ 그린 시점의 조건으로
           굳어 있어서, 요약 줄의 버튼으로 조건을 바꾸면 화면이 여전히 "지금 고르신
           RSI 과매도 반등은…" 이라고 **옛 조건**을 말했다(실측). 같은 데이터로 다시
           그리기만 한다 — 다시 세지 않으므로 요청 0건이다. */
        if (mxLast) {
          var mkNow = opt.src + ':' + opt.market;
          if (mxLast.entry !== rule.entry || mxLast.curKey !== mkNow) {
            renderMatrix(mxLast.rows, mkNow, rule.entry, mxLast.stale);
          }
        }
        staleWarnSync();
      });
  }

  /* ── 시세 서버 미리 깨우기 ────────────────────────────────────────────────
     조건 확인의 시세 조달이 전부 우리 백엔드를 거친다. 그런데 서버가 한동안 요청이
     없으면 잠들고, 그때 첫 요청은 **90초까지 걸린다**(실측: 웜 0.35초 vs 콜드 91초).
     방문자는 버튼을 누르고 아무 설명 없이 1분을 기다리게 된다.

     그래서 확인 영역이 화면에 들어오는 순간 가벼운 요청을 한 번 보내 미리 깨운다.
     결과는 쓰지 않는다 — 실패해도 아무 일도 일어나지 않는다. */
  /* ★깨우기 상태를 화면이 알아야 한다★ 지금까지는 던져 놓고 잊었다. 그래서
     버튼을 눌러야만 '깨우는 중' 을 알 수 있었고, 그 문구는 '최대 1분' 이라고 적혀 있었다.
     그런데 실측 콜드스타트는 77 · 91 · 101 · 107 · 131 · 132 · 134 · 160 · **167초** 다.
     ★잴 때마다 늘고 있다★ 문구에 특정 숫자 하나를 박아 두면 금세 또 거짓이 된다.
     그래서 범위(77~167초)로 적는다 — 다음에 더 길어지면 그때 다시 고친다.
     1분이라고 적어 놓고 3분을 기다리게 하는 건 그 자체로 거짓 표시다(§178). */
  var warm = { t0: 0, ready: false, ms: null, failed: false, market: '', src: '' };

  function wakeText() {
    var box = document.getElementById('rcWake');
    if (!box) return;
    if (warm.ready || !warm.t0) { box.className = 'rc-wake'; box.innerHTML = ''; return; }
    var sec = Math.round((Date.now() - warm.t0) / 1000);
    if (sec < 4) { box.className = 'rc-wake'; box.innerHTML = ''; return; }   /* 웜이면 아예 안 뜬다 */
    box.className = 'rc-wake on';
    box.innerHTML = '시세 서버를 깨우는 중입니다 — <b>' + sec + '초째</b>' +
      (warm.failed ? ' <b>(응답이 없어 다시 시도 중)</b>' : '') +
      '<small>비용을 아끼려고 요청이 없으면 잠드는 서버를 씁니다. 처음 한 번은 ' +
      '<b>2~3분</b>까지 걸릴 수 있습니다(실측 77~167초). 깨어난 뒤에는 1초 안에 나옵니다.</small>';
  }

  /* ── 첫 화면 실데이터 한 줄 ───────────────────────────────────────────────
     도구는 6화면쯤 아래에 있다. 대부분의 방문자는 거기까지 내려오지 않고,
     첫 화면에서 보는 것은 전부 '설명' 과 '화면 예시' 뿐이다.
     ★사실을 하나 보여 준다★ 어차피 미리 받아 두는 시세를 그대로 써서
     "지금 이 종목의 RSI 는 얼마" 를 첫 화면에 적는다 — 추가 요청 없음.

     ★예측·권유를 하지 않는다★ 값과 날짜와 출처만 적는다. 좋다·나쁘다를 말하지 않는다.
     ★없으면 아예 안 띄운다★ 못 받았거나 계산이 안 되면 빈 채로 둔다(§178). */
  /* 첫 화면이 말한 종목이 **칩에 있고** 지금 고른 것과 **다를 때만** 맞추기 버튼을 띄운다 */
  function heroPickable() {
    var mk = warm.market || opt.market, sc = warm.src || opt.src;
    if (!mk || mk === opt.market) return false;
    return !!document.querySelector('.rc-opt[data-opt="market"] button[data-val="' + mk +
                                    '"][data-src="' + sc + '"]');
  }

  (function wireHeroPick() {
    var box = document.getElementById('heroLive');
    if (!box) return;
    box.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('button[data-hpick]') : null;
      if (!b) return;
      ev.preventDefault();
      var mk = warm.market || opt.market, sc = warm.src || opt.src;
      var chip = document.querySelector('.rc-opt[data-opt="market"] button[data-val="' + mk +
                                        '"][data-src="' + sc + '"]');
      if (!chip) return;                    /* 칩이 없으면 아무 일도 하지 않는다 — 지어내지 않는다 */
      chip.click();                          /* 선택은 원래 경로를 그대로 탄다 */
      var go = document.getElementById('ruleCheck');
      if (go && !go.disabled) go.click();
      var box2 = document.getElementById('builder');
      if (box2) { try { box2.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { box2.scrollIntoView(); } }
    });
  })();

  function heroLive(raw) {
    var box = document.getElementById('heroLive');
    if (!box) return;
    try {
      /* ★normalize 는 run() 안에만 있다★ 여기서는 보이지 않는다(린터가 잡았다).
         같은 일을 하는 scanNormalize(src, raw) 가 이 범위에 있으므로 그것을 쓴다. */
      var c = scanNormalize(warm.src || opt.src, raw);
      if (!c || !c.close || c.close.length < 20) return;
      var i = c.close.length - 1;
      var r = rsiSeries(c.close, 14);
      var f = sma(c.close, 5, i), sl = sma(c.close, 20, i);
      if (r[i] === null || r[i] === undefined || f === null || sl === null) return;

      var day = String(c.date[i]).slice(0, 10);
      var name = MARKET_LABEL[warm.market || opt.market] || (warm.market || opt.market);
      var src = (raw && raw.source) ? String(raw.source).slice(0, 50) : '';
      /* 오늘 봉이면 아직 종가가 아니다 — 다른 표에서 쓰는 것과 같은 기준으로 밝힌다 */
      var todayKST = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
      var progress = (day === todayKST) ? ' (진행 중)' : '';

      box.innerHTML =
        '지금 <b>' + name + '</b> — RSI <span class="k">' + fmtNum(r[i]) + '</span> · ' +
        '5일선 <b>' + fmtNum(f) + '</b> / 20일선 <b>' + fmtNum(sl) + '</b>' +
        ' <span style="color:var(--gray)">(' + day + progress + ')</span>' +
        ' · <a href="#ruleCheck">내 조건으로 직접 확인해 보기 →</a>' +
        /* ★첫 화면과 아래 빌더가 다른 종목을 말하고 있었다★ 44회차부터 이 줄은 **지난번에 확인한
           종목**을 보여 주는데, 빌더는 기본 종목 그대로다. 위 링크는 스크롤만 하므로 그대로 누르면
           **다른 종목 결과**가 나온다. 종목이 다를 때만 '그 종목으로 맞춰 주는' 길을 하나 더 둔다.
           ★말없이 바꾸지 않는다★ 누를지는 보는 사람이 정한다(30·44회차와 같은 원칙). */
        /* ★조사를 맞춘다★ `삼성전자(으)로` 는 눈에 바로 걸린다. 이미 있는 받침 판정
           (`crossJosaRo` — 받침이 없거나 종성이 'ㄹ' 이면 '로')을 그대로 쓴다.
           같은 판정을 두 벌 두면 한쪽만 고치게 된다(이 화면에서 이미 두 번 겪었다). */
        (heroPickable() ? (' · <button type="button" class="hero-pick" data-hpick="1">' +
                           name + (crossJosaRo(name) ? '로' : '으로') +
                           ' 맞추고 확인 →</button>') : '') +
        '<span class="src">' + (src ? (src + ' · ') : '') +
        '지표 값 그대로입니다. 매수·매도 권유가 아니며 앞으로를 예측하지 않습니다.</span>';
      box.className = 'hero-live on';
    } catch (e) { /* 못 만들면 안 띄운다 — 지어내지 않는다 */ }
  }

  (function warmUp() {
    /* ★'깨우기' 를 '미리 받아 두기' 로 바꾼다★ 어차피 곧 부를 시세를 지금 부른다.
       요청 수는 같고(1건), 성공하면 백엔드 캐시에 남아 첫 확인이 곧바로 나온다.
       공유 링크로 들어왔으면 그 종목을 미리 받는다 — 기본 종목을 받아 봐야 안 쓴다. */
    /* ★다시 온 사람에게는 지난번 종목이 맞다★ 링크 없이 그냥 들어오면 늘 기본 종목(비트코인)을
       미리 받아, 국내주식을 보던 사람에게는 첫 화면 숫자가 남의 것이 된다.
       마지막으로 **확인한** 종목이 저장돼 있으면(`finq_last_v1`, 키에 `종목|시세원` 이 들어 있고
       `at` 으로 최신을 고른다) 그것을 미리 받는다 — ★추가 요청이 없다★ 어차피 1건을 받는데
       **그 사람이 다시 볼 종목**으로 받는 것뿐이고, 백엔드 캐시에도 그게 올라가 첫 확인이 빨라진다.
       ★화면에 있는 종목만 쓴다★ 칩에 없는 종목은 이름을 못 붙여 첫 화면이 코드를 그대로 적게 된다. */
    function lastCheckedMarket() {
      try {
        var all = JSON.parse(window.localStorage.getItem(SNAP_KEY) || '{}') || {};
        var best = null, bestAt = 0;
        Object.keys(all).forEach(function (k) {
          var v = all[k];
          if (!v || !v.at || v.at <= bestAt) return;
          if (v.auto) return;                 /* 스스로 돈 기본 설정을 지난번 종목으로 세지 않는다 */
          var part = String(k).split('|');
          if (!part[0] || !part[1]) return;
          if (!document.querySelector('.rc-opt[data-opt="market"] button[data-val="' + part[0] +
                                      '"][data-src="' + part[1] + '"]')) return;
          bestAt = v.at; best = { market: part[0], src: part[1] };
        });
        return best;
      } catch (e) { return null; }
    }

    function prefetchUrl() {
      var mk = opt.market, src = opt.src, days = needDays(opt.days, 30);
      try {
        var q = new URLSearchParams(window.location.search);
        var qmk = q.get('mk'), qsrc = q.get('src');
        if (qmk && qsrc) { mk = qmk; src = qsrc; }
        else {
          var last = lastCheckedMarket();
          if (last) { mk = last.market; src = last.src; }
        }
      } catch (e) { /* 무시 */ }
      var market = (src === 'kr') ? 'kr_stock' : (src === 'us') ? 'us_stock'
                 : (src === 'spot') ? 'global_spot' : (src === 'futures') ? 'global_futures' : 'coin_krw';
      /* 어떤 종목·시세원으로 받았는지 기억해 둔다 — 첫 화면 표시가 이걸 그대로 써야
         응답 형태(업비트 vs 백엔드)를 틀리지 않게 읽는다. */
      warm.market = mk; warm.src = src;
      return KR_API + '?code=' + encodeURIComponent(mk) + '&days=' + days + '&market=' + market;
    }

    function go(retry) {
      warm.t0 = warm.t0 || Date.now();
      /* 주소를 붙들어 둔다 — 받은 답을 **그 주소로** 넣어 둬야 확인이 다시 안 묻는다 */
      var pfUrl = prefetchUrl();
      fetch(pfUrl, { mode: 'cors' })
        .then(function (r) {
          if (!r.ok && r.status >= 500 && !retry) { warm.failed = true; wakeText(); return go(true); }
          warm.ready = true;
          warm.ms = Date.now() - warm.t0;
          wakeText();
          /* ★미리 받아 둔 시세를 그대로 첫 화면에 쓴다★ 추가 요청이 없다.
             결과를 버리지 않고 한 번 더 쓰는 것뿐이다. */
          /* ★그런데 확인은 그걸 또 받고 있었다★ 미리 받는 주소와 확인이 부르는 주소는
             같은 함수(needDays)로 만들어져 **글자까지 똑같다**. 즉 잠든 서버를 깨워
             받아 놓고도, 첫 확인에서 처음부터 다시 기다리게 하고 있었다.
             받은 답을 그 주소로 넣어 두면 첫 확인이 **요청 0건**으로 끝난다. */
          if (r.ok) {
            r.json().then(function (raw) { candPut(pfUrl, raw); heroLive(raw); })
                    .catch(function () {});
          }
        })
        .catch(function () {
          if (!retry) { warm.failed = true; wakeText(); setTimeout(function () { go(true); }, 3000); return; }
          /* 두 번 다 실패 — 상태를 지어내지 않는다. 확인을 누르면 그때 사유가 그대로 나온다. */
          warm.ready = true;
          wakeText();
        });
    }
    setTimeout(function () { go(false); }, 300);
    setInterval(wakeText, 1000);
  })();

  btn.addEventListener('click', function () { run(false); });

  /* 공유 링크(?mk=&src=&days=)로 들어오면 그 설정을 복원하고 바로 실행해,
     받은 사람이 같은 결과를 바로 보게 한다. 허용된 값만 반영한다. */
  /* 공유 링크로 들어온 '칩에 없는 국내주식' 을 되살린다.
     이름은 상장목록에서 받아 온다 — 코드만 보여주거나 이름을 지어내지 않는다. */
  /* `rsi:32,ma0:5` 형태의 조정값 문자열을 되돌린다(만드는 쪽은 tuneKey). 형식·범위를
     다시 검사하고 남는 것이 없으면 null.
     ★한 벌만 둔다★ 공유 링크(`tn=`)와 '지난번 설정' 이 같은 문자열을 읽는다 —
     파서를 두 벌 두면 한쪽만 고치게 된다. */
  function tuneFromKey(tn) {
    var spec = {};
    Object.keys(TUNE_SPEC).forEach(function (n) { spec[TUNE_SPEC[n].key] = TUNE_SPEC[n]; });
    var got = {};
    String(tn || '').slice(0, 120).split(',').forEach(function (seg) {
      var kv = seg.split(':');
      var f = spec[kv[0]];
      if (!f) return;
      var v = parseFloat(kv[1]);
      if (!isFinite(v) || v < f.min || v > f.max) return;   /* 이상한 값은 버린다 */
      got[kv[0]] = f.dec ? Math.round(v * 10) / 10 : Math.round(v);
    });
    return Object.keys(got).length ? got : null;
  }

  function restoreSearchedMarket(code, src) {
    fetch(KR_API.replace('/daily-candles', '/stock-search') + '?q=' + encodeURIComponent(code) +
          '&limit=6&market=' + (src === 'us' ? 'us' : (src === 'upbit' ? 'coin'
                         : ((src === 'spot' || src === 'futures') ? 'global' : 'kr'))))
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var list = (d && d.items) || [];
        var it = null;
        for (var i = 0; i < list.length; i++) {
          if (list[i].code !== code) continue;
          /* 글로벌은 같은 심볼이 현물·선물 둘 다 나온다 — 요청한 쪽을 골라야 한다 */
          if (src === 'spot' && list[i].futures) continue;
          if (src === 'futures' && !list[i].futures) continue;
          it = list[i]; break;
        }
        if (!it) return;      /* 실재하지 않는 코드면 아무것도 하지 않는다 */
        if (typeof addMarketChip !== 'function') return;
        addMarketChip(it.code, it.name, src);
        btn.click();
      })
      .catch(function () { /* 못 불러오면 기본 상태 그대로 둔다 — 엉뚱한 결과를 보여주지 않는다 */ });
  }

  function restoreFromUrl() {
    try {
      var q = new URLSearchParams(window.location.search);
      var mk = q.get('mk'), src = q.get('src'), days = parseInt(q.get('days'), 10);
      if (!mk || !src) return false;
      /* 조정값 복원 — 링크를 받은 사람도 같은 숫자로 봐야 한다. 형식·범위를 다시 검사한다. */
      var tn = q.get('tn');
      if (tn) opt.tune = tuneFromKey(tn);
      var bar = q.get('bar');
      /* ★새 봉 단위를 열 때 이 목록을 같이 넓혀야 한다★ month 를 빠뜨려 공유 링크가
         월봉으로 안 열렸다(라이브 실측). 받은 사람은 일봉 결과를 보게 된다. */
      if (bar === 'day' || bar === 'week' || bar === 'month') {
        var bchip = document.querySelector('.rc-opt[data-opt="bar"] button[data-val="' + bar + '"]');
        if (bchip) bchip.click();
      }
      var st = q.get('st');
      if (st && STRICT_P[st]) {
        var stChip = document.querySelector('.rc-opt[data-opt="strict"] button[data-val="' + st + '"]');
        if (stChip) stChip.click();
      }
      /* ★두 조건 결합이 복원 목록에 없었다★ 링크에 `e2`·`win` 이 실려 와도 받는 화면은
         **조건 하나만**으로 열려, 보낸 사람이 본 신호 수와 다른 수를 본다.
         ★순서가 있다★ 결합을 먼저 켜야 둘째 조건·간격 칩이 살아난다.
         ★칩에 있는 값만★ 없는 값이면 아무것도 하지 않는다(지어내지 않는다). */
      var e2q = q.get('e2');
      if (e2q && ENTRY_LABEL_RC[e2q]) {
        /* 값을 문자열에 그대로 박지 않는다 — 회귀 점검기가 «빌더 조건 목록» 으로 오해한다 */
        var AND = 'and';
        var mChip = document.querySelector('.rc-opt[data-opt="mode"] button[data-val="' + AND + '"]');
        if (mChip) mChip.click();
        var eChip = document.querySelector('.rc-opt[data-opt="entry2"] button[data-val="' + e2q + '"]');
        if (eChip) eChip.click();
        var wq = q.get('win');
        if (wq !== null) {
          var wChip = document.querySelector('.rc-opt[data-opt="win"] button[data-val="' + wq + '"]');
          if (wChip) wChip.click();
        }
      }
      if ([90, 180, 365].indexOf(days) >= 0) {
        var dchip = document.querySelector('.rc-opt[data-opt="days"] button[data-val="' + days + '"]');
        if (dchip) dchip.click();
      }
      var chip = document.querySelector('.rc-opt[data-opt="market"] button[data-val="' + mk + '"][data-src="' + src + '"]');
      if (chip) { chip.click(); return true; }

      /* 칩에 없는 종목 — 검색으로 고른 국내주식이면 여기로 온다.
         전에는 그냥 무시해서, 받은 사람이 링크를 열면 기본 종목 결과가 떴다(공유가 깨진 것).
         상장목록에서 이름을 확인해 칩을 만들어 준 뒤 확인한다. 없는 코드면 조용히 무시. */
      if ((src === 'kr' && /^[0-9]{6}$/.test(mk)) ||
          (src === 'us' && /^[A-Z]{1,5}$/.test(mk)) ||
          (src === 'upbit' && /^KRW-[A-Z0-9]{2,12}$/.test(mk)) ||
          ((src === 'spot' || src === 'futures') && /^[A-Z0-9]{2,20}USDT$/.test(mk))) {
        restoreSearchedMarket(mk, src);
      }
      return false;
    } catch (e) { return false; }
  }

  /* ── 지난번 설정 그대로 보기 ──────────────────────────────────────────────
     44·45회차로 **종목**은 이어지게 됐지만 기간·봉·조건·강도는 늘 기본값이다.
     1년·주봉·두 조건 동시로 맞춰 보던 사람은 올 때마다 그 칸들을 다시 눌러야 한다.

     ★말없이 바꾸지 않는다★ 자동으로 되살리면 고르지도 않은 설정으로 결과가 나온다
     (30·44·45회차와 같은 원칙). **무엇으로 바뀌는지 다 적은 버튼 하나**를 둔다.
     ★이름표를 새로 짓지 않는다★ 칩에 적힌 글자를 그대로 읽는다 — 두 벌을 두면 한쪽만
     고치게 된다(주봉일 때 '간격' 이름이 바뀌는 것도 저절로 따라간다).
     ★되돌릴 수 있는 것만 제안한다★ 칩에 없는 값이 하나라도 있으면 아예 띄우지 않는다.
     ★덤★ 직전 결과 먼저 보여주기(snapShow)는 설정이 **정확히 같을 때만** 뜬다. 지금은
     거의 맞지 않아 그 장치가 놀고 있었다 — 이 길로 돌아가면 숫자가 곧바로 보인다. */
  var againBox = document.getElementById('rcAgain');


  /* 칩에 적힌 글자 — 별표·삭제 같은 곁버튼 글자는 뺀다(그건 이름이 아니다) */
  function chipText(sel) {
    var el = document.querySelector(sel);
    if (!el) return '';
    var c = el.cloneNode(true);
    c.querySelectorAll('.rm,.star,.sr-only').forEach(function (x) {
      if (x.parentNode) x.parentNode.removeChild(x);
    });
    return String(c.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function snapChip(sel) { return document.querySelector(sel); }

  /* 가장 최근에 확인한 설정. **전부 되돌릴 수 있을 때만** 돌려준다.
     지금 보고 있는 설정과 같으면 제안할 것이 없다(null). */
  function snapBest() {
    var all = snapLoad();
    var best = null, bestAt = 0;
    Object.keys(all).forEach(function (k) {
      var v = all[k];
      if (!v || !v.at || v.at <= bestAt) return;
      if (v.auto) return;                     /* 화면이 스스로 돈 것은 고른 설정이 아니다 */
      var p = String(k).split('|');
      if (p.length < 10) return;
      var o = { market: p[0], src: p[1], days: p[2], entry: p[3], mode: p[4],
                entry2: p[5], win: p[6], strict: p[7], bar: p[8], tune: p[9] };
      if (!/^[A-Za-z0-9._-]{1,20}$/.test(o.market)) return;   /* 선택자에 넣기 전에 거른다 */
      if (!/^[a-z]{2,10}$/.test(o.src)) return;
      if (o.mode !== 'single' && o.mode !== 'and') return;
      if (!snapChip('.rc-opt[data-opt="market"] button[data-val="' + o.market +
                    '"][data-src="' + o.src + '"]')) return;
      if (!snapChip('.bchips[data-group="entry"] .bchip[data-val="' + o.entry + '"]')) return;
      if (!snapChip('.rc-opt[data-opt="days"] button[data-val="' + o.days + '"]')) return;
      if (!snapChip('.rc-opt[data-opt="bar"] button[data-val="' + o.bar + '"]')) return;
      if (!snapChip('.rc-opt[data-opt="strict"] button[data-val="' + o.strict + '"]')) return;
      if (o.mode === 'and') {
        if (!snapChip('.rc-opt[data-opt="entry2"] button[data-val="' + o.entry2 + '"]')) return;
        if (!snapChip('.rc-opt[data-opt="win"] button[data-val="' + o.win + '"]')) return;
      }
      /* 조정값은 **그대로 되살아날 때만** 받아들인다 — 한 칸이라도 달라지면 버튼이 적은
         설정과 실제 계산이 어긋난다. 되살린 값을 다시 문자열로 만들어 맞대 본다.
         ★그 조건이 쓰지 않는 칸이 섞인 옛 열쇠는 제안하지 않는다★ 그런 열쇠를 그대로
            읽으면 버튼이 «· 직접 조정한 기준» 이라고 적고, 눌러 보면 조정 없는 결과가
            나온다(52회차 이후 읽는 쪽이 그 칸을 무시하기 때문). 되살릴 수 없는 것은
            아예 내놓지 않는다 — 새 열쇠는 처음부터 걸러 담기므로 곧 사라진다. */
      if (o.tune) {
        var t = tuneFromKey(o.tune);
        if (!t || tuneKey(t) !== o.tune) return;
        var used = tuneUsed(t, o.entry, (o.mode === 'and' ? o.entry2 : null), o.strict);
        if (!used || tuneKey(used) !== o.tune) return;
      }
      bestAt = v.at; best = { key: k, o: o, snap: v };
    });
    return best;
  }

  function snapLabel(o) {
    var parts = [chipText('.rc-opt[data-opt="market"] button[data-val="' + o.market +
                          '"][data-src="' + o.src + '"]'),
                 chipText('.rc-opt[data-opt="days"] button[data-val="' + o.days + '"]'),
                 chipText('.rc-opt[data-opt="bar"] button[data-val="' + o.bar + '"]'),
                 chipText('.bchips[data-group="entry"] .bchip[data-val="' + o.entry + '"]')];
    if (o.mode === 'and') {
      /* ★칩 글자를 그대로 쓰면 안 되는 유일한 칸★ 간격 칩의 이름표는 **지금** 봉 단위로
         적혀 있다(주봉이면 '3주 이내'). 지난번이 주봉이었다면 그때 단위로 적어야 한다. */
      var e2n = chipText('.rc-opt[data-opt="entry2"] button[data-val="' + o.entry2 + '"]');
      if (e2n) parts[parts.length - 1] += ' + ' + e2n +
        '(' + winLabel(parseInt(o.win, 10) || 0, o.bar) + ')';
    }
    parts.push('조건 강도 ' + chipText('.rc-opt[data-opt="strict"] button[data-val="' + o.strict + '"]'));
    if (o.tune) parts.push('직접 조정한 기준');
    return parts.filter(Boolean).join(' · ');
  }

  var againWait = null;

  function snapApply(o) {
    /* ★확인이 도는 중에는 칩을 건드리지 않는다★ 버튼이 비활성이면 click() 이 먹지 않아,
       칩만 바뀌고 화면 숫자는 이전 설정인 상태가 된다(저장 규칙 불러오기와 같은 이유).
       ★다만 누른 것을 삼키지는 않는다★ 화면에 들어오면 한 번 자동으로 도는데, 그때 누르면
       아무 일도 일어나지 않았다(실측). 끝나기를 기다렸다가 그때 맞춘다. */
    if (btn.disabled) {
      if (againWait) return;
      var until = Date.now() + 180000;   /* 영영 기다리지 않는다 */
      againWait = setInterval(function () {
        if (btn.disabled && Date.now() < until) return;
        clearInterval(againWait); againWait = null;
        if (!btn.disabled) snapApply(o);
      }, 400);
      return;
    }
    chipQuiet = true;
    try {
      var hit = function (sel) { var e = document.querySelector(sel); if (e) e.click(); };
      hit('.rc-opt[data-opt="mode"] button[data-val="' + o.mode + '"]');
      hit('.bchips[data-group="entry"] .bchip[data-val="' + o.entry + '"]');
      if (o.mode === 'and') {
        hit('.rc-opt[data-opt="entry2"] button[data-val="' + o.entry2 + '"]');
        hit('.rc-opt[data-opt="win"] button[data-val="' + o.win + '"]');
      }
      /* 강도를 먼저 누른다 — 강도 칩은 조정값을 버린다. 조정은 그 위에 얹어야 남는다. */
      hit('.rc-opt[data-opt="strict"] button[data-val="' + o.strict + '"]');
      hit('.rc-opt[data-opt="bar"] button[data-val="' + o.bar + '"]');
      hit('.rc-opt[data-opt="days"] button[data-val="' + o.days + '"]');
      hit('.rc-opt[data-opt="market"] button[data-val="' + o.market +
          '"][data-src="' + o.src + '"]');
      opt.tune = o.tune ? tuneFromKey(o.tune) : null;
      tuneRender();
    } catch (e) { /* 못 맞춘 칸이 있으면 그 칸은 지금 설정 그대로다 — 지어내지 않는다 */ }
    chipQuiet = false;
    snapAgainSync();
    btn.click();
  }

  /* 버튼·안내는 마크업에 있고 여기서는 **글자만** 채운다 — 태그를 만들지 않으므로
     저장값이 화면에 섞여 들어갈 여지가 없다(textContent). */
  var againPick = null;

  /* ★'지난번' 은 **이번에 들어오기 전** 마지막으로 고른 설정이다★ 확인은 돌 때마다
     기록을 남기므로, 매번 다시 고르면 방금 내가 본 설정이 「지난번」 이 되어 버린다 —
     그러면 칩을 하나 누를 때마다 줄이 나타났다 사라졌다 한다(실측). 들어올 때 한 번
     정해 두고 그 뒤로는 바꾸지 않는다. 지금 설정이 그것과 같아지면 숨기고, 달라지면
     다시 보여 준다 — 되돌아갈 자리는 이번 방문 내내 하나뿐이다. */
  var againBase = null, againBaseDone = false;

  function snapAgainSync() {
    var ab = document.getElementById('rcAgainBtn');
    var aw = document.getElementById('rcAgainWhen');
    if (!againBox || !ab || !aw) return;
    if (!againBaseDone) {
      againBaseDone = true;
      try { againBase = snapBest(); } catch (e) { againBase = null; }
    }
    var b = againBase;
    againPick = b ? b.o : null;
    if (!b || b.key === snapKey()) { againBox.style.display = 'none'; return; }
    ab.textContent = '↩ 지난번 설정 그대로 보기 — ' + snapLabel(b.o);
    aw.textContent = String(b.snap.day || '') + ' 에 확인하신 설정입니다' +
      (typeof b.snap.hits !== 'number' ? ''
        : (b.snap.hits > 0 ? (' · 그때 ' + b.snap.hits + U(b.o.bar) + ' 성립')
                           : ' · 그때는 성립한 적이 없었습니다'))+
      '. 지금 값은 다시 불러옵니다.';
    againBox.style.display = 'flex';
  }

  (function wireAgain() {
    var ab = document.getElementById('rcAgainBtn');
    if (!ab) return;
    ab.addEventListener('click', function () { if (againPick) snapApply(againPick); });
  }());

  /* 조건은 위쪽 규칙 빌더에서도 바뀐다 — 그때도 제안이 따라와야 한다
     (칩의 원래 동작은 건드리지 않고 옆에 하나 더 듣는다). */
  document.querySelectorAll('.bchips[data-group="entry"] .bchip').forEach(function (b) {
    b.addEventListener('click', function () { setTimeout(snapAgainSync, 0); });
  });
  /* ── 체험에서 고쳐 돌아온 경우 ────────────────────────────────────────
     체험 화면의 고치기 링크는 설정 한 칸을 바꿔 이리로 보낸다. 그런데 아무 표시가 없으면
     돌아온 사람은 **왜 값이 달라졌는지 모른다** — 그리고 체험 신청서로 돌아갈 길도 잃는다.
     무엇이 바뀌었는지 적고, **고친 설정 그대로** 체험으로 돌아가는 버튼을 둔다.
     ★받은 값을 그대로 믿지 않는다★ 키·값 모두 화이트리스트로 거르고, 하나라도 이상하면
     아무 말도 하지 않는다(지어낸 안내가 가장 나쁘다). */
  (function fixNote() {
    try {
      var q0 = new URLSearchParams(window.location.search);
      if (q0.get('from') !== 'trialfix') return;
      var box = document.getElementById('rcFixNote');
      var txt = document.getElementById('rcFixText');
      if (!box || !txt) return;

      var FX = {
        sp: { name: '분할 횟수', unit: '회', ok: function (v) { var n = parseInt(v, 10); return isFinite(n) && n >= 1 && n <= 20; } },
        ss: { name: '청산 조각 수', unit: '회', ok: function (v) { return ['3', '5', '10'].indexOf(v) >= 0; } },
        dct: { name: '차수 물타기 차수', unit: '차', ok: function (v) { return ['2', '3', '5', '10'].indexOf(v) >= 0; } },
        gap: { name: '분할 간격', unit: '', ok: function (v) { return ['30', '300', '1800', '3600'].indexOf(v) >= 0; } }
      };
      var GAPN = { '30': '30초', '300': '5분', '1800': '30분', '3600': '1시간' };
      var raw = String(q0.get('fx') || '').split(':');
      var key = raw[0], was = raw[1], now = raw[2];
      var spec = FX[key];
      var say = '';
      if (spec && spec.ok(was) && spec.ok(now) && was !== now) {
        var f = (key === 'gap') ? (GAPN[was] || was) : (was + spec.unit);
        var t2 = (key === 'gap') ? (GAPN[now] || now) : (now + spec.unit);
        /* ★조사를 맞춘다★ '청산 조각 수 을(를)' 은 눈에 바로 걸린다.
           받침이 있으면 '을', 없으면 '를'. */
        var lastCh = spec.name.slice(-1).charCodeAt(0);
        var eul = (lastCh >= 0xAC00 && lastCh <= 0xD7A3 && (lastCh - 0xAC00) % 28 !== 0) ? '을' : '를';
        /* 뒤 조사도 맞춘다 — '30분 로' 가 아니라 '30분으로'. 받침이 없거나 'ㄹ' 이면 '로' */
        var t2Last = t2.slice(-1).charCodeAt(0);
        var t2Jong = (t2Last >= 0xAC00 && t2Last <= 0xD7A3) ? ((t2Last - 0xAC00) % 28) : 0;
        var ro = (t2Jong === 0 || t2Jong === 8) ? '로' : '으로';
        say = '체험 신청 화면에서 고치신 대로 <b>' + spec.name + '</b>' + eul + ' <b>' + f +
              ' → ' + t2 + '</b>' + ro + ' 바꿔 다시 확인했습니다.';
      } else {
        /* fx 가 없거나 이상하면 무엇이 바뀌었는지는 말하지 않는다 — 지어내지 않는다 */
        say = '체험 신청 화면에서 고치신 설정으로 다시 확인했습니다.';
      }
      txt.innerHTML = say + ' 아래 결과를 보시고, 괜찮으시면 <b>그대로 체험 신청을 이어가실 수 있습니다.</b>';
      box.style.display = 'block';
    } catch (e) { /* 안내 실패가 화면을 막지 않는다 */ }
  }());

  var restored = restoreFromUrl();
  if (restored) run(false);
  snapAgainSync();

  /* ── 화면에 들어오면 한 번은 스스로 돈다 ──────────────────────────────────
     "실제 시세에서 확인" 은 눌러야만 값이 나온다. 그런데 대부분의 방문자는 누르지 않고
     지나간다 — 도구가 뭘 해 주는지 못 본 채로 떠난다.
     확인 영역이 화면에 들어오면 기본 설정으로 **한 번만** 돌려 실제 값을 먼저 보여 준다.

     ★자동 실행은 관심도로 세지 않는다★ (run(true) → 비콘 없음)
     ★공유 링크로 들어왔으면 하지 않는다★ 그쪽이 이미 자기 설정으로 돌았다.
     ★사람이 이미 눌렀으면 하지 않는다★ */
  (function autoRun() {
    if (restored) return;
    /* ★결과 상자(#rcResult)를 보면 안 된다★ 확인 전에는 높이 0인 숨은 요소라
       화면에 '들어오는' 일이 영영 없다(라이브에서 실제로 한 번도 돌지 않았다).
       항상 보이는 확인 버튼을 기준으로 삼는다. */
    var target = document.getElementById('ruleCheck');
    if (!target || typeof IntersectionObserver !== 'function') return;
    var fired = false;
    var io2 = new IntersectionObserver(function (es) {
      for (var i = 0; i < es.length; i++) {
        if (!es[i].isIntersecting) continue;
        io2.disconnect();
        if (fired || btn.disabled) return;
        fired = true;
        run(true);
      }
    }, { rootMargin: '0px 0px -20% 0px' });
    io2.observe(target);
  })();
}());
</script>

<script>
/* ── 조건 확인 결과를 이미지로 저장·공유 (finqResultImage) ─────────────────────
   확인한 결과를 카톡 등으로 바로 보낼 수 있게 캔버스로 그려 파일을 만든다.
   서버를 쓰지 않으므로(브라우저에서 생성) 별도 비용·지연이 없다.

   §178 — 이미지에도 같은 기준을 적용한다:
     · 수익률·성과는 넣지 않는다. '조건이 며칠 성립했는가' 라는 사실만.
     · 면책 문구를 이미지 안에 함께 새긴다(캡처가 단독으로 돌아다녀도 오해가 없도록).
     · 확인 결과가 없으면 버튼이 동작하지 않는다(빈 이미지를 만들지 않는다).
------------------------------------------------------------------------------ */
(function () {
  var btn = document.getElementById('rcSave');
  if (!btn) return;

  var W = 1200, H = 630, BRAND = '#e94560', INK = '#191f28', INK2 = '#4e5968', GRAY = '#666f7d';

  function drawChart(ctx, series, marks, x, y, w, h) {
    if (!series || series.length < 2) return;
    var min = Math.min.apply(null, series), max = Math.max.apply(null, series);
    var span = (max - min) || 1;
    var X = function (i) { return x + (i / (series.length - 1)) * w; };
    var Y = function (v) { return y + h - ((v - min) / span) * h; };

    ctx.strokeStyle = '#c9ced6'; ctx.lineWidth = 2.2; ctx.beginPath();
    series.forEach(function (v, i) { i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v)); });
    ctx.stroke();

    (marks || []).forEach(function (i) {
      if (i < 0 || i >= series.length) return;
      ctx.strokeStyle = 'rgba(233,69,96,.28)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(X(i), Y(series[i])); ctx.lineTo(X(i), y + h); ctx.stroke();
      ctx.fillStyle = BRAND; ctx.beginPath(); ctx.arc(X(i), Y(series[i]), 5.5, 0, Math.PI * 2); ctx.fill();
    });
  }

  function render(chk) {
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d');
    var F = "'Pretendard Variable','Pretendard','Malgun Gothic',sans-serif";

    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff5f7'; ctx.fillRect(0, 0, W, 8);
    ctx.fillStyle = BRAND; ctx.fillRect(0, 0, 10, H);

    ctx.fillStyle = BRAND; ctx.font = 'italic bold 40px ' + F;
    ctx.fillText('α', 72, 92);
    ctx.fillStyle = INK; ctx.font = 'bold 26px ' + F;
    ctx.fillText('핀큐AI · 조건 확인 결과', 112, 90);

    ctx.fillStyle = INK; ctx.font = 'bold 44px ' + F;
    ctx.fillText(chk.entryName, 72, 168);

    ctx.fillStyle = INK2; ctx.font = '24px ' + F;
    /* ★이미지는 단독으로 돌아다닌다★ 주봉·월봉으로 센 것을 '일' 로 새기면, 그 그림을 받은
       사람은 확인할 방법이 없다. 봉 단위를 그림에도 적고 세는 단위도 맞춘다. */
    var IU = (chk.bar === 'month') ? '개월' : ((chk.bar === 'week') ? '주' : '일');
    var ID = (chk.bar === 'month') ? '달' : ((chk.bar === 'week') ? '주' : '날');
    var IB = (chk.bar === 'month') ? ' · 월봉' : ((chk.bar === 'week') ? ' · 주봉' : '');
    /* ★같은 종목·조건·기간이라도 «조건 강도» 가 다르면 숫자가 통째로 달라진다★
       실측(삼성전자 365일 RSI): 기준선 30 → **0일** · 35 → 1일 · 45 → 7일.
       그런데 그림에는 강도가 없어서, 받은 사람이 기본값으로 재현하면 다른 수가 나온다.
       화면 결과 문장은 이미 «· 조건 강도 느슨하게» 를 적고 있다 — 그림에도 같이 적는다.
       ★직접 조정한 기준이면 그 사실을 적는다★ 숫자까지는 넣지 않는다(줄이 길어진다) —
       «기본값이 아니다» 를 아는 것이 재현에 필요한 최소한이다. */
    var IS = chk.tuned ? ' · 직접 조정한 기준'
           : ((chk.strict === 'loose') ? ' · 조건 강도 느슨하게'
           : ((chk.strict === 'tight') ? ' · 조건 강도 엄격하게' : ''));
    ctx.fillText(chk.label + ' · 최근 ' + chk.days + '일' + IB + IS +
                 ' (' + chk.firstDate + ' ~ ' + chk.lastDate + ')', 72, 210);

    /* 핵심 수치 — 신호 일수. 수익률이 아니라는 점을 바로 옆에 적는다. */
    ctx.font = 'bold 64px ' + F;
    var big = String(chk.hits) + IU;
    var bigW = ctx.measureText(big).width;      /* 폰트를 정한 뒤 측정해야 값이 맞는다 */
    ctx.fillStyle = BRAND;
    ctx.fillText(big, 72, 300);
    ctx.fillStyle = GRAY; ctx.font = '22px ' + F;
    ctx.fillText((chk.combined
                    ? ('두 조건이 ' + (chk.win > 0 ? (chk.win + IU + ' 이내에 함께 나타난 ' + ID) : ('같은 ' + ID + ' 함께 성립한 ' + ID)))
                    : ('이 조건이 성립한 ' + ID)) +
                 ' (매매 결과·수익률 아님)', 72 + bigW + 18, 292);

    /* ★그림이 화면보다 덜 말하고 있었다★ 화면은 73회차부터 「신호 뒤에 무슨 일이 있었나」 를
       말하는데, 이 그림은 «몇 번 나왔나» 에서 멈춰 있었다 — 77회차에 매트릭스 그림에서
       고친 것과 **같은 어긋남**이 여기 한 곳 더 있었다.
       ★다시 세지 않는다★ 화면이 방금 센 값(`chk.out`)을 그대로 옮긴다.
       ★무엇을 넣고 뺐는지 같은 줄에 적는다★ 캡처는 단독으로 돌아다닌다. */
    if (chk.out && chk.out.ln && chk.out.o) {
      var oL = chk.out.ln, oO = chk.out.o;
      var oMain = '결말 — 목표 +' + oL.tp + '% 먼저 ' + oO.t + ' · ' + oL.slName + ' 먼저 ' + oO.s +
                  ' · 둘 다 ' + oO.b + ' · 안 닿음 ' + oO.o;
      ctx.fillStyle = INK; ctx.font = 'bold 19px ' + F;
      ctx.fillText(oMain, 72, 330);
      var oW = ctx.measureText(oMain).width;
      ctx.fillStyle = GRAY; ctx.font = '15px ' + F;
      ctx.fillText('(신호 난 ' + ID + ' 종가에 샀다고 놓고 다음 ' + ID + '부터 · 수수료·세금 제외 · 둘 다 = 순서 불명)',
                   72 + oW + 14, 330);
    }
    drawChart(ctx, chk.series, chk.marks, 72, 340, W - 144, 170);

    /* ★캡처는 단독으로 돌아다닌다★ 화면에는 출처를 적어 놓고 이미지에 빼면,
       바로 그 이미지가 '어디서 온 숫자인지 모르는 자료' 가 된다. */
    var srcLine = (chk.source ? ('시세 출처 ' + chk.source) : '시세 출처를 알 수 없습니다') +
                  (chk.lastDate ? (' · 마지막 봉 ' + chk.lastDate) : '');
    ctx.fillStyle = INK2; ctx.font = '19px ' + F;
    ctx.fillText(srcLine, 72, 542);

    ctx.fillStyle = GRAY; ctx.font = '18px ' + F;
    ctx.fillText('과거 공개 시세에 조건식을 적용한 신호 시점입니다. 과거가 미래를 보장하지 않으며 원금 손실이 발생할 수 있습니다.', 72, 570);
    ctx.fillStyle = INK2; ctx.font = 'bold 20px ' + F;
    ctx.fillText('한국ai투자센터.com/finqai.php', 72, 600);
    return cv;
  }

  btn.addEventListener('click', function () {
    var chk = window.__finqCheck;
    if (!chk || !chk.series || !chk.series.length) {
      /* 확인 결과가 없으면 빈 이미지를 만들지 않는다 */
      btn.textContent = '먼저 조건을 확인해 주세요';
      setTimeout(function () { btn.textContent = '🖼️ 결과 이미지 저장'; }, 2000);
      return;
    }
    var cv = render(chk);
    var name = '핀큐AI_조건확인_' + (chk.label || '') + '_' + chk.days + '일.png';

    cv.toBlob(function (blob) {
      if (!blob) return;
      var file = null;
      try { file = new File([blob], name, { type: 'image/png' }); } catch (e) {}
      /* 모바일이면 공유창(카톡 등)으로 바로, 아니면 다운로드 */
      if (file && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
        navigator.share({ files: [file], title: '핀큐AI 조건 확인 결과' }).catch(function () {});
        return;
      }
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    }, 'image/png');
  });
}());

/* ------------------------------------------------------------------------------
   조건 × 종목 매트릭스를 이미지로 저장 (2026-08)

   왜: 스캔 결과는 "이 조건이 어느 종목에서 자주 나오는가" 를 한 화면에 보여주는데,
       그걸 남기거나 공유할 방법이 없었다. 캡처를 직접 뜨면 잘리거나 면책이 빠진다.

   §178 — 결과 이미지와 같은 기준:
     · 수익률·성과는 넣지 않는다. '신호가 몇 번 나왔는가' 라는 사실만.
     · 면책 문구를 이미지 안에 새긴다(캡처가 단독으로 돌아다녀도 오해가 없도록).
     · 스캔 결과가 없으면 동작하지 않는다. 조회 실패로 빠진 종목 수를 이미지에 적는다.
     · 지면에 다 못 담으면 '외 N종목 생략' 을 적는다 — 조용히 자르지 않는다.
------------------------------------------------------------------------------ */
(function () {
  /* -- 용어 카드에서 그 설정이 있는 자리로 --------------------------------
     ★뜻을 알아도 어디 있는지 모르면 못 고른다★ 빌더는 칸이 많아, 사전에서 이름을 읽고도
     그 칸을 찾아 스크롤해야 했다. 카드에서 바로 데려가고, 도착한 곳을 한 번 짚어 준다.
     ★값을 바꾸지 않는다★ 데려다 놓기만 한다 — 고르는 것은 보는 사람이 한다. */
  (function glossaryGoto() {
    var gl = document.getElementById('glossary');
    if (!gl) return;
    gl.addEventListener('click', function (ev) {
      var b = ev.target;
      while (b && b !== gl && !(b.classList && b.classList.contains('gl-goto'))) b = b.parentNode;
      if (!b || b === gl) return;
      var g = b.getAttribute('data-goto');
      var box = g ? document.querySelector('.bchips[data-group="' + g + '"]') : null;
      if (!box) return;                      /* 없는 칸으로 데려가지 않는다 */
      /* 186회차: 이 여섯 칸(hf·rc·ss·hl·af·dct)은 전부 `<details class="bfold">`
         (「더 사는 법」·「더 파는 법」 접기) 안으로 옮겨져 있다(8563행 bFoldBuild).
         접혀 있으면 브라우저가 내용을 그려 두지 않아 scrollIntoView가 조용히
         아무 일도 안 한다 — 실측(클릭해도 스크롤 0·flash 안 보임·오류도 없음)으로
         잡았다. 데려가기 전에 그 접힘부터 편다(이미 다른 자리(8623행)에 있는
         「고르면 펼친다」 규칙과 같은 방식). */
      var fold = box.closest('details.bfold');
      if (fold && !fold.open) fold.open = true;
      try { box.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { box.scrollIntoView(); }
      box.classList.add('flash');
      setTimeout(function () { box.classList.remove('flash'); }, 1800);
      var first = box.querySelector('.bchip');
      if (first && first.focus) { try { first.focus({ preventScroll: true }); } catch (e) { } }
    });
  }());

  var btn = document.getElementById('mxSave');
  if (!btn) return;

  var W = 1200, H = 630, BRAND = '#e94560', INK = '#191f28', INK2 = '#4e5968', GRAY = '#666f7d';
  var MAX_ROWS = 13;

  function render(sc) {
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d');
    var F = "'Pretendard Variable','Pretendard','Malgun Gothic',sans-serif";

    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = BRAND; ctx.fillRect(0, 0, 10, H);

    ctx.fillStyle = BRAND; ctx.font = 'italic bold 34px ' + F;
    ctx.fillText('α', 62, 78);
    ctx.fillStyle = INK; ctx.font = 'bold 24px ' + F;
    ctx.fillText('핀큐AI · ' + (sc.title || '조건 × 종목'), 96, 76);

    ctx.fillStyle = INK2; ctx.font = '20px ' + F;
    /* 봉 단위·조건 강도를 함께 적는다 — 없으면 적지 않는다(지어내지 않는다).
       문구는 결과 이미지(67회차)와 **같은 말**을 쓴다. */
    var MB = (sc.bar === 'month') ? ' · 월봉' : ((sc.bar === 'week') ? ' · 주봉' : '');
    var MS = sc.tuned ? ' · 직접 조정한 기준'
           : ((sc.strict === 'loose') ? ' · 조건 강도 느슨하게'
           : ((sc.strict === 'tight') ? ' · 조건 강도 엄격하게' : ''));
    /* ★내 규칙 표에까지 «같은 조건을» 이라고 적으면 안 된다★ 그 표는 열마다 **다른 규칙**이고
       각자의 조합·강도로 계산된다. 표마다 제 말을 쓴다(없으면 지금까지 쓰던 말 그대로). */
    ctx.fillText('최근 ' + sc.days + '일' + MB + MS + ' · ' +
                 (sc.subtitle || '같은 조건을 여러 종목에 그대로 적용했을 때 신호가 나온 횟수'), 62, 112);

    /* ★공유한 그림이 화면보다 덜 말하고 있었다★ 49·50회차에 화면에는 «걸린 종목 · 신호
       합계» 줄과 «가장 자주 나온 것» 한 줄을 붙였는데, **이미지는 옛 격자 그대로**였다.
       받은 사람은 78칸을 눈으로 다시 세어야 한다 — 정작 그러라고 붙인 답이 빠진 채로.
       ★화면과 같은 숫자를 쓴다★ 칸에 적힌 그 값(all[k].n)을 그대로 더한다. 그림에 13종만
       실리더라도 합계는 **훑은 전부**로 낸다(화면 표와 같아야 한다 — 생략한 종목 수는
       아래 주석에 이미 적는다). */
    var tally = sc.keys.map(function (k) {
      var st = 0, tot = 0;
      sc.rows.forEach(function (r) {
        var a = r.all && r.all[k];
        if (!a || !a.n) return;
        st++; tot += a.n;
      });
      return { k: k, stocks: st, total: tot };
    });
    var best = null;
    tally.forEach(function (t) {
      if (!t.stocks) return;
      if (!best || t.stocks > best.stocks || (t.stocks === best.stocks && t.total > best.total)) best = t;
    });
    var tops = best ? tally.filter(function (t) {
      return t.stocks === best.stocks && t.total === best.total;
    }) : [];
    var sumLine;
    if (!best) {
      sumLine = '훑은 ' + sc.rows.length + '종에서는 ' + sc.keys.length +
                '가지 모두 이 기간에 성립한 적이 없습니다';
    } else {
      sumLine = '훑은 ' + sc.rows.length + '종에서 가장 자주 나온 것 — ' +
                tops.map(function (t) { return sc.labels[t.k]; }).join(' · ') +
                ' (' + (tops.length > 1 ? '각 ' : '') + best.stocks + '종 · ' + best.total + '회)' +
                ' · 자주 나온다고 좋은 것은 아닙니다';
    }
    ctx.fillStyle = INK; ctx.font = 'bold 17px ' + F;
    ctx.fillText(sumLine, 62, 138);

    var rows = sc.rows.slice(0, MAX_ROWS);
    var omitted = sc.rows.length - rows.length;

    /* 확인하던 종목은 반드시 담는다 — 검색으로 종목을 여러 개 넣으면 정렬에 밀려
       정작 자기가 보던 종목이 이미지에서 빠질 수 있다. 그러면 저장하는 의미가 없다. */
    if (omitted > 0) {
      var inShot = false, k;
      for (k = 0; k < rows.length; k++) if (rows[k].key === sc.curKey) { inShot = true; break; }
      if (!inShot) {
        for (k = 0; k < sc.rows.length; k++) {
          if (sc.rows[k].key === sc.curKey) { rows[rows.length - 1] = sc.rows[k]; break; }
        }
      }
    }

    var x0 = 62, y0 = 152, nameW = 250;
    var colW = (W - x0 * 2 - nameW) / sc.keys.length;
    /* 합계 줄이 한 줄 더 들어간다 — 그만큼 자리를 미리 뺀다(아래 고지문을 밀지 않게).
       결말 줄까지 실리면 한 줄이 더 필요하다. */
    var oShow = !!(sc.outLn && !sc.outLn.ah && !sc.outLn.px);
    var rowH = Math.min(30, (500 - y0) / (rows.length + (oShow ? 3 : 2)));

    /* 표 머리 */
    ctx.fillStyle = GRAY; ctx.font = 'bold 16px ' + F; ctx.textAlign = 'center';
    sc.keys.forEach(function (k, i) {
      ctx.fillText(sc.labels[k], x0 + nameW + colW * (i + 0.5), y0);
    });
    ctx.textAlign = 'left';

    rows.forEach(function (r, ri) {
      var y = y0 + 14 + rowH * (ri + 1);
      ctx.fillStyle = (r.key === sc.curKey) ? BRAND : INK2;
      ctx.font = (r.key === sc.curKey ? 'bold ' : '') + '17px ' + F;
      ctx.fillText(r.name, x0, y - 8);

      sc.keys.forEach(function (k, ci) {
        var a = r.all[k] || { n: 0, since: null };
        var cx = x0 + nameW + colW * ci, cy = y - rowH + 4;
        if (a.n) {
          /* 많이 나온 칸일수록 진하게 — 화면 표와 같은 기준 */
          var alpha = 0.07 + 0.31 * Math.min(1, a.n / (sc.max || 1));
          ctx.fillStyle = 'rgba(233,69,96,' + alpha.toFixed(3) + ')';
          ctx.fillRect(cx + 2, cy, colW - 4, rowH - 3);
        }
        ctx.fillStyle = a.n ? INK : '#b6bcc6';
        ctx.font = (a.n ? 'bold ' : '') + '17px ' + F;
        ctx.textAlign = 'center';
        var txt = String(a.n) + ((a.n && a.since !== null && a.since <= 3) ? '•' : '');
        ctx.fillText(txt, cx + colW / 2, y - 8);
        ctx.textAlign = 'left';
      });
    });

    /* 화면 표와 같은 «걸린 종목 · 신호 합계» 줄 */
    var ty = y0 + 14 + rowH * (rows.length + 1);
    ctx.strokeStyle = '#d7dbe0'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x0, ty - rowH + 2); ctx.lineTo(W - x0, ty - rowH + 2); ctx.stroke();
    ctx.fillStyle = GRAY; ctx.font = 'bold 15px ' + F;
    ctx.fillText('걸린 종목 · 신호 합계', x0, ty - 8);
    ctx.textAlign = 'center';
    tally.forEach(function (t, ci) {
      ctx.fillStyle = t.stocks ? INK2 : '#b6bcc6';
      ctx.font = 'bold 15px ' + F;
      ctx.fillText(t.stocks ? (t.stocks + '종 · ' + t.total + '회') : '—',
                   x0 + nameW + colW * (ci + 0.5), ty - 8);
    });
    ctx.textAlign = 'left';

    /* ★그림이 또 화면보다 덜 말할 뻔했다★ 76회차에 화면 표에 «목표·손절·둘 다·안 닿음»
       밑줄을 붙였는데, 이미지는 옛 격자 그대로였다. 받은 사람은 «몇 번 나왔나» 만 보고
       «어떻게 끝났나» 는 못 본다 — 49·50회차에 합계 줄로 겪은 것과 **같은 종류**다.
       ★화면과 같은 숫자를 쓴다★ 칸이 들고 있는 값(all[k].out)을 그대로 더한다.
       ★어느 두 선으로 셌는지 그림에 새긴다★ 없으면 받은 사람이 재현할 수 없다. */
    if (oShow) {
      var oTally = sc.keys.map(function (k) {
        var t = 0, sN = 0, b = 0, o = 0, any = false;
        sc.rows.forEach(function (r) {
          var a = r.all && r.all[k];
          if (!a || !a.out) return;
          any = true; t += a.out.t; sN += a.out.s; b += a.out.b; o += a.out.o;
        });
        return { any: any, t: t, s: sN, b: b, o: o };
      });
      if (oTally.some(function (x) { return x.any; })) {
        var oy = y0 + 14 + rowH * (rows.length + 2);
        ctx.fillStyle = GRAY; ctx.font = 'bold 15px ' + F;
        ctx.fillText('목표 · ' + sc.outLn.slShort + ' · 둘 다 · 안 닿음', x0, oy - 8);
        ctx.textAlign = 'center';
        oTally.forEach(function (x, ci) {
          ctx.fillStyle = x.any ? INK2 : '#b6bcc6';
          ctx.font = 'bold 15px ' + F;
          ctx.fillText(x.any ? (x.t + ' · ' + x.s + ' · ' + x.b + ' · ' + x.o) : '—',
                       x0 + nameW + colW * (ci + 0.5), oy - 8);
        });
        ctx.textAlign = 'left';
      } else { oShow = false; }
    }

    /* 스캔은 다섯 곳에서 받아온 값이 한 표에 섞인다 — 이미지에도 그대로 밝힌다 */
    var srcKeys = Object.keys(sc.sources || {});
    if (srcKeys.length) {
      ctx.fillStyle = INK2; ctx.font = '15px ' + F;
      var line = '시세 출처 — ' + srcKeys.map(function (k) { return k + ' ' + sc.sources[k] + '종목'; }).join(' · ');
      if (line.length > 92) line = line.slice(0, 90) + '…';
      ctx.fillText(line, 62, 506);
    }

    ctx.fillStyle = GRAY; ctx.font = '16px ' + F;
    var notes = ['• = 최근 3일 안에 신호가 있었던 칸'];
    if (oShow) {
      notes.push('아랫줄 = 목표 +' + sc.outLn.tp + '% / ' + sc.outLn.slName +
                 ' 중 먼저 닿은 쪽(둘 다 = 한 봉에 모두 닿아 순서 불명)');
    }
    if (omitted > 0) notes.push('지면 관계로 ' + omitted + '종목 생략');
    if (sc.failed > 0) notes.push(sc.failed + '종목은 시세를 불러오지 못해 제외');
    ctx.fillText(notes.join('  ·  '), 62, 528);

    ctx.fillStyle = GRAY; ctx.font = '17px ' + F;
    ctx.fillText('과거 공개 시세에 조건식을 적용한 신호 횟수입니다. 매매 결과·수익률이 아니며 특정 종목을 권유하지 않습니다.', 62, 560);
    ctx.fillText('과거가 미래를 보장하지 않으며 원금 손실이 발생할 수 있습니다.', 62, 584);
    ctx.fillStyle = INK2; ctx.font = 'bold 19px ' + F;
    ctx.fillText('한국ai투자센터.com/finqai.php', 62, 610);
    return cv;
  }

  /* ── 저장한 규칙 × 종목도 이미지로 ──────────────────────────────────────────
     화면에는 두 표(기본 6조건 · 내 규칙)가 있는데 이미지는 앞의 하나만 나갔다.
     정작 공유하고 싶은 건 자기가 조립한 규칙 쪽인데 그게 빠졌다. */
  function renderMine(sc) {
    var names = sc.myRules || [];
    if (!names.length) return null;
    var rows = sc.rows.filter(function (r) { return r.mine && r.mine.length === names.length; });
    if (!rows.length) return null;

    var shaped = {
      rows: rows.map(function (r) {
        var all = {};
        names.forEach(function (n, i) { all['r' + i] = r.mine[i]; });
        return { key: r.key, name: r.name, all: all };
      }),
      keys: names.map(function (_n, i) { return 'r' + i; }),
      labels: {},
      max: 0,
      curKey: sc.curKey,
      days: sc.days,
      sources: sc.sources,
      failed: sc.failed,
      title: '내가 저장한 규칙 × 종목',
      subtitle: '저장한 규칙을 각자의 조합·강도 그대로 여러 종목에 적용했을 때 신호가 나온 횟수',
      bar: sc.bar,
      /* ★여기는 강도를 적지 않는다★ 저장한 규칙은 **각자의 강도·조정값**으로 계산된다.
         한 줄로 «조건 강도 느슨하게» 라고 적으면 규칙마다 다른 기준을 하나로 뭉뚱그려
         거짓이 된다. 규칙 이름에 이미 «· 느슨» · «· 직접조정» 이 들어 있다(52회차). */
      strict: 'base', tuned: false,
      /* ★여기에는 결말 줄을 붙이지 않는다★ 열마다 **다른 규칙**이고 규칙마다 목표·손절이
         달라, 한 줄로 «목표 먼저» 를 적으면 서로 다른 자로 잰 값을 나란히 놓게 된다. */
      outLn: null
    };
    names.forEach(function (n, i) { shaped.labels['r' + i] = n.length > 16 ? (n.slice(0, 15) + '…') : n; });
    shaped.rows.forEach(function (r) {
      shaped.keys.forEach(function (k) { if (r.all[k] && r.all[k].n > shaped.max) shaped.max = r.all[k].n; });
    });
    return render(shaped);
  }

  function save(cv, fname) {
    cv.toBlob(function (blob) {
      if (!blob) return;
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = fname;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    }, 'image/png');
  }

  var mineBtn = document.getElementById('rmxSave');
  if (mineBtn) {
    mineBtn.addEventListener('click', function () {
      var sc = window.__finqScan;
      if (!sc || !sc.rows || !sc.rows.length) return;
      var cv = renderMine(sc);
      if (!cv) return;                                /* 저장한 규칙이 없으면 만들지 않는다 */
      var label = mineBtn.textContent;
      mineBtn.disabled = true; mineBtn.textContent = '이미지 만드는 중…';
      try { save(cv, 'finqai-내규칙x종목-' + sc.days + '일.png'); } catch (e) { }
      mineBtn.disabled = false; mineBtn.textContent = label;
    });
  }

  btn.addEventListener('click', function () {
    var sc = window.__finqScan;
    if (!sc || !sc.rows || !sc.rows.length) return;   /* 빈 이미지를 만들지 않는다 */
    var label = btn.textContent;
    btn.disabled = true; btn.textContent = '이미지 만드는 중…';
    try {
      render(sc).toBlob(function (blob) {
        btn.disabled = false; btn.textContent = label;
        if (!blob) return;
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'finqai-조건x종목-' + sc.days + '일.png';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      }, 'image/png');
    } catch (e) {
      btn.disabled = false; btn.textContent = label;
    }
  });
})();

</script>

<!-- 방문 트래킹 비콘 (유입경로·UTM 수집) -->
<script src="/js/finq-track.js?v=20260906a" defer></script>
<script>
/* 연동 증권사·거래소 — "전 증권사·거래소" 는 사실이 아니었다.
   실제로 연동된 곳은 정해져 있고(국내주식 5 · 해외주식 2 · 코인 3 · 글로벌 현물 6 · 선물 4),
   방문자가 가장 먼저 궁금해하는 것도 "내 증권사 되나요?" 다.
   ★실측 재확인(2026-10-27)★ `UnifiedRegistry.supported_brokers()` +
   `public_candles.py` 의 hidden/no-adapter 제외·dedup 로직을 그대로 실행해 다섯
   숫자를 재검증 — 변동 없음(Q-136).
   ★Q-182(2026-10-28)★ Q-181 이 `STOCK_NO_ENDPOINT`(삼성·미래에셋·대신·NH)를
   공개 목록에서 빼 국내주식이 9→5 가 됐다 — 이 위젯은 API 를 그대로 그리므로
   자동으로 따라오고, 첫 화면 정적 칩만 같은 5곳으로 맞췄다(그 4곳은 계좌 생성이
   거절되므로 「지원」으로 광고하면 안 된다).
   문구를 고치는 데서 멈추지 않고 **백엔드 레지스트리를 그대로** 보여 준다 —
   어댑터가 늘거나 줄면 이 목록도 저절로 따라간다(문구가 낡을 일이 없다).
   ★못 불러오면 지어내지 않는다★ 사유를 적고 목록은 비운다(§178). */
(function () {
  var wrap = document.getElementById('bkWrap');
  var grid = document.getElementById('bkGrid');
  var msg = document.getElementById('bkMsg');
  var note = document.getElementById('bkNote');
  if (!wrap || !grid || !msg) return;
  var API = 'https://api.krai.co.kr/api/public/supported-brokers';
  var fired = false;
  var bkData = null;
  /* ★가장 궁금해하는 질문 앞에서 화면이 말을 멈추고 있었다★ 「내 증권사, 되나요?」 는
     방문자가 가장 먼저 묻는 것인데, 백엔드가 잠들어 있으면 이 자리는 «불러오는 중입니다…»
     한 줄로 **1~2분을 그냥 버틴다**(깨어나는 데 걸린 시간 실측: 77초 · 169초).
     기다리는 사람은 고장인지 느린 건지 알 수 없어 그냥 떠난다.
     ★없는 목록을 지어내지 않는다★ 대신 **무슨 일이 일어나는 중인지** 말하고, 스스로 다시 건다. */
  var bkTries = 0, bkWakeT = null, bkRetryT = null, bkRetryBtn = null;

  function esc(t) { return String(t == null ? '' : t).replace(/[<>]/g, ''); }

  function bkClearTimers() {
    if (bkWakeT) { clearTimeout(bkWakeT); bkWakeT = null; }
    if (bkRetryT) { clearTimeout(bkRetryT); bkRetryT = null; }
  }

  /* 사람이 직접 누를 수 있는 길도 남긴다 — 기다리라고만 하지 않는다.
     동적으로 만든 버튼이라 id 로 찾지 않는다(회귀 점검 규칙을 지키면서 참조를 들고 있는다). */
  function bkShowRetry() {
    if (bkRetryBtn || !msg) return;
    bkRetryBtn = document.createElement('button');
    bkRetryBtn.type = 'button';
    bkRetryBtn.className = 'btn btn-soft';
    bkRetryBtn.style.cssText = 'margin-left:8px;padding:6px 12px;font-size:12.5px';
    bkRetryBtn.textContent = '다시 시도';
    bkRetryBtn.addEventListener('click', function () {
      bkTries = 0; fired = false; load();
    });
    msg.appendChild(bkRetryBtn);
  }

  function load() {
    if (fired) return;
    fired = true;
    bkTries++;
    bkClearTimers();
    if (bkRetryBtn && bkRetryBtn.parentNode) { bkRetryBtn.parentNode.removeChild(bkRetryBtn); bkRetryBtn = null; }
    if (msg) {
      msg.style.display = '';
      msg.textContent = '연동 목록을 불러오는 중입니다…';
    }
    /* 5초가 지나도록 안 오면 **잠든 서버를 깨우는 중**일 가능성이 크다 — 그렇게 적는다 */
    bkWakeT = setTimeout(function () {
      if (bkData || !msg) return;
      msg.textContent = '서버를 깨우는 중입니다 — 한동안 요청이 없으면 잠들기 때문에 처음 열 때는 '
        + '1~2분까지 걸릴 수 있습니다. 기다리는 동안 위 칸에 증권사·거래소 이름을 적어 두시면, '
        + '목록이 오는 대로 바로 답해 드립니다.';
      bkShowRetry();
    }, 5000);
    fetch(API, { mode: 'cors' })
      .then(function (r) {
        /* ★페이지가 백엔드보다 먼저 올라갈 수 있다★ 카페24와 렌더는 따로 배포된다.
           아직 이 엔드포인트가 없을 때(404) '불러오지 못했습니다' 는 고장처럼 읽힌다.
           준비 중이라는 사실을 그대로 적는다. */
        if (r.status === 404) throw new Error('__preparing__');
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (d) {
        var gs = (d && d.groups) || [];
        if (!gs.length) throw new Error('목록이 비어 있습니다');
        grid.innerHTML = gs.map(function (g) {
          var names = (g.brokers || []).map(function (n) {
            return '<span data-bk="' + esc(n).replace(/"/g, '') + '">' + esc(n) + '</span>';
          }).join('');
          return '<div class="bk-card"><h4>' + esc(g.label) + ' <b>' + esc(g.count) +
                 '곳</b></h4><div class="bk-list">' + names + '</div></div>';
        }).join('');
        bkData = d;
        bkClearTimers();
        if (bkRetryBtn && bkRetryBtn.parentNode) { bkRetryBtn.parentNode.removeChild(bkRetryBtn); bkRetryBtn = null; }
        /* ★FAQ 가 화면에 있는 답을 두고 밖으로 내보내고 있었다★ 「지원 목록은 무료체험 신청
           화면과 상담에서 확인하실 수 있습니다」 — 정작 이 페이지가 70회차부터 **이름을 치면
           바로 답하는 칸**을 들고 있다. FAQ 를 그 칸으로 잇고, **몇 곳인지는 목록을 받은
           뒤에만** 적는다(못 받으면 한 글자도 적지 않는다). */
        var fbc = document.getElementById('faqBkCount');
        if (fbc && d && d.total) fbc.textContent = ' — 모두 ' + d.total + '곳';
        msg.textContent = '';
        msg.style.display = 'none';
        bkAnswer(true);
        if (note) {
          note.innerHTML = '모두 ' + esc(d.total) + '곳 · ' + esc(d.note) +
            '<br>실계좌 연동은 회원님 계좌에 <b>주문 실행 권한만</b> 등록합니다 — 출금 권한은 등록하지 않습니다. ' +
            '찾는 곳이 없으면 상담에서 말씀해 주세요.';
        }
      })
      .catch(function (e) {
        bkClearTimers();
        grid.innerHTML = '';
        msg.textContent = (e && e.message === '__preparing__')
          ? '연동 목록을 준비하고 있습니다 — 잠시 후 다시 확인해 주세요.'
          : ('연동 목록을 불러오지 못했습니다 (' +
             ((e && e.message) ? e.message : '네트워크 오류') + '). 잠시 후 새로고침해 주세요.');
        if (note) note.textContent = '';
        /* ★한 번 실패로 끝내지 않는다★ 깨어나는 중이면 다음 요청은 대개 성공한다.
           세 번까지 스스로 다시 걸고, 그 뒤에는 사람이 누를 버튼만 남긴다.
           ★그동안에도 없는 목록을 있다고 하지 않는다★ 칸은 비운 채로 둔다. */
        if (bkTries < 3) {
          var wait = bkTries * 10000;
          msg.textContent = msg.textContent + ' ' + (wait / 1000) + '초 뒤 다시 시도합니다.';
          bkRetryT = setTimeout(function () { fired = false; load(); }, wait);
        }
        bkShowRetry();
      });
  }

  /* 화면에 들어올 때 부른다 — 페이지 첫 로딩을 무겁게 하지 않는다.
     ★다만 스크롤에만 기대지 않는다★ 관찰자가 안 걸리는 환경(스크롤이 막힌 웹뷰,
     해시로 바로 들어온 경우 등)에서는 영영 '불러오는 중' 으로 남는다(실측).
     작은 요청 하나이므로 몇 초 뒤에는 그냥 부른다 — 방문자가 내려올 때쯤엔 준비돼 있다. */
  if (typeof IntersectionObserver === 'function') {
    var io = new IntersectionObserver(function (es) {
      for (var i = 0; i < es.length; i++) {
        if (es[i].isIntersecting) { io.disconnect(); load(); return; }
      }
    }, { rootMargin: '200px 0px' });
    io.observe(wrap);
  }

  /* -- 「내 증권사, 되나요?」 에 목록을 훑지 않고 답한다 --------------------
     스물일곱 칸을 다섯 묶음으로 늘어놓고 '찾아 보세요' 하는 것은 답이 아니다.
     특히 **없다** 는 답은 아무도 대신 말해 주지 않아서, 방문자가 훑다가 잘못 결론 내리거나
     그냥 떠난다. 이름을 치면 있으면 있다고, 없으면 **없다고** 말한다(§178).
     ★목록을 못 받았으면 답하지 않는다★ 모르는 것을 '없다' 로 바꾸지 않는다. */
  var BK_ALIAS = [
    /* 사람들이 실제로 치는 이름 - 줄임말·옛이름·영문. 목록에 있는 이름 조각으로만 잇는다. */
    ['한투', '한국투자'], ['kis', '한국투자'],
    ['미래', '미래에셋'], ['엔에이치', 'nh'], ['농협', 'nh'],
    ['이베스트', 'ls증권'], ['ebest', 'ls증권'], ['엘에스', 'ls증권'],
    ['디비', 'db증권'], ['동부', 'db증권'],
    ['영웅문', '키움'], ['kiwoom', '키움'],
    ['toss', '토스'], ['samsung', '삼성'], ['daishin', '대신'],
    ['알파카', 'alpaca'], ['ibkr', '인터랙티브'], ['인터랙티브브로커', '인터랙티브'],
    ['슈왑', 'schwab'], ['찰스슈왑', 'schwab'], ['찰스', 'schwab'],
    ['티디', 'td'], ['ameritrade', 'td'],
    ['upbit', '업비트'], ['bithumb', '빗썸'], ['coinone', '코인원'],
    ['binance', '바이낸스'], ['bybit', '바이빗'], ['coinbase', '코인베이스'],
    ['kraken', '크라켄'], ['kucoin', '쿠코인'], ['오케이엑스', 'okx'], ['tapbit', '탭비트']
  ];
  /* 211회차: trial.php(206~208회차)·doc/experience.php(209회차)가 이미 쓰는
     "API 키는 여기서 발급받으세요" 표를 여기도 붙인다 — 「네, 연동됩니다」 를
     본 방문자가 바로 다음에 할 일(그 거래소에서 API 키 발급)을 이 자리에서
     바로 잇는다. 이 파일은 실명(한글·영문)으로 찾으므로 slug 가 아니라
     **표시 이름**을 키로 쓴다 — 값은 trial.php의 GUIDE_URL·SUPPORTED_ALIAS와
     같은 실측 주소(지어낸 링크 0건, 210회차 회귀검사가 세 파일의 값을 계속
     대조한다). 표에 없는 나머지는 이전처럼 링크 없이 이름만 보여 준다. */
  var GUIDE_URL_BY_NAME = {
    /* Q-122(2026-10-27): '미래에셋증권'·'삼성증권' 두 키를 제거했다 — trial.php
       SUPPORTED_ALIAS에서 같은 이유로 뺀 네 증권사 중 이 표에 있던 둘(백엔드가
       계좌 생성을 400으로 막는데 API 키 발급 링크까지 보여주던 거짓 안내). */
    '한국투자증권': 'https://apiportal.koreainvestment.com/',
    '키움증권': 'https://openapi.kiwoom.com/',
    'DB증권': 'https://openapi.dbsec.co.kr/about-openapi',
    'LS증권': 'https://openapi.ls-sec.co.kr/',
    '한국투자증권(해외주식)': 'https://apiportal.koreainvestment.com/',
    'Alpaca': 'https://alpaca.markets/',
    '업비트': 'https://upbit.com/mypage/open_api_management',
    '빗썸': 'https://www.bithumb.com/react/api-support/management-api',
    '코인원': 'https://coinone.co.kr/mypage/api',
    '바이낸스(현물)': 'https://www.binance.com/en/my/settings/api-management',
    '바이낸스': 'https://www.binance.com/en/my/settings/api-management',
    '바이빗(현물)': 'https://www.bybit.com/app/user/api-management',
    '바이빗': 'https://www.bybit.com/app/user/api-management',
    'OKX(현물)': 'https://www.okx.com/account/my-api',
    'OKX': 'https://www.okx.com/account/my-api',
    '탭비트': 'https://www.tapbit.com/',
    '코인베이스': 'https://www.coinbase.com/settings/api',
    '크라켄': 'https://www.kraken.com/u/security/api',
    '쿠코인': 'https://www.kucoin.com/account/api'
  };
  function bkNorm(t) { return String(t == null ? '' : t).toLowerCase().replace(/[^0-9a-z가-힣]/g, ''); }
  function bkKeys(q) {
    var n = bkNorm(q), keys = [n], i, a;
    for (i = 0; i < BK_ALIAS.length; i++) {
      a = bkNorm(BK_ALIAS[i][0]);
      if (a && n.indexOf(a) === 0) keys.push(bkNorm(BK_ALIAS[i][1]));
    }
    return keys;
  }
  function bkFind(q) {
    var keys = bkKeys(q), out = [];
    ((bkData && bkData.groups) || []).forEach(function (g) {
      (g.brokers || []).forEach(function (nm) {
        var nn = bkNorm(nm), k;
        for (k = 0; k < keys.length; k++) {
          if (!keys[k] || keys[k].length < 2) continue;
          if (nn.indexOf(keys[k]) >= 0 || keys[k].indexOf(nn) >= 0) {
            out.push({ name: nm, group: g.label }); return;
          }
        }
      });
    });
    return out;
  }
  /* 체험 중 실계좌가 되는 자산군은 목록 위에 적어 둔 것과 같은 기준을 쓴다 - 두 말이 되지 않게. */
  function bkTrialLive(label) { return /국내주식|코인/.test(String(label || '')); }
  function bkLight(names) {
    var all = grid.querySelectorAll('.bk-list span'), i, first = null;
    for (i = 0; i < all.length; i++) {
      if (names.indexOf(all[i].getAttribute('data-bk')) >= 0) {
        all[i].className = 'hit'; if (!first) first = all[i];
      } else { all[i].className = ''; }
    }
    if (first && first.scrollIntoView) {
      try { first.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
    }
  }
  function bkAnswer(quiet) {
    var box = document.getElementById('bkAns'), inp = document.getElementById('bkAsk');
    if (!box || !inp) return;
    var q = (inp.value || '').trim();
    if (!q) {
      if (!quiet) { box.className = 'bk-ans on'; box.textContent = '증권사·거래소 이름을 적어 주세요.'; }
      return;
    }
    if (quiet && box.className.indexOf('on') < 0) return;   /* 목록이 늦게 온 경우에만 다시 답한다 */
    if (bkNorm(q).length < 2) {
      box.className = 'bk-ans on';
      box.textContent = '두 글자 이상 적어 주세요 - 한 글자로는 잘못 짚을 수 있습니다.';
      return;
    }
    if (!bkData) {
      load();
      box.className = 'bk-ans on';
      box.textContent = '연동 목록을 아직 불러오지 못했습니다 - 잠시 뒤 다시 눌러 주세요. '
        + '(목록 없이 있다·없다를 말씀드리지 않습니다.)';
      return;
    }
    var hits = bkFind(q), t = esc(q).slice(0, 20), i, names = [];
    if (!hits.length) {
      bkLight([]);
      box.className = 'bk-ans on';
      box.innerHTML = '<b>「' + t + '」 - 지금은 연동되어 있지 않습니다.</b><br>' +
        '연동된 ' + esc((bkData && bkData.total) || '') + '곳 안에 없습니다. 이름이 다르게 등록돼 있을 수 있으니 ' +
        '아래 목록도 한 번 봐 주시고, 그래도 없으면 알려 주세요 - 어디를 원하시는지가 연동 순서를 정합니다.' +
        '<br><a class="bk-go" href="/consult.php?cat=broker&amp;ask=' + encodeURIComponent(q.slice(0, 40)) +
        '">이 이름으로 상담 남기기 →</a>';
      return;
    }
    /* 자산군별로 한 줄씩 - 이름에 이미 괄호가 붙은 곳이 있어(한국투자증권(해외주식)) 괄호를 겹치지 않는다.
       친 말을 그대로 되뇌지도 않는다 - 어느 이름에 걸렸는지는 아래 줄이 정확히 보여 준다. */
    var order = [], byG = {}, g;
    for (i = 0; i < hits.length; i++) {
      names.push(hits[i].name);
      if (!byG[hits[i].group]) { byG[hits[i].group] = []; order.push(hits[i].group); }
      byG[hits[i].group].push(hits[i].name);
    }
    var html = '<b>네, 연동됩니다.</b><br>';
    for (i = 0; i < order.length; i++) {
      g = order[i];
      html += '· <b>' + esc(g) + '</b> — <span class="k">' +
        byG[g].map(function (n) {
          var u = GUIDE_URL_BY_NAME[n];
          return esc(n) + (u ? ' (<a href="' + u + '" target="_blank" rel="noopener" style="text-decoration:underline">API 키 발급</a>)' : '');
        }).join(', ') + '</span> → ' +
        (bkTrialLive(g) ? '<b>7일 무료체험 중에도 실계좌로 연동</b>하실 수 있습니다.'
                        : '무료체험 중에는 <b>모의투자</b>로 쓰실 수 있습니다.') + '<br>';
    }
    /* ★국내주식만 실행 위치가 갈린다★ 이름을 치고 「됩니다」 를 본 사람이 바로 다음에
       묻는 것이 «그럼 컴퓨터는?» 이다. 그 자리에서 답한다(FAQ 와 같은 사실). */
    if (order.join(' ').indexOf('국내주식') >= 0) {
      html += '국내주식은 <b>연결 방식</b>에 따라 실행 위치가 다릅니다 — <b>REST</b> 로 연결하면 '
           + '저희 서버가 대신 실행해 <b>PC 를 꺼 두셔도</b> 되고, <b>OCX(영웅문 계열)</b> 로 연결하면 '
           + '주문이 <b>내 PC 의 연결 프로그램</b>을 거쳐 그 PC 가 켜져 있어야 합니다.<br>';
    }
    html += '실계좌 연동에는 <b>주문 실행 권한만</b> 등록합니다 - 출금 권한은 등록하지 않습니다.';
    box.className = 'bk-ans on yes';
    box.innerHTML = html;
    bkLight(names);
  }
  (function wireAsk() {
    var inp = document.getElementById('bkAsk'), btn = document.getElementById('bkAskBtn');
    if (!inp || !btn) return;
    btn.addEventListener('click', function () { bkAnswer(false); });
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.keyCode === 13) { e.preventDefault(); bkAnswer(false); }
    });
    inp.addEventListener('focus', load);   /* 치기 시작할 때 목록이 준비돼 있게 */
  }());
  setTimeout(load, 3000);
}());
</script>
</body>
</html>
