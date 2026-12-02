import { describe, it, expect } from 'vitest'
import {
  BACKTEST_SIM_ENTRY_TYPES,
  CONDITION_SIM_EXIT,
  SCHEDULED_ENTRY_TYPES,
  marketplaceEntryLabel,
  splitBoldParts,
  templateSimApproxNotes,
  templateSimHoldLinePct,
  templateCutRows,
  formSimApproxNotes,
  FORM_SIM_DEFAULT_EXIT,
  formHoldSummaryLabel,
  formSaveNormalizeNotes,
  FORM_SAVE_DEFAULT_EXIT,
  formServerRejectNotes,
  formServerRejectBlocks,
  FORM_SERVER_RANGES,
  FORM_AUTO_HOLD_DEFAULTS,
  FORM_AUTO_HOLD_SCALE_RANGE,
  autoHoldSentPct,
  autoHoldSentScalePct,
  type FormSaveSettings,
  type FormSimSettings,
  scheduledEntryLabel,
  scheduledEntryNeedsValue,
  scheduledEntryValueError,
  scheduledEntrySizeError,
  scheduledEntryAmountZeroQtyError,
} from './scheduledEntry'
// 자동보유선 ⚠ 고지가 **등록에 실리는 값**으로 셈되는지 대조한다(같은 한 벌이어야 한다).
import { autoHoldFirstFloorNote, autoHoldFloorPct } from './autoHoldNote'

describe('scheduledEntry — 값을 쓰는 조건만 값을 요구한다', () => {
  it('MACD·볼린저·즉시는 값이 없어도 통과한다 (백엔드도 요구하지 않는다)', () => {
    for (const t of ['macd_cross_up', 'bb_lower', 'market']) {
      expect(scheduledEntryNeedsValue(t)).toBe(false)
      expect(scheduledEntryValueError(t, '')).toBeNull()
    }
  })

  it('가격·RSI·MA 는 값이 비면 막는다', () => {
    expect(scheduledEntryValueError('price_below', '')).toContain('진입 가격')
    expect(scheduledEntryValueError('rsi_below', '')).toContain('RSI')
    expect(scheduledEntryValueError('ma_cross_up', '')).toContain('MA')
  })

  it('RSI 100 초과는 막는다 — 항상 충족돼 즉시 매수된다', () => {
    expect(scheduledEntryValueError('rsi_below', '30')).toBeNull()
    expect(scheduledEntryValueError('rsi_below', '100')).toBeNull()
    expect(scheduledEntryValueError('rsi_below', '150')).toContain('100 이하')
  })

  it('장기 MA 5~120 밖은 막는다 — 엔진이 말없이 20 으로 바꾼다', () => {
    expect(scheduledEntryValueError('ma_cross_up', '5')).toBeNull()
    expect(scheduledEntryValueError('ma_cross_up', '120')).toBeNull()
    expect(scheduledEntryValueError('ma_cross_up', '4')).toContain('5~120')
    expect(scheduledEntryValueError('ma_cross_up', '200')).toContain('5~120')
  })
})

describe('scheduledEntryLabel — 값 없는 조건에 숫자를 붙이지 않는다', () => {
  it('지표 조건은 이름으로 말한다', () => {
    expect(scheduledEntryLabel('macd_cross_up', 0)).toBe('MACD 골든크로스')
    expect(scheduledEntryLabel('bb_lower', 0)).toBe('볼린저 하단 터치')
    // ★고친 회귀★ 예전 목록은 이 둘을 '≥ 0' 으로 보여줬다.
    expect(scheduledEntryLabel('macd_cross_up', 0)).not.toContain('0')
    expect(scheduledEntryLabel('bb_lower', 0)).not.toContain('0')
  })

  it('MA 골든크로스는 엔진이 실제로 쓸 기간을 보여준다', () => {
    expect(scheduledEntryLabel('ma_cross_up', 60)).toBe('MA5×60 골든크로스')
    // 범위 밖이면 엔진이 20 으로 돌린다 — 라벨도 20 이라고 말한다.
    expect(scheduledEntryLabel('ma_cross_up', 200)).toBe('MA5×20 골든크로스')
  })

  it('가격·RSI·즉시는 종전 표기를 유지한다', () => {
    expect(scheduledEntryLabel('market', 0)).toBe('즉시 진입')
    expect(scheduledEntryLabel('price_below', 70000)).toBe('진입 ≤ 70,000')
    expect(scheduledEntryLabel('price_above', 70000)).toBe('진입 ≥ 70,000')
    expect(scheduledEntryLabel('rsi_below', 30)).toBe('RSI ≤ 30')
  })

  it('자산군을 주면 가격 조건에만 통화·자릿수가 붙는다', () => {
    // 가격 조건 — 예전에는 단위가 없었고 1 미만은 '0' 으로 잘렸다.
    expect(scheduledEntryLabel('price_below', 70000, 'stock')).toBe('진입 ≤ 70,000원')
    expect(scheduledEntryLabel('price_below', 185.32, 'us_stock')).toBe('진입 ≤ $185.32')
    expect(scheduledEntryLabel('price_above', 0.00001234, 'spot')).toBe('진입 ≥ $0.00001234')
    // 가격이 아닌 조건에는 통화를 붙이지 않는다 — RSI 30 은 '30원' 이 아니다.
    expect(scheduledEntryLabel('rsi_below', 30, 'us_stock')).toBe('RSI ≤ 30')
    expect(scheduledEntryLabel('ma_cross_up', 60, 'spot')).toBe('MA5×60 골든크로스')
  })

  it('모르는 조건을 가격 조건으로 단정하지 않는다', () => {
    expect(scheduledEntryLabel('some_future_type', 0)).toBe('some_future_type')
  })

  it('조건검색식 진입은 조건식 ID 를 숫자로 노출하지 않는다', () => {
    // entry_value 는 UserCondition.id 다 — 가격도 임계값도 아니다.
    // 그 전에는 이 조건이 default 로 떨어져 화면에 **'finq_condition'** 이라는
    // 내부 이름이 그대로 찍혔다.
    expect(scheduledEntryLabel('finq_condition', 12)).toBe('조건검색식 충족')
    expect(scheduledEntryLabel('finq_condition', 12, 'us_stock')).toBe('조건검색식 충족')
    expect(scheduledEntryLabel('finq_condition', 0, 'crypto')).toBe('조건검색식 충족')
  })
})

describe('폼이 내주는 조건 목록', () => {
  it('조건검색식은 이 목록에 넣지 않는다 — 값칸이 아니라 조건식 선택칸이 필요하다', () => {
    // 등록은 `StrategyForm` 의 '진입 신호원' 셀렉트가 따로 맡는다(조건식 드롭다운).
    // 여기에 넣으면 예약매매 패널에 값 입력칸만 달린 버튼이 하나 생긴다.
    expect(SCHEDULED_ENTRY_TYPES.map((s) => s.id)).not.toContain('finq_condition')
    expect(scheduledEntryNeedsValue('finq_condition')).toBe(false)
  })

  it('백엔드가 받는 7종을 전부 내준다', () => {
    expect(SCHEDULED_ENTRY_TYPES.map((s) => s.id)).toEqual([
      'price_below', 'price_above', 'rsi_below',
      'macd_cross_up', 'ma_cross_up', 'bb_lower', 'market',
    ])
  })
})

describe('전략마켓 상세 진입 조건 — 마켓 상세가 자기만의 표를 갖지 않는다', () => {
  it('지표 조건을 내부 이름 그대로 찍지 않는다', () => {
    // 그 전에는 마켓 상세 switch 가 다섯 종류만 알아서 이 셋이 default 로 떨어졌다.
    expect(marketplaceEntryLabel('macd_cross_up', 0, 'stock')).toBe('MACD 골든크로스')
    expect(marketplaceEntryLabel('ma_cross_up', 20, 'stock')).toBe('MA5×20 골든크로스')
    expect(marketplaceEntryLabel('bb_lower', 0, 'stock')).toBe('볼린저 하단 터치')
  })

  it('가격 조건에 자산군 통화가 붙고 1 미만 가격이 사라지지 않는다', () => {
    // 그 전에는 `v.toLocaleString()` 뿐이라 단위가 없었고 기본 3자리에서 잘렸다.
    expect(marketplaceEntryLabel('price_below', 70000, 'stock')).toBe('진입 ≤ 70,000원')
    expect(marketplaceEntryLabel('price_above', 185.32, 'us_stock')).toBe('진입 ≥ $185.32')
    expect(marketplaceEntryLabel('price_below', 0.00001234, 'spot')).not.toBe('진입 ≤ 0')
    expect(marketplaceEntryLabel('price_below', 0.00001234, 'spot')).toContain('0.0000123')
  })

  it('내 전략 목록과 같은 문구다 — 조건식만 마켓 안내가 붙는다', () => {
    for (const t of ['market', 'price_below', 'rsi_below', 'macd_cross_up', 'bb_lower']) {
      expect(marketplaceEntryLabel(t, 30, 'stock')).toBe(scheduledEntryLabel(t, 30, 'stock'))
    }
    // 마켓의 조건식 ID 는 남의 것이라 복제해도 재지정이 필요하다 — 마켓에서만 하는 말.
    expect(marketplaceEntryLabel('finq_condition', 12, 'stock'))
      .toBe('조건검색식 충족 (복제 후 내 조건식으로 재지정 필요)')
  })

  it('진입 조건이 비어 있으면 없는 조건을 지어내지 않는다', () => {
    expect(marketplaceEntryLabel('', 0, 'stock')).toBe('-')
    expect(marketplaceEntryLabel(null, 0, 'stock')).toBe('-')
    expect(marketplaceEntryLabel(undefined, 0, 'stock')).toBe('-')
  })
})

