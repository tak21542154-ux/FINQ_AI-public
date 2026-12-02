import { describe, it, expect } from 'vitest'
import {
  exitGateReasons,
  exitGateNotes,
  exitRunsAsEntered,
  exitPreviewMismatchNote,
  exitSavedGateReasons,
  exitSavedGateApplies,
  exitSavedGateShort,
  exitSavedGateNote,
  exitSavedCutsAtHoldLine,
  exitSavedCutText,
  exitSavedTpText,
  exitSavedTpPct,
  exitSavedTpPctText,
  exitSavedCutLabel,
  exitSavedCutPct,
  exitSavedCutPctText,
  exitSavedTpKind,
  exitSavedTpPrice,
  exitSavedTpPriceNote,
} from './exitGate'

describe('exitGateReasons — 엔진 게이트와 같은 판정', () => {
  it('제대로 넣으면 아무 말도 하지 않는다(폼 기본값 2.0 / 1.5)', () => {
    expect(exitGateReasons({ takeProfitPct: '2.0', stopLossPct: '1.5' })).toEqual([])
    expect(exitRunsAsEntered({ takeProfitPct: 2, stopLossPct: 1.5 })).toBe(true)
  })

  it('칸을 지우면(빈 문자열) 둘 다 꺼진 것으로 본다 — Number("")===0', () => {
    expect(exitGateReasons({ takeProfitPct: '', stopLossPct: '' })).toEqual(['tp_off', 'sl_off'])
  })

  it('0 을 직접 넣어도 같다 — 엔진의 `or 999`', () => {
    expect(exitGateReasons({ takeProfitPct: '0', stopLossPct: 0 })).toEqual(['tp_off', 'sl_off'])
  })

  it('한쪽만 비면 그쪽만 말한다', () => {
    expect(exitGateReasons({ takeProfitPct: '2', stopLossPct: '' })).toEqual(['sl_off'])
    expect(exitGateReasons({ takeProfitPct: '', stopLossPct: '1.5' })).toEqual(['tp_off'])
  })

  it('숫자가 아니면 0 과 같게 본다', () => {
    expect(exitGateReasons({ takeProfitPct: 'abc', stopLossPct: null })).toEqual(['tp_off', 'sl_off'])
    expect(exitGateReasons({ takeProfitPct: undefined, stopLossPct: undefined })).toEqual(['tp_off', 'sl_off'])
  })

  it('공백만 있는 칸도 빈칸이다', () => {
    expect(exitGateReasons({ takeProfitPct: '  ', stopLossPct: '  ' })).toEqual(['tp_off', 'sl_off'])
  })

  it('목표가 음수면 진입 직후 청산 — 꺼지는 것이 아니다', () => {
    expect(exitGateReasons({ takeProfitPct: '-2', stopLossPct: '1.5' })).toEqual(['tp_negative'])
  })

  it('손절이 음수면 엔진이 -abs() 로 같은 크기로 돌린다', () => {
    expect(exitGateReasons({ takeProfitPct: '2', stopLossPct: '-1.5' })).toEqual(['sl_negative'])
  })

  it('보유선이 켜져 있으면 손절 0 은 결함이 아니다 — 엔진이 보유선으로 끊는다', () => {
    expect(exitGateReasons({ takeProfitPct: '2', stopLossPct: '', holdLinePct: '10' })).toEqual([])
    // 보유선이 0·빈칸이면 대체가 안 일어나므로 그대로 말한다.
    expect(exitGateReasons({ takeProfitPct: '2', stopLossPct: '', holdLinePct: '0' })).toEqual(['sl_off'])
    expect(exitGateReasons({ takeProfitPct: '2', stopLossPct: '', holdLinePct: '' })).toEqual(['sl_off'])
  })

  it('보유선은 목표 수익률을 대신하지 않는다', () => {
    expect(exitGateReasons({ takeProfitPct: '', stopLossPct: '1.5', holdLinePct: '10' })).toEqual(['tp_off'])
  })
})

describe('exitGateNotes — 폼 문구', () => {
  it('정상 입력에는 한 줄도 없다', () => {
    expect(exitGateNotes({ takeProfitPct: '2', stopLossPct: '1.5' })).toEqual([])
  })

  it('둘 다 비면 두 줄이 뜨고 각각 어느 칸인지 말한다', () => {
    const notes = exitGateNotes({ takeProfitPct: '', stopLossPct: '' })
    expect(notes).toHaveLength(2)
    expect(notes[0]).toContain('목표 수익률(TP)')
    expect(notes[1]).toContain('손절률(SL)')
    notes.forEach((n) => expect(n).toContain('0보다 크게'))
  })

  it('★금액·손익을 한 글자도 말하지 않는다★(§178)', () => {
    const all = [
      ...exitGateNotes({ takeProfitPct: '', stopLossPct: '' }),
      ...exitGateNotes({ takeProfitPct: '-2', stopLossPct: '-1' }),
    ]
    all.forEach((n) => {
      expect(n).not.toMatch(/원|\$|손실금|수익금|전액|깡통/)
    })
  })

  it('음수 손절은 "꺼진다" 고 말하지 않는다 — 실제로는 돈다', () => {
    const note = exitGateNotes({ takeProfitPct: '2', stopLossPct: '-1.5' })[0]
    expect(note).toContain('같은 크기로 손절')
    expect(note).not.toContain('실행되지 않습니다')
  })
})

