// 폰 「예약 매매 등록」 ‹진입 사이즈› 칸의 **앞문** — PC 짝과 같은 한 벌이다.
//
// ★왜 폰에도 필요한가(2026-10-03 · 조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊂)★
// 종전 폰 문은 `if (!entrySizeValue || Number(entrySizeValue) <= 0)` 한 줄이었다
// (`app/scheduled-new.tsx`). 그 한 줄로는 두 가지가 그냥 지나갔다:
//   ⑴ `'.'`·`'-'` 처럼 **숫자로 안 읽히는 글자** — `Number('.')` 은 `NaN` 이고
//      `NaN <= 0` 은 false 라 문을 통과한다. 그 뒤 `JSON.stringify` 가 `NaN` 을
//      `null` 로 실어 보내고(`src/api/client.ts:345`), 서버
//      `ScheduledStrategyCreate.entry_size_value: float` 는 기본값이 없어
//      ★422★ 로 떨어진다 — 고객은 파이단틱 문장을 읽는다. (보유선·절반익절 칸은
//      이미 같은 이유로 막아 뒀다 — `lib/holdLineEntry.ts`·`lib/halfSellEntry.ts`.)
//   ⑵ ‹수량› **1 미만**(`0.5주`·`0.9계약`) — 주식류·국내 파생은 엔진이
//      `int(qty)` 로 내려 ★0★ 이 된다(`scheduled_strategy_engine._calc_qty`).
//      서버가 이제 그것을 막지만(`scheduled_strategy.py:_shares_floor_note`),
//      고객이 그 말을 듣는 자리가 ★[등록] 을 누른 뒤★ 였다.
// 그래서 **누르기 전에** 칸 옆에서 말한다.
//
// ★데스크톱 `alpha-desktop/src/lib/scheduledEntry.ts` 와 갈라지면 안 된다★
// (`scripts/check_qty_text_parity.py` 가 대조한다.) 갈라지면 같은 `0.5주` 를 두
// 기기가 다른 말로 막는다.

import { scheduledQtyUnit } from '../api/client';

/**
 * 「➕ 새 전략 등록」 ‹사이즈› 칸이 ★등록은 되지만 영영 진입하지 않는 값★ 인가.
 *
 * 지어내지 않고 ★엔진이 0 을 돌려주는 두 경우만★ 막는다(§178) — 상한은
 * ★엔진·증권사가 정하는 것이라 여기서 세지 않는다★ (코인 선물·국내 파생은
 * 증거금이라 큰 수량이 실제로 체결된다).
 *
 * @param sizeType `usdt|krw|shares|percent_balance`
 * @param raw      칸에 적힌 글자 그대로
 * @param assetClass 수량 단위 글자(`주`·`계약`·`개`)를 고르는 데만 쓴다
 * @returns 막아야 하면 고객이 읽을 한 줄, 괜찮으면 `null`
 */
export function scheduledEntrySizeError(
  sizeType: string,
  raw: string,
  assetClass?: string | null,
  splitBuyCount?: number | string | null,
): string | null {
  const v = Number(raw);
  // 빈칸·글자·0 — 종전 화면이 쓰던 그 한 마디 그대로(0글자 바뀜).
  if (!String(raw ?? '').trim() || !Number.isFinite(v) || v === 0) return '사이즈 입력';
  if (v < 0) {
    return '사이즈는 0보다 커야 합니다 — 음수로는 주문 수량이 0 이 되어 조건에 닿아도 진입하지 않습니다';
  }
  // ★주식류·국내 파생의 ‹수량› 은 엔진이 `int()` 로 내린다★ 그래서 1 미만은 0 이다.
  //   (`_STOCK_LIKE = ("stock", "us_stock", "kr_futures", "kr_options")`)
  if (sizeType === 'shares' && STOCK_LIKE_ASSET_CLASSES.has(String(assetClass ?? '').toLowerCase())) {
    if (v < 1) {
      const unit = scheduledQtyUnit(assetClass);
      // 「0주 으로」 가 아니라 「0주로」 · 「0계약으로」 — 받침을 보고 조사를 고른다.
      //   한글 음절은 (코드 - 0xAC00) % 28 === 0 일 때 받침이 없다. 서버 짝과 같은 셈이다.
      const code = unit.charCodeAt(unit.length - 1);
      const josa = code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 ? '으로' : '로';
      return `수량은 1${unit} 이상이어야 합니다 — 1${unit} 미만은 0${unit}${josa} 내려가 조건에 닿아도 진입하지 않습니다`;
    }
    // ★분할매수 회는 엔진이 사이즈를 ⟪횟수로 나눈 뒤⟫ `int()` 로 내린다★
    //   `tranche_size = entry_size_value / count`(`engine:3625`) · 나머지를 마지막
    //   조각에 몰아주는 줄은 0줄이다 ⟹ `수량 ÷ 횟수 < 1` 이면 ★모든 조각이 0★ 이고
    //   `split_buy_done` 도 안 늘어 영영 그렇다. 서버가 같은 셈으로 400 을 돌려준다
    //   (`scheduled_shares_below_one_reason`) — 그 문장을 ⟪그대로⟫ 적는다.
    // ★「횟수 이상」 이 아니라 `v / count < 1` 로 센다★ 엔진이 그 순서로 세기 때문이다
    //   (`2.5주 ÷ 2회 = 1.25` 는 `int` 가 1 로 내려 실제로 주문이 나간다).
    // ★못 읽은 횟수·1 이하는 1 로 본다★ 지어낸 횟수로 막지 않는다(§178).
    const rawCount = Number(splitBuyCount ?? 1);
    const count = Number.isFinite(rawCount) && rawCount >= 1 ? Math.floor(rawCount) : 1;
    if (count > 1 && v / count < 1) {
      const unit = scheduledQtyUnit(assetClass);
      const code = unit.charCodeAt(unit.length - 1);
      const josa = code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 ? '으로' : '로';
      // 자리수 4 는 서버 짝(`_qty_num` 의 `{v:,.4f}`)·엔진의 0 사유(`{raw:.4f}`)와
      //   ★같은 자리수★ 다 — 세 자리에서 같은 값을 다르게 적지 않는다.
      const n = (x: number) => x.toLocaleString(undefined, { maximumFractionDigits: 4 });
      return `수량은 분할매수 횟수 이상이어야 합니다(최소 ${count}${unit}) — ${n(v)}${unit} ÷ ${count}회 = 한 조각 ${n(v / count)}${unit}이고, 1${unit} 미만인 조각은 0${unit}${josa} 내려가 조건에 닿아도 한 조각도 진입하지 않습니다`;
    }
  }
  // ★거래소 최소 주문금액 — 금액 단위 계좌의 ⟪세 번째 0건⟫ 이다★ 위 두 문은
  //   `int()` 가 도는 주식류만 보고 ★코인·글로벌은 일부러 비켜 둔다★(그 자산군은
  //   소수 수량이 나간다). 그런데 그 계좌에는 ⟪거래소가 금액으로 거절하는⟫ 문턱이
  //   따로 있다 — 그 몫을 아래 한 벌이 본다.
  const minNote = scheduledEntryMinOrderError(sizeType, raw, assetClass, splitBuyCount);
  if (minNote) return minNote;
  return null;
}

