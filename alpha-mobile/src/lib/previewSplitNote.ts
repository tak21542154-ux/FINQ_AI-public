// 폰 「예약 매매 등록」 30일 미리보기가 ⟪분할 매수·분할 매도를 아예 모른 채⟫ 한 가격에
// 전량을 사고 한 가격에 전량을 판 성적이라는 사실을 결과 상자에 한 줄로 적는다
// (2026-10-14 · 조각 ᵈʳᵛ-ᵖʳᵛˢᵖˡⁱᵗ)
//
// ★근거(2026-10-14 코드 실측 · 추측 0건)★
//  ⑴ 미리보기 엔진에 분할이 ★0건★ — `alpha-backend/app/engine/scheduled_preview.py`
//    의 `split` grep ★0건★ 이고 `PreviewParams` 에 그 네 칸이 없다. 폰이 보내는
//    `api.previewScheduled({ … })` payload 에도 `split_buy_count`·
//    `split_buy_interval_sec`·`split_sell_count`·`split_sell_interval_sec` 가
//    ★0개★ 다 ⇒ `simulate()` 는 ⟪한 번에 전량 사고 한 번에 전량 판⟫ 성적을 낸다.
//  ⑵ 실엔진은 ★조각으로 나눠 사고 조각마다 평단을 다시 쓴다★ —
//    `scheduled_strategy_engine.py:3615 _split_buy_tranche()` ·
//    `count = max(1, strategy.split_buy_count or 1)` ·
//    `tranche_size = (strategy.entry_size_value or 0) / count` 로 한 조각을 사고
//    `s.entry_fill_price = _weighted_avg(s.entry_fill_price or 0.0, prev_qty, fill_px, qty)`
//    로 ★가중평균 평단★ 을 갱신한다 ⇒ 목표·손절이 ⟪다른 가격⟫ 에서 걸린다.
//    호출부는 첫 조각(`:4615` `first=True` · 진입 조건이 맞은 그 점검)과 이후 조각
//    (`:4693` `first=False` · `_due(strategy.split_next_at)`)이고 다음 조각 시각은
//    `now + timedelta(seconds=max(0, strategy.split_buy_interval_sec or 0))`(`:3738`).
//  ⑶ ★마지막 조각이 들어가기 전까지는 청산을 아예 평가하지 않는다★ — 조각이 남은
//    동안 상태는 `"entering"` 이고(`:3738` 위 `s.status = "entering"`), 점검 루프의
//    `if strategy.status == "entering":` 갈래는 다음 조각만 보고 ★`return` 한다★
//    (`:4693`). 익절·손절·트레일링·물타기·절반매도는 모두 그 아래
//    `if strategy.status == "entered":` 안에 있다(`:4733`) ⇒ 조각을 사는 동안의
//    급락에는 손절이 ★걸리지 않는다★. 미리보기는 진입 즉시부터 잰다.
//  ⑷ 분할 매도도 ★한 가격이 아니다★ — `:4839`
//    `if (strategy.split_sell_count or 1) > 1: await _split_sell_tranche(…, first=True)`
//    가 전량 청산(`_execute_exit`) ★대신★ 서고, 한 조각은
//    `sell_qty = total_qty if remaining_tranches <= 1 else (total_qty / remaining_tranches)`
//    (`:3786`) 이며 남은 조각은 `now + timedelta(seconds=…split_sell_interval_sec)`
//    (`:3972`) 뒤 그때의 시장가로 나간다 ⇒ 걸린 그 가격으로 팔리는 것은 첫 조각뿐이다.
//  ⑸ 그 네 칸은 이 폼에 있고 등록에 실린다 — `app/scheduled-new.tsx:1296`~`:1299`
//    `split_buy_count: splitEnabled ? Math.max(1, Math.min(20, Number(splitBuyCount) || 1)) : 1`
//    (간격·분할매도도 같은 자리) · 토글 이름은 「분할 매수/매도 (TWAP)」(`:2412`).
//  ⑹ 그런데 미리보기 결과 상자에 그 말이 ★0곳★ 이었다 — 그 상자가 그리던 것은
//    `exitMismatchNote`(청산 규칙) · `recursiveMismatchNote`(몇 바퀴) ·
//    `dcaMismatchNote`(진입가가 하나인가) · `expireMismatchNote`(며칠을 기다렸나) ·
//    `closeMismatchNote`(장 마감에 끊기는가) · 결과 줄 · 차트 · `data.note` ★여덟★
//    이고 그 안에 「분할」·「조각」 은 ★한 글자도★ 없었다.
//
// ★자산군 문이 없다 — 네 칸은 모든 자산군에서 실리고 엔진도 가리지 않는다★
//   `_split_buy_tranche`·`_split_sell_tranche` 에 `asset_class` 문이 0개이고 폼도
//   `splitEnabled` 하나로만 싣는다(위 ⑸) ⇒ 이 줄에 자산군 갈래를 만들지 않는다.
// ★모르면 침묵한다★ 부르는 쪽이 칸을 안 넘기면(`undefined`·`null`) ★0픽셀★ —
//   형제 `previewDcaNote`·`previewExpireNote` 와 같은 규칙이다.
// ★⟪1조각⟫ 으로 실리는 회는 침묵한다★ 실엔진도 `(strategy.split_buy_count or 1) > 1`
//   이 아니면 전량 진입(`_execute_entry`)이고 분할매도도 같은 꼴이다(위 ⑵·⑷) ⇒
//   그 회는 미리보기와 ★같은 규칙★ 이라 어긋남이 0건이다. ★켠 쪽만 말한다★ —
//   매수만 2조각 이상인 회에 「분할 매도」 는 0글자다(없는 어긋남을 만들지 않는다 · §178).
// ★폼이 등록을 막는 회는 침묵한다★ 네 칸의 값 판정은 이 폼이 이미 쓰는
//   `splitCountEntryBlocks`·`splitIntervalEntryBlocks` ★한 벌★ 이다(새 식 0개) —
//   그 회에는 폼이 [등록] 을 Alert 로 막아 ⟪비교할 전략이 생기지 않고⟫, 말해야 할
//   것은 이 줄이 아니라 이미 폼 칸 아래에 선 그 두 ⚠️ 다.
// ★금액·수익률을 한 글자도 말하지 않는다★ 1회 투입이 계약 수·잔고 비율이면 이
//   화면에 금액이 없다(§178 · `previewDcaNote` 와 같은 이유) — 조각 수·간격만 적는다.
// ★고객이 넣은 값을 몰래 바꾸지 않는다★ 이 파일은 문구만 만든다.
// ★마크다운을 쓰지 않는다★ 이 화면은 `**` 를 그릴 수 있는 자리가 0곳이다.
// ★PC 는 이 자리가 0파일이다★ PC 「예약매매」 등록 폼에는 미리보기가 ★0개★ 이고
//   (조건검색 폼의 백테스트는 다른 엔진·다른 서비스다) 이 줄은 ★폰 전용★ 이다 —
//   `scripts/check_qty_text_parity.py` 의 PC-폰 대조 쌍에 넣지 않는다.