describe('exitPreviewMismatchNote — 미리보기가 실엔진과 다른 규칙으로 돈 경우', () => {
  it('정상 입력에는 뜨지 않는다', () => {
    expect(exitPreviewMismatchNote({ takeProfitPct: '2', stopLossPct: '1.5' })).toBeNull()
  })

  it('음수만으로는 뜨지 않는다 — 그때는 두 곳이 같은 규칙이다', () => {
    expect(exitPreviewMismatchNote({ takeProfitPct: '-2', stopLossPct: '1.5' })).toBeNull()
    expect(exitPreviewMismatchNote({ takeProfitPct: '2', stopLossPct: '-1.5' })).toBeNull()
  })

  it('한쪽이 0 이면 그 칸을 지목한다', () => {
    expect(exitPreviewMismatchNote({ takeProfitPct: '2', stopLossPct: '' })).toContain('손절률(SL)이')
    expect(exitPreviewMismatchNote({ takeProfitPct: '', stopLossPct: '1.5' })).toContain('목표 수익률(TP)이')
  })

  it('둘 다 0 이면 둘 다 지목하고, 아래 숫자를 믿지 말라고 말한다', () => {
    const note = exitPreviewMismatchNote({ takeProfitPct: '', stopLossPct: '' })
    expect(note).toContain('목표 수익률(TP)과 손절률(SL)이')
    expect(note).toContain('등록될 전략의 것이 아닙니다')
  })

  it('★숫자를 손대라고 말하지 않는다★ 결과값은 그대로 두고 사유만 붙인다', () => {
    const note = exitPreviewMismatchNote({ takeProfitPct: '', stopLossPct: '' }) as string
    expect(note).not.toMatch(/원|\$|수익률 [0-9]/)
  })
})

describe('exitSavedGateReasons — 이미 저장된 전략(서버 값)', () => {
  it('제대로 등록한 전략에는 아무 말도 하지 않는다', () => {
    expect(exitSavedGateReasons({ takeProfitPct: 2, stopLossPct: 1.5 })).toEqual([])
    expect(exitSavedGateApplies({ takeProfitPct: 2, stopLossPct: 1.5 })).toBe(false)
    expect(exitSavedGateShort({ takeProfitPct: 2, stopLossPct: 1.5 })).toBeNull()
    expect(exitSavedGateNote({ takeProfitPct: 2, stopLossPct: 1.5 })).toBeNull()
  })

  it('★구버전 서버가 값을 안 내려주면 침묵한다★ 0 인지 모르는 것을 단정하지 않는다', () => {
    expect(exitSavedGateReasons({ takeProfitPct: null, stopLossPct: undefined })).toEqual([])
    expect(exitSavedGateShort({ takeProfitPct: undefined, stopLossPct: null })).toBeNull()
  })

  it('손절 0 — 목록의 SL -0% 가 안 끊긴다는 사실을 말한다', () => {
    expect(exitSavedGateReasons({ takeProfitPct: 2, stopLossPct: 0 })).toEqual(['sl_off'])
    expect(exitSavedGateShort({ takeProfitPct: 2, stopLossPct: 0 })).toBe('손절률 0 — 손절이 실행되지 않음')
    expect(exitSavedGateNote({ takeProfitPct: 2, stopLossPct: 0 })).toContain('본전에서 끊는다는 뜻이 아닙니다')
  })

  it('목표 0 — 익절이 안 걸린다', () => {
    expect(exitSavedGateReasons({ takeProfitPct: 0, stopLossPct: 1.5 })).toEqual(['tp_off'])
  })

  it('둘 다 0 이면 둘 다 말한다 — 서로 다른 칸이라 하나가 다른 하나를 대신하지 못한다', () => {
    expect(exitSavedGateReasons({ takeProfitPct: 0, stopLossPct: 0 })).toEqual(['tp_off', 'sl_off'])
    const short = exitSavedGateShort({ takeProfitPct: 0, stopLossPct: 0 }) as string
    expect(short).toContain('목표 수익률 0')
    expect(short).toContain('손절률 0')
  })

  it('★보유선이 켜진 전략은 손절 0 이 결함이 아니다★ 엔진이 그 선으로 끊는다', () => {
    expect(exitSavedGateReasons({ takeProfitPct: 2, stopLossPct: 0, holdLinePct: 5 })).toEqual([])
    // 보유선이 0·null 이면 대체가 아니라 미설정이다 — 그때는 손절 0 을 말한다.
    expect(exitSavedGateReasons({ takeProfitPct: 2, stopLossPct: 0, holdLinePct: 0 })).toEqual(['sl_off'])
    expect(exitSavedGateReasons({ takeProfitPct: 2, stopLossPct: 0, holdLinePct: null })).toEqual(['sl_off'])
  })

  it('음수 손절은 "안 돈다" 고 말하지 않는다 — 엔진이 부호를 붙여 같은 크기로 돌린다', () => {
    expect(exitSavedGateReasons({ takeProfitPct: 2, stopLossPct: -1.5 })).toEqual(['sl_negative'])
    const note = exitSavedGateNote({ takeProfitPct: 2, stopLossPct: -1.5 }) as string
    expect(note).toContain('꺼지지 않습니다')
    expect(note).not.toContain('실행되지 않습니다')
  })

  it('음수 목표는 진입 직후 청산된다고 말한다', () => {
    expect(exitSavedGateReasons({ takeProfitPct: -2, stopLossPct: 1.5 })).toEqual(['tp_negative'])
    expect(exitSavedGateShort({ takeProfitPct: -2, stopLossPct: 1.5 })).toContain('진입 직후')
  })

  it('★금액·손익을 한 글자도 말하지 않는다★', () => {
    const all = [
      exitSavedGateShort({ takeProfitPct: 0, stopLossPct: 0 }),
      exitSavedGateNote({ takeProfitPct: 0, stopLossPct: 0 }),
      exitSavedGateShort({ takeProfitPct: -2, stopLossPct: -1 }),
      exitSavedGateNote({ takeProfitPct: -2, stopLossPct: -1 }),
    ].filter(Boolean) as string[]
    all.forEach((n) => {
      expect(n).not.toMatch(/원|\$|손실금|수익금|전액|깡통/)
    })
  })

  it('이미 저장된 전략에는 입력칸이 없으므로 취소·재등록을 가리킨다', () => {
    expect(exitSavedGateNote({ takeProfitPct: 0, stopLossPct: 0 })).toContain('취소하고 다시 등록')
  })
})

