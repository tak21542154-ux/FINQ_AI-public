/**
 * 「붙을 수 없는 증권사 계좌에는 웹훅을 만들 수 없다」를 ★웹훅 만들기 창이 말하는지★
 * — 배선 시험 (2026-10-07 · 조각 ᵈʳᵛ-ʷʰᵏᵈᵈⁱⁿˢᵗ)
 *
 * ★왜 소스를 읽어 재나★ 이 결함은 형제 `scheduledRowDeadWiring.test.ts` 와 같은 부류다 —
 * 「판정·문구는 진작부터 PC 에 있었고 부르는 곳이 모자랐다」. `deadInstanceNotice` 는
 * 2026-09-06 부터 있고 PC 의 ★등록하는 폼 전부★(`ScheduledStrategyPanel`·`StrategyForm`·
 * `OrderPanel`·`AIRecommendations`·`TemplateDetailModal`)가 그것을 부르는데,
 * ★웹훅 만들기 창(`WebhookPanel`)만 grep 0건★ 이었다. 그 창의 계좌 고르기
 * (`usable`)는 `backendId` 하나만 보므로 유안타·KB·nxt·IBKR·Schwab·TD 계좌가 그대로
 * 섰다. 순수 함수 시험만으로는 그 한 자리가 다시 빠져도 초록불이 뜬다.
 *
 * ★웹훅이 다른 폼보다 나쁘다★ 예약매매는 등록한 자리에서 기다리지만 웹훅은 걸어 두고
 * 자리를 뜨는 트리거다 — 발화는 ★성공으로 세어지고★(`fire_count` 가 오른다) 주문만
 * 0건이라, 고객이 그것을 알 자리가 0곳이었다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { deadInstanceNotice, DEAD_INSTANCE_MARK } from './deadInstanceNotice'

const src = readFileSync(
  resolve(__dirname, '../components/webhooks/WebhookPanel.tsx'), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('붙을 수 없는 계좌 — 웹훅 만들기 창이 같은 한 벌로 막는다', () => {
  it('판정을 ★제 사본이 아니라★ 그 한 벌에서 가져온다', () => {
    //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
    //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
    expect(src).toContain("/lib/deadInstanceNotice'")
    expect(body(src)).toContain('deadInstanceNotice(inst)')
  })

  it('제출 문이 그 판정에서 되돌아온다 — 만들어지지 않는다', () => {
    expect(body(src)).toContain('if (dead) return')
  })

  it('[웹훅 만들기] 단추가 ★실제로 잠긴다★ — 상자가 「막아 두었습니다」 라고 말하므로', () => {
    expect(body(src)).toMatch(/disabled=\{submitting[^}]*\|\| !!dead\}/)
  })

  it('사유 전문을 ★펼친다★ — 표식만 두면 마우스를 올려야 보인다', () => {
    expect(body(src)).toContain('{dead.text}')
    expect(body(src)).toContain('{dead.mark}')
  })
})

describe('그 판정이 가리키는 계좌 — 이 창의 `usable` 이 걸러 주지 않는 것들', () => {
  /* ★`usable` 은 `backendId` 하나만 본다★ 그러므로 아래 계좌는 전부 고를 수 있는 것으로
     선다 — 그 각각에 대해 판정이 ⛔ 를 내야 이 조각이 성립한다. */
  for (const brokerType of ['yuanta', 'kb', 'nxt', 'ibkr', 'schwab', 'tdameritrade']) {
    it(`${brokerType} 계좌는 ⛔ 다`, () => {
      const v = deadInstanceNotice({ brokerType })
      expect(v).not.toBeNull()
      expect(v!.mark).toBe(DEAD_INSTANCE_MARK)
      expect(v!.text.length).toBeGreaterThan(0)
    })
  }

  it('붙는 증권사는 ★한 글자도 늘지 않는다★ — 멀쩡한 계좌에 빨간 상자를 세우지 않는다', () => {
    expect(deadInstanceNotice({ brokerType: 'kiwoom' })).toBeNull()
  })

  it('★모르는 broker_type 은 막지 않는다★ (§178 — 모르면 말하지 않는다)', () => {
    expect(deadInstanceNotice({ brokerType: 'some_new_broker_2027' })).toBeNull()
    expect(deadInstanceNotice(null)).toBeNull()
    expect(deadInstanceNotice(undefined)).toBeNull()
  })
})
