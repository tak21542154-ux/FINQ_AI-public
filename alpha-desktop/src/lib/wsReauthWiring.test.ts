/**
 * ★왜 소스를 읽나★ `hooks/useBackendWS.ts` 는 실제 WebSocket 을 열어 vitest 렌더
 * 대상이 아니다(`imageProposeVenueSource.test.ts` 와 같은 수다). 순수 판정은
 * `wsReauth.test.ts` 가 보고, 여기서는 **그 판정이 실제로 연결부에 걸려 있는지**만
 * 못 박는다 — 판정만 있고 부르는 자리가 0곳이면 고객 화면은 한 픽셀도 안 바뀐다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const HOOK = readFileSync(resolve(__dirname, '../hooks/useBackendWS.ts'), 'utf-8')

describe('useBackendWS — 재발급 배선', () => {
  it('판정을 import 해서 쓴다(제 사본을 짓지 않는다)', () => {
    expect(HOOK).toContain("from '../lib/wsReauth'")
    expect(HOOK).toContain('shouldReauthWs(')
    // 리터럴을 직접 비교하는 사본이 없다 — 판정은 한 벌이다.
    expect(HOOK).not.toMatch(/auth\s*===\s*['"]token_rejected['"]/)
  })

  it('connected 메시지를 읽는다', () => {
    expect(HOOK).toMatch(/msg\.type === 'connected'/)
  })

  it('재발급은 한 벌(api/backend tryRefreshToken)을 부른다', () => {
    expect(HOOK).toContain('tryRefreshToken')
  })

  it('★한 번만★ 플래그로 막는다', () => {
    expect(HOOK).toContain('reauthTried')
    expect(HOOK).toMatch(/reauthTried\s*=\s*true/)
  })
})
