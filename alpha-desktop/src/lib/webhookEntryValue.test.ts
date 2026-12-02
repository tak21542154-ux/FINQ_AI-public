import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { webhookEntryNeedsValue, webhookEntryValueError } from './webhookEntryValue'
import { scheduledEntryValueError } from './scheduledEntry'

describe('webhookEntryValueError — 판정은 종전과 같다', () => {
  it('시장가는 값을 묻지 않는다', () => {
    expect(webhookEntryNeedsValue('market')).toBe(false)
    expect(webhookEntryValueError('market', '')).toBeNull()
    expect(webhookEntryValueError('market', '0')).toBeNull()
  })

  it('지정가 이하·이상은 빈 칸·숫자 아닌 글자·0 이하를 막는다', () => {
    for (const t of ['price_below', 'price_above']) {
      expect(webhookEntryNeedsValue(t)).toBe(true)
      for (const raw of ['', '   ', 'abc', '0', '-1']) {
        expect(webhookEntryValueError(t, raw)).not.toBeNull()
      }
      expect(webhookEntryValueError(t, '70000')).toBeNull()
      expect(webhookEntryValueError(t, '0.00001234')).toBeNull()
    }
  })
})

describe('고객이 읽는 글자에 ★내부 칸 이름이 0글자★ 다', () => {
  const msg = webhookEntryValueError('price_below', '') ?? ''

  it('`entry_value` 가 0글자다 — 화면 어디에도 그렇게 적힌 글자가 없다', () => {
    expect(msg).not.toContain('entry_value')
    expect(msg).not.toContain('entryValue')
    expect(msg).not.toContain('entry')
  })

  it('가리키는 이름은 그 칸의 라벨 그대로다 — 「진입 가격」', () => {
    expect(msg).toContain('진입 가격')
    const src = readFileSync(
      resolve(__dirname, '../components/webhooks/WebhookPanel.tsx'),
      'utf-8',
    )
    // 칸 라벨이 실재하는지 소스로 확인한다(추측 0건).
    expect(src).toContain('진입 가격 *')
  })

  it('말꼴이 같은 창의 형제 두 줄과 한 몸이다 — 「…을 입력하세요.」', () => {
    expect(msg.endsWith('을 입력하세요.')).toBe(true)
    const src = readFileSync(
      resolve(__dirname, '../components/webhooks/WebhookPanel.tsx'),
      'utf-8',
    )
    expect(src).toContain('웹훅 이름을 입력하세요.')
    expect(src).toContain('종목 코드를 입력하세요.')
  })

  it('형제 경로(예약매매)와 어긋나지 않는다 — 둘 다 「진입 가격」 으로 시작한다', () => {
    expect(scheduledEntryValueError('price_below', '')).toContain('진입 가격')
    expect(msg.startsWith('진입 가격')).toBe(true)
  })

  it('종전 글자보다 ★짧다★ — 밀려나는 칸이 0개다', () => {
    expect(msg.length).toBeLessThan('진입 가격(entry_value)을 입력하세요.'.length)
  })
})

// ★배선이 조용히 빠지지 않게 못을 박는다★ 판정이 맞아도 화면이 제 글자를 따로
// 지으면 고객은 또 영문 칸 이름을 읽는다. 소스를 읽어 그 부재를 잰다.
describe('WebhookPanel 소스 — 화면이 따로 문구를 짓지 않는다', () => {
  const src = readFileSync(
    resolve(__dirname, '../components/webhooks/WebhookPanel.tsx'),
    'utf-8',
  )

  it('`entry_value` 를 고객 글자로 싣는 자리가 0곳이다', () => {
    expect(src).not.toContain('(entry_value)')
  })

  it('사유는 순수함수 한 벌에서 온다', () => {
    expect(src).toContain('webhookEntryValueError(')
  })
})
