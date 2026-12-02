/**
 * PC 예약매매 패널 '종료 내역' 이 **몇 건을 감추고 있는지**를 정한다(조각 ㋢).
 *
 * ★고치기 전에 있던 것★ `components/trading/ScheduledStrategyPanel.tsx`
 *  · `:965` — 헤더가 손에 든 진짜 건수를 찍는다(`종료 ({closed_items.length})`).
 *  · `:966` — 그런데 렌더는 `closed_items.slice(0, 10)` 로 **10줄 고정**이다.
 *  즉 종료 43건인 고객의 화면은 「종료 (43)」 밑에 **10줄만** 있고, 잘렸다는 말도
 *  [더 보기] 도 없었다. 나머지 33건은 PC 에서 볼 방법이 아예 없다.
 *  청산은 돈이 오간 사실이라 '없는 것처럼 보이는 것' 이 특히 나쁘다(§178).
 *
 * ★여기는 서버를 다시 부를 것이 없다★ `closed_items` 는 `items` 를 화면에서 거른
 * 것이라(`:448`) 배열이 **이미 통째로 손에 있다**. 그래서 조각 ㋼′ 의 `[더 보기]`
 * (limit 을 키워 재조회)가 아니라 `sniperSymbolMoreNote` 쪽 갈래 — 로컬 확장이다.
 *
 * ★'전체' 라고 말하지 않는다★ 목록 라우트는 `.limit(200)` 이 **고정**이고
 * (`alpha-backend/app/api/routes/scheduled_strategy.py:1151`) 화면이 더 달라고 물을
 * 수단이 없다. 200건을 넘긴 계정에서는 손에 든 수가 계좌 사실보다 작을 수 있으므로
 * 문구는 **'받은 N건'** 이라고만 말한다 — 모르는 것을 전체라고 단정하지 않는다
 * (그 상한 자체는 별개 조각 ㋙⁗ 다. 이 모듈은 손대지 않는다).
 *
 * ★한 번에 다 그리지 않는다★ 이 목록은 가상화 없는 `div` 라 받은 줄을 전부 만든다.
 * 그래서 [더 보기] 는 끝까지 뛰지 않고 **직전의 두 배**로만 늘린다(10 → 20 → 40 → …).
 * 저사양 PC 에서 한 번에 200줄이 만들어지지 않게 한다.
 *
 * 이 모듈은 **세기만** 한다. 조회·등록·재개·취소 호출 경로는 한 줄도 건드리지 않는다.
 */

/** 종료 내역이 처음 그리는 줄 수. 고치기 전 `slice(0, 10)` 그대로다. */
export const CLOSED_SCHEDULED_ROWS = 10

export interface ClosedScheduledMoreInput {
  /** 화면이 손에 들고 있는 종료 건수(`closed_items.length`). */
  total?: number | null
  /** 지금 실제로 그리는 줄 수. */
  shown?: number | null
  /**
   * 화면이 손에 든 **목록 전체** 건수(`items.length`). 서버 하드캡에 닿았는지는
   * 이것으로만 알 수 있다(`scheduledListCapNote` 머리말) — 안 넘기면 캡 문장이
   * 아예 안 붙고 종전과 완전히 같은 값이 나온다(백테스트 미리보기가 그 갈래다).
   */
  received?: number | null
}

export interface ClosedScheduledMore {
  /** 지금 화면에 없는 건수. 캡만 말하는 회는 0 이다. */
  hidden: number
  /** 잘렸다는 사실·서버 캡을 말하는 한 줄. 버튼이 있든 없든 이건 항상 뜬다. */
  note: string
  /** [더 보기] 를 누른 뒤 그릴 줄 수. 더 늘릴 것이 없으면 `null`. */
  nextShown: number | null
  /** [더 보기] 버튼 문구. 없으면 `null` — 없는 버튼을 내밀지 않는다(폰과 같은 규약). */
  label: string | null
}

function count(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null
}

/**
 * ★잘렸으면 잘렸다고 말한다★ 이 함수의 유일한 규칙이다.
 *
 * 감춰진 것이 없으면 `null` — 그때는 표가 손에 든 전부이므로 아무 말도 덧붙이지 않는다.
 * 값이 이상하면 역시 `null` 이다 — **모르는 것을 '다 보여줬다' 로도 '잘렸다' 로도
 * 단정하지 않는다.**
 */
