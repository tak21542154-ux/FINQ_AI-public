// PC 매매화면 '전략' 탭 목록의 종가청산(`sell_at_close`) 고지 (2026-09-27)
//
// ★없던 사실이 아니다 — PC 에서 읽는 자리가 0곳이었다★ 목록 응답 `_to_dict` 는
// `sell_at_close` 와 `close_time_kst` 를 진작부터 싣는다
// (`app/api/routes/scheduled_strategy.py:258`·`:260`) 고, 엔진은 그 값으로
// **실제로 보유분 전량을 시장가 청산한다**
// (`scheduled_strategy_engine.py:4594~4597` — `exit_reason = "close_time"`).
// 폰 목록은 2026-08-27 부터 그 사실을 카드에 적는다(`alpha-mobile/src/lib/sellAtCloseSaved.ts`).
// 그런데 PC 에서 `sell_at_close` 를 읽는 자리는 **0곳**이었다 ::
// `git grep sell_at_close alpha-desktop/src` 는 타입 선언 셋(`backend.ts:1870`·`:1931`·
// `:3267`) · 등록 폼(`StrategyForm.tsx:439`·`:831`) · 전략마켓 상세뿐이고
// **목록(`StrategyRunList.tsx`)에는 한 줄도 없었다.**
//
// ★그래서 PC 로 보는 고객에게 무슨 일이 일어났는가★ 목록을 펼치면 「목표선 +5%」·
// 「손절선 -3%」 두 칸만 보인다. 실제로는 그 둘에 닿지 않아도 마감 시각이 지나면
// 보유분 전량이 시장가로 청산된다. 밤을 넘겨 들고 가는 줄 알고 있던 고객에게 이건
// 예고 없는 사건이다. 등록 폼(`StrategyForm`)은 토글을 내주면서 그 사실을 말하는데
// 등록을 마치면 **아무도 말하지 않았다.**
//
// ★판정은 폰과 같은 한 벌이다★ 갈래 넷(`silent`·`ignored`·`pending`·`runs`) ·
// 기본 시각 · 침묵 조건 · 시제를 폰 파일에서 그대로 옮겼다. 시험이 두 파일을 함께
// 읽어 어긋나면 빨개진다.
// ★한 군데만 다르다 — «위» 가 가리키는 이름★ 폰 카드에는 「매도조건」 줄이 있지만
// PC 목록에는 「목표선」·「손절선」(또는 「보유선」) 두 칸이 서 있다
// (`StrategyRunList.tsx:673`·`:678` — 이름은 `exitSavedCutLabel` 이 고른다).
// 그래서 없는 낱말을 짚지 않도록 그 이름을 **입력으로 받는다** — 새 어휘 0글자다.
//
// 근거(2026-09-27 · 소스로 셌다 · 추측 0건):
//  - 보유 중에만 청산한다 — 이 분기는 `status == "entered"` 갈래 안에 있다.
//    진입 전에는 청산할 물건이 없다.
//  - 국내주식 전용 — `strategy.asset_class == "stock"` 일 때만 탄다(`:4595`).
//    백엔드는 자산군을 보지 않고 저장하므로, 코인·미국주식에 저장돼 있어도 엔진은
//    그 값을 **무시하고** 저장된 매도 조건대로만 돈다.
//  - 익절·손절보다 **먼저** 본다 — 물타기(`:4608`)·자동보유선(`:4618`)이 이 분기
//    아래에 있다. 그래서 자동보유선을 켠 전략에도 이 고지는 참이다.
//    ★다만 「위 목표선」 이라는 **이름**은 그 전략에 참이 아니다(2026-10-14)★
//    자동보유선 블록은 네 갈래가 모두 `return` 이라 정규 익절 가지에 한 번도 닿지
//    않는다 — 그 한 마디만 빼는 까닭은 `exitLinesRef` 머리말에 적었다.
//  - 시각 판정은 `_is_past_close_kst`(`:2678`) — 마감 시각 이후이고 **개장일**일
//    때만 True 다. 휴장일·주말이면 청산하지 않는다.
//  - 종가매수(`buy_at_close`)와는 함께 못 쓴다 — 서버가 400 으로 거부한다.
//
// ★금액·수익을 한 글자도 말하지 않는다★ 언제 무엇이 도는가만 적는다(시험이 못 박는다).

/** 백엔드 `_to_dict` 가 값이 없을 때 내려주는 마감 시각. 폰 파일과 같은 값이다. */
export const SELL_AT_CLOSE_SAVED_DEFAULT_TIME = '15:20'

/**
 * 「위」가 가리킬 기본 이름. `exitSavedCutLabel` 이 「보유선」을 고르는 회에는
 * 그 글자를 받아 쓴다 — 이 화면에 실제로 서 있는 이름만 짚는다.
 */
export const SELL_AT_CLOSE_SAVED_DEFAULT_CUT_LABEL = '손절선'

