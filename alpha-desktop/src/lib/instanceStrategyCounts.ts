/**
 * instanceStrategyCounts — 인스턴스별 '실행 중인 전략 수' 판정 (2026-08-28)
 *
 * ★왜 있나★ `TradingInstance.runningStrategies` 에는 **writer 가 한 줄도 없다.**
 * 생성 경로(`Step2Broker`·`InstanceAddModal`·`useInstanceHydrate`)가 전부 `0` 을 넣고
 * 끝이고, 그 뒤로 값을 채우는 코드가 없다. 그래서 통합 대시보드 인스턴스 표의 '전략'
 * 열은 전략이 몇 개 돌든 **늘 `0`** 이었다 — 세어 본 적 없는 숫자를 집계 결과처럼
 * 보여 준 것이다(§178).
 *
 * 진짜 재료는 서버에 있다: `listScheduled()` 가 예약전략 전건을 주고, 각 건에
 * `instance_id`(= `trading_instances.id` = 데스크톱 `TradingInstance.backendId`)가
 * 달려 있다(백엔드 `models.py:507` FK 확인함). 그것을 인스턴스별로 센다.
 *
 * 판정을 화면에서 떼어 순수 함수로 둔 이유는 잔고 탭(`balanceSummaryState.ts`)·
 * 오늘의 매매 시작 창(`launchOverview.ts`) 과 같다 — 회귀를 테스트로 못 박기 위해서다.
 */
import type { ScheduledStrategyDto } from '../api/backend'

/**
 * '실행 중' 으로 세는 상태.
 * - `pending_entry` : 등록됨, 서버 엔진이 진입 조건을 보고 있다 → 돌고 있다
 * - `entered`       : 매수 체결, 청산 조건을 보고 있다 → 돌고 있다
 * 나머지는 세지 않는다 — `paused` 는 고객이 멈춘 것이고,
 * `exited`·`expired`·`cancelled` 는 끝난 것이다.
 */
const RUNNING_STATUS = new Set(['pending_entry', 'entered'])

export function isRunningStrategy(status: string): boolean {
  return RUNNING_STATUS.has(status)
}

/** 서버 응답 → `{ [instance_id]: 실행중 전략 수 }`. 0 건인 인스턴스는 키가 없다. */
export function countRunningByInstance(
  items: ScheduledStrategyDto[] | null | undefined,
): Record<number, number> {
  const out: Record<number, number> = {}
  if (!Array.isArray(items)) return out
  for (const it of items) {
    if (!it || typeof it.instance_id !== 'number') continue
    if (!isRunningStrategy(it.status)) continue
    out[it.instance_id] = (out[it.instance_id] ?? 0) + 1
  }
  return out
}

/**
 * 서버가 한 번에 주는 최대 행 수 — `alpha-backend/app/api/routes/scheduled_strategy.py:1151`
 * 의 `.limit(200)`. 넘으면 **조용히 잘려서** 실행 중인 전략이 목록에서 빠진다.
 * 잘린 줄 모르고 세면 화면이 실제보다 적은 수를 단정한다 — 그래서 `atLeast` 로 구분한다.
 */
export const SCHEDULED_LIST_LIMIT = 200

/** 이번 응답이 서버 상한에 닿아 잘렸을 수 있는가. */
export function isTruncated(...lengths: number[]): boolean {
  return lengths.some((n) => n >= SCHEDULED_LIST_LIMIT)
}

export type StrategyCountView =
  /** 세어 본 적이 없다 — 숫자를 찍으면 안 된다. `reason` 을 화면에 한 줄로 말한다. */
  | { kind: 'unknown'; reason: string }
  /**
   * 실제로 센 값. `0` 도 여기로 온다 — '받아 보니 0' 이다.
   * `atLeast` 면 서버 목록이 상한에 닿아 잘렸을 수 있다 → 화면은 `N+` 로 찍는다.
   */
  | { kind: 'value'; count: number; atLeast: boolean }

/**
 * 한 인스턴스의 '전략' 칸에 무엇을 찍을지.
 *
 * @param loaded    `listScheduled()` 응답을 이번 세션에서 실제로 받았는가
 * @param backendId 인스턴스의 백엔드 PK — 없으면 서버 전략과 이을 방법이 없다
 * @param counts    `countRunningByInstance()` 결과
 * @param truncated 서버 목록이 상한(200)에 닿아 잘렸을 수 있는가
 */
export function strategyCountView(
  loaded: boolean,
  backendId: number | null | undefined,
  counts: Record<number, number>,
  truncated = false,
): StrategyCountView {
  if (backendId == null) {
    // ★막는 쪽으로 틀리지 않는다★ 서버에 등록된 전략이 있어도 이을 열쇠가 없으므로
    // 0 이라고 단정하지 않는다. 로그인 전이거나 서버 등록 전 인스턴스가 여기 온다.
    return { kind: 'unknown', reason: '서버에 등록되지 않은 인스턴스입니다 — 전략 수를 셀 수 없습니다.' }
  }
  if (!loaded) {
    return { kind: 'unknown', reason: '전략 목록을 아직 받지 못했습니다.' }
  }
  return { kind: 'value', count: counts[backendId] ?? 0, atLeast: truncated }
}

/* ── 표 아래 '전략 열의 —' 안내문 ──────────────────────────────────────────
   ★왜 떼어 내는가(2026-09-23, 조각 `ᵈʳᵛ-g⁶ᵃ²‴`)★ 이 안내문은 화면에
   글자 그대로 박혀 있었고, 이유를 **단정했다** — 「로그인과 서버 연결을
   확인해주세요」. 그런데 못 받은 회는 갈래가 갈린다:
   · 토큰이 없는 회 — 화면이 **알고 있다**(`getAuthToken()` 이 빈 값이라
     요청을 아예 안 보낸다). 이때 「서버 연결」은 확인할 것이 없다.
   · 요청이 실패한 회 — `catch` 가 사유를 **들고 있었는데 버렸다**.
     서버가 한국어로 알려 준 사유(예: 「세션이 만료되었습니다」)도 같이 버려졌다.
   그래서 고객은 멀쩡한 공유기를 의심하거나, 다시 로그인하면 될 일에
   서버 상태를 들여다봤다. 이제 **아는 만큼만** 말한다 — 사유를 얻은 회에는
   그 말을 싣고, 못 얻은 회에는 원인을 고르지 않는다(§178).

   ★새 어휘를 짓지 않는다★ 사유 문장은 부르는 쪽이 이미 제품 한 벌로 정해 둔
   `apiErrorText`·`NOT_LOGGED_IN_ACTION_TEXT` 로 만들어 넘긴다. 이 함수가 하는 일은
   **머리말과 잇는 것**뿐이고, 잇는 꼴(`… — 사유`)은 바로 위 두 줄
   (「평가금액 열의 '—' (…) — …」·「시작할 수 없는 계좌 (…) — …」)과 같다. */

/** 사유를 모를 때의 머리말 — 이 문장은 **원인을 고르지 않는다.** */
export const STRATEGY_COUNT_NOTE_HEAD =
  "전략 열의 '—' 는 전략 목록을 아직 받지 못했다는 뜻입니다"

/**
 * 표 아래 한 줄.
 *
 * @param reason 이번에 못 받은 사유(`apiErrorText` 가 만든 한 문장). 모르면 `null`.
 */
export function strategyCountFailNote(reason: string | null | undefined): string {
  const r = (reason ?? '').trim()
  return r ? `${STRATEGY_COUNT_NOTE_HEAD} — ${r}` : `${STRATEGY_COUNT_NOTE_HEAD}.`
}