describe('exitSavedCutText — 목록이 말하는 아래쪽 선이 엔진이 끊는 선과 같은가', () => {
  it('보유선을 안 쓴 전략(대부분)은 지금까지와 한 글자도 다르지 않다', () => {
    expect(exitSavedCutText({ stopLossPct: 1.5 })).toBe('SL -1.5%')
    expect(exitSavedCutText({ stopLossPct: 1.5, holdLinePct: null })).toBe('SL -1.5%')
  })

  it('보유선이 켜지면 엔진이 끊는 그 선을 찍는다 — 손절선이 아니다', () => {
    // 엔진: hold_line > 0 이면 stop_loss 는 평가조차 안 한다(`:541-546`).
    expect(exitSavedCutText({ stopLossPct: 1.5, holdLinePct: 5 })).toBe('보유선 -5%')
  })

  it('0·음수 보유선은 보유선이 아니다 — 엔진이 손절선으로 되돌아간다', () => {
    expect(exitSavedCutsAtHoldLine({ stopLossPct: 1.5, holdLinePct: 0 })).toBe(false)
    expect(exitSavedCutText({ stopLossPct: 1.5, holdLinePct: 0 })).toBe('SL -1.5%')
    expect(exitSavedCutText({ stopLossPct: 1.5, holdLinePct: -5 })).toBe('SL -1.5%')
  })

  it('구버전 서버가 손절률을 안 내려주면 몇 %인지 아는 척하지 않는다(§178)', () => {
    expect(exitSavedCutText({ stopLossPct: null })).toBe('SL -?')
    expect(exitSavedCutText({ stopLossPct: undefined })).toBe('SL -?')
  })

  it('손절 0 은 그대로 `SL -0%` 로 남는다 — 값을 몰래 고치지 않고 고지가 따로 말한다', () => {
    expect(exitSavedCutText({ stopLossPct: 0 })).toBe('SL -0%')
    expect(exitSavedGateApplies({ takeProfitPct: 2, stopLossPct: 0 })).toBe(true)
  })

  it('보유선이 켜진 전략은 손절 0 을 결함이라고 말하지 않는다 — 표기와 고지가 같은 판정이다', () => {
    expect(exitSavedCutText({ stopLossPct: 0, holdLinePct: 5 })).toBe('보유선 -5%')
    expect(exitSavedGateApplies({ takeProfitPct: 2, stopLossPct: 0, holdLinePct: 5 })).toBe(false)
  })

  it('음수로 저장된 손절도 엔진이 끊는 자리를 그대로 말한다 — `SL --1.5%` 가 아니다', () => {
    // 엔진: `change_pct <= -abs(stop_loss_pct)` — `-1.5` 도 `1.5` 와 같은 자리에서 끊는다.
    expect(exitSavedCutText({ stopLossPct: -1.5 })).toBe('SL -1.5%')
    expect(exitSavedCutText({ stopLossPct: '-1.5' })).toBe('SL -1.5%')
  })

  it('음수로 저장된 보유선도 마찬가지다 — `보유선 --5%` 가 아니다', () => {
    // 보유선은 음수면 엔진이 손절선으로 되돌아가므로, 여기 오는 것은 문자열 음수가
    // 아니라 **양수로 저장된 보유선**이다. 아래는 `abs` 가 양수를 건드리지 않는 확인.
    expect(exitSavedCutText({ stopLossPct: 1.5, holdLinePct: 5 })).toBe('보유선 -5%')
    expect(exitSavedCutText({ stopLossPct: 1.5, holdLinePct: '5' })).toBe('보유선 -5%')
  })

  it('음수 손절이라는 사실을 표기가 숨기지 않는다 — 고지가 따로 말한다(§178)', () => {
    expect(exitSavedGateApplies({ takeProfitPct: 2, stopLossPct: -1.5 })).toBe(true)
    expect(exitSavedGateShort({ takeProfitPct: 2, stopLossPct: -1.5 })).toContain('음수')
  })

  it('예상 청산가를 계산하는 화면과 같은 크기를 쓴다 — 두 화면이 갈라지지 않는다', () => {
    const s = { stopLossPct: -1.5 }
    expect(exitSavedCutText(s)).toBe(`SL ${exitSavedCutPctText(s)}`)
    expect(exitSavedCutPct(s)).toBe(1.5)
  })

  it('★금액·손익을 한 글자도 말하지 않는다★', () => {
    ;[
      exitSavedCutText({ stopLossPct: 1.5, holdLinePct: 5 }),
      exitSavedCutText({ stopLossPct: 0 }),
      exitSavedCutText({ stopLossPct: null }),
    ].forEach((t) => expect(t).not.toMatch(/원|\$|손실금|수익금|전액|깡통/))
  })
})

