/**
 * 미체결 [정정]·[취소] 확인창이 「이 요청이 **나가기는 하는가**」를 말하는지 — 배선 시험
 * (2026-09-26 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⑷ᶜᵏ)
 *
 * ★왜 소스를 읽어 재나★ 문구 판정은 `orderAccountLine.test.ts` 가 순수 함수로 전수
 * 잰다. 그런데 그 함수를 **부르지 않으면** 초록불이 그대로 뜬다 — 이 결함이 바로
 * 그것이었다(`bridgeOrderSendWarning` 은 2026-09-07 부터 있었고, 부르는 곳이
 * `orderAccountLines` **한 곳**이라 매수·매도 확인창 넷만 말했다. 미체결 표의
 * [정정]·[취소] 둘은 같은 브리지로 나가면서 한 마디도 안 했다).
 * 그래서 「부르는 자리까지 센다」를 시험으로 못 박는다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const SRC = readFileSync(
  resolve(__dirname, '../components/trading/PortfolioPanel.tsx'),
  'utf-8',
)

/**
 * 주석을 뺀 본문. ★주석은 세지 않는다★ 이 화면의 머리말은 판정의 **근거**를 적는
 * 자리라 「나가지 않을 수 있습니다」 같은 문구를 인용한다 — 그것을 «문구를 두 벌로
 * 지었다» 로 세면 근거를 적을 수 없게 된다.
 */
const BODY = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('PortfolioPanel — 정정·취소 확인창의 «나가기는 하는가» 배선', () => {
  it('두 갈래를 **갈래 이름으로** 부른다 — 주문 문구를 그대로 쓰지 않는다', () => {
    expect(SRC).toContain("bridgeOrderSendWarning(balanceUnloadedReason, 'modify')")
    expect(SRC).toContain("bridgeOrderSendWarning(balanceUnloadedReason, 'cancel')")
  })

  it('확인창이 그 값을 **실제로 그린다** — 계산만 해 두고 안 그리면 잰 척이다', () => {
    expect(SRC).toContain('{cancelSendReach && (')
    expect(SRC).toContain('{cancelSendReach}')
    expect(SRC).toContain('{modifyConfirm && modifySendReach && (')
    expect(SRC).toContain('{modifySendReach}')
  })

  it('★판정을 이 화면이 다시 적지 않는다★ 브리지 사정 문구를 여기서 짓지 않는다', () => {
    // 같은 사정에 두 벌의 말이 생기면 둘 중 하나가 곧 거짓이 된다.
    expect(BODY).not.toContain('나가지 않을 수 있습니다')
    expect(BODY).not.toContain('같은 키움 브리지로 나갑니다')
  })
})
