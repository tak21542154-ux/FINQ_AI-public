// 폰 예약매매 폼의 **유효기간 (일) 한 칸**이 실제로 등록되는 값인지 판정한다 (2026-10-04)
//
// ★이 칸은 형제들과 다르다 — «조용히 다른 전략이 등록되는» 갈래가 ★셋★ 이다★
// `splitRecursiveEntry.ts` 는 머리글에 「조용히 다른 값으로 등록되는 갈래가 없고
// 서버 422 로 막히는 갈래만 남는다」 고 적어 두었다. 그 말이 이 칸에는 안 맞는다 —
// 폼이 대는 `Math.max(1, ...)` 이 ★하한을 1 로 깎아 그대로 등록시키기★ 때문이다.
// 그래서 이 파일은 `out_of_range`·`not_integer` 말고 `shortened` 를 따로 센다.
//
// 근거(2026-10-04 코드·모델 실측 · 추측 0건):
//  - 백엔드 Create 는 **`int` 이고 Optional 이 아니다** —
//    `expires_in_days: int = Field(default=5, ge=1, le=30)`
//    (`app/api/routes/scheduled_strategy.py:150`). 그 값은 그대로 만료 시각이 된다 —
//    `expires = now + timedelta(days=body.expires_in_days)` (같은 파일 `:1684`).
//  - 폰이 싣는 식은 **`|| 기본값` 이 없는 한 줄**이다 —
//    `expires_in_days: Math.max(1, Math.min(30, Number(expireDays)))`
//    (`app/scheduled-new.tsx:1112`). 형제 칸들이 전부 갖고 있는 `|| 5` 가 ★0곳★ 이다.
//  - ★그 한 줄을 다섯 값으로 세었다★ (칸은 `keyboardType="numeric"` 이라 iOS 에서
//    `.`·`-` 가 같이 올라온다 — 형제 조각들이 이미 센 그 자리다)
//      `''`    → `Number('')===0`   → `Math.max(1, 0)`    = ★1★    → 조용히 등록
//      `'abc'` → `NaN`             → `Math.max(1, NaN)`  = ★NaN★  → JSON `null`
//      `'.'`   → `NaN`             → 같음                = ★NaN★  → JSON `null`
//      `'45'`  → `Math.min(30,45)` = ★30★                          → 조용히 등록
//      `'0.5'` → `Math.max(1,0.5)` = ★1★                           → 조용히 등록
//      `'7.5'` → 그대로            = ★7.5★                          → `int` 필드
//  - ★그 여섯을 백엔드 모델에 그대로 넣어 봤다★(pydantic 2.7.1 · 2026-10-04)
//      `5` → OK 5 · `1` → OK 1 · `30` → OK 30
//      `null` → ★422★ 「Input should be a valid integer」
//      `7.5`  → ★422★ 「Input should be a valid integer, got a number with a fractional part」
//    ⟹ 빈칸·`45`·`0.5` 는 ★422 가 아니다★ — 등록이 ★성공★ 하고 화면에 적힌 것과
//    다른 만료일로 돈다. 빈칸이 가장 나쁘다: 화면 기본도 서버 기본도 ★5일★ 인데
//    실리는 값만 ★1일★ 이라, 하루 안에 조건이 맞지 않으면 ★진입 전에 만료★ 된다.
//
// ★PC 는 갈린다 — 둘 중 하나만 멀쩡하다(2026-10-04 세어 적는다)★
//  - `alpha-desktop/.../StrategyForm.tsx:880` 은 `Math.round(num(expireDays)) || 5`
//    라 빈칸·숫자아님이 ★화면 기본값 5★ 로 떨어진다(422 도 1일도 안 난다).
//  - `alpha-desktop/.../ScheduledStrategyPanel.tsx:951` 은 ★폰과 한 글자도 다르지
//    않은 그 식★ 이다 — 같은 결함이 그 패널에도 산다(BACKLOG 에 남은 조각으로 적었다).
// 그래서 `scripts/check_qty_text_parity.py` 의 PC-폰 대조 쌍에 넣지 않는다(짝이 갈린다).
//
// ★이 파일은 고객이 넣은 값을 몰래 바꾸지 않는다(§178)★ 30 으로 깎거나 반올림하거나
// 5 로 되돌려 보내지 않는다 — 화면과 다른 만료일로 도는 것이 애초에 이 결함이다.
// ★금액·손익을 한 글자도 말하지 않는다★ 등록되는가 / 언제 만료되는가만 적는다.

/** 백엔드 `Field(ge=1, le=30)` — 유효기간(일). */
export const EXPIRE_DAYS_MIN = 1;
export const EXPIRE_DAYS_MAX = 30;
/** 화면 기본값이자 백엔드 `default` — 둘이 같은 5 다(`useState('5')`). */
export const EXPIRE_DAYS_DEFAULT = 5;

/** 화면에 찍혀 있는 칸 이름 그대로 — 새 낱말을 짓지 않는다. */
const FIELD = '유효기간 (일)';

export type ExpireDaysEntryKind =
  /** 실리는 값이 1~30 의 정수이고 칸에 적힌 그 수다(정상). */
  | 'runs'
  /** 칸이 비었거나 숫자로 안 읽혀 `Math.max(1, …)` 이 ★1일★ 로 깎아 등록한다. */
  | 'shortened'
  /** 31 이상을 적어 `Math.min(30, …)` 이 ★30일★ 로 깎아 등록한다. */
  | 'capped'
  /** `NaN` → JSON `null` → 서버가 422 로 거부한다. */
  | 'not_number'
  /** 소수점이 있다 → `int` 필드라 서버가 422 로 거부한다. */
  | 'not_integer';

