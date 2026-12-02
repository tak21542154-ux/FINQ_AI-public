import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  tradeEventLabel, tradeEventCls, tradeLogReason, tradeLogsEmptyState, TRADE_EVENT_FILTERS, tradeDaysLabel,
  tradeDaysAtMax,
  TRADE_ASSET_FILTERS, tradeAssetParam, tradeAssetFilters, tradeEventFilters,
  appendTradeLogs, tradeLogAccountLine, tradeLogPartialFilledText,
  tradeSourceLabel, tradeSourceLabelOrNull, tradeEventTitle, tradeLogInstanceName,
} from './tradeLogView'

/**
 * ★백엔드가 실제로 적는 이벤트 전부★ (2026-09-13 실측 —
 * `grep -rhoP 'event\s*=\s*"[a-z_]+"' alpha-backend/app/` 의 매매 이벤트 갈래.)
 * 여기에 값을 더하려면 백엔드에 그 값을 적는 자리가 실제로 있어야 한다.
 *
 * ★2026-09-24 — 그 grep 이 셋을 놓쳤다★ `order_engine._trade_log` 는 이벤트를
 * **위치 인자**로 넘겨(`_trade_log(task, "partial_fill" …)`) `event="…"` 패턴에
 * 안 걸렸다. 소스로 다시 세어 더한다 ::
 *   · `partial_fill` — `alpha-backend/app/engine/order_engine.py:553`
 *   · `retry`        — `:272`
 *   · `recover`      — `:684`
 */
const BACKEND_EVENTS = [
  'reject', 'fail', 'submit', 'fill', 'split', 'half_sell', 'exit', 'entry', 'dca', 'cancel',
  'partial_fill', 'retry', 'recover',
  // ★2026-09-25 — 넷째도 리터럴이 아니어서 안 걸렸다★ `_maybe_recurse` 는 상수로 넘긴다
  //   (`scheduled_strategy_engine.py:4626` — `event=CYCLE_EXIT_EVENT`).
  //   값은 `cycle_exit`(`app/models/trade_log.py:42`) · 반복매매가 재무장할 때마다 한 줄.
  'cycle_exit',
]

describe('tradeEventLabel', () => {
  it('백엔드가 적는 이벤트는 하나도 빠짐없이 한국어 이름표가 있다', () => {
    for (const ev of BACKEND_EVENTS) {
      expect(tradeEventLabel(ev), `${ev} 에 이름표가 없다`).not.toBe(ev)
    }
  })

  it('중지 때 취소가 실패한 기록도 한국어로 나온다', () => {
    expect(tradeEventLabel('fail')).toBe('실패')
    expect(tradeEventLabel('cancel')).toBe('취소')
  })

  it('모르는 값은 지어내지 않고 원문을 그대로 적는다 (§178)', () => {
    expect(tradeEventLabel('quantum_leap')).toBe('quantum_leap')
    expect(tradeEventLabel('')).toBe('-')
  })
})

describe('tradeEventCls', () => {
  it('고객이 손해를 볼 수 있는 갈래(거절·실패)는 경고색이다', () => {
    expect(tradeEventCls('reject')).toContain('warn')
    expect(tradeEventCls('fail')).toContain('warn')
  })

  it('체결·진입은 강조색, 그 외는 중립색', () => {
    expect(tradeEventCls('fill')).toContain('alpha-500')
    expect(tradeEventCls('submit')).toContain('navy-800')
  })
})

describe('tradeDaysLabel — 기간 셀렉트가 «지금 무엇으로 보고 있나» 를 스스로 말한다', () => {
  it('고른 값이 글자로 그대로 적힌다', () => {
    // ★칩을 접었어도 정보는 0개 잃지 않는다★ 앞에 「기간」 라벨을 안 세우는 대신
    // 고른 갈래가 이름표 노릇을 해야 한다(이웃 [자산군] 셀렉트와 같은 수).
    expect(tradeDaysLabel(1)).toBe('최근 1일')
    expect(tradeDaysLabel(7)).toBe('최근 7일')
    expect(tradeDaysLabel(30)).toBe('최근 30일')
    expect(tradeDaysLabel(90)).toBe('최근 90일')
  })

  it('라우트가 받는 하한·상한도 말이 된다', () => {
    // `/api/trade-logs` 의 `days: Query(None, ge=1, le=365)` — 표 밖의 값을 지어내지 않는다.
    expect(tradeDaysLabel(365)).toBe('최근 365일')
  })
})

describe('TRADE_EVENT_FILTERS', () => {
  it('첫 갈래가 셀렉트의 이름표다 — 앞에 세우던 「구분」 글자를 뗐다', () => {
    // 라벨 글자를 떼면서 첫 갈래가 스스로를 말해야 한다(이웃 「자산군 전체」와 같은 꼴).
    expect(TRADE_EVENT_FILTERS[0]).toEqual({ value: '', label: '구분 전체' })
  })

  it('백엔드가 적는 이벤트는 전부 셀렉트에서 고를 수 있다', () => {
    const values = TRADE_EVENT_FILTERS.map((f) => f.value)
    for (const ev of BACKEND_EVENTS) {
      expect(values, `${ev} 를 고를 수 없다`).toContain(ev)
    }
  })

  it('필터 이름은 이름표와 어긋나지 않는다', () => {
    for (const f of TRADE_EVENT_FILTERS) {
      if (!f.value) continue
      // DCA 만 표기가 짧다(셀렉트 폭) — 나머지는 표의 뱃지와 같은 글자여야 한다.
      if (f.value === 'dca') continue
      expect(f.label).toBe(tradeEventLabel(f.value))
    }
  })
})

