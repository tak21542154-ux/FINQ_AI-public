<?php
/**
 * alpha_members.php v4.0 — 회원 통합 관리 (2026-05-21)
 * 단일 진실원: alpha_member_full (winnerstock + 카톡결제 + 백엔드 통합 4,630명)
 * Fallback: g5_member (테이블 없을 시)
 */
error_reporting(E_ALL & ~E_NOTICE & ~E_WARNING);
$sub_menu = '991100';
include_once('./_common.php');

// alpha_member_full 존재 여부
$has_unified = false;
$_chk = sql_query("SHOW TABLES LIKE 'alpha_member_full'");
if (sql_num_rows($_chk) > 0) { $has_unified = true; }

// ── AJAX: 회원 상세 ────────────────────────────────────────
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['ajax_action'])) {
    header('Content-Type: application/json; charset=utf-8');
    if ($_POST['ajax_action'] === 'member_detail') {
        $seq = intval($_POST['seq'] ?? 0);
        $mb_id = sql_escape(trim($_POST['mb_id'] ?? ''));
        $m = null;
        if ($has_unified && $seq) {
            $m = sql_fetch("SELECT * FROM alpha_member_full WHERE seq = $seq");
            if ($m && $m['member_id']) {
                $g = sql_fetch("SELECT mb_today_login, mb_login_ip, mb_level, mb_point, mb_memo FROM {$g5['member_table']} WHERE mb_id = '" . sql_escape($m['member_id']) . "'");
                if ($g) $m = array_merge($m, ['g5' => $g]);
            }
        } else {
            $m = sql_fetch("SELECT * FROM {$g5['member_table']} WHERE mb_id = '{$mb_id}'");
        }
        echo json_encode($m ? ['success' => true, 'member' => $m] : ['success' => false]);
        exit;
    }
    echo json_encode(['success' => false]);
    exit;
}

// ── CSV ─────────────────────────────────────────────
if (isset($_GET['export']) && $_GET['export'] === 'csv') {
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="alpha_members_unified_' . date('Y-m-d') . '.csv"');
    $fp = fopen('php://output', 'w');
    fprintf($fp, chr(0xEF).chr(0xBB).chr(0xBF));
    if ($has_unified) {
        fputcsv($fp, ['고유번호','회원ID','이름','전화','이메일','가입일','마지막접속','등급','총결제(만원)','결제건수','라이센스만료','소스','win권한']);
        $_res = sql_query("SELECT * FROM alpha_member_full ORDER BY total_paid_manwon DESC, joined_at DESC");
        while ($r = sql_fetch_array($_res)) {
            fputcsv($fp, [$r['seq'], $r['member_id'], $r['name'], $r['phone'], $r['email'],
                $r['joined_at'], $r['last_login_at'], $r['grade'], $r['total_paid_manwon'],
                $r['deposit_count'], $r['license_expires_at'], $r['source'], $r['win_role']]);
        }
    } else {
        fputcsv($fp, ['아이디','이름','이메일','연락처','등급','가입일','최근로그인','IP','포인트']);
        $_res = sql_query("SELECT mb_id, mb_name, mb_email, mb_hp, mb_level, mb_datetime, mb_today_login, mb_login_ip, mb_point FROM {$g5['member_table']} ORDER BY mb_datetime DESC");
        while ($r = sql_fetch_array($_res)) {
            fputcsv($fp, [$r['mb_id'],$r['mb_name'],$r['mb_email'],$r['mb_hp'],$r['mb_level'],$r['mb_datetime'],$r['mb_today_login'],$r['mb_login_ip'],$r['mb_point']]);
        }
    }
    fclose($fp);
    exit;
}

// ── 검색/필터 ─────────────────────────────────────────────────
$q          = isset($_GET['q']) ? trim($_GET['q']) : '';
$grade      = isset($_GET['grade']) ? $_GET['grade'] : '';
$paid_only  = isset($_GET['paid_only']) ? (int)$_GET['paid_only'] : 0;
$source     = isset($_GET['source']) ? $_GET['source'] : '';
$page_num   = max(1, intval(isset($_GET['page']) ? $_GET['page'] : 1));
$per_page   = 30;
$members = []; $total_count = 0; $total_pages = 1;
$kpi_total=0; $kpi_paid=0; $kpi_rev=0; $kpi_new30=0; $kpi_active=0;
$grade_dist=['diamond'=>0,'platinum'=>0,'gold'=>0,'trial'=>0]; $trend=[];

