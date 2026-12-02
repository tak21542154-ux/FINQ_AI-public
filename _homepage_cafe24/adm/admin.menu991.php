<?php
/**
 * admin.menu991.php — 👥 회원/상담
 * 2026-05-21 v6.0 — 간결화: 6 → 3
 * - 991100 "회원 관리" → "회원 통합 관리" (alpha_member_full 4,630명 메인)
 * - 991400 "활동 로그" → 991300 활동로그(alpha_activity)에 흡수
 * - 991500 만료관리 → 990 라이센스 그룹으로 이동
 * - 991600 갱신분석 → 992 매출/통계 그룹으로 이동
 */
$menu['menu991'] = array (
    array('991000', '👥 회원/상담',          G5_ADMIN_URL.'/alpha_members.php',   'alpha_m'),
    array('991100', '회원 통합 관리',         G5_ADMIN_URL.'/alpha_members.php',   'alpha_members'),
    array('991200', '상담 CRM',              G5_ADMIN_URL.'/alpha_crm.php',       'alpha_crm'),
    array('991300', '활동 로그',              G5_ADMIN_URL.'/alpha_activity.php',  'alpha_activity'),
    array('991400', '프로그램 접속 통계',      G5_ADMIN_URL.'/alpha_program_access.php', 'alpha_program_access'),
    array('991500', '회원 첫 설치 이력',       G5_ADMIN_URL.'/alpha_member_convert.php', 'alpha_member_convert'),
);
