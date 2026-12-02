// @vitest-environment node
// ↑ 이 시험은 소스 글자와 순수 함수만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
/**
 * 「부가서비스」 접기가 **접어도 되는 것만** 접는다는 것을 소스로 못박는다.
 *
 * ★접으면 안 되는 것★ 📷 이미지 전략등록 · 🔔 알림함 · 🛟 오류신고·건의 · 💬 커뮤니티.
 *   앞의 둘에는 「안 읽은 알림」·「운영자 답변이 달린 내 글」 배지가 붙어 있다 —
 *   접어 버리면 **온 소식을 못 보게 된다**(BACKLOG ⓜ-2 · 조각 ⑤ 가 낸 배지다).
 * ★접어도 되는 것★ TOOL_TABS 여덟 개. 이것들은 `openToolWindow` 로 **새 창**을 여는
 *   부가 기능이고, 접었을 때도 버튼이 **접힌 개수를 적는다**(인스턴스 탭줄 [＋N] 규약).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { TOOL_TABS } from './ToolTabsBar'

const SRC = readFileSync(resolve(__dirname, './ToolTabsBar.tsx'), 'utf-8')
/** 주석은 판정에서 뺀다 — 위 설명 글이 통과시키면 안 된다(§178). */
const CODE = SRC.replace(/\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')

describe('ToolTabsBar — 부가서비스 접기', () => {
  it('도구 탭 여덟 개는 접힘 상태에서 그리지 않는다', () => {
    expect(CODE).toMatch(/!toolTabsCollapsed\s*&&\s*TOOL_TABS\.map/)
  })

  it('★접는 손잡이는 접혀 있어도 늘 보인다★ — 조건이 붙으면 펼 길이 없어진다', () => {
    // 버튼 자체가 `toolTabsCollapsed` 나 다른 조건 뒤에 숨으면, 한 번 접은 고객은
    // 여덟 개 도구로 돌아갈 길이 0개가 된다(조각 ᵈᵒᵒʳ-d 가 PC 에서 겪은 그 꼴이다).
    const at = CODE.indexOf('onClick={toggleToolTabs}')
    expect(at, '접기 버튼이 없다').toBeGreaterThan(0)
    const before = CODE.slice(CODE.indexOf('<span className="w-px h-4'), at)
    expect(before).not.toMatch(/toolTabsCollapsed\s*&&/)
  })

  it('★접힌 개수를 적는다★ — 몇 개가 접혔는지 말하지 않고 감추지 않는다', () => {
    expect(CODE).toMatch(/＋\$\{TOOL_TABS\.length\}/)
    expect(TOOL_TABS.length).toBe(8)
  })

  it('배지가 붙은 넷(📷·🔔·🛟·💬)은 접기에 딸려 사라지지 않는다', () => {
    for (const icon of ['📷', '🔔', '🛟', '💬']) {
      const at = CODE.indexOf(icon)
      expect(at, `${icon} 버튼이 없다`).toBeGreaterThan(0)
      // 그 버튼이 **도구 탭을 감추는 그 조건** 뒤에 오면 안 된다.
      // ★조건 자체가 아니라 «감추는 자리»를 본다★ 종전에는 `'!toolTabsCollapsed'` 라는
      //   낱말의 첫 자리를 봤는데, 그러면 접기와 무관한 파생값(라벨 문턱 이름
      //   `tabrow-expanded`, 조각 ᵗᵃᵇ-b²ᵃ¹ᶜ¹)이 위에 생기기만 해도 거짓 실패가 난다.
      //   지켜야 할 것은 「이 넷이 도구 탭 렌더 가드 뒤로 밀려나지 않는다」이다.
      const guard = CODE.indexOf('{!toolTabsCollapsed && TOOL_TABS.map')
      expect(guard, '도구 탭 렌더 가드가 없다').toBeGreaterThan(0)
      expect(at).toBeLessThan(guard)
    }
  })
})
