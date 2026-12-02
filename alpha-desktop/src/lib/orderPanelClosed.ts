/**
 * orderPanelClosed — PC 주문 패널이 **「지금은 장이 닫혀 있다」를 누르기 전에** 말하게
 * 하는 한 벌 (순수)
 *
 * ★고객이 겪던 일(2026-09-16 · 소스로 셌다, 추측 0건)★
 * 폰은 이미 고쳤다(`alpha-mobile/src/lib/orderMarketClosed.ts` · `4f2f44794`).
 * PC 는 아직이다 — `OrderPanel.tsx` 에 장 상태를 보는 코드가 **0줄**이었다
 * (`marketSession`·`is_open`·「장 마감」 grep 0건). 상태바 구석의 작은 배지가
 * 하나 있지만(`marketSessionBadge`), 그것은 화면 맨 아래 줄이고 주문 패널은
 * 오른쪽 칸이다 — 종목·수량·가격을 채우는 동안 눈이 가는 자리가 아니다.
 * 모의 인스턴스라면 [매수] → 확인창까지 지난 **뒤에야** 서버가 준
 * 「장 마감 — 정규장(…)에만 주문할 수 있습니다」를 받는다
 * (`alpha-backend/app/adapters/mock_broker.py:217`).
 *
 * ★모의투자 패널은 이미 말한다★ `PaperTradingPanel` 은 `MarketSessionNotice` 를
 * 띄운다. **정작 돈이 걸린 패널만** 말하지 않았다.
 *
 * ★그 컴포넌트를 그대로 가져오지 «않은» 이유(§178)★ 거기 적힌
 * 「지정가로 넣으면 예약주문으로 접수되어 개장 후 가격에 닿으면 체결됩니다」는
 * **모의 엔진이 그렇게 하기 때문에** 참인 말이다. 실계좌 주문을 받는 쪽은
 * 증권사이고, 이 저장소의 실계좌 경로에는 장시간 게이트가 **0줄**이라
 * (`api/routes/instances.py` — `market_hours` grep 0건) 무엇이 돌아올지 화면이
 * 알 수 없다. 남의 계좌에 대고 「예약주문으로 접수된다」고 적을 수 없다.
 *
 * ★진실원본은 백엔드다★ 요일·시각으로 다시 계산하지 않는다(그러면 평일 공휴일에
 * 「장중」이라고 적는다 — `marketSessionBadge` 머리말이 그 사고 기록이다).
 * 세션을 못 받으면 **아무 말도 하지 않는다**.
 *
 * ★주문을 «막지» 않는다★ 이 파일은 문구만 만든다. 버튼을 잠그면 시간외·예약을
 * 쓰는 고객까지 함께 막게 되고, 그건 화면이 정할 일이 아니다.
 */
import { openCountdown } from './marketCountdown'
import type { MarketSessionInfo } from './marketSessionBadge'

/** 아는 것: 모의는 거절된다. 모르는 것: 실계좌는 증권사가 정한다. 폰과 같은 문구다. */
export const ORDER_CLOSED_TAIL =
  '모의 계좌는 정규장에만 주문을 받습니다(그 밖의 시간에 낸 주문은 거절됩니다). ' +
  '실계좌는 증권사 정책을 따릅니다.'

export const ORDER_CLOSED_TITLE = '장 마감 — 지금 낸 주문은 접수되지 않을 수 있습니다'

export interface OrderPanelClosedNotice {
  /** 한 줄 요약 — 누르기 전에 눈에 걸리는 말. */
  title: string
  /** 서버 문구 + (셀 수 있으면) 남은 시간. 예 '장 마감 (다음 개장 09/17 09:00) · 12시간 8분 뒤 개장' */
  when: string
  /** 계좌 종류별로 아는 만큼. */
  tail: string
  /** 서버가 스스로 붙인 단서(임시공휴일 등). 없으면 `null`. */
  caveat: string | null
  /** 개장이 코앞(30분 이내)이면 true — 강조해서 알린다. */
  imminent: boolean
}

/**
 * @param session 백엔드 `GET /api/market/session` 의 답. 못 받았으면 `null`.
 * @param now     지금(테스트 주입용)
 * @returns 장이 열려 있거나 세션을 모르면 `null` — 그때는 종전 화면 그대로다.
 */
export function orderPanelClosedNotice(
  session: MarketSessionInfo | null | undefined,
  now: Date = new Date(),
): OrderPanelClosedNotice | null {
  if (!session) return null
  if (session.is_open) return null
  const label = (session.label ?? '').trim()
  // 닫혔다는 것만 알고 할 말이 없으면 적지 않는다 — 빈 상자를 띄우지 않는다.
  if (!label) return null

  const cd = openCountdown(session.next_open, now)
  // `due`(시각이 지났다)에는 남은 시간을 지어내지 않는다 — 화면 데이터가 낡은 것이지
  // 장이 열린 것이 아니다. 그래도 「닫혀 있다」는 말은 그대로 둔다.
  const when = cd?.kind === 'countdown' ? `${label} · ${cd.text}` : label

  return {
    title: ORDER_CLOSED_TITLE,
    when,
    tail: ORDER_CLOSED_TAIL,
    caveat: session.caveat?.trim() ? session.caveat.trim() : null,
    imminent: cd?.kind === 'countdown' ? cd.imminent : false,
  }
}

