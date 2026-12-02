// 예약매매 **진입 조건** 한 곳 정의 — 폼·요약·목록이 같은 표를 본다.
//
// 왜 모아 두는가: 여태 데스크톱은 진입 조건을 화면마다 따로 적었다. 등록 폼
// (`ScheduledStrategyPanel`)은 `price_below|price_above|rsi_below|market` 네 개만
// 내주고, 목록(`StrategyRunList`)·요약(`StrategyPanel`)은 "market 이 아니고
// rsi_below 도 아니면 가격 조건" 이라고 단정해 버렸다. 그래서 모바일에서 건
// MACD 골든크로스 전략이 PC 목록에 **`≥ 0`** 으로 보였다 — 조건 이름도 없고,
// 있지도 않은 임계가 0 을 진짜 숫자처럼 보여 준 셈이다.
//
// 백엔드는 `d9e4cf18` 이후 지표 4종을 등록·미리보기 양쪽에서 받는다
// (`alpha-backend/app/api/routes/scheduled_strategy.py`). 모바일
// (`app/scheduled-new.tsx`)은 이미 7종을 다 내준다.

import { scheduledPriceText, scheduledQtyUnit, type MarketplaceStrategyPayload } from '../api/backend'
// ★미리보기 근사 사유의 종가 줄은 ⟪상세의 두 행⟫ 과 같은 판정을 쓴다★ 꺼짐·옛
// 게시본의 `undefined`·국내주식 아님을 가리는 규칙이 이 모듈에 한 벌로 있다 —
// 여기서 다시 쓰면 같은 템플릿에서 행과 고지가 말없이 갈라진다.
import { buyAtCloseRowVerdict } from './marketplaceBuyAtCloseRow'
import { sellAtCloseRowVerdict } from './marketplaceSellAtCloseRow'

export type ScheduledEntryType =
  | 'price_below'
  | 'price_above'
  | 'rsi_below'
  | 'macd_cross_up'
  | 'ma_cross_up'
  | 'bb_lower'
  | 'market'

export interface ScheduledEntrySpec {
  id: ScheduledEntryType
  /** 폼 버튼에 찍는 짧은 이름 */
  button: string
  /**
   * `entry_value` 를 **엔진이 실제로 읽는가.**
   * false 면 입력칸을 내지 않고 0 을 보낸다 — 백엔드도 값을 요구하지 않는다
   * (`_entry_value_guard`). 여기가 어긋나면 등록이 400 으로 거절된다.
   */
  needsValue: boolean
  /** 값 입력칸 placeholder — 무엇을 넣는 칸인지 조건마다 다르다. */
  valuePlaceholder?: string
  /** 조건을 고를 때 값칸에 채워 넣을 기본값(비어 있을 때만). */
  valueDefault?: string
  /** 값이 없는 조건에 대신 띄우는 설명 — 빈칸만 남기지 않는다. */
  hint?: string
}

export const SCHEDULED_ENTRY_TYPES: ScheduledEntrySpec[] = [
  { id: 'price_below', button: '가격이하', needsValue: true, valuePlaceholder: '진입 가격' },
  { id: 'price_above', button: '가격이상', needsValue: true, valuePlaceholder: '진입 가격' },
  {
    id: 'rsi_below',
    button: 'RSI 과매도',
    needsValue: true,
    valuePlaceholder: 'RSI 임계값 (0~100, 예: 30)',
    valueDefault: '30',
    hint: '14일 기준 RSI 가 이 값 밑으로 내려가면 진입합니다.',
  },
  {
    id: 'macd_cross_up',
    button: 'MACD골든',
    needsValue: false,
    hint: 'MACD(12·26·9) 가 시그널선을 상향 돌파하는 봉에 진입합니다. 입력값이 없습니다.',
  },
  {
    id: 'ma_cross_up',
    button: 'MA골든',
    needsValue: true,
    valuePlaceholder: '장기 MA 기간 (5~120, 예: 20)',
    valueDefault: '20',
    hint: '단기 5일선이 아래 장기선을 상향 돌파하면 진입합니다.',
  },
  {
    id: 'bb_lower',
    button: '볼린저하단',
    needsValue: false,
    hint: '볼린저밴드(20·2σ) 하단을 터치하면 진입합니다. 입력값이 없습니다.',
  },
  { id: 'market', button: '즉시', needsValue: false },
]

const BY_ID = new Map<string, ScheduledEntrySpec>(SCHEDULED_ENTRY_TYPES.map((s) => [s.id, s]))

export function scheduledEntrySpec(t: string): ScheduledEntrySpec | undefined {
  return BY_ID.get(t)
}

/** 이 조건이 `entry_value` 를 쓰는가. 모르는 조건은 **쓴다고 보지 않는다**(0 을 보낸다). */
export function scheduledEntryNeedsValue(t: string): boolean {
  return BY_ID.get(t)?.needsValue ?? false
}

/**
 * 이 조건의 `entry_value` 가 ★그 계좌 통화로 세는 «가격»★ 인가.
 *
 * ★왜 한 벌로 뺐나★ 종전에는 `ScheduledStrategyPanel.pickEntryType` 안에 같은 판정이
 * 지역 함수(`isPrice`)로 들어 있었다. 계좌를 바꿀 때 그 값을 비울지 정하는
 * `scheduledAssetSwitchPlan` 도 **같은 판정**을 봐야 하는데, 두 벌로 두면 조건이
 * 하나 늘 때 한쪽만 고쳐져 갈린다.
 *
 * ★가격이 아닌 값은 자산군을 안 탄다★ `rsi_below` 의 30 · `ma_cross_up` 의 20 은
 * 단위 없는 지표 값이라 국내주식 계좌에서든 해외주식 계좌에서든 뜻이 같다.
 * 모르는 조건은 ★가격이라고 보지 않는다★ — 그래야 고객이 적은 값을 추측으로
 * 지우지 않는다(§178).
 */
export function scheduledEntryValueIsPrice(t: string): boolean {
  return t === 'price_below' || t === 'price_above'
}

/**
 * 값이 빈칸·글자·0 일 때 띄울 힌트 — 조건마다 무엇을 넣는 칸인지 짚어 준다.
 *
 * ★모바일 사본과 글자가 같아야 한다★ `alpha-mobile/src/lib/scheduledEntryValue.ts`
 *   `scheduledEntryValueEmptyHint` · `scripts/check_qty_text_parity.py`
 */
export function scheduledEntryValueEmptyHint(t: string): string {
  if (t === 'rsi_below') return 'RSI 임계값 입력 (0~100)'
  if (t === 'ma_cross_up') return '장기 MA 기간 입력 (5~120)'
  return '진입 가격 입력'
}

/**
 * 값이 서버 범위를 벗어났을 때 띄울 문구 — 백엔드 `_entry_value_guard` 의 400
 * 문장 그대로다(`scheduled_strategy.py` — 바이트까지 맞춘다).
 *
 * ★모바일 사본과 글자가 같아야 한다★ `alpha-mobile/src/lib/scheduledEntryValue.ts`
 *   `scheduledEntryValueRangeError` · `scripts/check_qty_text_parity.py`
 */
export function scheduledEntryValueRangeError(t: string, v: number): string | null {
  if (t === 'rsi_below' && v > 100) {
    return 'RSI 임계값은 100 이하여야 합니다. (100 초과는 항상 충족되어 즉시 매수됩니다)'
  }
  if (t === 'ma_cross_up' && (v < 5 || v > 120)) {
    return '장기 이동평균 기간은 5~120 사이여야 합니다.'
  }
  return null
}

/**
 * 등록 전 값 대조 — 백엔드 `_entry_value_guard` 와 **같은 범위**를 본다.
 *
 * 서버가 어차피 막지만, 막히는 걸 [등록]을 눌러야 아는 것과 칸 옆에서 아는 것은
 * 다르다. 특히 범위 밖 값은 예전엔 통과했고 엔진이 **말없이 다른 값으로 바꿔**
 * 돌렸다(MA200 을 걸었다고 믿는 고객에게 MA20 이 돌았다).
 *
 * @returns 문제가 있으면 고객에게 띄울 문구, 없으면 null.
 */
export function scheduledEntryValueError(t: string, raw: string): string | null {
  const spec = BY_ID.get(t)
  if (!spec || !spec.needsValue) return null
  const v = Number(raw)
  if (!raw.trim() || !Number.isFinite(v) || v <= 0) return scheduledEntryValueEmptyHint(t)
  return scheduledEntryValueRangeError(t, v)
}

/**
 * 요약·목록에 찍는 조건 문구. **값을 쓰지 않는 조건에 숫자를 붙이지 않는다** —
 * 붙이면 고객이 있지도 않은 임계값을 읽는다(§178).
 *
 * `assetClass` 를 주면 **가격 조건에만** 통화·자릿수를 붙인다
 * (`scheduledPriceText`). 그 전에는 `toLocaleString()` 뿐이라 기본 3자리에서
 * 잘려 $0.00001234 짜리 코인의 진입가가 **'진입 ≤ 0'** 이었고, 달러 임계가에도
 * 단위가 없었다. RSI·MA 는 가격이 아니므로 숫자 그대로 둔다.
 */
export function scheduledEntryLabel(
  t: string,
  entryValue: number | null | undefined,
  assetClass?: string | null,
): string {
  const v = Number(entryValue ?? 0)
  const price = (x: number) => (assetClass ? scheduledPriceText(x, assetClass) : x.toLocaleString())
  switch (t) {
    case 'market':
      return '즉시 진입'
    case 'price_below':
      return `진입 ≤ ${price(v)}`
    case 'price_above':
      return `진입 ≥ ${price(v)}`
    case 'rsi_below':
      return `RSI ≤ ${v.toLocaleString()}`
    case 'macd_cross_up':
      return 'MACD 골든크로스'
    case 'ma_cross_up':
      return `MA5×${(5 <= v && v <= 120 ? v : 20).toLocaleString()} 골든크로스`
    case 'bb_lower':
      return '볼린저 하단 터치'
    case 'finq_condition':
      // ★값을 붙이지 않는다★ 여기 `entry_value` 는 가격도 임계값도 아니라
      // **조건식 ID**(UserCondition.id) 다. 숫자를 그대로 찍으면 고객이 '진입 12'
      // 를 진입가로 읽는다. 어느 조건식인지는 목록이 이름을 주지 않아 못 적는다.
      return '조건검색식 충족'
    default:
      // 백엔드가 나중에 조건을 더 늘려도 **모르는 이름을 가격 조건으로 단정하지 않는다.**
      return t
  }
}

/**
 * 전략마켓 상세에 찍는 진입 조건 — 바로 위 `scheduledEntryLabel` 과 **같은 표**를 본다.
 *
 * ★왜 한 줄이 더 붙는가★ 마켓 payload 의 `finq_condition` 은 **남의 조건식 ID**다.
 * 복제해도 그 조건식은 내 것이 아니라 재지정이 필요하다 — 마켓에서만 하는 말이다.
 * 그 외에는 내 전략 목록과 한 글자도 다르지 않다.
 *
 * 그 전에는 마켓 상세가 **자기만의 switch** 를 갖고 있어 다섯 종류
 * (market·price_below·price_above·rsi_below·finq_condition)만 알았다. 그래서
 * MACD·MA·볼린저 템플릿의 진입 칸에 **내부 이름 그대로** `macd_cross_up` 이 찍혔고,
 * 가격은 `toLocaleString()` 뿐이라 단위가 없고 기본 3자리에서 잘렸다
 * (0.00001234 → `'0'`). payload 에 `asset_class` 가 들어 있는데 안 쓰고 있었다.
 *
 * ★데스크톱 원본과 갈라지면 안 된다★ `scripts/check_qty_text_parity.py`
 */
export function marketplaceEntryLabel(
  t: string | null | undefined,
  entryValue: number | null | undefined,
  assetClass?: string | null,
): string {
  if (!t) return '-'
  const base = scheduledEntryLabel(t, entryValue, assetClass)
  return t === 'finq_condition' ? `${base} (복제 후 내 조건식으로 재지정 필요)` : base
}

/**
 * 30일 미리보기가 **왜 청산됐는가** 를 고객 말로 적는다.
 *
 * 엔진(`app/engine/scheduled_preview.py`)이 내주는 `exit_reason` 은
 * `take_profit|stop_loss|trailing_stop|open_position` — **내부 이름**이다.
 * 데스크톱은 이 표를 갖고 있었지만 폰 등록 화면(`app/scheduled-new.tsx`)은
 * 원문을 괄호에 그대로 찍어, 폰 고객만 청산 사유를 `(take_profit)` 로 읽었다.
 *
 * ★모르는 사유를 지우지 않는다★ 표에 없으면 원문 그대로 남긴다 — 빈칸으로
 * 만들면 고객은 무엇 때문에 잘렸는지 영영 못 본다(§178).
 * ★폼에 있는 이름 그대로 적는다★ '트레일링 스탑' 은 등록 폼의 토글 이름이다.
 * ★데스크톱 원본과 갈라지면 안 된다★ `scripts/check_qty_text_parity.py`
 */
export function scheduledPreviewExitLabel(reason: string | null | undefined): string {
  const table: Record<string, string> = {
    take_profit: '목표가 도달(TP)',
    stop_loss: '손절가 도달(SL)',
    trailing_stop: '트레일링 스탑',
    expired: '유효기간 만료',
    open_position: '미청산(보유 중)',
  }
  if (!reason) return '-'
  return table[reason] ?? reason
}

/**
 * 과거 성과 미리보기(백테스트) 엔진이 **실제로 계산할 수 있는** 진입 조건 다섯.
 * 백엔드 `app/services/backtest/engine.py:_VALID_ENTRY_TYPES` 와 같은 목록이고,
 * 여기 없는 조건(MACD·MA·볼린저·조건검색식)은 요청을 만들 때 `market` 으로 바뀐다.
 * ★그 사실을 화면에 밝히는 것이 아래 `templateSimApproxNotes` 다★ — 목록만 늘리고
 * 문구를 안 늘리면 고객은 다시 '내 전략의 성과' 라고 믿는다.
 */
export const BACKTEST_SIM_ENTRY_TYPES = ['market', 'price_below', 'price_above', 'rsi_below', 'rsi_above']

/**
 * 조건식 템플릿 미리보기가 쓰는 **청산 규칙**. 조건식은 살 때를 찾는 검색기라
 * 익절·손절이 없는데, 미리보기는 사고 파는 것을 흉내내야 숫자가 나온다.
 * 백엔드 `engine.py` 기본값(`DEFAULT_TARGET_PROFIT_PCT` 5.0 · `DEFAULT_STOP_LOSS_PCT` 3.0)과
 * 같은 값이고, ★요청에 명시해 보낸다★ — 기본값에 기대면 백엔드 기본값이 바뀌는 날
 * 화면 문구와 실제로 돌아간 규칙이 말없이 갈라진다.
 * ★그 가정을 화면에 밝히는 것이 아래 `templateSimApproxNotes` 의 조건식 분기다★
 */
export const CONDITION_SIM_EXIT = { takeProfitPct: 5, stopLossPct: 3 }

/**
 * 마켓 템플릿 미리보기에 **실어 보낼** 보유선(%). 안 보낼 값이면 0.
 *
 * ★왜 필요한가★ 보유선은 미리보기 엔진이 **이미 계산한다**
 * (`backtest/engine.py` `_hold_line_pct` · `hold_line_pct > 0` 이면 손절선을
 * 배타적으로 대체). 그런데 마켓 상세의 [과거 성과 미리보기]는 그 값을 요청에
 * 안 실어 보내서, 보유선 -5% 로 만든 템플릿의 성과를 **손절 -1.5%** 로 돌린
 * 결과로 보여줬다 — 승률·수익률·MDD 가 전부 다른 전략의 숫자다. 등록 폼
 * 미리보기(`StrategyForm.buildBacktestRequest`)는 이미 싣고 있었다.
 *
 * ★등록할 수 없는 보유선은 안 보낸다★ 범위는 등록 스키마·엔진과 같은 0.1~90 이다.
 * 벗어난 값(구버전 행·직접 DB 수정)을 그대로 보내면 엔진이 `BacktestError` 로
 * 거절해 **미리보기 자체가 안 열린다** — 그 경우 0 을 돌려주고 보유선은 계산에
 * 안 들어갔다고 아래 `templateSimApproxNotes` 가 그대로 말한다(§178).
 *
 * ★모바일 사본과 갈라지면 안 된다★ `scripts/check_qty_text_parity.py`
 */
export function templateSimHoldLinePct(p: MarketplaceStrategyPayload | null | undefined): number {
  const v = Math.abs(Number(p?.hold_line_pct))
  if (!(v > 0)) return 0
  if (v < 0.1 || v > 90) return 0
  return v
}

/**
 * 마켓 상세의 **아래쪽 선 두 행**(손절선·보유선) — 엔진이 실제로 어느 선에서 끊는지 밝힌다.
 *
 * ★왜 필요한가(2026-08-27 코드 실측)★ 엔진은 보유선이 0보다 크면 손절선을
 * **평가조차 하지 않는다** — `scheduled_strategy_engine.py:541-545`
 *   `if hold_line and hold_line > 0: ...` / `elif change_pct <= -abs(stop_loss_pct or 999)`.
 * 그런데 마켓 상세는 `손절선 -2%` 와 `보유선 -5% (손절선 대체)` 를 **나란히** 찍었다 —
 * 두 행이 똑같이 살아 있는 선처럼 보인다. 예약매매 목록은 `2da07533` 에서 한 줄
 * (`TP +2% / 보유선 -5%`)로 합쳤으므로, 같은 전략을 마켓에서 보는 고객과 목록에서
 * 보는 고객이 **다른 모양**을 본다. 얼마에서 끊기는지를 헷갈리게 하는 자리라 돈이 걸려 있다.
 *
 * ★`!= null` 이 아니라 `> 0` 이다★ 0·음수로 저장된 보유선에서는 엔진이 손절선으로
 * 되돌아간다(구버전 행·직접 DB 수정). 그 행은 안 도는 선이라고 말한다.
 * ★저장된 숫자를 손대지 않는다★ 행을 숨기지도 않는다 — 복제하면 그 값이 폼에 실린다.
 * ★보유선을 안 쓴 템플릿(대부분)은 한 글자도 안 바뀐다★
 *
 * ★모바일 사본과 갈라지면 안 된다★ `scripts/check_qty_text_parity.py`
 */
