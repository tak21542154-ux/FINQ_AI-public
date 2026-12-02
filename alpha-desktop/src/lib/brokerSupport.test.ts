/**
 * brokerSupport — 화면 목록의 증권사가 백엔드에 붙을 수 있는지 판정 (2026-09-06)
 *
 * 못박는 것: 백엔드 어댑터가 0건인 유안타·KB 는 고를 수 없고, 그 사실이 화면에
 * 적힌다. 나머지 증권사·거래소는 **한 곳도 막히지 않는다**(회귀 방지).
 */
import { describe, it, expect } from 'vitest'
import { BROKERS } from '../types'
import { brokersInSub } from './brokerCatalog'
import {
  OCX_KIWOOM_ONLY_BROKER_IDS,
  UNSUPPORTED_BROKER_IDS,
  US_STOCK_NO_ADAPTER_BROKER_IDS,
  VENUE_NOT_BROKER_IDS,
  brokerSupport,
  unsupportedBrokersIn,
  unsupportedBrokersNote,
} from './brokerSupport'
import { scheduledVenueFormChoices } from './scheduledVenue'

describe('brokerSupport — 미지원 증권사', () => {
  it('유안타·KB 는 고를 수 없다 (백엔드 BROKER_MAP 0건)', () => {
    for (const id of ['yuanta', 'kb']) {
      const s = brokerSupport(id)
      expect(s.selectable).toBe(false)
      expect(s.badge).toBeTruthy()
      expect(s.text).toContain('시작되지 않고')
    }
  })

  it('되는 것과 안 되는 것을 뭉뚱그리지 않는다 — 앱키·HTS 두 방식 모두라고 적는다', () => {
    const t = brokerSupport('kb').text ?? ''
    expect(t).toContain('OpenAPI')
    expect(t).toContain('OCX')
  })

  it('대소문자·공백이 섞여도 같은 판정', () => {
    expect(brokerSupport('  YUANTA ').selectable).toBe(false)
    expect(brokerSupport('Kb').selectable).toBe(false)
  })

  it('모르는 id 는 근거 없이 막지 않는다 (§178)', () => {
    expect(brokerSupport('some_new_broker').selectable).toBe(true)
    expect(brokerSupport('').selectable).toBe(true)
    expect(brokerSupport(null).selectable).toBe(true)
    expect(brokerSupport(undefined).selectable).toBe(true)
  })

  it('막히는 것은 근거를 적어 둔 넷뿐 — 나머지 증권사·거래소는 전부 고를 수 있다', () => {
    // 2026-09-10: 삼성·미래에셋이 늘었다(㋐-4′ᵇ — 두 접속 방식이 모두 벽).
    // 2026-09-10(㋐-2ᵃ¹): 목록에 대신·NH 와 **별칭**이 들어와 목록 자체와 대조할 수
    // 없게 됐다(별칭은 `BROKERS` 에 애초에 없다). 두 가지로 갈라 못박는다 —
    //   (1) 화면에서 실제로 막히는 것은 여전히 이 넷뿐이고,
    //   (2) 막히는 것 중 근거 목록에 없는 것은 하나도 없다.
    const blocked = BROKERS.filter((b) => !brokerSupport(b.id).selectable).map((b) => b.id)
    expect(blocked.sort()).toEqual(['kb', 'mirae', 'samsung', 'yuanta'])
    for (const id of blocked) {
      expect([...UNSUPPORTED_BROKER_IDS, ...OCX_KIWOOM_ONLY_BROKER_IDS], id).toContain(id)
    }
  })

  it('PC 증권사 목록에는 nxt 가 애초에 없다 — 추가 화면은 한 픽셀도 안 바뀐다', () => {
    // 이 회차가 `nxt` 를 판정에 넣은 것은 **이미 만들어진 계좌**(폰에서 만들 수 있었다)를
    // 위해서다. PC 목록에 없으니 [증권사 추가] 화면의 그림은 그대로여야 한다.
    expect(BROKERS.some((b) => b.id === 'nxt')).toBe(false)
  })
})

