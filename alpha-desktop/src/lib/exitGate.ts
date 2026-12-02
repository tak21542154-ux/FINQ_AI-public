/**
 * 예약매매 **목표 수익률(TP)·손절률(SL) 입력**이 엔진에서 실제로 도는 값인지 판정한다.
 *
 * 근거(2026-08-27 코드 실측). 실엔진은 두 조건을 이렇게 평가한다 —
 * `alpha-backend/app/engine/scheduled_strategy_engine.py:536,545`
 *   `if change_pct >= (strategy.take_profit_pct or 999): return "take_profit"`
 *   `elif change_pct <= -abs(strategy.stop_loss_pct or 999): return "stop_loss"`
 * 즉 값이 **0 이면 `or 999` 가 걸려 그 조건은 영원히 평가되지 않는다.** 등록 폼
 * (`ScheduledStrategyPanel.tsx`)은 두 칸을 `Number(tp)`·`Number(sl)` 로 그대로
 * 보내는데 `Number('') === 0` 이고, 백엔드 `take_profit_pct`·`stop_loss_pct` 에는
 * `Field(ge=...)` 제약이 **없어**(`api/routes/scheduled_strategy.py:93-94` —
 * 바로 아래 `half_sell_pct`(ge=0.1)·`hold_line_pct`(ge=0.1) 와 다르다) 422 도
 * 나지 않는다. **칸을 지우면 손절 없는 포지션이 등록되고, 어느 화면에도 그 말이 없었다.**
 *
 * ★30일 미리보기는 정반대로 돈다★ 같은 값으로 `scheduled_preview.py:464,468` 은
 *   `if (high - entry)/entry*100 >= params.take_profit_pct:  # TP
 *    elif (low - entry)/entry*100 <= -abs(params.stop_loss_pct):  # SL`
 * 라 `or 999` 가 없다 — 0 이면 진입 다음 봉에서 `high >= entry`(또는 `low <= entry`)
 * 가 사실상 항상 참이라 **곧바로 '익절'/'손절' 로 끊긴 것으로 계산된다.**
 * 고객은 미리보기에서 청산되는 것을 보고 등록하는데, 실엔진은 그 조건을 아예
 * 안 본다. 두 화면이 **같은 입력으로 반대 결과**를 말하던 자리다.
 *
 * ★음수★ 손절은 `-abs()` 라 `-1.5` 도 `1.5` 와 똑같이 돈다(엔진이 부호를 붙인다).
 * 목표는 `abs()` 가 없어 음수면 `change_pct >= -N` 이 진입 직후부터 참 —
 * **수익이 나기 전에 곧바로 '익절' 청산**된다.
 *
 * ★이 파일은 문구만 만든다★ 고객이 넣은 값을 몰래 바꾸지 않는다(§178). 폼은
 * 입력한 그대로 보내고, 무슨 일이 벌어지는지를 같은 화면에 적을 뿐이다.
 */

export type ExitGateReason =
  /** 목표가 0·빈칸 → 엔진의 `or 999` 로 익절이 영원히 안 걸린다. */
  | 'tp_off'
  /** 목표가 음수 → 진입 직후부터 조건이 참이라 곧바로 '익절' 청산된다. */
  | 'tp_negative'
  /** 손절이 0·빈칸(보유선도 없음) → 손절이 영원히 안 걸린다. */
  | 'sl_off'
  /** 손절이 음수 → 엔진이 `-abs()` 로 같은 크기로 돌린다(꺼지지 않는다). */
  | 'sl_negative'

