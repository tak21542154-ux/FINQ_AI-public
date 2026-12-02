import { describe, it, expect } from 'vitest'
import {
  strategySubmitFailNote,
  STRATEGY_SUBMIT_LOGIN_NOTE,
  scheduledSymbolCheckFailNote,
  SCHEDULED_SYMBOL_CHECK_UNKNOWN_HEAD,
  SCHEDULED_SYMBOL_CHECK_ROUTE,
  strategyValidationNote,
} from './strategySubmitFail'
import { apiErrorText, NETWORK_FAIL_TEXT } from './apiErrorText'
import { batchRegisterFailText } from './batchRegisterFailText'

describe('strategySubmitFailNote — 등록·미리보기 실패 문구', () => {
  it('PC 가 던지는 경로+상태+JSON 에서 서버의 한국어 사유만 남긴다', () => {
    // 실제로 화면에 뜨던 문자열이다(`api/backend.ts:248` + 백엔드 400).
    const err = new Error(
      '/api/strategies/scheduled → 400: {"detail":"진입 사이즈는 0보다 커야 합니다."}',
    )
    expect(strategySubmitFailNote(err)).toBe('진입 사이즈는 0보다 커야 합니다.')
  })

  it('경로·상태코드·중괄호를 고객 화면에 남기지 않는다', () => {
    const out = strategySubmitFailNote(
      new Error('/api/strategies/scheduled → 400: {"detail":"법적 사전 동의가 필요합니다 (consent_accepted=true)."}'),
    )
    expect(out).not.toContain('/api/')
    expect(out).not.toContain('{')
    expect(out).not.toContain('400')
  })

  it('폰 클라이언트의 `API Error: 400 — 사유` 는 접두사만 뗀다', () => {
    expect(strategySubmitFailNote(new Error('API Error: 400 — 종가매수와 종가매도는 함께 사용할 수 없습니다. 하나만 선택하세요.')))
      .toBe('종가매수와 종가매도는 함께 사용할 수 없습니다. 하나만 선택하세요.')
  })

  it('401 은 셋 다 같은 로그인 안내로 묶는다', () => {
    expect(strategySubmitFailNote(new Error('/api/strategies/scheduled → 401: {"detail":"Not authenticated"}')))
      .toBe(STRATEGY_SUBMIT_LOGIN_NOTE)
    expect(strategySubmitFailNote(new Error('인증 만료'))).toBe(STRATEGY_SUBMIT_LOGIN_NOTE)
    expect(strategySubmitFailNote(new Error('API Error: 401'))).toBe(STRATEGY_SUBMIT_LOGIN_NOTE)
  })

  it('404 는 서버가 준 사유를 그대로 싣는다 — 조건식 문장으로 바꾸지 않는다(§178)', () => {
    expect(strategySubmitFailNote(new Error('/api/strategies/scheduled → 404: {"detail":"인스턴스를 찾을 수 없습니다."}')))
      .toBe('인스턴스를 찾을 수 없습니다.')
  })

  // ★2026-09-20 이 시험은 «옛 동작» 을 못 박고 있었다★ 원문을 그대로 두면 고객은
  // `→ 422: {"detail":[{…}]}` 를 읽는다 — 어느 칸인지가 JSON 안에 묻힌다.
  // 이제 칸 이름과 서버가 준 규칙을 말한다(아래 `422 — 어느 칸을…` 묶음).
  it('422 의 detail 배열도 고객이 읽을 한 줄로 바꾼다 — 원문 JSON 은 남기지 않는다', () => {
    const raw = '/api/strategies/scheduled → 422: {"detail":[{"loc":["body","symbol"],"msg":"field required"}]}'
    const out = strategySubmitFailNote(new Error(raw))
    expect(out).toBe('「symbol」 칸의 값이 규칙에 맞지 않습니다.')
    expect(out).not.toContain('{')
  })

  it('메시지 없는 객체로 거절돼도 `[object Object]` 를 띄우지 않는다', () => {
    expect(strategySubmitFailNote({ status: 500 })).toBe('요청이 실패했습니다. 잠시 후 다시 시도해 주세요.')
    expect(strategySubmitFailNote(null)).toBe('요청이 실패했습니다. 잠시 후 다시 시도해 주세요.')
  })

  // ★2026-09-20 이 시험은 «옛 동작» 을 못 박고 있었다(조각 `ᵈʳᵛ-m²ᵇ¹ᵃ`)★
  // 「받은 말을 그대로」라는 이름으로 **서버가 준 적 없는 말**을 못박고 있었다.
  // `Failed to fetch` 는 요청이 서버에 닿지도 못했을 때 Chromium 이 던지는 영어다 —
  // 그대로 실으면 「등록 실패: Failed to fetch」가 고객 토스트에 뜬다.
  // 폰은 조각 ⓜ-1ᵇ⁗ 이 같은 자리를 이미 고쳤고, PC 사본만 남아 있었다.
  it('★서버에 닿지도 못한 갈래는 한국어로 바꾼다★ 그 영어는 서버가 준 말이 아니다', () => {
    expect(strategySubmitFailNote(new Error('Failed to fetch'))).toBe(NETWORK_FAIL_TEXT)
    expect(strategySubmitFailNote(new Error('TypeError: Failed to fetch'))).toBe(NETWORK_FAIL_TEXT)
    expect(strategySubmitFailNote(new Error('Load failed'))).toBe(NETWORK_FAIL_TEXT)
    expect(strategySubmitFailNote(new Error('Failed to fetch'))).not.toContain('Failed to fetch')
  })

  it('사유 없이 상태코드만 온 실패는 경로·JSON 을 버리고 코드만 남긴다', () => {
    const note = strategySubmitFailNote(new Error('/api/strategies/scheduled → 500: {}'))
    expect(note).toBe('요청이 실패했습니다. 잠시 후 다시 시도해 주세요. (500)')
    expect(note).not.toContain('/api/')
    expect(note).not.toContain('{')
  })

  it('서버가 준 사유는 여전히 그대로 싣는다 — 지어내지 않는다(§178)', () => {
    expect(strategySubmitFailNote(new Error('종가매수와 종가매도는 함께 사용할 수 없습니다.'))).toBe(
      '종가매수와 종가매도는 함께 사용할 수 없습니다.',
    )
  })

  // ★우리 클라이언트가 지은 한국어는 «사유» 다 — 한 글자도 안 바꾼다(§178)★
  it('절전 기상 타임아웃 문장은 받은 그대로 싣는다', () => {
    const raw = '서버가 응답하지 않습니다(140초 대기). 잠시 후 다시 시도해 주세요.'
    expect(strategySubmitFailNote(new Error(raw))).toBe(raw)
  })
})

