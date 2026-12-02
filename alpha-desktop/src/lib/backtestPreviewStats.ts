/**
 * 과거 성과 미리보기 요약 4·5칸 — **거래가 0건일 때 무엇을 그릴 것인가**
 *
 * ★실측(2026-08-28)으로 확인한 결함★ 엔진은 봉은 충분한데 진입 신호가 한 번도
 * 안 걸리면 `status='ok'` 로 정상 반환하면서 나눗셈이 안 되는 칸을 **0 으로 채운다**.
 * 직접 불러 본 값(`app/services/backtest/engine.py` 의 `_stats([], [1.0]*30, '1d')`):
 *   `{"trade_count":0, "win_count":0, "loss_count":0, "win_rate":0.0,
 *     "total_return_pct":0.0, "avg_return_pct":0.0, "mdd_pct":0.0, "sharpe":null}`
 * 소스도 그대로다 — `win_rate = ... if n_tr else 0.0`(`:475`),
 * `avg_return_pct = ... if n_tr else 0.0`(`:476`). 즉 이 두 개의 `0.0` 은
 * **측정값이 아니라 0으로 나눌 수 없어 넣어 둔 자리표**다.
 *
 * 그런데 화면은 그것을 성과로 그렸다 — 「승률 **0.0%** (0승 0패)」·
 * 「평균수익 **+0.00%** / 거래당 평균」. 고객은 이것을 **'한 번도 못 이기는 전략'**
 * 으로 읽는다. 사실은 **한 번도 사지 않은 전략**이다. 둘은 완전히 다른 말이고,
 * 앞의 것은 우리가 재지 않은 것을 잰 척한 것이다(§178).
 *
 * ★왜 다섯 칸 중 두 칸만 고치는가★ 나머지 셋은 거래가 0건이어도 참이다.
 *  - `거래수 0건` — 그 자체가 사실이고, 나머지 칸을 읽는 근거다.
 *  - `총수익률 0.00%` — 산 적이 없으니 자산곡선이 1.0 에서 안 움직인다. 진짜 0 이다.
 *  - `최대낙폭 -0.00%` — 들고 있던 게 없으니 떨어질 것도 없었다. 진짜 0 이다.
 * 나눗셈이 성립하지 않는 두 칸만 `-` 로 바꾼다. 참인 숫자는 한 값도 안 지운다.
 *
 * ★데스크톱 트레이닝 시스템이 이미 같은 판단을 했다★ 거기서도 거래 0건 승률은
 * `-` 다(`backtestRun.ts`). 같은 제품이 화면마다 다른 말을 하면 안 된다.
 */
import { formatCoinPriceIn } from './coinPriceText'

/** 요약 칸을 그리는 데 필요한 것만 — 구버전 백엔드가 필드를 빼도 읽힌다. */
export interface BacktestStatsLike {
  status?: string
  trade_count?: number | null
  win_rate?: number | null
  avg_return_pct?: number | null
  /** 거래 0건이고 근거가 있을 때만 백엔드가 싣는다. 없으면 아무 말도 하지 않는다. */
  near_miss?: NearMiss | null
}

/**
 * 한 번도 진입하지 못했을 때 **기준에 가장 가까웠던 봉**.
 * `app/services/backtest/engine.py` 의 `_near_miss()` 가 내는 것과 같은 모양이다.
 */
export interface NearMiss {
  metric?: string | null      // 'close' | 'rsi'
  op?: string | null          // 'below' | 'above'
  threshold?: number | null   // 고객이 건 진입 기준
  value?: number | null       // 기간 중 기준에 가장 가까웠던 값
  gap?: number | null         // 기준까지 모자랐던 만큼
  date?: string | null        // 그 봉의 날짜
}

/** 0 으로 나눌 수 없어 잴 수 없었던 칸에 그리는 것. 숫자가 아니라는 게 한눈에 보여야 한다. */
export const UNMEASURABLE = '-'

/**
 * 거래 0건일 때 요약 아래 붙는 사유.
 *
 * ★`-` 를 설명 없이 두지 않는다★ 설명이 없으면 고객은 화면이 깨진 줄 알고 다시
 * 누른다. '왜 없는지' 와 '이건 0%가 아니다' 를 둘 다 말해야 다음으로 넘어간다.
 */
export const NO_TRADE_STAT_NOTE =
  '기간 내 체결된 거래가 없어 승률과 거래당 평균수익은 계산할 수 없습니다 — ' +
  '위 두 칸의 「-」 는 0% 가 아니라 「나눌 거래가 없음」 입니다. ' +
  '나머지 칸은 산 적이 없어 실제로 0 입니다.'

