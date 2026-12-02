// 조각 ᵈʳᵛ-ʷʰᵏᵇᵗⁿʳᵒʷ — 웹훅 카드 ★버튼줄★ 이 좁은 창에서 글자를 쪼개지 않는지 잠근다.
//
// ★왜 소스를 읽어 세는가★ 이 조각이 바꾼 것은 전부 className 이다. 되돌아가도
//   타입·동작은 그대로라 기능 테스트로는 잡히지 않는다. 측정기
//   `_measure_whbtnrow.cjs` 가 재서 나온 결론(아래)을 코드에 고정하는 것이 이 파일이다.
//
// ★측정 결과(2026-10-02 · `_whbtnrow_measured.json` 192케이스)★
//   · 플로팅 최소(358px) 130%·145% 에서 ★삭제 확인 중 네 버튼 전부★ 자연폭보다
//     좁아져 두 줄로 접혔다 — 145%: 필요 380.31 > 가능 302. 「삭제 확인」이
//     「삭제 / 확인」 으로, 「취소」가 「취 / 소」 로 쪼개졌다.
//   · `flex-wrap` + 버튼마다 `shrink-0 whitespace-nowrap` → 나쁨 6건 → ★0건★.
//   · 100% 네 폭 × 여섯 상태 전부 ★0픽셀 동일★.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'

const panelSrc = readFileSync(
  join(__dirname, '../components/webhooks/WebhookPanel.tsx'),
  'utf-8',
)

// 버튼줄 블록만 잘라낸다 — 토글 버튼 주석부터 카드 닫힘까지.
function btnRowBlock(): string {
  const start = panelSrc.indexOf('<div className="flex flex-wrap items-center gap-1.5 gap-y-1">')
  expect(start).toBeGreaterThan(-1)
  const end = panelSrc.indexOf('{/* ── 생성 모달 ── */}', start)
  expect(end).toBeGreaterThan(start)
  return panelSrc.slice(start, end)
}

describe('웹훅 카드 버튼줄 — 좁은 창에서 글자가 쪼개지지 않는다', () => {
  it('줄 상자가 flex-wrap 이다 — 칸이 셋·넷이어도 줄을 바꿔 들어간다', () => {
    const block = btnRowBlock()
    expect(block).toContain('flex flex-wrap items-center gap-1.5 gap-y-1')
    // 종전의 wrap 없는 줄이 남아 있지 않다
    expect(panelSrc).not.toContain('<div className="flex items-center gap-1.5">\n                    {/* ★누르기')
  })

  it('버튼 다섯 자리 전부 shrink-0 과 whitespace-nowrap 을 갖는다', () => {
    const block = btnRowBlock()
    // 토글 · passphrase · 삭제 확인 · 취소 · 삭제 — 다섯 자리(삭제 확인/취소와 삭제는 배타)
    const buttons = block.match(/className=[{"`][^\n]*px-2 py-0\.5 rounded/g) ?? []
    expect(buttons.length).toBe(5)
    for (const cls of buttons) {
      expect(cls).toContain('shrink-0')
      expect(cls).toContain('whitespace-nowrap')
    }
  })

  it('꼬리 묶음(삭제/삭제 확인·취소)도 shrink-0 이라 찌부러지지 않는다', () => {
    expect(btnRowBlock()).toContain('ml-auto shrink-0 flex items-center gap-1')
  })

  it('글자는 한 글자도 바뀌지 않았다 — 이 조각은 폭만 고쳤다', () => {
    const block = btnRowBlock()
    for (const label of ['처리 중...', '비활성화', '활성화', '삭제 중...', '삭제 확인', '취소']) {
      expect(block).toContain(label)
    }
    // 삭제 버튼의 종전 title 도 그대로다
    expect(block).toContain('삭제하면 이 웹훅 URL은 즉시 무효화됩니다')
  })

  it('글자 크기·여백은 종전 그대로다 — 작게 줄여 끼워 넣지 않았다', () => {
    const block = btnRowBlock()
    expect(block.match(/text-\[0\.625rem\]/g)?.length).toBe(5)
    // 더 작은 글자를 몰래 쓰지 않았다
    expect(block).not.toContain('text-[0.5rem]')
    expect(block).not.toContain('text-[0.5625rem]')
    // 여백을 깎지 않았다
    expect(block).not.toContain('px-1 py-0')
    expect(block.match(/px-2 py-0\.5/g)?.length).toBe(5)
  })

  it('주문·판정 경로를 건드리는 줄이 0개다', () => {
    const block = btnRowBlock()
    // ★'order' 를 통째로 찾으면 `border-navy-600` 이 걸린다★ 그래서 전송·판정에만
    //   쓰이는 이름을 고른다.
    for (const forbidden of ['instance_id', 'entry_value', '_LIVE_ORDER', 'quantity', 'fetchJson(']) {
      expect(block).not.toContain(forbidden)
    }
  })

  it('측정기가 저장소에 남아 있다 — 다음 회차가 같은 수를 다시 잴 수 있다', () => {
    const harness = readFileSync(join(__dirname, '../../_measure_whbtnrow.cjs'), 'utf-8')
    // 폭 넷과 배율 넷이 근거 그대로다(지어낸 폭 0개)
    expect(harness).toContain('358')
    expect(harness).toContain('[100, 115, 130, 145]')
    // 측정기가 재는 세 가지가 남아 있다
    expect(harness).toContain('twoLine')
    expect(harness).toContain('childOverflow')
    expect(harness).toContain('tailOut')
  })
})
