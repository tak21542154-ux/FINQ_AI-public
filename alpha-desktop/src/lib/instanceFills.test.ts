import { describe, it, expect } from 'vitest'
import {
  INSTANCE_FILLS_EMPTY, INSTANCE_FILLS_LIMIT, INSTANCE_FILLS_SCOPE_NOTE, INSTANCE_FILLS_TITLE,
  instanceFillSideLabel, instanceFillTimeText, instanceFillsAskable,
  instanceFillsReasonNote, instanceFillsState, instanceFillsThrownNote,
} from './instanceFills'
import { NETWORK_FAIL_TEXT } from './apiErrorText'

const fill = (over: Record<string, unknown> = {}) => ({
  fill_id: 'entry-1', ts: '2026-09-18T01:00:00+00:00', symbol: 'KRW-BTC',
  symbol_name: '비트코인', asset_class: 'crypto', qty: 0.01, price: 90_000_000,
  side: 'buy' as const, instance_id: 7, instance_name: '코인1', is_mock: false,
  ...over,
})

describe('물어볼 자리인가', () => {
  it('로그인 전에는 안 묻는다', () => {
    expect(instanceFillsAskable(7, false)).toBe(false)
  })
  it('백엔드 id 가 없는 로컬 계좌에는 안 묻는다', () => {
    expect(instanceFillsAskable(undefined, true)).toBe(false)
    expect(instanceFillsAskable(0, true)).toBe(false)
  })
  it('로그인하고 백엔드 id 가 있으면 묻는다 — 자산군은 안 가른다', () => {
    expect(instanceFillsAskable(7, true)).toBe(true)
  })
})

describe('「없다」와 「못 물어봤다」를 뭉치지 않는다(§178)', () => {
  it('거른 결과가 0건이어도 물어본 회는 list 다', () => {
    const s = instanceFillsState({ fills: [fill({ instance_id: 9 })] }, 7)
    expect(s.kind).toBe('list')
    if (s.kind === 'list') expect(s.rows).toEqual([])
  })
  it('응답이 없으면 unknown — 사유 문장을 쥔다', () => {
    const s = instanceFillsState(null, 7)
    expect(s.kind).toBe('unknown')
    if (s.kind === 'unknown') expect(s.note).toContain('체결이 없다는 뜻이 아닙니다')
  })
  it('fills 가 배열이 아니면 unknown', () => {
    expect(instanceFillsState({ fills: null }, 7).kind).toBe('unknown')
  })
  it('백엔드 id 를 모르면 idle — 0픽셀이다', () => {
    expect(instanceFillsState({ fills: [fill()] }, undefined).kind).toBe('idle')
  })
})

describe('이 계좌의 줄만 · 최신이 위로', () => {
  it('다른 계좌 체결은 섞지 않는다', () => {
    const s = instanceFillsState({
      fills: [fill({ fill_id: 'a', instance_id: 7 }), fill({ fill_id: 'b', instance_id: 8 })],
    }, 7)
    if (s.kind !== 'list') throw new Error('list 여야 한다')
    expect(s.rows.map((r) => r.fill_id)).toEqual(['a'])
  })
  it('최신 체결이 맨 위에 온다', () => {
    const s = instanceFillsState({
      fills: [
        fill({ fill_id: 'old', ts: '2026-09-17T01:00:00+00:00' }),
        fill({ fill_id: 'new', ts: '2026-09-18T05:00:00+00:00' }),
      ],
    }, 7)
    if (s.kind !== 'list') throw new Error('list 여야 한다')
    expect(s.rows.map((r) => r.fill_id)).toEqual(['new', 'old'])
  })
  it('원본 배열을 뒤집지 않는다(정렬이 응답을 건드리면 안 된다)', () => {
    const fills = [fill({ fill_id: 'old', ts: '2026-09-17T01:00:00+00:00' }), fill({ fill_id: 'new' })]
    instanceFillsState({ fills }, 7)
    expect(fills.map((f) => f.fill_id)).toEqual(['old', 'new'])
  })
})

describe('무엇이 «없는지» 를 먼저 말한다', () => {
  it('꼬리말은 «손으로 낸 주문» 이 빠진다고 적는다 — 남은 구멍은 그 하나다', () => {
    expect(INSTANCE_FILLS_SCOPE_NOTE).toContain('예약매매')
    expect(INSTANCE_FILLS_SCOPE_NOTE).toContain('손으로 낸 주문')
  })
  // ★봇 줄이 들어온 뒤로 «봇은 없다» 는 말은 거짓이다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ²)★
  it('꼬리말과 제목이 코인 봇을 «담는다» 고 말한다', () => {
    expect(INSTANCE_FILLS_SCOPE_NOTE).toContain('코인 봇')
    expect(INSTANCE_FILLS_SCOPE_NOTE).not.toContain('봇 청산은 이 칸에 없습니다')
    expect(INSTANCE_FILLS_TITLE).toContain('봇')
  })
  it('그래도 「체결 전부」 라고는 부르지 않는다', () => {
    expect(INSTANCE_FILLS_TITLE).not.toBe('체결')
    expect(INSTANCE_FILLS_SCOPE_NOTE).toContain('이 칸에 없습니다')
  })
  it('창(최근 N건)을 숨기지 않는다 — 「이 계좌의 전부」가 아니다', () => {
    expect(INSTANCE_FILLS_SCOPE_NOTE).toContain(String(INSTANCE_FILLS_LIMIT))
    expect(INSTANCE_FILLS_EMPTY).toContain(String(INSTANCE_FILLS_LIMIT))
  })
  it('0건 문장은 「체결이 없습니다」로 끝나지 않는다', () => {
    expect(INSTANCE_FILLS_EMPTY).toContain('안에')
  })
  it('사유를 알면 함께 적고, 모르면 괄호를 안 연다', () => {
    expect(instanceFillsReasonNote('error: 401')).toContain('(error: 401)')
    expect(instanceFillsReasonNote(null)).not.toContain('(')
  })
})

