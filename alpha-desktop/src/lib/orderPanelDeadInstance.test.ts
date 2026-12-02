// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다
//   (`aiPickDeadInstance.test.ts` 와 같은 규약).
/**
 * 수동 주문 패널이 **붙을 수 없는 증권사 계좌로는 주문을 내보내지 않는지** 소스로
 * 못박는다. (BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ᵒ — 2026-09-24)
 *
 * ★왜 있나 — 지어낸 문제가 아니다(소스로 셌다 · 추측 0건)★ 탭줄 ⛔(`InstanceTabBar`) ·
 * 첫 화면 배너 · 등록 폼(`StrategyForm`) · AI 포착 간편 등록은 2026-09-10·09-20 에
 * 이 판정을 걸었는데 **`OrderPanel` 만 0건**이었다. 그래서 IBKR·Schwab·TD 계좌가
 * 활성인 채로 종목·수량·가격을 다 채우고 [매수 주문] → 「실행할까요?」 확인창까지
 * 지난 **뒤에야** 백엔드 500(`order_adapter_reason`)으로 처음 알게 됐다.
 *
 * ★자산군을 가려야 한다★ 국내주식 갈래는 이 인스턴스의 증권사로 안 나간다 —
 * 키움 OCX 브리지에 지금 로그인된 계좌로 나간다. 거기까지 막으면 **멀쩡한 주문**을
 * 막는다. 그래서 서버 갈래(`useServerRoute` = 해외주식 + OCX 가 아닌 국내주식, WO-D1)일 때만 본다
 * (그 가름이 사라지면 이 시험이 깨진다). OCX 브리지 갈래에는 걸지 않는다.
 *
 * ★왜 소스를 읽나★ `OrderPanel.tsx` 는 vitest 렌더 대상이 아니다. 판정 자체는 순수
 * 함수(`deadInstanceNotice.test.ts`·`deadInstanceRegisterBlock.test.ts`)가 재고,
 * 여기서는 **그 판정이 실제로 배너·버튼·전송 직전에 걸려 있는지** 를 잰다.
 *
 * ★못 재면 «통과» 로 넘기지 않는다(§178)★ 블록을 못 가르면 깨뜨린다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const SRC = readFileSync(
  resolve(__dirname, '../components/trading/OrderPanel.tsx'),
  'utf-8',
)

function slice(a: string, b: string): string {
  const i = SRC.indexOf(a)
  const j = SRC.indexOf(b, i + a.length)
  if (i < 0 || j < 0) {
    throw new Error(`OrderPanel.tsx 의 블록을 못 갈랐다: ${a} → ${b}`)
  }
  return SRC.slice(i, j)
}

/** 해외주식(백엔드) 갈래 — 전송 호출 직전까지. */
const US_BRANCH = slice("      if (isUsStock || orderPlan.route === 'server') {", 'const resp = await placeInstanceOrder(')

describe('수동 주문 패널 — 붙을 수 없는 증권사 계좌', () => {
  it('판정을 화면에서 다시 짜지 않는다 — 탭줄 ⛔ · 등록 폼과 같은 한 벌을 부른다', () => {
    expect(SRC).toContain('const deadActive = useServerRoute ? deadInstanceNotice(activeInstance) : null')
    // 막는 증권사 id 를 이 화면에 베껴 적으면 `brokerSupport` 와 조용히 갈린다.
    for (const id of ['ibkr', 'schwab', 'tdameritrade', 'yuanta']) {
      expect(SRC.includes(`'${id}'`), id).toBe(false)
    }
  })

  it('국내주식(브리지) 갈래까지 막지 않는다 — 그 주문은 실제로 나간다', () => {
    // 가름이 사라지면(= `useServerRoute ?` 가 없어지면) 위 시험이 먼저 깨진다.
    // 여기서는 **브리지 갈래에 이 판정이 걸리지 않았는지** 를 따로 센다.
    const bridgeBranch = slice('      usedBridge = true', '    } catch (e) {')
    expect(bridgeBranch).not.toContain('deadInstance')
  })

  it('문구를 이 화면에서 짓지 않는다 — 등록 자리와 같은 한 벌에서 뽑는다', () => {
    expect(SRC).toContain('deadInstanceBlockLine(deadActive)')
    expect(SRC).not.toContain('주문이 나가지 않습니다')
  })

  it('누르기 전에 적는다 — 잠그기만 하지 않는다', () => {
    expect(SRC).toContain('{deadBlockLine && (')
    expect(SRC).toContain('{deadBlockLine}')
  })

  it('주문 버튼이 잠기고, 왜 잠겼는지가 버튼에도 달린다', () => {
    expect(SRC).toContain('disabled={submitting || !!deadBlockLine}')
    expect(SRC).toContain('title={deadBlockLine ?? undefined}')
  })

  it('전송 직전에 한 번 더 본다 — 계좌 목록은 1~3초마다 갈린다', () => {
    expect(US_BRANCH).toContain('const deadNow = deadInstanceNotice(activeInstance)')
    expect(US_BRANCH).toContain('msg: deadInstanceBlockLine(deadNow)')
  })
})
