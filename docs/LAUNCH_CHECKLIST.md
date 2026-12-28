# MarketForge — Invite-Only Launch Checklist

> **Launch Context (PROVISIONAL):** Stripe Connect Express flow currently assumes **US buyers and sellers only, single currency `USD`**. Any expansion to other countries, multi-currency pricing, or alternative payout rails requires legal/tax confirmation and Stripe integration review before launch.

Use this checklist as the go/no-go gate before opening MarketForge to real, invite-only users. Do **not** proceed to public traffic if any **Blocker** item is unchecked.

---

## 1. Money-Path Correctness (Go/No-Go)

- [ ] All money columns use integer minor units (`BIGINT`, USD cents) with `currency = 'USD'`. Zero floating-point math in payment, fee, refund, or ledger code.
- [ ] Platform fee rule verified: buyer pays listed price, fee is deducted from order amount (`HALF_UP` via `Math.multiplyExact`), rate is snapshotted at order creation.
- [ ] Pro-rata refund fee reversal verified: cumulative refund math, delta-only posting. (Note: Stripe's processing fee is not recovered on refunds.)
- [ ] Double-entry ledger enforces balanced entries (debits = credits) in both service and PostgreSQL, append-only rows, and UNIQUE idempotency keys per business event.
- [ ] Order state machine enforces guarded transitions with fixed locking order (`Order` first), `@Version` optimistic locking, lock timeout mapped to `409 Conflict`, and no row locks held across Stripe network calls.
- [ ] `orders.stripe_payment_intent_id` UNIQUE constraint active; `metadata.order_id` verified on capture.
- [ ] `OrderSchedulerService` runs safe multi-instance sweeps (`SKIP LOCKED`), one transaction per order, with structured error logging.
- [ ] Stripe webhook endpoint verifies signature against the **raw request body**, deduplicates via `processed_stripe_events`, handles `charge.dispute.created` chargebacks (`6020_CHARGEBACK_LOSS`), and passes daily reconciliation (`reconciliation_reports`).
- [ ] Stripe live mode keys configured (`sk_live_...`, `whsec_...`, `pk_live_...`); `MOCK_PAYMENTS_ENABLED=false` confirmed (prod startup fails if true).
- [ ] End-to-end live-mode \$10.00 canary order tested (create, fund, deliver, approve, Connect payout, refund, reconcile against Stripe Dashboard).

## 2. Security Hardening (Go/No-Go)

- [ ] Production secrets set via environment (never committed): `DB_PASSWORD`, `JWT_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `GOOGLE_CLIENT_ID`, and `VAULT_SECRET` (required if `FEATURE_IP_CERTIFICATE_ENABLED=true`).
- [ ] `APP_SECURITY_STRICT=true` verified; Swagger UI and `/api-docs` disabled in `prod`.
- [ ] `DataSeeder` demo accounts confirmed disabled under `prod` profile; `ADMIN_BOOTSTRAP_EMAIL`/`ADMIN_BOOTSTRAP_PASSWORD` cleared after initial admin creation.
- [ ] Auth tokens: short-lived access JWT (15 min) + rotating `HttpOnly` `mf_refresh` cookie (`AUTH_COOKIE_SECURE=true`, `AUTH_COOKIE_SAME_SITE=Lax`, `Origin` allowlist enforced).
- [ ] Google OAuth ID token verifies signature, `aud`, `iss`, `exp`, and `email_verified`.
- [ ] IDOR authorization verified across orders, deliveries, disputes, messages, conversations, wallet, and file uploads; WebSocket STOMP `CONNECT`/`SUBSCRIBE`/`SEND` checks active.
- [ ] Rate limiting backed by PostgreSQL (`rate_limit_buckets`) using `TRUSTED_PROXY_REGEX` aligned with the real reverse proxy IP range.
- [ ] File uploads stored with UUID filenames, magic-byte validation, and `ImageIO` re-encoding; security headers (`CSP`, `HSTS`, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`) verified on live responses.
- [ ] **Persistent object storage dependency (avatars & uploads):** migrate uploaded media off local container disk to durable object storage (S3, Cloudflare R2, or GCS) before public launch. Currently `MainLayout.tsx` and `useProfile.ts` fall back to device-local `localStorage` (`mf_avatar_${user.id}`) if container disk files are wiped on redeploy — this fallback is intentionally NOT patched in v1 and must be retired once object storage is wired.
- [ ] `npm audit --audit-level=high` and backend dependency scan reviewed with no unmitigated Critical/High vulnerabilities.

## 3. Feature Flags & Launch Scope (Go/No-Go)

Confirm `GET /api/v1/config/features` returns `false` for all deferred Phase 3 features at launch:

