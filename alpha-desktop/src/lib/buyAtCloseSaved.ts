// PC 매매화면 '전략' 탭 목록의 종가매수(`buy_at_close`) 고지 (2026-10-07)
//
// ★없던 사실이 아니다 — PC 에서 읽는 자리가 0곳이었다★ 목록 응답 `_to_dict` 는
// `buy_at_close` 와 `close_time_kst` 를 진작부터 싣는다
// (`app/api/routes/scheduled_strategy.py:266`·`:267`) 고, PC DTO 도 그 칸을
// **선언까지 해 두었다**(`api/backend.ts:1960`). 그런데 `buy_at_close` 를 읽는 PC 자리를
// 세니 등록 폼(`StrategyForm.tsx:441`·`:875`)·전략마켓 상세
// (`marketplaceBuyAtCloseRow.ts`)뿐이고, **한 전략을 그리는 세 화면**
// (`StrategyRunList`·`StrategyPanel`·`ScheduledStrategyPanel`)은 grep ★0건★ 이었다.
// 폰 카드는 2026-08-27 부터 적고 있다(`alpha-mobile/src/lib/buyAtCloseSaved.ts`).
//
// ★그래서 PC 로 보는 고객에게 무슨 일이 일어났는가(§178)★ 목록의 그 줄은
// 「감시중」 옆에 저장된 진입조건을 그대로 찍는다 — 예: `RSI 30 이하`
// (`StrategyRunList.tsx:835` 의 `scheduledEntryLabel`). 종가매수가 켜진 국내주식
// 전략에서 엔진은 **그 조건을 한 번도 평가하지 않는다** — 종가매수 분기가 진입을
// 실행하고 곧바로 `return` 한다(`app/engine/scheduled_strategy_engine.py:4417~`).
// 진입 가격(지정가)도 보지 않는다 —
// `_entry_ot = "market" if getattr(strategy, "buy_at_close", False) else "limit"`
// (`engine:2365~2366`). 즉 고객은 「RSI 30 에서 사는 전략이 감시 중」 이라고 읽지만
// 실제로는 **매일 마감 시각에 시장가로** 산다.
//
// ★'왜 아직 안 샀는지' 줄도 이 경우에는 비어 있다★ 엔진의 종가매수 분기는 개장일
// 창 밖이면 사유를 적고 돌아가지만, 그 문장은 「창이 아직 이르다」 뿐이라 **무엇으로
// 사는가**를 말하지 않는다. 서버도 이 전략에는 조건식 고지를 **일부러 끈다** —
// `not (d.get("buy_at_close") and d.get("asset_class") == "stock")`
// (`scheduled_strategy.py:456` · 「조건식이 없어도 매수는 나간다」). 즉 이 고지가
// 없으면 고객이 사실을 알 수 있는 자리가 PC 에 ★한 군데도 없다★.
//
// 근거(2026-10-07 · 소스로 셌다 · 추측 0건):
//  - 국내주식 전용 — `strategy.asset_class == "stock"` 일 때만 이 분기를 탄다
//    (`engine:4417`). ★백엔드는 자산군을 보지 않고 저장한다★ 등록 라우트는
//    `buy_at_close: bool = False` 로 받아(`scheduled_strategy.py:141`) 값을 그대로
//    싣는다 — 그래서 코인 전략에 `true` 가 저장돼 있을 수 있고, 그때 엔진은 그 값을
//    **무시하고** 진입 조건대로 돈다.
//  - 창: `_within_close_window(close_time_kst)` — [마감시각, 마감시각+15분] 안에서만
//    산다(`engine:4449` · 창 길이 기본값은 `engine:2791`).
//  - 휴장일에는 사지 않고 다음 개장일 같은 시각에 실행된다(`engine:4417~4448` —
//    `_kr_closed_reason()` 이 사유를 돌려주면 `_record_check` 뒤 `return`).
//  - 진입에만 관여한다 — 이 분기는 `status == "pending_entry"` 갈래 안에 있다
//    (`engine:4403`). 이미 산 전략에 「마감 시각에 삽니다」는 지난 이야기다.
//  - 매수정지(`buy_halted`)가 켜져 있으면 이 분기에 **닿지도 않는다**
//    (`engine:4403~4414` 가 먼저 `return`). 그 사실은 이 화면의 다른 한 벌
//    (`lib/strategyRunPausedSummary.buyHaltedLineText`)이 이미 적고 있으므로 여기서
//    두 번 말하지 않는다 — 새 낱말 0글자.
//  - 종가매도(`sell_at_close`)와는 **함께 못 쓴다** — 서버가 400 으로 거부한다
//    (`scheduled_strategy.py:1628`). 그래서 형제 고지(`sellAtCloseSaved`)와 이 고지가
//    같은 줄에 함께 서는 회는 없다.
//
// ★판정은 폰과 같은 한 벌이다★ 갈래 셋(`silent`·`ignored`·`runs`) · 창 길이 · 기본
// 시각 · 침묵 조건 · 시제를 폰 파일에서 그대로 옮겼다. 시험이 두 파일을 함께 읽어
// 어긋나면 빨개진다.
// ★문구는 등록 폼과 시제가 다르다★ 폼은 "이렇게 등록됩니다", 목록은 "이렇게 돌고
// 있습니다". 같은 파일에 합치면 한쪽을 고칠 때 다른 쪽이 말없이 따라 바뀐다.
// ★금액·수익을 한 글자도 말하지 않는다★ 언제 무엇이 도는가만 적는다(시험이 못 박는다).

