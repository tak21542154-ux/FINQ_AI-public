import { describe, it, expect } from 'vitest'
import {
  communityBlockView,
  communityUnblockView,
  communityBlockCountView,
  communityBlockCountRefresh,
  communityBlockCountFailNotice,
  BLOCK_COUNT_FAIL_CHIP,
  BLOCK_COUNT_FAIL_RETRY,
  communityClearBlocksView,
  blockReason,
} from './communityBlockState'

describe('communityBlockView — PC 커뮤니티 상세 작성자 차단 (§178)', () => {
  it('요청이 던지면 백엔드가 준 사유를 그대로 말하고 차단됐다고 하지 않는다', () => {
    const v = communityBlockView(new Error('자기 자신은 차단할 수 없습니다.'), null)
    expect(v.blocked).toBe(false)
    expect(v.failed).toBe(true)
    expect(v.close).toBe(false)
    expect(v.kind).toBe('error')
    expect(v.text).toContain('자기 자신은 차단할 수 없습니다.')
    expect(v.trace).toBe('차단 실패')
  })

  it('AI 글·없는 글의 사유도 지어내지 않고 그대로 싣는다', () => {
    expect(communityBlockView(new Error('AI 게시물은 작성자 차단 대상이 아닙니다.'), null).text)
      .toContain('AI 게시물은 작성자 차단 대상이 아닙니다.')
    expect(communityBlockView(new Error('글을 찾을 수 없습니다.'), null).text)
      .toContain('글을 찾을 수 없습니다.')
  })

  it('사유가 비어 있으면 지어내지 않는다', () => {
    expect(communityBlockView(new Error(''), null).text).toContain('알 수 없는 오류')
    expect(communityBlockView('타임아웃', null).text).toContain('타임아웃')
  })

  it('★2xx 인데 blocked 를 못 박지 않으면 차단됐다고 말하지 않는다★', () => {
    for (const data of [null, undefined, {}, { blocked: false }, { blocked: 'true' } as never]) {
      const v = communityBlockView(null, data as never)
      expect(v.blocked).toBe(false)
      expect(v.failed).toBe(true)
      expect(v.close).toBe(false)
      expect(v.trace).toBe('차단 확인 안 됨')
    }
  })

  it('확인 안 된 갈래는 모달을 닫지 않는다 — 다시 시도할 자리가 남아야 한다', () => {
    expect(communityBlockView(null, { blocked: false }).close).toBe(false)
    expect(communityBlockView(new Error('x'), null).close).toBe(false)
  })

  it('서버가 blocked=true 를 못 박으면 그때만 차단됐다고 말하고 닫는다', () => {
    const v = communityBlockView(null, { blocked: true })
    expect(v.blocked).toBe(true)
    expect(v.failed).toBe(false)
    expect(v.close).toBe(true)
    expect(v.kind).toBe('success')
    expect(v.text).toContain('차단했습니다')
    // 성공은 모달이 닫히므로 버튼 옆에 남길 흔적이 없다.
    expect(v.trace).toBeNull()
  })
})

describe('communityUnblockView — 방금 차단한 작성자 되돌리기 (조각 ㉝′)', () => {
  it('서버가 blocked=false 를 못 박으면 그때만 해제됐다고 말한다', () => {
    const v = communityUnblockView(null, { blocked: false })
    expect(v.unblocked).toBe(true)
    expect(v.failed).toBe(false)
    expect(v.kind).toBe('success')
    expect(v.text).toContain('해제했습니다')
  })

  it('요청이 던지면 사유를 그대로 싣고 해제됐다고 하지 않는다', () => {
    const v = communityUnblockView(new Error('글을 찾을 수 없습니다.'), null)
    expect(v.unblocked).toBe(false)
    expect(v.failed).toBe(true)
    expect(v.kind).toBe('error')
    expect(v.text).toContain('글을 찾을 수 없습니다.')
  })

  it('2xx 라도 blocked=false 를 못 박지 않으면 해제됐다고 하지 않는다 (§178)', () => {
    for (const data of [null, undefined, {}, { blocked: true }] as const) {
      const v = communityUnblockView(null, data)
      expect(v.unblocked).toBe(false)
      expect(v.failed).toBe(true)
      expect(v.text).toContain('다시 시도')
    }
  })
})