export function templateCutRows(p: MarketplaceStrategyPayload): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = []
  const holdRuns = Number(p.hold_line_pct) > 0
  if (p.stop_loss_pct != null) {
    const sl = `-${Math.abs(Number(p.stop_loss_pct))}%`
    rows.push({ label: '손절선', value: holdRuns ? `${sl} (보유선이 있어 이 선은 쓰이지 않습니다)` : sl })
  }
  if (p.hold_line_pct != null) {
    const hl = `-${Math.abs(Number(p.hold_line_pct))}%`
    rows.push({ label: '보유선', value: holdRuns ? `${hl} (손절선 대신 이 선에서 끊습니다)` : `${hl} (엔진이 이 선을 쓰지 않습니다 — 손절선으로 끊습니다)` })
  }
  return rows
}

/**
 * 전략마켓 [📊 과거 성과 미리보기]가 **템플릿과 다르게 돌린 부분**을 사람 말로 낸다.
 *
 * ★왜 필요한가(§178)★ 미리보기는 엔진이 모르는 설정을 **말없이 근사**해 왔다.
 * `macd_cross_up`·`ma_cross_up`·`bb_lower`·`finq_condition` 은 전부 `market`(포지션이
 * 없으면 곧바로 진입)로 떨어지고, 익절·손절이 비면 2%/1.5% 로 채워지고, 트레일링·
 * 절반매도·보유선은 아예 계산에 안 들어간다. 코드 주석에는 "참고 통계" 라고 적혀
 * 있었지만 **화면에는 그 말이 없었다** — 고객은 'MACD 골든크로스 전략의 과거 성과'
 * 를 본다고 믿고 복제한다. 진입 시점이 다르면 승률·손익이 전부 달라진다.
 *
 *
 * ★조건식 템플릿(`templateType==='condition'`)★ 은 살 때를 찾는 검색기라 파는 규칙이
 * 없다. 그래도 미리보기는 사고 파는 것을 흉내내야 숫자가 나오므로 `CONDITION_SIM_EXIT`
 * 를 가정으로 쓴다 — 그 가정을 밝히지 않으면 고객은 '이 조건식의 성과' 로 읽는다.
 * ★숫자는 손대지 않는다★ 백엔드가 준 결과를 그대로 두고 **무엇이 무엇으로 바뀌었는지
 * 사유만** 붙인다. 근사가 없으면 빈 배열이라 화면에 아무것도 안 뜬다.
 *
 * ★데스크톱 원본과 갈라지면 안 된다★ `scripts/check_qty_text_parity.py`
 */
export function templateSimApproxNotes(
  p: MarketplaceStrategyPayload | null | undefined,
  templateType?: string | null,
): string[] {
  if (templateType === 'condition') {
    return [`조건식은 **살 때를 찾는 검색기** 라 파는 규칙이 없습니다. 미리보기는 조건에 걸린 날 사서 **+${CONDITION_SIM_EXIT.takeProfitPct}% 에 익절 · -${CONDITION_SIM_EXIT.stopLossPct}% 에 손절** 했다고 가정하고 돌렸습니다 — 아래 승률·수익률은 그 가정의 결과이며 조건식 자체의 성과가 아닙니다. 기간이 끝날 때까지 둘 다 안 닿은 매수는 마지막 종가로 청산('기간종료')합니다.`]
  }
  if (!p) return []
  const notes: string[] = []
  const t = p.entry_condition_type
  if (t && !BACKTEST_SIM_ENTRY_TYPES.includes(t)) {
    notes.push(`진입 조건 '${scheduledEntryLabel(t, p.entry_value, p.asset_class)}' 은 미리보기 엔진이 아직 계산하지 못해 **시장가(포지션이 없으면 곧바로 진입)** 로 바꿔 돌렸습니다. 진입 시점이 달라 아래 수치는 이 진입 조건의 성과가 아닙니다.`)
  }
  // 보유선이 실려 가면 엔진이 그 선으로 끊는다 — 손절선은 **아예 쓰이지 않으므로**
  // 손절선이 빈 템플릿이어도 '기본값 -1.5% 로 채웠다' 고 말하지 않는다(안 쓰인 값의
  // 기본값을 말하면 그게 거짓말이다). 등록 폼 미리보기와 같은 규칙이다.
  const holdLineRuns = templateSimHoldLinePct(p) > 0
  // 목표선이 **음수**로 저장된 템플릿 — 미리보기 요청은 `Math.abs` 로 부호를 떼고 보낸다.
  // 실엔진의 익절에는 `abs` 가 **없어**(`scheduled_strategy_engine.py:536` 의
  // `change_pct >= (take_profit_pct or 999)`) 음수 목표는 평단(0%)에서 이미 참이라
  // **진입 직후** 끊는다. 부호를 그대로 실어 보내도 같아지지 않는다 — 미리보기 엔진은
  // `tp_pct > 0` 일 때만 목표가를 잡아(`backtest/engine.py` `_simulate`) 익절이 아예
  // 안 걸린 결과가 나온다. 그래서 **숫자는 손대지 않고** 무엇으로 바꿔 돌렸는지만 말한다(§178).
  // ★손절선에는 이 말을 붙이지 않는다★ 실엔진이 `-abs(stop_loss_pct or 999)` 로 평가하므로
  // 아래쪽 선에서는 `Math.abs` 가 사실과 같다.
  const tpNum = Number(p.take_profit_pct)
  if (tpNum < 0) notes.push(`목표선이 **${tpNum}%** 로 저장된 템플릿입니다(평단 아래). 미리보기는 부호를 떼고 **+${Math.abs(tpNum)}% 에 익절**한 것으로 돌렸습니다 — 아래 승률·수익률은 이 템플릿의 성과가 아닙니다. 실엔진은 목표선이 음수면 평단(0%)에서 이미 익절 조건을 만족해 **진입 직후 그 자리에서 청산**합니다.`)
  if (!(Math.abs(Number(p.take_profit_pct)) > 0)) notes.push('목표선(익절)이 템플릿에 없어 기본값 +2% 로 채워 돌렸습니다.')
  if (!(Math.abs(Number(p.stop_loss_pct)) > 0) && !holdLineRuns) notes.push('손절선이 템플릿에 없어 기본값 -1.5% 로 채워 돌렸습니다.')
  // #8 자동보유선 — 실엔진은 이 전략에서 목표선(익절)·절반매도·트레일링을 **평가조차 안 한다**
  // (`scheduled_strategy_engine.py:3002~3030` 이 매 폴링 `return` 한다 — 병행하는 것은 하드 손절뿐).
  // 미리보기 엔진은 그 계단식 익절을 아예 모른다(`services/backtest/engine.py` 가 읽는 것은
  // 익절·손절·보유선·DCA 넷뿐이고 `auto_hold` 가 0건이다) — 그래서 **목표선에서 한 번에 전량 청산**한
  // 결과가 나온다. ★숫자는 손대지 않고 무엇으로 바꿔 돌렸는지만 말한다★ 등록 폼(`formSimApproxNotes`)
  // 에는 같은 문장이 이미 있었고 **마켓 상세에만 없었다.** 2026-09-03 이전에 공유된 템플릿은 이 칸이
  // `undefined` 라 침묵한다 — 켜지지 않은 전략을 켜졌다고 하지 않는다(§178).
  const autoHoldTp = Math.abs(Number(p.take_profit_pct)) || 2
  if (p.auto_hold_enabled === true) notes.push(`보유선 **자동보유선**(고점에서 계단식으로 비중을 줄이며 익절)은 미리보기 엔진에 없습니다 — 목표선 **+${autoHoldTp}% 에서 한 번에 전량 청산**했다고 돌렸습니다. 실엔진은 이 전략에서 그 목표선을 평가하지 않습니다 — 손절만 병행합니다.`)
  const ignored: string[] = []
  if (p.trailing_arm_pct != null && p.trailing_distance_pct != null) ignored.push('트레일링')
  if (p.half_sell_pct != null) ignored.push('절반매도')
  if (p.hold_line_pct != null && !holdLineRuns) ignored.push('보유선')
  if (ignored.length > 0) notes.push(`${ignored.join(' · ')} 설정은 미리보기 엔진에 없어 계산에 넣지 않았습니다 — 고정 익절·손절로만 돌렸습니다.`)
  // ★분할 매수/매도(TWAP)★ 마켓 상세는 이 네 칸을 **읽어서 표에 찍고 있다**
  // (마켓 상세의 설정 표가 적는 「분할매수 N회 · M초 간격」) — 그런데
  // 같은 창의 미리보기는 그것을 **아예 모른다**(`services/backtest/engine.py` 의
  // `split` 은 홀드아웃 `split_date` 뿐이고 TWAP 분할은 0건 · 미리보기 요청에도
  // 그 네 칸이 없다). ⇒ 분할을 켠 템플릿을 받아 가는 고객이
  // ⟪한 가격에 한 번에 사고 한 번에 판⟫ 승률·수익률을 그 템플릿의 성적으로 읽었다.
  // 등록 폼(`formSimApproxNotes`)에는 같은 문장이 **이미 있었고 마켓 상세에만 없었다**
  // (자동보유선도 같은 꼴로 늦게 따라붙었다).
  // ★실엔진★ `scheduled_strategy_engine.py:3615 _split_buy_tranche()` 가 1회 투입금을
  // `entry_size_value / count` 로 쪼개 사며 조각마다 평단을 가중평균으로 다시 쓰고,
  // 조각이 남은 동안 상태는 `"entering"` 이라 익절·손절·트레일링을 **한 번도 평가하지
  // 않는다**(`:4693` 갈래가 다음 조각만 보고 `return`). 분할매도도 전량 청산 대신
  // `total_qty / remaining_tranches` 를 간격마다 그때의 시장가로 내보낸다(`:3786`·`:3972`).
  // ★침묵하는 회★ 두 칸이 1 이하거나 `undefined` 인 템플릿(2026-09 이전에 공유된
  // 템플릿에는 이 칸이 없다 — 켜지지 않은 것을 켜졌다고 하지 않는다 · §178) ·
  // 조건식 템플릿(맨 앞에서 한 줄만 돌려주고 끝난다).
  // ★간격은 **양수일 때만** 적는다★ 값이 없는 템플릿에 「0초 간격」 이라고 쓰면
  // 모르는 것을 단정하는 것이다 — 설정 표는 칸을 채워야 해서 `?? 0` 을
  // 쓰지만 이 문장은 비워 둔다.
  const splitInterval = (v: unknown) => (Number(v) > 0 ? `(${Number(v)}초 간격)` : '')
  const splits: string[] = []
  const splitBuy = Number(p.split_buy_count)
  const splitSell = Number(p.split_sell_count)
  if (splitBuy > 1) splits.push(`분할매수 ${splitBuy}회${splitInterval(p.split_buy_interval_sec)}`)
  if (splitSell > 1) splits.push(`분할매도 ${splitSell}회${splitInterval(p.split_sell_interval_sec)}`)
  if (splits.length > 0) {
    // ★켠 쪽만 말한다★ 매도만 나누는 템플릿에 「마지막 조각이 들어가기 전까지…」 를
    // 붙이면 없는 어긋남을 만드는 것이다 — 그 문장은 **매수 분할** 의 사실이다(§178).
    const entering = splitBuy > 1
      ? ' 실엔진은 1회 투입금을 조각으로 나눠 사며 조각마다 평단을 다시 잡고, **마지막 조각이 들어가기 전까지는 익절·손절을 평가하지 않습니다**.'
      : ''
    notes.push(`**${splits.join(' · ')}** 는 미리보기 엔진에 없습니다 — **한 가격에 한 번에 전량 체결**했다고 돌렸습니다. 아래 진입가·청산가·승률은 이 템플릿의 성과가 아닙니다.${entering}`)
  }
  // ★종가매수·종가 청산★ 이 창은 두 칸을 **읽어서 행으로 이미 세우고 있다**
  // (상세의 「종가매수」·「종가매도」 행 — `ccb05b233` 부터 `buy_at_close`·
  // `sell_at_close`·`close_time_kst` 가 게시본에 온다). 그런데 같은 창의 미리보기는
  // 그 개념을 **아예 모른다** — `app/services/backtest/` 의 `at_close`·`close_time`
  // grep 이 ★0건★ 이고(2026-10-14 에 셌다) 미리보기 요청에도 그 칸이 없다.
  // ⇒ 「마감에 전량 청산」 이 규칙의 전부인 데이트레이딩 템플릿을 받아 가는 고객이
  // ⟪며칠이고 들고 있은⟫ 승률·수익률을 그 템플릿의 성적으로 읽었다.
  // 등록 폼(`formSimApproxNotes` 의 `closes` 줄)에는 같은 문장이 **이미 있었고
  // 마켓 상세에만 없었다** — 분할·자동보유선과 같은 꼴로 늦게 따라붙었다.
  // ★실엔진★ 종가 청산은 마감 시각이 지나면 **시장가로 전량 청산**한다
  // (`scheduled_strategy_engine.py:4767` — 익절·손절보다 **먼저** 서고 `return`) ·
  // 종가매수는 **진입 조건을 보지 않고** 마감~+15분 창에서 시장가로 산다(`:4468`).
  // ★도는 회만 말한다★ 판정은 바로 위 행과 **같은 짝 모듈**에 맡긴다 — 꺼짐 ·
  // 옛 게시본의 `undefined` · 국내주식이 아님(엔진의 두 문에 `asset_class == "stock"`
  // 이 있다)은 그 모듈이 이미 가린다. 국내주식이 아닌 템플릿에서는 엔진이 이 값을
  // **무시하므로** 미리보기와 어긋나지 않는다 — 없는 어긋남을 만들지 않는다(§178).
  // 게시본에 자산군이 없는 회(`unknown`)도 침묵한다 — 도는지 모르는 채 다르다고
  // 적으면 모르는 것을 단정하는 것이다(자산군은 두 칸과 **같은** 화이트리스트에
  // 있어 둘이 함께 빠지지 않는다 · `marketplace.py` `STRATEGY_SETTING_FIELDS`).
  // ★시각은 적지 않는다★ 몇 시에 도는가는 바로 위 행이 이미 말한다.
  const closes: string[] = []
  const closeRow = { assetClass: p.asset_class, closeTimeKst: p.close_time_kst }
  if (buyAtCloseRowVerdict({ ...closeRow, buyAtClose: p.buy_at_close }).kind === 'runs') closes.push('종가매수')
  if (sellAtCloseRowVerdict({ ...closeRow, sellAtClose: p.sell_at_close }).kind === 'runs') closes.push('종가매도')
  if (closes.length > 0) notes.push(`**${closes.join(' · ')}** 는 미리보기 엔진에 없습니다 — 조건에 닿은 날의 가격으로 사고팔았다고 돌렸습니다. 아래 보유기간·승률·수익률은 이 템플릿의 성과가 아닙니다.`)
  // ★최대 반복 횟수★ 이 창은 「반복매매 사용/사용안함」 한 줄만 적고 **몇 바퀴인가는
  // 한 글자도 없다**(상세 설정 표의 반복매매 행) — 그런데 그 수는 게시본에 **실려 온다**
  // (`marketplace.py` `STRATEGY_SETTING_FIELDS:79` 의 `recursive_max_cycles`) 라
  // 복제하면 그 한도까지 함께 등록된다. 그런데 같은 창의 미리보기는 그 한도를
  // **아예 모른다** — `app/services/backtest/` 의 `recursive`·`cycle` grep 이 ★0건★
  // 이다(2026-10-14 에 셌다) ⇒ 조회 구간 안에서 조건을 만날 때마다 ⟪횟수 제한 없이⟫
  // 다시 진입한 성적이다. ⇒ 「3바퀴에서 끝나는 전략」 을 받아 가는 고객이 ⟪수십 바퀴
  // 돈⟫ 거래수·누적 수익률을 그 템플릿의 성적으로 읽었다.
  // ★실엔진★ 청산할 때마다 `cycle_count` 를 올리고
  // `s.recursive_max_cycles and s.cycle_count >= s.recursive_max_cycles` 면
  // **재무장하지 않는다**(`scheduled_strategy_engine.py:4887`).
  // 등록 폼(`formSimApproxNotes`)에는 같은 문장이 **이미 있었고 마켓 상세에만
  // 없었다** — 분할·종가와 같은 꼴로 늦게 따라붙었다.
  // ★침묵하는 회★ `recursive` 가 `true` 가 아닌 회(`false` 는 첫 갈래가 이미 말하고,
  //   옛 게시본의 `undefined` 는 도는지 모르는 채 다르다고 적지 않는다) ·
  //   0·`undefined`·숫자로 안 읽히는 값(0 은 ⟪만료까지 무제한⟫ 이라 두 쪽이 같은
  //   규칙이다 — 없는 어긋남을 만들지 않는다 · §178) · 조건식 템플릿(맨 앞에서
  //   한 줄만 돌려주고 끝난다).
  // ★1회도 말한다★ 실엔진은 `1 >= 1` 로 첫 청산에서 끝내는데 미리보기는 계속
  //   재진입한다 — 여기서 가장 크게 어긋나는 회다(등록 폼도 `cycSent > 0` 이다).
  // ★게시본의 수를 손대지 않는다★ 서버가 `ge=0, le=100` 으로 받은 값이라 깎거나
  //   반올림할 것이 없다(등록 폼의 `formSentRecursiveMaxCycles` 는 ⟪입력칸⟫ 용이다).
  if (p.recursive === false) {
    notes.push('반복매매를 쓰지 않는 템플릿이지만 미리보기는 조건을 만날 때마다 다시 진입합니다 — 거래수가 실제보다 많습니다.')
  } else if (p.recursive === true) {
    const cyc = Number(p.recursive_max_cycles)
    if (Number.isFinite(cyc) && cyc > 0) notes.push(`**최대 반복 횟수 ${cyc}회** 는 미리보기 엔진에 없습니다 — 미리보기는 조건을 만날 때마다 **횟수 제한 없이** 다시 진입했습니다. 이 템플릿은 **${cyc}번째 청산에서 끝납니다** — 아래 거래수·누적 수익률이 실제보다 많을 수 있습니다.`)
  }
  return notes
}

/**
 * 전략 등록 폼이 익절·손절을 **비워 뒀을 때** 미리보기가 채워 넣는 값.
 *
 * ★왜 상수인가★ `StrategyForm.buildBacktestRequest` 가 `|| 2` · `|| 1.5` 로 채워
 * 보내고, 아래 `formSimApproxNotes` 가 "기본값 +2% 로 채워 돌렸습니다" 라고 적는다.
 * 두 곳이 각자 숫자를 들고 있으면 한쪽만 바뀌는 날 **화면 문구와 실제로 돌아간
 * 규칙이 말없이 갈라진다**(조건식 미리보기가 실제로 그랬다 — `b2ecb9e5`).
 * ※ 등록(`handleSave`)의 기본값과 같은 값이지만 그쪽은 실주문 경로라 손대지 않는다.
 */
