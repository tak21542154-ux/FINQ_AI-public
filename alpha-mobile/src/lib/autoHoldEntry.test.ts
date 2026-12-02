import { describe, it, expect } from 'vitest';
import {
  autoHoldEntryBlocks,
  autoHoldEntryNote,
  autoHoldEntryVerdict,
} from './autoHoldEntry';

// 근거는 백엔드다 — `scheduled_strategy.py:114~116` 의
// first/step `ge=0.1, le=100`, scale `ge=1, le=100`. 세 칸 다 Optional 이 아니라
// `null`(=NaN 이 JSON 으로 실린 값) 도 422 다.
const ok = { enabled: true, firstPct: '3', stepPct: '3', scalePct: '30' };

describe('autoHoldEntryVerdict', () => {
  it('토글이 꺼져 있으면 칸 내용과 무관하게 정상이다 (세 칸을 안 보낸다)', () => {
    const v = autoHoldEntryVerdict({ enabled: false, firstPct: '', stepPct: '.', scalePct: '999' });
    expect(v.kind).toBe('off');
    expect(v.ok).toBe(true);
    expect(v.note).toBeNull();
  });

  it('세 칸이 정상이면 아무 말도 하지 않는다', () => {
    const v = autoHoldEntryVerdict(ok);
    expect(v.kind).toBe('runs');
    expect(v.ok).toBe(true);
    expect(v.note).toBeNull();
    expect(autoHoldEntryBlocks(ok)).toBe(false);
  });

  it('빈 칸은 막는다 — `Number("")===0` 이 실려 422 가 난다', () => {
    const v = autoHoldEntryVerdict({ ...ok, firstPct: '' });
    expect(v.kind).toBe('empty');
    expect(v.field).toBe('첫 목표가');
    expect(autoHoldEntryBlocks({ ...ok, firstPct: '' })).toBe(true);
  });

  it('공백만 있는 칸도 빈 칸이다', () => {
    expect(autoHoldEntryVerdict({ ...ok, stepPct: '   ' }).kind).toBe('empty');
  });

  it('숫자로 안 읽히면 막는다 — `Number(".")` 은 NaN 이고 JSON 은 null 로 싣는다', () => {
    const v = autoHoldEntryVerdict({ ...ok, stepPct: '.' });
    expect(v.kind).toBe('not_number');
    expect(v.field).toBe('상향 스텝');
    expect(v.note).toContain('상향 스텝');
  });

  it('매도비중 하한은 1 이다 — 0.5 는 서버가 거부한다', () => {
    const v = autoHoldEntryVerdict({ ...ok, scalePct: '0.5' });
    expect(v.kind).toBe('out_of_range');
    expect(v.field).toBe('매도비중');
    expect(v.note).toContain('1~100%');
  });

  it('첫 목표가 하한은 0.1 이라 0.5 는 통과한다 (칸마다 범위가 다르다)', () => {
    expect(autoHoldEntryVerdict({ ...ok, firstPct: '0.5' }).kind).toBe('runs');
  });

  it('100 초과는 세 칸 모두 막는다', () => {
    expect(autoHoldEntryVerdict({ ...ok, firstPct: '101' }).kind).toBe('out_of_range');
    expect(autoHoldEntryVerdict({ ...ok, scalePct: '100' }).kind).toBe('runs');
  });

  it('0 은 막는다 — 백엔드 하한 아래다', () => {
    expect(autoHoldEntryVerdict({ ...ok, firstPct: '0' }).kind).toBe('out_of_range');
  });

  it('화면 순서대로 처음 걸리는 칸 하나만 말한다', () => {
    const v = autoHoldEntryVerdict({ enabled: true, firstPct: '', stepPct: '', scalePct: '' });
    expect(v.field).toBe('첫 목표가');
  });

  it('고지는 금액·손익을 말하지 않고 무엇을 하면 되는지 말한다', () => {
    const note = autoHoldEntryNote({ ...ok, firstPct: '' }) ?? '';
    expect(note).toContain('토글을 끄세요');
    expect(note).not.toMatch(/원|수익|손실/);
  });
});
