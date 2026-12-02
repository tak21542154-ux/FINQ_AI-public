/**
 * 환경설정 「목표선 › 보유수량」(= 절반익절)이 **그 등록에 실린다**는 사실을
 * [등록] **전에** 한 줄로 말하는 자리. (2026-10-09 · 조각 `ᵈʳᵛ-ᵉⁿᵛʰˢⁿᵒᵗᵉ`)
 *
 * ★★§178 — 지어낸 문제가 아니다 · 수는 전부 소스로 셌다(추측 0건)★★
 * ⑴ ★이 값을 싣기 시작한 것은 어제다★ 조각 `ᵈʳᵛ-ᵉⁿᵛʰᵃˡᶠˢᵉˡˡ`(`e5fea321b`)이
 *   간편등록 세 경로에 `half_sell_pct: envSentHalfSellPct(env, takeProfit)` 를 넣었다 —
 *   그 전에는 세 경로가 이 칸을 0번 보내 백엔드 기본값 `None` 이 실렸다.
 * ⑵ ★그런데 ⟪실린다⟫ 고 말하는 자리는 아직 0곳이다 — 세 화면에 보유수량 칸이 0개다★
 *   `grep -n "보유수량" RegisterConfirmModal.tsx AIRecommendations.tsx ImageProposeModal.tsx`
 *   → 주석을 뺀 ★화면 글자 0건★. 전략 폼(`StrategyForm.tsx:1482`)은 셀렉트가 화면에
 *   서 있어 고객이 자기 눈으로 보는데, 간편등록 세 경로는 ⟪환경설정을 열어 보지 않은
 *   고객⟫ 이 자기 전략이 절반익절인지 전량 청산인지 ★등록 전에 읽을 자리가 0곳★ 이다.
 * ⑶ ★엔진은 ⟪보유의 절반⟫ 을 판다 — 적어 둔 %가 파는 비율이 아니다★
 *   `_execute_half_sell`(`scheduled_strategy_engine.py:3239`) ::
 *   `sell_qty = int(total / 2) if ac in _STOCK_LIKE else total / 2` ·
 *   docstring 「보유의 절반을 시장/지정가 매도. 나머지는 계속 보유」.
 *   ⟹ 이 줄은 ⟪절반⟫ 이라고 적는다. 「보유수량 25% 니 75% 가 나간다」 로 적으면
 *   화면이 엔진과 다른 말을 하는 셈이다(§178).
 * ⑷ ★어휘를 새로 만들지 않는다★ 「보유수량 N%(목표 도달 시 절반익절)」·「전량 청산」
 *   은 전략 폼이 이미 쓰는 말이다(`scheduledEntry.ts:429`·`:681`).
 *
 * ★막지 않는다★ 등록을 가로막는 줄 0개 · 보내는 값 0바이트 바뀜 — ⟪이미 실리는 값⟫
 * 을 글자로 적을 뿐이다.
 */
import { envHoldQtyPct, envSentHalfSellPct } from './envHalfSellEntry'
import type { EnvHalfSellSettings } from './envHalfSellEntry'
import { HALF_SELL_ENGINE_PCT } from './envHoldQtyFractionNote'

