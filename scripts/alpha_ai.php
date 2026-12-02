<?php
$sub_menu = "990500";
include_once('./_common.php');

auth_check($auth['990500']);

$g5['title'] = 'AI 리포트 — 대형주 + 소형주';
include_once('./admin.head.php');

// ─── Mock 데이터 ───────────────────────────────────────────────
$today = date('Y-m-d');
$today_display = date('Y년 m월 d일 (D)', strtotime($today));

$market_summary = [
    'kospi'       => ['index' => '2,587.43', 'change' => '+18.72', 'pct' => '+0.73%', 'dir' => 'up'],
    'kosdaq'      => ['index' => '745.18',   'change' => '+3.41',  'pct' => '+0.46%', 'dir' => 'up'],
    'sentiment'   => '강세',
    'sentiment_color' => '#28a745',
    'issues' => [
        '🇺🇸 미 연준 금리 동결 발표 — 시장 안도 랠리, 외국인 순매수 전환.',
        '💾 HBM3E 공급 부족 심화 — 반도체 섹터 전반 모멘텀 강화.',
        '🚗 현대차 전기차 미국 공장 증설 확정 — 완성차·부품 동반 상승 기대.',
    ],
];

$large_caps = [
    [
        'name'       => '삼성전자',
        'code'       => '005930',
        'price'      => '78,300',
        'change'     => '+1,200',
        'change_pct' => '+1.56%',
        'signal_dir' => 'up',
        'judge'      => 'BUY',
        'confidence' => 83,
        'signals'    => ['모멘텀', 'RSI', 'MACD', 'EMA'],
        'signal_ok'  => [true, true, true, true],
        'reason'     => '외국인 3거래일 연속 순매수(총 4,200억), HBM3E 공급 계약 체결 임박.<br>주가 60일 이평선 돌파 후 거래량 동반 상승 — 기술적 추세 전환 확인.<br>목표가 증권사 평균 92,000원, 현 주가 대비 17% 상승 여력.',
    ],
    [
        'name'       => 'SK하이닉스',
        'code'       => '000660',
        'price'      => '195,500',
        'change'     => '-500',
        'change_pct' => '-0.26%',
        'signal_dir' => 'down',
        'judge'      => 'HOLD',
        'confidence' => 50,
        'signals'    => ['모멘텀', 'RSI', 'MACD', 'EMA'],
        'signal_ok'  => [true, false, false, true],
        'reason'     => '미중 반도체 수출 규제 리스크 재부각 — 중국향 HBM 수출 제한 가능성.<br>단기 RSI 68로 과매수 구간 진입, MACD 데드크로스 임박.<br>중장기 AI 수요 기대감은 유효하나 단기 관망 전략 권고.',
    ],
    [
        'name'       => 'NAVER',
        'code'       => '035420',
        'price'      => '214,000',
        'change'     => '+4,500',
        'change_pct' => '+2.15%',
        'signal_dir' => 'up',
        'judge'      => 'BUY',
        'confidence' => 67,
        'signals'    => ['모멘텀', 'RSI', 'MACD', 'EMA'],
        'signal_ok'  => [true, true, false, true],
        'reason'     => 'AI 검색(클로바X) MAU 1,200만 돌파, 광고 매출 연동 성장 가시화.<br>클라우드 B2B 계약 전년比 43% 증가, 하이퍼클로바X 기업 도입 확산.<br>외국인 수급 개선 중, MACD 골든크로스 예상 시점 3~5일 내.',
    ],
    [
        'name'       => '현대차',
        'code'       => '005380',
        'price'      => '243,000',
        'change'     => '+3,000',
        'change_pct' => '+1.25%',
        'signal_dir' => 'up',
        'judge'      => 'BUY',
        'confidence' => 72,
        'signals'    => ['모멘텀', 'RSI', 'MACD', 'EMA'],
        'signal_ok'  => [true, true, true, false],
        'reason'     => '미국 아이오닉9 사전 예약 48시간 내 완판 — 글로벌 전기차 수요 견조 확인.<br>미국 조지아 공장 증설로 IRA 세액 공제 혜택 극대화, 원가 경쟁력 향상.<br>PER 5.8배로 글로벌 완성차 대비 현저한 저평가 구간.',
    ],
    [
        'name'       => 'LG에너지솔루션',
        'code'       => '373220',
        'price'      => '352,000',
        'change'     => '-8,500',
        'change_pct' => '-2.36%',
        'signal_dir' => 'down',
        'judge'      => 'SELL',
        'confidence' => 60,
        'signals'    => ['모멘텀', 'RSI', 'MACD', 'EMA'],
        'signal_ok'  => [false, false, true, false],
        'reason'     => '리튬 탄산 가격 급등(전월比+18%) — 배터리 셀 원가 압박 심화, 마진 축소 우려.<br>북미 전기차 수요 둔화 신호: GM·포드 배터리 발주 물량 축소 협의 중.<br>20일 이평선 하향 돌파, 거래량 감소 동반 — 단기 하락 추세 지속 가능성.',
    ],
];

