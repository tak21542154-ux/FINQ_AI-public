/**
 * themeRankShape — 웹 트레이딩 「실시간 테마」 화면이 ⟪서버가 보낸 것만⟫ 그린다는 판정.
 *
 * ★왜 있나 — 그 화면은 ⟪한 번도 테마를 보여 준 적이 없다⟫★
 * 형제 조각(`watchlistShape`·`profitHistoryShape`)과 ★같은 병★ 이고, 여기는 ★네 겹★ 이었다.
 *
 * ⑴ ★목록: 주소는 있는데 ⟪싸개⟫ 가 어긋났다★ `/api/market/themes` 는 실재한다
 *   (`alpha-backend/app/api/routes/market.py:53` `prefix="/api/market"` + `:538`).
 *   그런데 그 라우트의 `response_model` 은 ★`List[ThemeItem]` — 맨 배열★ 이다.
 *   `ThemeScreen.tsx` 는 `data.themes` 를 읽어 `Array.isArray(undefined)` 가 ★언제나 거짓★ →
 *   `themes` 가 ★영원히 `[]`★ 였다.
 * ⑵ ★토큰도 안 붙여 있었다★ 그 라우트는 `get_current_user` 를 요구하는데(`:539`)
 *   호출은 생 `fetch` 였다 — 이 앱엔 `authFetch`(`src/lib/auth.ts:165`)가 이미 있다.
 *   ⇒ 싸개를 벗겨도 ★401★ 이라, 둘은 ★같은 한 조각★ 이다.
 * ⑶ ★칸 이름이 전부 다르다 — 싸개만 벗기면 ⟪화면이 터진다⟫★
 *   서버 `ThemeItem`(`app/schemas/schemas.py:388`)은
 *   `no`·`name`·`change_pct`·`up_count`·`flat_count`·`down_count`·`rank` 인데
 *   화면은 `strength`·`up`·`down`·`volume` 을 읽어 `theme.strength.toFixed(2)` 가
 *   `undefined` 에 걸린다.
 * ⑷ ★상세: 그 주소는 백엔드에 ★0개★ 다★ 화면은 `/api/market/theme-stocks?name=…` 을
 *   불렀다 — `grep -rn "theme-stocks" alpha-backend/app` → ★0건★.
 *   실재하는 것은 ★테마 ⟪번호⟫ 로 받는★ `/api/market/themes/{no}`(`market.py:663`)이고,
 *   화면은 그 `no` 를 ★집어 두지도 않았다★(`key`·선택 비교에 `rank` 를 썼다).
 *
 * ★없는 칸은 지어내지 않는다 — 그래서 열이 바뀐다(§178)★
 *  · 목록의 「거래대금」 은 서버 `ThemeItem` 에 ★그런 칸이 없다★. 영원히 `-` 인 열을
 *    세워 두는 대신, 서버가 ★실제로 주는★ `flat_count`(보합)를 그 자리에 놓는다.
 *  · 「강도」 는 `change_pct`(전일대비 등락률 %)를 받을 자리였다. 그 수를 「강도」 로
 *    적으면 ⟪무엇을 잰 수인지⟫ 가 거짓이 되므로 머리글을 「등락률」 로 바로잡는다.
 *  · 상세의 「등급」·「내용」 은 서버 `ThemeStock`(`:398`)에 ★없다★ — 열을 지운다.
 *    대신 서버가 주는 `volume`(거래량)을 놓는다.
 *
 * ★하락을 빨강으로 칠하지 않는다★ 종전 목록은 `+{strength}` 와 `color: RED` 를
 *   ★못박아★ 두어, 테마가 내린 회에도 「+」 와 빨강이 섰다(네이버 테마 순위는
 *   등락률 내림차순이라 ★뒤쪽 페이지는 대부분 음수다★).
 */

/** 실재하는 주소. 종전 `data.themes` 싸개는 없다 — 이 라우트는 맨 배열을 준다. */
export const THEME_LIST_ROUTE = "/api/market/themes"

