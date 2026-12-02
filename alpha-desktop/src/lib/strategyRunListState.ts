/**
 * 매매화면 '전략' 탭(`StrategyRunList`)이 **목록을 못 받았을 때** 무엇을 그려도
 * 되는지 정한다. 폰 예약 매매 탭(`scheduledListState.ts`, `3f9998a7`)의 PC 짝이다.
 *
 * ★고치기 전에 있던 것★ `StrategyRunList.load()` 가
 *   try { setItems(await listScheduled()) } catch { /* 마지막 성공 데이터 유지 *\/ }
 *   finally { setLoaded(true) }
 * 였다. 마지막 성공분을 남기는 것 자체는 옳았지만, **첫 조회가 실패하면 손에 든
 * 것이 없는 채로 `loaded` 가 켜진다.** 그러면 화면은
 *   「등록된 전략이 없습니다」 + [+ 종목 추가]
 * 를 낸다 — 한 번도 못 읽었는데 **계좌 사실로** 말한 것이다(§178).
 * 고객은 감시 중이던 예약 전략이 사라진 줄 알고 **같은 전략을 다시 등록한다.**
 * 서버가 살아나면 같은 종목에 진입 조건이 두 벌 걸린다(폰 화면㉓ 이 적어 둔 해와
 * 같다 — 취소는 목록이 보여야 할 수 있다).
 *
 * ★미인증도 같은 문장을 냈다★ `if (!getAuthToken()) { setItems([]); setLoaded(true) }`
 * 라 로그인 전에도 「등록된 전략이 없습니다」였다. 할 일이 다른 상태다.
 *
 * ★로딩 중에도 요약 세 칸이 숫자로 떴다★ 빈 상태 분기가 `loaded` 를 봤기 때문에
 * 첫 응답 전에는 아래 목록 UI 가 그대로 그려지고 「감시중 0개 · 보유중 0개」가
 * 집계 결과처럼 찍혔다. 세어 본 적이 없는 숫자다.
 *
 * ★조회 실패와 '등록한 전략이 없음' 은 다른 것이다★ 라우트는 전략이 없으면 200 으로
 * 빈 목록을 준다. 그건 진짜 계좌 사실이라 「등록된 전략이 없습니다」로 그려도 되고
 * [+ 종목 추가] 도 내밀어야 한다. 그 둘을 갈라 준다.
 *
 * 이 모듈은 판정만 한다. 등록·취소·재개·매수정지·조건식 재지정 호출 경로는
 * 한 줄도 건드리지 않는다.
 */

import { hhmm, elapsedText, STALE_AFTER_MS } from './dataFreshness'

export type StrategyRunListTone =
  /** 첫 조회가 아직 안 끝났다. */
  | 'loading'
  /** 토큰이 없다 — 전략이 있는지 **물어본 적조차 없다**. */
  | 'unauthed'
  /** 조회가 실패했고 보여 줄 것이 하나도 없다 — 전략이 있는지 **모른다**. */
  | 'failed'
  /** 조회는 실패했지만 직전 응답이 손에 있다 — 낡았을 수 있다. */
  | 'stale'
  /** 조회는 됐고, 등록한 전략이 정말 하나도 없다. */
  | 'empty'
  /** 조회가 됐고 목록이 있다. */
  | 'ready'

export interface StrategyRunListInput {
  /** 조회를 한 번이라도 **끝냈는가**(성공·실패 무관). */
  attempted?: boolean
  /** 마지막 조회가 **성공**했는가(목록이 비어 있어도 성공일 수 있다). */
  fetched?: boolean
  /** 로그인 토큰이 있는가. 없으면 조회 자체를 안 한다. */
  authed?: boolean
  /** 마지막 조회 실패 사유(서버가 준 문장). 없으면 붙이지 않는다. */
  errorText?: string | null
  /** 지금 화면이 들고 있는 전체 건수. */
  itemCount?: number
  /**
   * 마지막으로 **성공해서 목록을 받은** 시각(epoch ms). 한 번도 못 받았으면 null.
   * ★`fetched` 와 다르다★ `fetched` 는 *마지막 한 번*이 성공했는지고, 이건 손에 든
   * 목록이 *언제 것*인지다. 이 탭은 `usePolling(load, 5000)` 이라 **창이 가려지면
   * 폴링이 멈춘다**(저사양 PC 대응) — 그 구간에는 실패한 적이 없어서 `fetched` 가
   * true 인 채로 목록만 몇 시간씩 낡는다. 그래서 시각을 따로 받는다.
   */
  updatedAt?: number | null
  /** 지금 시각(epoch ms). 없으면 경과를 지어내지 않고 시각만 말한다. */
  now?: number
}

