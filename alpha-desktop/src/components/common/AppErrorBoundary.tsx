// 앱 전체를 감싸는 에러 경계 (2026-09-10)
//
// ★고치는 것★ 지금까지 이 앱에는 에러 경계가 **한 개도 없었다**(실측: `componentDidCatch`
// ·`getDerivedStateFromError`·`react-error-boundary` grep 0건). React 18 은 잡히지 않은
// 렌더 오류에 트리 전체를 언마운트하므로 화면이 **흰 종이**가 됐고, 이 앱은 창틀을 직접
// 그려(`components/TitleBar.tsx`) 주소창이 없으니 새로고침할 손잡이조차 없었다.
//
// 문구·사유 판단은 전부 `lib/appCrashNotice.ts`(순수)에 있다 — 여기서는 그리기만 한다.
//
// ★스타일을 인라인으로 둔 이유★ 여기까지 온 것은 「무엇이 깨졌는지 모르는 상태」다.
// 마지막 화면만큼은 앱의 테마·클래스가 어떻든 읽히게 둔다.
//
// ★그런데 글자 크기는 rem 이다 (조각 ᵈʳᵛ-ᶜʳˢʰˢᶜˡ · 2026-10-14)★ 인라인 px 로 두면
// 접근성 「큰글씨」(115/130/145%)를 켠 고객에게 이 화면만 안 커진다 —
// `applyAccessibility()` 는 **html 루트의 인라인 `font-size`** 를 바꾸므로
// (`store/useAccessibilityStore.ts`) rem 은 ★앱 CSS·클래스가 어떻든★ 따라 커진다.
// 위의 「테마·클래스가 어떻든」 원칙과 어긋나지 않는다. 16px 기준 정확 환산이라
// 배율 100% 에서 바뀌는 픽셀은 0 이다(1.25rem=20 · 0.84375rem=13.5 · 0.8125rem=13 ·
// 0.78125rem=12.5 · 0.75rem=12). 늘어난 높이는 맨 바깥 `overflowY:'auto'` 가 받는다.
// ★일부러 px 로 남긴 것★ 상자 폭(`maxWidth:720`)·여백·`textarea` 높이(180) —
// 폭까지 키우면 창보다 넓어질 수 있고, `textarea` 는 제 안에서 스크롤된다.
// ★아직 안 한 것(§178)★ `<App/>` 의 **첫 렌더**가 터진 회에는 `applyAccessibility()`
// 가 아직 안 돌아 루트 배율이 없다 — 그 회는 종전과 똑같이 100% 로 그려진다.

import React from 'react'
import {
  CRASH_TITLE,
  CRASH_TRADING_NOTE,
  CRASH_REPORT_NOTE,
  CRASH_KEPT_NOTE,
  CRASH_BOARD_BUTTON,
  CRASH_BOARD_FAILED_NOTE,
  CRASH_BOARD_PENDING_NOTE,
  crashRepeatNote,
  crashReloadFailedNote,
  crashRestartFailedNote,
  crashReason,
  crashDetail,
  crashCopyText,
  crashLogEntry,
  crashRepeatCount,
  type CrashDetail,
} from '../../lib/appCrashNotice'
import {
  CRASH_SUBMIT_BUTTON,
  CRASH_SUBMIT_SENDING,
  crashReportNote,
  crashReportPost,
  crashSubmittedText,
  crashSubmitFailText,
  crashPostBlockedReason,
  type CrashSubmitStage,
} from '../../lib/crashReportSubmit'
import { SUPPORT_BOARD_NAME } from '../../lib/supportBoardView'
import { createSupportPost, getAuthToken } from '../../api/backend'
import { recentErrors, type RecentErrorLog } from '../../lib/recentErrors'
import { requestSupportBoard, supportOpenPostId } from '../../lib/supportOpenRequest'
import { markCrashReload, takeCrashReloadMark } from '../../lib/crashReloadMark'
import { markCrashSeen, takeCrashSeenMark } from '../../lib/crashSeenMark'

type Props = {
  children: React.ReactNode
  /** 사라진 오류를 게시판에서 다시 꺼낼 수 있게 담아 두는 곳. 기본은 앱 공용 하나(테스트가 갈아 끼운다). */
  log?: RecentErrorLog
  /** 지금 이 고객이 게시판에 글을 쓸 수 있는가(로그인 토큰). 기본은 실제 토큰. */
  authed?: () => boolean
  /** 게시판 글 작성. 기본은 실제 `POST /api/support/posts`. */
  submitPost?: (body: {
    kind: string; title: string; content: string; app_version?: string; platform?: string
  }) => Promise<{ id?: number } | null | undefined>
}

