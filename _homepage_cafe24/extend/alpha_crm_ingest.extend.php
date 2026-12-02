<?php
/**
 * alpha_crm_ingest.extend.php — 그누보드 회원가입 → 백엔드 CRM 유입 (Fable5, 2026-07)
 *
 * 그누보드5 이벤트 시스템(add_event)로 코어 파일 수정 없이 배선한다.
 * register_form_update.php 는 신규 가입/정보수정 완료 후
 *   run_event('register_form_update_after', $mb_id, $w)
 * 를 호출한다($w=='' 신규, $w=='u' 수정). 신규 가입만 백엔드로 유입시킨다.
 *
 * 의존:
 *   - data/alpha_crm_token.php : ALPHA_API_URL + ALPHA_ADMIN_SERVER_TOKEN 정의 (시크릿, git 제외)
 *   - hooks/crm_ingest_hook.php : alpha_crm_ingest() 함수
 * 실패해도 가입 흐름을 막지 않는다(에러 로그만).
 */
if (!defined('_GNUBOARD_')) exit;

add_event('register_form_update_after', 'alpha_crm_ingest_on_register', G5_MIDDLE, 2);

if (!function_exists('alpha_crm_ingest_on_register')) {
    function alpha_crm_ingest_on_register($mb_id, $w) {
        if ($w !== '') return;                         // 신규 가입만 (정보수정 제외)
        @include_once G5_DATA_PATH . '/alpha_crm_token.php';  // ALPHA_API_URL + TOKEN
        @include_once G5_PATH . '/hooks/crm_ingest_hook.php'; // alpha_crm_ingest()
        if (!function_exists('alpha_crm_ingest')) {
            error_log('[alpha_crm_ingest.extend] hooks/crm_ingest_hook.php 미로드 — 스킵');
            return;
        }
        $mb = function_exists('get_member') ? get_member($mb_id) : null;
        $email = (is_array($mb) && !empty($mb['mb_email'])) ? $mb['mb_email'] : '';
        $name  = (is_array($mb) && !empty($mb['mb_name']))  ? $mb['mb_name']  : $mb_id;
        alpha_crm_ingest($mb_id, $email, $name, 'signup');
    }
}
