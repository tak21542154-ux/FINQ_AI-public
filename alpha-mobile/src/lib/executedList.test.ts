import { describe, it, expect } from 'vitest';
import {
  executedListView,
  EXECUTED_SHOWN_INITIAL,
  EXECUTED_SERVER_CAP,
} from './executedList';

describe('executedListView — 폰 모의투자 최근 체결(조각 ㋧′)', () => {
  it('받은 수를 모르면 아무 말도 하지 않는다 — 잘렸다고도, 전부라고도 단정하지 않는다', () => {
    const v = executedListView({ received: null, shown: EXECUTED_SHOWN_INITIAL });
    expect(v.note).toBeNull();
    expect(v.moreLabel).toBeNull();
    expect(v.take).toBe(EXECUTED_SHOWN_INITIAL);
  });

  it('받은 것이 다 보이면 문구도 버튼도 없다', () => {
    const v = executedListView({ received: 12, shown: 20 });
    expect(v.take).toBe(12);
    expect(v.note).toBeNull();
    expect(v.moreLabel).toBeNull();
    expect(v.nextShown).toBeNull();
  });

  it('37건을 받고 20줄만 그리면 잘렸다고 말하고 17건 더 보기를 낸다', () => {
    const v = executedListView({ received: 37, shown: 20 });
    expect(v.take).toBe(20);
    expect(v.note).toBe('받은 37건 중 최근 20건입니다.');
    expect(v.moreLabel).toBe('17건 더 보기');
    expect(v.nextShown).toBe(37);
  });

  it('직전의 두 배로만 늘린다 — 한 번에 끝까지 뛰지 않는다', () => {
    // 받은 것이 많으면 20 → 40 이지, 바로 전부가 아니다.
    const v = executedListView({ received: 50, shown: 20 });
    expect(v.nextShown).toBe(40);
    expect(v.moreLabel).toBe('20건 더 보기');
    const next = executedListView({ received: 50, shown: 40 });
    expect(next.nextShown).toBe(50);
    expect(next.moreLabel).toBe('10건 더 보기');
  });

  it('★§178★ 서버 하드캡(50)까지 받았으면 감춘 것이 없어도 그 사실을 말한다', () => {
    const v = executedListView({ received: EXECUTED_SERVER_CAP, shown: 999 });
    expect(v.take).toBe(EXECUTED_SERVER_CAP);
    expect(v.moreLabel).toBeNull();
    expect(v.note).toContain('최대 50건까지 받았습니다');
  });

  it('하드캡에 닿았고 아직 잘려 있으면 두 사실을 함께 말한다', () => {
    const v = executedListView({ received: EXECUTED_SERVER_CAP, shown: 20 });
    expect(v.note).toContain('받은 50건 중 최근 20건입니다.');
    expect(v.note).toContain('최대 50건까지 받았습니다');
    expect(v.moreLabel).toBe('20건 더 보기');
  });

  it('49건이면 캡 문구는 붙지 않는다 — 서버가 자른 근거가 없다', () => {
    const v = executedListView({ received: 49, shown: 49 });
    expect(v.note).toBeNull();
  });

  it('0건이면 아무 말도 덧붙이지 않는다(빈 상태 문구는 화면 몫이다)', () => {
    const v = executedListView({ received: 0, shown: 20 });
    expect(v.take).toBe(0);
    expect(v.note).toBeNull();
    expect(v.moreLabel).toBeNull();
  });

  it('이상한 값(음수·NaN)은 받은 수를 모르는 것으로 본다', () => {
    expect(executedListView({ received: -3, shown: 20 }).note).toBeNull();
    expect(executedListView({ received: Number.NaN, shown: 20 }).note).toBeNull();
  });
});
