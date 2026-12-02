/**
 * 「어느 화면을 봤다」를 서버에 남긴다 (2026-09-17).
 *
 * ── 왜 ─────────────────────────────────────────────────────────────────────
 * 백엔드 `POST /api/track` 과 어드민 8종은 이미 있고 운영에서 돈다(실측:
 * `app_open`·`pageview` 모두 200 `{"ok": true}`). **그런데 앱에서 부르는 곳이
 * 0곳이었다** — 고객이 어느 화면에서 막히는지, 어디서 그만두는지 알 방법이 없었다.
 *
 * ── ★이 파일이 지켜야 하는 것 셋★ ──────────────────────────────────────────
 * ① **고객의 것을 보내지 않는다.** 보낼 값은 `lib/appTrackPath` 가 정한다 —
 *    쿼리·숫자는 버리고 미리 정한 화면 이름만 남는다. 여기서 값을 만들지 않는다.
 * ② **앱을 방해하지 않는다.** 기록은 덤이다. 네트워크가 끊겼든 서버가 죽었든
 *    화면은 그대로 돌아야 한다 — 절대 throw 하지 않고 절대 await 를 강요하지 않는다.
 * ③ **같은 화면을 두 번 세지 않는다.** expo-router 는 같은 경로로 여러 번
 *    통보할 수 있다. 직전과 같으면 보내지 않는다 — 안 그러면 「상위 페이지」가
 *    거짓으로 부풀고, 그 숫자를 보고 판단을 내리게 된다(§178).
 */
import { API_BASE } from '../lib/config';
import { trackPath, isTrackEvent, type TrackEvent } from '../lib/appTrackPath';

/** 이 앱 실행 한 번을 묶는 값. ★사람이 아니라 «실행» 을 가리킨다★ */
const SESSION_ID = `app-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** 직전에 보낸 화면. 같은 것을 두 번 세지 않는다. */
let lastScreenPath: string | null = null;

/** 기록을 끌 수 있는 손잡이(시험·진단용). 기본은 켜짐. */
let enabled = true;
export function setTrackEnabled(on: boolean): void {
  enabled = on;
}

/**
 * 한 건 보낸다. **기다리지 않아도 된다** — 실패는 삼킨다.
 *
 * ★`await` 를 강요하지 않는 이유★ 화면 전환 경로에서 부르는데, 여기서 기다리면
 * 서버가 느린 날 화면이 같이 느려진다. 기록 때문에 제품이 굼떠지면 본말전도다.
 */
export function track(event: TrackEvent, route?: string | null): void {
  if (!enabled) return;
  if (!isTrackEvent(event)) return;          // 서버가 모르는 이름을 보내지 않는다
  const path = trackPath(route ?? '');

  if (event === 'pageview') {
    if (path === lastScreenPath) return;     // 같은 화면 연속 — 세지 않는다
    lastScreenPath = path;
  }

  // ★fire-and-forget★ 반환값을 기다리지 않고, 어떤 실패도 밖으로 내보내지 않는다.
  try {
    void fetch(`${API_BASE}/api/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event, path, session_id: SESSION_ID }),
    }).catch(() => {
      // 서버가 죽었든 비행기모드든 — 기록이 없을 뿐이다. 화면은 그대로 산다.
    });
  } catch {
    // `fetch` 자체가 없는 환경(구형 런타임·시험)에서도 앱을 멈추지 않는다.
  }
}

/** 앱을 켠 순간 한 번. */
export function trackAppOpen(): void {
  track('app_open', '/app/launch');
}

/** 시험이 상태를 되돌릴 자리(다른 시험에 새지 않게). */
export function __resetTrackStateForTest(): void {
  lastScreenPath = null;
  enabled = true;
}

export { SESSION_ID as TRACK_SESSION_ID };
