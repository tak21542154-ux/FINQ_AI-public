import { describe, it, expect } from 'vitest'

import { NETWORK_FAIL_RETRY_ADVICE, NETWORK_FAIL_TEXT, NOT_LOGGED_IN_ACTION_TEXT } from './apiErrorText'
import {
  EQUITY_NO_ESTIMATE_NOTE,
  EQUITY_UNLOADED_NOTE,
  equityUnloadedNote,
  MDD_SAMPLED_FALLBACK,
  mddNote,
} from './equityCurveNotice'

describe('mddNote — 최대낙폭의 한계를 밝힌다', () => {
  it('서버 문구가 있으면 그대로 쓴다(화면이 다시 조립하지 않는다)', () => {
    const server = '최대낙폭은 화면을 연 시점의 총자산으로만 계산합니다 — '
      + '그 사이 더 깊은 하락이 있었어도 잡히지 않습니다.'
    expect(mddNote({ max_drawdown_pct: -12.4, mdd_sampled: true, notice_mdd: server })).toBe(server)
  })

  it('값을 못 구한 경우에도 서버 사유가 있으면 그것을 낸다(— 옆에 이유가 붙는다)', () => {
    expect(mddNote({
      max_drawdown_pct: null,
      notice_mdd: '총자산 기록이 없어 최대낙폭을 계산하지 못했습니다.',
    })).toBe('총자산 기록이 없어 최대낙폭을 계산하지 못했습니다.')
  })

  it('서버 문구가 없고 표본한계 플래그만 켜져 있으면 폰과 같은 문구로 밝힌다', () => {
    expect(mddNote({ max_drawdown_pct: -3, mdd_sampled: true })).toBe(MDD_SAMPLED_FALLBACK)
  })

  it('★사유를 지어내지 않는다★ 값도 없고 서버 사유도 없으면 null', () => {
    expect(mddNote({ max_drawdown_pct: null })).toBeNull()
    expect(mddNote({ max_drawdown_pct: null, mdd_sampled: true })).toBeNull()
  })

  it('표본한계가 아니면 붙이지 않는다(정상 화면은 0줄 변경)', () => {
    expect(mddNote({ max_drawdown_pct: -3, mdd_sampled: false })).toBeNull()
    expect(mddNote({ max_drawdown_pct: -3 })).toBeNull()
  })

  it('빈 문자열 문구는 없는 것으로 본다 — 플래그가 켜져 있으면 폰 문구로 내려간다', () => {
    expect(mddNote({ max_drawdown_pct: -3, notice_mdd: '   ' })).toBeNull()
    expect(mddNote({ max_drawdown_pct: -3, notice_mdd: '   ', mdd_sampled: true }))
      .toBe(MDD_SAMPLED_FALLBACK)
  })

  it('perf 자체가 없으면 null', () => {
    expect(mddNote(null)).toBeNull()
    expect(mddNote(undefined)).toBeNull()
  })
})

describe('★게이트가 못박은 의도적 제외를 지킨다★', () => {
  it('`equity_truncated` 로 화면 문구를 조립하지 않는다', () => {
    // scripts/check_unused_disclosures.py:53 — "문구를 백엔드가 notice_mdd 에 합쳐
    // 보낸다. 화면이 조건별로 조립하면 말이 갈리고 백엔드가 바뀌어도 옛말이 남는다."
    // 잘림 사실은 서버가 notice_mdd 뒤에 붙여 보내고, 그 문장이 그대로 나온다.
    const server = '최대낙폭은 화면을 연 시점의 총자산으로만 계산합니다 — '
      + '그 사이 더 깊은 하락이 있었어도 잡히지 않습니다.'
      + ' 오래된 구간은 기록 상한을 넘어 빠져 있습니다.'
    expect(mddNote({ max_drawdown_pct: -9.9, mdd_sampled: true, notice_mdd: server }))
      .toBe(server)
  })

  it('플래그를 던져도 이 모듈은 그것을 읽지 않는다(문구가 안 늘어난다)', () => {
    const withFlag = { max_drawdown_pct: -3, mdd_sampled: true, equity_truncated: true }
    expect(mddNote(withFlag)).toBe(MDD_SAMPLED_FALLBACK)
  })
})

describe('equityUnloadedNote — 자산곡선을 못 불러온 회에 «아는 만큼만» 말한다', () => {
  it('★원인을 단정하지 않는다★ 모르는 회에도 「네트워크·로그인을 확인하라」고 하지 않는다', () => {
    // 이 한 줄이 조각 ᵈʳᵛ-g⁶ᵃ²′ 가 없앤 것이다 — 세션이 만료된 날 고객이 멀쩡한
    // 공유기를 껐다 켜던 일이 여기서 끝난다.
    expect(equityUnloadedNote(null)).not.toContain('네트워크')
    expect(equityUnloadedNote(null)).not.toContain('로그인')
    expect(equityUnloadedNote(null)).not.toContain('확인')
  })

  it('사유를 아는 회에는 그 문장을 그대로 싣는다(화면이 원인을 고르지 않는다)', () => {
    expect(equityUnloadedNote(NOT_LOGGED_IN_ACTION_TEXT))
      .toBe(`${NOT_LOGGED_IN_ACTION_TEXT} ${EQUITY_NO_ESTIMATE_NOTE}`)
    expect(equityUnloadedNote(NETWORK_FAIL_TEXT)).toContain(NETWORK_FAIL_TEXT)
  })

  it('모르는 회(null·빈 문자열·공백)에는 한 벌 그대로다', () => {
    expect(equityUnloadedNote(null)).toBe(EQUITY_UNLOADED_NOTE)
    expect(equityUnloadedNote(undefined)).toBe(EQUITY_UNLOADED_NOTE)
    expect(equityUnloadedNote('')).toBe(EQUITY_UNLOADED_NOTE)
    expect(equityUnloadedNote('   ')).toBe(EQUITY_UNLOADED_NOTE)
  })

  it('★§178 약속은 «모든 회» 에 붙는다★ 사유를 아는 날에도 추정치 얘기가 안 빠진다', () => {
    // 종전에는 이 꼬리말이 fallback 안에 묻혀 있어, 서버가 사유를 준 날에는
    // 화면에서 통째로 사라졌다.
    expect(equityUnloadedNote('일시적인 오류가 발생했습니다.')).toContain(EQUITY_NO_ESTIMATE_NOTE)
    expect(equityUnloadedNote(null)).toContain(EQUITY_NO_ESTIMATE_NOTE)
  })

  it('새 어휘를 짓지 않는다 — 앞말은 apiErrorText 가 이미 쓰는 그 말이다', () => {
    expect(EQUITY_UNLOADED_NOTE).toBe(`${NETWORK_FAIL_RETRY_ADVICE} ${EQUITY_NO_ESTIMATE_NOTE}`)
  })
})
