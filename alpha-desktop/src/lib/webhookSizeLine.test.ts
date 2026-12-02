/**
 * webhookSizeLine — 웹훅 카드의 💵 1회 투입 사이즈 줄.
 *
 * ★무엇을 지키는가★
 *   ⑴ 물타기를 **안 쓴** 웹훅에도 한 신호에 나가는 돈이 뜬다(그게 결함이었다).
 *   ⑵ 물타기가 **도는** 회에는 「1차」라 적어 총액으로 읽히지 않는다.
 *   ⑶ 숫자 꼴을 새로 짓지 않는다 — 🪜 줄(`webhookDcaPlan`)과 **같은 함수**를 쓴다.
 *   ⑷ 없는 값에 0원을 적지 않는다(§178).
 *   ⑸ 상수를 뺀 뒤에도 기존 두 문장(`webhookDcaListGateNote`·`webhookDcaListTotalNote`)의
 *     출력이 한 글자도 안 바뀐다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { webhookSizeLineNote, webhookSizeLineShort } from './webhookSizeLine'
import {
  WEBHOOK_RETOKEN_COST,
  webhookDcaListGateNote,
  webhookDcaListTotalNote,
  webhookDcaListTotalShort,
} from './webhookDcaPlan'
import { scheduledSizeText } from '../api/backend'

const PANEL = resolve(__dirname, '../components/webhooks/WebhookPanel.tsx')
const WHITELIST = resolve(__dirname, '../../../alpha-backend/app/api/routes/marketplace.py')
const ENGINE = resolve(__dirname, '../../../alpha-backend/app/engine/scheduled_strategy_engine.py')

/** 폼 기본값으로 만든 웹훅 — ‹차수 물타기(DCA) 사용› 은 **끔**이라 dca_* 가 없다. */
const PLAIN = {
  entry_size_type: 'krw',
  entry_size_value: 500000,
  asset_class: 'stock',
}

describe('webhookSizeLineShort — 물타기를 안 쓴 웹훅', () => {
  it('국내주식 원화 금액을 그대로 적는다', () => {
    expect(webhookSizeLineShort(PLAIN)).toBe('1회 500,000원')
  })

  it('해외주식은 달러 꼴이다 — 원화로 적지 않는다', () => {
    expect(webhookSizeLineShort({ entry_size_type: 'usdt', entry_size_value: 1000, asset_class: 'us_stock' }))
      .toBe('1회 $1,000.00')
  })

  it('국내 파생의 계약 수는 금액으로 환산하지 않는다', () => {
    expect(webhookSizeLineShort({ entry_size_type: 'shares', entry_size_value: 3, asset_class: 'kr_futures' }))
      .toBe('1회 3계약')
  })

  it('잔고 %는 금액을 모른 채 % 그대로 적는다', () => {
    expect(webhookSizeLineShort({ entry_size_type: 'percent_balance', entry_size_value: 20, asset_class: 'us_stock' }))
      .toBe('1회 잔고 20%')
  })

  it('차수가 1 이면 물타기가 없다 — 「1회」다', () => {
    expect(webhookSizeLineShort({ ...PLAIN, dca_max_tiers: 1, dca_drop_pct: 5 })).toBe('1회 500,000원')
  })

  it('★하락 % 0 은 엔진이 2차를 안 산다 — 그 회도 「1회」다★', () => {
    expect(webhookSizeLineShort({ ...PLAIN, dca_max_tiers: 3, dca_drop_pct: 0 })).toBe('1회 500,000원')
  })
})

describe('webhookSizeLineShort — 물타기가 도는 웹훅', () => {
  it('「1차」라고 적는다 — 그 금액이 한 신호의 전부가 아니다', () => {
    // 배수는 이 줄의 글자를 바꾸지 않는다 — 총액은 🪜 줄이 맡는다.
    const cfg = { ...PLAIN, dca_max_tiers: 3, dca_drop_pct: 5, dca_multiplier: 2 }
    expect(webhookSizeLineShort(cfg)).toBe('1차 500,000원')
  })

  it('배수가 없어도(차수마다 같은 금액) 2차 이후가 들어가므로 「1차」다', () => {
    expect(webhookSizeLineShort({ ...PLAIN, dca_max_tiers: 2, dca_drop_pct: 3 })).toBe('1차 500,000원')
  })

  it('금액을 모르는 계약 수 계좌에서도 「1차」를 가른다 — 🪜 줄은 그 회에 침묵한다', () => {
    const cfg = { entry_size_type: 'shares', entry_size_value: 3, asset_class: 'kr_futures', dca_max_tiers: 3, dca_drop_pct: 5 }
    expect(webhookSizeLineShort(cfg)).toBe('1차 3계약')
    expect(webhookDcaListTotalShort(cfg)).toBeNull()
  })
})

