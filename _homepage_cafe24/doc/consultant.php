<?php
/**
 * doc/consultant.php — ALPHA 컨설턴트 소개 + 상담 신청
 * 카페24 호스팅용 standalone + API 연결
 */
// 188회차: doc/experience.php와 같은 이유·같은 회차 — 이 파일은 아직 라이브에
// 안 나갔지만(187회차 기록 참고), 나중에 나갈 때 같은 죽은 폴백을 그대로
// 물려받지 않도록 지금 같이 고친다.
$API_ENDPOINT = getenv('ALPHA_API_URL') ?: 'https://api.krai.co.kr';
$page_title   = 'ALPHA 컨설턴트 — 전담 투자 파트너';
$meta_desc    = '한국AI투자센터 ALPHA 컨설턴트가 당신에게 딱 맞는 투자 성공 시나리오를 만들어드립니다.';
include_once __DIR__ . '/../inc/header.php';
?>

<style>
.consult-hero {
  background: linear-gradient(135deg, #0d0d1a 0%, #16213e 60%, #0f3460 100%);
  padding: 100px 0;
  text-align: center;
  position: relative;
  overflow: hidden;
}

.consult-hero::before {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse 60% 50% at 50% 50%, rgba(0,212,170,.1) 0%, transparent 60%);
}

.consult-hero-content { position: relative; z-index: 1; }

.consult-hero h1 {
  font-size: 2.8rem;
  font-weight: 800;
  letter-spacing: -0.03em;
  margin-bottom: 16px;
}

.consult-hero p {
  font-size: 1.05rem;
  color: #a0a0c0;
  max-width: 580px;
  margin: 0 auto;
}

/* 서비스 그리드 */
.services-section { padding: 80px 0; background: #0d0d1a; }

.services-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 20px;
}

