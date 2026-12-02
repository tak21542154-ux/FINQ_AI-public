import { describe, it, expect } from 'vitest';
import {
  krxTickSize,
  isOnKrxTick,
  floorToKrxTick,
  ceilToKrxTick,
  stepKrxPrice,
  krxTickHintText,
  krxOffTickWarningText,
} from './krxTick';

describe('krxTickSize — KRX 2023-01 개편 단일 체계', () => {
  it('대역별 호가 단위', () => {
    expect(krxTickSize(1_999)).toBe(1);
    expect(krxTickSize(2_000)).toBe(5);
    expect(krxTickSize(4_999)).toBe(5);
    expect(krxTickSize(5_000)).toBe(10);
    expect(krxTickSize(19_999)).toBe(10);
    expect(krxTickSize(20_000)).toBe(50);
    expect(krxTickSize(49_999)).toBe(50);
    expect(krxTickSize(50_000)).toBe(100);
    expect(krxTickSize(199_999)).toBe(100);
    expect(krxTickSize(200_000)).toBe(500);
    expect(krxTickSize(499_999)).toBe(500);
    expect(krxTickSize(500_000)).toBe(1_000);
  });
  it('★PC·백엔드와 같은 표다★ 세 곳이 다르면 모의와 실전이 어긋난다', () => {
    // alpha-desktop/src/lib/krxTick.ts · alpha-backend/app/engine/paper_fill.py:55
    expect([1_999, 4_999, 19_999, 49_999, 199_999, 499_999, 500_000].map(krxTickSize)).toEqual([
      1, 5, 10, 50, 100, 500, 1_000,
    ]);
  });
  it('말이 안 되는 값이면 가장 작은 단위다', () => {
    expect(krxTickSize(0)).toBe(1);
    expect(krxTickSize(-5)).toBe(1);
    expect(krxTickSize(Number.NaN)).toBe(1);
  });
});

describe('isOnKrxTick', () => {
  it('호가 위에 올라 있는지', () => {
    expect(isOnKrxTick(70_100)).toBe(true);
    expect(isOnKrxTick(70_010)).toBe(false);
  });
  it('주문가는 원 단위 정수다 — 소수는 호가 위가 아니다', () => {
    expect(isOnKrxTick(70_100.5)).toBe(false);
  });
});

describe('floorToKrxTick / ceilToKrxTick', () => {
  it('가까운 호가 둘', () => {
    expect(floorToKrxTick(70_010)).toBe(70_000);
    expect(ceilToKrxTick(70_010)).toBe(70_100);
  });
  it('대역 아래로 새지 않는다', () => {
    expect(floorToKrxTick(20_000)).toBe(20_000);
  });
});

describe('stepKrxPrice', () => {
  it('한 걸음은 그 가격대의 호가 한 칸이다', () => {
    expect(stepKrxPrice(1_500, 1)).toBe(1_501);
    expect(stepKrxPrice(70_000, 1)).toBe(70_100);
  });
  it('★대역 경계에서 칸을 건너뛰지 않는다★', () => {
    expect(stepKrxPrice(20_000, -1)).toBe(19_990);
    expect(stepKrxPrice(50_000, -1)).toBe(49_950);
  });
  it('어긋난 값은 가는 방향의 가장 가까운 호가에 붙인다(두 걸음 가지 않는다)', () => {
    expect(stepKrxPrice(70_155, 1)).toBe(70_200);
    expect(stepKrxPrice(70_155, -1)).toBe(70_100);
  });
  it('0 이하는 건드리지 않는다', () => {
    expect(stepKrxPrice(0, 1)).toBe(0);
    expect(stepKrxPrice(-3, -1)).toBe(-3);
  });

  // ★BACKLOG ⓡ-1ᵇ¹ᵃ′★ 종전에는 맨 앞에서 `Math.floor(price)` 를 해, 소수를 자른
  // 값이 «호가 위» 에 서면 거기서 **한 칸 더** 움직였다. 소수는 어긋난 값이므로
  // 가는 방향의 가장 가까운 호가에 «붙이기만» 해야 한다.
  it('★소수는 가장 가까운 호가에 붙이기만 한다★ 지나쳐 한 칸 더 가지 않는다', () => {
    expect(stepKrxPrice(1_500.5, -1)).toBe(1_500) // 종전 1,499 — 한 칸 지나쳤다
    expect(stepKrxPrice(1_500.5, 1)).toBe(1_501);
    expect(stepKrxPrice(70_000.5, -1)).toBe(70_000) // 종전 69,900 — 한 칸 지나쳤다
    expect(stepKrxPrice(70_000.5, 1)).toBe(70_100);
  });

  it('호가 위가 아닌 소수는 종전대로 양쪽 가장 가까운 호가로 간다', () => {
    expect(stepKrxPrice(70_050.5, -1)).toBe(70_000);
    expect(stepKrxPrice(70_050.5, 1)).toBe(70_100);
  });

  it('한 걸음의 결과는 언제나 호가 위의 정수다', () => {
    for (const p of [1_500.5, 70_000.5, 70_050.5, 19_999.9, 2_000.4]) {
      for (const dir of [1, -1] as const) {
        const next = stepKrxPrice(p, dir);
        expect(Number.isInteger(next)).toBe(true);
        expect(isOnKrxTick(next)).toBe(true);
      }
    }
  });
});

describe('krxTickHintText / krxOffTickWarningText — ★PC 와 한 벌의 문장★', () => {
  it('호가 단위를 적는다', () => {
    expect(krxTickHintText(70_000)).toBe('이 가격대의 호가 단위: 100원');
    expect(krxTickHintText(0)).toBeNull();
  });
  it('맞으면 아무 말도 하지 않는다', () => {
    expect(krxOffTickWarningText(70_100)).toBeNull();
  });
  it('어긋나면 가까운 호가를 둘 다 적고, 막지는 않는다고 말한다', () => {
    const w = krxOffTickWarningText(70_010)!;
    expect(w).toContain('70,010원은 국내주식 호가 단위(100원)에 맞지 않습니다');
    expect(w).toContain('70,000원 또는 70,100원이 가까운 호가입니다');
    expect(w).toContain('ETF·ETN 등은 호가 단위가 달라 전송을 막지는 않습니다');
  });

  // ★BACKLOG ⓡ-1ᵇ¹ᵃ′ — 옛 계약을 뒤집는다★ 종전에는 정수가 아니면 `null` 이라
  // 화면이 **아무 말도 하지 않았다.** 그런데 가격 칸은 소수를 받는다(PC
  // `parseOrderPriceInput`, 폰 `sanitizePriceInput`). 국내주식 주문가가 원 단위
  // 정수라는 것은 우리가 «아는 사실» 이므로 침묵할 이유가 없다.
  it('★소수에도 말을 한다★ 종전에는 한 마디도 안 했다', () => {
    const w = krxOffTickWarningText(1_500.5)!
    expect(w).toContain('1,500.5원');
    expect(w).toContain('원 단위');
    expect(w).toContain('1,500원 또는 1,501원이 가까운 호가입니다');
    expect(w).toContain('막지는 않습니다');
  });

  it('되읽는 숫자를 반올림하지 않는다(§178) — 고객이 넣지 않은 값을 만들지 않는다', () => {
    expect(krxOffTickWarningText(70_150.7891)).toContain('70,150.7891원');
  });

  it('1원 미만이면 아래쪽 호가가 없으므로 위쪽 하나만 적는다', () => {
    const w = krxOffTickWarningText(0.5)!
    expect(w).toContain('1원이 가장 가까운 호가입니다');
    expect(w).not.toContain('0원');
  });
});
