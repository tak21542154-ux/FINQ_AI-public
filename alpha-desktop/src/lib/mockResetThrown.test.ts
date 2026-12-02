/**
 * PC 모의투자 계좌 되돌리기 — «모르는 회» 에 실패를 단정하지 않는다
 * (2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ).
 *
 * 되돌리기 전(HEAD)의 한 줄은 `` toastError(`초기화 실패: ${apiErrorText(e, …)}`) ``
 * 였다 — 아래 ⑴⑵⑷ 는 그 한 줄이 틀리던 갈래다.
 */
import { describe, it, expect } from 'vitest'
import {
  MOCK_RESET_FAIL_PREFIX,
  mockResetThrownToast,
} from './mockResetThrown'
import {
  DEFAULT_START_LABEL,
  MOCK_RESET_BALANCE_CELL,
  MOCK_RESET_UNKNOWN_HEAD,
  mockResetUnknownAction,
  mockResetUnknownText,
} from './mockResetVerdict'
import { NETWORK_FAIL_REASON, NETWORK_FAIL_TEXT } from './apiErrorText'

/** `timedFetch`(`api/backend.ts:215`)가 비멱등 요청에 지어 던지는 말 그대로. */
const POST_TIMEOUT =
  '서버가 20초 안에 응답하지 않았습니다. ' +
  '요청이 처리됐을 수도 있으니 다시 시도하기 전에 결과를 먼저 확인해 주세요.'

/** 조회 요청의 콜드스타트 재시도까지 실패한 회(`:232`). */
const COLD_TIMEOUT = '서버가 응답하지 않습니다(140초 대기). 잠시 후 다시 시도해 주세요.'

describe('mockResetThrownToast — 답을 못 받은 회', () => {
  it('⑴ 닿지 못한 회는 실패라고 단정하지 않는다', () => {
    const t = mockResetThrownToast(new TypeError('Failed to fetch'))
    expect(t.known).toBe(false)
    expect(t.kind).toBe('warn')
    expect(t.body).not.toContain('초기화 실패')
  })

  it('⑴ 사유는 그대로 싣되 「잠시 후 다시 시도」는 떼고 «먼저 확인» 을 붙인다', () => {
    const t = mockResetThrownToast(new TypeError('Failed to fetch'))
    expect(t.body).toBe(NETWORK_FAIL_REASON)
    expect(t.body).not.toContain('잠시 후 다시 시도')
    // ★닿지 못한 회다★ 아래 「닿지 못한 회에는 …」 묶음이 왜 갈리는지를 잰다.
    expect(t.warning).toBe(mockResetUnknownText(undefined, 'unreachable'))
  })

  it('⑵ POST 타임아웃 문장은 한 글자도 고쳐 쓰지 않는다', () => {
    const t = mockResetThrownToast(new Error(POST_TIMEOUT))
    expect(t.body).toBe(POST_TIMEOUT)
    expect(t.known).toBe(false)
    expect(t.kind).toBe('warn')
    // 「처리됐을 수도 있다」 바로 앞에 「실패」가 붙던 자리다.
    expect(t.body.startsWith(MOCK_RESET_FAIL_PREFIX)).toBe(false)
    expect(t.warning).toBe(mockResetUnknownAction(undefined, 'unreachable'))
  })

  it('⑵ 콜드스타트 갈래도 같은 «모름» 이다', () => {
    const t = mockResetThrownToast(new Error(COLD_TIMEOUT))
    expect(t.body).toBe(COLD_TIMEOUT)
    expect(t.known).toBe(false)
  })

  it('⑷ 사유 없는 500 — 상태코드는 남기고 모른다고 말한다', () => {
    const t = mockResetThrownToast(new Error('/api/instances/7/reset-mock → 500: '))
    expect(t.known).toBe(false)
    expect(t.kind).toBe('warn')
    expect(t.body).toBe(`${MOCK_RESET_UNKNOWN_HEAD} (500)`)
    expect(t.warning).toBe(mockResetUnknownAction())
  })

  it('⑷ 메시지가 아예 없는 예외도 모른다', () => {
    for (const e of [new Error(''), {}, null, undefined]) {
      const t = mockResetThrownToast(e)
      expect(t.known).toBe(false)
      expect(t.body).toBe(MOCK_RESET_UNKNOWN_HEAD)
    }
  })
})

