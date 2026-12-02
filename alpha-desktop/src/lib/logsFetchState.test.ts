import { describe, it, expect } from 'vitest'
import { classifyLogsFailure, logsErrorDetail } from './logsFetchState'
import { NETWORK_FAIL_CAUSE, NETWORK_FAIL_RETRY_ADVICE } from './apiErrorText'

const LABEL = '접속 기록'

describe('logsErrorDetail', () => {
  it('apiFetch 형식에서 서버 detail 을 뽑는다', () => {
    const e = new Error('/api/access-logs → 403: {"detail":"권한이 없습니다"}')
    expect(logsErrorDetail(e)).toBe('권한이 없습니다')
  })

  it('JSON 이 아니면 원문을 그대로 둔다 — 지어내지 않는다', () => {
    expect(logsErrorDetail(new Error('세션이 만료되었습니다'))).toBe('세션이 만료되었습니다')
  })

  // ★서버에 닿지도 못한 갈래만 예외다★ 영어를 그대로 두면 고객이 못 읽는다(조각 ㋕ᵍ).
  it('서버에 닿지도 못했으면 한국어 한 문장으로 바꾼다', () => {
    expect(logsErrorDetail(new Error('Failed to fetch'))).toBe('서버에 연결하지 못했습니다 — 인터넷 연결이 끊겼거나 서버가 잠시 내려가 있습니다. 잠시 후 다시 시도해 주세요.')
  })

  // ㋕ᶠ¹⁶ — 예전에는 원문을 그대로 실어 고객이 내부 경로와 JSON 을 읽었다.
  it('detail 이 배열(422)이면 경로·JSON 을 버리고 상태코드만 남긴다', () => {
    const e = new Error('/api/trade-logs → 422: {"detail":[{"msg":"bad"}]}')
    expect(logsErrorDetail(e)).toBe('서버가 사유를 주지 않았습니다 (422)')
  })

  /* ★2026-09-24 · 규칙이 바뀌었다 — 종전 기대값이 곧 결함이었다★
     이 시험은 「`Bad Gateway` 를 그대로 사유로 쓴다」를 못 박고 있었다. 그 말은
     상태코드가 스스로 달고 오는 표준 영어 문구라 **502 말고는 아무것도 말하지**
     **않는데**, 고객은 한국어 로그 화면에서 영어 한 줄을 읽었다. 운영 실측
     (2026-09-24 · 로그인 500 `Internal Server Error`)에서 같은 병이 나 `apiErrorText`
     가 이 갈래를 「사유 없음」으로 바꿨다 — 잃는 것은 없고(코드는 괄호로 남는다)
     화면은 한국어가 된다. */
  it('평문 본문이 «그 상태코드의 표준 영어 문구» 뿐이면 영어를 안 싣고 코드만 남긴다', () => {
    const e = new Error('/api/trade-logs → 502: Bad Gateway')
    expect(logsErrorDetail(e)).toBe('서버가 사유를 주지 않았습니다 (502)')
  })

  it('서버가 평문으로 적어 보낸 사유는 그대로 남는다(§178)', () => {
    const e = new Error('/api/trade-logs → 502: 로그 저장소가 응답하지 않습니다')
    expect(logsErrorDetail(e)).toBe('로그 저장소가 응답하지 않습니다')
  })

  it('Error 가 아닌 것도 문자열로 받는다', () => {
    expect(logsErrorDetail('boom')).toBe('boom')
  })
})

