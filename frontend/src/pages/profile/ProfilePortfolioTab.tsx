import { Edit3, ExternalLink, Trash2, Briefcase, Plus, Calendar } from 'lucide-react';
import { toSafeExternalUrl } from '@/utils';
import type { ProfileContext } from './useProfile';

export default function ProfilePortfolioTab({ ctx }: { ctx: ProfileContext }) {
  const {
    activeTab,
    myPortfolio,
    deletePortfolioMutation,
    handleOpenAddPortfolio,
    handleOpenEditPortfolio,
  } = ctx;

  return (
    <>
      {activeTab === 'portfolio' && (
        <div className="space-y-6">
          <div className="bg-surface border border-border-subtle rounded-3xl p-6 sm:p-8 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-fg flex items-center gap-2">
                <Briefcase className="text-primary-600 dark:text-primary-400 w-5 h-5" />
                My Portfolio & Case Studies ({myPortfolio.length})
              </h2>
              <p className="text-xs text-fg-muted mt-1">
                Showcase past client projects, architectural diagrams, and code demonstrations on your public profile.
              </p>
            </div>

            <button
              type="button"
              onClick={handleOpenAddPortfolio}
              className="btn-primary flex items-center gap-2 self-start sm:self-auto py-2.5 px-5 shadow-sm text-xs font-bold"
            >
              <Plus size={16} /> Add Case Study
            </button>
          </div>

          {myPortfolio.length === 0 ? (
            <div className="bg-surface border border-dashed border-border-subtle rounded-3xl p-12 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-primary-50 dark:bg-primary-950/60 text-primary-600 dark:text-primary-400 flex items-center justify-center mx-auto">
                <Briefcase size={28} />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-fg">No portfolio projects added yet</h3>
                <p className="text-xs text-fg-muted max-w-md mx-auto">
                  Freelancers with at least 2 portfolio case studies receive 4x more direct client inquiries.
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenAddPortfolio}
                className="btn-primary btn-sm inline-flex items-center gap-1.5"
              >
                <Plus size={14} /> Add First Project
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {myPortfolio.map((item) => (
                <div
                  key={item.id}
                  className="bg-surface rounded-3xl border border-border-subtle overflow-hidden shadow-sm hover:shadow-md transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="h-44 bg-surface-muted overflow-hidden relative">
                      {item.thumbnailUrl ? (
                        <img
                          src={item.thumbnailUrl}
                          alt={item.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-3xl font-bold text-primary-300 dark:text-primary-400 bg-primary-50 dark:bg-slate-800">
                          {item.title[0]}
                        </div>
                      )}
                      {item.completionDate && (
                        <span className="absolute top-3 left-3 bg-black/60 backdrop-blur-md text-white text-[10px] font-semibold px-2 py-0.5 rounded-full flex items-center gap-1">
                          <Calendar size={11} /> {item.completionDate}
                        </span>
                      )}
                    </div>

                    <div className="p-5 space-y-2">
                      <h3 className="text-base font-bold text-fg line-clamp-1">{item.title}</h3>
                      <p className="text-xs text-fg-muted line-clamp-2 leading-relaxed">{item.description}</p>

                      {item.skills && item.skills.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {item.skills.map((s, idx) => (
                            <span
                              key={idx}
                              className="text-[10px] font-semibold bg-surface-muted text-fg px-2 py-0.5 rounded-md"
                            >
                              {s}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="p-4 bg-surface-muted border-t border-border-subtle flex items-center justify-between">
                    {(() => {
                      const safeProjectUrl = toSafeExternalUrl(item.projectUrl);
                      return safeProjectUrl ? (
                        <a
                          href={safeProjectUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-semibold text-primary-600 dark:text-primary-400 hover:text-primary-700 dark:hover:text-primary-300 flex items-center gap-1"
                        >
                          <ExternalLink size={13} /> View Demo
                        </a>
                      ) : (
                        <span className="text-xs text-fg-muted">Internal Case Study</span>
                      );
                    })()}

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenEditPortfolio(item)}
                        className="p-1.5 text-fg-muted hover:text-primary-600 dark:hover:text-primary-400 hover:bg-surface dark:hover:bg-slate-800 rounded-lg transition-colors border border-border-subtle"
                        title="Edit project"
                      >
                        <Edit3 size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm('Delete this portfolio project?')) {
                            deletePortfolioMutation.mutate(item.id);
                          }
                        }}
                        className="p-1.5 text-fg-muted hover:text-red-600 dark:hover:text-red-400 hover:bg-surface dark:hover:bg-slate-800 rounded-lg transition-colors border border-border-subtle"
                        title="Delete project"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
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
