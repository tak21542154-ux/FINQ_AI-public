<?php
/**
 * auth.php — 관리자 세션 체크 API
 * GET  → 현재 로그인 상태 확인
 * POST → (예약: 로그인 처리)
 */
define('_GNUBOARD_', true);
include_once('../../common.php');

header('Content-Type: application/json; charset=utf-8');
// 보안감사(2026-11-15): 종전 ACAO '*' — 관리자 API 는 **같은 오리진의 m-admin 페이지만**
// 부른다(저장소 내 호출부 0건, 외부 SPA 없음). CORS 헤더는 같은 오리진에 불필요하므로
// 와일드카드를 제거했다. 타 오리진에서 부를 일이 생기면 허용 오리진을 명시할 것.
header('Access-Control-Allow-Origin: ' . ((($_SERVER['HTTP_ORIGIN'] ?? '') === ((isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on') ? 'https://' : 'http://') . ($_SERVER['HTTP_HOST'] ?? '')) ? $_SERVER['HTTP_ORIGIN'] : 'null'));
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

// 관리자 체크
if (!$is_admin) {
    http_response_code(403);
    echo json_encode(['error' => '관리자 권한이 필요합니다.'], JSON_UNESCAPED_UNICODE);
    exit;
}

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    // 현재 관리자 세션 정보 반환
    echo json_encode([
        'success' => true,
        'admin' => [
            'id'   => $member['mb_id'] ?? '',
            'name' => $member['mb_name'] ?? '',
            'nick' => $member['mb_nick'] ?? '',
            'level'=> (int)($member['mb_level'] ?? 0),
        ]
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

http_response_code(405);
echo json_encode(['error' => '허용되지 않는 메서드'], JSON_UNESCAPED_UNICODE);