describe('brokerSupport — 거래소가 증권사 칸에 들어와 있는 것 (nxt)', () => {
  it('nxt 는 고를 수 없다 (백엔드 네 표 모두 0건)', () => {
    const s = brokerSupport('nxt')
    expect(s.selectable).toBe(false)
    expect(VENUE_NOT_BROKER_IDS).toContain('nxt')
  })

  it('★유안타·KB 와 같은 문장을 쓰지 않는다★ nxt 는 「연동 대기」가 아니라 거래소다', () => {
    const venue = brokerSupport('nxt')
    const noAdapter = brokerSupport('yuanta')
    expect(venue.kind).toBe('venue')
    expect(noAdapter.kind).toBe('no_adapter')
    expect(venue.text).toContain('대체거래소')
    // 영영 오지 않을 것을 기다리게 하지 않는다 (§178)
    expect(venue.text).not.toContain('아직 연동되지')
    expect(venue.badge).not.toBe(noAdapter.badge)
  })

  /**
   * ★이 시험은 «문구» 가 아니라 «주장» 을 잰다★ 예전 시험은 「폰 앱」·「PC 화면에는
   * 아직 없습니다」라는 **글자를 못박고** 있었다. 그 사이 PC 가 실제로 그 칸을 갖게
   * 됐는데도(`scheduledVenue.ts` · `StrategyForm.tsx:1288` ·
   * `ScheduledStrategyPanel.tsx:254`) 시험은 옛 거짓말이 **그대로 있을 때만** 통과했다.
   * 그래서 이제는 안내 문구를 **고를 수 있는 값의 표와 대조한다** — 표가 다시 바뀌면
   * 이 시험이 먼저 깨져서 문구를 고치라고 알려 준다.
   */
  it('★PC 에 있는 화면을 «없다»고 하지 않는다★ PC 도 접수 거래소를 고른다', () => {
    const t = brokerSupport('nxt').text ?? ''
    // 근거: PC 등록 폼이 실제로 `nxt` 를 고르게 한다(회원 여부와 무관하게).
    expect(scheduledVenueFormChoices()).toContain('nxt')
    // 그러니 「폰으로 가라」·「PC 에는 없다」는 말이 한 글자도 남으면 안 된다.
    expect(t).not.toContain('폰 앱')
    expect(t).not.toContain('PC 화면에는 아직 없습니다')
    // 대신 고객이 PC 에서 갈 수 있는 두 자리를 그대로 가리킨다.
    expect(t).toContain('주문 접수')
    expect(t).toContain('거래소')
  })

  /* ★«회원사일 때만 보인다» 는 이제 거짓이다 (2026-09-25 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹)★
     칸은 누구에게나 뜨고 비회원이면 **막는 대신 경고**한다. 조건을 그대로 두면
     「PC 에는 그 칸이 없다」던 옛 거짓말과 같은 꼴이 된다. */
  it('★없는 조건을 적지 않는다★ 칸은 누구에게나 뜨므로 «회원사일 때» 라고 안 한다', () => {
    const t = brokerSupport('nxt').text ?? ''
    expect(scheduledVenueFormChoices()).toContain('nxt')
    expect(t).not.toContain('회원사일 때 보입니다')
    // 대신 비회원이면 무엇이 일어나는지를 그대로 적는다 — 막지 않고 말한다.
    expect(t).toContain('회원사가 아니면')
    expect(t).toContain('거절')
  })

  it('대소문자·공백이 섞여도 같은 판정', () => {
    expect(brokerSupport(' NXT ').selectable).toBe(false)
  })

  it('안내 문단은 두 사유를 뭉뚱그리지 않는다', () => {
    const note = unsupportedBrokersNote([
      { id: 'nxt', name: '넥스트레이드 (NXT)' },
      { id: 'kb', name: 'KB증권' },
    ])
    expect(note).not.toBeNull()
    expect(note!.label).toContain('넥스트레이드 (NXT) 는 증권사가 아닙니다')
    expect(note!.label).toContain('KB증권 는 아직 연동되지 않았습니다')
    expect(note!.text).toContain('선택하실 수 없습니다')
    expect(note!.text).toContain('대체거래소')
  })

  it('연동 대기만 있을 때의 문단은 종전 그대로다 (회귀 방지)', () => {
    const note = unsupportedBrokersNote([{ id: 'kb', name: 'KB증권' }])!
    expect(note.icon).toBe('🚧')
    expect(note.label).toBe('KB증권 는 아직 연동되지 않았습니다')
    expect(note.text).toBe(
      '선택하실 수 없습니다. 계좌를 등록해도 인스턴스가 시작되지 않아, '
      + '고르실 수 있는 증권사만 남겨 두었습니다. 연동되면 목록에서 바로 열립니다.',
    )
  })
})

