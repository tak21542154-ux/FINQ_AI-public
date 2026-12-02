<?php
/**
 * 그누보드 회원가입/문의/결제 → 백엔드 CRM 유입 훅 (Fable5)
 *
 * 사용법: 그누보드 회원가입 완료 지점(예: bbs/register_form_update.php 끝)에서
 *   require_once G5_DATA_PATH.'/alpha_env.php';
 *   require_once G5_PATH.'/_homepage_cafe24/hooks/crm_ingest_hook.php';  // 경로 맞게
 *   alpha_crm_ingest($mb_id, $mb_email, $mb_name, 'signup');
 *
 * 백엔드 POST /api/gnuboard/ingest/signup 를 서버토큰으로 호출한다.
 * 실패해도 가입 흐름을 막지 않음(로그만).
 */
if (!function_exists('alpha_crm_ingest')) {
    function alpha_crm_ingest($mb_id, $email, $full_name = '', $event = 'signup') {
        if (!defined('ALPHA_API_URL') || !defined('ALPHA_ADMIN_SERVER_TOKEN')) {
            error_log('[alpha_crm_ingest] alpha_env.php 미로드 — 스킵');
            return false;
        }
        $url = rtrim(ALPHA_API_URL, '/') . '/api/gnuboard/ingest/signup';
        $payload = json_encode([
            'mb_id'     => (string)$mb_id,
            'email'     => (string)$email,
            'full_name' => (string)$full_name,
            'event'     => (string)$event,
        ]);
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST           => true,
            CURLOPT_POSTFIELDS     => $payload,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => 8,
            CURLOPT_HTTPHEADER     => [
                'Content-Type: application/json',
                'X-Admin-Server-Token: ' . ALPHA_ADMIN_SERVER_TOKEN,
            ],
        ]);
        $res  = curl_exec($ch);
        $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($code < 200 || $code >= 300) {
            error_log("[alpha_crm_ingest] 유입 실패 code=$code res=$res");
            return false;
        }
        return true;
    }
}
