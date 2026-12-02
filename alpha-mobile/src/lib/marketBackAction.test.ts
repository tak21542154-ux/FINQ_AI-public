import { readFileSync } from 'fs'
import { join } from 'path'

import { describe, it, expect } from 'vitest'
import { marketBackAction, marketBackVisible } from './marketBackAction'
import { orderBackAction } from './orderReturnAfterLogin'
import { LOGIN_DEFAULT_ROUTE } from './loginRedirect'

const SCREEN = 'app/(tabs)/market.tsx'
const screen = () => readFileSync(join(__dirname, '../../', SCREEN), 'utf-8')

describe('marketBackAction — 순수 판정', () => {
  it('갈 곳이 있으면 뒤로 간다', () => {
    expect(marketBackAction(true)).toEqual({ kind: 'back' })
    expect(marketBackVisible(true)).toBe(true)
  })

  // ★「시세」 는 보이는 탭이다★ 탭바로 들어온 회에는 `(tabs)` 가 스택 첫 장이라
  // 돌아갈 자리가 0개다 — 그 회에 `router.back()` 을 걸면 종전과 똑같이 죽은
  // 화살표가 남는다. 못 하는 일을 할 수 있는 것처럼 그리지 않는다(§178).
  it('갈 곳이 없으면 아예 안 그린다 — 죽은 화살표를 남기지 않는다', () => {
    expect(marketBackAction(false)).toEqual({ kind: 'hidden' })
    expect(marketBackVisible(false)).toBe(false)
  })

  it('모르면(불리언이 아니면) 안 그린다 — 옛 expo-router 가 이 함수를 안 줄 수 있다', () => {
    for (const unknown of [undefined, null, 'true', 1, 0, {}, []]) {
      expect(marketBackAction(unknown)).toEqual({ kind: 'hidden' })
      expect(marketBackVisible(unknown)).toBe(false)
    }
  })

  // ★형제 한 벌과 답이 다른 것이 ⟪일부러⟫ 다★ 주문 화면은 밀려서만 닿아서 화살표가
  // 사라지면 나갈 문이 0개가 된다 — 그래서 첫 화면으로 내보낸다. 「시세」 는 탭바가
  // 언제나 서 있다. 둘이 같아지면 어느 한쪽이 자기 자리를 잊은 것이다.
  it('주문 화면의 같은 물음과 ★갈 곳이 없는 회에만★ 답이 갈린다', () => {
    expect(orderBackAction(true)).toEqual({ kind: 'back' })
    expect(marketBackAction(true)).toEqual({ kind: 'back' })
    expect(orderBackAction(false)).toEqual({ kind: 'replace', pathname: LOGIN_DEFAULT_ROUTE })
    expect(marketBackAction(false)).toEqual({ kind: 'hidden' })
  })
})

describe('시세 화면 배선', () => {
  it('★종전의 죽은 화살표가 0곳이다★ `onPress` 없는 `backBtn` 은 더 없다', () => {
    expect(screen()).not.toContain('<TouchableOpacity style={styles.backBtn}>')
  })

  it('화살표가 이 한 벌로 그려지고 `router.back()` 을 부른다', () => {
    const src = screen()
    expect(src).toContain("import { marketBackVisible } from '../../src/lib/marketBackAction'")
    expect(src).toContain('const showBack = marketBackVisible(router.canGoBack?.())')
    expect(src).toContain('{showBack && (')
    expect(src).toContain('onPress={() => router.back()}')
  })

  it('★이 화면으로 밀어 넣는 자리가 셋이다★ — 돌아갈 자리가 있다는 근거다', () => {
    for (const f of ['app/condition-search.tsx', 'app/briefing.tsx', 'app/(tabs)/info.tsx']) {
      const src = readFileSync(join(__dirname, '../../', f), 'utf-8')
      expect(src).toContain("router.push('/(tabs)/market'")
    }
  })

  // ★「시세」 가 보이는 탭인 것이 이 판정의 전제다★ 어느 날 `href: null` 이 되면
  // (= 밀려서만 닿는 화면이 되면) 「숨긴다」 대신 형제처럼 「내보낸다」가 맞아진다.
  it('전제를 못 박는다 — `market` 은 아래 탭바에 ★보이는★ 탭이다', () => {
    const layout = readFileSync(join(__dirname, '../../app/(tabs)/_layout.tsx'), 'utf-8')
    expect(layout).toContain('name="market"')
    expect(layout).not.toContain('<Tabs.Screen name="market" options={{ href: null }} />')
  })

  it('옆 단추들은 0글자 바뀌지 않았다 — ‹주문›·★·종목명 상자', () => {
    const src = screen()
    expect(src).toContain("onPress={() => router.push('/order' as any)}")
    expect(src).toContain('onPress={onToggleStar}')
    expect(src).toContain('onPress={() => setShowSearch(true)}')
  })
})
