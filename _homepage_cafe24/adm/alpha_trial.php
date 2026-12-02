<?php
$sub_menu = '990300';
include_once('./_common.php');

// ── online 게시판 직접 조회 ───────────────────────────────────
$trials    = [];
$stats     = ['total'=>0,'pending'=>0,'active'=>0,'converted'=>0,'expired'=>0];
$api_ok    = false;
$memo_msg  = '';

// AJAX 상태 변경 처리
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['act']) && $_POST['act'] === 'update_status_ajax') {
    header('Content-Type: application/json; charset=utf-8');
    $wr_id   = intval($_POST['wr_id'] ?? 0);
    $new_st  = trim($_POST['status'] ?? '');
    $allowed = ['', '체험중', '전환완료', '만료', '미처리'];
    if ($wr_id && in_array($new_st, $allowed)) {
        $safe = sql_escape($new_st);
        sql_query("UPDATE g5_write_online SET wr_1 = '{$safe}', wr_last = NOW() WHERE wr_id = {$wr_id}");
        echo json_encode(['success' => true]);
    } else {
        echo json_encode(['success' => false, 'message' => '잘못된 요청']);
    }
    exit;
}

// 메모 저장 처리
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['act']) && $_POST['act'] === 'memo') {
    $wr_id = intval($_POST['wr_id'] ?? 0);
    $memo  = trim($_POST['memo'] ?? '');
    if ($wr_id && $memo !== '') {
        // g5_write_online의 wr_4 컬럼에 메모 저장 (커스텀 필드 활용)
        $safe_memo = sql_escape(strip_tags($memo));
        $sql = "UPDATE g5_write_online SET wr_4 = '{$safe_memo}', wr_last = NOW() WHERE wr_id = {$wr_id}";
        sql_query($sql);
        $memo_msg = '메모가 저장되었습니다.';
    }
}

// 상태 필터
$filter = preg_replace('/[^a-z]/', '', strtolower($_GET['filter'] ?? 'all'));

// DB에서 조회 시도 (SHOW TABLES LIKE 사용 - information_schema 금지)
$tbl_check = sql_fetch("SHOW TABLES LIKE 'g5_write_online'") ? true : false;

if ($tbl_check) {
    $week_ago = date('Y-m-d H:i:s', strtotime('-7 days'));

    // 통계 집계
    $_r = sql_fetch("SELECT COUNT(*) as cnt FROM g5_write_online WHERE wr_is_comment=0");
    $stats['total']     = (int)($_r['cnt'] ?? 0);
    $_r = sql_fetch("SELECT COUNT(*) as cnt FROM g5_write_online WHERE wr_is_comment=0 AND wr_comment=0");
    $stats['pending']   = (int)($_r['cnt'] ?? 0);
    $_r = sql_fetch("SELECT COUNT(*) as cnt FROM g5_write_online WHERE wr_is_comment=0 AND wr_1='체험중'");
    $stats['active']    = (int)($_r['cnt'] ?? 0);
    $_r = sql_fetch("SELECT COUNT(*) as cnt FROM g5_write_online WHERE wr_is_comment=0 AND wr_1='전환완료'");
    $stats['converted'] = (int)($_r['cnt'] ?? 0);
    $_r = sql_fetch("SELECT COUNT(*) as cnt FROM g5_write_online WHERE wr_is_comment=0 AND wr_1='만료'");
    $stats['expired']   = (int)($_r['cnt'] ?? 0);

    // 목록 조회 (filter)
    $where_extra = '';
    if ($filter === 'pending')   $where_extra = " AND wr_comment = 0";
    if ($filter === 'active')    $where_extra = " AND wr_1 = '체험중'";
    if ($filter === 'converted') $where_extra = " AND wr_1 = '전환완료'";
    if ($filter === 'expired')   $where_extra = " AND wr_1 = '만료'";

    $sql = "SELECT wr_id, wr_name, wr_email, wr_ip, wr_datetime, wr_comment, wr_1, wr_2, wr_3, wr_4
            FROM g5_write_online WHERE wr_is_comment=0 {$where_extra}
            ORDER BY wr_datetime DESC LIMIT 50";
    $_res = sql_query($sql);
    $trials = [];
    while ($_row = sql_fetch_array($_res)) { $trials[] = $_row; }
    $api_ok = true;
}

