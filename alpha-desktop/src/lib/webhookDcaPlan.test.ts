import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  webhookDcaAmountKnown,
  webhookDcaDropGateApplies,
  webhookDcaDropGateNote,
  webhookDcaPlanNote,
  webhookDcaListGateApplies,
  webhookDcaListGateNote,
  webhookDcaListGateShort,
  webhookDcaListTotalApplies,
  webhookDcaListTotalNote,
  webhookDcaListTotalShort,
} from './webhookDcaPlan'
import { dcaPlannedTotal } from './dcaPreview'
import { dcaDropGateApplies } from './dcaPreviewText'
import { scheduledSizeText } from '../api/backend'

const PANEL = resolve(__dirname, '../components/webhooks/WebhookPanel.tsx')
const PHONE_PLAN = resolve(__dirname, '../../../alpha-mobile/src/lib/dcaPlan.ts')
const ENGINE = resolve(__dirname, '../../../alpha-backend/app/engine/scheduled_strategy_engine.py')

/** 폼 기본값 그대로(`WebhookPanel.tsx` — 차수 3 · 하락 5 · 배수 1) + 국내주식 50만원. */
const BASE = {
  enabled: true,
  sizeType: 'krw' as const,
  sizeValue: '500000',
  tiers: '3',
  dropPct: '5',
  multiplier: '1',
  assetClass: 'stock',
}

describe('★웹훅 물타기 총 투입금 — 1회 투입은 1차 투입금일 뿐이다★', () => {
  it('기본값(3차·배수1)에서 1,500,000원이라고 말한다 — 1회 500,000원의 3배다', () => {
    const note = webhookDcaPlanNote(BASE)
    expect(note).toContain('1,500,000원')
    expect(note).toContain('3차까지 다 채우면')
    expect(note).toContain('1차 500,000원')
  })

  it('배수 2 에서는 3,500,000원이다 — 500,000+1,000,000+2,000,000', () => {
    const note = webhookDcaPlanNote({ ...BASE, multiplier: '2' })
    expect(note).toContain('3,500,000원')
    expect(note).toContain('차수마다 ×2')
  })

  it('★계산을 새로 짓지 않았다★ — PC 한 벌 `dcaPlannedTotal` 과 같은 값이다', () => {
    for (const [tiers, mult] of [[2, 1], [3, 2], [10, 1.5], [5, 3]] as const) {
      const total = dcaPlannedTotal({ perTierAmount: 500000, multiplier: mult, tiers })
      expect(webhookDcaPlanNote({ ...BASE, tiers: String(tiers), multiplier: String(mult) }))
        .toContain(scheduledSizeText('krw', total, 'stock'))
    }
  })

  it('해외주식은 달러로 적는다 — 원이 0글자다', () => {
    const note = webhookDcaPlanNote({ ...BASE, sizeType: 'usdt', sizeValue: '500', assetClass: 'us_stock' })
    expect(note).toContain('$1,500.00')
    expect(note).not.toContain('원')
  })

  it('글로벌 현물·선물도 앱 공용 금액 표기 그대로다(`scheduledSizeText`)', () => {
    for (const ac of ['spot', 'futures']) {
      const note = webhookDcaPlanNote({ ...BASE, sizeType: 'usdt', sizeValue: '50', assetClass: ac })
      expect(note).toContain(scheduledSizeText('usdt', 150, ac))
    }
  })
})

