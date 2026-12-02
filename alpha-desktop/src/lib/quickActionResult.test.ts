import { describe, it, expect } from 'vitest'
import { manualOrderFailText } from './manualOrderFailText'
import { bulkSellResultParts, quickActionFullText, quickActionResultParts } from './quickActionResult'
import { orderResultParts } from './orderResultWarning'
import { bridgeMarketOrdersAcceptedText, BRIDGE_MARKET_ORDER_WHERE_TEXT } from './bridgeOrderAcceptedText'
import { ORDER_LIST_TAB_LABEL } from './orderListState'

/** 실제 화면에 나오는 문장으로만 검사한다 — 손으로 지어낸 문자열을 쓰지 않는다. */
const buyMerged = manualOrderFailText({ kind: 'buy', result: { ok: false, error: 'debounce timeout' } })
const sellMerged = manualOrderFailText({ kind: 'sell', result: { ok: false, error: 'debounce timeout' } })
const sellTimeout = manualOrderFailText({
  kind: 'sell', result: null, error: new Error('브리지가 응답하지 않았습니다'),
})
const sellRejected = manualOrderFailText({ kind: 'sell', result: { ok: false, result: -300 } })

describe('quickActionResultParts — 동시매입(한 줄)', () => {
  it('직전 동일 주문과 합쳐진 회는 「확인하라」 한 줄을 따로 떼어 낸다', () => {
    const parts = quickActionResultParts(buyMerged)
    expect(parts.warning).toBe('다시 누르기 전에 「미체결」 표와 「체결」 표를 먼저 확인해주세요(이중 주문이 될 수 있습니다)')
    expect(parts.body).toContain('직전 동일 주문과 하나로 합쳐졌는데')
    expect(parts.body).not.toContain('다시 누르기 전에')
  })

  it('갈라도 글자가 사라지지 않는다 — 본문+경고가 원문을 모두 담는다', () => {
    const parts = quickActionResultParts(buyMerged)
    const full = quickActionFullText(parts)
    expect(full).toContain('직전 동일 주문과 하나로 합쳐졌는데')
    expect(full).toContain('이중 주문이 될 수 있습니다')
  })

  it('결과가 분명한 회에는 아무것도 강조하지 않는다(§178)', () => {
    // 키움이 코드 -300 으로 **거절**했다 — 접수됐을 리 없다.
    const parts = quickActionResultParts(sellRejected)
    expect(parts.warning).toBeNull()
    expect(parts.body).toBe(sellRejected)
  })

  it('성공·안내 문장은 종전과 글자 하나 다르지 않다', () => {
    expect(quickActionResultParts('매수 주문 전송됨: 3주 시장가')).toEqual({
      body: '매수 주문 전송됨: 3주 시장가', warning: null,
    })
    expect(quickActionResultParts('종목 선택 필요')).toEqual({ body: '종목 선택 필요', warning: null })
  })

  it('빈 값이면 아무것도 강조하지 않는다', () => {
    expect(quickActionResultParts(null).warning).toBeNull()
    expect(quickActionResultParts(undefined).warning).toBeNull()
  })
})