describe('unsupportedBrokersIn / unsupportedBrokersNote', () => {
  const stockKr = brokersInSub({
    id: 'stock_kr', label: '국내', icon: '', assetClasses: ['stock'], ready: true,
  })

  it('국내주식 목록에서 못 고르는 넷을 골라낸다', () => {
    expect(unsupportedBrokersIn(stockKr).map((b) => b.id).sort())
      .toEqual(['kb', 'mirae', 'samsung', 'yuanta'])
  })

  it('안내 문단에 증권사 이름이 그대로 적힌다', () => {
    const note = unsupportedBrokersNote(stockKr)
    expect(note).not.toBeNull()
    expect(note!.label).toContain('유안타증권')
    expect(note!.label).toContain('KB증권')
    expect(note!.text).toContain('선택하실 수 없습니다')
  })

  it('미지원이 하나도 없으면 아무 말도 하지 않는다 (§178)', () => {
    const coin = brokersInSub({
      id: 'coin_spot', label: '현물', icon: '', assetClasses: ['crypto', 'spot'], ready: true,
    })
    expect(unsupportedBrokersIn(coin)).toEqual([])
    expect(unsupportedBrokersNote(coin)).toBeNull()
    expect(unsupportedBrokersNote([])).toBeNull()
  })
})

describe('brokerSupport — 표에는 있는데 어댑터 파일이 0건인 해외주식 (2026-09-10)', () => {
  it('IBKR·Schwab·TD 는 붙을 수 없다 — 백엔드 US_STOCK_NO_ADAPTER 와 같은 셋', () => {
    expect([...US_STOCK_NO_ADAPTER_BROKER_IDS].sort()).toEqual(['ibkr', 'schwab', 'tdameritrade'])
    for (const id of US_STOCK_NO_ADAPTER_BROKER_IDS) {
      const s = brokerSupport(id)
      expect(s.selectable).toBe(false)
      expect(s.kind).toBe('no_adapter_us')
      expect(s.badge).toBeTruthy()
    }
  })

  it('★유안타·KB 문장을 그대로 쓰지 않는다★ 해외주식에는 OCX 경로가 없다(§178)', () => {
    const kr = brokerSupport('kb').text ?? ''
    const us = brokerSupport('ibkr').text ?? ''
    expect(kr).toContain('OCX')
    expect(us).not.toContain('OCX')
    expect(us).not.toContain('OpenAPI')
    expect(us).toContain('Alpaca')
  })

  it('되는 해외주식은 한 곳도 막지 않는다 (회귀 방지)', () => {
    expect(brokerSupport('alpaca').selectable).toBe(true)
    expect(brokerSupport('kis_us').selectable).toBe(true)
  })

  it('PC 증권사 목록에는 이 셋이 애초에 없다 — [증권사 추가] 화면은 한 픽셀도 안 바뀐다', () => {
    for (const id of US_STOCK_NO_ADAPTER_BROKER_IDS) {
      expect(BROKERS.some((b) => b.id === id)).toBe(false)
    }
    // 그래서 목록을 훑어 만드는 안내 문단도 그대로다
    const blocked = BROKERS.filter((b) => !brokerSupport(b.id).selectable).map((b) => b.id)
    // 2026-09-10: 이 목록에 삼성·미래에셋이 늘었지만 **이 셋 때문이 아니다**(㋐-4′ᵇ).
    expect(blocked.sort()).toEqual(['kb', 'mirae', 'samsung', 'yuanta'])
    for (const id of US_STOCK_NO_ADAPTER_BROKER_IDS) expect(blocked).not.toContain(id)
  })

  it('대소문자·공백이 섞여도 같은 판정', () => {
    expect(brokerSupport(' Schwab ').selectable).toBe(false)
    expect(brokerSupport('IBKR').selectable).toBe(false)
  })
})

