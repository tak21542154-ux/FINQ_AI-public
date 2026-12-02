<?php
/**
 * alpha_analytics.php — 알파시스템 통계 분석
 * 방문자추이 · 가입추이 · 전략수익 · 고객등급 분포 Chart.js
 * 2026-03-25 / v1.2 — 기간 비교 테이블(7/30/90일) 추가 (2026-03-28)
 */
$sub_menu = '992500';
include_once('./_common.php');

// ─────────────────────────────────────────────
// 최근 30일 방문자 추이
// ─────────────────────────────────────────────
$visitor_labels = [];
$visitor_data   = [];
for ($d = 29; $d >= 0; $d--) {
    $date = date('Ymd', strtotime("-{$d} days"));
    $label = date('m/d', strtotime("-{$d} days"));
    $row = sql_fetch("SELECT vs_count FROM g5_visit_sum WHERE vs_date = '{$date}' LIMIT 1");
    $visitor_labels[] = $label;
    $visitor_data[]   = (int)($row['vs_count'] ?? 0);
}

// ─────────────────────────────────────────────
// 최근 30일 가입 추이
// ─────────────────────────────────────────────
$signup_labels = [];
$signup_data   = [];
for ($d = 29; $d >= 0; $d--) {
    $date = date('Y-m-d', strtotime("-{$d} days"));
    $label = date('m/d', strtotime("-{$d} days"));
    $row = sql_fetch("SELECT COUNT(*) as cnt FROM g5_member WHERE DATE(mb_datetime) = '{$date}'");
    $signup_labels[] = $label;
    $signup_data[]   = (int)($row['cnt'] ?? 0);
}

// ─────────────────────────────────────────────
// 라이센스 등급 분포
// ─────────────────────────────────────────────
$grade_data = ['trial' => 0, 'gold' => 0, 'platinum' => 0, 'diamond' => 0];
$check = sql_fetch("SHOW TABLES LIKE 'alpha_license'");
if ($check) {
    $result = sql_query("SELECT grade, COUNT(*) as cnt FROM alpha_license WHERE status = 'active' GROUP BY grade");
    while ($row = sql_fetch_array($result)) {
        $grade_data[$row['grade']] = (int)$row['cnt'];
    }
}

// ─────────────────────────────────────────────
// 체험신청 추이 (최근 30일)
// ─────────────────────────────────────────────
$trial_labels = [];
$trial_data   = [];
for ($d = 29; $d >= 0; $d--) {
    $date = date('Y-m-d', strtotime("-{$d} days"));
    $label = date('m/d', strtotime("-{$d} days"));
    $row = sql_fetch("SELECT COUNT(*) as cnt FROM g5_write_online WHERE wr_is_comment = 0 AND DATE(wr_datetime) = '{$date}'");
    $trial_labels[] = $label;
    $trial_data[]   = (int)($row['cnt'] ?? 0);
}

// ─────────────────────────────────────────────
// 활동 유형 분포 (오늘)
// ─────────────────────────────────────────────
$activity_type_data = [];
$check = sql_fetch("SHOW TABLES LIKE 'alpha_activity_log'");
if ($check) {
    $result = sql_query("SELECT al_type, COUNT(*) as cnt FROM alpha_activity_log WHERE DATE(al_created) = CURDATE() GROUP BY al_type ORDER BY cnt DESC");
    while ($row = sql_fetch_array($result)) {
        $activity_type_data[$row['al_type']] = (int)$row['cnt'];
    }
}

// ─────────────────────────────────────────────
// 주간 요약 (이번 주 vs 지난 주)
// ─────────────────────────────────────────────
$this_week_visitors = 0;
$last_week_visitors = 0;
for ($d = 0; $d < 7; $d++) {
    $tw = date('Ymd', strtotime("-{$d} days"));
    $lw = date('Ymd', strtotime("-" . ($d + 7) . " days"));
    $row = sql_fetch("SELECT vs_count FROM g5_visit_sum WHERE vs_date = '{$tw}' LIMIT 1");
    $this_week_visitors += (int)($row['vs_count'] ?? 0);
    $row = sql_fetch("SELECT vs_count FROM g5_visit_sum WHERE vs_date = '{$lw}' LIMIT 1");
    $last_week_visitors += (int)($row['vs_count'] ?? 0);
}
$visitor_wow = $last_week_visitors > 0
    ? round((($this_week_visitors - $last_week_visitors) / $last_week_visitors) * 100, 1)
    : 0;

