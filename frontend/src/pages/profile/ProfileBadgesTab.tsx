import { Link } from 'react-router-dom';
import { formatDate } from '@/utils';
import { Zap, Award, Trophy } from 'lucide-react';
import type { ProfileContext } from './useProfile';

export default function ProfileBadgesTab({ ctx }: { ctx: ProfileContext }) {
  const {
    activeTab,
    myBadges,
  } = ctx;

  return (
    <>
      {activeTab === 'badges' && (
        <div className="space-y-6">
          <div className="bg-surface border border-border-subtle rounded-3xl p-6 sm:p-8 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-fg flex items-center gap-2">
                <Trophy className="text-amber-500 w-5 h-5" />
                Verified Skill Badges ({myBadges.length})
              </h2>
              <p className="text-xs text-fg-muted mt-1">
                Certificates and badges earned by completing MarketForge standardized technical assessments.
              </p>
            </div>

            <Link
              to="/assessments"
              className="btn-primary flex items-center gap-2 self-start sm:self-auto py-2.5 px-5 shadow-sm text-xs font-bold"
            >
              <Zap size={16} /> Take Skill Assessment
            </Link>
          </div>

          {myBadges.length === 0 ? (
            <div className="bg-surface border border-dashed border-border-subtle rounded-3xl p-12 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                <Award size={28} />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-fg">No skill badges earned yet</h3>
                <p className="text-xs text-fg-muted max-w-md mx-auto">
                  Pass our 15-minute quick assessments in React, Spring Boot, or UI/UX Design to earn top-tier verified badges for your profile.
                </p>
              </div>
              <Link to="/assessments" className="btn-primary btn-sm inline-flex items-center gap-1.5">
                <Zap size={14} /> Browse Available Tests
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {myBadges.map((b) => (
                <div
                  key={b.id}
                  className="bg-surface rounded-3xl border border-amber-200/80 dark:border-amber-800/50 p-6 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 text-white flex items-center justify-center shadow-md flex-shrink-0">
                      <Award size={28} />
                    </div>
                    <div className="space-y-1 overflow-hidden">
                      <h4 className="font-bold text-fg text-base truncate">{b.skillName}</h4>
                      <span className="inline-block text-[10px] font-bold text-amber-800 dark:text-amber-300 bg-amber-100 dark:bg-amber-950/60 px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-800/60">
                        {b.badgeLevel}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 pt-4 border-t border-border-subtle flex items-center justify-between text-xs text-fg-muted">
                    <span>
                      Score: <strong className="text-emerald-600 dark:text-emerald-400 font-bold">{b.score}%</strong>
                    </span>
                    <span>Earned {formatDate(b.earnedAt)}</span>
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
