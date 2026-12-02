import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SUPPORT_BOARD_NAME } from './licensePurchaseGuide'
import { LIVE_UPGRADE_UNKNOWN_TEXT, PLAN_COMPARE_SECTION_NAME } from './planCompare'

/**
 * ᵈʳᵛ-o¹ᵃ — ★실계좌 안내가 PC 에 «없는 이름»(「등급 비교」)을 가리켰다★
 *
 * 이 파일이 지키는 것은 둘이다.
 * ⑴ 고객 문구가 **PC 에 없는 이름**을 다시 적지 않는다.
 * ⑵ **전제 자체**(PC 표 머리글은 「등급별로 무엇이 다른가」이고 「등급 비교」라고
 *    그리는 자리는 0곳이다)가 나중에 뒤집히면 여기서 깨진다.
 */
const SRC = join(__dirname, '..')
const read = (p: string) => readFileSync(join(SRC, p), 'utf-8')

/** 주석·JSX 주석을 뺀 «그려지는» 소스만 남긴다. */
function code(raw: string): string {
  return raw
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
}

describe('ᵈʳᵛ-o¹ᵃ — 실계좌 안내가 가리키는 이름은 PC 에 실재한다', () => {
  it('안내는 PC 에 없는 이름(「등급 비교」)을 적지 않는다', () => {
    expect(LIVE_UPGRADE_UNKNOWN_TEXT).not.toContain('등급 비교')
  })

  it('대신 PC 에 실재하는 문의 통로를 적는다', () => {
    expect(LIVE_UPGRADE_UNKNOWN_TEXT).toContain(SUPPORT_BOARD_NAME)
  })

  it('★전제★ PC 등급 표의 머리글은 이 상수 한 벌로 그린다', () => {
    const modal = code(read('components/modals/MyLicenseModal.tsx'))
    expect(modal).toContain('PLAN_COMPARE_SECTION_NAME')
    // 손으로 적은 사본이 남아 있지 않다.
    expect(modal).not.toContain('등급별로 무엇이 다른가')
    expect(PLAN_COMPARE_SECTION_NAME).toBe('등급별로 무엇이 다른가')
  })

  it('★전제★ PC 화면에 「등급 비교」라고 그려지는 자리는 0곳이다', () => {
    const files = [
      'components/modals/MyLicenseModal.tsx',
      'components/modals/PaymentModal.tsx',
      'lib/planCompare.ts',
      'lib/licensePriceNotice.ts',
      'lib/myLicenseView.ts',
    ]
    for (const f of files) {
      const body = code(read(f))
      expect(body, `${f} 에 「등급 비교」가 코드로 남아 있다`).not.toContain('등급 비교')
    }
  })

  it('폰의 이름은 PC 와 다르다 — 한 벌로 묶지 않는다', () => {
    // 폰은 「🏆 등급 비교」다. 같은 문장이 두 기기를 함께 쓰면 한쪽이 못 찾는다.
    expect(PLAN_COMPARE_SECTION_NAME).not.toContain('등급 비교')
  })
})
