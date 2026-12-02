<?php
/**
 * index.php — 알파시스템 메인 홈페이지
 * 카페24 호스팅용 standalone PHP (그누보드5 불필요)
 */
$page_title = '하루 5분 AI 시스템 트레이딩 알파시스템';
$meta_desc  = '회사 일이 바빠도, 주식 초보라도 OK. 알파(ALPHA)와 함께라면 하루 5분으로 체계적인 투자를 시작할 수 있습니다.';
include_once __DIR__ . '/inc/header.php';
?>

<!-- ══════════════════════════════════════════
     HERO SECTION
══════════════════════════════════════════ -->
<!-- 247회차: 한글 어절 단위 줄바꿈(244회차 finqai.php 와 동일). 폰에서 어절 중간 끊김 16~30건 -> 0 -->
<style>body { word-break: keep-all; overflow-wrap: break-word; }</style>
<section class="hero" id="hero">
  <div class="container">
    <div class="hero-inner">

      <!-- 왼쪽: 헤드카피 -->
      <div class="hero-content">
        <div class="hero-eyebrow">
          <span>🏆</span> 2021 대한민국 소비자만족지수 1위
        </div>

        <h1 class="hero-title">
          하루 딱 <span class="highlight">5분!</span><br>
          AI 시스템 트레이딩
        </h1>

        <p class="hero-subtitle">
          자본시장 30년 빅데이터 백테스팅 기반<br>
          시스템 전략 자동화 프로그램 <strong>알파(ALPHA)</strong><br>
          언제 어디서나 쉽고 안정적인 주식투자를 시작하세요.
        </p>

        <div class="hero-cta">
          <a href="/trial.php" class="btn btn-primary" style="font-size:1.05rem;padding:16px 32px;">
            🚀 7일 무료체험 신청
          </a>
          <a href="/download.php" class="btn btn-secondary">
            📲 앱 다운로드
          </a>
        </div>

        <div class="hero-stats">
          <div class="hero-stat-item">
            <span class="hero-stat-number" data-count="30">30년</span>
            <span class="hero-stat-label">빅데이터 백테스팅</span>
          </div>
          <div class="hero-stat-item">
            <span class="hero-stat-number">2021</span>
            <span class="hero-stat-label">소비자만족지수 1위</span>
          </div>
          <div class="hero-stat-item">
            <span class="hero-stat-number">5분</span>
            <span class="hero-stat-label">하루 투자 시간</span>
          </div>
        </div>
      </div>

      <!-- 오른쪽: 실시간 수익 위젯 -->
      <div class="hero-widget">

        <!-- 실시간 수익 위젯 -->
        <div class="profit-widget">
          <div class="profit-widget-header">
            <span class="widget-title">📊 알파 화면 예시</span>
            <span class="live-dot" style="background:#8a94a6;">예시</span>
          </div>

          <div class="profit-value" id="total-profit">+₩1,284,500</div>
          <div class="profit-change" id="profit-change">▲ +8.43% (예시)</div>

          <div class="profit-items" id="profit-items">
            <div class="profit-item">
              <span class="profit-item-name">삼성전자</span>
              <span class="profit-item-value">+₩284,000</span>
            </div>
            <div class="profit-item">
              <span class="profit-item-name">카카오</span>
              <span class="profit-item-value">+₩156,500</span>
            </div>
            <div class="profit-item">
              <span class="profit-item-name">현대차</span>
              <span class="profit-item-value">+₩98,000</span>
            </div>
            <div class="profit-item">
              <span class="profit-item-name">NAVER</span>
              <span class="profit-item-value">+₩74,200</span>
            </div>
          </div>

          <div style="margin-top:10px;font-size:.7rem;color:#8a94a6;text-align:center;line-height:1.5;">
            ※ 화면 구성 예시이며 실계좌 데이터가 아닙니다. 투자 결과는 시장 상황·설정에 따라 달라지며 손실이 발생할 수 있습니다.
          </div>
          <div style="margin-top:12px;text-align:center;">
            <a href="/trial.php" class="btn btn-primary" style="width:100%;display:flex;font-size:.9rem;padding:12px 20px;">
              무료체험 시작하기 →
            </a>
          </div>
        </div>

        <!-- 앱 다운로드 미니 카드 -->
        <div class="card" style="padding:20px;">
          <p style="font-size:.82rem;color:#a0a0c0;margin-bottom:12px;text-align:center;">📲 지금 바로 시작하세요</p>
          <div style="display:flex;gap:10px;">
            <a href="/download.php" class="btn btn-secondary" style="flex:1;font-size:.82rem;padding:10px;">
              🤖 Android
            </a>
            <a href="/download.php" class="btn btn-secondary" style="flex:1;font-size:.82rem;padding:10px;">
              🍎 iPhone
            </a>
          </div>
        </div>

      </div>
    </div>
  </div>
</section>

<!-- ══════════════════════════════════════════
     셀링포인트 6개
