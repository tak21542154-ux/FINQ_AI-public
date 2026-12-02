/**
 * crashSeenMark — 「오류 화면이 **떴다**」는 쪽지 (2026-09-16, 조각 ⓐ-1ᵃ²′)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★
 * · 되풀이 줄(`crashRepeatNote`)이 고객에게 시키는 길은 [다시 시도] → **[앱 새로고침]**
 *   → [오류 내용 복사] 셋이고, 「새로고침해도 안 풀렸다」를 말하는 쪽지
 *   (`crashReloadMark`)는 **그 버튼의 `onClick` 에만** 붙어 있다
 *   (`AppErrorBoundary.handleReload` — `markCrashReload` 호출부는 그 1곳뿐).
 * · 그런데 이 앱은 창틀을 직접 그려 창 닫기 버튼이 늘 떠 있고(`components/TitleBar.tsx`),
 *   오류 화면 자체가 「앱을 껐다 켜도 … 다시 꺼낼 수 있습니다」라고 적는다
 *   (`CRASH_KEPT_NOTE`). 즉 **창을 직접 닫고 다시 여는 길을 우리가 먼저 말해 놓고**,
 *   그 길로 돌아온 고객에게는 아무 말도 못 했다 — 눌린 버튼이 없으니 쪽지도 없고,
 *   화면은 처음과 한 글자도 다르지 않게 또 「[앱 새로고침] 을 눌러 주세요」라고 적었다.
 *   고객은 방금 그보다 더 센 것(앱 종료)을 해 본 사람이다.
 *
 * ★왜 「앱 시작」을 쪽지로 삼지 않았나(BACKLOG 가 물은 것)★ 앱이 뜨는 것은 오류와
 * 무관한 일이 훨씬 많다 — 그것을 쪽지로 삼으면 어제 잘 쓰고 끈 고객이 오늘 처음 만난
 * 오류에까지 「다시 열어도 안 풀렸다」가 붙는다. 그래서 담는 때를 **오류 화면이 뜬
 * 그때**로 잡았다. 「오류 화면을 보고 껐는가」를 가르는 자는 그것 하나뿐이다.
 *
 * ★같은 앱이 켜져 있는 동안은 «다시 뜬 것»이 아니다★ [다시 시도] 는 상태만 비우므로
 * 같은 렌더러 안에서 경계가 두 번 잡을 수 있다(`AppErrorBoundary.handleRetry`).
 * 그때 「앱이 다시 뜬 뒤에도」라고 적으면 **일어나지 않은 일**이다. 그래서 쪽지에
 * 렌더러 한 판의 id(`rendererSessionId`)를 함께 담고, **담을 때와 다른 판에서 읽혔을
 * 때만** 참이다. `location.reload()` 는 렌더러를 통째로 다시 띄우므로 id 가 갈린다.
 *
 * ★§178 — 지어내지 않는다★
 * · 담는 것은 **열쇠·판 id·시각**뿐이다. 스택·계좌·종목을 여기 담지 않는다.
 * · **열쇠가 같을 때만** 참이다 — 다시 열어 «다른» 오류가 났다면 그것은 다시 열어도
 *   안 풀린 것이 아니라 다른 사고다.
 * · 읽는 즉시 지운다(한 번 쓰고 버린다). 안 지우면 나중에 우연히 같은 열쇠가 났을 때
 *   「다시 열어도」를 지어낸다.
 * · 저장소가 막혀 못 남기면 **없던 일**이다(조용히 false).
 * · **7일**이 지난 쪽지는 버린다 — 「최근 오류」 보관기간(`RECENT_ERRORS_MAX_AGE_MS`)·
 *   `crashReloadMark` 와 같은 자다. 그보다 오래된 것을 인과로 읽지 않는다.
 */

/** 버전을 붙인다 — 모양이 바뀌면 옛 값을 오해하지 않고 그냥 버린다. */
export const CRASH_SEEN_MARK_KEY = 'finq.crashSeenMark.v1'

/** 7일. `CRASH_RELOAD_MARK_MAX_AGE_MS` 와 같은 자다. */
export const CRASH_SEEN_MARK_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

