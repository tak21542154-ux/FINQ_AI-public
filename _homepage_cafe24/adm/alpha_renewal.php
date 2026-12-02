<?php
/**
 * alpha_renewal.php — 고객 만료/연장 관리 대시보드
 * 매출 극대화를 위한 만료 관리 시스템
 */
$sub_menu = "990300";
include_once('./_common.php');

$page_title = '고객 연장 관리';

// DB 연결 — 2026-07 보안: 크리덴셜은 data/alpha_env.php 의 ALPHA_DB_* 우선
$env_file = __DIR__ . '/../data/alpha_env.php';
if (file_exists($env_file)) include_once($env_file);
if (!function_exists('alpha_env_or')) {
    function alpha_env_or($const, $envname, $legacy = '') {
        if (defined($const) && constant($const) !== '') return constant($const);
        $v = getenv($envname);
        return ($v !== false && $v !== '') ? $v : $legacy;
    }
}
// ★보안감사(2026-11-15)★ DB 비밀번호 폴백 제거(소스에 실제 비번이 있었다).
// alpha_env.php(서버 전용, git 미커밋) 또는 서버 환경변수로만 설정한다.
$alpha_db_pass = alpha_env_or('ALPHA_DB_PASS', 'ALPHA_DB_PASS');
if ($alpha_db_pass === '') {
    http_response_code(503);
    echo 'DB 자격증명 미설정(ALPHA_DB_PASS) — data/alpha_env.php 를 확인하세요.';
    exit;
}
$db = new mysqli(
    alpha_env_or('ALPHA_DB_HOST', 'ALPHA_DB_HOST', 'localhost'),
    alpha_env_or('ALPHA_DB_USER', 'ALPHA_DB_USER', 'alphakai'),
    $alpha_db_pass,
    alpha_env_or('ALPHA_DB_NAME', 'ALPHA_DB_NAME', 'alphakai')
);
$db->set_charset('utf8mb4');

$today = date('Y-m-d');
$d3 = date('Y-m-d', strtotime('+3 days'));
$d7 = date('Y-m-d', strtotime('+7 days'));
$d30 = date('Y-m-d', strtotime('+30 days'));
$d_3 = date('Y-m-d', strtotime('-3 days'));
$d_30 = date('Y-m-d', strtotime('-30 days'));

// 통계 쿼리
function count_by_range($db, $from, $to) {
    $r = $db->query("SELECT COUNT(*) as cnt FROM alpha_license WHERE expires_at >= '$from' AND expires_at <= '$to' AND status = 'active'");
    return $r ? $r->fetch_assoc()['cnt'] : 0;
}

$stats = [
    'expired_30d' => 0, // 최근 30일 만료
    'expired_today' => 0, // 오늘 만료
    'd3' => 0, // 3일 내 만료
    'd7' => 0, // 7일 내 만료
    'd30' => 0, // 30일 내 만료
    'active' => 0, // 활성
    'total_license' => 0,
];

$r = $db->query("SELECT COUNT(*) as cnt FROM alpha_license WHERE expires_at < '$today' AND expires_at >= '$d_30'");
if ($r) $stats['expired_30d'] = $r->fetch_assoc()['cnt'];

$r = $db->query("SELECT COUNT(*) as cnt FROM alpha_license WHERE expires_at = '$today'");
if ($r) $stats['expired_today'] = $r->fetch_assoc()['cnt'];

$stats['d3'] = count_by_range($db, $today, $d3);
$stats['d7'] = count_by_range($db, $today, $d7);
$stats['d30'] = count_by_range($db, $today, $d30);

$r = $db->query("SELECT COUNT(*) as cnt FROM alpha_license WHERE status = 'active' AND expires_at >= '$today'");
if ($r) $stats['active'] = $r->fetch_assoc()['cnt'];

$r = $db->query("SELECT COUNT(*) as cnt FROM alpha_license");
if ($r) $stats['total_license'] = $r->fetch_assoc()['cnt'];

// 필터
$filter = $_GET['filter'] ?? 'd7';
$search = $db->real_escape_string(trim($_GET['search'] ?? ''));

$where = "1=1";
switch ($filter) {
    case 'expired': $where = "expires_at < '$today' AND expires_at >= '$d_30'"; break;
    case 'today': $where = "expires_at = '$today'"; break;
    case 'd3': $where = "expires_at >= '$today' AND expires_at <= '$d3'"; break;
    case 'd7': $where = "expires_at >= '$today' AND expires_at <= '$d7'"; break;
    case 'd30': $where = "expires_at >= '$today' AND expires_at <= '$d30'"; break;
    case 'active': $where = "status = 'active' AND expires_at >= '$today'"; break;
    case 'all': $where = "1=1"; break;
}
if ($search) {
    $where .= " AND (mb_name LIKE '%$search%' OR mb_id LIKE '%$search%')";
}

