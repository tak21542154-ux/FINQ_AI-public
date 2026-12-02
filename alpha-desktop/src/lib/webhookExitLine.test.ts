/**
 * 웹훅 **목록 카드**의 익절·손절 줄 — 배선과 엔진 사실의 대조.
 *
 * ★새 함수를 만들지 않았다★ 표기·판정은 예약매매 목록이 쓰는 `lib/exitGate` 한 벌과
 * 공용 컴포넌트 `AutoHoldBadge` 다. 그래서 이 파일은 **문구를 정의하지 않고**
 * ⑴ 저장값 → 화면 글자, ⑵ 엔진 코드가 아직 그렇게 도는지, ⑶ 카드가 그 함수를 실제로
 * 부르는지 를 재기만 한다. 배선이 빠지면 빨강이다.
 *
 * 왜 필요했나(2026-10-02 소스로 셈) — 익절·손절은 웹훅 만들기 폼의 **필수칸**이고
 * `useState('5')`·`useState('7')` 로 미리 채워져 있어 한 글자도 안 고치고 만든 웹훅에도
 * 반드시 값이 있는데, 목록 카드가 읽는 `cfg` 키에 그 둘이 **0개**였다. 카드에 ‹수정›이
 * 0개라 저장된 뒤 그 숫자를 다시 볼 화면이 어디에도 없었다.
 */

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { exitSavedCutText, exitSavedGateNote, exitSavedGateShort, exitSavedTpText } from './exitGate'

const PANEL = resolve(__dirname, '../components/webhooks/WebhookPanel.tsx')
const ENGINE = resolve(__dirname, '../../../alpha-backend/app/engine/scheduled_strategy_engine.py')
const WHITELIST = resolve(__dirname, '../../../alpha-backend/app/api/routes/marketplace.py')
const src = () => readFileSync(PANEL, 'utf8')

/** 폼 기본값 그대로 만든 웹훅의 저장값(`WebhookPanel.tsx` — 익절 5 · 손절 7). */
const SAVED = { takeProfitPct: 5, stopLossPct: 7 }

/** 카드가 두 함수에 넘기는 꼴 그대로 — 한 줄로 이어 찍는다(`🎯 TP +5% / SL -7%`). */
const line = (cfg: { takeProfitPct: unknown; stopLossPct: unknown; holdLinePct?: unknown }) =>
  `${exitSavedTpText(cfg as never)} / ${exitSavedCutText(cfg as never)}`

describe('웹훅 카드 익절·손절 줄 — 저장값이 화면 글자가 된다', () => {
  it('폼 기본값(5·7)으로 만든 웹훅은 「TP +5% / SL -7%」 다', () => {
    expect(line(SAVED)).toBe('TP +5% / SL -7%')
  })

  it('★보유선이 켜지면 손절선이 아니라 그 선을 찍는다★ 엔진이 손절선을 평가조차 안 한다', () => {
    // 보유선 -5% · 손절 7 → 엔진은 -5% 에서 끊는다. `SL -7%` 로 찍으면 틀린 금액을 말한다.
    expect(line({ ...SAVED, holdLinePct: 5 })).toBe('TP +5% / 보유선 -5%')
    // 0·음수 보유선에서 엔진은 손절선으로 되돌아간다 — 지어낸 보유선을 찍지 않는다.
    expect(line({ ...SAVED, holdLinePct: 0 })).toBe('TP +5% / SL -7%')
    expect(line({ ...SAVED, holdLinePct: -5 })).toBe('TP +5% / SL -7%')
  })

  it('★부호가 겹치지 않는다★ 음수로 저장된 값도 읽을 수 있는 글자가 된다', () => {
    // 손절은 엔진이 `-abs()` 라 같은 자리에서 끊는다 → 크기로 찍는다.
    expect(line({ takeProfitPct: 5, stopLossPct: -7 })).toBe('TP +5% / SL -7%')
    // 익절은 `abs` 가 없다 — 음수는 진입 직후 청산이라 부호를 숨기면 거짓말이 된다.
    expect(line({ takeProfitPct: -5, stopLossPct: 7 })).toBe('TP -5% / SL -7%')
  })

  it('★모르는 값은 아는 척하지 않는다(§178)★ 구버전 응답은 `?` 로 찍는다', () => {
    expect(line({ takeProfitPct: null, stopLossPct: null })).toBe('TP ? / SL -?')
    expect(line({ takeProfitPct: undefined, stopLossPct: undefined })).toBe('TP ? / SL -?')
  })

  it('★제대로 저장된 웹훅에는 경고가 한 글자도 안 뜬다★ 기본값 5·7 은 침묵이다', () => {
    expect(exitSavedGateShort(SAVED)).toBeNull()
    expect(exitSavedGateNote(SAVED)).toBeNull()
  })

  it('0 으로 저장된 익절·손절은 「안 돈다」고 말한다 — `SL -0%` 는 본전이 아니다', () => {
    expect(exitSavedGateShort({ takeProfitPct: 0, stopLossPct: 0 })).toBe(
      '목표 수익률 0 — 익절이 실행되지 않음 · 손절률 0 — 손절이 실행되지 않음',
    )
    // 보유선이 켜진 회의 손절 0 은 결함이 아니다 — 안 쓰는 칸이라 침묵한다.
    expect(exitSavedGateShort({ takeProfitPct: 5, stopLossPct: 0, holdLinePct: 5 })).toBeNull()
  })

  it('★없는 길을 가리키지 않는다★ 카드에 ‹수정›이 0개라 안내는 취소·재등록을 가리킨다', () => {
    const note = exitSavedGateNote({ takeProfitPct: 0, stopLossPct: 0 }) as string
    expect(note).toContain('다시 등록')
    expect(src()).not.toMatch(/>\s*수정\s*</)
  })
})