/** 폼 입력값. 숫자 입력칸이라 문자열로 들어온다(빈칸은 `''`). */
export interface ExitGateInput {
  takeProfitPct: number | string | null | undefined
  stopLossPct: number | string | null | undefined
  /**
   * 보유선(`hold_line_pct`). 엔진은 이 값이 0보다 크면 **손절선 대신** 이 선으로
   * 끊는다(`scheduled_strategy_engine.py:541-546` 의 `if/elif`). 그때 손절 0 은
   * 결함이 아니라 안 쓰는 칸이다 — `sl_off` 를 내지 않는다.
   * PC 예약매매 폼에는 보유선 칸이 없어 항상 비어 있고, 폰 폼에는 있다.
   */
  holdLinePct?: number | string | null
  /**
   * 절반익절(`half_sell_pct`). 엔진은 이 값이 있으면 평단 대비 **+값% 에서 먼저
   * 절반을 팔고 남은 수량을 계속 들고 간다**
   * (`scheduled_strategy_engine.py:4822-4823` 「절반매도: 평단 대비 +half_sell_pct
   * 도달 + 아직 절반매도 안 했으면 절반 청산(보유 계속)」) — 미리보기가 세는
   * ⟪전량 한 번에 청산⟫ 과 체결 수량부터 다르다.
   *
   * ★판정(`exitGateReasons`)은 이 값을 ⟪안 쓴다⟫★ 절반을 먼저 팔아도 남은 수량의
   * 목표·손절은 그대로 도므로 `tp_off`·`sl_off` 는 그 전략에도 참이다 —
   * 이 칸은 미리보기 고지(`exitPreviewMismatchNote`)만 쓴다.
   *
   * ★안 주면 종전 그대로★ 절반익절 칸이 없는 폼(PC 예약매매)은 이 값을 안 준다
   * (`undefined`) — 그때는 종전과 한 글자도 다르지 않다. 폰 폼에는 있다.
   */
  halfSellPct?: number | string | null
  /**
   * ★자동보유선(`auto_hold_enabled`)을 켠 채 등록하면 ⟪목표⟫ 쪽을 말하지 않는다★
   * 엔진은 그 가지 끝에서 `return` 으로 **정규 매도 로직을 통째로 건너뛴다**
   * (`app/engine/scheduled_strategy_engine.py:4820` 「자동보유선 관리 중 — 정규
   * 매도 로직 스킵」) ⇒ `_check_exit_condition` 의 `take_profit` 문이 **한 번도
   * 불리지 않는다.** 그 전략에 「음수로 넣으면 진입 직후부터 조건이 충족돼 곧바로
   * 익절 청산됩니다」 는 ★거짓★ 이고, 「0 이라 익절이 실행되지 않습니다 … 0보다
   * 크게 입력하세요」 는 앞은 우연히 참이지만 **그 길이 ★거짓★** 이다 — 0보다 크게
   * 넣고 등록해도 그 전략에서는 그 칸이 안 돈다.
   *
   * ★★손절 쪽은 ⟪그대로 말한다⟫ — 세어 보고 적는다(§178)★★ 자동보유선 가지 ★안에도★
   * 급락 안전장치가 있어 `if strategy.stop_loss_pct and profit_pct <=
   * -abs(strategy.stop_loss_pct)` 로 ★같은 값·같은 `-abs()`★ 를 쓴다
   * (`scheduled_strategy_engine.py:4815`) ⇒ `sl_off`·`sl_negative` 두 마디는 그
   * 전략에도 참이다. 0 으로 두면 급락에도 끊지 않는다.
   *
   * ★판정(`exitGateReasons`)은 ⟪안 바꾼다⟫ — 미리보기 고지가 그 값을 쓴다★
   * 30일 미리보기(`app/engine/scheduled_preview.py`)는 `auto_hold` grep ★0건★
   * 이라 자동보유선을 아예 모델링하지 않는다(2026-10-14 에 셌다) ⇒ 목표 0 으로
   * 자동보유선을 켠 회에도 「미리보기는 0을 '진입 직후 곧바로 충족' 으로 계산하고
   * 실제 엔진은 그 조건을 아예 평가하지 않는다」 는 ★여전히 참★ 이다.
   * 그래서 이 칸은 ★등록 폼 문구(`exitGateNotes`)만★ 조용히 만든다.
   *
   * ★안 주면 종전 그대로★ 자동보유선 칸이 없는 폼(PC 예약매매)은 이 값을 안 준다
   * (`undefined`) — 그때는 종전과 한 글자도 다르지 않다(서버 기본값도 `False`).
   * 저장된 전략 쪽 형제는 `ExitSavedInput.autoHoldEnabled` 다.
   */
  autoHoldEnabled?: boolean | null
}

/** 폼 문자열을 엔진이 받는 값으로 — 빈칸·공백은 `Number('')===0` 과 같게 0 이다. */
function asNumber(v: number | string | null | undefined): number {
  if (v === null || v === undefined) return NaN
  const n = Number(typeof v === 'string' ? v.trim() : v)
  return Number.isFinite(n) ? n : NaN
}

/** 보유선이 실제로 켜졌는가 — 엔진과 같은 판정(`hold_line and hold_line > 0`). */
function holdLineOn(input: ExitGateInput): boolean {
  const h = asNumber(input.holdLinePct)
  return h > 0
}

/**
 * 절반익절이 실제로 켜졌는가. 엔진 판정은 `if strategy.half_sell_pct`(참/거짓)인데
 * 그 칸은 백엔드가 `ge=0.1` 로 막아(`api/routes/scheduled_strategy.py`) 음수·0 이
 * 저장될 수 없다 ⇒ **0보다 큰가**로 센다.
 */
function halfSellOn(input: ExitGateInput): boolean {
  const h = asNumber(input.halfSellPct)
  return h > 0
}

/**
 * 무엇이 잘못됐는가. **여러 개가 동시에 참일 수 있다**(목표·손절은 서로 다른 칸이라
 * 둘 다 비면 둘 다 안 돈다) — 그래서 하나가 아니라 목록이다.
 * 제대로 넣었으면 빈 배열 — ★정상 입력의 화면은 한 글자도 바뀌지 않는다.★
 */
export function exitGateReasons(input: ExitGateInput): ExitGateReason[] {
  const out: ExitGateReason[] = []
  const tp = asNumber(input.takeProfitPct)
  const sl = asNumber(input.stopLossPct)
  if (Number.isNaN(tp) || tp === 0) out.push('tp_off')
  else if (tp < 0) out.push('tp_negative')
  if (Number.isNaN(sl) || sl === 0) {
    if (!holdLineOn(input)) out.push('sl_off')
  } else if (sl < 0) out.push('sl_negative')
  return out
}

