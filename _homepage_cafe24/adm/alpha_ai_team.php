<?php
/**
 * alpha_ai_team.php — AI팀 레지스트리(SSOT) 뷰어
 * 백엔드 GET /api/admin/ai-team 을 읽어 프로그램 어드민과 항상 싱크되는 공통 화면.
 * §178 정직: status(active/planned/blocked)를 그대로 표시 — 허수를 실재처럼 만들지 않는다.
 * 2026-07-11
 */
$sub_menu = '992810';
include_once('./_common.php');
include_once(dirname(__FILE__) . '/_alpha_api_helper.php');

$api_base_url = defined('ALPHA_API_URL') ? ALPHA_API_URL : 'http://localhost:8000';

// ── SSOT 호출 (X-Admin-Server-Token 은 헬퍼가 자동 첨부) ───────────────
$ai_team   = alpha_api_get_json('/api/admin/ai-team', 6);
$api_ok    = ($ai_team !== null && is_array($ai_team));
$reg_error = $api_ok ? (isset($ai_team['error']) ? $ai_team['error'] : null) : null;

$version = $api_ok ? (isset($ai_team['version']) ? $ai_team['version'] : null) : null;
$summary = $api_ok && isset($ai_team['summary']) && is_array($ai_team['summary']) ? $ai_team['summary'] : [];
$teams   = $api_ok && isset($ai_team['teams'])   && is_array($ai_team['teams'])   ? $ai_team['teams']   : [];
$agents  = $api_ok && isset($ai_team['agents'])  && is_array($ai_team['agents'])  ? $ai_team['agents']  : [];
$crons   = $api_ok && isset($ai_team['crons'])   && is_array($ai_team['crons'])   ? $ai_team['crons']   : [];
$units   = $api_ok && isset($ai_team['units'])   && is_array($ai_team['units'])   ? $ai_team['units']   : [];

// 에이전트 id → 객체 인덱스
$agent_by_id = [];
foreach ($agents as $ag) {
    if (isset($ag['id'])) $agent_by_id[$ag['id']] = $ag;
}

// ── 팀 키 → 한글 라벨/아이콘 (미정의 키는 원문 그대로 — 억지 매핑 금지) ──
$team_labels = [
    'orchestrator' => ['label' => '오케스트레이션 (사령탑)', 'icon' => '🎖️'],
    'dev'          => ['label' => '개발팀',                 'icon' => '🛠️'],
    'ops'          => ['label' => '운영팀',                 'icon' => '💼'],
    'shared'       => ['label' => '공용',                   'icon' => '🔗'],
];
function ait_team_label($key, $labels) {
    if (isset($labels[$key])) return $labels[$key];
    return ['label' => $key, 'icon' => '📁'];
}

// ── status → 뱃지 클래스/문구 (active 초록·planned 회색·blocked 빨강) ──
function ait_status($status) {
    switch ($status) {
        case 'active':  return ['cls' => 'ait-active',  'dot' => 'ait-dot-active',  'txt' => '🟢 가동'];
        case 'planned': return ['cls' => 'ait-planned', 'dot' => 'ait-dot-planned', 'txt' => '⚪ 계획'];
        case 'blocked': return ['cls' => 'ait-blocked', 'dot' => 'ait-dot-blocked', 'txt' => '🔴 차단'];
        default:        return ['cls' => 'ait-unknown', 'dot' => 'ait-dot-unknown', 'txt' => '❔ ' . htmlspecialchars((string)$status)];
    }
}