describe('brokerSupport — 어댑터는 있는데 닿는 곳이 없는 둘 (2026-09-10 · BACKLOG ㋐-4′ᵇ)', () => {
  it('삼성증권·미래에셋은 고를 수 없다 — 앱키 주소가 없고 OCX 는 키움 전용이다', () => {
    for (const id of OCX_KIWOOM_ONLY_BROKER_IDS) {
      const s = brokerSupport(id)
      expect(s.selectable, id).toBe(false)
      expect(s.kind, id).toBe('ocx_kiwoom_only')
      expect(s.badge, id).toBe('미연동')
    }
  })

  it('★유안타·KB 문장을 그대로 쓰지 않는다(§178)★ 이 둘은 어댑터가 «있다»', () => {
    const t = brokerSupport('samsung').text ?? ''
    // 「어댑터가 없어서」로 읽히는 유안타·KB 문장과 글자가 같으면 안 된다.
    expect(t).not.toBe(brokerSupport('kb').text)
    expect(t).toContain('OpenAPI')
    expect(t).toContain('OCX')
    expect(t).toContain('키움')
  })

  it('가장 무거운 사실을 숨기지 않는다 — 주문이 키움 계좌로 나갈 수 있다고 적는다', () => {
    expect(brokerSupport('mirae').text ?? '').toContain('키움 계좌로 나갈 수 있습니다')
  })

  it('대소문자·공백이 섞여도 같은 판정', () => {
    expect(brokerSupport(' SAMSUNG ').selectable).toBe(false)
    expect(brokerSupport('Mirae').selectable).toBe(false)
  })

  it('★목록을 넘겨 짚지 않는다★ 앱키 호스트가 살아 있는 국내주식은 한 곳도 막지 않는다', () => {
    // BRIDGE_OCX_BROKERS 에 함께 있지만 OpenAPI 호스트가 **실재하는 것을 확인한** 것들.
    // 토스(`toss`)도 여기다 — 호스트는 살아 있고 어댑터가 헤더·경로를 틀린다(㋐-2ᵃ³).
    for (const id of ['kiwoom', 'korea', 'kis', 'hantu', 'ebest', 'ls', 'db', 'toss', 'mock']) {
      expect(brokerSupport(id).selectable, id).toBe(true)
    }
  })

  it('★2026-09-10 재실측(㋐-2ᵃ¹)★ 대신증권·NH투자증권도 같은 벽이다 — 별칭까지 막는다', () => {
    // 백엔드가 같은 실측으로 «생성» 을 막았다(`STOCK_NO_ENDPOINT` · 조각 4b9239644).
    // 화면이 여전히 초록이면, 이미 만들어져 있는 그 계좌에 대해 앱이 거짓을 말한다.
    for (const id of ['daishin', 'cybos', 'nh', 'nhqv', 'samsungpop', 'miraeasset']) {
      const s = brokerSupport(id)
      expect(s.selectable, id).toBe(false)
      expect(s.kind, id).toBe('ocx_kiwoom_only')
      expect(s.badge, id).toBe('미연동')
    }
    expect(brokerSupport(' Daishin ').selectable).toBe(false)
    expect(brokerSupport('NH').selectable).toBe(false)
  })

  it('PC 증권사 목록에는 대신·NH 가 애초에 없다 — [증권사 추가] 화면은 한 픽셀도 안 바뀐다', () => {
    for (const id of ['daishin', 'cybos', 'nh', 'nhqv', 'samsungpop', 'miraeasset']) {
      expect(BROKERS.some((b) => b.id === id), id).toBe(false)
    }
    // 그래서 국내주식 안내 문단도 그대로다(넷 그대로).
    expect(unsupportedBrokersIn(brokersInSub({
      id: 'stock_kr', label: '국내', icon: '', assetClasses: ['stock'], ready: true,
    })).map((b) => b.id).sort()).toEqual(['kb', 'mirae', 'samsung', 'yuanta'])
  })

  it('안내 문단이 사유 셋을 뭉뚱그리지 않는다', () => {
    const note = unsupportedBrokersNote([
      { id: 'kb', name: 'KB증권' },
      { id: 'samsung', name: '삼성증권' },
      { id: 'mirae', name: '미래에셋증권' },
    ])!
    expect(note.label).toContain('KB증권 는 아직 연동되지 않았습니다')
    expect(note.label).toContain('삼성증권 · 미래에셋증권 는 붙을 수 있는 접속 방식이 없습니다')
    // 같은 사유의 문장을 두 번 적지 않는다.
    const t = note.text
    expect(t.split('키움 OpenAPI+ 에만 붙습니다').length - 1).toBe(1)
  })
})
