/**
 * ★PC 「내 라이선스」도 「실전 주문 불가」 두 줄 아래에서 「국내주식 · 코인 KR」을
 * 꼬리표 없이 적던 것을 멈춘다★ (2026-10-01 · BACKLOG `ᵈʳᵛ-ᵘⁿᵍʳᵈᵃˢˢᵉᵗ¹`)
 *
 * 아래 `PAID` 는 백엔드를 직접 불러 받은 값 그대로다(추측 0건) ::
 *   `get_allowed_asset_classes('paid')`            = ['stock','crypto'] (실계좌) ·
 *   `get_allowed_asset_classes('paid', True)`      = 다섯 자산군 ·
 *   `is_mock_only('paid')` = True · `unknown_grade_tier('paid')` = 'paid'.
 * 폰(`alpha-mobile/src/lib/licenseAssetAccessMockOnly.test.ts`)과 같은 갈래를 센다.
 *
 * ★2026-10-01 — 모의 목록이 다섯으로 바뀌었다 (`ᵈʳᵛ-ᵘⁿᵍʳᵈᵐᶜᵏᵃᶜ`)★
 * 그날까지 이 꼴의 `asset_classes_mock` 은 ['stock','crypto'] 였다. 백엔드
 * `get_allowed_asset_classes` 의 `is_mock` 갈래가 «표에 없는 등급은 체험 기준» 이라는
 * 제 기본값을 안 보고 있었던 탓이고, 그 고객은 `mock_only=true` 라 **모의밖에 못
 * 하는데** 무료체험보다 셋을 적게 받았다. 서버가 고쳐져 이 창의 자물쇠 셋이
 * 「(모의)」 로 바뀐다 — 그래서 아래 기대값도 함께 옮겼다(fixture 는 운영 응답이다).
 */
import { describe, it, expect } from 'vitest'
import {
  licenseAssetClassLabels,
  licenseMockAssetsNote,
  licenseMockOnlyAssetCodes,
  licenseMockOnlyText,
  licenseUnknownTierGrade,
  LICENSE_MOCK_ASSET_SUFFIX,
} from './myLicenseView'

const PAID = {
  limits: {
    asset_classes: ['stock', 'crypto'],
    asset_classes_mock: ['stock', 'us_stock', 'crypto', 'spot', 'futures'],
    mock_only: true,
    unknown_grade: 'paid',
    unknown_grade_note: ' 결제 등급이 «paid» 로만 적혀 있어 등급별 권한을 찾지 못했습니다.',
  },
}

const TRIAL = {
  limits: {
    asset_classes: ['stock', 'crypto'],
    asset_classes_mock: ['stock', 'us_stock', 'crypto', 'spot', 'futures'],
    mock_only: false,
  },
}

describe('mock_only=true — 실계좌 목록도 「모의」 꼬리표를 단다', () => {
  it('꼬리표 없는 이름이 0개다 — 이것이 이 조각의 전부다', () => {
    const labels = licenseAssetClassLabels(PAID)!
    expect(labels.every((l) => l.endsWith(LICENSE_MOCK_ASSET_SUFFIX))).toBe(true)
    expect(labels).toEqual([
      '국내주식 (모의)', '코인 KR (모의)',
      '해외주식 (모의)', '코인 현물 (모의)', '코인 선물 (모의)',
    ])
  })

  it('같은 창의 「모의투자 전용 (실전 주문 불가)」와 더는 어긋나지 않는다', () => {
    expect(licenseMockOnlyText(PAID)).toBe('모의투자 전용 (실전 주문 불가)')
    expect(licenseAssetClassLabels(PAID)!.filter((l) => !l.includes('(모의)'))).toEqual([])
  })

  it('실계좌 목록이 앞, 모의에만 있는 것이 뒤 — 순서가 뒤바뀌지 않는다', () => {
    expect(licenseMockOnlyAssetCodes(PAID)).toEqual([
      'stock', 'crypto', 'us_stock', 'spot', 'futures',
    ])
  })

  it('모의 목록에만 있는 것도 함께 실린다 — 중복 0건', () => {
    const wider = {
      limits: { asset_classes: ['stock'], asset_classes_mock: ['stock', 'spot'], mock_only: true },
    }
    expect(licenseMockOnlyAssetCodes(wider)).toEqual(['stock', 'spot'])
    expect(licenseAssetClassLabels(wider)).toEqual(['국내주식 (모의)', '코인 현물 (모의)'])
  })
})