describe('★모르는 금액은 적지 않는다(§178)★', () => {
  it('체크박스를 끈 회에는 한 글자도 안 적는다', () => {
    expect(webhookDcaPlanNote({ ...BASE, enabled: false })).toBeNull()
    expect(webhookDcaDropGateApplies({ ...BASE, enabled: false, dropPct: '0' })).toBe(false)
  })

  it('1차 투입금이 비었거나 0 이면 침묵한다 — 아직 고객이 안 넣었다', () => {
    expect(webhookDcaPlanNote({ ...BASE, sizeValue: '' })).toBeNull()
    expect(webhookDcaPlanNote({ ...BASE, sizeValue: '0' })).toBeNull()
  })

  it('계약 수(국내 선물·옵션)는 금액을 모른다 — 승수·증거금률이 이 화면에 0개다', () => {
    expect(webhookDcaAmountKnown('shares')).toBe(false)
    expect(webhookDcaPlanNote({ ...BASE, sizeType: 'shares', assetClass: 'kr_futures' })).toBeNull()
    expect(webhookDcaPlanNote({ ...BASE, sizeType: 'shares', assetClass: 'kr_options' })).toBeNull()
  })

  it('잔고 %도 금액을 모른다 — 차수마다 잔고가 달라 퍼센트를 더할 수 없다', () => {
    expect(webhookDcaAmountKnown('percent_balance')).toBe(false)
    expect(webhookDcaPlanNote({ ...BASE, sizeType: 'percent_balance', sizeValue: '10' })).toBeNull()
  })

  it('금액 단위 둘만 참이다', () => {
    expect(webhookDcaAmountKnown('krw')).toBe(true)
    expect(webhookDcaAmountKnown('usdt')).toBe(true)
    expect(webhookDcaAmountKnown('')).toBe(false)
    expect(webhookDcaAmountKnown(null)).toBe(false)
  })

  it('차수 1 이면 새 사실이 0개다 — 총액이 곧 1차 투입금이다', () => {
    expect(webhookDcaPlanNote({ ...BASE, tiers: '1' })).toBeNull()
  })
})

describe('★하락 %가 0 이면 2차 이후는 영원히 안 산다 — 총액 대신 그 사실을 적는다★', () => {
  it('총액 줄은 침묵하고 게이트 줄이 참이 된다', () => {
    const off = { ...BASE, dropPct: '0' }
    expect(webhookDcaPlanNote(off)).toBeNull()
    expect(webhookDcaDropGateApplies(off)).toBe(true)
  })

  it('하락 칸이 비어 있어도 같다 — 폼은 빈칸을 0 으로 보낸다', () => {
    expect(webhookDcaDropGateApplies({ ...BASE, dropPct: '' })).toBe(true)
  })

  it('하락이 0보다 크면 게이트가 걸리지 않고 총액이 선다', () => {
    expect(webhookDcaDropGateApplies(BASE)).toBe(false)
    expect(webhookDcaPlanNote(BASE)).not.toBeNull()
  })

  it('차수 1 에는 게이트를 적지 않는다 — 물타기 자체가 없다', () => {
    expect(webhookDcaDropGateApplies({ ...BASE, tiers: '1', dropPct: '0' })).toBe(false)
  })

  it('계약 수·잔고 % 계좌에도 게이트는 걸린다 — 금액을 몰라도 참인 사실이다', () => {
    expect(webhookDcaDropGateApplies({ ...BASE, sizeType: 'shares', dropPct: '0' })).toBe(true)
    expect(webhookDcaDropGateApplies({ ...BASE, sizeType: 'percent_balance', dropPct: '0' })).toBe(true)
  })

  it('고객이 적은 차수를 숨기지 않고 그대로 말하고, 고칠 칸을 가리킨다', () => {
    const note = webhookDcaDropGateNote('3')
    expect(note).toContain('3차로 등록해도')
    expect(note).toContain('2차 이후는 매수되지 않습니다')
    expect(note).toContain('하락 %를 0보다 크게 입력하세요')
  })

  it('★없는 화면을 가리키지 않는다(§178)★ — 웹훅 모달에 0개인 «표·예상필요금액» 을 안 적는다', () => {
    const note = webhookDcaDropGateNote('3')
    expect(note).not.toContain('표')
    expect(note).not.toContain('예상필요금액')
  })

  it('차수 글자는 2~10 으로 눌러 적는다 — 범위 밖 입력에 없는 차수를 말하지 않는다', () => {
    expect(webhookDcaDropGateNote('')).toContain('2차로')
    expect(webhookDcaDropGateNote('1')).toContain('2차로')
    expect(webhookDcaDropGateNote('99')).toContain('10차로')
  })
})