$row = sql_fetch("SELECT COUNT(*) as cnt FROM g5_member WHERE mb_datetime >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)");
$this_week_signups = (int)($row['cnt'] ?? 0);
$row = sql_fetch("SELECT COUNT(*) as cnt FROM g5_member WHERE mb_datetime >= DATE_SUB(CURDATE(), INTERVAL 14 DAY) AND mb_datetime < DATE_SUB(CURDATE(), INTERVAL 7 DAY)");
$last_week_signups = (int)($row['cnt'] ?? 0);
$signup_wow = $last_week_signups > 0
    ? round((($this_week_signups - $last_week_signups) / $last_week_signups) * 100, 1)
    : 0;

// ─────────────────────────────────────────────
// 기간 비교 지표 (7 / 30 / 90일)
// ─────────────────────────────────────────────
function period_visitors($days_ago_start, $days_ago_end) {
    $total = 0;
    for ($d = $days_ago_end; $d >= $days_ago_start; $d--) {
        $date = date('Ymd', strtotime("-{$d} days"));
        $row = sql_fetch("SELECT vs_count FROM g5_visit_sum WHERE vs_date = '{$date}' LIMIT 1");
        $total += (int)($row['vs_count'] ?? 0);
    }
    return $total;
}

$periods = [
    ['label' => '7일',  'days' => 7,  'cur_start' => 6,  'cur_end' => 0,  'prev_start' => 13, 'prev_end' => 7],
    ['label' => '30일', 'days' => 30, 'cur_start' => 29, 'cur_end' => 0,  'prev_start' => 59, 'prev_end' => 30],
    ['label' => '90일', 'days' => 90, 'cur_start' => 89, 'cur_end' => 0,  'prev_start' => 179, 'prev_end' => 90],
];

$comparison = [];
foreach ($periods as $p) {
    $vis_cur  = period_visitors($p['cur_end'],  $p['cur_start']);
    $vis_prev = period_visitors($p['prev_end'], $p['prev_start']);
    $vis_chg  = $vis_prev > 0 ? round(($vis_cur - $vis_prev) / $vis_prev * 100, 1) : 0;

    $cur_d_start = date('Y-m-d', strtotime("-{$p['cur_start']} days"));
    $prev_d_start = date('Y-m-d', strtotime("-{$p['prev_start']} days"));
    $prev_d_end   = date('Y-m-d', strtotime("-{$p['prev_end']} days"));

    $sign_cur  = sql_fetch("SELECT COUNT(*) as cnt FROM g5_member WHERE mb_datetime >= '{$cur_d_start}'");
    $sign_prev = sql_fetch("SELECT COUNT(*) as cnt FROM g5_member WHERE mb_datetime >= '{$prev_d_start}' AND mb_datetime < '{$prev_d_end}'");
    $sign_cur  = (int)($sign_cur['cnt']  ?? 0);
    $sign_prev = (int)($sign_prev['cnt'] ?? 0);
    $sign_chg  = $sign_prev > 0 ? round(($sign_cur - $sign_prev) / $sign_prev * 100, 1) : 0;

    $trial_cur  = sql_fetch("SELECT COUNT(*) as cnt FROM g5_write_online WHERE wr_is_comment = 0 AND wr_datetime >= '{$cur_d_start}'");
    $trial_prev = sql_fetch("SELECT COUNT(*) as cnt FROM g5_write_online WHERE wr_is_comment = 0 AND wr_datetime >= '{$prev_d_start}' AND wr_datetime < '{$prev_d_end}'");
    $trial_cur  = (int)($trial_cur['cnt']  ?? 0);
    $trial_prev = (int)($trial_prev['cnt'] ?? 0);
    $trial_chg  = $trial_prev > 0 ? round(($trial_cur - $trial_prev) / $trial_prev * 100, 1) : 0;

    $comparison[] = [
        'label'     => $p['label'],
        'vis_cur'   => $vis_cur,   'vis_prev' => $vis_prev,  'vis_chg'  => $vis_chg,
        'sign_cur'  => $sign_cur,  'sign_prev' => $sign_prev, 'sign_chg' => $sign_chg,
        'trial_cur' => $trial_cur, 'trial_prev' => $trial_prev, 'trial_chg' => $trial_chg,
    ];
}

