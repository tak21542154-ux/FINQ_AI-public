/**
 * dashboardStatTiles — 웹 트레이딩 「📊 종합 대시보드」 네 타일이 ⟪잰 적 없는 수⟫ 를
 * 적지 않는다는 판정.
 *
 * ★왜 있나 — 그 화면은 형제 「전략」 탭과 ⟪같은 병⟫ 인데 한 겹 더 나빴다★
 *   형제 조각(`strategyTabRows` · `Portfolio.tsx` 「전략」 탭)이 2026-10 에 닫은 네 가지
 *   (토큰 0건 · 칸 이름 어긋남 · `is_active`를 「실행중」으로 읽기 · 잰 적 없는 수익률)가
 *   `Dashboard.tsx` 에는 ★그대로 남아 있었고★, 그 위에 ⟪지어낸 수⟫ 가 하나 더 있었다.
 *
 * ⑴ ★토큰이 안 붙어 있었다 — 그래서 ⟪한 번도 전략을 보여 준 적이 없다⟫★
 *   `Dashboard.tsx:226` 이 `${API_BASE}/api/strategy` 를 ★생 `fetch`★ 로 불렀다.
 *   그 라우트는 `get_current_user` 를 요구하고(`app/api/routes/strategy.py:131`)
 *   `deps.py` 가 `HTTPBearer()`(쿠키 대체 0개)라 ★언제나 401★ 이다.
 *   ⇒ `res.ok` 가 거짓 → `catch` → `computeStats([])` → ★네 타일이 전부 0★.
 *
 * ⑵ ★0 을 ⟪잰 값⟫ 처럼 적었다 — 그리고 ⟪방금 쟀다⟫ 는 시각까지 찍었다★
 *   못 물어본 회에도 「오늘 수익/손실 +0원 / +0%」 · 「실행 중인 전략 0개 / 전체 0개」 ·
 *   「수익 전략 0개」 · 「총 투자금 0원」 이 섰고, 머리줄엔 「업데이트 HH:MM:SS」 가
 *   ★그 실패한 회차의 시각으로★ 찍혔다. 고객은 ⟪전략이 없다⟫ 와 ⟪앱이 못 물어봤다⟫ 를
 *   구별할 길이 0개였다. 목록 빈상태도 「등록된 전략이 없습니다」 였다(같은 거짓).
 *
 * ⑶ ★칸 이름이 전부 어긋났다 — 401 이 풀리는 날 ⟪다른 거짓⟫ 이 선다★
 *   서버 `StrategyOut`(`app/schemas/schemas.py:472`)은 `id`·`name`·`description`·
 *   `strategy_type`·`is_active`·`settings`·`performance`·`created_at` 이다. 그런데 화면은
 *   `is_running`·`pnl`·`pnl_pct`·`invested`·`stock_name`·`broker` 를 읽었다 —
 *   ★그 응답에 없는 이름★ 이다. `reduce((s, x) => s + x.pnl, 0)` 는 `undefined` 를 더해
 *   ★`NaN`★ 이 되고 `fmt(NaN)` 이 「NaN원」 을 적는다.
 *
 * ⑷ ★★「총 투자금」 은 ⟪지어낸 수⟫ 였다 — 전략 수 × 500만원★★
 *   종전 `computeStats` ::
 *     `strategies.reduce(…invested ?? 0) || strategies.length * 5000000`
 *   `invested` 는 ★이 라우트에 0건★ 이므로 앞항은 항상 0 이고, 그래서 ⟪늘⟫ 뒷항이
 *   섰다 — 전략 3개를 등록한 고객은 넣은 적 없는 「15,000,000원」 을 ★제 투자금⟫ 으로
 *   읽었다. 그 수가 「오늘 수익/손실」 의 ★백분율 분모★ 로도 쓰였다(§178 위반 두 겹).
 *   ⇒ 이 라우트에 ⟪투자금을 적는 칸은 0개★ 다(`invested_amount` 는 `AccountSummary`
 *     의 칸이고 다른 라우트다 — 세었다). 그래서 이 타일은 ★`—` 와 사유★ 다.
 *
 * ★새 낱말을 짓지 않는다★ 모르는 수는 형제 한 벌의 `STRATEGY_TAB_UNKNOWN`(`—`) 이고,
 *   손익 글자·색·상태 글자도 형제 함수를 ★그대로★ 부른다(사본 0개).
 * ★0 과 「모른다」 는 다른 것이고, 0 을 상승색으로 칠하지 않는다★
 */

import {
  STRATEGY_TAB_UNKNOWN,
  strategyPnlText,
  strategyPnlTone,
  type StrategyTabRow,
  type StrategyTabTone,
  type StrategyTabView,
} from "./strategyTabRows.ts"

