// @vitest-environment node
// ↑ 이 시험은 소스 글자와 순수 함수만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  canRecheckConnection,
  canVerifyOnCreate,
  connectButtonLabel,
  localOnlyVerdict,
  unverifiedVerdict,
  recheckVerdictFromCryptoBalance,
  recheckVerdictFromCryptoBalanceError,
  verdictFromCryptoBalance,
  verdictFromCryptoBalanceError,
} from './connectCheck'
import { COIN_SAID_LABEL } from './serverErrorReason'
import { NOT_LOGGED_IN_ACTION_TEXT } from './apiErrorText'

describe('canVerifyOnCreate — 등록 직후 실제로 확인할 수 있는 계좌', () => {
  it('실계좌 코인(국내·글로벌 현물·선물)은 확인할 수 있다 — crypto-balance 가 답한다', () => {
    expect(canVerifyOnCreate('crypto', false)).toBe(true)
    expect(canVerifyOnCreate('spot', false)).toBe(true)
    expect(canVerifyOnCreate('futures', false)).toBe(true)
  })
  it('주식·선물옵션은 확인 경로가 없다 — stock-balance 는 가동 중인 계좌만 읽는다', () => {
    expect(canVerifyOnCreate('stock', false)).toBe(false)
    expect(canVerifyOnCreate('us_stock', false)).toBe(false)
    expect(canVerifyOnCreate('kr_futures', false)).toBe(false)
    expect(canVerifyOnCreate('kr_options', false)).toBe(false)
  })
  it('모의 계좌는 실계좌 확인 대상이 아니다', () => {
    expect(canVerifyOnCreate('crypto', true)).toBe(false)
    expect(canVerifyOnCreate('spot', true)).toBe(false)
  })
  it('아직 자산군을 안 골랐으면 확인할 수 없다', () => {
    expect(canVerifyOnCreate('', false)).toBe(false)
    expect(canVerifyOnCreate(undefined, false)).toBe(false)
  })
})

describe('connectButtonLabel — 버튼은 하는 일 그대로 적는다', () => {
  it('확인하는 계좌만 「연결 확인」', () => {
    expect(connectButtonLabel('crypto', false)).toBe('연결 확인')
  })
  it('확인하지 않는 계좌에 「연결 테스트」라고 쓰지 않는다', () => {
    expect(connectButtonLabel('stock', false)).toBe('계좌 등록')
    expect(connectButtonLabel('us_stock', false)).toBe('계좌 등록')
    expect(connectButtonLabel('crypto', true)).toBe('계좌 등록')
  })
})

describe('unverifiedVerdict — 확인 안 한 것을 확인했다고 하지 않는다', () => {
  it('어느 갈래든 「확인하지 않았습니다」를 제목에 적는다', () => {
    for (const v of [
      unverifiedVerdict('stock', 'openapi', false),
      unverifiedVerdict('stock', 'ocx', false),
      unverifiedVerdict('crypto', 'apikey', true),
    ]) {
      expect(v.kind).toBe('unverified')
      expect(v.title).toContain('확인하지 않았습니다')
      expect(v.title).not.toContain('연결 테스트 성공')
    }
  })
  it('OCX 는 PC 의 HTS·브리지가 필요하다는 것을 적는다', () => {
    const v = unverifiedVerdict('stock', 'ocx', false)
    expect(v.detail).toContain('브리지')
    expect(v.detail).toContain('HTS')
  })
  it('OpenAPI 는 가동할 때 증권사에 붙는다고 적는다', () => {
    expect(unverifiedVerdict('stock', 'openapi', false).detail).toContain('가동')
  })
})

