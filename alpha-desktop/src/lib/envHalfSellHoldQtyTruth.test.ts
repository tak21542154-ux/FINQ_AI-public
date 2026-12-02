import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { envHalfSellRegisterNote, envHalfSellBatchNote } from './envHalfSellNote'
import { HALF_SELL_ENGINE_PCT } from './envHoldQtyFractionNote'

/* 조각 `ᵈʳᵛ-ʰˢᶠʳᵃᶜ` ㉠′ (2026-10-13) — ㉠ 이 세운 ⟪적어 둔 비율이 지켜지지 않는다⟫ 는
   사실을 ★간편등록 세 창★ 에도 적는다.

   ★왜 결함이었나 — 소스로 셌다(추측 0건)★
   ㉠(`103f935d7`)이 만든 `envHoldQtyFractionNotes` 는 ⟪환경설정 모달⟫ 과 ⟪전략 폼⟫
   ★둘만★ 부른다(`EnvSettingsModal.tsx:236`·`StrategyForm.tsx:786`) — 그 둘은 보유수량
   셀렉트가 ★화면에 서 있는★ 자리다. 셀렉트가 ★0개★ 인 간편등록 세 창
   (`RegisterConfirmModal`·`AIRecommendations`·`ImageProposeModal`)은 `envHalfSellNote`
   한 벌로 「보유수량 25%(목표 도달 시 절반익절) — … 보유의 절반만 매도 …」 를 적어
   ⟪적어 둔 25%⟫ 를 되읊으면서 ★그 25% 가 지켜지지 않는다는 말은 0글자★ 였다.
   엔진은 `_execute_half_sell`(`scheduled_strategy_engine.py:3239`) 의 `int(total / 2)` 라
   ★언제나 절반★ 이다.

   이 파일이 세는 것 :: ⑴ 25%·75% 에 그 사실이 서는가 ⑵ 50%(엔진이 하는 그대로)에는
   ★어제와 한 글자도 같은가★ ⑶ 수를 다시 적지 않고 `HALF_SELL_ENGINE_PCT` 한 벌에서
   받는가 ⑷ 세 창이 그 한 벌을 부르고 ★평문★ 으로 그리는가(`**` 를 고객이 읽지 않는가). */

/** 소스를 읽어 배선을 센다 — 워킹트리 줄끝(CRLF)과 무관해야 한다(`core.autocrlf=true`). */
const src = (rel: string) =>
  readFileSync(resolve(__dirname, '..', rel), 'utf8').replace(/\r\n/g, '\n')

/** 엔진이 적어 둔 대로 파는 ⟪단 하나의 값⟫ — 50% 다. 수를 여기 다시 적지 않는다. */
const HONORED = 100 - HALF_SELL_ENGINE_PCT