describe('tradeLogReason', () => {
  it('서버가 준 사유를 그대로 보여준다', () => {
    expect(tradeLogReason({ message: '주문가능금액이 부족합니다' })).toBe('주문가능금액이 부족합니다')
  })

  it('사유가 없으면 지어내지 않고 빈 문자열이다 (§178)', () => {
    expect(tradeLogReason({ message: '' })).toBe('')
    expect(tradeLogReason({ message: null })).toBe('')
    expect(tradeLogReason({})).toBe('')
    expect(tradeLogReason({ message: '   ' })).toBe('')
  })
})

describe('tradeLogsEmptyState', () => {
  it('검색어를 쳐서 0건이면 그 검색어를 되읊고 지우라고 말한다', () => {
    const e = tradeLogsEmptyState('삼성전자')
    expect(e.text).toContain('삼성전자')
    expect(e.hint).toContain('삼성전자')
    expect(e.hint).toContain('검색어를 지우거나')
  })

  it('검색어가 없으면 기간·조건 탓으로만 말한다 — 없는 검색어를 지어내지 않는다', () => {
    const e = tradeLogsEmptyState('')
    expect(e.text).toBe('매매 로그가 없습니다')
    expect(e.hint).not.toContain('검색어')
    expect(e.hint).toContain('기간')
  })

  it('공백만 친 것은 검색어가 아니다 — 서버로도 안 나간 글자다', () => {
    expect(tradeLogsEmptyState('   ')).toEqual(tradeLogsEmptyState(''))
  })

  it('★§178★ 두 갈래 다 «서버 조회에 성공» 을 먼저 말한다 — 0건과 조회실패를 섞지 않는다', () => {
    for (const q of ['', '005930']) {
      expect(tradeLogsEmptyState(q).hint).toContain('서버 조회에 성공했고')
    }
  })

  // ── 자산군으로 좁혀 0건인 회(조각 ᵈʳᵛ-ᵗˡˢⁱᵈᵉ²²²) ────────────────────────
  it('자산군을 걸어 0건이면 그 자산군을 한국어 이름으로 되읊는다', () => {
    const e = tradeLogsEmptyState('', 'spot')
    expect(e.text).toContain('코인 현물')
    expect(e.hint).toContain('코인 현물')
    expect(e.hint).toContain('「자산군 전체」로')
  })

  it('국내 선물옵션도 되읊는다 — 타임라인의 다섯이 아니라 일곱이다', () => {
    expect(tradeLogsEmptyState('', 'kr_options').text).toContain('국내 옵션')
  })

  it('검색어와 자산군을 같이 걸면 둘 다 말한다 — 한쪽만 말하면 딴 쪽을 못 찾는다', () => {
    const e = tradeLogsEmptyState('삼성전자', 'stock')
    expect(e.text).toContain('삼성전자')
    expect(e.hint).toContain('삼성전자')
    expect(e.hint).toContain('국내주식')
  })

  it('★§178★ 표 밖의 코드는 이름인 척 되읊지 않는다 (서버로도 안 나간 값이다)', () => {
    const e = tradeLogsEmptyState('', 'bond_kr')
    expect(e.text).toBe('매매 로그가 없습니다')
    expect(e.hint).not.toContain('bond_kr')
  })

  it('자산군이 「전체」면 종전 문장 그대로다', () => {
    expect(tradeLogsEmptyState('', '')).toEqual(tradeLogsEmptyState(''))
    expect(tradeLogsEmptyState('삼성', '')).toEqual(tradeLogsEmptyState('삼성'))
  })

  // ── 가장 긴 기간에 서서 0건인 회(조각 ᵈʳᵛ-ᵗˡᵈᵃʸˢ¹ ⓕ) ──────────────────────
  //  ★못 지킬 말을 시키지 않는다★ 「기간을 넓혀 보세요」는 넓힐 갈래가 남아 있을 때만
  //  지킬 수 있는 안내다. 셀렉트가 `최근 90일` 까지만 주는데 그 자리에서 그 말을 적으면
  //  고객은 없는 손잡이를 찾는다.
  const AT_MAX = { days: 90, maxDays: 90 }
  const MID = { days: 30, maxDays: 90 }

  it('★가장 긴 기간이면 「기간을 넓혀」를 한 번도 안 적는다★ (검색어 · 자산군 · 둘 다 세 갈래 전부)', () => {
    for (const args of [['삼성전자', ''], ['', 'spot'], ['삼성전자', 'spot'], ['', '']] as const) {
      const e = tradeLogsEmptyState(args[0], args[1], AT_MAX)
      expect(e.hint, `${args[0]}/${args[1]}`).not.toContain('기간을 넓혀')
    }
  })

  it('넓힐 갈래가 남아 있으면 종전처럼 「기간을 넓혀」를 적는다 — 지킬 수 있는 말이다', () => {
    expect(tradeLogsEmptyState('삼성전자', '', MID).hint).toContain('기간을 넓혀')
    expect(tradeLogsEmptyState('', 'spot', MID).hint).toContain('기간을 넓혀')
  })

  it('가장 긴 기간이면 그 «사실» 을 셀렉트에 적힌 글자 그대로 적는다 — 왜 못 넓히는지 말한다', () => {
    const e = tradeLogsEmptyState('삼성전자', '', AT_MAX)
    expect(e.hint).toContain(`「${tradeDaysLabel(90)}」`)
    expect(e.hint).toContain('이미 가장 긴')
  })

  it('★그 사실을 두 번 적지 않는다★ 검색어 + 자산군이 같이 걸린 회도 한 번이다', () => {
    const hint = tradeLogsEmptyState('삼성전자', 'spot', AT_MAX).hint
    expect(hint.match(/이미 가장 긴/g)).toHaveLength(1)
  })

  it('가장 긴 기간에서도 «지울 수 있는 것» 은 그대로 시킨다 — 할 일이 0개가 되면 안 된다', () => {
    expect(tradeLogsEmptyState('삼성전자', '', AT_MAX).hint).toContain('검색어를 지워')
    expect(tradeLogsEmptyState('', 'spot', AT_MAX).hint).toContain('「자산군 전체」로 되돌려')
  })

  it('★§178★ 기간을 «안 주면» 종전 문장 그대로다 — 모르는 채 「이미 가장 길다」고 안 적는다', () => {
    expect(tradeLogsEmptyState('삼성전자', 'spot')).toEqual(tradeLogsEmptyState('삼성전자', 'spot', undefined))
    expect(tradeLogsEmptyState('삼성전자', 'spot').hint).toContain('기간을 넓혀')
    expect(tradeLogsEmptyState('삼성전자', 'spot').hint).not.toContain('이미 가장 긴')
  })
})