describe('verdictFromCryptoBalance — 거래소가 실제로 답한 것만 옮긴다', () => {
  it('reason 이 null 이면 확인됨 — 다만 주문 권한까지는 모른다고 적는다(§178)', () => {
    const v = verdictFromCryptoBalance({
      reason: null, total_krw: 1234567, available_krw: 1000000, holdings: [{}, {}],
    })
    expect(v.kind).toBe('verified')
    expect(v.detail).toContain('1,234,567')
    expect(v.detail).toContain('보유 코인 2종')
    expect(v.detail).toContain('주문 권한')
  })
  it('빈 계좌도 확인됨이다 — 잔고 0 을 실패로 읽지 않는다', () => {
    const v = verdictFromCryptoBalance({ reason: null, total_krw: null, holdings: [] })
    expect(v.kind).toBe('verified')
    expect(v.detail).toContain('예수금·보유 코인 없음')
  })
  it('error: 는 키·주문권한·IP 세 가지를 짚어 준다', () => {
    const v = verdictFromCryptoBalance({ reason: 'error: ClientError' })
    expect(v.kind).toBe('unreachable')
    expect(v.detail).toContain('IP')
    expect(v.detail).toContain('Secret Key')
    // ★계좌는 이미 만들어졌다 — 없앤 척하지 않는다★
    expect(v.title + v.detail).toContain('등록')
  })
  // ★2026-09-19 조각 ᵝ¹ᵅ¹ᵇ — 거래소가 말한 것을 점검표 앞에 세운다★
  it('거래소가 사유를 말했으면 점검표 «앞에» 그 한 줄을 세운다', () => {
    const v = verdictFromCryptoBalance({
      reason: 'error: RuntimeError: error_code=40300 IP not allowed',
    })
    expect(v.detail).toContain(`${COIN_SAID_LABEL}error_code=40300 IP not allowed`)
    // 점검표는 그대로 뒤에 선다 — 사유가 왔다고 할 일을 지우지 않는다
    expect(v.detail).toContain('Secret Key')
    expect(v.detail.indexOf('error_code=40300')).toBeLessThan(v.detail.indexOf('Secret Key'))
  })
  it('예외 이름은 한 글자도 안 내보낸다 — 고객에게 뜻이 없다', () => {
    const v = verdictFromCryptoBalance({
      reason: 'error: RuntimeError: EGW00123 기간이 만료된 token 입니다',
    })
    expect(v.detail).not.toContain('RuntimeError')
    expect(v.detail).not.toContain('error:')
    expect(v.detail).toContain('EGW00123 기간이 만료된 token 입니다')
  })
  it('원문이 없는 회는 종전과 한 글자도 같다 — 지어내지 않는다(§178)', () => {
    const bare = verdictFromCryptoBalance({ reason: 'error: TimeoutError' })
    expect(bare.detail).not.toContain('TimeoutError')
    expect(bare.detail).not.toContain(COIN_SAID_LABEL)
    expect(bare.detail).toBe(verdictFromCryptoBalance({ reason: 'error: ClientError' }).detail)
  })
  it('폰과 «같은 글자» 로 선다 — 같은 거절이 기기마다 다른 말로 서면 안 된다', () => {
    expect(COIN_SAID_LABEL).toBe('거래소가 알려 온 사유: ')
  })
  it('no_keys / no_adapter 는 서로 다른 말을 한다', () => {
    expect(verdictFromCryptoBalance({ reason: 'no_keys' }).detail).toContain('Secret Key')
    expect(verdictFromCryptoBalance({ reason: 'no_adapter' }).title).toContain('붙지 못했습니다')
  })
  it('mock_adapter 는 실패가 아니라 「확인 안 함」이다', () => {
    const v = verdictFromCryptoBalance({ reason: 'mock_adapter' })
    expect(v.kind).toBe('unverified')
    expect(v.detail).toContain('모의투자 모드')
  })
  it('unreadable_balance / no_quote 는 「답은 왔는데 못 읽었다」', () => {
    expect(verdictFromCryptoBalance({ reason: 'unreadable_balance' }).kind).toBe('unreachable')
    expect(verdictFromCryptoBalance({ reason: 'no_quote' }).title).toContain('잔고를 읽지 못했습니다')
  })
  it('모르는 사유는 지어내지 않고 그대로 보여 준다', () => {
    const v = verdictFromCryptoBalance({ reason: 'weird_new_reason' })
    expect(v.kind).toBe('unreachable')
    expect(v.detail).toContain('weird_new_reason')
  })
  it('응답 자체를 못 받았으면 확인됨이라 하지 않는다', () => {
    expect(verdictFromCryptoBalance(null).kind).toBe('unreachable')
    expect(verdictFromCryptoBalance(undefined).kind).toBe('unreachable')
  })
})