/** 테마 상세는 ★번호★ 로 받는다. 종전 `/api/market/theme-stocks?name=` 은 백엔드에 0개였다. */
export const themeDetailRoute = (no: number): string => `/api/market/themes/${no}`

/**
 * 테마 「왜 움직이나」 분석 — `ThemeInsightResponse`(`app/schemas/schemas.py:418`).
 * PC `ThemePanel.tsx`가 이미 그리는 ⟪근거 있는 사유⟫ 와 ★같은 주소·같은 칸★ 이다.
 * 지워진 「📌 이슈」 상자(지어낸 전망)의 짝이다 — 여기는 실크롤링 결과만 근거로 삼는다.
 */
export const themeInsightRoute = (no: number): string => `/api/market/themes/${no}/insight`

export type ThemeTone = "up" | "down" | "flat" | "unknown"

export type ThemeRankRow = {
  /** 서버 `no` — 상세를 부를 때 쓴다(`rank` 로는 못 부른다). */
  no: number
  rank: number
  name: string
  /** 예: `+3.21%` · `-1.40%` · 안 실려 오면 `-` */
  changeText: string
  changeTone: ThemeTone
  /** 예: `▲12` · 안 실려 오면 `-` */
  upText: string
  /** 예: `=3` · 안 실려 오면 `-` */
  flatText: string
  /** 예: `▼5` · 안 실려 오면 `-` */
  downText: string
  /** 상위 3위만 금색으로 칠한다(종전과 같은 규칙). */
  highlight: boolean
}

export type ThemeStockRow = {
  code: string
  name: string
  /** 예: `71,200` · 안 실려 오면 `-` */
  priceText: string
  /** 예: `+1.71%` · 안 실려 오면 `-` */
  changeText: string
  changeTone: ThemeTone
  /** 예: `1,204,330` · 안 실려 오면 `-` */
  volumeText: string
}

/** 화면이 손에 쥔 상태. ⟪아직 못 물어봤다⟫·⟪받았다⟫·⟪못 받았다⟫ 는 서로 다른 것이다. */
export type ThemeLoad =
  | { kind: "loading" }
  | { kind: "ok"; raw: unknown }
  | { kind: "failed"; status?: number }

export type ThemeNote = { title: string; hint: string }

export type ThemeRankView = {
  rows: ThemeRankRow[]
  /** 행이 0개일 때 적을 말. 행이 있으면 `null`(아무 말도 안 한다). */
  note: ThemeNote | null
  /** 하단 상태바가 ⟪실시간⟫ 이라고 말해도 되는 회인가. 못 받았으면 거짓이다. */
  live: boolean
}

export type ThemeDetailView = {
  /** 서버가 보낸 테마명. 못 받았으면 `null` — 목록 쪽 이름으로 대신 적는다. */
  name: string | null
  changeText: string
  changeTone: ThemeTone
  rows: ThemeStockRow[]
  note: ThemeNote | null
}

const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null

const int = (v: unknown): number | null => {
  const n = num(v)
  return n === null ? null : Math.round(n)
}

const text = (v: unknown): string | null =>
  typeof v === "string" && v.trim() !== "" ? v.trim() : null

const ko = (n: number): string => Math.round(n).toLocaleString("ko-KR")

const tone = (n: number | null): ThemeTone =>
  n === null ? "unknown" : n > 0 ? "up" : n < 0 ? "down" : "flat"

/** 등락률 — ★음수에 「+」 를 붙이지 않는다★ */
const pct = (n: number | null): string =>
  n === null ? "-" : `${n > 0 ? "+" : ""}${n.toFixed(2)}%`

const counted = (mark: string, n: number | null): string =>
  n === null ? "-" : `${mark}${ko(n)}`

/**
 * 서버 `ThemeItem` 한 줄 → 화면 한 줄.
 * ★`no` 가 없으면 그 행은 그릴 수 없다★(`null`) — 눌러도 상세를 부를 주소가 없다.
 */
