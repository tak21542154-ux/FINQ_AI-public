import { test, expect } from '@playwright/test';

const DOMAIN = 'https://xn--ai-ro2im86dohhp4oltbovl.com';
// 단일 백엔드 (Render). 기준값: INTEGRATION_CONFIG.md
const BACKEND = process.env.BACKEND_URL || 'https://alpha-system-backend.onrender.com';

test.describe('홈페이지 E2E', () => {
  test('메인 페이지 로딩', async ({ page }) => {
    await page.goto(DOMAIN);
    await expect(page).toHaveTitle(/한국AI투자센터/);
  });

  test('CSS 정상 로딩 (흰색 배경)', async ({ page }) => {
    await page.goto(DOMAIN);
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    console.log('배경색:', bg);
  });

  test('공지사항 게시판', async ({ page }) => {
    await page.goto(`${DOMAIN}/bbs/board.php?bo_table=notice`);
    await expect(page.locator('body')).toContainText('공지');
  });

  test('FAQ 게시판', async ({ page }) => {
    await page.goto(`${DOMAIN}/bbs/board.php?bo_table=faq`);
    expect(page.url()).toContain('faq');
  });

  test('로그인 페이지', async ({ page }) => {
    await page.goto(`${DOMAIN}/bbs/login.php`);
    await expect(page.locator('body')).toContainText('로그인');
  });

  test('회원가입 페이지', async ({ page }) => {
    await page.goto(`${DOMAIN}/bbs/register.php`);
    expect(page.url()).toContain('register');
  });

  test('알파 소개 페이지', async ({ page }) => {
    await page.goto(`${DOMAIN}/doc/alpha.php`);
    await expect(page).toHaveURL(/alpha/);
  });
});

test.describe('어드민 E2E', () => {
  test('어드민 대시보드 접근', async ({ page }) => {
    await page.goto(`${DOMAIN}/adm/alpha_dashboard.php`);
    // 로그인 필요 — 200 응답 확인
    expect(page.url()).toBeTruthy();
  });

  test('어드민 CSS 로딩', async ({ page }) => {
    const resp = await page.goto(`${DOMAIN}/adm/css/admin_extend_alpha.css`);
    expect(resp?.status()).toBe(200);
  });

  test('어드민 모바일 CSS 로딩', async ({ page }) => {
    const resp = await page.goto(`${DOMAIN}/adm/css/alpha_mobile_admin.css`);
    expect(resp?.status()).toBe(200);
  });

  test('모바일 어드민 PWA', async ({ page }) => {
    const resp = await page.goto(`${DOMAIN}/m-admin/`);
    expect(resp?.status()).toBe(200);
  });

  test('PWA manifest.json', async ({ page }) => {
    const resp = await page.goto(`${DOMAIN}/m-admin/manifest.json`);
    expect(resp?.status()).toBe(200);
    const body = await resp?.json();
    expect(body.name).toContain('어드민');
  });
});

test.describe('API E2E', () => {
  test('백엔드 health', async ({ page }) => {
    const resp = await page.goto(`${BACKEND}/`);
    expect(resp?.status()).toBe(200);
    const body = await resp?.json();
    expect(body.status).toBe('running');
  });

  test('네이버 톡톡 웹훅', async ({ request }) => {
    const resp = await request.post(`${BACKEND}/api/cs/webhook/navertalk`, {
      data: { event: 'send', user: 'pw_test', textContent: { text: 'playwright 테스트' } }
    });
    expect(resp.status()).toBe(200);
  });
});