describe('mockResetThrownToast — 서버가 사유를 준 회(§178: 종전 그대로)', () => {
  it('⑶ 400 거절은 여전히 실패다 — 앞말도 사유도 그대로', () => {
    const t = mockResetThrownToast(
      new Error('/api/instances/7/reset-mock → 400: {"detail":"실계좌는 초기화할 수 없습니다"}'),
    )
    expect(t.known).toBe(true)
    expect(t.kind).toBe('error')
    expect(t.body).toBe(`${MOCK_RESET_FAIL_PREFIX}실계좌는 초기화할 수 없습니다`)
    // 분명한 실패에 「확인해 보라」를 씌우지 않는다.
    expect(t.warning).toBeNull()
  })

  it('⑶ 접두사 없이 올라온 말(`인증 만료`)도 사유다', () => {
    const t = mockResetThrownToast(new Error('인증이 만료되었습니다'))
    expect(t.known).toBe(true)
    expect(t.body).toBe(`${MOCK_RESET_FAIL_PREFIX}인증이 만료되었습니다`)
  })
})

describe('★자가 점검★ 이 시험이 재는 대상이 아직 있다', () => {
  it('NETWORK_FAIL_TEXT 는 «사유 + 권유» 를 이은 종전 그대로의 한 문장이다', () => {
    expect(NETWORK_FAIL_TEXT.startsWith(NETWORK_FAIL_REASON)).toBe(true)
    expect(NETWORK_FAIL_TEXT).toBe(
      '서버에 연결하지 못했습니다 — 인터넷 연결이 끊겼거나 서버가 잠시 내려가 있습니다. 잠시 후 다시 시도해 주세요.',
    )
  })

  it('«모름» 한 줄은 머리 + 행동을 이은 것이다', () => {
    expect(mockResetUnknownText()).toBe(`${MOCK_RESET_UNKNOWN_HEAD} ${mockResetUnknownAction()}`)
    expect(mockResetUnknownText(true)).toBe(
      `${MOCK_RESET_UNKNOWN_HEAD} ${mockResetUnknownAction(true)}`,
    )
    expect(mockResetUnknownText(true, 'unreachable')).toBe(
      `${MOCK_RESET_UNKNOWN_HEAD} ${mockResetUnknownAction(true, 'unreachable')}`,
    )
  })
})

/**
 * ★없는 칸을 가리키지 않는다 (2026-09-20, 조각 ᵈʳᵛ-a⁵)★
 *
 * 고치기 전의 행동 줄은 「목록을 새로고침해 잔고를 확인해 주세요.」 한 벌이었다.
 * 이 토스트가 뜨는 화면(`UnifiedDashboard`)에 「새로고침」은 **0건**, 「목록」은
 * 전략 목록·서버 상한 툴팁, 「잔고」는 [🔗 연결 확인] 툴팁뿐이다 — 셋 다 고객이
 * 누르거나 볼 수 있는 자리가 아니다. 실제 자리는 그 줄의 「평가금액」 칸이다.
 * ★문구가 아니라 «주장» 을 잰다★ 없어야 하는 세 낱말과, 있어야 하는 칸 이름을 함께 본다.
 */
describe('«어디를 보나» 는 화면에 실재하는 칸을 가리킨다', () => {
  const EVERY = [
    mockResetUnknownAction(),
    mockResetUnknownAction(true),
    mockResetUnknownAction(false),
  ]

  it('없는 자리(「목록」·「새로고침」)를 더는 가리키지 않는다', () => {
    for (const line of EVERY) {
      expect(line).not.toContain('목록')
      expect(line).not.toContain('새로고침')
    }
  })

  it('세 갈래 모두 그 줄의 「평가금액」 칸을 이름으로 짚는다', () => {
    for (const line of EVERY) expect(line).toContain(`「${MOCK_RESET_BALANCE_CELL}」`)
  })

  it('가동 중이면 «곧 다시 채워진다» 를 적는다 — 스냅샷 엔진이 그 계좌를 돈다', () => {
    const line = mockResetUnknownAction(true)
    expect(line).toContain('1~3초')
    expect(line).not.toContain(DEFAULT_START_LABEL)
  })

  it('멈춘 계좌에는 «안 채워진다 + [▶ 시작]» 을 적는다 — 그냥 보라고 하면 막다른 길이다', () => {
    const line = mockResetUnknownAction(false)
    expect(line).toContain(DEFAULT_START_LABEL)
    expect(line).toContain('멈춰 있는 동안에는 서버가 채우지 않습니다')
  })

  it('★모르면 짓지 않는다(§178)★ 안 넘긴 회는 칸만 짚고 채워지는지는 말하지 않는다', () => {
    const line = mockResetUnknownAction()
    expect(line).toBe(`이 계좌 줄의 「${MOCK_RESET_BALANCE_CELL}」 칸을 확인해 주세요.`)
    expect(line).not.toContain('1~3초')
    expect(line).not.toContain(DEFAULT_START_LABEL)
  })

  it('계좌 상태는 토스트까지 그대로 흐른다 — 세 «모름» 갈래 전부', () => {
    const errs: unknown[] = [
      new TypeError('Failed to fetch'),
      new Error(POST_TIMEOUT),
      new Error('/api/instances/7/reset-mock → 500: '),
    ]
    // 멈춘 계좌면 어느 갈래든 [▶ 시작] 을 짚는다 — 닿았든 못 닿았든 그 칸은
    // 멈춰 있는 동안 안 채워진다.
    for (const e of errs) {
      expect(mockResetThrownToast(e, false).warning).toContain(DEFAULT_START_LABEL)
    }
    // 가동 중 + «닿은» 회(사유 없는 500)만 「1~3초」를 약속한다.
    expect(
      mockResetThrownToast(new Error('/api/instances/7/reset-mock → 500: '), true).warning,
    ).toContain('1~3초')
  })

  it('서버가 사유를 준 회는 계좌 상태와 무관하게 종전 그대로다(§178)', () => {
    const e = new Error('/api/instances/7/reset-mock → 400: {"detail":"실계좌는 초기화할 수 없습니다"}')
    for (const running of [true, false, null, undefined]) {
      const t = mockResetThrownToast(e, running)
      expect(t.known).toBe(true)
      expect(t.warning).toBeNull()
      expect(t.body).toBe(`${MOCK_RESET_FAIL_PREFIX}실계좌는 초기화할 수 없습니다`)
    }
  })
})

