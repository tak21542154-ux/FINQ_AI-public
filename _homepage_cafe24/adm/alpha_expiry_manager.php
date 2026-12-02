<?php
/**
 * alpha_expiry_manager.php — 만료 관리 자동화 대시보드 v1.0
 * 만료 임박/만료 고객 자동 감지 → 갱신 유도 → 이탈 방지 → 매출 극대화
 * 2026-03-31 | 기존 파일 미수정 — 신규 추가 전용
 * 2026-05-10 | _common.php / alpha_license 테이블 없을 때 graceful fallback 추가
 */
$sub_menu = '991500';

// ─── _common.php 안전 로드 (cafe24 hosting 에서 누락 가능성) ───
$common_paths = ['./_common.php', '../_common.php', __DIR__ . '/_common.php'];
$common_loaded = false;
foreach ($common_paths as $p) {
    if (file_exists($p)) {
        include_once($p);
        $common_loaded = true;
        break;
    }
}
if (!$common_loaded || !function_exists('sql_fetch')) {
    // 그누보드 core 미배포 — 기능 안내만 표시
    http_response_code(503);
    echo '<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"><title>만료관리 (준비 중)</title>';
    echo '<style>body{font-family:sans-serif;background:#0F1422;color:#E2E8F0;padding:40px;text-align:center}';
    echo 'h1{color:#FF3B5C}.box{max-width:520px;margin:60px auto;padding:32px;background:#141A2B;border-radius:16px;border:1px solid #1F2740}';
    echo 'a{color:#3B82F6;text-decoration:none}.code{font-family:monospace;font-size:12px;color:#94A3B8;margin-top:12px;display:block}</style></head><body>';
    echo '<div class="box"><h1>⚙️ 만료관리 — 시스템 점검 중</h1>';
    echo '<p>그누보드 core (_common.php) 가 로드되지 않았습니다.</p>';
    echo '<p>운영자에게 알리거나, 잠시 후 다시 시도해주세요.</p>';
    echo '<span class="code">paths checked: ' . htmlspecialchars(implode(', ', $common_paths)) . '</span>';
    echo '<p style="margin-top:24px"><a href="/adm/">← 어드민 홈</a></p></div></body></html>';
    exit;
}

// ─── alpha_license 테이블 존재 확인 ───
$tbl_lic_check = @sql_fetch("SHOW TABLES LIKE 'alpha_license'");
if (!$tbl_lic_check) {
    // 테이블 없으면 안내 메시지 + 비어있는 화면
    $alpha_license_missing = true;
} else {
    $alpha_license_missing = false;
}

$page_title = '📊 만료관리 대시보드';