describe('§178 — 없는 값에 0원을 적지 않는다', () => {
  it('서버가 안 내려준 칸에는 줄이 서지 않는다', () => {
    expect(webhookSizeLineShort({ entry_size_type: 'krw', asset_class: 'stock' })).toBeNull()
    expect(webhookSizeLineShort({})).toBeNull()
    expect(webhookSizeLineShort(null)).toBeNull()
    expect(webhookSizeLineShort(undefined)).toBeNull()
  })

  it('0·음수·숫자가 아닌 값에도 침묵한다 — 「1회 —」·「1회 0원」을 찍지 않는다', () => {
    for (const v of [0, -1, NaN] as number[]) {
      expect(webhookSizeLineShort({ ...PLAIN, entry_size_value: v })).toBeNull()
      expect(webhookSizeLineNote({ ...PLAIN, entry_size_value: v })).toBeNull()
    }
  })

  it('단위 칸이 없으면 금액 한 벌의 종전 동작 그대로다 — 지어내지 않는다', () => {
    expect(webhookSizeLineShort({ entry_size_value: 500000, asset_class: 'stock' }))
      .toBe(`1회 ${scheduledSizeText(undefined, 500000, 'stock')}`)
  })
})

describe('🪜 줄과 숫자 꼴이 갈리지 않는다', () => {
  it('같은 저장값을 두 줄이 같은 꼴로 적는다', () => {
    const cfg = { entry_size_type: 'usdt', entry_size_value: 250.5, asset_class: 'spot', dca_max_tiers: 3, dca_drop_pct: 5, dca_multiplier: 1 }
    // 💵 줄의 1차 금액은 🪜 줄의 전문(모달 한 벌)에 적힌 1차 금액과 같은 글자여야 한다.
    expect(webhookSizeLineShort(cfg)).toBe('1차 $250.50')
    expect(webhookDcaListTotalNote(cfg)).toContain('1차 $250.50')
  })
})

describe('webhookSizeLineNote — 전문', () => {
  it('물타기가 없으면 신호 한 번에 들어가는 돈을 말한다', () => {
    const note = webhookSizeLineNote(PLAIN) ?? ''
    expect(note).toContain('신호 한 번에 500,000원 만큼 들어갑니다')
    expect(note).toContain('‹1회 투입 사이즈›')
    expect(note).not.toContain('2차')
  })

  it('물타기가 돌면 2차 이후가 더 들어간다고 말한다', () => {
    const cfg = { ...PLAIN, dca_max_tiers: 3, dca_drop_pct: 5, dca_multiplier: 2 }
    const note = webhookSizeLineNote(cfg) ?? ''
    expect(note).toContain('물타기 1차에 500,000원')
    expect(note).toContain('2차 이후는 차수·배수에 따라 더 들어갑니다')
  })

  it('★고칠 길의 대가를 빼먹지 않는다★ 카드에 ‹수정›이 0개다', () => {
    const note = webhookSizeLineNote(PLAIN) ?? ''
    expect(note).toContain('삭제하고 다시 만드세요')
    expect(note).toContain(WEBHOOK_RETOKEN_COST)
    // 같은 카드의 다른 두 줄과 **같은 글자**로 말한다.
    expect(webhookDcaListGateNote(3)).toContain(WEBHOOK_RETOKEN_COST)
    expect(webhookDcaListTotalNote({ ...PLAIN, dca_max_tiers: 3, dca_drop_pct: 5, dca_multiplier: 2 }))
      .toContain(WEBHOOK_RETOKEN_COST)
  })

  it('컴플라이언스 — 수익보장·자동매매 낱말이 0건이다', () => {
    const texts = [
      webhookSizeLineNote(PLAIN) ?? '',
      webhookSizeLineNote({ ...PLAIN, dca_max_tiers: 3, dca_drop_pct: 5 }) ?? '',
      webhookSizeLineShort(PLAIN) ?? '',
    ]
    for (const t of texts) {
      expect(t).not.toContain('자동매매')
      expect(t).not.toContain('수익보장')
      expect(t).not.toContain('보장')
    }
  })
})