type State = {
  error: unknown
  componentStack: string | null
  at: string | null
  appVersion: string | null
  /** null = 아직 안 눌렀다 · true = 클립보드에 들어갔다 · false = 못 넣었다(직접 복사) */
  copied: boolean | null
  /** 같은 오류가 최근 7일 동안 몇 번째인가. **모르면 null**(화면이 그 줄을 안 그린다). */
  repeatCount: number | null
  /** null = 아직 안 눌렀다 · true = 쪽지를 남겼다(다시 뜬다) · false = 못 남겼다(손으로 가야 한다) */
  boardAsked: boolean | null
  /** 직전에 이 오류로 [앱 새로고침] 을 눌렀는데 또 났는가. **모르면 false**(그 줄을 안 그린다). */
  reloadFailed: boolean
  /**
   * 이 오류 화면을 **다른 판**(앱을 껐다 켬·게시판 열기로 다시 뜸)에서 이미 봤는가.
   * **모르면 false**(그 줄을 안 그린다). 조각 ⓐ-1ᵃ²′.
   */
  restartFailed: boolean
  /** 게시판 접수 진행. `idle` = 아직 안 눌렀다 — 그 전에는 한 글자도 안 보낸다(§178). */
  submitStage: CrashSubmitStage
  /** 접수가 끝난 뒤 화면에 적을 말. **서버가 답한 뒤에만** 채운다. */
  submitNote: string | null
  /**
   * 방금 접수한 글의 번호 (2026-09-17, 조각 ⓐ-3‴).
   * 이것을 쪽지에 실어 게시판이 **그 글을 펼친 채** 뜨게 한다.
   * **서버가 번호를 안 줘으면 `null`** — 지어내지 않고 종전처럼 목록을 연다(§178).
   */
  submittedPostId: number | null
}

const EMPTY: State = {
  error: null, componentStack: null, at: null, appVersion: null, copied: null,
  repeatCount: null, boardAsked: null, reloadFailed: false, restartFailed: false,
  submitStage: 'idle', submitNote: null, submittedPostId: null,
}

const C = {
  bg: '#0B0F1A',
  panel: '#111725',
  border: '#28324A',
  text: '#F1F5F9',
  muted: '#8B98AC',
  warn: '#F5A623',
  btn: '#1B2233',
  btnPrimary: '#2563EB',
}

export default class AppErrorBoundary extends React.Component<Props, State> {
  state: State = EMPTY

  static getDerivedStateFromError(error: unknown): Partial<State> {
    // ★시각은 오류가 난 그때를 적는다★ 고객이 게시판에 붙여 넣을 때가 아니다.
    let at: string | null = null
    try {
      at = new Date().toISOString()
    } catch {
      at = null
    }
    return { error, at }
  }