/** 이 입력이 목표·손절 **둘 다** 엔진에서 의도대로 도는가. */
export function exitRunsAsEntered(input: ExitGateInput): boolean {
  return exitGateReasons(input).length === 0
}

/**
 * 등록 폼에 띄울 줄들. 아직 입력칸이 눈앞에 있으므로 **그 자리를 고치라고** 말한다.
 *
 * ★금액·손익을 한 글자도 말하지 않는다★ 이 폼의 1회 투입은 계약 수·잔고 비율일 수
 * 있고, 손절이 없을 때 얼마를 잃는지는 아무도 모른다(§178). 엔진 코드만으로 참인
 * 사실 — 도는가/언제 도는가 — 만 적는다.
 */
export function exitGateNotes(input: ExitGateInput): string[] {
  //: 자동보유선을 켠 채 등록하면 엔진이 정규 익절 분기에 한 번도 닿지 않는다 —
  //:   ⟪목표⟫ 두 마디만 뺀다(`ExitGateInput.autoHoldEnabled` 머리말). 손절 쪽은
  //:   그 가지 ⟪안⟫ 의 급락 안전장치가 같은 값을 쓰므로 그대로 말한다.
  const autoHold = input.autoHoldEnabled === true
  return exitGateReasons(input)
    .filter((r) => !(autoHold && (r === 'tp_off' || r === 'tp_negative')))
    .map((r) => {
      switch (r) {
        case 'tp_off':
          return '목표 수익률(TP)이 0(빈칸 포함)이라 익절이 실행되지 않습니다 — 등록돼도 이익이 얼마가 나든 자동으로 팔지 않습니다. 0보다 크게 입력하세요.'
        case 'tp_negative':
          return '목표 수익률(TP)을 음수로 넣으면 진입 직후부터 조건이 충족돼 곧바로 익절 청산됩니다. 부호 없이 2 처럼 입력하세요.'
        case 'sl_off':
          return '손절률(SL)이 0(빈칸 포함)이라 손절이 실행되지 않습니다 — 등록돼도 얼마나 내려가든 자동으로 끊지 않습니다. 0보다 크게 입력하세요.'
        case 'sl_negative':
          return '손절률(SL)의 부호는 엔진이 붙입니다 — 음수로 넣어도 꺼지지 않고 같은 크기로 손절됩니다. 부호 없이 1.5 처럼 입력하세요.'
      }
    })
}

/**
 * **30일 미리보기 결과 옆**에 띄울 한 줄. 폼 문구와 달리 '이 숫자를 믿지 마라' 는
 * 말이라 자리가 다르다.
 *
 * 목표·손절이 0 일 때 뜬다 — 그때 미리보기(`scheduled_preview.py:464,468`)와
 * 실엔진(`scheduled_strategy_engine.py:536,545`)이 **다른 규칙**으로 돌기 때문이다.
 * 음수는 두 곳이 같은 규칙이라 여기서는 침묵한다(폼 문구가 이미 말한다).
 *
 * ★자동보유선(`auto_hold_enabled`)을 켠 전략은 ⟪값이 무엇이든⟫ 먼저 말한다★
 * 미리보기 엔진은 `auto_hold` grep **0건**이라 자동보유선을 아예 모델링하지 않는다
 * (2026-10-14 에 셌다) ⇒ 폼 기본값(목표 2.0 · 손절 1.5)으로 돌려도 **그 전략의
 * 성적이 아니다** — 미리보기는 「목표 2% 에서 전량 청산」 으로 계산하는데 실엔진은
 * 그 가지 끝에서 `return` 으로 정규 매도를 통째로 건너뛰고
 * (`scheduled_strategy_engine.py:4820`) 계단식 부분매도 + 직전 목표가(플로어)
 * 전량청산으로 돈다. 종전에는 **그 사실을 적는 화면이 0곳**이었다.
 * ★한 줄만 낸다★ 0 판정보다 앞에 세워 ⟪두 벌의 말⟫ 이 되지 않게 한다 — 결론
 * (「아래 결과는 등록될 전략의 것이 아니다」)이 같고, 손절 0 은 폼 문구(`sl_off`)가
 * 그대로 말한다.
 *
 * ★숫자를 손대지 않는다★ 백엔드가 준 결과는 그대로 두고 무엇이 달랐는지만 적는다.
 */
