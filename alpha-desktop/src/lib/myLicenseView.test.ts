import { describe, it, expect } from 'vitest'
import {
  licenseUsageRows,
  licenseAssetClassLabels,
  licenseMockAssetsNote,
  licenseMockOnlyAssetCodes,
  licenseMockOnlyText,
  licenseDateText,
  licenseKeyMasked,
  myLicenseHead,
} from './myLicenseView'

describe('licenseUsageRows — 서버가 준 것만 적는다(§178)', () => {
  it('한도·사용량을 모두 주면 세 줄을 만든다', () => {
    const rows = licenseUsageRows({
      ok: true,
      limits: { max_instances: 5, ai_monthly_limit: 100, backtest_monthly_limit: 10 },
      usage: { instances_used: 2, ai_used_30d: 30, backtest_used_30d: 0 },
    })
    expect(rows.map((r) => r.key)).toEqual(['instances', 'ai', 'backtest'])
    expect(rows[0].usedText).toBe('2개')
    expect(rows[0].limitText).toBe('5개')
    expect(rows[1].ratio).toBeCloseTo(0.3)
    expect(rows[2].usedText).toBe('0회')
  })

  it('★한도 null 은 「무제한」이다 — 서버가 그렇게 말했을 때만★', () => {
    const rows = licenseUsageRows({ ok: true, limits: { max_instances: null }, usage: { instances_used: 9 } })
    expect(rows[0].limitText).toBe('무제한')
    expect(rows[0].ratio).toBeNull() // 분모가 없다
    expect(rows[0].reached).toBe(false)
  })

  it('★칸이 아예 없으면 무제한이라 하지 않는다★ (옛 서버·부분 응답)', () => {
    const rows = licenseUsageRows({ ok: true, usage: { instances_used: 3 } })
    expect(rows).toHaveLength(1)
    expect(rows[0].usedText).toBe('3개')
    expect(rows[0].limitText).toBeNull()
    expect(rows[0].ratio).toBeNull()
  })

  it('한도만 알고 사용량을 모르면 사용량을 0 으로 채우지 않는다', () => {
    const rows = licenseUsageRows({ ok: true, limits: { ai_monthly_limit: 50 } })
    expect(rows).toHaveLength(1)
    expect(rows[0].usedText).toBeNull()
    expect(rows[0].limitText).toBe('50회')
  })

  it('둘 다 없는 줄은 아예 만들지 않는다', () => {
    expect(licenseUsageRows({ ok: true, limits: {}, usage: {} })).toEqual([])
    expect(licenseUsageRows(null)).toEqual([])
    expect(licenseUsageRows({ ok: true })).toEqual([])
  })

  it('한도를 다 쓰면 reached, 넘겨도 막대는 1 을 넘지 않는다', () => {
    const rows = licenseUsageRows({
      ok: true,
      limits: { ai_monthly_limit: 10 },
      usage: { ai_used_30d: 12 },
    })
    expect(rows[0].reached).toBe(true)
    expect(rows[0].ratio).toBe(1)
  })

  it('한도 0 은 0 으로 나누지 않는다', () => {
    const rows = licenseUsageRows({ ok: true, limits: { max_instances: 0 }, usage: { instances_used: 0 } })
    expect(rows[0].limitText).toBe('0개')
    expect(rows[0].ratio).toBeNull()
    expect(rows[0].reached).toBe(true)
  })

  it('숫자가 아닌 값·음수는 값으로 안 본다', () => {
    const rows = licenseUsageRows({
      ok: true,
      limits: { max_instances: '5' as unknown as number },
      usage: { instances_used: -1 },
    })
    // '5' 는 칸이 있으나 수가 아니고 null 도 아니다 → 한도를 모른다. 사용량 -1 도 버린다.
    expect(rows).toEqual([])
  })
})

