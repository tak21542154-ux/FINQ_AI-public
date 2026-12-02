// 폰 「예약 매매 등록」 — **절반 익절을 켠 채 ‹수량 1주›로 등록하면 절반매도는 영영
// 나가지 않는다**. 그 한 가지를 [등록] 누르기 전에 같은 화면에서 말한다 (2026-10-09)
//
// ★★§178 — 아래는 전부 소스다(추측 0건). 등록하는 순간 이미 증명되는 한 가지만 적는다★★
//  ⑴ ‹수량›(`entry_size_type: 'shares'`) 의 주문 수량은 칸의 값 그대로다 —
//     `qty = size_value` (`app/engine/scheduled_strategy_engine.py:1805`) ·
//     주식류·국내 파생은 그 뒤 `int(qty)` 로 내려간다(`_STOCK_LIKE` · `:1827`).
//     ⟹ 칸에 `1`~`1.9` 를 적으면 진입 수량은 ★정확히 1★ 이다
//     (1 미만은 앞문 `scheduledEntrySizeError` 가 이미 막는다).
//  ⑵ 절반매도가 파는 수량은 ★언제나 보유의 절반★ 이고 주식류는 정수로 내려간다 —
//     `sell_qty = int(total / 2)` (`:3244`). ⟹ 보유 1주면 `int(0.5) === 0` 이다.
//  ⑶ 수량이 0 이면 엔진은 ★주문을 한 건도 내지 않고★ 점검 문장만 남긴다 —
//     「절반매도 보류 — 보유 1주의 절반이 1주에 못 미쳐 0주가 됩니다. 절반매도는
//     나가지 않지만 익절·손절은 계속 감시합니다.」(`:3273`~`:3281`) ·
//     `half_sold` 는 False 로 남아 ★다음 사이클에 똑같이 멈춘다★(`:3252` 주석).
//  ⑷ 그래도 익절·손절은 돈다 — 호출부가 이 갈래 하나만 아래로 통과시킨다
//     (`_half_sell_qty_zero` · `:4833`). ⟹ 「등록이 깨진다」고 적으면 거짓이다.
//
// ★막지 않는다★ 서버가 거절하는 값이 아니다(수량 1주 전략은 정상 등록되고 돈다) ·
//   값을 몰래 고쳐 보내지도 않는다(§178). ⟪적어 둔 대로 돌지 않는 한 칸⟫ 만 말한다.
//
// ★보유가 늘 수 있는 회는 침묵한다★ 엔진이 ⑶ 에서 「수량이 늘기 전까지」 라고 적은
//   그대로다 — 차수 물타기(`:3185` `prev_qty + qty`)·분할 매수(`:3725` 같은 꼴)는
//   보유를 ★늘린다★. 그 두 토글이 켜진 회에는 2주가 되어 절반매도가 나갈 수 있으므로
//   「영영 안 나간다」고 적을 수 없다(지어내지 않는다).
//
// ★PC 짝이 없다 — 세어 보고 적는다★ PC 폼은 절반익절을 ⟪보유수량 < 100⟫ 으로 켜고
//   트리거를 ★목표선 원값⟫ 으로 싣는 다른 꼴이다
//   (`alpha-desktop/src/components/trading/StrategyForm.tsx:646`) · 글자를 공유할 수
//   없어 `scripts/check_qty_text_parity.py` 의 쌍에 넣지 않는다(넣으면 거짓 대조다).

import { scheduledQtyUnit } from '../api/client';

/** 엔진이 수량을 정수로 내리는 자산군 — 백엔드 `_STOCK_LIKE` 와 ★같은 넷★ 이다. */
const STOCK_LIKE_ASSET_CLASSES = new Set(['stock', 'us_stock', 'kr_futures', 'kr_options']);

/** 절반매도가 1{단위} 이상을 팔 수 있는 최소 보유 — `int(total / 2) >= 1` 의 경계다. */
export const HALF_SELL_MIN_HOLD_QTY = 2;

export interface HalfSellQtyFloorInput {
  /** 절반 익절 토글(`halfSellEnabled`). 꺼져 있으면 아무 말도 하지 않는다. */
  halfSellEnabled: boolean;
  /** 사이즈 단위(`entrySizeType`) — ‹수량›(`shares`) 일 때만 수량이 칸의 값 그대로다. */
  sizeType: string | null | undefined;
  /** ‹진입 사이즈› 칸에 적힌 글자 그대로(`entrySizeValue`). */
  sizeValue: number | string | null | undefined;
  /** 인스턴스 자산군 — 정수 내림 여부와 단위 글자(`주`·`계약`·`개`)를 고른다. */
  assetClass?: string | null;
  /** 차수 물타기 토글(`dcaEnabled`) — 켜져 있으면 보유가 늘 수 있어 침묵한다. */
  dcaEnabled?: boolean;
  /** 분할 매수 토글(`splitEnabled`) — 켜져 있으면 보유가 늘 수 있어 침묵한다. */
  splitEnabled?: boolean;
}

/** 폼 문자열 → 숫자. 앞문(`scheduledEntrySizeError`)이 이미 막는 값은 여기서 침묵한다. */
function asNumber(v: number | string | null | undefined): number {
  if (typeof v === 'number') return v;
  if (v === null || v === undefined) return NaN;
  const t = String(v).trim();
  if (t === '') return NaN;
  return Number(t);
}

/** 「0주로」·「0계약으로」 — 받침을 보고 조사를 고른다(서버·앞문 짝과 같은 셈이다). */
function josa(unit: string): string {
  const code = unit.charCodeAt(unit.length - 1);
  return code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 ? '으로' : '로';
}

/**
 * 절반 익절을 켠 채 ★절반매도가 영영 0{단위} 가 되는 수량★ 으로 등록하려는가.
 *
 * @returns 그 한 가지일 때만 고객이 읽을 한 문단, 그 밖에는 `null`(0픽셀 — 어제와 같은 화면)
 */
export function halfSellQtyFloorNote(input: HalfSellQtyFloorInput): string | null {
  if (!input.halfSellEnabled) return null;
  // 보유가 늘 수 있는 회 — 「영영」 이라고 적을 수 없다(§178).
  if (input.dcaEnabled || input.splitEnabled) return null;
  // ‹수량› 단위가 아니면 진입 수량은 체결가에 달려 있어 등록 자리에서 셀 수 없다.
  if (input.sizeType !== 'shares') return null;
  const ac = String(input.assetClass ?? '').toLowerCase();
  if (!STOCK_LIKE_ASSET_CLASSES.has(ac)) return null;

  const v = asNumber(input.sizeValue);
  if (!Number.isFinite(v)) return null; // 앞문이 막는 값 — 두 말을 겹치지 않는다
  const qty = Math.floor(v);
  if (qty < 1) return null; // 앞문이 막는다(진입 자체가 0{단위})
  if (qty >= HALF_SELL_MIN_HOLD_QTY) return null;

  const unit = scheduledQtyUnit(input.assetClass);
  return (
    `수량 ${qty}${unit}${josa(unit)} 진입하면 절반 익절은 한 번도 나가지 않습니다 — ` +
    `${qty}${unit}의 절반은 0${unit}${josa(unit)} 내려갑니다. ` +
    `등록은 되고 익절·손절은 계속 감시하지만, 절반매도는 보유가 ` +
    `${HALF_SELL_MIN_HOLD_QTY}${unit} 이상으로 늘기 전까지 보류됩니다. ` +
    `진입 사이즈를 ${HALF_SELL_MIN_HOLD_QTY}${unit} 이상으로 올리거나 절반 익절 토글을 끄세요.`
  );
}
