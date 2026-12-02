import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { PAPER_PERFORMANCE_METRIC_LINE_HEIGHTS } from './paperPerformanceMetricLineHeight';
import { PAPER_PERFORMANCE_LEAD_LINE_HEIGHTS } from './paperPerformanceLeadLineHeight';
import { PAPER_PERFORMANCE_INFO_LINE_HEIGHTS } from './paperPerformanceInfoLineHeight';
import { PAPER_PERFORMANCE_DISCLAIMER_LINE_HEIGHTS } from './paperPerformanceDisclaimerLineHeight';
import { PAPER_PERFORMANCE_WARN_LINE_HEIGHTS } from './paperPerformanceWarnLineHeight';

/**
 * ★큰글씨 고객이 「최대낙폭 -12.3%」 아래의 ★단서★ 를 붙은 일곱 줄로 받는다★
 *
 * 지표 칸은 큰 숫자 아래 **그 숫자를 어떻게 읽어야 하는가**를 한 줄 적는다.
 * 「최대낙폭」 칸의 그 줄은 **MDD 가 실제보다 작게 나온다**(실전보다 좋아 보이는 방향)
 * 는 사실을 밝히는 자리이고, 이 화면에서 그것을 말하는 곳은 **여기 하나뿐**이다.
 * 칸이 화면을 반만 쓰므로(147px) 그 줄은 기본 배율에서도 넉넉히 여러 줄이고, 145% 에서는
 * 비가 **1.034** — 줄상자와 사실상 같아진다. 붙어서 안 읽히면 고객은 위의 숫자를 그대로
 * 믿는다. 읽기 불편이 아니라 §178 문제다.
 *
 * 이 파일이 재는 것은 일곱이다 ::
 *   ⓐ 글귀를 **베끼지 않고** ★백엔드 소스★ 에서 받아 확인한다 — 화면에 없다(§178).
 *   ⓑ `Metric(...)` 을 부르는 자리를 **전부** 세고, `sub` 갈래를 하나만 재지 않았다.
 *   ⓒ 폭이 «반쪽 칸» 이라는 것 — 그리고 `hairlineWidth` 때문에 **단정할 수 없다**는 것.
 *   ⓓ 아홉 칸 중 마지막 하나는 전폭이라 **결함이 0건**이라는 것.
 *   ⓔ 그 줄이 **실제로 여러 줄이 되는가** — 갈래·배율마다 따로.
 *   ⓕ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다).
 *   ⓖ **화면이 그 계산을 부르는가** — 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_115 = 1.15;
const SCALE_130 = 1.3;
const SCALE_145 = 1.45;

const SCREEN = 'app/paper-performance.tsx';
const BACKEND = '../alpha-backend/app/engine/paper_account.py';
const STYLE = 'metricSub';
/** ★그 이름을 쓰는 자리는 **하나**다★(`Metric` 안) 늘어나면 이 수가 먼저 깨져야 한다. */
const STYLE_USES = 1;
/** `FontSize.xxs` = **10**(`constants/colors.ts`). */
const FONT_SIZE = 10;

/**
 * ★폭 — 칸이 화면을 «반만» 쓴다. 이 화면 이웃 넷(전폭)을 베끼면 두 배 틀린다★
 * 360 − ScrollView `contentContainerStyle.padding: Spacing.lg`(12)×2 = **336**
 *   → `grid` 는 padding 0 · `gap: Spacing.sm`(6) → 한 줄에 둘이 선다.
 *   → `metric` `width: '48%'`(161.28) + `flexGrow: 1` → (336 − 161.28×2 − 6)/2 = 3.72 씩
 *     나눠 받아 **165.0px**.
 *   → − `padding: Spacing.md`(8)×2 = **149.0** − `borderWidth: StyleSheet.hairlineWidth` ×2.
 */
const GRID_PX = 336;
const METRIC_BOX_PX = 165;
/** 테두리를 빼기 전 */
const METRIC_INNER_PX = 149;
/**
 * ★★`hairlineWidth` 는 상수가 아니다 — 그래서 «폭 = N» 이라 적지 않는다(§178)★★
 * 안드로이드 밀도에 따라 1(밀도 1) · 0.5(2) · 0.364(2.75) · 0.333(3) 이다.
 * 줄 수는 **가장 좁은 147px** 로 쟀다 — 좁은 쪽이 줄이 더 생기는 쪽이다.
 */