describe('bulkSellResultParts — 잔고일괄매도(여러 줄)', () => {
  it('실패가 없으면 머리는 종전 그대로고 «어느 표에 서는가» 한 절만 뒤에 붙는다', () => {
    expect(bulkSellResultParts({ okCount: 3, total: 3, failures: [] })).toEqual({
      body: `매도 3/3 완료 — ${bridgeMarketOrdersAcceptedText(3)}`, warning: null,
    })
  })

  it('본문 형식(코드: 사유 / 코드: 사유)은 종전 그대로고 꼬리만 위로 올라간다', () => {
    const parts = bulkSellResultParts({
      okCount: 1, total: 3,
      failures: [
        { code: '005930', text: sellMerged },
        { code: '000660', text: sellRejected },
      ],
    })
    // 머리 뒤 괄호는 «모름»이 섞였을 때만 붙는다 — 아래 describe 가 따로 못박는다.
    expect(parts.body.startsWith('매도 1/3 완료 (실패 1 · 확인필요 1) — 005930: ')).toBe(true)
    expect(parts.body).toContain(' / 000660: ')
    expect(parts.body).toContain(sellRejected)          // 거절 문장은 한 글자도 안 갈린다
    expect(parts.body).not.toContain('다시 누르기 전에') // 모름 갈래의 꼬리만 빠졌다
    expect(parts.warning).toBe('005930: 다시 누르기 전에 「미체결」 표와 「체결」 표를 먼저 확인해주세요(이중 주문이 될 수 있습니다)')
  })

  it('★여러 종목이 같은 갈래면 경고는 한 번만 뜬다★ 붙인 뒤엔 못 가르던 자리다', () => {
    const parts = bulkSellResultParts({
      okCount: 0, total: 2,
      failures: [
        { code: '005930', text: sellMerged },
        { code: '000660', text: sellTimeout },
      ],
    })
    // 같은 꼬리 문장이 둘이었지만 한 줄만 남는다 — 종목코드만 둘 다 앞에 모인다.
    expect(parts.warning).toBe('005930 · 000660: 다시 누르기 전에 「미체결」 표와 「체결」 표를 먼저 확인해주세요(이중 주문이 될 수 있습니다)')
    // 종전에는 `orderResultParts` 가 **첫 줄만** 떼어 뒤 종목의 같은 문장이 본문에 남았다.
    expect(parts.body.match(/다시 누르기 전에/g)).toBeNull()
  })

  it('모름 갈래가 하나도 없으면 아무것도 강조하지 않는다', () => {
    const parts = bulkSellResultParts({
      okCount: 1, total: 2, failures: [{ code: '005930', text: sellRejected }],
    })
    expect(parts.warning).toBeNull()
    // 나간 1건이 있으므로 «어느 표에 서는가» 한 절이 뒤에 붙는다(아래 describe 가 못박는다).
    expect(parts.body).toBe(
      `매도 1/2 완료 — 005930: ${sellRejected} — ${bridgeMarketOrdersAcceptedText(1)}`)
  })
})

describe('bulkSellResultParts — 머리가 «실패»와 «모름»을 갈라 센다', () => {
  it('전부 분명한 실패면 머리는 종전과 글자 하나 다르지 않다(§178)', () => {
    const parts = bulkSellResultParts({
      okCount: 0, total: 2,
      failures: [
        { code: '005930', text: sellRejected },
        { code: '000660', text: sellRejected },
      ],
    })
    // 없는 불확실을 갯수로 지어내지 않는다 — `(실패 2 · 확인필요 0)` 이 아니다.
    expect(parts.body.startsWith('매도 0/2 완료 — ')).toBe(true)
    expect(parts.body).not.toContain('확인필요')
  })

  it('★몇 종목을 확인해야 하는지 머리에서 읽힌다★ 실패와 모름이 섞인 회', () => {
    const parts = bulkSellResultParts({
      okCount: 1, total: 3,
      failures: [
        { code: '005930', text: sellRejected },  // 키움이 -300 으로 거절 — 다시 팔면 된다
        { code: '000660', text: sellTimeout },   // 응답 없음 — 접수됐을 수 있다
      ],
    })
    expect(parts.body.startsWith('매도 1/3 완료 (실패 1 · 확인필요 1) — ')).toBe(true)
  })

  it('실패가 0 이면 그 칸을 쓰지 않는다 — 「실패 0」 이라고 적지 않는다', () => {
    const parts = bulkSellResultParts({
      okCount: 0, total: 2,
      failures: [
        { code: '005930', text: sellMerged },
        { code: '000660', text: sellTimeout },
      ],
    })
    expect(parts.body.startsWith('매도 0/2 완료 (확인필요 2) — ')).toBe(true)
    expect(parts.body).not.toContain('실패 0')
  })

  it('센 갯수는 실패 목록과 어긋나지 않는다 — 실패+확인필요 = 실패한 종목 수', () => {
    const parts = bulkSellResultParts({
      okCount: 2, total: 5,
      failures: [
        { code: '005930', text: sellRejected },
        { code: '000660', text: sellRejected },
        { code: '035720', text: sellMerged },
      ],
    })
    expect(parts.body.startsWith('매도 2/5 완료 (실패 2 · 확인필요 1) — ')).toBe(true)
    // 2 + (2+1) = 5 — 머리의 숫자가 아래 줄 수와 어긋나지 않는다.
    for (const code of ['005930', '000660', '035720']) expect(parts.body).toContain(`${code}: `)
  })

  it('성공만 있고 실패가 없으면 괄호가 아예 없다', () => {
    expect(bulkSellResultParts({ okCount: 3, total: 3, failures: [] }).body)
      .toBe(`매도 3/3 완료 — ${bridgeMarketOrdersAcceptedText(3)}`)
  })
})