describe('classifyLogsFailure — 실패를 빈 상태로 접지 않는다(§178)', () => {
  it('네트워크 실패는 offline 이고 "기록이 없다" 고 말하지 않는다', () => {
    const f = classifyLogsFailure(new Error('Failed to fetch'), LABEL)
    expect(f.kind).toBe('offline')
    expect(f.title).toContain('불러오지 못했습니다')
    expect(f.hint).toContain('기록이 없다는 뜻이 아닙니다')
    // 수정 전 화면이 내던 그 문장이 어느 칸에도 없어야 한다.
    expect(`${f.title} ${f.hint}`).not.toContain('기록이 없습니다')
  })

  // ★조각 ᵈʳᵛ-g⁶(2026-09-20)★ 종전 꼬리는 「인터넷 연결을 확인한 뒤 다시 시도해 주세요」
  //   였다 — 접속 기록은 **보안 화면**이라, 백엔드가 내려간 날 고객이 제 공유기를
  //   붙잡다가 「누가 내 계정에 들어왔나」를 못 보고 창을 닫는다.
  it('★닿지 못한 회에 고객 탓으로 단정하지 않는다★', () => {
    const f = classifyLogsFailure(new Error('Failed to fetch'), LABEL)
    expect(f.hint).not.toContain('인터넷 연결을 확인')
    // 제품이 이미 쓰는 한 벌을 가리킨다 — 새 어휘가 아니다.
    expect(f.hint).toContain(NETWORK_FAIL_CAUSE)
    expect(f.hint).toContain(NETWORK_FAIL_RETRY_ADVICE)
    // 앞 두 문장은 한 글자도 안 바뀐다.
    expect(f.hint.startsWith('서버에 연결하지 못했습니다. 기록이 없다는 뜻이 아닙니다.')).toBe(true)
  })

  it.each([
    'Failed to fetch',
    'NetworkError when attempting to fetch resource.',
    'Load failed',
    'net::ERR_CONNECTION_REFUSED',
    'connect ECONNREFUSED 127.0.0.1:8000',
    'getaddrinfo ENOTFOUND api.example.com',
    'The user aborted a request.',
  ])('런타임별 연결 실패 문구를 offline 으로 본다: %s', (msg) => {
    expect(classifyLogsFailure(new Error(msg), LABEL).kind).toBe('offline')
  })

  it('404 는 unavailable — "없다" 가 아니라 "조회할 수 없다" 로 말한다', () => {
    const f = classifyLogsFailure(
      new Error('/api/access-logs → 404: {"detail":"Not Found"}'),
      LABEL,
    )
    expect(f.kind).toBe('unavailable')
    expect(f.title).toContain('조회할 수 없습니다')
    expect(f.hint).toContain('기록이 없다는 뜻이 아닙니다')
    expect(f.detail).toBe('Not Found')
  })

  it('401/403/500 은 error 이고 서버 사유를 그대로 싣는다', () => {
    const f = classifyLogsFailure(
      new Error('/api/trade-logs → 500: {"detail":"내부 오류"}'),
      '매매 로그',
    )
    expect(f.kind).toBe('error')
    expect(f.detail).toBe('내부 오류')
    expect(f.title).toBe('매매 로그를 불러오지 못했습니다')
  })

  it('★어떤 입력에도 실패를 없애지 않는다★ — 빈 상태로 접히는 갈래가 없다', () => {
    const inputs: unknown[] = [
      new Error('Failed to fetch'),
      new Error('/api/access-logs → 404: {}'),
      new Error('/api/access-logs → 401: {"detail":"만료"}'),
      'weird',
      undefined,
      null,
    ]
    for (const e of inputs) {
      const f = classifyLogsFailure(e, LABEL)
      expect(['offline', 'unavailable', 'error']).toContain(f.kind)
      expect(f.title.length).toBeGreaterThan(0)
      expect(f.hint).toContain('기록이 없다는 뜻이 아닙니다')
    }
  })

  it('연결 실패가 404 문자열보다 먼저다 — 404 를 담은 오프라인 메시지도 offline', () => {
    // 프록시가 끊길 때 나오는 혼합 문구. 서버에 못 닿은 것이 더 중요한 사실이다.
    const f = classifyLogsFailure(new Error('Failed to fetch /api/access-logs?days=404'), LABEL)
    expect(f.kind).toBe('offline')
  })

  it("조사를 받침에 맞춰 고른다 — 「로그을」 같은 비문이 나오지 않는다", () => {
    expect(classifyLogsFailure(new Error('x'), '매매 로그').title).toContain('로그를')
    expect(classifyLogsFailure(new Error('x'), '접속 기록').title).toContain('기록을')
    // 한글이 아니면 '를' 로 둔다(깔끔하게 틀리는 쪽).
    expect(classifyLogsFailure(new Error('x'), 'API').title).toContain('API를')
  })

  it('라벨이 문구에 그대로 들어간다(탭마다 다른 말을 낸다)', () => {
    expect(classifyLogsFailure(new Error('x'), '매매 로그').title).toContain('매매 로그')
    expect(classifyLogsFailure(new Error('x'), '접속 기록').title).toContain('접속 기록')
  })
})