$small_caps = [
    [
        'name'       => '에코프로비엠',
        'code'       => '247540',
        'price'      => '127,800',
        'change'     => '+3,800',
        'change_pct' => '+3.06%',
        'signal_dir' => 'up',
        'judge'      => 'BUY',
        'confidence' => 78,
        'signals'    => ['모멘텀', 'RSI', 'MACD', 'EMA'],
        'signal_ok'  => [true, true, true, false],
        'reason'     => 'SK이노베이션 하이니켈 양극재 신규 계약 체결, 연간 공급 물량 +35% 확대.<br>캐나다 공장 착공 확정 — 북미 IRA 수혜 직접 수혜 구조 완성.<br>기관 3일 연속 순매수, 공매도 잔고 감소 전환.',
    ],
    [
        'name'       => '레인보우로보틱스',
        'code'       => '277810',
        'price'      => '89,500',
        'change'     => '+5,200',
        'change_pct' => '+6.17%',
        'signal_dir' => 'up',
        'judge'      => 'BUY',
        'confidence' => 85,
        'signals'    => ['모멘텀', 'RSI', 'MACD', 'EMA'],
        'signal_ok'  => [true, true, true, true],
        'reason'     => '삼성전자 지분 투자 후속 협업 — 반도체 팹 자동화 솔루션 공급 계약 임박 소식.<br>인간형 로봇(휴머노이드) 시장 테마 수혜 1순위, 국내 유일 이족보행 로봇 양산 업체.<br>4가지 기술 시그널 모두 강세 — 단기 급등 에너지 충전 완료 상태.',
    ],
    [
        'name'       => '솔루엠',
        'code'       => '248070',
        'price'      => '34,150',
        'change'     => '+850',
        'change_pct' => '+2.55%',
        'signal_dir' => 'up',
        'judge'      => 'BUY',
        'confidence' => 70,
        'signals'    => ['모멘텀', 'RSI', 'MACD', 'EMA'],
        'signal_ok'  => [true, false, true, true],
        'reason'     => '유럽 대형마트 ESL(전자가격표시기) 교체 수요 급증 — 월마트 유럽 법인 계약 확대.<br>AI 기반 가격 최적화 솔루션 번들 판매로 평균 수주 단가 +22% 상승.<br>영업이익률 12%대 안정 유지, 배당성향 30% 계획 발표.',
    ],
    [
        'name'       => '파두',
        'code'       => '440110',
        'price'      => '14,250',
        'change'     => '-350',
        'change_pct' => '-2.40%',
        'signal_dir' => 'down',
        'judge'      => 'HOLD',
        'confidence' => 45,
        'signals'    => ['모멘텀', 'RSI', 'MACD', 'EMA'],
        'signal_ok'  => [false, true, false, false],
        'reason'     => 'AI SSD 컨트롤러 시장 경쟁 심화 — 마벨·파이슨의 신제품 출시 압박.<br>실적 가이던스 하향 조정으로 기관 매도세 지속, RSI는 반등 가능 구간 진입.<br>상장 후 주가 하락 추세 지속 중, 신규 고객사 확보 뉴스플로우 대기.',
    ],
    [
        'name'       => '두산로보틱스',
        'code'       => '454910',
        'price'      => '47,300',
        'change'     => '+1,800',
        'change_pct' => '+3.96%',
        'signal_dir' => 'up',
        'judge'      => 'BUY',
        'confidence' => 75,
        'signals'    => ['모멘텀', 'RSI', 'MACD', 'EMA'],
        'signal_ok'  => [true, true, false, true],
        'reason'     => '협동로봇 글로벌 시장점유율 5위권 진입 — 북미 자동차 공장 양산 납품 개시.<br>두산그룹 AI 로봇 사업 집중 투자 선언, 두산밥캣과 시너지 확대 기대.<br>MACD 추가 상승 전환 예고, 목표주가 62,000원(+31% 상승 여력).',
    ],
    [
        'name'       => '알테오젠',
        'code'       => '196170',
        'price'      => '312,500',
        'change'     => '+12,500',
        'change_pct' => '+4.17%',
        'signal_dir' => 'up',
        'judge'      => 'BUY',
        'confidence' => 80,
        'signals'    => ['모멘텀', 'RSI', 'MACD', 'EMA'],
        'signal_ok'  => [true, true, true, false],
        'reason'     => '피하주사(SC) 플랫폼 기술 글로벌 제약사 2곳 추가 기술이전 계약 체결.<br>로열티 수익 구조 완성 — 2025년 영업이익 흑자 전환 전망치 상향.<br>외국인+기관 동반 순매수 이틀째, 주가 역대 신고가 돌파 직전.',
    ],
    [
        'name'       => '에스티팜',
        'code'       => '237690',
        'price'      => '68,400',
        'change'     => '-2,100',
        'change_pct' => '-2.98%',
        'signal_dir' => 'down',
        'judge'      => 'SELL',
        'confidence' => 55,
        'signals'    => ['모멘텀', 'RSI', 'MACD', 'EMA'],
        'signal_ok'  => [false, false, false, true],
        'reason'     => 'mRNA 원료 CMO 수주 공백 — 글로벌 백신 수요 감소로 올리고뉴클레오타이드 주문 지연.<br>영업이익 컨센서스 대비 -28% 하회 가능성, 주요 고객사 발주 물량 감소 확인.<br>EMA만 양호, 나머지 3개 시그널 약세 — 단기 추가 하락 리스크 주의.',
    ],
    [
        'name'       => '리노공업',
        'code'       => '058470',
        'price'      => '198,000',
        'change'     => '+4,000',
        'change_pct' => '+2.06%',
        'signal_dir' => 'up',
        'judge'      => 'BUY',
        'confidence' => 72,
        'signals'    => ['모멘텀', 'RSI', 'MACD', 'EMA'],
        'signal_ok'  => [true, false, true, true],
        'reason'     => '반도체 테스트 소켓 독점 공급 구조 — 엔비디아 H200/B200 GPU 테스트 소켓 수혜.<br>영업이익률 35% 이상 유지 중, 현금성 자산 3,200억 보유로 재무 안정성 최상위.<br>기관 5일 연속 순매수, 자사주 매입 진행 중으로 하방 지지력 강화.',
    ],
    [
        'name'       => '코스모신소재',
        'code'       => '005070',
        'price'      => '41,200',
        'change'     => '+1,100',
        'change_pct' => '+2.74%',
        'signal_dir' => 'up',
        'judge'      => 'BUY',
        'confidence' => 68,
        'signals'    => ['모멘텀', 'RSI', 'MACD', 'EMA'],
        'signal_ok'  => [true, true, false, true],
        'reason'     => '전고체 배터리 양극재 개발 성공 — 삼성SDI와 공동 연구개발 협약 체결 발표.<br>코발트프리 양극재 양산 라인 증설 완료, Q2부터 매출 반영 기대.<br>주가 120일 이평선 골든크로스, 거래량 전일比 2.8배 급증.',
    ],
    [
        'name'       => 'HLB',
        'code'       => '028300',
        'price'      => '72,100',
        'change'     => '-800',
        'change_pct' => '-1.10%',
        'signal_dir' => 'down',
        'judge'      => 'HOLD',
        'confidence' => 50,
        'signals'    => ['모멘텀', 'RSI', 'MACD', 'EMA'],
        'signal_ok'  => [true, false, true, false],
        'reason'     => '리보세라닙 FDA 신약 승인 재심사 일정 불확실 — 결과 발표 전 관망 권고.<br>임상 데이터 긍정적이나 규제 리스크가 단기 주가 변동성 주요 변수.<br>승인 시 급등 / 불승인 시 급락 시나리오 모두 유효, 비중 유지 전략.',
    ],
];

