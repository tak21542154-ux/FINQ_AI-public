/**
 * paperAvgTradeRows — 모의투자 성과의 「평균 이익」·「평균 손실」 두 줄을 고른다.
 *
 * ★왜 있나(2026-09-27 · 조각 `ᵈʳᵛ-ᵃᵛᵍᵗʳᵈ`)★ 백엔드는 성과 응답에 `avg_win`·`avg_loss`
 * 를 **진작부터 싣는다**(`app/engine/paper_account.py:1644`). 폰은 그 둘을 금액으로
 * 그린다(`app/paper-performance.tsx:363`·`:368`). 그런데 PC 는 그 칸을 **타입에만**
 * 적어 두고(`api/backend.ts:4425`) 그리는 자리가 **0곳**이었다 — PC 성과 블록은
 * 손익비(`profit_factor`)만 찍는다. 「손익비 2.00」 은 비(ratio)일 뿐이어서 그것이
 * 평균 +2만원 / -1만원 인지 +200만원 / -100만원 인지 알 수 없다. 같은 응답을 받아
 * 폰은 말하고 PC 는 침묵하는 꼴이라, 한 고객이 두 기기에서 다른 사실을 본다.
 *
 * 판정을 화면에서 떼어 순수 함수로 둔다 — 형제(`equityCurveNotice`·`paperFillBasis`)와
 * 같은 꼴이고, 그래야 두 화면이 같은 사실을 다르게 말하지 않는다.
 *
 * ★새 어휘를 0글자 지었다★ 라벨 넷은 폰 `app/paper-performance.tsx` 의 **글자 그대로**
 * 이고, 시험이 그 파일을 직접 읽어 대조한다.
 *
 * ★모르는 것을 말하지 않는다(§178)★
 *  ⓐ 이긴 거래가 0건인 회에 백엔드는 `avg_win = 0.0` 을 준다(`paper_account.py:1589`
 *    — `if n_wins else 0.0`). 그것을 「평균 이익 0원」 으로 적으면 **평균을 지어낸**
 *    것이다. 0건인 회는 금액 대신 「이익 청산 없음」 이라고 적는다.
 *  ⓑ 구버전 서버가 그 칸을 안 주는 회(`undefined`)는 **줄 자체를 세우지 않는다** —
 *    0 으로 가정하면 그것이 단정이다.
 *  ⓒ `'12000'`·`NaN`·`Infinity`·`true`·`{}` 는 수가 아니다. 건수는 있는데 평균이
 *    수가 아닌 회에도 지어내지 않고 그 줄을 뺀다.
 *  ⓓ 부호를 만지지 않는다. `avg_loss` 는 **음수**로 온다(`loss_sum` 이 `realized < 0`
 *    만 더한다 — `paper_account.py:1229`). 절댓값으로 바꿔 적으면 손실이 이익처럼
 *    읽히고, 폰 표기와도 갈린다.
 */

/** 성과 응답 중 이 판정에 필요한 칸만. 화면·API 타입에 묶지 않는다. */
export type PaperAvgTradeInput = {
  wins?: number | null
  losses?: number | null
  avg_win?: number | null
  avg_loss?: number | null
}

export type PaperAvgTradeRow = {
  label: string
  /** 금액(정산 통화 그대로). `null` 이면 화면이 `—` 를 쓴다 — 0 으로 적지 않는다. */
  amount: number | null
  /** 곁말 — 「N건 평균」 또는 「이익 청산 없음」·「손실 청산 없음」 */
  sub: string
}

/* ── 라벨·곁말 (폰 `app/paper-performance.tsx` 글자 그대로) ───────────────── */
export const AVG_WIN_LABEL = '평균 이익'
export const AVG_LOSS_LABEL = '평균 손실'
export const NO_WIN_SUB = '이익 청산 없음'
export const NO_LOSS_SUB = '손실 청산 없음'

/** 수인 것만 수로 받는다 — 문자열·NaN·무한대·boolean 은 값이 없는 것으로 본다. */
function asNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

/** 건수는 0 이상 정수만 — 음수·소수는 셈이 아니다. */
function asCount(v: unknown): number | null {
  const n = asNumber(v)
  return n !== null && n >= 0 && Number.isInteger(n) ? n : null
}

function row(label: string, count: unknown, amount: unknown, noneSub: string): PaperAvgTradeRow | null {
  const n = asCount(count)
  if (n === null) return null          // 셀 수 없으면 말하지 않는다
  if (n === 0) return { label, amount: null, sub: noneSub }
  const a = asNumber(amount)
  if (a === null) return null          // 건수는 있는데 평균이 없으면 지어내지 않는다
  return { label, amount: a, sub: `${n.toLocaleString()}건 평균` }
}

/**
 * 성과 블록의 손익비 아래에 세울 줄들. 적을 것이 없으면 `null`.
 *
 * 순서는 폰과 같다 — 이익이 먼저고 손실이 다음이다.
 */
export function paperAvgTradeRows(
  perf: PaperAvgTradeInput | null | undefined,
): PaperAvgTradeRow[] | null {
  if (!perf) return null
  const rows = [
    row(AVG_WIN_LABEL, perf.wins, perf.avg_win, NO_WIN_SUB),
    row(AVG_LOSS_LABEL, perf.losses, perf.avg_loss, NO_LOSS_SUB),
  ].filter((r): r is PaperAvgTradeRow => r !== null)
  return rows.length ? rows : null
}
