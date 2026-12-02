import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  OPEN_ORDERS_AUTO_REFRESH_HINT,
  OPEN_ORDERS_MIN_GAP_MS,
  OPEN_ORDERS_REFRESH_MS,
  shouldAutoRefreshOpenOrders,
} from './openOrdersAutoRefresh';

const NOW = new Date(2026, 8, 18, 10, 30, 0).getTime();

describe('shouldAutoRefreshOpenOrders — 방금 물어본 회만 막는다', () => {
  it('한 번도 안 물어봤으면 묻는다', () => {
    expect(shouldAutoRefreshOpenOrders(null, NOW)).toBe(true);
  });

  it('★화면이 뜨는 순간 두 번 나가지 않는다★ 방금 물어봤으면 건너뛴다', () => {
    expect(shouldAutoRefreshOpenOrders(NOW - 10, NOW)).toBe(false);
    expect(shouldAutoRefreshOpenOrders(NOW - (OPEN_ORDERS_MIN_GAP_MS - 1), NOW)).toBe(false);
  });

  it('최소 간격을 넘겼으면 묻는다 — 주기(15초)는 늘 이 간격보다 길다', () => {
    expect(shouldAutoRefreshOpenOrders(NOW - OPEN_ORDERS_MIN_GAP_MS, NOW)).toBe(true);
    expect(shouldAutoRefreshOpenOrders(NOW - OPEN_ORDERS_REFRESH_MS, NOW)).toBe(true);
    expect(OPEN_ORDERS_REFRESH_MS).toBeGreaterThan(OPEN_ORDERS_MIN_GAP_MS);
  });

  it('★막는 것이 칸을 영영 얼리면 안 된다★ 시계가 뒤로 점프해도 묻는다', () => {
    expect(shouldAutoRefreshOpenOrders(NOW + 60_000, NOW)).toBe(true);
  });

  it('못 읽는 값은 «안 물어본 것» 으로 본다 — 지어낸 간격으로 조회를 막지 않는다', () => {
    expect(shouldAutoRefreshOpenOrders(0, NOW)).toBe(true);
    expect(shouldAutoRefreshOpenOrders(Number.NaN, NOW)).toBe(true);
    expect(shouldAutoRefreshOpenOrders(NOW - 10, Number.NaN)).toBe(true);
  });
});

describe('주기 — 새로 정한 수가 아니라 이미 쓰이던 수다', () => {
  it('★같은 엔드포인트를 부르는 다른 세 자리와 같은 15초다★', () => {
    expect(OPEN_ORDERS_REFRESH_MS).toBe(15_000);
    // 폰 「인스턴스」 탭 카드가 같은 라우트를 그 주기로 두드린다.
    const instances = readFileSync('app/(tabs)/instances.tsx', 'utf-8');
    expect(instances).toContain('useFocusInterval(() => { void loadOpenOrders(); }, 15000)');
  });

  it('★뒷문장의 수는 상수에서 나온다★ 손으로 적으면 주기를 바꿔도 글자가 남는다', () => {
    expect(OPEN_ORDERS_AUTO_REFRESH_HINT).toContain('15초');
    expect(OPEN_ORDERS_AUTO_REFRESH_HINT).toContain('화면을 떠나면 멈춥니다');
  });
});

describe('주문 화면이 실제로 이 한 벌을 쓴다', () => {
  const order = readFileSync('app/order.tsx', 'utf-8');

  it('★주기·최소간격을 화면이 따로 적지 않는다★', () => {
    // 경로는 정규식으로 본다 — 여기에 import 문을 그대로 적으면 `check_all.py` 의
    // 「import 누락」 파수꾼이 이 시험 파일에서 그 경로를 찾으려 든다.
    expect(order).toMatch(/from '\.\.\/src\/lib\/openOrdersAutoRefresh'/);
    expect(order).toContain('useFocusInterval(() => {');
    expect(order).toContain('shouldAutoRefreshOpenOrders(openOrdersAskedAt.current, Date.now())');
    expect(order).toContain('}, OPEN_ORDERS_REFRESH_MS);');
  });

  it('★위 「미체결」 표는 여전히 스스로 갱신되지 않는다★ [취소]·[정정]·[전량] 이 걸린 표다', () => {
    // `loadPending` 을 도는 타이머가 이 화면에 0줄이어야 한다.
    expect(order).not.toContain('useFocusInterval(loadPending');
    expect(order).not.toContain('void loadPending()');
    expect(order).not.toMatch(/setInterval\s*\(\s*[^)]*loadPending/);
  });
});
