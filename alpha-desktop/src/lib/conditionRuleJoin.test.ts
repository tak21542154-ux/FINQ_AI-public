import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { conditionRuleAllLabel, conditionRuleJoinLabel, conditionRuleSummaryJoin } from './conditionRuleJoin';

// 조각 ᵈʳᵛ-ᶜⁿᵈᵃⁿᵈʲⁿ — 조건식 규칙 목록의 이음말이 **고객 말**인지 못질한다.
// 이 시험이 지키는 것은 「고객이 복제하려는 조건식이 규칙을 전부 봐야 하는가」를
// 영문 불연산자로 읽지 않는 것이다(종전 화면은 `AND` 칩을 세웠다).

describe('conditionRuleJoinLabel — 규칙 사이 이음말', () => {
  it('영문 불연산자를 쓰지 않는다 — 종전 `AND` 가 사라졌다', () => {
    expect(conditionRuleJoinLabel()).not.toBe('AND');
    expect(conditionRuleJoinLabel()).not.toMatch(/[A-Za-z]/);
  });

  it('고객이 읽는 한글 접속사다 — 「및」', () => {
    expect(conditionRuleJoinLabel()).toBe('및');
  });

  it('칩 한 칸에 서는 짧은 꼴이다 — 재어서 고른 폭이라 길어지면 규칙 줄이 접힌다', () => {
    // 실측(`_measure_condand.cjs`): 「및」 1글자는 `AND`(21.53px) 보다 좁아(9.2px)
    // 16칸 전부 줄이 안 늘고, 「그리고」(27.61px)는 두 칸에서 한 줄 늘었다.
    expect(conditionRuleJoinLabel().length).toBeLessThanOrEqual(2);
  });

  it('부르는 쪽이 첫 줄에 안 그리도록 **빈 문자열을 내지 않는다** — 칸이 사라지면 안 된다', () => {
    // 첫 줄에 칩을 안 세우는 판정은 화면의 `i > 0` 이 그대로 한다(종전과 같다).
    // 이 함수는 어느 회차든 같은 글자를 낸다 — 조건을 품지 않는다.
    expect(conditionRuleJoinLabel()).not.toBe('');
    expect(conditionRuleJoinLabel()).toBe(conditionRuleJoinLabel());
  });
});

describe('conditionRuleAllLabel — 규칙 묶음 머리말 괄호', () => {
  it('영문 불연산자를 쓰지 않는다 — 종전 「조건 규칙 (AND)」 가 사라졌다', () => {
    expect(conditionRuleAllLabel()).not.toBe('AND');
    expect(conditionRuleAllLabel()).not.toMatch(/[A-Za-z]/);
  });

  it('이 제품이 이미 쓰는 말 그대로다 — 「모두 만족」(조건식 편집기 머리말)', () => {
    expect(conditionRuleAllLabel()).toBe('모두 만족');
  });

  it('규칙을 **전부** 봐야 한다는 뜻이다 — 「하나라도」 같은 반대 뜻을 말하지 않는다', () => {
    // 백엔드는 규칙 전체를 AND 로 본다(`condition_engine.py:371`
    // 「종목 1개에 규칙 전체(AND) 평가」) — 한 규칙이라도 어긋나면 안 뽑힌다.
    expect(conditionRuleAllLabel()).toContain('모두');
    expect(conditionRuleAllLabel()).not.toContain('하나');
  });
});

describe('두 이름표는 서로 다른 자리를 맡는다', () => {
  it('머리말과 이음말이 같은 글자가 아니다 — 같으면 칩이 머리말을 되풀이한다', () => {
    expect(conditionRuleJoinLabel()).not.toBe(conditionRuleAllLabel());
  });
});

/**
 * ★배선 시험 — 글자를 한 곳으로 뗐어도 화면이 그것을 «부르지» 않으면 소용없다★
 * PC 는 같은 칩이 **두 자리**에 선다 — 마켓 상세 창과 조건검색 편집기 둘 다 본다.
 */
describe('★배선★ PC 「🛒 마켓 상세」 창이 이 한 벌을 부른다', () => {
  const SRC = readFileSync(resolve(__dirname, '../components/marketplace/TemplateDetailModal.tsx'), 'utf8');

  it('창이 이음말·머리말 한 벌을 import 한다', () => {
    expect(SRC).toContain('conditionRuleJoin');
    expect(SRC).toContain('conditionRuleJoinLabel');
    expect(SRC).toContain('conditionRuleAllLabel');
  });

  it('★되돌아오면 걸리는 자리★ 칩이 영문 `AND` 를 직접 찍지 않는다', () => {
    expect(SRC).not.toContain('>AND<');
  });

  it('★되돌아오면 걸리는 자리★ 머리말이 「조건 규칙 (AND)」 가 아니다', () => {
    expect(SRC).not.toContain('조건 규칙 (AND)');
    expect(SRC).toContain('조건 규칙 ({conditionRuleAllLabel()})');
  });

  it('규칙 글은 종전 그대로 `ruleSummary` 가 찍는다 — 값을 한 글자도 안 바꿨다', () => {
    expect(SRC).toContain('ruleSummary({ indicator: r.indicator');
  });
});