describe('templateSimApproxNotes — 미리보기가 템플릿과 다르게 돈 부분을 밝힌다', () => {
  // 완전한 템플릿: 지원 진입 + 익절·손절 있음 + 무시되는 설정 없음
  const full = {
    entry_condition_type: 'price_below',
    entry_value: 70000,
    take_profit_pct: 3,
    stop_loss_pct: 2,
    asset_class: 'stock',
  }

  it('엔진이 그대로 돌릴 수 있는 템플릿에는 아무 말도 붙이지 않는다', () => {
    // ★없는 경고를 만들지 않는다★ 근사가 없으면 화면에 상자 자체가 안 뜬다.
    expect(templateSimApproxNotes(full)).toEqual([])
    expect(templateSimApproxNotes(null)).toEqual([])
    expect(templateSimApproxNotes(undefined)).toEqual([])
  })

  it('엔진이 모르는 진입 조건은 시장가로 바뀐 사실을 조건 이름과 함께 말한다', () => {
    // 전에는 말없이 `market` 으로 떨어뜨렸다 — 고객은 'MACD 전략의 성과' 로 읽었다.
    for (const t of ['macd_cross_up', 'ma_cross_up', 'bb_lower', 'finq_condition']) {
      const notes = templateSimApproxNotes({ ...full, entry_condition_type: t })
      expect(notes.length).toBe(1)
      expect(notes[0]).toContain(scheduledEntryLabel(t, full.entry_value, 'stock'))
      expect(notes[0]).toContain('시장가')
    }
  })

  it('엔진이 계산할 수 있는 다섯 조건에는 진입 관련 말을 붙이지 않는다', () => {
    // 이 목록이 백엔드 `_VALID_ENTRY_TYPES` 와 같아야 문구가 거짓말이 되지 않는다.
    expect(BACKTEST_SIM_ENTRY_TYPES).toEqual(['market', 'price_below', 'price_above', 'rsi_below', 'rsi_above'])
    for (const t of BACKTEST_SIM_ENTRY_TYPES) {
      expect(templateSimApproxNotes({ ...full, entry_condition_type: t })).toEqual([])
    }
  })

  it('익절·손절이 비면 채워 넣은 기본값을 밝힌다', () => {
    const notes = templateSimApproxNotes({ ...full, take_profit_pct: undefined, stop_loss_pct: undefined })
    expect(notes.some((n) => n.includes('+2%'))).toBe(true)
    expect(notes.some((n) => n.includes('-1.5%'))).toBe(true)
    // 한쪽만 비면 그 한쪽만 말한다
    const onlyTp = templateSimApproxNotes({ ...full, take_profit_pct: 0 })
    expect(onlyTp.length).toBe(1)
    expect(onlyTp[0]).toContain('목표선')
  })

  it('★목표선이 음수인 템플릿은 미리보기가 부호를 떼고 돌렸다고 말한다★', () => {
    // 전에는 말없이 `Math.abs` 로 +2% 를 돌려 놓고 아무 말도 안 했다 — 고객은
    // 평단 아래(-2%)로 저장된 템플릿의 승률·수익률을 '이 템플릿의 성과' 로 읽었다.
    // 실엔진은 음수 목표에서 진입 직후 끊는다(`exitSavedTpKind` 의 'immediate').
    const notes = templateSimApproxNotes({ ...full, take_profit_pct: -2 })
    expect(notes.length).toBe(1)
    expect(notes[0]).toContain('-2%')
    expect(notes[0]).toContain('+2%')
    expect(notes[0]).toContain('진입 직후')
    // 문자열로 저장된 값도 같다(백엔드가 제약 없이 받는다)
    expect(templateSimApproxNotes({ ...full, take_profit_pct: '-2' as unknown as number })).toEqual(notes)
  })

  it('★손절선이 음수여도 아무 말도 붙이지 않는다★ 실엔진이 `-abs()` 로 평가한다', () => {
    // 위쪽 선과 달리 아래쪽 선은 `Math.abs` 가 실엔진과 같은 뜻이다 — 없는 경고를
    // 만들면 제대로 등록한 고객이 자기 템플릿을 의심한다.
    expect(templateSimApproxNotes({ ...full, stop_loss_pct: -2 })).toEqual([])
  })

  it('목표선이 양수인 템플릿은 한 글자도 안 바뀐다', () => {
    expect(templateSimApproxNotes({ ...full, take_profit_pct: 3 })).toEqual([])
    // 0·미지정은 지금까지대로 '기본값 +2% 로 채웠다' 한 줄만 낸다
    const zero = templateSimApproxNotes({ ...full, take_profit_pct: 0 })
    expect(zero.length).toBe(1)
    expect(zero[0]).toContain('기본값 +2%')
  })

  it('★자동보유선 템플릿은 목표선 한 방 청산으로 돌았다고 말한다★', () => {
    // 근거: 미리보기 백엔드(`services/backtest/engine.py`)가 읽는 것은 익절·손절·보유선·DCA
    // 넷뿐이고 `auto_hold` 는 0건이다. 실엔진은 이 전략에서 그 목표선을 평가조차 안 한다
    // (`scheduled_strategy_engine.py:3002~3030` 이 매 폴링 `return`). 숫자는 안 고치고 사실만 붙인다.
    const notes = templateSimApproxNotes({ ...full, auto_hold_enabled: true })
    expect(notes.length).toBe(1)
    expect(notes[0]).toContain('자동보유선')
    expect(notes[0]).toContain('+3%')          // 저장된 목표선 그대로 — 지어낸 숫자가 아니다
    expect(notes[0]).toContain('손절만 병행')
  })

  it('★목표선이 비면 미리보기가 실제로 보낸 기본값 +2% 를 말한다★', () => {
    // 요청은 `Math.abs(take_profit_pct) || 2` 로 나간다 — 문구가 저장값을 말하면 거짓이 된다.
    const notes = templateSimApproxNotes({ ...full, take_profit_pct: 0, auto_hold_enabled: true })
    expect(notes.some((n) => n.includes('자동보유선') && n.includes('+2%'))).toBe(true)
  })

  it('★자동보유선을 안 쓴 템플릿·구버전 템플릿은 한 글자도 안 바뀐다★', () => {
    // 2026-09-03 이전에 공유된 템플릿에는 이 칸이 없다(`undefined`) — 모르면 말하지 않는다(§178).
    expect(templateSimApproxNotes(full)).toEqual([])
    expect(templateSimApproxNotes({ ...full, auto_hold_enabled: false })).toEqual([])
  })

  it('계산에 안 들어간 설정을 화면에 쓰인 이름 그대로 나열한다', () => {
    const notes = templateSimApproxNotes({
      ...full,
      trailing_arm_pct: 3,
      trailing_distance_pct: 1,
      half_sell_pct: 2,
      hold_line_pct: 95,   // 등록 범위(0.1~90) 밖 — 안 실려 가므로 여전히 '무시' 다
    })
    expect(notes.length).toBe(1)
    expect(notes[0]).toContain('트레일링')
    expect(notes[0]).toContain('절반매도')
    expect(notes[0]).toContain('보유선')
    // 트레일링은 두 값이 다 있어야 실제로 도는 설정이라 한쪽만 있으면 말하지 않는다
    expect(templateSimApproxNotes({ ...full, trailing_arm_pct: 3 })).toEqual([])
  })

  it('★실려 가는 보유선은 무시 목록에서 빠진다★ 엔진이 그 선으로 끊기 때문이다', () => {
    // 전에는 보유선 -5% 템플릿의 성과를 손절 -1.5% 로 돌려 놓고 '보유선은 계산에
    // 넣지 않았습니다' 라고 적었다 — 둘 다 사실이었지만 숫자가 다른 전략의 것이었다.
    expect(templateSimApproxNotes({ ...full, hold_line_pct: 5 })).toEqual([])
    // 같이 걸린 설정만 남는다
    const notes = templateSimApproxNotes({ ...full, hold_line_pct: 5, half_sell_pct: 2 })
    expect(notes.length).toBe(1)
    expect(notes[0]).toContain('절반매도')
    expect(notes[0]).not.toContain('보유선')
  })

  it('★보유선이 도는 템플릿에는 손절선 기본값을 말하지 않는다★ 손절선이 안 쓰인다', () => {
    // 보유선은 손절선을 배타적으로 대체한다(`backtest/engine.py`) — 안 쓰인 값의
    // 기본값을 '-1.5% 로 채워 돌렸습니다' 라고 말하면 그게 거짓말이다.
    const withHold = templateSimApproxNotes({ ...full, stop_loss_pct: 0, hold_line_pct: 5 })
    expect(withHold).toEqual([])
    // 보유선이 없으면 지금까지대로 기본값을 밝힌다
    const noHold = templateSimApproxNotes({ ...full, stop_loss_pct: 0 })
    expect(noHold.length).toBe(1)
    expect(noHold[0]).toContain('-1.5%')
    // 목표선은 보유선과 무관하다 — 비면 여전히 말한다
    const noTp = templateSimApproxNotes({ ...full, take_profit_pct: 0, hold_line_pct: 5 })
    expect(noTp.length).toBe(1)
    expect(noTp[0]).toContain('+2%')
  })

  it('★등록할 수 없는 보유선은 실어 보내지 않는다★ 미리보기가 통째로 안 열린다', () => {
    // 엔진 `_hold_line_pct` 는 0.1~90 밖이면 BacktestError 를 던진다.
    expect(templateSimHoldLinePct({ hold_line_pct: 5 })).toBe(5)
    expect(templateSimHoldLinePct({ hold_line_pct: 0.1 })).toBe(0.1)
    expect(templateSimHoldLinePct({ hold_line_pct: 90 })).toBe(90)
    expect(templateSimHoldLinePct({ hold_line_pct: -5 })).toBe(5)   // 부호는 엔진과 같이 abs
    expect(templateSimHoldLinePct({ hold_line_pct: 0.05 })).toBe(0)
    expect(templateSimHoldLinePct({ hold_line_pct: 95 })).toBe(0)
    // 없는 보유선을 만들지 않는다
    expect(templateSimHoldLinePct({ hold_line_pct: 0 })).toBe(0)
    expect(templateSimHoldLinePct({ hold_line_pct: null })).toBe(0)
    expect(templateSimHoldLinePct({})).toBe(0)
    expect(templateSimHoldLinePct(null)).toBe(0)
    expect(templateSimHoldLinePct(undefined)).toBe(0)
  })

  // ── 분할 매수/매도(TWAP) — 미리보기가 '한 가격에 전량' 으로 돌린 사실 ──────
  it('분할매수를 켠 템플릿은 조각 수·간격과 ⟪한 가격에 전량 체결⟫ 을 말한다', () => {
    // 같은 창의 표는 「분할매수 3회 · 30초 간격」 을 이미 찍고 있었는데 미리보기 고지에는
    // 「분할」 이 0글자였다 — 고객은 한 번에 사고 한 번에 판 성적을 그 템플릿의 성적으로 읽었다.
    const notes = templateSimApproxNotes({ ...full, split_buy_count: 3, split_buy_interval_sec: 30 })
    expect(notes.length).toBe(1)
    expect(notes[0]).toContain('분할매수 3회(30초 간격)')
    expect(notes[0]).toContain('한 가격에 한 번에 전량 체결')
    expect(notes[0]).toContain('마지막 조각이 들어가기 전까지는 익절·손절을 평가하지 않습니다')
    expect(notes[0]).not.toContain('분할매도')
  })

  it('분할매도만 켠 템플릿에는 ⟪마지막 조각⟫ 문장을 붙이지 않는다', () => {
    // 그 문장은 **매수 분할** 의 사실이다 — 매도만 나누는 템플릿에 붙이면 없는 어긋남을 만든다(§178).
    const notes = templateSimApproxNotes({ ...full, split_sell_count: 2, split_sell_interval_sec: 30 })
    expect(notes.length).toBe(1)
    expect(notes[0]).toContain('분할매도 2회(30초 간격)')
    expect(notes[0]).not.toContain('분할매수')
    expect(notes[0]).not.toContain('마지막 조각')
  })

  it('둘 다 켜면 한 줄에 나란히 적는다', () => {
    const notes = templateSimApproxNotes({
      ...full,
      split_buy_count: 3, split_buy_interval_sec: 30,
      split_sell_count: 2, split_sell_interval_sec: 60,
    })
    expect(notes.length).toBe(1)
    expect(notes[0]).toContain('분할매수 3회(30초 간격) · 분할매도 2회(60초 간격)')
  })

  it('★간격이 없는 템플릿에 「0초 간격」 이라고 쓰지 않는다★', () => {
    // 표(`templateCutRows`)는 칸을 채워야 해서 `?? 0` 을 쓰지만, 모르는 값을 단정하면 §178 위반이다.
    const notes = templateSimApproxNotes({ ...full, split_buy_count: 3 })
    expect(notes[0]).toContain('**분할매수 3회**')
    expect(notes[0]).not.toContain('초 간격')
    expect(templateSimApproxNotes({ ...full, split_buy_count: 3, split_buy_interval_sec: 0 })[0]).not.toContain('초 간격')
  })

  it('★분할을 안 쓴 템플릿·구버전 템플릿은 한 글자도 안 바뀐다★', () => {
    // 2026-09 이전에 공유된 템플릿에는 이 네 칸이 없다(`undefined`) — 켜지지 않은 것을 켜졌다고 하지 않는다.
    expect(templateSimApproxNotes(full)).toEqual([])
    expect(templateSimApproxNotes({ ...full, split_buy_count: 1, split_sell_count: 1 })).toEqual([])
    expect(templateSimApproxNotes({ ...full, split_buy_count: 0, split_sell_count: 0 })).toEqual([])
  })

  it('조건식 템플릿은 분할 칸이 있어도 조건식 문구 한 줄만 돌려준다', () => {
    const notes = templateSimApproxNotes({ ...full, split_buy_count: 3 }, 'condition')
    expect(notes.length).toBe(1)
    expect(notes[0]).not.toContain('분할')
  })

  // ── 종가매수·종가 청산 — 미리보기가 '조건에 닿은 날' 사고팔았다는 사실 ──────
  it('종가 청산을 켠 템플릿은 미리보기가 조건에 닿은 날 팔았다는 것을 말한다', () => {
    // 같은 창의 표는 「종가매도 사용 (15:20 이후 시장가 청산)」 을 이미 찍고 있었는데
    // 미리보기 고지에는 「종가」 가 0글자였다 — 마감에 터는 데이트레이딩 템플릿을
    // ⟪며칠이고 들고 있은⟫ 성적으로 읽었다.
    const notes = templateSimApproxNotes({ ...full, sell_at_close: true, close_time_kst: '15:20' })
    expect(notes.length).toBe(1)
    expect(notes[0]).toContain('종가매도')
    expect(notes[0]).toContain('조건에 닿은 날의 가격으로 사고팔았다')
    expect(notes[0]).toContain('이 템플릿의 성과가 아닙니다')
    expect(notes[0]).not.toContain('종가매수')
  })

  it('종가매수를 켠 템플릿도 같은 사실을 말한다', () => {
    // 실엔진은 진입 조건을 보지 않고 마감~+15분 창에서 시장가로 산다.
    const notes = templateSimApproxNotes({ ...full, buy_at_close: true, close_time_kst: '15:20' })
    expect(notes.length).toBe(1)
    expect(notes[0]).toContain('종가매수')
    expect(notes[0]).not.toContain('종가매도')
  })

  it('★시각은 적지 않는다★ 몇 시에 도는가는 바로 위 행이 이미 말한다', () => {
    const notes = templateSimApproxNotes({ ...full, sell_at_close: true, close_time_kst: '20:00' })
    expect(notes[0]).not.toContain('20:00')
  })

  it('★꺼짐·구버전 템플릿은 한 글자도 안 바뀐다★', () => {
    // 2026-09-26 이전에 공유된 템플릿에는 이 칸이 없다(`undefined`) — 켜지지 않은 것을
    // 켜졌다고 하지 않는다(§178).
    expect(templateSimApproxNotes(full)).toEqual([])
    expect(templateSimApproxNotes({ ...full, sell_at_close: false, buy_at_close: false })).toEqual([])
    // 와이어로는 `null` 도 온다(JSON) — 타입이 `boolean` 이라 캐스트해서 그 회를 센다.
    const nul = null as unknown as boolean
    expect(templateSimApproxNotes({ ...full, sell_at_close: nul, buy_at_close: nul })).toEqual([])
  })

  it('★국내주식이 아닌 템플릿에는 없는 어긋남을 만들지 않는다★', () => {
    // 엔진의 두 문에 `asset_class == "stock"` 이 있어 코인·미국주식 템플릿에서는
    // 이 값이 무시된다 — 그 회에는 미리보기와 실엔진이 어긋나지 않는다.
    expect(templateSimApproxNotes({ ...full, asset_class: 'coin', sell_at_close: true, close_time_kst: '15:20' })).toEqual([])
    expect(templateSimApproxNotes({ ...full, asset_class: 'us_stock', buy_at_close: true, close_time_kst: '15:20' })).toEqual([])
  })

  it('게시본에 자산군이 없으면 침묵한다 — 도는지 모르는 채 다르다고 적지 않는다', () => {
    expect(templateSimApproxNotes({ ...full, asset_class: undefined, sell_at_close: true, close_time_kst: '15:20' })).toEqual([])
  })

  it('조건식 템플릿은 종가 칸이 있어도 조건식 문구 한 줄만 돌려준다', () => {
    const notes = templateSimApproxNotes({ ...full, sell_at_close: true, close_time_kst: '15:20' }, 'condition')
    expect(notes.length).toBe(1)
    expect(notes[0]).not.toContain('종가매도')
  })

  it('종가 줄은 다른 근사와 함께 걸려도 서로를 지우지 않는다', () => {
    const notes = templateSimApproxNotes({ ...full, sell_at_close: true, close_time_kst: '15:20', half_sell_pct: 2, recursive: false })
    expect(notes.length).toBe(3)
    expect(notes.some((n) => n.includes('종가매도'))).toBe(true)
    expect(notes.some((n) => n.includes('절반매도'))).toBe(true)
    expect(notes.some((n) => n.includes('거래수'))).toBe(true)
  })

  it('다른 근사와 함께 걸려도 서로를 지우지 않는다', () => {
    const notes = templateSimApproxNotes({ ...full, split_buy_count: 3, half_sell_pct: 2, recursive: false })
    expect(notes.length).toBe(3)
    expect(notes.some((n) => n.includes('분할매수 3회'))).toBe(true)
    expect(notes.some((n) => n.includes('절반매도'))).toBe(true)
    expect(notes.some((n) => n.includes('거래수'))).toBe(true)
  })

  it('반복매매를 끈 템플릿은 거래수가 부풀려진다는 것을 말한다', () => {
    // 엔진은 포지션이 비면 조건을 다시 만날 때마다 진입한다(`_simulate`).
    expect(templateSimApproxNotes({ ...full, recursive: false })[0]).toContain('거래수')
    expect(templateSimApproxNotes({ ...full, recursive: true })).toEqual([])
  })

  // ── 최대 반복 횟수 — 미리보기는 ⟪횟수 제한 없이⟫ 다시 진입한 성적이다 ──────
  it('★반복 한도를 걸어 공유한 템플릿은 몇 바퀴에서 끝나는지와 어긋남을 말한다★', () => {
    // 종전에는 상세가 「반복매매 사용」 한 줄만 적어 ⟪3바퀴에서 끝나는 전략⟫ 과
    // ⟪무제한으로 도는 전략⟫ 이 한 글자도 다르지 않았고, 미리보기 고지에도
    // 「최대 반복 횟수」 가 0글자였다 — 수십 바퀴 돈 거래수를 그 템플릿의 성적으로 읽었다.
    const notes = templateSimApproxNotes({ ...full, recursive: true, recursive_max_cycles: 3 })
    expect(notes.length).toBe(1)
    expect(notes[0]).toContain('최대 반복 횟수 3회')
    expect(notes[0]).toContain('횟수 제한 없이')
    expect(notes[0]).toContain('3번째 청산에서 끝납니다')
  })

  it('★1회도 말한다 — 거기서 가장 크게 어긋난다★', () => {
    // 실엔진은 `1 >= 1` 로 첫 청산에서 끝내는데 미리보기는 구간 내내 재진입한다.
    const notes = templateSimApproxNotes({ ...full, recursive: true, recursive_max_cycles: 1 })
    expect(notes.length).toBe(1)
    expect(notes[0]).toContain('최대 반복 횟수 1회')
    expect(notes[0]).toContain('1번째 청산에서 끝납니다')
  })

  it('★0(만료까지 무제한)·없는 칸·숫자 아닌 값은 침묵한다★', () => {
    // 0 은 「반복 0회」 가 아니라 ⟪만료까지 무제한⟫ 이다(엔진이 한도 비교를 건너뛴다) —
    // 그 회는 두 쪽이 같은 규칙이라 없는 어긋남을 만들지 않는다(§178).
    expect(templateSimApproxNotes({ ...full, recursive: true, recursive_max_cycles: 0 })).toEqual([])
    expect(templateSimApproxNotes({ ...full, recursive: true, recursive_max_cycles: null })).toEqual([])
    expect(templateSimApproxNotes({ ...full, recursive: true })).toEqual([])
    const nan = 'x' as unknown as number
    expect(templateSimApproxNotes({ ...full, recursive: true, recursive_max_cycles: nan })).toEqual([])
  })

  it('★반복매매가 ⟪사용⟫ 이 아닌 회는 한도를 말하지 않는다★', () => {
    // `false` 는 위 갈래가 이미 말하고, 옛 게시본의 `undefined` 는 도는지 모른다.
    const off = templateSimApproxNotes({ ...full, recursive: false, recursive_max_cycles: 3 })
    expect(off.length).toBe(1)
    expect(off[0]).not.toContain('최대 반복 횟수')
    expect(templateSimApproxNotes({ ...full, recursive_max_cycles: 3 })).toEqual([])
  })

  it('조건식 템플릿은 반복 한도가 있어도 조건식 문구 한 줄만 돌려준다', () => {
    const notes = templateSimApproxNotes({ ...full, recursive: true, recursive_max_cycles: 3 }, 'condition')
    expect(notes.length).toBe(1)
    expect(notes[0]).not.toContain('최대 반복 횟수')
  })

  it('반복 한도 줄은 다른 근사와 함께 걸려도 서로를 지우지 않는다', () => {
    const notes = templateSimApproxNotes({
      ...full, recursive: true, recursive_max_cycles: 3, split_buy_count: 3, half_sell_pct: 2,
    })
    expect(notes.length).toBe(3)
    expect(notes.some((n) => n.includes('최대 반복 횟수 3회'))).toBe(true)
    expect(notes.some((n) => n.includes('분할매수 3회'))).toBe(true)
    expect(notes.some((n) => n.includes('절반매도'))).toBe(true)
  })

  // ── 조건식 템플릿 — 미리보기가 청산 규칙을 '지어낸다' 는 사실을 밝힌다 ──────
  it('조건식 템플릿은 미리보기가 가정한 익절·손절을 숫자까지 말한다', () => {
    // 전에는 payload 가 null 이라 상자가 아예 안 떴다 — 고객은 +5%/-3% 로 판 결과를
    // '이 조건식의 성과' 로 읽었다.
    const notes = templateSimApproxNotes(null, 'condition')
    expect(notes.length).toBe(1)
    expect(notes[0]).toContain(`+${CONDITION_SIM_EXIT.takeProfitPct}%`)
    expect(notes[0]).toContain(`-${CONDITION_SIM_EXIT.stopLossPct}%`)
    expect(notes[0]).toContain('검색기')
    expect(notes[0]).toContain('기간종료')
  })

  it('조건식 문구의 숫자는 요청에 실어 보내는 값과 같은 곳에서 나온다', () => {
    // 문구와 실제로 돌아간 규칙이 갈라지면 §178 위반이다. 한 상수를 두 곳이 쓴다.
    expect(CONDITION_SIM_EXIT).toEqual({ takeProfitPct: 5, stopLossPct: 3 })
  })

  it('전략 템플릿에는 조건식 문구를 붙이지 않는다', () => {
    expect(templateSimApproxNotes(full, 'strategy')).toEqual([])
    expect(templateSimApproxNotes(full)).toEqual([])
  })
})

