/**
 * 06-admin.spec.ts — 어드민 대시보드 / 고객관리 / 라이센스 / 알림발송 E2E 테스트
 * 시나리오: 12개
 */
import { test, expect } from '@playwright/test';

// ── 어드민 로그인 헬퍼 ──
async function adminLogin(page: any) {
  await page.goto('/admin/login');
  await page.fill('[data-testid="admin-email"]', 'admin@alphakai.io');
  await page.fill('[data-testid="admin-password"]', 'test1234!');
  await page.click('[data-testid="admin-login-btn"]');
  await page.waitForURL('**/admin/dashboard');
}

// ════════════════════════════════════════════
// 1. 어드민 대시보드
// ════════════════════════════════════════════

test.describe('어드민 대시보드', () => {
  test('1-1. 로그인 후 대시보드 렌더링', async ({ page }) => {
    await adminLogin(page);
    await expect(page.locator('[data-testid="dashboard-title"]')).toBeVisible();
    await expect(page.locator('[data-testid="total-users-card"]')).toBeVisible();
  });

  test('1-2. 대시보드 KPI 카드 4개 표시', async ({ page }) => {
    await adminLogin(page);
    const cards = page.locator('[data-testid^="kpi-card-"]');
    await expect(cards).toHaveCount(4);
  });

  test('1-3. 매출 차트 로딩', async ({ page }) => {
    await adminLogin(page);
    await expect(page.locator('[data-testid="revenue-chart"]')).toBeVisible();
  });
});

// ════════════════════════════════════════════
// 2. 고객관리
// ════════════════════════════════════════════

test.describe('고객관리', () => {
  test('2-1. 회원 목록 페이지 접근', async ({ page }) => {
    await adminLogin(page);
    await page.click('[data-testid="nav-members"]');
    await expect(page.locator('[data-testid="members-table"]')).toBeVisible();
  });

  test('2-2. 회원 검색 기능', async ({ page }) => {
    await adminLogin(page);
    await page.click('[data-testid="nav-members"]');
    await page.fill('[data-testid="member-search"]', 'test@test.com');
    await page.click('[data-testid="search-btn"]');
    await expect(page.locator('[data-testid="members-table"] tbody tr')).toHaveCount(1);
  });

  test('2-3. 회원 상세 모달 열기', async ({ page }) => {
    await adminLogin(page);
    await page.click('[data-testid="nav-members"]');
    await page.click('[data-testid="member-row-0"]');
    await expect(page.locator('[data-testid="member-detail-modal"]')).toBeVisible();
  });

  test('2-4. 회원 비활성화 토글', async ({ page }) => {
    await adminLogin(page);
    await page.click('[data-testid="nav-members"]');
    await page.click('[data-testid="member-row-0"]');
    const toggle = page.locator('[data-testid="member-active-toggle"]');
    await toggle.click();
    await expect(page.locator('[data-testid="toast-success"]')).toBeVisible();
  });
});

// ════════════════════════════════════════════
// 3. 라이센스 관리
// ════════════════════════════════════════════

test.describe('라이센스 관리', () => {
  test('3-1. 라이센스 목록 페이지', async ({ page }) => {
    await adminLogin(page);
    await page.click('[data-testid="nav-licenses"]');
    await expect(page.locator('[data-testid="license-table"]')).toBeVisible();
  });

  test('3-2. 신규 라이센스 발급', async ({ page }) => {
    await adminLogin(page);
    await page.click('[data-testid="nav-licenses"]');
    await page.click('[data-testid="issue-license-btn"]');
    await page.fill('[data-testid="license-email"]', 'new@test.com');
    await page.selectOption('[data-testid="license-plan"]', 'premium');
    await page.click('[data-testid="confirm-issue-btn"]');
    await expect(page.locator('[data-testid="toast-success"]')).toContainText('발급');
  });

  test('3-3. 라이센스 만료일 연장', async ({ page }) => {
    await adminLogin(page);
    await page.click('[data-testid="nav-licenses"]');
    await page.click('[data-testid="license-row-0-extend"]');
    await page.fill('[data-testid="extend-days"]', '30');
    await page.click('[data-testid="confirm-extend-btn"]');
    await expect(page.locator('[data-testid="toast-success"]')).toBeVisible();
  });
});

// ════════════════════════════════════════════
// 4. 알림 발송
// ════════════════════════════════════════════

test.describe('알림 발송', () => {
  test('4-1. 알림 발송 페이지 접근', async ({ page }) => {
    await adminLogin(page);
    await page.click('[data-testid="nav-notifications"]');
    await expect(page.locator('[data-testid="notification-form"]')).toBeVisible();
  });

  test('4-2. 전체 공지 발송', async ({ page }) => {
    await adminLogin(page);
    await page.click('[data-testid="nav-notifications"]');
    await page.selectOption('[data-testid="noti-target"]', 'all');
    await page.fill('[data-testid="noti-title"]', '서버 점검 안내');
    await page.fill('[data-testid="noti-body"]', '3/30 새벽 2시 서버 점검 예정');
    await page.click('[data-testid="send-noti-btn"]');
    await expect(page.locator('[data-testid="toast-success"]')).toContainText('발송');
  });
});
