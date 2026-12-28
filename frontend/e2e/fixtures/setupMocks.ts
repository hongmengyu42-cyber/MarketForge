import type { Page } from '@playwright/test';
import {
  FIXED_NOW_ISO,
  mockBuyer,
  mockCategories,
  mockDispute,
  mockFeatureFlagsAllOff,
  mockListing,
  mockOrders,
  mockReviewStatus,
  mockWallet,
} from './mockData';

export type ThemeName = 'light' | 'dark';

export interface MockOptions {
  theme: ThemeName;
  authenticated?: boolean;
  user?: Record<string, unknown>;
}

function ok(data: unknown, message = 'OK') {
  return {
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, message, data }),
  };
}

export async function setupDeterministicPage(page: Page, options: MockOptions) {
  const { theme, authenticated = true, user = mockBuyer } = options;

  // Deterministic clock for countdowns, relative times, and date labels.
  await page.clock.install({ time: new Date(FIXED_NOW_ISO) });

  // Seed theme and auth state BEFORE app scripts run (no FOUC, no live auth).
  await page.addInitScript(
    ({ selectedTheme, isAuth, authUser }) => {
      window.localStorage.clear();
      window.localStorage.setItem('marketforge-theme', selectedTheme);
      window.localStorage.setItem('theme', selectedTheme);
      if (isAuth) {
        window.localStorage.setItem('user', JSON.stringify(authUser));
      }
      if (selectedTheme === 'dark') {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    },
    { selectedTheme: theme, isAuth: authenticated, authUser: user },
  );

  // Block external fonts & Google Identity script so snapshots stay 100% offline/deterministic.
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }),
  );
  await page.route('https://fonts.gstatic.com/**', (route) => route.abort());
  await page.route('https://accounts.google.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }),
  );
  // Abort WebSocket/SockJS connections cleanly.
  await page.route('**/ws/**', (route) => route.abort());
  await page.route('**/ws', (route) => route.abort());

  // Mock all backend API endpoints.
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const method = req.method();

    if (path === '/api/v1/config/features') {
      return route.fulfill(ok(mockFeatureFlagsAllOff));
    }
    if (path === '/api/v1/auth/refresh') {
      if (!authenticated) {
        return route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ success: false, message: 'Unauthenticated' }),
        });
      }
      return route.fulfill(ok({ token: 'mock-access-token', user }));
    }
    if (path === '/api/v1/auth/me') {
      return route.fulfill(ok(user));
    }
    if (path === '/api/v1/auth/verify-email') {
      return route.fulfill(ok({ verified: true }, 'Email verified successfully!'));
    }
    if (path === '/api/v1/auth/forgot-password') {
      return route.fulfill(ok({}, 'Reset link sent'));
    }
    if (path === '/api/v1/auth/reset-password') {
      return route.fulfill(ok({}, 'Password updated'));
    }
    if (path === '/api/v1/notifications/unread-count') {
      return route.fulfill(ok({ count: 0 }));
    }
    if (path === '/api/v1/notifications') {
      return route.fulfill(
        ok({ content: [], totalElements: 0, totalPages: 0, number: 0, size: 20, first: true, last: true }),
      );
    }
    if (path === '/api/v1/messages/unread-count') {
      return route.fulfill(ok({ totalUnread: 0 }));
    }
    if (path === '/api/v1/favorites/ids') {
      return route.fulfill(ok([]));
    }
    if (path === '/api/v1/categories') {
      return route.fulfill(ok(mockCategories));
    }
    if (path === '/api/v1/listings' && method === 'GET') {
      return route.fulfill(
        ok({ content: [mockListing], totalElements: 1, totalPages: 1, number: 0, size: 20, first: true, last: true }),
      );
    }
    if (path.startsWith('/api/v1/listings/') && path.endsWith('/reviews')) {
      return route.fulfill(
        ok({ content: [], totalElements: 0, totalPages: 0, number: 0, size: 10, first: true, last: true }),
      );
    }
    if (path.startsWith('/api/v1/listings/')) {
      return route.fulfill(ok(mockListing));
    }
    if (path === '/api/v1/orders' && method === 'POST') {
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, message: 'Order created', data: mockOrders[1001] }),
      });
    }
    const orderMatch = path.match(/^\/api\/v1\/orders\/(\d+)$/);
    if (orderMatch) {
      const id = Number(orderMatch[1]);
      return route.fulfill(ok(mockOrders[id] ?? mockOrders[1002]));
    }
    if (/^\/api\/v1\/reviews\/order\/\d+$/.test(path) || /^\/api\/v1\/orders\/\d+\/review-status$/.test(path)) {
      return route.fulfill(ok(mockReviewStatus));
    }
    if (path === '/api/v1/wallet') {
      return route.fulfill(ok(mockWallet));
    }
    if (/^\/api\/v1\/disputes\/\d+$/.test(path) || /^\/api\/v1\/disputes\/order\/\d+$/.test(path)) {
      return route.fulfill(ok(mockDispute));
    }
    if (path.startsWith('/api/v1/assessments/badges')) {
      return route.fulfill(ok([]));
    }

    // Default safe stub for any unhandled GET endpoint to prevent live calls.
    return route.fulfill(ok({}));
  });
}

export async function waitForStableRender(page: Page) {
  await page.waitForLoadState('domcontentloaded');
  await page.evaluate(async () => {
    await document.fonts.ready;
    // Ensure CSS animations/transitions do not cause flaky screenshots.
    if (!document.getElementById('pw-disable-anim')) {
      const style = document.createElement('style');
      style.id = 'pw-disable-anim';
      style.textContent =
        '*, *::before, *::after { transition-duration: 0s !important; animation-duration: 0s !important; animation-delay: 0s !important; }';
      document.head.appendChild(style);
    }
  });
  await page.waitForTimeout(150);
}
