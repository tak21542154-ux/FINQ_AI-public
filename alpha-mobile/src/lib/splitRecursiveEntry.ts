// 폰 예약매매 폼의 **분할 간격 두 칸**(매수 간격·매도 간격)과 **반복매매 한 칸**
// (최대 반복 횟수)이 실제로 등록되는 값인지 판정한다 (2026-09-20)
//
// ★같은 폼의 차수 물타기 칸과 같은 계열이다★ 짝은 `dcaEntry.ts`·`halfSellEntry.ts`·
// `holdLineEntry.ts`·`autoHoldEntry.ts` 다.
//
// ★머리글이 처음 적은 말을 고쳐 적는다(2026-10-08 · 조각 `ᵈʳᵛ-ˢᵖˡˢᵉᶜᵘᵈ`)★
// 여기는 「«조용히 다른 값으로 등록되는» 갈래가 없고(폼의 `Math.max`·`|| 기본값` 이
// 그 자리를 이미 메운다) **서버 422** 갈래만 남는다」 고 적어 두었다 —
// ★그 말이 틀렸다★. 그 `Math.max`·`|| 30` 이 ⟪메운⟫ 것이 아니라 ⟪고객이 적은 수를
// 다른 수로 바꿔 실은⟫ 것이다. 분할 간격 두 칸에서 ::
//    `0`  → `0 || 30` → ★30초★  (고객은 「간격 없이」 를 적었다)
//    `-5` → `Math.max(1, -5)` → ★1초★
//    `0.5`→ `Math.max(1, 0.5)` → ★1초★
// 세 갈래 다 422 가 아니라 ⟪등록 성공⟫ 이라 고객은 실패 알림조차 못 본다.
// 그래서 이 파일은 이제 ⟪서버가 거절하는⟫ 갈래와 ⟪조용히 다른 수가 실리는⟫
// 갈래를 함께 센다(`'collapsed'`) — 형제 `splitCountEntry.ts` 와 같은 꼴이다.
//
// ★최대 반복 횟수 칸도 2026-10-08 부터 그 갈래를 말한다(조각 `ᵈʳᵛ-ʳᶜʸᶜᵘᵈ`)★
// 거기도 `-5` → `Math.max(0, -5)` = ★0회 = 「만료까지 무제한」★ 이 ⟪조용히⟫ 실렸다.
// 전 회차는 「0 은 그 칸의 화면 기본값이자 토글 설명(「0 = 무제한」)이 이미 말하는
// 뜻이니 무슨 말을 할지는 제품의 판단」 이라고 세어만 두고 침묵했는데 —
// ★그 토글 설명은 ⟪0 을 적은 고객⟫ 에게만 닿는 말이다★ 칸에 「-5」 가 서 있는 고객의
// 화면은 ⟪0⟫ 을 한 글자도 보여 주지 않으므로, 그 고객은 ★청산 후 재진입을 만료일까지
// 무제한으로 반복하는 전략★ 을 들고 가면서 그 사실을 알 자리가 화면에 0곳이었다.
// ⟹ 싣는 수는 한 글자도 안 고치고(§178 · 폼의 `Math.max(0, …)` 그대로) ⟪무엇이 실리는지⟫
//   만 누르기 전에 말한다 — 간격 칸이 지키는 그 꼴 그대로 `collapsed` 를 넘긴다.
// ★빈칸은 여전히 침묵한다 — 단 그 침묵이 거짓이 아니게 만들었다★ 그 칸에는
//   `placeholder` 가 0개여서 비워 둔 화면이 ⟪반복이 무제한으로 실린다⟫ 는 사실을
//   0글자로 다뤘다 — 형제 간격 칸처럼 `placeholder="0"` 을 세워 화면이 실릴 수를
//   직접 보여 주게 했다(`app/scheduled-new.tsx` · 간격 칸은 `placeholder="30"` 이다).
//
// ★새 어휘를 짓지 않았다★ 문구는 PC 가 이미 쓰는 것을 폰 어휘로 옮긴 것이다
// (`alpha-desktop/src/lib/scheduledEntry.ts` 의 `formServerRejectNotes` — 분할 간격
// 갈래, `1c2ccf0fc`). 칸 이름도 폼이 화면에 이미 쓰는 글자다
// (`매수 간격 (초)`·`매도 간격 (초)`·`최대 반복 횟수`).
//
// ★폰 전용이다★ PC 폼은 반복매매 칸을 **아예 안 보내고**(`git grep` · 0건)
// 분할 간격 쪽은 위 `formServerRejectNotes` 가 이미 막는다. 그래서
// `scripts/check_qty_text_parity.py` 의 PC-폰 대조 쌍에 넣지 않는다(짝이 없다).
//
// 근거(2026-09-20 코드 실측):
//  - 백엔드 Create 는 셋 다 **`int`** 이다 —
//    `recursive_max_cycles: int = Field(default=0, ge=0, le=100)`,
//    `split_buy_interval_sec: int = Field(default=30, ge=0, le=3600)`,
//    `split_sell_interval_sec: int = Field(default=30, ge=0, le=3600)`
//    (`app/api/routes/scheduled_strategy.py:118·133·135`).
//  - 폰은 `recursive_max_cycles: Math.max(0, Number(recursiveMax) || 0)` ·
//    `split_*_interval_sec: Math.max(1, Number(split*Interval) || 30)`
//    (`app/scheduled-new.tsx:786·802·804`) 로 **하한만** 막는다. 상한은 열려 있어
//    반복 101 회·간격 7200 초가 그대로 실린다.
//  - **소수도 422 다** — PC 와 달리 폰에는 `Math.round` 가 없다. 필드가 `int` 라
//    pydantic 이 `30.5` 를 `int_from_float` 로 거절한다(2026-09-20 그 모델로 실측:
//    `30.5`·`7200.6` 거절 · `3600.0` 통과). 즉 간격에 `30.5` 를 적으면 범위 안인데도
//    등록이 막히고, 고객은 서버 원문이 담긴 '등록 실패' 알림만 본다.
// ★이 파일은 고객이 넣은 값을 몰래 바꾸지 않는다(§178)★ 3600·100 으로 깎거나
// 반올림해서 보내지 않는다 — 화면과 다른 간격으로 도는 것이 애초에 더 나쁘다.
// ★금액·손익을 한 글자도 말하지 않는다★ 등록되는가 / 무엇이 도는가만 적는다.

