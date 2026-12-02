import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {
  halfSellTriggerNote,
  halfSoldNote,
  halfSoldEntryQtyNote,
  HALF_SOLD_DEFAULT_CUT_LABEL,
} from './halfSoldNote'

/**
 * 조각 ᵈʳᵛ-ʰᶠˢˡᵈ — 「절반매도」 칸이 ⟪이미 한 번 나갔다⟫ 를 적는다.
 *
 * ★이 시험이 지키는 것★ ⑴ `true` 가 아닌 값으로는 절대 켜지지 않는다(멀쩡한
 * 절반익절을 「이미 나갔다」 로 적으면 고객은 더 나올 익절을 기다리지 않는다)
 * ⑵ 보유가 남은 갈래에만 선다 ⑶ 「위」가 가리키는 글자가 화면에 실제로 있는 그것
 * ⑷ 까닭을 지어내지 않는다 ⑸ 상세 화면이 실제로 그 함수를 부른다(배선).
 */
describe('halfSoldNote — 켜지는 조건', () => {
  const live = { halfSold: true as const, halfSellPct: 2, status: 'entered' }

  it('보유 중 + half_sold=true 면 한 줄을 돌려준다', () => {
    const note = halfSoldNote(live)
    expect(note).toBeTruthy()
    expect(note).toContain('절반매도는 이번 회차에 이미 한 번 나갔습니다')
    expect(note).toContain('보유수량')
  })

  it('분할매도 중(exiting)·멈춰 둔 보유(paused)에도 적는다 — 보유가 남아 있다', () => {
    expect(halfSoldNote({ ...live, status: 'exiting' })).toBeTruthy()
    expect(halfSoldNote({ ...live, status: 'paused' })).toBeTruthy()
  })

  it('★true 그 값만 센다★ 참 같은 값들은 전부 0픽셀이다', () => {
    for (const v of [1, '1', 'true', 'false', {}, [], 'TRUE'] as unknown[]) {
      expect(halfSoldNote({ ...live, halfSold: v as boolean })).toBeNull()
    }
  })

  it('구버전 서버(칸 없음)·false 는 0픽셀 — 「아직 안 나갔다」로 바꿔 적지 않는다', () => {
    expect(halfSoldNote({ ...live, halfSold: undefined })).toBeNull()
    expect(halfSoldNote({ ...live, halfSold: null })).toBeNull()
    expect(halfSoldNote({ ...live, halfSold: false })).toBeNull()
  })

  it('끝난 전략·진입 전 전략에는 0픽셀 — 지난 이야기를 지금 일처럼 적지 않는다', () => {
    for (const st of ['exited', 'expired', 'cancelled', 'pending_entry', 'entering', '', 'running']) {
      expect(halfSoldNote({ ...live, status: st })).toBeNull()
    }
    expect(halfSoldNote({ ...live, status: undefined })).toBeNull()
    expect(halfSoldNote({ ...live, status: null })).toBeNull()
  })
})

