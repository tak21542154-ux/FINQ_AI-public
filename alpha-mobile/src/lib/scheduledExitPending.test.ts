// @vitest-environment node
// ↑ 소스 글자만 세는 대조가 하나 있다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { exitPnlUnconfirmedNote, EXIT_PNL_UNCONFIRMED_NOTE } from './scheduledExitPending'

describe('scheduledExitPending — 청산이 확인되기 전의 실현손익', () => {
  it('서버가 «확정 아니다» 를 적어 보낸 회에만 말한다', () => {
    expect(exitPnlUnconfirmedNote(false)).toBe(EXIT_PNL_UNCONFIRMED_NOTE)
  })

  it('확정된 회에는 아무 말도 안 한다', () => {
    expect(exitPnlUnconfirmedNote(true)).toBeNull()
  })

  it('구버전 서버(칸이 없다)는 종전대로 조용하다 — 모르는 것을 «확정 아니다» 로 안 바꾼다', () => {
    expect(exitPnlUnconfirmedNote(undefined)).toBeNull()
  })

  it('문구가 실현손익이 «바뀔 수 있다» 는 것까지 말한다(§178)', () => {
    expect(EXIT_PNL_UNCONFIRMED_NOTE).toContain('청산 체결 확인 중')
    expect(EXIT_PNL_UNCONFIRMED_NOTE).toContain('바뀔 수 있습니다')
  })

  it('종료 내역이 그 고지를 실제로 그린다 — 판정만 만들고 안 쓰면 고객에게 안 닿는다', () => {
    const src = readFileSync(
      resolve(__dirname, '..', '../app/(tabs)/scheduled.tsx'),
      'utf-8',
    )
    // ★`from '…'` 를 글자로 담지 않는다★ `scripts/check_all.py` 의 import
    //   스사가 시험 안의 문자열을 진짜 import 로 읽어 게이트가 빨개진다(ᵍᵃᵗᵉ-ᶜᵏ¹).
    expect(src).toContain("../../src/lib/scheduledExitPending'")
    // ★`exit_fill_source` 를 같이 넘기게 된 뒤로 이 글자가 ⟪낡아⟫ 빨강이었다★
    //   (조각 `ᵈʳᵛ-ᵉˣᵗᶠˡˢʳᶜ` · `e2f340a1e` 가 두 번째 인자를 더하고 이 줄을 안 고쳤다) —
    //   화면은 그때부터 지금까지 그 고지를 그린다(`scheduled.tsx:2132`). 2026-10-15
    //   디벨롭 회차가 세어 고쳤다 — 화면 0줄 바뀜.
    expect(src).toContain('exitPnlUnconfirmedNote(s.exit_fill_confirmed, s.exit_fill_source)')
  })
})