/**
 * 이 결과에 나눌 거래가 하나도 없는가.
 *
 * ★`trade_count` 가 없으면 있는 쪽으로 둔다★ 필드를 안 주는 구버전 백엔드에서
 * 멀쩡한 승률을 `-` 로 지우면, 없는 근거로 고객의 결과를 뺏는 것이다.
 * 지울 때는 **0 이라고 분명히 말한 응답**일 때만 지운다.
 */
export function hasNoCountedTrades(r: BacktestStatsLike | null | undefined): boolean {
  return r?.trade_count === 0
}

/** 승률 칸 값. 거래 0건이면 `-`, 아니면 예전과 한 글자도 같다. */
export function winRateText(r: BacktestStatsLike | null | undefined): string {
  if (hasNoCountedTrades(r)) return UNMEASURABLE
  return `${(r?.win_rate ?? 0).toFixed(1)}%`
}

/** 거래당 평균수익 칸 값. 거래 0건이면 `-`, 아니면 예전과 한 글자도 같다. */
export function avgReturnText(r: BacktestStatsLike | null | undefined): string {
  if (hasNoCountedTrades(r)) return UNMEASURABLE
  const n = r?.avg_return_pct ?? 0
  return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`
}

/**
 * 잰 적 없는 값을 좋아 보이게(또는 나빠 보이게) 물들이지 않는다.
 * 거래가 있으면 호출부가 쓰던 색 규칙을 그대로 쓰라고 `null` 을 낸다.
 */
export function unmeasurableColor(r: BacktestStatsLike | null | undefined): string | null {
  return hasNoCountedTrades(r) ? 'text-slate-500' : null
}

/** 거래 0건일 때만 사유를 낸다. 아니면 `null` — 없는 경고를 만들지 않는다. */
export function noTradeStatNote(r: BacktestStatsLike | null | undefined): string | null {
  return hasNoCountedTrades(r) ? NO_TRADE_STAT_NOTE : null
}

/**
 * 「한 번도 안 샀다」 다음에 고객이 실제로 할 수 있는 일 한 줄.
 *
 * ★왜 이 한 줄이 필요한가★ 화면은 이미 "안 산 것" 과 "못 이긴 것" 을 구분해서
 * 말한다(`NO_TRADE_STAT_NOTE`). 그런데 거기서 고객이 다음에 할 일 — 임계가를
 * 낮출지, 기간을 늘릴지, 조건을 뺄지 — 을 고를 근거는 0개였다. 백엔드가
 * `_strategy_signals` 에서 계산해 놓고 버리던 값을 이제 `near_miss` 로 준다.
 * 「기준까지 얼마나 모자랐는지」를 알면 얼마나 움직여야 하는지가 바로 나온다.
 *
 * ★없으면 아무 말도 안 한다★ 구버전 백엔드(필드 없음) · 조건식 타입 · 즉시진입 ·
 * RSI 미산출은 백엔드가 필드를 안 싣는다. 그때 화면은 예전과 한 글자도 같다.
 */
export function nearMissText(r: BacktestStatsLike | null | undefined): string | null {
  if (!hasNoCountedTrades(r)) return null
  const nm = r?.near_miss
  if (!nm) return null
  const { value, threshold, gap, date } = nm
  if (typeof value !== 'number' || typeof threshold !== 'number') return null
  if (!Number.isFinite(value) || !Number.isFinite(threshold)) return null

  const isRsi = nm.metric === 'rsi'
  const label = isRsi ? 'RSI' : '종가'
  const dir = nm.op === 'above' ? '이상' : '이하'
  // 기준까지 모자랐던 만큼 — 백엔드 값이 있으면 그대로 쓴다(두 곳에서 다르게 세지 않는다).
  const short = typeof gap === 'number' && Number.isFinite(gap) ? gap : Math.abs(value - threshold)
  const day = typeof date === 'string' && date ? `${date.slice(0, 10)} ` : ''
  const n = (v: number) => (isRsi ? v.toFixed(1) : fmtAmount(v))

  return (
    `기간 중 진입 기준에 가장 가까웠던 때는 ${day}${label} ${n(value)} 입니다 — ` +
    `기준(${n(threshold)} ${dir})까지 ${n(short)} 모자랐습니다.`
  )
}

/** 국내 주가(71,500)든 코인(0.00012345)이든 읽히게. 자릿수를 지어내지 않는다. */
function fmtAmount(v: number): string {
  const abs = Math.abs(v)
  const digits = abs >= 100 ? 0 : abs >= 1 ? 2 : 8
  return v.toLocaleString('ko-KR', { maximumFractionDigits: digits })
}

/**
 * 체결표의 진입가·청산가 표기 — **자산군마다 통화가 다르다**.
 *
 * ★2026-09-06 실측(BACKLOG ⓐ-2‴ᵖᶜ⁷)★ 추측 0건, 백엔드까지 따라갔다.
 * `POST /api/backtest/simulate` 가 돌려주는 `asset_class` 는 네 값뿐이다
 * (`app/api/routes/backtest_engine.py:49 _VALID_ASSET_CLASSES`), 그리고 캔들 소스가
 * 자산군마다 갈린다(`:174 _fetch_candles`):
 *   · `stock`·`us_stock` → FDR 일봉(원·달러 주가)
 *   · `crypto`           → 업비트 **원화** 마켓
 *   · `futures`          → ccxt(`_fetch_futures` 기본 binance) — **USDT 선물**
 *
 * 고치기 전 화면은 `crypto` 만 코인 자릿수를 쓰고 `futures` 는 **주식 표기**로 찍었다
 * (`n >= 1000 ? 반올림 : 소수 4자리`). 그래서 저가 코인 선물은 진입가·청산가가
 * **둘 다 `0`** 이 됐다 — 수익률만 남고 어느 값에서 어느 값으로 갔는지 읽을 수 없다.
 * (`1000PEPE/USDT` 0.0068 → `0.0068` 은 살아남지만, `0.00004509` 같은 값은 `0` 이다.
 *  반대로 `82150.5` 는 `82,151` 로 소수점이 지워진다 — 받은 값을 우리가 지운 것이다.)
 * KRW 와 USDT 는 호가단위가 달라 표가 하나일 수 없다(`coinPriceText.ts`).
 *
 * ★주식 표기는 한 글자도 바꾸지 않았다★ `stock`·`us_stock`·모르는 값은 종전 그대로다.
 * ★모르는 값에 통화를 지어내지 않는다★ `spot` 같은 값은 이 API 가 낼 수 없고
 * (`_VALID_ASSET_CLASSES` 밖은 400), 통화를 알 수 없으니 코인 표를 걸지 않는다.
 */
export function backtestPriceText(value: number, assetClass?: string | null): string {
  const ac = (assetClass ?? '').trim().toLowerCase()
  if (ac === 'crypto') return formatCoinPriceIn(value, 'KRW')
  if (ac === 'futures') return formatCoinPriceIn(value, 'USDT')
  return value >= 1000
    ? Math.round(value).toLocaleString('ko-KR')
    : value.toLocaleString('ko-KR', { maximumFractionDigits: 4 })
}

/**
 * 체결표 가격 칸의 **통화 이름** — 없으면 `null`(지어내지 않는다).
 *
 * ★2026-09-06 실측(BACKLOG ⓐ-2‴ᵖᶜ⁷′)★ 추측 0건, 백엔드 캔들 소스로 셌다.
 * 조각 18 이 자릿수는 통화에 맞췄지만 **「원」·「USDT」라는 글자는 화면 어디에도
 * 없었다.** 그래서 국내주식 `71,500` 과 코인 선물 `82,150.5` 가 같은 모양으로
 * 나란히 보였다 — 고객은 진입가가 원인지 달러인지 USDT 인지 읽을 수 없다.
 *
 * 통화는 `asset_class` 하나로 정해진다(`app/api/routes/backtest_engine.py`):
 *   · `stock`    → FDR 일봉 국내 종목코드          → **원**
 *   · `us_stock` → FDR 일봉 해외 티커              → **달러**
 *      (`:45` 주석이 값을 나눠 받는 이유를 그대로 적어 뒀다 — "AAPL 을 '원' 으로
 *       찍지 않기 위해". PC 의 달러 표기는 `assetDonutGroups.ts:87` 과 같은 말이다.)
 *   · `crypto`   → `_fetch_crypto`(`:135`)가 심볼을 **`KRW-` 마켓으로 강제**한다
 *      (업비트·코인원·빗썸 셋 다) → **원**
 *   · `futures`  → `_fetch_futures` → ccxt(기본 binance) **USDT 선물** → **USDT**
 *
 * ★모르는 값에 통화를 지어내지 않는다(§178)★ 이 API 가 낼 수 있는 값은 위 넷뿐이고
 * (`_VALID_ASSET_CLASSES` 밖은 400), 그 밖의 값은 통화를 알 수 없으니 `null` 이다 —
 * 칸에 아무 단위도 붙이지 않는다. 틀린 통화를 적는 것보다 안 적는 것이 낫다.
 */
export function backtestPriceUnit(assetClass?: string | null): string | null {
  const ac = (assetClass ?? '').trim().toLowerCase()
  if (ac === 'stock' || ac === 'crypto') return '원'
  if (ac === 'us_stock') return '달러'
  if (ac === 'futures') return 'USDT'
  return null
}

/** 체결표 헤더 글자 — 통화를 알면 `진입가(원)`, 모르면 `진입가` 그대로. */
export function backtestPriceHeader(base: string, assetClass?: string | null): string {
  const unit = backtestPriceUnit(assetClass)
  return unit ? `${base}(${unit})` : base
}
