/**
 * 폰 전략마켓 상세 — 「앞 구간 / 뒤 구간」 의 ★낙폭 한 문장★ (PC 사본과 같은 잣대).
 *
 * 원본은 `alpha-desktop/src/lib/backtestHoldoutMddNote.test.ts` 다. 문턱·문구가
 * 갈라지지 않는 것은 `scripts/check_qty_text_parity.py` 가 두 사본을 대조해 지킨다 —
 * 이 파일은 **폰에서도 같은 답이 나오는지**와 **폰 화면에 그 자리가 있는지**를 센다.
 *
 * ★왜 또 한 문장인가★ 승률 차이는 `compareNote` 가, 누적 부호가 갈리는 것은
 * `returnNote` 가 이미 한 문장으로 말한다. 그런데 **낙폭만 0곳**이었다 —
 * 전 회차(`1fa6cddf2`·`9edddce46`)가 두 칸에 숫자를 채우고 끝났기 때문이다.
 * 낙폭은 ⟪고객이 그 구간을 버틸 수 있었는가⟫ 를 재는 하나뿐인 칸이라,
 * 승률이 높고 누적이 플러스인 규칙일수록 그 뺄셈을 안 해 보면 좋은 전략으로 읽힌다.
 *
 * 이 시험이 못박는 것 ::
 *   ⑴ 문턱(`HOLDOUT_MDD_GAP_PP`)을 넘을 때만 말한다 — 아래는 침묵(숫자 두 칸이 이미 있다)
 *   ⑵ ★한쪽으로 밀지 않는다★ 깊어진 회·얕아진 회를 같은 잣대·같은 꼴로 말한다
 *   ⑶ ★모르면 말하지 않는다★ 곡선 없는 회·자른 자리가 다른 회·한쪽 표본이 작은 회는 null
 *   ⑷ 승률·누적 문장과 숫자 다섯 칸은 **한 글자도 안 바뀐다**
 *   ⑸ 그 문장을 그리는 자리가 PC·폰 두 화면에 **실제로 있다**(배선)
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  HOLDOUT_MDD_GAP_PP,
  backtestHoldout,
  holdoutOverPeriod,
  withCurveStats,
} from './backtestHoldout'

/** 양쪽 다 표본 하한(5건)을 넘는 fixture — 문턱 판정이 표본 가드에 먹히지 않게. */
const TRADES = [
  { entry_date: '2026-01-02', pnl_pct: 2 },
  { entry_date: '2026-01-03', pnl_pct: 1 },
  { entry_date: '2026-01-04', pnl_pct: 3 },
  { entry_date: '2026-01-05', pnl_pct: -1 },
  { entry_date: '2026-01-06', pnl_pct: 2 },
  { entry_date: '2026-01-08', pnl_pct: 1 },
  { entry_date: '2026-01-09', pnl_pct: -3 },
  { entry_date: '2026-01-09', pnl_pct: 2 },
  { entry_date: '2026-01-10', pnl_pct: -4 },
  { entry_date: '2026-01-10', pnl_pct: 1 },
]
const okState = () => holdoutOverPeriod('2026-01-01', '2026-01-11', TRADES)
const curve = (frontMdd: number | null, backMdd: number | null) => ({
  split_date: '2026-01-08',
  front: { mdd_pct: frontMdd, sharpe: 1.1 },
  back: { mdd_pct: backMdd, sharpe: -0.4 },
})

