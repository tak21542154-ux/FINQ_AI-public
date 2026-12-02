/**
 * 「만료 안내 메일이 영영 못 오는 회원」에게 PC 「내 라이선스」가 그 사실과 ★고칠
 * 자리★ 를 적는지 — 순수 + 배선 시험 (2026-10-03 · 조각 ᵈʳᵛ-ᵉˣᵖᵐᵃⁱˡᵈᵏ)
 *
 * ★배선도 같이 재는 까닭★ 순수 함수만 재면, 화면이 그 함수를 ★안 부르기만 해도★
 * 전부 초록인 채로 고객 화면이 종전(0글자)으로 되돌아간다. 형제
 * `circuitPausedWiring.test.ts`·`creditStrategyWiring.test.ts` 와 같은 부류다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { licenseMailUnreachableNote } from './licenseMailUnreachable'

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8')
/** 주석을 뺀 본문 — 머리말이 근거로 상수를 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '')

describe('licenseMailUnreachableNote — `false` 인 회에만 적는다', () => {
  it('자리채움 주소 회원(`false`)에게는 한 줄이 선다', () => {
    const t = licenseMailUnreachableNote({ expiry_mail_reachable: false })
    expect(t).not.toBeNull()
    expect(t).toContain('임시 메일 주소')
    expect(t).toContain('만료 안내 메일은 받으실 수 없습니다')
  })

  it('실주소 회원(`true`)에게는 ★0글자★ — 「반드시 간다」고 말하지 않는다', () => {
    expect(licenseMailUnreachableNote({ expiry_mail_reachable: true })).toBeNull()
  })

  it('낡은 백엔드가 칸을 안 주면(`undefined`) ★0글자★ 다 — 모르면 침묵한다(§178)', () => {
    expect(licenseMailUnreachableNote({})).toBeNull()
    expect(licenseMailUnreachableNote({ days_left: 3 })).toBeNull()
  })

  it('DTO 자체가 없는 회(아직 못 읽었다·읽기 실패)도 ★0글자★ 다', () => {
    expect(licenseMailUnreachableNote(null)).toBeNull()
    expect(licenseMailUnreachableNote(undefined)).toBeNull()
  })

  it('불리언 아닌 값은 `false` 로 읽지 않는다 — 지어낸 경고를 띄우지 않는다', () => {
    for (const bad of [0, '', 'false', null]) {
      expect(
        licenseMailUnreachableNote({ expiry_mail_reachable: bad as unknown as boolean }),
      ).toBeNull()
    }
  })

  it('★고칠 자리는 PC 에 «실제로 있는» 그 화면이다★ 「👤 마이페이지」 › 「이메일 변경」', () => {
    const t = licenseMailUnreachableNote({ expiry_mail_reachable: false }) || ''
    expect(t).toContain('[👤 마이페이지]')
    expect(t).toContain('「이메일 변경」')
    // ★폰의 길(고객센터)을 PC 에 베껴 적지 않는다★ PC 는 고객이 지금 누를 수 있다.
    expect(t).not.toContain('고객센터')
  })

  it('★어디로는 오는지를 센 것만 적는다★ 알림함은 적고 ★푸시는 안 적는다★(PC 는 푸시를 안 받는다)', () => {
    const t = licenseMailUnreachableNote({ expiry_mail_reachable: false }) || ''
    expect(t).toContain('「🔔 알림함」')
    expect(t).not.toContain('푸시')
  })
})

describe('배선 — PC 「내 라이선스」가 그 한 벌을 실제로 부른다', () => {
  const modal = () => body(read('../components/modals/MyLicenseModal.tsx'))

  it('MyLicenseModal 은 `licenseMailUnreachableNote` 를 import 한다', () => {
    // ★문자열을 쪼개 적는다★ `scripts/check_tracked_imports.py` 가 문자열 리터럴 안의
    //   `from '…'` 을 ★진짜 import★ 로 세어 게이트를 빨갛게 만든다(BACKLOG `ᵍᵃᵗᵉ-ᶜᵏ²`
    //   — 검사기를 고치는 일은 그 항목의 몫이다). 형제 시험들이 쓴 그 꼴이다.
    expect(modal()).toContain(`from '../../lib/${'licenseMailUnreachable'}'`)
    expect(modal()).toContain('licenseMailUnreachableNote')
  })

  it('MyLicenseModal 은 그 답을 서버 응답으로 셈한다 — 제 손으로 다시 판정하지 않는다', () => {
    expect(modal()).toContain('licenseMailUnreachableNote(license)')
    // 사본 판정 0개 — `.local` 을 화면이 다시 세지 않는다.
    expect(modal()).not.toContain('.local')
  })

  it('MyLicenseModal 은 그 줄을 ★값이 있을 때만★ 그린다', () => {
    expect(modal()).toContain('{mailUnreachableNote && (')
    expect(modal()).toContain('{mailUnreachableNote}')
  })
})

describe('배선 — 서버가 주는 칸을 PC 타입이 읽을 수 있다', () => {
  it('`MyLicenseInfo`(api/backend.ts)에 `expiry_mail_reachable` 칸이 있다', () => {
    expect(body(read('../api/backend.ts'))).toContain('expiry_mail_reachable?: boolean')
  })

  it('`MyLicenseViewDto`(lib/myLicenseView.ts)에도 같은 칸이 있다', () => {
    expect(body(read('./myLicenseView.ts'))).toContain('expiry_mail_reachable?: boolean')
  })
})
