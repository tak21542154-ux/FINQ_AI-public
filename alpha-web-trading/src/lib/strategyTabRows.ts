/**
 * strategyTabRows — 웹 트레이딩 「전략」 탭이 ⟪서버가 보낸 것만⟫ 그린다는 판정.
 *
 * ★왜 있나 — 그 탭은 ⟪네 겹⟫ 으로 틀려 있었다(형제 조각 `themeRankShape`·`watchlistShape`·
 *   `profitHistoryShape` 와 ★같은 병★ 이다)★
 *
 * ⑴ ★토큰이 안 붙어 있었다 — 그래서 ⟪한 번도 전략을 보여 준 적이 없다⟫★
 *   `Portfolio.tsx` 는 `${API_BASE}/api/strategy` 를 ★생 `fetch`★ 로 불렀다. 그런데 그
 *   라우트는 `get_current_user` 를 요구한다(`app/api/routes/strategy.py:131~137`) —
 *   `app/api/deps.py:8` 이 `HTTPBearer()`(쿠키 대체 경로 0개)라 ★언제나 401★ 이다.
 *   401 본문 `{"detail":…}` 은 배열이 아니라 `Array.isArray(d)` 가 ★언제나 거짓★ →
 *   `strategies` 가 영원히 `[]` 로 남아 「등록된 전략이 없습니다」 가 섰다.
 *   ⇒ 고객은 ⟪전략을 안 만든 것⟫ 과 ⟪앱이 못 물어본 것⟫ 을 구별할 길이 0개였다.
 *   이 앱엔 `authFetch`(`src/lib/auth.ts:165`)가 이미 있다.
 *
 * ⑵ ★칸 이름이 전부 어긋났다 — 토큰만 붙이면 ⟪화면이 거짓을 적는다⟫★
 *   서버 `StrategyOut`(`app/schemas/schemas.py:472`)은
 *   `id`·`name`·`description`·`strategy_type`·`is_active`·`settings`·`performance`·
 *   `created_at` 이다. 그런데 화면은 `is_running`·`stock_code`·`pnl`·`pnl_pct` 를 읽었다 —
 *   ★넷 중 셋은 그 응답에 없는 이름★ 이고 하나(`stock_code`)는 ⟪한 겹 안⟫(`settings`)에 있다.
 *   ⇒ 401 이 풀리는 날 그 카드는 살아 있는 전략에도 「중지 · 종목수 0 · 손익 +0원 ·
 *     수익률 +0.00%」 를 ★상승 빨강★ 으로 적는다. 그래서 ⑴ 과 ⑵ 는 ★같은 한 조각★ 이다
 *     (직전 두 조각 `a52af7887`·`7fb9ddc5b` 가 닫은 ⟪못 읽은 것을 0 으로 적는 병⟫ 과 같다).
 *
 * ⑶ ★실행 여부는 `is_active` 가 아니라 `settings.status` 다★
 *   `is_active` 는 ⟪전략을 켜 두었는가⟫ 이고 돌고 있는지는 `settings.status` 가 말한다
 *   (`strategy.py:63` `"paused"` · `:109` `settings.get("status") in ("running","paused")` ·
 *   `crypto.py:1345` `"stopped"`). 둘을 같은 칸으로 읽으면 ⟪일시정지⟫ 가 「실행중」 이 된다.
 *
 * ⑷ ★「수익률」 은 서버에 ⟪잰 값이 0개⟫ 다 — 열을 지운다(§178)★
 *   `performance` 를 ⟪쓰는⟫ 자리를 전수로 셌다 ::
 *     · `pnl`·`trade_count` → ★적힌다★ (`crypto.py:1352~1353` ·
 *       `services/coin_strategy_engine.py:1255~1257`)
 *     · `total_return`·`win_rate`·`max_drawdown` → ★만들 때 0 으로 박고 그 뒤 ⟪아무도
 *       안 고친다⟫★ (`strategy.py:156`·`:419` · `admin_strategy.py:120` ·
 *       `strategy_main_sub.py:165`·`:388` — 대입은 그 여섯 곳뿐이다)
 *   ⇒ 「수익률」 칸에 놓을 ⟪잰 수⟫ 가 없다. 영원히 `+0.00%` 인 열을 세워 두는 대신
 *     서버가 ★실제로 적는★ `trade_count` 를 그 자리에 놓는다
 *     (`themeRankShape` 가 「거래대금」→`flat_count` 로 한 그 판단이다).
 *
 * ★없는 값을 0 으로 메우지 않는다★ 손익·거래횟수가 응답에 없으면 `null` 이고 화면은
 *   `—` 를 적는다. ★0 과 「모른다」 는 다른 것★ 이며, 0 을 상승색으로 칠하지도 않는다.
 */

