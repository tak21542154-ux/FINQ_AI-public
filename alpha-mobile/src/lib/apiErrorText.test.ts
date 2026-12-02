import { describe, expect, it } from 'vitest'
import { apiErrorText, isNetworkFailMessage, NETWORK_FAIL_TEXT } from './apiErrorText'

const FALLBACK = '주문을 넣지 못했습니다.'

describe('apiErrorText', () => {
  it('서버가 준 사유만 싣는다 — 접두사·상태코드는 버린다', () => {
    const e = new Error('API Error: 400 — 주문 수량은 1주 이상이어야 합니다.')
    expect(apiErrorText(e, FALLBACK)).toBe('주문 수량은 1주 이상이어야 합니다.')
  })

  it('사유가 여러 줄이어도 통째로 남긴다', () => {
    const e = new Error('API Error: 400 — 첫 줄\n둘째 줄')
    expect(apiErrorText(e, FALLBACK)).toBe('첫 줄\n둘째 줄')
  })

  it('사유 없이 상태코드만 오면 화면의 문장 + 코드', () => {
    expect(apiErrorText(new Error('API Error: 503'), FALLBACK)).toBe(`${FALLBACK} (503)`)
  })

  it('`API Error:` 가 아닌 말은 그대로 싣는다 (§178 — 지어내지 않는다)', () => {
    expect(apiErrorText(new Error('인증 만료'), FALLBACK)).toBe('인증 만료')
  })

  it('메시지가 없거나 `[object Object]` 면 화면의 문장만', () => {
    expect(apiErrorText({ status: 500 }, FALLBACK)).toBe(FALLBACK)
    expect(apiErrorText(new Error(''), FALLBACK)).toBe(FALLBACK)
    expect(apiErrorText(null, FALLBACK)).toBe(FALLBACK)
    expect(apiErrorText(undefined, FALLBACK)).toBe(FALLBACK)
  })

  it('★client.ts 의 형식을 바꾸지 않는다★ 분기하는 화면이 보는 원문은 그대로다', () => {
    // login.tsx·signup.tsx·condition-search.tsx 는 `API Error: 400` 으로 분기한다.
    // 이 함수는 표시 직전에만 쓰이므로 원문 문자열은 손대지 않는다.
    const raw = 'API Error: 400 — 이메일 또는 비밀번호가 올바르지 않습니다.'
    const e = new Error(raw)
    apiErrorText(e, FALLBACK)
    expect(e.message).toBe(raw)
    expect(raw.includes('API Error: 400')).toBe(true)
  })
})

describe('서버에 닿지도 못한 갈래 — 영어를 고객에게 읽히지 않는다', () => {
  // ★옛 계약을 뒤집었다★ 종전 이 파일은 `Network request failed` 를 「형식이 다른 말」로
  // 보고 받은 그대로 실었다. `timedFetch`(client.ts)가 AbortError 만 한국어로 바꾸고
  // 나머지는 원본 TypeError 를 올리므로, 인터넷이 끊기거나 서버가 안 뜨면 이 함수를
  // 쓰는 파일 27개 가운데 자체 분기가 없는 26개가 「Network request failed」라는
  // 영어를 보여 줬다.
  it('Network request failed → 한국어 사유 한 문장', () => {
    const out = apiErrorText(new TypeError('Network request failed'), FALLBACK)
    expect(out).toBe(NETWORK_FAIL_TEXT)
    expect(out).not.toContain('Network request failed')
  })

  // ★`fallback` 을 앞에 붙이지 않는다★ 이 함수는 「사유를 못 찾았다」는 자리표시자를
  // fallback 으로 넘기고 화면 문장은 부르는 쪽이 앞에 붙이는 꼴로도 쓰인다.
  // 붙이면 「사유 없음 + 사유」라는 자기모순 문장이 된다.
  it('「못 찾았다」와 사유를 같이 말하는 자기모순이 되지 않는다', () => {
    expect(apiErrorText(new TypeError('Network request failed'), '알 수 없는 오류'))
      .not.toContain('알 수 없는 오류')
  })

  it('`TypeError: ` 접두사가 붙어 와도 같다 (String(e) 자리)', () => {
    expect(apiErrorText('TypeError: Network request failed', FALLBACK))
      .toContain('서버에 연결하지 못했습니다')
  })

  it('웹/다른 런타임이 쓰는 말도 같은 갈래다', () => {
    for (const m of ['Failed to fetch', 'Load failed']) {
      expect(apiErrorText(new TypeError(m), FALLBACK)).toContain('서버에 연결하지 못했습니다')
    }
  })

  it('★원인을 고르지 않는다★ 인터넷·서버 둘 다 짚는다', () => {
    const out = apiErrorText(new TypeError('Network request failed'), FALLBACK)
    expect(out).toContain('인터넷')
    expect(out).toContain('서버가 잠시 내려가')
  })

  it('완전 일치만 본다 — 서버가 준 사유에 섞여 오면 건드리지 않는다', () => {
    // 서버에 **닿은** 실패다. 「연결하지 못했습니다」라고 말하면 거짓이다.
    expect(apiErrorText(new Error('API Error: 502 — upstream Network request failed'), FALLBACK))
      .toBe('upstream Network request failed')
  })

  it('타임아웃 문구(한국어)는 이미 사람 말이라 그대로 간다', () => {
    const t = '서버가 응답하지 않습니다 (110초 대기). 서버가 절전에서 깨어나는 중일 수 있습니다 — 잠시 후 다시 시도해 주세요.'
    expect(apiErrorText(new Error(t), FALLBACK)).toBe(t)
  })

  it('원본 Error 의 message 는 그대로다 — 문자열로 분기하는 화면을 깨지 않는다', () => {
    const e = new TypeError('Network request failed')
    apiErrorText(e, FALLBACK)
    // login.tsx:60 · signup.tsx:80 이 아직 이 문자열로 분기한다.
    expect(e.message).toBe('Network request failed')
  })
})

// ── 조각 ㉠⁴ — 판정을 빈상태 안내문 쪽과 한 벌로 쓰려고 내보냈다 ──────────
// `quoteFailNote.ts` 도 같은 갈래를 갈라야 하는데 정규식을 베껴 두면 한쪽만
// 고쳐진 채 갈라진다. 그래서 판정은 이 파일 하나뿐이고, 여기서 못박는다.
describe('isNetworkFailMessage — 서버에 닿지도 못한 갈래인가', () => {
  it('런타임이 던지는 말 세 가지를 알아본다(앞뒤 공백·TypeError 접두사 포함)', () => {
    for (const m of [
      'Network request failed',
      '  Network request failed  ',
      'TypeError: Network request failed',
      'Failed to fetch',
      'Load failed',
    ]) {
      expect(isNetworkFailMessage(m)).toBe(true)
    }
  })

  it('★부분 일치로 잡지 않는다★ 서버가 준 사유 안에 들어 있으면 닿은 것이다', () => {
    for (const m of [
      'API Error: 502 — upstream: Network request failed',
      '인증 만료',
      'API Error: 500',
      '',
    ]) {
      expect(isNetworkFailMessage(m)).toBe(false)
    }
  })
})
