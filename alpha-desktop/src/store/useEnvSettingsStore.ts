/**
 * useEnvSettingsStore — 구 알파시스템 '환경설정' 값의 localStorage 영속 저장소
 *
 * 회장님 지시(2026-07): 구 알파 환경설정 모달을 재현하되 값은 실제로 저장한다(가짜 데이터 금지).
 * 여기 저장된 값은 전략매매 폼(StrategyForm)의 기본값으로 활용된다.
 *
 * ⚠️ 이 저장소는 UI 기본값/사용자 선호 저장 전용 — 주문 API 를 호출하지 않는다.
 *    실제 전략 등록은 StrategyForm 의 createScheduled(사전동의 예약매매) 경로만 사용한다.
 *
 * 매핑(구 환경설정 → StrategyForm/ScheduledStrategy):
 *   하락폭→dca_drop_pct · 배수→dca_multiplier · 회차→dca_max_tiers
 *   목표선→take_profit · 보유선→hold_line · 손절→stop_loss · 분할매수/매도→split_*
 *   반복매매→recursive · 최대 반복 횟수→recursive_max_cycles
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { getUserSettings, patchUserSettings } from '../api/backend'
import { toServerCommon, applyServerCommon } from '../lib/settingsSync'

export type FontMode = '선명' | '보통' | '크게'
export type ColorMode = '다크모드' | '라이트모드'

export interface EnvSettings {
  // 매수금 제한설정
  totalBuyLimit: string        // 총 매수금액 제한 (원, 빈값=무제한)
  perStockBuyLimit: string     // 종목당 매수금액 제한 (원, 빈값=무제한)
  // 매수전략 설정 (전략폼 기본값)
  dropPct: string              // 하락폭 dca_drop_pct
  multiplier: string           // 배수 dca_multiplier
  maxTiers: number             // 회차 dca_max_tiers
  blockConsecutive: boolean    // 연속 차수 매수금지
  // 시스템매매설정
  strategyMode: '실행' | '정지' // 전략 모드
  aiMode: '포착' | '정지'       // AI 모드
  recommendLimit: string        // 추천 종목수 제한 (개)
  // 회차별 매도전략 설정 (전략폼 기본값)
  targetPct: string            // 목표선 take_profit
  holdQty: string              // 보유수량 (100/50/…) — 100 미만이면 절반익절
  holdLineMode: '목표가보유선' | '손절선사용'
  holdLineDone: boolean        // [완]
  splitBuyCount: string        // 분할매수 횟수
  splitBuyInterval: string     // 분할매수 간격(초)
  splitSellCount: string       // 분할매도 횟수
  splitSellInterval: string    // 분할매도 간격(초)
  stopLossPct: string          // 손절선 stop_loss
  recursive: '사용' | '사용안함' // 반복매매
  /* 반복 한도 `recursive_max_cycles`(0~100) — ★빈칸·0 은 「반복 0회」가 아니라
     ⟪청산 후 만료일까지 무제한 재진입⟫ 이다★ (엔진 `scheduled_strategy_engine.py:4898`
     이 0 을 falsy 로 보아 한도 비교를 건너뛴다). 이 칸이 여기에 ⟪0개⟫ 였던 동안
     전략 폼의 그 칸은 `useState('')` 라 **열 때마다 빈칸(=무제한)으로 돌아갔다** —
     늘 「3회」 로 쓰는 고객이 매번 다시 적어야 했다(조각 `ᵈʳᵛ-ʳᶜʸᶜᵉⁿᵛ`).
     ★옛 저장본에는 이 키가 없다★ `undefined` 로 읽히고 싣는 식이 0 을 내므로
     아무것도 안 고친 고객의 등록은 어제와 한 바이트도 같다(§178) —
     읽는 자리는 `envRecursiveEntry.ts` 한 벌이다. */
  recursiveMaxCycles: string   // 최대 반복 횟수 recursive_max_cycles (빈값=0=무제한)
  // 기본설정
  alertSound: boolean          // 알림설정[소리]
  orderConfirm: boolean        // 주문확인[사용]
  fontMode: FontMode           // 글꼴[선명]
  colorMode: ColorMode         // 색상모드[다크모드]
}