export function closedScheduledMoreView(
  input: ClosedScheduledMoreInput,
): ClosedScheduledMore | null {
  const total = count(input.total)
  const shown = count(input.shown)
  if (total === null || shown === null) return null

  // 서버가 목록을 잘랐는가 — 감춘 줄이 있든 없든 이 사실은 따로 말해야 한다.
  const cap = scheduledListCapNote(input.received)

  const hidden = total - shown
  if (hidden <= 0) {
    // ★여기가 막다른 골목이던 자리다★ 종전에는 무조건 `null` 이라, [더 보기] 를
    //  끝까지 누른 화면에서 꼬리줄이 사라지고 「이게 전부구나」로 읽혔다(§178).
    //  이제 캡에 닿은 회만 한 줄을 남긴다 — 버튼은 안 낸다(더 늘릴 것이 없다).
    return cap === null ? null : { hidden: 0, note: cap, nextShown: null, label: null }
  }

  // 직전의 두 배까지만. 손에 든 건수를 넘지 않는다.
  const nextShown = Math.min(total, Math.max(shown * 2, CLOSED_SCHEDULED_ROWS))
  const gain = nextShown - shown
  const truncNote = `받은 ${total.toLocaleString()}건 중 최근 ${shown.toLocaleString()}건입니다.`
  const note = cap === null ? truncNote : `${truncNote} ${cap}`

  if (gain <= 0) return { hidden, note, nextShown: null, label: null }

  return {
    hidden,
    note,
    nextShown,
    label: `${gain.toLocaleString()}건 더 보기`,
  }
}

// ── 「받은 N건」이 **서버가 자른 수**일 때 그 사실을 말한다 (조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹²⁾) ──
//
// ★남아 있던 막다른 골목(2026-09-26 · 폰과 맞춰 소스로 셌다 · 추측 0건)★
// 위 머리말은 「200건을 넘긴 계정에서는 손에 든 수가 계좌 사실보다 작을 수 있다」는 것을
// 이미 알고 있었는데, **그 사실을 고객에게 말하는 자리가 0곳**이었다 ::
//   ⑴ `closedScheduledMoreView` 는 `hidden <= 0` 이면 `null` 을 돌려준다. 그래서
//      [더 보기] 를 끝까지 누른 화면에는 꼬리줄이 **아예 사라진다.**
//   ⑵ 남아 있을 때의 문구도 「받은 200건 중 최근 10건입니다.」 뿐이라, 그 200 이
//      **서버가 자른 수**라는 것은 한 글자도 안 나온다.
// 실제로 `GET /api/strategies/scheduled` 는 파라미터를 하나도 안 받고
// `.limit(200)` 로 자른다(`scheduled_strategy.py:1189~1198` · 소스로 셌다).
// 예약매매를 200건 넘게 굴린 고객은 「종료 (200)」 밑에 200줄을 **전부** 보고
// 「이게 내 청산 전부구나」로 읽는다 — 청산은 돈이 오간 사실이라 그 오독이 특히 나쁘다(§178).
//
// ★폰은 이 자리를 이미 닫아 뒀다★ `alpha-mobile/src/lib/executedList.ts` 의
// `executedCapNote` 는 `hidden <= 0` 인 회에도 캡 문장을 낸다. **새 문장을 짓지 않고
// 문장 꼴을 글자 그대로 옮긴다**(바뀌는 낱말은 「체결」→「예약매매」 하나뿐) —
// 같은 고객이 두 기기에서 같은 한계를 다른 말로 읽으면 둘 중 하나가 거짓이 된다.
//
// ★백테스트 미리보기(조각 ㋢′)는 한 글자도 안 바뀐다★ 그쪽은 서버가 자르지 않아
// (`trade_count === trades.length`) 캡이 없다. 그래서 `received` 는 **선택 칸**이고,
// 안 넘기면 종전과 완전히 같은 값이 나온다 — 모르는 것을 캡이라고 단정하지 않는다.

/**
 * 목록 라우트가 한 번에 주는 최대 건수(`scheduled_strategy.py:1198` `.limit(200)`).
 * 라우트에 파라미터가 없어 화면이 이 위로 올릴 방법이 없다.
 */
export const SCHEDULED_LIST_SERVER_CAP = 200

/**
 * 받은 수가 서버 하드캡과 같을 때 붙이는 한 줄. 값을 지어내지 않고 한계만 말한다.
 *
 * ★세는 것은 `closed_items` 가 아니라 «목록 전체»다★ 캡은 상태를 가리지 않고
 * `ScheduledStrategy` 전건에 걸린다(`list_scheduled` 가 `status` 로 거른 뒤가 아니라
 * 거르기 전 쿼리에 `.limit(200)` 이 붙는다). 종료만 세면 진행 중 190 + 종료 10 인
 * 계정에서 캡에 닿았는데도 말을 안 하게 된다.
 *
 * @param received 화면이 손에 든 **목록 전체** 건수(`items.length`). 모르면 `null`.
 */
export function scheduledListCapNote(received: number | null | undefined): string | null {
  const n = count(received)
  if (n === null || n < SCHEDULED_LIST_SERVER_CAP) return null
  return (
    `서버가 한 번에 주는 최대 ${SCHEDULED_LIST_SERVER_CAP.toLocaleString()}건까지 받았습니다 — ` +
    '이보다 오래된 예약매매는 여기에 없을 수 있습니다.'
  )
}
