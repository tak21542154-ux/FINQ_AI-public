import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  cryptoStrategyFocusReload,
  cryptoStrategyReloadAdopt,
  cryptoStrategyVenueLine,
  normalizeStrategyType,
  parseCryptoStrategies,
  strategyToggleUrl,
} from './cryptoStrategyList'
import { CRYPTO_TICKER_ROUTE } from './cryptoHomeSections'
import { cryptoStrategyPnlTotal } from './cryptoStrategyPnlTotal'

// 서버가 실제로 보내는 모양 (`crypto.py:615` list_strategies)
const SERVER_ENVELOPE = {
  ok: true,
  total: 2,
  strategies: [
    {
      id: 7, name: 'BTC 그리드', type: 'grid', symbol: 'BTC', exchange: 'upbit',
      enabled: true, pnl: 1.25, trade_count: 12, config: {}, status: 'running',
    },
    {
      id: 9, name: 'ETH 변동성', type: 'volatility_breakout', symbol: 'ETH',
      exchange: 'upbit', enabled: false, pnl: -0.5, trade_count: 0, config: {}, status: 'idle',
    },
  ],
}

describe('parseCryptoStrategies', () => {
  it('서버 봉투를 그대로 받아 줄 목록으로 옮긴다', () => {
    const rows = parseCryptoStrategies(SERVER_ENVELOPE)
    expect(rows).not.toBeNull()
    expect(rows).toHaveLength(2)
    expect(rows![0]).toEqual({
      id: 7, name: 'BTC 그리드', type: 'grid', symbol: 'BTC', exchange: 'upbit',
      enabled: true, pnl: 1.25,
      // 이 봉투에는 `engine_lost` 가 없다 — 옛 백엔드다. 「멈췄다」가 아니라 «모른다».
      engineLost: null,
      // `last_error` 도 없다 — 「오류 없음」이 아니라 «모른다»(§178).
      lastError: null,
    })
  })

  it('★실주문이 나가는 거래소를 버리지 않는다★ 확인창이 어느 계좌인지 말할 근거다', () => {
    // 시작 라우트는 이 칸으로 `ExchangeCredential` 을 찾아 실키를 복호화한다.
    const rows = parseCryptoStrategies({
      strategies: [
        { id: 1, name: 'A', type: 'grid', symbol: 'BTC', exchange: 'bithumb', enabled: true },
        { id: 2, name: 'B', type: 'dca', symbol: 'ETH', exchange: '  coinone  ', enabled: false },
      ],
    })
    expect(rows![0].exchange).toBe('bithumb')
    expect(rows![1].exchange).toBe('coinone')
  })

  it('★없으면 「업비트」로 메우지 않는다(§178)★ 서버가 안 주면 빈 문자열이다', () => {
    // 서버 기본값이 upbit 라고 해서 폰이 그걸 «사실» 로 적으면 틀린 계좌를 말하게 된다.
    const rows = parseCryptoStrategies({
      strategies: [{ id: 1, name: 'A', type: 'grid', symbol: 'BTC', enabled: true }],
    })
    expect(rows![0].exchange).toBe('')
  })

  it('서버가 `engine_lost` 를 주면 그대로 받는다 — «켜 둠» 과 다른 사실이다', () => {
    const rows = parseCryptoStrategies({
      strategies: [
        { id: 1, name: 'A', type: 'dca', symbol: 'BTC', enabled: true, pnl: 0, engine_lost: true },
        { id: 2, name: 'B', type: 'dca', symbol: 'ETH', enabled: true, pnl: 0, engine_lost: false },
      ],
    })
    expect(rows![0].engineLost).toBe(true)
    expect(rows![1].engineLost).toBe(false)
  })

  it('★프로세스별 사실(`engine_running`)은 판정에 안 쓴다★ 그 칸만 와도 «모른다» 다', () => {
    // 워커가 둘이라 도는 전략에도 `engine_running:false` 가 온다 — 그걸로 단정하면 안 된다.
    const rows = parseCryptoStrategies({
      strategies: [{ id: 1, name: 'A', type: 'dca', symbol: 'BTC', enabled: true, pnl: 0, engine_running: false }],
    })
    expect(rows![0].engineLost).toBeNull()
  })

  it('★크래시 재현★ 봉투를 배열로 다루면 filter 가 없다 — 파서는 배열을 보장한다', () => {
    expect(Array.isArray((SERVER_ENVELOPE as unknown as unknown[]).filter)).toBe(false)
    expect(Array.isArray(parseCryptoStrategies(SERVER_ENVELOPE))).toBe(true)
  })

  it('서버가 봉투를 벗고 맨 배열을 줘도 받는다', () => {
    const rows = parseCryptoStrategies(SERVER_ENVELOPE.strategies)
    expect(rows).toHaveLength(2)
  })

  it('물어봤고 정말로 0건이면 빈 배열이다 — null 이 아니다', () => {
    expect(parseCryptoStrategies({ ok: true, total: 0, strategies: [] })).toEqual([])
  })

  it('★§178★ 모양을 못 알아본 응답은 0건이 아니라 null 이다', () => {
    expect(parseCryptoStrategies(null)).toBeNull()
    expect(parseCryptoStrategies('서버 점검 중')).toBeNull()
    expect(parseCryptoStrategies({ ok: false, detail: '권한 없음' })).toBeNull()
  })

  it('pnl 을 서버 필드명 그대로 읽는다 — 없으면 0 으로 지어내지 않는다', () => {
    const rows = parseCryptoStrategies({ strategies: [{ id: 1, enabled: true }] })
    expect(rows![0].pnl).toBeNull()
  })

  it('옛 화면이 쓰던 pnl24h 가 와도 받는다', () => {
    const rows = parseCryptoStrategies({ strategies: [{ id: 1, pnl24h: 3.5 }] })
    expect(rows![0].pnl).toBe(3.5)
  })

  it('id 가 없는 줄은 토글도 못 하므로 그리지 않는다', () => {
    const rows = parseCryptoStrategies({ strategies: [{ name: '이름만' }, { id: 2 }] })
    expect(rows).toHaveLength(1)
    expect(rows![0].id).toBe(2)
  })
})

