// 폰 예약매매 **목록**의 종가매수(`buy_at_close`) 고지 (2026-08-27)
//
// ★등록 전에는 말하고 등록 후에는 침묵하고 있었다★ 직전 회차(`ef4f5bb8`)가 폰 등록
// 폼에 종가매수 토글과 고지(`buyAtCloseEntry.ts`)를 넣었다. 그런데 등록을 마치면
// 목록 화면은 이 사실을 **한 글자도** 말하지 않는다 — `buy_at_close` 는 폰 DTO 에
// 아예 없었고(`client.ts`), 목록은 저장된 진입조건을 그대로 찍는다
// (`app/(tabs)/scheduled.tsx:283` 의 `scheduledEntryLabel`).
//
// ★그 줄이 거짓말이 된다(§178)★ 종가매수가 켜진 전략에서 엔진은 진입 조건을
// **한 번도 평가하지 않는다** — 종가매수 분기가 진입을 실행하고 곧바로 `return` 한다
// ("종가매수 모드는 일반 진입조건을 평가하지 않는다",
// `alpha-backend/app/engine/scheduled_strategy_engine.py:2836`). 진입 가격(지정가)도
// 보지 않는다 — `_entry_ot = "market" if buy_at_close else "limit"`(`engine:1580-1581`).
// 그래서 목록에 `진입조건  RSI 30 이하` 만 떠 있으면 고객은 RSI 30 에서 사는 전략이
// 돌고 있다고 읽는다. 실제로는 매일 마감 시각에 시장가로 산다.
//
// ★'왜 아직 안 샀는지' 줄도 이 경우에는 비어 있다★ 엔진의 종가매수 분기는 창 밖이면
// `_record_check` 없이 그대로 `return` 한다(휴장일에 마감 시각을 지났을 때만 남긴다,
// `engine:2815-2823`). 즉 목록의 '점검 진단' 은 이 전략에 대해 아무 말도 하지 않는다 —
// 이 고지가 없으면 고객이 사실을 알 수 있는 자리가 폰에 한 군데도 없다.
//
// 근거(2026-08-27 코드 실측):
//  - 백엔드 `_to_dict` 가 이미 내려준다 — `"buy_at_close": bool(...)`,
//    `"close_time_kst": getattr(s, "close_time_kst", "15:20")`
//    (`app/api/routes/scheduled_strategy.py:242,243`). 폰만 버리고 있었다.
//  - 창: `_within_close_window(close_time_kst, 15)` — [마감시각, 마감시각+15분]
//    안에서만 산다(`engine:1878-1884`).
//  - 휴장일에는 사지 않고 다음 개장일 같은 시각에 실행된다(`engine:2815-2823`).
//  - 국내주식 전용: `strategy.asset_class == "stock"` 일 때만 이 분기를 탄다(`engine:2813`).
//    ★백엔드는 자산군을 보지 않고 저장한다★ (`scheduled_strategy.py:891` 은 값을 그대로
//    싣는다) — 그래서 코인 전략에 `true` 가 저장돼 있을 수 있고, 그때 엔진은 이 값을
//    무시하고 진입 조건대로 돈다.
//
// ★문구는 폼(`buyAtCloseEntry.ts`)과 같은 사실을 말하되 시제가 다르다★ 폼은 "이렇게
// 등록됩니다", 목록은 "이렇게 돌고 있습니다". 같은 파일에 합치면 한쪽 문구를 고칠 때
// 다른 쪽이 말없이 따라 바뀐다.
// ★금액·수익을 한 글자도 말하지 않는다★ 언제 무엇이 도는가만 적는다.

/** 종가매수 창 길이(분) — 엔진 `_within_close_window` 의 기본값. */
export const BUY_AT_CLOSE_SAVED_WINDOW_MIN = 15;

/** 백엔드 `_to_dict` 가 값이 없을 때 내려주는 마감 시각. */
export const BUY_AT_CLOSE_SAVED_DEFAULT_TIME = '15:20';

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
  '정규장 마감이 평소와 다른 날에도 이 시각은 그대로입니다 — 그 날 실제 마감에 맞춰 바뀌지 않습니다.';

