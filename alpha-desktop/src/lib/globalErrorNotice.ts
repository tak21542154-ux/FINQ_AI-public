// 렌더 **밖에서** 샌 오류를 고객에게 알리는 규칙 (2026-09-10, 조각 ⓑ)
//
// ★지어낸 문제가 아니다 — 소스로 셌다★
// · 앞 회차가 붙인 `AppErrorBoundary`(커밋 `f35061ab7`)는 **렌더 중** 오류만 잡는다.
//   클릭 핸들러·`setTimeout`·await 밖으로 샌 거절(rejection)은 경계에 안 걸린다.
// · 그 샌 것을 듣는 곳이 이 앱에 **0곳**이었다(`unhandledrejection`·`window.onerror`
//   grep — 유일한 1건은 이 사실을 적어 둔 주석이다).
// · 그런 자리는 실제로 있다: 최상위 `void <promise>` **31곳** · `.catch` 없는
//   `.then(` **35곳**(실측). 그중 하나가 실패하면 고객 화면은 **아무 말도 하지 않는다** —
//   흰 화면은 안 되지만 버튼을 눌러도 그냥 아무 일이 없다.
//
// ★이 파일이 하는 일★ 「알릴지 말지」와 「무엇을 말할지」만 정한다. 듣기·그리기는
// `installGlobalErrorNotice.ts` 가 한다. 순수 함수라 화면 없이 못박을 수 있다.
//
// ★§178 — 모르는 것은 적지 않는다★
// · 사유를 못 뽑으면 사유 줄 없이 **실패했다는 사실만** 적는다("알 수 없는 오류"로
//   빈칸을 채우지 않는다).
// · **접수되었다고 말하지 않는다.** 이 앱은 오류를 서버로 보내지 않는다
//   (`sendBeacon`·`/api/track` 호출부 0건, 실측).
// · **매매가 멈췄다고도, 멀쩡하다고도 단정하지 않는다.** 이 자리가 아는 것은
//   「방금 하던 일 하나가 실패했다」뿐이다.

import { crashReason } from './appCrashNotice'
import { SUPPORT_BOARD_NAME } from './supportBoardView'

/** 사유를 못 뽑았을 때도 이 한 줄은 사실이다 — 무언가 하나가 실패했다. */
export const GLOBAL_ERROR_TITLE = '작업 중 오류가 나서 멈췄습니다'

/** ★"접수되었습니다" 라고 하지 않는다(§178)★ 보내는 코드가 없다. */
export const GLOBAL_ERROR_REPORT_NOTE =
  `이 오류는 자동으로 접수되지 않습니다 — 같은 일이 되풀이되면 「${SUPPORT_BOARD_NAME}」에 남겨 주세요.`

/**
 * 알리지 **않을** 오류인지 본다. 알리지 않으면 그 사유를 돌려준다(테스트가 읽는다).
 *
 * ★고객이 겪은 실패가 아닌 것만 거른다★ 잡음을 줄이려고 진짜 실패를 삼키면
 * 이 조각이 고치려던 「조용히 사라짐」을 그대로 되풀이하는 셈이다.
 */
export function ignoreGlobalErrorReason(err: unknown): string | null {
  const anyErr = err as { name?: unknown; message?: unknown } | null | undefined
  const name = anyErr && typeof anyErr === 'object' ? String(anyErr.name ?? '') : ''
  let message = ''
  try {
    message = anyErr && typeof anyErr === 'object' ? String(anyErr.message ?? '') : String(err ?? '')
  } catch {
    message = ''
  }

  // ⑴ 우리가 **일부러 끊은** 요청. `api/backend.ts:192`·`api/bridge.ts:86` 는 시간초과에,
  //    `CoinChart.tsx:72`·`BacktestModal.tsx:260` 은 화면을 떠날 때 `abort()` 한다.
  //    고객이 시킨 일이 실패한 게 아니라 **필요 없어져 우리가 취소한 것**이다.
  //    ★이름이 남아 있을 때와 런타임이 쓴 그 두 문장만 본다★ "aborted" 가 들어간
  //    문장을 통째로 거르면 서버가 「…중단되었습니다」라고 준 **진짜 실패**까지 삼킨다.
  if (name === 'AbortError') return 'aborted'
  if (/^The (operation was aborted|user aborted a request)\b/i.test(message.trim())) {
    return 'aborted'
  }

  // ⑵ ResizeObserver 통지 잡음. 브라우저가 「이번 프레임에 다 못 전했다」고 알리는
  //    것이라 다음 프레임에 이어 그린다 — 고객이 겪는 실패가 아니다.
  //    ★이건 실측이 아니라 알려진 브라우저 동작에 기댄 판단이다★ 정직하게 적는다.
  if (/^ResizeObserver loop/i.test(message)) return 'resize-observer-noise'

  return null
}

export type GlobalErrorNoticeText = {
  /** 토스트 본문. 사유를 못 뽑았으면 제목만이다. */
  text: string
  /** 본문과 갈라 그릴 한 줄(접수되지 않는다는 사실). */
  warning: string
  /** 같은 오류가 되풀이될 때 묶어 세기 위한 열쇠. */
  key: string
}

/**
 * 오류 → 고객이 읽을 토스트. 알리지 않을 것이면 `null`.
 *
 * 사유 뽑기는 `crashReason` 을 그대로 쓴다 — 내부 API 경로(`/api/…`)와 JSON 껍데기를
 * 벗기는 규칙을 두 벌로 만들지 않는다.
 */
export function globalErrorNotice(err: unknown): GlobalErrorNoticeText | null {
  if (ignoreGlobalErrorReason(err) !== null) return null
  const reason = crashReason(err)
  return {
    text: reason ? `${GLOBAL_ERROR_TITLE} — ${reason}` : GLOBAL_ERROR_TITLE,
    warning: GLOBAL_ERROR_REPORT_NOTE,
    key: reason ?? GLOBAL_ERROR_TITLE,
  }
}

export type NoticeGate = (key: string, nowMs: number) => boolean

/**
 * 되풀이를 묶는 문지기.
 *
 * ★왜 필요한가★ 이 앱은 시세·체결·인스턴스를 **초 단위로 폴링**한다. 그 루프 하나가
 * 샌 거절을 내면 같은 문장이 몇 초마다 다시 뜬다 — 고객에게는 알림이 아니라 방해다.
 * · 같은 사유는 `cooldownMs` 동안 한 번만 (기본 60초)
 * · 서로 다른 사유가 한꺼번에 터져도 `minGapMs` 보다 촘촘히는 안 띄운다 (기본 2초)
 *
 * ★삼키는 것이 아니라 미루는 것이다★ 시간이 지나면 같은 사유도 다시 뜬다 — 문제가
 * 이어지고 있다는 사실 자체를 감추지 않기 위해서다. 시계는 밖에서 넣는다(테스트).
 */
export function createNoticeGate(cooldownMs = 60_000, minGapMs = 2_000): NoticeGate {
  const seen = new Map<string, number>()
  let lastAt = Number.NEGATIVE_INFINITY

  return (key: string, nowMs: number): boolean => {
    const prev = seen.get(key)
    if (prev !== undefined && nowMs - prev < cooldownMs) return false
    if (nowMs - lastAt < minGapMs) return false
    seen.set(key, nowMs)
    lastAt = nowMs
    // 오래된 열쇠는 버린다(하루 종일 켜 두는 앱이라 무한정 쌓이면 안 된다).
    if (seen.size > 50) {
      for (const [k, t] of seen) {
        if (nowMs - t >= cooldownMs) seen.delete(k)
      }
    }
    return true
  }
}
