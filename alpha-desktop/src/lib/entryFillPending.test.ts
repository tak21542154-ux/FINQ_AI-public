/**
 * 「접수만 됐다」와 「체결됐다」를 가르는 잣대 — 순수 시험 (2026-10-07 · 조각 ᵈʳᵛ-ᶠⁱˡˡᶜᶠᵐᵈᵉᵗ)
 *
 * ★무엇을 지키나★ ⑴ `false` 만 「접수됨」으로 읽는다 ⑵ 구버전 서버(`undefined`)에는
 * 종전 꼴을 지킨다 ⑶ 접수만 된 회의 가격은 「@ 약」 으로 적어 **단정하지 않는다**.
 */
import { describe, it, expect } from 'vitest'
import {
  ENTRY_FILL_CONFIRMED_AT,
  ENTRY_FILL_CONFIRMED_BADGE,
  ENTRY_FILL_PENDING_AT,
  ENTRY_FILL_PENDING_AVG_NOTE,
  ENTRY_FILL_PENDING_BADGE,
  ENTRY_FILL_PENDING_CUT_NOTE,
  ENTRY_FILL_PENDING_DERIVED_NOTE,
  ENTRY_FILL_PENDING_HINT,
  ENTRY_FILL_PENDING_PREFIX,
  ENTRY_FILL_PRICE_ONLY_HINT,
  ENTRY_FILL_QTY_CONFIRMED_SOURCES,
  entryFillAtText,
  entryFillHintText,
  entryFillPriceOnlyPending,
  entryFillQtyPending,
  entryFillAvgNote,
  entryFillAvgPending,
  entryFillAvgPrefix,
  entryFillCutNote,
  entryFillBadgeText,
  entryFillDerivedNote,
  entryFillPending,
} from './entryFillPending'

describe('entryFillPending — `false` 하나만 「접수됨」이다', () => {
  it('서버가 `false` 를 주면 접수만 된 회다', () => {
    expect(entryFillPending(false)).toBe(true)
  })

  it('서버가 `true` 를 주면 체결이 확인된 회다', () => {
    expect(entryFillPending(true)).toBe(false)
  })

  it('구버전 서버(`undefined`)에는 종전 꼴을 지킨다 — 모른다고 겁주지 않는다', () => {
    //: 「0개」와 「모른다」를 가를 근거가 없다. 청산 쪽(`scheduledExitPending`)과 같은 잣대다.
    expect(entryFillPending(undefined)).toBe(false)
    expect(entryFillPending()).toBe(false)
  })
})

describe('entryFillBadgeText — 배지 글자', () => {
  it('접수만 된 회는 「접수됨」 — 「✓ 체결」 로 단정하지 않는다(§178)', () => {
    expect(entryFillBadgeText(false)).toBe(ENTRY_FILL_PENDING_BADGE)
    expect(entryFillBadgeText(false)).not.toContain('✓')
  })

  it('확정된 회·모르는 회는 종전 「✓ 체결」 그대로다', () => {
    expect(entryFillBadgeText(true)).toBe(ENTRY_FILL_CONFIRMED_BADGE)
    expect(entryFillBadgeText(undefined)).toBe(ENTRY_FILL_CONFIRMED_BADGE)
  })

  it('「접수됨」 을 실패로 적지 않는다 — 지정가가 아직 안 닿은 것이다', () => {
    for (const bad of ['실패', '거절', '취소', '오류', '불가']) {
      expect(ENTRY_FILL_PENDING_BADGE).not.toContain(bad)
      expect(ENTRY_FILL_PENDING_HINT).not.toContain(bad)
    }
  })
})

describe('entryFillAtText — 가격을 단정해도 되는가', () => {
  it('접수만 된 회의 가격에는 「약」 이 붙는다 — 그 시점 현재가를 가정한 값이다', () => {
    expect(entryFillAtText(false)).toBe(ENTRY_FILL_PENDING_AT)
    expect(entryFillAtText(false)).toContain('약')
  })

  it('확정된 회·모르는 회는 종전 「@ 」 그대로다 — 글자가 안 늘어난다', () => {
    expect(entryFillAtText(true)).toBe(ENTRY_FILL_CONFIRMED_AT)
    expect(entryFillAtText(undefined)).toBe(ENTRY_FILL_CONFIRMED_AT)
    expect(ENTRY_FILL_CONFIRMED_AT).not.toContain('약')
  })

  it('두 글자 다 가격 바로 앞에 붙도록 끝이 공백이다', () => {
    //: 공백을 잃으면 「100주 @100,000원」·「@ 약100,000원」 으로 붙어 읽힌다.
    expect(ENTRY_FILL_CONFIRMED_AT.endsWith(' ')).toBe(true)
    expect(ENTRY_FILL_PENDING_AT.endsWith(' ')).toBe(true)
  })
})