export function exitPreviewMismatchNote(input: ExitGateInput): string | null {
  //: 자동보유선을 켠 회는 아래 0 판정보다 ★먼저★ 선다 — 미리보기가 그 전략을
  //:   ⟪끈 것⟫ 으로 치고 돌렸으므로 값이 무엇이든 결과가 그 전략의 것이 아니다.
  if (input.autoHoldEnabled === true) {
    return `자동보유선을 켠 전략인데 이 미리보기는 자동보유선을 아예 모릅니다 — 끈 것으로 치고 목표 수익률·손절률·트레일링만으로 돌렸습니다. 실제 엔진은 이 전략을 계단식 부분매도와 직전 목표가(플로어) 전량청산으로 돌리고 그 목표·트레일링은 한 번도 평가하지 않습니다. 아래 청산 시점·결과는 등록될 전략의 것이 아닙니다.`
  }
  //: ★보유선·절반익절도 미리보기가 ⟪아예 모른다⟫★ `scheduled_preview.py` 의
  //:   `hold_line` grep ★0건★ · `half_sell` grep ★0건★ 이다(2026-10-14 에 셌다).
  //:   그래서 자동보유선과 ⟪같은 꼴⟫ 로 0 판정보다 먼저 서고, 값이 무엇이든 뜬다.
  //:   ★자동보유선 분기보다는 뒤★ — 자동보유선을 켜면 엔진이 그 가지 끝에서
  //:   `return` 으로 정규 매도를 건너뛰어(`scheduled_strategy_engine.py:4820`)
  //:   보유선·절반익절을 ★한 번도 평가하지 않는다★ ⇒ 그 회는 위 한 줄만 맞다.
  const holdOn = holdLineOn(input)
  const halfOn = halfSellOn(input)
  if (holdOn || halfOn) {
    const which = holdOn && halfOn ? '보유선과 절반익절을' : holdOn ? '보유선을' : '절반익절을'
    const engine = [
      holdOn
        ? '실제 엔진은 손절률 대신 보유선 아래에서 끊고 그 손절률은 한 번도 평가하지 않습니다.'
        : '',
      halfOn
        ? '실제 엔진은 평단 대비 +절반익절% 에 닿으면 먼저 절반만 팔고 남은 수량을 계속 들고 갑니다.'
        : '',
    ]
      .filter(Boolean)
      .join(' ')
    return `${which} 켠 전략인데 이 미리보기는 ${holdOn && halfOn ? '둘 다' : '그것을'} 아예 모릅니다 — 끈 것으로 치고 목표 수익률·손절률·트레일링만으로 한 번에 전량 청산한 것으로 돌렸습니다. ${engine} 아래 청산 시점·결과는 등록될 전략의 것이 아닙니다.`
  }
  const reasons = exitGateReasons(input)
  const tpOff = reasons.includes('tp_off')
  const slOff = reasons.includes('sl_off')
  if (!tpOff && !slOff) return null
  const which = tpOff && slOff ? '목표 수익률(TP)과 손절률(SL)이' : tpOff ? '목표 수익률(TP)이' : '손절률(SL)이'
  return `${which} 0(빈칸 포함)이라 이 미리보기는 실제 엔진과 다른 규칙으로 돌았습니다 — 미리보기는 0을 '진입 직후 곧바로 충족' 으로 계산하고, 실제 엔진은 그 조건을 아예 평가하지 않습니다. 아래 청산 시점·결과는 등록될 전략의 것이 아닙니다.`
}

// ── 이미 저장된 전략 ──────────────────────────────────────────────────────────

/**
 * 서버가 내려준 **저장된 예약매매 전략**의 목표·손절 값.
 *
 * ★폼 입력과 판정이 다르다★ 폼에서는 빈칸이 `Number('')===0` 이라 '꺼짐' 이지만,
 * 저장된 전략에서 `null`·`undefined` 는 **구버전 서버가 그 필드를 안 내려준 것**이라
 * 0 인지 아닌지 알 수 없다. 모르는 것을 '안 돈다' 고 단정하지 않는다(§178) —
 * 그때는 침묵한다.
 */
export interface ExitSavedInput {
  takeProfitPct: number | string | null | undefined
  stopLossPct: number | string | null | undefined
  /** 보유선. 0보다 크면 엔진이 손절선 **대신** 이 선으로 끊으므로 손절 0 은 결함이 아니다. */
  holdLinePct?: number | string | null
  /**
   * ★자동보유선(`auto_hold_enabled`)을 켠 전략에는 ⟪목표⟫ 쪽을 판정하지 않는다★
   * 엔진은 그 가지 끝에서 `return` 으로 **정규 매도 로직을 통째로 건너뛴다**
   * (`app/engine/scheduled_strategy_engine.py:4820` 「자동보유선 관리 중 — 정규
   * 매도 로직 스킵」) ⇒ `_check_exit_condition` 의 `take_profit` 문이 **한 번도
   * 불리지 않는다.** 그 전략에 「음수로 저장돼 있어 진입 직후부터 조건이
   * 충족됩니다 — 곧바로 익절 청산됩니다」 는 ★거짓★ 이고, 「0 이라 익절이
   * 실행되지 않습니다」 는 우연히 참이지만 그 줄이 가리키는 길(취소하고 0보다
   * 크게 다시 등록)이 ★거짓★ 이다 — 0보다 크게 넣어도 그 전략에서는 안 돈다.
   * 실제로 도는 것(부분매도·플로어 전량청산)은 같은 화면 바로 아래
   * `AutoHoldBadge` 두 줄이 이미 글자로 적는다 ⇒ 여기서 다시 적지 않는다.
   *
   * ★★손절 쪽은 ⟪그대로 센다⟫ — 세어 보고 적는다(§178)★★ 자동보유선 가지 안에도
   * 급락 안전장치가 있어 `if strategy.stop_loss_pct and profit_pct <=
   * -abs(strategy.stop_loss_pct)` 로 ★같은 값·같은 `-abs()`★ 를 쓴다
   * (`scheduled_strategy_engine.py:4815`) ⇒ `sl_off`·`sl_negative` 는 그 전략에도
   * 참이다. 자동보유선 배지도 「손절만 병행」 이라고 적는다.
   *
   * ★안 주면 종전 그대로★ 마켓 템플릿·구버전 서버는 이 값을 안 준다(`undefined`)
   * — 그때는 종전과 한 글자도 다르지 않게 판정한다(서버도 기본값 `False` 다).
   * 형제 `trailingSavedGateReason`(`lib/trailingGate.ts`)과 ★같은 한 줄★ 이다.
   */
  autoHoldEnabled?: boolean | null
}

