/**
 * 07-settings.spec.ts — 환경설정 모달 / API 저장 / 초기화 / 넥스트레이드 토글 E2E 테스트
 * 시나리오: 8개
 */
import { test, expect } from '@playwright/test';

async function login(page: any) {
  await page.goto('/login');
  await page.fill('[data-testid="email"]', 'user@alphakai.io');
  await page.fill('[data-testid="password"]', 'test1234!');
  await page.click('[data-testid="login-btn"]');
  await page.waitForURL('**/dashboard');
}

// ════════════════════════════════════════════
// 1. 환경설정 모달
// ════════════════════════════════════════════

test.describe('환경설정 모달', () => {
  test('1-1. 설정 모달 열기/닫기', async ({ page }) => {
    await login(page);
    await page.click('[data-testid="settings-btn"]');
    await expect(page.locator('[data-testid="settings-modal"]')).toBeVisible();

    await page.click('[data-testid="settings-close-btn"]');
    await expect(page.locator('[data-testid="settings-modal"]')).not.toBeVisible();
  });

  test('1-2. 설정 탭 전환 (일반/API/전략)', async ({ page }) => {
    await login(page);
    await page.click('[data-testid="settings-btn"]');

    await page.click('[data-testid="settings-tab-api"]');
    await expect(page.locator('[data-testid="api-settings-panel"]')).toBeVisible();

    await page.click('[data-testid="settings-tab-strategy"]');
    await expect(page.locator('[data-testid="strategy-settings-panel"]')).toBeVisible();

    await page.click('[data-testid="settings-tab-general"]');
    await expect(page.locator('[data-testid="general-settings-panel"]')).toBeVisible();
  });
});

// ════════════════════════════════════════════
// 2. API 키 저장
// ════════════════════════════════════════════

test.describe('API 키 저장', () => {
  test('2-1. 한투 API 키 저장', async ({ page }) => {
    await login(page);
    await page.click('[data-testid="settings-btn"]');
    await page.click('[data-testid="settings-tab-api"]');

    await page.fill('[data-testid="hantu-app-key"]', 'PStest123456');
    await page.fill('[data-testid="hantu-app-secret"]', 'secret-abc');
    await page.fill('[data-testid="hantu-account-no"]', '1234567801');
    await page.click('[data-testid="save-api-btn"]');

    await expect(page.locator('[data-testid="toast-success"]')).toContainText('저장');
  });

  test('2-2. 빈 API 키 저장 시 에러', async ({ page }) => {
    await login(page);
    await page.click('[data-testid="settings-btn"]');
    await page.click('[data-testid="settings-tab-api"]');

    await page.fill('[data-testid="hantu-app-key"]', '');
    await page.click('[data-testid="save-api-btn"]');

    await expect(page.locator('[data-testid="api-error-msg"]')).toBeVisible();
  });
});

// ════════════════════════════════════════════
// 3. 설정 초기화
// ════════════════════════════════════════════

test.describe('설정 초기화', () => {
  test('3-1. 설정 초기화 확인 다이얼로그', async ({ page }) => {
    await login(page);
    await page.click('[data-testid="settings-btn"]');
    await page.click('[data-testid="reset-settings-btn"]');

    await expect(page.locator('[data-testid="confirm-dialog"]')).toBeVisible();
    await expect(page.locator('[data-testid="confirm-dialog"]')).toContainText('초기화');
  });

  test('3-2. 초기화 후 기본값 복원', async ({ page }) => {
    await login(page);
    await page.click('[data-testid="settings-btn"]');
    await page.click('[data-testid="reset-settings-btn"]');
    await page.click('[data-testid="confirm-yes-btn"]');

    await expect(page.locator('[data-testid="toast-success"]')).toContainText('초기화');
  });
});

// ════════════════════════════════════════════
// 4. 넥스트레이드 토글
// ════════════════════════════════════════════

test.describe('넥스트레이드 토글', () => {
  test('4-1. NexTrade 토글 ON/OFF', async ({ page }) => {
    await login(page);
    await page.click('[data-testid="settings-btn"]');
    await page.click('[data-testid="settings-tab-strategy"]');

    const toggle = page.locator('[data-testid="nexttrade-toggle"]');
    await toggle.click();

    // 연장 거래 안내 표시
    await expect(page.locator('[data-testid="nexttrade-info"]')).toBeVisible();
    await expect(page.locator('[data-testid="nexttrade-info"]')).toContainText('연장거래');
  });

  test('4-2. NexTrade 활성화 시 시간대 표시', async ({ page }) => {
    await login(page);
    await page.click('[data-testid="settings-btn"]');
    await page.click('[data-testid="settings-tab-strategy"]');

    const toggle = page.locator('[data-testid="nexttrade-toggle"]');
    // Ensure toggle is ON
    const isChecked = await toggle.isChecked();
    if (!isChecked) await toggle.click();

    await expect(page.locator('[data-testid="nexttrade-schedule"]')).toContainText('08:00');
    await expect(page.locator('[data-testid="nexttrade-schedule"]')).toContainText('20:00');
  });
});