/** 엔진이 수량을 정수로 내리는 자산군 — 백엔드 `_STOCK_LIKE` 와 ★같은 넷★ 이다. */
const STOCK_LIKE_ASSET_CLASSES = new Set(['stock', 'us_stock', 'kr_futures', 'kr_options']);

/**
 * ★거래소 ⟪최소 주문금액⟫ 에 못 미치는 ‹사이즈› — 등록은 되지만 주문이 ⟪전부 거부된다⟫.
 *
 * ★왜 필요한가(2026-10-15 · 소스로 셌다 · 추측 0건)★
 * ⑴ ★판정은 모의계좌·실계좌 양쪽에 있다★ 모의투자 계좌는
 *   `engine/paper_account.py:418` 이 `ref * qty < min_order_amount` 면 ⟪주문을
 *   거절한다⟫(「최소 주문금액은 … 입니다」 · side 를 가리지 않는다). 그 수는
 *   거래소 규정을 베낀 것이다(`services/paper_trading_service.MARKETS` 의 주석이
 *   「업비트 원화마켓」·「바이낸스」 를 적어 두었다) — 실계좌도 같은 문턱으로 거절한다.
 * ⑵ ★그 수를 읽는 자리가 앱에 0곳이었다★ `git grep min_order_amount` 를
 *   `alpha-desktop/src`·`alpha-mobile` 전부에 돌리면 ★0건★ 이다. 서버는
 *   `/market-rules`(`routes/public_candles.py:960`)로 조회마다 내려주고 있고,
 *   ★랜딩(`_homepage_cafe24/finqai.php:8134`)은 그 수로 「최소 주문금액 … 에 못
 *   미쳐 주문이 거부됩니다」 를 ⟪가입 전부터⟫ 적는다★ — 돈을 내고 앱에서 전략을
 *   등록하는 고객만 그 말을 들을 자리가 없었다.
 * ⑶ ★앞 조각은 ⟪미리 채우는 숫자⟫ 만 고쳤다★ 형제 `marketplaceSizePrefill` 머리말이
 *   「코인은 최소 주문금액 5,000원이 있어 … 조용히 실패한다」 를 적고 기본값을
 *   고쳤다 — 손으로 3,000 을 적는 회는 그대로 통과했다.
 * ⑷ ★분할매수는 그 문턱을 ⟪나눠서⟫ 넘는다★ `tranche_size = entry_size_value / count`
 *   (`engine:3625`)는 ⟪모든⟫ 사이즈 타입에 걸린다 — 20,000원 × 5회면 한 조각이
 *   4,000원이라 ★조각마다 거절★ 이고 `split_buy_done` 도 안 늘어 영영 그렇다.
 * ⑸ ★위 두 문이 이 자산군을 ⟪일부러⟫ 비켜 두었다★ `scheduledEntrySizeError` ·
 *   `scheduledEntryAmountZeroQtyError` 는 둘 다 「코인·글로벌은 `int()` 가 없어
 *   막지 않는다」 고 적어 두었다 — 그 비워 둔 자리의 ★다른 문턱★ 이 이것이다.
 *
 * ★모르면 침묵한다(§178)★
 *   · 금액 단위(`krw`·`usdt`)만 본다 — `shares` 는 금액이 아니고
 *     `percent_balance` 는 잔고를 모르면 금액을 알 수 없다.
 *   · ★단위가 문턱의 통화와 같아야 본다★ 코인의 5,000 은 ⟪원⟫ 이고 글로벌의
 *     10·5 는 ⟪USDT⟫ 다 — 고객이 다른 단위를 고른 회에는 셀 수가 없어 0픽셀이다.
 *   · 문턱이 0 인 자산군(국내·해외주식 — 최소 주문금액 규정이 없다)·처음 보는
 *     자산군은 ★0픽셀★ 이다. 지어낸 문턱으로 막지 않는다.
 */
export function scheduledEntryMinOrderError(
  sizeType: string,
  raw: string,
  assetClass?: string | null,
  splitBuyCount?: number | string | null,
): string | null {
  const rule = MIN_ORDER_AMOUNT[String(assetClass ?? '').trim().toLowerCase()];
  if (!rule || rule.sizeType !== sizeType) return null;
  const v = Number(raw);
  // 빈칸·글자·0 이하는 ★형제 문이 이미 말한다★ — 같은 회에 두 마디를 하지 않는다.
  if (!Number.isFinite(v) || v <= 0) return null;
  // ★못 읽은 횟수·1 이하는 1 로 본다★ 지어낸 횟수로 막지 않는다(§178).
  const rawCount = Number(splitBuyCount ?? 1);
  const count = Number.isFinite(rawCount) && rawCount >= 1 ? Math.floor(rawCount) : 1;
  const per = v / count;
  if (per >= rule.min) return null;
  const n = (x: number) => x.toLocaleString(undefined, { maximumFractionDigits: 8 });
  if (count > 1) {
    return `사이즈는 분할매수 횟수 × 최소 주문금액 이상이어야 합니다(최소 ${n(rule.min * count)}${rule.unit}) — ${n(v)}${rule.unit} ÷ ${count}회 = 한 조각 ${n(per)}${rule.unit} 이고, 거래소 최소 주문금액 ${n(rule.min)}${rule.unit} 에 못 미치는 조각은 주문이 거부됩니다`;
  }
  return `사이즈는 ${n(rule.min)}${rule.unit} 이상이어야 합니다 — 거래소 최소 주문금액 ${n(rule.min)}${rule.unit} 에 못 미치는 주문은 거부됩니다`;
}

