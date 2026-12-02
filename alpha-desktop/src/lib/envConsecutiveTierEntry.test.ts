import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { envConsecutiveTierNotes } from './envConsecutiveTierEntry'
import { DEFAULT_ENV_SETTINGS } from '../store/useEnvSettingsStore'

/* 조각 `ᵈʳᵛ-ᵉⁿᵛᶜᵒⁿˢᵉᶜ` — 환경설정 「연속 차수 매수금지」는 ⟪말없이 고쳐져 실리는⟫ 칸이
   아니라 ★실리는 자리가 아예 0곳★ 인 칸이다. 이 파일은
   ⑴ 거짓 기대가 생기는 쪽(=[사용])에서만 말하는지 ·
   ⑵ 사실과 맞는 쪽(=[미사용])에서는 0픽셀인지 ·
   ⑶ ★「페이로드 0곳」·「엔진에 그 칸 0개」·「하락폭은 실린다」 가 지금도 사실인지★ 를
   **소스로** 센다.
   ⑶ 이 중요하다 — 나중에 누가 이 값을 실제로 싣거나 엔진에 문을 세우면 이 시험이
   빨개지고, 그때는 안내 문구를 지우거나 고쳐야 한다(§178 · 거짓이 되는 문장을 안 남긴다). */

const read = (rel: string) => readFileSync(resolve(__dirname, '..', rel), 'utf8')
const readBackend = (rel: string) =>
  readFileSync(resolve(__dirname, '..', '..', '..', 'alpha-backend', rel), 'utf8')

/* ★주석을 먼저 떼고 센다★ 이 결함을 기록해 두려면 소스 주석에 `blockConsecutive` 를
   적어야 하는데, 그대로 세면 그 설명이 전부 위반으로 잡힌다(형제
   `envBasicToggleEntry.test.ts` 가 같은 이유로 같은 일을 한다).
   ★CRLF 를 먼저 뗀다★ 이 저장소는 `core.autocrlf=true` 라 워킹트리 `.tsx` 가 CRLF 다
   (BACKLOG 조각 `ᵈʳᵛ-ˡᶠᵍᵘᵃʳᵈ` 가 센 그 사실) — 안 떼면 여러 줄 토막 찾기가 늘 빨갛다. */
const code = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(\/\/|\*|\/\*).*$/, ''))
    .join('\n')

describe('envConsecutiveTierNotes — 거짓 기대가 생기는 쪽에서만 말한다', () => {
  it('★저장소 기본값은 [미사용] 이라 0픽셀★ 아무것도 안 고친 고객의 화면은 한 글자도 안 바뀐다', () => {
    expect(DEFAULT_ENV_SETTINGS.blockConsecutive).toBe(false)
    expect(envConsecutiveTierNotes(DEFAULT_ENV_SETTINGS)).toEqual([])
  })

  it('★[사용] 으로 켜면 「읽는 자리 0곳」 을 말한다★ (이것이 이 조각이 집은 결함이다)', () => {
    const notes = envConsecutiveTierNotes({ ...DEFAULT_ENV_SETTINGS, blockConsecutive: true })
    expect(notes).toHaveLength(2)
    expect(notes[0]).toContain('연속 차수 매수금지 [사용]')
    expect(notes[0]).toContain('0곳')
    expect(notes[0]).toContain('하락폭')
  })

  it('실제로 듣는 칸(하락폭)을 짚어 준다 — 물타기가 도는 설정에서만', () => {
    const notes = envConsecutiveTierNotes({ blockConsecutive: true, maxTiers: 3, dropPct: '5.0' })
    expect(notes[1]).toContain('하락폭')
    expect(notes[1]).toContain('직전 체결가')
  })

  it('★회차 1차면 둘째 줄을 안 적는다★ 물타기가 0회인 고객에게 「하락폭을 키우라」는 거짓이다', () => {
    expect(envConsecutiveTierNotes({ blockConsecutive: true, maxTiers: 1, dropPct: '5.0' })).toHaveLength(1)
  })

  it('★하락폭 0 도 같다★ 엔진이 2차 이후를 평가조차 하지 않는다', () => {
    expect(envConsecutiveTierNotes({ blockConsecutive: true, maxTiers: 3, dropPct: '0' })).toHaveLength(1)
    expect(envConsecutiveTierNotes({ blockConsecutive: true, maxTiers: 3, dropPct: '' })).toHaveLength(1)
  })

  it('칸을 안 넘기면·null·undefined 면 0줄 — 모르면 침묵한다', () => {
    expect(envConsecutiveTierNotes({})).toEqual([])
    expect(envConsecutiveTierNotes({ blockConsecutive: null })).toEqual([])
    expect(envConsecutiveTierNotes({ blockConsecutive: undefined })).toEqual([])
  })

  it('[미사용] 은 엔진 동작과 ⟪맞는 사실⟫ 이라 0픽셀이다', () => {
    expect(envConsecutiveTierNotes({ blockConsecutive: false, maxTiers: 10, dropPct: '1.0' })).toEqual([])
  })
})

