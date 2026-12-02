import { useEffect, useRef } from 'react'
import { useAppStore } from '../store/useAppStore'
import { useLayoutStore, getActiveGridColumns, type MainTab } from '../store/useLayoutStore'
import { activeAssetClassOf, isCoinAssetClass } from '../types'
import LayoutModal from '../components/modals/LayoutModal'
import ColumnResizer from '../components/trading/ColumnResizer'
import RowResizer from '../components/trading/RowResizer'
import { useBridgeWS } from '../hooks/useBridgeWS'
import { useBackendWS } from '../hooks/useBackendWS'
import { useBridgePortfolio } from '../hooks/useBridgePortfolio'
// 2026-07: useTickSimulator(가짜 시세 주입)·useAutoTrader(비동의 자동매매) 마운트 제거
import { usePriceAlerts } from '../hooks/usePriceAlerts'
import { useInstanceHydrate } from '../hooks/useInstanceHydrate'
import InstanceTabBar from '../components/trading/InstanceTabBar'
// 첫 화면이 '매매가 돌지 않는 계좌' 를 한 줄로 말한다(조각 ⓖ-1 — 폰 홈과 같은 규칙 한 벌)
import HomeInstanceAlertBanner from '../components/trading/HomeInstanceAlertBanner'
import StatusBar from '../components/trading/StatusBar'
import RunningStatus from '../components/trading/RunningStatus'
import StockInfoBar from '../components/trading/StockInfoBar'
import QuickActions from '../components/trading/QuickActions'
import AIRecommendations from '../components/trading/AIRecommendations'
import CoinTicker from '../components/trading/CoinTicker'
import OrderBook from '../components/trading/OrderBook'
import OrderPanelRouter from '../components/trading/OrderPanelRouter'
import PaperTradingPanel from '../components/trading/PaperTradingPanel'
import ChartPanelRouter from '../components/trading/ChartPanelRouter'
import FinancePanel from '../components/trading/FinancePanel'
import PortfolioPanel from '../components/trading/PortfolioPanel'
import StrategyModal from '../components/modals/StrategyModal'
import BacktestModal from '../components/modals/BacktestModal'
import StrategyPanel from '../components/trading/StrategyPanel'
import UnifiedDashboard from '../components/trading/UnifiedDashboard'
import WildSniperPanel from '../components/trading/WildSniperPanel'
import ScheduledStrategyPanel from '../components/trading/ScheduledStrategyPanel'
// S12 (2026-07) — 조건검색 탭 (핀큐AI 자체 조건 빌더 + 프리셋, READ-ONLY 스캔)
import ConditionSearchPanel from '../components/condition/ConditionSearchPanel'
import TrainingSystem from './TrainingSystem'
// 구 알파시스템 우상단 도구탭 재현 (2026-07 #2)
import WChartPanel from '../components/trading/WChartPanel'
import MultiOrderbook from '../components/trading/MultiOrderbook'
import ThemePanel from '../components/trading/ThemePanel'
import OrderbookPlayback from '../components/trading/OrderbookPlayback'
// Phase B1/B2 (2026-07) — 온보딩 체크리스트 + 모의→실계좌 승격 넛지 (대시보드 상단)
import OnboardingChecklist from '../components/onboarding/OnboardingChecklist'
import PromotionNudge from '../components/onboarding/PromotionNudge'
// Phase C1 (2026-07) — 전략마켓 (조건식/전략 '설정 공유' 마켓플레이스, 투자자문 아님)
import MarketplacePanel from '../components/marketplace/MarketplacePanel'
// Phase D2 (2026-07) — 오픈 트리거 웹훅 (외부 신호로 '사전 등록·동의' 설정만 트리거)
import WebhookPanel from '../components/webhooks/WebhookPanel'
// 2026-07 — 내 기록 (본인 접속 로그 + 매매 로그 조회, READ-ONLY)
// 2026-07 — 투자분석 (코인·국내주식·미국주식 실시간 분석 + 초보자 그래프 가이드)
import InvestmentDashboard from '../components/analysis/InvestmentDashboard'
// 부가서비스 도구 탭 묶음(📷 이미지 전략등록 · 💬 커뮤니티 · TOOL_TABS) — 상단 메인 탭줄에 렌더.
import ToolTabsBar from '../components/trading/ToolTabsBar'
import ToolWindowHost from '../components/system/ToolWindowHost'
// Q-193 (2026-11-15) — 패널 하나의 렌더 오류가 매매 화면 전체를 오류 화면으로 바꾸지
// 않도록, 주요 패널(주문창·호가·차트·포트폴리오·전략)을 각자 경계로 감싼다.
import PanelBoundary from '../components/system/PanelBoundary'

