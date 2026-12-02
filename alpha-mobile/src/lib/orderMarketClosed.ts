/**
 * orderMarketClosed — 주문 화면이 **「지금은 장이 닫혀 있다」를 누르기 전에** 말하게
 * 하는 한 벌 (순수)
 *
 * ★고객이 겪던 일(2026-09-16 20:3x KST 실측 — 소스로 셌다, 추측 0건)★
 * 장이 끝난 뒤 폰 「주문」 화면을 열면 화면 어디에도 장 상태가 없다
 * (`app/order.tsx` 에 `marketCountdown`·`is_open`·「장 마감」 grep **0건**).
 * 고객은 종목·수량·가격을 다 채우고 [매수] → 확인창까지 지난 **뒤에야**
 * 서버가 준 「장 마감 — 정규장(…)에만 주문할 수 있습니다」를 받는다
 * (`alpha-backend/app/adapters/mock_broker.py:217`). 화면이 처음부터 알고 있던
 * 사실을 마지막에 알려 주는 자리다.
 *
 * 시세 탭은 이미 같은 말을 한다(`lib/marketSessionView` · 2026-09-16 `1bd94c538`).
 * 여기서는 그 판정을 **그대로 빌려** 쓴다 — 두 화면이 장 상태를 다르게 말하면 안 된다.
 *
 * ★진실원본은 백엔드다★ 요일·시각으로 다시 계산하지 않는다(그러면 평일 공휴일에
 * 「장중」이라고 적는다). 세션을 못 받으면 **아무 말도 하지 않는다**(§178).
 *
 * ★§178 — 「거절됩니다」라고 단정하지 않는다★ 모의 계좌는 어댑터가 실제로 거절하는
 * 것을 소스로 확인했지만(위 `mock_broker`), 실계좌 주문을 받는 쪽은 증권사다.
 * 이 저장소에는 실계좌 주문 경로에 장시간 게이트가 **0줄**이라
 * (`api/routes/instances.py` — `market_hours` grep 0건), 무엇이 돌아올지 화면이
 * 알 수 없다. 그래서 «아는 것»과 «모르는 것»을 갈라 적는다.
 *
 * ★주문을 «막지» 않는다★ 이 파일은 문구만 만든다. 버튼을 잠그면 시간외·예약을
 * 쓰는 고객까지 함께 막게 되고, 그건 화면이 정할 일이 아니다.
 */
import {
  closedSessionBadgeLabel,
  sessionCaveatNote,
  type SessionLike,
} from './marketSessionView';

export interface OrderClosedNotice {
  /** 한 줄 요약 — 누르기 전에 눈에 걸리는 말. */
  title: string;
  /** 언제 다시 열리는지 + 계좌 종류별로 아는 만큼. */
  hint: string;
  /**
   * 서버가 스스로 붙인 달력 단서(`sessionCaveatNote`). 할 말이 없으면 `null`.
   *
   * ★`hint` 에 이어 붙이지 않는다★ 위 두 줄은 **우리가 아는 것**이고 이것은
   * **우리가 모르는 것**이다. 한 문단에 섞으면 「거절됩니다」의 확신이 단서까지
   * 덮어, 달력이 없는 해의 「휴장일에는 주문이 대기 상태로 남습니다」가
   * 안내문의 꼬리로 읽힌다(§178).
   */
  caveat: string | null;
}

/** 아는 것: 모의는 거절된다. 모르는 것: 실계좌는 증권사가 정한다. */
export const ORDER_CLOSED_TAIL =
  '모의 계좌는 정규장에만 주문을 받습니다(그 밖의 시간에 낸 주문은 거절됩니다). ' +
  '실계좌는 증권사 정책을 따릅니다.';

export const ORDER_CLOSED_TITLE = '장 마감 — 지금 낸 주문은 접수되지 않을 수 있습니다';

/**
 * @param session 백엔드 `GET /api/market/session` 의 답. 못 받았으면 `null`.
 * @returns 장이 열려 있거나 세션을 모르면 `null` — 그때는 종전 화면 그대로다.
 */
