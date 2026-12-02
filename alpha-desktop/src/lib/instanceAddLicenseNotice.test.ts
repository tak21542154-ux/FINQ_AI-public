import { describe, it, expect } from 'vitest'
import {
  instanceAddLicenseNotice,
  INSTANCE_LIMIT_REACHED_TEXT,
} from './instanceAddLicenseNotice'
import { licenseUsageRows, licenseAssetClassLabels, licenseMockOnlyText } from './myLicenseView'
import type { MyLicenseViewDto } from './myLicenseView'

describe('instanceAddLicenseNotice — ★모르면 0픽셀★', () => {
  it('null·undefined·빈 응답은 줄이 0개다 — 폼은 고침 전과 같다', () => {
    expect(instanceAddLicenseNotice(null)).toBeNull()
    expect(instanceAddLicenseNotice(undefined)).toBeNull()
    expect(instanceAddLicenseNotice({})).toBeNull()
  })

  it('limits·usage 칸이 아예 없으면(낡은 백엔드) `null` 이다', () => {
    const dto: MyLicenseViewDto = { ok: true, has_license: true, license_type: 'starter' }
    expect(instanceAddLicenseNotice(dto)).toBeNull()
  })

  it('limits·usage 가 `null` 로 와도 `null` 이다 — 라이선스 행이 없는 회원', () => {
    expect(instanceAddLicenseNotice({ has_license: false, limits: null, usage: null })).toBeNull()
  })
})

describe('instanceAddLicenseNotice — 인스턴스 수', () => {
  it('한도와 사용량을 둘 다 주면 「2개 / 5개」 로 적는다', () => {
    const n = instanceAddLicenseNotice({
      limits: { max_instances: 5 }, usage: { instances_used: 2 },
    })
    expect(n?.instanceText).toBe('2개 / 5개')
    expect(n?.instanceReached).toBe(false)
    expect(n?.instanceReachedText).toBeNull()
  })

  it('★한도를 다 쓰면 그 사실만 적는다 — 예고도 권유도 없다★', () => {
    const n = instanceAddLicenseNotice({
      limits: { max_instances: 2 }, usage: { instances_used: 2 },
    })
    expect(n?.instanceReached).toBe(true)
    expect(n?.instanceReachedText).toBe(INSTANCE_LIMIT_REACHED_TEXT)
    // 「거절」 예고 0건 · 「업그레이드」 권유 0건 (admin 면제를 화면은 모른다)
    expect(n?.instanceReachedText).not.toMatch(/거절|업그레이드|등급을 올/)
  })

  it('한도를 넘겼어도(사용량 > 한도) 같은 한 줄이다', () => {
    const n = instanceAddLicenseNotice({
      limits: { max_instances: 1 }, usage: { instances_used: 3 },
    })
    expect(n?.instanceText).toBe('3개 / 1개')
    expect(n?.instanceReached).toBe(true)
  })

  it('★`null` 한도 = 서버가 말한 「무제한」★ — 다 썼다고 하지 않는다', () => {
    const n = instanceAddLicenseNotice({
      limits: { max_instances: null }, usage: { instances_used: 9 },
    })
    expect(n?.instanceText).toBe('9개 / 무제한')
    expect(n?.instanceReached).toBe(false)
    expect(n?.instanceReachedText).toBeNull()
  })

  it('사용량만 아는 회는 아는 쪽만 적는다 — 한도를 지어내지 않는다', () => {
    const n = instanceAddLicenseNotice({ usage: { instances_used: 2 } })
    expect(n?.instanceText).toBe('2개')
    expect(n?.instanceReached).toBe(false)
  })

  it('한도만 아는 회는 한도만 적는다 — 사용량을 0 으로 채우지 않는다', () => {
    const n = instanceAddLicenseNotice({ limits: { max_instances: 2 } })
    expect(n?.instanceText).toBe('2개')
    expect(n?.instanceReached).toBe(false)
  })

  it('이름표는 「내 라이선스」 줄 이름 그대로다', () => {
    const n = instanceAddLicenseNotice({ limits: { max_instances: 2 } })
    expect(n?.instanceLabel).toBe('트레이딩 인스턴스')
  })
})

