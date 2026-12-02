import { describe, it, expect } from 'vitest';
import {
  canResetMockInstance,
  DEFAULT_START_LABEL,
  DEFAULT_STOP_LABEL,
  isDbBackedMockAccount,
  mockResetConfirmText,
  mockResetUnknownText,
  mockResetVerdict,
} from './mockResetVerdict'

describe('canResetMockInstance — 실계좌에는 아예 그리지 않는다', () => {
  it('모의투자 계좌 + 백엔드 번호가 있을 때만 참', () => {
    expect(canResetMockInstance({ isMock: true, backendId: 12 })).toBe(true)
  })
  it('실계좌는 거짓 — 눌러도 백엔드가 400 으로 막는 버튼을 그리지 않는다', () => {
    expect(canResetMockInstance({ isMock: false, backendId: 12 })).toBe(false)
  })
  it('is_mock 을 모르면(옛 서버·미하이드레이트) 실계좌로 본다', () => {
    expect(canResetMockInstance({ backendId: 12 })).toBe(false)
    expect(canResetMockInstance({ isMock: null, backendId: 12 })).toBe(false)
  })
  it('백엔드 번호가 없으면 부를 경로가 없다', () => {
    expect(canResetMockInstance({ isMock: true })).toBe(false)
    expect(canResetMockInstance({ isMock: true, backendId: null })).toBe(false)
  })
  it('계좌 자체가 없으면 거짓', () => {
    expect(canResetMockInstance(null)).toBe(false)
    expect(canResetMockInstance(undefined)).toBe(false)
  })
})

describe('mockResetConfirmText — 지워지는 것을 백엔드와 같게 적는다', () => {
  it('예수금 액수·지워지는 것·되살릴 수 없음을 말한다', () => {
    const t = mockResetConfirmText('테스트계좌', false)
    expect(t).toContain('테스트계좌')
    expect(t).toContain('10,000,000원')
    expect(t).toContain('보유 종목')
    expect(t).toContain('되살릴 수 없습니다')
  })
  it('이름이 비면 지어내지 않고 「이 계좌」로 부른다', () => {
    expect(mockResetConfirmText('   ', false)).toContain('이 계좌')
  })
  it('멈춰 있으면 실행중 경고를 붙이지 않는다', () => {
    expect(mockResetConfirmText('A', false)).not.toContain('실행중입니다')
  })
  it('가동 중이면 「멈추지 않는다」를 반드시 말한다 — §178', () => {
    const t = mockResetConfirmText('A', true)
    expect(t).toContain('실행중입니다')
    expect(t).toContain('멈추지 않고')
    expect(t).toContain('[⏹ 중지]')
  })
})

describe('mockResetVerdict — 예외가 안 났다고 성공으로 읽지 않는다', () => {
  it('ok:true 면 서버가 준 message 를 그대로 쓴다', () => {
    const v = mockResetVerdict({ ok: true, message: '모의투자 state 리셋 완료 — 잔고 10,000,000원' }, 'instanceList')
    expect(v.reset).toBe(true)
    expect(v.text).toBe('모의투자 state 리셋 완료 — 잔고 10,000,000원')
  })
  it('ok:true 인데 message 가 없으면 지어내지 않고 사실만 말한다', () => {
    const v = mockResetVerdict({ ok: true }, 'instanceList')
    expect(v.reset).toBe(true)
    expect(v.text).toContain('되돌렸습니다')
  })
  it('ok:false 는 되돌린 것으로 읽지 않는다', () => {
    const v = mockResetVerdict({ ok: false, message: '실거래 인스턴스는 리셋할 수 없습니다.' }, 'instanceList')
    expect(v.reset).toBe(false)
    expect(v.text).toContain('실거래 인스턴스는 리셋할 수 없습니다.')
  })
  it('빈 응답·모르는 응답은 모른다고 말한다', () => {
    for (const res of [null, undefined, {}, { ok: 'yes' }]) {
      const v = mockResetVerdict(res as never, 'instanceList')
      expect(v.reset).toBe(false)
      expect(v.text).toContain('알 수 없습니다')
    }
  })
})

