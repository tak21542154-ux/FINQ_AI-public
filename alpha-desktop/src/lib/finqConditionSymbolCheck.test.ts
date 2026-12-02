import { describe, expect, it } from 'vitest'
import {
  finqConditionSymbolCheckBlock,
  finqConditionCheckGate,
  FINQ_CONDITION_LOGIN_NOTE,
  finqConditionRequestFailNote,
  finqConditionSymbolScopeNote,
  finqConditionSymbolVerdict,
} from './finqConditionSymbolCheck'
import { NETWORK_FAIL_TEXT } from './apiErrorText'

describe('finqConditionSymbolVerdict — 엔진 _finq_condition_met 와 같은 사실을 말한다', () => {
  it('일봉 소스가 없는 종목은 ★등록해도 영영 안 산다★ 고 말한다', () => {
    const v = finqConditionSymbolVerdict('XYZ', {
      scanned: 0,
      unsupported: [{ code: 'XYZ', reason: '조건검색 일봉 소스가 없는 종목입니다.' }],
    })
    expect(v.kind).toBe('unsupported')
    expect(v.workable).toBe(false)
    expect(v.text).toContain('영영 매수되지 않습니다')
    expect(v.text).toContain('조건검색 일봉 소스가 없는 종목입니다.')
  })

  it('★못 받은 것을 "안 맞는다" 로 쓰지 않는다(§178)★', () => {
    const v = finqConditionSymbolVerdict('005930', { scanned: 0, excluded: 0, matched: 0, items: [] })
    expect(v.kind).toBe('unknown')
    expect(v.workable).toBe(true)
    expect(v.text).toContain('조건에 맞지 않는다는 뜻이 아닙니다')
  })

  it('봉이 모자라면 지표를 못 낸다고 말한다 — 엔진도 같은 이유로 보류한다', () => {
    const v = finqConditionSymbolVerdict('005930', { scanned: 1, excluded: 1, matched: 0, items: [] })
    expect(v.kind).toBe('no_data')
    expect(v.workable).toBe(false)
    expect(v.text).toContain('21개')
  })

  it('충족이면 근거값까지 적는다', () => {
    const v = finqConditionSymbolVerdict('005930', {
      scanned: 1,
      excluded: 0,
      matched: 1,
      items: [{ code: '005930', name: '삼성전자', evidence: { rsi: 28.4 } }],
    })
    expect(v.kind).toBe('matched')
    expect(v.workable).toBe(true)
    expect(v.text).toContain('rsi 28.4')
  })

  it('근거값이 없어도 충족은 충족이다', () => {
    const v = finqConditionSymbolVerdict('005930', {
      scanned: 1, matched: 1, items: [{ code: '005930' }],
    })
    expect(v.kind).toBe('matched')
    expect(v.text).not.toContain('()')
  })

  it('미충족은 ★정상★ 이라고 말한다 — 겁주지 않는다', () => {
    const v = finqConditionSymbolVerdict('005930', { scanned: 1, excluded: 0, matched: 0, items: [] })
    expect(v.kind).toBe('not_matched')
    expect(v.workable).toBe(true)
    expect(v.text).toContain('충족되는 순간에 매수합니다')
  })

  it('아직 안 눌렀으면 아무것도 단정하지 않는다', () => {
    expect(finqConditionSymbolVerdict('005930', null).kind).toBe('unknown')
  })

  it('종목 코드는 대문자로 되돌려 적는다(해외주식 티커)', () => {
    const v = finqConditionSymbolVerdict(' aapl ', { scanned: 1, matched: 0, items: [] })
    expect(v.text).toContain('AAPL')
  })
})

describe('finqConditionSymbolScopeNote — ㊱ 고객이 가장 자주 오해하는 지점', () => {
  it('조건식이 잡는 다른 종목을 대신 사지 않는다고 못 박는다', () => {
    const note = finqConditionSymbolScopeNote()
    expect(note).toContain('종목 하나에만 적용')
    expect(note).toContain('대신 사지 않습니다')
  })
})

describe('finqConditionSymbolCheckBlock', () => {
  it('조건식 쪽 사유가 있으면 그것을 앞세운다 — 말이 갈라지지 않는다', () => {
    expect(
      finqConditionSymbolCheckBlock({ symbol: '005930', entryBlockNote: '진입에 쓸 조건검색식을 선택해 주세요.' }),
    ).toBe('진입에 쓸 조건검색식을 선택해 주세요.')
  })
  it('종목이 비면 그것을 말한다', () => {
    expect(finqConditionSymbolCheckBlock({ symbol: '  ' })).toContain('종목 코드를 입력')
  })
  it('다 갖추면 막지 않는다', () => {
    expect(finqConditionSymbolCheckBlock({ symbol: '005930' })).toBeNull()
  })
})

// 조각 ㋔³³ — [지금 이 종목으로 확인] 이 로그인을 안 봐서, 로그아웃 고객은 버튼을 누른 뒤
// `401: {"detail":"Not authenticated"}` 를 날것으로 읽었다.
describe('finqConditionCheckGate', () => {
  it('로그아웃이면 못 누르게 하고 로그인하라고 말한다', () => {
    const g = finqConditionCheckGate({ loggedIn: false, checking: false })
    expect(g.disabled).toBe(true)
    expect(g.reason).toBe(FINQ_CONDITION_LOGIN_NOTE)
    expect(g.reason).toContain('로그인이 필요합니다')
  })
  it('같은 말이 화면에 이미 떠 있으면 두 번 말하지 않는다 — 막기는 그대로 막는다', () => {
    const g = finqConditionCheckGate({ loggedIn: false, checking: false, loginNoteShown: true })
    expect(g.disabled).toBe(true)
    expect(g.reason).toBeNull()
  })
  it('★계좌 연결은 보지 않는다★ 스캔은 읽기 전용이라 계좌 없는 고객도 확인할 수 있다', () => {
    expect(finqConditionCheckGate({ loggedIn: true, checking: false })).toEqual({
      disabled: false,
      reason: null,
    })
  })
  it('판정 중에는 다시 누르지 못한다 — 사유는 띄우지 않는다(막힌 게 아니다)', () => {
    expect(finqConditionCheckGate({ loggedIn: true, checking: true })).toEqual({
      disabled: true,
      reason: null,
    })
  })
})