describe('bulkSellResultParts — 경고가 «어느 종목»인지 말한다', () => {
  it('★확인해야 할 종목코드가 경고 줄에서 바로 읽힌다★ 실패와 모름이 섞인 회', () => {
    const parts = bulkSellResultParts({
      okCount: 1, total: 3,
      failures: [
        { code: '005930', text: sellRejected },  // 거절 — 확인할 것이 없다
        { code: '000660', text: sellTimeout },   // 모름 — 이 종목의 체결내역을 봐야 한다
      ],
    })
    // 「확인필요 1」의 그 하나가 어느 것인지 사유를 읽지 않고 알 수 있다.
    expect(parts.warning).toBe('000660: 다시 누르기 전에 「미체결」 표와 「체결」 표를 먼저 확인해주세요(이중 주문이 될 수 있습니다)')
    // 분명히 거절된 종목은 경고에 끌려 들어오지 않는다(§178).
    expect(parts.warning).not.toContain('005930')
  })

  it('경고에 적히는 코드 수는 머리의 「확인필요 N」과 어긋나지 않는다', () => {
    const parts = bulkSellResultParts({
      okCount: 0, total: 3,
      failures: [
        { code: '005930', text: sellMerged },
        { code: '000660', text: sellTimeout },
        { code: '035720', text: sellRejected },
      ],
    })
    expect(parts.body.startsWith('매도 0/3 완료 (실패 1 · 확인필요 2) — ')).toBe(true)
    expect(parts.warning?.split(':')[0]).toBe('005930 · 000660')
  })

  it('종목코드는 실패한 순서 그대로다 — 화면 잔고 순서와 어긋나지 않는다', () => {
    const parts = bulkSellResultParts({
      okCount: 0, total: 2,
      failures: [
        { code: '000660', text: sellTimeout },
        { code: '005930', text: sellMerged },
      ],
    })
    expect(parts.warning?.startsWith('000660 · 005930: ')).toBe(true)
  })

  it('갈라도 글자가 사라지지 않는다 — 전문에 코드와 꼬리 문장이 모두 있다', () => {
    const full = quickActionFullText(bulkSellResultParts({
      okCount: 0, total: 1, failures: [{ code: '005930', text: sellTimeout }],
    }))
    expect(full).toContain('005930')
    expect(full).toContain('이중 주문이 될 수 있습니다')
  })

  it('모름이 없으면 경고가 없으므로 코드도 붙지 않는다(§178)', () => {
    expect(bulkSellResultParts({
      okCount: 0, total: 1, failures: [{ code: '005930', text: sellRejected }],
    }).warning).toBeNull()
  })

  it('종목코드를 못 받은 회에는 종전처럼 문장만 그린다', () => {
    // 방어적 갈래 — 코드가 빈 문자열이면 붙일 것이 없다.
    expect(bulkSellResultParts({
      okCount: 0, total: 1, failures: [{ code: '', text: sellTimeout }],
    }).warning).toBe('다시 누르기 전에 「미체결」 표와 「체결」 표를 먼저 확인해주세요(이중 주문이 될 수 있습니다)')
  })
})

