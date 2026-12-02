<?php
/**
 * 알파시스템 어드민 ↔ 백엔드 통신 헬퍼.
 *
 * 사용법:
 *   require_once __DIR__ . '/_alpha_api_helper.php';
 *   list($code, $body) = alpha_api_get('/api/admin/config');
 *   list($code, $body) = alpha_api_post('/api/admin/config/save', $payload);
 *
 * 보안:
 *   - data/alpha_env.php 에 ALPHA_API_URL / ALPHA_ADMIN_SERVER_TOKEN 정의
 *   - 정의된 토큰은 X-Admin-Server-Token 헤더로 자동 전송
 *   - 토큰 미정의 시 헤더 없이 호출 (백엔드도 무인증 fallback)
 */

if (!function_exists('_alpha_load_env')) {
    function _alpha_load_env() {
        // 1) data/alpha_env.php (서버 단일 진실 소스)
        $env_file = dirname(__FILE__) . '/../data/alpha_env.php';
        if (file_exists($env_file)) {
            include_once($env_file);
        }
        // 2) 환경변수에서도 읽음
        if (!defined('ALPHA_API_URL')) {
            $url = getenv('ALPHA_API_URL') ?: 'http://localhost:8000';
            define('ALPHA_API_URL', $url);
        }
        if (!defined('ALPHA_ADMIN_SERVER_TOKEN')) {
            $tok = getenv('ALPHA_ADMIN_SERVER_TOKEN') ?: '';
            define('ALPHA_ADMIN_SERVER_TOKEN', $tok);
        }
    }
}
_alpha_load_env();


if (!function_exists('alpha_api_headers')) {
    function alpha_api_headers($extra = array()) {
        $headers = array('Content-Type: application/json', 'Accept: application/json');
        if (defined('ALPHA_ADMIN_SERVER_TOKEN') && ALPHA_ADMIN_SERVER_TOKEN) {
            $headers[] = 'X-Admin-Server-Token: ' . ALPHA_ADMIN_SERVER_TOKEN;
        }
        foreach ($extra as $h) { $headers[] = $h; }
        return $headers;
    }
}


if (!function_exists('alpha_api_get')) {
    /**
     * GET 호출. (HTTP 코드, 응답 문자열) 튜플 반환.
     */
    function alpha_api_get($path, $timeout = 5) {
        $url = ALPHA_API_URL . $path;
        $ch = curl_init($url);
        curl_setopt_array($ch, array(
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => $timeout,
            CURLOPT_CONNECTTIMEOUT => max(2, intval($timeout / 2)),
            CURLOPT_HTTPHEADER => alpha_api_headers(),
        ));
        $body = curl_exec($ch);
        $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        return array($code, $body);
    }
}


if (!function_exists('alpha_api_post')) {
    /**
     * POST(JSON) 호출. (HTTP 코드, 응답 문자열) 튜플 반환.
     */
    function alpha_api_post($path, $payload = null, $timeout = 8) {
        $url = ALPHA_API_URL . $path;
        $body = is_string($payload) ? $payload : json_encode($payload, JSON_UNESCAPED_UNICODE);
        $ch = curl_init($url);
        curl_setopt_array($ch, array(
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => $timeout,
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $body,
            CURLOPT_HTTPHEADER => alpha_api_headers(),
        ));
        $resp = curl_exec($ch);
        $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        return array($code, $resp);
    }
}


if (!function_exists('alpha_api_get_json')) {
    /**
     * GET 후 JSON 디코드. 실패/오류 시 null.
     */
    function alpha_api_get_json($path, $timeout = 5) {
        list($code, $body) = alpha_api_get($path, $timeout);
        if ($code >= 200 && $code < 300 && $body) {
            $decoded = json_decode($body, true);
            return $decoded !== null ? $decoded : null;
        }
        return null;
    }
}


if (!function_exists('alpha_api_post_json')) {
    /**
     * POST 후 JSON 디코드.
     */
    function alpha_api_post_json($path, $payload, $timeout = 8) {
        list($code, $body) = alpha_api_post($path, $payload, $timeout);
        if ($code >= 200 && $code < 300 && $body) {
            $decoded = json_decode($body, true);
            return array($code, $decoded);
        }
        return array($code, null);
    }
}
