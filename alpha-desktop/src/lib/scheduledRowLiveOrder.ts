/**
 * scheduledRowLiveOrder — **이미 등록되어 있는** 예약매매 한 줄이, 조건이 맞아도
 * 주문이 증권사로 전송되지 않는 자산군에 걸려 있으면 그 줄이 스스로 말하게 한다 (순수)
 *
 * ★2026-10-03 실측. 추측 0건 — 근거 ⑴~⑶ 은 전부 소스다★
 * ⑴ ★주문은 POST 전에 막힌다★ 국내 선물·옵션(`kr_futures`·`kr_options`)은
 *   `app/adapters/kis_derivatives_broker.py:42` 의 `_LIVE_ORDER_ENABLED = False` 때문에
 *   `_place()` 가 전송 전에 돌려보낸다. ★모의도 같다★ — 그 차단문은 `is_mock` 을 보지
 *   않는다. 조건 감시·기록은 **실제로 돌고** 체결내역에는 아무것도 남지 않는다.
 * ⑵ ★서버는 조회할 때마다 이 사실을 함께 내려준다★ 예약 목록 응답의
 *   `live_order_supported`·`live_order_notice`(`routes/scheduled_strategy.py:302`)이고,
 *   그 자리 주석이 스스로 「등록 시점 고지만으로는 부족하다 — 나중에 목록을 다시
 *   열어본 고객도 알아야 한다(§178)」 고 적어 두었다.
 * ⑶ ★그런데 PC 두 화면 중 한 곳만 그렸다★ 예약매매 패널
 *   (`ScheduledStrategyPanel.tsx:1593`)과 폰 카드(`scheduled.tsx:1194`)는 둘 다
 *   줄마다 ⚠ 로 적는데, 매매화면 「전략」 목록(`StrategyRunList`)은 `live_order` grep
 *   **0건** 이었다 — 같은 전략을 어느 화면으로 보느냐로 갈려 있었다.
 *
 * ★`deadInstanceNotice`(⛔)·`scheduledRowNxtNote`(⚠ NXT) 와 다른 사실이다★
 *   · ⛔  = broker 가 **아예 안 붙는다** → 조건 감시조차 못 한다.
 *   · NXT = 15:30 이후에만 거절되고, 3연속이면 전략이 영구 정지된다.
 *   · 여기 = broker 는 붙고 감시도 돈다. 막히는 것은 **주문 전송 하나**이고,
 *     ★시간대와 무관하게 늘 막힌다★ — 거절이 쌓이지도 않는다.
 *   세 줄은 같은 말을 하지 않으므로 함께 서도 중복이 아니다(패널이 이미 그렇게 세운다).
 *
 * ★문장을 화면에서 짓지 않는다★ 전문은 서버가 쓴다(`live_order_notice`). 여기 적힌
 * 기본 문장은 구버전 서버가 플래그만 주고 문장을 비워 보낸 회를 위한 것이고,
 * 예약매매 패널이 2026-09 부터 쓰던 **그 문장 그대로**다(새 낱말 0글자).
 * 백엔드에서 `_LIVE_ORDER_ENABLED` 가 열리면 서버가 `live_order_supported: true` 를
 * 내려주고 이 줄은 세 화면에서 **동시에** 조용해진다.
 *
 * ★모르면 말하지 않는다(§178)★ `live_order_supported` 가 `false` 가 **아닌** 모든
 * 경우(`true`·`undefined`)는 `null` 이다 — 필드를 안 주는 구버전 서버에
 * 「주문이 안 나간다」 고 단정하면 그 자체가 거짓말이다.
 */

/** 목록을 훑는 눈에 걸리는 표식. 이 사실을 그리는 세 화면이 같은 글자를 쓴다. */
export const SCHEDULED_ROW_LIVE_ORDER_MARK = '⚠'

/** 구버전 서버가 플래그만 주고 문장을 비운 회에만 쓰는 기본 문장(패널의 그것 그대로). */
export const SCHEDULED_ROW_LIVE_ORDER_FALLBACK =
  '실주문 전송 미지원 — 주문이 나가지 않습니다.'

export interface ScheduledRowLiveOrderNote {
  mark: string
  /** 줄 아래에 그대로 펴는 전문. 마우스를 올려야만 보이면 못 본다. */
  text: string
}

/** 이 판정에 필요한 예약 한 줄 — 서버 DTO 가 그대로 들어맞는다. */
export interface ScheduledRowLiveOrderInput {
  live_order_supported?: boolean
  live_order_notice?: string
}

/**
 * 예약 한 줄의 고지. 주문이 나가는 자산군이거나, 서버가 모르면 `null`.
 */
export function scheduledRowLiveOrderNote(
  s: ScheduledRowLiveOrderInput | null | undefined,
): ScheduledRowLiveOrderNote | null {
  if (!s || s.live_order_supported !== false) return null
  const text = (s.live_order_notice || '').trim()
  return {
    mark: SCHEDULED_ROW_LIVE_ORDER_MARK,
    text: text || SCHEDULED_ROW_LIVE_ORDER_FALLBACK,
  }
}
