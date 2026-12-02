/**
 * scheduledSizeUnitSwitch — PC 「예약 매매」 등록 폼에서 고객이 ‹사이즈 기준› **버튼**을
 * 직접 눌러 단위를 바꿨을 때 ‹사이즈› 에 들어 있던 숫자를 어떻게 할 것인가 (순수 · PC).
 *
 * ★고객이 겪던 것 (2026-10-03 · 소스로 셌다 · 추측 0건)★
 *   ⑴ ★배선이 한 줄이었다★ `ScheduledStrategyPanel.tsx:1189` ::
 *        `onClick={() => setSizeType(t)}`
 *      ‹사이즈› 칸의 숫자는 ★한 글자도 손대지 않는다★.
 *   ⑵ ★그 칸은 **비어 있지도 않다** — 여기가 웹훅 폼보다 깊다★ 이 폼은 ‹사이즈› 를
 *      **열 때 미리 채워 준다**(`scheduledFormSizeValue` — `krw` 면 `'100000'` ·
 *      `shares` 면 `'1'` · `usdt` 면 `'50'`). 즉 국내주식 계좌에서 폼을 연 고객은
 *      ★아무것도 타자하지 않고★ `100000`(=10만원) 을 들고 있고, ‹잔고 %› 버튼을
 *      ★한 번 누르면★ 그 숫자가 ★「잔고의 100,000%」★ 가 된다.
 *   ⑶ ★뜻이 안 바뀌는 쌍이 없다★ 이 폼의 버튼은 늘 세 칸이고 그 셋은
 *      ★금액 ↔ 수량(주) ↔ 잔고 %★ 다(`scheduledFormSizeChoices`) — 서로 다른 것을
 *      센다. 「10만원」·「10만주」·「잔고의 10만%」 는 모두 다른 주문이다.
 *   ⑷ ★막는 그물이 0개다 — 셌다★
 *      · 화면 `onSubmit` 은 `!Number(entrySize)` 하나만 본다(`:774`).
 *      · placeholder `사이즈 (${sizeUnit})` 는 ★칸이 빈 회에만★ 보이고, 이 칸은
 *        프리필·타자한 숫자로 ★차 있다★.
 *      · 서버에도 상한이 0건이다 — `ScheduledStrategyCreate.entry_size_value: float`
 *        (`api/routes/scheduled_strategy.py:105` — `le=` 없음). 자산군×단위 정합만
 *        본다(`us_stock`/`spot`/`futures` 가 `krw` 를 거절).
 *   ⑸ ★조건이 도달할 때 비로소 드러난다★ 엔진이
 *        `qty = (avail * (size_value / 100.0)) / 현재가`
 *      (`app/engine/scheduled_strategy_engine.py:1805`) 로 ★잔고의 1,000배★ 짜리
 *      수량을 짓는다. 거꾸로 ‹잔고 %› 20 을 ‹KRW› 로 되돌리면 「20원」 이고
 *      주식류는 `int()` 라 ★수량 0★ — 영영 진입하지 않는다.
 *
 * ★형제 경로는 이미 말한다 — 이 버튼 줄만 뒤에 남아 있었다★
 *   같은 폼에서 ★활성 계좌(탭줄)★ 를 바꾸는 길은 뜻이 달라진 칸을 비우고 ↺ 한 줄로
 *   말한다(`scheduledAssetSwitchPlan`). 웹훅 폼의 ‹단위› 셀렉트도 이미 말한다
 *   (`webhookSizeUnitSwitchPlan` · 조각 ᵈʳᵛ-ʷʰᵏˢᶻᵘⁿˢʷ). 고객이 ★이 폼에서 단위
 *   버튼을 손으로 누르는 회★ 에만 아무 한 벌도 불리지 않았다.
 *
 * ★새 낱말 0개 · 새 표 0개★ 단위 글자는 ★이 폼이 제 입으로 이미 버튼에 찍던 그 말★
 *   그대로다(종전 `ScheduledStrategyPanel.tsx:684 SIZE_TYPE_LABEL` — 패널도 이제
 *   이 한 벌을 부른다). 문장은 웹훅 쪽 한 벌(`sizeUnitSwitchNotice`)이고 칸 이름만
 *   이 폼의 말(`SCHEDULED_SWITCH_FIELD_LABEL.entrySize` = 「사이즈」)로 넘긴다.
 *
 * ★없는 문제를 만들지 않는다(§178)★ ⑴ 같은 단위를 다시 누른 회 ⑵ 칸이 빈 회
 *   ⑶ 두 단위의 글자가 같은 회 — 셋 다 ★아무것도 안 비우고 아무 말도 하지 않는다★.
 */
import { scheduledQtyUnit } from '../api/backend'
import { dcaSizeUnit } from './dcaPreviewText'
import { SCHEDULED_SWITCH_FIELD_LABEL } from './scheduledAssetSwitch'
import { sizeUnitSwitchNotice } from './webhookSizeUnitSwitch'
import { type WebhookSizeType } from './webhookSizeUnit'

/** 이 폼의 ‹사이즈 기준› 타입 — 백엔드 `entry_size_type` 원문 그대로다. */
export type ScheduledSizeType = WebhookSizeType

