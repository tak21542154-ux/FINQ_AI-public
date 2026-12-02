/**
 * mockPersistedAsset — 멎은 모의투자 계좌의 «마지막으로 잰» 평가금액을 읽는 판정.
 *
 * 고객 쪽 사실: [정지] 한 모의 계좌의 평가금액 칸이 종전에는 늘 「아직 받지
 * 못했습니다」였다. 서버는 그 값을 `config['mock_state'].snapshots` 로 이미 보내고
 * 있었다 — 이 시험은 «읽되, 지금 값이라고 말하지 않는다» 를 못질한다.
 */
import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, it, expect } from 'vitest'
import {
  mockPersistedAsset,
  mockAssetAsOfText,
  mockPersistedAssetNote,
  mockAssetAsOfAfterSync,
} from './mockPersistedAsset'

const snap = (over: Record<string, unknown> = {}) => ({
  ts: '2026-09-17T06:30:00+00:00',
  total_asset: 10_450_000,
  balance: 4_450_000,
  stock_value: 6_000_000,
  pnl: 450_000,
  realized_pnl: 0,
  partial: false,
  ...over,
})

const row = (over: Record<string, unknown> = {}) => ({
  is_mock: true,
  asset_class: 'stock',
  config: { mock_state: { snapshots: [snap()] } },
  ...over,
})

describe('mockPersistedAsset — 읽는가', () => {
  it('멎은 국내주식 모의 계좌의 마지막 봉을 금액+시각 한 벌로 읽는다', () => {
    expect(mockPersistedAsset(row())).toEqual({
      totalAsset: 10_450_000,
      asOf: '2026-09-17T06:30:00+00:00',
    })
  })

  it('봉이 여럿이면 가장 나중 것을 읽는다', () => {
    const r = row({
      config: {
        mock_state: {
          snapshots: [
            snap({ ts: '2026-09-15T01:00:00+00:00', total_asset: 9_000_000 }),
            snap({ ts: '2026-09-17T06:30:00+00:00', total_asset: 10_450_000 }),
          ],
        },
      },
    })
    expect(mockPersistedAsset(r)?.totalAsset).toBe(10_450_000)
  })

  it('마지막 봉이 칸을 흘렸으면 그 앞의 온전한 봉으로 물러난다', () => {
    const r = row({
      config: {
        mock_state: {
          snapshots: [
            snap({ ts: '2026-09-15T01:00:00+00:00', total_asset: 9_000_000 }),
            snap({ ts: null }),
          ],
        },
      },
    })
    expect(mockPersistedAsset(r)?.totalAsset).toBe(9_000_000)
  })

  it('0원도 «잰 값» 이다 — 버리지 않는다', () => {
    const r = row({ config: { mock_state: { snapshots: [snap({ total_asset: 0 })] } } })
    expect(mockPersistedAsset(r)?.totalAsset).toBe(0)
  })

  // ★코인 모의도 원화 계좌다(2026-09-18 · 백엔드 소스로 셌다)★
  //   `PaperCryptoBroker` 는 `MockBroker` 하위라 `dump_state` 를 그대로 물려받고,
  //   서버의 영속화 갈래는 `hasattr(broker,'dump_state')` 하나만 본다 — 즉 코인 모의
  //   계좌에도 `mock_state.snapshots` 가 **실제로 실려 온다.** 그 값의 통화는
  //   `MARKETS['crypto']`(원화마켓 · `currency` 키 없음 → `DEFAULT_CURRENCY='KRW'`)라
  //   화면의 원화 칸과 같다. 종전에는 그 값을 받아 놓고 버렸다.
  it('멎은 코인 모의 계좌도 읽는다 — 원화마켓이라 같은 칸이다', () => {
    expect(mockPersistedAsset(row({ asset_class: 'crypto' }))).toEqual({
      totalAsset: 10_450_000,
      asOf: '2026-09-17T06:30:00+00:00',
    })
  })
})

describe('mockPersistedAsset — 안 읽는 자리(§178)', () => {
  it('실계좌는 0곳이다 — 이 장부는 모의 계좌에만 있다', () => {
    expect(mockPersistedAsset(row({ is_mock: false }))).toBeNull()
  })

  // ★달러 자산군은 «올 값도 없다»★ `KisOverseasBroker`·`AlpacaBroker`·CCXT 어댑터에는
  //   `dump_state` 가 없어 서버가 `mock_state` 를 아예 안 쓴다(백엔드 전수 grep — 정의는
  //   `MockBroker`·`KiwoomBridgeBroker` 둘뿐). 설령 실려 오더라도 원화 숫자라 달러 칸에
  //   섞이면 안 된다. 자산군을 모르는 행도 원화로 단정하지 않는다.
  it('원화가 아닌 자산군·모르는 자산군은 안 읽는다 — 달러 칸에 원화가 섞인다', () => {
    for (const ac of ['us_stock', 'spot', 'futures', 'kr_futures', '', undefined]) {
      expect(mockPersistedAsset(row({ asset_class: ac }))).toBeNull()
    }
  })

  it('시각이 없으면 금액도 버린다 — 언제 잰 값인지 모르는 숫자는 안 세운다', () => {
    const r = row({ config: { mock_state: { snapshots: [snap({ ts: '  ' })] } } })
    expect(mockPersistedAsset(r)).toBeNull()
  })

  it('금액이 수가 아니면 버린다', () => {
    const r = row({ config: { mock_state: { snapshots: [snap({ total_asset: null })] } } })
    expect(mockPersistedAsset(r)).toBeNull()
  })

  it('반쪽 평가(partial)는 건너뛴다 — 빠진 종목이 줄어든 잔고로 읽힌다', () => {
    const r = row({ config: { mock_state: { snapshots: [snap({ partial: true })] } } })
    expect(mockPersistedAsset(r)).toBeNull()
  })

  it('되돌린 계좌는 서버가 `mock_state` 를 지운다 — 그러면 읽을 것이 없다', () => {
    expect(mockPersistedAsset(row({ config: {} }))).toBeNull()
    expect(mockPersistedAsset(row({ config: null }))).toBeNull()
    expect(mockPersistedAsset(row({ config: { mock_state: { snapshots: [] } } }))).toBeNull()
  })
})

