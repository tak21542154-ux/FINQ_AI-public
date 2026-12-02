<?php
/**
 * alpha_dashboard.php v2 — 알파시스템 대시보드
 * $db->메서드 금지 → sql_fetch/sql_query 사용
 * information_schema 금지 → SHOW TABLES LIKE 사용
 * 2026-03-28
 */
$sub_menu = '990100';
include_once('./_common.php');

// ── DB 직접 조회 ──────────────────────────────────────────────
$_r = sql_fetch("SELECT COUNT(*) as cnt FROM {$g5['member_table']}");
$total_members = (int)($_r['cnt'] ?? 0);

$today_start = date('Y-m-d') . ' 00:00:00';
$_r = sql_fetch("SELECT COUNT(*) as cnt FROM {$g5['member_table']} WHERE mb_datetime >= '{$today_start}'");
$today_new = (int)($_r['cnt'] ?? 0);

$week_ago = date('Y-m-d H:i:s', strtotime('-7 days'));
$trial_pending = 0;
$trial_table_exists = sql_fetch("SHOW TABLES LIKE 'g5_write_online'") ? true : false;
if ($trial_table_exists) {
    $_r = sql_fetch("SELECT COUNT(*) as cnt FROM g5_write_online WHERE wr_datetime >= '{$week_ago}' AND wr_is_comment = 0");
    $trial_pending = (int)($_r['cnt'] ?? 0);
}

// 라이센스(등급) 통계 — mb_level 기준
$_r = sql_fetch("SELECT COUNT(*) as cnt FROM {$g5['member_table']} WHERE mb_level >= 3 AND mb_level < 5");
$grade_gold = (int)($_r['cnt'] ?? 0);
$_r = sql_fetch("SELECT COUNT(*) as cnt FROM {$g5['member_table']} WHERE mb_level >= 5 AND mb_level < 7");
$grade_plat = (int)($_r['cnt'] ?? 0);
$_r = sql_fetch("SELECT COUNT(*) as cnt FROM {$g5['member_table']} WHERE mb_level >= 7 AND mb_level < 10");
$grade_dia  = (int)($_r['cnt'] ?? 0);
$_r = sql_fetch("SELECT COUNT(*) as cnt FROM {$g5['member_table']} WHERE mb_level >= 10");
$grade_admin = (int)($_r['cnt'] ?? 0);
$_r = sql_fetch("SELECT COUNT(*) as cnt FROM {$g5['member_table']} WHERE mb_level < 3");
$grade_trial = (int)($_r['cnt'] ?? 0);

// 7일내 활성 회원
$_r = sql_fetch("SELECT COUNT(*) as cnt FROM {$g5['member_table']} WHERE mb_today_login >= '{$week_ago}'");
$week_active = (int)($_r['cnt'] ?? 0);

// 최근 30일 일별 가입 추이
$daily_signups = [];
for ($i = 29; $i >= 0; $i--) {
    $d = date('Y-m-d', strtotime("-{$i} days"));
    $_r = sql_fetch("SELECT COUNT(*) as cnt FROM {$g5['member_table']} WHERE mb_datetime >= '{$d} 00:00:00' AND mb_datetime < '{$d} 23:59:59'");
    $daily_signups[] = ['date' => substr($d, 5), 'count' => (int)($_r['cnt'] ?? 0)];
}

