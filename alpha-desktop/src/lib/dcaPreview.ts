/**
 * dcaPreview — 차수 물타기(DCA) 회차별 예상값 client 계산
 *
 * 구 알파 전략폼/환경설정의 예상 테이블(차 / 매수가(평균) / 수량(누적) / 매입금액(누적))과
 * 하단 요약(예상손절가격 · 예상필요금액)을 순수 함수로 계산한다.
 *
 * ⚠️ 미리보기 전용 — 주문/등록과 무관(가짜 체결 아님). 실제 등록은 createScheduled 경로.
 *
 * 모델(단순화·정직):
 *   - 실행 회차 = `dcaTiersExecutable` — 하락 트리거(drop%)가 0 이면 2차 이후는
 *     엔진이 평가조차 하지 않으므로 표·요약 모두 **1차까지만** 센다.
 *   - 1차 진입가 = base (1차매수가). 없으면(시장가) 계산 불가 → rows 빈배열.
 *   - i차(2..n) 진입가 = 직전 차수 가격 × (1 - drop%/100)  (직전 대비 drop% 하락마다 추가매수)
 *   - i차 투입금 = perTier × multiplier^(i-1)   (perTier=1차 투입금)
 *     · perTier 미지정 시, 매수상한(cap)이 있으면 균등 분할(cap/n)로 추정.
 *   - i차 수량 = 투입금 / 진입가
 *   - 누적 평균단가 = Σ투입금 / Σ수량
 *   - 예상손절가격 = 최종 평균단가 × (1 - stopLoss%/100)
 *   - 예상필요금액 = Σ투입금 (배수 반영 최대 필요 현금)
 *
 * ★1회 투입이 '금액' 이 아닌 자산군이 있다★ 등록 폼의 `sizeTypeFor` 는 국내
 * 선물·옵션에 `shares`(**계약 수**)를 준다. 그 값을 금액으로 놓으면
 * 3계약 ÷ 412.55pt = **0.0073계약**, 매입금액 **3**, 평단은 조화평균이 되어
 * 예상손절가격까지 틀린다(실측). 계약 수일 때는 ``sizeIsQuantity`` 를 켜서
 *   - i차 수량 = 계약 수 그대로 = perTier × multiplier^(i-1)
 *   - 누적 평균단가 = Σ(수량×가격) / Σ수량   ← 계약 가중 평균(맞는 식)
 * 로 계산하고, **금액은 계산하지 않는다**(``amountKnown=false``) — 포인트를
 * 원으로 바꾸려면 상품별 승수·증거금률이 있어야 하고 그건 여기에 없다.
 * 없는 금액을 0 이나 포인트 합으로 적지 않는다(§178).
 */

export interface DcaPreviewInput {
  basePrice: number      // 1차매수가(진입가). 0/미지정이면 계산 불가
  dropPct: number        // 하락폭(%) — 직전 차수 대비
  multiplier: number     // 배수
  tiers: number          // 회차(1~10)
  perTierAmount?: number // 1차 투입금(금액). 없으면 cap 로 추정
  capAmount?: number     // 매수상한(총액) — perTier 미지정 시 균등분할 추정에 사용
  stopLossPct?: number   // 손절선(%) — 예상손절가격 계산용
  /** 1회 투입이 금액이 아니라 **수량(계약 수)** 인가 — 국내 선물·옵션(sizeType='shares'). */
  sizeIsQuantity?: boolean
}

export interface DcaRow {
  tier: number           // 차수
  price: number          // 해당 차수 진입가
  avgPrice: number       // 누적 평균단가
  cumQty: number         // 누적 수량
  cumAmount: number      // 누적 매입금액
  // ★차수별 값도 함께 준다★ 표가 '그 차수'와 '누적'을 두 줄로 나눠 보여 주려면
  //   누적만으로는 부족하다. 예전엔 한 칸에 `187,800 (187,800)` 처럼 괄호로 붙여
  //   칸이 넓어졌고, 결국 가로 스크롤이 생겨 "칸이 안 맞는" 화면이 됐다.
  qty: number            // 해당 차수 수량
  amount: number         // 해당 차수 매입금액 (계약 수 입력이면 0 — 금액을 모른다)
}