/** 종가매수 창 길이(분) — 엔진 `_within_close_window` 의 기본값. 폰 파일과 같은 값이다. */
export const BUY_AT_CLOSE_SAVED_WINDOW_MIN = 15

/** 백엔드 `_to_dict` 가 값이 없을 때 내려주는 마감 시각. 폰 파일과 같은 값이다. */
export const BUY_AT_CLOSE_SAVED_DEFAULT_TIME = '15:20'

/**
 * ★매수 창이 여는 시각도 ⟪저장된 그대로⟫ 다 — 그 날 실제 마감을 보지 않는다★
 *
 * 엔진의 종가매수 발동은 **시각만** 본다 — `_within_close_window` →
 * `_within_close_time_only(close_time_kst, 15)` 가 `HH:MM` 을 그대로 쪼개
 * [마감시각, 마감시각+15분] 을 만들고, 그 앞의 `_kr_closed_reason()` 은
 * **주말·휴장일만** 거른다(`app/engine/scheduled_strategy_engine.py:2842`·`:2823`).
 * 그 파일이 그 날만 다른 시간표(`services/market_holidays.special_hours`)를 부르는
 * 자리는 ★0곳★ 이다(2026-10-09 소스로 셌다 — 형제 고지
 * `sellAtCloseSaved.SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE` 와 같은 셈이다).
 *
 * 그래서 **정규장 마감이 평소와 다른 거래일**에는 그 15분 창이 ⟪마감 즈음⟫ 이
 * 아니다 — 그 날 마감이 평소보다 늦으면 장 한가운데에서 시장가 매수가 나간다.
 * 휴장일은 이미 `runs` 꼬리가 말하고 있으므로, 여기서 말하는 것은
 * **열려 있지만 시간표가 다른 날**이다.
 *
 * ★청산 쪽과 한 글자도 다르지 않다★ 같은 사실을 두 말로 하면 상담이 갈라진다 —
 * 시험이 두 상수를 맞댄다. 그래도 **상수는 둘로 둔다** — 매수는 「삽니다」·청산은
 * 「청산합니다」 라서 한쪽 문구를 고칠 때 다른 쪽이 말없이 따라 바뀌면 안 된다.
 *
 * ★날짜·시각을 이 화면이 세지 않는다(§178)★ 어느 날이 그 날인지는 달력을 가진
 * 백엔드만 안다 — 여기 베끼면 해가 바뀔 때 낡는다. 이 문장에는 숫자가 ★0개★ 다.
 */