const AVAIL_PX = 147;
const AVAIL_PX_WIDEST = METRIC_INNER_PX - 2 * (1 / 3);
/** 같은 화면 이웃 넷은 전폭이다 — 이 줄은 그 절반 자릿수다. */
const LEAD_AVAIL_PX = 336;
const DISCLAIMER_AVAIL_PX = 328;
const INFO_AVAIL_PX = 318;
const WARN_AVAIL_PX = 310;

/** 지표 칸 수 — 아홉이라 마지막 줄에 하나만 남고 `flexGrow` 가 전폭으로 늘린다. */
const METRIC_COUNT = 9;

/** 백엔드 총자산 기록 상한 — 이 수를 넘긴 회에만 글귀에 꼬리가 붙는다. */
const MAX_EQUITY_POINTS = 1000;

/**
 * ★고객이 실제로 보는 갈래 — 서버 원문(`paper_account.py` `notice_mdd`)★
 * 화면에는 없다. f-string 이 쪼개 놨으므로 토막으로 다시 확인한다.
 */
const MDD_SERVER_TEXT =
  '최대낙폭은 화면을 연 시점의 총자산으로만 계산합니다 — 그 사이 더 깊은 하락이 있었어도 잡히지 않습니다.';
const MDD_TRUNCATED_TAIL = ' 오래된 구간은 기록 상한을 넘어 빠져 있습니다.';
const MDD_SERVER_TRUNCATED = `${MDD_SERVER_TEXT}${MDD_TRUNCATED_TAIL}`;
const MDD_SERVER_HEAD = '최대낙폭은 화면을 연 시점의 총자산으로만 계산합니다 — ';
const MDD_SERVER_TAIL = '그 사이 더 깊은 하락이 있었어도 잡히지 않습니다.';
/** 화면이 `max_drawdown_pct === null` 인 회에 쓰는 **자기** 글귀(`mddView`). */
const MDD_NULL_TEXT = '평가가 온전한 시점이 없어 계산할 수 없습니다';
/** `notice_mdd` 칸을 안 주는 옛/다른 서버를 위한 대체 글귀. */
const MDD_FALLBACK_TEXT = '화면을 연 시점 기준 · 그 사이 더 깊은 하락은 미반영';

/**
 * `.ai-team/measure-wrap-lines.py 147 10 …` 실측(글자폭 · 줄 수 [word, char]).
 * ★갈래를 하나만 재지 않았다★ 「최대낙폭」 넷 + 다른 칸 다섯을 같이 쟀다.
 */
const MEASURED = {
  mddTruncated: {
    text: MDD_SERVER_TRUNCATED,
    px: { at100: 613, at115: 762, at130: 824, at145: 887 },
    lines: { at100: [5, 5], at115: [6, 6], at130: [7, 6], at145: [7, 7] },
  },
  mddServer: {
    text: MDD_SERVER_TEXT,
    px: { at100: 426, at115: 529, at130: 572, at145: 616 },
    lines: { at100: [4, 3], at115: [4, 4], at130: [5, 5], at145: [5, 5] },
  },
  mddNull: {
    text: MDD_NULL_TEXT,
    px: { at100: 183, at115: 227, at130: 246, at145: 265 },
    lines: { at100: [2, 2], at115: [2, 2], at130: [2, 2], at145: [2, 2] },
  },
  mddFallback: {
    text: MDD_FALLBACK_TEXT,
    px: { at100: 205, at115: 256, at130: 277, at145: 297 },
    lines: { at100: [2, 2], at115: [2, 2], at130: [2, 2], at145: [3, 3] },
  },
  winRateNull: {
    text: '청산 거래가 없어 승률을 계산할 수 없습니다',
    px: { at100: 174, at115: 216, at130: 234, at145: 252 },
    lines: { at100: [2, 2], at115: [2, 2], at130: [2, 2], at145: [2, 2] },
  },
  winRateUnreliable: {
    text: '참고 33.3% · 청산 3건 (표본 부족)',
    px: { at100: 135, at115: 168, at130: 183, at145: 193 },
    lines: { at100: [1, 1], at115: [2, 2], at130: [2, 2], at145: [2, 2] },
  },
  profitFactorNull: {
    text: '손실 거래가 없어 손익비를 계산할 수 없습니다',
    px: { at100: 183, at115: 227, at130: 246, at145: 265 },
    lines: { at100: [2, 2], at115: [2, 2], at130: [2, 2], at145: [3, 2] },
  },
  trendNull: {
    text: '표본이 부족해 추세를 말할 수 없습니다',
    px: { at100: 154, at115: 191, at130: 207, at145: 223 },
    lines: { at100: [2, 2], at115: [2, 2], at130: [2, 2], at145: [2, 2] },
  },
  returnRateNull: {
    text: '시드 정보가 없어 계산할 수 없습니다',
    px: { at100: 145, at115: 180, at130: 195, at145: 210 },
    lines: { at100: [1, 1], at115: [2, 2], at130: [2, 2], at145: [2, 2] },
  },
} as const;