describe('tradeDaysAtMax — 「기간을 넓혀 보세요」를 적어도 되는 회인가', () => {
  it('가장 긴 갈래에 서 있으면 참이다', () => {
    expect(tradeDaysAtMax({ days: 90, maxDays: 90 })).toBe(true)
  })

  it('넓힐 갈래가 남아 있으면 거짓이다', () => {
    for (const d of [1, 7, 30]) expect(tradeDaysAtMax({ days: d, maxDays: 90 })).toBe(false)
  })

  it('상한 «밖» 의 값이 복원돼 들어와도 참이다 — 그 회에도 넓힐 칩은 없다', () => {
    expect(tradeDaysAtMax({ days: 365, maxDays: 90 })).toBe(true)
  })

  it('★§178★ 모르면 거짓이다 — 상한을 모르는 채 「이미 가장 길다」고 단정하지 않는다', () => {
    expect(tradeDaysAtMax()).toBe(false)
    expect(tradeDaysAtMax({})).toBe(false)
    expect(tradeDaysAtMax({ days: 90 })).toBe(false)
    expect(tradeDaysAtMax({ maxDays: 90 })).toBe(false)
    expect(tradeDaysAtMax({ days: null, maxDays: 90 })).toBe(false)
    expect(tradeDaysAtMax({ days: NaN, maxDays: 90 })).toBe(false)
    expect(tradeDaysAtMax({ days: 90, maxDays: NaN })).toBe(false)
  })
})

describe('TRADE_ASSET_FILTERS / tradeAssetParam — 좁히는 일은 서버가 한다', () => {
  it('갈래는 「전체」 + 코드 일곱이다 (국내 선물옵션 포함)', () => {
    expect(TRADE_ASSET_FILTERS).toHaveLength(8)
    // 첫 갈래가 이 셀렉트의 이름표다(바가 접히지 않게 라벨 글자를 뗐다 — 실측 근거는 lib 주석).
    expect(TRADE_ASSET_FILTERS[0]).toEqual({ value: '', label: '자산군 전체' })
    const codes = TRADE_ASSET_FILTERS.slice(1).map((f) => f.value)
    expect(codes).toEqual(['stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options'])
  })

  it('이름은 PC 자산군 한 벌 그대로다 — 새 어휘를 짓지 않았다', () => {
    const byCode = Object.fromEntries(TRADE_ASSET_FILTERS.map((f) => [f.value, f.label]))
    expect(byCode['spot']).toBe('코인 현물')
    expect(byCode['futures']).toBe('코인 선물')
    expect(byCode['crypto']).toBe('코인 KR')
    expect(byCode['us_stock']).toBe('해외주식')
  })

  it('「전체」는 파라미터를 안 보낸다', () => {
    expect(tradeAssetParam('')).toBeUndefined()
    expect(tradeAssetParam(null)).toBeUndefined()
    expect(tradeAssetParam('all')).toBeUndefined()
  })

  it('★422 로 표를 비우지 않는다★ 표 밖의 값은 보내기 전에 거른다', () => {
    expect(tradeAssetParam('bond_kr')).toBeUndefined()
    expect(tradeAssetParam('universe')).toBeUndefined()
  })

  it('아는 코드는 라우트가 받는 소문자 그대로 보낸다', () => {
    for (const c of ['stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options']) {
      expect(tradeAssetParam(c)).toBe(c)
    }
    expect(tradeAssetParam(' Spot ')).toBe('spot')
  })
})

