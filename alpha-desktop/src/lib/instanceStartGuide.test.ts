// @vitest-environment node
// ↑ 이 시험은 소스 글자와 상수만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  DASHBOARD_MAIN_TAB_LABEL, INSTANCE_START_BUTTON_LABEL,
  INSTANCE_LIST_WHERE, INSTANCE_START_WHERE,
  PORTFOLIO_PANEL_TITLE, INSTANCE_ADD_BUTTON_LABEL, INSTANCE_ADD_WHERE,
} from './instanceStartGuide'
import { strategySubmitGate } from './strategySubmitGate'
import { strategyModalSubtitle } from './strategyModalSubtitle'
import { registerTargetView } from './registerTargetView'
import { singleResumeWarning } from './singleResumeWhileStopped'

const src = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf-8')
/** 주석을 걷은 소스 — 「그려지는 자리에 있는가」를 재려면 주석은 빼야 한다. */
const code = (rel: string) =>
  src(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

const stopped = { backendId: 7, name: '내 계좌', status: 'stopped', isMock: false }

describe('멈춘 계좌를 켜라는 안내가 **실재하는 자리**를 가리키는가', () => {
  it('★이 조각의 알맹이★ 「계좌 화면」을 더는 가리키지 않는다', () => {
    const w = singleResumeWarning({ instances: [stopped], instanceId: 7 })!
    expect(w.text).not.toContain('계좌 화면')
    const u = singleResumeWarning({
      instances: [], instanceId: 7, instancesError: '서버에 닿지 못했습니다.',
    })!
    expect(u.text).not.toContain('계좌 화면')
  })

  it('PC 에는 「계좌 화면」이라고 그려지는 자리가 0곳이다 — 이 조각의 전제 자체', () => {
    // 상단 메인 탭줄의 여섯 글자 중에 그런 이름이 없다.
    const screen = code('screens/TradingScreen.tsx')
    expect(screen.match(/label: '[^']*계좌 화면/)).toBeNull()
    // 이 lib 밖에서 고객에게 그려지는 「계좌 화면」 도 0곳이다.
    expect(code('components/trading/UnifiedDashboard.tsx')).not.toContain('계좌 화면')
  })

  it('가리킨 탭 글자가 `MAIN_TABS` 리터럴과 같다 — 탭 이름을 고치면 이 시험이 깨진다', () => {
    expect(code('screens/TradingScreen.tsx'))
      .toContain(`label: '${DASHBOARD_MAIN_TAB_LABEL}'`)
  })

  it('가리킨 버튼 글자를 계좌 표가 실제로 그린다', () => {
    expect(code('components/trading/UnifiedDashboard.tsx'))
      .toContain(`'${INSTANCE_START_BUTTON_LABEL}'`)
  })

  it('켜라는 갈래는 버튼까지, 확인하라는 갈래는 목록까지만 짚는다', () => {
    const w = singleResumeWarning({ instances: [stopped], instanceId: 7 })!
    expect(w.text).toContain(INSTANCE_START_WHERE)
    const u = singleResumeWarning({
      instances: [], instanceId: 7, instancesError: '서버에 닿지 못했습니다.',
    })!
    expect(u.text).toContain(INSTANCE_LIST_WHERE)
    // 상태를 모르는 회에 「켜라」고 시키지 않는다 — 켤 계좌인지조차 모른다(§178).
    expect(u.text).not.toContain(INSTANCE_START_BUTTON_LABEL)
  })

  it('종전 문장의 결은 그대로다 — 막지 않고, 청산 감시 갈래를 남긴다', () => {
    const w = singleResumeWarning({ instances: [stopped], instanceId: 7 })!
    expect(w.text).toContain('예약매매는 계좌 상태와 상관없이 제 주기로 돌기 때문에')
    expect(w.text).toContain('청산 감시만 되살리려는 것이라면')
    expect(w.confirmLabel).toBe('그래도 재개')
  })
})

describe('계좌를 «만들라»는 안내가 실재하는 버튼을 가리키는가 (2026-09-25)', () => {
  it('가리킨 표 이름과 버튼 글자를 통합 대시보드가 실제로 그린다', () => {
    const dash = code('components/trading/UnifiedDashboard.tsx')
    expect(dash).toContain(`>${PORTFOLIO_PANEL_TITLE}<`)
    expect(dash).toContain(`>${INSTANCE_ADD_BUTTON_LABEL}</button>`)
  })

  it('★이 조각의 전제★ 「인스턴스 추가」는 성공한 뒤에만 뜨는 글자라 가리킬 수 없다', () => {
    // 그 글자가 PC 에 그려지는 자리는 모달 안 보내기 버튼 하나뿐이고, `success` 일 때만이다.
    const modal = code('components/modals/InstanceAddModal.tsx')
    expect(modal).toContain("step === 'success' ? '✓ 인스턴스 추가' : '추가'")
    // 계좌 연결을 시키는 세 자리는 더는 그 이름도, 「우측 상단」도 말하지 않는다.
    const said = [
      strategySubmitGate({ loggedIn: true, hasAccount: false, submitting: false }).reason!,
      strategyModalSubtitle({ loggedIn: true, hasAccount: false }).text,
      registerTargetView({
        authed: true, hasTarget: false, totalCount: 0, linkedCount: 0, loaded: true, itemName: '삼성전자',
      }).text,
    ]
    for (const t of said) {
      expect(t).not.toContain('인스턴스 추가')
      expect(t).not.toContain('우측 상단')
      expect(t).toContain(INSTANCE_ADD_WHERE)
    }
  })

  it('«확인하러» 와 «만들러» 는 갈라 둔다 — 없는 계좌를 목록에서 찾게 하지 않는다', () => {
    expect(INSTANCE_ADD_WHERE).not.toBe(INSTANCE_LIST_WHERE)
    expect(INSTANCE_ADD_WHERE).toContain(DASHBOARD_MAIN_TAB_LABEL)
    expect(INSTANCE_ADD_WHERE).not.toContain(INSTANCE_START_BUTTON_LABEL)
  })
})