/** 서버 값 → 숫자. 안 내려준 값(`null`·`undefined`·`''`)은 `null` — 판정하지 않는다. */
function savedNumber(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined) return null
  const s = typeof v === 'string' ? v.trim() : v
  if (s === '') return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

/**
 * 저장된 전략의 목표·손절이 엔진에서 실제로 도는가 — 안 도는 것만 목록으로.
 *
 * ★제대로 등록한 고객(기본값 2.0/1.5)의 화면은 한 글자도 안 바뀐다★ 빈 배열이다.
 */
export function exitSavedGateReasons(s: ExitSavedInput): ExitGateReason[] {
  const out: ExitGateReason[] = []
  const tp = savedNumber(s.takeProfitPct)
  const sl = savedNumber(s.stopLossPct)
  //: 자동보유선이 켜진 전략은 엔진이 정규 익절 분기에 한 번도 닿지 않는다 —
  //:   목표 쪽은 통째로 침묵한다(`ExitSavedInput.autoHoldEnabled` 머리말).
  //:   손절 쪽은 급락 안전장치가 같은 값을 쓰므로 아래에서 그대로 센다.
  if (tp !== null && s.autoHoldEnabled !== true) {
    if (tp === 0) out.push('tp_off')
    else if (tp < 0) out.push('tp_negative')
  }
  if (sl !== null) {
    if (sl === 0) {
      if ((savedNumber(s.holdLinePct) ?? 0) <= 0) out.push('sl_off')
    } else if (sl < 0) out.push('sl_negative')
  }
  return out
}

/** 이 전략에 아래 문구를 붙여야 하는가. */
export function exitSavedGateApplies(s: ExitSavedInput): boolean {
  return exitSavedGateReasons(s).length > 0
}

/**
 * 예약매매 **목록**에 띄울 한 줄 — 자리가 좁아 사실만 짧게 적는다.
 *
 * ★왜 필요한가★ 목록은 `TP +{tp}% / SL -{sl}%` 를 그대로 찍어서 0 으로 저장된
 * 전략을 **`SL -0%`** 로 보여준다 — '본전에서 끊는다' 로 읽히는데 엔진은 그 조건을
 * 아예 평가하지 않는다(`scheduled_strategy_engine.py:536,545` 의 `or 999`).
 * 등록 폼은 이미 말하는데(`a417ddc1`) 등록한 뒤에는 어느 화면도 말하지 않았다.
 *
 * 여러 개가 동시에 참일 수 있어(목표·손절은 서로 다른 칸이다) ` · ` 로 잇는다.
 *
 * ★금액·손익을 한 글자도 말하지 않는다★(§178) — 도는가/언제 도는가만 적는다.
 */
export function exitSavedGateShort(s: ExitSavedInput): string | null {
  const parts = exitSavedGateReasons(s).map((r) => {
    switch (r) {
      case 'tp_off':
        return '목표 수익률 0 — 익절이 실행되지 않음'
      case 'tp_negative':
        return '목표 수익률이 음수 — 진입 직후 곧바로 익절 청산됨'
      case 'sl_off':
        return '손절률 0 — 손절이 실행되지 않음'
      case 'sl_negative':
        return '손절률이 음수 — 꺼지지 않고 같은 크기로 손절됨'
    }
  })
  return parts.length > 0 ? parts.join(' · ') : null
}

/**
 * 같은 사실의 **한 문단** — 목록의 `title`(툴팁)로 단다.
 *
 * ★등록 폼(`exitGateNotes`)과 문장을 나눠 쓰는 이유★ 폼에는 아직 입력칸이 있어
 * 그 자리를 고치라고 말할 수 있다. 이미 저장된 전략에는 그 칸이 없으므로
 * `trailingSavedGateNote` 와 같이 **취소·재등록**을 가리킨다.
 */
export function exitSavedGateNote(s: ExitSavedInput): string | null {
  const parts = exitSavedGateReasons(s).map((r) => {
    switch (r) {
      case 'tp_off':
        return '목표 수익률(TP)이 0 으로 저장돼 있어 익절이 실행되지 않습니다 — 이익이 얼마가 나든 이 전략은 자동으로 팔지 않습니다.'
      case 'tp_negative':
        return '목표 수익률(TP)이 음수로 저장돼 있어 진입 직후부터 조건이 충족됩니다 — 수익이 나기 전에 곧바로 익절 청산됩니다.'
      case 'sl_off':
        return '손절률(SL)이 0 으로 저장돼 있어 손절이 실행되지 않습니다 — 얼마나 내려가든 이 전략은 자동으로 끊지 않습니다. 목록의 `SL -0%` 는 본전에서 끊는다는 뜻이 아닙니다.'
      case 'sl_negative':
        return '손절률(SL)이 음수로 저장돼 있지만 꺼지지 않습니다 — 엔진이 부호를 붙여 같은 크기의 하락에서 손절합니다.'
    }
  })
  if (parts.length === 0) return null
  return `${parts.join(' ')} 값을 바꾸려면 이 전략을 취소하고 다시 등록하세요.`
}