/** 백엔드 `Field(ge=0, le=3600)` — 분할 매수·매도 간격(초). */
export const SPLIT_INTERVAL_MIN_SEC = 0;
export const SPLIT_INTERVAL_MAX_SEC = 3600;
/**
 * ★폰 폼이 실제로 실을 수 있는 하한★ — `Math.max(1, …)` 때문에 1 이다(백엔드는 0).
 * 「0초(간격 없이)」 를 적은 고객에게 ⟪무엇이 실리는지⟫ 를 말할 때 이 수로 안내한다.
 */
export const SPLIT_INTERVAL_FORM_FLOOR_SEC = 1;
/** 폼이 빈칸·숫자아님·`0` 일 때 싣는 값(`|| 30`). */
export const SPLIT_INTERVAL_FALLBACK_SEC = 30;
/** 백엔드 `Field(ge=0, le=100)` — 최대 반복 횟수. */
export const RECURSIVE_MAX_MIN = 0;
export const RECURSIVE_MAX_MAX = 100;

export type RangeEntryKind =
  /** 토글이 꺼져 있다 — 그 칸을 안 보내고(기본값 고정) 엔진도 그대로 돈다(정상). */
  | 'off'
  /** 실리는 값이 범위 안의 정수다(정상). */
  | 'runs'
  /** 실리는 값이 범위 밖 → 서버가 422 로 거부한다. */
  | 'out_of_range'
  /** 실리는 값에 소수점이 있다 → `int` 필드라 서버가 422 로 거부한다. */
  | 'not_integer'
  /**
   * 칸에 적은 수와 ★다른 수★ 가 조용히 실린다 — 422 가 아니라 ⟪등록 성공⟫ 이다.
   * `collapsed` 를 넘긴 칸(분할 간격 두 칸)에서만 난다.
   */
  | 'collapsed';

