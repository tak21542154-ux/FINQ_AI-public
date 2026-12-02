/**
 * webhookEntryLine — 웹훅 카드의 🚦 진입 조건 줄.
 *
 * ★무엇을 지키는가★
 *   ⑴ 저장된 뒤에도 **언제 진입하는지** 를 읽을 수 있다(그게 결함이었다).
 *   ⑵ 가격 조건에는 「신호가 와도 안 산다」를 말한다 — 그게 이 줄의 까닭이다.
 *   ⑶ 조건 글자를 새로 짓지 않는다 — 예약매매 목록과 **같은 함수**(`scheduledEntryLabel`).
 *   ⑷ 모르는 것을 적지 않는다(§178) — 구버전 응답·값 없는 가격 조건·내부 이름 원문.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { webhookEntryLineNote, webhookEntryLineShort } from './webhookEntryLine'
import { scheduledEntryLabel } from './scheduledEntry'
import { WEBHOOK_RETOKEN_COST } from './webhookDcaPlan'
import { scheduledPriceText } from '../api/backend'

const PANEL = resolve(__dirname, '../components/webhooks/WebhookPanel.tsx')
const WHITELIST = resolve(__dirname, '../../../alpha-backend/app/api/routes/marketplace.py')
const ENGINE = resolve(__dirname, '../../../alpha-backend/app/engine/scheduled_strategy_engine.py')
const ROUTE = resolve(__dirname, '../../../alpha-backend/app/api/routes/webhooks.py')
const src = () => readFileSync(PANEL, 'utf8')

/** 폼 기본값으로 만든 웹훅 — ‹진입 조건› 기본값은 `market` 이다. */
const MARKET = { entry_condition_type: 'market', entry_value: 0, asset_class: 'stock' }

describe('webhookEntryLineShort — 폼이 내주는 세 조건', () => {
  it('기본값(시장가)도 적는다 — 줄이 없으면 가격 게이트가 있는지 알 수 없다', () => {
    expect(webhookEntryLineShort(MARKET)).toBe('즉시 진입')
  })

  it('★지정가 이하는 그 가격을 원화 꼴로 적는다★', () => {
    expect(webhookEntryLineShort({ entry_condition_type: 'price_below', entry_value: 70000, asset_class: 'stock' }))
      .toBe('진입 ≤ 70,000원')
  })

  it('지정가 이상도 같은 꼴이다', () => {
    expect(webhookEntryLineShort({ entry_condition_type: 'price_above', entry_value: 70000, asset_class: 'stock' }))
      .toBe('진입 ≥ 70,000원')
  })

  it('해외주식 계좌는 달러 꼴이다 — 원화 꼴이 0건이다', () => {
    const s = webhookEntryLineShort({ entry_condition_type: 'price_below', entry_value: 150, asset_class: 'us_stock' })
    expect(s).toBe('진입 ≤ $150.00')
    expect(s).not.toContain('원')
  })

  it('★소수 가격이 0 으로 잘리지 않는다★ 코인 현물 $0.00001234', () => {
    const s = webhookEntryLineShort({ entry_condition_type: 'price_below', entry_value: 0.00001234, asset_class: 'spot' })
    expect(s).toContain('0.00001234')
    expect(s).not.toBe('진입 ≤ $0')
  })

  it('국내 파생은 pt 다 — 통화를 붙이지 않는다', () => {
    expect(webhookEntryLineShort({ entry_condition_type: 'price_above', entry_value: 350.25, asset_class: 'kr_futures' }))
      .toBe('진입 ≥ 350.25pt')
  })
})