describe('splitBoldParts — 경고 문구의 굵게 표시를 화면이 그릴 조각으로 나눈다', () => {
  it('별표가 없으면 통짜 한 조각 — 화면은 지금과 똑같이 그린다', () => {
    expect(splitBoldParts('목표선(익절)이 템플릿에 없어 기본값 +2% 로 채워 돌렸습니다.')).toEqual([
      { text: '목표선(익절)이 템플릿에 없어 기본값 +2% 로 채워 돌렸습니다.', bold: false },
    ])
  })

  it('`**...**` 를 굵은 조각으로 떼어내고 별표는 남기지 않는다', () => {
    expect(splitBoldParts('앞 **가운데** 뒤')).toEqual([
      { text: '앞 ', bold: false },
      { text: '가운데', bold: true },
      { text: ' 뒤', bold: false },
    ])
  })

  it('조각을 도로 이으면 별표만 빠진 원래 문구다 — 문구를 바꾸지 않는다', () => {
    // 실제로 화면에 뜨는 조건식 경고. 전에는 별표 네 개가 고객 눈에 그대로 보였다.
    const note = templateSimApproxNotes(null, 'condition')[0]
    expect(note).toContain('**')
    const parts = splitBoldParts(note)
    expect(parts.map((p) => p.text).join('')).toBe(note.replace(/\*\*/g, ''))
    expect(parts.some((p) => p.bold)).toBe(true)
    expect(parts.every((p) => !p.text.includes('**'))).toBe(true)
  })

  it('굵게가 여러 개면 전부 떼어낸다 (조건식 문구는 두 군데다)', () => {
    const parts = splitBoldParts(templateSimApproxNotes(null, 'condition')[0])
    expect(parts.filter((p) => p.bold).length).toBe(2)
    expect(parts.filter((p) => p.bold)[0].text).toBe('살 때를 찾는 검색기')
    expect(parts.filter((p) => p.bold)[1].text).toContain('익절')
  })

  it('짝이 안 맞는 별표는 그대로 둔다 — 없는 강조를 지어내지 않는다', () => {
    expect(splitBoldParts('별표 하나 ** 만 있다')).toEqual([{ text: '별표 하나 ** 만 있다', bold: false }])
  })

  it('빈 문자열도 한 조각을 낸다 — 화면이 undefined 를 그리지 않는다', () => {
    expect(splitBoldParts('')).toEqual([{ text: '', bold: false }])
  })
})

