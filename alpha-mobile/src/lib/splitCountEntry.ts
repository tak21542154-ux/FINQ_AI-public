// 폰 예약매매 폼의 **분할 횟수 두 칸**(매수 분할 횟수·매도 분할 횟수)이 실제로
// 등록되는 값인지 판정한다 (2026-10-08)
//
// ★형제 `splitRecursiveEntry.ts` 가 「이 칸은 안 본다」 고 적어 둔 그 칸이다★
// 거기 머리글은 「분할 횟수 칸은 폼이 `Math.min(20, …)` 으로 다듬어 서버까지 못
// 가므로 안 본다」 고 적었다. ★그 말은 절반만 맞다★ — 상한은 못 가지만 ⟪소수⟫ 는
// 그대로 간다(폰에는 PC 와 달리 `Math.round` 가 ★0개★ 다). 그래서 이 파일은
// ⟪조용히 다른 전략이 등록되는⟫ 갈래와 ⟪서버가 422 로 거절하는⟫ 갈래를 함께 센다 —
// 꼴은 같은 폼의 `expireDaysEntry.ts` 를 그대로 따른다.
//
// 근거(2026-10-08 코드·모델 실측 · 추측 0건):
//  - 백엔드 Create 는 **`int`** 이다 —
//    `split_buy_count: int = Field(default=1, ge=1, le=20)` ·
//    `split_sell_count: int = Field(default=1, ge=1, le=20)`
//    (`app/api/routes/scheduled_strategy.py:144·146`).
//  - 폰이 싣는 식은 **`Math.round` 가 없는 한 줄**이다 —
//    `split_buy_count: splitEnabled ? Math.max(1, Math.min(20, Number(splitBuyCount) || 1)) : 1`
//    (`app/scheduled-new.tsx:1127·1129`). 칸에는 `min`·`max` 가 0개다(`:2070`·`:2084`).
//  - ★그 한 줄을 값마다 세었다★ (칸은 `keyboardType="numeric"` 이라 iOS 에서
//    `.`·`-` 가 같이 올라온다 — 형제 조각들이 이미 센 그 자리다)
//      빈칸    → `Number('')===0` 은 falsy → `|| 1` = ★1★   → 조용히 등록
//      숫자아님 → `NaN` 도 falsy          → `|| 1` = ★1★   → 조용히 등록
//      `0`     → 0 도 falsy               → `|| 1` = ★1★   → 조용히 등록
//      `-5`    → `Math.max(1, -5)`                 = ★1★   → 조용히 등록
//      `0.5`   → `Math.max(1, 0.5)`                = ★1★   → 조용히 등록
//      `50`    → `Math.min(20, 50)`                = ★20★  → 조용히 등록
//      `25.5`  → `Math.min(20, 25.5)`              = ★20★  → 조용히 등록
//      `3.5`   → 그대로                             = ★3.5★ → `int` 필드로 간다
//  - ★그 값들을 백엔드 모델에 그대로 넣어 봤다★(pydantic 2.7.1 · 2026-10-08 실측)
//      `3` → OK · `3.0` → OK(3) · `20` → OK
//      `3.5` → ★422★ `int_from_float` 「Input should be a valid integer, got a
//              number with a fractional part」
//      `50` → `less_than_equal` · `0`·`-5` → `greater_than_equal`
//    ⟹ 폼이 50·0·-5 는 ★서버에 가기 전에 깎아 버려서★ 422 가 ★아니고 등록이 성공★
//    한다 — 화면에 적은 것과 다른 조각 수로 돈다. 반대로 `3.5` 는 ★범위 안인데도★
//    등록이 막히고, 고객은 서버 원문이 담긴 '등록 실패' 알림만 본다.
//
// ★이 수가 하는 일★ 한 차수의 체결이 몇 조각으로 나뉘는가다. 50 조각으로 받을
// 생각이던 고객에게 20 조각이 등록되고, 빈칸으로 둔 고객에게는 ⟪나누지 않고 한
// 번에⟫ 가 등록된다 — 분할 토글을 켠 뜻 자체가 사라진다.
// ★사이즈 판정이 이 수를 읽는다★ 폼은 `scheduledEntryAmountZeroQtyError` 에 같은
// 식의 값을 넘긴다(`app/scheduled-new.tsx:987`) — 그래서 이 파일도 ★그 식을 한 글자도
// 바꾸지 않는다★.
//
// ★PC 는 이 칸을 다른 꼴로 말한다 — 같은 말을 하지 않는다(세어 적는다)★
//  `alpha-desktop/src/lib/scheduledEntry.ts` 의 `formSaveNormalizeNotes` 는 **등록
//  단추 위 상자**에 모아 적고 등록을 ★막지 않는다★(PC 는 `Math.round` 가 있어 422
//  갈래가 없다). 폰은 422 갈래가 있어 ⟪막아야 하는 칸⟫ 이고, 이 폼의 형제 칸들이
//  전부 쓰는 ⟪칸 아래 ⚠️ + 등록 전 Alert⟫ 꼴을 따른다.
//  그래서 `scripts/check_qty_text_parity.py` 의 PC-폰 대조 쌍에 넣지 않는다(짝이 갈린다).
//
// ★이 파일은 고객이 넣은 값을 몰래 바꾸지 않는다(§178)★ 20 으로 깎거나 반올림해서
// 보내지 않는다 — 화면과 다른 조각 수로 도는 것이 애초에 이 결함이다.
// ★금액·손익을 한 글자도 말하지 않는다★ 등록되는가 / 몇 조각으로 나뉘는가만 적는다.

