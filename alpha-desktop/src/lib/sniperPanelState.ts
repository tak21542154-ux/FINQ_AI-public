// WILD_SNIPER 패널이 통계·포지션·가동상태를 낼지 말지의 판정 — 화면과 분리한 순수 함수.
//
// ★왜 필요한가★ 패널의 폴링(`WildSniperPanel.poll`)은 실패를 `catch {}` 로 조용히
// 삼킨다. 그래서 백엔드가 꺼져 있거나 인증이 없으면 `snap` 이 `null` 인 채로 남는데,
// 화면은 `?? 0` 으로 전부 채워 그렸다:
//   오늘 거래 `0회` · 오늘 PnL `+0.00`(초록) · 승률 `0.0%`(승 0 / 패 0) ·
//   누적 PnL `+0.00`(초록) · 「진행 포지션 없음」 · 배지 `정지`
// 한 번도 물어보지 못한 것을 **측정 결과처럼** 말한 것이다(§178).
//
// ★제일 나쁜 것은 「진행 포지션 없음」과 배지 `정지` 다★ 봇이 실제로 돌면서 TP/SL 을
// 걸어 둔 포지션을 들고 있어도, 상태를 못 읽으면 화면은 '포지션 없음 · 정지' 라고
// 단정한다. 고객은 봇이 멈춘 줄 알고 `▶ 시작` 을 누른다.
//
// ★그래서 판정에 '읽었는가' 를 함께 넣는다★ `balanceSummaryState.ts`·
// `selectedQuoteState.ts` 와 같은 한 벌이다 — 같은 결함에 같은 모양으로 답한다.

import { profitFetchedAtNote, kstHhmm } from './profitFetchedAt'
import { apiErrorText } from './apiErrorText'

export type SniperPanelKind =
  /** 인스턴스가 백엔드에 등록되지 않아 물어볼 대상이 없다. */
  | 'no_backend'
  /** 아직 첫 응답을 못 받았다(첫 폴링 진행 중). */
  | 'loading'
  /** 물어봤는데 못 읽었다(백엔드 미연결·미인증). */
  | 'unreachable'
  /** 읽었고, 봇이 한 번도 돌지 않아 스냅샷이 없다. 이건 **사실**이다. */
  | 'idle'
  /** 스냅샷을 읽었다. */
  | 'ready'

export interface SniperPanelState {
  kind: SniperPanelKind
  /** 통계 4타일(오늘거래·오늘PnL·승률·누적PnL)을 그릴지. 못 읽었으면 그리지 않는다. */
  showStats: boolean
  /** 추적종목·포지션·거래 목록을 그릴지(개수를 사실로 말해도 되는지). */
  showLists: boolean
  /** 가동/정지 배지를 단정해도 되는지. 못 읽었으면 `상태 미확인` 이다. */
  showRunState: boolean
  /**
   * 시작/정지 버튼을 누를 수 있는지. 상태를 모르는 채로 `▶ 시작` 을 내주면
   * 이미 돌고 있는 봇을 다시 켜라고 권하는 셈이 된다. 백엔드를 못 읽는 동안에는
   * 어차피 그 POST 도 실패한다 — 막고 사유를 말하는 쪽이 정직하다.
   */
  canControl: boolean
  /** 값이 없을 때 **무엇을 해야 값이 나오는지** 한 줄. 값이 있으면 null. */
  note: string | null
}

// 원인이 같으면 어디서든 같은 말을 해야 한다.
export const SNIPER_NO_BACKEND_NOTE =
  '이 인스턴스가 아직 서버에 등록되지 않았습니다 — 인스턴스 설정에서 연동을 완료해주세요.'
export const SNIPER_LOADING_NOTE = 'WILD_SNIPER 상태를 불러오는 중입니다…'

/** 어느 갈래에서도 참인 관측 사실. 원인을 단정하지 않는다. */
export const SNIPER_UNREACHABLE_HEAD = '봇 상태를 아직 읽지 못했습니다'
/** 사유를 한 마디도 못 얻었을 때 할 말 — 그때는 이 추측이 최선이다(종전 그대로). */
export const SNIPER_UNREACHABLE_ADVICE = '로그인과 서버 연결을 확인해주세요.'
/** 갈래를 가리지 않고 참이다 — 무엇을 «모르는지» 는 사유가 무엇이든 같다. */
export const SNIPER_UNREACHABLE_TAIL = '가동 여부·포지션은 확인되지 않았습니다.'
export const SNIPER_UNREACHABLE_NOTE =
  `${SNIPER_UNREACHABLE_HEAD} — ${SNIPER_UNREACHABLE_ADVICE} ${SNIPER_UNREACHABLE_TAIL}`
