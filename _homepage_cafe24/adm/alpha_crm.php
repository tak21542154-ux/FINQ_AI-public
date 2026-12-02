<?php
/**
 * alpha_crm.php — 알파시스템 고객 상담 CRM v1.0
 * 상담이력 · 팔로업 · 고객메모 · 전환추적 · 자동알림
 * 2026-03-25
 */
$sub_menu = '991200';
include_once('./_common.php');

// ─────────────────────────────────────────────
// alpha_crm 테이블 자동 생성
// ─────────────────────────────────────────────
$check = sql_fetch("SHOW TABLES LIKE 'alpha_crm'");
if (!$check) {
    sql_query("CREATE TABLE alpha_crm (
        crm_id BIGINT AUTO_INCREMENT PRIMARY KEY,
        mb_id VARCHAR(100) NOT NULL DEFAULT '',
        crm_name VARCHAR(100) NOT NULL DEFAULT '',
        crm_phone VARCHAR(30) NOT NULL DEFAULT '',
        crm_email VARCHAR(150) NOT NULL DEFAULT '',
        crm_channel ENUM('phone','kakao','telegram','email','visit','online','other') NOT NULL DEFAULT 'phone',
        crm_type ENUM('inquiry','trial','followup','complaint','upsell','churn','support') NOT NULL DEFAULT 'inquiry',
        crm_status ENUM('new','in_progress','resolved','followup_scheduled','closed') NOT NULL DEFAULT 'new',
        crm_grade ENUM('none','gold','platinum','diamond') NOT NULL DEFAULT 'none',
        crm_title VARCHAR(300) NOT NULL DEFAULT '',
        crm_content TEXT,
        crm_memo TEXT,
        crm_followup_date DATE DEFAULT NULL,
        crm_assigned VARCHAR(100) NOT NULL DEFAULT 'admin',
        crm_priority TINYINT NOT NULL DEFAULT 0,
        crm_created DATETIME DEFAULT CURRENT_TIMESTAMP,
        crm_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_mb (mb_id),
        INDEX idx_status (crm_status),
        INDEX idx_type (crm_type),
        INDEX idx_followup (crm_followup_date),
        INDEX idx_created (crm_created)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

// ─────────────────────────────────────────────
// AJAX: CRM 상세 정보 조회
// ─────────────────────────────────────────────
if (isset($_GET['ajax']) && $_GET['ajax'] === 'get_detail' && isset($_GET['crm_id'])) {
    $crm_id = (int)$_GET['crm_id'];
    $item = sql_fetch("SELECT * FROM alpha_crm WHERE crm_id = {$crm_id}");
    if (!$item) {
        http_response_code(404);
        header('Content-Type: application/json');
        echo json_encode(['error' => 'Not found']);
        exit;
    }
    header('Content-Type: application/json');
    echo json_encode($item);
    exit;
}

// 상담 등록/수정 처리 (POST)
// ─────────────────────────────────────────────
$msg = '';
// ★보안감사(2026-11-15)★ 종전에는 `crm_followup_date` 를 trim 만 하고
// `'{$followup}'` 로 SQL 에 꽂았다 — DATE 칸 하나로 주입이 가능했다.
// 날짜는 **형식 검증을 통과한 경우에만** 인용한다(그리고 한 번 더 escape).
function alpha_crm_date($raw): string {
    $v = trim((string)$raw);
    if ($v === '') return '';
    return preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) ? $v : '';
}

if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['action'])) {
    if ($_POST['action'] === 'add') {
        $name    = sql_escape(trim($_POST['crm_name'] ?? ''));
        $phone   = sql_escape(trim($_POST['crm_phone'] ?? ''));
        $email   = sql_escape(trim($_POST['crm_email'] ?? ''));
        $channel = sql_escape(trim($_POST['crm_channel'] ?? 'phone'));
        $type    = sql_escape(trim($_POST['crm_type'] ?? 'inquiry'));
        $grade   = sql_escape(trim($_POST['crm_grade'] ?? 'none'));
        $title   = sql_escape(trim($_POST['crm_title'] ?? ''));
        $content = sql_escape(trim($_POST['crm_content'] ?? ''));
        $memo    = sql_escape(trim($_POST['crm_memo'] ?? ''));
        $followup= alpha_crm_date($_POST['crm_followup_date'] ?? '');
        $priority= (int)($_POST['crm_priority'] ?? 0);
        $mb_id   = sql_escape(trim($_POST['mb_id'] ?? ''));

        $fdate = $followup ? "'" . sql_escape($followup) . "'" : "NULL";
        sql_query("INSERT INTO alpha_crm (mb_id, crm_name, crm_phone, crm_email, crm_channel, crm_type, crm_status, crm_grade, crm_title, crm_content, crm_memo, crm_followup_date, crm_priority) VALUES ('{$mb_id}', '{$name}', '{$phone}', '{$email}', '{$channel}', '{$type}', 'new', '{$grade}', '{$title}', '{$content}', '{$memo}', {$fdate}, {$priority})");
        $msg = '✅ 상담 등록 완료';
    }
    if ($_POST['action'] === 'update_status') {
        $crm_id = (int)$_POST['crm_id'];
        $status = sql_escape(trim($_POST['crm_status']));
        sql_query("UPDATE alpha_crm SET crm_status = '{$status}' WHERE crm_id = {$crm_id}");
        $msg = '✅ 상태 변경 완료';
    }
    if ($_POST['action'] === 'add_memo') {
        $crm_id = (int)$_POST['crm_id'];
        $memo   = sql_escape(trim($_POST['crm_memo']));
        $old    = sql_fetch("SELECT crm_memo FROM alpha_crm WHERE crm_id = {$crm_id}");
        $ts     = date('Y-m-d H:i');
        $new_memo = ($old['crm_memo'] ? $old['crm_memo'] . "\n" : '') . "[{$ts}] " . $memo;
        sql_query("UPDATE alpha_crm SET crm_memo = '" . sql_escape($new_memo) . "' WHERE crm_id = {$crm_id}");
        $msg = '✅ 메모 추가 완료';
    }
    if ($_POST['action'] === 'update') {
        $crm_id = (int)$_POST['crm_id'];
        $name    = sql_escape(trim($_POST['crm_name'] ?? ''));
        $phone   = sql_escape(trim($_POST['crm_phone'] ?? ''));
        $email   = sql_escape(trim($_POST['crm_email'] ?? ''));
        $channel = sql_escape(trim($_POST['crm_channel'] ?? 'phone'));
        $type    = sql_escape(trim($_POST['crm_type'] ?? 'inquiry'));
        $grade   = sql_escape(trim($_POST['crm_grade'] ?? 'none'));
        $title   = sql_escape(trim($_POST['crm_title'] ?? ''));
        $content = sql_escape(trim($_POST['crm_content'] ?? ''));
        $followup= alpha_crm_date($_POST['crm_followup_date'] ?? '');
        $status  = sql_escape(trim($_POST['crm_status'] ?? 'new'));
        $priority= (int)($_POST['crm_priority'] ?? 0);
        $mb_id   = sql_escape(trim($_POST['mb_id'] ?? ''));

        $fdate = $followup ? "'" . sql_escape($followup) . "'" : "NULL";
        sql_query("UPDATE alpha_crm SET 
            mb_id = '{$mb_id}',
            crm_name = '{$name}',
            crm_phone = '{$phone}',
            crm_email = '{$email}',
            crm_channel = '{$channel}',
            crm_type = '{$type}',
            crm_status = '{$status}',
            crm_grade = '{$grade}',
            crm_title = '{$title}',
            crm_content = '{$content}',
            crm_followup_date = {$fdate},
            crm_priority = {$priority}
            WHERE crm_id = {$crm_id}
        ");
        $msg = '✅ 정보 수정 완료';
        
        if (isset($_GET['ajax'])) {
            header('Content-Type: application/json');
            echo json_encode(['success' => true, 'message' => $msg]);
            exit;
        }
    }
}

// ─────────────────────────────────────────────
// 필터 / 페이징
// ─────────────────────────────────────────────
$page     = max(1, (int)($_GET['page'] ?? 1));
$per_page = 20;
$offset   = ($page - 1) * $per_page;

$f_status = trim($_GET['status'] ?? '');
$f_type   = trim($_GET['type'] ?? '');
$f_search = trim($_GET['search'] ?? '');
$f_tab    = trim($_GET['tab'] ?? 'all');

$where = "WHERE 1=1";
if ($f_status) $where .= " AND crm_status = '" . sql_escape($f_status) . "'";
if ($f_type)   $where .= " AND crm_type = '" . sql_escape($f_type) . "'";
if ($f_search) $where .= " AND (crm_name LIKE '%" . sql_escape($f_search) . "%' OR crm_phone LIKE '%" . sql_escape($f_search) . "%' OR crm_title LIKE '%" . sql_escape($f_search) . "%')";

// 탭 필터
if ($f_tab === 'followup') $where .= " AND crm_followup_date IS NOT NULL AND crm_followup_date <= CURDATE() AND crm_status != 'closed'";
if ($f_tab === 'urgent')   $where .= " AND crm_priority >= 2 AND crm_status NOT IN ('resolved','closed')";
if ($f_tab === 'today')    $where .= " AND DATE(crm_created) = CURDATE()";

$row = sql_fetch("SELECT COUNT(*) as cnt FROM alpha_crm $where");
$total_count = (int)($row['cnt'] ?? 0);
$total_pages = max(1, ceil($total_count / $per_page));

$items = [];
$result = sql_query("SELECT * FROM alpha_crm $where ORDER BY crm_priority DESC, crm_created DESC LIMIT $offset, $per_page");
while ($row = sql_fetch_array($result)) {
    $items[] = $row;
}

// ─────────────────────────────────────────────
// KPI 집계
// ─────────────────────────────────────────────
$kpi_total     = (int)(sql_fetch("SELECT COUNT(*) as c FROM alpha_crm")['c'] ?? 0);
$kpi_new       = (int)(sql_fetch("SELECT COUNT(*) as c FROM alpha_crm WHERE crm_status = 'new'")['c'] ?? 0);
$kpi_progress  = (int)(sql_fetch("SELECT COUNT(*) as c FROM alpha_crm WHERE crm_status = 'in_progress'")['c'] ?? 0);
$kpi_followup  = (int)(sql_fetch("SELECT COUNT(*) as c FROM alpha_crm WHERE crm_followup_date IS NOT NULL AND crm_followup_date <= CURDATE() AND crm_status NOT IN ('resolved','closed')")['c'] ?? 0);
$kpi_resolved  = (int)(sql_fetch("SELECT COUNT(*) as c FROM alpha_crm WHERE crm_status = 'resolved'")['c'] ?? 0);
$kpi_today     = (int)(sql_fetch("SELECT COUNT(*) as c FROM alpha_crm WHERE DATE(crm_created) = CURDATE()")['c'] ?? 0);

// 전환율 (상담 → 라이센스)
$kpi_converted = (int)(sql_fetch("SELECT COUNT(*) as c FROM alpha_crm WHERE crm_type = 'upsell' AND crm_status = 'resolved'")['c'] ?? 0);
$conv_rate     = $kpi_total > 0 ? round($kpi_converted / $kpi_total * 100, 1) : 0;

$channel_labels = [
    'phone'    => ['📞 전화', '#4a90e2'],
    'kakao'    => ['💬 카카오톡', '#f7e600'],
    'telegram' => ['✈️ 텔레그램', '#0088cc'],
    'email'    => ['📧 이메일', '#e67e22'],
    'visit'    => ['🏢 방문', '#27ae60'],
    'online'   => ['🌐 온라인', '#8e44ad'],
    'other'    => ['📌 기타', '#95a5a6'],
];

$type_labels = [
    'inquiry'   => ['❓ 문의', '#4a90e2'],
    'trial'     => ['🆓 체험', '#27ae60'],
    'followup'  => ['📅 팔로업', '#e67e22'],
    'complaint' => ['😤 불만', '#e74c3c'],
    'upsell'    => ['💰 업셀', '#8e44ad'],
    'churn'     => ['🚪 이탈', '#c0392b'],
    'support'   => ['🔧 기술지원', '#3498db'],
];

$status_labels = [
    'new'                => ['🆕 신규', '#4a90e2', 'badge-blue'],
    'in_progress'        => ['🔄 진행중', '#e67e22', 'badge-orange'],
    'resolved'           => ['✅ 해결', '#27ae60', 'badge-green'],
    'followup_scheduled' => ['📅 팔로업예정', '#8e44ad', 'badge-purple'],
    'closed'             => ['🔒 종료', '#95a5a6', 'badge-gray'],
];

$priority_icons = ['⬜', '🟡', '🟠', '🔴'];

$page_title = '고객 상담 CRM';
include_once('./admin.head.php');
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">

<link rel="stylesheet" href="./css/admin_extend_alpha.css">

<div class="alpha-dash">

    <!-- 페이지 헤더 -->
    <div class="alpha-page-header">
        <div class="alpha-page-header__inner">
            <h2 class="alpha-page-title">🤝 고객 상담 CRM</h2>
            <p class="alpha-page-subtitle">상담이력 · 팔로업 · 전환추적 · 고객관리</p>
        </div>
        <div class="alpha-page-time">
            <span class="time-badge">🕐 <?php echo date('Y-m-d H:i'); ?> 기준</span>
            <button onclick="document.getElementById('addModal').style.display='flex'" class="alpha-btn alpha-btn--primary" style="margin-left:10px;">➕ 상담 등록</button>
        </div>
    </div>

    <?php if ($msg): ?>
    <div style="background:#e6f7ef;color:#1a7a4a;padding:10px 16px;border-radius:8px;font-size:13px;margin-bottom:16px;border-left:4px solid #27ae60;"><?php echo $msg; ?></div>
    <?php endif; ?>

    <!-- KPI -->
    <div class="alpha-kpi-grid" style="grid-template-columns:repeat(7,1fr);margin-bottom:20px;">
        <div class="alpha-kpi alpha-kpi--blue">
            <div class="alpha-kpi__icon">📊</div>
            <div class="alpha-kpi__body">
                <div class="alpha-kpi__label">전체 상담</div>
                <div class="alpha-kpi__val"><?php echo number_format($kpi_total); ?></div>
            </div>
        </div>
        <div class="alpha-kpi alpha-kpi--primary">
            <div class="alpha-kpi__icon">🆕</div>
            <div class="alpha-kpi__body">
                <div class="alpha-kpi__label">신규</div>
                <div class="alpha-kpi__val"><?php echo number_format($kpi_new); ?></div>
            </div>
        </div>
        <div class="alpha-kpi alpha-kpi--orange">
            <div class="alpha-kpi__icon">🔄</div>
            <div class="alpha-kpi__body">
                <div class="alpha-kpi__label">진행중</div>
                <div class="alpha-kpi__val"><?php echo number_format($kpi_progress); ?></div>
            </div>
        </div>
        <div class="alpha-kpi <?php echo $kpi_followup > 0 ? 'alpha-kpi--urgent' : 'alpha-kpi--green'; ?>">
            <div class="alpha-kpi__icon"><?php echo $kpi_followup > 0 ? '⏰' : '📅'; ?></div>
            <div class="alpha-kpi__body">
                <div class="alpha-kpi__label">팔로업 대기</div>
                <div class="alpha-kpi__val"><?php echo number_format($kpi_followup); ?></div>
            </div>
        </div>
        <div class="alpha-kpi alpha-kpi--green">
            <div class="alpha-kpi__icon">✅</div>
            <div class="alpha-kpi__body">
                <div class="alpha-kpi__label">해결</div>
                <div class="alpha-kpi__val"><?php echo number_format($kpi_resolved); ?></div>
            </div>
        </div>
        <div class="alpha-kpi alpha-kpi--blue">
            <div class="alpha-kpi__icon">📈</div>
            <div class="alpha-kpi__body">
                <div class="alpha-kpi__label">전환율</div>
                <div class="alpha-kpi__val"><?php echo $conv_rate; ?>%</div>
            </div>
        </div>
        <div class="alpha-kpi alpha-kpi--primary">
            <div class="alpha-kpi__icon">📋</div>
            <div class="alpha-kpi__body">
                <div class="alpha-kpi__label">오늘</div>
                <div class="alpha-kpi__val"><?php echo number_format($kpi_today); ?></div>
            </div>
        </div>
    </div>

    <!-- 탭 -->
    <div style="display:flex;gap:6px;margin-bottom:16px;flex-wrap:wrap;">
        <?php
        $tabs = ['all' => '전체', 'today' => '오늘', 'followup' => '팔로업 대기', 'urgent' => '긴급'];
        foreach ($tabs as $tk => $tv):
            $active = ($f_tab === $tk) ? 'background:#c01535;color:#fff;' : 'background:#fff;color:#555;border:1px solid #ddd;';
        ?>
        <a href="?tab=<?php echo $tk; ?>" style="<?php echo $active; ?>padding:6px 14px;border-radius:20px;font-size:12px;font-weight:600;text-decoration:none;"><?php echo $tv; ?></a>
        <?php endforeach; ?>
    </div>

    <!-- 필터 -->
    <div class="alpha-filter-bar" style="background:#fff;border-radius:10px;padding:14px 18px;margin-bottom:18px;box-shadow:0 2px 8px rgba(0,0,0,.06);">
        <form method="get" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
            <input type="hidden" name="tab" value="<?php echo htmlspecialchars($f_tab); ?>">
            <select name="status" class="alpha-input alpha-select" style="min-width:120px;">
                <option value="">전체 상태</option>
                <?php foreach ($status_labels as $sk => $sv): ?>
                <option value="<?php echo $sk; ?>" <?php echo $f_status === $sk ? 'selected' : ''; ?>><?php echo $sv[0]; ?></option>
                <?php endforeach; ?>
            </select>
            <select name="type" class="alpha-input alpha-select" style="min-width:120px;">
                <option value="">전체 유형</option>
                <?php foreach ($type_labels as $tk => $tv): ?>
                <option value="<?php echo $tk; ?>" <?php echo $f_type === $tk ? 'selected' : ''; ?>><?php echo $tv[0]; ?></option>
                <?php endforeach; ?>
            </select>
            <input type="text" name="search" class="alpha-input" placeholder="이름/전화/제목 검색" value="<?php echo htmlspecialchars($f_search); ?>">
            <button type="submit" class="alpha-btn alpha-btn--primary">🔍 검색</button>
            <a href="./alpha_crm.php" class="alpha-btn alpha-btn--outline" style="text-decoration:none;">초기화</a>
        </form>
    </div>

    <!-- 상담 목록 -->
    <div class="alpha-table-wrap" style="background:#fff;border-radius:10px;padding:16px;box-shadow:0 2px 8px rgba(0,0,0,.06);">
        <table class="alpha-table" style="width:100%;border-collapse:collapse;font-size:13px;">
            <thead>
                <tr style="background:#f5f7fb;">
                    <th style="padding:10px 8px;text-align:left;font-weight:600;color:#555;width:30px;">#</th>
                    <th style="padding:10px 8px;text-align:left;font-weight:600;color:#555;width:30px;">⚡</th>
                    <th style="padding:10px 8px;text-align:left;font-weight:600;color:#555;">채널</th>
                    <th style="padding:10px 8px;text-align:left;font-weight:600;color:#555;">유형</th>
                    <th style="padding:10px 8px;text-align:left;font-weight:600;color:#555;">고객명</th>
                    <th style="padding:10px 8px;text-align:left;font-weight:600;color:#555;">제목</th>
                    <th style="padding:10px 8px;text-align:left;font-weight:600;color:#555;">등급</th>
                    <th style="padding:10px 8px;text-align:left;font-weight:600;color:#555;">상태</th>
                    <th style="padding:10px 8px;text-align:left;font-weight:600;color:#555;">팔로업</th>
                    <th style="padding:10px 8px;text-align:left;font-weight:600;color:#555;">등록일</th>
                    <th style="padding:10px 8px;text-align:left;font-weight:600;color:#555;">액션</th>
                </tr>
            </thead>
            <tbody>
            <?php if (empty($items)): ?>
                <tr><td colspan="11" style="text-align:center;padding:30px;color:#aaa;">상담 내역이 없습니다.</td></tr>
            <?php else: ?>
            <?php foreach ($items as $i => $item):
                $ch = $channel_labels[$item['crm_channel']] ?? ['📌 기타', '#999'];
                $tp = $type_labels[$item['crm_type']] ?? ['❓', '#999'];
                $st = $status_labels[$item['crm_status']] ?? ['❓', '#999', 'badge-gray'];
                $pr = $priority_icons[$item['crm_priority']] ?? '⬜';
                $grade_icons = ['none' => '-', 'gold' => '🥇', 'platinum' => '🏆', 'diamond' => '💎'];
                $gi = $grade_icons[$item['crm_grade']] ?? '-';
                $fu = $item['crm_followup_date'] ?? '';
                $fu_cls = '';
                if ($fu) {
                    $fd = strtotime($fu);
                    if ($fd < strtotime('today')) $fu_cls = 'color:#e74c3c;font-weight:700;';
                    elseif ($fd == strtotime('today')) $fu_cls = 'color:#e67e22;font-weight:700;';
                    else $fu_cls = 'color:#27ae60;';
                }
                $row_bg = $item['crm_priority'] >= 2 ? 'background:#fff8f8;' : '';
            ?>
            <tr style="border-bottom:1px solid #f0f2f7;<?php echo $row_bg; ?>">
                <td style="padding:8px;color:#aaa;font-size:12px;"><?php echo number_format($total_count - $offset - $i); ?></td>
                <td style="padding:8px;"><?php echo $pr; ?></td>
                <td style="padding:8px;"><span style="font-size:12px;color:<?php echo $ch[1]; ?>;"><?php echo $ch[0]; ?></span></td>
                <td style="padding:8px;"><span style="font-size:12px;color:<?php echo $tp[1]; ?>;"><?php echo $tp[0]; ?></span></td>
                <td style="padding:8px;font-weight:600;"><?php echo htmlspecialchars($item['crm_name'] ?: '-'); ?></td>
                <td style="padding:8px;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                    <?php echo htmlspecialchars(mb_substr($item['crm_title'], 0, 40)); ?>
                    <?php if ($item['crm_memo']): ?><span style="color:#c01535;font-size:11px;">💬</span><?php endif; ?>
                </td>
                <td style="padding:8px;"><?php echo $gi; ?></td>
                <td style="padding:8px;">
                    <form method="post" style="display:inline;">
                        <input type="hidden" name="action" value="update_status">
                        <input type="hidden" name="crm_id" value="<?php echo $item['crm_id']; ?>">
                        <select name="crm_status" onchange="this.form.submit()" style="font-size:11px;padding:3px 6px;border:1px solid #ddd;border-radius:4px;background:<?php echo $st[1]; ?>20;color:<?php echo $st[1]; ?>;font-weight:600;">
                            <?php foreach ($status_labels as $sk => $sv): ?>
                            <option value="<?php echo $sk; ?>" <?php echo $item['crm_status'] === $sk ? 'selected' : ''; ?>><?php echo $sv[0]; ?></option>
                            <?php endforeach; ?>
                        </select>
                    </form>
                </td>
                <td style="padding:8px;font-size:12px;<?php echo $fu_cls; ?>"><?php echo $fu ?: '-'; ?></td>
                <td style="padding:8px;font-size:12px;color:#888;"><?php echo substr($item['crm_created'], 0, 16); ?></td>
                <td style="padding:8px;">
                    <button onclick="showDetail(<?php echo $item['crm_id']; ?>)" style="font-size:11px;padding:3px 8px;border:1px solid #ddd;border-radius:4px;cursor:pointer;background:#fff;">📋</button>
                    <button onclick="showMemo(<?php echo $item['crm_id']; ?>)" style="font-size:11px;padding:3px 8px;border:1px solid #ddd;border-radius:4px;cursor:pointer;background:#fff;">💬</button>
                </td>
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
        $qstr = '&tab=' . urlencode($f_tab);
        if ($f_status) $qstr .= '&status=' . urlencode($f_status);
        if ($f_type)   $qstr .= '&type=' . urlencode($f_type);
        if ($f_search) $qstr .= '&search=' . urlencode($f_search);
        $start_page = max(1, $page - 4);
        $end_page   = min($total_pages, $start_page + 9);
        if ($page > 1): ?>
        <a href="?page=1<?php echo $qstr; ?>" style="padding:6px 10px;border:1px solid #ddd;border-radius:6px;text-decoration:none;font-size:13px;color:#555;">«</a>
        <?php endif;
        for ($p = $start_page; $p <= $end_page; $p++):
            $act = $p == $page ? 'background:#c01535;color:#fff;border-color:#c01535;' : '';
        ?>
        <a href="?page=<?php echo $p; ?><?php echo $qstr; ?>" style="padding:6px 10px;border:1px solid #ddd;border-radius:6px;text-decoration:none;font-size:13px;color:#555;<?php echo $act; ?>"><?php echo $p; ?></a>
        <?php endfor;
        if ($page < $total_pages): ?>
        <a href="?page=<?php echo $total_pages; ?><?php echo $qstr; ?>" style="padding:6px 10px;border:1px solid #ddd;border-radius:6px;text-decoration:none;font-size:13px;color:#555;">»</a>
        <?php endif; ?>
        <span style="font-size:12px;color:#888;margin-left:12px;"><?php echo number_format($total_count); ?>건</span>
    </div>
    <?php endif; ?>

</div>

<!-- ═════════ 상담 등록 모달 ═════════ -->
<div id="addModal" style="display:none;position:fixed;inset:0;z-index:11000;align-items:center;justify-content:center;background:rgba(0,0,0,0.5);">
    <div style="background:#fff;border-radius:12px;width:90%;max-width:580px;max-height:85vh;overflow-y:auto;box-shadow:0 16px 48px rgba(0,0,0,.2);">
        <div style="background:linear-gradient(135deg,#c01535,#8e0a23);color:#fff;padding:14px 20px;font-size:15px;font-weight:700;display:flex;justify-content:space-between;align-items:center;border-radius:12px 12px 0 0;">
            <span>➕ 상담 등록</span>
            <button onclick="document.getElementById('addModal').style.display='none'" style="background:none;border:none;color:#fff;font-size:20px;cursor:pointer;">×</button>
        </div>
        <form method="post" style="padding:20px;">
            <input type="hidden" name="action" value="add">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">고객명 *</label>
                    <input type="text" name="crm_name" required style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                </div>
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">연락처</label>
                    <input type="text" name="crm_phone" placeholder="010-0000-0000" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                </div>
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">이메일</label>
                    <input type="email" name="crm_email" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                </div>
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">회원ID</label>
                    <input type="text" name="mb_id" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                </div>
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">상담채널</label>
                    <select name="crm_channel" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                        <?php foreach ($channel_labels as $ck => $cv): ?>
                        <option value="<?php echo $ck; ?>"><?php echo $cv[0]; ?></option>
                        <?php endforeach; ?>
                    </select>
                </div>
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">유형</label>
                    <select name="crm_type" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                        <?php foreach ($type_labels as $tk => $tv): ?>
                        <option value="<?php echo $tk; ?>"><?php echo $tv[0]; ?></option>
                        <?php endforeach; ?>
                    </select>
                </div>
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">등급</label>
                    <select name="crm_grade" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                        <option value="none">미정</option>
                        <option value="gold">🥇 골드</option>
                        <option value="platinum">🏆 플래티넘</option>
                        <option value="diamond">💎 다이아</option>
                    </select>
                </div>
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">우선순위</label>
                    <select name="crm_priority" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                        <option value="0">⬜ 일반</option>
                        <option value="1">🟡 보통</option>
                        <option value="2">🟠 높음</option>
                        <option value="3">🔴 긴급</option>
                    </select>
                </div>
            </div>
            <div style="margin-top:12px;">
                <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">상담 제목 *</label>
                <input type="text" name="crm_title" required style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
            </div>
            <div style="margin-top:12px;">
                <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">상담 내용</label>
                <textarea name="crm_content" rows="4" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;resize:vertical;"></textarea>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px;">
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">팔로업 일자</label>
                    <input type="date" name="crm_followup_date" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                </div>
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">메모</label>
                    <input type="text" name="crm_memo" placeholder="내부 메모" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                </div>
            </div>
            <div style="margin-top:18px;display:flex;justify-content:flex-end;gap:8px;">
                <button type="button" onclick="document.getElementById('addModal').style.display='none'" style="padding:8px 16px;border:1px solid #ddd;border-radius:6px;cursor:pointer;font-size:13px;background:#fff;">취소</button>
                <button type="submit" style="padding:8px 20px;border:none;border-radius:6px;cursor:pointer;font-size:13px;font-weight:600;background:#c01535;color:#fff;">등록</button>
            </div>
        </form>
    </div>
</div>

<!-- ═════════ 메모 추가 모달 ═════════ -->
<div id="memoModal" style="display:none;position:fixed;inset:0;z-index:11000;align-items:center;justify-content:center;background:rgba(0,0,0,0.5);">
    <div style="background:#fff;border-radius:12px;width:90%;max-width:420px;box-shadow:0 16px 48px rgba(0,0,0,.2);">
        <div style="background:linear-gradient(135deg,#c01535,#8e0a23);color:#fff;padding:14px 20px;font-size:15px;font-weight:700;display:flex;justify-content:space-between;align-items:center;border-radius:12px 12px 0 0;">
            <span>💬 메모 추가</span>
            <button onclick="document.getElementById('memoModal').style.display='none'" style="background:none;border:none;color:#fff;font-size:20px;cursor:pointer;">×</button>
        </div>
        <form method="post" style="padding:20px;">
            <input type="hidden" name="action" value="add_memo">
            <input type="hidden" name="crm_id" id="memo_crm_id" value="">
            <textarea name="crm_memo" rows="4" required placeholder="메모를 입력하세요..." style="width:100%;padding:10px;border:1px solid #ddd;border-radius:6px;font-size:13px;resize:vertical;"></textarea>
            <div style="margin-top:12px;display:flex;justify-content:flex-end;gap:8px;">
                <button type="button" onclick="document.getElementById('memoModal').style.display='none'" style="padding:8px 16px;border:1px solid #ddd;border-radius:6px;cursor:pointer;font-size:13px;background:#fff;">취소</button>
                <button type="submit" style="padding:8px 20px;border:none;border-radius:6px;cursor:pointer;font-size:13px;font-weight:600;background:#c01535;color:#fff;">추가</button>
            </div>
        </form>
    </div>
</div>

<!-- ═════════ CRM 상세 보기/수정 모달 ═════════ -->
<div id="detailModal" style="display:none;position:fixed;inset:0;z-index:11000;align-items:center;justify-content:center;background:rgba(0,0,0,0.5);">
    <div style="background:#fff;border-radius:12px;width:90%;max-width:720px;max-height:90vh;overflow-y:auto;box-shadow:0 16px 48px rgba(0,0,0,.2);">
        <div style="background:linear-gradient(135deg,#c01535,#8e0a23);color:#fff;padding:14px 20px;font-size:15px;font-weight:700;display:flex;justify-content:space-between;align-items:center;border-radius:12px 12px 0 0;">
            <span>📋 CRM 상세 정보</span>
            <button onclick="document.getElementById('detailModal').style.display='none'" style="background:none;border:none;color:#fff;font-size:20px;cursor:pointer;">×</button>
        </div>
        <form id="detailForm" method="post" style="padding:20px;">
            <input type="hidden" name="action" value="update">
            <input type="hidden" name="crm_id" id="detail_crm_id" value="">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">회원ID</label>
                    <input type="text" name="mb_id" id="detail_mb_id" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                </div>
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">고객명 *</label>
                    <input type="text" name="crm_name" id="detail_name" required style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                </div>
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">연락처</label>
                    <input type="text" name="crm_phone" id="detail_phone" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                </div>
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">이메일</label>
                    <input type="email" name="crm_email" id="detail_email" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                </div>
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">상담채널</label>
                    <select name="crm_channel" id="detail_channel" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                        <option value="phone">📞 전화</option>
                        <option value="kakao">💬 카카오톡</option>
                        <option value="telegram">✈️ 텔레그램</option>
                        <option value="email">📧 이메일</option>
                        <option value="visit">🏢 방문</option>
                        <option value="online">🌐 온라인</option>
                        <option value="other">📌 기타</option>
                    </select>
                </div>
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">유형</label>
                    <select name="crm_type" id="detail_type" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                        <option value="inquiry">❓ 문의</option>
                        <option value="trial">🆓 체험</option>
                        <option value="followup">📅 팔로업</option>
                        <option value="complaint">😤 불만</option>
                        <option value="upsell">💰 업셀</option>
                        <option value="churn">🚪 이탈</option>
                        <option value="support">🔧 기술지원</option>
                    </select>
                </div>
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">등급</label>
                    <select name="crm_grade" id="detail_grade" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                        <option value="none">미정</option>
                        <option value="gold">🥇 골드</option>
                        <option value="platinum">🏆 플래티넘</option>
                        <option value="diamond">💎 다이아</option>
                    </select>
                </div>
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">우선순위</label>
                    <select name="crm_priority" id="detail_priority" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                        <option value="0">⬜ 일반</option>
                        <option value="1">🟡 보통</option>
                        <option value="2">🟠 높음</option>
                        <option value="3">🔴 긴급</option>
                    </select>
                </div>
            </div>
            <div style="margin-top:12px;">
                <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">상담 제목 *</label>
                <input type="text" name="crm_title" id="detail_title" required style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
            </div>
            <div style="margin-top:12px;">
                <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">상담 내용</label>
                <textarea name="crm_content" id="detail_content" rows="4" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;resize:vertical;"></textarea>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px;">
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">상태</label>
                    <select name="crm_status" id="detail_status" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                        <option value="new">🆕 신규</option>
                        <option value="in_progress">🔄 진행중</option>
                        <option value="resolved">✅ 해결</option>
                        <option value="followup_scheduled">📅 팔로업예정</option>
                        <option value="closed">🔒 종료</option>
                    </select>
                </div>
                <div>
                    <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">팔로업 일자</label>
                    <input type="date" name="crm_followup_date" id="detail_followup" style="width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                </div>
            </div>
            <div style="margin-top:18px;display:flex;justify-content:flex-end;gap:8px;">
                <button type="button" onclick="document.getElementById('detailModal').style.display='none'" style="padding:8px 16px;border:1px solid #ddd;border-radius:6px;cursor:pointer;font-size:13px;background:#fff;">취소</button>
                <button type="submit" style="padding:8px 20px;border:none;border-radius:6px;cursor:pointer;font-size:13px;font-weight:600;background:#c01535;color:#fff;">저장</button>
            </div>
        </form>
    </div>
</div>

<script>
function showMemo(id) {
    document.getElementById('memo_crm_id').value = id;
    document.getElementById('memoModal').style.display = 'flex';
}
function showDetail(id) {
    fetch('?ajax=get_detail&crm_id=' + encodeURIComponent(id))
        .then(r => r.ok ? r.json() : Promise.reject(r))
        .then(data => {
            document.getElementById('detail_crm_id').value = data.crm_id;
            document.getElementById('detail_mb_id').value = data.mb_id || '';
            document.getElementById('detail_name').value = data.crm_name;
            document.getElementById('detail_phone').value = data.crm_phone || '';
            document.getElementById('detail_email').value = data.crm_email || '';
            document.getElementById('detail_channel').value = data.crm_channel;
            document.getElementById('detail_type').value = data.crm_type;
            document.getElementById('detail_grade').value = data.crm_grade;
            document.getElementById('detail_priority').value = data.crm_priority;
            document.getElementById('detail_title').value = data.crm_title;
            document.getElementById('detail_content').value = data.crm_content || '';
            document.getElementById('detail_status').value = data.crm_status;
            document.getElementById('detail_followup').value = data.crm_followup_date || '';
            document.getElementById('detailModal').style.display = 'flex';
        })
        .catch(err => {
            alert('CRM 정보를 불러오지 못했습니다.');
            console.error(err);
        });
}
document.getElementById('detailForm').addEventListener('submit', function(e) {
    e.preventDefault();
    var form = this;
    var formData = new FormData(form);
    fetch('?ajax=1', { method: 'POST', body: formData })
        .then(r => r.ok ? r.json() : Promise.reject(r))
        .then(data => {
            if (data.success) {
                alert('✅ 정보 수정 완료');
                document.getElementById('detailModal').style.display = 'none';
                window.location.reload();
            }
        })
        .catch(err => {
            alert('저장 중 오류 발생');
            console.error(err);
        });
});
</script>

<?php include_once('./admin.tail.php'); ?>
