/**
 * 코인 봇 패널의 「오늘 잡은 신호」 한 줄 — 리포트와 같은 말을 하고,
 * 모르는 회에는 0 이라고 말하지 않는다(§178).
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { sniperSignalsTodayNote } from './sniperSignalsToday'

describe('sniperSignalsTodayNote', () => {
  it('못 읽은 회·옛 백엔드에는 줄을 그리지 않는다(§178)', () => {
    // ★이것이 이 줄의 핵심이다★ 운영에는 이 칸을 안 싣는 백엔드가 아직 있다.
    // 「0회 — 조건을 통과한 종목이 없었습니다」로 적으면 «못 물어봤다» 를
    // «없었다» 로 바꿔 말하는 꼴이다.
    expect(sniperSignalsTodayNote(undefined)).toBeNull()
    expect(sniperSignalsTodayNote(null)).toBeNull()
    expect(sniperSignalsTodayNote({})).toBeNull()
    expect(sniperSignalsTodayNote({ signals_today: undefined })).toBeNull()
    expect(sniperSignalsTodayNote({ signals_today: NaN })).toBeNull()
    // 숫자가 아닌 값이 와도 0 으로 바꿔 말하지 않는다.
    expect(sniperSignalsTodayNote({ signals_today: '3' } as never)).toBeNull()
  })

  it('잡은 것이 없던 회는 그 사실을 적는다 — 리포트와 같은 문장', () => {
    expect(sniperSignalsTodayNote({ signals_today: 0, signal_symbols_today: [] })).toBe(
      '신호 포착 0회 — 설정한 조건을 통과한 종목이 없었습니다',
    )
  })

  it('종목을 셋까지 늘어놓고 나머지는 센다 — 코인 봇 규약 그대로', () => {
    expect(
      sniperSignalsTodayNote({ signals_today: 2, signal_symbols_today: ['BTC/USDT', 'ETH/USDT'] }),
    ).toBe('신호 포착 2회 (BTC/USDT, ETH/USDT)')
    expect(
      sniperSignalsTodayNote({
        signals_today: 9,
        signal_symbols_today: ['BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'XRP/USDT', 'DOGE/USDT'],
      }),
    ).toBe('신호 포착 9회 (BTC/USDT, ETH/USDT, SOL/USDT 외 2건)')
  })

  it('종목 이름이 비면 빈 괄호를 안 내보낸다', () => {
    expect(sniperSignalsTodayNote({ signals_today: 3 })).toBe('신호 포착 3회')
    expect(sniperSignalsTodayNote({ signals_today: 3, signal_symbols_today: [] })).toBe('신호 포착 3회')
    expect(sniperSignalsTodayNote({ signals_today: 3, signal_symbols_today: ['', '  '] })).toBe(
      '신호 포착 3회',
    )
    // 배열이 아닌 값이 와도 터지지 않는다.
    expect(sniperSignalsTodayNote({ signals_today: 3, signal_symbols_today: 'BTC' as never })).toBe(
      '신호 포착 3회',
    )
  })

  it('종목 이름의 앞뒤 빈칸은 걷고, 빈 것만 버린다', () => {
    expect(
      sniperSignalsTodayNote({ signals_today: 1, signal_symbols_today: ['  BTC/USDT  ', ''] }),
    ).toBe('신호 포착 1회 (BTC/USDT)')
  })
})

describe('봇 패널이 그 줄을 실제로 그린다', () => {
  // ★칸만 만들고 읽는 자리를 안 두는 일을 막는다★ 직전 회차가 백엔드에 칸 둘을
  //   만들고 화면이 0곳이었던 그 결함이 이 항목의 시작이었다.
  const pc = readFileSync(
    join(__dirname, '..', 'components', 'trading', 'WildSniperPanel.tsx'),
    'utf-8',
  )

  it('PC 패널이 이 판정을 부르고 그 값을 그린다', () => {
    // ★경로를 «import 꼴» 그대로 적지 않는다★ `scripts/check_tracked_imports.py` 가
    //   `from '…'` 을 정규식으로 줍는데, 시험 안의 이 글자를 실제 import 로 읽고
    //   시험 파일 기준으로 풀어 「없는 경로」로 신고한다(거짓 양성).
    expect(pc).toContain('{ sniperSignalsTodayNote }')
    expect(pc).toContain('../../lib/sniperSignalsToday')
    expect(pc).toContain('const signalsNote = sniperSignalsTodayNote(stats)')
    expect(pc).toMatch(/\{signalsNote && \(/)
    expect(pc).toContain('🔔 {signalsNote}')
  })
})

describe('「0회」가 어느 구간을 두고 하는 말인지 적는다(§178)', () => {
  // ★고객이 겪던 것★ 이 셈은 봇을 다시 시작하면 0 으로 돌아간다(백엔드
  //   `SniperStats.signals_since` 머리말 — 새 봇의 `stats` 는 전부 0 이고 자정 루프는
  //   멈춘 동안 돌지 않는다). 그래서 낮에 [정지]→[시작] 한 고객의 패널은 몇 시간 전에
  //   실제로 잡힌 신호를 「설정한 조건을 통과한 종목이 없었습니다」로 적었다.

  it('시작 시각이 오면 그 구간을 적는다', () => {
    expect(
      sniperSignalsTodayNote({
        signals_today: 0,
        signal_symbols_today: [],
        signals_since: '2026-09-27T05:32:00+00:00',
      }),
    ).toBe('신호 포착 0회 — 09/27 14:32 KST 부터 설정한 조건을 통과한 종목이 없었습니다')
  })

  it('시간대가 안 붙은 서버 값도 UTC 로 읽는다 — 9시간 어긋난 값을 찍지 않는다', () => {
    expect(
      sniperSignalsTodayNote({ signals_today: 0, signals_since: '2026-09-27 05:32:00' }),
    ).toContain('09/27 14:32 KST 부터')
  })

  it('★그 칸을 안 싣는 옛 백엔드는 종전 문장 그대로다★ 구간을 지어내지 않는다', () => {
    // 운영은 이 글을 쓰는 지금 `bca2b415` 라 이 갈래가 실제로 닿는다.
    expect(sniperSignalsTodayNote({ signals_today: 0 })).toBe(
      '신호 포착 0회 — 설정한 조건을 통과한 종목이 없었습니다',
    )
    expect(sniperSignalsTodayNote({ signals_today: 0, signals_since: null })).toBe(
      '신호 포착 0회 — 설정한 조건을 통과한 종목이 없었습니다',
    )
    // 날짜로 읽히지 않는 값도 마찬가지다 — 못 읽은 것을 적지 않는다.
    expect(sniperSignalsTodayNote({ signals_today: 0, signals_since: '어제' })).toBe(
      '신호 포착 0회 — 설정한 조건을 통과한 종목이 없었습니다',
    )
  })

  it('잡은 것이 있는 회는 리포트와 같은 글자 그대로다 — 구간을 안 덧붙인다', () => {
    // «없었다» 고 단언하는 자리가 아니므로 문장을 늘리지 않는다(리포트와 같은 말).
    expect(
      sniperSignalsTodayNote({
        signals_today: 2,
        signal_symbols_today: ['BTC/USDT', 'ETH/USDT'],
        signals_since: '2026-09-27T05:32:00+00:00',
      }),
    ).toBe('신호 포착 2회 (BTC/USDT, ETH/USDT)')
  })
})
