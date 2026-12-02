/**
 * ★폰 「예약매매 등록」 이 «이 계좌 매수가능 금액으로는 이 전략이 다 안 들어간다» 를
 *   등록 전에 말한다 (2026-10-16 · 조각 `ᵈʳᵛ-ˢᵗʳᶜᵃˢʰᵖʰⁿ`)★
 *
 * ── 왜 생겼나 (실측 — 추측 0건, 소스로 셌다) ───────────────────────────────
 * ⑴ ★엔진은 돈이 있는지 ⟪한 번도⟫ 보지 않는다★ PC 짝(`alpha-desktop/src/lib/
 *    strategyDepositNote.ts`)이 그 셈을 적어 두었다 —
 *    `scheduled_strategy_engine.py` 에 `예수금`·`주문가능금액`·`deposit` grep ⇒ 0건.
 *    엔진이 매수 전에 거는 것은 라이선스 한도뿐이라, 돈이 모자란 사실은
 *    ⟪증권사가 거절한 뒤⟫ 카드의 점검 한 줄에서야 읽힌다.
 * ⑵ ★폰 등록 폼은 0글자였다★ `app/scheduled-new.tsx` 에 `deposit`·`balance` grep ⇒
 *    0건(2026-10-16). 그 폼은 「3차까지 다 채우면 최대 …원이 들어갑니다」
 *    (`dcaPlan.dcaPlanNote`)를 **적기만** 하고 계좌에 그 돈이 있는지 견주지 않았다.
 *    PC 는 2026-10-16(`3eea2d9b4`)에 같은 줄을 세웠고 폰은 그대로 비어 있었다.
 * ⑶ ★같은 앱의 ⟪수동 주문⟫ 은 이미 말한다★ 폰 「주문」 매수 탭이
 *    `buyableCash.buyableState` 로 「매수가능 1,234,567원」을 적고
 *    `orderConfirmCapacity` 가 확인창에서 「주문가능금액 부족」을 말한다 ⇒
 *    ⟪한 앱 안에서⟫ 수동 주문은 견주고 전략 등록은 안 견줬다. 이 줄이 그 어긋남을 메운다.
 *
 * ── PC 와 ⟪문장⟫ 이 갈리는 자리와 그 사유 (★`toBe` 로 맞대지 마라★) ────────
 * PC 가 보는 수는 ⟪고객 PC 에서 도는 키움 OCX 브리지⟫ 의 `deposit` 이라 그 문장이
 * 「브리지」·「예수금」을 말하고, 침묵 게이트도 `depositFieldTrust`·`bridgeAccountNo` 다.
 * ★폰에는 브리지가 0곳이다★ — 폰이 보는 수는
 * `GET /api/instances/{id}/stock-balance`(`instances.py:913`, READ-ONLY)가 내는
 * ⟪가동 중 런타임 broker⟫ 의 `available_cash` 다. 그래서 낱말은 폰 「주문」 탭이
 * 종전부터 쓰는 한 벌(`buyableCash` 의 `budgetWord`·`cashText`)을 그대로 쓴다 —
 * 한 앱이 같은 수를 두 이름으로 부르지 않는다.
 *
 * ── §178 — 모르면 침묵한다 ────────────────────────────────────────────────
 * 아래 중 하나라도 걸리면 ★0픽셀★ 이다. 「돈이 넉넉하다」로 바꿔 적지 않는다.
 *   · 아직 조회한 적이 없다 · 조회가 도는 중이다 · 조회가 실패했다
 *     (`BuyableState.kind !== 'have'` — 그 판정을 이 파일이 다시 짓지 않는다)
 *   · 서버가 금액을 못 냈다(중지된 계좌 `not_running` · 코인 계좌
 *     `use_crypto_balance` · `unreadable_balance`) — 같은 `kind` 게이트가 받는다
 *   · ★그 숫자의 칸 이름을 확인하지 못했다★(`fieldNote !== null`) — 옛 키움 브리지는
 *     그 자리에 ⟪계좌 총액⟫(현금+주식평가)을 싣는다. 그 수로 「모자랍니다」를 적으면
 *     ⟪없는 문제⟫ 를 만드는 것이다. ★이 게이트는 「주문」 탭이 같은 수를 「매수가능」
 *     이라 ⟪부를 수 있는가⟫ 와 한 벌이다★ — 그쪽이 이름을 단정하지 못하는 회에
 *     이쪽만 단정하면 한 앱이 제 안에서 어긋난다.
 *   · 국내주식 계좌가 아니다(이 현금은 국내주식 broker 의 원화다 — 환율을 지어내지 않는다)
 *   · 1회 투입이 **금액**이 아니다(계약 수·잔고 비율) · 1차 투입금이 0 이하다
 *   · 하락 트리거가 0 이라 엔진이 2차 이후를 평가조차 하지 않는다 ⇒ 1차만 센다
 *     (`dcaPlan.dcaPlanNote`·`dcaCapOverrunNote` 와 ★같은 게이트★)
 *   · 넘치지 않는다
 *
 * ★모의투자 계좌에도 말한다★ 라이선스 한도 줄(`strategyOrderLimitNote`)은 실계좌에만
 *   서지만(그 한도는 실자금에만 걸린다) ⟪돈이 모자라 체결이 안 되는 일⟫ 은 모의계좌에서도
 *   그대로 일어난다(`engine/paper_account.py` 의 `available_cash`). 모의라는 사실은
 *   바로 위 「매수가능」 줄이 종전부터 밝힌다 — 여기서 되풀이하지 않는다.
 *
 * ★수수료를 셈에 넣지 않는다★ 견주는 것은 ⟪매입금액⟫ 뿐이다. 수수료까지 더하면 실제로는
 *   **더 일찍** 모자랄 수 있는데, 그 방향은 ⟪말을 덜 하는 쪽⟫ 이라 거짓 경고가 되지 않는다.
 *
 * ★막지 않는다★ 등록을 가로막지 않고 저장되는 값도 0글자 바뀌지 않는다 — 조회 ⟪시점⟫ 의
 *   값이고 차수는 며칠에 걸쳐 나갈 수 있어(그 사이 입금·매도가 들어온다) 이 줄로 등록을
 *   막으면 낼 수 있는 고객이 못 낸다. 판정은 증권사가 한다 — 폰 「주문」 탭이 세운
 *   그 규칙 그대로다(`buyableCash` 머리말 「막지 않는다 — 보여주기만 한다」).
 *
 * ★셈을 두 벌로 만들지 않았다★ 총액은 `dcaPlan.dcaPlannedTotal` · 들어가는 차수는
 *   `dcaPlan.dcaTiersUnderCap` 이다(상한 자리에 ⟪매수가능 금액⟫ 을 넣는다). 그 둘은
 *   PC `dcaPreview` 와 같은 식·같은 클램프라 두 기기가 다른 수를 말하지 않는다.
 */

