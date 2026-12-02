import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ADD_INSTANCE_TARGET, orderNotConnectedText } from './orderNotConnectedText'

const src = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf-8')

describe('orderNotConnectedText', () => {
  it('로그인이 없으면 로그인부터 말한다(계좌도 없으면 순서대로)', () => {
    const t = orderNotConnectedText({ loggedIn: false, hasAccount: false, asset: '선물옵션' })
    expect(t.feedback).toContain('로그인이 되어 있지 않습니다')
    expect(t.feedback).toContain('선물옵션 계좌')
    expect(t.toast).toContain('로그인 필요')
  })

  it('로그인만 없으면 계좌 연결을 시키지 않는다', () => {
    const t = orderNotConnectedText({ loggedIn: false, hasAccount: true, asset: '코인' })
    expect(t.feedback).toContain('다시 로그인한 뒤 주문')
    expect(t.feedback).not.toContain('인스턴스 추가')
  })

  it('로그인은 돼 있고 계좌만 없으면 로그인을 시키지 않는다', () => {
    const t = orderNotConnectedText({ loggedIn: true, hasAccount: false, asset: '해외주식' })
    expect(t.feedback).toContain('연결된 해외주식 계좌가 없습니다')
    expect(t.feedback).not.toContain('로그인')
    expect(t.toast).toContain('해외주식 계좌 연결 필요')
  })

  it('누를 곳은 화면에 적힌 이름 그대로 가리킨다', () => {
    const t = orderNotConnectedText({ loggedIn: true, hasAccount: false })
    expect(t.feedback).toContain(ADD_INSTANCE_TARGET)
    expect(t.feedback).toContain('계좌를 연결한 뒤')
  })

  // ★이 셋이 이 회차의 핵심이다★ 종전 시험은 「우측 상단 「인스턴스 추가」」를 글자로
  // 못 박아, **그 이름이 화면에 없다는 사실 자체를** 지켜 주고 있었다. 이름 글자를
  // 베끼는 대신 **그리는 소스를 읽어** 잰다 — 버튼 글자가 바뀌면 여기서 깨진다.
  it('가리킨 버튼 글자는 계좌 0개인 회에 인스턴스 탭줄이 실제로 그리는 그것이다', () => {
    const bar = src('components/trading/InstanceTabBar.tsx')
    // 계좌 0개 갈래(`instances.length === 0`)가 그리는 버튼은 `+` + 「증권사 추가」 하나다.
    const zero = bar.slice(bar.indexOf('if (instances.length === 0)'))
    expect(zero).toContain('<span>증권사 추가</span>')
    expect(ADD_INSTANCE_TARGET).toContain('증권사 추가')
  })

  it('★없는 이름을 가리키지 않는다★ 「인스턴스 추가」는 이미 열린 모달의 성공 뒤에만 그려진다', () => {
    const modal = src('components/modals/InstanceAddModal.tsx')
    // 그 글자가 나는 유일한 렌더 자리는 `step === 'success'` 삼항이다 — 모달을 열기
    // 전의 고객에게는 보이지 않으므로 「이것을 눌러라」로 가리킬 수 없다.
    expect(modal).toContain("{step === 'success' ? '✓ 인스턴스 추가' : '추가'}")
    for (const c of [
      { loggedIn: true, hasAccount: false },
      { loggedIn: false, hasAccount: false },
    ]) {
      expect(orderNotConnectedText(c).feedback).not.toContain('인스턴스 추가」')
    }
  })

  it('자리 이름은 새로 짓지 않고 다른 화면이 이미 쓰는 말을 쓴다', () => {
    expect(ADD_INSTANCE_TARGET).toContain('위 인스턴스 탭줄')
    expect(src('lib/systemRunState.ts')).toContain('위 인스턴스 탭줄')
    // 탭줄은 주문 패널보다 «위» 에 선다 — 「위」가 참인 근거를 소스로 잰다.
    const screen = src('screens/TradingScreen.tsx')
    expect(screen.indexOf('<InstanceTabBar />')).toBeLessThan(screen.indexOf('<OrderPanelRouter />'))
  })

  it('세 갈래 모두 나가지 않았다는 것을 먼저 말한다(§178 — 접수로 읽힐 말 금지)', () => {
    const cases = [
      { loggedIn: false, hasAccount: false },
      { loggedIn: false, hasAccount: true },
      { loggedIn: true, hasAccount: false },
      { loggedIn: true, hasAccount: true },
    ]
    for (const c of cases) {
      const t = orderNotConnectedText(c)
      expect(t.feedback).toContain('주문이 나가지 않았습니다')
      expect(t.feedback).not.toContain('백엔드')
      expect(t.feedback).not.toContain('접수')
    }
  })

  it('자산 이름이 없으면 자산을 지어내지 않는다', () => {
    const t = orderNotConnectedText({ loggedIn: true, hasAccount: false, asset: '  ' })
    expect(t.feedback).toContain('연결된 계좌가 없습니다')
    expect(t.toast).toBe('계좌 연결 필요 — 주문이 나가지 않았습니다')
  })
})
