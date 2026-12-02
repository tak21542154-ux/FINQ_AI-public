/**
 * coinHeldQty — 「이 종목을 얼마나 들고 있나」 한 벌.
 *
 * 왜 있나(2026-09-05 조각 ㋿¹⁹³, BACKLOG 의 ㋿¹⁹²′ 가 「먼저 재라」로 열어 둔 자리):
 *
 * 코인 주문 패널의 매도 [100%] 는 **금액**을 가격으로 나눠 수량을 만들었다
 * (`coinPctBudget` 의 매도 갈래 → `coinPctQty` 의 `budget / price`). 0.5 BTC 를 든
 * 계좌에서 [100%] 매도를 눌러도 보유와 무관한 수량이 들어갔고, 그 주문은 거래소가
 * 잔고부족으로 되돌린다 — 화면이 스스로 넣어 준 수량인데 고객은 이유를 알 길이 없다.
 *
 * ★보유 수량은 이미 오고 있었다(측정 결과 — 추측 0건)★
 * `GET /api/instances/{id}/crypto-balance` 는 국내 갈래(`instances.py` — `balance` 는
 * `total_holding`, 즉 가용 + 매도 주문에 묶인 수량)와 글로벌 갈래
 * (`instance_sync_engine.ccxt_holdings`) **둘 다** `holdings[].currency`·`balance` 를
 * 싣는다. 패널은 같은 응답을 이미 받아 `available_krw` 만 읽고 `holdings` 를 버렸다.
 *
 * ★대조 규칙을 새로 짓지 않는다★ 종목코드는 마켓마다 모양이 다르고(`KRW-BTC` ·
 * `BTCUSDT` · `BTC/USDT:USDT`) 잔고는 기초자산 심볼(`BTC`)로 온다. 그 변환은
 * `api/coinmarket.ccxtBase` 한 벌을 그대로 부른다.
 *
 * ★없는 것과 0 을 가르지 않는다 — 그건 부르는 쪽 일이다★ 여기서는 `holdings` 를
 * 못 받았으면 `null`(모른다), 받았는데 그 코인이 없으면 `0`(안 들고 있다)이다.
 * 둘을 한 값으로 뭉개면 「팔 게 없다」와 「잔고를 못 받았다」가 같은 문장이 된다(§178).
 */
import { ccxtBase } from '../api/coinmarket'

/** `crypto-balance` 응답의 보유 행 — 이 판정이 실제로 읽는 칸만 요구한다. */
export interface HeldRow {
  currency: string
  balance: number
  /**
   * 지금 매도 주문에 넣을 수 있는 수량(= 보유 − 주문에 묶인 수량).
   * ★없을 수 있다★ 거래소가 묶인 수량을 안 주면 서버가 이 키를 안 싣는다.
   */
  available?: number
}

/**
 * 이 종목코드의 보유 수량. `holdings` 를 못 받았으면 `null`(모른다),
 * 받았는데 없으면 `0`(안 들고 있다).
 */
export function coinHeldQty(
  holdings: HeldRow[] | null | undefined,
  code: string | null | undefined,
): number | null {
  if (!holdings) return null
  const base = code ? ccxtBase(code) : null
  if (!base) return null
  let sum = 0
  for (const h of holdings) {
    if (String(h?.currency ?? '').trim().toUpperCase() !== base) continue
    const q = Number(h?.balance)
    if (Number.isFinite(q) && q > 0) sum += q
  }
  return sum
}

/**
 * 이 종목코드의 **매도 가능** 수량 — 지금 주문에 넣을 수 있는 만큼(조각 ㋿¹⁹³′ᵃ³).
 *
 * ★왜 `coinHeldQty` 와 따로 있나★ `balance` 는 **가용 + 매도 주문에 묶인 수량**이다
 * (백엔드 `total_holding` 의 독스트링이 「주문 산정에 쓰지 마라 — 묶인 돈은 못 쓴다」고
 * 스스로 못박은 그 값이다). 0.5 BTC 중 0.3 이 미체결 매도에 묶인 계좌에서 [100%] 를
 * 누르면 화면은 0.5 를 넣고, 거래소는 그 주문을 **통째로** 되돌린다. 국내주식에서
 * 방금 고친 것(`sellableQtyOf`)과 같은 병이고 같은 규약으로 고친다.
 *
 * ★못 셌으면 `null` 이다 — 0 으로 넘겨짚지 않는다★ 거래소가 묶인 수량을 안 주면
 * 서버가 키를 안 싣는다. 그때 0 을 쓰면 **팔 수 있는 코인을 못 팔게 막는다.**
 * 부르는 쪽은 `null` 이면 종전대로 총 보유(`coinHeldQty`)를 기준으로 써야 한다.
 *
 * 「이 코인 행이 아예 없다」와 「행은 있는데 매도가능이 0」은 다르다 — 앞은 `null`
 * (그 코인을 안 들고 있으니 여기서 말할 것이 없다), 뒤는 `0`(전부 묶여 있다)이다.
 */
export function coinSellableQty(
  holdings: HeldRow[] | null | undefined,
  code: string | null | undefined,
): number | null {
  if (!holdings) return null
  const base = code ? ccxtBase(code) : null
  if (!base) return null
  return sellableSumOf(holdings.filter((h) => String(h?.currency ?? '').trim().toUpperCase() === base))
}

/**
 * 이미 **한 심볼로 추려 놓은** 행들의 매도가능 합계. 못 세면 `null`.
 *
 * `coinSellableQty` 가 안에서 쓰는 셈 그대로이고, 종목코드가 아니라 **이미 걸러진 행**을 받는다.
 * 잔고 표처럼 심볼로 묶어 둔 자리가 같은 규약을 두 벌로 지지 않게 하려고 떼 놓았다
 * (종목코드로 되돌려 맞추면 `USDT` 같은 심볼이 `ccxtBase` 에서 빈 값이 된다).
 *
 * ★한 행이라도 못 세면 그 코인 전체를 모르는 것으로 둔다★ 일부만 더하면
 * 보유보다 작은 수량이 '매도가능' 이라는 이름으로 화면에 찍힌다.
 */
export function sellableSumOf(rows: readonly HeldRow[] | null | undefined): number | null {
  if (!rows) return null
  let sum = 0
  let sawAny = false
  for (const h of rows) {
    const a = Number(h?.available)
    if (h?.available === undefined || h?.available === null || !Number.isFinite(a)) return null
    sawAny = true
    if (a > 0) sum += a
  }
  return sawAny ? sum : null
}
