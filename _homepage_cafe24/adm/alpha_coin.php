<?php
/**
 * alpha_coin.php — 알파시스템 코인 시스템 트레이딩 관리 v1.0
 * 코인 전략 CRUD · 거래소 API키 관리 · 실시간 시세 · 포트폴리오
 * 2026-03-28
 */
$sub_menu = '992600';
include_once('./_common.php');

// ─────────────────────────────────────────────
// alpha_coin_strategy 테이블 자동 생성
// ─────────────────────────────────────────────
$check = sql_fetch("SHOW TABLES LIKE 'alpha_coin_strategy'");
if (!$check) {
    sql_query("CREATE TABLE alpha_coin_strategy (
        cs_id BIGINT AUTO_INCREMENT PRIMARY KEY,
        mb_id VARCHAR(100) NOT NULL DEFAULT '',
        cs_name VARCHAR(200) NOT NULL DEFAULT '',
        cs_exchange ENUM('upbit','bithumb') NOT NULL DEFAULT 'upbit',
        cs_coin VARCHAR(20) NOT NULL DEFAULT 'BTC',
        cs_type ENUM('grid','dca','volatility_breakout','momentum_coin') NOT NULL DEFAULT 'grid',
        cs_status ENUM('idle','running','paused','error','stopped') NOT NULL DEFAULT 'idle',
        cs_invest_amount DECIMAL(18,2) DEFAULT 0,
        cs_params JSON DEFAULT NULL,
        cs_pnl DECIMAL(18,2) DEFAULT 0,
        cs_pnl_rate DECIMAL(8,4) DEFAULT 0,
        cs_trades INT DEFAULT 0,
        cs_win_rate DECIMAL(5,2) DEFAULT 0,
        cs_started_at DATETIME DEFAULT NULL,
        cs_stopped_at DATETIME DEFAULT NULL,
        cs_created DATETIME DEFAULT CURRENT_TIMESTAMP,
        cs_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_mb (mb_id),
        INDEX idx_status (cs_status),
        INDEX idx_exchange (cs_exchange),
        INDEX idx_coin (cs_coin)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

// alpha_exchange_key 테이블 자동 생성
$check2 = sql_fetch("SHOW TABLES LIKE 'alpha_exchange_key'");
if (!$check2) {
    sql_query("CREATE TABLE alpha_exchange_key (
        ek_id BIGINT AUTO_INCREMENT PRIMARY KEY,
        mb_id VARCHAR(100) NOT NULL DEFAULT '',
        ek_exchange ENUM('upbit','bithumb') NOT NULL DEFAULT 'upbit',
        ek_access_key VARCHAR(500) NOT NULL DEFAULT '',
        ek_secret_key VARCHAR(500) NOT NULL DEFAULT '',
        ek_status ENUM('active','revoked') NOT NULL DEFAULT 'active',
        ek_created DATETIME DEFAULT CURRENT_TIMESTAMP,
        ek_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uk_mb_exchange (mb_id, ek_exchange),
        INDEX idx_mb (mb_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

// ─────────────────────────────────────────────
// AJAX: 전략 상태 변경
// ─────────────────────────────────────────────
if (isset($_GET['ajax'])) {
    header('Content-Type: application/json; charset=utf-8');
    $action = $_GET['ajax'];

    if ($action === 'list') {
        $where = "1=1";
        if (!empty($_GET['exchange'])) $where .= " AND cs_exchange = '".sql_real_escape_string($_GET['exchange'])."'";
        if (!empty($_GET['status']))   $where .= " AND cs_status = '".sql_real_escape_string($_GET['status'])."'";
        if (!empty($_GET['coin']))     $where .= " AND cs_coin = '".sql_real_escape_string($_GET['coin'])."'";

        $rows = [];
        $result = sql_query("SELECT cs.*, m.mb_name FROM alpha_coin_strategy cs LEFT JOIN {$g5['member_table']} m ON cs.mb_id = m.mb_id WHERE {$where} ORDER BY cs_updated DESC LIMIT 100");
        while ($row = sql_fetch_array($result)) $rows[] = $row;
        echo json_encode(['ok'=>true, 'data'=>$rows]);
        exit;
    }

    if ($action === 'stats') {
        $total     = sql_fetch("SELECT COUNT(*) as c FROM alpha_coin_strategy")['c'];
        $running   = sql_fetch("SELECT COUNT(*) as c FROM alpha_coin_strategy WHERE cs_status='running'")['c'];
        $total_pnl = sql_fetch("SELECT COALESCE(SUM(cs_pnl),0) as s FROM alpha_coin_strategy")['s'];
        $total_inv = sql_fetch("SELECT COALESCE(SUM(cs_invest_amount),0) as s FROM alpha_coin_strategy WHERE cs_status IN ('running','paused')")['s'];
        $keys      = sql_fetch("SELECT COUNT(DISTINCT mb_id) as c FROM alpha_exchange_key WHERE ek_status='active'")['c'];
        $avg_win   = sql_fetch("SELECT COALESCE(AVG(cs_win_rate),0) as a FROM alpha_coin_strategy WHERE cs_trades > 0")['a'];

        echo json_encode(['ok'=>true, 'stats'=>[
            'total'=>(int)$total, 'running'=>(int)$running, 'total_pnl'=>(float)$total_pnl,
            'total_invest'=>(float)$total_inv, 'active_keys'=>(int)$keys, 'avg_win_rate'=>round((float)$avg_win,1)
        ]]);
        exit;
    }

    if ($action === 'toggle' && isset($_POST['cs_id'], $_POST['new_status'])) {
        $cs_id = (int)$_POST['cs_id'];
        $ns = sql_real_escape_string($_POST['new_status']);
        if (in_array($ns, ['running','paused','stopped'])) {
            $extra = '';
            if ($ns === 'running') $extra = ", cs_started_at = NOW()";
            if ($ns === 'stopped') $extra = ", cs_stopped_at = NOW()";
            sql_query("UPDATE alpha_coin_strategy SET cs_status='{$ns}'{$extra}, cs_updated=NOW() WHERE cs_id={$cs_id}");
            echo json_encode(['ok'=>true]);
        } else {
            echo json_encode(['ok'=>false, 'error'=>'Invalid status']);
        }
        exit;
    }

    if ($action === 'delete' && isset($_POST['cs_id'])) {
        $cs_id = (int)$_POST['cs_id'];
        sql_query("DELETE FROM alpha_coin_strategy WHERE cs_id={$cs_id}");
        echo json_encode(['ok'=>true]);
        exit;
    }

    if ($action === 'keys') {
        $rows = [];
        $result = sql_query("SELECT ek.*, m.mb_name FROM alpha_exchange_key ek LEFT JOIN {$g5['member_table']} m ON ek.mb_id = m.mb_id WHERE ek_status='active' ORDER BY ek_updated DESC");
        while ($row = sql_fetch_array($result)) {
            $row['ek_access_key'] = substr($row['ek_access_key'],0,8) . '****';
            $row['ek_secret_key'] = '****';
            $rows[] = $row;
        }
        echo json_encode(['ok'=>true, 'data'=>$rows]);
        exit;
    }

    echo json_encode(['ok'=>false, 'error'=>'Unknown action']);
    exit;
}

// ─────────────────────────────────────────────
$page_title = '코인 시스템 트레이딩 관리';
include_once('./admin.head.php');
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="stylesheet" href="<?php echo G5_ADMIN_URL; ?>/css/admin_extend_alpha.css">
<style>
/* 코인 전용 스타일 */
.coin-tabs { display:flex; gap:4px; margin-bottom:16px; }
.coin-tab { padding:8px 16px; border:1px solid #dde3ec; background:#f7f9fc; cursor:pointer; font-size:13px; border-radius:6px; color:#555; transition:all .2s; }
.coin-tab:hover { background:#e8f0fe; }
.coin-tab.active { background:linear-gradient(135deg,#f7931a,#ff6b00); color:#fff; border-color:transparent; }
.coin-kpi-wrap { display:grid; grid-template-columns:repeat(auto-fill,minmax(160px,1fr)); gap:12px; margin-bottom:20px; }
.coin-kpi { background:#fff; border:1px solid #e3e6ef; border-radius:10px; padding:16px; text-align:center; position:relative; overflow:hidden; }
.coin-kpi::before { content:''; position:absolute; top:0; left:0; right:0; height:3px; }
.coin-kpi.orange::before { background:#f7931a; }
.coin-kpi.green::before { background:#27ae60; }
.coin-kpi.blue::before { background:#3498db; }
.coin-kpi.purple::before { background:#8e44ad; }
.coin-kpi.red::before { background:#e74c3c; }
.coin-kpi.teal::before { background:#1abc9c; }
.coin-kpi .kpi-icon { font-size:24px; margin-bottom:4px; }
.coin-kpi .kpi-val { font-size:26px; font-weight:800; color:#222; }
.coin-kpi .kpi-lbl { font-size:11px; color:#999; margin-top:2px; font-weight:600; letter-spacing:.03em; }
.coin-table { width:100%; border-collapse:collapse; font-size:13px; }
.coin-table th { background:#1a1a2e; color:#f7931a; padding:10px 12px; text-align:left; font-size:11px; font-weight:700; letter-spacing:.03em; }
.coin-table td { padding:9px 12px; border-bottom:1px solid #f0f2f7; color:#333; vertical-align:middle; }
.coin-table tr:hover td { background:#fffbf0; }
.coin-badge { display:inline-block; padding:3px 10px; border-radius:12px; font-size:11px; font-weight:700; }
.coin-badge.running { background:#e6f7ef; color:#1a7a4a; }
.coin-badge.paused { background:#fff3cd; color:#856404; }
.coin-badge.stopped { background:#f3f4f6; color:#6b7280; }
.coin-badge.idle { background:#e8f0fe; color:#1a56db; }
.coin-badge.error { background:#fde8e8; color:#b91c1c; }
.coin-badge.upbit { background:#ff7a00; color:#fff; }
.coin-badge.bithumb { background:#0052ff; color:#fff; }
.pnl-pos { color:#e74c3c; font-weight:700; }
.pnl-neg { color:#1a56db; font-weight:700; }
.strategy-icon { font-size:16px; margin-right:4px; }
.btn-coin { display:inline-block; padding:4px 10px; border-radius:5px; font-size:11px; font-weight:600; cursor:pointer; border:none; transition:all .15s; }
.btn-start { background:#27ae60; color:#fff; } .btn-start:hover { background:#219653; }
.btn-pause { background:#f39c12; color:#fff; } .btn-pause:hover { background:#e67e22; }
.btn-stop  { background:#e74c3c; color:#fff; } .btn-stop:hover  { background:#c0392b; }
.btn-del   { background:#95a5a6; color:#fff; } .btn-del:hover   { background:#7f8c8d; }
.filter-bar { display:flex; gap:8px; margin-bottom:14px; flex-wrap:wrap; align-items:center; }
.filter-bar select, .filter-bar input { padding:6px 10px; border:1px solid #dde3ec; border-radius:6px; font-size:12px; }
.loading-spin { display:inline-block; width:16px; height:16px; border:2px solid #f7931a; border-top-color:transparent; border-radius:50%; animation:spin .6s linear infinite; }
@keyframes spin { to { transform:rotate(360deg); } }
.key-table { width:100%; border-collapse:collapse; font-size:13px; margin-top:12px; }
.key-table th { background:#f5f7fb; padding:8px 10px; text-align:left; font-weight:600; color:#555; border-bottom:1px solid #e3e6ef; font-size:11px; }
.key-table td { padding:7px 10px; border-bottom:1px solid #f0f2f7; }
.empty-state { text-align:center; padding:40px; color:#aaa; font-size:14px; }
.empty-state .empty-icon { font-size:48px; margin-bottom:8px; }
</style>

<div class="local_ov2">
<h2 class="h_bbs_top">🪙 <?php echo $page_title; ?></h2>

<!-- 탭 -->
<div class="coin-tabs">
    <div class="coin-tab active" data-tab="strategies" onclick="switchTab(this,'strategies')">📊 전략 관리</div>
    <div class="coin-tab" data-tab="keys" onclick="switchTab(this,'keys')">🔑 API 키 관리</div>
</div>

<!-- KPI -->
<div class="coin-kpi-wrap" id="kpi-area">
    <div class="coin-kpi orange"><div class="kpi-icon">📊</div><div class="kpi-val" id="kpi-total">-</div><div class="kpi-lbl">총 전략</div></div>
    <div class="coin-kpi green"><div class="kpi-icon">▶️</div><div class="kpi-val" id="kpi-running">-</div><div class="kpi-lbl">실행 중</div></div>
    <div class="coin-kpi blue"><div class="kpi-icon">💰</div><div class="kpi-val" id="kpi-invest">-</div><div class="kpi-lbl">운용 자산</div></div>
    <div class="coin-kpi purple"><div class="kpi-icon">📈</div><div class="kpi-val" id="kpi-pnl">-</div><div class="kpi-lbl">총 손익</div></div>
    <div class="coin-kpi teal"><div class="kpi-icon">🎯</div><div class="kpi-val" id="kpi-winrate">-</div><div class="kpi-lbl">평균 승률</div></div>
    <div class="coin-kpi red"><div class="kpi-icon">🔑</div><div class="kpi-val" id="kpi-keys">-</div><div class="kpi-lbl">API 키 등록</div></div>
</div>

<!-- 전략 관리 탭 -->
<div id="tab-strategies">
    <div class="filter-bar">
        <select id="f-exchange" onchange="loadStrategies()">
            <option value="">전체 거래소</option>
            <option value="upbit">🟧 업비트</option>
            <option value="bithumb">🟦 빗썸</option>
        </select>
        <select id="f-status" onchange="loadStrategies()">
            <option value="">전체 상태</option>
            <option value="running">실행중</option>
            <option value="paused">일시정지</option>
            <option value="idle">대기</option>
            <option value="stopped">중지</option>
            <option value="error">오류</option>
        </select>
        <select id="f-coin" onchange="loadStrategies()">
            <option value="">전체 코인</option>
            <option value="BTC">BTC</option><option value="ETH">ETH</option><option value="XRP">XRP</option>
            <option value="SOL">SOL</option><option value="DOGE">DOGE</option><option value="ADA">ADA</option>
            <option value="AVAX">AVAX</option><option value="DOT">DOT</option><option value="MATIC">MATIC</option>
            <option value="LINK">LINK</option>
        </select>
        <span id="list-loading" style="display:none;"><span class="loading-spin"></span> 로딩...</span>
    </div>

    <div style="overflow-x:auto;">
    <table class="coin-table">
        <thead>
            <tr>
                <th>ID</th><th>회원</th><th>거래소</th><th>코인</th><th>전략</th>
                <th>투자금</th><th>손익</th><th>수익률</th><th>거래수</th><th>승률</th>
                <th>상태</th><th>시작일</th><th>관리</th>
            </tr>
        </thead>
        <tbody id="strategy-body">
            <tr><td colspan="13" class="empty-state"><div class="empty-icon">🪙</div>로딩 중...</td></tr>
        </tbody>
    </table>
    </div>
</div>

<!-- API 키 관리 탭 -->
<div id="tab-keys" style="display:none;">
    <h3 style="font-size:15px;margin-bottom:12px;">🔑 등록된 거래소 API 키</h3>
    <table class="key-table">
        <thead>
            <tr><th>회원</th><th>거래소</th><th>Access Key</th><th>상태</th><th>등록일</th></tr>
        </thead>
        <tbody id="keys-body">
            <tr><td colspan="5" class="empty-state">로딩 중...</td></tr>
        </tbody>
    </table>
</div>

</div>

<script>
const STRATEGY_LABELS = {grid:'📊 그리드',dca:'💰 DCA',volatility_breakout:'🔥 변동성돌파',momentum_coin:'📈 모멘텀'};
const ADM = '<?php echo G5_ADMIN_URL; ?>';

function switchTab(el, tab) {
    document.querySelectorAll('.coin-tab').forEach(t => t.classList.remove('active'));
    el.classList.add('active');
    document.getElementById('tab-strategies').style.display = tab === 'strategies' ? '' : 'none';
    document.getElementById('tab-keys').style.display = tab === 'keys' ? '' : 'none';
    if (tab === 'keys') loadKeys();
}

function fmt(n) {
    if (n === null || n === undefined) return '0';
    return Number(n).toLocaleString('ko-KR');
}

function loadStats() {
    fetch(ADM+'/alpha_coin.php?ajax=stats')
        .then(r => r.json()).then(d => {
            if (!d.ok) return;
            const s = d.stats;
            document.getElementById('kpi-total').textContent = fmt(s.total);
            document.getElementById('kpi-running').textContent = fmt(s.running);
            document.getElementById('kpi-invest').textContent = fmt(Math.round(s.total_invest)) + '원';
            const pnlEl = document.getElementById('kpi-pnl');
            pnlEl.textContent = (s.total_pnl >= 0 ? '+' : '') + fmt(Math.round(s.total_pnl)) + '원';
            pnlEl.style.color = s.total_pnl >= 0 ? '#e74c3c' : '#1a56db';
            document.getElementById('kpi-winrate').textContent = s.avg_win_rate + '%';
            document.getElementById('kpi-keys').textContent = fmt(s.active_keys) + '명';
        }).catch(()=>{});
}

function loadStrategies() {
    const ex = document.getElementById('f-exchange').value;
    const st = document.getElementById('f-status').value;
    const co = document.getElementById('f-coin').value;
    document.getElementById('list-loading').style.display = '';
    let url = ADM+'/alpha_coin.php?ajax=list';
    if (ex) url += '&exchange='+ex;
    if (st) url += '&status='+st;
    if (co) url += '&coin='+co;

    fetch(url).then(r => r.json()).then(d => {
        document.getElementById('list-loading').style.display = 'none';
        if (!d.ok || !d.data.length) {
            document.getElementById('strategy-body').innerHTML = '<tr><td colspan="13" class="empty-state"><div class="empty-icon">🪙</div>등록된 전략이 없습니다.</td></tr>';
            return;
        }
        let html = '';
        d.data.forEach(r => {
            const pnlCls = parseFloat(r.cs_pnl) >= 0 ? 'pnl-pos' : 'pnl-neg';
            const pnlSign = parseFloat(r.cs_pnl) >= 0 ? '+' : '';
            const exBadge = r.cs_exchange === 'upbit' ? 'upbit' : 'bithumb';
            const stBadge = r.cs_status;
            const started = r.cs_started_at ? r.cs_started_at.substring(0,16) : '—';
            const label = STRATEGY_LABELS[r.cs_type] || r.cs_type;

            let btns = '';
            if (r.cs_status === 'idle' || r.cs_status === 'stopped' || r.cs_status === 'paused')
                btns += `<button class="btn-coin btn-start" onclick="toggleStrategy(${r.cs_id},'running')">▶</button> `;
            if (r.cs_status === 'running')
                btns += `<button class="btn-coin btn-pause" onclick="toggleStrategy(${r.cs_id},'paused')">⏸</button> `;
            if (r.cs_status === 'running' || r.cs_status === 'paused')
                btns += `<button class="btn-coin btn-stop" onclick="toggleStrategy(${r.cs_id},'stopped')">⏹</button> `;
            btns += `<button class="btn-coin btn-del" onclick="deleteStrategy(${r.cs_id})">🗑</button>`;

            html += `<tr>
                <td style="color:#aaa;">${r.cs_id}</td>
                <td>${r.mb_name||r.mb_id||'—'}</td>
                <td><span class="coin-badge ${exBadge}">${r.cs_exchange}</span></td>
                <td><strong>${r.cs_coin}</strong></td>
                <td>${label}</td>
                <td style="text-align:right;">${fmt(Math.round(r.cs_invest_amount))}원</td>
                <td class="${pnlCls}" style="text-align:right;">${pnlSign}${fmt(Math.round(r.cs_pnl))}원</td>
                <td class="${pnlCls}" style="text-align:right;">${pnlSign}${parseFloat(r.cs_pnl_rate).toFixed(2)}%</td>
                <td style="text-align:center;">${r.cs_trades||0}</td>
                <td style="text-align:center;">${parseFloat(r.cs_win_rate||0).toFixed(1)}%</td>
                <td><span class="coin-badge ${stBadge}">${stBadge}</span></td>
                <td style="font-size:11px;">${started}</td>
                <td style="white-space:nowrap;">${btns}</td>
            </tr>`;
        });
        document.getElementById('strategy-body').innerHTML = html;
    }).catch(() => {
        document.getElementById('list-loading').style.display = 'none';
        document.getElementById('strategy-body').innerHTML = '<tr><td colspan="13" class="empty-state">⚠️ 로딩 실패</td></tr>';
    });
}

function toggleStrategy(id, status) {
    if (!confirm(status === 'stopped' ? '전략을 중지할까요?' : (status === 'running' ? '전략을 시작할까요?' : '전략을 일시정지할까요?'))) return;
    const fd = new FormData();
    fd.append('cs_id', id);
    fd.append('new_status', status);
    fetch(ADM+'/alpha_coin.php?ajax=toggle', {method:'POST', body:fd})
        .then(r => r.json()).then(d => { if (d.ok) { loadStrategies(); loadStats(); } });
}

function deleteStrategy(id) {
    if (!confirm('전략을 삭제할까요? 이 작업은 되돌릴 수 없습니다.')) return;
    const fd = new FormData();
    fd.append('cs_id', id);
    fetch(ADM+'/alpha_coin.php?ajax=delete', {method:'POST', body:fd})
        .then(r => r.json()).then(d => { if (d.ok) { loadStrategies(); loadStats(); } });
}

function loadKeys() {
    fetch(ADM+'/alpha_coin.php?ajax=keys').then(r => r.json()).then(d => {
        if (!d.ok || !d.data.length) {
            document.getElementById('keys-body').innerHTML = '<tr><td colspan="5" class="empty-state">등록된 API 키가 없습니다.</td></tr>';
            return;
        }
        let html = '';
        d.data.forEach(r => {
            const exBadge = r.ek_exchange === 'upbit' ? 'upbit' : 'bithumb';
            html += `<tr>
                <td>${r.mb_name||r.mb_id||'—'}</td>
                <td><span class="coin-badge ${exBadge}">${r.ek_exchange}</span></td>
                <td style="font-family:monospace;font-size:12px;">${r.ek_access_key}</td>
                <td><span class="coin-badge idle">활성</span></td>
                <td style="font-size:11px;">${(r.ek_created||'').substring(0,16)}</td>
            </tr>`;
        });
        document.getElementById('keys-body').innerHTML = html;
    }).catch(()=>{
        document.getElementById('keys-body').innerHTML = '<tr><td colspan="5" class="empty-state">⚠️ 로딩 실패</td></tr>';
    });
}

// 초기 로드
loadStats();
loadStrategies();
</script>

<?php include_once('./admin.tail.php'); ?>
