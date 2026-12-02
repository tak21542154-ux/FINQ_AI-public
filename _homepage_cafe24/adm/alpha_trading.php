<?php
/**
 * alpha_trading.php — 실시간 거래현황
 * v1.2 — 총 거래금액 컬럼 + 합산 footer 추가 (2026-03-28)
 */
$sub_menu = '990700';
include_once('./_common.php');

$api_base_url = defined('ALPHA_API_URL') ? ALPHA_API_URL : 'http://localhost:8000';

$page_title = '실시간 거래현황';
include_once('./admin.head.php');
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
.alpha-wrap { max-width: 1200px; margin: 0 auto; padding: 24px 16px; }
.alpha-toolbar {
    display: flex; align-items: center; gap: 10px; margin-bottom: 14px;
    padding: 10px 14px; background: #f7f9fc; border: 1px solid #dde3ec; border-radius: 6px; flex-wrap: wrap;
}
.alpha-toolbar .refresh-countdown { margin-left: auto; font-size: 12px; color: #888; }
.alpha-section { background: #fff; border: 1px solid #dde3ec; border-radius: 8px; padding: 20px; margin-bottom: 20px; }
.alpha-section h3 { font-size: 15px; font-weight: 700; margin: 0 0 16px; padding-bottom: 10px; border-bottom: 1px solid #eef0f5; color: #333; }
.alpha-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.alpha-table th { background: #f5f7fb; padding: 10px 12px; text-align: left; font-weight: 600; color: #555; border-bottom: 1px solid #e3e6ef; white-space: nowrap; cursor: pointer; }
.alpha-table th:hover { background: #eef1f8; }
.alpha-table td { padding: 9px 12px; border-bottom: 1px solid #f0f2f7; color: #333; vertical-align: middle; }
.alpha-table tr:hover td { background: #fafbff; }
.alpha-badge { display: inline-block; padding: 2px 9px; border-radius: 10px; font-size: 11px; font-weight: 700; }
.badge-buy   { background: #fde8e8; color: #c0392b; }
.badge-sell  { background: #e8f0fd; color: #2471a3; }
.badge-done  { background: #e8fdf0; color: #1e8449; }
.badge-err   { background: #fdf6e8; color: #b7770d; }
.badge-pend  { background: #f3f3f3; color: #888; }
.kpi-wrap { display: flex; gap: 14px; margin-bottom: 20px; flex-wrap: wrap; }
.kpi-card { flex: 1; min-width: 130px; background: #fff; border: 1px solid #dde3ec; border-radius: 8px; padding: 16px 18px; text-align: center; }
.kpi-card .kpi-label { font-size: 11px; color: #888; font-weight: 600; margin-bottom: 4px; }
.kpi-card .kpi-value { font-size: 22px; font-weight: 700; color: #222; }
.kpi-card .kpi-sub { font-size: 11px; color: #bbb; margin-top: 2px; }
#error-count-bar {
    background: #fff3cd; border: 1px solid #ffc107; border-radius: 5px;
    padding: 8px 14px; margin-bottom: 12px; font-size: 13px; color: #856404; display: none;
}
.filter-group { display: flex; align-items: center; gap: 6px; font-size: 12px; }
.filter-group input, .filter-group select { border: 1px solid #dde3ec; border-radius: 4px; padding: 4px 8px; font-size: 12px; }
.pagination { display: flex; justify-content: center; gap: 4px; margin-top: 14px; }
.pagination button { border: 1px solid #dde3ec; background: #fff; border-radius: 4px; padding: 4px 10px; font-size: 12px; cursor: pointer; }
.pagination button.active { background: #4a90e2; color: #fff; border-color: #4a90e2; }
.btn-csv { background: #27ae60; color: #fff; border: none; border-radius: 4px; padding: 6px 14px; font-size: 12px; cursor: pointer; font-weight: 600; }
.btn-csv:hover { background: #1e8449; }
</style>

<div class="alpha-wrap">
    <h2 style="font-size:20px;font-weight:700;margin-bottom:4px;">📈 실시간 거래현황</h2>
    <p style="color:#888;font-size:13px;margin-bottom:20px;">거래 모니터링 · 필터 · CSV 내보내기</p>

    <!-- KPI -->
    <div class="kpi-wrap">
        <div class="kpi-card"><div class="kpi-label">오늘 거래</div><div class="kpi-value" id="kpi-today">—</div></div>
        <div class="kpi-card"><div class="kpi-label">매수</div><div class="kpi-value" id="kpi-buy" style="color:#c0392b;">—</div></div>
        <div class="kpi-card"><div class="kpi-label">매도</div><div class="kpi-value" id="kpi-sell" style="color:#2471a3;">—</div></div>
        <div class="kpi-card"><div class="kpi-label">체결</div><div class="kpi-value" id="kpi-done" style="color:#1e8449;">—</div></div>
        <div class="kpi-card"><div class="kpi-label">오류</div><div class="kpi-value" id="kpi-err" style="color:#e67e22;">—</div></div>
        <div class="kpi-card"><div class="kpi-label">총 거래금액</div><div class="kpi-value" id="kpi-total-amt" style="font-size:15px;color:#555;">—</div></div>
    </div>

    <div class="alpha-toolbar">
        <button class="btn_submit" onclick="loadTrades()">🔄 새로고침</button>
        <label style="font-size:12px;"><input type="checkbox" id="auto-refresh" checked onchange="toggleAutoRefresh()"> 30초 자동</label>
        <div class="filter-group">
            <label>날짜:</label>
            <input type="date" id="filter-date" onchange="loadTrades()">
            <label>구분:</label>
            <select id="filter-type" onchange="applyFilter()">
                <option value="">전체</option><option value="buy">매수</option><option value="sell">매도</option>
            </select>
            <label>상태:</label>
            <select id="filter-status" onchange="applyFilter()">
                <option value="">전체</option><option value="done">체결</option><option value="pending">대기</option><option value="error">오류</option>
            </select>
            <label>검색:</label>
            <input type="text" id="filter-search" placeholder="종목/회원ID" oninput="applyFilter()" style="width:100px;">
        </div>
        <button class="btn-csv" onclick="exportCSV()">📥 CSV 내보내기</button>
        <span class="refresh-countdown" id="countdown"></span>
    </div>

    <div id="error-count-bar">⚠️ 오류 건수: <strong id="err-count">0</strong>건이 감지되었습니다.</div>

    <div class="alpha-section">
        <h3>📋 거래 내역</h3>
        <div style="overflow-x:auto;">
            <table class="alpha-table">
                <colgroup>
                    <col style="width:140px"><col style="width:80px"><col style="width:90px"><col>
                    <col style="width:80px"><col style="width:100px"><col style="width:110px"><col style="width:80px"><col style="width:100px"><col style="width:80px">
                </colgroup>
                <thead>
                    <tr>
                        <th onclick="sortBy('time')">시간 ⇅</th>
                        <th onclick="sortBy('type')">구분 ⇅</th>
                        <th onclick="sortBy('user_id')">회원ID ⇅</th>
                        <th onclick="sortBy('symbol')">종목 ⇅</th>
                        <th onclick="sortBy('quantity')">수량 ⇅</th>
                        <th onclick="sortBy('price')">단가 ⇅</th>
                        <th onclick="sortBy('total_amount')">거래금액 ⇅</th>
                        <th onclick="sortBy('status')">상태 ⇅</th>
                        <th>전략</th>
                        <th>비고</th>
                    </tr>
                </thead>
                <tbody id="trade-tbody">
                    <tr><td colspan="10" style="text-align:center;padding:30px;color:#aaa;">데이터 로딩 중...</td></tr>
                </tbody>
                <tfoot id="trade-tfoot" style="display:none;">
                    <tr style="background:#f5f7fb;font-weight:700;">
                        <td colspan="4" style="padding:9px 12px;color:#555;border-top:2px solid #e3e6ef;">합계</td>
                        <td id="tfoot-qty" style="padding:9px 12px;text-align:right;border-top:2px solid #e3e6ef;"></td>
                        <td style="padding:9px 12px;border-top:2px solid #e3e6ef;"></td>
                        <td id="tfoot-amt" style="padding:9px 12px;text-align:right;color:#1a7a4a;border-top:2px solid #e3e6ef;"></td>
                        <td colspan="3" style="padding:9px 12px;border-top:2px solid #e3e6ef;"></td>
                    </tr>
                </tfoot>
            </table>
        </div>
        <div class="pagination" id="pagination"></div>
    </div>
</div>

<script>
var API_BASE = '<?php echo addslashes($api_base_url); ?>';
var refreshTimer = null, countdownTimer = null, countdownSec = 30;
var allTrades = [];
var filteredTrades = [];
var sortCol = 'time', sortAsc = false;
var pageSize = 50, currentPage = 1;

function loadTrades() {
    var dateFilter = document.getElementById('filter-date').value;
    var url = API_BASE + '/api/admin/trades?limit=500';
    if (dateFilter) url += '&date=' + dateFilter;

    fetch(url, { headers: { 'Content-Type': 'application/json' } })
    .then(function(r) { return r.json(); })
    .then(function(data) { allTrades = data.trades || []; applyFilter(); })
    .catch(function() {
        // ★§178★ 과거엔 조회 실패 시 **가짜 매매내역 80건**을 만들어 표시했다
        //   (user1~user99 가 삼성전자·SK하이닉스 등을 1~100주 매매, 전략명까지).
        //   관리자가 고객의 실제 거래로 오인할 수 있는 상태였다.
        allTrades = [];
        applyFilter();
        var tb = document.getElementById('trade-tbody');
        if (tb) {
            tb.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:30px;color:#e74c3c;">'
                + '❌ 매매 내역을 불러오지 못했습니다.<br>'
                + '<span style="color:#95a5a6;font-size:13px;">백엔드 연결을 확인하세요. 예시 내역으로 대체하지 않습니다.</span>'
                + '</td></tr>';
        }
    });
}

function applyFilter() {
    var typeF = document.getElementById('filter-type').value;
    var statusF = document.getElementById('filter-status').value;
    var searchF = document.getElementById('filter-search').value.toLowerCase();

    filteredTrades = allTrades.filter(function(r) {
        if (typeF && r.type !== typeF) return false;
        if (statusF && r.status !== statusF) return false;
        if (searchF && (r.symbol || '').toLowerCase().indexOf(searchF) === -1 && (r.user_id || '').toLowerCase().indexOf(searchF) === -1) return false;
        return true;
    });

    // total_amount 계산 (없으면 quantity * price)
    filteredTrades.forEach(function(r) {
        r.total_amount = r.total_amount || ((r.quantity || 0) * (r.price || 0));
    });

    // KPI
    var buyCount = filteredTrades.filter(function(r){return r.type==='buy';}).length;
    var sellCount = filteredTrades.filter(function(r){return r.type==='sell';}).length;
    var doneCount = filteredTrades.filter(function(r){return r.status==='done';}).length;
    var errCount = filteredTrades.filter(function(r){return r.status==='error';}).length;
    var totalAmt = filteredTrades.reduce(function(s,r){ return s + (r.total_amount || 0); }, 0);

    document.getElementById('kpi-today').textContent = filteredTrades.length;
    document.getElementById('kpi-buy').textContent = buyCount;
    document.getElementById('kpi-sell').textContent = sellCount;
    document.getElementById('kpi-done').textContent = doneCount;
    document.getElementById('kpi-err').textContent = errCount;
    document.getElementById('kpi-total-amt').textContent = totalAmt >= 100000000
        ? (totalAmt / 100000000).toFixed(1) + '억'
        : totalAmt >= 10000
        ? (totalAmt / 10000).toFixed(0) + '만'
        : totalAmt.toLocaleString();

    var errBar = document.getElementById('error-count-bar');
    if (errCount > 0) { errBar.style.display = ''; document.getElementById('err-count').textContent = errCount; }
    else { errBar.style.display = 'none'; }

    currentPage = 1;
    renderTrades();
}

function sortBy(col) {
    if (sortCol === col) sortAsc = !sortAsc;
    else { sortCol = col; sortAsc = true; }
    filteredTrades.sort(function(a, b) {
        var va = a[col] || '', vb = b[col] || '';
        if (typeof va === 'number') return sortAsc ? va - vb : vb - va;
        return sortAsc ? String(va).localeCompare(String(vb)) : String(vb).localeCompare(String(va));
    });
    renderTrades();
}

function renderTrades() {
    var start = (currentPage - 1) * pageSize;
    var page = filteredTrades.slice(start, start + pageSize);

    if (!page.length) {
        document.getElementById('trade-tbody').innerHTML = '<tr><td colspan="10" style="text-align:center;padding:30px;color:#aaa;">거래 내역이 없습니다.</td></tr>';
        document.getElementById('pagination').innerHTML = '';
        document.getElementById('trade-tfoot').style.display = 'none';
        return;
    }

    var pageAmt = 0, pageQty = 0;
    var html = page.map(function(r) {
        var rowStyle = r.status === 'error' ? 'background:#fff8f8;' : '';
        var typeBadge = r.type === 'buy' ? '<span class="alpha-badge badge-buy">매수</span>' : '<span class="alpha-badge badge-sell">매도</span>';
        var statusMap = { done: '<span class="alpha-badge badge-done">체결</span>', error: '<span class="alpha-badge badge-err">오류</span>', pending: '<span class="alpha-badge badge-pend">대기</span>' };
        var amt = r.total_amount || 0;
        pageAmt += amt;
        pageQty += (r.quantity || 0);
        return '<tr style="' + rowStyle + '">' +
            '<td>' + (r.time || '') + '</td>' +
            '<td>' + typeBadge + '</td>' +
            '<td>' + (r.user_id || '') + '</td>' +
            '<td><strong>' + (r.symbol || '') + '</strong></td>' +
            '<td style="text-align:right;">' + (r.quantity || 0).toLocaleString() + '</td>' +
            '<td style="text-align:right;">' + (r.price || 0).toLocaleString() + '원</td>' +
            '<td style="text-align:right;font-weight:600;color:#1a7a4a;">' + amt.toLocaleString() + '원</td>' +
            '<td>' + (statusMap[r.status] || r.status || '') + '</td>' +
            '<td>' + (r.strategy || '') + '</td>' +
            '<td style="font-size:11px;color:#aaa;">' + (r.note || '') + '</td></tr>';
    }).join('');
    document.getElementById('trade-tbody').innerHTML = html;

    // footer 합산
    var tfoot = document.getElementById('trade-tfoot');
    tfoot.style.display = '';
    document.getElementById('tfoot-qty').textContent = pageQty.toLocaleString() + '주';
    document.getElementById('tfoot-amt').textContent = pageAmt.toLocaleString() + '원';

    // 페이지네이션
    var totalPages = Math.ceil(filteredTrades.length / pageSize);
    var pHtml = '';
    for (var p = 1; p <= totalPages; p++) {
        pHtml += '<button class="' + (p === currentPage ? 'active' : '') + '" onclick="goPage(' + p + ')">' + p + '</button>';
    }
    document.getElementById('pagination').innerHTML = pHtml;
}

function goPage(p) { currentPage = p; renderTrades(); }

function exportCSV() {
    var csv = '\ufeff시간,구분,회원ID,종목,수량,단가,거래금액,상태,전략,비고\n';
    filteredTrades.forEach(function(r) {
        var amt = r.total_amount || ((r.quantity||0)*(r.price||0));
        csv += [r.time, r.type==='buy'?'매수':'매도', r.user_id, r.symbol, r.quantity, r.price, amt,
            r.status==='done'?'체결':(r.status==='error'?'오류':'대기'), r.strategy, r.note].join(',') + '\n';
    });
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a'); a.href = url;
    a.download = 'alpha_trades_' + new Date().toISOString().slice(0,10) + '.csv';
    a.click(); URL.revokeObjectURL(url);
}

function startCountdown() {
    countdownSec = 30;
    if (countdownTimer) clearInterval(countdownTimer);
    countdownTimer = setInterval(function() {
        countdownSec--;
        document.getElementById('countdown').textContent = '다음: ' + countdownSec + '초';
        if (countdownSec <= 0) countdownSec = 30;
    }, 1000);
}

function toggleAutoRefresh() {
    var cb = document.getElementById('auto-refresh');
    if (cb.checked) {
        refreshTimer = setInterval(function() { loadTrades(); countdownSec = 30; }, 30000);
        startCountdown();
    } else {
        if (refreshTimer) clearInterval(refreshTimer);
        if (countdownTimer) clearInterval(countdownTimer);
        document.getElementById('countdown').textContent = '';
    }
}

loadTrades();
refreshTimer = setInterval(function() { loadTrades(); countdownSec = 30; }, 30000);
startCountdown();
</script>

<?php include_once('./admin.tail.php'); ?>