export const FORM_SIM_DEFAULT_EXIT = { takeProfitPct: 2, stopLossPct: 1.5 }

/** `formSimApproxNotes` 입력 — 전략 등록 폼의 현재 입력값(폼 화면의 이름 그대로). */
export interface FormSimSettings {
  targetPct: number          // 목표선 %
  stopLossPct: number        // 손절선 %
  holdLineMode: string       // 보유선: 목표가보유선 · 손절선사용 · 자동보유선
  holdLinePct: number        // 보유선 값(목표가보유선일 때)
  holdQtyPct: number         // 보유수량 % — 100 미만이면 절반익절
  dcaTiers: number           // 매수전략 회차
  dcaDropPct: number         // 매수전략 하락폭 %
  splitBuyCount: number      // 분할매수 횟수
  splitSellCount: number     // 분할매도 횟수
  buyAtClose: boolean        // 종가매수(국내주식)
  sellAtClose: boolean       // 종가매도(국내주식)
  expiresInDays: number      // 만료 일수
  recursive: boolean         // 반복매매
  /**
   * 「최대 반복 횟수」 입력칸(문자열). ★안 넘기면 침묵한다★ `undefined` 는
   * ⟪고객이 0 을 적었다⟫ 가 아니라 ⟪부르는 쪽이 이 칸을 안 넘겼다⟫ 다 —
   * 형제 칸들(`FormSaveSettings` 의 만료·분할)과 같은 규칙이다.
   */
  recursiveMaxCycles?: number | string | null
}

/**
 * 전략 등록 폼의 [📊 과거 성과 미리보기]가 **폼 설정과 다르게 돌린 부분**을 사람 말로 낸다.
 *
 * ★왜 필요한가(§178)★ 미리보기 요청(`buildBacktestRequest`)이 엔진에 보내는 것은
 * **진입 · 익절 · 손절 · 물타기(DCA) 넷뿐**이다(엔진이 읽는 것도 그것뿐 —
 * `backtest/engine.py:493-510`). 그런데 폼에는 보유선(목표가보유선·자동보유선) ·
 * 보유수량(절반익절) · 분할매수/분할매도 · 종가매수/종가매도 · 만료 · 반복매매가
 * 있고, 이것들은 **한 줄도 안 실려 간다.** 고객은 자기가 켜 둔 자동보유선까지 반영된
 * '내 전략의 과거 성과' 로 읽는다 — 실제로는 목표선에서 한 번에 다 판 결과다.
 * 마켓 템플릿(`templateSimApproxNotes`)에는 이미 같은 경고가 붙어 있는데
 * **자기 전략을 등록하는 화면에만 없었다.**
 *
 * ★숫자는 손대지 않는다★ 백엔드가 준 승률·수익률·MDD 를 그대로 두고 **무엇이
 * 무엇으로 바뀌어 돌아갔는지 사유만** 붙인다. 근사가 없으면 빈 배열이라 아무것도 안 뜬다.
 * ★폼에 있는 이름 그대로 적는다★ '트레일링' 같은 내부 이름으로 적으면 고객이
 * 자기 화면에서 그 설정을 못 찾는다.
 */
export function formSimApproxNotes(s: FormSimSettings): string[] {
  const notes: string[] = []
  const tp = Math.abs(Number(s.targetPct))
  const sl = Math.abs(Number(s.stopLossPct))
  const usedTp = tp > 0 ? tp : FORM_SIM_DEFAULT_EXIT.takeProfitPct

  // 목표가보유선은 이제 엔진이 **직접 계산한다**(`backtest/engine.py` hold_line_pct) —
  // 손절선을 배타적으로 대체하므로 손절선은 아예 쓰이지 않는다. 그래서 손절선이
  // 비었다는 경고도 붙이지 않는다(안 쓰인 값의 기본값을 말하면 그게 거짓말이다).
  const holdLine = Math.abs(Number(s.holdLinePct))
  const holdLineRuns = s.holdLineMode === '목표가보유선' && holdLine > 0
  if (!(tp > 0)) notes.push(`목표선이 비어 있어 미리보기는 기본값 **+${FORM_SIM_DEFAULT_EXIT.takeProfitPct}%** 로 채워 돌렸습니다.`)
  if (!(sl > 0) && !holdLineRuns) notes.push(`손절선이 비어 있어 미리보기는 기본값 **-${FORM_SIM_DEFAULT_EXIT.stopLossPct}%** 로 채워 돌렸습니다.`)

  if (s.holdLineMode === '자동보유선') {
    notes.push(`보유선 **자동보유선**(고점에서 계단식으로 비중을 줄이며 익절)은 미리보기 엔진에 없습니다 — 목표선 **+${usedTp}% 에서 한 번에 전량 청산**했다고 돌렸습니다.`)
  }

  const holdQty = Number(s.holdQtyPct)
  if (s.holdLineMode !== '자동보유선' && holdQty > 0 && holdQty < 100) {
    notes.push(`**보유수량 ${holdQty}%**(목표 도달 시 절반익절)는 미리보기 엔진에 없습니다 — 목표선에서 **전량 청산**했다고 돌렸습니다.`)
  }

  const tiers = Math.round(Number(s.dcaTiers)) || 1
  if (tiers > 1 && !(Math.abs(Number(s.dcaDropPct)) > 0)) {
    notes.push(`매수전략이 **${tiers}차**까지 물타기하도록 돼 있지만 **하락폭이 0%** 이라 미리보기는 물타기 없이 1차만 돌렸습니다.`)
  }

  // ★이 줄의 수는 ⟪실리는 값⟫ 이어야 한다(§178 · 2026-10-08)★ 종전에는 여기에
  // `Math.round(Number(..)) || 1`(입력칸 원값을 정수로만 다듬은 수)을 적었다 — 「50」 을
  // 넣으면 등록은 상한에 깎인 ★20회★ 인데 이 문장은 「**분할매도 50회** 는 미리보기
  // 엔진에 없습니다」 라고 적어 ⟪등록되지 않는 횟수⟫ 를 고객의 전략으로 가리켰다.
  // 「만료」 칸과 ★같은 꼴★ 이고, 깎여 실린다는 사실은 폼의 경고 상자
  // (`formSaveNormalizeNotes`)가 적는다 — 1~20 정수를 적은 고객의 화면은 그대로다.
  const splits: string[] = []
  const sb = formSentSplitCount(s.splitBuyCount)
  const ss = formSentSplitCount(s.splitSellCount)
  if (sb > 1) splits.push(`분할매수 ${sb}회`)
  if (ss > 1) splits.push(`분할매도 ${ss}회`)
  if (splits.length > 0) notes.push(`**${splits.join(' · ')}** 는 미리보기 엔진에 없습니다 — **한 번에 전량 체결**했다고 돌렸습니다.`)

  const closes: string[] = []
  if (s.buyAtClose) closes.push('종가매수')
  if (s.sellAtClose) closes.push('종가매도')
  if (closes.length > 0) notes.push(`**${closes.join(' · ')}** 는 미리보기 엔진에 없습니다 — 조건에 닿은 날의 가격으로 사고팔았다고 돌렸습니다.`)

  const days = Math.round(Number(s.expiresInDays)) || 0
  // ★「실제 전략은」 다음은 ⟪실리는 값⟫ 이어야 한다(§178 · 2026-10-08)★ 종전에는 이
  // 자리에도 `days`(입력칸 원값)를 적었다 — 「45」 를 넣으면 등록은 상한에 깎인
  // ★30일★ 인데 이 문장은 「실제 전략은 등록 후 45일이 지나면 끝납니다」 라고 적었다.
  // 미리보기 이야기가 아니라 ⟪실제 전략⟫ 이야기라고 제 입으로 말하는 문장이라
  // 그 수가 틀리면 고객은 전략이 끝난 뒤에도 돌고 있다고 믿는다.
  // 앞의 「만료 N일」 은 ★고객이 적은 수★ 그대로 둔다 — 어느 칸 이야기인지 가리키는
  // 말이고, 둘이 다르다는 사실은 폼의 경고 상자(`formSaveNormalizeNotes`)가 적는다.
  const daysSent = formSentExpiresInDays(s.expiresInDays)
  if (days > 0) notes.push(`**만료 ${days}일** 은 미리보기에 없습니다 — 조회 구간 전체를 돌렸습니다. 실제 전략은 등록 후 ${daysSent}일이 지나면 끝납니다.`)

  if (!s.recursive) {
    notes.push(`반복매매를 **사용안함** 으로 뒀지만 미리보기는 조건을 만날 때마다 다시 진입합니다 — 아래 거래수가 실제보다 많습니다.`)
  } else if (s.recursiveMaxCycles !== undefined && s.recursiveMaxCycles !== null) {
    // ★반복매매를 ⟪켠⟫ 회는 이 줄이 0곳이었다 — 세어 보고 적는다(§178 · 2026-10-14)★
    //   ⑴ 미리보기 엔진에 사이클 한도가 ★0건★ 이다(`app/services/backtest/` 의
    //     `recursive`·`cycle` grep 0건) ⇒ 조회 구간 안에서 조건을 만날 때마다
    //     ⟪횟수 제한 없이⟫ 다시 진입한 성적이다.
    //   ⑵ 실엔진은 청산할 때마다 `cycle_count` 를 올리고
    //     `cycle_count >= recursive_max_cycles` 면 ★재무장하지 않는다★
    //     (`scheduled_strategy_engine.py:4887`) ⇒ 「3바퀴」 를 적어 둔 고객이
    //     읽은 수는 ⟪훨씬 많이 돈 전략⟫ 의 수였다.
    //   ⑶ 「사용안함」 갈래는 2026-09 부터 이 말을 하고 있었다 — ★켠 회만★ 입을 다물었다.
    // ★0(무제한)은 침묵한다★ 그 회에는 두 쪽이 같은 규칙이다 — 없는 어긋남을 만들지 않는다.
    // ★수는 ⟪실리는 값⟫ 이다★ 「101」·「2.5」 를 적어도 등록되는 수를 적는다
    //   (형제 「만료」·「분할」 줄과 같은 꼴 — `formSentRecursiveMaxCycles` 한 벌).
    const cycSent = formSentRecursiveMaxCycles(s.recursiveMaxCycles)
    if (cycSent > 0) {
      notes.push(`**최대 반복 횟수 ${cycSent}회** 는 미리보기 엔진에 없습니다 — 미리보기는 조건을 만날 때마다 **횟수 제한 없이** 다시 진입했습니다. 실제 전략은 **${cycSent}번째 청산에서 끝납니다** — 아래 거래수가 실제보다 많을 수 있습니다.`)
    }
  }

  return notes
}

/**
 * 경고 문구의 `**굵게**` 표시를 화면이 그릴 수 있는 조각으로 자른다.
 *
 * ★왜★ 위 `templateSimApproxNotes` 는 고객이 놓치면 안 되는 부분
 * (**시장가로 바꿔 돌렸습니다** · **+5% 익절 · -3% 손절**)을 마크다운 굵게로
 * 적어 놨는데, 화면은 `<li>{n}</li>` · `<Text>{n}</Text>` 로 **평문**을 찍는다.
 * 그래서 별표 네 개가 고객 눈에 **그대로** 보였다 — 강조는 사라지고 문구만
 * 지저분해졌다(`8cc2d9fb` 가 문구를 만든 첫날부터 그랬다).
 *
 * ★문구도 숫자도 손대지 않는다★ 자르기만 한다. 별표가 없으면 통짜 한 조각이라
 * 화면은 지금과 똑같이 그린다. 짝이 안 맞는 별표(`**` 하나)도 그대로 둔다 —
 * 없는 강조를 지어내지 않는다.
 *
 * ★모바일 사본과 갈라지면 안 된다★ `scripts/check_qty_text_parity.py`
 */
export function splitBoldParts(text: string): { text: string; bold: boolean }[] {
  const out: { text: string; bold: boolean }[] = []
  const re = /\*\*([\s\S]+?)\*\*/g
  let last = 0
  let m = re.exec(text)
  while (m !== null) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), bold: false })
    out.push({ text: m[1], bold: true })
    last = m.index + m[0].length
    m = re.exec(text)
  }
  if (last < text.length) out.push({ text: text.slice(last), bold: false })
  return out.length > 0 ? out : [{ text, bold: false }]
}

/**
 * 「만료」 칸의 서버 범위와 이 폼의 기본값 — `expires_in_days: Field(ge=1, le=30)`
 * (`app/api/routes/scheduled_strategy.py`) · 화면 기본값은 `useState('5')` 다.
 */
export const FORM_SAVE_EXPIRE_DAYS = { min: 1, max: 30, fallback: 5 }

/**
 * 「만료」 칸이 **실제로 실리는 값** — `handleSave` 의
 * `Math.max(1, Math.min(30, Math.round(num(expireDays)) || 5))` 과 ★글자까지 같은 식★ 이다
 * (`StrategyForm.tsx` 의 `expires_in_days`).
 *
 * ★왜 한 벌로 묶는가(§178)★ 이 칸은 `min`·`max` 가 ★0개★ 라 「45」·「7.5」 를 적을 수
 * 있는데, 등록은 `Math.min(30, …)`·`Math.round(…)` 로 **고쳐서** 싣는다. 그런데
 * ⑴ 그 사실을 적는 자리가 ★0곳★ 이었고 ⑵ 미리보기 사유는 ⟪입력칸 원값⟫ 으로
 * 「실제 전략은 등록 후 **45일**이 지나면 끝납니다」 라고 적었다 — 등록된 전략은
 * ★30일★ 이라 그 문장이 거짓이었다. 같은 앱의 형제 폼(예약매매 패널)은 이 사실을
 * `scheduledExpireDaysNote` 로 진작부터 말하고 있었고, 폰도
 * `expireDaysEntryNote` 로 말한다 — ★이 폼 하나만 입을 다물었다★.
 *
 * ★보내는 수는 한 글자도 바뀌지 않는다★ 식이 같다(실주문으로 가는 전략이다).
 */
export function formSentExpiresInDays(raw: number | string | null | undefined): number {
  return Math.max(
    FORM_SAVE_EXPIRE_DAYS.min,
    Math.min(FORM_SAVE_EXPIRE_DAYS.max, Math.round(Number(raw)) || FORM_SAVE_EXPIRE_DAYS.fallback),
  )
}

/**
 * 「분할매수/분할매도 ★회★」 칸의 서버 범위와 이 폼의 기본값 —
 * `split_buy_count`·`split_sell_count: Field(ge=1, le=20)`
 * (`app/api/routes/scheduled_strategy.py`) · 화면 기본값은 환경설정의 `splitBuyCount` 다.
 */
export const FORM_SAVE_SPLIT_COUNT = { min: 1, max: 20, fallback: 1 }

/**
 * 분할 ★횟수★ 칸이 **실제로 실리는 값** — `handleSave` 의
 * `Math.max(1, Math.min(20, Math.round(num(bcnt)) || 1))` 과 ★글자까지 같은 식★ 이다
 * (`StrategyForm.tsx` 의 `split_buy_count`·`split_sell_count`).
 *
 * ★왜 한 벌로 묶는가(§178)★ 두 칸은 `min`·`max` 가 ★0개★ 라 「50」·「3.5」·「-5」 를
 * 적을 수 있는데, 등록은 `Math.min(20, …)`·`Math.round(…)` 로 **고쳐서** 싣는다.
 * 그런데 ⑴ 그 사실을 적는 자리가 ★0곳★ 이었고 ⑵ 미리보기 사유(`formSimApproxNotes`)는
 * ⟪입력칸 원값⟫ 으로 「**분할매도 50회** 는 미리보기 엔진에 없습니다」 라고 적었다 —
 * 등록되는 것은 ★20회★ 라 그 문장이 ⟪실리지 않는 전략⟫ 을 가리켰다
 * (「만료」 칸과 ★같은 꼴★ 이다 — `formSentExpiresInDays`).
 *
 * ★보내는 수는 한 글자도 바뀌지 않는다★ 식이 같다(실주문으로 가는 전략이다).
 */
export function formSentSplitCount(raw: number | string | null | undefined): number {
  return Math.max(
    FORM_SAVE_SPLIT_COUNT.min,
    Math.min(FORM_SAVE_SPLIT_COUNT.max, Math.round(Number(raw)) || FORM_SAVE_SPLIT_COUNT.fallback),
  )
}

/** `formSaveNormalizeNotes` 입력 — 전략 등록 폼의 현재 입력값(폼 화면의 이름 그대로). */
export interface FormSaveSettings {
  /** 목표선 % 입력칸(문자열). 빈칸은 `''`. */
  targetPct: number | string | null | undefined
  /** 손절선 % 입력칸(문자열). 빈칸은 `''`. */
  stopLossPct: number | string | null | undefined
  /** 보유수량 % — 100 미만이면 절반익절(트리거는 목표선 값). */
  holdQtyPct: number | string | null | undefined
  /** 보유선 모드 — 자동보유선이면 백엔드가 절반매도를 대체한다. */
  holdLineMode: string
  /** 자동보유선 「첫 목표가」 % 입력칸(문자열). 자동보유선 모드에서만 실린다. */
  autoHoldFirstPct?: number | string | null | undefined
  /** 자동보유선 「상향 스텝」 % 입력칸(문자열). 자동보유선 모드에서만 실린다. */
  autoHoldStepPct?: number | string | null | undefined
  /** 자동보유선 「매도비중」 % 입력칸(문자열). 자동보유선 모드에서만 실린다. */
  autoHoldScalePct?: number | string | null | undefined
  /** 「만료」 일수 입력칸(문자열). 토글이 없어 **언제나** 실린다. */
  expiresInDays?: number | string | null | undefined
  /** 「분할매수 ★회★」 입력칸(문자열). 토글이 없어 **언제나** 실린다. */
  splitBuyCount?: number | string | null | undefined
  /** 「분할매도 ★회★」 입력칸(문자열). 토글이 없어 **언제나** 실린다. */
  splitSellCount?: number | string | null | undefined
  /** 「분할매수 ★초★」(간격) 입력칸(문자열). 토글이 없어 **언제나** 실린다. */
  splitBuyIntervalSec?: number | string | null | undefined
  /** 「분할매도 ★초★」(간격) 입력칸(문자열). 토글이 없어 **언제나** 실린다. */
  splitSellIntervalSec?: number | string | null | undefined
  /** 「반복매매」 셀렉트가 **사용** 인가. 꺼져 있으면 아래 칸은 실리지 않는다. */
  recursive?: boolean | null | undefined
  /** 「최대 반복 횟수」 입력칸(문자열). 반복매매가 **사용** 일 때만 실린다. */
  recursiveMaxCycles?: number | string | null | undefined
}