══════════════════════════════════════════ -->
<section class="selling-section section" id="selling-points">
  <div class="container">

    <p class="section-title" data-aos="fade-up">
      성공하는 투자를 위한 솔루션이 필요하신가요?
    </p>
    <p class="section-subtitle" data-aos="fade-up" data-aos-delay="100">
      고객님께 맞는 해답을 알려드립니다
    </p>

    <div class="selling-grid">

      <!-- 1 -->
      <div class="selling-card" data-aos="fade-up" data-aos-delay="100">
        <div class="selling-card-icon">⏰</div>
        <div class="selling-card-problem">회사 일이 너무 바빠 매수·매도 타이밍을 못잡겠어요</div>
        <div class="selling-card-title">하루 딱 5분!</div>
        <p class="selling-card-desc">
          알파(ALPHA)와 함께라면 내가 편한 시간에 언제든지,
          어디서나 수익 창출이 가능합니다.
        </p>
      </div>

      <!-- 2 -->
      <div class="selling-card" data-aos="fade-up" data-aos-delay="200">
        <div class="selling-card-icon">📉</div>
        <div class="selling-card-problem">주식투자 왕초보라서 손실날까 걱정돼요</div>
        <div class="selling-card-title">높은 회전률 & 위험감소</div>
        <p class="selling-card-desc">
          투자자 성향에 맞는 종목 포착, 배수 및 분할 매매까지
          모두 자동으로 이루어집니다.
        </p>
      </div>

      <!-- 3 -->
      <div class="selling-card" data-aos="fade-up" data-aos-delay="300">
        <div class="selling-card-icon">📰</div>
        <div class="selling-card-problem">주식정보와 뉴스들을 한눈에 보고 싶어요</div>
        <div class="selling-card-title">한 눈에 종목정보 확인!</div>
        <p class="selling-card-desc">
          기존 HTS 및 포털에서 일일이 찾아보셔야 하는 정보들을
          원클릭으로 재무, 뉴스, 재료 등을 정리해 두었습니다.
        </p>
      </div>

      <!-- 4 -->
      <div class="selling-card" data-aos="fade-up" data-aos-delay="400">
        <div class="selling-card-icon">🔍</div>
        <div class="selling-card-problem">좋은 종목을 가장 빠르게 알고 싶어요</div>
        <div class="selling-card-title">역상 검색 가능!</div>
        <p class="selling-card-desc">
          숨어 있는 세력들의 매집주를 찾아주는
          역상 검색이 가능합니다.
        </p>
      </div>

      <!-- 5 -->
      <div class="selling-card" data-aos="fade-up" data-aos-delay="500">
        <div class="selling-card-icon">🤖</div>
        <div class="selling-card-problem">무분별한 리딩으로 손실난 계좌를 복구하고 싶어요</div>
        <div class="selling-card-title">뇌동매매 NO! AI전략매매로!</div>
        <p class="selling-card-desc">
          뇌동매매 대신 미리 정해둔 규칙대로
          매매를 일관되게 실행합니다.
        </p>
      </div>

      <!-- 6 -->
      <div class="selling-card" data-aos="fade-up" data-aos-delay="600">
        <div class="selling-card-icon">📊</div>
        <div class="selling-card-problem">하락장 대응이 두려워요</div>
        <div class="selling-card-title">하락장 대응 전략</div>
        <p class="selling-card-desc">
          ALPHA는 큰 폭으로 종합주가지수가 떨어졌던
          3월 하락장에서도 수익을 내었습니다.
        </p>
      </div>

    </div>
  </div>
</section>

<!-- ══════════════════════════════════════════
     WHY ALPHA (개인 vs 알파)
══════════════════════════════════════════ -->
<section class="why-section section">
  <div class="container">

    <p class="section-title" data-aos="fade-up">성공하는 투자는 왜 알파 ALPHA인가?</p>
    <p class="section-subtitle" data-aos="fade-up" data-aos-delay="100">
      경제는 물론 주식시장에도 흐름이 존재합니다.<br>
      자본시장 30년 빅데이터 백테스팅을 기반으로 한 알파(ALPHA)와 함께하세요.
    </p>

    <div class="comparison-grid" data-aos="zoom-in">

      <!-- 개인 -->
      <div class="comparison-col">
        <div class="comparison-col-title">😓 개인 투자자</div>
        <div class="comparison-item">바쁜 일상으로 인해 분산·분할 매수가 어려움</div>
        <div class="comparison-item">감정적인 판단으로 최적화된 수익매도가 어려움</div>
        <div class="comparison-item">기업정보 습득과 분석 능력에 한계가 있음</div>
        <div class="comparison-item">시장 자금이동 상황을 빠르게 포착하기 어려움</div>
      </div>

      <div class="vs-badge">VS</div>

      <!-- 알파 -->
      <div class="comparison-col alpha-col">
        <div class="comparison-col-title">✨ 전략 프로그램 알파 ALPHA</div>
        <div class="comparison-item">분산 투자를 통한 리스크 관리</div>
        <div class="comparison-item">뇌동매매 없이 최적화된 수익 매도</div>
        <div class="comparison-item">재무, 뉴스 등을 프로그램 자체에서 바로 확인</div>
        <div class="comparison-item">종목 선정 후 전략만 등록하면 가격 변동에 빠르게 대처</div>
      </div>

    </div>

  </div>
