import { formatDate, toSafeExternalUrl } from '@/utils';
import { Upload, ExternalLink, ShieldCheck, Package, Link as LinkIcon, Lock, Award } from 'lucide-react';
import type { OrderWorkspaceContext } from './useOrderWorkspace';

export default function OrderDeliveriesTab({ ws }: { ws: OrderWorkspaceContext }) {
  const {
    featureFlags,
    setIsDeliverModalOpen,
    setIsIpModalOpen,
    vaultTokenLink,
    isSeller,
    isCompleted,
    isCancelled,
    deliveries,
    milestones,
    generateVaultTokenMutation,
  } = ws;
  return (
            <div className="space-y-6">
              {/* Toolbar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-subtle">
                <div>
                  <h2 className="text-base font-bold text-fg">Project Deliverables & Versions</h2>
                  <p className="text-xs text-fg-muted">
                    All finished code, design assets, and download links delivered for this project.
                  </p>
                </div>

                {isSeller && !isCompleted && !isCancelled && (
                  <button type="button"
                    onClick={() => setIsDeliverModalOpen(true)}
                    className="btn-primary btn-sm flex items-center gap-1.5 self-start sm:self-auto"
                  >
                    <Upload size={15} /> Deliver New Version
                  </button>
                )}
              </div>

              {/* IP Assignment & Security Vault Banner */}
              <div className="p-4 rounded-2xl bg-gradient-to-r from-slate-900 to-indigo-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <ShieldCheck size={16} className="text-amber-400" />
                    <span className="text-xs font-bold uppercase tracking-wider text-amber-200">
                      Deliverable Security & Intellectual Property Vault
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">
                    {isCompleted || milestones.some((m) => m.status === 'approved')
                      ? 'Per MarketForge Terms of Service, deliverable rights transfer to the client upon full escrow release.'
                      : 'All deliverables are secured under escrow lock. Per our Terms of Service, rights transfer upon escrow release.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button type="button"
                    onClick={() => generateVaultTokenMutation.mutate(deliveries[0]?.sourceUrl)}
                    disabled={generateVaultTokenMutation.isPending || deliveries.length === 0}
                    className="btn-secondary btn-sm bg-white/10 hover:bg-white/20 text-white border-white/20 text-xs flex items-center gap-1.5"
                    title="Generate time-limited signed download token"
                  >
                    <Lock size={13} />
                    <span>Generate 60-Min Vault Token</span>
                  </button>

                  {featureFlags.ipCertificateEnabled && (
                    <button type="button"
                      onClick={() => setIsIpModalOpen(true)}
                      className="btn-primary btn-sm bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-sm"
                    >
                      <Award size={14} />
                      <span>View Legal IP Deed</span>
                    </button>
                  )}
                </div>
              </div>

              {vaultTokenLink && (
                <div className="mb-4 p-3 rounded-2xl bg-slate-900 border border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 text-emerald-400 font-mono text-[11px] truncate">
                    <Lock size={13} className="shrink-0" />
                    <span className="truncate">Active Signed Link: {vaultTokenLink}</span>
                  </div>
                  <span className="text-[10px] text-slate-400 font-medium">Valid for 60 mins • Copied to clipboard</span>
                </div>
              )}

              {deliveries.length === 0 ? (
                <div className="py-16 text-center space-y-3">
                  <div className="w-14 h-14 bg-surface-muted text-fg-muted rounded-2xl mx-auto flex items-center justify-center">
                    <Package size={28} />
                  </div>
                  <h3 className="text-sm font-bold text-fg">No deliverables uploaded yet</h3>
                  <p className="text-xs text-fg-muted max-w-sm mx-auto">
                    {isSeller
                      ? 'When you finish the service, click "Deliver New Version" above to submit source links and files to your client.'
                      : 'The freelancer is currently working on your project. Once completed, their deliverables will appear here.'}
                  </p>
                  {isSeller && !isCompleted && (
                    <button type="button"
                      onClick={() => setIsDeliverModalOpen(true)}
                      className="btn-primary btn-sm inline-flex items-center gap-1.5 mt-2"
                    >
                      <Upload size={14} /> Submit First Deliverable
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {deliveries.map((del, idx) => (
                    <div
                      key={del.id}
                      className="border border-border-subtle rounded-2xl p-5 hover:border-primary-200 transition-colors space-y-3 bg-surface"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border-subtle pb-3">
                        <div className="flex items-center gap-2.5">
                          <span className="px-2.5 py-1 rounded-lg bg-primary-100 text-primary-700 dark:bg-primary-950/70 dark:text-primary-300 dark:border dark:border-primary-800/50 font-bold text-xs">
                            Version {deliveries.length - idx}.0
                          </span>
                          <span className="text-xs font-semibold text-fg">
                            Delivered by {del.sellerName || 'Freelancer'}
                          </span>
                        </div>
                        <span className="text-xs text-fg-muted">
                          {formatDate(del.createdAt)}
                        </span>
                      </div>

                      {del.notes && (
                        <div className="text-sm text-fg whitespace-pre-line leading-relaxed">
                          {del.notes}
                        </div>
                      )}

                      {del.sourceUrl && (() => {
                        const safeSourceUrl = toSafeExternalUrl(del.sourceUrl);
                        return (
                          <div className="pt-1">
                            {safeSourceUrl ? (
                              <a
                                href={safeSourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs font-bold text-primary-600 hover:text-primary-700 bg-primary-50 px-3 py-1.5 rounded-xl transition-colors border border-primary-100 break-all dark:bg-primary-950/60 dark:text-primary-300 dark:hover:text-primary-200 dark:border-primary-800/50"
                              >
                                <ExternalLink size={13} className="shrink-0" />
                                <span>Open Source Deliverable: {del.sourceUrl}</span>
                              </a>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-muted bg-surface-muted px-3 py-1.5 rounded-xl border border-border-subtle break-all">
                                {del.sourceUrl}
                              </span>
                            )}
                          </div>
                        );
                      })()}

                      {del.attachments && (
                        <div className="pt-2 flex flex-wrap gap-2">
                          {(() => {
                            try {
                              const files: string[] = JSON.parse(del.attachments);
                              return files.map((file, fileIdx) => {
                                const safeFileUrl = toSafeExternalUrl(file);
                                return safeFileUrl ? (
                                  <a
                                    key={fileIdx}
                                    href={safeFileUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-xs bg-surface-muted hover:bg-surface-muted text-fg px-3 py-1 rounded-lg font-medium transition-colors flex items-center gap-1.5"
                                  >
                                    <LinkIcon size={12} />
                                    <span>Attachment #{fileIdx + 1}</span>
                                  </a>
                                ) : (
                                  <span
                                    key={fileIdx}
                                    className="text-xs bg-surface-muted text-fg-muted px-3 py-1 rounded-lg font-medium flex items-center gap-1.5"
                                  >
                                    <LinkIcon size={12} />
                                    <span>Attachment #{fileIdx + 1} (blocked URL)</span>
                                  </span>
                                );
                              });
                            } catch {
                              return (
                                <span className="text-xs text-fg-muted">
                                  {del.attachments}
                                </span>
                              );
                            }
                          })()}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
  );
}