export type BuyAtCloseSavedKind =
  /** 할 말이 없다 — 꺼져 있거나, 구버전 서버가 값을 안 줬거나, 이미 진입이 끝났다. */
  | 'silent'
  /** 저장돼 있지만 국내주식이 아니라 엔진이 **무시한다** — 진입 조건대로 돈다. */
  | 'ignored'
  /** 돌고 있다 — 진입 조건이 평가되지 않는다는 사실을 말해 준다. */
  | 'runs';

export interface BuyAtCloseSavedInput {
  /** `s.buy_at_close`. 구버전 서버는 안 내려준다(`undefined`) — 그때는 침묵한다. */
  buyAtClose?: boolean | null;
  /** `s.asset_class`. 종가매수는 `'stock'` 에서만 돈다. */
  assetClass?: string | null;
  /** `s.status`. 진입 전(`pending_entry`)에만 할 이야기다. */
  status?: string | null;
  /** `s.close_time_kst`. 이 시각부터 15분 안에 산다. */
  closeTimeKst?: string | null;
  /** 목록이 이미 찍고 있는 진입조건 라벨(`scheduledEntryLabel(...)`). */
  entryConditionLabel?: string | null;
}

export interface BuyAtCloseSavedVerdict {
  kind: BuyAtCloseSavedKind;
  /** 목록에 그대로 띄울 한 문단. 할 말이 없으면 `null`. */
  note: string | null;
}

export function buyAtCloseSavedVerdict(input: BuyAtCloseSavedInput): BuyAtCloseSavedVerdict {
  // ★모르는 것을 말하지 않는다★ 구버전 서버가 필드를 안 주면 `undefined` 다 —
  // 꺼졌다고도 켜졌다고도 단정하지 않고 침묵한다(§178).
  if (input.buyAtClose !== true) {
    return { kind: 'silent', note: null };
  }

  // ★진입 전에만 말한다★ 종가매수는 **진입에만** 관여한다. 이미 산 전략
  // (`entered`)이나 끝난 전략에 "마감 시각에 삽니다" 는 지난 이야기다.
  // 반복매매 전략은 청산 뒤 다시 `pending_entry` 로 돌아오므로 그때 다시 뜬다.
  if (input.status !== 'pending_entry') {
    return { kind: 'silent', note: null };
  }

  if (input.assetClass !== 'stock') {
    return {
      kind: 'ignored',
      note:
        '이 전략에는 종가매수가 저장돼 있지만 국내주식이 아니라 돌지 않습니다 — ' +
        '위 진입조건대로 감시합니다.',
    };
  }

  const at = (input.closeTimeKst ?? '').trim() || BUY_AT_CLOSE_SAVED_DEFAULT_TIME;
  const cond = (input.entryConditionLabel ?? '').trim();
  const condPart = cond
    ? `위 진입조건('${cond}')과 진입 가격은 평가되지 않습니다. `
    : '위 진입조건과 진입 가격은 평가되지 않습니다. ';

  return {
    kind: 'runs',
    note:
      '종가매수로 돌고 있습니다 — ' +
      condPart +
      `${at} 부터 ${BUY_AT_CLOSE_SAVED_WINDOW_MIN}분 안에 시장가로 삽니다. ` +
      '휴장일에는 사지 않고 다음 개장일 같은 시각에 실행됩니다. ' +
      BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE,
  };
}

/** 이 전략에 종가매수 고지를 붙여야 하는가. */
export function buyAtCloseSavedApplies(input: BuyAtCloseSavedInput): boolean {
  return buyAtCloseSavedVerdict(input).kind !== 'silent';
}

/** 목록에 그대로 띄울 고지. 할 말이 없으면 `null`. */
export function buyAtCloseSavedNote(input: BuyAtCloseSavedInput): string | null {
  return buyAtCloseSavedVerdict(input).note;
}