/**
 * ★한 줄뿐인 갈래 — 여기는 고칠 결함이 0건이다(부풀리지 않는다 §178)★
 * 가장 좁은 147px 에서도 네 배율 다 한 줄이었다.
 */
const ONE_LINE_SUBS = [
  '12승 / 34패',
  '총이익 ÷ 총손실',
  '참고값 · 표본 부족',
  '시드 대비 · 청산 기준',
  '아직 거래가 없습니다',
  '첫 거래부터',
  '최근 절반 · 전체 33.3%',
  '청산된 매도 기준',
  '1234건 평균',
  '이익 청산 없음',
  '손실 청산 없음',
] as const;

const SCALE_KEYS = ['at100', 'at115', 'at130', 'at145'] as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/** `name: { … }` 블록을 중괄호를 세어 잘라 온다. */
function styleBlock(code: string, name: string): string {
  const at = code.indexOf(`${name}: {`);
  if (at < 0) throw new Error(`${SCREEN} 의 ${name} 스타일 블록을 못 찾았다`);
  let i = code.indexOf('{', at);
  let depth = 0;
  for (; i < code.length; i += 1) {
    if (code[i] === '{') depth += 1;
    else if (code[i] === '}') {
      depth -= 1;
      if (depth === 0) return code.slice(at, i + 1);
    }
  }
  throw new Error(`${SCREEN} 의 ${name} 블록이 닫히는 곳을 못 찾았다`);
}

describe('가장 긴 글귀가 화면에 없다 — 백엔드에서 받아 잰다(§178)', () => {
  it('화면은 서버 칸을 그리고, 못 받은 회의 대체 글귀만 들고 있다', () => {
    const code = src(SCREEN);
    expect(code).toContain('sub: p.notice_mdd');
    expect(code).toContain(MDD_FALLBACK_TEXT);
    // 서버 원문은 화면에 **없다** — 화면에서 재면 틀린다.
    expect(code).not.toContain(MDD_SERVER_TAIL);
    expect(code).not.toContain(MDD_TRUNCATED_TAIL.trim());
  });

  it('서버 원문 두 갈래를 백엔드 소스에서 확인했다 — 지어낸 문장이 아니다', () => {
    const py = src(BACKEND);
    expect(py).toContain(MDD_SERVER_HEAD.trimEnd());
    expect(py).toContain(MDD_SERVER_TAIL);
    expect(py).toContain(MDD_TRUNCATED_TAIL.trimStart());
    expect(py).toContain(`MAX_EQUITY_POINTS = ${MAX_EQUITY_POINTS}`);
    // 꼬리는 기록 상한을 넘긴 회에만 붙는다.
    expect(py).toContain('if len(self.equity_curve) >= MAX_EQUITY_POINTS else ""');
  });

  it('꼬리가 붙은 갈래가 더 길다 — 두 갈래를 각각 쟀다', () => {
    expect(MDD_SERVER_TEXT.length).toBe(59);
    expect(MDD_SERVER_TRUNCATED.length).toBe(86);
    expect(MDD_SERVER_TRUNCATED.startsWith(MDD_SERVER_TEXT)).toBe(true);
  });

  it('★서버의 짧은 갈래는 이 줄에 영영 서지 않는다 — 안 재고 잰 척하지 않는다(§178)★', () => {
    const py = src(BACKEND);
    // 같은 `clean` 이 둘을 가른다 :: 짧은 갈래인 회는 `max_drawdown_pct` 가 None 이다.
    expect(py).toContain('"max_drawdown_pct": round(mdd, 2) if clean else None');
    expect(py).toContain('총자산 기록이 없어 최대낙폭을 계산하지 못했습니다.');
    // 그 회에 화면은 **자기** 글귀를 쓴다 — 서버 문구를 안 그린다.
    const code = src(SCREEN);
    expect(code).toContain('p.max_drawdown_pct === null');
    expect(code).toContain(MDD_NULL_TEXT);
    expect(code).not.toContain('총자산 기록이 없어');
  });

  it('★이 줄이 이 화면에서 MDD 한계를 말하는 유일한 자리다★', () => {
    const code = src(SCREEN);
    // 「최대낙폭」 칸의 라벨에는 그 사실이 0글자다.
    expect(code).toContain('label="최대낙폭"');
    expect('최대낙폭').not.toContain('하락');
    // 화면이 `notice_mdd` 를 그리는 자리는 하나다.
    expect(code.split('p.notice_mdd').length - 1).toBe(1);
  });
});

