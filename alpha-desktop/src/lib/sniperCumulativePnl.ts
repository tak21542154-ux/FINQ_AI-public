/**
 * WILD_SNIPER 「누적 PnL」칸이 **무엇을 그려야 하는가** — 규칙 한 곳.
 *
 * 왜 필요한가(2026-09-16 실측, BACKLOG ᵃ⁴-②′ᶜ′):
 *   봇의 집계 `snapshot.stats.pnl_total` 은 백엔드 **프로세스 메모리**에만 산다.
 *   올라가는 자리는 자정 리셋 하나(`wild_sniper.py:551`)이고, 서버가 재시작되면
 *   **0 으로 돌아간다**(`SniperStats` 주석은 「누적은 파일에 영속」이라 적어 두었지만
 *   그 파일에 적는 코드가 0곳이다 — 2026-09-16 소스로 셌다).
 *   그런데 이 칸은 `stats?.pnl_total ?? 0` 을 그대로 「누적 PnL +0.00」이라 적었다.
 *   ★고객은 실자금으로 낸 손익을 «본전» 으로 읽는다.★
 *
 *   진실원본은 이미 DB 에 있다 — 청산 거래는 한 건도 빠짐없이 `sniper_bot_trades`
 *   에 남고(`_persist_trade`), `GET /api/sniper/{id}/trades` 가 그 합을
 *   `pnl_total`(+ `pnl_total_measured`)로 함께 보낸다.
 *
 * ★지어내지 않는다(§178)★ 서버가 합을 «못 쟀다» 고 하면(옛 백엔드라 칸이 없거나,
 *   손익 칸이 숫자가 아닌 거래가 섞였거나) 그 값을 쓰지 않는다. 그때 남는 것은
 *   봇이 이번 가동 동안 센 값뿐이므로, **「이번 가동」이라고 적어서** 내놓는다 —
 *   누적인 척하지 않는다. 둘 다 없으면 `null` 이고 화면은 그 칸을 그리지 않는다.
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
 * @param recorded        `/trades` 응답의 `pnl_total`
 * @param recordedMeasured `/trades` 응답의 `pnl_total_measured`
 * @param sessionTotal    `snapshot.stats.pnl_total`(이번 가동분)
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
 * 「누적 PnL」타일이 적을 **값·밑줄·색**. 폰(`alpha-mobile/src/lib/sniperCumulativePnl.ts`)과
 * **같은 한 벌**이다.
 *
 * 왜 필요한가(2026-09-19 소스로 셌다 · BACKLOG ˢⁿᵖ-e¹ᵃ¹):
 *   PC 는 못 잰 회에 `{cumPnl && …}` 로 **타일을 통째로 숨겼다.** 폰은 같은 회에
 *   자리를 지키고 «—» 를 적는다 — 고객이 같은 계좌를 PC 에서 보면 칸이 셋,
 *   폰에서 보면 넷이다. 게다가 숨기면 **왜** 없는지를 고객이 알 길이 없다.
 *   「승률」 타일(`sniperWinRateTile`)이 이미 「자리는 지키고 사유를 적는다」로
 *   정한 결이라, 이 타일도 같은 말을 하게 한다.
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