$anomalies = [
    'volume' => [
        ['name' => '두산퓨얼셀', 'code' => '336260', 'ratio' => '387%', 'reason' => '수소경제 정부 예산 확대 발표 — 평균 대비 4배 거래량 폭증'],
        ['name' => '코오롱티슈진', 'code' => '950160', 'ratio' => '412%', 'reason' => '인보사 FDA 임상 재개 루머, 단기 급등 주의'],
        ['name' => '에이피알', 'code' => '278470', 'ratio' => '315%', 'reason' => '중국 뷰티 수출 급증 뉴스, 외국인 매수 유입'],
    ],
    'price_spike' => [
        ['name' => '레인보우로보틱스', 'code' => '277810', 'spike' => '+6.17%', 'period' => '5분', 'reason' => '삼성 협업 루머 보도'],
        ['name' => '알테오젠', 'code' => '196170', 'spike' => '+4.17%', 'period' => '10분', 'reason' => '기술이전 계약 공시'],
    ],
    'accumulation' => [
        ['name' => '코스모신소재', 'code' => '005070', 'signal' => '강', 'reason' => '기관 5일 연속 순매수 + 비정상적 소량 매수 반복 패턴'],
        ['name' => '리노공업', 'code' => '058470', 'signal' => '중', 'reason' => '자사주 매입 + 외국인 꾸준한 소량 매집 포착'],
    ],
];

