<?php
/**
 * alpha_revenue.php — 알파시스템 매출/수익 관리 v1.1
 * 라이센스 매출 · 결제이력 · 월별추이 · 등급별 매출 · MRR/ARR
 * v1.1 — exit 누락 + information_schema 제거 + 에러 핸들링 (2026-03-31)
 */
error_reporting(E_ALL & ~E_NOTICE & ~E_WARNING);
$sub_menu = '992100';
include_once('./_common.php');

// ─────────────────────────────────────────────
// alpha_payment 테이블 자동 생성
// ─────────────────────────────────────────────
$check = sql_fetch("SHOW TABLES LIKE 'alpha_payment'");
if (!$check['cnt']) {
    sql_query("CREATE TABLE alpha_payment (
        pay_id BIGINT AUTO_INCREMENT PRIMARY KEY,
        mb_id VARCHAR(100) NOT NULL DEFAULT '',
        pay_name VARCHAR(100) NOT NULL DEFAULT '',
        pay_grade ENUM('gold','platinum','diamond') NOT NULL DEFAULT 'gold',
        pay_amount INT NOT NULL DEFAULT 0,
        pay_method ENUM('card','bank','kakao','toss','cash','other') NOT NULL DEFAULT 'card',
        pay_status ENUM('paid','pending','refund','cancel') NOT NULL DEFAULT 'paid',
        pay_period_months TINYINT NOT NULL DEFAULT 1,
        pay_memo TEXT,
        pay_created DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_mb (mb_id),
        INDEX idx_grade (pay_grade),
        INDEX idx_status (pay_status),
        INDEX idx_created (pay_created)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

// ─────────────────────────────────────────────
// CSV 내보내기
// ─────────────────────────────────────────────
if (isset($_GET['export']) && $_GET['export'] === 'csv') {
    $all = [];
    $res = sql_query("SELECT * FROM alpha_payment ORDER BY pay_created DESC");
    while ($r = sql_fetch_array($res)) { $all[] = $r; }
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="alpha_revenue_' . date('Y-m-d') . '.csv"');
    $fp = fopen('php://output', 'w');
    fprintf($fp, chr(0xEF).chr(0xBB).chr(0xBF));
    fputcsv($fp, ['ID','고객명','회원ID','등급','금액','기간(개월)','결제수단','상태','일시','메모']);
    $grade_map  = ['gold'=>'골드','platinum'=>'플래티넘','diamond'=>'다이아'];
    $method_map = ['card'=>'카드','bank'=>'계좌이체','kakao'=>'카카오','toss'=>'토스','cash'=>'현금','other'=>'기타'];
    $status_map = ['paid'=>'완료','pending'=>'대기','refund'=>'환불','cancel'=>'취소'];
    foreach ($all as $r) {
        fputcsv($fp, [
            $r['pay_id'], $r['pay_name'], $r['mb_id'],
            $grade_map[$r['pay_grade']] ?? $r['pay_grade'],
            $r['pay_amount'], $r['pay_period_months'],
            $method_map[$r['pay_method']] ?? $r['pay_method'],
            $status_map[$r['pay_status']] ?? $r['pay_status'],
            $r['pay_created'], $r['pay_memo']
        ]);
    }
    fclose($fp);
    exit;
}

// ─────────────────────────────────────────────
// 결제 등록 (POST)
// ─────────────────────────────────────────────
$msg = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['action'])) {
    if ($_POST['action'] === 'add_payment') {
        $mb_id   = sql_escape(trim($_POST['mb_id'] ?? ''));
        $name    = sql_escape(trim($_POST['pay_name'] ?? ''));
        $grade   = sql_escape(trim($_POST['pay_grade'] ?? 'gold'));
        $amount  = (int)($_POST['pay_amount'] ?? 0);
        $method  = sql_escape(trim($_POST['pay_method'] ?? 'card'));
        $period  = (int)($_POST['pay_period_months'] ?? 1);
        $memo    = sql_escape(trim($_POST['pay_memo'] ?? ''));

        if ($amount > 0 && $name) {
            sql_query("INSERT INTO alpha_payment (mb_id, pay_name, pay_grade, pay_amount, pay_method, pay_status, pay_period_months, pay_memo) VALUES ('{$mb_id}', '{$name}', '{$grade}', {$amount}, '{$method}', 'paid', {$period}, '{$memo}')");
            $msg = '✅ 결제 등록 완료';
        } else {
            $msg = '⚠️ 금액과 고객명을 확인하세요.';
        }
    }
    if ($_POST['action'] === 'update_status') {
        $pay_id = (int)$_POST['pay_id'];
        $status = sql_escape(trim($_POST['pay_status']));
        sql_query("UPDATE alpha_payment SET pay_status = '{$status}' WHERE pay_id = {$pay_id}");
        $msg = '✅ 상태 변경 완료';
    }
}

