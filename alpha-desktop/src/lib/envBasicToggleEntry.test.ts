import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { envBasicToggleNotes } from './envBasicToggleEntry'
import { DEFAULT_ENV_SETTINGS } from '../store/useEnvSettingsStore'

/* 조각 `ᵈʳᵛ-ᵉⁿᵛᵈᵉᵃᵈᵗᵒᵍ` — 환경설정 「기본설정」의 두 토글은 ⟪말없이 고쳐져 실리는⟫ 칸이
   아니라 ★읽는 자리가 아예 0곳★ 인 칸이다. 이 파일은
   ⑴ 거짓 기대가 생기는 쪽에서만 말하는지 ·
   ⑵ 사실과 맞는 쪽에서는 0픽셀인지 ·
   ⑶ ★「읽는 자리 0곳」·「소리 0건」·「확인창은 조건 없이 뜬다」 가 지금도 사실인지★ 를
   **소스로** 센다.
   ⑶ 이 중요하다 — 나중에 누가 소리를 울리게 하거나 확인창을 이 값으로 가르게 되면
   이 시험이 빨개지고, 그때는 안내 문구를 지우거나 고쳐야 한다
   (§178 · 거짓이 되는 문장을 남기지 않는다). */

const read = (rel: string) => readFileSync(resolve(__dirname, '..', rel), 'utf8')

/* ★주석을 먼저 떼고 센다★ 이 결함을 기록해 두려면 소스 주석에 `alertSound`·`AudioContext`
   같은 낱말을 적어야 하는데, 그대로 세면 그 설명이 전부 위반으로 잡힌다
   (`noBlockingOrderConfirm.test.ts` 가 같은 이유로 같은 일을 한다). CRLF 를 먼저 떼는 것도
   같은 파일의 근거 그대로다 — 이 저장소의 `.tsx` 는 CRLF 다. */
const code = (rel: string) =>
  read(rel)
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(\/\/|\*|\/\*).*$/, ''))
    .join('\n')

describe('envBasicToggleNotes — 거짓 기대가 생기는 쪽에서만 말한다', () => {
  it('★저장소 기본값은 「소리 켜짐」 이라 소리 줄 하나가 선다★ (이것이 이 조각이 집은 결함이다)', () => {
    expect(DEFAULT_ENV_SETTINGS.alertSound).toBe(true)
    expect(DEFAULT_ENV_SETTINGS.orderConfirm).toBe(true)
    const notes = envBasicToggleNotes(DEFAULT_ENV_SETTINGS)
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('알림설정 [소리]')
    // 주문확인은 ⟪켜짐⟫ 이 사실과 맞으므로 기본값에서는 말하지 않는다.
    expect(notes[0]).not.toContain('주문확인')
  })

  it('★소리를 끈 고객에게는 0픽셀★ 조용한 앱과 맞는 사실이다', () => {
    expect(envBasicToggleNotes({ alertSound: false, orderConfirm: true })).toEqual([])
  })

  it('★주문확인을 켠 고객에게는 0픽셀★ 확인창이 뜨는 것과 맞는 사실이다', () => {
    const notes = envBasicToggleNotes({ alertSound: false, orderConfirm: true })
    expect(notes.join(' ')).not.toContain('주문확인')
  })

  it('주문확인을 끄면 ⟪그대로 뜬다⟫ 를 말한다', () => {
    const notes = envBasicToggleNotes({ alertSound: false, orderConfirm: false })
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('주문확인 [사용]')
    expect(notes[0]).toContain('그대로 뜹니다')
  })

  it('둘 다 거짓 기대인 고객에게는 두 줄 — 소리 먼저, 주문확인 다음', () => {
    const notes = envBasicToggleNotes({ alertSound: true, orderConfirm: false })
    expect(notes).toHaveLength(2)
    expect(notes[0]).toContain('알림설정 [소리]')
    expect(notes[1]).toContain('주문확인 [사용]')
  })

  it('칸을 안 넘기면 침묵한다 — 모르면 말하지 않는다', () => {
    expect(envBasicToggleNotes({})).toEqual([])
    expect(envBasicToggleNotes({ alertSound: null, orderConfirm: null })).toEqual([])
    expect(envBasicToggleNotes({ alertSound: undefined, orderConfirm: undefined })).toEqual([])
  })

  it('★사유를 지어내지 않는다★ 「저장공간」·「오류 코드」·금지표현 0글자', () => {
    const all = [
      ...envBasicToggleNotes({ alertSound: true, orderConfirm: false }),
    ].join(' ')
    for (const banned of ['자동매매', '수익보장', '일임', '투자자문', '오류 코드', '저장공간', 'undefined', 'null']) {
      expect(all).not.toContain(banned)
    }
  })

  it('소리 줄은 ★실제로 있는 길★ 을 가리킨다 — 마이페이지의 텔레그램 버튼', () => {
    const notes = envBasicToggleNotes({ alertSound: true })
    expect(notes[0]).toContain('마이페이지')
    expect(notes[0]).toContain('텔레그램')
    // 그 버튼이 지금도 그 화면에 있는가.
    expect(read('components/modals/MyPageModal.tsx')).toContain('✈ 텔레그램 알림 설정')
  })
})