/**
 * 자산군을 **안 보는** 단위 글자 — 종전 패널 표(`SIZE_TYPE_LABEL`) 그대로다.
 *
 * ★`shares` 는 이 표에 머물지 않는다(아래 함수가 갈라 적는다)★ 여기 적힌 「수량(주)」 는
 * ★자산군을 못 읽은 회의 종전 글자★ 로만 남는다 — 읽은 회에는 앱의 수량 단위 한 벌
 * (`api/backend.scheduledQtyUnit`)이 정한다.
 *
 * ★웹훅 폼의 표(`WEBHOOK_SIZE_LABEL`)와 글자가 다르다 — 일부러 그렇다★ 그쪽 셀렉트는
 * 「원 (KRW)」·「주/계약」 이라 적고 이 폼의 버튼은 ★「KRW」·「수량(주)」★ 라 적는다.
 * ↺ 줄은 ★고객이 방금 누른 버튼에 쓰인 글자★ 를 그대로 되읽어야 하므로 여기서는
 * 이 폼의 말을 쓴다 — 그러지 않으면 「주/계약 → 잔고 %」 라고 말하면서 화면에는
 * 「수량(주)」 버튼이 켜져 있다.
 */
export const SCHEDULED_SIZE_LABEL: Record<ScheduledSizeType, string> = {
  krw: 'KRW',
  usdt: 'USDT',
  shares: '수량(주)',
  percent_balance: '잔고 %',
}

/**
 * ‹사이즈 기준› 버튼·‹사이즈› placeholder 에 적을 말.
 *
 * ★해외주식 계좌의 금액만 갈린다★ `usdt` 가 세는 것은 해외주식에서 **달러**다 —
 * 종전 패널 표도 `ac === 'us_stock' ? 'USD($)' : 'USDT'` 였고, 그 판정을 가진 한 벌
 * (`dcaSizeUnit`)에 되묻는다(웹훅 `webhookSizeUnitLabel` 도 같은 한 벌을 부른다).
 * ★모르는 자산군은 종전 그대로 「USDT」 다(§178 — 달러라고 단정하지 않는다)★
 *
 * ★`shares` 도 자산군을 탄다(2026-10-03 · 조각 ᵈʳᵛ-ˢᶜʰˢʰʳᵘⁿ)★ 「주」 는 주식만의 말인데
 * 이 폼은 `shares` 를 일곱 자산군 전부에 버튼으로 내주고 ★국내 선물·옵션에서는 그것이
 * 기본값★ 이다. 글자는 앱의 수량 단위 한 벌(`api/backend.scheduledQtyUnit` — 체결·보유
 * 줄이 쓰는 `주`·`계약`·`개`)이 정한다. 자산군을 못 읽은 회만 종전 글자다.
 */
export function scheduledSizeUnitLabel(
  sizeType: ScheduledSizeType,
  assetClass?: string | null,
): string {
  if (sizeType === 'usdt') return dcaSizeUnit('usdt', assetClass)
  // ★「주」 는 주식만의 말이다★ 이 폼은 `shares` 를 **일곱 자산군 전부**에 버튼으로
  // 내주고 국내 선물·옵션에서는 그것이 **기본값**이다(칸에 `1` 이 미리 차 있다).
  // 종전 글자 「수량(주)」 는 그 계좌에서 ★「1계약」을 「1주」라고★ 말했다 — 1계약의
  // 명목가는 지수 × 승수(선물 25만원·미니 5만원)다. 코인 계좌에서도 BTC 를 「주」로
  // 셌다. 단위 글자는 ★앱이 이미 가진 한 벌★ 이 정한다(체결·보유 줄이 쓰는 그것 —
  // `주`·`계약`·`개`). 괄호 바깥의 「수량」 은 종전 글자 그대로다.
  if (sizeType === 'shares') {
    // 자산군을 못 읽은 회는 종전 글자를 그대로 둔다(§178 — 지어내지 않는다).
    if (!(assetClass ?? '').trim()) return SCHEDULED_SIZE_LABEL.shares
    return `수량(${scheduledQtyUnit(assetClass)})`
  }
  return SCHEDULED_SIZE_LABEL[sizeType]
}

export interface ScheduledSizeUnitSwitchPlan {
  /** ‹사이즈› 숫자를 비울 것인가. */
  clearEntrySize: boolean
  /** 왜 비웠는지 — ★비우지 않는 회는 `null`★ (아무 일도 안 했는데 말하지 않는다). */
  notice: string | null
}

/** ★아무것도 안 하는 회★ — 같은 객체를 돌려줘 상태가 헛되이 바뀌지 않는다(저사양 PC). */
const NOTHING: ScheduledSizeUnitSwitchPlan = { clearEntrySize: false, notice: null }

/**
 * ‹사이즈 기준› 을 `from` → `to` 로 바꿀 때 무엇을 비우고 무엇을 말할 것인가.
 *
 * `assetClass` 는 ★단위 글자가 자산군을 타기 때문에★ 받는다(해외주식의 금액은
 * 「USD($)」 다).
 */
export function scheduledSizeUnitSwitchPlan(
  from: ScheduledSizeType,
  to: ScheduledSizeType,
  assetClass: string | null | undefined,
  entrySize: string,
): ScheduledSizeUnitSwitchPlan {
  if (from === to) return NOTHING
  // 빈 칸은 비울 것이 없다 — placeholder 가 새 단위를 이미 적는다.
  if ((entrySize ?? '').trim() === '') return NOTHING
  const fromLabel = scheduledSizeUnitLabel(from, assetClass)
  const toLabel = scheduledSizeUnitLabel(to, assetClass)
  // 글자가 같으면 숫자의 뜻도 같다 — 고객이 적은 값을 «추측» 으로 지우지 않는다.
  if (fromLabel === toLabel) return NOTHING
  return {
    clearEntrySize: true,
    notice: sizeUnitSwitchNotice(fromLabel, toLabel, SCHEDULED_SWITCH_FIELD_LABEL.entrySize),
  }
}