describe('appendTradeLogs — [더 보기] 가 같은 체결을 두 번 그리지 않는다', () => {
  it('다음 페이지를 덮지 않고 뒤에 잇는다', () => {
    expect(appendTradeLogs([{ id: 9 }, { id: 8 }], [{ id: 7 }, { id: 6 }]))
      .toEqual([{ id: 9 }, { id: 8 }, { id: 7 }, { id: 6 }])
  })

  it('읽는 도중 새 체결이 머리에 붙어 2페이지가 같은 줄을 다시 줘도 한 번만 그린다', () => {
    // 새 줄(id 10)이 끼면 서버 offset 이 한 칸 밀려 이미 본 id 8 이 또 온다.
    expect(appendTradeLogs([{ id: 9 }, { id: 8 }], [{ id: 8 }, { id: 7 }]))
      .toEqual([{ id: 9 }, { id: 8 }, { id: 7 }])
  })

  it('페이지가 통째로 겹치면 한 줄도 안 늘어난다 — 화면은 그걸로 [더 보기] 를 접는다', () => {
    const prev = [{ id: 9 }, { id: 8 }]
    expect(appendTradeLogs(prev, [{ id: 9 }, { id: 8 }])).toEqual(prev)
  })

  it('한쪽이 비어도 다른 쪽을 그대로 돌려준다', () => {
    expect(appendTradeLogs([], [{ id: 3 }])).toEqual([{ id: 3 }])
    expect(appendTradeLogs([{ id: 3 }], [])).toEqual([{ id: 3 }])
  })

  it('손에 든 줄을 고치지 않는다 — 먼저 받은 감사 기록이 이긴다', () => {
    const prev = [{ id: 8, status: 'SUCCESS' }]
    const merged = appendTradeLogs(prev, [{ id: 8, status: 'FAILED' }])
    expect(merged).toEqual([{ id: 8, status: 'SUCCESS' }])
    expect(prev).toEqual([{ id: 8, status: 'SUCCESS' }])  // 입력 배열도 안 건드린다
  })

  it('폰과 같은 규칙이다 — `alpha-mobile/src/lib/tradeLogView.appendTradeLogs` 와 값이 같아야 한다', () => {
    expect(appendTradeLogs([{ id: 2 }, { id: 1 }], [{ id: 1 }]))
      .toEqual([{ id: 2 }, { id: 1 }])
  })
})

describe('tradeLogAccountLine — 그 줄이 어느 계좌 것인지', () => {
  it('증권사 이름은 PC 가 이미 쓰는 한 벌(brokerBrand.brokerLabel)로 적는다', () => {
    expect(tradeLogAccountLine({ broker: 'kiwoom', account_no: '1234**56' }))
      .toBe('키움증권 · 1234**56')
  })

  it('내부 id 를 그대로 내보내지 않는다 — 계좌 배지 hover 와 같은 이름이다', () => {
    expect(tradeLogAccountLine({ broker: 'kis_us', account_no: '' }))
      .toBe('한국투자 해외주식(KIS)')
  })

  it('모르는 id 는 이름을 지어내지 않고 원문을 적는다(§178)', () => {
    expect(tradeLogAccountLine({ broker: 'nope', account_no: '1111**22' }))
      .toBe('nope · 1111**22')
  })

  it('계좌번호만 온 줄도 그대로 적는다', () => {
    expect(tradeLogAccountLine({ broker: '', account_no: '9876**54' })).toBe('9876**54')
  })

  it('서버가 둘 다 안 준 줄은 빈 문자열이다 — 없는 계좌를 대신 말해 주지 않는다', () => {
    expect(tradeLogAccountLine({})).toBe('')
    expect(tradeLogAccountLine({ broker: null, account_no: null })).toBe('')
    expect(tradeLogAccountLine({ broker: '  ', account_no: '  ' })).toBe('')
  })

  it('계좌번호를 다시 가공하지 않는다 — 서버가 마스킹한 값 그대로다', () => {
    expect(tradeLogAccountLine({ broker: 'korea', account_no: '5005**01' }))
      .toContain('5005**01')
  })

  it('폰과 같은 꼴이다 — `alpha-mobile/src/lib/tradeLogView.tradeLogAccountLine` 과 구분자가 같다', () => {
    expect(tradeLogAccountLine({ broker: 'kiwoom', account_no: '1234**56' }))
      .toMatch(/ · /)
  })
})

describe('부분체결 — 돈이 «일부만» 움직인 줄', () => {
  it('구분 칸에 영어 원문이 아니라 「부분체결」이 선다', () => {
    expect(tradeEventLabel('partial_fill')).toBe('부분체결')
  })

  it('체결과 같은 갈래로 강조한다 — 실제로 돈이 움직인 줄이다', () => {
    expect(tradeEventCls('partial_fill')).toBe(tradeEventCls('fill'))
  })

  it('주문 수량과 다르면 체결 수량을 적는다', () => {
    expect(tradeLogPartialFilledText({ qty: 100, filled_qty: 30 })).toBe('체결 30')
    expect(tradeLogPartialFilledText({ qty: 10000, filled_qty: 2500 })).toBe('체결 2,500')
  })

  it('전량 체결이면 아무 말도 하지 않는다 — `수량` 칸이 이미 그 값이다', () => {
    expect(tradeLogPartialFilledText({ qty: 100, filled_qty: 100 })).toBe('')
  })

  it('§178 — 서버가 안 준 값을 0 으로 지어내지 않는다', () => {
    expect(tradeLogPartialFilledText({ qty: 100, filled_qty: null })).toBe('')
    expect(tradeLogPartialFilledText({ qty: 100 })).toBe('')
    expect(tradeLogPartialFilledText({ qty: 100, filled_qty: 0 })).toBe('')
    expect(tradeLogPartialFilledText({ qty: 100, filled_qty: NaN })).toBe('')
  })

  it('주문 수량을 못 받은 회에도 체결 수량은 적는다 — 잰 값은 버리지 않는다', () => {
    expect(tradeLogPartialFilledText({ filled_qty: 30 })).toBe('체결 30')
  })
})

