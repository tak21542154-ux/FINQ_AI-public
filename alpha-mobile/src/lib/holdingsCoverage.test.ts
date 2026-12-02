import { describe, it, expect } from 'vitest';
import {
  HOLDINGS_UNREACHABLE_HEADER,
  unreachableHoldingAccounts,
  holdingsCoverageNote,
  suppressEmptyHint,
  sellableCoverageNote,
  SELLABLE_UNREACHABLE_TAIL,
} from './holdingsCoverage';

const hdr = (v: string | null) => {
  const h = new Headers();
  if (v !== null) h.set(HOLDINGS_UNREACHABLE_HEADER, v);
  return h;
};

describe('unreachableHoldingAccounts', () => {
  it('헤더가 없으면 모른다(null) — 0 이라고 단정하지 않는다', () => {
    expect(unreachableHoldingAccounts(hdr(null))).toBeNull();
    expect(unreachableHoldingAccounts(null)).toBeNull();
    expect(unreachableHoldingAccounts(undefined)).toBeNull();
  });

  it('숫자면 그 수를 그대로 읽는다', () => {
    expect(unreachableHoldingAccounts(hdr('1'))).toBe(1);
    expect(unreachableHoldingAccounts(hdr('3'))).toBe(3);
  });

  it('0 · 음수 · 숫자가 아닌 값은 말하지 않는다', () => {
    expect(unreachableHoldingAccounts(hdr('0'))).toBeNull();
    expect(unreachableHoldingAccounts(hdr('-2'))).toBeNull();
    expect(unreachableHoldingAccounts(hdr('abc'))).toBeNull();
    expect(unreachableHoldingAccounts(hdr('1.5'))).toBeNull();
    expect(unreachableHoldingAccounts(hdr('  '))).toBeNull();
  });
});

describe('holdingsCoverageNote', () => {
  it('헤더가 없으면 한 줄도 안 붙는다(구버전 서버를 포함한다)', () => {
    expect(holdingsCoverageNote(hdr(null), 0)).toBeNull();
    expect(holdingsCoverageNote(hdr(null), 5)).toBeNull();
  });

  it('줄이 있으면 「전부가 아니다」라고 말한다', () => {
    const note = holdingsCoverageNote(hdr('2'), 4);
    expect(note).toContain('계좌 2개');
    expect(note).toContain('전부가 아닙니다');
  });

  it('줄이 없으면 「보유가 없는지 확인되지 않았다」라고 말한다 — 없다고 단정하지 않는다', () => {
    const note = holdingsCoverageNote(hdr('1'), 0);
    expect(note).toContain('계좌 1개');
    expect(note).toContain('확인되지 않았습니다');
    expect(note).not.toContain('전부가 아닙니다');
  });
});

describe('suppressEmptyHint', () => {
  it('못 물어본 계좌가 있으면 「아직 체결된 종목이 없습니다」를 누른다', () => {
    expect(suppressEmptyHint(hdr('1'))).toBe(true);
  });

  it('말할 것이 없으면 종전 안내가 그대로 선다', () => {
    expect(suppressEmptyHint(hdr(null))).toBe(false);
    expect(suppressEmptyHint(hdr('0'))).toBe(false);
    expect(suppressEmptyHint(null)).toBe(false);
  });
});

describe('sellableCoverageNote — 「주문 › 매도」 탭 (조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ ㈘)', () => {
  it('이 계좌 보유가 조회되지 않은 회에 «조회가 실패한 것일 수 있다» 를 적는다', () => {
    const note = sellableCoverageNote(hdr('2'), 'none');
    expect(note).toContain('계좌 2개');
    expect(note).toContain(SELLABLE_UNREACHABLE_TAIL);
  });

  it('★활성 계좌를 읽은 회(have)에는 한 글자도 안 붙는다★ 팔 수 있는 수가 온전하다', () => {
    expect(sellableCoverageNote(hdr('3'), 'have')).toBeNull();
  });

  it('조회가 터진 회·재는 중·안 두드린 회에는 침묵한다 — 지난 헤더로 지금 일을 말하지 않는다', () => {
    expect(sellableCoverageNote(hdr('1'), 'failed')).toBeNull();
    expect(sellableCoverageNote(hdr('1'), 'loading')).toBeNull();
    expect(sellableCoverageNote(hdr('1'), 'idle')).toBeNull();
  });

  it('헤더가 없거나 읽을 수 없으면 0픽셀이다 — 구버전 서버를 「0개」로 읽지 않는다', () => {
    expect(sellableCoverageNote(hdr(null), 'none')).toBeNull();
    expect(sellableCoverageNote(null, 'none')).toBeNull();
    expect(sellableCoverageNote(undefined, 'none')).toBeNull();
    expect(sellableCoverageNote(hdr('0'), 'none')).toBeNull();
    expect(sellableCoverageNote(hdr('abc'), 'none')).toBeNull();
  });

  it('계좌 이름을 지어내지 않는다 — 개수만 말한다', () => {
    const note = sellableCoverageNote(hdr('1'), 'none');
    expect(note).not.toContain('계좌명');
    expect(note).toMatch(/^계좌 1개의 보유 종목을 불러오지 못했습니다 — /);
  });

  it('잔고 표의 문장과 갈라 둔다 — 매도 탭은 「아래 목록」을 말하지 않는다', () => {
    expect(sellableCoverageNote(hdr('1'), 'none')).not.toContain('아래 목록');
  });
});
