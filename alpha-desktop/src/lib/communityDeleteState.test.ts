import { describe, it, expect } from 'vitest'
import { communityDeleteView, deleteReason } from './communityDeleteState'

describe('communityDeleteView — PC 커뮤니티 상세 삭제 (§178)', () => {
  it('요청이 던지면 사유를 그대로 말하고 글이 남아 있다고 못 박는다', () => {
    const v = communityDeleteView(new Error('본인 글만 삭제할 수 있습니다.'), null)
    expect(v.deleted).toBe(false)
    expect(v.failed).toBe(true)
    expect(v.kind).toBe('error')
    expect(v.text).toContain('본인 글만 삭제할 수 있습니다.')
    expect(v.text).toContain('그대로 남아 있습니다')
    expect(v.trace).toBe('삭제 실패')
  })

  it('사유가 없어도 지어내지 않는다', () => {
    expect(communityDeleteView(new Error(''), null).text).toContain('알 수 없는 오류')
    expect(communityDeleteView('타임아웃', null).text).toContain('타임아웃')
  })

  it('★2xx 인데 ok 를 못 박지 않으면 삭제됐다고 말하지 않는다★', () => {
    const v = communityDeleteView(null, {})
    expect(v.deleted).toBe(false)
    expect(v.failed).toBe(true)
    expect(v.text).toContain('확인해 주지 않았습니다')
    expect(v.trace).toBe('삭제 확인 안 됨')
  })

  it('ok:false 도, 응답이 통째로 없어도 같은 갈래다', () => {
    expect(communityDeleteView(null, { ok: false }).failed).toBe(true)
    expect(communityDeleteView(null, null).failed).toBe(true)
    expect(communityDeleteView(null, undefined).failed).toBe(true)
  })

  it("★확인 못 한 갈래에서는 '내 글' 표식을 지우지 않는다★ (지우면 삭제 버튼을 영영 잃는다)", () => {
    for (const d of [null, undefined, {}, { ok: false }] as const) {
      expect(communityDeleteView(null, d).forgetMine).toBe(false)
    }
    expect(communityDeleteView(new Error('x'), null).forgetMine).toBe(false)
  })

  it('확인 못 한 갈래에서는 모달을 닫지 않는다 — 고객이 다시 시도할 수 있어야 한다', () => {
    expect(communityDeleteView(null, { ok: false }).close).toBe(false)
    expect(communityDeleteView(new Error('x'), null).close).toBe(false)
  })

  it('서버가 삭제를 못 박으면 그때만 표식을 지우고 닫는다', () => {
    const v = communityDeleteView(null, { ok: true })
    expect(v.deleted).toBe(true)
    expect(v.failed).toBe(false)
    expect(v.forgetMine).toBe(true)
    expect(v.close).toBe(true)
    expect(v.kind).toBe('success')
    expect(v.text).toBe('글을 삭제했습니다.')
    // 모달이 곧 닫히므로 흔적을 남길 자리가 없다.
    expect(v.trace).toBeNull()
  })
})

// 조각 ㋕ᵉ⁴ — 사유가 `apiFetch` 의 `<경로> → <상태코드>: <본문>` 으로 와도 고객은 사유만 읽는다.
describe('deleteReason — 내부 API 경로·상태코드·JSON 껍데기를 고객에게 보이지 않는다', () => {
  it('경로와 JSON 을 걷어내고 서버가 준 사유만 남긴다', () => {
    const raw = '/api/community/posts/12 → 403: {"detail":"본인 글만 삭제할 수 있습니다."}'
    expect(deleteReason(new Error(raw))).toBe('본인 글만 삭제할 수 있습니다.')
    const v = communityDeleteView(new Error(raw), null)
    expect(v.text).toContain('본인 글만 삭제할 수 있습니다.')
    expect(v.text).not.toContain('/api/')
    expect(v.text).not.toContain('detail')
  })

  it('사유가 없으면 상태코드만 괄호로 남긴다 — 숫자는 지우지 않는다', () => {
    expect(deleteReason(new Error('/api/community/posts/12 → 500: '))).toBe('알 수 없는 오류 (500)')
  })

  it('그 밖의 말은 받은 그대로 싣는다(§178)', () => {
    // ★`Failed to fetch` 는 이제 사유가 있는 갈래다★ `apiErrorText` 가 「서버에 닿지 못함」을
  // 한국어 한 문장으로 바꾼다(조각 ㋕ᵍ). 「받은 그대로」의 예로는 서버가 준 말을 쓴다.
    expect(deleteReason(new Error('세션이 만료되었습니다'))).toBe('세션이 만료되었습니다')
    expect(deleteReason(new Error('Failed to fetch'))).toBe('서버에 연결하지 못했습니다 — 인터넷 연결이 끊겼거나 서버가 잠시 내려가 있습니다. 잠시 후 다시 시도해 주세요.')
    expect(deleteReason({})).toBe('알 수 없는 오류')
  })
})

