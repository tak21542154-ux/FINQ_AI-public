import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  cryptoStrategyCycleError,
  CRYPTO_CYCLE_ERROR_HEAD,
  CRYPTO_CYCLE_ERROR_MARK,
  CRYPTO_CYCLE_ERROR_MAX,
} from './cryptoStrategyCycleError'
import { parseCryptoStrategies } from './cryptoStrategyList'

describe('cryptoStrategyCycleError — 도는 전략이 회차를 건너뛴 것을 말한다', () => {
  it('실행중이고 사유가 있으면 표식과 전문을 낸다', () => {
    const n = cryptoStrategyCycleError(true, false, 'Upbit API error: invalid access key')!
    expect(n.mark).toBe(CRYPTO_CYCLE_ERROR_MARK)
    expect(n.text).toContain(CRYPTO_CYCLE_ERROR_HEAD)
    expect(n.text).toContain('invalid access key')
  })

  it('engineLost 를 모르는(null) 회차에도 말한다 — 사유는 이미 증명된 사실이다', () => {
    expect(cryptoStrategyCycleError(true, null, 'timeout')).not.toBeNull()
  })

  it('고객이 꺼 둔 전략은 아무 말도 하지 않는다 — 도는 중이 아니다', () => {
    expect(cryptoStrategyCycleError(false, false, 'timeout')).toBeNull()
  })

  it('러너가 확실히 사라진 줄은 ⛔ 가 이미 말한다 — 경보를 둘 세우지 않는다', () => {
    expect(cryptoStrategyCycleError(true, true, 'timeout')).toBeNull()
  })

  it('사유가 없거나 공백이면 말하지 않는다 — 가장 최근 회차는 성공했다', () => {
    expect(cryptoStrategyCycleError(true, false, '')).toBeNull()
    expect(cryptoStrategyCycleError(true, false, '   \n ')).toBeNull()
  })

  it('★§178★ 칸을 모르는 옛 백엔드(null)에 대고 단정하지 않는다', () => {
    expect(cryptoStrategyCycleError(true, false, null)).toBeNull()
    for (const v of [0, 1, true, false, {}, [], undefined] as unknown[]) {
      expect(cryptoStrategyCycleError(true, false, v as string | null)).toBeNull()
    }
  })

  it('긴 사유는 자르고, 자른 것을 자른 것으로 보이게 한다', () => {
    const long = 'x'.repeat(CRYPTO_CYCLE_ERROR_MAX + 50)
    const n = cryptoStrategyCycleError(true, false, long)!
    expect(n.text.endsWith('…')).toBe(true)
    expect(n.text.length).toBeLessThan(CRYPTO_CYCLE_ERROR_HEAD.length + CRYPTO_CYCLE_ERROR_MAX + 10)
  })

  it('★원인을 단정하지 않는다★ 우리가 지어낸 진단을 붙이지 않는다', () => {
    const n = cryptoStrategyCycleError(true, false, 'ConnectionError')!
    for (const invented of ['키가 끊겼', 'API 키를 다시', '거래소가 막았', '차단']) {
      expect(n.text).not.toContain(invented)
    }
  })
})

describe('배선 — 목록 응답의 last_error 가 줄까지 온다', () => {
  it('서버가 준 사유를 그대로 싣는다', () => {
    const rows = parseCryptoStrategies({
      strategies: [{ id: 7, enabled: true, engine_lost: false, last_error: 'boom' }],
    })!
    expect(rows[0].lastError).toBe('boom')
    expect(cryptoStrategyCycleError(rows[0].enabled, rows[0].engineLost, rows[0].lastError)).not.toBeNull()
  })

  it('칸이 없는 옛 백엔드는 null(모름)이다 — 「오류 없음」이 아니다', () => {
    const rows = parseCryptoStrategies({ strategies: [{ id: 7, enabled: true }] })!
    expect(rows[0].lastError).toBeNull()
  })

  it('문자열이 아닌 값은 받지 않는다', () => {
    const rows = parseCryptoStrategies({ strategies: [{ id: 7, enabled: true, last_error: 500 }] })!
    expect(rows[0].lastError).toBeNull()
  })

  it('카드가 이 한 벌을 실제로 부르고, 끄고 켤 때 옛 사유를 버린다', () => {
    const src = readFileSync(join(__dirname, '..', '..', 'app', '(tabs)', 'crypto-home.tsx'), 'utf-8')
    expect(src).toContain('cryptoStrategyCycleError')
    expect(src).toContain('cycleErr.mark')
    // 토글 직후 옛 가동의 사유를 들고 가면 ⚠ 가 다시 선다 — 그 자리를 못 박는다.
    expect(src).toMatch(/lastError:\s*null/)
  })

  it('★새 어휘를 0줄 짓지 않았다★ 머리말이 매매일지 문장과 같은 글자다', () => {
    const engine = readFileSync(
      join(__dirname, '..', '..', '..', 'alpha-backend', 'app', 'services', 'coin_strategy_engine.py'),
      'utf-8',
    )
    expect(engine).toContain(CRYPTO_CYCLE_ERROR_HEAD)
  })

  it('★루프가 성공한 회차에 사유를 지운다★ 안 지우면 멀쩡한 전략이 계속 ⚠ 다', () => {
    const engine = readFileSync(
      join(__dirname, '..', '..', '..', 'alpha-backend', 'app', 'services', 'coin_strategy_engine.py'),
      'utf-8',
    )
    expect(engine).toMatch(/await runner\.run_cycle\(ticker\)[\s\S]{0,900}?last_error = ""/)
  })
})