export function themeRankRow(raw: unknown): ThemeRankRow | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>

  const no = int(r.no)
  if (no === null) return null

  const name = text(r.name)
  if (!name) return null

  const rank = int(r.rank)
  const change = num(r.change_pct)

  return {
    no,
    rank: rank ?? 0,
    name,
    changeText: pct(change),
    changeTone: tone(change),
    upText: counted("▲", int(r.up_count)),
    flatText: counted("=", int(r.flat_count)),
    downText: counted("▼", int(r.down_count)),
    highlight: rank !== null && rank >= 1 && rank <= 3,
  }
}

/**
 * 응답 본문 → 행 목록. ★배열이 아니면 `null`★ 이다(= 못 받았다) —
 * 종전처럼 「0건」 으로 뭉개지 않는다.
 */
export function themeRankRows(raw: unknown): ThemeRankRow[] | null {
  if (!Array.isArray(raw)) return null
  return raw.map(themeRankRow).filter((r): r is ThemeRankRow => r !== null)
}

/** 못 받은 회에 적을 사유. ★「테마가 없다」 고 단정하지 않는다★ */
function failedNote(what: string, status?: number): ThemeNote {
  if (status === 401 || status === 403) {
    return {
      title: "로그인이 필요합니다",
      hint: `${what}은 로그인한 계정으로만 조회됩니다 — 데이터가 없다는 뜻이 아닙니다.`,
    }
  }
  return {
    title: `${what}을 가져오지 못했습니다`,
    hint:
      (status ? `서버 응답 HTTP ${status}. ` : "서버에 연결되지 않았습니다. ") +
      "데이터가 없다는 뜻이 아닙니다.",
  }
}

export function themeRankView(load: ThemeLoad): ThemeRankView {
  if (load.kind === "loading") {
    return {
      rows: [],
      note: { title: "테마 순위를 불러오는 중입니다", hint: "서버 응답을 기다리고 있습니다." },
      live: false,
    }
  }
  if (load.kind === "failed") {
    return { rows: [], note: failedNote("테마 순위", load.status), live: false }
  }

  const rows = themeRankRows(load.raw)
  if (rows === null) {
    // 200 인데 배열이 아니다 — 받긴 받았지만 ⟪읽을 수 없는 모양⟫ 이다.
    return { rows: [], note: failedNote("테마 순위"), live: false }
  }
  if (rows.length === 0) {
    // 서버가 정직하게 빈 배열을 준 회다(크롤링 차단 시 `market.py` 가 `[]` 를 낸다).
    return {
      rows,
      note: {
        title: "표시할 테마가 없습니다",
        hint: "서버가 테마 순위를 비워서 보냈습니다 — 잠시 뒤 다시 조회됩니다.",
      },
      live: true,
    }
  }
  return { rows, note: null, live: true }
}

/** 서버 `ThemeStock` 한 줄 → 화면 한 줄. 종목코드가 없으면 그릴 수 없다. */
export function themeStockRow(raw: unknown): ThemeStockRow | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>

  const code = text(r.code)
  if (!code) return null

  const price = int(r.price)
  const change = num(r.change_pct)
  const volume = int(r.volume)

  return {
    code,
    name: text(r.name) ?? code,
    priceText: price === null ? "-" : ko(price),
    changeText: pct(change),
    changeTone: tone(change),
    volumeText: volume === null ? "-" : ko(volume),
  }
}

/**
 * 테마 상세 응답 → 화면.
 *
 * ★서버의 ⟪실패 자리표⟫ 를 ⟪종목이 없다⟫ 로 읽지 않는다★
 * `market.py:669` 의 예외 갈래는 `ThemeDetailResponse(no=no, name="", change_pct=0.0,
 * stocks=[])` 를 ★200 으로★ 돌려준다. `name` 이 빈 문자열인 채 `stocks` 가 0건이면
 * 그건 ⟪크롤링이 실패했다⟫ 이지 ⟪소속 종목이 없다⟫ 가 아니다 — 사유를 적는다.
 */
