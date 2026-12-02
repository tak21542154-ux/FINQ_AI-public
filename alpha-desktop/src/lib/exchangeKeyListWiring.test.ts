// @vitest-environment node
// ↑ 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다
//   (`boardWaitNoteWiring.test.ts` 와 같은 이유).
/**
 * 「코인 거래소 연결」 모달이 **조회 실패 사유를 목록 블록에 넘기는가**
 * (2026-09-20, 조각 ᵈʳᵛ-g³)
 *
 * ★왜 소스로 재는가★ 이 저장소에는 `@testing-library/react` 가 없어 모달을 띄울 수
 * 없다. 문장 자체는 순수 함수(`exchangeKeyListView`)가 못박고 있지만, **화면이 사유를
 * 안 넘기면** 고객이 읽는 것은 종전 그대로다 — 타입도 린트도 빨개지지 않는다
 * (`catch {}` 로 예외를 버리는 것이 바로 그 꼴이었다). 그래서 배선을 직접 대조한다.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect } from 'vitest'

const modal = readFileSync(
  resolve(__dirname, '..', 'components', 'modals', 'CryptoExchangeModal.tsx'),
  'utf-8',
)

describe('CryptoExchangeModal 배선 — 목록 조회 실패 사유', () => {
  it('예외를 통째로 버리지 않는다', () => {
    // 종전: `} catch {` — 인자조차 안 받아 사유가 갈 곳이 없었다.
    // ★줄바꿈으로 못박지 않는다★ 이 저장소는 CRLF 라 줄바꿈 대조가 늘 참이 된다.
    expect(modal).toContain('setListErr(apiErrorText(e, NETWORK_FAIL_RETRY_ADVICE))')
  })

  it('그 사유를 목록 블록에 넘긴다', () => {
    expect(modal).toContain('reason: listErr')
  })

  it('성공한 회에는 사유를 지운다 — 낡은 실패가 남아 있지 않게', () => {
    expect(modal).toContain('setListErr(null)')
  })

  it('문장을 화면에서 짓지 않는다 — 어휘는 `apiErrorText` 한 벌이다', () => {
    expect(modal).not.toContain('네트워크 상태를 확인')
  })
})

/**
 * ★조각 ᵈʳᵛ-ᵉˣᵏʸᵘⁿʳᵈ★ **못 읽는 키 한 줄이 행에 실제로 그려지는가**
 *
 * 판정과 문장은 위 `exchangeKeyList.test.ts` 가 못박았다. 그런데 모달이
 * `exchangeKeyUnreadableText` 를 **안 부르면** 고객 화면은 종전 그대로고 타입도
 * 린트도 빨개지지 않는다 — 이 파일이 있는 이유 그대로다.
 */
describe('CryptoExchangeModal 배선 — 서버가 못 읽는 키', () => {
  it('판정을 행마다 뽑는다', () => {
    expect(modal).toContain('exchangeKeyUnreadableText(r)')
  })

  it('그 한 줄을 실제로 그린다', () => {
    expect(modal).toContain('{unreadable && (')
    expect(modal).toContain('⚠ {unreadable}')
  })

  it('잘라내지 않는다 — 문장 끝의 «삭제하고 다시 등록» 이 고객이 할 일이다', () => {
    // ★자리를 먼저 센다★ 블록이 없어도 `slice(-1,-1)` 은 빈 문자열이라
    //   `not.toContain` 이 **그냥 초록**이 된다 — 배선이 빠진 회를 못 잡는다.
    const open = modal.indexOf('{unreadable && (')
    const mark = modal.indexOf('⚠ {unreadable}')
    expect(open).toBeGreaterThan(-1)
    expect(mark).toBeGreaterThan(open)
    expect(modal.slice(open, mark)).not.toContain('truncate')
  })

  it('사유 문장을 화면에서 짓지 않는다 — 어휘는 서버·lib 한 벌이다', () => {
    expect(modal).not.toContain('읽지 못했습니다')
    expect(modal).not.toContain('다시 등록해 주세요.</')
  })
})