describe('halfSoldNote — 「위」가 가리키는 글자', () => {
  const live = { halfSold: true as const, status: 'entered' }

  it('저장된 트리거 수를 읽으면 그 수를 괄호에 적는다', () => {
    expect(halfSoldNote({ ...live, halfSellPct: 2.5 })).toContain('위 「절반매도 2.5%」')
  })

  it('수를 못 읽는 회에는 숫자를 지어내지 않고 칸 이름만 적는다', () => {
    for (const v of [null, undefined, 0, -3, Number.NaN, Number.POSITIVE_INFINITY]) {
      const note = halfSoldNote({ ...live, halfSellPct: v as number })
      expect(note).toContain('위 「절반매도」')
      expect(note).not.toMatch(/절반매도 .*%/)
    }
  })

  it('끄는 선의 이름은 부르는 쪽이 넘긴 그 글자다 — 안 주면 「손절선」', () => {
    expect(halfSoldNote({ ...live, halfSellPct: 2, cutLabel: '보유선' })).toContain('목표선·보유선으로만')
    expect(halfSoldNote({ ...live, halfSellPct: 2 })).toContain(`목표선·${HALF_SOLD_DEFAULT_CUT_LABEL}으로만`)
    expect(halfSoldNote({ ...live, halfSellPct: 2, cutLabel: '  ' })).toContain(`목표선·${HALF_SOLD_DEFAULT_CUT_LABEL}으로만`)
  })

  it('★까닭을 지어내지 않는다★ 증권사·체결·네트워크 탓을 한 글자도 안 적는다', () => {
    const note = halfSoldNote({ halfSold: true, halfSellPct: 2, status: 'entered' }) as string
    for (const w of ['증권사', '네트워크', '오류', '실패', '지연', '취소']) {
      expect(note).not.toContain(w)
    }
  })

  it('★금지표현 0건★ 컴플라이언스 어휘를 쓰지 않는다', () => {
    const note = halfSoldNote({ halfSold: true, halfSellPct: 2, status: 'entered' }) as string
    for (const w of ['자동매매', '자동 매매', '수익 보장', '원금 보장', '일임']) {
      expect(note).not.toContain(w)
    }
  })

  /*
   * 조각 ᵈʳᵛ-ʰˢᵉˣⁱᵗᵃʰ — ★자동보유선이 켜진 전략에는 ⟪앞으로 무엇으로 나가는가⟫ 를
   * 단정하지 않는다★
   *
   * 엔진의 자동보유선 분기는 매 폴링 그 자리에서 `return` 한다
   * (`scheduled_strategy_engine.py:4820` 「자동보유선 관리 중 — 정규 매도 로직 스킵」)
   * ⇒ 위 목표선(`take_profit`) 가지에 ★한 번도 닿지 않는다★. 그 전략에
   * 「남은 보유는 앞으로 위 목표선·손절선으로만 청산됩니다」 를 적으면 같은 화면의
   * `AutoHoldBadge`(「위 목표선(익절)·절반매도·트레일링은 돌지 않습니다」)와 정면으로
   * 어긋난다 — 그 한 마디만 빼고 ★나머지는 종전과 한 글자도 같다★.
   */
  it('★자동보유선이 켜진 전략에는 「목표선으로만 청산」 을 안 적는다★', () => {
    const note = halfSoldNote({ ...live, autoHoldEnabled: true }) as string
    expect(note).toBeTruthy()
    expect(note).not.toContain('목표선')
    expect(note).not.toContain('으로만 청산됩니다')
    for (const cutLabel of ['손절선', '보유선']) {
      expect(halfSoldNote({ ...live, autoHoldEnabled: true, cutLabel })).not.toContain(cutLabel)
    }
  })

  it('★0픽셀로 두지 않는다★ 그 회에도 ⟪보유수량이 줄어 있는 까닭⟫ 은 그대로 적는다', () => {
    const note = halfSoldNote({ ...live, halfSellPct: 2, autoHoldEnabled: true }) as string
    expect(note).toContain('절반매도는 이번 회차에 이미 한 번 나갔습니다')
    expect(note).toContain('위 「절반매도 2%」')
    expect(note).toContain('덜 사진 것이 아닙니다')
    expect(note).toContain('다시 평가되지 않습니다')
  })

  it('★true 그 값만 센다★ 꺼진 전략·구버전 서버(칸 없음)는 종전과 한 글자도 다르지 않다', () => {
    for (const v of [false, null, undefined, 0, '', 'false'] as unknown[]) {
      expect(halfSoldNote({ ...live, autoHoldEnabled: v as boolean })).toBe(halfSoldNote(live))
    }
    expect(halfSoldNote(live)).toContain(`목표선·${HALF_SOLD_DEFAULT_CUT_LABEL}으로만`)
  })

  it('★이미 나간 갈래가 아니면 여전히 0픽셀이다★ 자동보유선 칸이 판정을 바꾸지 않는다', () => {
    expect(halfSoldNote({ ...live, halfSold: false, autoHoldEnabled: true })).toBeNull()
    expect(halfSoldNote({ ...live, status: 'exited', autoHoldEnabled: true })).toBeNull()
  })
})