if ($has_unified) {
    $where = "WHERE 1=1";
    if ($q) {
        $qs = sql_escape($q);
        $where .= " AND (name LIKE '%{$qs}%' OR member_id LIKE '%{$qs}%' OR phone LIKE '%{$qs}%' OR email LIKE '%{$qs}%')";
    }
    if ($grade && in_array($grade, ['trial','gold','platinum','diamond'])) {
        $where .= " AND grade = '" . sql_escape($grade) . "'";
    }
    if ($paid_only) $where .= " AND total_paid_manwon > 0";
    if ($source) $where .= " AND source = '" . sql_escape($source) . "'";

    $_r = sql_fetch("SELECT COUNT(*) as cnt FROM alpha_member_full {$where}");
    $total_count = (int)($_r['cnt'] ?? 0);
    $total_pages = max(1, ceil($total_count / $per_page));
    $offset = ($page_num - 1) * $per_page;
    $_res = sql_query("SELECT * FROM alpha_member_full {$where} ORDER BY total_paid_manwon DESC, joined_at DESC LIMIT {$offset}, {$per_page}");
    while ($r = sql_fetch_array($_res)) { $members[] = $r; }

    $kpi_total = (int)sql_fetch("SELECT COUNT(*) c FROM alpha_member_full")['c'];
    $kpi_paid  = (int)sql_fetch("SELECT COUNT(*) c FROM alpha_member_full WHERE total_paid_manwon > 0")['c'];
    $kpi_rev   = (int)sql_fetch("SELECT COALESCE(SUM(total_paid_manwon),0) s FROM alpha_member_full")['s'];
    $kpi_new30 = (int)sql_fetch("SELECT COUNT(*) c FROM alpha_member_full WHERE joined_at >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)")['c'];
    $kpi_active = (int)sql_fetch("SELECT COUNT(*) c FROM alpha_member_full WHERE license_expires_at >= CURDATE()")['c'];

    $_res = sql_query("SELECT grade, COUNT(*) c FROM alpha_member_full GROUP BY grade");
    while ($r = sql_fetch_array($_res)) { $grade_dist[$r['grade']] = (int)$r['c']; }

    for ($i = 29; $i >= 0; $i--) {
        $d = date('Y-m-d', strtotime("-{$i} days"));
        $_r = sql_fetch("SELECT COUNT(*) c FROM alpha_member_full WHERE joined_at = '{$d}'");
        $trend[] = ['date' => substr($d, 5), 'count' => (int)$_r['c']];
    }
} else {
    $where = "WHERE 1=1";
    if ($q) {
        $qs = sql_escape($q);
        $where .= " AND (mb_id LIKE '%{$qs}%' OR mb_name LIKE '%{$qs}%' OR mb_email LIKE '%{$qs}%' OR mb_hp LIKE '%{$qs}%')";
    }
    $_r = sql_fetch("SELECT COUNT(*) as cnt FROM {$g5['member_table']} {$where}");
    $total_count = (int)($_r['cnt'] ?? 0);
    $total_pages = max(1, ceil($total_count / $per_page));
    $offset = ($page_num - 1) * $per_page;
    $_res = sql_query("SELECT mb_id, mb_name, mb_email, mb_hp, mb_datetime, mb_today_login, mb_level, mb_point FROM {$g5['member_table']} {$where} ORDER BY mb_datetime DESC LIMIT {$offset}, {$per_page}");
    while ($r = sql_fetch_array($_res)) { $members[] = $r; }
    $kpi_total = $total_count;
}

$page_title = '회원 통합 관리';
include_once('./admin.head.php');

