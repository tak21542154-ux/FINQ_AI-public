import { describe, it, expect } from 'vitest'
import {
  ENTRY_SIGNAL_NOTE,
  UNAPPLIED_BACKTEST_PARAM_KEYS,
  dropTriggerNote,
  holdRatioNote,
  isAppliedBacktestParam,
  unappliedParamNote,
  unappliedParamSummary,
} from './backtestParamScope'

// 화면이 실제로 그리는 11칸(TrainingSystem.tsx 의 파라미터 목록과 같은 순서).
const SCREEN_KEYS = [
  'pd_amt',
  'dgap',
  'limit_step',
  'target',
  'target_gravity',
  'cut',
  'bsec',
  'bcnt',
  'holdv',
  'multi_from',
  'multi_val',
]

describe('isAppliedBacktestParam', () => {
  it('실측으로 확인한 4칸은 반영되지 않는다', () => {
    expect(isAppliedBacktestParam('target_gravity')).toBe(false)
    expect(isAppliedBacktestParam('bsec')).toBe(false)
    expect(isAppliedBacktestParam('bcnt')).toBe(false)
    expect(isAppliedBacktestParam('multi_from')).toBe(false)
  })

  it('요청 body 에 실려 엔진이 읽는 칸은 반영된다', () => {
    // 이 7칸은 /api/backtest/run 요청에 실려 엔진 계산에 들어간다.
    for (const key of ['pd_amt', 'dgap', 'limit_step', 'target', 'cut', 'holdv', 'multi_val']) {
      expect(isAppliedBacktestParam(key)).toBe(true)
    }
  })

  it('모르는 키는 반영된다고 본다 — 없는 경고를 만들지 않는다', () => {
    expect(isAppliedBacktestParam('')).toBe(true)
    expect(isAppliedBacktestParam('nope')).toBe(true)
  })

  it('반영 안 되는 칸은 화면 11칸 안에 실제로 다 있다', () => {
    for (const key of UNAPPLIED_BACKTEST_PARAM_KEYS) {
      expect(SCREEN_KEYS).toContain(key)
    }
  })
})

describe('unappliedParamNote', () => {
  it('반영되는 칸에는 아무 줄도 안 붙는다', () => {
    expect(unappliedParamNote('pd_amt')).toBe('')
    expect(unappliedParamNote('multi_val')).toBe('')
  })

  it('반영 안 되는 칸에는 결과가 안 달라진다고 적는다', () => {
    const note = unappliedParamNote('bcnt')
    expect(note).toContain('반영되지 않습니다')
    expect(note).toContain('결과가 달라지지 않습니다')
  })

  it('실매매/실전 설정에 쓰인다는 근거 없는 위안을 적지 않는다', () => {
    for (const key of UNAPPLIED_BACKTEST_PARAM_KEYS) {
      const note = unappliedParamNote(key)
      expect(note).not.toContain('실매매')
      expect(note).not.toContain('실전')
      expect(note).not.toContain('자동매매')
    }
  })

  it('네 칸 모두 같은 말을 한다 — 고객이 할 일이 같다', () => {
    const notes = UNAPPLIED_BACKTEST_PARAM_KEYS.map(unappliedParamNote)
    expect(new Set(notes).size).toBe(1)
    expect(notes[0]).not.toBe('')
  })
})

describe('unappliedParamSummary', () => {
  it('화면 11칸이면 4칸이 반영 안 된다고 미리 밝힌다', () => {
    expect(unappliedParamSummary(SCREEN_KEYS)).toBe('아래 11칸 중 4칸은 백테스트 결과에 반영되지 않습니다.')
  })

  it('전부 반영되는 목록이면 줄이 아예 안 붙는다', () => {
    expect(unappliedParamSummary(['pd_amt', 'dgap'])).toBe('')
    expect(unappliedParamSummary([])).toBe('')
  })

  it('세는 것은 실제로 준 목록이다 — 상수를 그대로 읽지 않는다', () => {
    expect(unappliedParamSummary(['pd_amt', 'bcnt'])).toBe('아래 2칸 중 1칸은 백테스트 결과에 반영되지 않습니다.')
  })
})

