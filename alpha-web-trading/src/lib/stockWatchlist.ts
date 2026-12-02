/**
 * stockWatchlist — 웹 트레이딩 「관심」 탭에 ⟪고객이 직접 담는 길⟫ 과, 담은 것을
 * ★서버 목록과 함께★ 내는 판정·글자 한 벌.
 *
 * ★왜 있나 — 그 탭은 ⟪등록하라⟫ 고 시키는데 이 제품에 등록할 길이 0개였다★
 *  ⑴ 그 탭이 읽는 주소는 `/api/stocks/watchlist` 하나다(`watchlistShape` 머리말).
 *     그 라우트는 `watchlist` 표의 줄을 `stocks` 표와 맞춰 본 뒤 ⟪맞은 것만⟫ 돌려준다
 *     (`alpha-backend/app/api/routes/stocks.py:57`).
 *  ⑵ 그런데 `stocks` 표에 ★쓰는 코드가 백엔드 전체에 0곳★ 이다(모델 72개를 전수로
 *     세어 확인 — 공시·뉴스 표와 같은 병이다). ⇒ 맞을 줄이 없어 응답은 ★언제나 `[]`★.
 *  ⑶ 서버 `watchlist` 표에 ⟪쓰는 길⟫ 도 고객 화면에 0곳이다 — `POST /api/stocks/watchlist/{code}`
 *     는 부르는 화면이 0곳이고(그 라우트도 `stocks` 가 비어 「종목을 찾을 수 없습니다」 만
 *     돌려준다), 폰의 ⭐ 는 ⟪그 기기⟫ 에만 적는다(`alpha-mobile/src/store/watchlist.ts` ·
 *     `services/sync.ts` 의 `syncWatchlistToServer` 는 부르는 화면이 0곳).
 *  ⟹ 고객이 보는 것은 ★영영 「관심종목이 없습니다 — 관심종목을 등록하면 …」★ 이었다.
 *     ⟪등록⟫ 할 수 있는 자리가 이 제품에 없는데 등록하라고 시킨 것이다(§178).
 *
 * ★그래서 이 기기에 적는다 — 형제 조각 `themeWatchlist` 와 ⟪같은 꼴⟫ 이다★
 * 관심 테마도 서버에 담을 칸이 0개라 브라우저에 적고, 화면이 그 사실을 숨기지 않는다.
 * 여기도 같다 — ⟪지금 쓰는 브라우저에만 저장된다⟫ 고 화면에 적는다.
 *
 * ★시세를 지어내지 않는다★ 이 기기에 적는 것은 ⟪종목코드·이름⟫ 뿐이다. 현재가·등락은
 * 담을 때 본 값을 베껴 두지 않는다 — 다음에 열면 ⟪지난 값⟫ 이 현재가로 읽힌다.
 * 받지 못한 칸은 `0원`·`+0.00%` 가 아니라 `-` 다(`watchlistShape` 가 그 규약이다).
 *
 * ★서버 목록을 버리지 않는다★ 서버가 줄을 주는 날(위 ⑵⑶ 이 닫히는 날)에는 그 줄이
 * ★먼저★ 서고, 이 기기 것은 ⟪서버에 없는 코드만⟫ 뒤에 붙는다.
 */
import {
  watchlistRow,
  watchlistRows,
  watchlistView,
  type WatchlistLoad,
  type WatchlistRow,
  type WatchlistView,
} from "./watchlistShape.ts"

/** 이 브라우저에 관심종목을 적어 두는 칸. */
export const STOCK_WATCH_STORAGE_KEY = "alpha_stock_watchlist"

/**
 * 담기/빼기가 ⟪다른 화면⟫ 에도 곧 보이게 하는 신호.
 * (상단 도구막대에서 담고 「관심」 탭을 보는 것이 같은 창이다.)
 */
export const STOCK_WATCH_EVENT = "alpha:stock-watchlist-changed"

/** 이 기기에 적어 두는 한 줄 — ★시세는 적지 않는다★ */
export type StoredStock = { code: string; name: string }

/** 최소한의 저장소 모양 — 시험이 가짜를 끼울 수 있게 좁게 잡는다. */
export type StockWatchStore = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

const text = (v: unknown): string | null =>
  typeof v === "string" && v.trim() !== "" ? v.trim() : null

/**
 * 적어 둔 글자 → 목록.
 * ★읽을 수 없는 것은 버린다 — 지어내지 않는다★ 종목코드가 없는 줄은 눌러도 갈 곳이
 * 없으므로 담지 않는다. 이름이 없으면 코드를 이름으로 쓴다.
 */
export function parseStockWatchlist(raw: string | null | undefined): StoredStock[] {
  if (typeof raw !== "string" || raw.trim() === "") return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const out: StoredStock[] = []
  for (const v of parsed) {
    if (!v || typeof v !== "object") continue
    const r = v as Record<string, unknown>
    const code = text(r.code)
    if (!code) continue
    if (out.some(s => s.code === code)) continue
    out.push({ code, name: text(r.name) ?? code })
  }
  return out
}

export function serializeStockWatchlist(rows: readonly StoredStock[]): string {
  return JSON.stringify(rows.map(s => ({ code: s.code, name: s.name })))
}

export function isStockWatched(rows: readonly StoredStock[], code: string): boolean {
  const c = text(code)
  return c === null ? false : rows.some(s => s.code === c)
}

