import { QueryErrorState } from '@/components/ui';
import { formatPrice, formatDate } from '@/utils';
import { Wallet } from 'lucide-react';
import type { AdminDashboardContext } from './useAdminDashboard';

export default function AdminPayoutsTab({ ctx }: { ctx: AdminDashboardContext }) {
  const {
    activeTab,
    payoutFilter,
    setPayoutFilter,
    payoutsQuery,
    payouts,
    payoutActionMutation,
  } = ctx;

  return (
    <>
      {activeTab === 'payouts' && (
        <div className="card p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border-subtle pb-4">
            <div>
              <h2 className="text-lg font-bold text-fg flex items-center gap-2">
                <Wallet size={20} className="text-primary-600 dark:text-primary-400" /> Seller Withdrawal & Payout Management
              </h2>
              <p className="text-xs text-fg-muted mt-1">
                Audit and approve seller payouts across Stripe Connect Express, Bank Wire ACH, and PayPal.
              </p>
            </div>

            <div className="flex items-center gap-2">
              {(['ALL', 'PENDING', 'COMPLETED', 'REJECTED'] as const).map((filter) => (
                <button type="button"
                  key={filter}
                  onClick={() => setPayoutFilter(filter)}
                  className={`text-xs px-3 py-1.5 rounded-lg font-semibold transition-all ${
                    payoutFilter === filter
                      ? 'bg-primary-600 text-white shadow-sm'
                      : 'bg-surface-muted text-fg-muted hover:bg-surface-muted dark:hover:text-white'
                  }`}
                >
                  {filter}
                </button>
              ))}
            </div>
          </div>

          {payoutsQuery.isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-14 bg-surface-muted rounded-lg animate-pulse" />
              ))}
            </div>
          ) : payoutsQuery.isError ? (
            <QueryErrorState
              title="Unable to load payouts"
              description="The payout ledger could not be retrieved right now."
              onRetry={() => payoutsQuery.refetch()}
            />
          ) : payouts.filter((p) => payoutFilter === 'ALL' || p.status.toUpperCase() === payoutFilter).length === 0 ? (
            <div className="py-12 text-center space-y-1">
              <p className="text-sm font-semibold text-fg">No payout requests found</p>
              <p className="text-xs text-fg-muted">No withdrawals match the selected status filter.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-fg-muted uppercase bg-surface-muted border-b border-border-subtle">
                  <tr>
                    <th className="px-4 py-3">ID / Reference</th>
                    <th className="px-4 py-3">Seller / Beneficiary</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Method & Destination</th>
                    <th className="px-4 py-3">Requested At</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {payouts
                    .filter((p) => payoutFilter === 'ALL' || p.status.toUpperCase() === payoutFilter)
                    .map((p) => {
                      const isPending = p.status.toUpperCase() === 'PENDING';
                      const isCompleted = p.status.toUpperCase() === 'COMPLETED';
                      return (
                        <tr key={p.id} className="hover:bg-surface-muted dark:hover:bg-slate-800/40 transition-colors">
                          <td className="px-4 py-3 font-mono text-xs">
                            <span className="font-bold text-fg">#{p.id}</span>
                            <div className="text-fg-muted truncate max-w-[120px]">{p.transactionReference || '—'}</div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-bold text-fg">{p.userName || `User #${p.userId}`}</div>
                            <div className="text-xs text-fg-muted">{p.userEmail || '—'}</div>
                          </td>
                          <td className="px-4 py-3 font-extrabold text-fg">
                            {formatPrice(p.amount)}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <span className="font-semibold text-fg">
                              {p.payoutMethod.replace('_', ' ')}
                            </span>
                            <div className="text-fg-muted text-[11px] truncate max-w-[180px]">
                              {p.destinationDetails || 'Default account'}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-fg-muted">
                            {formatDate(p.createdAt)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                                isCompleted
                                  ? 'bg-green-100 dark:bg-emerald-950/60 text-green-800 dark:text-emerald-300 border-green-200/50 dark:border-emerald-800/40'
                                  : isPending
                                  ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200/50 dark:border-amber-800/40'
                                  : 'bg-red-100 dark:bg-rose-950/60 text-red-800 dark:text-rose-300 border-rose-200/50 dark:border-rose-800/40'
                              }`}
                            >
                              {p.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            {isPending ? (
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => payoutActionMutation.mutate({ id: p.id, action: 'approve' })}
                                  disabled={payoutActionMutation.isPending}
                                  className="text-xs font-bold px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition-colors shadow-sm"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const rawNotes = window.prompt('Enter rejection reason:');
                                    if (rawNotes === null) return;
                                    const notes = rawNotes.trim() || undefined;
                                    payoutActionMutation.mutate({ id: p.id, action: 'reject', notes });
                                  }}
                                  disabled={payoutActionMutation.isPending}
                                  className="text-xs font-bold px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors"
                                >
                                  Reject
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-fg-muted">Processed</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>

              {payouts.length === 0 && (
                <div className="p-8 text-center text-fg-muted text-sm">No payout requests recorded.</div>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
