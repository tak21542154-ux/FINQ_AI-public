import { describe, it, expect } from 'vitest'
import { NETWORK_FAIL_TEXT } from './apiErrorText'
import {
  CRYPTO_BALANCE_FAIL_TEXT,
  CRYPTO_BALANCE_LABEL,
  CRYPTO_BALANCE_STALE_AFTER_SEC,
  cryptoBalanceAgeNote,
  cryptoBalanceFailText,
  cryptoBalanceLabel,
  cryptoStatText,
  cryptoStrategyReloadStaleNotice,
  cryptoStrategySection,
  cryptoTickerAgeNote,
  cryptoTickerReloadAdopt,
  cryptoTickerReloadStaleNotice,
  cryptoTickerSection,
  CRYPTO_STRATEGY_RELOAD_STALE_NOTE,
  CRYPTO_TICKER_RELOAD_STALE_NOTE,
  CRYPTO_TICKER_NO_SOURCE_HINT,
  CRYPTO_TICKER_STALE_AFTER_SEC,
  PULL_TO_RETRY,
} from './cryptoHomeSections'
import { AuthExpiredError } from './authExpired'

describe('cryptoTickerSection', () => {
  it('받은 것이 있으면 목록을 그린다', () => {
    expect(cryptoTickerSection('ok', 3, '빗썸')).toEqual({ kind: 'ok' })
  })

  // ★백엔드는 거래소 조회가 실패해도 200 + 빈 리스트를 준다(가짜 시세 금지)★
  //   그러니 '성공 + 0건' 을 「없다」고 적으면 그것이 곧 거짓말이다(§178).
  it('200 인데 0건이면 「없다」가 아니라 「못 받았다」고 말한다(§178)', () => {
    const v = cryptoTickerSection('ok', 0, '빗썸')
    expect(v.kind).toBe('failed')
    expect(v.kind === 'failed' && v.note).toBe('코인 시세를 빗썸 에서 받지 못했습니다.')
    expect(v.kind === 'failed' && v.hint).toBe(CRYPTO_TICKER_NO_SOURCE_HINT)
  })

  it('「없다」는 말은 이 갈래에서 통째로 사라졌다', () => {
    for (const venue of ['빗썸', null] as const) {
      const v = cryptoTickerSection('ok', 0, venue)
      const said = v.kind === 'failed' ? v.note + v.hint : ''
      expect(said).not.toContain('표시할 코인 시세가 없습니다')
    }
  })

  // ★쓰지도 않는 거래소를 탓하지 않는다★ 고른 적이 없는 고객에게는 서버가
  //   기본값(업비트)으로 두는데, 그건 우리가 확인한 것이 아니다.
  it('어느 거래소인지 모르면 거래소를 지목하지 않는다(§178)', () => {
    const v = cryptoTickerSection('ok', 0, null)
    expect(v.kind === 'failed' && v.note).toBe('코인 시세를 받지 못했습니다.')
    expect(v.kind === 'failed' && v.note).not.toContain('업비트')
  })

  it('조회가 실패하면 없다고 하지 않고 못 받았다고 말한다(§178)', () => {
    const v = cryptoTickerSection('failed', 0, '빗썸')
    expect(v.kind).toBe('failed')
    expect(v.kind === 'failed' && v.note).toContain('불러오지 못했습니다')
    expect(v.kind === 'failed' && v.hint).toContain('없는 것이 아니라')
  })
})

describe('cryptoStrategySection', () => {
  it('전략 조회 실패를 「전략이 없다」로 뭉개지 않는다', () => {
    const v = cryptoStrategySection('failed', 0)
    expect(v.kind).toBe('failed')
    // ★이 문구가 핵심이다★ 코인 전략은 실주문에 직결되므로, 조회 실패를
    // '멈췄다'로 읽으면 고객이 멀쩡히 돌아가는 전략을 다시 만든다.
    expect(v.kind === 'failed' && v.hint).toContain('멈춘 것이 아닙니다')
  })

  it('정말로 0건인 고객에게는 종전과 같은 사실만 말한다', () => {
    const v = cryptoStrategySection('ok', 0)
    expect(v).toEqual({ kind: 'empty', note: '등록된 코인 전략이 없습니다.', hint: '' })
  })

  it('1건이라도 있으면 목록을 그린다', () => {
    expect(cryptoStrategySection('ok', 1)).toEqual({ kind: 'ok' })
  })
})