describe('배선 — 상세 화면이 실제로 그 한 벌을 부른다', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '..', 'components', 'trading', 'StrategyPanel.tsx'),
    'utf8',
  )

  it('StrategyPanel 이 halfSoldNote 를 import 하고 호출한다', () => {
    expect(src).toContain("from '../../lib/halfSoldNote'")
    expect(src).toContain('halfSoldNote({')
  })

  it('서버가 내려주는 세 칸을 그대로 넘긴다 — 화면에서 짓지 않는다', () => {
    const call = src.slice(src.indexOf('halfSoldNote({'), src.indexOf('halfSoldNote({') + 400)
    expect(call).toContain('halfSold: selected.half_sold')
    expect(call).toContain('halfSellPct: selected.half_sell_pct')
    expect(call).toContain('status: selected.status')
    expect(call).toContain('cutLabel')
  })

  it('★null 이면 아무것도 그리지 않는다★ 빈 줄이 자리를 먹지 않게', () => {
    const call = src.slice(src.indexOf('halfSoldNote({'), src.indexOf('halfSoldNote({') + 600)
    expect(call).toContain('if (!note) return null')
  })

  it('이웃 ⚠ 줄과 같은 색을 쓴다 — 새 색 0개', () => {
    const call = src.slice(src.indexOf('halfSoldNote({'), src.indexOf('halfSoldNote({') + 700)
    expect(call).toContain('text-warn')
  })

  /** 조각 ᵈʳᵛ-ʰˢᵉˣⁱᵗᵃʰ — 판정이 순수함수에만 있고 ★배선이 빠지면★ 거짓말이 그대로 선다. */
  it('★자동보유선 칸도 그대로 넘긴다★ 안 넘기면 그 전략에 거짓말이 다시 선다', () => {
    const call = src.slice(src.indexOf('halfSoldNote({'), src.indexOf('halfSoldNote({') + 400)
    expect(call).toContain('autoHoldEnabled: selected.auto_hold_enabled')
  })

  it('★그 사실을 말하는 자리는 같은 화면에 남아 있다★ 0픽셀로 두고 끝내지 않는다', () => {
    expect(src).toContain('<AutoHoldBadge s={selected} />')
  })
})

/**
 * 조각 ᵈʳᵛ-ʰᶠˢˡᵈᵏᵗʸ — ★「진입」 이라고 적힌 수가 ⟪지금 남은 보유⟫ 인 화면★
 *
 * ★이 시험이 지키는 것★ ⑴ `true` 가 아닌 값으로는 절대 켜지지 않는다(멀쩡한 체결
 * 기록에 「줄어 있습니다」 를 적으면 고객은 제가 산 수를 의심한다) ⑵ 보유가 남은
 * 갈래에만 ⑶ ★화면이 수를 찍는 회에만★(`qty > 0`) ⑷ 못 읽는 퍼센트를 지어내지
 * 않는다 ⑸ 까닭을 단정하지 않는다 ⑹ 매매화면 「전략」 목록이 실제로 부른다(배선).
 */
describe('halfSoldEntryQtyNote — 켜지는 조건', () => {
  const live = { halfSold: true as const, halfSellPct: 2, status: 'entered', qty: 50 }

  it('보유 중 + half_sold=true + 수가 찍혀 있으면 한 줄을 돌려준다', () => {
    const note = halfSoldEntryQtyNote(live)
    expect(note).toBeTruthy()
    expect(note).toContain('⟪지금 남은 보유⟫')
    expect(note).toContain('진입 때 체결된 수보다 줄어 있습니다')
  })

  it('분할매도 중(exiting)·멈춰 둔 보유(paused)에도 적는다 — 보유가 남아 있다', () => {
    expect(halfSoldEntryQtyNote({ ...live, status: 'exiting' })).toBeTruthy()
    expect(halfSoldEntryQtyNote({ ...live, status: 'paused' })).toBeTruthy()
  })

  it('★true 그 값만 센다★ 참 같은 값들은 전부 0픽셀이다', () => {
    for (const v of [1, '1', 'true', 'false', {}, [], 'TRUE'] as unknown[]) {
      expect(halfSoldEntryQtyNote({ ...live, halfSold: v as boolean })).toBeNull()
    }
  })

  it('구버전 서버(칸 없음)·false 는 0픽셀', () => {
    expect(halfSoldEntryQtyNote({ ...live, halfSold: undefined })).toBeNull()
    expect(halfSoldEntryQtyNote({ ...live, halfSold: null })).toBeNull()
    expect(halfSoldEntryQtyNote({ ...live, halfSold: false })).toBeNull()
  })

  it('끝난 전략·진입 전 전략에는 0픽셀', () => {
    for (const st of ['exited', 'expired', 'cancelled', 'pending_entry', 'entering', '', 'running']) {
      expect(halfSoldEntryQtyNote({ ...live, status: st })).toBeNull()
    }
    expect(halfSoldEntryQtyNote({ ...live, status: undefined })).toBeNull()
  })

  it('★화면이 수를 안 찍는 회에는 0픽셀★ 바로잡을 거짓말이 없다', () => {
    for (const v of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, null, undefined]) {
      expect(halfSoldEntryQtyNote({ ...live, qty: v as number })).toBeNull()
    }
  })
})