describe('`sub` 갈래를 하나만 재지 않았다 — 부르는 자리를 전부 셌다', () => {
  it('지표 칸은 아홉이다 — 늘어나면 이 수가 먼저 깨져야 한다', () => {
    expect(src(SCREEN).split('<Metric').length - 1).toBe(METRIC_COUNT);
  });

  it('아홉 칸이 다 `sub` 를 넘긴다 — 글귀 없는 칸은 없다', () => {
    const code = src(SCREEN);
    const gridAt = code.indexOf('<View style={styles.grid}>');
    expect(gridAt).toBeGreaterThan(0);
    const block = code.slice(gridAt, code.indexOf('<View style={styles.card}>', gridAt));
    expect((block.match(/\bsub=/g) || []).length).toBe(METRIC_COUNT);
  });

  it('잰 갈래의 글귀가 화면·백엔드 소스에 실제로 있다 — 지어낸 문장이 0건이다', () => {
    const code = src(SCREEN);
    const py = src(BACKEND);
    for (const [k, m] of Object.entries(MEASURED)) {
      if (k === 'mddServer' || k === 'mddTruncated') continue;
      // 배율·건수가 박힌 갈래는 템플릿이라 글자 그대로는 없다 — 그 사실을 여기 적는다.
      if (k === 'winRateUnreliable') {
        expect(code, k).toContain('참고 ${p.win_rate.toFixed(1)}% · 청산 ${p.closed_trades}건 (표본 부족)');
        continue;
      }
      expect(code, k).toContain(m.text);
    }
    expect(py).toContain(MDD_SERVER_TAIL);
  });

  it('한 줄뿐인 갈래도 소스에 있다 — 거기는 결함이 0건이라 적었다', () => {
    const code = src(SCREEN);
    for (const s of ['총이익 ÷ 총손실', '참고값 · 표본 부족', '시드 대비 · 청산 기준',
      '아직 거래가 없습니다', '첫 거래부터', '청산된 매도 기준', '이익 청산 없음',
      '손실 청산 없음']) {
      expect(code, s).toContain(s);
      expect(ONE_LINE_SUBS, s).toContain(s);
    }
  });
});