describe('cryptoStatText', () => {
  it('못 받은 값은 0 이 아니라 —', () => {
    // 수정 전 '실행 전략' 타일이 정확히 이 자리에서 0 을 찍었다.
    expect(cryptoStatText('failed', '0')).toBe('—')
    expect(cryptoStatText('failed', '+2.10%')).toBe('—')
  })

  it('받은 값은 그대로 — 정상 화면은 한 글자도 안 바뀐다', () => {
    expect(cryptoStatText('ok', '0')).toBe('0')
    expect(cryptoStatText('ok', '+2.10%')).toBe('+2.10%')
  })
})

// ★조각 ㊳¹³ᵉ★ 세 조회의 `reason` 을 버리지 않는다.
//   버리면 인증이 만료된 고객에게까지 「아래로 당겨 다시 시도」라고 말하게 된다(§178).
describe('실패 사유를 화면까지 가져온다', () => {
  it('시세: 받은 말을 그대로 전하고 라우트를 밝힌다', () => {
    const v = cryptoTickerSection('failed', 0, '빗썸', new Error('인증 만료'))
    expect(v.kind).toBe('failed')
    const hint = v.kind === 'failed' ? v.hint : ''
    expect(hint).toContain('인증 만료')
    expect(hint).toContain('/api/crypto/tickers')
    // 당겨도 안 풀리는 갈래다 — 당기라고 하지 않는다.
    expect(hint).not.toContain('아래로 당겨')
    // 그래도 '시세가 없다'로 읽히면 안 된다는 말은 남는다.
    expect(hint).toContain('없는 것이 아니라')
  })

  it('전략: 사유가 있어도 「멈춘 것이 아니다」는 먼저 말한다', () => {
    const v = cryptoStrategySection('failed', 0, new Error('API Error: 503 — 점검 중입니다'))
    const hint = v.kind === 'failed' ? v.hint : ''
    expect(hint.startsWith('실행 중이던 전략이 멈춘 것이 아닙니다.')).toBe(true)
    expect(hint).toContain('점검 중입니다')
    expect(hint).toContain('/api/crypto/strategies')
  })

  // ── 조각 ㉠⁴ — 서버에 닿지도 못한 실패가 영어로 나가던 것 ──────────
  it('서버에 닿지도 못한 실패는 한국어로 말하고 영어를 남기지 않는다', () => {
    const v = cryptoTickerSection('failed', 0, '빗썸', new Error('Network request failed'))
    const hint = v.kind === 'failed' ? v.hint : ''
    expect(hint).toContain(NETWORK_FAIL_TEXT)
    expect(hint).not.toContain('Network request failed')
  })

  it('사유를 한 마디도 못 얻으면 종전 문구 그대로다(라우트만 덧붙는다)', () => {
    const v = cryptoTickerSection('failed', 0, '빗썸', new Error('API Error: 500'))
    const hint = v.kind === 'failed' ? v.hint : ''
    expect(hint.startsWith('아래로 당겨 다시 시도해 주세요 — 시세가 없는 것이 아니라 받지 못한 것입니다.')).toBe(true)
    expect(hint).toContain('API Error: 500')
    // `quoteFailNote` 의 기본 문구가 이 화면으로 새면 안 된다.
    expect(hint).not.toContain('서버 연결을 확인해 주세요.')
  })

  it('던져진 값이 없으면(모양을 못 알아본 응답) 글자까지 종전과 같다', () => {
    expect(cryptoStrategySection('failed', 0)).toEqual({
      kind: 'failed',
      note: '전략 목록을 불러오지 못했습니다.',
      hint: '아래로 당겨 다시 시도해 주세요 — 실행 중이던 전략이 멈춘 것이 아닙니다.',
    })
    expect(cryptoTickerSection('failed', 0, '빗썸', undefined)).toEqual({
      kind: 'failed',
      note: '코인 시세를 불러오지 못했습니다.',
      hint: '아래로 당겨 다시 시도해 주세요 — 시세가 없는 것이 아니라 받지 못한 것입니다.',
    })
  })

  it('성공한 고객의 화면은 사유가 있어도 한 글자도 안 바뀐다', () => {
    expect(cryptoTickerSection('ok', 3, '빗썸', new Error('인증 만료'))).toEqual({ kind: 'ok' })
    expect(cryptoStrategySection('ok', 0, new Error('인증 만료'))).toEqual({
      kind: 'empty', note: '등록된 코인 전략이 없습니다.', hint: '',
    })
  })
})

