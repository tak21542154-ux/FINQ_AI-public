// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
//   띄우면 파일당 환경 준비만 수 초가 붙어 그대로 커밋 게이트 시간이 된다
//   (2026-09-20 실측: 같은 꼴 여덟 파일 48.2s → 25.8s · environment 148.3s → 53ms).
/**
 * 「일시정지」 카드도 «어느 거래소로 몇 시까지» 를 적는지 **소스로** 못박는다.
 * (BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵃ¹ — 2026-09-11 실측)
 *
 * ★왜 소스를 읽나★ `ScheduledStrategyPanel.tsx` 는 vitest 대상이 아니다(렌더 테스트가
 * 없다). 이 세 줄은 순수 함수가 아니라 **어느 목록에 그리느냐** 가 전부라, 배선이
 * 조용히 빠지는 것을 잡으려면 이 방법뿐이다.
 *
 * ★못 재면 «통과» 로 넘기지 않는다(§178)★ 파일이 없거나 블록을 못 가르면 깨뜨린다.
 * 잰 척하는 초록불이 배선이 빠진 것보다 나쁘다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const SRC = readFileSync(
  resolve(__dirname, '../components/trading/ScheduledStrategyPanel.tsx'),
  'utf-8',
)

/** `a` 로 시작해 `b` 직전까지를 잘라 낸다. 못 자르면 던진다(잰 척하지 않는다). */
function slice(a: string, b: string): string {
  const i = SRC.indexOf(a)
  const j = SRC.indexOf(b, i + a.length)
  if (i < 0 || j < 0) {
    throw new Error(`ScheduledStrategyPanel.tsx 의 블록을 못 갈랐다: ${a} → ${b}`)
  }
  return SRC.slice(i, j)
}

const ACTIVE = slice('active_items.map((s) =>', '{paused_items.length > 0 &&')
const PAUSED = slice('paused_items.map((s) => {', '{/* 종료 내역 */}')
const CLOSED = slice('closed_items.slice(0, closedShown).map((s) =>', 'closedMore &&')
/** 거래소 한 줄을 실제로 그리는 곳. 두 카드는 이 한 벌을 부른다(`VenueRow`). */
const VENUE_ROW = slice('function VenueRow({', 'function DeadRowNote')

describe('예약 전략 패널 — 「일시정지」 카드의 거래소 세 줄', () => {
  it('멈춘 카드도 거래소·접수 시간대 한 줄을 그린다', () => {
    // 2026-09-11 이후 두 카드는 같은 한 벌(`VenueRow`)을 부른다 — 접수 시간대를
    // «바꾸는» 칸이 붙으면서 갈라져 있던 JSX 를 하나로 모았다(조각 ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵃ²).
    expect(PAUSED).toContain('<VenueRow')
    expect(VENUE_ROW).toContain('scheduledVenueText(s.asset_class, s.venue)')
    expect(VENUE_ROW).toContain('scheduledVenueLine(v)')
  })

  it('★멈춘 전략도 «바꿀» 수 있다★ 재개하면 그 시간대로 다시 주문한다', () => {
    // 백엔드도 `paused` 를 막지 않는다(`retarget_venue`). 두 카드가 갈리면
    // 「멈춘 동안 고쳐 둔다」는 고객이 하려는 일이 한쪽에서만 된다.
    for (const block of [ACTIVE, PAUSED]) {
      expect(block).toContain('onPick={onPickVenue}')
      expect(block).toContain('busy={venueBusyId === s.id}')
      // 두 카드가 **같은 한 줄**이어야 한다 — 고를 값은 `VenueRow` 안에서
      // 등록 칸과 같은 한 벌이 정하므로 화면이 계좌를 따로 넘기지 않는다.
      // ★그 날 시간표도 두 카드에 똑같이 들린다 (2026-10-09 · BACKLOG ᵈʳᵛ-ʰʳˢᵗᵈʸ ㊀ᵇ)★
      //   한쪽만 들리면 수능일에 「진행 중」 카드와 「일시정지」 카드가 같은 전략의
      //   접수 시간을 다르게 적는다.
      expect(block).toContain('<VenueRow s={s} busy={venueBusyId === s.id} onPick={onPickVenue} venueRows={venueRows} />')
    }
    // ★칸은 회원 여부와 무관하게 세 개다 (2026-09-25 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹)★ 회원
    //   목록으로 숨기면 목록에 안 뜨는 회원 고객과 조회 실패 고객까지 막는다.
    expect(VENUE_ROW).toContain('scheduledVenueEditChoices(s.asset_class, s.venue)')
  })

  it('★[재개] 를 누르기 전에 말한다★ 그 시간대가 이 증권사로 통하는지도 함께 그린다', () => {
    expect(PAUSED).toContain('<NxtRowNote')
    expect(PAUSED).toContain('<DeadRowNote')
  })

  it('순서가 「진행 중」 카드와 같다 — 거래소 → ⛔ 죽은 계좌 → ⚠ NXT 비회원', () => {
    for (const block of [ACTIVE, PAUSED]) {
      const venue = block.indexOf('<VenueRow')
      const dead = block.indexOf('<DeadRowNote')
      const nxt = block.indexOf('<NxtRowNote')
      expect(venue).toBeGreaterThanOrEqual(0)
      expect(dead).toBeGreaterThan(venue)
      expect(nxt).toBeGreaterThan(dead)
    }
  })

  it('★「종료」 줄에는 안 적는다★ 지난 전략에 현재형(「접수」)을 적으면 틀린 말이 된다', () => {
    expect(CLOSED).not.toContain('<VenueRow')
    expect(CLOSED).not.toContain('scheduledVenueLine')
    expect(CLOSED).not.toContain('<NxtRowNote')
  })
})
