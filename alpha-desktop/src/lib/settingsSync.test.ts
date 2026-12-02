// settingsSync 시험 — PC·폰이 "같은 값"을 보는지 못질한다 (2026-10-11)
//
// 서버 공통 이름(maxBuyTotal 등)과 PC 이름(totalBuyLimit 등)이 왕복해서
// 값이 안 바뀌는지, 서버에 없는 칸(보유수량·반복매매 등)이 안 사라지는지를
// 잰다. 폰 쪽 같은 이름 파일(`alpha-mobile/src/lib/settingsSync.test.ts`)과
// 왕복 계약이 같아야 한다(둘 다 서버 field 이름이 같다).

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  toServerCommon,
  applyServerCommon,
  HOLD_QTY_CHOICES,
  HOLD_LINE_MODE_CHOICES,
  MAX_TIERS_CHOICES,
  RECURSIVE_CHOICES,
  serverRoundLabel,
  parseServerRound,
  isSyncableRecursiveMaxCycles,
} from './settingsSync'
import { DEFAULT_ENV_SETTINGS, type EnvSettings } from '../store/useEnvSettingsStore'

function clone(s: EnvSettings): EnvSettings {
  return { ...s }
}

describe('toServerCommon — PC 값 → 서버 이름', () => {
  it('전역값 9개가 서버 이름으로 그대로 실린다', () => {
    const s = clone(DEFAULT_ENV_SETTINGS)
    s.totalBuyLimit = '1000000'
    s.perStockBuyLimit = '500000'
    s.dropPct = '-1.5'
    s.multiplier = '2'
    s.blockConsecutive = true
    s.strategyMode = '정지'
    s.aiMode = '정지'
    s.recommendLimit = '20'
    s.alertSound = false

    const out = toServerCommon(s)
    expect(out.maxBuyTotal).toBe('1000000')
    expect(out.maxBuyPerStock).toBe('500000')
    expect(out.defaultBuyRatio).toBe('-1.5')
    expect(out.defaultMultiplier).toBe('2')
    expect(out.consecutiveBuyBlock).toBe(true)
    expect(out.strategyMode).toBe('정지')
    expect(out.aiMode).toBe('정지')
    expect(out.recommendLimit).toBe('20')
    expect(out.alarmSound).toBe('무음')
  })

  it('★PC 기본값은 이미 서버와 같은 말이다★ — 변환 없이 그대로 나간다', () => {
    // 낡은 말을 쓰던 쪽은 폰이었다(기본값 '중지') — PC 기본값은 '실행'/'포착'.
    expect(DEFAULT_ENV_SETTINGS.strategyMode).toBe('실행')
    expect(DEFAULT_ENV_SETTINGS.aiMode).toBe('포착')
    const out = toServerCommon(DEFAULT_ENV_SETTINGS)
    expect(out.strategyMode).toBe('실행')
    expect(out.aiMode).toBe('포착')
  })

  it('알림이 켜져 있으면 "소리"다', () => {
    const s = clone(DEFAULT_ENV_SETTINGS)
    s.alertSound = true
    expect(toServerCommon(s).alarmSound).toBe('소리')
  })

  it('1차 매도전략 6개가 roundSettings["1차"] 로 실린다', () => {
    const s = clone(DEFAULT_ENV_SETTINGS)
    s.targetPct = '5%'
    s.splitBuyCount = '3'
    s.splitBuyInterval = '60'
    s.splitSellCount = '2'
    s.splitSellInterval = '30'
    s.stopLossPct = '-5%'

    const out = toServerCommon(s)
    expect(out.roundSettings?.['1차']).toEqual({
      targetPct: '5%',
      splitBuyN: '3',
      splitBuyInterval: '60',
      splitSellN: '2',
      splitSellInterval: '30',
      stopLossPct: '-5%',
    })
  })
})