describe('cryptoBalanceFailText', () => {
  it('사유가 없으면 종전 한 줄 그대로다', () => {
    expect(cryptoBalanceFailText(undefined)).toBe(CRYPTO_BALANCE_FAIL_TEXT)
  })

  it('사유를 얻으면 그 말을 전하고 당기라고 하지 않는다', () => {
    const t = cryptoBalanceFailText(new Error('서버가 응답하지 않습니다 (110초 대기)'))
    expect(t).toContain('조회 실패')
    expect(t).toContain('110초 대기')
    expect(t).toContain('/api/crypto/balance')
    expect(t).not.toContain('당겨 다시 시도')
  })

  it('서버에 닿지도 못한 실패는 한국어로 말하고 영어를 남기지 않는다', () => {
    const t = cryptoBalanceFailText(new Error('Network request failed'))
    expect(t).toContain(NETWORK_FAIL_TEXT)
    expect(t).not.toContain('Network request failed')
    expect(t).toContain('/api/crypto/balance')
  })

  it('기술 문자열뿐이면 종전 한 줄을 앞세우고 라우트만 붙인다', () => {
    const t = cryptoBalanceFailText(new Error('API Error: 500'))
    expect(t.startsWith(CRYPTO_BALANCE_FAIL_TEXT)).toBe(true)
    expect(t).toContain('/api/crypto/balance')
    expect(t).not.toContain('서버 연결을 확인해 주세요.')
  })
})

describe('cryptoBalanceLabel — 이 숫자가 어느 거래소 계좌 것인지 (BACKLOG ᵃ⁴-①′ᵐ¹ᶜ³ᵃ)', () => {
  it('서버가 읽은 거래소를 그대로 적는다 — 폰이 고른 것이 아니다', () => {
    expect(cryptoBalanceLabel('ok', 'upbit')).toBe('총 평가자산 · 업비트')
    expect(cryptoBalanceLabel('ok', 'bithumb')).toBe('총 평가자산 · 빗썸')
    expect(cryptoBalanceLabel('ok', 'coinone')).toBe('총 평가자산 · 코인원')
  })

  it('★§178★ 예전 서버처럼 안 주면 「업비트」로 메우지 않고 종전 글자 그대로다', () => {
    for (const v of [undefined, null, '', '   ']) {
      expect(cryptoBalanceLabel('ok', v)).toBe(CRYPTO_BALANCE_LABEL)
    }
    expect(cryptoBalanceLabel('ok')).toBe(CRYPTO_BALANCE_LABEL)
  })

  it('★§178★ 못 받은 회차에는 계좌를 적지 않는다 — 읽어 보지도 못했다', () => {
    expect(cryptoBalanceLabel('failed', 'bithumb')).toBe(CRYPTO_BALANCE_LABEL)
  })

  it('모르는 거래소 코드는 이름을 지어내지 않고 코드 그대로 적는다', () => {
    expect(cryptoBalanceLabel('ok', 'gopax')).toBe('총 평가자산 · gopax')
  })

  it('바로 아랫 카드(전략 현황)와 같은 꼴이라 한 화면에서 어휘가 갈리지 않는다', () => {
    // `cryptoStrategyVenueLine('KRW-BTC', 'upbit')` = 'KRW-BTC · 업비트'
    expect(cryptoBalanceLabel('ok', 'upbit').endsWith('· 업비트')).toBe(true)
  })
})

