<?php
/**
 * alpha_ai.php v2 — AI 분석 리포트 고도화
 * 모델설정 + 시그널이력차트 + 포트폴리오시뮬 + 에이전트상태 + 알림설정
 * 2026-03-28
 */
$sub_menu = '992400';
include_once('./_common.php');

$api_base_url = defined('ALPHA_API_URL') ? ALPHA_API_URL : 'http://localhost:8000';

// API 호출 헬퍼
function alpha_api_get($url, $timeout = 3) {
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => $timeout]);
    $resp = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return ($code === 200 && $resp) ? json_decode($resp, true) : null;
}

$api_ok       = false;
$signals      = [];
$multi_result = [];
$briefing     = ['pre' => '', 'post' => ''];
$signal_history = [];
$agent_status = [];
$model_config = [];

$data = alpha_api_get("{$api_base_url}/api/admin/ai-report");
if ($data) {
    $signals      = $data['signals']      ?? [];
    $multi_result = $data['multi_agent']  ?? [];
    $briefing     = $data['briefing']     ?? ['pre' => '', 'post' => ''];
    $signal_history = $data['signal_history'] ?? [];
    $agent_status = $data['agent_status'] ?? [];
    $model_config = $data['model_config'] ?? [];
    $api_ok       = true;
}

// ★§178 정직 원칙 — 샘플 폴백 제거됨★
//   과거엔 API 미연결 시 아래를 표시했다("샘플 데이터 표시 중" 라벨은 있었으나
//   화면 본문은 실데이터와 동일한 형태였다):
//     · 가짜 AI 시그널 — '삼성전자 score 92 강력매수', 'SK하이닉스 88 매수'
//     · 가짜 멀티에이전트 의견 — "저PBR + 반도체 사이클 반등 → **목표가 9만원**",
//       "규제 리스크 + 광고 둔화 → **비중 축소 권고**" (투자자문 표현)
//     · 가짜 브리핑 — 나스닥 +0.4%, 원/달러 1,340원 같은 시장 지표와
//       ★"금일 알파시스템 승률: 4/5 (80%)"★ 라는 **자사 성과 주장**
//     · 가짜 에이전트 가동률(성공률 94~99%, 일일 호출수) · 가짜 비용
//   자사 승률·목표가는 캡처 한 장이면 그대로 마케팅 수치가 된다.
//   연동 전에는 **빈 상태 + 사유**만 보여준다.
if (!$api_ok) {
    $signals = [];
    $multi_result = [];
    $briefing = ['pre' => '', 'post' => ''];
    $signal_history = ['labels' => [], 'datasets' => []];
    $agent_status = [];
    $model_config = [];
}

