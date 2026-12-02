import { describe, it, expect } from 'vitest'
// 폰 `planCompare` 는 PC 와 **같은 규칙 한 벌**이라 계약도 같은 것을 못박는다
// (조각 ㉡-3ᵃ′ — 폰 표가 손으로 적은 숫자였던 것을 서버 값으로 바꿨다).
import {
  planCompare, planCompareFailText, liveUpgradeHint,
  LIVE_UPGRADE_UNKNOWN_TEXT, LIVE_UPGRADE_NONE_TEXT,
  type PlansResponse,
} from './planCompare'

/** 운영 백엔드 `GET /api/payment/plans` 가 실제로 주는 모양(2026-09-07 실측). */
const REAL: PlansResponse = {
  plans: [
    {
      grade: 'gold', price: 5_000_000, period_days: 30, license_type: 'starter',
      license_label: '🥉 스타터',
      limits: {
        max_instances: 2, ai_monthly_limit: 200, backtest_monthly_limit: null,
        mock_only: false, asset_classes: ['stock'],
      },
    },
    {
      grade: 'platinum', price: 8_000_000, period_days: 30, license_type: 'pro',
      limits: {
        max_instances: 5, ai_monthly_limit: 500, backtest_monthly_limit: null,
        mock_only: false, asset_classes: ['stock', 'us_stock', 'crypto', 'spot', 'futures'],
      },
    },
    {
      grade: 'diamond', price: 11_000_000, period_days: 30, license_type: 'vip',
      limits: {
        max_instances: null, ai_monthly_limit: null, backtest_monthly_limit: null,
        mock_only: false, asset_classes: ['stock', 'us_stock', 'crypto', 'spot', 'futures'],
      },
    },
  ],
  note: '현재 수기 처리 모드 — 계좌이체 후 어드민에서 수동 연장',
  limits_note: '표의 한도는 결제 후 실제로 부여되는 라이선스 종류를 기준으로 적었습니다.',
}

function cells(dto: PlansResponse, key: string) {
  return planCompare(dto)!.rows.find((r) => r.key === key)!.cells
}

describe('planCompare — 등급 칸', () => {
  it('요금표 순서대로 세우고 금액·기간을 적는다', () => {
    const c = planCompare(REAL)!.columns
    expect(c.map((x) => x.grade)).toEqual(['gold', 'platinum', 'diamond'])
    expect(c.map((x) => x.label)).toEqual(['골드', '플래티넘', '다이아'])
    expect(c[0].priceText).toBe('5,000,000원')
    expect(c[0].periodText).toBe('30일')
  })

  it('모르는 등급은 이름을 지어내지 않고 뒤에 금액 오름차순으로 붙인다', () => {
    const c = planCompare({
      plans: [
        { grade: 'titanium', price: 2_000_000 },
        { grade: 'gold', price: 5_000_000 },
        { grade: 'bronze', price: 1_000_000 },
      ],
    })!.columns
    expect(c.map((x) => x.grade)).toEqual(['gold', 'bronze', 'titanium'])
    expect(c[1].label).toBe('bronze')
  })

  it('등급 이름은 «파는 이름» 하나만 적는다 — 내부 이름(스타터 등)은 화면에 안 나간다', () => {
    const c = planCompare(REAL)!.columns
    // ★내부 이름은 이제 화면에 안 나간다 (2026-09-16 · 회장님 「골드·플래티넘·다이아로 통일」)★
    //   종전에는 `licenseTypeText` 가 '스타터'·'프로'·'VIP' 였고 등급 이름 바로 아래에
    //   그려졌다. 고객이 산 적 없는 이름이라 없앴다 — 칸 자체가 사라졌는지 못박는다.
    expect(c.every((x) => !('licenseTypeText' in x))).toBe(true)
    expect(c.map((x) => x.label)).toEqual(['골드', '플래티넘', '다이아'])
  })

  it('서버가 발급 종류를 모르면 그 칸을 비운다', () => {
    const c = planCompare({ plans: [{ grade: 'titanium', price: 100, license_type: null }] })!.columns
    expect('licenseTypeText' in c[0]).toBe(false)
  })

  it('기간이 없거나 값이 아니면 적지 않는다', () => {
    const c = planCompare({
      plans: [
        { grade: 'gold', price: 1 },
        { grade: 'platinum', price: 2, period_days: 0 },
        { grade: 'diamond', price: 3, period_days: Number.NaN },
      ],
    })!.columns
    expect(c.map((x) => x.periodText)).toEqual([null, null, null])
  })
})

