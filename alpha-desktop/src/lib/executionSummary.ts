// 수익현황 탭의 요약 타일 — **당일 체결내역으로 실제로 낼 수 있는 값만** 낸다.
//
// ★걷어낸 것(2026-08-28 실측). 네 타일 중 셋이 구조적으로 거짓이었다★
// 재료는 키움 브리지 `/executions`(= opt10076 **당일** 체결내역)이고, 한 줄에
// `time`·`code`·`name`·`type`·`qty`·`price`·`status` 만 있다(`broker_bridge/bridge_server.py:397`).
//
//  ① **오늘 실현손익 · 이번달 실현손익이 항상 `+0`(초록) 이었다.**
//     옛 코드는 `const today = new Date().toISOString().slice(0, 10)` 로 **UTC** 날짜를
//     만들어 `(o.time || '').slice(0, 10)` 과 비교했다. 그런데 브리지가 주는 `time` 은
//     키움 opt10076 의 **체결시간**(`HHMMSS` — 날짜가 아예 없다)이다. 그래서
//     `'090512' === '2026-08-27'` 은 **한 번도 참이 될 수 없었고**, 오늘 아무리
//     매도해도 두 타일은 `+0` 이었다. 초록색이라 '오늘 본전' 으로 읽혔다.
//  ② **승률이 매도가 한 건이라도 있으면 항상 `100.0%` 였다.**
//     `const amt = o.price * o.quantity` 는 가격·수량이 둘 다 양수라 **언제나 > 0** 인데
//     `if (amt > 0) wins++` 로 이겼다고 셌다. `wins === total` 이므로 늘 100% 다.
//     손실 매도만 한 고객에게도 100% 가 찍혔다(§178).
//  ③ **'총 실현손익' 은 손익이 아니라 매도대금 합계였다.** `totalRealized += amt` 다.
//     실현손익은 평균단가를 빼야 나오는데 이 재료에는 매입단가가 없다.
//
// ★그래서 없는 값을 계산하지 않는다★ 실현손익·승률은 이 재료로 낼 수 없다.
// 지어내는 대신 **체결금액과 건수**만 내고, 진짜 실현손익이 어디 있는지 화면이 말한다
// (수익추이 탭 = `GET /api/account/profit`, KST 날짜 · 청산 realized_pnl 집계).
import type { Order } from '../types'

export interface ExecutionSummary {
  /** 당일 매도 체결금액 합(원). 손익이 아니다 — 판 금액이다. */
  sellAmount: number
  /** 당일 매수 체결금액 합(원). */
  buyAmount: number
  sellCount: number
  buyCount: number
}

/**
 * 당일 체결내역 요약. **체결된 건만** 센다 — 대기·취소는 아직 돈이 오가지 않았다.
 * 값이 하나도 없으면 전부 0 이고, 그 0 은 '집계 결과' 다(호출부의
 * `profitSummaryState` 가 '못 읽음' 과 '거래 없음' 을 먼저 가른다).
 */
export function executionSummary(orders: Order[]): ExecutionSummary {
  const out: ExecutionSummary = { sellAmount: 0, buyAmount: 0, sellCount: 0, buyCount: 0 }
  for (const o of orders) {
    if (o.status !== 'filled') continue
    const amt = o.price * o.quantity
    if (o.type === 'sell') {
      out.sellAmount += amt
      out.sellCount++
    } else if (o.type === 'buy') {
      out.buyAmount += amt
      out.buyCount++
    }
  }
  return out
}