.service-card {
  background: linear-gradient(135deg, #1a1a2e, #16213e);
  border: 1px solid rgba(255,255,255,.08);
  border-radius: 14px;
  padding: 28px;
  transition: transform .25s, border-color .25s;
}

.service-card:hover {
  transform: translateY(-4px);
  border-color: rgba(0,212,170,.3);
}

.service-icon { font-size: 2rem; margin-bottom: 14px; }
.service-title { font-size: 1rem; font-weight: 700; margin-bottom: 10px; color: #00d4aa; }
.service-desc  { font-size: .88rem; color: #a0a0c0; line-height: 1.7; }

/* 고민 해결 섹션 */
.worry-section { padding: 80px 0; background: linear-gradient(180deg, #0d0d1a 0%, #16213e 100%); }

.worry-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
  max-width: 900px;
  margin: 0 auto;
}

.worry-item {
  background: rgba(255,255,255,.04);
  border: 1px solid rgba(255,255,255,.06);
  border-radius: 12px;
  padding: 22px;
  display: flex;
  align-items: flex-start;
  gap: 14px;
}

.worry-icon { font-size: 1.5rem; flex-shrink: 0; }

.worry-text { font-size: .9rem; color: #c0c0d8; line-height: 1.6; }

/* 상담 폼 */
.consult-form-section {
  background: #0a0a15;
  padding: 80px 0;
}

.consult-form-wrapper {
  max-width: 600px;
  margin: 0 auto;
}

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

.chip.selected, .chip:hover {
  border-color: #e94560;
  color: #e94560;
  background: rgba(233,69,96,.1);
}

.char-count {
  text-align: right;
  font-size: .78rem;
  color: #8888aa;
  margin-top: 4px;
}

.char-count.near-limit { color: #f5a623; }
.char-count.at-limit   { color: #e94560; }
/* 칸 아래 한 줄 — trial.php·consult.php 와 같은 꼴. 붉은 «오류»색(#e94560)이
   아니라 노랑(#ffd970)이다: 막는 것이 아니라 미리 알리는 것이기 때문이다.
   이 카드 배경(#1a1a2e~#16213e)에서 읽힌다 — 실측으로 맞췄다. */
.field-hint      { margin: 4px 0 0; font-size: .78rem; line-height: 1.65; color: #8888aa; }
.field-hint.warn { color: #ffd970; }
/* 245회차: 한글 어절 단위 줄바꿈(244회차 finqai.php 와 동일) */
body { word-break: keep-all; overflow-wrap: break-word; }
/* 245회차: 폰(720px 이하)에서 다단 그리드를 1열로 - 기존 규칙은 그대로 두고 추가만 */
@media (max-width: 720px) {
  .services-grid, .worry-grid { grid-template-columns: 1fr; }
}
</style>

<!-- 히어로 -->
<section class="consult-hero">
  <div class="container">
    <div class="consult-hero-content" data-aos="fade-up">
      <div class="badge badge-green" style="margin-bottom:16px;font-size:.8rem;padding:6px 18px;">ALPHA 컨설턴트</div>
      <h1>
        성공 투자 공식<br>
        <span style="color:#00d4aa;">ALPHA + ALPHA 컨설턴트</span>
      </h1>
      <p>
        당신의 전담 투자 파트너, 알파 컨설턴트와 함께라면<br>
        투자는 더 이상 어렵지 않습니다.
      </p>
    </div>
  </div>
</section>

<!-- 서비스 소개 -->
<section class="services-section">
  <div class="container">

    <p class="section-title" data-aos="fade-up">ALPHA 컨설턴트만의 맞춤형 투자 가이드</p>
    <p class="section-subtitle" data-aos="fade-up" data-aos-delay="100">
      한국AI투자센터의 ALPHA 컨설턴트는<br>
      당신에게 딱! 맞는 투자 성공 시나리오를 만들어드립니다.
    </p>

    <div class="services-grid">

      <div class="service-card" data-aos="fade-up" data-aos-delay="100">
        <div class="service-icon">⚙️</div>
        <div class="service-title">전략 등록</div>
        <p class="service-desc">
          카카오톡, 유선, 원격지원 등을 통해 전략 설정 및
          종목 등록법에 대해 상세히 알려드립니다.
        </p>
      </div>

      <div class="service-card" data-aos="fade-up" data-aos-delay="200">
        <div class="service-icon">📊</div>
        <div class="service-title">종목 분석</div>
        <p class="service-desc">
          회원 분들의 알파 및 기존 보유종목에 대한
          주식 시장 전망 및 지지·저항 구간에 대해서 안내해 드립니다.
        </p>
      </div>

      <div class="service-card" data-aos="fade-up" data-aos-delay="300">
        <div class="service-icon">🔄</div>
        <div class="service-title">주기적인 관리</div>
        <p class="service-desc">
          프로그램 및 종목에 대해 전체적인 케어와
          사후관리를 진행해 드립니다.
        </p>
      </div>

      <div class="service-card" data-aos="fade-up" data-aos-delay="400">
        <div class="service-icon">❓</div>
        <div class="service-title">알파 프로그램 사용 안내</div>
        <p class="service-desc">
          ALPHA프로그램 사용 중 기능 및 사용법에 대해서
          궁금하신 점은 언제든지 문의하실 수 있습니다.
        </p>
      </div>

      <div class="service-card" data-aos="fade-up" data-aos-delay="500">
        <div class="service-icon">💼</div>
        <div class="service-title">투자관리</div>
        <p class="service-desc">
          전략종목 관리, ALPHA 잔고 금액 관리 등
          ALPHA 회원분들의 맞춤형 투자관리 서비스를 제공해 드립니다.
        </p>
      </div>

      <div class="service-card" data-aos="fade-up" data-aos-delay="600">
        <div class="service-icon">📹</div>
        <div class="service-title">전문가 라이브 방송</div>
        <p class="service-desc">
          <a href="https://www.youtube.com/channel/UCEMGEce5MM8WWZXK879tQWA" target="_blank" rel="noopener" style="color:#00d4aa;">한국AI투자센터 전문가 라이브 방송</a>에서
          실시간으로 투자 인사이트를 확인하세요.
        </p>
      </div>

    </div>
  </div>
</section>

<!-- 고민 해결 -->
<section class="worry-section">
  <div class="container">

    <p class="section-title" data-aos="fade-up">컨설턴트가 해결해드립니다</p>

    <div class="worry-grid" data-aos="fade-up" data-aos-delay="100">

      <div class="worry-item">
        <span class="worry-icon">💡</span>
        <p class="worry-text">남들보다 전략적인 투자 포트폴리오로 수익을 얻고 싶어요</p>
      </div>

      <div class="worry-item">
        <span class="worry-icon">📈</span>
        <p class="worry-text">수익은 최대화, 손실은 최소화할 수 있는 종목을 알고 싶어요</p>
      </div>

      <div class="worry-item">
        <span class="worry-icon">🌊</span>
        <p class="worry-text">주식시장의 흐름을 파악하기가 어려워요</p>
      </div>

      <div class="worry-item">
        <span class="worry-icon">🤝</span>
        <p class="worry-text">믿을 수 있는 전문가의 맞춤형 투자 조언이 필요해요</p>
      </div>

    </div>

  </div>
</section>

<!-- 상담 신청폼 -->
<section class="consult-form-section" id="consult_contact">
  <div class="container">
    <div class="consult-form-wrapper">

      <div class="form-header" style="text-align:center;margin-bottom:32px;" data-aos="fade-up">
        <h2 style="font-size:2rem;font-weight:800;margin-bottom:8px;">💬 컨설턴트 상담 신청</h2>
        <p style="color:#a0a0c0;font-size:.93rem;">전문 상담사가 직접 연락드립니다. 영업일 기준 24시간 내 응대.</p>
      </div>

      <div class="alpha-exp-card" style="background:linear-gradient(135deg,#1a1a2e,#16213e);border:1px solid rgba(255,255,255,.1);border-radius:16px;padding:36px;box-shadow:0 20px 60px rgba(0,0,0,.5);" data-aos="fade-up" data-aos-delay="100">
        <form id="consult-form" class="alpha-form" novalidate>

          <input type="text" name="website_url" style="display:none" tabindex="-1" autocomplete="off">
          <input type="hidden" name="_form_loaded" id="_consult_fl">

          <!-- 문의 유형 -->
          <div class="form-group">
            <label>문의 유형</label>
            <div class="category-chips" id="category-chips">
              <button type="button" class="chip selected" data-value="trial">무료체험</button>
              <button type="button" class="chip" data-value="pricing">요금 안내</button>
              <button type="button" class="chip" data-value="technical">기술 지원</button>
              <button type="button" class="chip" data-value="broker">증권사 연동</button>
              <button type="button" class="chip" data-value="strategy">전략 등록</button>
              <button type="button" class="chip" data-value="other">기타</button>
            </div>
            <input type="hidden" id="consult-category" name="category" value="trial">
          </div>

          <div class="form-group">
            <label for="c-name">이름 <span class="required">*</span></label>
            <input type="text" id="c-name" name="name" placeholder="홍길동" maxlength="30" autocomplete="name" required>
          </div>

          <div class="form-group">
            <label for="c-phone">연락처 <span class="required">*</span></label>
            <input type="tel" id="c-phone" name="phone" placeholder="010-0000-0000" maxlength="15" autocomplete="tel"
                   data-phone-notice="c-phone-notice" data-phone-format required>
            <!-- 187회차: 여기도 [신청] 을 눌러야 첫 칸이 틀렸다는 말을 들었다.
                 이 줄은 치는 중에 `js/alpha-trial.js` 의 `phoneFieldNotice()` 가
                 채운다(그 파일의 `init()` 은 무료체험 폼이 없으면 조용히 빠진다 —
                 규칙 사본을 늘리지 않으려고 그 한 벌을 불러 쓴다). 막지는 않는다:
                 버튼은 그대로 열려 있고, 걸러 내는 판정은 아래 제출 검사와
                 서버 `enforce_phone()` 그대로다. -->
            <p id="c-phone-notice" class="field-hint" style="display:none" aria-live="polite"></p>
          </div>

          <div class="form-group">
            <label for="c-message">문의 내용 <span class="required">*</span></label>
            <textarea id="c-message" name="message" placeholder="궁금하신 내용을 자세히 적어주세요." maxlength="1000" rows="5" required></textarea>
            <div class="char-count" id="c-char-count">0 / 1000</div>
          </div>

          <button type="submit" id="consult-submit-btn" class="alpha-btn alpha-btn-primary">
            상담 신청하기 →
          </button>

          <div id="consult-alert" class="alpha-alert" role="alert"></div>

        </form>
      </div>

      <div style="text-align:center;margin-top:16px;font-size:.82rem;color:#8888aa;">
        직접 연락 원하시면 →
        <strong style="color:#e8e8f0;">카카오채널: 알파시스템</strong>
      </div>

    </div>
  </div>
</section>

<link rel="stylesheet" href="/css/alpha-custom.css">

<!-- 187회차: 전화번호 «칸 아래 한 줄» 한 벌만 쓰려고 부른다. 이 파일의
     무료체험 제출 경로(`init()`)는 `#alpha-trial-form` 이 없는 이 페이지에서
     조용히 빠진다 — 아래 인라인 스크립트의 제출·하이픈·422 표시를 건드리지 않는다.
     `/js/…` 절대경로는 이 페이지에서 이미 돈다(`inc/footer.php:84` 가 같은 꼴로
     `/js/finq-track.js` 를 부른다 · `/css/alpha-custom.css` 도 바로 위 한 줄). -->
<script src="/js/alpha-trial.js?v=20260911e"></script>

<script>
(function(){
  'use strict';

  document.getElementById('_consult_fl').value = Math.floor(Date.now()/1000);

  var API_ENDPOINT = '<?= htmlspecialchars($API_ENDPOINT) ?>/api/v1/consult/submit';

  // 카테고리 칩
  var chips   = document.querySelectorAll('#category-chips .chip');
  var catIn   = document.getElementById('consult-category');
  chips.forEach(function(chip){
    chip.addEventListener('click', function(){
      chips.forEach(function(c){ c.classList.remove('selected'); });
      this.classList.add('selected');
      catIn.value = this.dataset.value;
    });
  });

  // 글자 수
  var msgArea = document.getElementById('c-message');
  var charCnt = document.getElementById('c-char-count');
  msgArea.addEventListener('input', function(){
    var len = this.value.length;
    charCnt.textContent = len + ' / 1000';
    charCnt.className = 'char-count' + (len>=1000?' at-limit':len>=800?' near-limit':'');
  });

  /* ── 전화번호 포맷 ──
     ★192회차: 인라인 사본을 지우고 칸의 `data-phone-format` 표식으로
     `js/alpha-trial.js` 의 `initPhoneFormatters()` 에 맡겼다. 같은 규칙이 또
     갈라지지 않고, 그 한 벌에만 있던 둘을 이 폼도 받는다 —
     ㉩ 값이 안 바뀌면 칸에 다시 넣지 않는다(커서가 끝으로 안 튄다)
     ㉰ `blur` 에서도 고친다(자동완성으로 채워져 `input` 을 못 받는 브라우저가
     있다). ★표식과 인라인은 둘 중 하나만★ */

  // 알림
  var alertEl = document.getElementById('consult-alert');
  function showAlert(type, msg){
    alertEl.className = 'alpha-alert alpha-alert-'+type+' show';
    alertEl.innerHTML = (type==='success'?'✅ ':'⚠️ ') + msg;
    alertEl.scrollIntoView({behavior:'smooth',block:'nearest'});
  }

  // 폼 제출
  var form = document.getElementById('consult-form');
  var btn  = document.getElementById('consult-submit-btn');

  form.addEventListener('submit', function(e){
    e.preventDefault();
    alertEl.className = 'alpha-alert';

    var data = {
      category: catIn.value,
      name:     form.querySelector('[name="name"]').value.trim(),
      phone:    form.querySelector('[name="phone"]').value.trim(),
      message:  form.querySelector('[name="message"]').value.trim(),
    };

    if (data.name.length < 2) { showAlert('error','이름을 2자 이상 입력해주세요.'); return; }
    if (!/^010-\d{4}-\d{4}$/.test(data.phone)) { showAlert('error','전화번호 형식이 올바르지 않습니다.'); return; }
    if (data.message.length < 10) { showAlert('error','문의 내용을 10자 이상 입력해주세요.'); return; }

    /* 허니팟 - 사람은 볼 수 없는 칸(위 히든 입력). 값이 있을 때만 실어 보내고,
       봇인지 아닌지는 서버가 정한다(브라우저에서 판정하면 봇이 코드를 읽고 우회한다).
       ★이 페이지는 헤더·푸터에서 전 페이지가 링크하는 실제 신청 경로다★
       trial.php·consult.php 와 같은 백엔드 엔드포인트를 쓰는데 이 칸만 빠져 있었다. */
    try {
      var _hpEl = form.querySelector('[name="website_url"]');
      var _hp = _hpEl ? String(_hpEl.value || '').trim() : '';
      if (_hp) data.website_url = _hp;
    } catch (e) { /* 무시 */ }

    /* 제출 시각 — 사람은 볼 수 없는 칸처럼 «실어 보내기만» 한다(BACKLOG P00 조각
       ④). 판정은 서버가 한다(`lead_spam_guard.enforce_submit_timing`). 이 페이지는
       consult.php 와 달리 미리 막는 화면이 없다 — 값이 있으면 그대로 싣는다. */
    var _fl = parseInt((document.getElementById('_consult_fl') || {}).value || '', 10);
    if (isFinite(_fl) && _fl > 0) data.form_loaded = _fl;

    btn.disabled = true; btn.textContent = '⏳ 전송 중...';

    fetch(API_ENDPOINT, {
      method:  'POST',
      headers: {'Content-Type':'application/json','Accept':'application/json'},
      body:    JSON.stringify(data),
    })
    .then(function(res){ return res.json().then(function(b){ return {ok:res.ok,body:b}; }); })
    .then(function(r){
      btn.disabled = false; btn.textContent = '상담 신청하기 →';
      if (r.ok) {
        showAlert('success','상담 신청이 완료되었습니다! 담당자가 곧 연락드리겠습니다. 📞');
        form.reset(); catIn.value='trial';
        chips.forEach(function(c){ c.classList.remove('selected'); }); chips[0].classList.add('selected');
        charCnt.textContent = '0 / 1000';
      } else {
        showAlert('error', (r.body&&r.body.message)||'서버 오류가 발생했습니다.');
      }
    })
    .catch(function(){
      btn.disabled = false; btn.textContent = '상담 신청하기 →';
      if (location.hostname==='localhost'||location.hostname==='127.0.0.1') {
        showAlert('success','[DEV] 상담 신청 성공 시뮬레이션 ✅'); form.reset();
      } else {
        showAlert('error','네트워크 오류가 발생했습니다. 인터넷 연결을 확인해주세요.');
      }
    });
  });
}());
</script>

<?php include_once __DIR__ . '/../inc/footer.php'; ?>