export interface DcaPreview {
  rows: DcaRow[]
  totalAmount: number    // 예상필요금액(Σ투입금)
  finalAvgPrice: number  // 최종 평균단가
  stopPrice: number      // 예상손절가격 (stopLossPct 없으면 0)
  /** 매입금액·예상필요금액을 계산할 수 있었는가. 계약 수 입력이면 false → 화면은 '—'. */
  amountKnown: boolean
  /** 매수상한에 걸려 **실제로 실행될** 차수 수. 상한이 없으면 요청한 회차 그대로. */
  plannedTiers: number
  /** 요청한 회차보다 적게 잡혔는가(= 상한이 실제로 걸렸는가). */
  capLimited: boolean
  /** 하락 트리거가 0 이라 2차 이후가 실행되지 않는가 — 회차가 2 이상일 때만 true. */
  dcaOff: boolean
}

const EMPTY: DcaPreview = { rows: [], totalAmount: 0, finalAvgPrice: 0, stopPrice: 0, amountKnown: true, plannedTiers: 0, capLimited: false, dcaOff: false }

/**
 * 매수상한(총액) 아래에 **실제로 들어가는 차수 수**.
 *
 * ★이 값이 곧 등록되는 `dca_max_tiers` 다★ 백엔드에는 상한 컬럼이 없다 —
 * 엔진은 차수마다 `entry_size_value × 배수^(차수-1)` 을 그대로 사고, 어디에서도
 * 총액을 보지 않는다(`scheduled_strategy_engine._maybe_dca_tier`). 그래서 폼이
 * 상한을 지키는 유일한 방법은 **상한을 넘는 차수를 애초에 등록하지 않는 것**이다.
 *
 * ★가격을 보지 않는다★ 차수별 투입금은 진입가와 무관하므로 1차매수가를 비운
 * 시장가 진입에서도 상한을 지킬 수 있다(예상 테이블은 그때 계산 불가라 비어 있다).
 *
 * @returns 0 ~ tiers. 0 이면 **1회 투입금이 이미 상한을 넘는다** → 등록하면 안 된다.
 */
/**
 * **실제로 실행되는 회차 수** — 하락 트리거(다음 차수 진입 조건)까지 반영한다.
 *
 * ★하락 트리거가 0 이면 엔진은 2차 이후를 평가조차 하지 않는다★
 * (`alpha-backend/app/engine/scheduled_strategy_engine.py:2097`:
 * `if (strategy.dca_max_tiers or 1) <= 1 or (strategy.dca_drop_pct or 0) <= 0: return`)
 * 그래서 하락폭을 비운 채 3회차·배수2 로 등록해도 **들어가는 돈은 1차뿐**이다.
 * 그 상태에서 예상 테이블에 3행을 찍고 예상필요금액에 3,500,000원을 적으면,
 * 화면이 **엔진이 하지 않을 매수를 예고**하는 것이다(§178).
 *
 * 이미 등록된 전략 쪽(`dcaPreviewText.dcaCapOverrun`)과 폰(`alpha-mobile/src/lib/
 * dcaPlan.ts`)이 쓰는 판정과 같아야 한다 — 갈라지면 같은 전략을 등록 폼과 목록이
 * 다르게 말한다.
 */
export function dcaTiersExecutable(tiers: number, dropPct: number): number {
  const n = Math.max(1, Math.min(10, Math.round(Number(tiers) || 1)))
  if (n <= 1) return n
  return (Number(dropPct) || 0) > 0 ? n : 1
}