export const SNIPER_IDLE_NOTE = 'WILD_SNIPER 를 아직 한 번도 가동하지 않았습니다.'

/**
 * 못 읽은 회에 **왜 못 읽었는지**를 그 자리에 싣는다.
 *
 * ★지어낸 문제가 아니다(2026-09-20 · 소스로 셌다)★ `WildSniperPanel.poll` 의
 * `} catch {` 는 예외를 **인자로 받지도 않고** 버렸다. 그래서 갈래를 가리지 않고
 * 위 한 줄(「로그인과 백엔드 연결을 확인해주세요」)만 찍혔는데, 실제로 도착하는 말은
 * 그 추측과 다르다 — `apiFetch`(`src/api/backend.ts:272`)는 서버가 준 사유를
 * `` `${path} → ${status}: ${본문}` `` 에 실어 던진다:
 *   · `404: {"detail":"인스턴스를 찾을 수 없습니다."}`(`routes/sniper.py:81`)
 *     — 다른 기기에서 지운 계좌다. 다시 로그인해도 영영 안 풀린다.
 *   · `400: {"detail":"WILD_SNIPER 는 코인 자산군 전용입니다 (현재: stock)."}`(`:84`)
 *     — 이 패널은 «화면이 판정한» 자산군(`brokerAssetClass`)으로 뜨는데 서버는
 *     제 DB 행을 본다. 둘이 어긋나면 이 400 이 온다.
 *   · `서버가 응답하지 않습니다(140초 대기) …`(`backend.ts:232`) — 기다리면 풀린다.
 * 셋 다 **로그인·인터넷과 무관**한데 그렇게 말하고 있었다(§178).
 *
 * ★같은 패널 안에서 두 잣대를 두지 않는다★ 바로 아래 설정 블록은 이미 사유를 말한다
 * (`sniperConfigLoadNote(apiErrorText(e, …))` — `WildSniperPanel:136`). 위아래가
 * 서로 다르게 행동하고 있었다.
 *
 * ★새 어휘를 0줄 짓지 않는다★ 사유 뽑기는 `apiErrorText` 한 벌 그대로고(경로·상태코드·
 * JSON 껍데기를 걷어내는 규칙이 거기 한 곳에 있다), 머리말·꼬리는 종전 문장을 그대로
 * 쪼갠 것이다. **사유를 해석하지 않는다** — 받은 말을 그 자리에 옮길 뿐이다.
 */
export function sniperUnreachableNote(err: unknown): string {
  const why = apiErrorText(err, SNIPER_UNREACHABLE_ADVICE).trim()
  // 사유를 못 얻었으면 `apiErrorText` 가 `fallback`(= 종전 추측)을 그대로 돌려준다.
  // 그때는 종전 한 줄에서 글자 하나도 달라지지 않는다.
  if (!why || why === SNIPER_UNREACHABLE_ADVICE) return SNIPER_UNREACHABLE_NOTE
  return `${SNIPER_UNREACHABLE_HEAD} — ${why} ${SNIPER_UNREACHABLE_TAIL}`
}

