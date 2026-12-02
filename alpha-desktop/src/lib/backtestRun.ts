/**
 * backtestRun — 트레이닝 시스템(백테스트) 응답을 화면 값으로 옮기는 한 벌.
 *
 * §178: 여기를 통과한 숫자는 **백엔드가 그 종목에서 실제로 뽑은 것**뿐이다.
 *  - 실데이터가 없으면(`data_source !== 'real'|'provided'`) 숫자를 하나도 내지 않고
 *    사유만 낸다. 0 을 결과처럼 그리지 않는다.
 *  - 한 종목의 결과를 다른 종목 이름으로 복사하지 않는다(종목마다 따로 요청한다).
 */
import { backtestRunHoldout, type BacktestRunHoldoutInput } from './backtestRunHoldout'
import type { HoldoutCurveLike, HoldoutState } from './backtestHoldout'


/** 백엔드 `/api/backtest/run` 의 trades 원소. 엔진은 매도 시점만 기록한다. */
export interface BacktestRunTrade {
  /** 청산일. 엔진은 매도할 때만 한 줄을 적는다. */
  date?: string
  /**
   * 그 포지션의 **1차수 매수일** — 규칙이 판단을 내린 순간이다.
   * 앞/뒤 구간을 가를 때 청산일이 아니라 이 날짜로 나눈다(청산은 구간을 넘어갈 수 있다).
   * 구버전 백엔드는 이 필드가 없다 — 그때는 가르지 않고 사유를 낸다(`backtestRunHoldout`).
   */
  entry_date?: string | null
  type?: string
  price?: number
  qty?: number
  profit?: number
  pnl_pct?: number
}

/** 백엔드 `/api/backtest/run` 응답. 구버전 백엔드는 data_source/note 가 없다. */
export interface BacktestRunResponse {
  total_return?: number
  total_return_pct?: number
  total_trades?: number
  winning_trades?: number
  losing_trades?: number
  max_drawdown?: number
  trades?: BacktestRunTrade[]
  data_source?: string
  note?: string
  /** 백엔드가 KRX 상장목록에서 찾은 종목명. 모르는 코드면 빈 문자열로 온다. */
  stock_name?: string
  /**
   * 자르기 전의 전 구간. `daily_returns` 는 마지막 90 거래일만 실려 오므로
   * 그것으로 기간을 읽으면 앞 구간이 통째로 사라진다 — 라우트가 자르기 전 값을
   * 따로 싣는다. 구버전 백엔드는 이 필드가 아예 없다(그때는 안 가르고 사유를 낸다).
   */
  period?: { start?: string | null; end?: string | null; bars?: number | null }
  /**
   * 자르지 않은 **표식 목록** — 거래마다 진입 시점과 손익률 둘뿐이다.
   * `trades` 는 앞 500건에서 끊겨 오지만 이 값은 전부 온다.
   */
  trade_marks?: BacktestRunHoldoutInput['trade_marks']
  /**
   * 백엔드가 **자르기 전 자산곡선**에서 잰 앞/뒤 구간의 최대낙폭·샤프.
   * 승률·누적과 달리 이 둘은 거래 목록으로 못 재서 라우트가 재어 보낸다 —
   * `backtestRunHoldout` 이 자른 자리가 같을 때만 얹는다. 구버전 백엔드는 없다.
   */
  holdout_curve?: BacktestRunHoldoutInput['holdout_curve']
}

export interface TrainingTrade {
  date: string
  sell_price: number
  qty: number
  profit: number
  pnl_pct: number
  reason: string
}

export interface TrainingRow {
  shcode: string
  /** 표에 보이는 종목명. 모르면 코드를 그대로 쓴다(지어내지 않는다). */
  hname: string
  total_trades: number
  win_trades: number
  cut_count: number
  profit: number
  profit_rate: number
  max_drawdown: number
  detail: TrainingTrade[]
  /**
   * 이 종목 하나를 **앞 구간 / 뒤 구간**으로 갈라 다시 잰 값.
   *
   * ★왜 표 전체가 아니라 종목마다인가(코드를 쓰기 전에 센 것)★ 이 화면은 종목마다
   * `/api/backtest/run` 을 **따로** 부르고(`TrainingSystem` `runOne`), 응답마다 자기
   * `period` 를 달고 온다 — 상장일·거래정지 때문에 같은 `days` 를 넣어도 종목마다
   * 실제 구간이 다르다. 여러 종목의 거래를 한 덩어리로 모아 한 날짜에서 자르면
   * **그 날짜가 어느 종목에도 맞지 않는 자리**가 되어, 앞 구간이 실제보다 크거나
   * 작아 보인다(§178). 그래서 종목별 상세에 종목 하나의 값만 놓는다.
   *
   * 못 가른 회에는 `kind:'unmeasurable'` + 사유다 — 화면이 가른 척하지 않는다.
   */
  holdout: HoldoutState
}

export type TrainingOutcome =
  | { ok: true; shcode: string; hname: string; row: TrainingRow }
  | { ok: false; shcode: string; hname: string; reason: string }

const DEFAULT_UNAVAILABLE = '실제 과거 시세를 받지 못해 백테스트를 실행하지 못했습니다.'

/**
 * 청산 사유 → 고객이 읽는 말.
 * 엔진이 쓰는 값은 'sell_target'(목표선 도달) · 'stop_loss'(손절선 발동) 두 가지다.
 */
export function exitReasonText(type?: string): string {
  if (type === 'sell_target') return '목표가'
  if (type === 'stop_loss') return '손절'
  if (!type) return '-'
  return type
}

/**
 * 이 응답이 실제 시세로 돌아간 것인가.
 * data_source 가 아예 없는 구버전 백엔드는 판단할 근거가 없으므로 막지 않는다
 * (없는 근거로 고객의 결과를 지우지 않는다).
 */
export function hasRealResult(json: BacktestRunResponse | null | undefined): boolean {
  if (!json) return false
  const src = json.data_source
  if (src === undefined || src === null || src === '') return true
  return src === 'real' || src === 'provided'
}

/**
 * 표에 쓸 종목명. 백엔드가 못 찾았으면(빈 문자열·필드 없음) **코드를 그대로** 쓴다.
 * 이름을 만들어 붙이면 다른 종목의 성과를 읽게 되므로, 모를 때는 코드가 낫다(§178).
 */
export function displayName(shcode: string, name?: string): string {
  const n = (name || '').trim()
  return n || shcode
}

