/**
 * Workspace Layout Persistence (v14 — 명세서 3.1.1)
 *
 * 데스크톱 9영역 트레이딩 워크스페이스의 레이아웃 상태를 사용자별 localStorage 에
 * 저장하고 앱 재시작 시 복원한다.
 *
 * 저장 항목:
 * - mainTab: 마지막 활성 탭 (dashboard/trading/scheduled/strategy/sniper/training)
 * - panelVisibility: 각 패널의 표시 여부 (OrderBook/Chart/Order/Finance/Portfolio)
 * - columnPreset: 그리드 컬럼 비율 preset (default/wide-chart/compact)
 * - showTopAddon: 상단 AI 추천 + 코인 티커 영역 표시 여부
 *
 * v15 재배치 — 컬럼 의미 변경: '호가px 주문px 1fr'
 *   1열 = 호가열(호가창+재무), 2열 = 주문열(세로 전체), 3열(1fr) = 메인열(차트+포트폴리오)
 *   구 구조('180px 1fr 220px') 저장값과 호환되지 않으므로 localStorage 키를 v2 로 올림.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

// 매매 그룹(dashboard~condition) + 도구 그룹(training·wchart·multibook·theme·playback)
// 도구 그룹 = 구 알파시스템 우상단 도구탭(트레이닝·W차트·멀티호가·테마·호가플레이어) 재현
// S12(2026-07) — 'condition' 조건검색 탭 추가 (핀큐AI 자체 조건 빌더 + 프리셋)
// C1(2026-07) — 'marketplace' 전략마켓 탭 추가 (설정 공유 마켓플레이스 — 투자자문 아님)
// D2(2026-07) — 'webhooks' 오픈 트리거 웹훅 탭 추가 (사전 동의 설정만 외부 신호로 트리거)
// 2026-07 — 'mylogs' 내 기록 탭 추가 (본인 접속 로그 + 매매 로그 조회, READ-ONLY)
// 2026-07 — 'analysis' 투자분석 탭 추가 (시장개요·등락상위·실시간캔들+초보자 그래프 가이드)
export type MainTab =
  | 'dashboard' | 'trading' | 'scheduled' | 'strategy' | 'sniper' | 'condition'
  | 'training' | 'wchart' | 'multibook' | 'theme' | 'playback' | 'marketplace'
  | 'webhooks' | 'mylogs' | 'analysis'

export type ColumnPreset = 'default' | 'wide-chart' | 'compact'

export interface PanelVisibility {
  orderBook: boolean
  chart: boolean
  orderPanel: boolean
  finance: boolean
  portfolio: boolean
  /**
   * 모의투자 모드 — 켜면 주문 열이 내장 모의투자 패널로 바뀐다.
   * 증권사 계정·API 키 없이 실시세로 연습하고, 주문은 밖으로 나가지 않는다.
   * ★기본 false★ — 켜기 전까지 기존 주문 패널 동작이 그대로 유지된다.
   */
  paperTrading: boolean
}

export const DEFAULT_PANELS: PanelVisibility = {
  orderBook: true,
  chart: true,
  orderPanel: true,
  finance: true,
  portfolio: true,
  paperTrading: false,
}

// v15 재배치 — '호가열 / 주문열 / 메인열(1fr)' 순서
export const COLUMN_PRESETS: Record<ColumnPreset, string> = {
  default: '200px 260px 1fr',      // 호가열 / 주문열 / 메인(차트+포트폴리오)
  'wide-chart': '180px 240px 1fr', // 메인(차트) 비중 ↑
  compact: '170px 220px 1fr',      // 좁은 모니터용
}

// v14 polish — 사용자 커스텀 컬럼 너비 (drag-to-resize 결과 영속)
// v15 재배치 — left = 호가열(호가창+재무), right = 주문열(세로 전체) 너비
export interface CustomColumns {
  left: number   // 호가열 (px)
  right: number  // 주문열 (px)
}

export const DEFAULT_CUSTOM_COLUMNS: CustomColumns = {
  left: 200,
  right: 260,
}

// 범위 제한 (드래그 시 적용) — LEFT=호가열, RIGHT=주문열
export const COL_MIN_LEFT = 140
export const COL_MAX_LEFT = 340
export const COL_MIN_RIGHT = 220
export const COL_MAX_RIGHT = 420

