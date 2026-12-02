import { describe, it, expect } from 'vitest'
import { bridgeServerKindNote, bridgeLinkLost } from './bridgeServerKindNote'
import { parseBridgeBalance } from './bridgeBalance'

describe('bridgeServerKindNote — 「체결」 표가 어느 서버의 체결인지 말한다', () => {
  it('모의투자면 실제 매매가 아니라고 말한다', () => {
    const n = bridgeServerKindNote('mock')
    expect(n).not.toBeNull()
    expect(n!.text).toContain('모의투자')
    expect(n!.text).toContain('실제 매매가 아닙니다')
    // 색을 경고로 올리는 것은 실서버일 때다 — 모의는 경고가 아니다.
    expect(n!.live).toBe(false)
  })

  it('실서버면 실제 매매라고 말한다', () => {
    const n = bridgeServerKindNote('real')
    expect(n).not.toBeNull()
    expect(n!.text).toContain('실서버')
    expect(n!.text).toContain('실제 매매입니다')
    expect(n!.live).toBe(true)
  })

  it('★모르면 아무 말도 하지 않는다★ — 옛 브리지(값 없음)는 종전 화면 그대로다', () => {
    expect(bridgeServerKindNote(null)).toBeNull()
  })

  it('두 문구가 서로 다르다 — 같은 말이면 고객이 구분할 수 없다', () => {
    expect(bridgeServerKindNote('mock')!.text).not.toBe(bridgeServerKindNote('real')!.text)
  })

  it('표를 안 적으면 종전 「체결」 문구 그대로다 — 기존 호출부가 안 바뀐다', () => {
    expect(bridgeServerKindNote('mock')).toEqual(bridgeServerKindNote('mock', 'filled'))
    expect(bridgeServerKindNote('real')).toEqual(bridgeServerKindNote('real', 'filled'))
  })
})

describe('bridgeServerKindNote — 「잔고」·「미체결」 표(조각 ⓐ-3ᵖ³⁸ᵈ³)', () => {
  const TABLES = ['filled', 'pending', 'balance'] as const

  it('★모르면 세 표 모두 아무 말도 하지 않는다★ — 옛 브리지는 종전 화면 그대로다', () => {
    for (const table of TABLES) expect(bridgeServerKindNote(null, table)).toBeNull()
  })

  it('잔고는 체결이 아니라 «가진 돈» 으로 말한다', () => {
    const mock = bridgeServerKindNote('mock', 'balance')!
    expect(mock.text).toContain('모의투자')
    expect(mock.text).toContain('실제 자산이 아닙니다')
    // 잔고 밑에 「이 체결은…」이 붙으면 무슨 말인지 모른다.
    expect(mock.text).not.toContain('체결')
    expect(mock.live).toBe(false)

    const real = bridgeServerKindNote('real', 'balance')!
    expect(real.text).toContain('실서버')
    expect(real.text).toContain('실계좌')
    expect(real.live).toBe(true)
  })

  it('미체결은 «아직 안 오간 돈» 으로 말한다 — 체결 문구를 그대로 쓰지 않는다', () => {
    const mock = bridgeServerKindNote('mock', 'pending')!
    expect(mock.text).toContain('모의투자')
    expect(mock.text).toContain('돈이 오가지 않습니다')
    expect(mock.live).toBe(false)

    const real = bridgeServerKindNote('real', 'pending')!
    expect(real.text).toContain('실서버')
    expect(real.text).toContain('실제로 돈이 오갑니다')
    expect(real.live).toBe(true)
  })

  it('세 표의 문구가 서로 다르다 — 돌려 쓰면 고객이 어느 표를 읽는지 모른다', () => {
    for (const kind of ['mock', 'real'] as const) {
      const texts = TABLES.map((t) => bridgeServerKindNote(kind, t)!.text)
      expect(new Set(texts).size).toBe(TABLES.length)
    }
  })

  it('★`live` 는 표가 아니라 서버가 정한다★ — 색을 경고로 올리는 근거는 실계좌 하나다', () => {
    for (const table of TABLES) {
      expect(bridgeServerKindNote('real', table)!.live).toBe(true)
      expect(bridgeServerKindNote('mock', table)!.live).toBe(false)
    }
  })

  it('어느 표든 «어느 서버에 로그인해 있는지» 를 먼저 말한다', () => {
    for (const table of TABLES) {
      expect(bridgeServerKindNote('mock', table)!.text).toContain('키움 모의투자 서버에 로그인해 있습니다')
      expect(bridgeServerKindNote('real', table)!.text).toContain('키움 실서버에 로그인해 있습니다')
    }
  })
})

