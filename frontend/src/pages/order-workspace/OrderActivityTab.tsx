import { formatDate } from '@/utils';
import type { OrderWorkspaceContext } from './useOrderWorkspace';

export default function OrderActivityTab({ ws }: { ws: OrderWorkspaceContext }) {
  const {
    order,
    transitions,
  } = ws;
  if (!order) return null;

  return (
            <div className="space-y-6">
              <div className="pb-4 border-b border-border-subtle">
                <h3 className="text-base font-bold text-fg">Immutable Audit Trail</h3>
                <p className="text-xs text-fg-muted">
                  Verified log of every order lifecycle transition, escrow release, and deliverable submission.
                </p>
              </div>

              <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-border-subtle">
                {transitions.map((t) => (
                  <div key={t.id} className="relative group">
                    <div className="absolute -left-6 top-1 w-3.5 h-3.5 rounded-full border-2 border-white bg-primary-600 shadow-sm" />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-fg">
                          {t.reason || `Status updated to ${t.toStatus}`}
                        </span>
                        <span className="text-[10px] text-fg-muted font-mono">
                          {formatDate(t.createdAt)}
                        </span>
                      </div>
                      <p className="text-xs text-fg-muted mt-0.5">
                        Triggered by: <span className="font-semibold text-fg">{t.triggeredByName || 'System'}</span>
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
  );
}
