<?php
/**
 * alpha_config.php — 알파시스템 시스템현황 & 설정 v2
 * 2026-03-28 — cfg() 헬퍼 추가 + 설정 폼 완성 + 점검모드 + 넥스트레이드 상태
 */
$sub_menu = '990500';
include_once('./_common.php');
include_once(dirname(__FILE__) . '/_alpha_api_helper.php');

// ── cfg() 헬퍼 ────────────────────────────────────────────────
function cfg($arr, $key, $default = '') {
    return isset($arr[$key]) ? $arr[$key] : $default;
}

$api_base_url = ALPHA_API_URL;
$save_msg  = '';
$save_type = '';

// ── 설정 저장 처리 ────────────────────────────────────────────
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $cfg = [
        'api_server_url'  => trim($_POST['api_server_url'] ?? ''),
        'trade_start'     => trim($_POST['trade_start']    ?? '09:05'),
        'trade_end'       => trim($_POST['trade_end']      ?? '15:20'),
        'tg_bot_token'    => trim($_POST['tg_bot_token']   ?? ''),
        'tg_chat_id'      => trim($_POST['tg_chat_id']     ?? ''),
        'ai_mode'         => isset($_POST['ai_mode']) ? 1 : 0,
        'maintenance'     => isset($_POST['maintenance']) ? 1 : 0,
        'nexttrade_enabled' => isset($_POST['nexttrade_enabled']) ? 1 : 0,
        'nexttrade_start' => trim($_POST['nexttrade_start'] ?? '08:00'),
        'nexttrade_end'   => trim($_POST['nexttrade_end']   ?? '20:00'),
    ];

    $payload = json_encode($cfg, JSON_UNESCAPED_UNICODE);
    list($code, $resp) = alpha_api_post('/api/admin/config/save', $cfg, 30);

    if ($code >= 200 && $code < 300) {
        $save_msg  = '✅ 설정이 저장되었습니다.';
        $save_type = 'success';
    } else {
        $cfg_file = dirname(__FILE__) . '/../data/alpha_config.json';
        if (!is_dir(dirname($cfg_file))) @mkdir(dirname($cfg_file), 0755, true);
        file_put_contents($cfg_file, $payload);
        $save_msg  = '⚠️ API 미연결 — 로컬 파일(alpha_config.json)에 저장됨.';
        $save_type = 'warning';
    }
    $current = $cfg;
}

// ── 현재 설정 불러오기 ────────────────────────────────────────
if (empty($current)) {
    $current = alpha_api_get_json('/api/admin/config', 4);

    if (!$current) {
        $cfg_file = dirname(__FILE__) . '/../data/alpha_config.json';
        if (file_exists($cfg_file)) $current = json_decode(file_get_contents($cfg_file), true);
    }
    if (!$current) {
        $current = [
            'api_server_url'    => $api_base_url,
            'trade_start'       => '09:05',
            'trade_end'         => '15:20',
            'tg_bot_token'      => '',
            'tg_chat_id'        => '',
            'ai_mode'           => 1,
            'maintenance'       => 0,
            'nexttrade_enabled' => 0,
            'nexttrade_start'   => '08:00',
            'nexttrade_end'     => '20:00',
        ];
    }
}

// ── API 서버 상태 ping ────────────────────────────────────────
$api_ok = false;
$api_ping_ms = 0;
$t0 = microtime(true);
list($api_code, $api_resp) = alpha_api_get('/api/health', 3);
if ($api_code >= 200 && $api_code < 300) {
    $api_ok     = true;
    $api_ping_ms = round((microtime(true) - $t0) * 1000);
}

// ── 증권사 연결 상태 (10곳) ───────────────────────────────────
$brokers_status = [];
$bdata = alpha_api_get_json('/api/admin/brokers/status', 4);
if ($bdata && isset($bdata['brokers'])) {
    $brokers_status = $bdata['brokers'];
}
$broker_names = [
    '한국투자증권','키움증권','이베스트투자증권','대신증권','NH투자증권',
    '삼성증권','미래에셋증권','토스증권','DB금융투자','모의투자(Mock)'
];
if (empty($brokers_status)) {
    foreach ($broker_names as $name) {
        $brokers_status[] = ['name'=>$name, 'status'=>'unknown', 'latency'=>null];
    }
}