// 구 알파 file_116 기본값(하락폭 -0.5%, 배수 1, 회차 1차, 목표선 0%, 보유선=목표가보유)에
// 실동작 안전 기본값을 얹음(목표/손절 0 은 위험 → 5/7 로).
export const DEFAULT_ENV_SETTINGS: EnvSettings = {
  totalBuyLimit: '',
  perStockBuyLimit: '',
  dropPct: '5.0',
  multiplier: '1',
  maxTiers: 3,
  blockConsecutive: false,
  strategyMode: '실행',
  aiMode: '포착',
  recommendLimit: '10',
  targetPct: '5.0',
  holdQty: '100',
  holdLineMode: '목표가보유선',
  holdLineDone: false,
  splitBuyCount: '1',
  splitBuyInterval: '10',
  splitSellCount: '1',
  splitSellInterval: '10',
  stopLossPct: '7.0',
  recursive: '사용안함',
  recursiveMaxCycles: '',
  alertSound: true,
  orderConfirm: true,
  fontMode: '선명',
  colorMode: '다크모드',
}

interface EnvSettingsState {
  settings: EnvSettings
  showEnvModal: boolean
  setShowEnvModal: (v: boolean) => void
  // 부분 저장(적용 버튼) — 여러 필드를 한 번에 갱신
  saveSettings: (patch: Partial<EnvSettings>) => void
  resetSettings: () => void
  /**
   * 서버 공통값을 당겨와 로컬에 얹는다(2026-10-11, PC·폰 동기화).
   * ★로그인 직후 한 번 부른다★(`Step1Login.tsx`) — 모달의 편집 버퍼(`draft`)는
   * 열릴 때 스토어 값을 그대로 베끼므로, 모달이 열리기 **전에** 스토어가
   * 최신이어야 한다. 베스트에포트 — 실패해도 조용히 지나간다(§178, 로컬 값은
   * 그대로 유효하다).
   */
  syncFromServer: () => Promise<void>
}

export const useEnvSettingsStore = create<EnvSettingsState>()(
  persist(
    (set, get) => ({
      settings: DEFAULT_ENV_SETTINGS,
      showEnvModal: false,
      setShowEnvModal: (v) => set({ showEnvModal: v }),
      saveSettings: (patch) => {
        set((s) => ({ settings: { ...s.settings, ...patch } }))
        // ★서버에도 올린다(베스트에포트)★ 토니 지시 — 바뀔 때마다 서버에 적어야
        //   폰이 다음에 실행할 때 이 값을 받는다. 실패해도 로컬 저장(위 set)과
        //   이 함수의 동작은 한 글자도 안 바뀐다 — 실패를 삼키되 콘솔에는 남긴다.
        void patchUserSettings(toServerCommon(get().settings) as unknown as Record<string, unknown>)
          .catch((e) => console.warn('[envSettings] server sync(save) 건너뜀', e))
      },
      resetSettings: () => set({ settings: DEFAULT_ENV_SETTINGS }),
      syncFromServer: async () => {
        try {
          const server = await getUserSettings()
          if (server) set((s) => ({ settings: applyServerCommon(s.settings, server) }))
        } catch (e) {
          console.warn('[envSettings] server sync(load) 건너뜀', e)
        }
      },
    }),
    {
      name: 'alpha-env-settings-v1',
      // showEnvModal 은 저장 안 함(시작 시 항상 닫힘)
      partialize: (s) => ({ settings: s.settings }),
    },
  ),
)

// Q-206 — useAccessibilityStore(Q-196)와 같은 공백: 같은 origin 에 창이 둘 이상 뜨면
// (싱글 인스턴스 락 없음) 한 창에서 바꾼 환경설정(목표선·손절선·전략모드·AI모드 등 —
// StrategyForm 기본값의 원천)이 다른 창에는 재시작 전까지 반영되지 않았다.
// `storage` 이벤트는 "이 변경을 일으킨 창" 에는 안 오고 **다른** 창에만 온다 — 자기 자신을
// 되읽어 무한루프가 될 걱정은 없다.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== 'alpha-env-settings-v1' || !e.newValue) return
    try {
      const parsed = JSON.parse(e.newValue) as { state?: { settings?: EnvSettings } }
      if (parsed.state?.settings) useEnvSettingsStore.setState({ settings: parsed.state.settings })
    } catch {
      /* 다른 창에서 온 손상된 값 — 이 창의 현재 상태를 유지 */
    }
  })
}
