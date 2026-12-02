// 지표 진입 조건 × 일봉 없는 계좌 — 서버 400 과 **같은 잣대·같은 문장** 인가.
//
// ★문장은 지어낸 것이 아니다★ 아래 기대값은 2026-10-09 에 백엔드
// `scheduled_indicator_no_candles_reason` 을 `.venv` 로 직접 찍어 받은 출력 그대로다
// (네 조건 × `kr_futures`·`kr_options` 여덟 가지를 대조했다).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import {
  INDICATOR_CANDLE_ASSET_CLASSES,
  INDICATOR_ENTRY_TYPES,
  indicatorCandlesAvailable,
  isIndicatorEntryType,
  scheduledIndicatorAssetBlockNote,
} from './scheduledIndicatorEntryScope'

/** 소스를 읽어 배선을 센다 — 저장소가 `core.autocrlf=true` 라 줄끝을 맞춘 뒤 본다. */
const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8').replace(/\r\n/g, '\n')

describe('scheduledIndicatorAssetBlockNote — 서버 400 을 누르기 전에 같은 말로 낸다', () => {
  it('국내 선물 × 지표 넷 — 서버 실측 출력과 한 글자도 다르지 않다', () => {
    expect(scheduledIndicatorAssetBlockNote('kr_futures', 'rsi_below')).toBe(
      'RSI 진입 조건은 국내 선물 계좌에서 아직 돌지 않습니다 — 그 계좌는 지표를 계산할 과거 일봉을 받아올 곳이 없어 엔진이 한 번도 판정하지 못하고, 전략은 주문 0건으로 만료까지 「감시중」 에 머뭅니다. 가격이하·가격이상·즉시 진입으로 등록하세요.',
    )
    expect(scheduledIndicatorAssetBlockNote('kr_futures', 'macd_cross_up')).toContain('MACD 진입 조건은 국내 선물 계좌에서')
    expect(scheduledIndicatorAssetBlockNote('kr_futures', 'ma_cross_up')).toContain('이동평균 진입 조건은 국내 선물 계좌에서')
    expect(scheduledIndicatorAssetBlockNote('kr_futures', 'bb_lower')).toContain('볼린저 진입 조건은 국내 선물 계좌에서')
  })

  it('국내 옵션도 같은 꼴이다 — 자산군 이름만 갈린다', () => {
    expect(scheduledIndicatorAssetBlockNote('kr_options', 'rsi_below')).toBe(
      'RSI 진입 조건은 국내 옵션 계좌에서 아직 돌지 않습니다 — 그 계좌는 지표를 계산할 과거 일봉을 받아올 곳이 없어 엔진이 한 번도 판정하지 못하고, 전략은 주문 0건으로 만료까지 「감시중」 에 머뭅니다. 가격이하·가격이상·즉시 진입으로 등록하세요.',
    )
  })

  it('★일봉이 오는 다섯 자산군은 막지 않는다★ — 실제로 도는 조합이다', () => {
    for (const ac of INDICATOR_CANDLE_ASSET_CLASSES) {
      for (const t of INDICATOR_ENTRY_TYPES) {
        expect(scheduledIndicatorAssetBlockNote(ac, t)).toBeNull()
      }
    }
  })

  it('★지표가 아닌 조건은 막지 않는다★ — 국내 선물·옵션도 현재가는 온다', () => {
    for (const t of ['price_below', 'price_above', 'market', 'finq_condition', 'condition_search']) {
      expect(scheduledIndicatorAssetBlockNote('kr_futures', t)).toBeNull()
      expect(scheduledIndicatorAssetBlockNote('kr_options', t)).toBeNull()
    }
  })

  it('자산군·조건을 못 읽은 회는 지어내 막지 않는다(§178)', () => {
    expect(scheduledIndicatorAssetBlockNote('', 'rsi_below')).toBeNull()
    expect(scheduledIndicatorAssetBlockNote(null, 'rsi_below')).toBeNull()
    expect(scheduledIndicatorAssetBlockNote(undefined, 'rsi_below')).toBeNull()
    expect(scheduledIndicatorAssetBlockNote('kr_futures', '')).toBeNull()
    expect(scheduledIndicatorAssetBlockNote('kr_futures', null)).toBeNull()
    expect(scheduledIndicatorAssetBlockNote('kr_futures', 'unknown_cond')).toBeNull()
  })

  it('대소문자가 섞여 와도 같은 판정이다', () => {
    expect(scheduledIndicatorAssetBlockNote('KR_FUTURES', 'rsi_below')).toContain('RSI 진입 조건은')
    expect(indicatorCandlesAvailable('STOCK')).toBe(true)
  })

  it('두 한 벌의 셈 — 지표 넷 · 일봉 오는 다섯', () => {
    expect([...INDICATOR_ENTRY_TYPES]).toEqual(['rsi_below', 'macd_cross_up', 'ma_cross_up', 'bb_lower'])
    expect([...INDICATOR_CANDLE_ASSET_CLASSES]).toEqual(['stock', 'us_stock', 'crypto', 'spot', 'futures'])
    expect(isIndicatorEntryType('rsi_below')).toBe(true)
    expect(isIndicatorEntryType('price_below')).toBe(false)
    expect(indicatorCandlesAvailable('kr_futures')).toBe(false)
    expect(indicatorCandlesAvailable('kr_options')).toBe(false)
  })
})

describe('「➕ 새 전략 등록」 이 그 한 벌을 실제로 부른다 — 소스로 센다', () => {
  const panel = src('../components/trading/ScheduledStrategyPanel.tsx')

  it('판정을 한 번 만들고 ⑴ 누르기 전 화면에 ⑵ [등록] 문에 둘 다 쓴다', () => {
    expect(panel).toContain("from '../../lib/scheduledIndicatorEntryScope'")
    expect(panel).toContain('const indicatorBlockNote = scheduledIndicatorAssetBlockNote(ac, entryType)')
    expect(panel).toContain('{indicatorBlockNote && (')
    expect(panel).toContain('if (indicatorBlockNote) { toastError(indicatorBlockNote); return }')
  })
})
