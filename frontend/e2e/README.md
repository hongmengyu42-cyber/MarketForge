# MarketForge Frontend Playwright Baselines

All visual snapshots and `axe-core` JSON baselines are captured deterministically inside the **pinned Playwright Docker image** so local and CI renders match bit-for-bit.

- **Image:** `mcr.microsoft.com/playwright:v1.66.1-noble` (matches `@playwright/test@1.66.1`)
- **Defaults:** fixed clock (`2026-12-01T12:00:00Z`), `locale: en-US`, `timezoneId: UTC`, `reducedMotion: reduce`, CSS animations/transitions disabled, `maxDiffPixelRatio: 0.01`, offline mocked API (`page.route`).
- **Viewports:** `desktop-1280` (`1280×800`), `mobile-375` (`375×812`).
- **Themes:** `light`, `dark`.

## Run Baselines Locally (Docker)

```bash
VITE_GOOGLE_CLIENT_ID="" npm --prefix frontend run build
docker run --rm -v "$(pwd)/frontend:/work" -w /work \
  mcr.microsoft.com/playwright:v1.66.1-noble \
  npx playwright test
```

## Update Snapshot Baselines

Only update baselines with an explicit reason stated in the commit message:

```bash
VITE_GOOGLE_CLIENT_ID="" npm --prefix frontend run build
docker run --rm --ipc=host -v "$(pwd)/frontend:/work" -w /work \
  mcr.microsoft.com/playwright:v1.66.1-noble \
  npx playwright test --update-snapshots
```

*(macOS note: if Docker Desktop does not share `/Applications/XAMPP`, stage `dist/`, `e2e/`, `playwright.config.ts`, `package*.json`, and `node_modules/{@playwright,playwright,playwright-core,@axe-core,axe-core,.bin}` in `/tmp/mf-pw`, run the container against `-v /tmp/mf-pw:/work`, then copy `e2e/__snapshots__` and `e2e/axe-baseline` back.)*

## Waves

- **Wave 1 (Phase 1):** `StripeEscrowCheckoutModal`, `OrderWorkspacePage` (`pending_payment`, `in_progress`, `delivered`, `revision_requested`, `disputed`, refunded w/ `PENDING_STRIPE_REFUND`), `WalletPage`, `DisputeResolutionPage`, Auth pages (`AuthModal` login/register, `ForgotPasswordPage`, `ResetPasswordPage`, `VerifyEmailPage`), `MainLayout` profile dropdown.
- **Wave 2 & Wave 3:** Captured right before Phase 4 migrates those routes.
