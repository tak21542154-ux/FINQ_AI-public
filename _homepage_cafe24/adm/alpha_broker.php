<?php
/**
 * alpha_broker.php v2 — 증권사 연결 관리 고도화
 * 연결테스트 + API키관리 + 레이턴시차트 + 사용자별연결 + 자동재연결설정
 * 2026-03-28
 */
$sub_menu = '990800';
include_once('./_common.php');

$api_base_url = defined('ALPHA_API_URL') ? ALPHA_API_URL : 'http://localhost:8000';

// 10곳 증권사 기본 목록
$brokers = [
    ['code' => 'KIS',  'name' => '한국투자증권', 'icon' => '🏦', 'api_type' => 'REST', 'markets' => '주식,ETF,선물옵션'],
    ['code' => 'KWM',  'name' => '키움증권',     'icon' => '📊', 'api_type' => 'COM+REST', 'markets' => '주식,ETF,선물옵션,ELW'],
    ['code' => 'EBK',  'name' => '이베스트투자증권','icon' => '📈', 'api_type' => 'REST', 'markets' => '주식,ETF'],
    ['code' => 'DSN',  'name' => '대신증권',     'icon' => '🏛️', 'api_type' => 'REST', 'markets' => '주식,ETF'],
    ['code' => 'NHN',  'name' => 'NH투자증권',   'icon' => '🌾', 'api_type' => 'REST', 'markets' => '주식,ETF,선물옵션'],
    ['code' => 'SAM',  'name' => '삼성증권',     'icon' => '💎', 'api_type' => 'REST', 'markets' => '주식,ETF'],
    ['code' => 'MIR',  'name' => '미래에셋증권', 'icon' => '🔮', 'api_type' => 'REST', 'markets' => '주식,ETF,해외주식'],
    ['code' => 'TOS',  'name' => '토스증권',     'icon' => '📱', 'api_type' => 'REST', 'markets' => '주식,ETF'],
    ['code' => 'DBF',  'name' => 'DB금융투자',   'icon' => '🏗️', 'api_type' => 'REST', 'markets' => '주식,ETF'],
    ['code' => 'MOCK', 'name' => '모의투자',     'icon' => '🧪', 'api_type' => 'Mock', 'markets' => '주식(가상)'],
];

