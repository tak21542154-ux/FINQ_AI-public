import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  WEBHOOK_DISABLE_TITLE_PLAIN,
  WEBHOOK_ENABLE_TITLE,
  webhookDisableWarnStandingNote,
  webhookDisableWarnStandingShort,
  webhookDisableWarnTitle,
  webhookDisableWarnToastSuffix,
} from './webhookDisableWarn'
import { webhookDeleteWarnToastSuffix } from './webhookDeleteWarn'

const panelSrc = readFileSync(
  join(__dirname, '../components/webhooks/WebhookPanel.tsx'),
  'utf-8',
)
const routeSrc = readFileSync(
  join(__dirname, '../../../alpha-backend/app/api/routes/webhooks.py'),
  'utf-8',
)
const engineSrc = readFileSync(
  join(__dirname, '../../../alpha-backend/app/engine/scheduled_strategy_engine.py'),
  'utf-8',
)

/** 세지 못한 회·겁주면 안 되는 회 — 형제 한 벌과 같은 아홉 조합. */
const UNREADABLE: Array<number | null | undefined> = [
  undefined,
  null,
  NaN,
  Infinity,
  -Infinity,
  -1,
  -3,
  '3' as unknown as number,
  {} as unknown as number,
]

describe('webhookDisableWarnTitle — 누르기 전에 읽는 유일한 자리', () => {
  it('비활성화 방향 + 살아있는 전략 1개 이상이면 ★남아서 도는 것★ 을 적는다', () => {
    const t = webhookDisableWarnTitle({ isActive: true, activeStrategyCount: 2 })
    expect(t).toContain('새 신호만 거절됩니다')
    expect(t).toContain('전략 2개는 그 뒤에도 그대로 돌아갑니다')
    expect(t).toContain('가격에 닿으면 매수')
    expect(t).toContain('익절·손절')
    expect(t).toContain('「전략 운용」')
  })

  it('★켜는 방향은 한 글자도 바뀌지 않는다★ — 경고할 것이 없다', () => {
    expect(webhookDisableWarnTitle({ isActive: false, activeStrategyCount: 3 }))
      .toBe(WEBHOOK_ENABLE_TITLE)
    expect(webhookDisableWarnTitle({ isActive: false, activeStrategyCount: 0 }))
      .toBe(WEBHOOK_ENABLE_TITLE)
    expect(webhookDisableWarnTitle({ isActive: null, activeStrategyCount: 3 }))
      .toBe(WEBHOOK_ENABLE_TITLE)
  })

  it('★전략 0개면 종전 글자 그대로★', () => {
    expect(webhookDisableWarnTitle({ isActive: true, activeStrategyCount: 0 }))
      .toBe(WEBHOOK_DISABLE_TITLE_PLAIN)
    expect(webhookDisableWarnTitle({ isActive: true, activeStrategyCount: 0.9 }))
      .toBe(WEBHOOK_DISABLE_TITLE_PLAIN)
  })

  it('★못 읽은 회엔 몇 개인지 모르는 채 겁주지 않는다★ (§178)', () => {
    for (const bad of UNREADABLE) {
      expect(webhookDisableWarnTitle({ isActive: true, activeStrategyCount: bad as number | null }))
        .toBe(WEBHOOK_DISABLE_TITLE_PLAIN)
    }
  })

  it('종전 글자는 화면이 쓰던 그 문장이다 — 새 낱말 0개', () => {
    expect(WEBHOOK_DISABLE_TITLE_PLAIN).toBe('비활성화 — 발화 요청을 거절합니다')
    expect(WEBHOOK_ENABLE_TITLE).toBe('활성화 — 발화 요청을 다시 받습니다')
  })

  it('소수로 와도 내림해 정수로 적는다 (「2.7개」 라고 적지 않는다)', () => {
    expect(webhookDisableWarnTitle({ isActive: true, activeStrategyCount: 2.7 }))
      .toContain('전략 2개')
  })
})

