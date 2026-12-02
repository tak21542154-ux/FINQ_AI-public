/**
 * profitHistoryShape — 웹 트레이딩 「수익추이」 탭이 ⟪서버가 보낸 것만⟫ 그린다는 판정.
 *
 * ★왜 있나 — 그 탭은 ⟪서버에 없는 주소⟫ 를 부르고 「데이터 없음」 이라고 단정했다★
 * `Portfolio.tsx` 는 `${API_BASE}/api/profit/history` 를 불렀다. 그런데 그 주소는
 * 백엔드에 ★없다★ (`grep -rn "api/profit/history" alpha-backend/app` → 0건).
 * ⇒ 404 본문 `{"detail":"Not Found"}` 는 배열이 아니라 `Array.isArray(d)` 가 거짓이고,
 *   `profitHistory` 가 ★언제나 빈 배열★ 로 남아 곡선 자리에 「데이터 없음」 이 섰다.
 *   ★그 탭은 한 번도 수익 추이를 보여 준 적이 없다★ — 고객은 ⟪청산된 매매가 없는 것⟫ 과
 *   ⟪앱이 못 물어본 것⟫ 을 구별할 길이 0개였다(§178 — 재지 않은 것을 사실로 적지 않는다).
 *
 * ★실재하는 주소는 하나다 — 세고 적는다★
 * `GET /api/stats/daily/by-day?days=N` (`app/api/routes/daily_stats.py:25` `prefix="/api/stats"`
 * + `:96`, `main.py:549` 에서 등록). 응답은 `{"days": N, "series": [{date, count, pnl}]}` 이고
 * `get_current_user` 를 요구한다 — ★종전 호출은 생 `fetch` 라 토큰도 안 붙어 있었다★.
 * 이 주소를 읽는 클라이언트는 이 조각 전까지 ★0개★ 였다(PC·폰·웹·어드민 전수 `grep`).
 *
 * ★서버가 세는 것이 무엇인지 그대로 적는다 — 「전체 수익」 이 아니다★
 * 그 라우트는 `ScheduledStrategy.status == "exited"` 인 건을 `exit_filled_at` 날짜로
 * 묶어 `realized_pnl` 을 더한다 — 즉 ★예약매매로 청산된 실현손익★ 이다. 수동 주문·
 * 코인·선물·미실현 평가손익은 ★안 들어 있다★. 그래서 화면에 기준을 한 줄 적는다.
 *
 * ★누적은 여기서 잰다 — 서버는 일별만 준다★
 * `cumulative` 는 날짜 오름차순으로 `pnl` 을 더해 간 값이다(기간 안의 누적).
 * ⇒ 첫 점의 누적은 그날 손익과 같다. ★기간 밖의 과거 손익은 더하지 않는다★.
 *
 * ★서버 응답은 정렬되어 있지 않다★ `group_by` 에 `order_by` 가 없다(`daily_stats.py:117`).
 * 그래서 여기서 날짜로 정렬한 뒤 누적을 낸다 — 안 하면 누적선이 뒤엉킨다.
 */

/** 실재하는 주소. 종전 `/api/profit/history` 는 백엔드에 0개였다. */
export const PROFIT_HISTORY_ROUTE = "/api/stats/daily/by-day"

/** 화면 머리글이 「30일」 이라 요청도 30일이다(라우트 허용 범위 7~180). */
export const PROFIT_HISTORY_DAYS = 30

export const PROFIT_HISTORY_PATH = `${PROFIT_HISTORY_ROUTE}?days=${PROFIT_HISTORY_DAYS}`

/** ★서버가 세는 것★ 을 그대로 적는 한 줄. 지어낸 낱말이 아니라 라우트의 필터 그대로다. */
export const PROFIT_HISTORY_BASIS = "예약매매 청산일 기준 실현손익 (수동·코인·선물·평가손익 제외)"

/** ⟪물어봤고 0건⟫ 인 회에 쓰는 종전 글자. */
export const PROFIT_HISTORY_EMPTY_TITLE = "데이터 없음"

export type ProfitHistoryPoint = {
  /** 서버가 보낸 `YYYY-MM-DD` 그대로. */
  date: string
  /** 그날 실현손익. */
  daily: number
  /** 기간 안에서 그날까지 더한 값. */
  cumulative: number
  /** 그날 청산 건수. 서버가 안 보냈으면 `null` — 0 으로 메우지 않는다. */
  count: number | null
}

