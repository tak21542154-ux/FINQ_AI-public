<?php
/**
 * doc/alpha.php — ALPHA 소개 페이지
 * 카페24 호스팅용 standalone (그누보드5 불필요)
 */
$page_title = '시스템 전략 자동화 프로그램 ALPHA 소개';
// 240회차 컴플라이언스: "안정적인 수익을 창출/낼 수 있습니다" 4곳(이 메타 설명·히어로·01 시간 자유·
// 02 위험 관리)을 기능 서술 + 「수익을 보장하지 않으며 원금 손실이 발생할 수 있습니다」 면책으로 바꿨다.
// 같은 문구를 콜슨이 2026-10-18 doc/experience.php 에서 이미 제거했다. 레이아웃·구성 변경 0.
$meta_desc  = '자본시장 30년 빅데이터 백테스팅 기반 알파(ALPHA). 하루 5분, 높은 회전률의 규칙 기반 시스템 트레이딩입니다. 수익을 보장하지 않으며 원금 손실이 발생할 수 있습니다.';
include_once __DIR__ . '/../inc/header.php';
?>

<!-- 218회차: header.php가 그리는 기본 파비콘(/images/favicon.ico, 옛 그누보드5 기본값)을
     trial.php·consult.php·download.php·finqai.php가 이미 쓰는 α 브랜드 아이콘으로 덮는다
     (같은 인라인 SVG, 새 이미지 자산 0개) — 브라우저는 나중에 나온 rel="icon"을 쓴다.
     이 페이지는 header/footer 나비게이션이 실제로 링크하는 「ALPHA 소개」 페이지인데
     탭 아이콘만 사이트 나머지와 달랐다.
     ★finq-track.js는 이미 돈다★ 처음엔 이 파일에 없다고 봤는데, footer.php:382
     include가 footer.php:84의 `<script src="/js/finq-track.js">`를 이미 부르고
     있었다(라이브 network 로그로 beacon이 두 번 나가는 것을 보고서야 잡았다 —
     한 번 넣었다 지운 흔적, 정직하게 적는다). 그래서 여기 별도로 넣지 않는다
     (사본을 만들면 방문 집계가 두 배로 잡힌다). -->
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%23e94560'/%3E%3Ctext x='16' y='23' font-size='21' text-anchor='middle' fill='white' font-family='Georgia,serif' font-style='italic' font-weight='bold'%3E%CE%B1%3C/text%3E%3C/svg%3E">

<style>
.page-hero {
  background: linear-gradient(135deg, #0d0d1a 0%, #16213e 50%, #0f3460 100%);
  padding: 100px 0 80px;
  text-align: center;
  position: relative;
  overflow: hidden;
}

.page-hero::before {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse 60% 50% at 50% 50%, rgba(0,212,170,.1) 0%, transparent 60%);
}

.page-hero-content { position: relative; z-index: 1; }

.page-hero-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: rgba(0,212,170,.12);
  border: 1px solid rgba(0,212,170,.3);
  color: #00d4aa;
  font-size: .8rem;
  font-weight: 700;
  letter-spacing: .1em;
  padding: 6px 16px;
  border-radius: 20px;
  margin-bottom: 20px;
}

.page-hero h1 {
  font-size: 3rem;
  font-weight: 800;
  letter-spacing: -0.03em;
  margin-bottom: 16px;
}

.page-hero p {
  font-size: 1.1rem;
  color: #a0a0c0;
  max-width: 600px;
  margin: 0 auto;
}