/** 백엔드 `Field(ge=1, le=20)` — 분할 매수·매도 횟수. */
export const SPLIT_COUNT_MIN = 1;
export const SPLIT_COUNT_MAX = 20;
/** 폼이 빈칸·0·숫자아님일 때 싣는 값(`|| 1`) — 「나누지 않고 한 번에」 다. */
export const SPLIT_COUNT_FALLBACK = 1;

/** 토글 이름 — 화면에 찍혀 있는 그 글자다(`분할 매수/매도 (TWAP)`). */
const GROUP = '분할 매수/매도';

export type SplitCountEntryKind =
  /** 토글이 꺼져 있다 — 두 칸을 안 보내고(1 고정) 엔진도 나누지 않는다(정상). */
  | 'off'
  /** 실리는 값이 1~20 의 정수이고 칸에 적힌 그 수다(정상). */
  | 'runs'
  /** 21 이상을 적어 `Math.min(20, …)` 이 ★20회★ 로 깎아 등록한다. */
  | 'capped'
  /** 빈칸·0·음수·1 미만·숫자아님 — `|| 1`·`Math.max(1, …)` 이 ★1회★ 로 눌러 등록한다. */
  | 'collapsed'
  /** 실리는 값에 소수점이 있다 → `int` 필드라 서버가 422 로 거부한다. */
  | 'not_integer';

export interface SplitCountEntryVerdict {
  kind: SplitCountEntryKind;
  /** 이대로 등록해도 화면이 말하는 대로 도는가. */
  ok: boolean;
  /** 문제가 난 칸의 화면 이름. 정상이면 `null`. */
  field: string | null;
  /** 고객에게 보여줄 한 문단. 정상이면 `null`. */
  note: string | null;
}

const OK: SplitCountEntryVerdict = { kind: 'runs', ok: true, field: null, note: null };
const OFF: SplitCountEntryVerdict = { kind: 'off', ok: true, field: null, note: null };

/**
 * 폼이 **실제로 싣는 값**을 그대로 만든다 —
 * `Math.max(1, Math.min(20, Number(raw) || 1))`. 갈라지면 문구가 거짓말이 된다(§178).
 */
export function splitCountSentValue(raw: number | string | null | undefined): number {
  const n =
    raw === null || raw === undefined
      ? NaN
      : typeof raw === 'number'
        ? raw
        : Number(String(raw).trim());
  return Math.max(SPLIT_COUNT_MIN, Math.min(SPLIT_COUNT_MAX, n || SPLIT_COUNT_FALLBACK));
}

/** 빈칸인가 — `Number('')`·`Number('   ')` 이 0 이라 따로 센다. */
function isBlank(raw: number | string | null | undefined): boolean {
  if (raw === null || raw === undefined) return true;
  return typeof raw === 'string' && raw.trim() === '';
}

function bad(kind: SplitCountEntryKind, field: string, note: string): SplitCountEntryVerdict {
  return { kind, ok: false, field, note };
}

