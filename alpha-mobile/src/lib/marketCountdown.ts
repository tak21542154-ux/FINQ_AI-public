// ★이 파일은 alpha-desktop/src/lib/marketCountdown.ts 의 사본이다★ RN 은 데스크톱
// 소스를 import 할 수 없어 로직을 옮겼다. 문구가 갈리면 같은 계좌를 PC 와 폰으로
// 보는 고객이 **다른 말**을 듣는다 — scripts/check_countdown_parity.py 가 아래
// 내용이 원본과 한 글자도 다르지 않은지 강제한다. 고칠 때는 두 파일을 같이 고쳐라.
/**
 * openCountdown — 다음 개장까지 **얼마나 남았는지**를 사람이 읽는 말로 바꾼다.
 *
 * ★왜 필요한가★ 백엔드가 주는 것은 절대 시각 하나뿐이다 —
 * "휴장 — 추석 연휴 (다음 개장 09/28 09:00)". 연휴 한가운데 있는 고객은
 * 그게 **내일인지 나흘 뒤인지** 를 자기 달력으로 세어야 했다. 해외주식은 더하다:
 * "다음 개장 한국시간 11/27 23:30" 은 오늘 밤인지 내일 밤인지 한눈에 안 읽힌다.
 * 남은 시간을 같이 보여주면 세지 않아도 된다.
 *
 * ★개장 직전이 특히 중요하다★ 08:55 에 화면은 '장 마감' 이라고만 말했다.
 * 5분 뒤 열린다는 것을 모르면 고객은 시장가를 포기하고 지정가로 돌아서거나
 * 창을 닫는다. `imminent` 는 그 자리를 강조하라는 뜻이다.
 *
 * ★§178 — 이 계산은 고객 기기 시계에 기댄다★ 그래서 절대 시각(label)을 지우지
 * 않고 **덧붙이기만** 한다. 두 가지를 지킨다:
 *   · 이미 지난 시각이면 남은 시간을 지어내지 않는다(`due`). 화면 데이터가
 *     낡은 것이지 장이 열린 것이 아니다 — 열렸다고 말하지 않는다.
 *   · 백엔드 `_next_open_day` 는 최대 30일까지만 센다. 그보다 먼 값이 나오면
 *     남은 것은 고객 기기 시계가 어긋난 경우뿐이라, 아무 말도 하지 않는다.
 */

/** 이 이상 남았다고 나오면 계산 근거가 틀린 것이다 — 백엔드는 30일까지만 센다. */
const SANE_MAX_MS = 31 * 24 * 60 * 60 * 1000
/** 이 안쪽이면 기다릴 만하다 — 강조해서 알린다. */
export const IMMINENT_MINUTES = 30

export type OpenCountdown =
  | { kind: 'countdown'; text: string; minutes: number; imminent: boolean }
  | { kind: 'due' }

/**
 * @param nextOpenIso 백엔드 `market_session.next_open` (ISO, 시간대 포함)
 * @param now 지금(테스트 주입용)
 * @returns 화면에 덧붙일 것이 없으면 ``null``
 */
export function openCountdown(
  nextOpenIso: string | null | undefined,
  now: Date = new Date(),
): OpenCountdown | null {
  if (!nextOpenIso) return null
  const target = new Date(nextOpenIso).getTime()
  if (!Number.isFinite(target)) return null

  const diff = target - now.getTime()
  if (diff <= 0) return { kind: 'due' }
  if (diff > SANE_MAX_MS) return null

  const totalMinutes = Math.floor(diff / 60_000)
  const days = Math.floor(totalMinutes / (24 * 60))
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60)
  const minutes = totalMinutes % 60

  // 큰 단위 두 개까지만 말한다 — "3일 13시간 25분" 은 읽는 데 시간이 더 든다.
  let text: string
  if (days > 0) text = hours > 0 ? `${days}일 ${hours}시간 뒤 개장` : `${days}일 뒤 개장`
  else if (hours > 0) text = minutes > 0 ? `${hours}시간 ${minutes}분 뒤 개장` : `${hours}시간 뒤 개장`
  else if (minutes > 0) text = `${minutes}분 뒤 개장`
  else text = '1분 안에 개장'

  return {
    kind: 'countdown',
    text,
    minutes: totalMinutes,
    imminent: totalMinutes <= IMMINENT_MINUTES,
  }
}
