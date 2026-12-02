/**
 * priceAlertMissLog — 「보유종목 ±2/5/10% 도달」 알림을 **끝내 못 보낸 회**를
 * 나중에 되돌아볼 수 있게 이 PC 에 담아 두는 자리 (2026-09-23, 조각 ᵈʳᵛ-h⁴ᵐ¹ᵉ²)
 *
 * ★지어낸 문제가 아니다(소스로 셌다 · 추측 0건)★ 앞 조각 `ᵈʳᵛ-h⁴ᵐ¹ᵉ¹`(`e0d975116`)가
 * **말하는 것**을 고쳤다 — 세 번을 다 쓰고도 못 보낸 회에 토스트 한 줄을 띄운다.
 * 그런데 그 토스트는 **8초 뒤 사라지고 한 실행에 한 번만** 뜬다. 고객이 그 8초에
 * 자리를 비웠으면(화장실·다른 창) 그 말은 **다시 못 본다** — 다음 도달에도 안 뜨고,
 * 「±10% 알림을 켜 뒀는데 왜 안 왔지」를 물을 자리는 여전히 0곳이었다.
 *
 * ★자리를 이렇게 고른 이유★ 항목이 적어 둔 막힘은 「어느 창에 쌓을지가 먼저다
 * (「📨 텔레그램 알림」 창인지, 마이페이지인지)」였다. 재어 보니 **고를 것이 없었다** —
 * 토스트가 이미 `[👤 마이페이지] › [✈ 텔레그램 알림 설정]` 로 **데려가고 있다**
 * (`PRICE_ALERT_FIX_HERE`). 고객이 그 말을 듣고 가는 자리에 기록이 없으면 헛걸음이다.
 * 그래서 **토스트가 가리키는 바로 그 창**(`components/modals/TelegramModal`)에 쌓는다.
 *
 * ★새 말을 짓지 않는다★ 갈래마다 할 말은 `priceAlertOutcomeReason` 한 벌을 그대로
 * 부른다. 같은 실패를 두 말로 적으면 한쪽이 낡는다(이 레인이 반복해 고쳐 온 병이다).
 *
 * ★보관 규칙 — `recentErrorsStore` 와 같은 뜻으로 맞췄다★
 * · **이 PC 안에만 둔다.** 서버로 보내지 않는다.
 * · **7일** 지난 줄은 읽을 때 버린다. 개수는 **20건**까지 — 오래된 것부터 밀려난다.
 * · 담는 것은 **종목 이름·임계값·갈래·시각·횟수**뿐이다. 금액·평균단가·계좌번호는
 *   담지 않는다(§178 개인정보 최소화). 종목 이름은 「어느 알림이 안 왔나」가 이 목록의
 *   전부라서 뺄 수 없다 — 대신 이 PC 밖으로 나가지 않는다.
 * · 못 읽으면 **빈 목록**으로 시작한다. 반쯤 읽어서 있는 것처럼 꾸미지 않는다(§178).
 * · 저장에 실패해도(용량 초과·저장소 차단) 알림 경로는 한 군데도 안 멈춘다 —
 *   기록은 부수적이다.
 */

import type { StorageLike } from './recentErrorsStore'
import { PRICE_ALERT_MAX_ATTEMPTS, type PriceAlertSendSlot } from './priceAlertSendGate'
import {
  PRICE_ALERT_KEPT_IN_INBOX,
  priceAlertOutcomeReason, type PriceAlertSendOutcome,
} from './priceAlertUndeliveredNotice'

/** 버전을 붙인다 — 모양이 바뀌면 옛 값을 조용히 오해하지 않고 그냥 버린다. */
export const PRICE_ALERT_MISS_STORAGE_KEY = 'finq.priceAlertMiss.v1'

/** 7일. 「왜 안 왔지」를 되짚으려고 두는 것이라 그보다 길게 쥐지 않는다. */
export const PRICE_ALERT_MISS_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

/** 담아 둘 줄 수의 상한. 넘으면 **오래된 것부터** 밀려난다. */
export const PRICE_ALERT_MISS_LIMIT = 20

/** 종목 이름 한 줄의 상한(저장소가 무한히 커지는 것을 막는다). */
export const PRICE_ALERT_MISS_NAME_MAX = 60

