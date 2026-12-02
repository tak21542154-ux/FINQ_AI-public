<?php
/**
 * doc/experience.php — ALPHA 체험 페이지
 * 카페24 호스팅용 standalone + API 연결 신청폼
 */

// ── API 엔드포인트 ──
// 188회차: 라이브에서 직접 확인 — 이 페이지는 헤더·푸터가 전 페이지에서
// 링크하는 실제 무료체험 신청 경로인데, ALPHA_API_URL 환경변수가 이 파일의
// 실행 맥락에서 잡히지 않아 폴백값(174회차 전에 쓰던 옛 백엔드,
// alpha-system-backend.onrender.com)이 그대로 나가고 있었다. `curl`로 그
// 주소가 이미 죽었음(연결 자체가 안 됨)을 직접 확인했다 — 즉 이 폼으로 온
// 신청은 전부 조용히 실패하고 있었다(§178: 손님에게는 "네트워크 오류"만
// 보이고, 담당자에게는 아무 것도 안 갔다). finqai.php 등 다른 네 페이지가
// 이미 쓰는 것과 같은 실제 주소로 폴백을 맞춘다.
$API_ENDPOINT = getenv('ALPHA_API_URL') ?: 'https://api.krai.co.kr';

// ★2026-10-18 보안★ 텔레그램 봇 토큰/챗ID가 소스에 평문으로 박혀 있었다
// (git 에 노출됨 — 토니가 로테이션 후 아래 env/alpha_env.php 에 새 값을 넣어야 한다).
// data/alpha_env.php(git 미커밋, 서버에만 존재) 의 ALPHA_TELEGRAM_* 를 우선 쓴다.
// 240회차: data/alpha_env.php.template 첫 줄이 `if (!defined('_GNUBOARD_')) exit;` 인데, 이 페이지는
// 그누보드 밖 standalone 이라 그 상수가 없다 — 템플릿대로 만든 파일을 include 하면 여기서 조용히 exit
// 해 신청 안내 페이지가 통째로 빈 화면이 된다(현재 서버 파일엔 그 줄이 없어 지금은 안 터진다 — 라이브 GET
// 으로 확인). 파일을 새로 만들거나 템플릿으로 교체해도 안 깨지게 include 직전에만 상수를 둔다.
if (!defined('_GNUBOARD_')) define('_GNUBOARD_', true);
$_alpha_env_file = __DIR__ . '/../data/alpha_env.php';
if (file_exists($_alpha_env_file)) include_once($_alpha_env_file);
if (!function_exists('alpha_env_or')) {
    function alpha_env_or($const, $envname, $legacy) {
        if (defined($const) && constant($const) !== '') return constant($const);
        $v = getenv($envname);
        return ($v !== false && $v !== '') ? $v : $legacy;
    }
}

// ★240회차 표시 — 아래 send_telegram_alert() 와 「POST 처리」 블록은 사실상 죽은 코드다★
// 이 페이지의 신청폼 JS(fetch)는 같은 URL 이 아니라 백엔드 API_ENDPOINT(api.krai.co.kr)로만
// 보내고, 이 PHP 블록이 타는 조건인 `X-Requested-With` 헤더도 싣지 않는다(grep 으로 확인).
// 즉 "Railway 우회" 직접 알림은 페이지에서는 실행되지 않는다. 토니 지시(2026-10-22)로 삭제하지 않고
// 표시만 해 둔다(추가 전용 원칙). 지우는 것은 토니가 따로 정할 때 한다. 로직 변경 0.
// ── 텔레그램 알림 함수 ──
function send_telegram_alert($name, $phone, $investment, $broker) {
    $token = alpha_env_or('ALPHA_TELEGRAM_BOT_TOKEN', 'ALPHA_TELEGRAM_BOT_TOKEN', '');
    $chat_id = alpha_env_or('ALPHA_TELEGRAM_CHAT_ID', 'ALPHA_TELEGRAM_CHAT_ID', '');
    if ($token === '' || $chat_id === '') {
        return false; // §178 — 설정 안 됐으면 조용히 성공을 흉내내지 않는다
    }
    $divider = str_repeat('─', 28);
    
    $message = "🎉 <b>무료체험 신청 접수!</b>\n"
        . "{$divider}\n"
        . "👤 이름: <b>{$name}</b>\n"
        . "📱 연락처: <code>{$phone}</code>\n"
        . "💰 총투자금: <code>{$investment}</code>\n"
        . "🏦 증권사: {$broker}\n"
        . "{$divider}\n"
        . "⚡ 홈페이지 직접 알림 (Railway 우회)";
    
    $url = "https://api.telegram.org/bot{$token}/sendMessage";
    $data = [
        'chat_id' => $chat_id,
        'text' => $message,
        'parse_mode' => 'HTML',
        'disable_web_page_preview' => true
    ];
    
    $ch = curl_init($url);
    curl_setopt($ch, CURLOPT_POST, 1);
    curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($data));
    curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json']);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_TIMEOUT, 5);
    $result = curl_exec($ch);
    curl_close($ch);
    
    return $result !== false;
}

