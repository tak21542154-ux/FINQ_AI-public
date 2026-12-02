/**
 * aiResearchMetricLabels 못질 — ★이 시험이 막는 것은 «두 자리가 다시 어긋나는 것»★
 *
 * 종전 결함은 «이름표를 두 군데 손으로 적어 둔» 탓이었다(챔피언 카드 `MaxDD` ·
 * 실험 이력 줄 `DD`). 그래서 글자만 보지 않고 ★두 자리가 같은 한 벌을 부르는지★ 를
 * 소스에서 같이 못 박는다 — 한쪽만 되돌아가는 길을 닫는다.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  AI_RESEARCH_METRIC_LABELS,
  experimentMetricChips,
} from './aiResearchMetricLabels';

const SCREEN = readFileSync(resolve(__dirname, '../../app/ai-research.tsx'), 'utf8');
/** 주석을 뺀 소스 — 「왜 걷어냈는지」 적어 둔 글이 그 영문을 인용한다. */
const LIVE = SCREEN.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const EXP = { score: 0.42, sharpe: 1.21, max_drawdown_pct: 13.4, num_trades: 1234 };

describe('지표 이름표 넷 — 새 어휘를 짓지 않았다', () => {
  it('넷 다 한글이다', () => {
    for (const v of Object.values(AI_RESEARCH_METRIC_LABELS)) {
      expect(v).toMatch(/^[가-힣]+$/);
    }
  });

  it('이 저장소가 이미 쓰는 그 낱말이다 — 「샤프지수」·「총거래수」로 늘려 쓰지 않는다', () => {
    expect(AI_RESEARCH_METRIC_LABELS).toEqual({
      score: '점수',
      sharpe: '샤프',
      maxDrawdown: '최대낙폭',
      trades: '거래수',
    });
  });

  it('형제 화면이 쓰는 글자와 **같은 글자**다 — PC·폰이 갈라지지 않는다', () => {
    const mkt = readFileSync(resolve(__dirname, '../../app/marketplace-detail.tsx'), 'utf8');
    expect(mkt).toContain(`샤프 $`);                 // :717 「샤프 1.21」
    expect(mkt).toContain('최대낙폭(MDD)');          // :698
    expect(mkt).toContain('label="거래수"');         // :715
  });
});

describe('실험 이력 칩 — 서버 숫자를 가공하지 않는다', () => {
  const chips = experimentMetricChips(EXP);

  it('넉 칩이 순서대로 선다', () => {
    expect(chips.map((c) => c.key)).toEqual(['score', 'sharpe', 'maxDrawdown', 'trades']);
  });

  it('자리수가 종전 그대로다 — 소수 둘 · 낙폭에 %', () => {
    expect(chips.map((c) => c.text)).toEqual([
      '점수 0.42',
      '샤프 1.21',
      '최대낙폭 13.40%',
      '거래수 1,234',
    ]);
  });

  it('★단위 「건」을 붙이지 않는다★ — 붙이면 360px·115% 에서 칩 줄이 두 줄로 접힌다(실측)', () => {
    expect(chips[3].text.endsWith('건')).toBe(false);
  });

  it('거래수는 챔피언 카드와 같은 세자리 쉼표다', () => {
    expect(experimentMetricChips({ ...EXP, num_trades: 1234567 })[3].text).toBe('거래수 1,234,567');
    expect(experimentMetricChips({ ...EXP, num_trades: 0 })[3].text).toBe('거래수 0');
  });

  it('0 과 음수 낙폭도 그대로 적는다 — 부호를 지어 붙이지 않는다', () => {
    expect(experimentMetricChips({ ...EXP, max_drawdown_pct: 0 })[2].text).toBe('최대낙폭 0.00%');
    expect(experimentMetricChips({ ...EXP, max_drawdown_pct: -3.4 })[2].text).toBe('최대낙폭 -3.40%');
  });

  it('음수 샤프도 그대로 — 「-」 를 삼키지 않는다', () => {
    expect(experimentMetricChips({ ...EXP, sharpe: -0.57 })[1].text).toBe('샤프 -0.57');
  });
});

describe('★배선★ — 두 자리가 **같은 한 벌**을 부른다(한쪽만 되돌아가는 길을 닫는다)', () => {
  it('챔피언 카드가 한 벌의 이름표를 쓴다 — 손으로 적은 글자가 0건이다', () => {
    expect(LIVE).toContain('label={AI_RESEARCH_METRIC_LABELS.score}');
    expect(LIVE).toContain('label={AI_RESEARCH_METRIC_LABELS.sharpe}');
    expect(LIVE).toContain('label={AI_RESEARCH_METRIC_LABELS.maxDrawdown}');
    expect(LIVE).toContain('label={AI_RESEARCH_METRIC_LABELS.trades}');
  });

  it('실험 이력 줄이 한 벌의 칩을 그린다', () => {
    expect(LIVE).toContain('experimentMetricChips(exp).map');
  });

  it('★종전의 영문 이름표가 화면에서 **0건**이다★', () => {
    for (const bad of ['label="Sharpe"', 'label="MaxDD"', 'label="거래"',
                       'score {exp.score', 'Sharpe {exp.sharpe', 'DD {exp.max_drawdown_pct',
                       '} trades<']) {
      expect(LIVE).not.toContain(bad);
    }
  });

  it('두 이름을 실제로 들여온다 — 지우고 리터럴로 되돌리는 길을 막는다', () => {
    /* ★`from '…'` 꼴을 그대로 적지 않는다★ `scripts/check_all.py` 의 import 검사가
       이 시험 파일의 문자열을 **실제 import** 로 읽어 「없는 경로」라 틀린 고발을
       한다(그렇게 한 번 빨갰다). 꼬리만 대조해도 같은 것을 못 박는다. */
    expect(SCREEN).toContain("/src/lib/aiResearchMetricLabels';");
    expect(SCREEN).toContain('AI_RESEARCH_METRIC_LABELS');
    expect(SCREEN).toContain('experimentMetricChips');
  });
});

describe('★16칸 전수 실측이 소스에 남아 있다 — 다음 회차가 되짚을 수 있어야 한다★', () => {
  it('하네스 이름과 결과 파일이 머리주석에 적혀 있다', () => {
    const mod = readFileSync(resolve(__dirname, './aiResearchMetricLabels.ts'), 'utf8');
    expect(mod).toContain('_measure_airesmetric.cjs');
    expect(mod).toContain('_airesmetric_measured.json');
    expect(mod).toContain('flexShrink: 0');
  });
});