describe('★근거가 소스에 그대로 있다 — 지어낸 사실 0건★', () => {
  it('엔진은 하락 %가 0 이면 물타기 판정을 즉시 빠져나간다', () => {
    const src = readFileSync(ENGINE, 'utf8')
    expect(src).toContain('dca_drop_pct')
    expect(src).toMatch(/dca_max_tiers or 1\) <= 1 or \(strategy\.dca_drop_pct or 0\) <= 0/)
  })

  it('폼의 검증은 하락 0 을 허용한다 — 그래서 화면이 말해야 한다', () => {
    const src = readFileSync(PANEL, 'utf8')
    expect(src).toContain('Number(dcaDrop) >= 0')
  })

  it('★폰과 같은 사실·같은 꼴로 말한다★ 폰 등록 폼의 문장과 낱말이 갈리지 않는다', () => {
    const phone = readFileSync(PHONE_PLAN, 'utf8')
    expect(phone).toContain('차까지 다 채우면 최대 ')
    expect(phone).toContain('이 들어갑니다 — 1차 ')
    expect(phone).toContain('차수마다 같은 금액')
    expect(phone).toContain('2차 이후는 매수되지 않습니다')
    expect(phone).toContain('실제로 들어가는 돈은 1차 투입금뿐입니다')
  })
})

describe('★배선이 빠지면 빨갛다★ — 화면이 실제로 이 두 줄을 그린다', () => {
  const src = () => readFileSync(PANEL, 'utf8')

  it('두 함수를 모두 부른다', () => {
    expect(src()).toContain('webhookDcaPlanNote(dcaPlanArgs)')
    expect(src()).toContain('webhookDcaDropGateApplies(dcaPlanArgs)')
  })

  it('두 줄이 모달에 걸려 있다', () => {
    expect(src()).toContain('{dcaPlanNote && (')
    expect(src()).toContain('{dcaDropGate && (')
    expect(src()).toContain('webhookDcaDropGateNote(dcaTiers)')
  })

  it('★폼이 지금 들고 있는 값으로 센다★ 1회 투입·단위·자산군을 그대로 넘긴다', () => {
    const s = src()
    expect(s).toMatch(/dcaPlanArgs = \{[\s\S]*?sizeType,[\s\S]*?sizeValue,[\s\S]*?assetClass,[\s\S]*?\}/)
  })

  it('★판정·전송값을 안 건드렸다★ 서버로 가는 세 칸은 종전 그대로다', () => {
    const s = src()
    expect(s).toContain('dca_max_tiers: Math.round(Number(dcaTiers))')
    expect(s).toContain('dca_drop_pct: Number(dcaDrop)')
    expect(s).toContain('dca_multiplier: Number(dcaMulti)')
  })
})

