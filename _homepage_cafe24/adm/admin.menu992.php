<?php
/**
 * admin.menu992.php — 💰 매출/통계
 * 2026-05-21 v6.0 — 갱신분석 흡수 (991600 → 992150)
 */
$menu['menu992'] = array (
    array('992000', '💰 매출/통계',          G5_ADMIN_URL.'/alpha_revenue.php',   'alpha_s'),
    array('992100', '매출 관리',              G5_ADMIN_URL.'/alpha_revenue.php',   'alpha_revenue'),
    array('992150', '갱신 분석',              G5_ADMIN_URL.'/alpha_renewal_analytics.php', 'alpha_renewal_analytics'),
    array('992200', '수익 통계',              G5_ADMIN_URL.'/alpha_profit.php',    'alpha_profit'),
    array('992300', '종목 관리',              G5_ADMIN_URL.'/alpha_stocks.php',    'alpha_stocks'),
    array('992400', 'AI 분석',               G5_ADMIN_URL.'/alpha_ai.php',        'alpha_ai'),
    array('992500', '통계 분석',              G5_ADMIN_URL.'/alpha_analytics.php', 'alpha_analytics'),
    array('992600', '코인 시스템 트레이딩',          G5_ADMIN_URL.'/alpha_coin.php',      'alpha_coin'),
    array('992700', '코인선물 관리',          G5_ADMIN_URL.'/alpha_futures.php',   'alpha_futures'),
    array('992800', 'AI 에이전트',            G5_ADMIN_URL.'/alpha_ai_workforce.php', 'alpha_ai_workforce'),
    array('992810', 'AI팀',                   G5_ADMIN_URL.'/alpha_ai_team.php',    'alpha_ai_team'),
);
