import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  webhookActiveCapBlocked,
  webhookActiveCapNote,
  webhookActiveCapShort,
} from './webhookActiveCap'

const panelSrc = readFileSync(
  join(__dirname, '../components/webhooks/WebhookPanel.tsx'),
  'utf-8',
)
const routeSrc = readFileSync(
  join(__dirname, '../../../alpha-backend/app/api/routes/webhooks.py'),
  'utf-8',
)

describe('webhookActiveCapShort — 상한에 닿은 웹훅', () => {
  it('상한에 닿으면 «거절된다»고 적는다', () => {
    expect(webhookActiveCapShort({ activeStrategyCount: 3, maxActiveStrategies: 3 })).toBe(
      '활성 전략 3/3 — 상한에 닿아 새 신호가 거절됩니다',
    )
  })

  it('상한을 넘겨 저장된 회(상한이 낮아진 뒤)에도 거절을 적는다', () => {
    expect(webhookActiveCapShort({ activeStrategyCount: 5, maxActiveStrategies: 3 })).toBe(
      '활성 전략 5/3 — 상한에 닿아 새 신호가 거절됩니다',
    )
    expect(webhookActiveCapBlocked({ activeStrategyCount: 5, maxActiveStrategies: 3 })).toBe(true)
  })

  it('상한 미만은 숫자만 적고 «거절» 을 말하지 않는다', () => {
    expect(webhookActiveCapShort({ activeStrategyCount: 1, maxActiveStrategies: 3 })).toBe('활성 전략 1/3')
    expect(webhookActiveCapShort({ activeStrategyCount: 2, maxActiveStrategies: 3 })).toBe('활성 전략 2/3')
    expect(webhookActiveCapShort({ activeStrategyCount: 2, maxActiveStrategies: 3 })).not.toContain('거절')
    expect(webhookActiveCapBlocked({ activeStrategyCount: 2, maxActiveStrategies: 3 })).toBe(false)
  })

  it('.env 로 상한을 바꾼 서버의 숫자도 그대로 쓴다 (3 을 박아 쓰지 않는다)', () => {
    expect(webhookActiveCapShort({ activeStrategyCount: 7, maxActiveStrategies: 10 })).toBe('활성 전략 7/10')
    expect(webhookActiveCapShort({ activeStrategyCount: 1, maxActiveStrategies: 1 })).toBe(
      '활성 전략 1/1 — 상한에 닿아 새 신호가 거절됩니다',
    )
  })

  it('소수로 와도 내림해 «1.5/3» 같은 글자를 안 만든다', () => {
    expect(webhookActiveCapShort({ activeStrategyCount: 1.7, maxActiveStrategies: 3.2 })).toBe('활성 전략 1/3')
  })
})

describe('webhookActiveCapShort — 침묵해야 하는 회 (§178)', () => {
  it('살아있는 전략이 0개면 줄이 서지 않는다 — 모든 카드에 줄을 늘리지 않는다', () => {
    expect(webhookActiveCapShort({ activeStrategyCount: 0, maxActiveStrategies: 3 })).toBeNull()
    expect(webhookActiveCapNote({ activeStrategyCount: 0, maxActiveStrategies: 3 })).toBeNull()
    expect(webhookActiveCapBlocked({ activeStrategyCount: 0, maxActiveStrategies: 3 })).toBe(false)
  })

  it('구버전 응답(둘 다 없음)에 0 이라고 단정하지 않는다', () => {
    expect(webhookActiveCapShort({})).toBeNull()
    expect(webhookActiveCapNote({})).toBeNull()
    expect(webhookActiveCapBlocked({})).toBe(false)
  })

  it('세지 못한 회(`active_strategy_count: null`)에 상한만 보고 적지 않는다', () => {
    expect(webhookActiveCapShort({ activeStrategyCount: null, maxActiveStrategies: 3 })).toBeNull()
    expect(webhookActiveCapBlocked({ activeStrategyCount: null, maxActiveStrategies: 3 })).toBe(false)
  })

  it('상한을 못 읽은 회에 「3」 을 지어 넣지 않는다', () => {
    expect(webhookActiveCapShort({ activeStrategyCount: 3, maxActiveStrategies: null })).toBeNull()
    expect(webhookActiveCapShort({ activeStrategyCount: 3, maxActiveStrategies: undefined })).toBeNull()
    expect(webhookActiveCapShort({ activeStrategyCount: 3, maxActiveStrategies: 0 })).toBeNull()
    expect(webhookActiveCapShort({ activeStrategyCount: 3, maxActiveStrategies: -1 })).toBeNull()
  })

  it('음수·NaN·Infinity 는 침묵한다', () => {
    expect(webhookActiveCapShort({ activeStrategyCount: -1, maxActiveStrategies: 3 })).toBeNull()
    expect(webhookActiveCapShort({ activeStrategyCount: NaN, maxActiveStrategies: 3 })).toBeNull()
    expect(webhookActiveCapShort({ activeStrategyCount: 2, maxActiveStrategies: NaN })).toBeNull()
    expect(webhookActiveCapShort({ activeStrategyCount: Infinity, maxActiveStrategies: 3 })).toBeNull()
    expect(webhookActiveCapShort({ activeStrategyCount: 2, maxActiveStrategies: Infinity })).toBeNull()
  })
})