describe('normalizeStrategyType', () => {
  it('서버 생성값(coin_strategy)을 라벨 키로 옮긴다', () => {
    expect(normalizeStrategyType('grid')).toBe('grid')
    expect(normalizeStrategyType('dca')).toBe('dca')
    expect(normalizeStrategyType('volatility_breakout')).toBe('breakout')
    expect(normalizeStrategyType('momentum_coin')).toBe('momentum')
  })

  it('설정이 비어 DB 코드가 그대로 오는 옛 전략도 받는다', () => {
    expect(normalizeStrategyType('COIN_GRID')).toBe('grid')
    expect(normalizeStrategyType('COIN_VB')).toBe('breakout')
    expect(normalizeStrategyType('COIN_MOMENTUM')).toBe('momentum')
  })

  it('모르는 유형은 지어내지 않고 unknown 이다', () => {
    expect(normalizeStrategyType('무언가_새_유형')).toBe('unknown')
    expect(normalizeStrategyType(undefined)).toBe('unknown')
  })
})

describe('strategyToggleUrl', () => {
  it('실제 라우트대로 경로 파라미터를 쓴다', () => {
    expect(strategyToggleUrl(7, true)).toBe('/api/crypto/strategy/7/stop')
    expect(strategyToggleUrl(7, false)).toBe('/api/crypto/strategy/7/start')
  })

  it('★회귀 방지★ 예전의 없는 URL 로 돌아가지 않는다', () => {
    expect(strategyToggleUrl(7, false)).not.toBe('/api/crypto/strategy/start')
  })
})

