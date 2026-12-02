import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { SCHEDULED_MAIN_TAB_LABEL, pausedStrategiesResumeNote } from './scheduledResumeGuide'
import { instancePauseVerdict } from './instancePauseResult'

const read = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf-8')
/** 주석을 걷어 낸 소스 — 「이 글자가 화면에 그려지는가」는 주석으로 세면 안 된다. */
const code = (rel: string) =>
  read(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('scheduledResumeGuide — 가리키는 자리가 PC 에 실재하는가', () => {
  it('★결함의 전제★ 「전략 화면」 은 PC 어디에도 안 그려진다', () => {
    // 이 이름이 진짜로 생기는 날이 오면 이 시험이 깨지고, 그때 안내를 다시 세면 된다.
    for (const f of ['screens/TradingScreen.tsx', 'components/trading/ScheduledStrategyPanel.tsx']) {
      expect(code(f)).not.toContain('전략 화면')
    }
  })

  it('안내에 「전략 화면」 이 0건이다', () => {
    expect(pausedStrategiesResumeNote(2)).not.toContain('전략 화면')
  })

  it('상단 메인 탭줄의 예약매매 탭 글자와 같은 값이다', () => {
    // `MAIN_TABS` 는 `mainTabEntry` 시험이 글자 리터럴로 파싱하는 자리라 상수로 빼지
    // 않았다 — 대신 둘이 같은지를 여기서 소스로 맞댄다.
    const tabs = code('screens/TradingScreen.tsx')
    expect(tabs).toContain(`{ id: 'scheduled', label: '${SCHEDULED_MAIN_TAB_LABEL}'`)
  })

  it('그 탭이 실제로 `ScheduledStrategyPanel` 을 세운다', () => {
    const tabs = code('screens/TradingScreen.tsx')
    expect(tabs).toContain("mainTab === 'scheduled'")
    expect(tabs).toContain('<ScheduledStrategyPanel />')
  })

  it('그 패널에 멈춘 전략을 켜는 버튼이 있다', () => {
    const panel = code('components/trading/ScheduledStrategyPanel.tsx')
    expect(panel).toContain('▶ 재개')
  })

  it('기기마다 다른 버튼 이름은 안 적는다', () => {
    const note = pausedStrategiesResumeNote(1)
    expect(note).not.toContain('▶ 재개')
    expect(note).not.toContain('전략 재개')
  })
})

describe('scheduledResumeGuide — 종전 문장의 결은 그대로다', () => {
  it('건수와 「직접 켜 주세요」 는 종전 그대로다', () => {
    const note = pausedStrategiesResumeNote(3)
    expect(note).toContain('예약매매 전략 3건도 함께 멈췄습니다')
    expect(note).toContain('다시 [시작] 을 눌러도 전략은 자동으로 재개되지 않으니')
    expect(note).toContain('직접 켜 주세요.')
    expect(note).toContain(`「${SCHEDULED_MAIN_TAB_LABEL}」`)
  })

  it('일시정지 문구가 그 한 줄을 그대로 싣는다', () => {
    const v = instancePauseVerdict({ status: 'paused', paused_strategies: [1, 2] })
    expect(v.text).toBe(`인스턴스를 일시정지했습니다.${pausedStrategiesResumeNote(2)}`)
  })

  it('셀 것이 0건이면 한 글자도 안 붙인다', () => {
    const v = instancePauseVerdict({ status: 'paused', paused_strategies: [] })
    expect(v.text).toBe('인스턴스를 일시정지했습니다.')
  })
})
