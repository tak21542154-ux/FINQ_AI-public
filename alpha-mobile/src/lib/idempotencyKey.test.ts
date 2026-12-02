import { describe, it, expect } from 'vitest';
import { newIdempotencyKey, MIN_KEY_LEN } from './idempotencyKey';

describe('newIdempotencyKey', () => {
  it('서버가 받아 주는 길이를 넘는다 — 짧으면 서버가 «없는 키»로 버린다', () => {
    expect(newIdempotencyKey().length).toBeGreaterThanOrEqual(MIN_KEY_LEN);
    // 서버 상한(128)도 넘지 않는다
    expect(newIdempotencyKey().length).toBeLessThanOrEqual(128);
  });

  it('난수·시각이 통째로 굳어 있어도 그 자리를 «지어내지» 않는다(같은 값이 나온다)', () => {
    const a = newIdempotencyKey(() => 0, () => 0);
    const b = newIdempotencyKey(() => 0, () => 0);
    expect(a).toBe(b);          // 순수 함수임을 못박는다
  });

  it('같은 ms 라도 난수가 다르면 갈린다 — 두 사람의 가입이 한 키로 묶이면 안 된다', () => {
    let n = 0;
    const seq = () => [0.1, 0.9, 0.4, 0.7][n++ % 4];
    const a = newIdempotencyKey(seq, () => 1_700_000_000_000);
    const b = newIdempotencyKey(seq, () => 1_700_000_000_000);
    expect(a).not.toBe(b);
  });

  it('URL·JSON 에 그대로 실을 수 있는 글자만 쓴다', () => {
    for (let i = 0; i < 50; i++) {
      expect(newIdempotencyKey()).toMatch(/^sg-[0-9a-z]+-[0-9a-z]+$/);
    }
  });
});