describe('재시도·복구 — 엔진이 적는데 표에 없던 나머지 둘', () => {
  it('영어 원문이 그대로 서지 않는다', () => {
    expect(tradeEventLabel('retry')).toBe('재시도')
    expect(tradeEventLabel('recover')).toBe('복구')
  })

  it('거절·실패로 물들이지 않는다 — 그 회의 결말은 따로 한 줄이 남는다', () => {
    expect(tradeEventCls('retry')).toBe(tradeEventCls('submit'))
    expect(tradeEventCls('recover')).toBe(tradeEventCls('submit'))
  })
})


// ── 반복매매 사이클 청산(`cycle_exit`) ────────────────────────────
//
// ★소스로 재었다(2026-09-25 · 추측 0건)★ `_maybe_recurse` 가 재무장 직후 한 줄을
// 쓴다 — `_trade_log(s, None, event=CYCLE_EXIT_EVENT …)`(`scheduled_strategy_engine.py:4626`),
// `CYCLE_EXIT_EVENT = "cycle_exit"`(`app/models/trade_log.py:42`). 그 줄은
// `GET /api/trade-logs` 가 걸러내지 않고 그대로 내보낸다(`trade_logs.py` — `event`
// 화이트리스트 0건). 즉 반복매매를 켜 둔 고객의 표에 실제로 쌓이는 갈래다.
describe('cycle_exit — 반복매매가 한 사이클을 끝낸 줄', () => {
  it('구분 칸에 영어 원문이 나가지 않는다', () => {
    expect(tradeEventLabel('cycle_exit')).toBe('반복매매 청산')
  })

  it('[구분] 셀렉트에서 그 갈래만 골라 볼 수 있다', () => {
    expect(TRADE_EVENT_FILTERS.map((f) => f.value)).toContain('cycle_exit')
  })

  it('같은 «청산» 을 색으로 갈라 말하지 않는다 — `exit` 과 같은 중립색', () => {
    expect(tradeEventCls('cycle_exit')).toBe(tradeEventCls('exit'))
  })
})

// ── 실행 경로(`source`) — 그 줄을 «누가 냈는가» ─────────────────────────────
//
// ★백엔드가 실제로 적는 경로 전부(2026-09-28 소스 실측 · 추측 0건)★
// `record_trade` 를 부르는 자리는 넷이고, 그 넷이 넘기는 값을 전부 열어 셌다 ::
//   · `order_engine._trade_log`             → `manual`(기본값) · `recover`(`:684`)
//     ★`manual` 이 정말 «고객이 손으로» 인가★ `create_and_enqueue` 를 부르는 곳은
//     수동 주문 라우트 한 곳뿐이다(`app/api/routes/order.py:86`) — 전략 엔진은 이
//     큐를 타지 않고 어댑터를 직접 부른다(`scheduled_strategy_engine.py:2137` 의 주석).
//   · `scheduled_strategy_engine._trade_log` → `scheduled`·`dca`·`half_sell`·`split`·
//     `auto_hold`·`recursive`
//   · `coin_strategy_engine`                 → `coin`(`:385`)
//   · `wild_sniper`                          → `sniper`(`:1197`)
// 여기에 값을 더하려면 백엔드에 그 값을 적는 자리가 실제로 있어야 한다.
const BACKEND_SOURCES = [
  'manual', 'recover',
  'scheduled', 'dca', 'half_sell', 'split', 'auto_hold', 'recursive',
  'coin', 'sniper',
]

