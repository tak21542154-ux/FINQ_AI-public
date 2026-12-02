// AI 종합분석 모달(`ui/AIStockAnalysisModal.tsx`)이 백엔드 섹션 객체를 그릴 때 쓰는
// 라벨/구조 판정. PC `alpha-desktop/src/lib/aiAnalysisLabels.ts` 와 **글자까지 같다**
// (순수 모듈이라 그대로 옮긴다 — 새로 짓지 않는다).
//
// ★왜 필요한가★ 백엔드(`alpha-backend/app/ai/stock_analysis_ai.py`)는 섹션을 객체로
// 내리고, 사전이 없으면 `vol_ratio`·`bb_pos`·`macd_hist`·`market_cap_eok` 같은 영문
// 키를 고객이 그대로 읽어야 한다.
//
// ★모르는 키는 지어내지 않는다★ 사전에 없으면 키를 그대로 돌려준다. 백엔드가 필드를
// 늘려도 화면이 깨지지 않고, 없는 뜻을 붙이지도 않는다(§178).

// 백엔드가 실제로 내리는 키만 적는다(추측 금지 — PC 사전과 같은 출처에서 옮겼다).
const FIELD_LABELS: Record<string, string> = {
  // 섹션 공통 / 기술적 — build_technical_section
  interpretation: '관찰',
  indicators: '지표',
  rsi: 'RSI',
  ma5: '5일 이동평균',
  ma20: '20일 이동평균',
  vol_ratio: '거래대금 배율',
  momentum_5d_pct: '5일 모멘텀(%)',
  macd_hist: 'MACD 히스토그램',
  bb_pos: '볼린저밴드 위치',
  last_close: '최근 종가',
  // 기본적·재무 — build_fundamental_section
  metrics: '지표',
  name: '종목명',
  per: 'PER(배)',
  eps: 'EPS(원)',
  pbr: 'PBR(배)',
  bps: 'BPS(원)',
  roe: 'ROE(%)',
  dividend_yield: '배당수익률(%)',
  market_cap_eok: '시가총액(억원)',
  // 호가 — _orderbook_dominance
  summary: '요약',
  current_price: '현재가',
  bid_qty: '매수 잔량',
  ask_qty: '매도 잔량',
  dominance: '잔량 우위',
}

/**
 * 백엔드 필드 키 → 고객이 읽는 한글 라벨.
 * 사전에 없으면 **키를 그대로** 돌려준다(모르는 것에 뜻을 붙이지 않는다).
 */
export function analysisFieldLabel(key: string): string {
  return FIELD_LABELS[key] ?? key
}

// 섹션 객체의 뼈대 필드 — 값이 아니라 '이 섹션이 성립하는지' 를 말하는 자리다.
// 라벨을 붙여 값처럼 그리면 안 되고, 섹션 상태 판정에만 쓴다.
const META_FIELDS = new Set(['available', 'note'])

export function isSectionMetaField(key: string): boolean {
  return META_FIELDS.has(key)
}

export type SectionView =
  /** 섹션이 성립하지 않는다 — 사유(note)를 그대로 보여 준다(§178). */
  | { kind: 'unavailable'; note: string }
  /** 그릴 항목이 하나도 없다 — 사유가 없을 때의 정직한 빈 상태. */
  | { kind: 'empty' }
  /**
   * 뼈대 필드를 뺀 실제 항목들. 값이 비어 있는 항목은 여기서 제외하지 않는다.
   * `note` 는 값이 있으면서 사유도 함께 온 경우다 — 버리면 §178 정보손실이다
   * (호가 '잔량 없음 — 현재가만 제공' 이 정확히 그 자리다).
   */
  | { kind: 'rows'; entries: Array<[string, unknown]>; note?: string }
  /** 객체가 아닌 값(문자열 서술 등) — 모달이 기존대로 렌더한다. */
  | { kind: 'raw'; value: unknown }

function isEmptyValue(v: unknown): boolean {
  if (v === null || v === undefined || v === '') return true
  if (Array.isArray(v)) return v.length === 0
  if (typeof v === 'object') return Object.keys(v as object).length === 0
  return false
}

/**
 * 섹션 값 하나를 어떻게 그릴지 정한다.
 *
 * 종전에는 `available: false` 인 섹션이 **비어 있지 않은 객체**라 빈 상태 판정을 통과하지
 * 못하고 `available | 아니오` · `note | 일봉 데이터 없음…` 두 줄로 그려졌다 —
 * 왜 비었는지가 `note` 라는 영문 키 아래 묻혔다. 그 판정을 여기로 옮긴다.
 */
export function sectionView(value: unknown): SectionView {
  if (isEmptyValue(value)) return { kind: 'empty' }
  if (typeof value !== 'object' || Array.isArray(value)) return { kind: 'raw', value }

  const obj = value as Record<string, unknown>
  const hasMeta = 'available' in obj || 'note' in obj
  if (!hasMeta) {
    const entries = Object.entries(obj)
    return entries.length ? { kind: 'rows', entries } : { kind: 'empty' }
  }

  const note = typeof obj.note === 'string' ? obj.note.trim() : ''
  const entries = Object.entries(obj).filter(([k]) => !isSectionMetaField(k))
  const hasAnyValue = entries.some(([, v]) => !isEmptyValue(v))

  // `available` 을 그대로 믿지 않고 실제로 그릴 것이 있는지도 같이 본다.
  // 백엔드는 `available: true` 면서 항목이 전부 빈 경우를 낼 수 있다
  // (`_orderbook_dominance` 의 '현재가만 제공' 갈래 — 잔량은 null 이다).
  if (obj.available === false || !hasAnyValue) {
    return note ? { kind: 'unavailable', note } : { kind: 'empty' }
  }
  return note ? { kind: 'rows', entries, note } : { kind: 'rows', entries }
}