describe('cryptoStrategyReloadStaleNotice', () => {
  it('평소에는 아무 말도 안 한다 — 화면은 종전 그대로다', () => {
    expect(cryptoStrategyReloadStaleNotice('ok', false)).toBeNull()
  })

  it('★탭에 돌아왔을 때의 재조회가 실패하면 말한다★ 낡은 목록을 새 목록으로 믿게 두지 않는다', () => {
    expect(cryptoStrategyReloadStaleNotice('ok', true)).toEqual({
      note: CRYPTO_STRATEGY_RELOAD_STALE_NOTE,
      hint: '',
    })
    // 「없다」가 아니라 「새로 못 받았다」 여야 한다(§178).
    expect(CRYPTO_STRATEGY_RELOAD_STALE_NOTE).toContain('새로 받지 못했습니다')
    expect(CRYPTO_STRATEGY_RELOAD_STALE_NOTE).not.toContain('없습니다')
  })

  it('첫 조회가 실패한 회차에는 안 적는다 — 그 자리는 이미 다른 문장이 말한다', () => {
    expect(cryptoStrategyReloadStaleNotice('failed', true, new Error('인증 만료'))).toBeNull()
    // 두 문장이 겹치면 고객은 무엇이 실패한 것인지 못 가른다.
    const v = cryptoStrategySection('failed', 0)
    expect(v.kind).toBe('failed')
    expect(v.kind !== 'ok' && v.note).toBe('전략 목록을 불러오지 못했습니다.')
  })

  // ★조각 ᵇ¹²ᵃ — «왜» 못 받았는지★ 인증 만료는 탭을 다시 오가도 영영 안 풀린다.
  //   그 말을 못 하면 고객은 목록이 새로 오기를 기다리며 탭만 오간다.
  it('사유를 얻은 회차에는 둘째 줄로 그 말을 그대로 전한다', () => {
    const v = cryptoStrategyReloadStaleNotice('ok', true, new Error('인증 만료'))
    expect(v?.note).toBe(CRYPTO_STRATEGY_RELOAD_STALE_NOTE)
    expect(v?.hint).toBe('인증 만료')
  })

  it('절전에서 깨어나는 중이면 「당겨 보라」가 아니라 그 사실을 전한다', () => {
    const v = cryptoStrategyReloadStaleNotice(
      'ok',
      true,
      new Error('서버가 응답하지 않습니다 (110초 대기). 절전에서 깨어나는 중일 수 있습니다.'),
    )
    expect(v?.hint).toContain('절전에서 깨어나는 중')
  })

  // ★조각 ᵇ¹²ᵃ¹ — «무엇을 하라»★ 이 화면은 폴링도 자동 재시도도 0건이라, 아래로
  //   당기는 것이 목록을 새로 받는 유일한 길이다. 사유만 읽은 고객은 그걸 모른다.
  it('기다리면 풀리는 갈래에는 «당겨 보라»를 마지막 줄로 덧붙인다', () => {
    const v = cryptoStrategyReloadStaleNotice(
      'ok',
      true,
      new Error('서버가 응답하지 않습니다 (110초 대기). 절전에서 깨어나는 중일 수 있습니다.'),
    )
    expect(v?.hint).toContain('절전에서 깨어나는 중')
    expect(v?.hint.endsWith(`${PULL_TO_RETRY}.`)).toBe(true)
    // 사유가 먼저다 — 할 일이 사유를 밀어내면 «왜» 가 묻힌다.
    expect(v?.hint.indexOf('절전')).toBeLessThan(v!.hint.indexOf(PULL_TO_RETRY))
  })

  it('기술 문자열뿐인 회차에도 할 일은 참이다 — 500 은 당기면 다시 받을 수 있다', () => {
    const v = cryptoStrategyReloadStaleNotice('ok', true, new Error('API Error: 500'))
    expect(v?.hint).toContain('API Error: 500')
    expect(v?.hint.endsWith(`${PULL_TO_RETRY}.`)).toBe(true)
  })

  // ★여기가 이 조각의 핵심이다★ 인증 만료는 refresh 까지 실패한 뒤라 당겨도 영영
  //   안 풀린다. 「당겨 보라」를 적으면 고객은 풀리지 않을 것을 몇 번이고 당긴다.
  it('인증이 만료된 갈래에는 «당겨 보라»를 적지 않는다', () => {
    const marked = cryptoStrategyReloadStaleNotice('ok', true, new AuthExpiredError())
    expect(marked?.hint).toBe('인증 만료')
    expect(marked?.hint).not.toContain(PULL_TO_RETRY)
    // 표식이 없는 예전 값도 같은 갈래여야 한다(판정 한 벌 — `isAuthExpiredError`).
    const legacy = cryptoStrategyReloadStaleNotice('ok', true, new Error('인증 만료'))
    expect(legacy?.hint).not.toContain(PULL_TO_RETRY)
  })

  // ★지어내지 않는다(§178)★ 사유를 한 마디도 못 얻으면 당기면 풀리는지 «모른다».
  it('사유를 못 얻은 회차에는 할 일도 적지 않는다', () => {
    expect(cryptoStrategyReloadStaleNotice('ok', true)?.hint).toBe('')
  })

  // ★라우트 줄은 싣지 않는다★ 목록이 그려진 채로 서는 알림이라 세 줄까지 가면
  //   제목 아래가 카드를 덮는다. 같은 경로는 첫 조회 실패 쪽이 이미 적는다.
  it('둘째 줄에 `요청: …` 라우트 줄을 붙이지 않는다', () => {
    const v = cryptoStrategyReloadStaleNotice('ok', true, new Error('인증 만료'))
    expect(v?.hint).not.toContain('요청:')
    expect(v?.hint).not.toContain('/api/crypto/strategies')
  })

  // ★지어내지 않는다(§178)★ 사람이 읽을 말을 한 마디도 못 얻으면 종전 문구를
  //   앞세우고, 문의할 때 유일한 단서인 상태코드는 지우지 않는다.
  it('기술 문자열만 얻으면 종전 문구를 앞세우고 상태코드는 남긴다', () => {
    const v = cryptoStrategyReloadStaleNotice('ok', true, new Error('API Error: 500'))
    expect(v?.hint.startsWith('서버 연결을 확인해 주세요.')).toBe(true)
    expect(v?.hint).toContain('API Error: 500')
  })

  // 던져진 값이 아예 없는 회차 — 둘째 줄이 없어야 한다(빈 줄을 만들지 않는다).
  it('사유가 없으면 둘째 줄이 아예 없다', () => {
    expect(cryptoStrategyReloadStaleNotice('ok', true, undefined)?.hint).toBe('')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// 잔고의 «나이» 한 줄 (2026-09-20 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹¹)
// ★이 표가 못박는 것★ 낡았을 때만 말하고, 모르면 아무 말도 안 하며, 없는 나이를
//   지어내지 않는다. 화면은 이 함수가 `null` 이면 줄 자체를 그리지 않는다.
// ─────────────────────────────────────────────────────────────────────────────
describe('cryptoBalanceAgeNote', () => {
  const T0 = 1_700_000_000_000
  const ok = (loadedAtMs: number | null, nowMs: number) =>
    cryptoBalanceAgeNote({ load: 'ok', linked: true, loadedAtMs, nowMs })

  it('막 받은 값에는 아무 말도 안 한다(화면이 종전과 같다)', () => {
    expect(ok(T0, T0)).toBeNull()
  })

  it('문턱 «직전» 까지는 조용하다', () => {
    expect(ok(T0, T0 + (CRYPTO_BALANCE_STALE_AFTER_SEC - 1) * 1000)).toBeNull()
  })

  it('문턱을 넘으면 나이와 할 일을 말한다', () => {
    const v = ok(T0, T0 + CRYPTO_BALANCE_STALE_AFTER_SEC * 1000)
    expect(v).toBe('3분 전에 받은 값입니다 — 아래로 당겨 다시 시도해 주세요.')
  })

  it('한 시간을 넘으면 시간 단위로 말한다', () => {
    expect(ok(T0, T0 + 2 * 3600 * 1000)).toBe(
      '2시간 전에 받은 값입니다 — 아래로 당겨 다시 시도해 주세요.',
    )
  })

  // ★조회가 실패한 회차의 숫자는 `—` 다★ 없는 값에 나이를 붙이면 「읽어 봤다」가 된다.
  it('조회가 실패한 회차에는 말하지 않는다', () => {
    expect(
      cryptoBalanceAgeNote({ load: 'failed', linked: true, loadedAtMs: T0, nowMs: T0 + 9e6 }),
    ).toBeNull()
  })

  // 거래소 키가 없으면 카드의 숫자 자체가 없다 — 나이를 말할 대상이 없다.
  it('거래소 키가 없는 회차에는 말하지 않는다', () => {
    expect(
      cryptoBalanceAgeNote({ load: 'ok', linked: false, loadedAtMs: T0, nowMs: T0 + 9e6 }),
    ).toBeNull()
  })

  // ★§178★ 받은 시각을 모르면 「방금」도 「오래됐다」도 아니다.
  it('받은 시각을 모르면 아무 말도 안 한다', () => {
    expect(ok(null, T0 + 9e6)).toBeNull()
    expect(ok(Number.NaN, T0 + 9e6)).toBeNull()
  })

  // 폰 시계가 되감기면 경과가 음수다 — 음수 나이를 「0초 전」으로 꾸미지 않는다.
  it('시계가 되감긴 회차에는 아무 말도 안 한다', () => {
    expect(ok(T0, T0 - 9e6)).toBeNull()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// 시세 목록의 «나이» 한 줄 (2026-09-20 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹¹ᵃ)
// ★이 표가 못박는 것★ ⑴ 문턱이 잔고(3분)보다 짧다 — 가격은 그 사이 움직인다.
//   ⑵ 못 받은 회차·0건 회차에는 나이를 붙이지 않는다. ⑶ 화면이 이 한 벌을 실제로
//   부르고, 시세를 받을 때마다 «받은 시각» 을 같이 든다(옛 시각이 남으면 나이가 거짓이 된다).
// ─────────────────────────────────────────────────────────────────────────────
describe('cryptoTickerAgeNote', () => {
  const T0 = 1_700_000_000_000
  const ok = (loadedAtMs: number | null, nowMs: number) =>
    cryptoTickerAgeNote({ load: 'ok', count: 3, loadedAtMs, nowMs })

  it('막 받은 시세에는 아무 말도 안 한다(화면이 종전과 같다)', () => {
    expect(ok(T0, T0)).toBeNull()
  })

  it('문턱 «직전» 까지는 조용하다', () => {
    expect(ok(T0, T0 + (CRYPTO_TICKER_STALE_AFTER_SEC - 1) * 1000)).toBeNull()
  })

  it('문턱을 넘으면 나이와 할 일을 말한다', () => {
    expect(ok(T0, T0 + CRYPTO_TICKER_STALE_AFTER_SEC * 1000)).toBe(
      `1분 전에 받은 시세입니다 — ${PULL_TO_RETRY}.`,
    )
  })

  // ★가격은 잔고보다 빨리 낡는다★ 이 부등호가 뒤집히면 「시세가 잔고보다 오래
  //   조용한」 화면이 된다 — 이 조각이 고치려던 바로 그 상태다.
  it('문턱이 잔고보다 짧다', () => {
    expect(CRYPTO_TICKER_STALE_AFTER_SEC).toBeLessThan(CRYPTO_BALANCE_STALE_AFTER_SEC)
  })

  it('한 시간을 넘으면 시간 단위로 말한다', () => {
    expect(ok(T0, T0 + 2 * 3600 * 1000)).toBe(
      `2시간 전에 받은 시세입니다 — ${PULL_TO_RETRY}.`,
    )
  })

  // 조회가 실패한 회차의 목록은 비어 있고, 그 자리는 `cryptoTickerSection` 이 말한다.
  it('조회가 실패한 회차에는 말하지 않는다', () => {
    expect(
      cryptoTickerAgeNote({ load: 'failed', count: 0, loadedAtMs: T0, nowMs: T0 + 9e6 }),
    ).toBeNull()
  })

  // 0건이면 카드가 한 장도 없다 — 없는 값에 나이는 없다(§178).
  it('목록이 0건인 회차에는 말하지 않는다', () => {
    expect(
      cryptoTickerAgeNote({ load: 'ok', count: 0, loadedAtMs: T0, nowMs: T0 + 9e6 }),
    ).toBeNull()
  })

  it('받은 시각을 모르면 아무 말도 안 한다', () => {
    expect(ok(null, T0 + 9e6)).toBeNull()
    expect(ok(Number.NaN, T0 + 9e6)).toBeNull()
  })

  it('시계가 되감긴 회차에는 아무 말도 안 한다', () => {
    expect(ok(T0, T0 - 9e6)).toBeNull()
  })

  // 잔고 쪽과 같은 어휘를 쓴다 — 한 화면에서 「당겨서」가 두 말이 되지 않게.
  it('잔고 줄과 같은 «당겨서» 를 쓴다', () => {
    expect(ok(T0, T0 + 9e6)).toContain(PULL_TO_RETRY)
    expect(cryptoBalanceAgeNote({ load: 'ok', linked: true, loadedAtMs: T0, nowMs: T0 + 9e6 }))
      .toContain(PULL_TO_RETRY)
  })

  // ★순수함수만 재면 배선이 빠져도 초록이다★ 화면이 실제로 부르는지, 그리고 시세를
  //   받는 **모든** 자리에서 «받은 시각» 을 같이 드는지를 소스로 잰다.
  it('화면이 이 한 벌을 부르고, 시세를 받는 자리마다 받은 시각을 같이 든다', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const fs = require('fs') as typeof import('fs')
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const path = require('path') as typeof import('path')
    const src = fs.readFileSync(
      path.join(__dirname, '..', '..', 'app', '(tabs)', 'crypto-home.tsx'),
      'utf8',
    )
    expect(src).toContain('cryptoTickerAgeNote({')
    // 나이를 재는 «지금» 은 잔고와 같은 한 벌이다(호출이 늘지 않는 이유).
    expect(src).toContain('nowMs: ageNowMs')
    // `setTickers(...)` 가 있는 곳마다 `setTickerAtMs(...)` 가 짝으로 있어야 한다.
    const setTickers = (src.match(/setTickers\(/g) ?? []).length
    const setTickerAt = (src.match(/setTickerAtMs\(/g) ?? []).length
    expect(setTickers).toBeGreaterThan(0)
    expect(setTickerAt).toBe(setTickers)
  })
})


// ─── 조각 ᵇ³ᵇ¹ᵃ¹ᵇ¹¹ᵃ¹ — 탭에 돌아오면 시세를 «다시 받는다» ─────────────────────
//
// 전략 목록이 이미 겪은 자리다: 돌아온 고객은 누른 것이 없어 지금 보이는 가격을
// «방금 받은 것» 으로 믿는다. 재조회가 조용히 실패하면 몇 분 전 가격이 최신으로
// 읽히고, 고객은 그 수를 보고 실거래소에 주문을 내는 전략을 켤지 정한다.
describe('cryptoTickerReloadStaleNotice', () => {
  it('평소에는 아무 말도 안 한다 — 화면은 종전 그대로다', () => {
    expect(cryptoTickerReloadStaleNotice({ load: 'ok', reloadFailed: false, count: 3 })).toBeNull()
  })

  it('★재조회가 실패하면 말한다★ 낡은 가격을 지금 값으로 믿게 두지 않는다', () => {
    expect(cryptoTickerReloadStaleNotice({ load: 'ok', reloadFailed: true, count: 3 })).toEqual({
      note: CRYPTO_TICKER_RELOAD_STALE_NOTE,
      hint: '',
    })
    // 「없다」가 아니라 「새로 못 받았다」 여야 한다(§178).
    expect(CRYPTO_TICKER_RELOAD_STALE_NOTE).toContain('새로 받지 못했습니다')
    expect(CRYPTO_TICKER_RELOAD_STALE_NOTE).not.toContain('없습니다')
  })

  it('첫 조회가 실패한 회차에는 안 적는다 — 그 자리는 이미 `cryptoTickerSection` 이 말한다', () => {
    expect(
      cryptoTickerReloadStaleNotice({ load: 'failed', reloadFailed: true, count: 0, err: new Error('인증 만료') }),
    ).toBeNull()
    expect(cryptoTickerSection('failed', 0, null).kind).toBe('failed')
  })

  it('그려 둔 행이 0건이면 안 적는다 — 낡을 값이 화면에 없다', () => {
    expect(cryptoTickerReloadStaleNotice({ load: 'ok', reloadFailed: true, count: 0 })).toBeNull()
  })

  it('사유를 얻은 회차에는 둘째 줄로 그 말을 그대로 전한다', () => {
    const v = cryptoTickerReloadStaleNotice({ load: 'ok', reloadFailed: true, count: 2, err: new Error('API Error: 500') })
    expect(v?.note).toBe(CRYPTO_TICKER_RELOAD_STALE_NOTE)
    expect(v?.hint).toContain('API Error: 500')
    expect(v?.hint.endsWith(`${PULL_TO_RETRY}.`)).toBe(true)
  })

  it('인증이 만료된 갈래에는 «당겨 보라»를 적지 않는다 — 당겨도 영영 안 풀린다', () => {
    const v = cryptoTickerReloadStaleNotice({ load: 'ok', reloadFailed: true, count: 2, err: new AuthExpiredError() })
    expect(v?.hint).toBe('인증 만료')
    expect(v?.hint).not.toContain(PULL_TO_RETRY)
  })

  it('전략 쪽 알림과 «같은 한 벌» 이다 — 한 화면에서 꼴이 갈리지 않는다', () => {
    const t = cryptoTickerReloadStaleNotice({ load: 'ok', reloadFailed: true, count: 2, err: new Error('API Error: 500') })
    const st = cryptoStrategyReloadStaleNotice('ok', true, new Error('API Error: 500'))
    expect(t?.hint).toBe(st?.hint)
  })

  it('라우트 줄은 싣지 않는다 — 목록이 그려진 채로 서는 알림이다', () => {
    const v = cryptoTickerReloadStaleNotice({ load: 'ok', reloadFailed: true, count: 2, err: new Error('인증 만료') })
    expect(v?.hint).not.toContain('요청:')
    expect(v?.hint).not.toContain('/api/crypto/tickers')
  })
})

describe('cryptoTickerReloadAdopt', () => {
  it('번호가 맞고 배열이면 들인다', () => {
    expect(cryptoTickerReloadAdopt([], 3, 3)).toBe('adopt')
  })

  it('★늦게 온 옛 답은 버린다★ 다른 거래소·더 낡은 가격이 방금 받은 값을 덮지 않게', () => {
    expect(cryptoTickerReloadAdopt([{ symbol: 'BTC' }], 2, 3)).toBe('superseded')
  })

  it('모양을 못 알아본 응답은 «0건» 이 아니라 «못 받았다» 다(§178)', () => {
    expect(cryptoTickerReloadAdopt({ ok: true, tickers: [] }, 3, 3)).toBe('unreadable')
    expect(cryptoTickerReloadAdopt(null, 3, 3)).toBe('unreadable')
    expect(cryptoTickerReloadAdopt(undefined, 3, 3)).toBe('unreadable')
  })

  it('모양이 틀린 답은 번호보다 먼저 갈린다 — 덮어쓸 값 자체가 없다', () => {
    expect(cryptoTickerReloadAdopt('nope', 1, 9)).toBe('unreadable')
  })
})


describe('탭 복귀 재조회 배선 — 순수함수만 재면 배선이 빠져도 초록이다', () => {
  const src = (() => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const fs = require('fs') as typeof import('fs')
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const path = require('path') as typeof import('path')
    return fs.readFileSync(path.join(__dirname, '..', '..', 'app', '(tabs)', 'crypto-home.tsx'), 'utf8')
  })()

  it('★탭에 돌아오면 시세를 실제로 다시 부른다★ 이것이 이 조각의 전부다', () => {
    // 포커스 갈래(`cryptoStrategyFocusReload`)를 통과한 뒤에 부른다.
    const focus = src.slice(src.indexOf("cryptoStrategyFocusReload(focusEpoch"))
    expect(focus.slice(0, focus.indexOf('}, [focusEpoch])'))).toContain('void reloadTickersOnly()')
    expect(src).toContain('async function reloadTickersOnly()')
  })

  it('시세 하나만 부른다 — 잔고는 키를 쓰는 비싼 호출이라 여기에 없다', () => {
    const at = src.indexOf('async function reloadTickersOnly')
    const fn = src.slice(at, at + src.slice(at).indexOf('\n  }'))
    expect(fn).toContain('cryptoKrQuotePath(CRYPTO_TICKER_ROUTE.path')
    expect(fn).not.toContain('/api/crypto/balance')
    expect(fn).not.toContain('/api/crypto/strategies')
    // 스켈레톤을 깜빡이지 않는다 — 고객이 누른 것이 없다.
    expect(fn).not.toContain('setLoading')
    // 알림창이 아니라 목록 위 한 줄이다. 탭을 옮길 때마다 뜨면 탭 자체를 못 쓴다.
    expect(fn).not.toContain('Alert.alert')
    // 못 받은 회차에 그려 둔 목록을 지우지 않는다 — 낡은 것이지 없는 것이 아니다(§178).
    expect(fn).not.toContain('setTickers([])')
  })

  it('폴링이 아니다 — 이 화면에 `setInterval` 은 0건이다', () => {
    expect(src).not.toContain('setInterval')
  })

  it('늦게 온 답을 버리는 판정을 한 벌로 쓴다 — 화면에서 번호를 비교하지 않는다', () => {
    expect(src).toContain('cryptoTickerReloadAdopt(res.data, mySeq, tickerSeq.current)')
    expect(src).toContain('const mySeq = ++tickerSeq.current')
  })

  it('실패한 회차를 화면이 실제로 말한다', () => {
    expect(src).toContain('cryptoTickerReloadStaleNotice({')
    expect(src).toContain('tickerStaleNotice.note')
  })
})
