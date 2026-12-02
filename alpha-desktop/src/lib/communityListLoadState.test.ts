import { describe, it, expect } from 'vitest'
import { communityListLoadView, listLoadReason, refreshFailedNote } from './communityListLoadState'

describe('communityListLoadView', () => {
  it('첫 조회가 도는 동안은 loading — 스켈레톤 자리', () => {
    expect(communityListLoadView(false, null, true)).toEqual({ kind: 'loading' })
  })

  it('★한 번도 못 받았으면 unreachable — 「아직 글이 없습니다」라고 말하지 않는다★', () => {
    const v = communityListLoadView(false, new Error('Failed to fetch'), false)
    expect(v.kind).toBe('unreachable')
    if (v.kind === 'unreachable') {
      // 글이 없다고 단정하는 어휘가 들어가면 안 된다(§178).
      expect(v.note).not.toMatch(/글이 없|첫 글/)
      // 사유는 영어가 아니라 한국어 한 문장이다(조각 ㋕ᵍ).
      expect(v.reason).toBe('서버에 연결하지 못했습니다 — 인터넷 연결이 끊겼거나 서버가 잠시 내려가 있습니다. 잠시 후 다시 시도해 주세요.')
    }
  })

  it('★[다시 시도] 로 재조회가 도는 동안에도 사유는 그대로 있다★', () => {
    // pending 이 켜졌다고 loading 으로 되돌아가면 사유가 사라졌다 나타난다.
    expect(communityListLoadView(false, new Error('500'), true).kind).toBe('unreachable')
  })

  it('★받아 둔 목록이 있으면 조용한 갱신 실패로 화면을 비우지 않는다 — stale★', () => {
    const v = communityListLoadView(true, new Error('502 Bad Gateway'), false)
    expect(v.kind).toBe('stale')
    if (v.kind === 'stale') {
      expect(v.note).toContain('마지막으로 받은')
      expect(v.reason).toBe('502 Bad Gateway')
    }
  })

  it('갱신이 도는 중에도 이미 받아 둔 목록은 ok 로 그린다', () => {
    expect(communityListLoadView(true, null, true)).toEqual({ kind: 'ok' })
  })

  it('받았고 마지막 조회도 성공했으면 ok — 0건이라는 말은 화면이 한다', () => {
    expect(communityListLoadView(true, null, false)).toEqual({ kind: 'ok' })
  })

  it('조회가 끝났는데 실패도 아니고 받은 적도 없으면 없는 장애를 말하지 않는다', () => {
    expect(communityListLoadView(false, null, false)).toEqual({ kind: 'ok' })
  })

  it('사유는 지어내지 않는다 — 메시지가 없으면 알 수 없는 오류', () => {
    expect(listLoadReason(new Error('타임아웃'))).toBe('타임아웃')
    expect(listLoadReason('네트워크 끊김')).toBe('네트워크 끊김')
    expect(listLoadReason(new Error(''))).toBe('알 수 없는 오류')
    expect(listLoadReason(undefined)).toBe('알 수 없는 오류')
  })

  it('「갱신 실패」 표식은 stale 일 때만 붙는다', () => {
    expect(refreshFailedNote(communityListLoadView(true, new Error('x'), false))).toBe('갱신 실패')
    expect(refreshFailedNote(communityListLoadView(true, null, false))).toBeNull()
    expect(refreshFailedNote(communityListLoadView(false, new Error('x'), false))).toBeNull()
  })
})

// 조각 ㋕ᵉ⁴ — 사유가 `apiFetch` 의 `<경로> → <상태코드>: <본문>` 으로 와도 고객은 사유만 읽는다.
describe('listLoadReason — 내부 API 경로·상태코드·JSON 껍데기를 고객에게 보이지 않는다', () => {
  it('경로와 JSON 을 걷어내고 서버가 준 사유만 남긴다', () => {
    const raw = '/api/community/posts → 503: {"detail":"서비스 점검 중입니다."}'
    expect(listLoadReason(new Error(raw))).toBe('서비스 점검 중입니다.')
    const v = communityListLoadView(false, new Error(raw), false)
    expect(v).toMatchObject({ kind: 'unreachable', reason: '서비스 점검 중입니다.' })
    expect(JSON.stringify(v)).not.toContain('/api/')
  })

  it('사유가 없으면 상태코드만 괄호로 남긴다 — 숫자는 지우지 않는다', () => {
    expect(listLoadReason(new Error('/api/community/posts → 500: '))).toBe('알 수 없는 오류 (500)')
  })

  it('그 밖의 말은 받은 그대로 싣는다(§178)', () => {
    // ★`Failed to fetch` 는 이제 사유가 있는 갈래다★ `apiErrorText` 가 「서버에 닿지 못함」을
  // 한국어 한 문장으로 바꾼다(조각 ㋕ᵍ). 「받은 그대로」의 예로는 서버가 준 말을 쓴다.
    expect(listLoadReason(new Error('세션이 만료되었습니다'))).toBe('세션이 만료되었습니다')
    expect(listLoadReason(new Error('Failed to fetch'))).toBe('서버에 연결하지 못했습니다 — 인터넷 연결이 끊겼거나 서버가 잠시 내려가 있습니다. 잠시 후 다시 시도해 주세요.')
    expect(listLoadReason({})).toBe('알 수 없는 오류')
  })
})