describe('formSimApproxNotes — 등록 폼 미리보기가 폼 설정과 다르게 돈 부분을 밝힌다', () => {
  // 미리보기 엔진이 실제로 받는 것만 켜 둔 설정 — 근사가 하나도 없어야 한다.
  const plain: FormSimSettings = {
    targetPct: 3,
    stopLossPct: 2,
    holdLineMode: '손절선사용',
    holdLinePct: 0,
    holdQtyPct: 100,
    dcaTiers: 3,
    dcaDropPct: 2,
    splitBuyCount: 1,
    splitSellCount: 1,
    buyAtClose: false,
    sellAtClose: false,
    expiresInDays: 0,
    recursive: true,
  }

  it('엔진이 그대로 받는 설정뿐이면 경고가 없다 — 없는 경고를 만들지 않는다', () => {
    expect(formSimApproxNotes(plain)).toEqual([])
  })

  it('목표선·손절선을 비우면 실제로 채워 보내는 값과 같은 숫자를 말한다', () => {
    const notes = formSimApproxNotes({ ...plain, targetPct: 0, stopLossPct: NaN })
    expect(notes[0]).toContain(`+${FORM_SIM_DEFAULT_EXIT.takeProfitPct}%`)
    expect(notes[1]).toContain(`-${FORM_SIM_DEFAULT_EXIT.stopLossPct}%`)
  })

  it('자동보유선은 계산에서 빠지고 목표선 전량청산으로 돌았다고 밝힌다', () => {
    const notes = formSimApproxNotes({ ...plain, holdLineMode: '자동보유선' })
    expect(notes.length).toBe(1)
    expect(notes[0]).toContain('자동보유선')
    expect(notes[0]).toContain('+3%')
    // 자동보유선이면 백엔드가 절반매도를 대체한다 — 보유수량 경고를 겹쳐 내지 않는다
    expect(formSimApproxNotes({ ...plain, holdLineMode: '자동보유선', holdQtyPct: 50 }).length).toBe(1)
  })

  it('목표가보유선은 이제 엔진이 직접 계산한다 — 근사 경고를 내지 않는다', () => {
    // 예전에는 "손절선 -2% 로 잘랐다고 돌렸습니다" 라는 경고가 나갔다.
    // 이제 요청에 hold_line_pct 가 실려 가고 엔진이 그 선으로 끊는다.
    expect(formSimApproxNotes({ ...plain, holdLineMode: '목표가보유선', holdLinePct: 7 })).toEqual([])
    expect(formSimApproxNotes({ ...plain, holdLineMode: '목표가보유선', holdLinePct: 0 })).toEqual([])
  })

  it('보유선이 도는 동안은 손절선이 비어도 기본값을 말하지 않는다 — 안 쓰이는 값이다', () => {
    const withHold = formSimApproxNotes({
      ...plain, stopLossPct: 0, holdLineMode: '목표가보유선', holdLinePct: 7,
    })
    expect(withHold).toEqual([])
    // 보유선이 없으면 종전대로 손절선 기본값을 밝힌다.
    expect(formSimApproxNotes({ ...plain, stopLossPct: 0 })[0])
      .toContain(`-${FORM_SIM_DEFAULT_EXIT.stopLossPct}%`)
  })

  it('보유수량 100 미만(절반익절)은 전량청산으로 돌았다고 밝힌다', () => {
    expect(formSimApproxNotes({ ...plain, holdQtyPct: 50 })[0]).toContain('보유수량 50%')
    expect(formSimApproxNotes({ ...plain, holdQtyPct: 100 })).toEqual([])
  })

  it('회차가 있어도 하락폭 0 이면 물타기가 요청에서 빠진다 — 그 말을 한다', () => {
    expect(formSimApproxNotes({ ...plain, dcaDropPct: 0 })[0]).toContain('3차')
    expect(formSimApproxNotes({ ...plain, dcaTiers: 1, dcaDropPct: 0 })).toEqual([])
  })

  it('분할매수·분할매도·종가매수/매도·만료·반복매매 해제를 각각 밝힌다', () => {
    expect(formSimApproxNotes({ ...plain, splitBuyCount: 3, splitSellCount: 2 })[0]).toContain('분할매수 3회 · 분할매도 2회')
    expect(formSimApproxNotes({ ...plain, buyAtClose: true, sellAtClose: true })[0]).toContain('종가매수 · 종가매도')
    expect(formSimApproxNotes({ ...plain, expiresInDays: 5 })[0]).toContain('만료 5일')
    expect(formSimApproxNotes({ ...plain, recursive: false })[0]).toContain('거래수')
  })

  it('경고 문구의 별표는 화면이 그릴 조각으로 잘린다 — 고객 눈에 ** 가 보이면 안 된다', () => {
    for (const n of formSimApproxNotes({ ...plain, targetPct: 0, holdLineMode: '자동보유선', splitBuyCount: 2, expiresInDays: 5, recursive: false })) {
      expect(splitBoldParts(n).every((p) => !p.text.includes('**'))).toBe(true)
    }
  })
})

describe('templateCutRows — 마켓 상세가 엔진이 끊는 선을 말한다', () => {
  it('보유선이 돌면 손절선 행은 안 쓰인다고 적고, 보유선 행이 끊는 선이라고 적는다', () => {
    const rows = templateCutRows({ stop_loss_pct: 2, hold_line_pct: 5 })
    expect(rows).toEqual([
      { label: '손절선', value: '-2% (보유선이 있어 이 선은 쓰이지 않습니다)' },
      { label: '보유선', value: '-5% (손절선 대신 이 선에서 끊습니다)' },
    ])
  })

  it('보유선을 안 쓴 템플릿(대부분)은 한 글자도 안 바뀐다', () => {
    expect(templateCutRows({ stop_loss_pct: 2 })).toEqual([{ label: '손절선', value: '-2%' }])
    expect(templateCutRows({})).toEqual([])
  })

  it('0·음수로 저장된 보유선은 엔진이 손절선으로 되돌아간다 — 그 말을 한다', () => {
    // 엔진 판정은 `hold_line and hold_line > 0` 이다(`scheduled_strategy_engine.py:542`).
    for (const h of [0, -5]) {
      const rows = templateCutRows({ stop_loss_pct: 2, hold_line_pct: h })
      expect(rows[0]).toEqual({ label: '손절선', value: '-2%' })
      expect(rows[1].value).toContain('엔진이 이 선을 쓰지 않습니다')
    }
  })

  it('저장된 숫자를 손대지 않는다 — 부호만 엔진과 같이 abs 로 찍는다', () => {
    expect(templateCutRows({ stop_loss_pct: -1.5 })[0].value).toBe('-1.5%')
    expect(templateCutRows({ hold_line_pct: 7.5 })[0].value).toBe('-7.5% (손절선 대신 이 선에서 끊습니다)')
  })

  it('손절선이 없는 템플릿에서도 보유선 행은 끊는 선이라고 말한다', () => {
    expect(templateCutRows({ hold_line_pct: 5 })).toEqual([
      { label: '보유선', value: '-5% (손절선 대신 이 선에서 끊습니다)' },
    ])
  })
})

