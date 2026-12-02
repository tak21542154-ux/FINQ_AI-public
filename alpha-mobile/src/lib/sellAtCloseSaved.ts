// 폰 예약매매 **목록**의 종가매도(`sell_at_close`) 고지 (2026-08-27)
//
// ★목록이 이 사실을 한 글자도 말하지 않는다★ 폰 등록 폼에는 종가청산 토글이 이미
// 있고(`app/scheduled-new.tsx:911`) 등록 몸통에도 실린다(`:363`). 그런데 등록을
// 마치면 목록 화면은 침묵한다 — `sell_at_close` 가 폰 DTO 에 아예 없었고
// (`src/api/client.ts`), 목록의 매도조건 줄은 익절·손절(·트레일)만 찍는다
// (`app/(tabs)/scheduled.tsx:412-417`).
//
// ★직전 회차가 남긴 조각 ㉗ 의 전제 두 개는 실측 결과 **틀렸다**★ 기록으로 남긴다.
//  1. "폰에 종가매도가 없다" — 아니다. 폼 토글·상호배타·마감시각 칸·등록 몸통이
//     모두 이미 있다(`scheduled-new.tsx:363,911`).
//  2. "매도조건 줄이 거짓말이다" — 아니다. 종가매수(`buy_at_close`)는 진입 조건을
//     **한 번도 평가하지 않지만**(`engine:2836` 의 `return`), 종가매도는 다르다.
//     마감 시각 전에는 익절·손절·물타기·보유선이 **전부 정상 평가된다** — 종가매도
//     분기는 `_is_past_close_kst` 가 True 일 때만 타고(`engine:2978-2979`), 그
//     아래로 물타기·자동보유선·절반매도·전량청산이 그대로 이어진다. 저장된 매도
//     조건은 실제로 돌고 있으므로 그 줄은 참이다.
//
// ★그래서 이건 '거짓말' 이 아니라 '누락' 이다 — 그래도 고객 자산이 실제로 움직인다★
// 종가청산으로 등록한 고객이 목록을 열면 `매도조건  TP +5% / SL -3%` 만 보인다.
// 실제로는 그 둘이 걸리지 않아도 마감 시각이 지나면 **보유분 전량이 시장가로
// 청산된다**(`engine:2980-2981` 의 `_execute_exit(..., "close_time")`). 밤을 넘겨
// 들고 가는 줄 알고 있던 고객에게 이건 예고 없는 사건이다.
//
// 근거(2026-08-27 코드 실측):
//  - 백엔드 `_to_dict` 가 이미 내려준다 — `"sell_at_close": getattr(s, "sell_at_close", False)`
//    (`app/api/routes/scheduled_strategy.py:241`). 폰만 버리고 있었다.
//    데스크톱 DTO 에는 있다(`alpha-desktop/src/api/backend.ts:1113,1153`).
//  - 보유 중에만 청산한다 — 이 분기는 `if strategy.status == "entered":` 안에 있다
//    (`engine:2945`). 진입 전에는 청산할 물건이 없다.
//  - 국내주식 전용 — `strategy.asset_class == "stock"` 일 때만 탄다(`engine:2978`).
//    ★백엔드는 자산군을 보지 않고 저장한다★(`scheduled_strategy.py:890` 은 값을
//    그대로 싣는다) — 그때 엔진은 이 값을 무시하고 저장된 매도조건대로만 돈다.
//  - 시각 판정은 `_is_past_close_kst(close_time_kst)` — 마감 시각 이후이고
//    **개장일**일 때만 True(`engine:1870-1875`). 휴장일·주말이면 청산하지 않고
//    "다음 개장일 HH:MM 에 실행됩니다" 를 점검 진단에 남긴다(`engine:2953-2957`).
//  - 종가매수와는 함께 못 쓴다 — 서버가 400 으로 거부한다(`scheduled_strategy.py:811`).
//    그래서 이 고지와 `buyAtCloseSaved` 의 고지가 한 전략에 같이 뜨는 길은 없다.
//
// ★시제를 나눈다★ 진입 전(`pending_entry`)에는 "사면 이렇게 청산됩니다", 보유 중
// (`entered`)에는 "이렇게 돌고 있습니다" — 고객에게 다른 말이다.
// ★금액·수익을 한 글자도 말하지 않는다★ 언제 무엇이 도는가만 적는다.

/** 백엔드 `_to_dict` 가 값이 없을 때 내려주는 마감 시각. */
export const SELL_AT_CLOSE_SAVED_DEFAULT_TIME = '15:20';