// 매출 테이블 (alpha_payment) 존재 여부 — 컬럼: pay_amount, pay_created, pay_status
$rev_table_exists = sql_fetch("SHOW TABLES LIKE 'alpha_payment'") ? true : false;
$monthly_revenue = [];
$total_mrr = 0;
if ($rev_table_exists) {
    for ($i = 5; $i >= 0; $i--) {
        $m_start = date('Y-m-01', strtotime("-{$i} months"));
        $m_end   = date('Y-m-t', strtotime("-{$i} months")) . ' 23:59:59';
        $_r = sql_fetch("SELECT COALESCE(SUM(pay_amount),0) as total FROM alpha_payment WHERE pay_created >= '{$m_start}' AND pay_created <= '{$m_end}' AND pay_status NOT IN ('refund','cancel')");
        $monthly_revenue[] = ['month' => date('m월', strtotime("-{$i} months")), 'amount' => (int)($_r['total'] ?? 0)];
    }
    $cur_month = date('Y-m-01');
    $_r = sql_fetch("SELECT COALESCE(SUM(pay_amount),0) as total FROM alpha_payment WHERE pay_created >= '{$cur_month}' AND pay_status NOT IN ('refund','cancel')");
    $total_mrr = (int)($_r['total'] ?? 0);
}

// 최근 가입 5명
$recent_members = [];
$_res = sql_query("SELECT mb_id, mb_name, mb_email, mb_datetime, mb_ip FROM {$g5['member_table']} ORDER BY mb_datetime DESC LIMIT 5");
while ($_row = sql_fetch_array($_res)) { $recent_members[] = $_row; }

// 최근 체험 신청 5건
$recent_trials = [];
if ($trial_table_exists) {
    $_res = sql_query("SELECT wr_id, wr_name, wr_email, wr_datetime, wr_ip FROM g5_write_online WHERE wr_is_comment = 0 ORDER BY wr_datetime DESC LIMIT 5");
    while ($_row = sql_fetch_array($_res)) { $recent_trials[] = $_row; }
}

// API 서버 상태
$api_base_url = defined('ALPHA_API_URL') ? ALPHA_API_URL : 'http://localhost:8000';
$api_status = false;
$api_msg = 'API 서버 연결 대기중';
$api_latency = 0;
$ch = curl_init($api_base_url . '/api/health');
curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 3, CURLOPT_CONNECTTIMEOUT => 2]);
$t_start = microtime(true);
$api_resp = curl_exec($ch);
$api_latency = round((microtime(true) - $t_start) * 1000);
$api_code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);
if ($api_code >= 200 && $api_code < 300) {
    $api_status = true;
    $api_msg = "API 서버 정상 ({$api_latency}ms)";
}