/**
 * 「총 투자금」 타일이 적는 사유. ★이 라우트엔 그 수를 적는 칸이 0개다★ —
 * 종전엔 그 자리에 ⟪전략 수 × 500만원⟫ 이 섰다(머리말 ⑷).
 */
export const DASHBOARD_INVESTED_UNKNOWN_SUB = "서버가 전략에 적는 값이 아니다"

/** 손익 합이 ⟪몇 개의 전략에서 나온 수인가⟫ 를 밝히는 한 줄. */
export function dashboardPnlBasis(counted: number, total: number): string {
  if (total === 0) return "집계할 전략이 없다"
  if (counted === 0) return "손익이 적힌 전략이 없다"
  if (counted === total) return `전략 ${total.toLocaleString("ko-KR")}개 합산`
  return `손익이 적힌 ${counted.toLocaleString("ko-KR")}/${total.toLocaleString("ko-KR")}개 합산`
}

export type DashboardStatTiles = {
  /** 서버가 적어 둔 손익의 합(원). 적힌 전략이 0개면 `null` — 0 으로 메우지 않는다. */
  pnl: number | null
  pnlText: string
  pnlTone: StrategyTabTone
  pnlSub: string
  /** `settings.status === "running"` 인 전략 수. 못 물어본 회는 `null`. */
  running: number | null
  runningText: string
  runningSub: string
  /** 손익이 ⟪적혀 있고⟫ 0보다 큰 전략 수. 적힌 전략이 0개면 `null`. */
  winning: number | null
  winningText: string
  winningSub: string
  /** 「총 투자금」 — 이 라우트엔 잰 값이 0개다. 늘 `—` 다(머리말 ⑷). */
  investedText: string
  investedSub: string
}

const unknownTiles = (sub: string): DashboardStatTiles => ({
  pnl: null,
  pnlText: STRATEGY_TAB_UNKNOWN,
  pnlTone: "flat",
  pnlSub: sub,
  running: null,
  runningText: STRATEGY_TAB_UNKNOWN,
  runningSub: sub,
  winning: null,
  winningText: STRATEGY_TAB_UNKNOWN,
  winningSub: sub,
  investedText: STRATEGY_TAB_UNKNOWN,
  investedSub: DASHBOARD_INVESTED_UNKNOWN_SUB,
})

/**
 * 네 타일을 ⟪형제 한 벌이 읽어 낸 줄⟫ 에서만 만든다.
 *
 * ★못 물어본 회·읽을 수 없는 회는 수를 한 글자도 적지 않는다★ `view.notice` 가 서면
 *   (불러오는 중 · 못 받음 · 0건) 네 타일 전부 `—` 이고 사유는 그 `notice.title` 이다 —
 *   화면이 제 문장을 따로 짓지 않는다(사본 0개).
 */
export function dashboardStatTiles(view: StrategyTabView): DashboardStatTiles {
  if (view.notice !== null) return unknownTiles(view.notice.title)

  const rows: StrategyTabRow[] = view.rows
  const total = rows.length
  const withPnl = rows.filter((r) => r.pnl !== null)
  const running = rows.filter((r) => r.running).length

  const pnl = withPnl.length === 0
    ? null
    : withPnl.reduce((sum, r) => sum + (r.pnl as number), 0)
  const winning = withPnl.length === 0
    ? null
    : withPnl.filter((r) => (r.pnl as number) > 0).length

  return {
    pnl,
    // ★글자는 형제 한 벌이 짓는다★ `null` 이면 `—` 고, 0 에는 `+` 를 붙이지 않는다.
    pnlText: pnl === null ? STRATEGY_TAB_UNKNOWN : `${strategyPnlText(pnl)}원`,
    pnlTone: strategyPnlTone(pnl),
    pnlSub: dashboardPnlBasis(withPnl.length, total),
    running,
    runningText: `${running.toLocaleString("ko-KR")}개`,
    runningSub: `전체 ${total.toLocaleString("ko-KR")}개`,
    winning,
    winningText: winning === null ? STRATEGY_TAB_UNKNOWN : `${winning.toLocaleString("ko-KR")}개`,
    // ★승률 분모는 ⟪손익이 적힌 전략⟫ 이다★ 전체로 나누면 ⟪안 적힌 전략⟫ 이 패배로 센다.
    winningSub: winning === null
      ? "손익이 적힌 전략이 없다"
      : `승률 ${Math.round((winning / withPnl.length) * 100)}% (손익이 적힌 ${withPnl.length.toLocaleString("ko-KR")}개 기준)`,
    investedText: STRATEGY_TAB_UNKNOWN,
    investedSub: DASHBOARD_INVESTED_UNKNOWN_SUB,
  }
}