/** 매도 기록 → 상세 내역 한 줄. 없는 값(매수가)은 만들어 넣지 않는다. */
export function toTrainingTrades(trades?: BacktestRunTrade[]): TrainingTrade[] {
  if (!Array.isArray(trades)) return []
  return trades.map((t) => ({
    date: t.date || '-',
    sell_price: typeof t.price === 'number' ? t.price : 0,
    qty: typeof t.qty === 'number' ? t.qty : 0,
    profit: typeof t.profit === 'number' ? t.profit : 0,
    pnl_pct: typeof t.pnl_pct === 'number' ? t.pnl_pct : 0,
    reason: exitReasonText(t.type),
  }))
}

/** 한 종목의 응답 → 결과 한 줄, 또는 사유. */
export function toTrainingOutcome(
  shcode: string,
  json: BacktestRunResponse | null | undefined,
): TrainingOutcome {
  if (!json) return { ok: false, shcode, hname: shcode, reason: DEFAULT_UNAVAILABLE }
  const hname = displayName(shcode, json.stock_name)
  if (!hasRealResult(json)) {
    return { ok: false, shcode, hname, reason: json.note || DEFAULT_UNAVAILABLE }
  }
  return {
    ok: true,
    shcode,
    hname,
    row: {
      shcode,
      hname,
      total_trades: json.total_trades || 0,
      win_trades: json.winning_trades || 0,
      cut_count: json.losing_trades || 0,
      profit: json.total_return || 0,
      profit_rate: json.total_return_pct || 0,
      max_drawdown: json.max_drawdown || 0,
      detail: toTrainingTrades(json.trades),
      // 잣대·문구는 매매화면 백테스트와 **한 벌 그대로**다(`backtestRunHoldout`).
      holdout: backtestRunHoldout(json),
    },
  }
}

/** 서버가 응답은 했지만 실패 코드일 때의 사유. */
export function httpFailureReason(status: number): string {
  return `백테스트 서버가 요청을 처리하지 못했습니다 (HTTP ${status}).`
}

/** 서버에 닿지 못했을 때의 사유. */
export function networkFailureReason(): string {
  return '백테스트 서버에 연결하지 못했습니다. 잠시 뒤 다시 실행해 주세요.'
}

/** 거래가 0건이면 승률을 계산할 수 없다 — NaN% 대신 '-'. */
export function winRateText(win: number, total: number): string {
  if (!total || total <= 0 || !Number.isFinite(total)) return '-'
  if (typeof win !== 'number' || !Number.isFinite(win)) return '-'
  return `${((win / total) * 100).toFixed(0)}%`
}

/**
 * 승률 칸의 색.
 *
 * ★소스로 확인한 결함★ 매매화면 백테스트 모달(`BacktestModal.tsx`)은 색 기준을
 * `win_rate >= 0.5` 로 잡고 있었다. 그런데 백엔드가 주는 `win_rate` 는
 * **이미 퍼센트**다(`app/engine/backtester.py`: `winning / total * 100`) — 8승 5패면
 * `61.5`. 즉 승률이 1% 인 전략(값 `1.0`)도 `>= 0.5` 라 초록(수익)으로 칠해졌다.
 * 거래가 하나라도 있으면 **전부 초록**이었다.
 *
 * 그래서 여기서는 백엔드가 준 백분율을 읽지 않고 **승/총 개수로 직접 센다** —
 * 트레이닝 시스템이 이미 같은 방식이고(`winRateText`), 눈금이 어긋날 자리가 없다.
 *
 * 거래 0건은 `'none'` — 잰 적 없는 값을 좋아 보이게도 나빠 보이게도 물들이지 않는다.
 */
export function winRateTone(win: number, total: number): 'profit' | 'loss' | 'none' {
  if (!total || total <= 0 || !Number.isFinite(total)) return 'none'
  if (typeof win !== 'number' || !Number.isFinite(win)) return 'none'
  return win / total >= 0.5 ? 'profit' : 'loss'
}

/**
 * 승률 칸 아래 한 줄.
 *
 * §178: 거래가 0건이면 엔진의 `winning_trades`·`losing_trades` 는 둘 다 자리표 `0`
 * 이다(`backtester.py` 는 청산이 일어난 때만 올린다). 그걸 「0승 0패」로 그리면
 * 고객은 **'한 번도 못 이긴 전략'** 으로 읽는다 — 사실은 **한 번도 사지 않은 전략**
 * 이다. 미리보기 두 곳에서 이미 없앤 그 거짓말이라, 여기서도 같은 말을 한다.
 */
export function winRateSubText(win: number, lose: number, total: number): string {
  if (!total || total <= 0 || !Number.isFinite(total)) {
    return '체결된 거래가 없어 승패를 셀 수 없습니다'
  }
  const w = Number.isFinite(win) ? win : 0
  const l = Number.isFinite(lose) ? lose : 0
  return `${w}승 ${l}패`
}