  componentDidCatch(error: unknown, info: { componentStack?: string | null }) {
    // React 는 이미 콘솔에 찍는다. 여기서는 컴포넌트 스택만 붙잡아 둔다.
    this.setState({ componentStack: info?.componentStack ?? null })
    // ★[다시 시도] 를 눌러도 무슨 일이었는지 말할 수 있게 담아 둔다★ 지금까지 이
    //   화면의 오류는 어디에도 안 남아, [오류 내용 복사] 를 안 누른 고객은 게시판에
    //   「그냥 안 됩니다」밖에 적을 수 없었다. 담는 시각은 **오류가 난 그때**다
    //   (`state.at` — 고객이 게시판을 여는 때가 아니다).
    //   담다가 터져도 이 화면까지 죽이지 않는다 — 여기는 마지막 화면이다.
    //   ★담은 김에 몇 번째인지 되읽는다★ 세는 일은 이미 `recentErrors` 가 하고
    //   있었다(`RecentError.count`) — 여기가 **읽지 않았을 뿐**이다. 못 읽으면
    //   `null` 로 두고 화면이 그 줄을 아예 안 그린다(§178).
    try {
      const { key, text } = crashLogEntry(error)
      const at = this.state.at ? Date.parse(this.state.at) : NaN
      const log = this.props.log ?? recentErrors
      log.record(key, text, Number.isNaN(at) ? Date.now() : at)
      // ★열쇠로 찾지 않고 **고객이 읽는 문장**으로 모아 센다(조각 ⓐ-1ᵃ¹)★ 담는 열쇠는
      //   다듬기 전 원문이라, `apiErrorText` 가 서로 다른 원문을 같은 문장으로 모으는
      //   경우(경로만 다른 API 실패·네트워크 실패 네 갈래) 같아 보이는 두 오류가 따로
      //   세어진다 — 두 번 본 고객이 되풀이 안내를 한 줄도 못 받았다. 담는 규칙은
      //   그대로 두고(이 PC 의 7일치·폰과 갈리지 않게) 읽는 쪽에서 모은다.
      this.setState({ repeatCount: crashRepeatCount(log.list(), text) })
    } catch {
      /* 기록은 부수적이다 */
    }
    // ★시킨 대로 [앱 새로고침] 을 눌렀는데 또 난 것인지를 여기서 집는다(조각 ⓐ-1ᵃ²)★
    //   `handleReload` 는 `location.reload()` 라 렌더러가 통째로 다시 뜬다 — 메모리에는
    //   아무것도 안 남으므로 「눌렀다」는 사실만 저장소에 담아 두었다가 여기서 집어
    //   가며 지운다(한 번 쓰고 버린다). 열쇠가 다르면 false — 다른 사고다.
    //   집다가 터져도 이 마지막 화면까지 죽이지 않는다.
    // ★창을 직접 닫고 다시 연 고객도 여기서 집는다(조각 ⓐ-1ᵃ²′)★ 위 쪽지는 [앱
    //   새로고침] 의 `onClick` 에만 붙어 있어, 우리가 먼저 권한 길(`CRASH_KEPT_NOTE`
    //   — 「앱을 껐다 켜도」)로 돌아온 고객에게는 아무 말도 못 했다. 그래서 오류 화면이
    //   **뜬 그때**를 판 id 와 함께 담아 두고, 다음에 «다른 판»에서 같은 오류가 나면
    //   집어 간다. [다시 시도] 로 같은 판에서 두 번 잡힌 회는 판 id 가 같아 false 다 —
    //   일어나지 않은 「다시 뜸」을 지어내지 않는다.
    try {
      const { key } = crashLogEntry(error)
      const now = Date.now()
      const reloadFailed = takeCrashReloadMark(key, now)
      const seenBefore = takeCrashSeenMark(key, now)
      if (reloadFailed) this.setState({ reloadFailed: true })
      // 새로고침을 실제로 누르고 온 회에는 그 줄이 더 정확하다 — 두 줄을 같이 세우지
      // 않는다(판정은 `crashRestartFailedNote` 가 한 벌로 한다).
      if (seenBefore) this.setState({ restartFailed: true })
      // ★이 회도 담아 둔다★ 지금 이 판에서 본 것이므로, 다음 판에서 같은 오류가 나면
      //   그때 「앱이 다시 뜬 뒤에도」를 말할 수 있다. 못 담아도 화면은 그대로 뜬다.
      markCrashSeen(key, now)
    } catch {
      /* 못 집었으면 없던 일이다 — 그 줄을 안 그린다(§178) */
    }
    // 버전을 **못 읽으면 지어내지 않는다**(§178) — 그 줄이 보고서에서 빠질 뿐이다.
    void window.electronAPI?.getAppInfo?.()
      .then((i) => { if (i?.version) this.setState({ appVersion: i.version }) })
      .catch(() => { /* 구버전 main — 버전 없이 보고한다 */ })
    void error
  }

  private detail(): CrashDetail {
    const { error, componentStack, appVersion, at } = this.state
    return crashDetail(error, componentStack, appVersion, at)
  }

  private handleRetry = () => {
    // 다시 그려 본다. 같은 오류가 또 나면 이 화면으로 그대로 돌아온다(갇히지 않는다).
    this.setState(EMPTY)
  }

  private handleReload = () => {
    // ★누른 사실을 담아 둔다(조각 ⓐ-1ᵃ²)★ 다시 뜬 경계가 이것을 집어, 같은 오류가
    //   또 나면 「새로고침으로는 안 풀렸다」를 말할 수 있다. 못 담아도 새로고침은
    //   그대로 한다 — 쪽지는 부수적이고, 고객의 손잡이를 막을 이유가 없다.
    //   ★[고객 게시판 열기] 쪽은 담지 않는다★ 그 새로고침은 «다시 해 보려는» 것이
    //   아니라 게시판으로 가려는 것이라, 또 터져도 「새로고침이 안 통했다」가 아니다.
    try {
      markCrashReload(crashLogEntry(this.state.error).key, Date.now())
    } catch {
      /* 담기는 부수적이다 */
    }
    try {
      window.location.reload()
    } catch {
      /* 새로고침조차 막히면 [다시 시도] 가 남아 있다 */
    }
  }