describe('formSaveNormalizeNotes — 등록이 입력칸과 다른 값을 실을 때만 말한다', () => {
  // 환경설정 기본값 그대로 등록하는 고객(목표 5% · 손절 7% · 보유수량 100%).
  const plain: FormSaveSettings = {
    targetPct: '5.0',
    stopLossPct: '7.0',
    holdQtyPct: '100',
    holdLineMode: '목표가보유선',
  }

  it('입력한 그대로 등록되면 한 글자도 안 뜬다 — 없는 경고를 만들지 않는다', () => {
    expect(formSaveNormalizeNotes(plain)).toEqual([])
    expect(formSaveNormalizeNotes({ ...plain, targetPct: 3, stopLossPct: 1.5 })).toEqual([])
  })

  it('목표선이 0·빈칸이면 등록에 실리는 기본값을 그 숫자로 말한다', () => {
    for (const v of ['', '0', 0, '   ']) {
      const notes = formSaveNormalizeNotes({ ...plain, targetPct: v })
      expect(notes.length).toBe(1)
      expect(notes[0]).toContain(`+${FORM_SAVE_DEFAULT_EXIT.takeProfitPct}%`)
    }
  })

  it('목표선이 음수면 부호를 떼고 등록된다는 사실을 말한다', () => {
    const notes = formSaveNormalizeNotes({ ...plain, targetPct: '-3' })
    expect(notes.length).toBe(1)
    expect(notes[0]).toContain('-3%')
    expect(notes[0]).toContain('+3%')
  })

  it('손절선이 0·빈칸이면 등록에 실리는 기본값을 말한다', () => {
    const notes = formSaveNormalizeNotes({ ...plain, stopLossPct: '' })
    expect(notes.length).toBe(1)
    expect(notes[0]).toContain(`-${FORM_SAVE_DEFAULT_EXIT.stopLossPct}%`)
  })

  it('손절선 음수에는 아무 말도 안 붙인다 — 엔진이 -abs() 라 같은 자리에서 끊는다', () => {
    expect(formSaveNormalizeNotes({ ...plain, stopLossPct: '-7' })).toEqual([])
  })

  it('보유수량 100 미만인데 목표선이 0·음수면 절반익절이 등록에서 빠진다고 말한다', () => {
    const empty = formSaveNormalizeNotes({ ...plain, holdQtyPct: '50', targetPct: '' })
    expect(empty.length).toBe(2)
    expect(empty[1]).toContain('보유수량 50%')
    expect(empty[1]).toContain('등록에 실리지 않습니다')

    const neg = formSaveNormalizeNotes({ ...plain, holdQtyPct: '50', targetPct: '-3' })
    expect(neg.length).toBe(2)
    expect(neg[1]).toContain('보유수량 50%')
  })

  it('보유수량 100 미만이라도 목표선이 정상이면 절반익절은 그대로 실린다', () => {
    expect(formSaveNormalizeNotes({ ...plain, holdQtyPct: '50' })).toEqual([])
  })

  it('자동보유선이면 백엔드가 절반매도를 대체한다 — 보유수량 경고를 겹쳐 내지 않는다', () => {
    const notes = formSaveNormalizeNotes({
      ...plain, holdLineMode: '자동보유선', holdQtyPct: '50', targetPct: '',
    })
    expect(notes.length).toBe(1)
    expect(notes[0]).toContain(`+${FORM_SAVE_DEFAULT_EXIT.takeProfitPct}%`)
  })

  // ── 자동보유선 세 칸(2026-10-08) ──
  // `handleSave` 는 셋을 `Math.max(하한, Math.abs(..) || 기본값)` 으로 고쳐 싣는데
  // 폼이 0글자였고, 바로 아래 ⚠ 고지는 원값으로 셈해 **다른 선**을 적고 있었다.
  const autoPlain: FormSaveSettings = {
    ...plain,
    holdLineMode: '자동보유선',
    autoHoldFirstPct: '3',
    autoHoldStepPct: '3',
    autoHoldScalePct: '30',
  }

  it('자동보유선 세 칸을 그대로 넣으면 한 글자도 안 뜬다', () => {
    expect(formSaveNormalizeNotes(autoPlain)).toEqual([])
  })

  it('자동보유선 모드가 아니면 세 칸이 무엇이든 침묵한다 — 안 실리는 값이다', () => {
    expect(formSaveNormalizeNotes({
      ...autoPlain, holdLineMode: '목표가보유선', autoHoldFirstPct: '-5', autoHoldScalePct: '400',
    })).toEqual([])
  })

  it('★안 넘긴 칸은 침묵한다★ undefined 는 「고객이 비웠다」 가 아니다', () => {
    expect(formSaveNormalizeNotes({ ...plain, holdLineMode: '자동보유선' })).toEqual([])
  })

  it('첫 목표가가 음수면 부호를 떼고 실린다는 사실을 말한다 — 고지와 같은 수다', () => {
    const notes = formSaveNormalizeNotes({ ...autoPlain, autoHoldFirstPct: '-5' })
    expect(notes.length).toBe(1)
    expect(notes[0]).toContain('첫 목표가')
    expect(notes[0]).toContain('-5%')
    expect(notes[0]).toContain('+5%')
  })

  it('첫 목표가·상향 스텝이 빈칸·0 이면 실리는 기본값을 그 숫자로 말한다', () => {
    for (const v of ['', '0', 0, '   ', '.']) {
      const first = formSaveNormalizeNotes({ ...autoPlain, autoHoldFirstPct: v })
      expect(first.length).toBe(1)
      expect(first[0]).toContain(`+${FORM_AUTO_HOLD_DEFAULTS.firstPct}%`)
      const step = formSaveNormalizeNotes({ ...autoPlain, autoHoldStepPct: v })
      expect(step.length).toBe(1)
      expect(step[0]).toContain('상향 스텝')
      expect(step[0]).toContain(`+${FORM_AUTO_HOLD_DEFAULTS.stepPct}%`)
    }
  })

  it('하한(0.1%) 미만은 0.1 로 올려 실린다고 말한다', () => {
    const notes = formSaveNormalizeNotes({ ...autoPlain, autoHoldStepPct: '0.05' })
    expect(notes.length).toBe(1)
    expect(notes[0]).toContain('0.05%')
    expect(notes[0]).toContain('+0.1%')
  })

  it('매도비중은 하한이 1% 다 — 100 초과는 깎여 실린다고 말한다', () => {
    const over = formSaveNormalizeNotes({ ...autoPlain, autoHoldScalePct: '400' })
    expect(over.length).toBe(1)
    expect(over[0]).toContain('매도비중')
    expect(over[0]).toContain('400%')
    expect(over[0]).toContain(`${FORM_AUTO_HOLD_SCALE_RANGE.maxPct}%`)

    const under = formSaveNormalizeNotes({ ...autoPlain, autoHoldScalePct: '0.5' })
    expect(under.length).toBe(1)
    expect(under[0]).toContain(`${FORM_AUTO_HOLD_SCALE_RANGE.minPct}%`)

    const empty = formSaveNormalizeNotes({ ...autoPlain, autoHoldScalePct: '' })
    expect(empty.length).toBe(1)
    expect(empty[0]).toContain(`${FORM_AUTO_HOLD_DEFAULTS.scalePct}%`)
  })
})

describe('autoHoldSentPct / autoHoldSentScalePct — 등록·고지가 같은 수를 쓴다', () => {
  // ★이 두 함수가 이 조각의 요점이다★ 종전에는 식이 `handleSave` 에만 있어서
  // ⚠ 고지(되밀림 전량청산선)가 **입력칸 원값**으로 갈라졌다.
  it('첫 목표가·상향 스텝 — 부호를 떼고 0·빈칸은 기본값, 하한은 0.1', () => {
    expect(autoHoldSentPct('3', 3)).toBe(3)
    expect(autoHoldSentPct('-5', 3)).toBe(5)
    expect(autoHoldSentPct('', 3)).toBe(3)
    expect(autoHoldSentPct('0', 3)).toBe(3)
    expect(autoHoldSentPct('.', 3)).toBe(3)
    expect(autoHoldSentPct('0.05', 3)).toBe(0.1)
    // 상한은 눌리지 않는다 — 서버가 422 로 거절하고 `formServerRejectNotes` 가 말한다.
    expect(autoHoldSentPct('150', 3)).toBe(150)
  })

  it('매도비중 — 1~100 으로 둘 다 눌려 서버까지 새어 나가지 않는다', () => {
    expect(autoHoldSentScalePct('30')).toBe(30)
    expect(autoHoldSentScalePct('-20')).toBe(20)
    expect(autoHoldSentScalePct('400')).toBe(100)
    expect(autoHoldSentScalePct('0.5')).toBe(1)
    expect(autoHoldSentScalePct('')).toBe(FORM_AUTO_HOLD_DEFAULTS.scalePct)
  })

  it('★고지가 등록과 같은 선을 말한다★ -5 는 본전(0%) 이 아니라 +2% 다', () => {
    // 종전 폼은 `Number(autoFirst)` 를 그대로 넘겼다 — `autoHoldFloorPct` 의
    // `num()` 이 음수를 기본값 3 으로 되밀어 「본전(0%)」 이라 적었는데
    // 등록되는 전략의 선은 `5 - 3 = +2%` 였다.
    const sentIn = {
      enabled: true,
      firstPct: autoHoldSentPct('-5', FORM_AUTO_HOLD_DEFAULTS.firstPct),
      stepPct: autoHoldSentPct('3', FORM_AUTO_HOLD_DEFAULTS.stepPct),
      level: 1,
    }
    expect(autoHoldFloorPct(sentIn)).toBe(2)
    expect(autoHoldFirstFloorNote(sentIn)).toContain('+5%')
    expect(autoHoldFirstFloorNote(sentIn)).toContain('+2%')
    // 원값으로 셈하던 종전 식은 다른 선을 말했다(이 조각이 없앤 거짓말).
    const rawIn = { enabled: true, firstPct: Number('-5'), stepPct: Number('3'), level: 1 }
    expect(autoHoldFloorPct(rawIn)).toBe(0)
  })
})

describe('formHoldSummaryLabel — 요약 줄의 `보유:` 는 실제로 등록되는 것을 적는다', () => {
  // 이 폼의 기본 상태(DEFAULT_ENV_SETTINGS): 보유선 모드 = 목표가보유선, 보유선 칸은 빈칸.
  const base = { holdLineMode: '목표가보유선', holdLinePct: '', stopLossPct: '7.0' }

  it('★기본 폼★ 목표가보유선인데 보유선이 비면 손절선으로 끊는다고 적는다', () => {
    // handleSave 가 hold_line_pct: null 을 싣고 엔진이 stop_loss 로 떨어지는 자리다.
    expect(formHoldSummaryLabel(base)).toBe('손절선 7.0%')
  })

  it('보유선이 0 이어도 등록에 실리지 않는다 — 손절선으로 적는다', () => {
    for (const v of ['0', 0, '  ', null, undefined]) {
      expect(formHoldSummaryLabel({ ...base, holdLinePct: v })).toBe('손절선 7.0%')
    }
  })

  it('보유선을 제대로 넣은 고객의 화면은 한 글자도 안 바뀐다', () => {
    expect(formHoldSummaryLabel({ ...base, holdLinePct: '3' })).toBe('목표가보유 3%')
    expect(formHoldSummaryLabel({ ...base, holdLinePct: '3', holdDone: true })).toBe('목표가보유 3%·완')
  })

  it('보유선이 음수여도 등록에는 실린다 — 입력칸 그대로 적는다', () => {
    // handleSave 는 Math.abs(holdvN) 로 싣고 엔진도 -abs(hold_line) 라 같은 자리에서 끊는다.
    expect(formHoldSummaryLabel({ ...base, holdLinePct: '-3' })).toBe('목표가보유 -3%')
  })

  it('[완]은 보유선이 실제로 돌 때만 붙는다 — 안 걸린 자리에 붙으면 그게 거짓말이다', () => {
    expect(formHoldSummaryLabel({ ...base, holdDone: true })).toBe('손절선 7.0%')
  })

  it('손절선사용·자동보유선 모드는 예전 그대로 손절선을 적는다', () => {
    expect(formHoldSummaryLabel({ ...base, holdLineMode: '손절선사용', holdLinePct: '3' })).toBe('손절선 7.0%')
    expect(formHoldSummaryLabel({ ...base, holdLineMode: '자동보유선', holdLinePct: '3' })).toBe('손절선 7.0%')
  })

  it('손절선 부호는 손대지 않는다 — 엔진이 -abs() 라 목록과 같은 크기로 찍힌다', () => {
    expect(formHoldSummaryLabel({ ...base, stopLossPct: '-7' })).toBe('손절선 -7%')
  })
})