describe('줄 표기는 위 표와 같은 글자다', () => {
  it('sell 만 매도, 나머지는 매수', () => {
    expect(instanceFillSideLabel('sell')).toBe('매도')
    expect(instanceFillSideLabel('buy')).toBe('매수')
    expect(instanceFillSideLabel(null)).toBe('매수')
  })
  // ★시각은 KST 다 — 기기 시간대가 아니다(2026-09-25 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹)★
  //   체결이 «언제» 났는지는 한국거래소·거래소에서 일어난 일이라 고객 PC 의
  //   시간대와 무관하다. 그래서 아래는 **UTC 문자열을 직접** 준다 — 종전 시험처럼
  //   `new Date(2026, 8, 18, …)`(로컬)로 지으면 KST PC 에서만 통과한다.
  it('오늘 체결은 HH:MM KST, 다른 날은 MM/DD 를 함께 적는다', () => {
    const now = new Date('2026-09-18T03:00:00+00:00') // 2026-09-18 12:00 KST
    expect(instanceFillTimeText('2026-09-18T00:05:00+00:00', now)).toBe('09:05 KST')
    expect(instanceFillTimeText('2026-09-17T06:30:00+00:00', now)).toBe('09/17 15:30 KST')
  })
  it('기기 시간대가 KST 가 아니어도 같은 글자다', () => {
    // 같은 체결을 뉴욕(UTC-4) PC 에서 본다 — 종전 코드라면 「20:05」 였다.
    const now = new Date('2026-09-18T03:00:00+00:00')
    const asSeenAnywhere = instanceFillTimeText('2026-09-18T00:05:00+00:00', now)
    expect(asSeenAnywhere).toBe('09:05 KST')
  })
  it('KST 자정 언저리 — 날짜도 KST 로 가른다', () => {
    // UTC 로는 09-17 이지만 KST 로는 09-18 00:30 이다. 기기 날짜로 가르면
    // 「09/17 …」 라는 섞인 답이 나온다.
    const now = new Date('2026-09-18T03:00:00+00:00') // 09-18 12:00 KST
    expect(instanceFillTimeText('2026-09-17T15:30:00+00:00', now)).toBe('00:30 KST')
  })
  it('못 읽히는 시각은 지어내지 않는다', () => {
    expect(instanceFillTimeText('')).toBe('')
    expect(instanceFillTimeText('그냥 글자')).toBe('')
  })
})

// 던져진 예외 — 고객이 읽는 것은 JSON 도 영어도 아니다 (2026-09-19 조각 ᵝ¹ᵅ¹ᵃ)
//
// ★지어낸 문제가 아니다★ 「체결」 탭은 `catch` 에서 사유를 손수
//   `error: ${err.message}` 로 지어 넘겼고, 그 함수는 받은 것을 **괄호에 그대로**
//   넣는다. `apiFetch` 가 던지는 말은 `<경로> → <상태코드>: <본문>` 이라 고객이
//   읽은 것은 내부 경로와 JSON 이었다.
describe('instanceFillsThrownNote — 던져진 예외를 고객 말로 옮긴다', () => {
  const thrown = (m: string) => new Error(m)

  it('서버가 준 사유만 싣는다 — 내부 경로·상태코드·JSON 껍데기는 버린다', () => {
    const t = instanceFillsThrownNote(
      thrown('/api/orders/recent-fills → 500: {"detail":"체결 조회가 실패했습니다"}'),
    )
    expect(t).toContain('체결 조회가 실패했습니다')
    expect(t).not.toContain('{')
    expect(t).not.toContain('/api/')
    expect(t).not.toContain('error:')
  })

  it('서버에 닿지 못한 회는 영어를 안 보여 준다', () => {
    const t = instanceFillsThrownNote(thrown('Failed to fetch'))
    expect(t).not.toContain('Failed to fetch')
    expect(t).toContain(NETWORK_FAIL_TEXT)
  })

  it('★「체결이 없다」로 읽히지 않는다★ 앞 문장은 종전과 한 글자도 같다', () => {
    expect(instanceFillsThrownNote(thrown('Failed to fetch')))
      .toContain(instanceFillsReasonNote(null))
  })

  it('사유가 없으면 사유 자리를 통째로 뺀다 — 지어내지 않는다(§178)', () => {
    expect(instanceFillsThrownNote(thrown(''))).toBe(instanceFillsReasonNote(null))
    expect(instanceFillsThrownNote(null)).toBe(instanceFillsReasonNote(null))
  })
})

// 「체결」 탭도 «제 사본» 으로 되돌아가지 못하게 못질한다 — 소스를 직접 센다.
describe('「체결」 탭은 사유를 손수 짓지 않는다', () => {
  it('`error: ${err.message}` 를 지어 넘기는 자리가 0곳이다', async () => {
    const { readFileSync } = await import('node:fs')
    const { resolve } = await import('node:path')
    const src = readFileSync(
      resolve(__dirname, '../components/trading/PortfolioPanel.tsx'), 'utf-8',
    )
    expect(src).toContain('instanceFillsThrownNote(err)')  // ★범위를 먼저 잰다★
    expect(src).not.toContain('`error: ${err.message}`')
  })
})