// ─────────────────────────────────────────────
// 필터 / 페이징
// ─────────────────────────────────────────────
$page     = max(1, (int)($_GET['page'] ?? 1));
$per_page = 20;
$offset   = ($page - 1) * $per_page;

$f_grade  = trim($_GET['grade'] ?? '');
$f_status = trim($_GET['status'] ?? '');
$f_search = trim($_GET['search'] ?? '');
$f_month  = trim($_GET['month'] ?? '');

$where = "WHERE 1=1";
if ($f_grade)  $where .= " AND pay_grade = '" . sql_escape($f_grade) . "'";
if ($f_status) $where .= " AND pay_status = '" . sql_escape($f_status) . "'";
if ($f_search) $where .= " AND (pay_name LIKE '%" . sql_escape($f_search) . "%' OR mb_id LIKE '%" . sql_escape($f_search) . "%')";
if ($f_month)  $where .= " AND DATE_FORMAT(pay_created, '%Y-%m') = '" . sql_escape($f_month) . "'";

$row = sql_fetch("SELECT COUNT(*) as cnt FROM alpha_payment $where");
$total_count = (int)($row['cnt'] ?? 0);
$total_pages = max(1, ceil($total_count / $per_page));

$payments = [];
$result = sql_query("SELECT * FROM alpha_payment $where ORDER BY pay_created DESC LIMIT $offset, $per_page");
while ($row = sql_fetch_array($result)) {
    $payments[] = $row;
}

// ─────────────────────────────────────────────
// KPI 집계
// ─────────────────────────────────────────────
// 총 매출 (paid only)
$kpi_total_rev = (int)(sql_fetch("SELECT COALESCE(SUM(pay_amount),0) as s FROM alpha_payment WHERE pay_status = 'paid'")['s'] ?? 0);

// 이번 달 매출
$kpi_month_rev = (int)(sql_fetch("SELECT COALESCE(SUM(pay_amount),0) as s FROM alpha_payment WHERE pay_status = 'paid' AND DATE_FORMAT(pay_created, '%Y-%m') = DATE_FORMAT(NOW(), '%Y-%m')")['s'] ?? 0);

// 지난 달 매출
$kpi_last_rev = (int)(sql_fetch("SELECT COALESCE(SUM(pay_amount),0) as s FROM alpha_payment WHERE pay_status = 'paid' AND DATE_FORMAT(pay_created, '%Y-%m') = DATE_FORMAT(DATE_SUB(NOW(), INTERVAL 1 MONTH), '%Y-%m')")['s'] ?? 0);

// MoM 성장률
$mom = $kpi_last_rev > 0 ? round(($kpi_month_rev - $kpi_last_rev) / $kpi_last_rev * 100, 1) : 0;

// 이번 달 건수
$kpi_month_cnt = (int)(sql_fetch("SELECT COUNT(*) as c FROM alpha_payment WHERE pay_status = 'paid' AND DATE_FORMAT(pay_created, '%Y-%m') = DATE_FORMAT(NOW(), '%Y-%m')")['c'] ?? 0);

// 평균 결제 금액
$kpi_avg = $kpi_month_cnt > 0 ? round($kpi_month_rev / $kpi_month_cnt) : 0;

