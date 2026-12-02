<?php
$sub_menu = '990600';
include_once('./_common.php');

$api_base_url = defined('ALPHA_API_URL') ? ALPHA_API_URL : 'http://localhost:8000';

$page_title = '전략 관리';
include_once('./admin.head.php');
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
.alpha-wrap { max-width: 1200px; margin: 0 auto; padding: 24px 16px; }
.alpha-toolbar {
    display: flex; align-items: center; gap: 10px; margin-bottom: 14px;
    padding: 10px 14px; background: #f7f9fc; border: 1px solid #dde3ec; border-radius: 6px;
}
.alpha-section { background: #fff; border: 1px solid #dde3ec; border-radius: 8px; padding: 20px; margin-bottom: 20px; }
.alpha-section h3 { font-size: 15px; font-weight: 700; margin: 0 0 16px; padding-bottom: 10px; border-bottom: 1px solid #eef0f5; color: #333; }
.alpha-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.alpha-table th { background: #f5f7fb; padding: 10px 12px; text-align: left; font-weight: 600; color: #555; border-bottom: 1px solid #e3e6ef; }
.alpha-table td { padding: 9px 12px; border-bottom: 1px solid #f0f2f7; color: #333; vertical-align: middle; }
.alpha-table tr:hover td { background: #fafbff; }
.toggle-switch { position: relative; display: inline-block; width: 44px; height: 24px; }
.toggle-switch input { opacity: 0; width: 0; height: 0; }
.toggle-slider {
    position: absolute; cursor: pointer; top: 0; left: 0; right: 0; bottom: 0;
    background: #ccc; border-radius: 24px; transition: .3s;
}
.toggle-slider:before {
    position: absolute; content: ""; height: 18px; width: 18px;
    left: 3px; bottom: 3px; background: white; border-radius: 50%; transition: .3s;
}
input:checked + .toggle-slider { background: #27ae60; }
input:checked + .toggle-slider:before { transform: translateX(20px); }
.win-rate-bar { display: inline-block; width: 80px; height: 8px; background: #eee; border-radius: 4px; vertical-align: middle; margin-left: 6px; position: relative; overflow: hidden; }
.win-rate-fill { position: absolute; left: 0; top: 0; bottom: 0; background: #4a90e2; border-radius: 4px; }
.badge { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 11px; font-weight: 600; }
.badge-active { background: #e6f7ef; color: #1a7a4a; }
.badge-inactive { background: #f3f4f6; color: #6b7280; }
.kpi-wrap { display: flex; gap: 14px; margin-bottom: 20px; flex-wrap: wrap; }
.kpi-card { flex: 1; min-width: 140px; background: #fff; border: 1px solid #dde3ec; border-radius: 8px; padding: 16px 18px; text-align: center; }
.kpi-card .kpi-label { font-size: 11px; color: #888; font-weight: 600; margin-bottom: 4px; }
.kpi-card .kpi-value { font-size: 24px; font-weight: 700; color: #222; }
.kpi-card .kpi-sub { font-size: 11px; color: #bbb; margin-top: 2px; }

/* Modal */
.modal-overlay {
    display: none; position: fixed; z-index: 1000;
    left: 0; top: 0; right: 0; bottom: 0; background: rgba(0,0,0,.4);
}
.modal-box {
    background: #fff; border-radius: 10px; padding: 28px 32px;
    width: 560px; max-width: 95vw; margin: 60px auto; position: relative;
    box-shadow: 0 8px 32px rgba(0,0,0,.18); max-height: 80vh; overflow-y: auto;
}
.modal-box h3 { font-size: 16px; font-weight: 700; margin: 0 0 18px; padding-bottom: 10px; border-bottom: 2px solid #4a90e2; }
.modal-box .close-btn { position: absolute; right: 18px; top: 18px; background: none; border: none; font-size: 20px; cursor: pointer; color: #aaa; }
.form-row { display: flex; align-items: center; margin-bottom: 14px; gap: 10px; }
.form-row label { width: 120px; font-size: 13px; color: #555; flex-shrink: 0; font-weight: 600; }
.form-row input, .form-row select, .form-row textarea { flex: 1; border: 1px solid #dde3ec; border-radius: 6px; padding: 8px 12px; font-size: 13px; }
.form-row textarea { min-height: 60px; resize: vertical; }
.btn-add { background: #4a90e2; color: #fff; border: none; border-radius: 6px; padding: 8px 18px; font-size: 13px; font-weight: 600; cursor: pointer; }
.btn-add:hover { background: #357abd; }
.btn-danger { background: #e74c3c; color: #fff; border: none; border-radius: 4px; padding: 4px 10px; font-size: 11px; cursor: pointer; }
.btn-danger:hover { background: #c0392b; }
.btn-backtest { background: #8e44ad; color: #fff; border: none; border-radius: 4px; padding: 4px 10px; font-size: 11px; cursor: pointer; }
.btn-backtest:hover { background: #732d91; }
.backtest-result { margin-top: 12px; padding: 12px; background: #f8f9ff; border: 1px solid #dde3ec; border-radius: 6px; font-size: 12px; display: none; }
.backtest-result .bt-row { display: flex; justify-content: space-between; padding: 4px 0; border-bottom: 1px solid #f0f2f7; }
.backtest-result .bt-label { color: #888; }
.backtest-result .bt-value { font-weight: 700; }
</style>

<div class="alpha-wrap">
    <h2 style="font-size:20px;font-weight:700;margin-bottom:4px;">📋 전략 관리</h2>
    <p style="color:#888;font-size:13px;margin-bottom:20px;">매매 전략 등록 · ON/OFF · 파라미터 튜닝 · 백테스트</p>

    <!-- KPI -->
    <div class="kpi-wrap" id="strat-kpi">
        <div class="kpi-card"><div class="kpi-label">총 전략 수</div><div class="kpi-value" id="kpi-total">—</div></div>
        <div class="kpi-card"><div class="kpi-label">활성 전략</div><div class="kpi-value" id="kpi-active" style="color:#27ae60;">—</div></div>
        <div class="kpi-card"><div class="kpi-label">평균 승률</div><div class="kpi-value" id="kpi-winrate" style="color:#4a90e2;">—</div></div>
        <div class="kpi-card"><div class="kpi-label">총 이용자</div><div class="kpi-value" id="kpi-users" style="color:#8e44ad;">—</div></div>
    </div>

    <div class="alpha-toolbar">
        <button class="btn_submit" onclick="loadStrategies()">🔄 새로고침</button>
        <button class="btn-add" onclick="openCreateModal()">➕ 전략 추가</button>
        <span style="font-size:12px;color:#aaa;margin-left:auto;" id="strat-updated"></span>
    </div>

    <div class="alpha-section">
        <h3>📊 전략 목록</h3>
        <div style="overflow-x:auto;">
            <table class="alpha-table">
                <colgroup>
                    <col style="width:50px"><col><col style="width:90px"><col style="width:100px">
                    <col style="width:130px"><col style="width:80px"><col style="width:100px"><col style="width:180px">
                </colgroup>
                <thead>
                    <tr><th>ID</th><th>전략명</th><th>유형</th><th>사용자수</th><th>승률</th><th>상태</th><th>ON/OFF</th><th>관리</th></tr>
                </thead>
                <tbody id="strat-tbody">
                    <tr><td colspan="8" style="text-align:center;padding:30px;color:#aaa;">데이터 로딩 중...</td></tr>
                </tbody>
            </table>
        </div>
    </div>
</div>

<!-- 전략 추가 모달 -->
<div class="modal-overlay" id="create-modal">
    <div class="modal-box">
        <button class="close-btn" onclick="closeCreateModal()">✕</button>
        <h3>➕ 새 전략 등록</h3>
        <div class="form-row"><label>전략명 *</label><input type="text" id="new-name" placeholder="예: AI 모멘텀 v2"></div>
        <div class="form-row"><label>유형</label>
            <select id="new-type">
                <option value="momentum">모멘텀</option>
                <option value="value">가치투자</option>
                <option value="scalping">스캘핑</option>
                <option value="swing">스윙</option>
                <option value="ai_ensemble">AI앙상블</option>
                <option value="grid">그리드</option>
                <option value="dca">DCA</option>
                <option value="custom">사용자정의</option>
            </select>
        </div>
        <div class="form-row"><label>설명</label><textarea id="new-desc" placeholder="전략 설명..."></textarea></div>
        <div class="form-row"><label>초기 파라미터</label><textarea id="new-params" placeholder='{"period": 20, "threshold": 0.02}'></textarea></div>
        <div class="form-row"><label>활성화</label>
            <select id="new-active"><option value="1">ON</option><option value="0">OFF</option></select>
        </div>
        <div style="text-align:right;margin-top:18px;">
            <button class="btn-add" onclick="createStrategy()">등록</button>
            <button class="btn_frmline" onclick="closeCreateModal()" style="margin-left:8px;">취소</button>
        </div>
    </div>
</div>

<!-- 파라미터 편집 모달 -->
<div class="modal-overlay" id="param-modal">
    <div class="modal-box">
        <button class="close-btn" onclick="closeParamModal()">✕</button>
        <h3 id="modal-title">파라미터 설정</h3>
        <div id="param-fields"></div>
        <div class="backtest-result" id="backtest-result">
            <strong style="display:block;margin-bottom:8px;">📈 백테스트 결과 (3개월)</strong>
            <div class="bt-row"><span class="bt-label">총 수익률</span><span class="bt-value" id="bt-roi">—</span></div>
            <div class="bt-row"><span class="bt-label">승률</span><span class="bt-value" id="bt-winrate">—</span></div>
            <div class="bt-row"><span class="bt-label">최대 낙폭 (MDD)</span><span class="bt-value" id="bt-mdd">—</span></div>
            <div class="bt-row"><span class="bt-label">샤프 비율</span><span class="bt-value" id="bt-sharpe">—</span></div>
            <div class="bt-row"><span class="bt-label">거래 횟수</span><span class="bt-value" id="bt-trades">—</span></div>
        </div>
        <div style="text-align:right;margin-top:18px;">
            <button class="btn-backtest" onclick="runBacktest()">📈 백테스트</button>
            <button class="btn-add" onclick="saveParams()">저장</button>
            <button class="btn_frmline" onclick="closeParamModal()" style="margin-left:8px;">취소</button>
        </div>
    </div>
</div>

<script>
var API_BASE = '<?php echo addslashes($api_base_url); ?>';
var currentStratId = null;
var currentParams = {};
var allStrategies = [];

function loadStrategies() {
    fetch(API_BASE + '/api/admin/strategies', { headers: { 'Content-Type': 'application/json' } })
    .then(function(r) { return r.json(); })
    .then(function(data) {
        allStrategies = data.strategies || [];
        renderStrategies(allStrategies);
    })
    .catch(function(e) {
        // ★§178★ 과거엔 조회 실패 시 **가짜 전략 6종**을 표시했다 —
        //   '모멘텀 전략 v3 승률 74.2% 사용자 42명', 'AI 앙상블 v2 승률 80.1%' 등.
        //   측정된 적 없는 승률이 운영 화면에 실적처럼 떠 있었다.
        allStrategies = [];
        renderStrategies(allStrategies);
    });
}

function renderStrategies(rows) {
    document.getElementById('strat-updated').textContent = '최종 업데이트: ' + new Date().toLocaleTimeString('ko-KR');

    // KPI
    var activeCount = rows.filter(function(s) { return s.active; }).length;
    var avgWin = rows.length ? (rows.reduce(function(a, s) { return a + (parseFloat(s.win_rate) || 0); }, 0) / rows.length) : 0;
    var totalUsers = rows.reduce(function(a, s) { return a + (s.user_count || 0); }, 0);

    document.getElementById('kpi-total').textContent = rows.length;
    document.getElementById('kpi-active').textContent = activeCount;
    document.getElementById('kpi-winrate').textContent = avgWin.toFixed(1) + '%';
    document.getElementById('kpi-users').textContent = totalUsers.toLocaleString() + '명';

    if (!rows.length) {
        document.getElementById('strat-tbody').innerHTML = '<tr><td colspan="8" style="text-align:center;padding:30px;color:#aaa;">등록된 전략이 없습니다.</td></tr>';
        return;
    }

    var typeMap = { momentum: '모멘텀', value: '가치', scalping: '스캘핑', swing: '스윙', ai_ensemble: 'AI앙상블', grid: '그리드', dca: 'DCA', custom: '사용자정의' };

    var html = rows.map(function(s) {
        var checked = s.active ? 'checked' : '';
        var wr = parseFloat(s.win_rate || 0);
        var typeName = typeMap[s.type] || s.type || '—';
        return '<tr>' +
            '<td style="text-align:center;color:#888;">' + s.id + '</td>' +
            '<td><strong>' + (s.name || '') + '</strong>' +
                (s.description ? '<br><span style="font-size:11px;color:#aaa;">' + s.description + '</span>' : '') +
            '</td>' +
            '<td style="text-align:center;"><span class="badge badge-active">' + typeName + '</span></td>' +
            '<td style="text-align:center;">' + (s.user_count || 0).toLocaleString() + '명</td>' +
            '<td>' + wr.toFixed(1) + '%' +
                '<span class="win-rate-bar"><span class="win-rate-fill" style="width:' + Math.min(wr, 100) + '%"></span></span>' +
            '</td>' +
            '<td style="text-align:center;">' + (s.active ? '<span class="badge badge-active">ON</span>' : '<span class="badge badge-inactive">OFF</span>') + '</td>' +
            '<td style="text-align:center;"><label class="toggle-switch">' +
                '<input type="checkbox" ' + checked + ' onchange="toggleStrategy(' + s.id + ', this.checked)">' +
                '<span class="toggle-slider"></span></label></td>' +
            '<td style="text-align:center;">' +
                '<button class="btn_frmline" onclick="openParamModal(' + s.id + ')">⚙️ 설정</button> ' +
                '<button class="btn-danger" onclick="deleteStrategy(' + s.id + ', \'' + (s.name || '').replace(/'/g, "\\'") + '\')">🗑️</button>' +
            '</td>' +
        '</tr>';
    }).join('');

    document.getElementById('strat-tbody').innerHTML = html;
}

function toggleStrategy(id, enabled) {
    fetch(API_BASE + '/api/admin/strategies/' + id + '/toggle', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: enabled })
    }).then(function(r) { return r.json(); }).then(function(d) {
        if (!d.success) { alert('상태 변경 실패'); loadStrategies(); }
    }).catch(function() {
        // 로컬 토글
        allStrategies.forEach(function(s) { if (s.id === id) s.active = enabled; });
        renderStrategies(allStrategies);
    });
}

function deleteStrategy(id, name) {
    if (!confirm('[' + name + '] 전략을 삭제하시겠습니까?\n사용 중인 고객에게 영향이 있을 수 있습니다.')) return;
    fetch(API_BASE + '/api/admin/strategies/' + id, { method: 'DELETE' })
    .then(function(r) { return r.json(); })
    .then(function() { loadStrategies(); })
    .catch(function() {
        allStrategies = allStrategies.filter(function(s) { return s.id !== id; });
        renderStrategies(allStrategies);
    });
}

// 전략 추가
function openCreateModal() { document.getElementById('create-modal').style.display = ''; }
function closeCreateModal() { document.getElementById('create-modal').style.display = 'none'; }

function createStrategy() {
    var name = document.getElementById('new-name').value.trim();
    if (!name) { alert('전략명을 입력하세요.'); return; }
    var params = {};
    try { var raw = document.getElementById('new-params').value.trim(); if (raw) params = JSON.parse(raw); } catch(e) { alert('파라미터 JSON 형식 오류'); return; }

    var payload = {
        name: name,
        type: document.getElementById('new-type').value,
        description: document.getElementById('new-desc').value.trim(),
        params: params,
        active: document.getElementById('new-active').value === '1'
    };

    fetch(API_BASE + '/api/admin/strategies', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    }).then(function(r) { return r.json(); }).then(function() {
        closeCreateModal(); loadStrategies();
    }).catch(function() {
        // 로컬 추가
        payload.id = allStrategies.length ? Math.max.apply(null, allStrategies.map(function(s){return s.id;})) + 1 : 1;
        payload.user_count = 0; payload.win_rate = 0;
        allStrategies.push(payload);
        renderStrategies(allStrategies);
        closeCreateModal();
    });
}

// 파라미터 편집
function openParamModal(id) {
    var strat = allStrategies.find(function(s) { return s.id === id; });
    if (!strat) return;
    currentStratId = id;
    currentParams = strat.params || {};
    document.getElementById('modal-title').textContent = '[' + strat.name + '] 파라미터 설정';
    document.getElementById('backtest-result').style.display = 'none';

    var keys = Object.keys(currentParams);
    if (!keys.length) {
        document.getElementById('param-fields').innerHTML = '<p style="color:#aaa;font-size:13px;">설정 가능한 파라미터가 없습니다.</p>';
    } else {
        var html = keys.map(function(k) {
            return '<div class="form-row"><label>' + k + '</label>' +
                '<input type="text" id="param-' + k + '" value="' + (currentParams[k] !== undefined ? currentParams[k] : '') + '"></div>';
        }).join('');
        document.getElementById('param-fields').innerHTML = html;
    }
    document.getElementById('param-modal').style.display = '';
}

function closeParamModal() { document.getElementById('param-modal').style.display = 'none'; }

function saveParams() {
    var updated = {};
    Object.keys(currentParams).forEach(function(k) {
        var el = document.getElementById('param-' + k);
        if (el) { var v = el.value; updated[k] = isNaN(v) ? v : parseFloat(v); }
    });
    fetch(API_BASE + '/api/admin/strategies/' + currentStratId + '/params', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ params: updated })
    }).then(function(r) { return r.json(); }).then(function() {
        closeParamModal(); loadStrategies();
    }).catch(function() {
        allStrategies.forEach(function(s) { if (s.id === currentStratId) s.params = updated; });
        closeParamModal(); renderStrategies(allStrategies);
    });
}

function runBacktest() {
    var params = {};
    Object.keys(currentParams).forEach(function(k) {
        var el = document.getElementById('param-' + k);
        if (el) { var v = el.value; params[k] = isNaN(v) ? v : parseFloat(v); }
    });

    fetch(API_BASE + '/api/strategy/backtest', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ strategy_id: currentStratId, params: params, period_months: 3 })
    }).then(function(r) { return r.json(); }).then(function(d) {
        showBacktestResult(d);
    }).catch(function() {
        // ★§178★ 과거엔 백테스트 요청이 실패해도 **난수 성과**를 표시했다:
        //   ROI 5~45% · 승률 55~85% · MDD -3~-18% · 샤프 0.5~2.5 · 거래 20~120건.
        //   ★하한이 전부 양호한 값이라 '무조건 좋아 보이는' 결과였다★
        //   (ROI 최소 +5%, 승률 최소 55%). 실패는 실패로 표시한다.
        ['bt-roi', 'bt-winrate', 'bt-mdd', 'bt-sharpe', 'bt-trades'].forEach(function(id) {
            var el = document.getElementById(id);
            if (el) { el.textContent = '—'; el.style.color = '#94a3b8'; }
        });
        alert('백테스트를 실행하지 못했습니다. 백엔드 연결을 확인하세요. 예시 성과로 대체하지 않습니다.');
    });
}

function showBacktestResult(d) {
    document.getElementById('bt-roi').textContent = '+' + d.roi + '%';
    document.getElementById('bt-roi').style.color = parseFloat(d.roi) >= 0 ? '#b91c1c' : '#1a56db';
    document.getElementById('bt-winrate').textContent = d.win_rate + '%';
    document.getElementById('bt-mdd').textContent = d.mdd + '%';
    document.getElementById('bt-mdd').style.color = '#1a56db';
    document.getElementById('bt-sharpe').textContent = d.sharpe;
    document.getElementById('bt-trades').textContent = d.trades + '회';
    document.getElementById('backtest-result').style.display = '';
}

// 모달 외부 클릭 닫기
document.getElementById('create-modal').addEventListener('click', function(e) { if (e.target === this) closeCreateModal(); });
document.getElementById('param-modal').addEventListener('click', function(e) { if (e.target === this) closeParamModal(); });

loadStrategies();
</script>

<?php include_once('./admin.tail.php'); ?>