describe('webhookDisableWarnToastSuffix — 끈 직후 토스트 꼬리', () => {
  it('비활성화된 응답에 살아있는 전략이 있으면 꼬리가 붙는다', () => {
    expect(webhookDisableWarnToastSuffix({ isActive: false, activeStrategyCount: 1 }))
      .toBe(' · 전략 1개는 계속 돕니다')
    expect(webhookDisableWarnToastSuffix({ isActive: false, activeStrategyCount: 4 }))
      .toBe(' · 전략 4개는 계속 돕니다')
  })

  it('★꼬리 글자는 삭제 토스트와 같은 한 벌에서 온다★ — 두 벌로 갈리지 않는다', () => {
    for (const n of [1, 2, 7]) {
      expect(webhookDisableWarnToastSuffix({ isActive: false, activeStrategyCount: n }))
        .toBe(webhookDeleteWarnToastSuffix({ activeStrategyCount: n }))
    }
  })

  it('★켜는 회·0개인 회·못 읽은 회엔 빈 글자★ — 종전 토스트 그대로다', () => {
    expect(webhookDisableWarnToastSuffix({ isActive: true, activeStrategyCount: 3 })).toBe('')
    expect(webhookDisableWarnToastSuffix({ isActive: false, activeStrategyCount: 0 })).toBe('')
    for (const bad of UNREADABLE) {
      expect(webhookDisableWarnToastSuffix({ isActive: false, activeStrategyCount: bad as number | null }))
        .toBe('')
    }
  })
})

describe('webhookDisableWarnStanding — 꺼 둔 채 돌아온 회', () => {
  it('비활성 카드에 전략이 남아 있으면 ★뱃지와 나란히★ 사실을 적는다', () => {
    expect(webhookDisableWarnStandingShort({ isActive: false, activeStrategyCount: 1 })).toBe(
      '비활성이어도 이 웹훅이 만든 전략 1개는 아직 돕니다 — 「전략 운용」에서 정리하세요',
    )
  })

  it('★활성 카드는 0픽셀도 안 바뀐다★ — 활성 카드엔 서지 않는다', () => {
    expect(webhookDisableWarnStandingShort({ isActive: true, activeStrategyCount: 3 })).toBeNull()
    expect(webhookDisableWarnStandingNote({ isActive: true, activeStrategyCount: 3 })).toBeNull()
  })

  it('★전략 0개·못 읽은 회엔 서지 않는다★ (§178)', () => {
    expect(webhookDisableWarnStandingShort({ isActive: false, activeStrategyCount: 0 })).toBeNull()
    expect(webhookDisableWarnStandingNote({ isActive: false, activeStrategyCount: 0 })).toBeNull()
    for (const bad of UNREADABLE) {
      expect(webhookDisableWarnStandingShort({ isActive: false, activeStrategyCount: bad as number | null }))
        .toBeNull()
      expect(webhookDisableWarnStandingNote({ isActive: false, activeStrategyCount: bad as number | null }))
        .toBeNull()
    }
  })

  it('전문이 짧은 줄보다 길다 — hover 가 덧붙이는 사실이 있다', () => {
    const short = webhookDisableWarnStandingShort({ isActive: false, activeStrategyCount: 2 }) ?? ''
    const note = webhookDisableWarnStandingNote({ isActive: false, activeStrategyCount: 2 }) ?? ''
    expect(note.length).toBeGreaterThan(short.length)
    expect(note).toContain('새 신호만 거절됩니다')
    expect(note).toContain('가격에 닿으면 매수')
  })
})

