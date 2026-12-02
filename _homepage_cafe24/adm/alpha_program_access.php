<?php
/**
 * alpha_program_access.php — 프로그램 접속 통계 (v17.6 — 2026-05-21)
 * winnerstock 어드민에서 크롤링한 일별/월별 접속자 카운트 시각화.
 * 데이터: alpha_program_access 테이블 (dt, login_count).
 */
error_reporting(E_ALL & ~E_NOTICE & ~E_WARNING);
$sub_menu = '991400';
include_once('./_common.php');

$has = false;
$_r = sql_query("SHOW TABLES LIKE 'alpha_program_access'");
if (sql_num_rows($_r) > 0) $has = true;

$total_all = 0; $this_month = 0; $last30 = 0;
$daily90 = []; $monthly = []; $by_year = [];

if ($has) {
    $total_all = (int)sql_fetch("SELECT COALESCE(SUM(login_count),0) s FROM alpha_program_access")['s'];
    $this_month = (int)sql_fetch("SELECT COALESCE(SUM(login_count),0) s FROM alpha_program_access WHERE dt >= DATE_FORMAT(CURDATE(), '%Y-%m-01')")['s'];
    $last30 = (int)sql_fetch("SELECT COALESCE(SUM(login_count),0) s FROM alpha_program_access WHERE dt >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)")['s'];

    $r = sql_query("SELECT dt, login_count FROM alpha_program_access WHERE dt >= DATE_SUB(CURDATE(), INTERVAL 90 DAY) ORDER BY dt ASC");
    while ($row = sql_fetch_array($r)) $daily90[] = ['dt' => $row['dt'], 'cnt' => (int)$row['login_count']];

    $r = sql_query("SELECT DATE_FORMAT(dt, '%Y-%m') ym, SUM(login_count) s, COUNT(*) d FROM alpha_program_access GROUP BY ym ORDER BY ym ASC");
    while ($row = sql_fetch_array($r)) $monthly[] = ['ym' => $row['ym'], 'total' => (int)$row['s'], 'days' => (int)$row['d']];

    $r = sql_query("SELECT YEAR(dt) yy, SUM(login_count) s, COUNT(*) d FROM alpha_program_access GROUP BY yy ORDER BY yy ASC");
    while ($row = sql_fetch_array($r)) $by_year[] = ['yy' => $row['yy'], 'total' => (int)$row['s'], 'days' => (int)$row['d']];
}

$page_title = '프로그램 접속 통계';
include_once('./admin.head.php');
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js"></script>

<div class="amf-main" style="padding:20px;font-family:'Apple SD Gothic Neo',-apple-system,sans-serif;">
    <h2 class="amf-page-title" style="font-size:22px;font-weight:700;margin-bottom:4px;">📡 프로그램 접속 통계</h2>
    <p style="color:#666;font-size:13px;margin-bottom:18px;">
        winnerstock 어드민에서 크롤링한 알파시스템 프로그램 일별/월별 로그인 카운트
        <?= $has ? '' : '<span style="color:#e22;font-weight:600;">(테이블 미생성 — 동기화 대기)</span>' ?>
    </p>

    <div class="amf-kpi-grid" style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:20px;">
        <?php foreach ([
            ['📊','누적 로그인',         number_format($total_all),    '회','#4a90e2'],
            ['🆕','이번 달',             number_format($this_month),   '회','#7ed321'],
            ['📈','최근 30일',           number_format($last30),       '회','#f5a623'],
        ] as $k) { ?>
            <div style="background:#fff;border:1px solid #eee;border-radius:10px;padding:14px;border-left:4px solid <?= $k[4] ?>;">
                <div style="font-size:11px;color:#888;"><?= $k[0] ?> <?= $k[1] ?></div>
                <div style="font-size:22px;font-weight:700;margin-top:4px;"><?= $k[2] ?> <span style="font-size:12px;color:#888;font-weight:400;"><?= $k[3] ?></span></div>
            </div>
        <?php } ?>
    </div>

    <div style="background:#fff;border:1px solid #eee;border-radius:10px;padding:14px;margin-bottom:16px;">
        <h3 style="font-size:14px;margin-bottom:10px;">📅 최근 90일 일별 접속</h3>
        <canvas id="dailyChart" height="80"></canvas>
    </div>

    <div style="background:#fff;border:1px solid #eee;border-radius:10px;padding:14px;margin-bottom:16px;">
        <h3 style="font-size:14px;margin-bottom:10px;">📈 월별 추이 (전체 기간)</h3>
        <canvas id="monthlyChart" height="100"></canvas>
    </div>

    <div style="background:#fff;border:1px solid #eee;border-radius:10px;padding:14px;">
        <h3 style="font-size:14px;margin-bottom:10px;">📊 연도별 요약</h3>
        <table class="amf-table" style="width:100%;border-collapse:collapse;font-size:13px;">
            <thead>
            <tr style="background:#fafafa;border-bottom:2px solid #eee;">
                <th style="padding:10px 8px;text-align:left;">연도</th>
                <th style="padding:10px 8px;text-align:right;">총 접속</th>
                <th style="padding:10px 8px;text-align:right;">기록 일수</th>
                <th style="padding:10px 8px;text-align:right;">일평균</th>
            </tr>
            </thead>
            <tbody>
            <?php foreach ($by_year as $y):
                $avg = $y['days'] > 0 ? round($y['total'] / $y['days']) : 0; ?>
                <tr style="border-bottom:1px solid #f0f0f0;">
                    <td data-label="연도" style="padding:8px;font-weight:600;"><?= $y['yy'] ?> 년</td>
                    <td data-label="총접속" style="padding:8px;text-align:right;font-weight:600;color:#4a90e2;"><?= number_format($y['total']) ?></td>
                    <td data-label="기록일수" style="padding:8px;text-align:right;color:#666;"><?= $y['days'] ?> 일</td>
                    <td data-label="일평균" style="padding:8px;text-align:right;color:#666;"><?= number_format($avg) ?></td>
                </tr>
            <?php endforeach; ?>
            </tbody>
        </table>
    </div>
</div>

<script>
const daily = <?= json_encode($daily90) ?>;
const monthly = <?= json_encode($monthly) ?>;
if (daily.length) {
    new Chart(document.getElementById('dailyChart'), {
        type: 'line',
        data: {
            labels: daily.map(d => d.dt.slice(5)),
            datasets: [{
                label: '일별 로그인',
                data: daily.map(d => d.cnt),
                borderColor: '#4a90e2',
                backgroundColor: 'rgba(74,144,226,0.15)',
                tension: 0.3, fill: true, pointRadius: 1.5
            }]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: false }},
            scales: { y: { beginAtZero: true }}
        }
    });
}
if (monthly.length) {
    new Chart(document.getElementById('monthlyChart'), {
        type: 'bar',
        data: {
            labels: monthly.map(m => m.ym),
            datasets: [{
                label: '월별 로그인',
                data: monthly.map(m => m.total),
                backgroundColor: 'rgba(74,144,226,0.6)',
                borderColor: '#4a90e2',
                borderWidth: 1
            }]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: false }},
            scales: { y: { beginAtZero: true }}
        }
    });
}
</script>

<?php include_once('./admin.tail.php'); ?>
