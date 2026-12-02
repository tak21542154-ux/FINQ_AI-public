/**
 * balanceSummaryView.ts — 「잔고」·「수익현황」 요약 칸이 ★모르는 것을 수로 적지 않는다★
 * 는 계약(§178).
 *
 * ★왜 한 벌인가★ 판정과 글자·색을 같은 함수에서 낸다. 갈라지면 화면이 또 거짓을 말한다
 * (형제 한 벌 `multiOrderbookQuote.ts`·`statusBarView.ts` 와 같은 꼴).
 *
 * ★고친 것 — ⟪잰 적 없는 0⟫ 을 「평가손익 +0원 · 수익률 +0.00%」 라고 단정했다★
 *  ⑴ `Portfolio.tsx` 는 `liveBalance: BridgeHolding[] | null` 을 `?? []` 로 받아
 *    ★⟪아직 못 받았다⟫(null) 와 ⟪받았고 보유가 없다⟫([]) 를 같은 것으로★ 만들었다.
 *    브릿지가 안 떠 있거나(`catch`) 본문이 `{"ok":false}` 이거나 `holdings` 칸이 없으면
 *    `liveBalance` 는 ★null 로 남는다★ — 그 회에도 요약 줄이 `0` 을 그렸다.
 *  ⑵ 그 `0` 이 `0 >= 0` 로 ★상승 빨강(`#FF231F`)★ 에 떨어져, 잰 적도 없는 것을
 *    「손익 없음」 이라고 ★색까지 붙여★ 단정했다.
 *  ⑶ ★같은 화면이 스스로와 어긋났다★ 바로 아래 표는 「보유 종목이 없습니다 / 매수가
 *    체결되면 … 표시됩니다」 로 ⟪비었다⟫ 고 적고, 「수익현황」 의 ⟪예수금⟫ 칸은
 *    `bridgeDeposit != null ? … : "-"` 로 ★이미 정직했다★ — 한 줄 안에서 한 칸은
 *    모른다고 적고 두 칸은 `0` 을 적었다.
 *
 * ★⟪잰 0⟫ 은 삼키지 않는다★ 브릿지가 ⟪보유 0종목⟫ 이라고 답한 회의 평가손익은
 * ★참으로 0원★ 이다 — 종전 그대로 `+0원` 으로 적는다.
 *
 * ★⑶ 의 ⟪남은 자리⟫ 는 닫혔다(2026-10-15)★ 그 표 셋(「잔고」·「체결」·「미체결」)은 이제
 * `bridgeTableState` 한 벌로 ⟪못 받은 회⟫ 와 ⟪받았고 0건인 회⟫ 를 다른 글자로 적는다 —
 * 종전 글자는 ⟪0건인 회⟫ 에 그대로 남아 있다(그 파일 머리말이 사유다).
 *
 * ★수익률만 따로 가린다★ 보유가 0종목이면 ⟪매수원가⟫ 가 0이라 ★비율이 서지 않는다★ —
 * 그 회에 `+0.00%` 는 ⟪0% 수익⟫ 이라는 ★없는 주장⟫ 이다. 평가손익은 적고 수익률은
 * 가린다(종전에는 `totalCost > 0 ? … : 0` 이 그 자리에 `0` 을 꽂았다).
 */

/** 모르는 값 자리에 적는 글자 — 형제 한 벌들과 같다. */
export const BALANCE_UNKNOWN_TEXT = "—";

/** 왜 비어 있는지 — ⟪잔고를 아직 못 받은⟫ 회. */
export const BALANCE_UNMEASURED_NOTE =
  "키움 OCX 브리지(고객 PC)에서 잔고를 아직 받지 못했습니다 — 받기 전까지 값을 적지 않습니다.";

/** 왜 비어 있는지 — ⟪받았으나 비율이 서지 않는⟫ 회(보유 0종목 → 매수원가 0). */
export const BALANCE_RATE_NO_BASIS_NOTE =
  "보유 종목이 없어 수익률을 낼 기준(매수원가)이 없습니다 — 값을 적지 않습니다.";

/** 화면이 이미 쓰는 색. 새 색을 짓지 않는다(`Portfolio.tsx` 의 세 벌 그대로). */
export const UP_CLASS = "text-[#FF231F]";
export const DOWN_CLASS = "text-[#007AFF]";
/** 값이 없을 때 쓰는 중립색 — ⟪상승 빨강⟫ 으로 떨어지지 않게 한다. */
export const NEUTRAL_CLASS = "text-[#9999bb]";

