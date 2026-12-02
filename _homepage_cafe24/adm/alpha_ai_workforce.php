<?php
/**
 * alpha_ai_workforce.php — AI 에이전트 대시보드 v3.0
 * 풀링포레스트 스타일 오빗 + 카드 그리드
 * 2026-03-31
 */
$sub_menu = '992800';
include_once('./_common.php');

$page_title = '🤖 AI 에이전트';
include_once('./admin.head.php');

// ─── 오빗에 표시할 주요 가동 요원 (14명) ─────────────────────────────
$orbit_agents = [
    ['name'=>'자비스',         'role'=>'총괄 지휘',      'status'=>'active'],
    ['name'=>'쉬리',           'role'=>'프론트엔드',     'status'=>'active'],
    ['name'=>'닥터 스트레인지','role'=>'QA 테스트',      'status'=>'active'],
    ['name'=>'닉 퓨리',        'role'=>'뉴스 큐레이션',  'status'=>'active'],
    ['name'=>'블랙 위도우',    'role'=>'경쟁사 모니터',  'status'=>'active'],
    ['name'=>'호크아이',       'role'=>'종목 분석',      'status'=>'active'],
    ['name'=>'완다',           'role'=>'마케팅 발송',    'status'=>'active'],
    ['name'=>'그루트',         'role'=>'콘텐츠 생성',    'status'=>'active'],
    ['name'=>'해피 호건',      'role'=>'입금확인봇',     'status'=>'active'],
    ['name'=>'쿠빅',           'role'=>'CS 봇',          'status'=>'active'],
    ['name'=>'마이크로칩',     'role'=>'인프라 감시',    'status'=>'active'],
    ['name'=>'토르',           'role'=>'보안 총괄',      'status'=>'active'],
    ['name'=>'카렌',           'role'=>'토큰 감시',      'status'=>'active'],
];