// v17 세로 리사이즈 — 호가열의 상단(호가창) 비중(0~1). 나머지가 재무/뉴스.
// 회장님 피드백: 호가창이 너무 작다 → 사용자가 호가창↔재무 세로 크기 자유 조절.
// fr 비율로 저장(px 아님) — 창 높이 변해도 비율 유지.
export const ROW_MIN_RATIO = 0.2   // 호가창 최소 20%
export const ROW_MAX_RATIO = 0.85  // 호가창 최대 85% (재무 최소 15%)
export const DEFAULT_HOGA_ROW_RATIO = 0.55  // 기본 호가창 55% : 재무 45%

// v18 세로 리사이즈 — 메인열의 상단(차트) 비중(0~1). 나머지가 포트폴리오(잔고).
// 회장님 피드백: 차트를 크게 → 사용자가 차트↔포트폴리오 세로 크기 자유 조절.
// hogaRowRatio 와 동일 패턴(fr 비율 저장, px 아님).
export const DEFAULT_CHART_ROW_RATIO = 0.6  // 기본 차트 60% : 포트폴리오 40%

interface LayoutState {
  mainTab: MainTab
  panels: PanelVisibility
  columnPreset: ColumnPreset
  customColumns: CustomColumns       // v14 polish — 사용자 드래그 너비
  useCustomColumns: boolean           // true 면 preset 무시하고 customColumns 사용
  hogaRowRatio: number                // v17 — 호가열 상단(호가창) 비중 0~1, 나머지는 재무
  chartRowRatio: number               // v18 — 메인열 상단(차트) 비중 0~1, 나머지는 포트폴리오
  showTopAddon: boolean
  /**
   * 상단 탭줄의 「부가서비스」 도구 탭 여덟 개를 접어 두었는가 (조각 ᵗᵃᵇ-b²ᵃ).
   *
   * ★왜 있나(실측 2026-09-14 · `_tabrow_shrink_measured.json`)★ 상단 탭줄은
   * `flex-wrap` 이라 좁은 창·큰글씨에서 줄이 늘어난다 — 창 최소폭 1280 × 큰글씨 145%
   * 에서 **네 줄 132.9px**, 그 창의 전체 높이는 720px 이다. 그 높이는 `shrink-0` 라
   * 차트·호가에서 그대로 빠진다. 여덟 개 도구 탭은 **새 창으로 여는 부가 기능**이라
   * (`openToolWindow`) 매매 중에는 늘 필요하지 않은데도 자리를 늘 차지했다.
   *
   * ★기본은 «펼침»이다★ 접는 것은 고객이 고른다 — 기본을 접어 두면 여덟 개 도구가
   * 말없이 사라진 것처럼 보인다(§178). 접었을 때도 몇 개가 접혔는지 버튼에 적는다.
   */
  toolTabsCollapsed: boolean
  // 레이아웃 모달 표시 여부
  showLayoutModal: boolean
  /** 사용자가 모의투자 스위치를 직접 만진 적이 있는가 — 자동 켜기가 이 선택을 덮지 않는다. */
  paperTradingUserSet: boolean

  // setters
  setMainTab: (t: MainTab) => void
  togglePanel: (key: keyof PanelVisibility) => void
  setColumnPreset: (p: ColumnPreset) => void
  setCustomColumns: (c: Partial<CustomColumns>) => void
  setUseCustomColumns: (v: boolean) => void
  setHogaRowRatio: (r: number) => void   // v17 — 호가창↔재무 세로 비율
  setChartRowRatio: (r: number) => void  // v18 — 차트↔포트폴리오 세로 비율
  toggleTopAddon: () => void
  /** 상단 탭줄의 「부가서비스」 도구 탭 묶음을 접거나 편다. */
  toggleToolTabs: () => void
  setShowLayoutModal: (v: boolean) => void
  /** 모의 인스턴스 접속 시 모의투자 패널을 한 번만 자동으로 켠다(사용자 선택 우선). */
  autoEnablePaperTrading: () => void
  resetLayout: () => void
}