/**
 * ★거래소 ⟪최소 주문금액⟫ 에 못 미치는 ⟪청산 조각⟫ — 익절·손절이 걸려도 ★그 매도가 거부된다★.
 *
 * ★왜 필요한가(2026-10-15 · 소스로 셌다 · 추측 0건)★
 * ⑴ ★판정은 side 를 가리지 않는다★ 바로 위 형제(`scheduledEntryMinOrderError`)가 막는
 *   그 문턱은 ⟪사는 쪽⟫ 만의 것이 아니다 — `engine/paper_account.py:418` 의 그 자리
 *   주석이 「★판정은 side 를 가리지 않는다★ 랜딩이 그렇게 안내한다」 라고 적어 두었다.
 *   ⟹ 청산 조각이 문턱 미만이면 ★그 매도가 거절된다★.
 * ⑵ ★청산은 ⟪조각⟫ 으로 나간다★ 익절·손절·트레일링 ⟪전부⟫ 가 `split_sell_count > 1`
 *   이면 `_split_sell_tranche` 로 내려가고(`engine:4840`), 조각 수량은
 *   `total_qty / remaining_tranches`(`:3786`)다 — 코인·글로벌은 `int()` 가 없어
 *   ⟪명목금액 ≈ 사이즈 ÷ 횟수⟫ 다(금액 단위 수량은 `size / price` · `:1803`).
 * ⑶ ★거절되면 포지션이 ⟪나가지 않는다⟫★ 그 자리는 거절을 받으면
 *   `split_sell_done` 을 ⟪늘리지 않고⟫ 「남은 보유분을 그대로 들고 있습니다 —
 *   다음 점검에서 다시 시도합니다」 를 적고 `return` 한다(`:3900`~`:3909` ·
 *   주석이 「포지션 유지, 다음 폴링 재시도」 다). ⟹ ★손절선을 지나도 안 팔린다★.
 * ⑷ ★랜딩은 ⟪가입 전부터⟫ 그 수를 경고하는데 앱은 0곳이었다★
 *   `_homepage_cafe24/finqai.php:8160`~ 가 「청산을 N조각으로 나누면 한 조각이 … 최소
 *   주문금액은 … 입니다 — ★그 매도가 거부됩니다★」 를 적고 ⟪조각 수를 줄이는 고치기⟫
 *   까지 내준다. 앱에서 그 셈을 하는 자리는 ★PC·폰 통틀어 0곳★ 이었다(형제 조각
 *   `ᵈʳᵛ-ᵐⁿᵒʳᵈᵉⁿᵗ ㊂` 가 「청산 쪽 문턱은 아직 0곳이다」 로 적어 둔 그 자리다).
 *
 * ★PC 짝과 ⟪같은 한 벌⟫ 이다★ `alpha-desktop/src/lib/scheduledEntry.ts` 의 같은 이름과
 *   `scripts/check_qty_text_parity.py` 로 묶여 있다 — 갈라지면 같은 ⟨코인 20,000원 ×
 *   분할매도 5회⟩ 전략을 한 기기만 경고한다.
 *
 * ★막지 않는다★ 서버가 거절하는 값이 아니다 — 그 전략은 정상 등록되고 진입도 한다
 *   (사는 쪽 문턱은 형제가 따로 본다). ⟪적어 둔 대로 청산되지 않는 한 칸⟫ 만 말한다.
 *
 * ★모르면 침묵한다(§178)★
 *   · 금액 단위(`krw`·`usdt`)이고 ★단위가 문턱의 통화와 같아야★ 센다 — 형제와 같은 규율이다.
 *   · ★분할매도가 1회면 0픽셀★ 전량청산은 조각이 없어 보유 전부가 한 번에 나간다.
 *   · ★차수 물타기가 도는 회는 침묵한다★ 물타기는 보유를 ⟪늘린다⟫(`engine:3185`
 *     `prev_qty + qty`) — 조각도 그만큼 커지므로 「거부된다」 고 적을 수 없다.
 *   · 분할매수는 ⟪침묵하지 않는다⟫ — 조각들의 합이 사이즈라 보유가 늘지 않는다
 *     (일부만 체결된 회는 보유가 ⟪더 작아⟫ 이 말이 그대로 맞다).
 * @returns 그 한 가지일 때만 고객이 읽을 한 줄, 그 밖에는 `null`(0픽셀)
 */