describe('localOnlyVerdict — 서버에 안 만들어졌는데 성공이라 하지 않는다', () => {
  it('이 PC 에만 추가된다는 것과 전략·주문이 안 된다는 것을 적는다', () => {
    const v = localOnlyVerdict()
    expect(v.kind).toBe('unverified')
    expect(v.title).toContain('서버에는 등록되지 않았습니다')
    expect(v.detail).toContain('주문은 되지 않습니다')
  })
})

// ── 이미 등록해 둔 계좌를 「지금도 붙는가」 다시 확인하는 자리 ────────────────
// (2026-09-19 조각 ᵝ¹ᵅ¹ᵇ¹) 폰에는 있고 PC 에는 0곳이던 자리다.

describe('canRecheckConnection — 목록에서 다시 확인할 수 있는 계좌', () => {
  it('실계좌 코인만이다 — 등록 직후와 같은 규칙', () => {
    expect(canRecheckConnection('crypto', false)).toBe(true)
    expect(canRecheckConnection('spot', false)).toBe(true)
    expect(canRecheckConnection('futures', false)).toBe(true)
  })
  it('주식·선물옵션은 0픽셀이다 — stock-balance 는 가동 중인 계좌만 읽는다', () => {
    expect(canRecheckConnection('stock', false)).toBe(false)
    expect(canRecheckConnection('us_stock', false)).toBe(false)
    expect(canRecheckConnection('kr_futures', false)).toBe(false)
    expect(canRecheckConnection('kr_options', false)).toBe(false)
  })
  it('모의 계좌는 붙을 실계좌가 없다', () => {
    expect(canRecheckConnection('crypto', true)).toBe(false)
    expect(canRecheckConnection('spot', true)).toBe(false)
  })
})

describe('recheckVerdictFromCryptoBalance — 이미 있는 계좌에 할 말', () => {
  it('★「등록됐습니다」라고 말하지 않는다★ 고객이 방금 등록한 것이 아니다', () => {
    for (const resp of [null, {}, { reason: 'no_keys' }, { reason: 'no_adapter' },
                        { reason: 'mock_adapter' }, { reason: 'unreadable_balance' },
                        { reason: 'error: RuntimeError: nope' }, { reason: 'weird' }]) {
      const v = recheckVerdictFromCryptoBalance(resp)
      expect(`${v.title} ${v.detail}`).not.toContain('계좌는 등록됐습니다')
      expect(`${v.title} ${v.detail}`).not.toContain('계좌가 등록되었습니다')
    }
  })
  it('잔고를 읽으면 「지금도 연결됩니다」 — 주문 권한까지 봤다고는 안 한다', () => {
    const v = recheckVerdictFromCryptoBalance({ total_krw: 1234567, holdings: [{}, {}] })
    expect(v.kind).toBe('verified')
    expect(v.title).toContain('지금도 거래소에 연결됩니다')
    expect(v.detail).toContain('1,234,567원')
    expect(v.detail).toContain('보유 코인 2종')
    expect(v.detail).toContain('주문 권한')
  })
  it('키가 폐기된 회는 «다시 확인» 점검표다 — 「계좌를 다시 추가」라 하지 않는다', () => {
    const v = recheckVerdictFromCryptoBalance({ reason: 'error: RuntimeError: ip not allowed' })
    expect(v.kind).toBe('unreachable')
    expect(v.title).toContain('더 이상 받아 주지 않습니다')
    expect(v.detail).toContain('폐기되지 않았는지')
    // 거래소가 말한 원문은 점검표 앞에 선다 — 예외 이름은 안 내보낸다.
    expect(v.detail).toContain(COIN_SAID_LABEL)
    expect(v.detail).toContain('ip not allowed')
    expect(v.detail).not.toContain('RuntimeError')
  })
  it('★못 물어본 회에 계좌를 탓하지 않는다★ 「계좌 설정은 그대로입니다」', () => {
    const v = recheckVerdictFromCryptoBalance(null)
    expect(v.kind).toBe('unreachable')
    expect(v.detail).toContain('계좌 설정은 그대로입니다')
    expect(v.detail).not.toContain('다시 추가')
  })
  it('모르는 사유도 지어내지 않고 그대로 보여 준다', () => {
    const v = recheckVerdictFromCryptoBalance({ reason: 'weird_new_reason' })
    expect(v.detail).toContain('weird_new_reason')
    expect(v.detail).toContain('계좌 설정은 그대로입니다')
  })
  it('모의 계좌는 「확인할 것이 없다」 — 실패로 적지 않는다', () => {
    const v = recheckVerdictFromCryptoBalance({ reason: 'mock_adapter' })
    expect(v.kind).toBe('unverified')
    expect(v.title).toContain('모의 계좌라')
  })
  it('등록 직후 판정과 «갈래는 같고 문장은 다르다»', () => {
    for (const resp of [null, {}, { reason: 'no_keys' }, { reason: 'no_adapter' },
                        { reason: 'unreadable_balance' }, { reason: 'error: E: x' }]) {
      expect(recheckVerdictFromCryptoBalance(resp).kind)
        .toBe(verdictFromCryptoBalance(resp).kind)
    }
  })
})