export const useLayoutStore = create<LayoutState>()(
  persist(
    (set) => ({
      mainTab: 'trading',
      panels: DEFAULT_PANELS,
      columnPreset: 'default',
      customColumns: DEFAULT_CUSTOM_COLUMNS,
      useCustomColumns: false,
      hogaRowRatio: DEFAULT_HOGA_ROW_RATIO,
      chartRowRatio: DEFAULT_CHART_ROW_RATIO,
      showTopAddon: true,
      toolTabsCollapsed: false,
      showLayoutModal: false,
      paperTradingUserSet: false,

      setMainTab: (t) => set({ mainTab: t }),
      togglePanel: (key) =>
        set((s) => ({
          panels: { ...s.panels, [key]: !s.panels[key] },
          // 사용자가 모의투자 스위치를 직접 만졌다면 그 선택을 기억한다 —
          // 이후 자동 켜기가 사용자의 결정을 덮어쓰지 않게 한다.
          ...(key === 'paperTrading' ? { paperTradingUserSet: true } : null),
        })),

      /**
       * 모의 인스턴스로 접속했을 때 모의투자 패널을 **한 번만** 자동으로 켠다.
       *
       * ★왜 필요한가★ `paperTrading` 기본값은 false 이고, 켜는 스위치는
       * 레이아웃 설정 모달 안에만 있었다. 증권사 없이 '모의투자로 접속하기' 로
       * 들어온 고객은 **실주문 패널을 보게 되고**, 정작 쓰라고 만든 모의투자를
       * 찾지 못했다. 기능이 있어도 도달할 수 없으면 없는 것과 같다.
       *
       * ★사용자 선택은 절대 덮어쓰지 않는다★ 스위치를 한 번이라도 직접 만졌으면
       * (paperTradingUserSet) 아무것도 하지 않는다. 끈 사람에게 다시 켜주는 것은
       * 고장으로 느껴진다.
       */
      autoEnablePaperTrading: () =>
        set((s) =>
          s.paperTradingUserSet || s.panels.paperTrading
            ? {}
            : { panels: { ...s.panels, paperTrading: true } },
        ),
      setColumnPreset: (p) => set({ columnPreset: p, useCustomColumns: false }),
      setCustomColumns: (c) =>
        set((s) => {
          const left = c.left != null
            ? Math.min(COL_MAX_LEFT, Math.max(COL_MIN_LEFT, c.left))
            : s.customColumns.left
          const right = c.right != null
            ? Math.min(COL_MAX_RIGHT, Math.max(COL_MIN_RIGHT, c.right))
            : s.customColumns.right
          return {
            customColumns: { left, right },
            useCustomColumns: true,  // 드래그하면 자동으로 custom 모드 진입
          }
        }),
      setUseCustomColumns: (v) => set({ useCustomColumns: v }),
      // v17 — 호가창↔재무 세로 비율 (범위 클램프)
      setHogaRowRatio: (r) =>
        set({ hogaRowRatio: Math.min(ROW_MAX_RATIO, Math.max(ROW_MIN_RATIO, r)) }),
      // v18 — 차트↔포트폴리오 세로 비율 (호가와 동일한 0.2~0.85 클램프)
      setChartRowRatio: (r) =>
        set({ chartRowRatio: Math.min(ROW_MAX_RATIO, Math.max(ROW_MIN_RATIO, r)) }),
      toggleTopAddon: () => set((s) => ({ showTopAddon: !s.showTopAddon })),
      toggleToolTabs: () => set((s) => ({ toolTabsCollapsed: !s.toolTabsCollapsed })),
      setShowLayoutModal: (v) => set({ showLayoutModal: v }),
      resetLayout: () =>
        set({
          mainTab: 'trading',
          panels: DEFAULT_PANELS,
          columnPreset: 'default',
          customColumns: DEFAULT_CUSTOM_COLUMNS,
          useCustomColumns: false,
          hogaRowRatio: DEFAULT_HOGA_ROW_RATIO,
          chartRowRatio: DEFAULT_CHART_ROW_RATIO,
          showTopAddon: true,
          toolTabsCollapsed: false,
        }),
    }),
    {
      // v15 재배치 — 구 구조('180px 1fr 220px') 저장값이 새 레이아웃을 깨지 않도록 키 버전업
      name: 'alpha-layout-v2', // localStorage key
      partialize: (s) => ({
        mainTab: s.mainTab,
        panels: s.panels,
        paperTradingUserSet: s.paperTradingUserSet,
        columnPreset: s.columnPreset,
        customColumns: s.customColumns,
        useCustomColumns: s.useCustomColumns,
        hogaRowRatio: s.hogaRowRatio,   // v17 — 호가창↔재무 세로 비율 영속
        chartRowRatio: s.chartRowRatio, // v18 — 차트↔포트폴리오 세로 비율 영속
        showTopAddon: s.showTopAddon,
        // 접어 둔 선택은 앱을 다시 켜도 남는다 — 매번 다시 접게 하면 접는 뜻이 없다.
        toolTabsCollapsed: s.toolTabsCollapsed,
        // showLayoutModal 은 저장 안 함 (시작 시 항상 닫혀있어야 함)
      }),
    },
  ),
)


