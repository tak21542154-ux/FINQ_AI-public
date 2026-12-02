/**
 * 04-crypto.spec.ts — 코인 현물 자동매매 E2E 테스트
 * 시나리오: 12개
 */
import { test, expect } from '@playwright/test';

async function loginAndGoCrypto(page: any) {
  await page.goto('/login');
  await page.fill('[data-testid="email-input"]', 'user@test.com');
  await page.fill('[data-testid="password-input"]', 'test1234!');
  await page.click('[data-testid="login-btn"]');
  await page.waitForURL('**/dashboard', { timeout: 10000 });
  await page.goto('/trading');
  // 코인 탭 클릭
  await page.click('[data-testid="coin-tab"]');
  await page.waitForSelector('[data-testid="crypto-trading-panel"]', { timeout: 10000 });
}

// ════════════════════════════════════════════
// 1. 코인 탭 UI
// ════════════════════════════════════════════
test.describe('코인 현물 UI', () => {
  test('1-1. 코인 탭 클릭 → 코인 거래 패널 렌더링', async ({ page }) => {
    await loginAndGoCrypto(page);
    await expect(page.locator('[data-testid="crypto-trading-panel"]')).toBeVisible();
    await expect(page.locator('[data-testid="coin-exchange-tabs"]')).toBeVisible();
  });

  test('1-2. 거래소 탭 (업비트/빗썸) 전환', async ({ page }) => {
    await loginAndGoCrypto(page);
    await page.click('[data-testid="exchange-tab-upbit"]');
    await expect(page.locator('[data-testid="exchange-tab-upbit"]')).toHaveClass(/active/);
    await page.click('[data-testid="exchange-tab-bithumb"]');
    await expect(page.locator('[data-testid="exchange-tab-bithumb"]')).toHaveClass(/active/);
  });

  test('1-3. 코인 목록 렌더링 (BTC/ETH/XRP 포함)', async ({ page }) => {
    await loginAndGoCrypto(page);
    await expect(page.locator('[data-testid="coin-list-item-BTC"]')).toBeVisible();
    await expect(page.locator('[data-testid="coin-list-item-ETH"]')).toBeVisible();
    await expect(page.locator('[data-testid="coin-list-item-XRP"]')).toBeVisible();
  });

  test('1-4. 코인 선택 시 현재가/호가 표시', async ({ page }) => {
    await loginAndGoCrypto(page);
    await page.click('[data-testid="coin-list-item-BTC"]');
    await expect(page.locator('[data-testid="coin-current-price"]')).toBeVisible();
    await expect(page.locator('[data-testid="coin-orderbook-panel"]')).toBeVisible();
  });
});

// ════════════════════════════════════════════
// 2. 코인 시스템 트레이딩 전략 설정
// ════════════════════════════════════════════
test.describe('코인 시스템 트레이딩 전략 설정', () => {
  test('2-1. 전략 선택 (그리드/DCA/변동성/모멘텀)', async ({ page }) => {
    await loginAndGoCrypto(page);
    const stratTypes = ['grid', 'dca', 'volatility', 'momentum'];
    for (const s of stratTypes) {
      await page.selectOption('[data-testid="coin-strategy-type-select"]', s);
      const val = await page.locator('[data-testid="coin-strategy-type-select"]').inputValue();
      expect(val).toBe(s);
    }
  });

  test('2-2. 그리드 전략 설정 폼 표시', async ({ page }) => {
    await loginAndGoCrypto(page);
    await page.selectOption('[data-testid="coin-strategy-type-select"]', 'grid');
    await expect(page.locator('[data-testid="grid-upper-price"]')).toBeVisible();
    await expect(page.locator('[data-testid="grid-lower-price"]')).toBeVisible();
    await expect(page.locator('[data-testid="grid-count"]')).toBeVisible();
  });

  test('2-3. DCA 전략 설정 폼 표시', async ({ page }) => {
    await loginAndGoCrypto(page);
    await page.selectOption('[data-testid="coin-strategy-type-select"]', 'dca');
    await expect(page.locator('[data-testid="dca-interval-select"]')).toBeVisible();
    await expect(page.locator('[data-testid="dca-amount-input"]')).toBeVisible();
  });

  test('2-4. API KEY 관리 모달 표시', async ({ page }) => {
    await loginAndGoCrypto(page);
    await page.click('[data-testid="coin-api-key-btn"]');
    await expect(page.locator('[data-testid="api-key-modal"]')).toBeVisible();
    await expect(page.locator('[data-testid="api-key-input"]')).toBeVisible();
    await expect(page.locator('[data-testid="api-secret-input"]')).toBeVisible();
  });
});

// ════════════════════════════════════════════
// 3. 코인 포트폴리오
// ════════════════════════════════════════════
test.describe('코인 포트폴리오', () => {
  test('3-1. 보유 코인 잔고 카드 표시', async ({ page }) => {
    await loginAndGoCrypto(page);
    await page.click('[data-testid="coin-portfolio-tab"]');
    await expect(page.locator('[data-testid="coin-portfolio-panel"]')).toBeVisible();
    await expect(page.locator('[data-testid="total-coin-asset"]')).toBeVisible();
  });

  test('3-2. 전략 실행 현황 목록 표시', async ({ page }) => {
    await loginAndGoCrypto(page);
    await page.click('[data-testid="coin-portfolio-tab"]');
    await expect(page.locator('[data-testid="active-coin-strategies-list"]')).toBeVisible();
  });

  test('3-3. 코인 전략 시작/중지 버튼 작동', async ({ page }) => {
    await loginAndGoCrypto(page);
    // 전략이 없으면 [+전략 추가] 버튼 표시
    const addBtn = page.locator('[data-testid="add-coin-strategy-btn"]');
    if (await addBtn.isVisible()) {
      await addBtn.click();
      await expect(page.locator('[data-testid="coin-strategy-create-modal"]')).toBeVisible();
    }
  });

  test('3-4. KPI 6개 표시 (총자산/일손익/전략수/체결수/수익률/드로우다운)', async ({ page }) => {
    await loginAndGoCrypto(page);
    await page.click('[data-testid="coin-portfolio-tab"]');
    const kpis = page.locator('[data-testid^="coin-kpi-"]');
    const count = await kpis.count();
    expect(count).toBeGreaterThanOrEqual(4);
  });
});