// ── 폰에서 더해진 것 — 멈추라고 가리키는 버튼 이름은 앱마다 다르다 ──────────────
// (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ) 폰의 모의투자 매매 화면에는 [⏹ 중지] 가 없다. 기본값을
// 그대로 쓰면 없는 버튼을 누르라고 안내하게 된다.
describe('mockResetConfirmText — 멈출 자리는 그 앱에 실제로 있는 것을 가리킨다', () => {
  it('폰은 자기 자리를 넣어 말한다', () => {
    const t = mockResetConfirmText('A', true, '인스턴스 화면의 [중지]');
    expect(t).toContain('인스턴스 화면의 [중지]');
    expect(t).not.toContain('[⏹ 중지]');
  });
  it('가동 중인 «코인» 모의 계좌에는 「멈춘 뒤 되돌려라」고 말하지 않는다 — ᵈʳᵛ-a⁴', () => {
    const t = mockResetConfirmText('A', true, DEFAULT_STOP_LABEL, 'crypto')
    // 실행중 사실은 그대로 말한다.
    expect(t).toContain('실행중입니다')
    expect(t).toContain('멈추지 않고')
    // ★거꾸로 시키던 그 말만 사라진다★
    expect(t).not.toContain('멈춘 뒤 되돌리려면')
    expect(t).toContain('멈춰 있는 동안에는 되돌릴 수 없으므로')
    expect(t).toContain('되돌린 뒤에 멈춰 주세요.')
    expect(t).toContain(DEFAULT_STOP_LABEL)
  });
  // ★멈춰 있는 코인 계좌는 «지워진다»고 약속하면 안 된다 — ᵈʳᵛ-a⁴ᵃ★
  //   그 회에 라우트는 지우기 **전에** 거절한다(`instances.py:2052`).
  it('멈춰 있는 코인 계좌에는 지워진다고 약속하지 않는다 — ᵈʳᵛ-a⁴ᵃ', () => {
    const t = mockResetConfirmText('A', false, DEFAULT_STOP_LABEL, 'crypto')
    // 일어나지 않을 세 가지를 하나도 말하지 않는다.
    expect(t).not.toContain('보유 종목과 주문 내역이 모두 지워지고')
    expect(t).not.toContain('10,000,000원')
    expect(t).not.toContain('되살릴 수 없습니다')
    // 대신 일어나는 일과 되는 길을 말한다(백엔드가 이미 하는 그 말이다).
    expect(t).toContain('지금 멈춰 있어 되돌릴 수 없습니다')
    expect(t).toContain('지워지지 않습니다')
    expect(t).toContain(DEFAULT_START_LABEL)
    expect(t).toContain('다시 [초기화] 를 눌러 주세요')
    // 멈춰 있는 회에 멈추라고 하지 않는다.
    expect(t).not.toContain('실행중입니다')
  });
  it('멈춰 있어도 코인이 아니면 종전과 글자 하나 다르지 않다', () => {
    const before = mockResetConfirmText('A', false)
    expect(mockResetConfirmText('A', false, DEFAULT_STOP_LABEL, 'stock')).toBe(before)
    expect(mockResetConfirmText('A', false, DEFAULT_STOP_LABEL, undefined)).toBe(before)
  });
  it('가리킬 [시작] 은 그 앱에 실제로 있는 것을 쓴다 — 빈 값이면 기본값', () => {
    expect(mockResetConfirmText('A', false, DEFAULT_STOP_LABEL, 'crypto', '인스턴스 화면의 [시작]'))
      .toContain('인스턴스 화면의 [시작]')
    expect(mockResetConfirmText('A', false, DEFAULT_STOP_LABEL, 'crypto', '   '))
      .toContain(DEFAULT_START_LABEL)
  });
  it('이름이 비면 여기서도 지어내지 않고 「이 계좌」로 부른다', () => {
    expect(mockResetConfirmText('  ', false, DEFAULT_STOP_LABEL, 'crypto')).toContain('이 계좌')
  });
  it('코인이 아닌 자산군·모르는 회는 종전 그대로다', () => {
    const before = mockResetConfirmText('A', true)
    expect(mockResetConfirmText('A', true, DEFAULT_STOP_LABEL, 'stock')).toBe(before)
    expect(mockResetConfirmText('A', true, DEFAULT_STOP_LABEL, undefined)).toBe(before)
    expect(before).toContain('멈춘 뒤 되돌리려면')
  });
  it('isDbBackedMockAccount 는 백엔드와 같은 자산군만 집는다', () => {
    expect(isDbBackedMockAccount('crypto')).toBe(true)
    expect(isDbBackedMockAccount(' CRYPTO ')).toBe(true)
    expect(isDbBackedMockAccount('stock')).toBe(false)
    expect(isDbBackedMockAccount(null)).toBe(false)
    expect(isDbBackedMockAccount(undefined)).toBe(false)
  });
  it('안 주면 PC 와 같은 기본값이다 — 두 앱의 말이 갈리지 않게', () => {
    expect(mockResetConfirmText('A', true)).toContain('[⏹ 중지]');
  });
  it('빈 문자열을 줘도 자리를 비운 채 말하지 않는다', () => {
    expect(mockResetConfirmText('A', true, '   ')).toContain('[⏹ 중지]');
  });
  it('멈춰 있으면 어느 쪽이든 멈추라는 말을 하지 않는다', () => {
    expect(mockResetConfirmText('A', false, '인스턴스 화면의 [중지]')).not.toContain('중지');
  });
});