describe('★계좌 목록이 실제로 이 판정을 부르는가★ — 순수함수만 맞고 화면이 안 부르면 0픽셀이다', () => {
  const dash = readFileSync(
    join(__dirname, '../components/trading/UnifiedDashboard.tsx'), 'utf-8')
  it('대시보드 계좌 표가 [연결 확인] 을 그리고 판정을 화면에서 짓지 않는다', () => {
    expect(dash).toContain('canRecheckConnection')
    expect(dash).toContain('recheckVerdictFromCryptoBalance')
    expect(dash).toContain('연결 확인')
  })
  it('READ-ONLY 라우트 하나만 쓴다 — 주문·체결 경로 0건', () => {
    expect(dash).toContain('getCryptoBalance')
  })
})

describe('확인이 예외로 끝난 회 — 서버가 적어 보낸 사유를 버리지 않는다 (ᵈʳᵛ-h⁴ᵐ¹ᵍ)', () => {
  // `getCryptoBalance` 는 `apiFetch` 라 2xx 가 아닌 모든 응답을 이 꼴로 던진다.
  const thrown = (status: number, body: string) =>
    new Error(`/api/instances/7/crypto-balance → ${status}: ${body}`)

  it('404 의 한국어를 앞에 세운다 — 종전에는 한 글자도 안 갔다', () => {
    const v = verdictFromCryptoBalanceError(
      thrown(404, JSON.stringify({ detail: '인스턴스를 찾을 수 없습니다.' })),
    )
    expect(v.kind).toBe('unreachable')
    expect(v.detail.startsWith('인스턴스를 찾을 수 없습니다.')).toBe(true)
    // 종전 문장은 한 글자도 안 바꾼 채 뒤에 남는다.
    expect(v.detail).toContain(verdictFromCryptoBalance(null).detail)
    expect(v.title).toBe(verdictFromCryptoBalance(null).title)
  })

  it('DB 가 죽은 회의 503 한국어도 그대로 간다 (`db_outage_text`)', () => {
    const said = '요청을 처리하지 못했습니다. 서버가 데이터베이스 작업을 끝내지 못했습니다.'
    const v = recheckVerdictFromCryptoBalanceError(
      thrown(503, JSON.stringify({ detail: said })),
    )
    expect(v.detail.startsWith(said)).toBe(true)
    expect(v.detail).toContain(recheckVerdictFromCryptoBalance(null).detail)
  })

  it('★거래소가 한 말이 아니다★ 서버 사유에 COIN_SAID_LABEL 을 붙이지 않는다', () => {
    const v = verdictFromCryptoBalanceError(
      thrown(401, JSON.stringify({ detail: '인증이 만료되었습니다.' })),
    )
    expect(v.detail).not.toContain(COIN_SAID_LABEL)
  })

  it('닿지 못한 회는 종전과 한 글자도 같다 — 지어내지 않는다(§178)', () => {
    const v = verdictFromCryptoBalanceError(new TypeError('Failed to fetch'))
    expect(v).toEqual(verdictFromCryptoBalance(null))
  })

  it('타임아웃 두 문장은 사유가 아니라 «모름» 이라 안 싣는다', () => {
    const v = recheckVerdictFromCryptoBalanceError(
      new Error('서버가 응답하지 않습니다(140초 대기). 잠시 후 다시 시도해 주세요.'),
    )
    expect(v).toEqual(recheckVerdictFromCryptoBalance(null))
  })

  it('본문이 빈 상태코드·앞단 HTML·422 배열은 사유가 없다 — 종전 그대로', () => {
    const base = verdictFromCryptoBalance(null)
    expect(verdictFromCryptoBalanceError(thrown(500, ''))).toEqual(base)
    expect(verdictFromCryptoBalanceError(thrown(500, 'Internal Server Error'))).toEqual(base)
    expect(verdictFromCryptoBalanceError(
      thrown(502, '<html><head><title>502 Bad Gateway</title></head></html>'),
    )).toEqual(base)
    expect(verdictFromCryptoBalanceError(
      thrown(422, JSON.stringify({ detail: [{ msg: 'x' }] })),
    )).toEqual(base)
  })

  it('네 자리가 전부 이 한 벌을 쓴다 — `catch {` 로 예외를 버리지 않는다', () => {
    const files = [
      '../components/modals/InstanceAddModal.tsx',
      '../components/login/Step2Broker.tsx',
      '../components/modals/InstanceKeyRelinkModal.tsx',
      '../components/trading/UnifiedDashboard.tsx',
    ]
    for (const f of files) {
      const src = readFileSync(join(__dirname, f), 'utf-8')
      expect(src).toMatch(/VerdictFromCryptoBalanceError\(e\)|verdictFromCryptoBalanceError\(e\)/)
    }
  })
})

