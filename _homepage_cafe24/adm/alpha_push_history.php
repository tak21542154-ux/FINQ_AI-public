<?php
/**
 * alpha_push_history.php — 푸시 발송 내역 (v17.7)
 * winnerstock adm007_1 크롤링 6,000건.
 */
error_reporting(E_ALL & ~E_NOTICE & ~E_WARNING);
$sub_menu = '990450';
include_once('./_common.php');

$has = false;
$_r = sql_query("SHOW TABLES LIKE 'alpha_push_history'");
if (sql_num_rows($_r) > 0) $has = true;

$q = trim($_GET['q'] ?? '');
$grp = trim($_GET['group'] ?? '');
$page_num = max(1, intval($_GET['page'] ?? 1));
$per_page = 30;

$items = []; $total = 0;
$kpi_total = 0; $kpi_today = 0; $kpi_30d = 0; $by_group = [];
$monthly = [];

if ($has) {
    $where = "WHERE 1=1";
    if ($q) {
        $qs = sql_escape($q);
        $where .= " AND (title LIKE '%$qs%' OR msg LIKE '%$qs%')";
    }
    if ($grp) {
        $where .= " AND group_nm = '" . sql_escape($grp) . "'";
    }
    $r = sql_fetch("SELECT COUNT(*) c FROM alpha_push_history $where");
    $total = (int)$r['c'];
    $total_pages = max(1, ceil($total / $per_page));
    $offset = ($page_num - 1) * $per_page;
    $res = sql_query("SELECT seq, title, msg, dt, group_nm, hm FROM alpha_push_history $where ORDER BY dt DESC LIMIT $offset, $per_page");
    while ($row = sql_fetch_array($res)) $items[] = $row;

    $kpi_total = (int)sql_fetch("SELECT COUNT(*) c FROM alpha_push_history")['c'];
    $kpi_today = (int)sql_fetch("SELECT COUNT(*) c FROM alpha_push_history WHERE DATE(dt) = CURDATE()")['c'];
    $kpi_30d = (int)sql_fetch("SELECT COUNT(*) c FROM alpha_push_history WHERE dt >= DATE_SUB(NOW(), INTERVAL 30 DAY)")['c'];

    $res = sql_query("SELECT group_nm, COUNT(*) c FROM alpha_push_history GROUP BY group_nm ORDER BY c DESC LIMIT 10");
    while ($row = sql_fetch_array($res)) $by_group[] = $row;

    $res = sql_query("SELECT DATE_FORMAT(dt, '%Y-%m') ym, COUNT(*) c FROM alpha_push_history WHERE dt >= DATE_SUB(NOW(), INTERVAL 24 MONTH) GROUP BY ym ORDER BY ym ASC");
    while ($row = sql_fetch_array($res)) $monthly[] = ['ym' => $row['ym'], 'c' => (int)$row['c']];
} else $total_pages = 1;

$page_title = '푸시 발송 내역';
include_once('./admin.head.php');
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js"></script>