describe('scheduledSymbolCheckFailNote — 등록 전 종목 대조가 실패했을 때', () => {
  it('첫 줄에서 통과도 거절도 아니라고 말한다 — 침묵으로 두지 않는다(§178)', () => {
    const out = scheduledSymbolCheckFailNote(new Error('Failed to fetch'))
    expect(out.split('\n')[0]).toBe(SCHEDULED_SYMBOL_CHECK_UNKNOWN_HEAD)
    expect(out).toContain('통과도, 거절도 아닙니다')
  })

  it('사유는 등록 실패와 같은 한 벌을 쓴다 — PC 가 던지는 경로+상태+JSON 을 벗긴다', () => {
    const out = scheduledSymbolCheckFailNote(
      new Error('/api/strategies/scheduled/check-symbol → 400: {"detail":"지원하지 않는 자산군입니다."}'),
    )
    expect(out).toContain('지원하지 않는 자산군입니다.')
    expect(out.split('\n')[1]).toBe('지원하지 않는 자산군입니다.')
    expect(out).not.toContain('{')
  })

  it('세션이 끊긴 갈래는 로그인 안내로 묶는다 — 다시 쳐도 안 풀린다', () => {
    const out = scheduledSymbolCheckFailNote(
      new Error('/api/strategies/scheduled/check-symbol → 401: {"detail":"Not authenticated"}'),
    )
    expect(out).toContain(STRATEGY_SUBMIT_LOGIN_NOTE)
  })

  it('타임아웃 문장은 그대로 싣는다 — 지어내지 않는다', () => {
    const out = scheduledSymbolCheckFailNote(new Error('서버가 20초 안에 응답하지 않았습니다. 네트워크를 확인해 주세요.'))
    expect(out).toContain('서버가 20초 안에 응답하지 않았습니다.')
  })

  it('어느 요청이 막혔는지 마지막 줄에 남긴다 — 문의가 오면 이 한 줄로 갈린다', () => {
    const out = scheduledSymbolCheckFailNote(new Error('Failed to fetch'))
    expect(out.split('\n').at(-1)).toBe(SCHEDULED_SYMBOL_CHECK_ROUTE)
    expect(SCHEDULED_SYMBOL_CHECK_ROUTE).toContain('/api/strategies/scheduled/check-symbol')
  })

  it('메시지 없는 객체로 거절돼도 `[object Object]` 를 띄우지 않는다', () => {
    expect(scheduledSymbolCheckFailNote({ status: 500 })).not.toContain('[object Object]')
  })
})

