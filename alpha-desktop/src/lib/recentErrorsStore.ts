/**
 * recentErrorsStore — 「최근 오류」를 **앱을 껐다 켜도** 남게 담아 두는 자리
 * (2026-09-10, 조각 ⓑ-2‴)
 *
 * ★지어낸 문제가 아니다★ 앞 조각들(`5452ef245`·`38e918334`)이 오류를 담게 만들었지만
 * 담는 곳이 **메모리뿐**이었다. 그런데 오류 화면이 고객에게 권하는 손잡이 중 하나가
 * [앱 새로고침](`window.location.reload()`)이고, 앱이 멈추면 그걸 누르는 게 자연스럽다.
 * 누르면 그 순간 기록이 통째로 사라져, 「고객 게시판」에 적을 재료가 없어졌다
 * (실측: 이 파일이 생기기 전 데스크톱에 `localStorage` 로 오류를 남기는 곳 0건).
 *
 * ★이 파일이 하는 일★ **읽고 쓰는 규칙만** 정한다. 담는 규칙은 `recentErrors.ts` 다.
 * 파싱·보관기간 판정은 순수 함수로 빼서(`parseStoredErrors`) 시계를 밖에서 넣는다.
 *
 * ★보관 규칙 — 이렇게 정했다★
 * · **이 PC 안에만 둔다.** 서버로 보내지 않는다(보내는 코드는 이 앱에 아직 0건).
 * · **7일** 지난 줄은 읽을 때 버린다. 게시판에 적으려고 두는 것이라 그보다 오래
 *   쥐고 있을 이유가 없다.
 * · 개수 한도는 **여기서 정하지 않는다** — 담는 규칙(`recentErrors` 의 20건)이 하나뿐이어야
 *   저장한 것과 화면에 있는 것이 갈리지 않는다. 이 파일은 시킨 만큼만 담는다.
 * · 담는 것은 **이미 고객 화면에 떴던 문장**과 시각·횟수뿐이다. 종목명·금액·계좌를
 *   따로 담지 않는다(§178 개인정보 최소화).
 *
 * ★§178 — 못 읽으면 지어내지 않는다★ 저장된 값이 깨졌거나 모양이 다르면 **빈 목록**
 * 으로 시작한다. 반쯤 읽어서 있는 것처럼 꾸미지 않는다. 저장에 실패해도(용량 초과·
 * 저장소 차단) 앱은 한 군데도 안 멈춘다 — 기록은 부수적이다.
 */

import type { RecentError } from './recentErrors'

/** 버전을 붙인다 — 모양이 바뀌면 옛 값을 조용히 오해하지 않고 그냥 버린다. */
export const RECENT_ERRORS_STORAGE_KEY = 'finq.recentErrors.v1'

/** 7일. 게시판에 옮겨 적으려고 두는 것이라 그보다 길게 쥐지 않는다. */
export const RECENT_ERRORS_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

/** 한 줄 문장의 상한. 넘으면 잘라 담는다(무한히 커지는 것을 막는다). */
export const RECENT_ERROR_TEXT_MAX = 500

