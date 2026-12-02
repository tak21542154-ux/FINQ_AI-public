/**
 * 01-auth.spec.ts — 로그인 / 로그아웃 / 무료체험 신청 E2E 테스트
 * 시나리오: 14개
 */
import { test, expect } from '@playwright/test';

// ── 공통 헬퍼 ──
async function login(page: any, email = 'user@test.com', password = 'test1234!') {
  await page.goto('/login');
  await page.fill('[data-testid="email-input"]', email);
  await page.fill('[data-testid="password-input"]', password);
  await page.click('[data-testid="login-btn"]');
}

async function waitForDashboard(page: any) {
  await page.waitForURL('**/dashboard', { timeout: 10000 });
}

// ════════════════════════════════════════════
// 1. 로그인 화면 렌더링
// ════════════════════════════════════════════
test.describe('로그인 화면', () => {
  test('1-1. 로그인 페이지 기본 요소 렌더링', async ({ page }) => {
    await page.goto('/login');
    await expect(page.locator('[data-testid="email-input"]')).toBeVisible();
    await expect(page.locator('[data-testid="password-input"]')).toBeVisible();
    await expect(page.locator('[data-testid="login-btn"]')).toBeVisible();
    await expect(page.locator('[data-testid="free-trial-link"]')).toBeVisible();
  });

  test('1-2. 빈 폼 제출 시 유효성 오류 표시', async ({ page }) => {
    await page.goto('/login');
    await page.click('[data-testid="login-btn"]');
    await expect(page.locator('[data-testid="email-error"]')).toBeVisible();
    await expect(page.locator('[data-testid="password-error"]')).toBeVisible();
  });

  test('1-3. 잘못된 이메일 형식 오류', async ({ page }) => {
    await page.goto('/login');
    await page.fill('[data-testid="email-input"]', 'not-an-email');
    await page.fill('[data-testid="password-input"]', 'test1234!');
    await page.click('[data-testid="login-btn"]');
    await expect(page.locator('[data-testid="email-error"]')).toBeVisible();
  });

  test('1-4. 비밀번호 표시/숨기기 토글', async ({ page }) => {
    await page.goto('/login');
    await page.fill('[data-testid="password-input"]', 'secret123');
    const pwInput = page.locator('[data-testid="password-input"]');
    await expect(pwInput).toHaveAttribute('type', 'password');
    await page.click('[data-testid="password-toggle"]');
    await expect(pwInput).toHaveAttribute('type', 'text');
    await page.click('[data-testid="password-toggle"]');
    await expect(pwInput).toHaveAttribute('type', 'password');
  });
});

// ════════════════════════════════════════════
// 2. 로그인 성공/실패
// ════════════════════════════════════════════
test.describe('로그인 성공/실패', () => {
  test('2-1. 올바른 자격증명으로 로그인 성공 → 대시보드 이동', async ({ page }) => {
    await login(page);
    await waitForDashboard(page);
    await expect(page.locator('[data-testid="main-nav"]')).toBeVisible();
  });

  test('2-2. 잘못된 비밀번호 → 오류 메시지', async ({ page }) => {
    await login(page, 'user@test.com', 'wrongpassword');
    await expect(page.locator('[data-testid="login-error"]')).toBeVisible();
    await expect(page.locator('[data-testid="login-error"]')).toContainText('로그인');
  });

  test('2-3. 존재하지 않는 계정 → 오류 메시지', async ({ page }) => {
    await login(page, 'nosuchuser@test.com', 'password123!');
    await expect(page.locator('[data-testid="login-error"]')).toBeVisible();
  });

  test('2-4. 로그인 후 JWT 토큰 로컬스토리지 저장', async ({ page }) => {
    await login(page);
    await waitForDashboard(page);
    const token = await page.evaluate(() => localStorage.getItem('alpha_token'));
    expect(token).not.toBeNull();
    expect(typeof token).toBe('string');
  });
});

// ════════════════════════════════════════════
// 3. 로그아웃
// ════════════════════════════════════════════
test.describe('로그아웃', () => {
  test('3-1. 로그아웃 버튼 클릭 → 로그인 페이지 이동', async ({ page }) => {
    await login(page);
    await waitForDashboard(page);
    await page.click('[data-testid="logout-btn"]');
    await page.waitForURL('**/login');
    await expect(page.locator('[data-testid="login-btn"]')).toBeVisible();
  });

  test('3-2. 로그아웃 후 토큰 삭제 확인', async ({ page }) => {
    await login(page);
    await waitForDashboard(page);
    await page.click('[data-testid="logout-btn"]');
    await page.waitForURL('**/login');
    const token = await page.evaluate(() => localStorage.getItem('alpha_token'));
    expect(token).toBeNull();
  });

  test('3-3. 로그아웃 후 보호 경로 접근 시 리다이렉트', async ({ page }) => {
    await login(page);
    await waitForDashboard(page);
    await page.click('[data-testid="logout-btn"]');
    await page.waitForURL('**/login');
    await page.goto('/trading');
    await page.waitForURL('**/login');
  });
});

// ════════════════════════════════════════════
// 4. 무료체험 신청
// ════════════════════════════════════════════
test.describe('무료체험 신청', () => {
  test('4-1. 무료체험 신청 폼 렌더링', async ({ page }) => {
    await page.goto('/login');
    await page.click('[data-testid="free-trial-link"]');
    await expect(page.locator('[data-testid="trial-name-input"]')).toBeVisible();
    await expect(page.locator('[data-testid="trial-phone-input"]')).toBeVisible();
    await expect(page.locator('[data-testid="trial-amount-select"]')).toBeVisible();
    await expect(page.locator('[data-testid="trial-broker-select"]')).toBeVisible();
  });

  test('4-2. 약관 미동의 시 제출 차단', async ({ page }) => {
    await page.goto('/login');
    await page.click('[data-testid="free-trial-link"]');
    await page.fill('[data-testid="trial-name-input"]', '홍길동');
    await page.fill('[data-testid="trial-phone-input"]', '010-1234-5678');
    await page.click('[data-testid="trial-submit-btn"]');
    await expect(page.locator('[data-testid="trial-terms-error"]')).toBeVisible();
  });

  test('4-3. 정상 신청 → 완료 화면 표시', async ({ page }) => {
    await page.goto('/login');
    await page.click('[data-testid="free-trial-link"]');
    await page.fill('[data-testid="trial-name-input"]', '홍길동');
    await page.fill('[data-testid="trial-phone-input"]', '010-1234-5678');
    await page.selectOption('[data-testid="trial-amount-select"]', '1000만원');
    await page.selectOption('[data-testid="trial-broker-select"]', '키움증권');
    await page.check('[data-testid="trial-terms-checkbox"]');
    await page.click('[data-testid="trial-submit-btn"]');
    await expect(page.locator('[data-testid="trial-success-screen"]')).toBeVisible();
  });
});
