/**
 * ᵈʳᵛ-ʷʰᵏᵈᵉᵃᵈⁱⁿˢᵗ — «연결 계좌가 지워진 웹훅» 을 카드가 말하는가.
 *
 * ★단정은 전부 소스로 대조한다★ 아래 ⓐ~ⓒ 는 백엔드 파일을 직접 읽어 센다 —
 *  머리주석이 적은 근거가 뒤에 바뀌면 이 파일이 빨개진다.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  webhookDeadInstanceKind, webhookDeadInstanceLabel,
  webhookDeadInstanceNote, webhookDeadInstanceShort,
} from './webhookDeadInstance'

const BACKEND = resolve(__dirname, '../../../alpha-backend')
const read = (p: string) => readFileSync(resolve(BACKEND, p), 'utf8')

/** 함수 몸통만 잘라 낸다 — 같은 파일의 다른 함수에 걸리지 않게. */
function pyFunctionBody(src: string, header: string): string {
  const at = src.indexOf(header)
  expect(at, `${header} 를 찾지 못했다`).toBeGreaterThanOrEqual(0)
  const rest = src.slice(at + header.length)
  // 다음 최상위 정의(열 0 의 def/@/class)까지
  const m = rest.match(/\n(?=(?:@|def |class |async def ))/)
  return m ? rest.slice(0, m.index) : rest
}