describe('planCompare — 지금 등급', () => {
  it('발급 종류로 견준다(starter → 골드)', () => {
    const c = planCompare(REAL, 'starter')!.columns
    expect(c.map((x) => x.isCurrent)).toEqual([true, false, false])
  })

  it('등급 이름으로 저장돼 있어도 찾는다(gold → 골드)', () => {
    const c = planCompare(REAL, 'GOLD')!.columns
    expect(c.map((x) => x.isCurrent)).toEqual([true, false, false])
  })

  it('★내 등급을 모르면 아무 칸도 칠하지 않는다★', () => {
    for (const v of [undefined, null, '', '   ']) {
      expect(planCompare(REAL, v)!.columns.every((x) => !x.isCurrent)).toBe(true)
    }
  })

  it('체험 등급처럼 파는 등급에 없으면 아무 칸도 안 칠한다', () => {
    expect(planCompare(REAL, 'trial')!.columns.every((x) => !x.isCurrent)).toBe(true)
  })
})

describe('planCompare — 한도 칸 (§178)', () => {
  it('수는 단위를 붙여 적는다', () => {
    expect(cells(REAL, 'instances')).toEqual(['2개', '5개', '무제한'])
    expect(cells(REAL, 'ai')).toEqual(['200회', '500회', '무제한'])
  })

  it('★null(무제한)과 칸 없음(모름)을 갈라 적는다★', () => {
    const dto: PlansResponse = {
      plans: [
        { grade: 'gold', price: 1, limits: { max_instances: null } },
        { grade: 'platinum', price: 2, limits: {} },
      ],
    }
    expect(cells(dto, 'instances')).toEqual(['무제한', null])
  })

  it('한도 자체가 없으면 그 등급 칸은 모름이다', () => {
    const dto: PlansResponse = {
      plans: [
        { grade: 'gold', price: 1, limits: { max_instances: 3 } },
        { grade: 'platinum', price: 2 },
      ],
    }
    expect(cells(dto, 'instances')).toEqual(['3개', null])
  })

  it('실전 매매는 불리언일 때만 답한다 — 주문과 직결된 말이다', () => {
    expect(cells(REAL, 'live')).toEqual(['가능', '가능', '가능'])
    const dto: PlansResponse = {
      plans: [
        { grade: 'gold', price: 1, limits: { mock_only: true } },
        { grade: 'platinum', price: 2, limits: { mock_only: null } },
        { grade: 'diamond', price: 3, limits: {} },
      ],
    }
    expect(cells(dto, 'live')).toEqual(['모의투자만', null, null])
  })

  it('자산군은 폰 한 벌 이름으로 옮기고, 배열이 아니면 아무 말도 안 한다', () => {
    expect(cells(REAL, 'assets')).toEqual([
      '국내주식',
      '국내주식 · 해외주식 · 코인 KR · 코인 현물 · 코인 선물',
      '국내주식 · 해외주식 · 코인 KR · 코인 현물 · 코인 선물',
    ])
    const dto: PlansResponse = {
      plans: [
        { grade: 'gold', price: 1, limits: { asset_classes: 'stock' } },
        { grade: 'platinum', price: 2, limits: { asset_classes: [] } },
        { grade: 'diamond', price: 3, limits: { asset_classes: ['stock', 'wat'] } },
      ],
    }
    expect(cells(dto, 'assets')).toEqual([null, null, '국내주식 · wat'])
  })

  it('어느 등급도 안 준 줄은 아예 만들지 않는다', () => {
    const rows = planCompare({
      plans: [{ grade: 'gold', price: 1, limits: { max_instances: 1 } }],
    })!.rows
    expect(rows.map((r) => r.key)).toEqual(['instances'])
  })

  it('칸 수는 등급 수와 항상 같다 — 어긋나면 다른 등급의 값을 읽게 된다', () => {
    const view = planCompare(REAL)!
    for (const r of view.rows) expect(r.cells).toHaveLength(view.columns.length)
  })
})