export interface StrategyRunListView {
  tone: StrategyRunListTone
  /** 요약 세 칸(감시중·보유중·총 투입)을 **숫자로** 그려도 되는가. */
  showStats: boolean
  /** 「등록된 전략이 없습니다」 + [+ 종목 추가] 라는 **계좌 사실** 화면을 내도 되는가. */
  showEmptyBox: boolean
  /** 수치 대신 놓을 한 줄. 무엇을 해야 값이 나오는지 말한다. */
  notice: string | null
  /** 목록 위에 붙일 낡음 표시(없으면 줄 자체를 안 그린다). */
  staleHint: string | null
  /**
   * 화면의 목록이 **언제 기준인지** 한 줄('13:52 기준' · 오래됐으면 '13:52 기준 · 3분 전').
   * 받은 적이 없으면 null — 그 화면은 이미 `notice` 로 '못 읽었습니다' 를 말하고
   * 있으므로 두 번 말하지 않는다(`dataFreshness.freshnessState` 와 같은 규칙).
   */
  freshLine: string | null
  /** 위 줄을 경고색으로 낼 것인가(`STALE_AFTER_MS` 넘게 새 목록이 없었다). */
  freshStale: boolean
}

/** 실패 문구 — 폴링이 5초라 고객이 따로 할 일이 없다는 것까지 말한다. */
const NOTICE_FAILED = '전략 목록을 불러오지 못했습니다 — 5초마다 다시 시도합니다.'
const NOTICE_UNAUTHED = '로그인하면 등록한 전략을 볼 수 있습니다.'
const HINT_STALE = '최신 목록을 받지 못했습니다 · 마지막으로 받은 내용입니다'

/** 사유가 있으면 괄호로 덧붙인다. 없으면 빈 괄호를 지어내지 않는다. */
function withReason(base: string, errorText?: string | null): string {
  const reason = (errorText ?? '').trim()
  return reason ? `${base} (${reason})` : base
}

/**
 * ★'모른다' 를 '없다' 로 그리지 않는다★ 이 함수의 유일한 규칙이다.
 *
 * ★데이터가 플래그보다 우선★ 목록을 이미 들고 있으면 마지막 조회가 실패했어도
 * 그것으로 그린다 — 5초 폴링이 한 번 끊겼다고 **실제로 감시 중인 전략을 숨기지
 * 않는다**(숨기면 고객이 취소·정정을 못 한다). 대신 낡았을 수 있다고 말한다.
 */
export function strategyRunListView(input: StrategyRunListInput): StrategyRunListView {
  const fresh = freshLineOf(input)
  return { ...baseView(input), freshLine: fresh.line, freshStale: fresh.stale }
}

/**
 * 목록이 **언제 기준인지**. 표기는 `dataFreshness` 한 벌을 그대로 쓴다
 * (`hhmm`·`elapsedText`·`STALE_AFTER_MS`) — 같은 패널의 체결/미체결 탭
 * `FreshnessLine` 과 시각이 다른 모양으로 찍히면 고객이 두 값을 비교할 수 없다.
 *
 * ★조치 문구는 갈린다★ `freshnessState()` 를 통째로 쓰지 않은 이유다. 그쪽 `note` 는
 * 「키움 브리지 연결을 확인해주세요」인데 이 목록은 브리지가 아니라 백엔드 REST 다.
 * 여기서 고객이 할 일은 브리지 확인이 아니라 **이 값이 지금 것이 아님을 아는 것**이다.
 *
 * ★경과를 지어내지 않는다★ `now` 가 없거나 시계가 뒤로 갔으면(절전 복귀·시간 동기화)
 * 경과를 붙이지 않고 시각만 말한다 — 방금 받은 목록을 옛것이라 부르지 않는다.
 */
function freshLineOf(input: StrategyRunListInput): { line: string | null; stale: boolean } {
  const at = input.updatedAt
  if (typeof at !== 'number' || !Number.isFinite(at)) return { line: null, stale: false }

  const base = `${hhmm(at)} 기준`
  const now = input.now
  if (typeof now !== 'number' || !Number.isFinite(now)) return { line: base, stale: false }

  const elapsed = now - at
  if (elapsed < STALE_AFTER_MS) return { line: base, stale: false }
  return { line: `${base} · ${elapsedText(elapsed)} 전`, stale: true }
}

/** 위 규칙(모른다≠없다)만 판정한다. 신선도는 `freshLineOf` 가 따로 붙인다. */
function baseView(input: StrategyRunListInput): Omit<StrategyRunListView, 'freshLine' | 'freshStale'> {
  const count = Math.max(0, Math.trunc(Number(input.itemCount ?? 0)) || 0)
  const attempted = input.attempted === true
  const fetched = input.fetched === true
  const authed = input.authed !== false

  if (count > 0) {
    if (!fetched && attempted) {
      return {
        tone: 'stale',
        showStats: true,
        showEmptyBox: false,
        notice: null,
        staleHint: withReason(HINT_STALE, input.errorText),
      }
    }
    return { tone: 'ready', showStats: true, showEmptyBox: false, notice: null, staleHint: null }
  }

  if (!authed) {
    return {
      tone: 'unauthed',
      showStats: false,
      showEmptyBox: false,
      notice: NOTICE_UNAUTHED,
      staleHint: null,
    }
  }

  if (fetched) {
    return { tone: 'empty', showStats: true, showEmptyBox: true, notice: null, staleHint: null }
  }

  if (attempted) {
    return {
      tone: 'failed',
      showStats: false,
      showEmptyBox: false,
      notice: withReason(NOTICE_FAILED, input.errorText),
      staleHint: null,
    }
  }

  return { tone: 'loading', showStats: false, showEmptyBox: false, notice: null, staleHint: null }
}
