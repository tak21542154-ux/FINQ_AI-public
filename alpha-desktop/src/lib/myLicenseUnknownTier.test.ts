/**
 * 「내 라이선스」가 **돈을 낸 고객에게 «업그레이드하세요» 라고 말하지 않는지** 잰다
 * (2026-10-01 · 조각 `ᵈʳᵛ-ᵘⁿᵍʳᵈᵗⁱᵉʳ²` ㈏).
 *
 * ★고객이 겪던 일★ 커밋 `fab6f9924` 는 **인스턴스 생성 거부 사유**에서
 * 「유료 등급 (스타터 이상) 으로 업그레이드하세요」를 없앴다. 그런데 같은 고객이
 * 이 창을 열면 그 말이 그대로 남아 있었다 — `MyLicenseModal` 은 `mock_only=true`
 * 한 가지만 보고 `liveUpgradeHint`(「실계좌 매매가 되는 등급 — 스타터 …」)를 그렸다.
 * 월요금을 이미 낸 회원(`License.type="paid"`)이 읽는 것은 ★낸 돈을 또 내라는 말★ 이다.
 *
 * ★두 칸을 섞지 않는다★ `order_limits.unknown_grade` 는 주문 **금액** 한도표
 * (`DEFAULT_LIMITS`)고, 이 시험이 보는 `limits.unknown_grade` 는 **권한표**
 * (`LICENSE_TIERS`)다. 한쪽을 다른 쪽의 근거로 쓰면 표가 갈라지는 날 거짓이 된다.
 *
 * ★§178★ 서버가 안 준 칸은 아무 말도 만들지 않는다 — 우리가 문장을 짓지 않는다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  licenseUnknownTierNote,
  licenseUnknownGradeNote,
  type MyLicenseViewDto,
} from './myLicenseView'

/** 서버(`instance_manager.unknown_grade_tier_note`)가 실제로 보내는 문장. */
const TIER_NOTE =
  ' 결제 등급이 «paid» 로만 적혀 있어 등급별 권한표에서 찾지 못했습니다.' +
  ' 그래서 체험 기준이 적용된 상태입니다 — 결제하신 등급으로 맞추려면' +
  ' 고객센터에 문의해 주세요.'

/** 주문 **금액** 한도 쪽 문장 — 다른 표다. */
const ORDER_NOTE =
  '결제 등급이 «paid» 로만 적혀 있어 등급별 한도를 찾지 못했습니다.' +
  ' 체험판 한도가 적용된 상태입니다. 결제하신 등급으로 맞추려면 고객센터에 문의해 주세요.'

/** 서버(`account.py`)가 실제로 보내는 꼴. 이 시험이 지어낸 모양이 아니다. */
const paidMember = (limits: Record<string, unknown> = {}): MyLicenseViewDto => ({
  ok: true,
  has_license: true,
  license_type: 'paid',
  limits: {
    max_instances: 1,
    mock_only: true,
    unknown_grade: 'paid',
    unknown_grade_note: TIER_NOTE,
    order_limits: { per_stock: 500_000, unknown_grade: 'paid', unknown_grade_note: ORDER_NOTE },
    ...limits,
  },
})

describe('licenseUnknownTierNote', () => {
  it('등급이 권한표에 없으면 서버가 준 그 문장을 그대로 싣는다', () => {
    expect(licenseUnknownTierNote(paidMember())).toBe(TIER_NOTE.trim())
  })

  it('★돈을 낸 고객에게 «업그레이드» 를 말하지 않는다★', () => {
    const note = licenseUnknownTierNote(paidMember()) ?? ''
    for (const forbidden of ['업그레이드', '스타터 이상', '올려', '상향']) {
      expect(note).not.toContain(forbidden)
    }
  })

  it('표에 있는 등급은 아무 말도 안 붙는다 — 새로 시끄러워진 회 0건', () => {
    expect(licenseUnknownTierNote(paidMember({ unknown_grade: null, unknown_grade_note: null })))
      .toBeNull()
  })

  it('낡은 백엔드(칸 자체가 없다)는 «모름» 이라 조용하다', () => {
    expect(licenseUnknownTierNote({ ok: true, has_license: true, limits: { mock_only: true } }))
      .toBeNull()
    expect(licenseUnknownTierNote({ ok: true, has_license: true })).toBeNull()
    expect(licenseUnknownTierNote(null)).toBeNull()
  })

  it('빈 문자열·공백뿐이면 줄을 만들지 않는다', () => {
    expect(licenseUnknownTierNote(paidMember({ unknown_grade_note: '   ' }))).toBeNull()
    expect(licenseUnknownTierNote(paidMember({ unknown_grade_note: 123 }))).toBeNull()
  })

  it('★주문 금액 한도 쪽 칸과 섞이지 않는다★ 두 표가 갈라지는 날을 대비한다', () => {
    // 권한표만 모르는 회 — 주문 한도 쪽은 제 등급을 찾았다.
    const onlyTier = paidMember({
      order_limits: { per_stock: 11_000_000, unknown_grade: null, unknown_grade_note: null },
    })
    expect(licenseUnknownTierNote(onlyTier)).toBe(TIER_NOTE.trim())
    expect(licenseUnknownGradeNote(onlyTier)).toBeNull()

    // 반대로 주문 한도표만 모르는 회.
    const onlyOrder = paidMember({ unknown_grade: null, unknown_grade_note: null })
    expect(licenseUnknownTierNote(onlyOrder)).toBeNull()
    expect(licenseUnknownGradeNote(onlyOrder)).toBe(ORDER_NOTE)
  })
})

describe('MyLicenseModal — 어느 말을 할지는 «왜 막혔나» 가 가른다', () => {
  const src = readFileSync(
    join(__dirname, '..', 'components', 'modals', 'MyLicenseModal.tsx'),
    'utf-8',
  )

  it('권한표가 모르는 등급이면 업그레이드 안내 대신 원인을 그린다', () => {
    expect(src).toContain('licenseUnknownTierNote')
    expect(src).toContain('isMockOnly && (unknownTierNote ?')
  })

  it('★표에 있는 등급의 안내는 0줄 변경★ 종전 갈래가 그대로 살아 있다', () => {
    expect(src).toContain('liveUpgradeHint(plans).text')
    expect(src).toContain('실계좌를 쓸 수 있는 등급을 확인하는 중…')
  })

  it('문장을 화면이 짓지 않는다 — 서버가 준 것만 싣는다', () => {
    expect(src).not.toContain('권한표에서 찾지 못했습니다')
  })
})