// ── POST 처리 (서버측 검증) ──
if ($_SERVER['REQUEST_METHOD'] === 'POST' && !empty($_SERVER['HTTP_X_REQUESTED_WITH'])) {
    header('Content-Type: application/json; charset=utf-8');

    // Honeypot
    if (!empty($_POST['website_url'])) {
        http_response_code(400); echo json_encode(['ok'=>false,'message'=>'Bot.']); exit;
    }

    // 시간 검증
    $loaded = (int)($_POST['_form_loaded'] ?? 0);
    if ($loaded > 0 && (time() - $loaded) < 3) {
        http_response_code(400); echo json_encode(['ok'=>false,'message'=>'잠시 후 다시 시도해주세요.']); exit;
    }

    // IP 제한
    $ip = trim(explode(',', $_SERVER['HTTP_X_FORWARDED_FOR'] ?? $_SERVER['REMOTE_ADDR'] ?? '')[0]);
    $dir = sys_get_temp_dir().'/alpha_exp_limit';
    if (!is_dir($dir)) mkdir($dir, 0700, true);
    $f = $dir.'/'.md5($ip).'.json';
    $now = time();
    $d = file_exists($f) ? (json_decode(file_get_contents($f),true) ?: []) : [];
    $d = array_values(array_filter($d, function ($t) use ($now) { return ($now - $t) < 300; }));
    if (count($d)>=3) { http_response_code(429); echo json_encode(['ok'=>false,'message'=>'잠시 후 다시 시도해주세요.']); exit; }
    $d[] = $now; file_put_contents($f, json_encode($d), LOCK_EX);

    // 전화번호 검증
    $phone = trim($_POST['phone'] ?? '');
    if (!preg_match('/^010-\d{4}-\d{4}$/', $phone)) {
        http_response_code(422); echo json_encode(['ok'=>false,'message'=>'전화번호 형식이 올바르지 않습니다. (예: 010-1234-5678)']); exit;
    }

    // ✅ 텔레그램 알림 즉시 발송
    $name = trim($_POST['name'] ?? '');
    $investment = trim($_POST['investment'] ?? '');
    $broker = trim($_POST['broker'] ?? '');
    
    send_telegram_alert($name, $phone, $investment, $broker);

    echo json_encode(['ok'=>true,'message'=>'validated']); exit;
}

$page_title = 'ALPHA 7일 무료체험 안내';
$meta_desc  = '알파시스템 7일 무료체험부터 투자지원금 100만원까지. 지금 바로 신청하세요.';
include_once __DIR__ . '/../inc/header.php';
?>

<!-- 218회차: header.php가 그리는 기본 파비콘(/images/favicon.ico, 옛 그누보드5 기본값)을
     trial.php·consult.php·download.php·finqai.php가 이미 쓰는 α 브랜드 아이콘으로 덮는다
     (같은 인라인 SVG, 새 이미지 자산 0개) — 브라우저는 나중에 나온 rel="icon"을 쓴다.
     이 페이지는 header/footer 나비게이션이 실제로 링크하는 정식 신청 폼인데
     탭 아이콘만 사이트 나머지와 달랐다. -->
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%23e94560'/%3E%3Ctext x='16' y='23' font-size='21' text-anchor='middle' fill='white' font-family='Georgia,serif' font-style='italic' font-weight='bold'%3E%CE%B1%3C/text%3E%3C/svg%3E">

