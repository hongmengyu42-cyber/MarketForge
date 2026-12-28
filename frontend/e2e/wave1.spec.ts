import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setupDeterministicPage, waitForStableRender, type ThemeName } from './fixtures/setupMocks';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const AXE_DIR = path.join(__dirname, 'axe-baseline');

const THEMES: ThemeName[] = ['light', 'dark'];

async function saveAxeBaseline(page: Page, name: string, projectName: string, theme: ThemeName) {
  fs.mkdirSync(AXE_DIR, { recursive: true });
  const results = await new AxeBuilder({ page }).analyze();
  const out = {
    name,
    project: projectName,
    theme,
    url: page.url(),
    violationCount: results.violations.length,
    violations: results.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes.length,
      targets: v.nodes.slice(0, 5).map((n) => n.target),
    })),
  };
  fs.writeFileSync(path.join(AXE_DIR, `${name}-${projectName}-${theme}.json`), JSON.stringify(out, null, 2));
  const criticalViolations = results.violations.filter((v) => v.impact === 'critical');
  expect(
    criticalViolations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`),
    `Critical axe-core violations on ${name} (${projectName}, ${theme})`,
  ).toEqual([]);
}

async function capture(page: Page, name: string, theme: ThemeName, fullPage = true) {
  await waitForStableRender(page);
  await saveAxeBaseline(page, name, test.info().project.name, theme);
  await expect(page).toHaveScreenshot(`${name}-${theme}.png`, { fullPage });
}

for (const theme of THEMES) {
  test.describe(`Wave 1 baselines (${theme})`, () => {
    test('order-workspace pending_payment', async ({ page }) => {
      await setupDeterministicPage(page, { theme, authenticated: true });
      await page.goto('/orders/1001');
      await expect(page.getByText('MF-2026-1001').first()).toBeVisible();
      await capture(page, 'order-pending-payment', theme);
    });

    test('order-workspace in_progress', async ({ page }) => {
      await setupDeterministicPage(page, { theme, authenticated: true });
      await page.goto('/orders/1002');
      await expect(page.getByText('MF-2026-1002').first()).toBeVisible();
      await capture(page, 'order-in-progress', theme);
    });

    test('order-workspace delivered', async ({ page }) => {
      await setupDeterministicPage(page, { theme, authenticated: true });
      await page.goto('/orders/1003');
      await expect(page.getByText('MF-2026-1003').first()).toBeVisible();
      await capture(page, 'order-delivered', theme);
    });

    test('order-workspace revision_requested', async ({ page }) => {
      await setupDeterministicPage(page, { theme, authenticated: true });
      await page.goto('/orders/1004');
      await expect(page.getByText('MF-2026-1004').first()).toBeVisible();
      await capture(page, 'order-revision-requested', theme);
    });

    test('order-workspace disputed', async ({ page }) => {
      await setupDeterministicPage(page, { theme, authenticated: true });
      await page.goto('/orders/1005');
      await expect(page.getByText('MF-2026-1005').first()).toBeVisible();
      await capture(page, 'order-disputed', theme);
    });

    test('order-workspace refunded PENDING_STRIPE_REFUND', async ({ page }) => {
      await setupDeterministicPage(page, { theme, authenticated: true });
      await page.goto('/orders/1006');
      await expect(page.getByText('MF-2026-1006').first()).toBeVisible();
      await capture(page, 'order-refunded-pending-stripe', theme);
    });

    test('stripe-checkout-modal open on pending_payment order', async ({ page }) => {
      await setupDeterministicPage(page, { theme, authenticated: true });
      await page.goto('/listings/fullstack-spring-react-mvp');
      await expect(page.getByRole('button', { name: 'Order Now' })).toBeVisible();
      await page.getByRole('button', { name: 'Order Now' }).click();
      await expect(page.getByText('Stripe Escrow Checkout', { exact: true })).toBeVisible();
      await capture(page, 'stripe-escrow-checkout-modal', theme, false);
    });

    test('wallet page', async ({ page }) => {
      await setupDeterministicPage(page, { theme, authenticated: true });
      await page.goto('/wallet');
      await expect(page.getByText('$450.00').first()).toBeVisible();
      await capture(page, 'wallet', theme);
    });

    test('dispute-resolution page', async ({ page }) => {
      await setupDeterministicPage(page, { theme, authenticated: true });
      await page.goto('/disputes/901');
      await expect(page.getByText('MF-2026-1005').first()).toBeVisible();
      await capture(page, 'dispute-resolution', theme);
    });

    test('auth modal login', async ({ page }) => {
      await setupDeterministicPage(page, { theme, authenticated: false });
      await page.goto('/about');
      await page.getByRole('button', { name: /sign in/i }).first().click();
      await expect(page.getByRole('button', { name: /sign in/i }).last()).toBeVisible();
      await capture(page, 'auth-modal-login', theme, false);
    });

    test('auth modal register', async ({ page }) => {
      await setupDeterministicPage(page, { theme, authenticated: false });
      await page.goto('/about');
      await page.getByRole('button', { name: /sign in/i }).first().click();
      await expect(page.getByRole('button', { name: 'Sign Up', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Sign Up', exact: true }).click();
      await expect(page.getByRole('heading', { name: /create your marketforge account/i })).toBeVisible();
      await capture(page, 'auth-modal-register', theme, false);
    });

    test('forgot-password page', async ({ page }) => {
      await setupDeterministicPage(page, { theme, authenticated: false });
      await page.goto('/forgot-password');
      await expect(page.getByRole('heading').first()).toBeVisible();
      await capture(page, 'auth-forgot-password', theme);
    });

    test('reset-password page', async ({ page }) => {
      await setupDeterministicPage(page, { theme, authenticated: false });
      await page.goto('/reset-password?token=mock-token');
      await expect(page.getByRole('heading').first()).toBeVisible();
      await capture(page, 'auth-reset-password', theme);
    });

    test('verify-email page', async ({ page }) => {
      await setupDeterministicPage(page, { theme, authenticated: false });
      await page.goto('/verify-email?token=mock-token');
      await expect(page.getByRole('heading').first()).toBeVisible();
      await capture(page, 'auth-verify-email', theme);
    });

    test('main-layout with profile dropdown open', async ({ page }) => {
      await setupDeterministicPage(page, { theme, authenticated: true });
      await page.goto('/about');
      await page.locator('button[aria-controls="profile-dropdown-menu"]').click();
      await expect(page.locator('#profile-dropdown-menu')).toBeVisible();
      await capture(page, 'main-layout-profile-dropdown', theme, false);
    });
  });
}