describe('글자를 새로 짓지 않는다 — 앱 공용 한 벌과 같다', () => {
  it('한 줄 요약이 `scheduledEntryLabel` 출력 그대로다', () => {
    const cases = [
      MARKET,
      { entry_condition_type: 'price_below', entry_value: 70000, asset_class: 'stock' },
      { entry_condition_type: 'price_above', entry_value: 150, asset_class: 'us_stock' },
      { entry_condition_type: 'rsi_below', entry_value: 30, asset_class: 'stock' },
      { entry_condition_type: 'ma_cross_up', entry_value: 20, asset_class: 'stock' },
    ]
    for (const c of cases) {
      expect(webhookEntryLineShort(c)).toBe(scheduledEntryLabel(c.entry_condition_type, c.entry_value, c.asset_class))
    }
  })

  it('전문의 가격 글자도 같은 함수다 — 한 줄 요약과 안 갈린다', () => {
    const cfg = { entry_condition_type: 'price_below', entry_value: 0.00001234, asset_class: 'spot' }
    const price = scheduledPriceText(cfg.entry_value, cfg.asset_class)
    expect(webhookEntryLineNote(cfg)).toContain(price)
    expect(webhookEntryLineShort(cfg)).toContain(price)
  })

  it('값을 쓰지 않는 조건에 숫자를 붙이지 않는다', () => {
    const s = webhookEntryLineShort({ entry_condition_type: 'macd_cross_up', entry_value: 0, asset_class: 'stock' })
    expect(s).toBe('MACD 골든크로스')
    expect(s).not.toMatch(/\d/)
  })

  it('★조건검색식의 `entry_value` 는 조건식 ID 라 숫자를 찍지 않는다★', () => {
    const s = webhookEntryLineShort({ entry_condition_type: 'finq_condition', entry_value: 12, asset_class: 'stock' })
    expect(s).toBe('조건검색식 충족')
    expect(s).not.toContain('12')
  })
})

describe('webhookEntryLineNote — 「신호가 와도 안 산다」를 말한다', () => {
  it('지정가 이하는 내려오기 전에는 진입하지 않는다고 적는다', () => {
    const n = webhookEntryLineNote({ entry_condition_type: 'price_below', entry_value: 70000, asset_class: 'stock' })
    expect(n).toContain('신호가 와도')
    expect(n).toContain('70,000원 이하로 내려오기 전에는 진입하지 않습니다')
  })

  it('지정가 이상은 올라오기 전이다 — 방향이 바뀐다', () => {
    const n = webhookEntryLineNote({ entry_condition_type: 'price_above', entry_value: 70000, asset_class: 'stock' })
    expect(n).toContain('70,000원 이상으로 올라오기 전에는 진입하지 않습니다')
    expect(n).not.toContain('내려오기')
  })

  it('시장가에는 「안 산다」고 적지 않는다 — 곧바로 감시한다', () => {
    const n = webhookEntryLineNote(MARKET) ?? ''
    expect(n).toContain('가격 조건 없이 곧바로 진입을 감시합니다')
    expect(n).not.toContain('진입하지 않습니다')
  })

  it('지표·조건검색식은 조건 이름을 그대로 넣어 말한다', () => {
    expect(webhookEntryLineNote({ entry_condition_type: 'macd_cross_up', entry_value: 0, asset_class: 'stock' }))
      .toContain('‹MACD 골든크로스› 조건이 충족되기 전에는 진입하지 않습니다')
  })

  it('고칠 길과 그 대가를 같은 한 벌로 적는다', () => {
    for (const t of ['market', 'price_below']) {
      const n = webhookEntryLineNote({ entry_condition_type: t, entry_value: 70000, asset_class: 'stock' }) ?? ''
      expect(n).toContain('만들기 폼의 ‹진입 조건› 칸에 저장된 값입니다')
      expect(n).toContain(WEBHOOK_RETOKEN_COST)
    }
  })
})

