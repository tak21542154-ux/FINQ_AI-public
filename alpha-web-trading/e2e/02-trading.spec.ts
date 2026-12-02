/**
 * 02-trading.spec.ts — 메인 트레이딩 화면 / 호가창 / 차트 / 주문 E2E 테스트
 * 시나리오: 15개
 */
import { test, expect } from '@playwright/test';

async function loginAndGoTrading(page: any) {
  await page.goto('/login');
  await page.fill('[data-testid="email-input"]', 'user@test.com');
  await page.fill('[data-testid="password-input"]', 'test1234!');
  await page.click('[data-testid="login-btn"]');
  await page.waitForURL('**/dashboard', { timeout: 10000 });
  await page.goto('/trading');
  await page.waitForSelector('[data-testid="trading-screen"]', { timeout: 10000 });
}

// ════════════════════════════════════════════
// 1. 트레이딩 화면 레이아웃
// ════════════════════════════════════════════
test.describe('트레이딩 화면 레이아웃', () => {
  test('1-1. 9영역 트레이딩 UI 렌더링', async ({ page }) => {
    await loginAndGoTrading(page);
    await expect(page.locator('[data-testid="trading-screen"]')).toBeVisible();
    await expect(page.locator('[data-testid="order-book-panel"]')).toBeVisible();
    await expect(page.locator('[data-testid="chart-panel"]')).toBeVisible();
    await expect(page.locator('[data-testid="portfolio-panel"]')).toBeVisible();
    await expect(page.locator('[data-testid="strategy-panel"]')).toBeVisible();
  });

  test('1-2. 상단 종목 검색 바 표시', async ({ page }) => {
    await loginAndGoTrading(page);
    await expect(page.locator('[data-testid="stock-search-input"]')).toBeVisible();
  });

  test('1-3. 인스턴스 탭바 렌더링', async ({ page }) => {
    await loginAndGoTrading(page);
    await expect(page.locator('[data-testid="instance-tab-bar"]')).toBeVisible();
    await expect(page.locator('[data-testid="add-instance-btn"]')).toBeVisible();
  });
});

// ════════════════════════════════════════════
// 2. 종목 검색 / 호가창
// ════════════════════════════════════════════
test.describe('종목 검색 및 호가창', () => {
  test('2-1. 종목 코드 입력 시 자동완성 표시', async ({ page }) => {
    await loginAndGoTrading(page);
    await page.fill('[data-testid="stock-search-input"]', '삼성');
    await expect(page.locator('[data-testid="stock-autocomplete-list"]')).toBeVisible();
  });

  test('2-2. 종목 선택 시 호가창 갱신', async ({ page }) => {
    await loginAndGoTrading(page);
    await page.fill('[data-testid="stock-search-input"]', '005930');
    await page.click('[data-testid="stock-autocomplete-item"]:first-child');
    await expect(page.locator('[data-testid="order-book-ask-1"]')).toBeVisible();
    await expect(page.locator('[data-testid="order-book-bid-1"]')).toBeVisible();
  });

  test('2-3. 호가 10단계 표시', async ({ page }) => {
    await loginAndGoTrading(page);
    await page.fill('[data-testid="stock-search-input"]', '005930');
    await page.click('[data-testid="stock-autocomplete-item"]:first-child');
    const askLevels = page.locator('[data-testid^="order-book-ask-"]');
    const bidLevels = page.locator('[data-testid^="order-book-bid-"]');
    await expect(askLevels).toHaveCount(10);
    await expect(bidLevels).toHaveCount(10);
  });

  test('2-4. 현재가 / 등락률 표시', async ({ page }) => {
    await loginAndGoTrading(page);
    await page.fill('[data-testid="stock-search-input"]', '005930');
    await page.click('[data-testid="stock-autocomplete-item"]:first-child');
    await expect(page.locator('[data-testid="current-price"]')).toBeVisible();
    await expect(page.locator('[data-testid="price-change-rate"]')).toBeVisible();
  });
});