/** 종전과 ⟪같은 주소⟫ 다 — 바뀐 것은 ★토큰을 붙인다★ 는 것뿐이다. */
export const STRATEGY_TAB_ROUTE = "/api/strategy"

/** ⟪물어봤고 0건⟫ 인 회에 쓰는 종전 글자. */
export const STRATEGY_TAB_EMPTY_TITLE = "등록된 전략이 없습니다"

/** 손익·거래횟수가 ⟪서버가 적어 둔 값⟫ 임을 밝히는 한 줄. 지어낸 낱말이 아니다. */
export const STRATEGY_TAB_BASIS =
  "손익·거래 횟수는 서버가 전략에 적어 둔 값이다 — 적힌 적이 없으면 — 로 둔다 (0 으로 메우지 않는다)"

/** 서버가 못 읽은 수를 적을 자리. */
export const STRATEGY_TAB_UNKNOWN = "—"

export type StrategyTabLoad =
  | { kind: "loading" }
  | { kind: "ok"; raw: unknown }
  | { kind: "failed"; status?: number }

export type StrategyTabTone = "up" | "down" | "flat"

export type StrategyTabRow = {
  /** 목록 key. 서버 `id` 가 있으면 그것, 없으면 자리 번호다. */
  key: string
  /** 고객이 지은 전략 이름. 없으면 전략 종류, 그것도 없으면 `이름 없는 전략`. */
  name: string
  /** ⟪돌고 있는가⟫ — `settings.status === "running"` 하나만 참이다. */
  running: boolean
  /** 화면에 적는 상태 글자. */
  statusLabel: string
  /** 종목명(없으면 코드). 서버가 둘 다 안 보냈으면 `null` — `0` 으로 메우지 않는다. */
  symbolText: string | null
  /** 서버가 적어 둔 손익(원). 없으면 `null`. */
  pnl: number | null
  /** 서버가 적어 둔 거래 횟수. 없으면 `null`. */
  tradeCount: number | null
}

export type StrategyTabNotice = { title: string; hint: string }

export type StrategyTabView = {
  rows: StrategyTabRow[]
  /** 줄을 못 그리는 회(못 받음·0건)에 적을 말. 그릴 수 있으면 `null`. */
  notice: StrategyTabNotice | null
}

const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null

const text = (v: unknown): string | null =>
  typeof v === "string" && v.trim() !== "" ? v.trim() : null

const bag = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {}

/**
 * ⟪상태⟫ 를 글자로. ★`is_active` 를 「실행중」 으로 읽지 않는다★(머리말 ⑶).
 * 서버가 쓰는 낱말은 `running`·`paused`·`stopped`·`idle` 이다. 모르는 낱말이 오면
 * ★지어내지 않고 그 낱말을 그대로 적는다★(§178).
 */
export function strategyStatusLabel(status: unknown, isActive: unknown): string {
  const s = text(status)
  if (s === "running") return "실행중"
  if (s === "paused") return "일시정지"
  if (s === "stopped") return "중지"
  if (s === "idle") return "대기"
  if (s !== null) return s
  if (isActive === true) return "활성"
  if (isActive === false) return "비활성"
  return "상태 미확인"
}

/** 손익 색 — ★0 은 상승색이 아니다★ 못 읽은 것도 색으로 말하지 않는다. */
export function strategyPnlTone(pnl: number | null): StrategyTabTone {
  if (pnl === null || pnl === 0) return "flat"
  return pnl > 0 ? "up" : "down"
}

