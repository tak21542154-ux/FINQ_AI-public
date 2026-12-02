// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
/**
 * 「전략」 목록(`StrategyRunList`)·전략 상세(`StrategyPanel`)가 **그 날 시간표를
 * 실제로 받아 와 그리는지** 소스로 못박는다.
 * (2026-10-09 · BACKLOG `ᵈʳᵛ-ʰʳˢᵗᵈʸ` ㊀ᵇ² — PC 나머지 두 화면)
 *
 * ★왜 또 생겼나 — 같은 전략을 그리는 PC 화면이 **셋**인데 하나만 고쳐져 있었다★
 * 형제 `scheduledPanelVenueTodaySource.test.ts` 가 「예약 매매」 패널 몫을 지키고
 * (`4b712463c`), 폰은 `7dee4a831` 로 닫혔다. 그런데 이 두 화면은 `scheduledVenueLine`
 * 의 **평소 숫자**만 적고 있었다 — 즉 수능일(2026-11-19)에 같은 전략을 「예약 매매」
 * 패널로 보면 「오늘은 수능이라 10:00~16:30만 …」 이 서는데, 바로 옆 「전략」 목록이나
 * 종목 탭의 상세로 보면 그 말이 사라졌다. **어느 화면으로 보느냐로 접수 시간이
 * 갈렸다.**
 *
 * ★왜 소스를 읽나★ 두 파일은 vitest 렌더 대상이 아니다. 그리고 여기서 깨지는 꼴은
 * **순수 함수가 아니다** — `scheduledVenueTodayNote` 는 초록인데 화면이 그 함수를
 * 안 부르거나, 부르면서 `venues[]` 를 버리는 것이다(두 화면이 2026-10-09 까지 바로
 * 그랬다 — `fetchNxtMemberBrokers` 가 같은 응답의 `venues[]` 를 **버렸다**).
 * 그 조용한 배선 누락을 잡으려면 이 방법뿐이다.
 *
 * ★못 재면 «통과» 로 넘기지 않는다(§178)★ 파일이 없으면 읽다가 깨진다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * 같은 전략의 「거래소 … 접수」 줄을 그리는 PC 화면 둘(패널 몫은 형제 시험이 쥔다).
 * `gate` 는 그 줄이 서는 **문** 이고 `call` 은 그 문 안에서 한 벌에 묻는 자리다 —
 * 둘이 갈리면 끝난 전략에 현재형이 홀로 남는다.
 */
const SCREENS = {
  StrategyRunList: {
    gate: "scheduledGroup(s.status) === 'active' && (() => {",
    anchor: 'const v = scheduledVenueText(s.asset_class, s.venue)',
    call: 'const todayNote = scheduledVenueTodayNote(s.asset_class, s.venue, venueRows)',
  },
  StrategyPanel: {
    gate: '!TERMINAL_STATUS.has(selected.status) && (() => {',
    anchor: 'const v = scheduledVenueText(selected.asset_class, selected.venue)',
    call:
      'const todayNote = scheduledVenueTodayNote(selected.asset_class, selected.venue, venueRows)',
  },
} as const

const read = (n: string) =>
  readFileSync(resolve(__dirname, `../components/trading/${n}.tsx`), 'utf-8')

/**
 * 주석을 뺀 본문 — 머리말이 ⟪근거로⟫ 함수 이름이나 `_LIVE_ORDER_ENABLED` 를 인용하는
 * 것을 «배선» 으로 세지 않는다. 형제 `scheduledRowNxtWiring.test.ts` 와 같은 한 벌이다.
 */
const body = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

/** 줄바꿈·들여쓰기를 한 칸으로 눌러 «여러 줄에 걸친 한 문» 을 한 줄로 읽는다. */
const flat = (s: string) => s.replace(/\s+/g, ' ')

describe('전략 목록·상세 — 그 날 시간표 배선', () => {
  for (const [n, { gate, anchor, call }] of Object.entries(SCREENS)) {
    it(`${n} 은 같은 한 번의 조회에서 venues[] 를 함께 꺼낸다 — 새 라우트 0개`, () => {
      const src = read(n)
      expect(src).toContain('fetchVenuesMeta(')
      expect(src).toContain('if (venues) setVenueRows(venues)')
      // ★버리던 조회로 되돌아가지 않는다★ 그 함수는 `venues[]` 를 안 준다.
      expect(src).not.toContain('fetchNxtMemberBrokers')
    })

    it(`${n} 은 받은 줄을 state 로 들고 있다 — 손에 든 값은 안 비운다`, () => {
      expect(read(n)).toContain(
        'const [venueRows, setVenueRows] = useState<ScheduledVenueHoursRow[] | null>(null)',
      )
    })

    it(`${n} 은 한 벌이 판정한다 — 화면이 말을 짓지 않는다`, () => {
      const src = body(read(n))
      expect(src).toContain(call)
      // 글자를 화면에 손으로 적어 두면 폰·패널과 갈린다(파리티 스크립트가 못 본다).
      expect(src).not.toContain('만 주문이 접수됩니다')
      // 날짜·시각을 화면이 세면 해가 바뀔 때 한쪽만 낡는다 — 달력은 백엔드 하나다.
      expect(src).not.toContain('10:00~16:30만')
    })

    it(`${n} 은 ⟪거래소 줄이 서는 그 문⟫ 안에서 묻고 **그 자리에서 그린다**`, () => {
      const seg = flat(body(read(n)))
      //: ★그 줄이 서는 문은 이웃 ⚠ 줄들과 **같은 하나**다★ 이 문이 넓어지면 청산·만료된
      //:   전략에 「접수」 가 현재형으로 선다(§178) — 그래서 문과 `scheduledVenueText`
      //:   가 **붙어 있는지** 를 센다(그 문은 이 파일에 여러 번 나오므로 짝으로 맞댄다).
      const ai = seg.indexOf(`${flat(gate)} ${flat(anchor)}`)
      expect(ai).toBeGreaterThan(0)
      //: 그 뒤 한 토막 안에 ⑴ 한 벌에 묻는 줄 ⑵ 평소 줄 ⑶ 그리는 자리가 다 있다.
      //:   따로 떼어 두면 「오늘은 …」 이 평소 줄 없이 홀로 설 수 있다.
      const block = seg.slice(ai, ai + 900)
      expect(block).toContain(flat(call))
      expect(block).toContain('거래소 {scheduledVenueLine(v)}')
      expect(block).toContain('{todayNote && (')
    })

    it(`${n} 은 **읽기 한 줄**만 덧붙였다 — 주문 경로 0줄`, () => {
      const src = body(read(n))
      expect(src).not.toContain('_LIVE_ORDER_ENABLED')
      //: 거래소를 바꾸는 길은 비회원 증권사에서 전략을 죽일 수 있어 묻는 절차가
      //:   딸려 있다(`ScheduledStrategyPanel`). 그 절차 없이 이 둘에 생기면 안 된다.
      expect(src).not.toContain('retargetScheduledVenue')
    })
  }

  it('세 화면이 **같은 한 벌**을 부른다 — 패널과 갈리지 않는다', () => {
    //: 패널이 쓰는 그 함수·그 타입이어야 한다. 사본을 두면 같은 날을 다르게 적는다.
    for (const n of [...Object.keys(SCREENS), 'ScheduledStrategyPanel']) {
      const src = read(n)
      expect(src).toContain("from '../../lib/scheduledVenue'")
      expect(src).toContain('scheduledVenueTodayNote')
      expect(src).toContain('ScheduledVenueHoursRow')
    }
  })
})
