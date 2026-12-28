# MarketForge — Operations Runbook

> **Scope:** Operational procedures for MarketForge's invite-only launch (**PROVISIONAL** US/USD Stripe Connect Express flow). Run SQL commands with a read-only role first; before any mutating query, take a backup per [BACKUP_RESTORE.md](BACKUP_RESTORE.md) and obtain a second engineer's review.

---

## 0. Emergency Payment Kill Switch

Use this immediately if you detect double-charging, ledger imbalance, unexpected payout spikes, or a critical payment bug.

### Pause New Payments & Payouts (No Restart Required)

```bash
curl -sS -X POST "https://<api-host>/api/v1/admin/controls/payments-pause" \
  -H "Authorization: Bearer <ADMIN_ACCESS_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"paused": true, "reason": "INCIDENT-<id>: <short reason>"}'
```

Verify status:

```bash
curl -sS "https://<api-host>/api/v1/admin/controls" \
  -H "Authorization: Bearer <ADMIN_ACCESS_TOKEN>"
```

- **Effect:** Persisted in PostgreSQL table `platform_controls` (`control_key = 'PAYMENTS_PAUSED'`), shared across all replicas. Blocks new `POST /api/v1/payments/create-intent` and `POST /api/v1/wallet/payout` with `503 PAYMENTS_PAUSED`.
- **Does NOT block:** Stripe webhooks, in-flight refunds, order deliveries, or ledger reconciliation.
- **Hard env override:** Setting `PAYMENTS_PAUSED=true` in the environment forces paused mode even if the DB row is `false`.
- **Resume:** Repeat the `POST` with `"paused": false` and a resolution reason after verification.

---

## 1. Stuck Order

### A. Order Stuck in `PENDING_PAYMENT`
1. Inspect the order and linked Stripe PaymentIntent:
   ```sql
   SELECT id, status, amount_total, stripe_payment_intent_id, refund_status, created_at, updated_at
   FROM orders
   WHERE id = <ORDER_ID>;
   ```
2. Check `stripe_payment_intent_id` in the Stripe Dashboard (or Stripe CLI).
   - **If Stripe status is `requires_payment_method` / `canceled`:** Unpaid orders auto-cancel after `PENDING_PAYMENT_EXPIRY_HOURS` (default `24h`). Wait for expiry or cancel through the admin order endpoint with a documented reason.
   - **If Stripe status is `succeeded`:** A webhook or client confirmation was missed. Check `processed_stripe_events` for the event ID and replay the `payment_intent.succeeded` webhook from the Stripe Dashboard (see Section 5). **Never** manually update `orders.status` in SQL — doing so skips double-entry ledger posting.

### B. Order Stuck in `DELIVERED` Past 3-Day Review Window
1. Check `order_status_transitions`, `disputes`, and scheduler logs:
   ```sql
   SELECT id, status, auto_release_at, version, updated_at
   FROM orders
   WHERE id = <ORDER_ID>;

   SELECT * FROM order_status_transitions
   WHERE order_id = <ORDER_ID>
   ORDER BY created_at DESC;
   ```
2. Common causes:
   - An open dispute freezes auto-release (expected — resolve via Admin Disputes UI).
   - Optimistic lock / lock timeout conflict (scheduler retries on the next 5-minute sweep).
   - Repeated exception in logs filtered by `orderId=<ORDER_ID>` or `correlationId`. Fix the underlying error; the next sweep processes it safely in its own transaction.

---

## 2. Failed Seller Payout (`payout_requests`)

1. Inspect payout records:
   ```sql
   SELECT id, user_id, amount, status, transaction_reference, idempotency_key,
          failure_reason, created_at, updated_at
   FROM payout_requests
   WHERE status = 'FAILED' OR (status = 'PROCESSING' AND updated_at < NOW() - INTERVAL '30 minutes')
   ORDER BY updated_at DESC;
   ```
2. Check the matching Transfer in the Stripe Dashboard using `transaction_reference` (and `idempotency_key` in Stripe request logs).
3. Verify the seller's Stripe Connect Express account has `payouts_enabled = true`, no pending verification requirements, and is in the supported country (`US`, provisional).
4. **Never** debit/credit wallet balances via raw SQL `UPDATE`. Confirm whether the Stripe Transfer succeeded:
   - **Transfer succeeded in Stripe:** Reconcile status only after verifying ledger entry exists and matches the transfer amount.
   - **Transfer failed/never created:** Notify the seller to complete Connect onboarding or verify Stripe platform balance; retry through the supported payout flow once resolved.

---

## 3. Dead-Letter `FAILED` Stripe Refund

Refunds execute asynchronously with retry up to `STRIPE_REFUND_MAX_RETRIES` (default `5`). After exhausting retries, an order remains marked with `refund_status = 'FAILED'`.

1. List failed or stuck pending refunds:
   ```sql
   SELECT id, status, amount_total, stripe_payment_intent_id, refund_status,
          refund_retry_count, refund_last_error, updated_at
   FROM orders
   WHERE refund_status IN ('FAILED', 'PENDING_STRIPE_REFUND')
   ORDER BY updated_at ASC;
   ```