<div class="amf-main" style="padding:20px;font-family:'Apple SD Gothic Neo',-apple-system,sans-serif;">
    <h2 class="amf-page-title" style="font-size:22px;font-weight:700;margin-bottom:4px;">📨 푸시 발송 내역</h2>
    <p style="color:#666;font-size:13px;margin-bottom:18px;">
        winnerstock 어드민의 푸시 발송 히스토리 (adm007_1 크롤링)
        <?= $has ? '' : '<span style="color:#e22;">(테이블 미생성 — 동기화 대기)</span>' ?>
    </p>

    <div class="amf-kpi-grid" style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:20px;">
        <?php foreach ([
            ['📨','누적 발송', number_format($kpi_total), '건','#4a90e2'],
            ['📅','오늘 발송', number_format($kpi_today), '건','#7ed321'],
            ['🕐','최근 30일', number_format($kpi_30d), '건','#f5a623'],
        ] as $k) { ?>
            <div style="background:#fff;border:1px solid #eee;border-radius:10px;padding:14px;border-left:4px solid <?= $k[4] ?>;">
                <div style="font-size:11px;color:#888;"><?= $k[0] ?> <?= $k[1] ?></div>
                <div style="font-size:22px;font-weight:700;margin-top:4px;"><?= $k[2] ?> <span style="font-size:12px;color:#888;font-weight:400;"><?= $k[3] ?></span></div>
            </div>
        <?php } ?>
    </div>

    <div style="display:grid;grid-template-columns:1fr 2fr;gap:14px;margin-bottom:20px;">
        <div style="background:#fff;border:1px solid #eee;border-radius:10px;padding:14px;">
            <h3 style="font-size:14px;margin-bottom:10px;">📊 그룹별 발송 (TOP 10)</h3>
            <?php foreach ($by_group as $g): ?>
                <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #f5f5f5;font-size:12px;">
                    <span><?= htmlspecialchars($g['group_nm'] ?: '미분류') ?></span>
                    <b><?= number_format($g['c']) ?></b>
                </div>
            <?php endforeach; ?>
        </div>
        <div style="background:#fff;border:1px solid #eee;border-radius:10px;padding:14px;">
            <h3 style="font-size:14px;margin-bottom:10px;">📈 최근 24개월 발송 추이</h3>
            <canvas id="trendChart" height="100"></canvas>
        </div>
    </div>

    <form method="get" style="background:#fff;border:1px solid #eee;border-radius:10px;padding:14px;margin-bottom:14px;">
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input type="text" name="q" value="<?= htmlspecialchars($q) ?>" placeholder="제목·본문 검색"
                style="flex:1;min-width:240px;padding:8px;border:1px solid #ddd;border-radius:6px;">
            <input type="text" name="group" value="<?= htmlspecialchars($grp) ?>" placeholder="그룹"
                style="width:140px;padding:8px;border:1px solid #ddd;border-radius:6px;">
            <button type="submit" style="padding:8px 14px;background:#4a90e2;color:#fff;border:0;border-radius:6px;cursor:pointer;">🔍 검색</button>
            <a href="?" style="padding:8px 14px;background:#f5f5f5;border-radius:6px;color:#555;text-decoration:none;">초기화</a>
        </div>
    </form>

    <div style="background:#fff;border:1px solid #eee;border-radius:10px;padding:14px;">
        <h3 style="font-size:14px;margin-bottom:10px;">📋 발송 내역 (<?= number_format($total) ?>건)</h3>
        <div style="overflow-x:auto;">
            <table class="amf-table" style="width:100%;border-collapse:collapse;font-size:13px;">
                <thead>
                    <tr style="background:#fafafa;border-bottom:2px solid #eee;">
                        <th style="padding:10px 8px;text-align:left;width:80px;">#</th>
                        <th style="padding:10px 8px;text-align:left;">발송일시</th>
                        <th style="padding:10px 8px;text-align:left;">그룹</th>
                        <th style="padding:10px 8px;text-align:left;">제목</th>
                        <th style="padding:10px 8px;text-align:left;">본문</th>
                    </tr>
                </thead>
                <tbody>
                <?php if (empty($items)): ?>
                    <tr><td colspan="5" style="padding:30px;text-align:center;color:#999;">결과 없음</td></tr>
                <?php else: foreach ($items as $r): ?>
                    <tr style="border-bottom:1px solid #f0f0f0;">
                        <td data-label="번호" style="padding:8px;color:#999;font-size:11px;"><?= $r['seq'] ?></td>
                        <td data-label="일시" style="padding:8px;color:#666;font-size:12px;"><?= $r['dt'] ?: '-' ?></td>
                        <td data-label="그룹" style="padding:8px;font-weight:600;font-size:12px;"><?= htmlspecialchars($r['group_nm'] ?: '미분류') ?></td>
                        <td data-label="제목" style="padding:8px;font-weight:600;"><?= htmlspecialchars($r['title'] ?: '(제목 없음)') ?></td>
                        <td data-label="본문" style="padding:8px;color:#666;font-size:12px;"><?= htmlspecialchars(mb_substr($r['msg'] ?? '', 0, 80)) ?><?= mb_strlen($r['msg'] ?? '') > 80 ? '…' : '' ?></td>
                    </tr>
                <?php endforeach; endif; ?>
                </tbody>
            </table>
        </div>

        <?php if ($total_pages > 1): ?>
        <div style="margin-top:14px;text-align:center;">
            <?php
            $base = '?q=' . urlencode($q) . '&group=' . urlencode($grp);
            $st = max(1, $page_num - 3); $en = min($total_pages, $page_num + 3);
            if ($page_num > 1) echo '<a href="'.$base.'&page=1" style="padding:6px 10px;text-decoration:none;color:#555;">«</a> ';
            for ($p = $st; $p <= $en; $p++) {
                $a = $p == $page_num;
                echo '<a href="'.$base.'&page='.$p.'" style="padding:6px 10px;text-decoration:none;'.($a?'background:#4a90e2;color:#fff;border-radius:4px;':'color:#555;').'">'.$p.'</a> ';
            }
            if ($page_num < $total_pages) echo '<a href="'.$base.'&page='.$total_pages.'" style="padding:6px 10px;color:#555;text-decoration:none;">»</a>';
            ?>
            <div style="margin-top:6px;font-size:12px;color:#999;"><?= $page_num ?> / <?= $total_pages ?> 페이지</div>
        </div>
        <?php endif; ?>
    </div>
</div>

<?php if (!empty($monthly)): ?>
<script>
const monthly = <?= json_encode($monthly) ?>;
new Chart(document.getElementById('trendChart'), {
    type: 'bar',
    data: {
        labels: monthly.map(m => m.ym),
        datasets: [{
            label: '월별 발송',
            data: monthly.map(m => m.c),
            backgroundColor: 'rgba(74,144,226,0.6)',
            borderColor: '#4a90e2', borderWidth: 1
        }]
    },
    options: { responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }},
        scales: { y: { beginAtZero: true }}}
});
</script>
<?php endif; ?>

<?php include_once('./admin.tail.php'); ?>
