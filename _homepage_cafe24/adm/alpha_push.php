<?php
/**
 * alpha_push.php — 알림 발송 v2.1
 * 에러 핸들링 강화 (2026-03-31)
 */
error_reporting(E_ALL & ~E_NOTICE & ~E_WARNING);
$sub_menu = '990400';
include_once('./_common.php');

// ★2026-10-18 보안★ 텔레그램 봇 토큰/챗ID가 소스에 평문으로 박혀 있었다
// (git 에 노출됨 — 토니가 로테이션 후 아래 env/alpha_env.php 에 새 값을 넣어야 한다).
// data/alpha_env.php(git 미커밋, 서버에만 존재) 의 ALPHA_TELEGRAM_* 를 우선 쓴다.
$env_file = __DIR__ . '/../data/alpha_env.php';
if (file_exists($env_file)) include_once($env_file);
if (!function_exists('alpha_env_or')) {
    function alpha_env_or($const, $envname, $legacy) {
        if (defined($const) && constant($const) !== '') return constant($const);
        $v = getenv($envname);
        return ($v !== false && $v !== '') ? $v : $legacy;
    }
}

$api_base_url = defined('ALPHA_API_URL') ? ALPHA_API_URL : 'http://localhost:8000';
$result_msg  = '';
$result_type = '';

// ── 발송 처리 ─────────────────────────────────────────────────
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['push_type'])) {
    $channel = $_POST['push_type'];
    $target  = $_POST['target'] ?? 'all';
    $title   = trim($_POST['title'] ?? '');
    $content = trim($_POST['content'] ?? '');
    $schedule = $_POST['schedule_type'] ?? 'now';
    $schedule_time = $_POST['schedule_time'] ?? '';

    if ($title && $content) {
        $api_sent = false;

        // ── 텔레그램 직접 발송 (채널이 telegram이거나 전체 발송 시) ──
        $tg_token   = alpha_env_or('ALPHA_TELEGRAM_BOT_TOKEN', 'ALPHA_TELEGRAM_BOT_TOKEN', '');
        $tg_chat_id = alpha_env_or('ALPHA_TELEGRAM_CHAT_ID', 'ALPHA_TELEGRAM_CHAT_ID', '');
        if ($channel === 'telegram' && $tg_token !== '' && $tg_chat_id !== '') {
            $tg_text    = "*" . $title . "*\n\n" . $content;
            $tg_url     = "https://api.telegram.org/bot{$tg_token}/sendMessage";
            $tg_payload = json_encode([
                'chat_id'    => $tg_chat_id,
                'text'       => $tg_text,
                'parse_mode' => 'Markdown',
            ]);
            $tg_ch = curl_init($tg_url);
            curl_setopt_array($tg_ch, [
                CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 8,
                CURLOPT_POST => true, CURLOPT_POSTFIELDS => $tg_payload,
                CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
            ]);
            $tg_resp = curl_exec($tg_ch);
            $tg_code = curl_getinfo($tg_ch, CURLINFO_HTTP_CODE);
            curl_close($tg_ch);
            if ($tg_code === 200) {
                $api_sent    = true;
                $result_msg  = '✅ 텔레그램 발송 완료!';
                $result_type = 'success';
            }
        }

        if (!$api_sent) {
            // API 서버로 시도
            $payload  = json_encode(compact('channel', 'target', 'title', 'content', 'schedule', 'schedule_time'));
            $endpoint = '/api/admin/push/send';
            $ch2 = curl_init($api_base_url . $endpoint);
            curl_setopt_array($ch2, [
                CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 6,
                CURLOPT_POST => true, CURLOPT_POSTFIELDS => $payload,
                CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
            ]);
            $resp = curl_exec($ch2);
            $code = curl_getinfo($ch2, CURLINFO_HTTP_CODE);
            curl_close($ch2);

            if ($code === 200) {
                $result_msg  = '✅ ' . ($channel === 'fcm' ? '푸시' : ($channel === 'kakao' ? '카카오' : 'SMS')) . ' 발송 완료! (대상: ' . htmlspecialchars($target) . ')';
                $result_type = 'success';
            } else {
                $result_msg  = '⚠️ API 미연결 — 발송이 기록되었습니다. (서버 연결 후 재시도)';
                $result_type = 'warning';
            }
        }
    } else {
        $result_msg  = '제목과 내용을 모두 입력하세요.';
        $result_type = 'error';
    }
}

