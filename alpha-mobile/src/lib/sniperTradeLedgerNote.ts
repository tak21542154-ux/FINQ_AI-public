/**
 * WILD_SNIPER 「최근 거래」 칸이 **비었을 때 무엇이라고 말해야 하는가** — 규칙 한 곳.
 *
 * 왜 필요한가(2026-09-19 · 백엔드 소스로 셌다 · 추측 0건):
 *   이 칸은 `GET /api/sniper/{id}/trades` 가 주는 `sniper_bot_trades` 장부를 그린다.
 *   그 장부에 행을 적는 곳은 `wild_sniper._persist_trade` **한 곳**뿐이고, 그
 *   함수까지 닿는 길이 없다 — `_close_position` → `_liquidate_all` → `self.positions`
 *   인데 **새 포지션을 담는 곳이 0곳**이다. v9 LEGAL 에서 이 봇은 주문을 내지
 *   않고 포착한 신호만 알린다(`_try_entry` · `tests/test_wild_sniper_legal.py` 가
 *   그것을 회귀로 못질하고 있다).
 *
 *   즉 이 칸은 **구조적으로 영영 0건**이다. 그런데 화면은 「거래 없음」 옆에
 *   「승률 0.0%」를 **사실처럼** 적었다. 고객은 «내 봇이 돌았는데 한 번도 못
 *   맞혔구나» 또는 «지금까지 본전이구나» 로 읽는다 — 둘 다 거짓이다(§178).
 *   안 잰 것에 이름을 붙이지 않는다: 셀 거래가 없으면 승률을 적지 않고, 대신
 *   **왜 비어 있는지**를 적는다.
 *
 * ★한 건이라도 있으면 종전 그대로다★ 그때는 정말로 센 값이다.
 */

/** 장부가 빈 회에 「최근 거래」 칸에 적을 한 줄. 행이 있으면 `null`. */
export function sniperTradeLedgerEmptyNote(total: unknown): string | null {
  if (!isCounted(total) || total > 0) return null
  return '이 봇은 주문을 내지 않습니다 — 포착한 신호만 알려 드립니다. 실제 매매는 「예약 매매」에 등록한 전략이 합니다.'
}

/**
 * 「최근 거래」 머리에 적을 승률 문구. **셀 거래가 없으면 `null`** — 0.0% 라고
 * 적지 않는다(그것은 «다 졌다» 로 읽힌다).
 */
export function sniperWinRateText(total: unknown, winRate: unknown): string | null {
  const r = winRatePct(total, winRate)
  if (r === null) return null
  return `승률 ${r.toFixed(1)}%`
}

/** 승률 한 벌 — 셀 거래가 없거나 값을 못 받았으면 `null`. 두 자리가 이것만 본다. */
function winRatePct(total: unknown, winRate: unknown): number | null {
  if (!isCounted(total) || total <= 0) return null
  return typeof winRate === 'number' && Number.isFinite(winRate) ? winRate : null
}

/**
 * 통계 타일 「승률」이 적을 **값과 밑줄**. 셀 거래가 없으면 숫자를 안 적는다.
 *
 * 이 타일이 보는 것은 위 장부가 아니라 **봇 스냅샷**이다(`stats.win_rate` ·
 * `trades_win` · `trades_loss`). 그 승률은 `trades_win / trades_total` 이라
 * `trades_total === 0` 이면 **정의되지 않은 값**인데 백엔드는 `0.0` 을 준다
 * (`wild_sniper.SniperStats.win_rate`). 화면이 그것을 그대로 「0.0%」로 적으면
 * 고객은 «오늘 한 번도 못 맞혔구나» 로 읽는다 — 거짓이다(§178).
 *
 * 게다가 그 셋은 `_close_position` 에서만 오르고 그 함수까지 닿는 길이 없어
 * (이 파일 머리말) **구조적으로 늘 0** 이다. 한 건이라도 세어지면 종전 그대로
 * 숫자를 적는다 — 그때는 정말로 센 값이다.
 *
 * 밑줄은 「오늘」 을 말한다 — 이 수는 매일 자정 리셋된다(`_daily_reset`).
 */
export function sniperWinRateTile(
  total: unknown,
  winRate: unknown,
  win: unknown,
  loss: unknown,
): { value: string; sub: string } {
  // 스냅샷은 받았는데 건수 칸이 없는 회 — 「0건」 이라고 단정하지 않는다.
  if (!isCounted(total)) return { value: '—', sub: '못 읽음' }
  if (total <= 0) return { value: '—', sub: '오늘 청산 0건' }
  const wl = `승 ${countText(win)} / 패 ${countText(loss)}`
  const r = winRatePct(total, winRate)
  if (r === null) return { value: '—', sub: wl }
  return { value: `${r.toFixed(1)}%`, sub: wl }
}

function countText(v: unknown): string {
  return isCounted(v) ? String(v) : '—'
}

function isCounted(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}
