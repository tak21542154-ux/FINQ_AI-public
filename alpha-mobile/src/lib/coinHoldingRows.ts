/**
 * 폰 코인 홈의 **보유 코인 한 줄**을 만든다.
 *
 * ★무엇이 없었나 — 세어 보고 적는다(2026-10-08 · 추측 0건)★
 * `GET /api/crypto/balance` 는 코인마다 `symbol`·`amount`·`valuation`·
 * `valued_at_cost` 를 싣는다(`app/api/routes/crypto.py` 의 `CoinBalance`).
 * 그런데 폰 코인 홈(`app/(tabs)/crypto-home.tsx`)이 그 배열의 **원소**를 읽는
 * 자리는 두 곳뿐이었다 —
 *   · `balance.coins.length` → 「보유코인 3」 숫자 하나 (`:813`)
 *   · `costBasisNote(balance.coins)` → 합계 한 줄의 각주 (`:411`)
 * 즉 ⟪무슨 코인을 얼마나 들고 있는가⟫ 는 **0글자**였다. 같은 계좌를 PC 는
 * 심볼별 표로 그린다(`alpha-desktop` 의 `UnifiedDashboard` → 「보유 코인 상세」).
 * 이 파일의 자매 파일 `coinCostBasisNote.ts` 머리말이 「폰 화면에는 코인별 행이
 * 없어서 합계 한 줄이 전부다」라고 적어 둔 그 자리다.
 *
 * ★값을 하나도 만들지 않는다★ 서버가 준 세 칸을 **그대로** 읽어 글자로만 바꾼다.
 * 새 조회 0회 · 새 라우트 0개 · 저장된 값 0글자 바뀜.
 *
 * ★수량을 화면에서 지우지 않는다(§178)★ 시세도 매수가도 0 인 보유(에어드랍·
 * KRW 마켓 미상장·상장폐지)는 `valuation == 0` 으로 온다. 금액은 「—」 로 두고
 * **수량은 그대로 그린다** — PC 가 `coinUnvalued.ts` 에서 내린 것과 같은 결론이다.
 */

import { formatCoinQty } from './coinPriceText'

/** 읽는 칸만 본다(`CryptoBalance['coins'][number]` 부분집합). */
export interface CoinHoldingInput {
  symbol: string
  amount: number
  valuation: number
  /** 서버가 현재가를 못 얻어 매수가로 평가했는가. 예전 서버는 이 칸을 안 준다. */
  valued_at_cost?: boolean
}

/** 매수가로 잰 금액임을 가리키는 표식. */
export const COIN_HOLDING_COST_MARK = '*'
/** 시세·매수가를 둘 다 못 얻어 **평가금액을 셀 수 없는** 보유의 표식. */
export const COIN_HOLDING_UNVALUED_MARK = '‡'

export interface CoinHoldingRow {
  key: string
  symbol: string
  /** 보유 수량 — `formatCoinQty` 한 벌(PC 와 대조 게이트로 묶인 그것)로 찍는다. */
  amountText: string
  /** 평가금액. **못 쟀으면 `null`** — 0원이라고 적지 않는다(§178). */
  valuationText: string | null
  /** 수량 뒤에 붙일 표식. 붙일 것이 없으면 `null` — 흔한 경우 종전 그대로다. */
  mark: string | null
}

/**
 * 평가금액이 큰 것부터. 금액을 못 잰 보유는 맨 아래로 보내되 **지우지 않는다**.
 * 같은 금액이면 심볼 오름차순 — 새로고침마다 줄 순서가 뒤바뀌지 않게 한다.
 */
export function coinHoldingRows(coins: readonly CoinHoldingInput[]): CoinHoldingRow[] {
  const rows: CoinHoldingRow[] = []
  const valued = (c: CoinHoldingInput) =>
    Number.isFinite(c.valuation) && c.valuation > 0 ? c.valuation : 0

  const kept = coins
    .filter((c) => {
      const sym = String(c.symbol ?? '').trim()
      // 심볼도 수량도 셀 수 없으면 그릴 것이 없다. 0 으로 채워 그리지 않는다.
      return sym !== '' && Number.isFinite(c.amount) && c.amount > 0
    })
    .slice()
    .sort((a, b) => {
      const d = valued(b) - valued(a)
      if (d !== 0) return d
      return String(a.symbol).localeCompare(String(b.symbol))
    })

  for (const c of kept) {
    const symbol = String(c.symbol).trim().toUpperCase()
    const v = valued(c)
    // ★표식은 «실제로 그 줄에 해당할 때만» 붙인다★ 매수가 폴백 표식은 금액이
    //   있는 줄에만 뜻이 있고, 금액이 없는 줄에는 평가 자체가 없다는 표식이 붙는다.
    const mark =
      v > 0
        ? c.valued_at_cost === true
          ? COIN_HOLDING_COST_MARK
          : null
        : COIN_HOLDING_UNVALUED_MARK
    rows.push({
      key: symbol,
      symbol,
      amountText: formatCoinQty(c.amount),
      valuationText: v > 0 ? `${Math.round(v).toLocaleString()}원` : null,
      mark,
    })
  }
  return rows
}

/**
 * 목록 아래에 적을 표식 사유. **쓰인 표식만** 적는다 — 하나도 없으면 `null` 이라
 * 줄 자체가 서지 않는다(없는 각주를 만들지 않는다).
 */
export function coinHoldingMarkNotes(rows: readonly CoinHoldingRow[]): string[] {
  const notes: string[] = []
  if (rows.some((r) => r.mark === COIN_HOLDING_COST_MARK)) {
    notes.push(
      `${COIN_HOLDING_COST_MARK} 현재가를 가져오지 못해 매수가로 계산한 금액입니다(시세 평가 아님).`,
    )
  }
  if (rows.some((r) => r.mark === COIN_HOLDING_UNVALUED_MARK)) {
    notes.push(
      `${COIN_HOLDING_UNVALUED_MARK} 시세와 매수가를 둘 다 가져오지 못해 평가금액을 셀 수 없는 보유입니다. 그 수량은 위 총 평가자산에 들어가지 않습니다.`,
    )
  }
  return notes
}
