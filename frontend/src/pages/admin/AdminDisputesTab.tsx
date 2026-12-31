import { QueryErrorState } from '@/components/ui';
import { Link } from 'react-router-dom';
import { formatPrice } from '@/utils';
import { CheckCircle, Scale } from 'lucide-react';
import type { AdminDashboardContext } from './useAdminDashboard';

export default function AdminDisputesTab({ ctx }: { ctx: AdminDashboardContext }) {
  const {
    activeTab,
    setResolvingDispute,
    setCustomBuyerRefund,
    setCustomSellerPayout,
    disputesLoading,
    disputesError,
    refetchDisputes,
    disputes,
  } = ctx;

  return (
    <>
      {activeTab === 'disputes' && (
        <div className="card p-6 space-y-6">
          <div className="border-b border-border-subtle pb-4">
            <h2 className="text-lg font-bold text-fg flex items-center gap-2">
              <Scale size={20} className="text-primary-600 dark:text-primary-400" /> Dispute Arbitration Panel
            </h2>
            <p className="text-xs text-fg-muted mt-1">
              Review contested deliverables and execute binding financial settlements.
            </p>
          </div>

          {disputesLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-20 bg-surface-muted rounded-lg animate-pulse" />
              ))}
            </div>
          ) : disputesError ? (
            <QueryErrorState
              title="Unable to load disputes"
              description="The dispute panel could not be retrieved right now."
              onRetry={() => refetchDisputes()}
            />
          ) : disputes.length === 0 ? (
            <div className="text-center py-12 space-y-2">
              <CheckCircle className="mx-auto text-green-500 dark:text-emerald-400" size={36} />
              <h3 className="font-bold text-fg">No active disputes</h3>
              <p className="text-xs text-fg-muted">All customer deliveries are running smoothly!</p>
            </div>
          ) : (
            <div className="divide-y divide-border-subtle">
              {disputes.map((d) => {
                const orderNumber = d.orderNumber ?? d.order?.orderNumber ?? '—';
                const orderAmount = d.orderAmount ?? d.order?.amountTotal ?? 0;
                const raisedByName = d.raisedByName ?? d.raisedBy?.name ?? 'Participant';
                const isUnresolved = !String(d.status || '').toLowerCase().startsWith('resolved');
                const evidenceHref = `/disputes/${d.id}`;

                return (
                  <div key={d.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-xs bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-red-300 border border-red-200/50 dark:border-red-800/40 px-2 py-0.5 rounded">
                          Dispute #{d.id}
                        </span>
                        <span className="text-xs text-fg-muted">Order #{orderNumber}</span>
                      </div>
                      <span className="text-xs font-semibold uppercase px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200/50 dark:border-amber-800/40">
                        {d.status}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div>
                        <p className="text-fg-muted">Reason: <span className="font-bold text-fg">{d.reason}</span></p>
                        <p className="text-fg mt-1">{d.description || 'No detailed description provided.'}</p>
                      </div>

                      <div className="md:text-right space-y-1">
                        <p className="text-fg-muted">Raised by: <span className="font-semibold text-fg">{raisedByName}</span></p>
                        <p className="font-bold text-fg text-sm">Escrow Hold: {formatPrice(orderAmount, d.currency)}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border-subtle">
                      <Link
                        to={evidenceHref}
                        className="btn-secondary btn-sm flex items-center gap-1.5 text-xs text-primary-700 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-slate-800"
                      >
                        <Scale size={14} /> Case & Evidence Room
                      </Link>

                      {isUnresolved && (
                        <button type="button"
                          onClick={() => {
                            setResolvingDispute(d);
                            const totalDollars = orderAmount / 100;
                            const halfDollars = Math.round((orderAmount / 2)) / 100;
                            setCustomBuyerRefund(halfDollars);
                            setCustomSellerPayout(Number((totalDollars - halfDollars).toFixed(2)));
                          }}
                          className="btn-primary btn-sm flex items-center gap-1.5"
                        >
                          <Scale size={14} /> Resolve & Settle Funds
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </>
  );
}