export function scheduledExitMinOrderNote(
  sizeType: string,
  raw: string,
  assetClass?: string | null,
  splitSellCount?: number | string | null,
  dcaAdds?: boolean,
  autoHoldEnabled?: boolean,
): string | null {
  const rule = MIN_ORDER_AMOUNT[String(assetClass ?? '').trim().toLowerCase()];
  if (!rule || rule.sizeType !== sizeType) return null;
  const v = Number(raw);
  // 빈칸·글자·0 이하는 ★사는 쪽 앞문이 이미 말한다★ — 같은 회에 두 마디를 하지 않는다.
  if (!Number.isFinite(v) || v <= 0) return null;
  // 보유가 늘 수 있는 회 — 조각이 커질 수 있어 「거부된다」 고 적을 수 없다(§178).
  if (dcaAdds) return null;
  // ★자동보유선이 켜진 회는 ⟪분할매도가 아예 안 돈다⟫ — 침묵한다(§178)★ 엔진은
  //   `auto_hold_enabled` 면 그 갈래가 매도를 전담하고 정규 청산(익절·손절·분할매도)을
  //   통째로 건너뛴다(`engine:4819` 주석이 「정규 매도 로직 스킵」 이다) ⇒ 그 회에
  //   「익절·손절이 걸려도 조각이 거부된다」 는 ⟪일어나지 않는 일⟫ 이다. 그 회의 몫은
  //   형제 `scheduledAutoHoldMinOrderNote` 가 ⟪계단⟫ 으로 말한다.
  if (autoHoldEnabled) return null;
  // ★못 읽은 횟수·1 이하는 1 로 본다★ 지어낸 횟수로 말하지 않는다(§178).
  const rawCount = Number(splitSellCount ?? 1);
  const count = Number.isFinite(rawCount) && rawCount >= 1 ? Math.floor(rawCount) : 1;
  if (count < 2) return null;
  const per = v / count;
  if (per >= rule.min) return null;
  const n = (x: number) => x.toLocaleString(undefined, { maximumFractionDigits: 8 });
  // ★조각이 문턱을 넘는 데 필요한 상승률 — 조각 명목금액은 값에 비례한다★
  //   조각 = (사이즈 ÷ 횟수) × (청산가 ÷ 진입가) ⟹ 청산가 ≥ 진입가 × (문턱 × 횟수 ÷ 사이즈).
  //   ★손절·보유선으로 끊기는 회는 값이 진입가 이하라 ⟪언제나⟫ 거부된다★.
  const rise = (rule.min * count / v - 1) * 100;
  const maxCount = Math.floor(v / rule.min);
  const how = maxCount >= 2 ? `분할매도를 ${maxCount}회 이하로 줄이거나` : '분할매도를 1회로 두거나';
  return `분할매도 ${count}회는 한 조각이 진입가 기준 ${n(per)}${rule.unit} 이라 거래소 최소 주문금액 ${n(rule.min)}${rule.unit} 에 못 미칩니다 — 값이 ${rise.toLocaleString(undefined, { maximumFractionDigits: 1 })}% 이상 오른 뒤가 아니면 그 매도가 거부되어, 익절·손절이 걸려도 포지션을 그대로 들고 다음 점검에서 다시 시도합니다. ${how} 사이즈를 ${n(rule.min * count)}${rule.unit} 이상으로 올리세요`;
}

/**
 * ★자동보유선 ⟪계단⟫ 한 단계가 거래소 최소 주문금액에 못 미치는 회 — ★그 단계의 매도가 거부된다★.
 *
 * ★왜 필요한가(2026-10-15 · 조각 `ᵈʳᵛ-ᵉˣᵗᵐⁿᵒʳᵈ ㊂` · 소스로 셌다 · 추측 0건)★
 * ⑴ ★판정은 side 를 가리지 않는다★ 형제 둘이 쓰는 그 문턱이다
 *   (`engine/paper_account.py:418` — 「★판정은 side 를 가리지 않는다★」).
 * ⑵ ★계단은 ⟪갈수록 작아진다⟫★ 한 단계는 `남은 보유 × scale%` 를 판다
 *   (`_execute_auto_hold_scale` · `engine:3418`~`:3420` · 금액 단위 계좌는 `int()` 가
 *   없어 소수 그대로다) ⇒ 단계마다 남은 보유가 `(1 − scale%)` 배로 줄어드는데
 *   목표가는 `first + level × step` 으로 오르기만 한다. 그래서 ⟪뒤쪽 단계⟫ 에서
 *   먼저 문턱에 걸린다.
 * ⑶ ★걸리면 계단이 ⟪그 자리에서 멈춘다⟫★ 거절을 받은 그 자리는 `auto_hold_level` 을
 *   ⟪늘리지 않고⟫(증가는 성공 뒤 `:3498` 에서만 일어난다) 「보유분을 그대로 들고
 *   있습니다 — 다음 점검에서 다시 시도합니다」 를 적고 `return False` 한다
 *   (`:3470`~`:3475`) ⇒ 값이 더 올라도 그 단계를 넘어가지 못해 ★이익 실현이 안 된다★.
 * ⑷ ★랜딩은 그 셈을 ⟪가입 전부터⟫ 적는데 앱은 0곳이었다★
 *   `_homepage_cafe24/finqai.php:8178`~`:8199` 가 ⟪6단계까지 돌며 처음 걸리는 단계⟫ 를
 *   찾아 「자동보유선 N단계에서 파는 금액이 … 그 매도가 거부됩니다」 를 적는다.
 *   이 함수는 ★그 되풀이를 그대로★ 옮긴 것이다(단계 수 6도 그 화면과 같다).
 *
 * ★⟪사이즈만으로 센다⟫ — 진입가를 몰라도 된다★ 금액 단위 계좌의 수량은
 *   `qty = size / price`(`engine:1803`)이므로 `총 보유 × 진입가 ≈ 사이즈` 다 ⇒
 *   k단계의 매도금액은 `사이즈 × (1−s)^k × s × (1 + (first + k·step)/100)` 이고
 *   ★진입가가 약분되어 사라진다★(랜딩도 같은 셈을 한다).
 *
 * ★고치는 법은 ⟪사이즈⟫ 가 믿을 수 있는 쪽이다(§178)★ 랜딩은 「단계마다 파는 비중을
 *   늘리거나」 를 먼저 적지만 ★그것은 언제나 참이 아니다★ — 비중을 올리면 앞 단계는
 *   커지는 대신 ⟪뒤 단계에 남는 보유⟫ 가 더 빨리 줄어 더 작아진다(`(1−s)^5·s` 는
 *   `s > 1/6` 에서 감소한다). 그래서 ⑴ 사이즈는 ★6단계 전부가 문턱을 넘는 수★ 를
 *   세어 적고 ⑵ 비중은 ★실제로 6단계를 다 넘기는 값을 찾았을 때만★ 적는다.
 *
 * ★모르면 침묵한다(§178)★
 *   · 자동보유선을 ★안 켠 회★ 는 0픽셀이다(그 갈래가 아예 안 돈다).
 *   · 금액 단위(`krw`·`usdt`)이고 ★단위가 문턱의 통화와 같아야★ 센다.
 *   · 사이즈가 ⟪문턱 미만⟫ 인 회는 ★사는 쪽 앞문이 등록을 막는다★ — 같은 회에 두
 *     마디를 하지 않는다(`scheduledEntryMinOrderError`).
 *   · 차수 물타기가 ⟪실제로 도는⟫ 회는 보유가 늘어 조각도 커지므로 침묵한다.
 *   · 세 칸(첫 목표가·상향 스텝·매도비중) 중 하나라도 숫자로 못 읽히거나 비중이
 *     0 이하·100 초과면 0픽셀이다. 지어낸 값으로 말하지 않는다.
 */