/** 못 보낸 도달 한 건. */
export interface PriceAlertMiss {
  /** 같은 종목·같은 임계값·같은 갈래는 한 줄로 모은다. */
  key: string
  stockName: string
  /** ±2 · ±5 · ±10 중 하나(퍼센트). */
  threshold: number
  outcome: PriceAlertSendOutcome
  firstAtMs: number
  lastAtMs: number
  count: number
  /**
   * 서버가 그 도달을 **앱 알림함에 남겼다고 말해 준** 회인가(조각 ᵈʳᵛ-h⁴ᵐ¹ᵉ³ᵇ¹).
   *
   * ★왜 있나(소스로 셌다 · 추측 0건)★ 그 앞 조각이 **토스트**에는 「이 알림은 [실시간 매매]
   * 탭의 [🔔 알림함] 에 남아 있습니다」를 붙였는데, 토스트는 **8초 뒤 사라진다.**
   * 나중에 여기를 열어 되돌아보는 고객은 사유만 읽고 — 텔레그램을 쓸 생각이 없는
   * 고객에게 유일하게 쓸모 있는 그 말을 **다시는 못 봤다.**
   *
   * ★모르는 회에는 아예 없다(§178)★ **정확히 `true`** 일 때만 담는다.
   * 없거나 `false` 면 「남았는지 모른다」이고 화면은 한 글자도 안 적는다 —
   * 「알림함에 있다」고 적어 두고 비어 있으면 고객이 헛걸음한다.
   * (그래서 **선택 칸**이다. 이 칸이 없던 옛 기록은 그대로 읽히고, 다만 그 말을 안 한다 —
   * 저장 키를 올려 고객의 7일치 기록을 버릴 까닭이 없다.)
   */
  savedToInbox?: boolean
}

/** 한 줄로 모으는 열쇠. 갈래까지 넣는다 — 사유가 바뀌면 **다른 일**이다. */
export function priceAlertMissKey(
  code: string, threshold: number, outcome: PriceAlertSendOutcome,
): string {
  return `${code}|${threshold}|${outcome}`
}

/**
 * 지금 **기록할 때**인가.
 *
 * `priceAlertShouldNotice` 와 갈라 둔다 — 토스트는 **한 실행에 한 번**이지만
 * 기록은 종목마다 남아야 한다(「어느 알림이 안 왔나」가 이 목록의 전부다).
 * 말하는 조건과 담는 조건이 같은 줄에 있으면 한쪽을 고칠 때 다른 쪽이 딸려 온다.
 */
export function priceAlertShouldLog(slot: PriceAlertSendSlot | undefined | null): boolean {
  if (!slot || slot.sent) return false
  return slot.attempts >= PRICE_ALERT_MAX_ATTEMPTS
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

const OUTCOMES: readonly PriceAlertSendOutcome[] = [
  'no_token', 'not_logged_in', 'server_error', 'no_answer', 'not_delivered',
]

/** 한 줄을 검사해 온전한 것만 돌려준다. 조금이라도 모양이 다르면 `null`(버린다). */
function parseOne(raw: unknown): PriceAlertMiss | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const key = typeof o.key === 'string' ? o.key : ''
  const stockName = typeof o.stockName === 'string' ? o.stockName : ''
  if (!key || !stockName) return null
  // `delivered` 는 여기 담길 일이 없다 — 담겨 있으면 모양이 다른 값이므로 버린다.
  const outcome = OUTCOMES.find((c) => c === o.outcome)
  if (!outcome) return null
  if (!isFiniteNumber(o.threshold)) return null
  if (!isFiniteNumber(o.lastAtMs)) return null
  const lastAtMs = o.lastAtMs
  // 처음 시각이 없거나 나중보다 크면 나중 시각으로 맞춘다(뒤집힌 값을 그대로 적으면
  // 「처음 …」 이 마지막보다 늦게 찍힌다) — `recentErrorsStore` 와 같은 뜻이다.
  const firstRaw = isFiniteNumber(o.firstAtMs) ? o.firstAtMs : lastAtMs
  const firstAtMs = firstRaw > lastAtMs ? lastAtMs : firstRaw
  // 횟수는 **줄이지 않는다** — 모르면 1번으로 본다(일어난 것은 일어났다).
  const count = isFiniteNumber(o.count) && o.count >= 1 ? Math.floor(o.count) : 1
  const it: PriceAlertMiss = {
    key,
    stockName: stockName.slice(0, PRICE_ALERT_MISS_NAME_MAX),
    threshold: o.threshold,
    outcome,
    firstAtMs,
    lastAtMs,
    count,
  }
  // 「남았다」는 **정확히 `true`** 일 때만 싣는다 — 모르는 회는 칸 자체를 안 만든다(§178).
  if (o.savedToInbox === true) it.savedToInbox = true
  return it
}

