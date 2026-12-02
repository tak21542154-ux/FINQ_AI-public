/**
 * ★폰 「전략 등록」이 «이 전략은 한도에 걸려 주문이 안 나간다» 를 등록 전에 말한다 (2026-10-08)★
 *
 * ── 왜 생겼나 (BACKLOG `ᵈʳᵛ-ˢᵗʳᵒʳᵈˡⁱᵐ` ㊂) ────────────────────────────────
 * 엔진은 실계좌 예약전략 주문을 보낼 때마다 라이선스 **종목당 주문 한도**로 막는다
 * (`app/engine/scheduled_strategy_engine.py:2278` ::
 *  `amount = qty × price` 가 `limits["per_stock"]` 을 넘으면 그 주문을 ★보내지 않고★
 *  「종목당 주문 한도 초과 (X원 > Y원)」 를 점검 한 줄에 적는다 · 같은 함수 첫 줄이
 *  `broker.is_mock` 이면 바로 통과시킨다 — 모의계좌는 면제다).
 * 그 표는 `app/middleware/order_validator.DEFAULT_LIMITS` 이고 체험판은 **종목당 50만원**.
 *
 * ★PC 는 2026-10-08 에 이 줄을 세웠는데(`2fafba60f`) 폰은 0곳이었다★
 * `grep -n "per_stock\|한도 초과" app/scheduled-new.tsx` → ★0건★. 폰은 같은 엔진·같은
 * 한도에 걸리므로, 앱으로 등록한 고객은 여전히 ⓐ 「등록되었습니다」를 듣고 ⓑ 전략이
 * 「감시중」으로 도는 것까지 보고도 ⓒ 한 주도 사지지 않았다. 그 사유를 읽는 자리는
 * 막힌 **뒤** 카드의 점검 한 줄뿐이다.
 *
 * ── 왜 화면이 아니라 여기인가 ──────────────────────────────────────────────
 * 이 앱의 규율이다(`dcaPlan`·`myLicenseOrderLimits`·`marketplaceSizePrefill`) —
 * 판정은 lib 한 벌이 쥐고 화면은 그 결과만 그린다. 문장도 PC
 * `alpha-desktop/src/lib/strategyOrderLimitNote.ts` 와 **같은 글자**다. 같은 전략을
 * PC 와 폰으로 보는 고객이 다른 설명을 받으면 상담이 갈라진다.
 * ★딱 한 곳만 다르다★ 한도를 보는 자리의 이름이다 — PC 는 창 이름 그대로
 * 「🔑 내 라이선스」, 폰은 ★설정 → 내 라이선스★ 두 걸음이다(`app/my-license.tsx`
 * 진입 경로 · `homeGradeUnknownNotice` 가 같은 길을 같은 말로 적는다).
 *
 * ── §178 — 모르면 침묵한다 ────────────────────────────────────────────────
 * 아래 중 하나라도 걸리면 ★0픽셀★ 이다. 「한도 안이라 안전하다」로 바꿔 적지 않는다.
 *   · 한도 칸이 없다(`limits.order_limits.per_stock` 은 2026-10-01 에 생긴 칸이라
 *     낡은 백엔드는 안 준다) · 수로 읽히지 않는다 · 0 이하다
 *   · 1회 투입이 **원**이 아니다 — `shares`(국내 선물·옵션은 계약 수)·`usdt`
 *     (해외주식·글로벌은 달러라 원 한도와 견줄 수 없다 · 환율을 지어내지 않는다 —
 *     `dcaPlan.dcaAmountKnown` 과 같은 규율이되 이쪽은 `usdt` 도 뺀다)
 *   · 1회 투입금이 비었거나 0 이하다(아직 고객이 안 넣었다)
 *   · 모의계좌다(엔진이 면제한다) · 모의인지 아닌지를 모른다(계좌 목록이 아직 없다)
 *
 * ★막지 않는다★ 등록을 가로막지 않고 저장되는 값도 0글자 바뀌지 않는다 — 한도를
 * 거는 것은 엔진이고, 이 줄은 그 판정을 **등록 전에 보이게** 하는 것뿐이다.
 * 「올려·상향·즉시」는 0글자다(등급 상향은 사람이 정할 몫 · `ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹`).
 */