describe('폭 — 칸이 화면을 반만 쓴다. 단정할 수 없는 부분은 단정하지 않는다', () => {
  it('★반쪽 칸 계산을 소스로 못 박는다★', () => {
    const code = src(SCREEN);
    expect(code).toContain('contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 48 }}');
    const grid = styleBlock(code, 'grid');
    expect(grid).toContain("flexDirection: 'row'");
    expect(grid).toContain("flexWrap: 'wrap'");
    expect(grid).toContain('gap: Spacing.sm');
    expect(grid).not.toContain('padding');
    const metric = styleBlock(code, 'metric');
    expect(metric).toContain("width: '48%'");
    expect(metric).toContain('flexGrow: 1');
    expect(metric).toContain('padding: Spacing.md');
    const tokens = src('constants/colors.ts');
    expect(tokens).toContain('lg:  12,');
    expect(tokens).toContain('sm:  6,');
    expect(tokens).toContain('md:  8,');
    // 336 → 48% 둘 + gap 6 → 남은 7.44 를 flexGrow 가 나눠 165.0
    expect(GRID_PX).toBe(360 - 12 * 2);
    const basis = GRID_PX * 0.48;
    expect(METRIC_BOX_PX).toBeCloseTo(basis + (GRID_PX - basis * 2 - 6) / 2, 5);
    expect(METRIC_INNER_PX).toBe(METRIC_BOX_PX - 8 * 2);
    // 셋은 한 줄에 못 선다 — 그래서 둘씩이다.
    expect(basis * 3 + 6 * 2).toBeGreaterThan(GRID_PX);
  });

  it('★★`hairlineWidth` 는 상수가 아니다 — 폭을 한 수로 단정하지 않았다(§178)★★', () => {
    expect(styleBlock(src(SCREEN), 'metric')).toContain('borderWidth: StyleSheet.hairlineWidth');
    // 재는 데 쓴 147 은 **가장 좁은** 경우(밀도 1 → hairlineWidth 1)다.
    expect(AVAIL_PX).toBe(METRIC_INNER_PX - 1 * 2);
    expect(AVAIL_PX_WIDEST).toBeCloseTo(148.333, 3);
    expect(AVAIL_PX).toBeLessThan(AVAIL_PX_WIDEST);
    // 밀도가 어떻든 1.4px 안에서만 흔들린다 — 줄 수를 뒤집을 폭이 아니다.
    expect(AVAIL_PX_WIDEST - AVAIL_PX).toBeLessThan(1.5);
  });

  it('★이 화면 이웃 넷(전폭)의 수를 베끼지 않았다 — 자릿수가 다르다★', () => {
    for (const px of [LEAD_AVAIL_PX, DISCLAIMER_AVAIL_PX, INFO_AVAIL_PX, WARN_AVAIL_PX]) {
      expect(AVAIL_PX).toBeLessThan(px / 2);
    }
    // 이 줄 자신은 padding·테두리를 안 쓴다 — 그래서 147 에서 더 깎이지 않는다.
    const block = styleBlock(src(SCREEN), STYLE);
    expect(block).not.toContain('padding:');
    expect(block).not.toContain('borderWidth');
  });

  it('★아홉 중 마지막 하나는 전폭이라 결함이 0건이다 — 그 칸까지 고친 척하지 않는다★', () => {
    // 9 = 2×4 + 1 → 마지막 줄에 하나만 남고 `flexGrow: 1` 이 전폭으로 늘린다.
    expect(METRIC_COUNT % 2).toBe(1);
    const lastRowInner = GRID_PX - 8 * 2;
    expect(lastRowInner).toBe(320);
    expect(lastRowInner).toBeGreaterThan(AVAIL_PX * 2);
    // 그 칸(「평균 손실」)의 사유 줄은 **가장 좁은 147px 에서도** 한 줄이다.
    const code = src(SCREEN);
    expect(code).toContain('label="평균 손실"');
    expect(code).toContain('손실 청산 없음');
    expect(ONE_LINE_SUBS).toContain('손실 청산 없음');
  });
});

