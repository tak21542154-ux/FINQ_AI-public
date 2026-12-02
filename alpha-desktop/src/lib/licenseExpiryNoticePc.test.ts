/**
 * PC 「내 라이선스」가 ★만료 안내가 «언제 · 어디로» 오는가★ 를 적는지 —
 * 순수 + 배선 + ★어긋남★ 시험 (2026-10-03 · 조각 ᵈʳᵛ-ᵉˣᵖⁿᵒᵖᶜ)
 *
 * ★배선도 같이 재는 까닭★ 순수 함수만 재면 화면이 그 함수를 ★안 부르기만 해도★
 * 전부 초록인 채로 고객 화면이 종전(0글자)으로 되돌아간다.
 *
 * ★어긋남을 재는 까닭★ 이 줄은 ★백엔드 발송기★ 와 ★폰 문구★ 양쪽에 매여 있다.
 * 발송 갈래가 바뀌거나 폰 목록이 바뀌면 PC 만 거짓을 말하게 되므로, 두 파일을
 * 읽어 세어 둔다(백엔드 쪽은 `alpha-backend/tests/test_expiry_notice_days.py` 가
 * 반대 방향에서 같은 셋을 못질한다).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  EXPIRY_NOTICE_POINTS,
  EXPIRY_NOTICE_CHANNELS_PC,
  licenseExpiryNoticeLine,
} from './licenseExpiryNoticePc'

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8')
/** 주석을 뺀 본문 — 머리말이 근거로 상수를 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '')

/** 발송기가 쳐다보는 회 — `status == "active"` 이고 `end_date` 가 있다. */
const active = { status: 'active', end_date: '2026-11-01T00:00:00Z' }

describe('licenseExpiryNoticeLine — 발송기가 쳐다보는 회에만 적는다', () => {
  it('활성 + 만료일 있는 회원에게 ★시점 셋과 채널 둘★ 이 선다', () => {
    const t = licenseExpiryNoticeLine(active)
    expect(t).not.toBeNull()
    expect(t).toContain('D-3')
    expect(t).toContain('D-1')
    expect(t).toContain('만료 당일')
    expect(t).toContain('「🔔 알림함」')
    expect(t).toContain('메일')
  })

  it('★없는 시점을 약속하지 않는다★ D-7 · D+3 은 한 글자도 없다', () => {
    const t = licenseExpiryNoticeLine(active) || ''
    expect(t).not.toContain('D-7')
    expect(t).not.toContain('D+3')
  })

  it('★푸시는 0글자다★ PC 는 푸시를 받는 앱이 아니다 — 폰 문장을 베껴 적지 않는다', () => {
    expect(licenseExpiryNoticeLine(active) || '').not.toContain('푸시')
    expect(EXPIRY_NOTICE_CHANNELS_PC.join('')).not.toContain('푸시')
  })

  it('★폰의 「시스템 알림」 토글을 짚지 않는다★ PC 화면에 0곳인 자리다', () => {
    expect(licenseExpiryNoticeLine(active) || '').not.toContain('시스템 알림')
  })

  it('만료일이 없으면 ★0글자★ — 발송기가 `if not lic.end_date: continue` 로 건너뛴다', () => {
    expect(licenseExpiryNoticeLine({ status: 'active' })).toBeNull()
    expect(licenseExpiryNoticeLine({ status: 'active', end_date: null })).toBeNull()
  })

  it('활성이 아니면 ★0글자★ — 발송기는 `status == "active"` 만 돈다', () => {
    for (const s of ['expired', 'locked', 'no_license', 'suspended', undefined]) {
      expect(licenseExpiryNoticeLine({ ...active, status: s })).toBeNull()
    }
  })

  it('DTO 자체가 없는 회(아직 못 읽었다·읽기 실패)도 ★0글자★ 다', () => {
    expect(licenseExpiryNoticeLine(null)).toBeNull()
    expect(licenseExpiryNoticeLine(undefined)).toBeNull()
    expect(licenseExpiryNoticeLine({})).toBeNull()
  })
})

