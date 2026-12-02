import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { envHalfSellRegisterNote } from './envHalfSellNote'
import { envSentHalfSellPct } from './envHalfSellEntry'
import { FORM_SERVER_RANGES } from './scheduledEntry'

/* 조각 `ᵈʳᵛ-ᵉⁿᵛʰˢⁿᵒᵗᵉ` — 어제(`e5fea321b`)부터 간편등록 세 경로가 환경설정
   「목표선 › 보유수량」(절반익절)을 ⟪싣는다⟫. 그런데 ⟪실린다⟫ 고 말하는 자리는
   0곳이었다 — 세 화면에 보유수량 칸이 0개다.
   이 파일은 ⑴ 문장이 ★엔진이 하는 일⟫ 과 같은 말인지 ⑵ 실리지 않는 회에 ★0픽셀★
   인지 ⑶ 조건검색 간편등록이 실제로 그 한 벌을 부르고 그리는지를 센다. */

/** 소스를 읽어 배선을 센다 — 워킹트리 줄끝(CRLF)과 무관해야 한다(`core.autocrlf=true`). */
const src = (rel: string) =>
  readFileSync(resolve(__dirname, '..', rel), 'utf8').replace(/\r\n/g, '\n')

describe('envHalfSellRegisterNote — 실리는 회에만 서고, 엔진이 하는 말을 한다', () => {
  it('보유수량 100%(저장소 기본값)·빈칸·없음은 0픽셀이다', () => {
    for (const v of ['100', '', ' ', 'abc', '0', null, undefined]) {
      expect(envHalfSellRegisterNote({ holdQty: v as string }, 10)).toBeNull()
    }
    expect(envHalfSellRegisterNote({}, 10)).toBeNull()
  })

  it('자동보유선이면 0픽셀이다 — 폼과 같은 규약이다', () => {
    expect(envHalfSellRegisterNote({ holdQty: '50', holdLineMode: '자동보유선' }, 10)).toBeNull()
  })

  it('절반익절이 실리는 회에만 선다 — 판정을 다시 적지 않고 한 벌에 묻는다', () => {
    for (const hold of ['25', '50', '75']) {
      for (const tp of [0.1, 3, 10, 100]) {
        const note = envHalfSellRegisterNote({ holdQty: hold }, tp)
        expect(note == null).toBe(envSentHalfSellPct({ holdQty: hold }, tp) == null)
        expect(note).not.toBeNull()
      }
    }
  })

  it('서버 범위를 벗어나 절반익절이 조용히 빠지는 회는 0픽셀이다 — 종전 동작(전량 청산)이다', () => {
    const { minPct, maxPct } = FORM_SERVER_RANGES.halfSell
    for (const tp of [minPct - 0.01, maxPct + 0.01, 0, -5, NaN, Infinity]) {
      expect(envHalfSellRegisterNote({ holdQty: '50' }, tp)).toBeNull()
    }
  })

  it('수는 ⟪등록이 싣는 목표선⟫ 과 같은 값이다 — 화면이 다른 선을 적지 않는다', () => {
    expect(envHalfSellRegisterNote({ holdQty: '50' }, 7.5)).toContain('목표선 +7.5% 도달 시')
    expect(envHalfSellRegisterNote({ holdQty: '50' }, 100)).toContain('목표선 +100% 도달 시')
  })

  it('적어 둔 %를 그대로 적고, ⟪파는 비율⟫ 은 엔진이 하는 대로 절반이라 적는다', () => {
    /* `_execute_half_sell`(`scheduled_strategy_engine.py:3239`) ::
       `sell_qty = int(total / 2) …` — 25%·75% 를 골라도 나가는 수량은 절반이다.
       그러므로 「75% 가 나간다」 같은 말을 만들면 안 된다(§178). */
    for (const hold of ['25', '50', '75']) {
      const note = envHalfSellRegisterNote({ holdQty: hold }, 10) as string
      expect(note).toContain(`보유수량 ${hold}%(목표 도달 시 절반익절)`)
      expect(note).toContain('보유의 절반만 매도하고 나머지는 계속 보유합니다')
      // 적어 둔 %가 ⟪파는 비율⟫ 인 것처럼 적지 않는다.
      expect(note).not.toContain(`${hold}% 를 매도`)
      expect(note).not.toContain(`${hold}%만 매도`)
    }
  })

  it('끄는 길을 ⟪그 칸 이름⟫ 으로 적는다 — 고객이 찾아갈 수 있어야 한다', () => {
    const note = envHalfSellRegisterNote({ holdQty: '50' }, 10) as string
    expect(note).toContain('환경설정 「목표선 › 보유수량」')
    expect(note).toContain('100% 로 두세요')
  })

  it('금지표현이 0건이다 — 대외 글자다', () => {
    const note = envHalfSellRegisterNote({ holdQty: '50' }, 10) as string
    for (const bad of ['자동매매', '수익보장', '수익 보장', '일임', '투자자문']) {
      expect(note).not.toContain(bad)
    }
  })

  it('어휘를 새로 만들지 않았다 — 전략 폼이 쓰는 말과 같은 토막이다', () => {
    const entry = src('lib/scheduledEntry.ts')
    expect(entry).toContain('(목표 도달 시 절반익절)')
    expect(entry).toContain('전량 청산')
  })
})

describe('배선 — 조건검색 간편등록이 [등록] 전에 그 줄을 세운다', () => {
  const REL = 'components/condition/RegisterConfirmModal.tsx'

  it('한 벌을 import 해서 ⟪싣는 값과 같은 목표선⟫ 으로 부른다', () => {
    const body = src(REL)
    expect(body).toContain("from '../../lib/envHalfSellNote'")
    expect(body).toContain('const halfSellNote = envHalfSellRegisterNote(env, takeProfit)')
    // 싣는 자리도 같은 `takeProfit` 이다 — 둘이 갈라지면 화면이 거짓이 된다.
    expect(body).toContain('half_sell_pct: envSentHalfSellPct(env, takeProfit)')
  })

  it('그 줄을 실제로 그린다 — 셈만 하고 안 그리면 0픽셀이다', () => {
    expect(src(REL)).toContain('{halfSellNote}')
  })

  it('「목표선 +N%」 를 적은 줄보다 ★아래★ 에 선다', () => {
    const body = src(REL)
    const summary = body.indexOf('목표선 +{takeProfit}%')
    const note = body.indexOf('{halfSellNote}</p>')
    expect(summary).toBeGreaterThan(-1)
    expect(note).toBeGreaterThan(summary)
  })

  it('등록을 막지 않는다 — 이 줄로 가로막는 자리가 0곳이다', () => {
    const body = src(REL)
    expect(body).not.toContain('if (halfSellNote)')
    expect(body).not.toContain('!halfSellNote')
    expect(body).not.toContain('disabled={!!halfSellNote')
  })
})
