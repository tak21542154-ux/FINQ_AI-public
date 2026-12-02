<?php
/**
 * customers.php — 고객 목록 API
 * GET → 고객 목록 (g5_member 테이블 조회, 검색/필터/페이징)
 *   ?search=   검색어 (이름, 아이디, 전화)
 *   ?grade=    등급 필터 (gold, platinum 등)
 *   ?page=     페이지 (기본 1)
 *   ?limit=    페이지당 개수 (기본 20)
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

$search = isset($_GET['search']) ? sql_escape(trim($_GET['search'])) : '';
$grade  = isset($_GET['grade'])  ? sql_escape(trim($_GET['grade']))  : '';
$page   = max(1, (int)($_GET['page'] ?? 1));
$limit  = min(100, max(1, (int)($_GET['limit'] ?? 20)));
$offset = ($page - 1) * $limit;

// WHERE 절 구성
$where = "WHERE 1=1";

if ($search !== '') {
    $where .= " AND (m.mb_name LIKE '%{$search}%' OR m.mb_id LIKE '%{$search}%' OR m.mb_hp LIKE '%{$search}%')";
}

if ($grade !== '') {
    $where .= " AND l.grade = '{$grade}'";
}

// 고객 목록 (g5_member LEFT JOIN alpha_license)
$sql = "SELECT m.mb_id, m.mb_name, m.mb_nick, m.mb_hp, m.mb_email, m.mb_datetime, m.mb_level,
               l.grade, l.status as license_status, l.end_date, l.broker
        FROM {$g5['member_table']} m
        LEFT JOIN alpha_license l ON m.mb_id = l.member_id AND l.status = 'active'
        {$where}
        ORDER BY m.mb_datetime DESC
        LIMIT {$offset}, {$limit}";
$result = sql_query($sql);

$customers = [];
$today = date('Y-m-d');
while ($row = sql_fetch_array($result)) {
    $d_day = null;
    if (!empty($row['end_date'])) {
        $diff = (strtotime($row['end_date']) - strtotime($today)) / 86400;
        $d_day = (int)$diff;
    }
    $customers[] = [
        'id'        => $row['mb_id'],
        'name'      => $row['mb_name'],
        'nick'      => $row['mb_nick'],
        'phone'     => $row['mb_hp'],
        'email'     => $row['mb_email'],
        'joined'    => $row['mb_datetime'],
        'level'     => (int)$row['mb_level'],
        'grade'     => $row['grade'] ?? '',
        'license'   => $row['license_status'] ?? '',
        'end_date'  => $row['end_date'] ?? '',
        'broker'    => $row['broker'] ?? '',
        'd_day'     => $d_day,
    ];
}

// 전체 건수
$sql_cnt = "SELECT COUNT(*) as cnt
            FROM {$g5['member_table']} m
            LEFT JOIN alpha_license l ON m.mb_id = l.member_id AND l.status = 'active'
            {$where}";
$row_cnt = sql_fetch($sql_cnt);
$total = (int)$row_cnt['cnt'];

echo json_encode([
    'success'    => true,
    'total'      => $total,
    'page'       => $page,
    'limit'      => $limit,
    'total_pages'=> ceil($total / $limit),
    'customers'  => $customers,
], JSON_UNESCAPED_UNICODE);