  /**
   * ★게시판으로 «가는» 손잡이 — 지금까지 이름만 말하고 끝냈다(조각 ⓐ-2)★
   *
   * 게시판은 라우트가 아니라 매매 화면 상단줄의 모달이고(`ToolTabsBar`), 그 상단줄은
   * 지금 언마운트된 트리 안에 있다. 이 앱에 라우터는 없다 — 그래서 **쪽지를 남기고
   * 다시 띄운다.** 다시 뜬 상단줄이 그 쪽지를 집어 게시판을 연다.
   *
   * ★§178 — 못 남겼으면 새로고침도 하지 않는다★ 쪽지 없이 새로고침하면 게시판은
   * 안 열리는데 화면만 날아가, 고객은 「눌렀더니 그냥 껐다 켜졌다」를 겪는다.
   * 그 경우 손으로 갈 길을 적는다(`CRASH_BOARD_FAILED_NOTE`).
   */
  private handleOpenBoard = () => {
    let ok = false
    try {
      // 방금 접수한 글이 있으면 그 번호를 실어 보낸다 — 게시판이 목록이 아니라
      // 그 글을 펼친 채 뜼도록(조각 ⓐ-3‴). 모르면 `null` 이고 종전과 같은 동작이다.
      ok = requestSupportBoard(Date.now(), undefined, { postId: this.state.submittedPostId })
    } catch {
      ok = false
    }
    this.setState({ boardAsked: ok })
    if (!ok) return
    try {
      window.location.reload()
    } catch {
      // 새로고침이 막히면 쪽지는 남아 있다 — 고객이 앱을 껐다 켜도 그때 열린다.
    }
  }

  /**
   * ★게시판까지 «가지 않고» 이 자리에서 접수한다 (2026-09-16)★
   *
   * 여태 이 화면이 시킨 일은 여섯 걸음이었다 — 복사 → 새로고침 → 로그인 → 게시판 열기
   * → 글쓰기 → 붙여 넣기. 앱이 방금 멈춘 고객에게다. 보낼 곳(`POST /api/support/posts`)
   * 은 게시판 화면이 이미 쓰고 있었고, 없던 것은 **이 자리의 버튼 하나**였다.
   *
   * ★§178★ 누르기 전에는 아무것도 안 보낸다 · 서버가 답하기 전에 「접수했습니다」라고
   * 하지 않는다 · 글 번호를 못 읽으면 번호를 적지 않는다 · 실패하면 실패라고 적고
   * 여태 쓰던 복사·게시판 길을 그대로 남긴다.
   */
  private handleSubmitReport = () => {
    if (this.state.submitStage === 'sending' || this.state.submitStage === 'done') return
    const post = crashReportPost(this.detail())
    if (!post) {
      // 눌렀는데 아무 일도 안 나는 것이 제일 나쁘다 — 왜 못 보내는지 적는다.
      this.setState({ submitStage: 'failed', submitNote: crashPostBlockedReason() })
      return
    }
    this.setState({ submitStage: 'sending', submitNote: null })
    const send = this.props.submitPost ?? createSupportPost
    void Promise.resolve()
      .then(() => send({
        kind: post.kind,
        title: post.title,
        content: post.content,
        app_version: post.appVersion,
        platform: post.platform,
      }))
      .then((resp) => {
        this.setState({
          submitStage: 'done',
          submitNote: crashSubmittedText(resp?.id),
          // 양의 정수가 아니면 `null` — 문구(`crashSubmittedText`)와 **같은 기준**으로
          // 가른다. 번호를 적지 않은 화면이 그 번호로 글을 열면 안 된다.
          submittedPostId: supportOpenPostId(resp?.id),
        })
      })
      .catch((e) => {
        this.setState({ submitStage: 'failed', submitNote: crashSubmitFailText(e) })
      })
  }

  private handleCopy = () => {
    const text = crashCopyText(this.detail())
    // ★복사했다고 먼저 말하지 않는다(§178)★ 실제로 들어간 뒤에만 그렇게 적고,
    //   못 넣었으면 원문을 화면에 펼쳐 손으로 고를 수 있게 한다.
    try {
      const p = navigator?.clipboard?.writeText?.(text)
      if (p && typeof p.then === 'function') {
        void p.then(() => this.setState({ copied: true })).catch(() => this.setState({ copied: false }))
        return
      }
    } catch {
      /* 아래로 */
    }
    this.setState({ copied: false })
  }

