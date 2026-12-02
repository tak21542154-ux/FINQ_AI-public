<?php
/**
 * admin.menu990.php — 📈 알파 트레이딩
 * 2026-05-21 v6.0 — 만료관리 통합 (991500 흡수)
 */
$menu['menu990'] = array (
    array('990000', '📈 알파 트레이딩',     G5_ADMIN_URL.'/alpha_dashboard.php', 'alpha'),
    array('990100', '대시보드',             G5_ADMIN_URL.'/alpha_dashboard.php', 'alpha_dashboard'),
    array('990200', '라이센스 관리',         G5_ADMIN_URL.'/alpha_license.php',   'alpha_license'),
    array('990250', '만료 관리',             G5_ADMIN_URL.'/alpha_expiry_manager.php', 'alpha_expiry_manager'),
    array('990300', '체험/상담 관리',        G5_ADMIN_URL.'/alpha_trial.php',     'alpha_trial'),
    array('990400', '알림 발송',             G5_ADMIN_URL.'/alpha_push.php',      'alpha_push'),
    array('990450', '푸시 발송 내역',         G5_ADMIN_URL.'/alpha_push_history.php', 'alpha_push_history'),
    array('990500', '시스템 현황',           G5_ADMIN_URL.'/alpha_config.php',    'alpha_config'),
    array('990600', '전략 관리',             G5_ADMIN_URL.'/alpha_strategy.php',  'alpha_strategy'),
    array('990700', '실시간 거래',           G5_ADMIN_URL.'/alpha_trading.php',   'alpha_trading'),
    array('990800', '증권사 연결',           G5_ADMIN_URL.'/alpha_broker.php',    'alpha_broker'),
);