// ─── 팀별 전체 요원 데이터 (27명) ─────────────────────────────────────
$teams = [
    ['team_name'=>'사령부','team_icon'=>'🎖️','agents'=>[
        ['no'=>1, 'name'=>'토니 스타크 (보스)','model'=>'인간','role'=>'CEO, 최종 결정권자','status'=>'active','reason'=>'항상'],
        ['no'=>2, 'name'=>'JARVIS (자비스)','model'=>'Claude Opus','role'=>'CEO 비서, 전체 AI 군단 지휘','status'=>'active','reason'=>'메인 에이전트 실행 중'],
    ]],
    ['team_name'=>'리뉴얼 개발팀','team_icon'=>'🛠️','agents'=>[
        ['no'=>3, 'name'=>'아이언맨','model'=>'Claude Opus','role'=>'아키텍트, 코드 리뷰','status'=>'standby','reason'=>''],
        ['no'=>4, 'name'=>'비전','model'=>'Gemini 2.5 Pro','role'=>'메인 백엔드 개발','status'=>'standby','reason'=>''],
        ['no'=>5, 'name'=>'쉬리','model'=>'Gemini 2.5 Flash','role'=>'프론트엔드 리드','status'=>'active','reason'=>'Vite 프론트 크론 2h마다'],
        ['no'=>6, 'name'=>'스파이더맨','model'=>'Copilot Claude','role'=>'코딩 어시스턴트','status'=>'standby','reason'=>''],
        ['no'=>7, 'name'=>'로켓','model'=>'Copilot GPT-4.1','role'=>'프로토타이핑','status'=>'standby','reason'=>''],
        ['no'=>8, 'name'=>'닥터 스트레인지','model'=>'Claude Sonnet','role'=>'QA/테스트 리드','status'=>'active','reason'=>'자동개발크론 (2500+ 테스트)'],
        ['no'=>9, 'name'=>'브루스 배너','model'=>'Groq Llama-70B','role'=>'데이터 처리','status'=>'standby','reason'=>''],
        ['no'=>10,'name'=>'워 머신','model'=>'Copilot GPT-4o','role'=>'빌드/배포','status'=>'standby','reason'=>''],
        ['no'=>11,'name'=>'스타로드','model'=>'OpenRouter Free','role'=>'랜딩페이지','status'=>'standby','reason'=>''],
        ['no'=>12,'name'=>'에이전트 콜슨','model'=>'Claude Sonnet','role'=>'로그인 플로우','status'=>'standby','reason'=>''],
        ['no'=>13,'name'=>'제마 시몬스','model'=>'Gemini 2.5 Flash','role'=>'증권사 API 인증','status'=>'standby','reason'=>''],
    ]],
    ['team_name'=>'전략/기획팀','team_icon'=>'📊','agents'=>[
        ['no'=>14,'name'=>'캡틴 아메리카','model'=>'Claude Opus','role'=>'전략 기획','status'=>'standby','reason'=>''],
        ['no'=>15,'name'=>'닉 퓨리','model'=>'Claude Opus','role'=>'제안서 기획','status'=>'active','reason'=>'AI 뉴스 큐레이션 2회/일'],
        ['no'=>16,'name'=>'블랙 위도우','model'=>'Claude Sonnet','role'=>'시장/영업 분석','status'=>'active','reason'=>'경쟁사 모니터링 1일 1회'],
        ['no'=>17,'name'=>'호크아이','model'=>'Gemini 2.5 Flash','role'=>'데이터 분석','status'=>'active','reason'=>'AI 종목 분석 리포트 매일 08:00'],
    ]],
    ['team_name'=>'마케팅/콘텐츠팀','team_icon'=>'🎨','agents'=>[
        ['no'=>18,'name'=>'완다','model'=>'Claude Sonnet','role'=>'콘텐츠 디렉터','status'=>'active','reason'=>'알파발송봇'],
        ['no'=>19,'name'=>'스칼렛 위치','model'=>'Gemini 2.5 Flash','role'=>'SNS 매니저','status'=>'standby','reason'=>''],
        ['no'=>20,'name'=>'발키리','model'=>'OpenRouter Qwen3','role'=>'SEO 블로거','status'=>'standby','reason'=>''],
        ['no'=>21,'name'=>'그루트','model'=>'Groq Llama-8B','role'=>'자동 게시봇','status'=>'active','reason'=>'콘텐츠팩토리 (하트비트 시 자동 생성)'],
    ]],
    ['team_name'=>'영업/CS팀','team_icon'=>'💼','agents'=>[
        ['no'=>22,'name'=>'페퍼 포츠','model'=>'Claude Sonnet','role'=>'영업 교육','status'=>'standby','reason'=>''],
        ['no'=>23,'name'=>'해피 호건','model'=>'Claude Haiku','role'=>'고객 CS','status'=>'active','reason'=>'입금확인봇'],
        ['no'=>24,'name'=>'쿠빅','model'=>'Claude Haiku','role'=>'CS 봇','status'=>'active','reason'=>'네이버톡톡 연동'],
    ]],
];

$infra_agents = [
    ['no'=>'-','name'=>'마이크로칩','model'=>'Gemini Flash','role'=>'인프라 센티넬','status'=>'active','reason'=>'30분마다 게이트웨이 감시'],
    ['no'=>'-','name'=>'카렌','model'=>'크론 감시','role'=>'토큰 감시','status'=>'active','reason'=>'2시간마다 토큰 체크'],
    ['no'=>'-','name'=>'토르','model'=>'Claude Opus','role'=>'보안 총괄','status'=>'active','reason'=>'ClawSec 보안 감시'],
];