  render() {
    if (this.state.error === null) return this.props.children

    const reason = crashReason(this.state.error)
    const copyText = crashCopyText(this.detail())
    // ★못 할 일을 손잡이로 보여 주지 않는다★ 게시판 경로는 전부 인증 경로라
    //   (`app/api/routes/support.py`) 토큰이 없으면 눌러도 401 이다. 그때는 버튼을
    //   내놓지 않고 여태 쓰던 문장(복사 → 게시판)을 그대로 적는다.
    let canSubmit = false
    try {
      canSubmit = this.props.authed ? this.props.authed() : !!getAuthToken()
    } catch {
      canSubmit = false   // 토큰을 못 읽으면 «보낼 수 있다»고 말하지 않는다
    }
    const reloadFailedNote = crashReloadFailedNote(this.state.reloadFailed)
    const restartFailedNote = crashRestartFailedNote(this.state.restartFailed, this.state.reloadFailed)
    const repeatNote = crashRepeatNote(this.state.repeatCount, {
      reloadFailed: this.state.reloadFailed,
      restartFailed: this.state.restartFailed,
    })

    return (
      <div style={{
        minHeight: '100vh', background: C.bg, color: C.text, padding: '48px 32px',
        fontFamily: 'Pretendard, system-ui, sans-serif', overflowY: 'auto',
      }}>
        <div style={{
          maxWidth: 720, margin: '0 auto', background: C.panel,
          border: `1px solid ${C.border}`, borderRadius: 12, padding: 28,
        }}>
          <div style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: 14 }}>⚠️ {CRASH_TITLE}</div>

          {/* ★사유를 모르면 이 줄 자체가 없다★ 빈칸을 지어낸 문장으로 채우지 않는다. */}
          {reason && (
            <div style={{
              background: C.btn, border: `1px solid ${C.border}`, borderRadius: 8,
              padding: '12px 14px', marginBottom: 14, fontSize: '0.84375rem',
              color: C.warn, wordBreak: 'break-word',
            }}>{reason}</div>
          )}

          <p style={{ fontSize: '0.84375rem', lineHeight: 1.7, color: C.text, margin: '0 0 12px' }}>
            {CRASH_TRADING_NOTE}
          </p>
          <p
            data-testid="crash_report_note"
            style={{ fontSize: '0.8125rem', lineHeight: 1.7, color: C.muted, margin: '0 0 20px' }}
          >
            {crashReportNote(canSubmit, CRASH_REPORT_NOTE)}
          </p>

          {/* ★처음이면 이 줄은 없다★ 한 번 난 것을 「반복됩니다」라고 하지 않는다(§178).
              버튼 «위»에 둔다 — 또 누르기 전에 읽어야 할 말이다. */}
          {/* ★방금 해 본 것을 또 시키지 않는다★ 새로고침을 누르고 온 고객에게만 뜬다.
              위 되풀이 줄은 그때 횟수만 말하고, 다음 손잡이는 이 줄이 가리킨다. */}
          {reloadFailedNote && (
            <p
              data-testid="crash_reload_failed_note"
              style={{
                background: C.btn, border: `1px solid ${C.warn}`, borderRadius: 8,
                padding: '11px 14px', margin: '0 0 16px', fontSize: '0.8125rem',
                lineHeight: 1.7, color: C.warn, wordBreak: 'keep-all',
              }}
            >{reloadFailedNote}</p>
          )}

          {/* ★새로고침 대신 «앱을 껐다 켠» 고객에게 (조각 ⓐ-1ᵃ²′)★ 위 줄과 함께
              뜨지 않는다 — 누른 버튼을 아는 회에는 그 버튼을 가리키는 위 줄이 더 정확하다. */}
          {restartFailedNote && (
            <p
              data-testid="crash_restart_failed_note"
              style={{
                background: C.btn, border: `1px solid ${C.warn}`, borderRadius: 8,
                padding: '11px 14px', margin: '0 0 16px', fontSize: '0.8125rem',
                lineHeight: 1.7, color: C.warn, wordBreak: 'keep-all',
              }}
            >{restartFailedNote}</p>
          )}

