/**
 * 03-strategy.spec.ts — 전략 설정 / 실행 / 백테스트 E2E 테스트
 * 시나리오: 14개
 */
import { test, expect } from '@playwright/test';

async function loginAndGoTrading(page: any) {
  await page.goto('/login');
  await page.fill('[data-testid="email-input"]', 'user@test.com');
  await page.fill('[data-testid="password-input"]', 'test1234!');
  await page.click('[data-testid="login-btn"]');
  await page.waitForURL('**/dashboard', { timeout: 10000 });
  await page.goto('/trading');
  await page.waitForSelector('[data-testid="strategy-panel"]', { timeout: 10000 });
}

// ════════════════════════════════════════════
// 1. 전략 패널 기본 UI
// ════════════════════════════════════════════
test.describe('전략 패널 UI', () => {
  test('1-1. 전략 패널 기본 요소 렌더링', async ({ page }) => {
    await loginAndGoTrading(page);
    await expect(page.locator('[data-testid="strategy-panel"]')).toBeVisible();
    await expect(page.locator('[data-testid="strategy-type-select"]')).toBeVisible();
    await expect(page.locator('[data-testid="strategy-run-btn"]')).toBeVisible();
  });

  test('1-2. 4가지 전략 타입 선택 가능', async ({ page }) => {
    await loginAndGoTrading(page);
    const strategyTypes = ['dgap', 'split_buy', 'trailing_stop', 'momentum'];
    for (const s of strategyTypes) {
      await page.selectOption('[data-testid="strategy-type-select"]', s);
      const selected = await page.locator('[data-testid="strategy-type-select"]').inputValue();
      expect(selected).toBe(s);
    }
  });

  test('1-3. [설정] 버튼 클릭 → StrategyConfigModal 표시', async ({ page }) => {
    await loginAndGoTrading(page);
    await page.click('[data-testid="strategy-config-btn"]');
    await expect(page.locator('[data-testid="strategy-config-modal"]')).toBeVisible();
  });
});

// ════════════════════════════════════════════
// 2. StrategyConfigModal — 탭 & 설정
// ════════════════════════════════════════════
test.describe('StrategyConfigModal', () => {
  async function openModal(page: any) {
    await loginAndGoTrading(page);
    await page.click('[data-testid="strategy-config-btn"]');
    await page.waitForSelector('[data-testid="strategy-config-modal"]');
  }

  test('2-1. 모달 4탭 렌더링 (종목/조건/금액/리스크)', async ({ page }) => {
    await openModal(page);
    await expect(page.locator('[data-testid="tab-stock"]')).toBeVisible();
    await expect(page.locator('[data-testid="tab-condition"]')).toBeVisible();
    await expect(page.locator('[data-testid="tab-amount"]')).toBeVisible();
    await expect(page.locator('[data-testid="tab-risk"]')).toBeVisible();
  });

  test('2-2. 종목 탭 — 검색 & 추가', async ({ page }) => {
    await openModal(page);
    await page.click('[data-testid="tab-stock"]');
    await page.fill('[data-testid="modal-stock-search"]', '005930');
    await page.click('[data-testid="modal-stock-add-btn"]');
    await expect(page.locator('[data-testid="modal-stock-list-item"]:first-child')).toContainText('005930');
  });

  test('2-3. 리스크 탭 — 손절선 슬라이더', async ({ page }) => {
    await openModal(page);
    await page.click('[data-testid="tab-risk"]');
    await expect(page.locator('[data-testid="stop-loss-slider"]')).toBeVisible();
    await expect(page.locator('[data-testid="stop-loss-value"]')).toBeVisible();
  });

  test('2-4. 넥스트레이드 체크박스', async ({ page }) => {
    await openModal(page);
    await page.click('[data-testid="tab-condition"]');
    const checkbox = page.locator('[data-testid="nexttrade-checkbox"]');
    await expect(checkbox).toBeVisible();
    await checkbox.check();
    await expect(checkbox).toBeChecked();
  });

  test('2-5. 닫기 버튼 → 모달 닫힘', async ({ page }) => {
    await openModal(page);
    await page.click('[data-testid="modal-close-btn"]');
    await expect(page.locator('[data-testid="strategy-config-modal"]')).toBeHidden();
  });
});

// ════════════════════════════════════════════
// 3. 전략 실행 / 중지
// ════════════════════════════════════════════
test.describe('전략 실행 및 중지', () => {
  test('3-1. [전략실행] 버튼 클릭 → 실행 확인 다이얼로그', async ({ page }) => {
    await loginAndGoTrading(page);
    await page.click('[data-testid="strategy-run-btn"]');
    await expect(page.locator('[data-testid="strategy-confirm-dialog"]')).toBeVisible();
  });

  test('3-2. 실행 취소 → 전략 미실행 상태 유지', async ({ page }) => {
    await loginAndGoTrading(page);
    await page.click('[data-testid="strategy-run-btn"]');
    await page.click('[data-testid="strategy-confirm-cancel"]');
    await expect(page.locator('[data-testid="strategy-status"]')).toContainText('대기');
  });

  test('3-3. 실행 확인 → 상태 Running으로 변경', async ({ page }) => {
    await loginAndGoTrading(page);
    await page.click('[data-testid="strategy-run-btn"]');
    await page.click('[data-testid="strategy-confirm-ok"]');
    await expect(page.locator('[data-testid="strategy-status"]')).toContainText('실행중');
    await expect(page.locator('[data-testid="strategy-stop-btn"]')).toBeVisible();
  });
});

// ════════════════════════════════════════════
// 4. 백테스트 UI
// ════════════════════════════════════════════
test.describe('백테스트 UI', () => {
  async function openBacktest(page: any) {
    await loginAndGoTrading(page);
    await page.click('[data-testid="strategy-config-btn"]');
    await page.waitForSelector('[data-testid="strategy-config-modal"]');
    await page.click('[data-testid="backtest-run-btn"]');
  }

  test('4-1. 백테스트 실행 → 결과 대시보드 표시', async ({ page }) => {
    await openBacktest(page);
    await expect(page.locator('[data-testid="backtest-dashboard"]')).toBeVisible({ timeout: 15000 });
  });

  test('4-2. 백테스트 결과 탭 4개 렌더링', async ({ page }) => {
    await openBacktest(page);
    await page.waitForSelector('[data-testid="backtest-dashboard"]', { timeout: 15000 });
    await expect(page.locator('[data-testid="backtest-tab-overview"]')).toBeVisible();
    await expect(page.locator('[data-testid="backtest-tab-trades"]')).toBeVisible();
    await expect(page.locator('[data-testid="backtest-tab-risk"]')).toBeVisible();
    await expect(page.locator('[data-testid="backtest-tab-optimize"]')).toBeVisible();
  });

  test('4-3. 백테스트 CSV 내보내기 버튼', async ({ page }) => {
    await openBacktest(page);
    await page.waitForSelector('[data-testid="backtest-dashboard"]', { timeout: 15000 });
    await expect(page.locator('[data-testid="backtest-export-csv-btn"]')).toBeVisible();
  });
});