// ── 이미 만들어 둔 웹훅의 **목록** ──────────────────────────────────────────
describe('★하락 % 0 으로 저장된 웹훅은 목록에서도 1차짜리라고 말한다★', () => {
  const src = () => readFileSync(PANEL, 'utf8')
  const ROUTE = resolve(__dirname, '../../../alpha-backend/app/api/routes/webhooks.py')

  it('차수 3 · 하락 0 이면 게이트가 걸린다', () => {
    expect(webhookDcaListGateApplies({ dca_max_tiers: 3, dca_drop_pct: 0 })).toBe(true)
  })

  it('하락 %가 0보다 크면 안 걸린다 — 물타기가 제대로 돈다', () => {
    expect(webhookDcaListGateApplies({ dca_max_tiers: 3, dca_drop_pct: 5 })).toBe(false)
  })

  it('차수가 1(=물타기 없음)이면 안 걸린다 — 1차뿐인 것이 당연하다', () => {
    expect(webhookDcaListGateApplies({ dca_max_tiers: 1, dca_drop_pct: 0 })).toBe(false)
  })

  it('물타기를 안 쓴 웹훅(두 칸 없음)에는 아무 말도 하지 않는다', () => {
    expect(webhookDcaListGateApplies({})).toBe(false)
    expect(webhookDcaListGateApplies(null)).toBe(false)
    expect(webhookDcaListGateApplies(undefined)).toBe(false)
  })

  it('★모르면 판단하지 않는다(§178)★ 하락 %가 없는 응답에는 결함을 지어내지 않는다', () => {
    expect(webhookDcaListGateApplies({ dca_max_tiers: 3 })).toBe(false)
    expect(webhookDcaListGateApplies({ dca_max_tiers: 3, dca_drop_pct: null })).toBe(false)
  })

  it('★판정이 PC 예약매매 목록과 같은 한 벌이다★ 같은 전략에 두 화면이 다른 말을 하지 않는다', () => {
    for (const tiers of [1, 2, 3, 10]) {
      for (const dropPct of [0, 0.1, 5]) {
        expect(webhookDcaListGateApplies({ dca_max_tiers: tiers, dca_drop_pct: dropPct }))
          .toBe(dcaDropGateApplies({ tiers, dropPct }))
      }
    }
  })

  it('한 줄 요약은 저장된 차수를 그대로 말한다', () => {
    expect(webhookDcaListGateShort(3)).toBe('3차로 저장됐지만 하락 % 0 — 매수되는 것은 1차뿐')
    expect(webhookDcaListGateShort(10)).toContain('10차로 저장됐지만')
  })

  it('차수가 범위를 벗어나도 거짓을 적지 않는다 — 2~10 으로 가둔다', () => {
    expect(webhookDcaListGateShort(0)).toContain('2차로 저장됐지만')
    expect(webhookDcaListGateShort(99)).toContain('10차로 저장됐지만')
    expect(webhookDcaListGateShort(null)).toContain('2차로 저장됐지만')
    expect(webhookDcaListGateNote(undefined)).toContain('2차로 저장돼 있어도')
  })

  it('★이 화면 자신의 낱말을 쓴다★ 예약매매의 「회차」·「하락 트리거」가 아니다', () => {
    const both = webhookDcaListGateShort(3) + webhookDcaListGateNote(3)
    expect(both).not.toContain('회차')
    expect(both).not.toContain('하락 트리거')
    expect(both).toContain('하락 %')
    expect(both).toContain('차')
  })

  it('★고칠 길은 삭제 후 다시 만들기다★ 웹훅 카드에 ‹취소›·‹수정›이 0개라서다', () => {
    const note = webhookDcaListGateNote(3)
    expect(note).toContain('삭제하고')
    expect(note).toContain('다시 만드세요')
    expect(note).not.toContain('취소하고')
    expect(note).not.toContain('수정')
    // 카드 버튼은 실제로 둘뿐이다 — 소스에서 직접 확인한다.
    const s = src()
    expect(s).toContain('setConfirmDeleteId(w.id)')
    expect(s).not.toMatch(/>\s*수정\s*</)
  })

  it('★그 길의 대가를 빼먹지 않는다★ 다시 만들면 URL 이 바뀌어 얼럿을 다시 붙여야 한다', () => {
    const note = webhookDcaListGateNote(3)
    expect(note).toContain('URL은 즉시 무효화')
    expect(note).toContain('트레이딩뷰')
  })

  it('★금액을 한 글자도 적지 않는다★ 게이트가 걸린 회에 들어가는 돈은 1차뿐이다', () => {
    const both = webhookDcaListGateShort(3) + webhookDcaListGateNote(3)
    expect(both).not.toMatch(/원\b(?!화)/)
    expect(both).not.toContain('최대')
    expect(both).not.toContain('USDT')
  })

  it('★없는 화면을 가리키지 않는다★ 웹훅 목록에 「표」·「예상필요금액」은 0개다', () => {
    const both = webhookDcaListGateShort(3) + webhookDcaListGateNote(3)
    expect(both).not.toContain('예상필요금액')
    expect(both).not.toContain('위 표')
  })

  it('★배선이 빠지면 빨강★ 카드가 저장된 두 칸을 실제로 읽는다', () => {
    const s = src()
    expect(s).toContain('webhookDcaListGateApplies(cfg)')
    expect(s).toContain('webhookDcaListGateNote(cfg.dca_max_tiers)')
    expect(s).toContain('webhookDcaListGateShort(cfg.dca_max_tiers)')
  })

  it('★백엔드는 이미 보내 준다★ 목록 응답이 strategy_config 를 통째로 돌려준다', () => {
    const route = readFileSync(ROUTE, 'utf8')
    expect(route).toContain('"strategy_config": w.strategy_config or {}')
  })

  it('★전송·판정 0줄★ 목록은 is_active 하나만 보낸다 — 이 줄이 아무것도 고치지 않는다', () => {
    const s = src()
    expect(s).toContain('patchWebhook(w.id, !w.is_active)')
  })
})

