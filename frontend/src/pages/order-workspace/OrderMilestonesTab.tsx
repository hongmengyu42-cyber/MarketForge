import { formatPrice, toSafeExternalUrl } from '@/utils';
import { CheckCircle2, Upload, ExternalLink, Layers, Plus } from 'lucide-react';
import type { OrderWorkspaceContext } from './useOrderWorkspace';

export default function OrderMilestonesTab({ ws }: { ws: OrderWorkspaceContext }) {
  const {
    order,
    setIsMilestoneModalOpen,
    setSelectedMilestone,
    setIsDeliverMilestoneModalOpen,
    setIsMilestoneRevisionModalOpen,
    isBuyer,
    isSeller,
    isCompleted,
    isCancelled,
    milestones,
    approveMilestoneMutation,
  } = ws;
  if (!order) return null;

  return (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-subtle">
                <div>
                  <h3 className="text-base font-bold text-fg">Project Staged Milestones & Escrow Phases</h3>
                  <p className="text-xs text-fg-muted">
                    Break down complex deliverables into progressive phases. Escrow funds for each milestone disburse immediately upon client approval.
                  </p>
                </div>

                {!isCompleted && !isCancelled && (
                  <button type="button"
                    onClick={() => setIsMilestoneModalOpen(true)}
                    className="btn-secondary btn-sm flex items-center gap-1.5 self-start sm:self-auto"
                  >
                    <Plus size={15} /> Add Milestone
                  </button>
                )}
              </div>

              {milestones.length === 0 ? (
                <div className="py-14 text-center space-y-3">
                  <div className="w-14 h-14 bg-surface-muted text-fg-muted rounded-2xl mx-auto flex items-center justify-center">
                    <Layers size={28} />
                  </div>
                  <h4 className="text-sm font-bold text-fg">No staged milestones configured</h4>
                  <p className="text-xs text-fg-muted max-w-sm mx-auto">
                    This order is operating as a single complete deliverable for {formatPrice(order.amountTotal, order.currency)}. You can optionally divide it into staged payment phases.
                  </p>
                  <button type="button"
                    onClick={() => setIsMilestoneModalOpen(true)}
                    className="btn-secondary btn-sm inline-flex items-center gap-1.5 mt-2"
                  >
                    <Plus size={14} /> Add First Milestone
                  </button>
                </div>
              ) : (
                <div className="space-y-5">
                  {/* Milestone Progress Bar Header */}
                  {(() => {
                    const approved = milestones.filter((m) => m.status === 'approved');
                    const releasedDollars = approved.reduce((acc, m) => acc + m.amount, 0);
                    const totalDollars = milestones.reduce((acc, m) => acc + m.amount, 0);
                    const pct = Math.round((approved.length / milestones.length) * 100);

                    return (
                      <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-slate-800 flex items-center gap-1.5">
                            <Layers size={14} className="text-primary-600" />
                            Milestone Completion: {approved.length} of {milestones.length} Phases Approved ({pct}%)
                          </span>
                          <span className="font-bold text-emerald-700 dark:text-emerald-300">
                            {formatPrice(releasedDollars, order.currency)} Released / {formatPrice(totalDollars, order.currency)} Total
                          </span>
                        </div>
                        <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden">
                          <div
                            className="bg-emerald-600 h-full rounded-full transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })()}

                  {/* Milestone Cards */}
                  <div className="space-y-4">
                    {milestones.map((m) => (
                      <div
                        key={m.id}
                        className={`border rounded-2xl p-5 transition-all bg-surface ${
                          m.status === 'approved'
                            ? 'border-emerald-200/80 bg-emerald-50/10'
                            : m.status === 'delivered'
                            ? 'border-amber-300 shadow-sm'
                            : m.status === 'revision_requested'
                            ? 'border-rose-200 bg-rose-50/20'
                            : 'border-border-subtle hover:border-primary-200'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                          <div className="space-y-2 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-sm text-fg">
                                Phase #{m.milestoneIndex}: {m.title}
                              </span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                                  m.status === 'approved'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : m.status === 'delivered'
                                    ? 'bg-amber-100 text-amber-900 animate-pulse'
                                    : m.status === 'revision_requested'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-blue-100 text-blue-800'
                                }`}
                              >
                                {m.status === 'approved'
                                  ? '✓ Approved & Released'
                                  : m.status === 'delivered'
                                  ? 'Delivered (Awaiting Client Review)'
                                  : m.status === 'revision_requested'
                                  ? 'Revision Requested'
                                  : 'Funded in Escrow'}
                              </span>
                            </div>

                            {m.description && (
                              <p className="text-xs text-fg-muted max-w-xl leading-relaxed">
                                {m.description}
                              </p>
                            )}

                            {/* Deliverable Notes & Link */}
                            {m.deliverableNotes && (
                              <div className="p-3 bg-surface-muted rounded-xl border border-border-subtle text-xs space-y-1">
                                <span className="font-semibold text-fg block">Freelancer Deliverable Notes:</span>
                                <p className="text-fg-muted">{m.deliverableNotes}</p>
                              </div>
                            )}

                            {(() => {
                              const safeDeliverableUrl = toSafeExternalUrl(m.deliverableUrl);
                              return safeDeliverableUrl ? (
                                <a
                                  href={safeDeliverableUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-600 hover:text-primary-700 hover:underline pt-0.5"
                                >
                                  <span>Inspect Milestone Deliverable Link</span>
                                  <ExternalLink size={13} />
                                </a>
                              ) : null;
                            })()}

                            {/* Revision Feedback Notes */}
                            {m.revisionNotes && (
                              <div className="p-3 bg-rose-50 rounded-xl border border-rose-200/60 text-xs space-y-1 dark:bg-rose-950/35 dark:border-rose-800/40">
                                <span className="font-bold text-rose-900 block dark:text-rose-300">Client Revision Feedback:</span>
                                <p className="text-rose-800 dark:text-rose-300">{m.revisionNotes}</p>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-4 sm:flex-col sm:items-end sm:gap-3 shrink-0">
                            <div className="text-right">
                              <div className="text-lg font-black text-fg">
                                {formatPrice(m.amount, order.currency)}
                              </div>
                              <span className="text-[10px] text-fg-muted">Escrow Value</span>
                            </div>

                            {/* Milestone Actions */}
                            <div className="flex flex-wrap items-center gap-2">
                              {/* Seller Deliver Button */}
                              {isSeller && (m.status === 'funded_in_escrow' || m.status === 'in_progress' || m.status === 'revision_requested') && (
                                <button type="button"
                                  onClick={() => {
                                    setSelectedMilestone(m);
                                    setIsDeliverMilestoneModalOpen(true);
                                  }}
                                  className="btn-primary btn-sm text-xs flex items-center gap-1.5"
                                >
                                  <Upload size={13} />
                                  <span>Submit Deliverable</span>
                                </button>
                              )}

                              {/* Buyer Actions */}
                              {isBuyer && m.status === 'delivered' && (
                                <>
                                  <button type="button"
                                    onClick={() => {
                                      setSelectedMilestone(m);
                                      setIsMilestoneRevisionModalOpen(true);
                                    }}
                                    className="btn-secondary btn-sm text-xs text-rose-700 hover:bg-rose-50 dark:text-rose-300"
                                  >
                                    Request Revision
                                  </button>
                                  <button type="button"
                                    onClick={() => approveMilestoneMutation.mutate(m.id)}
                                    disabled={approveMilestoneMutation.isPending}
                                    className="btn-primary btn-sm bg-emerald-600 hover:bg-emerald-700 text-white text-xs flex items-center gap-1"
                                  >
                                    <CheckCircle2 size={13} />
                                    <span>Approve & Release ({formatPrice(m.amount, order.currency)})</span>
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
  );
}