<style>
.exp-hero {
  background: linear-gradient(135deg, #0d0d1a 0%, #0f3460 100%);
  padding: 100px 0;
  text-align: center;
  position: relative;
  overflow: hidden;
}

.exp-hero::before {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse 60% 50% at 50% 50%, rgba(233,69,96,.12) 0%, transparent 60%);
}

.exp-hero-content { position: relative; z-index: 1; }

.exp-hero h1 {
  font-size: 2.8rem;
  font-weight: 800;
  letter-spacing: -0.03em;
  margin-bottom: 16px;
}

.exp-hero p {
  font-size: 1.05rem;
  color: #a0a0c0;
  max-width: 560px;
  margin: 0 auto 32px;
}

/* 혜택 카드 */
.benefits-section { padding: 80px 0; background: #0d0d1a; }

.benefits-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 20px;
  margin-bottom: 60px;
}

.benefit-card {
  background: linear-gradient(135deg, #1a1a2e, #16213e);
  border: 1px solid rgba(255,255,255,.08);
  border-radius: 16px;
  padding: 32px;
  text-align: center;
  transition: transform .25s, border-color .25s;
}

.benefit-card:hover {
  transform: translateY(-5px);
  border-color: rgba(233,69,96,.3);
}

.benefit-icon { font-size: 2.5rem; margin-bottom: 14px; }

.benefit-amount {
  display: inline-block;
  background: rgba(245,166,35,.12);
  border: 1px solid rgba(245,166,35,.3);
  color: #f5a623;
  font-size: .75rem;
  font-weight: 700;
  padding: 3px 12px;
  border-radius: 20px;
  margin-bottom: 10px;
}

.benefit-title {
  font-size: 1.05rem;
  font-weight: 700;
  margin-bottom: 10px;
}

.benefit-desc {
  font-size: .85rem;
  color: #a0a0c0;
  line-height: 1.7;
}

/* 신청폼 */
.form-section {
  background: linear-gradient(180deg, #0d0d1a 0%, #16213e 100%);
  padding: 80px 0;
}

.form-wrapper {
  max-width: 600px;
  margin: 0 auto;
}

.form-header {
  text-align: center;
  margin-bottom: 32px;
}

.form-header h2 {
  font-size: 2rem;
  font-weight: 800;
  margin-bottom: 8px;
}

.form-header p {
  font-size: .93rem;
  color: #a0a0c0;
}

.alpha-exp-card {
  background: linear-gradient(135deg, #1a1a2e, #16213e);
  border: 1px solid rgba(255,255,255,.1);
  border-radius: 16px;
  padding: 36px;
  box-shadow: 0 20px 60px rgba(0,0,0,.5);
}

.divider {
  border: none;
  border-top: 1px solid rgba(255,255,255,.08);
  margin: 24px 0;
}

.agree-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-size: .86rem;
  color: #8888aa;
  line-height: 1.5;
}

.agree-row input[type="checkbox"] {
  width: 16px;
  height: 16px;
  margin-top: 2px;
  accent-color: #e94560;
  flex-shrink: 0;
}

.agree-row a { color: #e94560; text-decoration: underline; }

.trust-row {
  display: flex;
  gap: 14px;
  justify-content: center;
  flex-wrap: wrap;
  margin-top: 18px;
}

.trust-item {
  font-size: .78rem;
  color: #8888aa;
}
/* 칸 아래 한 줄 — trial.php·consult.php 와 같은 꼴. 붉은 «오류»색(#e94560)이
   아니라 노랑(#ffd970)이다: 막는 것이 아니라 미리 알리는 것이기 때문이다.
   이 카드 배경(.alpha-exp-card: #1a1a2e~#16213e)에서 읽힌다 — 실측으로 맞췄다. */
.field-hint      { margin: 4px 0 0; font-size: .78rem; line-height: 1.65; color: #8888aa; }
.field-hint.warn { color: #ffd970; }
/* 245회차: 한글 어절 단위 줄바꿈(244회차 finqai.php 와 동일) */
body { word-break: keep-all; overflow-wrap: break-word; }
/* 245회차: 폰(720px 이하)에서 다단 그리드를 1열로 - 기존 규칙은 그대로 두고 추가만 */
@media (max-width: 720px) {
  .benefits-grid { grid-template-columns: 1fr; }
}
</style>

<!-- 히어로 -->
<section class="exp-hero">
  <div class="container">
    <div class="exp-hero-content" data-aos="fade-up">
      <div class="badge badge-red" style="margin-bottom:16px;font-size:.8rem;padding:6px 18px;">ALPHA 체험</div>
      <h1>
        시스템 전략 자동화 프로그램 <span style="color:#e94560;">ALPHA</span><br>
        7일 무료체험부터 <span style="color:#f5a623;">투자지원금 100만원</span>까지
      </h1>
      <p>
        ALPHA 프로그램 사용 이력이 없는 모든 분들께<br>
        7일동안 무료체험 서비스를 제공해드립니다!
      </p>
      <a href="#alpha_contact" class="btn btn-primary" style="font-size:1.05rem;padding:16px 36px;">
        🚀 지금 바로 무료체험 신청
      </a>
    </div>
  </div>
</section>

<!-- 혜택 3가지 -->
<section class="benefits-section">
  <div class="container">

    <p class="section-title" data-aos="fade-up">무료체험 혜택</p>
    <p class="section-subtitle" data-aos="fade-up" data-aos-delay="100">
      신규 ALPHA 회원에게 드리는 특별 혜택
    </p>

    <div class="benefits-grid">

      <div class="benefit-card" data-aos="fade-up" data-aos-delay="100">
        <div class="benefit-icon">💰</div>
        <div class="benefit-amount">100만원 상당</div>
        <div class="benefit-title">투자지원금 100만원</div>
        <p class="benefit-desc">
          신규로 ALPHA프로그램을 구매만 해도
          100만원 상당의 투자지원금을 지급해드립니다!
        </p>
      </div>

      <div class="benefit-card" data-aos="fade-up" data-aos-delay="200">
        <div class="benefit-icon">🔍</div>
        <div class="benefit-amount">100만원 상당</div>
        <div class="benefit-title">테마주 검색기</div>
        <p class="benefit-desc">
          급등하는 테마주를 빠르게 확인하고 시장에 있는 모든 테마 정보 및 종목을
          한눈에 파악할 수 있는 테마주 검색기를 1개월동안 지원해드립니다!
        </p>
      </div>

      <div class="benefit-card" data-aos="fade-up" data-aos-delay="300">
        <div class="benefit-icon">👑</div>
        <div class="benefit-amount">100만원 상당</div>
        <!-- 2026-10-18 콜슨(컴플라이언스) 지시: "리딩서비스"(유사투자자문 소지)·
             "안정적인 수익을 실현"(수익보장성 표현) 제거. -->
        <div class="benefit-title">VIP 시황 분석 리포트</div>
        <p class="benefit-desc">
          VIP 시황 분석 리포트를 회원가입시 제공해드립니다!!
          가입 후 회원님의 투자 성향에 맞는 설정을 꾸준히 점검해 드리는
          집중 케어를 통해 가입 후 지속 관리도 확실하게 해드립니다!
        </p>
      </div>

    </div>
  </div>
</section>

<!-- 신청폼 -->
<section class="form-section" id="alpha_contact">
  <div class="container">
    <div class="form-wrapper">

      <div class="form-header" data-aos="fade-up">
        <h2>🚀 ALPHA 7일 무료체험 신청</h2>
        <p>아래 양식을 작성하시면 담당자가 1영업일 내 연락드립니다.</p>
      </div>

      <div class="alpha-exp-card" data-aos="fade-up" data-aos-delay="100">
        <form id="exp-form" class="alpha-form" novalidate>

          <!-- Honeypot -->
          <input type="text" name="website_url" style="display:none" tabindex="-1" autocomplete="off">
          <input type="hidden" name="_form_loaded" id="_exp_form_loaded">

          <div class="form-group">
            <label for="exp-name">이름 <span class="required">*</span></label>
            <input type="text" id="exp-name" name="name" placeholder="홍길동" maxlength="30" autocomplete="name" required>
          </div>

          <div class="form-group">
            <label for="exp-phone">연락처 <span class="required">*</span></label>
            <input type="tel" id="exp-phone" name="phone" placeholder="010-0000-0000" maxlength="15" autocomplete="tel"
                   data-phone-notice="exp-phone-notice" data-phone-format required>
            <!-- 187회차: 여기도 [신청] 을 눌러야 첫 칸이 틀렸다는 말을 들었다.
                 이 줄은 치는 중에 `js/alpha-trial.js` 의 `phoneFieldNotice()` 가
                 채운다(그 파일의 `init()` 은 무료체험 폼이 없으면 조용히 빠진다 —
                 규칙 사본을 늘리지 않으려고 그 한 벌을 불러 쓴다). 막지는 않는다:
                 버튼은 그대로 열려 있고, 걸러 내는 판정은 아래 제출 검사와
                 서버 `enforce_phone()` 그대로다. -->
            <p id="exp-phone-notice" class="field-hint" style="display:none" aria-live="polite"></p>
          </div>

          <div class="form-group">
            <label for="exp-investment">총 투자 가능금액 <span class="required">*</span></label>
            <!-- 193회차: trial.php와 같은 백엔드 엔드포인트(/api/v1/trial/register)로
                 가는 같은 칸인데 값 어휘가 서로 달랐다(under500/500_1000/... vs
                 500/1000/...) — 어드민(TrialManage.tsx)이 이 값을 매핑 없이 그대로
                 보여줘, 같은 칸인데 이 페이지로 온 신청만 다른 글자로 뜬다. 게다가
                 trial.php는 「7일 무료체험=모의투자」인데 정하지 않은 사람이 없는
                 금액을 지어내게 만들던 것을 이미 고쳤는데(undecided 옵션), 이 폼만
                 그 고침을 못 받아 여전히 강제로 골라야 했다. trial.php와 값·문구
                 전부 그대로 맞춘다(추가 전용 — 기존 필수 검증·필드명은 안 바꿈). -->
            <p class="field-hint">7일 무료체험은 <b>모의투자</b>로 시작하니,
              정하지 않으셨으면 <b>「아직 정하지 않았습니다」</b>를 고르셔도 됩니다.</p>
            <select id="exp-investment" name="investment" required>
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
            <label for="exp-broker">이용 중인 증권사·거래소 <span class="required">*</span></label>
            <select id="exp-broker" name="broker" required>
              <option value="">증권사를 선택하세요</option>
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
                <!-- 199회차: trial.php와 같은 이유·같은 회차 — 값은 그대로,
                     표시 글자만 finqai.php·trial.php가 이미 쓰는 정확한
                     철자("바이빗")로 맞춘다. -->

                <option value="kraken">크라켄</option>
                <option value="gate">게이트</option>
                <option value="kucoin">쿠코인</option>
                <option value="cryptocom">크립토닷컴</option>
                <option value="htx">HTX</option>
                <option value="bitget">비트겟</option>
                <option value="mexc">MEXC</option>
              </optgroup>
              <optgroup label="코인 선물거래소">
                <!-- 203회차: trial.php와 같은 이유·같은 회차 — 실제로 연동된
                     탭비트가 이 목록에 없었다. -->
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
            <!-- 209회차: trial.php(144·206회차)가 이미 쓰는 연동 안내 칸을 여기도
                 붙인다 — 이 파일도 header.php·footer.php 나비게이션에서 「무료체험」
                 으로 실제로 닿는 정식 신청 폼이라(trial.php만 「정본」인 게 아니다),
                 같은 손님이 여기로 와도 같은 안내를 받아야 한다. -->
            <p id="exp-broker-note" class="field-hint" style="display:none" aria-live="polite"></p>
          </div>

          <hr class="divider">

          <div class="form-group">
            <div class="agree-row">
              <input type="checkbox" id="exp-agree1" name="agree_privacy" required>
              <label for="exp-agree1" style="text-transform:none;color:#8888aa;font-weight:400;letter-spacing:0;">
                <a href="/bbs/content.php?co_id=privacy" target="_blank">개인정보처리방침</a>에 동의합니다. <span class="required">*</span>
              </label>
            </div>
          </div>

          <div class="form-group">
            <div class="agree-row">
              <input type="checkbox" id="exp-agree2" name="agree_marketing">
              <label for="exp-agree2" style="text-transform:none;color:#8888aa;font-weight:400;letter-spacing:0;">
                <a href="/bbs/content.php?co_id=marketing" target="_blank">마케팅 정보 수신</a>에 동의합니다. (선택)
              </label>
            </div>
          </div>

          <button type="submit" id="exp-submit-btn" class="alpha-btn alpha-btn-primary">
            무료체험 신청하기 →
          </button>

          <div id="exp-alert" class="alpha-alert" role="alert"></div>

          <!-- 212회차: trial.php(185회차가 키운)의 신청 직후 「다음 단계」 안내를
               옮겨 붙인다 — 이 폼은 성공해도 짧은 문장 하나뿐이라, 연락처를
               잘못 적었다는 걸 깨달은 손님이 고칠 방법이 없었다(185회차가
               trial.php에서 잡은 것과 같은 §178 자리 — 있다고 말해 놓고 없는
               채널). 전화번호·네이버 톡톡 값은 trial.php·consult.php와 같은
               실제 값 그대로(지어내지 않음). 이 폼엔 규칙 빌더 연동이 없어
               「방금 만드신 규칙」 줄은 가져오지 않는다(§178, 없는 맥락을
               있다고 안 함). -->
          <div id="exp-next" style="display:none;margin-top:18px;padding:18px 20px;border:1px solid #ffd4dd;
               background:#fff5f7;border-radius:14px" role="status" aria-live="polite">
            <div style="font-size:15px;font-weight:800;color:#1b1f27;margin-bottom:12px">이제 이렇게 진행됩니다</div>
            <ol style="margin:0;padding-left:20px;font-size:13.5px;color:#3b4351;line-height:1.9">
              <li><b>영업일 1일 이내 연락</b> — 남겨 주신 번호로 상담 담당자가 전화드립니다.</li>
              <li><b>상담에서 계정·설치를 안내</b>드립니다. 7일 무료체험은 <b>모의투자</b>로 시작합니다.</li>
            </ol>
            <div style="margin-top:14px;font-size:12.5px;color:#666f7d;line-height:1.7">
              연락처가 잘못되었거나 문의가 있으시면 아래 채널로 알려 주세요.
              <!-- 2026-10-18 토니 지시: 대표번호(1833-2018) 삭제, 네이버 톡톡으로 일원화. -->
              <div style="margin-top:8px">
                💬 <a href="https://talk.naver.com/ct/w4p219" target="_blank" rel="noopener" style="color:#e94560;font-weight:700;text-decoration:none;border-bottom:1px solid #e94560">네이버 톡톡</a>으로 문의해주세요
              </div>
            </div>
          </div>

        </form>

        <div class="trust-row">
          <span class="trust-item">🔒 SSL 암호화</span>
          <span class="trust-item">🛡️ 개인정보 보호</span>
          <span class="trust-item">📞 1영업일 내 연락</span>
        </div>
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

  // 로드 시간 기록
  var loadedEl = document.getElementById('_exp_form_loaded');
  if (loadedEl) loadedEl.value = Math.floor(Date.now() / 1000);

  var API_ENDPOINT = '<?= htmlspecialchars($API_ENDPOINT) ?>/api/v1/trial/register';

  /* ── 전화번호 포맷 ──
     ★192회차: 인라인 사본을 지우고 칸의 `data-phone-format` 표식으로
     `js/alpha-trial.js` 의 `initPhoneFormatters()` 에 맡겼다. 같은 규칙이 또
     갈라지지 않고, 그 한 벌에만 있던 둘을 이 폼도 받는다 —
     ㉩ 값이 안 바뀌면 칸에 다시 넣지 않는다(커서가 끝으로 안 튄다)
     ㉰ `blur` 에서도 고친다(자동완성으로 채워져 `input` 을 못 받는 브라우저가
     있다). ★표식과 인라인은 둘 중 하나만★ */

  // 알림
  var alertEl = document.getElementById('exp-alert');
  function showAlert(type, msg) {
    alertEl.className = 'alpha-alert alpha-alert-'+type+' show';
    alertEl.innerHTML = (type==='success'?'✅ ':'⚠️ ') + msg;
    alertEl.scrollIntoView({behavior:'smooth',block:'nearest'});
  }

  // 212회차: 신청 성공 직후 「다음 단계」 패널을 드러낸다(trial.php의 같은 패턴).
  function showNextSteps() {
    try {
      var box = document.getElementById('exp-next');
      if (!box) return;
      box.style.display = 'block';
      if (box.scrollIntoView) box.scrollIntoView({behavior:'smooth',block:'nearest'});
    } catch (e) { /* 안내 실패가 신청 결과를 뒤집지 않는다 */ }
  }

  // 폼 제출
  var form = document.getElementById('exp-form');
  var btn  = document.getElementById('exp-submit-btn');

  form.addEventListener('submit', function(e){
    e.preventDefault();
    alertEl.className = 'alpha-alert';

    var data = {
      name:       form.querySelector('[name="name"]').value.trim(),
      phone:      form.querySelector('[name="phone"]').value.trim(),
      investment: form.querySelector('[name="investment"]').value,
      broker:     form.querySelector('[name="broker"]').value,
      agree_marketing: form.querySelector('[name="agree_marketing"]').checked,
      type: 'trial',
    };

    if (data.name.length < 2) { showAlert('error','이름을 2자 이상 입력해주세요.'); return; }
    if (!/^010-\d{4}-\d{4}$/.test(data.phone)) { showAlert('error','전화번호 형식이 올바르지 않습니다. (예: 010-1234-5678)'); return; }
    if (!data.investment) { showAlert('error','투자금액을 선택해주세요.'); return; }
    if (!data.broker) { showAlert('error','증권사를 선택해주세요.'); return; }
    if (!form.querySelector('[name="agree_privacy"]').checked) { showAlert('error','개인정보처리방침 동의가 필요합니다.'); return; }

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
       trial.php 와 달리 미리 막는 화면이 없다 — 값이 있으면 그대로 싣는다. */
    var _fl = parseInt((loadedEl && loadedEl.value) || '', 10);
    if (isFinite(_fl) && _fl > 0) data.form_loaded = _fl;

    btn.disabled = true; btn.textContent = '⏳ 신청 중...';

    fetch(API_ENDPOINT, {
      method:  'POST',
      headers: {'Content-Type':'application/json','Accept':'application/json'},
      body:    JSON.stringify(data),
    })
    .then(function(res){ return res.json().then(function(b){ return {ok:res.ok,body:b}; }); })
    .then(function(r){
      btn.disabled = false; btn.textContent = '무료체험 신청하기 →';
      if (r.ok) {
        showAlert('success','무료체험 신청이 완료되었습니다! 담당자가 곧 연락드리겠습니다. 📞');
        showNextSteps();
        form.reset();
      } else {
        showAlert('error', (r.body&&r.body.message)||'서버 오류가 발생했습니다. 다시 시도해주세요.');
      }
    })
    .catch(function(){
      btn.disabled = false; btn.textContent = '무료체험 신청하기 →';
      if (location.hostname==='localhost'||location.hostname==='127.0.0.1') {
        showAlert('success','[DEV] 신청 성공 시뮬레이션 ✅');
        showNextSteps();
        form.reset();
      } else {
        showAlert('error','네트워크 오류가 발생했습니다. 인터넷 연결을 확인해주세요.');
      }
    });
  });
}());
</script>

<!-- 209회차: trial.php(144·203·204·206·207·208회차)의 연동 안내 칸을 이 폼에도
     붙인다 — 같은 백엔드 레지스트리·같은 옵션 값을 쓰는 폼이라 표를 그대로
     복사해 옮긴다(사본이 갈라지지 않게 trial.php와 100% 같은 내용, 실측 근거는
     trial.php의 회차별 주석 참고). 이 파일은 trial.php와 달리 실계좌 연동
     대조 로직 자체가 없었다(203회차 기록) — 처음 붙이는 것. -->
<script>
(function () {
  var sel = document.getElementById('exp-broker');
  var note = document.getElementById('exp-broker-note');
  if (!sel || !note) return;

  var SUPPORTED_ALIAS = {
    /* Q-122(2026-10-27): trial.php와 같은 이유로 miraeasset·samsung·nh·daishin
       네 키를 제거했다(백엔드 `STOCK_NO_ENDPOINT` — 계좌 생성 자체가 400으로
       막힌 네 증권사, 근거는 trial.php 주석 참고). */
    koreainvest: ['한국투자증권'],
    kiwoom: ['키움증권'],
    db: ['DB증권'], ls: ['LS증권'], toss: ['토스증권'],
    upbit: ['업비트'], bithumb: ['빗썸'], coinone: ['코인원'],
    binance: ['바이낸스(현물)', '바이낸스'], coinbase: ['코인베이스'],
    okx: ['OKX(현물)', 'OKX'], bybit: ['바이빗(현물)', '바이빗'],
    kraken: ['크라켄'], kucoin: ['쿠코인'],
    tapbit: ['탭비트'],
    alpaca: ['Alpaca'], kis_us: ['한국투자증권(해외주식)']
  };

  var GUIDE_URL = {
    koreainvest: 'https://apiportal.koreainvestment.com/',
    kiwoom: 'https://openapi.kiwoom.com/',
    db: 'https://openapi.dbsec.co.kr/about-openapi',
    ls: 'https://openapi.ls-sec.co.kr/',
    kis_us: 'https://apiportal.koreainvestment.com/',
    alpaca: 'https://alpaca.markets/',
    upbit: 'https://upbit.com/mypage/open_api_management',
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
      renderNote();
    })
    .catch(function () { /* 조용히 실패 — 잘못된 안내보다 안내 없음이 낫다(§178) */ });

  function renderNote() {
    var v = sel.value;
    if (!v || v === 'other' || !allNames) { note.style.display = 'none'; return; }
    var aliases = SUPPORTED_ALIAS[v];
    var known = !!aliases && aliases.some(function (a) { return allNames.indexOf(a) !== -1; });
    if (known) {
      var guide = GUIDE_URL[v];
      if (!guide) { note.style.display = 'none'; return; }
      var host = guide.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
      note.innerHTML = '연동되는 곳입니다 — 이 거래소·증권사 API 키는 ' +
        '<a href="' + guide + '" target="_blank" rel="noopener" style="color:inherit;font-weight:700;text-decoration:underline">' +
        host + '</a>에서 발급받으실 수 있습니다.';
      note.style.display = 'block';
      return;
    }
    var brokerLabel = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].textContent : '';
    note.innerHTML = '이 거래소·증권사는 아직 실계좌 연동 목록에 없습니다 — 모의투자로 먼저 시작하실 수 있고, 연동 여부는 ' +
      '<a href="/consult.php?cat=broker&ask=' + encodeURIComponent(brokerLabel) + '" style="color:inherit;font-weight:700;text-decoration:underline">상담으로 다시 확인</a>해 드립니다.';
    note.style.display = 'block';
  }

  sel.addEventListener('change', renderNote);
}());
</script>

<?php include_once __DIR__ . '/../inc/footer.php'; ?>