describe('webhookActiveCapNote — 전문', () => {
  it('상한에 닿은 회는 «발화 횟수도 늘지 않는다» 와 복구 방법을 함께 적는다', () => {
    const note = webhookActiveCapNote({ activeStrategyCount: 3, maxActiveStrategies: 3 })!
    expect(note).toContain('3개')
    expect(note).toContain('거절')
    expect(note).toContain('발화 횟수도 늘지 않습니다')
    expect(note).toContain('전략 운용')
  })

  it('상한 미만은 거절됐다고 말하지 않는다 — 아직 받는다', () => {
    const note = webhookActiveCapNote({ activeStrategyCount: 1, maxActiveStrategies: 3 })!
    expect(note).toContain('1개')
    expect(note).not.toContain('거절하므로')
    expect(note).toContain('3개가 되면')
  })
})

describe('글자 위생', () => {
  const cases = [
    { activeStrategyCount: 1, maxActiveStrategies: 3 },
    { activeStrategyCount: 3, maxActiveStrategies: 3 },
    { activeStrategyCount: 9, maxActiveStrategies: 3 },
  ]

  it('백엔드 칸 이름·내부 영문이 고객 글자로 새지 않는다', () => {
    for (const c of cases) {
      for (const text of [webhookActiveCapShort(c), webhookActiveCapNote(c)]) {
        expect(text).not.toBeNull()
        for (const leak of [
          'active_strategy_count',
          'max_active_strategies',
          'pending_entry',
          'entered',
          'paused',
          'ScheduledStrategy',
          'webhook#',
          '409',
          'MAX_ACTIVE',
        ]) {
          expect(text!).not.toContain(leak)
        }
        expect(text!).not.toMatch(/[a-z]+_[a-z]+/)
      }
    }
  })

  it('컴플라이언스 금지 표현 0건', () => {
    for (const c of cases) {
      for (const text of [webhookActiveCapShort(c)!, webhookActiveCapNote(c)!]) {
        for (const banned of ['자동매매', '수익보장', '수익 보장', '投資자문', '투자자문', '일임']) {
          expect(text).not.toContain(banned)
        }
      }
    }
  })
})

describe('배선 — 이 줄을 실제로 그리는가', () => {
  it('카드가 순수함수 세 벌을 부른다 (글자를 제자리에서 짓지 않는다)', () => {
    expect(panelSrc).toContain('webhookActiveCapShort')
    expect(panelSrc).toContain('webhookActiveCapNote')
    expect(panelSrc).toContain('webhookActiveCapBlocked')
    expect(panelSrc).toContain('activeStrategyCount: w.active_strategy_count')
    expect(panelSrc).toContain('maxActiveStrategies: w.max_active_strategies')
  })

  it('카드가 상한 숫자를 박아 쓰지 않는다', () => {
    expect(panelSrc).not.toContain('활성 전략 3/3')
  })
})

describe('백엔드 — 같은 기준으로 세는가', () => {
  it('목록·토글·생성 응답이 두 칸을 싣는다', () => {
    expect(routeSrc).toContain('"active_strategy_count": active_count')
    expect(routeSrc).toContain('"max_active_strategies": MAX_ACTIVE_STRATEGIES_PER_WEBHOOK')
    expect(routeSrc).toContain('_active_strategy_counts(db, current_user.id, [w.id for w in rows])')
  })

  it('발화 거절 부등호(`active >= MAX`)와 화면 판정이 같은 쪽을 본다', () => {
    expect(routeSrc).toContain('if active >= MAX_ACTIVE_STRATEGIES_PER_WEBHOOK:')
    // 화면도 `>=` — 「3/3」 에서 이미 막힌다(「4/3」 이 되어야 막히는 게 아니다)
    expect(webhookActiveCapBlocked({ activeStrategyCount: 3, maxActiveStrategies: 3 })).toBe(true)
  })

  it('세는 상태 집합·마커가 발화 경로와 한 벌이다', () => {
    expect(routeSrc).toContain('ACTIVE_STRATEGY_STATUSES = ("pending_entry", "entered", "paused")')
    expect(routeSrc).toContain('ScheduledStrategy.status.in_(ACTIVE_STRATEGY_STATUSES)')
    expect(routeSrc).toContain('_webhook_marker(wid)')
  })

  it('거절된 회에는 발화 횟수가 늘지 않는다 — 전문이 말하는 그 사실', () => {
    // 성공 경로 끝에서만 갱신된다(409 는 그 앞에서 raise 한다)
    const idxCap = routeSrc.indexOf('if active >= MAX_ACTIVE_STRATEGIES_PER_WEBHOOK:')
    const idxBump = routeSrc.indexOf('w.fire_count = (w.fire_count or 0) + 1')
    expect(idxCap).toBeGreaterThan(0)
    expect(idxBump).toBeGreaterThan(idxCap)
  })
})