describe('licenseAssetClassLabels', () => {
  // ★2026-09-07(㉡-3ᵃ)★ 예전 표는 서버가 쓰지 않는 코드(`kr_stock`·`global_futures`)로
  //   짜여 있어, 실제로 오는 `stock`·`spot`·`futures` 가 화면에 **내부 코드 그대로**
  //   찍혔다. 이름을 PC 한 벌(`assetClassLabel`)로 합치면서 이 계약을 고친다.
  it('서버가 실제로 주는 코드를 한국어로 옮긴다', () => {
    expect(licenseAssetClassLabels({
      limits: { asset_classes: ['stock', 'us_stock', 'crypto', 'spot', 'futures'] },
    })).toEqual(['국내주식', '해외주식', '코인 KR', '코인 현물', '코인 선물'])
  })
  it('모르는 코드는 지어내지 않고 그대로 적는다', () => {
    expect(licenseAssetClassLabels({ limits: { asset_classes: ['stock', 'wat'] } }))
      .toEqual(['국내주식', 'wat'])
  })
  it('목록이 없거나 배열이 아니면 아무 말도 하지 않는다', () => {
    expect(licenseAssetClassLabels({ limits: {} })).toBeNull()
    expect(licenseAssetClassLabels({ limits: { asset_classes: 'stock' } })).toBeNull()
    expect(licenseAssetClassLabels({ limits: { asset_classes: [] } })).toBeNull()
    expect(licenseAssetClassLabels(null)).toBeNull()
  })
})

// ★2026-09-30★ 무료체험 등급은 실계좌 목록이 `stock`·`crypto` 둘뿐인데 해외주식·
//   코인 현물·코인 선물 셋이 `asset_classes_mock` 으로 **모의투자에서 열려 있다**.
//   PC 는 그 셋을 한 글자도 안 적어, 체험 고객이 「체험으로는 선물을 못 보는구나」 하고
//   안 써 봤다. 폰은 2026-09-16 에 고쳤다 — 같은 사실을 두 기기가 같게 말해야 한다.
describe('licenseAssetClassLabels — 모의에서만 열리는 자산군', () => {
  /** 백엔드 `LICENSE_TIERS['trial']` 실제 값 (`app/services/instance_manager.py`). */
  const TRIAL = {
    limits: {
      asset_classes: ['stock', 'crypto'],
      asset_classes_mock: ['stock', 'us_stock', 'crypto', 'spot', 'futures'],
    },
  }

  it('실계좌엔 없고 모의엔 있는 것만 「(모의)」를 달고 뒤에 선다', () => {
    expect(licenseAssetClassLabels(TRIAL)).toEqual([
      '국내주식', '코인 KR',
      '해외주식 (모의)', '코인 현물 (모의)', '코인 선물 (모의)',
    ])
  })

  it('실계좌로도 되는 것에는 꼬리표를 안 단다 — 그렇게 말하면 그것도 거짓이다', () => {
    const labels = licenseAssetClassLabels(TRIAL)!
    expect(labels).toContain('국내주식')
    expect(labels).not.toContain('국내주식 (모의)')
    expect(labels.filter((l) => l.startsWith('코인 KR'))).toEqual(['코인 KR'])
  })

  it('모의 목록이 실계좌와 같으면 아무것도 안 붙는다(유료 등급)', () => {
    const five = ['stock', 'us_stock', 'crypto', 'spot', 'futures']
    expect(licenseAssetClassLabels({ limits: { asset_classes: five, asset_classes_mock: five } }))
      .toEqual(['국내주식', '해외주식', '코인 KR', '코인 현물', '코인 선물'])
  })

  // ★§178 — 낡은 백엔드에서는 고침 전과 글자 하나까지 같아야 한다★
  it('`asset_classes_mock` 이 없으면 종전 그대로다', () => {
    expect(licenseAssetClassLabels({ limits: { asset_classes: ['stock', 'crypto'] } }))
      .toEqual(['국내주식', '코인 KR'])
    expect(licenseAssetClassLabels({ limits: { asset_classes: ['stock'], asset_classes_mock: 'spot' } }))
      .toEqual(['국내주식'])
    expect(licenseAssetClassLabels({ limits: { asset_classes: ['stock'], asset_classes_mock: null } }))
      .toEqual(['국내주식'])
  })

  it('모르는 코드는 모의 쪽에서도 지어내지 않고 그대로 적는다', () => {
    expect(licenseAssetClassLabels({ limits: { asset_classes: ['stock'], asset_classes_mock: ['stock', 'wat'] } }))
      .toEqual(['국내주식', 'wat (모의)'])
  })
})

describe('licenseMockOnlyAssetCodes', () => {
  it('실계좌에 이미 있는 코드는 빼고 준다', () => {
    expect(licenseMockOnlyAssetCodes({
      limits: { asset_classes: ['stock', 'crypto'], asset_classes_mock: ['stock', 'us_stock', 'crypto', 'spot'] },
    })).toEqual(['us_stock', 'spot'])
  })
  it('모의 목록을 모르면 빈 배열 — 「모의로도 안 된다」고 단정하지 않는다', () => {
    expect(licenseMockOnlyAssetCodes({ limits: { asset_classes: ['stock'] } })).toEqual([])
    expect(licenseMockOnlyAssetCodes(null)).toEqual([])
  })
})

