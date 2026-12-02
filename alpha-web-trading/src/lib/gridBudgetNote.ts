/**
 * gridBudgetNote — 웹 「서브 전략」 › ⟪그리드⟫ 가 ★격자를 다 채우면 얼마가 나가는가★ 를
 * 적고, 그 수를 ⟪같은 창 위쪽의 ‹투자금›⟫ 과 견주는 한 벌 (순수 · 2026-10-16).
 *
 * ★왜 있나 — 근거는 전부 소스다(추측 0건 · 2026-10-16 에 셌다)★
 *  ⑴ ★같은 창이 ⟪투자금⟫ 이라는 말을 ★두 수⟫ 에 쓰고 있었다★
 *    `SubStrategy.tsx` 는 종목 바로 아래에 ‹투자금›(`editing.invest_amount` · 기본
 *    1,000,000원)을 받고, 그리드 탭에서는 ‹격자 수›(기본 10) × ‹격자당 매수금액›
 *    (기본 100,000원)을 ★따로★ 받는다. 기본값에서는 둘이 우연히 같지만(1,000,000원),
 *    ‹격자당 매수금액› 을 한 칸(`step=10000`) 올리기만 해도 ⟪격자를 다 채울 때 나가는
 *    돈⟫ 이 ‹투자금⟫ 을 넘는다 — 그런데 ★그 사실을 적는 자리가 0곳★ 이었다.
 *  ⑵ ★그 총액을 적던 줄은 ⟪가격 띠를 넣지 않은 고객에게는 0픽셀⟫ 이었다★
 *    종전 미리보기 상자는 `grid_upper && grid_lower && grid_count` 일 때만 그려졌다.
 *    ‹상단 가격›·‹하단 가격› 의 기본값은 ★둘 다 0★ 이라, 가격 띠를 아직 안 넣은
 *    고객에게는 그 상자가 서지 않았다 — 총액은 ★가격 띠와 무관한 수⟫ 인데도
 *    같이 숨었다.
 *
 * ★모르면 한 글자도 안 적는다(§178)★ 두 수 가운데 하나라도 ⟪양의 유한수⟫ 가 아니면
 *  총액을 짓지 않는다(`total = null` · 글자 `''`). ‹투자금⟫ 을 모르는 회에는
 *  ★견주지 않는다★(`exceeds = null`) — 모르는 값을 0 으로 보고 「넘습니다」 라고
 *  단정하지 않는다.
 *
 * ★엔진이 무엇을 하는지 말하지 않는다(§178)★ 이 창의 ‹투자금⟫ 을 ⟪무엇이 지키는가⟫ 는
 *  이 회차가 ★재지 않았다★. 그래서 이 글자는 ⟪이 창이 적은 두 값으로 센 것⟫ 이라는
 *  사실만 말하고, 「엔진이 막는다」·「엔진이 안 막는다」 는 ★어느 쪽도 적지 않는다★.
 *
 * ★막지 않는다★ 이 한 벌에 저장을 잠그는 값이 0개다 — 판정은 사람이 한다.
 *  (형제 `limitPriceField`·`cryptoOrderbook` 과 같은 규율 : 판정과 글자를 같은 곳에서
 *   내고, 화면은 문장을 제가 짓지 않는다.)
 *
 * ★추가(2026-10-24) — ⟪예수금⟫ 과도 견준다★ (BACKLOG.md `ᵈʳᵛ-ʷᵉᵉᵍʳᵈᵇᵍᵗ` ㊂가 남긴
 *  leftover: 「웹은 예수금과는 아직 0회 견준다」)
 *  PC·폰은 `strategyDepositNote`·`strategyCashNote` 가족으로 ⟪이 계좌에 그 돈이
 *  있는가⟫ 를 말하는데, 웹의 그리드 탭은 ‹투자금›(고객이 적은 목표)과만 견주고
 *  ★실제 계좌 예수금⟫ 과는 0회 견줬다 — `overNote` 가 0픽셀이어도(‹투자금› 안에
 *  들어와도) 그 계좌에 정말 그 돈이 있는지는 모른다.
 *  ★이 한 벌은 여전히 ⟪새 조회 0회⟫ 다★ `deposit` 은 호출부(`SubStrategy.tsx`)가
 *  이미 쥔 값을 그대로 넘긴다(`Portfolio.tsx` 와 같은 읽기전용 `/balance` 호출) —
 *  이 파일이 서버를 두드리지 않는다는 계약은 그대로다.
 *  ★모르면 역시 침묵한다★ `deposit` 이 ⟪양의 유한수⟫ 가 아니면(아직 못 받았다·
 *  브릿지가 안 떠 있다·값이 없다) `depositExceeds = null` · `depositNote = ''` 다 —
 *  0 으로 보고 「모자랍니다」 라고 단정하지 않는다. ‹투자금› 쪽(`exceeds`/`overNote`)과
 *  ★완전히 독립★ 이다 — 한쪽을 모른다고 아는 쪽까지 침묵하지 않는다.
 */

