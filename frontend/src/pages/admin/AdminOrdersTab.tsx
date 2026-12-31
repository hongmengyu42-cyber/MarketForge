import { QueryErrorState } from '@/components/ui';
import { getRefundStatusMeta } from '@/utils';
import type { AdminDashboardContext } from './useAdminDashboard';

export default function AdminOrdersTab({ ctx }: { ctx: AdminDashboardContext }) {
  const {
    activeTab,
    setPendingOrderAction,
    setOrderActionReason,
    ordersQuery,
  } = ctx;

  return (
    <>
      {activeTab === 'orders' && (
        <div className="card overflow-hidden">
          <div className="px-6 py-4 border-b border-border-subtle flex items-center justify-between">
            <h2 className="font-semibold text-fg">Order Management</h2>
            <span className="text-xs text-fg-muted">{ordersQuery.data?.length ?? 0} orders loaded</span>
          </div>
          {ordersQuery.isLoading ? (
            <div className="p-6 space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-12 bg-surface-muted rounded-lg animate-pulse" />
              ))}
            </div>
          ) : ordersQuery.isError ? (
            <div className="p-6">
              <QueryErrorState
                title="Unable to load orders"
                description="Platform orders could not be retrieved right now."
                onRetry={() => ordersQuery.refetch()}
              />
            </div>
          ) : (ordersQuery.data ?? []).length === 0 ? (
            <div className="py-12 text-center space-y-1">
              <p className="text-sm font-semibold text-fg">No orders found</p>
              <p className="text-xs text-fg-muted">Orders placed on the marketplace will appear here.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-muted text-fg-muted uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3 font-medium">Order #</th>
                    <th className="px-4 py-3 font-medium">Buyer</th>
                    <th className="px-4 py-3 font-medium">Seller</th>
                    <th className="px-4 py-3 font-medium">Service</th>
                    <th className="px-4 py-3 font-medium">Amount</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Created</th>
                    <th className="px-4 py-3 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {(ordersQuery.data ?? []).map((order: any) => {
                    const status = String(order.status || '').toLowerCase();
                    const canCancel =
                      status === 'pending_payment' ||
                      status === 'in_progress' ||
                      status === 'revision_requested';
                    const canComplete = status === 'delivered';
                    const canForceRefund =
                      status === 'in_progress' ||
                      status === 'delivered' ||
                      status === 'revision_requested' ||
                      status === 'disputed';

                    return (
                      <tr key={order.id} className="hover:bg-surface-muted transition-colors">
                        <td className="px-4 py-3 font-mono text-indigo-600 dark:text-indigo-400">#{order.orderNumber}</td>
                        <td className="px-4 py-3 text-fg">{order.buyer?.name ?? '—'}</td>
                        <td className="px-4 py-3 text-fg">{order.seller?.name ?? '—'}</td>
                        <td className="px-4 py-3 text-fg-muted max-w-[180px] truncate">{order.listing?.title ?? 'Custom'}</td>
                        <td className="px-4 py-3 font-medium text-fg">${((order.amountTotal ?? 0) / 100).toFixed(2)}</td>
                        <td className="px-4 py-3 space-y-1">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${
                            status === 'in_progress' || status === 'revision_requested' ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200/50 dark:border-blue-800/40' :
                            status === 'released' || status === 'paid_out' ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200/50 dark:border-emerald-800/40' :
                            status === 'cancelled' || status === 'refunded' ? 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border-red-200/50 dark:border-red-800/40' :
                            status === 'disputed' ? 'bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border-orange-200/50 dark:border-orange-800/40' :
                            status === 'delivered' ? 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200/50 dark:border-purple-800/40' :
                            status === 'pending_payment' ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200/50 dark:border-amber-800/40' :
                            'bg-surface-muted text-fg-muted border-border-subtle'
                          }`}>{status.replace(/_/g, ' ')}</span>
                          {(status === 'refunded' || (order.refundStatus && order.refundStatus !== 'NONE')) && (() => {
                            const refundMeta = getRefundStatusMeta(order.refundStatus);
                            return (
                              <span
                                title={refundMeta.description}
                                className={`block w-fit ${refundMeta.badgeClass}`}
                              >
                                {refundMeta.label}
                              </span>
                            );
                          })()}
                        </td>
                        <td className="px-4 py-3 text-fg-muted">{order.createdAt ? new Date(order.createdAt).toLocaleDateString() : '—'}</td>
                        <td className="px-4 py-3 flex gap-1.5">
                          {canCancel && (
                            <button
                              type="button"
                              onClick={() => {
                                setOrderActionReason('');
                                setPendingOrderAction({
                                  orderId: order.id,
                                  orderNumber: order.orderNumber,
                                  action: 'cancel',
                                });
                              }}
                              className="px-2 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 text-xs font-medium transition-colors"
                            >Cancel</button>
                          )}
                          {canComplete && (
                            <button
                              type="button"
                              onClick={() => {
                                setOrderActionReason('');
                                setPendingOrderAction({
                                  orderId: order.id,
                                  orderNumber: order.orderNumber,
                                  action: 'complete',
                                });
                              }}
                              className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 text-xs font-medium transition-colors"
                            >Complete</button>
                          )}
                          {canForceRefund && (
                            <button
                              type="button"
                              onClick={() => {
                                setOrderActionReason('');
                                setPendingOrderAction({
                                  orderId: order.id,
                                  orderNumber: order.orderNumber,
                                  action: 'force_refund',
                                });
                              }}
                              className="px-2 py-1 rounded-lg bg-yellow-50 dark:bg-amber-950/40 text-yellow-700 dark:text-amber-400 hover:bg-yellow-100 dark:hover:bg-amber-900/40 text-xs font-medium transition-colors"
                            >Refund</button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {(ordersQuery.data ?? []).length === 0 && (
                <div className="p-8 text-center text-fg-muted text-sm">No orders found.</div>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