/* 3대 특징 */
.features-section { padding: 80px 0; background: #0d0d1a; }

.feature-card {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 48px;
  align-items: center;
  margin-bottom: 80px;
}

.feature-card:last-child { margin-bottom: 0; }
.feature-card.reverse    { direction: rtl; }
.feature-card.reverse > * { direction: ltr; }

.feature-img-placeholder {
  background: linear-gradient(135deg, #1a1a2e, #16213e);
  border: 1px solid rgba(255,255,255,.08);
  border-radius: 20px;
  height: 300px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 5rem;
}

.feature-num {
  font-size: .78rem;
  font-weight: 700;
  color: #00d4aa;
  letter-spacing: .15em;
  text-transform: uppercase;
  margin-bottom: 12px;
}

.feature-title {
  font-size: 1.8rem;
  font-weight: 800;
  letter-spacing: -0.02em;
  margin-bottom: 16px;
  line-height: 1.3;
}

.feature-desc {
  font-size: .95rem;
  color: #a0a0c0;
  line-height: 1.8;
}

/* Why ALPHA */
.why-alpha { padding: 80px 0; background: linear-gradient(180deg, #0d0d1a 0%, #16213e 100%); }

.why-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 20px;
}

.why-item {
  background: rgba(255,255,255,.04);
  border: 1px solid rgba(255,255,255,.08);
  border-radius: 14px;
  padding: 24px;
  text-align: center;
  transition: transform .25s, border-color .25s;
}

.why-item:hover {
  transform: translateY(-4px);
  border-color: rgba(0,212,170,.3);
}

.why-icon { font-size: 2rem; margin-bottom: 12px; }

.why-title {
  font-size: .9rem;
  font-weight: 700;
  color: #00d4aa;
  margin-bottom: 8px;
}

.why-desc {
  font-size: .83rem;
  color: #8888aa;
  line-height: 1.6;
}

/* 특허 */
.patent-section { padding: 80px 0; background: #0a0a15; }

.patent-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 24px;
  max-width: 800px;
  margin: 0 auto;
}

.patent-card {
  background: linear-gradient(135deg, #1a1a2e, #16213e);
  border: 1px solid rgba(245,166,35,.25);
  border-radius: 14px;
  padding: 32px;
}

.patent-badge {
  display: inline-block;
  background: rgba(245,166,35,.12);
  border: 1px solid rgba(245,166,35,.3);
  color: #f5a623;
  font-size: .75rem;
  font-weight: 700;
  padding: 4px 12px;
  border-radius: 20px;
  margin-bottom: 14px;
}

.patent-title {
  font-size: 1.05rem;
  font-weight: 700;
  margin-bottom: 10px;
}

.patent-date {
  font-size: .8rem;
  color: #8888aa;
  margin-bottom: 14px;
  line-height: 1.6;
}

.patent-desc {
  font-size: .85rem;
  color: #a0a0c0;
  line-height: 1.7;
}
/* 245회차: 한글 어절 단위 줄바꿈(244회차 finqai.php 와 동일) */
body { word-break: keep-all; overflow-wrap: break-word; }
/* 245회차: 폰(720px 이하)에서 다단 그리드를 1열로 - 기존 규칙은 그대로 두고 추가만 */
@media (max-width: 720px) {
  .feature-card, .patent-grid { grid-template-columns: 1fr; gap: 24px; }
  .why-grid { grid-template-columns: 1fr; }
}
</style>

<!-- 페이지 히어로 -->
<section class="page-hero">
  <div class="container">
    <div class="page-hero-content" data-aos="fade-up">
      <div class="page-hero-eyebrow">🤖 시스템 전략 자동화 프로그램</div>
      <h1>알파 <span style="color:#00d4aa;">ALPHA</span></h1>
      <p>
        하루 5분만 투자하세요.<br>
        내가 편한 시간대에 언제든지, 장소의 제약없이<br>
        투자할 수 있습니다. 수익을 보장하지 않으며 원금 손실이 발생할 수 있습니다.
      </p>
    </div>
  </div>
</section>

<!-- 3대 핵심 특징 -->
<section class="features-section">
  <div class="container">

    <!-- 1: 하루 5분 -->
    <div class="feature-card" data-aos="fade-up">
      <div class="feature-img-placeholder">⏰</div>
      <div>
        <div class="feature-num">01. 시간 자유</div>
        <h2 class="feature-title">하루 5분만<br>투자하세요</h2>
        <p class="feature-desc">
          내가 편한 시간대에 언제든지, 장소의 제약없이 투자할 수 있습니다. 수익을 보장하지 않으며 원금 손실이 발생할 수 있습니다.
          알파는 여러분이 바쁠 때도, 쉬고 있을 때도, 심지어 잠들어 있을 때도 미리 설정해 둔 규칙에 따라 최적의 타이밍에 매매가 실행됩니다.
        </p>
      </div>
    </div>

    <!-- 2: 높은 회전률 -->
    <div class="feature-card reverse" data-aos="fade-up">
      <div class="feature-img-placeholder">📈</div>
      <div>
        <div class="feature-num">02. 위험 관리</div>
        <h2 class="feature-title">낮은 위험성과<br>높은 회전률</h2>
        <p class="feature-desc">
          투자자 성향에 맞는 보수 & 공격적 성향도 배수매매 및 종목 선정, 분할매매로
          높은 회전률을 지향합니다. 수익을 보장하지 않습니다.
          리스크 관리를 기반으로 최대 손실을 최소화합니다.
        </p>
      </div>
    </div>

    <!-- 3: 검증된 빅데이터 -->
    <div class="feature-card" data-aos="fade-up">
      <div class="feature-img-placeholder">🗄️</div>
      <div>
        <div class="feature-num">03. 빅데이터</div>
        <h2 class="feature-title">검증된<br>빅데이터</h2>
        <p class="feature-desc">
          오랜 시뮬레이션 결과를 통해 검증된 빅데이터를 이용해 종목을 선정하고
          다양한 분석자료를 제공합니다. 자본시장 30년 백테스팅으로 최적화된 전략을 제공합니다.
        </p>
      </div>
    </div>

  </div>
</section>

<!-- 우리가 ALPHA를 해야 하는 이유 -->
<section class="why-alpha">
  <div class="container">

    <p class="section-title" data-aos="fade-up">우리가 ALPHA를 해야 하는 이유</p>
    <p class="section-subtitle" data-aos="fade-up" data-aos-delay="100">
      경제는 물론 주식시장에도 흐름이 존재합니다.<br>
      자본시장 30년 빅데이터 백테스팅을 기반으로 한 ALPHA와 함께라면<br>
      언제 어디서나 하루 5분, 쉽고 안정적인 주식투자가 시작됩니다.
    </p>

    <div class="why-grid">
      <div class="why-item" data-aos="fade-up" data-aos-delay="100">
        <div class="why-icon">📊</div>
        <div class="why-title">30년 빅데이터 백테스팅</div>
        <div class="why-desc">자본시장 30년 데이터를 기반으로 철저히 검증된 전략을 제공합니다.</div>
      </div>
      <div class="why-item" data-aos="fade-up" data-aos-delay="200">
        <div class="why-icon">🖥️</div>
        <div class="why-title">뛰어난 그래픽 인터페이스</div>
        <div class="why-desc">정보를 손쉽게 확인 가능한 직관적인 UI/UX 설계.</div>
      </div>
      <div class="why-item" data-aos="fade-up" data-aos-delay="300">
        <div class="why-icon">📰</div>
        <div class="why-title">재무·뉴스 통합 제공</div>
        <div class="why-desc">프로그램 자체에서 재무, 뉴스 등을 바로 확인할 수 있습니다.</div>
      </div>
      <div class="why-item" data-aos="fade-up" data-aos-delay="400">
        <div class="why-icon">⚡</div>
        <div class="why-title">실시간 데이터 전송</div>
        <div class="why-desc">실시간 데이터 전송으로 호가가 밀리지 않습니다.</div>
      </div>
      <div class="why-item" data-aos="fade-up" data-aos-delay="500">
        <div class="why-icon">📉</div>
        <div class="why-title">프로그램 내 차트 확인</div>
        <div class="why-desc">프로그램 자체에서 차트 확인이 가능합니다.</div>
      </div>
      <div class="why-item" data-aos="fade-up" data-aos-delay="600">
        <div class="why-icon">🎛️</div>
        <div class="why-title">W차트·호가 플레이어</div>
        <div class="why-desc">W차트, 호가 플레이어 등을 입맛대로 골라볼 수 있습니다.</div>
      </div>
    </div>
  </div>
</section>

<!-- 특허 섹션 -->
<section class="patent-section">
  <div class="container">

    <p class="section-title" data-aos="fade-up" style="margin-bottom:40px;">
      업계최초 프로그램 특허 등록
    </p>

    <div class="patent-grid">

      <div class="patent-card" data-aos="fade-up" data-aos-delay="100">
        <div class="patent-badge">📜 특허 등록</div>
        <div class="patent-title">자동알람매매 시스템</div>
        <div class="patent-date">
          2013년 11월 23일 특허 출원<br>
          2016년 10월 7일 정식 특허청 특허등록
        </div>
        <p class="patent-desc">
          사용자가 매수 맥점이라 판단하는 위치에 알람을 미리 설정한 뒤
          편리하고 쉽게 매수할 수 있도록 만들어진 기능이며,
          직접 매매에서 생긴 잘못된 습관을 고치는데 큰 도움이 됩니다.
        </p>
      </div>

      <div class="patent-card" data-aos="fade-up" data-aos-delay="200">
        <div class="patent-badge">📜 특허 등록</div>
        <div class="patent-title">40호가 시스템</div>
        <div class="patent-date">
          2014년 9월 17일 특허 출원<br>
          2017년 4월 25일 정식 특허청 특허등록
        </div>
        <p class="patent-desc">
          기존의 일반 증권사 HTS에는 20호가창만 보이는 것과 달리,
          20호가+20호가를 더해 40호가창이 보이는 시스템을 개발하여 적용,
          틀에 박힌 편견을 벗어나 보다 빠르고 손쉬운 주식투자가 가능하게 되었습니다.
        </p>
      </div>

    </div>

  </div>
</section>

<!-- CTA -->
<section class="cta-section">
  <div class="container">
    <div class="cta-inner">
      <div class="free-badge">✨ 7일 무료 체험</div>
      <!-- ★컴플라이언스 (라이브 위반 수정)★
           종전: "실제 회원들이 인정한" / "하루 5분으로 안전한 투자"
             ① '실제 회원들이 인정한' — 검증 가능한 근거가 없는 주장(표시광고법).
             ② '안전한 투자' — 손실이 없다는 인상을 주는 금지 표현.
                투자는 원금 손실이 가능하므로 '안전'을 단정할 수 없다.
           → 기능 서술로 교체. -->
      <h2 class="cta-title">알파를 직접 경험해보세요</h2>
      <p class="cta-subtitle">장 시간에 매달리지 않아도 되는 조건 기반 시스템 트레이딩</p>
      <div class="cta-buttons">
        <a href="/doc/experience.php#alpha_contact" class="btn btn-primary" style="font-size:1.05rem;padding:16px 36px;">
          🚀 ALPHA 7일 무료체험하기
        </a>
        <a href="/doc/consultant.php" class="btn btn-secondary">
          💬 컨설턴트 상담
        </a>
      </div>
    </div>
  </div>
</section>

<?php include_once __DIR__ . '/../inc/footer.php'; ?>