// 매매 그룹 (전체화면 트레이딩 워크스페이스)
// ★`icon` 과 `label` 을 나눠 둔다 (조각 ᵗᵃᵇ-b²ᵃ¹ᵃ¹)★ 창 최소폭 1280 × 큰글씨 145%
// 에서는 부가서비스를 접고 도구 라벨 넷을 다 접어도 이 줄이 **두 줄(75.63px)** 이었다
// (`_press_tabrowlabel_badged_measured.json`). 거기서 더 줄일 자리가 이 여섯의 «글자»
// 뿐이라, 자리가 없을 때만 글자를 접고 아이콘을 남긴다 — 지금 보고 있는 탭의 글자는
// 남긴다(규칙과 실측 근거는 `src/index.css` 의 `.tabrow-mainlabel` 주석).
const MAIN_TABS: { id: MainTab; label: string; icon: string }[] = [
  { id: 'dashboard', label: '통합 대시보드', icon: '🌐' },
  { id: 'trading', label: '실시간 매매', icon: '📈' },
  // ★탭줄에 자리가 없어 고객이 못 들어오던 화면★ 이 탭(:343)은 「전략 실행 목록 +
  // 전략 패널」 한 벌인데, 여기 줄에도 TOOL_TABS 에도 없었다. 유일한 문이
  // OnboardingChecklist 의 '전략 만들기' 버튼 하나였고(:50), 그 카드는 실계좌를
  // 연동하면 통째로 사라진다 — 즉 **돈 내는 고객일수록 이 화면에 닿을 길이 없었다.**
  // ★이 탭 글자를 고치면 안내도 같이 고쳐야 한다(2026-09-23 · 조각 ᵈʳᵛ-o¹ᵇ)★ 조건검색의
  //   「관심종목이 없습니다」 안내가 이 탭을 **글자로** 가리킨다(`lib/watchlistTabGuide`).
  //   ★상수로 빼지 않는다★ 이 표는 `mainTabEntry` 시험이 «글자 리터럴» 로 파싱해
  //   아이콘과 글자가 나뉘어 있는지를 재는 자리다(탭줄 접힘 실측 근거). 대신 그 시험
  //   짝으로 `watchlistTabGuide.test.ts` 가 여기 적힌 글자와 안내를 맞대어 잰다.
  { id: 'strategy', label: '전략매매', icon: '⚙' },
  { id: 'scheduled', label: '예약 매매', icon: '📅' },
  { id: 'sniper', label: 'SNIPER 시그널', icon: '🚀' },
  { id: 'condition', label: '조건검색', icon: '🔍' },
]

// 도구 그룹(부가서비스, 📊 트레이닝~📊 투자분석)의 TOOL_TABS 정의는
// 2026-07 #10 으로 ToolTabsBar 컴포넌트로 이관됨(상단 메인 탭줄에서 렌더).

