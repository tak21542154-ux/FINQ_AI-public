/**
 * AI 포트폴리오 조언 페이로드를 **거래소 코인 보유**에서 만든다 — 순수.
 *
 * ★왜 있나(2026-09-04 조각 ㋿¹¹⁹ — BACKLOG 의 ㋿¹¹⁸′. 소스로 잰 것이다)★
 * 조언 페이로드(`UnifiedDashboard` 의 `adviceHoldings`)는 `acDonut.slices` 에서만 나오고,
 * `acDonut` 은 `effAsset(inst) > 0` 인 계좌에서만 쌓인다. 그런데 거래소 잔고
 * (`liveBalances[].holdings`)는 스냅샷(`effAsset`)과 **다른 경로로 따로 도착**한다.
 * 그래서 코인 보유는 읽혔는데 계좌 평가금액이 아직 0인 고객은 호출 가드
 * (`adviceHoldings.length === 0 || acDonut.total <= 0`)에 걸려 **조언을 아예 못 받고**
 * 회색조 예시(「균형형 (예시)·보통 (예시)」)만 봤다. 조각 ㋿¹¹⁸ 은 그 화면의 «예시» 배지와
 * 각주만 바로잡았고 — 조언이 안 오는 원인은 그대로였다.
 *
 * ★통화를 다시 섞지 않는다★ 값(`CoinDonutRow.value`)은 이름이 `eval_krw` 여도
 * **인스턴스 정산 통화 그대로**다(바이낸스는 USDT — `instances.py:745`, 조각 ㋿¹¹⁰).
 * 그래서 금액을 합치거나 환산하지 않고 **보유가 달린 인스턴스의 자산군을 그대로 실어
 * 보낸다.** 백엔드 통화 판정은 `asset_class` 하나로만 하므로
 * (`fx_rate.detect_currency` — `spot`·`futures`→USDT, `crypto`→KRW),
 * ㋿¹¹⁴·㋿¹¹⁵ 가 세운 방어(`_to_common_basis` → 실측 환율이 없으면 «판정 보류»)가
 * 이 페이로드에도 **그대로 듣는다.** 프론트가 환율을 지어낼 일이 없다(§178).
 *
 * ★자산군이 아니라 심볼 단위로 싣는다★ 백엔드 `_data_advice` 는 자산군 버킷
 * (`_aggregate`)뿐 아니라 **투자처(종목) 단위 HHI**(`_symbol_concentration`)로 집중도
 * 가산을 매긴다. 코인을 자산군 한 덩어리로 보내면 「BTC 하나에 90%」가 분산으로 잡힌다.
 */
import type { CoinDonutRow } from './coinDonutGroups'

/** 조언 요청 한 줄 — `PortfolioAdviceReq.holdings` 의 원소와 같은 모양이다. */
export type AdviceHoldingRow = {
  name: string
  asset_class: string
  value: number
  pnl_pct: number
}

/**
 * 손익률 = 평가손익 ÷ 원금(= 평가액 − 평가손익) × 100.
 * ★자산군 경로와 **같은 산식**이다★ (`UnifiedDashboard` 의 `adviceHoldings`) —
 * 두 벌로 적으면 같은 보유가 어느 경로로 갔느냐에 따라 다른 손익률로 분석된다.
 */
function pnlPct(value: number, pnl: number): number {
  if (!(value > 0)) return 0
  const principal = value - pnl || value
  return (pnl / principal) * 100
}

/**
 * 코인 보유 전건 → 조언 페이로드.
 *
 * @param rows 코인별 도넛이 쓰는 그 행들(`CoinDonutRow`). 자산군·심볼·평가액·평가손익.
 * @returns (자산군, 심볼)로 묶은 줄들. 큰 순. 실을 것이 없으면 빈 배열.
 *
 * ★같은 심볼이라도 자산군이 다르면 **가르지 않고 합치면 안 된다**★ 업비트 BTC(원)와
 * 바이낸스 BTC(USDT)는 통화가 달라, 합치는 순간 백엔드가 통화를 못 가른다.
 */