export type SellAtCloseSavedKind =
  /** 할 말이 없다 — 꺼져 있거나, 구버전 서버가 값을 안 줬거나, 이미 끝난 전략이다. */
  | 'silent'
  /** 저장돼 있지만 국내주식이 아니라 엔진이 **무시한다** — 매도조건대로만 돈다. */
  | 'ignored'
  /** 아직 진입 전 — 사고 나면 이렇게 청산된다. */
  | 'pending'
  /** 보유 중 — 지금 이 전략은 마감 시각에 청산된다. */
  | 'runs';

export interface SellAtCloseSavedInput {
  /** `s.sell_at_close`. 구버전 서버는 안 내려준다(`undefined`) — 그때는 침묵한다. */
  sellAtClose?: boolean | null;
  /** `s.asset_class`. 종가매도는 `'stock'` 에서만 돈다. */
  assetClass?: string | null;
  /** `s.status`. 살아 있는 전략(`pending_entry`·`entered`)에만 할 이야기다. */
  status?: string | null;
  /** `s.close_time_kst`. 이 시각이 지나면 청산한다. */
  closeTimeKst?: string | null;
  /**
   * `s.auto_hold_enabled`. 켜져 있으면 엔진이 매도를 자동보유선 분기에 전담시키고
   * **정규 익절(위 목표선)·절반매도·트레일링을 한 번도 평가하지 않는다** — 그래서
   * 「위 매도조건」 이라는 이름을 짚지 않는다(아래 `exitLinesRef` 머리말).
   * 안 주면 종전과 한 글자도 다르지 않다.
   */
  autoHoldEnabled?: boolean | null;
}

export interface SellAtCloseSavedVerdict {
  kind: SellAtCloseSavedKind;
  /** 목록에 그대로 띄울 한 문단. 할 말이 없으면 `null`. */
  note: string | null;
}

/** 휴장일 처리는 진입 전·보유 중이 같은 말이라 한 곳에서 만든다. */
const HOLIDAY_TAIL =
  '휴장일에는 청산하지 않고 다음 개장일 같은 시각에 실행됩니다.';

/**
 * ★마감 시각은 ⟪저장된 그대로⟫ 쓴다 — 그 날 실제 마감을 보지 않는다★
 *
 * 엔진의 종가청산 발동은 **시각만** 본다 — `_is_past_close_kst` →
 * `_past_close_time_only(close_time_kst)` 가 `HH:MM` 을 그대로 쪼개 쓰고,
 * 그 앞의 `_kr_closed_reason()` 은 **주말·휴장일만** 거른다
 * (`app/engine/scheduled_strategy_engine.py`). 그 파일이 그 날만 다른 시간표
 * (`market_holidays.special_hours`)를 부르는 자리는 ★0곳★ 이다(2026-10-09 소스로 셌다).
 *
 * ★PC 와 한 글자도 같다★ 같은 사실을 두 기기가 다르게 말하면 상담이 갈라진다 —
 * 시험이 PC 소스(`alpha-desktop/src/lib/sellAtCloseSaved.ts`)를 읽어 맞댄다.
 *
 * ★날짜·시각을 이 화면이 세지 않는다(§178)★ 이 문장에는 숫자가 ★0개★ 다.
 */
export const SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE =
  '정규장 마감이 평소와 다른 날에도 이 시각은 그대로입니다 — 그 날 실제 마감에 맞춰 바뀌지 않습니다.';

/** 진입 전·보유 중이 함께 다는 꼬리 둘. 한 곳에서 이어 붙인다. */
const TAILS = HOLIDAY_TAIL + ' ' + SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE;