$page_title = '통계 분석';
include_once('./admin.head.php');
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">

<link rel="stylesheet" href="./css/admin_extend_alpha.css">
<script src="https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js"></script>

<div class="alpha-dash">

    <!-- 페이지 헤더 -->
    <div class="alpha-page-header">
        <div class="alpha-page-header__inner">
            <h2 class="alpha-page-title">📈 통계 분석</h2>
            <p class="alpha-page-subtitle">방문자 · 가입 · 체험신청 · 등급분포 · 활동 통계</p>
        </div>
        <div class="alpha-page-time">
            <span class="time-badge">🕐 <?php echo date('Y-m-d H:i'); ?> 기준</span>
            <button onclick="location.reload()" class="btn-refresh">⟳ 새로고침</button>
        </div>
    </div>

    <!-- 주간 요약 -->
    <div class="alpha-kpi-grid" style="grid-template-columns:repeat(4,1fr);margin-bottom:28px;">
        <div class="alpha-kpi alpha-kpi--blue">
            <div class="alpha-kpi__icon">👁️</div>
            <div class="alpha-kpi__body">
                <div class="alpha-kpi__label">이번 주 방문</div>
                <div class="alpha-kpi__val"><?php echo number_format($this_week_visitors); ?></div>
                <div class="alpha-kpi__sub" style="color:<?php echo $visitor_wow >= 0 ? '#27ae60' : '#e74c3c'; ?>">
                    WoW <?php echo ($visitor_wow >= 0 ? '+' : '') . $visitor_wow; ?>%
                </div>
            </div>
        </div>
        <div class="alpha-kpi alpha-kpi--primary">
            <div class="alpha-kpi__icon">👤</div>
            <div class="alpha-kpi__body">
                <div class="alpha-kpi__label">이번 주 가입</div>
                <div class="alpha-kpi__val"><?php echo number_format($this_week_signups); ?></div>
                <div class="alpha-kpi__sub" style="color:<?php echo $signup_wow >= 0 ? '#27ae60' : '#e74c3c'; ?>">
                    WoW <?php echo ($signup_wow >= 0 ? '+' : '') . $signup_wow; ?>%
                </div>
            </div>
        </div>
        <div class="alpha-kpi alpha-kpi--orange">
            <div class="alpha-kpi__icon">📊</div>
            <div class="alpha-kpi__body">
                <div class="alpha-kpi__label">라이센스 합계</div>
                <div class="alpha-kpi__val"><?php echo number_format(array_sum($grade_data)); ?></div>
                <div class="alpha-kpi__sub">활성 라이센스</div>
            </div>
        </div>
        <div class="alpha-kpi alpha-kpi--green">
            <div class="alpha-kpi__icon">💎</div>
            <div class="alpha-kpi__body">
                <div class="alpha-kpi__label">다이아 고객</div>
                <div class="alpha-kpi__val"><?php echo number_format($grade_data['diamond']); ?></div>
                <div class="alpha-kpi__sub">최상위 등급</div>
            </div>
        </div>
    </div>

    <!-- 기간 비교 테이블 -->
    <div style="background:#fff;border-radius:12px;padding:20px;margin-bottom:24px;box-shadow:0 2px 8px rgba(0,0,0,.06);">
        <div style="font-size:14px;font-weight:700;color:#333;margin-bottom:14px;padding-bottom:8px;border-bottom:2px solid #c01535;">📊 기간 비교 (현재 vs 직전 동일 기간)</div>
        <div style="overflow-x:auto;">
            <table style="width:100%;border-collapse:collapse;font-size:13px;">
                <thead>
                    <tr style="background:#f5f7fb;">
                        <th style="padding:10px 12px;text-align:left;font-weight:600;color:#555;border-bottom:1px solid #e3e6ef;">구분</th>
                        <th style="padding:10px 12px;text-align:right;font-weight:600;color:#555;border-bottom:1px solid #e3e6ef;">현재 기간</th>
                        <th style="padding:10px 12px;text-align:right;font-weight:600;color:#555;border-bottom:1px solid #e3e6ef;">직전 기간</th>
                        <th style="padding:10px 12px;text-align:center;font-weight:600;color:#555;border-bottom:1px solid #e3e6ef;">변화율</th>
                    </tr>
                </thead>
                <tbody>
                <?php foreach ($comparison as $c):
                    $metrics = [
                        ['방문자 (' . $c['label'] . ')', $c['vis_cur'],   $c['vis_prev'],   $c['vis_chg']],
                        ['신규가입 (' . $c['label'] . ')', $c['sign_cur'], $c['sign_prev'],  $c['sign_chg']],
                        ['체험신청 (' . $c['label'] . ')', $c['trial_cur'],$c['trial_prev'], $c['trial_chg']],
                    ];
                    foreach ($metrics as $m):
                        $chg = $m[3];
                        $arrow = $chg > 0 ? '▲' : ($chg < 0 ? '▼' : '—');
                        $color = $chg > 0 ? '#27ae60' : ($chg < 0 ? '#e74c3c' : '#888');
                ?>
                <tr style="border-bottom:1px solid #f0f2f7;">
                    <td style="padding:9px 12px;font-weight:600;color:#333;"><?php echo htmlspecialchars($m[0]); ?></td>
                    <td style="padding:9px 12px;text-align:right;font-weight:700;"><?php echo number_format($m[1]); ?></td>
                    <td style="padding:9px 12px;text-align:right;color:#888;"><?php echo number_format($m[2]); ?></td>
                    <td style="padding:9px 12px;text-align:center;font-weight:700;color:<?php echo $color; ?>;">
                        <?php echo $arrow . ' ' . ($chg >= 0 ? '+' : '') . $chg; ?>%
                    </td>
                </tr>
                <?php endforeach; ?>
                <?php endforeach; ?>
                </tbody>
            </table>
        </div>
    </div>

    <!-- ── 차트 그리드 ── -->
    <div class="alpha-chart-grid">

        <!-- 방문자 추이 -->
        <div class="alpha-chart-card alpha-chart-card--wide">
            <div class="alpha-chart-card__title">👁️ 방문자 추이 (30일)</div>
            <canvas id="chartVisitor" height="180"></canvas>
        </div>

        <!-- 가입 추이 -->
        <div class="alpha-chart-card">
            <div class="alpha-chart-card__title">👤 가입 추이 (30일)</div>
            <canvas id="chartSignup" height="180"></canvas>
        </div>

        <!-- 체험신청 추이 -->
        <div class="alpha-chart-card">
            <div class="alpha-chart-card__title">📋 체험신청 추이 (30일)</div>
            <canvas id="chartTrial" height="180"></canvas>
        </div>

        <!-- 등급 분포 -->
        <div class="alpha-chart-card">
            <div class="alpha-chart-card__title">🏅 라이센스 등급 분포</div>
            <canvas id="chartGrade" height="180"></canvas>
        </div>

        <!-- 활동 유형 분포 -->
        <div class="alpha-chart-card">
            <div class="alpha-chart-card__title">📋 오늘 활동 유형 분포</div>
            <canvas id="chartActivity" height="180"></canvas>
        </div>

    </div>

