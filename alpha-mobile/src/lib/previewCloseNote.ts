// 폰 「예약 매매 등록」 30일 미리보기가 ⟪종가매수·종가 청산을 아예 모른 채⟫ 목표·손절에
// 닿을 때까지 며칠이고 들고 있은 성적이라는 사실을 결과 상자 위에 한 줄로 적는다
// (2026-10-14 · 조각 ᵈʳᵛ-ᵖʳᵛᶜˡᵒˢᵉ)
//
// ★근거(2026-10-14 코드 실측 · 추측 0건)★
//  ⑴ 미리보기 엔진에 그 말이 ★0건★ — `app/engine/scheduled_preview.py` 의
//    `at_close`·`close_time` grep ★0건★ 이고 `PreviewParams` 에 그 칸이 없다
//    (칸은 목표·손절·트레일링·`use_market_exit`·`days` 뿐이다). 폰이 보내는
//    `api.previewScheduled({ … })` payload 에도 `buy_at_close`·`sell_at_close` 가
//    ★0개★ 다 ⇒ 미리보기는 둘을 ⟪끈 것⟫ 으로 치고 돌린다.
//  ⑵ 실엔진은 ★장 마감에 시장가로 전량 청산한다★ —
//    `scheduled_strategy_engine.py:4767`
//    `if (strategy.sell_at_close and strategy.asset_class == "stock"
//     and _is_past_close_kst(strategy.close_time_kst)):`
//    → `exit_reason = "close_time"` → `_execute_exit(...)` + 알림
//    「🔔 종가 청산 … 장 마감(HH:MM) 도달 → 시장가 청산」.
//    ★그 문이 아래 익절·손절·물타기 갈래보다 먼저 서고 `return` 한다★ 그래서
//    마감이 지난 뒤에는 목표·손절을 기다리는 일이 없다.
//  ⑶ 종가매수는 ★진입 조건을 보지 않는다★ — 같은 파일 `:4468`
//    `if getattr(strategy, "buy_at_close", False) and strategy.asset_class == "stock":`
//    → `:4500 if _within_close_window(strategy.close_time_kst):` → `_execute_entry(...)`
//    (`_within_close_window` 는 마감~+15분 · 휴장일이면 False) · 주문 유형도
//    시장가로 바뀐다(`:2355` `_entry_ot = "market" if … buy_at_close`).
//    ⇒ 진입 시점·진입가가 ⟪조건이 걸린 그 가격⟫ 이 아니라 ⟪그날 마감 무렵 시장가⟫ 다.
//  ⑷ 그 두 토글은 이 폼에 있고 등록에 실린다 — 「종가매수」(`scheduled-new.tsx:2315`) ·
//    「종가 청산 (데이트레이딩)」(`:2326`) · 실리는 값은
//    `buy_at_close: scheduledBuyAtClose({ assetClass, buyAtClose })`(`:1292`) ·
//    `sell_at_close: assetClass === 'stock' ? sellAtClose : false`(`:1293`) ·
//    `close_time_kst: closeTime`(`:1294`).
//  ⑸ 그런데 미리보기 결과 상자에 그 말이 ★0곳★ 이었다 — 그 상자가 그리던 것은
//    `exitMismatchNote`(목표·손절·보유선·절반익절·자동보유선) ·
//    `recursiveMismatchNote`(몇 바퀴) · `dcaMismatchNote`(진입가가 하나인가) ·
//    `expireMismatchNote`(며칠을 기다렸나) · 결과 줄 · 차트 · `data.note` ★일곱★
//    이고 그 안에 「종가」·「마감」 은 ★한 글자도★ 없었다. 같은 폼의
//    `buyAtCloseEntryNote`·`closeTimeEntryNote`·`closeTimeEntryFixedTimeNote` 는
//    ⟪이 값이 등록에 실리는가⟫·⟪시각을 서버가 받는가⟫ 를 보는 다른 판정이고
//    ★폼 칸 아래★ 에 선다 — 결과 상자에는 서지 않는다.
//
// ★국내주식 전용이다 — 다른 자산군에서는 침묵한다(§178)★ 등록이 두 칸을 `false` 로
//   깎아 싣는다(위 ⑷) ⇒ 그 회에는 어긋남이 ★0건★ 이다. 없는 어긋남을 만들지 않는다.
//   그 회에 말해야 할 것은 이 줄이 아니라 이미 폼 칸 아래에 선 `buyAtCloseEntryNote`
//   (「국내주식이 아니라 등록에는 실리지 않습니다」) 다.
// ★모르면 침묵한다★ 부르는 쪽이 토글을 안 넘기면(`undefined`·`null`) ★0픽셀★ ·
//   마감 시각이 서버가 받는 꼴이 아니면도 침묵한다 — 그 회는 폼이 등록 자체를
//   막고(`scheduled-new.tsx:1192` 의 `closeTimeEntryNote` → Alert → `return`)
//   ⟪비교할 전략이 생기지 않는다⟫. 판정은 `closeTimeEntry.ts` 의
//   `CLOSE_TIME_PATTERN` ★한 벌★ 이다(새 식 0개).
// ★시각은 ⟪실리는 값⟫ 을 적는다★ 폼이 `close_time_kst: closeTime` 을 그대로 싣는다.
// ★창 길이도 실엔진의 수다★ 15분은 `_within_close_window(…, window_min: int = 15)` 이고
//   `buyAtCloseEntry.ts` 의 `BUY_AT_CLOSE_WINDOW_MIN` ★한 벌★ 을 쓴다(새 상수 0개).
// ★금액·수익률을 한 글자도 말하지 않는다★ ⟪언제 사고 언제 파는가⟫ 만 적는다.
// ★마크다운을 쓰지 않는다★ 이 화면은 `**` 를 그릴 수 있는 자리가 0곳이다.
// ★PC 는 이 자리를 따로 센다★ PC 등록 폼에는 미리보기가 아예 없고(조건검색 폼의
//   백테스트는 다른 엔진이다) 이 줄은 ★폰 전용★ 이다 —
//   `scripts/check_qty_text_parity.py` 의 PC-폰 대조 쌍에 넣지 않는다.