$page = max(1, intval($_GET['page'] ?? 1));
$limit = 30;
$offset = ($page - 1) * $limit;

$total_r = $db->query("SELECT COUNT(*) as cnt FROM alpha_license WHERE $where");
$total = $total_r ? $total_r->fetch_assoc()['cnt'] : 0;

$rows = [];
$r = $db->query("SELECT * FROM alpha_license WHERE $where ORDER BY expires_at ASC LIMIT $offset, $limit");
if ($r) { while ($row = $r->fetch_assoc()) $rows[] = $row; }

// 월별 매출 (alpha_customers의 payment 기록이 없으므로 license 기준 추정)
$monthly = [];
$r = $db->query("SELECT DATE_FORMAT(issued_at, '%Y-%m') as month, COUNT(*) as cnt FROM alpha_license GROUP BY month ORDER BY month DESC LIMIT 12");
if ($r) { while ($row = $r->fetch_assoc()) $monthly[] = $row; }

// AJAX: 문자/톡톡 발송 요청
if (isset($_GET['ajax']) && $_GET['ajax'] === 'send_reminder') {
    header('Content-Type: application/json');
    $lic_id = intval($_POST['lic_id'] ?? 0);
    $channel = $_POST['channel'] ?? 'sms'; // sms or talk
    $message = $db->real_escape_string(trim($_POST['message'] ?? ''));
    
    $row = $db->query("SELECT mb_name, mb_id FROM alpha_license WHERE lic_id = $lic_id")->fetch_assoc();
    if (!$row) { echo json_encode(['error' => 'not found']); exit; }
    
    // 고객 전화번호 조회
    $cust = $db->query("SELECT phone FROM alpha_customers WHERE name = '{$row['mb_name']}' LIMIT 1");
    $phone = $cust ? ($cust->fetch_assoc()['phone'] ?? '') : '';
    
    // 이름 치환
    $message = str_replace('{이름}', $row['mb_name'], $message);
    
    echo json_encode([
        'ok' => true,
        'name' => $row['mb_name'],
        'phone' => $phone,
        'message' => $message,
        'channel' => $channel,
        'note' => '발송봇에서 처리 필요',
    ]);
    exit;
}

