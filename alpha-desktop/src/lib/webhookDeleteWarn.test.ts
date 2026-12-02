import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  webhookDeleteWarnNote,
  webhookDeleteWarnShort,
  webhookDeleteWarnToastSuffix,
} from './webhookDeleteWarn'

// ★줄바꿈 꼴은 판정 대상이 아니다★ 아래 배선 단정은 여러 줄 조각을 `\n` 으로
//   적는데 패널 파일은 CRLF 라 그대로는 ★배선이 멀쩡해도 항상 빨강★ 이었다
//   (데스크톱 `npm test` 게이트가 그 한 건으로 막혀 있었다). 읽을 때 한 꼴로 맞춘다.
const panelSrc = readFileSync(
  join(__dirname, '../components/webhooks/WebhookPanel.tsx'),
  'utf-8',
).replace(/\r\n/g, '\n')
const routeSrc = readFileSync(
  join(__dirname, '../../../alpha-backend/app/api/routes/webhooks.py'),
  'utf-8',
)
const engineSrc = readFileSync(
  join(__dirname, '../../../alpha-backend/app/engine/scheduled_strategy_engine.py'),
  'utf-8',
)

describe('webhookDeleteWarnShort — 삭제해도 남는 전략', () => {
  it('살아있는 전략 수를 그대로 적고 «그대로 돕니다» 라고 말한다', () => {
    expect(webhookDeleteWarnShort({ activeStrategyCount: 1 })).toBe(
      '삭제해도 이 웹훅이 만든 전략 1개는 그대로 돕니다 — 「전략 운용」에서 정리하세요',
    )
    expect(webhookDeleteWarnShort({ activeStrategyCount: 3 })).toBe(
      '삭제해도 이 웹훅이 만든 전략 3개는 그대로 돕니다 — 「전략 운용」에서 정리하세요',
    )
  })

  it('상한을 넘겨 쌓인 회(상한이 낮아진 뒤)에도 서버가 센 수 그대로다', () => {
    expect(webhookDeleteWarnShort({ activeStrategyCount: 7 })).toContain('전략 7개')
  })

  it('★0개면 침묵한다★ — 경고할 것이 없다', () => {
    expect(webhookDeleteWarnShort({ activeStrategyCount: 0 })).toBeNull()
    expect(webhookDeleteWarnNote({ activeStrategyCount: 0 })).toBeNull()
    expect(webhookDeleteWarnToastSuffix({ activeStrategyCount: 0 })).toBe('')
  })

  it('★못 읽은 회엔 몇 개인지 모르는 채 겁주지 않는다★ (§178)', () => {
    for (const bad of [
      undefined,
      null,
      NaN,
      Infinity,
      -Infinity,
      -1,
      -3,
      '3' as unknown as number,
      {} as unknown as number,
    ]) {
      expect(webhookDeleteWarnShort({ activeStrategyCount: bad as number | null })).toBeNull()
      expect(webhookDeleteWarnNote({ activeStrategyCount: bad as number | null })).toBeNull()
      expect(webhookDeleteWarnToastSuffix({ activeStrategyCount: bad as number | null })).toBe('')
    }
  })

  it('소수로 와도 내림해 정수로 적는다 (「2.7개」 라고 적지 않는다)', () => {
    expect(webhookDeleteWarnShort({ activeStrategyCount: 2.7 })).toContain('전략 2개')
    expect(webhookDeleteWarnShort({ activeStrategyCount: 0.9 })).toBeNull()
  })
})

describe('webhookDeleteWarnNote — 전문', () => {
  it('무엇만 멈추고 무엇이 남는지 둘 다 적는다', () => {
    const note = webhookDeleteWarnNote({ activeStrategyCount: 2 }) ?? ''
    expect(note).toContain('새 신호만 멈춥니다')
    expect(note).toContain('전략 2개는 삭제 뒤에도 그대로 돌아갑니다')
    expect(note).toContain('가격에 닿으면 매수')
    expect(note).toContain('익절·손절')
    expect(note).toContain('「전략 운용」')
  })

  it('짧은 줄보다 길다 — hover 가 덧붙이는 사실이 있다', () => {
    const short = webhookDeleteWarnShort({ activeStrategyCount: 2 }) ?? ''
    const note = webhookDeleteWarnNote({ activeStrategyCount: 2 }) ?? ''
    expect(note.length).toBeGreaterThan(short.length)
  })
})

describe('§178 — 내부 글자·금지어 유출 0건', () => {
  const all = [1, 3, 7].flatMap((n) => [
    webhookDeleteWarnShort({ activeStrategyCount: n }) ?? '',
    webhookDeleteWarnNote({ activeStrategyCount: n }) ?? '',
    webhookDeleteWarnToastSuffix({ activeStrategyCount: n }),
  ])

  it('백엔드 칸 이름·상태값·경로가 한 글자도 없다', () => {
    for (const text of all) {
      for (const leak of [
        'active_strategy_count', 'pending_entry', 'entered', 'paused',
        'WebhookTrigger', 'ScheduledStrategy', 'webhook#', 'api/webhooks',
        'FK', 'note', 'marker',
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
  it('삭제 라우트는 웹훅 행 하나만 지운다 — 전략을 건드리는 줄이 0개다', () => {
    const body = routeSrc.slice(routeSrc.indexOf('def delete_webhook('))
    const end = body.indexOf('return {"ok": True, "id": webhook_id}')
    expect(end).toBeGreaterThan(0)
    const fn = body.slice(0, end)
    expect(fn).toContain('db.delete(w)')
    expect(fn).not.toContain('ScheduledStrategy')
  })

  it('엔진은 웹훅을 판정에 쓰지 않는다 — 지워도 전략이 그대로 돈다', () => {
    const judging = engineSrc
      .split('\n')
      .filter((line) => line.toLowerCase().includes('webhook'))
      .filter((line) => !line.trim().startsWith('#'))
    expect(judging).toEqual([])
  })

  it('살아있는 전략 수는 발화 상한 집계와 같은 기준이다', () => {
    expect(routeSrc).toContain('def _active_strategy_counts(')
    expect(routeSrc).toContain('ScheduledStrategy.status.in_(ACTIVE_STRATEGY_STATUSES)')
  })
})

describe('배선 — 화면이 이 한 벌을 쓰는가', () => {
  it('삭제 확인을 누른 행에만 선다 (평상시 카드 세로 0픽셀)', () => {
    expect(panelSrc).toContain('webhookDeleteWarnShort')
    expect(panelSrc).toContain('webhookDeleteWarnNote')
    expect(panelSrc).toContain('confirmDeleteId === w.id\n                    && webhookDeleteWarnShort(')
    expect(panelSrc).toContain('title={webhookDeleteWarnNote({ activeStrategyCount: w.active_strategy_count }) ?? \'\'}')
  })

  it('삭제 성공 토스트도 같은 한 벌로 꼬리를 붙인다', () => {
    expect(panelSrc).toContain('webhookDeleteWarnToastSuffix({ activeStrategyCount: w.active_strategy_count })')
  })

  it('화면이 제 문장을 따로 짓지 않는다', () => {
    expect(panelSrc).not.toContain('그대로 돕니다')
  })
})
