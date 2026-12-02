import { describe, it, expect } from 'vitest'
import { communityReportView, reportReason } from './communityReportState'

describe('communityReportView — PC 커뮤니티 신고 결과(§178)', () => {
  it('요청이 던지면 접수됐다고 말하지 않는다 — 사유를 그대로 옮긴다', () => {
    const v = communityReportView(new Error('네트워크 연결 실패'), null)
    expect(v.accepted).toBe(false)
    expect(v.failed).toBe(true)
    expect(v.kind).toBe('error')
    expect(v.text).toContain('네트워크 연결 실패')
    expect(v.text).toContain('접수되지 않았습니다')
    expect(v.reports).toBeNull()
  })

  it('★2xx 를 받아도 서버가 ok 를 못 박지 않으면 접수됐다고 하지 않는다★', () => {
    const v = communityReportView(null, { hidden: false, reports: 3 })
    expect(v.accepted).toBe(false)
    expect(v.failed).toBe(true)
    expect(v.text).toContain('확인해 주지 않았습니다')
    // 접수가 확인되지 않았으면 서버가 준 숫자도 쓰지 않는다(무엇을 센 것인지 모른다).
    expect(v.reports).toBeNull()
  })

  it('응답이 아예 없어도 접수됐다고 하지 않는다', () => {
    expect(communityReportView(null, null).accepted).toBe(false)
    expect(communityReportView(null, undefined).failed).toBe(true)
  })

  it('접수되면 서버가 준 누적 신고 수를 그대로 말한다', () => {
    const v = communityReportView(null, { ok: true, hidden: false, reports: 3 })
    expect(v.accepted).toBe(true)
    expect(v.failed).toBe(false)
    expect(v.kind).toBe('success')
    expect(v.reports).toBe(3)
    expect(v.text).toContain('누적 신고는 3건')
    // 같은 사람이 다시 눌러도 수가 늘지 않는다는 것을 화면이 말한다(백엔드는 user_id 집합).
    expect(v.text).toContain('다시 신고해도')
    expect(v.trace).toBe('신고함 · 누적 3건')
  })

  it('★숫자가 없으면 지어내지 않는다★ null 을 1 로 메우지 않는다', () => {
    const v = communityReportView(null, { ok: true, hidden: false })
    expect(v.accepted).toBe(true)
    expect(v.reports).toBeNull()
    expect(v.text).toContain('신고가 접수됐습니다.')
    expect(v.text).not.toMatch(/\d+건/)
    expect(v.trace).toBe('신고함')
  })

  it('숫자가 숫자가 아니면 모르는 것으로 본다', () => {
    const v = communityReportView(null, { ok: true, reports: Number.NaN })
    expect(v.reports).toBeNull()
  })

  it('자동 숨김은 접수와 다른 말을 한다', () => {
    const v = communityReportView(null, { ok: true, hidden: true, reports: 5 })
    expect(v.accepted).toBe(true)
    expect(v.hidden).toBe(true)
    expect(v.kind).toBe('info')
    expect(v.text).toContain('누적 신고 5건')
    expect(v.text).toContain('숨김')
    expect(v.trace).toContain('숨김 처리됨')
  })

  it('사유는 문자열·Error 를 그대로 쓰고, 없으면 지어내지 않는다', () => {
    expect(reportReason('401 Unauthorized')).toBe('401 Unauthorized')
    expect(reportReason(new Error('timeout'))).toBe('timeout')
    expect(reportReason({})).toBe('알 수 없는 오류')
    expect(reportReason(new Error(''))).toBe('알 수 없는 오류')
  })
})

// 조각 ㋕ᵉ⁴ — 사유가 `apiFetch` 의 `<경로> → <상태코드>: <본문>` 으로 와도 고객은 사유만 읽는다.
describe('reportReason — 내부 API 경로·상태코드·JSON 껍데기를 고객에게 보이지 않는다', () => {
  it('경로와 JSON 을 걷어내고 서버가 준 사유만 남긴다', () => {
    const raw = '/api/community/posts/12/report → 400: {"detail":"이미 신고한 글입니다."}'
    expect(reportReason(new Error(raw))).toBe('이미 신고한 글입니다.')
    const v = communityReportView(new Error(raw), null)
    expect(v.text).toContain('이미 신고한 글입니다.')
    expect(v.text).not.toContain('/api/')
    expect(v.text).not.toContain('detail')
  })

  it('사유가 없으면 상태코드만 괄호로 남긴다 — 숫자는 지우지 않는다', () => {
    expect(reportReason(new Error('/api/community/posts/12/report → 500: '))).toBe('알 수 없는 오류 (500)')
  })
})