describe('instanceAddLicenseNotice — 자산군·모의전용', () => {
  it('무료체험(실계좌 둘 · 모의 셋)은 「모의」 꼬리표까지 그대로 들고 온다', () => {
    const dto: MyLicenseViewDto = {
      limits: {
        asset_classes: ['stock', 'crypto'],
        asset_classes_mock: ['us_stock', 'spot', 'futures'],
        mock_only: false,
        max_instances: null,
      },
      usage: { instances_used: 1 },
    }
    const n = instanceAddLicenseNotice(dto)
    expect(n?.assetLabels).toEqual(licenseAssetClassLabels(dto))
    expect(n?.assetLabels?.some((l) => l.endsWith(' (모의)'))).toBe(true)
    expect(n?.mockAssetsNote).toBeTruthy()
    expect(n?.mockOnlyText).toBe('실전 매매 가능')
  })

  it('★`mock_only: true` — 실계좌 키를 받아오기 전에 읽는다★', () => {
    const dto: MyLicenseViewDto = {
      limits: { asset_classes: ['stock', 'crypto'], mock_only: true, max_instances: 1 },
      usage: { instances_used: 0 },
    }
    const n = instanceAddLicenseNotice(dto)
    expect(n?.mockOnlyText).toBe('모의투자 전용 (실전 주문 불가)')
    // 그 회의 실계좌 목록도 「모의」 꼬리표가 붙는다(`licenseMockOnlyAssetCodes` 규칙)
    expect(n?.assetLabels?.every((l) => l.endsWith(' (모의)'))).toBe(true)
  })

  it('`mock_only` 가 불리언이 아니면 그 줄은 `null` 이다 — 실전 가능 여부를 대신 답하지 않는다', () => {
    const n = instanceAddLicenseNotice({ limits: { asset_classes: ['stock'] } })
    expect(n?.mockOnlyText).toBeNull()
    expect(n?.assetLabels).toEqual(['국내주식'])
  })

  it('자산군만 알아도 상자가 선다 — 인스턴스 줄 없이도 값이 있다', () => {
    const n = instanceAddLicenseNotice({ limits: { asset_classes: ['stock'] } })
    expect(n).not.toBeNull()
    expect(n?.instanceText).toBeNull()
  })

  it('인스턴스 줄만 알아도 상자가 선다 — 자산군 없이도 값이 있다', () => {
    const n = instanceAddLicenseNotice({ limits: { max_instances: 2 } })
    expect(n).not.toBeNull()
    expect(n?.assetLabels).toBeNull()
  })
})

describe('instanceAddLicenseNotice — ★한 벌에 되묻는다(새 규칙 0개)★', () => {
  const dtos: MyLicenseViewDto[] = [
    { limits: { max_instances: 5, asset_classes: ['stock', 'crypto'], mock_only: false }, usage: { instances_used: 2 } },
    { limits: { max_instances: null, asset_classes: ['stock'], mock_only: true }, usage: { instances_used: 0 } },
    { limits: { max_instances: 2 }, usage: { instances_used: 2 } },
    { limits: { asset_classes: ['us_stock', 'spot'], mock_only: false } },
  ]

  it('자산군·모의전용 글자는 「내 라이선스」와 ★글자까지 같다★', () => {
    for (const dto of dtos) {
      const n = instanceAddLicenseNotice(dto)
      expect(n?.assetLabels ?? null).toEqual(licenseAssetClassLabels(dto))
      expect(n?.mockOnlyText ?? null).toEqual(licenseMockOnlyText(dto))
    }
  })

  it('인스턴스 수·`reached` 판정은 「내 라이선스」 줄과 ★같은 답★ 이다', () => {
    for (const dto of dtos) {
      const row = licenseUsageRows(dto).find((r) => r.key === 'instances')
      const n = instanceAddLicenseNotice(dto)
      expect(n?.instanceReached ?? false).toBe(row?.reached === true)
      if (row && row.usedText !== null && row.limitText !== null) {
        expect(n?.instanceText).toBe(`${row.usedText} / ${row.limitText}`)
      }
    }
  })
})