</section>

<!-- ══════════════════════════════════════════
     수상 / 특허
══════════════════════════════════════════ -->
<section class="award-section">
  <div class="container">

    <p class="section-title" style="margin-bottom:40px;" data-aos="fade-up">
      검증된 기술력과 수상 이력
    </p>

    <div class="award-grid">

      <div class="award-item" data-aos="zoom-in" data-aos-delay="100">
        <div class="award-icon">🏆</div>
        <div class="award-title">2021 대한민국 소비자만족지수 1위</div>
        <div class="award-desc">서비스혁신브랜드(투자분석) 부문 수상</div>
      </div>

      <div class="award-item" data-aos="zoom-in" data-aos-delay="200">
        <div class="award-icon">📜</div>
        <div class="award-title">자동알람매매 시스템 특허</div>
        <div class="award-desc">2013.11.23 출원 → 2016.10.7 특허청 등록<br>업계 최초 프로그램 특허</div>
      </div>

      <div class="award-item" data-aos="zoom-in" data-aos-delay="300">
        <div class="award-icon">📋</div>
        <div class="award-title">40호가 시스템 특허</div>
        <div class="award-desc">2014.09.17 출원 → 2017.04.25 특허청 등록<br>기존 20호가의 2배 정보 제공</div>
      </div>

    </div>

  </div>
</section>
<!-- ══════════════════════════════════════════
     회원 후기 — ★컴플라이언스/§178 로 제거됨★

     이 자리에는 ★★★★★ 후기 4개가 있었으나 전부 삭제했다.

     ① 표시광고법·자본시장법 위반 소지 — 후기 본문이 성과를 단정했다:
        · "출근 전 5분만 확인해도 수익이 나더라고요"
        · "**손실 없이** 운영하고 있어요"
        · "하락장에서도 수익이 났다 … 3월 하락장에서 플러스로 마무리"
        섹션 부제도 "딱! 하루 5분으로 **안전한 투자**" 였다.
        수익 보장·손실 없음·안전을 암시하는 표현은 금지다.

     ② §178 — 실제 회원 후기인지 확인할 근거가 없다. 익명 아바타 이모지 +
        "김○○ 님" 형식 + 전부 5성으로, 작성된 카피로 보인다. 검증되지 않은
        후기를 실제 이용자 후기처럼 게시하는 것 자체가 허위 표시다.

     되살리려면 ①실제 회원의 동의받은 후기이고 ②성과·수익·안전을 단정하지
     않으며 ③검증 가능한 출처(게시판 원문 등)가 있어야 한다.
     현재 홈페이지 라이브(alphakai.cafe24.com/)는 이 섹션이 없는 다른 메인을
     서빙 중이며, 이 파일은 배포 시 위반이 라이브로 나가는 것을 막기 위해 정리했다.
══════════════════════════════════════════ -->


<!-- ══════════════════════════════════════════
     CTA 섹션
══════════════════════════════════════════ -->
<section class="cta-section">
  <div class="container">
    <div class="cta-inner">
      <div class="free-badge">✨ 7일 무료 · 카드 등록 불필요</div>
      <h2 class="cta-title">
        지금 바로 체험해보세요<br>
        <span style="color:#00d4aa;">알파 7일 무료체험</span>
      </h2>
      <!-- ★컴플라이언스★ 종전: "실제 회원들이 인정한 … 하루 5분으로 안전한
           투자를 경험하세요." → ①'실제 회원들이 인정한'은 검증 근거 없는 주장
           ②'안전한 투자'는 손실 없음을 암시하는 금지 표현. 기능 서술로 교체. -->
      <p class="cta-subtitle">
        장 시간에 매달리지 않아도 되는<br>
        조건 기반 시스템 트레이딩을 직접 확인해 보세요.
      </p>
      <div class="cta-buttons">
        <a href="/trial.php" class="btn btn-primary" style="font-size:1.1rem;padding:18px 40px;">
          🚀 ALPHA 7일 무료체험하기
        </a>
        <a href="/doc/consultant.php" class="btn btn-secondary" style="font-size:1rem;padding:18px 32px;">
          💬 전문가 상담 먼저 받기
        </a>
      </div>
    </div>
  </div>
</section>

<!-- (§178) 실시간 수익 모의 시뮬레이션 스크립트 제거 — 위젯은 정적 '화면 예시'로 표기.
     실계좌 데이터가 아니므로 무작위 수익 연출을 하지 않는다. -->

<?php include_once __DIR__ . '/inc/footer.php'; ?>
