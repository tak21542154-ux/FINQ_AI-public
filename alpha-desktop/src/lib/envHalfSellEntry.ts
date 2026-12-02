/**
 * 환경설정 「목표선 › 보유수량」(= 절반익절) — 등록 네 경로가 **같은 한 벌**로 읽는 자리.
 * (2026-10-09 · 조각 `ᵈʳᵛ-ᵉⁿᵛʰᵃˡᶠˢᵉˡˡ`)
 *
 * ★★§178 — 지어낸 문제가 아니다 · 수는 전부 소스로 셌다(추측 0건)★★
 * ⑴ ★환경설정에 그 칸이 ⟪있다⟫ · 네 갈래를 고르게 한다★
 *   `EnvSettingsModal.tsx:360` 「목표선」 행 오른쪽 `select` ::
 *   `['100','75','50','25']` · `title="보유수량 (100 미만이면 절반익절)"` ·
 *   저장은 `useEnvSettingsStore.settings.holdQty`(기본값 `'100'`).
 * ⑵ ★전략 폼은 그 값을 싣는다★ `StrategyForm.tsx:641` ::
 *   `holdQtyNum < 100 ? Number(target) : null` → `:978`
 *   `half_sell_pct: halfSellPct != null && halfSellPct >= 0.1 ? halfSellPct : null`.
 * ⑶ ★그런데 ⟪나머지 세 경로⟫ 는 그 칸을 ★한 번도 보내지 않았다★ — 전수로 셌다
 *   `grep -n "half_sell" RegisterConfirmModal.tsx AIRecommendations.tsx ImageProposeModal.tsx`
 *   → ★0건★. 세 경로는 같은 환경설정에서 목표선·손절선·분할·차수·배수·반복까지
 *   ★열 칸★ 을 읽어 싣는데 이 한 칸만 떨어졌다.
 * ⑷ ★떨어지면 백엔드 기본값이 ⟪전량 청산⟫ 이다★
 *   `half_sell_pct: Optional[float] = Field(default=None, …)`
 *   (`api/routes/scheduled_strategy.py:126`) · 엔진은
 *   `if strategy.half_sell_pct and not strategy.half_sold and …`
 *   (`engine/scheduled_strategy_engine.py:4823`) 라 `None` 이면 절반매도 판정을
 *   ★아예 하지 않고★ 목표선에서 전량이 나간다.
 *   ⟹ 「보유수량 50%」 를 적어 둔 고객이 조건검색 간편등록·AI포착 간편등록·
 *   AI 이미지 전략등록(배치)으로 올린 전략은 ★목표가에 전량이 팔렸다★ —
 *   절반을 남겨 보유선으로 끌고 가려던 그 설정이 세 경로에서 0건이었다.
 *
 * ★새 어휘·새 식 0개★ 범위는 전략 폼이 쓰는 `FORM_SERVER_RANGES.halfSell`
 * 한 곳에서만 읽고(백엔드 `ge=0.1, le=100` 의 사본), 트리거가 ⟪목표선 값⟫ 이라는
 * 규약도 폼 그대로다.
 *
 * ★어제와 같은 값이 실린다(§178)★ 저장소 기본값은 `'100'` 이고 그 회에는 `null` 을
 * 돌려준다 — `half_sell_pct` 는 ⟪원래도 안 실리던 칸⟫ 이라 보유수량을 고치지 않은
 * 고객의 요청 본문은 ★한 바이트도★ 안 바뀐다. 옛 localStorage(`alpha-env-settings-v1`)
 * 에 이 키가 없어 `undefined` 로 읽히는 회도 같다.
 */
import { FORM_SERVER_RANGES } from './scheduledEntry'

export interface EnvHalfSellSettings {
  /** 환경설정 「보유수량」 — 저장값은 `'100'|'75'|'50'|'25'` 문자열이다. */
  holdQty?: number | string | null | undefined
  /**
   * 환경설정 「보유선」. 지금 저장소 타입은 `'목표가보유선'|'손절선사용'` 둘뿐이라
   * 이 칸으로 절반매도가 꺼지는 회는 ★0건★ 이다 — 그래도 전략 폼과 ⟪같은 규약⟫
   * 으로 둔다(폼은 `'자동보유선'` 이면 백엔드 자동보유선이 절반매도를 대신하므로
   * 싣지 않는다). 나중에 환경설정에 그 갈래가 생겨도 두 경로가 갈라지지 않는다.
   */
  holdLineMode?: string | null | undefined
}

/**
 * 환경설정에 적힌 보유수량(%). 빈칸·숫자아님·없음은 ★100(전량)★ 으로 읽는다 —
 * 전략 폼의 `Number(holdQty) || 100`(`StrategyForm.tsx:641`)과 같은 식이다.
 */
export function envHoldQtyPct(s: EnvHalfSellSettings): number {
  return Number(s.holdQty) || 100
}

/** 절반익절을 쓰는 설정인가 — 폼의 `holdQtyNum < 100` 과 같은 판정이다. */
export function envHalfSellApplies(s: EnvHalfSellSettings): boolean {
  if (s.holdLineMode === '자동보유선') return false
  const pct = envHoldQtyPct(s)
  return Number.isFinite(pct) && pct > 0 && pct < 100
}

/**
 * 등록이 싣는 `half_sell_pct`.
 *
 * ★트리거는 ⟪그 등록이 실제로 싣는 목표선⟫ 이다★ 환경설정의 원값이 아니라 부르는
 * 쪽이 이미 범위에 넣어 둔 수를 받는다 — 세 경로는 `clamp(…, 0.1, 100)` 로 다듬고,
 * 이미지 배치는 AI 가 제안한 목표선(`s.take_profit_pct`)을 쓰는 회가 있다. 화면이
 * 등록하는 목표선과 ★다른 선★ 에서 절반이 나가면 거짓이 된다.
 *
 * ★서버가 거절할 값을 만들지 않는다★ 백엔드는 `ge=0.1, le=100` 이라 그 밖이면
 * ⟪절반익절을 조용히 뺀다⟫ — 전량 청산으로 등록되는 것이고 그것이 종전 동작이다.
 * 깎아서 싣지 않는다(화면과 다른 전략이 등록된다 · §178).
 */
export function envSentHalfSellPct(
  s: EnvHalfSellSettings,
  takeProfitPctSent: number,
): number | null {
  if (!envHalfSellApplies(s)) return null
  const { minPct, maxPct } = FORM_SERVER_RANGES.halfSell
  if (!Number.isFinite(takeProfitPctSent)) return null
  if (takeProfitPctSent < minPct || takeProfitPctSent > maxPct) return null
  return takeProfitPctSent
}
