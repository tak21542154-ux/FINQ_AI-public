import { describe, it, expect } from 'vitest'
import {
  GLOBAL_ERROR_TITLE,
  GLOBAL_ERROR_REPORT_NOTE,
  ignoreGlobalErrorReason,
  globalErrorNotice,
  createNoticeGate,
} from './globalErrorNotice'

describe('ignoreGlobalErrorReason — 고객이 겪은 실패가 아닌 것만 거른다', () => {
  it('우리가 끊은 요청(AbortError)은 알리지 않는다', () => {
    const e = new DOMException('The operation was aborted.', 'AbortError')
    expect(ignoreGlobalErrorReason(e)).toBe('aborted')
  })

  it('이름이 없어도 런타임이 쓴 그 문장이면 끊긴 것으로 본다', () => {
    expect(ignoreGlobalErrorReason(new Error('The user aborted a request.'))).toBe('aborted')
  })

  it('★"중단"이 들어간 진짜 실패는 삼키지 않는다★', () => {
    expect(ignoreGlobalErrorReason(new Error('주문이 중단되었습니다'))).toBeNull()
    expect(ignoreGlobalErrorReason(new Error('Order aborted by the exchange'))).toBeNull()
  })

  it('ResizeObserver 통지 잡음은 알리지 않는다', () => {
    expect(ignoreGlobalErrorReason(new Error('ResizeObserver loop limit exceeded'))).toBe(
      'resize-observer-noise',
    )
  })

  it('보통 오류는 거르지 않는다', () => {
    expect(ignoreGlobalErrorReason(new TypeError('x is not a function'))).toBeNull()
    expect(ignoreGlobalErrorReason('Failed to fetch')).toBeNull()
  })
})

describe('globalErrorNotice — 고객이 읽을 말', () => {
  it('사유가 있으면 제목 뒤에 붙인다', () => {
    const n = globalErrorNotice(new TypeError('x is not a function'))
    expect(n?.text).toBe(`${GLOBAL_ERROR_TITLE} — x is not a function`)
  })

  it('내부 API 경로와 JSON 껍데기는 벗긴다(경계 화면과 같은 규칙)', () => {
    const e = new Error('/api/instances/3 → 500: {"detail":"전략 설정이 비어 있습니다"}')
    expect(globalErrorNotice(e)?.text).toBe(`${GLOBAL_ERROR_TITLE} — 전략 설정이 비어 있습니다`)
  })

  it('★사유를 모르면 지어내지 않는다★ 실패했다는 사실만 적는다', () => {
    const n = globalErrorNotice({})
    expect(n?.text).toBe(GLOBAL_ERROR_TITLE)
    expect(n?.text).not.toContain('알 수 없는')
  })

  it('★접수됐다고 하지 않는다★ 보내는 코드가 없다(§178)', () => {
    const n = globalErrorNotice(new Error('boom'))
    expect(n?.warning).toBe(GLOBAL_ERROR_REPORT_NOTE)
    expect(n?.warning).toContain('자동으로 접수되지 않습니다')
    expect(n?.warning).not.toContain('접수되었습니다')
  })

  it('★매매가 멈췄다고도 멀쩡하다고도 단정하지 않는다★', () => {
    const n = globalErrorNotice(new Error('boom'))
    const all = `${n?.text} ${n?.warning}`
    expect(all).not.toContain('안심')
    expect(all).not.toContain('매매가 중단')
  })

  it('거를 오류는 null — 화면에 아무것도 안 띄운다', () => {
    expect(globalErrorNotice(new DOMException('The operation was aborted.', 'AbortError'))).toBeNull()
  })

  it('같은 사유는 같은 열쇠를 쓴다(되풀이를 묶기 위해)', () => {
    const a = globalErrorNotice(new Error('Failed to fetch'))
    const b = globalErrorNotice(new TypeError('Failed to fetch'))
    expect(a?.key).toBe(b?.key)
  })
})

describe('createNoticeGate — 폴링이 같은 말을 몇 초마다 되풀이하지 않게', () => {
  it('같은 사유는 식는 동안 한 번만 통과한다', () => {
    const gate = createNoticeGate(60_000, 0)
    expect(gate('Failed to fetch', 0)).toBe(true)
    expect(gate('Failed to fetch', 3_000)).toBe(false)
    expect(gate('Failed to fetch', 59_999)).toBe(false)
  })

  it('★삼키는 것이 아니라 미루는 것이다★ 식으면 다시 뜬다', () => {
    const gate = createNoticeGate(60_000, 0)
    expect(gate('Failed to fetch', 0)).toBe(true)
    expect(gate('Failed to fetch', 60_000)).toBe(true)
  })

  it('서로 다른 사유도 너무 촘촘하면 미룬다', () => {
    const gate = createNoticeGate(60_000, 2_000)
    expect(gate('A', 0)).toBe(true)
    expect(gate('B', 1_000)).toBe(false)
    expect(gate('B', 2_000)).toBe(true)
  })

  it('열쇠가 쌓여도 오래된 것은 버린다(하루 종일 켜 두는 앱)', () => {
    const gate = createNoticeGate(1_000, 0)
    for (let i = 0; i < 60; i++) gate(`k${i}`, i)
    // 60개를 넣은 뒤에도 새 사유는 그대로 통과한다(터지지 않는다).
    expect(gate('새 사유', 100_000)).toBe(true)
  })
})
