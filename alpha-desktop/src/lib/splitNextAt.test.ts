import { describe, it, expect } from 'vitest'
import { splitNextAtNote } from './splitNextAt'

/**
 * `splitNextAtNote` — 분할 진행 중 「다음 조각이 언제」 한 줄.
 *
 * 시각 문자열은 **offset 없는 ISO** 를 주로 쓴다 — 서버 컬럼이 naive `TIMESTAMP` 고
 * 엔진이 UTC 를 넣으므로(`_due` 가 `tzinfo is None` 을 UTC 로 읽는 그대로다) 그게
 * 운영에서 실제로 오는 꼴이다.
 */
describe('splitNextAtNote — 그리는 회', () => {
  it('분할매수 1/3 체결 뒤 — 다음 조각 번호와 KST 시각을 적는다', () => {
    expect(
      splitNextAtNote({
        status: 'entering',
        splitNextAt: '2026-10-03T05:05:00', // UTC → KST 14:05
        splitBuyDone: 1,
        splitBuyCount: 3,
      }),
    ).toBe('남은 분할매수 조각(2/3)은 10/03 14:05 KST 부터 이어집니다.')
  })

  it('분할매도도 같은 꼴 — 낱말만 갈린다', () => {
    expect(
      splitNextAtNote({
        status: 'exiting',
        splitNextAt: '2026-10-03T05:05:00',
        splitSellDone: 1,
        splitSellCount: 2,
      }),
    ).toBe('남은 분할매도 조각(2/2)은 10/03 14:05 KST 부터 이어집니다.')
  })

  it('offset 이 붙어 와도 같은 시각을 적는다(+09:00)', () => {
    expect(
      splitNextAtNote({
        status: 'entering',
        splitNextAt: '2026-10-03T14:05:00+09:00',
        splitBuyDone: 1,
        splitBuyCount: 3,
      }),
    ).toContain('10/03 14:05 KST')
  })

  it('공백으로 끊긴 꼴도 읽는다(서버가 낼 수 있는 꼴)', () => {
    expect(
      splitNextAtNote({
        status: 'entering',
        splitNextAt: '2026-10-03 05:05:00',
        splitBuyDone: 0,
        splitBuyCount: 3,
      }),
    ).toBe('남은 분할매수 조각(1/3)은 10/03 14:05 KST 부터 이어집니다.')
  })

  it('휴장을 건너 며칠 뒤로 밀린 회 — 날짜가 함께 선다', () => {
    expect(
      splitNextAtNote({
        status: 'entering',
        splitNextAt: '2026-10-06T00:00:00', // KST 10/06 09:00
        splitBuyDone: 1,
        splitBuyCount: 3,
      }),
    ).toBe('남은 분할매수 조각(2/3)은 10/06 09:00 KST 부터 이어집니다.')
  })
})

describe('splitNextAtNote — 침묵해야 하는 회(§178)', () => {
  it('분할이 도는 상태가 아니면 0글자 — 감시중·보유중·일시정지·종료 전부', () => {
    for (const status of ['pending_entry', 'entered', 'paused', 'exited', 'expired', 'cancelled', '']) {
      expect(
        splitNextAtNote({
          status,
          splitNextAt: '2026-10-03T05:05:00',
          splitBuyDone: 1,
          splitBuyCount: 3,
          splitSellDone: 1,
          splitSellCount: 3,
        }),
      ).toBe('')
    }
  })

  it('분할을 안 쓴 전략(count <= 1)은 0글자', () => {
    for (const count of [1, 0, -2]) {
      expect(
        splitNextAtNote({
          status: 'entering',
          splitNextAt: '2026-10-03T05:05:00',
          splitBuyDone: 0,
          splitBuyCount: count,
        }),
      ).toBe('')
    }
  })

  it('구버전 서버 — 조각 수를 안 주면 0 으로 가정하지 않고 0글자', () => {
    expect(
      splitNextAtNote({ status: 'entering', splitNextAt: '2026-10-03T05:05:00', splitBuyCount: 3 }),
    ).toBe('')
    expect(
      splitNextAtNote({ status: 'entering', splitNextAt: '2026-10-03T05:05:00', splitBuyDone: 1 }),
    ).toBe('')
  })

  it('시각을 안 주거나 못 읽으면 0글자 — 조각 수만 되풀이하지 않는다', () => {
    for (const at of [undefined, null, '', '   ', '어제', 'not-a-date']) {
      expect(
        splitNextAtNote({ status: 'entering', splitNextAt: at, splitBuyDone: 1, splitBuyCount: 3 }),
      ).toBe('')
    }
  })

  it('남은 조각이 없으면 0글자 — 엔진도 그 회에 이 칸을 비운다', () => {
    expect(
      splitNextAtNote({
        status: 'entering',
        splitNextAt: '2026-10-03T05:05:00',
        splitBuyDone: 3,
        splitBuyCount: 3,
      }),
    ).toBe('')
  })

  it('수가 숫자로 읽히지 않으면 0글자', () => {
    expect(
      splitNextAtNote({
        status: 'entering',
        splitNextAt: '2026-10-03T05:05:00',
        splitBuyDone: Number.NaN,
        splitBuyCount: 3,
      }),
    ).toBe('')
    expect(
      splitNextAtNote({
        status: 'entering',
        splitNextAt: '2026-10-03T05:05:00',
        splitBuyDone: 1,
        splitBuyCount: Number.POSITIVE_INFINITY,
      }),
    ).toBe('')
  })

  it('매수 갈래는 매도 칸을 보지 않는다(그 반대도)', () => {
    expect(
      splitNextAtNote({
        status: 'entering',
        splitNextAt: '2026-10-03T05:05:00',
        splitSellDone: 1,
        splitSellCount: 3,
      }),
    ).toBe('')
    expect(
      splitNextAtNote({
        status: 'exiting',
        splitNextAt: '2026-10-03T05:05:00',
        splitBuyDone: 1,
        splitBuyCount: 3,
      }),
    ).toBe('')
  })
})

