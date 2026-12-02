<?php
/**
 * revenue.php — 매출 데이터 API
 * GET → 매출 현황 (월별 합계, MRR, 등급별 매출 비율)
 *   ?months=  조회 개월수 (기본 6)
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

$months = min(24, max(1, (int)($_GET['months'] ?? 6)));
$today = date('Y-m-d');

// ① 현재 MRR (활성 라이센스 월 구독료 합계)
$sql_mrr = "SELECT SUM(monthly_fee) as mrr FROM alpha_license WHERE status = 'active' AND start_date <= '{$today}' AND (end_date IS NULL OR end_date >= '{$today}')";
$row_mrr = sql_fetch($sql_mrr);
$current_mrr = (int)($row_mrr['mrr'] ?? 0);

// ② 월별 매출 추이
$monthly = [];
for ($i = $months - 1; $i >= 0; $i--) {
    $ym = date('Y-m', strtotime("-{$i} months"));
    $m_start = $ym . '-01';
    $m_end = date('Y-m-t', strtotime($m_start));

    // 해당 월에 활성이었던 라이센스의 월 구독료 합계
    $sql = "SELECT SUM(monthly_fee) as total, COUNT(*) as cnt
            FROM alpha_license
            WHERE status IN ('active','expired')
              AND start_date <= '{$m_end}'
              AND (end_date IS NULL OR end_date >= '{$m_start}')";
    $row = sql_fetch($sql);

    $monthly[] = [
        'month'    => $ym,
        'revenue'  => (int)($row['total'] ?? 0),
        'licenses' => (int)$row['cnt'],
    ];
}

// ③ 등급별 매출 비율
$grade_revenue = [];
$sql_grade = "SELECT grade, SUM(monthly_fee) as total, COUNT(*) as cnt
              FROM alpha_license
              WHERE status = 'active'
                AND start_date <= '{$today}'
                AND (end_date IS NULL OR end_date >= '{$today}')
              GROUP BY grade
              ORDER BY total DESC";
$result_grade = sql_query($sql_grade);
while ($row_g = sql_fetch_array($result_grade)) {
    $grade_revenue[] = [
        'grade'   => $row_g['grade'],
        'revenue' => (int)$row_g['total'],
        'count'   => (int)$row_g['cnt'],
        'ratio'   => $current_mrr > 0 ? round((int)$row_g['total'] / $current_mrr * 100, 1) : 0,
    ];
}

// ④ 활성 라이센스 총 수
$sql_active = "SELECT COUNT(*) as cnt FROM alpha_license WHERE status = 'active' AND start_date <= '{$today}' AND (end_date IS NULL OR end_date >= '{$today}')";
$row_active = sql_fetch($sql_active);
$active_count = (int)$row_active['cnt'];

echo json_encode([
    'success'       => true,
    'mrr'           => $current_mrr,
    'active_count'  => $active_count,
    'monthly'       => $monthly,
    'grade_revenue' => $grade_revenue,
], JSON_UNESCAPED_UNICODE);