export interface StrategyOrderLimitInput {
  /** 1차 투입금(=폼의 ‹진입 사이즈› 칸). */
  perTierAmount?: number | null;
  /** 차수 물타기 스위치. 꺼져 있으면 회차는 1 이다. */
  dcaEnabled?: boolean | null;
  /** 최대 차수(`dca_max_tiers`). */
  tiers?: number | null;
  /** 차수 배수(`dca_multiplier`). */
  multiplier?: number | null;
  /**
   * 다음 차수 진입 트리거(`dca_drop_pct`).
   * ★0 이면 엔진은 2차 이후를 영원히 사지 않는다★ — 그때 걸리는 회차는 1차뿐이다
   * (`dcaPlan.dcaPlanNote` 가 같은 사실로 총액을 침묵한다).
   */
  dropPct?: number | null;
  /** 1회 투입 단위(`sizeTypeForAsset`). 'krw' 가 아니면 원 한도와 견줄 수 없다. */
  entrySizeType?: string | null;
  /** `GET /api/account/license` → `limits.order_limits.per_stock`. 없을 수 있다. */
  perStockLimit?: number | null;
  /**
   * `GET /api/account/license` → `limits.order_limits.daily`. 없을 수 있다.
   * ★`strategyDailyOrderLimitNote` 만 쓴다★ 위 한 줄(종목당)의 판정은 이 칸을 0번 읽는다.
   */
  dailyLimit?: number | null;
  /**
   * `GET /api/account/license` → `limits.order_limits.used_today`.
   * ★오늘 이미 매수에 쓴 금액(원)★ — 엔진이 일일 한도를 막을 때 세는 `used` 와
   * **같은 함수**에서 온다(`services/daily_buy_usage.daily_buy_used_krw`).
   * ★`null`/`undefined` 는 «못 쟀다» 다★ 0 과 다르다 — 그때는 «오늘 다른 주문이
   * 0원이어도» 라는 바닥에서 말한다(PC 와 같은 규율 · 조각 `ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊀).
   * ★`strategyDailyOrderLimitNote` 만 쓴다★ 종목당 한 줄은 이 칸을 0번 읽는다.
   */
  usedTodayKrw?: number | null;
  /** 이 전략이 붙는 계좌가 모의인가. 모르면 `null`/`undefined`(그때는 침묵). */
  isMock?: boolean | null;
}

/** 엔진·검증기가 쓰는 그 낱말 그대로. 새 어휘를 짓지 않는다. */
export const ORDER_LIMIT_BLOCK_REASON = '종목당 주문 한도 초과';

/** 수로 읽히는 양수만 쓴다. 0·음수·NaN·문자열은 「모름」이다. */
function positiveOrNull(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return value > 0 ? value : null;
}

/**
 * ★누계는 0 이 ⟪뜻 있는 값⟫ 이다★ 한도와 달리 「오늘 0원 썼다」는 참된 사실이라
 * `positiveOrNull` 로 걸러내면 안 된다. 거를 것은 ⟪못 쟀다⟫(`null`·`undefined`)와
 * 수로 읽히지 않는 값·음수뿐이다(음수는 서버가 고장난 것이니 침묵한다 · §178).
 * PC `alpha-desktop/src/lib/strategyOrderLimitNote.ts` 의 `usedOrNull` 과 같은 규율이다.
 */
function usedOrNull(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return value >= 0 ? value : null;
}

/**
 * 엔진이 실제로 ★주문 한 건씩★ 내는 회차별 매입금액.
 *
 * 클램프(회차 1~10 정수 · 배수 최소 1)는 `dcaPlan.dcaPlannedTotal` 과 같다 —
 * 갈라지면 같은 폼의 두 줄(총 투입금 고지 · 이 한도 줄)이 서로 다른 회차를 센다.
 */
function tierAmounts(input: StrategyOrderLimitInput): number[] {
  const perTier = positiveOrNull(Number(input.perTierAmount));
  if (perTier === null) return [];
  const dcaOn = input.dcaEnabled === true;
  const dropOk = Number(input.dropPct) > 0;
  const tiers = dcaOn && dropOk
    ? Math.max(1, Math.min(10, Math.round(Number(input.tiers) || 1)))
    : 1;
  const mult = Math.max(1, Number(input.multiplier) || 1);
  const rows: number[] = [];
  for (let i = 1; i <= tiers; i++) rows.push(perTier * Math.pow(mult, i - 1));
  return rows;
}

/**
 * 한도를 넘는 회차가 있으면 한 줄, 없으면 `null`.
 *
 * 비교는 엔진과 **같은 식**이다 — 회차별 매입금액 하나하나를 `per_stock` 과 견준다.
 * 합계로 견주지 않는다(엔진은 주문 단위로 막는다). 부등호도 같은 `>` 라 한도와 딱
 * 같은 금액은 넘은 것이 아니다.
 */
