import { Sparkles, CheckCircle2, X } from 'lucide-react';
import type { MessagesContext } from './useMessages';

export default function CustomOfferModal({ ctx }: { ctx: MessagesContext }) {
  const {
    isOfferModalOpen,
    setIsOfferModalOpen,
    offerTitle,
    setOfferTitle,
    offerDescription,
    setOfferDescription,
    offerPrice,
    setOfferPrice,
    offerDays,
    setOfferDays,
    createOfferMutation,
    handleCreateOffer,
  } = ctx;

  return (
    <>
      {/* ──── CREATE CUSTOM OFFER MODAL ──── */}
      {isOfferModalOpen && (
        <div className="modal-overlay" onClick={() => setIsOfferModalOpen(false)}>
          <div className="modal-content max-w-lg w-full relative" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header border-b border-border-subtle pb-4">
              <div className="flex items-center gap-2">
                <Sparkles size={20} className="text-primary-600 dark:text-primary-400" />
                <div>
                  <h3 className="text-base font-bold text-fg">Create Custom Project Offer</h3>
                  <p className="text-xs text-fg-muted">
                    Propose a personalized scope, milestone budget, and timeline to this client.
                  </p>
                </div>
              </div>
              <button type="button"
                aria-label="Close custom offer modal"
                onClick={() => setIsOfferModalOpen(false)}
                className="p-1 rounded-lg hover:bg-surface-muted text-fg-muted hover:text-fg"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateOffer} className="modal-body py-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-fg mb-1">Offer Title</label>
                <input
                  type="text"
                  required
                  value={offerTitle}
                  onChange={(e) => setOfferTitle(e.target.value)}
                  placeholder="e.g. Custom React Dashboard & Authentication Suite"
                  className="input text-sm py-2.5 w-full"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-fg mb-1">Scope & Description</label>
                <textarea
                  value={offerDescription}
                  onChange={(e) => setOfferDescription(e.target.value)}
                  placeholder="Detail the deliverables, technical specs, revisions, and what's included..."
                  rows={4}
                  className="input text-sm py-2 w-full"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-fg mb-1">
                    Price Amount ($ USD)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-muted font-bold">$</span>
                    <input
                      type="number"
                      required
                      min={10}
                      max={1000}
                      step="0.01"
                      value={offerPrice}
                      onChange={(e) => setOfferPrice(e.target.value ? Number(e.target.value) : '')}
                      placeholder="150.00"
                      className="input text-sm pl-7 py-2.5 w-full font-bold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-fg mb-1">
                    Delivery Timeline (Days)
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      required
                      min={1}
                      max={90}
                      value={offerDays}
                      onChange={(e) => setOfferDays(Number(e.target.value))}
                      placeholder="3"
                      className="input text-sm py-2.5 w-full font-bold"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-fg-muted font-semibold">
                      days
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/40 rounded-2xl p-3 text-xs text-blue-900 dark:text-blue-200 space-y-1">
                <p className="font-semibold text-blue-800 dark:text-blue-300 flex items-center gap-1.5">
                  <CheckCircle2 size={15} /> Escrow Protection Active
                </p>
                <p className="text-[11px] text-blue-700 dark:text-blue-300">
                  When the client accepts this offer, an active order is automatically created and protected by MarketForge escrow.
                </p>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsOfferModalOpen(false)}
                  className="btn-secondary flex-1 py-2.5 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createOfferMutation.isPending}
                  className="btn-primary flex-1 py-2.5 text-xs font-bold shadow-md"
                >
                  {createOfferMutation.isPending ? 'Sending Offer...' : 'Send Custom Offer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
