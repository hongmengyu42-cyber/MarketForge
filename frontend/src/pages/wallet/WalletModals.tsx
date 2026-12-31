import { ArrowUpRight, ShieldCheck, CreditCard, Building, CheckCircle2, FileText, Printer, X, ExternalLink } from 'lucide-react';
import { QueryErrorState } from '@/components/ui';
import { formatCurrency } from './walletFormatters';
import type { WalletContext } from './useWallet';

export default function WalletModals({ ctx }: { ctx: WalletContext }) {
  const {
    featureFlags,
    isWithdrawModalOpen,
    setIsWithdrawModalOpen,
    withdrawAmount,
    setWithdrawAmount,
    withdrawMethod,
    setWithdrawMethod,
    destinationDetails,
    setDestinationDetails,
    isStripeModalOpen,
    setIsStripeModalOpen,
    customStripeId,
    setCustomStripeId,
    activeInvoiceOrder,
    setActiveInvoiceOrder,
    wallet,
    invoice,
    isInvoiceLoading,
    payoutMutation,
    stripeConnectMutation,
    handleWithdrawSubmit,
    handleSetQuickPercentage,
  } = ctx;

  return (
    <>
      {/* ──── MODAL: Request Withdrawal ──── */}
      {isWithdrawModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-surface rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-border-subtle text-fg">
            <div className="p-6 border-b border-border-subtle flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
                  <ArrowUpRight className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-fg text-lg">Withdraw Earnings</h3>
                  <p className="text-xs text-fg-muted">Fast payout straight to your connected method</p>
                </div>
              </div>
              <button type="button"
                aria-label="Close withdraw modal"
                onClick={() => setIsWithdrawModalOpen(false)}
                className="p-1 rounded-lg text-fg-muted hover:text-fg dark:hover:text-white hover:bg-surface-muted"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleWithdrawSubmit} className="p-6 space-y-5">
              {/* Available balance highlight */}
              <div className="p-4 rounded-xl bg-surface-muted border border-border-subtle flex items-center justify-between">
                <div>
                  <p className="text-xs text-fg-muted uppercase tracking-wider font-semibold">Available Balance</p>
                  <p className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {formatCurrency(wallet.availableBalance)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleSetQuickPercentage(100)}
                  className="px-3 py-1 rounded-lg text-xs font-semibold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-200 dark:hover:bg-emerald-900 transition-colors"
                >
                  Max (100%)
                </button>
              </div>

              {/* Amount input */}
              <div>
                <label className="block text-xs font-semibold text-fg uppercase tracking-wider mb-1.5">
                  Amount to Withdraw (USD)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-muted font-bold">$</span>
                  <input
                    type="number"
                    step="0.01"
                    min="10"
                    max={wallet.availableBalance / 100}
                    placeholder="0.00"
                    value={withdrawAmount}
                    onChange={(e) => setWithdrawAmount(e.target.value)}
                    required
                    className="w-full pl-8 pr-4 py-2.5 rounded-xl border border-border-subtle bg-surface focus:outline-none focus:ring-2 focus:ring-primary-500 text-lg font-bold text-fg"
                  />
                </div>
                {/* Quick percent pills */}
                <div className="flex gap-2 mt-2">
                  {[25, 50, 75, 100].map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handleSetQuickPercentage(p)}
                      className="flex-1 py-1 text-xs rounded-lg border border-border-subtle text-fg-muted hover:bg-surface-muted font-medium"
                    >
                      {p}%
                    </button>
                  ))}
                </div>
              </div>

              {/* Method select */}
              <div>
                <label className="block text-xs font-semibold text-fg uppercase tracking-wider mb-1.5">
                  Payout Method
                </label>
                <div className="space-y-2">
                  <label className="flex items-center gap-3 p-3 rounded-xl border border-border-subtle cursor-pointer hover:bg-surface-muted has-[:checked]:border-primary-600 dark:has-[:checked]:border-primary-500 has-[:checked]:bg-primary-50/30 dark:has-[:checked]:bg-primary-950/30">
                    <input
                      type="radio"
                      name="payoutMethod"
                      value="STRIPE_CONNECT"
                      checked={withdrawMethod === 'STRIPE_CONNECT'}
                      onChange={() => setWithdrawMethod('STRIPE_CONNECT')}
                      className="text-primary-600 focus:ring-primary-500"
                    />
                    <div className="flex-1">
                      <div className="flex items-center gap-1.5 text-sm font-bold text-fg">
                        <CreditCard className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                        Stripe Connect Express
                      </div>
                      <p className="text-xs text-fg-muted">Fast direct deposit or instant debit card transfer</p>
                    </div>
                  </label>

                  {featureFlags.nonStripePayoutsEnabled && (
                    <>
                      <label className="flex items-center gap-3 p-3 rounded-xl border border-border-subtle cursor-pointer hover:bg-surface-muted has-[:checked]:border-primary-600 dark:has-[:checked]:border-primary-500 has-[:checked]:bg-primary-50/30 dark:has-[:checked]:bg-primary-950/30">
                        <input
                          type="radio"
                          name="payoutMethod"
                          value="BANK_TRANSFER"
                          checked={withdrawMethod === 'BANK_TRANSFER'}
                          onChange={() => setWithdrawMethod('BANK_TRANSFER')}
                          className="text-primary-600 focus:ring-primary-500"
                        />
                        <div className="flex-1">
                          <div className="flex items-center gap-1.5 text-sm font-bold text-fg">
                            <Building className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                            Direct Bank Wire / ACH
                          </div>
                          <p className="text-xs text-fg-muted">1-3 business days standard bank routing</p>
                        </div>
                      </label>

                      <label className="flex items-center gap-3 p-3 rounded-xl border border-border-subtle cursor-pointer hover:bg-surface-muted has-[:checked]:border-primary-600 dark:has-[:checked]:border-primary-500 has-[:checked]:bg-primary-50/30 dark:has-[:checked]:bg-primary-950/30">
                        <input
                          type="radio"
                          name="payoutMethod"
                          value="PAYPAL"
                          checked={withdrawMethod === 'PAYPAL'}
                          onChange={() => setWithdrawMethod('PAYPAL')}
                          className="text-primary-600 focus:ring-primary-500"
                        />
                        <div className="flex-1">
                          <div className="flex items-center gap-1.5 text-sm font-bold text-fg">
                            <ExternalLink className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                            PayPal Account
                          </div>
                          <p className="text-xs text-fg-muted">Sent directly to your PayPal registered email</p>
                        </div>
                      </label>
                    </>
                  )}
                </div>
              </div>

              {/* Destination details input */}
              {withdrawMethod !== 'STRIPE_CONNECT' && (
                <div>
                  <label className="block text-xs font-semibold text-fg uppercase tracking-wider mb-1.5">
                    {withdrawMethod === 'PAYPAL' ? 'PayPal Email Address' : 'Bank Account / IBAN details'}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={withdrawMethod === 'PAYPAL' ? 'your-paypal@example.com' : 'Routing #, Account # or IBAN'}
                    value={destinationDetails}
                    onChange={(e) => setDestinationDetails(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-border-subtle bg-surface text-sm dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
              )}

              <div className="pt-2 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setIsWithdrawModalOpen(false)}
                  className="w-1/2 py-2.5 rounded-xl border border-border-subtle text-sm font-semibold text-fg hover:bg-surface-muted transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={payoutMutation.isPending}
                  className="w-1/2 py-2.5 rounded-xl bg-primary-600 text-sm font-semibold text-white hover:bg-primary-700 transition-colors shadow-sm disabled:opacity-50"
                >
                  {payoutMutation.isPending ? 'Processing...' : 'Confirm Withdrawal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ──── MODAL: Stripe Connect Onboarding ──── */}
      {isStripeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-surface rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-border-subtle text-fg">
            <div className="p-6 border-b border-border-subtle flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-fg text-lg">Stripe Connect Express</h3>
                  <p className="text-xs text-fg-muted">Direct payouts & automated tax compliance</p>
                </div>
              </div>
              <button type="button"
                aria-label="Close Stripe Connect modal"
                onClick={() => setIsStripeModalOpen(false)}
                className="p-1 rounded-lg text-fg-muted hover:text-fg dark:hover:text-white hover:bg-surface-muted"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="space-y-3 text-sm text-fg-muted">
                <p>
                  MarketForge partners with <strong>Stripe Express</strong> to deliver payouts directly to your local bank account or debit card in 130+ currencies with automated 1099 tax handling.
                </p>
                <div className="bg-surface-muted p-3.5 rounded-xl border border-slate-100 dark:border-slate-700/60 space-y-2 text-xs">
                  <div className="flex items-center gap-2 text-fg font-semibold">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" /> Instant verification & zero setup fee
                  </div>
                  <div className="flex items-center gap-2 text-fg font-semibold">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" /> Same-day transfers to supported debit cards
                  </div>
                  <div className="flex items-center gap-2 text-fg font-semibold">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" /> Compliant escrow holding regulations
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-fg uppercase tracking-wider mb-1.5">
                  Custom Stripe Account ID (Optional / Test Mode)
                </label>
                <input
                  type="text"
                  placeholder="e.g. acct_1N4xxxx or leave empty for auto-generation"
                  value={customStripeId}
                  onChange={(e) => setCustomStripeId(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-border-subtle bg-surface text-sm dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                />
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsStripeModalOpen(false)}
                  className="w-1/2 py-2.5 rounded-xl border border-border-subtle text-sm font-semibold text-fg hover:bg-surface-muted"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => stripeConnectMutation.mutate(customStripeId || undefined)}
                  disabled={stripeConnectMutation.isPending}
                  className="w-1/2 py-2.5 rounded-xl bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700 shadow-sm disabled:opacity-50"
                >
                  {stripeConnectMutation.isPending ? 'Connecting...' : 'Authorize Stripe'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ──── MODAL: Printable Tax Invoice ──── */}
      {activeInvoiceOrder != null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in overflow-y-auto">
          <div className="bg-surface rounded-2xl shadow-2xl max-w-2xl w-full my-8 border border-border-subtle overflow-hidden">
            {/* Modal action bar (hidden in print) */}
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between print:hidden">
              <span className="text-sm font-semibold flex items-center gap-2">
                <FileText className="w-4 h-4 text-primary-400" /> MarketForge Tax Invoice
              </span>
              <div className="flex items-center gap-2">
                <button type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold transition-colors"
                >
                  <Printer className="w-3.5 h-3.5" /> Print / Save PDF
                </button>
                <button type="button"
                  aria-label="Close invoice modal"
                  onClick={() => setActiveInvoiceOrder(null)}
                  className="p-1 rounded-lg text-fg-muted hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Printable Invoice Sheet */}
            <div className="p-8 sm:p-10 space-y-8 bg-surface text-fg" id="printable-invoice">
              {ctx.isInvoiceError ? (
                <QueryErrorState
                  title="Unable to load invoice"
                  description="The invoice document could not be loaded right now."
                  onRetry={() => ctx.refetchInvoice()}
                />
              ) : isInvoiceLoading || !invoice ? (
                <div className="py-16 text-center text-fg-muted">Loading invoice document...</div>
              ) : (
                <>
                  {/* Top Branding & Invoice No */}
                  <div className="flex items-start justify-between border-b border-border-subtle pb-6">
                    <div>
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-primary-600 text-white font-black text-lg flex items-center justify-center">
                          M
                        </div>
                        <span className="text-xl font-black tracking-tight text-fg">
                          Market<span className="text-primary-600">Forge</span>
                        </span>
                      </div>
                      <p className="text-xs text-fg-muted mt-1">Escrow Platform & Verified Freelance Marketplace</p>
                    </div>

                    <div className="text-right">
                      <div className="text-2xl font-black text-fg">{invoice.invoiceNumber}</div>
                      <div className="text-xs text-fg-muted mt-1">
                        Issue Date: {new Date(invoice.issueDate).toLocaleDateString()}
                      </div>
                      <span className={`inline-block mt-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                        invoice.status?.toUpperCase() === 'RELEASED' || invoice.status?.toUpperCase() === 'COMPLETED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : invoice.status?.toUpperCase() === 'FAILED'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-surface-muted text-fg'
                      }`}>
                        {invoice.status || 'Status unavailable'}
                      </span>
                    </div>
                  </div>

                  {/* Parties Details */}
                  <div className="grid grid-cols-2 gap-8 text-xs">
                    <div>
                      <h4 className="font-bold text-fg-muted uppercase tracking-wider mb-2">Billed By (Freelancer)</h4>
                      <p className="font-bold text-sm text-fg">{invoice.sellerDisplayName || invoice.sellerName}</p>
                      <p className="text-fg-muted">{invoice.sellerEmail}</p>
                      <p className="text-fg-muted mt-1">Verified MarketForge Pro Seller</p>
                    </div>

                    <div>
                      <h4 className="font-bold text-fg-muted uppercase tracking-wider mb-2">Billed To (Client)</h4>
                      <p className="font-bold text-sm text-fg">{invoice.buyerName}</p>
                      <p className="text-fg-muted">{invoice.buyerEmail}</p>
                      <p className="text-fg-muted mt-1">Order Ref: {invoice.orderNumber}</p>
                    </div>
                  </div>

                  {/* Line Items Table */}
                  <div className="border border-border-subtle rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-surface-muted border-b border-border-subtle font-semibold text-fg">
                        <tr>
                          <th className="p-3">Description</th>
                          <th className="p-3 text-right">Escrow Status</th>
                          <th className="p-3 text-right">Gross Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle">
                        <tr>
                          <td className="p-3 font-medium text-fg">
                            {invoice.serviceTitle}
                            <span className="block text-[11px] text-fg-muted">Order #{invoice.orderNumber}</span>
                          </td>
                          <td className={`p-3 text-right font-medium ${
                            invoice.escrowStatus?.toUpperCase() === 'RELEASED' || invoice.escrowStatus?.toUpperCase() === 'REFUNDED'
                              ? 'text-emerald-700'
                              : invoice.escrowStatus?.toUpperCase() === 'FAILED'
                              ? 'text-red-700'
                              : 'text-fg'
                          }`}>
                            {invoice.escrowStatus || 'Status unavailable'}
                          </td>
                          <td className="p-3 text-right font-bold text-fg">
                            {formatCurrency(invoice.subtotal)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* Financial Breakdown */}
                  <div className="flex justify-end">
                    <div className="w-64 space-y-2 text-xs">
                      <div className="flex justify-between text-fg-muted">
                        <span>Subtotal</span>
                        <span className="font-medium text-fg">{formatCurrency(invoice.subtotal)}</span>
                      </div>
                      <div className="flex justify-between text-fg-muted">
                        <span>Platform Escrow Fee (10%)</span>
                        <span className="font-medium text-fg">{formatCurrency(invoice.platformFee)}</span>
                      </div>
                      <div className="flex justify-between text-sm font-bold text-fg border-t border-border-subtle pt-2">
                        <span>Seller Net Payout</span>
                        <span className="text-emerald-600">{formatCurrency(invoice.sellerPayoutAmount)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Escrow Seal Footer */}
                  <div className="border-t border-border-subtle pt-6 flex items-center justify-between text-[11px] text-fg-muted">
                    <div className="flex items-center gap-1.5 text-emerald-700 font-medium dark:text-emerald-300">
                      <ShieldCheck className="w-4 h-4" /> MarketForge Cryptographic Escrow Audit Ledger
                    </div>
                    <div>Page 1 of 1 • System Generated</div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