import { splitCountEntryBlocks, splitCountSentValue } from './splitCountEntry';
import {
  SPLIT_INTERVAL_FALLBACK_SEC,
  SPLIT_INTERVAL_FORM_FLOOR_SEC,
  splitIntervalEntryBlocks,
} from './splitRecursiveEntry';

export interface PreviewSplitInput {
  /** 「분할 매수/매도 (TWAP)」 토글(`splitEnabled`). 꺼져 있으면 폼이 1조각을 고정으로 싣는다. */
  enabled: boolean;
  /** 「매수 분할 횟수」 칸(`splitBuyCount` · 숫자 입력칸이라 문자열이다). */
  buyCount?: number | string | null;
  /** 「매수 간격 (초)」 칸(`splitBuyInterval`). */
  buyIntervalSec?: number | string | null;
  /** 「매도 분할 횟수」 칸(`splitSellCount`). */
  sellCount?: number | string | null;
  /** 「매도 간격 (초)」 칸(`splitSellInterval`). */
  sellIntervalSec?: number | string | null;
}

/**
 * 폼이 **실제로 싣는 간격** 그대로 — payload 와 ★같은 한 벌★ 이다.
 * (`split_buy_interval_sec: splitEnabled ? Math.max(1, Number(raw) || 30) : 30`)
 *
 * 하한·기본값은 `splitRecursiveEntry.ts` 의 상수 ★한 벌★ 을 쓴다(새 상수 0개).
 * ★반올림이 없다 — payload 에도 없다★ 소수는 그대로 실려 서버가 422 로 거절하고,
 * 그 회는 위 `splitIntervalEntryBlocks` 가 이미 걸러 이 줄이 침묵한다.
 */
