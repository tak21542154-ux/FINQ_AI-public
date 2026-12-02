import { describe, it, expect } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { analysisFieldLabel, isSectionMetaField, sectionView } from './aiAnalysisLabels'

// 아래 payload 들은 PC `aiAnalysisLabels.test.ts` 와 같은 출처
// (`alpha-backend/app/ai/stock_analysis_ai.py` 가 실제로 내리는 모양)다 — 대조 게이트.
describe('analysisFieldLabel', () => {
  it('백엔드가 내리는 지표 키를 고객이 읽는 한글로 옮긴다', () => {
    expect(analysisFieldLabel('vol_ratio')).toBe('거래대금 배율')
    expect(analysisFieldLabel('bb_pos')).toBe('볼린저밴드 위치')
    expect(analysisFieldLabel('macd_hist')).toBe('MACD 히스토그램')
    expect(analysisFieldLabel('market_cap_eok')).toBe('시가총액(억원)')
    expect(analysisFieldLabel('momentum_5d_pct')).toBe('5일 모멘텀(%)')
    expect(analysisFieldLabel('dominance')).toBe('잔량 우위')
  })

  it('모르는 키는 뜻을 지어내지 않고 그대로 돌려준다', () => {
    expect(analysisFieldLabel('brand_new_field')).toBe('brand_new_field')
    expect(analysisFieldLabel('')).toBe('')
  })

  it('available·note 만 뼈대 필드다', () => {
    expect(isSectionMetaField('available')).toBe(true)
    expect(isSectionMetaField('note')).toBe(true)
    expect(isSectionMetaField('indicators')).toBe(false)
  })
})

describe('sectionView', () => {
  it('available:false 는 사유(note)를 앞세운다 — available/note 두 줄로 그리지 않는다', () => {
    const v = sectionView({
      available: false,
      note: '일봉 데이터 없음 (실데이터 미연결)',
      indicators: {},
      interpretation: [],
    })
    expect(v).toEqual({ kind: 'unavailable', note: '일봉 데이터 없음 (실데이터 미연결)' })
  })

  it('재무 미제공(값이 전부 null)도 사유를 낸다 — 0 으로 채우지 않는다', () => {
    const v = sectionView({
      available: false,
      note: '재무 실데이터 없음 (파싱 실패/미제공)',
      metrics: { per: null, eps: null, pbr: null },
      interpretation: [],
    })
    expect(v.kind).toBe('unavailable')
  })

  it('정상 섹션은 available·note 를 뺀 항목만 준다', () => {
    const v = sectionView({
      available: true,
      note: '',
      indicators: { rsi: 28.3, ma5: 71000 },
      interpretation: ['RSI 28 과매도'],
    })
    expect(v.kind).toBe('rows')
    if (v.kind !== 'rows') throw new Error('unreachable')
    expect(v.entries.map(([k]) => k)).toEqual(['indicators', 'interpretation'])
    expect(v.note).toBeUndefined()
  })

  it("호가 '잔량 없음 — 현재가만 제공' 은 값과 사유를 **둘 다** 남긴다(§178)", () => {
    const v = sectionView({
      available: true,
      note: '호가 잔량 없음 (장마감/미연결) — 현재가만 제공',
      summary: [],
      current_price: 71200,
      bid_qty: null,
      ask_qty: null,
    })
    expect(v.kind).toBe('rows')
    if (v.kind !== 'rows') throw new Error('unreachable')
    expect(v.note).toBe('호가 잔량 없음 (장마감/미연결) — 현재가만 제공')
    expect(v.entries.map(([k]) => k)).toContain('current_price')
  })

  it('available:true 라도 그릴 값이 하나도 없으면 사유를 낸다', () => {
    const v = sectionView({ available: true, note: '호가 실데이터 없음', summary: [], current_price: null })
    expect(v).toEqual({ kind: 'unavailable', note: '호가 실데이터 없음' })
  })

  it('사유조차 없으면 빈 상태다 — 문구를 지어내지 않는다', () => {
    expect(sectionView({ available: false, note: '', indicators: {} })).toEqual({ kind: 'empty' })
    expect(sectionView(null)).toEqual({ kind: 'empty' })
    expect(sectionView({})).toEqual({ kind: 'empty' })
    expect(sectionView([])).toEqual({ kind: 'empty' })
  })

  it('뼈대 필드가 없는 객체는 그대로 항목이 된다(백엔드 구조가 바뀌어도 안 깨진다)', () => {
    const v = sectionView({ per: 12.3, pbr: 0.9 })
    expect(v).toEqual({ kind: 'rows', entries: [['per', 12.3], ['pbr', 0.9]] })
  })

  it('문자열 서술은 손대지 않고 그대로 넘긴다', () => {
    expect(sectionView('종합적으로 중립 구간입니다.')).toEqual({
      kind: 'raw', value: '종합적으로 중립 구간입니다.',
    })
    expect(sectionView(['a', 'b'])).toEqual({ kind: 'raw', value: ['a', 'b'] })
  })
})

// ★대조 게이트★ PC 사전과 글자까지 같은지 — 복붙 드리프트를 기계가 잡는다.
describe('PC 사전과 대조', () => {
  it('PC alpha-desktop/src/lib/aiAnalysisLabels.ts 와 FIELD_LABELS 가 완전히 같다', () => {
    const pcPath = path.resolve(__dirname, '../../../alpha-desktop/src/lib/aiAnalysisLabels.ts')
    const pcSrc = fs.readFileSync(pcPath, 'utf-8')
    const pcMatch = pcSrc.match(/const FIELD_LABELS[^{]*\{([\s\S]*?)\n\}/)
    if (!pcMatch) throw new Error('PC FIELD_LABELS 를 못 찾았다 — 파일이 바뀌었는지 확인')
    const keys = [...pcMatch[1].matchAll(/^\s*([a-zA-Z0-9_]+):\s*'([^']*)'/gm)]
    expect(keys.length).toBeGreaterThan(0)
    for (const [, key, label] of keys) {
      expect(analysisFieldLabel(key)).toBe(label)
    }
  })
})
