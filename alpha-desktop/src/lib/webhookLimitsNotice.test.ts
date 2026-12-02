import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  WEBHOOK_LIMITS_NOTICE_FALLBACK,
  webhookLimits,
  webhookLimitsNote,
  webhookLimitsNotice,
} from './webhookLimitsNotice'

const panelSrc = readFileSync(
  join(__dirname, '../components/webhooks/WebhookPanel.tsx'),
  'utf-8',
)
const routeSrc = readFileSync(
  join(__dirname, '../../../alpha-backend/app/api/routes/webhooks.py'),
  'utf-8',
)

const ROW = { min_fire_interval_sec: 60, max_active_strategies: 3 }

describe('webhookLimitsNotice — 서버가 보낸 두 숫자', () => {
  it('둘 다 읽은 회에 초·개를 적는다', () => {
    const text = webhookLimitsNotice([ROW])
    expect(text).toContain('최소 60초 간격')
    expect(text).toContain('3개까지')
    expect(text).toContain('429/409')
  })

  it('`.env` 로 바뀐 값을 그대로 쓴다 (60·3 을 박아 쓰지 않는다)', () => {
    const text = webhookLimitsNotice([{ min_fire_interval_sec: 120, max_active_strategies: 10 }])
    expect(text).toContain('최소 120초 간격')
    expect(text).toContain('10개까지')
    expect(text).not.toContain('60초')
    expect(text).not.toContain('3개')
  })

  it('행마다 같은 서버 상수라 어느 행에서 읽어도 같다', () => {
    const many = [ROW, ROW, ROW]
    expect(webhookLimitsNotice(many)).toBe(webhookLimitsNotice([ROW]))
  })

  it('숫자를 실은 첫 행에서 읽는다 — 구버전 행이 앞에 섞여도 찾아낸다', () => {
    const text = webhookLimitsNotice([{}, { max_active_strategies: null }, ROW])
    expect(text).toContain('최소 60초 간격')
    expect(text).toContain('3개까지')
  })

  it('두 칸이 서로 다른 행에 있어도 둘 다 읽는다', () => {
    const text = webhookLimitsNotice([
      { min_fire_interval_sec: 45 },
      { max_active_strategies: 5 },
    ])
    expect(text).toContain('최소 45초 간격')
    expect(text).toContain('5개까지')
  })
})

describe('못 읽은 회 — 숫자를 짓지 않는다(§178)', () => {
  const blind = [
    { label: '웹훅 0개', rows: [] as never[] },
    { label: 'null 응답', rows: null },
    { label: 'undefined 응답', rows: undefined },
    { label: '구버전 응답(칸 없음)', rows: [{}] },
    { label: '두 칸 다 null', rows: [{ min_fire_interval_sec: null, max_active_strategies: null }] },
    { label: 'NaN', rows: [{ min_fire_interval_sec: Number.NaN, max_active_strategies: Number.NaN }] },
    { label: '0', rows: [{ min_fire_interval_sec: 0, max_active_strategies: 0 }] },
    { label: '음수', rows: [{ min_fire_interval_sec: -60, max_active_strategies: -3 }] },
    { label: '문자열', rows: [{ min_fire_interval_sec: '60', max_active_strategies: '3' } as never] },
  ]

  for (const c of blind) {
    it(`${c.label} — 종전 문장 그대로 (숫자 0글자)`, () => {
      const text = webhookLimitsNotice(c.rows as never)
      expect(text).toBe(WEBHOOK_LIMITS_NOTICE_FALLBACK)
      // 사유 코드(429/409)는 종전부터 있던 글자다 — ★제한 숫자★ 가 0글자여야 한다
      expect(text).not.toMatch(/\d+초/)
      expect(text).not.toMatch(/\d+개/)
    })
  }

  it('한쪽만 읽은 회에 다른 쪽을 지어내지 않는다 — 간격만 아는 회', () => {
    const text = webhookLimitsNotice([{ min_fire_interval_sec: 60 }])
    expect(text).toContain('최소 60초 간격')
    expect(text).not.toMatch(/\d+개/)
    expect(text).toContain('서버에서 제한')
  })

  it('한쪽만 읽은 회에 다른 쪽을 지어내지 않는다 — 상한만 아는 회', () => {
    const text = webhookLimitsNotice([{ max_active_strategies: 3 }])
    expect(text).toContain('3개까지')
    expect(text).not.toMatch(/\d+초/)
    expect(text).toContain('서버에서 제한')
  })

  it('실수는 내림한다 (「60.7초」 같은 글자 0건)', () => {
    expect(webhookLimitsNotice([{ min_fire_interval_sec: 60.7, max_active_strategies: 3.2 }]))
      .toContain('최소 60초 간격')
    expect(webhookLimits([{ min_fire_interval_sec: 60.7 }]).intervalSec).toBe(60)
  })
})

