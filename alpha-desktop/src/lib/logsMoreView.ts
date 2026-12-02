/**
 * 「내 기록」 목록 **아래에 무엇을 그릴지** — 접속 기록·매매 로그 공통 한 벌.
 *
 * ★왜 이 파일이 생겼나(2026-09-14 실측, 수정 전 `MyLogsPanel.tsx`)★
 * PC 의 `LogTableFrame` 은 바닥에 `state.hasMore` 일 때 [더보기] 버튼 **하나만** 그렸다.
 * 그래서 두 가지가 없었다.
 *
 *  ① **다음 쪽을 못 받으면 읽던 목록이 통째로 사라졌다.** [더보기] 의 `catch` 가
 *     `failure` 를 채우는데, 프레임은 `state.failure` 가 있으면 표보다 **먼저**
 *     오류 화면으로 갈아탄다(`if (state.failure)` 가 데이터 표 앞에 있다). 즉
 *     50줄을 읽고 있다가 [더보기] 를 눌렀는데 인터넷이 잠깐 끊기면, 이미 손에 든
 *     50줄이 화면에서 없어지고 오류 화면만 남았다 — 거절 사유를 읽고 있던 고객이
 *     읽던 자리를 잃는다. 폰은 이 자리를 이미 「목록은 그대로 두고 아래에 사유 한 줄」
 *     로 풀어 뒀다(`alpha-mobile/src/lib/tradeLogView.ts` `tradeLogMoreView`).
 *  ② **「여기가 끝」이라고 말해 주는 줄이 없었다.** 버튼이 사라지는 것이 곧 끝이라,
 *     고객은 다 본 것인지 버튼이 안 그려진 것인지 구분할 수 없었다(§178 — 화면이
 *     말하지 않으면 고객이 지어낸다).
 *
 * ★새 규칙을 짓지 않는다★ 갈래(hidden·loading·failed·more·end)와 문장은 폰
 * `tradeLogMoreView` 가 이미 못박은 것을 그대로 쓴다. 두 앱은 서로 다른 패키지라
 * 소스를 공유하지 않는다(`brokerBrand` ↔ `brokerLabel` 과 같은 꼴).
 * ★「더 있나」 판정은 여기서 새로 하지 않는다★ 화면이 이미 `hasMore` 로 들고 있다
 * (겹친 줄을 거른 뒤 한 줄도 안 늘었으면 접는다 — `appendAccessLogs`·`appendTradeLogs`).
 * 그 판정을 여기서 다시 지으면 규칙이 두 벌이 된다.
 * ★§178★ 실패 사유는 해석하지 않고 `classifyLogsFailure` 가 준 말을 그대로 전한다.
 */

import type { LogsFailure } from './logsFetchState'

/**
 * · `hidden`  — 아래에 아무것도 안 붙인다(그릴 줄이 없다 — 빈 상태·첫 조회 실패는 본문의 몫).
 * · `loading` — 다음 쪽을 불러오는 중.
 * · `failed`  — 다음 쪽이 막혔다. ★읽던 줄은 그대로 남는다★
 * · `more`    — 더 있다. 누르면 한 쪽 더.
 * · `end`     — 여기가 끝이다.
 */
export type LogsMoreStage = 'hidden' | 'loading' | 'failed' | 'more' | 'end'

export interface LogsMoreView {
  stage: LogsMoreStage
  /** 버튼 글자(more·loading·failed) 또는 끝줄 문구(end). `hidden` 이면 null. */
  label: string | null
  /** 실패 제목. `failed` 일 때만. */
  note: string | null
  /** 실패 설명 — 고객이 다음에 할 일. `failed` 일 때만. */
  hint: string | null
  /** 서버/런타임이 준 원문. 있을 때만(§178 — 사유를 지어내지 않고 그대로 전한다). */
  detail: string | null
}

