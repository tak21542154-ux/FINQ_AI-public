import { describe, it, expect } from 'vitest';
import { holdingSideLabel, isShortSide } from './holdingPositionSide';

describe('holdingSideLabel — 보유 줄의 진입 방향', () => {
  it('매도 진입(숏)은 그렇게 적는다 — 롱처럼 보이면 반대로 읽는다', () => {
    expect(holdingSideLabel('short')).toBe('매도 진입(숏)');
    expect(isShortSide('short')).toBe(true);
  });

  it('매수 진입도 적는다', () => {
    expect(holdingSideLabel('long')).toBe('매수 진입');
    expect(isShortSide('long')).toBe(false);
  });

  it('방향이 없는 줄(주식·코인 현물·DB 누적)에는 아무 말도 안 한다', () => {
    expect(holdingSideLabel(undefined)).toBeNull();
    expect(holdingSideLabel(null)).toBeNull();
    expect(isShortSide(undefined)).toBe(false);
  });

  it('모르는 말은 방향을 지어내지 않는다', () => {
    expect(holdingSideLabel('01')).toBeNull();
    expect(holdingSideLabel('sell')).toBeNull();  // 서버가 이미 short 로 옮겨 준다
    expect(holdingSideLabel(2)).toBeNull();
    expect(holdingSideLabel({})).toBeNull();
  });

  it('공백·대문자는 같은 말로 본다', () => {
    expect(holdingSideLabel(' SHORT ')).toBe('매도 진입(숏)');
    expect(holdingSideLabel('Long')).toBe('매수 진입');
  });
});