export const BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE =
  '정규장 마감이 평소와 다른 날에도 이 시각은 그대로입니다 — 그 날 실제 마감에 맞춰 바뀌지 않습니다.'

export type BuyAtCloseSavedKind =
  /** 할 말이 없다 — 꺼져 있거나, 구버전 서버가 값을 안 줬거나, 이미 진입이 끝났다. */
  | 'silent'
  /** 저장돼 있지만 국내주식이 아니라 엔진이 **무시한다** — 진입 조건대로 돈다. */
  | 'ignored'
  /** 돌고 있다 — 진입 조건이 평가되지 않는다는 사실을 말해 준다. */
  | 'runs'

export interface BuyAtCloseSavedInput {
  /** `s.buy_at_close`. 구버전 서버는 안 내려준다(`undefined`) — 그때는 침묵한다. */
  buyAtClose?: boolean | null
  /** `s.asset_class`. 종가매수는 `'stock'` 에서만 돈다. */
  assetClass?: string | null
  /** `s.status`. 진입 전(`pending_entry`)에만 할 이야기다. */
  status?: string | null
  /** `s.close_time_kst`. 이 시각부터 15분 안에 산다. */
  closeTimeKst?: string | null
  /** 이 화면에 **실제로 찍혀 있는** 진입조건 라벨. 안 주면 이름을 짚지 않는다. */
  entryConditionLabel?: string | null
}

export interface BuyAtCloseSavedVerdict {
  kind: BuyAtCloseSavedKind
  /** 목록에 그대로 띄울 한 문단. 할 말이 없으면 `null`. */
  note: string | null
}

export function buyAtCloseSavedVerdict(input: BuyAtCloseSavedInput): BuyAtCloseSavedVerdict {
  // ★모르는 것을 말하지 않는다★ 구버전 서버가 필드를 안 주면 `undefined` 다 —
  // 꺼졌다고도 켜졌다고도 단정하지 않고 침묵한다(§178). `'true'`·`1`·`{}` 도 참이
  // 아니다 — 없는 매수를 예고하지 않는다.
  if (input.buyAtClose !== true) {
    return { kind: 'silent', note: null }
  }

  // ★진입 전에만 말한다★ 종가매수는 **진입에만** 관여한다. 이미 산 전략
  // (`entered`)이나 끝난 전략에 "마감 시각에 삽니다" 는 지난 이야기다.
  // 반복매매 전략은 청산 뒤 다시 `pending_entry` 로 돌아오므로 그때 다시 뜬다.
  if (input.status !== 'pending_entry') {
    return { kind: 'silent', note: null }
  }

  if (input.assetClass !== 'stock') {
    return {
      kind: 'ignored',
      note:
        '이 전략에는 종가매수가 저장돼 있지만 국내주식이 아니라 돌지 않습니다 — ' +
        '위 진입조건대로 감시합니다.',
    }
  }

  const at = (input.closeTimeKst ?? '').trim() || BUY_AT_CLOSE_SAVED_DEFAULT_TIME
  const cond = (input.entryConditionLabel ?? '').trim()
  const condPart = cond
    ? `위 진입조건('${cond}')과 진입 가격은 평가되지 않습니다. `
    : '위 진입조건과 진입 가격은 평가되지 않습니다. '

  return {
    kind: 'runs',
    note:
      '종가매수로 돌고 있습니다 — ' +
      condPart +
      `${at} 부터 ${BUY_AT_CLOSE_SAVED_WINDOW_MIN}분 안에 시장가로 삽니다. ` +
      '휴장일에는 사지 않고 다음 개장일 같은 시각에 실행됩니다. ' +
      BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE,
  }
}

/** 이 전략에 종가매수 고지를 붙여야 하는가. */
export function buyAtCloseSavedApplies(input: BuyAtCloseSavedInput): boolean {
  return buyAtCloseSavedVerdict(input).kind !== 'silent'
}

/** 목록에 그대로 띄울 고지. 할 말이 없으면 `null`. */
export function buyAtCloseSavedNote(input: BuyAtCloseSavedInput): string | null {
  return buyAtCloseSavedVerdict(input).note
}
