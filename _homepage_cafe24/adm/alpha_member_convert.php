<?php
/**
 * alpha_member_convert.php — 회원전환 / 첫 설치 (v17.7)
 * winnerstock adm001_6 크롤링 5,000건. first_install_dt = 프로그램 첫 설치.
 */
error_reporting(E_ALL & ~E_NOTICE & ~E_WARNING);
$sub_menu = '991100';
include_once('./_common.php');

$has = false;
$_r = sql_query("SHOW TABLES LIKE 'alpha_member_convert'");
if (sql_num_rows($_r) > 0) $has = true;

$q = trim($_GET['q'] ?? '');
$page_num = max(1, intval($_GET['page'] ?? 1));
$per_page = 30;

$items = []; $total = 0; $total_pages = 1;
$kpi_total = 0; $kpi_30d = 0; $kpi_this_month = 0;
$monthly = [];

if ($has) {
    $where = "WHERE 1=1";
    if ($q) {
        $qs = sql_escape($q);
        $where .= " AND (member_id LIKE '%$qs%' OR name LIKE '%$qs%' OR phone LIKE '%$qs%')";
    }
    $r = sql_fetch("SELECT COUNT(*) c FROM alpha_member_convert $where");
    $total = (int)$r['c'];
    $total_pages = max(1, ceil($total / $per_page));
    $offset = ($page_num - 1) * $per_page;
    $res = sql_query("SELECT * FROM alpha_member_convert $where ORDER BY first_install_dt DESC LIMIT $offset, $per_page");
    while ($row = sql_fetch_array($res)) $items[] = $row;

    $kpi_total = (int)sql_fetch("SELECT COUNT(*) c FROM alpha_member_convert")['c'];
    $kpi_30d = (int)sql_fetch("SELECT COUNT(*) c FROM alpha_member_convert WHERE first_install_dt >= DATE_SUB(NOW(), INTERVAL 30 DAY)")['c'];
    $kpi_this_month = (int)sql_fetch("SELECT COUNT(*) c FROM alpha_member_convert WHERE first_install_dt >= DATE_FORMAT(CURDATE(), '%Y-%m-01')")['c'];

    $res = sql_query("SELECT DATE_FORMAT(first_install_dt, '%Y-%m') ym, COUNT(*) c FROM alpha_member_convert WHERE first_install_dt IS NOT NULL GROUP BY ym ORDER BY ym ASC");
    while ($row = sql_fetch_array($res)) $monthly[] = ['ym' => $row['ym'], 'c' => (int)$row['c']];
}

$page_title = '회원 첫 설치 이력';
include_once('./admin.head.php');
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js"></script>