export interface ExpireDaysEntryVerdict {
  kind: ExpireDaysEntryKind;
  /** 이대로 등록해도 화면이 말하는 대로 도는가. */
  ok: boolean;
  /** 문제가 난 칸의 화면 이름. 정상이면 `null`. */
  field: string | null;
  /** 고객에게 보여줄 한 문단. 정상이면 `null`. */
  note: string | null;
}

const OK: ExpireDaysEntryVerdict = { kind: 'runs', ok: true, field: null, note: null };

function bad(kind: ExpireDaysEntryKind, note: string): ExpireDaysEntryVerdict {
  return { kind, ok: false, field: FIELD, note };
}

/**
 * 폼이 **실제로 싣는 값**을 그대로 만든다 — `Math.max(1, Math.min(30, Number(raw)))`.
 * 갈라지면 문구가 거짓말이 된다(§178).
 */
export function expireDaysSentValue(raw: number | string | null | undefined): number {
  const n =
    raw === null || raw === undefined
      ? NaN
      : typeof raw === 'number'
        ? raw
        : Number(String(raw).trim());
  return Math.max(EXPIRE_DAYS_MIN, Math.min(EXPIRE_DAYS_MAX, n));
}

/** 빈칸인가 — `Number('')`·`Number('   ')` 이 0 이라 따로 센다. */
function isBlank(raw: number | string | null | undefined): boolean {
  if (raw === null || raw === undefined) return true;
  return typeof raw === 'string' && raw.trim() === '';
}

/**
 * 유효기간 칸이 등록되는 값인지, 그리고 ★화면에 적힌 그 일수로★ 등록되는지 판정한다.
 *
 * 이 칸은 토글이 없다 — 항상 실린다. 그래서 `off` 갈래가 없다.
 */
export function expireDaysEntryVerdict(
  raw: number | string | null | undefined,
): ExpireDaysEntryVerdict {
  const range = `${EXPIRE_DAYS_MIN}~${EXPIRE_DAYS_MAX}일`;
  const sent = expireDaysSentValue(raw);

  // ⑴ 빈칸 — 가장 나쁜 갈래다. 422 가 아니라 ★성공★ 하고 1일로 돈다.
  if (isBlank(raw)) {
    return bad(
      'shortened',
      `«${FIELD}»가 비어 있습니다 — 이대로 [등록]을 누르면 ${EXPIRE_DAYS_DEFAULT}일이 아니라 ` +
        `★${EXPIRE_DAYS_MIN}일★ 짜리로 등록되고, 하루 안에 진입 조건이 맞지 않으면 ` +
        `진입 전에 만료됩니다. ${range} 중에서 적으세요.`,
    );
  }

  // ⑵ 숫자로 안 읽힌다 — `NaN` 이 JSON `null` 로 실려 422 다.
  if (!Number.isFinite(sent)) {
    return bad(
      'not_number',
      `«${FIELD}»를 숫자로 읽을 수 없습니다 — 이대로 [등록]을 누르면 서버가 거절합니다. ` +
        `${range} 중에서 숫자만 적으세요.`,
    );
  }

  // ⑶ 소수 — 범위 안이어도 `int` 필드라 422 다.
  if (!Number.isInteger(sent)) {
    return bad(
      'not_integer',
      `«${FIELD}»는 정수만 등록됩니다 — 지금 실리는 값은 ${sent}일 이라 [등록]을 누르면 ` +
        `서버가 거절합니다. 소수점을 빼고 적으세요.`,
    );
  }

  // ⑷ 상한 넘침 — 조용히 30 으로 깎여 ★등록은 성공★ 한다.
  const typed = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (typed > EXPIRE_DAYS_MAX) {
    return bad(
      'capped',
      `«${FIELD}»는 최대 ${EXPIRE_DAYS_MAX}일까지만 등록됩니다 — 이대로 [등록]을 누르면 ` +
        `${typed}일이 아니라 ★${EXPIRE_DAYS_MAX}일★ 짜리로 등록됩니다. ` +
        `${EXPIRE_DAYS_MAX} 이하로 적으세요.`,
    );
  }

  // ⑸ 하한 아래 — `0`·`0.5`·`-3` 이 조용히 1 로 깎여 ★등록은 성공★ 한다.
  if (typed < EXPIRE_DAYS_MIN) {
    return bad(
      'shortened',
      `«${FIELD}»는 최소 ${EXPIRE_DAYS_MIN}일부터 등록됩니다 — 이대로 [등록]을 누르면 ` +
        `${typed}일이 아니라 ★${EXPIRE_DAYS_MIN}일★ 짜리로 등록되고, 하루 안에 진입 조건이 ` +
        `맞지 않으면 진입 전에 만료됩니다. ${range} 중에서 적으세요.`,
    );
  }

  return OK;
}

/** 폼 아래에 그대로 띄울 고지. 정상이면 `null`. */
export function expireDaysEntryNote(raw: number | string | null | undefined): string | null {
  return expireDaysEntryVerdict(raw).note;
}

/** 등록을 막아야 하는가 — 막을 때만 `true`. */
export function expireDaysEntryBlocks(raw: number | string | null | undefined): boolean {
  return !expireDaysEntryVerdict(raw).ok;
}
