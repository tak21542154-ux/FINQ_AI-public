<?php
/**
 * alpha_profit.php v2.1 — 수익 통계 고도화
 * DB 직접 연동 + Chart.js + 회원별/전략별/월별 통계
 * 2026-03-28 / 2026-07-08: 가짜 샘플·rand() 폴백 제거(§178) — API(실집계)·DB 데이터만 표시
 */
$sub_menu = '992200';
include_once('./_common.php');

// 환경설정(data/alpha_env.php) — API URL + 서버-서버 공유키
$env_file = __DIR__ . '/../data/alpha_env.php';
if (file_exists($env_file)) include_once($env_file);

$api_base_url = defined('ALPHA_API_URL') ? ALPHA_API_URL : 'http://localhost:8000';
$api_key = defined('ALPHA_API_KEY') ? ALPHA_API_KEY : (getenv('ALPHA_API_KEY') ?: '');

// ── alpha_trade_history 테이블 자동 생성 ──────────────────────
$check = sql_fetch("SHOW TABLES LIKE 'alpha_trade_history'");
if (!$check) {
    sql_query("CREATE TABLE alpha_trade_history (
        th_id BIGINT AUTO_INCREMENT PRIMARY KEY,
        mb_id VARCHAR(100) NOT NULL DEFAULT '',
        th_symbol VARCHAR(30) NOT NULL DEFAULT '',
        th_strategy VARCHAR(100) NOT NULL DEFAULT '',
        th_type ENUM('buy','sell') NOT NULL DEFAULT 'buy',
        th_price DECIMAL(18,2) NOT NULL DEFAULT 0,
        th_quantity INT NOT NULL DEFAULT 0,
        th_pnl DECIMAL(18,2) NOT NULL DEFAULT 0,
        th_pnl_rate DECIMAL(8,4) NOT NULL DEFAULT 0,
        th_broker VARCHAR(50) NOT NULL DEFAULT '',
        th_status ENUM('done','pending','error') NOT NULL DEFAULT 'done',
        th_created DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_mb (mb_id),
        INDEX idx_strategy (th_strategy),
        INDEX idx_created (th_created),
        INDEX idx_symbol (th_symbol)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

// ── API 시도 ──────────────────────────────────────────────────
$api_ok = false;
$api_profit = null;

// 공유키(ALPHA_API_KEY = 백엔드 CAFE24_API_KEY) 인증 — 없으면 백엔드가 401 → DB 폴백
$profit_url = "{$api_base_url}/api/admin/profit" . ($api_key ? ('?key=' . urlencode($api_key)) : '');
$ch = curl_init($profit_url);
curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 3, CURLOPT_CONNECTTIMEOUT => 2]);
$resp = curl_exec($ch);
$code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);
if ($code === 200 && $resp) {
    $api_profit = json_decode($resp, true);
    if ($api_profit) $api_ok = true;
}

// ── DB 직접 조회 ──────────────────────────────────────────────

