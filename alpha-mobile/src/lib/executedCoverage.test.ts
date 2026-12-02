import { describe, it, expect } from 'vitest';
import {
  EXECUTED_UNREACHABLE_HEADER,
  unreachableExecutedAccounts,
  executedCoverageNote,
  suppressExecutedScopeHint,
} from './executedCoverage';

const hdr = (v: string | null) => {
  const h = new Headers();
  if (v !== null) h.set(EXECUTED_UNREACHABLE_HEADER, v);
  return h;
};

describe('unreachableExecutedAccounts', () => {
  it('헤더가 없으면 모른다(null) — 0 이라고 단정하지 않는다', () => {
    expect(unreachableExecutedAccounts(hdr(null))).toBeNull();
    expect(unreachableExecutedAccounts(null)).toBeNull();
    expect(unreachableExecutedAccounts(undefined)).toBeNull();
  });

  it('숫자면 그 수를 그대로 읽는다', () => {
    expect(unreachableExecutedAccounts(hdr('1'))).toBe(1);
    expect(unreachableExecutedAccounts(hdr('4'))).toBe(4);
  });

  it('0 · 음수 · 소수 · 숫자가 아닌 값은 말하지 않는다', () => {
    expect(unreachableExecutedAccounts(hdr('0'))).toBeNull();
    expect(unreachableExecutedAccounts(hdr('-2'))).toBeNull();
    expect(unreachableExecutedAccounts(hdr('1.5'))).toBeNull();
    expect(unreachableExecutedAccounts(hdr('many'))).toBeNull();
    expect(unreachableExecutedAccounts(hdr('   '))).toBeNull();
  });

  it('보유 헤더와 **다른 이름**이다 — 한쪽 수를 다른 쪽 일로 말하지 않는다', () => {
    const h = new Headers();
    h.set('X-Holdings-Unreachable', '3');
    expect(unreachableExecutedAccounts(h)).toBeNull();
  });
});

describe('executedCoverageNote', () => {
  it('헤더가 없으면 한 글자도 안 적는다(구버전 서버 · 0개인 회)', () => {
    expect(executedCoverageNote(hdr(null), 0)).toBeNull();
    expect(executedCoverageNote(hdr(null), 5)).toBeNull();
  });

  it('줄이 있으면 「전부가 아니다」를 말한다', () => {
    expect(executedCoverageNote(hdr('2'), 5))
      .toBe('계좌 2개의 체결 내역을 불러오지 못했습니다 — 아래 목록이 전부가 아닙니다.');
  });

  it('줄이 0건이면 「없다」고 단정하지 않는다', () => {
    expect(executedCoverageNote(hdr('1'), 0))
      .toBe('계좌 1개의 체결 내역을 불러오지 못했습니다 — 체결이 없는 것인지 확인되지 않았습니다.');
  });

  it('계좌 이름을 지어내지 않는다 — 수만 말한다', () => {
    const note = executedCoverageNote(hdr('3'), 0) ?? '';
    expect(note).toContain('계좌 3개');
    expect(note).not.toMatch(/[A-Za-z]{3,}/); // 영어 계좌명·경로가 새지 않는다
  });
});

describe('suppressExecutedScopeHint', () => {
  it('못 물어본 계좌가 있으면 빈 상태 안내를 누른다 — 사유가 다르다', () => {
    expect(suppressExecutedScopeHint(hdr('1'))).toBe(true);
  });

  it('말할 것이 없으면 종전 안내를 그대로 둔다', () => {
    expect(suppressExecutedScopeHint(hdr(null))).toBe(false);
    expect(suppressExecutedScopeHint(hdr('0'))).toBe(false);
    expect(suppressExecutedScopeHint(null)).toBe(false);
  });
});