import { CLOSE_TIME_PATTERN } from './closeTimeEntry';
import { BUY_AT_CLOSE_WINDOW_MIN, scheduledBuyAtClose } from './buyAtCloseEntry';

export interface PreviewCloseInput {
  /** 인스턴스 자산군(`assetClass`). 두 토글은 `'stock'` 에서만 등록에 실린다. */
  assetClass: string;
  /**
   * 「종가 청산 (데이트레이딩)」 토글(`sellAtClose`).
   * ★안 넘기면 침묵한다★ 형제 `previewExpireNote`·`previewRecursiveNote` 와 같은 규칙.
   */
  sellAtClose?: boolean | null;
  /** 「종가매수」 토글(`buyAtClose`). 안 넘기면 침묵한다. */
  buyAtClose?: boolean | null;
  /** 「마감 시각」 입력칸(`closeTime` · 등록에 그대로 실린다). */
  closeTime?: string | null;
}

/**
 * 30일 미리보기 결과 위에 띄울 고지. 어긋나지 않으면 `null` — ★그때 화면은 0픽셀★.
 *
 * 형제 네 줄(`exitPreviewMismatchNote`·`previewRecursiveNote`·`previewDcaNote`·
 * `previewExpireNote`)과 ★다른 사실★ 을 말한다 — 그쪽은 ⟪청산 규칙⟫·⟪몇 바퀴⟫·
 * ⟪진입가가 하나인가⟫·⟪며칠을 기다렸나⟫ 이고 이쪽은 ⟪장 마감에 끊기는가⟫ 다.
 * 다섯 다 참인 회에는 다섯이 다 선다.
 */
export function previewCloseNote(input: PreviewCloseInput): string | null {
  const sell = input.assetClass === 'stock' && input.sellAtClose === true;
  const buy = scheduledBuyAtClose({
    assetClass: input.assetClass,
    buyAtClose: input.buyAtClose === true,
  });
  // 둘 다 등록에 실리지 않는 회 — 어긋남이 0건이다.
  if (!sell && !buy) return null;

  const at = input.closeTime ?? '';
  // 서버가 받지 않는 시각이면 폼이 등록을 막는다 ⇒ 비교할 전략이 생기지 않는다.
  if (!CLOSE_TIME_PATTERN.test(at)) return null;

  const head =
    sell && buy
      ? '종가매수와 종가 청산이 켜져 있는데'
      : sell
        ? '종가 청산(데이트레이딩)이 켜져 있는데'
        : '종가매수가 켜져 있는데';

  const buyPart = buy
    ? `실제 엔진은 위에서 고른 진입 조건과 진입 가격을 보지 않고 ${at} 부터 ` +
      `${BUY_AT_CLOSE_WINDOW_MIN}분 안에 시장가로 삽니다 — 아래 진입 시점·진입가는 ` +
      '그 전략의 것이 아닙니다. '
    : '';

  const sellPart = sell
    ? `실제 엔진은 보유 중이면 ${at} 가 지나는 즉시 시장가로 전량 청산합니다 ` +
      '— 목표·손절에 닿기를 기다리지 않습니다. 아래 청산 시점·사유·보유 일수가 ' +
      `${at} 를 넘겨 이어진 것이라면, 그 거래는 등록될 전략에서는 일어나지 않습니다. `
    : '';

  return (
    `${head} 이 미리보기는 그것을 아예 모릅니다 — 하루 안에 끊지 않고 목표·손절에 ` +
    '닿을 때까지 들고 있은 성적입니다. ' +
    buyPart +
    sellPart +
    '휴장일에는 실행되지 않고 다음 개장일 같은 시각으로 넘어갑니다.'
  );
}