export function scheduledAutoHoldMinOrderNote(
  sizeType: string,
  raw: string,
  assetClass: string | null | undefined,
  autoHoldEnabled: boolean,
  firstPct: number | string | null | undefined,
  stepPct: number | string | null | undefined,
  scalePct: number | string | null | undefined,
  dcaAdds?: boolean,
): string | null {
  if (!autoHoldEnabled) return null;
  const rule = MIN_ORDER_AMOUNT[String(assetClass ?? '').trim().toLowerCase()];
  if (!rule || rule.sizeType !== sizeType) return null;
  const v = Number(raw);
  if (!Number.isFinite(v) || v <= 0) return null;
  // 사이즈 자체가 문턱 미만인 회는 ★사는 쪽 앞문이 등록을 막는다★ — 두 마디를 하지 않는다.
  if (v < rule.min) return null;
  // 보유가 늘 수 있는 회 — 계단이 커질 수 있어 「거부된다」 고 적을 수 없다(§178).
  if (dcaAdds) return null;
  const first = Number(firstPct);
  const step = Number(stepPct);
  const scale = Number(scalePct);
  if (!Number.isFinite(first) || !Number.isFinite(step) || !Number.isFinite(scale)) return null;
  if (first < 0 || step < 0 || scale <= 0 || scale > 100) return null;
  // ★랜딩의 그 되풀이를 그대로 옮긴다★ `finqai.php:8181`~`:8190` — 남은 보유는
  //   `(1 − s)` 배로 줄고 목표가는 `first + k·step` 으로 오른다. 6 은 그 화면이 그리는
  //   단계 수다. 돌려주는 값은 ⟪그 안에서 가장 작은 매도금액⟫ 이다.
  const worstAmount = (pct: number): number => {
    const s = pct / 100;
    let rem = 1;
    let worst = Number.POSITIVE_INFINITY;
    for (let lv = 0; lv < 6 && rem > 0; lv++) {
      const amt = v * rem * s * (1 + (first + lv * step) / 100)
      if (amt < worst) worst = amt;
      rem -= rem * s;
    }
    return worst;
  };
  // ★처음 걸리는 단계★ 랜딩과 같이 앞에서부터 세고 첫 실패에서 멈춘다.
  const s0 = scale / 100;
  let rem0 = 1;
  let badLevel = 0;
  let badAmount = 0;
  for (let lv = 0; lv < 6 && rem0 > 0 && !badLevel; lv++) {
    const amt = v * rem0 * s0 * (1 + (first + lv * step) / 100)
    if (amt < rule.min) {
      badLevel = lv + 1;
      badAmount = amt;
    }
    rem0 -= rem0 * s0;
  }
  if (!badLevel) return null;
  const n = (x: number) => x.toLocaleString(undefined, { maximumFractionDigits: 8 });
  // ★사이즈 — 6단계 전부가 문턱을 넘는 수★ 매도금액은 사이즈에 ⟪비례⟫ 하므로
  //   `문턱 ÷ (가장 작은 단계의 비율)` 이다. 고객이 적는 자리수로 ★올림★ 한다
  //   (내림하면 「이 수 이상으로 올리세요」 가 거짓이 된다).
  const needSize = Math.ceil(rule.min * v / worstAmount(scale) / rule.roundUp) * rule.roundUp;
  // ★비중은 ⟪실제로 6단계를 다 넘기는 값⟫ 을 찾았을 때만 적는다★ 올리면 뒤 단계가
  //   더 작아지는 갈래가 있어 「이상」 이라 적을 수 없다 — 찾은 그 수만 적는다.
  //   100%(첫 목표가에서 전량 매도)는 계단이 아니므로 고치는 법으로 내주지 않는다.
  let okScale = 0;
  for (let c = Math.floor(scale) + 1; c < 100 && !okScale; c++) {
    if (worstAmount(c) >= rule.min) okScale = c;
  }
  const how = okScale ? `매도비중을 ${okScale}% 로 올리거나 ` : '';
  return `자동보유선 ${badLevel}단계에서 파는 금액이 진입가 기준 ${n(badAmount)}${rule.unit} 이라 거래소 최소 주문금액 ${n(rule.min)}${rule.unit} 에 못 미칩니다 — 값이 그 목표가에 닿아도 그 매도가 거부되어 계단이 ${badLevel}단계에서 멈춘 채 보유분을 그대로 들고 다음 점검에서 다시 시도합니다. ${how}사이즈를 ${n(needSize)}${rule.unit} 이상으로 올리세요`;
}

