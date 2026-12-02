// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
//   띄우면 파일당 환경 준비만 수 초가 붙어 그대로 커밋 게이트 시간이 된다
//   (2026-09-20 실측: 같은 꼴 여덟 파일 48.2s → 25.8s · environment 148.3s → 53ms).
import { describe, it, expect } from 'vitest'
import {
  orderPanelClosedNotice, ORDER_CLOSED_TITLE, ORDER_CLOSED_TAIL,
  pendingActionsClosedNotice, PENDING_CLOSED_TITLE, PENDING_CLOSED_TAIL,
} from './orderPanelClosed'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const NOW = new Date('2026-09-16T20:52:00+09:00')

/** 운영이 실제로 준 값(2026-09-16 19:5x KST · api.krai.co.kr — BACKLOG 기록). */
const KR_CLOSED = {
  is_open: false,
  label: '장 마감 (다음 개장 09/17 09:00)',
  next_open: '2026-09-17T09:00:00+09:00',
  schedule: '평일 09:00~15:30 (KST)',
  caveat: '',
}

describe('orderPanelClosedNotice — 누르기 전에 말한다', () => {
  it('장이 닫혀 있으면 제목·시각·계좌별 단서를 준다', () => {
    const n = orderPanelClosedNotice(KR_CLOSED, NOW)
    expect(n).not.toBeNull()
    expect(n!.title).toBe(ORDER_CLOSED_TITLE)
    expect(n!.when).toContain('장 마감 (다음 개장 09/17 09:00)')
    expect(n!.when).toContain('뒤 개장')
    expect(n!.tail).toBe(ORDER_CLOSED_TAIL)
  })

  it('장이 열려 있으면 아무 말도 하지 않는다 — 상시 배너는 화면만 시끄럽다', () => {
    expect(orderPanelClosedNotice({ ...KR_CLOSED, is_open: true, label: '정규장' }, NOW)).toBeNull()
  })

  it('세션을 못 받았으면 지어내지 않는다(§178)', () => {
    expect(orderPanelClosedNotice(null, NOW)).toBeNull()
    expect(orderPanelClosedNotice(undefined, NOW)).toBeNull()
  })

  it('닫혔다는 것 말고 할 말이 없으면 빈 상자를 띄우지 않는다', () => {
    expect(orderPanelClosedNotice({ ...KR_CLOSED, label: '   ' }, NOW)).toBeNull()
  })

  it('개장이 30분 안이면 강조한다 — 5분 뒤 열리는 줄 모르고 창을 닫는 것이 가장 아깝다', () => {
    const soon = new Date('2026-09-17T08:45:00+09:00')
    expect(orderPanelClosedNotice(KR_CLOSED, soon)!.imminent).toBe(true)
    expect(orderPanelClosedNotice(KR_CLOSED, NOW)!.imminent).toBe(false)
  })

  it('개장 시각이 지났으면 남은 시간을 지어내지 않고 서버 문구만 둔다', () => {
    const after = new Date('2026-09-17T09:01:00+09:00')
    const n = orderPanelClosedNotice(KR_CLOSED, after)!
    expect(n.when).toBe('장 마감 (다음 개장 09/17 09:00)')
    expect(n.imminent).toBe(false)
  })

  it('next_open 이 없어도(구버전 백엔드) 닫혔다는 말은 한다', () => {
    const n = orderPanelClosedNotice({ ...KR_CLOSED, next_open: null }, NOW)!
    expect(n.when).toBe('장 마감 (다음 개장 09/17 09:00)')
  })

  it('서버가 붙인 단서는 지우지 않고 그대로 옮긴다', () => {
    const n = orderPanelClosedNotice({ ...KR_CLOSED, caveat: '임시공휴일은 반영하지 못합니다.' }, NOW)!
    expect(n.caveat).toBe('임시공휴일은 반영하지 못합니다.')
    expect(orderPanelClosedNotice(KR_CLOSED, NOW)!.caveat).toBeNull()
  })

  it('미국장 문구도 그대로 옮긴다 — KRX 시간표로 다시 계산하지 않는다', () => {
    const us = {
      is_open: false,
      label: '장 마감 (다음 개장 한국시간 09/16 22:30)',
      next_open: '2026-09-16T22:30:00+09:00',
      schedule: '평일 22:30~05:00 (KST)',
      caveat: '',
    }
    expect(orderPanelClosedNotice(us, NOW)!.when).toContain('한국시간 09/16 22:30')
  })

  it('★실계좌에 「예약주문으로 접수된다」고 단정하지 않는다★ — 모의 패널 문구를 옮기면 거짓이 된다', () => {
    expect(ORDER_CLOSED_TAIL).not.toContain('예약주문')
    expect(ORDER_CLOSED_TAIL).toContain('증권사 정책')
  })
})