describe('★돈을 낸 고객에게 «등급을 올리셔야 합니다» 라고 말하지 않는다★', () => {
  it('등급이 권한표에 없는 회에는 둘째 문장이 사라진다', () => {
    const note = licenseMockAssetsNote(PAID)
    expect(note).toBe('「모의」 표시가 붙은 자산군은 모의투자로 지금 바로 써 보실 수 있습니다.')
    expect(note).not.toContain('등급을 올리')
  })

  it('올려 준다는 약속도, 파는 등급 이름도 0글자다(§178)', () => {
    const note = licenseMockAssetsNote(PAID)!
    for (const w of ['업그레이드', '올려', '상향', '즉시', '자동으로', '스타터', '골드', '결제']) {
      expect(note).not.toContain(w)
    }
  })

  it('★폰과 글자 하나까지 같다★ 같은 사실을 기기마다 다르게 말하지 않는다', () => {
    expect(licenseMockAssetsNote(PAID)).toBe(
      '「모의」 표시가 붙은 자산군은 모의투자로 지금 바로 써 보실 수 있습니다.',
    )
  })

  it('★사유 문장이 없는 회에도 「올리셔야」는 안 살아난다★ — 판정은 `unknown_grade` 가 한다', () => {
    const noNote = {
      limits: { ...PAID.limits, unknown_grade_note: null },
    }
    expect(licenseMockAssetsNote(noNote)).not.toContain('등급을 올리')
  })
})

describe('★고객이 잃는 것이 0건이다 — 종전 갈래를 하나씩 못 박는다★', () => {
  it('표에 있는 등급(무료체험)은 글자 하나까지 종전과 같다', () => {
    expect(licenseAssetClassLabels(TRIAL)).toEqual([
      '국내주식', '코인 KR', '해외주식 (모의)', '코인 현물 (모의)', '코인 선물 (모의)',
    ])
    expect(licenseMockAssetsNote(TRIAL)).toBe(
      '「모의」 표시가 붙은 자산군은 모의투자로 지금 바로 써 보실 수 있습니다. 실계좌 매매는 등급을 올리셔야 합니다.',
    )
  })

  it('낡은 백엔드(`mock_only` 칸 없음)는 종전 그대로다', () => {
    const old = { limits: { asset_classes: ['stock', 'crypto'], asset_classes_mock: ['stock', 'crypto', 'spot'] } }
    expect(licenseAssetClassLabels(old)).toEqual(['국내주식', '코인 KR', '코인 현물 (모의)'])
    expect(licenseMockAssetsNote(old)).toContain('실계좌 매매는 등급을 올리셔야 합니다.')
  })

  it('★불리언 `true` 일 때만 갈린다★ — 문자열·숫자·null 은 종전 그대로다(§178)', () => {
    for (const bad of ['true', 1, null, {}]) {
      const dto = { limits: { asset_classes: ['stock'], mock_only: bad } } as never
      expect(licenseAssetClassLabels(dto)).toEqual(['국내주식'])
    }
  })

  it('자산군 목록 자체가 없으면 종전처럼 `null` — 꼬리표만 적지 않는다', () => {
    expect(licenseAssetClassLabels({ limits: { mock_only: true, asset_classes_mock: ['stock'] } })).toBeNull()
    expect(licenseMockAssetsNote({ limits: { mock_only: true, asset_classes_mock: ['stock'] } })).toBeNull()
  })

  it('실전 매매가 되는 등급은 설명 줄 자체가 없다', () => {
    const live = { limits: { asset_classes: ['stock', 'crypto'], asset_classes_mock: ['stock', 'crypto'], mock_only: false } }
    expect(licenseMockOnlyAssetCodes(live)).toEqual([])
    expect(licenseMockAssetsNote(live)).toBeNull()
  })
})

describe('licenseUnknownTierGrade — 근거는 서버가 준 칸 하나뿐이다', () => {
  it('공백 아닌 문자열일 때만 그 등급 이름을 낸다', () => {
    expect(licenseUnknownTierGrade(PAID)).toBe('paid')
    expect(licenseUnknownTierGrade({ limits: { unknown_grade: '  paid  ' } })).toBe('paid')
  })

  it('없음·빈 문자열·공백·불리언·null 은 `null` 이다', () => {
    expect(licenseUnknownTierGrade({ limits: {} })).toBeNull()
    expect(licenseUnknownTierGrade({ limits: { unknown_grade: '' } })).toBeNull()
    expect(licenseUnknownTierGrade({ limits: { unknown_grade: '  ' } })).toBeNull()
    expect(licenseUnknownTierGrade({ limits: { unknown_grade: null } })).toBeNull()
    expect(licenseUnknownTierGrade(null)).toBeNull()
  })

  it('★두 표를 섞지 않는다★ 주문 금액 한도표(`order_limits`)를 근거로 쓰지 않는다', () => {
    expect(licenseUnknownTierGrade({ limits: { order_limits: { unknown_grade: 'paid' } } })).toBeNull()
  })
})
