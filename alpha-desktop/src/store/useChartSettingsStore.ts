/**
 * useChartSettingsStore — 차트 지표 설정 localStorage 영속 저장소 (S13, 2026-07-09 회장님 지시)
 *
 * useEnvSettingsStore 패턴을 따른다(zustand persist).
 * 종목/기간이 바뀌어도, 앱을 재시작해도 사용자의 지표 구성이 유지된다.
 *
 * 기본값 = 기존 화면과 동일(급변 방지):
 *  - stock(국내주식 ChartPanel): MA5 + MA20 + 거래량 — 기존 하드코딩 구성 그대로
 *  - coin(CoinChartPanel 기본차트): 지표 없음 — 기존은 캔들만 표시했음
 *
 * ⚠️ 이 저장소는 차트 표시 설정 전용 — 주문/전략 로직과 무관하다.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type ChartKind = 'stock' | 'coin'

export interface MaLine {
  enabled: boolean
  period: number
}

export interface ChartIndicatorSettings {
  // 오버레이 (캔들 위)
  mas: MaLine[]                                                    // 다중 MA (슬롯 4개, 기간 커스텀)
  ema: { enabled: boolean; period: number }                        // EMA
  bollinger: { enabled: boolean; period: number; stdDev: number }  // 볼린저밴드
  // 서브패널 (차트 하단 스택)
  rsi: { enabled: boolean; period: number }                        // RSI (30/70 기준선)
  macd: { enabled: boolean; fast: number; slow: number; signal: number }
  volume: { enabled: boolean }                                     // 거래량
}

export const DEFAULT_CHART_SETTINGS: Record<ChartKind, ChartIndicatorSettings> = {
  stock: {
    mas: [
      { enabled: true, period: 5 },
      { enabled: true, period: 20 },
      { enabled: false, period: 60 },
      { enabled: false, period: 120 },
    ],
    ema: { enabled: false, period: 20 },
    bollinger: { enabled: false, period: 20, stdDev: 2 },
    rsi: { enabled: false, period: 14 },
    macd: { enabled: false, fast: 12, slow: 26, signal: 9 },
    volume: { enabled: true },
  },
  coin: {
    // #38: 코인 차트도 기본으로 이평선(MA5·MA20)+거래량을 표시 (주식과 동일 기본값).
    mas: [
      { enabled: true, period: 5 },
      { enabled: true, period: 20 },
      { enabled: false, period: 60 },
      { enabled: false, period: 120 },
    ],
    ema: { enabled: false, period: 20 },
    bollinger: { enabled: false, period: 20, stdDev: 2 },
    rsi: { enabled: false, period: 14 },
    macd: { enabled: false, fast: 12, slow: 26, signal: 9 },
    volume: { enabled: true },
  },
}

interface ChartSettingsState {
  settings: Record<ChartKind, ChartIndicatorSettings>
  // 부분 갱신 — kind 별 설정 객체를 불변 교체 (차트 rebuild effect 의존성용)
  patch: (kind: ChartKind, p: Partial<ChartIndicatorSettings>) => void
  setMa: (kind: ChartKind, index: number, p: Partial<MaLine>) => void
  reset: (kind: ChartKind) => void
}

// 저장본(구버전/부분)과 기본값의 깊은 병합 — 새 필드가 추가돼도 안전
function mergeKind(
  base: ChartIndicatorSettings,
  p?: Partial<ChartIndicatorSettings> | null,
): ChartIndicatorSettings {
  if (!p) return base
  return {
    mas:
      Array.isArray(p.mas) && p.mas.length === base.mas.length
        ? base.mas.map((m, i) => ({ ...m, ...(p.mas as MaLine[])[i] }))
        : base.mas,
    ema: { ...base.ema, ...p.ema },
    bollinger: { ...base.bollinger, ...p.bollinger },
    rsi: { ...base.rsi, ...p.rsi },
    macd: { ...base.macd, ...p.macd },
    volume: { ...base.volume, ...p.volume },
  }
}

export const useChartSettingsStore = create<ChartSettingsState>()(
  persist(
    (set) => ({
      settings: DEFAULT_CHART_SETTINGS,
      patch: (kind, p) =>
        set((s) => ({
          settings: { ...s.settings, [kind]: { ...s.settings[kind], ...p } },
        })),
      setMa: (kind, index, p) =>
        set((s) => ({
          settings: {
            ...s.settings,
            [kind]: {
              ...s.settings[kind],
              mas: s.settings[kind].mas.map((m, i) => (i === index ? { ...m, ...p } : m)),
            },
          },
        })),
      reset: (kind) =>
        set((s) => ({
          settings: { ...s.settings, [kind]: DEFAULT_CHART_SETTINGS[kind] },
        })),
    }),
    {
      name: 'alpha-chart-settings-v1',
      partialize: (s) => ({ settings: s.settings }),
      merge: (persisted, current) => {
        const p = persisted as Partial<ChartSettingsState> | undefined
        return {
          ...current,
          settings: {
            stock: mergeKind(DEFAULT_CHART_SETTINGS.stock, p?.settings?.stock),
            coin: mergeKind(DEFAULT_CHART_SETTINGS.coin, p?.settings?.coin),
          },
        }
      },
    },
  ),
)

// Q-207 — useAccessibilityStore(Q-196)/useEnvSettingsStore(Q-206) 와 같은 공백: 같은 origin 에
// 창이 둘 이상 뜨면(싱글 인스턴스 락 없음) 한 창에서 바꾼 차트 지표 구성이 다른 창에는
// 재시작 전까지 반영되지 않았다. `storage` 이벤트는 "이 변경을 일으킨 창" 에는 안 오고
// **다른** 창에만 온다 — 자기 자신을 되읽어 무한루프가 될 걱정은 없다.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== 'alpha-chart-settings-v1' || !e.newValue) return
    try {
      const parsed = JSON.parse(e.newValue) as {
        state?: { settings?: Partial<Record<ChartKind, ChartIndicatorSettings>> }
      }
      if (parsed.state?.settings) {
        useChartSettingsStore.setState({
          settings: {
            stock: mergeKind(DEFAULT_CHART_SETTINGS.stock, parsed.state.settings.stock),
            coin: mergeKind(DEFAULT_CHART_SETTINGS.coin, parsed.state.settings.coin),
          },
        })
      }
    } catch {
      /* 다른 창에서 온 손상된 값 — 이 창의 현재 상태를 유지 */
    }
  })
}