/** 등록(`handleSave`)이 채워 넣는 기본값. 문구와 같은 상수에서 나온다. */
export const FORM_SAVE_DEFAULT_EXIT = { takeProfitPct: 2, stopLossPct: 1.5 }

/**
 * 「최대 반복 횟수」 칸의 서버 범위 —
 * `recursive_max_cycles: Field(default=0, ge=0, le=100)`
 * (`app/api/routes/scheduled_strategy.py:130`).
 *
 * ★`fallback` 이 0 인 것은 「없음」이 아니라 ⟪만료까지 무제한⟫ 이다★ 엔진은
 * `if s.recursive_max_cycles and s.cycle_count >= s.recursive_max_cycles: return`
 * (`app/engine/scheduled_strategy_engine.py:4898`) 라 0 은 falsy — 한도 비교를
 * **아예 하지 않는다**. 그래서 0 은 「반복 0회」가 아니라 「청산할 때마다 만료일까지
 * 끝없이 다시 진입」 이다. 문구에서 이 수를 적을 때는 ★언제나 그 뜻을 함께★ 적는다.
 */
export const FORM_SAVE_RECURSIVE_MAX = { min: 0, max: 100, fallback: 0 }

/**
 * 「최대 반복 횟수」 칸이 **실제로 실리는 값** — `handleSave` 의
 * `Math.max(0, Math.min(100, Math.round(num(rmax)) || 0))` 과 ★글자까지 같은 식★ 이다
 * (`StrategyForm.tsx` 의 `recursive_max_cycles`).
 *
 * ★이 칸은 2026-10-08 에 처음 생겼다 — 여태 PC 에는 ⟪칸이 0개⟫ 였다(§178)★
 * 이 폼은 `recursive`(반복매매 ON/OFF) 만 보내고 `recursive_max_cycles` 는 **한 번도
 * 보내지 않았다**(이 파일 `FORM_SERVER_RANGES` 주석이 그 사실을 적어 두고 있었다).
 * 백엔드 기본값이 0 이므로 ⟹ ★PC 로 등록한 반복 전략은 전부 「만료까지 무제한」★ 이었고
 * 고객이 그것을 몇 바퀴로 제한할 길이 ★화면에 0곳★ 이었다. 폰 등록 화면
 * (`alpha-mobile/app/scheduled-new.tsx`)에는 그 칸이 진작부터 있었다.
 *
 * ★서버가 거절할 값을 만들지 않는다★ 폰은 `Math.max(0, ...)` 만 해서 「101」·「2.5」 가
 * 그대로 나가 422 가 되는데(그래서 폰은 `splitRecursiveEntry.ts` 로 ⟪누르기 전에⟫
 * 말한다), PC 의 형제 칸들은 `Math.min`·`Math.round` 로 **범위 안에 넣어** 보내고
 * 무엇이 실리는지를 `formSaveNormalizeNotes` 가 적는 꼴이다
 * (`formSentExpiresInDays`·`formSentSplitCount`). ★이 칸은 PC 의 그 꼴을 따른다★ —
 * 한 폼 안에서 어떤 칸은 422 로 막고 어떤 칸은 다듬으면 그게 거짓말이 된다.
 */
export function formSentRecursiveMaxCycles(raw: number | string | null | undefined): number {
  return Math.max(
    FORM_SAVE_RECURSIVE_MAX.min,
    Math.min(FORM_SAVE_RECURSIVE_MAX.max, Math.round(Number(raw)) || FORM_SAVE_RECURSIVE_MAX.fallback),
  )
}

/**
 * 전략 등록 폼의 [등록]이 **입력칸과 다른 값을 실어 보내는 부분**을 사람 말로 낸다.
 *
 * ★왜 필요한가(§178)★ `StrategyForm.handleSave` 는
 * `take_profit_pct: Math.abs(num(target)) || 2` · `stop_loss_pct: Math.abs(num(cut)) || 1.5`
 * 로 **부호를 떼고 빈칸을 기본값으로 채워** 등록한다. 그런데 폼의 요약 줄은
 * `목표: {target || 0}%` 로 **입력한 그대로** 찍고(`StrategyForm.tsx:663`), 근사 사유
 * (`formSimApproxNotes`)는 "**미리보기는** 기본값 +2% 로 채워 돌렸습니다" 라 미리보기
 * 이야기로만 읽힌다. 즉 목표선을 비우고 등록하면 화면은 `목표: 0%` 인데 서버에는
 * **+2% 익절 전략**이 저장됐고, `-3` 을 넣으면 화면은 `-3%` 인데 **+3%** 가 저장됐다 —
 * 어느 화면도 그 말을 하지 않았다. 이 폼은 상한에 걸려 회차가 줄 때는
 * `dcaCapLimitNote` 로 "몰래 줄이지 않는다" 를 지키고 있는데, 매도선 두 칸에서만
 * 조용했다.
 *
 * ★숫자를 손대지 않는다★ 등록이 보내는 값은 한 줄도 바꾸지 않는다(실주문 경로다).
 * **무엇이 무엇으로 바뀌어 등록되는지**만 적는다. 바뀌는 게 없으면 빈 배열이라
 * 아무것도 안 뜬다 — ★제대로 넣은 고객의 화면은 한 글자도 바뀌지 않는다.★
 *
 * ★손절선 음수에는 아무 말도 안 붙인다★ 실엔진의 손절 판정은
 * `change_pct <= -abs(stop_loss_pct or 999)`(`scheduled_strategy_engine.py:545`) 라
 * `-1.5` 와 `1.5` 가 **같은 자리에서 끊는다.** 저장 뒤 목록도 `exitSavedCutText` 가
 * 같은 크기로 찍는다 — 없는 차이를 경고하면 제대로 등록한 고객이 자기 전략을
 * 의심한다. 목표선은 엔진에 `abs` 가 **없어**(`:536`) 사정이 다르다.
 */
export function formSaveNormalizeNotes(s: FormSaveSettings): string[] {
  const notes: string[] = []
  const tpRaw = Number(s.targetPct)
  const slRaw = Number(s.stopLossPct)
  // 등록과 같은 식(`Math.abs(num(v)) || 기본값`) — 갈라지면 문구가 거짓말이 된다.
  const tpSaved = Math.abs(tpRaw) || FORM_SAVE_DEFAULT_EXIT.takeProfitPct
  const slSaved = Math.abs(slRaw) || FORM_SAVE_DEFAULT_EXIT.stopLossPct
  const tpEmpty = !Number.isFinite(tpRaw) || tpRaw === 0
  const slEmpty = !Number.isFinite(slRaw) || slRaw === 0

  if (tpEmpty) {
    notes.push(`목표선이 **0(빈칸 포함)** 입니다 — 등록에는 기본값 **+${FORM_SAVE_DEFAULT_EXIT.takeProfitPct}%** 가 실립니다(익절 없이 등록되지 않습니다).`)
  } else if (tpRaw < 0) {
    notes.push(`목표선에 **${tpRaw}%** 를 넣었지만 등록에는 부호를 뗀 **+${tpSaved}%** 가 실립니다.`)
  }

  if (slEmpty) {
    notes.push(`손절선이 **0(빈칸 포함)** 입니다 — 등록에는 기본값 **-${FORM_SAVE_DEFAULT_EXIT.stopLossPct}%** 가 실립니다(손절 없이 등록되지 않습니다).`)
  }

  // 절반익절(`half_sell_pct`)의 트리거는 **목표선 원값**이다 — 등록은
  // `halfSellPct >= 0.1` 일 때만 보내므로 목표선이 비었거나 음수면 조용히 빠진다.
  // 자동보유선일 때는 백엔드가 절반매도를 대체하므로 침묵한다(미리보기 사유와 같은 조건).
  const holdQty = Number(s.holdQtyPct)
  const halfSellOn = s.holdLineMode !== '자동보유선' && Number.isFinite(holdQty) && holdQty > 0 && holdQty < 100
  if (halfSellOn && !(Number.isFinite(tpRaw) && tpRaw >= 0.1)) {
    notes.push(`**보유수량 ${holdQty}%**(목표 도달 시 절반익절)의 트리거는 목표선 값인데 목표선이 ${tpEmpty ? '**0(빈칸 포함)**' : `**${tpRaw}%**`} 이라 절반익절은 **등록에 실리지 않습니다** — 목표선 **+${tpSaved}%** 에서 전량 청산됩니다.`)
  }

  // ★자동보유선 세 칸도 같은 자리에서 조용했다(2026-10-08)★ `handleSave` 는 이 셋을
  // `Math.max(하한, Math.abs(num(v)) || 기본값)` 으로 **고쳐서** 싣는데(매도비중은
  // `Math.min(100, ...)` 까지), 폼은 그 사실을 0글자로 두었다. 목표선·손절선 두 칸은
  // 위에서 이미 말하고 있었다 — 이 셋만 빠져 있었다.
  // ★그냥 「조용했다」 가 아니다★ 바로 아래 ⚠ 고지(되밀림 전량청산선)는 **입력칸
  // 원값**으로 셈해서, 고쳐진 값과 **다른 선**을 빨간 글씨로 적고 있었다. 그 고지는
  // 「남은 전량이 청산되는 수익률」 이라 숫자가 틀리면 고객이 제 손실 한도를 잘못 읽는다.
  // ★자동보유선 모드가 아니면 이 셋은 애초에 안 실린다★ 무엇이 적혀 있든 침묵한다.
  if (s.holdLineMode === '자동보유선') {
    const pctFields: Array<{ label: string; raw: number | string | null | undefined; fallback: number }> = [
      { label: '첫 목표가', raw: s.autoHoldFirstPct, fallback: FORM_AUTO_HOLD_DEFAULTS.firstPct },
      { label: '상향 스텝', raw: s.autoHoldStepPct, fallback: FORM_AUTO_HOLD_DEFAULTS.stepPct },
    ]
    for (const f of pctFields) {
      // ★안 받은 칸은 침묵한다(§178)★ `undefined`·`null` 은 ⟪고객이 비웠다⟫ 가 아니라
      // ⟪부르는 쪽이 이 칸을 안 넘겼다⟫ 다 — 빈칸(`''`)은 아래에서 0 으로 잡힌다.
      if (f.raw === undefined || f.raw === null) continue
      const raw = Number(f.raw)
      const sent = autoHoldSentPct(f.raw, f.fallback)
      const emptyish = !Number.isFinite(raw) || raw === 0
      if (emptyish) {
        notes.push(`자동보유선 **${f.label}** 가 **0(빈칸 포함)** 입니다 — 등록에는 기본값 **+${sent}%** 가 실립니다.`)
      } else if (raw !== sent) {
        // 음수(부호 떼기)·하한 미만(0.1 로 올려 싣기) 둘 다 여기로 온다.
        notes.push(`자동보유선 **${f.label}** 에 **${raw}%** 를 넣었지만 등록에는 **+${sent}%** 가 실립니다.`)
      }
    }
    const scaleRaw = Number(s.autoHoldScalePct)
    const scaleSent = autoHoldSentScalePct(s.autoHoldScalePct)
    if (s.autoHoldScalePct === undefined || s.autoHoldScalePct === null) {
      // 위와 같은 이유로 침묵한다.
    } else if (!Number.isFinite(scaleRaw) || scaleRaw === 0) {
      notes.push(`자동보유선 **매도비중** 이 **0(빈칸 포함)** 입니다 — 등록에는 기본값 **${scaleSent}%** 가 실립니다(목표에 닿을 때마다 남은 보유의 ${scaleSent}% 를 팝니다).`)
    } else if (scaleRaw !== scaleSent) {
      notes.push(`자동보유선 **매도비중** 에 **${scaleRaw}%** 를 넣었지만 **${FORM_AUTO_HOLD_SCALE_RANGE.minPct}~${FORM_AUTO_HOLD_SCALE_RANGE.maxPct}%** 만 등록되므로 **${scaleSent}%** 가 실립니다.`)
    }
  }

  // ★「만료」 칸도 같은 자리에서 조용했다(2026-10-08)★ `handleSave` 는 이 칸을
  // `Math.max(1, Math.min(30, Math.round(..) || 5))` 으로 **고쳐서** 싣는데(칸에
  // `min`·`max` 가 0개다), 이 폼은 그 사실을 0글자로 두었다. 같은 앱의 형제 폼
  // (예약매매 패널)은 `scheduledExpireDaysNote` 로, 폰은 `expireDaysEntryNote` 로
  // 진작부터 말하고 있었다 — ★PC 등록 폼 둘 중 이 폼 하나만★ 입을 다물었다.
  // ★이 칸은 다른 칸들과 무게가 다르다★ 이 수가 그대로 만료 시각이 되고
  // (`expires = now + timedelta(days=…)`), 만료되면 전략이 끝난다 — 적은 날수보다
  // 짧게 등록되면 ★고객이 아직 돈다고 믿는 동안 이미 끝나 있다★.
  // ★모르면 침묵한다★ 부르는 쪽이 이 칸을 안 넘기면(`undefined`) 0픽셀.
  if (s.expiresInDays !== undefined && s.expiresInDays !== null) {
    const dayRaw = Number(s.expiresInDays)
    const daySent = formSentExpiresInDays(s.expiresInDays)
    if (!Number.isFinite(dayRaw)) {
      notes.push(`만료가 **숫자로 읽히지 않습니다** — 등록에는 기본값 **${daySent}일** 이 실립니다(만료되면 전략이 끝납니다).`)
    } else if (Math.round(dayRaw) === 0) {
      // 빈칸·0 — 화면 기본값과 **같은 5** 가 실린다(형제 폼과 달리 1 이 아니다).
      // 적힌 것이 없으니 「바뀌었다」가 아니라 「무엇이 실리는가」를 말한다.
      notes.push(`만료가 **0(빈칸 포함)** 입니다 — 등록에는 기본값 **${daySent}일** 이 실립니다(만료되면 전략이 끝납니다).`)
    } else if (Math.round(dayRaw) !== dayRaw && daySent === Math.round(dayRaw)) {
      // 소수를 적었고 상·하한에는 안 걸렸다 — 반올림만 일어난다.
      notes.push(`만료에 **${dayRaw}일** 을 넣었지만 등록에는 **${daySent}일** 이 실립니다(하루 단위로만 등록됩니다).`)
    } else if (dayRaw !== daySent) {
      // 상한(31 이상) · 하한(1 미만) 에 걸려 깎인다.
      notes.push(`만료에 **${dayRaw}일** 을 넣었지만 **${FORM_SAVE_EXPIRE_DAYS.min}~${FORM_SAVE_EXPIRE_DAYS.max}일** 만 등록되므로 **${daySent}일** 이 실립니다 — 그 날이 지나면 전략이 끝납니다.`)
    }
  }

  // ★분할매수/분할매도 「회」 두 칸도 같은 자리에서 조용했다(2026-10-08)★ `handleSave` 는
  // 이 둘을 `Math.max(1, Math.min(20, Math.round(..) || 1))` 으로 **고쳐서** 싣는데(칸에
  // `min`·`max` 가 0개다 — `StrategyForm.tsx` 의 분할매수·분할매도 행), 폼은 그 사실을
  // 0글자로 두었다.
  // ★그냥 「조용했다」 가 아니다★ 바로 옆 미리보기 사유(`formSimApproxNotes`)가 **원값**
  // 으로 「**분할매도 50회** 는 미리보기 엔진에 없습니다」 라고 적어, 고객이 ⟪등록되지
  // 않는 횟수⟫ 를 자기 전략으로 읽었다 — 「만료」 칸과 같은 꼴이다(`formSentExpiresInDays`).
  // ★이 수가 하는 일★ 한 차수의 체결이 몇 조각으로 나뉘는가다 — 50 조각으로 받을
  // 생각이던 고객에게 20 조각이 등록된다.
  // ★간격(초) 칸은 ⟪상한을 넘기지 않은 갈래⟫ 만 아래에서 말한다★ 상한을 넘기면
  // `formServerRejectNotes` 가 이미 말하고 `formServerRejectBlocks` 가 등록을 막는다 —
  // 같은 값을 두 상자가 다르게 말하면 그게 거짓말이 된다.
  // ★모르면 침묵한다★ 부르는 쪽이 칸을 안 넘기면(`undefined`) 0픽셀.
  const countFields: Array<{ label: string; raw: number | string | null | undefined }> = [
    { label: '분할매수', raw: s.splitBuyCount },
    { label: '분할매도', raw: s.splitSellCount },
  ]
  for (const f of countFields) {
    if (f.raw === undefined || f.raw === null) continue
    const cntRaw = Number(f.raw)
    const cntSent = formSentSplitCount(f.raw)
    if (!Number.isFinite(cntRaw)) {
      notes.push(`**${f.label} 횟수** 가 **숫자로 읽히지 않습니다** — 등록에는 기본값 **${cntSent}회**(나누지 않고 한 번에) 가 실립니다.`)
    } else if (Math.round(cntRaw) === 0) {
      // 빈칸·0 — `|| 1` 이 기본값을 채운다. 적힌 것이 없으니 「바뀌었다」가 아니라
      // 「무엇이 실리는가」를 말한다.
      notes.push(`**${f.label} 횟수** 가 **0(빈칸 포함)** 입니다 — 등록에는 기본값 **${cntSent}회**(나누지 않고 한 번에) 가 실립니다.`)
    } else if (Math.round(cntRaw) !== cntRaw && cntSent === Math.round(cntRaw)) {
      // 소수를 적었고 상·하한에는 안 걸렸다 — 반올림만 일어난다.
      notes.push(`**${f.label} 횟수** 에 **${cntRaw}회** 를 넣었지만 등록에는 **${cntSent}회** 가 실립니다(한 번 단위로만 등록됩니다).`)
    } else if (cntRaw !== cntSent) {
      // 상한(21 이상) · 하한(1 미만·음수) 에 걸려 깎인다.
      notes.push(`**${f.label} 횟수** 에 **${cntRaw}회** 를 넣었지만 **${FORM_SAVE_SPLIT_COUNT.min}~${FORM_SAVE_SPLIT_COUNT.max}회** 만 등록되므로 **${cntSent}회** 가 실립니다.`)
    }
  }

  // ★분할 「초」(간격) 두 칸도 같은 자리에서 조용했다(2026-10-08)★ `handleSave` 는 이 둘을
  // `Math.max(0, Math.round(..) || 0)` 으로 **고쳐서** 싣는데(칸에 `min`·`max` 가 0개다 —
  // `StrategyForm.tsx` 의 분할매수·분할매도 행 「초」 칸), 폼은 그 사실을 0글자로 두었다.
  // ★이 수가 하는 일★ 나눠 내는 조각 사이의 쉼이다 — 0 으로 눌리면 ⟪나눈 체결이 쉼
  // 없이 이어 나간다⟫. 나눠 받으려고 「0.3초」 를 적은 고객에게는 ⟪나누지 않은 것과
  // 같은 체결⟫ 이 된다.
  // ★상한(3600초)을 넘긴 값은 여기서 ⟪침묵⟫ 한다★ 그때는 `formServerRejectNotes` 가
  // 「서버가 거절한다」 로 말하고 `formServerRejectBlocks` 가 등록을 막는다 — 실리지도
  // 않는 수를 「이 값이 실립니다」 라고 적으면 두 상자가 같은 값을 다르게 말하는 거짓이다.
  // ★모르면 침묵한다★ 부르는 쪽이 칸을 안 넘기면(`undefined`) 0픽셀 · 정수를 적은
  // 고객(0초 = 간격 없이 포함)의 화면은 한 글자도 바뀌지 않는다.
  const intervalFields: Array<{ label: string; raw: number | string | null | undefined }> = [
    { label: '분할매수', raw: s.splitBuyIntervalSec },
    { label: '분할매도', raw: s.splitSellIntervalSec },
  ]
  for (const f of intervalFields) {
    if (f.raw === undefined || f.raw === null) continue
    const secRaw = Number(f.raw)
    const secSent = splitIntervalSentSec(f.raw)
    // 빈칸·숫자아님은 0초가 실리는데 그것이 ⟪화면 기본값과 같은 말⟫ 이라 할 말이 없다
    // (횟수 칸과 다르다 — 거기서는 「나누지 않고 한 번에」 가 고객의 전략을 바꾼다).
    if (!Number.isFinite(secRaw)) continue
    if (secSent > FORM_SERVER_RANGES.splitInterval.maxSec) continue
    if (secRaw === secSent) continue
    if (secRaw < 0) {
      // 음수 — `Math.max(0, …)` 가 0 으로 누른다.
      notes.push(`**${f.label} 간격** 에 **${secRaw}초** 를 넣었지만 **${FORM_SERVER_RANGES.splitInterval.minSec}초 미만은 등록되지 않아** **0초**(나눈 체결을 쉬지 않고 이어 냅니다) 가 실립니다.`)
    } else if (secSent === 0) {
      // 0 과 0.5 사이의 소수 — 반올림이 0 으로 떨어져 ⟪간격 없이⟫ 가 된다.
      notes.push(`**${f.label} 간격** 에 **${secRaw}초** 를 넣었지만 **한 초 단위로만** 등록되므로 **0초**(나눈 체결을 쉬지 않고 이어 냅니다) 가 실립니다.`)
    } else {
      // 범위 안의 소수 — 반올림만 일어난다.
      notes.push(`**${f.label} 간격** 에 **${secRaw}초** 를 넣었지만 등록에는 **${secSent}초** 가 실립니다(한 초 단위로만 등록됩니다).`)
    }
  }

  // ★「최대 반복 횟수」 칸 — 2026-10-08 에 처음 생긴 칸이다(조각 `ᵈʳᵛ-ʳᶜʸᶜᵖᶜ`)★
  // 여태 이 폼에는 그 칸이 ⟪0개⟫ 였고 `recursive_max_cycles` 를 **한 번도 안 보냈다** —
  // 백엔드 기본값이 0 이라 ⟹ PC 로 등록한 반복 전략은 전부 ★청산할 때마다 만료일까지
  // 무제한 재진입★ 이었다. 칸을 세웠으니 이제 ⟪적은 수와 다른 수가 실리는 갈래⟫ 를
  // 형제 칸들과 같은 자리에서 말한다.
  // ★0 은 「반복 안 함」이 아니다★ 엔진이 한도 비교를 아예 건너뛰므로 ⟪만료까지 무제한⟫
  //   이다(`FORM_SAVE_RECURSIVE_MAX` 주석). 그래서 0 이 실리는 갈래에서는 ★언제나 그
  //   뜻을 함께 적는다★ — 「0회」만 적으면 그게 거짓말이다.
  // ★빈칸·0 은 침묵한다★ 그때 실리는 수는 입력칸의 `placeholder="0"` 과 라벨 옆 안내가
  //   이미 말하고 있고, 그것은 ⟪이 칸이 없던 어제까지의 등록과 한 바이트도 같은 값⟫ 이다 —
  //   아무것도 안 만진 고객의 화면은 한 글자도 바뀌지 않는다.
  // ★반복매매가 꺼져 있으면 0픽셀★ 등록이 그때는 0 을 고정으로 싣는다.
  if (s.recursive && s.recursiveMaxCycles !== undefined && s.recursiveMaxCycles !== null) {
    const { min, max } = FORM_SAVE_RECURSIVE_MAX
    const cycRaw = Number(s.recursiveMaxCycles)
    const cycSent = formSentRecursiveMaxCycles(s.recursiveMaxCycles)
    const unlimited = `**0회**(청산 후 만료까지 **무제한** 반복)`
    if (!Number.isFinite(cycRaw)) {
      notes.push(`**최대 반복 횟수** 가 **숫자로 읽히지 않습니다** — 등록에는 ${unlimited} 가 실립니다.`)
    } else if (Math.round(cycRaw) === 0 && cycRaw !== 0) {
      // 「-0.4」·「0.4」 — 반올림이 0 으로 떨어져 ⟪무제한⟫ 이 된다. 「0」 자체는 침묵한다.
      notes.push(`**최대 반복 횟수** 에 **${cycRaw}회** 를 넣었지만 **한 회 단위로만** 등록되므로 ${unlimited} 가 실립니다.`)
    } else if (cycSent === 0 && cycRaw !== 0) {
      // 음수 — `Math.max(0, …)` 가 0 으로 눌러 ⟪무제한⟫ 이 된다.
      notes.push(`**최대 반복 횟수** 에 **${cycRaw}회** 를 넣었지만 **${min}회 미만은 등록되지 않아** ${unlimited} 가 실립니다. 횟수를 제한하려면 **1~${max}** 중 하나를 넣으세요.`)
    } else if (Math.round(cycRaw) !== cycRaw && cycSent === Math.round(cycRaw)) {
      // 범위 안의 소수 — 반올림만 일어난다.
      notes.push(`**최대 반복 횟수** 에 **${cycRaw}회** 를 넣었지만 등록에는 **${cycSent}회** 가 실립니다(한 회 단위로만 등록됩니다).`)
    } else if (cycRaw !== cycSent) {
      // 상한(101 이상) 에 걸려 깎인다.
      notes.push(`**최대 반복 횟수** 에 **${cycRaw}회** 를 넣었지만 **${min}~${max}회** 만 등록되므로 **${cycSent}회** 가 실립니다.`)
    }
  }

  return notes
}

