/**
 * 자산 배분 도넛 **중앙 「총 평가금액」** 이 무슨 숫자를 말할지 정한다 (조각 ㋿¹⁰⁰).
 *
 * ★고치기 전에 있던 것★ `AssetAllocationChart` 중앙은 `compactMoneyText(total)` 였고,
 *  그 `total` 은 `UnifiedDashboard` 의 자산군 도넛이 자산군을 가리지 않고 더한 합이다
 *  (`acDonut` — `effAsset(inst)` 는 **계좌 정산 통화 그대로**다: 미국주식 USD ·
 *  글로벌 현물/선물 USDT · 국내주식·원화마켓 코인 KRW). `compactMoneyText` 의 기본
 *  통화는 `'KRW'` 라 그 합에 `억/만/원` 이 붙었다.
 *  · 키움(원) + 바이낸스 선물(USDT) 을 같이 쓰는 고객은 달러를 원으로 읽었다(≈1300배).
 *  · **미국주식 계좌 하나만** 쓰는 고객은 $7,014 를 `7,014원` 으로 읽었다.
 *  같은 화면 위쪽 「총 평가금액」 타일은 2026-09-03 조각 ㋿¹⁷ᵃ 가 이미 통화별로 갈랐다
 *  (`sumByCurrency`/`amountPartsText`) — **도넛 중앙만 남아 있던 자리**다(§178).
 *
 * ★새 문구·새 판정을 만들지 않는다★ 통화 소계는 그 타일이 쓰는 `sumByCurrency` 를
 *  그대로 받고, 금액 표기는 도넛이 이미 쓰던 `compactMoneyText`(조각 ㋔‴ — 범례보다
 *  큰 돈을 말하지 않게 절사하는 그 함수) 에 **통화만 넘긴다.**
 *
 * ★통화가 둘이면 숫자를 내지 않는다★ 두 통화를 한 숫자로 합치려면 환율을 지어내야
 *  하고(§178), 도넛 구멍(지름 120px)은 두 금액을 나란히 놓을 폭이 아니다. 그래서
 *  중앙에는 못 잰 값과 같은 `—` 를 두고 **사유를 각주로 내린다** — 그 금액은 바로 위
 *  「총 평가금액」 타일이 이미 통화별로 찍고 있으므로 화면에서 사라지는 정보는 없다.
 *  (사유 문구는 같은 타일의 「통화가 달라 …합치지 않습니다」 어휘 그대로다.)
 */
import { compactMoneyText } from './equityAxisText'
import type { BarAmount } from './instanceBarSummary'

export interface AssetDonutTotalView {
  /** 도넛 중앙 금액 줄. 통화가 둘 이상이면 `—`. */
  text: string
  /** 합치지 않은 사유 한 줄. 합칠 수 있었으면 `null`. */
  note: string | null
}

/** 통화가 둘 이상일 때의 각주 — 「총 평가금액」 타일과 같은 어휘. */
export const DONUT_TOTAL_MIXED_NOTE =
  '통화가 달라 총액은 합치지 않습니다 — 금액은 위 「총 평가금액」에서 통화별로 표시합니다.'

/**
 * @param total  조각 값의 단순 합. 통화 소계를 모르는 호출부(코인별 도넛 — `eval_krw`
 *               라 이미 원화 한 벌이다)는 이것만 넘긴다. 그때 동작은 **종전 그대로**다.
 * @param parts  `sumByCurrency` 가 낸 통화별 소계. 비었으면 모르는 것으로 본다.
 */
export function assetDonutTotalView(
  total: number,
  parts?: BarAmount[] | null,
): AssetDonutTotalView {
  const known = (parts ?? []).filter((p) => Number.isFinite(p.value))
  if (known.length === 0) return { text: compactMoneyText(total), note: null }
  if (known.length === 1) {
    return { text: compactMoneyText(known[0].value, known[0].currency), note: null }
  }
  return { text: '—', note: DONUT_TOTAL_MIXED_NOTE }
}