describe('formServerRejectNotes — 서버가 어차피 거절할 값이면 누르기 전에 말한다', () => {
  // 백엔드 실측(2026-08-27 pydantic): hold_line_pct Field(ge=0.1, le=90) ·
  // half_sell_pct Field(ge=0.1, le=100). 그 밖은 422 이고 데스크톱은 영어 JSON 을
  // 그대로 토스트에 붙였다.
  const base = { holdLineMode: '목표가보유선', holdLinePct: '3', targetPct: '2', holdQtyPct: '100' }

  it('★범위 안에 넣은 고객은 한 글자도 안 바뀐다★', () => {
    expect(formServerRejectNotes(base)).toEqual([])
    expect(formServerRejectBlocks(base)).toBe(false)
    // 경계값은 서버가 받는다 — 여기서 막으면 되는 등록을 막는 것이 된다.
    expect(formServerRejectNotes({ ...base, holdLinePct: '90' })).toEqual([])
    expect(formServerRejectNotes({ ...base, holdLinePct: '0.1' })).toEqual([])
    expect(formServerRejectNotes({ ...base, targetPct: '100', holdQtyPct: '75' })).toEqual([])
  })

  it('보유선 90 초과는 서버가 거절한다 — 어느 칸을 몇으로 고칠지 적는다', () => {
    const notes = formServerRejectNotes({ ...base, holdLinePct: '95' })
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('0.1~90%')
    expect(notes[0]).toContain('95%')
    expect(formServerRejectBlocks({ ...base, holdLinePct: '95' })).toBe(true)
  })

  it('보유선 0.1 미만도 서버가 거절한다', () => {
    const notes = formServerRejectNotes({ ...base, holdLinePct: '0.05' })
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('0.05%')
    expect(notes[0]).toContain('이상으로 올리거나')
  })

  it('등록이 Math.abs 로 싣는 것과 같은 값으로 판정한다 — -95 도 걸린다', () => {
    // handleSave: hold_line_pct: useHoldLine ? Math.abs(holdvN) : null
    const notes = formServerRejectNotes({ ...base, holdLinePct: '-95' })
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('95%')
  })

  it('보유선이 안 실리는 경우에는 아무 말도 안 한다 — 422 가 안 난다', () => {
    // 목표가보유선이 아니거나 · 빈칸이거나 · 0 이면 hold_line_pct 는 null 로 실린다.
    expect(formServerRejectNotes({ ...base, holdLineMode: '손절선사용', holdLinePct: '95' })).toEqual([])
    expect(formServerRejectNotes({ ...base, holdLineMode: '자동보유선', holdLinePct: '95' })).toEqual([])
    expect(formServerRejectNotes({ ...base, holdLinePct: '' })).toEqual([])
    expect(formServerRejectNotes({ ...base, holdLinePct: '0' })).toEqual([])
    expect(formServerRejectNotes({ ...base, holdLinePct: 'abc' })).toEqual([])
  })

  it('보유수량 100 미만 + 목표선 100 초과는 절반익절 상한에 걸린다', () => {
    const notes = formServerRejectNotes({ ...base, targetPct: '150', holdQtyPct: '75' })
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('보유수량 75%')
    expect(notes[0]).toContain('150%')
  })

  it('보유수량 100% 면 절반익절이 안 실린다 — 목표선이 커도 침묵한다', () => {
    expect(formServerRejectNotes({ ...base, targetPct: '150', holdQtyPct: '100' })).toEqual([])
  })

  it('목표선이 0.1 미만이면 절반익절이 조용히 빠지는 쪽이라 여기서 말하지 않는다', () => {
    // 그 사실은 formSaveNormalizeNotes 가 이미 말한다 — 두 상자가 같은 말을 하면 흐려진다.
    expect(formServerRejectNotes({ ...base, targetPct: '0.05', holdQtyPct: '75' })).toEqual([])
    expect(formServerRejectNotes({ ...base, targetPct: '', holdQtyPct: '75' })).toEqual([])
  })

  it('두 칸이 동시에 범위를 벗어나면 둘 다 적는다', () => {
    const notes = formServerRejectNotes({ holdLineMode: '목표가보유선', holdLinePct: '95', targetPct: '150', holdQtyPct: '50' })
    expect(notes).toHaveLength(2)
  })

  it('범위 상수는 백엔드 Field 제약 그대로다', () => {
    expect(FORM_SERVER_RANGES.holdLine).toEqual({ minPct: 0.1, maxPct: 90 })
    expect(FORM_SERVER_RANGES.halfSell).toEqual({ minPct: 0.1, maxPct: 100 })
    expect(FORM_SERVER_RANGES.autoHold).toEqual({ minPct: 0.1, maxPct: 100 })
  })

  // ── 자동보유선 두 칸(2026-09-20) ────────────────────────────────────────────
  // 백엔드 `auto_hold_first_pct`·`auto_hold_step_pct` 는 `Field(ge=0.1, le=100)`
  // (`scheduled_strategy.py:123~124`). `handleSave` 는 `Math.max(0.1, ...)` 로 하한만
  // 다듬어서 **상한만** 서버까지 새어 나간다.
  const auto = { holdLineMode: '자동보유선', holdLinePct: '', targetPct: '2', holdQtyPct: '100' }

  it('★자동보유선 기본값으로 등록하는 고객은 한 글자도 안 바뀐다★', () => {
    expect(formServerRejectNotes(auto)).toEqual([])
    expect(formServerRejectNotes({ ...auto, autoHoldFirstPct: '3', autoHoldStepPct: '3' })).toEqual([])
    // 경계값 100 은 서버가 받는다 — 여기서 막으면 되는 등록을 막는 것이 된다.
    expect(formServerRejectNotes({ ...auto, autoHoldFirstPct: '100', autoHoldStepPct: '100' })).toEqual([])
  })

  it('첫 목표가 150 은 서버가 거절한다 — 누르기 전에 그 칸 이름과 실리는 값을 말한다', () => {
    const notes = formServerRejectNotes({ ...auto, autoHoldFirstPct: '150' })
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('첫 목표가')
    expect(notes[0]).toContain('150%')
    expect(notes[0]).toContain('0.1~100%')
    expect(formServerRejectBlocks({ ...auto, autoHoldFirstPct: '150' })).toBe(true)
  })

  it('상향 스텝도 같은 상한이다', () => {
    const notes = formServerRejectNotes({ ...auto, autoHoldStepPct: '101' })
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('상향 스텝')
    expect(notes[0]).toContain('101%')
  })

  it('음수는 등록이 `Math.abs` 로 싣는 크기 그대로 말한다', () => {
    // 화면에 `-150` 이라 적혀 있어도 서버로 가는 값은 `150` 이다 — 그 값을 적는다.
    expect(formServerRejectNotes({ ...auto, autoHoldFirstPct: '-150' })[0]).toContain('150%')
  })

  it('빈칸·0·숫자아님은 기본값 3 이 실려 서버가 받는다 — 침묵한다', () => {
    for (const v of ['', '0', 'abc', '.']) {
      expect(formServerRejectNotes({ ...auto, autoHoldFirstPct: v, autoHoldStepPct: v })).toEqual([])
    }
  })

  it('하한은 `Math.max(0.1, ...)` 가 이미 막는다 — 여기서 말하지 않는다', () => {
    expect(formServerRejectNotes({ ...auto, autoHoldFirstPct: '0.05' })).toEqual([])
  })

  it('★자동보유선 모드가 아니면 이 세 칸은 안 실린다 — 무엇이 적혀 있든 침묵한다★', () => {
    expect(formServerRejectNotes({ ...base, autoHoldFirstPct: '150', autoHoldStepPct: '150' })).toEqual([])
    expect(formServerRejectNotes({ ...base, holdLineMode: '손절선사용', autoHoldFirstPct: '150' })).toEqual([])
  })

  it('두 칸이 동시에 넘치면 둘 다 적는다', () => {
    expect(formServerRejectNotes({ ...auto, autoHoldFirstPct: '150', autoHoldStepPct: '200' })).toHaveLength(2)
  })

  it('기본값 상수는 폼이 싣는 값 그대로다', () => {
    expect(FORM_AUTO_HOLD_DEFAULTS).toEqual({ firstPct: 3, stepPct: 3, scalePct: 30 })
  })

  // ── 분할매수·분할매도 「초」(2026-09-20) ────────────────────────────────────
  // 백엔드 `split_buy_interval_sec`·`split_sell_interval_sec` 는 `Field(ge=0, le=3600)`
  // (`scheduled_strategy.py:133·135`). `handleSave` 는
  // `Math.max(0, Math.round(num(bsec)) || 0)` 라 하한만 다듬어 **상한만** 새어 나간다.
  it('★기본값(30초)으로 등록하는 고객은 한 글자도 안 바뀐다★', () => {
    expect(formServerRejectNotes({ ...base, splitBuyIntervalSec: '30', splitSellIntervalSec: '30' })).toEqual([])
    // 경계값 3600 은 서버가 받는다 — 여기서 막으면 되는 등록을 막는 것이 된다.
    expect(formServerRejectNotes({ ...base, splitBuyIntervalSec: '3600', splitSellIntervalSec: '3600' })).toEqual([])
    expect(formServerRejectNotes({ ...base, splitBuyIntervalSec: '0' })).toEqual([])
  })

  it('분할매수 간격 7200 은 서버가 거절한다 — 누르기 전에 그 칸 이름과 실리는 값을 말한다', () => {
    const notes = formServerRejectNotes({ ...base, splitBuyIntervalSec: '7200' })
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('분할매수 간격')
    expect(notes[0]).toContain('7200초')
    expect(notes[0]).toContain('0~3600초')
    expect(formServerRejectBlocks({ ...base, splitBuyIntervalSec: '7200' })).toBe(true)
  })

  it('분할매도 간격도 같은 상한이다', () => {
    const notes = formServerRejectNotes({ ...base, splitSellIntervalSec: '3601' })
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('분할매도 간격')
    expect(notes[0]).toContain('3601초')
  })

  it('★분할 횟수와 무관하게 실리는 칸이라 토글이 없다 — 두 칸이 동시에 넘치면 둘 다 적는다★', () => {
    expect(formServerRejectNotes({ ...base, splitBuyIntervalSec: '7200', splitSellIntervalSec: '9999' })).toHaveLength(2)
  })

  it('빈칸·숫자아님·음수는 등록이 0 으로 눌러 서버가 받는다 — 침묵한다', () => {
    for (const v of ['', 'abc', '.', '-100']) {
      expect(formServerRejectNotes({ ...base, splitBuyIntervalSec: v, splitSellIntervalSec: v })).toEqual([])
    }
  })

  it('소수는 등록이 `Math.round` 로 싣는 값 그대로 말한다', () => {
    // 3600.4 → 3600 이라 서버가 받는다. 3600.6 → 3601 이라 거절된다.
    expect(formServerRejectNotes({ ...base, splitBuyIntervalSec: '3600.4' })).toEqual([])
    expect(formServerRejectNotes({ ...base, splitBuyIntervalSec: '3600.6' })[0]).toContain('3601초')
  })

  it('분할 간격 범위 상수도 백엔드 Field 제약 그대로다', () => {
    expect(FORM_SERVER_RANGES.splitInterval).toEqual({ minSec: 0, maxSec: 3600 })
  })

  // ── 조각 `ᵈʳᵛ-ˢᵖˡᵇᵘʏᑫᵗʸᶠˡʳ` ㉢(2026-10-09) — 이 폼은 ‹1회 투입금› 앞문이 0개였다 ──
  //    `sizeTypeFor` 가 국내 선물·옵션에 `shares`(계약) 를 주고 `strategyFormSizeValue`
  //    가 ★1 을 미리 채운다★ ⇒ 분할매수를 2회 이상으로 두면 서버가 400 으로 거절한다
  //    (`scheduled_shares_below_one_reason` → `register_scheduled_strategy`).
  const qty = {
    holdLineMode: '손절선사용', holdLinePct: '', targetPct: '3', holdQtyPct: '100',
    sizeType: 'shares', sizeValue: '1', assetClass: 'kr_futures',
  }

  it('★국내 선물 1계약 × 분할매수 3회 — 누르기 전에 말하고 등록을 막는다★', () => {
    const notes = formServerRejectNotes({ ...qty, splitBuyCount: 3 })
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('수량은 분할매수 횟수 이상이어야 합니다(최소 3계약)')
    expect(notes[0]).toContain('한 조각 0.3333계약')
    expect(formServerRejectBlocks({ ...qty, splitBuyCount: 3 })).toBe(true)
  })

  it('★‹수량› 자체가 1 미만이어도 말한다 — 이 폼은 그것도 서버까지 보냈다★', () => {
    const notes = formServerRejectNotes({ ...qty, sizeValue: '0.5' })
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('수량은 1계약 이상이어야 합니다')
  })

  it('★맞는 값에는 침묵한다★ — 분할 1회·2계약·금액 단위·코인 계좌', () => {
    expect(formServerRejectNotes(qty)).toEqual([])
    expect(formServerRejectNotes({ ...qty, splitBuyCount: 1 })).toEqual([])
    expect(formServerRejectNotes({ ...qty, sizeValue: '3', splitBuyCount: 3 })).toEqual([])
    expect(formServerRejectNotes({ ...qty, sizeType: 'krw', sizeValue: '100000', splitBuyCount: 5 })).toEqual([])
    expect(formServerRejectNotes({ ...qty, assetClass: 'coin', splitBuyCount: 5 })).toEqual([])
  })

  it('★빈칸·글자·0 이하는 이 상자가 침묵한다 — `handleSave` 가 제 문장으로 막는다★', () => {
    // 아직 타이핑 중인 칸에 「사이즈 입력」 을 띄우지 않는다.
    for (const v of ['', '   ', '.', 'abc', '0', '-1']) {
      expect(formServerRejectNotes({ ...qty, sizeValue: v, splitBuyCount: 3 })).toEqual([])
    }
    // 칸을 안 보내는 종전 호출부(`ScheduledStrategyPanel` 은 이 함수를 쓰지 않는다)도 그대로다.
    expect(formServerRejectNotes({ holdLineMode: '손절선사용', holdLinePct: '', targetPct: '3', holdQtyPct: '100' })).toEqual([])
  })

})

