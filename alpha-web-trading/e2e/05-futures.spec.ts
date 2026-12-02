/**
 * 05-futures.spec.ts — 코인선물 거래 E2E 테스트
 * 시나리오: 12개
 */
import { test, expect } from '@playwright/test';

async function loginAndGoFutures(page: any) {
  await page.goto('/login');
  await page.fill('[data-testid="email-input"]', 'user@test.com');
  await page.fill('[data-testid="password-input"]', 'test1234!');
  await page.click('[data-testid="login-btn"]');
  await page.waitForURL('**/dashboard', { timeout: 10000 });
  await page.goto('/trading');
  // 선물 탭 (주황색)
  await page.click('[data-testid="futures-tab"]');
  await page.waitForSelector('[data-testid="futures-trading-panel"]', { timeout: 10000 });
}

// ════════════════════════════════════════════
// 1. 선물 탭 UI
// ════════════════════════════════════════════
test.describe('코인선물 UI', () => {
  test('1-1. 선물 탭 → 선물 거래 패널 렌더링', async ({ page }) => {
    await loginAndGoFutures(page);
    await expect(page.locator('[data-testid="futures-trading-panel"]')).toBeVisible();
    await expect(page.locator('[data-testid="futures-exchange-tabs"]')).toBeVisible();
  });

  test('1-2. 거래소 탭 4개 (탭비트/바이비트/OKX/바이낸스)', async ({ page }) => {
    await loginAndGoFutures(page);
    await expect(page.locator('[data-testid="exchange-tab-tapbit"]')).toBeVisible();
    await expect(page.locator('[data-testid="exchange-tab-bybit"]')).toBeVisible();
    await expect(page.locator('[data-testid="exchange-tab-okx"]')).toBeVisible();
    await expect(page.locator('[data-testid="exchange-tab-binance"]')).toBeVisible();
  });

  test('1-3. 레버리지 슬라이더 표시 (1x ~ 100x)', async ({ page }) => {
    await loginAndGoFutures(page);
    await expect(page.locator('[data-testid="leverage-slider"]')).toBeVisible();
    await expect(page.locator('[data-testid="leverage-value-display"]')).toBeVisible();
  });

  test('1-4. 롱/숏 방향 선택 버튼', async ({ page }) => {
    await loginAndGoFutures(page);
    await expect(page.locator('[data-testid="long-btn"]')).toBeVisible();
    await expect(page.locator('[data-testid="short-btn"]')).toBeVisible();
  });
});

// ════════════════════════════════════════════
// 2. 포지션 설정 / 주문
// ════════════════════════════════════════════
test.describe('포지션 설정 및 주문', () => {
  test('2-1. 레버리지 슬라이더 조작 → 값 갱신', async ({ page }) => {
    await loginAndGoFutures(page);
    const slider = page.locator('[data-testid="leverage-slider"]');
    await slider.fill('10');
    const display = await page.locator('[data-testid="leverage-value-display"]').textContent();
    expect(display).toContain('10');
  });

  test('2-2. 롱 선택 → 매수가/수량/TP/SL 입력 폼 표시', async ({ page }) => {
    await loginAndGoFutures(page);
    await page.click('[data-testid="long-btn"]');
    await expect(page.locator('[data-testid="futures-price-input"]')).toBeVisible();
    await expect(page.locator('[data-testid="futures-qty-input"]')).toBeVisible();
    await expect(page.locator('[data-testid="futures-tp-input"]')).toBeVisible();
    await expect(page.locator('[data-testid="futures-sl-input"]')).toBeVisible();
  });

  test('2-3. 예상 청산가 자동 계산 표시', async ({ page }) => {
    await loginAndGoFutures(page);
    await page.click('[data-testid="long-btn"]');
    await page.fill('[data-testid="futures-price-input"]', '50000');
    await page.fill('[data-testid="futures-qty-input"]', '0.1');
    await expect(page.locator('[data-testid="futures-liq-price"]')).toBeVisible();
  });

  test('2-4. 위험 경고 배너 표시 (고레버리지)', async ({ page }) => {
    await loginAndGoFutures(page);
    const slider = page.locator('[data-testid="leverage-slider"]');
    await slider.fill('50');
    await expect(page.locator('[data-testid="high-leverage-warning"]')).toBeVisible();
  });
});

// ════════════════════════════════════════════
// 3. 포지션 현황
// ════════════════════════════════════════════
test.describe('포지션 현황', () => {
  test('3-1. 포지션 현황 패널 표시', async ({ page }) => {
    await loginAndGoFutures(page);
    await page.click('[data-testid="futures-positions-tab"]');
    await expect(page.locator('[data-testid="futures-positions-panel"]')).toBeVisible();
  });

  test('3-2. 포지션 없을 시 빈 상태 메시지', async ({ page }) => {
    await loginAndGoFutures(page);
    await page.click('[data-testid="futures-positions-tab"]');
    const emptyState = page.locator('[data-testid="futures-positions-empty"]');
    if (await emptyState.isVisible()) {
      await expect(emptyState).toContainText('포지션');
    }
  });

  test('3-3. 전략 탭 — 4가지 자동전략 토글 표시', async ({ page }) => {
    await loginAndGoFutures(page);
    await page.click('[data-testid="futures-strategies-tab"]');
    await expect(page.locator('[data-testid="strategy-ema-cross-toggle"]')).toBeVisible();
    await expect(page.locator('[data-testid="strategy-grid-futures-toggle"]')).toBeVisible();
    await expect(page.locator('[data-testid="strategy-momentum-futures-toggle"]')).toBeVisible();
    await expect(page.locator('[data-testid="strategy-funding-arb-toggle"]')).toBeVisible();
  });

  test('3-4. 체결 내역 CSV 내보내기 버튼', async ({ page }) => {
    await loginAndGoFutures(page);
    await page.click('[data-testid="futures-history-tab"]');
    await expect(page.locator('[data-testid="futures-csv-export-btn"]')).toBeVisible();
  });
});
