/**
 * PC 「📅 예약 매매」 패널 ‹📊 전략 성과› 상자의 **가장 잘된 / 가장 못된 청산** 줄.
 *
 * ★고치기 전에 있던 것(2026-10-08 실측 · 추측 0건)★
 * 서버는 진작부터 보내고 있었다 — `scheduled_strategy.py` `my_scheduled_performance`
 * `_brief(best)`·`_brief(worst)` 가 청산된 전략 중 **원화환산 손익의 최대·최소**를
 * 골라 `best_trade`·`worst_trade` 로 담는다(종목명·원화환산액·검산용 원본금액+통화·
 * 수익률(%)·청산사유). 폰은 그것을 「예약매매」 탭 '전략 성과' 카드의 두 줄로 그린다
 * (`alpha-mobile/app/(tabs)/scheduled.tsx:807`).
 * 그런데 ★PC 는 그 두 칸을 읽는 자리가 0곳★ 이었다 ::
 *   `grep -rn 'best_trade' alpha-desktop/src` → ★1건(타입 선언줄뿐 · `unknown`)★
 * 바로 앞 회차(`c8567d689`)가 PC 에 성과 상자를 세웠지만 합계·승률·평균까지였다 —
 * 고객은 「합쳐서 얼마」 는 읽는데 ★어느 전략이 그 돈을 벌고 어느 전략이 깎았는지★
 * 를 PC 에서 볼 방법이 없었다. 그 상자가 적어 둔 남은 조각이 이것이다.
 *
 * ★폰 글자를 베끼지 않고 한 벌을 옮겨 왔다★ `scheduledExtremeRows`·`row` 와 표기
 * 세 함수는 `scripts/check_qty_text_parity.py` 가 폰 사본과 **글자까지** 견준다
 * (「예약매매 최고·최저 청산 판정」 외 넷). 고칠 때는 두 파일을 같이 고쳐라.
 *
 * ★청산 사유 표는 ⟪세 벌째⟫ 를 만들지 않았다★ PC 에는 이미 같은 표가 있다
 * (`./scheduledExitReasonLabel` — 2026-09-26 에 「종료」 목록이 영문 내부 이름을
 * 찍던 것을 고친 그 한 벌이고, 그 파일이 이미 폰 `scheduledBestWorst.ts` 와
 * parity 로 묶여 있다). 여기서 다시 선언하면 PC 안에 두 벌이 생겨 갈라진다 —
 * 그래서 ★import 해서 쓴다★.
 *
 * 이 모듈은 판정·표기만 한다. 조회·등록·취소 호출 경로는 한 줄도 건드리지 않는다.
 */
import { scheduledExitReasonLabel } from './scheduledExitReasonLabel'

/** `_brief()` 가 싣는 칸 중 이 줄이 실제로 읽는 것만. 전체 타입을 끌어오지 않는다. */
export interface ScheduledTradeBriefLike {
  id?: number | null
  symbol?: string | null
  symbol_name?: string | null
  /** 원화 환산액 */
  realized_pnl?: number | null
  /** 검산용 원본 금액 */
  realized_pnl_raw?: number | null
  /** 원본 통화(KRW/USD/USDT) */
  currency?: string | null
  realized_pnl_pct?: number | null
  exit_reason?: string | null
}

export interface ScheduledBestWorstInput {
  best?: ScheduledTradeBriefLike | null
  worst?: ScheduledTradeBriefLike | null
  /** 청산 건수. 1건이면 최고=최저라 한 줄만 그린다. */
  closedTrades?: number | null
}

export interface ScheduledExtremeRow {
  key: 'best' | 'worst' | 'only'
  /** 줄 이름 — '가장 잘된 청산' / '가장 못된 청산' / '유일한 청산' */
  label: string
  /** 종목명(없으면 심볼, 둘 다 없으면 '—') */
  name: string
  /** '+123,456원' · 값이 없으면 '—' */
  pnlText: string
  /** '+2.35%' · 값이 없으면 '' (칸을 비운다) */
  pctText: string
  /** 'USD +89.20' — 원화로 **환산이 일어났을 때만**. 국내 거래면 null. */
  rawText: string | null
  /** 색 — true 수익 · false 손실 · null 중립(0 또는 모름) */
  positive: boolean | null
  /** 청산 사유를 고객 말로. 모르는 사유는 원문 그대로 남긴다(§178). */
  exitText: string
}

