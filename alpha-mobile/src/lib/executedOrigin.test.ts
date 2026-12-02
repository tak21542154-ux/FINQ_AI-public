import { describe, it, expect } from 'vitest';
import {
  executedOrigin,
  executedOriginNote,
  EXECUTED_ORIGIN_NOTE,
} from './executedOrigin';
import { FILL_ACCOUNT_LIVE_NOTE, FILL_ACCOUNT_PAPER_NOTE } from './fillAccountTag';

describe('executedOrigin — 체결 한 줄의 출처 뱃지', () => {
  it('모의 인스턴스 체결은 「모의 · 이름」이고 실계좌 색이 아니다', () => {
    const o = executedOrigin({ source: 'instance', instance_name: '테스트봇', is_mock: true });
    expect(o).toEqual({ text: '모의 · 테스트봇', live: false, note: FILL_ACCOUNT_PAPER_NOTE });
  });

  it('실계좌 인스턴스 체결은 「실계좌 · 이름」이고 돈이 움직였다고 적는다', () => {
    const o = executedOrigin({ source: 'instance', instance_name: '메인', is_mock: false });
    expect(o).toEqual({ text: '실계좌 · 메인', live: true, note: FILL_ACCOUNT_LIVE_NOTE });
  });

  it('계좌 이름이 없으면 뱃지 글자만 남는다', () => {
    expect(executedOrigin({ source: 'instance', is_mock: false })?.text).toBe('실계좌');
  });

  it('★단정하지 않는다★ 인스턴스인데 is_mock 이 없으면 「인스턴스」까지만 말한다', () => {
    const o = executedOrigin({ source: 'instance', instance_name: 'A', is_mock: null });
    expect(o).toEqual({ text: '인스턴스 · A', live: false, note: null });
  });

  it('★DB 장부 줄은 아무것도 그리지 않는다★ 실계좌라고 부르지 않는다', () => {
    expect(executedOrigin({ source: 'account', is_mock: null })).toBeNull();
  });

  it('★구버전 백엔드(칸 자체가 없음)는 고치기 전 그대로다★', () => {
    expect(executedOrigin({})).toBeNull();
    expect(executedOrigin(null)).toBeNull();
    expect(executedOrigin(undefined)).toBeNull();
  });

  it('출처가 instance 가 아니면 is_mock 이 실려 있어도 단정하지 않는다', () => {
    expect(executedOrigin({ source: 'account', is_mock: false })).toBeNull();
  });
});

describe('executedOriginNote — 표시 없는 줄의 뜻', () => {
  const inst = { source: 'instance', is_mock: true };
  const db = { source: 'account', is_mock: null };

  it('뱃지 붙은 줄과 안 붙은 줄이 둘 다 있을 때만 낸다', () => {
    expect(executedOriginNote([inst, db])).toBe(EXECUTED_ORIGIN_NOTE);
  });

  it('★한 줄도 안 붙었으면 말하지 않는다★ 찾을 표시가 없다', () => {
    expect(executedOriginNote([db, db])).toBeNull();
    expect(executedOriginNote([{}, {}])).toBeNull();
  });

  it('★전부 붙었으면 말하지 않는다★ 설명할 «표시 없는 줄» 이 없다', () => {
    expect(executedOriginNote([inst, { source: 'instance', is_mock: false }])).toBeNull();
  });

  it('빈 표·없는 값에는 아무 말도 하지 않는다', () => {
    expect(executedOriginNote([])).toBeNull();
    expect(executedOriginNote(null)).toBeNull();
    expect(executedOriginNote(undefined)).toBeNull();
  });

  it('문장이 «없음 = 실계좌» 로 읽히지 않게 못박는다', () => {
    expect(EXECUTED_ORIGIN_NOTE).toContain('실계좌라는 뜻이 아닙니다');
  });
});