describe('parseBridgeBalance — 브리지가 싣는 server_kind', () => {
  it('snake_case 로 온 값을 읽는다', () => {
    expect(parseBridgeBalance({ ok: true, server_kind: 'mock' }).serverKind).toBe('mock')
    expect(parseBridgeBalance({ ok: true, server_kind: 'real' }).serverKind).toBe('real')
  })

  it('camelCase 도 받는다 — 브리지 버전이 섞여 돌아다닌다', () => {
    expect(parseBridgeBalance({ ok: true, serverKind: 'real' }).serverKind).toBe('real')
  })

  it('★키가 없으면 null★ — 이 값을 안 싣는 옛 브리지가 고객 PC 에 섞여 있다', () => {
    expect(parseBridgeBalance({ ok: true, deposit: 1000 }).serverKind).toBeNull()
  })

  it('★모르는 값을 실서버로 채우지 않는다★', () => {
    // 브리지가 이미 걸러 보내지만(`server_kind.py`), 여기서도 아는 값 둘만 받는다.
    for (const v of ['', ' ', '1', 'REAL', 0, 1, true, null, {}]) {
      expect(parseBridgeBalance({ ok: true, server_kind: v }).serverKind).toBeNull()
    }
  })

  it('다른 칸을 건드리지 않는다 — 값이 있어도 없어도 잔고 판정은 그대로다', () => {
    const withKind = parseBridgeBalance({ ok: true, deposit: 500, holdings: [], server_kind: 'mock' })
    const without = parseBridgeBalance({ ok: true, deposit: 500, holdings: [] })
    expect(withKind.deposit).toBe(without.deposit)
    expect(withKind.positions).toEqual(without.positions)
    expect(withKind.marketClosed).toBe(without.marketClosed)
    expect(withKind.marketSession).toBe(without.marketSession)
  })
})

describe('bridgeServerKindNote — 브리지가 끊긴 회는 «지금» 이라 하지 않는다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹)', () => {
  const TABLES = ['filled', 'pending', 'balance'] as const
  const LOST = ['bridge_down', 'not_connected'] as const
  const ALIVE = ['no_data', 'deposit_missing'] as const

  it('★사정을 안 넘기면 종전과 한 글자도 다르지 않다★ — 기존 호출부가 안 바뀐다', () => {
    for (const kind of ['mock', 'real'] as const) {
      for (const table of TABLES) {
        expect(bridgeServerKindNote(kind, table, null)).toEqual(bridgeServerKindNote(kind, table))
        expect(bridgeServerKindNote(kind, table)!.stale).toBe(false)
      }
    }
  })

  it('브리지가 안 떠 있거나 키움 로그인이 풀린 회는 «마지막으로 확인했을 때» 로 말한다', () => {
    for (const reason of LOST) {
      for (const table of TABLES) {
        const mock = bridgeServerKindNote('mock', table, reason)!
        expect(mock.stale).toBe(true)
        expect(mock.text).toContain('마지막으로 확인했을 때')
        // 현재를 단언하던 문구가 남아 있으면 안 고친 것이다.
        expect(mock.text).not.toContain('지금 브리지는')
        expect(mock.text).toContain('서버가 바뀌었는지 알 수 없습니다')

        const real = bridgeServerKindNote('real', table, reason)!
        expect(real.stale).toBe(true)
        expect(real.text).not.toContain('지금 브리지는')
      }
    }
  })

  it('★브리지가 `ok` 로 답한 회는 그대로 현재형이다★ — 기다리는 중을 끊긴 것으로 만들지 않는다', () => {
    for (const reason of ALIVE) {
      for (const table of TABLES) {
        expect(bridgeServerKindNote('mock', table, reason)).toEqual(bridgeServerKindNote('mock', table))
        expect(bridgeServerKindNote('real', table, reason)).toEqual(bridgeServerKindNote('real', table))
      }
    }
  })

  it('★표에 뜬 값이 어느 서버의 것인지는 그대로 말한다★ — 끊겼다고 표 문구를 잃지 않는다', () => {
    for (const reason of LOST) {
      expect(bridgeServerKindNote('mock', 'balance', reason)!.text).toContain('실제 자산이 아닙니다')
      expect(bridgeServerKindNote('real', 'balance', reason)!.text).toContain('실제 자산입니다')
      expect(bridgeServerKindNote('mock', 'filled', reason)!.text).toContain('실제 매매가 아닙니다')
      expect(bridgeServerKindNote('real', 'pending', reason)!.text).toContain('실제로 돈이 오갑니다')
    }
  })

  it('★모르면 끊겨도 아무 말도 하지 않는다★ — 옛 브리지는 종전 화면 그대로다', () => {
    for (const reason of LOST) {
      for (const table of TABLES) expect(bridgeServerKindNote(null, table, reason)).toBeNull()
    }
  })

  it('★`live` 는 끊겨도 서버가 정한다★ — 실계좌 경고는 연결이 끊겼다고 내려가지 않는다', () => {
    for (const reason of LOST) {
      for (const table of TABLES) {
        expect(bridgeServerKindNote('real', table, reason)!.live).toBe(true)
        expect(bridgeServerKindNote('mock', table, reason)!.live).toBe(false)
      }
    }
  })

  it('bridgeLinkLost — 「못 본다」는 두 사정뿐이다', () => {
    expect(bridgeLinkLost('bridge_down')).toBe(true)
    expect(bridgeLinkLost('not_connected')).toBe(true)
    expect(bridgeLinkLost('no_data')).toBe(false)
    expect(bridgeLinkLost('deposit_missing')).toBe(false)
    expect(bridgeLinkLost(null)).toBe(false)
    expect(bridgeLinkLost(undefined)).toBe(false)
  })
})
