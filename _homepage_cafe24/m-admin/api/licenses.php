<?php
/**
 * licenses.php — 라이센스 CRUD API
 * GET    → 라이센스 목록 (?search=&status=&page=&limit=)
 * POST   → 라이센스 생성
 * PUT    → 라이센스 수정 (등급변경, 만료일연장 등)
 * DELETE → 라이센스 비활성화
 */
define('_GNUBOARD_', true);
include_once('../../common.php');

header('Content-Type: application/json; charset=utf-8');
// 보안감사(2026-11-15): 종전 ACAO '*' — 관리자 API 는 **같은 오리진의 m-admin 페이지만**
// 부른다(저장소 내 호출부 0건, 외부 SPA 없음). CORS 헤더는 같은 오리진에 불필요하므로
// 와일드카드를 제거했다. 타 오리진에서 부를 일이 생기면 허용 오리진을 명시할 것.
header('Access-Control-Allow-Origin: ' . ((($_SERVER['HTTP_ORIGIN'] ?? '') === ((isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on') ? 'https://' : 'http://') . ($_SERVER['HTTP_HOST'] ?? '')) ? $_SERVER['HTTP_ORIGIN'] : 'null'));
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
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
$today = date('Y-m-d');

// ─── GET: 목록 조회 ───
if ($method === 'GET') {
    $search = isset($_GET['search']) ? sql_escape(trim($_GET['search'])) : '';
    $status = isset($_GET['status']) ? sql_escape(trim($_GET['status'])) : '';
    $page   = max(1, (int)($_GET['page'] ?? 1));
    $limit  = min(100, max(1, (int)($_GET['limit'] ?? 20)));
    $offset = ($page - 1) * $limit;

    $where = "WHERE 1=1";
    if ($search !== '') {
        $where .= " AND (l.member_id LIKE '%{$search}%' OR m.mb_name LIKE '%{$search}%')";
    }
    if ($status !== '') {
        $where .= " AND l.status = '{$status}'";
    }

    $sql = "SELECT l.*, m.mb_name, m.mb_hp, m.mb_email
            FROM alpha_license l
            LEFT JOIN {$g5['member_table']} m ON l.member_id = m.mb_id
            {$where}
            ORDER BY l.id DESC
            LIMIT {$offset}, {$limit}";
    $result = sql_query($sql);

    $licenses = [];
    while ($row = sql_fetch_array($result)) {
        $d_day = null;
        if (!empty($row['end_date'])) {
            $diff = (strtotime($row['end_date']) - strtotime($today)) / 86400;
            $d_day = (int)$diff;
        }
        $licenses[] = [
            'id'          => (int)$row['id'],
            'member_id'   => $row['member_id'],
            'member_name' => $row['mb_name'] ?? '',
            'phone'       => $row['mb_hp'] ?? '',
            'email'       => $row['mb_email'] ?? '',
            'grade'       => $row['grade'] ?? '',
            'status'      => $row['status'] ?? '',
            'start_date'  => $row['start_date'] ?? '',
            'end_date'    => $row['end_date'] ?? '',
            'monthly_fee' => (int)($row['monthly_fee'] ?? 0),
            'broker'      => $row['broker'] ?? '',
            'd_day'       => $d_day,
            'created_at'  => $row['created_at'] ?? '',
        ];
    }

    // 전체 건수
    $sql_cnt = "SELECT COUNT(*) as cnt
                FROM alpha_license l
                LEFT JOIN {$g5['member_table']} m ON l.member_id = m.mb_id
                {$where}";
    $row_cnt = sql_fetch($sql_cnt);
    $total = (int)$row_cnt['cnt'];

    echo json_encode([
        'success'     => true,
        'total'       => $total,
        'page'        => $page,
        'limit'       => $limit,
        'total_pages' => ceil($total / $limit),
        'licenses'    => $licenses,
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

// ─── POST: 라이센스 생성 ───
if ($method === 'POST') {
    $input = json_decode(file_get_contents('php://input'), true);

    $member_id   = sql_escape(trim($input['member_id'] ?? ''));
    $grade       = sql_escape(trim($input['grade'] ?? ''));
    $start_date  = sql_escape(trim($input['start_date'] ?? $today));
    $end_date    = sql_escape(trim($input['end_date'] ?? ''));
    $monthly_fee = (int)($input['monthly_fee'] ?? 0);
    $broker      = sql_escape(trim($input['broker'] ?? ''));

    if ($member_id === '' || $grade === '') {
        http_response_code(400);
        echo json_encode(['error' => 'member_id, grade는 필수입니다.'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 회원 존재 확인
    $check = sql_fetch("SELECT mb_id FROM {$g5['member_table']} WHERE mb_id = '{$member_id}'");
    if (!$check['mb_id']) {
        http_response_code(404);
        echo json_encode(['error' => '존재하지 않는 회원입니다.'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $sql = "INSERT INTO alpha_license (member_id, grade, status, start_date, end_date, monthly_fee, broker, created_at)
            VALUES ('{$member_id}', '{$grade}', 'active', '{$start_date}', '{$end_date}', {$monthly_fee}, '{$broker}', NOW())";
    sql_query($sql);

    $new_id = sql_insert_id();

    echo json_encode([
        'success' => true,
        'id'      => $new_id,
        'message' => '라이센스가 생성되었습니다.',
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

// ─── PUT: 라이센스 수정 ───
if ($method === 'PUT') {
    $input = json_decode(file_get_contents('php://input'), true);

    $id = (int)($input['id'] ?? 0);
    if ($id <= 0) {
        http_response_code(400);
        echo json_encode(['error' => 'id가 필요합니다.'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 존재 확인
    $check = sql_fetch("SELECT id FROM alpha_license WHERE id = {$id}");
    if (!$check['id']) {
        http_response_code(404);
        echo json_encode(['error' => '해당 라이센스를 찾을 수 없습니다.'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 업데이트 필드 구성
    $updates = [];
    if (isset($input['grade'])) {
        $updates[] = "grade = '" . sql_escape(trim($input['grade'])) . "'";
    }
    if (isset($input['status'])) {
        $updates[] = "status = '" . sql_escape(trim($input['status'])) . "'";
    }
    if (isset($input['end_date'])) {
        $updates[] = "end_date = '" . sql_escape(trim($input['end_date'])) . "'";
    }
    if (isset($input['monthly_fee'])) {
        $updates[] = "monthly_fee = " . (int)$input['monthly_fee'];
    }
    if (isset($input['broker'])) {
        $updates[] = "broker = '" . sql_escape(trim($input['broker'])) . "'";
    }

    if (empty($updates)) {
        http_response_code(400);
        echo json_encode(['error' => '변경할 필드가 없습니다.'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $set = implode(', ', $updates);
    sql_query("UPDATE alpha_license SET {$set} WHERE id = {$id}");

    echo json_encode([
        'success' => true,
        'id'      => $id,
        'message' => '라이센스가 수정되었습니다.',
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

// ─── DELETE: 비활성화 ───
if ($method === 'DELETE') {
    $input = json_decode(file_get_contents('php://input'), true);
    $id = (int)($input['id'] ?? 0);

    if ($id <= 0) {
        http_response_code(400);
        echo json_encode(['error' => 'id가 필요합니다.'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $check = sql_fetch("SELECT id FROM alpha_license WHERE id = {$id}");
    if (!$check['id']) {
        http_response_code(404);
        echo json_encode(['error' => '해당 라이센스를 찾을 수 없습니다.'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    sql_query("UPDATE alpha_license SET status = 'inactive' WHERE id = {$id}");

    echo json_encode([
        'success' => true,
        'id'      => $id,
        'message' => '라이센스가 비활성화되었습니다.',
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

http_response_code(405);
echo json_encode(['error' => '허용되지 않는 메서드'], JSON_UNESCAPED_UNICODE);