describe('tradeSourceLabel — 내가 낸 주문인가, 전략이 낸 주문인가', () => {
  it('백엔드가 적는 경로 열이 전부 한국어로 선다 — 영문 원문이 고객에게 안 나간다', () => {
    for (const s of BACKEND_SOURCES) {
      const label = tradeSourceLabel(s)
      expect(label, s).not.toBe(s)
      expect(label, s).not.toMatch(/[a-z_]/)
    }
  })

  it('«수동»과 «전략»이 서로 다른 말이다 — 이 구별이 이 칸의 존재 이유다', () => {
    expect(tradeSourceLabel('manual')).toBe('수동 주문')
    expect(tradeSourceLabel('scheduled')).toBe('예약매매')
    expect(tradeSourceLabel('manual')).not.toBe(tradeSourceLabel('scheduled'))
  })

  it('열이 서로 겹치는 이름을 쓰지 않는다 — 겹치면 가르는 뜻이 없다', () => {
    const names = BACKEND_SOURCES.map((s) => tradeSourceLabel(s))
    expect(new Set(names).size).toBe(BACKEND_SOURCES.length)
  })

  it('전략의 갈래를 낱낱이 말한다 — 물타기·절반매도·분할·자동보유선·반복매매', () => {
    expect(tradeSourceLabel('dca')).toBe('물타기')
    expect(tradeSourceLabel('half_sell')).toBe('절반매도')
    expect(tradeSourceLabel('split')).toBe('분할')
    expect(tradeSourceLabel('auto_hold')).toBe('자동보유선')
    expect(tradeSourceLabel('recursive')).toBe('반복매매')
    expect(tradeSourceLabel('coin')).toBe('코인 전략')
    expect(tradeSourceLabel('sniper')).toBe('스나이퍼')
    expect(tradeSourceLabel('recover')).toBe('복구')
  })

  it('§178 — 표에 없는 값은 「기타」로 뭉개지 않고 원문을 적는다', () => {
    expect(tradeSourceLabel('other')).toBe('other')
    expect(tradeSourceLabel('some_new_lane')).toBe('some_new_lane')
  })

  it('§178 — 값이 없으면 지어내지 않는다(칸은 `-`, 판정은 `null`)', () => {
    expect(tradeSourceLabelOrNull(null)).toBeNull()
    expect(tradeSourceLabelOrNull(undefined)).toBeNull()
    expect(tradeSourceLabelOrNull('   ')).toBeNull()
    expect(tradeSourceLabel(null)).toBe('-')
    expect(tradeSourceLabel('')).toBe('-')
  })
})

describe('tradeLogInstanceName — 「예약매매」 셋 중 «어느 전략»이 냈는가', () => {
  it('고객이 지은 이름을 「」 로 싸서 돌려준다', () => {
    expect(tradeLogInstanceName({ instance_name: '글로벌 스윙 3차' })).toBe('「글로벌 스윙 3차」')
  })

  it('폰과 «글자까지 같은 꼴»이다 — 한 제품이 기기에 따라 다른 말을 하지 않는다', () => {
    // 폰 `alpha-mobile/src/lib/tradeLogView.tradeLogInstanceName` 과 같은 구현이다.
    expect(tradeLogInstanceName({ instance_name: '나스닥 야간' })).toBe('「나스닥 야간」')
  })

  it('§178 — 이름이 없는 줄(수동 주문·지운 인스턴스)은 낱말을 아예 안 세운다', () => {
    expect(tradeLogInstanceName({ instance_name: null })).toBeNull()
    expect(tradeLogInstanceName({ instance_name: '' })).toBeNull()
    expect(tradeLogInstanceName({})).toBeNull()
  })

  it('§178 — 공백만 온 이름도 이름으로 안 본다(「」 만 서면 이름이 있는 줄처럼 보인다)', () => {
    expect(tradeLogInstanceName({ instance_name: '   ' })).toBeNull()
  })

  it('앞뒤 공백은 다듬는다 — 「」 안이 벌어져 보이지 않게', () => {
    expect(tradeLogInstanceName({ instance_name: ' 스윙 A ' })).toBe('「스윙 A」')
  })
})

describe('tradeEventTitle — 알약 하나에 구분·경로·전략 이름이 함께 뜬다', () => {
  it('경로 뒤에 전략 이름을 잇는다 — 가로 0px 으로 같은 말을 한 번 더 한다', () => {
    expect(tradeEventTitle({ event: 'reject', source: 'scheduled', instance_name: '스윙 A' }))
      .toBe('거절 · 예약매매 「스윙 A」')
  })

  it('경로가 없고 이름만 있는 줄도 «수동»이라 단정하지 않는다(§178)', () => {
    expect(tradeEventTitle({ event: 'reject', source: null, instance_name: '스윙 A' }))
      .toBe('거절 · 「스윙 A」')
  })

  it('이름이 없는 줄은 종전과 한 글자도 다르지 않다', () => {
    expect(tradeEventTitle({ event: 'reject', source: 'dca', instance_name: null }))
      .toBe('거절 · 물타기')
    expect(tradeEventTitle({ event: 'reject', source: 'dca' })).toBe('거절 · 물타기')
    expect(tradeEventTitle({ event: 'reject', source: 'dca', instance_name: '  ' }))
      .toBe('거절 · 물타기')
  })
})

describe('tradeEventTitle — 「거절」 알약을 본 그 자리에서 경로를 읽는다', () => {
  it('구분과 경로를 함께 말한다', () => {
    expect(tradeEventTitle({ event: 'reject', source: 'dca' })).toBe('거절 · 물타기')
  })

  it('경로가 없으면 구분만 말한다 — «수동»이라고 단정하지 않는다(§178)', () => {
    expect(tradeEventTitle({ event: 'reject', source: null })).toBe('거절')
    expect(tradeEventTitle({ event: 'reject', source: '' })).toBe('거절')
  })

  it('경로를 이미 말하는 이벤트도 두 말을 하지 않는다 — 같은 낱말 한 벌을 쓴다', () => {
    // `event="dca"` 인 줄은 `source="dca"` 다(`scheduled_strategy_engine.py:3048`).
    expect(tradeEventTitle({ event: 'dca', source: 'dca' })).toBe('DCA(물타기) · 물타기')
  })
})

