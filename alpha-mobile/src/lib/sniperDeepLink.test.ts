// @vitest-environment node
// ↑ 아래 «전제» 묶음이 소스 글자를 읽는다 — DOM 이 0곳이다.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { sniperDeepLinkId, sniperDeepLinkNote } from './sniperDeepLink'
import { instanceDeepLinkId } from './instanceDeepLink'
import { INSTANCE_LIST_WHERE } from './instanceStartGuide'

/** 주석을 걷은 소스 — 「그려지는 자리에 있는가」를 재려면 주석은 빼야 한다. */
const code = (rel: string) =>
  readFileSync(join(__dirname, '..', '..', rel), 'utf-8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

describe('sniperDeepLinkId — 봇 알림이 실어 온 계좌 번호', () => {
  it('양의 정수만 읽는다', () => {
    expect(sniperDeepLinkId('7')).toBe(7)
    expect(sniperDeepLinkId(7)).toBe(7)
    expect(sniperDeepLinkId('007')).toBe(7)
  })

  it('다룰 수 없는 값은 null — 엉뚱한 봇을 짚지 않는다', () => {
    for (const raw of ['', '  ', 'abc', '0', '-3', '1.5', null, undefined, {}, true]) {
      expect(sniperDeepLinkId(raw)).toBeNull()
    }
  })

  it('같은 키가 두 번 실리면 마지막 것이 이번 이동의 값이다', () => {
    expect(sniperDeepLinkId(['3', '9'])).toBe(9)
  })

  it('★되짚개★ 자동 시작 실패 푸시와 «같은 한 벌» 로 읽는다', () => {
    // 두 벌로 두면 한쪽만 고쳐질 때 두 알림이 서로 다르게 움직인다.
    for (const raw of ['7', '007', ['3', '9'], 'abc', '0', null]) {
      expect(sniperDeepLinkId(raw)).toEqual(instanceDeepLinkId(raw))
    }
  })
})

describe('sniperDeepLinkNote — 가리킨 계좌를 못 찾은 회', () => {
  it('찾았으면 아무 줄도 그리지 않는다', () => {
    expect(sniperDeepLinkNote(7, true, true)).toBeNull()
  })

  it('번호를 못 읽었으면 아무 줄도 그리지 않는다', () => {
    expect(sniperDeepLinkNote(null, false, true)).toBeNull()
  })

  it('★목록을 아직 못 읽었으면 «없다» 고 단정하지 않는다(§178)★', () => {
    expect(sniperDeepLinkNote(7, false, false)).toBeNull()
  })

  it('못 찾았으면 «다른 계좌의 봇을 보고 있다» 는 사실을 적는다', () => {
    const note = sniperDeepLinkNote(7, false, true)
    expect(note).toContain('#7')
    expect(note).toContain('지금 선택된 계좌의 봇')
    // 넓혀 말하지 않는다 — 삭제됐다고 단정하지 않는다.
    expect(note).not.toContain('삭제')
  })

  it('★조각 ᵈʳᵛ-o¹ᵇ⁷★ 계좌를 «고를 수 있는» 자리를 짚는다 — 「계좌 탭」 이 아니다', () => {
    const note = sniperDeepLinkNote(7, false, true)!
    expect(note).toContain(INSTANCE_LIST_WHERE)
    // 하단 「계좌」 탭에는 계좌를 고르는 자리가 0곳이다(아래 «전제» 묶음이 센다).
    expect(note).not.toContain('계좌 탭')
  })
})

describe('★전제 자체★ 계좌를 고르는 자리는 하단 「계좌」 탭에 0곳이다', () => {
  it('`setActive` 를 부르는 계좌 목록은 `(tabs)/instances.tsx` 뿐이고, 「계좌」 탭에는 없다', () => {
    expect(code('app/(tabs)/instances.tsx')).toContain('setActive(inst.id)')
    // 하단 탭 「계좌」 = 잔고·체결·미체결·수익현황 화면. 고를 자리가 없다.
    expect(code('app/(tabs)/account.tsx')).not.toContain('setActive')
  })

  it('그 계좌 목록은 탭줄에 서지 않는다 — 「시스템」 탭을 거쳐야 닿는다', () => {
    const l = code('app/(tabs)/_layout.tsx')
    expect(l).toContain('name="instances" options={{ href: null }}')
    // 「계좌」 는 탭줄에 실재하는 이름이다 — 그래서 옛 안내가 «없는 이름» 걸개를 통과했다.
    expect(l).toContain("title: '계좌'")
  })
})