describe('§178 — 내부 글자·금지어 유출 0건', () => {
  const all = [1, 3, 7].flatMap((n) => [
    webhookDisableWarnTitle({ isActive: true, activeStrategyCount: n }),
    webhookDisableWarnToastSuffix({ isActive: false, activeStrategyCount: n }),
    webhookDisableWarnStandingShort({ isActive: false, activeStrategyCount: n }) ?? '',
    webhookDisableWarnStandingNote({ isActive: false, activeStrategyCount: n }) ?? '',
  ])

  it('백엔드 칸 이름·상태값·경로가 한 글자도 없다', () => {
    for (const text of all) {
      for (const leak of [
        'active_strategy_count', 'is_active', 'pending_entry', 'entered', 'paused',
        'WebhookTrigger', 'ScheduledStrategy', 'webhook#', 'api/webhooks',
        'PATCH', 'patch_webhook', 'FK', 'marker',
      ]) {
        expect(text).not.toContain(leak)
      }
    }
  })

  it('컴플라이언스 금지어가 0건이다', () => {
    for (const text of all) {
      for (const banned of ['자동매매', '수익보장', '수익을 보장', '투자자문', '일임', '원금']) {
        expect(text).not.toContain(banned)
      }
    }
  })
})

describe('근거가 소스에 그대로 있는가', () => {
  it('토글 라우트는 `is_active` 한 줄뿐 — 전략을 건드리는 줄이 0개다', () => {
    const start = routeSrc.indexOf('def patch_webhook(')
    expect(start).toBeGreaterThan(0)
    const fn = routeSrc.slice(start, routeSrc.indexOf('def delete_webhook(', start))
    expect(fn).toContain('w.is_active = body.is_active')
    expect(fn).not.toContain('ScheduledStrategy')
  })

  it('꺼진 웹훅이 거절하는 것은 ★그 URL 로 오는 새 신호★ 뿐이다', () => {
    const start = routeSrc.indexOf('def fire_webhook(')
    expect(start).toBeGreaterThan(0)
    expect(routeSrc.slice(start)).toContain('if not w.is_active:')
  })

  it('엔진은 웹훅을 판정에 쓰지 않는다 — 꺼도 전략이 그대로 돈다', () => {
    const judging = engineSrc
      .split('\n')
      .filter((line) => line.toLowerCase().includes('webhook'))
      .filter((line) => !line.trim().startsWith('#'))
    expect(judging).toEqual([])
  })

  it('살아있는 전략 수는 발화 상한 집계와 같은 기준이고, 토글 응답에도 실린다', () => {
    expect(routeSrc).toContain('def _active_strategy_counts(')
    expect(routeSrc).toContain('ScheduledStrategy.status.in_(ACTIVE_STRATEGY_STATUSES)')
    expect(routeSrc).toContain('counts = _active_strategy_counts(db, current_user.id, [w.id])')
  })
})

describe('배선 — 화면이 이 한 벌을 쓰는가', () => {
  it('토글 버튼 `title` 이 이 한 벌에서 온다 (화면이 제 문장을 짓지 않는다)', () => {
    expect(panelSrc).toContain('title={webhookDisableWarnTitle({')
    expect(panelSrc).not.toContain("'비활성화 — 발화 요청을 거절합니다'")
    expect(panelSrc).not.toContain("'활성화 — 발화 요청을 다시 받습니다'")
  })

  it('비활성화 성공 토스트가 같은 한 벌로 꼬리를 붙인다', () => {
    expect(panelSrc).toContain('webhookDisableWarnToastSuffix({')
    expect(panelSrc).toContain('isActive: updated.is_active')
    expect(panelSrc).toContain('activeStrategyCount: updated.active_strategy_count')
  })

  it('꺼 둔 카드의 상시 한 줄도 배선되어 있다', () => {
    // ★한 글자라도 앞에 끼면(`{false && …`) 빨강이 되게 여는 중괄호까지 붙여 센다★
    expect(panelSrc).toContain('\n                  {webhookDisableWarnStandingShort({')
    expect(panelSrc).toContain('title={webhookDisableWarnStandingNote({')
  })

  it('화면이 이 문장들을 따로 짓지 않는다', () => {
    expect(panelSrc).not.toContain('아직 돕니다')
    expect(panelSrc).not.toContain('계속 돕니다')
    expect(panelSrc).not.toContain('그 뒤에도 그대로 돌아갑니다')
  })
})
