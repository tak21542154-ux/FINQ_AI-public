import { describe, it, expect } from 'vitest';
import {
  GLOBAL_ERROR_TITLE,
  GLOBAL_ERROR_REPORT_NOTE,
  ignoreGlobalErrorReason,
  globalErrorNotice,
  createNoticeGate,
} from './globalErrorNotice';

describe('ignoreGlobalErrorReason — 고객이 겪은 실패가 아닌 것만 거른다', () => {
  it('우리가 일부러 끊은 요청(AbortError)은 알리지 않는다', () => {
    const err = new Error('Aborted');
    err.name = 'AbortError';
    expect(ignoreGlobalErrorReason(err)).toBe('aborted');
  });

  it('런타임이 쓴 취소 문장도 거른다', () => {
    expect(ignoreGlobalErrorReason(new Error('The operation was aborted.'))).toBe('aborted');
    expect(ignoreGlobalErrorReason(new Error('The user aborted a request.'))).toBe('aborted');
  });

  it('★서버가 준 「중단되었습니다」는 삼키지 않는다★ 진짜 실패다', () => {
    expect(ignoreGlobalErrorReason(new Error('주문이 중단되었습니다'))).toBeNull();
    expect(ignoreGlobalErrorReason(new Error('전략 실행이 aborted 되어 실패'))).toBeNull();
  });

  it('보통의 실패는 알린다', () => {
    expect(ignoreGlobalErrorReason(new Error('Network request failed'))).toBeNull();
    expect(ignoreGlobalErrorReason('그냥 문자열')).toBeNull();
    expect(ignoreGlobalErrorReason(null)).toBeNull();
  });
});

describe('globalErrorNotice — 무엇을 말할지', () => {
  it('사유가 있으면 제목 뒤에 붙인다', () => {
    const n = globalErrorNotice(new Error('잔고를 불러오지 못했습니다'));
    expect(n).not.toBeNull();
    expect(n!.text).toBe(`${GLOBAL_ERROR_TITLE} — 잔고를 불러오지 못했습니다`);
    expect(n!.key).toBe('잔고를 불러오지 못했습니다');
  });

  it('★사유를 못 뽑으면 지어내지 않는다(§178)★ 제목만 적는다', () => {
    const n = globalErrorNotice({});
    expect(n).not.toBeNull();
    expect(n!.text).toBe(GLOBAL_ERROR_TITLE);
    expect(n!.text).not.toMatch(/알 수 없/);
    expect(n!.key).toBe(GLOBAL_ERROR_TITLE);
  });

  it('★접수되었다고 말하지 않는다(§178)★ 보내는 코드가 없다', () => {
    const n = globalErrorNotice(new Error('아무거나'));
    expect(n!.warning).toBe(GLOBAL_ERROR_REPORT_NOTE);
    expect(n!.warning).toMatch(/자동으로 접수되지 않습니다/);
    expect(n!.warning).not.toMatch(/접수되었습니다/);
  });

  it('★고객이 실제로 갈 수 있는 곳을 가리킨다★ 폰의 게시판 경로', () => {
    expect(GLOBAL_ERROR_REPORT_NOTE).toContain('설정 › 고객 지원 › 「오류신고·건의」');
  });

  it('★PC 와 제목이 한 벌★ 같은 사고를 기기마다 다르게 부르지 않는다', () => {
    // alpha-desktop/src/lib/globalErrorNotice.ts 의 GLOBAL_ERROR_TITLE 과 같은 문장.
    expect(GLOBAL_ERROR_TITLE).toBe('작업 중 오류가 나서 멈췄습니다');
  });

  it('★매매가 멈췄다고도 멀쩡하다고도 단정하지 않는다★', () => {
    const n = globalErrorNotice(new Error('무언가'));
    expect(n!.text + n!.warning).not.toMatch(/안심|매매가 멈췄|모두 중지/);
  });

  it('거를 오류에는 아무 말도 안 한다', () => {
    const err = new Error('x');
    err.name = 'AbortError';
    expect(globalErrorNotice(err)).toBeNull();
  });
});

describe('createNoticeGate — 되풀이를 묶는다(삼키는 것이 아니라 미룬다)', () => {
  it('같은 사유는 냉각시간 안에 한 번만', () => {
    const gate = createNoticeGate(60_000, 0);
    expect(gate('a', 0)).toBe(true);
    expect(gate('a', 30_000)).toBe(false);
    expect(gate('a', 60_000)).toBe(true);
  });

  it('서로 다른 사유도 너무 촘촘하면 미룬다', () => {
    const gate = createNoticeGate(60_000, 2_000);
    expect(gate('a', 0)).toBe(true);
    expect(gate('b', 500)).toBe(false);
    expect(gate('b', 2_000)).toBe(true);
  });

  it('시간이 지나면 같은 사유도 다시 뜬다 — 이어지는 문제를 감추지 않는다', () => {
    const gate = createNoticeGate(10_000, 0);
    expect(gate('a', 0)).toBe(true);
    expect(gate('a', 5_000)).toBe(false);
    expect(gate('a', 11_000)).toBe(true);
  });

  it('열쇠가 무한정 쌓이지 않는다', () => {
    const gate = createNoticeGate(1_000, 0);
    for (let i = 0; i < 60; i++) gate(`k${i}`, i);
    // 오래된 것이 버려진 뒤에도 판단은 그대로다.
    expect(gate('k0', 100_000)).toBe(true);
  });
});
