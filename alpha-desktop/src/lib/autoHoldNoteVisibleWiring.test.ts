/**
 * 「자동보유선 전략이 ⟪지금 어디까지 왔고 되밀리면 어디서 전량 나가는가⟫」 를
 * PC 가 **글자로** 적는지 — 배선 시험 (2026-10-14 · 조각 ᵈʳᵛ-ᵃᵘᵗᵒʰˡᵈⁿᵗ)
 *
 * ★무엇이 비어 있었나★ `lib/autoHoldNote.ts` 의 `autoHoldNote()` 는 두 가지를
 * 말한다 — ⒜ `auto_hold_level` 을 먹인 **다음 목표 +N%** ⒝ 되밀림 **전량청산선**
 * (플로어 = `first + (level-2)*step` 이라 ★본전(0%)·손실 구간일 수 있다★).
 * 폰 카드는 2026-09 부터 이 문단을 글자로 적는데(`app/(tabs)/scheduled.tsx` ·
 * 같은 이름의 한 벌), PC 공용 배지는 그것을 **`title=` 안에만** 넣어 두었다 —
 * 마우스를 얹고 기다려야 들리는 말이었다. 보이는 줄은 `autoHoldSpecText`(규칙)
 * 하나뿐이어서 ⟪그래서 지금 내 돈이 어느 선에 걸려 있는가⟫ 가 0픽셀이었다.
 *
 * ★왜 소스를 읽어 재나★ 순수 함수 시험(`autoHoldNote` 쪽)은 **문장이 맞는가**만
 * 센다 — 그 문장을 `title` 로 되돌려 넣어도 초록불이다. 이 파일이 세는 것은
 * 「보이는 자리에 있는가」 하나다. 형제 `scheduledExpiresWiring.test.ts` 와 같은 부류.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

const BADGE = '../components/trading/AutoHoldBadge.tsx'

/** 전략을 ⟪읽는⟫ PC 세 화면 — 이 셋은 문단까지 보여야 한다. */
const READING_SCREENS = [
  { name: 'StrategyRunList', path: '../components/trading/StrategyRunList.tsx', recv: 's' },
  { name: 'StrategyPanel', path: '../components/trading/StrategyPanel.tsx', recv: 'selected' },
  { name: 'ScheduledStrategyPanel', path: '../components/trading/ScheduledStrategyPanel.tsx', recv: 's' },
] as const

describe('자동보유선 고지 — PC 가 문단을 글자로 적는다', () => {
  it('공용 배지가 `autoHoldNote` 를 ⟪보이는 줄⟫ 로 그린다', () => {
    const b = body(read(BADGE))
    //: JSX 본문의 `{autoHoldNote(input)}` — `title={...}` 안이 아니다.
    expect(b).toContain('⚠ {autoHoldNote(input)}')
  })

  it('그 문단이 `title=` 하나로 되돌아가지 않았다', () => {
    const b = body(read(BADGE))
    //: 종전 꼴은 `title={autoHoldNote(input) ?? undefined}` 하나뿐이었다. 지금도
    //:   ⟪집는 자리⟫(`compact`) 한 갈래에는 남아 있으므로 ★1번★ 이 맞는 셈이다 —
    //:   2번이 되면 보이는 줄을 다시 지웠다는 뜻이다.
    const hits = b.match(/title=\{autoHoldNote\(/g) ?? []
    expect(hits.length).toBe(1)
  })

  it('보이는 문단은 접히게 두었다 — 가로 스크롤을 만들지 않는다', () => {
    //: 형제 조각(`a80806f2c`)이 같은 폭의 패널에서 ⟪안 접히는 토막⟫ 으로 가로
    //:   스크롤을 만든 자리다. 한글은 접히지만 숫자·기호 토막까지 접히게 둔다.
    const b = body(read(BADGE))
    const at = b.indexOf('⚠ {autoHoldNote(input)}')
    expect(at).toBeGreaterThan(0)
    expect(b.slice(Math.max(0, at - 200), at)).toContain('break-words')
  })

  it('문장을 배지 안에서 다시 짓지 않는다 — 폰과 한 벌이다', () => {
    //: `scripts/check_qty_text_parity.py` 가 묶은 것은 **lib 의 함수**다. 배지가
    //:   제 안에 사본을 적으면 그 대조를 통과하면서도 두 기기가 다른 말을 한다.
    const b = body(read(BADGE))
    expect(b).not.toContain('자동보유선으로 파는 전략입니다')
    expect(b).not.toContain('되밀림 전량청산선')
  })

  for (const { name, path, recv } of READING_SCREENS) {
    it(`${name} 은 그 배지를 ⟪문단까지⟫ 받는다(compact 아님)`, () => {
      const b = body(read(path))
      expect(b).toContain(`<AutoHoldBadge s={${recv}} />`)
      //: `compact` 를 붙이면 그 화면만 종전(한 줄 + title)으로 되돌아간다.
      expect(b).not.toContain(`<AutoHoldBadge s={${recv}} compact`)
    })
  }

  it('공유 템플릿 고르기 한 곳만 종전 그대로다 — 집는 자리다', () => {
    //: 그 화면 줄들은 `text-[0.5625rem]`·`truncate` 로 한 줄씩 서 있고, 공유할
    //:   템플릿은 아직 안 돌아 `auto_hold_level` 이 0 이라 문단이 「되밀림
    //:   전량청산선은 없습니다」 로 끝난다 — 집는 데 도움이 0 이고 줄만 늘린다.
    const b = body(read('../components/marketplace/ShareTemplateModal.tsx'))
    expect(b).toContain('<AutoHoldBadge s={s} compact />')
  })
})
