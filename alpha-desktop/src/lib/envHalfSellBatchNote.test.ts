import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { envHalfSellBatchNote } from './envHalfSellNote'
import { envSentHalfSellPct } from './envHalfSellEntry'
import { aiPickExitPlan } from './aiPickOrderPlan'
import { FORM_SERVER_RANGES } from './scheduledEntry'

/* 조각 `ᵈʳᵛ-ᵉⁿᵛʰˢⁿᵒᵗᵉ` ㊁㉡ — 「AI 이미지 전략등록(배치)」 도 2026-10-09(`e5fea321b`)
   부터 환경설정 「목표선 › 보유수량」(절반익절)을 ⟪N개 전부에⟫ 싣는데, 그 창에는
   보유수량 칸이 0개라 ⟪실린다⟫ 고 말하는 자리가 0곳이었다. 형제 둘은 이미 말한다
   (`241df6aea` 조건검색 · `8f415aa9e` AI 포착).
   이 파일은 ⑴ 한 줄이 ⟪실리는 종목만⟫ 세는지 ⑵ 실리지 않는 회에 0픽셀인지
   ⑶ 수를 하나로 지어내지 않는지 ⑷ 그 창이 ★싣는 그 한 벌의 목표선★ 으로 묻고
   그리는지 ⑸ 텔레그램 경로를 ⟪걸린다⟫ 고 적지 않는지를 센다. */

/** 소스를 읽어 배선을 센다 — 워킹트리 줄끝(CRLF)과 무관해야 한다(`core.autocrlf=true`). */
const src = (rel: string) =>
  readFileSync(resolve(__dirname, '..', rel), 'utf8').replace(/\r\n/g, '\n')

describe('envHalfSellBatchNote — 실리는 회에만 서고, 수를 지어내지 않는다', () => {
  it('보유수량 100%(저장소 기본값)·빈칸·없음은 0픽셀이다 — 안 고친 고객의 화면은 어제와 같다', () => {
    for (const v of ['100', '', ' ', 'abc', '0', null, undefined]) {
      expect(envHalfSellBatchNote({ holdQty: v as string }, [5, 7, 10])).toBeNull()
    }
    expect(envHalfSellBatchNote({}, [5, 7, 10])).toBeNull()
  })

  it('자동보유선이면 0픽셀이다 — 폼·형제 둘과 같은 규약이다', () => {
    expect(envHalfSellBatchNote({ holdQty: '50', holdLineMode: '자동보유선' }, [5])).toBeNull()
  })

  it('종목이 0개면 0픽셀이다 — 빈 배치에 말하지 않는다', () => {
    expect(envHalfSellBatchNote({ holdQty: '50' }, [])).toBeNull()
  })

  it('전부 실리는 회에는 ⟪N개 종목 전부⟫ 라고 적는다', () => {
    const note = envHalfSellBatchNote({ holdQty: '50' }, [5, 7.4, 10]) as string
    expect(note).not.toBeNull()
    expect(note).toContain('보유수량 50%')
    expect(note).toContain('이 배치 3개 종목 전부')
    expect(note).toContain('보유의 절반만 매도')
    expect(note).toContain('100% 로 두세요')
    // ★수를 하나로 골라 적지 않는다★ 종목마다 목표선이 달라 거짓이 된다.
    expect(note).not.toContain('목표선 +')
    expect(note).toContain('각 종목의 목표선')
  })

  it('일부만 실리는 회를 ⟪전부⟫ 라고 적지 않고, 나머지가 전량 청산임을 적는다', () => {
    const { minPct, maxPct } = FORM_SERVER_RANGES.halfSell
    const note = envHalfSellBatchNote({ holdQty: '25' }, [5, maxPct + 1, minPct / 2]) as string
    expect(note).toContain('이 배치 3개 중 1개')
    expect(note).toContain('나머지 2개는 목표선에서 전량 청산됩니다')
    expect(note).not.toContain('전부')
  })

  it('한 종목도 안 실리면 0픽셀이다 — ⟪0개가 절반익절⟫ 이라고 적지 않는다', () => {
    const { maxPct } = FORM_SERVER_RANGES.halfSell
    expect(envHalfSellBatchNote({ holdQty: '50' }, [maxPct + 1, maxPct + 2])).toBeNull()
  })

  it('판정을 다시 적지 않고 `envSentHalfSellPct` 한 벌에 묻는다', () => {
    const { minPct, maxPct } = FORM_SERVER_RANGES.halfSell
    for (const hold of ['25', '50', '75', '100']) {
      for (const tp of [minPct, 3, 10, maxPct, maxPct + 0.1, NaN]) {
        const s = { holdQty: hold }
        const applies = envSentHalfSellPct(s, tp) != null
        expect(envHalfSellBatchNote(s, [tp]) == null).toBe(!applies)
      }
    }
  })

  it('수는 ⟪환경설정 보유수량⟫ 을 그대로 적는다 — 파는 비율이라고 적지 않는다', () => {
    for (const hold of ['25', '50', '75']) {
      const note = envHalfSellBatchNote({ holdQty: hold }, [5]) as string
      expect(note).toContain(`보유수량 ${hold}%`)
      // 엔진은 `보유의 절반` 을 판다(`_execute_half_sell`) — 적어 둔 %가 파는 비율이 아니다.
      expect(note).toContain('보유의 절반만 매도하고 나머지는 계속 보유합니다')
    }
  })
})