// ── 계좌 카드에 올린 뒤 지켜야 하는 것 ────────────────────────────────────────
// (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ¹·ᵐ³ᵃ²) 종전에 폰에서 되돌리는 유일한 길이던 모의투자 «매매»
// 화면은 `i.is_mock && i.asset_class === 'stock'` 으로 걸러서, 코인·해외주식 모의
// 계좌는 되돌릴 자리가 0곳이었다. 계좌 카드로 올리면서 그 필터를 함께 들고 오지
// 않았다 — 판정은 자산군을 보지 않는다(PC 와 같다). 그 사실을 여기 못 박아 둔다.
describe('canResetMockInstance — 자산군을 가리지 않는다(폰 계좌 카드)', () => {
  it('국내주식이 아닌 모의 계좌에도 그린다', () => {
    // 화면은 이 판정 하나로 버튼을 그린다. 자산군은 인자에 아예 없다.
    expect(canResetMockInstance({ isMock: true, backendId: 7 })).toBe(true);
  });
  it('백엔드도 자산군을 안 본다 — is_mock 만 본다(`instances.py:1194`)', () => {
    // 즉 화면이 자산군으로 더 좁히면 백엔드가 해 주는 일을 고객이 못 하게 된다.
    expect(canResetMockInstance({ isMock: true, backendId: 1 })).toBe(true);
    expect(canResetMockInstance({ isMock: false, backendId: 1 })).toBe(false);
  });
});

/**
 * ★멈춰 있는 모의 계좌에 «막다른 칸» 을 짚던 자리 (2026-09-25 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹)★
 * 「평가」·「총자산」을 채우는 곳은 백엔드 스냅샷 하나뿐이고 그 엔진은
 * `status IN ('running','paused')` 만 돈다 — 멈춘 계좌에서는 무엇을 눌러도
 * 그 칸이 다시 안 채워진다. PC 는 이미 갈랐고 폰만 안 갈랐다.
 */
describe('«모름» 갈래가 짚는 칸이 채워지는가 — 계좌 상태로 갈린다', () => {
  it('멈춘 계좌에는 «확인해 주세요» 를 앞세우지 않고, 되는 길을 적는다', () => {
    const t = mockResetUnknownText('instanceList', 'unknown', false)
    expect(t).toContain('멈춰 있는 동안에는 서버가 채우지 않습니다')
    expect(t).toContain('[시작]')
    // 낡은 숫자를 지금 값처럼 가리키지 않는다
    expect(t).not.toContain('「평가」를 확인해 주세요.')
  })

  it('멈춘 계좌에서도 «누를 수 있는» 버튼을 짚는다 — 모의투자 매매 화면에는 [시작] 이 0곳이다', () => {
    expect(mockResetUnknownText('mockTrading', 'unknown', false)).toContain('인스턴스 화면의 [시작]')
    expect(mockResetUnknownText('instanceList', 'unknown', false)).not.toContain('인스턴스 화면의')
  })

  it('가동 중이면 언제 채워지는지까지 적는다', () => {
    const t = mockResetUnknownText('instanceList', 'unknown', true)
    expect(t).toContain('이 계좌 카드의 「평가」를 확인해 주세요.')
    expect(t).toContain('가동 중이라 1~3초 뒤 서버가 잰 값으로 다시 채워집니다.')
  })

  it('상태를 안 넘기면 종전과 한 글자도 다르지 않다(§178 — 모르면 단정하지 않는다)', () => {
    expect(mockResetUnknownText('instanceList')).toBe(mockResetUnknownText('instanceList', 'unknown', null))
    expect(mockResetUnknownText('instanceList')).toContain('이 계좌 카드의 「평가」를 확인해 주세요.')
    expect(mockResetUnknownText('instanceList')).not.toContain('가동 중이라')
    expect(mockResetUnknownText('instanceList')).not.toContain('멈춰 있는 동안')
  })

  it('다시 읽기가 실패한 회는 상태와 무관하게 칸을 아예 안 짚는다', () => {
    for (const r of [false, true, null] as const) {
      const t = mockResetUnknownText('instanceList', 'failed', r)
      expect(t).toContain('되돌리기 전 값일 수 있습니다')
      expect(t).not.toContain('확인해 주세요')
    }
  })

  it('다시 읽은 회에도 멈춰 있으면 그 사실을 함께 말한다', () => {
    const t = mockResetUnknownText('instanceList', 'ok', false)
    expect(t).toContain('앱이 방금 다시 읽었습니다.')
    expect(t).toContain('멈춰 있는 동안에는 서버가 채우지 않습니다')
  })

  it('서버가 사유를 준 회는 계좌 상태와 무관하게 그 사유만 나간다', () => {
    const v = mockResetVerdict({ ok: false, message: '실거래 인스턴스는 리셋할 수 없습니다.' }, 'instanceList', 'ok', false)
    expect(v.reset).toBe(false)
    expect(v.text).toBe('되돌리지 못했습니다 — 실거래 인스턴스는 리셋할 수 없습니다.')
  })

  it('mockResetVerdict 가 그 상태를 그대로 넘긴다', () => {
    expect(mockResetVerdict({ ok: false }, 'instanceList', 'unknown', false).text)
      .toBe(mockResetUnknownText('instanceList', 'unknown', false))
  })
})