          {repeatNote && (
            <p
              data-testid="crash_repeat_note"
              style={{
                background: C.btn, border: `1px solid ${C.warn}`, borderRadius: 8,
                padding: '11px 14px', margin: '0 0 16px', fontSize: '0.8125rem',
                lineHeight: 1.7, color: C.warn, wordBreak: 'keep-all',
              }}
            >{repeatNote}</p>
          )}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button onClick={this.handleRetry} style={btnStyle(C.btnPrimary)}>다시 시도</button>
            <button onClick={this.handleReload} style={btnStyle(C.btn)}>앱 새로고침</button>
            <button onClick={this.handleCopy} style={btnStyle(C.btn)}>오류 내용 복사</button>
            <button
              data-testid="crash_open_board"
              onClick={this.handleOpenBoard}
              style={btnStyle(C.btn)}
            >{CRASH_BOARD_BUTTON}</button>
            {/* ★로그인한 고객에게만 보인다★ 위 `canSubmit` 참고 — 못 할 일은 안 내놓는다.
                끝난 뒤에는 다시 누르지 못하게 둔다(같은 오류가 여러 글로 쌓이면 CS 가
                같은 사고를 여러 건으로 읽는다). */}
            {canSubmit && (
              <button
                data-testid="crash_submit_report"
                onClick={this.handleSubmitReport}
                disabled={this.state.submitStage === 'sending' || this.state.submitStage === 'done'}
                style={btnStyle(this.state.submitStage === 'done' ? C.btn : C.btnPrimary)}
              >{this.state.submitStage === 'sending' ? CRASH_SUBMIT_SENDING : CRASH_SUBMIT_BUTTON}</button>
            )}
          </div>

          {/* ★서버가 답한 뒤에만 말한다(§178)★ 보내는 동안에는 버튼 글자만 바뀌고
              이 줄은 없다 — 「접수했습니다」를 먼저 적지 않는다. */}
          {this.state.submitNote && (
            <div
              data-testid={this.state.submitStage === 'done' ? 'crash_submit_done' : 'crash_submit_failed'}
              style={{
                marginTop: 12, fontSize: '0.78125rem', lineHeight: 1.7, wordBreak: 'keep-all',
                color: this.state.submitStage === 'done' ? C.muted : C.warn,
              }}
            >{this.state.submitNote}</div>
          )}

          {/* ★열었다고 먼저 말하지 않는다(§178)★ 쪽지를 실제로 남긴 뒤에만 「이어서
              열린다」고 적고, 못 남겼으면 손으로 갈 길을 적는다. */}
          {this.state.boardAsked === true && (
            <div data-testid="crash_board_pending" style={{ marginTop: 12, fontSize: '0.78125rem', color: C.muted }}>
              {CRASH_BOARD_PENDING_NOTE}
            </div>
          )}
          {this.state.boardAsked === false && (
            <div data-testid="crash_board_failed" style={{ marginTop: 12, fontSize: '0.78125rem', color: C.warn }}>
              {CRASH_BOARD_FAILED_NOTE}
            </div>
          )}

          {/* ★없는 것을 약속하지 않는다(§178)★ 담기는 것은 한 줄이지 스택이 아니고,
              [앱 새로고침]·앱 종료로 사라진다 — 그 사실을 그대로 적는다. */}
          <p style={{ fontSize: '0.78125rem', lineHeight: 1.7, color: C.muted, margin: '14px 0 0' }}>
            {CRASH_KEPT_NOTE}
          </p>

          {this.state.copied === true && (
            <div style={{ marginTop: 12, fontSize: '0.78125rem', color: C.muted }}>
              {`복사했습니다 — 「${SUPPORT_BOARD_NAME}」에 붙여 넣어 주세요.`}
            </div>
          )}

          {/* 복사가 막힌 환경에서는 「복사됐다」고 하지 않고 원문을 그대로 펼친다. */}
          {this.state.copied === false && (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: '0.78125rem', color: C.warn, marginBottom: 6 }}>
                클립보드에 넣지 못했습니다 — 아래 내용을 직접 복사해 주세요.
              </div>
              <textarea
                readOnly
                value={copyText}
                style={{
                  width: '100%', height: 180, background: C.bg, color: C.text,
                  border: `1px solid ${C.border}`, borderRadius: 8, padding: 10,
                  fontSize: '0.75rem', fontFamily: 'monospace', resize: 'vertical',
                }}
              />
            </div>
          )}
        </div>
      </div>
    )
  }
}

function btnStyle(bg: string): React.CSSProperties {
  return {
    background: bg, color: C.text, border: `1px solid ${C.border}`,
    borderRadius: 8, padding: '9px 16px', fontSize: '0.84375rem', cursor: 'pointer',
  }
}