describe('finqConditionSymbolCheckBlock — 로그인', () => {
  it('로그아웃이면 목록 조회 401 날것보다 로그인 사유를 앞세운다', () => {
    expect(
      finqConditionSymbolCheckBlock({
        symbol: '005930',
        entryBlockNote: '조건식 목록을 읽지 못했습니다: 401: {"detail":"Not authenticated"}',
        loggedIn: false,
      }),
    ).toBe(FINQ_CONDITION_LOGIN_NOTE)
  })
  it('로그인 상태를 안 넘기는 호출부(폰)는 예전 그대로 동작한다', () => {
    expect(finqConditionSymbolCheckBlock({ symbol: '005930' })).toBeNull()
    expect(finqConditionSymbolCheckBlock({ symbol: '005930', loggedIn: true })).toBeNull()
  })
})

describe('finqConditionRequestFailNote — 실패 상자가 백엔드 날것을 싣지 않는다', () => {
  it('PC 가 받던 401 날것은 로그인 안내로 바뀐다', () => {
    expect(finqConditionRequestFailNote(new Error('401: {"detail":"Not authenticated"}'))).toBe(
      FINQ_CONDITION_LOGIN_NOTE,
    )
  })

  it('폰이 받던 `인증 만료` 도 같은 문장으로 바뀐다 — 두 기기가 다른 말을 하지 않는다', () => {
    expect(finqConditionRequestFailNote(new Error('인증 만료'))).toBe(FINQ_CONDITION_LOGIN_NOTE)
  })

  it('시세를 못 받은 503 은 무엇이 없어서 실패했는지 말한다', () => {
    const note = finqConditionRequestFailNote(new Error('API Error: 503'))
    expect(note).toContain('시세(일봉)')
    expect(note).not.toContain('503')
  })

  it('404·400 도 고객 말로 옮긴다', () => {
    expect(finqConditionRequestFailNote(new Error('404'))).toContain('새로고침')
    expect(finqConditionRequestFailNote(new Error('400'))).toContain('서버 검증')
  })

  // ★옛 계약을 뒤집었다(2026-09-25 · 폰 조각 `ⓜ-1ᵇ⁗` 의 PC 짝)★ 이 시험은 「서버가 준
  // 말을 그대로」라는 이름으로 **서버가 준 적 없는 말**을 못 박고 있었다. 게다가 그
  // 입력(`Network request failed`)은 **PC 에서 날 수 없는 말**이다 — RN 런타임의
  // 문장이고, Chromium 이 던지는 것은 `Failed to fetch` 다(`apiErrorText:NETWORK_FAIL`).
  it('★서버에 닿지도 못한 갈래는 한국어로 바꾼다★ 그 영어는 서버가 준 말이 아니다', () => {
    expect(finqConditionRequestFailNote(new Error('Failed to fetch'))).toBe(NETWORK_FAIL_TEXT)
    expect(finqConditionRequestFailNote(new TypeError('Failed to fetch'))).toBe(NETWORK_FAIL_TEXT)
  })

  it('★모르는 사유는 여전히 지어내지 않는다★ 서버가 준 말은 그대로 싣는다(§178)', () => {
    expect(finqConditionRequestFailNote(new Error('일봉 소스가 응답하지 않습니다'))).toBe(
      '일봉 소스가 응답하지 않습니다',
    )
  })

  // `condFetch`(`components/condition/conditionApi.ts:93`)가 던지는 `<코드>: <본문>` 꼴.
  // 종전에는 이 문자열이 통째로 「조건식 목록 조회 실패: …」 뒤에 실렸다.
  it('서버가 준 사유는 내부 JSON 껍데기를 벗기고 그 문장만 싣는다', () => {
    expect(
      finqConditionRequestFailNote(new Error('500: {"detail":"조건식 규칙이 비어 있습니다"}')),
    ).toBe('조건식 규칙이 비어 있습니다')
  })

  it('사유 없이 상태코드만 온 실패는 접두사를 빼고 코드만 남긴다', () => {
    const note = finqConditionRequestFailNote(new Error('500: Internal Server Error'))
    expect(note).toBe('서버 응답을 읽지 못했습니다. (500)')
    expect(note).not.toContain('Internal Server Error')
  })

  it('메시지가 없는 실패도 `undefined` 를 화면에 싣지 않는다', () => {
    expect(finqConditionRequestFailNote(undefined)).toBe('서버 응답을 읽지 못했습니다.')
    expect(finqConditionRequestFailNote({})).toBe('서버 응답을 읽지 못했습니다.')
  })

  it('★실패를 조건 미충족으로 옮기지 않는다★ 어떤 사유도 매수/미충족을 말하지 않는다', () => {
    for (const raw of ['401', '503', '404', '400', '아무 말']) {
      const note = finqConditionRequestFailNote(new Error(raw))
      expect(note).not.toContain('조건을 만족')
      expect(note).not.toContain('매수')
    }
  })
})
