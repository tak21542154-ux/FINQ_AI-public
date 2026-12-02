// 폰 예약매매 폼의 **목표 수익률(TP)·손절률(SL) 두 칸**이 등록되는 값인지 판정한다
// (2026-10-16)
//
// ★폰 전용이다★ PC 폼은 두 칸을 `Math.abs(num(target)) || 2`·
// `Math.abs(num(cut)) || 1.5` 로 싣는다(`StrategyForm.tsx:1156`·`:1157`) —
// `NaN` 은 거짓이라 `||` 가 기본값을 대 준다. 폰만 `take_profit_pct: Number(tpPct)`·
// `stop_loss_pct: Number(slPct)` 로 **입력칸 문자열을 그대로** 보낸다
// (`app/scheduled-new.tsx` · `|| 기본값` 이 0곳이다). 그래서 PC 와 글자를 대조하는
// `exitGate.ts` 에 넣지 않는다 — 짝이 없는 판정이라 `check_qty_text_parity.py` 의
// 쌍을 늘리면 거짓 대조가 된다. 형제 `holdLineEntry.ts` 와 같은 까닭이다.
//
// ★근거(2026-10-16 실측 · 추측 0건)★
//  - `Number('.') === NaN` 이고 `JSON.stringify({t:NaN})` 은 `{"t":null}` 이다.
//  - 백엔드는 `take_profit_pct: float = 2.0` · `stop_loss_pct: float = 1.5`
//    (`app/api/routes/scheduled_strategy.py`) — `Optional` 이 **아니라서**
//    `null` 은 **422** 다(pydantic `float_type` · 실행해 확인했다).
//    ⇒ 등록 전체가 거부되고 고객은 서버 원문이 담긴 '등록 실패' 알림만 본다.
//  - 폰 `handleSubmit` 의 입력 검사에는 이 두 칸이 **없었다** — 형제 칸
//    (차수 물타기·절반익절·보유선·자동보유선·마감 시각·반복매매·분할·유효기간)은
//    전부 제 몫의 앞문을 갖고 있는데 이 둘만 0줄이었다.
//
// ★왜 ⚠️ 줄이 있는데도 막아야 하는가 — 그 줄이 ⟪다른 말⟫ 을 한다(§178)★
// 같은 화면의 `exitGate.exitGateNotes` 는 `NaN` 을 `0` 과 **한 갈래로 묶어**
// (`Number.isNaN(tp) || tp === 0` → `tp_off`) 「…익절이 실행되지 않습니다 —
// **등록돼도** 이익이 얼마가 나든 자동으로 팔지 않습니다」 라고 적는다.
// 빈칸(`Number('')===0`)에는 참이지만 `NaN` 에는 **거짓**이다 — 그 회는 아예
// 등록되지 않는다. 이 파일은 그 한 갈래만 떼어 바로잡는다.
// (`exitGate.ts` 는 PC 와 글자 단위로 대조되는 사본이라 손대지 않았다.)
//
// ★이 파일은 고객이 넣은 값을 몰래 바꾸지 않는다(§178)★ `|| 2` 로 고쳐 보내지
// 않는다 — 화면과 다른 전략이 등록되는 것은 그 나름의 결함이다. 무엇이 잘못됐고
// 무엇을 하면 되는지 **같은 화면에서 말하고**, 그대로면 막는다.
// ★금액·손익을 한 글자도 말하지 않는다★ 등록되는가 / 무엇이 도는가만 적는다.

/** 어느 칸이 숫자가 아닌가. 빈칸·0·음수는 이 파일의 몫이 아니다(`exitGate` 가 말한다). */
export type ExitPctEntryKind =
  /** 두 칸 다 숫자로 읽힌다 — 등록은 나간다(값의 옳고 그름은 `exitGate` 몫). */
  | 'runs'
  /** 목표 수익률(TP) 칸이 숫자가 아니다 → `null` 로 실려 서버가 422 로 거부한다. */
  | 'tp_not_number'
  /** 손절률(SL) 칸이 숫자가 아니다 → `null` 로 실려 서버가 422 로 거부한다. */
  | 'sl_not_number'
  /** 두 칸 다 숫자가 아니다. */
  | 'both_not_number';

