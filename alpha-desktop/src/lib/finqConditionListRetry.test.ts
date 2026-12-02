import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  FINQ_CONDITION_RETRY_LABEL,
  finqConditionRetryReset,
  finqConditionRetryShown,
} from './finqConditionListRetry'

const base = {
  isFinqEntry: true,
  assetOk: true,
  loggedIn: true,
  loadError: 'Failed to fetch',
}

describe('finqConditionRetryShown — 못 읽은 회에만 다시 부를 자리를 준다', () => {
  it('조건검색식 진입 · 로그인 · 사유 있음 → 그린다', () => {
    expect(finqConditionRetryShown(base)).toBe(true)
  })

  it('사유가 없으면(0건) 안 그린다 — 다시 읽어도 0건이다', () => {
    expect(finqConditionRetryShown({ ...base, loadError: '' })).toBe(false)
  })

  it('공백만 있는 사유도 «실패한 회» 가 아니다', () => {
    expect(finqConditionRetryShown({ ...base, loadError: '   ' })).toBe(false)
  })

  it('로그아웃이면 안 그린다 — 눌러 봐야 401 이 한 번 더 온다', () => {
    expect(finqConditionRetryShown({ ...base, loggedIn: false })).toBe(false)
  })

  it('못 쓰는 자산군이면 안 그린다 — 목록을 읽어도 등록이 안 된다', () => {
    expect(finqConditionRetryShown({ ...base, assetOk: false })).toBe(false)
  })

  it('진입신호가 조건검색식이 아니면 안 그린다', () => {
    expect(finqConditionRetryShown({ ...base, isFinqEntry: false })).toBe(false)
  })
})

describe('finqConditionRetryReset — «아직 안 읽음» 으로 되돌린다', () => {
  it('목록은 null · 사유는 빈 문자열', () => {
    expect(finqConditionRetryReset()).toEqual({ conditions: null, loadError: '' })
  })

  it('★`[]` 가 아니다★ `[]` 면 조회 가드(`finqConds !== null`)가 되돌아가 버튼이 헛돈다', () => {
    expect(finqConditionRetryReset().conditions).not.toEqual([])
    expect(finqConditionRetryReset().conditions).toBeNull()
  })
})

// ── 배선 못박기 ──────────────────────────────────────────────────────────
// 판정만 초록이어도 화면이 안 부르면 고객에게는 아무 일도 일어나지 않는다.
describe('StrategyForm 배선 — 이 판정을 실제로 쓴다', () => {
  const src = () =>
    readFileSync(join(__dirname, '../components/trading/StrategyForm.tsx'), 'utf8')

  it('판정 한 벌을 가져다 쓴다(제 손으로 다시 짜지 않았다)', () => {
    const s = src()
    // 경로를 «from '…'» 꼴 그대로 적지 않는다 — `check_all.py` 의 import 검사가
    // 시험 안의 문자열을 실제 import 로 읽어 오탐을 낸다(조각 ㋖-게이트²).
    expect(s).toContain('lib/finqConditionListRetry')
    expect(s).toContain('finqConditionRetryShown({')
  })

  it('[다시 시도] 를 그 실패 상자 안에서 그린다', () => {
    const s = src()
    expect(s).toContain('{finqRetryShown && (')
    expect(s).toContain('{FINQ_CONDITION_RETRY_LABEL}')
  })

  it('누르면 목록을 «아직 안 읽음» 으로 되돌린다 — 그래야 조회 effect 가 다시 돈다', () => {
    const s = src()
    expect(s).toContain('finqConditionRetryReset()')
    expect(s).toContain('setFinqConds(r.conditions)')
    expect(s).toContain('setFinqLoadError(r.loadError)')
    expect(s).toContain('onClick={retryFinqConds}')
  })

  it('조회 effect 의 가드가 여전히 `finqConds !== null` 이다 — 되돌림이 `null` 이어야 하는 근거', () => {
    expect(src()).toContain("if (entrySource !== 'finq_condition' || finqConds !== null) return")
  })

  it('글자는 한 벌이다 — 화면이 제 말을 따로 짓지 않았다', () => {
    expect(FINQ_CONDITION_RETRY_LABEL).toBe('다시 시도')
  })
})
