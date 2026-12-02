/**
 * profitFetchedAt — "이 숫자를 언제 받았나" 를 화면에 낼 한 줄.
 *
 * ★왜 있나★ 수익추이 탭(`ProfitTrendChart`)은 `useEffect(..., [])` 로 **마운트 때
 * 한 번만** 받고 다시 받지 않는다. 탭이 조건부 렌더라 탭을 옮겼다 돌아오면 새로
 * 받지만, **열어 둔 채 두면** 그때 값이 그대로 남는다. 매매화면 안의 탭이라
 * 고객은 이걸 켜 놓고 매매한다 — 그 사이 예약매매가 청산되면 화면의 합계는
 * 이미 틀린 값인데, **언제 받은 값인지 화면 어디에도 없어서** 고객은 그것을
 * 지금 값으로 읽는다(§178 — 낡은 값을 현재값처럼 말하지 않는다).
 *
 * ★`orders` 의 신선도를 붙이면 거짓이 된다★ 이 차트는 `orders` 를 한 번도 읽지
 * 않고 `GET /api/account/profit` 으로 백엔드에서 받는다. 키움 브리지가 끊겨도
 * 이 값은 영향을 받지 않는다 — 그러니 찍어야 하는 것은 브리지 상태가 아니라
 * **fetch 가 성공한 시각**이다.
 *
 * ★없는 시각을 지어내지 않는다★ `fetchedAt` 이 `null`(아직 못 받음)이면 `null` 을
 * 돌려주고 호출부는 줄 자체를 그리지 않는다.
 */

/** 이 시간이 지나면 '낡았을 수 있다' 고 말한다. 예약매매 청산은 장중에 일어난다. */
export const PROFIT_STALE_AFTER_MS = 10 * 60 * 1000

export type FetchedAtNote = {
  /** 화면에 그대로 띄울 한 줄. 예: `기준 14:03 · 12분 전에 받은 값` */
  text: string
  /** 낡았을 수 있는 값인가 — 호출부가 색을 바꾸고 새로고침을 권한다. */
  stale: boolean
}

/**
 * KST(UTC+9) `HH:MM`. 다른 헬퍼(`kstDateKey`)와 같은 방식으로 오프셋만 더한다.
 *
 * ★내보내는 이유★ 「언제 받은 값인지」를 적는 자리가 이 파일 밖에도 생겼다
 * (`sniperPanelState` 의 낡음 줄). 같은 시각을 두 벌로 적으면 한 화면 안에서
 * 시각 표기가 갈린다 — 한 벌을 가져다 쓴다(사본 0개).
 */
export function kstHhmm(at: number): string {
  const kst = new Date(at + 9 * 60 * 60 * 1000)
  const hh = String(kst.getUTCHours()).padStart(2, '0')
  const mm = String(kst.getUTCMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

/** 경과 시간을 사람 말로. 분 미만은 '방금'. */
function elapsedText(ms: number): string {
  if (ms < 60_000) return '방금 받은 값'
  const min = Math.floor(ms / 60_000)
  if (min < 60) return `${min}분 전에 받은 값`
  const hours = Math.floor(min / 60)
  if (hours < 24) return `${hours}시간 전에 받은 값`
  return `${Math.floor(hours / 24)}일 전에 받은 값`
}

/**
 * 받은 시각 한 줄을 만든다.
 *
 * @param fetchedAt fetch 가 **성공한** 시각(ms). 아직 못 받았으면 `null`.
 * @param now 지금(ms).
 */
export function profitFetchedAtNote(
  fetchedAt: number | null,
  now: number,
): FetchedAtNote | null {
  if (fetchedAt === null || !Number.isFinite(fetchedAt)) return null
  // 시계가 뒤로 가 있어도(스킵/동기화) 음수 경과를 '미래' 라고 말하지 않는다.
  const elapsed = Math.max(0, now - fetchedAt)
  return {
    text: `기준 ${kstHhmm(fetchedAt)} · ${elapsedText(elapsed)}`,
    stale: elapsed >= PROFIT_STALE_AFTER_MS,
  }
}
