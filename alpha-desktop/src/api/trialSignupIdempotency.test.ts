// 무료체험 가입 재전송 — «키를 싣는다» 를 못박는다 (조각 ᵍᵃᵗᵉ-ˢᵍⁱᵈ)
//
// ★왜 소스를 읽어 재는가★ `trialSignup` 은 `BACKEND_BASE` 로 실제 fetch 를 하고
//   토큰을 저장한다 — 이 파일에서 부를 수 있는 꼴이 아니다. 지켜야 하는 것은
//   「몸통에 `idempotency_key` 가 들어간다」와 「재전송 허용목록과 한 벌이다」 둘이고,
//   둘 다 한 파일 안의 배선이라 소스로 셀 수 있다.
//   ★모양을 굳히지 않는다★ 글자 하나까지 grep 하면 다음 리팩터에 깨진다. 여기서는
//   «키 만드는 함수를 부른다»·«그 값이 몸통에 실린다» 두 가지만 본다.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { newIdempotencyKey, MIN_KEY_LEN } from '../lib/idempotencyKey'
import { isColdStartRetrySafe } from './coldStartRetrySafe'

const src = readFileSync(join(__dirname, 'backend.ts'), 'utf-8')

describe('trialSignup — 재전송이 계정을 두 번 만들지 않게 키를 싣는다', () => {
  it('키 만드는 함수를 부른다', () => {
    expect(src).toContain('newIdempotencyKey()')
  })

  it('그 키가 요청 «몸통» 에 실린다 — 헤더가 아니다(서버는 몸통에서 읽는다)', () => {
    // `JSON.stringify({ ...payload, idempotency_key })` 꼴이면 된다. 변수명만 본다.
    const body = src.slice(src.indexOf('trial-signup'), src.indexOf('trial-signup') + 600)
    expect(body).toMatch(/JSON\.stringify\(\{[^}]*idempotency_key/)
  })

  it('재전송 문이 열려 있어야 이 키가 의미가 있다 — 둘은 한 벌이다', () => {
    expect(isColdStartRetrySafe('http://x/api/auth/trial-signup', { method: 'POST' })).toBe(true)
  })
})

describe('newIdempotencyKey — 서버가 받아 주는 꼴', () => {
  it('서버 최소 길이를 넘는다', () => {
    expect(newIdempotencyKey().length).toBeGreaterThanOrEqual(MIN_KEY_LEN)
  })

  it('같은 ms 에 두 번 만들어도 갈린다 — 난수가 두 덩이다', () => {
    let n = 0
    const rand = () => [0.1, 0.2, 0.3, 0.4][n++ % 4]
    const now = () => 1_758_000_000_000
    expect(newIdempotencyKey(rand, now)).not.toBe(newIdempotencyKey(rand, now))
  })

  it('서버가 못 쓰는 글자를 넣지 않는다 — 폰과 같은 꼴이다', () => {
    expect(newIdempotencyKey()).toMatch(/^sg-[0-9a-z]+-[0-9a-z]+$/)
  })
})