describe('ⓐ 근거 — 계좌 삭제는 웹훅을 보지 않는다', () => {
  it('delete_instance 함수 몸통에 WebhookTrigger 가 0건이다', () => {
    const body = pyFunctionBody(read('app/api/routes/instances.py'), 'async def delete_instance(')
    expect(body).toContain('db.delete(inst)')
    expect(body).not.toMatch(/WebhookTrigger/)
    expect(body).not.toMatch(/webhook/i)
  })

  it('웹훅 모델에 instance_id FK cascade 가 없다 — 웹훅 행은 남는다', () => {
    const src = read('app/models/webhook_trigger.py')
    expect(src).toMatch(/instance_id/)
    expect(src).not.toMatch(/ondelete\s*=\s*["']CASCADE["']/i)
  })
})

describe('ⓑ 근거 — 그 웹훅의 발화는 매번 거절된다', () => {
  const sched = read('app/api/routes/scheduled_strategy.py')
  const hooks = read('app/api/routes/webhooks.py')

  it('register_scheduled_strategy 는 인스턴스를 못 찾으면 404 를 던진다', () => {
    expect(sched).toMatch(/TradingInstance\.id\s*==\s*body\.instance_id/)
    expect(sched).toMatch(/raise HTTPException\(404,\s*"인스턴스를 찾을 수 없습니다\."\)/)
  })

  it('fire_webhook 은 그 404 를 409 로 바꿔 거절한다', () => {
    const body = pyFunctionBody(hooks, 'def fire_webhook(')
    expect(body).toMatch(/except HTTPException:/)
    expect(body).toMatch(/409,\s*"저장된 설정으로 전략을 생성할 수 없습니다/)
  })

  it('★거절된 회에는 발화 횟수·시각이 늘지 않는다★ — 둘 다 성공 뒤에만 있다', () => {
    const body = pyFunctionBody(hooks, 'def fire_webhook(')
    const regAt = body.indexOf('register_scheduled_strategy(')
    const cntAt = body.indexOf('w.fire_count = ')
    const atAt = body.indexOf('w.last_fired_at = now')
    expect(regAt).toBeGreaterThanOrEqual(0)
    expect(cntAt).toBeGreaterThan(regAt)
    expect(atAt).toBeGreaterThan(regAt)
  })

  it('★연결 계좌를 옮길 길은 여전히 없다★ — PATCH 는 instance_id 를 받지 않는다', () => {
    // 조각 ᵈʳᵛ-ʷʰᵏᵖᵃˢˢ 가 같은 라우트에 passphrase 재설정을 더했다(토큰을 지킨 채
    // 비밀만 바꾸는 길). 계좌를 옮기는 칸은 ★여전히 0개★ 다 — 그게 이 조각의 근거다.
    const at = hooks.indexOf('class WebhookPatch(BaseModel):')
    expect(at).toBeGreaterThan(0)
    const after = hooks.slice(at)
    const schema = after.slice(0, after.indexOf('\nclass '))
    expect(schema).not.toMatch(/instance_id/)
    const body = pyFunctionBody(hooks, 'def patch_webhook(')
    expect(body).not.toMatch(/instance_id/)
  })
})

describe('ⓒ 판정 — 못 찾은 것과 사라진 것은 다르다(§178)', () => {
  it('찾았으면 ok 이고 세 글자가 전부 null 이다 (0픽셀)', () => {
    const i = { found: true, loaded: true, linkedCount: 3 }
    expect(webhookDeadInstanceKind(i)).toBe('ok')
    expect(webhookDeadInstanceLabel(i)).toBeNull()
    expect(webhookDeadInstanceShort(i)).toBeNull()
    expect(webhookDeadInstanceNote(i)).toBeNull()
  })

  it('찾았으면 loaded·linkedCount 가 무엇이든 ok 다', () => {
    for (const loaded of [true, false, undefined]) {
      for (const linkedCount of [0, 1, undefined, NaN, -5]) {
        expect(webhookDeadInstanceKind({ found: true, loaded, linkedCount })).toBe('ok')
      }
    }
  })

  it('★조회 전/실패 — 멀쩡한 웹훅에 빨간 줄을 세우지 않는다★', () => {
    for (const linkedCount of [0, 1, 9]) {
      const i = { found: false, loaded: false, linkedCount }
      expect(webhookDeadInstanceKind(i)).toBe('unknown')
      expect(webhookDeadInstanceShort(i)).toBeNull()
      expect(webhookDeadInstanceLabel(i)).toBeNull()
    }
    const undef = { found: false, linkedCount: 2 }
    expect(webhookDeadInstanceKind(undef)).toBe('unknown')
  })

  it('★하이드레이트 전(연결 계좌 0개)도 침묵한다 — 정말 0개인지 가를 수 없다★', () => {
    // ★유한한 수가 아니면 «셌다» 고 보지 않는다★ Infinity·NaN 은 집계 결과가 아니다
    for (const linkedCount of [0, undefined, NaN, Infinity, -Infinity, -3, 0.4]) {
      const i = { found: false, loaded: true, linkedCount }
      expect(webhookDeadInstanceKind(i)).toBe('unknown')
      expect(webhookDeadInstanceShort(i)).toBeNull()
    }
  })

  it('목록을 믿을 수 있는데 없다 — gone', () => {
    const i = { found: false, loaded: true, linkedCount: 2 }
    expect(webhookDeadInstanceKind(i)).toBe('gone')
    expect(webhookDeadInstanceLabel(i)).toBe('연결 계좌 없음 (삭제됨)')
    expect(webhookDeadInstanceShort(i)).toBeTruthy()
    expect(webhookDeadInstanceNote(i)).toBeTruthy()
  })

  it('유한한 1개 이상이면 gone 이다', () => {
    for (const linkedCount of [1, 1.9, 7, 2000]) {
      expect(webhookDeadInstanceKind({ found: false, loaded: true, linkedCount })).toBe('gone')
    }
  })
})

describe('ⓓ 글자 — 내부 값·금지 표현 0건', () => {
  const gone = { found: false, loaded: true, linkedCount: 2 }
  const all = [
    webhookDeadInstanceLabel(gone)!,
    webhookDeadInstanceShort(gone)!,
    webhookDeadInstanceNote(gone)!,
  ]

  it('★DB 행 번호·백엔드 칸 이름이 새지 않는다★', () => {
    for (const s of all) {
      expect(s).not.toMatch(/인스턴스 #/)
      expect(s).not.toMatch(/instance_id|backendId|fire_count|last_fired_at|url_token/)
      expect(s).not.toMatch(/HTTPException|TradingInstance|WebhookTrigger/)
      expect(s).not.toMatch(/\b(404|409|410|429)\b/)
    }
  })

  it('★컴플라이언스 금지어 0건★', () => {
    for (const s of all) {
      for (const bad of ['자동매매', '수익보장', '원금보장', '투자자문', '일임', '수익공증']) {
        expect(s, `${bad} 가 들어 있다`).not.toContain(bad)
      }
    }
  })

  it('고객이 할 수 있는 일을 적는다 — 삭제하고 다시 만들기', () => {
    expect(webhookDeadInstanceShort(gone)).toContain('삭제하고 다시 만드세요')
    expect(webhookDeadInstanceNote(gone)).toContain('다시 만드세요')
    // 얼어 있는 두 숫자의 까닭도 hover 에 적는다
    expect(webhookDeadInstanceNote(gone)).toContain('발화 횟수')
  })
})

describe('ⓔ 배선 — 카드가 실제로 그 한 벌을 쓴다', () => {
  const panel = readFileSync(
    resolve(__dirname, '../components/webhooks/WebhookPanel.tsx'), 'utf8',
  )

  it('세 함수를 전부 부른다', () => {
    // ★문자열을 쪼개 적는다★ 통째로 적으면 `scripts/check_all.py` 의 import 스캐너가
    //   이 테스트 파일 자신이 그 경로를 import 한다고 읽어 「없는 경로」로 센다.
    expect(panel).toContain(`from '../../lib/${'webhookDeadInstance'}'`)
    expect(panel).toMatch(/webhookDeadInstanceLabel\(/)
    expect(panel).toMatch(/webhookDeadInstanceShort\(/)
    expect(panel).toMatch(/webhookDeadInstanceNote\(/)
  })

  it('★줄을 세우는 조건이 판정 그 자체다★ — 앞에 상수로 막아 두지 않았다', () => {
    // `{false && webhookDeadInstanceShort(...)}` 처럼 한 줄로 꺼 두면 여기서 빨개진다.
    expect(panel).toContain(
      '{webhookDeadInstanceShort(deadInstanceInput(w.instance_id)) && (',
    )
    expect(panel).not.toMatch(/(?:false|0|null|undefined)\s*&&\s*webhookDeadInstance/)
  })

  it('★🏦 칸의 DB 행 번호는 판정이 침묵한 회에만 남는다★', () => {
    // 라벨이 `?? \`인스턴스 #...\`` 꼴로 **뒤에** 와야 한다 — 앞서면 종전 결함 그대로다.
    const at = panel.indexOf('webhookDeadInstanceLabel(')
    const fallback = panel.indexOf('`인스턴스 #${backendInstanceId}`')
    expect(at).toBeGreaterThanOrEqual(0)
    expect(fallback).toBeGreaterThan(at)
    expect(panel.slice(at, fallback)).toMatch(/\?\?/)
  })

  it('★손으로 적은 두 번째 벌이 없다★ — 문장은 lib 에만 있다', () => {
    expect(panel).not.toContain('연결 계좌 없음 (삭제됨)')
    expect(panel).not.toContain('신호가 와도 전략이 만들어지지 않습니다')
  })

  it('판정을 세 군데가 같은 입력으로 쓴다', () => {
    expect(panel).toMatch(/const deadInstanceInput = \(backendInstanceId: number\)/)
    expect(panel).toMatch(/loaded: instancesLoaded/)
    expect(panel).toMatch(/linkedCount,/)
  })
})