import type { BuyableState } from './buyableCash';
import { krwText } from './buyableCash';
import { dcaAmountKnown, dcaPlannedTotal, dcaTiersUnderCap } from './dcaPlan';
import { CAPACITY_BUY_REJECT } from './orderConfirmCapacity';

export interface StrategyCashInput {
  /** 'krw' | 'usdt' | 'shares' | 'percent_balance' — 폼의 `entrySizeType`. */
  entrySizeType?: string | null;
  /** 1차 투입금(=폼의 ‹진입 사이즈›). */
  entrySizeValue?: number | null;
  /** 최대 차수(`dca_max_tiers`). 물타기를 끈 회는 1 이다. */
  tiers?: number | null;
  /** 차수 배수(`dca_multiplier`). */
  multiplier?: number | null;
  /** 다음 차수 트리거 하락%(`dca_drop_pct`). 0 이면 엔진이 2차를 안 산다. */
  dropPct?: number | null;
  /** 이 전략이 붙는 계좌의 자산군. 국내주식(`stock`)만 이 현금의 몫이다. */
  assetClass?: string | null;
  /**
   * 이 전략이 붙는 ★그 계좌★ broker 가 말한 매수가능 금액 —
   * `buyableCash.buyableState()` 의 결과를 **그대로** 넘긴다.
   *
   * ★계좌가 어긋날 자리가 없다★ PC 짝은 브리지가 로그인한 계좌와 전략이 붙는 계좌를
   * 계좌번호로 맞춰 봐야 했지만(브리지는 한 번에 한 계좌만 본다), 이 라우트는
   * ⟪인스턴스 단위⟫ 다 — 폼이 등록할 그 `instanceId` 로 물은 수이면 같은 계좌다.
   * (그래서 ⟪계좌를 바꾸면 다시 묻는⟫ 배선이 이 줄의 전제다.)
   */
  cash?: BuyableState | null;
}

export interface StrategyCashShortfall {
  /** 실제로 들어갈 회차 수(하락 트리거가 0 인 회는 1). */
  tiers: number;
  /** 매수가능 금액 안에서 끝나는 차수(0 = 1차부터 넘는다). */
  fitTiers: number;
  /** 1차 매입금액(원). */
  firstAmount: number;
  /** 그 회차를 다 채웠을 때의 매입금액 합(원). */
  total: number;
  /** 견준 매수가능 금액(원). */
  cash: number;
  /** 그 금액을 화면이 부르는 이름(「매수가능」) — 문장과 위 줄이 갈리지 않게 함께 쥔다. */
  budgetWord: string;
  /** 그 금액의 표기(`buyableCash.krwText`) — 위 줄과 ★같은 글자★ 다. */
  cashText: string;
}

