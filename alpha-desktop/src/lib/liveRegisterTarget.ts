/**
 * liveRegisterTarget — 「간편 등록」이 담을 계좌를 고를 때 **주문이 안 나가는 계좌를 건너뛴다** (순수)
 *
 * ★왜 있나 — 지어낸 문제가 아니다 (2026-09-20 · BACKLOG ᵈʳᵛ-a²ᵃ · `git grep` 으로 셌다)★
 *  `createScheduled` 를 부르는 PC 화면 중 `StrategyForm`·`AIRecommendations` 는
 *  `deadInstanceNotice` 로 막는데, 조건검색 간편등록(`RegisterConfirmModal`)의 고르개는
 *  **`backendId` 와 자산군만** 본다(`selectable:false` 를 보는 줄이 0곳이었다).
 *  그래서 유안타·KB·NXT·IBKR·Schwab·TD·삼성·미래에셋·대신·NH 로 만든 계좌가 골라지면
 *  등록은 200 으로 성공하고, 조건이 도달해도 엔진이
 *  `broker is None` 으로 떨어져(`scheduled_strategy_engine.py:2859`) 아무것도 안 나간다 —
 *  고객은 만료까지 「감시중」만 본다.
 *
 * ★막기 전에 «보낸다»★ 폰은 이 자리를 `firstLiveInstance` 로 푼다 — 고를 때부터 죽은
 *  계좌를 건너뛴다(`app/ai-picks.tsx:153`). PC 도 같은 규약을 쓴다. 살아 있는 계좌가
 *  있으면 고객은 아무 말도 안 듣고 그대로 등록된다(막지 않는다).
 *
 * ★판정도 문장도 새로 짜지 않는다★ "붙을 수 있는가" 는 `deadInstanceNotice` →
 *  `brokerSupport` 한 벌이고, 막을 때 할 말은 `deadInstanceBlockLine` 한 벌이다.
 *  백엔드에 어댑터가 생겨 그 목록에서 빠지면 이 건너뜀도 같이 사라진다.
 */
import { deadInstanceNotice } from './deadInstanceNotice'
import { deadInstanceBlockLine } from './deadInstanceRegisterBlock'

/** 고르는 데 필요한 칸만. 화면 타입(`TradingInstance`)이 이걸 만족한다. */
export interface LiveTargetCandidate {
  id: string
  brokerType?: string | null
  brokerName?: string | null
}

export interface LiveRegisterTarget<T> {
  /** 이 등록을 담을 계좌. 후보가 전부 죽었으면 `null`. */
  target: T | null
  /**
   * 후보가 **있었는데 전부 주문이 안 나가는 계좌** 라서 `null` 일 때 화면에 실을 한 줄.
   * 그 밖에는 `null` — 후보가 애초에 0건인 것(미연결·시장 불일치)은 이 함수가 말할 일이
   * 아니다. 그쪽 문장은 `registerTargetView` 가 이미 갖고 있다.
   */
  deadLine: string | null
}

/**
 * 이미 «시장이 맞고 백엔드에 붙은» 으로 걸러 둔 후보 중에서 담을 계좌를 고른다.
 *
 * 순서: 활성 계좌가 후보에 있고 살아 있으면 그것 → 아니면 살아 있는 후보 중 첫 번째 →
 * 살아 있는 후보가 0건이면 `null` + 왜인지(`deadLine`).
 */
export function pickLiveRegisterTarget<T extends LiveTargetCandidate>(input: {
  /** 시장·연결 조건을 이미 통과한 후보들. */
  candidates: T[]
  /** 지금 활성인 계좌(후보가 아닐 수도 있다). */
  active?: T | null
}): LiveRegisterTarget<T> {
  const candidates = input.candidates ?? []
  const live = candidates.filter((i) => deadInstanceNotice(i) === null)

  const active = input.active ?? null
  if (active && live.some((i) => i.id === active.id)) {
    return { target: active, deadLine: null }
  }
  if (live.length > 0) return { target: live[0], deadLine: null }

  // 후보가 애초에 없었다 — 이 함수가 할 말이 없다(§178 — 있지도 않은 계좌를 말하지 않는다).
  if (candidates.length === 0) return { target: null, deadLine: null }

  /* 후보는 있는데 전부 죽었다. 어느 것을 두고 말할지는 **활성 계좌 우선** 이다 —
     고객이 지금 보고 있는 그 계좌의 이름이 나와야 제 계좌 이야기로 읽힌다. */
  const spoken = (active && candidates.some((i) => i.id === active.id) ? active : candidates[0])
  const dead = deadInstanceNotice(spoken)
  // `candidates` 가 전부 죽었으므로 여기서 `dead` 는 반드시 있다. 그래도 단정하지 않는다.
  return { target: null, deadLine: dead ? deadInstanceBlockLine(dead) : null }
}