// Q-208 — useAccessibilityStore(Q-196)/useEnvSettingsStore(Q-206)/useChartSettingsStore(Q-207) 와
// 같은 공백: 같은 origin 에 창이 둘 이상 뜨면(싱글 인스턴스 락 없음) 한 창에서 바꾼 레이아웃
// (메인탭·패널표시·컬럼폭·세로비율·상단추천영역·도구탭접기)이 다른 창에는 재시작 전까지
// 반영되지 않았다. `storage` 이벤트는 "이 변경을 일으킨 창" 에는 안 오고 **다른** 창에만
// 온다 — 자기 자신을 되읽어 무한루프가 될 걱정은 없다. 필드별로 값이 있을 때만 반영해
// 파싱 실패·state 없음·개별 저장 필드 없음이면 그 필드의 기존 값을 그대로 둔다.
// showLayoutModal 은 partialize 가 저장하지 않으므로(시작 시 항상 닫힘) 이 동기화 대상이 아니다.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== 'alpha-layout-v2' || !e.newValue) return
    try {
      const parsed = JSON.parse(e.newValue) as {
        state?: Partial<
          Pick<
            LayoutState,
            | 'mainTab'
            | 'panels'
            | 'paperTradingUserSet'
            | 'columnPreset'
            | 'customColumns'
            | 'useCustomColumns'
            | 'hogaRowRatio'
            | 'chartRowRatio'
            | 'showTopAddon'
            | 'toolTabsCollapsed'
          >
        >
      }
      const s = parsed.state
      if (!s) return
      const patch: Partial<LayoutState> = {}
      if (s.mainTab !== undefined) patch.mainTab = s.mainTab
      if (s.panels !== undefined) patch.panels = s.panels
      if (s.paperTradingUserSet !== undefined) patch.paperTradingUserSet = s.paperTradingUserSet
      if (s.columnPreset !== undefined) patch.columnPreset = s.columnPreset
      if (s.customColumns !== undefined) patch.customColumns = s.customColumns
      if (s.useCustomColumns !== undefined) patch.useCustomColumns = s.useCustomColumns
      if (s.hogaRowRatio !== undefined) patch.hogaRowRatio = s.hogaRowRatio
      if (s.chartRowRatio !== undefined) patch.chartRowRatio = s.chartRowRatio
      if (s.showTopAddon !== undefined) patch.showTopAddon = s.showTopAddon
      if (s.toolTabsCollapsed !== undefined) patch.toolTabsCollapsed = s.toolTabsCollapsed
      if (Object.keys(patch).length > 0) useLayoutStore.setState(patch)
    } catch {
      /* 다른 창에서 온 손상된 값 — 이 창의 현재 상태를 유지 */
    }
  })
}

// 헬퍼 — 현재 활성 컬럼 templateColumns 문자열 반환
// v15 재배치 — '호가px 주문px 1fr' (호가열 / 주문열 / 메인열) 형식
export function getActiveGridColumns(state: LayoutState): string {
  if (state.useCustomColumns) {
    return `${state.customColumns.left}px ${state.customColumns.right}px 1fr`
  }
  return COLUMN_PRESETS[state.columnPreset]
}