describe('bulkSellResultParts — 고객이 아는 이름으로 부른다', () => {
  it('★본문이 코드가 아니라 이름(코드)으로 종목을 부른다★ 잔고 표와 같은 낱말이다', () => {
    const parts = bulkSellResultParts({
      okCount: 0, total: 1,
      failures: [{ code: '005930', name: '삼성전자', text: sellRejected }],
    })
    expect(parts.body).toBe(`매도 0/1 완료 — 삼성전자(005930): ${sellRejected}`)
  })

  it('★경고 줄도 같은 이름으로 부른다★ 두 줄이 같은 종목을 다르게 부르지 않는다', () => {
    const parts = bulkSellResultParts({
      okCount: 1, total: 3,
      failures: [
        { code: '005930', name: '삼성전자', text: sellRejected },  // 거절 — 확인할 것이 없다
        { code: '000660', name: 'SK하이닉스', text: sellTimeout }, // 모름 — 이 종목을 봐야 한다
      ],
    })
    expect(parts.warning).toBe('SK하이닉스(000660): 다시 누르기 전에 「미체결」 표와 「체결」 표를 먼저 확인해주세요(이중 주문이 될 수 있습니다)')
    // 본문도 같은 낱말이라 고객이 두 줄을 견줄 필요가 없다.
    expect(parts.body).toContain('SK하이닉스(000660): ')
    expect(parts.body).toContain('삼성전자(005930): ')
    // 분명히 거절된 종목은 여전히 경고에 끌려 들어오지 않는다(§178).
    expect(parts.warning).not.toContain('삼성전자')
  })

  it('여러 종목이 같은 갈래면 이름도 순서 그대로 모인다', () => {
    const parts = bulkSellResultParts({
      okCount: 0, total: 2,
      failures: [
        { code: '000660', name: 'SK하이닉스', text: sellTimeout },
        { code: '005930', name: '삼성전자', text: sellMerged },
      ],
    })
    expect(parts.warning?.startsWith('SK하이닉스(000660) · 삼성전자(005930): ')).toBe(true)
  })

  it('★이름을 못 받은 회는 종전과 글자 하나 다르지 않다★ 이름을 지어내지 않는다(§178)', () => {
    const parts = bulkSellResultParts({
      okCount: 1, total: 2, failures: [{ code: '005930', text: sellTimeout }],
    })
    expect(parts.body).toContain('005930: ')
    expect(parts.warning).toBe('005930: 다시 누르기 전에 「미체결」 표와 「체결」 표를 먼저 확인해주세요(이중 주문이 될 수 있습니다)')
  })

  it('이름 칸이 비었거나 공백뿐이면 코드만 그린다', () => {
    for (const name of ['', '   ']) {
      const parts = bulkSellResultParts({
        okCount: 0, total: 1, failures: [{ code: '005930', name, text: sellTimeout }],
      })
      expect(parts.body).toContain('005930: ')
      expect(parts.body).not.toContain('(005930)')
    }
  })

  it('브리지가 이름 칸에 코드를 채워 보내도 「005930(005930)」이 되지 않는다', () => {
    const parts = bulkSellResultParts({
      okCount: 0, total: 1, failures: [{ code: '005930', name: '005930', text: sellTimeout }],
    })
    expect(parts.body).toBe(`매도 0/1 완료 (확인필요 1) — 005930: ${orderResultParts(sellTimeout).body}`)
    expect(parts.warning?.startsWith('005930: ')).toBe(true)
  })

  it('코드를 못 받아도 이름이 있으면 이름으로 부른다 — 아무 이름도 없을 때만 종전대로다', () => {
    const named = bulkSellResultParts({
      okCount: 0, total: 1, failures: [{ code: '', name: '삼성전자', text: sellTimeout }],
    })
    expect(named.warning?.startsWith('삼성전자: ')).toBe(true)
    const nothing = bulkSellResultParts({
      okCount: 0, total: 1, failures: [{ code: '', text: sellTimeout }],
    })
    expect(nothing.warning).toBe('다시 누르기 전에 「미체결」 표와 「체결」 표를 먼저 확인해주세요(이중 주문이 될 수 있습니다)')
  })

  it('머리의 「확인필요 N」과 경고에 적힌 종목 수가 어긋나지 않는다', () => {
    const parts = bulkSellResultParts({
      okCount: 0, total: 3,
      failures: [
        { code: '005930', name: '삼성전자', text: sellMerged },
        { code: '000660', name: 'SK하이닉스', text: sellTimeout },
        { code: '035720', name: '카카오', text: sellRejected },
      ],
    })
    expect(parts.body.startsWith('매도 0/3 완료 (실패 1 · 확인필요 2) — ')).toBe(true)
    expect(parts.warning?.split(':')[0].split(' · ').length).toBe(2)
  })

  it('갈라도 글자가 사라지지 않는다 — 전문에 이름·코드·꼬리가 모두 있다', () => {
    const full = quickActionFullText(bulkSellResultParts({
      okCount: 0, total: 1,
      failures: [{ code: '005930', name: '삼성전자', text: sellTimeout }],
    }))
    expect(full).toContain('삼성전자')
    expect(full).toContain('005930')
    expect(full).toContain('이중 주문이 될 수 있습니다')
  })
})