// 1. 회원별 수익 TOP 10 (alpha_trade_history 또는 alpha_license 기반)
$member_rank = [];
if ($api_ok && !empty($api_profit['member_rank'])) {
    $member_rank = $api_profit['member_rank'];
} else {
    // alpha_trade_history DB 조회
    $has_history = sql_fetch("SELECT COUNT(*) as cnt FROM alpha_trade_history");
    if ($has_history['cnt'] > 0) {
        $res = sql_query("
            SELECT mb_id,
                   SUM(th_pnl) as total_profit,
                   AVG(th_pnl_rate) as roi,
                   SUM(CASE WHEN th_pnl > 0 THEN 1 ELSE 0 END) / COUNT(*) * 100 as win_rate,
                   COUNT(*) as trades
            FROM alpha_trade_history
            WHERE th_status = 'done'
            GROUP BY mb_id
            ORDER BY total_profit DESC
            LIMIT 10
        ");
        $rank = 1;
        while ($row = sql_fetch_array($res)) {
            $member_rank[] = [
                'rank' => $rank++,
                'name' => $row['mb_id'],
                'total_profit' => (float)$row['total_profit'],
                'roi' => round((float)$row['roi'], 1),
                'win_rate' => round((float)$row['win_rate']),
                'trades' => (int)$row['trades'],
            ];
        }
    }
    // 데이터 없으면 빈 목록 유지 — 가짜 샘플 표시 금지(§178)
}

// 2. 전략별 성과
$strategy_perf = [];
if ($api_ok && !empty($api_profit['strategy_perf'])) {
    $strategy_perf = $api_profit['strategy_perf'];
} else {
    $has_history = sql_fetch("SELECT COUNT(*) as cnt FROM alpha_trade_history");
    if ($has_history['cnt'] > 0) {
        $res = sql_query("
            SELECT th_strategy as strategy,
                   AVG(th_pnl_rate) as roi,
                   SUM(CASE WHEN th_pnl > 0 THEN 1 ELSE 0 END) / COUNT(*) * 100 as win_rate,
                   MIN(th_pnl_rate) as max_dd,
                   COUNT(*) as trades
            FROM alpha_trade_history
            WHERE th_status = 'done'
            GROUP BY th_strategy
            ORDER BY roi DESC
            LIMIT 8
        ");
        while ($row = sql_fetch_array($res)) {
            $strategy_perf[] = [
                'strategy' => $row['strategy'],
                'roi' => round((float)$row['roi'], 1),
                'win_rate' => round((float)$row['win_rate']),
                'max_dd' => round((float)$row['max_dd'], 1),
                'sharpe' => round((float)$row['roi'] / max(1, abs((float)$row['max_dd'])) * 0.3, 1),
            ];
        }
    }
    // 데이터 없으면 빈 목록 유지 — 가짜 샘플 표시 금지(§178)
}

// 3. 월별 매출 (alpha_payment 테이블)
$monthly_sales = [];
if ($api_ok && !empty($api_profit['monthly_sales'])) {
    $monthly_sales = $api_profit['monthly_sales'];
} else {
    $pay_exists = sql_fetch("SHOW TABLES LIKE 'alpha_payment'");
    if ($pay_exists) {
        for ($i = 5; $i >= 0; $i--) {
            $m_key   = date('Y-m', strtotime("-{$i} months"));
            $m_start = date('Y-m-01', strtotime("-{$i} months"));
            $m_end   = date('Y-m-t', strtotime("-{$i} months")) . ' 23:59:59';
            $rr = sql_fetch("SELECT COUNT(*) as cnt, COALESCE(SUM(pay_amount),0) as revenue FROM alpha_payment WHERE pay_created >= '{$m_start}' AND pay_created <= '{$m_end}' AND pay_status NOT IN ('refund','cancel')");
            $new_cnt = sql_fetch("SELECT COUNT(*) as cnt FROM alpha_payment WHERE pay_created >= '{$m_start}' AND pay_created <= '{$m_end}' AND pay_status = 'paid'");
            $churn   = sql_fetch("SELECT COUNT(*) as cnt FROM alpha_payment WHERE pay_created >= '{$m_start}' AND pay_created <= '{$m_end}' AND pay_status = 'cancel'");
            $monthly_sales[] = [
                'month' => $m_key,
                'license_count' => (int)$rr['cnt'],
                'revenue' => (int)$rr['revenue'],
                'new' => (int)$new_cnt['cnt'],
                'churn' => (int)$churn['cnt'],
            ];
        }
    }
    // 데이터 없으면 빈 목록 유지 — 가짜 샘플 표시 금지(§178)
}

// 4. 최근 30일 일별 PnL (alpha_trade_history)
$daily_pnl_labels = [];
$daily_pnl_data   = [];
$has_history = sql_fetch("SELECT COUNT(*) as cnt FROM alpha_trade_history");
if ($has_history['cnt'] > 0) {
    for ($i = 29; $i >= 0; $i--) {
        $d = date('Y-m-d', strtotime("-{$i} days"));
        $row = sql_fetch("SELECT COALESCE(SUM(th_pnl),0) as pnl FROM alpha_trade_history WHERE DATE(th_created) = '{$d}' AND th_status = 'done'");
        $daily_pnl_labels[] = date('m/d', strtotime("-{$i} days"));
        $daily_pnl_data[]   = round((float)$row['pnl']);
    }
}
// 거래 데이터 없으면 차트 비움 — rand() 가짜 PnL 표시 금지(§178)

// KPI 요약
$total_revenue       = array_sum(array_column($monthly_sales, 'revenue'));
$latest_month        = end($monthly_sales);
$total_pnl           = array_sum($daily_pnl_data);
$max_roi_strategy    = $strategy_perf ? array_reduce($strategy_perf, function($c, $i) {
    return ($c === null || $i['roi'] > $c['roi']) ? $i : $c;
}, null) : null;

$page_title = '수익 통계';
include_once('./admin.head.php');
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<script src="https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js"></script>
<style>
.alpha-wrap { max-width: 1260px; margin: 0 auto; padding: 24px 16px; }
.alpha-kpi-wrap { display: flex; gap: 16px; margin-bottom: 24px; flex-wrap: wrap; }
.alpha-kpi-card { flex: 1; min-width: 155px; background: #fff; border: 1px solid #dde3ec; border-radius: 8px; padding: 20px 22px; box-shadow: 0 1px 4px rgba(0,0,0,.06); }
.alpha-kpi-card .kpi-label { font-size: 12px; color: #888; font-weight: 600; letter-spacing: .04em; margin-bottom: 6px; }
.alpha-kpi-card .kpi-value { font-size: 24px; font-weight: 700; color: #222; }
.alpha-kpi-card .kpi-sub { font-size: 12px; color: #aaa; margin-top: 4px; }
.alpha-section { background: #fff; border: 1px solid #dde3ec; border-radius: 8px; padding: 20px; margin-bottom: 20px; }
.alpha-section h3 { font-size: 15px; font-weight: 700; margin: 0 0 16px; padding-bottom: 10px; border-bottom: 1px solid #eef0f5; color: #333; }
.alpha-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.alpha-table th { background: #f5f7fb; padding: 10px 12px; text-align: left; font-weight: 600; color: #555; border-bottom: 1px solid #e3e6ef; }
.alpha-table td { padding: 9px 12px; border-bottom: 1px solid #f0f2f7; color: #333; vertical-align: middle; }
.alpha-table tr:hover td { background: #fafbff; }
.rank-badge { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; border-radius: 50%; font-size: 12px; font-weight: 700; }
.rank-1 { background: #ffd700; color: #7a4f00; }
.rank-2 { background: #c0c0c0; color: #444; }
.rank-3 { background: #cd7f32; color: #fff; }
.rank-n { background: #f3f4f6; color: #6b7280; }
.api-notice { display: inline-block; background: #fff3cd; color: #856404; font-size: 11px; padding: 3px 10px; border-radius: 4px; margin-bottom: 12px; }
.api-live   { display: inline-block; background: #e6f7ef; color: #1a7a4a; font-size: 11px; padding: 3px 10px; border-radius: 4px; margin-bottom: 12px; }
.bar-wrap { background: #e8f0fe; border-radius: 8px; height: 8px; width: 100px; display: inline-block; vertical-align: middle; }
.bar-fill { background: #1a56db; height: 8px; border-radius: 8px; }
.bar-fill-green { background: #1a7a4a; }
.pos { color: #b91c1c; font-weight: 600; }
.neg { color: #1a56db; font-weight: 600; }
.chart-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 20px; }
.chart-box { background: #fff; border: 1px solid #dde3ec; border-radius: 8px; padding: 18px; }
.chart-box h4 { font-size: 14px; font-weight: 700; margin: 0 0 12px; color: #333; }
@media(max-width:768px){ .chart-grid { grid-template-columns: 1fr; } }
</style>

<div class="alpha-wrap">
    <h2 style="font-size:20px;font-weight:700;margin-bottom:4px;">💰 수익 통계</h2>
    <p style="color:#888;font-size:13px;margin-bottom:20px;">회원별 수익 순위 · 전략별 성과 · 월별 매출 · PnL 추이</p>

    <?php if ($api_ok): ?>
    <span class="api-live">✅ API 서버 연결됨</span>
    <?php else: ?>
    <span class="api-notice">⚠️ API 미연결 — 홈페이지 DB 데이터만 표시 (데이터 없으면 빈 화면)</span>
    <?php endif; ?>

    <!-- KPI -->
    <div class="alpha-kpi-wrap">
        <div class="alpha-kpi-card">
            <div class="kpi-label">이번달 라이센스</div>
            <div class="kpi-value"><?= $latest_month ? number_format($latest_month['license_count']) : 0 ?>개</div>
            <div class="kpi-sub">활성 구독</div>
        </div>
        <div class="alpha-kpi-card">
            <div class="kpi-label">이번달 매출</div>
            <div class="kpi-value" style="color:#1a7a4a;"><?= $latest_month ? number_format($latest_month['revenue']) : 0 ?>원</div>
            <div class="kpi-sub"><?= $latest_month ? $latest_month['month'] : '' ?></div>
        </div>
        <div class="alpha-kpi-card">
            <div class="kpi-label">누적 매출</div>
            <div class="kpi-value" style="color:#1a56db;"><?= number_format($total_revenue) ?>원</div>
            <div class="kpi-sub">6개월 합산</div>
        </div>
        <div class="alpha-kpi-card">
            <div class="kpi-label">최고 전략 ROI</div>
            <div class="kpi-value" style="color:#b91c1c;"><?= $max_roi_strategy ? '+' . $max_roi_strategy['roi'] . '%' : '-' ?></div>
            <div class="kpi-sub"><?= $max_roi_strategy ? htmlspecialchars($max_roi_strategy['strategy']) : '' ?></div>
        </div>
        <div class="alpha-kpi-card">
            <div class="kpi-label">30일 총 PnL</div>
            <div class="kpi-value" style="color:<?= $total_pnl >= 0 ? '#b91c1c' : '#1a56db'; ?>"><?= ($total_pnl >= 0 ? '+' : '') . number_format($total_pnl) ?>원</div>
            <div class="kpi-sub">수익 합산</div>
        </div>
    </div>

    <!-- 차트 그리드 -->
    <div class="chart-grid">
        <div class="chart-box" style="grid-column:1/-1;">
            <h4>📈 30일 일별 PnL 추이</h4>
            <canvas id="pnlChart" height="120"></canvas>
        </div>
        <div class="chart-box">
            <h4>💰 월별 매출 Bar</h4>
            <canvas id="revenueChart" height="200"></canvas>
        </div>
        <div class="chart-box">
            <h4>📊 신규/해지 추이</h4>
            <canvas id="churnChart" height="200"></canvas>
        </div>
    </div>

    <!-- 회원별 수익 순위 -->
    <div class="alpha-section">
        <h3>🏆 회원별 수익 순위 (TOP 10)</h3>
        <table class="alpha-table">
            <thead>
                <tr><th>순위</th><th>회원</th><th>총 수익</th><th>ROI</th><th>승률</th><th>거래수</th></tr>
            </thead>
            <tbody>
            <?php if (empty($member_rank)): ?>
            <tr><td colspan="6" style="text-align:center;color:#999;padding:24px;">거래 데이터 없음 — 백엔드 push-trades 실행 후 표시됩니다</td></tr>
            <?php endif; ?>
            <?php foreach ($member_rank as $m):
                $rank = (int)$m['rank'];
                $rank_cls = $rank === 1 ? 'rank-1' : ($rank === 2 ? 'rank-2' : ($rank === 3 ? 'rank-3' : 'rank-n'));
                $pnl_color = $m['total_profit'] >= 0 ? 'pos' : 'neg';
            ?>
            <tr>
                <td><span class="rank-badge <?= $rank_cls ?>"><?= $rank ?></span></td>
                <td style="font-weight:600;"><?= htmlspecialchars($m['name']) ?></td>
                <td class="<?= $pnl_color ?>"><?= ($m['total_profit']>=0?'+':'') . number_format($m['total_profit']) ?>원</td>
                <td>
                    <span class="<?= $m['roi']>=0?'pos':'neg' ?>"><?= ($m['roi']>=0?'+':'') . $m['roi'] ?>%</span>
                    <div class="bar-wrap"><div class="bar-fill" style="width:<?= min(100, abs($m['roi']) * 2) ?>%"></div></div>
                </td>
                <td>
                    <?= $m['win_rate'] ?>%
                    <div class="bar-wrap"><div class="bar-fill bar-fill-green" style="width:<?= $m['win_rate'] ?>%"></div></div>
                </td>
                <td><?= number_format($m['trades']) ?></td>
            </tr>
            <?php endforeach; ?>
            </tbody>
        </table>
    </div>

    <!-- 전략별 성과 -->
    <div class="alpha-section">
        <h3>📈 전략별 성과 비교</h3>
        <table class="alpha-table">
            <thead>
                <tr><th>전략</th><th>ROI</th><th>승률</th><th>최대 낙폭</th><th>샤프 비율</th></tr>
            </thead>
            <tbody>
            <?php if (empty($strategy_perf)): ?>
            <tr><td colspan="5" style="text-align:center;color:#999;padding:24px;">전략 성과 데이터 없음</td></tr>
            <?php endif; ?>
            <?php foreach ($strategy_perf as $s): ?>
            <tr>
                <td style="font-weight:600;"><?= htmlspecialchars($s['strategy']) ?></td>
                <td class="<?= $s['roi']>=0?'pos':'neg' ?>"><?= ($s['roi']>=0?'+':'') . $s['roi'] ?>%</td>
                <td>
                    <?= $s['win_rate'] ?>%
                    <div class="bar-wrap"><div class="bar-fill bar-fill-green" style="width:<?= $s['win_rate'] ?>%"></div></div>
                </td>
                <td class="neg"><?= $s['max_dd'] ?>%</td>
                <td style="font-weight:600;"><?= $s['sharpe'] ?></td>
            </tr>
            <?php endforeach; ?>
            </tbody>
        </table>
    </div>

    <!-- 월별 매출 테이블 -->
    <div class="alpha-section">
        <h3>📅 월별 매출 현황</h3>
        <table class="alpha-table">
            <thead>
                <tr><th>월</th><th>라이센스</th><th>매출</th><th>신규</th><th>해지</th><th>순증</th></tr>
            </thead>
            <tbody>
            <?php if (empty($monthly_sales)): ?>
            <tr><td colspan="6" style="text-align:center;color:#999;padding:24px;">매출 데이터 없음 (alpha_payment 테이블 비어있음)</td></tr>
            <?php endif; ?>
            <?php foreach (array_reverse($monthly_sales) as $ms):
                $net = $ms['new'] - $ms['churn'];
            ?>
            <tr>
                <td style="font-weight:600;"><?= htmlspecialchars($ms['month']) ?></td>
                <td><?= number_format($ms['license_count']) ?></td>
                <td class="pos"><?= number_format($ms['revenue']) ?>원</td>
                <td style="color:#1a7a4a;">+<?= $ms['new'] ?></td>
                <td style="color:#b91c1c;">-<?= $ms['churn'] ?></td>
                <td style="font-weight:700;color:<?= $net>=0?'#1a7a4a':'#b91c1c'; ?>"><?= ($net>=0?'+':'').$net ?></td>
            </tr>
            <?php endforeach; ?>
            </tbody>
        </table>
    </div>
</div>

<script>
// 30일 PnL 차트
var pnlLabels = <?= json_encode($daily_pnl_labels) ?>;
var pnlData   = <?= json_encode($daily_pnl_data) ?>;
new Chart(document.getElementById('pnlChart'), {
    type: 'bar',
    data: {
        labels: pnlLabels,
        datasets: [{
            label: 'PnL',
            data: pnlData,
            backgroundColor: pnlData.map(function(v){ return v >= 0 ? 'rgba(185,28,28,.6)' : 'rgba(26,86,219,.5)'; }),
            borderRadius: 3,
        }]
    },
    options: {
        responsive: true,
        plugins: { legend: { display: false } },
        scales: {
            y: { ticks: { callback: function(v){ return (v/10000).toLocaleString()+'만'; }, font: { size: 10 } } },
            x: { ticks: { font: { size: 9 }, maxTicksLimit: 15 } }
        }
    }
});

// 월별 매출 Bar
var revLabels  = <?= json_encode(array_column($monthly_sales, 'month')) ?>;
var revData    = <?= json_encode(array_column($monthly_sales, 'revenue')) ?>;
new Chart(document.getElementById('revenueChart'), {
    type: 'bar',
    data: {
        labels: revLabels,
        datasets: [{
            label: '매출',
            data: revData,
            backgroundColor: 'rgba(26,122,74,.65)',
            borderRadius: 4,
        }]
    },
    options: {
        responsive: true,
        plugins: { legend: { display: false } },
        scales: {
            y: { ticks: { callback: function(v){ return (v/10000).toLocaleString()+'만'; }, font: { size: 10 } } },
            x: { ticks: { font: { size: 10 } } }
        }
    }
});

// 신규/해지 차트
var newData   = <?= json_encode(array_column($monthly_sales, 'new')) ?>;
var churnData = <?= json_encode(array_column($monthly_sales, 'churn')) ?>;
new Chart(document.getElementById('churnChart'), {
    type: 'line',
    data: {
        labels: revLabels,
        datasets: [
            {
                label: '신규',
                data: newData,
                borderColor: '#1a7a4a',
                backgroundColor: 'rgba(26,122,74,.1)',
                borderWidth: 2,
                tension: .3,
                fill: false,
                pointRadius: 4,
            },
            {
                label: '해지',
                data: churnData,
                borderColor: '#b91c1c',
                backgroundColor: 'rgba(185,28,28,.1)',
                borderWidth: 2,
                tension: .3,
                fill: false,
                pointRadius: 4,
            }
        ]
    },
    options: {
        responsive: true,
        plugins: { legend: { position: 'bottom', labels: { font: { size: 11 } } } },
        scales: {
            y: { beginAtZero: true, ticks: { stepSize: 1, font: { size: 10 } } },
            x: { ticks: { font: { size: 10 } } }
        }
    }
});
</script>

<?php include_once('./admin.tail.php'); ?>