describe('exitSavedCutLabel/Pct — 전략 패널·운용 목록이 부르는 아래쪽 선', () => {
  it('보유선이 없으면 손절선을 그대로 부른다(대부분의 고객 — 한 글자도 안 바뀐다)', () => {
    expect(exitSavedCutLabel({ stopLossPct: 1.5 })).toBe('손절')
    expect(exitSavedCutPct({ stopLossPct: 1.5 })).toBe(1.5)
    expect(exitSavedCutPctText({ stopLossPct: 1.5 })).toBe('-1.5%')
    expect(exitSavedCutLabel({ stopLossPct: 1.5, holdLinePct: null })).toBe('손절')
  })

  it('보유선이 돌면 보유선을 부른다 — 엔진이 손절선을 평가조차 하지 않는다', () => {
    expect(exitSavedCutLabel({ stopLossPct: 1.5, holdLinePct: 5 })).toBe('보유선')
    expect(exitSavedCutPct({ stopLossPct: 1.5, holdLinePct: 5 })).toBe(5)
    expect(exitSavedCutPctText({ stopLossPct: 1.5, holdLinePct: 5 })).toBe('-5%')
  })

  it('★0·음수로 저장된 보유선은 손절선이다★ 화면이 보유선이라고 부르면 안 된다', () => {
    // 엔진: `if hold_line and hold_line > 0` 가 거짓 → `elif` 로 손절선에서 끊는다.
    expect(exitSavedCutLabel({ stopLossPct: 1.5, holdLinePct: 0 })).toBe('손절')
    expect(exitSavedCutPct({ stopLossPct: 1.5, holdLinePct: 0 })).toBe(1.5)
    expect(exitSavedCutLabel({ stopLossPct: 1.5, holdLinePct: -5 })).toBe('손절')
    expect(exitSavedCutPct({ stopLossPct: 1.5, holdLinePct: -5 })).toBe(1.5)
  })

  it('★예상 손절가가 평단과 같아지지 않는다★ 보유선 0 이면 손절률로 계산된다', () => {
    // 예전 코드: `hold_line_pct != null ? hold_line_pct : stop_loss_pct` → 0
    //   → cutPrice = 평단 × (1 - 0/100) = 평단, '손실 ≈ 0원'.
    const avg = 10000
    const pct = exitSavedCutPct({ stopLossPct: 1.5, holdLinePct: 0 })!
    expect(avg * (1 - pct / 100)).toBe(9850)
  })

  it('★음수 손절도 엔진과 같이 abs 로 찍는다★ 손절가가 평단 위로 올라가면 안 된다', () => {
    // 엔진: `change_pct <= -abs(stop_loss_pct)` — 부호와 무관하게 같은 자리에서 끊는다.
    expect(exitSavedCutPct({ stopLossPct: -1.5 })).toBe(1.5)
    expect(exitSavedCutPctText({ stopLossPct: -1.5 })).toBe('-1.5%')
    const avg = 10000
    expect(avg * (1 - exitSavedCutPct({ stopLossPct: -1.5 })! / 100)).toBeLessThan(avg)
  })

  it('서버가 손절률을 안 내려주면 몇 %인지 지어내지 않는다(§178)', () => {
    expect(exitSavedCutPct({ stopLossPct: null })).toBeNull()
    expect(exitSavedCutPct({ stopLossPct: undefined })).toBeNull()
    expect(exitSavedCutPctText({ stopLossPct: null })).toBe('-?%')
    expect(exitSavedCutLabel({ stopLossPct: null })).toBe('손절')
  })

  it('손절 0(=엔진에서 안 도는 칸)은 값을 바꾸지 않는다 — 경고는 exitSavedGateNote 몫', () => {
    expect(exitSavedCutPct({ stopLossPct: 0 })).toBe(0)
    expect(exitSavedCutPctText({ stopLossPct: 0 })).toBe('-0%')
  })

  it('exitSavedCutText 와 같은 선을 고른다(목록과 패널이 갈리면 안 된다)', () => {
    const cases = [
      { stopLossPct: 1.5 },
      { stopLossPct: 1.5, holdLinePct: 5 },
      { stopLossPct: 1.5, holdLinePct: 0 },
      { stopLossPct: 1.5, holdLinePct: -5 },
    ]
    cases.forEach((c) => {
      const viaText = exitSavedCutText(c).startsWith('보유선') ? '보유선' : '손절'
      expect(exitSavedCutLabel(c)).toBe(viaText)
    })
  })
})

