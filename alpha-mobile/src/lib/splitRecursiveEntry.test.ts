import { describe, it, expect } from 'vitest';
import {
  splitIntervalEntryVerdict,
  splitIntervalEntryNote,
  splitIntervalEntryBlocks,
  recursiveEntryVerdict,
  recursiveEntryNote,
  recursiveEntryBlocks,
} from './splitRecursiveEntry';

/**
 * 폰 예약매매 폼의 분할 간격·최대 반복 횟수 — 서버(`int` · `le=3600`·`le=100`)가
 * 거절할 값을 [등록] 누르기 **전에** 말하는지 못 박는다.
 * 폼이 싣는 식은 `app/scheduled-new.tsx:786·802·804` 그대로다.
 */
describe('splitIntervalEntryVerdict', () => {
  it('토글이 꺼져 있으면 무엇이 적혀 있든 침묵한다 — 그 칸을 안 보낸다', () => {
    const v = splitIntervalEntryVerdict({ enabled: false, buyIntervalSec: '7200', sellIntervalSec: '99999' });
    expect(v.kind).toBe('off');
    expect(v.ok).toBe(true);
    expect(v.note).toBeNull();
  });

  it('범위 안이면 한 글자도 안 뜬다', () => {
    expect(splitIntervalEntryNote({ enabled: true, buyIntervalSec: '30', sellIntervalSec: '60' })).toBeNull();
  });

  it('경계값 3600 은 그대로 통과한다', () => {
    expect(splitIntervalEntryNote({ enabled: true, buyIntervalSec: '3600', sellIntervalSec: '3600' })).toBeNull();
  });

  it('매수 간격 7200 초는 누르기 전에 막는다', () => {
    const v = splitIntervalEntryVerdict({ enabled: true, buyIntervalSec: '7200', sellIntervalSec: '30' });
    expect(v.kind).toBe('out_of_range');
    expect(v.field).toBe('매수 간격');
    expect(v.note).toContain('0~3600초(최대 1시간)');
    expect(v.note).toContain('7200초');
    expect(splitIntervalEntryBlocks({ enabled: true, buyIntervalSec: '7200', sellIntervalSec: '30' })).toBe(true);
  });

  it('매도 간격만 범위 밖이어도 그 칸 이름을 말한다', () => {
    const v = splitIntervalEntryVerdict({ enabled: true, buyIntervalSec: '30', sellIntervalSec: '7200' });
    expect(v.field).toBe('매도 간격');
  });

  it('화면 순서대로 매수 간격을 먼저 말한다', () => {
    const v = splitIntervalEntryVerdict({ enabled: true, buyIntervalSec: '7200', sellIntervalSec: '9000' });
    expect(v.field).toBe('매수 간격');
  });

  it('소수는 범위 안이어도 막는다 — 필드가 int 라 서버가 422 다', () => {
    const v = splitIntervalEntryVerdict({ enabled: true, buyIntervalSec: '30.5', sellIntervalSec: '30' });
    expect(v.kind).toBe('not_integer');
    expect(v.field).toBe('매수 간격');
    expect(v.note).toContain('정수만');
    expect(v.note).toContain('30.5초');
  });

  it('소수 0 이 붙은 3600.0 은 정수라 통과한다', () => {
    expect(splitIntervalEntryNote({ enabled: true, buyIntervalSec: '3600.0', sellIntervalSec: '30' })).toBeNull();
  });

  /* ★2026-10-08 에 고쳐 적은 줄이다 — 종전 이 시험은 `-5` 까지 ⟪침묵⟫ 으로 못박았다★
     「폼이 하한으로 눌러 서버가 받는다」 는 맞지만, 그 눌린 값이 ⟪고객이 적은 수와
     다르다⟫ 는 사실을 0글자로 둔 것이 결함이었다. 빈칸·숫자아님은 칸의 placeholder
     (`30`)와 같은 수가 실리므로 ⟪그대로 침묵⟫ 이다 — 그 둘만 여기 남긴다. */
  it('빈칸·숫자아님은 placeholder(30초)와 같은 수가 실리므로 침묵한다', () => {
    for (const raw of ['', '   ', 'abc', '.', null, undefined]) {
      expect(splitIntervalEntryNote({ enabled: true, buyIntervalSec: raw, sellIntervalSec: '30' })).toBeNull();
    }
  });

  it('「0」(간격 없이)을 적으면 ★30초★ 가 실린다고 누르기 전에 말하고 막는다', () => {
    const v = splitIntervalEntryVerdict({ enabled: true, buyIntervalSec: '0', sellIntervalSec: '30' });
    expect(v.kind).toBe('collapsed');
    expect(v.ok).toBe(false);
    expect(v.field).toBe('매수 간격');
    expect(v.note).toContain('0초(간격 없이)');
    expect(v.note).toContain('★30초★');
    expect(v.note).toContain('1~3600초');
    expect(splitIntervalEntryBlocks({ enabled: true, buyIntervalSec: '0', sellIntervalSec: '30' })).toBe(true);
  });

  it('하한 아래(음수·1 미만)는 ★1초★ 가 실린다고 말한다 — 0 과 ★다른 말★ 이다', () => {
    for (const raw of ['-5', '0.5', '0.9']) {
      const v = splitIntervalEntryVerdict({ enabled: true, buyIntervalSec: raw, sellIntervalSec: '30' });
      expect(v.kind).toBe('collapsed');
      expect(v.note).toContain(`${Number(raw)}초`);
      expect(v.note).toContain('★1초★');
      expect(v.note).not.toContain('간격 없이');
    }
  });

  it('매도 간격만 눌려도 그 칸 이름을 말한다', () => {
    const v = splitIntervalEntryVerdict({ enabled: true, buyIntervalSec: '30', sellIntervalSec: '0' });
    expect(v.kind).toBe('collapsed');
    expect(v.field).toBe('매도 간격');
  });

  it('화면 순서대로 매수 간격을 먼저 말한다 — 두 칸이 다 눌려도 하나만', () => {
    const v = splitIntervalEntryVerdict({ enabled: true, buyIntervalSec: '0', sellIntervalSec: '-5' });
    expect(v.field).toBe('매수 간격');
  });

  it('서버 거절(422) 갈래가 조용한 갈래보다 ★먼저★ 다 — 두 말이 겹치지 않는다', () => {
    // 7200 은 실리는 값(7200)이 적은 값과 ★같다★ — 그래서 종전 그대로 out_of_range 다.
    expect(splitIntervalEntryVerdict({ enabled: true, buyIntervalSec: '7200', sellIntervalSec: '30' }).kind)
      .toBe('out_of_range');
    // 30.5 도 실리는 값이 적은 값과 같다 — not_integer 가 받는다.
    expect(splitIntervalEntryVerdict({ enabled: true, buyIntervalSec: '30.5', sellIntervalSec: '30' }).kind)
      .toBe('not_integer');
  });

  it('토글이 꺼져 있으면 「0」 도 0픽셀이다 — 그 칸을 안 보낸다', () => {
    expect(splitIntervalEntryNote({ enabled: false, buyIntervalSec: '0', sellIntervalSec: '-5' })).toBeNull();
  });

  it('★1~3600 정수를 적은 고객의 화면은 한 글자도 안 바뀐다★', () => {
    for (const raw of ['1', '30', '60', '3600', '3600.0']) {
      expect(splitIntervalEntryNote({ enabled: true, buyIntervalSec: raw, sellIntervalSec: raw })).toBeNull();
    }
  });

  /**
   * ★폼이 보내는 수를 한 글자도 바꾸지 않았다(§178)★
   * `app/scheduled-new.tsx:1146·1148` 의 식을 여기서 다시 세어 대조한다 —
   * 이 조각은 ⟪무엇이 실리는지 말하는 것⟫ 까지만 하고 실리는 수는 종전 그대로다.
   */
  it('실리는 수는 종전 식과 한 값도 다르지 않다', () => {
    const formSent = (raw: string | null | undefined) =>
      Math.max(1, Number(raw === null || raw === undefined ? NaN : String(raw).trim()) || 30);
    for (const raw of ['0', '-5', '0.5', '1', '30', '30.5', '3600', '7200', '', 'abc', null, undefined]) {
      // 문구에 찍히는 수(= `sentValue`)와 폼의 식이 갈라지면 문구가 거짓이 된다.
      const v = splitIntervalEntryVerdict({ enabled: true, buyIntervalSec: raw, sellIntervalSec: '30' });
      const sent = formSent(raw as string | null | undefined);
      if (v.note) expect(v.note).toContain(`${sent}초`);
    }
    expect(formSent('0')).toBe(30);
    expect(formSent('-5')).toBe(1);
    expect(formSent('0.5')).toBe(1);
    expect(formSent('3600')).toBe(3600);
  });
});