/**
 * ★적어 둔 비율이 지켜지지 않는 회에 그 사실을 적는 토막 (2026-10-13 · 조각 `ᵈʳᵛ-ʰˢᶠʳᵃᶜ` ㉠′)★
 *
 * ★왜 필요한가 — 같은 사실을 ⟪두 화면만⟫ 말하고 있었다(소스로 셌다 · 추측 0건)★
 * `envHoldQtyFractionNotes` 는 ⟪환경설정 모달⟫ 과 ⟪전략 폼⟫ 에만 배선돼 있다
 * (`EnvSettingsModal.tsx:236`·`StrategyForm.tsx:786`). 그런데 그 둘에는 보유수량
 * 셀렉트가 ★화면에 서 있고★, 셀렉트가 ★0개★ 인 간편등록 세 창
 * (`RegisterConfirmModal`·`AIRecommendations`·`ImageProposeModal`)은 아래 두 한 벌이
 * 적어 둔 값을 ⟪되읊기만⟫ 했다 — 「보유수량 25%(목표 도달 시 절반익절)」 이라고
 * 적으면서 ★그 25% 가 지켜지지 않는다는 말은 0글자★ 였다.
 *
 * ⟹ 「보유의 절반만 매도」 와 「보유수량 25%」 가 ★한 문장 안에서 서로 어긋나는데★
 * 어느 쪽이 참인지 고를 단서가 그 창에 없었다. 엔진은 `_execute_half_sell`
 * (`scheduled_strategy_engine.py:3239`) 의 `int(total / 2)` 라 ★언제나 절반★ 이다.
 *
 * ★수는 한 곳에서만 적는다★ `HALF_SELL_ENGINE_PCT` 를 `envHoldQtyFractionNote` 에서
 * 가져온다 — 백엔드 `total / 2` 와 갈라지면 그 파일의 시험이 먼저 빨개진다.
 *
 * ★문장은 ⟪구부리지 않는다⟫★ 그 두 화면의 글자에는 `**굵게**` 표식이 들어 있는데
 * (상자가 `splitBoldParts` 로 그린다) 간편등록 세 창의 이 줄은 ★평문 `<p>`★ 다
 * (`RegisterConfirmModal.tsx:357` 등) ⟹ 같은 문자열을 쓰면 고객이 `**` 를 읽는다.
 * 그래서 ⟪수⟫ 만 한 벌로 묶고 글자는 이 자리의 평문으로 둔다(시험이 둘을 맞댄다).
 *
 * ★적어 둔 대로 되는 회에는 0글자다★ 50% 는 엔진이 하는 그대로이므로 빈 문자열이고,
 * 그 회의 문장은 어제와 ★한 글자도 같다★(§178 · 시험이 사본으로 못박는다).
 */
function holdQtyAdviceTail(holdPct: number): string {
  const honored = 100 - HALF_SELL_ENGINE_PCT
  if (holdPct === honored) {
    // ★어제와 한 글자도 같은 꼬리★ — 적어 둔 대로 되는 회다.
    return '목표선에서 전량 청산하려면 환경설정 「목표선 › 보유수량」 을 100% 로 두세요.'
  }
  return (
    `적어 둔 ${holdPct}% 는 지켜지지 않습니다 — 이 칸은 절반익절을 켜고 끄는 값이라 `
    + `100% 미만의 어떤 값을 골라도 보유의 절반이 나갑니다. `
    + `적어 둔 대로 하려면 환경설정 「목표선 › 보유수량」 을 ${honored}%, `
    + '목표선에서 전량 청산하려면 100% 로 두세요.'
  )
}

/**
 * 간편등록 창이 [등록] 전에 세우는 절반익절 한 줄. 실리지 않는 회는 `null`(0픽셀).
 *
 * @param takeProfitPctSent 그 등록이 **실제로 싣는** 목표선 %. 화면에 찍는 수와
 *   같은 값을 넘겨야 한다 — 환경설정 원값으로 셈하면 ⟪등록된 선과 다른 선⟫ 을 적는다.
 *
 * ★⟪실리는 회⟫ 에만 선다★ 판정을 다시 적지 않고 `envSentHalfSellPct` 한 벌에 묻는다 —
 * 보유수량 100%(저장소 기본값)·빈칸·숫자아님·자동보유선은 `null` 이라 ★고치지 않은
 * 고객의 화면은 어제와 한 픽셀도 같다★. 목표선이 서버 범위를 벗어나 절반익절이
 * 조용히 빠지는 회도 `null` 이고 그때는 ⟪종전 동작(전량 청산)⟫ 이라 말하지 않는다 —
 * 세 화면은 목표선을 `clamp(…, 0.1, 100)` 로 다듬어 등록하므로 그 갈래가 실제로
 * 서는 회는 ★0건★ 이다(`RegisterConfirmModal.tsx:155` 등).
 */