/**
 * ★닿지 못한 회에 «1~3초 뒤 채워진다» 를 약속하지 않는다
 *  (2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ · 소스로 셌다 · 추측 0건)★
 *
 * 고치기 전에는 한 토스트가 이렇게 나갔다 ::
 *   본문   「서버에 연결하지 못했습니다 — 인터넷 연결이 끊겼거나 …」
 *   행동 줄 「… 「평가금액」 칸을 확인해 주세요 — 가동 중이라 1~3초 뒤 서버가 잰
 *            값으로 다시 채워집니다.」
 * 그 칸을 채우는 곳은 백엔드 스냅샷 하나뿐이고(`instance_sync_engine` →
 * `hooks/useBackendWS.ts`) — 방금 못 닿은 그 서버다. 게다가 같은 회에
 * `clearedMockResetStale` 이 그 칸을 **비운다**(`mockResetStale.ts`). 고객은
 * 「1~3초」를 믿고 영영 「아직 받지 못했습니다」인 칸을 들여다봤다.
 */
describe('닿지 못한 회에는 «언제 채워지는가» 를 약속하지 않는다', () => {
  const UNREACHED: unknown[] = [new TypeError('Failed to fetch'), new Error(POST_TIMEOUT)]

  it('가동 중이어도 「1~3초」를 적지 않는다 — 채우는 곳이 방금 못 닿은 그 서버다', () => {
    for (const e of UNREACHED) {
      const t = mockResetThrownToast(e, true)
      expect(t.warning).not.toContain('1~3초')
      expect(t.warning).toContain('서버에 다시 닿은 뒤에 채워집니다')
    }
  })

  it('멈춘 계좌는 «다시 닿아 [▶ 시작]» 이 순서다 — 지금 눌러도 그 버튼이 안 닿는다', () => {
    for (const e of UNREACHED) {
      const t = mockResetThrownToast(e, false)
      expect(t.warning).toContain('서버에 다시 닿아')
      expect(t.warning).toContain(DEFAULT_START_LABEL)
    }
  })

  it('계좌 상태를 모르는 회도 마찬가지다 — 그래도 「1~3초」는 없다', () => {
    for (const e of UNREACHED) {
      expect(mockResetThrownToast(e).warning).not.toContain('1~3초')
    }
  })

  it('★한 토스트 안에서 앞뒤가 어긋나지 않는다★ 본문이 «못 닿았다» 면 행동 줄도 그렇다', () => {
    const t = mockResetThrownToast(new TypeError('Failed to fetch'), true)
    expect(t.body).toBe(NETWORK_FAIL_REASON)
    expect(`${t.body} ${t.warning}`).not.toContain('1~3초')
  })

  it('★닿은 회는 한 글자도 안 바뀐다(§178)★ 사유 없는 500 은 백엔드가 답을 준 회다', () => {
    const t = mockResetThrownToast(new Error('/api/instances/7/reset-mock → 500: '), true)
    expect(t.warning).toBe(mockResetUnknownAction(true))
    expect(t.warning).toContain('1~3초')
  })

  it('★분명한 실패도 한 글자도 안 바뀐다★ 400 거절에는 행동 줄 자체가 없다', () => {
    const t = mockResetThrownToast(
      new Error('/api/instances/7/reset-mock → 400: {"detail":"실계좌는 초기화할 수 없습니다"}'),
      true,
    )
    expect(t.warning).toBeNull()
  })
})