$kpi_active = 14; $kpi_standby = 13; $kpi_total = 27;
?>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
/* ═══ Orbit Hero Section (Pooling Forest Style) ═══ */
.orbit-hero {
    background: #0f1923; border-radius: 16px; padding: 40px 20px 50px;
    margin-bottom: 30px; position: relative; overflow: hidden;
    text-align: center;
}
.orbit-hero::before {
    content: ''; position: absolute; top: 50%; left: 50%;
    width: 600px; height: 600px;
    transform: translate(-50%, -50%);
    background: radial-gradient(circle, rgba(16,185,129,.08) 0%, transparent 70%);
    pointer-events: none;
}
.orbit-title {
    font-size: 26px; font-weight: 900; color: #fff;
    margin-bottom: 4px; position: relative; z-index: 2;
}
.orbit-title span { color: #10b981; }
.orbit-subtitle {
    font-size: 14px; color: #64748b; margin-bottom: 30px;
    position: relative; z-index: 2;
}
/* orbit container */
.orbit-container {
    position: relative; width: 100%; max-width: 560px;
    aspect-ratio: 1/1; margin: 0 auto;
}
/* rings */
.orbit-ring {
    position: absolute; top: 50%; left: 50%;
    border: 1px dashed rgba(100,116,139,.3); border-radius: 50%;
    transform: translate(-50%,-50%);
}
.orbit-ring-outer { width: 92%; height: 92%; }
.orbit-ring-inner { width: 56%; height: 56%; border-style: dotted; opacity: .5; }
/* CEO center */
.orbit-ceo {
    position: absolute; top: 50%; left: 50%;
    transform: translate(-50%,-50%);
    width: 90px; height: 90px; border-radius: 50%;
    background: linear-gradient(135deg, #10b981, #059669);
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    box-shadow: 0 0 40px rgba(16,185,129,.4);
    z-index: 10;
}
.orbit-ceo .ceo-label { color: #fff; font-size: 10px; font-weight: 700; opacity: .8; }
.orbit-ceo .ceo-name { color: #fff; font-size: 16px; font-weight: 900; }
/* agent nodes */
.orbit-node {
    position: absolute; transform: translate(-50%,-50%); z-index: 5;
    text-align: center; width: 80px;
}
.orbit-dot {
    width: 44px; height: 44px; border-radius: 50%; margin: 0 auto 4px;
    border: 2px solid rgba(16,185,129,.5);
    background: rgba(16,185,129,.12);
    display: flex; align-items: center; justify-content: center;
    transition: transform .2s, box-shadow .2s;
}
.orbit-dot:hover { transform: scale(1.2); box-shadow: 0 0 16px rgba(16,185,129,.4); }
.orbit-dot-icon { font-size: 14px; color: #10b981; font-weight: 700; }
.orbit-name { font-size: 10px; font-weight: 700; color: #e2e8f0; white-space: nowrap; }
.orbit-role { font-size: 8px; color: #64748b; white-space: nowrap; }
/* SVG lines */
.orbit-svg {
    position: absolute; top: 0; left: 0; width: 100%; height: 100%;
    pointer-events: none; z-index: 1;
}
.orbit-svg line { stroke: rgba(16,185,129,.15); stroke-width: 1; }
/* count text */
.orbit-count {
    position: absolute; bottom: 18%; left: 50%; transform: translateX(-50%);
    z-index: 10; text-align: center;
}
.orbit-count-num { font-size: 36px; font-weight: 900; color: #fff; }
.orbit-count-num span { color: #10b981; }
.orbit-count-label { font-size: 12px; color: #94a3b8; }
.orbit-status-line {
    font-size: 12px; color: #64748b; margin-top: 6px;
    position: relative; z-index: 2;
}
.orbit-status-line::before { content: '•'; color: #10b981; margin-right: 6px; }

/* ═══ Card Section Below ═══ */
.aw-page { padding: 0 0 40px; }
.aw-kpi { display:flex; gap:14px; flex-wrap:wrap; margin-bottom:24px; }
.aw-kpi-card { flex:1; min-width:110px; background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:16px 18px; text-align:center; box-shadow:0 2px 10px rgba(0,0,0,.05); }
.aw-kpi-card .kn { font-size:34px; font-weight:900; line-height:1; }
.aw-kpi-card .kl { font-size:10px; font-weight:700; text-transform:uppercase; letter-spacing:.06em; margin-top:4px; color:#64748b; }
.kpi-a .kn { color:#10b981; }
.kpi-s .kn { color:#f59e0b; }
.kpi-t .kn { color:#6366f1; }
.aw-sec { font-size:16px; font-weight:800; color:#1e293b; margin:24px 0 12px; padding-bottom:6px; border-bottom:3px solid #6366f1; display:flex; align-items:center; gap:8px; }
.aw-sec-infra { border-color:#0ea5e9; }
.aw-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(260px,1fr)); gap:12px; }
.aw-card { background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:14px 16px; box-shadow:0 2px 10px rgba(0,0,0,.04); position:relative; overflow:hidden; transition:transform .15s; }
.aw-card:hover { transform:translateY(-2px); box-shadow:0 6px 20px rgba(0,0,0,.08); }
.aw-card.st-active { border-top:3px solid #10b981; }
.aw-card.st-standby { border-top:3px solid #f59e0b; }
.aw-card.st-infra { border-top:3px solid #0ea5e9; }
.aw-ch { display:flex; align-items:flex-start; justify-content:space-between; margin-bottom:8px; gap:6px; }
.aw-ch-l { flex:1; min-width:0; }
.aw-c-no { font-size:9px; color:#94a3b8; font-weight:600; }
.aw-c-name { font-size:14px; font-weight:800; color:#1e293b; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.aw-c-model { font-size:10px; color:#94a3b8; margin-top:1px; }
.aw-badge { display:inline-flex; align-items:center; gap:4px; font-size:10px; font-weight:700; padding:3px 8px; border-radius:20px; white-space:nowrap; flex-shrink:0; }
.b-a { background:rgba(16,185,129,.12); color:#059669; }
.b-s { background:rgba(245,158,11,.12); color:#d97706; }
.aw-div { height:1px; background:#e2e8f0; margin:8px 0; }
.aw-body { font-size:11px; color:#64748b; display:flex; flex-direction:column; gap:4px; }
.aw-r { display:flex; gap:6px; }
.aw-rl { font-weight:700; color:#1e293b; min-width:35px; flex-shrink:0; }
.aw-rr { color:#6366f1; font-style:italic; }
@media(max-width:600px){
    .orbit-container { max-width: 320px; }
    .orbit-ceo { width: 64px; height: 64px; }
    .orbit-ceo .ceo-name { font-size: 12px; }
    .orbit-node { width: 60px; }
    .orbit-dot { width: 32px; height: 32px; }
    .orbit-name { font-size: 8px; }
    .aw-grid { grid-template-columns:1fr; }
}
</style>

<div class="local_ov2">

<!-- ═══════════════ ORBIT HERO ═══════════════ -->
<div class="orbit-hero">
    <div class="orbit-title">AI 직원이 일하는 회사<br><span>대표님은 지시만 하세요.</span></div>
    <div class="orbit-subtitle">알파시스템 AI 에이전트 실시간 현황</div>

    <div class="orbit-container">
        <!-- Rings -->
        <div class="orbit-ring orbit-ring-outer"></div>
        <div class="orbit-ring orbit-ring-inner"></div>

        <!-- SVG connection lines -->
        <svg class="orbit-svg" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">
            <?php
            $cx = 50; $cy = 50;
            $count = count($orbit_agents);
            for ($i = 0; $i < $count; $i++) {
                $angle = ($i / $count) * 2 * M_PI - M_PI / 2;
                $r = 42;
                $x = $cx + $r * cos($angle);
                $y = $cy + $r * sin($angle);
                echo "<line x1=\"{$cx}\" y1=\"{$cy}\" x2=\"{$x}\" y2=\"{$y}\"/>";
            }
            ?>
        </svg>

        <!-- CEO Center -->
        <div class="orbit-ceo">
            <div class="ceo-label">CEO</div>
            <div class="ceo-name">토니</div>
        </div>

        <!-- Agent Nodes -->
        <?php
        $count = count($orbit_agents);
        for ($i = 0; $i < $count; $i++) {
            $a = $orbit_agents[$i];
            $angle = ($i / $count) * 2 * M_PI - M_PI / 2;
            $r = 42; // percentage from center
            $left = 50 + $r * cos($angle);
            $top  = 50 + $r * sin($angle);
            $initials = mb_substr($a['name'], 0, 1);
        ?>
        <div class="orbit-node" style="left:<?php echo round($left,1); ?>%;top:<?php echo round($top,1); ?>%;">
            <div class="orbit-dot"><span class="orbit-dot-icon"><?php echo $initials; ?></span></div>
            <div class="orbit-name"><?php echo htmlspecialchars($a['name']); ?></div>
            <div class="orbit-role"><?php echo htmlspecialchars($a['role']); ?></div>
        </div>
        <?php } ?>
    </div>

    <!-- Count -->
    <div style="margin-top:16px;">
        <span style="font-size:40px;font-weight:900;color:#fff;"><?php echo $kpi_active; ?></span>
        <span style="font-size:16px;color:#94a3b8;">명의 AI 직원 운영 중</span>
    </div>
    <div class="orbit-status-line">자비스가 전체 시스템을 지휘하는 중...</div>
</div>

<!-- ═══════════════ DETAIL CARDS ═══════════════ -->
<div class="aw-page">

    <div class="aw-kpi">
        <div class="aw-kpi-card kpi-a"><div class="kn">🟢 <?php echo $kpi_active; ?></div><div class="kl">가동중</div></div>
        <div class="aw-kpi-card kpi-s"><div class="kn">🟡 <?php echo $kpi_standby; ?></div><div class="kl">대기</div></div>
        <div class="aw-kpi-card kpi-t"><div class="kn"><?php echo $kpi_total; ?></div><div class="kl">총 요원</div></div>
    </div>

    <?php foreach ($teams as $team): ?>
    <div class="aw-sec"><?php echo $team['team_icon']; ?> <?php echo htmlspecialchars($team['team_name']); ?> <span style="font-size:12px;font-weight:500;color:#94a3b8;margin-left:4px;">(<?php echo count($team['agents']); ?>명)</span></div>
    <div class="aw-grid">
        <?php foreach ($team['agents'] as $a):
            $act = $a['status']==='active';
        ?>
        <div class="aw-card <?php echo $act?'st-active':'st-standby'; ?>">
            <div class="aw-ch">
                <div class="aw-ch-l">
                    <div class="aw-c-no">#<?php echo $a['no']; ?></div>
                    <div class="aw-c-name"><?php echo htmlspecialchars($a['name']); ?></div>
                    <div class="aw-c-model"><?php echo htmlspecialchars($a['model']); ?></div>
                </div>
                <span class="aw-badge <?php echo $act?'b-a':'b-s'; ?>"><?php echo $act?'🟢 가동중':'🟡 대기'; ?></span>
            </div>
            <div class="aw-div"></div>
            <div class="aw-body">
                <div class="aw-r"><span class="aw-rl">역할</span><span><?php echo htmlspecialchars($a['role']); ?></span></div>
                <?php if(!empty($a['reason'])): ?>
                <div class="aw-r"><span class="aw-rl">근거</span><span class="aw-rr"><?php echo htmlspecialchars($a['reason']); ?></span></div>
                <?php endif; ?>
            </div>
        </div>
        <?php endforeach; ?>
    </div>
    <?php endforeach; ?>

    <div class="aw-sec aw-sec-infra">🔧 인프라 지원 <span style="font-size:12px;font-weight:500;color:#94a3b8;margin-left:4px;">(<?php echo count($infra_agents); ?>명)</span></div>
    <div class="aw-grid">
        <?php foreach ($infra_agents as $a): ?>
        <div class="aw-card st-infra">
            <div class="aw-ch">
                <div class="aw-ch-l">
                    <div class="aw-c-no">인프라</div>
                    <div class="aw-c-name"><?php echo htmlspecialchars($a['name']); ?></div>
                    <div class="aw-c-model"><?php echo htmlspecialchars($a['model']); ?></div>
                </div>
                <span class="aw-badge b-a">🟢 가동중</span>
            </div>
            <div class="aw-div"></div>
            <div class="aw-body">
                <div class="aw-r"><span class="aw-rl">역할</span><span><?php echo htmlspecialchars($a['role']); ?></span></div>
                <div class="aw-r"><span class="aw-rl">근거</span><span class="aw-rr"><?php echo htmlspecialchars($a['reason']); ?></span></div>
            </div>
        </div>
        <?php endforeach; ?>
    </div>

</div>
</div>

<?php include_once('./admin.tail.php'); ?>