describe('holdRatioNote', () => {
  // 아래 문구의 근거는 엔진 실측이다(backtestParamScope.ts 주석의 표).
  it('0 은 전량매도라고 말한다 — 예전 기본값 -3.0 과 결과가 같은 값이다', () => {
    expect(holdRatioNote(0)).toBe('목표수익률에 닿으면 전량 매도합니다.')
  })

  it('음수는 0 과 같다고 밝힌다 — 엔진 하한에 걸려 전량매도가 된다', () => {
    // 예전 기본값. 화면 범위 밖이지만 타이핑으로 들어올 수 있다.
    expect(holdRatioNote(-3)).toBe('0 미만은 0 과 같습니다 — 목표수익률에 닿으면 전량 매도합니다.')
    expect(holdRatioNote(-50)).toBe('0 미만은 0 과 같습니다 — 목표수익률에 닿으면 전량 매도합니다.')
  })

  it('1~99 는 얼마를 팔고 얼마를 남기는지 숫자로 말한다', () => {
    expect(holdRatioNote(50)).toBe('목표수익률에 닿을 때마다 보유의 50% 를 팔고 50% 를 남깁니다 — 분할 익절.')
    expect(holdRatioNote(30)).toBe('목표수익률에 닿을 때마다 보유의 70% 를 팔고 30% 를 남깁니다 — 분할 익절.')
  })

  it('소수도 어긋나지 않게 센다', () => {
    expect(holdRatioNote(12.5)).toBe('목표수익률에 닿을 때마다 보유의 87.5% 를 팔고 12.5% 를 남깁니다 — 분할 익절.')
  })

  it('100 은 매도가 아예 일어나지 않는다고 말한다 — 실측 매도 0건', () => {
    expect(holdRatioNote(100)).toBe('목표에 닿아도 한 주도 팔지 않습니다 — 매도가 일어나지 않습니다.')
  })

  it('100 초과는 100 과 같다고 밝힌다', () => {
    expect(holdRatioNote(150)).toBe('100 초과는 100 과 같습니다 — 목표에 닿아도 한 주도 팔지 않습니다.')
  })

  it('비유한(非有限) 입력에는 아무 줄도 붙이지 않는다 — 없는 근거로 말하지 않는다', () => {
    expect(holdRatioNote(Number.NaN)).toBe('')
    expect(holdRatioNote(Number.POSITIVE_INFINITY)).toBe('')
  })

  it('holdv 는 이제 반영되는 칸이다 — 경고 줄이 붙지 않는다', () => {
    // 범위를 0~100 으로 연 뒤로 값에 따라 결과가 실제로 달라진다(엔진 실측 44.42/44.64/45.36%).
    expect(isAppliedBacktestParam('holdv')).toBe(true)
    expect(unappliedParamNote('holdv')).toBe('')
  })
})

describe('ENTRY_SIGNAL_NOTE — 무엇으로 산 숫자인지', () => {
  it('엔진에 고정된 진입 신호(RSI 30 / MA20 -3%)를 그대로 말한다', () => {
    expect(ENTRY_SIGNAL_NOTE).toContain('RSI 30 미만')
    expect(ENTRY_SIGNAL_NOTE).toContain('20일 이동평균')
    expect(ENTRY_SIGNAL_NOTE).toContain('3% 이상 낮은')
  })

  it('예약매매 진입 조건이 반영되지 않는다는 사실을 밝힌다', () => {
    expect(ENTRY_SIGNAL_NOTE).toContain('조건검색식')
    expect(ENTRY_SIGNAL_NOTE).toContain('반영되지 않습니다')
  })

  it('근거 없는 위안을 담지 않는다 — 실매매에 쓰인다는 말은 없다', () => {
    expect(ENTRY_SIGNAL_NOTE).not.toContain('실매매 설정')
  })
})

describe('dropTriggerNote — 하락% 트리거가 무엇을 재는가', () => {
  it('평단가 기준임을 밝히고, 직전 매수가가 아님을 못 박는다', () => {
    const note = dropTriggerNote(5)
    expect(note).toContain('평단가보다 5% 이상 내려간 날')
    expect(note).toContain('직전 매수가가 아니라 평단가 기준')
  })

  it('1차에는 적용되지 않는다는 사실을 어느 값에서든 말한다', () => {
    for (const v of [-3, 0, 1, 5, 12.5]) {
      expect(dropTriggerNote(v)).toContain('1차 매수에는 적용되지 않습니다.')
    }
  })

  it('0 은 하락폭을 보지 않는다 — 엔진의 `price <= avg * 1` 그대로', () => {
    expect(dropTriggerNote(0)).toContain('평단가 이하로 내려가기만 하면')
  })

  it('음수는 평단가보다 비싼 값에서도 산다 — 다르게 말하면 거짓이 된다', () => {
    expect(dropTriggerNote(-3)).toContain('평단가보다 비싼 값에서도')
  })

  it('소수점은 화면에 읽히는 만큼만 남긴다', () => {
    expect(dropTriggerNote(2.5)).toContain('평단가보다 2.5% 이상')
    expect(dropTriggerNote(3.456)).toContain('평단가보다 3.46% 이상')
  })

  it('값을 못 읽으면 줄이 안 붙는다 — 화면이 예전과 같다', () => {
    expect(dropTriggerNote(NaN)).toBe('')
    expect(dropTriggerNote(Infinity)).toBe('')
  })
})
