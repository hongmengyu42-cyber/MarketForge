import { adminApi } from '@/api';
import toast from 'react-hot-toast';
import { Modal } from '@/components/ui';
import type { AdminDashboardContext } from './useAdminDashboard';

export default function AdminOrderActionModal({ ctx }: { ctx: AdminDashboardContext }) {
  const {
    pendingOrderAction,
    setPendingOrderAction,
    orderActionReason,
    setOrderActionReason,
    orderActionSubmitting,
    setOrderActionSubmitting,
    ordersQuery,
  } = ctx;

  return (
    <>
      <Modal
        open={Boolean(pendingOrderAction)}
        onOpenChange={(open) => {
          if (!open) setPendingOrderAction(null);
        }}
        title={
          pendingOrderAction?.action === 'cancel'
            ? `Cancel Order #${pendingOrderAction.orderNumber}`
            : pendingOrderAction?.action === 'complete'
            ? `Force Complete Order #${pendingOrderAction.orderNumber}`
            : `Force Refund Order #${pendingOrderAction?.orderNumber ?? ''}`
        }
        description="A written reason is required and recorded in the order audit trail."
        footer={
          <>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => setPendingOrderAction(null)}
              disabled={orderActionSubmitting}
            >
              Cancel
            </button>
            <button
              type="button"
              className={pendingOrderAction?.action === 'cancel' ? 'btn-danger btn-sm' : 'btn-primary btn-sm'}
              disabled={orderActionSubmitting || !orderActionReason.trim() || !pendingOrderAction}
              onClick={async () => {
                if (!pendingOrderAction) return;
                const reason = orderActionReason.trim();
                if (!reason) return;
                setOrderActionSubmitting(true);
                try {
                  await adminApi.orderAction(
                    pendingOrderAction.orderId,
                    pendingOrderAction.action,
                    reason,
                  );
                  toast.success(`Order #${pendingOrderAction.orderNumber} updated`);
                  setPendingOrderAction(null);
                  setOrderActionReason('');
                  ordersQuery.refetch();
                } catch (err: unknown) {
                  const msg =
                    (err as { response?: { data?: { message?: string } } })?.response?.data
                      ?.message || 'Admin order action failed';
                  toast.error(msg);
                } finally {
                  setOrderActionSubmitting(false);
                }
              }}
            >
              {orderActionSubmitting
                ? 'Applying...'
                : pendingOrderAction?.action === 'cancel'
                ? 'Confirm Cancel'
                : pendingOrderAction?.action === 'complete'
                ? 'Confirm Complete'
                : 'Confirm Refund Request'}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          {pendingOrderAction?.action === 'force_refund' && (
            <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/40 rounded-lg p-3">
              This marks the order for refund settlement with Stripe. It is not complete until Stripe confirms REFUNDED.
            </p>
          )}
          <div>
            <label htmlFor="admin-order-action-reason" className="label">
              Reason (required)
            </label>
            <textarea
              id="admin-order-action-reason"
              rows={3}
              className="input"
              placeholder="Explain why this administrative action is being taken..."
              value={orderActionReason}
              onChange={(e) => setOrderActionReason(e.target.value)}
            />
          </div>
        </div>
      </Modal>
    </>
  );
}
