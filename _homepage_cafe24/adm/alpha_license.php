<?php
/**
 * alpha_license.php — 알파시스템 라이센스 관리 v2.0
 * Mock 데이터 → 실제 DB CRUD 전환 (2026-03-27)
 * 테이블 자동 생성 + 발급/연장/등급변경/잠금/해제 전부 DB 연동
 */
$sub_menu = "990200";
include_once('./_common.php');

$page_title = '라이센스 관리';

// ─────────────────────────────────────────────
// alpha_license 테이블 자동 생성
// ─────────────────────────────────────────────
$tbl_check = sql_fetch("SHOW TABLES LIKE 'alpha_license'");
if (!$tbl_check) {
    sql_query("CREATE TABLE alpha_license (
        lic_id BIGINT AUTO_INCREMENT PRIMARY KEY,
        mb_id VARCHAR(100) NOT NULL DEFAULT '',
        mb_name VARCHAR(100) NOT NULL DEFAULT '',
        grade ENUM('trial','gold','platinum','diamond') NOT NULL DEFAULT 'gold',
        investment BIGINT NOT NULL DEFAULT 0,
        broker VARCHAR(100) NOT NULL DEFAULT '',
        issued_at DATE NOT NULL,
        expires_at DATE NOT NULL,
        status ENUM('active','expired','locked') NOT NULL DEFAULT 'active',
        memo TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_mb (mb_id),
        INDEX idx_grade (grade),
        INDEX idx_status (status),
        INDEX idx_expires (expires_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

    // 시드 데이터 삽입 (최초 1회)
    sql_query("INSERT INTO alpha_license (mb_id, mb_name, grade, investment, broker, issued_at, expires_at, status) VALUES
        ('hong123',  '홍길동', 'gold',     50000000,  '키움증권',      '2025-10-01', '2026-03-31', 'active'),
        ('kim2024',  '김철수', 'platinum', 150000000, '미래에셋증권',   '2025-11-15', '2026-03-27', 'active'),
        ('lee_tra',  '이영희', 'diamond',  300000000, '삼성증권',      '2025-09-01', '2026-03-20', 'active'),
        ('park99',   '박민준', 'gold',     30000000,  'NH투자증권',    '2025-08-20', '2026-02-28', 'expired'),
        ('choi_st',  '최유진', 'trial',    0,         'KB증권',        '2026-03-01', '2026-03-31', 'active'),
        ('jang88',   '장하준', 'platinum', 200000000, '한국투자증권',  '2025-12-01', '2026-03-28', 'active'),
        ('yoon_fx',  '윤세아', 'diamond',  500000000, '신한투자증권',  '2026-01-10', '2027-01-10', 'locked'),
        ('oh_trade', '오태양', 'gold',     80000000,  '대신증권',      '2026-02-01', '2026-03-26', 'active'),
        ('lim_inv',  '임수정', 'platinum', 120000000, '하나증권',      '2026-02-15', '2026-03-25', 'active'),
        ('shin_ko',  '신동욱', 'diamond',  450000000, 'DB금융투자',    '2026-03-05', '2027-03-05', 'active'),
        ('jung_m',   '정민서', 'gold',     45000000,  '키움증권',      '2026-03-10', '2026-09-10', 'active'),
        ('back_tr',  '백준호', 'trial',    0,         '미래에셋증권',  '2026-03-20', '2026-03-30', 'active')
    ");
}

// ─────────────────────────────────────────────
// AJAX 핸들러
// ─────────────────────────────────────────────

// AJAX: 회원 검색 (그누보드 member 테이블)
if (isset($_GET['ajax']) && $_GET['ajax'] === 'search_member') {
    header('Content-Type: application/json');
    $q = sql_escape(trim($_GET['q'] ?? ''));
    if (!$q) { echo json_encode(['results' => []]); exit; }
    $sql = "SELECT mb_id, mb_name, mb_email FROM {$g5['member_table']} WHERE mb_id LIKE '%{$q}%' OR mb_name LIKE '%{$q}%' ORDER BY mb_datetime DESC LIMIT 10";
    $result = sql_query($sql);
    $rows = [];
    while ($row = sql_fetch_array($result)) {
        $rows[] = ['mb_id' => $row['mb_id'], 'mb_name' => $row['mb_name'], 'mb_email' => $row['mb_email']];
    }
    echo json_encode(['results' => $rows]);
    exit;
}

// AJAX: 라이센스 목록 조회
if (isset($_GET['ajax']) && $_GET['ajax'] === 'list') {
    header('Content-Type: application/json');
    $grade  = sql_escape(trim($_GET['grade'] ?? ''));
    $status = sql_escape(trim($_GET['status'] ?? ''));
    $search = sql_escape(trim($_GET['search'] ?? ''));
    $page   = max(1, (int)($_GET['page'] ?? 1));
    $limit  = 20;
    $offset = ($page - 1) * $limit;

    $where = "WHERE 1=1";
    if ($grade)  $where .= " AND grade = '{$grade}'";
    if ($status) $where .= " AND status = '{$status}'";
    if ($search) $where .= " AND (mb_id LIKE '%{$search}%' OR mb_name LIKE '%{$search}%')";

    $total = (int)sql_fetch("SELECT COUNT(*) as cnt FROM alpha_license {$where}")['cnt'];
    $sql = "SELECT * FROM alpha_license {$where} ORDER BY lic_id DESC LIMIT {$limit} OFFSET {$offset}";
    $result = sql_query($sql);
    $rows = [];
    while ($row = sql_fetch_array($result)) {
        $rows[] = $row;
    }

    echo json_encode(['total' => $total, 'page' => $page, 'pageSize' => $limit, 'data' => $rows]);
    exit;
}

// AJAX: 라이센스 발급
if (isset($_GET['ajax']) && $_GET['ajax'] === 'issue' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    header('Content-Type: application/json');
    $data = json_decode(file_get_contents('php://input'), true);
    $mb_id   = sql_escape(trim($data['mb_id'] ?? ''));
    $mb_name = sql_escape(trim($data['mb_name'] ?? ''));
    $grade   = sql_escape(trim($data['grade'] ?? 'gold'));
    $invest  = (int)($data['investment'] ?? 0);
    $broker  = sql_escape(trim($data['broker'] ?? ''));
    $expires = sql_escape(trim($data['expires_at'] ?? ''));
    $memo    = sql_escape(trim($data['memo'] ?? ''));

    if (!$mb_id || !$broker || !$expires) {
        echo json_encode(['success' => false, 'error' => '필수 항목을 입력하세요.']);
        exit;
    }

    $today = date('Y-m-d');
    sql_query("INSERT INTO alpha_license (mb_id, mb_name, grade, investment, broker, issued_at, expires_at, status, memo) VALUES ('{$mb_id}', '{$mb_name}', '{$grade}', {$invest}, '{$broker}', '{$today}', '{$expires}', 'active', '{$memo}')");
    $new_id = sql_insert_id();

    echo json_encode(['success' => true, 'lic_id' => $new_id]);
    exit;
}

// AJAX: 라이센스 연장
if (isset($_GET['ajax']) && $_GET['ajax'] === 'extend' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    header('Content-Type: application/json');
    $data = json_decode(file_get_contents('php://input'), true);
    $lic_id  = (int)($data['lic_id'] ?? 0);
    $new_date = sql_escape(trim($data['new_expires'] ?? ''));

    if (!$lic_id || !$new_date) {
        echo json_encode(['success' => false, 'error' => '잘못된 요청입니다.']);
        exit;
    }

    sql_query("UPDATE alpha_license SET expires_at = '{$new_date}', status = 'active' WHERE lic_id = {$lic_id}");
    echo json_encode(['success' => true]);
    exit;
}

// AJAX: 등급 변경
if (isset($_GET['ajax']) && $_GET['ajax'] === 'grade' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    header('Content-Type: application/json');
    $data = json_decode(file_get_contents('php://input'), true);
    $lic_id = (int)($data['lic_id'] ?? 0);
    $grade  = sql_escape(trim($data['grade'] ?? ''));

    if (!$lic_id || !$grade) {
        echo json_encode(['success' => false, 'error' => '잘못된 요청입니다.']);
        exit;
    }

    sql_query("UPDATE alpha_license SET grade = '{$grade}' WHERE lic_id = {$lic_id}");
    echo json_encode(['success' => true]);
    exit;
}

// AJAX: 잠금/해제
if (isset($_GET['ajax']) && $_GET['ajax'] === 'lock' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    header('Content-Type: application/json');
    $data = json_decode(file_get_contents('php://input'), true);
    $lic_id = (int)($data['lic_id'] ?? 0);
    $lock   = (bool)($data['lock'] ?? false);

    if (!$lic_id) {
        echo json_encode(['success' => false, 'error' => '잘못된 요청입니다.']);
        exit;
    }

    $new_status = $lock ? 'locked' : 'active';
    sql_query("UPDATE alpha_license SET status = '{$new_status}' WHERE lic_id = {$lic_id}");
    echo json_encode(['success' => true]);
    exit;
}

// AJAX: 라이센스 삭제
if (isset($_GET['ajax']) && $_GET['ajax'] === 'delete' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    header('Content-Type: application/json');
    $data = json_decode(file_get_contents('php://input'), true);
    $lic_id = (int)($data['lic_id'] ?? 0);
    if (!$lic_id) {
        echo json_encode(['success' => false, 'error' => '잘못된 요청입니다.']);
        exit;
    }
    sql_query("DELETE FROM alpha_license WHERE lic_id = {$lic_id}");
    echo json_encode(['success' => true]);
    exit;
}

// ─────────────────────────────────────────────
// KPI 계산 (서버사이드)
// ─────────────────────────────────────────────
$today_str = date('Y-m-d');
$week_later = date('Y-m-d', strtotime('+7 days'));
$this_month = date('Y-m');

$total_count   = (int)sql_fetch("SELECT COUNT(*) as cnt FROM alpha_license")['cnt'];
$active_count  = (int)sql_fetch("SELECT COUNT(*) as cnt FROM alpha_license WHERE status = 'active'")['cnt'];
$expiring_soon = (int)sql_fetch("SELECT COUNT(*) as cnt FROM alpha_license WHERE status = 'active' AND expires_at BETWEEN '{$today_str}' AND '{$week_later}'")['cnt'];
$new_this_month = (int)sql_fetch("SELECT COUNT(*) as cnt FROM alpha_license WHERE issued_at LIKE '{$this_month}%'")['cnt'];

include_once('./admin.head.php');
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
/* ── KPI Cards ── */
.lic-kpi-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 14px;
    margin-bottom: 22px;
}
.lic-kpi-card {
    background: #fff;
    border: 1px solid #e0e6ef;
    border-radius: 10px;
    padding: 18px 20px;
    display: flex;
    align-items: center;
    gap: 14px;
    box-shadow: 0 2px 8px rgba(0,0,0,.05);
}
.lic-kpi-icon {
    width: 48px; height: 48px;
    border-radius: 12px;
    display: flex; align-items: center; justify-content: center;
    font-size: 22px; flex-shrink: 0;
}
.lic-kpi-icon.blue   { background: #e8f0ff; }
.lic-kpi-icon.green  { background: #e8f8f0; }
.lic-kpi-icon.orange { background: #fff4e6; }
.lic-kpi-icon.purple { background: #f3e8ff; }
.lic-kpi-label { font-size: 12px; color: #888; margin-bottom: 4px; }
.lic-kpi-value { font-size: 26px; font-weight: 800; color: #1a2236; line-height: 1; }
.lic-kpi-sub   { font-size: 11px; color: #aaa; margin-top: 3px; }

/* ── Filter Area ── */
.lic-filter-box {
    background: #fff;
    border: 1px solid #e0e6ef;
    border-radius: 10px;
    padding: 16px 20px;
    margin-bottom: 16px;
    box-shadow: 0 2px 8px rgba(0,0,0,.04);
}
.lic-tab-row {
    display: flex;
    gap: 6px;
    margin-bottom: 12px;
    flex-wrap: wrap;
}
.lic-tab {
    padding: 6px 16px;
    border: 1.5px solid #dde3ec;
    background: #f7f9fc;
    cursor: pointer;
    font-size: 13px;
    border-radius: 20px;
    transition: all .15s;
    font-weight: 500;
}
.lic-tab:hover { border-color: #4a90e2; color: #4a90e2; }
.lic-tab.active { background: #4a90e2; color: #fff; border-color: #4a90e2; font-weight: 700; }

.lic-filter-row {
    display: flex;
    gap: 10px;
    align-items: center;
    flex-wrap: wrap;
}
.lic-filter-row select,
.lic-filter-row input {
    border: 1.5px solid #dde3ec;
    border-radius: 6px;
    padding: 7px 12px;
    font-size: 13px;
    background: #fff;
    outline: none;
    transition: border-color .15s;
}
.lic-filter-row select:focus,
.lic-filter-row input:focus { border-color: #4a90e2; }
.lic-filter-row input { width: 220px; }

/* ── Table ── */
.lic-table-wrap {
    background: #fff;
    border: 1px solid #e0e6ef;
    border-radius: 10px;
    overflow: hidden;
    box-shadow: 0 2px 8px rgba(0,0,0,.04);
    margin-bottom: 16px;
}
.lic-table-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 14px 18px;
    border-bottom: 1px solid #e0e6ef;
}
.lic-table-header h3 { margin: 0; font-size: 15px; font-weight: 700; color: #1a2236; }
.lic-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.lic-table thead tr { background: #f7f9fc; }
.lic-table th {
    padding: 11px 10px;
    text-align: center;
    font-size: 12px;
    font-weight: 700;
    color: #555;
    border-bottom: 2px solid #e0e6ef;
    white-space: nowrap;
}
.lic-table td {
    padding: 11px 10px;
    text-align: center;
    border-bottom: 1px solid #f0f3f8;
    vertical-align: middle;
}
.lic-table tbody tr:hover { background: #f8faff; }
.lic-table tbody tr:last-child td { border-bottom: none; }

/* ── Grade Badge ── */
.grade-badge {
    display: inline-block;
    padding: 3px 10px;
    border-radius: 12px;
    font-size: 11px;
    font-weight: 700;
    white-space: nowrap;
}
.grade-gold     { background: #fff8e1; color: #b8860b; border: 1px solid #f0c040; }
.grade-platinum { background: #ede7f6; color: #6a1b9a; border: 1px solid #ce93d8; }
.grade-diamond  { background: #e0f7fa; color: #006064; border: 1px solid #80deea; }
.grade-trial    { background: #fce4ec; color: #880e4f; border: 1px solid #f48fb1; }

/* ── D-day ── */
.dday-ok     { color: #27ae60; font-weight: 700; font-size: 12px; }
.dday-warn   { color: #e67e22; font-weight: 700; font-size: 12px; }
.dday-danger { color: #e74c3c; font-weight: 700; font-size: 12px; }
.dday-exp    { color: #aaa; font-weight: 700; font-size: 12px; }

/* ── Status Badge ── */
.status-badge {
    display: inline-block;
    padding: 3px 10px;
    border-radius: 12px;
    font-size: 11px;
    font-weight: 700;
}
.status-active  { background: #e8f8f0; color: #1e8449; }
.status-expired { background: #fdecea; color: #c0392b; }
.status-locked  { background: #f5f5f5; color: #777; }

/* ── Action Buttons ── */
.lic-btn {
    display: inline-block;
    padding: 4px 9px;
    border-radius: 5px;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    border: none;
    transition: all .15s;
    text-decoration: none;
}
.lic-btn-ext  { background: #e8f0ff; color: #2563eb; }
.lic-btn-ext:hover  { background: #2563eb; color: #fff; }
.lic-btn-grade { background: #f0f4ff; color: #5c35c7; }
.lic-btn-grade:hover { background: #5c35c7; color: #fff; }
.lic-btn-lock  { background: #fff4e6; color: #c05621; }
.lic-btn-lock:hover  { background: #c05621; color: #fff; }
.lic-btn-unlock { background: #e8f8f0; color: #1e8449; }
.lic-btn-unlock:hover { background: #1e8449; color: #fff; }
.lic-btn-del { background: #fdecea; color: #c0392b; }
.lic-btn-del:hover { background: #c0392b; color: #fff; }

/* ── Issue Button ── */
.btn-issue-main {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    background: linear-gradient(135deg, #4a90e2, #357abd);
    color: #fff;
    border: none;
    border-radius: 8px;
    padding: 10px 20px;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
    box-shadow: 0 2px 8px rgba(74,144,226,.3);
    transition: all .15s;
}
.btn-issue-main:hover { transform: translateY(-1px); box-shadow: 0 4px 12px rgba(74,144,226,.4); }

/* ── Modal ── */
.lic-modal-overlay {
    display: none;
    position: fixed; inset: 0;
    background: rgba(0,0,0,.5);
    z-index: 9999;
    align-items: center;
    justify-content: center;
}
.lic-modal-overlay.open { display: flex; }
.lic-modal {
    background: #fff;
    border-radius: 14px;
    padding: 28px 30px;
    width: 480px;
    max-width: 95vw;
    box-shadow: 0 20px 60px rgba(0,0,0,.2);
    position: relative;
    animation: modalIn .2s ease;
}
@keyframes modalIn {
    from { transform: translateY(-20px); opacity: 0; }
    to   { transform: translateY(0);    opacity: 1; }
}
.lic-modal h3 {
    margin: 0 0 20px;
    font-size: 17px;
    font-weight: 800;
    color: #1a2236;
    display: flex;
    align-items: center;
    gap: 8px;
}
.lic-modal-close {
    position: absolute; top: 16px; right: 18px;
    background: none; border: none; font-size: 20px;
    cursor: pointer; color: #888; line-height: 1;
}
.lic-modal-close:hover { color: #333; }
.lic-form-row {
    display: flex;
    flex-direction: column;
    gap: 5px;
    margin-bottom: 14px;
}
.lic-form-row label {
    font-size: 12px;
    font-weight: 700;
    color: #555;
}
.lic-form-row input,
.lic-form-row select {
    border: 1.5px solid #dde3ec;
    border-radius: 7px;
    padding: 9px 12px;
    font-size: 13px;
    outline: none;
    transition: border-color .15s;
    width: 100%;
    box-sizing: border-box;
}
.lic-form-row input:focus,
.lic-form-row select:focus { border-color: #4a90e2; }

.lic-form-row .mb-search-row {
    display: flex; gap: 6px;
}
.lic-form-row .mb-search-row input { flex: 1; }
.btn-mb-search {
    background: #f0f4ff;
    border: 1.5px solid #b8cefd;
    border-radius: 7px;
    padding: 9px 14px;
    font-size: 12px;
    font-weight: 700;
    color: #2563eb;
    cursor: pointer;
    white-space: nowrap;
}
.btn-mb-search:hover { background: #2563eb; color: #fff; }

.lic-modal-footer {
    display: flex;
    gap: 10px;
    justify-content: flex-end;
    margin-top: 22px;
    padding-top: 18px;
    border-top: 1px solid #f0f3f8;
}
.btn-modal-cancel {
    background: #f5f5f5;
    border: 1px solid #dde3ec;
    border-radius: 7px;
    padding: 10px 22px;
    font-size: 13px;
    font-weight: 600;
    color: #555;
    cursor: pointer;
}
.btn-modal-cancel:hover { background: #e0e0e0; }
.btn-modal-submit {
    background: linear-gradient(135deg, #4a90e2, #357abd);
    border: none;
    border-radius: 7px;
    padding: 10px 22px;
    font-size: 13px;
    font-weight: 700;
    color: #fff;
    cursor: pointer;
    box-shadow: 0 2px 8px rgba(74,144,226,.3);
}
.btn-modal-submit:hover { opacity: .9; }

/* ── Pagination ── */
.lic-pagination {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 4px;
    padding: 10px 0;
}
.lic-page-btn {
    width: 34px; height: 34px;
    border: 1.5px solid #dde3ec;
    background: #fff;
    border-radius: 7px;
    font-size: 13px;
    cursor: pointer;
    display: flex; align-items: center; justify-content: center;
    color: #555;
    font-weight: 500;
    transition: all .15s;
}
.lic-page-btn:hover { border-color: #4a90e2; color: #4a90e2; }
.lic-page-btn.active { background: #4a90e2; border-color: #4a90e2; color: #fff; font-weight: 700; }
.lic-page-btn:disabled { opacity: .4; cursor: default; }

/* ── Mini Modal ── */
.lic-mini-modal-overlay {
    display: none;
    position: fixed; inset: 0;
    background: rgba(0,0,0,.5);
    z-index: 9999;
    align-items: center;
    justify-content: center;
}
.lic-mini-modal-overlay.open { display: flex; }
.lic-mini-modal {
    background: #fff;
    border-radius: 12px;
    padding: 24px 26px;
    width: 340px;
    box-shadow: 0 20px 60px rgba(0,0,0,.2);
    animation: modalIn .2s ease;
}
.lic-mini-modal h4 { margin: 0 0 16px; font-size: 15px; font-weight: 800; }

/* ── Empty ── */
.lic-empty {
    text-align: center;
    padding: 50px 20px;
    color: #aaa;
    font-size: 14px;
}

/* ── Toast ── */
.lic-toast {
    position: fixed;
    bottom: 30px;
    right: 30px;
    background: #1a2236;
    color: #fff;
    padding: 14px 24px;
    border-radius: 10px;
    font-size: 14px;
    font-weight: 600;
    z-index: 99999;
    box-shadow: 0 8px 30px rgba(0,0,0,.3);
    animation: toastIn .3s ease;
    display: none;
}
.lic-toast.show { display: block; }
.lic-toast.success { background: #1e8449; }
.lic-toast.error { background: #c0392b; }
@keyframes toastIn {
    from { transform: translateY(20px); opacity: 0; }
    to   { transform: translateY(0);    opacity: 1; }
}

/* ── Member Search Results ── */
.mb-search-list {
    background: #fff;
    border: 1px solid #dde3ec;
    border-radius: 6px;
    max-height: 160px;
    overflow-y: auto;
    margin-top: 4px;
}
.mb-search-item {
    padding: 8px 12px;
    cursor: pointer;
    font-size: 13px;
    border-bottom: 1px solid #f0f3f8;
}
.mb-search-item:hover { background: #f0f4ff; }
.mb-search-item:last-child { border-bottom: none; }
</style>

<!-- ── KPI Cards ─────────────────────────────────────────── -->
<div class="lic-kpi-grid">
    <div class="lic-kpi-card">
        <div class="lic-kpi-icon blue">📋</div>
        <div>
            <div class="lic-kpi-label">전체 라이센스</div>
            <div class="lic-kpi-value"><?php echo $total_count; ?></div>
            <div class="lic-kpi-sub">전체 발급 건수</div>
        </div>
    </div>
    <div class="lic-kpi-card">
        <div class="lic-kpi-icon green">✅</div>
        <div>
            <div class="lic-kpi-label">활성 라이센스</div>
            <div class="lic-kpi-value"><?php echo $active_count; ?></div>
            <div class="lic-kpi-sub">현재 이용 중</div>
        </div>
    </div>
    <div class="lic-kpi-card">
        <div class="lic-kpi-icon orange">⚠️</div>
        <div>
            <div class="lic-kpi-label">만료 임박</div>
            <div class="lic-kpi-value" style="color:#e67e22;"><?php echo $expiring_soon; ?></div>
            <div class="lic-kpi-sub">D-7 이내</div>
        </div>
    </div>
    <div class="lic-kpi-card">
        <div class="lic-kpi-icon purple">🆕</div>
        <div>
            <div class="lic-kpi-label">이번달 신규</div>
            <div class="lic-kpi-value" style="color:#6a1b9a;"><?php echo $new_this_month; ?></div>
            <div class="lic-kpi-sub"><?php echo date('Y년 m월'); ?></div>
        </div>
    </div>
</div>

<!-- ── Filter Area ─────────────────────────────────────────── -->
<div class="lic-filter-box">
    <div class="lic-tab-row" id="grade-tabs">
        <button class="lic-tab active" data-grade="">전체</button>
        <button class="lic-tab" data-grade="gold">🥇 골드</button>
        <button class="lic-tab" data-grade="platinum">🏆 플래티넘</button>
        <button class="lic-tab" data-grade="diamond">💎 다이아</button>
        <button class="lic-tab" data-grade="trial">🎯 체험</button>
    </div>
    <div class="lic-filter-row">
        <select id="filter-status" onchange="loadLicenses()">
            <option value="">상태 전체</option>
            <option value="active">활성</option>
            <option value="expired">만료</option>
            <option value="locked">잠금</option>
        </select>
        <input type="text" id="filter-search" placeholder="🔍 이름 또는 아이디 검색..." oninput="debounceLoad()">
        <button class="btn-issue-main" onclick="openModal('issue')">
            ➕ 라이센스 발급
        </button>
    </div>
</div>

<!-- ── Table ──────────────────────────────────────────────── -->
<div class="lic-table-wrap">
    <div class="lic-table-header">
        <h3>📋 라이센스 목록</h3>
        <span id="result-count" style="font-size:13px;color:#888;"></span>
    </div>
    <div style="overflow-x:auto;">
        <table class="lic-table">
            <thead>
                <tr>
                    <th style="width:160px;">회원</th>
                    <th style="width:100px;">등급</th>
                    <th style="width:90px;">총투자금</th>
                    <th style="width:100px;">증권사</th>
                    <th style="width:90px;">발급일</th>
                    <th style="width:90px;">만료일</th>
                    <th style="width:70px;">D-day</th>
                    <th style="width:70px;">상태</th>
                    <th>관리</th>
                </tr>
            </thead>
            <tbody id="lic-tbody">
                <tr><td colspan="9" class="lic-empty">로딩 중...</td></tr>
            </tbody>
        </table>
    </div>
</div>

<!-- ── Pagination ──────────────────────────────────────────── -->
<div class="lic-pagination" id="pagination"></div>

<!-- ── Issue Modal ─────────────────────────────────────────── -->
<div class="lic-modal-overlay" id="modal-issue">
    <div class="lic-modal">
        <button class="lic-modal-close" onclick="closeModal('issue')">✕</button>
        <h3>🎫 라이센스 발급</h3>

        <div class="lic-form-row">
            <label>회원 아이디 검색</label>
            <div class="mb-search-row">
                <input type="text" id="issue-mb-id" placeholder="아이디 입력..." oninput="searchMember()">
                <button class="btn-mb-search" onclick="searchMember()">검색</button>
            </div>
            <div id="mb-search-result"></div>
        </div>

        <div class="lic-form-row">
            <label>이름</label>
            <input type="text" id="issue-mb-name" placeholder="이름 (자동 입력)">
        </div>

        <div class="lic-form-row">
            <label>등급 선택</label>
            <select id="issue-grade">
                <option value="gold">🥇 골드</option>
                <option value="platinum">🏆 플래티넘</option>
                <option value="diamond">💎 다이아</option>
            </select>
        </div>

        <div class="lic-form-row">
            <label>총 투자금 (원)</label>
            <input type="number" id="issue-investment" placeholder="예: 50000000" min="0" step="1000000">
        </div>

        <div class="lic-form-row">
            <label>증권사</label>
            <select id="issue-broker">
                <option value="">-- 증권사 선택 --</option>
                <option>키움증권</option>
                <option>미래에셋증권</option>
                <option>삼성증권</option>
                <option>NH투자증권</option>
                <option>KB증권</option>
                <option>한국투자증권</option>
                <option>신한투자증권</option>
                <option>대신증권</option>
                <option>하나증권</option>
                <option>DB금융투자</option>
            </select>
        </div>

        <div class="lic-form-row">
            <label>만료일</label>
            <input type="date" id="issue-expires" min="<?php echo date('Y-m-d'); ?>">
        </div>

        <div class="lic-form-row">
            <label>메모 (내부용)</label>
            <input type="text" id="issue-memo" placeholder="내부 메모 (선택)">
        </div>

        <div class="lic-modal-footer">
            <button class="btn-modal-cancel" onclick="closeModal('issue')">취소</button>
            <button class="btn-modal-submit" onclick="submitIssue()">🎫 발급</button>
        </div>
    </div>
</div>

<!-- ── Grade Change Modal ──────────────────────────────────── -->
<div class="lic-mini-modal-overlay" id="modal-grade">
    <div class="lic-mini-modal">
        <h4>🔄 등급 변경</h4>
        <input type="hidden" id="grade-change-id">
        <div class="lic-form-row">
            <label>변경할 등급</label>
            <select id="grade-change-val">
                <option value="gold">🥇 골드</option>
                <option value="platinum">🏆 플래티넘</option>
                <option value="diamond">💎 다이아</option>
                <option value="trial">🎯 체험</option>
            </select>
        </div>
        <div class="lic-modal-footer">
            <button class="btn-modal-cancel" onclick="closeModal('grade')">취소</button>
            <button class="btn-modal-submit" onclick="submitGradeChange()">변경</button>
        </div>
    </div>
</div>

<!-- ── Extend Modal ────────────────────────────────────────── -->
<div class="lic-mini-modal-overlay" id="modal-extend">
    <div class="lic-mini-modal">
        <h4>📅 라이센스 연장</h4>
        <input type="hidden" id="extend-id">
        <div class="lic-form-row">
            <label>연장 기간</label>
            <select id="extend-period">
                <option value="30">1개월 (+30일)</option>
                <option value="90">3개월 (+90일)</option>
                <option value="180">6개월 (+180일)</option>
                <option value="365">1년 (+365일)</option>
            </select>
        </div>
        <div style="margin-top:10px;">
            <div class="lic-form-row">
                <label>또는 직접 날짜 지정</label>
                <input type="date" id="extend-date">
            </div>
        </div>
        <div class="lic-modal-footer">
            <button class="btn-modal-cancel" onclick="closeModal('extend')">취소</button>
            <button class="btn-modal-submit" onclick="submitExtend()">연장</button>
        </div>
    </div>
</div>

<!-- ── Toast ─────────────────────────────────────────────── -->
<div class="lic-toast" id="lic-toast"></div>

<script>
var currentPage = 1;
var currentGrade = '';
var debounceTimer;
var PAGE_URL = '<?php echo $_SERVER["PHP_SELF"]; ?>';

// ── Toast ────────────────────────────────────────────────────
function showToast(msg, type) {
    var t = document.getElementById('lic-toast');
    t.textContent = msg;
    t.className = 'lic-toast show ' + (type || 'success');
    clearTimeout(t._timer);
    t._timer = setTimeout(function() { t.className = 'lic-toast'; }, 3000);
}

// ── API Helper ───────────────────────────────────────────────
function apiCall(ajax, method, body) {
    var url = PAGE_URL + '?ajax=' + ajax;
    var opts = { method: method || 'GET', headers: {} };
    if (body) {
        opts.headers['Content-Type'] = 'application/json';
        opts.body = JSON.stringify(body);
    }
    return fetch(url, opts).then(function(r) { return r.json(); });
}

// ── Load Licenses (AJAX) ─────────────────────────────────────
function loadLicenses() {
    var search = document.getElementById('filter-search').value.trim();
    var status = document.getElementById('filter-status').value;
    var params = '&page=' + currentPage;
    if (currentGrade) params += '&grade=' + currentGrade;
    if (status)       params += '&status=' + status;
    if (search)       params += '&search=' + encodeURIComponent(search);

    fetch(PAGE_URL + '?ajax=list' + params)
        .then(function(r) { return r.json(); })
        .then(function(d) {
            renderTable(d.data, d.total);
            renderPagination(d.total, d.pageSize);
            document.getElementById('result-count').textContent = '총 ' + d.total + '건';
        })
        .catch(function(e) {
            document.getElementById('lic-tbody').innerHTML =
                '<tr><td colspan="9" class="lic-empty">⚠️ 데이터 로딩 실패</td></tr>';
        });
}

function debounceLoad() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function() { currentPage = 1; loadLicenses(); }, 400);
}

// ── Grade Tab ────────────────────────────────────────────────
document.getElementById('grade-tabs').addEventListener('click', function(e) {
    if (!e.target.classList.contains('lic-tab')) return;
    document.querySelectorAll('#grade-tabs .lic-tab').forEach(function(t) {
        t.classList.remove('active');
    });
    e.target.classList.add('active');
    currentGrade = e.target.dataset.grade;
    currentPage = 1;
    loadLicenses();
});

// ── Table Render ─────────────────────────────────────────────
function renderTable(rows, total) {
    var tbody = document.getElementById('lic-tbody');

    if (!rows || !rows.length) {
        tbody.innerHTML = '<tr><td colspan="9" class="lic-empty">📭 해당하는 라이센스가 없습니다.</td></tr>';
        return;
    }

    tbody.innerHTML = rows.map(function(l) {
        var id = l.lic_id;
        var dday = ddayHtml(l.expires_at, l.status);
        var badge = gradeBadge(l.grade);
        var status = statusBadge(l.status);
        var invest = formatInvestment(parseInt(l.investment));
        var lockBtn = l.status === 'locked'
            ? '<button class="lic-btn lic-btn-unlock" onclick="doLock(' + id + ', false)">해제</button>'
            : '<button class="lic-btn lic-btn-lock"   onclick="doLock(' + id + ', true)">잠금</button>';

        return '<tr>' +
            '<td style="text-align:left;padding-left:14px;">' +
                '<strong>' + escHtml(l.mb_name) + '</strong>' +
                '<br><span style="font-size:11px;color:#aaa;">@' + escHtml(l.mb_id) + '</span>' +
            '</td>' +
            '<td>' + badge + '</td>' +
            '<td>' + invest + '</td>' +
            '<td style="font-size:12px;">' + escHtml(l.broker || '—') + '</td>' +
            '<td style="font-size:12px;">' + escHtml(l.issued_at) + '</td>' +
            '<td style="font-size:12px;">' + escHtml(l.expires_at) + '</td>' +
            '<td>' + dday + '</td>' +
            '<td>' + status + '</td>' +
            '<td>' +
                '<button class="lic-btn lic-btn-ext"   onclick="openExtend(' + id + ', \'' + escHtml(l.expires_at) + '\')">연장</button> ' +
                '<button class="lic-btn lic-btn-grade" onclick="openGradeChange(' + id + ', \'' + l.grade + '\')">등급</button> ' +
                lockBtn + ' ' +
                '<button class="lic-btn lic-btn-del" onclick="doDelete(' + id + ')">삭제</button>' +
            '</td>' +
        '</tr>';
    }).join('');
}

function escHtml(s) {
    return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

function ddayHtml(expires_at, status) {
    if (status === 'expired') return '<span class="dday-exp">만료됨</span>';
    if (status === 'locked')  return '<span class="dday-exp">—</span>';
    var today = new Date(); today.setHours(0,0,0,0);
    var exp   = new Date(expires_at); exp.setHours(0,0,0,0);
    var diff  = Math.round((exp - today) / 86400000);
    if (diff < 0)  return '<span class="dday-exp">D+' + Math.abs(diff) + '</span>';
    if (diff <= 3) return '<span class="dday-danger">D-' + diff + '</span>';
    if (diff <= 7) return '<span class="dday-warn">D-' + diff + '</span>';
    return '<span class="dday-ok">D-' + diff + '</span>';
}

function gradeBadge(grade) {
    var map = {
        'gold':     '<span class="grade-badge grade-gold">🥇 골드</span>',
        'platinum': '<span class="grade-badge grade-platinum">🏆 플래티넘</span>',
        'diamond':  '<span class="grade-badge grade-diamond">💎 다이아</span>',
        'trial':    '<span class="grade-badge grade-trial">🎯 체험</span>',
    };
    return map[grade] || grade;
}

function statusBadge(status) {
    var map = {
        'active':  '<span class="status-badge status-active">활성</span>',
        'expired': '<span class="status-badge status-expired">만료</span>',
        'locked':  '<span class="status-badge status-locked">잠금</span>',
    };
    return map[status] || status;
}

function formatInvestment(val) {
    if (!val) return '—';
    if (val >= 100000000) return (val/100000000).toFixed(0) + '억';
    if (val >= 10000)     return (val/10000).toFixed(0) + '만';
    return val.toLocaleString();
}

// ── Pagination ───────────────────────────────────────────────
function renderPagination(total, pageSize) {
    var totalPages = Math.ceil(total / pageSize);
    var pg = document.getElementById('pagination');
    if (totalPages <= 1) { pg.innerHTML = ''; return; }

    var html = '';
    html += '<button class="lic-page-btn" onclick="goPage(' + (currentPage-1) + ')" ' +
        (currentPage===1?'disabled':'') + '>‹</button>';

    var start = Math.max(1, currentPage - 2);
    var end   = Math.min(totalPages, currentPage + 2);
    if (start > 1) html += '<button class="lic-page-btn" onclick="goPage(1)">1</button>';
    if (start > 2) html += '<span style="padding:0 4px;color:#aaa;">…</span>';

    for (var i = start; i <= end; i++) {
        html += '<button class="lic-page-btn ' + (i===currentPage?'active':'') +
            '" onclick="goPage(' + i + ')">' + i + '</button>';
    }

    if (end < totalPages - 1) html += '<span style="padding:0 4px;color:#aaa;">…</span>';
    if (end < totalPages)     html += '<button class="lic-page-btn" onclick="goPage(' + totalPages + ')">' + totalPages + '</button>';

    html += '<button class="lic-page-btn" onclick="goPage(' + (currentPage+1) + ')" ' +
        (currentPage===totalPages?'disabled':'') + '>›</button>';

    pg.innerHTML = html;
}

function goPage(p) {
    currentPage = p;
    loadLicenses();
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ── Modal ────────────────────────────────────────────────────
function openModal(id) {
    document.getElementById('modal-' + id).classList.add('open');
    document.body.style.overflow = 'hidden';
}
function closeModal(id) {
    document.getElementById('modal-' + id).classList.remove('open');
    document.body.style.overflow = '';
}

document.querySelectorAll('.lic-modal-overlay, .lic-mini-modal-overlay').forEach(function(el) {
    el.addEventListener('click', function(e) {
        if (e.target === el) { el.classList.remove('open'); document.body.style.overflow = ''; }
    });
});

// ── Member Search (DB 연동) ──────────────────────────────────
var mbSearchTimer;
function searchMember() {
    clearTimeout(mbSearchTimer);
    mbSearchTimer = setTimeout(function() {
        var q = document.getElementById('issue-mb-id').value.trim();
        var result = document.getElementById('mb-search-result');
        if (!q) { result.innerHTML = ''; return; }

        fetch(PAGE_URL + '?ajax=search_member&q=' + encodeURIComponent(q))
            .then(function(r) { return r.json(); })
            .then(function(d) {
                if (!d.results || !d.results.length) {
                    result.innerHTML = '<div style="margin-top:4px;font-size:12px;color:#e74c3c;">⚠️ 일치하는 회원이 없습니다.</div>';
                    document.getElementById('issue-mb-name').value = '';
                    return;
                }
                var html = '<div class="mb-search-list">';
                d.results.forEach(function(m) {
                    html += '<div class="mb-search-item" onclick="selectMember(\'' + escHtml(m.mb_id) + '\', \'' + escHtml(m.mb_name) + '\')">' +
                        '<strong>' + escHtml(m.mb_name) + '</strong> <span style="color:#888;">@' + escHtml(m.mb_id) + '</span>' +
                        (m.mb_email ? ' <span style="color:#aaa;font-size:11px;">' + escHtml(m.mb_email) + '</span>' : '') +
                    '</div>';
                });
                html += '</div>';
                result.innerHTML = html;
            })
            .catch(function() {
                result.innerHTML = '<div style="margin-top:4px;font-size:12px;color:#e74c3c;">⚠️ 검색 오류</div>';
            });
    }, 400);
}

function selectMember(mbId, mbName) {
    document.getElementById('issue-mb-id').value = mbId;
    document.getElementById('issue-mb-name').value = mbName;
    document.getElementById('mb-search-result').innerHTML =
        '<div style="margin-top:4px;font-size:12px;color:#27ae60;">✅ <strong>' + escHtml(mbName) + '</strong> 님 선택됨</div>';
}

// ── Submit Issue (DB) ────────────────────────────────────────
function submitIssue() {
    var mbId    = document.getElementById('issue-mb-id').value.trim();
    var mbName  = document.getElementById('issue-mb-name').value.trim();
    var grade   = document.getElementById('issue-grade').value;
    var invest  = document.getElementById('issue-investment').value;
    var broker  = document.getElementById('issue-broker').value;
    var expires = document.getElementById('issue-expires').value;

    if (!mbId)    { alert('회원 아이디를 입력하세요.'); return; }
    if (!broker)  { alert('증권사를 선택하세요.'); return; }
    if (!expires) { alert('만료일을 선택하세요.'); return; }

    var memo = document.getElementById('issue-memo') ? document.getElementById('issue-memo').value.trim() : '';
    apiCall('issue', 'POST', {
        mb_id: mbId, mb_name: mbName || mbId, grade: grade,
        investment: parseInt(invest) || 0, broker: broker, expires_at: expires, memo: memo
    }).then(function(d) {
        if (d.success) {
            closeModal('issue');
            showToast('✅ 라이센스가 발급되었습니다. (ID: ' + d.lic_id + ')', 'success');
            // 입력 폼 초기화
            document.getElementById('issue-mb-id').value = '';
            document.getElementById('issue-mb-name').value = '';
            document.getElementById('issue-investment').value = '';
            document.getElementById('issue-broker').value = '';
            document.getElementById('mb-search-result').innerHTML = '';
            if (document.getElementById('issue-memo')) document.getElementById('issue-memo').value = '';
            loadLicenses();
        } else {
            showToast('❌ ' + (d.error || '발급 실패'), 'error');
        }
    }).catch(function() { showToast('❌ 서버 오류', 'error'); });
}

// ── Extend (DB) ──────────────────────────────────────────────
function openExtend(id, expiresAt) {
    document.getElementById('extend-id').value = id;
    var base = expiresAt > new Date().toISOString().slice(0,10) ? expiresAt : new Date().toISOString().slice(0,10);
    document.getElementById('extend-date').value = base;
    openModal('extend');
}

function submitExtend() {
    var id = parseInt(document.getElementById('extend-id').value);
    var period = parseInt(document.getElementById('extend-period').value);
    var dateVal = document.getElementById('extend-date').value;

    var newDate;
    if (dateVal) {
        newDate = dateVal;
    } else {
        var base = new Date();
        base.setDate(base.getDate() + period);
        newDate = base.toISOString().slice(0,10);
    }

    apiCall('extend', 'POST', { lic_id: id, new_expires: newDate })
        .then(function(d) {
            closeModal('extend');
            if (d.success) {
                showToast('✅ 만료일이 ' + newDate + '로 연장되었습니다.', 'success');
                loadLicenses();
            } else {
                showToast('❌ ' + (d.error || '연장 실패'), 'error');
            }
        }).catch(function() { showToast('❌ 서버 오류', 'error'); });
}

// ── Grade Change (DB) ────────────────────────────────────────
function openGradeChange(id, currentGradeVal) {
    document.getElementById('grade-change-id').value = id;
    document.getElementById('grade-change-val').value = currentGradeVal;
    openModal('grade');
}

function submitGradeChange() {
    var id    = parseInt(document.getElementById('grade-change-id').value);
    var grade = document.getElementById('grade-change-val').value;

    apiCall('grade', 'POST', { lic_id: id, grade: grade })
        .then(function(d) {
            closeModal('grade');
            if (d.success) {
                showToast('✅ 등급이 변경되었습니다.', 'success');
                loadLicenses();
            } else {
                showToast('❌ ' + (d.error || '변경 실패'), 'error');
            }
        }).catch(function() { showToast('❌ 서버 오류', 'error'); });
}

// ── Lock/Unlock (DB) ─────────────────────────────────────────
function doLock(id, lock) {
    var msg = lock ? '잠금 처리하시겠습니까?' : '잠금을 해제하시겠습니까?';
    if (!confirm(msg)) return;

    apiCall('lock', 'POST', { lic_id: id, lock: lock })
        .then(function(d) {
            if (d.success) {
                showToast('✅ ' + (lock ? '잠금' : '해제') + ' 처리 완료', 'success');
                loadLicenses();
            } else {
                showToast('❌ ' + (d.error || '처리 실패'), 'error');
            }
        }).catch(function() { showToast('❌ 서버 오류', 'error'); });
}

// ── Delete (DB) ──────────────────────────────────────────────
function doDelete(id) {
    if (!confirm('정말 이 라이센스를 삭제하시겠습니까?\n삭제된 데이터는 복구할 수 없습니다.')) return;

    apiCall('delete', 'POST', { lic_id: id })
        .then(function(d) {
            if (d.success) {
                showToast('✅ 라이센스가 삭제되었습니다.', 'success');
                loadLicenses();
            } else {
                showToast('❌ ' + (d.error || '삭제 실패'), 'error');
            }
        }).catch(function() { showToast('❌ 서버 오류', 'error'); });
}

// ── Init ──────────────────────────────────────────────────────
loadLicenses();

// Set default expiry date (+6 months)
(function() {
    var d = new Date();
    d.setMonth(d.getMonth() + 6);
    document.getElementById('issue-expires').value = d.toISOString().slice(0,10);
})();
</script>

<?php include_once('./admin.tail.php'); ?>
