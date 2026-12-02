/**
 * ★「🎯 AI 포착종목」 간편등록이 ⟪실제로 등록하는⟫ 1회 투입·회차·배수 한 벌 (2026-10-08)★
 *
 * ── 왜 생겼나 (BACKLOG 조각 `ᵈʳᵛ-ᵃⁱᵖᵏᵒʳᵈˡⁱᵐ`) ─────────────────────────────
 * 이 화면도 조건검색 간편등록(`ᵈʳᵛ-ᶜⁿᵈᵒʳᵈˡⁱᵐ`)과 같이 **고객이 금액을 치는 폼이
 * 아니다** — 환경설정과 서버 제안으로 세 수를 스스로 정해 등록한다. 그 금액이
 * 라이선스 **종목당 주문 한도**를 넘으면 엔진이 주문마다 막는데
 * (`scheduled_strategy_engine._limit_blocks_buy` → `BLOCKED_LIMIT` ·
 *  사유 「종목당 주문 한도 초과 (X원 > Y원)」), 등록 **전에** 그 수를 읽는 자리가
 * 0곳이었다.
 *
 * ★이 한 벌이 따로 있어야 하는 이유★ 종전에는 `AIRecommendations.handleRegister`
 * 안에서만 세 수를 셈했다. 그 자리는 **[예] 를 누른 뒤**라, 화면이 그 수를 보고
 * 판정하려면 같은 식을 한 번 더 적어야 한다 — 그러면 ⟪화면이 말한 계획⟫ 과
 * ⟪등록되는 계획⟫ 이 조용히 갈라질 수 있다. 그래서 제출 경로와 그리는 자리가
 * **이 함수 하나**를 부른다.
 *
 * ★식은 한 글자도 바꾸지 않았다★ 클램프 범위(회차 1~10 · 배수 1~10)·우선순위
 * (서버 제안 → 환경설정 → 안전 기본값)·원 금액을 환율 없이 옮기지 않는 규율
 * (`capPrefills`)이 종전 `handleRegister` 와 같다 — 안 건드린 고객의 요청 본문은
 * 어제와 같다(§178).
 */

export type AiPickSizeType = 'krw' | 'usdt' | 'shares'

export interface AiPickOrderPlanInput {
  /** `item.suggested.tiers` — 서버 제안. 없으면 환경설정으로 내려간다. */
  suggestedTiers?: number | null
  /** `item.suggested.multiplier` — 서버 제안. */
  suggestedMultiplier?: number | null
  /** 환경설정 회차(`env.maxTiers`). */
  envMaxTiers?: number | null
  /** 환경설정 배수(`env.multiplier` — 저장은 문자열이다). */
  envMultiplier?: string | number | null
  /** 환경설정 「종목당 매수금액 제한」(`env.perStockBuyLimit` — 원, 빈값=무제한). */
  envPerStockBuyLimit?: string | number | null
  /** 그 원 금액을 이 계좌에 옮겨도 되는가 — `dcaPreviewText.dcaCapPrefillApplies`. */
  capPrefills: boolean
  /** 1회 투입 단위 — `sizeTypeFor(assetClass)`. */
  sizeType: AiPickSizeType
}

