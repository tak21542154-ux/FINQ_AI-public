// 주문 패널 '가격' 칸에 **우리가 채워 넣은 숫자**가 실시간 체결가가 아닐 때,
// 그 칸 바로 아래에서 그렇다고 말하는 판정 — 순수 함수.
//
// ★왜 필요한가 — 폰은 말하고 PC 만 말하지 않았다(2026-09-26 · 소스로 셌다 · 추측 0건)★
// 이름이 다른 쌍둥이(`--twins`)를 읽다 나왔다 :: PC `orderPriceSeed.ts` ↔ 폰
// `phoneOrderTarget.ts`. 두 파일이 같은 일(주문 폼 가격 칸의 씨앗값)을 하는데 —
//   · 폰 `phoneOrderTarget` 은 씨앗의 출처를 보고 `priceNote` 를 내고, `app/order.tsx`
//     가 가격 칸 아래에 **경고 상자**로 그린다(`DAILY_PRICE_SEED_NOTE` · 조각 ㉠-8).
//   · PC `orderPriceSeed.nextOrderPrice` 는 `selectedStock.price` 를 **숫자만** 보고
//     채운다. 그 숫자가 어디서 왔는지(`selectedStockPriceSource`)는 **한 줄도 안 읽는다.**
//
// ★그래서 PC 고객이 겪던 일★ 백엔드는 브리지 체결가를 못 받으면 현재가를
// FinanceDataReader **일봉 종가**로 채우고 그 사실을 `price_source: 'fdr_daily'` 로
// 함께 보낸다(`market.py`). 브리지를 깔지 않은 클라우드 고객은 **장중에도 언제나**
// 이 갈래다. 그 값이 `setSelectedStock(s, 'fdr_daily')` 로 스토어에 들어오고
// (`MultiOrderbook` 셀 더블클릭 · `OrderBook` REST 채움), 곧바로 `nextOrderPrice` 가
// 지정가 칸을 그 수로 **말없이** 채웠다. 고객은 마지막 거래일 종가로 지정가를 낸다.
// 그 사실을 읽을 자리는 위쪽 현재가 밴드의 **마우스를 올려야 뜨는 `title` 하나**뿐이라
// (`stockPriceLabel.PRICE_BAND_TITLE_DAILY_CLOSE`), 가격 칸만 보고 [매수] 를 누르는
// 고객에게는 없는 것이나 같았다(§178).
//
// ★새 문장을 짓지 않았다★ 문구는 그 밴드가 이미 쓰는 `PRICE_BAND_TITLE_DAILY_CLOSE`
// **한 벌 그대로**다 — 같은 화면에서 같은 사실을 두 가지 말로 하지 않는다. 그 문장이
// 이미 「지정가를 넣기 전에 실제 체결가를 확인해 주세요」로 끝나는데, 정작 지정가를
// 넣는 칸에는 안 서 있었다.
//
// ★우리가 채운 수에만 말한다(§178)★ 고객이 직접 고쳐 친 숫자에 「이 값은 일봉
// 종가입니다」라고 하면 거짓이다. 그래서 **씨앗으로 넣은 글자 그대로**일 때만,
// 그리고 **그 씨앗을 넣은 그 종목**일 때만 말한다. 한 글자라도 고치거나 종목이
// 바뀌면 그 순간 입을 다문다.

import { PRICE_BAND_TITLE_DAILY_CLOSE, PRICE_SOURCE_FDR_DAILY } from './stockPriceLabel'

/**
 * 가격 칸에 씨앗을 넣은 그 회의 기억 — **무엇을**(`text`) **어느 종목에**(`code`)
 * **어떤 출처의 수로**(`source`) 넣었는지.
 *
 * `null` 이면 이 회차에 우리가 채운 것이 없다는 뜻이다(빈 칸으로 지운 회 포함).
 */
export interface PriceSeedSourceMemo {
  code: string | null
  /** 칸에 넣은 문자열 그대로(숫자로 다시 파싱하지 않는다 — 고객이 고쳤는지를 글자로 잰다). */
  text: string
  /** 그 숫자에 대해 **서버가 말해 준** 출처(`StockOrderbook.price_source`). 모르면 null. */
  source: string | null
}

/**
 * 씨앗 회의 기억을 만든다. 빈 문자열로 **지운** 회는 기억하지 않는다(`null`) —
 * 지운 칸에는 할 말이 없다.
 */
export function priceSeedSourceMemo(
  code: string | null | undefined,
  text: string,
  source: string | null | undefined,
): PriceSeedSourceMemo | null {
  if (text === '') return null
  return { code: code ?? null, text, source: source ?? null }
}

/**
 * 가격 칸 아래 한 줄. 할 말이 없으면 `null` 이고 화면은 종전과 한 글자도 다르지 않다.
 *
 * @param memo   씨앗 회의 기억(`priceSeedSourceMemo`). 없으면 말하지 않는다.
 * @param input  지금 칸에 있는 글자와 지금 고른 종목.
 */
export function orderPriceSeedNote(
  memo: PriceSeedSourceMemo | null,
  input: { code?: string | null; price: string },
): string | null {
  if (!memo) return null
  // 서버가 「일봉 종가」라고 말해 준 회만이다. 옛 서버(칸 없음)·브리지 체결가·
  // WS 틱은 출처가 `null` 이라 여기서 아무 말도 하지 않는다 — 모르는 것을
  // 「지연됐다」고 단정하지 않는다(§178).
  if ((memo.source ?? '').trim() !== PRICE_SOURCE_FDR_DAILY) return null
  // 종목이 바뀌었으면 이 기억은 남의 것이다.
  if ((input.code ?? null) !== memo.code) return null
  // 고객이 한 글자라도 고쳤으면 그 수는 더 이상 우리가 채운 일봉 종가가 아니다.
  if (input.price !== memo.text) return null
  return PRICE_BAND_TITLE_DAILY_CLOSE
}
