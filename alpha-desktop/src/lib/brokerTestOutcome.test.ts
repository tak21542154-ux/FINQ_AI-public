import { describe, it, expect } from 'vitest'
import { brokerTestOutcome } from './brokerTestOutcome'

/**
 * ★백엔드가 꺼져 있을 때의 「성공」은 실계좌를 본 것이 아니다
 *  (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ²)★
 *
 * 종전에는 `testResult === 'success'` 하나로 초록 「실계좌가 확인되었습니다」를 적었다.
 * 그런데 `Step2Broker.handleTest` 의 fallback 은 `apiKey.length >= 16` **글자 수만**
 * (키 불요 방식은 아무것도) 보고 success 를 적는다 — 증권사에 한 번도 닿지 않았다.
 *
 * 이 표가 못박는 것: **「확인되었습니다」는 백엔드가 답한 경우에만 나간다.**
 * (2026-09-13 조각 ㋐-2ᵃ⁵ᵃ′ᵃ 가 여기서 한 칸 더 좁혔다 — 백엔드가 답했더라도
 *  **실계좌를 봤다고 말한**(`verified: 'account'`) 경우에만 나간다. 맨 아래 표.)
 */
describe('연결 테스트 결과를 «근거»와 함께 적는다', () => {
  it('아직 안 눌렀으면 아무것도 안 적는다', () => {
    expect(brokerTestOutcome({ result: null, path: null, needsKey: true })).toBeNull()
    // 선택이 바뀌어 무효화된 경우도 같다 — 길이 남아 있어도 결과가 없으면 침묵한다.
    expect(brokerTestOutcome({ result: null, path: 'backend', needsKey: true })).toBeNull()
  })

  it('백엔드가 «실계좌를 봤다»고 말한 성공만 「실계좌가 확인되었습니다」라고 적는다', () => {
    const r = brokerTestOutcome({
      result: 'success', path: 'backend', needsKey: true, serverVerified: 'account',
    })
    expect(r).toEqual({ tone: 'ok', text: '연결 성공! 실계좌가 확인되었습니다.' })
  })

  it('서버에 못 닿은 성공(키 방식)은 «형식까지만» 봤다고 적는다 — 「성공」이라 하지 않는다', () => {
    const r = brokerTestOutcome({ result: 'success', path: 'offline', needsKey: true })
    expect(r?.tone).toBe('warn')
    expect(r?.text).toContain('서버에 닿지 않아')
    expect(r?.text).toContain('형식')
    expect(r?.text).not.toContain('확인되었습니다')
    expect(r?.text).not.toContain('연결 성공')
  })

  it('서버에 못 닿은 성공(키 불요 OCX)은 형식 이야기를 꺼내지 않는다 — 받은 키가 없다', () => {
    const r = brokerTestOutcome({ result: 'success', path: 'offline', needsKey: false })
    expect(r?.tone).toBe('warn')
    expect(r?.text).toContain('서버에 닿지 않아')
    expect(r?.text).not.toContain('형식')
    expect(r?.text).not.toContain('확인되었습니다')
  })

  it('★어떤 경우에도 근거 없이 「확인되었습니다」를 적지 않는다★', () => {
    const claims = ([true, false] as const).flatMap((needsKey) =>
      ([['success', 'offline'], ['success', 'unknown'], ['success', null],
        ['success', 'backend'],
        ['fail', 'backend'], ['fail', 'offline'], ['fail', 'unknown'], ['fail', null]] as const)
        .map(([result, path]) => brokerTestOutcome({ result, path, needsKey })?.text ?? ''))
    for (const t of claims) {
      expect(t).not.toContain('실계좌가 확인되었습니다')
      expect(t).not.toContain('연결 성공')
    }
  })

  it('길을 모르는 성공은 확인했다고도 못 했다고도 단정하지 않는다', () => {
    const r = brokerTestOutcome({ result: 'success', path: null, needsKey: true })
    expect(r?.tone).toBe('warn')
    // 서버 이야기도 형식 이야기도 하지 않는다 — 아는 것이 없다.
    expect(r?.text).not.toContain('서버에 닿지 않아')
    expect(r?.text).not.toContain('형식')
  })

  it('백엔드가 답한 실패는 종전 문구 그대로다 — 바뀐 것은 fallback 쪽뿐이다', () => {
    expect(brokerTestOutcome({ result: 'fail', path: 'backend', needsKey: true }))
      .toEqual({ tone: 'fail', text: '연결 실패. 입력값을 확인해주세요.' })
  })

  it('예외로 길을 모르는 실패도 종전 문구를 쓴다 — 서버 탓을 지어내지 않는다', () => {
    const r = brokerTestOutcome({ result: 'fail', path: 'unknown', needsKey: true })
    expect(r?.text).toBe('연결 실패. 입력값을 확인해주세요.')
    expect(r?.text).not.toContain('서버')
  })

  it('서버에 못 닿은 실패는 «형식만» 봤다고 밝힌다', () => {
    const r = brokerTestOutcome({ result: 'fail', path: 'offline', needsKey: true })
    expect(r?.tone).toBe('fail')
    expect(r?.text).toContain('서버에 닿지 않아')
    expect(r?.text).toContain('형식')
  })
})