/**
 * ★「위 매도조건」 이라는 이름을 짚어도 되는가 — 자동보유선을 켠 전략에는 아니다★
 *
 * 자동보유선(`auto_hold_enabled`)이 켜지면 엔진은 그 블록에서 네 갈래가 **모두**
 * `return` 한다 — 다음 목표 도달(`_execute_auto_hold_scale`) · 플로어 하락
 * (`auto_hold_floor`) · 급락 안전장치(하드 손절) · 아무것도 아님
 * (`return  # 자동보유선 관리 중 — 정규 매도 로직 스킵`)
 * (`app/engine/scheduled_strategy_engine.py:4791`~`:4820`) ⇒ 그 아래 정규 익절
 * (`take_profit`)·절반매도 가지에 **한 번도 닿지 않는다**. 카드의 「매도조건」 줄은
 * 익절·손절(·트레일)을 찍으므로(`app/(tabs)/scheduled.tsx:412-417`), 「위 매도조건
 * 대로만 청산합니다」·「위 매도조건이 걸리지 않아도」 는 그 전략에 참이 아니다 —
 * 같은 카드 바로 아래 자동보유선 배지도 「위 목표선(익절)…은 돌지 않습니다」 라고
 * 적고 있었다(한 카드가 어긋난 두 말을 했다).
 *
 * ★종가청산 본문은 한 글자도 안 바꾼다★ 엔진이 종가청산 분기를 자동보유선
 * **위**(`:4767` < `:4791`)에서 보므로 ⟪마감 시각에 보유분 전량 시장가 청산⟫ 은
 * 그 전략에도 참이다. 틀리는 것은 그 앞뒤에 붙던 **「위 매도조건」 한 마디뿐**이다.
 *
 * ★무엇으로 나가는지는 여기서 다시 적지 않는다★ 그 말은 같은 카드의 자동보유선
 * 배지 두 줄(`autoHoldSpecText`·`autoHoldNote`)이 이미 글자로 한다 — 두 벌이 되면
 * 또 어긋난다(PC 형제 `exitLinesRef` 와 같은 규약이다).
 */
function exitLinesRef(input: SellAtCloseSavedInput): string | null {
  return input.autoHoldEnabled === true ? null : '위 매도조건';
}

export function sellAtCloseSavedVerdict(input: SellAtCloseSavedInput): SellAtCloseSavedVerdict {
  // ★모르는 것을 말하지 않는다★ 구버전 서버가 필드를 안 주면 `undefined` 다 —
  // 꺼졌다고도 켜졌다고도 단정하지 않고 침묵한다(§178).
  if (input.sellAtClose !== true) {
    return { kind: 'silent', note: null };
  }

  // ★진행 중인 전략에만★ 이미 청산·종료된 전략에 "마감 시각에 팝니다" 는
  // 지난 이야기다. 반복매매 전략은 청산 뒤 다시 `pending_entry` 로 돌아온다.
  if (input.status !== 'pending_entry' && input.status !== 'entered') {
    return { kind: 'silent', note: null };
  }

  // ★「위 매도조건…」 은 자동보유선을 켠 전략에 참이 아니다★ 그 회에는 그 마디만
  // 빼고 앞머리는 그대로 둔다 — ⟪저장돼 있지만 돌지 않는다⟫·⟪마감 시각에 전량
  // 나간다⟫ 는 그 회에도 참이고 이 줄이 생긴 까닭이다(통째로 침묵하면 그 사실이
  // 다시 0픽셀이 된다).
  const ref = exitLinesRef(input);

  if (input.assetClass !== 'stock') {
    return {
      kind: 'ignored',
      note:
        '이 전략에는 종가청산이 저장돼 있지만 국내주식이 아니라 돌지 않습니다' +
        (ref === null ? '.' : ' — ' + ref + '대로만 청산합니다.'),
    };
  }

  const at = (input.closeTimeKst ?? '').trim() || SELL_AT_CLOSE_SAVED_DEFAULT_TIME;

  // ★'진입한 날' 이라고 쓰지 않는다★ 엔진은 폴링마다 시각만 다시 보므로
  // (`_is_past_close_kst`), 마감 시각을 지나 진입하면 그 직후 폴링에서 곧바로
  // 청산될 수 있다. '진입한 뒤 마감 시각이 지나면' 이 실제 동작이다.
  if (input.status === 'pending_entry') {
    return {
      kind: 'pending',
      note:
        '종가청산이 켜져 있습니다 — 진입한 뒤 ' + at + ' 이 지나면 ' +
        (ref === null ? '' : ref + '이 걸리지 않아도 ') +
        '보유분 전량을 시장가로 청산합니다. ' + TAILS,
    };
  }

  return {
    kind: 'runs',
    note:
      '종가청산으로 돌고 있습니다 — ' + (ref === null ? '' : ref + '이 걸리지 않아도 ') +
      at + ' 이 지나면 보유분 전량을 시장가로 청산합니다. ' + TAILS,
  };
}

/** 이 전략에 종가청산 고지를 붙여야 하는가. */
export function sellAtCloseSavedApplies(input: SellAtCloseSavedInput): boolean {
  return sellAtCloseSavedVerdict(input).kind !== 'silent';
}

/** 목록에 그대로 띄울 고지. 할 말이 없으면 `null`. */
export function sellAtCloseSavedNote(input: SellAtCloseSavedInput): string | null {
  return sellAtCloseSavedVerdict(input).note;
}