/** 화면이 손에 쥔 상태. ⟪아직 못 물어봤다⟫·⟪받았다⟫·⟪못 받았다⟫ 가 서로 다른 것이다. */
export type ProfitHistoryLoad =
  | { kind: "loading" }
  | { kind: "ok"; raw: unknown }
  | { kind: "failed"; status?: number }

export type ProfitHistoryNotice = { title: string; hint: string }

export type ProfitHistoryView = {
  points: ProfitHistoryPoint[]
  /** 선을 못 그리는 회(못 받음·0건·하루치)에 적을 말. 그릴 수 있으면 `null`. */
  notice: ProfitHistoryNotice | null
  /** 머리글. 서버가 돌려준 `days` 를 그대로 쓰고, 모르면 요청한 값이다. */
  headline: string
}

const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null

const text = (v: unknown): string | null =>
  typeof v === "string" && v.trim() !== "" ? v.trim() : null

/**
 * 응답 본문 → 날짜 오름차순 누적 점 목록.
 * ★`series` 가 배열이 아니면 `null`★ 이다(= 못 받았다) — 종전처럼 「0건」 으로 뭉개지 않는다.
 * 날짜가 없거나 손익이 수가 아닌 줄은 ★그릴 수 없으므로 버린다★(0 으로 메우지 않는다).
 */
export function profitHistoryPoints(raw: unknown): ProfitHistoryPoint[] | null {
  if (!raw || typeof raw !== "object") return null
  const series = (raw as Record<string, unknown>).series
  if (!Array.isArray(series)) return null

  const rows: Array<{ date: string; daily: number; count: number | null }> = []
  for (const entry of series) {
    if (!entry || typeof entry !== "object") continue
    const r = entry as Record<string, unknown>
    const date = text(r.date)
    const daily = num(r.pnl)
    if (date === null || daily === null) continue
    rows.push({ date, daily, count: num(r.count) })
  }

  rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))

  let running = 0
  return rows.map((r) => {
    running += r.daily
    return { date: r.date, daily: r.daily, cumulative: running, count: r.count }
  })
}

/** 서버가 돌려준 기간. 없으면 `null` — 요청한 값으로 적는다. */
export function profitHistoryDays(raw: unknown): number | null {
  if (!raw || typeof raw !== "object") return null
  const d = num((raw as Record<string, unknown>).days)
  return d !== null && d > 0 ? Math.round(d) : null
}

/** 못 받은 회에 적을 사유. ★「데이터 없음」 이라고 단정하지 않는다★ */
function failedNotice(status?: number): ProfitHistoryNotice {
  if (status === 401 || status === 403) {
    return {
      title: "로그인이 필요합니다",
      hint: "서버에 기록된 매매 손익을 보려면 로그인하세요 — 손익이 없다는 뜻이 아닙니다.",
    }
  }
  return {
    title: "수익 추이를 가져오지 못했습니다",
    hint:
      (status ? `서버 응답 HTTP ${status}. ` : "서버에 연결되지 않았습니다. ") +
      "청산된 매매가 없다는 뜻이 아닙니다.",
  }
}

export function profitHistoryView(load: ProfitHistoryLoad): ProfitHistoryView {
  const headlineFor = (days: number | null) =>
    `${days ?? PROFIT_HISTORY_DAYS}일 누적 수익 추이`

  if (load.kind === "loading") {
    return {
      points: [],
      notice: {
        title: "불러오는 중입니다",
        hint: "서버 응답을 기다리고 있습니다.",
      },
      headline: headlineFor(null),
    }
  }
  if (load.kind === "failed") {
    return { points: [], notice: failedNotice(load.status), headline: headlineFor(null) }
  }

  const days = profitHistoryDays(load.raw)
  const points = profitHistoryPoints(load.raw)

  // 200 인데 `series` 가 배열이 아니다 — 받긴 받았지만 ⟪읽을 수 없는 모양⟫ 이다.
  if (points === null) {
    return { points: [], notice: failedNotice(undefined), headline: headlineFor(days) }
  }

  if (points.length === 0) {
    return {
      points,
      notice: {
        title: PROFIT_HISTORY_EMPTY_TITLE,
        hint: `최근 ${days ?? PROFIT_HISTORY_DAYS}일 안에 청산된 예약매매가 없습니다.`,
      },
      headline: headlineFor(days),
    }
  }

  if (points.length === 1) {
    return {
      points,
      notice: {
        title: "선을 그리려면 이틀이 필요합니다",
        hint: `청산된 날이 ${points[0].date} 하루뿐입니다 — 아래 일별 손익 막대가 그 하루를 그립니다.`,
      },
      headline: headlineFor(days),
    }
  }

  return { points, notice: null, headline: headlineFor(days) }
}