describe('halfSoldEntryQtyNote — 가리키는 글자·지어내지 않는 수', () => {
  const live = { halfSold: true as const, status: 'entered', qty: 50 }

  it('화면에 찍힌 칸 이름을 그대로 가리킨다', () => {
    expect(halfSoldEntryQtyNote({ ...live, halfSellPct: 2, qtyLabel: '진입 현황' }))
      .toContain('「진입 현황」 의 수')
    expect(halfSoldEntryQtyNote({ ...live, halfSellPct: 2, qtyLabel: '진입' }))
      .toContain('「진입」 의 수')
  })

  it('칸 이름을 안 넘기면 「위 수」 로만 적는다 — 없는 글자를 가리키지 않는다', () => {
    const note = halfSoldEntryQtyNote({ ...live, halfSellPct: 2 }) as string
    expect(note).toContain('위 수는')
    expect(note).not.toContain('「')
  })

  it('저장된 트리거 수를 읽으면 괄호에 적는다', () => {
    expect(halfSoldEntryQtyNote({ ...live, halfSellPct: 2.5 })).toContain('절반매도(2.5%)')
  })

  it('수를 못 읽는 회에는 숫자를 지어내지 않는다', () => {
    for (const v of [null, undefined, 0, -3, Number.NaN, Number.POSITIVE_INFINITY]) {
      const note = halfSoldEntryQtyNote({ ...live, halfSellPct: v as number }) as string
      expect(note).toContain('절반매도가 이번 회차에')
      expect(note).not.toContain('%')
    }
  })

  it('★까닭을 단정하지 않는다★ 증권사·오류·지연·실패 0글자', () => {
    const note = halfSoldEntryQtyNote({ ...live, halfSellPct: 2 }) as string
    for (const w of ['증권사', '오류', '지연', '실패']) expect(note).not.toContain(w)
  })

  it('★금지표현 0건★', () => {
    const note = halfSoldEntryQtyNote({ ...live, halfSellPct: 2 }) as string
    for (const w of ['자동매매', '자동 매매', '수익 보장', '원금 보장', '일임']) {
      expect(note).not.toContain(w)
    }
  })
})

describe('배선 — 매매화면 「전략」 목록이 실제로 그 한 벌을 부른다', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '..', 'components', 'trading', 'StrategyRunList.tsx'),
    'utf8',
  )

  it('StrategyRunList 가 halfSoldEntryQtyNote 를 import 하고 호출한다', () => {
    expect(src).toContain("from '../../lib/halfSoldNote'")
    expect(src).toContain('halfSoldEntryQtyNote({')
  })

  it('서버가 내려주는 칸을 그대로 넘긴다 — 화면에서 짓지 않는다', () => {
    const at = src.indexOf('halfSoldEntryQtyNote({')
    const call = src.slice(at, at + 500)
    expect(call).toContain('halfSold: s.half_sold')
    expect(call).toContain('halfSellPct: s.half_sell_pct')
    expect(call).toContain('status: s.status')
    expect(call).toContain('qty: s.entry_fill_qty')
  })

  it('★화면에 실제로 찍힌 칸 이름을 넘긴다★ 「진입 현황」 은 이 목록의 머리말이다', () => {
    const at = src.indexOf('halfSoldEntryQtyNote({')
    expect(src.slice(at, at + 500)).toContain("qtyLabel: '진입 현황'")
    expect(src).toContain('진입 현황</div>')
  })

  it('★null 이면 아무것도 그리지 않는다★ 빈 줄이 자리를 먹지 않게', () => {
    const at = src.indexOf('halfSoldEntryQtyNote({')
    expect(src.slice(at, at + 700)).toContain('if (!note) return null')
  })

  it('이웃 ⚠ 줄과 같은 색을 쓴다 — 새 색 0개', () => {
    const at = src.indexOf('halfSoldEntryQtyNote({')
    expect(src.slice(at, at + 800)).toContain('text-warn')
  })
})

