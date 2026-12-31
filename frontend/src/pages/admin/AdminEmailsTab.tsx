import { QueryErrorState } from '@/components/ui';
import { formatDate } from '@/utils';
import { X, Mail, Eye } from 'lucide-react';
import type { AdminDashboardContext } from './useAdminDashboard';

export default function AdminEmailsTab({ ctx }: { ctx: AdminDashboardContext }) {
  const {
    activeTab,
    previewEmail,
    setPreviewEmail,
    emailsLoading,
    emailsError,
    refetchEmails,
    emailLogs,
  } = ctx;

  return (
    <>
      {activeTab === 'emails' && (
        <div className="card p-6 space-y-6">
          <div className="border-b border-border-subtle pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-fg flex items-center gap-2">
                <Mail size={20} className="text-primary-600 dark:text-primary-400" /> Transactional Email & Security Audit
              </h2>
              <p className="text-xs text-fg-muted mt-1">
                Real-time audit log of all automated security notices, milestone alerts, and escrow notifications.
              </p>
            </div>
          </div>

          {emailsLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-12 bg-surface-muted rounded-lg animate-pulse" />
              ))}
            </div>
          ) : emailsError ? (
            <QueryErrorState
              title="Unable to load email logs"
              description="The transactional email audit log could not be loaded right now."
              onRetry={() => refetchEmails()}
            />
          ) : emailLogs.length === 0 ? (
            <div className="py-14 text-center space-y-2">
              <Mail className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-sm font-semibold text-fg">No transactional emails logged yet</p>
              <p className="text-xs text-fg-muted">Emails dispatched for orders, escrow funding, and payouts appear here.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border-subtle text-fg-muted font-semibold uppercase tracking-wider text-[10px]">
                    <th className="pb-3">Timestamp</th>
                    <th className="pb-3">Recipient</th>
                    <th className="pb-3">Event / Template</th>
                    <th className="pb-3">Subject</th>
                    <th className="pb-3">Status</th>
                    <th className="pb-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 dark:divide-slate-800/60">
                  {emailLogs.map((item) => (
                    <tr key={item.id} className="hover:bg-surface-muted dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 text-fg-muted whitespace-nowrap">{formatDate(item.sentAt)}</td>
                      <td className="py-3">
                        <div className="font-semibold text-fg">{item.recipientName || 'User'}</div>
                        <div className="text-fg-muted text-[11px]">{item.recipientEmail}</div>
                      </td>
                      <td className="py-3">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-800/40">
                          {item.templateType || 'TRANSACTIONAL'}
                        </span>
                      </td>
                      <td className="py-3 font-medium text-fg max-w-xs truncate">{item.subject}</td>
                      <td className="py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            item.status === 'SENT' || item.status === 'SIMULATED_SUCCESS'
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200/50 dark:border-emerald-800/40'
                              : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-200/50 dark:border-rose-800/40'
                          }`}
                        >
                          {item.status === 'SIMULATED_SUCCESS' ? '✓ Delivered (Sandbox)' : item.status}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        <button type="button"
                          onClick={() => setPreviewEmail(item)}
                          className="btn-secondary btn-sm text-[11px] py-1 px-2.5 flex items-center gap-1 inline-flex"
                        >
                          <Eye size={12} /> Preview HTML
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Email Preview Modal */}
      {previewEmail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-surface rounded-3xl shadow-2xl max-w-2xl w-full p-6 space-y-4 border border-border-subtle max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
              <div>
                <h3 className="font-bold text-fg text-sm">Transactional Email Preview</h3>
                <p className="text-xs text-fg-muted">To: {previewEmail.recipientEmail} • Subject: {previewEmail.subject}</p>
              </div>
              <button type="button"
                onClick={() => setPreviewEmail(null)}
                className="w-7 h-7 rounded-full bg-surface-muted hover:bg-surface-muted flex items-center justify-center text-fg-muted"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto border border-border-subtle rounded-xl p-2 bg-slate-50 dark:bg-slate-950">
              {previewEmail.htmlBody ? (
                <iframe
                  title="Email Body Preview"
                  sandbox=""
                  srcDoc={previewEmail.htmlBody}
                  className="w-full h-96 rounded-lg bg-surface border-0"
                />
              ) : (
                <div className="p-8 text-center text-xs text-fg-muted">No HTML payload available.</div>
              )}
            </div>

            <div className="flex justify-end pt-2 border-t border-border-subtle">
              <button type="button" onClick={() => setPreviewEmail(null)} className="btn-secondary btn-sm">
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
