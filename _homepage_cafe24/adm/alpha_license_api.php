<?php
/**
 * alpha_license_api.php — 입금확인 봇용 라이센스 API
 * 독립 실행 (그누보드 세션/인증 불필요)
 * 보안: API_KEY 검증
 */
ini_set('display_errors', 1);
error_reporting(E_ALL);
header('Content-Type: application/json; charset=utf-8');

// ─── 환경설정 로드 (data/alpha_env.php — git 미커밋, 서버에만 존재) ──
// 2026-07 보안 리팩터: 시크릿(API키/DB비번)은 alpha_env.php 에 정의.
// 레거시 폴백은 기존 배포 호환용 — alpha_env.php 설정 후 반드시 제거할 것.
$env_file = __DIR__ . '/../data/alpha_env.php';
if (file_exists($env_file)) include_once($env_file);

// ─── 보안키 ───────────────────────────────────────────────
// ★보안감사(2026-11-15)★ 종전에는 alpha_env.php 가 없으면 **소스에 박힌 키**로
// 폴백했다 — 공개 저장소 = 공개 API 키였다. 이제 미설정은 fail-closed(503)다.
$resolved_api_key = (defined('ALPHA_API_KEY') && ALPHA_API_KEY !== '') ? ALPHA_API_KEY
    : (getenv('ALPHA_API_KEY') ?: '');
if ($resolved_api_key === '') {
    http_response_code(503);
    echo json_encode(['error' => 'server_not_configured', 'detail' => 'ALPHA_API_KEY 미설정']);
    exit;
}
define('API_KEY', $resolved_api_key);

$key = $_SERVER['HTTP_X_API_KEY'] ?? ($_GET['key'] ?? '');
if ($key === '' || !hash_equals(API_KEY, (string)$key)) {
    http_response_code(403);
    echo json_encode(['error' => 'unauthorized']);
    exit;
}

// ─── DB 직접 연결 (크리덴셜은 alpha_env.php 의 ALPHA_DB_* 또는 환경변수만) ────
if (!function_exists('alpha_env_or')) {
    function alpha_env_or($const, $envname, $legacy = '') {
        if (defined($const) && constant($const) !== '') return constant($const);
        $v = getenv($envname);
        return ($v !== false && $v !== '') ? $v : $legacy;
    }
}
$db_host = alpha_env_or('ALPHA_DB_HOST', 'ALPHA_DB_HOST', 'localhost');
$db_user = alpha_env_or('ALPHA_DB_USER', 'ALPHA_DB_USER', 'alphakai');
// ★보안감사(2026-11-15)★ DB 비밀번호 폴백 제거 — 소스에 실제 비번이 있었다.
$db_pass = alpha_env_or('ALPHA_DB_PASS', 'ALPHA_DB_PASS');
if ($db_pass === '') {
    http_response_code(503);
    echo json_encode(['error' => 'server_not_configured', 'detail' => 'ALPHA_DB_PASS 미설정']);
    exit;
}
$db_name = alpha_env_or('ALPHA_DB_NAME', 'ALPHA_DB_NAME', 'alphakai');
$db = new mysqli($db_host, $db_user, $db_pass, $db_name);
if ($db->connect_error) {
    http_response_code(500);
    echo json_encode(['error' => 'db_connect_failed']);
    exit;
}
$db->set_charset('utf8mb4');

function esc($db, $s) { return $db->real_escape_string(trim($s)); }