- [ ] `ipCertificateEnabled: false`
- [ ] `assessmentsEnabled: false`
- [ ] `nonStripePayoutsEnabled: false` (Stripe Connect Express only)
- [ ] `milestonesEnabled: false`
- [ ] `blindReviewAutoRevealEnabled: false`
- [ ] `topRatedAutoPromotionEnabled: false`
- [ ] `customSplitDisputesEnabled: false` (100% refund or 100% payout only)

## 4. Soft-Launch Controls (Go/No-Go)

- [ ] `INVITE_ONLY_ENABLED=true` in production with either `ALLOWED_EMAILS` populated or a strong secret `INVITE_CODE` distributed privately.
- [ ] `MAX_ORDER_AMOUNT_CENTS=100000` (\$1,000.00 default) confirmed appropriate for pilot cohort.
- [ ] `MAX_USER_DAILY_VOLUME_CENTS=200000` (\$2,000.00 default) confirmed appropriate for pilot cohort.
- [ ] `MIN_ORDER_AMOUNT_CENTS=1000` (\$10.00 default) confirmed.
- [ ] Admin payment kill switch (`POST /api/v1/admin/controls/payments-pause`) smoke-tested in staging (`paused=true` returns `503 PAYMENTS_PAUSED`; `paused=false` restores service).

## 5. Operability & Recovery (Go/No-Go)

- [ ] Fresh PostgreSQL 16 database boots cleanly using Flyway migrations only (`ddl-auto: validate`).
- [ ] TLS termination active in front of the app (`frontend/nginx-tls.conf.template` or cloud LB), DB and backend ports not exposed publicly.
- [ ] Non-root containers healthy (`backend` and `frontend` health checks green).
- [ ] Structured JSON logs flowing to centralized log store with `correlationId`, zero PII/tokens/card data logged.
- [ ] Spring Boot Actuator health/metrics endpoints secured and scraped/alerted on:
  - `marketforge.stripe.payment.failures`
  - `marketforge.ledger.errors`
  - webhook failures, scheduler failures, reconciliation mismatches, `FAILED` refunds.
- [ ] Automated daily PostgreSQL backups configured and restore procedure ([BACKUP_RESTORE.md](BACKUP_RESTORE.md)) verified on a scratch database.
- [ ] Operators have reviewed [RUNBOOK.md](RUNBOOK.md) and know how to trigger the payment kill switch.
- [ ] CI pipeline green on the release commit (`./backend/mvnw -f backend/pom.xml verify -B`, frontend build + Vitest).

## 6. Needs Human / Lawyer Confirmation (REQUIRED BEFORE REAL MONEY)

> The engineering audit cannot verify legal, regulatory, or Stripe account-level obligations. A qualified attorney, accountant, and Stripe representative must confirm each item below:

- [ ] **Terms of Service** — including plain-text IP assignment clause (replacing the deferred IP Assignment Certificate), dispute resolution rules, escrow/review window (3-day auto-release), and refund/chargeback responsibility.
- [ ] **Privacy Policy & Data Protection** — data retention schedule, cookie disclosure (`mf_refresh`), third-party processors (Stripe, Google OAuth, email provider, hosting), and GDPR/CCPA data export & deletion workflow (not automated in v1).
- [ ] **Money Transmission / Marketplace Compliance (US provisional scope)** — confirm that MarketForge's Stripe Connect Express flow (separate charges and transfers vs. destination charges, escrow holding period, and fund custody) does not trigger state money-transmitter licensing obligations.
- [ ] **Stripe Platform Approval & Account Configuration** — verify Stripe Connect platform profile approval, Express onboarding requirements, payout schedules, negative balance liability settings, and dispute evidence SLA.
- [ ] **Seller Tax Reporting** — confirm IRS Form 1099-K / W-9 collection responsibilities (whether handled by Stripe Connect or MarketForge) and state sales tax / marketplace facilitator obligations.
- [ ] **Restricted Services Policy** — prohibited categories list aligned with Stripe's Restricted Businesses policy.
- [ ] **Launch Geography & Hosting Decision** — finalize target launch countries beyond provisional US-only and production hosting topology (single VPS vs. managed cloud HA) before scaling past invite-only (<100 users).

## 7. Soft-Launch Rollout Sequence

1. Deploy release tag with `INVITE_ONLY_ENABLED=true` and `PAYMENTS_PAUSED=true`.
2. Run DB migrations check, Actuator health check, and `GET /api/v1/config/features`.
3. Create initial admin account (then remove `ADMIN_BOOTSTRAP_EMAIL`/`ADMIN_BOOTSTRAP_PASSWORD` from env and restart).
4. Set `PAYMENTS_PAUSED=false` via admin console / API (`POST /api/v1/admin/controls/payments-pause`).
5. Execute one real \$10.00 end-to-end canary order and confirm daily reconciliation report matches Stripe.
6. Invite first cohort (5–10 trusted users) and monitor logs, metrics, and reconciliation daily for 7 days before expanding.