/**
 * ★유효기간이 지난 회 — 「다음 조각」 은 ⟪영영 나가지 않을 조각⟫ 의 약속이었다★
 *
 * 엔진의 자동 만료 문은 `status == "pending_entry"` 인 회에만 열려
 * (`scheduled_strategy_engine.py:4296`) 분할매수 중(`entering`)인 전략은 유효기간이
 * 지나도 status 가 안 바뀐다. 그런데 그 회에 `_expired_blocks_buy`(`:2133`)가
 * `_split_buy_tranche`(`:3620`) 맨 앞에서 ★조각을 전부 막는다★ — 그래서 시각을
 * 적으면 거짓이다. 바로 아래 형제 줄(`lib/scheduledExpiredHolding`)이 그 사실을
 * 이미 적으므로 이 줄은 **침묵한다**(같은 사실을 두 번 말하지 않는다).
 *
 * ★분할매도는 그대로 적는다★ 그 문이 걸린 자리는 진입 `:2335`·차수 추가매수
 * `:3128`·분할매수 `:3620` ★셋뿐★ 이고 분할매도에는 0건이다 — 만료됐다고 보유분
 * 청산을 멈추는 쪽이 더 위험하다는 그 함수의 머리말 그대로다.
 */
describe('유효기간이 지난 전략 — 분할매수만 침묵한다', () => {
  //: 다음 조각 시각(10/03 14:05 KST)보다 «뒤» 를 지금으로 둔다 — 만료 판정이
  //:   조각 시각 판정과 섞이지 않는 것을 보려고 둘을 떼어 적는다.
  const NOW = new Date('2026-10-10T00:00:00Z')

  it('만료된 분할매수 — 시각을 약속하지 않는다(0픽셀)', () => {
    expect(
      splitNextAtNote(
        {
          status: 'entering',
          splitNextAt: '2026-10-03T05:05:00',
          splitBuyDone: 1,
          splitBuyCount: 3,
          expiresAt: '2026-10-05T06:30:00',
        },
        NOW,
      ),
    ).toBe('')
  })

  it('만료 시각 «정각» 도 지난 것으로 센다 — 엔진의 `<` 비교와 같은 경계다', () => {
    const exp = '2026-10-05T06:30:00'
    expect(
      splitNextAtNote(
        {
          status: 'entering',
          splitNextAt: '2026-10-03T05:05:00',
          splitBuyDone: 1,
          splitBuyCount: 3,
          expiresAt: exp,
        },
        new Date(`${exp}Z`),
      ),
    ).toBe('')
  })

  it('아직 안 지난 분할매수 — 종전 그대로 적는다', () => {
    expect(
      splitNextAtNote(
        {
          status: 'entering',
          splitNextAt: '2026-10-03T05:05:00',
          splitBuyDone: 1,
          splitBuyCount: 3,
          expiresAt: '2026-10-31T06:30:00',
        },
        NOW,
      ),
    ).toBe('남은 분할매수 조각(2/3)은 10/03 14:05 KST 부터 이어집니다.')
  })

  it('★만료된 분할매도는 적는다★ — 그 문은 매수만 막는다', () => {
    expect(
      splitNextAtNote(
        {
          status: 'exiting',
          splitNextAt: '2026-10-03T05:05:00',
          splitSellDone: 1,
          splitSellCount: 2,
          expiresAt: '2026-10-05T06:30:00',
        },
        NOW,
      ),
    ).toBe('남은 분할매도 조각(2/2)은 10/03 14:05 KST 부터 이어집니다.')
  })

  it('칸이 없거나 못 읽는 유효기간은 막지 않는다 — 엔진이 그 값에 입을 다무는 그대로다', () => {
    const base = {
      status: 'entering',
      splitNextAt: '2026-10-03T05:05:00',
      splitBuyDone: 1,
      splitBuyCount: 3,
    } as const
    const want = '남은 분할매수 조각(2/3)은 10/03 14:05 KST 부터 이어집니다.'
    expect(splitNextAtNote({ ...base }, NOW)).toBe(want)
    expect(splitNextAtNote({ ...base, expiresAt: null }, NOW)).toBe(want)
    expect(splitNextAtNote({ ...base, expiresAt: '  ' }, NOW)).toBe(want)
    expect(splitNextAtNote({ ...base, expiresAt: '어제' }, NOW)).toBe(want)
  })

  it('`now` 를 안 넘기면 지금으로 잰다 — 화면은 인자 없이 부른다', () => {
    const past = new Date(Date.now() - 60_000).toISOString()
    const future = new Date(Date.now() + 86_400_000).toISOString()
    const base = {
      status: 'entering',
      splitNextAt: '2026-10-03T05:05:00',
      splitBuyDone: 1,
      splitBuyCount: 3,
    } as const
    expect(splitNextAtNote({ ...base, expiresAt: past })).toBe('')
    expect(splitNextAtNote({ ...base, expiresAt: future })).toBe(
      '남은 분할매수 조각(2/3)은 10/03 14:05 KST 부터 이어집니다.',
    )
  })
})