describe('간편등록 한 줄 — 적어 둔 비율이 지켜지지 않는 회에 그 사실을 적는다', () => {
  it('25%·75% 는 ⟪지켜지지 않는다⟫ 를 그 자리에서 읽는다 (종전 0글자)', () => {
    for (const hold of ['25', '75']) {
      const note = envHalfSellRegisterNote({ holdQty: hold }, 10) as string
      expect(note).not.toBeNull()
      expect(note).toContain(`적어 둔 ${hold}% 는 지켜지지 않습니다`)
      expect(note).toContain('100% 미만의 어떤 값을 골라도 보유의 절반이 나갑니다')
      // 적어 둔 대로 하는 길을 ⟪그 칸 이름⟫ 으로 적는다.
      expect(note).toContain(`환경설정 「목표선 › 보유수량」 을 ${HONORED}%`)
      // 끄는 길(전량 청산)은 그대로 남는다.
      expect(note).toContain('목표선에서 전량 청산하려면 100% 로 두세요')
    }
  })

  it('배치 창도 같은 사실을 적는다 — 같은 한 벌의 꼬리다', () => {
    for (const hold of ['25', '75']) {
      const note = envHalfSellBatchNote({ holdQty: hold }, [5, 5, 5]) as string
      expect(note).not.toBeNull()
      expect(note).toContain(`적어 둔 ${hold}% 는 지켜지지 않습니다`)
      expect(note).toContain(`환경설정 「목표선 › 보유수량」 을 ${HONORED}%`)
    }
  })

  it(`★${HONORED}% 의 문장은 어제와 한 글자도 같다★ — 사본으로 못박는다(§178)`, () => {
    expect(envHalfSellRegisterNote({ holdQty: String(HONORED) }, 7.5)).toBe(
      '보유수량 50%(목표 도달 시 절반익절) — 목표선 +7.5% 도달 시 '
      + '보유의 절반만 매도하고 나머지는 계속 보유합니다. '
      + '목표선에서 전량 청산하려면 환경설정 「목표선 › 보유수량」 을 100% 로 두세요.',
    )
    expect(envHalfSellBatchNote({ holdQty: String(HONORED) }, [5, 5, 5])).toBe(
      '보유수량 50%(목표 도달 시 절반익절) — 이 배치 3개 종목 전부가 위 목록에 적힌 '
      + '각 종목의 목표선에 닿으면 보유의 절반만 매도하고 나머지는 계속 보유합니다. '
      + '목표선에서 전량 청산하려면 환경설정 「목표선 › 보유수량」 을 100% 로 두세요.',
    )
  })

  it(`${HONORED}% 에는 ⟪지켜지지 않는다⟫ 를 적지 않는다 — 그 회엔 거짓이다`, () => {
    const one = envHalfSellRegisterNote({ holdQty: String(HONORED) }, 10) as string
    const many = envHalfSellBatchNote({ holdQty: String(HONORED) }, [5]) as string
    for (const note of [one, many]) {
      expect(note).not.toContain('지켜지지 않습니다')
      expect(note).not.toContain('어떤 값을 골라도')
    }
  })

  it('실리지 않는 회는 0픽셀 그대로다 — 이 꼬리가 줄을 새로 세우지 않는다', () => {
    for (const v of ['100', '', 'abc', '0', null, undefined]) {
      expect(envHalfSellRegisterNote({ holdQty: v as string }, 10)).toBeNull()
      expect(envHalfSellBatchNote({ holdQty: v as string }, [5])).toBeNull()
    }
    expect(envHalfSellRegisterNote({ holdQty: '25', holdLineMode: '자동보유선' }, 10)).toBeNull()
    expect(envHalfSellBatchNote({ holdQty: '25', holdLineMode: '자동보유선' }, [5])).toBeNull()
  })

  it('수를 다시 적지 않았다 — 한 벌에서 받는다', () => {
    const body = src('lib/envHalfSellNote.ts')
    expect(body).toContain("import { HALF_SELL_ENGINE_PCT } from './envHoldQtyFractionNote'")
    expect(body).toContain('100 - HALF_SELL_ENGINE_PCT')
    // 50 을 글자로 박아 두면 백엔드 `total / 2` 가 바뀌는 날 조용히 거짓이 된다.
    expect(body).not.toContain('을 50%')
  })

  it('★이 줄은 평문으로 그려진다 — `**` 를 고객이 읽으면 안 된다★', () => {
    /* 환경설정·전략 폼의 상자는 `splitBoldParts` 로 굵게 그리지만 간편등록 세 창의
       이 줄은 평문 `<p>`·`<div>` 다. 한 벌의 문장에 `**` 가 있으면 그대로 보인다. */
    const one = envHalfSellRegisterNote({ holdQty: '25' }, 10) as string
    const many = envHalfSellBatchNote({ holdQty: '25' }, [5]) as string
    for (const note of [one, many]) expect(note).not.toContain('**')
    expect(src('components/condition/RegisterConfirmModal.tsx')).not.toContain(
      'splitBoldParts(halfSellNote)',
    )
  })

  it('금지표현이 0건이다 — 대외 글자다', () => {
    const notes = [
      envHalfSellRegisterNote({ holdQty: '25' }, 10) as string,
      envHalfSellRegisterNote({ holdQty: '75' }, 10) as string,
      envHalfSellBatchNote({ holdQty: '25' }, [5, 9]) as string,
    ]
    for (const note of notes) {
      for (const bad of ['자동매매', '수익보장', '수익 보장', '일임', '투자자문']) {
        expect(note).not.toContain(bad)
      }
    }
  })

  it('세 창이 전부 그 한 벌을 부른다 — 한 창만 고치면 나머지가 거짓으로 남는다', () => {
    expect(src('components/condition/RegisterConfirmModal.tsx'))
      .toContain('envHalfSellRegisterNote(env, takeProfit)')
    expect(src('components/trading/AIRecommendations.tsx'))
      .toContain('envHalfSellRegisterNote(env, exitPlan.takeProfitPct)')
    expect(src('components/modals/ImageProposeModal.tsx'))
      .toContain('envHalfSellBatchNote(')
  })

  it('막지 않는다 — 25%·75% 도 그대로 등록된다', () => {
    /* 서버가 거절하는 값이 아니다(`half_sell_pct` 는 목표선 값이 실린다) — 말만 한다. */
    for (const rel of [
      'components/condition/RegisterConfirmModal.tsx',
      'components/trading/AIRecommendations.tsx',
    ]) {
      const body = src(rel)
      expect(body).not.toContain('if (halfSellNote)')
      expect(body).not.toContain('disabled={!!halfSellNote')
    }
  })
})