/** `formHoldSummaryLabel` 입력 — 전략 등록 폼의 보유 관련 입력값(폼 화면의 이름 그대로). */
export interface FormHoldSummary {
  /** 보유선 모드 — 목표가보유선 · 손절선사용 · 자동보유선. */
  holdLineMode: string
  /** 보유선 % 입력칸(문자열). 빈칸은 `''`. */
  holdLinePct: number | string | null | undefined
  /** 손절선 % 입력칸(문자열). */
  stopLossPct: number | string | null | undefined
  /** 보유선 [완] 표시 — 화면 표시용이며 등록에는 실리지 않는다. */
  holdDone?: boolean
}

/**
 * 전략 등록 폼 요약 줄의 `보유:` 칸을 **실제로 등록되는 것**에 맞춰 적는다.
 *
 * ★왜 필요한가(§178)★ 보유선(`hold_line_pct`)은 **목표가보유선 모드에서 값이 있을 때만**
 * 실린다 — `handleSave` 의
 * `useHoldLine = holdLineMode === '목표가보유선' && holdv.trim() && Math.abs(holdvN) > 0`
 * (`StrategyForm.tsx:421,443`). 값을 비운 채 등록하면 `hold_line_pct: null` 이 실리고
 * 엔진은 `hold_line and hold_line > 0` 이 거짓이라 **손절선으로 끊는다**
 * (`scheduled_strategy_engine.py:541-546`). 그런데 요약 줄은 `보유: 목표가보유` 라고만
 * 찍어(값이 없으면 `%` 도 없다) **보유선이 걸린 것처럼** 읽혔다 — 이 폼의 기본값이
 * 바로 그 상태다(`DEFAULT_ENV_SETTINGS.holdLineMode === '목표가보유선'`, 보유선 칸은 빈칸).
 * 즉 기본 폼에서 등록한 고객 대부분이 **안 걸린 보유선을 걸린 것으로 읽고 있었다.**
 *
 * ★값이 실제로 실릴 때는 한 글자도 안 바뀐다★ 보유선을 제대로 넣은 고객의 화면은
 * 그대로다. 실리지 않는 경우에만 `손절선 N%` — 손절선사용 모드가 찍는 것과 **같은 문구**다.
 *
 * ★손절선 값은 입력칸 그대로 적는다★ 엔진이 `-abs(stop_loss_pct)` 라 `-7` 과 `7` 이
 * 같은 자리에서 끊고, 저장 뒤 목록도 같은 크기로 찍는다 — 여기서 부호를 손대면
 * 제대로 등록한 고객이 자기 전략을 의심한다(`formSaveNormalizeNotes` 와 같은 판단).
 * 손절선이 빈칸일 때 기본값 -1.5% 가 실리는 것은 `formSaveNormalizeNotes` 가 말한다.
 *
 * ★[완]은 보유선이 실제로 돌 때만 붙인다★ 등록에 실리지 않는 화면 표시라
 * 보유선이 안 걸린 자리에 붙으면 그 자체가 거짓말이 된다.
 */
export function formHoldSummaryLabel(s: FormHoldSummary): string {
  const raw = String(s.holdLinePct ?? '').trim()
  const holdRuns = s.holdLineMode === '목표가보유선' && raw !== '' && Math.abs(Number(raw) || 0) > 0
  if (holdRuns) return `목표가보유 ${raw}%${s.holdDone ? '·완' : ''}`
  return `손절선 ${s.stopLossPct ?? ''}%`
}

/** `formServerRejectNotes` 입력 — 전략 등록 폼의 현재 입력값(폼 화면의 이름 그대로). */
export interface FormServerRejectSettings {
  /** 보유선 모드 — 목표가보유선일 때만 보유선이 실린다. */
  holdLineMode: string
  /** 보유선 % 입력칸(문자열). 빈칸은 `''`. */
  holdLinePct: number | string | null | undefined
  /** 목표선 % 입력칸(문자열) — 보유수량이 100 미만이면 절반익절 트리거로도 실린다. */
  targetPct: number | string | null | undefined
  /** 보유수량 % 셀렉트(100·75·50·25). */
  holdQtyPct: number | string | null | undefined
  /** 자동보유선 「첫 목표가」 % 입력칸(문자열). 자동보유선 모드에서만 실린다. */
  autoHoldFirstPct?: number | string | null | undefined
  /** 자동보유선 「상향 스텝」 % 입력칸(문자열). 자동보유선 모드에서만 실린다. */
  autoHoldStepPct?: number | string | null | undefined
  /** 분할매수 「초」 입력칸(문자열). 분할 횟수와 무관하게 **항상** 실린다. */
  splitBuyIntervalSec?: number | string | null | undefined
  /** 분할매도 「초」 입력칸(문자열). 분할 횟수와 무관하게 **항상** 실린다. */
  splitSellIntervalSec?: number | string | null | undefined
  /**
   * ‹1회 투입금› 의 단위 — `sizeTypeFor(assetClass)` 의 답
   * (`krw|usdt|shares|percent_balance`). 국내 선물·옵션만 `shares`(계약 수)다.
   */
  sizeType?: string | null | undefined
  /** ‹1회 투입금› 입력칸(문자열) — 등록이 `entry_size_value` 로 싣는 그 값. */
  sizeValue?: number | string | null | undefined
  /** 계좌 자산군 — `int()` 가 도는 자산군인지와 수량 단위 글자(주·계약)를 고른다. */
  assetClass?: string | null | undefined
  /** 분할매수 횟수 — 등록이 `split_buy_count` 로 싣는 그 수(`formSentSplitCount` 의 답). */
  splitBuyCount?: number | string | null | undefined
}

/**
 * 서버가 받는 범위 — 백엔드 `ScheduledStrategyCreate` 의 `Field` 제약 그대로다
 * (`app/api/routes/scheduled_strategy.py:105,111`). 여기가 백엔드와 갈라지면
 * 문구가 거짓말이 되므로 **한 곳에서만** 적는다.
 */
export const FORM_SERVER_RANGES = {
  holdLine: { minPct: 0.1, maxPct: 90 },
  halfSell: { minPct: 0.1, maxPct: 100 },
  // 자동보유선 세 칸 — `auto_hold_first_pct`·`auto_hold_step_pct` 는 `ge=0.1, le=100`,
  // `auto_hold_scale_pct` 는 `ge=1, le=100` (`scheduled_strategy.py:123~125`).
  // 매도비중(`scale`)은 `handleSave` 가 이미 `Math.min(100, ...)` 으로 다듬어 보내서
  // 서버까지 못 가고, 앞의 두 칸만 상한이 열려 있다.
  autoHold: { minPct: 0.1, maxPct: 100 },
  // 분할매수·분할매도 「초」 — `split_buy_interval_sec`·`split_sell_interval_sec` 는
  // `ge=0, le=3600` (`scheduled_strategy.py:133·135`). `handleSave` 는
  // `Math.max(0, Math.round(num(bsec)) || 0)` 라 **하한만** 막혀 있고 상한은 열려 있다.
  // 같은 모델의 나머지 칸(`dca_*` 1~10·0~50 · `split_*_count` 1~20 ·
  // `expires_in_days` 1~30)은 `handleSave` 가 이미 `Math.min` 으로 다듬어 서버까지
  // 못 가고, `close_time_kst` 는 이 폼이 아예 안 보낸다.
  // `recursive_max_cycles`(0~100) 는 ★2026-10-08 부터 보낸다★ — `formSentRecursiveMaxCycles`
  // 가 `Math.min`·`Math.round` 로 범위 안에 넣어 싣고 `formSaveNormalizeNotes` 가 깎인
  // 사실을 적으므로, 이 칸도 서버까지 새어 나가지 않는다(그래서 여기 없다).
  splitInterval: { minSec: 0, maxSec: 3600 },
}

/**
 * 자동보유선 세 칸의 기본값 — `handleSave` 가 빈칸·0·숫자아님일 때 싣는 값이며
 * 폼 입력칸의 초기값이기도 하다(`StrategyForm.tsx`). 경고 문구가 「지금 실리는 값」을
 * 적으려면 등록과 **같은 수**를 알아야 한다 — 갈라지면 문구가 거짓말이 된다.
 */
export const FORM_AUTO_HOLD_DEFAULTS = {
  firstPct: 3,
  stepPct: 3,
  scalePct: 30,
}

/**
 * 자동보유선 「매도비중」 의 서버 범위 — `auto_hold_scale_pct: Field(ge=1, le=100)`
 * (`app/api/routes/scheduled_strategy.py`). 앞의 두 칸(`FORM_SERVER_RANGES.autoHold`)
 * 과 **하한이 다르다**(0.1 이 아니라 1) — 한 상수로 묶으면 문구가 거짓말이 된다.
 */
export const FORM_AUTO_HOLD_SCALE_RANGE = { minPct: 1, maxPct: 100 }

/**
 * 자동보유선 칸이 **실제로 실리는 값** — `handleSave` 의
 * `Math.max(0.1, Math.abs(num(...)) || 기본값)` 과 같은 식이다
 * (`StrategyForm.tsx` 의 `auto_hold_first_pct`·`auto_hold_step_pct`).
 * 하한은 `Math.max` 가 이미 막아 주므로 **상한만** 서버까지 새어 나간다.
 *
 * ★등록·고지·경고가 전부 이 한 벌을 쓴다★ 자동보유선 ⚠ 고지(되밀림 전량청산선)는
 * 종전에 **입력칸 원값**으로 셈했다 — 그래서 `-5` 를 적으면 고지는 `num(-5,3)` 이
 * 되밀어 「첫 목표 +3% · 선은 본전(0%)」 이라 적는데 등록은 `Math.abs(-5)=5` 로
 * 「첫 목표 +5% · 선은 +2%」 였다. 한 화면에서 두 수가 갈라지면 ★고지가 거짓말★ 이다.
 */
export function autoHoldSentPct(raw: number | string | null | undefined, fallback: number): number {
  return Math.max(FORM_SERVER_RANGES.autoHold.minPct, Math.abs(Number(raw)) || fallback)
}

/**
 * 자동보유선 「매도비중」 칸이 **실제로 실리는 값** — `handleSave` 의
 * `Math.max(1, Math.min(100, Math.abs(num(autoScale)) || 30))` 과 같은 식이다
 * (`StrategyForm.tsx` 의 `auto_hold_scale_pct`). 이 칸만 **상·하한이 둘 다** 눌려
 * 서버까지 새어 나가지 않는다 — 그래서 `formServerRejectNotes` 는 침묵하고,
 * 「몰래 바뀌어 등록된다」 는 사실만 `formSaveNormalizeNotes` 가 말한다.
 */
export function autoHoldSentScalePct(raw: number | string | null | undefined): number {
  const { min, max } = { min: FORM_AUTO_HOLD_SCALE_RANGE.minPct, max: FORM_AUTO_HOLD_SCALE_RANGE.maxPct }
  return Math.max(min, Math.min(max, Math.abs(Number(raw)) || FORM_AUTO_HOLD_DEFAULTS.scalePct))
}

/**
 * 분할 간격 칸이 **실제로 실리는 값** — `handleSave` 의
 * `Math.max(0, Math.round(num(bsec)) || 0)` 과 같은 식이다
 * (`StrategyForm.tsx` 의 `split_buy_interval_sec`·`split_sell_interval_sec`).
 * 빈칸·숫자아님·음수는 `Math.max`/`|| 0` 가 0 으로 눌러 주므로 **상한만** 새어 나간다.
 */
