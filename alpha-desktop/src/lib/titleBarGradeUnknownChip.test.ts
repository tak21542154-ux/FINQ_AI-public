/**
 * PC 창 맨 위가 «내 주문 한도가 체험판으로 걸려 있다»를 말하는지 잰다
 * (2026-10-01 · BACKLOG `ᵈʳᵛ-ᵘⁿᵍʳᵈⁿᵒᵗᵉ³` ㈓).
 *
 * ★고객이 겪던 일★ 돈을 낸 고객의 등급이 `"paid"` 로만 적혀 있으면 서버가 체험판
 * 한도(종목당 50만원)로 실계좌 주문을 막는다. PC 에서 그 사실이 적힌 자리는
 * ⑴ 거부 사유(막힌 뒤) ⑵ 「내 라이선스」 창(배지를 눌러 들어가야 닿는다) 둘뿐이라,
 * 앱을 켜서 보는 화면에는 **0곳**이었다. 폰 홈은 이미 말한다(`7f753b542`).
 *
 * ★§178★ 문장을 이 앱이 짓지 않는다 · 한도 값이 이 파일에 0곳이다 ·
 * 「올려 준다」는 약속이 0글자다 — 아래 계약 시험이 글자로 못 박는다.
 */
import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  titleBarGradeUnknownChip,
  TITLEBAR_UNKNOWN_GRADE_LABEL,
} from './titleBarGradeUnknownChip'
import type { MyLicenseViewDto } from './myLicenseView'

/** 서버 `order_validator.unknown_grade_text('paid')` 가 실제로 내는 문장. */
const NOTE =
  '결제 등급이 «paid» 로만 적혀 있어 등급별 한도를 찾지 못했습니다.' +
  ' 체험판 한도가 적용된 상태입니다. 결제하신 등급으로 맞추려면 고객센터에 문의해 주세요.'

/** 서버(`account.py` 의 `limits.order_limits`)가 실제로 보내는 꼴. */
const dtoWith = (extra: Record<string, unknown> = {}): MyLicenseViewDto => ({
  ok: true,
  has_license: true,
  limits: {
    order_limits: {
      per_stock: 500_000,
      daily: 1_000_000,
      max_stocks: 3,
      daily_loss: 100_000,
      unknown_grade: 'paid',
      unknown_grade_note: NOTE,
      ...extra,
    },
  },
})

describe('titleBarGradeUnknownChip — 그린다', () => {
  it('★등급이 한도표에 없으면 창 맨 위가 말한다 — 주문을 내 보기 전에 읽는다★', () => {
    const chip = titleBarGradeUnknownChip(dtoWith())
    expect(chip).not.toBeNull()
    expect(chip!.label).toBe(TITLEBAR_UNKNOWN_GRADE_LABEL)
    // 전문에는 서버가 준 문장이 **글자 그대로** 들어 있다(거부 사유와 같은 말).
    expect(chip!.title.startsWith(NOTE)).toBe(true)
    expect(chip!.title).toContain('눌러서 주문 한도 보기')
  })

  it('등급 낱말이 달라도 서버 문장을 그대로 싣는다(이관 유료회원 등)', () => {
    const other = NOTE.replace('«paid»', '«legacy_paid»')
    const chip = titleBarGradeUnknownChip(dtoWith({ unknown_grade_note: other }))
    expect(chip!.title.startsWith(other)).toBe(true)
  })
})