/** 누르면 담기고 다시 누르면 빠진다. ★담은 순서를 지킨다★ */
export function toggleStockWatch(
  rows: readonly StoredStock[],
  stock: { code: string; name?: string },
): StoredStock[] {
  const code = text(stock.code)
  if (code === null) return [...rows]
  if (rows.some(s => s.code === code)) return rows.filter(s => s.code !== code)
  return [...rows, { code, name: text(stock.name) ?? code }]
}

export function loadStockWatchlist(store: StockWatchStore | null | undefined): StoredStock[] {
  if (!store) return []
  try {
    return parseStockWatchlist(store.getItem(STOCK_WATCH_STORAGE_KEY))
  } catch {
    return []
  }
}

export function saveStockWatchlist(
  store: StockWatchStore | null | undefined,
  rows: readonly StoredStock[],
): void {
  if (!store) return
  try {
    store.setItem(STOCK_WATCH_STORAGE_KEY, serializeStockWatchlist(rows))
  } catch {
    /* 사생활 보호 모드 등으로 적을 수 없는 브라우저가 있다 — 화면을 멈추지 않는다. */
  }
}

/** 담기 단추의 글자·설명. ★판정과 글자를 같은 곳에서 낸다★ */
export function stockWatchStarLabel(watched: boolean): string {
  return watched ? "★" : "☆"
}

export function stockWatchStarTitle(watched: boolean, name: string): string {
  const n = text(name) ?? "이 종목"
  return watched ? `${n} 관심종목에서 빼기` : `${n} 관심종목에 담기`
}

export type StockWatchView = WatchlistView & {
  /** 서버 목록을 못 받은 회에 ⟪줄이 있어도⟫ 적어 주는 한 줄. 받았으면 `null`. */
  serverNote: string | null
  /** 현재가·등락이 `-` 인 줄이 있을 때 그 까닭. 없으면 `null`. */
  quoteNote: string | null
}

/** 담는 자리를 ⟪한 곳에서⟫ 말한다 — 화면마다 다르게 적으면 고객이 못 찾는다. */
export const STOCK_WATCH_EMPTY_TITLE = "관심종목이 없습니다"
export const STOCK_WATCH_EMPTY_HINT =
  "상단 「종목 검색」 에서 종목을 고른 뒤 종목 이름 옆의 ☆ 를 누르면 여기에 모입니다. " +
  "이 목록은 지금 쓰는 브라우저에만 저장되며, 다른 기기에는 따로 담아야 합니다."
export const STOCK_WATCH_QUOTE_NOTE =
  "현재가·등락이 `-` 인 줄은 이 화면이 그 종목의 시세를 아직 받지 못한 것입니다 — 0원이라는 뜻이 아닙니다."
export const STOCK_WATCH_SERVER_FAILED_NOTE =
  "서버에 저장된 관심종목은 가져오지 못했습니다 — 아래는 이 브라우저에 담아 둔 것입니다."
export const STOCK_WATCH_SERVER_LOADING_NOTE =
  "서버에 저장된 관심종목을 아직 불러오는 중입니다 — 아래는 이 브라우저에 담아 둔 것입니다."

/**
 * 서버 응답 + 이 기기에 담아 둔 것 → ★그 탭이 실제로 보여 줄 것★.
 *
 * ⑴ 서버 줄이 ★먼저★ 서고, 이 기기 것은 ⟪서버에 없는 코드만⟫ 뒤에 붙는다.
 * ⑵ 줄이 0개일 때만 글자를 적는다. 못 받은 회는 종전 그대로 ⟪사유⟫ 를 적는다
 *   (`watchlistShape` 가 그 글자의 한 벌이다 — 여기서 다시 쓰지 않는다).
 * ⑶ 줄이 있는데 서버를 못 받은 회에는 ★그 사실을 따로 적는다★ — 이 기기 것만
 *   보여 주면서 ⟪이게 전부⟫ 인 척하지 않는다(§178).
 */
export function stockWatchView(
  load: WatchlistLoad,
  local: readonly StoredStock[],
): StockWatchView {
  const base = watchlistView(load)
  // ★서버 쪽 상태를 ⟪세 갈래⟫ 로 가른다★ 아직 안 물어봤다 · 못 받았다 · 받았다.
  //   `watchlistShape.watchlistRows` 가 ⟪배열이 아니면 `null`⟫ 을 주는 그 한 벌이다.
  const parsed = load.kind === "ok" ? watchlistRows(load.raw) : null
  const serverState: "loading" | "failed" | "ok" =
    load.kind === "loading" ? "loading" : parsed === null ? "failed" : "ok"

  const rows: WatchlistRow[] = [...base.rows]
  for (const s of local) {
    if (rows.some(r => r.code === s.code)) continue
    const row = watchlistRow({ code: s.code, name: s.name })
    if (row) rows.push(row)
  }

  if (rows.length === 0) {
    // 못 받은 회·아직 묻는 중인 회는 ★종전 사유 그대로★(한 벌을 다시 쓰지 않는다).
    const empty =
      serverState === "ok"
        ? { title: STOCK_WATCH_EMPTY_TITLE, hint: STOCK_WATCH_EMPTY_HINT }
        : base.empty
    return { rows, empty, serverNote: null, quoteNote: null }
  }

  return {
    rows,
    empty: null,
    serverNote:
      serverState === "failed"
        ? STOCK_WATCH_SERVER_FAILED_NOTE
        : serverState === "loading"
          ? STOCK_WATCH_SERVER_LOADING_NOTE
          : null,
    quoteNote: rows.some(r => r.priceText === "-") ? STOCK_WATCH_QUOTE_NOTE : null,
  }
}