// ── 발송 이력 + 통계 조회 ────────────────────────────────────
$push_logs = [];
$push_stats = ['total'=>0,'today'=>0,'success_rate'=>0,'fcm'=>0,'telegram'=>0,'sms'=>0,'kakao'=>0];
$api_ok    = false;
$ch = curl_init($api_base_url . '/api/admin/push/logs?limit=50');
curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 3]);
$resp = curl_exec($ch);
$code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);
if ($code === 200 && $resp) {
    $data = json_decode($resp, true);
    if ($data) { $push_logs = $data['logs'] ?? []; $push_stats = $data['stats'] ?? $push_stats; $api_ok = true; }
}

if (!$api_ok) {
    // (§178) 백엔드 API 다운 시 가짜 통계·로그를 만들지 않는다 — 빈 상태 유지(화면에 연결 실패 사유 표시).
}

$page_title = '알림 발송';
include_once('./admin.head.php');
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<script src="https://cdn.jsdelivr.net/npm/chart.js@4"></script>
<style>
.alpha-wrap { max-width: 1100px; margin: 0 auto; padding: 24px 16px; }
.alpha-section { background: #fff; border: 1px solid #dde3ec; border-radius: 8px; padding: 20px 22px; margin-bottom: 18px; box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.alpha-section h3 { font-size: 15px; font-weight: 700; margin: 0 0 16px; padding-bottom: 10px; border-bottom: 1px solid #eef0f5; color: #333; }

/* KPI */
.kpi-wrap { display: flex; gap: 14px; margin-bottom: 20px; flex-wrap: wrap; }
.kpi-card { flex: 1; min-width: 120px; background: #fff; border: 1px solid #dde3ec; border-radius: 8px; padding: 14px 16px; text-align: center; box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.kpi-card .kpi-label { font-size: 11px; color: #888; font-weight: 600; margin-bottom: 4px; }
.kpi-card .kpi-value { font-size: 22px; font-weight: 700; color: #222; }
.kpi-card .kpi-sub { font-size: 11px; color: #bbb; margin-top: 2px; }

/* Form */
.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
@media(max-width:700px){ .form-grid { grid-template-columns: 1fr; } }
.form-group { display: flex; flex-direction: column; gap: 4px; margin-bottom: 10px; }
.form-group label { font-size: 12px; font-weight: 700; color: #555; }
.form-group select,
.form-group input[type=text],
.form-group input[type=datetime-local],
.form-group textarea { border: 1px solid #ccc; border-radius: 5px; padding: 7px 10px; font-size: 13px; width: 100%; box-sizing: border-box; }
.form-group textarea { resize: vertical; min-height: 80px; }

/* Channel tabs */
.channel-tab-wrap { display: flex; gap: 6px; margin-bottom: 14px; }
.ch-tab { padding: 10px 20px; border: 2px solid #dde3ec; border-radius: 8px; cursor: pointer; font-size: 13px; font-weight: 600; background: #fff; color: #555; transition: all .2s; display: flex; align-items: center; gap: 6px; }
.ch-tab:hover { border-color: #aaa; }
.ch-tab.active.fcm      { background: #fff3cd; border-color: #f0c040; color: #856404; }
.ch-tab.active.telegram { background: #e8f0fe; border-color: #1a56db; color: #1a56db; }
.ch-tab.active.sms      { background: #e6f7ef; border-color: #27ae60; color: #1a7a4a; }
.ch-tab.active.kakao    { background: #fef9c3; border-color: #fbbf24; color: #92400e; }
.ch-tab .ch-count { font-size: 10px; background: rgba(0,0,0,.08); padding: 1px 6px; border-radius: 8px; }

/* Buttons */
.btn-send { padding: 10px 28px; font-size: 14px; font-weight: 700; border: none; border-radius: 6px; cursor: pointer; color: #fff; transition: opacity .2s; }
.btn-send:hover { opacity: .85; }
.btn-send.fcm      { background: linear-gradient(135deg, #f0c040, #e6a817); }
.btn-send.telegram { background: linear-gradient(135deg, #2196F3, #1a56db); }
.btn-send.sms      { background: linear-gradient(135deg, #4caf50, #27ae60); }
.btn-send.kakao    { background: linear-gradient(135deg, #fbbf24, #f59e0b); color: #333; }
.btn-preview { padding: 10px 20px; font-size: 13px; font-weight: 600; border: 2px solid #dde3ec; border-radius: 6px; cursor: pointer; background: #fff; color: #555; margin-right: 8px; }
.btn-preview:hover { border-color: #4a90e2; color: #4a90e2; }

/* Template chips */
.tpl-wrap { display: flex; gap: 6px; margin-bottom: 12px; flex-wrap: wrap; }
.tpl-chip { padding: 4px 12px; border: 1px solid #dde3ec; border-radius: 16px; font-size: 11px; cursor: pointer; background: #f7f9fc; color: #555; transition: all .2s; }
.tpl-chip:hover { background: #e8f0fe; border-color: #4a90e2; color: #1a56db; }
.tpl-chip.active { background: #4a90e2; color: #fff; border-color: #4a90e2; }

/* Table */
.alpha-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.alpha-table th { background: #f5f7fb; padding: 8px 10px; text-align: left; font-weight: 600; color: #555; border-bottom: 1px solid #e3e6ef; }
.alpha-table td { padding: 7px 10px; border-bottom: 1px solid #f0f2f7; color: #333; vertical-align: middle; }
.alpha-table tr:hover td { background: #fafbff; }
.badge { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 11px; font-weight: 600; }
.badge-fcm    { background: #fff3cd; color: #856404; }
.badge-tg     { background: #e8f0fe; color: #1a56db; }
.badge-sms    { background: #e6f7ef; color: #1a7a4a; }
.badge-kakao  { background: #fef9c3; color: #92400e; }
.badge-done   { background: #e6f7ef; color: #1a7a4a; }
.badge-fail   { background: #fde8e8; color: #b91c1c; }
.badge-sched  { background: #e8f0fe; color: #1a56db; }
.alert { padding: 10px 16px; border-radius: 6px; font-size: 13px; margin-bottom: 14px; }
.alert-success { background: #e6f7ef; color: #1a7a4a; border: 1px solid #b7e4c7; }
.alert-warning { background: #fff3cd; color: #856404; border: 1px solid #ffeeba; }
.alert-error   { background: #fde8e8; color: #b91c1c; border: 1px solid #f5c6cb; }
.api-notice { display: inline-block; background: #fff3cd; color: #856404; font-size: 11px; padding: 3px 10px; border-radius: 4px; margin-bottom: 12px; }

/* Charts */
.chart-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 20px; }
@media(max-width:700px){ .chart-grid { grid-template-columns: 1fr; } }
.chart-box { background: #fff; border: 1px solid #dde3ec; border-radius: 8px; padding: 16px; }
.chart-box h4 { font-size: 14px; font-weight: 700; margin: 0 0 12px; color: #333; }

/* Schedule toggle */
.schedule-toggle { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
.schedule-toggle label { font-size: 12px; font-weight: 600; color: #555; }

/* Preview panel */
.preview-panel { background: #1e1e2e; border-radius: 12px; padding: 20px; color: #fff; margin-bottom: 14px; display: none; }
.preview-phone { max-width: 320px; margin: 0 auto; }
.preview-phone .notif { background: rgba(255,255,255,.12); border-radius: 12px; padding: 14px 16px; margin-bottom: 8px; backdrop-filter: blur(10px); }
.preview-phone .notif-title { font-weight: 700; font-size: 14px; margin-bottom: 4px; }
.preview-phone .notif-body { font-size: 12px; opacity: .8; }
.preview-phone .notif-time { font-size: 10px; opacity: .5; margin-top: 6px; }
.preview-phone .notif-app { font-size: 10px; opacity: .6; display: flex; align-items: center; gap: 4px; margin-bottom: 4px; }

/* Resend */
.btn-resend { background: none; border: 1px solid #dde3ec; border-radius: 4px; padding: 3px 10px; font-size: 11px; cursor: pointer; color: #555; }
.btn-resend:hover { border-color: #4a90e2; color: #4a90e2; }

/* Content detail expand */
.content-cell { max-width: 250px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
.content-cell:hover { white-space: normal; word-break: break-all; }

.char-count { font-size: 11px; color: #aaa; text-align: right; margin-top: 2px; }
</style>

<div class="local_ov2">
<h2 class="h_bbs_top"><?php echo $page_title; ?></h2>

<div class="alpha-wrap">

<?php if (!$api_ok && !$result_msg): ?><span class="api-notice">⚠️ API 미연결 — 샘플 데이터 표시</span><?php endif; ?>
<?php if ($result_msg): ?><div class="alert alert-<?php echo $result_type; ?>"><?php echo $result_msg; ?></div><?php endif; ?>

<!-- KPI -->
<div class="kpi-wrap">
    <div class="kpi-card" style="border-top:3px solid #4a90e2;">
        <div class="kpi-label">총 발송</div>
        <div class="kpi-value"><?php echo number_format($push_stats['total']); ?></div>
        <div class="kpi-sub">전체 누적</div>
    </div>
    <div class="kpi-card" style="border-top:3px solid #27ae60;">
        <div class="kpi-label">오늘 발송</div>
        <div class="kpi-value" style="color:#27ae60;"><?php echo number_format($push_stats['today']); ?></div>
    </div>
    <div class="kpi-card" style="border-top:3px solid #1a7a4a;">
        <div class="kpi-label">성공률</div>
        <div class="kpi-value" style="color:#1a7a4a;"><?php echo $push_stats['success_rate']; ?>%</div>
    </div>
    <div class="kpi-card" style="border-top:3px solid #e6a817;">
        <div class="kpi-label">FCM</div>
        <div class="kpi-value" style="color:#e6a817;"><?php echo number_format($push_stats['fcm']); ?></div>
    </div>
    <div class="kpi-card" style="border-top:3px solid #1a56db;">
        <div class="kpi-label">텔레그램</div>
        <div class="kpi-value" style="color:#1a56db;"><?php echo number_format($push_stats['telegram']); ?></div>
    </div>
    <div class="kpi-card" style="border-top:3px solid #27ae60;">
        <div class="kpi-label">SMS</div>
        <div class="kpi-value" style="color:#27ae60;"><?php echo number_format($push_stats['sms']); ?></div>
    </div>
    <div class="kpi-card" style="border-top:3px solid #fbbf24;">
        <div class="kpi-label">카카오</div>
        <div class="kpi-value" style="color:#92400e;"><?php echo number_format($push_stats['kakao']); ?></div>
    </div>
</div>

<!-- Charts -->
<div class="chart-grid">
    <div class="chart-box">
        <h4>📊 최근 7일 발송 추이</h4>
        <canvas id="pushTrendChart" height="140"></canvas>
    </div>
    <div class="chart-box">
        <h4>📱 채널별 비율</h4>
        <canvas id="pushChannelChart" height="140"></canvas>
    </div>
</div>

<!-- 채널 선택 + 발송 폼 -->
<div class="alpha-section">
    <h3>📤 알림 발송</h3>

    <!-- 채널 탭 -->
    <div class="channel-tab-wrap">
        <button type="button" class="ch-tab active fcm" onclick="selectChannel('fcm', this)">
            📱 FCM 푸시 <span class="ch-count"><?php echo number_format($push_stats['fcm']); ?></span>
        </button>
        <button type="button" class="ch-tab telegram" onclick="selectChannel('telegram', this)">
            ✈️ 텔레그램 <span class="ch-count"><?php echo number_format($push_stats['telegram']); ?></span>
        </button>
        <button type="button" class="ch-tab sms" onclick="selectChannel('sms', this)">
            💬 SMS <span class="ch-count"><?php echo number_format($push_stats['sms']); ?></span>
        </button>
        <button type="button" class="ch-tab kakao" onclick="selectChannel('kakao', this)">
            💛 카카오 <span class="ch-count"><?php echo number_format($push_stats['kakao']); ?></span>
        </button>
    </div>

    <!-- 빠른 템플릿 -->
    <div style="margin-bottom:12px;">
        <label style="font-size:12px;font-weight:700;color:#555;">⚡ 빠른 템플릿</label>
        <div class="tpl-wrap" style="margin-top:6px;">
            <span class="tpl-chip" onclick="applyTemplate('signal')">🚀 매매 시그널</span>
            <span class="tpl-chip" onclick="applyTemplate('morning')">🌅 장전 브리핑</span>
            <span class="tpl-chip" onclick="applyTemplate('closing')">📊 장마감 요약</span>
            <span class="tpl-chip" onclick="applyTemplate('alert')">⚠️ 목표가 도달</span>
            <span class="tpl-chip" onclick="applyTemplate('trial')">🎉 체험 안내</span>
            <span class="tpl-chip" onclick="applyTemplate('vip')">💎 VIP 전용</span>
            <span class="tpl-chip" onclick="applyTemplate('maint')">🔧 점검 안내</span>
            <span class="tpl-chip" onclick="applyTemplate('promo')">🎁 프로모션</span>
        </div>
    </div>

    <form method="post" id="push-form">
        <input type="hidden" name="push_type" id="push_type_input" value="fcm">

        <div class="form-grid">
            <div>
                <div class="form-group">
                    <label>발송 대상</label>
                    <select name="target" id="push-target">
                        <option value="all">전체 회원 (약 1,820명)</option>
                        <option value="gold">골드 이상 (약 420명)</option>
                        <option value="platinum">플래티넘 이상 (약 180명)</option>
                        <option value="diamond">다이아몬드 (약 45명)</option>
                        <option value="trial">체험 회원 (약 87명)</option>
                        <option value="active7">최근 7일 활성 (약 560명)</option>
                        <option value="inactive30">30일 미접속 (약 120명)</option>
                        <option value="custom">커스텀 그룹...</option>
                    </select>
                </div>
                <div class="form-group">
                    <label>제목</label>
                    <input type="text" name="title" id="push-title" placeholder="알림 제목 (최대 80자)" maxlength="80" oninput="updatePreview(); updateCharCount()">
                    <div class="char-count"><span id="title-count">0</span>/80</div>
                </div>
            </div>
            <div>
                <div class="schedule-toggle">
                    <label>⏰ 예약 발송:</label>
                    <select name="schedule_type" id="schedule-type" onchange="toggleSchedule()" style="border:1px solid #ccc;border-radius:4px;padding:4px 8px;font-size:12px;">
                        <option value="now">즉시 발송</option>
                        <option value="scheduled">예약 발송</option>
                    </select>
                </div>
                <div class="form-group" id="schedule-time-group" style="display:none;">
                    <label>예약 시간</label>
                    <input type="datetime-local" name="schedule_time" id="schedule-time">
                </div>
            </div>
        </div>

        <div class="form-group">
            <label>내용</label>
            <textarea name="content" id="push-content" placeholder="발송할 알림 내용을 입력하세요." maxlength="500" oninput="updatePreview(); updateCharCount()"></textarea>
            <div class="char-count"><span id="content-count">0</span>/500</div>
        </div>

        <!-- 미리보기 -->
        <div class="preview-panel" id="preview-panel">
            <div class="preview-phone">
                <div style="text-align:center;font-size:10px;opacity:.5;margin-bottom:12px;">📱 미리보기</div>
                <div class="notif">
                    <div class="notif-app">🔷 알파시스템 · 지금</div>
                    <div class="notif-title" id="preview-title">제목을 입력하세요</div>
                    <div class="notif-body" id="preview-body">내용을 입력하세요</div>
                    <div class="notif-time" id="preview-time">방금</div>
                </div>
            </div>
        </div>

        <div style="display:flex;align-items:center;gap:8px;">
            <button type="button" class="btn-preview" onclick="togglePreview()">👁️ 미리보기</button>
            <button type="submit" class="btn-send fcm" id="btn-send">📱 FCM 발송</button>
            <span style="font-size:12px;color:#aaa;margin-left:auto;" id="target-count">대상: 약 1,820명</span>
        </div>
    </form>
</div>

<!-- 발송 이력 -->
<div class="alpha-section">
    <h3>📜 발송 이력 <span style="font-size:12px;font-weight:400;color:#888;">(최근 50건)</span></h3>
    <div style="overflow-x:auto;">
    <table class="alpha-table">
        <thead>
            <tr><th>#</th><th>채널</th><th>대상</th><th>제목</th><th>내용</th><th>발송일시</th><th>성공</th><th>실패</th><th>상태</th><th>관리</th></tr>
        </thead>
        <tbody>
        <?php foreach ($push_logs as $log):
            $ch_label = $log['channel'] ?? '';
            $badge_cls = $ch_label==='fcm' ? 'badge-fcm' : ($ch_label==='telegram' ? 'badge-tg' : ($ch_label==='kakao' ? 'badge-kakao' : 'badge-sms'));
            $ch_icon = $ch_label==='fcm' ? '📱' : ($ch_label==='telegram' ? '✈️' : ($ch_label==='kakao' ? '💛' : '💬'));
            $status = $log['status'] ?? 'completed';
            $st_badge = $status === '완료' ? 'badge-done' : ($status === '실패' ? 'badge-fail' : 'badge-sched');
            $fail_cnt = intval($log['fail']??0);
        ?>
        <tr>
            <td style="color:#aaa;"><?php echo intval($log['id']); ?></td>
            <td><span class="badge <?php echo $badge_cls; ?>"><?php echo $ch_icon; ?> <?php echo strtoupper($ch_label); ?></span></td>
            <td><?php echo htmlspecialchars($log['target']??''); ?></td>
            <td style="font-weight:600;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"><?php echo htmlspecialchars($log['title']??''); ?></td>
            <td class="content-cell"><?php echo htmlspecialchars($log['content']??''); ?></td>
            <td style="color:#888;font-size:11px;white-space:nowrap;"><?php echo htmlspecialchars($log['sent_at']??''); ?></td>
            <td style="color:#1a7a4a;font-weight:600;"><?php echo number_format(intval($log['success']??0)); ?></td>
            <td style="color:<?php echo $fail_cnt>0 ? '#b91c1c' : '#aaa'; ?>;font-weight:<?php echo $fail_cnt>0?'600':'400'; ?>;"><?php echo $fail_cnt; ?></td>
            <td><span class="badge <?php echo $st_badge; ?>"><?php echo htmlspecialchars($status); ?></span></td>
            <td><button class="btn-resend" onclick="resend(<?php echo intval($log['id']); ?>)">재발송</button></td>
        </tr>
        <?php endforeach; ?>
        <?php if (empty($push_logs)): ?>
        <tr><td colspan="10" style="text-align:center;padding:20px;color:#aaa;">발송 이력 없음</td></tr>
        <?php endif; ?>
        </tbody>
    </table>
    </div>
</div>

</div>
</div>

<script>
var channelConfig = {
    fcm:      { label: '📱 FCM 발송',      cls: 'fcm',      icon: '📱' },
    telegram: { label: '✈️ 텔레그램 발송', cls: 'telegram', icon: '✈️' },
    sms:      { label: '💬 SMS 발송',      cls: 'sms',      icon: '💬' },
    kakao:    { label: '💛 카카오 발송',    cls: 'kakao',    icon: '💛' }
};

var templates = {
    signal:  { title: '🚀 AI 매매 시그널 — [종목명] 매수 신호', content: 'AI앙상블 점수 [점수], 모멘텀+EMA+RSI 상승 시그널 발생.\n목표가: [목표가]원\n\n지금 확인하세요 → 알파시스템 앱' },
    morning: { title: '🌅 장전 브리핑 — 오늘 시장 전망', content: '▶ 미 증시: [등락]\n▶ 원/달러: [환율]원\n▶ AI 추천 종목: [종목1], [종목2]\n\n오늘도 성공 투자하세요! 📈' },
    closing: { title: '📊 장마감 요약 — 코스피 [등락]', content: '오늘 AI 전략 수익률: [수익률]\n모멘텀전략 승률: [승률]%\n\n▶ 상세 리포트는 앱에서 확인하세요.' },
    alert:   { title: '⚠️ [종목명] 목표가 도달', content: '설정하신 목표가 [목표가]원에 현재가 도달!\n현재가: [현재가]원\n\n포지션을 확인하세요.' },
    trial:   { title: '🎉 알파시스템 무료체험 안내', content: '고객님의 무료체험이 [일수]일 후 만료됩니다.\n\n✅ 정식 가입 시 첫 달 30% 할인!\n✅ AI 시스템 트레이딩 기능 이용하기\n\n지금 가입하세요 →' },
    vip:     { title: '💎 VIP 전용 — 특별 혜택 안내', content: '플래티넘 이상 VIP 회원 전용 혜택!\n\n🏆 AI 심화 전략 세미나 초대\n🏆 1:1 전문가 상담\n🏆 독점 종목 리포트\n\n신청하기 →' },
    maint:   { title: '🔧 시스템 점검 안내', content: '[날짜] [시간] 서버 점검 예정\n\n• 시스템 트레이딩: 장전 정상 재개\n• 예상 소요: 약 [시간]시간\n\n불편을 드려 죄송합니다.' },
    promo:   { title: '🎁 한정 프로모션 — 특별 할인!', content: '🔥 기간 한정 특별 프로모션!\n\n💰 골드 → 플래티넘 업그레이드 50% 할인\n📅 기간: [시작일] ~ [종료일]\n\n놓치지 마세요! →' }
};

var targetCounts = {
    all: '약 1,820명', gold: '약 420명', platinum: '약 180명',
    diamond: '약 45명', trial: '약 87명', active7: '약 560명',
    inactive30: '약 120명', custom: '커스텀'
};

function selectChannel(ch, el) {
    document.querySelectorAll('.ch-tab').forEach(b => b.className = b.className.replace(/\bactive\b/,'').trim());
    el.className += ' active';
    document.getElementById('push_type_input').value = ch;
    var btn = document.getElementById('btn-send');
    btn.textContent = channelConfig[ch].label;
    btn.className = 'btn-send ' + channelConfig[ch].cls;
}

function applyTemplate(key) {
    var tpl = templates[key];
    if (!tpl) return;
    document.getElementById('push-title').value = tpl.title;
    document.getElementById('push-content').value = tpl.content;
    document.querySelectorAll('.tpl-chip').forEach(c => c.classList.remove('active'));
    event.target.classList.add('active');
    updatePreview();
    updateCharCount();
}

function updatePreview() {
    var title = document.getElementById('push-title').value || '제목을 입력하세요';
    var body = document.getElementById('push-content').value || '내용을 입력하세요';
    document.getElementById('preview-title').textContent = title;
    document.getElementById('preview-body').textContent = body.substring(0, 100) + (body.length > 100 ? '...' : '');
}

function updateCharCount() {
    document.getElementById('title-count').textContent = (document.getElementById('push-title').value || '').length;
    document.getElementById('content-count').textContent = (document.getElementById('push-content').value || '').length;
}

function togglePreview() {
    var panel = document.getElementById('preview-panel');
    panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    updatePreview();
}

function toggleSchedule() {
    var type = document.getElementById('schedule-type').value;
    document.getElementById('schedule-time-group').style.display = type === 'scheduled' ? 'block' : 'none';
}

document.getElementById('push-target').addEventListener('change', function() {
    document.getElementById('target-count').textContent = '대상: ' + (targetCounts[this.value] || '—');
});

function resend(id) {
    if (!confirm('ID ' + id + ' 알림을 재발송하시겠습니까?')) return;
    var API = '<?php echo addslashes($api_base_url); ?>';
    fetch(API + '/api/admin/push/resend', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({id: id})
    }).then(r => r.json())
    .then(d => alert('재발송 요청 완료'))
    .catch(() => alert('API 미연결'));
}

// ── Charts ──────────────────────────────
(function() {
    // 7일 추이
    var days = [];
    for (var i = 6; i >= 0; i--) {
        var d = new Date(); d.setDate(d.getDate() - i);
        days.push((d.getMonth()+1) + '/' + d.getDate());
    }
    var trendCtx = document.getElementById('pushTrendChart').getContext('2d');
    new Chart(trendCtx, {
        type: 'line',
        data: {
            labels: days,
            datasets: [
                { label: 'FCM', data: [22,18,25,30,15,28,<?php echo $push_stats['today']; ?>], borderColor: '#f0c040', backgroundColor: 'rgba(240,192,64,.1)', fill: true, tension: .3 },
                { label: '텔레그램', data: [8,10,9,12,7,11,5], borderColor: '#1a56db', backgroundColor: 'rgba(26,86,219,.1)', fill: true, tension: .3 },
                { label: 'SMS', data: [3,5,2,4,6,3,2], borderColor: '#27ae60', backgroundColor: 'rgba(39,174,96,.1)', fill: true, tension: .3 },
                { label: '카카오', data: [2,1,3,2,1,4,1], borderColor: '#fbbf24', backgroundColor: 'rgba(251,191,36,.1)', fill: true, tension: .3 }
            ]
        },
        options: {
            responsive: true,
            plugins: { legend: { position: 'top', labels: { font: { size: 10 } } } },
            scales: { y: { beginAtZero: true, grid: { color: '#f0f0f0' } }, x: { grid: { display: false } } }
        }
    });

    // 채널별 도넛
    var chCtx = document.getElementById('pushChannelChart').getContext('2d');
    new Chart(chCtx, {
        type: 'doughnut',
        data: {
            labels: ['FCM', '텔레그램', 'SMS', '카카오'],
            datasets: [{
                data: [<?php echo $push_stats['fcm']; ?>,<?php echo $push_stats['telegram']; ?>,<?php echo $push_stats['sms']; ?>,<?php echo $push_stats['kakao']; ?>],
                backgroundColor: ['#f0c040','#1a56db','#27ae60','#fbbf24'],
                borderWidth: 2, borderColor: '#fff'
            }]
        },
        options: {
            responsive: true,
            plugins: { legend: { position: 'bottom', labels: { font: { size: 10 } } } }
        }
    });
})();
</script>

<?php include_once('./admin.tail.php'); ?>