export interface RangeEntryVerdict {
  kind: RangeEntryKind;
  /** 이대로 등록해도 화면이 말하는 대로 도는가. */
  ok: boolean;
  /** 문제가 난 칸의 화면 이름. 정상이면 `null`. */
  field: string | null;
  /** 고객에게 보여줄 한 문단. 정상이면 `null`. */
  note: string | null;
}

const OK: RangeEntryVerdict = { kind: 'runs', ok: true, field: null, note: null };
const OFF: RangeEntryVerdict = { kind: 'off', ok: true, field: null, note: null };

interface RangeSpec {
  /** 화면에 찍혀 있는 칸 이름. */
  label: string;
  /** 어느 토글 아래 칸인지 — 문구 앞에 붙인다. */
  group: string;
  raw: number | string | null | undefined;
  /** 폼이 빈칸·숫자아님·0 일 때 싣는 값. */
  fallback: number;
  /** 폼의 `Math.max(...)` 하한 — 여기서도 같은 식으로 센다. */
  floor: number;
  min: number;
  max: number;
  unit: string;
  /** 범위를 나타내는 꼬리말(예: `(최대 1시간)`). 없으면 빈 문자열. */
  rangeTail: string;
  /**
   * ⟪칸에 적은 수와 다른 수가 조용히 실리는⟫ 갈래를 말할 때 쓰는 문구 —
   * `(적은 수, 실리는 수)` 를 받아 한 문장을 돌려준다.
   * ★안 넘기면 그 갈래는 종전처럼 침묵한다★ (최대 반복 횟수 칸이 그렇다 — 아래 참조).
   */
  collapsed?: (typed: number, sent: number) => string;
}

/**
 * 폼이 **실제로 싣는 값**을 그대로 만든다 — `Math.max(floor, Number(raw) || fallback)`.
 * 갈라지면 문구가 거짓말이 된다.
 */
function sentValue(spec: RangeSpec): number {
  const raw = spec.raw;
  const n = raw === null || raw === undefined ? NaN : typeof raw === 'number' ? raw : Number(String(raw).trim());
  return Math.max(spec.floor, n || spec.fallback);
}

/**
 * 칸에 ★고객이 적은 수★ 그대로. 빈칸·숫자아님은 `NaN` 이다.
 * ★빈칸을 따로 센다★ `Number('')`·`Number('   ')` 는 ★0★ 이라 그냥 넘기면
 * ⟪아무것도 안 적은 고객⟫ 이 ⟪0 을 적은 고객⟫ 과 같은 말을 듣는다(거짓이다).
 */
function typedValue(spec: RangeSpec): number {
  const raw = spec.raw;
  if (raw === null || raw === undefined) return NaN;
  if (typeof raw === 'string') return raw.trim() === '' ? NaN : Number(raw.trim());
  return raw;
}

/**
 * 한 칸을 재서 판정한다 — 범위 밖이면 그것부터, 다음이 소수, 마지막이
 * ⟪적은 수와 다른 수가 조용히 실리는⟫ 갈래다(세 갈래는 서로 겹치지 않는다).
 */
function judge(spec: RangeSpec): RangeEntryVerdict {
  const sent = sentValue(spec);
  const range = `${spec.min}~${spec.max}${spec.unit}${spec.rangeTail}`;
  // 하한은 폼의 `Math.max` 가 이미 막는다(`floor >= min`) — 상한만 새어 나간다.
  if (sent > spec.max) {
    return {
      kind: 'out_of_range',
      ok: false,
      field: spec.label,
      note:
        `${spec.group} «${spec.label}»는 ${range} 만 등록됩니다 — ` +
        `지금 실리는 값은 ${sent}${spec.unit} 라 [등록]을 누르면 서버가 거절합니다. ` +
        `${spec.max} 이하로 낮추세요.`,
    };
  }
  if (!Number.isInteger(sent)) {
    return {
      kind: 'not_integer',
      ok: false,
      field: spec.label,
      note:
        `${spec.group} «${spec.label}»는 정수만 등록됩니다 — ` +
        `지금 실리는 값은 ${sent}${spec.unit} 라 [등록]을 누르면 서버가 거절합니다. ` +
        `소수점을 빼고 적으세요.`,
    };
  }
  /* ★여기서부터가 2026-10-08 에 더한 갈래다 — 422 가 아니라 ⟪조용히 성공⟫ 하던 자리★
     폼의 `Math.max(floor, Number(raw) || fallback)` 은 하한 아래 값을 ⟪말없이⟫ 다른
     수로 바꿔 싣는다. 빈칸·숫자아님(`NaN`)은 칸의 placeholder 와 같은 수가 실려
     거짓이 아니므로 제외한다 — ★적은 수가 있고 그것과 다른 수가 실릴 때만★ 말한다. */
  const typed = typedValue(spec);
  if (spec.collapsed && Number.isFinite(typed) && typed !== sent) {
    return {
      kind: 'collapsed',
      ok: false,
      field: spec.label,
      note: `${spec.group} «${spec.label}»에 적은 ${spec.collapsed(typed, sent)}`,
    };
  }
  return OK;
}