describe('낙폭 한 문장 — 언제 서고 언제 입을 다무는가', () => {
  it('fixture 전제 — 자른 자리와 양쪽 표본이 가드를 넘는다', () => {
    const s = okState()
    expect(s.kind).toBe('ok')
    expect(s.splitDate).toBe('2026-01-08')
    expect(s.front!.tradeCount).toBe(5)
    expect(s.back!.tradeCount).toBe(5)
  })

  it('★종전에는 이 문장이 0곳이었다★ 가르기만으로는 null 이다(낙폭을 못 쟀다)', () => {
    expect(okState().mddNote).toBeNull()
  })

  it('뒤 구간이 더 깊으면 그만큼을 %p 로 적는다', () => {
    const out = withCurveStats(okState(), curve(4.2, 21.5))
    expect(out.mddNote).toBe(
      '앞 구간 낙폭 -4.20% · 뒤 구간 낙폭 -21.50% — 뒤 구간에서 낙폭이 17.30%p 더 깊어집니다.',
    )
  })

  it('★한쪽으로 밀지 않는다★ 얕아진 회도 같은 꼴로 적는다', () => {
    const out = withCurveStats(okState(), curve(21.5, 4.2))
    expect(out.mddNote).toBe(
      '앞 구간 낙폭 -21.50% · 뒤 구간 낙폭 -4.20% — 뒤 구간에서 낙폭이 17.30%p 더 얕아집니다.',
    )
  })

  it(`문턱(${HOLDOUT_MDD_GAP_PP}%p) 아래면 아무 말도 안 한다 — 숫자 두 칸이 이미 있다`, () => {
    expect(withCurveStats(okState(), curve(4.2, 12)).mddNote).toBeNull()
    expect(withCurveStats(okState(), curve(12, 4.2)).mddNote).toBeNull()
    expect(withCurveStats(okState(), curve(8, 8)).mddNote).toBeNull()
  })

  it('문턱과 **같은** 차이는 말한다(경계는 포함이다)', () => {
    const out = withCurveStats(okState(), curve(4, 14))
    expect(out.mddNote).toContain('10.00%p 더 깊어집니다')
  })

  it('★모르면 말하지 않는다★ 한쪽이라도 낙폭이 null 이면 null', () => {
    expect(withCurveStats(okState(), curve(4.2, null)).mddNote).toBeNull()
    expect(withCurveStats(okState(), curve(null, 21.5)).mddNote).toBeNull()
  })

  it('곡선이 아예 안 온 회(구버전 백엔드)는 종전과 0글자 같다', () => {
    const s = okState()
    for (const c of [undefined, null, {}, { split_date: '2026-01-08' }]) {
      expect(withCurveStats(s, c as never).mddNote).toBeNull()
    }
  })

  it('★자른 자리가 다르면 두 칸을 비우니 이 문장도 안 선다★', () => {
    const out = withCurveStats(okState(), { ...curve(4.2, 21.5), split_date: '2026-01-05' })
    expect(out.front!.mddPct).toBeNull()
    expect(out.mddNote).toBeNull()
  })

  it('한쪽 표본이 작으면 차이를 단정하지 않는다 — 그 사실은 `note` 가 말한다', () => {
    const thin = holdoutOverPeriod('2026-01-01', '2026-01-11', [
      { entry_date: '2026-01-02', pnl_pct: 2 },
      { entry_date: '2026-01-03', pnl_pct: 1 },
      { entry_date: '2026-01-09', pnl_pct: -3 },
    ])
    const out = withCurveStats(thin, curve(4.2, 21.5))
    expect(out.front!.mddPct).toBe(4.2)
    expect(out.mddNote).toBeNull()
    expect(out.note).toContain('표본이 작습니다')
  })

  it('못 가른 회차에는 곡선이 와도 가른 척하지 않는다', () => {
    const bad = holdoutOverPeriod(null, null, TRADES)
    expect(withCurveStats(bad, curve(4.2, 21.5)).mddNote).toBeNull()
  })

  it('★승률·누적 문장과 숫자 다섯 칸은 한 글자도 안 바뀐다★', () => {
    const s = okState()
    const out = withCurveStats(s, curve(4.2, 21.5))
    expect(out.note).toBe(s.note)
    expect(out.returnNote).toBe(s.returnNote)
    expect(out.splitDate).toBe(s.splitDate)
    for (const k of ['label', 'tradeCount', 'winRatePct', 'avgReturnPct', 'cumReturnPct'] as const) {
      expect(out.front![k]).toBe(s.front![k])
      expect(out.back![k]).toBe(s.back![k])
    }
  })

  it('응답 한 벌로도 같은 문장이 나온다(`/simulate` 갈래)', () => {
    const out = backtestHoldout({
      status: 'ok',
      period: { start: '2026-01-01', end: '2026-01-11', bars: 11, interval: '1d' },
      trades: TRADES,
      holdout_curve: curve(4.2, 21.5),
    } as never);
    expect(out.mddNote).toContain('17.30%p 더 깊어집니다')
  })
})

/**
 * ★배선★ 순수 시험만으로는 **그리는 자리가 0곳**이어도 전부 초록이다 —
 * 전 회차가 두 칸에 숫자만 채우고 문장 자리를 안 만든 것이 바로 그 꼴이었다.
 */
describe('배선 — 그 문장을 그리는 자리가 폰 화면에 있다', () => {
  const screen = readFileSync(resolve(__dirname, '../../app/marketplace-detail.tsx'), 'utf-8');
  /** 주석을 뺀 본문 — 머리말이 칸 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
  const body = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('폰 전략마켓 상세가 `mddNote` 를 그린다 — PC 와 같은 고객이 다른 말을 듣지 않는다', () => {
    expect(body(screen)).toContain('{holdout.mddNote}');
  });

  it('승률·누적 줄과 **같은 style 한 벌**로 그린다(새 색·새 줄높이 0개)', () => {
    expect(body(screen)).toContain(
      '<Text style={[mStyles.holdoutNote, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.holdoutNote, fontScale) }]}>{holdout.mddNote}</Text>',
    );
  });
});