/**
 * ★절반익절이 파는 ⟪보유의 절반⟫ 이 거래소 ⟪최소 주문금액⟫ 에 못 미치는 회 —
 *   ★그 선에 닿아도 그 매도가 거부되고, 그 뒤로는 익절·트레일링이 평가조차 되지 않는다★.
 *
 * ★왜 폰에도 필요한가(2026-10-16 · 조각 `ᵈʳᵛ-ʰˢᵐⁿᵒʳᵈ ㊁`)★ PC 는 같은 날 이 줄을
 * 세웠는데(`lib/scheduledEntry.scheduledHalfSellMinOrderNote` · `8dbcc16d9`) 폰
 * 「예약 매매 등록」 도 ⟪같은 라우트⟫ 에 같은 `entry_size_value`·`half_sell_pct` 를
 * 싣는다 ⇒ ★폰만 쓰는 고객은 그 말을 읽을 자리가 0곳이었다★. 형제 둘
 * (`scheduledExitMinOrderNote`·`scheduledAutoHoldMinOrderNote`)은 진작 이 파일에
 * 있었고 ⟪절반익절⟫ 하나만 비어 있었다.
 *
 * ★★PC 와 ⟪글자를 공유하지 않는다⟫ — 세어 보고 적는다(§178)★★ 형제
 * `halfSellQtyFloor.ts` 가 같은 사정을 적어 둔 그 자리다 :: PC 폼은 절반익절을
 * ⟪보유수량 < 100⟫ 으로 켜고 트리거를 ★목표선 원값★ 으로 싣는데
 * (`StrategyForm.tsx:704`·`:1156`), 폰은 ★따로 선 토글·따로 선 칸★ 이고
 * ⟪보유수량 칸이 0개⟫ 다(`grep holdQty app/scheduled-new.tsx` ⇒ 0건).
 * ⟹ PC 문장의 고치는 법(「보유수량을 100%로 두거나」)은 폰에서 ★가리킬 칸이 없다★ —
 * 그래서 고치는 법만 ⟪이 화면의 토글⟫ 로 바꿔 적고
 * `scripts/check_qty_text_parity.py` 의 쌍에는 ★넣지 않는다★(넣으면 거짓 대조다).
 * 판정(문턱 표·절반·트리거 셈)은 형제 둘과 ⟪한 벌⟫ 이라 그쪽 쌍이 이미 묶는다.
 *
 * ★왜 필요한가(2026-10-16 · 소스로 셌다 · 추측 0건)★
 * ⑴ ★판정은 side 를 가리지 않는다★ 형제 둘이 쓰는 그 문턱이다
 *   (`engine/paper_account.py:418` — 「★판정은 side 를 가리지 않는다★」).
 * ⑵ ★절반매도는 ⟪보유의 절반⟫ 을 판다 — 칸의 수와 무관하다★
 *   `sell_qty = int(total / 2) if ac in _STOCK_LIKE else total / 2`
 *   (`engine/scheduled_strategy_engine.py:3244`) — 금액 단위 계좌(`krw`·`usdt`)는
 *   `int()` 가 없어 ★정확히 절반★ 이다. 「절반매도 목표」 칸은 ⟪트리거⟫ 이고
 *   ⟪파는 비율⟫ 이 아니다 — 그 사정 자체는 형제 `halfSellEntry.ts` 가 따로 말한다.
 * ⑶ ★트리거는 ⟪그 등록이 싣는 그 칸⟫ 이다★ `profit_pct >= strategy.half_sell_pct`
 *   (`:4825`) ⟹ 매도 시점의 값은 `진입가 × (1 + half_sell_pct/100)` 이상이고,
 *   금액 단위 계좌의 수량은 `qty = size / price`(`:1803`)라 ★총 보유 × 진입가 ≈ 사이즈★
 *   이므로 ⟪절반매도 금액 ≈ (사이즈 ÷ 2) × (1 + 절반매도 목표/100)⟫ 다 —
 *   ★진입가가 약분된다★(형제 `scheduledAutoHoldMinOrderNote` 와 같은 셈이다).
 * ⑷ ★★거부되면 ⟪익절이 영영 안 나간다⟫ — 형제 둘보다 사납다★★ 거절을 받은 그 자리는
 *   `half_sold` 를 ⟪True 로 만들지 못하고⟫ `return False` 한다(`:3330`~`:3337`).
 *   그런데 부르는 쪽은 ★`_half_sell_qty_zero` 가 True 인 ⟪수량 0⟫ 갈래 하나만★ 아래로
 *   통과시키고(`:4828`~`:4834`) 거절은 그대로 `return` 한다 ⇒ ⟪3) 청산(TP/트레일링)⟫
 *   블록(`:4836`~)에 ★닿지 못한다★. ★폰은 익절 칸이 따로지만 그래도 막힌다★ —
 *   게이트는 `profit_pct >= half_sell_pct` 하나라 ⟪절반매도 목표선 위의 모든 값⟫ 에서
 *   이 갈래로 들어갔다 나오므로, 익절 칸을 몇 %로 두었든 ★그 선 위에서는 평가조차
 *   되지 않는다★(PC 는 두 칸이 같은 수라 「목표선부터」 로 적는다 — 폰은 다르다).
 * ⑸ ★손절·보유선은 ⟪그대로 나간다⟫ — 그렇게 적지 않는다(§178)★ 그 둘은
 *   `change_pct` 가 ⟪음수⟫ 일 때만 걸리는데(`:804`~`:809`) 그 회에는 `profit_pct` 가
 *   트리거 미만이라 이 갈래가 아예 안 돈다. 그래서 문장은 ⟪익절·트레일링⟫ 까지만
 *   말한다 — 트레일링은 값이 ⟪오른 채⟫ 끌려 내려올 때 걸려(`:812`~`:817`) 실제로 막힌다.
 *
 * ★막지 않는다★ 서버가 거절하는 값이 아니다 — 그 전략은 정상 등록되고 진입도 한다.
 *   ⟪적어 둔 대로 익절되지 않는 한 칸⟫ 만 말한다.
 *
 * ★모르면 침묵한다(§178)★
 *   · 금액 단위(`krw`·`usdt`)이고 ★단위가 문턱의 통화와 같아야★ 센다 — 형제와 같은 규율이다.
 *     ‹수량›(국내 파생) 계좌의 그 실패는 ⟪0계약⟫ 이라 형제 `halfSellQtyFloor` 몫이다.
 *   · ★절반익절이 실리지 않는 회는 0픽셀★ 토글 꺼짐 · 자동보유선을 켠 회(엔진이 정규
 *     청산을 통째로 건너뛰어 이 갈래가 안 돈다 · `engine:4819`) · 칸이 서버 범위
 *     (0.1~100) 밖 ⟹ 부르는 쪽이 이미 걸러 `null` 을 넘긴다.
 *   · ★차수 물타기가 도는 회는 침묵한다★ 물타기는 보유를 ⟪늘린다⟫(`engine:3185`
 *     `prev_qty + qty`) — 절반도 그만큼 커지므로 「거부된다」 고 적을 수 없다.
 *     분할매수는 ⟪침묵하지 않는다⟫ — 조각들의 합이 사이즈라 보유가 늘지 않는다.
 * @returns 그 한 가지일 때만 고객이 읽을 한 줄, 그 밖에는 `null`(0픽셀)
 */
