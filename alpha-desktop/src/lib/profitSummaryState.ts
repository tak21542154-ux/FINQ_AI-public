// 수익현황 탭 요약(오늘·이번달·총 실현손익·승률) 을 낼지 말지의 판정 — 화면과 분리한 순수 함수.
//
// ★잔고(`balanceSummaryState`)와 같은 결함, 다른 실패 지점★
// `useAppStore.orders` 의 초기값도 `[]` 다. 그리고 체결내역 폴링
// (`useBridgePortfolio` → `bridgeFetch('/executions')`) 은 실패를 `catch {}` 로
// 삼켜 `setOrders` 를 **한 번도 부르지 않는다.** 그래서 체결내역을 못 읽은 화면과
// 오늘 거래가 없는 화면이 구분되지 않고, 둘 다
// **오늘/이번달/총 실현손익 `+0`(초록) · 승률 `0.0%`** 로 찍혔다.
// `winRate` 는 `total > 0 ? wins/total*100 : 0` 이라 그 `0.0%` 는 **집계된 적이 없는
// 숫자**다 — 없는 값을 있는 것처럼 말한 것(§178).
//
// ★잔고의 문구를 베끼지 않는다★ 잔고는 `/balance`, 여기는 `/executions` 다.
// 잔고가 보이는데 수익현황만 비는 경우가 실제로 있다(TR 두 개가 따로 논다).
// "잔고를 읽지 못했습니다" 라고 말하면 잔고 표가 채워져 있는 고객에게 거짓이 된다.
// ★다만 **할 일**(뒤 토막)은 같은 한 벌에서 가져온다★ 원인이 같은 회(브리지 미실행·
// 키움 미로그인)에 두 탭이 서로 다른 행동을 지시하면 그중 하나는 거짓이다.
// 새 낱말을 짓지 않는다 — 그 글자는 `balanceSummaryState` 가 이미 갖고 있다.
import { balanceUnloadedActionNote, type BalanceUnloadedReason } from './balanceSummaryState'
// ★'못 읽었다' 안의 사정을 이제 가른다(조각 `ᵈʳᵛ-ᵉˣᵉᶜʳˢⁿ`)★
// 종전에는 `/executions` 가 어떻게 실패했든 화면이 한 마디(「키움 브리지 연결을
// 확인해주세요」)로 뭉갰다. 그런데 브릿지 소스는 **두 사정을 다른 응답으로** 구분해
// 준다(`broker_bridge/bridge_server.py:1099~1100`):
//   · 요청 자체가 실패(연결 거부·타임아웃)     → 브리지 프로그램이 안 떠 있다
//   · `{"ok":false,"error":"not connected"}` → 브리지는 떴는데 키움에 로그인 전이다
// 두 번째 회의 고객은 **이미 실행 중인** 브리지 연결을 반복해서 확인했다. 할 일은
// 「브리지 창에서 로그인」 인데 화면이 그 말을 한 글자도 안 했다(§178).
// ★`no_data`·`deposit_missing` 은 여기 없다★ `/executions` 의 `ok:true` 응답은
// `_cache.get("executions", [])` 라 **항상** 배열을 싣는다(`:1105`) — 빈 배열은
// 「못 읽었다」가 아니라 **정말 0건**이다. 없는 갈래를 만들지 않는다.
export type ExecutionsUnloadedReason = Extract<BalanceUnloadedReason, 'bridge_down' | 'not_connected'>

export type ProfitSummaryKind = 'unloaded' | 'empty' | 'ready'

export interface ProfitSummaryState {
  kind: ProfitSummaryKind
  /** 요약 타일(실현손익 3개·승률)을 그릴지. 집계된 적이 없으면 그리지 않는다. */
  showStats: boolean
  /** 값이 없을 때 **무엇을 해야 값이 나오는지** 한 줄. 값이 있으면 null. */
  note: string | null
}

/**
 * 체결내역(`/executions`)을 못 읽었을 때의 문구. **여기가 원본이다** —
 * 체결·미체결 탭의 빈 표(`orderListState`)도 이 상수를 가져다 쓴다. 원인이 같은데
 * 탭마다 다른 말을 하면 둘 중 하나가 거짓이 된다.
 */
export const EXECUTIONS_UNLOADED_NOTE = '체결내역을 아직 읽지 못했습니다 — 키움 브리지 연결을 확인해주세요.'

const NOTE_UNLOADED = EXECUTIONS_UNLOADED_NOTE
const NOTE_EMPTY = '연동된 계좌에 당일 체결내역이 없습니다.'

// 앞 토막(진단) — 사정을 아는 회에만 쓴다. 모르면 위 `NOTE_UNLOADED` 그대로다.
// ★`not_connected` 의 진단은 잔고 탭의 그 글자다★ 그 문장은 잔고에 대해 아무 말도
// 하지 않으므로(브리지·로그인 상태만 말한다) 잔고 표가 채워진 고객에게도 참이다.
const STATE_BY_REASON: Record<ExecutionsUnloadedReason, string> = {
  bridge_down: '체결내역을 아직 읽지 못했습니다',
  not_connected: '키움 브리지는 실행 중이지만 증권사에 로그인되어 있지 않습니다',
}

/**
 * 체결내역(`/executions`)을 못 읽은 회의 한 줄 — **사정을 아는 회에는 그 사정을 말한다**.
 * 사정을 모르면(`null`) 종전 문장과 **한 글자도 다르지 않다**(시험이 못박는다).
 */
export function executionsUnloadedNote(reason: ExecutionsUnloadedReason | null): string {
  return reason === null
    ? NOTE_UNLOADED
    : `${STATE_BY_REASON[reason]} — ${balanceUnloadedActionNote(reason)}`
}

export function profitSummaryState(args: {
  loaded: boolean
  orderCount: number
  /** 못 읽은 회의 사정. 모르면 생략(종전과 같은 문장이 나온다). */
  unloadedReason?: ExecutionsUnloadedReason | null
}): ProfitSummaryState {
  const { loaded, orderCount, unloadedReason = null } = args
  // ★플래그보다 데이터가 우선★ 체결이 실제로 들어와 있으면 그건 읽은 것이다.
  // 스토어를 다른 경로로 채우는 코드가 생겨도 **실제 체결분을 숨기지 않는다**.
  //
  // ★매도가 0건이어도 `ready` 다★ 매수만 있는 날의 실현손익 `0` 은 **집계 결과**다.
  // 여기서 매도 건수로 다시 가르면 정상적으로 계산된 0 을 '못 읽었다' 로 숨기게 된다.
  if (orderCount > 0) return { kind: 'ready', showStats: true, note: null }
  if (!loaded) return { kind: 'unloaded', showStats: false, note: executionsUnloadedNote(unloadedReason) }
  return { kind: 'empty', showStats: false, note: NOTE_EMPTY }
}
