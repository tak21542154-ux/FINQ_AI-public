/**
 * 돌고 있는 전략의 «청산 주문(`use_market_exit`)» 을 전략 상세가 적는가 —
 * 순수 판정 + 배선 + 어긋남 시험 (2026-10-15 · 조각 ᵈʳᵛ-ᵉˣᵗᵒʳᵈᵈᵉᵗ)
 *
 * ★무엇을 못박는가★ ⑴ 위험한 쪽(지정가)이 켜진 회에만 적는다 ⑵ 모르는 회·끝난
 * 전략에는 0픽셀이다 ⑶ 글자가 전략마켓 상세 표의 그 한 벌에서 온다(갈라지면
 * 마켓에서 읽고 복제한 고객이 제 전략 상세에서 다른 말을 읽는다) ⑷ 상세 화면이
 * 실제로 그 함수를 부른다 — 순수 시험만으로는 그 한 자리가 빠져도 초록이다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  EXIT_ORDER_TYPE_BADGE,
  EXIT_ORDER_TYPE_LABEL,
  exitOrderTypeBadgeText,
  exitOrderTypeSavedApplies,
  exitOrderTypeSavedNote,
  exitOrderTypeSavedVerdict,
} from './exitOrderTypeSaved'
import { marketExitRowVerdict } from './marketplaceMarketExitRow'

/** 백엔드 `STATUS_LABELS` 의 여덟 중 ⟪아직 팔 것이 남은⟫ 다섯. */
const ACTIVE = ['pending_entry', 'entered', 'entering', 'exiting', 'paused'] as const
/** 끝난 셋 — 앞날의 이야기를 적지 않는다. */
const TERMINAL = ['exited', 'expired', 'cancelled'] as const

describe('순수 판정 — 지정가 청산인 회에만 적는다', () => {
  it('지정가(`false`) · 도는 상태 다섯에서 전부 한 줄을 적는다', () => {
    for (const status of ACTIVE) {
      const v = exitOrderTypeSavedVerdict({ useMarketExit: false, status })
      expect(v.kind).toBe('limit')
      expect(v.note).toBeTruthy()
      expect(exitOrderTypeSavedApplies({ useMarketExit: false, status })).toBe(true)
    }
  })

  it('시장가(`true`)는 0픽셀이다 — 기본값이고 적을 위험이 없다', () => {
    for (const status of ACTIVE) {
      const v = exitOrderTypeSavedVerdict({ useMarketExit: true, status })
      expect(v.kind).toBe('market')
      expect(v.note).toBeNull()
    }
  })

  it('구버전 서버가 칸을 안 주면 침묵한다 — 기본값으로 단정하지 않는다(§178)', () => {
    for (const useMarketExit of [undefined, null]) {
      const v = exitOrderTypeSavedVerdict({ useMarketExit, status: 'entered' })
      expect(v.kind).toBe('absent')
      expect(v.note).toBeNull()
    }
  })

  it('`true`/`false`(boolean)만 값으로 본다 — 꼴이 다른 것은 모름으로 센다', () => {
    for (const bad of ['false', 'true', 0, 1, '', {}, []]) {
      const v = exitOrderTypeSavedVerdict({ useMarketExit: bad as never, status: 'entered' })
      expect(v.kind).toBe('absent')
      expect(v.note).toBeNull()
    }
  })

  it('끝난 전략에는 0픽셀이다 — 지정가로 등록했어도 더 팔 것이 없다', () => {
    for (const status of TERMINAL) {
      const v = exitOrderTypeSavedVerdict({ useMarketExit: false, status })
      expect(v.kind).toBe('closed')
      expect(v.note).toBeNull()
      expect(exitOrderTypeSavedApplies({ useMarketExit: false, status })).toBe(false)
    }
  })

  it('상태를 모르는 회(`undefined`·빈 글자·오타)는 끝난 것으로 센다 — 안 적는다', () => {
    for (const status of [undefined, null, '', '  ', 'running']) {
      expect(exitOrderTypeSavedVerdict({ useMarketExit: false, status }).kind).toBe('closed')
    }
  })

  it('`paused` 는 막지 않는다 — 멈춰 둬도 보유분은 그 방식으로 팔린다', () => {
    expect(exitOrderTypeSavedApplies({ useMarketExit: false, status: 'paused' })).toBe(true)
  })

  it('금액·수익률을 한 글자도 말하지 않는다', () => {
    const note = exitOrderTypeSavedNote({ useMarketExit: false, status: 'entered' })!
    expect(note).not.toMatch(/\d+(\.\d+)?\s*%/)
    expect(note).not.toMatch(/원|달러|\$/)
  })
})