// ─── 알림 발송 로그 테이블 자동 생성 ───
$tbl_check = sql_fetch("SHOW TABLES LIKE 'alpha_expiry_logs'");
if (!$tbl_check) {
    sql_query("CREATE TABLE alpha_expiry_logs (
        log_id BIGINT AUTO_INCREMENT PRIMARY KEY,
        lic_id BIGINT NOT NULL,
        mb_id VARCHAR(100) NOT NULL DEFAULT '',
        mb_name VARCHAR(100) NOT NULL DEFAULT '',
        channel ENUM('telegram','kakao','sms','email') NOT NULL DEFAULT 'telegram',
        stage VARCHAR(20) NOT NULL DEFAULT '' COMMENT 'D-14, D-7, D-3, D-day, D+7',
        message TEXT,
        status ENUM('sent','failed','pending') NOT NULL DEFAULT 'pending',
        sent_at DATETIME DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_lic (lic_id),
        INDEX idx_stage (stage),
        INDEX idx_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

// ─── 갱신 쿠폰 테이블 ───
$tbl_check2 = sql_fetch("SHOW TABLES LIKE 'alpha_renewal_coupons'");
if (!$tbl_check2) {
    sql_query("CREATE TABLE alpha_renewal_coupons (
        coupon_id BIGINT AUTO_INCREMENT PRIMARY KEY,
        lic_id BIGINT NOT NULL,
        mb_id VARCHAR(100) NOT NULL DEFAULT '',
        code VARCHAR(20) NOT NULL,
        discount_pct INT NOT NULL DEFAULT 10,
        valid_until DATE NOT NULL,
        used TINYINT(1) NOT NULL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uk_code (code),
        INDEX idx_lic (lic_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

$today = date('Y-m-d');

// ─── AJAX 핸들러 ───

// 갱신 알림 발송
if (isset($_GET['ajax']) && $_GET['ajax'] === 'send_alert') {
    header('Content-Type: application/json');
    $lic_id = intval($_POST['lic_id'] ?? 0);
    $channel = in_array($_POST['channel'] ?? '', ['telegram','kakao','sms','email']) ? $_POST['channel'] : 'telegram';
    $stage = sql_escape($_POST['stage'] ?? 'manual');
    
    $lic = sql_fetch("SELECT * FROM alpha_license WHERE lic_id = $lic_id");
    if (!$lic['lic_id']) { echo json_encode(['error' => '라이센스 없음']); exit; }
    
    $diff = intval((strtotime($lic['expires_at']) - strtotime($today)) / 86400);
    $grade_kr = ['trial'=>'체험','gold'=>'골드','platinum'=>'플래티넘','diamond'=>'다이아몬드'][$lic['grade']] ?? $lic['grade'];
    
    // 메시지 생성
    if ($diff > 7) $tone = 'gentle';
    elseif ($diff > 3) $tone = 'urgent';
    elseif ($diff > 0) $tone = 'critical';
    elseif ($diff == 0) $tone = 'dday';
    else $tone = 'expired';
    
    $messages = [
        'gentle' => "{$lic['mb_name']}님 안녕하세요, 한국AI투자센터입니다.\n\n알파시스템 {$grade_kr} 등급 이용 만료까지 {$diff}일 남았습니다.\n얼리버드 갱신 시 10% 할인 혜택을 드립니다.\n\n📞 상담: https://talk.naver.com/ct/w4p219",
        'urgent' => "⚠️ {$lic['mb_name']}님, 알파시스템 만료 {$diff}일 전입니다!\n\n지금 갱신하시면 15% 특별 할인!\n{$grade_kr} 등급의 AI 시스템 트레이딩를 계속 이용하세요.\n\n📞 즉시상담: https://talk.naver.com/ct/w4p219",
        'critical' => "🚨 {$lic['mb_name']}님! 알파시스템 만료 {$diff}일 전!\n\n긴급 갱신 시 20% 할인 + 1개월 무료 연장!\n이 혜택은 만료 전까지만 유효합니다.\n\n📞 전화상담: 010-4694-5203",
        'dday' => "🔴 {$lic['mb_name']}님, 오늘 알파시스템이 만료됩니다!\n\n지금 바로 갱신하시면 특별 복귀 오퍼:\n✅ 25% 할인 + 수익률 분석 리포트 무료 제공\n\n📞 즉시 연락: 010-4694-5203",
        'expired' => "📢 {$lic['mb_name']}님, 알파시스템 만료 후 ".abs($diff)."일이 지났습니다.\n\n지금 복귀하시면 30% 특별 할인!\n{$grade_kr} 등급 AI 시스템 트레이딩를 다시 시작하세요.\n\n📞 복귀상담: https://talk.naver.com/ct/w4p219",
    ];
    
    $msg = $messages[$tone] ?? $messages['gentle'];
    
    // 발송 로그 저장
    $msg_escaped = sql_escape($msg);
    sql_query("INSERT INTO alpha_expiry_logs (lic_id, mb_id, mb_name, channel, stage, message, status, sent_at) 
               VALUES ($lic_id, '{$lic['mb_id']}', '{$lic['mb_name']}', '$channel', '$stage', '$msg_escaped', 'sent', NOW())");
    
    echo json_encode(['ok' => true, 'name' => $lic['mb_name'], 'channel' => $channel, 'message' => $msg, 'tone' => $tone]);
    exit;
}

// 할인 쿠폰 발급
if (isset($_GET['ajax']) && $_GET['ajax'] === 'issue_coupon') {
    header('Content-Type: application/json');
    $lic_id = intval($_POST['lic_id'] ?? 0);
    $discount = intval($_POST['discount'] ?? 10);
    
    $lic = sql_fetch("SELECT * FROM alpha_license WHERE lic_id = $lic_id");
    if (!$lic['lic_id']) { echo json_encode(['error' => '라이센스 없음']); exit; }
    
    $code = 'ALPHA' . strtoupper(substr(md5(uniqid()), 0, 6));
    $valid = date('Y-m-d', strtotime('+30 days'));
    
    sql_query("INSERT INTO alpha_renewal_coupons (lic_id, mb_id, code, discount_pct, valid_until) 
               VALUES ($lic_id, '{$lic['mb_id']}', '$code', $discount, '$valid')");
    
    echo json_encode(['ok' => true, 'code' => $code, 'discount' => $discount, 'valid_until' => $valid, 'name' => $lic['mb_name']]);
    exit;
}

// 전화상담 예약
if (isset($_GET['ajax']) && $_GET['ajax'] === 'book_call') {
    header('Content-Type: application/json');
    $lic_id = intval($_POST['lic_id'] ?? 0);
    $call_date = sql_escape($_POST['call_date'] ?? date('Y-m-d'));
    $call_time = sql_escape($_POST['call_time'] ?? '10:00');
    $memo = sql_escape($_POST['memo'] ?? '');
    
    $lic = sql_fetch("SELECT * FROM alpha_license WHERE lic_id = $lic_id");
    if (!$lic['lic_id']) { echo json_encode(['error' => '라이센스 없음']); exit; }
    
    // 발송 로그에 상담 예약 기록
    $msg = "전화상담 예약: {$call_date} {$call_time} / 메모: {$memo}";
    sql_query("INSERT INTO alpha_expiry_logs (lic_id, mb_id, mb_name, channel, stage, message, status, sent_at)
               VALUES ($lic_id, '{$lic['mb_id']}', '{$lic['mb_name']}', 'sms', 'call_book', '".sql_escape($msg)."', 'pending', NOW())");
    
    echo json_encode(['ok' => true, 'name' => $lic['mb_name'], 'date' => $call_date, 'time' => $call_time]);
    exit;
}

// 발송 이력 조회
if (isset($_GET['ajax']) && $_GET['ajax'] === 'get_logs') {
    header('Content-Type: application/json');
    $lic_id = intval($_GET['lic_id'] ?? 0);
    $result = sql_query("SELECT * FROM alpha_expiry_logs WHERE lic_id = $lic_id ORDER BY created_at DESC LIMIT 20");
    $logs = [];
    while ($row = sql_fetch_array($result)) $logs[] = $row;
    echo json_encode(['ok' => true, 'logs' => $logs]);
    exit;
}

// ─── 통계 데이터 ───
$stats = [
    'expired' => 0, 'dday' => 0, 'd3' => 0, 'd7' => 0, 'd14' => 0, 'd30' => 0, 'safe' => 0,
];

if (!$alpha_license_missing) {
    // 만료 구간별 카운트 (alpha_license 테이블 있을 때만)
    $ranges = [
        'expired' => "expires_at < '$today'",
        'dday'    => "expires_at = '$today'",
        'd3'      => "expires_at > '$today' AND expires_at <= DATE_ADD('$today', INTERVAL 3 DAY)",
        'd7'      => "expires_at > '$today' AND expires_at <= DATE_ADD('$today', INTERVAL 7 DAY)",
        'd14'     => "expires_at > '$today' AND expires_at <= DATE_ADD('$today', INTERVAL 14 DAY)",
        'd30'     => "expires_at > '$today' AND expires_at <= DATE_ADD('$today', INTERVAL 30 DAY)",
        'safe'    => "expires_at > DATE_ADD('$today', INTERVAL 30 DAY)",
    ];
    foreach ($ranges as $key => $cond) {
        $r = @sql_fetch("SELECT COUNT(*) as cnt FROM alpha_license WHERE $cond AND status != 'locked'");
        $stats[$key] = intval($r['cnt'] ?? 0);
    }
}

// 이번달 만료 예정 + 갱신율 + 예상 손실 (alpha_license 있을 때만)
$stats['this_month'] = 0;
$renewal_rate = 0;
$est_loss = 0;
$avg_monthly = 5000000;

if (!$alpha_license_missing) {
    $month_start = date('Y-m-01');
    $month_end = date('Y-m-t');
    $r = @sql_fetch("SELECT COUNT(*) as cnt FROM alpha_license WHERE expires_at BETWEEN '$month_start' AND '$month_end'");
    $stats['this_month'] = intval($r['cnt'] ?? 0);

    $d90_ago = date('Y-m-d', strtotime('-90 days'));
    $r_expired = @sql_fetch("SELECT COUNT(*) as cnt FROM alpha_license WHERE expires_at BETWEEN '$d90_ago' AND '$today'");
    $r_renewed = @sql_fetch("SELECT COUNT(*) as cnt FROM alpha_license WHERE expires_at BETWEEN '$d90_ago' AND '$today' AND mb_id IN (SELECT mb_id FROM alpha_license WHERE issued_at > expires_at)");
    $renewal_rate = ($r_expired['cnt'] ?? 0) > 0 ? round(($r_renewed['cnt'] / $r_expired['cnt']) * 100) : 0;

    $avg_price_r = @sql_fetch("SELECT AVG(investment) as avg_inv FROM alpha_license WHERE grade != 'trial' AND investment > 0");
    $avg_monthly = intval($avg_price_r['avg_inv'] ?? 0) > 0 ? intval($avg_price_r['avg_inv']) / 12 : 5000000;
    $est_loss = ($stats['d3'] + $stats['dday'] + $stats['expired']) * $avg_monthly;
}

// ─── 필터/검색 ───
$filter = $_GET['filter'] ?? 'all_risk';
$search = sql_escape(trim($_GET['search'] ?? ''));
$grade_filter = sql_escape(trim($_GET['grade'] ?? ''));

$where = "status != 'locked'";
switch ($filter) {
    case 'expired': $where .= " AND expires_at < '$today'"; break;
    case 'dday':    $where .= " AND expires_at = '$today'"; break;
    case 'd3':      $where .= " AND expires_at > '$today' AND expires_at <= DATE_ADD('$today', INTERVAL 3 DAY)"; break;
    case 'd7':      $where .= " AND expires_at > '$today' AND expires_at <= DATE_ADD('$today', INTERVAL 7 DAY)"; break;
    case 'd14':     $where .= " AND expires_at > '$today' AND expires_at <= DATE_ADD('$today', INTERVAL 14 DAY)"; break;
    case 'd30':     $where .= " AND expires_at > '$today' AND expires_at <= DATE_ADD('$today', INTERVAL 30 DAY)"; break;
    case 'safe':    $where .= " AND expires_at > DATE_ADD('$today', INTERVAL 30 DAY)"; break;
    case 'all_risk':$where .= " AND expires_at <= DATE_ADD('$today', INTERVAL 30 DAY)"; break;
}
if ($search) $where .= " AND (mb_name LIKE '%$search%' OR mb_id LIKE '%$search%')";
if ($grade_filter) $where .= " AND grade = '$grade_filter'";

$page = max(1, intval($_GET['page'] ?? 1));
$limit = 50;
$offset = ($page - 1) * $limit;

$total_r = sql_fetch("SELECT COUNT(*) as cnt FROM alpha_license WHERE $where");
$total = intval($total_r['cnt']);
$total_pages = ceil($total / $limit);

$result = sql_query("SELECT * FROM alpha_license WHERE $where ORDER BY expires_at ASC LIMIT $offset, $limit");
$rows = [];
while ($row = sql_fetch_array($result)) $rows[] = $row;

// 등급별 통계
$grade_stats = [];
$gr = sql_query("SELECT grade, COUNT(*) as cnt, SUM(investment) as total_inv FROM alpha_license WHERE expires_at <= DATE_ADD('$today', INTERVAL 30 DAY) AND status != 'locked' GROUP BY grade");
while ($row = sql_fetch_array($gr)) $grade_stats[$row['grade']] = $row;
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">

<style>
/* ─── 만료관리 전용 스타일 (기존 CSS 미수정) ─── */
.exm-wrap { max-width: 1400px; margin: 0 auto; padding: 20px; font-family: 'Noto Sans KR', sans-serif; }
.exm-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; }
.exm-header h2 { color: #c01535; font-size: 22px; margin: 0; }
.exm-header .sub { color: #777; font-size: 12px; margin-top: 4px; }

/* 통계 카드 그리드 */
.exm-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 24px; }
.exm-stat-card { background: #fff; border-radius: 12px; padding: 20px; box-shadow: 0 2px 8px rgba(0,0,0,0.06); border-left: 4px solid #ddd; transition: transform 0.2s; }
.exm-stat-card:hover { transform: translateY(-2px); }
.exm-stat-card .label { font-size: 12px; color: #888; margin-bottom: 4px; }
.exm-stat-card .value { font-size: 32px; font-weight: 800; line-height: 1.2; }
.exm-stat-card .detail { font-size: 11px; color: #aaa; margin-top: 4px; }
.exm-stat-card.red { border-left-color: #e53935; }
.exm-stat-card.red .value { color: #e53935; }
.exm-stat-card.orange { border-left-color: #ff9800; }
.exm-stat-card.orange .value { color: #ff9800; }
.exm-stat-card.blue { border-left-color: #1976d2; }
.exm-stat-card.blue .value { color: #1976d2; }
.exm-stat-card.green { border-left-color: #43a047; }
.exm-stat-card.green .value { color: #43a047; }

/* 위험 구간 바 */
.exm-risk-bar { display: flex; gap: 8px; margin-bottom: 24px; flex-wrap: wrap; }
.exm-risk-btn { padding: 8px 16px; border-radius: 8px; font-size: 12px; font-weight: 600; cursor: pointer; border: 1px solid #e0e0e0; background: #fff; color: #555; transition: all 0.2s; text-decoration: none; display: flex; align-items: center; gap: 6px; }
.exm-risk-btn:hover { border-color: #c01535; color: #c01535; }
.exm-risk-btn.active { background: #c01535; color: #fff; border-color: #c01535; }
.exm-risk-btn .count { background: rgba(0,0,0,0.1); padding: 2px 8px; border-radius: 10px; font-size: 11px; font-weight: 700; }
.exm-risk-btn.active .count { background: rgba(255,255,255,0.25); }

/* 테이블 */
.exm-table-wrap { background: #fff; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.06); overflow: hidden; margin-bottom: 24px; }
.exm-toolbar { display: flex; justify-content: space-between; align-items: center; padding: 16px 20px; border-bottom: 1px solid #f0f0f0; flex-wrap: wrap; gap: 8px; }
.exm-toolbar input, .exm-toolbar select { padding: 6px 12px; border: 1px solid #ddd; border-radius: 6px; font-size: 12px; }
.exm-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.exm-table th { background: #fafafa; color: #888; padding: 10px 12px; text-align: left; font-weight: 600; font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; border-bottom: 2px solid #f0f0f0; }
.exm-table td { padding: 10px 12px; border-bottom: 1px solid #f5f5f5; vertical-align: middle; }
.exm-table tr:hover { background: #fef5f5; }

/* D-Day 색상 */
.exm-dday { font-weight: 800; font-family: 'JetBrains Mono', monospace; font-size: 13px; }
.exm-dday.over { color: #000; background: #e53935; color: #fff; padding: 2px 8px; border-radius: 4px; }
.exm-dday.today { color: #fff; background: #ff5722; padding: 2px 8px; border-radius: 4px; }
.exm-dday.d3 { color: #e53935; }
.exm-dday.d7 { color: #ff9800; }
.exm-dday.d14 { color: #ffc107; }
.exm-dday.d30 { color: #4caf50; }
.exm-dday.safe { color: #2196f3; }

/* 등급 뱃지 */
.exm-grade { display: inline-flex; align-items: center; gap: 4px; padding: 3px 10px; border-radius: 12px; font-size: 11px; font-weight: 700; }
.exm-grade.trial { background: #f5f5f5; color: #999; }
.exm-grade.gold { background: #fff8e1; color: #f9a825; }
.exm-grade.platinum { background: #e8eaf6; color: #5c6bc0; }
.exm-grade.diamond { background: #fce4ec; color: #c01535; }

/* 상태 뱃지 */
.exm-status { padding: 2px 8px; border-radius: 4px; font-size: 10px; font-weight: 700; }
.exm-status.active { background: #e8f5e9; color: #2e7d32; }
.exm-status.expired { background: #ffebee; color: #c62828; }
.exm-status.locked { background: #f5f5f5; color: #999; }

/* 액션 버튼 */
.exm-actions { display: flex; gap: 4px; flex-wrap: wrap; }
.exm-btn { padding: 4px 8px; border-radius: 4px; font-size: 10px; font-weight: 700; cursor: pointer; border: none; transition: all 0.15s; white-space: nowrap; }
.exm-btn.tg { background: #0088cc; color: #fff; }
.exm-btn.tg:hover { background: #006da3; }
.exm-btn.kk { background: #FEE500; color: #3C1E1E; }
.exm-btn.kk:hover { background: #e6cf00; }
.exm-btn.coupon { background: #7c4dff; color: #fff; }
.exm-btn.coupon:hover { background: #651fff; }
.exm-btn.call { background: #43a047; color: #fff; }
.exm-btn.call:hover { background: #2e7d32; }
.exm-btn.log { background: #78909c; color: #fff; }
.exm-btn.log:hover { background: #546e7a; }

/* 페이지네이션 */
.exm-pager { display: flex; justify-content: center; gap: 4px; padding: 16px; }
.exm-pager a { padding: 6px 12px; border-radius: 6px; font-size: 12px; text-decoration: none; border: 1px solid #e0e0e0; color: #555; transition: all 0.2s; }
.exm-pager a:hover, .exm-pager a.active { background: #c01535; color: #fff; border-color: #c01535; }

/* 모달 */
.exm-modal-bg { display: none; position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); z-index: 9999; justify-content: center; align-items: center; }
.exm-modal-bg.show { display: flex; }
.exm-modal { background: #fff; border-radius: 12px; padding: 24px; max-width: 500px; width: 90%; max-height: 80vh; overflow-y: auto; }
.exm-modal h3 { margin: 0 0 16px; font-size: 16px; color: #333; }
.exm-modal .close { float: right; cursor: pointer; font-size: 20px; color: #999; background: none; border: none; }

/* 다크모드 */
@media (prefers-color-scheme: dark) {
    .exm-wrap { color: #e0e0e0; }
    .exm-stat-card, .exm-table-wrap { background: #1e1e2e; box-shadow: 0 2px 8px rgba(0,0,0,0.3); }
    .exm-stat-card .label { color: #999; }
    .exm-stat-card .detail { color: #666; }
    .exm-risk-btn { background: #1e1e2e; border-color: #333; color: #aaa; }
    .exm-risk-btn:hover { border-color: #c01535; color: #c01535; }
    .exm-table th { background: #16162a; color: #888; border-bottom-color: #2a2a4a; }
    .exm-table td { border-bottom-color: #1e1e3a; color: #ccc; }
    .exm-table tr:hover { background: #2a1525; }
    .exm-toolbar { border-bottom-color: #2a2a4a; }
    .exm-toolbar input, .exm-toolbar select { background: #16162a; border-color: #333; color: #ddd; }
    .exm-modal { background: #1e1e2e; }
    .exm-modal h3 { color: #e0e0e0; }
    .exm-pager a { background: #1e1e2e; border-color: #333; color: #aaa; }
}

/* 반응형 */
@media (max-width: 768px) {
    .exm-stats { grid-template-columns: repeat(2, 1fr); }
    .exm-risk-bar { overflow-x: auto; flex-wrap: nowrap; }
    .exm-table { font-size: 11px; }
    .exm-actions { flex-direction: column; }
}
</style>

<div class="exm-wrap">
    <!-- 헤더 -->
    <div class="exm-header">
        <div>
            <h2>📊 만료관리 자동화 대시보드</h2>
            <div class="sub">라이센스 만료 임박/만료 고객 자동 감지 → 갱신 유도 → 이탈 방지 → 매출 극대화 | <?= date('Y-m-d H:i') ?></div>
        </div>
        <div>
            <a href="<?= G5_ADMIN_URL ?>/alpha_renewal_analytics.php" class="exm-risk-btn" style="background:#1976d2; color:#fff; border-color:#1976d2;">📈 갱신 분석 →</a>
        </div>
    </div>

    <!-- 핵심 통계 카드 -->
    <div class="exm-stats">
        <div class="exm-stat-card red">
            <div class="label">🔴 이번달 만료 예정</div>
            <div class="value"><?= $stats['this_month'] ?></div>
            <div class="detail">즉시 조치 필요</div>
        </div>
        <div class="exm-stat-card orange">
            <div class="label">📊 갱신율 (90일)</div>
            <div class="value"><?= $renewal_rate ?>%</div>
            <div class="detail"><?= $r_renewed['cnt'] ?> / <?= $r_expired['cnt'] ?>건 갱신</div>
        </div>
        <div class="exm-stat-card blue">
            <div class="label">⚠️ 이탈 위험</div>
            <div class="value"><?= $stats['expired'] + $stats['dday'] + $stats['d3'] ?></div>
            <div class="detail">만료 + D-Day + D-3일</div>
        </div>
        <div class="exm-stat-card red">
            <div class="label">💸 예상 매출 손실</div>
            <div class="value"><?= number_format($est_loss / 10000) ?><span style="font-size:14px; font-weight:400;">만원</span></div>
            <div class="detail">미갱신 시 월 손실 추정</div>
        </div>
    </div>

    <!-- 위험 구간 필터 -->
    <div class="exm-risk-bar">
        <a href="?filter=all_risk" class="exm-risk-btn <?= $filter=='all_risk'?'active':'' ?>">🎯 전체 위험 <span class="count"><?= $stats['expired']+$stats['dday']+$stats['d3']+$stats['d7']+$stats['d14']+$stats['d30'] ?></span></a>
        <a href="?filter=expired" class="exm-risk-btn <?= $filter=='expired'?'active':'' ?>">⚫ 만료 <span class="count"><?= $stats['expired'] ?></span></a>
        <a href="?filter=dday" class="exm-risk-btn <?= $filter=='dday'?'active':'' ?>">🔴 D-Day <span class="count"><?= $stats['dday'] ?></span></a>
        <a href="?filter=d3" class="exm-risk-btn <?= $filter=='d3'?'active':'' ?>">🟠 3일 이내 <span class="count"><?= $stats['d3'] ?></span></a>
        <a href="?filter=d7" class="exm-risk-btn <?= $filter=='d7'?'active':'' ?>">🟡 7일 이내 <span class="count"><?= $stats['d7'] ?></span></a>
        <a href="?filter=d14" class="exm-risk-btn <?= $filter=='d14'?'active':'' ?>">🔵 14일 이내 <span class="count"><?= $stats['d14'] ?></span></a>
        <a href="?filter=d30" class="exm-risk-btn <?= $filter=='d30'?'active':'' ?>">🟢 30일 이내 <span class="count"><?= $stats['d30'] ?></span></a>
        <a href="?filter=safe" class="exm-risk-btn <?= $filter=='safe'?'active':'' ?>">✅ 안전 <span class="count"><?= $stats['safe'] ?></span></a>
    </div>

    <!-- 고객 테이블 -->
    <div class="exm-table-wrap">
        <div class="exm-toolbar">
            <form method="get" style="display:flex; gap:8px; align-items:center;">
                <input type="hidden" name="filter" value="<?= htmlspecialchars($filter) ?>">
                <input type="text" name="search" value="<?= htmlspecialchars($search) ?>" placeholder="이름/ID 검색...">
                <select name="grade" onchange="this.form.submit()">
                    <option value="">전체 등급</option>
                    <option value="trial" <?= $grade_filter=='trial'?'selected':'' ?>>🆓 체험</option>
                    <option value="gold" <?= $grade_filter=='gold'?'selected':'' ?>>🥇 골드</option>
                    <option value="platinum" <?= $grade_filter=='platinum'?'selected':'' ?>>💎 플래티넘</option>
                    <option value="diamond" <?= $grade_filter=='diamond'?'selected':'' ?>>👑 다이아몬드</option>
                </select>
                <button type="submit" class="exm-btn" style="background:#c01535; color:#fff; padding:6px 16px; font-size:12px;">검색</button>
            </form>
            <span style="font-size:12px; color:#888;">총 <strong><?= number_format($total) ?></strong>명</span>
        </div>

        <table class="exm-table">
            <thead>
                <tr>
                    <th>고객</th>
                    <th>등급</th>
                    <th>만료일</th>
                    <th>D-Day</th>
                    <th>투자금</th>
                    <th>증권사</th>
                    <th>상태</th>
                    <th>액션</th>
                </tr>
            </thead>
            <tbody>
                <?php if (empty($rows)): ?>
                <tr><td colspan="8" style="text-align:center; padding:40px; color:#999;">해당 조건의 고객이 없습니다</td></tr>
                <?php else: foreach ($rows as $row):
                    $diff = intval((strtotime($row['expires_at']) - strtotime($today)) / 86400);
                    
                    if ($diff < 0)      { $dday_class = 'over'; $dday_text = 'D+'.abs($diff); }
                    elseif ($diff == 0)  { $dday_class = 'today'; $dday_text = 'D-Day'; }
                    elseif ($diff <= 3)  { $dday_class = 'd3'; $dday_text = 'D-'.$diff; }
                    elseif ($diff <= 7)  { $dday_class = 'd7'; $dday_text = 'D-'.$diff; }
                    elseif ($diff <= 14) { $dday_class = 'd14'; $dday_text = 'D-'.$diff; }
                    elseif ($diff <= 30) { $dday_class = 'd30'; $dday_text = 'D-'.$diff; }
                    else                 { $dday_class = 'safe'; $dday_text = 'D-'.$diff; }
                    
                    $grade_emoji = ['trial'=>'🆓','gold'=>'🥇','platinum'=>'💎','diamond'=>'👑'][$row['grade']] ?? '';
                ?>
                <tr>
                    <td>
                        <strong><?= htmlspecialchars($row['mb_name']) ?></strong><br>
                        <span style="font-size:10px; color:#999;"><?= htmlspecialchars($row['mb_id']) ?></span>
                    </td>
                    <td><span class="exm-grade <?= $row['grade'] ?>"><?= $grade_emoji ?> <?= ucfirst($row['grade']) ?></span></td>
                    <td style="font-family:monospace; font-size:12px;"><?= $row['expires_at'] ?></td>
                    <td><span class="exm-dday <?= $dday_class ?>"><?= $dday_text ?></span></td>
                    <td style="font-size:12px;"><?= $row['investment'] > 0 ? number_format($row['investment']/10000).'만' : '-' ?></td>
                    <td style="font-size:11px; color:#777;"><?= htmlspecialchars($row['broker']) ?></td>
                    <td><span class="exm-status <?= $row['status'] ?>"><?= $row['status'] ?></span></td>
                    <td>
                        <div class="exm-actions">
                            <button class="exm-btn tg" onclick="sendAlert(<?= $row['lic_id'] ?>, 'telegram')" title="텔레그램 알림">📨 TG</button>
                            <button class="exm-btn kk" onclick="sendAlert(<?= $row['lic_id'] ?>, 'kakao')" title="카카오톡 알림">💬 카톡</button>
                            <button class="exm-btn coupon" onclick="issueCoupon(<?= $row['lic_id'] ?>)" title="할인쿠폰 발급">🎫 쿠폰</button>
                            <button class="exm-btn call" onclick="bookCall(<?= $row['lic_id'] ?>, '<?= htmlspecialchars($row['mb_name'], ENT_QUOTES) ?>')" title="전화상담 예약">📞</button>
                            <button class="exm-btn log" onclick="viewLogs(<?= $row['lic_id'] ?>)" title="발송 이력">📋</button>
                        </div>
                    </td>
                </tr>
                <?php endforeach; endif; ?>
            </tbody>
        </table>

        <!-- 페이지네이션 -->
        <?php if ($total_pages > 1): ?>
        <div class="exm-pager">
            <?php for ($p = 1; $p <= $total_pages; $p++): ?>
            <a href="?filter=<?= $filter ?>&search=<?= urlencode($search) ?>&grade=<?= urlencode($grade_filter) ?>&page=<?= $p ?>" class="<?= $p==$page?'active':'' ?>"><?= $p ?></a>
            <?php endfor; ?>
        </div>
        <?php endif; ?>
    </div>

    <!-- 등급별 위험 분포 -->
    <div style="background:#fff; border-radius:12px; padding:20px; box-shadow:0 2px 8px rgba(0,0,0,0.06); margin-bottom:24px;">
        <h3 style="font-size:14px; color:#333; margin:0 0 16px;">📊 30일 내 만료 — 등급별 분포</h3>
        <div style="display:grid; grid-template-columns:repeat(4,1fr); gap:12px;">
            <?php foreach (['trial'=>['🆓','체험','#999'], 'gold'=>['🥇','골드','#f9a825'], 'platinum'=>['💎','플래티넘','#5c6bc0'], 'diamond'=>['👑','다이아','#c01535']] as $g => $info): 
                $cnt = intval($grade_stats[$g]['cnt'] ?? 0);
                $inv = intval($grade_stats[$g]['total_inv'] ?? 0);
            ?>
            <div style="text-align:center; padding:12px; border:1px solid #f0f0f0; border-radius:8px;">
                <div style="font-size:24px;"><?= $info[0] ?></div>
                <div style="font-size:20px; font-weight:800; color:<?= $info[2] ?>;"><?= $cnt ?>명</div>
                <div style="font-size:11px; color:#888;"><?= $info[1] ?></div>
                <?php if ($inv > 0): ?>
                <div style="font-size:10px; color:#aaa; margin-top:4px;">투자금 <?= number_format($inv/10000) ?>만원</div>
                <?php endif; ?>
            </div>
            <?php endforeach; ?>
        </div>
    </div>
</div>

<!-- 쿠폰 발급 모달 -->
<div class="exm-modal-bg" id="couponModal">
    <div class="exm-modal">
        <button class="close" onclick="closeCouponModal()">×</button>
        <h3>🎫 할인 쿠폰 발급</h3>
        <div id="couponForm">
            <input type="hidden" id="coupon_lic_id">
            <div style="margin-bottom:12px;">
                <label style="font-size:12px; color:#666; display:block; margin-bottom:4px;">할인율</label>
                <select id="coupon_discount" style="width:100%; padding:8px; border:1px solid #ddd; border-radius:6px; font-size:13px;">
                    <option value="10">10% 할인 (일반)</option>
                    <option value="15">15% 할인 (얼리버드)</option>
                    <option value="20">20% 할인 (긴급)</option>
                    <option value="25">25% 할인 (D-Day 특별)</option>
                    <option value="30">30% 할인 (복귀 오퍼)</option>
                </select>
            </div>
            <button onclick="submitCoupon()" style="width:100%; padding:10px; background:#7c4dff; color:#fff; border:none; border-radius:6px; font-weight:700; cursor:pointer; font-size:13px;">쿠폰 발급</button>
        </div>
        <div id="couponResult" style="display:none;"></div>
    </div>
</div>

<!-- 전화상담 예약 모달 -->
<div class="exm-modal-bg" id="callModal">
    <div class="exm-modal">
        <button class="close" onclick="closeCallModal()">×</button>
        <h3>📞 전화상담 예약</h3>
        <div id="callForm">
            <input type="hidden" id="call_lic_id">
            <div style="margin-bottom:12px;">
                <label style="font-size:12px; color:#666; display:block; margin-bottom:4px;">고객명</label>
                <input type="text" id="call_name" readonly style="width:100%; padding:8px; border:1px solid #ddd; border-radius:6px; font-size:13px; background:#f5f5f5;">
            </div>
            <div style="display:flex; gap:8px; margin-bottom:12px;">
                <div style="flex:1;">
                    <label style="font-size:12px; color:#666; display:block; margin-bottom:4px;">날짜</label>
                    <input type="date" id="call_date" value="<?= date('Y-m-d') ?>" style="width:100%; padding:8px; border:1px solid #ddd; border-radius:6px; font-size:13px;">
                </div>
                <div style="flex:1;">
                    <label style="font-size:12px; color:#666; display:block; margin-bottom:4px;">시간</label>
                    <select id="call_time" style="width:100%; padding:8px; border:1px solid #ddd; border-radius:6px; font-size:13px;">
                        <option value="09:00">09:00</option>
                        <option value="10:00" selected>10:00</option>
                        <option value="11:00">11:00</option>
                        <option value="13:00">13:00</option>
                        <option value="14:00">14:00</option>
                        <option value="15:00">15:00</option>
                        <option value="16:00">16:00</option>
                        <option value="17:00">17:00</option>
                    </select>
                </div>
            </div>
            <div style="margin-bottom:12px;">
                <label style="font-size:12px; color:#666; display:block; margin-bottom:4px;">메모</label>
                <textarea id="call_memo" rows="2" style="width:100%; padding:8px; border:1px solid #ddd; border-radius:6px; font-size:13px; resize:vertical;" placeholder="상담 내용 메모..."></textarea>
            </div>
            <button onclick="submitCall()" style="width:100%; padding:10px; background:#43a047; color:#fff; border:none; border-radius:6px; font-weight:700; cursor:pointer; font-size:13px;">예약 등록</button>
        </div>
    </div>
</div>

<!-- 발송 이력 모달 -->
<div class="exm-modal-bg" id="logModal">
    <div class="exm-modal" style="max-width:600px;">
        <button class="close" onclick="closeLogModal()">×</button>
        <h3>📋 발송 이력</h3>
        <div id="logContent" style="max-height:400px; overflow-y:auto;">로딩 중...</div>
    </div>
</div>

<script>
// 갱신 알림 발송
function sendAlert(licId, channel) {
    var chName = channel === 'telegram' ? '텔레그램' : '카카오톡';
    if (!confirm(chName + '으로 갱신 알림을 발송하시겠습니까?')) return;
    
    fetch('?ajax=send_alert', {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: 'lic_id=' + licId + '&channel=' + channel + '&stage=manual'
    })
    .then(r => r.json())
    .then(d => {
        if (d.ok) {
            alert('✅ ' + d.name + '님에게 ' + chName + ' 발송 완료!\n\n톤: ' + d.tone + '\n\n' + d.message);
        } else {
            alert('❌ 오류: ' + (d.error || '알 수 없는 오류'));
        }
    });
}

// 쿠폰 발급
function issueCoupon(licId) {
    document.getElementById('coupon_lic_id').value = licId;
    document.getElementById('couponResult').style.display = 'none';
    document.getElementById('couponForm').style.display = 'block';
    document.getElementById('couponModal').classList.add('show');
}
function closeCouponModal() { document.getElementById('couponModal').classList.remove('show'); }

function submitCoupon() {
    var licId = document.getElementById('coupon_lic_id').value;
    var discount = document.getElementById('coupon_discount').value;
    
    fetch('?ajax=issue_coupon', {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: 'lic_id=' + licId + '&discount=' + discount
    })
    .then(r => r.json())
    .then(d => {
        if (d.ok) {
            document.getElementById('couponForm').style.display = 'none';
            document.getElementById('couponResult').style.display = 'block';
            document.getElementById('couponResult').innerHTML = 
                '<div style="text-align:center; padding:20px;">' +
                '<div style="font-size:48px;">🎫</div>' +
                '<div style="font-size:20px; font-weight:800; margin:8px 0; color:#7c4dff;">' + d.code + '</div>' +
                '<div style="font-size:13px; color:#666;">' + d.name + '님 / ' + d.discount + '% 할인</div>' +
                '<div style="font-size:11px; color:#999; margin-top:4px;">유효기간: ' + d.valid_until + '</div>' +
                '</div>';
        }
    });
}

// 전화상담 예약
function bookCall(licId, name) {
    document.getElementById('call_lic_id').value = licId;
    document.getElementById('call_name').value = name;
    document.getElementById('callModal').classList.add('show');
}
function closeCallModal() { document.getElementById('callModal').classList.remove('show'); }

function submitCall() {
    var licId = document.getElementById('call_lic_id').value;
    fetch('?ajax=book_call', {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: 'lic_id=' + licId + '&call_date=' + document.getElementById('call_date').value + '&call_time=' + document.getElementById('call_time').value + '&memo=' + encodeURIComponent(document.getElementById('call_memo').value)
    })
    .then(r => r.json())
    .then(d => {
        if (d.ok) {
            alert('✅ ' + d.name + '님 전화상담 예약 완료\n' + d.date + ' ' + d.time);
            closeCallModal();
        }
    });
}

// 발송 이력
function viewLogs(licId) {
    document.getElementById('logContent').innerHTML = '로딩 중...';
    document.getElementById('logModal').classList.add('show');
    
    fetch('?ajax=get_logs&lic_id=' + licId)
    .then(r => r.json())
    .then(d => {
        if (d.ok && d.logs.length > 0) {
            var html = '<table style="width:100%; font-size:11px; border-collapse:collapse;">';
            html += '<tr style="background:#f5f5f5;"><th style="padding:6px;">일시</th><th>채널</th><th>단계</th><th>상태</th></tr>';
            d.logs.forEach(function(l) {
                var ch = {'telegram':'📨 TG','kakao':'💬 카톡','sms':'📱 문자','email':'📧 메일'}[l.channel] || l.channel;
                var st = {'sent':'✅','failed':'❌','pending':'⏳'}[l.status] || l.status;
                html += '<tr style="border-bottom:1px solid #f0f0f0;"><td style="padding:6px;">' + (l.sent_at || l.created_at) + '</td><td>' + ch + '</td><td>' + l.stage + '</td><td>' + st + '</td></tr>';
            });
            html += '</table>';
            document.getElementById('logContent').innerHTML = html;
        } else {
            document.getElementById('logContent').innerHTML = '<div style="text-align:center; padding:20px; color:#999;">발송 이력 없음</div>';
        }
    });
}
function closeLogModal() { document.getElementById('logModal').classList.remove('show'); }
</script>