// 환불 금액
$kpi_refund = (int)(sql_fetch("SELECT COALESCE(SUM(pay_amount),0) as s FROM alpha_payment WHERE pay_status IN ('refund','cancel') AND DATE_FORMAT(pay_created, '%Y-%m') = DATE_FORMAT(NOW(), '%Y-%m')")['s'] ?? 0);

// MRR (Monthly Recurring Revenue) 추정
$kpi_mrr = $kpi_month_rev;

// 등급별 매출
$grade_rev = ['gold' => 0, 'platinum' => 0, 'diamond' => 0];
$result = sql_query("SELECT pay_grade, SUM(pay_amount) as s FROM alpha_payment WHERE pay_status = 'paid' AND DATE_FORMAT(pay_created, '%Y-%m') = DATE_FORMAT(NOW(), '%Y-%m') GROUP BY pay_grade");
while ($row = sql_fetch_array($result)) {
    $grade_rev[$row['pay_grade']] = (int)$row['s'];
}

// 최근 12개월 매출 추이
$monthly_labels = [];
$monthly_data   = [];
for ($m = 11; $m >= 0; $m--) {
    $ym = date('Y-m', strtotime("-{$m} months"));
    $label = date('m월', strtotime("-{$m} months"));
    $row = sql_fetch("SELECT COALESCE(SUM(pay_amount),0) as s FROM alpha_payment WHERE pay_status = 'paid' AND DATE_FORMAT(pay_created, '%Y-%m') = '{$ym}'");
    $monthly_labels[] = $label;
    $monthly_data[]   = (int)$row['s'];
}

// 등급 아이콘
$grade_icons  = ['gold' => '🥇 골드', 'platinum' => '🏆 플래티넘', 'diamond' => '💎 다이아'];
$grade_colors = ['gold' => '#f1c40f', 'platinum' => '#8e44ad', 'diamond' => '#3498db'];
$method_labels = ['card' => '💳 카드', 'bank' => '🏦 계좌이체', 'kakao' => '💛 카카오페이', 'toss' => '🔵 토스', 'cash' => '💵 현금', 'other' => '📌 기타'];
$status_labels = ['paid' => ['✅ 결제완료', '#27ae60'], 'pending' => ['⏳ 대기', '#e67e22'], 'refund' => ['↩️ 환불', '#e74c3c'], 'cancel' => ['❌ 취소', '#95a5a6']];

$page_title = '매출 관리';
include_once('./admin.head.php');
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">

<link rel="stylesheet" href="./css/admin_extend_alpha.css">
<script src="https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js"></script>