describe('cryptoStrategyVenueLine', () => {
  it('거래소를 알면 종목 옆에 이름표를 붙인다', () => {
    expect(cryptoStrategyVenueLine('KRW-BTC', 'upbit')).toBe('KRW-BTC · 업비트')
    expect(cryptoStrategyVenueLine('KRW-ETH', 'bithumb')).toBe('KRW-ETH · 빗썸')
    expect(cryptoStrategyVenueLine('KRW-XRP', 'coinone')).toBe('KRW-XRP · 코인원')
  })

  it('★§178★ 서버가 거래소를 안 주면 지어내지 않고 종목만 적는다', () => {
    expect(cryptoStrategyVenueLine('KRW-BTC', '')).toBe('KRW-BTC')
    expect(cryptoStrategyVenueLine('KRW-BTC', '   ')).toBe('KRW-BTC')
    expect(cryptoStrategyVenueLine('KRW-BTC', undefined)).toBe('KRW-BTC')
    expect(cryptoStrategyVenueLine('KRW-BTC', null)).toBe('KRW-BTC')
  })

  it('★§178★ 기본값 upbit 를 폰이 사실로 적지 않는다', () => {
    expect(cryptoStrategyVenueLine('KRW-BTC', '')).not.toContain('업비트')
  })

  it('이름표가 모르는 코드는 코드 그대로 적는다(틀린 이름을 쓰지 않는다)', () => {
    expect(cryptoStrategyVenueLine('BTC/USDT', 'some_new_dex')).toBe('BTC/USDT · some_new_dex')
  })

  it('종목이 없으면 거래소만, 둘 다 없으면 빈 줄이다', () => {
    expect(cryptoStrategyVenueLine('', 'upbit')).toBe('업비트')
    expect(cryptoStrategyVenueLine('', '')).toBe('')
  })

  it('확인창이 쓰는 계좌 이름과 같은 이름표를 쓴다(표가 갈리지 않는다)', () => {
    // `cryptoAccountPhrase('upbit')` = '업비트 실계좌' — 앞부분이 이 줄의 이름표다.
    expect(cryptoStrategyVenueLine('KRW-BTC', 'upbit').endsWith('업비트')).toBe(true)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// 서버가 «안 쟀다» 고 말한 손익 (BACKLOG ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ²ᵇ¹ᵇ³ᵇ¹)
// ─────────────────────────────────────────────────────────────────────────────

describe('parseCryptoStrategies — pnl_measured', () => {
  it('★안 쟀다고 하면 0 이 와도 값으로 받지 않는다★', () => {
    // 목록 라우트가 러너도 DB 기록도 없을 때 내보내는 모양 그대로.
    const rows = parseCryptoStrategies([
      { id: 1, name: '그리드', pnl: 0, pnl_measured: false, enabled: true },
    ])
    expect(rows?.[0].pnl).toBeNull()
  })

  it('잰 값이라고 하면 0 도 그대로 값이다 — 진짜 본전은 본전이다', () => {
    const rows = parseCryptoStrategies([
      { id: 1, name: '그리드', pnl: 0, pnl_measured: true, enabled: true },
    ])
    expect(rows?.[0].pnl).toBe(0)
  })

  it('칸이 없는 옛 백엔드는 종전대로 숫자를 쓴다 — 단정하지 않는다', () => {
    const rows = parseCryptoStrategies([
      { id: 1, name: '그리드', pnl: 1234, enabled: true },
    ])
    expect(rows?.[0].pnl).toBe(1234)
  })

  it('안 쟀다고 한 줄은 「전략 누적」 합계에서 빠지고, 뺐다고 말한다', () => {
    const rows = parseCryptoStrategies([
      { id: 1, name: 'A', pnl: 5000, pnl_measured: true, enabled: true, engine_lost: false },
      { id: 2, name: 'B', pnl: 0, pnl_measured: false, enabled: true, engine_lost: false },
    ])!
    const t = cryptoStrategyPnlTotal(rows)
    expect(t.total).toBe(5000)
    expect(t.counted).toBe(1)
    expect(t.unknown).toBe(1)
    expect(t.note).toContain('빼고 셌습니다')
  })
})

// ─── 토글 뒤 목록 다시 받기 (BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ) ──────────────────────────────────
describe('cryptoStrategyReloadAdopt', () => {
  it('읽을 수 있고 가장 최근 토글의 답이면 들인다 — 「모름」이 진짜 값으로 메워진다', () => {
    const rows = parseCryptoStrategies([
      { id: 1, name: 'A', pnl: 0, pnl_measured: true, enabled: true, engine_lost: false },
    ])
    expect(cryptoStrategyReloadAdopt(rows, 3, 3)).toBe('adopt')
  })

  it('★모양을 못 알아본 답으로 화면을 비우지 않는다(§178)★ 「전략 0건」이 아니라 「못 받았다」다', () => {
    // 봉투도 배열도 아닌 응답 → 파서가 `null` 을 준다.
    expect(parseCryptoStrategies({ ok: false, detail: '인증 만료' })).toBeNull()
    expect(cryptoStrategyReloadAdopt(null, 1, 1)).toBe('unreadable')
  })

  it('★늦게 온 옛 답이 새 토글을 덮어쓰지 않는다★ [시작] 뒤 바로 [중지] 를 누른 경우', () => {
    // 1번 토글의 조회가 돌아오는 동안 고객이 또 눌러 번호가 2가 되었다.
    const rows = parseCryptoStrategies([
      { id: 1, name: 'A', pnl: 0, pnl_measured: true, enabled: true, engine_lost: false },
    ])
    expect(cryptoStrategyReloadAdopt(rows, 1, 2)).toBe('superseded')
    // 그 뒤 2번 토글의 답은 들인다.
    expect(cryptoStrategyReloadAdopt(rows, 2, 2)).toBe('adopt')
  })

  it('빈 목록도 읽은 답이다 — 전략을 다 지운 고객의 0건은 사실이다', () => {
    expect(cryptoStrategyReloadAdopt([], 1, 1)).toBe('adopt')
  })

  it('화면이 실제로 토글 뒤 목록만 다시 부른다 — 시세·잔고는 안 부른다', () => {
    const src = readFileSync(
      resolve(__dirname, '../../app/(tabs)/crypto-home.tsx'),
      'utf-8',
    )
    // 토글 성공 갈래가 목록 하나만 부르는 함수를 띄운다(`loadData` 가 아니다).
    expect(src).toContain('void reloadStrategiesOnly(mySeq)')
    expect(src).toContain('cryptoStrategyReloadAdopt(rows, mySeq, toggleSeq.current)')
    // 그 함수는 `/api/crypto/strategies` 한 곳만 부른다 — `loading` 을 켜지 않는다.
    const fn = src.slice(src.indexOf('async function reloadStrategiesOnly'))
      .slice(0, src.slice(src.indexOf('async function reloadStrategiesOnly')).indexOf('\n  }'))
    expect(fn).toContain("api.get<unknown>('/api/crypto/strategies')")
    expect(fn).not.toContain('setLoading')
    expect(fn).not.toContain('/api/crypto/balance')
    expect(fn).not.toContain(CRYPTO_TICKER_ROUTE.path)
    // 실패해도 알림을 띄우지 않는다 — 토글 자체는 성공했다.
    expect(fn).not.toContain('Alert.alert')
  })
})

describe('cryptoStrategyFocusReload', () => {
  it('★처음 들어온 회차는 안 부른다★ 마운트할 때 `loadData` 가 이미 목록을 받았다', () => {
    // `useFocusEpoch` 는 첫 포커스를 안 센다 — 그때 값이 0 이다.
    expect(cryptoStrategyFocusReload(0, false)).toBe('first-focus')
    expect(cryptoStrategyFocusReload(0, true)).toBe('first-focus')
  })

  it('★첫 조회가 도는 중이면 안 부른다★ 같은 목록을 두 번 받지 않는다(저사양 폰)', () => {
    expect(cryptoStrategyFocusReload(1, true)).toBe('loading')
  })

  it('두 번째로 들어왔고 첫 조회가 끝나 있으면 목록을 다시 읽는다', () => {
    expect(cryptoStrategyFocusReload(1, false)).toBe('reload')
    expect(cryptoStrategyFocusReload(7, false)).toBe('reload')
  })

  it('화면이 돌아올 때 목록을 부르고, 토글 번호를 올리지 않는다(잔고는 안 부른다)', () => {
    const src = readFileSync(
      resolve(__dirname, '../../app/(tabs)/crypto-home.tsx'),
      'utf-8',
    )
    // 들어온 횟수를 세는 훅을 쓴다(폴링이 아니다 — `setInterval` 은 이 화면에 0건).
    expect(src).toContain('useFocusEpoch()')
    expect(src).not.toContain('setInterval')
    expect(src).toContain("cryptoStrategyFocusReload(focusEpoch, loadingRef.current) !== 'reload'")
    // 목록을 따로 부른다 — `loadData`(시세·잔고까지 셋에 스켈레톤)가 아니다.
    // ★2026-09-20 (조각 ᵇ¹¹ᵃ¹)★ 여기서 시세도 함께 다시 받는다(`reloadTickersOnly`) —
    //   공개 조회라 키를 쓰지 않는다. 잔고만은 여전히 이 경로에 없다.
    expect(src).toContain('void reloadStrategiesOnly(toggleSeq.current)')
    // ★고객이 누른 토글이 아니므로 번호를 올리지 않는다★ 올리면 진행 중인 토글의
    //   답이 'superseded' 로 버려져 방금 누른 [시작] 의 「모름」이 안 메워진다.
    expect(src).not.toContain('void reloadStrategiesOnly(++toggleSeq.current)')
    // 잔고는 서버가 거래소에 **키를 써서** 묻는 가장 비싼 호출이라 복귀 경로에 없다.
    const focus = src.slice(src.indexOf("cryptoStrategyFocusReload(focusEpoch"))
    const body = focus.slice(0, focus.indexOf('}, [focusEpoch])'))
    expect(body).not.toContain('/api/crypto/balance')
    expect(body).not.toContain('loadData()')
  })
})