describe('422 — 어느 칸을 어떻게 고쳐야 하는지 말한다', () => {
  // ★실제 본문이다★ `auto_hold_first_pct` 에 150 을 적으면 FastAPI 가 이것을 돌려준다
  // (`scheduled_strategy.py:123` `Field(ge=0.1, le=100)`).
  const over100 = JSON.stringify({
    detail: [{
      type: 'less_than_equal',
      loc: ['body', 'auto_hold_first_pct'],
      msg: 'Input should be less than or equal to 100',
      input: 150,
      ctx: { le: 100 },
    }],
  })

  it('상한을 넘긴 칸은 이름과 서버가 준 상한을 말한다', () => {
    const out = strategySubmitFailNote(new Error(`/api/strategies/scheduled → 422: ${over100}`))
    expect(out).toBe('「첫 목표가」 칸은 100 이하여야 합니다.')
  })

  it('영어·JSON·경로·상태코드를 고객 화면에 남기지 않는다', () => {
    const out = strategySubmitFailNote(new Error(`/api/strategies/scheduled → 422: ${over100}`))
    expect(out).not.toContain('Input should be')
    expect(out).not.toContain('{')
    expect(out).not.toContain('/api/')
    expect(out).not.toContain('422')
  })

  it('칸을 비워 0 이 간 회는 하한을 말한다 — 폰은 `Number("")` 로 0 을 보낸다', () => {
    const body = JSON.stringify({
      detail: [{
        type: 'greater_than_equal',
        loc: ['body', 'hold_line_pct'],
        msg: 'Input should be greater than or equal to 0.1',
        ctx: { ge: 0.1 },
      }],
    })
    expect(strategySubmitFailNote(new Error(`API Error: 422 — ${body}`)))
      .toBe('「보유선」 칸은 0.1 이상이어야 합니다.')
  })

  // ★조각 ᵈʳᵛ-m²ᵇ★ 환경설정에 저장해 둔 「초 간격」 으로 등록하면 여기까지 온다
  // (조건검색식 등록·이미지 제안·AI 추천 세 화면은 전략 폼을 안 거친다).
  // 여태 이 칸 이름이 표에 없어서 `split_buy_interval_sec` 라는 영어가 그대로 떴다.
  it('분할 간격 칸도 한국어로 말한다 — 환경설정 값으로 등록하는 세 화면이 탄다', () => {
    const body = JSON.stringify({
      detail: [{
        type: 'less_than_equal',
        loc: ['body', 'split_buy_interval_sec'],
        msg: 'Input should be less than or equal to 3600',
        input: 7200,
        ctx: { le: 3600 },
      }],
    })
    const out = strategySubmitFailNote(new Error(`/api/strategies/scheduled → 422: ${body}`))
    expect(out).toBe('「분할매수 간격」 칸은 3600 이하여야 합니다.')
    expect(out).not.toContain('split_buy_interval_sec')
  })

  it('분할매도 간격도 같은 한 벌이다', () => {
    const body = JSON.stringify({
      detail: [{ type: 'less_than_equal', loc: ['body', 'split_sell_interval_sec'], ctx: { le: 3600 } }],
    })
    expect(strategySubmitFailNote(new Error(`API Error: 422 — ${body}`)))
      .toBe('「분할매도 간격」 칸은 3600 이하여야 합니다.')
  })

  it('여러 칸이 걸리면 첫 칸만 말하고 나머지는 개수만 센다', () => {
    const body = JSON.stringify({
      detail: [
        { type: 'less_than_equal', loc: ['body', 'auto_hold_first_pct'], ctx: { le: 100 } },
        { type: 'less_than_equal', loc: ['body', 'auto_hold_step_pct'], ctx: { le: 100 } },
      ],
    })
    expect(strategySubmitFailNote(new Error(`/api/strategies/scheduled → 422: ${body}`)))
      .toBe('「첫 목표가」 칸은 100 이하여야 합니다. (그 밖에 1칸이 더 있습니다.)')
  })

  it('★상한을 지어내지 않는다(§178)★ `ctx` 가 없으면 숫자를 말하지 않는다', () => {
    const body = JSON.stringify({ detail: [{ type: 'less_than_equal', loc: ['body', 'take_profit_pct'] }] })
    const out = strategySubmitFailNote(new Error(`/api/strategies/scheduled → 422: ${body}`))
    expect(out).toBe('「목표선」 칸의 값이 너무 큽니다.')
    expect(out).not.toMatch(/\d/)
  })

  it('표에 없는 칸은 서버가 준 이름 그대로 싣는다 — 번역하지 않는다', () => {
    const body = JSON.stringify({ detail: [{ type: 'missing', loc: ['body', 'entry_size_value'] }] })
    expect(strategySubmitFailNote(new Error(`/api/strategies/scheduled → 422: ${body}`)))
      .toContain('「entry_size_value」 칸이 비어 있습니다')
  })

  it('문자열 `detail` 은 종전 그대로 — 400 갈래가 바뀌지 않는다', () => {
    expect(strategySubmitFailNote(new Error('/api/strategies/scheduled → 400: {"detail":"진입 사이즈는 0보다 커야 합니다."}')))
      .toBe('진입 사이즈는 0보다 커야 합니다.')
  })
})