/** 이 창이 쓰는 돈 단위. 글자를 두 벌로 두지 않으려고 내보낸다. */
export const GRID_BUDGET_UNIT = '원'

/** ⟪양의 유한수⟫ 만 값으로 인정한다. 그 밖(문자열·NaN·0·음수)은 ⟪모른다⟫ 다. */
function positive(raw: unknown): number | null {
  const n = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(n) || n <= 0) return null
  return n
}

function won(n: number): string {
  return `${Math.round(n).toLocaleString('ko-KR')}${GRID_BUDGET_UNIT}`
}

export interface GridBudgetInput {
  /** 창 위쪽 ‹투자금› 칸(`editing.invest_amount`). */
  investAmount?: unknown
  /** ‹격자 수› 칸(`config.grid_count`). */
  gridCount?: unknown
  /** ‹격자당 매수금액› 칸(`config.grid_per_amount`). */
  gridPerAmount?: unknown
  /**
   * 이 계좌의 ⟪예수금⟫ — 호출부가 이미 쥔 값을 그대로 넘긴다(`Portfolio.tsx` 와
   * 같은 읽기전용 `/balance` 응답의 `deposit`). 아직 못 받았으면 생략하거나 `null`.
   */
  deposit?: unknown
}

export interface GridBudgetView {
  /** 격자를 다 채웠을 때 나가는 돈. 셀 수 없으면 `null`. */
  total: number | null
  /** 그 돈을 적는 한 줄. 셀 수 없으면 `''`(0픽셀). */
  totalText: string
  /** ‹투자금› 을 넘는가. 둘 다 아는 회에만 `true`/`false` · 모르면 `null`. */
  exceeds: boolean | null
  /** 넘는 회에만 서는 한 줄. 그 밖에는 `''`(없는 경고를 띄우지 않는다). */
  overNote: string
  /** ⟪예수금⟫ 을 넘는가. 둘 다 아는 회에만 `true`/`false` · 모르면 `null`. */
  depositExceeds: boolean | null
  /** 예수금을 넘는 회에만 서는 한 줄. 그 밖에는 `''`. */
  depositNote: string
}

const EMPTY: GridBudgetView = {
  total: null,
  totalText: '',
  exceeds: null,
  overNote: '',
  depositExceeds: null,
  depositNote: '',
}

/**
 * ⟪격자를 다 채우면 얼마인가⟫ 와 ⟪그것이 ‹투자금› 을 넘는가⟫.
 *
 * ★총액은 가격 띠와 무관하다★ ‹상단 가격›·‹하단 가격› 은 이 셈에 0번 들어간다 —
 *  그래서 가격 띠를 아직 안 넣은 회에도 이 줄은 선다.
 */
export function gridBudgetView(input: GridBudgetInput): GridBudgetView {
  const count = positive(input.gridCount)
  const per = positive(input.gridPerAmount)
  if (count === null || per === null) return EMPTY

  const total = per * count
  const totalText =
    `격자를 다 채우면 ${won(total)}이 들어갑니다 ` +
    `(격자당 ${won(per)} × ${Math.round(count).toLocaleString('ko-KR')}개).`

  // ‹투자금›(고객이 적은 목표)과 견준다 — 예수금 쪽과 완전히 독립이다.
  let exceeds: boolean | null = null
  let overNote = ''
  const invest = positive(input.investAmount)
  if (invest !== null && total > invest) {
    exceeds = true
    overNote =
      `위 ‹투자금› ${won(invest)}보다 ${won(total - invest)} 많습니다 — ` +
      '이 창이 적은 두 값으로 센 것입니다. ' +
      '‹격자당 매수금액› 이나 ‹격자 수› 를 줄이면 ‹투자금› 안에 들어옵니다.'
  } else if (invest !== null) {
    exceeds = false
  }

  // 실제 계좌 ⟪예수금⟫ 과 견준다 — ‹투자금› 을 몰라도(또는 넘지 않아도) 이 돈은
  // 그 계좌에 정말 없을 수 있다. 모르면(아직 못 받았다·브릿지가 안 떠 있다) 침묵한다.
  let depositExceeds: boolean | null = null
  let depositNote = ''
  const deposit = positive(input.deposit)
  if (deposit !== null && total > deposit) {
    depositExceeds = true
    depositNote =
      `이 계좌 예수금 ${won(deposit)}보다 ${won(total - deposit)} 많습니다 — ` +
      '그 사이 입금·매도가 없으면 격자를 다 채우기 전에 일부 주문이 들어가지 ' +
      '않을 수 있습니다. 입금하거나 ‹격자당 매수금액›·‹격자 수› 를 줄여주세요.'
  } else if (deposit !== null) {
    depositExceeds = false
  }

  return { total, totalText, exceeds, overNote, depositExceeds, depositNote }
}
