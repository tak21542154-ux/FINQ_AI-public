// 폰 예약매매 폼의 **절반익절 칸**이 실제로 등록되는 값인지 판정한다 (2026-08-27)
//
// ★같은 폼의 보유선 칸과 같은 결함이다★ 짝은 `holdLineEntry.ts` 다.
// 판정 모양은 같지만 **한계값도 다르고 잘못 등록됐을 때 벌어지는 일도 다르다** —
// 보유선은 손절선에서 끊기고, 절반익절은 절반이 먼저 나가지 않고 전량이 나간다.
// 그래서 문구를 공유하지 않고 이 파일에 따로 적는다.
//
// ★폰 전용이다★ PC 폼은 `half_sell_pct: halfSellPct != null && halfSellPct >= 0.1
// ? halfSellPct : null` (`alpha-desktop/src/components/trading/StrategyForm.tsx:451`)
// 라 하한 미달이면 아예 안 싣는다 — 이 결함이 없다.
// 폰만 `half_sell_pct: halfSellEnabled ? Number(halfSellPct) : null`
// (`app/scheduled-new.tsx:332`) 로 **입력칸 문자열을 그대로** 보낸다.
// 그래서 `exitGate.ts` 처럼 PC 와 글자 대조하는 파일에 넣지 않는다
// (`scripts/check_qty_text_parity.py` 의 쌍을 늘리면 거짓 대조가 된다).
//
// 근거(2026-08-27 코드 실측):
//  - 백엔드는 `half_sell_pct: Optional[float] = Field(default=None, ge=0.1, le=100)`
//    (`app/api/routes/scheduled_strategy.py:105`) — 0·음수·0.1 미만·100 초과는 **422**.
//  - 폰 `onSubmit` 의 입력 검사에는 절반익절 칸이 **없다**(인스턴스·종목·진입값·
//    사이즈·동의·서명·보유선만 본다).
//  - `Number('') === 0` 이라 **칸을 지우면** 0 이 실려 422 가 나고, 고객은
//    서버 원문이 담긴 '등록 실패' 알림만 본다.
//  - ★더 나쁜 경우★ `Number('.') === NaN` 이고 `JSON.stringify({h:NaN})` 은
//    `{"h":null}` 이다(실측 — `Number('1,5')` 도 NaN 이다). 즉 **숫자로 안 읽히는
//    값은 조용히 null 로 실린다** — 절반익절 토글을 켜 둔 채 등록이 **성공하고**,
//    엔진은 `if strategy.half_sell_pct and not strategy.half_sold`
//    (`app/engine/scheduled_strategy_engine.py:3034`) 가 거짓이라 **절반매도를
//    한 번도 하지 않는다.** 화면은 켜졌다고 말하는데 등록된 전략에는 절반익절이
//    없고, 목표가에서 **전량**이 나간다.
//
// ★이 파일은 고객이 넣은 값을 몰래 바꾸지 않는다(§178)★ 반올림·보정해서 보내지
// 않는다 — 화면과 다른 전략이 등록되는 것이 애초에 이 결함이다.
// 무엇이 잘못됐고 무엇을 하면 되는지 **같은 화면에서 말하고**, 그대로면 막는다.
// ★금액·손익을 한 글자도 말하지 않는다★ 등록되는가 / 무엇이 도는가만 적는다.

/** 백엔드 `Field(ge=0.1, le=100)` — 이 밖은 서버가 422 로 거부한다. */
export const HALF_SELL_MIN_PCT = 0.1;
export const HALF_SELL_MAX_PCT = 100;

export type HalfSellEntryKind =
  /** 토글이 꺼져 있다 — `half_sell_pct: null` 이 실리고 절반익절이 없다(정상). */
  | 'off'
  /** 입력한 그대로 실리고 엔진이 이 선에서 절반을 먼저 판다(정상). */
  | 'runs'
  /** 칸이 비었다 → `Number('')===0` → 서버가 422 로 거부한다. */
  | 'empty'
  /** 숫자로 안 읽힌다 → `NaN` → JSON `null` → **절반익절 없이 등록된다.** */
  | 'not_number'
  /** 0·음수·0.1 미만·100 초과 → 서버가 422 로 거부한다. */
  | 'out_of_range';

