// 「앞 구간 / 뒤 구간」 의 ★샤프 한 문장★ — PC 사본(`backtestHoldoutSharpeNote.test.ts`)과
// 같은 잣대·같은 문구다. 원본은 `alpha-desktop/src/lib/backtestHoldout.ts` — PC 가
// 2026-10-15 에 먼저 닫았고(`4858dba56`) 폰에는 그 자리가 0회였다(BACKLOG ㊀″).
//
// ★왜 또 한 문장인가★ 승률은 `compareNote` · 누적 부호는 `returnNote` · 낙폭 차이는
// `mddNote` 가 두 칸의 뺄셈을 화면이 대신 해 준다. 그런데 **샤프만 0곳**이었다 —
// 상자에는 「샤프 0.81」·「샤프 -0.44」 가 나란히 서 있을 뿐이어서, 고객이 직접 빼
// 보지 않으면 ⟪앞 구간에서만 위험 대비 수익이 플러스였던 규칙⟫ 이 좋은 전략으로 읽혔다.
//
// ★크기 문턱을 ⟪지어내지 않았다⟫ — 부호만 본다(§178)★ 샤프는 무차원수라 `10%p`
// 같은 수를 옮겨 쓸 수도 없다 ⇒ **부호가 뒤집힌 회만** 말한다.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  HOLDOUT_MIN_TRADES,
  holdoutOverPeriod,
  withCurveStats,
} from './backtestHoldout';

/** 양쪽 다 표본 하한(5건)을 넘는 fixture — 부호 판정이 표본 가드에 먹히지 않게. */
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
];
const okState = () => holdoutOverPeriod('2026-01-01', '2026-01-11', TRADES);
const curve = (frontSharpe: number | null, backSharpe: number | null) => ({
  split_date: '2026-01-08',
  front: { mdd_pct: 5, sharpe: frontSharpe },
  back: { mdd_pct: 5, sharpe: backSharpe },
});
const noteOf = (f: number | null, b: number | null) =>
  withCurveStats(okState(), curve(f, b)).sharpeNote;

describe('sharpeNote — ⑴ 부호가 뒤집힐 때만 말한다', () => {
  it('앞 플러스 · 뒤 0 이하면 말한다', () => {
    const note = noteOf(0.81, -0.44);
    expect(note).toBe(
      '앞 구간 샤프 0.81 · 뒤 구간 샤프 -0.44 — 이 규칙은 뒤 구간에서는 위험 대비 수익이 0 을 넘지 못했습니다.',
    );
  });

  it('앞 0 이하 · 뒤 플러스면 ★같은 꼴로★ 말한다 (⑶ 한쪽으로 밀지 않는다)', () => {
    expect(noteOf(-0.44, 0.81)).toBe(
      '앞 구간 샤프 -0.44 · 뒤 구간 샤프 0.81 — 이 규칙은 뒤 구간에서만 위험 대비 수익이 0 을 넘었습니다.',
    );
  });

  it('둘 다 플러스면 침묵한다 — 숫자 두 칸이 이미 화면에 있다', () => {
    expect(noteOf(1.2, 0.03)).toBeNull();
  });

  it('둘 다 0 이하면 침묵한다', () => {
    expect(noteOf(-0.1, -2.5)).toBeNull();
    expect(noteOf(0, -2.5)).toBeNull();
    expect(noteOf(0, 0)).toBeNull();
  });

  it('★0 은 ⟪플러스가 아니다⟫★ 경계가 `> 0` 이다', () => {
    expect(noteOf(0, 0.5)).toContain('뒤 구간에서만');
    expect(noteOf(0.5, 0)).toContain('넘지 못했습니다');
  });
});

describe('sharpeNote — ⑵ ★크기 문턱이 0개다★', () => {
  it('부호가 뒤집히면 ⟪아주 작은 차이⟫ 여도 말한다', () => {
    expect(noteOf(0.01, -0.01)).not.toBeNull();
  });

  it('부호가 같으면 ⟪아주 큰 차이⟫ 여도 말하지 않는다', () => {
    expect(noteOf(9.99, 0.01)).toBeNull();
    expect(noteOf(-0.01, -9.99)).toBeNull();
  });

  it('소스에 ⟪샤프용 크기 문턱 상수⟫ 가 0개다 — 몰래 생기면 빨강', () => {
    const src = readFileSync(resolve(__dirname, 'backtestHoldout.ts'), 'utf8');
    expect(src).not.toMatch(/HOLDOUT_SHARPE_GAP/);
  });
});