export function strategyOrderLimitNote(input: StrategyOrderLimitInput): string | null {
  if ((input.entrySizeType || '').toLowerCase() !== 'krw') return null;
  if (typeof input.isMock !== 'boolean' || input.isMock) return null;
  const limit = positiveOrNull(input.perStockLimit);
  if (limit === null) return null;

  const rows = tierAmounts(input);
  const over: Array<{ tier: number; amount: number }> = [];
  rows.forEach((amount, idx) => {
    if (amount > limit) over.push({ tier: idx + 1, amount });
  });
  if (over.length === 0) return null;

  const first = over[0];
  const total = rows.length;
  // 회차 수를 세어 적는다 — 「몇 차부터」는 배수가 1 미만이면 거짓이 될 수 있어
  // 쓰지 않고, 처음 걸리는 회차와 걸리는 개수만 적는다(§178).
  const scope = over.length === total && total > 0
    ? `${total}개 회차가 모두`
    : `${total}개 회차 중 ${over.length}개가`;
  return (
    `⚠️ ${first.tier}차 투입 금액 ${first.amount.toLocaleString()}원이 ` +
    `내 등급의 종목당 주문 한도(${limit.toLocaleString()}원)를 넘습니다 — ` +
    `실계좌에서는 ${scope} 「${ORDER_LIMIT_BLOCK_REASON}」로 전송되지 않습니다. ` +
    `한도는 「설정 → 내 라이선스」에서 볼 수 있습니다.`
  );
}

/** 엔진이 일일 누계로 막을 때 쓰는 그 낱말 그대로. 새 어휘를 짓지 않는다. */
export const DAILY_ORDER_LIMIT_BLOCK_REASON = '일일 매수 한도 초과';

/**
 * ★두 번째 한도 — 「일일 매수 한도」 (2026-10-09 · 조각 `ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊁′)★
 *
 * 엔진은 종목당 한도를 통과한 주문을 **한 번 더** 센다 ::
 *   `app/engine/scheduled_strategy_engine.py` `_limit_blocks_buy` ::
 *   `used + amount > limits["daily"]` → `BLOCKED_LIMIT` ·
 *   사유는 「일일 매수 한도 초과 (오늘 X원 + 이번 Y원 > Z원)」.
 * `used` 는 ★오늘 두 원장의 매수 합★ 이다(`order_executions` + `orders` ·
 * `services/daily_buy_usage.daily_buy_used_krw` 한 벌이 센다). 체험판은 일일
 * **100만원**이고 종목당(50만원)의 두 배뿐이다(`middleware/order_validator.DEFAULT_LIMITS`).
 * ★엔진은 등록한 기기를 안 본다★ 폰으로 등록한 전략도 같은 자리에서 막힌다.
 *
 * ── 왜 종목당 한 줄로는 못 잡나 ────────────────────────────────────────────
 * 분할매수는 차수마다 **따로** 주문을 낸다. 체험판이 1회 투입 40만원·배수 1·
 * 3차수로 등록하면 차수별 금액은 전부 40만원이라 ★종목당 한도를 한 번도 안 넘는다★
 * — 그래서 위 한 줄은 0픽셀이다. 그런데 같은 날 세 차수가 나가면 누계는
 * 120만원이라 ★3차는 전송되지 않는다★. 고객이 그 사실을 읽는 자리는 막힌
 * **뒤** 카드의 점검 한 줄뿐이었다.
 *
 * ── §178 — 모를 때는 ⟪어디까지 아는가⟫ 를 그대로 적는다 ───────────────────
 * `GET /api/account/license` → `limits.order_limits.used_today` 는 엔진이 막을 때
 * 세는 `used` 와 **같은 함수**에서 온다. 그래서 이 줄은 실제 누계로 ⟪몇 차부터
 * 막히는가⟫ 를 말한다 — 오늘 이미 80만원을 쓴 체험판 고객은 1차부터 막히는데,
 * 누계를 모르는 꼴의 문장은 「3차부터」 라고 적는다.
 * ★못 쟀으면 ⟪바닥⟫ 에서 말한다★ 칸이 `null`(조회 실패)이거나 아예 없으면(낡은
 * 백엔드) 「넘는다/안 넘는다」 를 단정하지 않고 ★«오늘 다른 주문이 0원이어도» 라는
 * 바닥에서★ 말한다 — 그 바닥에서 이미 넘으면 **실제로는 더 일찍** 막힐 뿐 늦게
 * 막히지 않는다(`used ≥ 0` 이므로 항상 참인 쪽으로만 틀린다).
 * ★0 과 «모름» 을 섞지 않는다★ 「오늘 0원 썼다」는 ⟪재 본 사실⟫ 이고 `null` 은
 * ⟪못 쟀다⟫ 다 — 머리말이 둘을 다르게 적는다.
 * ★그리고 차수가 여러 날에 걸쳐 나가면 한도는 날마다 다시 선다★ — 그 사실도 같은
 * 줄에 적는다(안 적으면 「영영 못 산다」로 읽힌다).
 *
 * ★종목당 한도에 막히는 차수는 누계에 쌓지 않는다★ 엔진은 종목당을 **먼저** 보고
 * 그 차수를 아예 보내지 않으므로(위 함수의 `if/else`), 보내지지 않은 돈이 일일
 * 누계를 쓸 수는 없다. 두 줄이 같은 차수를 두 번 탓하지 않게 하는 자리이기도 하다.
 *
 * ★문장은 PC 와 ⟪한 글자⟫ 만 다르다★ 한도를 보는 자리의 이름이다 — PC 는
 * 「🔑 내 라이선스」, 폰은 ★설정 → 내 라이선스★ 두 걸음이다(위 한 줄과 같은 규율).
 *
 * ★막지 않는다★ 등록을 가로막지 않고 저장되는 값도 0글자 바뀌지 않는다.
 * 「올려·상향」은 0글자다(등급 상향은 사람이 정할 몫 · `ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹`).
 */