describe('★배선★ PC 조건검색 편집기의 규칙 행이 이 한 벌을 부른다', () => {
  const SRC = readFileSync(resolve(__dirname, '../components/condition/ConditionSearchPanel.tsx'), 'utf8');

  it('편집기가 이음말 한 벌을 import 한다', () => {
    expect(SRC).toContain('conditionRuleJoin');
    expect(SRC).toContain('conditionRuleJoinLabel');
  });

  it('★되돌아오면 걸리는 자리★ 규칙 행 칩이 영문 `AND` 를 직접 찍지 않는다', () => {
    expect(SRC).not.toContain('shrink-0">AND</span>');
  });

  it('첫 행에는 이음말을 안 세우는 판정이 종전 그대로다', () => {
    expect(SRC).toContain('{idx > 0 && <span className="text-[0.5625rem] font-bold text-alpha-400 shrink-0">{conditionRuleJoinLabel()}</span>}');
  });
});

describe('conditionRuleSummaryJoin — 한 줄 요약의 규칙 이음말', () => {
  it('영문 불연산자를 쓰지 않는다 — 종전 ` AND ` 가 사라졌다', () => {
    expect(conditionRuleSummaryJoin()).not.toBe(' AND ');
    expect(conditionRuleSummaryJoin()).not.toMatch(/[A-Za-z]/);
  });

  it('칩과 **같은 낱말**이다 — 목록과 빌더가 두 가지 말을 하지 않는다', () => {
    expect(conditionRuleSummaryJoin().trim()).toBe(conditionRuleJoinLabel());
  });

  it('앞뒤로 한 칸 띈다 — 규칙 글과 이음말이 붙으면 한 낱말로 읽힌다', () => {
    expect(conditionRuleSummaryJoin()).toBe(' ' + conditionRuleJoinLabel() + ' ');
    expect(conditionRuleSummaryJoin().startsWith(' ')).toBe(true);
    expect(conditionRuleSummaryJoin().endsWith(' ')).toBe(true);
  });

  it('종전 ` AND `(5글자) 보다 **짧다** — 이 칸들은 잘리는 칸이라 길이가 바로 잘림이다', () => {
    // 실측(`_measure_condsumand.cjs` · 40칸 전수): 넘침이 40칸 전부 줄고 늘어난 칸 0개 ·
    // 공유 템플릿 목록 130%·기본규칙 3개는 잘림이 아예 사라진다(16.7px → 0px).
    expect(conditionRuleSummaryJoin().length).toBeLessThan(' AND '.length);
  });

  it('규칙 둘을 실제로 이어 보면 고객이 읽는 한 줄이 된다', () => {
    const line = ['RSI(period=14) ≤ 이하 30', '현재가 > 초과 50000'].join(conditionRuleSummaryJoin());
    expect(line).toBe('RSI(period=14) ≤ 이하 30 및 현재가 > 초과 50000');
    expect(line).not.toContain(' AND ');
  });

  it('규칙이 하나면 이음말이 한 글자도 안 섞인다 — 칸이 생기지 않는다', () => {
    expect(['RSI(period=14) ≤ 이하 30'].join(conditionRuleSummaryJoin())).toBe('RSI(period=14) ≤ 이하 30');
  });
});

/**
 * ★배선 시험 — 한 줄 요약은 PC 의 **두 자리**에 선다★
 *  ㉮ 저장된 조건식 카드(`ConditionSearchPanel.tsx`) — 저장된 조건식 둘을 가리는 유일한 줄
 *  ㉯ 공유 템플릿 창 목록(`ShareTemplateModal.tsx`) — 마켓플레이스에 **공개할** 것을 고르는 줄
 * 두 자리 다 보이는 글자와 `title` 툴팁을 **같이** 바꿔야 한다(툴팁만 남으면
 * 잘린 뒤를 hover 로 읽은 고객이 그 자리에서 `AND` 를 만난다).
 */