// ── 넥스트레이드 상태 ────────────────────────────────────────
$nxt_status = false;
$nxt_msg    = '연결 대기중';
$nd = alpha_api_get_json('/api/admin/nexttrade/status', 3);
if ($nd) {
    $nxt_status = (isset($nd['status']) ? $nd['status'] : '') === 'ok';
    $nxt_msg    = isset($nd['message']) ? $nd['message'] : '정상';
}

// ── 최근 오류 로그 ────────────────────────────────────────────
$error_logs = [];
$ldata = alpha_api_get_json('/api/admin/logs/errors?limit=10', 3);
if ($ldata && isset($ldata['logs'])) {
    $error_logs = $ldata['logs'];
}
// (§178) API 다운 시 가짜 에러 로그를 만들지 않는다 — 빈 상태 유지.

// ── 서버 리소스 ────────────────────────────────────────────────
$server_info = alpha_api_get_json('/api/admin/server/info', 3) ?: [];
$cpu_usage    = $server_info['cpu_percent']    ?? null;
$mem_usage    = $server_info['memory_percent'] ?? null;
$disk_usage   = $server_info['disk_percent']   ?? null;
$uptime       = $server_info['uptime']         ?? null;
$active_ws    = $server_info['active_websockets'] ?? null;
$active_users = $server_info['active_users']   ?? null;