describe('exitSavedTpText — 목록이 말하는 목표 수익률이 엔진이 끊는 자리와 같은가', () => {
  it('제대로 등록한 고객(대부분)은 지금까지와 한 글자도 다르지 않다', () => {
    expect(exitSavedTpText({ takeProfitPct: 2 })).toBe('TP +2%')
    expect(exitSavedTpText({ takeProfitPct: 2.5 })).toBe('TP +2.5%')
  })

  it('음수로 저장된 목표는 `TP +-2%` 가 아니라 `TP -2%` 다 — 부호를 겹쳐 찍지 않는다', () => {
    expect(exitSavedTpText({ takeProfitPct: -2 })).toBe('TP -2%')
    expect(exitSavedTpText({ takeProfitPct: '-2' })).toBe('TP -2%')
  })

  it('★음수 목표에 `abs` 를 씌우지 않는다★ 엔진이 진짜 그 자리에서 끊는다', () => {
    // 엔진: `change_pct >= (take_profit_pct or 999)` — 손절과 달리 `abs` 가 없다.
    // `+2%` 로 찍으면 진입 직후 청산되는 전략을 '+2% 에서 판다' 고 거짓말하게 된다.
    expect(exitSavedTpText({ takeProfitPct: -2 })).not.toBe('TP +2%')
  })

  it('구버전 서버가 목표를 안 내려주면 몇 %인지 아는 척하지 않는다(§178)', () => {
    expect(exitSavedTpText({ takeProfitPct: null })).toBe('TP ?')
    expect(exitSavedTpText({ takeProfitPct: undefined })).toBe('TP ?')
  })

  it('목표 0 은 그대로 `TP +0%` 로 남는다 — 값을 몰래 고치지 않고 고지가 따로 말한다', () => {
    expect(exitSavedTpText({ takeProfitPct: 0 })).toBe('TP +0%')
    expect(exitSavedGateShort({ takeProfitPct: 0, stopLossPct: 1.5 })).toContain('익절이 실행되지 않음')
  })

  it('음수 목표라는 사실을 표기가 숨기지 않는다 — 고지가 따로 말한다(§178)', () => {
    expect(exitSavedGateApplies({ takeProfitPct: -2, stopLossPct: 1.5 })).toBe(true)
    expect(exitSavedGateShort({ takeProfitPct: -2, stopLossPct: 1.5 })).toContain('진입 직후')
  })

  it('★금액·손익을 한 글자도 말하지 않는다★', () => {
    ;[
      exitSavedTpText({ takeProfitPct: 2 }),
      exitSavedTpText({ takeProfitPct: -2 }),
      exitSavedTpText({ takeProfitPct: null }),
    ].forEach((t) => expect(t).not.toMatch(/원|\$|손실금|수익금|전액|깡통/))
  })
})

describe('exitSavedTpPctText — 머리말 없이 크기만 찍는 네 화면(전략 운용 목록·전략 패널·마켓 상세·공유 모달)', () => {
  it('제대로 등록한 고객(대부분)은 지금까지와 한 글자도 다르지 않다', () => {
    expect(exitSavedTpPctText({ takeProfitPct: 2 })).toBe('+2%')
    expect(exitSavedTpPctText({ takeProfitPct: 2.5 })).toBe('+2.5%')
    expect(exitSavedTpPctText({ takeProfitPct: '2' })).toBe('+2%')
  })

  it('음수로 저장된 목표를 `+-2%` 로 겹쳐 찍지 않는다 — 네 화면이 이걸 찍고 있었다', () => {
    expect(exitSavedTpPctText({ takeProfitPct: -2 })).toBe('-2%')
    expect(exitSavedTpPctText({ takeProfitPct: '-2' })).toBe('-2%')
    expect(exitSavedTpPctText({ takeProfitPct: -2 })).not.toContain('+-')
  })

  it('★아래쪽 선과 달리 `abs` 를 씌우지 않는다★ 엔진의 익절에는 `abs` 가 없다', () => {
    // `scheduled_strategy_engine.py:536` — `change_pct >= (take_profit_pct or 999)`.
    // 음수 목표는 진입 직후 참이라 진짜로 곧바로 청산된다.
    expect(exitSavedTpPctText({ takeProfitPct: -2 })).not.toBe('+2%')
    // 같은 값에서 아래쪽 선은 `abs` 다 — 두 함수가 서로 다른 규칙이라는 것을 못박는다.
    expect(exitSavedCutPct({ stopLossPct: -2 })).toBe(2)
  })

  it('구버전 서버가 목표를 안 내려주면 몇 %인지 아는 척하지 않는다(§178)', () => {
    expect(exitSavedTpPct({ takeProfitPct: null })).toBe(null)
    expect(exitSavedTpPctText({ takeProfitPct: null })).toBe('?%')
    expect(exitSavedTpPctText({ takeProfitPct: undefined })).toBe('?%')
  })

  it('목표 0 은 그대로 `+0%` 다 — 값을 몰래 고치지 않는다(고지가 따로 말한다)', () => {
    expect(exitSavedTpPctText({ takeProfitPct: 0 })).toBe('+0%')
    expect(exitSavedGateShort({ takeProfitPct: 0, stopLossPct: 1.5 })).toContain('익절이 실행되지 않음')
  })

  it('머리말 붙은 표기와 같은 숫자를 말한다 — 목록과 네 화면이 갈라지지 않는다', () => {
    ;[2, 2.5, -2, 0].forEach((tp) => {
      expect(exitSavedTpText({ takeProfitPct: tp })).toBe(`TP ${exitSavedTpPctText({ takeProfitPct: tp })}`)
    })
  })

  it('★금액·손익을 한 글자도 말하지 않는다★', () => {
    ;[
      exitSavedTpPctText({ takeProfitPct: 2 }),
      exitSavedTpPctText({ takeProfitPct: -2 }),
      exitSavedTpPctText({ takeProfitPct: null }),
    ].forEach((t) => expect(t).not.toMatch(/원|\$|손실금|수익금|전액|깡통/))
  })
})

