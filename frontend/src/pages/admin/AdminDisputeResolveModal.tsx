import { Modal } from '@/components/ui';
import { formatPrice } from '@/utils';
import type { AdminDashboardContext } from './useAdminDashboard';

export default function AdminDisputeResolveModal({ ctx }: { ctx: AdminDashboardContext }) {
  const {
    resolvingDispute,
    setResolvingDispute,
    verdict,
    setVerdict,
    rulingNotes,
    setRulingNotes,
    customBuyerRefund,
    setCustomBuyerRefund,
    customSellerPayout,
    setCustomSellerPayout,
    resolveDisputeMutation,
    featureFlags,
  } = ctx;

  const escrowAmountCents =
    resolvingDispute?.orderAmount ?? resolvingDispute?.order?.amountTotal ?? 0;

  return (
    <Modal
      open={Boolean(resolvingDispute)}
      onOpenChange={(open) => {
        if (!open) setResolvingDispute(null);
      }}
      title={resolvingDispute ? `Arbitrate Dispute #${resolvingDispute.id}` : 'Arbitrate Dispute'}
      description={
        resolvingDispute
          ? `Order #${resolvingDispute.orderNumber ?? resolvingDispute.order?.orderNumber ?? '—'} • Raised by ${resolvingDispute.raisedByName ?? resolvingDispute.raisedBy?.name ?? 'Participant'}`
          : undefined
      }
      footer={
        <>
          <button
            type="button"
            onClick={() => setResolvingDispute(null)}
            disabled={resolveDisputeMutation.isPending}
            className="btn-secondary btn-sm"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              if (!resolvingDispute) return;
              resolveDisputeMutation.mutate({
                id: resolvingDispute.id,
                data: {
                  verdict,
                  rulingNotes: rulingNotes.trim(),
                  customBuyerRefundAmount:
                    verdict === 'custom_split' ? Math.round(customBuyerRefund * 100) : undefined,
                  customSellerPayoutAmount:
                    verdict === 'custom_split' ? Math.round(customSellerPayout * 100) : undefined,
                },
              });
            }}
            disabled={resolveDisputeMutation.isPending || !rulingNotes.trim() || !resolvingDispute}
            className="btn-primary btn-sm"
          >
            {resolveDisputeMutation.isPending ? 'Executing Ledger Settle...' : 'Execute Binding Verdict'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="p-3 bg-amber-50 dark:bg-amber-950/40 rounded-xl border border-amber-200 dark:border-amber-800/40 text-xs text-amber-900 dark:text-amber-300 flex justify-between items-center">
          <span>Escrow at Stake:</span>
          <strong className="text-sm font-bold text-fg">
            {formatPrice(escrowAmountCents, resolvingDispute?.currency)}
          </strong>
        </div>

        <div>
          <label htmlFor="admin-dispute-verdict" className="label">
            Arbitration Verdict
          </label>
          <select
            id="admin-dispute-verdict"
            value={verdict}
            onChange={(e) => setVerdict(e.target.value)}
            className="input text-sm"
          >
            <option value="refund_buyer">Refund Buyer (100% refund from Escrow)</option>
            <option value="payout_seller">Payout Seller (100% release deliverable)</option>
            {featureFlags.customSplitDisputesEnabled && (
              <>
                <option value="split_50_50">Split 50 / 50 (Fair compromise)</option>
                <option value="custom_split">Custom Split ($X Refund / $Y Payout)</option>
              </>
            )}
          </select>
        </div>

        {featureFlags.customSplitDisputesEnabled && verdict === 'custom_split' && (
          <div className="grid grid-cols-2 gap-3 p-3 bg-surface-muted rounded-2xl border border-border-subtle">
            <div>
              <label htmlFor="admin-custom-buyer-refund" className="block text-[11px] font-bold text-fg mb-1">
                Buyer Refund ($)
              </label>
              <input
                id="admin-custom-buyer-refund"
                type="number"
                step="0.01"
                min="0"
                value={customBuyerRefund}
                onChange={(e) => setCustomBuyerRefund(Number(e.target.value))}
                className="input text-xs"
              />
            </div>
            <div>
              <label htmlFor="admin-custom-seller-payout" className="block text-[11px] font-bold text-fg mb-1">
                Seller Payout ($)
              </label>
              <input
                id="admin-custom-seller-payout"
                type="number"
                step="0.01"
                min="0"
                value={customSellerPayout}
                onChange={(e) => setCustomSellerPayout(Number(e.target.value))}
                className="input text-xs"
              />
            </div>
          </div>
        )}

        <div>
          <label htmlFor="admin-dispute-ruling-notes" className="label">
            Official Ruling Notes (Permanent record)
          </label>
          <textarea
            id="admin-dispute-ruling-notes"
            value={rulingNotes}
            onChange={(e) => setRulingNotes(e.target.value)}
            rows={4}
            placeholder="State the findings, contractual terms evaluated, and reason for the ruling..."
            className="input text-sm"
            required
          />
        </div>
      </div>
    </Modal>
  );
}
