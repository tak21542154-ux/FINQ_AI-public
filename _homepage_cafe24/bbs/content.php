<?php
/**
 * bbs/content.php — 약관/정책 페이지
 * co_id: privacy | marketing | provide
 * 그누보드5 bbs/content.php 대체 (standalone)
 */
$co_id = preg_replace('/[^a-z_]/', '', strtolower($_GET['co_id'] ?? ''));

$contents = [

  // ── 개인정보처리방침 ──────────────────────────────────────────────────────
  'privacy' => [
    'title' => '개인정보처리방침',
    'body'  => <<<HTML
<p>
  한국AI투자센터(이하 "회사")는 정보통신망 이용촉진 및 정보보호 등에 관한 법률,
  개인정보 보호법 등 관련 법령에 따라 이용자의 개인정보를 보호하고 이와 관련한 고충을
  신속하고 원활하게 처리할 수 있도록 다음과 같이 개인정보처리방침을 수립·공개합니다.
</p>

<h3>제1조 (수집하는 개인정보 항목 및 수집방법)</h3>
<p>회사는 서비스 제공을 위해 아래와 같은 개인정보를 수집합니다.</p>
<ul>
  <li><strong>필수 항목:</strong> 이름, 휴대전화번호</li>
  <li><strong>선택 항목:</strong> 이용 중인 증권사, 총 투자금액</li>
  <li><strong>자동 수집:</strong> 접속 IP, 쿠키, 접속 로그, 브라우저 정보</li>
</ul>
<p>수집방법: 홈페이지 신청폼, 유선 상담, 카카오톡 채널</p>

<h3>제2조 (개인정보의 수집 및 이용목적)</h3>
<ul>
  <li>서비스 제공 및 무료체험 신청 처리</li>
  <li>회원 관리 및 본인 확인</li>
  <li>고객 상담 및 불만 처리</li>
  <li>신규 서비스 안내 및 마케팅 (별도 동의 시)</li>
</ul>

<h3>제3조 (개인정보의 보유 및 이용기간)</h3>
<p>
  원칙적으로 개인정보 수집 및 이용 목적이 달성된 후에는 해당 정보를 지체 없이 파기합니다.
  단, 관계 법령의 규정에 의하여 다음과 같이 일정 기간 보유할 수 있습니다.
</p>
<ul>
  <li>계약 또는 청약철회에 관한 기록: 5년</li>
  <li>소비자 불만 또는 분쟁처리에 관한 기록: 3년</li>
  <li>통신비밀보호법에 따른 통신사실 확인자료: 3개월</li>
</ul>

<h3>제4조 (개인정보의 제3자 제공)</h3>
<p>
  회사는 이용자의 개인정보를 원칙적으로 외부에 제공하지 않습니다.
  다만, 이용자가 사전에 동의한 경우 또는 법령에 의해 요구되는 경우는 예외로 합니다.
</p>

<h3>제5조 (개인정보의 파기절차 및 방법)</h3>
<p>
  회사는 개인정보 보유기간이 경과하거나 처리목적 달성 후, 해당 개인정보를
  지체 없이 파기합니다. 전자적 파일 형태는 복구 불가능한 방법으로 삭제하고,
  출력물 등은 분쇄하거나 소각합니다.
</p>

<h3>제6조 (이용자의 권리·의무 및 행사방법)</h3>
<p>
  이용자는 언제든지 자신의 개인정보 열람, 정정, 삭제, 처리정지를 요구할 수 있습니다.
  개인정보 관련 요청은 아래 개인정보보호 담당자에게 연락해 주시기 바랍니다.
</p>

<h3>제7조 (개인정보보호 담당자)</h3>
<ul>
  <li>담당자: 개인정보보호팀</li>
  <li>이메일: privacy@alphasystem.ai</li>
  <li>전화: 대표번호 참고</li>
</ul>

<p style="margin-top:24px;color:#8888aa;font-size:.85rem;">
  이 방침은 <?= date('Y') ?>년 1월 1일부터 시행됩니다.
</p>
HTML,
  ],

  // ── 마케팅 수신 동의 ─────────────────────────────────────────────────────
  'marketing' => [
    'title' => '마케팅 정보 수신 동의',
    'body'  => <<<HTML
<p>
  한국AI투자센터는 아래와 같이 이용자에게 마케팅 정보를 제공하기 위해 개인정보를 수집·이용합니다.
  동의는 선택 사항이며, 동의를 거부하시더라도 서비스 이용에 제한이 없습니다.
</p>

<h3>1. 수집 및 이용 목적</h3>
<ul>
  <li>신규 서비스, 이벤트, 프로모션 안내</li>
  <li>맞춤형 투자 정보 및 알파 업데이트 소식 전달</li>
  <li>설문조사 참여 요청</li>
</ul>

<h3>2. 수집 항목</h3>
<ul>
  <li>이름, 휴대전화번호, 이메일 (선택)</li>
</ul>

<h3>3. 보유 및 이용기간</h3>
<p>동의 철회 시까지 또는 회원 탈퇴 시까지</p>

<h3>4. 발송 채널</h3>
<ul>
  <li>SMS / MMS (문자메시지)</li>
  <li>카카오톡 채널 메시지</li>
  <li>이메일 (입력 시)</li>
</ul>

<h3>5. 동의 철회 방법</h3>
<p>
  수신하는 메시지 하단의 수신거부 링크 클릭 또는<br>
  1:1 상담 신청 페이지를 통해 수신 거부를 요청할 수 있습니다.
</p>

<p style="margin-top:24px;color:#8888aa;font-size:.85rem;">
  동의 시 위와 같은 마케팅 정보 발송에 동의하는 것으로 간주됩니다.
</p>
HTML,
  ],

  // ── 제3자 제공 동의 ──────────────────────────────────────────────────────
  'provide' => [
    'title' => '개인정보 제3자 제공 동의',
    'body'  => <<<HTML
<p>
  한국AI투자센터(이하 "회사")는 아래와 같이 개인정보를 제3자에게 제공합니다.
  동의를 거부하실 수 있으나, 거부 시 관련 서비스 이용이 제한될 수 있습니다.
</p>

<table style="width:100%;border-collapse:collapse;margin:20px 0;font-size:.88rem;">
  <thead>
    <tr style="background:rgba(255,255,255,.05);">
      <th style="padding:12px;border:1px solid rgba(255,255,255,.1);text-align:left;">제공받는 자</th>
      <th style="padding:12px;border:1px solid rgba(255,255,255,.1);text-align:left;">제공 목적</th>
      <th style="padding:12px;border:1px solid rgba(255,255,255,.1);text-align:left;">제공 항목</th>
      <th style="padding:12px;border:1px solid rgba(255,255,255,.1);text-align:left;">보유기간</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td style="padding:12px;border:1px solid rgba(255,255,255,.1);color:#a0a0c0;">연계 증권사</td>
      <td style="padding:12px;border:1px solid rgba(255,255,255,.1);color:#a0a0c0;">시스템 트레이딩 서비스 연동</td>
      <td style="padding:12px;border:1px solid rgba(255,255,255,.1);color:#a0a0c0;">이름, 전화번호, 증권사 정보</td>
      <td style="padding:12px;border:1px solid rgba(255,255,255,.1);color:#a0a0c0;">서비스 이용 종료 시까지</td>
    </tr>
    <tr>
      <td style="padding:12px;border:1px solid rgba(255,255,255,.1);color:#a0a0c0;">알림 발송 대행사</td>
      <td style="padding:12px;border:1px solid rgba(255,255,255,.1);color:#a0a0c0;">문자·알림 서비스 제공</td>
      <td style="padding:12px;border:1px solid rgba(255,255,255,.1);color:#a0a0c0;">이름, 전화번호</td>
      <td style="padding:12px;border:1px solid rgba(255,255,255,.1);color:#a0a0c0;">발송 후 즉시 파기</td>
    </tr>
  </tbody>
</table>

<p style="color:#a0a0c0;font-size:.88rem;line-height:1.7;">
  ※ 이용자는 본 동의를 거부할 수 있으며, 거부 시 증권사 연동 및 알림 서비스 이용이 제한될 수 있습니다.<br>
  ※ 법령에 의해 필요한 경우 이용자 동의 없이 개인정보가 제공될 수 있습니다.
</p>

<p style="margin-top:24px;color:#8888aa;font-size:.85rem;">
  이 동의 사항은 <?= date('Y') ?>년 1월 1일부터 적용됩니다.
</p>
HTML,
  ],
];