export function envHalfSellRegisterNote(
  s: EnvHalfSellSettings,
  takeProfitPctSent: number,
): string | null {
  const sent = envSentHalfSellPct(s, takeProfitPctSent)
  if (sent == null) return null
  // 적어 둔 %는 ⟪켜짐/꺼짐⟫ 을 가르는 값이라 그대로 적고, 파는 비율은 엔진이 하는
  // 대로 ⟪절반⟫ 이라 적는다(⑶). 수는 화면이 찍는 목표선과 같은 값이다.
  const holdPct = envHoldQtyPct(s)
  return (
    `보유수량 ${holdPct}%(목표 도달 시 절반익절) — 목표선 +${sent}% 도달 시 `
    + `보유의 절반만 매도하고 나머지는 계속 보유합니다. `
    + holdQtyAdviceTail(holdPct)
  )
}

/**
 * ★같은 사실을 ⟪배치⟫ 에서 말하는 한 벌 (2026-10-12 · 조각 `ᵈʳᵛ-ᵉⁿᵛʰˢⁿᵒᵗᵉ` ㊁㉡)★
 *
 * ★왜 ⟪한 줄⟫ 인가 — N개 줄에 N번 적지 않는다★ 「AI 이미지 전략등록(배치)」 은
 * 종목마다 한 줄인 목록이고(`ImageProposeModal.tsx` 매칭 종목 목록 · 각 줄이
 * 「목표 +N% / 손절 -N%」 를 적는다) 목록은 `max-h-52 overflow-auto` 라 ★스크롤
 * 안에 있다★. 절반익절을 가르는 값은 ⟪환경설정 보유수량 하나⟫ 라 N개 줄의 문장이
 * 한 글자도 다르지 않다 ⟹ N번 적으면 같은 말이 스크롤 속에 N번 묻히고, 스크롤을
 * 안 내린 고객은 ★한 번도 못 읽는다★. 그래서 이 창이 ⟪배치 전체⟫ 에 걸리는 것을
 * 적는 꼴(「1회 투입 … · N개 종목 전부 같은 금액」·「이 배치 N개 전부에 같이
 * 적용됩니다」)과 ★같은 자리·같은 꼴★ 로 목록 밖에 한 줄을 둔다.
 *
 * ★트리거는 종목마다 다르다 — 그래서 수를 ⟪하나로⟫ 적지 않는다★ 이 창은 AI 가
 * 종목마다 제안한 목표선을 그대로 싣는다(`handleRegisterBatch` → `aiPickExitPlan`).
 * 한 줄로 모으면서 「목표선 +N%」 를 하나 골라 적으면 ★나머지 종목에 거짓★ 이 된다
 * ⟹ 수는 위 목록의 각 줄이 이미 적고 있으므로 그 자리를 가리킨다(§178).
 *
 * @param takeProfitPctsSent 그 배치가 종목마다 **실제로 싣는** 목표선 % 들.
 *   화면 목록이 찍는 수와 같은 값(= `aiPickExitPlan`)을 넘겨야 한다.
 */
export function envHalfSellBatchNote(
  s: EnvHalfSellSettings,
  takeProfitPctsSent: number[],
): string | null {
  const total = takeProfitPctsSent.length
  if (total === 0) return null
  // ⟪실리는 종목⟫ 만 센다 — 판정은 여기서 다시 적지 않고 `envSentHalfSellPct` 에 묻는다.
  const applied = takeProfitPctsSent.filter((tp) => envSentHalfSellPct(s, tp) != null).length
  if (applied === 0) return null
  const holdPct = envHoldQtyPct(s)
  // ★일부만 실리는 회를 ⟪전부⟫ 라고 적지 않는다★ 지금 서버 범위(목표선 3~10)로는
  // 그 갈래가 서는 회가 0건이지만, 범위가 넓어지는 날 조용히 거짓이 되지 않게 센다.
  const scope =
    applied === total
      ? `이 배치 ${total}개 종목 전부`
      : `이 배치 ${total}개 중 ${applied}개`
  const rest =
    applied === total
      ? ''
      : ` 나머지 ${total - applied}개는 목표선에서 전량 청산됩니다.`
  return (
    `보유수량 ${holdPct}%(목표 도달 시 절반익절) — ${scope}가 위 목록에 적힌 `
    + `각 종목의 목표선에 닿으면 보유의 절반만 매도하고 나머지는 계속 보유합니다.${rest} `
    + holdQtyAdviceTail(holdPct)
  )
}