$briefing = [
    'today_schedule' => [
        '09:00' => '한국은행 금통위 의사록 공개 (금리 결정 배경 확인)',
        '10:30' => '삼성전자 1Q26 잠정 실적 발표 (시장 추정: 영업익 7.2조)',
        '22:30' => '美 미시간대 소비자심리지수 발표 (전월: 64.7)',
        '23:00' => '美 신규 실업수당 청구건수 (전주 대비 변동 주목)',
    ],
    'ai_optimization' => [
        '어제 밤 23:00 AI 전략 최적화 완료 — 포트폴리오 리밸런싱 시뮬레이션 실행',
        '반도체 섹터 비중 +5% 확대, 2차전지 섹터 -3% 축소 권고 도출',
        '소형주 모멘텀 전략 파라미터 재조정: RSI 기준 62→58 하향 (진입 신호 민감도 향상)',
        '전체 전략 백테스트 결과: 최근 30일 수익률 +8.3% (KOSPI 대비 +7.6% 초과 수익)',
    ],
];

// 7일 히스토리 Mock
$history = [];
for ($i = 0; $i < 7; $i++) {
    $d = date('Y-m-d', strtotime("-$i days"));
    $history[] = [
        'date'      => $d,
        'label'     => date('m/d(D)', strtotime($d)),
        'large_buy' => rand(2, 4),
        'small_buy' => rand(4, 7),
    ];
}