export function dcaTiersUnderCap(input: {
  perTierAmount: number
  multiplier: number
  tiers: number
  capAmount: number
}): number {
  const n = Math.max(1, Math.min(10, Math.round(Number(input.tiers) || 1)))
  const cap = Number(input.capAmount) || 0
  const perTier = Number(input.perTierAmount) || 0
  if (cap <= 0 || perTier <= 0) return n   // 상한 없음(0=무제한) → 요청한 회차 그대로
  const mult = Math.max(1, Number(input.multiplier) || 1)
  let cum = 0
  let fit = 0
  for (let i = 1; i <= n; i++) {
    const per = perTier * Math.pow(mult, i - 1)
    // cap/n 균등분할로 만든 perTier 는 합이 cap 과 부동소수 오차만큼 어긋난다 —
    // 그 오차로 마지막 차수를 잘라내지 않도록 상대 오차를 허용한다.
    if (cum + per > cap * (1 + 1e-9)) break
    cum += per
    fit = i
  }
  return fit
}

/**
 * 등록된 회차를 **다 채웠을 때 들어가는 총 투입금** — Σ perTier × 배수^(차수-1).
 *
 * ★이미 등록된 전략에도 이 계산이 필요하다★ 등록 폼은 상한을 넘는 차수를 애초에
 * 등록하지 않는 방식으로 상한을 지키지만(`dcaTiersUnderCap`), 그 이전에 등록된
 * 전략들은 **상한을 넘긴 회차 그대로 서버에 살아 있다.** 백엔드에 상한 컬럼이
 * 없어 엔진은 총액을 보지 않으므로, 화면이 그 전략의 최대 투입금을 직접 계산해
 * 고객에게 보여 주지 않으면 고객은 자기가 얼마까지 사게 되는지 알 방법이 없다.
 *
 * 회차·배수 클램프는 `dcaTiersUnderCap` 과 **같다** — 두 함수가 다른 회차를 세면
 * "몇 회차까지가 상한 안" 이라는 안내가 총액과 어긋난다.
 */
export function dcaPlannedTotal(input: {
  perTierAmount: number
  multiplier: number
  tiers: number
}): number {
  return dcaTierAmounts(input).reduce((a, b) => a + b, 0)
}

/**
 * 회차별 투입금 배열 — `perTier × 배수^(차수-1)` 을 차수 수만큼.
 *
 * ★가격을 보지 않는다★ 그래서 **시장가 진입**(1차매수가가 빈 회)에도 쓸 수 있다 —
 * `computeDcaPreview` 는 `basePrice` 가 0 이면 표를 못 그려 `rows` 가 빈 배열이고,
 * 그 회에는 «회차별 금액» 을 그쪽에서 꺼낼 수 없다. 그런데 엔진이 한도로 견주는
 * 수(`entry_size_value × 배수^(차수-1)`)는 진입가와 무관하게 **등록 시점에 이미
 * 정해져 있다**(`scheduled_strategy_engine._maybe_dca_tier`). 조건검색 간편등록·AI
 * 포착처럼 시장가로만 등록하는 화면이 그 수를 읽는 유일한 자리다.
 *
 * 회차·배수 클램프는 `dcaTiersUnderCap`·`dcaPlannedTotal` 과 **같다** — 셋이 다른
 * 회차를 세면 같은 전략을 화면마다 다르게 말한다.
 *
 * @returns 길이 = 차수 수. 1회 투입금이 0 이하면 빈 배열(= 금액을 모른다).
 */
export function dcaTierAmounts(input: {
  perTierAmount: number
  multiplier: number
  tiers: number
}): number[] {
  const n = Math.max(1, Math.min(10, Math.round(Number(input.tiers) || 1)))
  const perTier = Number(input.perTierAmount) || 0
  if (perTier <= 0) return []
  const mult = Math.max(1, Number(input.multiplier) || 1)
  const out: number[] = []
  for (let i = 1; i <= n; i++) out.push(perTier * Math.pow(mult, i - 1))
  return out
}

