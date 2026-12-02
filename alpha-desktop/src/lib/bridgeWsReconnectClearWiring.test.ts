/**
 * ★왜 소스를 읽나★ `hooks/useBridgeWS.ts` 는 실제 WebSocket 을 열어 vitest 렌더
 * 대상이 아니다(`wsReauthWiring.test.ts` 와 같은 수). 버퍼 자체의 비우기 동작은
 * `chejanOrders.test.ts` 가 보고, 여기서는 **그 비우기가 재연결 경로에 실제로
 * 걸려 있는지**만 못 박는다 — Q-168: 안 걸려 있으면 날짜가 지나도 어제 체결이
 * 영원히 오늘 목록에 섞인다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const HOOK = readFileSync(resolve(__dirname, '../hooks/useBridgeWS.ts'), 'utf-8')

describe('useBridgeWS — 재연결 시 체결 버퍼 비우기 배선', () => {
  it('비우기 판정을 import 해서 쓴다(제 사본을 짓지 않는다)', () => {
    expect(HOOK).toContain("from '../lib/chejanOrders'")
    expect(HOOK).toContain('clearLiveOrders')
  })

  it('★onclose 에서 비운다★ 재연결마다(스냅샷 재전송 전에) 버퍼가 비워진다', () => {
    const oncloseBody = HOOK.slice(HOOK.indexOf('ws.onclose'), HOOK.indexOf('ws.onerror'))
    expect(oncloseBody).toContain('clearLiveOrders()')
  })
})