describe('기존 두 문장의 출력이 한 글자도 안 바뀌었다 (상수 추출 회귀)', () => {
  it('하락 % 게이트 전문', () => {
    expect(webhookDcaListGateNote(3)).toBe(
      '하락 %가 0 이라 3차로 저장돼 있어도 2차 이후는 매수되지 않습니다 — 실제로 매수되는 것은 1차 투입금뿐입니다.'
      + ' 2차 이후를 받으려면 이 웹훅을 삭제하고 하락 %를 0보다 크게 넣어 다시 만드세요 —'
      + ' 삭제하면 이 웹훅 URL은 즉시 무효화되므로, 새로 발급된 URL을 트레이딩뷰 얼럿의 Webhook URL 칸에 다시 붙여넣어야 합니다.',
    )
  })

  it('총 투입금 전문', () => {
    expect(webhookDcaListTotalNote({ ...PLAIN, dca_max_tiers: 3, dca_drop_pct: 5, dca_multiplier: 2 })).toBe(
      '3차까지 다 채우면 최대 3,500,000원이 들어갑니다 — 1차 500,000원 · 차수마다 ×2.'
      + ' 이 금액을 바꾸려면 이 웹훅을 삭제하고 다시 만드세요 —'
      + ' 삭제하면 이 웹훅 URL은 즉시 무효화되므로, 새로 발급된 URL을 트레이딩뷰 얼럿의 Webhook URL 칸에 다시 붙여넣어야 합니다.',
    )
  })
})

describe('배선이 빠지면 빨강', () => {
  const src = () => readFileSync(PANEL, 'utf8')

  it('카드가 저장된 1회 투입 사이즈를 실제로 읽어 그린다', () => {
    const s = src()
    expect(s).toContain('webhookSizeLineShort(cfg)')
    expect(s).toContain('webhookSizeLineNote(cfg)')
    expect(s).toContain('💵 {webhookSizeLineShort(cfg)}')
  })

  it('만들기 폼의 그 칸은 여전히 필수다 — 비면 등록이 막힌다', () => {
    expect(src()).toContain("return '1회 투입(진입 사이즈)은 0보다 커야 합니다.'")
  })
})

describe('서버가 그 두 칸을 실제로 내려준다', () => {
  it('화이트리스트 안이다 — 카드가 읽을 값이 응답에 있다', () => {
    const wl = readFileSync(WHITELIST, 'utf8')
    expect(wl).toContain('"entry_size_type"')
    expect(wl).toContain('"entry_size_value"')
  })

  it('★「1회」/「1차」 판정이 엔진의 물타기 진입 조건과 같다★', () => {
    const e = readFileSync(ENGINE, 'utf8')
    // 차수 1 이하 · 하락 % 0 이하면 엔진은 물타기 판정을 빠져나간다 — 그 회가 「1회」다.
    expect(e).toMatch(/dca_max_tiers or 1\) <= 1 or .*dca_drop_pct or 0\) <= 0/)
  })
})

describe('조사가 어긋나지 않는다 — 금액·계약·잔고 % 전부', () => {
  it('「원 가」·「계약 가」 같은 꼴이 0건이다', () => {
    const cases = [
      PLAIN,
      { entry_size_type: 'usdt', entry_size_value: 1000, asset_class: 'us_stock' },
      { entry_size_type: 'shares', entry_size_value: 3, asset_class: 'kr_futures' },
      { entry_size_type: 'percent_balance', entry_size_value: 20, asset_class: 'stock' },
    ]
    for (const c of cases) {
      for (const dca of [{}, { dca_max_tiers: 3, dca_drop_pct: 5 }]) {
        const note = webhookSizeLineNote({ ...c, ...dca }) ?? ''
        expect(note).not.toContain(' 가 들어갑니다')
        expect(note).not.toContain(' 이 들어갑니다')
        expect(note).toContain('만큼 들어갑니다')
      }
    }
  })
})