describe('★물타기가 **도는** 웹훅은 목록에서도 총 투입금을 말한다★', () => {
  const src = () => readFileSync(PANEL, 'utf8')
  /** 폼 기본값 그대로 저장된 웹훅 — 1회 500,000원 · 3차 · 하락 5 · 배수 1. */
  const SAVED = {
    entry_size_type: 'krw',
    entry_size_value: 500000,
    dca_max_tiers: 3,
    dca_drop_pct: 5,
    dca_multiplier: 1,
    asset_class: 'stock',
  }

  it('기본값으로 저장된 웹훅 카드가 1,500,000원이라고 말한다 — 1회 투입은 1차 투입금일 뿐이다', () => {
    expect(webhookDcaListTotalApplies(SAVED)).toBe(true)
    expect(webhookDcaListTotalShort(SAVED)).toBe('3차까지 다 채우면 최대 1,500,000원')
  })

  it('배수 2 로 저장된 웹훅은 3,500,000원이다 — 500,000+1,000,000+2,000,000', () => {
    expect(webhookDcaListTotalShort({ ...SAVED, dca_multiplier: 2 })).toContain('3,500,000원')
  })

  it('★모달과 같은 금액·같은 낱말이다★ 같은 웹훅을 두 화면이 다르게 적지 않는다', () => {
    for (const tiers of [2, 3, 10]) {
      for (const mult of [1, 2]) {
        const cfg = { ...SAVED, dca_max_tiers: tiers, dca_multiplier: mult }
        const modal = webhookDcaPlanNote({
          enabled: true,
          sizeType: 'krw',
          sizeValue: cfg.entry_size_value,
          tiers: cfg.dca_max_tiers,
          dropPct: cfg.dca_drop_pct,
          multiplier: cfg.dca_multiplier,
          assetClass: cfg.asset_class,
        })
        expect(modal).not.toBeNull()
        // 전문은 모달 문장을 **그대로** 머리에 둔다(뒤에 고칠 길만 보탠다).
        expect(webhookDcaListTotalNote(cfg)!.startsWith(modal as string)).toBe(true)
        // 한 줄 요약의 합계 금액이 모달 문장 안에 그대로 들어 있다.
        const amount = (webhookDcaListTotalShort(cfg) as string).replace('차까지 다 채우면 최대 ', '|').split('|')[1]
        expect(modal).toContain(amount)
      }
    }
  })

  it('★금액 계산이 PC 한 벌(dcaPlannedTotal)이다★ 저장값으로 직접 대조한다', () => {
    for (const tiers of [2, 3, 7, 10]) {
      for (const mult of [1, 1.5, 3]) {
        const total = dcaPlannedTotal({ perTierAmount: 500000, multiplier: mult, tiers })
        const text = scheduledSizeText('krw', total, 'stock')
        expect(webhookDcaListTotalShort({ ...SAVED, dca_max_tiers: tiers, dca_multiplier: mult }))
          .toBe(`${tiers}차까지 다 채우면 최대 ${text}`)
      }
    }
  })

  it('해외주식·글로벌은 달러/USDT 로 적는다 — 원화 숫자를 그대로 쓰지 않는다', () => {
    const us = webhookDcaListTotalShort({ ...SAVED, entry_size_type: 'usdt', entry_size_value: 1000, asset_class: 'us_stock' })
    expect(us).toBe(`3차까지 다 채우면 최대 ${scheduledSizeText('usdt', 3000, 'us_stock')}`)
    expect(us).not.toContain('원')
    const spot = webhookDcaListTotalShort({ ...SAVED, entry_size_type: 'usdt', entry_size_value: 1000, asset_class: 'spot' })
    expect(spot).toBe(`3차까지 다 채우면 최대 ${scheduledSizeText('usdt', 3000, 'spot')}`)
  })

  it('★모르는 금액은 적지 않는다(§178)★ 계약 수·잔고 %·단위 없음은 셋 다 침묵한다', () => {
    for (const st of ['shares', 'percent_balance', '', null, undefined]) {
      const cfg = { ...SAVED, entry_size_type: st as string | null }
      expect(webhookDcaListTotalApplies(cfg)).toBe(false)
      expect(webhookDcaListTotalShort(cfg)).toBeNull()
      expect(webhookDcaListTotalNote(cfg)).toBeNull()
    }
  })

  it('★두 줄이 같은 카드에 같이 서지 않는다★ 하락 % 0 이면 총액은 침묵하고 게이트가 맡는다', () => {
    for (const tiers of [1, 2, 3, 10]) {
      for (const dropPct of [0, 0.1, 5]) {
        const cfg = { ...SAVED, dca_max_tiers: tiers, dca_drop_pct: dropPct }
        const gate = webhookDcaListGateApplies(cfg)
        const total = webhookDcaListTotalApplies(cfg)
        expect(gate && total).toBe(false)
      }
    }
    expect(webhookDcaListTotalApplies({ ...SAVED, dca_drop_pct: 0 })).toBe(false)
    expect(webhookDcaListGateApplies({ ...SAVED, dca_drop_pct: 0 })).toBe(true)
  })

  it('물타기를 안 쓴 웹훅(차수 1·칸 없음)에는 아무 말도 하지 않는다 — 새 사실이 0개다', () => {
    expect(webhookDcaListTotalApplies({ ...SAVED, dca_max_tiers: 1 })).toBe(false)
    expect(webhookDcaListTotalApplies({})).toBe(false)
    expect(webhookDcaListTotalApplies(null)).toBe(false)
    expect(webhookDcaListTotalApplies(undefined)).toBe(false)
    expect(webhookDcaListTotalNote(null)).toBeNull()
  })

  it('1차 투입금이 없거나 0 이하인 응답에는 0원이라고 적지 않는다', () => {
    for (const v of [0, -1, null, undefined]) {
      expect(webhookDcaListTotalApplies({ ...SAVED, entry_size_value: v as number | null })).toBe(false)
    }
  })

  it('차수·배수가 범위를 벗어나도 거짓을 적지 않는다 — 1~10 · 배수 1 이상으로 가둔다', () => {
    expect(webhookDcaListTotalShort({ ...SAVED, dca_max_tiers: 99 })).toContain('10차까지')
    // 배수 0·음수는 1 로 가둔다 — 줄어드는 투입금을 지어내지 않는다.
    expect(webhookDcaListTotalShort({ ...SAVED, dca_multiplier: 0 }))
      .toBe(webhookDcaListTotalShort({ ...SAVED, dca_multiplier: 1 }))
    expect(webhookDcaListTotalShort({ ...SAVED, dca_multiplier: -3 }))
      .toBe(webhookDcaListTotalShort({ ...SAVED, dca_multiplier: 1 }))
  })

  it('★고칠 길과 그 대가를 적는다★ 카드에 ‹수정›이 0개라 삭제 후 다시 만들기뿐이다', () => {
    const note = webhookDcaListTotalNote(SAVED) as string
    expect(note).toContain('삭제하고 다시 만드세요')
    expect(note).toContain('URL은 즉시 무효화')
    expect(note).toContain('트레이딩뷰')
    expect(note).not.toContain('취소하고')
  })

  it('★없는 화면을 가리키지 않는다★ 웹훅 목록에 「표」·「예상필요금액」·「수정」은 0개다', () => {
    const both = (webhookDcaListTotalShort(SAVED) as string) + webhookDcaListTotalNote(SAVED)
    expect(both).not.toContain('예상필요금액')
    expect(both).not.toContain('위 표')
    expect(both).not.toContain('수정 버튼')
    expect(src()).not.toMatch(/>\s*수정\s*</)
  })

  it('★배선이 빠지면 빨강★ 카드가 저장된 다섯 칸을 실제로 읽는다', () => {
    const s = src()
    expect(s).toContain('webhookDcaListTotalApplies(cfg)')
    expect(s).toContain('webhookDcaListTotalNote(cfg)')
    expect(s).toContain('webhookDcaListTotalShort(cfg)')
  })

  it('★백엔드는 이미 보내 준다★ 금액 세 칸이 응답 화이트리스트 안이다', () => {
    const wl = readFileSync(resolve(__dirname, '../../../alpha-backend/app/api/routes/marketplace.py'), 'utf8')
    const block = wl.slice(wl.indexOf('STRATEGY_SETTING_FIELDS = ('))
    for (const f of ['entry_size_type', 'entry_size_value', 'dca_multiplier']) {
      expect(block).toContain(`"${f}"`)
    }
  })
})