function grade_label($g) {
    $map = ['diamond'=>['💎','Diamond','#1bc6c6'],'platinum'=>['👑','Platinum','#4a90e2'],
            'gold'=>['🥇','Gold','#f5a623'],'trial'=>['🌱','Trial','#9b9b9b']];
    return $map[$g] ?? ['❓', $g, '#666'];
}
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js"></script>
<style>
/* v4.0 — 모바일 반응형 보강 (2026-05-21) */
@media (max-width: 768px) {
    /* KPI 5개 → 2열 */
    .amf-kpi-grid { grid-template-columns: repeat(2, 1fr) !important; gap: 8px !important; }
    /* 등급분포 + 추이 2단 → 1단 세로 */
    .amf-chart-row { grid-template-columns: 1fr !important; }
    /* 검색폼 한 줄 → 줄바꿈 */
    .amf-search-row { flex-direction: column !important; align-items: stretch !important; }
    .amf-search-row > input { width: 100% !important; min-width: 0 !important; }
    /* 테이블 → 카드형 (각 행이 블록) */
    .amf-table { font-size: 12px !important; }
    .amf-table thead { display: none; }
    .amf-table tr { display: block; border: 1px solid #eee; border-radius: 8px; margin-bottom: 8px; padding: 10px; }
    .amf-table td { display: block; padding: 4px 0 !important; text-align: left !important; border: 0 !important; }
    .amf-table td::before {
        content: attr(data-label) ": "; color: #888; font-weight: 600; font-size: 11px; margin-right: 6px;
    }
    .amf-table td:first-child::before { content: ""; }
    .amf-table td:first-child { color: #999; font-size: 10px; padding-bottom: 6px !important; }
    /* 본문 패딩 축소 */
    .amf-main { padding: 12px !important; }
    .amf-page-title { font-size: 18px !important; }
}
</style>

<div class="amf-main" style="padding:20px;font-family:'Apple SD Gothic Neo',-apple-system,sans-serif;">
    <h2 class="amf-page-title" style="font-size:22px;font-weight:700;margin-bottom:4px;">👥 회원 통합 관리</h2>
    <p style="color:#666;font-size:13px;margin-bottom:18px;">
        winnerstock + 카톡 결제 + 백엔드 통합 회원 — 검색·필터·CSV·등급/결제 한눈에
        <?= $has_unified ? '' : '<span style="color:#e22;font-weight:600;">(통합 테이블 미생성 — g5_member 단독 모드)</span>' ?>
    </p>

    <div class="amf-kpi-grid" style="display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin-bottom:20px;">
        <?php
        $kpis = [
            ['🧑‍🤝‍🧑', '전체 회원', number_format($kpi_total), '명', '#4a90e2'],
            ['💳', '결제 회원', number_format($kpi_paid), '명', '#f5a623'],
            ['💰', '총 매출', number_format($kpi_rev), '만원', '#7ed321'],
            ['🆕', '최근 30일', number_format($kpi_new30), '명', '#9013fe'],
            ['✅', '활성 라이센스', number_format($kpi_active), '명', '#1bc6c6'],
        ];
        foreach ($kpis as $k) {
            echo '<div style="background:#fff;border:1px solid #eee;border-radius:10px;padding:14px;border-left:4px solid '.$k[4].';">';
            echo '<div style="font-size:11px;color:#888;">'.$k[0].' '.$k[1].'</div>';
            echo '<div style="font-size:22px;font-weight:700;margin-top:4px;">'.$k[2].' <span style="font-size:12px;color:#888;font-weight:400;">'.$k[3].'</span></div>';
            echo '</div>';
        }
        ?>
    </div>

    <?php if ($has_unified): ?>
    <div class="amf-chart-row" style="display:grid;grid-template-columns:1fr 2fr;gap:14px;margin-bottom:20px;">
        <div style="background:#fff;border:1px solid #eee;border-radius:10px;padding:14px;">
            <h3 style="font-size:14px;margin-bottom:10px;">🏅 등급 분포</h3>
            <?php foreach (['diamond','platinum','gold','trial'] as $g):
                $info = grade_label($g);
                $cnt = $grade_dist[$g] ?? 0;
                $pct = $kpi_total > 0 ? ($cnt * 100 / $kpi_total) : 0; ?>
                <div style="margin-bottom:8px;">
                    <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:3px;">
                        <span><?= $info[0] ?> <?= $info[1] ?></span>
                        <span><b><?= number_format($cnt) ?></b> 명 (<?= round($pct, 1) ?>%)</span>
                    </div>
                    <div style="background:#eee;height:8px;border-radius:4px;">
                        <div style="background:<?= $info[2] ?>;height:100%;width:<?= $pct ?>%;border-radius:4px;"></div>
                    </div>
                </div>
            <?php endforeach; ?>
        </div>
        <div style="background:#fff;border:1px solid #eee;border-radius:10px;padding:14px;">
            <h3 style="font-size:14px;margin-bottom:10px;">📈 최근 30일 가입 추이</h3>
            <canvas id="trendChart" height="80"></canvas>
        </div>
    </div>
    <?php endif; ?>

    <form method="get" style="background:#fff;border:1px solid #eee;border-radius:10px;padding:14px;margin-bottom:14px;">
        <div class="amf-search-row" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input type="text" name="q" value="<?= htmlspecialchars($q) ?>" placeholder="이름 · 아이디 · 전화 · 이메일"
                   style="flex:1;min-width:240px;padding:8px 10px;border:1px solid #ddd;border-radius:6px;">
            <?php if ($has_unified): ?>
            <select name="grade" style="padding:8px;border:1px solid #ddd;border-radius:6px;">
                <option value="">전체 등급</option>
                <?php foreach (['diamond','platinum','gold','trial'] as $g):
                    $i = grade_label($g); ?>
                    <option value="<?= $g ?>" <?= $grade==$g?'selected':'' ?>><?= $i[0] ?> <?= $i[1] ?></option>
                <?php endforeach; ?>
            </select>
            <select name="source" style="padding:8px;border:1px solid #ddd;border-radius:6px;">
                <option value="">전체 소스</option>
                <?php foreach (['winnerstock','winnerstock+payment','payment-only','backend-only'] as $s): ?>
                    <option value="<?= $s ?>" <?= $source==$s?'selected':'' ?>><?= $s ?></option>
                <?php endforeach; ?>
            </select>
            <label style="font-size:13px;display:flex;align-items:center;gap:4px;">
                <input type="checkbox" name="paid_only" value="1" <?= $paid_only?'checked':'' ?>>
                💳 결제만
            </label>
            <?php endif; ?>
            <button type="submit" style="padding:8px 14px;background:#4a90e2;color:#fff;border:0;border-radius:6px;cursor:pointer;">🔍 검색</button>
            <a href="?" style="padding:8px 14px;background:#f5f5f5;border-radius:6px;color:#555;text-decoration:none;">초기화</a>
            <a href="?export=csv" style="padding:8px 14px;background:#7ed321;color:#fff;border-radius:6px;text-decoration:none;">📥 CSV</a>
        </div>
    </form>

    <div style="background:#fff;border:1px solid #eee;border-radius:10px;padding:14px;">
        <h3 style="font-size:15px;margin-bottom:10px;">📋 회원 목록 (<?= number_format($total_count) ?>명)</h3>
        <div style="overflow-x:auto;">
            <table class="amf-table" style="width:100%;border-collapse:collapse;font-size:13px;">
                <thead>
                <tr style="background:#fafafa;border-bottom:2px solid #eee;">
                    <?php if ($has_unified): ?>
                        <th style="padding:10px 8px;text-align:left;">#</th>
                        <th style="padding:10px 8px;text-align:left;">이름</th>
                        <th style="padding:10px 8px;text-align:left;">아이디</th>
                        <th style="padding:10px 8px;text-align:left;">전화</th>
                        <th style="padding:10px 8px;text-align:center;">등급</th>
                        <th style="padding:10px 8px;text-align:right;">총결제</th>
                        <th style="padding:10px 8px;text-align:center;">건수</th>
                        <th style="padding:10px 8px;text-align:center;">만료일</th>
                        <th style="padding:10px 8px;text-align:center;">가입일</th>
                        <th style="padding:10px 8px;text-align:center;">소스</th>
                    <?php else: ?>
                        <th style="padding:10px 8px;text-align:left;">아이디</th>
                        <th style="padding:10px 8px;text-align:left;">이름</th>
                        <th style="padding:10px 8px;text-align:left;">이메일</th>
                        <th style="padding:10px 8px;text-align:left;">전화</th>
                        <th style="padding:10px 8px;text-align:center;">가입일</th>
                        <th style="padding:10px 8px;text-align:center;">최근로그인</th>
                    <?php endif; ?>
                </tr>
                </thead>
                <tbody>
                <?php if (empty($members)): ?>
                    <tr><td colspan="10" style="padding:30px;text-align:center;color:#999;">결과 없음</td></tr>
                <?php else: foreach ($members as $m):
                    if ($has_unified):
                        $gi = grade_label($m['grade']);
                        $expired = ($m['license_expires_at'] && $m['license_expires_at'] < date('Y-m-d')); ?>
                    <tr style="border-bottom:1px solid #f0f0f0;">
                        <td style="padding:8px;color:#999;font-size:11px;"><?= $m['seq'] ?></td>
                        <td data-label="이름" style="padding:8px;font-weight:600;"><?= htmlspecialchars($m['name']) ?></td>
                        <td data-label="아이디" style="padding:8px;color:#666;"><?= htmlspecialchars($m['member_id'] ?? '-') ?></td>
                        <td data-label="전화" style="padding:8px;color:#666;"><?= htmlspecialchars($m['phone'] ?? '-') ?></td>
                        <td data-label="등급" style="padding:8px;text-align:center;">
                            <span style="background:<?= $gi[2] ?>;color:#fff;padding:2px 8px;border-radius:10px;font-size:11px;font-weight:600;">
                                <?= $gi[0] ?> <?= $gi[1] ?>
                            </span>
                        </td>
                        <td data-label="총결제" style="padding:8px;text-align:right;font-weight:600;<?= $m['total_paid_manwon']>0?'color:#7ed321;':'color:#bbb;' ?>">
                            <?= number_format($m['total_paid_manwon']) ?> 만
                        </td>
                        <td data-label="결제건수" style="padding:8px;text-align:center;color:#666;"><?= $m['deposit_count'] ?: '-' ?></td>
                        <td data-label="만료일" style="padding:8px;text-align:center;<?= $expired?'color:#e22;':'color:#666;' ?>">
                            <?= $m['license_expires_at'] ?: '-' ?>
                            <?= $expired?' <span style="font-size:10px;">(만료)</span>':'' ?>
                        </td>
                        <td data-label="가입일" style="padding:8px;text-align:center;color:#888;font-size:12px;"><?= $m['joined_at'] ?: '-' ?></td>
                        <td data-label="소스" style="padding:8px;text-align:center;font-size:10px;color:#aaa;"><?= htmlspecialchars($m['source']) ?></td>
                    </tr>
                <?php   else: ?>
                    <tr style="border-bottom:1px solid #f0f0f0;">
                        <td style="padding:8px;"><?= htmlspecialchars($m['mb_id']) ?></td>
                        <td style="padding:8px;font-weight:600;"><?= htmlspecialchars($m['mb_name']) ?></td>
                        <td style="padding:8px;color:#666;"><?= htmlspecialchars($m['mb_email']) ?></td>
                        <td style="padding:8px;color:#666;"><?= htmlspecialchars($m['mb_hp']) ?></td>
                        <td style="padding:8px;text-align:center;color:#888;font-size:12px;"><?= $m['mb_datetime'] ?></td>
                        <td style="padding:8px;text-align:center;color:#888;font-size:12px;"><?= $m['mb_today_login'] ?></td>
                    </tr>
                <?php   endif; endforeach; endif; ?>
                </tbody>
            </table>
        </div>

        <?php if ($total_pages > 1): ?>
        <div style="margin-top:14px;text-align:center;">
            <?php
            $base = '?q=' . urlencode($q) . '&grade=' . urlencode($grade) . '&source=' . urlencode($source) . '&paid_only=' . $paid_only;
            $start = max(1, $page_num - 3);
            $end = min($total_pages, $page_num + 3);
            if ($page_num > 1) echo '<a href="'.$base.'&page=1" style="padding:6px 10px;text-decoration:none;color:#555;">«</a> ';
            for ($p = $start; $p <= $end; $p++) {
                $active = $p == $page_num;
                echo '<a href="'.$base.'&page='.$p.'" style="padding:6px 10px;text-decoration:none;'.($active?'background:#4a90e2;color:#fff;border-radius:4px;':'color:#555;').'">'.$p.'</a> ';
            }
            if ($page_num < $total_pages) echo '<a href="'.$base.'&page='.$total_pages.'" style="padding:6px 10px;text-decoration:none;color:#555;">»</a>';
            ?>
            <div style="margin-top:6px;font-size:12px;color:#999;"><?= $page_num ?> / <?= $total_pages ?> 페이지</div>
        </div>
        <?php endif; ?>
    </div>
</div>

<?php if ($has_unified && !empty($trend)): ?>
<script>
const ctx = document.getElementById('trendChart');
if (ctx) {
    new Chart(ctx, {
        type: 'line',
        data: {
            labels: <?= json_encode(array_column($trend, 'date')) ?>,
            datasets: [{
                label: '신규 가입',
                data: <?= json_encode(array_column($trend, 'count')) ?>,
                borderColor: '#4a90e2', backgroundColor: 'rgba(74,144,226,0.1)',
                tension: 0.35, fill: true, pointRadius: 2
            }]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: false }},
            scales: { y: { beginAtZero: true, ticks: { precision: 0 }}}
        }
    });
}
</script>
<?php endif; ?>

<?php include_once('./admin.tail.php'); ?>
