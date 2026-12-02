import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import {
  MYPAGE_BUTTON_NAME,
  TELEGRAM_SETTING_NAME,
  TRADING_TAB_NAME,
  COMMUNITY_TAB_NAME,
  TELEGRAM_STEP_DESC,
  TELEGRAM_STEP_CTA,
  COMMUNITY_STEP_DESC,
} from './onboardingStepGuide'

const src = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf-8')

describe('온보딩 안내는 PC 화면에 실재하는 이름만 가리킨다', () => {
  it('[👤 마이페이지] 는 타이틀바가 실제로 그리는 글자다', () => {
    expect(src('components/TitleBar.tsx')).toContain(MYPAGE_BUTTON_NAME)
  })

  it('[✈ 텔레그램 알림 설정] 은 마이페이지 창이 실제로 그리는 글자다', () => {
    expect(src('components/modals/MyPageModal.tsx')).toContain(TELEGRAM_SETTING_NAME)
  })

  it('[실시간 매매] 는 실제 메인 탭 이름이다', () => {
    expect(src('screens/TradingScreen.tsx')).toContain(`label: '${TRADING_TAB_NAME}'`)
  })

  it('[💬 커뮤니티] 의 두 조각은 도구 탭줄이 실제로 그리는 글자다', () => {
    const bar = src('components/trading/ToolTabsBar.tsx')
    for (const piece of COMMUNITY_TAB_NAME.split(' ')) expect(bar).toContain(piece)
  })

  it('★없는 이름을 가리키지 않는다★ 「Telegram」 이라는 버튼은 타이틀바에 0곳이다', () => {
    expect(src('components/TitleBar.tsx')).not.toContain('Telegram')
    expect(TELEGRAM_STEP_DESC).not.toContain('Telegram')
  })

  it('텔레그램 안내는 두 이름을 «순서대로» 적는다 — 한 번에 가는 길이 없다', () => {
    expect(TELEGRAM_STEP_DESC).toContain(MYPAGE_BUTTON_NAME)
    expect(TELEGRAM_STEP_DESC).toContain(TELEGRAM_SETTING_NAME)
    expect(TELEGRAM_STEP_DESC.indexOf(MYPAGE_BUTTON_NAME))
      .toBeLessThan(TELEGRAM_STEP_DESC.indexOf(TELEGRAM_SETTING_NAME))
  })

  it('이동 버튼 이름은 그 버튼이 «실제로 하는 일»이다 — 매매 탭으로 가지 않는다', () => {
    expect(TELEGRAM_STEP_CTA).toContain('마이페이지')
    expect(TELEGRAM_STEP_CTA).not.toContain('연동 위치')
  })

  it('커뮤니티 안내의 두 이름도 실재한다', () => {
    expect(COMMUNITY_STEP_DESC).toContain(TRADING_TAB_NAME)
    expect(COMMUNITY_STEP_DESC).toContain(COMMUNITY_TAB_NAME)
  })
})

describe('체크리스트가 그 한 벌을 실제로 쓴다', () => {
  const list = src('components/onboarding/OnboardingChecklist.tsx')
  // 주석은 «무엇이 틀렸었나»를 적는 자리라 옛 이름이 그대로 남는다 — 고객이 읽는
  // 것은 코드 줄뿐이므로 주석을 걷어 내고 센다.
  const code = list
    .split(/\r?\n/)
    .filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*'))
    .join(' ')

  it('안내 문구를 손수 적지 않는다', () => {
    expect(code).toContain('TELEGRAM_STEP_DESC')
    expect(code).not.toContain('✈ Telegram')
  })

  it('텔레그램 단계는 마이페이지 창을 연다(매매 탭 이동이 아니다)', () => {
    expect(code).toContain("case 'telegram_linked':")
    expect(code).toContain('setShowMyPage(true)')
  })
})