<div class="alpha-dash">

    <!-- 페이지 헤더 -->
    <div class="alpha-page-header">
        <div class="alpha-page-header__inner">
            <h2 class="alpha-page-title">💰 매출 관리</h2>
            <p class="alpha-page-subtitle">라이센스 결제 · 매출추이 · MRR · 등급별 분석</p>
        </div>
        <div class="alpha-page-time">
            <span class="time-badge">🕐 <?php echo date('Y-m-d H:i'); ?> 기준</span>
            <button onclick="document.getElementById('payModal').style.display='flex'" class="alpha-btn alpha-btn--primary" style="margin-left:10px;">➕ 결제 등록</button>
        </div>
    </div>

    <?php if ($msg): ?>
    <div style="background:#e6f7ef;color:#1a7a4a;padding:10px 16px;border-radius:8px;font-size:13px;margin-bottom:16px;border-left:4px solid #27ae60;"><?php echo $msg; ?></div>
    <?php endif; ?>

    <!-- KPI -->
    <div class="alpha-kpi-grid" style="grid-template-columns:repeat(6,1fr);margin-bottom:20px;">
        <div class="alpha-kpi alpha-kpi--primary" style="border-top:3px solid #c01535;">
            <div class="alpha-kpi__icon">💰</div>
            <div class="alpha-kpi__body">
                <div class="alpha-kpi__label">누적 매출</div>
                <div class="alpha-kpi__val" style="font-size:18px;"><?php echo number_format($kpi_total_rev); ?>원</div>
            </div>
        </div>
        <div class="alpha-kpi alpha-kpi--blue" style="border-top:3px solid #4a90e2;">
            <div class="alpha-kpi__icon">📅</div>
            <div class="alpha-kpi__body">
                <div class="alpha-kpi__label">이번달 매출</div>
                <div class="alpha-kpi__val" style="font-size:18px;"><?php echo number_format($kpi_month_rev); ?>원</div>
                <div style="font-size:11px;color:<?php echo $mom >= 0 ? '#27ae60' : '#e74c3c'; ?>;font-weight:600;">
                    MoM <?php echo ($mom >= 0 ? '+' : '') . $mom; ?>%
                </div>
            </div>
        </div>
        <div class="alpha-kpi alpha-kpi--green" style="border-top:3px solid #27ae60;">
            <div class="alpha-kpi__icon">📊</div>
            <div class="alpha-kpi__body">
                <div class="alpha-kpi__label">MRR</div>
                <div class="alpha-kpi__val" style="font-size:18px;"><?php echo number_format($kpi_mrr); ?>원</div>
            </div>
        </div>
        <div class="alpha-kpi alpha-kpi--orange" style="border-top:3px solid #e67e22;">
            <div class="alpha-kpi__icon">#️⃣</div>
            <div class="alpha-kpi__body">
                <div class="alpha-kpi__label">이번달 건수</div>
                <div class="alpha-kpi__val"><?php echo number_format($kpi_month_cnt); ?>건</div>
            </div>
        </div>
        <div class="alpha-kpi alpha-kpi--blue" style="border-top:3px solid #3498db;">
            <div class="alpha-kpi__icon">💵</div>
            <div class="alpha-kpi__body">
                <div class="alpha-kpi__label">평균 결제</div>
                <div class="alpha-kpi__val" style="font-size:18px;"><?php echo number_format($kpi_avg); ?>원</div>
            </div>
        </div>
        <div class="alpha-kpi <?php echo $kpi_refund > 0 ? 'alpha-kpi--urgent' : 'alpha-kpi--green'; ?>" style="border-top:3px solid <?php echo $kpi_refund > 0 ? '#e74c3c' : '#27ae60'; ?>;">
            <div class="alpha-kpi__icon">↩️</div>
            <div class="alpha-kpi__body">
                <div class="alpha-kpi__label">이번달 환불</div>
                <div class="alpha-kpi__val" style="font-size:18px;"><?php echo number_format($kpi_refund); ?>원</div>
            </div>
        </div>
    </div>

    <!-- 차트 영역 -->
    <div style="display:grid;grid-template-columns:2fr 1fr;gap:18px;margin-bottom:24px;">
        <!-- 월별 매출 추이 -->
        <div style="background:#fff;border-radius:12px;padding:20px;box-shadow:0 2px 8px rgba(0,0,0,.06);">
            <div style="font-size:14px;font-weight:700;margin-bottom:14px;padding-bottom:8px;border-bottom:2px solid #c01535;">📈 월별 매출 추이 (12개월)</div>
            <canvas id="chartRevenue" height="200"></canvas>
        </div>
        <!-- 등급별 매출 -->
        <div style="background:#fff;border-radius:12px;padding:20px;box-shadow:0 2px 8px rgba(0,0,0,.06);">
            <div style="font-size:14px;font-weight:700;margin-bottom:14px;padding-bottom:8px;border-bottom:2px solid #c01535;">🏅 이번달 등급별 매출</div>
            <canvas id="chartGrade" height="200"></canvas>
            <div style="margin-top:14px;font-size:12px;">
                <?php foreach ($grade_rev as $g => $r): ?>
                <div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid #f0f0f0;">
                    <span style="color:<?php echo $grade_colors[$g]; ?>;font-weight:600;"><?php echo $grade_icons[$g]; ?></span>
                    <span style="font-weight:700;"><?php echo number_format($r); ?>원</span>
                </div>
                <?php endforeach; ?>
            </div>
        </div>
    </div>

    <!-- 필터 -->
    <div style="background:#fff;border-radius:10px;padding:14px 18px;margin-bottom:18px;box-shadow:0 2px 8px rgba(0,0,0,.06);">
        <form method="get" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
            <select name="grade" class="alpha-input alpha-select" style="min-width:120px;">
                <option value="">전체 등급</option>
                <?php foreach ($grade_icons as $gk => $gv): ?>
                <option value="<?php echo $gk; ?>" <?php echo $f_grade === $gk ? 'selected' : ''; ?>><?php echo $gv; ?></option>
                <?php endforeach; ?>
            </select>
            <select name="status" class="alpha-input alpha-select" style="min-width:120px;">
                <option value="">전체 상태</option>
                <?php foreach ($status_labels as $sk => $sv): ?>
                <option value="<?php echo $sk; ?>" <?php echo $f_status === $sk ? 'selected' : ''; ?>><?php echo $sv[0]; ?></option>
                <?php endforeach; ?>
            </select>
            <input type="month" name="month" class="alpha-input" value="<?php echo htmlspecialchars($f_month); ?>">
            <input type="text" name="search" class="alpha-input" placeholder="고객명/회원ID" value="<?php echo htmlspecialchars($f_search); ?>">
            <button type="submit" class="alpha-btn alpha-btn--primary">🔍 검색</button>
            <a href="./alpha_revenue.php" class="alpha-btn alpha-btn--outline" style="text-decoration:none;">초기화</a>
            <a href="?export=csv" class="alpha-btn" style="text-decoration:none;background:#27ae60;color:#fff;padding:7px 14px;border-radius:6px;font-size:13px;font-weight:700;">📥 CSV</a>
        </form>
    </div>

    <!-- 결제 목록 -->
    <div style="background:#fff;border-radius:10px;padding:16px;box-shadow:0 2px 8px rgba(0,0,0,.06);">
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
            <thead>
                <tr style="background:#f5f7fb;">
                    <th style="padding:10px 8px;text-align:left;font-weight:600;color:#555;width:40px;">#</th>
                    <th style="padding:10px 8px;text-align:left;font-weight:600;color:#555;">고객명</th>
                    <th style="padding:10px 8px;text-align:left;font-weight:600;color:#555;">회원ID</th>
                    <th style="padding:10px 8px;text-align:left;font-weight:600;color:#555;">등급</th>
                    <th style="padding:10px 8px;text-align:right;font-weight:600;color:#555;">금액</th>
                    <th style="padding:10px 8px;text-align:left;font-weight:600;color:#555;">기간</th>
                    <th style="padding:10px 8px;text-align:left;font-weight:600;color:#555;">결제수단</th>
                    <th style="padding:10px 8px;text-align:left;font-weight:600;color:#555;">상태</th>
                    <th style="padding:10px 8px;text-align:left;font-weight:600;color:#555;">일시</th>
                    <th style="padding:10px 8px;text-align:left;font-weight:600;color:#555;">메모</th>
                </tr>
            </thead>
            <tbody>
            <?php if (empty($payments)): ?>
                <tr><td colspan="10" style="text-align:center;padding:30px;color:#aaa;">결제 내역이 없습니다.</td></tr>
            <?php else: ?>
            <?php foreach ($payments as $i => $pay):
                $gi = $grade_icons[$pay['pay_grade']] ?? '?';
                $gc = $grade_colors[$pay['pay_grade']] ?? '#999';
                $ml = $method_labels[$pay['pay_method']] ?? '📌 기타';
                $sl = $status_labels[$pay['pay_status']] ?? ['?', '#999'];
                $row_bg = in_array($pay['pay_status'], ['refund','cancel']) ? 'background:#fff5f5;' : '';
            ?>
            <tr style="border-bottom:1px solid #f0f2f7;<?php echo $row_bg; ?>">
                <td style="padding:8px;color:#aaa;font-size:12px;"><?php echo number_format($total_count - $offset - $i); ?></td>
                <td style="padding:8px;font-weight:600;"><?php echo htmlspecialchars($pay['pay_name']); ?></td>
                <td style="padding:8px;font-size:12px;color:#888;"><?php echo htmlspecialchars($pay['mb_id'] ?: '-'); ?></td>
                <td style="padding:8px;"><span style="color:<?php echo $gc; ?>;font-weight:600;font-size:12px;"><?php echo $gi; ?></span></td>
                <td style="padding:8px;text-align:right;font-weight:700;font-family:'Courier New',monospace;color:#222;"><?php echo number_format($pay['pay_amount']); ?>원</td>
                <td style="padding:8px;font-size:12px;"><?php echo $pay['pay_period_months']; ?>개월</td>
                <td style="padding:8px;font-size:12px;"><?php echo $ml; ?></td>
                <td style="padding:8px;">
                    <form method="post" style="display:inline;">
                        <input type="hidden" name="action" value="update_status">
                        <input type="hidden" name="pay_id" value="<?php echo $pay['pay_id']; ?>">
                        <select name="pay_status" onchange="this.form.submit()" style="font-size:11px;padding:3px 6px;border:1px solid #ddd;border-radius:4px;background:<?php echo $sl[1]; ?>20;color:<?php echo $sl[1]; ?>;font-weight:600;">
                            <?php foreach ($status_labels as $sk => $sv): ?>
                            <option value="<?php echo $sk; ?>" <?php echo $pay['pay_status'] === $sk ? 'selected' : ''; ?>><?php echo $sv[0]; ?></option>
                            <?php endforeach; ?>
                        </select>
                    </form>
                </td>
                <td style="padding:8px;font-size:12px;color:#888;"><?php echo substr($pay['pay_created'], 0, 16); ?></td>
                <td style="padding:8px;font-size:11px;color:#888;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"><?php echo htmlspecialchars(mb_substr($pay['pay_memo'] ?? '', 0, 30)); ?></td>
            </tr>
            <?php endforeach; ?>
            <?php endif; ?>
            </tbody>
        </table>
    </div>

    <!-- 페이지네이션 -->
    <?php if ($total_pages > 1): ?>
    <div style="display:flex;gap:4px;align-items:center;justify-content:center;margin-top:18px;flex-wrap:wrap;">
        <?php
        $qstr = '';
        if ($f_grade)  $qstr .= '&grade=' . urlencode($f_grade);
        if ($f_status) $qstr .= '&status=' . urlencode($f_status);
        if ($f_search) $qstr .= '&search=' . urlencode($f_search);
        if ($f_month)  $qstr .= '&month=' . urlencode($f_month);
        $start_page = max(1, $page - 4);
        $end_page   = min($total_pages, $start_page + 9);
        for ($p = $start_page; $p <= $end_page; $p++):
            $act = $p == $page ? 'background:#c01535;color:#fff;border-color:#c01535;' : '';
        ?>
        <a href="?page=<?php echo $p; ?><?php echo $qstr; ?>" style="padding:6px 10px;border:1px solid #ddd;border-radius:6px;text-decoration:none;font-size:13px;color:#555;<?php echo $act; ?>"><?php echo $p; ?></a>
        <?php endfor; ?>
        <span style="font-size:12px;color:#888;margin-left:12px;"><?php echo number_format($total_count); ?>건</span>
    </div>
    <?php endif; ?>