// alpha_license 테이블 자동 생성
$check = $db->query("SHOW TABLES LIKE 'alpha_license'");
if ($check->num_rows === 0) {
    $db->query("CREATE TABLE alpha_license (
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
        INDEX idx_name (mb_name),
        INDEX idx_expires (expires_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

$action = $_GET['action'] ?? $_POST['action'] ?? '';

// ─── 1. 회원 검색 ─────────────────────────────────────────
if ($action === 'search') {
    $name = esc($db, $_GET['name'] ?? '');
    if (!$name) { echo json_encode(['results' => []]); exit; }

    // 정확 일치 우선
    $sql = "SELECT lic_id, mb_id, mb_name, grade, expires_at, status 
            FROM alpha_license WHERE mb_name = '$name' ORDER BY expires_at DESC";
    $r = $db->query($sql);
    $rows = [];
    if ($r) { while ($row = $r->fetch_assoc()) $rows[] = $row; }

    // 없으면 부분 일치
    if (empty($rows)) {
        $sql = "SELECT lic_id, mb_id, mb_name, grade, expires_at, status 
                FROM alpha_license WHERE mb_name LIKE '%$name%' ORDER BY expires_at DESC LIMIT 5";
        $r = $db->query($sql);
        if ($r) { while ($row = $r->fetch_assoc()) $rows[] = $row; }
    }

    echo json_encode(['results' => $rows]);
    exit;
}

// ─── 2. 라이센스 연장 ─────────────────────────────────────
if ($action === 'extend') {
    $lic_id = intval($_POST['lic_id'] ?? 0);
    $months = max(1, min(12, intval($_POST['months'] ?? 1)));

    if (!$lic_id) { echo json_encode(['error' => 'lic_id required']); exit; }

    $r = $db->query("SELECT lic_id, mb_name, expires_at FROM alpha_license WHERE lic_id = $lic_id");
    $row = $r->fetch_assoc();
    if (!$row) { echo json_encode(['error' => 'not found']); exit; }

    $prev = $row['expires_at'];
    $today = date('Y-m-d');
    $base = ($prev >= $today) ? $prev : $today;
    $new = date('Y-m-d', strtotime("$base +$months month"));

    $db->query("UPDATE alpha_license SET expires_at = '$new', status = 'active', updated_at = NOW() WHERE lic_id = $lic_id");

    echo json_encode(['ok' => true, 'mb_name' => $row['mb_name'], 'prev_expire' => $prev, 'new_expire' => $new]);
    exit;
}

// ─── 3. 만료일 복원 (취소용) ──────────────────────────────
if ($action === 'restore') {
    $lic_id = intval($_POST['lic_id'] ?? 0);
    $prev = esc($db, $_POST['prev_expire'] ?? '');

    if (!$lic_id || !$prev) { echo json_encode(['error' => 'lic_id and prev_expire required']); exit; }

    $db->query("UPDATE alpha_license SET expires_at = '$prev', updated_at = NOW() WHERE lic_id = $lic_id");
    echo json_encode(['ok' => true, 'restored' => $prev]);
    exit;
}

// ─── 4. 고객 일괄 등록 (구글 연락처 동기화) ──────────────
if ($action === 'bulk_register') {
    $input = json_decode(file_get_contents('php://input'), true);
    $customers = $input['customers'] ?? [];
    
    if (empty($customers)) { echo json_encode(['error' => 'no customers']); exit; }
    
    // 기존 테이블 컬럼 확인 및 추가
    $col_check = $db->query("SHOW COLUMNS FROM alpha_customers LIKE 'org'");
    if ($col_check && $col_check->num_rows === 0) {
        $db->query("ALTER TABLE alpha_customers ADD COLUMN org VARCHAR(200) NOT NULL DEFAULT '' AFTER email");
        $db->query("ALTER TABLE alpha_customers ADD COLUMN source VARCHAR(50) NOT NULL DEFAULT 'google' AFTER org");
        $db->query("ALTER TABLE alpha_customers ADD COLUMN sms_sent_count INT NOT NULL DEFAULT 0 AFTER status");
        $db->query("ALTER TABLE alpha_customers ADD COLUMN last_sms_date DATE DEFAULT NULL AFTER sms_sent_count");
    }
    
    // alpha_customers 테이블 자동 생성 (없을 때만)
    $db->query("CREATE TABLE IF NOT EXISTS alpha_customers (
        cust_id BIGINT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(100) NOT NULL DEFAULT '',
        phone VARCHAR(50) NOT NULL DEFAULT '',
        email VARCHAR(200) NOT NULL DEFAULT '',
        org VARCHAR(200) NOT NULL DEFAULT '',
        source VARCHAR(50) NOT NULL DEFAULT 'google',
        label VARCHAR(200) NOT NULL DEFAULT '',
        status ENUM('active','inactive','blocked') NOT NULL DEFAULT 'active',
        sms_sent_count INT NOT NULL DEFAULT 0,
        last_sms_date DATE DEFAULT NULL,
        memo TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY idx_phone (phone),
        INDEX idx_name (name),
        INDEX idx_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    
    $inserted = 0;
    $skipped = 0;
    $errors = 0;
    
    foreach ($customers as $c) {
        $name = esc($db, $c['name'] ?? '');
        $phone = esc($db, $c['phone'] ?? '');
        $email = esc($db, $c['email'] ?? '');
        $org = esc($db, $c['org'] ?? '');
        $source = esc($db, $c['source'] ?? 'google');
        
        if (!$phone) { $skipped++; continue; }
        
        // 전화번호 중복이면 스킵
        $check = $db->query("SELECT cust_id FROM alpha_customers WHERE phone = '$phone'");
        if ($check && $check->num_rows > 0) { $skipped++; continue; }
        
        $ok = $db->query("INSERT INTO alpha_customers (name, phone, email, org, source) VALUES ('$name', '$phone', '$email', '$org', '$source')");
        if ($ok) { $inserted++; } else { $errors++; $last_err = $db->error; }
    }
    
    echo json_encode(['ok' => true, 'inserted' => $inserted, 'skipped' => $skipped, 'errors' => $errors, 'last_err' => $last_err ?? '']);
    exit;
}

// ─── 5. 고객 목록 조회 ───────────────────────────────────
if ($action === 'customers') {
    $page = max(1, intval($_GET['page'] ?? 1));
    $limit = 50;
    $offset = ($page - 1) * $limit;
    
    $total_r = $db->query("SELECT COUNT(*) as cnt FROM alpha_customers");
    $total = $total_r->fetch_assoc()['cnt'];
    
    $r = $db->query("SELECT * FROM alpha_customers ORDER BY cust_id DESC LIMIT $offset, $limit");
    $rows = [];
    if ($r) { while ($row = $r->fetch_assoc()) $rows[] = $row; }
    
    echo json_encode(['total' => intval($total), 'page' => $page, 'customers' => $rows]);
    exit;
}

// ─── 6. 통합 회원 동기화 (winnerstock + payment + backend) ─────
if ($action === 'bulk_sync_unified') {
    $input = json_decode(file_get_contents('php://input'), true);
    $members = $input['members'] ?? [];
    if (empty($members)) { echo json_encode(['error' => 'no members']); exit; }

    // alpha_member_full 신규 테이블 (없을 때만 생성)
    $db->query("CREATE TABLE IF NOT EXISTS alpha_member_full (
        seq BIGINT AUTO_INCREMENT PRIMARY KEY,
        win_seq BIGINT NULL,
        member_id VARCHAR(100) NULL,
        name VARCHAR(100) NOT NULL DEFAULT '',
        nickname VARCHAR(100) NULL,
        phone VARCHAR(50) NULL,
        email VARCHAR(200) NULL,
        joined_at DATE NULL,
        last_login_at DATETIME NULL,
        win_role VARCHAR(200) NULL,
        total_paid_manwon INT NOT NULL DEFAULT 0,
        deposit_count INT NOT NULL DEFAULT 0,
        latest_payment_date DATE NULL,
        license_expires_at DATE NULL,
        grade ENUM('trial','gold','platinum','diamond') NOT NULL DEFAULT 'trial',
        source VARCHAR(50) NOT NULL DEFAULT '',
        backend_user_id INT NULL,
        telegram_chat_id VARCHAR(64) NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_win_seq (win_seq),
        UNIQUE KEY uniq_member_id (member_id),
        INDEX idx_name (name),
        INDEX idx_grade (grade),
        INDEX idx_phone (phone)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

    $inserted = 0; $updated = 0; $errors = 0; $lic_inserted = 0;
    $db->begin_transaction();
    foreach ($members as $m) {
        $win_seq = isset($m['win_seq']) && $m['win_seq'] !== null ? intval($m['win_seq']) : 'NULL';
        $mid = $m['id'] ? "'" . esc($db, $m['id']) . "'" : 'NULL';
        $nm = esc($db, $m['name'] ?? '');
        $nic = $m['nickname'] ? "'" . esc($db, $m['nickname']) . "'" : 'NULL';
        $phone = $m['phone'] ? "'" . esc($db, $m['phone']) . "'" : 'NULL';
        $email = $m['email'] ? "'" . esc($db, $m['email']) . "'" : 'NULL';
        $joined = $m['joined_at'] ? "'" . esc($db, $m['joined_at']) . "'" : 'NULL';
        $last_login = $m['last_login_at'] ? "'" . esc($db, $m['last_login_at']) . "'" : 'NULL';
        $role = $m['win_role'] ? "'" . esc($db, $m['win_role']) . "'" : 'NULL';
        $paid = intval($m['total_paid_manwon'] ?? 0);
        $deps = intval($m['deposit_count'] ?? 0);
        $lp = $m['latest_payment_date'] ? "'" . esc($db, substr($m['latest_payment_date'], 0, 10)) . "'" : 'NULL';
        $lex = $m['license_expires_at'] ? "'" . esc($db, substr($m['license_expires_at'], 0, 10)) . "'" : 'NULL';
        $grade = esc($db, $m['grade'] ?? 'trial');
        $src = esc($db, $m['source'] ?? '');
        $buid = isset($m['backend_user_id']) && $m['backend_user_id'] !== null ? intval($m['backend_user_id']) : 'NULL';
        $tg = $m['telegram_chat_id'] ? "'" . esc($db, $m['telegram_chat_id']) . "'" : 'NULL';

        $sql = "INSERT INTO alpha_member_full
            (win_seq, member_id, name, nickname, phone, email, joined_at, last_login_at,
             win_role, total_paid_manwon, deposit_count, latest_payment_date,
             license_expires_at, grade, source, backend_user_id, telegram_chat_id)
            VALUES ($win_seq, $mid, '$nm', $nic, $phone, $email, $joined, $last_login,
                    $role, $paid, $deps, $lp, $lex, '$grade', '$src', $buid, $tg)
            ON DUPLICATE KEY UPDATE
                name = VALUES(name),
                nickname = COALESCE(VALUES(nickname), nickname),
                phone = COALESCE(VALUES(phone), phone),
                email = COALESCE(VALUES(email), email),
                joined_at = COALESCE(VALUES(joined_at), joined_at),
                last_login_at = COALESCE(VALUES(last_login_at), last_login_at),
                win_role = COALESCE(VALUES(win_role), win_role),
                total_paid_manwon = VALUES(total_paid_manwon),
                deposit_count = VALUES(deposit_count),
                latest_payment_date = VALUES(latest_payment_date),
                license_expires_at = VALUES(license_expires_at),
                grade = VALUES(grade),
                source = VALUES(source),
                backend_user_id = COALESCE(VALUES(backend_user_id), backend_user_id),
                telegram_chat_id = COALESCE(VALUES(telegram_chat_id), telegram_chat_id),
                updated_at = NOW()";
        $ok = $db->query($sql);
        if ($ok) {
            if ($db->affected_rows == 1) { $inserted++; }
            else { $updated++; }

            // 결제 회원 → alpha_license 동기화
            if ($paid > 0 && $nm) {
                $lic_grade = ($grade == 'diamond' || $grade == 'platinum') ? $grade : 'gold';
                $lic_expires = $m['license_expires_at'] ? esc($db, substr($m['license_expires_at'], 0, 10)) : date('Y-m-d', strtotime('+30 days'));
                $lic_issued = $m['latest_payment_date'] ? esc($db, substr($m['latest_payment_date'], 0, 10)) : date('Y-m-d');
                $lic_status = (strtotime($lic_expires) >= time()) ? 'active' : 'expired';
                $lic_mb_id = $m['id'] ? esc($db, $m['id']) : '';
                $lic_invest = $paid * 10000;

                // alpha_license — 동일 이름의 최신 lic_id 확인
                $chk = $db->query("SELECT lic_id FROM alpha_license WHERE mb_name = '$nm' ORDER BY expires_at DESC LIMIT 1");
                if ($chk && $chk->num_rows > 0) {
                    $row = $chk->fetch_assoc();
                    $db->query("UPDATE alpha_license SET
                        mb_id = '$lic_mb_id', grade = '$lic_grade',
                        investment = $lic_invest, issued_at = '$lic_issued',
                        expires_at = '$lic_expires', status = '$lic_status',
                        updated_at = NOW()
                        WHERE lic_id = " . intval($row['lic_id']));
                } else {
                    $db->query("INSERT INTO alpha_license
                        (mb_id, mb_name, grade, investment, broker, issued_at, expires_at, status, memo)
                        VALUES ('$lic_mb_id', '$nm', '$lic_grade', $lic_invest, '', '$lic_issued', '$lic_expires', '$lic_status', 'bulk_sync_unified')");
                    $lic_inserted++;
                }
            }
        } else {
            $errors++; $last_err = $db->error;
        }
    }
    $db->commit();

    echo json_encode([
        'ok' => true,
        'received' => count($members),
        'inserted' => $inserted,
        'updated' => $updated,
        'lic_inserted' => $lic_inserted,
        'errors' => $errors,
        'last_err' => $last_err ?? ''
    ]);
    exit;
}

// ─── 7. 통합 통계 조회 (가계부봇 월정산용) ─────────────────────
if ($action === 'monthly_stats') {
    $month = $_GET['month'] ?? date('Y-m');
    $start = $month . '-01';
    $end = date('Y-m-t', strtotime($start));

    // 월 신규 가입
    $r = $db->query("SELECT COUNT(*) c FROM alpha_member_full WHERE joined_at BETWEEN '$start' AND '$end'");
    $new_joins = $r ? intval($r->fetch_assoc()['c']) : 0;

    // 월 결제 (latest_payment_date 기준)
    $r = $db->query("SELECT COUNT(*) c, COALESCE(SUM(total_paid_manwon),0) s FROM alpha_member_full WHERE latest_payment_date BETWEEN '$start' AND '$end'");
    $row = $r ? $r->fetch_assoc() : ['c' => 0, 's' => 0];
    $month_payers = intval($row['c']);
    $month_revenue = intval($row['s']);

    // 누적 총 회원/매출
    $r = $db->query("SELECT COUNT(*) c, COALESCE(SUM(total_paid_manwon),0) s, SUM(deposit_count) d FROM alpha_member_full");
    $row = $r ? $r->fetch_assoc() : ['c' => 0, 's' => 0, 'd' => 0];
    $total_members = intval($row['c']);
    $total_revenue = intval($row['s']);
    $total_deposits = intval($row['d']);

    // 등급별
    $grades = [];
    $r = $db->query("SELECT grade, COUNT(*) c FROM alpha_member_full GROUP BY grade");
    if ($r) { while ($row = $r->fetch_assoc()) $grades[$row['grade']] = intval($row['c']); }

    // 활성 라이센스
    $r = $db->query("SELECT COUNT(*) c FROM alpha_license WHERE status = 'active' AND expires_at >= CURDATE()");
    $active_licenses = $r ? intval($r->fetch_assoc()['c']) : 0;

    echo json_encode([
        'ok' => true,
        'month' => $month,
        'new_joins' => $new_joins,
        'month_payers' => $month_payers,
        'month_revenue_manwon' => $month_revenue,
        'total_members' => $total_members,
        'total_revenue_manwon' => $total_revenue,
        'total_deposits' => $total_deposits,
        'grade_distribution' => $grades,
        'active_licenses' => $active_licenses,
    ]);
    exit;
}

// ─── 8. 통합 회원 목록 (페이징/검색/필터) v17.4 ──────────────────
if ($action === 'members_list') {
    $page  = max(1, intval($_GET['page'] ?? 1));
    $limit = min(200, max(1, intval($_GET['limit'] ?? 30)));
    $offset = ($page - 1) * $limit;
    $q     = esc($db, $_GET['q'] ?? '');
    $grade = esc($db, $_GET['grade'] ?? '');
    $src   = esc($db, $_GET['source'] ?? '');
    $paid  = intval($_GET['paid_only'] ?? 0);
    $sort  = $_GET['sort'] ?? 'paid';

    $where = "WHERE 1=1";
    if ($q) {
        $where .= " AND (name LIKE '%$q%' OR member_id LIKE '%$q%' OR phone LIKE '%$q%' OR email LIKE '%$q%')";
    }
    if (in_array($grade, ['trial','gold','platinum','diamond'])) {
        $where .= " AND grade = '$grade'";
    }
    if ($src) { $where .= " AND source = '$src'"; }
    if ($paid) { $where .= " AND total_paid_manwon > 0"; }

    $order = ($sort === 'recent') ? "joined_at DESC" :
             (($sort === 'name') ? "name ASC" :
             (($sort === 'expires') ? "license_expires_at DESC" :
                                      "total_paid_manwon DESC, joined_at DESC"));

    $r = $db->query("SELECT COUNT(*) c FROM alpha_member_full $where");
    $total = $r ? intval($r->fetch_assoc()['c']) : 0;

    $r = $db->query("SELECT seq, member_id, name, nickname, phone, email, joined_at,
                            last_login_at, win_role, total_paid_manwon, deposit_count,
                            latest_payment_date, license_expires_at, grade, source,
                            backend_user_id, telegram_chat_id,
                            broker_primary, invest_manwon, auth_count, license_end_dt,
                            tr_enabled, auths_json,
                            login_days, login_total, last_login_dt
                     FROM alpha_member_full $where ORDER BY $order LIMIT $offset, $limit");
    $items = [];
    if ($r) { while ($row = $r->fetch_assoc()) $items[] = $row; }

    // KPI (전체)
    $r = $db->query("SELECT COUNT(*) c FROM alpha_member_full");
    $kpi_total = $r ? intval($r->fetch_assoc()['c']) : 0;
    $r = $db->query("SELECT COUNT(*) c FROM alpha_member_full WHERE total_paid_manwon > 0");
    $kpi_paid = $r ? intval($r->fetch_assoc()['c']) : 0;
    $r = $db->query("SELECT COALESCE(SUM(total_paid_manwon),0) s FROM alpha_member_full");
    $kpi_rev = $r ? intval($r->fetch_assoc()['s']) : 0;
    $r = $db->query("SELECT COUNT(*) c FROM alpha_member_full WHERE joined_at >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)");
    $kpi_new30 = $r ? intval($r->fetch_assoc()['c']) : 0;
    $r = $db->query("SELECT COUNT(*) c FROM alpha_member_full WHERE license_expires_at >= CURDATE()");
    $kpi_active = $r ? intval($r->fetch_assoc()['c']) : 0;

    $grade_dist = ['diamond'=>0,'platinum'=>0,'gold'=>0,'trial'=>0];
    $r = $db->query("SELECT grade, COUNT(*) c FROM alpha_member_full GROUP BY grade");
    if ($r) { while ($row = $r->fetch_assoc()) {
        if (isset($grade_dist[$row['grade']])) $grade_dist[$row['grade']] = intval($row['c']);
    }}

    echo json_encode([
        'ok' => true,
        'items' => $items,
        'total' => $total,
        'page' => $page,
        'page_size' => $limit,
        'total_pages' => max(1, intval(ceil($total / $limit))),
        'kpi' => [
            'total' => $kpi_total,
            'paid' => $kpi_paid,
            'revenue_manwon' => $kpi_rev,
            'new_30d' => $kpi_new30,
            'active_licenses' => $kpi_active,
        ],
        'grade_distribution' => $grade_dist,
    ]);
    exit;
}

// ─── 9. 결제내역 일괄 import (alpha_payment 테이블) v17.5 ──────────
if ($action === 'bulk_payments_import') {
    $input = json_decode(file_get_contents('php://input'), true);
    $payments = $input['payments'] ?? [];
    $clear = !empty($input['clear']);  // true 면 기존 alpha_payment 비우고 재적재
    if (empty($payments)) { echo json_encode(['error' => 'no payments']); exit; }

    // alpha_payment 테이블 없으면 자동 생성
    $check = $db->query("SHOW TABLES LIKE 'alpha_payment'");
    if ($check->num_rows === 0) {
        $db->query("CREATE TABLE alpha_payment (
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

    if ($clear) {
        $db->query("TRUNCATE TABLE alpha_payment");
    }

    $inserted = 0; $errors = 0; $last_err = '';
    $db->begin_transaction();
    foreach ($payments as $p) {
        $mb_id  = esc($db, $p['mb_id'] ?? '');
        $name   = esc($db, $p['name'] ?? '');
        $grade  = esc($db, $p['grade'] ?? 'gold');
        if (!in_array($grade, ['gold','platinum','diamond'])) $grade = 'gold';
        $amount = intval($p['amount'] ?? 0);
        $method = esc($db, $p['method'] ?? 'bank');
        if (!in_array($method, ['card','bank','kakao','toss','cash','other'])) $method = 'bank';
        $status = esc($db, $p['status'] ?? 'paid');
        if (!in_array($status, ['paid','pending','refund','cancel'])) $status = 'paid';
        $months = max(1, min(127, intval($p['months'] ?? 1)));
        $memo   = esc($db, $p['memo'] ?? '');
        $created = esc($db, $p['created_at'] ?? date('Y-m-d H:i:s'));

        $sql = "INSERT INTO alpha_payment
            (mb_id, pay_name, pay_grade, pay_amount, pay_method, pay_status,
             pay_period_months, pay_memo, pay_created)
            VALUES ('$mb_id', '$name', '$grade', $amount, '$method', '$status',
                    $months, '$memo', '$created')";
        if ($db->query($sql)) { $inserted++; }
        else { $errors++; $last_err = $db->error; }
    }
    $db->commit();

    // 통계
    $r = $db->query("SELECT COUNT(*) c, COALESCE(SUM(pay_amount),0) s FROM alpha_payment WHERE pay_status='paid'");
    $row = $r ? $r->fetch_assoc() : ['c'=>0,'s'=>0];

    echo json_encode([
        'ok' => true,
        'received' => count($payments),
        'inserted' => $inserted,
        'errors' => $errors,
        'cleared' => $clear,
        'total_paid_rows' => intval($row['c']),
        'total_paid_amount' => intval($row['s']),
        'last_err' => $last_err,
    ]);
    exit;
}

// ─── 10. 프로그램 접속자수 일별 import v17.6 ────────────────────
if ($action === 'bulk_visitor_count_import') {
    $input = json_decode(file_get_contents('php://input'), true);
    $items = $input['items'] ?? [];
    if (empty($items)) { echo json_encode(['error' => 'no items']); exit; }
    $db->query("CREATE TABLE IF NOT EXISTS alpha_program_access (
        dt DATE PRIMARY KEY,
        login_count INT NOT NULL DEFAULT 0,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_ym (dt)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $ins = 0; $err = 0;
    $db->begin_transaction();
    foreach ($items as $it) {
        $dt  = esc($db, $it['dt'] ?? '');
        $cnt = intval($it['cnt'] ?? 0);
        if (!$dt) continue;
        $sql = "INSERT INTO alpha_program_access (dt, login_count) VALUES ('$dt', $cnt)
                ON DUPLICATE KEY UPDATE login_count = VALUES(login_count), updated_at = NOW()";
        if ($db->query($sql)) $ins++; else { $err++; }
    }
    $db->commit();
    echo json_encode(['ok'=>true, 'inserted'=>$ins, 'errors'=>$err, 'received'=>count($items)]);
    exit;
}

// ─── 11. 프로그램 접속 로그인 명단 일괄 적재 (회원별) v17.6 ──────
if ($action === 'bulk_program_logins') {
    $input = json_decode(file_get_contents('php://input'), true);
    $items = $input['items'] ?? [];
    if (empty($items)) { echo json_encode(['error' => 'no items']); exit; }
    $db->query("CREATE TABLE IF NOT EXISTS alpha_program_login (
        seq BIGINT AUTO_INCREMENT PRIMARY KEY,
        win_seq BIGINT NULL,
        member_id VARCHAR(100) NULL,
        name VARCHAR(100) NOT NULL DEFAULT '',
        login_ym VARCHAR(7) NOT NULL DEFAULT '',
        login_count INT NOT NULL DEFAULT 1,
        source_label VARCHAR(50) NOT NULL DEFAULT '',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_user_ym (win_seq, login_ym),
        INDEX idx_ym (login_ym),
        INDEX idx_name (name)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $ins = 0; $upd = 0; $err = 0;
    $db->begin_transaction();
    foreach ($items as $it) {
        $ws = isset($it['win_seq']) && $it['win_seq'] !== null ? intval($it['win_seq']) : 'NULL';
        $mid = $it['member_id'] ? "'" . esc($db, $it['member_id']) . "'" : 'NULL';
        $nm = esc($db, $it['name'] ?? '');
        $ym = esc($db, $it['login_ym'] ?? '');
        $cnt = intval($it['login_count'] ?? 1);
        $src = esc($db, $it['source_label'] ?? '');
        if (!$nm || !$ym) continue;
        $sql = "INSERT INTO alpha_program_login (win_seq, member_id, name, login_ym, login_count, source_label)
                VALUES ($ws, $mid, '$nm', '$ym', $cnt, '$src')
                ON DUPLICATE KEY UPDATE
                  login_count = VALUES(login_count),
                  source_label = VALUES(source_label),
                  name = VALUES(name)";
        $r = $db->query($sql);
        if ($r) {
            if ($db->affected_rows == 1) $ins++; else $upd++;
            // alpha_member_full.last_login_at 도 함께 갱신 (해당 ym 의 말일로)
            if ($ws !== 'NULL') {
                $last_dt = date('Y-m-d 23:59:59', strtotime("last day of $ym-01"));
                $db->query("UPDATE alpha_member_full SET last_login_at = '$last_dt'
                            WHERE win_seq = $ws AND (last_login_at IS NULL OR last_login_at < '$last_dt')");
            }
        } else { $err++; }
    }
    $db->commit();
    echo json_encode(['ok'=>true, 'inserted'=>$ins, 'updated'=>$upd, 'errors'=>$err, 'received'=>count($items)]);
    exit;
}

// ─── 12. 회원 디테일 (증권사/투자금/권한) 일괄 import v17.6 ──────
if ($action === 'bulk_member_details_import') {
    $input = json_decode(file_get_contents('php://input'), true);
    $items = $input['items'] ?? [];
    if (empty($items)) { echo json_encode(['error' => 'no items']); exit; }
    // alpha_member_full 에 컬럼 추가 (있으면 무시)
    foreach ([
        'broker_primary'   => "VARCHAR(50) NULL",
        'invest_manwon'    => "INT NULL",
        'auth_count'       => "INT NOT NULL DEFAULT 0",
        'license_end_dt'   => "DATE NULL",
        'tr_enabled'       => "TINYINT(1) NOT NULL DEFAULT 0",
        'auths_json'       => "TEXT NULL",
    ] as $col => $type) {
        $r = $db->query("SHOW COLUMNS FROM alpha_member_full LIKE '$col'");
        if ($r && $r->num_rows === 0) {
            $db->query("ALTER TABLE alpha_member_full ADD COLUMN $col $type");
        }
    }
    $upd = 0; $skip = 0; $err = 0;
    $db->begin_transaction();
    foreach ($items as $it) {
        $ws = intval($it['win_seq'] ?? 0);
        if (!$ws) { $skip++; continue; }
        $broker = $it['broker_primary'] ? "'" . esc($db, $it['broker_primary']) . "'" : 'NULL';
        $invest = isset($it['invest_manwon']) && $it['invest_manwon'] !== null ? intval($it['invest_manwon']) : 'NULL';
        $auth_cnt = intval($it['auth_count'] ?? 0);
        $exp = $it['license_end_dt'] ? "'" . esc($db, $it['license_end_dt']) . "'" : 'NULL';
        $tr = !empty($it['tr_enabled']) ? 1 : 0;
        $aj = $it['auths_json'] ? "'" . esc($db, json_encode($it['auths_json'])) . "'" : 'NULL';

        $sql = "UPDATE alpha_member_full
                SET broker_primary = $broker,
                    invest_manwon = $invest,
                    auth_count = $auth_cnt,
                    license_end_dt = $exp,
                    tr_enabled = $tr,
                    auths_json = $aj,
                    updated_at = NOW()
                WHERE win_seq = $ws";
        if ($db->query($sql)) $upd++; else $err++;
    }
    $db->commit();
    echo json_encode(['ok'=>true, 'updated'=>$upd, 'skipped'=>$skip, 'errors'=>$err, 'received'=>count($items)]);
    exit;
}

// ─── 13. 프로그램 접속자수 시계열 조회 v17.6 ────────────────────
if ($action === 'program_access_stats') {
    // 일별 (최근 90일)
    $daily = [];
    $r = $db->query("SELECT dt, login_count FROM alpha_program_access WHERE dt >= DATE_SUB(CURDATE(), INTERVAL 90 DAY) ORDER BY dt ASC");
    if ($r) while ($row = $r->fetch_assoc()) $daily[] = ['dt'=>$row['dt'],'cnt'=>intval($row['login_count'])];
    // 월별 전체
    $monthly = [];
    $r = $db->query("SELECT DATE_FORMAT(dt, '%Y-%m') ym, SUM(login_count) s, COUNT(*) days FROM alpha_program_access GROUP BY ym ORDER BY ym ASC");
    if ($r) while ($row = $r->fetch_assoc()) $monthly[] = ['ym'=>$row['ym'],'total'=>intval($row['s']),'days'=>intval($row['days'])];
    // KPI
    $r = $db->query("SELECT COALESCE(SUM(login_count),0) s FROM alpha_program_access");
    $total_all = $r ? intval($r->fetch_assoc()['s']) : 0;
    $r = $db->query("SELECT COALESCE(SUM(login_count),0) s FROM alpha_program_access WHERE dt >= DATE_FORMAT(CURDATE(), '%Y-%m-01')");
    $month_total = $r ? intval($r->fetch_assoc()['s']) : 0;
    $r = $db->query("SELECT COALESCE(SUM(login_count),0) s FROM alpha_program_access WHERE dt >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)");
    $last30 = $r ? intval($r->fetch_assoc()['s']) : 0;

    echo json_encode([
        'ok' => true,
        'total_all' => $total_all,
        'this_month' => $month_total,
        'last_30d' => $last30,
        'daily_90d' => $daily,
        'monthly_all' => $monthly,
    ]);
    exit;
}

// ─── 14. 푸시 발송내역 일괄 import v17.7 ────────────────────────
if ($action === 'bulk_push_history_import') {
    $input = json_decode(file_get_contents('php://input'), true);
    $items = $input['items'] ?? [];
    $clear = !empty($input['clear']);
    if (empty($items)) { echo json_encode(['error' => 'no items']); exit; }
    $db->query("CREATE TABLE IF NOT EXISTS alpha_push_history (
        seq BIGINT PRIMARY KEY,
        title VARCHAR(255) NULL,
        msg TEXT NULL,
        dt DATETIME NULL,
        sdt DATE NULL,
        hm VARCHAR(50) NULL,
        group_id VARCHAR(50) NULL,
        group_nm VARCHAR(100) NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_dt (dt),
        INDEX idx_sdt (sdt)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    if ($clear) $db->query("TRUNCATE TABLE alpha_push_history");
    $ins = 0; $err = 0;
    $db->begin_transaction();
    foreach ($items as $it) {
        $seq = intval($it['seq'] ?? 0); if (!$seq) continue;
        $title = $it['title'] ? "'" . esc($db, mb_substr($it['title'], 0, 250)) . "'" : 'NULL';
        $msg = $it['msg'] ? "'" . esc($db, mb_substr($it['msg'], 0, 5000)) . "'" : 'NULL';
        $dt = $it['dt'] ? "'" . esc($db, $it['dt']) . "'" : 'NULL';
        $sdt = $it['sdt'] ? "'" . esc($db, $it['sdt']) . "'" : 'NULL';
        $hm = $it['hm'] ? "'" . esc($db, $it['hm']) . "'" : 'NULL';
        $gid = $it['group_id'] ? "'" . esc($db, $it['group_id']) . "'" : 'NULL';
        $gnm = $it['group_nm'] ? "'" . esc($db, $it['group_nm']) . "'" : 'NULL';
        $sql = "INSERT INTO alpha_push_history (seq, title, msg, dt, sdt, hm, group_id, group_nm)
                VALUES ($seq, $title, $msg, $dt, $sdt, $hm, $gid, $gnm)
                ON DUPLICATE KEY UPDATE title=VALUES(title), msg=VALUES(msg), dt=VALUES(dt)";
        if ($db->query($sql)) $ins++; else $err++;
    }
    $db->commit();
    echo json_encode(['ok'=>true, 'inserted'=>$ins, 'errors'=>$err, 'received'=>count($items)]);
    exit;
}

// ─── 15. 회원전환(첫 설치) 일괄 import v17.7 ────────────────────
if ($action === 'bulk_member_convert_import') {
    $input = json_decode(file_get_contents('php://input'), true);
    $items = $input['items'] ?? [];
    $clear = !empty($input['clear']);
    if (empty($items)) { echo json_encode(['error' => 'no items']); exit; }
    $db->query("CREATE TABLE IF NOT EXISTS alpha_member_convert (
        seq BIGINT PRIMARY KEY,
        member_id VARCHAR(100) NULL,
        name VARCHAR(100) NULL,
        phone VARCHAR(50) NULL,
        first_install_dt DATETIME NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_first_install (first_install_dt),
        INDEX idx_member (member_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    if ($clear) $db->query("TRUNCATE TABLE alpha_member_convert");
    $ins = 0; $err = 0; $upd_member_full = 0;
    $db->begin_transaction();
    foreach ($items as $it) {
        $seq = intval($it['seq'] ?? 0); if (!$seq) continue;
        $mid = $it['id'] ? "'" . esc($db, str_replace('30_', '', $it['id'])) . "'" : 'NULL';
        $nm = $it['nm'] ? "'" . esc($db, $it['nm']) . "'" : 'NULL';
        $hp = $it['hp'] ? "'" . esc($db, $it['hp']) . "'" : 'NULL';
        $first_dt = $it['first_ins_dt'] ? "'" . esc($db, $it['first_ins_dt']) . "'" : 'NULL';
        $sql = "INSERT INTO alpha_member_convert (seq, member_id, name, phone, first_install_dt)
                VALUES ($seq, $mid, $nm, $hp, $first_dt)
                ON DUPLICATE KEY UPDATE
                  member_id = VALUES(member_id), name = VALUES(name),
                  phone = VALUES(phone), first_install_dt = VALUES(first_install_dt)";
        if ($db->query($sql)) {
            $ins++;
            // alpha_member_full 의 last_login_at 갱신 (first_install_dt 가 더 최신이면)
            if ($mid !== 'NULL' && $first_dt !== 'NULL') {
                $member_id_raw = str_replace('30_', '', $it['id']);
                $member_id_esc = esc($db, $member_id_raw);
                $db->query("UPDATE alpha_member_full
                    SET last_login_at = $first_dt
                    WHERE member_id = '$member_id_esc'
                      AND (last_login_at IS NULL OR last_login_at < $first_dt)");
                if ($db->affected_rows > 0) $upd_member_full++;
            }
        } else $err++;
    }
    $db->commit();
    echo json_encode([
        'ok'=>true, 'inserted'=>$ins, 'errors'=>$err,
        'updated_member_full'=>$upd_member_full,
        'received'=>count($items)
    ]);
    exit;
}

// ─── 16. 회원별 일자별 접속로그 일괄 import v17.7 ────────────────
if ($action === 'bulk_login_logs_import') {
    $input = json_decode(file_get_contents('php://input'), true);
    $items = $input['items'] ?? [];
    if (empty($items)) { echo json_encode(['error' => 'no items']); exit; }
    $db->query("CREATE TABLE IF NOT EXISTS alpha_login_log (
        win_seq BIGINT NOT NULL,
        dt DATE NOT NULL,
        login_count INT NOT NULL DEFAULT 1,
        PRIMARY KEY (win_seq, dt),
        INDEX idx_dt (dt)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    // 회원 요약: alpha_member_full 에 컬럼 추가
    foreach (['login_days'=>"INT NOT NULL DEFAULT 0",
              'login_total'=>"INT NOT NULL DEFAULT 0",
              'last_login_dt'=>"DATE NULL"] as $col => $type) {
        $r = $db->query("SHOW COLUMNS FROM alpha_member_full LIKE '$col'");
        if ($r && $r->num_rows === 0) {
            $db->query("ALTER TABLE alpha_member_full ADD COLUMN $col $type");
        }
    }
    $ins = 0; $err = 0; $sum_upd = 0;
    $db->begin_transaction();
    foreach ($items as $it) {
        $ws = intval($it['win_seq'] ?? 0); if (!$ws) continue;
        $days = intval($it['days'] ?? 0);
        $total = intval($it['total_logins'] ?? 0);
        $last = $it['last_dt'] ? "'" . esc($db, $it['last_dt']) . "'" : 'NULL';
        // 요약 갱신
        $db->query("UPDATE alpha_member_full
                    SET login_days = $days, login_total = $total, last_login_dt = $last
                    WHERE win_seq = $ws");
        if ($db->affected_rows > 0) $sum_upd++;
        // 일자별 로그 (최근 100일치만 적재 — 용량 절약)
        $logs = $it['logs'] ?? [];
        foreach (array_slice($logs, 0, 100) as $log) {
            $dt = esc($db, $log['dt'] ?? '');
            $cnt = intval($log['sum'] ?? 1);
            if (!$dt) continue;
            $sql = "INSERT INTO alpha_login_log (win_seq, dt, login_count) VALUES ($ws, '$dt', $cnt)
                    ON DUPLICATE KEY UPDATE login_count = VALUES(login_count)";
            if ($db->query($sql)) $ins++; else $err++;
        }
    }
    $db->commit();
    echo json_encode(['ok'=>true, 'log_rows_inserted'=>$ins, 'errors'=>$err, 'summary_updated'=>$sum_upd, 'received'=>count($items)]);
    exit;
}

// ─── 16.4. 홈페이지 회원 비번 검증 (프로그램 SSO 로그인) v19.2 ──────
// 백엔드 gnuboard_sso.py 가 호출: 홈페이지(그누보드) 아이디/비번이 맞으면
// 회원 정보를 반환 → 백엔드가 프로그램 계정을 자동 발급/동기.
// "홈페이지 가입 = 앱/데스크톱/웹 로그인" 원웨이 계정 통합의 검증부.
if ($action === 'verify_member') {
    $input = json_decode(file_get_contents('php://input'), true);
    $mb_id = esc($db, $input['mb_id'] ?? '');
    $mb_pw = (string)($input['mb_password'] ?? '');
    if (!$mb_id || $mb_pw === '') { echo json_encode(['ok' => false, 'error' => 'mb_id/mb_password required']); exit; }

    $r = $db->query("SELECT mb_id, mb_password, mb_name, mb_email, mb_hp, mb_level, mb_leave_date, mb_intercept_date
                     FROM g5_member WHERE mb_id = '$mb_id' LIMIT 1");
    $m = $r ? $r->fetch_assoc() : null;
    if (!$m) { echo json_encode(['ok' => false, 'error' => 'not_found']); exit; }
    if (!empty($m['mb_leave_date']) || !empty($m['mb_intercept_date'])) {
        echo json_encode(['ok' => false, 'error' => 'inactive']); exit;
    }

    // 그누보드 비번 검증: g5.4+ password_hash($2y$...) 또는 구형 MySQL PASSWORD()
    $hash = (string)$m['mb_password'];
    $valid = false;
    if (strlen($hash) > 0 && $hash[0] === '$') {
        $valid = password_verify($mb_pw, $hash);
    } else {
        $stmt = $db->prepare("SELECT PASSWORD(?) AS h");
        if ($stmt) {
            $stmt->bind_param('s', $mb_pw);
            $stmt->execute();
            $res = $stmt->get_result()->fetch_assoc();
            $valid = $res && hash_equals($hash, (string)$res['h']);
            $stmt->close();
        }
    }
    if (!$valid) { echo json_encode(['ok' => false, 'error' => 'wrong_password']); exit; }

    echo json_encode([
        'ok' => true,
        'member' => [
            'mb_id'    => $m['mb_id'],
            'name'     => $m['mb_name'],
            'email'    => $m['mb_email'],
            'phone'    => $m['mb_hp'],
            'level'    => intval($m['mb_level']),
        ],
    ]);
    exit;
}

// ─── 16.5. 라이센스 통합 갱신 (텔레그램 입금봇 → 홈페이지 동기) v19.1 ──
// 백엔드 deposit_telegram_bot 이 호출: 이름으로 찾아 연장/등급/투자금/증권사 갱신.
// 없으면 신규 생성. alpha_member_full 의 등급/만료도 best-effort 동기.
if ($action === 'update_license') {
    $input = json_decode(file_get_contents('php://input'), true);
    $name = esc($db, $input['name'] ?? '');
    if (!$name) { echo json_encode(['error' => 'name required']); exit; }
    $months = max(0, min(24, intval($input['months'] ?? 0)));
    $grade_in = $input['grade'] ?? '';
    $grade = in_array($grade_in, ['trial','gold','platinum','diamond']) ? $grade_in : '';
    $invest = isset($input['investment']) ? max(0, intval($input['investment'])) : null;
    $broker = esc($db, mb_substr($input['broker'] ?? '', 0, 100));

    $r = $db->query("SELECT lic_id, expires_at FROM alpha_license WHERE mb_name = '$name' OR mb_id = '$name' ORDER BY expires_at DESC LIMIT 1");
    $row = $r ? $r->fetch_assoc() : null;

    $today = date('Y-m-d');
    if ($row) {
        $sets = ["updated_at = NOW()"];
        if ($months > 0) {
            $base = ($row['expires_at'] >= $today) ? $row['expires_at'] : $today;
            $new_exp = date('Y-m-d', strtotime("$base +$months month"));
            $sets[] = "expires_at = '$new_exp'";
            $sets[] = "status = 'active'";
        }
        if ($grade)  { $sets[] = "grade = '$grade'"; }
        if ($invest !== null) { $sets[] = "investment = $invest"; }
        if ($broker) { $sets[] = "broker = '$broker'"; }
        $db->query("UPDATE alpha_license SET " . implode(', ', $sets) . " WHERE lic_id = " . intval($row['lic_id']));
        $mode = 'updated';
        $expires = $months > 0 ? $new_exp : $row['expires_at'];
    } else {
        $expires = date('Y-m-d', strtotime("+" . max(1, $months) . " month"));
        $g = $grade ?: 'gold';
        $inv = $invest !== null ? $invest : 0;
        $db->query("INSERT INTO alpha_license (mb_id, mb_name, grade, investment, broker, issued_at, expires_at, status, memo)
                    VALUES ('', '$name', '$g', $inv, '$broker', '$today', '$expires', 'active', 'deposit_bot')");
        $mode = 'created';
    }

    // alpha_member_full 등급/만료 best-effort 동기 (이름 일치 시)
    $mf = $db->query("SHOW TABLES LIKE 'alpha_member_full'");
    if ($mf && $mf->num_rows > 0) {
        $sets2 = [];
        if ($grade) $sets2[] = "grade = '$grade'";
        if ($months > 0) $sets2[] = "license_expires_at = '$expires'";
        if ($sets2) {
            $db->query("UPDATE alpha_member_full SET " . implode(', ', $sets2) . ", updated_at = NOW() WHERE name = '$name'");
        }
    }

    echo json_encode(['ok' => true, 'mode' => $mode, 'name' => $name, 'expires_at' => $expires,
                      'grade' => $grade ?: null, 'investment' => $invest, 'broker' => $broker ?: null]);
    exit;
}

// ─── 17. 매매 체결내역 push (백엔드→홈페이지 수익통계) v19.1 ─────
// 백엔드 cafe24_push.py 가 청산 내역을 upsert — alpha_profit.php 의
// 회원별 순위/전략별 성과/일별 PnL 이 실데이터로 채워진다. ext_id 로 멱등.
if ($action === 'push_trades') {
    $input = json_decode(file_get_contents('php://input'), true);
    $trades = $input['trades'] ?? [];
    if (empty($trades)) { echo json_encode(['error' => 'no trades']); exit; }

    // alpha_trade_history 없으면 생성 (alpha_profit.php 와 동일 스키마)
    $db->query("CREATE TABLE IF NOT EXISTS alpha_trade_history (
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

    // 중복 방지용 외부키 컬럼 (백엔드 전략 id: 'ss-<id>')
    $r = $db->query("SHOW COLUMNS FROM alpha_trade_history LIKE 'th_ext_id'");
    if ($r && $r->num_rows === 0) {
        $db->query("ALTER TABLE alpha_trade_history
                    ADD COLUMN th_ext_id VARCHAR(50) NULL,
                    ADD UNIQUE KEY uniq_ext (th_ext_id)");
    }

    $ins = 0; $upd = 0; $skip = 0; $err = 0; $last_err = '';
    $db->begin_transaction();
    foreach ($trades as $t) {
        $ext = esc($db, $t['ext_id'] ?? '');
        $mb  = esc($db, $t['mb_id'] ?? '');
        if (!$ext || !$mb) { $skip++; continue; }
        $sym = esc($db, mb_substr($t['symbol'] ?? '', 0, 30));
        $strat = esc($db, mb_substr($t['strategy'] ?? '', 0, 100));
        $type = ($t['type'] ?? 'sell') === 'buy' ? 'buy' : 'sell';
        $price = floatval($t['price'] ?? 0);
        $qty = intval($t['quantity'] ?? 0);
        $pnl = floatval($t['pnl'] ?? 0);
        $rate = floatval($t['pnl_rate'] ?? 0);
        $broker = esc($db, mb_substr($t['broker'] ?? '', 0, 50));
        $status_in = $t['status'] ?? 'done';
        $status = in_array($status_in, ['done','pending','error']) ? $status_in : 'done';
        $created = !empty($t['created_at']) ? "'" . esc($db, $t['created_at']) . "'" : 'NOW()';

        $sql = "INSERT INTO alpha_trade_history
            (th_ext_id, mb_id, th_symbol, th_strategy, th_type, th_price,
             th_quantity, th_pnl, th_pnl_rate, th_broker, th_status, th_created)
            VALUES ('$ext', '$mb', '$sym', '$strat', '$type', $price,
                    $qty, $pnl, $rate, '$broker', '$status', $created)
            ON DUPLICATE KEY UPDATE
                th_price = VALUES(th_price),
                th_quantity = VALUES(th_quantity),
                th_pnl = VALUES(th_pnl),
                th_pnl_rate = VALUES(th_pnl_rate),
                th_status = VALUES(th_status)";
        if ($db->query($sql)) {
            if ($db->affected_rows == 1) $ins++; else $upd++;
        } else { $err++; $last_err = $db->error; }
    }
    $db->commit();

    echo json_encode([
        'ok' => true,
        'received' => count($trades),
        'inserted' => $ins,
        'updated' => $upd,
        'skipped' => $skip,
        'errors' => $err,
        'last_err' => $last_err,
    ]);
    exit;
}

echo json_encode(['error' => 'unknown action', 'actions' => ['search', 'extend', 'restore', 'bulk_register', 'customers', 'bulk_sync_unified', 'monthly_stats', 'members_list', 'bulk_payments_import', 'bulk_visitor_count_import', 'bulk_program_logins', 'bulk_member_details_import', 'program_access_stats', 'bulk_push_history_import', 'bulk_member_convert_import', 'bulk_login_logs_import', 'push_trades', 'update_license', 'verify_member']]);
