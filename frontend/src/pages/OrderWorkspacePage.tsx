import { lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { formatPrice, formatDate, getStatusColor, getRefundStatusMeta, getInitials, getMediaUrl } from '@/utils';
import { ArrowLeft, Clock, CheckCircle2, AlertTriangle, Upload, ExternalLink, MessageSquare, ShieldCheck, FileText, Layers, History, HelpCircle, Copy, Check, Package, RotateCcw, Wallet, Lock, Scale } from 'lucide-react';
import { useOrderWorkspace } from './order-workspace/useOrderWorkspace';
import OrderDeliveriesTab from './order-workspace/OrderDeliveriesTab';
import OrderRequirementsTab from './order-workspace/OrderRequirementsTab';
import OrderActivityTab from './order-workspace/OrderActivityTab';
import OrderModals from './order-workspace/OrderModals';

const OrderMilestonesTab = lazy(() => import('./order-workspace/OrderMilestonesTab'));
const OrderReviewsSection = lazy(() => import('./order-workspace/OrderReviewsSection'));

export default function OrderWorkspacePage() {
  const ws = useOrderWorkspace();
  const {
    isLoading, isError, refetchOrder, navigate,
    order,
    featureFlags,
    activeTab,
    setActiveTab,
    setIsDeliverModalOpen,
    setIsRevisionModalOpen,
    setIsDisputeModalOpen,
    copied,
    timeRemaining,
    isOverdue,
    isBuyer,
    isSeller,
    isDelivered,
    isRevisionRequested,
    isCompleted,
    isCancelled,
    deliveries,
    milestones,
    confirmMutation,
    handleCopyOrderNumber,
  } = ws;

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 animate-pulse space-y-6">
        <div className="h-6 bg-surface-muted rounded w-48" />
        <div className="h-40 bg-surface-muted rounded-3xl" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-96 bg-surface-muted rounded-3xl" />
          <div className="h-96 bg-surface-muted rounded-3xl" />
        </div>
      </div>
    );
  }

  if (isError || !order) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-16 h-16 bg-red-100 text-red-600 rounded-2xl mx-auto flex items-center justify-center dark:bg-red-950/35">
          <AlertTriangle size={32} />
        </div>
        <h2 className="text-2xl font-bold text-fg">Order Workspace Not Found</h2>
        <p className="text-sm text-fg-muted">
          This order does not exist or you do not have permission to access this project room.
        </p>
        <div className="flex items-center justify-center gap-3">
          <button type="button" onClick={() => refetchOrder()} className="btn-secondary inline-flex items-center gap-2">
            Retry
          </button>
          <Link to="/orders" className="btn-primary inline-flex items-center gap-2">
            <ArrowLeft size={16} /> Back to Orders
          </Link>
        </div>
      </div>
    );
  }

  if (!order) return null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* ──── TOP BAR & BREADCRUMBS ──── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button type="button"
            aria-label="Back to orders"
            onClick={() => navigate('/orders')}
            className="p-2 text-fg-muted hover:text-fg hover:bg-surface-muted rounded-xl transition-colors"
            title="Back to Orders"
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-primary-600 dark:text-primary-400 uppercase tracking-wider">
                Order Workspace
              </span>
              <span className="text-slate-300 dark:text-slate-600">•</span>
              <button type="button"
                onClick={handleCopyOrderNumber}
                className="text-xs font-mono text-fg-muted hover:text-fg flex items-center gap-1 bg-surface-muted px-2 py-0.5 rounded-md transition-colors"
                title="Click to copy order number"
              >
                <span>{order.orderNumber}</span>
                {copied ? <Check size={12} className="text-green-600" /> : <Copy size={12} />}
              </button>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-fg mt-0.5">
              {order.listing?.title || 'Custom Project Delivery'}
            </h1>
          </div>
        </div>

        {/* Counterparty Chat Shortcut */}
        <div className="flex items-center gap-2">
          <Link
            to="/wallet"
            aria-label="Escrow Wallet"
            className="btn-secondary btn-sm flex items-center gap-1.5 shadow-sm"
            title="View Escrow Ledger & Balance"
          >
            <Wallet size={15} className="text-emerald-600 dark:text-emerald-400" />
            <span className="hidden sm:inline">Escrow Wallet</span>
          </Link>

          {order.conversationId ? (
            <Link
              to={`/messages?conversationId=${order.conversationId}`}
              className="btn-secondary btn-sm flex items-center gap-2 shadow-sm"
            >
              <MessageSquare size={15} className="text-primary-600" />
              <span>{isBuyer ? `Chat with ${order.seller?.displayName || order.seller?.name}` : `Chat with ${order.buyer?.name}`}</span>
            </Link>
          ) : (
            <Link
              to="/messages"
              className="btn-secondary btn-sm flex items-center gap-2 shadow-sm"
            >
              <MessageSquare size={15} className="text-primary-600" />
              <span>Inbox & Messages</span>
            </Link>
          )}

          <span
            className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${getStatusColor(
              order.status
            )}`}
          >
            {order.status.replace(/_/g, ' ')}
          </span>
        </div>
      </div>

      {/* ──── REFUND STATUS BANNER (HONEST SETTLEMENT STATE) ──── */}
      {(order.status.toLowerCase() === 'refunded' || (order.refundStatus && order.refundStatus !== 'NONE')) && (() => {
        const refundMeta = getRefundStatusMeta(order.refundStatus);
        return (
          <div className={`rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            refundMeta.isComplete
              ? 'bg-emerald-50 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-800/40'
              : refundMeta.code === 'FAILED'
              ? 'bg-red-50 border-red-200 dark:bg-red-950/30 dark:border-red-800/40'
              : refundMeta.code === 'PENDING_STRIPE_REFUND'
              ? 'bg-amber-50 border-amber-200 dark:bg-amber-950/30 dark:border-amber-800/40'
              : 'bg-slate-50 border-slate-200 dark:bg-slate-800/40 dark:border-slate-700'
          }`}>
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className={refundMeta.badgeClass}>{refundMeta.label}</span>
              </div>
              <p className={`text-sm font-medium ${refundMeta.textClass}`}>
                {refundMeta.description}
              </p>
            </div>
          </div>
        );
      })()}

      {/* ──── ACTIVE DISPUTE BANNER (IF DISPUTED) ──── */}
      {order.status.toLowerCase() === 'disputed' && (
        <div className="bg-gradient-to-r from-red-50 via-amber-50 to-orange-50 dark:from-red-950/40 dark:via-amber-950/30 dark:to-orange-950/30 border-2 border-red-300 dark:border-red-800/60 rounded-3xl p-6 sm:p-7 shadow-sm flex flex-col md:flex-row items-center justify-between gap-6 dark:border-red-800/40">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-red-600 text-white flex items-center justify-center shrink-0 shadow-md">
              <Scale size={26} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-black uppercase tracking-wider bg-red-100 text-red-800 px-2.5 py-0.5 rounded-full border border-red-200 dark:bg-red-950/35 dark:text-red-300 dark:border-red-800/40">
                  Escrow Funds Frozen
                </span>
                <span className="text-xs text-amber-800 font-semibold flex items-center gap-1 dark:text-amber-300">
                  <Lock size={12} /> Formal Dispute Active
                </span>
              </div>
              <h2 className="text-lg font-black text-fg mt-1">
                Order Under Formal Dispute Mediation
              </h2>
              <p className="text-xs text-fg-muted mt-0.5 max-w-xl">
                Escrow funds ({formatPrice(order.amountTotal, order.currency)}) are protected in third-party neutral escrow. Completion approvals and payout releases are temporarily locked until mediation or mutual settlement concludes.
              </p>
            </div>
          </div>

          <Link
            to={`/orders/${order.id}/dispute`}
            className="btn-primary py-3 px-6 rounded-2xl text-xs font-bold bg-red-600 hover:bg-red-700 text-white flex items-center gap-2 shadow-lg shadow-red-600/20 shrink-0 hover:scale-[1.02] transition-all"
          >
            <Scale size={16} />
            <span>Enter Dispute Arbitration Room</span>
          </Link>
        </div>
      )}

      {/* ──── HERO SUMMARY & ESCROW STATUS ──── */}
      <div className="bg-surface border border-border-subtle rounded-3xl p-6 sm:p-8 shadow-sm relative overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-center">
          {/* Left: Financial & Due Date */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-xl w-fit border border-emerald-100 dark:bg-emerald-950/35 dark:text-emerald-300 dark:border-emerald-800/40">
              <ShieldCheck size={16} />
              <span>MarketForge Escrow Protection Active</span>
            </div>

            <div>
              <div className="text-xs text-fg-muted font-medium">Secured Project Escrow</div>
              <div className="text-3xl sm:text-4xl font-black text-fg tracking-tight tabular-nums">
                {formatPrice(order.amountTotal, order.currency)}
              </div>
              {isSeller && (
                <p className="text-xs text-fg-muted mt-1">
                  Your Net Payout: <span className="font-bold text-emerald-600">{formatPrice(order.sellerPayoutAmount, order.currency)}</span> (10% platform fee deducted)
                </p>
              )}
            </div>
          </div>

          {/* Middle: Live Countdown Clock */}
          <div className="bg-surface-muted border border-border-subtle rounded-2xl p-4 text-center space-y-1.5">
            <div className="text-xs font-semibold text-fg-muted flex items-center justify-center gap-1.5">
              <Clock size={14} className={isOverdue ? 'text-red-500' : 'text-primary-600'} />
              <span>{isCompleted ? 'Project Finished' : isOverdue ? 'Delivery Overdue' : 'Delivery Countdown'}</span>
            </div>
            <div
              className={`text-2xl font-black tracking-tight tabular-nums ${
                isCompleted
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : isOverdue
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-fg'
              }`}
            >
              {isCompleted ? 'Delivered & Approved' : timeRemaining || 'In Progress'}
            </div>
            <div className="text-[11px] text-fg-muted">
              Due Date: {order.expectedDeliveryAt ? formatDate(order.expectedDeliveryAt) : 'Calculated after requirements'}
            </div>
          </div>

          {/* Right: Counterparty Card */}
          <div className="border border-border-subtle rounded-2xl p-4 bg-surface-muted flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="avatar w-12 h-12 text-sm font-bold bg-primary-100 text-primary-700 dark:bg-primary-950/70 dark:text-primary-300 rounded-2xl ring-2 ring-surface shadow-sm relative overflow-hidden flex items-center justify-center">
                <span>{isBuyer ? getInitials(order.seller?.displayName || order.seller?.name || 'S') : getInitials(order.buyer?.name || 'B')}</span>
                {(isBuyer ? order.seller?.avatarUrl : order.buyer?.avatarUrl) && (
                  <img
                    src={getMediaUrl(isBuyer ? order.seller?.avatarUrl : order.buyer?.avatarUrl)}
                    alt={isBuyer ? 'Seller' : 'Buyer'}
                    onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
                    className="w-full h-full object-cover rounded-2xl absolute inset-0"
                  />
                )}
              </div>
              <div>
                <div className="text-[11px] font-bold text-fg-muted uppercase tracking-wider">
                  {isBuyer ? 'Assigned Freelancer' : 'Client'}
                </div>
                <div className="text-sm font-bold text-fg">
                  {isBuyer ? order.seller?.displayName || order.seller?.name : order.buyer?.name}
                </div>
                <div className="text-xs text-fg-muted truncate max-w-[150px]">
                  {isBuyer ? order.seller?.email : order.buyer?.email}
                </div>
              </div>
            </div>

            {order.listing?.slug && (
              <Link
                to={`/listings/${order.listing.slug}`}
                target="_blank"
                className="p-2 text-fg-muted hover:text-primary-600 hover:bg-surface rounded-xl transition-all shadow-sm"
                title="View Original Gig Listing"
              >
                <ExternalLink size={16} />
              </Link>
            )}
          </div>
        </div>

        {/* ──── PROGRESS STEPPER ──── */}
        <div className="mt-8 pt-6 border-t border-border-subtle">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {/* Step 1: Placed */}
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-emerald-500 text-white flex items-center justify-center font-bold text-xs flex-shrink-0">
                <Check size={16} />
              </div>
              <div>
                <p className="text-xs font-bold text-fg">1. Order Placed</p>
                <p className="text-[11px] text-fg-muted">Funds escrowed</p>
              </div>
            </div>

            {/* Step 2: Requirements */}
            <div className="flex items-center gap-3">
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs flex-shrink-0 ${
                  order.requirementsSubmittedAt
                    ? 'bg-emerald-500 text-white'
                    : 'bg-primary-100 text-primary-700 dark:bg-primary-950/70 dark:text-primary-300 ring-2 ring-primary-500/30'
                }`}
              >
                {order.requirementsSubmittedAt ? <Check size={16} /> : '2'}
              </div>
              <div>
                <p className="text-xs font-bold text-fg">2. Requirements</p>
                <p className="text-[11px] text-fg-muted">
                  {order.requirementsSubmittedAt ? 'Submitted' : 'Pending Client'}
                </p>
              </div>
            </div>

            {/* Step 3: Delivery */}
            <div className="flex items-center gap-3">
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs flex-shrink-0 ${
                  isDelivered || isCompleted
                    ? 'bg-emerald-500 text-white'
                    : isRevisionRequested
                    ? 'bg-amber-500 text-white'
                    : 'bg-surface-muted text-fg-muted'
                }`}
              >
                {isCompleted ? <Check size={16} /> : isRevisionRequested ? <RotateCcw size={14} /> : '3'}
              </div>
              <div>
                <p className="text-xs font-bold text-fg">3. Work Delivery</p>
                <p className="text-[11px] text-fg-muted">
                  {isDelivered
                    ? 'Ready for Review'
                    : isRevisionRequested
                    ? 'Revision Active'
                    : isCompleted
                    ? 'Accepted'
                    : 'In Development'}
                </p>
              </div>
            </div>

            {/* Step 4: Completion */}
            <div className="flex items-center gap-3">
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs flex-shrink-0 ${
                  isCompleted ? 'bg-emerald-500 text-white' : 'bg-surface-muted text-fg-muted'
                }`}
              >
                {isCompleted ? <Check size={16} /> : '4'}
              </div>
              <div>
                <p className="text-xs font-bold text-fg">4. Completion</p>
                <p className="text-[11px] text-fg-muted">
                  {isCompleted ? 'Escrow Released' : 'Pending Approval'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ──── CALL-TO-ACTION NOTIFICATION BANNER ──── */}
      {isDelivered && isBuyer && (
        <div className="bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/60 dark:to-orange-950/50 border border-amber-200 dark:border-amber-800/50 rounded-3xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-500 text-white flex items-center justify-center flex-shrink-0 shadow-sm">
              <Package size={24} />
            </div>
            <div>
              <h2 className="text-base font-bold text-amber-900 dark:text-amber-200">
                Work Delivered! Please review the files & release escrow
              </h2>
              <p className="text-xs text-amber-700 dark:text-amber-300/90 mt-1 max-w-2xl leading-relaxed">
                The freelancer has uploaded the project deliverables. Test the work thoroughly. You have 3 days to confirm before funds auto-release. If changes are needed, click Request Revision.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 self-end sm:self-center">
            <button type="button"
              onClick={() => setIsRevisionModalOpen(true)}
              className="btn-secondary btn-sm bg-surface hover:bg-amber-100/50 dark:hover:bg-amber-900/40 text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-700/60 flex items-center gap-1.5"
            >
              <RotateCcw size={14} /> Request Revision
            </button>
            <button type="button"
              onClick={() => confirmMutation.mutate()}
              disabled={confirmMutation.isPending}
              className="btn-primary btn-sm bg-emerald-700 hover:bg-emerald-800 text-white flex items-center gap-1.5 shadow-sm"
            >
              <CheckCircle2 size={15} />
              {confirmMutation.isPending ? 'Releasing...' : 'Approve & Release Funds'}
            </button>
          </div>
        </div>
      )}

      {isRevisionRequested && (
        <div className="bg-purple-50 border border-purple-200 rounded-3xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-5 dark:bg-purple-950/35 dark:border-purple-800/40">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-purple-600 text-white flex items-center justify-center flex-shrink-0 shadow-sm">
              <RotateCcw size={22} />
            </div>
            <div>
              <h2 className="text-base font-bold text-purple-900 dark:text-purple-300">
                Revision Requested by Client
              </h2>
              <p className="text-xs text-purple-700 mt-1 max-w-2xl leading-relaxed dark:text-purple-300">
                The client has requested adjustments on the deliverable. Review the feedback in the Deliveries tab, apply the requested changes, and submit an updated delivery version.
              </p>
            </div>
          </div>
          {isSeller && (
            <button type="button"
              onClick={() => setIsDeliverModalOpen(true)}
              className="btn-primary btn-sm bg-purple-600 hover:bg-purple-700 text-white flex items-center gap-1.5 self-end sm:self-center"
            >
              <Upload size={14} /> Deliver Revised Work
            </button>
          )}
        </div>
      )}

      {/* ──── WORKSPACE TABS & MAIN CONTENT ──── */}
      <div className="bg-surface border border-border-subtle rounded-3xl shadow-sm overflow-hidden">
        {/* Navigation Tabs Header */}
        <div className="relative border-b border-border-subtle bg-surface-muted">
        <div className="flex items-center gap-2 px-4 sm:px-6 pt-4 overflow-x-auto scrollbar-hide pr-12 sm:pr-6">
          <button type="button"
            onClick={() => setActiveTab('deliveries')}
            className={`pb-4 px-3 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'deliveries'
                ? 'border-primary-600 dark:border-primary-400 text-primary-600 dark:text-primary-400'
                : 'border-transparent text-fg-muted hover:text-fg'
            }`}
          >
            <Package size={16} />
            <span>Deliveries & Files</span>
            <span className="bg-surface-muted text-fg text-xs px-2 py-0.5 rounded-full font-semibold">
              {deliveries.length}
            </span>
          </button>

          {featureFlags.milestonesEnabled && (
            <button type="button"
              onClick={() => setActiveTab('milestones')}
              className={`pb-4 px-3 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'milestones'
                  ? 'border-primary-600 dark:border-primary-400 text-primary-600 dark:text-primary-400'
                  : 'border-transparent text-fg-muted hover:text-fg'
              }`}
            >
              <Layers size={16} />
              <span>Milestones</span>
              {milestones.length > 0 && (
                <span className="bg-surface-muted text-fg text-xs px-2 py-0.5 rounded-full font-semibold">
                  {milestones.length}
                </span>
              )}
            </button>
          )}

          <button type="button"
            onClick={() => setActiveTab('requirements')}
            className={`pb-4 px-3 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'requirements'
                ? 'border-primary-600 dark:border-primary-400 text-primary-600 dark:text-primary-400'
                : 'border-transparent text-fg-muted hover:text-fg'
            }`}
          >
            <FileText size={16} />
            <span>Requirements</span>
            {order.requirementsSubmittedAt && (
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
            )}
          </button>

          <button type="button"
            onClick={() => setActiveTab('activity')}
            className={`pb-4 px-3 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'activity'
                ? 'border-primary-600 dark:border-primary-400 text-primary-600 dark:text-primary-400'
                : 'border-transparent text-fg-muted hover:text-fg'
            }`}
          >
            <History size={16} />
            <span>Activity Trail</span>
          </button>
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 inset-y-0 w-10 bg-gradient-to-l from-surface-muted to-transparent sm:hidden"
        />
        </div>

        {/* Tab Body */}
        <div className="p-6 sm:p-8">
          {activeTab === 'deliveries' && <OrderDeliveriesTab ws={ws} />}
          {activeTab === 'milestones' && (
            <Suspense fallback={<div className="h-32 animate-pulse bg-surface-muted rounded-2xl" />}>
              <OrderMilestonesTab ws={ws} />
            </Suspense>
          )}
          {activeTab === 'requirements' && <OrderRequirementsTab ws={ws} />}
          {activeTab === 'activity' && <OrderActivityTab ws={ws} />}
        </div>
      </div>

      {/* ──── DOUBLE-BLIND TWO-SIDED REVIEW & REPUTATION HUB ──── */}
      {isCompleted && (
        <Suspense fallback={<div className="h-40 animate-pulse bg-surface-muted rounded-3xl" />}>
          <OrderReviewsSection ws={ws} />
        </Suspense>
      )}

      {/* ──── DISPUTE & ESCALATION FOOTER ──── */}
      {!isCompleted && !isCancelled && (
        <div className="border border-border-subtle rounded-3xl p-5 bg-surface-muted flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-surface-muted text-fg-muted flex items-center justify-center flex-shrink-0">
              <HelpCircle size={20} />
            </div>
            <div>
              <p className="text-xs font-bold text-fg">
                {order.status.toLowerCase() === 'disputed'
                  ? 'Active Dispute Case in Progress'
                  : 'Having trouble resolving an issue?'}
              </p>
              <p className="text-[11px] text-fg-muted">
                {order.status.toLowerCase() === 'disputed'
                  ? 'Escrow is frozen while evidence is reviewed or mutual settlement is negotiated.'
                  : 'You can open a formal dispute for our 24/7 MarketForge arbitration team to step in.'}
              </p>
            </div>
          </div>
          {order.status.toLowerCase() === 'disputed' ? (
            <Link
              to={`/orders/${order.id}/dispute`}
              className="btn-primary btn-sm bg-red-600 hover:bg-red-700 text-white text-xs flex items-center gap-1.5 self-start sm:self-auto"
            >
              <Scale size={14} /> Open Dispute Room
            </Link>
          ) : (
            <button type="button"
              onClick={() => setIsDisputeModalOpen(true)}
              className="btn-secondary btn-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 hover:border-red-200 dark:hover:border-red-800/60 text-xs self-start sm:self-auto"
            >
              Open Project Dispute
            </button>
          )}
        </div>
      )}

      <OrderModals ws={ws} />
    </div>
  );
}