2. Read `refund_last_error` and cross-check the PaymentIntent in Stripe Dashboard:
   - **Already refunded in Stripe** (e.g., manual refund or duplicate outside app): Record the Stripe refund ID, confirm ledger refund entries match, and document in the incident log.
   - **Transient error / insufficient Stripe platform balance:** Top up Stripe balance or resolve the outage. Issue the refund in Stripe Dashboard **only** if you use the exact same idempotency expectation and confirm ledger alignment, or re-queue by resetting attempts only after engineering review.
   - **Card disputed / chargeback active:** Do **not** issue a refund on a disputed charge — handle via Section 4 (Chargeback).

---

## 4. Chargeback (`charge.dispute.created`)

1. Identify affected orders and ledger postings:
   ```sql
   SELECT id, status, amount_total, stripe_payment_intent_id, stripe_dispute_id,
          chargeback_status, updated_at
   FROM orders
   WHERE chargeback_status <> 'NONE'
   ORDER BY updated_at DESC;
   ```
2. Verify that `charge.dispute.created` was processed in `processed_stripe_events` and that the ledger debited `2005_ESCROW_LIABILITY` (up to remaining escrow) and booked any unrecovered shortfall to `6020_CHARGEBACK_LOSS`.
3. Immediately pause payouts for the affected order (do **not** manually refund the buyer).
4. Gather evidence in the Stripe Dashboard before Stripe's submission deadline:
   - Order requirements, delivery timestamps, messages, revision history, and buyer acceptance/activity logs.
5. Outcome:
   - **Dispute won (`charge.dispute.closed`, `won`):** Verify `reverseChargeback` ledger reversal posted cleanly.
   - **Dispute lost (`charge.dispute.closed`, `lost`):** Loss remains booked to `6020_CHARGEBACK_LOSS`; review seller account for policy/fraud action and document any manual recovery outside escrow.

---

## 5. Stripe Webhook Outage & Replay

1. Confirm webhook health:
   - Stripe Dashboard → Developers → Webhooks → inspect delivery failures and HTTP status codes (`400` signature mismatch usually means rotated/wrong `STRIPE_WEBHOOK_SECRET`; `5xx` indicates backend outage).
2. Check backend logs for webhook verification errors and ensure `STRIPE_WEBHOOK_SECRET` matches the active Stripe endpoint.
3. Once the endpoint is healthy:
   - Use **Stripe Dashboard → Resend** (or Stripe CLI) to replay failed events.
   - **Safe to replay:** `WebhookController` checks `processed_stripe_events` and ignores duplicate event IDs.
4. Confirm backlog drained:
   ```sql
   SELECT event_type, COUNT(*), MAX(processed_at) AS latest
   FROM processed_stripe_events
   WHERE processed_at >= NOW() - INTERVAL '24 hours'
   GROUP BY event_type;
   ```

---

## 6. Daily Reconciliation Mismatch

The reconciliation job runs on `STRIPE_RECONCILIATION_CRON` (default `0 0 2 * * *` UTC) and writes results to `reconciliation_reports`.

1. Inspect the latest reports:
   ```sql
   SELECT id, report_date, status, ledger_net_minor, stripe_net_minor,
          variance_minor, details, created_at
   FROM reconciliation_reports
   ORDER BY created_at DESC
   LIMIT 10;
   ```
2. If `status != 'MATCHED'` (or `marketforge.ledger.errors` increments):
   - First check if the **payment kill switch** is needed (if discrepancy is unexplained and growing, pause payments immediately per Section 0).
   - Check for pending `PENDING_STRIPE_REFUND` / `FAILED` refunds, in-flight Connect transfers, late-night Stripe settlement cutoff timing, or unrecorded `charge.dispute.*` events.
   - Verify internal ledger balance invariant (must always return `0` rows):
     ```sql
     SELECT transaction_group_id,
            SUM(CASE WHEN entry_type = 'DEBIT' THEN amount ELSE 0 END) AS debits,
            SUM(CASE WHEN entry_type = 'CREDIT' THEN amount ELSE 0 END) AS credits
     FROM financial_ledger_entries
     GROUP BY transaction_group_id
     HAVING SUM(CASE WHEN entry_type = 'DEBIT' THEN amount ELSE 0 END)
         <> SUM(CASE WHEN entry_type = 'CREDIT' THEN amount ELSE 0 END);
     ```
   - Verify escrow liability is never negative (query current balance of `2005_ESCROW_LIABILITY` in Admin Console or SQL).
   - **Never** edit or delete rows in `financial_ledger_entries`. Any correction must be a balanced reversing entry written through a reviewed service migration/admin tool.

---

## 7. Quick Diagnostics Commands

```bash
# Container health
docker compose ps
curl -fsS http://127.0.0.1:8080/actuator/health/readiness

# Recent errors by correlationId
docker compose logs --since 1h backend | grep '"level":"ERROR"'

# Database backup (before any emergency maintenance)
./scripts/backup-db.sh
```