describe('어긋남 — 글자를 새로 짓지 않았다', () => {
  it('값·고지가 전략마켓 상세 표의 그 한 벌에서 온다', () => {
    const row = marketExitRowVerdict({ useMarketExit: false })
    const note = exitOrderTypeSavedNote({ useMarketExit: false, status: 'entered' })!
    expect(note).toContain(row.value!)
    expect(note).toContain(row.note!)
    expect(note).toBe(`${EXIT_ORDER_TYPE_LABEL} — ${row.value}. ${row.note}`)
  })

  it('행 이름은 전략마켓 상세 표가 쓰는 그 글자다', () => {
    const src = readFileSync(
      resolve(__dirname, '../components/marketplace/TemplateDetailModal.tsx'),
      'utf-8',
    )
    expect(src).toContain(`label: '${EXIT_ORDER_TYPE_LABEL}'`)
  })

  it('마켓 상세 표의 시장가 쪽 판정은 한 글자도 안 건드렸다', () => {
    const row = marketExitRowVerdict({ useMarketExit: true })
    expect(row.kind).toBe('market')
    expect(row.value).toBe('시장가 (체결 우선)')
    expect(row.note).toBeNull()
  })
})

describe('배선 — 전략 상세가 실제로 그 한 벌을 부른다', () => {
  const src = readFileSync(
    resolve(__dirname, '../components/trading/StrategyPanel.tsx'),
    'utf-8',
  )
  /** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
  const body = src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((l) => !l.trim().startsWith('//'))
    .join('\n')

  it('그 한 벌을 import 한다', () => {
    expect(body).toMatch(
      new RegExp(`import \{ exitOrderTypeSavedNote \} from '\.\./\.\./lib/${'exitOrderTypeSaved'}'`),
    )
  })

  it('그 함수를 부른다', () => {
    expect(body).toContain('exitOrderTypeSavedNote({')
  })

  it('지금 고른 전략(`selected`)의 칸을 넘긴다 — 남의 전략을 적지 않는다', () => {
    const call = body.slice(body.indexOf('exitOrderTypeSavedNote({'))
    expect(call.slice(0, 220)).toContain('useMarketExit: selected.use_market_exit')
    expect(call.slice(0, 220)).toContain('status: selected.status')
  })

  it('글자를 화면에 직접 적지 않는다 — 판정이 `null` 이면 0픽셀이다', () => {
    expect(body).toContain('if (!note) return null')
    expect(body).not.toContain('지정가 (체결되지 않을 수 있음)')
  })

  it('이 패널에 `use_market_exit` 가 더는 0건이 아니다', () => {
    expect(body.split('use_market_exit').length - 1).toBeGreaterThan(0)
  })
})

describe('좁은 목록 행의 배지 — 짧게 적되 글자를 새로 짓지 않았다', () => {
  it('지정가 · 도는 상태 다섯에서 전부 배지가 선다', () => {
    for (const status of ACTIVE) {
      expect(exitOrderTypeBadgeText(status, false)).toBe(EXIT_ORDER_TYPE_BADGE)
    }
  })

  it('시장가·모름·끝난 전략에는 0픽셀(빈 글자)이다', () => {
    for (const status of ACTIVE) {
      expect(exitOrderTypeBadgeText(status, true)).toBe('')
      expect(exitOrderTypeBadgeText(status, undefined)).toBe('')
      expect(exitOrderTypeBadgeText(status, 'false')).toBe('')
    }
    for (const status of TERMINAL) {
      expect(exitOrderTypeBadgeText(status, false)).toBe('')
    }
  })

  it('배지 두 토막이 전부 그 한 벌에서 잘라 온 것이다 — 새 낱말 0글자', () => {
    const row = marketExitRowVerdict({ useMarketExit: false })
    const head = row.value!.split(' (')[0]
    expect(EXIT_ORDER_TYPE_BADGE).toBe(`⚠ ${head} ${EXIT_ORDER_TYPE_LABEL.split(' ')[0]}`)
    //: 좁은 행이라 상세의 180자를 넣지 않는다 — 형제 `⚠️ 신용융자` 와 같은 길이대다.
    expect(EXIT_ORDER_TYPE_BADGE.length).toBeLessThanOrEqual(12)
    expect(EXIT_ORDER_TYPE_BADGE).not.toContain(row.note!)
  })

  it('배지 판정은 상세와 **같은 한 벌**이다 — 한쪽만 서는 회가 0건이다', () => {
    for (const status of [...ACTIVE, ...TERMINAL, undefined, '', 'running']) {
      for (const v of [true, false, undefined, null, 'false', 0, {}]) {
        expect(exitOrderTypeBadgeText(status, v as never) !== '').toBe(
          exitOrderTypeSavedApplies({ useMarketExit: v as never, status }),
        )
      }
    }
  })
})

/**
 * 예약 전략 하나를 그리는 PC 화면 **셋**. 전부 같은 사실을 같은 한 벌로 말해야 한다.
 *
 * ★목록·예약매매 패널을 2026-10-15 에 더했다(조각 ᵈʳᵛ-ᵉˣᵗᵒʳᵈᵈᵉᵗ ㊁)★ 상세가 선 뒤에도
 * 그 둘은 `use_market_exit` 를 **그리는 자리가 0곳**이었다 — 같은 전략을 종목 탭을 눌러
 * 상세로 보면 ⚠ 가 섰는데 목록·예약매매 카드에서만 사라졌다. 형제
 * `creditStrategyWiring.test.ts` 와 같은 꼴로 센다.
 */
const FILES = ['StrategyPanel', 'StrategyRunList', 'ScheduledStrategyPanel'] as const

/**
 * 그 화면이 **한 전략을 담아 둔 변수** 이름. 상세는 지금 고른 하나(`selected`)고,
 * 목록은 줄마다 도는 `s` 다. 다른 전략의 칸을 넘기면 남의 전략의 청산 방식을 적는다.
 */
const VAR: Record<(typeof FILES)[number], string> = {
  StrategyPanel: 'selected',
  StrategyRunList: 's',
  //: 예약매매 패널은 두 카드(진행 중·일시정지)가 같은 컴포넌트 `ExitOrderTypeRowNote`
  //:   를 부르고, 그 안에서 한 전략을 담은 변수는 `s` 다.
  ScheduledStrategyPanel: 's',
}

const readScreen = (n: string) =>
  readFileSync(resolve(__dirname, `../components/trading/${n}.tsx`), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const bodyOf = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(/\r?\n/)
    .filter((l) => !l.trim().startsWith('//'))
    .join('\n')

describe('청산 주문 — 그 전략을 그리는 PC 화면 셋이 한 벌을 쓴다', () => {
  for (const n of FILES) {
    it(`${n} 은 그 한 벌을 부른다`, () => {
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
      expect(readScreen(n)).toContain("/lib/exitOrderTypeSaved'")
      expect(bodyOf(readScreen(n))).toContain('exitOrderTypeSavedNote({')
    })

    it(`${n} 은 그 전략의 칸을 **그대로** 넘긴다`, () => {
      const b = bodyOf(readScreen(n))
      const call = b.slice(b.indexOf('exitOrderTypeSavedNote({'), b.indexOf('exitOrderTypeSavedNote({') + 240)
      expect(call).toContain(`useMarketExit: ${VAR[n]}.use_market_exit`)
      expect(call).toContain(`status: ${VAR[n]}.status`)
    })

    it(`${n} 은 글자를 스스로 짓지 않는다`, () => {
      const b = bodyOf(readScreen(n))
      const row = marketExitRowVerdict({ useMarketExit: false })
      expect(b).not.toContain(row.value!)
      expect(b).not.toContain(row.note!)
      expect(b).not.toContain(EXIT_ORDER_TYPE_BADGE)
    })

    it(`${n} 은 «모름» 을 «시장가» 로 바꿔 적지 않는다`, () => {
      const b = bodyOf(readScreen(n))
      //: `use_market_exit === false`·`!s.use_market_exit` 를 화면이 직접 가르는 순간
      //:   구버전 서버(`undefined`)에서 단정이 된다 — 판정은 그 한 벌 한 곳뿐이다.
      expect(b).not.toMatch(/use_market_exit\s*===\s*(false|true)/)
      expect(b).not.toMatch(/!\s*\w+\.use_market_exit/)
    })
  }

  it('목록은 짧은 배지 + 상세와 같은 툴팁 꼴이다 — 180자를 좁은 행에 넣지 않는다', () => {
    const b = bodyOf(readScreen('StrategyRunList'))
    expect(b).toContain('exitOrderTypeBadgeText(s.status, s.use_market_exit)')
    //: 배지 글자와 툴팁이 **같은 조건** 아래에 선다 — 배지는 섰는데 툴팁이 비면
    //:   좁은 행에서 잘린 뒤 읽을 방법이 0개가 된다.
    expect(b).toMatch(/exitOrderTypeBadgeText\(s\.status, s\.use_market_exit\)[\s\S]{0,400}?exitOrderTypeSavedNote\(\{/)
    //: 이웃 배지 둘과 같이 줄어든다(종목명 바닥폭 `min-w-[4rem]` — 조각 ㋸⁗³ᵐ⁸ᵃ).
    expect(b).toMatch(/min-w-0 truncate bg-warn\/20 text-warn"\s{0,40}title=\{exitOrderTypeSavedNote/)
  })

  it('예약매매 패널은 **두 카드 모두** 그 줄을 세운다 — 일시정지에도 보유분은 남는다', () => {
    const b = bodyOf(readScreen('ScheduledStrategyPanel'))
    //: 「진행 중」 목록과 「일시정지」 목록은 서로 다른 `map` 이라 한쪽만 걸면 멈춰 둔
    //:   전략에서 이 사실을 읽을 자리가 다시 0곳이 된다
    //:   (`scheduledGroup('paused') === 'active'` — 근거는 `exitOrderTypeSaved.ts` 머리말).
    expect(b.match(/<ExitOrderTypeRowNote s=\{s\} \/>/g)?.length).toBe(2)
  })

  it('세 화면 다 `use_market_exit` 를 **그리는** 자리가 더는 0건이 아니다', () => {
    for (const n of FILES) {
      expect(bodyOf(readScreen(n)).split('use_market_exit').length - 1).toBeGreaterThan(0)
    }
  })
})