/** 분할 매수·매도 간격 두 칸은 폼이 같은 식으로 싣는다 — 칸 이름만 다르다. */
const SPLIT_COMMON = {
  group: '분할 매수/매도',
  fallback: SPLIT_INTERVAL_FALLBACK_SEC,
  floor: SPLIT_INTERVAL_FORM_FLOOR_SEC,
  min: SPLIT_INTERVAL_MIN_SEC,
  max: SPLIT_INTERVAL_MAX_SEC,
  unit: '초',
  rangeTail: '(최대 1시간)',
  /* ★폰에서 이 칸에 넣을 수 있는 수는 1~3600 뿐이다★ 백엔드는 `ge=0` 이라 0 을 받고
     PC 폼은 `Math.max(0, …)` 로 0 을 그대로 싣는데, 폰만 `|| 30` 이 0 을 falsy 로
     걸러 ★30초★ 를 싣는다. 보내는 수를 여기서 고치지 않는다(§178 · 어느 꼴이 맞는지는
     제품의 판단이다) — ⟪무엇이 실리는지⟫ 만 누르기 전에 말한다. */
  collapsed: (typed: number, sent: number) =>
    `${typed === 0 ? '0초(간격 없이)' : `${typed}초`}는 이 화면에서 등록되지 않습니다 — ` +
    `이대로 [등록]을 누르면 ★${sent}초★ 간격으로 등록됩니다. ` +
    `${SPLIT_INTERVAL_FORM_FLOOR_SEC}~${SPLIT_INTERVAL_MAX_SEC}초 중에서 적으세요.`,
} as const;

export interface SplitIntervalEntryInput {
  /** 분할 매수/매도 토글(`splitEnabled`). */
  enabled: boolean;
  /** 매수 간격 초(`splitBuyInterval`) — 숫자 입력칸이라 문자열로 들어온다. */
  buyIntervalSec: number | string | null | undefined;
  /** 매도 간격 초(`splitSellInterval`). */
  sellIntervalSec: number | string | null | undefined;
}

/**
 * 분할 간격 두 칸이 등록되는 값인지 판정한다. 화면 순서(매수 간격 → 매도 간격)로
 * 보고 **처음 걸리는 칸 하나**만 말한다.
 *
 * 토글이 꺼져 있으면 두 칸을 **안 보내므로**(30 고정) 무엇이 적혀 있든 정상이다.
 *
 * ★분할 횟수 칸은 여기서 안 본다 — 다만 사유가 처음 적은 것과 다르다(2026-10-08)★
 * 「폼이 `Math.min(20, ...)` 으로 다듬어 서버까지 못 간다」 고 적어 두었는데 그 말은
 * ★절반만 맞았다★ — 상한은 못 가지만 ⟪소수⟫(`3.5`)는 `Math.round` 가 0개라 그대로
 * 가서 `int` 필드에 422 를 맞고, 깎인 쪽(`50`→20 · 빈칸·`0`·음수→1회)은 ⟪조용히 다른
 * 조각 수로 성공⟫ 한다. 그 둘은 `splitCountEntry.ts` 가 센다(같은 폼 · 같은 ⚠️ 꼴).
 */