// ── 미체결 표의 [정정]·[취소] ────────────────────────────────────────────────
/**
 * ★조각 ᵒᵐᶜ-b¹ — 세어 보니 PC 도 같은 자리였다(2026-09-16 · 소스로 셌다, 추측 0건)★
 * 폰에서 고친 것(`f02e092a0`)은 「한 칸이 세 탭 위에 있어, 취소하러 온 고객까지
 * 말리더라」였다. PC 는 탭이 아니라 **패널이 나뉘어 있어** 같은 일이 더 조용히 난다.
 *
 * · 주문 패널(`OrderPanel`)은 `TradingScreen` 의 **3열**, 미체결 표
 *   (`PortfolioPanel` 「미체결」 탭)는 **5열** — 둘이 **한 화면에 같이 떠 있다**
 *   (`screens/TradingScreen.tsx:304`·`:319`).
 * · 장이 닫히면 3열에 「장 마감 — 지금 낸 주문은 접수되지 않을 수 있습니다 …
 *   그 밖의 시간에 낸 주문은 거절됩니다」가 선다(위 `ORDER_CLOSED_*`).
 * · 그런데 5열의 [정정]·[취소] 옆에는 **한 글자도 없다.** 고객은 옆 칸의 말을
 *   화면 전체의 말로 읽고 취소를 접는다 — 그 주문은 다음 개장에 그대로 나간다.
 *
 * ★PC 는 폰과 «다른 경로»라 문구도 다르다(§178)★ 폰의 정정·취소는 백엔드 주문
 * 엔진(`POST /api/order/modify`·`/cancel`)이라 「이 서버가 받는다」까지 말할 수
 * 있었다. PC 는 `api/bridge.ts:134`·`:137` → **키움 브리지** `POST /order/cancel`·
 * `/order/modify` → `SendOrder`(주문유형 3·5)로, 받는 쪽이 키움이다.
 * 브리지에 장시간 게이트는 **0줄**이다 — `market_closed` 는 TR 요청만 단락시키고
 * (`broker_bridge/bridge_server.py:707`) 주문 전송 세 함수(`order_buy`·`order_modify`·
 * `order_cancel`, `:891`~`:966`)는 그 값을 아예 보지 않는다. 그래서 **이 앱이 막지
 * 않는다**까지가 아는 전부이고, 「접수된다」고 단정하지 않는다.
 * 눌러서 안 되면 사유는 화면에 그대로 뜬다(`lib/manualOrderFailText`) — 조용히
 * 사라지는 길이 아니라는 것도 함께 적는다.
 */
export const PENDING_CLOSED_TITLE = '장 마감 — 정정·취소는 이 화면이 막지 않습니다'

export const PENDING_CLOSED_TAIL =
  '옆 주문 패널의 「장 마감」 안내는 새로 내는 매수·매도 이야기입니다. ' +
  '정정·취소는 장 시간을 보지 않고 그대로 증권사로 나갑니다 — 받아 줄지는 증권사가 정하고, ' +
  '안 되면 그 사유가 이 화면에 그대로 표시됩니다.'

export interface PendingClosedNotice {
  title: string
  /** '장 마감 (다음 개장 09/17 09:00) · 10시간 8분 뒤 개장' */
  when: string
  tail: string
  caveat: string | null
}

/**
 * 미체결 표 위에 설 안내. **장이 열려 있거나 세션을 모르면 `null`** — 종전 화면 그대로다.
 *
 * ★개장 임박(`imminent`)을 안 쓴다★ 매수·매도는 「조금만 기다리면 된다」가 쓸모
 * 있는 말이지만, 취소는 지금 하는 편이 낫다. 강조가 「기다려라」로 읽히면 안 된다.
 */
export function pendingActionsClosedNotice(
  session: MarketSessionInfo | null | undefined,
  now: Date = new Date(),
): PendingClosedNotice | null {
  if (!session) return null
  if (session.is_open) return null
  const label = (session.label ?? '').trim()
  if (!label) return null

  const cd = openCountdown(session.next_open, now)
  const when = cd?.kind === 'countdown' ? `${label} · ${cd.text}` : label

  return {
    title: PENDING_CLOSED_TITLE,
    when,
    tail: PENDING_CLOSED_TAIL,
    caveat: session.caveat?.trim() ? session.caveat.trim() : null,
  }
}