describe('entryFillAvgPending — 「평단」 칸에 찍히려는 값이 가정값인가', () => {
  it('접수만 된 회에 값이 있으면 가정값이다', () => {
    expect(entryFillAvgPending({ entryFillConfirmed: false, entryFillPrice: 73500 })).toBe(true)
  })

  it('확정된 회·모르는 회(구버전 서버)는 종전 꼴 그대로다', () => {
    expect(entryFillAvgPending({ entryFillConfirmed: true, entryFillPrice: 73500 })).toBe(false)
    expect(entryFillAvgPending({ entryFillConfirmed: undefined, entryFillPrice: 73500 })).toBe(false)
  })

  it('★값이 없으면 침묵한다★ — 「약 —」 이라고 적으면 안 된다', () => {
    //: `scheduledPriceText(0)`·`(null)`·`(NaN)` 은 모두 「—」 다. 아직 한 주도
    //:   안 산 회(감시중)의 평단 칸이 그 꼴이라, 접두사를 붙이면 「약 —」 이 된다.
    for (const price of [0, -1, null, undefined, NaN]) {
      expect(entryFillAvgPending({ entryFillConfirmed: false, entryFillPrice: price })).toBe(false)
    }
  })
})

describe('entryFillAvgPrefix / entryFillAvgNote — 평단 칸이 쓰는 글자', () => {
  it('가정값에는 「약 」 이 붙고 한 문장이 따라온다', () => {
    const pending = { entryFillConfirmed: false, entryFillPrice: 73500 }
    expect(entryFillAvgPrefix(pending)).toBe(ENTRY_FILL_PENDING_PREFIX)
    expect(entryFillAvgNote(pending)).toBe(ENTRY_FILL_PENDING_AVG_NOTE)
  })

  it('확정된 회·값이 없는 회에는 0픽셀이다 — 빈 글자와 `null`', () => {
    const confirmed = { entryFillConfirmed: true, entryFillPrice: 73500 }
    const empty = { entryFillConfirmed: false, entryFillPrice: 0 }
    expect(entryFillAvgPrefix(confirmed)).toBe('')
    expect(entryFillAvgNote(confirmed)).toBeNull()
    expect(entryFillAvgPrefix(empty)).toBe('')
    expect(entryFillAvgNote(empty)).toBeNull()
  })

  it('「약 」 은 새로 지은 낱말이 아니다 — `@ 약 ` 에서 「@ 」 만 뺀 그 글자다', () => {
    expect(ENTRY_FILL_PENDING_AT).toBe(`@ ${ENTRY_FILL_PENDING_PREFIX}`)
    //: 공백을 잃으면 「약73,500원」 으로 붙어 읽힌다.
    expect(ENTRY_FILL_PENDING_PREFIX.endsWith(' ')).toBe(true)
  })

  it('한 문장은 «실패» 라고 말하지 않는다 — 지정가가 아직 안 닿은 것이다(§178)', () => {
    expect(ENTRY_FILL_PENDING_AVG_NOTE).toContain('확인 중')
    expect(ENTRY_FILL_PENDING_AVG_NOTE).toContain('평단')
    for (const word of ['실패', '오류', '취소', '보장']) {
      expect(ENTRY_FILL_PENDING_AVG_NOTE).not.toContain(word)
    }
  })
})