describe('mockPersistedAssetNote — 지금 값이라고 말하지 않는다', () => {
  it('언제 잰 값인지와 고객이 할 일([시작])을 같이 말한다', () => {
    const note = mockPersistedAssetNote('2026-09-17T06:30:00+00:00')
    expect(note).toContain('마지막으로 잰 평가금액')
    expect(note).toContain('지금 값이 아닙니다')
    expect(note).toContain('[시작]')
  })

  it('«동기화가 끝나면» 이라고 하지 않는다 — 멎은 계좌는 동기화 대상이 아니다', () => {
    expect(mockPersistedAssetNote('2026-09-17T06:30:00+00:00')).not.toContain('동기화')
  })

  it('못 읽는 시각은 지어내지 않고 원문 그대로 둔다', () => {
    expect(mockAssetAsOfText('언제인지모름')).toBe('언제인지모름')
  })
})

describe('mockAssetAsOfText — 그 시각은 KST 다 (기기 시간대가 아니다)', () => {
  // ★지어낸 문제가 아니다 — 이 결함이 실제로 났다(2026-09-25 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹)★
  //   종전 글자는 `new Date(asOf).getHours()` 라 **기기 시간대**였고 시간대 표기가
  //   0글자였다. 이 봉은 서버가 `datetime.now(timezone.utc)` 로 찍는다
  //   (`adapters/mock_broker._record_snapshot`) — 즉 UTC 다.
  it('UTC 06:30 은 15:30 KST 로, 시간대까지 적어서 적는다', () => {
    expect(mockAssetAsOfText('2026-09-17T06:30:00+00:00')).toBe('26/09/17 15:30 KST')
  })

  it('시간대가 안 붙은 값도 UTC 로 읽는다 — 기기 로컬로 오해하면 9시간 어긋난다', () => {
    // 서버 컬럼이 naive `TIMESTAMP` 인 자리가 있어 offset 이 빠질 수 있다.
    expect(mockAssetAsOfText('2026-09-17T06:30:00')).toBe('26/09/17 15:30 KST')
  })

  it('해(年)를 적는다 — 멎은 모의 계좌는 해를 넘겨 그대로 있을 수 있다', () => {
    expect(mockAssetAsOfText('2025-12-31T16:00:00+00:00')).toBe('26/01/01 01:00 KST')
  })

  it('고객이 읽는 한 줄에 그 시간대가 그대로 실린다', () => {
    const note = mockPersistedAssetNote('2026-09-17T06:30:00+00:00')
    expect(note).toContain('26/09/17 15:30 KST')
    expect(note).toContain('KST')
  })

  it('산술을 이 파일에 베끼지 않았다 — 시각 한 벌(`kstStampLabel`)을 부른다', () => {
    // 같은 계좌를 두 앱으로 보는 고객이 다른 글자를 읽지 않게 하는 자리다.
    const src = readFileSync(join(__dirname, 'mockPersistedAsset.ts'), 'utf-8')
    expect(src).toContain("import { kstStampLabel } from './scheduledFailAt'")
    // 설명 글이 규칙을 떨어뜨리지 않게 주석을 벗기고 본다(머리말이 옛 산술을 인용한다).
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    expect(code).not.toContain('getHours()')
    expect(code).not.toContain('getMonth()')
  })
})

describe('mockAssetAsOfAfterSync — 지금 값이 온 뒤에는 옛 봉을 거둔다', () => {
  const asOf = '2026-09-17T06:30:00+00:00'

  it('스냅샷이 평가금액을 실어 오면 꼬리말을 거둔다(방금 [시작] 한 계좌)', () => {
    expect(mockAssetAsOfAfterSync(asOf, 10_450_000)).toBeUndefined()
  })

  it('0원도 «받은 값» 이다 — 빈 계좌를 옛 봉으로 되돌리지 않는다', () => {
    expect(mockAssetAsOfAfterSync(asOf, 0)).toBeUndefined()
  })

  it('금액을 못 받은 회(undefined·null)는 한 글자도 안 바꾼다', () => {
    expect(mockAssetAsOfAfterSync(asOf, undefined)).toBe(asOf)
    expect(mockAssetAsOfAfterSync(asOf, null)).toBe(asOf)
  })

  it('쥐고 있던 것이 없으면 어느 회에도 새로 짓지 않는다', () => {
    expect(mockAssetAsOfAfterSync(undefined, 10_450_000)).toBeUndefined()
    expect(mockAssetAsOfAfterSync(undefined, undefined)).toBeUndefined()
  })
})