describe('§178 — 모르는 것은 적지 않는다', () => {
  it('구버전 응답(칸 없음)에 「즉시 진입」 이라고 단정하지 않는다', () => {
    expect(webhookEntryLineShort({})).toBeNull()
    expect(webhookEntryLineNote({})).toBeNull()
    expect(webhookEntryLineShort(undefined)).toBeNull()
    expect(webhookEntryLineShort(null)).toBeNull()
  })

  it('빈 문자열·공백도 침묵한다', () => {
    expect(webhookEntryLineShort({ entry_condition_type: '', entry_value: 0 })).toBeNull()
    expect(webhookEntryLineShort({ entry_condition_type: '   ', entry_value: 0 })).toBeNull()
  })

  it('★값 없는 가격 조건에 「진입 ≤ 0원」 을 찍지 않는다★', () => {
    for (const v of [undefined, null, 0, -1, Number.NaN]) {
      for (const t of ['price_below', 'price_above']) {
        expect(webhookEntryLineShort({ entry_condition_type: t, entry_value: v as number, asset_class: 'stock' })).toBeNull()
        expect(webhookEntryLineNote({ entry_condition_type: t, entry_value: v as number, asset_class: 'stock' })).toBeNull()
      }
    }
  })

  it('★표에 없는 조건 이름(내부 영문)을 고객에게 찍지 않는다★', () => {
    // 엔진은 받지만 `scheduledEntryLabel` 표에 글자가 없다 — 원문이 새 나가는 자리다.
    for (const t of ['condition_search', 'rsi_above', 'whatever_new']) {
      expect(webhookEntryLineShort({ entry_condition_type: t, entry_value: 30, asset_class: 'stock' })).toBeNull()
      expect(webhookEntryLineNote({ entry_condition_type: t, entry_value: 30, asset_class: 'stock' })).toBeNull()
    }
  })

  it('어떤 입력에도 영문 내부 값이 글자에 안 섞인다', () => {
    const types = ['market', 'price_below', 'price_above', 'rsi_below', 'macd_cross_up', 'ma_cross_up', 'bb_lower', 'finq_condition', 'condition_search']
    for (const t of types) {
      const text = `${webhookEntryLineShort({ entry_condition_type: t, entry_value: 30, asset_class: 'stock' }) ?? ''}`
      expect(text).not.toContain('entry_condition_type')
      expect(text).not.toContain('entry_value')
      expect(text).not.toContain('_')
    }
  })
})

describe('컴플라이언스 — 금지 표현 0건', () => {
  it('「자동매매」·수익보장 꼴이 0건이다', () => {
    const types = ['market', 'price_below', 'price_above', 'rsi_below', 'macd_cross_up', 'finq_condition']
    for (const t of types) {
      const all = `${webhookEntryLineShort({ entry_condition_type: t, entry_value: 70000, asset_class: 'stock' }) ?? ''} ${webhookEntryLineNote({ entry_condition_type: t, entry_value: 70000, asset_class: 'stock' }) ?? ''}`
      for (const bad of ['자동매매', '수익보장', '원금보장', '일임', '투자자문', '리딩']) {
        expect(all).not.toContain(bad)
      }
    }
  })
})

describe('카드에 실제로 배선돼 있다', () => {
  it('목록부가 두 함수를 부른다 — 빠지면 저장된 조건이 다시 0글자다', () => {
    const s = src()
    // ★정규식으로 찾는다★ 경로를 문자열 그대로 적으면 `scripts/check_all.py` 의
    // 「import 누락」 검사가 이 테스트 파일에서 그 경로를 **진짜 import** 로 읽는다.
    expect(s).toMatch(/from '\.\.\/\.\.\/lib\/webhookEntryLine'/)
    expect(s).toContain('webhookEntryLineShort(cfg)')
    expect(s).toContain('webhookEntryLineNote(cfg)')
    expect(s).toContain('🚦 {webhookEntryLineShort(cfg)}')
  })

  it('카드에 ‹수정›이 없다 — 저장된 조건을 보는 유일한 화면이 여기다', () => {
    const s = src()
    expect(s).toContain('patchWebhook')
    expect(s).not.toContain('수정</button>')
  })

  it('만들기 폼의 그 칸은 여전히 필수다', () => {
    expect(src()).toContain('진입 조건 *')
  })
})

describe('서버가 그 두 칸을 실제로 내려준다', () => {
  it('화이트리스트 안이다 — 카드가 읽을 값이 응답에 있다', () => {
    const wl = readFileSync(WHITELIST, 'utf8')
    expect(wl).toContain('"entry_condition_type"')
    expect(wl).toContain('"entry_value"')
  })

  it('★발화는 전략을 세우기만 하고 매수는 엔진의 진입 조건이 결정한다★', () => {
    expect(readFileSync(ROUTE, 'utf8')).toContain('register_scheduled_strategy')
    const e = readFileSync(ENGINE, 'utf8')
    // 이 줄이 「신호가 와도 안 산다」고 말하는 근거 — 가격 비교가 참이어야 진입한다.
    expect(e).toContain('if t == "price_below":')
    expect(e).toContain('return current_price > 0 and current_price <= v')
    expect(e).toContain('return current_price > 0 and current_price >= v')
  })

  it('가격 조건에 값이 필요하다는 것을 백엔드도 막는다', () => {
    expect(readFileSync(ROUTE, 'utf8'))
      .toContain('if parsed.entry_condition_type != "market" and parsed.entry_value <= 0:')
  })
})