describe('communityBlockCountView — 내 차단 수 (개수만 준다)', () => {
  it('서버가 준 숫자를 읽으면 그 수를 낸다', () => {
    const v = communityBlockCountView(null, { count: 3 })
    expect(v.known).toBe(true)
    expect(v.count).toBe(3)
    expect(v.label).toBe('차단 3명')
  })

  it('0명이면 자리를 내지 않는다', () => {
    const v = communityBlockCountView(null, { count: 0 })
    expect(v.known).toBe(true)
    expect(v.count).toBe(0)
    expect(v.label).toBeNull()
  })

  it('못 읽었으면 숫자를 지어내지 않는다 — 자리 자체가 안 난다 (§178)', () => {
    for (const [err, data] of [
      [new Error('네트워크 오류'), null],
      [null, null],
      [null, {}],
      [null, { count: '3' }],
      [null, { count: Number.NaN }],
      [null, { count: -1 }],
    ] as Array<[unknown, unknown]>) {
      const v = communityBlockCountView(err, data as { count?: unknown } | null)
      expect(v.known).toBe(false)
      expect(v.label).toBeNull()
    }
  })

  it('실패 사유가 있으면 툴팁에 그대로 담는다', () => {
    expect(communityBlockCountView(new Error('네트워크 오류'), null).title).toContain('네트워크 오류')
  })
})

describe('communityBlockCountRefresh — 조용한 갱신 (조각 ㉝⁶)', () => {
  const known3 = communityBlockCountView(null, { count: 3 })
  const known0 = communityBlockCountView(null, { count: 0 })
  const miss = communityBlockCountView(new Error('네트워크 오류'), null)

  it('새로 읽었으면 그대로 쓴다 — 다른 기기에서 푼 것이 반영된다', () => {
    const v = communityBlockCountRefresh(known3, communityBlockCountView(null, { count: 1 }))
    expect(v.known).toBe(true)
    expect(v.label).toBe('차단 1명')
    expect(v.stale).toBeFalsy()
  })

  it('폰에서 모두 해제해 0명이 되면 칩이 사라진다 (0 도 사실이다)', () => {
    const v = communityBlockCountRefresh(known3, known0)
    expect(v.known).toBe(true)
    expect(v.label).toBeNull()
  })

  it('갱신에 실패해도 이미 읽어 둔 숫자를 빼앗지 않는다', () => {
    const v = communityBlockCountRefresh(known3, miss)
    expect(v.count).toBe(3)
    expect(v.label).toBe('차단 3명')
  })

  it('남긴 값은 새로 읽은 값인 척하지 않는다 — stale 표시와 사유를 함께 낸다 (§178)', () => {
    const v = communityBlockCountRefresh(known3, miss)
    expect(v.known).toBe(false)
    expect(v.stale).toBe(true)
    expect(v.title).toContain('네트워크 오류')
    expect(v.title).toContain('마지막으로 읽은 값')
  })

  it('앞서도 못 읽었으면(=낼 자리가 없었으면) 새 실패를 그대로 쓴다', () => {
    for (const prev of [null, undefined, miss, known0]) {
      const v = communityBlockCountRefresh(prev, miss)
      expect(v.label).toBeNull()
      expect(v.stale).toBeFalsy()
    }
  })
})

describe('communityBlockCountFailNotice — 못 읽은 회에 말하는 자리 (조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵇˡ)', () => {
  const miss = communityBlockCountView(new Error('네트워크 오류'), null)

  it('아직 안 읽었거나 비로그인이면 자리를 내지 않는다 — 묻는 중을 실패라 하지 않는다', () => {
    expect(communityBlockCountFailNotice(null)).toBeNull()
    expect(communityBlockCountFailNotice(undefined)).toBeNull()
  })

  it('읽었으면 자리를 내지 않는다 — 0명이어도 낼 것이 없다', () => {
    expect(communityBlockCountFailNotice(communityBlockCountView(null, { count: 3 }))).toBeNull()
    expect(communityBlockCountFailNotice(communityBlockCountView(null, { count: 0 }))).toBeNull()
  })

  it('못 읽은 회에는 사유와 [다시 읽기] 를 낸다 — 종전에는 이 자리가 0곳이었다', () => {
    const n = communityBlockCountFailNotice(miss)
    expect(n).not.toBeNull()
    expect(n!.chip).toBe(BLOCK_COUNT_FAIL_CHIP)
    expect(n!.retry).toBe(BLOCK_COUNT_FAIL_RETRY)
    // 사유는 `communityBlockCountView` 가 만든 것 그대로다 — 새 어휘가 없다.
    expect(n!.title).toContain(miss.title)
    expect(n!.title).toContain('네트워크 오류')
  })

  it('되돌릴 손잡이가 왜 안 보이는지까지 말한다 — 「모두 해제」 를 찾던 고객에게', () => {
    const n = communityBlockCountFailNotice(miss)
    expect(n!.title).toContain('모두 해제')
    expect(n!.title).toContain('지금 몇 명을 차단 중인지 알 수 없습니다')
  })

  it('응답을 이해할 수 없는 회도 같은 자리를 낸다', () => {
    const n = communityBlockCountFailNotice(communityBlockCountView(null, { count: 'x' } as never))
    expect(n).not.toBeNull()
    expect(n!.title).toContain('응답을 이해할 수 없습니다')
  })

  it('stale(마지막으로 읽은 값을 들고 있는 회)에는 내지 않는다 — 그 칩이 이미 사유를 말한다', () => {
    const stale = communityBlockCountRefresh(communityBlockCountView(null, { count: 3 }), miss)
    expect(stale.stale).toBe(true)
    expect(communityBlockCountFailNotice(stale)).toBeNull()
  })
})