export interface HalfSellEntryInput {
  /** 절반익절 토글(`halfSellEnabled`). */
  enabled: boolean;
  /** 절반익절 입력칸(`halfSellPct`) — 숫자 입력칸이라 문자열로 들어온다. */
  halfSellPct: number | string | null | undefined;
}

export interface HalfSellEntryVerdict {
  kind: HalfSellEntryKind;
  /** 이대로 등록해도 화면이 말하는 대로 도는가. */
  ok: boolean;
  /** 고객에게 보여줄 한 문단. 정상이면 `null`. */
  note: string | null;
}

/** 폼 문자열 → 숫자. 빈칸·공백은 폼이 실제로 보내는 값과 같게 `0` 이다. */
function asNumber(v: number | string | null | undefined): number {
  if (v === null || v === undefined) return NaN;
  if (typeof v === 'number') return v;
  const t = v.trim();
  if (t === '') return 0; // `Number('') === 0` — 폼이 보내는 값 그대로
  return Number(t);
}

/**
 * 절반익절 칸이 등록되는 값인지 판정한다.
 *
 * 토글이 꺼져 있으면 칸의 내용은 **보내지 않으므로** 무엇이 적혀 있든 정상이다
 * (`halfSellEnabled ? ... : null`).
 */
export function halfSellEntryVerdict(input: HalfSellEntryInput): HalfSellEntryVerdict {
  if (!input.enabled) return { kind: 'off', ok: true, note: null };

  const raw = typeof input.halfSellPct === 'string' ? input.halfSellPct.trim() : input.halfSellPct;
  if (raw === '' || raw === null || raw === undefined) {
    return {
      kind: 'empty',
      ok: false,
      note:
        '절반익절 칸이 비어 있습니다. 이대로 등록하면 서버가 거부합니다 ' +
        `(절반익절은 ${HALF_SELL_MIN_PCT}~${HALF_SELL_MAX_PCT}% 만 등록됩니다). ` +
        '값을 넣거나 절반 익절 토글을 끄세요 — 토글을 끄면 목표가에서 전량이 나갑니다.',
    };
  }

  const n = asNumber(raw);
  if (!Number.isFinite(n)) {
    return {
      kind: 'not_number',
      ok: false,
      note:
        `절반익절 값 "${String(raw)}" 을 숫자로 읽을 수 없습니다. ` +
        '이대로 등록하면 등록은 되지만 절반익절 없이 저장되고, 절반을 먼저 파는 일 ' +
        '없이 목표가에서 전량이 나갑니다. 숫자를 넣거나 토글을 끄세요.',
    };
  }

  if (n < HALF_SELL_MIN_PCT || n > HALF_SELL_MAX_PCT) {
    return {
      kind: 'out_of_range',
      ok: false,
      note:
        `절반익절은 ${HALF_SELL_MIN_PCT}~${HALF_SELL_MAX_PCT}% 만 등록됩니다 ` +
        `(넣은 값: ${n}). 이대로 등록하면 서버가 거부합니다. ` +
        '입력칸 왼쪽의 + 표시는 화면 표시라 부호를 같이 적지 않아도 됩니다.',
    };
  }

  return { kind: 'runs', ok: true, note: null };
}

/** 폼 아래에 그대로 띄울 고지. 정상이면 `null`. */
export function halfSellEntryNote(input: HalfSellEntryInput): string | null {
  return halfSellEntryVerdict(input).note;
}

/** 등록을 막아야 하는가 — 막을 때만 `true`. */
export function halfSellEntryBlocks(input: HalfSellEntryInput): boolean {
  return !halfSellEntryVerdict(input).ok;
}