// ── 보유선이 켜진 전략은 손절선으로 안 끊는다 ────────────────────────────────

/**
 * 저장된 전략에서 **엔진이 실제로 끊는 아래쪽 선**의 표기를 만든다.
 *
 * ★왜 필요한가(2026-08-27 코드 실측)★ 엔진은 보유선이 0보다 크면 손절선을
 * **평가조차 하지 않는다** — `scheduled_strategy_engine.py:541-546`
 *   `if hold_line and hold_line > 0:  if change_pct <= -abs(hold_line): "hold_line_stop"`
 *   `elif change_pct <= -abs(stop_loss_pct or 999): "stop_loss"`
 * 인데 예약매매 목록(PC `ScheduledStrategyPanel.tsx` · 폰 `scheduled.tsx`)은
 * `SL -{stop_loss_pct}%` 를 그대로 찍었다. 폰 등록 폼(`scheduled-new.tsx:313,324`)은
 * 보유선을 켜도 손절률을 **같이** 보내므로, 보유선 -5% / 손절 1.5% 로 등록한 고객의
 * 목록에는 **`SL -1.5%`** 가 뜬다 — 엔진은 -5% 에서 끊는데 화면은 -1.5% 라고 말한다.
 * 얼마에서 끊기는지를 틀리게 말하는 자리라 돈이 걸려 있다.
 *
 * 전략 운용 목록(`StrategyRunList.tsx:336-338`)·전략 패널은 이미 나눠 찍는다 —
 * 예약매매 목록에만 그 짝이 없었다.
 *
 * ★저장된 숫자를 손대지 않는다★ 어느 쪽을 찍을지만 고르고, 값은 서버가 준 그대로다
 * (음수 손절도 `-abs()` 로 도는 사실은 `exitSavedGateNote` 가 따로 말한다).
 */
export interface ExitSavedCutInput {
  stopLossPct: number | string | null | undefined
  /** 보유선. 0보다 크면 엔진이 손절선 **대신** 이 선으로 끊는다. */
  holdLinePct?: number | string | null
}

/**
 * 엔진이 손절선 대신 보유선으로 끊는가 — 엔진과 **같은 판정**(`hold_line and hold_line > 0`).
 *
 * ★`!= null` 이 아니다★ 0·음수로 저장된 보유선에서 엔진은 손절선으로 되돌아간다.
 * 안 내려준 필드(`null`·`undefined`)도 마찬가지로 손절선이다 — 구버전 서버에서
 * 보유선을 지어내지 않는다(§178).
 */
export function exitSavedCutsAtHoldLine(s: ExitSavedCutInput): boolean {
  const h = savedNumber(s.holdLinePct)
  return h !== null && h > 0
}

/**
 * 목록 매도조건 줄의 아래쪽 표기 — `보유선 -5%` 또는 `SL -1.5%`.
 *
 * ★찍는 부호는 엔진과 같이 `abs` 다★ 엔진은 두 선을 모두 `change_pct <= -abs(...)`
 * 로 평가하므로(`scheduled_strategy_engine.py:541-545`) 손절 `-1.5` 도 `1.5` 와
 * **같은 자리**에서 끊는다. 그런데 이 줄은 `-{stop_loss_pct}%` 를 그대로 찍어
 * 음수로 저장된 전략을 **`SL --1.5%`** 로 보여줬다 — 엔진이 -1.5% 에서 끊는데
 * 화면은 부호가 겹쳐 어디서 끊는지 읽을 수 없는 말을 했다. 보유선도 마찬가지로
 * 음수 저장이면 `보유선 --5%` 였다.
 * 크기는 `exitSavedCutPct` 한 곳에서 고른다 — 예상 청산가를 계산하는 화면
 * (전략 운용 목록·전략 패널)과 **같은 함수**라 두 화면이 갈라지지 않는다.
 *
 * ★저장된 숫자를 손대지 않는다★ 값이 음수로 들어간 사실은 `exitSavedGateNote` 가
 * 따로 말한다 — 여기서 숨기지 않는다(§178).
 */
export function exitSavedCutText(s: ExitSavedCutInput): string {
  const head = exitSavedCutsAtHoldLine(s) ? '보유선' : 'SL'
  const pct = exitSavedCutPct(s)
  // 서버가 손절률을 안 내려주면 몇 %인지 모른다 — 아는 척하지 않는다(§178).
  return pct === null ? `${head} -?` : `${head} -${pct}%`
}