export function coinAdviceHoldings(rows: CoinDonutRow[]): AdviceHoldingRow[] {
  const by = new Map<string, { ac: string; symbol: string; value: number; pnl: number }>()
  for (const r of rows) {
    if (!Number.isFinite(r.value) || r.value <= 0) continue
    const key = `${r.assetClass}\u0000${r.symbol}`
    const prev = by.get(key) ?? { ac: r.assetClass, symbol: r.symbol, value: 0, pnl: 0 }
    prev.value += r.value
    prev.pnl += Number.isFinite(r.pnl) ? r.pnl : 0
    by.set(key, prev)
  }
  return Array.from(by.values())
    .sort((a, b) => b.value - a.value)
    .map((v) => ({
      name: v.symbol,
      asset_class: v.ac,
      value: v.value,
      pnl_pct: pnlPct(v.value, v.pnl),
    }))
}

/** 페이로드의 `total`. 백엔드는 이 값을 «0 보다 큰가» 판정과 폴백에만 쓰고, 비중은
 * 환산을 마친 보유에서 다시 센다(`_data_advice` 의 `total_val`) — 자산군 경로가 넘기는
 * `acDonut.total` 과 **같은 규약**이다. 그래서 여기서도 통화를 섞어 환산하지 않는다. */
export function coinAdviceTotal(holdings: AdviceHoldingRow[]): number {
  return holdings.reduce((a, h) => a + h.value, 0)
}

/**
 * 자산군 경로의 **코인 자산군 줄을 심볼 줄로 편다** (2026-09-04 조각 ㋿¹²⁰ — BACKLOG 의 ㋿¹¹⁹′).
 *
 * ★㋿¹¹⁹′ 이 적어 둔 방향과 반대다 — 수로 세고 적는다★ 항목은 「자산군으로 묶으면 종목
 * 집중도가 **낮게** 잡힌다」고 했지만, HHI 는 비중의 제곱합이라 **묶을수록 커진다**
 * ((a+b)² ≥ a²+b²). 항목의 예를 그대로 계산하면 「코인 60%(BTC 단일) + 국내주식 40%(10종목)」는
 * 자산군 2줄이 5,200, 실제 종목 11줄이 3,760 이다. 즉 자산군 경로는 집중도를 **과대**평가한다.
 *
 * ★그런데 그 과대평가가 실제 결함이었다★ 코인만 쓰는 고객은 자산군 줄이 「코인 100%」한
 * 줄뿐이라 백엔드 `_symbol_concentration` 이 **HHI 10,000 · 유효 투자처 약 1.0곳** 을 낸다
 * (`ai_insights.py:217`). 가산은 그 자리에서 최대치 `_CONC_UPLIFT_MAX` 0.25 라
 * 「한 투자처에 100% 이면 자산군이 무엇이든 위험도 '높음'」(같은 파일 주석)이 된다.
 * BTC·ETH·SOL 을 3:3:4 로 나눠 든 고객도 **무조건 위험도 '높음'** 이었고, 조언 카드는
 * 「종목 집중도 HHI 10,000 · 유효 투자처 수 약 1.0곳」이라는 **거짓 숫자**를 말했다(§178).
 * 심볼로 펴면 같은 고객이 3,400 · 약 2.9곳 · 가산 0.02 다.
 *
 * ★같은 고객의 판정이 화면 로딩 중에 뒤집히던 것도 여기서 사라진다★ 조각 ㋿¹¹⁹ 이 만든
 * 폴백 경로는 이미 심볼 단위다. 그래서 스냅샷 평가금액(`effAsset`)이 도착하기 전에는
 * 3,400, 도착한 뒤에는 10,000 이 나갔다 — 보유는 한 글자도 안 바뀌었는데 위험도가 올랐다.
 *
 * ★국내주식은 조각 ㋿¹²¹ 이 `splitStockBucketBySymbol` 로 같이 편다★ 해외주식은 아직
 * 이 화면에 종목 목록이 없어 종전 그대로다 — 남는 쪽은 안 나빠지고 펴는 쪽만 참이 된다.
 *
 * ★금액은 자산군 줄의 값을 지킨다★ 스냅샷(`effAsset`)과 거래소 잔고는 **다른 경로로 따로
 * 도착**해 합이 다를 수 있다(㋿¹¹⁹ 의 실측). 잔고 합으로 갈아치우면 자산군 **사이**의 비중이
 * 틀어지므로, 심볼 줄을 그 자산군 줄의 값에 맞춰 **비율만 옮긴다**. `total` 은 한 푼도 안 변한다.
 * 통화도 안 섞는다 — 자산군을 그대로 물려주므로 백엔드 `_to_common_basis` 방어가 그대로 듣는다.
 */