export function splitIntervalSentSec(raw: number | string | null | undefined): number {
  return Math.max(FORM_SERVER_RANGES.splitInterval.minSec, Math.round(Number(raw)) || 0)
}

/**
 * 전략 등록 폼이 **서버가 거절할 값**을 싣고 있으면 [등록]을 누르기 전에 말한다.
 *
 * ★왜 필요한가★ `handleSave` 는 보유선을 `Math.abs(holdvN)` 로만 다듬고
 * (`StrategyForm.tsx:423,445`) **상·하한은 보지 않는다.** 절반익절도
 * `halfSellPct >= 0.1` 만 보고 상한을 안 본다(`:451`). 그런데 백엔드는
 * `hold_line_pct: Field(ge=0.1, le=90)` · `half_sell_pct: Field(ge=0.1, le=100)`
 * 이라 그 밖의 값은 **422** 다(2026-08-27 pydantic 실측):
 *  · 보유선 `95` → `Input should be less than or equal to 90`
 *  · 보유선 `0.05` → `Input should be greater than or equal to 0.1`
 *  · 목표선 `150` + 보유수량 75% → `half_sell_pct` `Input should be less than or equal to 100`
 * 데스크톱은 그 422 본문을 그대로 토스트에 붙인다 —
 * `toastError('등록 실패: ' + e.message)`(`StrategyForm.tsx:479`) 이고 `apiFetch` 가
 * `` `${path} → ${res.status}: ${text}` `` 를 던진다(`api/backend.ts:248`). 즉 고객은
 * **영어 pydantic JSON 덩어리**를 보고 어느 칸을 몇으로 고쳐야 하는지 알 수 없었다.
 * 보유선 칸은 `type=number` 에 상·하한이 없어 `95` 를 그냥 받는다(`:716`).
 *
 * ★숫자를 손대지 않는다★ 90 으로 깎아 보내면 화면과 다른 전략이 등록된다(§178).
 * 어느 칸이 어느 범위를 벗어났는지 적고, 그대로면 `formServerRejectBlocks` 로 막는다 —
 * 막으나 안 막으나 등록은 어차피 실패한다. 다른 점은 **고객이 무엇을 고칠지 아는 것**뿐이다.
 *
 * ★범위 안에 넣은 고객은 한 글자도 안 바뀐다★ 빈 배열이면 아무것도 안 뜬다.
 */
export function formServerRejectNotes(s: FormServerRejectSettings): string[] {
  const notes: string[] = []

  // 등록과 같은 식(`useHoldLine` → `Math.abs(holdvN)`) — 갈라지면 문구가 거짓말이 된다.
  const holdRaw = String(s.holdLinePct ?? '').trim()
  const holdSent = Math.abs(Number(holdRaw))
  if (s.holdLineMode === '목표가보유선' && holdRaw !== '' && holdSent > 0) {
    const { minPct, maxPct } = FORM_SERVER_RANGES.holdLine
    if (holdSent > maxPct) {
      notes.push(`보유선은 **${minPct}~${maxPct}%** 만 등록됩니다 — 지금 실리는 값은 **${holdSent}%** 라 [등록]을 누르면 서버가 거절합니다. ${maxPct} 이하로 낮추거나 보유선 모드를 **손절선사용**으로 바꾸세요.`)
    } else if (holdSent < minPct) {
      notes.push(`보유선은 **${minPct}~${maxPct}%** 만 등록됩니다 — 지금 실리는 값은 **${holdSent}%** 라 [등록]을 누르면 서버가 거절합니다. ${minPct} 이상으로 올리거나 보유선 모드를 **손절선사용**으로 바꾸세요.`)
    }
  }

  // 절반익절(`half_sell_pct`)의 트리거는 **목표선 원값**이다 — 등록은
  // `halfSellPct >= 0.1` 일 때만 보내므로 하한은 이미 막혀 있고(그때는 절반익절이
  // 조용히 빠지는 것이라 `formSaveNormalizeNotes` 가 따로 말한다) 상한만 새어 나간다.
  const holdQty = Number(s.holdQtyPct) || 100
  const tpRaw = Number(s.targetPct)
  if (holdQty < 100 && Number.isFinite(tpRaw) && tpRaw >= FORM_SERVER_RANGES.halfSell.minPct) {
    const { maxPct } = FORM_SERVER_RANGES.halfSell
    if (tpRaw > maxPct) {
      notes.push(`**보유수량 ${holdQty}%**(목표 도달 시 절반익절)의 트리거는 목표선 값인데, 절반익절은 **${maxPct}%** 까지만 등록됩니다 — 목표선 **${tpRaw}%** 로는 [등록]을 누르면 서버가 거절합니다. 목표선을 ${maxPct} 이하로 낮추거나 보유수량을 **100%** 로 두세요.`)
    }
  }

  // 자동보유선 「첫 목표가」·「상향 스텝」 — `handleSave` 는 `Math.max(0.1, ...)` 로
  // 하한만 다듬고 **상한은 보지 않는다**. 백엔드는 `le=100` 이라 150 을 적으면 422 다.
  // 자동보유선 모드가 아니면 이 세 칸은 애초에 안 실리므로 무엇이 적혀 있든 침묵한다.
  if (s.holdLineMode === '자동보유선') {
    const { minPct, maxPct } = FORM_SERVER_RANGES.autoHold
    const autoFields: Array<{ label: string; raw: number | string | null | undefined; fallback: number }> = [
      { label: '첫 목표가', raw: s.autoHoldFirstPct, fallback: FORM_AUTO_HOLD_DEFAULTS.firstPct },
      { label: '상향 스텝', raw: s.autoHoldStepPct, fallback: FORM_AUTO_HOLD_DEFAULTS.stepPct },
    ]
    for (const f of autoFields) {
      const sent = autoHoldSentPct(f.raw, f.fallback)
      if (sent > maxPct) {
        notes.push(`자동보유선 **${f.label}** 는 **${minPct}~${maxPct}%** 만 등록됩니다 — 지금 실리는 값은 **${sent}%** 라 [등록]을 누르면 서버가 거절합니다. ${maxPct} 이하로 낮추거나 보유선 모드를 **목표가보유선**·**손절선사용** 으로 바꾸세요.`)
      }
    }
  }

  // 분할매수·분할매도 「초」 — `handleSave` 는 `Math.max(0, ...)` 로 하한만 다듬고
  // **상한은 보지 않는다**. 백엔드는 `le=3600` 이라 7200 을 적으면 422 다.
  // ★토글이 없는 칸이다★ 분할 횟수가 1 이어도 이 값은 그대로 실리므로, 다른 칸들과
  // 달리 「이 모드일 때만」이 없다 — 적혀 있으면 언제나 본다.
  {
    const { minSec, maxSec } = FORM_SERVER_RANGES.splitInterval
    const splitFields: Array<{ label: string; raw: number | string | null | undefined }> = [
      { label: '분할매수', raw: s.splitBuyIntervalSec },
      { label: '분할매도', raw: s.splitSellIntervalSec },
    ]
    for (const f of splitFields) {
      const sent = splitIntervalSentSec(f.raw)
      if (sent > maxSec) {
        notes.push(`**${f.label} 간격**은 **${minSec}~${maxSec}초**(최대 1시간) 만 등록됩니다 — 지금 실리는 값은 **${sent}초** 라 [등록]을 누르면 서버가 거절합니다. ${maxSec} 이하로 낮추세요.`)
      }
    }
  }

  // ★‹1회 투입금› 이 ⟪계약 수⟫ 인 계좌의 1 미만 — 서버가 400 으로 거절한다★
  // (2026-10-09 · 조각 `ᵈʳᵛ-ˢᵖˡᵇᵘʏᑫᵗʸᶠˡʳ` ㉢) 국내 선물·옵션은 `sizeTypeFor` 가
  // `shares` 를 주고(칸 옆 단위는 「계약」) `strategyFormSizeValue` 가 ★1 을 미리
  // 채운다★. 서버 `scheduled_shares_below_one_reason` 이 ⑴ ‹수량› < 1 과
  // ⑵ `수량 ÷ 분할매수 횟수 < 1` 을 세어 `register_scheduled_strategy` 가 **400** 으로
  // 올린다(`api/routes/scheduled_strategy.py:850·1586`). 그런데 이 폼은 그 둘을
  // **누르기 전에 말하는 자리가 0곳**이었다 — `handleSave` 의 문은 `!(pdAmtNum > 0)`
  // 하나라 `0.5계약` 과 `1계약 ÷ 3회` 가 그대로 서버까지 가서 붉은 토스트로 돌아왔다.
  // ★문장을 새로 쓰지 않는다★ 폰 「예약 매매 등록」·PC 「➕ 새 전략 등록」 과 **같은
  // 한 벌**(`scheduledEntrySizeError`)에서 받는다 — `check_qty_text_parity.py` 가
  // 서버 짝과 같은 글자로 묶어 둔 그 함수다. 세 화면이 같은 값을 같은 말로 막는다.
  // ★빈칸·글자·0 이하는 여기서 침묵한다★ 그건 `handleSave` 가 먼저 제 문장으로
  // 막고(「1회 투입금은 0보다 커야 합니다」), 아직 타이핑 중인 칸에 이 상자가
  // 「사이즈 입력」 을 띄우지 않게 한다.
  {
    const sizeRaw = String(s.sizeValue ?? '').trim()
    const sizeNum = Number(sizeRaw)
    if (sizeRaw !== '' && Number.isFinite(sizeNum) && sizeNum > 0) {
      const floorNote = scheduledEntrySizeError(String(s.sizeType ?? ''), sizeRaw, s.assetClass, s.splitBuyCount)
      if (floorNote) notes.push(floorNote)
    }
  }

  return notes
}

/** 등록을 막아야 하는가 — 서버가 어차피 거절할 값이 실려 있을 때만 `true`. */
export function formServerRejectBlocks(s: FormServerRejectSettings): boolean {
  return formServerRejectNotes(s).length > 0
}

/**
 * 「➕ 새 전략 등록」 ‹사이즈› 칸이 ★등록은 되지만 영영 진입하지 않는 값★ 인가.
 *
 * ★왜 필요한가(2026-10-03 · 조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ)★ 종전 문은 화면 한 줄
 * `if (!Number(entrySize))` 하나였다(`ScheduledStrategyPanel.onSubmit`) — `0` 과
 * 빈칸만 막는다. 그 뒤에 ★막는 그물이 한 개도 없다★:
 *   · 서버 `ScheduledStrategyCreate.entry_size_value: float` 에 `gt=`·`le=` 가 없다
 *     (`api/routes/scheduled_strategy.py`) — 음수도 그대로 저장된다.
 *   · 칸은 `type="number"` 에 `min` 이 없어 「-」 를 적을 수 있다.
 *   · 엔진 `_calc_qty` 는 수량이 `> 0` 이 아니면 ★0 을 돌려주고 주문을 안 낸다★
 *     (`engine/scheduled_strategy_engine.py:1810~`). 그래서 전략은 등록되어
 *     카드에 「감시중」 으로 서지만 ★조건에 닿는 날 0건 주문으로 지나간다★.
 *   · 그 까닭(`_qty_zero_reason`)은 ★조건이 도달한 뒤에야★ 카드에 적힌다 —
 *     `price_below` 로 걸어 둔 고객은 그날까지 몇 주를 기다린다.
 * 그러므로 ★등록하는 자리에서★ 말한다. 지어내지 않고 ★엔진이 0 을 돌려주는 두 경우만★
 * 막는다(§178) — 상한은 ★엔진·증권사가 정하는 것이라 여기서 세지 않는다★
 * (코인 선물·국내 파생은 증거금이라 「잔고 %」 100 초과가 실제로 체결된다).
 *
 * @param sizeType `usdt|krw|shares|percent_balance`
 * @param raw      칸에 적힌 글자 그대로
 * @param assetClass 수량 단위 글자(`주`·`계약`·`개`)를 고르는 데만 쓴다
 * @returns 막아야 하면 고객이 읽을 한 줄, 괜찮으면 `null`
 */
export function scheduledEntrySizeError(
  sizeType: string,
  raw: string,
  assetClass?: string | null,
  splitBuyCount?: number | string | null,
): string | null {
  const v = Number(raw)
  // 빈칸·글자·0 — 종전 화면이 쓰던 그 한 마디 그대로(0글자 바뀜).
  if (!String(raw ?? '').trim() || !Number.isFinite(v) || v === 0) return '사이즈 입력'
  if (v < 0) {
    return '사이즈는 0보다 커야 합니다 — 음수로는 주문 수량이 0 이 되어 조건에 닿아도 진입하지 않습니다'
  }
  // ★주식류·국내 파생의 ‹수량› 은 엔진이 `int()` 로 내린다★ 그래서 1 미만은 0 이다.
  //   (`_STOCK_LIKE = ("stock", "us_stock", "kr_futures", "kr_options")`)
  if (sizeType === 'shares' && STOCK_LIKE_ASSET_CLASSES.has(String(assetClass ?? '').toLowerCase())) {
    if (v < 1) {
      const unit = scheduledQtyUnit(assetClass)
      // 「0주 으로」 가 아니라 「0주로」 · 「0계약으로」 — 받침을 보고 조사를 고른다.
      //   한글 음절은 (코드 - 0xAC00) % 28 === 0 일 때 받침이 없다. 서버 짝과 같은 셈이다.
      const code = unit.charCodeAt(unit.length - 1)
      const josa = code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 ? '으로' : '로'
      return `수량은 1${unit} 이상이어야 합니다 — 1${unit} 미만은 0${unit}${josa} 내려가 조건에 닿아도 진입하지 않습니다`
    }
    // ★분할매수 회는 엔진이 사이즈를 ⟪횟수로 나눈 뒤⟫ `int()` 로 내린다★
    //   `tranche_size = entry_size_value / count`(`engine:3625`) · 나머지를 마지막
    //   조각에 몰아주는 줄은 0줄이다 ⟹ `수량 ÷ 횟수 < 1` 이면 ★모든 조각이 0★ 이고
    //   `split_buy_done` 도 안 늘어 영영 그렇다. 서버가 같은 셈으로 400 을 돌려준다
    //   (`scheduled_shares_below_one_reason`) — 그 문장을 ⟪그대로⟫ 적는다.
    // ★「횟수 이상」 이 아니라 `v / count < 1` 로 센다★ 엔진이 그 순서로 세기 때문이다
    //   (`2.5주 ÷ 2회 = 1.25` 는 `int` 가 1 로 내려 실제로 주문이 나간다).
    // ★못 읽은 횟수·1 이하는 1 로 본다★ 지어낸 횟수로 막지 않는다(§178).
    const rawCount = Number(splitBuyCount ?? 1)
    const count = Number.isFinite(rawCount) && rawCount >= 1 ? Math.floor(rawCount) : 1
    if (count > 1 && v / count < 1) {
      const unit = scheduledQtyUnit(assetClass)
      const code = unit.charCodeAt(unit.length - 1)
      const josa = code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 ? '으로' : '로'
      // 자리수 4 는 서버 짝(`_qty_num` 의 `{v:,.4f}`)·엔진의 0 사유(`{raw:.4f}`)와
      //   ★같은 자리수★ 다 — 세 자리에서 같은 값을 다르게 적지 않는다.
      const n = (x: number) => x.toLocaleString(undefined, { maximumFractionDigits: 4 })
      return `수량은 분할매수 횟수 이상이어야 합니다(최소 ${count}${unit}) — ${n(v)}${unit} ÷ ${count}회 = 한 조각 ${n(v / count)}${unit}이고, 1${unit} 미만인 조각은 0${unit}${josa} 내려가 조건에 닿아도 한 조각도 진입하지 않습니다`
    }
  }
  // ★거래소 최소 주문금액 — 금액 단위 계좌의 ⟪세 번째 0건⟫ 이다★ 위 두 문은
  //   `int()` 가 도는 주식류만 보고 ★코인·글로벌은 일부러 비켜 둔다★(그 자산군은
  //   소수 수량이 나간다). 그런데 그 계좌에는 ⟪거래소가 금액으로 거절하는⟫ 문턱이
  //   따로 있다 — 그 몫을 아래 한 벌이 본다.
  const minNote = scheduledEntryMinOrderError(sizeType, raw, assetClass, splitBuyCount)
  if (minNote) return minNote
  return null
}

/** 엔진이 수량을 정수로 내리는 자산군 — 백엔드 `_STOCK_LIKE` 와 ★같은 넷★ 이다. */
const STOCK_LIKE_ASSET_CLASSES = new Set(['stock', 'us_stock', 'kr_futures', 'kr_options'])

/**
 * ★거래소 ⟪최소 주문금액⟫ 에 못 미치는 ‹사이즈› — 등록은 되지만 주문이 ⟪전부 거부된다⟫.
 *
 * ★왜 필요한가(2026-10-15 · 소스로 셌다 · 추측 0건)★
 * ⑴ ★판정은 모의계좌·실계좌 양쪽에 있다★ 모의투자 계좌는
 *   `engine/paper_account.py:418` 이 `ref * qty < min_order_amount` 면 ⟪주문을
 *   거절한다⟫(「최소 주문금액은 … 입니다」 · side 를 가리지 않는다). 그 수는
 *   거래소 규정을 베낀 것이다(`services/paper_trading_service.MARKETS` 의 주석이
 *   「업비트 원화마켓」·「바이낸스」 를 적어 두었다) — 실계좌도 같은 문턱으로 거절한다.
 * ⑵ ★그 수를 읽는 자리가 앱에 0곳이었다★ `git grep min_order_amount` 를
 *   `alpha-desktop/src`·`alpha-mobile` 전부에 돌리면 ★0건★ 이다. 서버는
 *   `/market-rules`(`routes/public_candles.py:960`)로 조회마다 내려주고 있고,
 *   ★랜딩(`_homepage_cafe24/finqai.php:8134`)은 그 수로 「최소 주문금액 … 에 못
 *   미쳐 주문이 거부됩니다」 를 ⟪가입 전부터⟫ 적는다★ — 돈을 내고 앱에서 전략을
 *   등록하는 고객만 그 말을 들을 자리가 없었다.
 * ⑶ ★앞 조각은 ⟪미리 채우는 숫자⟫ 만 고쳤다★ 형제 `marketplaceSizePrefill` 머리말이
 *   「코인은 최소 주문금액 5,000원이 있어 … 조용히 실패한다」 를 적고 기본값을
 *   고쳤다 — 손으로 3,000 을 적는 회는 그대로 통과했다.
 * ⑷ ★분할매수는 그 문턱을 ⟪나눠서⟫ 넘는다★ `tranche_size = entry_size_value / count`
 *   (`engine:3625`)는 ⟪모든⟫ 사이즈 타입에 걸린다 — 20,000원 × 5회면 한 조각이
 *   4,000원이라 ★조각마다 거절★ 이고 `split_buy_done` 도 안 늘어 영영 그렇다.
 * ⑸ ★위 두 문이 이 자산군을 ⟪일부러⟫ 비켜 두었다★ `scheduledEntrySizeError` ·
 *   `scheduledEntryAmountZeroQtyError` 는 둘 다 「코인·글로벌은 `int()` 가 없어
 *   막지 않는다」 고 적어 두었다 — 그 비워 둔 자리의 ★다른 문턱★ 이 이것이다.
 *
 * ★모르면 침묵한다(§178)★
 *   · 금액 단위(`krw`·`usdt`)만 본다 — `shares` 는 금액이 아니고
 *     `percent_balance` 는 잔고를 모르면 금액을 알 수 없다.
 *   · ★단위가 문턱의 통화와 같아야 본다★ 코인의 5,000 은 ⟪원⟫ 이고 글로벌의
 *     10·5 는 ⟪USDT⟫ 다 — 고객이 다른 단위를 고른 회에는 셀 수가 없어 0픽셀이다.
 *   · 문턱이 0 인 자산군(국내·해외주식 — 최소 주문금액 규정이 없다)·처음 보는
 *     자산군은 ★0픽셀★ 이다. 지어낸 문턱으로 막지 않는다.
 */
