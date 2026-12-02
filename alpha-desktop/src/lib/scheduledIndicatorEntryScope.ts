// PC 「➕ 새 전략 등록」(예약 매매) — 지표 진입 조건을 **이 계좌에서 쓸 수 있는가**
// (2026-10-09 · 조각 `ᵈʳᵛ-ⁱⁿᵈᵏʳᵈʳᵛ`)
//
// ★PC 는 막지 않았다 — 소스로 셌다★ 진입 조건 버튼 넷(`SCHEDULED_ENTRY_TYPES` 의
// 「RSI≤」·「MACD골든」·「MA골든」·「볼린저하단」)은 **어떤 계좌에서도** 눌린다
// (`ScheduledStrategyPanel.tsx:1493` 이 그 배열을 그대로 그린다 · 자산군을 보지 않는다).
// 국내 선물·국내 옵션 계좌에서 그 넷 중 하나를 고르고 폼을 다 채워 [등록] 을 누르면
// 서버가 **400** 으로 거절한다 — 고객이 그 말을 듣는 자리가 ★누른 뒤 토스트 하나★ 였다.
//
// ★서버 가드와 같은 잣대다 — 문장도 서버 ⟪실측 출력 그대로⟫ 다★
// `scheduled_indicator_no_candles_reason`(`app/api/routes/scheduled_strategy.py:1269`)이
// ⑴ `entry_condition_type` 이 `INDICATOR_ENTRIES`(엔진·미리보기 공용 한 벌)에 있고
// ⑵ `asset_class` 가 `PREVIEW_CHART_MARKET`(`:574` — 다섯 칸)에 **없으면**
// 사유를 돌려주고 `register_scheduled_strategy`(`:1623`)가 `HTTPException(400)` 으로
// 올린다. 여기서 갈라지면 화면이 서버보다 헐거워지거나(누른 뒤 400) 빡빡해진다
// (실제로 도는 조합을 막는다).
//
// ★왜 그 계좌에서는 영영 안 도는가(서버 주석이 센 그대로)★ 엔진 `_entry_met` 는 지표
// 넷을 **과거 종가**로 판정하는데 국내 선물·옵션은 그 종가를 받아올 길이 0개다
// (`_recent_closes` 의 세 길 중 어댑터 캔들 메서드는 구현 0건이고
// `PREVIEW_CHART_MARKET` 에 두 자산군이 없다) — 폴링마다 「지표 판정 보류」 만 남기고
// 영원히 False 다. 그대로 등록되면 전략은 만료까지 「감시중」 에 주문 0건으로 앉아 있다.
//
// ★새 어휘 0글자★ 지표 이름 넷은 서버 `_INDICATOR_ENTRY_LABEL`(`:1261`) 그대로이고
// 자산군 이름은 이 저장소가 이미 쓰는 한 벌(`assetClassLabel.ASSET_CLASS_NAMES`)을
// 부른다 — 서버도 같은 일곱 칸(`services/asset_class_label`)을 본다.

import { ASSET_CLASS_NAMES } from './assetClassLabel'

/** 엔진이 **과거 종가**로 판정하는 진입 조건. 서버 `INDICATOR_ENTRIES` 와 같은 넷. */
export const INDICATOR_ENTRY_TYPES = ['rsi_below', 'macd_cross_up', 'ma_cross_up', 'bb_lower'] as const

/** 지표를 계산할 일봉이 **실제로 오는** 자산군. 서버 `PREVIEW_CHART_MARKET` 의 다섯 칸. */
export const INDICATOR_CANDLE_ASSET_CLASSES = ['stock', 'us_stock', 'crypto', 'spot', 'futures'] as const

/** 사유문에 적을 지표 이름 — 서버 `_INDICATOR_ENTRY_LABEL` 과 같은 글자. */
const INDICATOR_LABEL: Record<string, string> = {
  rsi_below: 'RSI',
  macd_cross_up: 'MACD',
  ma_cross_up: '이동평균',
  bb_lower: '볼린저',
}

/** 이 진입 조건이 **지표(과거 종가) 조건**인가. */
export function isIndicatorEntryType(entryType: string | null | undefined): boolean {
  return (INDICATOR_ENTRY_TYPES as readonly string[]).includes((entryType ?? '').trim())
}

/** 이 자산군에 지표를 계산할 일봉이 오는가. */
export function indicatorCandlesAvailable(assetClass: string | null | undefined): boolean {
  return (INDICATOR_CANDLE_ASSET_CLASSES as readonly string[]).includes(
    (assetClass ?? '').trim().toLowerCase(),
  )
}

/**
 * 이 계좌라서 이 지표 진입 조건을 쓸 수 없는 사유. 쓸 수 있으면 `null`.
 *
 * ★문장을 새로 쓰지 않는다★ 서버 `scheduled_indicator_no_candles_reason` 의
 * **실측 출력 그대로**다(2026-10-09 · `.venv` 로 네 조건 × 두 자산군을 찍어 대조했다).
 * 같은 값을 화면과 서버가 다른 말로 거절하면 고객이 두 번 헷갈린다.
 *
 * ★지어내 막지 않는다(§178)★
 *   · 지표가 아닌 조건(`price_below`·`price_above`·`market`·`finq_condition`) — 국내
 *     선물·옵션도 현재가는 온다(`_get_current_price` 가 그 둘을 포함한다). 실제로
 *     도는 길을 막지 않는다. `finq_condition` 은 `finqConditionAssetBlockNote` 가 따로 본다.
 *   · 일봉이 오는 다섯 자산군 — 그 계좌에서 지표는 **실제로 돈다**.
 *   · 자산군을 못 읽은 회(빈 값) — 인스턴스 정합 검증이 먼저 말한다.
 */
export function scheduledIndicatorAssetBlockNote(
  assetClass: string | null | undefined,
  entryType: string | null | undefined,
): string | null {
  const ac = (assetClass ?? '').trim()
  if (!ac) return null
  if (!isIndicatorEntryType(entryType)) return null
  if (indicatorCandlesAvailable(ac)) return null
  const label = INDICATOR_LABEL[(entryType ?? '').trim()] ?? (entryType ?? '').trim()
  const acLabel = (ASSET_CLASS_NAMES as Record<string, string>)[ac.toLowerCase()] ?? ac
  return (
    `${label} 진입 조건은 ${acLabel} 계좌에서 아직 돌지 않습니다 — 그 계좌는 ` +
    '지표를 계산할 과거 일봉을 받아올 곳이 없어 엔진이 한 번도 판정하지 못하고, ' +
    '전략은 주문 0건으로 만료까지 「감시중」 에 머뭅니다. ' +
    '가격이하·가격이상·즉시 진입으로 등록하세요.'
  )
}