describe('tradeAssetFilters — [자산군] 칸에 «내 기록에 있는 것» 만 세운다', () => {
  it('★고치기 전에 있던 결함★ 코인만 돌린 고객에게 일곱을 세우면 여섯이 반드시 0건이다', () => {
    const opts = tradeAssetFilters(['spot'])
    expect(opts.map((o) => o.value)).toEqual(['', 'spot'])
    // 종전(박아 둔 표)은 여덟 칸이었다 — 그 중 여섯이 고를 때마다 0건이었다.
    expect(TRADE_ASSET_FILTERS).toHaveLength(8)
  })

  it('차례는 화면 표가 쥔다 — 서버가 거꾸로 줘도 표 차례로 선다', () => {
    const opts = tradeAssetFilters(['kr_options', 'crypto', 'stock'])
    expect(opts.map((o) => o.value)).toEqual(['', 'stock', 'crypto', 'kr_options'])
  })

  it('이름표는 표 그대로다 — 새 어휘를 짓지 않는다', () => {
    const opts = tradeAssetFilters(['crypto'])
    const table = Object.fromEntries(TRADE_ASSET_FILTERS.map((f) => [f.value, f.label]))
    expect(opts[0]).toEqual({ value: '', label: '자산군 전체' })
    expect(opts[1]).toEqual({ value: 'crypto', label: table['crypto'] })
  })

  it('★«모른다» 를 «없다» 로 읽지 않는다(§178)★ 옛 백엔드(undefined)면 종전 그대로 일곱이다', () => {
    const opts = tradeAssetFilters(undefined)
    expect(opts.map((o) => o.value)).toEqual(TRADE_ASSET_FILTERS.map((f) => f.value))
    expect(opts.map((o) => o.label)).toEqual(TRADE_ASSET_FILTERS.map((f) => f.label))
  })

  it('빈 배열은 「한 건도 없다」다 — undefined 와 갈린다', () => {
    expect(tradeAssetFilters([])).toEqual([{ value: '', label: '자산군 전체' }])
  })

  it('★고른 갈래는 반드시 남긴다★ 종목검색으로 목록에서 빠져도 되돌아갈 칸이 있다', () => {
    // 서버 목록에 `spot` 이 없는 회(검색어로 좁혀 그 종목엔 코인 줄이 0건)인데
    // 셀렉트는 `spot` 으로 좁혀져 있다 — 지우면 [전체] 로 되돌아갈 길이 사라진다.
    const opts = tradeAssetFilters(['stock'], 'spot')
    expect(opts.map((o) => o.value)).toEqual(['', 'stock', 'spot'])
  })

  it('표 밖의 값도 고객의 기록이다 — 뒤에 원문 이름표로 붙인다(§178)', () => {
    const opts = tradeAssetFilters(['stock', 'BOND_KR'])
    expect(opts.map((o) => o.value)).toEqual(['', 'stock', 'BOND_KR'])
    expect(opts[2].label).toBe('BOND_KR')   // 지어내지 않는다
  })

  it('빈 문자열·공백은 갈래로 안 올린다 — 셀렉트에 빈 칸이 서면 안 된다', () => {
    expect(tradeAssetFilters(['', '  ', 'spot']).map((o) => o.value)).toEqual(['', 'spot'])
  })

  it('중복은 한 번만 선다', () => {
    expect(tradeAssetFilters(['spot', 'spot', 'stock']).map((o) => o.value)).toEqual(['', 'stock', 'spot'])
  })

  it('보낼 값은 종전 잣대 그대로다 — 표 밖의 값은 서버로 안 나간다(422 방지)', () => {
    expect(tradeAssetParam('BOND_KR')).toBeUndefined()
    expect(tradeAssetParam('spot')).toBe('spot')
  })
})