describe('배선 — PC 예약매매 패널이 실제로 그 한 벌을 부른다', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '..', 'components', 'trading', 'ScheduledStrategyPanel.tsx'),
    'utf8',
  )

  it('ScheduledStrategyPanel 이 halfSoldEntryQtyNote 를 import 하고 호출한다', () => {
    expect(src).toContain("from '../../lib/halfSoldNote'")
    expect(src).toContain('halfSoldEntryQtyNote({')
  })

  it('서버가 내려주는 칸을 그대로 넘긴다 — 화면에서 짓지 않는다', () => {
    const at = src.indexOf('halfSoldEntryQtyNote({')
    const call = src.slice(at, at + 500)
    expect(call).toContain('halfSold: s.half_sold')
    expect(call).toContain('halfSellPct: s.half_sell_pct')
    expect(call).toContain('status: s.status')
    expect(call).toContain('qty: s.entry_fill_qty')
  })

  it('★체결이 확인된 회에만 「진입」 을 가리킨다★ 접수만 된 회엔 그 글자가 화면에 없다', () => {
    const at = src.indexOf('halfSoldEntryQtyNote({')
    const call = src.slice(at, at + 500)
    //: ★2026-10-09(조각 ᵈʳᵛ-ᶠⁱˡˡˢʳᶜ) — 가르는 잣대가 ⟪출처까지⟫ 본다★ 잔고 교차확인·
    //:   체결폴링·대사로 **체결이 확정된** 회는 아래 갈래로 내려가 「진입 … @ 약 …」 을
    //:   찍는다 — 그 회엔 「진입」 이 화면에 있으므로 칸 이름을 넘겨야 맞다.
    expect(call).toContain(
      "qtyLabel: entryFillQtyPending(s.entry_fill_confirmed, s.entry_fill_source) ? null : '진입'",
    )
    // 그 「진입」 은 이 카드가 실제로 찍는 글자다(체결 확인된 갈래).
    expect(src).toContain('진입 {scheduledQtyText(s.entry_fill_qty, s.asset_class)}')
    // 접수만 된 갈래는 「접수됨」 을 찍는다 — 그래서 칸 이름을 넘기지 않는다.
    expect(src).toContain('{ENTRY_FILL_PENDING_BADGE}')
  })

  it('★수가 찍히지 않는 회엔 아예 묻지 않는다★ 가격이 0인 줄은 「진입」 자체가 없다', () => {
    const at = src.indexOf('halfSoldEntryQtyNote({')
    expect(at).toBeGreaterThan(-1)
    const before = src.slice(Math.max(0, at - 200), at)
    expect(before).toContain('s.entry_fill_price > 0')
  })

  it('★null 이면 아무것도 그리지 않는다★ 빈 줄이 자리를 먹지 않게', () => {
    const at = src.indexOf('halfSoldEntryQtyNote({')
    expect(src.slice(at, at + 700)).toContain('if (!note) return null')
  })

  it('이웃 ⚠ 줄과 같은 색을 쓴다 — 새 색 0개', () => {
    const at = src.indexOf('halfSoldEntryQtyNote({')
    expect(src.slice(at, at + 800)).toContain('text-warn')
  })
})