describe('planCompare — 값이 아닌 것', () => {
  it('★0원·음수는 지어낸 값이라 그 등급을 버린다★', () => {
    const view = planCompare({
      plans: [
        { grade: 'gold', price: 0 },
        { grade: 'platinum', price: -1 },
        { grade: 'diamond', price: 11_000_000 },
      ],
    })!
    expect(view.columns.map((c) => c.grade)).toEqual(['diamond'])
  })

  it('문자열 금액도 숫자로 읽는다(서버가 문자열로 줄 때)', () => {
    expect(planCompare({ plans: [{ grade: 'gold', price: '5000000' }] })!.columns[0].priceText)
      .toBe('5,000,000원')
  })

  it('쓸 수 있는 등급이 하나도 없으면 표를 그리지 않는다', () => {
    expect(planCompare(null)).toBeNull()
    expect(planCompare(undefined)).toBeNull()
    expect(planCompare({})).toBeNull()
    expect(planCompare({ plans: null })).toBeNull()
    expect(planCompare({ plans: [] })).toBeNull()
    expect(planCompare({ plans: [{ price: 100 }] })).toBeNull()
    expect(planCompare({ plans: [{ grade: 'gold' }] })).toBeNull()
  })
})

describe('planCompare — 서버가 쓴 문장', () => {
  it('결제 방식·한도 기준은 서버 것을 그대로 옮긴다', () => {
    const view = planCompare(REAL)!
    expect(view.note).toBe(REAL.note)
    expect(view.limitsNote).toBe(REAL.limits_note)
  })

  it('없으면 빈 문자열 — 우리가 대신 쓰지 않는다', () => {
    const view = planCompare({ plans: [{ grade: 'gold', price: 1 }] })!
    expect(view.note).toBe('')
    expect(view.limitsNote).toBe('')
  })
})