export function computeDcaPreview(input: DcaPreviewInput): DcaPreview {
  const base = Number(input.basePrice) || 0
  const drop = Math.max(0, Math.min(90, Number(input.dropPct) || 0))
  const mult = Math.max(1, Number(input.multiplier) || 1)
  const n = Math.max(1, Math.min(10, Math.round(Number(input.tiers) || 1)))

  const qtyMode = input.sizeIsQuantity === true

  // 1차 투입: 명시값 우선, 없으면 매수상한 균등분할, 둘 다 없으면 계산 불가.
  // ★계약 수 입력에는 매수상한을 쓰지 않는다★ 상한은 원 금액이라 계약 수로 못 쓴다.
  let perTier = Number(input.perTierAmount) || 0
  const cap = qtyMode ? 0 : (Number(input.capAmount) || 0)
  if (perTier <= 0 && cap > 0) perTier = cap / n
  if (base <= 0 || perTier <= 0) return EMPTY

  // ★하락 트리거가 0 이면 2차 이후는 영원히 안 산다★ 표·요약이 세는 회차를
  // 여기서 먼저 실행 회차로 줄인다 — 상한 판정도 이 회차 위에서 해야 "상한에
  // 걸려 줄었다" 와 "트리거가 없어 안 돈다" 가 섞이지 않는다.
  const execTiers = dcaTiersExecutable(n, drop)
  const dcaOff = execTiers < n

  // ★상한을 넘는 차수는 예상 테이블에도 넣지 않는다★ 등록되지 않을 차수를 보여
  // 주면 화면이 실행되지 않을 매수를 예고하는 셈이다. 계약 수 입력이면 상한(원
  // 금액)과 비교할 수 없어 적용하지 않는다(위 `cap` 이 이미 0).
  const plannedTiers = dcaTiersUnderCap({ perTierAmount: perTier, multiplier: mult, tiers: execTiers, capAmount: cap })
  if (plannedTiers <= 0) return { ...EMPTY, capLimited: true, dcaOff }

  const rows: DcaRow[] = []
  let cumQty = 0
  let cumAmount = 0        // qtyMode 에서는 '가중평균용 Σ(수량×가격)' — 금액이 아니다
  let price = base
  for (let i = 1; i <= plannedTiers; i++) {
    if (i > 1) price = price * (1 - drop / 100)
    const per = perTier * Math.pow(mult, i - 1)
    // 금액 입력이면 수량 = 금액/가격, 계약 수 입력이면 그 값이 곧 수량이다.
    const qty = qtyMode ? per : (price > 0 ? per / price : 0)
    cumQty += qty
    cumAmount += qtyMode ? qty * price : per
    rows.push({
      tier: i,
      price,
      avgPrice: cumQty > 0 ? cumAmount / cumQty : 0,
      cumQty,
      // 계약 수 입력이면 매입'금액'을 모른다 — 승수·증거금률이 있어야 한다(§178).
      cumAmount: qtyMode ? 0 : cumAmount,
      qty,
      amount: qtyMode ? 0 : per,
    })
  }

  const finalAvgPrice = cumQty > 0 ? cumAmount / cumQty : 0
  const stopPct = Number(input.stopLossPct) || 0
  const stopPrice = stopPct > 0 ? finalAvgPrice * (1 - stopPct / 100) : 0

  return {
    rows,
    totalAmount: qtyMode ? 0 : cumAmount,
    finalAvgPrice,
    stopPrice,
    amountKnown: !qtyMode,
    plannedTiers,
    // ★'상한에 걸렸다' 는 상한 얘기만이어야 한다★ 하락 트리거로 줄어든 것은
    // `dcaOff` 가 따로 말한다 — 둘을 합치면 화면이 엉뚱한 사유를 댄다.
    capLimited: plannedTiers < execTiers,
    dcaOff,
  }
}