/** `localStorage` 중 우리가 쓰는 것만. 테스트가 가짜를 넣을 수 있게 좁게 잡았다. */
export type StorageLike = {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

/**
 * 렌더러 한 판(= `location.reload()` 나 앱 종료로 갈리는 단위)을 가리키는 id.
 *
 * ★모듈이 한 번만 평가되는 것에 기댄다★ `import` 한 쪽이 몇 곳이든 값은 하나다.
 * `crypto.randomUUID` 가 없는 환경(구버전 Electron)에서도 도는 자리를 남긴다 —
 * 여기서 터지면 마지막 화면이 죽는다.
 */
const SESSION_ID: string = (() => {
  try {
    const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto
    if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  } catch {
    /* 아래로 */
  }
  return `s${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
})()

export function rendererSessionId(): string {
  return SESSION_ID
}

/**
 * 저장된 글자 → 「이 열쇠의 오류 화면을 **다른 판에서** 봤는가」.
 * 못 읽거나·열쇠가 다르거나·같은 판이거나·오래됐으면 **false**.
 *
 * ★미래 시각은 봐 준다★ 고객이 PC 시계를 바꿨을 수 있다. 본 것은 본 것이라 시계
 * 때문에 방금 남긴 쪽지를 버리지 않는다 — 반대쪽(오래된 것)만 버린다.
 * (`crashReloadMark`·`supportOpenRequest` 와 같은 규칙이다.)
 */
export function parseCrashSeenMark(
  raw: string | null | undefined,
  key: string,
  sessionId: string,
  nowMs: number,
  opts: { maxAgeMs?: number } = {},
): boolean {
  const maxAgeMs = opts.maxAgeMs ?? CRASH_SEEN_MARK_MAX_AGE_MS
  if (!raw || !key) return false
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return false
  }
  if (!parsed || typeof parsed !== 'object') return false
  const o = parsed as Record<string, unknown>
  if (typeof o.key !== 'string' || o.key !== key) return false
  // ★판 id 를 못 읽으면 false★ 같은 판에서 본 것인지 아닌지를 **모르는** 것이므로,
  //   「앱이 다시 떴다」고 말하지 않는다(§178 — 모르는 것을 참으로 세지 않는다).
  if (typeof o.sessionId !== 'string' || !o.sessionId) return false
  if (o.sessionId === sessionId) return false
  const atMs = o.atMs
  if (typeof atMs !== 'number' || !Number.isFinite(atMs)) return false
  return nowMs - atMs <= maxAgeMs
}

export function serializeCrashSeenMark(key: string, sessionId: string, nowMs: number): string {
  return JSON.stringify({ v: 1, key, sessionId, atMs: nowMs })
}

/** 브라우저 저장소가 아예 없거나 막힌 환경(스토리지 차단)에서는 `null`. */
function browserStorage(): StorageLike | null {
  try {
    const s = globalThis.localStorage
    return s ? (s as unknown as StorageLike) : null
  } catch {
    return null
  }
}

function pick(storage?: StorageLike | null): StorageLike | null {
  return storage !== undefined ? storage : browserStorage()
}

/**
 * 「이 오류 화면을 봤다」를 남긴다. **남기지 못하면 `false`** — 부른 쪽이 거짓말을
 * 안 하게. 남기든 못 남기든 화면은 그대로 뜬다(쪽지는 부수적이다).
 */
export function markCrashSeen(
  key: string,
  nowMs: number,
  storage?: StorageLike | null,
  sessionId: string = SESSION_ID,
): boolean {
  const s = pick(storage)
  if (!s || !key) return false
  try {
    s.setItem(CRASH_SEEN_MARK_KEY, serializeCrashSeenMark(key, sessionId, nowMs))
    return true
  } catch {
    // 용량 초과·저장 차단.
    return false
  }
}

/**
 * 쪽지를 **집어 가며 지운다**. 열쇠가 달라도 지운다 — 다시 열어 다른 오류가 났다면
 * 그 쪽지는 쓸모를 잃었고, 남겨 두면 나중에 우연히 같은 열쇠가 났을 때 「다시
 * 열어도」를 지어낸다(`takeCrashReloadMark` 와 같은 규칙).
 */
export function takeCrashSeenMark(
  key: string,
  nowMs: number,
  storage?: StorageLike | null,
  opts: { maxAgeMs?: number; sessionId?: string } = {},
): boolean {
  const s = pick(storage)
  if (!s) return false
  let raw: string | null = null
  try {
    raw = s.getItem(CRASH_SEEN_MARK_KEY)
  } catch {
    return false
  }
  if (raw === null) return false
  try {
    s.removeItem(CRASH_SEEN_MARK_KEY)
  } catch {
    // 못 지워도 판정은 그대로 한다(다음 번에 오래돼서 걸러진다).
  }
  return parseCrashSeenMark(raw, key, opts.sessionId ?? SESSION_ID, nowMs, opts)
}
