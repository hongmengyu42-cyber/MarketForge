import { QueryErrorState } from '@/components/ui';
import { formatPrice } from '@/utils';
import { Layers, Check, X } from 'lucide-react';
import type { AdminDashboardContext } from './useAdminDashboard';

export default function AdminListingsTab({ ctx }: { ctx: AdminDashboardContext }) {
  const {
    activeTab,
    listingsLoading,
    listingsError,
    refetchListings,
    listings,
    moderateListingMutation,
  } = ctx;

  return (
    <>
      {activeTab === 'listings' && (
        <div className="card p-6 space-y-6">
          <div className="border-b border-border-subtle pb-4">
            <h2 className="text-lg font-bold text-fg flex items-center gap-2">
              <Layers size={20} className="text-primary-600 dark:text-primary-400" /> Listings Moderation Queue
            </h2>
            <p className="text-xs text-fg-muted mt-1">
              Review marketplace listings for quality, compliance, and terms of service.
            </p>
          </div>

          {listingsLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-16 bg-surface-muted rounded-lg animate-pulse" />
              ))}
            </div>
          ) : listingsError ? (
            <QueryErrorState
              title="Unable to load listings"
              description="The moderation queue could not be loaded right now."
              onRetry={() => refetchListings()}
            />
          ) : listings.length === 0 ? (
            <div className="py-12 text-center space-y-1">
              <p className="text-sm font-semibold text-fg">No listings to review</p>
              <p className="text-xs text-fg-muted">New marketplace listings will appear here.</p>
            </div>
          ) : (
            <div className="divide-y divide-border-subtle">
              {listings.map((l) => (
                <div key={l.id} className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-fg">{l.title}</span>
                      <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-surface-muted text-fg border border-border-subtle">
                        {l.status}
                      </span>
                    </div>
                    <div className="text-xs text-fg-muted flex items-center gap-3">
                      <span>Price: {formatPrice(l.priceAmount)}</span>
                      <span>•</span>
                      <span>Delivery: {l.deliveryDays}d</span>
                      <span>•</span>
                      <span>Category: {l.category?.name || 'N/A'}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    <button type="button"
                      onClick={() => moderateListingMutation.mutate({ id: l.id, action: 'approve' })}
                      className="btn-secondary btn-sm text-green-700 dark:text-emerald-400 hover:bg-green-50 dark:hover:bg-emerald-950/40 flex items-center gap-1"
                    >
                      <Check size={14} /> Approve
                    </button>
                    <button type="button"
                      onClick={() => moderateListingMutation.mutate({ id: l.id, action: 'request_changes' })}
                      className="btn-secondary btn-sm text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                    >
                      Draft
                    </button>
                    <button type="button"
                      onClick={() => moderateListingMutation.mutate({ id: l.id, action: 'reject' })}
                      className="btn-secondary btn-sm text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-rose-950/40 flex items-center gap-1"
                    >
                      <X size={14} /> Archive
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
