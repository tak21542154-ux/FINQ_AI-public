// 화면에 떠 있는 브리지 값이 **언제 기준인지** 와 **갱신이 멈췄는지** 의 판정 —
// 화면과 분리한 순수 함수.
//
// ★왜 필요한가★ `useAppStore` 의 `positionsLoaded`·`ordersLoaded` 는 `setPositions`·
// `setOrders` 가 한 번이라도 불리면 **영영 true** 다. 키움 브리지가 붙었다가 끊기면
// (브리지 종료 · 키움 세션 만료 · PC 절전 후 복귀) 폴링은 `catch {}` 로 조용히
// 지나가고 `positions`·`orders` 는 **마지막 값 그대로** 남는다. 화면은 그것을
// 현재 값으로 그린다 — 몇 초 전 값이면 문제가 아니지만 **몇 시간 전 값**이면
// 고객이 지금의 계좌라고 믿고 주문을 판단한다(§178 — 옛 값을 현재처럼 말한 것).
//
// ★값을 지우지 않는다★ 옛 값이라고 숨기면 실제 보유분이 화면에서 사라진다.
// 값은 그대로 두고 **언제 기준인지** 와 **그 뒤로 얼마나 멈춰 있는지** 를 말한다.
// (`balanceSummaryState` 의 '플래그보다 데이터가 우선' 과 같은 방향이다.)

export type FreshnessKind = 'unknown' | 'fresh' | 'stale'

export interface FreshnessState {
  kind: FreshnessKind
  /** '09:05 기준' — 화면의 값이 언제 것인지. 읽은 적이 없으면 null. */
  label: string | null
  /** 갱신이 멈췄을 때 무엇을 해야 하는지 한 줄. 멈추지 않았으면 null. */
  note: string | null
}

/**
 * 이만큼 새 값이 없으면 '멈췄다' 로 본다.
 *
 * 근거: `useBridgePortfolio` 는 **1초**마다 폴링하고(`POLL_MS`), 성공할 때마다
 * `setPositions`·`setOrders` 를 부른다. 즉 정상일 때 기준시각은 1초마다 갱신된다.
 * 60초는 그 60배라 일시적인 응답 지연을 '연결 끊김'으로 단정하지 않는다.
 */
export const STALE_AFTER_MS = 60_000

/**
 * '09:05' — 로컬 시각 시:분. 초는 버린다(고객이 읽는 단위).
 *
 * ★내보내는 이유★ 브리지 값이 아닌 화면도 **언제 기준인지**를 같은 모양으로
 * 말해야 한다(매매화면 '전략' 탭 — `strategyRunListState.ts`). 그쪽은
 * `freshnessState()` 를 통째로 쓸 수 없다 — 이 모듈의 `note` 는 「키움 브리지
 * 연결을 확인해주세요」라 REST 폴링 화면에 대고 하면 틀린 말이 된다. 그래서
 * **표기 한 벌(`hhmm`·`elapsedText`·`STALE_AFTER_MS`)만 공유**하고 조치 문구는
 * 각자 쓴다. 새 시각 표기를 또 만들지 마라 — 한 패널에서 두 말이 갈린다.
 */
export function hhmm(at: number): string {
  const d = new Date(at)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/**
 * 멈춰 있는 시간을 사람 단위로. ★올림하지 않는다★ 90초를 '2분' 이라 하면
 * 아직 지나지 않은 시간을 말하는 것이다 — 버림해서 실제로 지난 만큼만 말한다.
 */
export function elapsedText(ms: number): string {
  const min = Math.floor(ms / 60_000)
  if (min < 60) return `${min}분`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`
}

export function freshnessState(args: {
  /** 마지막으로 **성공해서 값을 받은** 시각. 한 번도 못 받았으면 null. */
  updatedAt: number | null
  now: number
  staleAfterMs?: number
}): FreshnessState {
  const { updatedAt, now, staleAfterMs = STALE_AFTER_MS } = args
  // ★두 번 말하지 않는다★ 한 번도 못 읽은 화면은 이미 `balanceSummaryState`·
  // `orderListState` 가 '못 읽었습니다' 를 말하고 있다. 여기서 또 말하면 겹친다.
  if (updatedAt === null) return { kind: 'unknown', label: null, note: null }

  const elapsed = now - updatedAt
  // 시스템 시계가 뒤로 간 경우(절전 복귀·시간 동기화). 방금 받은 값을 옛것이라
  // 말하지 않는다 — 모르면 막는 쪽이 아니라 조용한 쪽으로 틀린다.
  if (elapsed < staleAfterMs) {
    return { kind: 'fresh', label: `${hhmm(updatedAt)} 기준`, note: null }
  }
  return {
    kind: 'stale',
    label: `${hhmm(updatedAt)} 기준`,
    note:
      `그 뒤로 ${elapsedText(elapsed)} 동안 새 값이 오지 않았습니다 — ` +
      '키움 브리지 연결을 확인해주세요. 아래 값은 그때 값입니다.',
  }
}