<div class="amf-main" style="padding:20px;font-family:'Apple SD Gothic Neo',-apple-system,sans-serif;">
    <h2 class="amf-page-title" style="font-size:22px;font-weight:700;margin-bottom:4px;">🛠️ 회원 첫 설치 이력</h2>
    <p style="color:#666;font-size:13px;margin-bottom:18px;">
        winnerstock 어드민의 회원전환(adm001_6) — 알파시스템 프로그램 처음 설치/등록 시점
        <?= $has ? '' : '<span style="color:#e22;">(테이블 미생성 — 동기화 대기)</span>' ?>
    </p>

    <div class="amf-kpi-grid" style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:20px;">
        <?php foreach ([
            ['🛠️','전체 설치자', number_format($kpi_total), '명','#4a90e2'],
            ['🆕','이번 달', number_format($kpi_this_month), '명','#7ed321'],
            ['📅','최근 30일', number_format($kpi_30d), '명','#f5a623'],
        ] as $k) { ?>
            <div style="background:#fff;border:1px solid #eee;border-radius:10px;padding:14px;border-left:4px solid <?= $k[4] ?>;">
                <div style="font-size:11px;color:#888;"><?= $k[0] ?> <?= $k[1] ?></div>
                <div style="font-size:22px;font-weight:700;margin-top:4px;"><?= $k[2] ?> <span style="font-size:12px;color:#888;font-weight:400;"><?= $k[3] ?></span></div>
            </div>
        <?php } ?>
    </div>

    <div style="background:#fff;border:1px solid #eee;border-radius:10px;padding:14px;margin-bottom:16px;">
        <h3 style="font-size:14px;margin-bottom:10px;">📈 월별 신규 설치자</h3>
        <canvas id="trendChart" height="100"></canvas>
    </div>

    <form method="get" style="background:#fff;border:1px solid #eee;border-radius:10px;padding:14px;margin-bottom:14px;">
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input type="text" name="q" value="<?= htmlspecialchars($q) ?>" placeholder="아이디·이름·전화 검색"
                style="flex:1;min-width:240px;padding:8px;border:1px solid #ddd;border-radius:6px;">
            <button type="submit" style="padding:8px 14px;background:#4a90e2;color:#fff;border:0;border-radius:6px;cursor:pointer;">🔍 검색</button>
            <a href="?" style="padding:8px 14px;background:#f5f5f5;border-radius:6px;color:#555;text-decoration:none;">초기화</a>
        </div>
    </form>

    <div style="background:#fff;border:1px solid #eee;border-radius:10px;padding:14px;">
        <h3 style="font-size:14px;margin-bottom:10px;">📋 설치 이력 (<?= number_format($total) ?>건)</h3>
        <div style="overflow-x:auto;">
            <table class="amf-table" style="width:100%;border-collapse:collapse;font-size:13px;">
                <thead>
                    <tr style="background:#fafafa;border-bottom:2px solid #eee;">
                        <th style="padding:10px 8px;text-align:left;">#</th>
                        <th style="padding:10px 8px;text-align:left;">아이디</th>
                        <th style="padding:10px 8px;text-align:left;">이름</th>
                        <th style="padding:10px 8px;text-align:left;">전화</th>
                        <th style="padding:10px 8px;text-align:left;">첫 설치 일시</th>
                    </tr>
                </thead>
                <tbody>
                <?php if (empty($items)): ?>
                    <tr><td colspan="5" style="padding:30px;text-align:center;color:#999;">결과 없음</td></tr>
                <?php else: foreach ($items as $r): ?>
                    <tr style="border-bottom:1px solid #f0f0f0;">
                        <td data-label="번호" style="padding:8px;color:#999;font-size:11px;"><?= $r['seq'] ?></td>
                        <td data-label="아이디" style="padding:8px;font-weight:600;"><?= htmlspecialchars($r['member_id'] ?: '-') ?></td>
                        <td data-label="이름" style="padding:8px;"><?= htmlspecialchars($r['name'] ?: '-') ?></td>
                        <td data-label="전화" style="padding:8px;color:#666;"><?= htmlspecialchars($r['phone'] ?: '-') ?></td>
                        <td data-label="첫설치" style="padding:8px;color:#666;font-size:12px;"><?= $r['first_install_dt'] ?: '-' ?></td>
                    </tr>
                <?php endforeach; endif; ?>
                </tbody>
            </table>
        </div>

        <?php if ($total_pages > 1): ?>
        <div style="margin-top:14px;text-align:center;">
            <?php
            $base = '?q=' . urlencode($q);
            $st = max(1, $page_num - 3); $en = min($total_pages, $page_num + 3);
            if ($page_num > 1) echo '<a href="'.$base.'&page=1" style="padding:6px 10px;color:#555;text-decoration:none;">«</a> ';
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
    type: 'line',
    data: {
        labels: monthly.map(m => m.ym),
        datasets: [{
            label: '월별 신규 설치자',
            data: monthly.map(m => m.c),
            borderColor: '#7ed321',
            backgroundColor: 'rgba(126,211,33,0.2)',
            tension: 0.3, fill: true
        }]
    },
    options: { responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }},
        scales: { y: { beginAtZero: true }}}
});
</script>
<?php endif; ?>

<?php include_once('./admin.tail.php'); ?>