/**
 * 세부 통계 「평균 수익」·「평균 손실」·「수익 팩터」 — ⟪나눌 거래가 없을 때 무엇을 적을 것인가⟫
 *
 * ★★§178 — 근거 ⑴~⑸ 는 전부 소스다(추측 0건 · 2026-10-15 에 셌다)★★
 * ⑴ ★엔진은 세 칸을 ⟪자리표⟫ 로 채운다★ `app/engine/backtester.py:377~379` ::
 *      `profits = [t["profit"] for t in result.trades if t["profit"] > 0]`
 *      `losses  = [abs(t["profit"]) for t in result.trades if t["profit"] < 0]`
 *      `avg_profit    = round(sum(profits)/len(profits)) if profits else 0`
 *      `avg_loss      = round(sum(losses)/len(losses))   if losses  else 0`
 *      `profit_factor = round(sum(profits)/sum(losses),2) if losses and sum(losses) > 0 else 999`
 *    ⇒ ★`999` 는 잰 값이 아니라 ⟪손실 거래가 0건⟫ 을 뜻하는 약속된 수다★
 * ⑵ ★그런데 화면은 그것을 성과로 그렸다★ `BacktestModal.tsx` 세부 통계는
 *    `result.profit_factor.toFixed(2)` 로 「수익 팩터 **999.00**」 을 적고 색까지
 *    `>= 1.5 ? text-profit`(양호)로 칠했다 — 고객은 ⟪총이익이 총손실의 999배⟫ 로
 *    읽는다. 사실은 ⟪나눌 손실이 없다⟫ 다. 같은 자리에서 「평균 수익 **0원** ·
 *    평균 손실 **0원**」 도 함께 섰다 — 한 번도 안 산 전략이 ⟪0원 벌고 0원 잃은⟫
 *    전략으로 읽혔다.
 * ⑶ ★같은 화면의 「승률」 칸은 이미 참을 말하고 있었다★ `winRateText`·`winRateSubText`
 *    가 거래 0건에 `-` 와 「체결된 거래가 없어 승패를 셀 수 없습니다」 를 낸다 ⇒
 *    ★한 상자 안에서 승률만 「-」 이고 옆 칸들은 「0원 · 999.00」 이었다★.
 * ⑷ ★이 제품은 이미 그 낱말을 갖고 있다★ 폰 모의투자 성과
 *    (`alpha-mobile/app/paper-performance.tsx:84`)는 손익비에 ★「정의 불가」★ 와
 *    「손실 거래가 없어 손익비를 계산할 수 없습니다」 를, 평균 이익·평균 손실에
 *    「—」 와 「이익 청산 없음」·「손실 청산 없음」 을 적는다(그쪽 백엔드는 `null` 을
 *    준다). ⇒ ★새 낱말 0글자★ — 같은 사실을 같은 말로 적는다.
 * ⑸ ★0 이 자리표임을 ⟪정확히⟫ 가를 수 있다★ 거래의 손익은 ★정수★ 로 적히므로
 *    (`backtester.py:326` `"profit": round(profit)`), `profits`·`losses` 가 비어
 *    있지 않으면 원소가 모두 1 이상이고 평균도 1 이상이다 ⇒ ★`avg_profit === 0`
 *    ⟺ 이익 청산 0건★ · ★`avg_loss === 0` ⟺ 손실 청산 0건 ⟺ `profit_factor === 999`★.
 *    ★`losing_trades` 로는 가를 수 없다★ 엔진은 `if profit > 0: winning else: losing`
 *    (`:317~320`)이라 ⟪본전(profit === 0)⟫ 청산이 `losing_trades` 에 들어가는데
 *    `losses` 에는 안 들어간다 — 그 회에 `losing_trades > 0` 이면서 `avg_loss === 0`
 *    이다. 그래서 ★수를 세지 않고 엔진이 남긴 자리표 그대로★ 를 읽는다.
 *
 * ★참인 숫자는 한 값도 지우지 않는다★ 「총 거래수」·「총 수익률」·「기간」 은 거래가
 * 0건이어도 참이라 0줄 바뀜이고, 이익·손실이 실제로 있는 회의 세 칸은 ★종전과 한
 * 글자도 같다★(시험이 못박는다).
 */
export interface BacktestRunAvgLike {
  total_trades?: number | null
  avg_profit?: number | null
  avg_loss?: number | null
  profit_factor?: number | null
}

/** 나눌 거래가 없어 잴 수 없었던 칸 — 같은 모달의 `winRateText` 와 같은 글자다. */
export const AVG_UNMEASURABLE = '-'

/** 손익비를 정의할 수 없을 때 — 폰 모의투자 성과와 같은 낱말이다. */
export const PROFIT_FACTOR_UNDEFINED = '정의 불가'