//: ★등록은 되는데 영영 진입하지 않는 ‹사이즈›★ (2026-10-03 · 조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ)
//:   막는 두 경우는 ★엔진이 수량 0 을 돌려주는 것이 소스로 증명되는★ 것만이다
//:   (`_calc_qty` 의 `if qty > 0` · `_STOCK_LIKE` 의 `int(qty)`).
describe('scheduledEntrySizeError — 수량이 0 이 될 값은 등록 전에 막는다', () => {
  const SIZE_TYPES = ['usdt', 'krw', 'shares', 'percent_balance']

  it('빈칸·공백·글자·0 은 종전 그 한 마디 그대로다', () => {
    for (const t of SIZE_TYPES) {
      for (const raw of ['', '   ', 'abc', '0', '0.0', '-0']) {
        expect(scheduledEntrySizeError(t, raw, 'stock')).toBe('사이즈 입력')
      }
    }
  })

  it('음수는 전 자산군·전 단위에서 막고 ★왜★ 를 말한다 (엔진이 수량 0 을 돌려준다)', () => {
    for (const t of SIZE_TYPES) {
      for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options']) {
        const err = scheduledEntrySizeError(t, '-100000', ac)
        expect(err).toContain('0보다 커야 합니다')
        expect(err).toContain('진입하지 않습니다')
      }
    }
  })

  it('‹수량› 1 미만은 주식류·국내 파생에서 막고 ★그 계좌의 단위 글자★ 로 말한다', () => {
    expect(scheduledEntrySizeError('shares', '0.5', 'stock')).toContain('1주 이상')
    expect(scheduledEntrySizeError('shares', '0.5', 'us_stock')).toContain('1주 이상')
    expect(scheduledEntrySizeError('shares', '0.9', 'kr_futures')).toContain('1계약 이상')
    expect(scheduledEntrySizeError('shares', '0.9', 'kr_options')).toContain('1계약 이상')
  })

  //: 「0주 으로」 는 틀린 말이다 — 받침 없는 「주」·「개」 에는 「로」 가 붙는다.
  //: 서버 짝(`scheduled_strategy._shares_floor_note`)·폰 짝도 같은 셈으로 고른다.
  it('조사를 받침으로 고른다 — 「0주로」·「0계약으로」', () => {
    expect(scheduledEntrySizeError('shares', '0.5', 'stock')).toContain('0주로 내려가')
    expect(scheduledEntrySizeError('shares', '0.9', 'kr_futures')).toContain('0계약으로 내려가')
    expect(scheduledEntrySizeError('shares', '0.5', 'stock')).not.toContain('0주 으로')
  })

  it('소수 수량이 그대로 나가는 코인·글로벌은 ‹수량› 1 미만을 막지 않는다', () => {
    for (const ac of ['crypto', 'spot', 'futures']) {
      expect(scheduledEntrySizeError('shares', '0.01', ac)).toBeNull()
    }
  })

  //: ★이 시험이 보는 것은 ⟪정수 내림⟫ 하나다★ (2026-10-15 · 조각 `ᵈʳᵛ-ᵐⁿᵒʳᵈᵉⁿᵗ`)
  //: 금액·잔고 % 는 엔진이 `int()` 로 내리지 않으므로 ⟪1 미만⟫ 이라는 사유로는
  //: 막히지 않는다 — 그 사실은 그대로다. 다만 ⟪코인 0.5원⟫ 은 그 뒤에 선
  //: ★거래소 최소 주문금액★ 문(`scheduledEntryMinOrderError`)이 잡는다. 두 사유를
  //: 한 줄로 뭉쳐 세면 한쪽이 사라져도 이 시험이 초록이라 ★사유로 가려 센다★.
  it('금액·잔고 % 는 ⟪1 미만⟫ 이라는 사유로는 막지 않는다 — 엔진이 내리지 않는다', () => {
    for (const t of ['usdt', 'krw', 'percent_balance']) {
      for (const ac of ['stock', 'kr_futures', 'crypto']) {
        expect(String(scheduledEntrySizeError(t, '0.5', ac) ?? '')).not.toContain('미만은 0')
      }
    }
    // 정수 내림이 없는 자산군·단위는 종전처럼 ★통째로 침묵★ 한다.
    expect(scheduledEntrySizeError('usdt', '0.5', 'crypto')).toBeNull()
    expect(scheduledEntrySizeError('krw', '0.5', 'stock')).toBeNull()
    expect(scheduledEntrySizeError('krw', '0.5', 'kr_futures')).toBeNull()
    expect(scheduledEntrySizeError('percent_balance', '0.5', 'crypto')).toBeNull()
    // ★코인 0.5원은 ⟪다른 사유⟫ 로 막힌다★ 거래소가 5,000원 미만을 거절한다.
    expect(scheduledEntrySizeError('krw', '0.5', 'crypto')).toContain('거래소 최소 주문금액')
  })

  it('★상한은 세지 않는다★ 증거금 계좌는 「잔고 %」 100 초과가 실제로 체결된다(§178)', () => {
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options']) {
      expect(scheduledEntrySizeError('percent_balance', '100000', ac)).toBeNull()
      expect(scheduledEntrySizeError('krw', '999999999', ac)).toBeNull()
    }
  })

  it('종전에 통과하던 기본값들은 한 건도 막지 않는다', () => {
    expect(scheduledEntrySizeError('krw', '100000', 'stock')).toBeNull()
    expect(scheduledEntrySizeError('shares', '1', 'kr_futures')).toBeNull()
    expect(scheduledEntrySizeError('shares', '1', 'stock')).toBeNull()
    expect(scheduledEntrySizeError('usdt', '50', 'spot')).toBeNull()
    expect(scheduledEntrySizeError('percent_balance', '20', 'stock')).toBeNull()
  })

  it('자산군을 못 읽은 회에는 ‹수량› 을 막지 않는다 — 지어내지 않는다(§178)', () => {
    expect(scheduledEntrySizeError('shares', '0.5', '')).toBeNull()
    expect(scheduledEntrySizeError('shares', '0.5', null)).toBeNull()
    expect(scheduledEntrySizeError('shares', '0.5', undefined)).toBeNull()
    // 음수는 자산군을 몰라도 막는다 — 단위 글자가 필요 없다.
    expect(scheduledEntrySizeError('shares', '-1', null)).toContain('0보다 커야 합니다')
  })

  // ── 조각 `ᵈʳᵛ-ˢᵖˡᵇᵘʏᑫᵗʸᶠˡʳ`(2026-10-09) — 분할매수가 그 1 미만을 «만든다» ──
  //    근거: `tranche_size = entry_size_value / count`(`engine:3625` · 나머지를 마지막
  //    조각에 몰아주는 줄은 0줄) → `shares` 는 `qty = size_value` 그대로(`:1805`) →
  //    주식류·국내 파생은 `int(qty)`(`:1829`) ⇒ `수량 ÷ 횟수 < 1` 이면 모든 조각이 0.
  //    문장은 서버 짝(`scheduled_shares_below_one_reason`)의 실측 출력 그대로다.
  it('★수량 ÷ 분할매수 횟수 < 1 이면 막는다 — 서버가 400 으로 거절하는 그 값★', () => {
    // 국내 선물 계좌의 기본 상태 그대로다 — 투입금 1계약(미리 채워진 값) × 분할 3회.
    expect(scheduledEntrySizeError('shares', '1', 'kr_futures', 3)).toBe(
      '수량은 분할매수 횟수 이상이어야 합니다(최소 3계약) — 1계약 ÷ 3회 = 한 조각 0.3333계약이고, '
      + '1계약 미만인 조각은 0계약으로 내려가 조건에 닿아도 한 조각도 진입하지 않습니다',
    )
    expect(scheduledEntrySizeError('shares', '3', 'stock', 5)).toBe(
      '수량은 분할매수 횟수 이상이어야 합니다(최소 5주) — 3주 ÷ 5회 = 한 조각 0.6주이고, '
      + '1주 미만인 조각은 0주로 내려가 조건에 닿아도 한 조각도 진입하지 않습니다',
    )
  })

  it('★「횟수 이상」 이 아니라 `v / count < 1` 로 센다 — 엔진이 그 순서로 센다★', () => {
    // `2.5주 ÷ 2회 = 1.25` → `int` → 1 ⇒ 실제로 주문이 나간다. 막으면 되는 등록을 막는다.
    expect(scheduledEntrySizeError('shares', '2.5', 'stock', 2)).toBeNull()
    expect(scheduledEntrySizeError('shares', '3', 'stock', 3)).toBeNull()
    expect(scheduledEntrySizeError('shares', '20', 'kr_futures', 20)).toBeNull()
  })

  it('★분할매수를 켜지 않은 고객은 한 글자도 안 바뀐다★', () => {
    for (const count of [undefined, null, 1, '1', 0, -3, 'abc', NaN]) {
      expect(scheduledEntrySizeError('shares', '1', 'kr_futures', count as never)).toBeNull()
    }
  })

  it('금액 단위·코인·자산군 모르는 회는 분할 횟수를 봐도 침묵한다(§178)', () => {
    // 금액(`krw`·`usdt`)은 ÷현재가 라서 0 이 될지 등록 시점에 모른다 — 형제 문의 몫이다.
    expect(scheduledEntrySizeError('krw', '100000', 'stock', 5)).toBeNull()
    expect(scheduledEntrySizeError('percent_balance', '20', 'stock', 5)).toBeNull()
    // 코인·현물은 엔진에 `int()` 가 없다 — 0.2개도 그대로 나간다.
    expect(scheduledEntrySizeError('shares', '1', 'coin', 5)).toBeNull()
    expect(scheduledEntrySizeError('shares', '1', 'spot', 5)).toBeNull()
    expect(scheduledEntrySizeError('shares', '1', null, 5)).toBeNull()
  })

  it('1 미만은 ★분할 횟수를 보기 전에★ 제 문장으로 막는다 — 두 말을 겹치지 않는다', () => {
    expect(scheduledEntrySizeError('shares', '0.5', 'kr_futures', 3)).toContain('1계약 이상')
    expect(scheduledEntrySizeError('shares', '0.5', 'kr_futures', 3)).not.toContain('분할매수 횟수')
  })
})

