// S12 조건검색 API 클라이언트 — /api/condition/* (백엔드 condition_search.py)
// base URL · 토큰 · 타임아웃 · 401 재발급은 전부 backend.ts 의 한 벌을 쓴다(하드코딩·사본 금지).
import { authedFetch } from '../../api/backend'

// ── 타입 (백엔드 condition_engine / condition_search 응답 정합) ──────────────
export interface ConditionRule {
  indicator: string                 // rsi|macd_hist|ma_cross|bb_pos|volume_surge|momentum|price|change_rate
  op: string                        // < | > | <= | >= | cross_up | cross_down
  value: number
  params: Record<string, number>    // period / fast / slow / signal / base / num_std
}

export type ConditionUniverse = 'stock' | 'coin' | 'all'

export interface ConditionDto {
  id: number
  name: string
  rules: ConditionRule[]
  universe: ConditionUniverse
  source_preset?: string | null
  is_preset: false
}

export interface PresetDto {
  key: string
  name: string
  description: string
  rules: ConditionRule[]
  universe: ConditionUniverse
  is_preset: true
}

export interface ConditionListResponse {
  presets: PresetDto[]
  items: ConditionDto[]
  notice: string
}

export interface ScanResultItem {
  code: string                      // 국내주식=005930 / 해외주식=AAPL / 코인=KRW-BTC
  name: string
  // 백엔드 condition_engine.classify_symbol 이 판정한 자산군.
  // 'us_stock' 은 지정 종목(universe='custom') 스캔에서만 온다.
  asset: 'stock' | 'us_stock' | 'coin'
  price: number                     // 현재가(최신 종가)
  evidence: Record<string, number>  // 규칙별 근거값 (지표 최신값)
}

export interface ScanResponse {
  generated_at: string
  universe: string
  scanned: number
  excluded: number                  // 데이터 부족으로 정직 제외된 종목 수(§178)
  matched: number
  items: ScanResultItem[]
  notice: string                    // "조건검색 결과는 매수추천이 아닙니다 ..."
  source: { type: 'user' | 'preset' | 'adhoc'; name: string }
  // ↓ 이번 스캔이 **코인 일봉을 실제로 훑었을 때만** 온다(백엔드
  //   `condition_engine.COIN_CANDLE_EXCHANGE`). 국내주식만 훑은 스캔에는 없고,
  //   구버전 서버도 주지 않으므로 optional — 없으면 화면이 줄을 안 그린다(§178).
  coin_exchange?: string
  // ↓ 지정 종목 스캔(universe='custom')일 때만 온다. 구버전 서버는 주지 않으므로 optional.
  requested?: number                // 보낸 종목 수 — scanned 와 다르면 빠진 게 있다
  truncated?: number                // 상한(100)을 넘어 이번에 빠진 종목 수
  unsupported?: ScanUnsupported[]   // 일봉 소스가 없어 훑지 못한 종목 + 사유(§178)
}

/** 훑지 못한 종목 — 조용히 '미충족'으로 넘기지 않고 사유를 그대로 보여준다. */
export interface ScanUnsupported {
  code: string
  name: string
  reason: string
}

/** 고객이 직접 고른 스캔 대상 1종목(관심종목). 백엔드 `ScanSymbolIn` 과 같은 모양. */
export interface ScanSymbol {
  code: string
  name?: string
}

// ── fetch 헬퍼 (인증 헤더 + 401 재발급) ──────────────────────────────────────
//
// ★종전에는 토큰만 붙이고 **401 갈래가 없었다**(2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ′²¹¹ᵃ)★
//   액세스 토큰은 60분짜리다(`config.py:62`). 매매 화면을 한 시간 넘게 켜 두는 것이
//   이 제품의 보통 쓰임인데, 그 뒤 [조건검색]·[조건식 저장]·[보유종목 불러오기] 를
//   누르면 이 파일만 재발급을 안 해 `401: Not authenticated` 로 멎었다 — 같은 초에
//   옆 패널들(`apiFetch` 를 타는 전부)은 조용히 갱신해 멀쩡히 돌고 있었다.
//   `backend.ts:2217` 이 「여기서만 다르면 이 호출만 조용히 로그아웃된 것처럼 굴게
//   된다」고 적어 둔 바로 그 어긋남이다.
// ★던지는 꼴은 한 글자도 안 바꾼다★ `lib/apiErrorText:24` 가 이 `<코드>: <본문>` 형식을
//   읽는다고 못 박아 두었다.
async function condFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await authedFetch(path, init)
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`${res.status}: ${text || res.statusText}`)
  }
  return res.json() as Promise<T>
}

// ── API ──────────────────────────────────────────────────────────────────────
export function listConditions() {
  return condFetch<ConditionListResponse>('/api/condition')
}