describe('planCompareFailText', () => {
  it('★한도를 대신 적지 않는다★ 못 읽었다는 사실과 사유만 남긴다', () => {
    expect(planCompareFailText(new Error('401 Unauthorized')))
      .toBe('등급별 한도를 불러오지 못했습니다 · 401 Unauthorized')
    expect(planCompareFailText(null))
      .toBe('등급별 한도를 불러오지 못했습니다 · 사유를 알 수 없습니다')
  })

  // ★폰 클라이언트가 **실제로** 던지는 꼴로 못박는다★ PC 는
  // `` `/api/… → 500: {json}` `` 이지만 폰 `src/api/client.ts:176` 은
  // `` `API Error: 500 — 사유` `` 다. PC 테스트를 그대로 옮기면 이 자리에서
  // 오지 않는 문자열을 검사하게 된다 — 실패 문구를 실제 입력으로 잰다.
  it('접두사와 상태코드를 버리고 서버가 준 사유만 싣는다', () => {
    const t = planCompareFailText(new Error('API Error: 500 — 등급표를 만들지 못했습니다'))
    expect(t).toBe('등급별 한도를 불러오지 못했습니다 · 등급표를 만들지 못했습니다')
    expect(t).not.toContain('API Error')
  })

  it('사유 없이 상태코드만 온 실패는 코드를 남긴다', () => {
    expect(planCompareFailText(new Error('API Error: 503'))).toBe(
      '등급별 한도를 불러오지 못했습니다 · 사유를 알 수 없습니다 (503)',
    )
  })

  // 폰은 서버에 닿지 못하면 `Network request failed` 를 던진다(RN fetch).
  it('서버에 닿지도 못한 실패를 영어로 두지 않는다 — RN 쪽 문구도', () => {
    const t = planCompareFailText(new TypeError('Network request failed'))
    expect(t).toContain('서버에 연결하지 못했습니다')
    expect(t).not.toContain('Network request failed')
  })

  it('서버에 닿지도 못한 실패를 영어로 두지 않는다', () => {
    const t = planCompareFailText(new TypeError('Failed to fetch'))
    expect(t).toContain('서버에 연결하지 못했습니다')
    expect(t).not.toContain('Failed to fetch')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// liveUpgradeHint — 「모의투자만 가능합니다」 뒤에 붙는 한 줄 (조각 ㉡-3ᵃ‴)
//
// 종전 화면은 「스타터 이상 등급으로 업그레이드하세요」라고 박아 두었는데, 요금표가
// 파는 이름은 골드·플래티넘·다이아다. 그 이름을 **서버 표에서 고르기만** 하는 것이
// 이 규칙이고, 못 읽으면 이름을 지어내지 않는다.
// ─────────────────────────────────────────────────────────────────────────────
describe('liveUpgradeHint', () => {
  it('서버가 준 등급 이름·발급 종류·금액을 그대로 적는다', () => {
    const hint = liveUpgradeHint(planCompare(REAL))
    expect(hint.kind).toBe('grades')
    expect(hint.text).toContain('골드 5,000,000원')
    expect(hint.text).not.toContain('(스타터)')
    expect(hint.text).toContain('플래티넘 8,000,000원')
  })

  it('화면에 박아 두었던 「스타터 이상」 을 되풀이하지 않는다', () => {
    // 「스타터」라는 낱말은 서버가 준 발급 종류로만 나올 수 있고,
    // 「이상」이라고 등급을 묶는 말은 서버가 한 적이 없다.
    expect(liveUpgradeHint(planCompare(REAL)).text).not.toContain('이상')
  })

  it('표를 못 읽었으면 등급 이름을 지어내지 않는다', () => {
    for (const v of [null, undefined, planCompare(null), planCompare({ plans: null })]) {
      const hint = liveUpgradeHint(v)
      expect(hint.kind).toBe('unknown')
      expect(hint.text).toBe(LIVE_UPGRADE_UNKNOWN_TEXT)
      expect(hint.text).not.toContain('스타터')
      expect(hint.text).not.toContain('골드')
    }
  })

  it('서버가 「실전 매매」 칸을 아예 안 주면 모른다고 한다', () => {
    // mock_only 가 불리언이 아니면 `liveCell` 이 null 을 내고, 그 줄은 통째로 빠진다.
    const noLive: PlansResponse = {
      plans: [
        { grade: 'gold', price: 5_000_000, license_type: 'starter', limits: { max_instances: 2 } },
      ],
    }
    const view = planCompare(noLive)
    expect(view?.rows.some((r) => r.key === 'live')).toBe(false)
    expect(liveUpgradeHint(view).kind).toBe('unknown')
  })

  it('되는 등급이 하나도 없으면 업그레이드를 권하지 않는다', () => {
    const allMock: PlansResponse = {
      plans: [
        { grade: 'gold', price: 5_000_000, license_type: 'starter', limits: { mock_only: true } },
        { grade: 'platinum', price: 8_000_000, license_type: 'pro', limits: { mock_only: true } },
      ],
    }
    const hint = liveUpgradeHint(planCompare(allMock))
    expect(hint.kind).toBe('none')
    expect(hint.text).toBe(LIVE_UPGRADE_NONE_TEXT)
    expect(hint.text).not.toContain('업그레이드하세요')
  })

  it('되는 등급만 골라 적는다 — 모의투자만 되는 등급은 빼고, 모르는 칸도 뺀다', () => {
    const mixed: PlansResponse = {
      plans: [
        { grade: 'gold', price: 5_000_000, license_type: 'starter', limits: { mock_only: true } },
        { grade: 'platinum', price: 8_000_000, license_type: 'pro', limits: { mock_only: false } },
        // mock_only 가 불리언이 아니다 → 칸이 null 이라 이 등급은 답하지 않는다.
        { grade: 'diamond', price: 11_000_000, license_type: 'vip', limits: { mock_only: null } },
      ],
    }
    const hint = liveUpgradeHint(planCompare(mixed))
    expect(hint.kind).toBe('grades')
    expect(hint.text).toContain('플래티넘 8,000,000원')
    expect(hint.text).not.toContain('골드')
    expect(hint.text).not.toContain('다이아')
  })

  it('발급 종류를 서버가 안 주면 빈 괄호를 그리지 않는다', () => {
    const noType: PlansResponse = {
      plans: [{ grade: 'gold', price: 5_000_000, license_type: null, limits: { mock_only: false } }],
    }
    const hint = liveUpgradeHint(planCompare(noType))
    expect(hint.text).toContain('골드 5,000,000원')
    expect(hint.text).not.toContain('()')
  })
})
