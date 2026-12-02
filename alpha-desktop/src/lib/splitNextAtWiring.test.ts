/**
 * 「분할 조각의 **다음 차례가 언제** 나가는가」를 그 전략을 그리는 화면이 적는지 —
 * 배선 시험 (2026-10-03 · 조각 ᵈʳᵛ-ˢᵖˡⁿˣᵃᵗ)
 *
 * ★왜 소스를 읽어 재나★ 순수 시험(`splitNextAt.test.ts`)은 함수가 **옳은 글자를
 * 내는지**만 본다. 그 함수를 **부르는 곳이 0곳**이어도 전부 초록이다 — 이 조각이
 * 고친 것이 바로 그 꼴이다: 서버는 `split_next_at` 을 진작부터 싣는데
 * (`scheduled_strategy.py:_to_dict` — 그 자리 주석이 「다음 조각이 언제인지를 알
 * 길이 없었다」고 적어 둔 그 칸이다) 그리는 화면이 ★0곳★ 이었다(grep: DTO 두 벌뿐).
 *
 * ★이 줄이 표시용이 아닌 근거★ 엔진은 `_due(strategy.split_next_at)` 이 참이 되기
 * 전까지 다음 조각을 **내지 않는다**(`scheduled_strategy_engine.py:4558`·`:4586` ·
 * `_due` 는 `:3477`). 간격은 고객이 등록 폼에 「초」로 직접 적는 칸이고 상한이 없다
 * (`StrategyForm.tsx:1370`·`:1378`).
 *
 * ★엔진이 적는 «언제» 문장으로는 메워지지 않는다★ `last_check_note` 의
 * 「… 부터 이어집니다」는 **휴장·접수 시간대 밖**에 걸린 회에만 쓰인다
 * (`engine:4474`) — 장중에 간격을 기다리는 회에는 아무 문장도 안 남는다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const read = (n: string) =>
  readFileSync(resolve(__dirname, `../components/trading/${n}.tsx`), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 칸 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

/**
 * 지금 이 줄을 그리는 PC 화면 — 그리고 각 화면이 전략 객체를 받는 **변수 이름**.
 *
 * ★왜 셋인가(§178 — 지어내지 않는다)★ 2026-10-03 첫 회차가 **PC 목록 한 곳**을
 * 배선하고(`90de23771`), 폰 카드가 그 뒤를 이었고(`d71fa07fa` · 폰은 폰 한 벌
 * `alpha-mobile/src/lib/splitNextAt.ts` 를 따로 가진다), 그다음 회차가 **PC 예약매매
 * 패널**을 보탰다(`b4a0accb2` · 조각 ᵈʳᵛ-ˢᵖˡⁿˣᵃᵗ ㊂). 이 회차가 마지막 자리
 * **PC 전략 상세**(`StrategyPanel` · ㊃)를 닫는다 — 그 파일은 `split_next_at` 도
 * `split_buy_done` 도 grep **0건** 이었다.
 *
 * ★변수 이름을 함께 적는 까닭★ 목록·패널은 `map((s) => …)` 안이라 `s` 지만, 상세는
 * **한 번에 한 전략**만 그려서 `selected` 다. 칸 이름을 `s.` 로 박아 두면 상세가
 * 배선돼도 빨강이라, 「배선 안 됨」과 「변수 이름이 다름」이 구별되지 않는다.
 */
const WIRED = [
  { name: 'StrategyRunList', recv: 's' },
  { name: 'ScheduledStrategyPanel', recv: 's' },
  { name: 'StrategyPanel', recv: 'selected' },
] as const