// AJAX: 일괄 발송
if (isset($_GET['ajax']) && $_GET['ajax'] === 'bulk_reminder') {
    header('Content-Type: application/json');
    $filter_type = $_POST['filter'] ?? 'd7';
    $message = $db->real_escape_string(trim($_POST['message'] ?? ''));
    
    $w = "1=1";
    switch ($filter_type) {
        case 'expired': $w = "l.expires_at < '$today' AND l.expires_at >= '$d_3'"; break;
        case 'd3': $w = "l.expires_at >= '$today' AND l.expires_at <= '$d3'"; break;
        case 'd7': $w = "l.expires_at >= '$today' AND l.expires_at <= '$d7'"; break;
    }
    
    $r = $db->query("SELECT l.mb_name, c.phone, l.expires_at 
                     FROM alpha_license l 
                     LEFT JOIN alpha_customers c ON l.mb_name = c.name 
                     WHERE $w AND c.phone IS NOT NULL AND c.phone != ''
                     ORDER BY l.expires_at ASC");
    $targets = [];
    if ($r) { while ($row = $r->fetch_assoc()) $targets[] = $row; }
    
    echo json_encode(['ok' => true, 'count' => count($targets), 'targets' => $targets]);
    exit;
}
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">

<style>
.renewal-stats { display: grid; grid-template-columns: repeat(7, 1fr); gap: 12px; margin-bottom: 20px; }
.stat-card { background: #1e1e2e; border-radius: 10px; padding: 16px; text-align: center; border: 1px solid #2a2a4a; cursor: pointer; transition: all 0.2s; }
.stat-card:hover { border-color: #e94560; transform: translateY(-2px); }
.stat-card.active { border-color: #e94560; background: #2a1520; }
.stat-card .number { font-size: 28px; font-weight: 800; margin: 4px 0; }
.stat-card .label { font-size: 11px; color: #9999bb; }
.stat-card.danger .number { color: #FF231F; }
.stat-card.warning .number { color: #ffcc00; }
.stat-card.info .number { color: #4a9eff; }
.stat-card.success .number { color: #00cc88; }

.customer-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.customer-table th { background: #16213e; color: #9999bb; padding: 8px; text-align: left; font-weight: 500; border-bottom: 1px solid #2a2a4a; }
.customer-table td { padding: 8px; border-bottom: 1px solid #1e1e3a; color: #e0e0e0; }
.customer-table tr:hover { background: #252550; }

.badge { display: inline-block; padding: 2px 8px; border-radius: 4px; font-size: 10px; font-weight: 700; }
.badge-danger { background: rgba(255,35,31,0.15); color: #FF231F; }
.badge-warning { background: rgba(255,204,0,0.15); color: #ffcc00; }
.badge-success { background: rgba(0,204,136,0.15); color: #00cc88; }
.badge-info { background: rgba(74,158,255,0.15); color: #4a9eff; }

.btn-send { padding: 4px 10px; border-radius: 4px; font-size: 10px; font-weight: 700; cursor: pointer; border: none; transition: all 0.2s; }
.btn-sms { background: #e94560; color: white; }
.btn-sms:hover { background: #cc3a50; }
.btn-talk { background: #03C75A; color: white; }
.btn-talk:hover { background: #02a84d; }
.btn-bulk { padding: 8px 20px; border-radius: 6px; font-size: 13px; font-weight: 700; cursor: pointer; border: none; }

.dday { font-weight: 700; font-family: monospace; }
.dday-over { color: #FF231F; }
.dday-soon { color: #ffcc00; }
.dday-ok { color: #00cc88; }

.filter-bar { display: flex; gap: 8px; margin-bottom: 16px; align-items: center; }
.filter-bar input { background: #16213e; border: 1px solid #2a2a4a; color: #e0e0e0; padding: 6px 12px; border-radius: 6px; font-size: 12px; }
.filter-bar button { padding: 6px 12px; border-radius: 6px; font-size: 11px; font-weight: 600; cursor: pointer; border: 1px solid #2a2a4a; background: #16213e; color: #9999bb; transition: all 0.2s; }
.filter-bar button:hover, .filter-bar button.active { background: #e94560; color: white; border-color: #e94560; }

.msg-template { background: #16213e; border: 1px solid #2a2a4a; border-radius: 8px; padding: 12px; margin-bottom: 16px; }
.msg-template textarea { width: 100%; background: #0d0d1a; border: 1px solid #2a2a4a; color: #e0e0e0; padding: 8px; border-radius: 4px; font-size: 12px; resize: vertical; min-height: 60px; }
.msg-template .hint { font-size: 10px; color: #555577; margin-top: 4px; }

.monthly-chart { display: flex; align-items: flex-end; gap: 4px; height: 120px; margin-top: 10px; }
.monthly-bar { flex: 1; background: linear-gradient(to top, #e94560, #ff6b8a); border-radius: 3px 3px 0 0; min-height: 4px; position: relative; cursor: pointer; transition: all 0.2s; }
.monthly-bar:hover { opacity: 0.8; }
.monthly-bar .bar-label { position: absolute; bottom: -20px; left: 50%; transform: translateX(-50%); font-size: 9px; color: #555577; white-space: nowrap; }
.monthly-bar .bar-value { position: absolute; top: -18px; left: 50%; transform: translateX(-50%); font-size: 10px; color: #e0e0e0; font-weight: 700; }
</style>

<div style="max-width: 1200px; margin: 0 auto; padding: 20px;">
    
    <h2 style="color: #e94560; margin-bottom: 4px;">📊 고객 연장 관리</h2>
    <p style="color: #555577; font-size: 12px; margin-bottom: 20px;">만료 임박 고객 관리 → 문자/톡톡 발송 → 매출 극대화</p>

    <!-- 통계 카드 -->
    <div class="renewal-stats">
        <a href="?filter=expired" class="stat-card danger <?= $filter=='expired'?'active':'' ?>" style="text-decoration:none;">
            <div class="label">최근30일 만료</div>
            <div class="number"><?= $stats['expired_30d'] ?></div>
            <div class="label">🔴 재연락 필요</div>
        </a>
        <a href="?filter=today" class="stat-card danger <?= $filter=='today'?'active':'' ?>" style="text-decoration:none;">
            <div class="label">오늘 만료</div>
            <div class="number"><?= $stats['expired_today'] ?></div>
            <div class="label">⚠️ D-Day</div>
        </a>
        <a href="?filter=d3" class="stat-card warning <?= $filter=='d3'?'active':'' ?>" style="text-decoration:none;">
            <div class="label">3일 내 만료</div>
            <div class="number"><?= $stats['d3'] ?></div>
            <div class="label">🟡 긴급</div>
        </a>
        <a href="?filter=d7" class="stat-card warning <?= $filter=='d7'?'active':'' ?>" style="text-decoration:none;">
            <div class="label">7일 내 만료</div>
            <div class="number"><?= $stats['d7'] ?></div>
            <div class="label">🟠 알림 발송</div>
        </a>
        <a href="?filter=d30" class="stat-card info <?= $filter=='d30'?'active':'' ?>" style="text-decoration:none;">
            <div class="label">30일 내 만료</div>
            <div class="number"><?= $stats['d30'] ?></div>
            <div class="label">🔵 사전 안내</div>
        </a>
        <a href="?filter=active" class="stat-card success <?= $filter=='active'?'active':'' ?>" style="text-decoration:none;">
            <div class="label">활성 고객</div>
            <div class="number"><?= $stats['active'] ?></div>
            <div class="label">✅ 정상</div>
        </a>
        <a href="?filter=all" class="stat-card <?= $filter=='all'?'active':'' ?>" style="text-decoration:none;">
            <div class="label">전체</div>
            <div class="number" style="color:#e0e0e0;"><?= $stats['total_license'] ?></div>
            <div class="label">📋 전체</div>
        </a>
    </div>

    <!-- 메시지 템플릿 + 일괄 발송 -->
    <div class="msg-template">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
            <span style="font-size: 13px; font-weight: 700; color: #e0e0e0;">📨 만료 알림 메시지</span>
            <div style="display: flex; gap: 8px;">
                <button class="btn-bulk btn-sms" onclick="bulkSend('sms')">📱 문자 일괄 발송</button>
                <button class="btn-bulk btn-talk" onclick="bulkSend('talk')">💬 톡톡 일괄 발송</button>
            </div>
        </div>
        <textarea id="msg_template">{이름}님 안녕하세요, 한국AI투자센터입니다.

알파시스템 이용 만료가 임박하였습니다.
연장 문의는 아래 링크로 편하게 연락주세요.

📞 톡톡상담: https://talk.naver.com/ct/w4p219
🌐 홈페이지: https://한국ai투자센터.com</textarea>
        <div class="hint">💡 {이름}은 고객명으로 자동 치환됩니다. 현재 필터: <strong><?= $filter ?></strong> (<?= $total ?>명)</div>
    </div>

    <!-- 검색/필터 -->
    <div class="filter-bar">
        <form method="get" style="display: flex; gap: 8px; align-items: center;">
            <input type="hidden" name="filter" value="<?= htmlspecialchars($filter) ?>">
            <input type="text" name="search" value="<?= htmlspecialchars($search) ?>" placeholder="이름 검색..." style="width: 200px;">
            <button type="submit">검색</button>
        </form>
        <span style="font-size: 11px; color: #555577; margin-left: auto;">총 <?= number_format($total) ?>명</span>
    </div>

    <!-- 고객 테이블 -->
    <table class="customer-table">
        <thead>
            <tr>
                <th><input type="checkbox" id="checkAll" onclick="toggleAll()"></th>
                <th>이름</th>
                <th>등급</th>
                <th>만료일</th>
                <th>D-Day</th>
                <th>상태</th>
                <th>발송</th>
            </tr>
        </thead>
        <tbody>
            <?php if (empty($rows)): ?>
            <tr><td colspan="7" style="text-align: center; padding: 40px; color: #555577;">데이터 없음</td></tr>
            <?php else: foreach ($rows as $row): 
                $exp = $row['expires_at'];
                $diff = (strtotime($exp) - strtotime($today)) / 86400;
                $diff_int = intval($diff);
                
                if ($diff_int < 0) { $dday_class = 'dday-over'; $dday_text = "D+".abs($diff_int); $badge_class = 'badge-danger'; $badge_text = '만료'; }
                elseif ($diff_int == 0) { $dday_class = 'dday-over'; $dday_text = "D-Day"; $badge_class = 'badge-danger'; $badge_text = '오늘만료'; }
                elseif ($diff_int <= 3) { $dday_class = 'dday-soon'; $dday_text = "D-$diff_int"; $badge_class = 'badge-warning'; $badge_text = '임박'; }
                elseif ($diff_int <= 7) { $dday_class = 'dday-soon'; $dday_text = "D-$diff_int"; $badge_class = 'badge-warning'; $badge_text = '주의'; }
                else { $dday_class = 'dday-ok'; $dday_text = "D-$diff_int"; $badge_class = 'badge-success'; $badge_text = '정상'; }
                
                $grade_emoji = ['trial'=>'🆓','gold'=>'🥇','platinum'=>'💎','diamond'=>'👑'][$row['grade']] ?? '❓';
            ?>
            <tr>
                <td><input type="checkbox" name="selected[]" value="<?= $row['lic_id'] ?>"></td>
                <td>
                    <strong><?= htmlspecialchars($row['mb_name']) ?></strong>
                    <span style="font-size: 10px; color: #555577; display: block;"><?= htmlspecialchars($row['mb_id']) ?></span>
                </td>
                <td><?= $grade_emoji ?> <?= $row['grade'] ?></td>
                <td style="font-family: monospace; font-size: 11px;"><?= $exp ?></td>
                <td><span class="dday <?= $dday_class ?>"><?= $dday_text ?></span></td>
                <td><span class="badge <?= $badge_class ?>"><?= $badge_text ?></span></td>
                <td>
                    <button class="btn-send btn-sms" onclick="sendOne(<?= $row['lic_id'] ?>, 'sms', '<?= htmlspecialchars($row['mb_name'], ENT_QUOTES) ?>')">문자</button>
                    <button class="btn-send btn-talk" onclick="sendOne(<?= $row['lic_id'] ?>, 'talk', '<?= htmlspecialchars($row['mb_name'], ENT_QUOTES) ?>')">톡톡</button>
                </td>
            </tr>
            <?php endforeach; endif; ?>
        </tbody>
    </table>

    <!-- 페이지네이션 -->
    <?php if ($total > $limit): ?>
    <div style="display: flex; justify-content: center; gap: 4px; margin-top: 16px;">
        <?php for ($p = 1; $p <= ceil($total / $limit); $p++): ?>
        <a href="?filter=<?= $filter ?>&search=<?= urlencode($search) ?>&page=<?= $p ?>" 
           style="padding: 4px 10px; border-radius: 4px; font-size: 11px; text-decoration: none;
                  <?= $p == $page ? 'background: #e94560; color: white;' : 'background: #16213e; color: #9999bb;' ?>">
            <?= $p ?>
        </a>
        <?php endfor; ?>
    </div>
    <?php endif; ?>

    <!-- 월별 라이센스 발급 추이 -->
    <div style="margin-top: 30px;">
        <h3 style="color: #e0e0e0; font-size: 14px; margin-bottom: 10px;">📈 월별 라이센스 발급 추이</h3>
        <?php if (!empty($monthly)): 
            $max_cnt = max(array_column($monthly, 'cnt'));
        ?>
        <div class="monthly-chart">
            <?php foreach (array_reverse($monthly) as $m): 
                $h = $max_cnt > 0 ? round(($m['cnt'] / $max_cnt) * 100) : 4;
            ?>
            <div class="monthly-bar" style="height: <?= $h ?>%;" title="<?= $m['month'] ?>: <?= $m['cnt'] ?>건">
                <span class="bar-value"><?= $m['cnt'] ?></span>
                <span class="bar-label"><?= substr($m['month'], 2) ?></span>
            </div>
            <?php endforeach; ?>
        </div>
        <?php else: ?>
        <div style="color: #555577; font-size: 12px;">데이터 없음</div>
        <?php endif; ?>
    </div>
</div>

<script>
function toggleAll() {
    var checked = document.getElementById('checkAll').checked;
    document.querySelectorAll('input[name="selected[]"]').forEach(function(cb) { cb.checked = checked; });
}

function sendOne(licId, channel, name) {
    var msg = document.getElementById('msg_template').value;
    msg = msg.replace(/{이름}/g, name);
    
    if (!confirm(name + '님에게 ' + (channel === 'sms' ? '문자' : '톡톡') + ' 발송?\n\n' + msg)) return;
    
    fetch('?ajax=send_reminder', {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: 'lic_id=' + licId + '&channel=' + channel + '&message=' + encodeURIComponent(msg)
    })
    .then(r => r.json())
    .then(d => {
        if (d.ok) {
            alert('✅ ' + d.name + ' (' + d.phone + ') 발송 준비 완료\n\n발송봇에서 처리됩니다.');
        } else {
            alert('❌ 오류: ' + JSON.stringify(d));
        }
    });
}

function bulkSend(channel) {
    var msg = document.getElementById('msg_template').value;
    var filter = '<?= $filter ?>';
    
    if (!confirm('현재 필터(' + filter + ')의 전체 고객에게 ' + (channel === 'sms' ? '문자' : '톡톡') + ' 일괄 발송?')) return;
    
    fetch('?ajax=bulk_reminder', {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: 'filter=' + filter + '&message=' + encodeURIComponent(msg)
    })
    .then(r => r.json())
    .then(d => {
        if (d.ok) {
            alert('📨 발송 대상: ' + d.count + '명\n\n발송봇에서 순차 처리됩니다. (하루 300건 제한)');
        }
    });
}
</script>