$page_title = 'AI팀 (SSOT)';
include_once('./admin.head.php');
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
.ait-wrap { max-width:1040px; margin:0 auto; padding:20px 16px; }
.ait-head { margin-bottom:18px; }
.ait-head h2 { font-size:20px; font-weight:800; margin:0 0 4px; color:#0f1b2d; }
.ait-head .ait-sub { color:#8a94a6; font-size:13px; }
.ait-head .ait-meta { margin-top:8px; font-size:11px; color:#8a94a6; display:flex; flex-wrap:wrap; gap:6px 14px; align-items:center; }
.ait-ver { display:inline-block; background:#f1f0f3; color:#8E0A23; font-weight:700; padding:2px 9px; border-radius:20px; font-size:11px; }

/* 알림/에러 */
.ait-alert { padding:12px 16px; border-radius:8px; font-size:13px; margin-bottom:16px; line-height:1.6; }
.ait-alert-err  { background:#fde8e8; color:#8E0A23; border:1px solid #f5c6cb; }
.ait-alert-warn { background:#fff3cd; color:#856404; border:1px solid #ffe08a; }
.ait-alert code { background:rgba(0,0,0,.06); padding:1px 5px; border-radius:3px; font-size:12px; }

/* 요약 KPI */
.ait-kpi { display:flex; gap:12px; flex-wrap:wrap; margin-bottom:24px; }
.ait-kpi-card { flex:1; min-width:98px; background:#fff; border:1px solid #e2e6ee; border-radius:12px; padding:15px 10px; text-align:center; box-shadow:0 2px 8px rgba(15,27,45,.04); }
.ait-kpi-card .kn { font-size:30px; font-weight:900; line-height:1; }
.ait-kpi-card .kl { font-size:10px; font-weight:700; letter-spacing:.04em; margin-top:5px; color:#8a94a6; }
.k-total .kn { color:#16324f; }
.k-active .kn { color:#1a7a4a; }
.k-planned .kn { color:#6b7280; }
.k-blocked .kn { color:#b91c1c; }
.k-cron .kn { color:#8E0A23; }
.k-unit .kn { color:#16324f; }

/* 섹션 */
.ait-sec { font-size:15px; font-weight:800; color:#16324f; margin:26px 0 12px; padding-bottom:7px; border-bottom:3px solid #8E0A23; display:flex; align-items:center; gap:8px; }
.ait-sec .cnt { font-size:12px; font-weight:600; color:#8a94a6; }

/* 팀 그룹 */
.ait-team-block { margin-bottom:18px; }
.ait-team-title { font-size:13px; font-weight:800; color:#16324f; margin:16px 0 10px; display:flex; align-items:center; gap:7px; }
.ait-team-title .cnt { font-size:11px; font-weight:500; color:#8a94a6; }

/* 카드 그리드 */
.ait-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(280px,1fr)); gap:12px; }
.ait-card { background:#fff; border:1px solid #e2e6ee; border-radius:12px; padding:14px 16px; box-shadow:0 2px 8px rgba(15,27,45,.04); border-left:4px solid #cbd2df; }
.ait-card.ait-active  { border-left-color:#1a7a4a; }
.ait-card.ait-planned { border-left-color:#9aa3b2; }
.ait-card.ait-blocked { border-left-color:#b91c1c; }
.ait-card.ait-unknown { border-left-color:#cbd2df; }
.ait-ch { display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin-bottom:8px; }
.ait-name { font-size:14px; font-weight:800; color:#16324f; line-height:1.35; }
.ait-unit { font-size:11px; color:#8a94a6; margin-top:2px; }
.ait-badge { display:inline-flex; align-items:center; font-size:11px; font-weight:700; padding:3px 9px; border-radius:20px; white-space:nowrap; flex-shrink:0; }
.ait-badge.ait-active  { background:#e6f7ef; color:#1a7a4a; }
.ait-badge.ait-planned { background:#f1f3f6; color:#5b6472; }
.ait-badge.ait-blocked { background:#fde8e8; color:#b91c1c; }
.ait-badge.ait-unknown { background:#f1f3f6; color:#6b7280; }
.ait-div { height:1px; background:#eef0f5; margin:9px 0; }
.ait-row { font-size:12px; color:#4a5568; display:flex; gap:7px; margin-bottom:5px; line-height:1.5; }
.ait-rl { font-weight:700; color:#16324f; min-width:44px; flex-shrink:0; }
.ait-runtime { display:inline-block; font-size:10px; font-weight:700; padding:2px 7px; border-radius:4px; background:#eef2f9; color:#16324f; }
.ait-chips { display:flex; flex-wrap:wrap; gap:4px; margin-top:2px; }
.ait-chip { font-size:10px; background:#f5f6f9; color:#5b6472; border:1px solid #e6e9f0; padding:1px 7px; border-radius:12px; }
.ait-notes { font-size:11px; color:#8a94a6; margin-top:8px; line-height:1.55; font-style:italic; }

/* 크론 테이블 */
.ait-cron-tbl { width:100%; border-collapse:collapse; background:#fff; border:1px solid #e2e6ee; border-radius:10px; overflow:hidden; font-size:12px; }
.ait-cron-tbl th { background:#f7f8fb; color:#16324f; font-weight:700; text-align:left; padding:9px 12px; border-bottom:1px solid #e2e6ee; font-size:11px; }
.ait-cron-tbl td { padding:10px 12px; border-bottom:1px solid #eef0f5; vertical-align:top; color:#4a5568; }
.ait-cron-tbl tr:last-child td { border-bottom:none; }
.ait-cron-name { font-weight:700; color:#16324f; }
.ait-cron-cmd { font-family:Consolas,monospace; font-size:10px; color:#6b7280; word-break:break-all; margin-top:4px; }
.ait-fixref { font-size:10px; color:#8E0A23; font-weight:700; }

/* 사업부 */
.ait-unit-card { background:#fff; border:1px solid #e2e6ee; border-radius:10px; padding:13px 16px; margin-bottom:10px; box-shadow:0 1px 4px rgba(15,27,45,.03); }
.ait-unit-name { font-size:13px; font-weight:800; color:#16324f; margin-bottom:4px; }
.ait-unit-sum { font-size:12px; color:#5b6472; line-height:1.6; }
.ait-unit-owner { font-size:11px; color:#8a94a6; margin-top:6px; }
.ait-empty { color:#8a94a6; font-size:13px; padding:14px; background:#f7f8fb; border-radius:8px; }

@media(max-width:600px){ .ait-grid { grid-template-columns:1fr; } .ait-cron-tbl { display:block; overflow-x:auto; white-space:nowrap; } }
</style>

<div class="ait-wrap">

<div class="ait-head">
    <h2>🤖 AI팀 레지스트리 <span style="font-size:12px;font-weight:700;color:#8E0A23;">SSOT</span></h2>
    <div class="ait-sub">홈페이지 어드민 · 프로그램 어드민이 <strong>GET /api/admin/ai-team</strong> 하나를 읽어 항상 싱크됩니다.</div>
    <div class="ait-meta">
        <?php if ($version): ?><span class="ait-ver">v<?php echo htmlspecialchars($version); ?></span><?php endif; ?>
        <span>API: <?php echo htmlspecialchars($api_base_url); ?></span>
        <span>· 정직(§178): status 를 가공 없이 표시 — 계획/차단을 실재처럼 표시하지 않음</span>
    </div>
</div>

<?php if (!$api_ok): ?>
    <div class="ait-alert ait-alert-err">
        <strong>⚠️ AI팀 API 미연결 — 데이터를 표시할 수 없습니다.</strong><br>
        <code>GET <?php echo htmlspecialchars($api_base_url); ?>/api/admin/ai-team</code> 응답 없음/오류(401 인증 실패, 서버 미기동, 타임아웃 등).<br>
        <span style="color:#8a94a6;">가짜 데이터를 대신 표시하지 않습니다. <code>data/alpha_env.php</code> 의 <code>ALPHA_API_URL</code> / <code>ALPHA_ADMIN_SERVER_TOKEN</code> 및 백엔드 기동 상태를 확인하세요.</span>
    </div>
<?php else: ?>

    <?php if ($reg_error): ?>
    <div class="ait-alert ait-alert-warn">
        <strong>⚠️ 레지스트리 로드 경고:</strong> <?php echo htmlspecialchars($reg_error); ?><br>
        <span style="color:#8a94a6;">백엔드가 정본 파일(ai_team_registry.json)을 읽지 못했습니다. 아래 수치는 비어 있을 수 있습니다.</span>
    </div>
    <?php endif; ?>

    <!-- ── 요약 KPI ───────────────────────────────── -->
    <div class="ait-kpi">
        <div class="ait-kpi-card k-total"><div class="kn"><?php echo isset($summary['total']) ? (int)$summary['total'] : 0; ?></div><div class="kl">총 에이전트</div></div>
        <div class="ait-kpi-card k-active"><div class="kn"><?php echo isset($summary['active']) ? (int)$summary['active'] : 0; ?></div><div class="kl">🟢 가동</div></div>
        <div class="ait-kpi-card k-planned"><div class="kn"><?php echo isset($summary['planned']) ? (int)$summary['planned'] : 0; ?></div><div class="kl">⚪ 계획</div></div>
        <div class="ait-kpi-card k-blocked"><div class="kn"><?php echo isset($summary['blocked']) ? (int)$summary['blocked'] : 0; ?></div><div class="kl">🔴 차단</div></div>
        <div class="ait-kpi-card k-cron"><div class="kn"><?php echo isset($summary['crons']) ? (int)$summary['crons'] : 0; ?></div><div class="kl">크론</div></div>
        <div class="ait-kpi-card k-unit"><div class="kn"><?php echo isset($summary['units']) ? (int)$summary['units'] : 0; ?></div><div class="kl">사업부</div></div>
    </div>

    <!-- ── 팀별 에이전트 ───────────────────────────── -->
    <div class="ait-sec">👥 팀별 에이전트 <span class="cnt">(<?php echo count($agents); ?>명)</span></div>

    <?php
    // 어떤 팀에도 매핑되지 않은 에이전트를 잡기 위한 표시 집합
    $rendered_ids = [];
    if (!empty($teams)):
        foreach ($teams as $team_key => $member_ids):
            if (!is_array($member_ids)) $member_ids = [];
            $tl = ait_team_label($team_key, $team_labels);
    ?>
    <div class="ait-team-block">
        <div class="ait-team-title"><?php echo $tl['icon']; ?> <?php echo htmlspecialchars($tl['label']); ?> <span class="cnt">(<?php echo count($member_ids); ?>명)</span></div>
        <?php if (empty($member_ids)): ?>
            <div class="ait-empty">이 팀에 등록된 에이전트가 없습니다.</div>
        <?php else: ?>
        <div class="ait-grid">
            <?php foreach ($member_ids as $mid):
                if (!isset($agent_by_id[$mid])) {
                    // 레지스트리 불일치 — 정직하게 표시
                    echo '<div class="ait-card ait-unknown"><div class="ait-name">'.htmlspecialchars($mid).'</div><div class="ait-notes">⚠️ teams 에는 있으나 agents 목록에 정의 없음 (레지스트리 불일치)</div></div>';
                    continue;
                }
                $ag = $agent_by_id[$mid];
                $rendered_ids[$mid] = true;
                $st = ait_status(isset($ag['status']) ? $ag['status'] : '');
            ?>
            <div class="ait-card <?php echo $st['cls']; ?>">
                <div class="ait-ch">
                    <div>
                        <div class="ait-name"><?php echo htmlspecialchars(isset($ag['character']) ? $ag['character'] : $ag['id']); ?></div>
                        <?php if (!empty($ag['unit'])): ?><div class="ait-unit">📍 <?php echo htmlspecialchars($ag['unit']); ?></div><?php endif; ?>
                    </div>
                    <span class="ait-badge <?php echo $st['cls']; ?>"><?php echo $st['txt']; ?></span>
                </div>
                <div class="ait-div"></div>
                <?php if (!empty($ag['role'])): ?>
                <div class="ait-row"><span class="ait-rl">역할</span><span><?php echo htmlspecialchars($ag['role']); ?></span></div>
                <?php endif; ?>
                <?php if (!empty($ag['runtime'])): ?>
                <div class="ait-row"><span class="ait-rl">런타임</span><span class="ait-runtime"><?php echo htmlspecialchars($ag['runtime']); ?></span></div>
                <?php endif; ?>
                <?php if (!empty($ag['triggers']) && is_array($ag['triggers'])): ?>
                <div class="ait-row"><span class="ait-rl">트리거</span>
                    <span class="ait-chips">
                        <?php foreach ($ag['triggers'] as $trg): ?><span class="ait-chip"><?php echo htmlspecialchars($trg); ?></span><?php endforeach; ?>
                    </span>
                </div>
                <?php endif; ?>
                <?php if (!empty($ag['notes'])): ?>
                <div class="ait-notes"><?php echo htmlspecialchars($ag['notes']); ?></div>
                <?php endif; ?>
            </div>
            <?php endforeach; ?>
        </div>
        <?php endif; ?>
    </div>
    <?php
        endforeach;
    endif;

    // teams 맵 밖의 에이전트(있다면) — 정직하게 별도 표시
    $orphans = [];
    foreach ($agents as $ag) {
        if (isset($ag['id']) && empty($rendered_ids[$ag['id']])) $orphans[] = $ag;
    }
    if (!empty($orphans)):
    ?>
    <div class="ait-team-block">
        <div class="ait-team-title">📁 팀 미지정 <span class="cnt">(<?php echo count($orphans); ?>명 · teams 맵에 없음)</span></div>
        <div class="ait-grid">
            <?php foreach ($orphans as $ag):
                $st = ait_status(isset($ag['status']) ? $ag['status'] : '');
            ?>
            <div class="ait-card <?php echo $st['cls']; ?>">
                <div class="ait-ch">
                    <div>
                        <div class="ait-name"><?php echo htmlspecialchars(isset($ag['character']) ? $ag['character'] : $ag['id']); ?></div>
                        <?php if (!empty($ag['unit'])): ?><div class="ait-unit">📍 <?php echo htmlspecialchars($ag['unit']); ?></div><?php endif; ?>
                    </div>
                    <span class="ait-badge <?php echo $st['cls']; ?>"><?php echo $st['txt']; ?></span>
                </div>
                <div class="ait-div"></div>
                <?php if (!empty($ag['role'])): ?><div class="ait-row"><span class="ait-rl">역할</span><span><?php echo htmlspecialchars($ag['role']); ?></span></div><?php endif; ?>
                <?php if (!empty($ag['notes'])): ?><div class="ait-notes"><?php echo htmlspecialchars($ag['notes']); ?></div><?php endif; ?>
            </div>
            <?php endforeach; ?>
        </div>
    </div>
    <?php endif; ?>

    <?php if (empty($agents)): ?>
        <div class="ait-empty">등록된 에이전트가 없습니다.</div>
    <?php endif; ?>

    <!-- ── 크론(자동화 스케줄) ─────────────────────── -->
    <div class="ait-sec">⏱️ 크론 자동화 <span class="cnt">(<?php echo count($crons); ?>건)</span></div>
    <?php if (empty($crons)): ?>
        <div class="ait-empty">등록된 크론이 없습니다.</div>
    <?php else: ?>
    <table class="ait-cron-tbl">
        <thead><tr><th>이름 / 명령</th><th>스케줄</th><th>런타임</th><th>상태</th><th>수정 참조</th></tr></thead>
        <tbody>
        <?php foreach ($crons as $c):
            $st = ait_status(isset($c['status']) ? $c['status'] : '');
        ?>
        <tr>
            <td>
                <div class="ait-cron-name"><?php echo htmlspecialchars(isset($c['name']) ? $c['name'] : '(이름 없음)'); ?></div>
                <?php if (!empty($c['command'])): ?><div class="ait-cron-cmd"><?php echo htmlspecialchars($c['command']); ?></div><?php endif; ?>
            </td>
            <td><?php echo htmlspecialchars(isset($c['schedule']) ? $c['schedule'] : '—'); ?></td>
            <td><?php echo !empty($c['runtime']) ? '<span class="ait-runtime">'.htmlspecialchars($c['runtime']).'</span>' : '—'; ?></td>
            <td><span class="ait-badge <?php echo $st['cls']; ?>"><?php echo $st['txt']; ?></span></td>
            <td><?php echo !empty($c['fixRef']) ? '<span class="ait-fixref">'.htmlspecialchars($c['fixRef']).'</span>' : '—'; ?></td>
        </tr>
        <?php endforeach; ?>
        </tbody>
    </table>
    <?php endif; ?>

    <!-- ── 사업부 ─────────────────────────────────── -->
    <div class="ait-sec">🏢 사업부 <span class="cnt">(<?php echo count($units); ?>개)</span></div>
    <?php if (empty($units)): ?>
        <div class="ait-empty">등록된 사업부가 없습니다.</div>
    <?php else: ?>
        <?php foreach ($units as $u):
            $owner_id = isset($u['agentId']) ? $u['agentId'] : '';
            $owner_name = ($owner_id && isset($agent_by_id[$owner_id]) && !empty($agent_by_id[$owner_id]['character']))
                          ? $agent_by_id[$owner_id]['character'] : $owner_id;
        ?>
        <div class="ait-unit-card">
            <div class="ait-unit-name">🏢 <?php echo htmlspecialchars(isset($u['name']) ? $u['name'] : '(이름 없음)'); ?></div>
            <?php if (!empty($u['summary'])): ?><div class="ait-unit-sum"><?php echo htmlspecialchars($u['summary']); ?></div><?php endif; ?>
            <?php if ($owner_name): ?><div class="ait-unit-owner">담당: <?php echo htmlspecialchars($owner_name); ?></div><?php endif; ?>
        </div>
        <?php endforeach; ?>
    <?php endif; ?>

<?php endif; // api_ok ?>

</div>

<?php include_once('./admin.tail.php'); ?>
