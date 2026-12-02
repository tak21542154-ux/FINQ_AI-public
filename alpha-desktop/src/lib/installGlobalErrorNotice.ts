// 렌더 밖으로 샌 오류를 **듣는** 자리 (2026-09-10, 조각 ⓑ)
//
// 무엇을 말할지는 전부 `globalErrorNotice.ts`(순수)에 있다. 여기서는 듣고 넘긴다.
//
// ★왜 토스트인가★ 에러 경계(`AppErrorBoundary`)처럼 화면을 통째로 덮으면 안 된다 —
// 여기 걸리는 것은 「앱이 죽었다」가 아니라 「하던 일 하나가 실패했다」다. 매매 화면을
// 가리면 고객이 포지션을 못 본다. 그래서 이미 있는 전역 토스트(`components/Toast.tsx`,
// 로그인 화면에서도 떠 있다 — `App.tsx:100`)에 실어 보낸다.
//
// ★기본 동작을 막지 않는다★ `preventDefault()` 를 부르지 않으므로 콘솔에는 그대로
// 찍힌다(개발자가 보던 것을 뺏지 않는다).

import { globalErrorNotice, createNoticeGate, type NoticeGate } from './globalErrorNotice'
import { recentErrors, type RecentErrorLog } from './recentErrors'
import { toastError } from '../components/Toast'

type Options = {
  /** 화면에 알리는 방법. 기본은 전역 토스트. */
  notify?: (text: string, warning: string) => void
  /** 시계. 기본은 `Date.now`. */
  now?: () => number
  /** 되풀이 묶기. 기본은 같은 사유 60초·서로 다른 사유 2초 간격. */
  gate?: NoticeGate
  /** 사라진 토스트를 다시 볼 수 있게 담아 두는 곳. 기본은 앱 공용 하나. */
  log?: RecentErrorLog
}

/**
 * `window` 에 두 귀를 붙인다. 되돌려 주는 함수를 부르면 다시 뗀다(테스트·HMR).
 *
 * · `unhandledrejection` — `.catch` 없이 샌 거절. 이 앱에서 가장 흔한 갈래다
 *   (최상위 `void <promise>` 31곳 · `.catch` 없는 `.then(` 35곳, 실측).
 * · `error` — 핸들러·`setTimeout` 안에서 던져진 오류.
 */
export function installGlobalErrorNotice(opts: Options = {}): () => void {
  const notify = opts.notify ?? ((text: string, warning: string) => toastError(text, { warning }))
  const now = opts.now ?? (() => Date.now())
  const gate = opts.gate ?? createNoticeGate()
  const log = opts.log ?? recentErrors

  const announce = (err: unknown) => {
    const notice = globalErrorNotice(err)
    if (!notice) return
    // ★문지기보다 **먼저** 담는다★ 토스트가 안 떠도 일어난 것은 일어난 것이다.
    //   고객이 게시판에 옮겨 적을 때 「몇 번 일어났는지」가 사라지면 안 된다.
    //   담다가 터져도 알림까지 죽이지 않는다.
    try { log.record(notice.key, notice.text, now()) } catch { /* 기록은 부수적이다 */ }
    if (!gate(notice.key, now())) return
    try {
      notify(notice.text, notice.warning)
    } catch {
      /* 알리다가 또 터지면 여기서 멈춘다 — 오류 알림이 오류를 낳게 두지 않는다 */
    }
  }

  const onRejection = (ev: Event) => {
    announce((ev as PromiseRejectionEvent).reason)
  }

  const onError = (ev: Event) => {
    // ★자원 로딩 실패는 여기 대상이 아니다★ `<img>`·`<script>` 가 못 불러와도 같은
    // `error` 이벤트가 오는데, 그때 `target` 은 **그 태그**이고 오류 객체가 없다.
    // 「작업이 실패했다」고 말할 근거가 없으므로 넘긴다(§178).
    // ★`target === window` 로 가르지 않는다★ 스크립트 오류의 target 이 window 와
    //   같은 객체가 아닌 실행 환경이 있어(테스트의 happy-dom 이 그렇다) 진짜 오류를
    //   통째로 놓친다. 「태그이면 자원」이라는 쪽으로 가른다.
    const target = (ev as ErrorEvent & { target?: unknown }).target as { tagName?: unknown } | null
    if (target && typeof target.tagName === 'string') return
    const e = ev as ErrorEvent
    announce(e.error ?? e.message)
  }

  window.addEventListener('unhandledrejection', onRejection)
  window.addEventListener('error', onError)

  return () => {
    window.removeEventListener('unhandledrejection', onRejection)
    window.removeEventListener('error', onError)
  }
}
