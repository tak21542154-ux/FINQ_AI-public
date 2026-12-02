// 폰 예약매매 폼의 **자동보유선 세 칸**이 실제로 등록되는 값인지 판정한다 (2026-09-03)
//
// ★폰 전용이다★ PC 폼(`alpha-desktop/.../StrategyForm.tsx:600~603`)은 세 값을
// `Math.max(0.1, Math.abs(num(autoFirst)) || 3)` 처럼 **고쳐서** 싣는다. 폰은 그렇게
// 하지 않는다 — 화면과 다른 전략이 등록되는 것이 이 계열 결함의 뿌리라(§178),
// 무엇이 잘못됐고 무엇을 하면 되는지 **같은 화면에서 말하고** 그대로면 막는다.
// 그래서 `check_qty_text_parity.py` 의 PC-폰 대조 쌍에 넣지 않는다(짝이 없다).
//
// 근거(2026-09-03 코드 실측):
//  - 백엔드 Create 는 세 칸이 **Optional 이 아니다** —
//    `auto_hold_first_pct: float = Field(default=3.0, ge=0.1, le=100)`,
//    `auto_hold_step_pct: float = Field(default=3.0, ge=0.1, le=100)`,
//    `auto_hold_scale_pct: float = Field(default=30.0, ge=1, le=100)`
//    (`app/api/routes/scheduled_strategy.py:114~116`). 범위 밖도 `null` 도 **422** 다.
//  - `Number('') === 0` 이라 **칸을 지우면** 0 이 실려 422, 고객은 서버 원문이 담긴
//    '등록 실패' 알림만 본다(보유선 칸에서 이미 겪은 그대로 —
//    `src/lib/holdLineEntry.ts`).
//  - `Number('.')` 은 `NaN` 이고 `JSON.stringify({x:NaN})` 은 `{"x":null}` 이다.
//    세 칸은 Optional 이 아니라 **여기서는 조용히 통과하지 않고 422 로 막힌다** —
//    보유선 칸보다는 낫지만, 고객이 읽을 수 있는 말은 여전히 없다.
// ★금액·손익을 한 글자도 말하지 않는다★ 등록되는가 / 무엇이 도는가만 적는다.

/** 백엔드 `Field(ge=0.1, le=100)` — 첫 목표가·상향 스텝. */
export const AUTO_HOLD_PCT_MIN = 0.1;
export const AUTO_HOLD_PCT_MAX = 100;
/** 백엔드 `Field(ge=1, le=100)` — 매도비중만 하한이 다르다. */
export const AUTO_HOLD_SCALE_MIN = 1;
export const AUTO_HOLD_SCALE_MAX = 100;

export type AutoHoldEntryKind =
  /** 토글이 꺼져 있다 — 세 칸을 안 보내고 엔진도 이 규칙을 안 돈다(정상). */
  | 'off'
  /** 세 칸 다 그대로 실리고 엔진이 이 규칙으로 판다(정상). */
  | 'runs'
  /** 칸이 비었다 → `Number('')===0` → 서버가 422 로 거부한다. */
  | 'empty'
  /** 숫자로 안 읽힌다 → `NaN` → JSON `null` → 서버가 422 로 거부한다. */
  | 'not_number'
  /** 범위 밖 → 서버가 422 로 거부한다. */
  | 'out_of_range';

export interface AutoHoldEntryInput {
  /** 자동보유선 토글(`autoHoldEnabled`). */
  enabled: boolean;
  /** 첫 목표가 %(`autoHoldFirst`) — 숫자 입력칸이라 문자열로 들어온다. */
  firstPct: number | string | null | undefined;
  /** 상향 스텝 %(`autoHoldStep`). */
  stepPct: number | string | null | undefined;
  /** 매도비중 %(`autoHoldScale`). */
  scalePct: number | string | null | undefined;
}

export interface AutoHoldEntryVerdict {
  kind: AutoHoldEntryKind;
  /** 이대로 등록해도 화면이 말하는 대로 도는가. */
  ok: boolean;
  /** 문제가 난 칸의 화면 이름. 정상이면 `null`. */
  field: '첫 목표가' | '상향 스텝' | '매도비중' | null;
  /** 고객에게 보여줄 한 문단. 정상이면 `null`. */
  note: string | null;
}

interface FieldSpec {
  label: '첫 목표가' | '상향 스텝' | '매도비중';
  raw: number | string | null | undefined;
  min: number;
  max: number;
}

function trimmed(v: number | string | null | undefined): number | string | null | undefined {
  return typeof v === 'string' ? v.trim() : v;
}

/**
 * 자동보유선 세 칸이 등록되는 값인지 판정한다. 화면 순서(첫 목표가 → 상향 스텝 →
 * 매도비중)로 보고 **처음 걸리는 칸 하나**만 말한다.
 *
 * 토글이 꺼져 있으면 세 칸을 **보내지 않으므로** 무엇이 적혀 있든 정상이다.
 */
export function autoHoldEntryVerdict(input: AutoHoldEntryInput): AutoHoldEntryVerdict {
  if (!input.enabled) return { kind: 'off', ok: true, field: null, note: null };

  const specs: FieldSpec[] = [
    { label: '첫 목표가', raw: trimmed(input.firstPct), min: AUTO_HOLD_PCT_MIN, max: AUTO_HOLD_PCT_MAX },
    { label: '상향 스텝', raw: trimmed(input.stepPct), min: AUTO_HOLD_PCT_MIN, max: AUTO_HOLD_PCT_MAX },
    { label: '매도비중', raw: trimmed(input.scalePct), min: AUTO_HOLD_SCALE_MIN, max: AUTO_HOLD_SCALE_MAX },
  ];

  for (const s of specs) {
    const range = `${s.min}~${s.max}%`;
    if (s.raw === '' || s.raw === null || s.raw === undefined) {
      return {
        kind: 'empty',
        ok: false,
        field: s.label,
        note:
          `자동보유선 «${s.label}» 칸이 비어 있습니다. 이대로 등록하면 서버가 거부합니다 ` +
          `(${s.label}는 ${range} 만 등록됩니다). 값을 넣거나 자동보유선 토글을 끄세요 — ` +
          '토글을 끄면 목표선·손절선이 그대로 돕니다.',
      };
    }
    const n = Number(s.raw);
    if (!Number.isFinite(n)) {
      return {
        kind: 'not_number',
        ok: false,
        field: s.label,
        note:
          `자동보유선 «${s.label}» 값 "${String(s.raw)}" 을 숫자로 읽을 수 없습니다. ` +
          '이대로 등록하면 서버가 거부합니다. 숫자를 넣거나 토글을 끄세요.',
      };
    }
    if (n < s.min || n > s.max) {
      return {
        kind: 'out_of_range',
        ok: false,
        field: s.label,
        note:
          `자동보유선 «${s.label}»는 ${range} 만 등록됩니다 (넣은 값: ${n}). ` +
          '이대로 등록하면 서버가 거부합니다.',
      };
    }
  }

  return { kind: 'runs', ok: true, field: null, note: null };
}

/** 폼 아래에 그대로 띄울 고지. 정상이면 `null`. */
export function autoHoldEntryNote(input: AutoHoldEntryInput): string | null {
  return autoHoldEntryVerdict(input).note;
}

/** 등록을 막아야 하는가 — 막을 때만 `true`. */
export function autoHoldEntryBlocks(input: AutoHoldEntryInput): boolean {
  return !autoHoldEntryVerdict(input).ok;
}
