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
 * 그래서 화면 소스를 읽어 ⑴ 이 한 벌을 부르는가 ⑵ 영문 `AND` 가 남아 있지 않은가
 * 를 못질한다. 종전 거동으로 되돌리면 여기가 빨개진다.
 */
describe('★배선★ 폰 「🛒 마켓 상세」 조건 규칙 카드가 이 한 벌을 부른다', () => {
  const SRC = readFileSync(resolve(__dirname, '../../app/marketplace-detail.tsx'), 'utf8');

  it('화면이 이음말·머리말 한 벌을 import 한다', () => {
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

  it('첫 줄에는 이음말을 안 세우는 판정이 종전 그대로다 — 칸이 생기거나 사라지지 않는다', () => {
    expect(SRC).toContain('{i > 0 && <Text style={styles.andTag}>{conditionRuleJoinLabel()}</Text>}');
  });

  it('규칙 글은 종전 그대로 `ruleSummary` 가 찍는다 — 값을 한 글자도 안 바꿨다', () => {
    expect(SRC).toContain('{ruleSummary(r)}');
  });
});

describe('conditionRuleSummaryJoin — 한 줄 요약의 규칙 이음말', () => {
  it('영문 불연산자를 쓰지 않는다 — PC 가 쓰던 ` AND ` 를 이 한 벌은 안 낸다', () => {
    expect(conditionRuleSummaryJoin()).not.toBe(' AND ');
    expect(conditionRuleSummaryJoin()).not.toMatch(/[A-Za-z]/);
  });

  it('칩과 **같은 낱말**이다 — 한 제품이 두 가지 말을 하지 않는다', () => {
    expect(conditionRuleSummaryJoin().trim()).toBe(conditionRuleJoinLabel());
  });

  it('앞뒤로 한 칸 띈다 — 규칙 글과 이음말이 붙으면 한 낱말로 읽힌다', () => {
    expect(conditionRuleSummaryJoin()).toBe(' ' + conditionRuleJoinLabel() + ' ');
  });

  it('★폰에는 아직 부르는 자리가 0개다(§178) — 짝 사본이 갈라지지 않게 두는 한 벌이다★', () => {
    // 폰의 조건식 화면은 규칙을 **줄마다 쌓아** 칩을 세운다(`app/marketplace-detail.tsx`)
    // — 한 줄로 잇는 자리가 없다. 그래서 이 함수는 폰에서 **아직 쓰이지 않는다.**
    // 그래도 짝 사본에 두는 까닭은 `scripts/check_qty_text_parity.py` 의 짝
    // 「조건식 한 줄 요약 이음말」이 두 파일을 견주기 때문이다 — 폰이 나중에 한 줄
    // 요약을 그리게 되는 날 PC 와 **같은 낱말**로 시작하게 못질해 둔다.
    expect(conditionRuleSummaryJoin()).toBe(' 및 ');
  });
});

/**
 * ★배선 시험 — 폰 조건식 화면에 남아 있던 영문 `AND` 두 자리★
 * 조각 ᵈʳᵛ-ᶜⁿᵈᵃⁿᵈᵏᵏᵒ(2026-10-02). 두 자리 다 **괄호 안의 군더더기**였다 —
 * 앞말이 이미 한글로 같은 뜻을 말하는데 뒤에 영문 불연산자를 덧붙여, 고객이
 * 「내 규칙을 전부 봐야 하나」를 두 가지 말로 두 번 읽었다. 둘 다 글자가
 * **짧아지는** 쪽이라 폭 위험이 0이다.
 */
describe('★배선★ 폰 조건식 편집기 머리말이 영문 불연산자를 달지 않는다', () => {
  const SRC = readFileSync(resolve(__dirname, '../ui/ConditionEditorModal.tsx'), 'utf8');

  it('★되돌아오면 걸리는 자리★ 머리말이 「규칙 (모두 만족 · AND)」 가 아니다', () => {
    expect(SRC).not.toContain('모두 만족 · AND');
    expect(SRC).toContain('규칙 ({conditionRuleAllLabel()})');
  });

  it('낱말을 제 자리에 적지 않고 두 기기가 같이 쓰는 한 벌을 부른다', () => {
    expect(SRC).toMatch(/import \{ conditionRuleAllLabel \} from '\.\.\/lib\/conditionRuleJoin'/);
  });

  it('머리말에 찍히는 낱말이 마켓 상세와 **한 낱말**이다 — 「모두 만족」', () => {
    expect(conditionRuleAllLabel()).toBe('모두 만족');
  });
});

describe('★배선★ 폰 조건검색 0건 안내가 영문 불연산자를 달지 않는다', () => {
  const SRC = readFileSync(resolve(__dirname, '../../app/condition-search.tsx'), 'utf8');

  it('★되돌아오면 걸리는 자리★ 「모든 조건(AND)을」 이 아니다', () => {
    expect(SRC).not.toContain('모든 조건(AND)');
  });

  it('뜻은 종전 그대로다 — 「모든 조건을 함께 만족」이 그대로 남아 있다', () => {
    expect(SRC).toContain('모든 조건을 함께 만족한 종목이 없습니다.');
  });

  it('훑은 종목 수는 종전 그대로 서버 값을 찍는다(§178 · 지어낸 숫자 0개)', () => {
    expect(SRC).toContain('${result.scanned}종목을 확인했지만');
  });
});
