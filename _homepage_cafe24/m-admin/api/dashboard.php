<?php
/**
 * dashboard.php — 대시보드 KPI 데이터 API
 * GET → KPI 4개: 오늘가입, 체험신청, 이번달MRR, 활성고객
 */
define('_GNUBOARD_', true);
include_once('../../common.php');

header('Content-Type: application/json; charset=utf-8');
// 보안감사(2026-11-15): 종전 ACAO '*' — 관리자 API 는 **같은 오리진의 m-admin 페이지만**
// 부른다(저장소 내 호출부 0건, 외부 SPA 없음). CORS 헤더는 같은 오리진에 불필요하므로
// 와일드카드를 제거했다. 타 오리진에서 부를 일이 생기면 허용 오리진을 명시할 것.
header('Access-Control-Allow-Origin: ' . ((($_SERVER['HTTP_ORIGIN'] ?? '') === ((isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on') ? 'https://' : 'http://') . ($_SERVER['HTTP_HOST'] ?? '')) ? $_SERVER['HTTP_ORIGIN'] : 'null'));
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

if (!$is_admin) {
    http_response_code(403);
    echo json_encode(['error' => '관리자 권한이 필요합니다.'], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    http_response_code(405);
    echo json_encode(['error' => '허용되지 않는 메서드'], JSON_UNESCAPED_UNICODE);
    exit;
}

$today = date('Y-m-d');
$month_start = date('Y-m-01');

// ① 오늘 가입자 수
$sql = "SELECT COUNT(*) as cnt FROM {$g5['member_table']} WHERE mb_datetime >= '{$today} 00:00:00'";
$row = sql_fetch($sql);
$today_signups = (int)$row['cnt'];

// ② 체험 신청 수 (g5_write_online 게시판)
$trial_table = $g5['write_prefix'] . 'online';
$sql2 = "SELECT COUNT(*) as cnt FROM {$trial_table} WHERE wr_datetime >= '{$today} 00:00:00'";
$row2 = sql_fetch($sql2);
$today_trials = (int)$row2['cnt'];

// ③ 이번달 MRR (alpha_license 테이블에서 활성 라이센스 월 구독료 합계)
$mrr = 0;
$sql3 = "SELECT SUM(monthly_fee) as total FROM alpha_license WHERE status = 'active' AND start_date <= '{$today}' AND (end_date IS NULL OR end_date >= '{$today}')";
$row3 = sql_fetch($sql3);
$mrr = (int)($row3['total'] ?? 0);

// ④ 활성 고객 수 (alpha_license 활성 기준)
$sql4 = "SELECT COUNT(DISTINCT member_id) as cnt FROM alpha_license WHERE status = 'active' AND start_date <= '{$today}' AND (end_date IS NULL OR end_date >= '{$today}')";
$row4 = sql_fetch($sql4);
$active_customers = (int)$row4['cnt'];

// ⑤ 7일간 가입 추이 (차트용)
$signup_trend = [];
for ($i = 6; $i >= 0; $i--) {
    $d = date('Y-m-d', strtotime("-{$i} days"));
    $sql5 = "SELECT COUNT(*) as cnt FROM {$g5['member_table']} WHERE DATE(mb_datetime) = '{$d}'";
    $r = sql_fetch($sql5);
    $signup_trend[] = [
        'date'  => $d,
        'count' => (int)$r['cnt'],
    ];
}

// ⑥ 최근 체험신청 5건
$recent_trials = [];
$sql6 = "SELECT wr_id, wr_name, wr_subject, wr_datetime, wr_1, wr_2 FROM {$trial_table} ORDER BY wr_id DESC LIMIT 5";
$result6 = sql_query($sql6);
while ($r6 = sql_fetch_array($result6)) {
    $recent_trials[] = [
        'id'      => (int)$r6['wr_id'],
        'name'    => $r6['wr_name'],
        'subject' => $r6['wr_subject'],
        'date'    => $r6['wr_datetime'],
        'phone'   => $r6['wr_1'] ?? '',
        'status'  => $r6['wr_2'] ?? '',
    ];
}

echo json_encode([
    'success' => true,
    'kpi' => [
        'today_signups'    => $today_signups,
        'today_trials'     => $today_trials,
        'mrr'              => $mrr,
        'active_customers' => $active_customers,
    ],
    'signup_trend'  => $signup_trend,
    'recent_trials' => $recent_trials,
], JSON_UNESCAPED_UNICODE);
