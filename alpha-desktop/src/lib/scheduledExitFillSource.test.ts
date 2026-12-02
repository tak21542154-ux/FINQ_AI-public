/**
 * 「매도는 체결됐고 **가격만** 모른다」 — 청산 미확정 문장이 그 갈래를 가려 적는지
 * (2026-10-15 · 조각 ᵈʳᵛ-ᵉˣᵗᶠˡˢʳᶜ)
 *
 * ★무엇이 거짓이었나★ 종전 한 벌은 `exit_fill_confirmed === false` 하나로
 * 「청산 체결 확인 중」 을 적었다 — 고객은 ⟪아직 안 팔렸다⟫ 로 읽는다. 그런데 엔진에는
 * **이미 팔린 것을 아는 갈래가 둘**(`broker`·`reconcile`) 있고, 그 회의 포지션은
 * 이미 나갔다. 안 팔렸다고 읽은 고객이 증권사 앱에서 한 번 더 팔면 없는 수량을
 * 파는 주문이거나 **반대 포지션이 열린다** — 진입 쪽 `entryFillPriceOnlyPending` 이
 * 고친 그 사고의 청산 방향 짝이다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  EXIT_PNL_UNCONFIRMED_NOTE,
  EXIT_PRICE_ONLY_UNCONFIRMED_NOTE,
  EXIT_FILL_QTY_CONFIRMED_SOURCES,
  exitFillPriceOnlyPending,
  exitPnlUnconfirmedNote,
} from './scheduledExitPending'
import { EXIT_FILL_PRICE_PENDING_NOTE } from './scheduledExitFillPrice'

describe('exitFillPriceOnlyPending — 「팔린 것은 안다」 를 가린다', () => {
  it('확정된 회는 false — 아무것도 미확정이 아니다', () => {
    expect(exitFillPriceOnlyPending(true, 'broker')).toBe(false)
  })

  it('접수만 된 회(`assumed_ack`)는 false — 팔렸는지 자체를 모른다', () => {
    expect(exitFillPriceOnlyPending(false, 'assumed_ack')).toBe(false)
  })

  it('체결 폴링이 수량만 받은 회(`broker`)는 true — 이미 나갔다', () => {
    expect(exitFillPriceOnlyPending(false, 'broker')).toBe(true)
  })

  it('재기동 대사(`reconcile`)도 true — `status==filled` 에서만 되쓴다', () => {
    expect(exitFillPriceOnlyPending(false, 'reconcile')).toBe(true)
  })

  it('잔고 교차확인(`balance`)은 **청산에 0회**라 false', () => {
    //: 엔진의 그 가지는 `BUY` + `boundary=='entry'` 에만 걸린다
    //:   (`scheduled_strategy_engine.py:1477`~`:1480`) — 매도는 그 길로 못 온다.
    expect(exitFillPriceOnlyPending(false, 'balance')).toBe(false)
    expect(EXIT_FILL_QTY_CONFIRMED_SOURCES).not.toContain('balance')
  })

  it('구버전 서버(`undefined`)는 false — 종전 문장을 지킨다(§178)', () => {
    expect(exitFillPriceOnlyPending(false, undefined)).toBe(false)
    expect(exitFillPriceOnlyPending(false, '')).toBe(false)
    expect(exitFillPriceOnlyPending(false, '   ')).toBe(false)
  })

  it('모르는 회(`undefined` 확정칸)는 false', () => {
    expect(exitFillPriceOnlyPending(undefined, 'broker')).toBe(false)
  })

  it('처음 보는 출처는 false — 지어내지 않는다', () => {
    expect(exitFillPriceOnlyPending(false, 'paper')).toBe(false)
    expect(exitFillPriceOnlyPending(false, 'whatever')).toBe(false)
  })
})

describe('exitPnlUnconfirmedNote — 두 갈래가 다른 문장을 받는다', () => {
  it('확정된 회는 아무 말도 안 한다', () => {
    expect(exitPnlUnconfirmedNote(true, 'broker')).toBeNull()
  })

  it('구버전 서버는 아무 말도 안 한다', () => {
    expect(exitPnlUnconfirmedNote(undefined, undefined)).toBeNull()
  })

  it('접수만 된 회는 **종전 문장 그대로** — 한 글자도 안 바뀐다', () => {
    expect(exitPnlUnconfirmedNote(false, 'assumed_ack')).toBe(EXIT_PNL_UNCONFIRMED_NOTE)
    //: 출처를 안 주는 구버전 서버도 같은 문장이어야 한다(종전 동작 보존).
    expect(exitPnlUnconfirmedNote(false)).toBe(EXIT_PNL_UNCONFIRMED_NOTE)
  })

  it('팔린 것은 아는 회는 **가격만** 미확정이라 말한다', () => {
    expect(exitPnlUnconfirmedNote(false, 'broker')).toBe(EXIT_PRICE_ONLY_UNCONFIRMED_NOTE)
    expect(exitPnlUnconfirmedNote(false, 'reconcile')).toBe(EXIT_PRICE_ONLY_UNCONFIRMED_NOTE)
  })

  it('그 문장은 ⟪아직 안 팔렸을 수 있다⟫ 로 읽히는 말을 **안 쓴다**', () => {
    //: 「청산 체결 확인 중」 이 그 말이다 — 그게 이 조각이 고친 거짓이다.
    expect(EXIT_PRICE_ONLY_UNCONFIRMED_NOTE).not.toContain('청산 체결 확인 중')
    expect(EXIT_PRICE_ONLY_UNCONFIRMED_NOTE).toContain('매도는 체결됐습니다')
  })

  it('새 낱말 0개 — 앞토막은 형제 「청산가」 칸의 그 글자다', () => {
    //: `scheduledExitFillPrice.EXIT_FILL_PRICE_PENDING_NOTE` 가 쓰는 그 앞토막.
    expect(EXIT_FILL_PRICE_PENDING_NOTE).toContain('청산 체결가 확인 중')
    expect(EXIT_PRICE_ONLY_UNCONFIRMED_NOTE).toContain('청산 체결가 확인 중')
  })

  it('뒷토막은 종전 문장의 그 글자다 — 실현손익이 바뀐다는 사실은 둘 다 참이다', () => {
    //: `_sync_strategy_fill` 은 `price_known` 일 때만 `realized_pnl` 을 다시 센다 ⇒
    //:   가격만 모르는 회의 실현손익도 여전히 가정 위에 서 있다.
    const tail = '확정되면 이 실현손익이 바뀔 수 있습니다.'
    expect(EXIT_PNL_UNCONFIRMED_NOTE).toContain(tail)
    expect(EXIT_PRICE_ONLY_UNCONFIRMED_NOTE).toContain(tail)
  })
})

describe('이 갈래가 엔진에 **실제로 있다** — 소스를 읽어 센다', () => {
  const engine = readFileSync(
    resolve(__dirname, '../../../alpha-backend/app/engine/scheduled_strategy_engine.py'),
    'utf-8',
  )

  it('`_sync_strategy_fill` 은 청산 쪽에서 **출처만** 남기는 길이 있다', () => {
    //: `price_known` 이 거짓이면 가격·확정칸을 손대지 않고 `exit_fill_source` 만 적는다.
    expect(engine).toContain('price_known = fill_price > 0')
    expect(engine).toContain('s.exit_fill_source = source')
  })

  it('그 함수를 `fill_price` 0 으로 부르는 자리가 있다 — `broker`·`reconcile`', () => {
    expect(engine).toContain('source="broker"')
    expect(engine).toContain('source="reconcile"')
  })

  it('서버가 그 칸을 조회마다 내려준다 — 화면이 짐작하지 않는다', () => {
    const route = readFileSync(
      resolve(__dirname, '../../../alpha-backend/app/api/routes/scheduled_strategy.py'),
      'utf-8',
    )
    expect(route).toContain('"exit_fill_source"')
  })
})
