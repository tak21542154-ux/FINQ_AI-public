/**
 * 「이미 만들어져 있는 웹훅 카드가 ⟪증권사가 안 붙는 계좌⟫ 를 말하는지」 — 배선 시험
 * (2026-10-07 · 조각 ᵈʳᵛ-ʷʰᵏᵈᵇʳᵏ)
 *
 * ★왜 소스를 읽어 재나★ 이 결함은 ★부르는 곳이 0건★ 인 부류다(형제
 * `webhookDeadInstanceFormWiring.test.ts` 와 같다). 순수 함수만 재면, 카드에서 그 호출이
 * 다시 빠져도 초록불이 뜬다 — 직전 조각(`3fcdfedc6`)이 ⟪만드는 자리⟫ 를 닫은 뒤에도
 * 카드 쪽 `deadInstanceNotice` grep 이 ★0건★ 이었던 그 자리다.
 *
 * ★두 줄이 서로 다른 사실을 말하는지도 여기서 못박는다★ `webhookDeadInstance`(🏦 칸)는
 * ⟪계좌 행이 지워졌다⟫ 이고 이쪽은 ⟪행은 있고 어댑터가 없다⟫ 다. 같은 문장을 쓰면
 * 그 자체가 §178 위반이다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { webhookDeadBrokerNote, webhookDeadBrokerShort } from './webhookDeadBroker'
import { webhookDeadInstanceShort } from './webhookDeadInstance'

const src = readFileSync(
  resolve(__dirname, '../components/webhooks/WebhookPanel.tsx'), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('웹훅 카드 — 증권사가 안 붙는 계좌를 카드가 말한다', () => {
  it('판정을 ★제 사본이 아니라★ 그 한 벌에서 가져온다', () => {
    //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
    //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
    expect(src).toContain("/lib/webhookDeadBroker'")
  })

  it('카드가 ★그 웹훅의 연결 계좌★ 로 묻는다 — 고른 계좌가 아니라 `w.instance_id` 다', () => {
    const b = body(src)
    //: ★「줄이 설 만하가」까지 재다★ 호출만 더듬는지 보면, 가드를 `false` 로 바꿔
    //:   줄을 죽여도 초록불이 떤다(이 시험을 직접 깨뜨려 세어 보았다).
    expect(b).toContain('{webhookDeadBrokerShort(deadBrokerInst(w.instance_id)) && (')
    expect(b).toContain('const deadBrokerInst = (backendInstanceId: number) =>')
    expect(b).toMatch(/instances\.find\(\(i\) => i\.backendId === backendInstanceId\) \?\? null/)
  })

  it('사유 전문을 hover 로 읽을 수 있다', () => {
    expect(body(src)).toContain("title={webhookDeadBrokerNote(deadBrokerInst(w.instance_id)) ?? ''}")
  })

  it('표식은 ★다른 화면과 같은 한 벌★ 이다 — ⛔ 를 손으로 적지 않는다', () => {
    expect(body(src)).toContain('{DEAD_INSTANCE_MARK} {webhookDeadBrokerShort(')
  })

  it('만들기 폼 쪽 게이트를 ★지우지 않았다★ — 이 조각은 카드를 더한 것이다', () => {
    const b = body(src)
    expect(b).toContain('deadInstanceNotice(inst)')
    expect(b).toMatch(/disabled=\{submitting[^}]*\|\| !!dead\}/)
  })

  it('🏦 칸의 ⟪계좌가 지워졌다⟫ 줄도 그대로다 — 두 줄 다 선다', () => {
    expect(body(src)).toContain('webhookDeadInstanceShort(deadInstanceInput(w.instance_id))')
  })

  it('두 줄은 ★같은 문장이 아니다★ (§178 — 같으면 한쪽이 거짓이다)', () => {
    const mine = webhookDeadBrokerShort({ brokerType: 'yuanta', brokerName: '유안타증권' })!
    const gone = webhookDeadInstanceShort({ found: false, loaded: true, linkedCount: 2 })!
    expect(mine).not.toBe(gone)
    // 저쪽은 「삭제돼」 라 말하고, 이쪽은 계좌가 ★있다★ 고 전제한다.
    expect(gone).toContain('삭제돼')
    expect(mine).not.toContain('삭제돼')
  })

  it('hover 전문도 서로 다른 사실이다', () => {
    const mine = webhookDeadBrokerNote({ brokerType: 'yuanta' })!
    expect(mine).not.toContain('목록에 없습니다')
  })
})