describe("exitSavedTpPrice — 전략 패널의 '예상 목표가'(평단 10,000원)", () => {
  const AVG = 10000

  it('제대로 등록한 고객(대부분)은 지금까지와 같은 가격이다', () => {
    expect(exitSavedTpPrice(AVG, { takeProfitPct: 2 })).toBe(10200)
    expect(exitSavedTpPrice(AVG, { takeProfitPct: 2.5 })).toBe(10250)
    expect(exitSavedTpPrice(AVG, { takeProfitPct: '2' })).toBe(10200)
    expect(exitSavedTpPriceNote({ takeProfitPct: 2 })).toBe(null)
  })

  it('음수 목표를 평단 **아래** 가격이라고 찍지 않는다 — 패널이 9,800원을 찍고 있었다', () => {
    // 엔진은 `change_pct >= take_profit_pct` 라 평단(0%)에서 이미 `0 >= -2` 로 참이다.
    // 곧바로 팔기 때문에 9,800원은 엔진이 파는 자리가 아니다.
    expect(exitSavedTpPrice(AVG, { takeProfitPct: -2 })).toBe(null)
    expect(exitSavedTpPrice(AVG, { takeProfitPct: '-2' })).toBe(null)
    expect(exitSavedTpKind({ takeProfitPct: -2 })).toBe('immediate')
    expect(exitSavedTpPriceNote({ takeProfitPct: -2 })).toBe('진입 직후')
  })

  it('목표 0 을 평단이라고 찍지 않는다 — 엔진의 `or 999` 로 아예 안 판다', () => {
    expect(exitSavedTpPrice(AVG, { takeProfitPct: 0 })).toBe(null)
    expect(exitSavedTpKind({ takeProfitPct: 0 })).toBe('never')
    expect(exitSavedTpPriceNote({ takeProfitPct: 0 })).toBe('익절 없음')
  })

  it('구버전 서버가 목표를 안 내려주면 가격을 아는 척하지 않는다(§178)', () => {
    expect(exitSavedTpPrice(AVG, { takeProfitPct: null })).toBe(null)
    expect(exitSavedTpPrice(AVG, { takeProfitPct: undefined })).toBe(null)
    expect(exitSavedTpKind({ takeProfitPct: null })).toBe('unknown')
    // 말도 만들지 않는다 — 화면이 지금까지대로 `—` 를 찍는다.
    expect(exitSavedTpPriceNote({ takeProfitPct: null })).toBe(null)
  })

  it('체결 전(평단 0)에는 가격이 없다 — 아래쪽 선(`cutPrice`)과 같은 규칙', () => {
    expect(exitSavedTpPrice(0, { takeProfitPct: 2 })).toBe(null)
    expect(exitSavedTpPrice(NaN, { takeProfitPct: 2 })).toBe(null)
    // ★다만 성격은 체결 전에도 말한다★ 진입하면 곧바로 청산될 전략이라는 사실은
    //   체결을 기다리는 동안에도 참이다.
    expect(exitSavedTpPriceNote({ takeProfitPct: -2 })).toBe('진입 직후')
  })

  it('★아래쪽 선과 규칙이 다르다★ 목표에는 `abs` 가 없다', () => {
    // 손절 -2 는 abs 로 9,800원에서 끊지만(엔진 `-abs()`),
    expect(exitSavedCutPct({ stopLossPct: -2 })).toBe(2)
    // 목표 -2 는 abs 가 없어 10,200원이 **아니다.**
    expect(exitSavedTpPrice(AVG, { takeProfitPct: -2 })).not.toBe(10200)
  })

  it('반올림하지 않는다 — 1원 미만 코인의 목표가가 0 으로 지워지지 않는다', () => {
    const p = exitSavedTpPrice(0.00001234, { takeProfitPct: 2 })
    expect(p).not.toBe(null)
    expect(p!).toBeGreaterThan(0.00001234)
  })

  it('같은 화면의 목표선 크기·고지와 갈라지지 않는다', () => {
    // 가격이 아니라고 말하는 두 경우는 고지가 이미 같은 사실을 말하고 있다.
    expect(exitSavedGateShort({ takeProfitPct: -2, stopLossPct: 1.5 })).toContain('진입 직후')
    expect(exitSavedGateShort({ takeProfitPct: 0, stopLossPct: 1.5 })).toContain('익절이 실행되지 않음')
    // 크기 표기는 저장된 값 그대로다 — 여기서 숨기지 않는다(§178).
    expect(exitSavedTpPctText({ takeProfitPct: -2 })).toBe('-2%')
    expect(exitSavedTpPctText({ takeProfitPct: 0 })).toBe('+0%')
  })

  it('★금액·손익을 한 글자도 말하지 않는다★', () => {
    ;[
      exitSavedTpPriceNote({ takeProfitPct: -2 }),
      exitSavedTpPriceNote({ takeProfitPct: 0 }),
    ].forEach((t) => expect(t!).not.toMatch(/원|\$|손실금|수익금|전액|깡통/))
  })
})

