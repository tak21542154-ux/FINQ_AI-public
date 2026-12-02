// @vitest-environment node
// ↑ 이 시험의 전이 폐포에 DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
import { describe, it, expect } from 'vitest'
import { backtestExchange, backtestSourceNote, backtestShortfallSourceNote } from './backtestExchange'
import { isKrCryptoExchange, krExchangeFor, KR_EXCHANGE_LABEL } from '../api/coinmarket'

// ★이 표가 못박는 것★ 「빗썸 계좌 고객의 코인 백테스트가 업비트 캔들로 돌던 자리」가
// 되돌아오지 않게 한다. 실측 근거는 `backtestExchange.ts` 머리주석에 있다.
describe('backtestExchange — 백테스트가 물어볼 거래소', () => {
  it('국내 코인 계좌는 제 거래소를 싣는다', () => {
    expect(backtestExchange('crypto', 'bithumb')).toBe('bithumb')
    expect(backtestExchange('crypto', 'coinone')).toBe('coinone')
    expect(backtestExchange('crypto', 'upbit')).toBe('upbit')
  })

  it('대소문자가 달라도 같은 거래소로 읽는다', () => {
    expect(backtestExchange('crypto', 'BITHUMB')).toBe('bithumb')
  })

  it('선물 갈래에는 국내 코인 거래소를 싣지 않는다 — ccxt 가 모르는 이름이다', () => {
    expect(backtestExchange('futures', 'bithumb')).toBeUndefined()
    expect(backtestExchange('futures', 'binance')).toBeUndefined()
  })

  it('주식 갈래에는 아무것도 싣지 않는다', () => {
    expect(backtestExchange('stock', 'kiwoom')).toBeUndefined()
    expect(backtestExchange('stock', 'bithumb')).toBeUndefined()
  })

  it('국내 표에 없는 코인 계좌는 «모른다»로 둔다(백엔드 기본값에 맡긴다)', () => {
    // 여기서 upbit 이라고 적어 보내면 화면이 모르는 사실을 단정하는 것이 된다(§178).
    expect(backtestExchange('crypto', 'binance_spot')).toBeUndefined()
    expect(backtestExchange('crypto', 'bybit_spot')).toBeUndefined()
    expect(backtestExchange('crypto', undefined)).toBeUndefined()
    expect(backtestExchange('crypto', '')).toBeUndefined()
  })

  it('싣는 값은 언제나 백엔드가 아는 세 값 중 하나다', () => {
    // 백엔드 `_fetch_crypto` 가 가르는 값과 같은 집합이어야 한다.
    for (const b of ['upbit', 'bithumb', 'coinone']) {
      expect(backtestExchange('crypto', b)).toBe(b)
    }
  })
})