describe('applyServerCommon — 서버 값 → PC 설정', () => {
  it('서버 값이 전역값 9개를 덮어쓴다', () => {
    const local = clone(DEFAULT_ENV_SETTINGS)
    const next = applyServerCommon(local, {
      maxBuyTotal: '2000000',
      maxBuyPerStock: '700000',
      defaultBuyRatio: '-2%',
      defaultMultiplier: '3',
      consecutiveBuyBlock: true,
      strategyMode: '정지',
      aiMode: '정지',
      recommendLimit: '15',
      alarmSound: '무음',
    })
    expect(next.totalBuyLimit).toBe('2000000')
    expect(next.perStockBuyLimit).toBe('700000')
    expect(next.dropPct).toBe('-2%')
    expect(next.multiplier).toBe('3')
    expect(next.blockConsecutive).toBe(true)
    expect(next.strategyMode).toBe('정지')
    expect(next.aiMode).toBe('정지')
    expect(next.recommendLimit).toBe('15')
    expect(next.alertSound).toBe(false)
  })

  it('서버 응답이 null/undefined 면 로컬을 그대로 돌려준다', () => {
    const local = clone(DEFAULT_ENV_SETTINGS)
    expect(applyServerCommon(local, null)).toBe(local)
    expect(applyServerCommon(local, undefined)).toBe(local)
  })

  it('서버에 없는 칸은 로컬 값을 지킨다(처음 동기화)', () => {
    const local = clone(DEFAULT_ENV_SETTINGS)
    local.totalBuyLimit = '내_값_그대로'
    const next = applyServerCommon(local, { maxBuyPerStock: '999' })
    expect(next.totalBuyLimit).toBe('내_값_그대로')
    expect(next.perStockBuyLimit).toBe('999')
  })

  it('★보유수량·반복매매·보유선은 서버가 말 안 하면 PC 값을 지킨다★', () => {
    const local = clone(DEFAULT_ENV_SETTINGS)
    local.holdQty = '내_보유수량'
    local.holdLineMode = '손절선사용'
    local.holdLineDone = true
    local.recursive = '사용'
    local.recursiveMaxCycles = '5'
    const next = applyServerCommon(local, {
      roundSettings: { '1차': { targetPct: '서버값' } },
    })
    expect(next.holdQty).toBe('내_보유수량')
    // ★첫 동기화·구버전 서버는 이 칸을 말하지 않는다 — 그 회는 PC 값이 이긴다★
    expect(next.holdLineMode).toBe('손절선사용')
    expect(next.holdLineDone).toBe(true)
    // ★서버가 그 칸을 말하지 않는 회(첫 동기화·구버전 서버)는 PC 값이 이긴다★
    expect(next.recursive).toBe('사용')
    expect(next.recursiveMaxCycles).toBe('5')
    expect(next.targetPct).toBe('서버값')
  })
})

describe('왕복 — 서버에 보낸 값을 그대로 받으면 똑같다', () => {
  it('전역값 9개 + 1차 6개가 toServerCommon → applyServerCommon 왕복에서 보존된다', () => {
    const s = clone(DEFAULT_ENV_SETTINGS)
    s.totalBuyLimit = '1234'
    s.perStockBuyLimit = '5678'
    s.dropPct = '-3%'
    s.multiplier = '5'
    s.blockConsecutive = true
    s.strategyMode = '정지'
    s.aiMode = '정지'
    s.recommendLimit = '7'
    s.alertSound = false
    s.targetPct = '10%'
    s.splitBuyCount = '4'
    s.splitBuyInterval = '45'
    s.splitSellCount = '3'
    s.splitSellInterval = '20'
    s.stopLossPct = '-8%'

    const server = toServerCommon(s)
    const back = applyServerCommon(clone(DEFAULT_ENV_SETTINGS), server)

    expect(back.totalBuyLimit).toBe(s.totalBuyLimit)
    expect(back.perStockBuyLimit).toBe(s.perStockBuyLimit)
    expect(back.dropPct).toBe(s.dropPct)
    expect(back.multiplier).toBe(s.multiplier)
    expect(back.blockConsecutive).toBe(s.blockConsecutive)
    expect(back.strategyMode).toBe(s.strategyMode)
    expect(back.aiMode).toBe(s.aiMode)
    expect(back.recommendLimit).toBe(s.recommendLimit)
    expect(back.alertSound).toBe(s.alertSound)
    expect(back.targetPct).toBe(s.targetPct)
    expect(back.splitBuyCount).toBe(s.splitBuyCount)
    expect(back.stopLossPct).toBe(s.stopLossPct)
  })

  it('★PC ↔ 폰 필드 이름 번역도 서버를 거쳐 왕복한다★ — 폰 totalCap 이 PC totalBuyLimit 로 간다', () => {
    // 폰이 보낸 모양 그대로(알파-모바일 settingsSync.toServerCommon 의 출력과
    // 같은 key 이름) 를 PC 쪽 applyServerCommon 에 먹여, 두 변환기가 실제로
    // 같은 서버 계약을 쓰는지 확인한다.
    const serverFromMobile = {
      maxBuyTotal: '777',
      maxBuyPerStock: '888',
      defaultBuyRatio: '-9%',
      defaultMultiplier: '9배수',
      consecutiveBuyBlock: false,
      strategyMode: '실행',
      aiMode: '포착',
      recommendLimit: '9',
      alarmSound: '소리',
      roundSettings: { '1차': { targetPct: '9%', stopLossPct: '-9%' } },
    }
    const pc = applyServerCommon(clone(DEFAULT_ENV_SETTINGS), serverFromMobile)
    expect(pc.totalBuyLimit).toBe('777')
    expect(pc.perStockBuyLimit).toBe('888')
    expect(pc.targetPct).toBe('9%')
    expect(pc.stopLossPct).toBe('-9%')
  })
})