/**
 * 아래쪽 선의 **이름** — 엔진이 끊는 선을 부른다. `보유선` 또는 `손절`.
 *
 * ★`hold_line_pct != null` 로 고르면 안 된다★ 0·음수로 저장된 보유선에서 엔진은
 * 손절선으로 되돌아가는데(`exitSavedCutsAtHoldLine` 주석 참조) 그렇게 고른 화면은
 * 여전히 '보유선' 이라고 부른다. 전략 운용 목록·전략 패널이 그랬다.
 */
export function exitSavedCutLabel(s: ExitSavedCutInput): '보유선' | '손절' {
  return exitSavedCutsAtHoldLine(s) ? '보유선' : '손절'
}

/**
 * 엔진이 실제로 끊는 아래쪽 선의 **크기(%)**. 모르면 `null`(아는 척하지 않는다 §178).
 *
 * ★저장된 숫자를 손대지 않는다 — 찍는 부호만 엔진과 같이 `abs` 다★ 엔진은
 * `change_pct <= -abs(...)` 로 평가하므로 손절 `-1.5` 도 `1.5` 와 같은 자리에서
 * 끊는다. 그런데 화면은 `-{stop_loss_pct}%` 를 그대로 찍어 `--1.5%` 가 됐고,
 * 그 값으로 계산한 '예상 손절가' 는 `평단 × (1 - (-1.5)/100)` 이라 **평단보다
 * 위**에 찍혔다 — 손절가가 진입가보다 높다고 말하던 자리다.
 * 값 자체가 잘못 들어간 사실은 `exitSavedGateNote` 가 따로 말한다(여기서 숨기지 않는다).
 */
export function exitSavedCutPct(s: ExitSavedCutInput): number | null {
  if (exitSavedCutsAtHoldLine(s)) {
    const h = savedNumber(s.holdLinePct)
    return h === null ? null : Math.abs(h)
  }
  const sl = savedNumber(s.stopLossPct)
  return sl === null ? null : Math.abs(sl)
}

/** 위 크기를 화면 표기로 — `-5%`, 모르면 `-?%`. */
export function exitSavedCutPctText(s: ExitSavedCutInput): string {
  const p = exitSavedCutPct(s)
  return p === null ? '-?%' : `-${p}%`
}

// ── 목록 매도조건 줄의 위쪽 표기(목표 수익률) ────────────────────────────────

/** 서버가 내려준 저장된 전략의 목표 수익률. */
export interface ExitSavedTpInput {
  takeProfitPct: number | string | null | undefined
}

/**
 * 목록 매도조건 줄의 **위쪽 표기** — `TP +2%`.
 *
 * ★아래쪽 선과 성격이 다르다★ 엔진의 익절 조건에는 `abs` 가 **없다** —
 * `scheduled_strategy_engine.py:536` 의 `if change_pct >= (take_profit_pct or 999)`.
 * 그래서 음수 목표는 진입 직후부터 조건이 참이라 **진짜로 곧바로 익절 청산된다.**
 * 손절처럼 `abs` 로 찍으면 거짓말이 된다 — 부호는 그대로 두고, 화면이
 * `TP +{take_profit_pct}%` 로 `+` 를 덧붙이던 탓에 생기던 **`TP +-2%`** 만 없앤다
 * (PC `ScheduledStrategyPanel.tsx` · 폰 `scheduled.tsx`, 두 목록 공통).
 *
 * ★저장된 숫자를 손대지 않는다★ 음수로 저장된 사실은 같은 화면의
 * `exitSavedGateShort`·`exitSavedGateNote` 가 지금까지대로 따로 말한다(§178).
 *
 * ★0 은 그대로 `TP +0%` 다★ 엔진의 `or 999` 로 익절이 아예 안 걸리는 값인데,
 * 그 사실은 `exitSavedGateShort`('목표 수익률 0 — 익절이 실행되지 않음')가 말한다.
 * 아래쪽 선의 `SL -0%` 와 같은 규칙이다 — 표기에서 숨기지 않는다.
 */
export function exitSavedTpText(s: ExitSavedTpInput): string {
  const tp = savedNumber(s.takeProfitPct)
  // 서버가 목표 수익률을 안 내려주면 몇 %인지 모른다 — 아는 척하지 않는다(§178).
  if (tp === null) return 'TP ?'
  return `TP ${exitSavedTpPctText(s)}`
}

/**
 * 목표 수익률의 **크기(%)**. 모르면 `null`(아는 척하지 않는다 §178).
 *
 * ★아래쪽 선(`exitSavedCutPct`)과 달리 `abs` 를 씌우지 않는다★ 엔진의 익절 조건은
 * `change_pct >= (take_profit_pct or 999)` 로 **`abs` 가 없다**
 * (`scheduled_strategy_engine.py:536`). 음수 목표는 진입 직후부터 조건이 참이라
 * 진짜로 곧바로 익절 청산된다 — `abs` 로 찍으면 '+2% 에서 판다' 는 거짓말이 된다.
 */
export function exitSavedTpPct(s: ExitSavedTpInput): number | null {
  return savedNumber(s.takeProfitPct)
}