describe('entryFillDerivedNote — 확정 전 평단으로 **곱해 만든** 수들에 붙는 한 줄', () => {
  const pending = { entryFillConfirmed: false, entryFillPrice: 73500 }

  it('가정 평단으로 셈한 수가 하나라도 찍히면 그 사실을 적는다', () => {
    expect(entryFillDerivedNote({ ...pending, derived: [77175, 71295, 120000, 2.4] })).toBe(
      ENTRY_FILL_PENDING_DERIVED_NOTE,
    )
    //: 넷 중 하나만 찍히는 회(목표만 설정 · 현재가 미수신)도 그 하나는 꾸며진 수다.
    expect(entryFillDerivedNote({ ...pending, derived: [77175, null, null, null] })).toBe(
      ENTRY_FILL_PENDING_DERIVED_NOTE,
    )
  })

  it('★한 칸도 안 찍히는 회에는 침묵한다★ — 없는 수를 가리키는 경고가 된다', () => {
    //: 현재가 미수신(평가손익·수익률 `—`) + 목표·손절 미설정(`—`) 인 회다.
    expect(entryFillDerivedNote({ ...pending, derived: [null, null, null, null] })).toBeNull()
    expect(entryFillDerivedNote({ ...pending, derived: [undefined, NaN] })).toBeNull()
    expect(entryFillDerivedNote({ ...pending, derived: [] })).toBeNull()
  })

  it('확정된 회·모르는 회(구버전 서버)·평단이 없는 회에는 0픽셀이다', () => {
    const derived = [77175, 71295, 120000, 2.4]
    expect(entryFillDerivedNote({ entryFillConfirmed: true, entryFillPrice: 73500, derived })).toBeNull()
    expect(
      entryFillDerivedNote({ entryFillConfirmed: undefined, entryFillPrice: 73500, derived }),
    ).toBeNull()
    expect(entryFillDerivedNote({ entryFillConfirmed: false, entryFillPrice: 0, derived })).toBeNull()
  })

  it('판정은 평단 칸과 **같은 한 벌**이다 — 평단이 흐려지는 회에만 선다', () => {
    //: 둘이 갈라지면 「약 73,500원」 은 흐린데 경고는 없는(또는 그 반대) 회가 난다.
    for (const confirmed of [true, false, undefined]) {
      for (const price of [0, 73500, null]) {
        const opts = { entryFillConfirmed: confirmed, entryFillPrice: price }
        expect(entryFillDerivedNote({ ...opts, derived: [1] }) !== null).toBe(
          entryFillAvgPending(opts),
        )
      }
    }
  })

  it('한 줄은 꾸며진 칸을 **이름으로** 부른다 — 「이 수들」 로 뭉개지 않는다', () => {
    for (const label of ['목표', '손절 예상가', '수익률', '평가손익', '평단']) {
      expect(ENTRY_FILL_PENDING_DERIVED_NOTE).toContain(label)
    }
  })

  it('한 줄은 «실패» 라고 말하지 않는다 — 지정가가 아직 안 닿은 것이다(§178)', () => {
    for (const word of ['실패', '오류', '취소', '보장', '자동매매']) {
      expect(ENTRY_FILL_PENDING_DERIVED_NOTE).not.toContain(word)
    }
  })
})

/**
 * 상자 **밖** 「예상 손절가」 타일의 두 수 — 순수 시험 (2026-10-07 · 조각 ᵈʳᵛ-ᶠⁱˡˡᶜᶠᵐᵗⁱˡ)
 *
 * ★무엇을 지키나★ ⑴ 평단 칸과 **같은 판정**으로 선다 ⑵ 그 타일이 「—」 인 회
 * (`cutPrice === null`)에는 침묵한다 ⑶ 한 문장이 **이 타일의 두 수**를 이름으로 부르고
 * 위 상자의 문장과 **다른 글자**다(같은 화면에 같은 문장이 둘이면 안 된다).
 */