export function sentSplitIntervalSec(raw: number | string | null | undefined): number {
  const n = typeof raw === 'string' ? Number(raw.trim()) : Number(raw);
  return Math.max(SPLIT_INTERVAL_FORM_FLOOR_SEC, n || SPLIT_INTERVAL_FALLBACK_SEC);
}

/**
 * 30일 미리보기 결과 위에 띄울 고지. 어긋나지 않으면 `null` — ★그때 화면은 0픽셀★.
 *
 * 형제 다섯 줄(`exitPreviewMismatchNote`·`previewRecursiveNote`·`previewDcaNote`·
 * `previewExpireNote`·`previewCloseNote`)과 ★다른 사실★ 을 말한다 — 그쪽은
 * ⟪청산 규칙⟫·⟪몇 바퀴⟫·⟪차수 물타기로 평단이 바뀌는가⟫·⟪며칠을 기다렸나⟫·
 * ⟪장 마감에 끊기는가⟫ 이고 이쪽은 ⟪한 번에 사고 한 번에 팔았는가⟫ 다.
 * 여섯 다 참인 회에는 여섯이 다 선다.
 */
export function previewSplitNote(input: PreviewSplitInput): string | null {
  if (!input.enabled) return null;
  // 부르는 쪽이 칸을 안 넘긴 회 — 무엇이 실릴지 모르므로 침묵한다.
  if (input.buyCount === undefined || input.buyCount === null) return null;
  if (input.sellCount === undefined || input.sellCount === null) return null;
  if (input.buyIntervalSec === undefined || input.buyIntervalSec === null) return null;
  if (input.sellIntervalSec === undefined || input.sellIntervalSec === null) return null;
  //: 폼이 [등록] 을 막는 회는 비교할 전략이 생기지 않는다 — 판정은 폼과 같은 한 벌이다.
  if (splitCountEntryBlocks({ enabled: true, buyCount: input.buyCount, sellCount: input.sellCount })) {
    return null;
  }
  if (
    splitIntervalEntryBlocks({
      enabled: true,
      buyIntervalSec: input.buyIntervalSec,
      sellIntervalSec: input.sellIntervalSec,
    })
  ) {
    return null;
  }

  const buyCount = splitCountSentValue(input.buyCount);
  const sellCount = splitCountSentValue(input.sellCount);
  //: 실엔진의 두 문과 ★같은 꼴★ — `(split_*_count or 1) > 1` 이 아니면 전량이다.
  const buy = buyCount > 1;
  const sell = sellCount > 1;
  if (!buy && !sell) return null;

  const head = buy && sell ? '분할 매수와 분할 매도가' : buy ? '분할 매수가' : '분할 매도가';

  const buyPart = buy
    ? `실제 엔진은 1회 투입금을 ${buyCount}조각으로 나눠 ` +
      `${sentSplitIntervalSec(input.buyIntervalSec)}초 간격으로 그때의 시장가로 사고, 조각마다 ` +
      '평단을 가중평균으로 다시 써서 목표·손절을 그 평단에서 잽니다 — 아래 진입가는 ' +
      '그 평단이 아닙니다. 마지막 조각이 들어가기 전까지는 익절·손절·트레일링·물타기를 ' +
      '아예 평가하지 않아, 조각을 사는 동안 값이 빠져도 손절이 걸리지 않습니다. '
    : '';

  const sellPart = sell
    ? `실제 엔진은 목표·손절이 걸리면 보유를 ${sellCount}조각으로 나눠 ` +
      `${sentSplitIntervalSec(input.sellIntervalSec)}초 간격으로 그때의 시장가로 내보냅니다 — ` +
      '걸린 그 가격에 팔리는 것은 첫 조각뿐이고 남은 조각은 그 뒤 값으로 팔립니다. ' +
      '아래 청산가·실현손익·보유 일수는 전량이 한 가격에 팔린 전략의 것입니다. '
    : '';

  return (
    `${head} 켜져 있는데 이 미리보기는 그것을 아예 모릅니다 — 조건이 걸린 그 한 ` +
    '가격에 전량을 한 번에 사고 한 번에 판 성적입니다. ' +
    buyPart +
    sellPart +
    '아래 손익·최대낙폭은 등록될 전략의 것이 아닙니다.'
  );
}
