/**
 * SNIPER 「누적」 KPI 칸이 **무엇을 그려야 하는가** — 폰 쪽 규칙 한 곳.
 *
 * 판정은 PC(`alpha-desktop/src/lib/sniperCumulativePnl.ts`)와 **같은 한 벌**이다.
 * 두 앱은 소스를 공유하지 않아 파일이 둘이지만, 규칙이 갈리면 같은 계좌를 PC 와
 * 폰에서 열었을 때 「누적」이 서로 다른 값을 적는다.
 *
 * 왜 필요한가(2026-09-19 소스로 셌다 · BACKLOG ˢⁿᵖ-e¹ᵃ):
 *   폰 KPI 는 `stats?.pnl_total ?? 0` 을 그대로 「누적 +0.00」이라 적었다.
 *   그 값은 백엔드 **프로세스 메모리**에만 살아서 서버가 재시작되면 0 으로 돌아가고,
 *   올라가는 자리가 `_close_position` 하나뿐인데 v9 LEGAL 봇은 주문을 내지 않으므로
 *   **구조적으로 늘 0** 이다. ★고객은 그 0 을 «지금까지 본전» 으로 읽는다★(§178)
 *
 *   진실원본은 DB 에 있다 — 청산 거래는 `sniper_bot_trades` 에 남고
 *   `GET /api/sniper/{id}/trades` 가 그 합을 `pnl_total`(+ `pnl_total_measured`)로
 *   함께 보낸다. 백엔드는 **빈 장부를 «잰 0»이라 하지 않는다**(`ledger_pnl_total`).
 *
 * ★지어내지 않는다(§178)★ 서버가 합을 «못 쟀다» 고 하면 그 값을 쓰지 않는다.
 *   그때 남는 것은 봇이 이번 가동 동안 센 값뿐이므로 **「이번 가동」이라고 적어서**
 *   내놓는다 — 누적인 척하지 않는다. 둘 다 없으면 `null` 이다.
 */

export type SniperPnlSource = 'recorded' | 'session'

export interface SniperCumulativePnl {
  value: number
  /** `recorded` = DB 에 적힌 청산 거래의 합(재시작을 넘어 산다). `session` = 이번 가동분. */
  source: SniperPnlSource
}

function finite(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

/**
 * @param recorded         `/trades` 응답의 `pnl_total`
 * @param recordedMeasured `/trades` 응답의 `pnl_total_measured`
 * @param sessionTotal     `snapshot.stats.pnl_total`(이번 가동분)
 * @returns 그릴 값과 출처. **그릴 것이 없으면 `null`** — 0 으로 채우지 않는다.
 */
export function sniperCumulativePnl(
  recorded: unknown,
  recordedMeasured: unknown,
  sessionTotal: unknown,
): SniperCumulativePnl | null {
  if (recordedMeasured === true) {
    const v = finite(recorded)
    if (v !== null) return { value: v, source: 'recorded' }
  }
  const s = finite(sessionTotal)
  if (s !== null) return { value: s, source: 'session' }
  return null
}

/** 값 아래에 적을 한 줄. 견적 통화가 있으면 함께 적는다. */
export function sniperCumulativePnlSub(
  pnl: SniperCumulativePnl,
  quote: string | null | undefined,
): string {
  const q = quote && quote.trim() ? quote.trim() : null
  // ★이번 가동분을 「누적」인 척하지 않는다★
  if (pnl.source === 'session') return q ? `${q} · 이번 가동` : '이번 가동'
  return q ?? '전체 청산분'
}

export type SniperPnlTone = 'profit' | 'loss' | null

export interface SniperCumulativePnlTile {
  value: string
  sub: string
  /** 색을 칠할지 — ★못 잰 칸은 초록도 빨강도 아니다★ */
  tone: SniperPnlTone
}

/**
 * 폰 KPI 는 2×2 격자라 **타일을 빼면 칸이 어긋난다.** PC 는 못 잰 회에 타일 자체를
 * 안 그리지만(`{cumPnl && …}`), 폰은 「승률」 타일과 **같은 방식**으로 자리를 지키고
 * 값만 «—» 로 적는다 — 사유는 밑줄에 적는다(`sniperWinRateTile` 과 한 결).
 */
export function sniperCumulativePnlTile(
  pnl: SniperCumulativePnl | null,
  quote: string | null | undefined,
): SniperCumulativePnlTile {
  // 여기 닿는 회는 «장부도 못 쟀고 봇 스냅샷에 그 칸도 없다» 는 뜻이다 —
  // 「청산 0건」 이라고 단정하지 않는다(`sniperWinRateTile` 과 같은 말).
  if (!pnl) return { value: '—', sub: '못 읽음', tone: null }
  return {
    value: `${pnl.value >= 0 ? '+' : ''}${pnl.value.toFixed(2)}`,
    sub: sniperCumulativePnlSub(pnl, quote),
    tone: pnl.value >= 0 ? 'profit' : 'loss',
  }
}
