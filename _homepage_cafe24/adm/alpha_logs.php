<?php
$sub_menu = '991400';
include_once('./_common.php');

$api_base_url = defined('ALPHA_API_URL') ? ALPHA_API_URL : 'http://localhost:8000';

$page_title = '활동 로그';
include_once('./admin.head.php');
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<script src="https://cdn.jsdelivr.net/npm/chart.js@4"></script>
<style>
.alpha-wrap { max-width: 1260px; margin: 0 auto; padding: 24px 16px; }
.alpha-toolbar {
    display: flex; align-items: center; gap: 10px; margin-bottom: 14px;
    padding: 10px 14px; background: #f7f9fc; border: 1px solid #dde3ec; border-radius: 6px; flex-wrap: wrap;
}
.alpha-section { background: #fff; border: 1px solid #dde3ec; border-radius: 8px; padding: 20px; margin-bottom: 20px; }
.alpha-section h3 { font-size: 15px; font-weight: 700; margin: 0 0 16px; padding-bottom: 10px; border-bottom: 1px solid #eef0f5; color: #333; }
.alpha-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.alpha-table th { background: #f5f7fb; padding: 8px 10px; text-align: left; font-weight: 600; color: #555; border-bottom: 1px solid #e3e6ef; cursor: pointer; user-select: none; }
.alpha-table th:hover { background: #eef1f8; }
.alpha-table td { padding: 7px 10px; border-bottom: 1px solid #f0f2f7; color: #333; font-family: 'Consolas', 'Courier New', monospace; font-size: 11px; }
.alpha-table tr:hover td { background: #fafbff; }
.badge { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 10px; font-weight: 700; }
.badge-info    { background: #e8f0fe; color: #1a56db; }
.badge-warn    { background: #fff3cd; color: #856404; }
.badge-error   { background: #fde8e8; color: #b91c1c; }
.badge-success { background: #e6f7ef; color: #1a7a4a; }
.badge-login   { background: #f3e8fd; color: #6b21a8; }
.badge-trade   { background: #fef3c7; color: #92400e; }
.badge-system  { background: #e0f2fe; color: #0369a1; }
.badge-api     { background: #fce7f3; color: #be185d; }
.kpi-wrap { display: flex; gap: 14px; margin-bottom: 20px; flex-wrap: wrap; }
.kpi-card { flex: 1; min-width: 120px; background: #fff; border: 1px solid #dde3ec; border-radius: 8px; padding: 14px 16px; text-align: center; box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.kpi-card .kpi-label { font-size: 11px; color: #888; font-weight: 600; margin-bottom: 4px; }
.kpi-card .kpi-value { font-size: 20px; font-weight: 700; color: #222; }
.kpi-card .kpi-sub { font-size: 11px; color: #bbb; margin-top: 2px; }
.filter-group { display: flex; align-items: center; gap: 6px; font-size: 12px; }
.filter-group select, .filter-group input { border: 1px solid #dde3ec; border-radius: 4px; padding: 4px 8px; font-size: 12px; }
.pagination { display: flex; justify-content: center; gap: 4px; margin-top: 14px; }
.pagination button { border: 1px solid #dde3ec; background: #fff; border-radius: 4px; padding: 4px 10px; font-size: 12px; cursor: pointer; }
.pagination button.active { background: #4a90e2; color: #fff; border-color: #4a90e2; }
.log-detail { max-width: 400px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.log-detail:hover { white-space: normal; word-break: break-all; }
.chart-grid { display: grid; grid-template-columns: 2fr 1fr; gap: 20px; margin-bottom: 20px; }
@media(max-width:768px){ .chart-grid { grid-template-columns: 1fr; } }
.chart-box { background: #fff; border: 1px solid #dde3ec; border-radius: 8px; padding: 16px; }
.chart-box h4 { font-size: 14px; font-weight: 700; margin: 0 0 12px; color: #333; }
.btn-csv { background: #27ae60; color: #fff; border: none; border-radius: 4px; padding: 6px 14px; font-size: 12px; cursor: pointer; font-weight: 600; }
.btn-csv:hover { background: #1e8449; }
.btn-clear { background: #e74c3c; color: #fff; border: none; border-radius: 4px; padding: 6px 14px; font-size: 12px; cursor: pointer; font-weight: 600; }
.btn-clear:hover { background: #c0392b; }
.severity-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 4px; vertical-align: middle; }
.dot-info  { background: #1a56db; }
.dot-warn  { background: #f39c12; }
.dot-error { background: #e74c3c; }
.dot-login { background: #6b21a8; }
.dot-trade { background: #92400e; }
.dot-system { background: #0369a1; }
.dot-api   { background: #be185d; }
.live-indicator { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: #27ae60; }
.live-dot { width: 8px; height: 8px; background: #27ae60; border-radius: 50%; animation: pulse 1.5s infinite; }
@keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.4; } }

/* Log detail modal */
.modal-overlay { display: none; position: fixed; z-index: 1000; left: 0; top: 0; right: 0; bottom: 0; background: rgba(0,0,0,.4); }
.modal-box { background: #fff; border-radius: 10px; padding: 28px 32px; width: 640px; max-width: 95vw; margin: 60px auto; position: relative; box-shadow: 0 8px 32px rgba(0,0,0,.18); max-height: 80vh; overflow-y: auto; }
.modal-close { position: absolute; top: 12px; right: 16px; background: none; border: none; font-size: 22px; cursor: pointer; color: #aaa; }
</style>

<div class="alpha-wrap">
    <h2 style="font-size:20px;font-weight:700;margin-bottom:4px;">📜 활동 로그</h2>
    <p style="color:#888;font-size:13px;margin-bottom:20px;">시스템 감사 로그 · 로그인/거래/오류/API 추적 · 실시간 모니터링</p>

    <!-- KPI -->
    <div class="kpi-wrap" id="log-kpi">
        <div class="kpi-card" style="border-top:3px solid #4a90e2;">
            <div class="kpi-label">오늘 전체</div>
            <div class="kpi-value" id="kpi-total">—</div>
            <div class="kpi-sub" id="kpi-rate">—/분</div>
        </div>
        <div class="kpi-card" style="border-top:3px solid #6b21a8;">
            <div class="kpi-label">로그인</div>
            <div class="kpi-value" id="kpi-login" style="color:#6b21a8;">—</div>
            <div class="kpi-sub">성공/실패</div>
        </div>
        <div class="kpi-card" style="border-top:3px solid #92400e;">
            <div class="kpi-label">거래</div>
            <div class="kpi-value" id="kpi-trade" style="color:#92400e;">—</div>
            <div class="kpi-sub">매수/매도/체결</div>
        </div>
        <div class="kpi-card" style="border-top:3px solid #0369a1;">
            <div class="kpi-label">시스템</div>
            <div class="kpi-value" id="kpi-system" style="color:#0369a1;">—</div>
            <div class="kpi-sub">설정변경/크론</div>
        </div>
        <div class="kpi-card" style="border-top:3px solid #be185d;">
            <div class="kpi-label">API 호출</div>
            <div class="kpi-value" id="kpi-api" style="color:#be185d;">—</div>
            <div class="kpi-sub">성공률</div>
        </div>
        <div class="kpi-card" style="border-top:3px solid #f39c12;">
            <div class="kpi-label">경고</div>
            <div class="kpi-value" id="kpi-warn" style="color:#f39c12;">—</div>
        </div>
        <div class="kpi-card" style="border-top:3px solid #e74c3c;">
            <div class="kpi-label">오류</div>
            <div class="kpi-value" id="kpi-error" style="color:#e74c3c;">—</div>
            <div class="kpi-sub" id="kpi-error-trend"></div>
        </div>
    </div>

    <!-- Charts -->
    <div class="chart-grid">
        <div class="chart-box">
            <h4>📊 시간별 로그 추이 (24시간)</h4>
            <canvas id="logTimelineChart" height="140"></canvas>
        </div>
        <div class="chart-box">
            <h4>🎯 유형별 분포</h4>
            <canvas id="logTypeChart" height="140"></canvas>
        </div>
    </div>

    <!-- Toolbar -->
    <div class="alpha-toolbar">
        <button class="btn_submit" onclick="loadLogs()">🔄 새로고침</button>
        <button class="btn-csv" onclick="exportLogCSV()">📥 CSV</button>
        <button class="btn-clear" onclick="clearOldLogs()">🗑 30일 이전 삭제</button>
        <div class="filter-group">
            <label>날짜:</label><input type="date" id="log-date" onchange="loadLogs()">
            <label>유형:</label>
            <select id="log-level" onchange="filterLogs()">
                <option value="">전체</option>
                <option value="login">로그인</option>
                <option value="trade">거래</option>
                <option value="info">정보</option>
                <option value="warn">경고</option>
                <option value="error">오류</option>
                <option value="system">시스템</option>
                <option value="api">API</option>
            </select>
            <label>검색:</label>
            <input type="text" id="log-search" placeholder="사용자/IP/내용" oninput="filterLogs()" style="width:140px;">
            <label>심각도:</label>
            <select id="log-severity" onchange="filterLogs()">
                <option value="">전체</option>
                <option value="critical">🔴 치명적</option>
                <option value="high">🟠 높음</option>
                <option value="medium">🟡 보통</option>
                <option value="low">🟢 낮음</option>
            </select>
        </div>
        <div class="live-indicator" style="margin-left:auto;">
            <span class="live-dot"></span>
            <span>LIVE</span>
            <span id="log-updated" style="color:#aaa;margin-left:4px;"></span>
        </div>
    </div>

    <!-- 로그 테이블 -->
    <div class="alpha-section">
        <h3>📋 로그 목록 <span style="font-size:12px;font-weight:400;color:#888;" id="log-count"></span></h3>
        <div style="overflow-x:auto;">
            <table class="alpha-table">
                <thead>
                    <tr>
                        <th style="width:30px;"></th>
                        <th style="width:150px;" onclick="sortLogs('time')">시간 ⇅</th>
                        <th style="width:70px;" onclick="sortLogs('level')">유형 ⇅</th>
                        <th style="width:60px;">심각도</th>
                        <th style="width:100px;" onclick="sortLogs('user')">사용자 ⇅</th>
                        <th style="width:120px;">IP / 위치</th>
                        <th>내용</th>
                        <th style="width:70px;">응답시간</th>
                        <th style="width:40px;"></th>
                    </tr>
                </thead>
                <tbody id="log-tbody">
                    <tr><td colspan="9" style="text-align:center;padding:30px;color:#aaa;">데이터 로딩 중...</td></tr>
                </tbody>
            </table>
        </div>
        <div class="pagination" id="log-pagination"></div>
    </div>
</div>

<!-- 로그 상세 모달 -->
<div class="modal-overlay" id="logDetailModal">
    <div class="modal-box">
        <button class="modal-close" onclick="closeModal('logDetailModal')">&times;</button>
        <h3 style="margin:0 0 16px;font-size:16px;font-weight:700;">📋 로그 상세</h3>
        <div id="log-detail-body" style="font-size:13px;line-height:1.8;"></div>
    </div>
</div>

<script>
var API = '<?php echo addslashes($api_base_url); ?>';
var allLogs = [], filteredLogs = [];
var logPage = 1, logPageSize = 50;
var logSortKey = 'time', logSortAsc = false;
var timelineChart = null, typeChart = null;
var autoRefreshInterval = null;

function loadLogs() {
    fetch(API + '/api/admin/logs?limit=1000', { headers: { 'Content-Type': 'application/json' } })
    .then(r => r.json())
    .then(data => { allLogs = data.logs || []; filterLogs(); })
    .catch(() => {
        // ★§178 정직 원칙★ 과거엔 조회 실패 시 **가짜 로그 500건**을 만들어
        //   진짜 시스템 로그처럼 표시했다:
        //     · 가짜 회원 아이디(hong123·kim2024·park99 …)와 IP(192.168.x.x), 지역
        //     · 가짜 **체결 기록**("삼성전자(005930) 매수 10주 @75,400 체결",
        //       "손절 트리거 — 셀트리온 전량 매도")
        //     · 가짜 보안 이벤트("비정상 위치 로그인 시도 차단", severity=critical)
        //     · 가짜 스택트레이스와 request_id 까지
        //   관리자가 이걸 실제 보안·거래 로그로 믿으면 진짜 사고를 놓치고,
        //   있지도 않은 사고를 대응하게 된다. 조회 실패는 실패로 표시한다.
        allLogs = [];
        filteredLogs = [];
        var tb = document.getElementById('log-tbody');
        if (tb) {
            tb.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:30px;color:#e74c3c;">'
                + '❌ 로그를 불러오지 못했습니다.<br>'
                + '<span style="color:#95a5a6;font-size:13px;">백엔드 연결을 확인하세요. 예시 로그로 대체하지 않습니다.</span>'
                + '</td></tr>';
        }
    });
}

function filterLogs() {
    var levelF = document.getElementById('log-level').value;
    var searchF = (document.getElementById('log-search').value || '').toLowerCase();
    var sevF = document.getElementById('log-severity').value;

    filteredLogs = allLogs.filter(function(l) {
        if (levelF && l.level !== levelF) return false;
        if (sevF && l.severity !== sevF) return false;
        if (searchF) {
            var haystack = ((l.user||'') + ' ' + (l.message||'') + ' ' + (l.ip||'')).toLowerCase();
            if (haystack.indexOf(searchF) === -1) return false;
        }
        return true;
    });

    // KPI 계산
    var counts = { login:0, trade:0, warn:0, error:0, system:0, api:0, info:0 };
    var apiSuccess = 0, apiTotal = 0;
    filteredLogs.forEach(function(l) {
        if (counts[l.level] !== undefined) counts[l.level]++;
        if (l.level === 'api') { apiTotal++; if (l.severity !== 'critical' && l.severity !== 'high') apiSuccess++; }
    });

    document.getElementById('kpi-total').textContent = filteredLogs.length.toLocaleString();
    document.getElementById('kpi-rate').textContent = (filteredLogs.length > 0 ? Math.round(filteredLogs.length / 24 / 60) : 0) + '/분';
    document.getElementById('kpi-login').textContent = counts.login;
    document.getElementById('kpi-trade').textContent = counts.trade;
    document.getElementById('kpi-system').textContent = counts.system;
    document.getElementById('kpi-api').textContent = counts.api;
    document.getElementById('kpi-warn').textContent = counts.warn;
    document.getElementById('kpi-error').textContent = counts.error;
    document.getElementById('kpi-error-trend').textContent = counts.error > 10 ? '⚠️ 주의' : '✅ 정상';
    document.getElementById('kpi-error-trend').style.color = counts.error > 10 ? '#e74c3c' : '#27ae60';
    document.getElementById('log-updated').textContent = new Date().toLocaleTimeString('ko-KR');
    document.getElementById('log-count').textContent = '(' + filteredLogs.length + '건)';

    logPage = 1;
    renderLogs();
    renderCharts();
}

function renderLogs() {
    var start = (logPage - 1) * logPageSize;
    var page = filteredLogs.slice(start, start + logPageSize);

    var badgeMap = {
        login: '<span class="badge badge-login">로그인</span>',
        trade: '<span class="badge badge-trade">거래</span>',
        info: '<span class="badge badge-info">정보</span>',
        warn: '<span class="badge badge-warn">경고</span>',
        error: '<span class="badge badge-error">오류</span>',
        success: '<span class="badge badge-success">성공</span>',
        system: '<span class="badge badge-system">시스템</span>',
        api: '<span class="badge badge-api">API</span>'
    };
    var dotMap = { login:'dot-login', trade:'dot-trade', info:'dot-info', warn:'dot-warn', error:'dot-error', system:'dot-system', api:'dot-api' };
    var sevEmoji = { critical:'🔴', high:'🟠', medium:'🟡', low:'🟢' };

    if (!page.length) {
        document.getElementById('log-tbody').innerHTML = '<tr><td colspan="9" style="text-align:center;padding:30px;color:#aaa;">로그가 없습니다.</td></tr>';
        document.getElementById('log-pagination').innerHTML = '';
        return;
    }

    var html = page.map(function(l, idx) {
        var rowStyle = l.level === 'error' ? 'background:#fff8f8;' : (l.level === 'warn' ? 'background:#fffef5;' : '');
        var respColor = (l.response_ms || 0) > 1000 ? '#e74c3c' : ((l.response_ms || 0) > 300 ? '#f39c12' : '#27ae60');

        return '<tr style="' + rowStyle + '" onclick="showLogDetail(' + (start + idx) + ')" style="cursor:pointer;">' +
            '<td><span class="severity-dot ' + (dotMap[l.level] || 'dot-info') + '"></span></td>' +
            '<td style="font-size:11px;">' + (l.time || '') + '</td>' +
            '<td>' + (badgeMap[l.level] || l.level) + '</td>' +
            '<td style="text-align:center;">' + (sevEmoji[l.severity] || '⚪') + '</td>' +
            '<td>' + (l.user || '—') + '</td>' +
            '<td style="font-size:11px;"><span style="color:#555;">' + (l.ip || '') + '</span>' +
                (l.location ? '<br><span style="color:#aaa;font-size:10px;">' + l.location + '</span>' : '') + '</td>' +
            '<td class="log-detail">' + (l.message || '') + '</td>' +
            '<td style="text-align:right;color:' + respColor + ';font-weight:600;">' + (l.response_ms ? l.response_ms + 'ms' : '—') + '</td>' +
            '<td>' + (l.stack_trace ? '<span title="스택 트레이스 있음" style="cursor:pointer;">🔍</span>' : '') + '</td>' +
        '</tr>';
    }).join('');
    document.getElementById('log-tbody').innerHTML = html;

    var totalPages = Math.ceil(filteredLogs.length / logPageSize);
    var pHtml = '';
    var startPage = Math.max(1, logPage - 3);
    var endPage = Math.min(totalPages, logPage + 3);

    if (startPage > 1) pHtml += '<button onclick="goLogPage(1)">1</button><span style="padding:0 4px;">...</span>';
    for (var p = startPage; p <= endPage; p++) {
        pHtml += '<button class="' + (p === logPage ? 'active' : '') + '" onclick="goLogPage(' + p + ')">' + p + '</button>';
    }
    if (endPage < totalPages) pHtml += '<span style="padding:0 4px;">...</span><button onclick="goLogPage(' + totalPages + ')">' + totalPages + '</button>';
    document.getElementById('log-pagination').innerHTML = pHtml;
}

function goLogPage(p) { logPage = p; renderLogs(); }

function sortLogs(key) {
    if (logSortKey === key) logSortAsc = !logSortAsc;
    else { logSortKey = key; logSortAsc = key !== 'time'; }

    filteredLogs.sort(function(a, b) {
        var va = a[key] || '';
        var vb = b[key] || '';
        if (key === 'time') { va = a.timestamp || 0; vb = b.timestamp || 0; }
        if (typeof va === 'number') return logSortAsc ? va - vb : vb - va;
        return logSortAsc ? String(va).localeCompare(String(vb)) : String(vb).localeCompare(String(va));
    });
    logPage = 1;
    renderLogs();
}

// ── 차트 ──────────────────────────────
function renderCharts() {
    // 시간별 추이
    if (timelineChart) timelineChart.destroy();
    var ctx1 = document.getElementById('logTimelineChart').getContext('2d');

    var hourBuckets = {};
    for (var h = 0; h < 24; h++) hourBuckets[h] = {login:0,trade:0,error:0,warn:0,info:0,system:0,api:0};

    allLogs.forEach(function(l) {
        if (l.timestamp) {
            var hour = new Date(l.timestamp).getHours();
            if (hourBuckets[hour] && hourBuckets[hour][l.level] !== undefined) hourBuckets[hour][l.level]++;
        }
    });

    var hours = Object.keys(hourBuckets).map(h => h + ':00');
    var datasets = [
        {label:'거래', data:Object.values(hourBuckets).map(b=>b.trade), backgroundColor:'rgba(146,64,14,.7)', stack:'s'},
        {label:'로그인', data:Object.values(hourBuckets).map(b=>b.login), backgroundColor:'rgba(107,33,168,.7)', stack:'s'},
        {label:'API', data:Object.values(hourBuckets).map(b=>b.api), backgroundColor:'rgba(190,24,93,.7)', stack:'s'},
        {label:'오류', data:Object.values(hourBuckets).map(b=>b.error), backgroundColor:'rgba(231,76,60,.9)', stack:'s'},
        {label:'경고', data:Object.values(hourBuckets).map(b=>b.warn), backgroundColor:'rgba(243,156,18,.7)', stack:'s'},
    ];

    timelineChart = new Chart(ctx1, {
        type: 'bar',
        data: { labels: hours, datasets: datasets },
        options: {
            responsive: true, plugins: { legend: { position: 'top', labels: { font: { size: 10 } } } },
            scales: { x: { grid: { display: false } }, y: { stacked: true, grid: { color: '#f0f0f0' } } }
        }
    });

    // 유형별 도넛
    if (typeChart) typeChart.destroy();
    var ctx2 = document.getElementById('logTypeChart').getContext('2d');

    var typeCounts = {};
    filteredLogs.forEach(function(l) { typeCounts[l.level] = (typeCounts[l.level] || 0) + 1; });

    var typeLabels = Object.keys(typeCounts);
    var typeData = Object.values(typeCounts);
    var typeColors = {
        login:'#6b21a8', trade:'#92400e', info:'#1a56db', warn:'#f39c12',
        error:'#e74c3c', system:'#0369a1', api:'#be185d', success:'#27ae60'
    };

    typeChart = new Chart(ctx2, {
        type: 'doughnut',
        data: {
            labels: typeLabels.map(l => l.toUpperCase()),
            datasets: [{
                data: typeData,
                backgroundColor: typeLabels.map(l => typeColors[l] || '#95a5a6'),
                borderWidth: 2, borderColor: '#fff'
            }]
        },
        options: {
            responsive: true,
            plugins: { legend: { position: 'bottom', labels: { font: { size: 10 } } } }
        }
    });
}

// ── 상세 모달 ──────────────────────────────
function showLogDetail(idx) {
    var l = filteredLogs[idx];
    if (!l) return;

    var html = '<table style="width:100%;font-size:13px;border-collapse:collapse;">' +
        '<tr><td style="padding:6px 0;color:#888;width:100px;">시간</td><td>' + (l.time||'') + '</td></tr>' +
        '<tr><td style="padding:6px 0;color:#888;">유형</td><td>' + (l.level||'').toUpperCase() + '</td></tr>' +
        '<tr><td style="padding:6px 0;color:#888;">심각도</td><td>' + (l.severity||'') + '</td></tr>' +
        '<tr><td style="padding:6px 0;color:#888;">사용자</td><td>' + (l.user||'—') + '</td></tr>' +
        '<tr><td style="padding:6px 0;color:#888;">IP</td><td>' + (l.ip||'') + ' (' + (l.location||'') + ')</td></tr>' +
        '<tr><td style="padding:6px 0;color:#888;">내용</td><td style="word-break:break-all;">' + (l.message||'') + '</td></tr>' +
        '<tr><td style="padding:6px 0;color:#888;">응답시간</td><td>' + (l.response_ms ? l.response_ms + 'ms' : '—') + '</td></tr>' +
        '<tr><td style="padding:6px 0;color:#888;">Request ID</td><td style="font-family:monospace;font-size:11px;">' + (l.request_id||'—') + '</td></tr>' +
        '<tr><td style="padding:6px 0;color:#888;">User Agent</td><td style="font-size:11px;">' + (l.user_agent||'—') + '</td></tr>' +
        '</table>';

    if (l.stack_trace) {
        html += '<div style="margin-top:14px;padding-top:14px;border-top:1px solid #eee;">' +
            '<h4 style="margin:0 0 8px;font-size:14px;color:#e74c3c;">🐛 Stack Trace</h4>' +
            '<pre style="background:#1e1e1e;color:#d4d4d4;padding:12px;border-radius:6px;font-size:11px;overflow-x:auto;white-space:pre-wrap;">' + l.stack_trace + '</pre>' +
            '</div>';
    }

    document.getElementById('log-detail-body').innerHTML = html;
    document.getElementById('logDetailModal').style.display = 'block';
}

function closeModal(id) { document.getElementById(id).style.display = 'none'; }

// ── CSV 내보내기 ──────────────────────────────
function exportLogCSV() {
    var rows = [['시간','유형','심각도','사용자','IP','위치','내용','응답시간(ms)']];
    filteredLogs.forEach(function(l) {
        rows.push([l.time||'', l.level||'', l.severity||'', l.user||'', l.ip||'', l.location||'', '"' + (l.message||'').replace(/"/g,'""') + '"', l.response_ms||'']);
    });
    var csv = '\uFEFF' + rows.map(r => r.join(',')).join('\n');
    var blob = new Blob([csv], {type:'text/csv;charset=utf-8;'});
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'alpha_logs_' + new Date().toISOString().slice(0,10) + '.csv';
    a.click();
}

function clearOldLogs() {
    if (!confirm('30일 이전 로그를 삭제하시겠습니까?')) return;
    fetch(API + '/api/admin/logs/cleanup', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({days:30}) })
    .then(r => r.json())
    .then(d => { alert('삭제 완료: ' + (d.deleted || 0) + '건'); loadLogs(); })
    .catch(() => { alert('API 미연결 — 서버에서 직접 정리하세요.'); });
}

// ── 자동 갱신 (30초) ──────────────────────────────
autoRefreshInterval = setInterval(function() {
    loadLogs();
}, 30000);

// ── 초기 로드 ──────────────────────────────
loadLogs();
</script>

<?php include_once('./admin.tail.php'); ?>
