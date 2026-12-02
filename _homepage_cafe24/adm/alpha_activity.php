<?php
/**
 * alpha_activity.php — 알파시스템 고객 활동 로그
 * 로그인/전략실행/거래/오류 등 고객 행동 추적
 * 2026-03-25 / v1.2 — CSV내보내기 + 24시간 시간별 차트 추가 (2026-03-28)
 */
$sub_menu = '991300';
include_once('./_common.php');

// ─────────────────────────────────────────────
// alpha_activity_log 테이블 자동 생성
// ─────────────────────────────────────────────
$check = sql_fetch("SHOW TABLES LIKE 'alpha_activity_log'");
if (!$check) {
    sql_query("CREATE TABLE alpha_activity_log (
        al_id BIGINT AUTO_INCREMENT PRIMARY KEY,
        mb_id VARCHAR(100) NOT NULL DEFAULT '',
        al_type ENUM('login','logout','strategy_start','strategy_stop','trade_buy','trade_sell','trade_error','setting_change','api_call','alarm') NOT NULL DEFAULT 'login',
        al_title VARCHAR(200) NOT NULL DEFAULT '',
        al_detail TEXT,
        al_ip VARCHAR(45) NOT NULL DEFAULT '',
        al_device VARCHAR(50) NOT NULL DEFAULT 'web',
        al_created DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_mb_id (mb_id),
        INDEX idx_type (al_type),
        INDEX idx_created (al_created)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

// ─────────────────────────────────────────────
// 필터 / 페이징
// ─────────────────────────────────────────────
$page     = max(1, (int)($_GET['page'] ?? 1));
$per_page = 30;
$offset   = ($page - 1) * $per_page;

$filter_type   = trim($_GET['type'] ?? '');
$filter_member = trim($_GET['member'] ?? '');
$filter_date   = trim($_GET['date'] ?? '');

$where = "WHERE 1=1";
if ($filter_type)   $where .= " AND al_type = '" . sql_escape($filter_type) . "'";
if ($filter_member) $where .= " AND (mb_id LIKE '%" . sql_escape($filter_member) . "%' OR al_title LIKE '%" . sql_escape($filter_member) . "%')";
if ($filter_date)   $where .= " AND DATE(al_created) = '" . sql_escape($filter_date) . "'";

// 총 건수
$row = sql_fetch("SELECT COUNT(*) as cnt FROM alpha_activity_log $where");
$total_count = (int)($row['cnt'] ?? 0);
$total_pages = max(1, ceil($total_count / $per_page));

// 데이터
$logs = [];
$result = sql_query("SELECT * FROM alpha_activity_log $where ORDER BY al_created DESC LIMIT $offset, $per_page");
while ($row = sql_fetch_array($result)) {
    $logs[] = $row;
}

// 오늘 활동 요약
$row = sql_fetch("SELECT COUNT(*) as cnt FROM alpha_activity_log WHERE DATE(al_created) = CURDATE()");
$today_count = (int)($row['cnt'] ?? 0);

$row = sql_fetch("SELECT COUNT(DISTINCT mb_id) as cnt FROM alpha_activity_log WHERE DATE(al_created) = CURDATE() AND mb_id != ''");
$today_active_users = (int)($row['cnt'] ?? 0);

$row = sql_fetch("SELECT COUNT(*) as cnt FROM alpha_activity_log WHERE DATE(al_created) = CURDATE() AND al_type LIKE 'trade_%'");
$today_trades = (int)($row['cnt'] ?? 0);

$row = sql_fetch("SELECT COUNT(*) as cnt FROM alpha_activity_log WHERE DATE(al_created) = CURDATE() AND al_type = 'trade_error'");
$today_errors = (int)($row['cnt'] ?? 0);

$type_labels = [
    'login'          => ['🔓 로그인', '#4a90e2'],
    'logout'         => ['🔒 로그아웃', '#95a5a6'],
    'strategy_start' => ['▶️ 전략시작', '#27ae60'],
    'strategy_stop'  => ['⏹️ 전략중지', '#e67e22'],
    'trade_buy'      => ['🟢 매수', '#2ecc71'],
    'trade_sell'     => ['🔴 매도', '#e74c3c'],
    'trade_error'    => ['⚠️ 거래오류', '#c0392b'],
    'setting_change' => ['⚙️ 설정변경', '#8e44ad'],
    'api_call'       => ['📡 API호출', '#3498db'],
    'alarm'          => ['🔔 알림', '#f39c12'],
];

// ─────────────────────────────────────────────
// CSV 내보내기
// ─────────────────────────────────────────────
if (isset($_GET['export']) && $_GET['export'] === 'csv') {
    $all = [];
    $res = sql_query("SELECT * FROM alpha_activity_log ORDER BY al_created DESC LIMIT 5000");
    while ($row = sql_fetch_array($res)) $all[] = $row;

    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="alpha_activity_' . date('Y-m-d') . '.csv"');
    $fp = fopen('php://output', 'w');
    fprintf($fp, chr(0xEF).chr(0xBB).chr(0xBF));
    fputcsv($fp, ['ID','회원ID','유형','제목','상세','IP','기기','일시']);
    foreach ($all as $r) {
        fputcsv($fp, [$r['al_id'], $r['mb_id'], $r['al_type'], $r['al_title'], $r['al_detail'], $r['al_ip'], $r['al_device'], $r['al_created']]);
    }
    fclose($fp);
    exit;
}

// ─────────────────────────────────────────────
// 24시간 시간별 활동 데이터
// ─────────────────────────────────────────────
$hourly_data = [];
$today_date = date('Y-m-d');
$res = sql_query("SELECT HOUR(al_created) as h, al_type, COUNT(*) as cnt FROM alpha_activity_log WHERE DATE(al_created) = '{$today_date}' GROUP BY HOUR(al_created), al_type");
$hourly_raw = [];
while ($row = sql_fetch_array($res)) {
    $hourly_raw[(int)$row['h']][$row['al_type']] = (int)$row['cnt'];
}
for ($h = 0; $h < 24; $h++) {
    $hourly_data[] = [
        'hour' => $h . ':00',
        'login'          => (int)($hourly_raw[$h]['login'] ?? 0),
        'trade_buy'      => (int)($hourly_raw[$h]['trade_buy'] ?? 0),
        'trade_sell'     => (int)($hourly_raw[$h]['trade_sell'] ?? 0),
        'trade_error'    => (int)($hourly_raw[$h]['trade_error'] ?? 0),
        'strategy_start' => (int)($hourly_raw[$h]['strategy_start'] ?? 0),
    ];
}

// 유형별 오늘 집계
$type_today = [];
$res2 = sql_query("SELECT al_type, COUNT(*) as cnt FROM alpha_activity_log WHERE DATE(al_created) = '{$today_date}' GROUP BY al_type ORDER BY cnt DESC");
while ($row = sql_fetch_array($res2)) $type_today[$row['al_type']] = (int)$row['cnt'];

$page_title = '고객 활동 로그';
include_once('./admin.head.php');
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">

<link rel="stylesheet" href="./css/admin_extend_alpha.css">
<script src="https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js"></script>

<div class="alpha-dash">

    <!-- 페이지 헤더 -->
    <div class="alpha-page-header">
        <div class="alpha-page-header__inner">
            <h2 class="alpha-page-title">📋 고객 활동 로그</h2>
            <p class="alpha-page-subtitle">로그인 · 전략실행 · 거래 · 오류 등 실시간 추적</p>
        </div>
        <div class="alpha-page-time">
            <span class="time-badge">🕐 <?php echo date('Y-m-d H:i'); ?> 기준</span>
            <button onclick="location.reload()" class="btn-refresh">⟳ 새로고침</button>
        </div>
    </div>

    <!-- 오늘 요약 KPI -->
    <div class="alpha-kpi-grid" style="grid-template-columns:repeat(4,1fr);">
        <div class="alpha-kpi alpha-kpi--primary">
            <div class="alpha-kpi__icon">📊</div>
            <div class="alpha-kpi__body">
                <div class="alpha-kpi__label">오늘 활동</div>
                <div class="alpha-kpi__val"><?php echo number_format($today_count); ?></div>
            </div>
        </div>
        <div class="alpha-kpi alpha-kpi--blue">
            <div class="alpha-kpi__icon">👤</div>
            <div class="alpha-kpi__body">
                <div class="alpha-kpi__label">활성 사용자</div>
                <div class="alpha-kpi__val"><?php echo number_format($today_active_users); ?></div>
            </div>
        </div>
        <div class="alpha-kpi alpha-kpi--green">
            <div class="alpha-kpi__icon">💹</div>
            <div class="alpha-kpi__body">
                <div class="alpha-kpi__label">오늘 거래</div>
                <div class="alpha-kpi__val"><?php echo number_format($today_trades); ?></div>
            </div>
        </div>
        <div class="alpha-kpi <?php echo $today_errors > 0 ? 'alpha-kpi--urgent' : 'alpha-kpi--green'; ?>">
            <div class="alpha-kpi__icon"><?php echo $today_errors > 0 ? '🔴' : '✅'; ?></div>
            <div class="alpha-kpi__body">
                <div class="alpha-kpi__label">오류</div>
                <div class="alpha-kpi__val"><?php echo number_format($today_errors); ?></div>
            </div>
        </div>
    </div>

    <!-- 24시간 시간별 차트 -->
    <div style="background:#fff;border-radius:10px;padding:18px 20px;margin-bottom:20px;box-shadow:0 2px 8px rgba(0,0,0,.06);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <strong style="font-size:14px;color:#333;">⏱️ 오늘 시간별 활동 추이</strong>
            <a href="?export=csv" style="background:#27ae60;color:#fff;border-radius:4px;padding:5px 12px;font-size:12px;font-weight:600;text-decoration:none;">📥 CSV 내보내기</a>
        </div>
        <canvas id="hourlyChart" height="100"></canvas>
    </div>

    <!-- 필터 -->
    <div class="alpha-filter-bar">
        <form method="get" class="alpha-filter-form">
            <select name="type" class="alpha-input alpha-select">
                <option value="">전체 유형</option>
                <?php foreach ($type_labels as $k => $v): ?>
                <option value="<?php echo $k; ?>" <?php echo $filter_type === $k ? 'selected' : ''; ?>><?php echo $v[0]; ?></option>
                <?php endforeach; ?>
            </select>
            <input type="text" name="member" class="alpha-input" placeholder="회원ID / 이름" value="<?php echo htmlspecialchars($filter_member); ?>">
            <input type="date" name="date" class="alpha-input" value="<?php echo htmlspecialchars($filter_date); ?>">
            <button type="submit" class="alpha-btn alpha-btn--primary">🔍 검색</button>
            <a href="./alpha_activity.php" class="alpha-btn alpha-btn--outline">초기화</a>
        </form>
    </div>

    <!-- 로그 테이블 -->
    <div class="alpha-table-wrap">
        <table class="alpha-table">
            <thead>
                <tr>
                    <th style="width:50px">#</th>
                    <th style="width:110px">유형</th>
                    <th style="width:100px">회원ID</th>
                    <th>내용</th>
                    <th class="hide-mobile" style="width:100px">IP</th>
                    <th class="hide-mobile" style="width:60px">기기</th>
                    <th style="width:140px">일시</th>
                </tr>
            </thead>
            <tbody>
            <?php if (empty($logs)): ?>
                <tr><td colspan="7" class="alpha-table__empty">활동 로그가 없습니다.</td></tr>
            <?php else: ?>
            <?php foreach ($logs as $i => $log):
                $tl = $type_labels[$log['al_type']] ?? ['❓ 기타', '#999'];
            ?>
            <tr>
                <td class="alpha-table__num"><?php echo number_format($total_count - $offset - $i); ?></td>
                <td><span class="alpha-badge" style="color:<?php echo $tl[1]; ?>;border-color:<?php echo $tl[1]; ?>;font-size:12px;"><?php echo $tl[0]; ?></span></td>
                <td class="alpha-table__name"><?php echo htmlspecialchars($log['mb_id'] ?: '-'); ?></td>
                <td>
                    <strong><?php echo htmlspecialchars($log['al_title']); ?></strong>
                    <?php if ($log['al_detail']): ?>
                    <div style="font-size:11px;color:#888;margin-top:3px;"><?php echo htmlspecialchars(mb_substr($log['al_detail'], 0, 80)); ?></div>
                    <?php endif; ?>
                </td>
                <td class="hide-mobile alpha-table__mono"><?php echo htmlspecialchars($log['al_ip']); ?></td>
                <td class="hide-mobile"><?php echo htmlspecialchars($log['al_device']); ?></td>
                <td><?php echo htmlspecialchars(substr($log['al_created'], 0, 16)); ?></td>
            </tr>
            <?php endforeach; ?>
            <?php endif; ?>
            </tbody>
        </table>
    </div>

    <!-- 페이지네이션 -->
    <?php if ($total_pages > 1): ?>
    <div class="alpha-pagination">
        <?php
        $qstr = '';
        if ($filter_type)   $qstr .= '&type=' . urlencode($filter_type);
        if ($filter_member) $qstr .= '&member=' . urlencode($filter_member);
        if ($filter_date)   $qstr .= '&date=' . urlencode($filter_date);
        $start_page = max(1, $page - 4);
        $end_page   = min($total_pages, $start_page + 9);
        if ($page > 1): ?>
        <a href="?page=1<?php echo $qstr; ?>" class="alpha-page-btn">«</a>
        <a href="?page=<?php echo $page-1; ?><?php echo $qstr; ?>" class="alpha-page-btn">‹</a>
        <?php endif;
        for ($p = $start_page; $p <= $end_page; $p++): ?>
        <a href="?page=<?php echo $p; ?><?php echo $qstr; ?>"
           class="alpha-page-btn <?php echo $p == $page ? 'alpha-page-btn--active' : ''; ?>">
            <?php echo $p; ?>
        </a>
        <?php endfor;
        if ($page < $total_pages): ?>
        <a href="?page=<?php echo $page+1; ?><?php echo $qstr; ?>" class="alpha-page-btn">›</a>
        <a href="?page=<?php echo $total_pages; ?><?php echo $qstr; ?>" class="alpha-page-btn">»</a>
        <?php endif; ?>
        <span class="alpha-page-info"><?php echo number_format($total_count); ?>건 (<?php echo $page; ?>/<?php echo $total_pages; ?>)</span>
    </div>
    <?php endif; ?>

</div>

<style>
/* 필터 바 */
.alpha-filter-bar {
    background: #fff;
    border-radius: 10px;
    padding: 16px 20px;
    margin-bottom: 20px;
    box-shadow: 0 2px 8px rgba(0,0,0,.06);
}
.alpha-filter-form {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    align-items: center;
}
.alpha-input {
    padding: 8px 12px;
    border: 1px solid #ddd;
    border-radius: 6px;
    font-size: 13px;
    font-family: inherit;
    transition: border-color .15s;
}
.alpha-input:focus { border-color: #c01535; outline: none; }
.alpha-select { min-width: 120px; }

/* 버튼 */
.alpha-btn {
    padding: 8px 16px;
    border-radius: 6px;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    border: 1px solid transparent;
    transition: all .15s;
    text-decoration: none;
    display: inline-block;
}
.alpha-btn--primary { background: #c01535; color: #fff; }
.alpha-btn--primary:hover { background: #8e0a23; }
.alpha-btn--outline { background: #fff; color: #666; border-color: #ddd; }
.alpha-btn--outline:hover { border-color: #c01535; color: #c01535; }

/* 페이지네이션 */
.alpha-pagination {
    display: flex;
    gap: 4px;
    align-items: center;
    justify-content: center;
    margin-top: 20px;
    flex-wrap: wrap;
}
.alpha-page-btn {
    width: 34px;
    height: 34px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 6px;
    background: #fff;
    color: #333;
    text-decoration: none;
    font-size: 13px;
    border: 1px solid #ddd;
    transition: all .15s;
}
.alpha-page-btn:hover { border-color: #c01535; color: #c01535; }
.alpha-page-btn--active { background: #c01535; color: #fff; border-color: #c01535; }
.alpha-page-info { font-size: 12px; color: #888; margin-left: 12px; }

@media (max-width: 768px) {
    .alpha-filter-form { flex-direction: column; }
    .alpha-input, .alpha-btn { width: 100%; }
}
</style>

<script>
(function() {
    var hData = <?php echo json_encode($hourly_data); ?>;
    var labels = hData.map(function(d){ return d.hour; });
    new Chart(document.getElementById('hourlyChart'), {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [
                {
                    label: '로그인',
                    data: hData.map(function(d){ return d.login; }),
                    backgroundColor: 'rgba(74,144,226,.7)',
                    stack: 's'
                },
                {
                    label: '매수',
                    data: hData.map(function(d){ return d.trade_buy; }),
                    backgroundColor: 'rgba(39,174,96,.7)',
                    stack: 's'
                },
                {
                    label: '매도',
                    data: hData.map(function(d){ return d.trade_sell; }),
                    backgroundColor: 'rgba(231,76,60,.7)',
                    stack: 's'
                },
                {
                    label: '전략시작',
                    data: hData.map(function(d){ return d.strategy_start; }),
                    backgroundColor: 'rgba(142,68,173,.7)',
                    stack: 's'
                },
                {
                    label: '거래오류',
                    data: hData.map(function(d){ return d.trade_error; }),
                    backgroundColor: 'rgba(243,156,18,.8)',
                    stack: 's'
                }
            ]
        },
        options: {
            responsive: true,
            plugins: {
                legend: { position: 'top', labels: { font: { size: 11 }, boxWidth: 12 } }
            },
            scales: {
                x: { stacked: true, grid: { display: false }, ticks: { font: { size: 9 } } },
                y: { stacked: true, beginAtZero: true, ticks: { stepSize: 1, font: { size: 10 } } }
            }
        }
    });
})();
</script>

<?php include_once('./admin.tail.php'); ?>