// ───────────────────────────────────────────────────────────────────────────
// 보유수량(= 절반익절) — ★이 한 칸이 목표선에서 ⟪절반만 파는가 전량 파는가⟫ 를 가른다★
// (2026-10-12 · 조각 `ᵈʳᵛ-ʰˢᵗᵉˡᵉᵍ` ㊀㉡)
// ───────────────────────────────────────────────────────────────────────────
describe('보유수량 — 다른 PC·재설치 뒤에도 따라온다', () => {
  it('네 값이 서버 이름 holdQtyPct 로 실린다', () => {
    for (const v of HOLD_QTY_CHOICES) {
      const s = clone(DEFAULT_ENV_SETTINGS)
      s.holdQty = v
      expect(toServerCommon(s).holdQtyPct).toBe(v)
    }
  })

  it('왕복해도 값이 안 바뀐다 — 50% 로 둔 PC 를 새 PC 가 50% 로 받는다', () => {
    const s = clone(DEFAULT_ENV_SETTINGS)
    s.holdQty = '50'
    const fresh = applyServerCommon(clone(DEFAULT_ENV_SETTINGS), toServerCommon(s))
    expect(fresh.holdQty).toBe('50')
    // ★이것이 돈이 갈리는 자리다★ 기본값(100)이면 목표선에서 전량이 팔렸다.
    expect(DEFAULT_ENV_SETTINGS.holdQty).toBe('100')
  })

  it('★select 에 없는 값은 얹지 않는다★ — 빈칸으로 그려지면 제 설정을 못 읽는다', () => {
    const local = clone(DEFAULT_ENV_SETTINGS)
    local.holdQty = '75'
    for (const bad of ['200', '50%', '', 'null', '0']) {
      expect(applyServerCommon(local, { holdQtyPct: bad }).holdQty).toBe('75')
    }
  })

  it('고를 수 있는 값 목록이 환경설정 select 의 option 과 한 글자도 다르지 않다', () => {
    const screen = readFileSync(
      resolve(__dirname, '../components/modals/EnvSettingsModal.tsx'),
      'utf-8',
    )
    // `{['100', '75', '50', '25'].map((v) => <option …>)}`
    const m = screen.match(/\{\[([^\]]*)\]\.map\(\(v\) => <option key=\{v\} value=\{v\}>\{v\}%<\/option>\)\}/)
    expect(m, '보유수량 select 의 option 목록을 못 찾았다 — 잰 척하지 않는다').toBeTruthy()
    const fromScreen = (m as RegExpMatchArray)[1]
      .split(',')
      .map((t) => t.trim().replace(/^'|'$/g, ''))
      .filter(Boolean)
    expect(fromScreen).toEqual([...HOLD_QTY_CHOICES])
  })

  it('★roundSettings 안에 넣지 않았다★ — 폰이 그 칸을 통째로 새로 쓰면 지워진다', () => {
    const s = clone(DEFAULT_ENV_SETTINGS)
    s.holdQty = '25'
    const server = toServerCommon(s)
    expect(server.holdQtyPct).toBe('25')
    expect(JSON.stringify(server.roundSettings)).not.toContain('25')

    // 폰이 제 1차 묶음만 새로 쓴 모양 — 맨 위 칸은 PATCH 병합이라 살아 있다.
    const afterMobileSave = { ...server, roundSettings: { '1차': { targetPct: '9%' } } }
    expect(applyServerCommon(clone(DEFAULT_ENV_SETTINGS), afterMobileSave).holdQty).toBe('25')
  })

  it('★폰에는 맞출 상대가 0개다 — 소스로 센다★ 폰의 절반익절은 전략마다 켜는 토글이다', () => {
    const mobile = readFileSync(
      resolve(__dirname, '../../../alpha-mobile/src/lib/halfSellEntry.ts'),
      'utf-8',
    )
    expect(mobile).toContain('★폰 전용이다★')
    // 폰 환경설정의 targetWeight·holdMode 는 그 토글과 다른 칸이다.
    expect(mobile).not.toContain('targetWeight')
  })
})