describe('communityClearBlocksView — 차단 전부 해제 (조각 ㉝⁵)', () => {
  it('요청이 던지면 사유를 담고 차단이 남아 있다고 말한다', () => {
    const v = communityClearBlocksView(new Error('네트워크 오류'), null)
    expect(v.cleared).toBe(false)
    expect(v.failed).toBe(true)
    expect(v.kind).toBe('error')
    expect(v.text).toContain('네트워크 오류')
    expect(v.text).toContain('그대로 남아')
  })

  it('서버가 남은 개수를 안 주면 해제됐다고 말하지 않는다 (2xx 라도)', () => {
    for (const bad of [null, undefined, {}, { count: '0' }, { count: Number.NaN }, { count: -1 }]) {
      const v = communityClearBlocksView(null, bad as never)
      expect(v.cleared).toBe(false)
      expect(v.failed).toBe(true)
      expect(v.text).toContain('확인하지 못했습니다')
    }
  })

  it('남은 차단이 있으면 일부만 풀렸다는 사실을 그대로 밝힌다', () => {
    const v = communityClearBlocksView(null, { removed: 2, count: 1 })
    expect(v.cleared).toBe(false)
    expect(v.failed).toBe(true)
    expect(v.text).toContain('1명')
  })

  it('서버가 count 0 을 못 박아야만 모두 해제라고 말한다', () => {
    const v = communityClearBlocksView(null, { removed: 3, count: 0 })
    expect(v.cleared).toBe(true)
    expect(v.failed).toBe(false)
    expect(v.kind).toBe('success')
    expect(v.text).toContain('3명')
    expect(v.text).toContain('목록에 다시 나옵니다')
  })

  it('풀 것이 없었으면 해제했다고 부풀리지 않는다', () => {
    const v = communityClearBlocksView(null, { removed: 0, count: 0 })
    expect(v.cleared).toBe(true)
    expect(v.text).toBe('해제할 차단이 없었습니다.')
  })
})

// 조각 ㋕ᵉ⁴ — 사유가 `apiFetch` 의 `<경로> → <상태코드>: <본문>` 으로 와도 고객은 사유만 읽는다.
describe('blockReason — 내부 API 경로·상태코드·JSON 껍데기를 고객에게 보이지 않는다', () => {
  it('경로와 JSON 을 걷어내고 서버가 준 사유만 남긴다', () => {
    const raw = '/api/community/posts/12/block-author → 400: {"detail":"AI 글은 차단할 수 없습니다."}'
    expect(blockReason(new Error(raw))).toBe('AI 글은 차단할 수 없습니다.')
    const v = communityBlockView(new Error(raw), null)
    expect(v.text).toContain('AI 글은 차단할 수 없습니다.')
    expect(v.text).not.toContain('/api/')
    expect(v.text).not.toContain('detail')
  })

  it('사유가 없으면 상태코드만 괄호로 남긴다 — 숫자는 지우지 않는다', () => {
    expect(blockReason(new Error('/api/community/posts/12/block-author → 500: '))).toBe('알 수 없는 오류 (500)')
  })

  it('그 밖의 말은 받은 그대로 싣는다(§178)', () => {
    // ★`Failed to fetch` 는 이제 사유가 있는 갈래다★ `apiErrorText` 가 「서버에 닿지 못함」을
  // 한국어 한 문장으로 바꾼다(조각 ㋕ᵍ). 「받은 그대로」의 예로는 서버가 준 말을 쓴다.
    expect(blockReason(new Error('세션이 만료되었습니다'))).toBe('세션이 만료되었습니다')
    expect(blockReason(new Error('Failed to fetch'))).toBe('서버에 연결하지 못했습니다 — 인터넷 연결이 끊겼거나 서버가 잠시 내려가 있습니다. 잠시 후 다시 시도해 주세요.')
    expect(blockReason({})).toBe('알 수 없는 오류')
  })
})