export function scheduledHalfSellMinOrderNote(
  sizeType: string,
  raw: string,
  assetClass?: string | null,
  halfSellPctSent?: number | null,
  dcaAdds?: boolean,
): string | null {
  const rule = MIN_ORDER_AMOUNT[String(assetClass ?? '').trim().toLowerCase()];
  if (!rule || rule.sizeType !== sizeType) return null;
  const v = Number(raw);
  // 빈칸·글자·0 이하는 ★사는 쪽 앞문이 이미 말한다★ — 같은 회에 두 마디를 하지 않는다.
  if (!Number.isFinite(v) || v <= 0) return null;
  // 보유가 늘 수 있는 회 — 절반이 커질 수 있어 「거부된다」 고 적을 수 없다(§178).
  if (dcaAdds) return null;
  // 절반익절이 안 실리는 회(토글 꺼짐·자동보유선·칸이 서버 범위 밖)는 할 말이 0줄이다.
  const hsp = Number(halfSellPctSent);
  if (halfSellPctSent == null || !Number.isFinite(hsp) || hsp <= 0) return null;
  // ★트리거 시점이 ⟪가장 작은⟫ 회다★ 값이 더 오르면 금액도 커지므로, 여기서 넘으면 할 말이 없다.
  const amt = (v / 2) * (1 + hsp / 100);
  if (amt >= rule.min) return null;
  const n = (x: number) => x.toLocaleString(undefined, { maximumFractionDigits: 8 });
  // ★그 매도가 문턱을 넘는 데 필요한 상승률★ 절반매도 금액은 값에 ⟪비례⟫ 한다 —
  //   (사이즈 ÷ 2) × (청산가 ÷ 진입가) ≥ 문턱 ⟹ 청산가 ≥ 진입가 × (2 × 문턱 ÷ 사이즈).
  //   위 게이트가 `amt < rule.min` 이므로 이 수는 ★언제나 트리거보다 크다★.
  const rise = (2 * rule.min / v - 1) * 100;
  // ★사이즈 — 트리거에서 문턱을 넘는 수★ 고객이 적는 자리수로 ★올림★ 한다(내림하면
  //   「이 수 이상으로 올리세요」 가 거짓이 된다 · 형제와 같은 규율이다).
  const needSize = Math.ceil((2 * rule.min) / (1 + hsp / 100) / rule.roundUp) * rule.roundUp;
  // ★고치는 법은 ⟪이 화면에 있는 것⟫ 만 적는다★ 폰에는 보유수량 칸이 0개다 — 토글을
  //   끄면 `half_sell_pct: null` 이 실려 이 갈래가 아예 안 돌고(`engine:4823` 의 `if`)
  //   3) 청산 블록이 그대로 돈다. 그 말은 형제 `halfSellEntry` 가 쓰는 그 말이다.
  return `절반익절은 절반매도 목표 +${n(hsp)}% 에서 ★보유의 절반★ 을 파는데, 그 금액이 진입가 기준 ${n(amt)}${rule.unit} 이라 거래소 최소 주문금액 ${n(rule.min)}${rule.unit} 에 못 미칩니다 — 값이 ${rise.toLocaleString(undefined, { maximumFractionDigits: 1 })}% 이상 오른 뒤가 아니면 그 매도가 거부되고, 거부된 회에는 익절·트레일링이 평가조차 되지 않아 ★그 선 위에서는 이익 실현이 안 됩니다★. 절반 익절 토글을 끄거나(끄면 목표가에서 전량이 나갑니다) 사이즈를 ${n(needSize)}${rule.unit} 이상으로 올리세요`;
}

/**
 * 자산군별 ⟪거래소 최소 주문금액⟫ — 백엔드 `paper_trading_service.MARKETS` 의
 * `min_order_amount` 를 ★그대로★ 옮긴 수다(지어낸 수 0개).
 *
 * ★문턱이 0 인 자산군은 ⟪여기 없다⟫★ `stock`(국내주식 — 규정 없음)·`us_stock`
 * (해외주식 — 0)·국내 파생(단위가 ⟪계약 수⟫ 라 이 문이 안 본다)은 키가 없어 그대로
 * 통과한다. 백엔드가 그 수를 넣는 날 ⟪여기도 넣어야 한다⟫.
 */
const MIN_ORDER_AMOUNT: Record<string, { sizeType: string; min: number; unit: string; roundUp: number }> = {
  // 업비트 원화마켓 5,000원 (`MARKETS['crypto'].min_order_amount`)
  // `roundUp` 은 ⟪고치는 법에 적을 사이즈를 올림할 자리⟫ 다 — 고객이 그 칸에 실제로
  //   적는 자리수여야 한다(원은 100원 · USDT 는 1). 문턱이 아니라 ★표기★ 의 수다.
  crypto: { sizeType: 'krw', min: 5000, unit: '원', roundUp: 100 },
  // 바이낸스 현물 10 USDT (`MARKETS['spot']`)
  spot: { sizeType: 'usdt', min: 10, unit: 'USDT', roundUp: 1 },
  // 바이낸스 선물 5 USDT (`MARKETS['futures']`) — 레버리지는 ⟪증거금⟫ 을 줄이지
  //   ⟪명목금액⟫ 을 줄이지 않는다(`_calc_qty` 에 배수가 0건 · `engine:1803`).
  futures: { sizeType: 'usdt', min: 5, unit: 'USDT', roundUp: 1 },
};