describe('★근거가 지금도 사실인지 소스로 센다★', () => {
  it('`alertSound` 를 읽는 자리가 0곳이다 — 선언 2줄과 모달 토글 1곳이 전부다', () => {
    const store = read('store/useEnvSettingsStore.ts')
    // 선언과 기본값은 저장소에 있다(이 두 줄이 사라지면 안내의 전제가 무너진다).
    expect(store).toContain('alertSound: boolean')
    expect(store).toContain('alertSound: true,')
    // 모달 안에서도 ★그 낱말이 나오는 코드 줄이 1개★ 다 — 토글 자신뿐이고, 그 값으로
    // 무엇을 가르는 자리가 0곳이라는 뜻이다(주석은 먼저 떼고 센다).
    const hitLines = code('components/modals/EnvSettingsModal.tsx')
      .split('\n')
      .filter((l) => l.includes('alertSound'))
    expect(hitLines).toHaveLength(1)
    expect(hitLines[0]).toContain('ToggleBtn')
  })

  it('이 앱에 ★소리를 내는 호출이 0건★ 이다 (안내가 그렇게 말한다)', () => {
    // 세는 자리는 ⟪소리를 낼 수 있는 유일한 길들⟫ 이다 — 렌더러의 오디오 API 다.
    for (const rel of [
      'components/modals/EnvSettingsModal.tsx',
      'components/trading/OrderPanel.tsx',
      'components/trading/PortfolioPanel.tsx',
      'store/useEnvSettingsStore.ts',
    ]) {
      const src = code(rel)
      expect(src).not.toMatch(/new\s+Audio\s*\(/)
      expect(src).not.toMatch(/AudioContext/)
      expect(src).not.toMatch(/createOscillator/)
    }
  })

  it('주문 확인창은 ★조건 없이★ 뜬다 — 세 주문 화면이 `if (!confirm(` 을 그대로 갖고 있다', () => {
    for (const rel of [
      'components/trading/OrderPanel.tsx',
      'components/trading/CoinOrderPanel.tsx',
      'components/trading/DerivativesOrderPanel.tsx',
    ]) {
      const src = read(rel)
      expect(src).toMatch(/if\s*\(\s*!\s*confirm\s*\(/)
      // 그 자리를 `orderConfirm` 으로 가르고 있지 않다(가르게 되면 안내가 거짓이 된다).
      expect(src).not.toMatch(/\borderConfirm\b/)
    }
  })

  it('이 모달의 값은 ★이 PC 에만 남는다★ — 서버로 보내는 자리가 0곳이다', () => {
    const store = read('store/useEnvSettingsStore.ts')
    expect(store).toContain("name: 'alpha-env-settings-v1'")
    expect(store).not.toContain('/api/settings')
  })

  it('모달이 이 한 벌을 실제로 쓴다 — 배선이 끊기면 빨개진다', () => {
    const modal = read('components/modals/EnvSettingsModal.tsx')
    expect(modal).toContain("from '../../lib/envBasicToggleEntry'")
    expect(modal).toContain('envBasicToggleNotes(draft)')
    // ⟪막는 상자⟫ 가 아니라 ⟪말만 하는 상자⟫ 에 들어간다.
    expect(modal).toMatch(/const silentNotes = \[[^\]]*basicToggleNotes/)
  })
})
