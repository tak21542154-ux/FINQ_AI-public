// 「어느 화면을 봤다」를 서버에 남긴다 (2026-09-17)
//
// ★폰(`alpha-mobile/src/services/appTrack.ts`)과 같은 규칙 한 벌★
//   ① 고객의 것을 보내지 않는다 — 값은 `appTrackPath` 가 정한다.
//   ② 앱을 방해하지 않는다 — 기다리지 않고 보내고, 어떤 실패도 안 던진다.
//   ③ 같은 화면을 두 번 세지 않는다 — 부풀린 숫자로 판단하지 않기 위해서다(§178).
//
// ★PC 는 한 가지가 더 있다★ 창을 **닫을 때**도 같은 setter 가 불린다(`false`).
//   닫는 것은 «이동» 이 아니므로 세지 않는다 — 안 그러면 한 번 열고 닫을 때마다
//   두 번 세어 방문이 두 배로 부푼다.

import { API_BASE } from './config'
import { trackPath, isTrackEvent, type TrackEvent } from './appTrackPath'

/** 이 프로그램 실행 한 번을 묶는 값. ★사람이 아니라 «실행» 을 가리킨다★ */
const SESSION_ID = `pc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

/** 직전에 보낸 화면. 같은 것을 두 번 세지 않는다. */
let lastScreenPath: string | null = null

let enabled = true
export function setTrackEnabled(on: boolean): void {
  enabled = on
}

/** 한 건 보낸다. 기다리지 않아도 되고, 실패는 삼킨다. */
export function track(event: TrackEvent, screen?: string | null): void {
  if (!enabled) return
  if (!isTrackEvent(event)) return
  const path = trackPath(screen ?? '')

  if (event === 'pageview') {
    if (path === lastScreenPath) return
    lastScreenPath = path
  }

  try {
    void fetch(`${API_BASE}/api/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event, path, session_id: SESSION_ID }),
    }).catch(() => {
      // 서버가 죽었든 인터넷이 끊겼든 — 기록이 없을 뿐이다. 프로그램은 그대로 산다.
    })
  } catch {
    // `fetch` 가 없는 환경에서도 멈추지 않는다.
  }
}

/** 화면·창에 들어간 것. ★열 때만 부른다 — 닫는 것은 이동이 아니다★ */
export function trackScreen(screen: string): void {
  track('pageview', screen)
}

/** 프로그램을 켠 순간 한 번. */
export function trackAppOpen(): void {
  track('app_open', 'main')
}

/** 시험이 상태를 되돌릴 자리(다른 시험에 새지 않게). */
export function __resetTrackStateForTest(): void {
  lastScreenPath = null
  enabled = true
}

export { SESSION_ID as TRACK_SESSION_ID }