export function splitCoinBucketsBySymbol(
  holdings: AdviceHoldingRow[],
  rows: CoinDonutRow[],
): AdviceHoldingRow[] {
  return splitBucketsBySymbol(holdings, coinAdviceHoldings(rows))
}

/**
 * 자산군 줄 하나를 그 자산군의 심볼 줄들로 편다 — 금액은 **자산군 줄의 값을 지키고
 * 비율만 옮긴다**(합계 불변). 코인·국내주식이 같은 산식을 쓰도록 떼어 낸 자리다.
 */
function splitBucketsBySymbol(
  holdings: AdviceHoldingRow[],
  symbols: AdviceHoldingRow[],
): AdviceHoldingRow[] {
  if (symbols.length === 0) return holdings
  const byAc = new Map<string, AdviceHoldingRow[]>()
  for (const s of symbols) {
    const prev = byAc.get(s.asset_class) ?? []
    prev.push(s)
    byAc.set(s.asset_class, prev)
  }
  const out: AdviceHoldingRow[] = []
  for (const h of holdings) {
    const parts = byAc.get(h.asset_class)
    const partsSum = parts ? parts.reduce((a, p) => a + p.value, 0) : 0
    // 심볼이 한 줄뿐이면 펴도 같은 값이다 — 이름만 자산군에서 심볼로 바뀐다(그게 참이다).
    if (!parts || !(partsSum > 0) || !(h.value > 0)) {
      out.push(h)
      continue
    }
    const k = h.value / partsSum
    for (const p of parts) {
      // 손익률은 비율이라 배율에 안 흔들린다 — 잔고가 잰 그 값 그대로 물려준다.
      out.push({ name: p.name, asset_class: p.asset_class, value: p.value * k, pnl_pct: p.pnl_pct })
    }
  }
  return out
}

/**
 * 브리지 보유종목 한 줄 — `store` 의 `Position` 에서 이 함수가 쓰는 것만 추린 모양이다.
 * (`lib` 은 화면·스토어를 안 물고 순수하게 둔다.)
 */
export type StockPositionRow = {
  name: string
  quantity: number
  currentPrice: number
  profit: number
  /** 평가금액(원). 브리지가 실어 보내면 그대로, 없으면 수량×현재가. */
  evalAmount?: number
}

/**
 * 국내주식 보유종목 → 조언 페이로드 줄(자산군 `stock`).
 *
 * ★통화는 원화 하나뿐이다★ 이 값을 채우는 곳은 키움 브리지 한 곳
 * (`useBridgePortfolio.ts` 의 `setPositions` — 전 소스 통틀어 유일한 호출부)이고,
 * 브리지가 주는 평가금액은 원화다. 코인에서 걸렸던 «이름은 `eval_krw` 인데 실제는
 * USDT» 함정(조각 ㋿¹¹⁰)이 여기엔 없다.
 */
export function stockAdviceHoldings(positions: StockPositionRow[]): AdviceHoldingRow[] {
  const by = new Map<string, { value: number; pnl: number }>()
  for (const p of positions) {
    const value = Number.isFinite(p.evalAmount as number) && (p.evalAmount as number) > 0
      ? (p.evalAmount as number)
      : (p.quantity || 0) * (p.currentPrice || 0)
    if (!Number.isFinite(value) || value <= 0) continue
    const prev = by.get(p.name) ?? { value: 0, pnl: 0 }
    prev.value += value
    prev.pnl += Number.isFinite(p.profit) ? p.profit : 0
    by.set(p.name, prev)
  }
  return Array.from(by.entries())
    .sort((a, b) => b[1].value - a[1].value)
    .map(([name, v]) => ({
      name,
      asset_class: 'stock',
      value: v.value,
      pnl_pct: pnlPct(v.value, v.pnl),
    }))
}