$page_title = 'AI 분석 리포트';
include_once('./admin.head.php');
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js"></script>
<style>
.alpha-wrap { max-width: 1200px; margin: 0 auto; padding: 24px 16px; }
.alpha-section { background: #fff; border: 1px solid #dde3ec; border-radius: 8px; padding: 20px; margin-bottom: 20px; }
.alpha-section h3 { font-size: 15px; font-weight: 700; margin: 0 0 16px; padding-bottom: 10px; border-bottom: 1px solid #eef0f5; color: #333; }
.alpha-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.alpha-table th { background: #f5f7fb; padding: 10px 12px; text-align: left; font-weight: 600; color: #555; border-bottom: 1px solid #e3e6ef; }
.alpha-table td { padding: 9px 12px; border-bottom: 1px solid #f0f2f7; color: #333; vertical-align: middle; }
.alpha-table tr:hover td { background: #fafbff; }
.badge { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 11px; font-weight: 600; }
.badge-buy   { background: #ffe8e8; color: #b91c1c; }
.badge-strong{ background: #ffd6d6; color: #7f1d1d; }
.badge-hold  { background: #f3f4f6; color: #6b7280; }
.badge-watch { background: #fff3cd; color: #856404; }
.badge-active { background: #e6f7ef; color: #1a7a4a; }
.badge-idle  { background: #f3f4f6; color: #6b7280; }
.score-bar-wrap { background: #e8f0fe; border-radius: 8px; height: 6px; width: 80px; display: inline-block; vertical-align: middle; }
.score-bar-fill { background: #1a56db; height: 6px; border-radius: 8px; }
.api-notice { display: inline-block; background: #fff3cd; color: #856404; font-size: 11px; padding: 3px 10px; border-radius: 4px; margin-bottom: 12px; }
.briefing-box { background: #f8faff; border: 1px solid #dde3ec; border-radius: 6px; padding: 16px; font-size: 13px; line-height: 1.8; white-space: pre-wrap; color: #333; }
.confidence-num { font-weight: 700; color: #1a56db; }
.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.grid-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 16px; }
@media(max-width:768px){ .grid-2, .grid-3 { grid-template-columns: 1fr; } }
.kpi-wrap { display: flex; gap: 14px; margin-bottom: 20px; flex-wrap: wrap; }
.kpi-card { flex: 1; min-width: 130px; background: #fff; border: 1px solid #dde3ec; border-radius: 8px; padding: 16px 18px; text-align: center; }
.kpi-card .kpi-label { font-size: 11px; color: #888; font-weight: 600; margin-bottom: 4px; }
.kpi-card .kpi-value { font-size: 24px; font-weight: 700; color: #222; }
.kpi-card .kpi-sub { font-size: 11px; color: #bbb; margin-top: 2px; }
.chart-wrap { height: 220px; margin-bottom: 14px; }
.score-delta { font-size: 11px; font-weight: 600; margin-left: 4px; }
.score-up { color: #b91c1c; }
.score-down { color: #1a56db; }
.config-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
@media(max-width:600px){ .config-grid { grid-template-columns: 1fr; } }
.config-item { display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; background: #f8faff; border: 1px solid #eef0f5; border-radius: 6px; font-size: 13px; }
.config-item .ci-label { color: #666; font-weight: 600; }
.config-item .ci-value { color: #222; font-weight: 700; }
.agent-card { background: #f8faff; border: 1px solid #dde3ec; border-radius: 8px; padding: 14px 16px; }
.agent-card .ac-name { font-weight: 700; font-size: 14px; margin-bottom: 6px; }
.agent-card .ac-stat { font-size: 12px; color: #888; margin-bottom: 3px; }
.cpu-bar { background: #e8f0fe; height: 4px; border-radius: 4px; width: 100%; margin-top: 6px; }
.cpu-fill { height: 4px; border-radius: 4px; background: #4a90e2; }
.toggle-switch { position: relative; display: inline-block; width: 44px; height: 24px; }
.toggle-switch input { opacity: 0; width: 0; height: 0; }
.toggle-slider { position: absolute; cursor: pointer; top: 0; left: 0; right: 0; bottom: 0; background: #ccc; border-radius: 24px; transition: .3s; }
.toggle-slider:before { position: absolute; content: ""; height: 18px; width: 18px; left: 3px; bottom: 3px; background: white; border-radius: 50%; transition: .3s; }
input:checked + .toggle-slider { background: #27ae60; }
input:checked + .toggle-slider:before { transform: translateX(20px); }
</style>

<div class="alpha-wrap">
    <h2 style="font-size:20px;font-weight:700;margin-bottom:4px;">🤖 AI 분석 리포트 v2</h2>
    <p style="color:#888;font-size:13px;margin-bottom:20px;">6시그널 앙상블 · 멀티에이전트 · 시그널추이 · 모델설정 · 에이전트현황</p>

    <?php if (!$api_ok): ?>
    <span class="api-notice">⚠️ API 미연결 — 표시할 실데이터가 없습니다 (샘플로 대체하지 않음)</span>
    <?php endif; ?>

    <!-- KPI -->
    <div class="kpi-wrap">
        <div class="kpi-card" style="border-top:3px solid #b91c1c;">
            <div class="kpi-label">강력매수 종목</div>
            <div class="kpi-value" style="color:#b91c1c;"><?= count(array_filter($signals, function($s){return $s['signal']==='강력매수';})) ?></div>
        </div>
        <div class="kpi-card" style="border-top:3px solid #4a90e2;">
            <div class="kpi-label">활성 에이전트</div>
            <div class="kpi-value" style="color:#4a90e2;"><?= count(array_filter($agent_status, function($a){return ($a['status']??'')!=='idle';})) ?>/<?= count($agent_status) ?></div>
        </div>
        <div class="kpi-card" style="border-top:3px solid #27ae60;">
            <div class="kpi-label">평균 신뢰도</div>
            <div class="kpi-value" style="color:#27ae60;"><?= $multi_result ? round(array_sum(array_column($multi_result,'confidence'))/count($multi_result),1) : 0 ?>%</div>
        </div>
        <div class="kpi-card" style="border-top:3px solid #e67e22;">
            <div class="kpi-label">일일 API 비용</div>
            <div class="kpi-value" style="font-size:18px;">$<?= number_format($model_config['daily_cost'] ?? 0, 2) ?></div>
            <div class="kpi-sub">월 $<?= number_format($model_config['monthly_cost'] ?? 0, 2) ?></div>
        </div>
    </div>

    <!-- 6시그널 앙상블 추천종목 -->
    <div class="alpha-section">
        <h3>📊 6시그널 앙상블 추천종목</h3>
        <table class="alpha-table">
            <thead>
                <tr>
                    <th>코드</th><th>종목명</th><th>앙상블 스코어</th><th>변화</th><th>시그널</th><th>전략</th><th>등락률</th>
                </tr>
            </thead>
            <tbody>
            <?php foreach ($signals as $s):
                $score = (int)$s['score'];
                $prev  = (int)($s['prev_score'] ?? $score);
                $delta = $score - $prev;
                $signal = $s['signal'];
                $badge_cls = $signal === '강력매수' ? 'badge-strong' : ($signal === '매수' ? 'badge-buy' : ($signal === '중립' ? 'badge-hold' : 'badge-watch'));
                $change = $s['change'];
                $change_color = (strpos($change, '+') === 0) ? '#b91c1c' : ((strpos($change, '-') === 0) ? '#1a56db' : '#333');
            ?>
            <tr>
                <td><?= htmlspecialchars($s['code']) ?></td>
                <td style="font-weight:600;"><?= htmlspecialchars($s['name']) ?></td>
                <td>
                    <span style="font-weight:700;margin-right:6px;"><?= $score ?></span>
                    <div class="score-bar-wrap"><div class="score-bar-fill" style="width:<?= $score ?>%"></div></div>
                </td>
                <td>
                    <?php if ($delta > 0): ?>
                    <span class="score-delta score-up">▲<?= $delta ?></span>
                    <?php elseif ($delta < 0): ?>
                    <span class="score-delta score-down">▼<?= abs($delta) ?></span>
                    <?php else: ?>
                    <span class="score-delta" style="color:#aaa;">→</span>
                    <?php endif; ?>
                </td>
                <td><span class="badge <?= $badge_cls ?>"><?= htmlspecialchars($signal) ?></span></td>
                <td><?= htmlspecialchars($s['strategy']) ?></td>
                <td style="color:<?= $change_color ?>;font-weight:600;"><?= htmlspecialchars($change) ?></td>
            </tr>
            <?php endforeach; ?>
            </tbody>
        </table>
    </div>

    <!-- 7일 시그널 추이 차트 -->
    <div class="alpha-section">
        <h3>📈 7일 시그널 스코어 추이</h3>
        <div class="chart-wrap">
            <canvas id="signalChart"></canvas>
        </div>
    </div>

    <!-- 멀티에이전트 심층분석 -->
    <div class="alpha-section">
        <h3>🧠 멀티에이전트 심층분석</h3>
        <table class="alpha-table">
            <thead>
                <tr>
                    <th>에이전트</th><th>상태</th><th>분석 대상</th><th>의견</th><th>신뢰도</th>
                </tr>
            </thead>
            <tbody>
            <?php foreach ($multi_result as $m):
                $st = $m['status'] ?? 'active';
                $st_badge = $st === 'active' ? 'badge-active' : 'badge-idle';
            ?>
            <tr>
                <td style="font-weight:600;white-space:nowrap;"><?= htmlspecialchars($m['agent']) ?></td>
                <td><span class="badge <?= $st_badge ?>"><?= $st === 'active' ? '🟢 활성' : '⏸️ 대기' ?></span></td>
                <td><?= htmlspecialchars($m['target']) ?></td>
                <td><?= htmlspecialchars($m['opinion']) ?></td>
                <td>
                    <span class="confidence-num"><?= (int)$m['confidence'] ?>%</span>
                    <div class="score-bar-wrap"><div class="score-bar-fill" style="width:<?= (int)$m['confidence'] ?>%"></div></div>
                </td>
            </tr>
            <?php endforeach; ?>
            </tbody>
        </table>
    </div>

    <!-- 에이전트 실시간 현황 -->
    <div class="alpha-section">
        <h3>🖥️ AI 에이전트 현황</h3>
        <div class="grid-3">
        <?php foreach ($agent_status as $ag):
            $is_active = ($ag['status'] ?? '') !== 'idle';
            $border_color = $is_active ? '#27ae60' : '#dde3ec';
        ?>
        <div class="agent-card" style="border-left:3px solid <?= $border_color ?>;">
            <div class="ac-name">
                <?= $is_active ? '🟢' : '⏸️' ?>
                <?= htmlspecialchars($ag['name']) ?> 에이전트
            </div>
            <div class="ac-stat">마지막 실행: <?= htmlspecialchars($ag['last_run'] ?? '—') ?></div>
            <div class="ac-stat">성공률: <strong><?= $ag['success_rate'] ?? 0 ?>%</strong></div>
            <div class="ac-stat">일일 호출: <strong><?= number_format($ag['daily_calls'] ?? 0) ?>회</strong></div>
            <div class="cpu-bar"><div class="cpu-fill" style="width:<?= min(100, $ag['cpu'] ?? 0) ?>%;background:<?= ($ag['cpu'] ?? 0) > 50 ? '#e67e22' : '#4a90e2' ?>;"></div></div>
            <div style="font-size:10px;color:#aaa;margin-top:2px;">CPU <?= $ag['cpu'] ?? 0 ?>%</div>
        </div>
        <?php endforeach; ?>
        </div>
    </div>

    <!-- 브리핑 -->
    <div class="grid-2">
        <div class="alpha-section">
            <h3>🌅 장전 브리핑</h3>
            <div class="briefing-box"><?= htmlspecialchars($briefing['pre']) ?></div>
        </div>
        <div class="alpha-section">
            <h3>🌆 장마감 요약</h3>
            <div class="briefing-box"><?= htmlspecialchars($briefing['post']) ?></div>
        </div>
    </div>

    <!-- AI 모델 설정 -->
    <div class="alpha-section">
        <h3>⚙️ AI 모델 설정</h3>
        <div class="config-grid">
            <div class="config-item">
                <span class="ci-label">주 모델</span>
                <span class="ci-value"><?= htmlspecialchars($model_config['primary_model'] ?? 'Claude Sonnet 4') ?></span>
            </div>
            <div class="config-item">
                <span class="ci-label">백업 모델</span>
                <span class="ci-value"><?= htmlspecialchars($model_config['fallback_model'] ?? 'GPT-4o mini') ?></span>
            </div>
            <div class="config-item">
                <span class="ci-label">시그널 임계값</span>
                <span class="ci-value"><?= $model_config['signal_threshold'] ?? 70 ?>점 이상</span>
            </div>
            <div class="config-item">
                <span class="ci-label">최대 포지션</span>
                <span class="ci-value"><?= $model_config['max_positions'] ?? 10 ?>종목</span>
            </div>
            <div class="config-item">
                <span class="ci-label">리스크 레벨</span>
                <span class="ci-value"><?php
                    $risk = $model_config['risk_level'] ?? 'balanced';
                    echo $risk === 'conservative' ? '🛡️ 보수적' : ($risk === 'aggressive' ? '🔥 공격적' : '⚖️ 균형');
                ?></span>
            </div>
            <div class="config-item">
                <span class="ci-label">시스템 트레이딩 연동</span>
                <span class="ci-value">
                    <label class="toggle-switch">
                        <input type="checkbox" <?= !empty($model_config['auto_trade']) ? 'checked' : '' ?> onchange="toggleAutoTrade(this.checked)">
                        <span class="toggle-slider"></span>
                    </label>
                </span>
            </div>
            <div class="config-item">
                <span class="ci-label">장전 브리핑 시간</span>
                <span class="ci-value"><?= htmlspecialchars($model_config['briefing_time_pre'] ?? '08:55') ?></span>
            </div>
            <div class="config-item">
                <span class="ci-label">장마감 요약 시간</span>
                <span class="ci-value"><?= htmlspecialchars($model_config['briefing_time_post'] ?? '15:35') ?></span>
            </div>
        </div>
    </div>
</div>

<script>
// 7일 시그널 차트
var historyData = <?= json_encode($signal_history) ?>;
var colors = ['#b91c1c','#4a90e2','#27ae60','#e67e22','#8e44ad','#2c3e50'];

var datasets = (historyData.datasets || []).map(function(ds, i) {
    return {
        label: ds.name,
        data: ds.scores,
        borderColor: colors[i % colors.length],
        backgroundColor: 'transparent',
        tension: 0.3,
        borderWidth: 2,
        pointRadius: 3,
        pointHoverRadius: 5
    };
});

new Chart(document.getElementById('signalChart'), {
    type: 'line',
    data: {
        labels: historyData.labels || [],
        datasets: datasets
    },
    options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: { position: 'top', labels: { font: { size: 11 }, boxWidth: 12 } }
        },
        scales: {
            y: { min: 50, max: 100, ticks: { font: { size: 10 } } },
            x: { ticks: { font: { size: 10 } } }
        }
    }
});

// 시스템 트레이딩 토글
function toggleAutoTrade(enabled) {
    var API_BASE = '<?= addslashes($api_base_url) ?>';
    fetch(API_BASE + '/api/admin/ai-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ auto_trade: enabled })
    }).catch(function() {
        // 서버 미연결 시 무시
    });
}
</script>

<?php include_once('./admin.tail.php'); ?>