describe('여러 줄이 되는가를 갈래마다 따로 쟀다 — 한 줄이면 고칠 결함이 0건이다', () => {
  it('★「최대낙폭」의 서버 갈래는 기본 배율에서도 이미 넉넉히 여러 줄이다★', () => {
    for (const k of SCALE_KEYS) {
      expect(MEASURED.mddServer.px[k], k).toBeGreaterThan(AVAIL_PX);
      expect(Math.min(...MEASURED.mddServer.lines[k]), k).toBeGreaterThanOrEqual(3);
      expect(MEASURED.mddTruncated.px[k], k).toBeGreaterThan(AVAIL_PX);
      expect(Math.min(...MEASURED.mddTruncated.lines[k]), k).toBeGreaterThanOrEqual(5);
    }
  });

  it('★145% 에서 일곱 줄이 서로 붙는다 — 이 화면에서 가장 나쁜 자리다★', () => {
    expect(MEASURED.mddTruncated.lines.at145).toEqual([7, 7]);
    expect(MEASURED.mddServer.lines.at145).toEqual([5, 5]);
  });

  it('배율을 올리면 줄이 늘거나 그대로다 — 줄지 않는다(재는 방향이 맞다)', () => {
    for (const [k, m] of Object.entries(MEASURED)) {
      for (let i = 1; i < SCALE_KEYS.length; i += 1) {
        const prev = SCALE_KEYS[i - 1];
        const cur = SCALE_KEYS[i];
        expect(m.px[cur], `${k}@${cur}`).toBeGreaterThan(m.px[prev]);
        expect(Math.min(...m.lines[cur]), `${k}@${cur}`).toBeGreaterThanOrEqual(
          Math.min(...m.lines[prev]),
        );
      }
    }
  });

  it('★word·char 줄바꿈이 갈리는 갈래가 셋이다 — 실제 화면은 그 사이다(§178)★', () => {
    const split: string[] = [];
    for (const [k, m] of Object.entries(MEASURED)) {
      for (const s of SCALE_KEYS) {
        if (m.lines[s][0] !== m.lines[s][1]) split.push(`${k}@${s}`);
      }
    }
    expect(split.sort()).toEqual([
      'mddServer@at100',
      'mddTruncated@at130',
      'profitFactorNull@at145',
    ]);
  });

  it('잰 갈래 아홉이 145% 에서 전부 여러 줄이다 — 한 줄인 넷은 표에 안 넣었다', () => {
    const multi = Object.entries(MEASURED).filter(([, m]) => Math.min(...m.lines.at145) >= 2);
    expect(multi.length).toBe(Object.keys(MEASURED).length);
    // 기본 배율에서 이미 여러 줄인 갈래도 일곱이다 — 큰글씨만의 일이 아니다.
    const multiAt100 = Object.entries(MEASURED).filter(([, m]) => Math.min(...m.lines.at100) >= 2);
    expect(multiAt100.length).toBe(7);
  });

  it('잰 글자폭이 폭을 넘는 갈래는 반드시 여러 줄로 적혀 있다 — 표가 어긋나지 않았다', () => {
    for (const [k, m] of Object.entries(MEASURED)) {
      for (const s of SCALE_KEYS) {
        if (m.px[s] > AVAIL_PX) {
          expect(Math.min(...m.lines[s]), `${k}@${s}`).toBeGreaterThanOrEqual(2);
        } else {
          expect(m.lines[s], `${k}@${s}`).toEqual([1, 1]);
        }
      }
    }
  });
});

describe('고치기 전 비가 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(PAPER_PERFORMANCE_METRIC_LINE_HEIGHTS).toEqual({ metricSub: 15 });
  });

  it('같은 화면 이웃 네 한 벌과 섞이지 않았다 — 각자 재고 각자 적는다', () => {
    for (const set of [
      PAPER_PERFORMANCE_LEAD_LINE_HEIGHTS,
      PAPER_PERFORMANCE_INFO_LINE_HEIGHTS,
      PAPER_PERFORMANCE_DISCLAIMER_LINE_HEIGHTS,
      PAPER_PERFORMANCE_WARN_LINE_HEIGHTS,
    ]) {
      expect(set).not.toHaveProperty(STYLE);
    }
    for (const name of ['lead', 'infoText', 'disclaimerText', 'warnBody']) {
      expect(PAPER_PERFORMANCE_METRIC_LINE_HEIGHTS).not.toHaveProperty(name);
    }
  });

  it('글자 크기가 10 이라 비가 1.50 이다 — 이웃들(1.60·1.636)과 또 다르다', () => {
    expect(src('constants/colors.ts')).toContain('xxs: 10,');
    expect(styleBlock(src(SCREEN), STYLE)).toContain('fontSize: FontSize.xxs');
    expect(PAPER_PERFORMANCE_METRIC_LINE_HEIGHTS.metricSub / FONT_SIZE).toBeCloseTo(1.5, 5);
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 줄간격 결함이 0개였다', () => {
    expect(PAPER_PERFORMANCE_METRIC_LINE_HEIGHTS.metricSub / FONT_SIZE).toBeGreaterThanOrEqual(
      KO_MIN_RATIO,
    );
  });

  it('★115%(1.304)는 잣대를 0.004 로 넘는다 — 결함이라 적지 않는다(§178)★', () => {
    const ratio = PAPER_PERFORMANCE_METRIC_LINE_HEIGHTS.metricSub / (FONT_SIZE * SCALE_115);
    expect(ratio).toBeCloseTo(1.304, 3);
    expect(ratio).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    expect(ratio - KO_MIN_RATIO).toBeLessThan(0.005);
  });

  it('130% 부터 줄상자보다 좁아진다 — 145% 를 기다리지 않고 붙기 시작한다', () => {
    for (const scale of [SCALE_130, SCALE_145]) {
      const ratio = PAPER_PERFORMANCE_METRIC_LINE_HEIGHTS.metricSub / (FONT_SIZE * scale);
      expect(ratio, `@${scale}`).toBeLessThan(KO_MIN_RATIO);
      // 1.00 아래는 «잘린다» 쪽이다 — 여기는 거기까지는 아니다(본 대로만 적는다 §178).
      expect(ratio, `@${scale}`).toBeGreaterThanOrEqual(1);
    }
  });

  it('★145% 의 1.034 는 이 화면 이웃 넷 중 1.00 에 가장 가깝다 — 줄상자와 사실상 같다★', () => {
    const here = PAPER_PERFORMANCE_METRIC_LINE_HEIGHTS.metricSub / (FONT_SIZE * SCALE_145);
    expect(here).toBeCloseTo(1.034, 3);
    const warn = PAPER_PERFORMANCE_WARN_LINE_HEIGHTS.warnBody / (11 * SCALE_145);
    expect(here).toBeLessThan(warn);
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    for (const scale of [SCALE_115, SCALE_130, SCALE_145]) {
      const fixed = scaledLineHeight(PAPER_PERFORMANCE_METRIC_LINE_HEIGHTS.metricSub, scale);
      expect(fixed / (FONT_SIZE * scale), `@${scale}`).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = PAPER_PERFORMANCE_METRIC_LINE_HEIGHTS.metricSub;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
    expect(scaledLineHeight(lh, 0.85)).toBe(lh);
  });
});

