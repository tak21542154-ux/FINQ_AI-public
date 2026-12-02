/**
 * cryptoKrwTick(폰) — 원화 코인 호가 단위 (BACKLOG ⓡ-1ᵇ¹ᵇ‴ᵇ)
 *
 * ★이 테스트가 못박는 것★ 표가 PC(`alpha-desktop/src/lib/cryptoKrwTick.ts`) 와
 * **한 값도 다르지 않은가**다. 같은 사실을 기기마다 다르게 말하면, 폰 모의에서
 * 「맞다」던 값이 PC 주문 패널에서 「안 맞다」가 된다.
 */
import { describe, it, expect } from 'vitest';
import {
  CRYPTO_KRW_TICK_ABOVE,
  CRYPTO_KRW_TICK_TABLE,
  ceilToCryptoKrwTick,
  cryptoKrwAmountLabel,
  cryptoKrwTickSize,
  floorToCryptoKrwTick,
  isOnCryptoKrwTick,
} from './cryptoKrwTick';

describe('표 — PC 와 같은 값인가', () => {
  it('업비트 원화 마켓 9개 대역 + 그 위', () => {
    expect(CRYPTO_KRW_TICK_TABLE).toEqual([
      [1, 0.0001],
      [10, 0.001],
      [100, 0.01],
      [1_000, 0.1],
      [10_000, 1],
      [100_000, 10],
      [500_000, 50],
      [1_000_000, 100],
      [2_000_000, 500],
    ]);
    expect(CRYPTO_KRW_TICK_ABOVE).toBe(1_000);
  });
});

describe('cryptoKrwTickSize — 가격대별 단위', () => {
  it('대역 경계는 «미만» 이다', () => {
    expect(cryptoKrwTickSize(0.5)).toBe(0.0001);
    expect(cryptoKrwTickSize(1)).toBe(0.001);
    expect(cryptoKrwTickSize(999)).toBe(0.1);
    expect(cryptoKrwTickSize(1_000)).toBe(1);
    expect(cryptoKrwTickSize(9_999)).toBe(1);
    expect(cryptoKrwTickSize(10_000)).toBe(10);
    expect(cryptoKrwTickSize(500_000)).toBe(100);
    expect(cryptoKrwTickSize(2_000_000)).toBe(1_000);
    expect(cryptoKrwTickSize(85_000_000)).toBe(1_000);
  });

  it('말이 안 되는 값이면 가장 작은 단위', () => {
    expect(cryptoKrwTickSize(0)).toBe(0.0001);
    expect(cryptoKrwTickSize(-1)).toBe(0.0001);
    expect(cryptoKrwTickSize(Number.NaN)).toBe(0.0001);
  });
});

describe('isOnCryptoKrwTick — 호가 위에 올라 있는가', () => {
  it('맞는 값', () => {
    expect(isOnCryptoKrwTick(85_000_000)).toBe(true);
    expect(isOnCryptoKrwTick(4_321)).toBe(true);
    expect(isOnCryptoKrwTick(500.1)).toBe(true);
    expect(isOnCryptoKrwTick(0.0002)).toBe(true);
  });

  it('어긋난 값', () => {
    expect(isOnCryptoKrwTick(85_000_123)).toBe(false);
    expect(isOnCryptoKrwTick(4_321.5)).toBe(false);
    expect(isOnCryptoKrwTick(500.15)).toBe(false);
  });

  it('★0.0001원보다 잘게 친 값은 어느 칸에도 못 올라간다★', () => {
    expect(isOnCryptoKrwTick(0.00005)).toBe(false);
  });

  it('0·음수·NaN 은 false', () => {
    expect(isOnCryptoKrwTick(0)).toBe(false);
    expect(isOnCryptoKrwTick(-1)).toBe(false);
    expect(isOnCryptoKrwTick(Number.NaN)).toBe(false);
  });
});

describe('floor/ceil — 부동소수로 한 칸 새지 않는다', () => {
  it('큰 값', () => {
    expect(floorToCryptoKrwTick(85_000_123)).toBe(85_000_000);
    expect(ceilToCryptoKrwTick(85_000_123)).toBe(85_001_000);
  });

  it('★0.1원 대역★ `Math.floor(100.1 / 0.1) * 0.1` 이 100 이 되는 자리다', () => {
    expect(floorToCryptoKrwTick(100.1)).toBe(100.1);
    expect(ceilToCryptoKrwTick(100.1)).toBe(100.1);
    expect(floorToCryptoKrwTick(100.15)).toBe(100.1);
    expect(ceilToCryptoKrwTick(100.15)).toBe(100.2);
  });

  it('가장 낮은 대역 아래로는 0 으로 내려간다(주문가가 아니다)', () => {
    expect(floorToCryptoKrwTick(0.00005)).toBe(0);
    expect(ceilToCryptoKrwTick(0.00005)).toBe(0.0001);
  });

  it('말이 안 되는 값은 0', () => {
    expect(floorToCryptoKrwTick(0)).toBe(0);
    expect(ceilToCryptoKrwTick(-3)).toBe(0);
  });
});

describe('cryptoKrwAmountLabel — 소수부를 반올림해 되읽지 않는다', () => {
  it('0.0001 을 「0」으로 적지 않는다', () => {
    expect(cryptoKrwAmountLabel(0.0001)).toBe('0.0001');
    expect(cryptoKrwAmountLabel(0.1)).toBe('0.1');
  });

  it('정수는 천 단위로 끊는다', () => {
    expect(cryptoKrwAmountLabel(85_000_000)).toBe('85,000,000');
    expect(cryptoKrwAmountLabel(1_000)).toBe('1,000');
  });

  it('정수부와 소수부를 둘 다 지킨다', () => {
    expect(cryptoKrwAmountLabel(85_000_123.5)).toBe('85,000,123.5');
  });
});