export function sniperPanelState(args: {
  /** 인스턴스에 `backendId` 가 있는가. */
  hasBackend: boolean
  /** 상태 요청이 한 번이라도 응답했는가(성공적으로 끝났는가). */
  answered: boolean
  /** 마지막 요청이 실패했는가. */
  failed: boolean
  /** 응답으로 받은 스냅샷이 있는가. */
  hasSnapshot: boolean
  /**
   * 마지막 요청이 **터졌을 때 던져진 값**. 없으면 종전 문구 그대로다.
   * ★해석하지 않는다★ 여기서 하는 일은 받은 말을 그 자리에 옮기는 것뿐이다.
   */
  failError?: unknown
}): SniperPanelState {
  const { hasBackend, answered, failed, hasSnapshot } = args

  // ★플래그보다 데이터가 우선★ 스냅샷이 실제로 손에 있으면 어떤 플래그가 어긋나 있어도
  // `ready` 다 — 막는 쪽으로 틀리면 고객이 자기 봇의 **진짜 포지션**을 못 본다.
  if (hasSnapshot) {
    return { kind: 'ready', showStats: true, showLists: true, showRunState: true, canControl: true, note: null }
  }
  if (!hasBackend) {
    return {
      kind: 'no_backend',
      showStats: false, showLists: false, showRunState: false, canControl: false,
      note: SNIPER_NO_BACKEND_NOTE,
    }
  }
  if (failed) {
    return {
      kind: 'unreachable',
      showStats: false, showLists: false, showRunState: false, canControl: false,
      // ★'모른다' 를 그리는 규칙은 그대로다★ 바뀌는 것은 **무엇을 말하는가** 뿐이다.
      note: sniperUnreachableNote(args.failError),
    }
  }
  if (!answered) {
    return {
      kind: 'loading',
      showStats: false, showLists: false, showRunState: false, canControl: false,
      note: SNIPER_LOADING_NOTE,
    }
  }
  // 읽었고 스냅샷이 없다 = 봇이 한 번도 돌지 않았다. 이건 확인된 사실이라
  // '정지' 라고 말해도 되고, 시작도 눌러야 한다.
  return {
    kind: 'idle',
    showStats: false, showLists: false, showRunState: true, canControl: true,
    note: SNIPER_IDLE_NOTE,
  }
}


/**
 * ★조각 ㉻★ 폴링이 실패해도 **직전 스냅샷은 손에 남는다** — `poll()` 의 `catch` 는
 * `setSnap(null)` 을 하지 않는다(일부러 그렇다. 지우면 화면이 깜빡이고, 고객이
 * 자기 봇의 마지막으로 확인된 포지션마저 못 보게 된다).
 *
 * 그래서 장중에 백엔드가 죽으면 `sniperPanelState` 는 `hasSnapshot` 을 보고 `ready`
 * 를 내주고, 화면은 **몇 분 전 포지션·PnL 을 지금 것처럼** 계속 그린다. 값 자체는
 * 진짜였지만 **지금 값이 아니다** — 낡은 값을 현재값처럼 말하지 않는다(§178).
 *
 * ★값을 지우지 않는다. 언제 것인지 밝힌다★ `profitFetchedAt`(㉶·㉷)과 **같은 한 벌**로
 * 마지막으로 읽은 시각을 낸다. 다른 표현을 쓰면 같은 사실을 화면마다 다르게 말하게 된다.
 *
 * ★그리고 **왜** 못 읽는지도 같이 말한다(2026-09-24 · BACKLOG `ᵈʳᵛ-h⁴ᵐ⁶¹` · 소스로 셌다)★
 * 이 줄이 서는 회는 **손에 남은 스냅샷을 그리는** 회다 — 그 회에는 `sniperUnreachableNote`
 * 가 서지 않아, PC 에서 사유를 말하는 자리가 **0곳**이었다. 그런데 `WildSniperPanel` 은
 * 터진 값을 `failError` 로 **이미 쥐고 있었고**(`:85`), `sniperPanelState` 에만 넘겨줬다.
 * 고객이 해야 할 일은 갈래마다 다르다 — `401 인증 만료`(다시 로그인해야 풀린다) ·
 * `404: 인스턴스를 찾을 수 없습니다`(기다려도 영영 안 풀린다 · `routes/sniper.py:81`) ·
 * `서버가 응답하지 않습니다(140초 대기)`(기다리면 풀린다 · `backend.ts:232`).
 * 폰은 이미 그렇게 말한다(`alpha-mobile/src/lib/sniperPanelState.ts` `sniperStaleNote`).
 * PC 사본만 그때 같이 안 움직였다.
 *
 * ★새 어휘를 0줄 짓는다★ 사유 뽑기는 이 파일이 이미 쓰는 `apiErrorText` 한 벌 그대로고,
 * 머리말·뒷말은 종전 문장을 그대로 쪼갠 것이다. **사유를 해석하지 않는다.**
 *
 * ★사유를 못 얻은 회에는 한 글자도 안 붙인다(§178)★ 폰은 그때
 * 「로그인과 백엔드 연결을 확인해주세요」를 앞세우지만 그것은 **추측**이다. 이 줄은
 * 값이 눈앞에 그려져 있는 회에만 서므로(값이 없는 회는 `sniperUnreachableNote` 몫이다),
 * 사유를 모를 때는 종전과 **한 글자도 달라지지 않는다.** 폰과의 남은 갈림은 BACKLOG 몫이다.
 *
 * @param failed      마지막 요청이 실패했는가
 * @param hasSnapshot 손에 남아 있는 스냅샷이 있는가(없으면 `unreachable` 이 이미 말한다)
 * @param snapAt      스냅샷을 **성공적으로 받은** 시각(ms). 모르면 `null`.
 * @param now         지금(ms)
 * @param failError   터졌을 때 던져진 값. 없으면 종전 문구 그대로다. ★해석하지 않는다★
 */
