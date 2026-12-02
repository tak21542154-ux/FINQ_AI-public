/**
 * ★그 날만 ⟪시간표가 다른⟫ 날, 화면이 적은 평소 표는 거짓이다★
 *
 * (2026-10-09 · BACKLOG `ᵈʳᵛ-ʰʳˢᵗᵈʸ` ㊀ᵇ — PC 몫)
 *
 * 거래소는 수능일에 정규장을 한 시간 순연한다(KRX 10:00~16:30 · NXT 는 프리마켓을
 * 안 열어 10:00~20:00 · `alpha-backend/app/core/venues.py` `hours_on`). 엔진은 그
 * **그 날 표**를 보고 주문을 내보내는데(`scheduled_strategy_engine.py`
 * `_kr_offhours_note`), PC 화면은 `lib/scheduledVenue.ts` 의 `VENUE` — 곧 **평소
 * 표** — 를 적었다. 그 날 그 줄만 읽은 고객은 ⑴ 08:00(또는 09:00)에 접수될 것으로
 * 기다리고 ⑵ KRX 전략이라면 15:30 에 끝난 줄 알고 **실제로 열려 있는 한 시간
 * (15:30~16:30)** 을 안 쓴다.
 *
 * ★서버 `closed_reason` 이 이미 말한다 — 다만 ⟪장중에는 입을 닫는다⟫★
 * 「장 시간 아님 — 수능이라 오늘은 10:00~16:30」 은 **닫혀 있을 때만** 온다
 * (`Venue.closed_reason` 은 열려 있으면 `null`). 손해가 가장 큰 15:30~16:30 이
 * 바로 그 «열려 있는» 회라, 그 칸만으로는 0픽셀이었다.
 *
 * ★날짜·시간표를 PC 가 세지 않는다(§178)★ 달력 진실원본은 백엔드 하나다 — 이 한
 * 벌은 서버가 준 `hours_today`(평소와 같은 날은 `null`)를 **그대로** 옮긴다. 날짜를
 * 세는 사본을 두면 해가 바뀔 때 한쪽만 낡는다(이 저장소가 NXT 회원 표에서 겪은 자리다).
 *
 * ★폰과 ⟪같은 한 벌⟫ 이다★ 폰 `alpha-mobile/src/lib/venuesState.ts` 의
 * `venueHoursTodayView` 와 판정·문장이 **한 글자도 다르지 않다** — 폰에는 「🏛 거래소
 * 정보」 화면이 있어 그 파일에 살고, PC 에는 그 화면이 0곳이라 여기 사본을 둔다.
 * 갈리면 같은 날을 두 기기가 다르게 적는다(시험이 두 소스를 맞댄다).
 */

/** `GET /api/venues` 의 `hours_today` — 그 날만 다른 시간표. 평소와 같으면 서버가 null. */
export interface VenueHoursTodayDto {
  open?: string | null
  close?: string | null
  /** 사유 — 서버가 준 말 그대로(예 '수능'). PC 가 짓지 않는다. */
  reason?: string | null
}

export interface VenueHoursTodayView {
  /** 「개장」 에 적을 값 */
  openValue: string
  /** 「폐장」 에 적을 값 */
  closeValue: string
  /** 오늘만 다른 시간표라는 한 줄. 평소와 같으면 null */
  note: string | null
  /**
   * ★평일인데 하루 내내 휴장인 날, 그 사실을 말하는 한 줄★ 아니면 null.
   * 위 `note` 와 **다른 사건**이다 — `note` 는 ⟪오늘은 시간표가 다르다⟫ 고,
   * 이 줄은 ⟪오늘은 한 건도 접수되지 않는다⟫ 다. 그래서 칸을 갈라 둔다:
   * 거래소 카드는 이미 알약·사유로 휴장을 말하므로 이 줄을 쓰지 않고,
   * 예약매매 카드·등록 화면은 그 말이 0글자였으므로 이 줄을 쓴다
   * (`lib/scheduledVenue.scheduledVenueTodayNote`).
   */
  dayClosedNote: string | null
}

export interface VenueHoursTodayInput {
  open_time?: string | null
  close_time?: string | null
  hours_today?: VenueHoursTodayDto | null
  /**
   * 평일인데 하루 내내 열리지 않는 날의 사유(예 '한글날'). 평소 영업일은 서버가 null.
   * ★`closed_reason` 을 파싱하지 않는다★ 그 칸은 ⟪지금⟫ 의 값이라 장중에는 null 이고
   * 「장 시간 아님」 이 섞여 온다(`Venue.day_closed_reason` 머리주석).
   */
  day_closed_reason?: string | null
}

const _t = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

/**
 * 그 날 시간표 두 값과 그것을 말하는 한 줄.
 *
 * ★세 칸이 다 차 있을 때만 바꾼다★ 셋 중 하나라도 비면 평소 표를 그대로 둔다 —
 * 반쪽짜리 시간표를 적는 것은 평소 표보다 나쁘다(§178).
 * ★평소 수를 지우지 않는다★ 꼬리말이 「평소 N~M」 까지 말해야 고객이 ⟪오늘만
 * 다르다⟫ 로 읽는다. 평소 표가 비어 온 회에는 그 괄호를 안 붙인다.
 */
export function venueHoursTodayView(v: VenueHoursTodayInput): VenueHoursTodayView {
  const normalOpen = _t(v.open_time)
  const normalClose = _t(v.close_time)
  const open = _t(v.hours_today?.open)
  const close = _t(v.hours_today?.close)
  const reason = _t(v.hours_today?.reason)
  const dayClosed = _t(v.day_closed_reason)
  const dayClosedNote = dayClosed
    ? `오늘은 ${dayClosed}이라 휴장입니다 — 주문이 접수되지 않습니다.`
    : null

  if (!open || !close || !reason) {
    return { openValue: normalOpen, closeValue: normalClose, note: null, dayClosedNote }
  }

  const usual = normalOpen && normalClose ? ` (평소 ${normalOpen}~${normalClose})` : ''
  return {
    openValue: open,
    closeValue: close,
    note: `오늘은 ${reason}이라 ${open}~${close}만 주문이 접수됩니다.${usual}`,
    dayClosedNote,
  }
}