describe('그 계산을 화면이 부른다 — 배선을 빠뜨리면 줄이 그대로 붙는다', () => {
  it('★`Metric` 은 화면 본체와 다른 컴포넌트라 배율을 자기가 읽는다★', () => {
    const code = src(SCREEN);
    const at = code.indexOf('function Metric(');
    expect(at).toBeGreaterThan(0);
    const body = code.slice(at, code.indexOf('const styles = StyleSheet.create', at));
    expect(body).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('paperPerformanceMetricLineHeight');
    // 화면 본체 쪽 배율 읽기는 그대로 있다 — 이웃 배선이 끊기지 않았다.
    expect(code).toContain('const { width, fontScale } = useWindowDimensions();');
  });

  it('부르는 자리가 하나다 — 그 수를 못 박는다', () => {
    const code = src(SCREEN);
    expect(code.split(`styles.${STYLE},`).length - 1, STYLE).toBe(STYLE_USES);
  });

  it('그 하나가 배선되어 있다', () => {
    const code = src(SCREEN);
    const wired = code.split('PAPER_PERFORMANCE_METRIC_LINE_HEIGHTS.metricSub,').length - 1;
    expect(wired).toBe(STYLE_USES);
  });

  it('StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다 — 두 값이 갈리면 안 된다', () => {
    expect(styleBlock(src(SCREEN), STYLE)).not.toContain('lineHeight');
  });

  it('★라벨·값 줄은 건드리지 않았다 — 없던 문제를 만들지 않는다★', () => {
    const code = src(SCREEN);
    // 둘 다 `lineHeight` 를 애초에 안 적어 RN 자연 줄상자를 쓴다 → 결함 0건.
    expect(styleBlock(code, 'metricLabel')).not.toContain('lineHeight');
    expect(styleBlock(code, 'metricValue')).not.toContain('lineHeight');
    expect(code).not.toContain('PAPER_PERFORMANCE_METRIC_LINE_HEIGHTS.metricLabel');
  });

  it('같은 화면 이웃 배선을 건드리지 않았다 — `lead` 하나 · 파란 상자 둘 · 맨 아랫줄 하나 · ⚠ 하나', () => {
    const code = src(SCREEN);
    expect(code.split('PAPER_PERFORMANCE_LEAD_LINE_HEIGHTS.lead,').length - 1).toBe(1);
    expect(code.split('PAPER_PERFORMANCE_INFO_LINE_HEIGHTS.infoText,').length - 1).toBe(2);
    expect(
      code.split('PAPER_PERFORMANCE_DISCLAIMER_LINE_HEIGHTS.disclaimerText,').length - 1,
    ).toBe(1);
    expect(code.split('PAPER_PERFORMANCE_WARN_LINE_HEIGHTS.warnBody,').length - 1).toBe(1);
  });
});