/**
 * 매수가능 금액으로 이 전략의 차수를 다 채울 수 있는가 — 못 채우면 그 수, 채우면 `null`.
 *
 * ★누계로 견준다★ 차수마다 주문이 따로 나가지만 ⟪쓴 돈은 돌아오지 않는다⟫ —
 * 1차가 나간 뒤 현금은 그만큼 줄어 있으므로 2차는 남은 돈과 견뤄야 한다.
 * (라이선스 ⟪종목당⟫ 한도가 주문 단위로 견주는 것과 다른 자리다 — 그쪽은 한도가
 * 주문마다 다시 서고 이쪽은 ⟪같은 지갑⟫ 이다. PC 짝과 같은 규율이다.)
 */
export function strategyCashShortfall(input: StrategyCashInput): StrategyCashShortfall | null {
  const cash = input.cash;
  // 재 본 적이 없거나·도는 중이거나·실패했거나·서버가 금액을 못 낸 회 — 전부 침묵이다.
  if (!cash || cash.kind !== 'have') return null;
  // 칸 이름을 확인하지 못한 숫자로는 아무 말도 하지 않는다(옛 브리지 = 계좌 총액).
  if (cash.fieldNote !== null) return null;
  if (!Number.isFinite(cash.cash) || cash.cash < 0) return null;

  // 이 현금은 국내주식 broker 의 원화다 — 달러 계좌·코인 계좌에 갖다 대지 않는다.
  if ((input.assetClass || '').toLowerCase() !== 'stock') return null;
  if (!dcaAmountKnown(input.entrySizeType)) return null;
  if ((input.entrySizeType || '').toLowerCase() !== 'krw') return null;

  const perTier = Number(input.entrySizeValue) || 0;
  if (perTier <= 0) return null;

  const requestedTiers = Math.max(1, Math.min(10, Math.round(Number(input.tiers) || 1)));
  // ★들어가지 않을 돈으로 경고를 만들지 않는다★ 하락 트리거가 0 이면 엔진은 2차
  // 이후를 평가조차 하지 않으므로 실행되는 회차는 1차뿐이다(`dcaPlanNote` 와 같은
  // 게이트). 모르면(구버전 서버 응답) 종전 판단을 바꾸지 않는다.
  const dcaOff =
    requestedTiers > 1 &&
    input.dropPct !== undefined &&
    input.dropPct !== null &&
    !(Number(input.dropPct) > 0);
  const tiers = dcaOff ? 1 : requestedTiers;
  const mult = Math.max(1, Number(input.multiplier) || 1);
  const total = dcaPlannedTotal({ perTierAmount: perTier, multiplier: mult, tiers });
  if (total <= 0) return null;
  // 부동소수 오차로 ⟪딱 맞는⟫ 회를 모자란다고 하지 않는다(상한 쪽과 같은 여유).
  if (total <= cash.cash * (1 + 1e-9)) return null;

  const fitTiers = dcaTiersUnderCap(perTier, mult, tiers, cash.cash);
  return {
    tiers,
    fitTiers,
    firstAmount: perTier,
    total,
    cash: cash.cash,
    budgetWord: cash.budgetWord,
    cashText: cash.cashText,
  };
}

/** 모자라면 한 줄, 아니면 `null`(= 화면에 아무 말도 하지 않는다). */
export function strategyCashNote(input: StrategyCashInput): string | null {
  const s = strategyCashShortfall(input);
  if (s === null) return null;

  if (s.fitTiers === 0) {
    return (
      `⚠️ 1차 투입 금액 ${krwText(s.firstAmount)}이 이 계좌에서 읽은 ${s.budgetWord} 금액 ` +
      `${s.cashText}을 넘습니다 — ${CAPACITY_BUY_REJECT} 1차부터 한 주도 들어가지 않습니다. ` +
      `입금하거나 1회 투입금을 줄여주세요.`
    );
  }
  return (
    `⚠️ ${s.tiers}개 회차를 다 채우면 ${krwText(s.total)}이 필요한데 이 계좌에서 읽은 ` +
    `${s.budgetWord} 금액은 ${s.cashText}입니다 — 그 사이 입금·매도가 없으면 ` +
    `${s.fitTiers}차까지만 들어가고 나머지 회차는 ${CAPACITY_BUY_REJECT} ` +
    `입금하거나 회차·배수를 줄여주세요.`
  );
}