export function scheduledEntryMinOrderError(
  sizeType: string,
  raw: string,
  assetClass?: string | null,
  splitBuyCount?: number | string | null,
): string | null {
  const rule = MIN_ORDER_AMOUNT[String(assetClass ?? '').trim().toLowerCase()]
  if (!rule || rule.sizeType !== sizeType) return null
  const v = Number(raw)
  // 빈칸·글자·0 이하는 ★형제 문이 이미 말한다★ — 같은 회에 두 마디를 하지 않는다.
  if (!Number.isFinite(v) || v <= 0) return null
  // ★못 읽은 횟수·1 이하는 1 로 본다★ 지어낸 횟수로 막지 않는다(§178).
  const rawCount = Number(splitBuyCount ?? 1)
  const count = Number.isFinite(rawCount) && rawCount >= 1 ? Math.floor(rawCount) : 1
  const per = v / count
  if (per >= rule.min) return null
  const n = (x: number) => x.toLocaleString(undefined, { maximumFractionDigits: 8 })
  if (count > 1) {
    return `사이즈는 분할매수 횟수 × 최소 주문금액 이상이어야 합니다(최소 ${n(rule.min * count)}${rule.unit}) — ${n(v)}${rule.unit} ÷ ${count}회 = 한 조각 ${n(per)}${rule.unit} 이고, 거래소 최소 주문금액 ${n(rule.min)}${rule.unit} 에 못 미치는 조각은 주문이 거부됩니다`
  }
  return `사이즈는 ${n(rule.min)}${rule.unit} 이상이어야 합니다 — 거래소 최소 주문금액 ${n(rule.min)}${rule.unit} 에 못 미치는 주문은 거부됩니다`
}

/**
 * ★거래소 ⟪최소 주문금액⟫ 에 못 미치는 ⟪청산 조각⟫ — 익절·손절이 걸려도 ★그 매도가 거부된다★.
 *
 * ★왜 필요한가(2026-10-15 · 소스로 셌다 · 추측 0건)★
 * ⑴ ★판정은 side 를 가리지 않는다★ 바로 위 형제(`scheduledEntryMinOrderError`)가 막는
 *   그 문턱은 ⟪사는 쪽⟫ 만의 것이 아니다 — `engine/paper_account.py:418` 의 그 자리
 *   주석이 「★판정은 side 를 가리지 않는다★ 랜딩이 그렇게 안내한다」 라고 적어 두었다.
 *   ⟹ 청산 조각이 문턱 미만이면 ★그 매도가 거절된다★.
 * ⑵ ★청산은 ⟪조각⟫ 으로 나간다★ 익절·손절·트레일링 ⟪전부⟫ 가 `split_sell_count > 1`
 *   이면 `_split_sell_tranche` 로 내려가고(`engine:4840`), 조각 수량은
 *   `total_qty / remaining_tranches`(`:3786`)다 — 코인·글로벌은 `int()` 가 없어
 *   ⟪명목금액 ≈ 사이즈 ÷ 횟수⟫ 다(금액 단위 수량은 `size / price` · `:1803`).
 * ⑶ ★거절되면 포지션이 ⟪나가지 않는다⟫★ 그 자리는 거절을 받으면
 *   `split_sell_done` 을 ⟪늘리지 않고⟫ 「남은 보유분을 그대로 들고 있습니다 —
 *   다음 점검에서 다시 시도합니다」 를 적고 `return` 한다(`:3900`~`:3909` ·
 *   주석이 「포지션 유지, 다음 폴링 재시도」 다). ⟹ ★손절선을 지나도 안 팔린다★.
 * ⑷ ★랜딩은 ⟪가입 전부터⟫ 그 수를 경고하는데 앱은 0곳이었다★
 *   `_homepage_cafe24/finqai.php:8160`~ 가 「청산을 N조각으로 나누면 한 조각이 … 최소
 *   주문금액은 … 입니다 — ★그 매도가 거부됩니다★」 를 적고 ⟪조각 수를 줄이는 고치기⟫
 *   까지 내준다. 앱에서 그 셈을 하는 자리는 ★PC·폰 통틀어 0곳★ 이었다(형제 조각
 *   `ᵈʳᵛ-ᵐⁿᵒʳᵈᵉⁿᵗ ㊂` 가 「청산 쪽 문턱은 아직 0곳이다」 로 적어 둔 그 자리다).
 *
 * ★막지 않는다★ 서버가 거절하는 값이 아니다 — 그 전략은 정상 등록되고 진입도 한다
 *   (사는 쪽 문턱은 형제가 따로 본다). ⟪적어 둔 대로 청산되지 않는 한 칸⟫ 만 말한다.
 *
 * ★모르면 침묵한다(§178)★
 *   · 금액 단위(`krw`·`usdt`)이고 ★단위가 문턱의 통화와 같아야★ 센다 — 형제와 같은 규율이다.
 *   · ★분할매도가 1회면 0픽셀★ 전량청산은 조각이 없어 보유 전부가 한 번에 나간다.
 *   · ★차수 물타기가 도는 회는 침묵한다★ 물타기는 보유를 ⟪늘린다⟫(`engine:3185`
 *     `prev_qty + qty`) — 조각도 그만큼 커지므로 「거부된다」 고 적을 수 없다.
 *   · 분할매수는 ⟪침묵하지 않는다⟫ — 조각들의 합이 사이즈라 보유가 늘지 않는다
 *     (일부만 체결된 회는 보유가 ⟪더 작아⟫ 이 말이 그대로 맞다).
 * @returns 그 한 가지일 때만 고객이 읽을 한 줄, 그 밖에는 `null`(0픽셀)
 */
export function scheduledExitMinOrderNote(
  sizeType: string,
  raw: string,
  assetClass?: string | null,
  splitSellCount?: number | string | null,
  dcaAdds?: boolean,
  autoHoldEnabled?: boolean,
): string | null {
  const rule = MIN_ORDER_AMOUNT[String(assetClass ?? '').trim().toLowerCase()]
  if (!rule || rule.sizeType !== sizeType) return null
  const v = Number(raw)
  // 빈칸·글자·0 이하는 ★사는 쪽 앞문이 이미 말한다★ — 같은 회에 두 마디를 하지 않는다.
  if (!Number.isFinite(v) || v <= 0) return null
  // 보유가 늘 수 있는 회 — 조각이 커질 수 있어 「거부된다」 고 적을 수 없다(§178).
  if (dcaAdds) return null
  // ★자동보유선이 켜진 회는 ⟪분할매도가 아예 안 돈다⟫ — 침묵한다(§178)★ 엔진은
  //   `auto_hold_enabled` 면 그 갈래가 매도를 전담하고 정규 청산(익절·손절·분할매도)을
  //   통째로 건너뛴다(`engine:4819` 주석이 「정규 매도 로직 스킵」 이다) ⇒ 그 회에
  //   「익절·손절이 걸려도 조각이 거부된다」 는 ⟪일어나지 않는 일⟫ 이다. 그 회의 몫은
  //   형제 `scheduledAutoHoldMinOrderNote` 가 ⟪계단⟫ 으로 말한다.
  if (autoHoldEnabled) return null
  // ★못 읽은 횟수·1 이하는 1 로 본다★ 지어낸 횟수로 말하지 않는다(§178).
  const rawCount = Number(splitSellCount ?? 1)
  const count = Number.isFinite(rawCount) && rawCount >= 1 ? Math.floor(rawCount) : 1
  if (count < 2) return null
  const per = v / count
  if (per >= rule.min) return null
  const n = (x: number) => x.toLocaleString(undefined, { maximumFractionDigits: 8 })
  // ★조각이 문턱을 넘는 데 필요한 상승률 — 조각 명목금액은 값에 비례한다★
  //   조각 = (사이즈 ÷ 횟수) × (청산가 ÷ 진입가) ⟹ 청산가 ≥ 진입가 × (문턱 × 횟수 ÷ 사이즈).
  //   ★손절·보유선으로 끊기는 회는 값이 진입가 이하라 ⟪언제나⟫ 거부된다★.
  const rise = (rule.min * count / v - 1) * 100
  const maxCount = Math.floor(v / rule.min)
  const how = maxCount >= 2 ? `분할매도를 ${maxCount}회 이하로 줄이거나` : '분할매도를 1회로 두거나'
  return `분할매도 ${count}회는 한 조각이 진입가 기준 ${n(per)}${rule.unit} 이라 거래소 최소 주문금액 ${n(rule.min)}${rule.unit} 에 못 미칩니다 — 값이 ${rise.toLocaleString(undefined, { maximumFractionDigits: 1 })}% 이상 오른 뒤가 아니면 그 매도가 거부되어, 익절·손절이 걸려도 포지션을 그대로 들고 다음 점검에서 다시 시도합니다. ${how} 사이즈를 ${n(rule.min * count)}${rule.unit} 이상으로 올리세요`
}

/**
 * ★자동보유선 ⟪계단⟫ 한 단계가 거래소 최소 주문금액에 못 미치는 회 — ★그 단계의 매도가 거부된다★.
 *
 * ★왜 필요한가(2026-10-15 · 조각 `ᵈʳᵛ-ᵉˣᵗᵐⁿᵒʳᵈ ㊂` · 소스로 셌다 · 추측 0건)★
 * ⑴ ★판정은 side 를 가리지 않는다★ 형제 둘이 쓰는 그 문턱이다
 *   (`engine/paper_account.py:418` — 「★판정은 side 를 가리지 않는다★」).
 * ⑵ ★계단은 ⟪갈수록 작아진다⟫★ 한 단계는 `남은 보유 × scale%` 를 판다
 *   (`_execute_auto_hold_scale` · `engine:3418`~`:3420` · 금액 단위 계좌는 `int()` 가
 *   없어 소수 그대로다) ⇒ 단계마다 남은 보유가 `(1 − scale%)` 배로 줄어드는데
 *   목표가는 `first + level × step` 으로 오르기만 한다. 그래서 ⟪뒤쪽 단계⟫ 에서
 *   먼저 문턱에 걸린다.
 * ⑶ ★걸리면 계단이 ⟪그 자리에서 멈춘다⟫★ 거절을 받은 그 자리는 `auto_hold_level` 을
 *   ⟪늘리지 않고⟫(증가는 성공 뒤 `:3498` 에서만 일어난다) 「보유분을 그대로 들고
 *   있습니다 — 다음 점검에서 다시 시도합니다」 를 적고 `return False` 한다
 *   (`:3470`~`:3475`) ⇒ 값이 더 올라도 그 단계를 넘어가지 못해 ★이익 실현이 안 된다★.
 * ⑷ ★랜딩은 그 셈을 ⟪가입 전부터⟫ 적는데 앱은 0곳이었다★
 *   `_homepage_cafe24/finqai.php:8178`~`:8199` 가 ⟪6단계까지 돌며 처음 걸리는 단계⟫ 를
 *   찾아 「자동보유선 N단계에서 파는 금액이 … 그 매도가 거부됩니다」 를 적는다.
 *   이 함수는 ★그 되풀이를 그대로★ 옮긴 것이다(단계 수 6도 그 화면과 같다).
 *
 * ★⟪사이즈만으로 센다⟫ — 진입가를 몰라도 된다★ 금액 단위 계좌의 수량은
 *   `qty = size / price`(`engine:1803`)이므로 `총 보유 × 진입가 ≈ 사이즈` 다 ⇒
 *   k단계의 매도금액은 `사이즈 × (1−s)^k × s × (1 + (first + k·step)/100)` 이고
 *   ★진입가가 약분되어 사라진다★(랜딩도 같은 셈을 한다).
 *
 * ★고치는 법은 ⟪사이즈⟫ 가 믿을 수 있는 쪽이다(§178)★ 랜딩은 「단계마다 파는 비중을
 *   늘리거나」 를 먼저 적지만 ★그것은 언제나 참이 아니다★ — 비중을 올리면 앞 단계는
 *   커지는 대신 ⟪뒤 단계에 남는 보유⟫ 가 더 빨리 줄어 더 작아진다(`(1−s)^5·s` 는
 *   `s > 1/6` 에서 감소한다). 그래서 ⑴ 사이즈는 ★6단계 전부가 문턱을 넘는 수★ 를
 *   세어 적고 ⑵ 비중은 ★실제로 6단계를 다 넘기는 값을 찾았을 때만★ 적는다.
 *
 * ★모르면 침묵한다(§178)★
 *   · 자동보유선을 ★안 켠 회★ 는 0픽셀이다(그 갈래가 아예 안 돈다).
 *   · 금액 단위(`krw`·`usdt`)이고 ★단위가 문턱의 통화와 같아야★ 센다.
 *   · 사이즈가 ⟪문턱 미만⟫ 인 회는 ★사는 쪽 앞문이 등록을 막는다★ — 같은 회에 두
 *     마디를 하지 않는다(`scheduledEntryMinOrderError`).
 *   · 차수 물타기가 ⟪실제로 도는⟫ 회는 보유가 늘어 조각도 커지므로 침묵한다.
 *   · 세 칸(첫 목표가·상향 스텝·매도비중) 중 하나라도 숫자로 못 읽히거나 비중이
 *     0 이하·100 초과면 0픽셀이다. 지어낸 값으로 말하지 않는다.
 */
export function scheduledAutoHoldMinOrderNote(
  sizeType: string,
  raw: string,
  assetClass: string | null | undefined,
  autoHoldEnabled: boolean,
  firstPct: number | string | null | undefined,
  stepPct: number | string | null | undefined,
  scalePct: number | string | null | undefined,
  dcaAdds?: boolean,
): string | null {
  if (!autoHoldEnabled) return null
  const rule = MIN_ORDER_AMOUNT[String(assetClass ?? '').trim().toLowerCase()]
  if (!rule || rule.sizeType !== sizeType) return null
  const v = Number(raw)
  if (!Number.isFinite(v) || v <= 0) return null
  // 사이즈 자체가 문턱 미만인 회는 ★사는 쪽 앞문이 등록을 막는다★ — 두 마디를 하지 않는다.
  if (v < rule.min) return null
  // 보유가 늘 수 있는 회 — 계단이 커질 수 있어 「거부된다」 고 적을 수 없다(§178).
  if (dcaAdds) return null
  const first = Number(firstPct)
  const step = Number(stepPct)
  const scale = Number(scalePct)
  if (!Number.isFinite(first) || !Number.isFinite(step) || !Number.isFinite(scale)) return null
  if (first < 0 || step < 0 || scale <= 0 || scale > 100) return null
  // ★랜딩의 그 되풀이를 그대로 옮긴다★ `finqai.php:8181`~`:8190` — 남은 보유는
  //   `(1 − s)` 배로 줄고 목표가는 `first + k·step` 으로 오른다. 6 은 그 화면이 그리는
  //   단계 수다. 돌려주는 값은 ⟪그 안에서 가장 작은 매도금액⟫ 이다.
  const worstAmount = (pct: number): number => {
    const s = pct / 100
    let rem = 1
    let worst = Number.POSITIVE_INFINITY
    for (let lv = 0; lv < 6 && rem > 0; lv++) {
      const amt = v * rem * s * (1 + (first + lv * step) / 100)
      if (amt < worst) worst = amt
      rem -= rem * s
    }
    return worst
  }
  // ★처음 걸리는 단계★ 랜딩과 같이 앞에서부터 세고 첫 실패에서 멈춘다.
  const s0 = scale / 100
  let rem0 = 1
  let badLevel = 0
  let badAmount = 0
  for (let lv = 0; lv < 6 && rem0 > 0 && !badLevel; lv++) {
    const amt = v * rem0 * s0 * (1 + (first + lv * step) / 100)
    if (amt < rule.min) {
      badLevel = lv + 1
      badAmount = amt
    }
    rem0 -= rem0 * s0
  }
  if (!badLevel) return null
  const n = (x: number) => x.toLocaleString(undefined, { maximumFractionDigits: 8 })
  // ★사이즈 — 6단계 전부가 문턱을 넘는 수★ 매도금액은 사이즈에 ⟪비례⟫ 하므로
  //   `문턱 ÷ (가장 작은 단계의 비율)` 이다. 고객이 적는 자리수로 ★올림★ 한다
  //   (내림하면 「이 수 이상으로 올리세요」 가 거짓이 된다).
  const needSize = Math.ceil(rule.min * v / worstAmount(scale) / rule.roundUp) * rule.roundUp
  // ★비중은 ⟪실제로 6단계를 다 넘기는 값⟫ 을 찾았을 때만 적는다★ 올리면 뒤 단계가
  //   더 작아지는 갈래가 있어 「이상」 이라 적을 수 없다 — 찾은 그 수만 적는다.
  //   100%(첫 목표가에서 전량 매도)는 계단이 아니므로 고치는 법으로 내주지 않는다.
  let okScale = 0
  for (let c = Math.floor(scale) + 1; c < 100 && !okScale; c++) {
    if (worstAmount(c) >= rule.min) okScale = c
  }
  const how = okScale ? `매도비중을 ${okScale}% 로 올리거나 ` : ''
  return `자동보유선 ${badLevel}단계에서 파는 금액이 진입가 기준 ${n(badAmount)}${rule.unit} 이라 거래소 최소 주문금액 ${n(rule.min)}${rule.unit} 에 못 미칩니다 — 값이 그 목표가에 닿아도 그 매도가 거부되어 계단이 ${badLevel}단계에서 멈춘 채 보유분을 그대로 들고 다음 점검에서 다시 시도합니다. ${how}사이즈를 ${n(needSize)}${rule.unit} 이상으로 올리세요`
}