describe('★이미지 배치 창이 그 한 벌로 묻고 그린다(§178 · 배선을 센다)★', () => {
  const screen = src('components/modals/ImageProposeModal.tsx')

  it('그 창이 한 벌을 부른다 — 문장을 화면에서 다시 적지 않는다', () => {
    expect(screen).toContain("import { envHalfSellBatchNote } from '../../lib/envHalfSellNote'")
    expect(screen).toContain('envHalfSellBatchNote(')
    expect(screen).toContain('{note}')
  })

  it('★싣는 그 목표선으로 묻는다★ — 화면과 등록이 같은 한 벌을 본다', () => {
    expect(screen).toContain('aiPickExitPlan({')
    // 화면 쪽 묻는 자리가 `aiPickExitPlan(...).takeProfitPct` 로 센다.
    expect(screen).toMatch(/aiPickExitPlan\(\{[\s\S]*?\}\)\.takeProfitPct/)
    // 제출 경로도 같은 한 벌에서 받는다(두 식이 갈라질 자리를 안 남긴다).
    expect(screen).toContain('const takeProfit = exitPlan.takeProfitPct')
    expect(screen).toContain('const stopLoss = exitPlan.stopLossPct')
    expect(screen).toContain('half_sell_pct: envSentHalfSellPct(env, takeProfit)')
  })

  it('★목록 ⟪밖⟫ 에 한 줄이다 — 스크롤 속에 N번 묻지 않는다★', () => {
    // 목록은 `max-h-52 overflow-auto` 다 — 그 안에 두면 스크롤을 안 내린 고객은 못 읽는다.
    expect(screen).toContain('max-h-52 overflow-auto')
    const listStart = screen.indexOf('max-h-52 overflow-auto')
    const noteAt = screen.indexOf('envHalfSellBatchNote(')
    const excludedAt = screen.indexOf('매칭 실패(제외)')
    expect(noteAt).toBeGreaterThan(listStart)
    expect(noteAt).toBeLessThan(excludedAt)
  })

  it('★텔레그램 [예] 는 ⟪누르는 사람의 값⟫ 이라고 적는다 — 「이 PC 의 값」 도 「전원」 도 아니다(§178)★', () => {
    // 2026-10-12 — 백엔드가 등록하는 그 경로도 이제 보유수량을 싣는다
    // (`app/services/proposal_half_sell.py`). 종전 문장(「이 설정은 실리지 않고
    // 전량 청산됩니다」)은 그 날로 거짓이 됐다.
    expect(screen).toContain('등록하는 회원이 저장해 둔 보유수량')
    expect(screen).toContain('이 PC 의 값이 아니라')
    // ★설정을 한 번도 안 올린 회원은 종전과 같다 — 그 회를 숨기지 않는다★
    expect(screen).toContain('환경설정을 한 번도 저장하지 않았으면 목표선에서 전량 청산됩니다')
    // 거짓이 된 종전 문장이 남아 있지 않은가
    expect(screen).not.toContain('이 설정은 실리지 않고 목표선에서 전량 청산됩니다')
  })

  it('형제 둘과 같은 글씨·같은 색이다 — 새 색·새 크기 0개', () => {
    expect(screen).toContain('text-[0.625rem] text-slate-400 leading-snug')
    for (const p of [
      'components/condition/RegisterConfirmModal.tsx',
      'components/trading/AIRecommendations.tsx',
    ]) {
      expect(src(p)).toContain('text-[0.625rem] text-slate-400 leading-snug')
    }
  })
})

describe('★한 벌이 ⟪등록되는 수⟫ 와 같은 수를 본다(§178)★', () => {
  it('`aiPickExitPlan` 으로 센 목표선이 그 종목의 트리거다', () => {
    // 서버 제안이 있으면 그 값, 없으면 환경설정, 그것도 없으면 5 — 등록이 싣는 그 순서다.
    const plans = [
      aiPickExitPlan({ suggestedTakeProfitPct: 8, envTargetPct: '5.0' }),
      aiPickExitPlan({ suggestedTakeProfitPct: null, envTargetPct: '12' }),
      aiPickExitPlan({}),
    ]
    expect(plans.map((p) => p.takeProfitPct)).toEqual([8, 12, 5])
    const note = envHalfSellBatchNote({ holdQty: '50' }, plans.map((p) => p.takeProfitPct)) as string
    expect(note).toContain('이 배치 3개 종목 전부')
    for (const p of plans) {
      expect(envSentHalfSellPct({ holdQty: '50' }, p.takeProfitPct)).toBe(p.takeProfitPct)
    }
  })
})