describe('다음 분할 조각 시각 — PC 「전략」 목록·예약매매 패널·전략 상세가 적는다', () => {
  for (const { name: n, recv } of WIRED) {
    it(`${n} 은 공통 한 벌을 부른다(사본을 만들지 않는다)`, () => {
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
      expect(read(n)).toContain("/lib/splitNextAt'")
      expect(body(read(n))).toContain('splitNextAtNote(')
    })

    it(`${n} 은 서버가 준 세 칸을 그 한 벌에 넘긴다`, () => {
      const b = body(read(n))
      expect(b).toContain(`splitNextAt: ${recv}.split_next_at`)
      expect(b).toContain(`splitBuyDone: ${recv}.split_buy_done`)
      expect(b).toContain(`splitBuyCount: ${recv}.split_buy_count`)
      expect(b).toContain(`splitSellDone: ${recv}.split_sell_done`)
      expect(b).toContain(`splitSellCount: ${recv}.split_sell_count`)
    })

    //: ★유효기간을 넘기지 않으면 이 줄이 다시 거짓말을 한다★ 만료된 전략의
    //:   분할매수 조각은 엔진이 막는데(`_expired_blocks_buy` → `_split_buy_tranche`)
    //:   그 칸이 안 들어오면 함수가 「모른다」 로 보고 시각을 적는다 — 세 화면이
    //:   같은 전략을 그리므로 한 곳만 빠져도 그 화면에서만 약속이 되살아난다.
    it(`${n} 은 유효기간도 그 한 벌에 넘긴다(만료된 분할매수에 시각을 약속하지 않게)`, () => {
      expect(body(read(n))).toContain(`expiresAt: ${recv}.expires_at`)
    })

    it(`${n} 은 빈 글자면 줄을 아예 안 그린다(§178)`, () => {
      const b = body(read(n))
      const i = b.indexOf('splitNextAtNote(')
      expect(i).toBeGreaterThan(-1)
      //: 호출 바로 뒤 몇 줄 안에 «빈 글자면 null» 문이 있어야 한다.
      expect(b.slice(i, i + 700)).toContain('if (!note) return null')
    })

    it(`${n} 은 새 색을 들이지 않는다 — 이 목록이 이미 쓰는 그 색이다`, () => {
      const b = body(read(n))
      const i = b.indexOf('splitNextAtNote(')
      const near = b.slice(i, i + 600)
      expect(near).toContain('text-sky-300')
      //: 같은 색을 반복매매 줄이 이미 쓰고 있다 — 사본 색이 아니라는 증거.
      expect(b.split('text-sky-300').length - 1).toBeGreaterThanOrEqual(2)
    })
  }
})

/**
 * ★조각 수와 시각은 함께 가야 한다★ 「다음은 언제」만 적고 「몇 조각 나갔나」를
 * 비워 두면, 고객은 `2/3` 의 `2` 를 어디서도 확인하지 못한 채 시각만 읽는다.
 * PC 예약매매 패널은 `b4a0accb2` 전까지 **둘 다 0글자**였고, PC 전략 상세는 이 회차
 * 전까지 그랬다(`split_buy_done` grep 0건) — 매매화면 「전략」 목록·폰 카드는
 * 2026-09-27 부터 조각 수를 적고 있었다.
 *
 * ★전략 상세는 `splitTrancheProgressText` 를 직접 부른다★ 목록·패널은 지역 함수
 * (`splitProgress`·`splitTrancheProgress`)로 한 번 감싸는데, 상세는 전략이 하나뿐이라
 * 감쌀 것이 없다 — 어느 쪽이든 **사본을 만들지 않는 것**이 이 시험이 지키는 바다.
 */
describe('상태 배지의 조각 수 — PC 세 화면이 같은 한 벌을 쓴다', () => {
  for (const { name: n, recv } of WIRED) {
    it(`${n} 은 배지에 조각 수를 붙인다(사본을 만들지 않는다)`, () => {
      const b = body(read(n))
      expect(b).toContain('splitTrancheProgressText(')
      //: 배지 글자에 실제로 끼워 넣는다 — 함수만 부르고 안 쓰면 0픽셀이다.
      expect(b).toContain(`STATUS_LABEL[${recv}.status] ?? ${recv}.status}\${`)
    })
  }
})

describe('서버 칸 이름이 바뀌면 여기서 깨진다', () => {
  it('DTO 가 `split_next_at` 을 들고 있다', () => {
    const dto = readFileSync(resolve(__dirname, '../api/backend.ts'), 'utf-8')
    expect(dto).toContain('split_next_at?: string | null')
  })

  it('DTO 가 `expires_at` 을 들고 있다 — 만료 판정이 읽는 칸이다', () => {
    const dto = readFileSync(resolve(__dirname, '../api/backend.ts'), 'utf-8')
    expect(dto).toContain('expires_at: string | null')
  })
})