/**
 * ‹가격이상› 으로 걸어 둔 전략이 ★영영 0주로 지나가는 것★ 을 등록 자리에서 막는다.
 *
 * ★왜 폰에도 필요한가(2026-10-03 · 조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊅)★ PC 는 같은 날 이 문을
 * 달았는데(`lib/scheduledEntry.scheduledEntryAmountZeroQtyError` · `5ba548f39`)
 * 폰 「예약 매매 등록」 도 ‹가격이상›(`app/scheduled-new.tsx` 의 `ENTRY_TYPES`)과
 * 금액 사이즈(`entrySizeType` 의 `krw`·`usdt`)를 그대로 받으므로 ★같은 0주 전략이
 * 폰에서는 아직 등록되고 있었다★. 그래서 PC 짝을 한 글자도 다르지 않게 옮긴다.
 *
 * ★★이 한 가지는 등록하는 순간 이미 증명된다(§178 — 추측 0건)★★
 *   ⑴ ‹가격이상› 의 발화 조건은 `current_price >= entry_value` 다
 *     (`engine/scheduled_strategy_engine.py:401`) — ★체결가는 진입 가격 이상★ 이다.
 *   ⑵ 금액 단위(`krw`·`usdt`)의 수량은 `qty = size_value / current_price` 다(`:1787`).
 *   ⑶ 주식류·국내 파생은 그 뒤 `int(qty)` 로 내린다
 *     (`_STOCK_LIKE` · `:1812`) — 1 미만은 ★0★ 이다.
 *   ⑴·⑵ 로 `qty <= size_value / entry_value` 이므로, ★사이즈 < 진입 가격★ 이면
 *   `qty < 1` 이고 ⑶ 이 그것을 0 으로 내린다. 즉 ★어떤 가격에 발화해도 주문은 0건★ 이다.
 *
 * ★증명되는 쪽만 막는다★ ‹가격이하›(`price_below`)는 체결가가 진입 가격 ★이하★ 라
 * 막지 않는다 · RSI·MA·`market` 은 발화 가격을 등록 시점에 알 수 없어 막지 않는다 ·
 * 코인·글로벌은 `int()` 가 없어 막지 않는다.
 *
 * ★★분할매수가 그 1 미만을 «만든다»(2026-10-03 · 조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊉)★★
 * `split_buy_count > 1` 이면 진입은 `_split_buy_tranche` 하나로만 가고(`engine:4479`)
 * 그 함수가 ★사이즈를 횟수로 나눈다★(`:3495`) — 그러므로 ⑴~⑶ 의 셈은
 * ★`사이즈 ÷ 횟수`★ 에 걸린다. ⟨국내주식 ‹가격이상 70,000› × ‹원 200,000› ×
 * ‹분할 5회›⟩ 는 조각마다 `0.57` → `int` → ★0★ 인데 종전 이 문은 `200,000 >= 70,000`
 * 이라 ★그대로 통과시켰다★. ★폰 「예약 매매 등록」 의 분할 매수 기본값은 「3」 이다★
 * (`app/scheduled-new.tsx`) — 토글만 켜도 나눠진다.
 *
 * @param amountUnitLabel 화면이 이미 그 칸 옆에 찍고 있는 금액 단위 글자
 *                        (폰은 `sizeUnitText(entrySizeType, assetClass)` 의 답 —
 *                        새 낱말을 만들지 않는다).
 */
export function scheduledEntryAmountZeroQtyError(
  sizeType: string,
  entrySize: string,
  entryType: string,
  entryValue: string,
  assetClass?: string | null,
  amountUnitLabel?: string | null,
  splitBuyCount?: number | string | null,
): string | null {
  if (sizeType !== 'krw' && sizeType !== 'usdt') return null;
  if (entryType !== 'price_above') return null;
  if (!STOCK_LIKE_ASSET_CLASSES.has(String(assetClass ?? '').toLowerCase())) return null;
  const amount = Number(entrySize);
  const trigger = Number(entryValue);
  // 빈칸·글자·0 이하는 ★형제 두 문이 이미 말한다★ — 같은 회에 두 마디를 하지 않는다.
  if (!Number.isFinite(amount) || amount <= 0) return null;
  if (!Number.isFinite(trigger) || trigger <= 0) return null;
  // ★분할매수 회는 엔진이 사이즈를 횟수로 나눈다★ `tranche_size = entry_size_value / count`
  //   (`engine:3495`) — 나머지를 마지막 조각에 몰아주는 줄은 0줄이다. 그러므로 참 문턱은
  //   `사이즈 ÷ 횟수 < 진입 가격` 이다. ★못 읽은 횟수·1 이하는 1 로 본다★ 지어낸 횟수로
  //   막지 않는다(§178) — 화면이 보내는 값도 1 이상 20 이하로 다듬어진 뒤 서버로 간다.
  const rawCount = Number(splitBuyCount ?? 1);
  const count = Number.isFinite(rawCount) && rawCount >= 1 ? Math.floor(rawCount) : 1;
  const per = amount / count;
  if (per >= trigger) return null;
  const unit = scheduledQtyUnit(assetClass);
  const label = String(amountUnitLabel ?? '').trim();
  const n = (v: number) => v.toLocaleString(undefined, { maximumFractionDigits: 8 });
  if (count > 1) {
    return (
      `사이즈는 분할매수 횟수 × 진입 가격보다 커야 합니다 — ${n(trigger)}${label} 이상에서 체결되는데 ` +
      `${n(amount)}${label} ÷ ${count}회 = 한 조각 ${n(per)}${label} 이면 수량이 1${unit} 미만이 되어 ` +
      `0${unit}${zeroQtyJosa(unit)} 내려가 조건에 닿아도 한 조각도 진입하지 않습니다`
    );
  }
  return (
    `사이즈는 진입 가격보다 커야 합니다 — ${n(trigger)}${label} 이상에서 체결되므로 ` +
    `${n(amount)}${label} 이면 수량이 1${unit} 미만이 되어 ` +
    `0${unit}${zeroQtyJosa(unit)} 내려가 조건에 닿아도 진입하지 않습니다`
  );
}

/**
 * 「0주로」·「0계약으로」 — 받침을 보고 조사를 고른다(한글 음절은
 * `(코드 - 0xAC00) % 28 === 0` 일 때 받침이 없다). 서버 짝(`_shares_floor_note`)과
 * ★같은 셈★ 이다. PC 짝(`lib/scheduledEntry.ts`)과 ★같은 세 줄★ 이다.
 *
 * ★형제 `scheduledEntrySizeError` 안의 같은 두 줄을 이것으로 바꾸지 않았다★ 그 함수의
 * 본문은 PC 사본과 ★한 글자도 달라서는 안 되고★ PC 쪽도 그 두 줄을 인라인으로 두고
 * 있다 — 한쪽만 helper 로 빼면 `check_qty_text_parity.py` 가 갈라졌다고 센다.
 */
function zeroQtyJosa(unit: string): string {
  const code = unit.charCodeAt(unit.length - 1);
  return code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 ? '으로' : '로';
}
