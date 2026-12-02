// 조각 ㋿¹⁹⁵ᵈ¹ᵃ²′¹ᵃ — 홈 카드 「오늘 체결」 이 서버 50건 캡을 밝힌다.
import { describe, it, expect } from 'vitest';
import { executedCountView } from './executedCountScope';
import { EXECUTED_SERVER_CAP, executedCapNote } from './executedList';

describe('executedCountView — 캡에 안 닿은 화면은 종전 그대로', () => {
  it('평범한 날은 단위가 「건」 이고 안내줄이 없다', () => {
    expect(executedCountView({ state: 'ready', received: 7, today: 3 }))
      .toEqual({ value: '3', unit: '건', note: null });
  });

  it('오늘 0건도 그대로 0 을 찍는다 (숨기지 않는다)', () => {
    expect(executedCountView({ state: 'ready', received: 12, today: 0 }))
      .toEqual({ value: '0', unit: '건', note: null });
  });

  it('캡 바로 아래(49건)는 아직 잘린 적이 없으므로 아무 말도 안 한다', () => {
    const v = executedCountView({ state: 'ready', received: EXECUTED_SERVER_CAP - 1, today: 40 });
    expect(v.unit).toBe('건');
    expect(v.note).toBeNull();
  });

  it('받은 줄 수를 못 셌으면 잘렸다고 단정하지 않는다', () => {
    expect(executedCountView({ state: 'ready', received: null, today: 5 }))
      .toEqual({ value: '5', unit: '건', note: null });
  });
});

describe('executedCountView — 캡에 닿으면 바닥임을 밝힌다', () => {
  it('받은 줄이 캡과 같으면 「N건 이상」 이고 사유가 붙는다', () => {
    const v = executedCountView({ state: 'ready', received: EXECUTED_SERVER_CAP, today: 50 });
    expect(v.value).toBe('50');
    expect(v.unit).toBe('건 이상');
    expect(v.note).toContain('그래서 오늘 체결은 이 수보다 많을 수 있습니다.');
  });

  it('보이는 50줄 중 오늘이 몇 줄이든 캡에 닿았으면 말한다 (잘린 쪽은 시각 모르는 줄이다)', () => {
    const v = executedCountView({ state: 'ready', received: EXECUTED_SERVER_CAP, today: 2 });
    expect(v.value).toBe('2');
    expect(v.unit).toBe('건 이상');
    expect(v.note).not.toBeNull();
  });

  it('★캡 문장을 새로 짓지 않는다★ 체결 목록이 쓰는 그 문장을 글자 그대로 앞세운다', () => {
    const v = executedCountView({ state: 'ready', received: EXECUTED_SERVER_CAP, today: 50 });
    const shared = executedCapNote(EXECUTED_SERVER_CAP);
    expect(shared).not.toBeNull();
    expect(v.note!.startsWith(shared as string)).toBe(true);
  });

  it('★값을 부풀리지 않는다★ 손에 든 수를 그대로 찍는다', () => {
    const v = executedCountView({ state: 'ready', received: 999, today: 50 });
    expect(v.value).toBe('50');
  });
});

describe('executedCountView — 모르는 것을 숫자로 채우지 않는다 (§178)', () => {
  it('조회 실패는 종전 글자 그대로 「—」 이고 단위가 없다', () => {
    expect(executedCountView({ state: 'error', received: 50, today: 3 })).toEqual({
      value: '—', unit: null, note: null,
    });
  });

  it('조회 중에도 숫자를 찍지 않는다', () => {
    expect(executedCountView({ state: 'loading', received: null, today: null }).value).toBe('—');
  });

  it('오늘 건수가 숫자가 아니면 0 으로 치지 않는다', () => {
    expect(executedCountView({ state: 'ready', received: 10, today: null }).value).toBe('—');
    expect(executedCountView({ state: 'ready', received: 10, today: NaN }).value).toBe('—');
    expect(executedCountView({ state: 'ready', received: 10, today: -1 }).value).toBe('—');
  });

  it('캡에 닿았어도 오늘 건수를 모르면 「이상」 을 붙이지 않는다', () => {
    const v = executedCountView({ state: 'ready', received: EXECUTED_SERVER_CAP, today: null });
    expect(v).toEqual({ value: '—', unit: null, note: null });
  });
});

// ── 조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ³ᵃ — 서버가 못 물어본 계좌도 이 수를 모자라게 만든다 ─────────
import { EXECUTED_UNREACHABLE_HEADER, executedUnreachableClause } from './executedCoverage';

/** 헤더 한 벌을 만드는 손잡이. 값이 `null` 이면 헤더 자체를 안 단다(구버전 서버). */
function headersWith(v: string | null): Headers {
  const h = new Headers();
  if (v !== null) h.set(EXECUTED_UNREACHABLE_HEADER, v);
  return h;
}

describe('executedCountView — 못 물어본 계좌가 있으면 바닥임을 밝힌다', () => {
  it('헤더가 없으면 «0개다» 로 읽지 않는다 — 종전 화면 그대로다', () => {
    expect(executedCountView({ state: 'ready', received: 7, today: 3, headers: headersWith(null) }))
      .toEqual({ value: '3', unit: '건', note: null });
    expect(executedCountView({ state: 'ready', received: 7, today: 3, headers: null }))
      .toEqual({ value: '3', unit: '건', note: null });
  });

  it('헤더가 0 이면 말할 것이 없다(빠진 계좌가 없다)', () => {
    expect(executedCountView({ state: 'ready', received: 7, today: 3, headers: headersWith('0') }))
      .toEqual({ value: '3', unit: '건', note: null });
  });

  it('숫자가 아닌 헤더는 모르는 것으로 둔다 — 지어내지 않는다', () => {
    expect(executedCountView({ state: 'ready', received: 7, today: 3, headers: headersWith('some') }))
      .toEqual({ value: '3', unit: '건', note: null });
  });

  it('계좌 2개를 못 물었으면 단위가 「건 이상」 이고 그 수를 말한다', () => {
    const v = executedCountView({ state: 'ready', received: 7, today: 3, headers: headersWith('2') });
    expect(v.value).toBe('3');           // ★수를 키우지 않는다★ 손에 든 값 그대로다.
    expect(v.unit).toBe('건 이상');
    expect(v.note).toContain(executedUnreachableClause(2));
    expect(v.note).toContain('이 수보다 많을 수 있습니다');
  });

  it('캡과 겹친 회에는 사유를 둘 다 말하고 꼬리는 한 번만 붙인다', () => {
    const v = executedCountView({
      state: 'ready', received: EXECUTED_SERVER_CAP, today: 12, headers: headersWith('1'),
    });
    expect(v.unit).toBe('건 이상');
    expect(v.note).toContain(executedCapNote(EXECUTED_SERVER_CAP) as string);
    expect(v.note).toContain(executedUnreachableClause(1));
    expect((v.note as string).match(/이 수보다 많을 수 있습니다/g)).toHaveLength(1);
  });

  it('조회에 실패한 회에는 헤더가 있어도 값을 그리지 않는다 — 「—」 그대로다', () => {
    expect(executedCountView({ state: 'error', received: null, today: 0, headers: headersWith('3') }))
      .toEqual({ value: '—', unit: null, note: null });
  });

  it('체결 탭과 **같은 앞마디**를 쓴다 — 한쪽이 낡지 않도록', () => {
    const v = executedCountView({ state: 'ready', received: 7, today: 3, headers: headersWith('4') });
    expect(v.note).toContain('계좌 4개의 체결 내역을 불러오지 못했습니다');
  });
});