/* ────────────────────────────────────────────────────────────────────────────
 * 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ¹ᵃ³ — [잔고일괄매도] 도 «나간 몫이 어느 표에 서는가» 를 말한다.
 *
 * 앞 회차(`d6277c90f`)가 빠른실행 [동시매입]·전략패널 셋에 이 말을 붙일 때 이 자리만
 * 남겨 두었다 — 여러 건의 성공·실패가 섞여 「한 건도 안 나간 회」가 있기 때문이다.
 * 여기서 가르는 것은 `okCount > 0` 하나이고, 붙는 문장은 그 넷과 **같은 한 벌**이다.
 * ──────────────────────────────────────────────────────────────────────────── */
describe('bulkSellResultParts — 나간 몫이 «어느 표에 서는가»', () => {
  it('★이 조각의 알맹이★ 한 건이라도 나갔으면 「체결」 표를 **먼저** 가리킨다', () => {
    const body = bulkSellResultParts({ okCount: 2, total: 2, failures: [] }).body
    const filled = body.indexOf(`「${ORDER_LIST_TAB_LABEL.filled}」 표에 서고`)
    const pendingFix = body.indexOf('정정·취소합니다')
    expect(filled).toBeGreaterThan(-1)
    expect(pendingFix).toBeGreaterThan(filled)
  })

  it('★한 건도 안 나간 회에는 한 글자도 안 붙는다(§178)★ 종전과 글자 하나 다르지 않다', () => {
    const allFail = bulkSellResultParts({
      okCount: 0, total: 2,
      failures: [{ code: '005930', text: sellRejected }, { code: '000660', text: sellRejected }],
    })
    expect(allFail.body).toBe(`매도 0/2 완료 — 005930: ${sellRejected} / 000660: ${sellRejected}`)
    expect(allFail.body).not.toContain(BRIDGE_MARKET_ORDER_WHERE_TEXT)
    expect(allFail.body).not.toContain('나간 ')
    // 모름(=접수됐을 수도 있는) 갈래만 있는 회도 마찬가지다 — `ok` 로 받은 건이 0 이다.
    const allUnknown = bulkSellResultParts({
      okCount: 0, total: 1, failures: [{ code: '005930', text: sellTimeout }],
    })
    expect(allUnknown.body).not.toContain(BRIDGE_MARKET_ORDER_WHERE_TEXT)
  })

  it('★가리키는 범위를 좁힌다★ 섞인 회에는 «나간 N건» 만 그 표에 선다고 적는다', () => {
    const parts = bulkSellResultParts({
      okCount: 1, total: 3,
      failures: [{ code: '005930', text: sellRejected }, { code: '000660', text: sellTimeout }],
    })
    // 실패한 두 종목이 「체결」 표에 있다고 읽히지 않도록 건수를 앞에 적는다.
    expect(parts.body).toContain('나간 1건:')
    expect(parts.body.indexOf('005930: ')).toBeLessThan(parts.body.indexOf('나간 1건:'))
    // 머리·실패 줄·경고는 한 글자도 안 바뀐다.
    expect(parts.body.startsWith('매도 1/3 완료 (실패 1 · 확인필요 1) — ')).toBe(true)
    expect(parts.warning).toBe('000660: 다시 누르기 전에 「미체결」 표와 「체결」 표를 먼저 확인해주세요(이중 주문이 될 수 있습니다)')
  })

  it('★«체결됐다» 고 단정하지 않는다(§178)★ 안 나간 몫이 남는 갈래를 같이 적는다', () => {
    const body = bulkSellResultParts({ okCount: 3, total: 3, failures: [] }).body
    expect(body).not.toContain('체결됐습니다')
    expect(body).not.toContain('체결 완료')
    expect(body).toContain('안 나간 몫')
    expect(body).toContain(`「${ORDER_LIST_TAB_LABEL.pending}」 표에 남아`)
  })

  it('문구는 앞 회차의 시장가 한 벌 그대로다 — 새 문장을 짓지 않았다', () => {
    expect(bridgeMarketOrdersAcceptedText(2)).toBe(`나간 2건: ${BRIDGE_MARKET_ORDER_WHERE_TEXT}`)
    expect(bulkSellResultParts({ okCount: 2, total: 2, failures: [] }).body)
      .toContain(BRIDGE_MARKET_ORDER_WHERE_TEXT)
  })

  it('갈라도 글자가 사라지지 않는다 — 전문(title)에 그 절이 그대로 담긴다', () => {
    const parts = bulkSellResultParts({
      okCount: 1, total: 2, failures: [{ code: '005930', text: sellTimeout }],
    })
    expect(quickActionFullText(parts)).toContain(BRIDGE_MARKET_ORDER_WHERE_TEXT)
  })
})
