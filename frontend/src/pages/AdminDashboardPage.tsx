import { lazy, Suspense } from 'react';
import { Shield, Wallet } from 'lucide-react';
import { useAdminDashboard } from './admin/useAdminDashboard';
import AdminOverviewTab from './admin/AdminOverviewTab';
import AdminOrderActionModal from './admin/AdminOrderActionModal';
import AdminDisputeResolveModal from './admin/AdminDisputeResolveModal';

const AdminUsersTab = lazy(() => import('./admin/AdminUsersTab'));
const AdminListingsTab = lazy(() => import('./admin/AdminListingsTab'));
const AdminOrdersTab = lazy(() => import('./admin/AdminOrdersTab'));
const AdminPayoutsTab = lazy(() => import('./admin/AdminPayoutsTab'));
const AdminDisputesTab = lazy(() => import('./admin/AdminDisputesTab'));
const AdminEmailsTab = lazy(() => import('./admin/AdminEmailsTab'));

export default function AdminDashboardPage() {
  const ctx = useAdminDashboard();
  const {
    activeTab,
    setActiveTab,
    stats,
  } = ctx;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-fg flex items-center gap-2">
            <Shield className="text-primary-600" /> Platform Governance Console
          </h1>
          <p className="text-sm text-fg-muted mt-1">
            Superadmin overview: double-entry financial ledger, escrow health, moderation, and disputes.
          </p>
        </div>

        {/* Tab Selector */}
        <div className="flex bg-surface-muted border border-border-subtle p-1 rounded-xl self-start sm:self-auto overflow-x-auto gap-1">
          <button type="button"
            onClick={() => setActiveTab('overview')}
            className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all ${
              activeTab === 'overview'
                ? 'bg-surface text-fg shadow-sm'
                : 'text-fg-muted hover:text-fg'
            }`}
          >
            Overview & Ledger
          </button>
          <button type="button"
            onClick={() => setActiveTab('users')}
            className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all ${
              activeTab === 'users'
                ? 'bg-surface text-fg shadow-sm'
                : 'text-fg-muted hover:text-fg'
            }`}
          >
            Users ({stats.totalUsers})
          </button>
          <button type="button"
            onClick={() => setActiveTab('listings')}
            className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all ${
              activeTab === 'listings'
                ? 'bg-surface text-fg shadow-sm'
                : 'text-fg-muted hover:text-fg'
            }`}
          >
            Listings ({stats.totalListings})
          </button>
          <button type="button"
            onClick={() => setActiveTab('orders')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              activeTab === 'orders'
                ? 'bg-surface text-fg shadow-sm'
                : 'text-fg-muted hover:text-fg'
            }`}
          >
            Orders
          </button>
          <button type="button"
            onClick={() => setActiveTab('payouts')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-1.5 ${
              activeTab === 'payouts'
                ? 'bg-surface text-fg shadow-sm'
                : 'text-fg-muted hover:text-fg'
            }`}
          >
            <Wallet size={15} /> Payouts
          </button>
          <button type="button"
            onClick={() => setActiveTab('disputes')}
            className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all ${
              activeTab === 'disputes'
                ? 'bg-surface text-fg shadow-sm'
                : 'text-fg-muted hover:text-fg'
            }`}
          >
            Disputes ({stats.openDisputes})
          </button>
          <button type="button"
            onClick={() => setActiveTab('emails')}
            className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all ${
              activeTab === 'emails'
                ? 'bg-surface text-fg shadow-sm'
                : 'text-fg-muted hover:text-fg'
            }`}
          >
            Email & Security Audit
          </button>
        </div>
      </div>

      {activeTab === 'overview' && <AdminOverviewTab ctx={ctx} />}
      {activeTab === 'users' && (
        <Suspense fallback={<div className="h-48 animate-pulse bg-surface-muted rounded-2xl" />}>
          <AdminUsersTab ctx={ctx} />
        </Suspense>
      )}
      {activeTab === 'listings' && (
        <Suspense fallback={<div className="h-48 animate-pulse bg-surface-muted rounded-2xl" />}>
          <AdminListingsTab ctx={ctx} />
        </Suspense>
      )}
      {activeTab === 'orders' && (
        <Suspense fallback={<div className="h-48 animate-pulse bg-surface-muted rounded-2xl" />}>
          <AdminOrdersTab ctx={ctx} />
        </Suspense>
      )}
      {activeTab === 'payouts' && (
        <Suspense fallback={<div className="h-48 animate-pulse bg-surface-muted rounded-2xl" />}>
          <AdminPayoutsTab ctx={ctx} />
        </Suspense>
      )}
      {activeTab === 'disputes' && (
        <Suspense fallback={<div className="h-48 animate-pulse bg-surface-muted rounded-2xl" />}>
          <AdminDisputesTab ctx={ctx} />
        </Suspense>
      )}
      {activeTab === 'emails' && (
        <Suspense fallback={<div className="h-48 animate-pulse bg-surface-muted rounded-2xl" />}>
          <AdminEmailsTab ctx={ctx} />
        </Suspense>
      )}
      <AdminOrderActionModal ctx={ctx} />
      <AdminDisputeResolveModal ctx={ctx} />
    </div>
  );
}
