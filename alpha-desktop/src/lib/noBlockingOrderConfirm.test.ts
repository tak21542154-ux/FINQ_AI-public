// @vitest-environment node
// ↑ 이 시험은 소스 글자와 순수 함수만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
/**
 * 미체결 주문 표(`PortfolioPanel`)에는 네이티브 `confirm` 이 남아 있으면 안 된다.
 *
 * ★왜 이 화면만 특별한가 — 추측이 아니라 이 코드가 하는 일 때문이다★
 * 이 표는 1초 폴링으로 실계좌 미체결 주문을 계속 다시 읽고(`orders` 스토어),
 * [정정]·[취소] 가 **그 순간의 잔량**을 실계좌로 보낸다. 네이티브 `confirm` 은
 * 렌더러 스레드를 막으므로 창이 떠 있는 동안 폴링이 멈춘다 — 고객이 「보낼까
 * 말까」 머뭇거린 시간만큼 손에 든 수량이 낡고, [확인] 뒤에는 다시 잴 기회조차
 * 없이 그 언 수량이 나갔다. 장중에 일부가 체결되면 **틀린 수량의 정정·취소**가
 * 실계좌로 나간다(조각 ⓡ-1ᵃ′ᶜ 가 [취소] 에서, ⓡ-1ᵃ′ᶜ² 가 [정정] 에서 고친 그것).
 *
 * ★이 테스트가 필요한 이유★ 다시 `confirm(...)` 한 줄을 넣어도 vitest 는
 * 통과한다 — happy-dom 의 confirm 은 아무것도 막지 않기 때문이다. 막히는 것은
 * 고객의 Electron 화면뿐이고, 그 결과는 실계좌 주문이다. 환경 차이를 테스트가
 * 못 잡으니 소스에 그 호출이 있는지를 직접 센다.
 *
 * ★다른 화면은 대상이 아니다★ 이 규칙은 「값이 초 단위로 낡는 실계좌 주문 표」에
 * 걸린 것이지 confirm 일반을 금지하는 것이 아니다. 다른 화면(커뮤니티 삭제,
 * 모의계좌 초기화 등)은 창이 떠 있는 동안 값이 낡지 않는다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'

const TARGET = join(__dirname, '..', 'components', 'trading', 'PortfolioPanel.tsx')

describe('미체결 주문 표에 렌더러를 막는 confirm 이 없다', () => {
  const text = readFileSync(TARGET, 'utf-8')

  it('파일을 실제로 읽었다(빈 문자열을 통과로 읽지 않는다)', () => {
    expect(text.length).toBeGreaterThan(1000)
    // 이 파일이 여전히 그 두 버튼을 가진 화면인지 함께 확인한다 — 화면이 다른
    // 파일로 옮겨 갔는데 이 테스트만 통과하는 일을 막는다.
    expect(text).toContain('submitModify')
    expect(text).toContain('submitCancel')
  })

  it('confirm(...) 호출이 0건이다', () => {
    const hits: string[] = []
    // ★CRLF 를 먼저 떼고 센다★ 이 저장소 파일은 `\r\n` 이고, JS 정규식의 `.` 은
    //  `\r` 을 안 먹는다 — 그대로 두면 `^\s*//.*$` 가 주석 한 줄을 못 지워
    //  주석에 적어 둔 설명이 전부 위반으로 잡힌다(실제로 그렇게 한 번 틀렸다).
    text.split(/\r?\n/).forEach((line, i) => {
      // 주석에 적어 둔 설명까지 잡으면 이 결함을 기록해 둘 수가 없다.
      const code = line.replace(/^\s*(\/\/|\*|\/\*).*$/, '')
      if (/(?:^|[^.\w])(?:window\s*\.\s*|globalThis\s*\.\s*|self\s*\.\s*)?confirm\s*\(/.test(code)) {
        hits.push(`${i + 1}: ${line.trim()}`)
      }
    })
    expect(hits).toEqual([])
  })

  it('정정·취소 둘 다 앱이 그리는 확인 화면을 거친다', () => {
    // 확인 단계를 들고 있는 상태가 실제로 있는지(=문구를 그릴 자리가 있는지).
    expect(text).toContain('setModifyConfirm')
    expect(text).toContain('setCancelTarget')
    // 그 확인 화면이 만들어 주는 문구를 쓰는지 — 새 문구를 지어내지 않는다.
    expect(text).toContain('pendingModifyConfirmText')
    expect(text).toContain('pendingCancelConfirmText')
  })
})