/** 손익 글자. `null` 이면 `—` 다 — 「+0원」 이라고 적지 않는다. */
export function strategyPnlText(pnl: number | null): string {
  if (pnl === null) return STRATEGY_TAB_UNKNOWN
  return `${pnl > 0 ? "+" : ""}${pnl.toLocaleString("ko-KR")}`
}

/** 거래 횟수 글자. `null` 이면 `—` 다. */
export function strategyTradeCountText(count: number | null): string {
  return count === null ? STRATEGY_TAB_UNKNOWN : `${count.toLocaleString("ko-KR")}회`
}

/**
 * 응답 본문 → 줄 목록. ★맨 배열이 아니면 `null`★ 이다(= 못 받았다).
 * `GET /api/strategy` 의 `response_model` 은 `List[StrategyOut]` — ⟪싸개가 없다⟫.
 * 옛 `{ok,strategies:[…]}` 꼴도 받아 둔다(형제 라우트 `/api/strategy/list` 가 그 꼴이다).
 */
export function strategyTabRows(raw: unknown): StrategyTabRow[] | null {
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray((bag(raw) as { strategies?: unknown }).strategies)
      ? ((bag(raw) as { strategies: unknown[] }).strategies)
      : null
  if (list === null) return null

  const rows: StrategyTabRow[] = []
  list.forEach((item, i) => {
    const o = bag(item)
    const settings = bag(o.settings)
    const perf = bag(o.performance)
    const id = num(o.id)
    const name =
      text(o.name) ?? text(o.strategy_type) ?? "이름 없는 전략"
    // ★`stock_name`/`stockName` 두 꼴 다 온다★ (`strategy.py:227` 이 그 둘을 함께 읽는다)
    const symbolText =
      text(o.stock_name) ?? text(o.stockName) ??
      text(settings.stock_name) ?? text(settings.stockName) ??
      text(o.stock_code) ?? text(o.stockCode) ??
      text(settings.stock_code) ?? text(settings.stockCode) ??
      text(o.symbol) ?? text(settings.symbol)
    const status = text(o.status) ?? text(settings.status)
    rows.push({
      key: id === null ? `row-${i}` : String(id),
      name,
      running: status === "running",
      statusLabel: strategyStatusLabel(status, o.is_active),
      symbolText,
      // ★`performance` 가 정본이고 `settings` 는 같은 값을 함께 적는 사본이다★
      //   (`coin_strategy_engine.py:1255~1257` 이 두 곳에 같이 쓴다)
      pnl: num(perf.pnl) ?? num(settings.pnl),
      tradeCount: num(perf.trade_count) ?? num(settings.trade_count),
    })
  })
  return rows
}

/** 화면이 그대로 그릴 수 있는 꼴. ⟪못 받았다⟫ 와 ⟪0건이다⟫ 를 ★다른 말로★ 적는다. */
export function strategyTabView(load: StrategyTabLoad): StrategyTabView {
  if (load.kind === "loading") {
    return { rows: [], notice: { title: "전략을 불러오는 중입니다", hint: "잠시만 기다려 주세요." } }
  }
  if (load.kind === "failed") {
    const why =
      load.status === 401 || load.status === 403
        ? "로그인이 만료되었습니다. 다시 로그인하면 전략이 표시됩니다."
        : load.status
          ? `서버가 전략 목록을 주지 못했습니다 (${load.status}). 잠시 후 다시 시도해주세요.`
          : "전략 목록을 불러오지 못했습니다. 연결을 확인해주세요."
    return { rows: [], notice: { title: "전략 목록을 불러오지 못했습니다", hint: why } }
  }
  const rows = strategyTabRows(load.raw)
  if (rows === null) {
    return {
      rows: [],
      notice: {
        title: "전략 목록을 불러오지 못했습니다",
        hint: "서버 응답을 읽을 수 없습니다. 잠시 후 다시 시도해주세요.",
      },
    }
  }
  if (rows.length === 0) {
    return {
      rows: [],
      notice: {
        title: STRATEGY_TAB_EMPTY_TITLE,
        hint: "전략을 등록하면 종목·상태·손익이 표시됩니다.",
      },
    }
  }
  return { rows, notice: null }
}