/**
 * ★절반익절이 파는 ⟪보유의 절반⟫ 이 거래소 ⟪최소 주문금액⟫ 에 못 미치는 회 —
 *   ★목표선에 닿아도 그 매도가 거부되고, 그 회에는 익절·트레일링이 평가조차 되지 않는다★.
 *
 * ★왜 필요한가(2026-10-16 · 소스로 셌다 · 추측 0건)★
 * ⑴ ★판정은 side 를 가리지 않는다★ 형제 둘이 쓰는 그 문턱이다
 *   (`engine/paper_account.py:418` — 「★판정은 side 를 가리지 않는다★」).
 * ⑵ ★절반매도는 ⟪보유의 절반⟫ 을 판다 — 보유수량 칸과 무관하다★
 *   `sell_qty = int(total / 2) if ac in _STOCK_LIKE else total / 2`
 *   (`engine/scheduled_strategy_engine.py:3244`) — 금액 단위 계좌(`krw`·`usdt`)는
 *   `int()` 가 없어 ★정확히 절반★ 이다. 「25%」 로 둔 회에도 절반이 나가는 그 사정은
 *   형제 `envHoldQtyFractionNotes` 가 따로 말한다(이 줄은 ⟪금액⟫ 만 센다).
 * ⑶ ★트리거는 ⟪그 등록이 싣는 목표선⟫ 이다★ `profit_pct >= strategy.half_sell_pct`
 *   (`:4825`) ⟹ 매도 시점의 값은 `진입가 × (1 + half_sell_pct/100)` 이상이고,
 *   금액 단위 계좌의 수량은 `qty = size / price`(`:1803`)라 ★총 보유 × 진입가 ≈ 사이즈★
 *   이므로 ⟪절반매도 금액 ≈ (사이즈 ÷ 2) × (1 + 목표선/100)⟫ 다 — ★진입가가 약분된다★
 *   (형제 `scheduledAutoHoldMinOrderNote` 와 같은 셈이다).
 * ⑷ ★★거부되면 ⟪익절이 영영 안 나간다⟫ — 형제 둘보다 사납다★★ 거절을 받은 그 자리는
 *   `half_sold` 를 ⟪True 로 만들지 못하고⟫ `return False` 한다(`:3330`~`:3337`).
 *   그런데 부르는 쪽은 ★`_half_sell_qty_zero` 가 True 인 ⟪수량 0⟫ 갈래 하나만★ 아래로
 *   통과시키고(`:4828`~`:4834`) 거절은 그대로 `return` 한다 ⇒ ⟪3) 청산(TP/트레일링)⟫
 *   블록(`:4836`~)에 ★닿지 못한다★. 그리고 `take_profit_pct` 와 `half_sell_pct` 는
 *   폼이 ⟪같은 목표선⟫ 으로 싣는다(`StrategyForm.tsx:704`·`:1156`) ⟹ 목표선에 닿은
 *   순간부터 ★익절이 평가조차 되지 않는다★.
 * ⑸ ★손절·보유선은 ⟪그대로 나간다⟫ — 그렇게 적지 않는다(§178)★ 그 둘은
 *   `change_pct` 가 ⟪음수⟫ 일 때만 걸리는데(`:804`~`:809`) 그 회에는 `profit_pct` 가
 *   트리거 미만이라 이 갈래가 아예 안 돈다. 그래서 문장은 ⟪익절·트레일링⟫ 까지만
 *   말한다 — 트레일링은 값이 ⟪오른 채⟫ 끌려 내려올 때 걸려(`:812`~`:817`) 실제로 막힌다.
 *
 * ★막지 않는다★ 서버가 거절하는 값이 아니다 — 그 전략은 정상 등록되고 진입도 한다.
 *   ⟪적어 둔 대로 익절되지 않는 한 칸⟫ 만 말한다.
 *
 * ★모르면 침묵한다(§178)★
 *   · 금액 단위(`krw`·`usdt`)이고 ★단위가 문턱의 통화와 같아야★ 센다 — 형제와 같은 규율이다.
 *     ‹수량›(국내 파생) 계좌의 그 실패는 ⟪0계약⟫ 이라 형제 `formHalfSellQtyFloorNotes` 몫이다.
 *   · ★절반익절이 실리지 않는 회는 0픽셀★ 보유수량 100%·자동보유선·목표선이 서버 범위
 *     (0.1~100) 밖 ⟹ 부르는 쪽이 `envSentHalfSellPct` 로 이미 걸러 `null` 을 넘긴다.
 *   · ★차수 물타기가 도는 회는 침묵한다★ 물타기는 보유를 ⟪늘린다⟫(`engine:3185`
 *     `prev_qty + qty`) — 절반도 그만큼 커지므로 「거부된다」 고 적을 수 없다.
 *     분할매수는 ⟪침묵하지 않는다⟫ — 조각들의 합이 사이즈라 보유가 늘지 않는다.
 * @returns 그 한 가지일 때만 고객이 읽을 한 줄, 그 밖에는 `null`(0픽셀)
 */
export function scheduledHalfSellMinOrderNote(
  sizeType: string,
  raw: string,
  assetClass?: string | null,
  halfSellPctSent?: number | null,
  dcaAdds?: boolean,
): string | null {
  const rule = MIN_ORDER_AMOUNT[String(assetClass ?? '').trim().toLowerCase()]
  if (!rule || rule.sizeType !== sizeType) return null
  const v = Number(raw)
  // 빈칸·글자·0 이하는 ★사는 쪽 앞문이 이미 말한다★ — 같은 회에 두 마디를 하지 않는다.
  if (!Number.isFinite(v) || v <= 0) return null
  // 보유가 늘 수 있는 회 — 절반이 커질 수 있어 「거부된다」 고 적을 수 없다(§178).
  if (dcaAdds) return null
  // 절반익절이 안 실리는 회(보유수량 100%·자동보유선·목표선 범위 밖)는 할 말이 0줄이다.
  const hsp = Number(halfSellPctSent)
  if (halfSellPctSent == null || !Number.isFinite(hsp) || hsp <= 0) return null
  // ★트리거 시점이 ⟪가장 작은⟫ 회다★ 값이 더 오르면 금액도 커지므로, 여기서 넘으면 할 말이 없다.
  const amt = (v / 2) * (1 + hsp / 100)
  if (amt >= rule.min) return null
  const n = (x: number) => x.toLocaleString(undefined, { maximumFractionDigits: 8 })
  // ★그 매도가 문턱을 넘는 데 필요한 상승률★ 절반매도 금액은 값에 ⟪비례⟫ 한다 —
  //   (사이즈 ÷ 2) × (청산가 ÷ 진입가) ≥ 문턱 ⟹ 청산가 ≥ 진입가 × (2 × 문턱 ÷ 사이즈).
  //   위 게이트가 `amt < rule.min` 이므로 이 수는 ★언제나 목표선보다 크다★.
  const rise = (2 * rule.min / v - 1) * 100
  // ★사이즈 — 트리거에서 문턱을 넘는 수★ 고객이 적는 자리수로 ★올림★ 한다(내림하면
  //   「이 수 이상으로 올리세요」 가 거짓이 된다 · 형제와 같은 규율이다).
  const needSize = Math.ceil((2 * rule.min) / (1 + hsp / 100) / rule.roundUp) * rule.roundUp
  return `절반익절은 목표선 +${n(hsp)}% 에서 ★보유의 절반★ 을 파는데, 그 금액이 진입가 기준 ${n(amt)}${rule.unit} 이라 거래소 최소 주문금액 ${n(rule.min)}${rule.unit} 에 못 미칩니다 — 값이 ${rise.toLocaleString(undefined, { maximumFractionDigits: 1 })}% 이상 오른 뒤가 아니면 그 매도가 거부되고, 거부된 회에는 익절·트레일링이 평가조차 되지 않아 ★목표선에 닿아도 이익 실현이 안 됩니다★. 보유수량을 100%(전량익절)로 두거나 사이즈를 ${n(needSize)}${rule.unit} 이상으로 올리세요`
}

/**
 * 자산군별 ⟪거래소 최소 주문금액⟫ — 백엔드 `paper_trading_service.MARKETS` 의
 * `min_order_amount` 를 ★그대로★ 옮긴 수다(지어낸 수 0개).
 *
 * ★문턱이 0 인 자산군은 ⟪여기 없다⟫★ `stock`(국내주식 — 규정 없음)·`us_stock`
 * (해외주식 — 0)·국내 파생(단위가 ⟪계약 수⟫ 라 이 문이 안 본다)은 키가 없어 그대로
 * 통과한다. 백엔드가 그 수를 넣는 날 ⟪여기도 넣어야 한다⟫.
 */
const MIN_ORDER_AMOUNT: Record<string, { sizeType: string; min: number; unit: string; roundUp: number }> = {
  // 업비트 원화마켓 5,000원 (`MARKETS['crypto'].min_order_amount`)
  // `roundUp` 은 ⟪고치는 법에 적을 사이즈를 올림할 자리⟫ 다 — 고객이 그 칸에 실제로
  //   적는 자리수여야 한다(원은 100원 · USDT 는 1). 문턱이 아니라 ★표기★ 의 수다.
  crypto: { sizeType: 'krw', min: 5000, unit: '원', roundUp: 100 },
  // 바이낸스 현물 10 USDT (`MARKETS['spot']`)
  spot: { sizeType: 'usdt', min: 10, unit: 'USDT', roundUp: 1 },
  // 바이낸스 선물 5 USDT (`MARKETS['futures']`) — 레버리지는 ⟪증거금⟫ 을 줄이지
  //   ⟪명목금액⟫ 을 줄이지 않는다(`_calc_qty` 에 배수가 0건 · `engine:1803`).
  futures: { sizeType: 'usdt', min: 5, unit: 'USDT', roundUp: 1 },
}

/**
 * ‹가격이상› 으로 걸어 둔 전략이 ★영영 0주로 지나가는 것★ 을 등록 자리에서 막는다.
 *
 * ★왜 필요한가(2026-10-03 · 조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊄)★ 형제
 * `scheduledEntrySizeError` 는 엔진이 0 을 돌려주는 경우 ★둘★ 만 막았다(음수 ·
 * ‹수량› 1 미만). 그 함수의 주석이 스스로 적어 둔 ★세 번째★ 가 열려 있었다 —
 * 「그 까닭(`_qty_zero_reason`)은 조건이 도달한 뒤에야 카드에 적힌다」.
 *
 * ★★이 한 가지는 등록하는 순간 이미 증명된다(§178 — 추측 0건)★★
 *   ⑴ ‹가격이상› 의 발화 조건은 `current_price >= entry_value` 다
 *     (`engine/scheduled_strategy_engine.py:401`) — ★체결가는 진입 가격 이상★ 이다.
 *   ⑵ 금액 단위(`krw`·`usdt`)의 수량은 `qty = size_value / current_price` 다(`:1787`).
 *   ⑶ 주식류·국내 파생은 그 뒤 `int(qty)` 로 내린다
 *     (`_STOCK_LIKE` · `:1812`) — 1 미만은 ★0★ 이다.
 *   ⑴·⑵ 로 `qty <= size_value / entry_value` 이므로, ★사이즈 < 진입 가격★ 이면
 *   `qty < 1` 이고 ⑶ 이 그것을 0 으로 내린다. 즉 ★어떤 가격에 발화해도 주문은 0건★ 이다.
 *   그래도 전략은 등록되어 카드에 「감시중」 으로 서고, 고객은 ★값이 진입 가격을
 *   넘는 날★ 까지 그 까닭을 들을 자리가 0곳이다.
 *
 * ★증명되는 쪽만 막는다★ ‹가격이하›(`price_below`)는 체결가가 진입 가격 ★이하★ 라
 * `qty >= size_value / entry_value` 다 — 사이즈가 작아도 1 이상이 될 수 있으므로
 * ★막지 않는다★. RSI·MA·`market` 은 발화 가격을 등록 시점에 알 수 없어 ★막지 않는다★.
 * 코인·글로벌(소수 수량이 나가는 계좌)은 `int()` 가 없어 ★막지 않는다★.
 *
 * ★★분할매수가 그 1 미만을 «만든다»(2026-10-03 · 조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊉)★★
 * `split_buy_count > 1` 이면 진입은 `_execute_entry` 가 ★아니라★ `_split_buy_tranche`
 * 하나로만 가고(`engine:4479`) 그 함수는 ★사이즈를 횟수로 나눈다★
 * (`tranche_size = entry_size_value / count` · `:3495` · 나머지를 마지막 조각에
 * 몰아주는 줄은 0줄). 그 몫이 다시 `_calc_qty` 로 가므로 ⑴~⑶ 의 셈은
 * ★`사이즈 ÷ 횟수`★ 에 걸린다 ⇒ ⟨국내주식 ‹가격이상 70,000› × ‹KRW 200,000› ×
 * ‹분할 5회›⟩ 는 조각마다 `40,000 / 70,000 = 0.57` → `int` → ★0★ 이고
 * ★모든 조각이 주문 0건★ 인데 카드는 「감시중」 으로 선다. 종전 이 문은 `사이즈`
 * 자체만 봤으므로 `200,000 >= 70,000` 이라 ★그대로 통과시켰다★.
 * (서버 짝은 이 경우를 세지 않는다 — 금액은 ÷현재가 라서 ‹가격이상› 한 경우만
 * 등록 시점에 알 수 있고, 그 판정은 화면의 셈이다.)
 *
 * @param sizeType        `usdt|krw|shares|percent_balance` — 금액 둘만 본다
 * @param entrySize       사이즈 칸에 적힌 글자 그대로
 * @param entryType       진입 조건 id — `price_above` 만 본다
 * @param entryValue      진입 가격 칸에 적힌 글자 그대로
 * @param assetClass      `int()` 가 도는 자산군인지와 수량 단위 글자를 고른다
 * @param amountUnitLabel 화면이 이미 그 칸 옆에 찍고 있는 금액 단위 글자
 *                        (`scheduledSizeUnitLabel` 의 답 — 새 낱말을 만들지 않는다).
 *                        ★여기서 그 함수를 부르지 않는다★ `scheduledSizeUnitSwitch`
 *                        → `scheduledAssetSwitch` → 이 파일로 순환 import 가 된다.
 * @param splitBuyCount   ★분할매수 횟수★ 엔진은 그 회에 사이즈를 ★횟수로 나눈 조각★ 으로
 *                        주문한다(`_split_buy_tranche` · `engine:3495`) — 안 주면 1 회로
 *                        본다(종전 호출은 0글자도 바뀌지 않는다).
 * @returns 막아야 하면 고객이 읽을 한 줄, 괜찮으면 `null`
 */
export function scheduledEntryAmountZeroQtyError(
  sizeType: string,
  entrySize: string,
  entryType: string,
  entryValue: string,
  assetClass?: string | null,
  amountUnitLabel?: string | null,
  splitBuyCount?: number | string | null,
): string | null {
  if (sizeType !== 'krw' && sizeType !== 'usdt') return null
  if (entryType !== 'price_above') return null
  if (!STOCK_LIKE_ASSET_CLASSES.has(String(assetClass ?? '').toLowerCase())) return null
  const amount = Number(entrySize)
  const trigger = Number(entryValue)
  // 빈칸·글자·0 이하는 ★형제 두 문이 이미 말한다★ — 같은 회에 두 마디를 하지 않는다.
  if (!Number.isFinite(amount) || amount <= 0) return null
  if (!Number.isFinite(trigger) || trigger <= 0) return null
  // ★분할매수 회는 엔진이 사이즈를 횟수로 나눈다★ `tranche_size = entry_size_value / count`
  //   (`engine:3495`) — 나머지를 마지막 조각에 몰아주는 줄은 0줄이다. 그러므로 참 문턱은
  //   `사이즈 ÷ 횟수 < 진입 가격` 이다. ★못 읽은 횟수·1 이하는 1 로 본다★ 지어낸 횟수로
  //   막지 않는다(§178) — 화면이 보내는 값도 1 이상 20 이하로 다듬어진 뒤 서버로 간다.
  const rawCount = Number(splitBuyCount ?? 1)
  const count = Number.isFinite(rawCount) && rawCount >= 1 ? Math.floor(rawCount) : 1
  const per = amount / count
  if (per >= trigger) return null
  const unit = scheduledQtyUnit(assetClass)
  const label = String(amountUnitLabel ?? '').trim()
  const n = (v: number) => v.toLocaleString(undefined, { maximumFractionDigits: 8 })
  if (count > 1) {
    return (
      `사이즈는 분할매수 횟수 × 진입 가격보다 커야 합니다 — ${n(trigger)}${label} 이상에서 체결되는데 ` +
      `${n(amount)}${label} ÷ ${count}회 = 한 조각 ${n(per)}${label} 이면 수량이 1${unit} 미만이 되어 ` +
      `0${unit}${zeroQtyJosa(unit)} 내려가 조건에 닿아도 한 조각도 진입하지 않습니다`
    )
  }
  return (
    `사이즈는 진입 가격보다 커야 합니다 — ${n(trigger)}${label} 이상에서 체결되므로 ` +
    `${n(amount)}${label} 이면 수량이 1${unit} 미만이 되어 ` +
    `0${unit}${zeroQtyJosa(unit)} 내려가 조건에 닿아도 진입하지 않습니다`
  )
}

/**
 * 「0주로」·「0계약으로」 — 받침을 보고 조사를 고른다(한글 음절은
 * `(코드 - 0xAC00) % 28 === 0` 일 때 받침이 없다). 서버 짝(`_shares_floor_note`)과
 * ★같은 셈★ 이다.
 *
 * ★형제 `scheduledEntrySizeError` 안의 같은 두 줄을 이것으로 바꾸지 않았다★ 그 함수의
 * 본문은 폰 사본과 ★한 글자도 달라서는 안 되고★(`scripts/check_qty_text_parity.py`
 * 「예약매매 사이즈 앞문」) 폰 쪽에는 이 helper 가 아직 없다. 폰 사본을 같이 옮기는
 * 것은 이 조각보다 크다 — BACKLOG 에 남긴다.
 */
function zeroQtyJosa(unit: string): string {
  const code = unit.charCodeAt(unit.length - 1)
  return code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 ? '으로' : '로'
}