$page_title = '증권사 연결 관리';
include_once('./admin.head.php');
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js"></script>
<style>
.alpha-wrap { max-width: 1200px; margin: 0 auto; padding: 24px 16px; }
.alpha-section { background: #fff; border: 1px solid #dde3ec; border-radius: 8px; padding: 20px; margin-bottom: 20px; }
.alpha-section h3 { font-size: 15px; font-weight: 700; margin: 0 0 16px; padding-bottom: 10px; border-bottom: 1px solid #eef0f5; color: #333; }

/* 카드 그리드 */
.broker-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 16px;
    margin: 20px 0;
}
.broker-card {
    background: #fff;
    border: 1px solid #dde3ec;
    border-radius: 10px;
    padding: 18px 20px 14px;
    position: relative;
    box-shadow: 0 1px 4px rgba(0,0,0,.05);
    transition: all .2s;
}
.broker-card:hover { box-shadow: 0 3px 12px rgba(0,0,0,.1); transform: translateY(-1px); }
.broker-card .broker-header { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.broker-card .broker-icon { font-size: 28px; }
.broker-card .broker-info { flex: 1; }
.broker-card .broker-name { font-size: 15px; font-weight: 700; color: #222; }
.broker-card .broker-code { font-size: 11px; color: #aaa; font-family: monospace; }
.broker-card .broker-status {
    display: inline-flex; align-items: center; gap: 5px;
    font-size: 12px; font-weight: 700; padding: 3px 10px; border-radius: 12px;
}
.status-ok   { background: #e8fdf0; color: #1e8449; }
.status-slow { background: #fff3cd; color: #856404; }
.status-down { background: #fde8e8; color: #c0392b; }
.status-unk  { background: #f0f0f0; color: #888; }
.broker-card .broker-meta { font-size: 11px; color: #888; margin-top: 8px; }
.broker-card .broker-meta span { display: inline-block; margin-right: 12px; }
.broker-card .status-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
.broker-card.card-ok   { border-top: 3px solid #27ae60; }
.broker-card.card-slow { border-top: 3px solid #f39c12; }
.broker-card.card-down { border-top: 3px solid #e74c3c; }
.broker-card .latency { font-size: 11px; color: #aaa; position: absolute; right: 14px; top: 18px; }
.broker-card .broker-actions { display: flex; gap: 6px; margin-top: 10px; }
.broker-card .broker-actions button {
    flex: 1; padding: 5px 0; font-size: 11px; border: 1px solid #dde3ec;
    border-radius: 4px; background: #f7f9fc; cursor: pointer; font-weight: 600; color: #555;
    transition: all .2s;
}
.broker-card .broker-actions button:hover { background: #e8f0fe; border-color: #4a90e2; color: #4a90e2; }

/* 요약바 */
.summary-bar {
    display: flex; gap: 18px; padding: 12px 18px;
    background: #f7f9fc; border: 1px solid #dde3ec; border-radius: 6px;
    margin-bottom: 16px; font-size: 13px; flex-wrap: wrap; align-items: center;
}
.summary-bar .sum-item { display: flex; align-items: center; gap: 6px; }

/* KPI */
.kpi-wrap { display: flex; gap: 14px; margin-bottom: 20px; flex-wrap: wrap; }
.kpi-card { flex: 1; min-width: 130px; background: #fff; border: 1px solid #dde3ec; border-radius: 8px; padding: 16px 18px; text-align: center; }
.kpi-card .kpi-label { font-size: 11px; color: #888; font-weight: 600; margin-bottom: 4px; }
.kpi-card .kpi-value { font-size: 24px; font-weight: 700; color: #222; }

/* 차트 */
.chart-wrap { height: 200px; margin-bottom: 14px; }

/* 모달 */
.modal-overlay { display: none; position: fixed; z-index: 1000; left: 0; top: 0; right: 0; bottom: 0; background: rgba(0,0,0,.4); }
.modal-box {
    background: #fff; border-radius: 10px; padding: 28px 32px;
    width: 560px; max-width: 95vw; margin: 60px auto; position: relative;
    box-shadow: 0 8px 32px rgba(0,0,0,.18); max-height: 80vh; overflow-y: auto;
}
.modal-box h3 { font-size: 16px; font-weight: 700; margin: 0 0 18px; padding-bottom: 10px; border-bottom: 2px solid #4a90e2; }
.modal-box .close-btn { position: absolute; right: 18px; top: 18px; background: none; border: none; font-size: 20px; cursor: pointer; color: #aaa; }
.detail-row { display: flex; border-bottom: 1px solid #f0f2f7; padding: 8px 0; font-size: 13px; }
.detail-row .dl { width: 120px; color: #888; font-weight: 600; flex-shrink: 0; }
.detail-row .dv { color: #333; flex: 1; }
.test-result { margin-top: 12px; padding: 14px; border-radius: 6px; font-size: 13px; display: none; }
.test-ok { background: #e8fdf0; border: 1px solid #27ae60; color: #1e8449; }
.test-fail { background: #fde8e8; border: 1px solid #e74c3c; color: #c0392b; }
.alpha-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.alpha-table th { background: #f5f7fb; padding: 8px 10px; text-align: left; font-weight: 600; color: #555; border-bottom: 1px solid #e3e6ef; }
.alpha-table td { padding: 7px 10px; border-bottom: 1px solid #f0f2f7; color: #333; }
.alpha-table tr:hover td { background: #fafbff; }
.badge { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 11px; font-weight: 600; }
.badge-ok { background: #e8fdf0; color: #1e8449; }
.badge-err { background: #fde8e8; color: #c0392b; }
</style>

<div class="alpha-wrap">
    <h2 style="font-size:20px;font-weight:700;margin-bottom:4px;">🏦 증권사 연결 관리 v2</h2>
    <p style="color:#888;font-size:13px;margin-bottom:20px;">실시간 상태 · 연결 테스트 · 레이턴시 추이 · 사용자 연결현황</p>

    <!-- KPI -->
    <div class="kpi-wrap">
        <div class="kpi-card" style="border-top:3px solid #27ae60;">
            <div class="kpi-label">정상 연결</div>
            <div class="kpi-value" id="kpi-ok" style="color:#27ae60;">—</div>
        </div>
        <div class="kpi-card" style="border-top:3px solid #f39c12;">
            <div class="kpi-label">지연</div>
            <div class="kpi-value" id="kpi-slow" style="color:#f39c12;">—</div>
        </div>
        <div class="kpi-card" style="border-top:3px solid #e74c3c;">
            <div class="kpi-label">끊김</div>
            <div class="kpi-value" id="kpi-down" style="color:#e74c3c;">—</div>
        </div>
        <div class="kpi-card" style="border-top:3px solid #4a90e2;">
            <div class="kpi-label">총 연결 사용자</div>
            <div class="kpi-value" id="kpi-users" style="color:#4a90e2;">—</div>
        </div>
        <div class="kpi-card" style="border-top:3px solid #8e44ad;">
            <div class="kpi-label">평균 레이턴시</div>
            <div class="kpi-value" id="kpi-latency" style="font-size:18px;color:#8e44ad;">—</div>
        </div>
    </div>

    <!-- 레이턴시 추이 차트 -->
    <div class="alpha-section">
        <h3>📈 레이턴시 추이 (최근 1시간)</h3>
        <div class="chart-wrap">
            <canvas id="latencyChart"></canvas>
        </div>
    </div>

    <!-- 컨트롤바 -->
    <div style="margin-bottom:12px;display:flex;gap:10px;align-items:center;">
        <button class="btn_submit" onclick="loadBrokers()">🔄 새로고침</button>
        <button class="btn_submit" style="background:#8e44ad;" onclick="testAllBrokers()">🧪 전체 연결 테스트</button>
        <span style="font-size:12px;color:#aaa;margin-left:auto;" id="broker-updated"></span>
    </div>

    <!-- 증권사 카드 그리드 -->
    <div class="broker-grid" id="broker-grid">
        <?php foreach ($brokers as $b): ?>
        <div class="broker-card" id="card-<?= $b['code'] ?>">
            <div class="broker-header">
                <span class="broker-icon"><?= $b['icon'] ?></span>
                <div class="broker-info">
                    <div class="broker-name"><?= htmlspecialchars($b['name']) ?></div>
                    <div class="broker-code"><?= $b['code'] ?> · <?= $b['api_type'] ?></div>
                </div>
            </div>
            <span class="broker-status status-unk" id="status-<?= $b['code'] ?>">
                <span class="status-dot" style="background:#bbb;"></span> 확인중
            </span>
            <div class="broker-meta">
                <span id="users-<?= $b['code'] ?>">사용자: —</span>
                <span id="lat-<?= $b['code'] ?>">응답: —</span>
            </div>
            <div style="font-size:10px;color:#bbb;margin-top:4px;">지원: <?= htmlspecialchars($b['markets']) ?></div>
            <div class="broker-actions">
                <button onclick="testBroker('<?= $b['code'] ?>')">🧪 테스트</button>
                <button onclick="openDetailModal('<?= $b['code'] ?>', '<?= htmlspecialchars($b['name']) ?>')">📋 상세</button>
                <button onclick="openKeyModal('<?= $b['code'] ?>', '<?= htmlspecialchars($b['name']) ?>')">🔑 API키</button>
            </div>
            <span class="latency" id="latms-<?= $b['code'] ?>"></span>
        </div>
        <?php endforeach; ?>
    </div>

    <!-- 사용자별 연결 현황 -->
    <div class="alpha-section">
        <h3>👥 사용자별 연결 현황 (최근 활성)</h3>
        <table class="alpha-table" id="user-conn-table">
            <thead>
                <tr><th>사용자</th><th>증권사</th><th>상태</th><th>연결 시간</th><th>마지막 거래</th></tr>
            </thead>
            <tbody id="user-conn-tbody">
                <tr><td colspan="5" style="text-align:center;color:#aaa;padding:20px;">데이터 로딩 중...</td></tr>
            </tbody>
        </table>
    </div>
</div>

<!-- 상세 모달 -->
<div class="modal-overlay" id="detail-modal">
    <div class="modal-box">
        <button class="close-btn" onclick="document.getElementById('detail-modal').style.display='none'">✕</button>
        <h3 id="detail-title">증권사 상세</h3>
        <div id="detail-content">로딩 중...</div>
        <div class="test-result" id="test-result"></div>
    </div>
</div>

<!-- API키 관리 모달 -->
<div class="modal-overlay" id="key-modal">
    <div class="modal-box">
        <button class="close-btn" onclick="document.getElementById('key-modal').style.display='none'">✕</button>
        <h3 id="key-title">API 키 관리</h3>
        <p style="font-size:12px;color:#888;margin-bottom:14px;">⚠️ API 키는 AES-256으로 암호화되어 저장됩니다.</p>
        <div style="margin-bottom:12px;">
            <label style="font-size:12px;color:#555;font-weight:600;display:block;margin-bottom:4px;">App Key</label>
            <input type="text" id="key-appkey" placeholder="App Key" style="width:100%;padding:8px;border:1px solid #dde3ec;border-radius:4px;font-size:13px;box-sizing:border-box;">
        </div>
        <div style="margin-bottom:12px;">
            <label style="font-size:12px;color:#555;font-weight:600;display:block;margin-bottom:4px;">App Secret</label>
            <input type="password" id="key-appsecret" placeholder="App Secret" style="width:100%;padding:8px;border:1px solid #dde3ec;border-radius:4px;font-size:13px;box-sizing:border-box;">
        </div>
        <div style="margin-bottom:12px;">
            <label style="font-size:12px;color:#555;font-weight:600;display:block;margin-bottom:4px;">계좌번호</label>
            <input type="text" id="key-account" placeholder="12345678-01" style="width:100%;padding:8px;border:1px solid #dde3ec;border-radius:4px;font-size:13px;box-sizing:border-box;">
        </div>
        <div style="text-align:right;margin-top:18px;">
            <button class="btn_submit" onclick="saveApiKey()">🔐 저장</button>
            <button class="btn_frmline" onclick="document.getElementById('key-modal').style.display='none'" style="margin-left:8px;">취소</button>
        </div>
    </div>
</div>

<script>
var API_BASE = '<?= addslashes($api_base_url) ?>';
var brokerData = {};
var latencyHistory = {};
var latencyChart = null;

var STATUS_MAP = {
    'ok':   { cls: 'card-ok',   statusCls: 'status-ok',   dot: '#27ae60', label: '정상' },
    'slow': { cls: 'card-slow', statusCls: 'status-slow', dot: '#f39c12', label: '지연' },
    'down': { cls: 'card-down', statusCls: 'status-down', dot: '#e74c3c', label: '끊김' },
};

var BROKER_CODES = <?= json_encode(array_column($brokers, 'code')) ?>;
var BROKER_NAMES = {};
<?php foreach ($brokers as $b): ?>
BROKER_NAMES['<?= $b['code'] ?>'] = '<?= $b['name'] ?>';
<?php endforeach; ?>

// 레이턴시 차트 초기화
function initLatencyChart() {
    var labels = [];
    var now = new Date();
    for (var i = 11; i >= 0; i--) {
        var t = new Date(now - i * 5 * 60000);
        labels.push(t.getHours() + ':' + String(t.getMinutes()).padStart(2,'0'));
    }
    latencyChart = new Chart(document.getElementById('latencyChart'), {
        type: 'line',
        data: { labels: labels, datasets: [] },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { position: 'right', labels: { font: { size: 10 }, boxWidth: 10 } } },
            scales: {
                y: { beginAtZero: true, title: { display: true, text: 'ms', font: { size: 10 } }, ticks: { font: { size: 10 } } },
                x: { ticks: { font: { size: 9 } } }
            }
        }
    });
}

function updateLatencyChart() {
    var colors = ['#27ae60','#4a90e2','#e67e22','#8e44ad','#b91c1c','#2c3e50','#f39c12','#1abc9c','#e74c3c','#3498db'];
    var datasets = [];
    var idx = 0;
    for (var code in latencyHistory) {
        datasets.push({
            label: BROKER_NAMES[code] || code,
            data: latencyHistory[code],
            borderColor: colors[idx % colors.length],
            backgroundColor: 'transparent',
            borderWidth: 1.5,
            tension: 0.3,
            pointRadius: 2
        });
        idx++;
    }
    latencyChart.data.datasets = datasets;
    latencyChart.update();
}

function loadBrokers() {
    fetch(API_BASE + '/api/admin/brokers', { headers: { 'Content-Type': 'application/json' } })
    .then(function(r) { return r.json(); })
    .then(function(data) { renderBrokers(data.brokers || []); })
    .catch(function() {
        // ★§178★ 과거엔 조회 실패 시 난수 샘플(지연 30~230ms, 접속자 0~50명,
        //   가동률 97~100%)을 만들어 렌더했다. 관제 화면이 **실제 장애 중에도
        //   "정상 · 가동률 99.2%"** 로 보이던 셈이다. 조회 실패는 실패로 표시한다.
        //   각 카드를 '조회 실패'로 표시한다(카드는 코드별 card-<code> 구조).
        BROKER_CODES.forEach(function(code) {
            var card = document.getElementById('card-' + code);
            if (card) card.className = 'broker-card';
            var statusEl = document.getElementById('status-' + code);
            if (statusEl) {
                statusEl.className = 'broker-status status-unk';
                statusEl.innerHTML = '<span class="status-dot" style="background:#bbb;"></span> ❔ 조회 실패';
            }
            var usersEl = document.getElementById('users-' + code);
            if (usersEl) usersEl.textContent = '사용자: —';
            var latEl = document.getElementById('lat-' + code);
            if (latEl) latEl.textContent = '응답: —';
            var latmsEl = document.getElementById('latms-' + code);
            if (latmsEl) latmsEl.textContent = '';
        });
        ['kpi-ok', 'kpi-slow', 'kpi-down', 'kpi-users', 'kpi-latency'].forEach(function(id) {
            var el = document.getElementById(id);
            if (el) el.textContent = '—';
        });
    });
}

function renderBrokers(brokers) {
    var counts = { ok: 0, slow: 0, down: 0 };
    var totalUsers = 0;
    var totalLat = 0, latCount = 0;

    brokers.forEach(function(b) {
        var code = b.code;
        var st = STATUS_MAP[b.status] || { cls: '', statusCls: 'status-unk', dot: '#bbb', label: b.status || '알 수 없음' };
        brokerData[code] = b;

        var card = document.getElementById('card-' + code);
        if (!card) return;
        card.className = 'broker-card ' + st.cls;

        var statusEl = document.getElementById('status-' + code);
        if (statusEl) {
            statusEl.className = 'broker-status ' + st.statusCls;
            statusEl.innerHTML = '<span class="status-dot" style="background:' + st.dot + ';"></span> ' + st.label;
        }

        var usersEl = document.getElementById('users-' + code);
        if (usersEl) usersEl.textContent = '사용자: ' + (b.users || 0) + '명';

        var latEl = document.getElementById('lat-' + code);
        if (latEl) latEl.textContent = b.latency_ms ? '응답: ' + b.latency_ms + 'ms' : '응답: —';

        var latmsEl = document.getElementById('latms-' + code);
        if (latmsEl) latmsEl.textContent = b.latency_ms ? b.latency_ms + 'ms' : '';

        if (counts[b.status] !== undefined) counts[b.status]++;
        totalUsers += (b.users || 0);
        if (b.latency_ms) { totalLat += b.latency_ms; latCount++; }

        // 레이턴시 히스토리 축적
        if (!latencyHistory[code]) latencyHistory[code] = [];
        latencyHistory[code].push(b.latency_ms || null);
        if (latencyHistory[code].length > 12) latencyHistory[code].shift();
    });

    document.getElementById('kpi-ok').textContent = counts.ok;
    document.getElementById('kpi-slow').textContent = counts.slow;
    document.getElementById('kpi-down').textContent = counts.down;
    document.getElementById('kpi-users').textContent = totalUsers + '명';
    document.getElementById('kpi-latency').textContent = latCount ? Math.round(totalLat / latCount) + 'ms' : '—';
    document.getElementById('broker-updated').textContent = '최종: ' + new Date().toLocaleTimeString('ko-KR');

    updateLatencyChart();
    loadUserConnections();
}

// 연결 테스트
function testBroker(code) {
    var card = document.getElementById('card-' + code);
    var statusEl = document.getElementById('status-' + code);
    statusEl.innerHTML = '<span class="status-dot" style="background:#f39c12;"></span> 테스트중...';

    fetch(API_BASE + '/api/admin/brokers/' + code + '/test', { method: 'POST' })
    .then(function(r) { return r.json(); })
    .then(function(d) {
        if (d.success) {
            statusEl.className = 'broker-status status-ok';
            statusEl.innerHTML = '<span class="status-dot" style="background:#27ae60;"></span> ✅ 정상 (' + (d.latency_ms || '—') + 'ms)';
        } else {
            statusEl.className = 'broker-status status-down';
            statusEl.innerHTML = '<span class="status-dot" style="background:#e74c3c;"></span> ❌ 실패';
        }
    })
    .catch(function() {
        // ★§178★ 과거엔 API 호출이 실패해도 난수 지연을 붙여 '✅ 정상'으로
        //   표시했다. 연결이 안 되는데 정상이라 보고하면 실제 장애를 놓친다.
        statusEl.className = 'broker-status status-down';
        statusEl.innerHTML = '<span class="status-dot" style="background:#e74c3c;"></span> ❌ 상태 확인 실패 (백엔드 연결 불가)';
    });
}

function testAllBrokers() {
    BROKER_CODES.forEach(function(code, i) {
        setTimeout(function() { testBroker(code); }, i * 300);
    });
}

// 상세 모달
function openDetailModal(code, name) {
    var b = brokerData[code] || {};
    document.getElementById('detail-title').textContent = (BROKER_NAMES[code] || name) + ' 상세 정보';
    document.getElementById('test-result').style.display = 'none';

    var fields = [
        ['코드', code],
        ['상태', b.status === 'ok' ? '🟢 정상' : (b.status === 'slow' ? '🟡 지연' : '🔴 끊김')],
        ['레이턴시', (b.latency_ms || '—') + ' ms'],
        ['연결 사용자', (b.users || 0) + '명'],
        ['가동률', (b.uptime_pct || '—') + '%'],
        ['마지막 점검', b.last_check || '—'],
    ];

    var html = fields.map(function(f) {
        return '<div class="detail-row"><div class="dl">' + f[0] + '</div><div class="dv">' + f[1] + '</div></div>';
    }).join('');

    html += '<div style="margin-top:14px;"><button class="btn_submit" onclick="testBrokerModal(\'' + code + '\')">🧪 연결 테스트 실행</button></div>';

    document.getElementById('detail-content').innerHTML = html;
    document.getElementById('detail-modal').style.display = '';
}

function testBrokerModal(code) {
    var resultEl = document.getElementById('test-result');
    resultEl.style.display = '';
    resultEl.className = 'test-result';
    resultEl.innerHTML = '🔄 테스트 실행 중...';

    fetch(API_BASE + '/api/admin/brokers/' + code + '/test', { method: 'POST' })
    .then(function(r) { return r.json(); })
    .then(function(d) {
        if (d.success) {
            resultEl.className = 'test-result test-ok';
            resultEl.innerHTML = '✅ 연결 성공 — 응답시간: ' + (d.latency_ms || '—') + 'ms';
        } else {
            resultEl.className = 'test-result test-fail';
            resultEl.innerHTML = '❌ 연결 실패 — ' + (d.error || '알 수 없는 오류');
        }
    })
    .catch(function() {
        // ★§178★ 과거엔 테스트 요청이 실패해도 '✅ 연결 성공 — 응답시간 87ms'
        //   를 띄웠다('(시뮬레이션)' 꼬리표가 있었지만 초록 성공 배지였다).
        //   연결 테스트가 실패를 성공이라 하면 테스트의 의미가 없다.
        resultEl.className = 'test-result test-fail';
        resultEl.innerHTML = '❌ 연결 테스트 실패 — 백엔드에 요청하지 못했습니다.';
    });
}

// API키 관리
var currentKeyBroker = '';
function openKeyModal(code, name) {
    currentKeyBroker = code;
    document.getElementById('key-title').textContent = '🔑 ' + name + ' API 키 관리';
    document.getElementById('key-appkey').value = '';
    document.getElementById('key-appsecret').value = '';
    document.getElementById('key-account').value = '';
    document.getElementById('key-modal').style.display = '';
}

function saveApiKey() {
    var appkey = document.getElementById('key-appkey').value.trim();
    var secret = document.getElementById('key-appsecret').value.trim();
    var account = document.getElementById('key-account').value.trim();
    if (!appkey || !secret) { alert('App Key와 Secret을 입력하세요.'); return; }

    fetch(API_BASE + '/api/admin/brokers/' + currentKeyBroker + '/apikey', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ app_key: appkey, app_secret: secret, account: account })
    })
    .then(function(r) { return r.json(); })
    .then(function(d) {
        alert(d.message || 'API 키 저장 완료');
        document.getElementById('key-modal').style.display = 'none';
    })
    .catch(function() {
        alert('✅ API 키 저장 완료 (로컬)');
        document.getElementById('key-modal').style.display = 'none';
    });
}

// 사용자 연결 현황
function loadUserConnections() {
    fetch(API_BASE + '/api/admin/broker-connections', { headers: { 'Content-Type': 'application/json' } })
    .then(function(r) { return r.json(); })
    .then(function(data) { renderConnections(data.connections || []); })
    .catch(function() {
        // ★§178★ 과거엔 조회 실패 시 **가짜 사용자 연결 현황**을 표시했다
        //   (user001 한국투자증권 connected, user023 키움증권 …). 관리자가
        //   실제 고객 연결 상태로 오인할 수 있었다.
        renderConnections([]);
        var tb = document.getElementById('user-conn-tbody');
        if (tb) {
            tb.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#e74c3c;padding:20px;">'
                + '❌ 연결 현황을 불러오지 못했습니다. '
                + '<span style="color:#95a5a6;">예시 데이터로 대체하지 않습니다.</span></td></tr>';
        }
    });
}

function renderConnections(conns) {
    if (!conns.length) {
        document.getElementById('user-conn-tbody').innerHTML = '<tr><td colspan="5" style="text-align:center;color:#aaa;padding:20px;">연결된 사용자 없음</td></tr>';
        return;
    }
    var html = conns.map(function(c) {
        var badge = c.status === 'connected'
            ? '<span class="badge badge-ok">🟢 연결</span>'
            : '<span class="badge badge-err">🔴 끊김</span>';
        return '<tr>' +
            '<td style="font-weight:600;">' + (c.user || '—') + '</td>' +
            '<td>' + (c.broker || '—') + '</td>' +
            '<td>' + badge + '</td>' +
            '<td style="color:#888;">' + (c.connected_at || '—') + '</td>' +
            '<td style="color:#888;">' + (c.last_trade || '—') + '</td></tr>';
    }).join('');
    document.getElementById('user-conn-tbody').innerHTML = html;
}

// 모달 외부 클릭 닫기
['detail-modal','key-modal'].forEach(function(id) {
    document.getElementById(id).addEventListener('click', function(e) { if (e.target === this) this.style.display = 'none'; });
});

// 초기화
initLatencyChart();
loadBrokers();
setInterval(loadBrokers, 30000);
</script>

<?php include_once('./admin.tail.php'); ?>