/**
 * ★2026-09-13 조각 ㋐-2ᵃ⁵ᵃ′ — 서버가 말한 사유를 화면이 버리고 있었다★
 *
 * 실측 — `/api/broker/test`(`alpha-backend/app/api/routes/broker_auth.py:113~`)는
 * 실패마다 다른 한국어 사유를 돌려준다. 그런데 `Step2Broker.handleTest` 는 `r.ok`
 * 하나만 읽고 `message` 를 버려, **네 가지가 전부** 「연결 실패. 입력값을
 * 확인해주세요.」 한 문장이 됐다. 키움 고객에게 그것은 **틀린 지시다** — 입력값은
 * 멀쩡하고 알파시스템 EXE 를 켜야 한다.
 *
 * 이 표가 못박는 것: **서버가 사유를 말했으면 그 말이 화면에 그대로 나간다.**
 */
describe('서버가 말한 실패 사유를 버리지 않는다 (조각 ㋐-2ᵃ⁵ᵃ′)', () => {
  // 백엔드가 실제로 돌려주는 네 문장 그대로 (broker_auth.py 에서 옮겨 적었다).
  const SAID = [
    'bridge 미가동: 알파시스템 EXE 를 실행해주세요',
    'OCX 미연결 — ASTx 로그인 필요',
    'App Secret 이 필요합니다',
    'App Key 형식이 올바르지 않습니다 (최소 16자)',
  ]

  it('백엔드가 답한 실패는 그 사유를 그대로 싣는다', () => {
    for (const said of SAID) {
      const r = brokerTestOutcome({
        result: 'fail', path: 'backend', needsKey: true, serverMessage: said,
      })
      expect(r?.tone).toBe('fail')
      expect(r?.text).toContain(said)
      // ★틀린 지시를 함께 적지 않는다★ bridge 미가동은 입력값 문제가 아니다.
      expect(r?.text).not.toContain('입력값을 확인해주세요')
    }
  })

  it('사유가 없거나 공백뿐이면 종전 문구로 돌아간다 — 빈 말을 적지 않는다', () => {
    for (const said of [null, undefined, '', '   ']) {
      const r = brokerTestOutcome({
        result: 'fail', path: 'backend', needsKey: true, serverMessage: said,
      })
      expect(r?.text).toBe('연결 실패. 입력값을 확인해주세요.')
    }
  })

  it('서버가 답한 갈래가 아니면 사유 칸이 있어도 쓰지 않는다', () => {
    // `offline`·`unknown` 은 애초에 서버에 닿지 못한 길이다. 거기서 온 문장을
    // 「서버가 말했다」는 자리에 실으면 거짓이 된다(§178).
    const off = brokerTestOutcome({
      result: 'fail', path: 'offline', needsKey: true, serverMessage: '백엔드 미연결: Failed to fetch',
    })
    expect(off?.text).toContain('서버에 닿지 않아')
    expect(off?.text).not.toContain('Failed to fetch')

    const unk = brokerTestOutcome({
      result: 'fail', path: 'unknown', needsKey: true, serverMessage: '백엔드 응답 오류 (500)',
    })
    expect(unk?.text).toBe('연결 실패. 입력값을 확인해주세요.')
    expect(unk?.text).not.toContain('500')
  })

  it('성공에는 사유 칸이 끼어들지 않는다 — 갈리는 것은 `serverVerified` 뿐이다', () => {
    const r = brokerTestOutcome({
      result: 'success', path: 'backend', needsKey: true,
      serverMessage: '연결됨', serverVerified: 'account',
    })
    expect(r).toEqual({ tone: 'ok', text: '연결 성공! 실계좌가 확인되었습니다.' })
  })
})