</div><!-- /.alpha-dash -->

<style>
.alpha-chart-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 18px;
    margin-bottom: 32px;
}
.alpha-chart-card {
    background: #fff;
    border-radius: 12px;
    padding: 20px;
    box-shadow: 0 2px 8px rgba(0,0,0,.06);
}
.alpha-chart-card--wide {
    grid-column: 1 / -1;
    background: #fff;
    border-radius: 12px;
    padding: 20px;
    box-shadow: 0 2px 8px rgba(0,0,0,.06);
}
.alpha-chart-card__title {
    font-size: 14px;
    font-weight: 700;
    color: #333;
    margin-bottom: 14px;
    padding-bottom: 8px;
    border-bottom: 2px solid #c01535;
}
@media (max-width: 768px) {
    .alpha-chart-grid { grid-template-columns: 1fr; }
    .alpha-chart-card--wide { grid-column: 1; }
}
</style>

<script>
const brandRed = '#c01535';
const brandRedLight = 'rgba(192,21,53,0.15)';

// 방문자 추이
new Chart(document.getElementById('chartVisitor'), {
    type: 'line',
    data: {
        labels: <?php echo json_encode($visitor_labels); ?>,
        datasets: [{
            label: '방문자',
            data: <?php echo json_encode($visitor_data); ?>,
            borderColor: brandRed,
            backgroundColor: brandRedLight,
            fill: true,
            tension: 0.3,
            pointRadius: 2,
            borderWidth: 2
        }]
    },
    options: {
        responsive: true,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true }, x: { ticks: { maxTicksLimit: 10 } } }
    }
});

