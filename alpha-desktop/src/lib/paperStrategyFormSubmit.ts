import type { PaperMarket, PaperStrategyCreateBody } from '../api/backend'

/**
 * PaperStrategyForm(모의투자 전략매매 등록 폼)의 입력을 Phase 1 API 본문으로
 * 바꾸는 순수 함수 — 검증·클램프를 한 곳에 모아 둔다(§178: 서버가 422 로
 * 거절할 값을 누르기 전에 막는다. 백엔드 `PaperStrategyCreate` 의 `Field`
 * 상·하한과 같은 수를 쓴다 — `alpha-backend/app/api/routes/paper_strategy.py`).
 *
 * ★절반매도의 트리거는 목표선 값이다★ 실전 `StrategyForm.tsx` 와 같은 설계 —
 * 엔진(`_execute_half_sell`)은 보유의 절반을 파는 동작 자체는 고정이고,
 * `half_sell_pct` 는 "목표선에 닿으면 절반만 팔아라" 를 켜는 트리거 값이다.
 */
export interface PaperStrategyFormInput {
  market: PaperMarket
  symbol: string
  symbolName: string
  /** 1차매수가 — 비우거나 0 이하면 시장가 진입(entry_condition_type: 'market'). */
  entryPrice: string
  /** 1회 투입금(또는 수량) — 필수, 0보다 커야 한다. */
  entrySizeValue: string
  /** 회차(물타기 포함 총 차수) 1~10, 기본 1. */
  dcaMaxTiers: string
  /** 하락폭(%) 0~50, 기본 0(= 물타기 없음, 2차 이후 평가 안 함). */
  dcaDropPct: string
  /** 배수 1~10, 기본 1. */
  dcaMultiplier: string
  /** 목표선(익절 %) 기본 2.0. */
  targetPct: string
  /** 손절선(%) 기본 1.5. */
  stopLossPct: string
  /** 보유선을 쓰는가 — 켜면 손절선 대신 보유선 기준으로 청산한다. */
  useHoldLine: boolean
  /** 보유선(%) 0.1~90 — useHoldLine 일 때만 본다. */
  holdLinePct: string
  /** 절반매도 — 목표선에 닿으면 보유 수량의 절반만 먼저 판다. */
  useHalfSell: boolean
  /** 반복매매 — 전량청산 후 같은 조건으로 다시 진입한다. */
  recursive: boolean
  /** 최대 반복 횟수 0~100, 0 = 무제한(recursive 일 때만 본다). */
  recursiveMaxCycles: string
  /** 유효기간(일) 1~30, 기본 5. */
  expiresInDays: string
}

export type PaperStrategySubmitResult =
  | { ok: true; body: PaperStrategyCreateBody }
  | { ok: false; reason: string }

/** 자산군 통화로 투입금 단위를 가른다 — 원화 계좌(국내주식·코인)만 'krw', 나머지는 'usdt'. */
export function paperStrategyEntrySizeType(market: PaperMarket): 'krw' | 'usdt' {
  return market === 'kr_stock' || market === 'crypto' ? 'krw' : 'usdt'
}

export function buildPaperStrategyBody(input: PaperStrategyFormInput): PaperStrategySubmitResult {
  const symbol = input.symbol.trim()
  if (!symbol) return { ok: false, reason: '종목을 먼저 선택해 주세요.' }

  const sizeValue = Number(input.entrySizeValue)
  if (!(sizeValue > 0)) return { ok: false, reason: '1회 투입금(또는 수량)을 입력해 주세요.' }

  const entryPriceNum = Number(input.entryPrice) || 0
  const entryConditionType = entryPriceNum > 0 ? 'price_below' : 'market'

  const targetPct = Math.abs(Number(input.targetPct)) || 2.0
  const stopLossPct = Math.abs(Number(input.stopLossPct)) || 1.5

  let holdLinePct: number | null = null
  if (input.useHoldLine) {
    const v = Math.abs(Number(input.holdLinePct)) || 0
    if (v < 0.1 || v > 90) return { ok: false, reason: '보유선은 0.1~90% 사이로 입력해 주세요.' }
    holdLinePct = v
  }

  let halfSellPct: number | null = null
  if (input.useHalfSell) {
    if (targetPct < 0.1 || targetPct > 100) {
      return { ok: false, reason: '절반매도를 쓰려면 목표선이 0.1~100% 사이여야 합니다.' }
    }
    halfSellPct = targetPct
  }

  const dcaMaxTiers = Math.min(10, Math.max(1, Math.round(Number(input.dcaMaxTiers) || 1)))
  const dcaDropPct = Math.min(50, Math.max(0, Number(input.dcaDropPct) || 0))
  const dcaMultiplier = Math.min(10, Math.max(1, Number(input.dcaMultiplier) || 1))

  const recursiveMaxCycles = input.recursive
    ? Math.min(100, Math.max(0, Math.round(Number(input.recursiveMaxCycles) || 0)))
    : 0

  const expiresInDays = Math.min(30, Math.max(1, Math.round(Number(input.expiresInDays) || 5)))

  return {
    ok: true,
    body: {
      market: input.market,
      symbol,
      symbol_name: input.symbolName.trim() || undefined,
      entry_condition_type: entryConditionType,
      entry_value: entryConditionType === 'price_below' ? entryPriceNum : 0,
      entry_size_type: paperStrategyEntrySizeType(input.market),
      entry_size_value: sizeValue,
      take_profit_pct: targetPct,
      stop_loss_pct: stopLossPct,
      dca_max_tiers: dcaMaxTiers,
      dca_drop_pct: dcaDropPct,
      dca_multiplier: dcaMultiplier,
      half_sell_pct: halfSellPct,
      hold_line_pct: holdLinePct,
      recursive: input.recursive,
      recursive_max_cycles: recursiveMaxCycles,
      expires_in_days: expiresInDays,
    },
  }
}