export function sniperStaleNote(args: {
  failed: boolean
  hasSnapshot: boolean
  snapAt: number | null
  now: number
  failError?: unknown
}): string | null {
  const { failed, hasSnapshot, snapAt, now } = args
  // 읽고 있는 중이거나, 애초에 보여 줄 값이 없으면 이 줄은 필요 없다
  // (값이 없을 때는 `SNIPER_UNREACHABLE_NOTE` 가 이미 사유를 말한다).
  if (!failed || !hasSnapshot) return null
  const note = profitFetchedAtNote(snapAt, now)
  // ★시각을 모르면 지어내지 않는다★ 그래도 '지금 값이 아니다' 는 사실이라 말한다.
  const tail = note
    ? `아래 값은 ${note.text} 입니다. 그 사이 포지션·PnL 이 바뀌었을 수 있습니다.`
    : SNIPER_STALE_UNKNOWN_TAIL
  const why = staleFailReason(args.failError)
  return why ? `${SNIPER_STALE_HEAD} — ${why} ${tail}` : `${SNIPER_STALE_HEAD} — ${tail}`
}

/**
 * 던져진 값에서 **고객이 읽을 사유** 한 마디. 못 얻었으면 빈 문자열이다.
 *
 * `apiErrorText` 는 사유를 못 찾으면 `fallback` 을 그대로 돌려준다 — 그래서 화면에
 * 절대 안 쓰는 표식을 `fallback` 으로 주고, 그것이 돌아오면 「못 얻었다」로 읽는다.
 * 추측을 실을지 말지는 **부르는 자리마다 다르므로** 여기서 정하지 않는다.
 */
function staleFailReason(err: unknown): string {
  const NONE = '__sniper_stale_no_reason__'
  const why = apiErrorText(err, NONE).trim()
  return !why || why === NONE ? '' : why
}

/** 어느 갈래에서도 참인 관측 사실. 원인을 단정하지 않는다(폰과 글자가 같다). */
export const SNIPER_STALE_HEAD = '봇 상태를 지금 읽지 못하고 있습니다'

/** 받은 시각조차 모를 때. 그래도 '지금 값이 아니다' 는 참이다(폰과 글자가 같다). */
export const SNIPER_STALE_UNKNOWN_TAIL =
  '아래 값은 마지막으로 읽은 시점의 것이며 지금 값이 아닙니다.'

/** 시각도 모르고 **사유도 못 얻은** 회(구버전 상태에서 넘어온 경우). 종전 글자 그대로다. */
export const SNIPER_STALE_UNKNOWN_NOTE = `${SNIPER_STALE_HEAD} — ${SNIPER_STALE_UNKNOWN_TAIL}`

