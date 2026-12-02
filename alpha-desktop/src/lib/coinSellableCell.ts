/**
 * coinSellableCell — '보유 코인 상세' 표의 「보유 수량」 칸이 **묶인 수량을 숨기던 것**을
 * 그 자리에서 말하게 하는 한 줄(2026-09-05 조각 ㋿¹⁹³′ᵃ³′).
 *
 * 왜 있나: 조각 ㋿¹⁹³′ᵃ³(`bf9bcc535`)이 백엔드에 `holdings[].available`
 * (= 보유 − 주문에 묶인 수량)을 실었고, 주문 패널의 매도 % 는 그 값을 쓴다.
 * 그런데 잔고 표는 여전히 **총 보유만** 찍는다 — 0.5 BTC 중 0.3 이 미체결 매도에
 * 묶인 고객이 표에서 「0.5」를 읽고 그만큼 팔릴 것으로 여긴다.
 *
 * ★열을 새로 만들지 않는다★ BACKLOG 의 이 조각이 「자리부터 재고 집어라 ·
 * 없으면 만들지 마라」고 못박은 이유가 그대로 살아 있다: 묶인 수량을 **안 주는
 * 거래소가 섞여 있다**(백엔드는 못 세면 키를 아예 안 싣는다). 열을 만들면 그런
 * 계좌의 모든 행에 빈 칸이 생겨 화면이 지금보다 더 헷갈린다. 그래서 **묶인 것이
 * 실제로 있는 행에만** 아래 한 줄이 붙는다.
 *
 * ★모르면 아무 말도 안 한다★ `available` 이 없거나 한 행이라도 못 세면 `null` 이고
 * 화면은 종전과 한 픽셀도 다르지 않다. 0 으로 넘겨짚으면 팔 수 있는 코인을
 * 「못 판다」고 말하게 된다(§178).
 *
 * ★원인은 단정하지 않는다★ 거래소가 알려준 매도가능 수량이라는 사실만 말한다.
 */
import { sellableSumOf, type HeldRow } from './coinHeldQty'
import { coinQtyText } from './coinPctBudget'

/** 부동소수 합산 오차로 「0.00000001 이 묶여 있다」고 말하지 않기 위한 상대 오차. */
const REL_EPS = 1e-9

export interface SellableCell {
  /** 수량 칸 아래 한 줄 — 예: `매도가능 0.2` */
  text: string
  /** 그 줄의 `title`(마우스를 올렸을 때) */
  title: string
}

/**
 * 이 행의 「매도가능」 한 줄. 붙일 것이 없으면 `null`.
 *
 * @param rows      이 심볼·이 통화로 **이미 추려진** 보유 행들(표가 그리는 그 묶음).
 * @param heldShown 같은 칸에 **실제로 찍히는** 보유 수량. 화면이 스스로와 어긋나지
 *                  않도록 비교 기준을 표에서 그대로 받는다.
 */
export function sellableCell(
  rows: readonly HeldRow[] | null | undefined,
  heldShown: number,
): SellableCell | null {
  const sellable = sellableSumOf(rows)
  if (sellable === null) return null                       // 못 셌다 — 종전 화면 그대로
  if (!Number.isFinite(heldShown) || heldShown <= 0) return null
  //  묶인 것이 없으면 「매도가능」은 보유와 같은 말이다 — 두 번 적지 않는다.
  if (sellable >= heldShown * (1 - REL_EPS)) return null
  const locked = Math.max(0, heldShown - sellable)
  return {
    text: `매도가능 ${coinQtyText(sellable)}`,
    title:
      `거래소가 알려준 매도가능 수량입니다. 보유 ${coinQtyText(heldShown)} 중 ` +
      `${coinQtyText(locked)} 은 지금 매도 주문에 넣을 수 없습니다.`,
  }
}

/**
 * 같은 한 줄을, **심볼로 아직 안 추려진** 보유 목록에서 만든다 (2026-09-05 조각 ㋿¹⁹³′ᵃ³′¹).
 *
 * 왜 따로 있나: 잔고 표의 「평가 0」 행(`unvaluedOnlyRowsByCurrency` 가 되살린 행)은
 * 도넛 슬라이스가 없어 원본 행을 손에 못 쥔 채 `{ currency, qty }` 만 들고 그려진다.
 * 그래서 조각 ㋿¹⁹³′ᵃ³′ 이 붙인 「매도가능」 한 줄이 **그 행들에만 안 붙었다** —
 * 에어드랍·상장폐지 코인만 든 고객은 표 전체에서 그 줄을 한 번도 못 본다.
 *
 * ★`coinUnvalued` 의 반환 모양은 한 글자도 안 넓혔다★ BACKLOG 의 이 조각이
 * 「모양을 넓히면 도넛 각주·표 게이트·종수 세 곳이 같이 흔들린다」고 못박았는데,
 * 재 보니 **넓힐 필요가 없었다**: 표를 그리는 자리는 통화별 보유 목록을 이미 손에
 * 쥐고 있고(그린 행들이 `:1259` 에서 쓰는 바로 그 목록이다), 평가 0 행의 심볼은
 * 정의상 그 목록에 있으면서 아직 안 그려진 심볼이다.
 *
 * ★대조 규칙을 새로 짓지 않는다★ 심볼 비교는 그린 행들과 **글자까지 같은** `===` 다.
 * 양쪽 심볼이 모두 같은 응답의 `currency` 에서 나오므로 대소문자·공백을 손보면
 * 그건 이 자리에만 있는 새 규칙이 된다.
 *
 * ★다른 코인의 묶인 수량이 이 행에 새지 않는다★ 추리지 않고 넘기면 같은 통화의
 * 다른 심볼까지 더해져, 보유보다 큰 수량이 '매도가능' 이라는 이름으로 찍힌다.
 *
 * @param rows      이 통화의 보유 **전건**(심볼이 섞여 있다).
 * @param symbol    이 행의 코인 심볼.
 * @param heldShown 같은 칸에 실제로 찍히는 보유 수량.
 */
export function sellableCellFor(
  rows: readonly HeldRow[] | null | undefined,
  symbol: string,
  heldShown: number,
): SellableCell | null {
  if (!rows) return null
  return sellableCell(rows.filter((h) => h?.currency === symbol), heldShown)
}
