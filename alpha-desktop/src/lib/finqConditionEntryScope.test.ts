import { describe, it, expect } from 'vitest'
import {
  FINQ_CONDITION_ASSET_CLASSES,
  finqConditionAssetBlockNote,
  finqConditionEntryAvailable,
  finqConditionEntryOptionLabel,
  finqConditionPreviewBlockNote,
} from './finqConditionEntryScope'

describe('finqConditionEntryAvailable — 서버 가드와 같은 잣대', () => {
  it('서버 `_FINQ_CONDITION_ASSET_CLASSES` 와 같은 세 자산군만 통과시킨다', () => {
    expect([...FINQ_CONDITION_ASSET_CLASSES]).toEqual(['stock', 'us_stock', 'crypto'])
    for (const ac of ['stock', 'us_stock', 'crypto']) {
      expect(finqConditionEntryAvailable(ac)).toBe(true)
    }
  })

  it('엔진이 일봉을 못 받는 자산군은 막는다', () => {
    for (const ac of ['spot', 'futures', 'kr_futures', 'kr_options']) {
      expect(finqConditionEntryAvailable(ac)).toBe(false)
    }
  })

  it('모르는 값은 막는다 — 되는 쪽으로 넘겨주면 등록만 되고 영영 안 산다', () => {
    expect(finqConditionEntryAvailable('')).toBe(false)
    expect(finqConditionEntryAvailable('bond')).toBe(false)
  })
})

describe('finqConditionAssetBlockNote — 서버가 낼 400 을 누르기 전에 같은 말로', () => {
  it('되는 자산군에는 침묵한다', () => {
    expect(finqConditionAssetBlockNote('stock')).toBeNull()
    expect(finqConditionAssetBlockNote('us_stock')).toBeNull()
    expect(finqConditionAssetBlockNote('crypto')).toBeNull()
  })

  it('막는 자산군은 그 자산군 이름과 함께 사유·고칠 곳을 말한다', () => {
    const note = finqConditionAssetBlockNote('kr_futures')
    expect(note).toContain('국내 선물')
    expect(note).toContain('국내주식·해외주식·코인만 가능')
    // ★가장 중요한 사실★ 그대로 등록하면 조용히 아무 일도 일어나지 않는다(§178).
    expect(note).toContain('영원히 발동하지 않습니다')
    expect(note).toContain('다른 진입 조건을 고르거나')
  })

  it('라벨을 모르는 자산군이면 값을 그대로 적는다 — 지어내지 않는다', () => {
    expect(finqConditionAssetBlockNote('bond')).toContain('조건검색식 진입은 bond 자산군에서는')
  })

  it('폰·서버와 같은 문장이다', () => {
    // alpha-mobile/src/lib/finqConditionEntry.ts 의 자산군 갈래와 한 글자도 다르면 안 된다.
    expect(finqConditionAssetBlockNote('futures')).toBe(
      '조건검색식 진입은 글로벌 선물 자산군에서는 아직 지원하지 않습니다 ' +
        '(국내주식·해외주식·코인만 가능). 그대로 등록하면 시세를 못 받아 조건이 ' +
        '영원히 발동하지 않습니다 — 다른 진입 조건을 고르거나 인스턴스를 바꿔 주세요.',
    )
  })
})

describe('finqConditionEntryOptionLabel — 비활성 항목에 사유를 붙인다', () => {
  it('되는 자산군에는 이름만 적는다', () => {
    expect(finqConditionEntryOptionLabel('stock')).toBe('조건검색식 (핀큐AI)')
  })

  it('막는 자산군에는 어디서 되는지를 항목 이름에 적는다', () => {
    expect(finqConditionEntryOptionLabel('kr_options')).toBe(
      '조건검색식 (핀큐AI) — 국내주식·해외주식·코인만',
    )
  })
})

describe('finqConditionPreviewBlockNote — 등록이 거절할 조합의 성과표를 내지 않는다', () => {
  it('되는 자산군의 미리보기는 그대로 돈다', () => {
    expect(finqConditionPreviewBlockNote('stock')).toBeNull()
    expect(finqConditionPreviewBlockNote('us_stock')).toBeNull()
    expect(finqConditionPreviewBlockNote('crypto')).toBeNull()
  })

  it('막는 자산군은 등록과 **같은 사유**를 앞세운다', () => {
    // 등록 사유(`finqConditionAssetBlockNote`)와 첫 문장이 갈라지면 고객은 두 개의
    // 다른 문제로 읽는다 — 같은 하나의 사실이다.
    const head = '조건검색식 진입은 글로벌 선물 자산군에서는 아직 지원하지 않습니다 (국내주식·해외주식·코인만 가능).'
    expect(finqConditionPreviewBlockNote('futures')?.startsWith(head)).toBe(true)
    expect(finqConditionAssetBlockNote('futures')?.startsWith(head)).toBe(true)
  })

  it('왜 숫자를 안 내는지까지 말한다 — 조회 실패로 읽히면 안 된다', () => {
    // 국내선물·옵션은 지금도 모달이 뜨긴 한다(캔들 0봉 → '데이터 부족').
    // 그러면 고객은 **종목 탓**으로 읽는다 — 사실은 등록 자체가 안 되는 조합이다.
    const note = finqConditionPreviewBlockNote('kr_futures')
    expect(note).toContain('국내 선물')
    expect(note).toContain('등록할 수 없는 조합이라 과거 성과도 내지 않습니다')
    expect(note).toContain('다시 눌러 주세요')
  })

  it('모르는 자산군도 막는다 — 되는 쪽으로 넘기지 않는다', () => {
    expect(finqConditionPreviewBlockNote('')).not.toBeNull()
    expect(finqConditionPreviewBlockNote('bond')).toContain('bond 자산군에서는')
  })

  it('등록 사유와 문장이 완전히 같지는 않다 — 다음에 할 일이 다르다', () => {
    expect(finqConditionPreviewBlockNote('spot')).not.toBe(finqConditionAssetBlockNote('spot'))
    expect(finqConditionAssetBlockNote('spot')).toContain('영원히 발동하지 않습니다')
    expect(finqConditionPreviewBlockNote('spot')).not.toContain('영원히 발동하지 않습니다')
  })
})