export function splitIntervalEntryVerdict(input: SplitIntervalEntryInput): RangeEntryVerdict {
  if (!input.enabled) return OFF;
  const specs: RangeSpec[] = [
    { label: '매수 간격', raw: input.buyIntervalSec, ...SPLIT_COMMON },
    { label: '매도 간격', raw: input.sellIntervalSec, ...SPLIT_COMMON },
  ];
  for (const spec of specs) {
    const v = judge(spec);
    if (!v.ok) return v;
  }
  return OK;
}

/** 폼 아래에 그대로 띄울 고지. 정상이면 `null`. */
export function splitIntervalEntryNote(input: SplitIntervalEntryInput): string | null {
  return splitIntervalEntryVerdict(input).note;
}

/** 등록을 막아야 하는가 — 막을 때만 `true`. */
export function splitIntervalEntryBlocks(input: SplitIntervalEntryInput): boolean {
  return !splitIntervalEntryVerdict(input).ok;
}

export interface RecursiveEntryInput {
  /** 반복매매 토글(`recursive`). */
  enabled: boolean;
  /** 최대 반복 횟수(`recursiveMax`). */
  maxCycles: number | string | null | undefined;
}

/**
 * 최대 반복 횟수 칸이 등록되는 값인지 판정한다.
 *
 * 토글이 꺼져 있으면 폼이 0 을 고정으로 실으므로 무엇이 적혀 있든 정상이다.
 * 0 은 「만료까지 무제한」이라 범위 안이다 — 그 뜻은 화면의 토글 설명이 이미 말한다.
 *
 * ★0 ⟪보다 작은 수⟫ 를 적은 고객에게는 그 토글 설명이 닿지 않는다(2026-10-08)★
 * 폼의 `Math.max(0, …)` 이 「-5」 를 ⟪0 = 만료까지 무제한 반복⟫ 으로 조용히 바꿔
 * 싣는데, 칸에는 「-5」 가 그대로 서 있어 화면 어디에도 ⟪무제한⟫ 이 안 적힌다 —
 * 그래서 이 칸도 `collapsed` 를 넘겨 ⟪실리는 수⟫ 를 누르기 전에 말한다.
 * 보내는 수는 고치지 않는다(§178) · 「0」·정수 1~100 을 적은 고객의 화면은 0픽셀이다.
 */
export function recursiveEntryVerdict(input: RecursiveEntryInput): RangeEntryVerdict {
  if (!input.enabled) return OFF;
  return judge({
    label: '최대 반복 횟수',
    group: '반복매매',
    raw: input.maxCycles,
    fallback: 0,
    floor: 0,
    min: RECURSIVE_MAX_MIN,
    max: RECURSIVE_MAX_MAX,
    unit: '회',
    rangeTail: '',
    /* 폼이 싣는 하한이 0 이라 ⟪적은 수와 다른 수⟫ 가 실리는 갈래는 음수뿐이고
       그때 실리는 수는 언제나 0 이다 — 그래도 `sent` 로 적어 ⟪문구에 찍히는 수 =
       실리는 수⟫ 를 지키고, ⟪무제한⟫ 이라는 말은 0 일 때만 붙인다(아니면 거짓이다). */
    collapsed: (typed: number, sent: number) =>
      `${typed}회는 이 화면에서 등록되지 않습니다 — 이대로 [등록]을 누르면 ` +
      `★${sent === 0 ? '0회(청산 후 만료까지 무제한 반복)' : `${sent}회`}★ 로 등록됩니다. ` +
      `${RECURSIVE_MAX_MIN}~${RECURSIVE_MAX_MAX}회 중에서 적으세요` +
      `(0 = 만료까지 무제한).`,
  });
}

/** 폼 아래에 그대로 띄울 고지. 정상이면 `null`. */
export function recursiveEntryNote(input: RecursiveEntryInput): string | null {
  return recursiveEntryVerdict(input).note;
}

/** 등록을 막아야 하는가 — 막을 때만 `true`. */
export function recursiveEntryBlocks(input: RecursiveEntryInput): boolean {
  return !recursiveEntryVerdict(input).ok;
}