// ─── 헬퍼 함수 ────────────────────────────────────────────────
function judge_badge($judge) {
    $map = ['BUY' => '#28a745', 'HOLD' => '#fd7e14', 'SELL' => '#dc3545'];
    $color = $map[$judge] ?? '#6c757d';
    return "<span style='background:{$color};color:#fff;padding:3px 10px;border-radius:12px;font-weight:700;font-size:12px;'>{$judge}</span>";
}

function confidence_bar($pct) {
    if ($pct >= 70) $color = '#28a745';
    elseif ($pct >= 50) $color = '#fd7e14';
    else $color = '#dc3545';
    return "
    <div style='display:flex;align-items:center;gap:6px;'>
      <div style='flex:1;background:#e9ecef;border-radius:4px;height:8px;'>
        <div style='width:{$pct}%;background:{$color};height:8px;border-radius:4px;'></div>
      </div>
      <span style='font-size:12px;font-weight:700;color:{$color};min-width:34px;'>{$pct}%</span>
    </div>";
}

function signal_badges($signals, $oks) {
    $html = "<div style='display:flex;gap:4px;flex-wrap:wrap;'>";
    foreach ($signals as $i => $s) {
        $ok = $oks[$i];
        $bg = $ok ? '#d4edda' : '#f8d7da';
        $tc = $ok ? '#155724' : '#721c24';
        $ic = $ok ? '✅' : '❌';
        $html .= "<span style='background:{$bg};color:{$tc};padding:2px 7px;border-radius:10px;font-size:11px;font-weight:600;'>{$ic}{$s}</span>";
    }
    $html .= "</div>";
    return $html;
}

function change_color($dir) {
    return $dir === 'up' ? '#dc3545' : '#0066cc';
}
?>

<style>
.ai-card {
    background:#fff;
    border:1px solid #dee2e6;
    border-radius:10px;
    padding:20px 24px;
    margin-bottom:20px;
    box-shadow:0 2px 6px rgba(0,0,0,.05);
}
.ai-card-title {
    font-size:15px;
    font-weight:700;
    color:#212529;
    margin:0 0 14px 0;
    padding-bottom:10px;
    border-bottom:2px solid #f0f0f0;
    display:flex;
    align-items:center;
    gap:8px;
}
.ai-table {
    width:100%;
    border-collapse:collapse;
    font-size:13px;
}
.ai-table th {
    background:#f8f9fa;
    padding:9px 12px;
    text-align:center;
    font-weight:700;
    color:#495057;
    border:1px solid #dee2e6;
    white-space:nowrap;
}
.ai-table td {
    padding:10px 12px;
    border:1px solid #e9ecef;
    vertical-align:top;
}
.ai-table tbody tr:hover {
    background:#f8f9fa;
}
.market-badge {
    display:inline-flex;
    align-items:center;
    gap:8px;
    background:#f8f9fa;
    border:1px solid #dee2e6;
    border-radius:8px;
    padding:12px 18px;
}
.anomaly-tag {
    display:inline-block;
    background:#fff3cd;
    color:#856404;
    border:1px solid #ffc107;
    border-radius:6px;
    padding:3px 10px;
    font-size:12px;
    font-weight:700;
}
.history-btn {
    display:inline-block;
    background:#fff;
    border:1px solid #dee2e6;
    border-radius:6px;
    padding:6px 14px;
    font-size:12px;
    cursor:pointer;
    text-decoration:none;
    color:#495057;
    margin:3px;
    transition:all .15s;
}
.history-btn:hover, .history-btn.active {
    background:#0d6efd;
    color:#fff;
    border-color:#0d6efd;
}
.schedule-row {
    display:flex;
    gap:12px;
    align-items:flex-start;
    padding:8px 0;
    border-bottom:1px solid #f0f0f0;
}
.schedule-time {
    background:#0d6efd;
    color:#fff;
    border-radius:6px;
    padding:2px 10px;
    font-size:12px;
    font-weight:700;
    white-space:nowrap;
    min-width:50px;
    text-align:center;
}
</style>