describe('엔진이 아직 그렇게 도는가 — 백엔드 소스로 대조', () => {
  it('익절·손절 0 은 `or 999` 로 영원히 평가되지 않는다', () => {
    const s = readFileSync(ENGINE, 'utf8')
    expect(s).toContain('if change_pct >= (strategy.take_profit_pct or 999)')
    expect(s).toContain('change_pct <= -abs(strategy.stop_loss_pct or 999)')
  })

  it('보유선이 0보다 크면 손절선을 평가조차 안 한다(`if/elif`)', () => {
    const s = readFileSync(ENGINE, 'utf8')
    expect(s).toContain('if hold_line and hold_line > 0:')
    expect(s).toContain('return "hold_line_stop"')
  })

  it('자동보유선이 켜진 회는 정규 익절을 건너뛴다(그 분기에서 `return`)', () => {
    const s = readFileSync(ENGINE, 'utf8')
    expect(s).toContain('if getattr(strategy, "auto_hold_enabled", False)')
    expect(s).toContain('자동보유선 관리 중 — 정규 매도 로직 스킵')
  })

  it('★백엔드는 이미 보내 준다★ 네 칸이 응답 화이트리스트 안이다', () => {
    const wl = readFileSync(WHITELIST, 'utf8')
    const block = wl.slice(wl.indexOf('STRATEGY_SETTING_FIELDS = ('))
    for (const f of ['take_profit_pct', 'stop_loss_pct', 'hold_line_pct', 'auto_hold_enabled']) {
      expect(block).toContain(`"${f}"`)
    }
    // 런타임 값인 `auto_hold_level` 은 화이트리스트 밖이다 — 웹훅 설정엔 들어올 수 없다.
    expect(block).not.toContain('"auto_hold_level"')
  })
})

describe('배선이 빠지면 빨강', () => {
  it('카드가 저장된 익절·손절·보유선을 실제로 읽는다', () => {
    const s = src()
    expect(s).toContain('exitSavedTpText({ takeProfitPct: cfg.take_profit_pct })')
    expect(s).toContain('stopLossPct: cfg.stop_loss_pct')
    expect(s).toContain('cfg.hold_line_pct')
  })

  it('안 도는 두 경우를 카드가 실제로 말한다 — 게이트 줄 + 자동보유선 배지', () => {
    const s = src()
    expect(s).toContain('exitSavedGateShort({')
    expect(s).toContain('exitSavedGateNote({')
    expect(s).toContain('<AutoHoldBadge')
    expect(s).toContain('cfg.auto_hold_enabled')
  })

  it('★폼이 그 둘을 보내는 게 먼저다★ 필수칸이고 기본값이 5·7 이다', () => {
    const s = src()
    expect(s).toContain('take_profit_pct: Number(takeProfit)')
    expect(s).toContain('stop_loss_pct: Number(stopLoss)')
    expect(s).toContain("useState('5')")
    expect(s).toContain("useState('7')")
    // 둘 다 >0 을 요구한다 — 폼을 거친 웹훅에 0 은 들어올 수 없다.
    expect(s).toContain('Number(takeProfit) > 0')
    expect(s).toContain('Number(stopLoss) > 0')
  })
})