/** 브릿지 `/balance` 의 `holdings` 한 줄(화면의 `BridgeHolding` 과 같은 칸). */
export interface BalanceHolding {
  qty: number;
  avg_price: number;
  current_price: number;
  profit?: number;
  profit_rate?: number;
}

export interface BalanceSummaryView {
  /** 평가손익을 수로 적어도 되는가. */
  profitKnown: boolean;
  /** 수익률을 수로 적어도 되는가(보유 0종목이면 거짓 — 기준이 없다). */
  rateKnown: boolean;
  /** 보유종목 수를 적어도 되는가. */
  countKnown: boolean;
  profitText: string;
  profitClass: string;
  rateText: string;
  rateClass: string;
  countText: string;
  countClass: string;
  /** 모르는 칸이 있는 회에만 사유를 쥔다 — 없으면 `''`. */
  title: string;
}

function measured(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

function fmtKrw(n: number): string {
  return n.toLocaleString("ko-KR");
}

/**
 * 한 줄의 평가손익. 브릿지가 준 `profit` 을 먼저 믿고, 없으면
 * `(현재가 - 평균가) × 수량` 으로 센다 — ★셋 중 하나라도 수가 아니면 통째로 모른다★
 * (종전에는 `NaN` 이 합계로 번져 `NaN원` 이 될 수 있었다).
 */
function holdingProfit(h: BalanceHolding): number | null {
  if (measured(h.profit)) return h.profit;
  if (!measured(h.current_price) || !measured(h.avg_price) || !measured(h.qty)) return null;
  return (h.current_price - h.avg_price) * h.qty;
}

function holdingCost(h: BalanceHolding): number | null {
  if (!measured(h.avg_price) || !measured(h.qty)) return null;
  return h.avg_price * h.qty;
}

const UNMEASURED: BalanceSummaryView = {
  profitKnown: false,
  rateKnown: false,
  countKnown: false,
  profitText: BALANCE_UNKNOWN_TEXT,
  profitClass: NEUTRAL_CLASS,
  rateText: BALANCE_UNKNOWN_TEXT,
  rateClass: NEUTRAL_CLASS,
  countText: BALANCE_UNKNOWN_TEXT,
  countClass: NEUTRAL_CLASS,
  title: BALANCE_UNMEASURED_NOTE,
};

/**
 * 「잔고」 요약 줄과 「수익현황」 타일 둘이 함께 읽는 한 벌.
 *
 * @param holdings `null`·`undefined` = ★아직 못 받았다★(수를 0글자 적는다) ·
 *                 `[]` = ★받았고 보유가 없다★(평가손익 `+0원` · 수익률은 기준이 없어 `—`) ·
 *                 한 줄 이상 = 받은 그대로 센다.
 */
export function balanceSummaryView(
  holdings: BalanceHolding[] | null | undefined,
): BalanceSummaryView {
  if (!Array.isArray(holdings)) return UNMEASURED;

  let profit = 0;
  let cost = 0;
  for (const h of holdings) {
    const p = holdingProfit(h);
    const c = holdingCost(h);
    // 한 줄이라도 못 센 회는 ★합계를 적지 않는다★ — 일부만 더한 수를 총액이라
    // 부르면 그것도 거짓이다.
    if (p === null || c === null) return UNMEASURED;
    profit += p;
    cost += c;
  }

  const up = profit >= 0;
  const profitClass = up ? UP_CLASS : DOWN_CLASS;
  const profitText = `${up ? "+" : ""}${fmtKrw(Math.round(profit))}원`;
  const countText = `${holdings.length}종목`;

  if (cost <= 0) {
    // 보유 0종목(또는 원가 0) — ⟪평가손익 0원⟫ 은 참이고 ⟪수익률⟫ 은 기준이 없다.
    return {
      profitKnown: true,
      rateKnown: false,
      countKnown: true,
      profitText,
      profitClass,
      rateText: BALANCE_UNKNOWN_TEXT,
      rateClass: NEUTRAL_CLASS,
      countText,
      countClass: UP_CLASS,
      title: BALANCE_RATE_NO_BASIS_NOTE,
    };
  }

  const rate = (profit / cost) * 100;
  return {
    profitKnown: true,
    rateKnown: true,
    countKnown: true,
    profitText,
    profitClass,
    rateText: `${rate >= 0 ? "+" : ""}${rate.toFixed(2)}%`,
    rateClass: rate >= 0 ? UP_CLASS : DOWN_CLASS,
    countText,
    countClass: UP_CLASS,
    title: "",
  };
}