/**
 * 조각 ᵈʳᵛ-ʰˢᵖᶜᵗᵏⁱⁿᵈ — 「절반매도 2%」 의 2% 가 ⟪문턱⟫ 이라는 사실.
 *
 * ★이 시험이 지키는 것★ ⑴ 수를 못 읽으면 0픽셀(지어낸 수를 적지 않는다)
 * ⑵ 이미 나간 회(`half_sold === true`)에는 0픽셀 — 위 `halfSoldNote` 와 ★같이 서지
 * 않는다★ ⑶ 앞으로 그 문을 지날 갈래에만 선다 ⑷ ⟪수량⟫ 이 아니라고 ★말한다★
 * ⑸ 상세 화면이 실제로 그 함수를 부른다(배선).
 */
describe('halfSellTriggerNote — 그 수가 수량이 아니라는 말', () => {
  const live = { halfSellPct: 2, halfSold: false, status: 'entered' }

  it('보유 중 + 아직 안 나갔으면 한 줄을 돌려준다 — 수량이 아니라고 말한다', () => {
    const note = halfSellTriggerNote(live)
    expect(note).toBeTruthy()
    expect(note).toContain('위 「절반매도 2%」')
    expect(note).toContain('⟪파는 수량⟫ 이 아니라 ⟪나가는 자리⟫')
    expect(note).toContain('평단보다 2% 오르면')
    expect(note).toContain('보유의 절반')
  })

  it('★엔진이 수량을 고르게 하지 않는다는 사실을 적는다★ 조각 ᵈʳᵛ-ʰˢᶠʳᵃᶜ 와 같은 말이다', () => {
    expect(halfSellTriggerNote(live)).toContain('언제나 절반이고 고를 수 없습니다')
  })

  it('소수 문턱도 화면에 찍힌 그대로 적는다', () => {
    expect(halfSellTriggerNote({ ...live, halfSellPct: 2.5 })).toContain('위 「절반매도 2.5%」')
  })

  it('★수를 못 읽으면 0픽셀★ 칸이 「—」 로 서 있는 회에는 설명할 것이 없다', () => {
    for (const v of [null, undefined, 0, -1, NaN, Infinity] as unknown[]) {
      expect(halfSellTriggerNote({ ...live, halfSellPct: v as number })).toBeNull()
    }
  })

  it('★이미 나간 회는 0픽셀★ 위 `halfSoldNote` 와 두 줄이 같이 서지 않는다', () => {
    expect(halfSellTriggerNote({ ...live, halfSold: true })).toBeNull()
    // 그 회에는 ⟪다른 한 벌⟫ 이 말한다 — 둘이 서로 배타적임을 같이 센다.
    expect(halfSoldNote({ ...live, halfSold: true })).toBeTruthy()
  })

  it('구버전 서버(칸 없음)·false 에는 선다 — 아직 안 나간 것으로 읽는다', () => {
    expect(halfSellTriggerNote({ ...live, halfSold: undefined })).toBeTruthy()
    expect(halfSellTriggerNote({ ...live, halfSold: null })).toBeTruthy()
  })

  it('앞으로 그 문을 지날 다섯 갈래에 선다', () => {
    for (const s of ['pending_entry', 'entering', 'entered', 'exiting', 'paused']) {
      expect(halfSellTriggerNote({ ...live, status: s })).toBeTruthy()
    }
  })

  it('★끝난 전략에는 0픽셀★ 지나갈 일이 없는 문을 설명하지 않는다', () => {
    for (const s of ['exited', 'expired', 'cancelled', 'canceled', 'failed', '', 'ENTERED']) {
      expect(halfSellTriggerNote({ ...live, status: s })).toBeNull()
    }
    expect(halfSellTriggerNote({ ...live, status: undefined })).toBeNull()
  })

  it('끄는 선의 이름은 ★화면에 실제로 찍힌 그 글자★ 를 쓴다', () => {
    expect(halfSellTriggerNote({ ...live, cutLabel: '보유선' })).toContain('목표선·보유선으로')
    expect(halfSellTriggerNote(live)).toContain(`목표선·${HALF_SOLD_DEFAULT_CUT_LABEL}으로`)
    expect(halfSellTriggerNote({ ...live, cutLabel: '  ' })).toContain(
      `목표선·${HALF_SOLD_DEFAULT_CUT_LABEL}으로`,
    )
  })

  it('★영문 내부 값·금지표현이 고객 글자로 새지 않는다★', () => {
    const note = halfSellTriggerNote(live) ?? ''
    for (const w of ['half_sell_pct', 'half_sold', 'entry_fill_price', 'status', '자동매매']) {
      expect(note).not.toContain(w)
    }
  })

  /**
   * 조각 ᵈʳᵛ-ʰˢᵃᵘᵗᵒʰˡᵈ — ★자동보유선이 켜진 전략에는 0픽셀★
   *
   * 엔진의 자동보유선 분기는 매 폴링 그 자리에서 `return` 한다
   * (`scheduled_strategy_engine.py:4820` 「자동보유선 관리 중 — 정규 매도 로직 스킵」)
   * ⇒ 아래 ⑵ 절반매도 가지(`:4823`)에 ★한 번도 닿지 않는다★. 그 전략에
   * 「평단보다 N% 오르면 절반이 나갑니다」 를 적으면 ⟪일어나지 않는 일⟫ 을
   * 단정하는 꼴이고, 같은 화면의 `AutoHoldBadge`(「위 목표선(익절)·절반매도·
   * 트레일링은 돌지 않습니다」)와 정면으로 어긋난다.
   */
  it('★자동보유선이 켜진 전략에는 0픽셀★ 엔진이 그 문에 한 번도 닿지 않는다', () => {
    expect(halfSellTriggerNote({ ...live, autoHoldEnabled: true })).toBeNull()
    for (const s of ['pending_entry', 'entering', 'entered', 'exiting', 'paused']) {
      expect(halfSellTriggerNote({ ...live, status: s, autoHoldEnabled: true })).toBeNull()
    }
  })

  it('★true 그 값만 센다★ 꺼진 전략·구버전 서버(칸 없음)는 종전과 한 글자도 다르지 않다', () => {
    for (const v of [false, null, undefined, 0, '', 'false'] as unknown[]) {
      expect(halfSellTriggerNote({ ...live, autoHoldEnabled: v as boolean })).toBe(
        halfSellTriggerNote(live),
      )
    }
    expect(halfSellTriggerNote(live)).toBeTruthy()
  })
})

