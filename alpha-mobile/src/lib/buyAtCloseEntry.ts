// 폰 예약매매 폼의 **종가매수(`buy_at_close`)** 판정 (2026-08-27)
//
// ★폰에는 이 기능이 아예 없었다★ 백엔드 스키마에도(`scheduled_strategy.py:120,191`)
// 엔진에도(`scheduled_strategy_engine.py:2813-2836`) 있고 PC 폼에는 체크박스가 있는데
// (`alpha-desktop/src/components/trading/StrategyForm.tsx:795`), 폰 폼은 이 칸을
// 보내지 않아 **항상 False** 였다 — 폰만 쓰는 고객은 종가매수 전략을 등록할 길이 없었다.
//
// 근거(2026-08-27 코드 실측):
//  - 창: `_within_close_window(close_time_kst, 15)` — [마감시각, 마감시각+15분] 안에서만
//    산다(`engine:1878-1884`). 창 밖이면 대기한다(늦은 시각 오매수 방지).
//  - 휴장일: `_kr_closed_reason()` 이 있으면 **사지 않고** "다음 개장일 HH:MM 에
//    실행됩니다" 를 화면에 남긴다(`engine:2815-2823`).
//  - ★진입 조건을 보지 않는다★ 종가매수 분기는 진입을 실행한 뒤 `return` 한다 —
//    "종가매수 모드는 일반 진입조건을 평가하지 않는다"(`engine:2836`). 고객이 고른
//    RSI·MACD·가격 조건은 **한 번도 평가되지 않는다.**
//  - ★진입 가격(지정가)도 보지 않는다★ `_entry_ot = "market" if buy_at_close else "limit"`
//    (`engine:1580-1581`) — 종가매수는 언제나 시장가다.
//  - 국내주식 전용: `strategy.asset_class == "stock"` 일 때만 이 분기를 탄다(`engine:2813`).
//  - 종가매도와 함께 켤 수 없다: 켜면 서버가 400 으로 거부한다
//    ("종가매수와 종가매도는 함께 사용할 수 없습니다", `scheduled_strategy.py:811-812`).
//    폼은 PC 와 같이 두 토글을 **상호배타**로 두어 그 400 에 닿지 않게 한다.
//
// ★고객이 고른 것이 조용히 무시되는 것을 말한다(§178)★ 종가매수를 켠 채 'RSI≤30' 을
// 골라 두면 폼은 그 조건을 그대로 보내고 목록에도 그렇게 보이는데, 엔진은 보지 않는다.
// 말해 주지 않으면 고객은 RSI 30 에서 사는 전략을 등록한 줄 안다.
// ★금액·수익을 한 글자도 말하지 않는다★ 언제 무엇이 도는가만 적는다.

export type BuyAtCloseKind =
  /** 종가매수 꺼짐 — 할 말이 없다. */
  | 'off'
  /** 켜 뒀지만 국내주식 인스턴스가 아니라 **등록에는 실리지 않는다**. */
  | 'dropped'
  /** 켜져서 그대로 등록된다 — 무엇이 무시되는지 말해 준다. */
  | 'runs';

export interface BuyAtCloseEntryInput {
  /** 인스턴스 자산군(`assetClass`). 종가매수는 `'stock'` 에서만 돈다. */
  assetClass: string;
  /** 종가매수 토글(`buyAtClose`). */
  buyAtClose: boolean;
  /** 진입 조건 라벨(`ENTRY_TYPES` 의 `label`) — 무엇이 무시되는지 이름으로 적는다. */
  entryConditionLabel?: string | null;
  /** 마감 시각 입력칸(`closeTime`) — 종가매수는 이 시각부터 15분 안에 산다. */
  closeTime?: string | null;
}

export interface BuyAtCloseEntryVerdict {
  kind: BuyAtCloseKind;
  /** 이 값이 등록 몸통에 `true` 로 실리는가. */
  sent: boolean;
  /** 고객에게 보여줄 한 문단. 할 말이 없으면 `null`. */
  note: string | null;
}

/** 종가매수 창 길이(분). 엔진 `_within_close_window` 의 기본값. */
export const BUY_AT_CLOSE_WINDOW_MIN = 15;

export function buyAtCloseEntryVerdict(input: BuyAtCloseEntryInput): BuyAtCloseEntryVerdict {
  if (!input.buyAtClose) {
    return { kind: 'off', sent: false, note: null };
  }

  if (input.assetClass !== 'stock') {
    return {
      kind: 'dropped',
      sent: false,
      note:
        '종가매수가 켜져 있지만 이 인스턴스는 국내주식이 아니라 등록에는 실리지 ' +
        '않습니다. 종가매수는 국내주식에서만 돕니다 — 국내주식 인스턴스로 바꾸거나, ' +
        '이대로 등록하면 종가매수 없이 진입 조건대로만 돕니다.',
    };
  }

  const at = (input.closeTime ?? '').trim() || '15:20';
  const cond = (input.entryConditionLabel ?? '').trim();
  const condPart = cond
    ? `위에서 고른 진입 조건('${cond}')과 진입 가격은 보지 않습니다. `
    : '위에서 고른 진입 조건과 진입 가격은 보지 않습니다. ';

  return {
    kind: 'runs',
    sent: true,
    note:
      '종가매수가 켜져 있습니다 — ' +
      condPart +
      `${at} 부터 ${BUY_AT_CLOSE_WINDOW_MIN}분 안에 시장가로 삽니다. ` +
      '휴장일에는 사지 않고 다음 개장일 같은 시각에 실행됩니다.',
  };
}

/** 폼에 그대로 띄울 고지. 할 말이 없으면 `null`. */
export function buyAtCloseEntryNote(input: BuyAtCloseEntryInput): string | null {
  return buyAtCloseEntryVerdict(input).note;
}

/**
 * 등록 몸통에 실을 `buy_at_close` 값.
 *
 * ★국내주식이 아니면 `false` 다★ 엔진이 `asset_class == "stock"` 에서만 이 분기를
 * 타므로(`engine:2813`), 다른 자산군에 `true` 를 실으면 화면에는 켜졌다고 남고
 * 실제로는 아무 일도 안 하는 전략이 저장된다. PC 도 같은 조건이다
 * (`StrategyForm.tsx:484` 의 `isStock && buyAtClose`).
 */
export function scheduledBuyAtClose(input: { assetClass: string; buyAtClose: boolean }): boolean {
  return input.assetClass === 'stock' && input.buyAtClose;
}