describe('OrderPanel 이 실제로 이 판정을 쓴다', () => {
  // 순수 함수만 재면 '만들었지만 아무도 안 쓴다' 를 놓친다 — 실제로 CryptoExchangeModal 이
  // 그렇게 고아가 되어 BACKLOG 에 올라 있다. 배선 자체를 소스로 못 박는다.
  const src = readFileSync(resolve(__dirname, '../components/trading/OrderPanel.tsx'), 'utf-8')

  it('주문 패널이 orderPanelClosedNotice 를 부른다', () => {
    expect(src).toContain('orderPanelClosedNotice(marketSession)')
  })

  it('장 상태를 백엔드에 묻는다 — 화면이 요일·시각으로 다시 계산하지 않는다', () => {
    expect(src).toContain('fetchMarketSession(sessionMarket)')
    expect(src).toContain("isUsStock ? 'us_stock' : 'kr_stock'")
  })

  it('주문 버튼을 잠그지 않는다 — 시간외·예약을 쓰는 고객까지 막게 된다', () => {
    expect(src).not.toContain('closedNotice && (submitting')
    expect(src).not.toMatch(/disabled=\{[^}]*closedNotice/)
  })
})

describe('DerivativesOrderPanel 도 이 판정을 쓴다 — 파생은 시간표가 «다르다»', () => {
  const src = readFileSync(resolve(__dirname, '../components/trading/DerivativesOrderPanel.tsx'), 'utf-8')

  it('선물옵션 패널이 orderPanelClosedNotice 를 부른다', () => {
    expect(src).toContain('orderPanelClosedNotice(marketSession)')
    expect(src).toContain('closedNotice.when')
  })

  it('★kr_stock 을 묻지 않는다★ 그러면 15:30~15:45 열린 파생장에 「장 마감」이라고 적는다', () => {
    expect(src).toContain("isOption ? 'kr_options' : 'kr_futures'")
    expect(src).not.toContain("'kr_stock'")
  })

  it('장 상태를 백엔드에 묻는다 — 화면이 요일·시각으로 다시 계산하지 않는다', () => {
    expect(src).toContain('fetchMarketSession(sessionMarket)')
    // 시간표 숫자를 화면이 들고 있으면 두 벌이 된다(주석 속 15:45 는 사유 설명이다).
    expect(src).not.toMatch(/const\s+\w*(CLOSE|OPEN)\w*\s*=\s*\d/)
  })

  it('주문 버튼을 잠그지 않는다 — 접수 여부는 증권사가 정한다', () => {
    expect(src).not.toMatch(/disabled=\{[^}]*closedNotice/)
  })

  it('실주문 미전송 배너를 대신하지 않는다 — 다른 사실이라 둘 다 서 있어야 한다', () => {
    // ★2026-09-20 문구가 이 파일에서 `liveOrderBlockedNotice` 로 옮겨 갔다★
    // 종전 배너는 「실주문 미검증(구조/조회 단계) — 실키 연동 후 주문이 전송됩니다」
    // 였는데, `_LIVE_ORDER_ENABLED` 는 키와 무관한 모듈 상수라 그 뒷말이 거짓이었다.
    // 여기가 지키려는 사실은 그대로다 — 장 마감 안내가 그 배너를 **대신하지 않는다.**
    expect(src).toContain('manualOrderLiveOrderBlockedNotice')
    expect(src).toContain('{liveBlocked.mark} {liveBlocked.text}')
  })
})

describe('파생 세션 응답을 그대로 옮긴다 — 15:45 를 여기서 다시 세지 않는다', () => {
  /** 백엔드 `market_hours.KR_DERIVATIVES` 가 주는 꼴(`_CAVEAT_KRD` 포함). */
  const KRF_CLOSED = {
    is_open: false,
    label: '장 마감 (다음 개장 09/17 09:00)',
    next_open: '2026-09-17T09:00:00+09:00',
    schedule: '평일 09:00~15:45 (KST)',
    caveat: '국내 선물·옵션은 최종거래일 등 종목에 따라 거래종료 시각이 다를 수 있습니다 — 정규장 시간표만 반영합니다.',
  }

  it('만기·최종거래일 단서를 지우지 않는다(§178)', () => {
    const n = orderPanelClosedNotice(KRF_CLOSED, NOW)!
    expect(n.caveat).toContain('최종거래일')
  })

  it('15:35 에는 «열려 있다» 고 온 응답에 아무 말도 덧붙이지 않는다', () => {
    const open = { ...KRF_CLOSED, is_open: true, label: '정규장 (09:00~15:45)' }
    expect(orderPanelClosedNotice(open, new Date('2026-09-17T15:35:00+09:00'))).toBeNull()
  })
})