describe('recursiveEntryVerdict', () => {
  it('토글이 꺼져 있으면 무엇이 적혀 있든 침묵한다 — 폼이 0 을 고정으로 싣는다', () => {
    const v = recursiveEntryVerdict({ enabled: false, maxCycles: '999' });
    expect(v.kind).toBe('off');
    expect(v.note).toBeNull();
  });

  it('0 은 「만료까지 무제한」이라 범위 안이다', () => {
    expect(recursiveEntryNote({ enabled: true, maxCycles: '0' })).toBeNull();
  });

  it('경계값 100 은 그대로 통과한다', () => {
    expect(recursiveEntryNote({ enabled: true, maxCycles: '100' })).toBeNull();
  });

  it('101 회는 누르기 전에 막는다', () => {
    const v = recursiveEntryVerdict({ enabled: true, maxCycles: '101' });
    expect(v.kind).toBe('out_of_range');
    expect(v.field).toBe('최대 반복 횟수');
    expect(v.note).toContain('0~100회');
    expect(v.note).toContain('101회');
    expect(recursiveEntryBlocks({ enabled: true, maxCycles: '101' })).toBe(true);
  });

  it('소수는 범위 안이어도 막는다', () => {
    const v = recursiveEntryVerdict({ enabled: true, maxCycles: '2.5' });
    expect(v.kind).toBe('not_integer');
    expect(v.note).toContain('2.5회');
  });

  /* ★2026-10-08 · 조각 `ᵈʳᵛ-ʳᶜʸᶜᵘᵈ` — 이 칸도 ⟪조용히 다른 수⟫ 갈래를 말한다★
     전 회차는 「0 은 토글 설명이 이미 말하는 뜻」 이라 침묵했는데, 그 설명은 ⟪0 을 적은
     고객⟫ 에게만 닿는다 — 칸에 「-5」 가 서 있는 화면에는 ⟪무제한⟫ 이 0글자다. */
  it('빈칸·숫자아님은 placeholder「0」이 실릴 수를 보여 주므로 침묵한다', () => {
    for (const raw of ['', '   ', 'abc', null, undefined]) {
      expect(recursiveEntryNote({ enabled: true, maxCycles: raw })).toBeNull();
    }
  });

  it('음수는 ★0회 = 만료까지 무제한 반복★ 이 실린다고 누르기 전에 말한다', () => {
    const v = recursiveEntryVerdict({ enabled: true, maxCycles: '-5' });
    expect(v.kind).toBe('collapsed');
    expect(v.ok).toBe(false);
    expect(v.field).toBe('최대 반복 횟수');
    expect(v.note).toContain('-5회');
    expect(v.note).toContain('0회(청산 후 만료까지 무제한 반복)');
    expect(v.note).toContain('0~100회');
    expect(recursiveEntryBlocks({ enabled: true, maxCycles: '-5' })).toBe(true);
  });

  it('음의 소수도 0 이 실리므로 같은 말을 한다 — 「정수만」이 아니다', () => {
    const v = recursiveEntryVerdict({ enabled: true, maxCycles: '-0.5' });
    expect(v.kind).toBe('collapsed');
    expect(v.note).toContain('-0.5회');
    expect(v.note).toContain('0회(청산 후 만료까지 무제한 반복)');
  });

  it('토글이 꺼져 있으면 음수를 적어도 0픽셀이다 — 폼이 0 을 고정으로 싣는다', () => {
    expect(recursiveEntryNote({ enabled: false, maxCycles: '-5' })).toBeNull();
  });

  it('★종전에 통과하던 값은 한 값도 안 바뀌었다★ — 0·1·100 은 여전히 0픽셀', () => {
    for (const raw of ['0', '1', '100', '7', 0, 100]) {
      expect(recursiveEntryNote({ enabled: true, maxCycles: raw })).toBeNull();
    }
  });

  it('★문구에 찍히는 수 = 폼이 싣는 수★ — 폼의 식을 그대로 대조한다', () => {
    // `app/scheduled-new.tsx` :: recursive ? Math.max(0, Number(recursiveMax) || 0) : 0
    const formSent = (raw: string) => Math.max(0, Number(raw) || 0);
    for (const raw of ['-5', '-0.5', '-100']) {
      const v = recursiveEntryVerdict({ enabled: true, maxCycles: raw });
      expect(v.kind).toBe('collapsed');
      expect(v.note).toContain(`${formSent(raw)}회(청산 후 만료까지 무제한 반복)`);
    }
    expect(formSent('-5')).toBe(0);
    expect(formSent('')).toBe(0);
    expect(formSent('100')).toBe(100);
  });

  it('서버거절 갈래가 먼저다 — 101·2.5 는 종전 그대로이고 두 말이 겹치지 않는다', () => {
    expect(recursiveEntryVerdict({ enabled: true, maxCycles: '101' }).kind).toBe('out_of_range');
    expect(recursiveEntryVerdict({ enabled: true, maxCycles: '2.5' }).kind).toBe('not_integer');
    for (const raw of ['101', '2.5', '100.5']) {
      expect(recursiveEntryVerdict({ enabled: true, maxCycles: raw }).note).not.toContain('무제한 반복');
    }
  });
});