describe('★배선★ PC 저장된 조건식 카드의 요약 줄이 이 한 벌을 부른다', () => {
  const SRC = readFileSync(resolve(__dirname, '../components/condition/ConditionSearchPanel.tsx'), 'utf8');

  it('카드가 한 줄 요약 이음말을 import 한다', () => {
    expect(SRC).toContain('conditionRuleSummaryJoin');
  });

  it('★되돌아오면 걸리는 자리★ 보이는 글자와 `title` 둘 다 영문으로 잇지 않는다', () => {
    expect(SRC).not.toContain(".join(' AND ')");
    expect(SRC.match(/\.join\(conditionRuleSummaryJoin\(\)\)/g) ?? []).toHaveLength(2);
  });

  it('규칙 글은 종전 그대로 `ruleSummary` 가 찍는다 — 값을 한 글자도 안 바꿨다', () => {
    expect(SRC).toContain('c.rules.map(ruleSummary).join(conditionRuleSummaryJoin())');
  });
});

describe('★배선★ PC 공유 템플릿 창의 요약 줄이 이 한 벌을 부른다', () => {
  const SRC = readFileSync(resolve(__dirname, '../components/marketplace/ShareTemplateModal.tsx'), 'utf8');

  it('창이 한 줄 요약 이음말을 import 한다', () => {
    // ★상대 경로 문자열을 **그대로 적지 않는다**★ `scripts/check_all.py` 의 「import 누락」
    // 검사가 시험 파일 안의 그 문자열도 import 로 읽어, 이 파일 자리(`src/lib/`) 기준으로
    // 없는 경로라며 깨진 import 1건으로 센다. 그래서 정규식으로 본다.
    expect(SRC).toMatch(/import \{[^}]*conditionRuleSummaryJoin[^}]*\} from '[^']*conditionRuleJoin'/);
  });

  it('★되돌아오면 걸리는 자리★ 보이는 글자와 `title` 둘 다 영문으로 잇지 않는다', () => {
    expect(SRC).not.toContain(".join(' AND ')");
    expect(SRC.match(/\.join\(conditionRuleSummaryJoin\(\)\)/g) ?? []).toHaveLength(2);
  });

  it('잘린 뒤를 hover 로 읽히게 하던 `title` 이 그대로 남아 있다', () => {
    expect(SRC).toContain('title={c.rules.map(ruleSummary).join(conditionRuleSummaryJoin())}');
  });
});

/**
 * ★조각 ᵈʳᵛ-ᶜⁿᵈᵃᵈᵈᵇᵗⁿ — PC 조건 빌더에 **마지막으로 남아 있던** 고객용 `AND`★
 * 「+ 규칙 추가 (AND)」 버튼이다. 괄호 안을 통째로 지웠다 — 바로 위 규칙 목록이
 * 둘째 줄부터 「및」 칩을 세우므로 뜻은 이미 한글로 서 있고, 재 보니 괄호를 지우는
 * 쪽이 좌열 380px 안에서 **줄이 늘어나는 칸 0개 · 종전에 접혀 있던 3칸이 펴지는**
 * 유일한 선택이었다(하네스 `_measure_cndaddbtn.cjs`).
 * 이로써 ★고객 화면의 `AND` 는 PC·폰 양쪽 모두 0건★ 이다 — 백엔드에 남은 세 자리
 * (`condition_engine.py`·`backtest/engine.py`)는 전부 독스트링이라 화면에 안 간다.
 */
describe('★배선★ PC 조건 빌더의 [+ 규칙 추가] 버튼', () => {
  const SRC = readFileSync(resolve(__dirname, '../components/condition/ConditionSearchPanel.tsx'), 'utf8');

  it('★되돌아오면 걸리는 자리★ 버튼이 영문 `AND` 를 괄호로 달지 않는다', () => {
    expect(SRC).not.toContain('+ 규칙 추가 (AND)');
    expect(SRC).toMatch(/>\s*\+ 규칙 추가\s*</);
  });

  it('길어지는 「(모두 만족)」을 달지 않는다 — 재서 고른 것이다', () => {
    expect(SRC).not.toContain('+ 규칙 추가 (모두 만족)');
  });

  it('고객이 읽는 글자에 영문 `AND` 가 **한 자리도** 남지 않았다', () => {
    // 독스트링·주석이 아닌 **JSX 텍스트와 문자열 리터럴**에서만 찾는다. 이 파일의
    // 설명 주석이 스스로 걸리면 안 되므로 블록/줄 주석을 먼저 걷어낸다.
    const bare = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(bare).not.toMatch(/\bAND\b/);
  });

  it('버튼이 하는 일은 한 글자도 안 바뀌었다 — 그대로 `addRule` 을 부른다', () => {
    expect(SRC).toContain('onClick={addRule}');
  });
});