// ── 조각 ᵒᵐᶜ-b¹ — 미체결 표의 [정정]·[취소] ────────────────────────────────────
describe('pendingActionsClosedNotice — 취소하러 온 고객을 말리지 않는다', () => {
  it('장이 닫혀 있으면 «막지 않는다» 고 적는다 — 옆 칸과 다른 말이어야 한다', () => {
    const n = pendingActionsClosedNotice(KR_CLOSED, NOW)
    expect(n).not.toBeNull()
    expect(n!.title).toBe(PENDING_CLOSED_TITLE)
    // 매수·매도 쪽 제목을 그대로 쓰면 고치려던 오해가 그대로 남는다.
    expect(n!.title).not.toBe(ORDER_CLOSED_TITLE)
    expect(n!.when).toContain('장 마감 (다음 개장 09/17 09:00)')
    expect(n!.when).toContain('뒤 개장')
    expect(n!.tail).toBe(PENDING_CLOSED_TAIL)
  })

  it('★§178★ 「접수된다」고 단정하지 않는다 — 받는 쪽은 키움이다', () => {
    const n = pendingActionsClosedNotice(KR_CLOSED, NOW)!
    expect(n.tail).toContain('증권사가 정하고')
    expect(n.tail).not.toContain('반드시')
    // 아는 것(이 앱이 막지 않는다)과 모르는 것(증권사 판단)이 둘 다 서 있어야 한다.
    expect(n.tail).toContain('사유가 이 화면에 그대로 표시됩니다')
  })

  it('옆 주문 패널의 「장 마감」이 무엇에 대한 말인지 가려 준다', () => {
    const n = pendingActionsClosedNotice(KR_CLOSED, NOW)!
    expect(n.tail).toContain('매수·매도')
  })

  it('장이 열려 있으면 아무 말도 하지 않는다', () => {
    expect(pendingActionsClosedNotice({ ...KR_CLOSED, is_open: true, label: '정규장' }, NOW)).toBeNull()
  })

  it('세션을 못 받았으면(null) 종전 화면 그대로다 — 지어내지 않는다', () => {
    expect(pendingActionsClosedNotice(null, NOW)).toBeNull()
    expect(pendingActionsClosedNotice(undefined, NOW)).toBeNull()
  })

  it('닫혔다는 것만 알고 할 말이 없으면 빈 상자를 띄우지 않는다', () => {
    expect(pendingActionsClosedNotice({ ...KR_CLOSED, label: '   ' }, NOW)).toBeNull()
  })

  it('다음 개장 시각이 이미 지났으면 남은 시간을 지어내지 않는다', () => {
    const n = pendingActionsClosedNotice(KR_CLOSED, new Date('2026-09-17T09:30:00+09:00'))!
    expect(n.when).toBe('장 마감 (다음 개장 09/17 09:00)')
    expect(n.when).not.toContain('뒤 개장')
  })

  it('서버가 붙인 단서(임시공휴일 등)를 지우지 않는다', () => {
    const n = pendingActionsClosedNotice({ ...KR_CLOSED, caveat: '임시공휴일 지정 가능성' }, NOW)!
    expect(n.caveat).toBe('임시공휴일 지정 가능성')
  })
})

describe('미체결 표(PortfolioPanel)의 배선', () => {
  const src = readFileSync(resolve(__dirname, '../components/trading/PortfolioPanel.tsx'), 'utf-8')

  it('옆 칸과 같은 진실원본을 쓴다 — 요일·시각으로 다시 계산하지 않는다', () => {
    expect(src).toContain("fetchMarketSession('kr_stock')")
    expect(src).toContain('pendingActionsClosedNotice(marketSession')
  })

  it('[정정]·[취소] 버튼을 잠그지 않는다 — 문구만 붙였다', () => {
    expect(src).not.toMatch(/disabled=\{[^}]*pendingClosed/)
  })

  it('창이 가려지면 폴링을 멈춘다 — 저사양 PC', () => {
    expect(src).toContain('setVisibleInterval(load, 60_000)')
  })
})