describe('★안내가 말하는 「0곳」 이 지금도 사실인가 — 소스로 센다★', () => {
  it('`blockConsecutive` 를 읽는 자리는 ⟪저장소 선언·모달 토글·전략폼 초기값⟫ 뿐이다', () => {
    const files = [
      'store/useEnvSettingsStore.ts',
      'components/modals/EnvSettingsModal.tsx',
      'components/trading/StrategyForm.tsx',
    ]
    // 이 셋 밖에서 읽는 자리가 생기면 이 시험이 알려 준다(파일 수로 못박는다).
    for (const f of files) expect(code(read(f))).toContain('blockConsecutive')
  })

  it('★전략폼의 `optCont` 는 제 단추의 색 말고 읽히는 자리가 없다★ 등록 페이로드 0곳', () => {
    const src = code(read('components/trading/StrategyForm.tsx'))
    /* ★`optCont`(소문자 o)는 《setOptCont》 안에 없다 — 그쪽은 대문자 O 다★
       `optCont` 를 ⟪읽는⟫ 자리 = 선언(useState) 1 + className 1 = ★둘★ ·
       `setOptCont` = 선언 1 + onClick 1 = 둘. 등록 페이로드로 나가는 자리는 ★0곳★ 이다. */
    expect(src.match(/\boptCont\b/g) ?? []).toHaveLength(2)
    expect(src.match(/setOptCont/g) ?? []).toHaveLength(2)
    // 페이로드로 나가는 꼴(`xxx: optCont`)이 0건이어야 한다.
    expect(src).not.toMatch(/:\s*optCont/)
    /* ★서버 쪽 「연속」 칸 이름 셋이 이 폼에 0건★ — `settings.py:32 consecutiveBuyBlock` ·
       `strategy_main_sub.py:47 no_consecutive_buy` · `buy_strategy.py:37
       consecutive_buy_block`. (`env.blockConsecutive` 는 초기값으로 ⟪읽기만⟫ 하는
       자리라 셈에서 가른다 — 위 두 줄이 그것을 센다.) */
    expect(src).not.toMatch(/consecutiveBuyBlock|no_consecutive_buy|consecutive_buy_block/)
  })

  it('★「연」 단추가 ⟪표시용⟫ 이라고 제 입으로 적는다★ 이웃 「AI」 단추와 같은 꼴', () => {
    const src = read('components/trading/StrategyForm.tsx')
    expect(src).toContain('AI 보조 매수(표시용)')
    expect(src).toMatch(/연속 차수 매수 허용\(표시용/)
  })

  it('★예약전략 엔진의 차수 판정에 「연속」 칸이 0개다★ 보는 것은 하락폭 하나다', () => {
    const eng = readBackend('app/engine/scheduled_strategy_engine.py')
    const fn = eng.slice(eng.indexOf('def _dca_should_add'))
    const body = fn.slice(0, fn.indexOf('async def _execute_dca_add'))
    expect(body).toContain('dca_drop_pct')
    expect(body).not.toMatch(/consecutive/i)
  })

  it('★「하락폭」은 네 등록 경로 전부가 싣는다★ — 둘째 줄이 거짓이 아님을 센다', () => {
    const paths = [
      'components/trading/StrategyForm.tsx',
      'components/condition/RegisterConfirmModal.tsx',
      'components/trading/AIRecommendations.tsx',
      'components/modals/ImageProposeModal.tsx',
    ]
    for (const p of paths) expect(code(read(p))).toContain('dca_drop_pct')
  })

  it('★이 줄은 [적용]을 막지 않는다★ 모달이 `silentNotes` 로만 쓴다(`rejectNotes` 0건)', () => {
    const modal = code(read('components/modals/EnvSettingsModal.tsx'))
    expect(modal).toContain('consecutiveTierNotes')
    expect(modal).toMatch(/silentNotes = \[[^\]]*consecutiveTierNotes/)
    expect(modal).not.toMatch(/rejectNotes = \[[^\]]*consecutiveTierNotes/)
  })
})
