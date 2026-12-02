// Q-174 — 브리지 기동은 /health 실응답으로 판정한다(5초 sleep 뒤 무조건 성공 금지).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const main = readFileSync(join(__dirname, '..', '..', 'electron', 'main.ts'), 'utf8')
const start = main.slice(main.indexOf('async function startBridge'), main.indexOf('async function waitBridgeHealthy'))

describe('startBridge', () => {
  it('고정 sleep 뒤 무조건 true 를 돌려주지 않는다', () => {
    expect(start).not.toMatch(/setTimeout\(r, 5000\)\)\s*\n\s*return true/)
  })
  it('/health 폴링 결과를 돌려준다', () => {
    expect(start).toContain('waitBridgeHealthy(BRIDGE_HEALTH_URL')
    expect(main).toContain("const BRIDGE_HEALTH_URL = 'http://localhost:5000/health'")
  })
  it('프로세스가 먼저 죽으면 즉시 false', () => {
    const w = main.slice(main.indexOf('async function waitBridgeHealthy'))
    expect(w).toMatch(/if \(!bridgeProcess\) return false/)
  })
})
