import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  brokerKeyToSend, hasEdgeWhitespace, hasInnerWhitespace, brokerKeyPasteNotes,
} from './brokerKeyPaste'

const KEY = 'PS9xAbCdEf0123456789'
const SEC = 'sEcReT0123456789abcdefgh'

describe('brokerKeyToSend — 보낼 값', () => {
  it('앞뒤 공백·줄바꿈을 떼어낸다 (붙여넣기에 따라온 것)', () => {
    expect(brokerKeyToSend(`  ${KEY}\n`)).toBe(KEY)
    expect(brokerKeyToSend(`\t${KEY} `)).toBe(KEY)
  })
  it('가운데 공백은 건드리지 않는다 — 고객이 넣은 글자를 지우지 않는다', () => {
    expect(brokerKeyToSend(` PS9x Ab \n`)).toBe('PS9x Ab')
  })
  it('깨끗한 값은 한 글자도 바꾸지 않는다', () => {
    expect(brokerKeyToSend(KEY)).toBe(KEY)
  })
  it('빈 값·null 에 터지지 않는다', () => {
    expect(brokerKeyToSend('')).toBe('')
    expect(brokerKeyToSend(undefined as unknown as string)).toBe('')
  })
})

describe('공백 세기', () => {
  it('앞뒤 공백을 센다', () => {
    expect(hasEdgeWhitespace(` ${KEY}`)).toBe(true)
    expect(hasEdgeWhitespace(`${KEY}\n`)).toBe(true)
    expect(hasEdgeWhitespace(KEY)).toBe(false)
  })
  it('★전부 공백은 세지 않는다★ — 빈칸 가드가 이미 말하는 자리다', () => {
    expect(hasEdgeWhitespace('   ')).toBe(false)
    expect(hasEdgeWhitespace('')).toBe(false)
  })
  it('가운데 공백을 센다 (앞뒤를 떼어낸 뒤 남는 것만)', () => {
    expect(hasInnerWhitespace(` PS9x Ab `)).toBe(true)
    expect(hasInnerWhitespace(`PS9x\nAb`)).toBe(true)
    expect(hasInnerWhitespace(` ${KEY} `)).toBe(false)
  })
})

const LABELS = { keyLabel: 'App Key', secretLabel: 'App Secret' }

describe('brokerKeyPasteNotes — 말', () => {
  it('깨끗하면 ★0줄★ (화면 0픽셀)', () => {
    expect(brokerKeyPasteNotes({ ...LABELS, apiKey: KEY, apiSecret: SEC })).toEqual([])
  })
  it('빈 칸에는 아무 말도 하지 않는다 — 필수칸 가드의 몫이다', () => {
    expect(brokerKeyPasteNotes({ ...LABELS, apiKey: '', apiSecret: '' })).toEqual([])
  })
  it('앞뒤 공백이면 ⟪떼어낸다⟫ 고 적고 그 칸 이름을 부른다', () => {
    const n = brokerKeyPasteNotes({ ...LABELS, apiKey: `${KEY}\n`, apiSecret: SEC })
    expect(n).toHaveLength(1)
    expect(n[0]).toContain('App Key')
    expect(n[0]).toContain('떼어냅니다')
  })
  it('가운데 공백이면 ⟪거절된다⟫ 고 적는다 — 떼어낸다고 말하지 않는다', () => {
    const n = brokerKeyPasteNotes({ ...LABELS, apiKey: 'PS9x Ab', apiSecret: SEC })
    expect(n).toHaveLength(1)
    expect(n[0]).toContain('거절됩니다')
    expect(n[0]).not.toContain('떼어냅니다')
  })
  it('두 칸이 다 더러우면 두 줄 — 칸 이름이 서로 다르다', () => {
    const n = brokerKeyPasteNotes({ ...LABELS, apiKey: ` ${KEY}`, apiSecret: `${SEC} ` })
    expect(n).toHaveLength(2)
    expect(n[0]).toContain('App Key')
    expect(n[1]).toContain('App Secret')
  })
  it('시크릿 칸이 화면에 없으면 그 값은 세지 않는다', () => {
    const n = brokerKeyPasteNotes({
      ...LABELS, apiKey: KEY, apiSecret: ` 옛값 `, needsSecret: false,
    })
    expect(n).toEqual([])
  })
  it('칸 이름은 증권사마다 다르다 — 화면이 준 그 글자를 쓴다', () => {
    const n = brokerKeyPasteNotes({
      keyLabel: 'Access Key', secretLabel: 'Secret Key',
      apiKey: ` ${KEY}`, apiSecret: SEC,
    })
    expect(n[0]).toContain('Access Key')
    expect(n[0]).not.toContain('App Key')
  })
})

// ── 배선을 소스로 센다 — 규칙만 초록이고 화면이 안 쓰면 고객에게 0픽셀이다 ──
const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8')

describe('배선 — 키를 보내는 PC 세 자리가 전부 떼어낸 값을 보낸다', () => {
  it('「증권사 추가」(InstanceAddModal) 가 생성에 brokerKeyToSend 를 쓴다', () => {
    const src = read('../components/modals/InstanceAddModal.tsx')
    expect(src).toContain('brokerKeyToSend')
    expect(src).toContain('api_key: needsKey ? brokerKeyToSend(apiKey)')
    expect(src).toContain('api_secret: needsKey ? brokerKeyToSend(apiSecret)')
    expect(src).toContain('brokerKeyPasteNotes')
  })
  it('온보딩(Step2Broker) 이 ★연결 테스트와 계좌 생성 둘 다★ 떼어낸 값을 보낸다', () => {
    const src = read('../components/login/Step2Broker.tsx')
    expect(src).toContain('brokerKeyToSend')
    // 테스트 호출 — 이 자리가 원본이면 고객은 ⟪테스트도 실패⟫ 하며 사유를 못 읽는다
    expect(src).toContain('api_key: brokerKeyToSend(apiKey)')
    expect(src).toContain('api_secret: brokerKeyToSend(apiSecret)')
    // 생성 호출
    expect(src).toContain('api_key: needsKey ? brokerKeyToSend(apiKey)')
    expect(src).toContain('brokerKeyPasteNotes')
  })
  it('「API 키 다시 넣기」는 ★종전부터★ 떼어내고 있었다(이 조각이 센 비대칭의 근거)', () => {
    const src = read('../components/modals/InstanceKeyRelinkModal.tsx')
    expect(src).toMatch(/api_key:\s*apiKey\.trim\(\)/)
  })
  it('★원본을 그대로 보내는 자리가 PC 에 0곳이다★', () => {
    for (const p of [
      '../components/modals/InstanceAddModal.tsx',
      '../components/login/Step2Broker.tsx',
    ]) {
      const src = read(p)
      // `api_key: apiKey` · `api_secret: apiSecret` (떼어내지 않은 원본) 이 남아 있으면 유죄
      expect(src).not.toMatch(/api_(key|secret):\s*api(Key|Secret)\s*,/)
      expect(src).not.toMatch(/api_(key|secret):\s*needsKey \? api(Key|Secret)\s*:/)
    }
  })
})