// 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᶜᵈ — 「닿지 못했다/답을 못 받았다」는 «실패» 가 아니라 «모름» 이다 (2026-09-25).
describe('communityDeleteView — 서버가 받았는지 모르는 회에 「그대로 남아 있다」고 못 박지 않는다', () => {
  it('★타임아웃 회가 스스로와 부딪히지 않는다★ 「처리됐을 수도 있다」와 「그대로 남아 있다」를 같이 말하지 않는다', () => {
    // `timedFetch`(`api/backend.ts:233`)가 DELETE 에 던지는 그 문장 그대로다.
    const thrown = new Error(
      '서버가 20초 안에 응답하지 않았습니다. 요청이 처리됐을 수도 있으니 다시 시도하기 전에 결과를 먼저 확인해 주세요.',
    )
    const v = communityDeleteView(thrown, null)
    expect(v.deleted).toBe(false)
    expect(v.failed).toBe(true)
    expect(v.text).toContain('삭제됐는지 알 수 없습니다')
    expect(v.text).not.toContain('글은 그대로 남아 있습니다')
    // 던져진 문장은 그대로 싣는다 — 사유를 지어내지도, 깎지도 않는다(§178).
    expect(v.text).toContain('요청이 처리됐을 수도 있으니')
    expect(v.trace).toBe('삭제 확인 안 됨')
  })

  it('닿지 못한 회도 같은 갈래다 — 요청이 서버까지 갔는지조차 모른다', () => {
    const v = communityDeleteView(new Error('Failed to fetch'), null)
    expect(v.text).toContain('삭제됐는지 알 수 없습니다')
    expect(v.text).not.toContain('글은 그대로 남아 있습니다')
    expect(v.text).toContain('서버에 연결하지 못했습니다')
    // ★확인이 먼저다★ `NETWORK_FAIL_TEXT` 의 「잠시 후 다시 시도해 주세요」를 앞세우지 않는다.
    expect(v.text).not.toContain('잠시 후 다시 시도해 주세요')
    expect(v.text).toContain('목록을 새로고침해 확인하고')
  })

  it('★모르는 회에도 표식을 지우지 않고 모달을 닫지 않는다★', () => {
    for (const m of ['Failed to fetch', '서버가 20초 안에 응답하지 않았습니다. 요청이 처리됐을 수도 있으니 다시 시도하기 전에 결과를 먼저 확인해 주세요.']) {
      const v = communityDeleteView(new Error(m), null)
      expect(v.forgetMine).toBe(false)
      expect(v.close).toBe(false)
      expect(v.kind).toBe('error')
    }
  })

  it('★서버가 답을 준 회는 한 글자도 안 바뀐다(§178)★ 403·404 는 종전 그대로 «실패» 다', () => {
    const v403 = communityDeleteView(new Error('본인 글만 삭제할 수 있습니다.'), null)
    expect(v403.text).toBe('글을 삭제하지 못했습니다(본인 글만 삭제할 수 있습니다.) — 글은 그대로 남아 있습니다.')
    expect(v403.trace).toBe('삭제 실패')
    const v404 = communityDeleteView(new Error('/api/community/posts/12 → 404: {"detail":"글을 찾을 수 없습니다."}'), null)
    expect(v404.text).toContain('글을 삭제하지 못했습니다')
    expect(v404.trace).toBe('삭제 실패')
  })

  // ★안 못 박은 것을 적어 둔다(§178)★ 「백엔드가 **사유로** 준 『…응답하지 않았습니다』를
  // «모름» 으로 삼키지 않는가」는 여기서 시험하지 않는다 — 이 회차가 재 보니 PC
  // `isServerNoAnswerMessage` 는 `includes('응답하지 않았습니다')` 라 **삼킨다**(폰은
  // 앵커 정규식이라 안 삼킨다). 그 갈림은 이 라우트가 낼 수 있는 말이 아니라
  // (`DELETE /api/community/posts/{id}` 는 403·404 뿐) 별 항목으로 BACKLOG 에 적었다
  // (`ᵈʳᵛ-h⁴ᵐ⁶¹ᶜᵈ²` — PC `connectCheck:441` 이 거래소 사유를 버리는 자리가 근거다).
})