describe('licenseMockAssetsNote', () => {
  it('「모의」가 하나라도 붙었을 때만 그 뜻을 적는다', () => {
    const note = licenseMockAssetsNote({
      limits: { asset_classes: ['stock', 'crypto'], asset_classes_mock: ['stock', 'crypto', 'futures'] },
    })
    expect(note).toContain('모의투자로 지금 바로')
    expect(note).toContain('등급을 올리셔야')
  })
  it('붙은 것이 없으면 줄 자체가 없다', () => {
    expect(licenseMockAssetsNote({ limits: { asset_classes: ['stock'], asset_classes_mock: ['stock'] } })).toBeNull()
    expect(licenseMockAssetsNote({ limits: { asset_classes: ['stock'] } })).toBeNull()
    expect(licenseMockAssetsNote(null)).toBeNull()
  })
  // 꼬리표가 화면에 하나도 없는데 그 뜻만 적으면 고객은 어느 것이 모의인지 못 찾는다.
  it('자산군 줄 자체를 못 그리는 회차에는 설명도 안 한다', () => {
    expect(licenseAssetClassLabels({ limits: { asset_classes: 'stock', asset_classes_mock: ['spot'] } })).toBeNull()
    expect(licenseMockAssetsNote({ limits: { asset_classes: 'stock', asset_classes_mock: ['spot'] } })).toBeNull()
  })
})

describe('licenseMockOnlyText', () => {
  it('불리언일 때만 말한다', () => {
    expect(licenseMockOnlyText({ limits: { mock_only: true } })).toContain('모의투자 전용')
    expect(licenseMockOnlyText({ limits: { mock_only: false } })).toBe('실전 매매 가능')
    expect(licenseMockOnlyText({ limits: {} })).toBeNull()
    expect(licenseMockOnlyText(null)).toBeNull()
  })
})

describe('licenseDateText — 서버와 같은 KST 로 적는다', () => {
  it('UTC 자정 직전은 KST 로 다음 날이다', () => {
    // 2026-09-07T15:30Z = KST 2026-09-08 00:30
    expect(licenseDateText('2026-09-07T15:30:00Z')).toBe('2026-09-08 (KST)')
  })
  it('못 읽는 값은 날짜를 지어내지 않는다', () => {
    expect(licenseDateText(null)).toBeNull()
    expect(licenseDateText('')).toBeNull()
    expect(licenseDateText('언젠가')).toBeNull()
  })
})

describe('licenseKeyMasked', () => {
  it('앞 4·뒤 4 만 남긴다', () => {
    expect(licenseKeyMasked('ALPHA-1234-5678-ABCD')).toBe('ALPH…ABCD')
  })
  it('짧은 키는 그대로, 없으면 null', () => {
    expect(licenseKeyMasked('SHORT')).toBe('SHORT')
    expect(licenseKeyMasked(null)).toBeNull()
    expect(licenseKeyMasked('   ')).toBeNull()
  })
})

describe('myLicenseHead', () => {
  it('활성 라이선스는 서버가 쓴 등급 이름을 그대로 옮긴다', () => {
    const head = myLicenseHead({ ok: true, has_license: true, license_label: '🎯 무료체험' })
    expect(head?.tone).toBe('active')
    expect(head?.text).toBe('🎯 무료체험')
  })
  it('★라이선스가 없으면 없다고 말한다 — 배지와 같은 말★', () => {
    const head = myLicenseHead({ ok: true, has_license: false, days_left: null })
    expect(head?.tone).toBe('none')
    expect(head?.text).toContain('활성 라이선스가 없습니다')
    expect(head?.text).toContain('기본 한도')
  })
  it('has_license 를 안 주는 옛 서버에는 있다고도 없다고도 하지 않는다', () => {
    expect(myLicenseHead({ ok: true, license_type: 'pro' })?.tone).toBe('unknown')
    expect(myLicenseHead({ ok: true })).toBeNull()
  })
  it('ok 가 true 가 아니면 아무것도 그리지 않는다', () => {
    expect(myLicenseHead({ ok: false, has_license: true })).toBeNull()
    expect(myLicenseHead(null)).toBeNull()
  })
})
