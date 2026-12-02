<?php
$sub_menu = '992300';
include_once('./_common.php');

$api_base_url = defined('ALPHA_API_URL') ? ALPHA_API_URL : 'http://localhost:8000';

$page_title = '종목 관리';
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
.alpha-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.alpha-table th { background: #f5f7fb; padding: 10px 12px; text-align: left; font-weight: 600; color: #555; border-bottom: 1px solid #e3e6ef; cursor: pointer; user-select: none; }
.alpha-table th:hover { background: #eef1f8; }
.alpha-table td { padding: 9px 12px; border-bottom: 1px solid #f0f2f7; color: #333; vertical-align: middle; }
.alpha-table tr:hover td { background: #fafbff; }
.kpi-wrap { display: flex; gap: 14px; margin-bottom: 20px; flex-wrap: wrap; }
.kpi-card { flex: 1; min-width: 140px; background: #fff; border: 1px solid #dde3ec; border-radius: 8px; padding: 16px 18px; text-align: center; box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.kpi-card .kpi-label { font-size: 11px; color: #888; font-weight: 600; margin-bottom: 4px; letter-spacing: .03em; }
.kpi-card .kpi-value { font-size: 24px; font-weight: 700; color: #222; }
.kpi-card .kpi-sub { font-size: 11px; color: #bbb; margin-top: 2px; }
.badge { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 11px; font-weight: 600; }
.badge-watch  { background: #e8f0fe; color: #1a56db; }
.badge-alert  { background: #fff3cd; color: #856404; }
.badge-hit    { background: #fde8e8; color: #b91c1c; }
.badge-active { background: #e6f7ef; color: #1a7a4a; }
.badge-off    { background: #f3f4f6; color: #6b7280; }
.pos { color: #b91c1c; font-weight: 600; }
.neg { color: #1a56db; font-weight: 600; }
.bar-wrap { display: inline-block; width: 80px; height: 8px; background: #eee; border-radius: 4px; vertical-align: middle; overflow: hidden; }
.bar-fill { height: 100%; border-radius: 4px; }
.bar-fill-blue { background: #4a90e2; }
.bar-fill-green { background: #27ae60; }
.bar-fill-orange { background: #e6a817; }
.chart-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 20px; }
@media(max-width:768px){ .chart-grid { grid-template-columns: 1fr; } }
.chart-box { background: #fff; border: 1px solid #dde3ec; border-radius: 8px; padding: 16px; }
.chart-box h4 { font-size: 14px; font-weight: 700; margin: 0 0 12px; color: #333; }

/* Modal */
.modal-overlay { display: none; position: fixed; z-index: 1000; left: 0; top: 0; right: 0; bottom: 0; background: rgba(0,0,0,.4); }
.modal-box { background: #fff; border-radius: 10px; padding: 28px 32px; width: 520px; max-width: 95vw; margin: 60px auto; position: relative; box-shadow: 0 8px 32px rgba(0,0,0,.18); max-height: 80vh; overflow-y: auto; }
.modal-close { position: absolute; top: 12px; right: 16px; background: none; border: none; font-size: 22px; cursor: pointer; color: #aaa; }
.form-group { margin-bottom: 14px; }
.form-group label { display: block; font-size: 12px; font-weight: 700; color: #555; margin-bottom: 4px; }
.form-group input, .form-group select { width: 100%; border: 1px solid #ccc; border-radius: 5px; padding: 8px 10px; font-size: 13px; box-sizing: border-box; }
.form-row { display: flex; gap: 12px; }
.form-row .form-group { flex: 1; }
.btn-add { background: #4a90e2; color: #fff; border: none; border-radius: 5px; padding: 6px 16px; font-size: 12px; font-weight: 600; cursor: pointer; }
.btn-add:hover { background: #3a7bd5; }
.btn-del { background: none; border: none; color: #e74c3c; cursor: pointer; font-size: 14px; }
.btn-del:hover { color: #c0392b; }
.btn-csv { background: #27ae60; color: #fff; border: none; border-radius: 4px; padding: 6px 14px; font-size: 12px; cursor: pointer; font-weight: 600; }
.btn-csv:hover { background: #1e8449; }
.search-input { border: 1px solid #dde3ec; border-radius: 4px; padding: 5px 10px; font-size: 12px; width: 160px; }
.filter-select { border: 1px solid #dde3ec; border-radius: 4px; padding: 5px 8px; font-size: 12px; }
.sparkline-cell { position: relative; }
.sparkline-svg { vertical-align: middle; }
.auto-refresh { font-size: 11px; color: #aaa; margin-left: auto; }
</style>

<div class="alpha-wrap">
    <h2 style="font-size:20px;font-weight:700;margin-bottom:4px;">📊 종목 관리</h2>
    <p style="color:#888;font-size:13px;margin-bottom:20px;">감시 종목 · AI 추천 · 포트폴리오 배분 · 실시간 시세</p>

    <!-- KPI -->
    <div class="kpi-wrap" id="stock-kpi">
        <div class="kpi-card" style="border-top:3px solid #4a90e2;">
            <div class="kpi-label">감시 종목</div>
            <div class="kpi-value" id="kpi-watch">—</div>
            <div class="kpi-sub">등록된 종목</div>
        </div>
        <div class="kpi-card" style="border-top:3px solid #e6a817;">
            <div class="kpi-label">경보 대기</div>
            <div class="kpi-value" id="kpi-alert" style="color:#e6a817;">—</div>
            <div class="kpi-sub">목표가 근접</div>
        </div>
        <div class="kpi-card" style="border-top:3px solid #b91c1c;">
            <div class="kpi-label">목표가 도달</div>
            <div class="kpi-value" id="kpi-hit" style="color:#b91c1c;">—</div>
            <div class="kpi-sub">알림 발송됨</div>
        </div>
        <div class="kpi-card" style="border-top:3px solid #27ae60;">
            <div class="kpi-label">AI 추천</div>
            <div class="kpi-value" id="kpi-ai" style="color:#27ae60;">—</div>
            <div class="kpi-sub">점수 80+</div>
        </div>
        <div class="kpi-card" style="border-top:3px solid #8e44ad;">
            <div class="kpi-label">전략 배정</div>
            <div class="kpi-value" id="kpi-alloc" style="color:#8e44ad;">—</div>
            <div class="kpi-sub">활성 종목</div>
        </div>
    </div>

    <!-- Charts -->
    <div class="chart-grid">
        <div class="chart-box">
            <h4>🤖 AI 추천 점수 분포</h4>
            <canvas id="aiScoreChart" height="180"></canvas>
        </div>
        <div class="chart-box">
            <h4>📊 포트폴리오 배분</h4>
            <canvas id="allocChart" height="180"></canvas>
        </div>
    </div>

    <!-- Toolbar -->
    <div class="alpha-toolbar">
        <button class="btn-add" onclick="openAddModal()">➕ 종목 추가</button>
        <button class="btn_submit" onclick="loadAll()">🔄 새로고침</button>
        <button class="btn-csv" onclick="exportCSV()">📥 CSV 내보내기</button>
        <input type="text" class="search-input" id="search-stock" placeholder="종목코드/이름 검색" oninput="filterStocks()">
        <select class="filter-select" id="filter-status" onchange="filterStocks()">
            <option value="">전체 상태</option>
            <option value="감시중">감시중</option>
            <option value="경보대기">경보대기</option>
            <option value="목표도달">목표도달</option>
        </select>
        <span class="auto-refresh">⏱ 자동갱신 <select id="refresh-interval" onchange="setAutoRefresh()" style="border:1px solid #dde3ec;border-radius:3px;font-size:11px;padding:2px;">
            <option value="0">OFF</option>
            <option value="10">10초</option>
            <option value="30" selected>30초</option>
            <option value="60">60초</option>
        </select> <span id="countdown"></span></span>
    </div>

    <!-- 감시 종목 -->
    <div class="alpha-section">
        <h3>👁️ 감시 종목 리스트</h3>
        <div style="overflow-x:auto;">
            <table class="alpha-table" id="watchlist-table">
                <thead>
                    <tr>
                        <th onclick="sortTable('code')">종목코드</th>
                        <th onclick="sortTable('name')">종목명</th>
                        <th onclick="sortTable('price')">현재가</th>
                        <th onclick="sortTable('change')">등락</th>
                        <th>거래량</th>
                        <th>52주 범위</th>
                        <th onclick="sortTable('alert_price')">목표가</th>
                        <th>상태</th>
                        <th>추가일</th>
                        <th>관리</th>
                    </tr>
                </thead>
                <tbody id="watch-tbody">
                    <tr><td colspan="10" style="text-align:center;padding:30px;color:#aaa;">로딩 중...</td></tr>
                </tbody>
            </table>
        </div>
    </div>

    <!-- AI 추천 -->
    <div class="alpha-section">
        <h3>🤖 AI 추천 종목</h3>
        <div style="overflow-x:auto;">
            <table class="alpha-table" id="ai-table">
                <thead>
                    <tr>
                        <th>종목코드</th>
                        <th>종목명</th>
                        <th onclick="sortAI('score')">AI 점수</th>
                        <th>추천 근거</th>
                        <th>목표가</th>
                        <th>현재가</th>
                        <th>괴리율</th>
                        <th>추천일</th>
                        <th>관리</th>
                    </tr>
                </thead>
                <tbody id="ai-tbody">
                    <tr><td colspan="9" style="text-align:center;padding:30px;color:#aaa;">로딩 중...</td></tr>
                </tbody>
            </table>
        </div>
    </div>

    <!-- 포트폴리오 배분 -->
    <div class="alpha-section">
        <h3>💼 전략별 종목 배분</h3>
        <div style="overflow-x:auto;">
            <table class="alpha-table" id="alloc-table">
                <thead>
                    <tr>
                        <th>종목코드</th>
                        <th>종목명</th>
                        <th>전략</th>
                        <th onclick="sortAlloc('weight')">비중 (%)</th>
                        <th>활성</th>
                        <th>수익률</th>
                        <th>관리</th>
                    </tr>
                </thead>
                <tbody id="alloc-tbody">
                    <tr><td colspan="7" style="text-align:center;padding:30px;color:#aaa;">로딩 중...</td></tr>
                </tbody>
            </table>
        </div>
    </div>
</div>

<!-- 종목 추가 모달 -->
<div class="modal-overlay" id="addModal">
    <div class="modal-box">
        <button class="modal-close" onclick="closeModal('addModal')">&times;</button>
        <h3 style="margin:0 0 16px;font-size:16px;font-weight:700;">➕ 감시 종목 추가</h3>
        <form onsubmit="return addStock(event)">
            <div class="form-row">
                <div class="form-group">
                    <label>종목코드</label>
                    <input type="text" id="add-code" placeholder="005930" required maxlength="6" pattern="[0-9]{6}">
                </div>
                <div class="form-group">
                    <label>종목명</label>
                    <input type="text" id="add-name" placeholder="삼성전자" required>
                </div>
            </div>
            <div class="form-row">
                <div class="form-group">
                    <label>목표가 (원)</label>
                    <input type="number" id="add-target" placeholder="80000" min="1">
                </div>
                <div class="form-group">
                    <label>메모</label>
                    <input type="text" id="add-memo" placeholder="HBM 수혜주" maxlength="100">
                </div>
            </div>
            <div style="text-align:right;margin-top:10px;">
                <button type="button" class="btn_frmline" onclick="closeModal('addModal')" style="margin-right:8px;">취소</button>
                <button type="submit" class="btn-add">추가</button>
            </div>
        </form>
    </div>
</div>

<!-- 종목 상세 모달 -->
<div class="modal-overlay" id="detailModal">
    <div class="modal-box" style="width:620px;">
        <button class="modal-close" onclick="closeModal('detailModal')">&times;</button>
        <h3 style="margin:0 0 16px;font-size:16px;font-weight:700;" id="detail-title">종목 상세</h3>
        <div id="detail-body" style="font-size:13px;line-height:1.8;"></div>
    </div>
</div>

<script>
var API = '<?php echo addslashes($api_base_url); ?>';
var watchlist = [], aiPicks = [], allocations = [];
var filteredWatch = [];
var sortKey = '', sortAsc = true;
var refreshTimer = null, countdown = 30;

// ── 데이터 로드 ──────────────────────────────
function loadAll() {
    loadWatchlist();
    loadAIPicks();
    loadAllocations();
}

function loadWatchlist() {
    fetch(API + '/api/admin/stocks', { headers: {'Content-Type':'application/json'} })
    .then(r => r.json())
    .then(d => {
        watchlist = d.watchlist || [];
        aiPicks = d.ai_picks || [];
        allocations = d.allocations || [];
        updateAll();
    })
    .catch(() => {
        // ★§178★ 과거엔 조회 실패 시 **가짜 관심종목·AI픽·배분**을 표시했다:
        //   · 하드코딩 시세(삼성전자 75,400원 +2.1%, 52주 87,800/58,200 …)
        //   · **AI 목표가**('삼성전자 score 92, target 90,000원, 근거: HBM 수혜
        //     + 저PBR + 기관 매수세 지속') — 산출된 적 없는 투자 목표가다.
        //   · 종목별 손익('+8.2%', '+15.3%') 까지 지어냈다.
        //   실데이터가 없으면 비운다.
        watchlist = [];
        aiPicks = [];
        allocations = [];
        updateAll();
    });
}

function loadAIPicks() {}
function loadAllocations() {}

function updateAll() {
    // KPI
    var alertCnt = watchlist.filter(w => w.status === '경보대기').length;
    var hitCnt = watchlist.filter(w => w.status === '목표도달').length;
    var aiHigh = aiPicks.filter(a => a.score >= 80).length;
    var allocActive = allocations.filter(a => a.active).length;

    document.getElementById('kpi-watch').textContent = watchlist.length;
    document.getElementById('kpi-alert').textContent = alertCnt;
    document.getElementById('kpi-hit').textContent = hitCnt;
    document.getElementById('kpi-ai').textContent = aiHigh;
    document.getElementById('kpi-alloc').textContent = allocActive;

    filterStocks();
    renderAI();
    renderAlloc();
    renderCharts();
}

// ── 감시 종목 ──────────────────────────────
function filterStocks() {
    var q = (document.getElementById('search-stock').value || '').toLowerCase();
    var st = document.getElementById('filter-status').value;

    filteredWatch = watchlist.filter(function(w) {
        if (q && w.code.toLowerCase().indexOf(q) === -1 && w.name.toLowerCase().indexOf(q) === -1) return false;
        if (st && w.status !== st) return false;
        return true;
    });

    renderWatch();
}

function renderWatch() {
    if (!filteredWatch.length) {
        document.getElementById('watch-tbody').innerHTML = '<tr><td colspan="10" style="text-align:center;padding:30px;color:#aaa;">종목이 없습니다.</td></tr>';
        return;
    }

    var html = filteredWatch.map(function(w) {
        var changeVal = parseFloat((w.change || '0').replace(/[^0-9.\-]/g,''));
        var changeClass = changeVal > 0 ? 'pos' : (changeVal < 0 ? 'neg' : '');
        var badgeClass = w.status === '감시중' ? 'badge-watch' : (w.status === '경보대기' ? 'badge-alert' : 'badge-hit');
        var pricePct = w.high52 && w.low52 ? Math.round((w.price - w.low52) / (w.high52 - w.low52) * 100) : 50;

        return '<tr>' +
            '<td style="font-family:monospace;font-weight:600;">' + w.code + '</td>' +
            '<td><a href="javascript:void(0)" onclick="showDetail(\'' + w.code + '\')" style="color:#1a56db;text-decoration:none;font-weight:600;">' + w.name + '</a></td>' +
            '<td style="font-weight:700;">' + (w.price ? w.price.toLocaleString() : '—') + '</td>' +
            '<td class="' + changeClass + '">' + (w.change || '—') + '</td>' +
            '<td>' + (w.volume ? w.volume.toLocaleString() : '—') + '</td>' +
            '<td><div style="font-size:11px;color:#888;">' + (w.low52 ? w.low52.toLocaleString() : '') + ' ~ ' + (w.high52 ? w.high52.toLocaleString() : '') + '</div>' +
                '<div class="bar-wrap" style="width:100px;"><div class="bar-fill bar-fill-blue" style="width:' + pricePct + '%;"></div></div></td>' +
            '<td style="font-weight:600;color:#8e44ad;">' + (w.alert_price ? w.alert_price.toLocaleString() : '—') + '</td>' +
            '<td><span class="badge ' + badgeClass + '">' + w.status + '</span></td>' +
            '<td style="font-size:11px;color:#aaa;">' + (w.added || '') + '</td>' +
            '<td><button class="btn-del" onclick="removeStock(\'' + w.code + '\')" title="삭제">🗑</button></td>' +
        '</tr>';
    }).join('');
    document.getElementById('watch-tbody').innerHTML = html;
}

// ── AI 추천 ──────────────────────────────
function renderAI() {
    if (!aiPicks.length) {
        document.getElementById('ai-tbody').innerHTML = '<tr><td colspan="9" style="text-align:center;padding:30px;color:#aaa;">추천 종목이 없습니다.</td></tr>';
        return;
    }

    var html = aiPicks.map(function(a) {
        var scoreColor = a.score >= 85 ? '#b91c1c' : (a.score >= 75 ? '#e6a817' : '#555');
        var scoreBar = Math.min(100, a.score);
        var gap = a.target && a.price ? ((a.target - a.price) / a.price * 100).toFixed(1) : '—';
        var gapClass = parseFloat(gap) > 0 ? 'pos' : 'neg';

        return '<tr>' +
            '<td style="font-family:monospace;font-weight:600;">' + a.code + '</td>' +
            '<td style="font-weight:600;">' + a.name + '</td>' +
            '<td><span style="font-size:18px;font-weight:700;color:' + scoreColor + ';">' + a.score + '</span>' +
                '<div class="bar-wrap" style="width:60px;"><div class="bar-fill" style="width:' + scoreBar + '%;background:' + scoreColor + ';"></div></div></td>' +
            '<td style="font-size:12px;max-width:200px;">' + (a.reason || '') + '</td>' +
            '<td style="font-weight:600;color:#8e44ad;">' + (a.target ? a.target.toLocaleString() : '—') + '</td>' +
            '<td>' + (a.price ? a.price.toLocaleString() : '—') + '</td>' +
            '<td class="' + gapClass + '">' + (gap !== '—' ? (parseFloat(gap) > 0 ? '+' : '') + gap + '%' : '—') + '</td>' +
            '<td style="font-size:11px;color:#aaa;">' + (a.date || '') + '</td>' +
            '<td><button class="btn-add" style="font-size:11px;padding:3px 10px;" onclick="addToWatch(\'' + a.code + '\',\'' + a.name + '\',' + (a.target||0) + ')">+ 감시</button></td>' +
        '</tr>';
    }).join('');
    document.getElementById('ai-tbody').innerHTML = html;
}

// ── 포트폴리오 배분 ──────────────────────────────
function renderAlloc() {
    if (!allocations.length) {
        document.getElementById('alloc-tbody').innerHTML = '<tr><td colspan="7" style="text-align:center;padding:30px;color:#aaa;">배분 종목이 없습니다.</td></tr>';
        return;
    }

    var html = allocations.map(function(a) {
        var pnlClass = (a.pnl || '').indexOf('-') === 0 ? 'neg' : 'pos';
        var strategies = (a.strategies || []).map(function(s) {
            return '<span class="badge badge-watch" style="margin-right:3px;">' + s + '</span>';
        }).join('');

        return '<tr>' +
            '<td style="font-family:monospace;font-weight:600;">' + a.code + '</td>' +
            '<td style="font-weight:600;">' + a.name + '</td>' +
            '<td>' + strategies + '</td>' +
            '<td><span style="font-weight:700;">' + a.weight + '%</span> ' +
                '<div class="bar-wrap"><div class="bar-fill bar-fill-orange" style="width:' + Math.min(100, a.weight * 2) + '%;"></div></div></td>' +
            '<td><span class="badge ' + (a.active ? 'badge-active' : 'badge-off') + '">' + (a.active ? '활성' : '비활성') + '</span></td>' +
            '<td class="' + pnlClass + '">' + (a.pnl || '—') + '</td>' +
            '<td><button class="btn-del" onclick="toggleAlloc(\'' + a.code + '\')" title="활성/비활성 토글">⚡</button></td>' +
        '</tr>';
    }).join('');
    document.getElementById('alloc-tbody').innerHTML = html;
}

// ── 차트 ──────────────────────────────
var aiChart = null, allocPieChart = null;

function renderCharts() {
    // AI 점수 바 차트
    if (aiChart) aiChart.destroy();
    var aiCtx = document.getElementById('aiScoreChart').getContext('2d');
    var aiLabels = aiPicks.map(a => a.name);
    var aiScores = aiPicks.map(a => a.score);
    var aiColors = aiScores.map(s => s >= 85 ? '#e74c3c' : (s >= 75 ? '#f39c12' : '#95a5a6'));

    aiChart = new Chart(aiCtx, {
        type: 'bar',
        data: {
            labels: aiLabels,
            datasets: [{
                label: 'AI 점수',
                data: aiScores,
                backgroundColor: aiColors,
                borderRadius: 4,
                barThickness: 28,
            }]
        },
        options: {
            indexAxis: 'y',
            responsive: true,
            plugins: { legend: { display: false } },
            scales: {
                x: { min: 0, max: 100, grid: { color: '#f0f0f0' } },
                y: { grid: { display: false } }
            }
        }
    });

    // 포트폴리오 도넛 차트
    if (allocPieChart) allocPieChart.destroy();
    var allocCtx = document.getElementById('allocChart').getContext('2d');
    var allocLabels = allocations.map(a => a.name);
    var allocWeights = allocations.map(a => a.weight);
    var pieColors = ['#4a90e2','#27ae60','#e6a817','#e74c3c','#8e44ad','#1abc9c','#34495e','#f39c12'];

    allocPieChart = new Chart(allocCtx, {
        type: 'doughnut',
        data: {
            labels: allocLabels,
            datasets: [{
                data: allocWeights,
                backgroundColor: pieColors.slice(0, allocLabels.length),
                borderWidth: 2,
                borderColor: '#fff',
            }]
        },
        options: {
            responsive: true,
            plugins: {
                legend: { position: 'right', labels: { font: { size: 11 } } },
                tooltip: { callbacks: { label: (ctx) => ctx.label + ': ' + ctx.parsed + '%' } }
            }
        }
    });
}

// ── CRUD ──────────────────────────────
function openAddModal() { document.getElementById('addModal').style.display = 'block'; }
function closeModal(id) { document.getElementById(id).style.display = 'none'; }

function addStock(e) {
    e.preventDefault();
    var code = document.getElementById('add-code').value.trim();
    var name = document.getElementById('add-name').value.trim();
    var target = parseInt(document.getElementById('add-target').value) || 0;
    var memo = document.getElementById('add-memo').value.trim();

    if (watchlist.find(w => w.code === code)) {
        alert('이미 등록된 종목입니다.');
        return false;
    }

    // API 호출 시도
    fetch(API + '/api/admin/stocks', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({code: code, name: name, alert_price: target, memo: memo})
    }).catch(() => {});

    watchlist.push({code: code, name: name, price: 0, change: '—', volume: 0, high52: 0, low52: 0, alert_price: target, status: '감시중', added: new Date().toISOString().slice(0,10), memo: memo});
    updateAll();
    closeModal('addModal');
    e.target.reset();
    return false;
}

function addToWatch(code, name, target) {
    if (watchlist.find(w => w.code === code)) { alert('이미 등록됨'); return; }
    watchlist.push({code: code, name: name, price: 0, change: '—', volume: 0, high52: 0, low52: 0, alert_price: target, status: '감시중', added: new Date().toISOString().slice(0,10), memo: 'AI 추천'});
    updateAll();
}

function removeStock(code) {
    if (!confirm(code + ' 종목을 삭제하시겠습니까?')) return;
    fetch(API + '/api/admin/stocks/' + code, { method: 'DELETE' }).catch(() => {});
    watchlist = watchlist.filter(w => w.code !== code);
    updateAll();
}

function toggleAlloc(code) {
    allocations.forEach(function(a) { if (a.code === code) a.active = !a.active; });
    renderAlloc();
}

function showDetail(code) {
    var stock = watchlist.find(w => w.code === code);
    if (!stock) return;
    document.getElementById('detail-title').textContent = stock.name + ' (' + stock.code + ')';
    var html = '<table style="width:100%;font-size:13px;border-collapse:collapse;">' +
        '<tr><td style="padding:6px 0;color:#888;width:100px;">현재가</td><td style="font-weight:700;">' + (stock.price ? stock.price.toLocaleString() + '원' : '—') + '</td></tr>' +
        '<tr><td style="padding:6px 0;color:#888;">등락률</td><td class="' + ((stock.change||'').indexOf('-')>=0?'neg':'pos') + '">' + (stock.change||'—') + '</td></tr>' +
        '<tr><td style="padding:6px 0;color:#888;">거래량</td><td>' + (stock.volume ? stock.volume.toLocaleString() : '—') + '</td></tr>' +
        '<tr><td style="padding:6px 0;color:#888;">52주 범위</td><td>' + (stock.low52 ? stock.low52.toLocaleString() : '') + ' ~ ' + (stock.high52 ? stock.high52.toLocaleString() : '') + '</td></tr>' +
        '<tr><td style="padding:6px 0;color:#888;">목표가</td><td style="color:#8e44ad;font-weight:700;">' + (stock.alert_price ? stock.alert_price.toLocaleString() + '원' : '—') + '</td></tr>' +
        '<tr><td style="padding:6px 0;color:#888;">상태</td><td>' + stock.status + '</td></tr>' +
        '<tr><td style="padding:6px 0;color:#888;">메모</td><td>' + (stock.memo || '—') + '</td></tr>' +
        '<tr><td style="padding:6px 0;color:#888;">추가일</td><td>' + (stock.added || '—') + '</td></tr>' +
        '</table>';
    // AI 추천 정보
    var ai = aiPicks.find(a => a.code === code);
    if (ai) {
        html += '<div style="margin-top:14px;padding-top:14px;border-top:1px solid #eee;">' +
            '<h4 style="margin:0 0 8px;font-size:14px;">🤖 AI 분석</h4>' +
            '<div style="font-size:13px;"><strong>점수:</strong> <span style="color:#b91c1c;font-weight:700;">' + ai.score + '/100</span></div>' +
            '<div style="font-size:13px;margin-top:4px;"><strong>근거:</strong> ' + ai.reason + '</div>' +
            '<div style="font-size:13px;margin-top:4px;"><strong>목표가:</strong> ' + (ai.target ? ai.target.toLocaleString() + '원' : '—') + '</div>' +
            '</div>';
    }
    document.getElementById('detail-body').innerHTML = html;
    document.getElementById('detailModal').style.display = 'block';
}

// ── 정렬 ──────────────────────────────
function sortTable(key) {
    if (sortKey === key) sortAsc = !sortAsc;
    else { sortKey = key; sortAsc = true; }

    filteredWatch.sort(function(a, b) {
        var va = key === 'price' || key === 'alert_price' ? (a[key]||0) : (a[key]||'');
        var vb = key === 'price' || key === 'alert_price' ? (b[key]||0) : (b[key]||'');
        if (typeof va === 'number') return sortAsc ? va - vb : vb - va;
        return sortAsc ? String(va).localeCompare(String(vb)) : String(vb).localeCompare(String(va));
    });
    renderWatch();
}

// ── CSV 내보내기 ──────────────────────────────
function exportCSV() {
    var rows = [['종목코드','종목명','현재가','등락','거래량','목표가','상태','추가일']];
    watchlist.forEach(function(w) {
        rows.push([w.code, w.name, w.price||'', w.change||'', w.volume||'', w.alert_price||'', w.status||'', w.added||'']);
    });
    var csv = '\uFEFF' + rows.map(r => r.join(',')).join('\n');
    var blob = new Blob([csv], {type:'text/csv;charset=utf-8;'});
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'alpha_stocks_' + new Date().toISOString().slice(0,10) + '.csv';
    a.click();
}

// ── 자동 갱신 ──────────────────────────────
function setAutoRefresh() {
    if (refreshTimer) clearInterval(refreshTimer);
    var interval = parseInt(document.getElementById('refresh-interval').value);
    if (!interval) { document.getElementById('countdown').textContent = ''; return; }

    countdown = interval;
    refreshTimer = setInterval(function() {
        countdown--;
        document.getElementById('countdown').textContent = countdown + 's';
        if (countdown <= 0) { countdown = interval; loadAll(); }
    }, 1000);
}

// ── 초기화 ──────────────────────────────
loadAll();
setAutoRefresh();
</script>

<?php include_once('./admin.tail.php'); ?>