export function themeDetailView(load: ThemeLoad): ThemeDetailView {
  const blank = (note: ThemeNote): ThemeDetailView => ({
    name: null,
    changeText: "-",
    changeTone: "unknown",
    rows: [],
    note,
  })

  if (load.kind === "loading") {
    return blank({ title: "소속 종목을 불러오는 중입니다", hint: "서버 응답을 기다리고 있습니다." })
  }
  if (load.kind === "failed") {
    return blank(failedNote("소속 종목", load.status))
  }
  if (!load.raw || typeof load.raw !== "object" || Array.isArray(load.raw)) {
    return blank(failedNote("소속 종목"))
  }

  const d = load.raw as Record<string, unknown>
  const name = text(d.name)
  const change = num(d.change_pct)
  const rows = Array.isArray(d.stocks)
    ? (d.stocks as unknown[]).map(themeStockRow).filter((r): r is ThemeStockRow => r !== null)
    : null

  if (rows === null) {
    return blank(failedNote("소속 종목"))
  }
  if (rows.length === 0 && name === null) {
    // 위 ★실패 자리표★ — 200 이지만 서버가 못 긁어 온 회다.
    return blank({
      title: "소속 종목을 가져오지 못했습니다",
      hint: "서버가 테마 정보를 비운 채로 응답했습니다 — 소속 종목이 없다는 뜻이 아닙니다.",
    })
  }

  return {
    name,
    // 이름이 있으면 `change_pct` 는 ★잰 값★ 이다(0.00% 도 참이다).
    changeText: pct(change),
    changeTone: tone(change),
    rows,
    note:
      rows.length === 0
        ? {
            title: "소속 종목이 없습니다",
            hint: "서버가 이 테마의 소속 종목을 0건으로 보냈습니다.",
          }
        : null,
  }
}

export type ThemeInsightSource = "ai" | "data"

export type ThemeInsightView = {
  /** `[사실] … [해석] …` 가 그대로 실린 원문 한두 문단. 없으면 `null`. */
  summary: string | null
  /** 핵심 근거 불릿. 각 줄에도 `[사실]`/`[해석]` 이 같이 올 수 있다(화면이 또 가른다). */
  reasons: string[]
  /** `'ai'` = LLM 자연어 분석 · `'data'` = 실데이터 규칙 요약. 모르면 `null`(배지 0개). */
  source: ThemeInsightSource | null
  /** summary·reasons 가 전부 비었거나 못 받은 회에 적을 말. 있으면 둘 다 안 그린다. */
  note: ThemeNote | null
}

/**
 * insight 응답 → 화면. ★실패해도 목록·상세와 독립이다★ 분석을 못 불러왔다고
 * 소속 종목 표까지 비우지 않는다 — 셋은 서로 다른 요청이다.
 */
export function themeInsightView(load: ThemeLoad): ThemeInsightView {
  const blank = (note: ThemeNote): ThemeInsightView => ({ summary: null, reasons: [], source: null, note })

  if (load.kind === "loading") {
    return blank({ title: "AI 분석 불러오는 중입니다", hint: "서버 응답을 기다리고 있습니다." })
  }
  if (load.kind === "failed") {
    return blank(failedNote("AI 분석", load.status))
  }
  if (!load.raw || typeof load.raw !== "object" || Array.isArray(load.raw)) {
    return blank(failedNote("AI 분석"))
  }

  const d = load.raw as Record<string, unknown>
  const summary = text(d.summary)
  const reasons = Array.isArray(d.reasons)
    ? (d.reasons as unknown[]).map(text).filter((r): r is string => r !== null)
    : []
  const sourceRaw = d.source
  const source: ThemeInsightSource | null = sourceRaw === "ai" || sourceRaw === "data" ? sourceRaw : null

  if (!summary && reasons.length === 0) {
    // 백엔드가 크롤링 실패·LLM 실패 모두 ⟪같은 빈 자리표⟫(`summary="", reasons=[]`)로 200 을 준다.
    return blank({
      title: "분석할 실데이터가 없습니다",
      hint: "서버가 이 테마의 분석 근거를 비운 채로 응답했습니다.",
    })
  }

  return { summary, reasons, source, note: null }
}