<!-- ══════════ 페이지 헤더 ══════════ -->
<h2 style="margin:0 0 6px 0;">🤖 AI 리포트</h2>
<p style="color:#6c757d;margin:0 0 20px 0;font-size:13px;">
    <?php echo $today_display; ?> &nbsp;|&nbsp; 모든 데이터 Mock (API 연결 시 실데이터 전환)
    &nbsp;|&nbsp; <span style="color:#28a745;font-weight:700;">● LIVE</span>
</p>

<!-- ══════════ 오늘의 시장 요약 ══════════ -->
<div class="ai-card">
    <div class="ai-card-title">📊 오늘의 시장 요약</div>

    <div style="display:flex;gap:16px;flex-wrap:wrap;margin-bottom:16px;">
        <!-- KOSPI -->
        <div class="market-badge">
            <div>
                <div style="font-size:11px;color:#6c757d;font-weight:600;">KOSPI</div>
                <div style="font-size:22px;font-weight:800;color:#212529;"><?php echo $market_summary['kospi']['index']; ?></div>
                <div style="font-size:13px;font-weight:700;color:<?php echo change_color($market_summary['kospi']['dir']); ?>;">
                    <?php echo $market_summary['kospi']['change']; ?> (<?php echo $market_summary['kospi']['pct']; ?>)
                </div>
            </div>
        </div>
        <!-- KOSDAQ -->
        <div class="market-badge">
            <div>
                <div style="font-size:11px;color:#6c757d;font-weight:600;">KOSDAQ</div>
                <div style="font-size:22px;font-weight:800;color:#212529;"><?php echo $market_summary['kosdaq']['index']; ?></div>
                <div style="font-size:13px;font-weight:700;color:<?php echo change_color($market_summary['kosdaq']['dir']); ?>;">
                    <?php echo $market_summary['kosdaq']['change']; ?> (<?php echo $market_summary['kosdaq']['pct']; ?>)
                </div>
            </div>
        </div>
        <!-- Sentiment -->
        <div class="market-badge">
            <div style="text-align:center;">
                <div style="font-size:11px;color:#6c757d;font-weight:600;">시장 분위기</div>
                <div style="font-size:28px;margin:4px 0;">📈</div>
                <div style="font-size:18px;font-weight:800;color:<?php echo $market_summary['sentiment_color']; ?>;">
                    <?php echo $market_summary['sentiment']; ?>
                </div>
            </div>
        </div>
    </div>

    <div style="background:#f8f9fa;border-radius:8px;padding:14px 18px;">
        <div style="font-size:12px;font-weight:700;color:#6c757d;margin-bottom:8px;">📰 주요 이슈</div>
        <?php foreach ($market_summary['issues'] as $issue): ?>
            <div style="font-size:13px;padding:4px 0;color:#343a40;"><?php echo $issue; ?></div>
        <?php endforeach; ?>
    </div>
</div>

<!-- ══════════ 섹션1: 대형주 ══════════ -->
<div class="ai-card">
    <div class="ai-card-title">
        🏢 AI 추천종목 — 대형주
        <span style="background:#e8f4fd;color:#0d6efd;border-radius:6px;padding:2px 10px;font-size:11px;">시가총액 1조원 이상</span>
    </div>

    <table class="ai-table">
        <thead>
            <tr>
                <th>종목</th>
                <th>코드</th>
                <th>현재가</th>
                <th>등락률</th>
                <th>AI 판단</th>
                <th>신뢰도</th>
                <th>시그널</th>
                <th style="min-width:260px;">근거</th>
            </tr>
        </thead>
        <tbody>
        <?php foreach ($large_caps as $s): ?>
            <tr>
                <td style="font-weight:700;font-size:13px;"><?php echo $s['name']; ?></td>
                <td style="color:#6c757d;font-size:12px;"><?php echo $s['code']; ?></td>
                <td style="font-weight:700;font-size:13px;text-align:right;">₩<?php echo $s['price']; ?></td>
                <td style="font-weight:700;color:<?php echo change_color($s['signal_dir']); ?>;text-align:right;">
                    <?php echo $s['change_pct']; ?><br>
                    <span style="font-size:11px;"><?php echo $s['change']; ?></span>
                </td>
                <td style="text-align:center;"><?php echo judge_badge($s['judge']); ?></td>
                <td style="min-width:120px;"><?php echo confidence_bar($s['confidence']); ?></td>
                <td><?php echo signal_badges($s['signals'], $s['signal_ok']); ?></td>
                <td style="font-size:12px;line-height:1.7;color:#495057;"><?php echo $s['reason']; ?></td>
            </tr>
        <?php endforeach; ?>
        </tbody>
    </table>