export function orderClosedNotice(
  session: SessionLike | null | undefined,
  now: Date = new Date(),
): OrderClosedNotice | null {
  const label = closedSessionBadgeLabel(session, now);
  if (label === null) return null;
  return {
    title: ORDER_CLOSED_TITLE,
    hint: `${label}. ${ORDER_CLOSED_TAIL}`,
    caveat: sessionCaveatNote(session),
  };
}

// ── 정정/취소 탭 ────────────────────────────────────────────────────────────
/**
 * ★같은 화면인데 «다른 서버 경로»다 — 여태 한 벌로 말했다(2026-09-16 실측)★
 * 위 문구는 세 탭 위에 한 칸으로 떠 있었고, 그 자리의 주석은 「정정/취소도 같은
 * 시간 제약을 받는다」고 적어 두었다. 소스로 세어 보니 **틀린 말이었다.**
 *
 * · 매수·매도 → `api.placeInstanceOrder`(`app/order.tsx:784`) →
 *   `POST /api/instances/{id}/order` → 모의는 `mock_broker._order` 가
 *   `market_hours.session()` 으로 **거절한다**(`adapters/mock_broker.py:213`).
 * · 정정·취소 → `api.modifyOrder`/`api.cancelOrder`(`app/order.tsx:348`·`:444`) →
 *   `POST /api/order/modify` · `POST /api/order/cancel` — **완전히 다른 경로**다
 *   (주문 엔진의 `Order`·`OrderQueue` 표). 그 둘에 `market_hours` **0줄**이고,
 *   앞에 서는 5단계 검증도 라이센스·증권사연결·금액한도·리스크·중복 다섯뿐이라
 *   (`middleware/order_validator.py`) 거래시간을 보지 않는다.
 *
 * ★그래서 고객이 겪던 일★ 장 마감 뒤 **미체결 주문을 취소하러** [정정/취소] 탭을
 * 열면 맨 위에 「지금 낸 주문은 접수되지 않을 수 있습니다 … 그 밖의 시간에 낸
 * 주문은 거절됩니다」가 떠 있다. 취소도 안 먹는 줄 알고 접으면 그 주문은 실행
 * 큐에 그대로 남아 **다음 개장에 나간다.** 장이 닫혀 있는 시간은 취소를 말려야 할
 * 때가 아니라 오히려 취소가 **되는** 유일하게 한가한 때다.
 *
 * ★단정하지 «않는» 것(§178)★ 「반드시 취소된다」고 말하지 않는다. 취소 라우트는
 * 큐 행이 `pending`(= 엔진이 「전송 이력이 없다」고 못박은 유일한 상태)일 때만
 * 내린다(`services/order_queue_sync.queue_status_after_cancel`). 이미 나간 주문에는
 * 이 취소가 닿지 않을 수 있고, 그래서 화면이 처리 뒤 미체결 표를 다시 받는다.
 */
export type OrderTab = 'buy' | 'sell' | 'modify';

export const MODIFY_CLOSED_TITLE = '장 마감 — 정정·취소는 지금도 접수됩니다';

export const MODIFY_CLOSED_TAIL =
  '정정·취소는 장 시간을 보지 않습니다. ' +
  '다만 증권사로 이미 나간 주문에는 닿지 않을 수 있으니, 처리한 뒤 미체결 목록을 다시 확인해 주세요.';

/**
 * 탭에 맞는 안내. 장이 열려 있거나 세션을 모르면 `null`(종전 화면 그대로).
 *
 * @param tab 지금 보고 있는 탭. 매수·매도는 위 `orderClosedNotice` 와 같은 말이다.
 */
export function orderTabClosedNotice(
  tab: OrderTab,
  session: SessionLike | null | undefined,
  now: Date = new Date(),
): OrderClosedNotice | null {
  if (tab !== 'modify') return orderClosedNotice(session, now);
  const label = closedSessionBadgeLabel(session, now);
  if (label === null) return null;
  return {
    title: MODIFY_CLOSED_TITLE,
    hint: `${label}. ${MODIFY_CLOSED_TAIL}`,
    caveat: sessionCaveatNote(session),
  };
}