export type SellAtCloseSavedKind =
  /** 할 말이 없다 — 꺼져 있거나, 구버전 서버가 값을 안 줬거나, 이미 끝난 전략이다. */
  | 'silent'
  /** 저장돼 있지만 국내주식이 아니라 엔진이 **무시한다** — 매도 조건대로만 돈다. */
  | 'ignored'
  /** 아직 진입 전 — 사고 나면 이렇게 청산된다. */
  | 'pending'
  /** 보유 중 — 지금 이 전략은 마감 시각에 청산된다. */
  | 'runs'

export interface SellAtCloseSavedInput {
  /** `s.sell_at_close`. 구버전 서버는 안 내려준다(`undefined`) — 그때는 침묵한다. */
  sellAtClose?: boolean | null
  /** `s.asset_class`. 종가청산은 `'stock'` 에서만 돈다. */
  assetClass?: string | null
  /** `s.status`. 살아 있는 전략(`pending_entry`·`entered`)에만 할 이야기다. */
  status?: string | null
  /** `s.close_time_kst`. 이 시각이 지나면 청산한다. */
  closeTimeKst?: string | null
  /**
   * 목록에 실제로 찍혀 있는 끄는 선의 이름 — `exitSavedCutLabel(...)` 이 고른
   * 「손절선」 또는 「보유선」. 안 주면 「손절선」으로 적는다.
   */
  cutLabel?: string | null
  /**
   * `s.auto_hold_enabled`. 켜져 있으면 엔진이 매도를 자동보유선 분기에 전담시키고
   * **정규 익절(위 목표선)을 한 번도 평가하지 않는다** — 그래서 그 이름을 짚지
   * 않는다(아래 `exitLinesRef` 머리말). 안 주면 종전과 한 글자도 다르지 않다.
   */
  autoHoldEnabled?: boolean | null
}

export interface SellAtCloseSavedVerdict {
  kind: SellAtCloseSavedKind
  /** 목록에 그대로 띄울 한 문단. 할 말이 없으면 `null`. */
  note: string | null
}

/** 휴장일 처리는 진입 전·보유 중이 같은 말이라 한 곳에서 만든다. */
const HOLIDAY_TAIL = '휴장일에는 청산하지 않고 다음 개장일 같은 시각에 실행됩니다.'

/**
 * ★마감 시각은 ⟪저장된 그대로⟫ 쓴다 — 그 날 실제 마감을 보지 않는다★
 *
 * 엔진의 종가청산 발동은 **시각만** 본다 — `_is_past_close_kst` →
 * `_past_close_time_only(close_time_kst)` 가 `HH:MM` 을 그대로 쪼개 쓰고,
 * 그 앞의 `_kr_closed_reason()` 은 **주말·휴장일만** 거른다
 * (`app/engine/scheduled_strategy_engine.py`). 그 파일이 그 날만 다른 시간표
 * (`market_holidays.special_hours`)를 부르는 자리는 ★0곳★ 이다(2026-10-09 소스로 셌다).
 *
 * 그래서 **정규장 마감이 평소와 다른 거래일**에는 저장된 시각이 ⟪마감⟫ 이 아니다 —
 * 그 날 마감이 평소보다 늦으면 장 한가운데에서 보유분 전량이 시장가로 나간다.
 * 휴장일은 이미 `HOLIDAY_TAIL` 이 말하고 있으므로, 여기서 말하는 것은
 * **열려 있지만 시간표가 다른 날**이다.
 *
 * ★날짜·시각을 이 화면이 세지 않는다(§178)★ 어느 날이 그 날인지는 달력을 가진
 * 백엔드만 안다(`services/market_holidays`) — 여기 베끼면 해가 바뀔 때 낡는다.
 * 그래서 이 문장에는 숫자가 ★0개★ 다(시험이 못 박는다).
 */
export const SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE =
  '정규장 마감이 평소와 다른 날에도 이 시각은 그대로입니다 — 그 날 실제 마감에 맞춰 바뀌지 않습니다.'

/** 진입 전·보유 중이 함께 다는 꼬리 둘. 한 곳에서 이어 붙인다. */
const TAILS = HOLIDAY_TAIL + ' ' + SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE

/**
 * 「위」가 가리키는 두 칸의 이름. 이 화면에 서 있는 글자만 쓴다.
 *
 * ★자동보유선을 켠 전략에서는 그 이름을 짚지 않는다 — `null` 이다(2026-10-14)★
 * 엔진은 그 전략의 매도를 자동보유선 분기에 전담시키고, 그 블록의 네 갈래가
 * **모두 `return`** 한다 — 다음 목표 도달(`_execute_auto_hold_scale`) · 플로어
 * 하락(`auto_hold_floor`) · 급락 안전장치(하드 손절) · 아무것도 아님
 * (`return  # 자동보유선 관리 중 — 정규 매도 로직 스킵`)
 * (`app/engine/scheduled_strategy_engine.py:4791`~`:4820`) ⇒ 그 아래 정규 익절
 * (`take_profit`) 가지에 **한 번도 닿지 않는다**. 그래서 「위 목표선·{끄는 선}」 은
 * 그 전략에 참이 아니다 — 같은 화면 바로 아래 `AutoHoldBadge` 도 「위 목표선(익절)…
 * 은 돌지 않습니다」 라고 적고 있었다(한 화면이 어긋난 두 말을 했다).
 *
 * ★종가청산 본문은 한 글자도 안 바꾼다★ 엔진이 종가청산 분기를 자동보유선
 * **위**(`:4767` < `:4791`)에서 보므로 ⟪마감 시각에 보유분 전량 시장가 청산⟫ 은
 * 그 전략에도 참이다. 틀리는 것은 그 앞뒤에 붙던 **「위 목표선·{끄는 선}」 한 마디뿐**이다.
 *
 * ★무엇으로 나가는지는 여기서 다시 적지 않는다★ 그 말은 바로 아래 `AutoHoldBadge`
 * 두 줄이 이미 글자로 한다 — 두 벌이 되면 또 어긋난다(형제 조각 `ᵈʳᵛ-ʰˢᵉˣⁱᵗᵃʰ`
 * 와 같은 규약).
 */
function exitLinesRef(input: SellAtCloseSavedInput): string | null {
  if (input.autoHoldEnabled === true) return null
  const cut = (input.cutLabel ?? '').trim() || SELL_AT_CLOSE_SAVED_DEFAULT_CUT_LABEL
  return '위 목표선·' + cut
}

export function sellAtCloseSavedVerdict(input: SellAtCloseSavedInput): SellAtCloseSavedVerdict {
  // ★모르는 것을 말하지 않는다★ 구버전 서버가 필드를 안 주면 `undefined` 다 —
  // 꺼졌다고도 켜졌다고도 단정하지 않고 침묵한다(§178). `'true'`·`1`·`{}` 도 참이
  // 아니다 — 없는 청산을 예고하지 않는다.
  if (input.sellAtClose !== true) {
    return { kind: 'silent', note: null }
  }

  // ★진행 중인 전략에만★ 이미 청산·종료된 전략에 "마감 시각에 팝니다" 는 지난
  // 이야기다. 반복매매 전략은 청산 뒤 다시 `pending_entry` 로 돌아온다.
  if (input.status !== 'pending_entry' && input.status !== 'entered') {
    return { kind: 'silent', note: null }
  }

  // ★「위 …대로만 청산합니다」 는 자동보유선을 켠 전략에 참이 아니다★ 그 회에는
  // 그 마디만 빼고 앞머리는 그대로 둔다 — ⟪저장돼 있지만 돌지 않는다⟫ 는 그 회에도
  // 참이고 이 줄이 생긴 까닭이다(통째로 침묵하면 그 사실이 다시 0픽셀이 된다).
  const ref = exitLinesRef(input)

  if (input.assetClass !== 'stock') {
    return {
      kind: 'ignored',
      note:
        '이 전략에는 종가청산이 저장돼 있지만 국내주식이 아니라 돌지 않습니다' +
        (ref === null ? '.' : ' — ' + ref + '대로만 청산합니다.'),
    }
  }

  const at = (input.closeTimeKst ?? '').trim() || SELL_AT_CLOSE_SAVED_DEFAULT_TIME

  // ★'진입한 날' 이라고 쓰지 않는다★ 엔진은 폴링마다 시각만 다시 보므로
  // (`_is_past_close_kst`), 마감 시각을 지나 진입하면 그 직후 폴링에서 곧바로
  // 청산될 수 있다. '진입한 뒤 마감 시각이 지나면' 이 실제 동작이다.
  if (input.status === 'pending_entry') {
    return {
      kind: 'pending',
      note:
        '종가청산이 켜져 있습니다 — 진입한 뒤 ' + at + ' 이 지나면 ' +
        (ref === null ? '' : ref + '에 닿지 않아도 ') +
        '보유분 전량을 시장가로 청산합니다. ' +
        TAILS,
    }
  }

  return {
    kind: 'runs',
    note:
      '종가청산으로 돌고 있습니다 — ' + (ref === null ? '' : ref + '에 닿지 않아도 ') +
      at + ' 이 지나면 보유분 전량을 시장가로 청산합니다. ' + TAILS,
  }
}

/** 이 전략에 종가청산 고지를 붙여야 하는가. */
export function sellAtCloseSavedApplies(input: SellAtCloseSavedInput): boolean {
  return sellAtCloseSavedVerdict(input).kind !== 'silent'
}

/** 목록에 그대로 띄울 고지. 할 말이 없으면 `null`. */
export function sellAtCloseSavedNote(input: SellAtCloseSavedInput): string | null {
  return sellAtCloseSavedVerdict(input).note
}