describe('webhookLimitsNote — 전문(hover)', () => {
  it('429 는 기다리면 저절로 풀린다고 적는다 (상한과 다른 점)', () => {
    const note = webhookLimitsNote([ROW])!
    expect(note).toContain('60초')
    expect(note).toContain('발화 횟수도 늘지 않습니다')
    expect(note).toContain('저절로')
  })

  it('간격을 못 읽은 회엔 전문이 0줄', () => {
    expect(webhookLimitsNote([{ max_active_strategies: 3 }])).toBeNull()
    expect(webhookLimitsNote([])).toBeNull()
  })
})

describe('글자 위생', () => {
  const texts = [
    webhookLimitsNotice([ROW]),
    webhookLimitsNotice([{ min_fire_interval_sec: 60 }]),
    webhookLimitsNotice([{ max_active_strategies: 3 }]),
    WEBHOOK_LIMITS_NOTICE_FALLBACK,
    webhookLimitsNote([ROW])!,
  ]

  it('백엔드 칸 이름·내부 영문이 고객 글자로 새지 않는다', () => {
    for (const text of texts) {
      for (const leak of [
        'min_fire_interval_sec',
        'max_active_strategies',
        'WEBHOOK_MIN_FIRE_INTERVAL_SEC',
        'WEBHOOK_MAX_ACTIVE_STRATEGIES',
        'Retry-After',
        'last_fired_at',
        'fire_count',
        '.env',
      ]) {
        expect(text).not.toContain(leak)
      }
      expect(text).not.toMatch(/[a-z]+_[a-z]+/)
    }
  })

  it('컴플라이언스 금지 표현 0건', () => {
    for (const text of texts) {
      for (const banned of ['자동매매', '수익보장', '수익 보장', '투자자문', '일임', '원금']) {
        expect(text).not.toContain(banned)
      }
    }
  })

  it('한 문장이다 — 고지문 줄이 늘어나지 않게 길이가 종전과 비슷하다', () => {
    const base = WEBHOOK_LIMITS_NOTICE_FALLBACK.length
    for (const text of texts.slice(0, 3)) {
      expect(text.length).toBeLessThanOrEqual(base)
      expect(text).not.toContain('\n')
    }
  })
})

describe('배선 — 이 줄을 실제로 그리는가', () => {
  it('고지문이 순수함수를 부른다 (문장을 제자리에서 짓지 않는다)', () => {
    expect(panelSrc).toContain('webhookLimitsNotice(items)')
    expect(panelSrc).toContain('webhookLimitsNote(items)')
  })

  it('패널이 제한 숫자를 박아 쓰지 않는다', () => {
    expect(panelSrc).not.toContain('최소 60초')
    expect(panelSrc).not.toContain('동시 활성 전략 수가 서버에서 제한되며')
  })
})

describe('백엔드 — 화면이 읽는 숫자가 발화 판정과 같은 값인가', () => {
  it('목록·토글·생성 응답이 간격을 싣는다', () => {
    expect(routeSrc).toContain('"min_fire_interval_sec": MIN_FIRE_INTERVAL_SEC')
  })

  it('거절 판정이 쓰는 상수와 같은 이름이다 (두 벌이 아니다)', () => {
    expect(routeSrc).toContain('if elapsed < MIN_FIRE_INTERVAL_SEC:')
    expect(routeSrc).toContain('MIN_FIRE_INTERVAL_SEC = int(os.getenv("WEBHOOK_MIN_FIRE_INTERVAL_SEC", "60"))')
  })

  it('무인증 발화 응답에는 이 칸이 가지 않는다 (`_to_dict` 를 쓰지 않는다)', () => {
    const fire = routeSrc.slice(routeSrc.indexOf('def fire_webhook'))
    expect(fire).not.toContain('_to_dict')
  })
})