function num(v: unknown): number | null {
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** '+123,456원' · 원 단위로 반올림한다(상자의 총 실현손익과 같은 자리). */
function pnlText(v: number | null): string {
  if (v === null) return '—'
  const r = Math.round(v)
  return `${r > 0 ? '+' : r < 0 ? '-' : ''}${Math.abs(r).toLocaleString()}원`
}

/** '+2.35%' · 값이 없으면 빈 문자열(0 은 '0.00%' 로 그린다 — 실제 값이다). */
function pctText(v: number | null): string {
  if (v === null) return ''
  return `${v > 0 ? '+' : v < 0 ? '-' : ''}${Math.abs(v).toFixed(2)}%`
}

/**
 * 원본 통화 금액. **환산이 실제로 일어났을 때만** 낸다 —
 * 통화가 KRW 면 위 `pnlText` 와 같은 값이라 두 번 적을 이유가 없다.
 * 소수 둘째 자리까지(백엔드가 그렇게 반올림해 보낸다).
 */
function rawText(cur: string | null, raw: number | null): string | null {
  const c = (cur ?? '').trim().toUpperCase()
  if (!c || c === 'KRW') return null
  if (raw === null) return null
  const sign = raw > 0 ? '+' : raw < 0 ? '-' : ''
  return `${c} ${sign}${Math.abs(raw).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function row(key: ScheduledExtremeRow['key'], label: string, t: ScheduledTradeBriefLike): ScheduledExtremeRow {
  const pnl = num(t.realized_pnl)
  const pct = num(t.realized_pnl_pct)
  const name = (t.symbol_name ?? '').trim() || (t.symbol ?? '').trim() || '—'
  return {
    key,
    label,
    name,
    pnlText: pnlText(pnl),
    pctText: pctText(pct),
    rawText: rawText(t.currency ?? null, num(t.realized_pnl_raw)),
    // 0 원은 수익도 손실도 아니다 — 색을 칠하지 않는다.
    positive: pnl === null || pnl === 0 ? null : pnl > 0,
    exitText: scheduledExitReasonLabel(t.exit_reason),
  }
}

/**
 * ★같은 청산을 두 줄로 그리지 않는다(§178)★ 청산이 1건뿐이면 서버의
 * `best_trade` 와 `worst_trade` 는 **같은 전략**이다(`max`·`min` 이 같은 행을
 * 고른다). 그걸 '가장 잘된' + '가장 못된' 두 줄로 그리면 고객은 청산이 둘인 줄
 * 안다. 그래서 그 경우 **'유일한 청산' 한 줄**로 합친다.
 * 판정은 `id` 로 한다 — 손익이 같은 서로 다른 전략까지 합치면 안 된다.
 * `id` 가 없으면 `closedTrades <= 1` 로 대신 본다.
 *
 * ★없는 것을 지어내지 않는다★ 서버가 `null` 을 주면(청산 0건) 빈 배열이다 —
 * 화면은 아무 줄도 안 그린다.
 */
export function scheduledExtremeRows(input: ScheduledBestWorstInput): ScheduledExtremeRow[] {
  const best = input.best ?? null
  const worst = input.worst ?? null
  if (!best && !worst) return []
  const one = best ?? worst!
  const bothPresent = !!best && !!worst
  const sameById = bothPresent && num(best!.id) !== null && num(best!.id) === num(worst!.id)
  const closed = num(input.closedTrades)
  const onlyOne = !bothPresent || sameById || (closed !== null && closed <= 1)
  if (onlyOne) return [row('only', '유일한 청산', one)]
  return [row('best', '가장 잘된 청산', best!), row('worst', '가장 못된 청산', worst!)]
}

export default scheduledExtremeRows
