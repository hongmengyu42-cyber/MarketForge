import { formatPrice, formatDate } from '@/utils';
import { ShoppingBag, Layers, AlertTriangle, DollarSign, BookOpen, BarChart3 } from 'lucide-react';
import type { AdminDashboardContext } from './useAdminDashboard';

export default function AdminOverviewTab({ ctx }: { ctx: AdminDashboardContext }) {
  const {
    activeTab,
    statsLoading,
    stats,
    analytics,
  } = ctx;

  return (
    <>
      {activeTab === 'overview' && (
        <div className="space-y-8">
          {/* Top KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="card p-5 space-y-1">
              <div className="flex items-center justify-between text-fg-muted text-xs font-medium">
                <span>Total Gross Volume</span>
                <DollarSign size={16} className="text-green-600" />
              </div>
              <div className="text-2xl font-black text-fg">
                {statsLoading ? '...' : formatPrice(Number(stats.totalRevenue || 0))}
              </div>
              <p className="text-[11px] text-fg-muted">Processed through Escrow</p>
            </div>

            <div className="card p-5 space-y-1">
              <div className="flex items-center justify-between text-fg-muted text-xs font-medium">
                <span>Active Orders</span>
                <ShoppingBag size={16} className="text-primary-600" />
              </div>
              <div className="text-2xl font-black text-fg">
                {stats.activeOrders} <span className="text-xs font-normal text-fg-muted">/ {stats.totalOrders} total</span>
              </div>
              <p className="text-[11px] text-fg-muted">In-progress deliverables</p>
            </div>

            <div className="card p-5 space-y-1">
              <div className="flex items-center justify-between text-fg-muted text-xs font-medium">
                <span>Active Listings</span>
                <Layers size={16} className="text-purple-600" />
              </div>
              <div className="text-2xl font-black text-fg">
                {stats.activeListings} <span className="text-xs font-normal text-fg-muted">/ {stats.totalListings} total</span>
              </div>
              <p className="text-[11px] text-fg-muted">Published services</p>
            </div>

            <div className="card p-5 space-y-1">
              <div className="flex items-center justify-between text-fg-muted text-xs font-medium">
                <span>Open Disputes</span>
                <AlertTriangle size={16} className="text-amber-600" />
              </div>
              <div className="text-2xl font-black text-fg">{stats.openDisputes}</div>
              <p className="text-[11px] text-fg-muted">Pending administrative review</p>
            </div>
          </div>

          {/* Platform Performance & Revenue Trajectory Chart (Phase 3) */}
          <div className="card p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-border-subtle pb-4">
              <div>
                <h2 className="text-lg font-bold text-fg flex items-center gap-2">
                  <BarChart3 size={20} className="text-primary-600 dark:text-primary-400" /> Platform Financial & User Growth Analytics
                </h2>
                <p className="text-xs text-fg-muted mt-0.5">
                  Macro telemetry: 6-month GMV flow, 10% platform fee revenue, and user acquisition rate
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-green-50 dark:bg-emerald-950/60 text-green-700 dark:text-emerald-400 border border-green-200 dark:border-emerald-800/40">
                  {analytics?.completionRate ?? 100}% Completion Rate
                </span>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800/40">
                  {analytics?.disputeRate ?? 0}% Dispute Rate
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Monthly GMV & Revenue Chart */}
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs font-bold text-fg">
                  <span>Monthly GMV & 10% Platform Revenue ($)</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-extrabold">
                    Net: {formatPrice(analytics?.netRevenue || 0)}
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-2 sm:gap-3 items-end h-40 border-b border-border-subtle pb-2 pt-4">
                  {(() => {
                    const trend = analytics?.monthlyTrend || [];
                    const maxGmv = Math.max(...trend.map((t: { gmv: number }) => t.gmv), 100);
                    return trend.map((item: { month: string; gmv: number; revenue: number; orderCount: number }, idx: number) => {
                      const heightPct = Math.max(8, Math.round((item.gmv / maxGmv) * 100));
                      return (
                        <div key={idx} className="flex flex-col items-center gap-1.5 h-full justify-end group">
                          <div className="text-[9px] font-bold text-primary-600 dark:text-primary-400 opacity-0 group-hover:opacity-100 transition-opacity">
                            {formatPrice(item.gmv)}
                          </div>
                          <div
                            className={`w-full max-w-[42px] rounded-t-lg transition-all duration-300 group-hover:brightness-110 flex items-end justify-center pb-1 cursor-pointer ${
                              item.gmv > 0
                                ? 'bg-gradient-to-b from-emerald-500 to-emerald-600'
                                : 'bg-slate-200 dark:bg-slate-800'
                            }`}
                            style={{ height: `${heightPct}%` }}
                          >
                            {item.orderCount > 0 && (
                              <span className="text-[9px] font-bold text-white hidden sm:inline">
                                {item.orderCount}
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] font-semibold text-fg-muted truncate w-full text-center">
                            {item.month.split(' ')[0]}
                          </span>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>

              {/* Monthly User Signups Chart */}
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs font-bold text-fg">
                  <span>New User Registrations Trajectory</span>
                  <span className="text-primary-600 dark:text-primary-400 font-extrabold">
                    Total: {stats.totalUsers}
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-2 sm:gap-3 items-end h-40 border-b border-border-subtle pb-2 pt-4">
                  {(() => {
                    const trend = analytics?.monthlyTrend || [];
                    const maxUsers = Math.max(...trend.map((t: { newUsers: number }) => t.newUsers), 10);
                    return trend.map((item: { month: string; newUsers: number }, idx: number) => {
                      const heightPct = Math.max(8, Math.round((item.newUsers / maxUsers) * 100));
                      return (
                        <div key={idx} className="flex flex-col items-center gap-1.5 h-full justify-end group">
                          <div className="text-[9px] font-bold text-primary-600 dark:text-primary-400 opacity-0 group-hover:opacity-100 transition-opacity">
                            +{item.newUsers}
                          </div>
                          <div
                            className={`w-full max-w-[42px] rounded-t-lg transition-all duration-300 group-hover:brightness-110 flex items-end justify-center pb-1 cursor-pointer ${
                              item.newUsers > 0
                                ? 'bg-gradient-to-b from-indigo-500 to-indigo-600'
                                : 'bg-slate-200 dark:bg-slate-800'
                            }`}
                            style={{ height: `${heightPct}%` }}
                          >
                            {item.newUsers > 0 && (
                              <span className="text-[9px] font-bold text-white hidden sm:inline">
                                {item.newUsers}
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] font-semibold text-fg-muted truncate w-full text-center">
                            {item.month.split(' ')[0]}
                          </span>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>
            </div>
          </div>

          {/* Double-Entry Ledger Accounts */}
          <div className="card p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-border-subtle pb-3">
              <h2 className="text-base font-bold text-fg flex items-center gap-2">
                <BookOpen size={18} className="text-primary-600 dark:text-primary-400" /> Double-Entry Financial Ledger Balances
              </h2>
              <span className="text-xs text-fg-muted font-mono">GAAP Auditable</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {stats.ledgerAccounts && stats.ledgerAccounts.length > 0 ? (
                stats.ledgerAccounts.map((acc, idx) => (
                  <div key={idx} className="p-4 rounded-xl border border-border-subtle bg-surface-muted space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-bold text-primary-700 dark:text-primary-300 bg-primary-100 dark:bg-primary-950/70 border border-primary-200/50 dark:border-primary-800/40 px-2 py-0.5 rounded">
                        {acc.code}
                      </span>
                      <span className="text-[11px] uppercase tracking-wider text-fg-muted font-semibold">
                        {acc.type}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-fg">{acc.name}</div>
                    <div className="text-xl font-bold text-fg">
                      {formatPrice(Number(acc.balance || 0))}
                    </div>
                  </div>
                ))
              ) : (
                <div className="col-span-full py-4 text-center text-xs text-fg-muted">
                  No ledger accounts loaded.
                </div>
              )}
            </div>
          </div>

          {/* Recent Ledger Audit Trail */}
          <div className="card p-6 space-y-4">
            <h2 className="text-base font-bold text-fg border-b border-border-subtle pb-3">
              Recent Ledger Audit Transactions
            </h2>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border-subtle text-fg-muted font-semibold uppercase tracking-wider">
                    <th className="pb-2">ID</th>
                    <th className="pb-2">Account</th>
                    <th className="pb-2">Type</th>
                    <th className="pb-2">Amount</th>
                    <th className="pb-2">Description</th>
                    <th className="pb-2">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {stats.recentLedgerEntries && stats.recentLedgerEntries.length > 0 ? (
                    stats.recentLedgerEntries.map((e) => (
                      <tr key={e.id} className="hover:bg-surface-muted dark:hover:bg-slate-800/40">
                        <td className="py-2.5 font-mono text-fg-muted">#{e.id}</td>
                        <td className="py-2.5 font-semibold text-fg">{e.accountCode}</td>
                        <td className="py-2.5">
                          <span
                            className={`px-2 py-0.5 rounded font-mono font-bold text-[10px] uppercase ${
                              e.entryType === 'CREDIT'
                                ? 'bg-green-100 dark:bg-emerald-950/60 text-green-700 dark:text-emerald-400 border border-green-200/50 dark:border-emerald-800/40'
                                : 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 border border-blue-200/50 dark:border-blue-800/40'
                            }`}
                          >
                            {e.entryType}
                          </span>
                        </td>
                        <td className="py-2.5 font-bold text-fg">{formatPrice(Number(e.amount || 0))}</td>
                        <td className="py-2.5 text-fg-muted truncate max-w-xs">{e.description}</td>
                        <td className="py-2.5 text-fg-muted">{formatDate(e.createdAt)}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-fg-muted">
                        No recent transactions recorded.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