describe('등록 폼 — 자동보유선을 켠 채 넣은 목표는 말하지 않는다(손절은 그대로 말한다)', () => {
  //: ★왜★ 엔진은 `auto_hold_enabled` 가지 끝에서 `return` 으로 정규 매도 로직을
  //:   통째로 건너뛴다(`scheduled_strategy_engine.py:4820`) ⇒ `take_profit` 문이
  //:   한 번도 불리지 않는다. 그 전략에 「0보다 크게 입력하세요」는 ★안 통하는 길★
  //:   이고 「곧바로 익절 청산됩니다」는 ★일어날 수 없는 일★ 이다.
  //:   같은 가지 안의 급락 안전장치(`:4815`)는 `stop_loss_pct` 를 `-abs()` 로 그대로
  //:   쓴다 ⇒ 손절 쪽 두 마디는 그 전략에도 참이다.
  //: ★폰 사본과 같은 경우를 본다★ `alpha-mobile/src/lib/exitGate.test.ts`.
  it('목표 0·음수에 폼 문구를 적지 않는다', () => {
    expect(exitGateNotes({ takeProfitPct: '0', stopLossPct: '1.5', autoHoldEnabled: true })).toEqual([])
    expect(exitGateNotes({ takeProfitPct: '', stopLossPct: '1.5', autoHoldEnabled: true })).toEqual([])
    expect(exitGateNotes({ takeProfitPct: '-2', stopLossPct: '1.5', autoHoldEnabled: true })).toEqual([])
  })

  it('손절 0·음수는 ★그대로★ 말한다 — 급락 안전장치가 같은 값을 쓴다', () => {
    const off = exitGateNotes({ takeProfitPct: '0', stopLossPct: '0', autoHoldEnabled: true })
    expect(off).toHaveLength(1)
    expect(off[0]).toContain('손절률(SL)이 0')
    const neg = exitGateNotes({ takeProfitPct: '-2', stopLossPct: '-1.5', autoHoldEnabled: true })
    expect(neg).toHaveLength(1)
    expect(neg[0]).toContain('꺼지지 않고')
  })

  it('자동보유선이 꺼졌거나 값이 없으면 ★종전과 한 글자도 다르지 않다★', () => {
    ;([false, null, undefined] as const).forEach((v) => {
      const notes = exitGateNotes({ takeProfitPct: '-2', stopLossPct: '1.5', autoHoldEnabled: v })
      expect(notes).toHaveLength(1)
      expect(notes[0]).toContain('곧바로 익절 청산됩니다')
    })
    //: `true` ★그 값일 때만★ 센다 — `1`·`'true'` 는 켜진 것으로 세지 않는다(§178).
    expect(
      exitGateNotes({ takeProfitPct: '-2', stopLossPct: '1.5', autoHoldEnabled: 1 as unknown as boolean })[0],
    ).toContain('곧바로 익절 청산됩니다')
  })

  it('★판정(`exitGateReasons`)은 안 바뀐다★ — 고치는 것은 ⟪문구⟫ 뿐이다', () => {
    expect(exitGateReasons({ takeProfitPct: '0', stopLossPct: '1.5', autoHoldEnabled: true })).toEqual(['tp_off'])
    expect(exitRunsAsEntered({ takeProfitPct: '0', stopLossPct: '1.5', autoHoldEnabled: true })).toBe(false)
  })
})

