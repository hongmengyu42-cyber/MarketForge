import { formatDate } from '@/utils';
import { Clock, Send } from 'lucide-react';
import type { OrderWorkspaceContext } from './useOrderWorkspace';

export default function OrderRequirementsTab({ ws }: { ws: OrderWorkspaceContext }) {
  const {
    order,
    requirementsInput,
    setRequirementsInput,
    isBuyer,
    requirementsMutation,
  } = ws;
  if (!order) return null;

  return (
            <div className="space-y-6">
              <div className="pb-4 border-b border-border-subtle">
                <h3 className="text-base font-bold text-fg">Project Requirements & Brief</h3>
                <p className="text-xs text-fg-muted">
                  Detailed project specifications, brand assets, and target objectives provided by the client.
                </p>
              </div>

              {isBuyer ? (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-fg mb-1">
                      Project Brief & Client Instructions
                    </label>
                    <textarea
                      value={requirementsInput}
                      onChange={(e) => setRequirementsInput(e.target.value)}
                      rows={6}
                      placeholder="Outline your project scope, required features, brand assets, references, and deadline expectations..."
                      className="input text-sm"
                    />
                  </div>

                  <div className="flex justify-between items-center">
                    <span className="text-xs text-fg-muted">
                      {order.requirementsSubmittedAt
                        ? `Last updated on ${formatDate(order.requirementsSubmittedAt)}`
                        : 'No requirements submitted yet. Freelancer waits for this brief.'}
                    </span>
                    <button
                      type="button"
                      onClick={() => requirementsMutation.mutate(requirementsInput)}
                      disabled={requirementsMutation.isPending || !requirementsInput.trim()}
                      className="btn-primary btn-sm flex items-center gap-1.5"
                    >
                      <Send size={14} />
                      {requirementsMutation.isPending ? 'Saving...' : 'Submit Requirements to Freelancer'}
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  {order.requirements ? (
                    <div className="bg-surface-muted rounded-2xl p-5 border border-border-subtle text-sm text-fg leading-relaxed whitespace-pre-line">
                      {order.requirements}
                    </div>
                  ) : (
                    <div className="py-12 text-center space-y-2">
                      <div className="w-12 h-12 bg-amber-100 text-amber-600 rounded-2xl mx-auto flex items-center justify-center dark:bg-amber-950/35">
                        <Clock size={24} />
                      </div>
                      <h4 className="text-sm font-bold text-fg">Waiting for Client Requirements</h4>
                      <p className="text-xs text-fg-muted max-w-sm mx-auto">
                        The client has not yet submitted their project brief. You can send them a direct reminder in chat.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
  );
}