describe('tradeEventFilters — [구분] 칸에 «내 기록에 있는 것» 만 세운다', () => {
  it('★고치기 전에 있던 결함★ 수동 주문만 내는 고객에게 열넷을 세우면 열이 반드시 0건이다', () => {
    // 이 계정이 실제로 겪은 것은 넷뿐이다(제출·체결·거절·실패).
    const opts = tradeEventFilters(['submit', 'fill', 'reject', 'fail'])
    expect(opts.map((o) => o.value)).toEqual(['', 'fill', 'submit', 'reject', 'fail'])
    // 종전(박아 둔 표)은 열다섯 칸이었다 — 그 중 열이 고를 때마다 0건이었다.
    expect(TRADE_EVENT_FILTERS).toHaveLength(15)
  })

  it('차례는 화면 표가 쥔다 — 서버가 가나다순으로 줘도 표 차례로 선다', () => {
    // 라우트는 `sorted()` 로만 준다(백엔드에 구분 표가 없다).
    const opts = tradeEventFilters(['cancel', 'entry', 'reject'])
    expect(opts.map((o) => o.value)).toEqual(['', 'entry', 'reject', 'cancel'])
  })

  it('이름표는 표 그대로다 — 새 어휘를 짓지 않는다', () => {
    const opts = tradeEventFilters(['dca'])
    const table = Object.fromEntries(TRADE_EVENT_FILTERS.map((f) => [f.value, f.label]))
    expect(opts[0]).toEqual({ value: '', label: '구분 전체' })
    expect(opts[1]).toEqual({ value: 'dca', label: table['dca'] })
  })

  it('★«모른다» 를 «없다» 로 읽지 않는다(§178)★ 옛 백엔드(undefined)면 종전 그대로 열넷이다', () => {
    const opts = tradeEventFilters(undefined)
    expect(opts.map((o) => o.value)).toEqual(TRADE_EVENT_FILTERS.map((f) => f.value))
    expect(opts.map((o) => o.label)).toEqual(TRADE_EVENT_FILTERS.map((f) => f.label))
  })

  it('빈 배열은 「한 건도 없다」다 — undefined 와 갈린다', () => {
    expect(tradeEventFilters([])).toEqual([{ value: '', label: '구분 전체' }])
  })

  it('★고른 갈래는 반드시 남긴다★ 종목검색으로 목록에서 빠져도 되돌아갈 칸이 있다', () => {
    // 서버 목록에 `reject` 가 없는 회(검색어로 좁혀 그 종목엔 거절 줄이 0건)인데
    // 셀렉트는 `reject` 로 좁혀져 있다 — 지우면 [전체] 로 되돌아갈 길이 사라진다.
    const opts = tradeEventFilters(['fill'], 'reject')
    expect(opts.map((o) => o.value)).toEqual(['', 'fill', 'reject'])
  })

  it('표 밖의 값도 고객의 기록이다 — 뒤에 원문 이름표로 붙인다(§178)', () => {
    // 엔진이 새 구분을 적기 시작한 회. 감추면 그 줄을 모아 볼 길이 0개다.
    const opts = tradeEventFilters(['fill', 'amend'])
    expect(opts.map((o) => o.value)).toEqual(['', 'fill', 'amend'])
    expect(opts[2].label).toBe('amend')   // 지어내지 않는다
  })

  it('빈 문자열·공백은 갈래로 안 올린다 — 셀렉트에 빈 칸이 서면 안 된다', () => {
    expect(tradeEventFilters(['', '  ', 'fill']).map((o) => o.value)).toEqual(['', 'fill'])
  })

  it('중복은 한 번만 선다', () => {
    expect(tradeEventFilters(['fill', 'fill', 'entry']).map((o) => o.value)).toEqual(['', 'entry', 'fill'])
  })

  it('백엔드가 적는 이벤트는 전부 표 안에 있다 — 겪고도 못 고르는 갈래가 없다', () => {
    for (const ev of BACKEND_EVENTS) {
      expect(tradeEventFilters([ev]).map((o) => o.value), `${ev} 가 표 밖이다`).toEqual(['', ev])
    }
  })

  // ── 화면·라우트가 실제로 이 규칙을 쓰는지 소스로 못 박는다 ──────────────
  // ★왜 필요한가★ [기기] 셀렉트는 이 함수를 «가진 채로» 화면이 인자를 손으로 이어
  // 붙여 실제로는 칩이 사라졌다(조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵃᵈᶠ). 함수만 초록이어도 소용없다.
  const panel = readFileSync(
    join(__dirname, '../components/logs/MyLogsPanel.tsx'), 'utf8',
  )

  it('★PC 화면이 이 함수로 칸을 만든다★ 열넷을 박아 세우던 자리가 없어졌다', () => {
    expect(panel, '화면이 tradeEventFilters 를 안 쓴다').toContain('tradeEventFilters(eventTypes, event)')
    expect(panel, '셀렉트가 아직 표를 통째로 돈다').not.toMatch(/TRADE_EVENT_FILTERS\.map/)
  })

  it('★칸을 그릴지는 이웃과 같은 함수가 든다★ 새 판정을 짓지 않았다', () => {
    expect(panel, '[구분] 칸에 accessFilterVisible 이 안 닿았다')
      .toContain('accessFilterVisible(eventOptions, event)')
  })

  it('★서버가 준 값을 «1페이지에서만» 받는다★ [더 보기] 뒤 페이지가 칸을 덮으면 안 된다', () => {
    expect(panel).toContain('setEventTypes(resp.events)')
    // `?? []` 로 뭉개면 옛 백엔드에서 칸이 통째로 사라진다(§178).
    expect(panel, 'undefined 를 빈 배열로 뭉갰다').not.toMatch(/setEventTypes\(resp\.events \?\?/)
  })

  it('★라우트가 `events` 를 실제로 내려준다★ 안 주면 화면은 종전 열넷을 세운다', () => {
    const py = readFileSync(
      join(__dirname, '../../../alpha-backend/app/api/routes/trade_logs.py'), 'utf8',
    )
    expect(py, '라우트 응답에 events 가 없다').toMatch(/"events":\s*events/)
    // ★셀렉트로 좁히기 «전» 기준이다★ `q` 가 아니라 `base` 로 센다 — 좁힌 뒤에 세면
    // 고른 갈래가 목록에서 빠져 [전체] 로 되돌아갈 칸이 사라진다.
    // `q` 가 아니라 `base` 로 세는지 본 것이다(`[\s\S]` 로 줄바꿈까지 넘는다).
    expect(py, 'events 를 좁힌 뒤에 센다').toMatch(
      /events = sorted\([\s\S]{0,40}?base\.with_entities\(TradeLog\.event\)/,
    )
  })
})