// ───────────────────────────────────────────────────────────────────────────
// 반복매매 — ★이 두 칸이 ⟪청산 뒤 스스로 다시 진입하는가⟫ 를 가른다★
// (2026-10-13 · 조각 `ᵈʳᵛ-ʳᶜʸᶜˢʸⁿᶜ`)
// ───────────────────────────────────────────────────────────────────────────
describe('반복매매 — 다른 PC·재설치 뒤에도 따라온다', () => {
  it('두 값이 서버 이름 recursiveMode 로 실린다', () => {
    for (const v of RECURSIVE_CHOICES) {
      const s = clone(DEFAULT_ENV_SETTINGS)
      s.recursive = v
      expect(toServerCommon(s).recursiveMode).toBe(v)
    }
  })

  it('왕복해도 값이 안 바뀐다 — 「사용 · 3회」로 둔 PC 를 새 PC 가 그대로 받는다', () => {
    const s = clone(DEFAULT_ENV_SETTINGS)
    s.recursive = '사용'
    s.recursiveMaxCycles = '3'
    const fresh = applyServerCommon(clone(DEFAULT_ENV_SETTINGS), toServerCommon(s))
    expect(fresh.recursive).toBe('사용')
    expect(fresh.recursiveMaxCycles).toBe('3')
    // ★이것이 갈리는 자리다★ 기본값이면 한 바퀴 돌고 끝이었다.
    expect(DEFAULT_ENV_SETTINGS.recursive).toBe('사용안함')
  })

  it('★select 에 없는 값은 얹지 않는다★ — 빈칸으로 그려지면 제 설정을 못 읽는다', () => {
    const local = clone(DEFAULT_ENV_SETTINGS)
    local.recursive = '사용'
    for (const bad of ['on', 'true', '', '사용 ', '정지', '실행']) {
      expect(applyServerCommon(local, { recursiveMode: bad }).recursive).toBe('사용')
    }
  })

  it('★한도는 ⟪깎지 않고 뺀다⟫ — 화면에 보이는 수와 실리는 수가 달라지면 안 된다★', () => {
    const local = clone(DEFAULT_ENV_SETTINGS)
    local.recursiveMaxCycles = '7'
    for (const bad of ['101', '200', '-5', '2.5', '3회', 'abc', ' 3']) {
      expect(isSyncableRecursiveMaxCycles(bad)).toBe(false)
      expect(applyServerCommon(local, { recursiveMaxCycles: bad }).recursiveMaxCycles).toBe('7')
    }
    // 빈칸은 그 칸이 ⟪만료까지 무제한⟫ 을 뜻하는 정식 값이라 얹는다.
    for (const ok of ['', '0', '1', '100']) {
      expect(isSyncableRecursiveMaxCycles(ok)).toBe(true)
      expect(applyServerCommon(local, { recursiveMaxCycles: ok }).recursiveMaxCycles).toBe(ok)
    }
  })

  it('옛 저장본(한도 칸이 없는 PC)은 PATCH 본문에 그 칸을 안 넣는다', () => {
    const s = clone(DEFAULT_ENV_SETTINGS)
    delete (s as unknown as Record<string, unknown>).recursiveMaxCycles
    const out = toServerCommon(s)
    expect(out.recursiveMaxCycles).toBeUndefined()
    expect(JSON.parse(JSON.stringify(out))).not.toHaveProperty('recursiveMaxCycles')
  })

  it('★roundSettings 안에 넣지 않았다★ — 폰이 그 칸을 통째로 새로 쓰면 지워진다', () => {
    const s = clone(DEFAULT_ENV_SETTINGS)
    s.recursive = '사용'
    s.recursiveMaxCycles = '9'
    const server = toServerCommon(s)
    expect(JSON.stringify(server.roundSettings)).not.toContain('사용')
    expect(JSON.stringify(server.roundSettings)).not.toContain('9')

    const afterMobileSave = { ...server, roundSettings: { '1차': { targetPct: '9%' } } }
    const pc = applyServerCommon(clone(DEFAULT_ENV_SETTINGS), afterMobileSave)
    expect(pc.recursive).toBe('사용')
    expect(pc.recursiveMaxCycles).toBe('9')
  })

  it('고를 수 있는 값 목록이 환경설정 select 의 option 과 한 글자도 다르지 않다', () => {
    const screen = readFileSync(
      resolve(__dirname, '../components/modals/EnvSettingsModal.tsx'),
      'utf-8',
    )
    const m = screen.match(
      /set\('recursive',[\s\S]{0,400}?<\/select>/,
    )
    expect(m, '반복매매 select 를 못 찾았다 — 잰 척하지 않는다').toBeTruthy()
    const opts = [...(m as RegExpMatchArray)[0].matchAll(/<option value="([^"]*)">/g)].map((x) => x[1])
    expect(opts).toEqual([...RECURSIVE_CHOICES])
  })

  it('★폰에는 맞출 상대가 0개다 — 소스로 센다★ 폰의 반복매매는 전략 폼마다 켜는 토글이다', () => {
    const form = readFileSync(
      resolve(__dirname, '../../../alpha-mobile/app/scheduled-new.tsx'),
      'utf-8',
    )
    expect(form).toContain('const [recursive, setRecursive] = useState(false)')
    // 폰 ⟪설정 저장소⟫ 에는 그 칸이 없다 — 환경설정 값이 아니라 폼 상태다.
    const store = readFileSync(
      resolve(__dirname, '../../../alpha-mobile/src/store/settings.ts'),
      'utf-8',
    )
    expect(store).not.toContain('recursive')
  })

  it('★한도 범위를 한 곳에서만 읽는다★ — 등록이 깎는 그 범위와 같다', () => {
    const src = readFileSync(resolve(__dirname, 'settingsSync.ts'), 'utf-8')
    expect(src).toContain("import { FORM_SAVE_RECURSIVE_MAX } from './scheduledEntry'")
    expect(src).toContain('FORM_SAVE_RECURSIVE_MAX.min')
    expect(src).toContain('FORM_SAVE_RECURSIVE_MAX.max')
  })

  it('★네 등록 경로가 이 값을 그대로 싣는다 — 소스로 센다★ (동기화가 돈을 가르는 이유)', () => {
    for (const rel of [
      '../components/trading/StrategyForm.tsx',
      '../components/condition/RegisterConfirmModal.tsx',
      '../components/modals/ImageProposeModal.tsx',
      '../components/trading/AIRecommendations.tsx',
    ]) {
      const src = readFileSync(resolve(__dirname, rel), 'utf-8')
      expect(src, `${rel} 가 반복매매를 안 싣는다 — 전제가 바뀌었다`).toMatch(/recursive/)
    }
  })
})

// ───────────────────────────────────────────────────────────────────────────
// 보유선 — ★이 칸이 ⟪손절선으로 끊기는가 보유선으로 끊기는가⟫ 를 가른다★
// (2026-10-13 · 조각 `ᵈʳᵛ-ʰˡⁿˢʸⁿᶜ`)
// 「목표가보유」일 때만 전략폼에 보유선 칸이 서고, 그 칸이 실리면 엔진은
// 손절선을 아예 평가하지 않는다(`scheduled_strategy_engine.py` 의 `elif`).
// ───────────────────────────────────────────────────────────────────────────

describe('보유선 — 다른 PC·재설치 뒤에도 따라온다', () => {
  it('두 값이 서버 이름 holdLineMode 로 실린다', () => {
    for (const v of HOLD_LINE_MODE_CHOICES) {
      const s = clone(DEFAULT_ENV_SETTINGS)
      s.holdLineMode = v
      expect(toServerCommon(s).holdLineMode).toBe(v)
    }
  })

  it('왕복해도 값이 안 바뀐다 — 「손절선사용 · 완」 으로 둔 PC 를 새 PC 가 그대로 받는다', () => {
    const s = clone(DEFAULT_ENV_SETTINGS)
    s.holdLineMode = '손절선사용'
    s.holdLineDone = true
    const fresh = applyServerCommon(clone(DEFAULT_ENV_SETTINGS), toServerCommon(s))
    expect(DEFAULT_ENV_SETTINGS.holdLineMode).toBe('목표가보유선')  // 종전 새 PC 가 보던 값
    expect(fresh.holdLineMode).toBe('손절선사용')
    expect(fresh.holdLineDone).toBe(true)
  })

  it('★select 에 없는 값은 얹지 않는다★ — 특히 폼에만 있는 「자동보유선」', () => {
    const local = clone(DEFAULT_ENV_SETTINGS)
    local.holdLineMode = '손절선사용'
    for (const bad of ['자동보유선', '목표가보유', '', '보유선']) {
      expect(applyServerCommon(local, { holdLineMode: bad }).holdLineMode).toBe('손절선사용')
    }
    // 불린이 아닌 [완] 값도 얹지 않는다.
    expect(applyServerCommon(local, { holdLineDone: 'true' as unknown as boolean }).holdLineDone)
      .toBe(DEFAULT_ENV_SETTINGS.holdLineDone)
  })

  it('옛 저장본([완] 칸이 없는 PC)은 PATCH 본문에 그 칸을 안 넣는다', () => {
    const s = clone(DEFAULT_ENV_SETTINGS)
    delete (s as Partial<EnvSettings>).holdLineDone
    const body = toServerCommon(s)
    expect(body.holdLineDone).toBeUndefined()
    expect(JSON.stringify(body)).not.toContain('holdLineDone')
  })

  it('★roundSettings 안에 넣지 않았다★ — 폰이 그 칸을 통째로 새로 쓰면 지워진다', () => {
    const s = clone(DEFAULT_ENV_SETTINGS)
    s.holdLineMode = '손절선사용'
    s.holdLineDone = true
    const server = toServerCommon(s)
    expect(JSON.stringify(server.roundSettings)).not.toContain('손절선사용')
    expect(JSON.stringify(server.roundSettings)).not.toContain('holdLine')

    // 폰이 제 1차 묶음만 새로 쓴 모양 — 맨 위 칸은 PATCH 병합이라 살아 있다.
    const afterMobileSave = { ...server, roundSettings: { '1차': { targetPct: '9%' } } }
    const pc = applyServerCommon(clone(DEFAULT_ENV_SETTINGS), afterMobileSave)
    expect(pc.holdLineMode).toBe('손절선사용')
    expect(pc.holdLineDone).toBe(true)
  })

  it('고를 수 있는 값 목록이 환경설정 select 의 option 과 한 글자도 다르지 않다', () => {
    const screen = readFileSync(
      resolve(__dirname, '../components/modals/EnvSettingsModal.tsx'),
      'utf-8',
    )
    const m = screen.match(/set\('holdLineMode',[\s\S]{0,400}?<\/select>/)
    expect(m, '보유선 select 를 못 찾았다 — 잰 척하지 않는다').toBeTruthy()
    const opts = [...(m as RegExpMatchArray)[0].matchAll(/<option value="([^"]*)">/g)].map((x) => x[1])
    expect(opts).toEqual([...HOLD_LINE_MODE_CHOICES])
  })

  it('★이 칸이 돈이 나가는 자리를 가른다 — 소스로 센다★ 보유선이 섰으면 손절선은 평가되지 않는다', () => {
    // ⑴ 전략폼은 「목표가보유선」일 때만 그 칸을 싣는다.
    const form = readFileSync(resolve(__dirname, '../components/trading/StrategyForm.tsx'), 'utf-8')
    expect(form).toContain("const [holdLineMode, setHoldLineMode] = useState<'목표가보유선' | '손절선사용' | '자동보유선'>(env.holdLineMode)")
    expect(form).toMatch(/const useHoldLine = holdLineMode === '목표가보유선'/)
    expect(form).toMatch(/hold_line_pct: useHoldLine \?/)
    // ⑵ 엔진은 그 칸이 서면 `stop_loss_pct` 로 내려가지 않는다(`elif`).
    const engine = readFileSync(
      resolve(__dirname, '../../../alpha-backend/app/engine/scheduled_strategy_engine.py'),
      'utf-8',
    )
    expect(engine, '엔진의 보유선/손절선 배타가 바뀌었다 — 전제가 바뀌었다').toMatch(
      /if hold_line and hold_line > 0:[\s\S]{0,200}?elif change_pct <= -abs\(strategy\.stop_loss_pct/,
    )
  })

  it('★폰에는 맞출 상대가 0개다 — 소스로 센다★ 폰 「보유선」 드롭다운은 눌리지 않는다', () => {
    const screen = readFileSync(
      resolve(__dirname, '../../../alpha-mobile/app/(tabs)/system.tsx'),
      'utf-8',
    )
    expect(screen).toContain('<DropTrigger value={holdMode} />')
    expect(screen).not.toContain('onPress={() => setHoldMode')
    // 폰은 그 칸을 서버로 보내지도 않는다 — 제 값을 지킨다고 적어 두었다.
    const mobileSync = readFileSync(
      resolve(__dirname, '../../../alpha-mobile/src/lib/settingsSync.ts'),
      'utf-8',
    )
    expect(mobileSync).toContain('★안 맞춘 칸은 폰이 가진 값을 지킨다★')
  })
})

describe('회차 — 다른 PC·재설치 뒤에도 따라온다', () => {
  it('수(1~10)가 서버·웹·폰이 쓰는 말(「N차」)로 실린다', () => {
    const s = clone(DEFAULT_ENV_SETTINGS)
    s.maxTiers = 7
    expect(toServerCommon(s).defaultRound).toBe('7차')
    s.maxTiers = 10
    expect(toServerCommon(s).defaultRound).toBe('10차')
  })

  it('왕복해도 값이 안 바뀐다 — 「10차」로 둔 PC 를 새 PC 가 10차로 받는다', () => {
    const home = clone(DEFAULT_ENV_SETTINGS)
    home.maxTiers = 10
    const server = toServerCommon(home)
    // 새 PC(재설치 직후) — localStorage 가 기본값 3 이다.
    const fresh = clone(DEFAULT_ENV_SETTINGS)
    expect(fresh.maxTiers).toBe(3)
    expect(applyServerCommon(fresh, server).maxTiers).toBe(10)
  })

  it('★select 에 없는 수는 ⟪깎지 않고 뺀다⟫★ — 고객이 고른 적 없는 회차로 돈이 나가면 안 된다', () => {
    for (const bad of [0, 11, 2.5, -3, Number.NaN, Number.POSITIVE_INFINITY]) {
      const s = clone(DEFAULT_ENV_SETTINGS)
      s.maxTiers = bad
      expect(toServerCommon(s).defaultRound, `${bad} 를 올렸다`).toBeUndefined()
    }
    // 옛 저장본(그 칸이 없는 PC)도 PATCH 본문에 안 들어간다.
    const old = clone(DEFAULT_ENV_SETTINGS)
    delete (old as Partial<EnvSettings>).maxTiers
    expect('defaultRound' in JSON.parse(JSON.stringify(toServerCommon(old)))).toBe(false)
  })

  it('꼴이 틀린 서버 값은 얹지 않는다 — PC 값을 지킨다', () => {
    for (const bad of ['', '0차', '11차', '3', '3회', 3, null, undefined, { v: '3차' }]) {
      const pc = applyServerCommon(clone(DEFAULT_ENV_SETTINGS), { defaultRound: bad } as never)
      expect(pc.maxTiers, `${JSON.stringify(bad)} 를 얹었다`).toBe(DEFAULT_ENV_SETTINGS.maxTiers)
    }
    expect(parseServerRound('1차')).toBe(1)
    expect(parseServerRound('10차')).toBe(10)
    expect(serverRoundLabel(1)).toBe('1차')
  })

  it('★roundSettings 안에 넣지 않았다★ — 폰이 그 칸을 통째로 새로 쓰면 지워진다', () => {
    const s = clone(DEFAULT_ENV_SETTINGS)
    s.maxTiers = 8
    const server = toServerCommon(s)
    expect(server.defaultRound).toBe('8차')
    // 1차 묶음 ⟪안⟫ 에는 그 칸도, 그 값도 0건이다(키 이름 '1차' 는 묶음 이름이다).
    expect(JSON.stringify(server.roundSettings?.['1차'])).not.toContain('차')
    expect(JSON.stringify(server.roundSettings)).not.toContain('defaultRound')
    const afterMobileSave = { ...server, roundSettings: { '1차': { targetPct: '9%' } } }
    expect(applyServerCommon(clone(DEFAULT_ENV_SETTINGS), afterMobileSave).maxTiers).toBe(8)
  })

  it('고를 수 있는 수 목록이 환경설정 select 의 option 과 한 글자도 다르지 않다', () => {
    const screen = readFileSync(
      resolve(__dirname, '../components/modals/EnvSettingsModal.tsx'),
      'utf-8',
    )
    const m = screen.match(/set\('maxTiers',[\s\S]{0,400}?<\/select>/)
    expect(m, '회차 select 를 못 찾았다 — 잰 척하지 않는다').toBeTruthy()
    const opts = [...(m as RegExpMatchArray)[0].matchAll(/\[([\d, ]+)\]\.map/g)].map((x) => x[1])
    expect(opts.length, '회차 option 목록을 못 찾았다').toBe(1)
    expect(opts[0].split(',').map((v) => Number(v.trim()))).toEqual([...MAX_TIERS_CHOICES])
  })

  it('★서버 이름을 지어내지 않았다 — ⟪이미 쓰는 말⟫ 이다(소스로 센다)★', () => {
    // ⑴ 백엔드 payload 가 그 이름을 「N차」 문자열로 선언해 두었다.
    const route = readFileSync(
      resolve(__dirname, '../../../alpha-backend/app/api/routes/settings.py'),
      'utf-8',
    )
    expect(route).toMatch(/defaultRound: Optional\[str\]/)
    // ⑵ 웹 트레이딩이 ★같은 열 값★ 으로 그 칸을 이미 읽고 쓴다.
    const web = readFileSync(
      resolve(__dirname, '../../../alpha-web-trading/src/components/SettingsModal.tsx'),
      'utf-8',
    )
    expect(web).toContain('update("defaultRound", e.target.value)')
    for (const n of MAX_TIERS_CHOICES) expect(web).toContain(`"${n}차"`)
  })

  it('★이 칸이 ⟪얼마가 나가는가⟫ 를 가른다 — 네 등록 경로를 소스로 센다★', () => {
    const read = (rel: string) => readFileSync(resolve(__dirname, rel), 'utf-8')
    // ㉠ 전략폼
    expect(read('../components/trading/StrategyForm.tsx')).toContain(
      'const [limitStep, setLimitStep] = useState(env.maxTiers)',
    )
    // ㉡ 조건검색 등록 확인창
    expect(read('../components/condition/RegisterConfirmModal.tsx')).toContain(
      'const tiers = clamp(Math.round(env.maxTiers ?? 3), 1, 10)',
    )
    // ㉢ 이미지 제안
    expect(read('../components/modals/ImageProposeModal.tsx')).toContain(
      'const tiers = clamp(Math.round(s?.tiers ?? env.maxTiers ?? 3), 1, 10)',
    )
    // ㉣ AI 포착 간편등록 — 한 벌(`aiPickOrderPlan`)을 거쳐 같은 수를 쓴다.
    expect(read('../components/trading/AIRecommendations.tsx')).toContain('envMaxTiers: env.maxTiers,')
    // 넷 다 그 수를 `dca_max_tiers` 로 싣는다.
    for (const rel of [
      '../components/trading/StrategyForm.tsx',
      '../components/condition/RegisterConfirmModal.tsx',
      '../components/modals/ImageProposeModal.tsx',
      '../components/trading/AIRecommendations.tsx',
    ]) {
      expect(read(rel), `${rel} 이 dca_max_tiers 를 안 싣는다`).toContain('dca_max_tiers')
    }
  })

  it('★폰은 이 칸을 서버로 보내지 않는다 — 소스로 센다★ 폰 「회차」 드롭다운은 눌리지 않는다', () => {
    const screen = readFileSync(
      resolve(__dirname, '../../../alpha-mobile/app/(tabs)/system.tsx'),
      'utf-8',
    )
    expect(screen).toContain('<DropTrigger value={round} />')
    expect(screen).not.toContain('onPress={() => setRound')
    const mobileSync = readFileSync(
      resolve(__dirname, '../../../alpha-mobile/src/lib/settingsSync.ts'),
      'utf-8',
    )
    // 폰 `toServerCommon` 에 그 칸이 0건이라 PC 값을 덮어쓸 상대가 없다.
    expect(mobileSync).not.toContain('defaultRound')
  })
})
