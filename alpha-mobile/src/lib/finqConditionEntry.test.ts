import { describe, expect, it } from 'vitest'
import {
  finqConditionBuilderCta,
  finqConditionEntryAvailable,
  finqConditionEntryBlockNote,
  finqConditionEntryValue,
  finqConditionPreviewNote,
} from './finqConditionEntry'

const OK = [{ id: 7, name: '내 조건식', rules: [{ metric: 'rsi' }] }]

describe('finqConditionEntryAvailable — 서버 _FINQ_CONDITION_ASSET_CLASSES 와 같은 잣대', () => {
  it('국내주식·해외주식·코인은 고를 수 있다', () => {
    expect(finqConditionEntryAvailable('stock')).toBe(true)
    expect(finqConditionEntryAvailable('us_stock')).toBe(true)
    expect(finqConditionEntryAvailable('crypto')).toBe(true)
  })
  it('글로벌 현물·선물은 못 고른다 — 등록돼도 캔들을 못 받아 영영 발동하지 않는다', () => {
    expect(finqConditionEntryAvailable('spot')).toBe(false)
    expect(finqConditionEntryAvailable('futures')).toBe(false)
  })
})

describe('finqConditionEntryBlockNote', () => {
  it('다 갖추면 막지 않는다', () => {
    expect(
      finqConditionEntryBlockNote({ assetClass: 'stock', conditionId: 7, conditions: OK }),
    ).toBeNull()
  })

  it('지원하지 않는 자산군이면 자산군 이름을 대며 막는다', () => {
    const note = finqConditionEntryBlockNote({ assetClass: 'futures', conditionId: 7, conditions: OK })
    expect(note).toContain('글로벌 선물')
    expect(note).toContain('국내주식·해외주식·코인만 가능')
  })

  it('★PC 에서 만든 국내 선물·옵션 계좌에 내부 코드를 적지 않는다★', () => {
    // 폰은 이 계좌를 만들지 못하지만 PC 에서 만든 것이 폰 목록에 뜨고,
    // 등록 폼은 `selected?.asset_class` 원값을 그대로 넘긴다.
    for (const [ac, label] of [
      ['kr_futures', '국내 선물'],
      ['kr_options', '국내 옵션'],
    ] as const) {
      const note = finqConditionEntryBlockNote({ assetClass: ac, conditionId: 7, conditions: OK })
      expect(note).toContain(label)
      expect(note).not.toContain(ac)
    }
  })

  it('★목록을 못 읽은 것을 "조건식이 없다" 로 단정하지 않는다(§178)★', () => {
    const note = finqConditionEntryBlockNote({
      assetClass: 'stock', conditionId: 7, conditions: [], loadError: 'API Error: 500',
    })
    expect(note).toContain('API Error: 500')
    expect(note).not.toContain('저장된 조건식이 없습니다')
  })

  it('아직 안 읽었으면(null) 기다리라고 한다 — 없다고 하지 않는다', () => {
    const note = finqConditionEntryBlockNote({ assetClass: 'stock', conditions: null })
    expect(note).toContain('읽는 중')
  })

  it('내 조건식이 하나도 없으면 어디서 만드는지 말한다 — ★없는 「탭」을 가리키지 않는다★', () => {
    const note = finqConditionEntryBlockNote({ assetClass: 'stock', conditions: [] })
    expect(note).toContain('조건검색 열기')
    // 이 앱의 탭은 홈·시스템·계좌·정보·마켓 다섯이고 조건검색 탭은 **없다**.
    // 없는 곳으로 보내면 고객은 막힌 채로 앱을 뒤진다.
    expect(note).not.toContain('조건검색 탭')
  })

  it('안 골랐으면 고르라고 한다 — 서버는 여기서 400 을 낸다', () => {
    expect(finqConditionEntryBlockNote({ assetClass: 'stock', conditionId: 0, conditions: OK }))
      .toContain('선택')
  })

  it('목록에 없는 ID 는 막는다', () => {
    const note = finqConditionEntryBlockNote({ assetClass: 'stock', conditionId: 99, conditions: OK })
    expect(note).toContain('찾을 수 없습니다')
  })

  it('★규칙이 없는 조건식은 막는다 — 서버 가드와 같은 조건★', () => {
    const note = finqConditionEntryBlockNote({
      assetClass: 'stock', conditionId: 8, conditions: [{ id: 8, name: '빈 조건식', rules: [] }],
    })
    expect(note).toContain('빈 조건식')
    expect(note).toContain('규칙이 없습니다')
  })

  it('rules 가 없는(undefined) 조건식도 규칙 없음으로 본다', () => {
    expect(
      finqConditionEntryBlockNote({ assetClass: 'stock', conditionId: 9, conditions: [{ id: 9, name: 'X' }] }),
    ).toContain('규칙이 없습니다')
  })

  it('자산군을 먼저 본다 — 조건식이 멀쩡해도 자산군이 아니면 자산군 사유가 나온다', () => {
    expect(finqConditionEntryBlockNote({ assetClass: 'spot', conditionId: 7, conditions: OK }))
      .toContain('글로벌 현물')
  })
})

