// @vitest-environment node
// ↑ 순수 함수 + 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
/**
 * 「웹훅 만들기」 ‹1회 투입 사이즈› 앞문 (2026-10-13 · BACKLOG `ᵈʳᵛ-ʷʰᵏˢᶻᶠˡᵒᵒʳ`)
 *
 * ★무엇을 지키나★ ⑴ 서버가 422 로 거절하는 두 값을 ★같은 문장★ 으로 막는가
 * ⑵ 형제 줄이 이미 말하는 값(빈칸·0 이하)에는 ★침묵★ 하는가 ⑶ 화면이 그 줄을
 * 실제로 ★그리고★ 등록을 ★막는가★(배선 누락은 순수 함수로는 안 잡힌다).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { webhookSizeFloorNote } from './webhookSizeFloor'
import { scheduledEntryAmountZeroQtyError, scheduledEntrySizeError } from './scheduledEntry'
import { scheduledSizeUnitLabel } from './scheduledSizeUnitSwitch'

const PANEL = readFileSync(
  resolve(__dirname, '../components/webhooks/WebhookPanel.tsx'),
  'utf-8',
)

describe('웹훅 사이즈 앞문 — 형제 줄이 말하는 값에는 침묵한다', () => {
  for (const raw of ['', '   ', 'abc', '0', '-5']) {
    it(`「${raw}」 는 0픽셀 — 「0보다 커야 합니다」 는 폼의 형제 줄 몫이다`, () => {
      expect(webhookSizeFloorNote({
        sizeType: 'shares', sizeValue: raw, entryType: 'market', entryValue: '', assetClass: 'kr_futures',
      })).toBeNull()
    })
  }
})

describe('웹훅 사이즈 앞문 — ‹수량› 1 미만 (서버 scheduled_shares_below_one_reason 짝)', () => {
  it('국내 선물 「0.5」 를 막는다 — 그 계좌가 고를 수 있는 단위는 `shares` 하나다', () => {
    const note = webhookSizeFloorNote({
      sizeType: 'shares', sizeValue: '0.5', entryType: 'market', entryValue: '', assetClass: 'kr_futures',
    })
    expect(note).not.toBeNull()
    // ★문장을 새로 쓰지 않는다★ 예약매매 등록 폼과 같은 한 벌의 답 그대로다.
    expect(note).toBe(scheduledEntrySizeError('shares', '0.5', 'kr_futures'))
    expect(note).toContain('1계약 미만은 0계약으로')
  })

  it('국내 옵션·국내주식·해외주식도 같은 한 벌을 탄다', () => {
    for (const ac of ['kr_options', 'stock', 'us_stock']) {
      expect(webhookSizeFloorNote({
        sizeType: 'shares', sizeValue: '0.9', entryType: 'market', entryValue: '', assetClass: ac,
      })).toBe(scheduledEntrySizeError('shares', '0.9', ac))
    }
  })

  it('1 이상은 안 막는다 — 멀쩡한 등록을 뺏지 않는다', () => {
    expect(webhookSizeFloorNote({
      sizeType: 'shares', sizeValue: '1', entryType: 'market', entryValue: '', assetClass: 'kr_futures',
    })).toBeNull()
  })

  it('소수 수량이 나가는 계좌(코인·글로벌)는 안 막는다 — `int()` 가 0곳이다', () => {
    for (const ac of ['crypto', 'spot', 'futures']) {
      expect(webhookSizeFloorNote({
        sizeType: 'shares', sizeValue: '0.5', entryType: 'market', entryValue: '', assetClass: ac,
      })).toBeNull()
    }
  })
})

describe('웹훅 사이즈 앞문 — ‹가격이상› × 금액 (서버 scheduled_amount_zero_qty_reason 짝)', () => {
  it('국내주식 ‹가격이상 70,000› × ‹KRW 50,000› 을 막는다', () => {
    const note = webhookSizeFloorNote({
      sizeType: 'krw', sizeValue: '50000', entryType: 'price_above', entryValue: '70000', assetClass: 'stock',
    })
    expect(note).not.toBeNull()
    expect(note).toBe(scheduledEntryAmountZeroQtyError(
      'krw', '50000', 'price_above', '70000', 'stock', scheduledSizeUnitLabel('krw', 'stock'),
    ))
    // 단위 글자도 예약매매 등록 폼이 넘기는 그 한 벌이다 — 두 화면이 갈리지 않는다.
    expect(note).toContain(`70,000${scheduledSizeUnitLabel('krw', 'stock')} 이상에서 체결되므로`)
  })

  it('해외주식 ‹가격이상 250› × ‹USD 100› 도 같은 한 벌을 탄다', () => {
    expect(webhookSizeFloorNote({
      sizeType: 'usdt', sizeValue: '100', entryType: 'price_above', entryValue: '250', assetClass: 'us_stock',
    })).toBe(scheduledEntryAmountZeroQtyError(
      'usdt', '100', 'price_above', '250', 'us_stock', scheduledSizeUnitLabel('usdt', 'us_stock'),
    ))
  })

  it('‹가격이하›·‹시장가› 는 안 막는다 — 등록 시점에 0주가 증명되지 않는다', () => {
    for (const et of ['price_below', 'market']) {
      expect(webhookSizeFloorNote({
        sizeType: 'krw', sizeValue: '50000', entryType: et, entryValue: '70000', assetClass: 'stock',
      })).toBeNull()
    }
  })

  it('사이즈가 진입 가격 이상이면 안 막는다', () => {
    expect(webhookSizeFloorNote({
      sizeType: 'krw', sizeValue: '70000', entryType: 'price_above', entryValue: '70000', assetClass: 'stock',
    })).toBeNull()
  })

  it('‹잔고 %› 는 안 막는다 — 잔고를 모르는 자리에서 0주를 단정하지 않는다(§178)', () => {
    expect(webhookSizeFloorNote({
      sizeType: 'percent_balance', sizeValue: '0.5', entryType: 'price_above', entryValue: '70000', assetClass: 'stock',
    })).toBeNull()
  })

  it('자산군을 못 읽은 회는 안 막는다', () => {
    expect(webhookSizeFloorNote({
      sizeType: 'krw', sizeValue: '50000', entryType: 'price_above', entryValue: '70000', assetClass: null,
    })).toBeNull()
  })
})

describe('웹훅 만들기 화면 — 배선', () => {
  it('폼의 네 칸으로 한 벌에 되묻는다 — 화면이 제 표를 짓지 않는다', () => {
    expect(PANEL).toContain('webhookSizeFloorNote({')
    expect(PANEL).toContain('sizeType, sizeValue, entryType, entryValue, assetClass,')
  })

  it('그 줄을 그리는 자리가 있다 — 판정만 하고 안 그리면 0픽셀이다', () => {
    expect(PANEL).toContain('{sizeFloorNote}')
  })

  it('누르는 것도 막는다 — 서버 422 로 가게 두지 않는다', () => {
    expect(PANEL).toContain('if (sizeFloorNote) return sizeFloorNote')
  })

  it('문장을 화면에 손으로 적어 두지 않는다 — 서버·폰 짝과 갈린다', () => {
    expect(PANEL).not.toContain('미만은 0')
    expect(PANEL).not.toContain('이상에서 체결되므로')
  })
})