describe('titleBarGradeUnknownChip — 안 그린다 (§178 · 새로 시끄러워지는 회 0건)', () => {
  it('제 등급의 한도를 그대로 받은 회 — 칩이 없다', () => {
    const chip = titleBarGradeUnknownChip({
      ok: true,
      limits: {
        order_limits: {
          per_stock: 50_000_000,
          daily: 200_000_000,
          max_stocks: 20,
          daily_loss: 10_000_000,
          unknown_grade: null,
          unknown_grade_note: null,
        },
      },
    })
    expect(chip).toBeNull()
  })

  it('낡은 백엔드 — `order_limits` 가 없으면 아무 말도 하지 않는다', () => {
    expect(titleBarGradeUnknownChip({ ok: true, limits: {} })).toBeNull()
    expect(titleBarGradeUnknownChip({ ok: true })).toBeNull()
  })

  it('조회 실패·응답 없음 — 모르는 것을 말하지 않는다', () => {
    expect(titleBarGradeUnknownChip(null)).toBeNull()
    expect(titleBarGradeUnknownChip(undefined)).toBeNull()
    expect(titleBarGradeUnknownChip({ ok: false, limits: dtoWith().limits })).toBeNull()
  })

  it('★`unknown_grade` 만 오고 문장이 없으면 우리가 지어 붙이지 않는다★', () => {
    expect(titleBarGradeUnknownChip(dtoWith({ unknown_grade_note: null }))).toBeNull()
    expect(titleBarGradeUnknownChip(dtoWith({ unknown_grade_note: '   ' }))).toBeNull()
  })
})

// ── 서버·화면이 갈라지지 않게 잰다 ──────────────────────────────────────────
const SRC = join(__dirname, 'titleBarGradeUnknownChip.ts')
const TITLEBAR = join(__dirname, '..', 'components', 'TitleBar.tsx')
const VALIDATOR = join(
  __dirname, '..', '..', '..', 'alpha-backend', 'app', 'middleware', 'order_validator.py',
)

describe('계약 — 문장·한도 값을 이 앱이 짓지 않는다', () => {
  it('★띠에 적는 글자는 서버 문장에 그대로 있는 구절이다★', () => {
    if (!existsSync(VALIDATOR)) return // 백엔드가 없는 체크아웃에서는 건너뛴다
    const py = readFileSync(VALIDATOR, 'utf8')
    expect(py).toContain(TITLEBAR_UNKNOWN_GRADE_LABEL)
  })

  it('★한도 값(50만·100만·3종목)이 이 파일에 0곳이다 — 지어 적지 않는다★', () => {
    const src = readFileSync(SRC, 'utf8')
    // 주석의 「종목당 50만원」은 «왜 생겼나»를 적은 것이고 코드가 쓰는 수가 아니다.
    const code = src.replace(/^\s*\*.*$/gm, '').replace(/\/\*\*[\s\S]*?\*\//g, '')
    expect(code).not.toMatch(/500_?000|1_?000_?000|100_?000/)
  })

  it('★「올려·상향·즉시·자동으로」가 0글자다 — 없는 정책을 말하지 않는다★', () => {
    const src = readFileSync(SRC, 'utf8')
    for (const word of ['올려드', '상향', '즉시 적용', '자동으로 맞춰']) {
      expect(src).not.toContain(word)
    }
  })

  it('★창 맨 위가 이 판정을 실제로 그린다 — lib 만 있고 부르는 자리 0곳이면 고객에게 0건★', () => {
    const tb = readFileSync(TITLEBAR, 'utf8')
    expect(tb).toContain('titleBarGradeUnknownChip')
    // 새 조회를 늘리지 않는다 — 만료 배지가 쓰는 그 응답(`license`)을 그대로 읽는다.
    expect(tb).toMatch(/titleBarGradeUnknownChip\(\s*license\s*\)/)
    // 눌러서 네 줄(종목당·일일·동시보유·일일손실)이 적힌 「내 라이선스」로 간다.
    expect(tb).toMatch(/chip[\s\S]{0,400}setShowLicense\(true\)/)
  })

  it('★「내 라이선스」 창과 같은 한 벌로 판정한다 — 두 자리가 갈라질 수 없다★', () => {
    const src = readFileSync(SRC, 'utf8')
    const modal = readFileSync(
      join(__dirname, '..', 'components', 'modals', 'MyLicenseModal.tsx'), 'utf8',
    )
    expect(src).toContain('licenseUnknownGradeNote')
    expect(modal).toContain('licenseUnknownGradeNote')
  })
})