/**
 * ★2026-09-13 조각 ㋐-2ᵃ⁵ᵃ′ᵃ — 「백엔드가 답했다」는 「실계좌를 봤다」가 아니었다★
 *
 * 실측 — `/api/broker/test`(`broker_auth.py`)가 키움을 뺀 **모든** 증권사에서 하는 일은
 * `len(api_key) >= 16` 과 `api_secret` 이 비었는지, 둘뿐이다(증권사 호출 0건). 그래서
 * 성공 응답 문장부터가 「키 형식 OK (실제 발급 검증은 백엔드 어댑터 등록 후)」였다.
 * 그런데 화면은 `path === 'backend'` 만 보고 「실계좌가 확인되었습니다」라고 적었다 —
 * fallback 이 「글자 수만 보고 성공」이라 적던, 이미 고친 그 거짓말과 **같은 것**이다.
 *
 * 이 표가 못박는 것: **「확인되었습니다」는 서버가 `verified: 'account'` 라고
 * «말한» 경우에만 나간다.** 문장 내용으로 가르지 않는다(문구가 바뀌면 조용히 틀린다).
 */
describe('서버가 «무엇을 확인했는지» 말한 만큼만 적는다 (조각 ㋐-2ᵃ⁵ᵃ′ᵃ)', () => {
  it('형식만 본 성공은 「실계좌」를 말하지 않는다 — 초록도 아니다', () => {
    const r = brokerTestOutcome({
      result: 'success', path: 'backend', needsKey: true,
      serverMessage: '키 형식 OK (실제 발급 검증은 백엔드 어댑터 등록 후)',
      serverVerified: 'format',
    })
    expect(r?.tone).toBe('warn')
    expect(r?.text).toContain('형식')
    expect(r?.text).not.toContain('실계좌가 확인되었습니다')
    expect(r?.text).not.toContain('연결 성공')
  })

  it('★서버가 그 칸을 안 보내면 «모른다» 로 친다★ — 배포된 백엔드가 옛 버전일 수 있다', () => {
    // 이 칸은 2026-09-13 에 생겼다. 그 전 백엔드는 `verified` 를 안 보낸다 —
    // 없다고 「확인했다」로 읽으면 고치기 전과 똑같아진다.
    for (const v of [undefined, null, 'none'] as const) {
      const r = brokerTestOutcome({
        result: 'success', path: 'backend', needsKey: true, serverVerified: v,
      })
      expect(r?.tone).toBe('warn')
      expect(r?.text).not.toContain('실계좌가 확인되었습니다')
    }
  })

  it('실패 갈래는 `serverVerified` 가 무엇이든 종전 그대로다', () => {
    const r = brokerTestOutcome({
      result: 'fail', path: 'backend', needsKey: true,
      serverMessage: 'OCX 미연결 — ASTx 로그인 필요', serverVerified: 'none',
    })
    expect(r).toEqual({ tone: 'fail', text: '연결 실패 — OCX 미연결 — ASTx 로그인 필요' })
  })

  it('서버에 닿지 못한 길에서는 `serverVerified` 를 쓰지 않는다', () => {
    // `offline`·`unknown` 은 서버가 한 말이 아니다. 거기에 'account' 가 실려 와도
    // 「확인되었습니다」로 새지 않아야 한다(§178).
    for (const path of ['offline', 'unknown'] as const) {
      const r = brokerTestOutcome({
        result: 'success', path, needsKey: true, serverVerified: 'account',
      })
      expect(r?.tone).toBe('warn')
      expect(r?.text).not.toContain('실계좌가 확인되었습니다')
    }
  })
})
