<?php
/**
 * trials.php — 체험 신청 목록 API
 * GET  → 체험 신청 목록 (g5_write_online 게시판, 검색/페이징)
 *   ?search=  검색어 (이름, 연락처)
 *   ?status=  상태 필터 (신청, 체험중, 전환완료, 만료)
 *   ?page=    페이지 (기본 1)
 *   ?limit=   페이지당 개수 (기본 20)
 * PUT  → 상태 변경
 *   body: { "id": 123, "status": "체험중" }
 */
define('_GNUBOARD_', true);
include_once('../../common.php');

header('Content-Type: application/json; charset=utf-8');
// 보안감사(2026-11-15): 종전 ACAO '*' — 관리자 API 는 **같은 오리진의 m-admin 페이지만**
// 부른다(저장소 내 호출부 0건, 외부 SPA 없음). CORS 헤더는 같은 오리진에 불필요하므로
// 와일드카드를 제거했다. 타 오리진에서 부를 일이 생기면 허용 오리진을 명시할 것.
header('Access-Control-Allow-Origin: ' . ((($_SERVER['HTTP_ORIGIN'] ?? '') === ((isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on') ? 'https://' : 'http://') . ($_SERVER['HTTP_HOST'] ?? '')) ? $_SERVER['HTTP_ORIGIN'] : 'null'));
header('Access-Control-Allow-Methods: GET, PUT, OPTIONS');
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

$method = $_SERVER['REQUEST_METHOD'];
$trial_table = $g5['write_prefix'] . 'online';

// ─── GET: 목록 조회 ───
if ($method === 'GET') {
    $search = isset($_GET['search']) ? sql_escape(trim($_GET['search'])) : '';
    $status = isset($_GET['status']) ? sql_escape(trim($_GET['status'])) : '';
    $page   = max(1, (int)($_GET['page'] ?? 1));
    $limit  = min(100, max(1, (int)($_GET['limit'] ?? 20)));
    $offset = ($page - 1) * $limit;

    $where = "WHERE 1=1";
    if ($search !== '') {
        $where .= " AND (wr_name LIKE '%{$search}%' OR wr_1 LIKE '%{$search}%')";
    }
    if ($status !== '') {
        $where .= " AND wr_2 = '{$status}'";
    }

    // 목록
    $sql = "SELECT wr_id, wr_name, wr_subject, wr_datetime, wr_1, wr_2, wr_3, wr_content
            FROM {$trial_table}
            {$where}
            ORDER BY wr_id DESC
            LIMIT {$offset}, {$limit}";
    $result = sql_query($sql);

    $trials = [];
    while ($row = sql_fetch_array($result)) {
        $trials[] = [
            'id'      => (int)$row['wr_id'],
            'name'    => $row['wr_name'],
            'subject' => $row['wr_subject'],
            'date'    => $row['wr_datetime'],
            'phone'   => $row['wr_1'] ?? '',
            'status'  => $row['wr_2'] ?? '신청',
            'broker'  => $row['wr_3'] ?? '',
            'content' => strip_tags($row['wr_content'] ?? ''),
        ];
    }

    // 전체 건수
    $sql_cnt = "SELECT COUNT(*) as cnt FROM {$trial_table} {$where}";
    $row_cnt = sql_fetch($sql_cnt);
    $total = (int)$row_cnt['cnt'];

    echo json_encode([
        'success'     => true,
        'total'       => $total,
        'page'        => $page,
        'limit'       => $limit,
        'total_pages' => ceil($total / $limit),
        'trials'      => $trials,
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

// ─── PUT: 상태 변경 ───
if ($method === 'PUT') {
    $input = json_decode(file_get_contents('php://input'), true);

    if (empty($input['id'])) {
        http_response_code(400);
        echo json_encode(['error' => 'id가 필요합니다.'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $id = (int)$input['id'];
    $new_status = sql_escape(trim($input['status'] ?? ''));

    $allowed = ['신청', '체험중', '전환완료', '만료'];
    if (!in_array($new_status, $allowed)) {
        http_response_code(400);
        echo json_encode(['error' => '허용되지 않는 상태값: ' . $new_status, 'allowed' => $allowed], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 존재 확인
    $check = sql_fetch("SELECT wr_id FROM {$trial_table} WHERE wr_id = {$id}");
    if (!$check['wr_id']) {
        http_response_code(404);
        echo json_encode(['error' => '해당 신청을 찾을 수 없습니다.'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 상태 업데이트 (wr_2 필드)
    sql_query("UPDATE {$trial_table} SET wr_2 = '{$new_status}' WHERE wr_id = {$id}");

    echo json_encode([
        'success' => true,
        'id'      => $id,
        'status'  => $new_status,
        'message' => '상태가 변경되었습니다.',
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

http_response_code(405);
echo json_encode(['error' => '허용되지 않는 메서드'], JSON_UNESCAPED_UNICODE);
