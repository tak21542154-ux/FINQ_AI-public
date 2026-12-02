<?php
/**
 * alpha_futures.php — 코인선물 관리
 * CCXT 통합: 탭비트(메인)/바이비트/OKX/바이낸스
 * 포지션 모니터링 + 레버리지/TP/SL 설정 + 전략 관리
 * 2026-03-28 v1
 */
$sub_menu = '992700';
include_once('./_common.php');

$api_base_url = defined('ALPHA_API_URL') ? ALPHA_API_URL : 'http://localhost:8000';

$page_title = '코인선물 관리';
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
.alpha-table th { background: #f5f7fb; padding: 10px 12px; text-align: left; font-weight: 600; color: #555; border-bottom: 1px solid #e3e6ef; white-space: nowrap; }
.alpha-table td { padding: 9px 12px; border-bottom: 1px solid #f0f2f7; color: #333; vertical-align: middle; }
.alpha-table tr:hover td { background: #fafbff; }
.kpi-wrap { display: flex; gap: 14px; margin-bottom: 20px; flex-wrap: wrap; }
.kpi-card { flex: 1; min-width: 140px; background: #fff; border: 1px solid #dde3ec; border-radius: 8px; padding: 16px 18px; text-align: center; }
.kpi-card .kpi-label { font-size: 11px; color: #888; font-weight: 600; margin-bottom: 4px; }
.kpi-card .kpi-value { font-size: 22px; font-weight: 700; color: #222; }
.kpi-card .kpi-sub { font-size: 11px; color: #bbb; margin-top: 2px; }
.badge-long { display: inline-block; padding: 2px 9px; border-radius: 10px; font-size: 11px; font-weight: 700; background: #fde8e8; color: #c0392b; }
.badge-short { display: inline-block; padding: 2px 9px; border-radius: 10px; font-size: 11px; font-weight: 700; background: #e8f0fd; color: #2471a3; }
.badge-closed { display: inline-block; padding: 2px 9px; border-radius: 10px; font-size: 11px; font-weight: 700; background: #f3f4f6; color: #6b7280; }
.exchange-tab { display: inline-block; padding: 6px 16px; border: 1px solid #dde3ec; border-bottom: none; border-radius: 6px 6px 0 0; font-size: 13px; font-weight: 600; cursor: pointer; background: #f7f9fc; color: #888; margin-right: 2px; }
.exchange-tab.active { background: #fff; color: #4a90e2; border-bottom: 2px solid #fff; }
.pnl-plus { color: #c0392b; font-weight: 700; }
.pnl-minus { color: #2471a3; font-weight: 700; }
.lev-badge { display: inline-block; padding: 1px 6px; border-radius: 4px; font-size: 10px; font-weight: 700; background: #fff3cd; color: #856404; }
.risk-bar { display: inline-block; width: 60px; height: 6px; background: #eee; border-radius: 3px; vertical-align: middle; overflow: hidden; }
.risk-fill { height: 100%; border-radius: 3px; }
.btn-action { border: none; padding: 4px 10px; border-radius: 4px; font-size: 11px; font-weight: 600; cursor: pointer; }
.btn-close-pos { background: #e74c3c; color: #fff; }
.btn-close-pos:hover { background: #c0392b; }
.btn-edit-pos { background: #4a90e2; color: #fff; }
.btn-edit-pos:hover { background: #357abd; }
.btn-csv { background: #27ae60; color: #fff; border: none; border-radius: 4px; padding: 6px 14px; font-size: 12px; cursor: pointer; font-weight: 600; }
.btn-csv:hover { background: #1e8449; }
.warning-banner { background: #fff3cd; border: 1px solid #ffc107; border-radius: 6px; padding: 10px 16px; margin-bottom: 16px; font-size: 13px; color: #856404; display: flex; align-items: center; gap: 8px; }
.warning-banner .icon { font-size: 18px; }
.strategy-card { border: 1px solid #dde3ec; border-radius: 8px; padding: 14px 18px; margin-bottom: 10px; background: #fff; }
.strategy-card .s-name { font-weight: 700; font-size: 14px; color: #222; }
.strategy-card .s-meta { font-size: 11px; color: #888; margin-top: 4px; }
.strategy-card .s-params { font-size: 12px; color: #555; margin-top: 8px; font-family: monospace; background: #f9f9f9; padding: 6px 10px; border-radius: 4px; }
.toggle-switch { position: relative; display: inline-block; width: 44px; height: 24px; }
.toggle-switch input { opacity: 0; width: 0; height: 0; }
.toggle-slider { position: absolute; cursor: pointer; top: 0; left: 0; right: 0; bottom: 0; background: #ccc; border-radius: 24px; transition: .3s; }
.toggle-slider:before { position: absolute; content: ""; height: 18px; width: 18px; left: 3px; bottom: 3px; background: white; border-radius: 50%; transition: .3s; }
input:checked + .toggle-slider { background: #e74c3c; }
input:checked + .toggle-slider:before { transform: translateX(20px); }
</style>

<div class="alpha-wrap">
    <h2 style="font-size:20px;font-weight:700;margin-bottom:4px;">⚡ 코인선물 관리</h2>
    <p style="color:#888;font-size:13px;margin-bottom:20px;">포지션 모니터링 · 전략 제어 · 리스크 관리 (CCXT)</p>

    <div class="warning-banner">
        <span class="icon">⚠️</span>
        <span>선물 거래는 원금 전액 손실 위험이 있습니다. 레버리지 설정에 유의하세요.</span>
    </div>

    <!-- KPI -->
    <div class="kpi-wrap">
        <div class="kpi-card" style="border-top:3px solid #e74c3c;">
            <div class="kpi-label">열린 포지션</div>
            <div class="kpi-value" id="kpi-open">—</div>
        </div>
        <div class="kpi-card" style="border-top:3px solid #27ae60;">
            <div class="kpi-label">총 미실현 PnL</div>
            <div class="kpi-value" id="kpi-pnl" style="font-size:18px;">—</div>
        </div>
        <div class="kpi-card" style="border-top:3px solid #f39c12;">
            <div class="kpi-label">평균 레버리지</div>
            <div class="kpi-value" id="kpi-lev">—</div>
        </div>
        <div class="kpi-card" style="border-top:3px solid #4a90e2;">
            <div class="kpi-label">오늘 실현 PnL</div>
            <div class="kpi-value" id="kpi-realized" style="font-size:18px;">—</div>
        </div>
        <div class="kpi-card" style="border-top:3px solid #8e44ad;">
            <div class="kpi-label">활성 전략</div>
            <div class="kpi-value" id="kpi-strategies">—</div>
        </div>
    </div>

    <!-- 거래소 탭 -->
    <div class="alpha-toolbar">
        <span class="exchange-tab active" data-ex="all" onclick="switchExchange(this)">전체</span>
        <span class="exchange-tab" data-ex="tabbit" onclick="switchExchange(this)">탭비트 ⭐</span>
        <span class="exchange-tab" data-ex="bybit" onclick="switchExchange(this)">바이비트</span>
        <span class="exchange-tab" data-ex="okx" onclick="switchExchange(this)">OKX</span>
        <span class="exchange-tab" data-ex="binance" onclick="switchExchange(this)">바이낸스</span>
        <span class="refresh-countdown">
            <button class="btn_submit" onclick="loadPositions()" style="font-size:12px;">🔄 새로고침</button>
            <span id="last-refresh" style="margin-left:6px;"></span>
        </span>
    </div>

    <!-- 포지션 테이블 -->
    <div class="alpha-section">
        <h3>📊 열린 포지션</h3>
        <div style="overflow-x:auto;">
            <table class="alpha-table" id="positions-table">
                <thead>
                    <tr>
                        <th>거래소</th><th>심볼</th><th>방향</th><th>수량</th>
                        <th>진입가</th><th>현재가</th><th>레버리지</th>
                        <th>미실현 PnL</th><th>ROE%</th><th>청산가</th>
                        <th>TP / SL</th><th>리스크</th><th>액션</th>
                    </tr>
                </thead>
                <tbody id="positions-body">
                    <tr><td colspan="13" style="text-align:center;color:#aaa;padding:30px;">API 연결 대기중...</td></tr>
                </tbody>
            </table>
        </div>
    </div>

    <!-- 선물 전략 관리 -->
    <div class="alpha-section">
        <h3>🤖 선물 전략 관리</h3>
        <div id="strategies-list">
            <!-- EMA Cross 전략 -->
            <div class="strategy-card">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                    <div>
                        <div class="s-name">📈 EMA Cross</div>
                        <div class="s-meta">교차 신호 기반 롱/숏 진입 — 추세 추종형</div>
                    </div>
                    <label class="toggle-switch">
                        <input type="checkbox" id="strat-ema" onchange="toggleStrategy('ema_cross', this.checked)">
                        <span class="toggle-slider"></span>
                    </label>
                </div>
                <div class="s-params">fast_period: 9 | slow_period: 21 | leverage: 5x | size_pct: 10% | tp: 3% | sl: 1.5%</div>
            </div>

            <!-- Grid 선물 전략 -->
            <div class="strategy-card">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                    <div>
                        <div class="s-name">🔲 Grid Futures</div>
                        <div class="s-meta">가격 범위 내 그리드 주문 — 횡보장 최적화</div>
                    </div>
                    <label class="toggle-switch">
                        <input type="checkbox" id="strat-grid" onchange="toggleStrategy('grid_futures', this.checked)">
                        <span class="toggle-slider"></span>
                    </label>
                </div>
                <div class="s-params">grids: 10 | range_pct: 5% | leverage: 3x | per_grid_size: 5% | exchange: tabbit</div>
            </div>

            <!-- Momentum Breakout -->
            <div class="strategy-card">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                    <div>
                        <div class="s-name">🚀 Momentum Breakout</div>
                        <div class="s-meta">거래량 급등 + 가격 돌파 감지 — 단타형</div>
                    </div>
                    <label class="toggle-switch">
                        <input type="checkbox" id="strat-momentum" onchange="toggleStrategy('momentum_breakout', this.checked)">
                        <span class="toggle-slider"></span>
                    </label>
                </div>
                <div class="s-params">lookback: 14 | vol_mult: 2.0 | leverage: 10x | tp: 2% | sl: 1% | exchange: bybit</div>
            </div>

            <!-- Funding Rate Arbitrage -->
            <div class="strategy-card">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                    <div>
                        <div class="s-name">💱 Funding Rate Arb</div>
                        <div class="s-meta">펀딩비 차익거래 — 현물 롱 / 선물 숏 동시 진입</div>
                    </div>
                    <label class="toggle-switch">
                        <input type="checkbox" id="strat-funding" onchange="toggleStrategy('funding_arb', this.checked)">
                        <span class="toggle-slider"></span>
                    </label>
                </div>
                <div class="s-params">min_funding: 0.05% | hedge_ratio: 1.0 | leverage: 2x | rebalance_hours: 8</div>
            </div>
        </div>
    </div>

    <!-- 최근 체결 내역 -->
    <div class="alpha-section">
        <h3>📜 최근 선물 체결 내역</h3>
        <div style="display:flex;gap:8px;margin-bottom:12px;">
            <button class="btn-csv" onclick="exportCSV()">📥 CSV 내보내기</button>
        </div>
        <div style="overflow-x:auto;">
            <table class="alpha-table" id="trades-table">
                <thead>
                    <tr>
                        <th>시간</th><th>거래소</th><th>심볼</th><th>방향</th>
                        <th>수량</th><th>진입가</th><th>청산가</th>
                        <th>레버리지</th><th>실현 PnL</th><th>수수료</th>
                    </tr>
                </thead>
                <tbody id="trades-body">
                    <tr><td colspan="10" style="text-align:center;color:#aaa;padding:20px;">API 연결 대기중...</td></tr>
                </tbody>
            </table>
        </div>
    </div>
</div>

<script>
var API_BASE = '<?php echo addslashes($api_base_url); ?>';
var currentExchange = 'all';

function switchExchange(el) {
    document.querySelectorAll('.exchange-tab').forEach(function(t){ t.classList.remove('active'); });
    el.classList.add('active');
    currentExchange = el.dataset.ex;
    loadPositions();
}

function loadPositions() {
    var url = API_BASE + '/api/admin/futures/positions';
    if (currentExchange !== 'all') url += '?exchange=' + currentExchange;

    fetch(url, { headers: { 'Content-Type': 'application/json' } })
    .then(function(r) { return r.json(); })
    .then(function(data) {
        var positions = data.positions || [];
        var tbody = document.getElementById('positions-body');
        var totalPnl = 0, totalLev = 0, openCount = positions.length;

        if (openCount === 0) {
            tbody.innerHTML = '<tr><td colspan="13" style="text-align:center;color:#aaa;padding:30px;">열린 포지션 없음</td></tr>';
        } else {
            var html = '';
            positions.forEach(function(p) {
                var dirBadge = p.side === 'long' ? '<span class="badge-long">LONG</span>' : '<span class="badge-short">SHORT</span>';
                var pnlCls = p.unrealized_pnl >= 0 ? 'pnl-plus' : 'pnl-minus';
                var riskPct = Math.min(100, Math.abs(p.risk_pct || 0));
                var riskColor = riskPct > 70 ? '#e74c3c' : riskPct > 40 ? '#f39c12' : '#27ae60';
                totalPnl += (p.unrealized_pnl || 0);
                totalLev += (p.leverage || 1);

                html += '<tr>'
                    + '<td>' + (p.exchange || '—') + '</td>'
                    + '<td style="font-weight:700;">' + (p.symbol || '—') + '</td>'
                    + '<td>' + dirBadge + '</td>'
                    + '<td>' + (p.amount || 0) + '</td>'
                    + '<td>' + formatNum(p.entry_price) + '</td>'
                    + '<td>' + formatNum(p.mark_price) + '</td>'
                    + '<td><span class="lev-badge">' + (p.leverage || 1) + 'x</span></td>'
                    + '<td class="' + pnlCls + '">' + formatUSD(p.unrealized_pnl) + '</td>'
                    + '<td class="' + pnlCls + '">' + (p.roe_pct || 0).toFixed(2) + '%</td>'
                    + '<td style="color:#e74c3c;font-weight:600;">' + formatNum(p.liq_price) + '</td>'
                    + '<td style="font-size:11px;">' + formatNum(p.tp) + ' / ' + formatNum(p.sl) + '</td>'
                    + '<td><span class="risk-bar"><span class="risk-fill" style="width:' + riskPct + '%;background:' + riskColor + ';"></span></span></td>'
                    + '<td>'
                    + '<button class="btn-action btn-edit-pos" onclick="editPosition(\'' + p.id + '\')">✏️</button> '
                    + '<button class="btn-action btn-close-pos" onclick="closePosition(\'' + p.id + '\')">✕</button>'
                    + '</td></tr>';
            });
            tbody.innerHTML = html;
        }

        document.getElementById('kpi-open').textContent = openCount;
        document.getElementById('kpi-pnl').innerHTML = '<span class="' + (totalPnl >= 0 ? 'pnl-plus' : 'pnl-minus') + '">' + formatUSD(totalPnl) + '</span>';
        document.getElementById('kpi-lev').textContent = openCount > 0 ? (totalLev / openCount).toFixed(1) + 'x' : '—';
        document.getElementById('last-refresh').textContent = new Date().toLocaleTimeString('ko-KR');
    })
    .catch(function(e) {
        document.getElementById('positions-body').innerHTML = '<tr><td colspan="13" style="text-align:center;color:#e74c3c;padding:20px;">서버 연결 실패: ' + e.message + '</td></tr>';
    });

    // 체결내역
    fetch(API_BASE + '/api/admin/futures/trades?limit=20', { headers: { 'Content-Type': 'application/json' } })
    .then(function(r) { return r.json(); })
    .then(function(data) {
        var trades = data.trades || [];
        var tbody2 = document.getElementById('trades-body');
        var realizedTotal = 0;
        var stratCount = 0;

        if (trades.length === 0) {
            tbody2.innerHTML = '<tr><td colspan="10" style="text-align:center;color:#aaa;padding:20px;">체결 내역 없음</td></tr>';
        } else {
            var html = '';
            trades.forEach(function(t) {
                var dirBadge = t.side === 'long' ? '<span class="badge-long">LONG</span>' : '<span class="badge-short">SHORT</span>';
                var pnlCls = t.realized_pnl >= 0 ? 'pnl-plus' : 'pnl-minus';
                realizedTotal += (t.realized_pnl || 0);

                html += '<tr>'
                    + '<td style="font-size:11px;white-space:nowrap;">' + (t.time || '—') + '</td>'
                    + '<td>' + (t.exchange || '—') + '</td>'
                    + '<td style="font-weight:600;">' + (t.symbol || '—') + '</td>'
                    + '<td>' + dirBadge + '</td>'
                    + '<td>' + (t.amount || 0) + '</td>'
                    + '<td>' + formatNum(t.entry_price) + '</td>'
                    + '<td>' + formatNum(t.close_price) + '</td>'
                    + '<td><span class="lev-badge">' + (t.leverage || 1) + 'x</span></td>'
                    + '<td class="' + pnlCls + '">' + formatUSD(t.realized_pnl) + '</td>'
                    + '<td style="font-size:11px;color:#888;">' + formatUSD(t.fee) + '</td>'
                    + '</tr>';
            });
            tbody2.innerHTML = html;
        }

        document.getElementById('kpi-realized').innerHTML = '<span class="' + (realizedTotal >= 0 ? 'pnl-plus' : 'pnl-minus') + '">' + formatUSD(realizedTotal) + '</span>';
    })
    .catch(function(){});

    // 전략 상태
    fetch(API_BASE + '/api/admin/futures/strategies', { headers: { 'Content-Type': 'application/json' } })
    .then(function(r) { return r.json(); })
    .then(function(data) {
        var strategies = data.strategies || [];
        var activeCount = 0;
        strategies.forEach(function(s) {
            var el = document.getElementById('strat-' + s.key);
            if (el) el.checked = s.active;
            if (s.active) activeCount++;
        });
        document.getElementById('kpi-strategies').textContent = activeCount;
    })
    .catch(function(){
        document.getElementById('kpi-strategies').textContent = '0';
    });
}

function toggleStrategy(name, active) {
    fetch(API_BASE + '/api/admin/futures/strategies/' + name, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: active })
    }).then(function() { loadPositions(); }).catch(function(e) { alert('전략 변경 실패: ' + e.message); });
}

function closePosition(posId) {
    if (!confirm('이 포지션을 청산하시겠습니까?')) return;
    fetch(API_BASE + '/api/admin/futures/positions/' + posId + '/close', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
    }).then(function() { loadPositions(); }).catch(function(e) { alert('청산 실패: ' + e.message); });
}

function editPosition(posId) {
    var newTp = prompt('새 TP (Take Profit) 가격:');
    var newSl = prompt('새 SL (Stop Loss) 가격:');
    if (!newTp && !newSl) return;
    fetch(API_BASE + '/api/admin/futures/positions/' + posId, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tp: newTp ? parseFloat(newTp) : null, sl: newSl ? parseFloat(newSl) : null })
    }).then(function() { loadPositions(); }).catch(function(e) { alert('수정 실패: ' + e.message); });
}

function formatNum(v) { return v != null ? Number(v).toLocaleString('en-US', {maximumFractionDigits:4}) : '—'; }
function formatUSD(v) { return v != null ? '$' + Number(v).toLocaleString('en-US', {minimumFractionDigits:2, maximumFractionDigits:2}) : '—'; }

function exportCSV() {
    var table = document.getElementById('trades-table');
    var csv = [];
    var rows = table.querySelectorAll('tr');
    rows.forEach(function(row) {
        var cols = row.querySelectorAll('td, th');
        var line = [];
        cols.forEach(function(col) { line.push('"' + col.textContent.replace(/"/g, '""').trim() + '"'); });
        csv.push(line.join(','));
    });
    var blob = new Blob(['\uFEFF' + csv.join('\n')], { type: 'text/csv;charset=utf-8;' });
    var link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'futures_trades_' + new Date().toISOString().slice(0,10) + '.csv';
    link.click();
}

loadPositions();
setInterval(loadPositions, 15000);
</script>

<?php include_once('./admin.tail.php'); ?>