</div>

<!-- ═════════ 결제 등록 모달 ═════════ -->
<div id="payModal" style="display:none;position:fixed;inset:0;z-index:11000;align-items:center;justify-content:center;background:rgba(0,0,0,0.5);">
    <div style="background:#fff;border-radius:12px;width:90%;max-width:520px;max-height:85vh;overflow-y:auto;box-shadow:0 16px 48px rgba(0,0,0,.2);">
        <div style="background:linear-gradient(135deg,#c01535,#8e0a23);color:#fff;padding:14px 20px;font-size:15px;font-weight:700;display:flex;justify-content:space-between;align-items:center;border-radius:12px 12px 0 0;">
            <span>➕ 결제 등록</span>
            <button onclick="document.getElementById('payModal').style.display='none'" style="background:none;border:none;color:#fff;font-size:20px;cursor:pointer;">×</button>
        </div>
        <form method="post" style="padding:20px;">
            <input type="hidden" name="action" value="add_payment">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">고객명 *</label>
                    <input type="text" name="pay_name" required style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                </div>
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">회원ID</label>
                    <input type="text" name="mb_id" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                </div>
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">등급 *</label>
                    <select name="pay_grade" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                        <option value="gold">🥇 골드 (500만원)</option>
                        <option value="platinum">🏆 플래티넘 (800만원)</option>
                        <option value="diamond">💎 다이아 (1,100만원)</option>
                    </select>
                </div>
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">결제금액 (원) *</label>
                    <input type="number" name="pay_amount" required min="0" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                </div>
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">결제수단</label>
                    <select name="pay_method" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                        <?php foreach ($method_labels as $mk => $mv): ?>
                        <option value="<?php echo $mk; ?>"><?php echo $mv; ?></option>
                        <?php endforeach; ?>
                    </select>
                </div>
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">계약기간 (개월)</label>
                    <select name="pay_period_months" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                        <option value="1">1개월</option>
                        <option value="3">3개월</option>
                        <option value="6" selected>6개월</option>
                        <option value="12">12개월</option>
                    </select>
                </div>
            </div>
            <div style="margin-top:12px;">
                <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">메모</label>
                <textarea name="pay_memo" rows="2" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;resize:vertical;"></textarea>
            </div>
            <div style="margin-top:18px;display:flex;justify-content:flex-end;gap:8px;">
                <button type="button" onclick="document.getElementById('payModal').style.display='none'" style="padding:8px 16px;border:1px solid #ddd;border-radius:6px;cursor:pointer;font-size:13px;background:#fff;">취소</button>
                <button type="submit" style="padding:8px 20px;border:none;border-radius:6px;cursor:pointer;font-size:13px;font-weight:600;background:#c01535;color:#fff;">등록</button>
            </div>
        </form>
    </div>