describe('메일이 못 닿는 회원 — ★메일을 약속하지 않는다★', () => {
  const unreachable = { ...active, expiry_mail_reachable: false }

  it('`false` 인 회는 채널을 ★한 낱말도★ 적지 않고 시점만 남긴다', () => {
    const t = licenseExpiryNoticeLine(unreachable) || ''
    expect(t).toContain('D-3')
    expect(t).toContain('만료 당일')
    // ★같은 말을 두 번 하지 않는다★ 바로 아래 `licenseMailUnreachableNote` 가
    //   「메일은 못 받는다 · 알림함에 남는다 · 여기서 고친다」 를 이어 적는다.
    expect(t).not.toContain('메일')
    expect(t).not.toContain('알림함')
  })

  it('`true`(실주소)는 채널 둘을 그대로 적는다', () => {
    const t = licenseExpiryNoticeLine({ ...active, expiry_mail_reachable: true }) || ''
    expect(t).toContain('메일')
    expect(t).toContain('「🔔 알림함」')
  })

  it('낡은 백엔드가 칸을 안 주면(`undefined`) 종전 글자 그대로다 — 모르면 침묵한다(§178)', () => {
    expect(licenseExpiryNoticeLine(active)).toBe(
      licenseExpiryNoticeLine({ ...active, expiry_mail_reachable: true }),
    )
  })

  it('불리언 아닌 값을 `false` 로 읽지 않는다 — 지어낸 축소를 하지 않는다', () => {
    for (const bad of [0, '', 'false', null]) {
      expect(
        licenseExpiryNoticeLine({ ...active, expiry_mail_reachable: bad as unknown as boolean }),
      ).toContain('메일')
    }
  })
})

describe('배선 — PC 「내 라이선스」가 그 한 벌을 실제로 부른다', () => {
  const modal = () => body(read('../components/modals/MyLicenseModal.tsx'))

  it('MyLicenseModal 은 `licenseExpiryNoticeLine` 을 import 한다', () => {
    // ★문자열을 쪼개 적는다★ `scripts/check_tracked_imports.py` 가 문자열 리터럴 안의
    //   `from '…'` 을 ★진짜 import★ 로 세어 게이트를 빨갛게 만든다(BACKLOG `ᵍᵃᵗᵉ-ᶜᵏ²`).
    expect(modal()).toContain(`from '../../lib/${'licenseExpiryNoticePc'}'`)
  })

  it('MyLicenseModal 은 그 답을 서버 응답으로 셈한다 — 제 손으로 다시 판정하지 않는다', () => {
    expect(modal()).toContain('licenseExpiryNoticeLine(license)')
    // 사본 판정 0개 — 시점을 화면이 다시 적지 않는다.
    expect(modal()).not.toContain('D-3')
  })

  it('MyLicenseModal 은 그 줄을 ★값이 있을 때만★ 그린다', () => {
    expect(modal()).toContain('{expiryNoticeLine && (')
    expect(modal()).toContain('{expiryNoticeLine}')
  })

  it('★시점 줄이 메일 경고 «위» 다★ 「언제 오는가」 → 「나에게는 못 온다」 순서다', () => {
    const m = modal()
    expect(m.indexOf('{expiryNoticeLine}')).toBeLessThan(m.indexOf('{mailUnreachableNote}'))
  })
})

describe('어긋남 — 백엔드 발송 갈래와 한 벌인가', () => {
  const scheduler = () =>
    read('../../../alpha-backend/app/services/trial_expiry_scheduler.py')

  it('★발송 갈래는 D-3 · D-1 둘뿐이다★ 늘면 이 줄의 시점도 같이 고쳐야 한다', () => {
    const days = [...scheduler().matchAll(/days_left\s*==\s*(\d+)/g)]
      .map((m) => Number(m[1]))
    expect([...new Set(days)].sort((a, b) => a - b)).toEqual([1, 3])
  })

  it('★만료 당일 갈래가 살아 있다★', () => {
    expect(scheduler()).toContain('send_expiry_notification')
  })

  it('★만료 «이후» 재발송 갈래는 없다★ (D+3 을 적지 않는 근거다)', () => {
    expect(scheduler()).not.toMatch(/days_left\s*[=<>]=?\s*-\d/)
  })

  it('★발송기는 체험만이 아니라 `active` 전수를 돈다★ (이 줄을 유료 회원에게도 적는 근거)', () => {
    expect(scheduler()).toContain('License.status == "active"')
    expect(scheduler()).toContain('if not lic.end_date:')
  })
})

describe('어긋남 — 폰 문구와 ★시점★ 은 같고 ★채널★ 은 갈린다', () => {
  const mobile = () => read('../../../alpha-mobile/src/lib/licenseExpiryNotice.ts')

  it('폰과 PC 의 시점 목록이 ★글자까지 같다★', () => {
    const m = body(mobile()).match(
      /EXPIRY_NOTICE_POINTS[^=]*=\s*\[([^\]]*)\]/,
    )
    expect(m).not.toBeNull()
    const phonePoints = (m as RegExpMatchArray)[1]
      .split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean)
    expect(phonePoints).toEqual([...EXPIRY_NOTICE_POINTS])
  })

  it('★폰은 푸시를 적고 PC 는 안 적는다★ — 그 차이가 일부러 둔 것임을 못질한다', () => {
    expect(body(mobile())).toContain('푸시')
    expect(EXPIRY_NOTICE_CHANNELS_PC.join('')).not.toContain('푸시')
  })
})