describe('「예상 손절가」 타일 — 확정 전 평단으로 셈한 두 수', () => {
  const pending = { entryFillConfirmed: false, entryFillPrice: 73500 }

  it('접수만 된 회에 선다 — 그 타일에 찍히는 값이 있을 때', () => {
    expect(entryFillCutNote({ ...pending, cutPrice: 71295 })).toBe(ENTRY_FILL_PENDING_CUT_NOTE)
  })

  it('★그 타일이 「—」 인 회에는 침묵한다★ — 손절·보유선 미설정이다', () => {
    //: 없는 수를 가리키는 경고가 된다. 「약 —」 함정과 같은 자리다.
    expect(entryFillCutNote({ ...pending, cutPrice: null })).toBeNull()
    expect(entryFillCutNote({ ...pending, cutPrice: undefined })).toBeNull()
    expect(entryFillCutNote({ ...pending, cutPrice: NaN })).toBeNull()
  })

  it('★손절가가 0 인 회에도 침묵한다★ — `scheduledPriceText` 가 그것도 「—」 로 찍는다', () => {
    //: 손절 100% 로 저장된 회의 `cutPrice` 가 정확히 0 이다(`api/backend.ts:4407` ::
    //:   `price <= 0` → `'—'`). 그 회의 꼬리말은 찍히지만 거기엔 「약 」 이 따로 선다.
    expect(entryFillCutNote({ ...pending, cutPrice: 0 })).toBeNull()
    expect(entryFillCutNote({ ...pending, cutPrice: -1 })).toBeNull()
  })

  it('확정된 회·모르는 회(구버전 서버)·평단이 없는 회에는 0픽셀이다', () => {
    expect(entryFillCutNote({ entryFillConfirmed: true, entryFillPrice: 73500, cutPrice: 71295 })).toBeNull()
    expect(entryFillCutNote({ entryFillConfirmed: undefined, entryFillPrice: 73500, cutPrice: 71295 })).toBeNull()
    expect(entryFillCutNote({ entryFillConfirmed: false, entryFillPrice: 0, cutPrice: 71295 })).toBeNull()
  })

  it('판정은 평단 칸과 **같은 한 벌**이다 — 평단이 흐려지는 회에만 선다', () => {
    for (const confirmed of [true, false, undefined]) {
      for (const price of [0, 73500, null]) {
        const opts = { entryFillConfirmed: confirmed, entryFillPrice: price }
        expect(entryFillCutNote({ ...opts, cutPrice: 71295 }) !== null).toBe(entryFillAvgPending(opts))
      }
    }
  })

  it('한 문장은 **이 타일의 두 수**를 이름으로 부른다 — 「이 수들」 로 뭉개지 않는다', () => {
    for (const label of ['예상 손절가', '손실 금액', '평단']) {
      expect(ENTRY_FILL_PENDING_CUT_NOTE).toContain(label)
    }
  })

  it('위 상자의 문장과 **다른 글자**다 — 같은 화면에 같은 문장이 둘이면 안 된다', () => {
    expect(ENTRY_FILL_PENDING_CUT_NOTE).not.toBe(ENTRY_FILL_PENDING_DERIVED_NOTE)
    expect(ENTRY_FILL_PENDING_CUT_NOTE).not.toBe(ENTRY_FILL_PENDING_AVG_NOTE)
  })

  it('한 문장은 «실패» 라고 말하지 않는다 — 지정가가 아직 안 닿은 것이다(§178)', () => {
    for (const word of ['실패', '오류', '취소', '보장', '자동매매']) {
      expect(ENTRY_FILL_PENDING_CUT_NOTE).not.toContain(word)
    }
  })
})

