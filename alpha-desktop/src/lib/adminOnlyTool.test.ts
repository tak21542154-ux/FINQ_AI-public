// @vitest-environment node
/**
 * 운영자 전용 도구 노출 판정 — 「📷 이미지 전략등록」.
 *
 * ★여기서 못박는 것★ ⑴ 운영자가 아님을 **잰** 회에만 숨긴다 ⑵ 못 잰 회는 종전
 * 그대로 보인다(도구를 빼앗지 않는다) ⑶ 아직 안 물어본 동안은 그리지 않는다
 * (그렸다 지우면 고객이 본 버튼이 눈앞에서 사라진다).
 *
 * 소스 근거는 `adminOnlyTool.ts` 머리말 — 라우트가 `get_current_admin` 이라
 * 고객은 [인식] 을 누른 뒤에야 403 「관리자 권한이 필요합니다.」를 받았다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { showAdminOnlyTool } from './adminOnlyTool'

describe('showAdminOnlyTool', () => {
  it('운영자면 보인다', () => {
    expect(showAdminOnlyTool({ status: 'ok', info: { is_admin: true } })).toBe(true)
  })

  it('★운영자가 아님을 잰 회는 숨긴다★ — 이 한 줄이 고객의 403 을 없앤다', () => {
    expect(showAdminOnlyTool({ status: 'ok', info: { is_admin: false } })).toBe(false)
  })

  it('아직 안 물어본 동안은 그리지 않는다 — 그렸다 지우지 않으려는 것이다', () => {
    expect(showAdminOnlyTool(null)).toBe(false)
  })

  it('못 물어본 회(error)는 종전 그대로 보인다 — 운영자에게서 도구를 빼앗지 않는다', () => {
    expect(showAdminOnlyTool({ status: 'error' })).toBe(true)
  })

  it('세션이 끝난 회(unauthed)도 종전 그대로다 — 확인된 사실이 없다', () => {
    expect(showAdminOnlyTool({ status: 'unauthed' })).toBe(true)
  })
})

describe('탭줄이 이 판정을 실제로 탄다(소스)', () => {
  const src = readFileSync(resolve(__dirname, '../components/trading/ToolTabsBar.tsx'), 'utf-8')

  it('ToolTabsBar 가 showAdminOnlyTool 을 쓴다', () => {
    expect(src).toContain('showAdminOnlyTool')
  })

  it('📷 버튼이 그 판정 뒤에 있다 — 판정을 지나치는 갈래가 없어야 한다', () => {
    // 버튼을 여는 유일한 자리(`setShowImagePropose(true)`)가 조건 안에 있는지 본다.
    const gate = src.indexOf('showAdminOnlyTool(')
    const opener = src.indexOf('setShowImagePropose(true)')
    expect(gate).toBeGreaterThan(-1)
    expect(opener).toBeGreaterThan(gate)
  })
})

describe('백엔드가 정말 운영자 전용인가(소스 — 전제가 낡으면 이 시험이 먼저 깨진다)', () => {
  const route = readFileSync(
    resolve(__dirname, '../../../alpha-backend/app/api/routes/ai_propose.py'),
    'utf-8',
  )

  it('image-propose 가 get_current_admin 을 건다', () => {
    const at = route.indexOf('/image-propose')
    expect(at).toBeGreaterThan(-1)
    // 라우트 선언 뒤 서명 안에 관리자 의존성이 있다.
    expect(route.slice(at, at + 2000)).toContain('get_current_admin')
  })
})
