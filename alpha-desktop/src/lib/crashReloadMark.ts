/**
 * crashReloadMark — 「이 오류 화면에서 [앱 새로고침] 을 눌렀다」는 **한 번 쓰는 쪽지**
 * (2026-09-12, 조각 ⓐ-1ᵃ²)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ 오류 화면의 되풀이 줄(`crashRepeatNote`)은
 * 고객에게 「[다시 시도] 를 눌러도 같은 화면이 돌아온다면 **[앱 새로고침]** 을 눌러
 * 주세요」라고 시킨다. 그런데 그 버튼은 `window.location.reload()` 라서 렌더러가 통째로
 * 다시 뜨고(`AppErrorBoundary.handleReload`), 다시 뜬 경계는 아직 아무것도 안 잡은
 * 상태다 — `state.repeatCount` 가 `null` 이다. 그래서 **시킨 대로 눌렀는데 또 터진**
 * 고객이 보는 것은 「N+1번째입니다. … [앱 새로고침] 을 눌러 주세요」 — 방금 해 본
 * 것을 또 시키는 말이다. 「새로고침해도 소용없다」는 사실은 그 화면 어디에도 없다.
 *
 * ★왜 횟수로는 못 하나★ 횟수(`RecentError.count`)는 [앱 새로고침]·앱 종료에도 남지만
 * (`recentErrorsStore`), **무엇 때문에 올랐는지**를 모른다. 어제 두 번 터진 것과
 * 「방금 새로고침을 눌렀는데 또 터진 것」이 똑같이 2다. 새로 담아야 하는 것은 횟수가
 * 아니라 **고객이 그 버튼을 눌렀다는 사실**이다.
 *
 * ★§178 — 지어내지 않는다★
 * · 담는 것은 **열쇠와 누른 시각**뿐이다. 스택·계좌·종목을 여기 담지 않는다.
 * · 쪽지는 **읽는 즉시 지운다**(한 번 쓰고 버린다). 안 지우면 다음에 같은 오류가 날
 *   때마다 「새로고침했는데도」가 계속 뜬다 — 누른 적 없는 고객에게까지.
 * · **열쇠가 같을 때만** 참이다. 새로고침한 뒤 «다른» 오류가 나면 그것은 새로고침이
 *   못 고친 것이 아니라 다른 사고다.
 * · 저장소가 막혀 못 남기면 **없던 일**이다(조용히 false). 화면은 종전 줄만 그린다.
 * · **7일**이 지난 쪽지는 버린다 — 이 화면이 말하는 기록의 보관기간과 같은 자
 *   (`RECENT_ERRORS_MAX_AGE_MS`)를 쓴다. 그보다 오래된 것을 「눌렀는데도」라고
 *   읽으면 인과를 지어내는 것이다.
 */

/** 버전을 붙인다 — 모양이 바뀌면 옛 값을 오해하지 않고 그냥 버린다. */
export const CRASH_RELOAD_MARK_KEY = 'finq.crashReloadMark.v1'

/** 7일. 「최근 오류」 보관기간(`RECENT_ERRORS_MAX_AGE_MS`)과 같은 자다. */
export const CRASH_RELOAD_MARK_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

/** `localStorage` 중 우리가 쓰는 것만. 테스트가 가짜를 넣을 수 있게 좁게 잡았다. */
export type StorageLike = {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

/**
 * 저장된 글자 → 「이 열쇠의 오류로 방금 새로고침했는가」. 못 읽거나·열쇠가 다르거나·
 * 오래됐으면 **false**.
 *
 * ★미래 시각은 봐 준다★ 고객이 PC 시계를 바꿨을 수 있다. 누른 것은 누른 것이라
 * 시계 때문에 방금 누른 쪽지를 버리지 않는다 — 반대쪽(오래된 것)만 버린다.
 * (`supportOpenRequest` 와 같은 규칙이다.)
 */
export function parseCrashReloadMark(
  raw: string | null | undefined,
  key: string,
  nowMs: number,
  opts: { maxAgeMs?: number } = {},
): boolean {
  const maxAgeMs = opts.maxAgeMs ?? CRASH_RELOAD_MARK_MAX_AGE_MS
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
  const atMs = o.atMs
  if (typeof atMs !== 'number' || !Number.isFinite(atMs)) return false
  return nowMs - atMs <= maxAgeMs
}

export function serializeCrashReloadMark(key: string, nowMs: number): string {
  return JSON.stringify({ v: 1, key, atMs: nowMs })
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
 * 「이 오류로 새로고침한다」를 남긴다. **남기지 못하면 `false`** — 부른 쪽이 거짓말을
 * 안 하게. 남기든 못 남기든 새로고침 자체는 그대로 한다(쪽지는 부수적이다).
 */
export function markCrashReload(key: string, nowMs: number, storage?: StorageLike | null): boolean {
  const s = pick(storage)
  if (!s || !key) return false
  try {
    s.setItem(CRASH_RELOAD_MARK_KEY, serializeCrashReloadMark(key, nowMs))
    return true
  } catch {
    // 용량 초과·저장 차단.
    return false
  }
}

/**
 * 쪽지를 **집어 가며 지운다**. 열쇠가 달라도 지운다 — 새로고침 뒤 다른 오류가 났다면
 * 그 쪽지는 이미 쓸모를 잃었고, 남겨 두면 나중에 우연히 같은 열쇠가 났을 때
 * 「눌렀는데도」를 지어낸다.
 */
export function takeCrashReloadMark(
  key: string,
  nowMs: number,
  storage?: StorageLike | null,
  opts: { maxAgeMs?: number } = {},
): boolean {
  const s = pick(storage)
  if (!s) return false
  let raw: string | null = null
  try {
    raw = s.getItem(CRASH_RELOAD_MARK_KEY)
  } catch {
    return false
  }
  if (raw === null) return false
  try {
    s.removeItem(CRASH_RELOAD_MARK_KEY)
  } catch {
    // 못 지워도 판정은 그대로 한다(다음 번에 오래돼서 걸러진다).
  }
  return parseCrashReloadMark(raw, key, nowMs, opts)
}
