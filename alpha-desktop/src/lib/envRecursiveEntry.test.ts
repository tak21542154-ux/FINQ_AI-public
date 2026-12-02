import { describe, it, expect } from 'vitest'
import {
  envRecursiveMaxHelp,
  envRecursiveSentLabel,
  envSentRecursive,
  envSentRecursiveMaxCycles,
} from './envRecursiveEntry'
import { DEFAULT_ENV_SETTINGS } from '../store/useEnvSettingsStore'
import { FORM_SAVE_RECURSIVE_MAX, formSentRecursiveMaxCycles } from './scheduledEntry'

const on = (recursiveMaxCycles: string) => ({ recursive: '사용' as const, recursiveMaxCycles })

describe('envSentRecursive — 네 경로에 흩어져 있던 식 한 벌', () => {
  it("'사용' 만 true 다", () => {
    expect(envSentRecursive({ recursive: '사용' })).toBe(true)
    expect(envSentRecursive({ recursive: '사용안함' })).toBe(false)
  })

  it('★저장본에 칸이 없으면 false★ — 옛 localStorage 와 기본값이 같은 답을 낸다', () => {
    expect(envSentRecursive({})).toBe(false)
    expect(envSentRecursive({ recursive: null })).toBe(false)
    expect(envSentRecursive(DEFAULT_ENV_SETTINGS)).toBe(false)
  })
})

describe('envSentRecursiveMaxCycles — 등록이 싣는 값', () => {
  it('★반복매매를 끄면 칸에 무엇이 적혀 있든 0 이다★ 엔진이 그 수를 보지 않는다', () => {
    expect(envSentRecursiveMaxCycles({ recursive: '사용안함', recursiveMaxCycles: '3' })).toBe(0)
    expect(envSentRecursiveMaxCycles({ recursive: '사용안함', recursiveMaxCycles: '100' })).toBe(0)
  })

  it('켜고 적은 수는 그대로 실린다', () => {
    expect(envSentRecursiveMaxCycles(on('1'))).toBe(1)
    expect(envSentRecursiveMaxCycles(on('3'))).toBe(3)
    expect(envSentRecursiveMaxCycles(on('100'))).toBe(100)
  })

  it('★빈칸은 0 이고 그 0 은 ⟪만료까지 무제한⟫ 이다★', () => {
    expect(envSentRecursiveMaxCycles(on(''))).toBe(0)
    expect(envSentRecursiveMaxCycles(on('0'))).toBe(0)
  })

  it('★옛 저장본(키가 아예 없다)도 0 — 어제와 한 바이트도 같다(§178)★', () => {
    expect(envSentRecursiveMaxCycles({ recursive: '사용' })).toBe(0)
    expect(envSentRecursiveMaxCycles({ recursive: '사용', recursiveMaxCycles: undefined })).toBe(0)
    expect(envSentRecursiveMaxCycles({ recursive: '사용', recursiveMaxCycles: null })).toBe(0)
  })

  it('★서버가 거절할 값을 만들지 않는다★ 백엔드는 `ge=0, le=100` 정수다', () => {
    expect(envSentRecursiveMaxCycles(on('101'))).toBe(FORM_SAVE_RECURSIVE_MAX.max)
    expect(envSentRecursiveMaxCycles(on('9999'))).toBe(FORM_SAVE_RECURSIVE_MAX.max)
    expect(envSentRecursiveMaxCycles(on('-5'))).toBe(FORM_SAVE_RECURSIVE_MAX.min)
    expect(envSentRecursiveMaxCycles(on('2.5'))).toBe(3)
    expect(envSentRecursiveMaxCycles(on('abc'))).toBe(0)
    for (const raw of ['', '0', '1', '2.5', '-5', '101', '9999', 'abc']) {
      const sent = envSentRecursiveMaxCycles(on(raw))
      expect(Number.isInteger(sent)).toBe(true)
      expect(sent).toBeGreaterThanOrEqual(FORM_SAVE_RECURSIVE_MAX.min)
      expect(sent).toBeLessThanOrEqual(FORM_SAVE_RECURSIVE_MAX.max)
    }
  })

  it('★식은 전략 폼과 한 벌이다★ 켠 갈래는 `formSentRecursiveMaxCycles` 와 글자까지 같다', () => {
    for (const raw of ['', '0', '1', '3', '2.5', '-5', '100', '101', 'abc']) {
      expect(envSentRecursiveMaxCycles(on(raw))).toBe(formSentRecursiveMaxCycles(raw))
    }
  })

  it('★기본 환경설정으로 등록하면 0 이다★ — 이 조각이 기본값을 안 바꿨다는 증거', () => {
    expect(envSentRecursiveMaxCycles(DEFAULT_ENV_SETTINGS)).toBe(0)
    expect(DEFAULT_ENV_SETTINGS.recursive).toBe('사용안함')
    expect(DEFAULT_ENV_SETTINGS.recursiveMaxCycles).toBe('')
  })
})