// ────────────────────────────────────────────────────────────────────────────
// 「접수됨」 과 ⟪체결은 알고 가격만 모른다⟫ 를 가른다 (2026-10-09 · 조각 ᵈʳᵛ-ᶠⁱˡˡˢʳᶜ)
describe('entryFillPriceOnlyPending / entryFillQtyPending / entryFillHintText', () => {
  const PRICE_ONLY = ['broker', 'balance', 'reconcile']

  it('★엔진이 ⟪체결 확정 · 가격 미상⟫ 으로 남기는 출처 셋만 가격전용이다★', () => {
    for (const src of PRICE_ONLY) {
      expect(entryFillPriceOnlyPending(false, src)).toBe(true)
      expect(entryFillQtyPending(false, src)).toBe(false)
      expect(entryFillBadgeText(false, src)).toBe(ENTRY_FILL_CONFIRMED_BADGE)
      expect(entryFillHintText(false, src)).toBe(ENTRY_FILL_PRICE_ONLY_HINT)
    }
    expect(ENTRY_FILL_QTY_CONFIRMED_SOURCES).toEqual(PRICE_ONLY)
  })

  it('`assumed_ack` 은 ⟪접수만 됐다⟫ 그대로다 — 종전 글자가 한 글자도 안 바뀐다', () => {
    expect(entryFillPriceOnlyPending(false, 'assumed_ack')).toBe(false)
    expect(entryFillQtyPending(false, 'assumed_ack')).toBe(true)
    expect(entryFillBadgeText(false, 'assumed_ack')).toBe(ENTRY_FILL_PENDING_BADGE)
    expect(entryFillHintText(false, 'assumed_ack')).toBe(ENTRY_FILL_PENDING_HINT)
  })

  it('★구버전 서버(출처 0글자·undefined)는 종전 「접수됨」 을 지킨다(§178)★', () => {
    for (const src of [undefined, '', '   ', 'what_is_this']) {
      expect(entryFillPriceOnlyPending(false, src)).toBe(false)
      expect(entryFillQtyPending(false, src)).toBe(true)
      expect(entryFillBadgeText(false, src)).toBe(ENTRY_FILL_PENDING_BADGE)
      expect(entryFillHintText(false, src)).toBe(ENTRY_FILL_PENDING_HINT)
    }
  })

  it('확정된 회·모르는 회는 출처와 무관하게 종전 꼴이고 꼬리말이 0글자다', () => {
    for (const src of [...PRICE_ONLY, 'assumed_ack', 'paper', undefined]) {
      for (const confirmed of [true, undefined] as const) {
        expect(entryFillPriceOnlyPending(confirmed, src)).toBe(false)
        expect(entryFillQtyPending(confirmed, src)).toBe(false)
        expect(entryFillBadgeText(confirmed, src)).toBe(ENTRY_FILL_CONFIRMED_BADGE)
        expect(entryFillHintText(confirmed, src)).toBe('')
      }
    }
  })

  it('★배지 글자를 새로 짓지 않았다★ — 돌아오는 값은 늘 종전 둘 중 하나다', () => {
    for (const src of [...PRICE_ONLY, 'assumed_ack', 'paper', '', undefined]) {
      for (const confirmed of [true, false, undefined] as const) {
        expect([ENTRY_FILL_PENDING_BADGE, ENTRY_FILL_CONFIRMED_BADGE])
          .toContain(entryFillBadgeText(confirmed, src))
      }
    }
  })

  it('★가격은 두 갈래 모두 「@ 약 」 이다★ — 체결을 알아도 그 가격은 가정값이다', () => {
    // `entryFillAtText` 는 출처를 보지 않는다(확정 전이면 늘 「약」).
    for (const src of [...PRICE_ONLY, 'assumed_ack']) {
      expect(entryFillAtText(false)).toBe(ENTRY_FILL_PENDING_AT)
      expect(entryFillPriceOnlyPending(false, src) || entryFillQtyPending(false, src)).toBe(true)
    }
  })

  it('★평단 고지는 두 갈래 모두 선다★ — 흐려야 하는 것은 가격이고 둘 다 가정값이다', () => {
    for (const src of [...PRICE_ONLY, 'assumed_ack']) {
      expect(entryFillAvgPending({ entryFillConfirmed: false, entryFillPrice: 73500 })).toBe(true)
      expect(entryFillPriceOnlyPending(false, src) !== entryFillQtyPending(false, src)).toBe(true)
    }
  })

  it('★꼬리말은 ⟪무엇이 미확정인지⟫ 를 이름으로 부른다 — 두 글자가 서로 다르다★', () => {
    expect(ENTRY_FILL_PRICE_ONLY_HINT).not.toBe(ENTRY_FILL_PENDING_HINT)
    expect(ENTRY_FILL_PRICE_ONLY_HINT).toContain('체결가')
    expect(ENTRY_FILL_PENDING_HINT).not.toContain('체결가')
  })

  it('두 꼬리말·평단 고지는 «실패» 라고 말하지 않는다(§178)', () => {
    for (const text of [ENTRY_FILL_PRICE_ONLY_HINT, ENTRY_FILL_PENDING_HINT, ENTRY_FILL_PENDING_AVG_NOTE]) {
      for (const word of ['실패', '오류', '취소', '보장', '자동매매']) {
        expect(text).not.toContain(word)
      }
    }
  })

  it('★평단 고지도 ⟪체결가⟫ 를 가리킨다★ — 배지가 「✓ 체결」 인 회와 모순되지 않는다', () => {
    expect(ENTRY_FILL_PENDING_AVG_NOTE).toContain('체결가')
  })
})