// ── 수치 칸·포지션 칸 바로 위 ────────────────────────────────────────────────
//
// ★왜 위의 한 줄로 모자라나(2026-09-24 · BACKLOG ᵈʳᵛ-o¹ᵇ¹⁵ᵃ¹ᵃ¹ᵃ¹ᵃ²ᵃ¹ · 소스로 셌다)★
// `sniperStaleNote` 가 서는 자리는 `WildSniperPanel.tsx` 의 **스크롤 영역 안**이다 —
// 패널은 `h-full flex flex-col overflow-hidden` 이고 본문은 `flex-1 overflow-auto`
// 라, 머리글(알약)만 `shrink-0` 으로 고정이고 그 한 줄은 내용과 **같이 밀려 올라간다.**
// 그 줄과 KPI 4박스 사이에는 정지 배너 · 지난정지 배너 · 안내 줄 · 설정 표(행 여섯 +
// 실계좌 경고 카드 + 드리프트/기본값 줄) · [시작]/[정지] 줄이 서고, KPI 와 「진행
// 포지션」 사이에는 「추적 종목」 칩 묶음(최대 24개)이 또 선다.
//
// 즉 «PC 는 화면이 높아 상단 한 줄이 같이 보인다» 는 폰 조각을 열 때의 전제는
// **거짓이었다.** 내려온 고객에게 남는 것은 초록 `+0.00` 같은 낡은 수치와, 낡은
// `TP`·`SL`·`HIGH`·경과 시간뿐이다 — 그것을 지금 값으로 읽으면 고객은 **손절이 아직
// 살아 있다고 믿는다**(§178 — 낡은 값을 현재값처럼 두지 않는다).
//
// ★새 표기 규칙을 짓지 않는다★ 폰이 같은 결함에 이미 답을 냈다(`sniperPanelState.ts`
// 의 `sniperStaleValuesNote`·`sniperStalePositionsNote`). 머리말·뒷말은 **한 글자도
// 안 바꾸고** 그대로 쓴다 — 같은 계좌를 PC 와 폰에서 볼 때 같은 말을 해야 한다.
// 시각만 이 앱의 한 벌(`kstHhmm`)로 적는다(PC 의 다른 낡음 줄과 같은 표기).
//
// ★사유는 여기서 반복하지 않는다★ 위 `sniperStaleNote` 몫이다. 같은 화면에서 같은
// 사유를 세 번 적으면 정작 이 자리에서 중요한 사실이 긴 문장 뒤로 묻힌다.

/** 앞세우는 사실 — 어느 갈래에서도 참이고, 줄이 잘려도 이것만은 남는다. */
export const SNIPER_STALE_VALUES_HEAD = '아래 수치는 지금 값이 아닙니다'

/** 「진행 포지션」 칸 바로 위에 세우는 첫 마디. */
export const SNIPER_STALE_POSITIONS_HEAD = '아래 포지션은 지금 상태가 아닙니다'

/**
 * 「언제 읽은 것인지」 한 마디. 낡음 줄이 둘 이상이어도 이 말은 **한 벌**이다.
 *
 * ★시각을 지어내지 않는다(§178)★ 못 읽는 값이면 시각 없이 사실만 말한다.
 */
function staleReadAtClause(snapAt: number | null): string {
  const ok = snapAt !== null && Number.isFinite(snapAt) && snapAt > 0
  return ok ? ` — ${kstHhmm(snapAt as number)} 에 읽은 것입니다.` : ' — 마지막으로 읽은 시점의 것입니다.'
}

/**
 * KPI 4박스 바로 위에 세울 짧은 줄. 잘 읽고 있거나 그릴 수치가 없으면 `null`.
 *
 * @param failed      마지막 상태 요청이 터졌는가
 * @param hasSnapshot 손에 남아 있는 스냅샷이 있는가(없으면 수치 칸 자체가 안 그려진다)
 * @param snapAt      스냅샷을 **성공적으로 받은** 시각(ms). 모르면 `null`.
 */
export function sniperStaleValuesNote(args: {
  failed: boolean
  hasSnapshot: boolean
  snapAt: number | null
}): string | null {
  const { failed, hasSnapshot, snapAt } = args
  if (!failed || !hasSnapshot) return null
  return `${SNIPER_STALE_VALUES_HEAD}${staleReadAtClause(snapAt)}`
}

/**
 * 「진행 포지션」 머리글과 첫 카드 **사이**에 세울 짧은 줄.
 *
 * ★목록이 빈 회도 그냥 두지 않는다★ 그 회의 「진행 포지션 없음」 은 **지금에 대한
 * 단정**인데 근거는 몇 분 전 것이다(§178). 그래서 뒷말만 갈라 같은 줄을 세운다 —
 * 그 회에 TP·SL 을 말하면 없는 포지션을 말하는 것이 된다.
 *
 * @param count 지금 그려지는 포지션 수. 0 이면 화면은 「없음」 칸을 그린다.
 */
export function sniperStalePositionsNote(args: {
  failed: boolean
  hasSnapshot: boolean
  snapAt: number | null
  count: number
}): string | null {
  const { failed, hasSnapshot, snapAt, count } = args
  if (!failed || !hasSnapshot) return null
  const tail = count > 0
    ? ' 그 뒤 TP·SL 이 닿았을 수 있습니다.'
    : ' 그 뒤 새로 잡힌 포지션이 있을 수 있습니다.'
  return `${SNIPER_STALE_POSITIONS_HEAD}${staleReadAtClause(snapAt)}${tail}`
}