describe('exitPreviewMismatchNote — 자동보유선을 켠 회는 ★값이 무엇이든★ 먼저 말한다', () => {
  //: `scheduled_preview.py` 는 `auto_hold` grep ★0건★ 이다 — 미리보기는 그 전략을
  //:   ⟪끈 것⟫ 으로 치고 돌린다. 그래서 0 판정과 달리 ⟪제대로 넣은 값⟫ 에도 뜬다.
  it('폼 기본값(목표 2.0 · 손절 1.5)에도 뜬다 — 종전에는 이 자리가 ★침묵★ 이었다', () => {
    const note = exitPreviewMismatchNote({ takeProfitPct: '2', stopLossPct: '1.5', autoHoldEnabled: true })
    expect(note).toContain('자동보유선')
    expect(note).toContain('계단식 부분매도')
    expect(note).toContain('등록될 전략의 것이 아닙니다')
  })

  it('0 판정보다 ★앞에 선다★ — 한 줄만 낸다(두 벌의 말이 되지 않게)', () => {
    const note = exitPreviewMismatchNote({ takeProfitPct: '0', stopLossPct: '1.5', autoHoldEnabled: true })
    expect(note).toContain('자동보유선')
    //: 0 쪽 문구와 ⟪섞여 두 벌⟫ 이 되지 않는다 — 결론은 같고 손절 0 은 폼 문구가 말한다.
    expect(note).not.toContain("'진입 직후 곧바로 충족'")
  })

  it('자동보유선이 꺼졌거나 값이 없으면 ★종전과 한 글자도 다르지 않다★', () => {
    ;([false, null, undefined] as const).forEach((v) => {
      expect(exitPreviewMismatchNote({ takeProfitPct: '2', stopLossPct: '1.5', autoHoldEnabled: v })).toBeNull()
      expect(
        exitPreviewMismatchNote({ takeProfitPct: '0', stopLossPct: '1.5', autoHoldEnabled: v }),
      ).toContain('목표 수익률(TP)이')
    })
    //: `true` ★그 값일 때만★ 센다 — `1` 은 켜진 것으로 세지 않는다(§178).
    expect(
      exitPreviewMismatchNote({ takeProfitPct: '2', stopLossPct: '1.5', autoHoldEnabled: 1 as unknown as boolean }),
    ).toBeNull()
  })
})

describe('exitPreviewMismatchNote — 보유선·절반익절을 켠 회도 ★값이 무엇이든★ 먼저 말한다', () => {
  //: `scheduled_preview.py` 는 `hold_line`·`half_sell` grep ★각 0건★ 이다 —
  //:   미리보기는 둘을 ⟪끈 것⟫ 으로 치고 ⟪전량 한 번에 청산⟫ 으로 돌린다.
  it('보유선을 켜면 폼 기본값(목표 2.0 · 손절 1.5)에도 뜬다', () => {
    const note = exitPreviewMismatchNote({ takeProfitPct: '2', stopLossPct: '1.5', holdLinePct: '10' })
    expect(note).toContain('보유선을')
    expect(note).toContain('손절률은 한 번도 평가하지 않습니다')
    expect(note).toContain('등록될 전략의 것이 아닙니다')
  })

  it('절반익절을 켜면 ★전량 한 번에 청산이 아니다★ 를 말한다', () => {
    const note = exitPreviewMismatchNote({ takeProfitPct: '2', stopLossPct: '1.5', halfSellPct: '1.0' })
    expect(note).toContain('절반익절을')
    expect(note).toContain('먼저 절반만 팔고')
    expect(note).not.toContain('보유선')
  })

  it('둘 다 켜면 ★한 줄에★ 둘 다 담는다', () => {
    const note = exitPreviewMismatchNote({
      takeProfitPct: '2', stopLossPct: '1.5', holdLinePct: '10', halfSellPct: '1.0',
    }) as string
    expect(note).toContain('보유선과 절반익절을')
    expect(note).toContain('둘 다 아예 모릅니다')
    expect(note).toContain('먼저 절반만 팔고')
  })

  it('★보유선이 손절 0 의 고지를 지우지 않는다★ — 종전에는 이 회가 ⟪무음⟫ 이 될 뻔했다', () => {
    //: `exitGateReasons` 는 보유선이 켜지면 `sl_off` 를 내지 않는다. 그 값을 그대로
    //:   0 판정에 흘리면 손절 빈칸 + 보유선 회가 아무 말도 없는 회가 된다.
    const note = exitPreviewMismatchNote({ takeProfitPct: '2', stopLossPct: '', holdLinePct: '10' })
    expect(note).toContain('보유선을')
    expect(note).toContain('등록될 전략의 것이 아닙니다')
  })

  it('자동보유선을 켠 회에는 ★그 한 줄만★ 낸다 — 엔진이 보유선·절반익절을 평가하지 않는다', () => {
    const note = exitPreviewMismatchNote({
      takeProfitPct: '2', stopLossPct: '1.5', holdLinePct: '10', halfSellPct: '1.0', autoHoldEnabled: true,
    }) as string
    expect(note).toContain('자동보유선')
    expect(note).not.toContain('먼저 절반만 팔고')
  })

  it('끄거나 0·빈칸이면 ★종전과 한 글자도 다르지 않다★', () => {
    ;[null, undefined, '', '0'].forEach((v) => {
      expect(
        exitPreviewMismatchNote({ takeProfitPct: '2', stopLossPct: '1.5', holdLinePct: v, halfSellPct: v }),
      ).toBeNull()
      expect(
        exitPreviewMismatchNote({ takeProfitPct: '0', stopLossPct: '1.5', holdLinePct: v, halfSellPct: v }),
      ).toContain('목표 수익률(TP)이')
    })
  })
})