// 없는 페이지 처리
if (!isset($contents[$co_id])) {
    http_response_code(404);
    $co_id = 'privacy'; // fallback
}

$page_title = $contents[$co_id]['title'];
$meta_desc  = $contents[$co_id]['title'] . ' — 한국AI투자센터 알파시스템';
include_once __DIR__ . '/../inc/header.php';
?>

<style>
.policy-page {
  max-width: 800px;
  margin: 0 auto;
  padding: 60px 20px;
}

.policy-header {
  margin-bottom: 40px;
  border-bottom: 1px solid rgba(255,255,255,.08);
  padding-bottom: 24px;
}

.policy-header h1 {
  font-size: 2rem;
  font-weight: 800;
  letter-spacing: -0.02em;
  margin-bottom: 8px;
}

.policy-header .updated {
  font-size: .82rem;
  color: #8888aa;
}

.policy-tabs {
  display: flex;
  gap: 8px;
  margin-bottom: 32px;
  flex-wrap: wrap;
}

.policy-tab {
  padding: 8px 18px;
  border-radius: 6px;
  font-size: .85rem;
  font-weight: 600;
  text-decoration: none;
  border: 1px solid rgba(255,255,255,.12);
  color: #8888aa;
  transition: all .2s;
}

.policy-tab:hover { color: #e8e8f0; border-color: rgba(255,255,255,.25); }
.policy-tab.active {
  background: rgba(233,69,96,.15);
  border-color: rgba(233,69,96,.4);
  color: #e94560;
}

.policy-body {
  line-height: 1.8;
  color: #c0c0d8;
  font-size: .93rem;
}

.policy-body h3 {
  font-size: 1.05rem;
  font-weight: 700;
  color: #e8e8f0;
  margin: 28px 0 10px;
}

.policy-body ul {
  margin: 0 0 14px 20px;
}

.policy-body li {
  margin-bottom: 6px;
}

.policy-body p { margin-bottom: 14px; }
</style>

<div class="policy-page">

  <!-- 탭 네비게이션 -->
  <div class="policy-tabs">
    <a href="/bbs/content.php?co_id=privacy"   class="policy-tab <?= $co_id==='privacy'?'active':'' ?>">개인정보처리방침</a>
    <a href="/bbs/content.php?co_id=marketing" class="policy-tab <?= $co_id==='marketing'?'active':'' ?>">마케팅 수신 동의</a>
    <a href="/bbs/content.php?co_id=provide"   class="policy-tab <?= $co_id==='provide'?'active':'' ?>">제3자 제공 동의</a>
  </div>

  <div class="policy-header">
    <h1><?= htmlspecialchars($contents[$co_id]['title']) ?></h1>
    <div class="updated">최종 업데이트: <?= date('Y') ?>년 1월 1일</div>
  </div>

  <div class="policy-body">
    <?= $contents[$co_id]['body'] ?>
  </div>

  <div style="margin-top:40px;padding-top:24px;border-top:1px solid rgba(255,255,255,.08);text-align:center;">
    <a href="/" class="btn btn-secondary" style="display:inline-flex;">← 홈으로 돌아가기</a>
  </div>

</div>

<?php include_once __DIR__ . '/../inc/footer.php'; ?>