$page_title = '알파시스템 대시보드';
include_once('./admin.head.php');
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<script src="https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js"></script>
<style>
.alpha-kpi-wrap { display:flex; gap:16px; margin:20px 0; flex-wrap:wrap; }
.alpha-kpi-card { flex:1; min-width:155px; background:#fff; border:1px solid #dde3ec; border-radius:8px; padding:18px 20px 14px; box-shadow:0 1px 4px rgba(0,0,0,.06); }
.alpha-kpi-card .kpi-label { font-size:11px; color:#888; font-weight:700; letter-spacing:.05em; text-transform:uppercase; margin-bottom:6px; }
.alpha-kpi-card .kpi-value { font-size:30px; font-weight:700; color:#222; line-height:1; }
.alpha-kpi-card .kpi-sub { font-size:11px; color:#bbb; margin-top:5px; }
.accent-blue { border-top:3px solid #4a90e2; }
.accent-green { border-top:3px solid #27ae60; }
.accent-orange { border-top:3px solid #e67e22; }
.accent-purple { border-top:3px solid #8e44ad; }
.accent-gold { border-top:3px solid #f1c40f; }
.accent-red { border-top:3px solid #e74c3c; }
.alpha-status-bar { display:flex; align-items:center; gap:10px; background:#f0f4fa; border:1px solid #dde3ec; border-radius:6px; padding:10px 16px; font-size:13px; color:#555; margin-bottom:16px; }
.dot { width:9px; height:9px; border-radius:50%; display:inline-block; flex-shrink:0; }
.dot-ok { background:#27ae60; }
.dot-wait { background:#e67e22; animation:blink 1.2s infinite; }
@keyframes blink { 0%,100%{opacity:1}50%{opacity:.3} }
.sec-title { font-size:14px; font-weight:700; color:#333; margin:24px 0 10px; padding-bottom:6px; border-bottom:2px solid #4a90e2; }
.alpha-table { width:100%; border-collapse:collapse; font-size:13px; }
.alpha-table th { background:#f5f7fb; padding:9px 12px; text-align:left; font-weight:600; color:#555; border-bottom:1px solid #e3e6ef; }
.alpha-table td { padding:8px 12px; border-bottom:1px solid #f0f2f7; color:#333; vertical-align:middle; }
.alpha-table tr:hover td { background:#fafbff; }
.wrap-2col { display:grid; grid-template-columns:1fr 1fr; gap:20px; }
.wrap-3col { display:grid; grid-template-columns:1fr 1fr 1fr; gap:20px; }
.chart-box { background:#fff; border:1px solid #dde3ec; border-radius:8px; padding:18px; box-shadow:0 1px 4px rgba(0,0,0,.06); }
.chart-box h4 { font-size:13px; font-weight:700; color:#333; margin:0 0 12px; }
.grade-bar { display:flex; align-items:center; gap:8px; margin-bottom:6px; font-size:12px; }
.grade-bar .g-label { width:70px; font-weight:600; }
.grade-bar .g-bar { flex:1; height:18px; background:#f0f0f0; border-radius:4px; overflow:hidden; position:relative; }
.grade-bar .g-fill { height:100%; border-radius:4px; transition:width .6s; }
.grade-bar .g-count { width:40px; text-align:right; color:#888; font-weight:600; }
@media(max-width:760px){ .wrap-2col,.wrap-3col { grid-template-columns:1fr; } }
</style>

<div class="local_ov2">
<h2 class="h_bbs_top"><?php echo $page_title; ?></h2>

<!-- 시스템 상태 바 -->
<div class="alpha-status-bar">
    <span class="dot <?php echo $api_status ? 'dot-ok' : 'dot-wait'; ?>"></span>
    <span><?php echo htmlspecialchars($api_msg); ?></span>
    <span style="margin-left:auto;font-size:11px;color:#aaa;">
        <?php echo date('Y-m-d H:i:s'); ?>
        &nbsp;|&nbsp;
        <label style="font-size:11px;cursor:pointer;">
            <input type="checkbox" id="auto-refresh-toggle" onchange="toggleAutoRefresh(this.checked)"> 자동갱신(30초)
        </label>
    </span>
</div>

<!-- KPI 카드 — 1행: 핵심 지표 -->
<div class="alpha-kpi-wrap">
    <div class="alpha-kpi-card accent-blue">
        <div class="kpi-label">총 회원수</div>
        <div class="kpi-value"><?php echo number_format($total_members); ?></div>
        <div class="kpi-sub">전체 가입</div>
    </div>
    <div class="alpha-kpi-card accent-green">
        <div class="kpi-label">오늘 신규</div>
        <div class="kpi-value"><?php echo number_format($today_new); ?></div>
        <div class="kpi-sub"><?php echo date('m/d'); ?> 기준</div>
    </div>
    <div class="alpha-kpi-card accent-orange">
        <div class="kpi-label">체험 신청 (7일)</div>
        <div class="kpi-value"><?php echo number_format($trial_pending); ?></div>
        <div class="kpi-sub">online 게시판</div>
    </div>
    <div class="alpha-kpi-card accent-purple">
        <div class="kpi-label">7일 활성</div>
        <div class="kpi-value"><?php echo number_format($week_active); ?></div>
        <div class="kpi-sub">최근 로그인</div>
    </div>
    <div class="alpha-kpi-card accent-gold">
        <div class="kpi-label">이번달 매출</div>
        <div class="kpi-value" style="font-size:22px;"><?php echo $rev_table_exists ? number_format($total_mrr) . '원' : '—'; ?></div>
        <div class="kpi-sub"><?php echo date('Y년 m월'); ?></div>
    </div>
    <div class="alpha-kpi-card accent-red">
        <div class="kpi-label">유료 회원</div>
        <div class="kpi-value"><?php echo number_format($grade_gold + $grade_plat + $grade_dia); ?></div>
        <div class="kpi-sub">골드+플래티넘+다이아</div>
    </div>
</div>

<!-- 차트 영역 -->
<div class="wrap-2col" style="margin-bottom:20px;">
    <!-- 30일 가입 추이 -->
    <div class="chart-box">
        <h4>📈 30일 가입 추이</h4>
        <canvas id="signupChart" height="200"></canvas>
    </div>

    <!-- 등급 분포 -->
    <div class="chart-box">
        <h4>🏅 라이센스 등급 분포</h4>
        <div style="margin-top:12px;">
            <?php
            $max_grade = max(1, $grade_trial, $grade_gold, $grade_plat, $grade_dia);
            $grades = [
                ['체험', $grade_trial, '#95a5a6'],
                ['🥇 골드', $grade_gold, '#f1c40f'],
                ['🏆 플래티넘', $grade_plat, '#bdc3c7'],
                ['💎 다이아', $grade_dia, '#3498db'],
                ['관리자', $grade_admin, '#e74c3c'],
            ];
            foreach ($grades as $g):
                $pct = round(($g[1] / $max_grade) * 100);
            ?>
            <div class="grade-bar">
                <span class="g-label"><?php echo $g[0]; ?></span>
                <span class="g-bar"><span class="g-fill" style="width:<?php echo $pct; ?>%;background:<?php echo $g[2]; ?>;"></span></span>
                <span class="g-count"><?php echo number_format($g[1]); ?></span>
            </div>
            <?php endforeach; ?>
        </div>
        <?php if ($rev_table_exists && count($monthly_revenue) > 0): ?>
        <h4 style="margin-top:20px;">💰 월별 매출 추이</h4>
        <canvas id="revenueChart" height="140"></canvas>
        <?php endif; ?>
    </div>
</div>

<!-- 최근 회원 + 체험신청 -->
<div class="wrap-2col">
    <div>
        <div class="sec-title">최근 가입 회원</div>
        <table class="alpha-table">
            <thead><tr><th>아이디</th><th>이름</th><th>가입일시</th></tr></thead>
            <tbody>
            <?php if ($recent_members): foreach ($recent_members as $m): ?>
            <tr>
                <td><a href="./member_form.php?mb_id=<?php echo urlencode($m['mb_id']); ?>" style="color:#4a90e2;font-weight:600;"><?php echo htmlspecialchars($m['mb_id']); ?></a></td>
                <td><?php echo htmlspecialchars($m['mb_name']); ?></td>
                <td style="font-size:11px;color:#888;"><?php echo htmlspecialchars(substr($m['mb_datetime'],0,16)); ?></td>
            </tr>
            <?php endforeach; else: ?>
            <tr><td colspan="3" style="text-align:center;color:#aaa;padding:20px;">데이터 없음</td></tr>
            <?php endif; ?>
            </tbody>
        </table>
    </div>
    <div>
        <div class="sec-title">최근 체험 신청</div>
        <table class="alpha-table">
            <thead><tr><th>이름</th><th>이메일</th><th>신청일시</th></tr></thead>
            <tbody>
            <?php if ($recent_trials): foreach ($recent_trials as $t): ?>
            <tr>
                <td><?php echo htmlspecialchars($t['wr_name']); ?></td>
                <td style="font-size:11px;"><?php echo htmlspecialchars($t['wr_email']); ?></td>
                <td style="font-size:11px;color:#888;"><?php echo htmlspecialchars(substr($t['wr_datetime'],0,16)); ?></td>
            </tr>
            <?php endforeach; elseif (!$trial_table_exists): ?>
            <tr><td colspan="3" style="text-align:center;color:#aaa;padding:20px;">g5_write_online 테이블 없음</td></tr>
            <?php else: ?>
            <tr><td colspan="3" style="text-align:center;color:#aaa;padding:20px;">신청 내역 없음</td></tr>
            <?php endif; ?>
            </tbody>
        </table>
    </div>
</div>

<!-- 빠른 메뉴 -->
<div class="sec-title">빠른 메뉴</div>
<div style="display:flex;gap:10px;flex-wrap:wrap;">
    <a href="./alpha_license.php" class="btn_submit">🔑 라이센스</a>
    <a href="./alpha_trial.php" class="btn_submit">🎯 체험/상담</a>
    <a href="./alpha_push.php" class="btn_submit">🔔 알림 발송</a>
    <a href="./alpha_config.php" class="btn_submit">⚙️ 시스템</a>
    <a href="./alpha_strategy.php" class="btn_submit">📋 전략</a>
    <a href="./alpha_trading.php" class="btn_submit">📈 거래</a>
    <a href="./alpha_broker.php" class="btn_submit">🏦 증권사</a>
    <a href="./alpha_profit.php" class="btn_submit">💰 수익</a>
    <a href="./alpha_stocks.php" class="btn_submit">📊 종목</a>
    <a href="./alpha_ai.php" class="btn_submit">🤖 AI</a>
    <a href="./alpha_members.php" class="btn_submit">👥 회원</a>
    <a href="./alpha_logs.php" class="btn_submit">📜 로그</a>
    <a href="./alpha_activity.php" class="btn_submit">📋 활동</a>
    <a href="./alpha_analytics.php" class="btn_submit">📈 통계</a>
    <a href="./alpha_crm.php" class="btn_submit">🤝 CRM</a>
    <a href="./alpha_revenue.php" class="btn_submit">💰 매출</a>
    <a href="./alpha_coin.php" class="btn_submit">🪙 코인</a>
    <a href="./alpha_futures.php" class="btn_submit">⚡ 선물</a>
</div>

</div>

<script>
// 30일 가입 추이 차트
var signupData = <?php echo json_encode($daily_signups); ?>;
new Chart(document.getElementById('signupChart'), {
    type: 'bar',
    data: {
        labels: signupData.map(function(d){ return d.date; }),
        datasets: [{
            label: '가입 수',
            data: signupData.map(function(d){ return d.count; }),
            backgroundColor: 'rgba(74,144,226,.5)',
            borderColor: '#4a90e2',
            borderWidth: 1,
            borderRadius: 3,
        }]
    },
    options: {
        responsive: true,
        plugins: { legend: { display: false } },
        scales: {
            y: { beginAtZero: true, ticks: { stepSize: 1, font: { size: 10 } } },
            x: { ticks: { font: { size: 9 }, maxRotation: 45 } }
        }
    }
});

<?php if ($rev_table_exists && count($monthly_revenue) > 0): ?>
// 월별 매출 차트
var revData = <?php echo json_encode($monthly_revenue); ?>;
new Chart(document.getElementById('revenueChart'), {
    type: 'line',
    data: {
        labels: revData.map(function(d){ return d.month; }),
        datasets: [{
            label: '매출 (원)',
            data: revData.map(function(d){ return d.amount; }),
            borderColor: '#27ae60',
            backgroundColor: 'rgba(39,174,96,.15)',
            borderWidth: 2,
            tension: .3,
            fill: true,
            pointRadius: 4,
            pointBackgroundColor: '#27ae60',
        }]
    },
    options: {
        responsive: true,
        plugins: { legend: { display: false } },
        scales: {
            y: { beginAtZero: true, ticks: { font: { size: 10 }, callback: function(v){ return (v/10000).toLocaleString() + '만'; } } },
            x: { ticks: { font: { size: 10 } } }
        }
    }
});
<?php endif; ?>

// 자동 새로고침 (30초)
var _autoRefreshTimer = null;
function toggleAutoRefresh(enabled) {
    clearInterval(_autoRefreshTimer);
    if (enabled) {
        _autoRefreshTimer = setInterval(function() { location.reload(); }, 30000);
    }
}
</script>

<?php include_once('./admin.tail.php'); ?>