/**
 * 위 크기를 **머리말 없는** 화면 표기로 — `+2%`·`-2%`, 모르면 `?%`.
 *
 * 아래쪽 선의 `exitSavedCutPctText` 와 같은 자리다. `TP ` 머리말 없이 크기만 찍는
 * 화면들이 쓴다 — 전략 운용 목록(`StrategyRunList.tsx`)·전략 패널(`StrategyPanel.tsx`)·
 * 마켓 상세(PC `TemplateDetailModal.tsx` · 폰 `marketplace.ts`)·
 * 공유 모달(`ShareTemplateModal.tsx`). 이 화면들은 `+${take_profit_pct}%` 를 그대로
 * 찍어 음수로 저장된 목표를 **`+-2%`** 로 보여줬다.
 */
export function exitSavedTpPctText(s: ExitSavedTpInput): string {
  const tp = exitSavedTpPct(s)
  if (tp === null) return '?%'
  return tp < 0 ? `${tp}%` : `+${tp}%`
}

// ── 전략 패널의 '예상 목표가' ────────────────────────────────────────────────

/** 엔진이 익절로 끊는 자리의 **성격**. */
export type ExitSavedTpKind =
  /** 평단 위 한 가격에서 끊는다 — 목표 > 0. */
  | 'price'
  /** 진입 직후 곧바로 끊는다 — 목표 < 0(조건이 평단에서 이미 참). */
  | 'immediate'
  /** 익절이 아예 안 걸린다 — 목표 0(엔진의 `or 999`). */
  | 'never'
  /** 서버가 목표를 안 내려줬다 — 모른다(§178). */
  | 'unknown'

/**
 * 엔진의 익절 조건을 **그대로** 성격으로 나눈다 —
 * `scheduled_strategy_engine.py:536` 의 `if change_pct >= (take_profit_pct or 999)`.
 *
 * ★`or 999` 를 빠뜨리면 안 된다★ 목표 `0` 은 파이썬에서 거짓이라 999% 로 바뀐다.
 * 즉 익절이 **영원히 안 걸린다**. 그런데 화면은 `평단 × (1 + 0/100)` = 평단을
 * '목표' 라고 찍었다 — 본전에서 판다는 말이 되는데 엔진은 팔지 않는다.
 *
 * ★음수는 `abs` 가 아니다★ 아래쪽 선(`exitSavedCutPct`)과 달리 익절에는 `abs` 가
 * 없어 목표 `-2` 는 진입 시점(`change_pct = 0`)에 이미 `0 >= -2` 로 참이다.
 * 곧 다음 평가에서 **평단 근처 아무 가격에나** 청산된다 — 평단 아래 9,800원이 아니다.
 */
export function exitSavedTpKind(s: ExitSavedTpInput): ExitSavedTpKind {
  const tp = exitSavedTpPct(s)
  if (tp === null) return 'unknown'
  if (tp > 0) return 'price'
  if (tp < 0) return 'immediate'
  return 'never'
}

/**
 * 엔진이 익절로 끊는 **예상 가격**. 가격이 아닌 경우(진입 직후·익절 없음·모름)와
 * 체결 전(평단 0)은 `null` — 아래쪽 선의 `cutPrice` 와 같은 규칙이다.
 *
 * ★왜 필요한가(2026-08-27 코드 실측)★ 전략 패널이 `평단 × (1 + take_profit_pct/100)`
 * 를 그대로 계산했다(`StrategyPanel.tsx:200`). 평단 10,000원에서 실제로 찍히던 것:
 * · 목표 `-2` → **9,800원**(평단 **아래**를 '목표' 라고 불렀다). 엔진은 진입 직후
 *   평단 근처에서 판다 — 찍히는 가격이 엔진이 파는 자리가 아니다.
 * · 목표 `0` → **10,000원**(=평단). 엔진은 `or 999` 로 **아예 안 판다.**
 * 예상 손절가를 `exitSavedCutPct` 로 옮긴 것(`c6d9cc6e`)과 같은 자리다.
 *
 * ★반올림하지 않는다★ 호가가 1원(1달러) 미만인 코인은 자릿수를 여기서 깎으면
 * 목표가가 통째로 0 이 된다 — 자릿수는 `scheduledPriceText` 가 정한다.
 */
export function exitSavedTpPrice(avgPrice: number, s: ExitSavedTpInput): number | null {
  if (!Number.isFinite(avgPrice) || avgPrice <= 0) return null
  if (exitSavedTpKind(s) !== 'price') return null
  const tp = exitSavedTpPct(s)
  return tp === null ? null : avgPrice * (1 + tp / 100)
}

/**
 * 가격이 **아닐 때** 그 자리에 대신 찍을 짧은 말. 가격이거나 모르면 `null`
 * (모르면 화면이 지금까지대로 `—` 를 찍는다 — 아는 척하지 않는다 §178).
 *
 * 같은 사실을 `exitSavedGateShort` 가 한 문장으로 이미 말하고 있다. 여기서는
 * **가격을 적는 자리**라 가격이 아니라는 것만 짧게 말한다.
 */
export function exitSavedTpPriceNote(s: ExitSavedTpInput): string | null {
  switch (exitSavedTpKind(s)) {
    case 'immediate':
      return '진입 직후'
    case 'never':
      return '익절 없음'
    default:
      return null
  }
}