export function createCondition(body: {
  name: string
  rules: ConditionRule[]
  universe: ConditionUniverse
  source_preset?: string
}) {
  return condFetch<ConditionDto>('/api/condition', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function updateCondition(id: number, body: {
  name?: string
  rules?: ConditionRule[]
  universe?: ConditionUniverse
}) {
  return condFetch<ConditionDto>(`/api/condition/${id}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  })
}

export function deleteCondition(id: number) {
  return condFetch<{ ok: boolean }>(`/api/condition/${id}`, { method: 'DELETE' })
}

// 스캔 — condition_id(저장 조건식) / preset_key(프리셋) / rules(임시) 중 하나
// `symbols` 를 주면 유니버스(거래대금 상위 200) 대신 **그 종목만** 훑는다.
// 관심종목은 기기 로컬 저장이라 서버가 모르므로 요청이 목록을 실어 보낸다.
export function scanCondition(body: {
  condition_id?: number
  preset_key?: string
  rules?: ConditionRule[]
  universe?: ConditionUniverse
  force?: boolean
  symbols?: ScanSymbol[]
}) {
  return condFetch<ScanResponse>('/api/condition/scan', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

// ── 모의투자 보유종목 (스캔 대상 '내 보유종목') ───────────────────────────────
// ★`/api/paper-trading/portfolio` 를 대신 부르면 안 된다★ 그 경로는 조회하면서
// 대기 주문을 체결시키고 `newly_filled` 를 돌려주는데, 그것을 띄우는 곳은
// 모의투자 화면뿐이다. 조건검색이 부르면 **체결 알림을 삼켜** 고객이 자기
// 지정가 주문 체결을 영영 모르게 된다. 아래 경로는 읽기 전용이다.

/** 보유 1종목. 수량이 음수면 숏(매도) 포지션이다. */
export interface HoldingSymbol {
  code: string
  market: string
  label: string        // 자산군 표기(국내주식·해외주식·코인 원화마켓 …)
  qty: number
  short: boolean
}

/** 훑을 수 없는 보유 — 빼지 않고 사유와 함께 온다(§178). */
export interface HoldingUnsupported extends HoldingSymbol {
  reason: string
}

export interface HoldingsSymbolsResponse {
  symbols: HoldingSymbol[]
  unsupported: HoldingUnsupported[]
  scannable: number
  total: number
}

export function fetchHoldingsSymbols() {
  return condFetch<HoldingsSymbolsResponse>('/api/paper-trading/holdings-symbols')
}

// ── 지표/연산자 메타 (빌더 드롭다운용 — 백엔드 VALID_* 와 정합) ────────────────
export interface ParamMeta { key: string; label: string; def: number }
export interface IndicatorMeta { id: string; label: string; params: ParamMeta[] }

export const INDICATORS: IndicatorMeta[] = [
  { id: 'rsi', label: 'RSI', params: [{ key: 'period', label: '기간', def: 14 }] },
  {
    id: 'macd_hist', label: 'MACD 히스토그램', params: [
      { key: 'fast', label: 'Fast', def: 12 },
      { key: 'slow', label: 'Slow', def: 26 },
      { key: 'signal', label: 'Signal', def: 9 },
    ],
  },
  {
    id: 'ma_cross', label: '이동평균 교차(MA fast−slow)', params: [
      { key: 'fast', label: 'Fast', def: 5 },
      { key: 'slow', label: 'Slow', def: 20 },
    ],
  },
  {
    id: 'bb_pos', label: '볼린저밴드 위치(0~1)', params: [
      { key: 'period', label: '기간', def: 20 },
      { key: 'num_std', label: '표준편차', def: 2 },
    ],
  },
  { id: 'volume_surge', label: '거래량 급증 배율', params: [{ key: 'base', label: '평균일수', def: 20 }] },
  { id: 'momentum', label: '모멘텀(N일 등락률%)', params: [{ key: 'period', label: '기간', def: 5 }] },
  { id: 'price', label: '현재가', params: [] },
  { id: 'change_rate', label: '전일比 등락률(%)', params: [] },
]

export const OPS: { id: string; label: string }[] = [
  { id: '<', label: '< 미만' },
  { id: '>', label: '> 초과' },
  { id: '<=', label: '≤ 이하' },
  { id: '>=', label: '≥ 이상' },
  { id: 'cross_up', label: '상향돌파' },
  { id: 'cross_down', label: '하향돌파' },
]

export function indicatorLabel(id: string): string {
  return INDICATORS.find((i) => i.id === id)?.label ?? id
}

export function opLabel(id: string): string {
  return OPS.find((o) => o.id === id)?.label ?? id
}

// 규칙 1줄 요약 (저장 목록/근거 표기용)
export function ruleSummary(r: ConditionRule): string {
  const p = Object.entries(r.params || {}).map(([k, v]) => `${k}=${v}`).join(',')
  return `${indicatorLabel(r.indicator)}${p ? `(${p})` : ''} ${opLabel(r.op)} ${r.value}`
}
