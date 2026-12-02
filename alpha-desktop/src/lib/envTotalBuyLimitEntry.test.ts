import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { envTotalBuyLimitNotes } from './envTotalBuyLimitEntry'
import { DEFAULT_ENV_SETTINGS } from '../store/useEnvSettingsStore'

/* 조각 `ᵈʳᵛ-ᵉⁿᵛᵗᵒᵗᶜᵃᵖ` — 환경설정 「총 매수금액 제한」 은 ⟪말없이 고쳐져 실리는⟫ 칸이
   아니라 ★실리는 자리가 아예 0곳★ 인 칸이다. 이 파일은 ⑴ 한도를 걸었을 때만 말하는지 ·
   ⑵ 이웃 칸을 이미 걸어 둔 고객에게 두 번 권하지 않는지 ·
   ⑶ ★「읽는 자리 0곳」 이 지금도 사실인지★ 를 **소스로** 센다.
   ⑶ 이 중요하다 — 나중에 누가 이 칸을 실제로 싣게 되면 이 시험이 빨개지고,
   그때는 안내 문구를 지우거나 고쳐야 한다(§178 · 거짓이 되는 문장을 남기지 않는다). */

const read = (rel: string) => readFileSync(resolve(__dirname, '..', rel), 'utf8')

describe('envTotalBuyLimitNotes — 한도를 걸어 둔 고객에게만 말한다', () => {
  it('★기본값은 0픽셀★ 저장소 기본(`totalBuyLimit: \'\'`)에서 0줄이다', () => {
    expect(DEFAULT_ENV_SETTINGS.totalBuyLimit).toBe('')
    expect(envTotalBuyLimitNotes(DEFAULT_ENV_SETTINGS)).toEqual([])
  })

  it('★빈칸·0 은 둘 다 「무제한」 이라 말하지 않는다★ (거짓 기대가 없다)', () => {
    for (const v of ['', '   ', '0', '0.0', '-0', 0]) {
      expect(envTotalBuyLimitNotes({ totalBuyLimit: v as string })).toEqual([])
    }
  })

  it('칸을 안 넘기면 침묵한다 — 모르면 말하지 않는다', () => {
    expect(envTotalBuyLimitNotes({})).toEqual([])
    expect(envTotalBuyLimitNotes({ totalBuyLimit: null })).toEqual([])
    expect(envTotalBuyLimitNotes({ totalBuyLimit: undefined })).toEqual([])
  })

  it('숫자로 안 읽히는 값은 ⟪한도를 걸었다⟫ 고 볼 수 없다 — 0줄', () => {
    for (const v of ['abc', 'NaN', '원']) {
      expect(envTotalBuyLimitNotes({ totalBuyLimit: v })).toEqual([])
    }
  })

  it('★한도를 적으면 ⟪읽는 자리가 0곳⟫ 이라고 말한다 — 적은 금액을 그대로 되읽는다★', () => {
    const notes = envTotalBuyLimitNotes({ totalBuyLimit: '5000000' })
    expect(notes).toHaveLength(2)
    expect(notes[0]).toContain('**5,000,000원**')
    expect(notes[0]).toContain('**0곳**')
    expect(notes[0]).toContain('**매수 총액이 막히지 않습니다**')
    // 네 경로를 전부 이름으로 적는다 — 「어딘가에서는 되지 않을까」 를 남기지 않는다.
    expect(notes[0]).toContain('전략 등록·조건검색식 등록·이미지 제안·AI 추천')
  })

  it('세 자리 쉼표가 들어간다 — 원 단위 금액을 붙여 읽게 두지 않는다', () => {
    expect(envTotalBuyLimitNotes({ totalBuyLimit: '500000000' })[0]).toContain('**500,000,000원**')
    expect(envTotalBuyLimitNotes({ totalBuyLimit: 100000 })[0]).toContain('**100,000원**')
  })

  it('★이웃 칸을 안 걸어 둔 고객에게는 그 칸을 알려준다★ — 할 수 있는 일을 말한다', () => {
    const notes = envTotalBuyLimitNotes({ totalBuyLimit: '5000000', perStockBuyLimit: '' })
    expect(notes).toHaveLength(2)
    expect(notes[1]).toContain('**종목당 매수금액 제한**')
    expect(notes[1]).toContain('**원화 계좌**')
  })

  it('★이미 걸어 둔 고객에게 두 번 권하지 않는다★ — 아는 사실을 되풀이하지 않는다', () => {
    const notes = envTotalBuyLimitNotes({ totalBuyLimit: '5000000', perStockBuyLimit: '1000000' })
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('**0곳**')
  })

  it('음수도 ⟪0 이 아닌 수⟫ 다 — 한도로 읽히므로 말한다', () => {
    const notes = envTotalBuyLimitNotes({ totalBuyLimit: '-5000000' })
    expect(notes.length).toBeGreaterThan(0)
    expect(notes[0]).toContain('**-5,000,000원**')
  })
})

describe('★「읽는 자리 0곳」 은 지금도 사실이다 — 소스로 센다(§178)★', () => {
  /** 환경설정 값을 **전략 폼을 거치지 않고** 그대로 싣는 세 경로 + 전략 등록 폼. */
  const SENDERS = [
    'components/trading/StrategyForm.tsx',
    'components/condition/RegisterConfirmModal.tsx',
    'components/modals/ImageProposeModal.tsx',
    'components/trading/AIRecommendations.tsx',
  ]

  it('등록하는 네 자리 중 `totalBuyLimit` 를 읽는 곳이 0곳이다', () => {
    for (const p of SENDERS) {
      expect(read(p)).not.toContain('totalBuyLimit')
    }
  })

  it('★같은 네 자리가 이웃 칸은 읽는다★ — 「grep 이 못 찾았다」 가 아니라는 대조다', () => {
    for (const p of SENDERS) {
      expect(read(p)).toContain('perStockBuyLimit')
    }
  })

  it('백엔드 설정 모델에 그 칸이 없다 — 서버로 올라가지도 않는다', () => {
    const src = readFileSync(
      resolve(__dirname, '../../../alpha-backend/app/api/routes/settings.py'),
      'utf8',
    )
    expect(src).not.toContain('totalBuyLimit')
    // 대조: 같은 모델에 있는 다른 환경설정 칸은 실제로 들어 있다.
    expect(src).toContain('recommendLimit')
  })

  it('환경설정 모달이 이 안내를 ⟪말만 하는 상자⟫ 에 넣었다 — [적용]을 막지 않는다', () => {
    const src = read('components/modals/EnvSettingsModal.tsx')
    expect(src).toContain('const totalCapNotes = envTotalBuyLimitNotes(draft)')
    // ★줄 전체를 박지 않는다★ 같은 상자에 다른 조각이 줄을 더 넣을 수 있다
    // (조각 `ᵈʳᵛ-ᵉⁿᵛᵈᵉᵃᵈᵗᵒᵍ` 이 `basicToggleNotes` 를 더했다) — 이 시험이 지킬 것은
    // 「`totalCapNotes` 가 ⟪말만 하는 상자⟫ 에 들어 있다」 하나다.
    expect(src).toMatch(/const silentNotes = \[[^\]]*\.\.\.totalCapNotes/)
    // [적용]을 막는 것은 여전히 ⟪서버가 거절하는 값⟫ 하나뿐이다.
    expect(src).toContain('disabled={rejectNotes.length > 0}')
  })
})