describe('strategyValidationNote — 422 갈래만 떼어 준다 (조각 ᵈʳᵛ-m²ᵇ¹)', () => {
  // ★실제 본문이다★ PC 환경설정 「초 간격」에 7200 이 저장돼 있으면 이미지 제안
  // 배치가 그 값을 그대로 실어 보내고 FastAPI 가 이것을 돌려준다
  // (`scheduled_strategy.py:133` `Field(ge=0, le=3600)`).
  const over3600 = JSON.stringify({
    detail: [{
      type: 'less_than_equal',
      loc: ['body', 'split_buy_interval_sec'],
      msg: 'Input should be less than or equal to 3600',
      input: 7200,
      ctx: { le: 3600 },
    }],
  })
  const err422 = new Error(`/api/strategies/scheduled → 422: ${over3600}`)

  it('422 는 형제 화면 셋과 «같은 한 줄» 을 돌려준다', () => {
    expect(strategyValidationNote(err422)).toBe('「분할매수 간격」 칸은 3600 이하여야 합니다.')
    expect(strategyValidationNote(err422)).toBe(strategySubmitFailNote(err422))
  })

  it('종목 이름이 안 들어가 N종목이 같은 사유로 접힌다', () => {
    const reasons = ['삼성전자', 'SK하이닉스', '카카오'].map(
      (name) => strategyValidationNote(err422) ?? apiErrorText(err422, `${name} 등록에 실패했습니다`),
    )
    expect(batchRegisterFailText(reasons)).toBe('3개 등록 실패 — 「분할매수 간격」 칸은 3600 이하여야 합니다.')
  })

  it('★422 가 아닌 갈래는 «건드리지 않는다» — null 을 돌려 부르는 쪽 길에 맡긴다★', () => {
    // 문자열 `detail`(400) — `apiErrorText` 가 이미 그 사유를 싣는다.
    expect(strategyValidationNote(
      new Error('/api/strategies/scheduled → 400: {"detail":"진입 사이즈는 0보다 커야 합니다."}'),
    )).toBeNull()
    // 네트워크 — 이쪽이 `null` 이라야 `apiErrorText` 의 한국어 문장이 살아난다.
    expect(strategyValidationNote(new Error('Failed to fetch'))).toBeNull()
    expect(apiErrorText(new Error('Failed to fetch'), '등록에 실패했습니다')).not.toContain('Failed to fetch')
    // 401 · 사유 없는 500 · 빈 오류
    expect(strategyValidationNote(new Error('/api/strategies/scheduled → 401: {"detail":"Not authenticated"}'))).toBeNull()
    expect(strategyValidationNote(new Error('/api/strategies/scheduled → 500: {}'))).toBeNull()
    expect(strategyValidationNote(null)).toBeNull()
    expect(strategyValidationNote({ status: 500 })).toBeNull()
    expect(strategyValidationNote(new Error('{깨진 JSON'))).toBeNull()
  })
})