// 가입 추이
new Chart(document.getElementById('chartSignup'), {
    type: 'bar',
    data: {
        labels: <?php echo json_encode($signup_labels); ?>,
        datasets: [{
            label: '신규가입',
            data: <?php echo json_encode($signup_data); ?>,
            backgroundColor: brandRed,
            borderRadius: 4
        }]
    },
    options: {
        responsive: true,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } }, x: { ticks: { maxTicksLimit: 10 } } }
    }
});

// 체험신청 추이
new Chart(document.getElementById('chartTrial'), {
    type: 'bar',
    data: {
        labels: <?php echo json_encode($trial_labels); ?>,
        datasets: [{
            label: '체험신청',
            data: <?php echo json_encode($trial_data); ?>,
            backgroundColor: '#e67e22',
            borderRadius: 4
        }]
    },
    options: {
        responsive: true,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } }, x: { ticks: { maxTicksLimit: 10 } } }
    }
});

// 등급 분포
new Chart(document.getElementById('chartGrade'), {
    type: 'doughnut',
    data: {
        labels: ['체험', '🥇 골드', '🏆 플래티넘', '💎 다이아'],
        datasets: [{
            data: [<?php echo $grade_data['trial']; ?>, <?php echo $grade_data['gold']; ?>, <?php echo $grade_data['platinum']; ?>, <?php echo $grade_data['diamond']; ?>],
            backgroundColor: ['#95a5a6', '#f1c40f', '#8e44ad', '#3498db'],
            borderWidth: 2,
            borderColor: '#fff'
        }]
    },
    options: {
        responsive: true,
        plugins: {
            legend: { position: 'bottom', labels: { font: { size: 12 } } }
        }
    }
});

// 활동 유형 분포
const actLabels = <?php echo json_encode(array_keys($activity_type_data)); ?>;
const actData = <?php echo json_encode(array_values($activity_type_data)); ?>;
const actColors = {
    login: '#4a90e2', logout: '#95a5a6', strategy_start: '#27ae60', strategy_stop: '#e67e22',
    trade_buy: '#2ecc71', trade_sell: '#e74c3c', trade_error: '#c0392b',
    setting_change: '#8e44ad', api_call: '#3498db', alarm: '#f39c12'
};
new Chart(document.getElementById('chartActivity'), {
    type: 'doughnut',
    data: {
        labels: actLabels.map(l => ({
            login:'로그인', logout:'로그아웃', strategy_start:'전략시작', strategy_stop:'전략중지',
            trade_buy:'매수', trade_sell:'매도', trade_error:'오류', setting_change:'설정변경',
            api_call:'API', alarm:'알림'
        }[l] || l)),
        datasets: [{
            data: actData,
            backgroundColor: actLabels.map(l => actColors[l] || '#999'),
            borderWidth: 2,
            borderColor: '#fff'
        }]
    },
    options: {
        responsive: true,
        plugins: {
            legend: { position: 'bottom', labels: { font: { size: 11 } } }
        }
    }
});
</script>

<?php include_once('./admin.tail.php'); ?>