describe('envRecursiveSentLabel — ⟪적은 값⟫ 이 아니라 ★실리는 값★ 을 말한다', () => {
  it('0 으로 눌리는 갈래는 ⟪무제한⟫ 이라는 뜻을 반드시 함께 적는다', () => {
    for (const raw of ['', '0', '-5', 'abc']) {
      expect(envRecursiveSentLabel(on(raw))).toBe('0 = 만료까지 무제한')
    }
  })

  it('한도가 실리는 갈래는 ★그 수★ 를 적는다 — 적은 수가 아니다', () => {
    expect(envRecursiveSentLabel(on('3'))).toBe('3바퀴까지')
    expect(envRecursiveSentLabel(on('101'))).toBe('100바퀴까지')
    expect(envRecursiveSentLabel(on('2.5'))).toBe('3바퀴까지')
  })

  it('★문구에 찍히는 수 = 실리는 수★ (둘이 갈라지면 그게 거짓말이다)', () => {
    for (const raw of ['', '0', '1', '3', '2.5', '-5', '100', '101', 'abc']) {
      const sent = envSentRecursiveMaxCycles(on(raw))
      const label = envRecursiveSentLabel(on(raw))
      expect(label).toBe(sent === 0 ? '0 = 만료까지 무제한' : `${sent}바퀴까지`)
    }
  })

  it('반복매매를 끈 화면은 ⟪무제한⟫ 을 말한다 — 실리는 수가 0 이다', () => {
    expect(envRecursiveSentLabel({ recursive: '사용안함', recursiveMaxCycles: '3' })).toBe('0 = 만료까지 무제한')
  })
})

describe('envRecursiveMaxHelp — 이 값이 어디까지 새는지 적는다', () => {
  it('서버 범위를 한 곳(`FORM_SAVE_RECURSIVE_MAX`)에서만 읽는다', () => {
    const help = envRecursiveMaxHelp()
    expect(help).toContain(`${FORM_SAVE_RECURSIVE_MAX.min}~${FORM_SAVE_RECURSIVE_MAX.max}회`)
  })

  it('★0 의 뜻을 말한다★ — 「반복 0회」로 읽히면 그게 거짓말이다', () => {
    expect(envRecursiveMaxHelp()).toContain('무제한')
  })

  it('전략 폼을 거치지 않는 세 경로를 이름으로 적는다', () => {
    const help = envRecursiveMaxHelp()
    for (const name of ['조건검색식 등록', '이미지 제안', 'AI 추천']) {
      expect(help).toContain(name)
    }
  })

  it('금지표현을 쓰지 않는다(컴플라이언스)', () => {
    const help = envRecursiveMaxHelp()
    for (const banned of ['자동매매', '수익보장', '일임', '투자자문']) {
      expect(help).not.toContain(banned)
    }
  })
})