export function strategyDailyOrderLimitNote(input: StrategyOrderLimitInput): string | null {
  if ((input.entrySizeType || '').toLowerCase() !== 'krw') return null;
  if (typeof input.isMock !== 'boolean' || input.isMock) return null;
  // ★둘 다 알아야 한다★ 종목당을 모르면 ⟪어느 차수가 전송되는가⟫ 를 모르고,
  //   전송되지 않는 차수를 누계에 쌓으면 엉뚱한 차수를 탓한다. 두 칸은 같은
  //   응답(`limits.order_limits`)에서 함께 오거나 함께 없다.
  const perStock = positiveOrNull(input.perStockLimit);
  const daily = positiveOrNull(input.dailyLimit);
  if (perStock === null || daily === null) return null;

  const rows = tierAmounts(input);
  // ★오늘 이미 쓴 금액에서 시작한다★ 못 쟀으면 0 에서 셈하고 문장도 바닥 꼴을 쓴다.
  const usedToday = usedOrNull(input.usedTodayKrw);
  let used = usedToday ?? 0;
  let tier = 0;
  let amount = 0;
  let cumulative = 0;
  for (let idx = 0; idx < rows.length; idx += 1) {
    const each = positiveOrNull(rows[idx]);
    if (each === null) continue;
    if (each > perStock) continue;  // 종목당에서 먼저 막힌다 — 누계를 쓰지 못한다.
    if (used + each > daily) {
      tier = idx + 1;
      amount = each;
      cumulative = used + each;
      break;
    }
    used += each;
  }
  if (tier === 0) return null;
  // ★머리말은 ⟪아는 만큼⟫ 만 말한다 (§178)★
  //   · 누계를 받았으면 그 수를 그대로 적는다 — 고객이 제 눈으로 더해 볼 수 있다.
  //   · 오늘 0원을 쓴 회도 ⟪받은 것⟫ 이라 그렇게 적는다(「아직 0원」) — 「0원이어도」
  //     라는 가정법으로 적으면 ⟪재 보니 0원이었다⟫ 를 ⟪몰라서 0으로 뒀다⟫ 로
  //     읽게 만든다. 둘은 고객에게 다른 일이다.
  const lead = usedToday === null
    ? '오늘 다른 주문이 0원이어도'
    : usedToday === 0
      ? '오늘 아직 매수에 쓴 금액이 없지만'
      : `오늘 이미 매수에 ${usedToday.toLocaleString()}원을 썼으므로`;
  return (
    `⚠️ ${lead} ${tier}차(${amount.toLocaleString()}원)에서 ` +
    `매수 누계가 ${cumulative.toLocaleString()}원이 되어 내 등급의 ` +
    `일일 매수 한도(${daily.toLocaleString()}원)를 넘습니다 — ` +
    `같은 날 나가는 차수면 「${DAILY_ORDER_LIMIT_BLOCK_REASON}」로 전송되지 않습니다. ` +
    `차수가 며칠에 걸쳐 나가면 한도는 날마다 다시 셉니다. ` +
    `한도는 「설정 → 내 라이선스」에서 볼 수 있습니다.`
  );
}
