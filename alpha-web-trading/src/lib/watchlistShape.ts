/**
 * watchlistShape — 웹 트레이딩 「관심」 탭이 ⟪서버가 보낸 것만⟫ 그린다는 판정.
 *
 * ★왜 있나 — 그 탭은 ⟪서버에 없는 주소⟫ 를 부르고도 「관심종목이 없습니다」 라고 단정했다★
 * `Portfolio.tsx` 는 `${API_BASE}/api/watchlist` 를 불렀다. 그런데 그 주소는
 * 백엔드에 ★없다★ — 실재하는 것은 `/api/stocks/watchlist`
 * (`alpha-backend/app/api/routes/stocks.py:9` `prefix="/api/stocks"` + `:48`)이고,
 * 폰이 읽는 주소도 그쪽이다(`alpha-mobile/src/api/client.ts:750`).
 * 게다가 그 호출은 ⟪토큰을 안 붙였다⟫ — 그 라우트는 `get_current_user` 를 요구한다.
 * ⇒ 응답은 배열이 아니고(`{"detail": "Not Found"}`), `Array.isArray(d)` 가 거짓이라
 *   목록이 ★언제나 0건★ 이었고, 화면은 그 0건에 「관심종목이 없습니다 /
 *   관심종목을 등록하면 …」 를 적었다. ★고객은 ⟪등록이 안 된 것⟫ 과 ⟪앱이 못 물어본
 *   것⟫ 을 구별할 길이 0개였다★(§178 — 재지 않은 것을 사실로 적지 않는다).
 *
 * ★칸 이름도 어긋나 있었다 — 주소만 바로잡으면 ⟪터진다⟫★
 * 서버 `StockItem`(`app/schemas/schemas.py:497`)은 `current_price`·`change_rate` 인데
 * 화면은 `price`·`changeRate` 를 읽는다. 주소만 고치면 `w.changeRate.toFixed(2)` 가
 * `undefined` 에 걸려 ★탭이 통째로 터진다★. 그래서 ⟪칸 이름을 맞게 읽는 일⟫ 과
 * ⟪주소를 바로잡는 일⟫ 은 ★같은 조각★ 이다.
 *
 * ★모르는 칸은 0 으로 메우지 않는다★ 시세가 안 실려 온 행은 `0원`·`+0.00%` 가 아니라
 * `-` 다 — `0` 은 ⟪잰 값⟫ 으로 읽히고, 등락 `0` 은 색까지 빨강(상승)으로 칠해진다.
 */

/** 실재하는 주소. 폰(`client.ts:750`)과 같은 한 곳에서 낸다. */
export const WATCHLIST_ROUTE = "/api/stocks/watchlist"

/** 종전 글자 그대로 — ⟪물어봤고 0건⟫ 인 회에만 쓴다. */
export const WATCHLIST_EMPTY_TITLE = "관심종목이 없습니다"
export const WATCHLIST_EMPTY_HINT =
  "관심종목을 등록하면 실시간 시세를 한눈에 볼 수 있습니다."

export type WatchlistTone = "up" | "down" | "flat" | "unknown"

export type WatchlistRow = {
  code: string
  name: string
  /** 예: `71,200` · 안 실려 오면 `-` */
  priceText: string
  /** 예: `▲1,200` · 안 실려 오면 `-` */
  changeText: string
  /** 예: `+1.71%` · 안 실려 오면 `-` */
  changeRateText: string
  priceTone: WatchlistTone
  rateTone: WatchlistTone
}

/** 화면이 손에 쥔 상태. ⟪아직 못 물어봤다⟫·⟪받았다⟫·⟪못 받았다⟫ 가 서로 다른 것이다. */
export type WatchlistLoad =
  | { kind: "loading" }
  | { kind: "ok"; raw: unknown }
  | { kind: "failed"; status?: number }

export type WatchlistEmpty = { title: string; hint: string }

export type WatchlistView = {
  rows: WatchlistRow[]
  /** 행이 0개일 때 적을 말. 행이 있으면 `null`(아무 말도 안 한다). */
  empty: WatchlistEmpty | null
}

const won = (n: number): string => Math.round(n).toLocaleString("ko-KR")

const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null

const text = (v: unknown): string | null =>
  typeof v === "string" && v.trim() !== "" ? v.trim() : null

const tone = (n: number | null): WatchlistTone =>
  n === null ? "unknown" : n > 0 ? "up" : n < 0 ? "down" : "flat"

/**
 * 서버 `StockItem` 한 줄 → 화면 한 줄.
 * 종목코드가 없으면 그 행은 ★그릴 수 없다★(`null`) — 눌러도 갈 곳이 없다.
 */
export function watchlistRow(raw: unknown): WatchlistRow | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>

  const code = text(r.code)
  if (!code) return null

  const price = num(r.current_price ?? r.price)
  const change = num(r.change)
  const rate = num(r.change_rate ?? r.changeRate)

  return {
    code,
    name: text(r.name) ?? code,
    priceText: price === null ? "-" : won(price),
    changeText:
      change === null ? "-" : `${change >= 0 ? "▲" : "▼"}${won(Math.abs(change))}`,
    changeRateText: rate === null ? "-" : `${rate >= 0 ? "+" : ""}${rate.toFixed(2)}%`,
    priceTone: tone(change),
    rateTone: tone(rate),
  }
}

/**
 * 응답 본문 → 행 목록. ★배열이 아니면 `null`★ 이다(= 못 받았다) —
 * 종전처럼 「0건」 으로 뭉개지 않는다.
 */
export function watchlistRows(raw: unknown): WatchlistRow[] | null {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object" && Array.isArray((raw as Record<string, unknown>).items)
      ? ((raw as Record<string, unknown>).items as unknown[])
      : null
  if (list === null) return null
  return list.map(watchlistRow).filter((r): r is WatchlistRow => r !== null)
}

/** 못 받은 회에 적을 사유. ★「없습니다」 라고 단정하지 않는다★ */
function failedEmpty(status?: number): WatchlistEmpty {
  if (status === 401 || status === 403) {
    return {
      title: "로그인이 필요합니다",
      hint: "서버에 저장된 관심종목을 보려면 로그인하세요 — 등록된 종목이 없다는 뜻이 아닙니다.",
    }
  }
  return {
    title: "관심종목을 가져오지 못했습니다",
    hint:
      (status ? `서버 응답 HTTP ${status}. ` : "서버에 연결되지 않았습니다. ") +
      "등록된 종목이 없다는 뜻이 아닙니다.",
  }
}

export function watchlistView(load: WatchlistLoad): WatchlistView {
  if (load.kind === "loading") {
    return {
      rows: [],
      empty: { title: "관심종목을 불러오는 중입니다", hint: "서버 응답을 기다리고 있습니다." },
    }
  }
  if (load.kind === "failed") {
    return { rows: [], empty: failedEmpty(load.status) }
  }

  const rows = watchlistRows(load.raw)
  if (rows === null) {
    // 200 인데 배열이 아니다 — 받긴 받았지만 ⟪읽을 수 없는 모양⟫ 이다.
    return { rows: [], empty: failedEmpty(undefined) }
  }
  if (rows.length === 0) {
    return { rows, empty: { title: WATCHLIST_EMPTY_TITLE, hint: WATCHLIST_EMPTY_HINT } }
  }
  return { rows, empty: null }
}