</div>

<!-- ══════════ 섹션2: 소형주 ══════════ -->
<div class="ai-card">
    <div class="ai-card-title">
        🌱 AI 추천종목 — 소형주
        <span style="background:#e8f5e9;color:#28a745;border-radius:6px;padding:2px 10px;font-size:11px;">시가총액 1조원 미만</span>
    </div>

    <table class="ai-table">
        <thead>
            <tr>
                <th>종목</th>
                <th>코드</th>
                <th>현재가</th>
                <th>등락률</th>
                <th>AI 판단</th>
                <th>신뢰도</th>
                <th>시그널</th>
                <th style="min-width:260px;">근거</th>
            </tr>
        </thead>
        <tbody>
        <?php foreach ($small_caps as $s): ?>
            <tr>
                <td style="font-weight:700;font-size:13px;"><?php echo $s['name']; ?></td>
                <td style="color:#6c757d;font-size:12px;"><?php echo $s['code']; ?></td>
                <td style="font-weight:700;font-size:13px;text-align:right;">₩<?php echo $s['price']; ?></td>
                <td style="font-weight:700;color:<?php echo change_color($s['signal_dir']); ?>;text-align:right;">
                    <?php echo $s['change_pct']; ?><br>
                    <span style="font-size:11px;"><?php echo $s['change']; ?></span>
                </td>
                <td style="text-align:center;"><?php echo judge_badge($s['judge']); ?></td>
                <td style="min-width:120px;"><?php echo confidence_bar($s['confidence']); ?></td>
                <td><?php echo signal_badges($s['signals'], $s['signal_ok']); ?></td>
                <td style="font-size:12px;line-height:1.7;color:#495057;"><?php echo $s['reason']; ?></td>
            </tr>
        <?php endforeach; ?>
        </tbody>
    </table>
</div>

<!-- ══════════ 섹션3: AI 이상 감지 ══════════ -->
<div class="ai-card">
    <div class="ai-card-title">⚠️ AI 이상 감지</div>

    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px;">

        <!-- 거래량 급증 -->
        <div style="background:#fff8e1;border:1px solid #ffe082;border-radius:8px;padding:14px;">
            <div style="font-size:12px;font-weight:700;color:#f57c00;margin-bottom:10px;">📈 거래량 급증 (평균比 300%+)</div>
            <?php foreach ($anomalies['volume'] as $a): ?>
            <div style="margin-bottom:10px;padding-bottom:10px;border-bottom:1px solid #ffe082;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
                    <span style="font-weight:700;font-size:13px;"><?php echo $a['name']; ?></span>
                    <span class="anomaly-tag"><?php echo $a['ratio']; ?></span>
                </div>
                <div style="font-size:11px;color:#6c757d;"><?php echo $a['reason']; ?></div>
            </div>
            <?php endforeach; ?>
        </div>

        <!-- 가격 급변 -->
        <div style="background:#fce4ec;border:1px solid #f48fb1;border-radius:8px;padding:14px;">
            <div style="font-size:12px;font-weight:700;color:#c2185b;margin-bottom:10px;">🚨 가격 급변 (단기 2%+)</div>
            <?php foreach ($anomalies['price_spike'] as $a): ?>
            <div style="margin-bottom:10px;padding-bottom:10px;border-bottom:1px solid #f48fb1;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
                    <span style="font-weight:700;font-size:13px;"><?php echo $a['name']; ?></span>
                    <span style="background:#dc3545;color:#fff;border-radius:6px;padding:2px 8px;font-size:12px;font-weight:700;"><?php echo $a['spike']; ?></span>
                </div>
                <div style="font-size:11px;color:#6c757d;"><?php echo $a['period']; ?> 내 | <?php echo $a['reason']; ?></div>
            </div>
            <?php endforeach; ?>
        </div>

        <!-- 세력 매집 -->
        <div style="background:#e8eaf6;border:1px solid #9fa8da;border-radius:8px;padding:14px;">
            <div style="font-size:12px;font-weight:700;color:#3949ab;margin-bottom:10px;">🔍 세력 매집 의심</div>
            <?php foreach ($anomalies['accumulation'] as $a): ?>
            <div style="margin-bottom:10px;padding-bottom:10px;border-bottom:1px solid #9fa8da;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
                    <span style="font-weight:700;font-size:13px;"><?php echo $a['name']; ?></span>
                    <span style="background:#3f51b5;color:#fff;border-radius:6px;padding:2px 8px;font-size:12px;font-weight:700;">매집 <?php echo $a['signal']; ?></span>
                </div>
                <div style="font-size:11px;color:#5c6bc0;"><?php echo $a['reason']; ?></div>
            </div>
            <?php endforeach; ?>
        </div>

    </div>