/**
 * 저장된 글자 → 목록(**오래된 것부터**). 못 읽으면 빈 목록이다.
 *
 * ★미래 시각은 버리지 않는다★ 고객이 PC 시계를 바꾼 것일 수 있고, 실제로 일어난 일을
 * 시계 때문에 지우면 되짚을 재료가 사라진다(`recentErrorsStore` 와 같은 뜻).
 */
export function parseStoredMisses(
  raw: string | null | undefined,
  nowMs: number,
  opts: { maxAgeMs?: number } = {},
): PriceAlertMiss[] {
  const maxAgeMs = opts.maxAgeMs ?? PRICE_ALERT_MISS_MAX_AGE_MS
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

  const kept: PriceAlertMiss[] = []
  for (const one of items) {
    const it = parseOne(one)
    if (!it) continue
    if (nowMs - it.lastAtMs > maxAgeMs) continue
    // 같은 열쇠가 두 번 적혀 있으면 **나중 것**을 남긴다(뒤가 최신이다).
    const at = kept.findIndex((k) => k.key === it.key)
    if (at >= 0) kept.splice(at, 1)
    kept.push(it)
  }
  return kept
}

export function serializeMisses(items: PriceAlertMiss[]): string {
  return JSON.stringify({ v: 1, items })
}

/**
 * 한 건을 담는다. **오래된 것부터** 받은 목록에 얹어 같은 모양으로 돌려준다(순수 함수).
 *
 * - 같은 열쇠가 이미 있으면 **횟수를 올리고** 맨 뒤(=최신)로 옮긴다.
 * - 한도를 넘으면 **앞(=오래된 것)부터** 버린다.
 */