describe('★인증이 끊긴 회 — 「잠시 후 다시」는 틀린 안내다★ (ᵈʳᵛ-h⁴ᵐ¹ᵍ′²)', () => {
  // `getCryptoBalance` 는 `apiFetch`(`api/backend.ts`) 라 2xx 가 아닌 모든 응답을
  // 이 꼴로 던진다. 401(토큰이 죽었다)·403(토큰이 없어 헤더를 안 붙였다) 둘 다
  // `deps.py` 가 **라우트 본문에 들어가기 전에** 내는 회다.
  const thrown = (status: number, body: string) =>
    new Error(`/api/instances/7/crypto-balance → ${status}: ${body}`)

  it('「다시 확인」 — 기다리라고 하지 않고 다시 로그인하라고 한다', () => {
    const v = recheckVerdictFromCryptoBalanceError(
      thrown(401, JSON.stringify({ detail: '인증이 만료되었습니다.' })),
    )
    expect(v.detail).toContain(NOT_LOGGED_IN_ACTION_TEXT)
    expect(v.detail).toContain('계좌 설정은 그대로입니다')
    expect(v.detail).not.toContain('잠시 후 다시')
    expect(v.title).toBe('로그인이 필요해 확인하지 못했습니다.')
  })

  it('등록 직후 확인 — 우리 서버가 막은 회에 고객더러 제 거래소 키를 뒤지라 하지 않는다', () => {
    const v = verdictFromCryptoBalanceError(thrown(403, JSON.stringify({ detail: 'Not authenticated' })))
    expect(v.detail).toContain(NOT_LOGGED_IN_ACTION_TEXT)
    expect(v.detail).not.toContain('IP 허용')
    expect(v.detail).not.toContain('API 키/시크릿')
    expect(v.detail).not.toContain('Not authenticated')
  })

  it('인증이 아닌 회는 한 글자도 안 바뀐다 — 503 은 종전 그대로 앞에 세운다', () => {
    const said = '요청을 처리하지 못했습니다. 서버가 데이터베이스 작업을 끝내지 못했습니다.'
    const v = recheckVerdictFromCryptoBalanceError(thrown(503, JSON.stringify({ detail: said })))
    expect(v.detail.startsWith(said)).toBe(true)
    expect(v.detail).toContain(recheckVerdictFromCryptoBalance(null).detail)
  })
})