// ★§178 정직 원칙 — 샘플 폴백 제거됨★
//   과거엔 g5_write_online 조회 실패 시 **가짜 사업 KPI** 를 표시했다:
//     체험 739건 · 대기 45 · 진행 210 · 전환 214 · 만료 270 → 전환율 29.0%
//   여기에 가짜 고객 레코드(홍길동 hong@test.com, 김철수 '골드→플래티넘 전환')
//   까지 붙어 실제 영업 실적으로 보였다. 전환율은 사업 판단의 근거가 되는
//   숫자이므로 **지어내면 안 된다.** 조회 실패는 빈 상태 + 사유로 표시한다.
if (!$api_ok) {
    $stats = ['total'=>0,'pending'=>0,'active'=>0,'converted'=>0,'expired'=>0];
    $trials = [];
}

$conversion_rate = $stats['total'] > 0 ? round($stats['converted'] / $stats['total'] * 100, 1) : 0;

$page_title = '체험/상담 관리';
include_once('./admin.head.php');
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
.alpha-kpi-wrap { display:flex; gap:14px; margin:16px 0; flex-wrap:wrap; }
.alpha-kpi-card { flex:1; min-width:130px; background:#fff; border:1px solid #dde3ec; border-radius:8px; padding:16px 18px 12px; box-shadow:0 1px 4px rgba(0,0,0,.06); }
.alpha-kpi-card .kpi-label { font-size:11px; color:#888; font-weight:700; letter-spacing:.04em; margin-bottom:6px; }
.alpha-kpi-card .kpi-value { font-size:28px; font-weight:700; color:#222; line-height:1; }
.alpha-kpi-card .kpi-sub { font-size:11px; color:#bbb; margin-top:4px; }
.tab-wrap { display:flex; gap:4px; flex-wrap:wrap; margin-bottom:0; }
.tab-btn { padding:6px 14px; border:1px solid #dde3ec; background:#f7f9fc; cursor:pointer; font-size:12px; border-radius:4px 4px 0 0; text-decoration:none; color:#555; display:inline-block; }
.tab-btn.active { background:#4a90e2; color:#fff; border-color:#4a90e2; }
.tab-cnt { font-size:10px; background:rgba(0,0,0,.1); padding:1px 5px; border-radius:7px; margin-left:3px; }
.alpha-table { width:100%; border-collapse:collapse; font-size:13px; }
.alpha-table th { background:#f5f7fb; padding:8px 10px; text-align:left; font-weight:600; color:#555; border-bottom:1px solid #e3e6ef; }
.alpha-table td { padding:7px 10px; border-bottom:1px solid #f0f2f7; color:#333; vertical-align:middle; }
.alpha-table tr:hover td { background:#fafbff; }
.badge { display:inline-block; padding:2px 8px; border-radius:10px; font-size:11px; font-weight:600; }
.badge-green  { background:#e6f7ef; color:#1a7a4a; }
.badge-blue   { background:#e8f0fe; color:#1a56db; }
.badge-red    { background:#fde8e8; color:#b91c1c; }
.badge-gray   { background:#f3f4f6; color:#6b7280; }
.badge-orange { background:#fff3cd; color:#856404; }
.progress-wrap { background:#e8f0fe; border-radius:8px; height:6px; width:100px; display:inline-block; vertical-align:middle; }
.progress-fill { background:#1a56db; height:6px; border-radius:8px; }
.memo-form { display:flex; gap:6px; }
.memo-form input { border:1px solid #ccc; border-radius:4px; padding:4px 8px; font-size:12px; flex:1; }
.api-notice { display:inline-block; background:#fff3cd; color:#856404; font-size:11px; padding:3px 10px; border-radius:4px; margin-bottom:12px; }
</style>

<div class="local_ov2">
<h2 class="h_bbs_top"><?php echo $page_title; ?></h2>

<?php if (!$api_ok): ?><span class="api-notice">⚠️ g5_write_online 테이블 없음 — 표시할 실데이터가 없습니다 (샘플로 대체하지 않음)</span><?php endif; ?>
<?php if ($memo_msg): ?><div style="background:#e6f7ef;color:#1a7a4a;padding:8px 14px;border-radius:6px;font-size:13px;margin-bottom:10px;">✅ <?php echo htmlspecialchars($memo_msg); ?></div><?php endif; ?>

<!-- KPI -->
<div class="alpha-kpi-wrap">
    <div class="alpha-kpi-card" style="border-top:3px solid #4a90e2;">
        <div class="kpi-label">총 신청</div>
        <div class="kpi-value"><?php echo number_format($stats['total']); ?></div>
        <div class="kpi-sub">online 게시판</div>
    </div>
    <div class="alpha-kpi-card" style="border-top:3px solid #e67e22;">
        <div class="kpi-label">미답변</div>
        <div class="kpi-value" style="color:#e67e22;"><?php echo number_format($stats['pending']); ?></div>
        <div class="kpi-sub">즉시 처리 필요</div>
    </div>
    <div class="alpha-kpi-card" style="border-top:3px solid #27ae60;">
        <div class="kpi-label">체험 중</div>
        <div class="kpi-value" style="color:#27ae60;"><?php echo number_format($stats['active']); ?></div>
        <div class="kpi-sub">현재 진행</div>
    </div>
    <div class="alpha-kpi-card" style="border-top:3px solid #1a56db;">
        <div class="kpi-label">전환 완료</div>
        <div class="kpi-value" style="color:#1a56db;"><?php echo number_format($stats['converted']); ?></div>
        <div class="kpi-sub">유료 전환</div>
    </div>
    <div class="alpha-kpi-card" style="border-top:3px solid #8e44ad;">
        <div class="kpi-label">전환율</div>
        <div class="kpi-value" style="color:#8e44ad;"><?php echo $conversion_rate; ?>%</div>
        <div class="kpi-sub">
            <span class="progress-wrap"><span class="progress-fill" style="width:<?php echo min($conversion_rate,100); ?>%;"></span></span>
        </div>
    </div>
</div>

<!-- 필터 탭 -->
<div class="tab-wrap">
    <?php
    $tabs = [
        'all'       => ['label'=>'전체', 'cnt'=>$stats['total']],
        'pending'   => ['label'=>'미답변', 'cnt'=>$stats['pending']],
        'active'    => ['label'=>'체험중', 'cnt'=>$stats['active']],
        'converted' => ['label'=>'전환완료', 'cnt'=>$stats['converted']],
        'expired'   => ['label'=>'만료', 'cnt'=>$stats['expired']],
    ];
    foreach ($tabs as $key => $info):
        $active_cls = ($filter === $key || ($key === 'all' && $filter === 'all')) ? ' active' : '';
    ?>
    <a href="?filter=<?php echo $key; ?>" class="tab-btn<?php echo $active_cls; ?>">
        <?php echo $info['label']; ?><span class="tab-cnt"><?php echo $info['cnt']; ?></span>
    </a>
    <?php endforeach; ?>
</div>

<!-- 목록 테이블 -->
<div style="overflow-x:auto;margin-top:0;">
<table class="alpha-table">
    <thead>
        <tr>
            <th>No.</th><th>이름</th><th>이메일</th><th>IP</th><th>신청일</th>
            <th>만료일</th><th>등급</th><th>상태</th><th>답변</th><th>메모</th>
        </tr>
    </thead>
    <tbody>
    <?php if ($trials): foreach ($trials as $t):
        $st  = $t['wr_1'] ?: '미처리';
        $badge_cls = $st==='체험중' ? 'badge-green' : ($st==='전환완료' ? 'badge-blue' : ($st==='만료' ? 'badge-red' : 'badge-orange'));
        $replied = $t['wr_comment'] > 0;
    ?>
    <tr>
        <td style="text-align:center;color:#aaa;"><?php echo intval($t['wr_id']); ?></td>
        <td><?php echo htmlspecialchars($t['wr_name']??''); ?></td>
        <td style="font-size:11px;"><?php echo htmlspecialchars($t['wr_email']??''); ?></td>
        <td style="font-size:11px;color:#aaa;"><?php echo htmlspecialchars($t['wr_ip']??''); ?></td>
        <td style="font-size:11px;"><?php echo htmlspecialchars(substr($t['wr_datetime']??'',0,16)); ?></td>
        <td style="font-size:11px;"><?php echo htmlspecialchars($t['wr_2']??'—'); ?></td>
        <td><?php echo htmlspecialchars($t['wr_3']??'—'); ?></td>
        <td>
            <select class="status-select" data-wr-id="<?php echo intval($t['wr_id']); ?>" style="font-size:11px;padding:2px 6px;border:1px solid #ddd;border-radius:4px;cursor:pointer;">
                <option value="" <?php echo $t['wr_1']===''?'selected':'' ?>>미처리</option>
                <option value="체험중" <?php echo $t['wr_1']==='체험중'?'selected':'' ?>>체험중</option>
                <option value="전환완료" <?php echo $t['wr_1']==='전환완료'?'selected':'' ?>>전환완료</option>
                <option value="만료" <?php echo $t['wr_1']==='만료'?'selected':'' ?>>만료</option>
            </select>
        </td>
        <td style="text-align:center;"><?php echo $replied ? '<span style="color:#27ae60;">✓</span>' : '<span style="color:#e74c3c;">✗</span>'; ?></td>
        <td>
            <form method="post" class="memo-form">
                <input type="hidden" name="act" value="memo">
                <input type="hidden" name="wr_id" value="<?php echo intval($t['wr_id']); ?>">
                <input type="text" name="memo" value="<?php echo htmlspecialchars($t['wr_4']??''); ?>" placeholder="메모..." maxlength="100">
                <button type="submit" class="btn_frmline" style="white-space:nowrap;">저장</button>
            </form>
        </td>
    </tr>
    <?php endforeach; else: ?>
    <tr><td colspan="10" style="text-align:center;padding:30px;color:#aaa;">데이터가 없습니다.</td></tr>
    <?php endif; ?>
    </tbody>
</table>
</div>
</div>

<script>
// 인라인 상태 변경 AJAX
document.querySelectorAll('.status-select').forEach(function(sel) {
    var origVal = sel.value;
    sel.addEventListener('change', function() {
        var wrId = this.getAttribute('data-wr-id');
        var newStatus = this.value;
        var el = this;
        var fd = new FormData();
        fd.append('act', 'update_status_ajax');
        fd.append('wr_id', wrId);
        fd.append('status', newStatus);
        fetch('./alpha_trial.php', { method: 'POST', body: fd })
        .then(function(r){ return r.json(); })
        .then(function(d){
            if (d.success) {
                el.style.background = '#e6f7ef';
                el.setAttribute('data-orig', newStatus);
                setTimeout(function(){ el.style.background = ''; }, 1500);
            } else {
                alert('변경 실패');
                el.value = origVal;
            }
        }).catch(function(){
            alert('네트워크 오류');
            el.value = origVal;
        });
        origVal = newStatus;
    });
});
</script>

<?php include_once('./admin.tail.php'); ?>
