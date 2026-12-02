/**
 * 환경설정 「총 매수금액 제한」 칸에 적은 금액이 **어디에서도 읽히지 않는다**는 사실을
 * [적용] 전에 말한다. (2026-10-08 · 조각 `ᵈʳᵛ-ᵉⁿᵛᵗᵒᵗᶜᵃᵖ`)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건)★
 *   · 저장소에 칸은 있다 — `useEnvSettingsStore.ts:23` ::
 *     `totalBuyLimit: string   // 총 매수금액 제한 (원, 빈값=무제한)` · 기본값 `''`.
 *   · 그런데 ★그 값을 읽는 자리가 저장소 밖에 0곳★ 이다. 저장소 이 레인 전체에서
 *     `totalBuyLimit`·`total_buy_limit` grep → **쓰는 자리(모달 입력칸) 1곳 + 선언 2줄**
 *     뿐이다(2026-10-08 · `.ts`·`.tsx`·`.py`·`.js`·`.json` 전부 · 측정용 scratch
 *     `_measure_envmodal.cjs` 제외). 즉 ::
 *       — 전략 등록 폼(`StrategyForm`) 0건 · 조건검색식 등록(`RegisterConfirmModal`) 0건 ·
 *         이미지 제안(`ImageProposeModal`) 0건 · AI 추천(`AIRecommendations`) 0건
 *       — 백엔드 0건 — `app/api/routes/settings.py` 의 설정 모델에 그 칸이 **아예 없다**
 *         (`recommendLimit` 은 있다) ⟹ 서버로 올라가지도 않는다.
 *       — 엔진 0건 — 매수 총액을 이 수와 맞대 보는 코드가 없다.
 *   · ★바로 아래 칸은 다르다 — 그래서 셈이 맞는다★ `perStockBuyLimit`(「종목당 매수금액
 *     제한」)은 같은 저장소의 이웃 칸인데 읽는 자리가 **일곱 화면**이다
 *     (`StrategyForm.tsx:212` · `RegisterConfirmModal.tsx:173` · `ImageProposeModal.tsx:296` ·
 *     `AIRecommendations.tsx:230` · `StrategyPanel.tsx:519` · `ScheduledStrategyPanel.tsx:581` …)
 *     — 「1회 투입 사이즈」로 실제로 실린다(`dcaCapPrefillApplies` 가 참인 **원화 계좌**에서).
 *
 * ★고객이 겪는 일★ 이 칸은 ⟪매수 총액의 상한⟫ 처럼 생겼고 placeholder 가 「0 (무제한)」
 * 이라 ⟪0 이 아닌 수를 적으면 제한이 걸린다⟫ 고 읽힌다. 그런데 500만원을 적어 두어도
 * 매수 총액은 그 수와 무관하게 쌓인다 — 그 사실을 적는 자리가 **0곳**이었다. 돈이
 * 나가는 칸에서 ⟪걸어 둔 줄 알았던 한도⟫ 가 없는 것은 침묵으로 둘 일이 아니다(§178).
 *
 * ★한도를 여기서 만들지 않는다(§178)★ 이 조각은 ⟪무엇이 실리는가⟫ 만 말한다. 총액
 * 한도를 실제로 걸려면 이미 등록된 전략들의 투입액 합을 서버에서 세야 하고(백엔드 컬럼·
 * 엔진 판정) 그것은 ⟪돈이 나가는 자리⟫ 다 — 이 레인이 혼자 정할 몫이 아니다. 지금은
 * 말하는 쪽이 맞다. (칸을 지우는 것도 고객이 적어 둔 값을 버리는 일이라 사람의 판단이다.)
 *
 * ★모르면·안 걸었으면 침묵한다★ 빈칸·`0`(둘 다 「무제한」 이라 거짓 기대가 없다)·
 * 숫자로 안 읽히는 값에는 **0픽셀**이다 — 저장소 기본이 `''` 이므로 ⟪아무것도 안 고친
 * 고객의 화면은 한 글자도 안 바뀐다⟫.
 */

export interface EnvTotalBuyLimitSettings {
  /** 환경설정 「총 매수금액 제한 … 원」 입력칸(문자열). */
  totalBuyLimit?: number | string | null | undefined
  /** 이웃 칸 「종목당 매수금액 제한」 — 이미 걸어 두었으면 두 번째 줄을 적지 않는다. */
  perStockBuyLimit?: number | string | null | undefined
}

/**
 * 「총 매수금액 제한」에 **제한으로 읽히는 수**가 적혀 있는가.
 *
 * 빈칸과 `0` 은 둘 다 「무제한」 이다(입력칸 placeholder 가 `0 (무제한)`) — 거짓 기대가
 * 생기지 않으므로 말하지 않는다. 숫자로 안 읽히는 값도 ⟪한도를 걸었다⟫ 고 볼 수 없다.
 */
function hasCapTyped(raw: number | string | null | undefined): boolean {
  if (raw === undefined || raw === null) return false
  if (String(raw).trim() === '') return false
  const n = Number(raw)
  return Number.isFinite(n) && n !== 0
}

/** 적은 금액을 고객이 읽는 꼴로(`5,000,000`). */
function won(raw: number | string): string {
  return Number(raw).toLocaleString()
}

/**
 * [적용] 을 누르기 전에 할 말. 한도를 안 걸었으면 **빈 배열**이다(0픽셀).
 *
 * ★[적용]을 막지 않는다★ 서버가 거절하는 값이 아니다(서버로 가지도 않는다) — 막으면
 * ⟪될 일을 못 하게⟫ 된다. 이 줄들은 「회」·「목표선」 안내와 **같은 상자**에서 말만 한다.
 */
export function envTotalBuyLimitNotes(s: EnvTotalBuyLimitSettings): string[] {
  if (!hasCapTyped(s.totalBuyLimit)) return []
  const notes: string[] = [
    `**총 매수금액 제한** 에 **${won(s.totalBuyLimit as number | string)}원** 이 적혀 있지만 이 값을 읽는 화면·엔진이 **0곳** 입니다 — 전략 등록·조건검색식 등록·이미지 제안·AI 추천 어디에서도 이 수로 **매수 총액이 막히지 않습니다**.`,
  ]
  // 이웃 칸을 이미 걸어 두었으면 다시 권하지 않는다 — 고객이 아는 사실이다.
  if (!hasCapTyped(s.perStockBuyLimit)) {
    notes.push(
      `종목 단위로 금액을 제한하려면 바로 아래 **종목당 매수금액 제한** 칸을 쓰세요 — 그 값은 **원화 계좌**에서 「1회 투입 사이즈」로 실제로 실립니다.`,
    )
  }
  return notes
}