function finite(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

/** 이익 청산이 0건인가 — `avg_profit` 의 `0` 은 자리표다(머리주석 ⑸). */
export function hasNoWinTrade(r: BacktestRunAvgLike | null | undefined): boolean {
  if (r?.total_trades === 0) return true
  return finite(r?.avg_profit) === 0
}

/** 손실 청산이 0건인가 — `avg_loss` 의 `0` 과 `profit_factor` 의 `999` 가 같은 회다. */
export function hasNoLossTrade(r: BacktestRunAvgLike | null | undefined): boolean {
  if (r?.total_trades === 0) return true
  return finite(r?.avg_loss) === 0
}

/** 「평균 수익」 칸. 나눌 이익 청산이 없으면 `-`, 있으면 종전과 한 글자도 같다. */
export function avgProfitText(r: BacktestRunAvgLike | null | undefined): string {
  const n = finite(r?.avg_profit)
  if (n === null || hasNoWinTrade(r)) return AVG_UNMEASURABLE
  return `${Math.round(n).toLocaleString('ko-KR')}원`
}

/** 「평균 손실」 칸. 나눌 손실 청산이 없으면 `-`, 있으면 종전과 한 글자도 같다. */
export function avgLossText(r: BacktestRunAvgLike | null | undefined): string {
  const n = finite(r?.avg_loss)
  if (n === null || hasNoLossTrade(r)) return AVG_UNMEASURABLE
  return `${Math.round(n).toLocaleString('ko-KR')}원`
}

/** 「수익 팩터」 칸. 손실 청산이 0건이면 「정의 불가」(엔진의 `999` 를 적지 않는다). */
export function profitFactorText(r: BacktestRunAvgLike | null | undefined): string {
  if (hasNoLossTrade(r)) return PROFIT_FACTOR_UNDEFINED
  const n = finite(r?.profit_factor)
  if (n === null) return AVG_UNMEASURABLE
  return n.toFixed(2)
}

/**
 * 「수익 팩터」 칸의 색.
 *
 * ★잰 적 없는 값을 좋아 보이게 물들이지 않는다★ 종전에는 `999 >= 1.5` 라 ★언제나
 * 초록★ 이었다 — 손실이 0건인 회(= 못 잰 회)가 가장 좋은 전략처럼 보였다.
 * 미리보기의 `unmeasurableColor` 와 같은 판단이다.
 */
export function profitFactorTone(r: BacktestRunAvgLike | null | undefined): 'profit' | 'warn' | 'none' {
  if (hasNoLossTrade(r)) return 'none'
  const n = finite(r?.profit_factor)
  if (n === null) return 'none'
  return n >= 1.5 ? 'profit' : 'warn'
}

/**
 * 세 칸 밑에 서는 사유 한 줄.
 *
 * ★`-` 를 설명 없이 두지 않는다★ 설명이 없으면 고객은 화면이 깨진 줄 알고 다시
 * 돌린다(미리보기의 `NO_TRADE_STAT_NOTE` 와 같은 판단).
 * ★말할 것이 없는 회에는 `null`★ 이익·손실이 둘 다 있는 회에는 0픽셀이라 평상시
 * 모달 세로가 한 픽셀도 안 바뀐다.
 */
export function backtestAvgStatNote(r: BacktestRunAvgLike | null | undefined): string | null {
  const noWin = hasNoWinTrade(r)
  const noLoss = hasNoLossTrade(r)
  if (!noWin && !noLoss) return null
  const tail = '「-」·「정의 불가」는 0 이 아니라 「나눌 거래가 없음」입니다.'
  if (r?.total_trades === 0) {
    return `기간 내 체결된 거래가 없어 평균 수익·평균 손실·수익 팩터를 계산할 수 없습니다 — ${tail}`
  }
  const parts: string[] = []
  if (noWin) parts.push('이익 청산이 없어 평균 수익을 낼 수 없습니다')
  if (noLoss) parts.push('손실 청산이 없어 평균 손실·수익 팩터를 낼 수 없습니다')
  return `${parts.join(' · ')} — ${tail}`
}

/**
 * 「샤프 비율」 칸 — ★엔진의 `0` 은 ⟪재지 못했다⟫ 는 자리표다(2026-10-15, 조각 ᵈʳᵛ-ˢʰᵖᶻᵉʳᵒ)★
 *
 * ★근거는 전부 소스다(추측 0건)★
 * ⑴ ★레거시 엔진은 못 잰 회를 `0` 으로 적는다★
 *    `app/engine/backtester.py:367~372` ::
 *      `if len(portfolio_values) > 1:`                          ← 아니면 dataclass 기본값 `0.0`
 *      `  result.sharpe_ratio = round((avg_ret / std_ret * (252 ** 0.5)) if std_ret > 0 else 0, 2)`
 *    ⇒ ⟪봉이 둘 미만⟫ 이거나 ⟪자산곡선이 한 번도 안 움직였다⟫ 면 ★0 이 들어간다★ —
 *    「위험 대비 수익이 0 이었다」 가 아니라 ★「나눌 변동이 0 이라 셈이 성립하지 않았다」★ 다.
 * ⑵ ★그런데 화면은 그것을 성적으로 그렸다★ `BacktestModal.tsx` 요약 카드가
 *    `result.sharpe_ratio.toFixed(2)` 로 「샤프 비율 **0.00**」 을 적고 그 아래
 *    ★「보통 (<1.0)」★ 을 ★노랑(`text-warn`)★ 으로 달았다 — 못 잰 회에 ⟪재 보니
 *    보통이더라⟫ 라고 단언한 것이다(§178).
 * ⑶ ★같은 응답 안에서 형제 한 벌은 이미 참을 말하고 있었다★ 같은 라우트가 싣는
 *    `holdout_curve` 의 앞/뒤 샤프는 `app/services/backtest/engine.py:_sharpe` 가 재는데,
 *    그 함수는 ★`std <= 0` 이거나 수익률이 둘 미만이면 `None`★ 을 낸다(= JSON `null`) —
 *    ⟪0 으로 적지 않는다⟫. 즉 한 모달 안에서 아래 「앞/뒤 구간」 은 못 쟀다고 비워 두고
 *    위 요약 카드만 「0.00 · 보통」 이라고 적고 있었다.
 * ⑷ ★0 이 자리표임을 ⟪정확히⟫ 가를 수 있다 — 그 형제가 답을 준다★ 두 반쪽이 **둘 다**
 *    `null` 이면 양쪽 다 변동이 0 이다. 거기에 전 구간 샤프가 `0` 까지면 곡선은 통째로
 *    평평하다 — 이음매 한 곳만 움직인 곡선은 `avg/std*√252 ≈ 15.9/√(n-2)` 라
 *    ★0.00 으로 반올림되려면 봉이 2,500억 개★ 여야 해서 일어날 수 없다.
 *    ⇒ ★`sharpe_ratio === 0` + 앞·뒤 샤프가 둘 다 `null`⟺ 자산곡선이 안 움직였다★.
 * ⑸ ★모르면 침묵한다(§178)★ `holdout_curve` 가 아예 없는 회(구버전 백엔드 · 못 가른
 *    곡선)는 가를 근거가 없으므로 ★종전과 한 글자도 같다★ — 못 쟀다고 단정하지 않는다.
 *
 * ★새 낱말 0글자★ 「정의 불가」는 바로 아래 세부 통계의 `PROFIT_FACTOR_UNDEFINED`
 * 그대로이고, 색도 그 칸이 쓰는 회색 한 벌이다.
 * ★참인 숫자는 한 값도 지우지 않는다★ 실제로 잰 회는 값·사유·색이 ★종전과 한 글자도
 * 같다★(시험이 못박는다).
 */
export interface BacktestRunSharpeLike {
  sharpe_ratio?: number | null
  holdout_curve?: HoldoutCurveLike | null
}

/** 샤프 비율 칸이 말할 수 있는 것 세 가지. */
export type SharpeVerdict = 'measured' | 'flat' | 'absent'

/** 자산곡선이 안 움직여 샤프를 잴 수 없었던 회의 사유 — 카드 아래 한 줄. */
export const SHARPE_FLAT_SUB = '자산곡선이 움직이지 않아 못 쟀습니다'

/** 서버가 샤프를 아예 안 보낸 회의 사유. 0 으로 채우지 않는다. */
export const SHARPE_ABSENT_SUB = '서버가 샤프 비율을 보내지 않았습니다'

/**
 * 이 회의 샤프는 ⟪잰 값⟫ 인가 ⟪자리표⟫ 인가 ⟪아예 없는가⟫.
 * 가르는 근거는 머리주석 ⑷ — 전 구간 `0` + 앞·뒤 둘 다 `null`.
 */
export function sharpeVerdict(r: BacktestRunSharpeLike | null | undefined): SharpeVerdict {
  const n = finite(r?.sharpe_ratio)
  if (n === null) return 'absent'
  if (n !== 0) return 'measured'
  const c = r?.holdout_curve
  if (!c || !c.front || !c.back) return 'measured'
  if (finite(c.front.sharpe) !== null || finite(c.back.sharpe) !== null) return 'measured'
  return 'flat'
}

/** 「샤프 비율」 칸의 값. 못 잰 회는 「정의 불가」 — 엔진의 `0` 을 적지 않는다. */
export function sharpeRatioText(r: BacktestRunSharpeLike | null | undefined): string {
  const v = sharpeVerdict(r)
  if (v === 'flat') return PROFIT_FACTOR_UNDEFINED
  if (v === 'absent') return AVG_UNMEASURABLE
  return (finite(r?.sharpe_ratio) as number).toFixed(2)
}

/** 칸 아래 한 줄. 잰 회는 종전과 한 글자도 같다(「양호 (≥1.0)」·「보통 (<1.0)」). */
export function sharpeRatioSubText(r: BacktestRunSharpeLike | null | undefined): string {
  const v = sharpeVerdict(r)
  if (v === 'flat') return SHARPE_FLAT_SUB
  if (v === 'absent') return SHARPE_ABSENT_SUB
  return (finite(r?.sharpe_ratio) as number) >= 1 ? '양호 (≥1.0)' : '보통 (<1.0)'
}

/**
 * 「샤프 비율」 칸의 색.
 *
 * ★잰 적 없는 값에 판정 색을 칠하지 않는다★ 종전에는 `0 >= 1` 이 거짓이라 못 잰 회가
 * ★노랑(보통)★ 으로 섰다 — 「재 보니 보통」 으로 읽힌다. 세부 통계의
 * `profitFactorTone` 과 같은 판단이고 색도 그 한 벌(`none` = 회색)이다.
 */
export function sharpeRatioTone(r: BacktestRunSharpeLike | null | undefined): 'profit' | 'warn' | 'none' {
  const v = sharpeVerdict(r)
  if (v !== 'measured') return 'none'
  return (finite(r?.sharpe_ratio) as number) >= 1 ? 'profit' : 'warn'
}

/**
 * 한 종목 요청을 기다리는 상한(ms).
 *
 * ★왜 상한이 필요한가★ 결과는 도착하는 대로 그리지만, 응답이 끝내 오지 않는 종목이
 * 하나라도 있으면 그 종목의 줄은 영영 뜨지 않고 진행률도 거기서 멈춘 채 [실행] 버튼이
 * 잠긴 채로 남는다. `fetch` 는 스스로 끊지 않는다 — 여기서 끊어 준다.
 * 60일 일봉 백테스트 한 건 기준으로 넉넉히 잡았다(느린 응답을 실패로 만들지 않는다).
 */
export const TRAINING_REQUEST_TIMEOUT_MS = 45_000

/** 상한 안에 응답이 오지 않았을 때의 사유. 서버 미연결과 구분해서 말한다. */
export function timeoutFailureReason(ms: number = TRAINING_REQUEST_TIMEOUT_MS): string {
  const sec = Math.round(ms / 1000)
  return (
    `${sec}초 안에 응답이 오지 않아 이 종목은 기다리기를 멈췄습니다. ` +
    '다른 종목 결과는 그대로 나옵니다. 잠시 뒤 이 종목만 다시 실행해 주세요.'
  )
}

/**
 * 상한에 걸린 **단일 실행**(백테스트 모달)의 사유.
 *
 * 위 `timeoutFailureReason` 을 그대로 쓸 수 없다 — 그 문장은 「이 종목은」·「다른 종목
 * 결과는 그대로 나옵니다」라고 말하는데, 종목이 하나뿐인 창에서는 나올 다른 결과가
 * 없다(§178 — 없는 결과를 기다리라고 하지 않는다). 남은 말은 같다: 몇 초를 기다렸는지
 * 밝히고, 서버가 받았는지 못 받았는지는 **모른다**는 사실을 숨기지 않는다.
 */
export function singleRunTimeoutReason(ms: number = TRAINING_REQUEST_TIMEOUT_MS): string {
  const sec = Math.round(ms / 1000)
  return (
    `${sec}초 안에 응답이 오지 않아 기다리기를 멈췄습니다. ` +
    '서버가 요청을 받았는지는 알 수 없습니다. 잠시 뒤 다시 실행해 주세요.'
  )
}

/**
 * 진행률(%) — **끝난 종목 수**로만 계산한다.
 *
 * §178: 예전에는 200ms 마다 +7 씩 올리는 타이머라 2.6초면 90 에 닿고, 종목이 몇 개
 * 끝났든 거기 머물렀다. 그건 진행이 아니라 애니메이션이었다 — 고객이 "거의 다 됐다"고
 * 읽을 근거가 하나도 없었다. 이제 한 종목이 끝날 때만 올라간다.
 */
export function progressPercent(done: number, total: number): number {
  if (!total || total <= 0) return 0
  const clamped = Math.max(0, Math.min(done, total))
  return Math.round((clamped / total) * 100)
}

/** 진행 상황을 개수로 말한다 — 고객이 무엇이 남았는지 알 수 있게. */
export function progressLabel(done: number, total: number): string {
  if (!total || total <= 0) return '실행할 종목이 없습니다'
  const clamped = Math.max(0, Math.min(done, total))
  return `${clamped}/${total} 종목 완료`
}

/**
 * 요약 4칸(총 손익·수익률·승률·거래수)이 **무엇을 더한 값인지** 한 줄로 밝힌다.
 *
 * §178: 이 4칸은 `results` 만 더한다 — 아직 도착하지 않은 종목도, 사유로 떨어진 종목도
 * 들어 있지 않다. 그런데 화면에는 그냥 '총 손익' 이라고만 적혀 있어서, 실행 중에
 * 오르내리는 중간값을 고객이 **최종값으로 읽을** 수 있었다. 값 자체는 틀리지 않지만
 * 그 값이 몇 종목을 더한 것인지는 화면 어디에도 없었다.
 *
 * 값을 숨기지는 않는다 — 도착한 종목의 합계는 그 자체로 볼 이유가 있다.
 * 대신 **범위를 함께 말한다.**
 *
 * @param running  실행 중인지
 * @param counted  요약에 실제로 들어간 종목 수(`results.length`)
 * @param total    이번 실행에서 요청한 종목 수(상한 초과로 아예 안 보낸 종목은 뺀다)
 * @returns 붙일 문구. 다 끝났고 요청한 종목이 전부 집계됐으면 `null`(붙일 말이 없다).
 */
export function summaryScopeLabel(running: boolean, counted: number, total: number): string | null {
  const c = Math.max(0, counted)
  const t = Math.max(0, total)
  if (running) {
    const done = Math.min(c, t)
    return `집계 중 · ${t > 0 ? `${done}/${t} 종목` : `${c}종목`} — 아직 최종값이 아닙니다`
  }
  if (t <= 0 || c >= t) return null
  return `결과가 나온 ${c}종목만 더한 값입니다 — ${t - c}종목은 집계에서 빠졌습니다`
}

/**
 * 종목별 성과 표의 **줄 순서가 무엇인지** 한 줄로 밝힌다.
 *
 * ★고쳐지는 것★ `insertByInputOrder`(아래) 가 줄을 입력 순서에 앉히지만, 화면은
 * 그 사실을 한 글자도 말하지 않는다. 그래서 실행 중에 앞선 종목의 응답이 늦게
 * 도착하면 고객이 **보고 있던 줄이 아래로 밀린다** — 값이 바뀐 것도, 줄이 다시
 * 도는 것도 아닌데 이유를 알 수 없어 실행이 잘못된 것처럼 보인다.
 *
 * 표가 완성된 뒤에도 순서의 근거는 말해야 한다. 성적순으로 정렬됐다고 읽으면
 * 맨 윗줄을 '가장 잘한 종목' 으로 잘못 읽는다(§178).
 *
 * @param running 실행 중인지 — 실행 중에만 '아래로 밀린다' 를 말한다.
 * @param total   이번 실행에서 요청한 종목 수.
 * @returns 붙일 문구. 한 종목뿐이면 `null`(순서가 없다 — 없는 이야기를 하지 않는다).
 */
export function resultOrderNote(running: boolean, total: number): string | null {
  if (!total || total < 2) return null
  if (running) {
    return '입력한 종목 순서대로 놓입니다 — 먼저 끝난 종목이 먼저 보이고, 앞선 종목이 도착하면 그 줄은 아래로 밀립니다'
  }
  return '입력한 종목 순서대로입니다'
}

/**
 * '결과를 내지 못한 종목' 상자의 줄 하나가 **몇 종목을 대표하는지**.
 *
 * ★고쳐지는 것★ 상자의 머리줄이 `failures.length`(=줄 수)를 그대로 '종목 N개' 라고
 * 적고 있었다. 그런데 이 상자의 줄과 종목은 1:1 이 아니다(§178).
 * - 실행 전에 걸러진 줄은 **여러 코드를 한 줄에 묶는다**. `0059, 12345` 두 종목이
 *   한 줄이라 12종목을 넣고 상한 2종목이 잘린 뒤 2종목이 실패하면 머리줄은
 *   "3개" 라고 적었다 — 실제로 결과를 못 낸 종목은 **4개** 였다.
 * - 아무것도 입력하지 않았을 때 뜨는 안내 줄은 **0종목**인데 "1개" 로 셌다.
 *
 * @param row `count` 가 있으면 그 값, 없으면 1(한 줄 = 한 종목)로 본다.
 */
function failureRowCount(row: { count?: number }): number {
  const n = row?.count
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : 1
}

/**
 * '결과를 내지 못한 종목' 상자의 머리줄 문구.
 *
 * 줄 수가 아니라 **종목 수**를 센다. 셀 종목이 없으면(=입력이 비어 안내만 뜬 경우)
 * 없는 숫자를 적지 않는다 — "0개" 도 "1개" 도 거짓이다.
 */
export function failureCountLabel(failures: readonly { count?: number }[]): string {
  const n = (failures || []).reduce((s, f) => s + failureRowCount(f), 0)
  return n > 0 ? `결과를 내지 못한 종목 ${n}개` : '결과를 내지 못했습니다'
}

/**
 * '결과를 내지 못한 종목' 상자의 **줄 순서가 무엇인지** 한 줄로 밝힌다.
 *
 * ★결과 표와 같은 말을 갖다 붙이면 거짓이 된다★ 이 상자에는 입력 목록에 없는 줄
 * (자릿수 오류·상한 초과 — 여러 코드를 묶어 맨 앞에 남는다)이 섞인다.
 * `insertByInputOrder` 는 그 줄을 있던 자리(맨 앞)에 두므로 "전부 입력한 순서" 가
 * 아니다. 묶음 줄이 있으면 **어디부터 입력 순서인지**를 함께 말한다.
 *
 * @param running 실행 중인지 — 실행 중에만 '아래로 밀린다' 를 말한다.
 * @param ordered 입력 순서에 앉은 줄 수(종목마다 한 줄).
 * @param upfront 실행 전에 걸러져 맨 앞에 남은 줄 수.
 * @returns 붙일 문구. 입력 순서에 앉은 줄이 2줄 미만이면 `null` — 순서라고 할 것이 없다.
 */
export function failureOrderNote(
  running: boolean,
  ordered: number,
  upfront: number,
): string | null {
  if (!ordered || ordered < 2) return null
  const tail = running
    ? '입력한 종목 순서대로 놓입니다 — 앞선 종목의 사유가 나중에 정해지면 그 줄은 아래로 밀립니다'
    : '입력한 종목 순서대로입니다'
  if (upfront > 0) {
    return `맨 위 ${upfront}줄은 실행 전에 걸러진 종목이고, 그 아래는 ${tail}`
  }
  return tail
}

// ── 기간 설정 ────────────────────────────────────────────────────────────────
//
// ★실측(2026-08-28)으로 확인한 결함★ 화면의 '기간 설정'(시작일·종료일) 두 칸은
// 요청에 **한 번도 실리지 않았다.** `TrainingSystem.tsx` 가 `days: 60` 을 상수로
// 박아 보냈다. 고객이 2025-01-01 ~ 2025-12-31 로 두고 [실행]을 눌러도 결과는
// **최근 60일** 이었고, 화면에는 여전히 1년 구간이 적혀 있었다 — 고객은 그 성과를
// 1년치로 읽었다(§178).
//
// 백엔드가 받는 것은 기간이 아니라 `days`(오늘로부터 며칠 전까지) 하나다.
// (`backtester._load_real_prices`: `start = today - (max(days,40)+40)일`, 끝은 항상
//  오늘.) 그래서 **시작일은 반영할 수 있고 종료일은 반영할 수 없다.**
// 반영 못 하는 것을 반영한 척하지 않는다 — 아래 `backtestRangeNote` 가 밝힌다.

/** 엔진이 지표(MA20 등)를 세우는 데 필요한 최소 일수. 이보다 짧게는 못 돌린다. */
export const BACKTEST_MIN_DAYS = 40
/** 한 번에 요청하는 과거 구간의 상한(약 10년). 넘으면 여기서 자르고 그 사실을 밝힌다. */
export const BACKTEST_MAX_DAYS = 3650
/** 시작일을 읽을 수 없을 때 쓰던 값 — 예전 동작 그대로다(없는 근거로 구간을 늘리지 않는다). */
export const BACKTEST_FALLBACK_DAYS = 60

/** 'YYYY-MM-DD' → UTC 자정 시각(ms). 형식이 아니거나 실재하지 않는 날짜면 null. */
function parseIsoDate(value: string | null | undefined): number | null {
  const s = (value || '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const ms = Date.parse(`${s}T00:00:00Z`)
  if (Number.isNaN(ms)) return null
  // Date.parse 는 '2025-02-30' 을 3/2 로 굴려 받아준다 — 되돌려서 대조한다.
  return new Date(ms).toISOString().slice(0, 10) === s ? ms : null
}

/** 그 날짜의 UTC 자정 시각(ms). 로컬 시각의 시·분은 버린다(하루 차이를 만들지 않게). */
function utcMidnight(d: Date): number {
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
}

const DAY_MS = 86_400_000

/**
 * 시작일 → 백엔드에 보낼 `days`(오늘로부터 며칠 전까지).
 *
 * 읽을 수 없는 날짜·미래 날짜면 예전과 같은 60 을 낸다. 최소 40일, 최대 3650일.
 */
export function backtestDaysFromRange(dateFrom: string, today: Date): number {
  const from = parseIsoDate(dateFrom)
  if (from === null) return BACKTEST_FALLBACK_DAYS
  const span = Math.round((utcMidnight(today) - from) / DAY_MS)
  if (span <= 0) return BACKTEST_FALLBACK_DAYS
  return Math.max(BACKTEST_MIN_DAYS, Math.min(BACKTEST_MAX_DAYS, span))
}

/**
 * 기간 칸 아래에 붙는 한 줄 — **실제로 백테스트되는 구간**을 말한다.
 *
 * §178: 화면에 적힌 기간과 실제로 도는 구간이 다르면 그 차이를 여기서 밝힌다.
 * 값을 숨기거나 칸을 지우지 않는다 — 고객이 적은 것은 그대로 두고 사실을 덧붙인다.
 */
export function backtestRangeNote(dateFrom: string, dateTo: string, today: Date): string {
  const todayIso = new Date(utcMidnight(today)).toISOString().slice(0, 10)
  const from = parseIsoDate(dateFrom)
  const to = parseIsoDate(dateTo)
  const days = backtestDaysFromRange(dateFrom, today)

  const lines: string[] = []
  if (from === null) {
    lines.push(`시작일을 읽을 수 없어 최근 ${BACKTEST_FALLBACK_DAYS}일로 실행합니다.`)
  } else if (utcMidnight(today) - from <= 0) {
    lines.push(`시작일이 오늘 이후라 최근 ${BACKTEST_FALLBACK_DAYS}일로 실행합니다.`)
  } else {
    const span = Math.round((utcMidnight(today) - from) / DAY_MS)
    if (span < BACKTEST_MIN_DAYS) {
      lines.push(`지표 계산에 최소 ${BACKTEST_MIN_DAYS}일이 필요해 최근 ${BACKTEST_MIN_DAYS}일로 실행합니다.`)
    } else if (span > BACKTEST_MAX_DAYS) {
      lines.push(`한 번에 되돌아볼 수 있는 최대 구간이 ${BACKTEST_MAX_DAYS}일이라 그만큼만 실행합니다.`)
    }
  }
  // 종료일은 백엔드가 지원하지 않는다 — 결과는 언제나 오늘까지다.
  if (to !== null && to < utcMidnight(today)) {
    lines.push(`종료일(${dateTo})은 아직 반영되지 않습니다 — 결과는 오늘까지입니다.`)
  }

  const start = new Date(utcMidnight(today) - days * DAY_MS).toISOString().slice(0, 10)
  lines.unshift(`실제 백테스트 구간: ${start} ~ ${todayIso} (${days}일)`)
  return lines.join(' ')
}

// ── 종목 입력칸 가르기 ────────────────────────────────────────────────────────

/**
 * 국내 종목코드 자릿수.
 *
 * ★예전의 '5자 이상' 기준을 실측으로 갈아 끼웠다(2026-08-28)★ 백테스트 엔진이 쓰는
 * 시세 소스(FinanceDataReader)를 직접 불러 어떤 모양이 **실제로 결과를 내는지** 쟀다:
 *
 *   숫자만  '005930'(6) 80봉 · '0059'(4) 404 · '00593'(5) 404 · '12345'(5) 404
 *           · '7203'(4) 404 · '0700'(4) 404 · '600519'(6) 0봉 · '0059301'(7) 0봉
 *   글자섞임 'F'(1) 84봉 · 'KO'(2) 84봉 · 'BF-B'(4) 84봉 · 'AAPL'(4) 84봉
 *           · 'TSLA'(4) 84봉 · 'BRK-B'(5) 84봉 · 'GOOGL'(5) 84봉
 *   한글    '삼성전자' 404
 *
 * 즉 **길이는 기준이 될 수 없다.** 5자 기준은 실제로 결과가 나오는 `AAPL`·`TSLA`·`F`·
 * `KO`·`BF-B` 를 막고, 절대 안 되는 `12345`·`00593` 은 통과시키고 있었다.
 * 기준을 **모양**으로 바꾼다 — 숫자만이면 6자리, 글자가 섞였으면 길이를 안 본다.
 */
export const KR_STOCK_CODE_LENGTH = 6

/** 종목코드·해외 티커에 실제로 쓰이는 글자(영문·숫자·`-`·`.`). 한글·기호는 여기 없다. */
const CODE_CHARS = /^[A-Za-z0-9.-]+$/

/**
 * 이 입력을 백테스트 서버로 보낼 수 있는가.
 *
 * ★되는 것을 막지 않는다★ 위 실측에서 결과를 낸 모양은 전부 통과시킨다.
 * ★안 되는 것으로 고객을 기다리게 하지 않는다★ 숫자만 있는 6자리 아닌 코드는
 * 한 건도 결과를 내지 못했다 — 왕복을 기다렸다가 404 를 받을 이유가 없다.
 */
export function isSendableStockCode(token: string): boolean {
  const s = (token || '').trim()
  if (!s) return false
  if (!CODE_CHARS.test(s)) return false
  if (/^\d+$/.test(s)) return s.length === KR_STOCK_CODE_LENGTH
  return true
}

/** 종목 입력칸을 '보낼 것 / 짧아서 못 보낸 것 / 상한을 넘은 것' 으로 가른 결과. */
export interface EnteredStockCodes {
  /** 실제로 백엔드에 보낼 코드(중복을 합친 뒤, 상한 이내). */
  codes: string[]
  /** 종목코드 모양이 아니라 보내지 않은 입력. 예전에는 여기서 소리 없이 사라졌다. */
  unsendable: string[]
  /** 한 번에 실행하는 상한을 넘어 실행하지 않은 코드. */
  overLimit: string[]
  /**
   * 앞에 이미 적힌 것과 글자가 똑같아 합쳐진 입력(두 번째부터). 세 번 적었으면 두 건이다.
   * 합친 사실은 화면에서 밝힌다 — 말없이 합치면 고객이 적은 종목 수와 화면의 종목 수가
   * 어긋난 채로 남는다.
   */
  duplicates: string[]
  /** 고객이 실제로 적어 넣은 토큰 수(공백만 남은 것은 세지 않는다). */
  entered: number
}

/**
 * 종목 입력칸의 글자를 코드 목록으로 가른다.
 *
 * §178 — 예전에는 `filter(s => s.length >= 5)` 한 줄이 짧은 입력을 **말없이** 버렸다.
 * 고객이 `005930, AAPL, 000660` 을 넣으면 AAPL 은 결과 줄도 사유 줄도 없이 사라졌고,
 * 화면은 "요청한 종목을 다 돌렸다"는 얼굴로 남은 두 줄만 보여줬다. 국내 코드를
 * `0059` 처럼 한 자리 빠뜨려 적은 경우도 똑같이 사라져서, 고객은 자기가 그 종목을
 * 넣었다고 믿은 채 없는 결과를 기다렸다. 걸러 내는 기준은 그대로 두고,
 * **걸러 냈다는 사실을 돌려준다.**
 */
export function splitEnteredCodes(raw: string, max: number): EnteredStockCodes {
  const tokens = (raw || '')
    .split(/[,\n\s]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
  const unsendable = tokens.filter((s) => !isSendableStockCode(s))
  const sendable = tokens.filter((s) => isSendableStockCode(s))

  // ★같은 코드를 두 번 적으면 두 번 돌던 것을 여기서 한 번으로 합친다★
  // 같은 종목·같은 파라미터라 결과도 같은데, 결과 표에는 똑같은 줄이 둘 생기고
  // 한 번에 실행하는 상한도 두 칸을 먹었다.
  //
  // ★대소문자만 다른 입력도 같은 종목이다 — 재고 나서 합친다★ 백테스트 엔진의 시세
  // 소스(FinanceDataReader)를 직접 불러 실측했다: 'GOOGL'/'googl'/'Googl' 이 같은 봉
  // 개수·같은 종가를, 'AAPL'/'aapl' · 'TSLA'/'tsla' 도 같은 값을 냈다. 국내 코드는
  // 숫자라 대소문자가 없다. 그래서 대소문자를 접어서(`toUpperCase`) 같으면 합친다.
  // 보내는 글자는 **고객이 먼저 적은 그대로**다 — 대문자로 바꿔 보내지 않는다.
  const seen = new Map<string, string>()
  const unique: string[] = []
  const duplicates: string[] = []
  for (const code of sendable) {
    const key = code.toUpperCase()
    const kept = seen.get(key)
    if (kept !== undefined) {
      // 합쳐 없앤 쪽이 아니라 **실제로 돌아가는 쪽**의 글자를 안내에 싣는다.
      duplicates.push(kept)
    } else {
      seen.set(key, code)
      unique.push(code)
    }
  }

  const limit = max > 0 ? max : 0
  return {
    codes: unique.slice(0, limit),
    unsendable,
    overLimit: unique.slice(limit),
    duplicates,
    entered: tokens.length,
  }
}

/**
 * 중복을 합쳤다는 사실을 그대로 말하는 문구.
 *
 * ★말없이 합치지 않는다★ 고객이 적은 줄 수(3줄)와 결과 표의 줄 수(2줄)가 다르면,
 * 밝히지 않는 한 고객은 한 종목이 실행되지 않았다고 읽는다. 몇 건을 합쳤는지와
 * 어떤 코드였는지를 함께 낸다. 합칠 것이 없으면 빈 문자열이다(화면에 아무것도 안 뜬다).
 */
export function duplicateMergeNotice(duplicates: string[]): string {
  if (!duplicates || duplicates.length === 0) return ''
  const codes = Array.from(new Set(duplicates))
  return (
    `같은 종목을 두 번 이상 적어 ${duplicates.length}건을 합쳤습니다 — ` +
    `${codes.join(', ')} 은(는) 한 번만 실행하고 결과도 한 줄로 나옵니다.`
  )
}

/**
 * 보내지 않은 입력의 사유. **왜 못 보냈는지에 따라 다른 말을 한다.**
 *
 * ★'없는 종목' 이라고 단정하지 않는다★ 우리가 아는 것은 적어 넣은 글자의 모양뿐이다.
 * 실측으로 확인한 사실(숫자만이면 6자리여야 한다)과 고객이 적은 글자를 그대로
 * 보여주고, 판단은 고객이 하게 둔다.
 */
export function unsendableFailureReason(token: string): string {
  const s = (token || '').trim()
  if (/^\d+$/.test(s)) {
    return (
      `국내 종목코드는 ${KR_STOCK_CODE_LENGTH}자리 숫자입니다 — 자릿수를 확인한 뒤 다시 실행해 주세요 (예: 005930). ` +
      '해외 종목은 티커로 적어 주세요 (예: AAPL).'
    )
  }
  return (
    '종목코드로 읽을 수 없는 글자가 섞여 있어 실행하지 않았습니다 — ' +
    '국내는 6자리 숫자, 해외는 티커로 적어 주세요 (예: 005930 · AAPL).'
  )
}

/**
 * 도착한 줄을 **고객이 적어 넣은 종목 순서** 자리에 끼워 넣는다.
 *
 * ★고쳐지는 것★ 종목마다 따로 요청이 나가므로 응답은 빠른 종목부터 도착한다.
 * 도착 순으로 쌓으면 같은 종목 묶음을 두 번 돌렸을 때 표의 줄 순서가 매번 달라져,
 * 두 실행을 나란히 놓고 비교할 수가 없다(줄마다 이름이 붙어 있어도 눈으로 짚어야 한다).
 * 입력 순서는 고객이 정한 것이므로 그 자리에 앉힌다 — 같은 입력이면 언제나 같은 표다.
 *
 * ★도착한 줄을 늦추지 않는다★ 자리만 잡을 뿐, 다 끝날 때까지 기다렸다 그리지 않는다.
 * 먼저 온 줄은 먼저 보인다 — 앞선 종목이 나중에 도착하면 그만큼 아래로 밀릴 뿐이다.
 *
 * ★입력 목록에 없는 줄은 건드리지 않는다★ 실행 전에 이미 아는 사유(자릿수 오류·
 * 상한 초과)는 여러 코드를 한 줄에 묶어 놓아 입력 순서를 매길 수 없다. 그런 줄은
 * 있던 자리(맨 앞)에 그대로 둔다.
 */
export function insertByInputOrder<T extends { shcode: string }>(
  rows: readonly T[],
  row: T,
  codes: readonly string[],
): T[] {
  const list = rows || []
  const order = codes || []
  const mine = order.indexOf(row.shcode)
  if (mine < 0) return [...list, row]

  let at = list.length
  for (let i = 0; i < list.length; i += 1) {
    const rank = order.indexOf(list[i].shcode)
    if (rank >= 0 && rank > mine) {
      at = i
      break
    }
  }
  return [...list.slice(0, at), row, ...list.slice(at)]
}