</div>

<!-- ══════════ 섹션4: 장전 브리핑 / 장마감 요약 ══════════ -->
<div class="ai-card">
    <div class="ai-card-title">📋 장전 브리핑 / AI 전략 최적화 결과</div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;">

        <!-- 오늘 주요 일정 -->
        <div>
            <div style="font-size:13px;font-weight:700;color:#495057;margin-bottom:12px;">🗓️ 오늘 주요 일정</div>
            <?php foreach ($briefing['today_schedule'] as $time => $desc): ?>
            <div class="schedule-row">
                <span class="schedule-time"><?php echo $time; ?></span>
                <span style="font-size:13px;color:#343a40;"><?php echo $desc; ?></span>
            </div>
            <?php endforeach; ?>
        </div>

        <!-- AI 전략 최적화 -->
        <div>
            <div style="font-size:13px;font-weight:700;color:#495057;margin-bottom:12px;">🤖 AI 전략 최적화 (어제 밤 자동 실행)</div>
            <?php foreach ($briefing['ai_optimization'] as $line): ?>
            <div style="display:flex;gap:8px;align-items:flex-start;padding:7px 0;border-bottom:1px solid #f0f0f0;">
                <span style="color:#0d6efd;font-weight:700;font-size:14px;">›</span>
                <span style="font-size:13px;color:#343a40;"><?php echo $line; ?></span>
            </div>
            <?php endforeach; ?>
        </div>

    </div>
</div>

<!-- ══════════ 리포트 히스토리 ══════════ -->
<div class="ai-card">
    <div class="ai-card-title">🗂️ 리포트 히스토리 — 최근 7일</div>

    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
        <?php foreach ($history as $i => $h): ?>
        <a href="?date=<?php echo $h['date']; ?>" class="history-btn <?php echo ($i === 0) ? 'active' : ''; ?>">
            <?php echo $h['label']; ?>
            <span style="font-size:10px;color:inherit;opacity:.75;margin-left:4px;">
                BUY <?php echo $h['large_buy']; ?>+<?php echo $h['small_buy']; ?>
            </span>
        </a>
        <?php endforeach; ?>
    </div>

    <div style="margin-top:14px;padding:12px;background:#f8f9fa;border-radius:8px;font-size:12px;color:#6c757d;">
        💡 날짜를 클릭하면 해당 일자의 AI 리포트를 확인할 수 있습니다.
        &nbsp;|&nbsp; 히스토리 데이터는 Mock 기준이며, API 서버 연결 시 실데이터로 전환됩니다.
    </div>
</div>

<?php
include_once('./admin.tail.php');
?>