/** `localStorage` 중 우리가 쓰는 것만. 테스트가 가짜를 넣을 수 있게 좁게 잡았다. */
export type StorageLike = {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

export type RecentErrorStore = {
  /** 담아 둔 것을 **오래된 것부터** 돌려준다. 보관기간이 지난 줄은 여기서 버린다. */
  load: (nowMs: number) => RecentError[]
  /** 오래된 것부터 받은 목록을 그대로 담는다. 빈 목록이면 저장소에서 지운다. */
  save: (items: RecentError[]) => void
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

/** 한 줄을 검사해 온전한 것만 돌려준다. 조금이라도 모양이 다르면 `null`(버린다). */
function parseOne(raw: unknown): RecentError | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const key = typeof o.key === 'string' ? o.key : ''
  const text = typeof o.text === 'string' ? o.text : ''
  if (!key || !text) return null
  if (!isFiniteNumber(o.lastAtMs)) return null
  const lastAtMs = o.lastAtMs
  // 처음 시각이 없거나 나중보다 크면 나중 시각으로 맞춘다(뒤집힌 값을 그대로 적으면
  // 「처음 …」 이 마지막보다 늦게 찍힌다).
  const firstRaw = isFiniteNumber(o.firstAtMs) ? o.firstAtMs : lastAtMs
  const firstAtMs = firstRaw > lastAtMs ? lastAtMs : firstRaw
  // 횟수는 **줄이지 않는다** — 모르면 1번으로 본다(일어난 것은 일어났다).
  const count = isFiniteNumber(o.count) && o.count >= 1 ? Math.floor(o.count) : 1
  return {
    key,
    text: text.length > RECENT_ERROR_TEXT_MAX ? text.slice(0, RECENT_ERROR_TEXT_MAX) : text,
    firstAtMs,
    lastAtMs,
    count,
  }
}

/**
 * 저장된 글자 → 목록(**오래된 것부터**). 못 읽으면 빈 목록이다.
 *
 * ★미래 시각은 버리지 않는다★ 고객이 PC 시계를 바꾼 것일 수 있고, 실제로 일어난 일을
 * 시계 때문에 지우면 게시판에 적을 재료가 사라진다. 개수는 담는 쪽이 한도로 막는다.
 */
export function parseStoredErrors(
  raw: string | null | undefined,
  nowMs: number,
  opts: { maxAgeMs?: number } = {},
): RecentError[] {
  const maxAgeMs = opts.maxAgeMs ?? RECENT_ERRORS_MAX_AGE_MS
  if (!raw) return []

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!parsed || typeof parsed !== 'object') return []
  const items = (parsed as Record<string, unknown>).items
  if (!Array.isArray(items)) return []

  const kept: RecentError[] = []
  const seen = new Set<string>()
  for (const one of items) {
    const it = parseOne(one)
    if (!it) continue
    if (nowMs - it.lastAtMs > maxAgeMs) continue
    // 같은 열쇠가 두 번 적혀 있으면 **나중 것**을 남긴다(뒤가 최신이다).
    if (seen.has(it.key)) {
      const at = kept.findIndex((k) => k.key === it.key)
      if (at >= 0) kept.splice(at, 1)
    }
    seen.add(it.key)
    kept.push(it)
  }
  return kept
}

export function serializeStoredErrors(items: RecentError[]): string {
  return JSON.stringify({
    v: 1,
    items: items.map((it) => ({
      key: it.key,
      text: it.text.length > RECENT_ERROR_TEXT_MAX ? it.text.slice(0, RECENT_ERROR_TEXT_MAX) : it.text,
      firstAtMs: it.firstAtMs,
      lastAtMs: it.lastAtMs,
      count: it.count,
    })),
  })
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

/**
 * `localStorage` 에 담는 자리. 저장소가 없거나 던지면 **아무 일도 안 하고 조용히 산다**
 * (기록 때문에 앱이 멈추면 고치려던 것보다 나쁘다).
 */
export function createLocalRecentErrorStore(
  storage?: StorageLike | null,
  opts: { key?: string; maxAgeMs?: number } = {},
): RecentErrorStore {
  const key = opts.key ?? RECENT_ERRORS_STORAGE_KEY
  // 저장소는 **쓸 때** 찾는다 — 불러오는 시점에 없던 것이 나중에 생길 수 있다.
  const pick = (): StorageLike | null => (storage !== undefined ? storage : browserStorage())

  return {
    load(nowMs) {
      const s = pick()
      if (!s) return []
      try {
        return parseStoredErrors(s.getItem(key), nowMs, opts)
      } catch {
        return []
      }
    },
    save(items) {
      const s = pick()
      if (!s) return
      try {
        if (items.length === 0) {
          s.removeItem(key)
          return
        }
        s.setItem(key, serializeStoredErrors(items))
      } catch {
        // 용량 초과·저장 차단. 담긴 것은 메모리에 그대로 있다.
      }
    },
  }
}