</div>

<script>
// 월별 매출 추이
new Chart(document.getElementById('chartRevenue'), {
    type: 'bar',
    data: {
        labels: <?php echo json_encode($monthly_labels); ?>,
        datasets: [{
            label: '매출 (원)',
            data: <?php echo json_encode($monthly_data); ?>,
            backgroundColor: 'rgba(192,21,53,0.75)',
            borderColor: '#c01535',
            borderWidth: 1,
            borderRadius: 4
        }]
    },
    options: {
        responsive: true,
        plugins: {
            legend: { display: false },
            tooltip: {
                callbacks: {
                    label: ctx => ctx.parsed.y.toLocaleString() + '원'
                }
            }
        },
        scales: {
            y: {
                beginAtZero: true,
                ticks: {
                    callback: v => (v / 10000).toLocaleString() + '만'
                }
            }
        }
    }
});

// 등급별 매출
new Chart(document.getElementById('chartGrade'), {
    type: 'doughnut',
    data: {
        labels: ['🥇 골드', '🏆 플래티넘', '💎 다이아'],
        datasets: [{
            data: [<?php echo $grade_rev['gold']; ?>, <?php echo $grade_rev['platinum']; ?>, <?php echo $grade_rev['diamond']; ?>],
            backgroundColor: ['#f1c40f', '#8e44ad', '#3498db'],
            borderWidth: 2,
            borderColor: '#fff'
        }]
    },
    options: {
        responsive: true,
        plugins: {
            legend: { display: false },
            tooltip: {
                callbacks: {
                    label: ctx => ctx.label + ': ' + ctx.parsed.toLocaleString() + '원'
                }
            }
        }
    }
});
</script>

<?php include_once('./admin.tail.php'); ?>