export interface LogsMoreInput {
  /** 지금 화면에 그려진 줄 수 */
  shown: number
  /** 서버가 준 기간 내 전체 건수 */
  total: number
  /** 화면이 판정해 둔 「더 있나」 */
  hasMore: boolean
  /** 다음 쪽을 부르는 중인가 */
  loadingMore: boolean
  /** ★다음 쪽만★ 실패했을 때의 갈래. 첫 조회 실패는 여기 오지 않는다(본문이 받는다). */
  moreFailure: LogsFailure | null
}

const n = (v: number) => v.toLocaleString('ko-KR')

export function logsMoreView(input: LogsMoreInput): LogsMoreView {
  const none = { note: null, hint: null, detail: null }

  // 그릴 줄이 없으면 아래에 아무것도 안 붙인다.
  if (input.shown <= 0) return { stage: 'hidden', label: null, ...none }

  if (input.loadingMore) return { stage: 'loading', label: '불러오는 중...', ...none }

  // ★목록을 지우지 않는다★ 다음 쪽이 막혀도 손에 든 줄은 그대로 두고 사유만 붙인다.
  if (input.moreFailure) {
    const f = input.moreFailure
    return {
      stage: 'failed',
      label: '다시 시도',
      note: f.title,
      hint: f.hint,
      detail: f.detail || null,
    }
  }

  if (input.hasMore) {
    // 건수는 서버가 준 `total` 이 손에 든 것보다 클 때만 적는다 — 지어내지 않는다.
    const label = input.total > input.shown
      ? `더보기 (기간 내 ${n(input.total)}건 중 ${n(input.shown)}건)`
      : '더보기'
    return { stage: 'more', label, ...none }
  }

  // 끝줄. `total` 을 아직 못 받았거나(0) 손에 든 줄이 그보다 적으면(겹침을 걸러
  // 더 못 받은 경우) 총계를 말하지 않고 **본 줄 수만** 적는다(§178).
  const label = input.total > 0 && input.shown >= input.total
    ? `기간 내 ${n(input.total)}건을 모두 보고 있습니다`
    : `${n(input.shown)}건을 모두 보고 있습니다`
  return { stage: 'end', label, ...none }
}

/**
 * 실패줄을 **화면 안으로 끌어와야 하는가** — 그 판정의 열쇠.
 *
 * ★왜 필요한가(2026-09-14 실측 · `_measure_mylogs_morerow.cjs`)★
 * 고객은 [더보기] 를 누르기 위해 이미 목록 **바닥**까지 내려와 있다. 실패줄은
 * 제목·설명·서버원문·버튼 네 줄이라 버튼 한 줄보다 훨씬 길고, 브라우저는
 * `scrollTop` 을 그대로 두므로 늘어난 만큼이 보이는 칸 **아래로 밀린다**.
 * 서랍(`BottomLogDrawer` h-20rem) 실물을 복제해 큰글씨 네 배율에서 쟀더니
 * 목록이 100% 75px · 115% 86px · 130% 97px · 145% 108px 만큼 자랐고,
 * 보이는 칸은 152~184px 뿐이라 **[다시 시도] 가 네 배율 전부에서 0px** —
 * 한 픽셀도 안 보였다. 고객이 보는 것은 붉은 제목 한 줄의 윗부분뿐이고,
 * 다시 시도할 방법은 스크롤을 더 내려야만 나온다.
 *
 * 열쇠가 `null` → 값 으로 바뀌는 순간에만 끌어오면 된다. [더보기] 를 다시 누르면
 * 화면이 `moreFailure` 를 지우므로(`loadingMore` 갈래) 같은 사유가 또 나도
 * 열쇠가 `null` 을 한 번 거친다 — 매 시도마다 정확히 한 번 동작한다.
 * ★실패가 아닐 때는 절대 끌어오지 않는다★ 고객이 위로 올려 읽고 있을 수 있다.
 */
export function logsMoreRevealKey(view: LogsMoreView): string | null {
  if (view.stage !== 'failed') return null
  return [view.note || '', view.hint || '', view.detail || ''].join('|')
}