$page_title = '시스템 현황';
include_once('./admin.head.php');
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
.alpha-wrap { max-width:960px; margin:0 auto; padding:20px 16px; }
.alpha-section { background:#fff; border:1px solid #dde3ec; border-radius:8px; padding:20px 22px; margin-bottom:16px; }
.alpha-section h3 { font-size:14px; font-weight:700; margin:0 0 14px; padding-bottom:8px; border-bottom:1px solid #eef0f5; color:#333; }
.status-bar { display:flex; align-items:center; gap:10px; padding:10px 14px; border-radius:6px; font-size:13px; margin-bottom:6px; }
.status-ok  { background:#e6f7ef; color:#1a7a4a; border:1px solid #b7ebd4; }
.status-err { background:#fde8e8; color:#b91c1c; border:1px solid #f5c6cb; }
.status-unk { background:#f3f4f6; color:#6b7280; border:1px solid #e5e7eb; }
.status-maint { background:#fff3cd; color:#856404; border:1px solid #ffc107; }
.dot { width:9px; height:9px; border-radius:50%; display:inline-block; flex-shrink:0; }
.dot-ok  { background:#27ae60; }
.dot-err { background:#e74c3c; }
.dot-unk { background:#bbb; }
.dot-warn { background:#f39c12; animation:blink 1.2s infinite; }
@keyframes blink { 0%,100%{opacity:1}50%{opacity:.3} }
.broker-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(180px,1fr)); gap:10px; }
.broker-card { border:1px solid #e5e7eb; border-radius:6px; padding:10px 12px; font-size:12px; display:flex; align-items:center; gap:8px; }
.broker-card.ok  { border-color:#b7ebd4; background:#f0fdf4; }
.broker-card.err { border-color:#f5c6cb; background:#fef2f2; }
.broker-card.unk { border-color:#e5e7eb; background:#f9fafb; }
.broker-card .bname { font-weight:600; color:#333; }
.broker-card .bping { color:#888; font-size:11px; }
.resource-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(140px,1fr)); gap:12px; }
.res-card { background:#f8faff; border:1px solid #e3e8f0; border-radius:8px; padding:14px; text-align:center; }
.res-card .res-label { font-size:11px; color:#888; font-weight:600; margin-bottom:6px; }
.res-card .res-value { font-size:22px; font-weight:700; color:#222; }
.res-card .res-bar { height:6px; background:#e8f0fe; border-radius:4px; margin-top:8px; overflow:hidden; }
.res-card .res-fill { height:100%; border-radius:4px; }
.form-group { margin-bottom:14px; }
.form-group label { display:block; font-size:12px; font-weight:700; color:#555; margin-bottom:4px; }
.form-group input[type=text],
.form-group input[type=password],
.form-group input[type=url],
.form-group input[type=time] { width:100%; border:1px solid #ccc; border-radius:5px; padding:7px 10px; font-size:13px; box-sizing:border-box; }
.form-row { display:grid; grid-template-columns:1fr 1fr; gap:14px; }
@media(max-width:600px){ .form-row { grid-template-columns:1fr; } }
.toggle-wrap { display:flex; align-items:center; gap:10px; margin:6px 0; }
.toggle-switch { position:relative; width:44px; height:24px; display:inline-block; }
.toggle-switch input { opacity:0; width:0; height:0; }
.slider { position:absolute; cursor:pointer; top:0; left:0; right:0; bottom:0; background:#ccc; border-radius:24px; transition:.3s; }
.slider:before { position:absolute; content:""; height:18px; width:18px; left:3px; bottom:3px; background:white; border-radius:50%; transition:.3s; }
input:checked + .slider { background:#27ae60; }
input:checked + .slider:before { transform:translateX(20px); }
.btn-save { padding:9px 28px; background:#1a56db; color:#fff; border:none; border-radius:6px; font-size:14px; font-weight:700; cursor:pointer; }
.btn-save:hover { background:#1447c0; }
.alert { padding:10px 16px; border-radius:6px; font-size:13px; margin-bottom:14px; }
.alert-success { background:#e6f7ef; color:#1a7a4a; }
.alert-warning  { background:#fff3cd; color:#856404; }
.alert-error    { background:#fde8e8; color:#b91c1c; }
.log-line { padding:6px 10px; border-bottom:1px solid #f0f2f7; font-size:12px; display:flex; gap:10px; align-items:center; }
.log-line:last-child { border-bottom:none; }
.log-warn  { color:#856404; font-weight:700; background:#fff3cd; padding:1px 6px; border-radius:3px; font-size:10px; }
.log-error { color:#b91c1c; font-weight:700; background:#fde8e8; padding:1px 6px; border-radius:3px; font-size:10px; }
.log-info  { color:#1a56db; font-weight:700; background:#e8f0fe; padding:1px 6px; border-radius:3px; font-size:10px; }
</style>

<div class="alpha-wrap">
<h2 style="font-size:20px;font-weight:700;margin-bottom:4px;">⚙️ 시스템 현황</h2>
<p style="color:#888;font-size:13px;margin-bottom:20px;">서비스 모니터링 · 증권사 10곳 · 넥스트레이드 · 설정 관리</p>

<?php if ($save_msg): ?><div class="alert alert-<?php echo $save_type; ?>"><?php echo $save_msg; ?></div><?php endif; ?>

<?php if (cfg($current,'maintenance',0)): ?>
<div class="status-bar status-maint">
    <span class="dot dot-warn"></span>
    <strong>🔧 점검 모드 활성화됨</strong> — 고객에게 점검 안내가 표시됩니다.
</div>
<?php endif; ?>

<!-- API 서버 상태 -->
<div class="alpha-section">
    <h3>🌐 API 서버 상태</h3>
    <div class="status-bar <?php echo $api_ok ? 'status-ok' : 'status-err'; ?>">
        <span class="dot <?php echo $api_ok ? 'dot-ok' : 'dot-err'; ?>"></span>
        <strong><?php echo $api_ok ? '정상 연결됨' : '연결 불가'; ?></strong>
        <?php if ($api_ok): ?>
        <span style="color:#888;font-size:11px;"><?php echo $api_ping_ms; ?>ms</span>
        <?php endif; ?>
        <span style="margin-left:auto;font-size:11px;color:#aaa;"><?php echo htmlspecialchars($api_base_url); ?></span>
    </div>
</div>

<!-- 서버 리소스 -->
<div class="alpha-section">
    <h3>📊 서버 리소스</h3>
    <div class="resource-grid">
        <div class="res-card">
            <div class="res-label">CPU 사용률</div>
            <div class="res-value"><?php echo $cpu_usage !== null ? $cpu_usage . '%' : '—'; ?></div>
            <?php if ($cpu_usage !== null): ?>
            <div class="res-bar"><div class="res-fill" style="width:<?php echo min(100,$cpu_usage); ?>%;background:<?php echo $cpu_usage>80?'#e74c3c':($cpu_usage>60?'#f39c12':'#27ae60'); ?>;"></div></div>
            <?php endif; ?>
        </div>
        <div class="res-card">
            <div class="res-label">메모리</div>
            <div class="res-value"><?php echo $mem_usage !== null ? $mem_usage . '%' : '—'; ?></div>
            <?php if ($mem_usage !== null): ?>
            <div class="res-bar"><div class="res-fill" style="width:<?php echo min(100,$mem_usage); ?>%;background:<?php echo $mem_usage>80?'#e74c3c':($mem_usage>60?'#f39c12':'#27ae60'); ?>;"></div></div>
            <?php endif; ?>
        </div>
        <div class="res-card">
            <div class="res-label">디스크</div>
            <div class="res-value"><?php echo $disk_usage !== null ? $disk_usage . '%' : '—'; ?></div>
            <?php if ($disk_usage !== null): ?>
            <div class="res-bar"><div class="res-fill" style="width:<?php echo min(100,$disk_usage); ?>%;background:<?php echo $disk_usage>90?'#e74c3c':($disk_usage>70?'#f39c12':'#27ae60'); ?>;"></div></div>
            <?php endif; ?>
        </div>
        <div class="res-card">
            <div class="res-label">가동 시간</div>
            <div class="res-value" style="font-size:16px;"><?php echo $uptime ?? '—'; ?></div>
        </div>
        <div class="res-card">
            <div class="res-label">WebSocket</div>
            <div class="res-value"><?php echo $active_ws !== null ? $active_ws : '—'; ?></div>
        </div>
        <div class="res-card">
            <div class="res-label">활성 사용자</div>
            <div class="res-value"><?php echo $active_users !== null ? $active_users : '—'; ?></div>
        </div>
    </div>
    <?php if ($cpu_usage === null): ?>
    <p style="font-size:11px;color:#aaa;margin-top:8px;">※ API 서버 연결 시 실시간 수치가 표시됩니다.</p>
    <?php endif; ?>
</div>

<!-- 증권사 10곳 연결 상태 -->
<div class="alpha-section">
    <h3>🏦 증권사 연결 상태 (10곳)</h3>
    <div class="broker-grid">
    <?php foreach ($brokers_status as $broker):
        $st = $broker['status'] ?? 'unknown';
        $card_cls = $st === 'ok' ? 'ok' : ($st === 'error' ? 'err' : 'unk');
        $dot_cls  = $st === 'ok' ? 'dot-ok' : ($st === 'error' ? 'dot-err' : 'dot-unk');
        $latency  = isset($broker['latency']) ? $broker['latency'] . 'ms' : '—';
    ?>
    <div class="broker-card <?php echo $card_cls; ?>">
        <span class="dot <?php echo $dot_cls; ?>"></span>
        <div>
            <div class="bname"><?php echo htmlspecialchars($broker['name']??''); ?></div>
            <div class="bping"><?php echo $latency; ?></div>
        </div>
    </div>
    <?php endforeach; ?>
    </div>
</div>

<!-- 넥스트레이드 상태 -->
<div class="alpha-section">
    <h3>🔄 넥스트레이드(NXT) 상태</h3>
    <div class="status-bar <?php echo $nxt_status ? 'status-ok' : 'status-unk'; ?>">
        <span class="dot <?php echo $nxt_status ? 'dot-ok' : 'dot-unk'; ?>"></span>
        <strong><?php echo $nxt_status ? 'NXT 정상' : 'NXT 미연결'; ?></strong>
        <span style="margin-left:8px;font-size:12px;color:#888;"><?php echo htmlspecialchars($nxt_msg); ?></span>
        <span style="margin-left:auto;font-size:11px;color:#aaa;">운영시간 <?php echo htmlspecialchars(cfg($current,'nexttrade_start','08:00')); ?> ~ <?php echo htmlspecialchars(cfg($current,'nexttrade_end','20:00')); ?></span>
    </div>
    <p style="font-size:11px;color:#aaa;margin-top:6px;">※ 넥스트레이드는 ATS(대체거래소)로, KRX 정규장 외 연장거래를 지원합니다.</p>
</div>

<!-- 최근 오류 로그 -->
<div class="alpha-section">
    <h3>📋 최근 오류 로그 (최근 10건)</h3>
    <?php if (!empty($error_logs)): ?>
    <?php foreach ($error_logs as $log):
        $level = $log['level']??'INFO';
        $msg   = $log['msg']??'';
        $time  = $log['time']??'';
        $lcls  = strtolower($level);
    ?>
    <div class="log-line">
        <span style="color:#888;font-size:11px;min-width:130px;"><?php echo htmlspecialchars($time); ?></span>
        <span class="log-<?php echo $lcls; ?>"><?php echo htmlspecialchars($level); ?></span>
        <span style="flex:1;"><?php echo htmlspecialchars($msg); ?></span>
    </div>
    <?php endforeach; ?>
    <?php else: ?>
    <div style="text-align:center;color:#aaa;padding:20px;">최근 오류 없음 ✅</div>
    <?php endif; ?>
</div>

<!-- 설정 폼 -->
<div class="alpha-section">
    <h3>🛠️ 시스템 설정</h3>
    <form method="post" id="config-form">
        <div class="form-group">
            <label>API 서버 URL</label>
            <input type="text" name="api_server_url" value="<?php echo htmlspecialchars(cfg($current,'api_server_url','http://localhost:8000')); ?>">
        </div>

        <div class="form-row">
            <div class="form-group">
                <label>시스템 트레이딩 시작 시간</label>
                <input type="time" name="trade_start" value="<?php echo htmlspecialchars(cfg($current,'trade_start','09:05')); ?>">
            </div>
            <div class="form-group">
                <label>시스템 트레이딩 종료 시간</label>
                <input type="time" name="trade_end" value="<?php echo htmlspecialchars(cfg($current,'trade_end','15:20')); ?>">
            </div>
        </div>

        <div class="form-row">
            <div class="form-group">
                <label>텔레그램 Bot Token</label>
                <input type="password" name="tg_bot_token" value="<?php echo htmlspecialchars(cfg($current,'tg_bot_token','')); ?>" autocomplete="off">
            </div>
            <div class="form-group">
                <label>텔레그램 Chat ID</label>
                <input type="text" name="tg_chat_id" value="<?php echo htmlspecialchars(cfg($current,'tg_chat_id','')); ?>">
            </div>
        </div>

        <div class="form-row">
            <div class="form-group">
                <label>넥스트레이드 시작</label>
                <input type="time" name="nexttrade_start" value="<?php echo htmlspecialchars(cfg($current,'nexttrade_start','08:00')); ?>">
            </div>
            <div class="form-group">
                <label>넥스트레이드 종료</label>
                <input type="time" name="nexttrade_end" value="<?php echo htmlspecialchars(cfg($current,'nexttrade_end','20:00')); ?>">
            </div>
        </div>

        <div style="display:flex;gap:24px;flex-wrap:wrap;margin:16px 0;">
            <div class="toggle-wrap">
                <label class="toggle-switch">
                    <input type="checkbox" name="ai_mode" <?php echo cfg($current,'ai_mode',1) ? 'checked' : ''; ?>>
                    <span class="slider"></span>
                </label>
                <span style="font-size:13px;font-weight:600;">🤖 AI 시스템 트레이딩 모드</span>
            </div>
            <div class="toggle-wrap">
                <label class="toggle-switch">
                    <input type="checkbox" name="nexttrade_enabled" <?php echo cfg($current,'nexttrade_enabled',0) ? 'checked' : ''; ?>>
                    <span class="slider"></span>
                </label>
                <span style="font-size:13px;font-weight:600;">🔄 넥스트레이드 활성</span>
            </div>
            <div class="toggle-wrap">
                <label class="toggle-switch">
                    <input type="checkbox" name="maintenance" <?php echo cfg($current,'maintenance',0) ? 'checked' : ''; ?>>
                    <span class="slider"></span>
                </label>
                <span style="font-size:13px;font-weight:600;">🔧 점검 모드</span>
            </div>
        </div>

        <div style="margin-top:18px;">
            <button type="submit" class="btn-save">💾 설정 저장</button>
            <span style="font-size:11px;color:#aaa;margin-left:12px;">변경사항은 즉시 반영됩니다.</span>
        </div>
    </form>
</div>

</div>

<?php include_once('./admin.tail.php'); ?>