export interface AiPickOrderPlan {
  /** `dca_max_tiers` 로 실리는 값. */
  tiers: number
  /** `dca_multiplier` 로 실리는 값. */
  multiplier: number
  /** `entry_size_value` 로 실리는 값(단위는 `sizeType`). */
  entrySize: number
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

/** 자산군별 안전 기본 1회 투입 — 종전 `handleRegister` 의 그 삼항과 같다. */
function defaultEntrySize(sizeType: AiPickSizeType): number {
  return sizeType === 'krw' ? 500000 : sizeType === 'shares' ? 1 : 100
}

export function aiPickOrderPlan(input: AiPickOrderPlanInput): AiPickOrderPlan {
  const tiers = clamp(Math.round(input.suggestedTiers ?? input.envMaxTiers ?? 3), 1, 10)
  const multiplier = clamp(input.suggestedMultiplier ?? (Number(input.envMultiplier) || 1), 1, 10)
  // 원화 정산 계좌가 아니면 환경설정의 **원** 상한을 옮기지 않는다(환율을 지어내지 않는다).
  const perStock = input.capPrefills ? (Number(input.envPerStockBuyLimit) || 0) : 0
  const entrySize = perStock > 0 ? perStock : defaultEntrySize(input.sizeType)
  return { tiers, multiplier, entrySize }
}

/**
 * ★같은 간편등록이 ⟪실제로 등록하는⟫ 목표선·손절선 한 벌 (2026-10-12 · 조각 `ᵈʳᵛ-ᵉⁿᵛʰˢⁿᵒᵗᵉ` ㊁㉠)★
 *
 * ★왜 떼어 냈나★ 이 창은 지금까지 `sug.take_profit_pct` 를 ★날것으로★ 적고,
 * 클램프는 `handleRegister` ★안에서만★ 셈했다(`AIRecommendations.tsx` 종전 :294·:295).
 * 그래서 ⟪절반익절이 걸린다⟫ 를 등록 전에 말하려 해도 ★그 트리거가 되는 수를 그리는
 * 자리에서 읽을 수가 없었다★ — 날것으로 적으면 ⟪등록된 선과 다른 선⟫ 을 적는 셈이다.
 * 회차·배수·1회 투입이 `aiPickOrderPlan` 한 벌로 묶인 것과 ★같은 사유★ 다.
 *
 * ★식은 한 글자도 바꾸지 않았다★ 우선순위(서버 제안 → 환경설정 → 안전 기본값
 * 목표 5 · 손절 7)와 클램프 범위(둘 다 0.1~100 · 백엔드 `ge=0.1, le=100` 의 사본)가
 * 종전 `handleRegister` 와 같다 ⟹ ★등록되는 값은 어제와 같은 바이트다(§178)★.
 *
 * ★오늘 화면에 보이는 수도 안 바뀐다 — 서버 쪽을 세어 보고 적는다★ 이 창을 먹이는
 * `GET /api/ai/scan` 의 `suggested` 는 `app/ai/signal_scanner._suggest_strategy` 가
 * `take_profit_pct` 3~10 · `stop_loss_pct` 3~15 로 ★전부 클램프해서 늘 채워★ 보낸다 ⟹
 * 두 값이 이 함수의 0.1~100 안에 있고 `?? env…` 폴백도 타지 않는다. 그래도 ⟪서버가
 * 범위를 넓히거나 칸을 빼먹는 날⟫ 에 화면과 등록이 갈라지지 않게 한 벌로 둔다.
 */
export interface AiPickExitPlanInput {
  /** `item.suggested.take_profit_pct` — 서버 제안. 없으면 환경설정으로 내려간다. */
  suggestedTakeProfitPct?: number | null
  /** `item.suggested.stop_loss_pct` — 서버 제안. */
  suggestedStopLossPct?: number | null
  /** 환경설정 목표선(`env.targetPct` — 저장은 문자열이다). */
  envTargetPct?: string | number | null
  /** 환경설정 손절선(`env.stopLossPct`). */
  envStopLossPct?: string | number | null
}

export interface AiPickExitPlan {
  /** `take_profit_pct` 로 실리는 값 — 절반익절 트리거도 ★이 수★ 다. */
  takeProfitPct: number
  /** `stop_loss_pct` 로 실리는 값. */
  stopLossPct: number
}

export function aiPickExitPlan(input: AiPickExitPlanInput): AiPickExitPlan {
  return {
    takeProfitPct: clamp(input.suggestedTakeProfitPct ?? (Number(input.envTargetPct) || 5), 0.1, 100),
    stopLossPct: clamp(input.suggestedStopLossPct ?? (Number(input.envStopLossPct) || 7), 0.1, 100),
  }
}
