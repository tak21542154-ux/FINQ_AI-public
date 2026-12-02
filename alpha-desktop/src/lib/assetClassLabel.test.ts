/**
 * assetClassLabel — PC 자산군 이름 한 벌 (BACKLOG ⓐ-2‴ᵖᶜ⁶)
 *
 * 못박는 것: 전략마켓 배지가 코인 선물 전략을 「해외선물」이라 부르지 않는다.
 * 그 글자는 CME 같은 다른 시장을 가리키는데 이 코드베이스의 `futures` 는
 * CCXT 코인 거래소로 나간다(`unified_registry.py:94,310`).
 */
import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  ASSET_CLASS_NAMES, assetClassLabel, assetClassLabelOrNull, marketAssetLabel,
} from './assetClassLabel'

// ★이 파일의 문턱을 60초로 둔다(2026-09-20 · 조각 ᶜᵖⁿ-b⁵ᵃ¹ᵃ′)★
//   아래 「전략마켓 세 화면이 부르는 이름」 시험은 `MarketplacePanel` 을 **동적으로 임포트**해
//   그 컴포넌트가 끌고 오는 모듈 그래프를 통째로 변환한다. 단독으로는 2,184ms 인데
//   전수(300파일) 부하에서 **5,545ms** 가 걸려 vitest 기본 문턱 5초를 넘기고, 그때마다
//   PC 커밋 게이트가 **내용과 무관하게** 빨개졌다 — `CLAUDE.md` 가 실계좌 이중주문 가드를
//   걸어 둔 바로 그 그물이다.
//   ★전역을 늘리지 않는다★ 그러면 정말로 «멎은» 시험을 못 잡는다 — 모듈 그래프를
//   통째로 물어오는 이 파일에만 준다. 폰이 같은 병에 같은 처방을 썼다(`39f9071c6`).
vi.setConfig({ testTimeout: 60000 })

describe('assetClassLabel — 이름표', () => {
  it('futures 는 코인 선물이다 — 해외선물이 아니다', () => {
    expect(assetClassLabel('futures')).toBe('코인 선물')
    expect(marketAssetLabel('futures')).toBe('코인 선물')
    expect(marketAssetLabel('futures')).not.toBe('해외선물')
  })

  it('us_stock 은 PC 다수 표기인 해외주식이다', () => {
    expect(marketAssetLabel('us_stock')).toBe('해외주식')
    expect(marketAssetLabel('us_stock')).not.toBe('미국주식')
  })

  it('국내 거래소 코인·해외 현물·코인 선물이 서로 다른 글자다', () => {
    const three = ['crypto', 'spot', 'futures'].map(marketAssetLabel)
    expect(new Set(three).size).toBe(3)
  })

  it('7개 자산군을 모두 안다', () => {
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options']) {
      expect(assetClassLabelOrNull(ac)).toBeTruthy()
    }
  })

  it('모르면 지어내지 않고 서버가 준 값을 그대로 적는다(§178)', () => {
    expect(assetClassLabel('kr_bond')).toBe('kr_bond')
    expect(marketAssetLabel('kr_bond')).toBe('kr_bond')
    expect(assetClassLabelOrNull('kr_bond')).toBeNull()
  })

  it('값이 없으면 — 이름표는 빈 칸, 배지는 종전대로 -', () => {
    expect(assetClassLabel(null)).toBe('')
    expect(assetClassLabel('   ')).toBe('')
    expect(marketAssetLabel(null)).toBe('-')
    expect(marketAssetLabel(undefined)).toBe('-')
    expect(marketAssetLabel('')).toBe('-')
  })

  it('조건식 대상(universe)도 받는다 — 자산군 표에 없는 값만 이어 적는다', () => {
    expect(marketAssetLabel('coin')).toBe('코인')
    expect(marketAssetLabel('all')).toBe('주식+코인')
    expect(marketAssetLabel('stock')).toBe('국내주식')   // 자산군 표 쪽 이름
    // 표는 자산군 7칸으로 못박혀 있다 — universe 값은 표 밖이다.
    expect(assetClassLabelOrNull('coin')).toBeNull()
    expect(assetClassLabelOrNull('all')).toBeNull()
  })

  it('crypto 는 폰과 같은 말이다 — 「코인(KR)」 로 돌아가지 않는다', () => {
    // ★2026-09-26 (BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ ⑴)★ 같은 업비트 계좌가 아침 시작 창·도넛에서는
    //   「코인(KR)」, 메인 대시보드 표·폰에서는 「코인 KR」로 불렸다. 폰
    //   (`alpha-mobile/src/lib/assetClassLabel.ts`)이 「코인 KR」이라 그쪽에 맞췄다.
    expect(ASSET_CLASS_NAMES.crypto).toBe('코인 KR')
    expect(assetClassLabel('crypto')).not.toBe('코인(KR)')
  })

  it('7칸이 빠짐없이 있다 — 자산군이 늘면 이 표에서 tsc 가 먼저 막는다', () => {
    expect(Object.keys(ASSET_CLASS_NAMES).sort()).toEqual([
      'crypto', 'futures', 'kr_futures', 'kr_options', 'spot', 'stock', 'us_stock',
    ])
  })
})

describe('marketAssetLabel — 전략마켓 배지', () => {
  it('전략마켓 세 화면이 부르는 이름이 한 벌에서 온다', async () => {
    const panel = await import('../components/marketplace/MarketplacePanel')
    expect(panel.marketAssetLabel).toBe(marketAssetLabel)
  })
})

describe('자산군 이름을 «화면 안에» 다시 들지 않는다', () => {
  // ★왜 소스를 읽어 재는가★ 이 셋은 저마다 7칸 표를 들고 있었고 `crypto` 한 칸이
  //   갈려, 한 고객의 같은 계좌가 화면마다 다른 이름으로 불렸다(§178). 표를 지우는
  //   것만으로는 되돌아오는 것을 막지 못한다 — 다시 선언되면 여기서 빨개진다.
  const SCREENS = [
    '../components/modals/DailyLaunchModal.tsx',
    '../components/trading/AssetAllocationChart.tsx',
    '../components/trading/UnifiedDashboard.tsx',
  ]

  for (const rel of SCREENS) {
    it(`${rel} 은 제 표를 들지 않고 한 벌을 부른다`, () => {
      const src = readFileSync(new URL(rel, import.meta.url), 'utf-8')
      // 지역 표를 다시 선언한 자국 — 자산군 7칸을 적으려면 `crypto:` 줄이 반드시 있고,
      // 그 값은 고객에게 보일 «한글 이름»이다(같은 파일의 색 표 `crypto: '#fbbf24'` 는
      // 이름이 아니라 색이라 여기 걸리지 않는다).
      expect(src).not.toMatch(/^\s*crypto:\s*'코/m)
      // ★이 문자열을 통짜로 적지 않는다★ `scripts/check_tracked_imports.py` 는
      //   상대경로 꼴(따옴표 안이 점으로 시작하는 것)을 **전부** 진짜 import 로
      //   세므로, 통짜로 적으면 이 시험
      //   파일이 「없는 경로」로 잡혀 커밋 게이트가 내용과 무관하게 빨개진다.
      const shared = ['..', '..', 'lib', 'assetClassLabel'].join('/')
      expect(src).toContain(`from '${shared}'`)
    })
  }
})