/**
 * 자산군 경로의 **국내주식 줄을 종목 줄로 편다** (2026-09-04 조각 ㋿¹²¹ — BACKLOG 의 ㋿¹²⁰′).
 *
 * ★코인에서 고친 것과 **정확히 같은 결함**이다★ 키움 계좌 하나만 쓰는 고객은 자산군 줄이
 * 「국내주식 100%」한 줄뿐이라, 백엔드 `_symbol_concentration` 이 **HHI 10,000 · 유효
 * 투자처 약 1.0곳** 을 내고 `_concentration_uplift` 가 최대치 `_CONC_UPLIFT_MAX` 0.25 를
 * 얹는다(`ai_insights.py`). 삼성전자·SK하이닉스·현대차… 20종목으로 나눠 든 고객도
 * **무조건 위험도 '높음'** 이었고, 카드는 「유효 투자처 수 약 1.0곳」이라는 거짓 숫자를
 * 말했다(§178). 20종목 균등이면 참값은 HHI 500 · 20곳 · 가산 0 이다.
 *
 * ★안 보이는 계좌의 구성은 지어내지 않는다★ `positions` 를 채우는 것은 키움 브리지
 * 하나뿐이라, 국내주식 계좌가 **둘 이상이면 이 함수를 부르지 않는다**(호출부 `UnifiedDashboard`
 * 가 판정). 그때 자산군 줄에는 브리지가 못 보는 계좌의 돈이 섞여 있어, 비율만 옮기면
 * 안 보이는 계좌도 같은 종목 구성인 것처럼 말하게 된다.
 *
 * ★금액은 자산군 줄의 값을 지킨다★ 브리지 잔고 합과 스냅샷(`totalAsset`)은 서로 다른
 * 경로로 도착해 합이 다를 수 있다. 그래서 종목 줄을 자산군 줄의 값에 맞춰 **비율만 옮긴다**
 * — `acDonut.total` 과 자산군 사이 비중은 한 푼도 안 바뀐다(`splitCoinBucketsBySymbol` 과
 * 같은 산식·같은 함수를 쓴다).
 *
 * ★계좌가 둘 이상이면 **보이는 몫만** 편다★ (2026-09-04 조각 ㋿¹²² — BACKLOG 의 ㋿¹²¹″)
 * 종전에는 국내주식 계좌가 둘 이상이면 `seenShare` 자리에 아무것도 못 넘겨 **한 종목도
 * 안 폈고**, 그 고객은 키움에 20종목을 나눠 들고도 자산군 한 줄(「국내주식 100%」)로 나가
 * HHI 10,000 · 「유효 투자처 수 약 1.0곳」 · 가산 최대치 0.25 를 그대로 맞았다.
 * 그런데 **몫은 지어낼 필요가 없다**: `acDonut` 의 자산군 줄은 인스턴스별 `effAsset` 의
 * 합이라(`UnifiedDashboard.tsx`) 「브리지 계좌 몫 K」와 「나머지 계좌 몫 W−K」는 서로 다른
 * 경로로 온 두 수를 뺀 것이 아니라 **같은 합의 부분**이다. 그래서 K 만 종목으로 펴고
 * W−K 는 **오늘과 한 푼도 같은** 자산군 한 줄로 남긴다 — 모르는 구성을 지어내지 않으면서
 * (§178) 아는 부분만 참이 된다. 남는 쪽은 집중도를 **과대**평가하는 쪽이라, 이 변경이
 * 위험을 실제보다 낮게 말하는 방향으로 기울지 않는다.
 */
export function splitStockBucketBySymbol(
  holdings: AdviceHoldingRow[],
  positions: StockPositionRow[],
  seenShare = 1,
): AdviceHoldingRow[] {
  const symbols = stockAdviceHoldings(positions)
  if (symbols.length === 0) return holdings
  const share = Number.isFinite(seenShare) ? seenShare : 0
  // 볼 수 있는 몫이 없다 — 종전 그대로 자산군 한 줄로 둔다(모르는 구성을 지어내지 않는다).
  if (!(share > 0)) return holdings
  // 국내주식 계좌가 브리지 계좌 하나뿐이면 종전과 **같은 산식**이다(한 글자도 안 바뀐다).
  if (share >= 1) return splitBucketsBySymbol(holdings, symbols)
  const out: AdviceHoldingRow[] = []
  for (const h of holdings) {
    if (h.asset_class !== 'stock' || !(h.value > 0)) {
      out.push(h)
      continue
    }
    // 보이는 몫만 종목으로 편다 — 자산군 줄의 값에 `share` 를 곱한 값이 그 계좌의 평가금액이다.
    out.push(...splitBucketsBySymbol([{ ...h, value: h.value * share }], symbols))
    // 못 보는 계좌 몫은 **오늘과 똑같이** 자산군 한 줄로 남긴다. 손익률도 자산군 줄의 값
    // 그대로다 — 그 계좌들만의 손익률은 이 화면이 모른다(§178).
    out.push({ ...h, value: h.value * (1 - share) })
  }
  return out
}