describe('finqConditionEntryValue — entry_value 는 가격이 아니라 조건식 ID', () => {
  it('고른 ID 를 그대로 싣는다', () => {
    expect(finqConditionEntryValue(7)).toBe(7)
  })
  it('안 골랐으면 0 — 서버가 400 으로 막는다', () => {
    expect(finqConditionEntryValue(null)).toBe(0)
    expect(finqConditionEntryValue(undefined)).toBe(0)
    expect(finqConditionEntryValue(-3)).toBe(0)
  })
})

describe('finqConditionPreviewNote', () => {
  it('조건검색식 진입은 미리보기를 못 낸다고 먼저 말한다', () => {
    expect(finqConditionPreviewNote('finq_condition')).toContain('미리보기를 낼 수 없습니다')
  })
  it('다른 진입 조건에는 아무 말도 하지 않는다', () => {
    expect(finqConditionPreviewNote('rsi_below')).toBeNull()
    expect(finqConditionPreviewNote('market')).toBeNull()
  })
})

describe('finqConditionBuilderCta — 막아 놓고 없는 곳을 가리키지 않는다', () => {
  it('조건식이 0건이면 만들러 갈 칸을 준다 — 고지가 시키는 그 일이다', () => {
    expect(finqConditionBuilderCta({ assetClass: 'stock', loggedIn: true, conditions: [] })).toBe(true)
  })

  it('아직 안 읽었으면 침묵한다 — 「없다」가 아니다(§178)', () => {
    expect(finqConditionBuilderCta({ assetClass: 'stock', loggedIn: true, conditions: null })).toBe(false)
  })

  it('이미 있으면 안 그린다 — 고를 칸이 바로 위에 있다', () => {
    expect(finqConditionBuilderCta({ assetClass: 'stock', loggedIn: true, conditions: OK })).toBe(false)
  })

  it('못 읽은 것은 「없다」가 아니다 — 만들러 보내면 남의 조건식 위에 또 만든다', () => {
    expect(finqConditionBuilderCta({
      assetClass: 'stock', loggedIn: true, conditions: [], loadError: '인증 만료',
    })).toBe(false)
  })

  it('로그아웃이면 안 그린다 — 만들러 가도 저장을 못 한다', () => {
    expect(finqConditionBuilderCta({ assetClass: 'stock', loggedIn: false, conditions: [] })).toBe(false)
  })

  it('자산군이 아예 안 되면 안 그린다 — 만들어 와도 이 진입을 못 쓴다', () => {
    expect(finqConditionBuilderCta({ assetClass: 'futures', loggedIn: true, conditions: [] })).toBe(false)
  })
})