/** 한 칸을 재서 판정한다 — 화면에 찍힌 칸 이름을 그대로 받는다. */
function judgeOne(
  label: string,
  raw: number | string | null | undefined,
): SplitCountEntryVerdict {
  const range = `${SPLIT_COUNT_MIN}~${SPLIT_COUNT_MAX}회`;
  const sent = splitCountSentValue(raw);
  const typed = raw === null || raw === undefined ? NaN : Number(String(raw).trim());

  // ⑴ 빈칸 — 422 가 아니라 ★성공★ 하고 「나누지 않고 한 번에」 로 돈다.
  if (isBlank(raw)) {
    return bad(
      'collapsed',
      label,
      `${GROUP} «${label}»가 비어 있습니다 — 이대로 [등록]을 누르면 ` +
        `★${SPLIT_COUNT_FALLBACK}회(나누지 않고 한 번에)★ 로 등록되어 나눠 받지 못합니다. ` +
        `${range} 중에서 적으세요.`,
    );
  }

  // ⑵ 숫자로 안 읽힌다 — `NaN` 은 falsy 라 `|| 1` 이 받아 ★422 가 아니다★.
  if (!Number.isFinite(typed)) {
    return bad(
      'collapsed',
      label,
      `${GROUP} «${label}»를 숫자로 읽을 수 없습니다 — 이대로 [등록]을 누르면 ` +
        `★${SPLIT_COUNT_FALLBACK}회(나누지 않고 한 번에)★ 로 등록되어 나눠 받지 못합니다. ` +
        `${range} 중에서 숫자만 적으세요.`,
    );
  }

  // ⑶ 소수 — 범위 안이어도 `int` 필드라 422 다. 폰에는 `Math.round` 가 없다.
  if (!Number.isInteger(sent)) {
    return bad(
      'not_integer',
      label,
      `${GROUP} «${label}»는 정수만 등록됩니다 — 지금 실리는 값은 ${sent}회 라 ` +
        `[등록]을 누르면 서버가 거절합니다. 소수점을 빼고 적으세요.`,
    );
  }

  // ⑷ 상한 넘침 — 조용히 20 으로 깎여 ★등록은 성공★ 한다.
  if (typed > SPLIT_COUNT_MAX) {
    return bad(
      'capped',
      label,
      `${GROUP} «${label}»는 ${range} 만 등록됩니다 — 이대로 [등록]을 누르면 ` +
        `${typed}회가 아니라 ★${SPLIT_COUNT_MAX}회★ 로 나뉘어 등록됩니다. ` +
        `${SPLIT_COUNT_MAX} 이하로 적으세요.`,
    );
  }

  // ⑸ 하한 아래 — `0`·`0.5`·`-3` 이 조용히 1 로 눌려 ★등록은 성공★ 한다.
  if (typed < SPLIT_COUNT_MIN) {
    return bad(
      'collapsed',
      label,
      `${GROUP} «${label}»는 ${range} 만 등록됩니다 — 이대로 [등록]을 누르면 ` +
        `${typed}회가 아니라 ★${SPLIT_COUNT_FALLBACK}회(나누지 않고 한 번에)★ 로 ` +
        `등록되어 나눠 받지 못합니다. ${range} 중에서 적으세요.`,
    );
  }

  return OK;
}

export interface SplitCountEntryInput {
  /** 분할 매수/매도 토글(`splitEnabled`). */
  enabled: boolean;
  /** 「매수 분할 횟수」 칸(`splitBuyCount`) — 숫자 입력칸이라 문자열로 들어온다. */
  buyCount: number | string | null | undefined;
  /** 「매도 분할 횟수」 칸(`splitSellCount`). */
  sellCount: number | string | null | undefined;
}

/**
 * 분할 횟수 두 칸이 ★화면에 적힌 그 조각 수로★ 등록되는지 판정한다.
 * 화면 순서(매수 분할 횟수 → 매도 분할 횟수)로 보고 **처음 걸리는 칸 하나**만 말한다.
 *
 * 토글이 꺼져 있으면 두 칸을 **안 보내므로**(1 고정) 무엇이 적혀 있든 정상이다.
 */
export function splitCountEntryVerdict(input: SplitCountEntryInput): SplitCountEntryVerdict {
  if (!input.enabled) return OFF;
  const fields: Array<{ label: string; raw: number | string | null | undefined }> = [
    { label: '매수 분할 횟수', raw: input.buyCount },
    { label: '매도 분할 횟수', raw: input.sellCount },
  ];
  for (const f of fields) {
    const v = judgeOne(f.label, f.raw);
    if (!v.ok) return v;
  }
  return OK;
}

/** 폼 아래에 그대로 띄울 고지. 정상이면 `null`. */
export function splitCountEntryNote(input: SplitCountEntryInput): string | null {
  return splitCountEntryVerdict(input).note;
}

/** 등록을 막아야 하는가 — 막을 때만 `true`. */
export function splitCountEntryBlocks(input: SplitCountEntryInput): boolean {
  return !splitCountEntryVerdict(input).ok;
}
