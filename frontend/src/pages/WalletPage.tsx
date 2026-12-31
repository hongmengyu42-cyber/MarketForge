import { QueryErrorState } from '@/components/ui';
import { Link } from 'react-router-dom';
import type { PayoutRequest } from '@/types';
import { Wallet, ArrowUpRight, Clock, ShieldCheck, TrendingUp, CreditCard, CheckCircle2, FileText, Search, ExternalLink, RefreshCw, Landmark } from 'lucide-react';
import { formatCurrency, formatDate } from './wallet/walletFormatters';
import { useWallet } from './wallet/useWallet';
import WalletModals from './wallet/WalletModals';

export default function WalletPage() {
  const ctx = useWallet();
  const {
    filterType,
    setFilterType,
    searchQuery,
    setSearchQuery,
    setIsWithdrawModalOpen,
    setIsStripeModalOpen,
    setActiveInvoiceOrder,
    isLoading,
    isError,
    refetch,
    wallet,
    filteredTransactions,
  } = ctx;

  if (isLoading) {
    return (
      <div className="min-h-screen bg-surface-muted dark:bg-slate-950 py-8 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto space-y-6 animate-pulse">
          <div className="h-36 rounded-2xl bg-surface border border-border-subtle" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-32 rounded-2xl bg-surface border border-border-subtle" />
            ))}
          </div>
          <div className="h-72 rounded-2xl bg-surface border border-border-subtle" />
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="min-h-screen bg-surface-muted dark:bg-slate-950 py-12 px-4 sm:px-6 lg:px-8">
        <QueryErrorState
          title="Unable to load wallet"
          description="Your escrow balances and transactions could not be loaded right now."
          onRetry={() => refetch()}
          className="max-w-xl mx-auto"
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface-muted dark:bg-slate-950 py-8 px-4 sm:px-6 lg:px-8 transition-colors">
      <div className="max-w-7xl mx-auto space-y-8">
        
        {/* Header Section */}
        <div className="bg-surface rounded-2xl border border-border-subtle p-6 sm:p-8 shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 shrink-0 rounded-xl bg-primary-50 dark:bg-primary-950/60 text-primary-600 dark:text-primary-400 flex items-center justify-center font-bold">
                  <Wallet className="w-6 h-6" />
                </div>
                <div>
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-fg tracking-tight">
                    Escrow Wallet & Payouts
                  </h1>
                  <p className="text-sm text-fg-muted">
                    Real-time escrow protection, milestone releases, and instant payouts via Stripe Connect.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button type="button"
                onClick={() => refetch()}
                className="p-2.5 rounded-xl border border-border-subtle text-fg-muted hover:bg-surface-muted transition-colors"
                title="Refresh balances"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
              
              <button type="button"
                onClick={() => setIsStripeModalOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border-subtle text-sm font-semibold text-fg hover:bg-surface-muted transition-colors shadow-sm"
              >
                <CreditCard className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                {wallet.stripeConnected ? 'Stripe Connected' : 'Connect Stripe'}
              </button>

              <button type="button"
                onClick={() => setIsWithdrawModalOpen(true)}
                disabled={wallet.availableBalance <= 0}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-600 text-sm font-semibold text-white hover:bg-primary-700 transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <ArrowUpRight className="w-4 h-4" />
                Withdraw Funds
              </button>
            </div>
          </div>

          {/* Verification Shield Callout */}
          <div className="mt-6 pt-5 border-t border-border-subtle flex flex-wrap items-center gap-y-2 gap-x-6 text-xs text-fg-muted">
            <span className="flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 rounded-full border border-emerald-100 dark:border-emerald-800/40">
              <ShieldCheck className="w-3.5 h-3.5" /> 100% Escrow Protection Guaranteed
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-blue-500 dark:text-blue-400" />
              Direct ACH & Express Payouts Enabled
            </span>
            <span className="flex items-center gap-1.5">
              <Landmark className="w-3.5 h-3.5 text-fg-muted" />
              Separated Client Holding Accounts
            </span>
          </div>
        </div>

        {/* 4 Balances KPI Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {/* Card 1: Available */}
          <div className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden">
            <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-50 dark:bg-emerald-950/20 rounded-bl-full pointer-events-none -mr-4 -mt-4 opacity-50" />
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold tracking-wider uppercase text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 rounded-md border border-emerald-200/40 dark:border-emerald-800/40">
                Available to Payout
              </span>
              <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>
            <div className="text-3xl font-extrabold text-fg tracking-tight tabular-nums">
              {formatCurrency(wallet.availableBalance)}
            </div>
            <p className="text-xs text-fg-muted mt-2">
              Cleared funds ready for immediate withdrawal to your bank or debit card.
            </p>
          </div>

          {/* Card 2: Pending Clearance */}
          <div className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden">
            <div className="absolute top-0 right-0 w-24 h-24 bg-blue-50 dark:bg-blue-950/20 rounded-bl-full pointer-events-none -mr-4 -mt-4 opacity-50" />
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold tracking-wider uppercase text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 px-2.5 py-1 rounded-md border border-blue-200/40 dark:border-blue-800/40">
                Pending Clearance
              </span>
              <div className="w-8 h-8 rounded-lg bg-blue-100 dark:bg-blue-950/80 text-blue-700 dark:text-blue-300 flex items-center justify-center">
                <Clock className="w-4 h-4" />
              </div>
            </div>
            <div className="text-3xl font-extrabold text-fg tracking-tight tabular-nums">
              {formatCurrency(wallet.pendingClearance)}
            </div>
            <p className="text-xs text-fg-muted mt-2">
              Delivered orders undergoing the standard 3-day client review safety period.
            </p>
          </div>

          {/* Card 3: In Escrow */}
          <div className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden">
            <div className="absolute top-0 right-0 w-24 h-24 bg-amber-50 dark:bg-amber-950/20 rounded-bl-full pointer-events-none -mr-4 -mt-4 opacity-50" />
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold tracking-wider uppercase text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60 px-2.5 py-1 rounded-md border border-amber-200/40 dark:border-amber-800/40">
                Secured In Escrow
              </span>
              <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                <ShieldCheck className="w-4 h-4" />
              </div>
            </div>
            <div className="text-3xl font-extrabold text-fg tracking-tight tabular-nums">
              {formatCurrency(wallet.inEscrow)}
            </div>
            <p className="text-xs text-fg-muted mt-2">
              Funds pre-funded by buyers and safely held in escrow during active order execution.
            </p>
          </div>

          {/* Card 4: Lifetime Earnings */}
          <div className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden">
            <div className="absolute top-0 right-0 w-24 h-24 bg-indigo-50 dark:bg-indigo-950/20 rounded-bl-full pointer-events-none -mr-4 -mt-4 opacity-50" />
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold tracking-wider uppercase text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-1 rounded-md border border-indigo-200/40 dark:border-indigo-800/40">
                Lifetime Earnings
              </span>
              <div className="w-8 h-8 rounded-lg bg-indigo-100 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 flex items-center justify-center">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
            <div className="text-3xl font-extrabold text-fg tracking-tight tabular-nums">
              {formatCurrency(wallet.lifetimeEarnings)}
            </div>
            <p className="text-xs text-fg-muted mt-2">
              Cumulative net earnings deposited to your account since joining MarketForge.
            </p>
          </div>
        </div>

        {/* Stripe Connect Banner */}
        <div className="bg-gradient-to-r from-slate-900 to-indigo-950 rounded-2xl p-6 text-white shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-indigo-400" />
              <h2 className="text-lg font-bold">Stripe Connect Payout Routing</h2>
              {wallet.stripeConnected ? (
                <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs px-2.5 py-0.5 rounded-full font-medium flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> Active & Verified
                </span>
              ) : (
                <span className="bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs px-2.5 py-0.5 rounded-full font-medium">
                  Setup Required
                </span>
              )}
            </div>
            <p className="text-sm text-slate-300 max-w-2xl">
              {wallet.stripeConnected
                ? `Connected Stripe Express ID: ${wallet.stripeAccountId || 'acct_mf_express_verified'}. Payouts route automatically into your registered bank account.`
                : 'Link your Stripe Connect Express account to enable instant card payouts and bank transfers with 0% processing markup.'}
            </p>
          </div>

          <button type="button"
            onClick={() => setIsStripeModalOpen(true)}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-sm font-semibold transition-colors flex-shrink-0"
          >
            {wallet.stripeConnected ? 'Manage Stripe Account' : 'Connect Stripe Express'}
          </button>
        </div>

        {/* Unified Transaction Statement Ledger */}
        <div className="bg-surface rounded-2xl border border-border-subtle shadow-sm overflow-hidden">
          <div className="p-6 border-b border-border-subtle flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-fg">Wallet Activity & Statement Ledger</h2>
              <p className="text-xs text-fg-muted">
                Detailed audit trail of escrow releases, milestones, fee deductions, and withdrawal transfers.
              </p>
            </div>

            {/* Filter Tabs & Search */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-fg-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  aria-label="Search wallet transactions"
                  placeholder="Search order or title..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 pr-3 py-1.5 text-xs rounded-lg border border-border-subtle bg-surface text-fg placeholder-gray-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-primary-500 w-48 sm:w-56"
                />
              </div>

              <div className="inline-flex max-w-full overflow-x-auto scrollbar-hide rounded-lg border border-border-subtle p-1 bg-surface-muted text-xs font-medium">
                {(['ALL', 'EARNINGS', 'ESCROW', 'WITHDRAWAL'] as const).map((tab) => (
                  <button type="button"
                    key={tab}
                    onClick={() => setFilterType(tab)}
                    className={`px-3 py-1 rounded-md whitespace-nowrap transition-all ${
                      filterType === tab
                        ? 'bg-surface dark:bg-slate-700 text-fg shadow-sm font-semibold'
                        : 'text-fg-muted hover:text-fg'
                    }`}
                  >
                    {tab === 'ALL' && 'All'}
                    {tab === 'EARNINGS' && 'Earnings'}
                    {tab === 'ESCROW' && 'Escrow Holds'}
                    {tab === 'WITHDRAWAL' && 'Withdrawals'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-fg-muted">
              <thead className="bg-surface-muted text-xs uppercase tracking-wider text-fg-muted font-semibold border-b border-border-subtle">
                <tr>
                  <th className="px-6 py-3.5">Date</th>
                  <th className="px-6 py-3.5">Description & Reference</th>
                  <th className="px-6 py-3.5">Category</th>
                  <th className="px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5 text-right">Amount</th>
                  <th className="px-6 py-3.5 text-right">Invoice</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle font-normal">
                {isLoading ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-fg-muted">
                      Loading financial ledger...
                    </td>
                  </tr>
                ) : filteredTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-fg-muted">
                      No transactions recorded in this period.
                    </td>
                  </tr>
                ) : (
                  filteredTransactions.map((tx) => {
                    const isPositive = tx.type === 'ESCROW_RELEASE' || tx.type === 'MILESTONE_RELEASE';
                    const isWithdrawal = tx.type === 'WITHDRAWAL';
                    const isEscrow = tx.type === 'ESCROW_CAPTURE' || tx.type === 'HELD_IN_ESCROW';

                    return (
                      <tr key={tx.id} className="hover:bg-surface-muted dark:hover:bg-slate-800/40 transition-colors">
                        <td className="px-6 py-4 whitespace-nowrap text-xs text-fg-muted">
                          {formatDate(tx.date)}
                        </td>
                        <td className="px-6 py-4">
                          <div className="font-semibold text-fg">{tx.title}</div>
                          {tx.orderId != null && tx.orderNumber ? (
                            <Link
                              to={`/orders/${tx.orderId}`}
                              className="text-xs text-primary-600 hover:text-primary-700 dark:text-primary-400 dark:hover:text-primary-300 flex items-center gap-1 mt-0.5"
                            >
                              Order #{tx.orderNumber} <ExternalLink className="w-3 h-3" />
                            </Link>
                          ) : tx.orderNumber ? (
                            <div className="text-xs text-fg-muted font-mono mt-0.5">
                              Ref: {tx.orderNumber}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          {tx.type === 'ESCROW_RELEASE' && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-100 dark:bg-emerald-950/35 dark:text-emerald-300 dark:border-emerald-800/40">
                              Earning Released
                            </span>
                          )}
                          {tx.type === 'MILESTONE_RELEASE' && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-100 dark:bg-emerald-950/35 dark:text-emerald-300 dark:border-emerald-800/40">
                              Milestone Released
                            </span>
                          )}
                          {(tx.type === 'ESCROW_CAPTURE' || tx.type === 'HELD_IN_ESCROW') && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-100 dark:bg-blue-950/35 dark:text-blue-300 dark:border-blue-800/40">
                              Escrow Hold
                            </span>
                          )}
                          {tx.type === 'WITHDRAWAL' && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-100 dark:bg-purple-950/35 dark:text-purple-300 dark:border-purple-800/40">
                              Payout Transfer
                            </span>
                          )}
                          {tx.type === 'PLATFORM_FEE' && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-surface-muted text-fg">
                              Platform Fee
                            </span>
                          )}
                          {tx.type === 'REFUND' && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-surface-muted text-fg border border-border-subtle">
                              Refund
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-medium ${
                              tx.status === 'COMPLETED'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : tx.status === 'HELD_IN_ESCROW'
                                ? 'text-blue-700 dark:text-sky-400'
                                : tx.status === 'PROCESSING'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-fg-muted'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                tx.status === 'COMPLETED'
                                  ? 'bg-emerald-500'
                                  : tx.status === 'HELD_IN_ESCROW'
                                  ? 'bg-blue-500'
                                  : tx.status === 'PROCESSING'
                                  ? 'bg-amber-500'
                                  : 'bg-slate-400'
                              }`}
                            />
                            {tx.status?.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-right font-semibold tabular-nums">
                          <span
                            className={
                              isPositive
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : isWithdrawal
                                ? 'text-rose-600 dark:text-rose-400'
                                : isEscrow
                                ? 'text-blue-600 dark:text-sky-400'
                                : 'text-fg'
                            }
                          >
                            {isPositive ? '+' : (isWithdrawal || tx.amount < 0) ? '-' : ''}
                            {formatCurrency(Math.abs(tx.amount))}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-right">
                          {tx.orderId ? (
                            <button type="button"
                              onClick={() => setActiveInvoiceOrder(tx.orderId!)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-fg hover:text-primary-600 hover:bg-surface-muted transition-colors"
                            >
                              <FileText className="w-3.5 h-3.5" /> Invoice
                            </button>
                          ) : (
                            <span className="text-xs text-fg-muted">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Past Payout Requests Table */}
        {wallet.payoutRequests && wallet.payoutRequests.length > 0 && (
          <div className="bg-surface rounded-2xl border border-border-subtle shadow-sm p-6 space-y-4">
            <h2 className="text-lg font-bold text-fg">Withdrawal Request Records</h2>
            <div className="divide-y divide-border-subtle">
              {wallet.payoutRequests.map((payout: PayoutRequest) => (
                <div key={payout.id} className="py-3 flex items-center justify-between">
                  <div className="space-y-0.5">
                    <div className="text-sm font-semibold text-fg flex items-center gap-2">
                      <span>{payout.payoutMethod?.replace('_', ' ')}</span>
                      <span className="text-xs font-mono text-fg-muted">({payout.transactionReference})</span>
                    </div>
                    <div className="text-xs text-fg-muted">
                      Requested on {formatDate(payout.createdAt)}
                      {payout.destinationDetails && ` • Destination: ${payout.destinationDetails}`}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-fg">{formatCurrency(payout.amount)}</div>
                    <span
                      className={`text-xs font-semibold ${
                        payout.status === 'COMPLETED'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : payout.status === 'PROCESSING'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-fg-muted'
                      }`}
                    >
                      {payout.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

      </div>

      <WalletModals ctx={ctx} />
    </div>
  );
}