export function appendMiss(
  items: PriceAlertMiss[],
  entry: {
    key: string; stockName: string; threshold: number; outcome: PriceAlertSendOutcome
    savedToInbox?: boolean
  },
  nowMs: number,
  limit: number = PRICE_ALERT_MISS_LIMIT,
): PriceAlertMiss[] {
  const prev = items.find((it) => it.key === entry.key)
  const rest = items.filter((it) => it.key !== entry.key)
  const next: PriceAlertMiss = {
    key: entry.key,
    stockName: entry.stockName.slice(0, PRICE_ALERT_MISS_NAME_MAX),
    threshold: entry.threshold,
    outcome: entry.outcome,
    firstAtMs: prev ? Math.min(prev.firstAtMs, nowMs) : nowMs,
    lastAtMs: nowMs,
    count: prev ? prev.count + 1 : 1,
  }
  // ★「알림함에 남았다」는 **방금 그 회**의 답만 따른다★ 지난번에 남았더라도
  //   이번에 남았는지 모르면 모르는 것이다 — 옆에 적힌 시각·사유가 전부 최신 회 것이라,
  //   여기만 옆으로 물려받으면 고객이 빈 알림함을 열게 된다(§178).
  if (entry.savedToInbox === true) next.savedToInbox = true
  const merged = [...rest, next]
  return merged.length > limit ? merged.slice(merged.length - limit) : merged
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

export type PriceAlertMissLog = {
  /** 담아 둔 것을 **최근 것부터** 돌려준다. 보관기간이 지난 줄은 여기서 버린다. */
  list: (nowMs: number) => PriceAlertMiss[]
  /** 한 건을 담는다. 저장이 안 되는 환경에서도 **던지지 않는다**. */
  record: (
    e: {
      code: string; stockName: string; threshold: number; outcome: PriceAlertSendOutcome
      /** 서버가 `saved:true` 라고 **말해 준** 회만 참이다(`priceAlertSavedByResponse`). */
      savedToInbox?: boolean
    },
    nowMs: number,
  ) => void
  /** 고객이 [기록 지우기] 를 눌렀을 때. */
  clear: () => void
}

/**
 * `localStorage` 에 담는 자리. 저장소가 없거나 던지면 **아무 일도 안 하고 조용히 산다**
 * (기록 때문에 알림 경로가 멈추면 고치려던 것보다 나쁘다).
 */
export function createPriceAlertMissLog(
  storage?: StorageLike | null,
  opts: { key?: string; maxAgeMs?: number; limit?: number } = {},
): PriceAlertMissLog {
  const key = opts.key ?? PRICE_ALERT_MISS_STORAGE_KEY
  const limit = opts.limit ?? PRICE_ALERT_MISS_LIMIT
  // 저장소는 **쓸 때** 찾는다 — 불러오는 시점에 없던 것이 나중에 생길 수 있다.
  const pick = (): StorageLike | null => (storage !== undefined ? storage : browserStorage())

  const loadOldestFirst = (nowMs: number): PriceAlertMiss[] => {
    const s = pick()
    if (!s) return []
    try {
      return parseStoredMisses(s.getItem(key), nowMs, opts)
    } catch {
      return []
    }
  }

  return {
    list(nowMs) {
      return [...loadOldestFirst(nowMs)].reverse()
    },
    record(e, nowMs) {
      const s = pick()
      if (!s) return
      const next = appendMiss(
        loadOldestFirst(nowMs),
        {
          key: priceAlertMissKey(e.code, e.threshold, e.outcome),
          stockName: e.stockName,
          threshold: e.threshold,
          outcome: e.outcome,
          savedToInbox: e.savedToInbox,
        },
        nowMs,
        limit,
      )
      try {
        s.setItem(key, serializeMisses(next))
      } catch {
        // 용량 초과·저장 차단. 알림은 그대로 간다.
      }
    },
    clear() {
      const s = pick()
      if (!s) return
      try {
        s.removeItem(key)
      } catch {
        // 지우지 못했다. 화면은 다음에 다시 읽는다.
      }
    },
  }
}

/** 앱이 쓰는 한 벌. */
export const priceAlertMissLog: PriceAlertMissLog = createPriceAlertMissLog()

function stamp(ms: number): string {
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('ko-KR', {
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  })
}

/**
 * 한 줄을 사람이 읽을 글자로. **되풀이는 실제로 되풀이됐을 때만** 적는다.
 * 사유는 `priceAlertOutcomeReason` 한 벌을 그대로 부른다(말을 두 벌로 두지 않는다).
 *
 * ★어디에 남아 있는지도 여기서 말한다(조각 ᵈʳᵛ-h⁴ᵐ¹ᵉ³ᵇ¹)★ 그 말은 종전에
 * **8초짜리 토스트에만** 있었다. 나중에 이 목록을 열어 되돌아보는 고객 — 곧 이 목록이
 * 있는 **유일한 까닭인 그 고객** — 은 사유만 읽고, 그 도달이 **이미 앱 안에 남아 있다는**
 * 사실은 어디에서도 알 수 없었다. 텔레그램을 쓸 생각이 없는 고객에게는 그것이 유일하게
 * 쓸모 있는 말이다.
 *
 * ★새 말을 짓지 않는다★ 토스트가 쓰는 `PRICE_ALERT_KEPT_IN_INBOX` 를 그대로 부른다 —
 * 같은 것을 두 말로 적으면 한쪽이 낡는다(이 레인이 되풀이해 고쳐 온 병이다).
 * ★모르는 회에는 한 글자도 안 붙인다(§178)★ 서버가 `saved:true` 라고 말해 준 회만이다.
 */
export function priceAlertMissLine(
  it: PriceAlertMiss,
  fmt: (ms: number) => string = stamp,
): string {
  const at = fmt(it.lastAtMs)
  const head = at ? `[${at}] ` : ''
  const body = `${it.stockName} ±${it.threshold}% 도달 — ${priceAlertOutcomeReason(it.outcome)}`
  const kept = it.savedToInbox ? ` ${PRICE_ALERT_KEPT_IN_INBOX}` : ''
  if (it.count <= 1) return `${head}${body}${kept}`
  const first = fmt(it.firstAtMs)
  const span = first && first !== at ? `, 처음 ${first}` : ''
  return `${head}${body} (${it.count}번 일어남${span})${kept}`
}

/** 창 안에 적을 「몇 건인가」. 없어도 적는다 — 「없다」도 답이다. */
export function priceAlertMissValue(items: PriceAlertMiss[]): string {
  return items.length === 0 ? '없음' : `${items.length}건`
}

/**
 * 담긴 것이 없을 때 하는 말. 「없다」로 끝내지 않고 **무엇이 담기게 되는지**까지 적는다 —
 * 이 줄이 왜 있는지 알 수 없으면 없는 것과 같다(`RECENT_ERRORS_NONE` 과 같은 뜻).
 */
export const PRICE_ALERT_MISS_NONE =
  '못 보낸 도달 알림이 없습니다. 보유종목이 평균단가 대비 ±2/5/10% 에 닿았는데 텔레그램으로 '
  + `${PRICE_ALERT_MAX_ATTEMPTS}번 다 보내지 못한 회만 여기에 담깁니다.`

/** 목록 아래 한 줄 — **어디에 담기고 언제 사라지는지**를 그대로 적는다(§178). */
export const PRICE_ALERT_MISS_WHERE =
  '이 PC 에만 7일간 담깁니다 — 서버로 보내지 않습니다.'