export interface ExitPctEntryInput {
  /** 목표 수익률 입력칸(`tpPct`) — 숫자 입력칸이라 문자열로 들어온다. */
  takeProfitPct: number | string | null | undefined;
  /** 손절률 입력칸(`slPct`) — 숫자 입력칸이라 문자열로 들어온다. */
  stopLossPct: number | string | null | undefined;
}

export interface ExitPctEntryVerdict {
  kind: ExitPctEntryKind;
  /** 이대로 등록하면 등록이 서버에 받아들여지는가. */
  ok: boolean;
  /** 고객에게 보여줄 한 문단. 정상이면 `null`. */
  note: string | null;
}

/**
 * 폼 문자열 → 폼이 **실제로 보내는** 값. 빈칸은 `Number('') === 0` 그대로다.
 * (0 은 이 파일이 막는 값이 아니다 — `exitGate.tp_off`/`sl_off` 가 말한다.)
 */
function sentNumber(v: number | string | null | undefined): number {
  if (v === null || v === undefined) return NaN;
  if (typeof v === 'number') return v;
  return Number(v.trim());
}

/** 그 칸이 `null` 로 실리는가 — `JSON.stringify(NaN) === 'null'` 이다. */
function sentAsNull(v: number | string | null | undefined): boolean {
  return !Number.isFinite(sentNumber(v));
}

/** 알림에 넣을 때 빈칸이 ⟪보이지 않는 글자⟫ 가 되지 않게 그대로 감싼다. */
function shown(v: number | string | null | undefined): string {
  if (v === null || v === undefined) return '(없음)';
  return `"${String(v)}"`;
}

const WHAT_HAPPENS =
  '이대로 등록하면 서버가 빈 값으로 받아 등록 자체가 거부됩니다 — ' +
  '바로 위 ⚠️ 줄과 달리 전략이 저장되지 않습니다.';

export function exitPctEntryVerdict(input: ExitPctEntryInput): ExitPctEntryVerdict {
  const tpBad = sentAsNull(input.takeProfitPct);
  const slBad = sentAsNull(input.stopLossPct);

  if (tpBad && slBad) {
    return {
      kind: 'both_not_number',
      ok: false,
      note:
        `목표 수익률(TP) ${shown(input.takeProfitPct)} 와 ` +
        `손절률(SL) ${shown(input.stopLossPct)} 를 숫자로 읽을 수 없습니다. ` +
        `${WHAT_HAPPENS} 부호 없이 2 · 1.5 처럼 입력하세요.`,
    };
  }
  if (tpBad) {
    return {
      kind: 'tp_not_number',
      ok: false,
      note:
        `목표 수익률(TP) 값 ${shown(input.takeProfitPct)} 를 숫자로 읽을 수 없습니다. ` +
        `${WHAT_HAPPENS} 부호 없이 2 처럼 입력하세요.`,
    };
  }
  if (slBad) {
    return {
      kind: 'sl_not_number',
      ok: false,
      note:
        `손절률(SL) 값 ${shown(input.stopLossPct)} 를 숫자로 읽을 수 없습니다. ` +
        `${WHAT_HAPPENS} 부호 없이 1.5 처럼 입력하세요.`,
    };
  }
  return { kind: 'runs', ok: true, note: null };
}

/** 폼 아래에 그대로 띄울 고지. 정상이면 `null`. */
export function exitPctEntryNote(input: ExitPctEntryInput): string | null {
  return exitPctEntryVerdict(input).note;
}

/** 등록을 막아야 하는가 — 막을 때만 `true`. */
export function exitPctEntryBlocks(input: ExitPctEntryInput): boolean {
  return !exitPctEntryVerdict(input).ok;
}