describe('sharpeNote — ⑷ 모르면 말하지 않는다', () => {
  it('한쪽 샤프가 null 이면 null', () => {
    expect(noteOf(null, -0.44)).toBeNull();
    expect(noteOf(0.81, null)).toBeNull();
    expect(noteOf(null, null)).toBeNull();
  });

  it('곡선을 아예 못 받은 회는 null (구버전 백엔드)', () => {
    expect(withCurveStats(okState(), null).sharpeNote).toBeNull();
    expect(withCurveStats(okState(), undefined).sharpeNote).toBeNull();
  });

  it('★자른 자리가 다르면★ 두 칸을 안 채우므로 null', () => {
    const wrong = { ...curve(0.81, -0.44), split_date: '2026-01-05' };
    expect(withCurveStats(okState(), wrong).sharpeNote).toBeNull();
  });

  it('한쪽 표본이 하한 미만이면 null — 표본이 작다는 사실은 승률 문장이 말한다', () => {
    const thin = [
      { entry_date: '2026-01-02', pnl_pct: 2 },
      { entry_date: '2026-01-03', pnl_pct: 1 },
      { entry_date: '2026-01-10', pnl_pct: -4 },
    ];
    const st = holdoutOverPeriod('2026-01-01', '2026-01-11', thin);
    expect(Math.min(st.front!.tradeCount, st.back!.tradeCount)).toBeLessThan(HOLDOUT_MIN_TRADES);
    expect(withCurveStats(st, curve(0.81, -0.44)).sharpeNote).toBeNull();
  });

  it('못 가른 회(unmeasurable)에는 칸이 null 로 있다', () => {
    const bad = holdoutOverPeriod('2026-01-01', '2026-01-11', [
      { entry_date: null, pnl_pct: 1 },
    ]);
    expect(bad.kind).toBe('unmeasurable');
    expect(bad.sharpeNote).toBeNull();
  });

  it('거래 목록만으로는 못 잰다 — `holdoutOverPeriod` 는 늘 null', () => {
    expect(okState().sharpeNote).toBeNull();
  });
});

describe('sharpeNote — ⑸⑹ 상자와 같은 자릿수 · 이웃 문장은 안 바뀐다', () => {
  it('자릿수가 `toFixed(2)` 다 — 상자의 「샤프 {toFixed(2)}」 와 같다', () => {
    expect(noteOf(1, -1)).toContain('샤프 1.00');
    expect(noteOf(1, -1)).toContain('샤프 -1.00');
    expect(noteOf(0.816, -0.444)).toContain('샤프 0.82');
  });

  it('승률·누적·낙폭 문장과 숫자 칸이 ★샤프 칸을 켜도 그대로★ 다', () => {
    const before = okState();
    const after = withCurveStats(before, curve(0.81, -0.44));
    expect(after.note).toBe(before.note);
    expect(after.returnNote).toBe(before.returnNote);
    expect(after.splitDate).toBe(before.splitDate);
    expect(after.front!.winRatePct).toBe(before.front!.winRatePct);
    expect(after.front!.cumReturnPct).toBe(before.front!.cumReturnPct);
    expect(after.back!.winRatePct).toBe(before.back!.winRatePct);
    expect(after.back!.cumReturnPct).toBe(before.back!.cumReturnPct);
    // 낙폭 문장은 ⟪같은 낙폭 두 칸⟫ 이라 문턱 아래 — 종전처럼 침묵한다.
    expect(after.mddNote).toBeNull();
  });

  it('낙폭 문장과 샤프 문장이 ★서로 독립★ 이다', () => {
    const mddOnly = withCurveStats(okState(), {
      split_date: '2026-01-08',
      front: { mdd_pct: 3, sharpe: 1.2 },
      back: { mdd_pct: 40, sharpe: 0.3 },
    });
    expect(mddOnly.mddNote).not.toBeNull();
    expect(mddOnly.sharpeNote).toBeNull();
    const sharpeOnly = withCurveStats(okState(), curve(0.81, -0.44));
    expect(sharpeOnly.mddNote).toBeNull();
    expect(sharpeOnly.sharpeNote).not.toBeNull();
  });
});

describe('sharpeNote — ⑺ 배선 · ⑻ 컴플라이언스', () => {
  it('폰 전략마켓 상세가 그 칸을 ★실제로 그린다★', () => {
    const src = readFileSync(
      resolve(__dirname, '../../app/marketplace-detail.tsx'),
      'utf8',
    );
    expect(src).toContain('holdout.sharpeNote');
  });

  it('낙폭 문장과 ★같은 style★ 로 선다 — 한 상자 안에서 갈라지지 않게', () => {
    // `readSourceForWiring.ts` 머리주석과 같은 이유 — core.autocrlf=true 체크아웃의
    // CRLF 가 리터럴 \n 매칭을 배선과 무관하게 깨는 것을 막는다.
    const src = readFileSync(
      resolve(__dirname, '../../app/marketplace-detail.tsx'),
      'utf8',
    ).replace(/\r\n/g, '\n');
    const mddLine = '{holdout.mddNote ? (\n                      <Text style={[mStyles.holdoutNote, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.holdoutNote, fontScale) }]}>{holdout.mddNote}</Text>\n                    ) : null}';
    const sharpeLine = '{holdout.sharpeNote ? (\n                      <Text style={[mStyles.holdoutNote, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.holdoutNote, fontScale) }]}>{holdout.sharpeNote}</Text>\n                    ) : null}';
    expect(src).toContain(mddLine);
    expect(src).toContain(sharpeLine);
  });

  it('★권하지 않는다★ 비중·매매·수익보장 어휘가 0건이다', () => {
    for (const n of [noteOf(0.81, -0.44), noteOf(-0.44, 0.81)]) {
      expect(n).not.toBeNull();
      for (const banned of ['자동매매', '수익보장', '추천', '매수하', '매도하', '비중', '권']) {
        expect(n!).not.toContain(banned);
      }
    }
  });
});
