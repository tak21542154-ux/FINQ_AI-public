/**
 * backtestResultView.ts — 웹 트레이딩 「백테스트 결과」 패널이 ⟪서버가 보낸 것만⟫
 * 그리게 하는 순수 판정.
 *
 * ★왜 있는가(§178)★ 두 라우트는 못 쟀을 때를 ★정직하게★ 내려보낸다 ::
 *  · `/api/strategy/backtest`(`app/api/routes/strategy.py`) — 실데이터가 없거나 거래 0건이면
 *    `available: false` + 승률·수익률·낙폭을 ★`null`★ 로 준다(그 자리 주석이 「0 은
 *    '성과 없음'으로 오해된다」 고 적어 두었다) · `sharpe_ratio`·`equity_curve` 는
 *    ★응답에 아예 없는 칸★ 이다.
 *  · `/api/strategy/sub/{id}/backtest`(`app/api/routes/strategy_main_sub.py`) — 엔진이
 *    아직 없어 ★언제나★ `available: false` + 네 칸 `null` + 사유를 준다.
 * 그런데 화면은 그 `null`·없는 칸을 `?? 0` 으로 메우거나 `String(null)` 로 적어
 * ⟪재 본 적 없는 수⟫ 를 성적으로 보여 주었다. 이 파일이 그것을 막는다.
 *
 * 규칙 ::
 *  ⑴ `available === false` → 숫자 ★0개★ · 서버가 보낸 사유를 적는다.
 *  ⑵ 수가 아닌 칸(없음·`null`·`NaN`)은 ★칸을 만들지 않는다★ — `0` 으로 메우지 않는다.
 *  ⑶ 남는 칸이 0개면 숫자를 한 칸도 그리지 않고 사유를 적는다(빈 격자를 그리지 않는다).
 *  ⑷ 비중·매매를 권하는 말은 0글자다(컴플라이언스) — 잰 값과 사유까지다.
 */

export type BacktestTone = "green" | "red" | "gold" | "text" | "dim";

export interface BacktestCard {
  label: string;
  value: string;
  tone: BacktestTone;
}

export type BacktestView =
  | { kind: "unavailable"; reason: string }
  | { kind: "measured"; cards: BacktestCard[] };

/** 서버가 사유조차 안 보낸 회에만 쓴다. */
export const BACKTEST_NO_NUMBERS_REASON =
  "서버가 성과 수치를 보내지 않았습니다. 추정치로 대체하지 않습니다.";

export interface BacktestRawLike {
  available?: unknown;
  reason?: unknown;
  note?: unknown;
  win_rate?: unknown;
  total_return?: unknown;
  max_drawdown?: unknown;
  sharpe_ratio?: unknown;
  trade_count?: unknown;
  equity_curve?: unknown;
}

/** 수인가 — `true`/`"3"`/`null`/`NaN` 은 수가 아니다. */
function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function text(v: unknown): string | null {
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
}

/** 서버가 적어 보낸 사유를 그대로 쓴다 — 새 문장을 지어내지 않는다. */
export function backtestReason(raw: BacktestRawLike | null | undefined): string {
  if (!raw) return BACKTEST_NO_NUMBERS_REASON;
  return text(raw.reason) ?? text(raw.note) ?? BACKTEST_NO_NUMBERS_REASON;
}

export function backtestResultView(raw: BacktestRawLike | null | undefined): BacktestView {
  if (!raw) return { kind: "unavailable", reason: BACKTEST_NO_NUMBERS_REASON };
  if (raw.available === false) {
    return { kind: "unavailable", reason: backtestReason(raw) };
  }

  const cards: BacktestCard[] = [];

  const win = num(raw.win_rate);
  if (win !== null) cards.push({ label: "승률", value: `${win}%`, tone: "green" });

  const ret = num(raw.total_return);
  if (ret !== null) {
    cards.push({
      label: "수익률",
      value: `${ret > 0 ? "+" : ""}${ret}%`,
      tone: ret >= 0 ? "green" : "red",
    });
  }

  const mdd = num(raw.max_drawdown);
  if (mdd !== null) cards.push({ label: "최대낙폭", value: `-${mdd}%`, tone: "red" });

  const sharpe = num(raw.sharpe_ratio);
  if (sharpe !== null) cards.push({ label: "샤프비율", value: String(sharpe), tone: "gold" });

  const trades = num(raw.trade_count);
  if (trades !== null) cards.push({ label: "거래횟수", value: `${trades}회`, tone: "text" });

  if (cards.length === 0) {
    return { kind: "unavailable", reason: backtestReason(raw) };
  }
  return { kind: "measured", cards };
}

/**
 * 누적 수익률 곡선 — 그릴 수 있을 때만 점을 낸다.
 * 한 점이라도 수가 아니면 ★통째로 물러난다★(빈 배열에 `Math.min` 을 걸면
 * `Infinity` 가 되어 화면이 「NaN%」 를 적는다).
 */
export function backtestCurvePoints(raw: BacktestRawLike | null | undefined): number[] | null {
  const eq = raw?.equity_curve;
  if (!Array.isArray(eq) || eq.length < 2) return null;
  const pts: number[] = [];
  for (const v of eq) {
    const n = num(v);
    if (n === null) return null;
    pts.push(n);
  }
  return pts;
}

/** 상태줄 — 못 받은 회에 「완료」 라고 적지 않는다. */
export function backtestStatusMessage(view: BacktestView): string {
  return view.kind === "measured"
    ? "📊 백테스트 완료"
    : "📊 백테스트 — 성과 수치를 받지 못했습니다";
}