// ════════════════════════════════════════════
// 3. 주문 패널
// ════════════════════════════════════════════
test.describe('주문 패널', () => {
  test('3-1. 매수/매도 탭 전환', async ({ page }) => {
    await loginAndGoTrading(page);
    await page.click('[data-testid="buy-tab"]');
    await expect(page.locator('[data-testid="buy-tab"]')).toHaveClass(/active/);
    await page.click('[data-testid="sell-tab"]');
    await expect(page.locator('[data-testid="sell-tab"]')).toHaveClass(/active/);
  });

  test('3-2. 수량/가격 입력 → 주문 총액 자동 계산', async ({ page }) => {
    await loginAndGoTrading(page);
    await page.click('[data-testid="buy-tab"]');
    await page.fill('[data-testid="order-price-input"]', '70000');
    await page.fill('[data-testid="order-qty-input"]', '10');
    const totalEl = page.locator('[data-testid="order-total-amount"]');
    await expect(totalEl).toBeVisible();
    const total = await totalEl.textContent();
    expect(total).toContain('700,000');
  });

  test('3-3. 시장가 주문 선택 시 가격 입력 비활성화', async ({ page }) => {
    await loginAndGoTrading(page);
    await page.click('[data-testid="order-type-market"]');
    const priceInput = page.locator('[data-testid="order-price-input"]');
    await expect(priceInput).toBeDisabled();
  });

  test('3-4. 잔고 초과 수량 입력 시 경고 표시', async ({ page }) => {
    await loginAndGoTrading(page);
    await page.click('[data-testid="buy-tab"]');
    await page.fill('[data-testid="order-price-input"]', '70000');
    await page.fill('[data-testid="order-qty-input"]', '999999');
    await page.click('[data-testid="order-submit-btn"]');
    await expect(page.locator('[data-testid="order-balance-error"]')).toBeVisible();
  });
});

// ════════════════════════════════════════════
// 4. 차트 패널
// ════════════════════════════════════════════
test.describe('차트 패널', () => {
  test('4-1. 기본 캔들 차트 렌더링', async ({ page }) => {
    await loginAndGoTrading(page);
    await page.fill('[data-testid="stock-search-input"]', '005930');
    await page.click('[data-testid="stock-autocomplete-item"]:first-child');
    await expect(page.locator('[data-testid="chart-canvas"]')).toBeVisible();
  });

  test('4-2. 기간 탭(1분/5분/15분/일/주) 전환', async ({ page }) => {
    await loginAndGoTrading(page);
    const tabs = ['1m', '5m', '15m', '1d', '1w'];
    for (const t of tabs) {
      await page.click(`[data-testid="chart-period-${t}"]`);
      await expect(page.locator(`[data-testid="chart-period-${t}"]`)).toHaveClass(/active/);
    }
  });

  test('4-3. 호가플레이어 버튼 클릭 시 OrderBookPlayer 표시', async ({ page }) => {
    await loginAndGoTrading(page);
    await page.fill('[data-testid="stock-search-input"]', '005930');
    await page.click('[data-testid="stock-autocomplete-item"]:first-child');
    await page.click('[data-testid="orderbook-player-btn"]');
    await expect(page.locator('[data-testid="orderbook-player-panel"]')).toBeVisible();
  });

  test('4-4. 세력분석 차트(ForceChart) 버튼 클릭 시 표시', async ({ page }) => {
    await loginAndGoTrading(page);
    await page.fill('[data-testid="stock-search-input"]', '005930');
    await page.click('[data-testid="stock-autocomplete-item"]:first-child');
    await page.click('[data-testid="force-chart-btn"]');
    await expect(page.locator('[data-testid="force-chart-panel"]')).toBeVisible();
    await expect(page.locator('[data-testid="force-threshold-slider"]')).toBeVisible();
  });
});