// ── 조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊄ — ‹가격이상› × 금액 × 주식류 는 등록 순간 0주가 증명된다 ──
//    근거: 발화 `current_price >= entry_value`(engine:401) · `qty = size/current_price`
//    (:1787) · 주식류 `int(qty)`(:1812) ⇒ 사이즈 < 진입가 이면 qty < 1 이고 0 이다.
describe('scheduledEntryAmountZeroQtyError', () => {
  const STOCK_LIKE = ['stock', 'us_stock', 'kr_futures', 'kr_options']

  it('주식류·국내 파생에서 ‹가격이상› 사이즈가 진입 가격보다 작으면 막는다', () => {
    for (const ac of STOCK_LIKE) {
      const msg = scheduledEntryAmountZeroQtyError('krw', '50000', 'price_above', '70000', ac, 'KRW')
      expect(msg).toContain('사이즈는 진입 가격보다 커야 합니다')
      expect(msg).toContain('진입하지 않습니다')
    }
  })

  it('수량 단위와 조사를 그 계좌의 말로 적는다 — 「0주로」·「0계약으로」·새 낱말 0개', () => {
    expect(scheduledEntryAmountZeroQtyError('krw', '1', 'price_above', '70000', 'stock', 'KRW'))
      .toContain('1주 미만이 되어 0주로 내려가')
    expect(scheduledEntryAmountZeroQtyError('krw', '1', 'price_above', '70000', 'kr_futures', 'KRW'))
      .toContain('1계약 미만이 되어 0계약으로 내려가')
    // 금액 단위 글자는 화면이 칸 옆에 찍고 있는 그 글자를 그대로 쓴다.
    expect(scheduledEntryAmountZeroQtyError('usdt', '10', 'price_above', '250', 'us_stock', 'USD($)'))
      .toContain('250USD($) 이상에서 체결되므로')
    // 숫자는 읽을 수 있게 끊는다(체결·보유 줄과 같은 규약).
    expect(scheduledEntryAmountZeroQtyError('krw', '50000', 'price_above', '1234567', 'stock', 'KRW'))
      .toContain('1,234,567KRW')
  })

  it('사이즈가 진입 가격 이상이면 막지 않는다 — 0 이 증명되지 않는다', () => {
    for (const ac of STOCK_LIKE) {
      expect(scheduledEntryAmountZeroQtyError('krw', '70000', 'price_above', '70000', ac, 'KRW')).toBeNull()
      expect(scheduledEntryAmountZeroQtyError('krw', '100000', 'price_above', '70000', ac, 'KRW')).toBeNull()
    }
  })

  it('‹가격이하› 는 막지 않는다 — 체결가가 진입 가격 이하라 수량이 1 이상이 될 수 있다', () => {
    expect(scheduledEntryAmountZeroQtyError('krw', '50000', 'price_below', '70000', 'stock', 'KRW')).toBeNull()
  })

  it('발화 가격을 등록 시점에 알 수 없는 조건은 막지 않는다(§178)', () => {
    for (const t of ['market', 'rsi_below', 'ma_cross_up', 'ma_cross_down']) {
      expect(scheduledEntryAmountZeroQtyError('krw', '1', t, '70000', 'stock', 'KRW')).toBeNull()
    }
  })

  it('소수 수량이 나가는 계좌는 막지 않는다 — `int()` 가 돌지 않는다', () => {
    for (const ac of ['crypto', 'spot', 'futures', '', null, undefined]) {
      expect(scheduledEntryAmountZeroQtyError('krw', '1', 'price_above', '70000', ac, 'KRW')).toBeNull()
    }
  })

  it('금액 단위가 아닌 사이즈 기준은 막지 않는다 — 수량이 금액/가격이 아니다', () => {
    expect(scheduledEntryAmountZeroQtyError('shares', '1', 'price_above', '70000', 'stock', '수량(주)')).toBeNull()
    expect(scheduledEntryAmountZeroQtyError('percent_balance', '20', 'price_above', '70000', 'stock', '잔고 %')).toBeNull()
  })

  it('빈칸·0·음수·글자는 ★형제 두 문이 말한다★ — 같은 회에 두 마디를 하지 않는다', () => {
    for (const raw of ['', ' ', '0', '-1', 'abc']) {
      expect(scheduledEntryAmountZeroQtyError('krw', raw, 'price_above', '70000', 'stock', 'KRW')).toBeNull()
    }
    for (const price of ['', ' ', '0', '-1', 'abc']) {
      expect(scheduledEntryAmountZeroQtyError('krw', '50000', 'price_above', price, 'stock', 'KRW')).toBeNull()
    }
  })

  it('종전에 통과하던 기본값은 한 건도 막지 않는다 — 폼 기본 「KRW 100000」', () => {
    expect(scheduledEntryAmountZeroQtyError('krw', '100000', 'price_above', '70000', 'stock', 'KRW')).toBeNull()
    expect(scheduledEntryAmountZeroQtyError('usdt', '50', 'price_above', '30', 'us_stock', 'USD($)')).toBeNull()
  })

  //: ── 조각 ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊉ — 분할매수가 그 1 미만을 «만든다» ─────────────────
  //:    엔진은 분할매수 회에 `tranche_size = entry_size_value / count` 로 조각을 짓고
  //:    (`engine:3495`) 그 몫이 `_calc_qty` 로 간다 ⇒ 참 문턱은 `사이즈 ÷ 횟수` 다.
  describe('분할매수 횟수를 받으면 그 ★조각★ 으로 센다', () => {
    it('⟨KRW 200,000 × 가격이상 70,000 × 5회⟩ — 조각마다 0주라 막는다', () => {
      const msg = scheduledEntryAmountZeroQtyError('krw', '200000', 'price_above', '70000', 'stock', 'KRW', 5)
      expect(msg).toContain('분할매수 횟수 × 진입 가격보다 커야 합니다')
      // 고객이 셈을 눈으로 따라갈 수 있어야 한다 — 서버 짝과 같은 꼴이다.
      expect(msg).toContain('200,000KRW ÷ 5회 = 한 조각 40,000KRW')
      expect(msg).toContain('1주 미만이 되어 0주로 내려가')
      expect(msg).toContain('한 조각도 진입하지 않습니다')
    })

    it('몫이 진입 가격 이상이면 막지 않는다 — 0 이 증명되지 않는다', () => {
      // 350,000 ÷ 5 = 70,000 — 체결가가 정확히 70,000 이면 1주가 나간다.
      expect(scheduledEntryAmountZeroQtyError('krw', '350000', 'price_above', '70000', 'stock', 'KRW', 5)).toBeNull()
      expect(scheduledEntryAmountZeroQtyError('krw', '400000', 'price_above', '70000', 'stock', 'KRW', 5)).toBeNull()
    })

    it('국내 파생은 그 계좌의 단위로 되묻는다 — 「0계약으로」', () => {
      expect(scheduledEntryAmountZeroQtyError('krw', '200000', 'price_above', '70000', 'kr_futures', 'KRW', 5))
        .toContain('1계약 미만이 되어 0계약으로 내려가')
    })

    it('★횟수를 안 주거나 1 이하면 종전 문장 그대로다 — 0글자 바뀜★', () => {
      const before = scheduledEntryAmountZeroQtyError('krw', '50000', 'price_above', '70000', 'stock', 'KRW')
      for (const count of [undefined, null, 1, '1', 0, -3, 'abc']) {
        expect(scheduledEntryAmountZeroQtyError('krw', '50000', 'price_above', '70000', 'stock', 'KRW', count as never))
          .toBe(before)
      }
      expect(before).toContain('사이즈는 진입 가격보다 커야 합니다')
      expect(before).not.toContain('분할매수')
    })

    it('분할매수 회에도 막지 않는 쪽은 그대로 막지 않는다(§178)', () => {
      // ‹가격이하› 는 체결가가 진입 가격 이하라 조각 수량이 1 이상이 될 수 있다.
      expect(scheduledEntryAmountZeroQtyError('krw', '200000', 'price_below', '70000', 'stock', 'KRW', 5)).toBeNull()
      // 지표·시장가는 발화 가격을 등록 시점에 알 수 없다.
      expect(scheduledEntryAmountZeroQtyError('krw', '200000', 'rsi_below', '70000', 'stock', 'KRW', 5)).toBeNull()
      // 코인·글로벌은 `int()` 가 없어 조각이 소수 수량으로 나간다.
      for (const ac of ['crypto', 'spot', 'futures']) {
        expect(scheduledEntryAmountZeroQtyError('usdt', '100', 'price_above', '70000', ac, 'USDT', 5)).toBeNull()
      }
      // ‹수량›·‹잔고 %› 는 이 문의 몫이 아니다(서버 짝이 분할 몫을 센다).
      expect(scheduledEntryAmountZeroQtyError('shares', '3', 'price_above', '70000', 'stock', '수량(주)', 5)).toBeNull()
      expect(scheduledEntryAmountZeroQtyError('percent_balance', '20', 'price_above', '70000', 'stock', '잔고 %', 5))
        .toBeNull()
    })

    it('소수 몫도 엔진과 같은 경계로 센다 — `int()` 가 1 을 남기면 통과', () => {
      // 140,001 ÷ 2 = 70,000.5 ≥ 70,000 → 1주가 나간다(막으면 될 주문을 막는다).
      expect(scheduledEntryAmountZeroQtyError('krw', '140001', 'price_above', '70000', 'stock', 'KRW', 2)).toBeNull()
      // 139,999 ÷ 2 = 69,999.5 < 70,000 → 조각마다 0주다.
      expect(scheduledEntryAmountZeroQtyError('krw', '139999', 'price_above', '70000', 'stock', 'KRW', 2))
        .toContain('한 조각도 진입하지 않습니다')
    })
  })
})