describe('배선 — 상세 화면이 ᵈʳᵛ-ʰˢᵖᶜᵗᵏⁱⁿᵈ 한 벌도 부른다', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '..', 'components', 'trading', 'StrategyPanel.tsx'),
    'utf8',
  )

  it('StrategyPanel 이 halfSellTriggerNote 를 import 하고 호출한다', () => {
    expect(src).toContain('halfSellTriggerNote')
    expect(src).toContain('halfSellTriggerNote({')
  })

  it('서버가 내려주는 세 칸을 그대로 넘긴다 — 화면에서 짓지 않는다', () => {
    const at = src.indexOf('halfSellTriggerNote({')
    const call = src.slice(at, at + 700)
    expect(call).toContain('halfSellPct: selected.half_sell_pct')
    expect(call).toContain('halfSold: selected.half_sold')
    expect(call).toContain('status: selected.status')
    expect(call).toContain('cutLabel')
    expect(call).toContain('if (!note) return null')
    expect(call).toContain('text-warn')
  })

  /** 조각 ᵈʳᵛ-ʰˢᵃᵘᵗᵒʰˡᵈ — 판정이 순수함수에만 있고 ★배선이 빠지면★ 거짓말이 그대로 선다. */
  it('★자동보유선 칸도 그대로 넘긴다★ 안 넘기면 그 전략에 거짓말이 다시 선다', () => {
    const at = src.indexOf('halfSellTriggerNote({')
    const call = src.slice(at, at + 700)
    expect(call).toContain('autoHoldEnabled: selected.auto_hold_enabled')
  })

  it('★그 사실을 말하는 자리는 같은 화면에 남아 있다★ 0픽셀로 두고 끝내지 않는다', () => {
    expect(src).toContain('<AutoHoldBadge s={selected} />')
  })

  it('★위 아홉 칸은 한 글자도 안 바뀌었다★ 「절반매도」 칸은 그대로 수만 찍는다', () => {
    expect(src).toContain("{ label: '절반매도', value: selected.half_sell_pct != null")
  })
})