describe('isKrCryptoExchange — krExchangeFor 의 폴백과 갈라 묻는다', () => {
  it('모르는 값을 upbit 으로 접는 쪽과 «모른다»고 말하는 쪽이 갈린다', () => {
    expect(krExchangeFor('binance_spot')).toBe('upbit')   // 시세는 하나를 골라야 한다
    expect(isKrCryptoExchange('binance_spot')).toBe(false) // 적어 보낼 때는 모른다고 한다
  })

  it('국내 세 거래소는 양쪽이 같은 말을 한다', () => {
    for (const b of ['upbit', 'bithumb', 'coinone']) {
      expect(isKrCryptoExchange(b)).toBe(true)
      expect(krExchangeFor(b)).toBe(b)
    }
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// 소스 대조 — 순수 함수만으로는 못 잡는 자리
// ─────────────────────────────────────────────────────────────────────────────
// 위 표가 전부 통과해도 **요청 조립부가 이 함수를 안 부르면** 종전 동작(언제나 업비트)
// 으로 조용히 되돌아간다. 타입도 맞고 화면도 정상으로 그려져 tsc·vitest 가 못 잡는다.
// 그래서 소스에서 직접 센다.
import { readFileSync } from 'fs'
import { join } from 'path'

describe('전략 등록 폼이 실제로 거래소를 싣는가 (소스 대조)', () => {
  const src = readFileSync(
    join(__dirname, '..', 'components', 'trading', 'StrategyForm.tsx'),
    'utf-8',
  )

  it('미리보기 요청을 만들 때 `backtestExchange` 를 부른다', () => {
    // 경로 문자열을 이 파일에 통째로 적지 않는다 — `check_all.py` 의 「import 누락」
    // 검사가 그것을 **이 파일의 import** 로 읽어 없는 경로라고 깨진다.
    expect(src).toContain(`import { backtestExchange } from '..${'/../lib/backtestExchange'}'`)
    expect(src).toContain('backtestExchange(btAsset, activeInst?.brokerType)')
  })

  it('구한 값을 요청의 `exchange` 칸에 싣는다', () => {
    expect(src).toContain('...(btExchange ? { exchange: btExchange } : {})')
  })
})

// 전략마켓 [복제] 상세의 미리보기도 **같은 계좌·같은 거래소**로 돌아야 한다.
// 여기만 칸을 비워 보내면, 같은 종목·같은 전략인데 «어디서 눌렀는가» 로 숫자가 갈린다.
describe('전략마켓 상세가 실제로 거래소를 싣는가 (소스 대조)', () => {
  const src = readFileSync(
    join(__dirname, '..', 'components', 'marketplace', 'TemplateDetailModal.tsx'),
    'utf-8',
  )

  it('미리보기 요청을 만들 때 `backtestExchange` 를 부른다', () => {
    expect(src).toContain(`import { backtestExchange } from '..${'/../lib/backtestExchange'}'`)
    expect(src).toContain('backtestExchange(btAsset, activeInst?.brokerType)')
  })

  it('구한 값을 요청의 `exchange` 칸에 싣는다', () => {
    expect(src).toContain('...(btExchange ? { exchange: btExchange } : {})')
  })

  it('폼과 **같은 계좌**를 본다 — 활성 인스턴스, 없으면 첫 계좌', () => {
    expect(src).toContain('instances.find((i) => i.id === activeInstanceId) ?? instances[0]')
  })
})

// ── 결과 화면이 «어느 거래소 캔들인지» 를 적는다 (조각 ᶜ⁴) ──────────────────
describe('backtestSourceNote — 백엔드가 에코한 값만 적는다', () => {
  it('국내 셋은 호가창과 같은 이름으로 부른다', () => {
    expect(backtestSourceNote('upbit')).toBe('업비트 캔들')
    expect(backtestSourceNote('bithumb')).toBe('빗썸 캔들')
    expect(backtestSourceNote('coinone')).toBe('코인원 캔들')
  })

  it('이름표는 `api/coinmarket` 한 벌을 그대로 쓴다 — 두 벌로 두면 갈린다', () => {
    for (const [id, name] of Object.entries(KR_EXCHANGE_LABEL)) {
      expect(backtestSourceNote(id)).toBe(`${name} 캔들`)
    }
  })

  it('선물 갈래(ccxt id)도 이름이 있다', () => {
    expect(backtestSourceNote('binance')).toBe('바이낸스 캔들')
    expect(backtestSourceNote('bybit')).toBe('바이비트 캔들')
    expect(backtestSourceNote('okx')).toBe('OKX 캔들')
  })

  it('★모르는 회차에 지어내지 않는다★ 구버전 백엔드는 칸이 없다 → 줄을 안 그린다', () => {
    expect(backtestSourceNote(undefined)).toBeNull()
    expect(backtestSourceNote(null)).toBeNull()
    expect(backtestSourceNote('')).toBeNull()
    expect(backtestSourceNote('   ')).toBeNull()
  })

  it('처음 보는 거래소 id 는 «업비트» 로 접지 않고 id 그대로 적는다', () => {
    // 접으면 화면이 모르는 사실을 단정한다(§178). 이름이 없으면 id 가 참말이다.
    expect(backtestSourceNote('newex')).toBe('newex 캔들')
  })

  it('대소문자·공백이 섞여 와도 같은 이름이다', () => {
    expect(backtestSourceNote(' Bithumb ')).toBe('빗썸 캔들')
  })
})

// ★배선은 순수 함수가 못 본다★ — 화면이 이 함수를 부르고, **제가 보낸 값이 아니라
// 응답이 에코한 값**을 넘기는지는 소스로 대조한다. `result.exchange` 대신
// `btExchange` 를 넘기면 저장된 전략 갈래(백엔드가 `exchange=None` 을 박는다)에서
// 화면이 거짓을 적게 된다.
describe('결과 화면이 그 줄을 실제로 그리는가 (소스 대조)', () => {
  const src = readFileSync(
    join(__dirname, '..', 'components', 'trading', 'BacktestPreviewModal.tsx'),
    'utf-8',
  )

  it('`backtestSourceNote` 를 부른다', () => {
    expect(src).toContain('backtestSourceNote')
    expect(src).toContain('backtestSourceNote(result?.exchange)')
  })

  it('기간 줄에 붙인다 — 모르면 안 그린다', () => {
    expect(src).toContain("{sourceNote ? ` · ${sourceNote}` : ''}")
  })
})

// ── 「데이터 부족」 화면도 «어느 거래소에 물었는지» 를 적는다 (조각 ᶜ⁴ᵃ¹) ────────
//
// ★이 표가 못박는 것★ 빗썸에만 있는 코인(APE 등 197종)을 업비트 캔들로 물어 0봉이
// 났을 때, 화면이 「오타가 없는지 … 상장폐지·거래정지」만 적고 **업비트에 물었다는
// 사실을 감추던 자리**가 되돌아오지 않게 한다.
describe('backtestShortfallSourceNote — 0봉일 때만, 원인은 단정하지 않는다', () => {
  it('0봉이면 물어본 거래소를 적는다', () => {
    expect(backtestShortfallSourceNote('upbit', 0)).toBe(
      '업비트 캔들로 조회했습니다 — 이 종목이 다른 거래소에만 상장돼 있으면 봉이 한 건도 오지 않습니다.',
    )
    expect(backtestShortfallSourceNote('bithumb', 0)).toContain('빗썸 캔들로 조회했습니다')
  })

  it('이름표는 `backtestSourceNote` 한 벌을 그대로 쓴다 — 두 벌로 두면 갈린다', () => {
    for (const id of [...Object.keys(KR_EXCHANGE_LABEL), 'binance', 'bybit', 'okx', 'newex']) {
      expect(backtestShortfallSourceNote(id, 0)).toBe(
        `${backtestSourceNote(id)}로 조회했습니다 — 이 종목이 다른 거래소에만 상장돼 있으면 봉이 한 건도 오지 않습니다.`,
      )
    }
  })

  it('★봉이 몇 개라도 왔으면 안 적는다★ 그 거래소에 종목이 있다는 뜻이라 참말이 아니다', () => {
    expect(backtestShortfallSourceNote('upbit', 1)).toBeNull()
    expect(backtestShortfallSourceNote('upbit', 29)).toBeNull()
  })

  it('★모르면 아무 말도 하지 않는다(§178)★ 거래소도·봉수도', () => {
    // 구버전 백엔드는 `exchange` 칸이 없고, 주식·해외주식 갈래는 거래소가 아예 없다.
    expect(backtestShortfallSourceNote(undefined, 0)).toBeNull()
    expect(backtestShortfallSourceNote(null, 0)).toBeNull()
    expect(backtestShortfallSourceNote('', 0)).toBeNull()
    expect(backtestShortfallSourceNote('   ', 0)).toBeNull()
    // 봉수를 모르는 응답에 0봉이라고 단정하지 않는다.
    expect(backtestShortfallSourceNote('upbit', undefined)).toBeNull()
    expect(backtestShortfallSourceNote('upbit', null)).toBeNull()
  })

  it('★원인을 단정하지 않는다★ 「거래소 때문」·「상장폐지가 아니다」 라고 말하지 않는다', () => {
    const t = backtestShortfallSourceNote('upbit', 0)!
    expect(t).not.toContain('때문')
    expect(t).not.toContain('아닙니다')
    expect(t).not.toContain('상장폐지')
    // 조건절이다 — 이 회차가 그 경우라고 하지 않는다.
    expect(t).toContain('있으면')
  })

  it('대소문자·공백이 섞여 와도 같은 이름이다', () => {
    expect(backtestShortfallSourceNote(' Bithumb ', 0)).toContain('빗썸 캔들로')
  })
})

// ★배선은 순수 함수가 못 본다★ — 「데이터 부족」 갈래가 이 함수를 부르고, **응답이
// 에코한 값과 응답의 봉수**를 넘기는지 소스로 대조한다(vitest 가 이 모달을 컴포넌트로
// 두지 않는다).
describe('「데이터 부족」 갈래가 그 줄을 실제로 그리는가 (소스 대조)', () => {
  const src = readFileSync(
    join(__dirname, '..', 'components', 'trading', 'BacktestPreviewModal.tsx'),
    'utf-8',
  )

  it('응답이 에코한 거래소와 응답의 봉수를 넘긴다', () => {
    expect(src).toContain('backtestShortfallSourceNote(result?.exchange, result?.period?.bars)')
  })

  it('모르면 줄을 안 그린다', () => {
    expect(src).toContain('{shortfallSourceNote && (')
  })

  it('기간 줄에도 거래소가 붙는다 — `ok` 갈래와 같은 꼴이 두 곳이 된다', () => {
    // 0봉이 아닌 부족(예: 12봉)에도 어느 거래소인지가 남는다.
    const dataShort = src.slice(src.indexOf('데이터 부족 — 정직한 빈 상태'), src.indexOf('정상 결과'))
    expect(dataShort).toContain("{sourceNote ? ` · ${sourceNote}` : ''}")
  })
})