export default function TradingScreen() {
  const showStrategyModal = useAppStore((s) => s.showStrategyModal)
  const showBacktestModal = useAppStore((s) => s.showBacktestModal)
  // v14 명세서 3.1.1 — 레이아웃 상태 영속
  const mainTab = useLayoutStore((s) => s.mainTab)
  const setMainTab = useLayoutStore((s) => s.setMainTab)
  const panels = useLayoutStore((s) => s.panels)
  const showTopAddon = useLayoutStore((s) => s.showTopAddon)
  const showLayoutModal = useLayoutStore((s) => s.showLayoutModal)
  // v17 — 호가창↔재무 세로 비율 (RowResizer 로 조절)
  const hogaRowRatio = useLayoutStore((s) => s.hogaRowRatio)
  // v18 — 차트↔포트폴리오 세로 비율 (RowResizer 재사용)
  const chartRowRatio = useLayoutStore((s) => s.chartRowRatio)
  const setChartRowRatio = useLayoutStore((s) => s.setChartRowRatio)
  // v14 polish — preset 또는 customColumns 자동 분기
  const gridColumns = useLayoutStore(getActiveGridColumns)
  // v15 재배치 — '호가px 주문px 1fr' 형식에서 각 열 너비 파생
  const [hogaWidth, orderWidth] = gridColumns.split(' ')
  const showHogaCol = panels.orderBook || panels.finance // 좌측 1열 (호가창+재무)
  const showOrderCol = panels.orderPanel                 // 좌측 2열 (주문, 세로 전체)
  // v17 — 호가열(호가창+세로핸들+재무)을 감싸는 컨테이너 ref (RowResizer 높이 측정용)
  const hogaColRef = useRef<HTMLDivElement>(null)
  // 호가창·재무가 둘 다 켜졌을 때만 세로 리사이저 노출 (하나만이면 전체 차지)
  const showRowResizer = panels.orderBook && panels.finance
  // v18 — 메인열(차트+세로핸들+포트폴리오) 컨테이너 ref + 리사이저 노출 플래그
  const mainColRef = useRef<HTMLDivElement>(null)
  // 차트·포트폴리오가 둘 다 켜졌을 때만 차트↔포트폴리오 세로 리사이저 노출
  const showChartResizer = panels.chart && panels.portfolio

  // ── 코인 인스턴스 여부 (2026-07 코인 레이아웃 ②) ──────────────────────────────
  // 활성 인스턴스가 코인(현물/선물)이면: 상단 코인티커(CoinTicker)를 하단(StatusBar 위)으로
  // 내리고, 하단 StatusBar 의 KOSPI/KOSDAQ 지수는 숨긴다(코인엔 무의미).
  // 주식 인스턴스는 기존대로(상단 AI+코인티커, 하단 지수 표시).
  const instances = useAppStore((s) => s.instances)
  const activeInstanceId = useAppStore((s) => s.activeInstanceId)
  const activeInstance = instances.find((i) => i.id === activeInstanceId)
  // ★모의 인스턴스면 모의투자 패널을 자동으로 띄운다★
  //   기본값이 false 이고 스위치가 레이아웃 설정 모달 안에만 있어서, 증권사 없이
  //   '모의투자로 접속하기' 로 들어온 고객이 실주문 패널을 보고 있었다.
  //   (사용자가 직접 끈 적이 있으면 스토어가 알아서 무시한다.)
  const autoEnablePaperTrading = useLayoutStore((s) => s.autoEnablePaperTrading)
  useEffect(() => {
    if (activeInstance?.isMock) autoEnablePaperTrading()
  }, [activeInstance?.isMock, autoEnablePaperTrading])
  const isCoin = isCoinAssetClass(activeAssetClassOf(activeInstance))

  // Bridge WebSocket — 키움 OCX (포트 5001) → store 실시간 동기화
  useBridgeWS()
  // Backend WebSocket — 네이버 finance 폴링 (포트 8000) → 키움 죽어도 시세 흐름 유지
  useBackendWS()
  // Bridge HTTP — 잔고/체결 1초 폴링 (캐시 응답)
  useBridgePortfolio()
  // ── 2026-07 마운트 제거 / 2026-08-24 파일 삭제 ────────────────────────
  //   useTickSimulator() — 실틱 2초 부재 시 가짜 랜덤워크 시세·합성 호가를
  //     스토어에 주입해 '실호가'로 위장 노출됐다(정직 원칙 위반). 그 가짜 가격이
  //     useAutoTrader 로 흘러 실주문까지 발사될 수 있었다. 시세는 실데이터만.
  //   useAutoTrader() — 프론트 자체 자동매매(분할매수/손절)는 사전동의
  //     ScheduledStrategy 경로 밖의 임의 자동매매다(자본시장법 §6 리스크).
  //     시스템 트레이딩은 백엔드 예약매매(사전동의) 엔진으로만 수행한다.
  //
  //   ★파일을 지운 이유★ 마운트만 빼고 263줄을 남겨 두니, 한 줄만 되살리면
  //   가짜 시세와 임의 주문이 그대로 돌아온다. Math.random() 으로 가격을 만드는
  //   코드가 저장소에 있는 것 자체가 위험이다. 이력은 git 과 이 주석에 남는다.
  // 보유종목 ±2/5/10% 도달 시 텔레그램 알림 (1시간 cooldown)
  usePriceAlerts()
  // v9: 백엔드 인스턴스 목록 → store 하이드레이트 (backendId 매칭)
  useInstanceHydrate()

  return (
    <div className="flex flex-col h-full bg-navy-950">
      {/* 탭 네비게이션 — 매매 그룹(왼쪽) + 부가서비스 도구탭(오른쪽, 2026-07 #10 상단줄로 이동) */}
      {/* ★flex-wrap 은 «칸이 화면 밖으로 밀려나 못 눌리는 것»을 막는 자물쇠다(조각 ᵗᵃᵇ-b)★
          실측(`_measure_maintabrow.cjs` · 빌드된 실제 CSS · 오프스크린):
          이 줄이 한 줄에 필요로 하는 폭은 100% 에서 **1,688px** 인데 창은 1280 까지
          줄어든다(electron/main.ts minWidth). 넘친 칸은 잘리는 게 아니라 **창 밖으로
          밀려나 클릭 자체가 안 된다** — 기본 창 1600/100% 에서 [🔗 웹훅 · 📊 투자분석]
          둘, 1280/100% 에서 여섯, 큰글씨 130%/1280 에서 아홉이 사라졌다.
          wrap 을 주면 전 조합(1280·1600·1920 × 100·115·130·145%, 배지 켜짐 포함)에서
          **넘침 0 · 밀려난 칸 0**. 대가는 줄 높이다(1600/100% 37 → 65.8px, 한 줄 늘어남).
          1920/100% 는 종전 그대로 한 줄 37px 이다. */}
      {/* ★`tabrow-fit` — 이 줄이 «컨테이너» 가 되어, 자리가 없을 때만 라벨을 접는다
          (조각 ᵗᵃᵇ-b²ᵃ¹ · 규칙과 실측 근거는 `src/index.css` 의 `.tabrow-fit` 주석).
          접기 전에는 창 최소폭 1280 × 큰글씨 130% 에서 부가서비스를 접어도
          **69.98 → 69.98px, 되찾는 높이가 0** 이었다(`_press_tabfold_measured.json`). */}
      <div className="tabrow-fit flex flex-wrap items-center gap-px px-1.5 pt-0.5 shrink-0">
        {MAIN_TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setMainTab(t.id)}
            title={`${t.icon} ${t.label}`}
            className={`px-2 py-1 rounded-t-lg text-xs font-medium whitespace-nowrap transition-all
              ${mainTab === t.id
                ? 'tabrow-tab-on bg-navy-800 text-slate-200 border-t border-l border-r border-navy-700'
                : 'text-slate-500 hover:text-slate-300'}`}
          >
            {t.icon}
            {/* 자리가 없을 때만 접힌다 — 아이콘과 `title` 은 남는다(§178). */}
            <span className="tabrow-mainlabel"> {t.label}</span>
          </button>
        ))}
        {/* 📷 이미지 전략등록 · 💬 커뮤니티 · 부가서비스 도구탭 — 통합 대시보드와 같은 줄(오른쪽 정렬) */}
        <ToolTabsBar />
        {/* v17 — ⚙ 레이아웃 버튼은 타이틀바(TitleBar)로 이동됨 */}
      </div>

      {/* ── 통합 대시보드 탭 ────────────────────────────────── */}
      {mainTab === 'dashboard' && (
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Phase B1/B2 — 온보딩 체크리스트 + 승격 넛지(대시보드 최상단).
              각 컴포넌트는 상태에 따라 스스로 숨거나(null) 렌더하며, 자체 여백(mx/mt)을 갖는다. */}
          <div className="shrink-0">
            <PromotionNudge />
            <OnboardingChecklist />
          </div>
          {/* 통합 대시보드 본문 — 자체 h-full overflow-auto 를 유지하도록 남은 공간을 채운다 */}
          <div className="flex-1 overflow-hidden">
            <UnifiedDashboard />
          </div>
        </div>
      )}

      {/* ── 실시간 매매 탭 ─────────────────────────────────── */}
      {mainTab === 'trading' && (
        <>
          {/* 인스턴스 탭줄 — '실시간 매매' 탭일 때만 표시(다른 탭에선 숨김).
              여기서 인스턴스 전환·정렬·즐겨찾기·커뮤니티·도구탭·+추가 수행. */}
          <InstanceTabBar />
          {/* 매매가 돌지 않는 계좌가 있으면 여기서 먼저 말한다 — 없으면 아예 안 그린다 */}
          <HomeInstanceAlertBanner />
          {/* ★flex-wrap 이 없으면 「빠른 실행」이 화면 밖으로 밀려 나간다★ (백로그 항목 7879 조각 ㋸′)
              가운데 `StockInfoBar` 는 `flex-1` 인데 `min-w-0` 이 없다 — flex 항목의 최소폭은
              `auto`(=min-content) 라 검색창 `w-64`·AI분석·구분선·종목/가격/신호/거래량 블록의
              합 아래로는 **줄어들지 않는다**. 셋을 한 줄에 밀어 넣으면 마지막 칸인
              `QuickActions` 가 오른쪽으로 넘치는데, `App.tsx:48`·`:53` 이 `overflow-hidden`
              이라 **가로 스크롤도 없이 잘린다.**
              Electron 오프스크린 실측(3창폭 × 4배율 = 12조합, `_preview_topbar_measure.cjs`):
              최소창 1280px 은 **기본 글씨(100%)에서도** 「잔고일괄매도」가 153px 밀려
              (버튼 폭 118px) **통째로 화면 밖**이었다. 145% 에서는 791px. 기본창 1600px 도
              115% 부터, FHD 1920px 도 145% 에서 잘렸다.
              고침은 줄을 접는 것뿐이다 — 값을 숨기지도(§178) 가로 스크롤로 덮지도 않는다.
              후 실측 12조합 전부 **잘림 0px**. 1600×100%(기본 창·기본 글씨)는 줄 높이까지
              80px 그대로라 대부분의 고객 화면은 한 픽셀도 안 바뀐다. */}
          <div className="flex flex-wrap items-stretch gap-1 px-2 pb-1 shrink-0">
            <RunningStatus />
            <StockInfoBar />
            <QuickActions />
          </div>
          {showTopAddon && (
            // 코인 인스턴스: 상단은 AI 포착종목만 전폭으로(코인티커는 하단으로 이동).
            // 주식 인스턴스: 기존대로 [AI | 코인티커] 2열.
            isCoin ? (
              <div className="px-2 pb-1 shrink-0">
                <AIRecommendations />
              </div>
            ) : (
              <div className="px-2 pb-1 shrink-0 grid gap-1" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <AIRecommendations />
                {/* ★주식 화면의 코인바는 종전 여덟 종목 밀도를 지킨다 (2026-09-11 실측)★
                    백엔드가 14종을 주게 됐지만(`crypto.py` `SUPPORTED_COINS`), 이 칸은
                    AI 포착종목과 `1fr 1fr` 로 반씩(≈621px) 나눠 쓴다.
                    `_measure_cointicker14.cjs` 실측 — 반폭에서 14종은 100%에서 3줄→4줄,
                    130%에서 3줄→5줄(+48.8px)이라 위 칸이 차트를 깎는다. 코인이 목적이
                    아닌 화면에서 그 대가를 치르게 하지 않는다. 전폭으로 내려가는 코인
                    인스턴스 쪽(:아래)에는 상한을 주지 않아 14종을 다 그린다. */}
                <CoinTicker limit={8} />
              </div>
            )
          )}
          {/* v15 재배치 — 호가열(호가창 위+재무 아래) / [호가폭 핸들] / 주문열(세로 전체)
              / [주문폭 핸들] / 메인열(차트 위+포트폴리오 아래) 구조.
              grid 자동배치에 의존하지 않고 각 셀에 gridColumn/gridRow 를 명시해
              패널 토글로 일부가 꺼져도 배치가 깨지지 않는다. 꺼진 열은 0px 로 접는다.
              v17 — 호가열은 단일 셀 안에서 flex-column 으로 호가창↔재무를
              hogaRowRatio 로 나누고 그 사이에 RowResizer(세로 핸들)를 둔다.
              v18 — 각 열은 단일 행(1fr)을 채우고, 세로 분할은 열 내부 flex-column 이 담당.
              메인열도 차트↔포트폴리오를 chartRowRatio 로 나누고 RowResizer 를 재사용. */}
          <div className="flex-1 grid gap-0 px-2 pb-1 overflow-hidden" style={{
            gridTemplateColumns: [
              showHogaCol ? hogaWidth : '0px',   // c1: 호가열 (호가창+재무)
              showHogaCol ? '4px' : '0px',       // c2: 호가폭 리사이저
              showOrderCol ? orderWidth : '0px', // c3: 주문열 (세로 전체)
              showOrderCol ? '4px' : '0px',      // c4: 주문폭 리사이저
              '1fr',                             // c5: 메인열 (차트+포트폴리오)
            ].join(' '),
            gridTemplateRows: '1fr',
          }}>
            {/* c1 호가열 — 호가창 / [세로 핸들] / 재무 를 비율로 세로 분할 */}
            {showHogaCol && (
              <div
                ref={hogaColRef}
                className="flex flex-col overflow-hidden min-h-0"
                style={{ gridColumn: '1', gridRow: '1' }}
              >
                {panels.orderBook && (
                  <div
                    className="overflow-hidden"
                    // 둘 다 켜졌으면 비율, 재무만 꺼졌으면 전체(flex-1).
                    // ④ 코인 모드에서 호가(코인 30단계)가 커져 재무를 0으로 밀지 않도록
                    //    둘 다 켜졌을 때는 최소 높이(120px)를 보장 (min-h-0 대신 inline min).
                    style={showRowResizer
                      ? { flex: `${hogaRowRatio} 1 0%`, minHeight: 120 }
                      : { flex: '1 1 0%', minHeight: 0 }}
                  >
                    <PanelBoundary name="호가">
                      <OrderBook />
                    </PanelBoundary>
                  </div>
                )}
                {showRowResizer && <RowResizer containerRef={hogaColRef} />}
                {panels.finance && (
                  <div
                    className="overflow-hidden"
                    // ④ 재무/뉴스 패널이 코인 모드에서 안 보이던 문제:
                    //    호가와 함께 켜졌을 때 최소 높이(120px)를 확보해 항상 보이게 한다.
                    style={showRowResizer
                      ? { flex: `${1 - hogaRowRatio} 1 0%`, minHeight: 120 }
                      : { flex: '1 1 0%', minHeight: 0 }}
                  >
                    <FinancePanel />
                  </div>
                )}
              </div>
            )}
            {showHogaCol && (
              <div className="flex items-center justify-center" style={{ gridColumn: '2', gridRow: '1' }}>
                <ColumnResizer side="left" />
              </div>
            )}
            {panels.orderPanel && (
              // #13: 형제 열 셀과 동일하게 min-h-0/overflow-hidden 부여 —
              //   없으면 전략매매 '상세설정' 펼침 시 셀이 행 높이를 넘어 늘어나고(잘림) 내부 스크롤이 안 먹힘.
              <div className="flex flex-col overflow-hidden min-h-0" style={{ gridColumn: '3', gridRow: '1' }}>
                {/* 모의투자 모드(기본 꺼짐) — 켜면 이 열이 내장 모의투자로 바뀐다.
                    증권사 계정·API 키 없이 실시세로 연습하고 주문은 밖으로 안 나간다.
                    끄면 기존 주문 패널이 그대로 돌아온다(동작 변경 없음). */}
                <PanelBoundary name="주문창">
                  {panels.paperTrading ? <PaperTradingPanel /> : <OrderPanelRouter />}
                </PanelBoundary>
              </div>
            )}
            {showOrderCol && (
              <div className="flex items-center justify-center" style={{ gridColumn: '4', gridRow: '1' }}>
                <ColumnResizer side="right" />
              </div>
            )}
            {/* c5 메인열 — 차트 / [세로 핸들] / 포트폴리오(잔고) 를 비율로 세로 분할.
                v18 — 차트를 크게: 둘 다 켜지면 chartRowRatio 로 나누고 사이에 RowResizer.
                하나만 켜지면 전체(flex-1) 차지. RowResizer 재사용(onRatioChange 로 차트 비율 주입). */}
            {(panels.chart || panels.portfolio) && (
              <div
                ref={mainColRef}
                className="flex flex-col overflow-hidden min-h-0"
                style={{ gridColumn: '5', gridRow: '1' }}
              >
                {panels.chart && (
                  <div
                    className="overflow-hidden min-h-0"
                    style={showChartResizer ? { flex: `${chartRowRatio} 1 0%` } : { flex: '1 1 0%' }}
                  >
                    <PanelBoundary name="차트">
                      <ChartPanelRouter />
                    </PanelBoundary>
                  </div>
                )}
                {showChartResizer && (
                  <RowResizer
                    containerRef={mainColRef}
                    onRatioChange={setChartRowRatio}
                    title="드래그하여 차트 / 잔고 세로 크기 조절"
                  />
                )}
                {panels.portfolio && (
                  <div
                    className="overflow-hidden min-h-0"
                    style={showChartResizer ? { flex: `${1 - chartRowRatio} 1 0%` } : { flex: '1 1 0%' }}
                  >
                    <PanelBoundary name="포트폴리오">
                      <PortfolioPanel />
                    </PanelBoundary>
                  </div>
                )}
              </div>
            )}
          </div>
          {/* 코인 인스턴스: 코인 시세바를 하단(StatusBar 위)으로 이동 (② 요구) */}
          {isCoin && showTopAddon && (
            <div className="px-2 pb-1 shrink-0">
              <CoinTicker />
            </div>
          )}
          {/* 코인 인스턴스면 StatusBar 의 KOSPI/KOSDAQ 지수를 숨긴다 (코인엔 무의미).
              자산군은 장 상태 배지가 **어느 시장**을 말할지 정한다 — 미국주식 인스턴스에
              KRX 장중/휴장을 적으면 정반대를 말하게 된다(그쪽 장은 우리 밤에 열린다). */}
          <StatusBar hideIndices={isCoin} assetClass={activeAssetClassOf(activeInstance)} />
        </>
      )}

      {/* ── 전략매매 탭 ────────────────────────────────────── */}
      {mainTab === 'strategy' && (
        <div className="flex-1 overflow-hidden px-2 pb-2">
          <div className="h-full grid gap-1" style={{ gridTemplateColumns: '1fr 300px' }}>
            {/* 좌: 전략 실행 목록.
                ★래퍼에 `panel` 을 주지 않는다★ `PortfolioPanel` 루트(:201)가 이미 `.panel` 이라
                둘 다 주면 같은 1px 테두리가 맞붙어 이 표만 2px 로 굵어지고 모서리가 겹친다
                (조각 ㋷⁵ 실측: 왼쪽 가장자리 `#28324A` 2화소 → 1화소). 오른쪽 `StrategyPanel`
                루트는 `.panel` 이 아니라 그쪽 래퍼의 `panel` 은 그대로 둔다. */}
            <div className="h-full overflow-hidden">
              <PanelBoundary name="포트폴리오">
                <PortfolioPanel />
              </PanelBoundary>
            </div>
            {/* 우: 전략 패널 */}
            <div className="panel h-full overflow-auto">
              <PanelBoundary name="전략">
                <StrategyPanel />
              </PanelBoundary>
            </div>
          </div>
        </div>
      )}

      {/* ── 예약 매매 탭 (v9 LEGAL: 사용자 사전 동의 시스템트레이딩) ─── */}
      {mainTab === 'scheduled' && (
        <div className="flex-1 overflow-hidden px-2 pb-2">
          <ScheduledStrategyPanel />
        </div>
      )}

      {/* ── WILD_SNIPER 탭 (v9: 시그널 스캐너만, 실주문 ✗) ───────── */}
      {mainTab === 'sniper' && (
        <div className="flex-1 overflow-hidden px-2 pb-2">
          <WildSniperPanel />
        </div>
      )}

      {/* ── 조건검색 탭 (S12: 핀큐AI 자체 조건 빌더+프리셋, 스캔=READ-ONLY,
             등록은 [예/아니오] 사전동의 ScheduledStrategy 경로만) ─── */}
      {mainTab === 'condition' && (
        <div className="flex-1 overflow-hidden px-2 pb-2">
          <ConditionSearchPanel />
        </div>
      )}

      {/* ── 트레이닝 탭 ────────────────────────────────────── */}
      {mainTab === 'training' && (
        <div className="flex-1 overflow-hidden">
          <TrainingSystem />
        </div>
      )}

      {/* ── W차트 탭 (구 도구탭 — 봉별 등락률 분포 확장 차트) ──── */}
      {mainTab === 'wchart' && (
        <div className="flex-1 overflow-hidden px-2 pb-2">
          <WChartPanel />
        </div>
      )}

      {/* ── 멀티호가 탭 (구 도구탭 — N종목 호가 그리드) ───────── */}
      {mainTab === 'multibook' && (
        <div className="flex-1 overflow-hidden px-2 pb-2">
          <MultiOrderbook />
        </div>
      )}

      {/* ── 테마 탭 (구 도구탭 — 실시간 테마 순위) ────────────── */}
      {mainTab === 'theme' && (
        <div className="flex-1 overflow-hidden px-2 pb-2">
          <ThemePanel />
        </div>
      )}

      {/* ── 호가플레이어 탭 (구 도구탭 — 과거 시세 배속 재생) ──── */}
      {mainTab === 'playback' && (
        <div className="flex-1 overflow-hidden px-2 pb-2">
          <OrderbookPlayback />
        </div>
      )}

      {/* ── 전략마켓 탭 (Phase C1 — 회원 조건식/전략 '설정 공유' 마켓플레이스.
             투자자문·매수추천·수익보장 아님 — 고지문 상시 노출은 패널 내부에서) ── */}
      {mainTab === 'marketplace' && (
        <div className="flex-1 overflow-hidden px-2 pb-2">
          <MarketplacePanel />
        </div>
      )}

      {/* ── 웹훅 탭 (Phase D2 — 오픈 트리거 웹훅. 외부 신호는 방아쇠일 뿐:
             회원이 사전 등록·동의한 설정만 실행, 본문 주문 파라미터는 서버가 무시.
             고지문 상시 노출은 패널 내부에서) ── */}
      {mainTab === 'webhooks' && (
        <div className="flex-1 overflow-hidden px-2 pb-2">
          <WebhookPanel />
        </div>
      )}

      {/* (#23) '내 기록'은 전용 탭에서 제거되고 화면 하단 BottomLogDrawer 로 이동했다.
             과거 저장된 mainTab==='mylogs' 이면 통합 대시보드를 보여주는 폴백. */}
      {mainTab === 'mylogs' && (
        <div className="flex-1 overflow-hidden">
          <UnifiedDashboard />
        </div>
      )}

      {/* ── 투자분석 탭 (코인·국내주식·미국주식 실시간 분석 대시보드 + 초보자 그래프
             가이드. 시세는 실데이터만(§178), 교육용 참고 — 투자권유·수익보장 아님) ── */}
      {mainTab === 'analysis' && (
        <div className="flex-1 overflow-hidden px-2 pb-2">
          <InvestmentDashboard />
        </div>
      )}

      {/* (#44) '내 기록'은 별도 줄을 없애고 StatusBar 칸에 임베드됨 — 여기서는 렌더하지 않는다. */}

      {/* #28 부가서비스 플로팅 창 (드래그·최소화/최대화/닫기) */}
      <ToolWindowHost />

      {/* Modals */}
      {showStrategyModal && <StrategyModal />}
      {showBacktestModal && <BacktestModal />}
      {showLayoutModal && <LayoutModal />}
    </div>
  )
}
