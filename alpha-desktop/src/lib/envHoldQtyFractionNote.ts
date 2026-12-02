/**
 * 「목표선 › 보유수량」의 네 값 중 **둘(25%·75%)은 엔진이 지키지 않는다** — 어느 값을
 * 골라도 목표선에서 나가는 것은 ⟪보유의 절반⟫ 이고, 그 사실을 적는 자리가 **0곳**이었다.
 * (2026-10-09 · 조각 `ᵈʳᵛ-ʰˢᶠʳᵃᶜ` ㉠)
 *
 * ★★§178 — 근거는 전부 소스다(추측 0건 · 이 회차가 다시 셌다)★★
 * ⑴ ★고객이 고르는 값은 넷이다★ `EnvSettingsModal.tsx:373`·`StrategyForm.tsx:1482` ::
 *   `['100','75','50','25']` · 라벨은 「보유수량」(= ⟪남길⟫ 비율로 읽힌다) ·
 *   `title="보유수량 (100 미만이면 절반익절)"`.
 * ⑵ ★그 값이 서버로 가는 자리는 ⟪켜짐/꺼짐⟫ 하나뿐이다★ 폼은
 *   `holdQtyNum < 100 ? Number(target) : null` 로 ★목표선 값★ 을 `half_sell_pct` 에
 *   싣는다(`StrategyForm.tsx:649`) — ⟪25 냐 75 냐⟫ 는 **한 바이트도 안 간다**.
 *   백엔드 전수에서 `hold_qty`·`half_sell_qty` 를 세면 전략 쪽 히트 **0건**이다
 *   (히트는 증권사 ⟪잔고 응답⟫ 칸 `daishin_broker.py:79` 과 엔진 내부 플래그
 *   `_half_sell_qty_zero` 뿐이다).
 * ⑶ ★엔진은 언제나 절반을 판다★ `_execute_half_sell`
 *   (`scheduled_strategy_engine.py:3239`) :: docstring 「보유의 절반을 시장/지정가
 *   매도. 나머지는 계속 보유」 ·
 *   `sell_qty = int(total / 2) if ac in _STOCK_LIKE else total / 2`
 *   ⟹ **50% 를 고른 고객만 적어 둔 대로 되고, 25%·75% 는 안 된다.**
 * ⑷ ★그 사실이 적힌 자리가 0곳이었다★ 환경설정 모달·전략 폼에서 ⟪파는 수량이 적어 둔
 *   %와 다르다⟫ 를 말하는 화면 글자 **0건** — `title` 의 「절반익절」 은 ⟪기능 이름⟫ 이고
 *   기존 안내 두 줄(`scheduledEntry.ts:429`·`:681`)도 「목표 도달 시 절반익절」 까지만 적는다.
 *
 * ★고객이 겪던 일★ 「보유수량 25%」(= 75% 를 팔겠다는 뜻으로 읽힌다)로 둔 고객의 전략이
 * 목표선에서 ★절반만★ 팔리고, 「75%」(= 25% 만 팔겠다)로 둔 고객도 ★절반★ 이 팔렸다 —
 * 둘 다 적어 둔 것과 다른 수량이 나가는데 화면은 그 말을 0글자로 두었다.
 *
 * ★엔진을 여기서 고치지 않는다(§178 · 회차 지침)★ `_execute_half_sell` 의 `total / 2` 를
 * 고치는 일은 ⟪실계좌에서 나가는 수량⟫ 이 바뀌는 일이고, 선택지를 둘(100·50)로 줄이는
 * 쪽이 맞을 수도 있어 ★제품 결정이 먼저★ 다 — 사람이 정할 몫이다. 이 한 벌은 말만 한다.
 *
 * ★맞는 값에는 침묵한다★ **50%** 는 엔진이 하는 그대로라 **0픽셀**이고, 100%(저장소
 * 기본값)·빈칸·숫자아님·자동보유선도 절반익절 자체가 실리지 않아 **0픽셀**이다 ⟹
 * ⟪보유수량을 25·75 로 고른 고객⟫ 밖에는 어제와 한 픽셀도 같다.
 */
import { envHoldQtyPct, envSentHalfSellPct } from './envHalfSellEntry'
import type { EnvHalfSellSettings } from './envHalfSellEntry'

/**
 * 엔진이 목표선에서 실제로 파는 비율(%) — `_execute_half_sell` 의 `total / 2` 다.
 * 이 수가 백엔드와 갈라지면 아래 문장이 거짓말이 되므로 **한 곳에서만** 적는다.
 */
export const HALF_SELL_ENGINE_PCT = 50

/**
 * [적용]·[등록] 전에 할 말. 적어 둔 비율과 엔진이 파는 비율이 **같으면 빈 배열**이다.
 *
 * @param takeProfitPctSent 그 설정이 **실제로 싣는** 목표선 %. 절반익절이 실리지 않는
 *   회(목표선이 비었거나 서버 범위 밖)에는 ⟪절반이 나간다⟫ 가 거짓이 되므로
 *   판정을 다시 적지 않고 `envSentHalfSellPct` 한 벌에 묻는다.
 *
 * ★막지 않는다★ 서버가 거절하는 값이 아니다 — 25%·75% 도 그대로 등록된다(절반익절이
 * 켜진 전략으로 실린다). 가로막으면 ⟪될 일을 못 하게⟫ 된다.
 */
export function envHoldQtyFractionNotes(
  s: EnvHalfSellSettings,
  takeProfitPctSent: number,
): string[] {
  if (envSentHalfSellPct(s, takeProfitPctSent) == null) return []
  const holdPct = envHoldQtyPct(s)
  // 적어 둔 비율이 엔진이 파는 비율과 같으면 할 말이 0줄이다(50%).
  if (holdPct === 100 - HALF_SELL_ENGINE_PCT) return []
  return [
    `**보유수량 ${holdPct}%**(목표 도달 시 절반익절)로 두었지만 엔진이 목표선에서 파는 수량은 언제나 **보유의 절반**입니다 — 이 칸은 절반익절을 **켜고 끄는 값**이라 **25%·50%·75% 중 무엇을 골라도 같은 수량**이 나갑니다. 적어 둔 대로 하려면 **${100 - HALF_SELL_ENGINE_PCT}%**, 목표선에서 **전량 청산**하려면 **100%** 로 두세요.`,
  ]
}
