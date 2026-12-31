import { Link } from 'react-router-dom';
import { formatPrice } from '@/utils';
import { User as UserIcon, Mail, Lock, Edit3, ExternalLink, Layers, Sparkles, ShieldCheck, Zap, Award, CheckCircle2, ArrowRight, Briefcase, Trophy, Plus } from 'lucide-react';
import type { ProfileContext } from './useProfile';

export default function ProfileOverviewTab({ ctx }: { ctx: ProfileContext }) {
  const {
    featureFlags,
    activeTab,
    setActiveTab,
    profileUser,
    isSeller,
    myListings,
    myPortfolio,
    myBadges,
    currentAvatar,
    profileStrength,
    handleOpenAddPortfolio,
  } = ctx;

  return (
    <>
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main 2-Column Section */}
          <div className="lg:col-span-2 space-y-6">
            {/* Professional Bio Card */}
            <div className="bg-surface border border-border-subtle rounded-3xl p-6 sm:p-7 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-border-subtle pb-3">
                <h2 className="text-base font-bold text-fg flex items-center gap-2">
                  <UserIcon size={18} className="text-primary-600" />
                  About Me & Background
                </h2>
                <button type="button"
                  onClick={() => setActiveTab('edit')}
                  className="text-xs font-semibold text-primary-600 hover:text-primary-700 flex items-center gap-1 hover:underline"
                >
                  <Edit3 size={13} />
                  <span>Edit Bio</span>
                </button>
              </div>

              {profileUser?.sellerProfile?.bio ? (
                <div className="relative pl-4 border-l-2 border-primary-500/40">
                  <p className="text-sm text-fg leading-relaxed whitespace-pre-line font-normal">
                    {profileUser.sellerProfile.bio}
                  </p>
                </div>
              ) : (
                <div className="py-6 px-4 bg-surface-muted border border-dashed border-border-subtle rounded-2xl text-center space-y-3">
                  <div className="w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
                    <Edit3 size={18} />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-fg">No biography added yet</p>
                    <p className="text-xs text-fg-muted max-w-md mx-auto">
                      Share your skills, work experience, and what you're looking to build on MarketForge.
                    </p>
                  </div>
                  <button type="button"
                    onClick={() => setActiveTab('edit')}
                    className="btn-primary btn-sm inline-flex items-center gap-1.5"
                  >
                    <span>Add Biography</span>
                    <ArrowRight size={13} />
                  </button>
                </div>
              )}
            </div>

            {/* Skills & Expertise Showcase */}
            <div className="bg-surface border border-border-subtle rounded-3xl p-6 sm:p-7 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-border-subtle pb-3">
                <h2 className="text-base font-bold text-fg flex items-center gap-2">
                  <Award size={18} className="text-amber-500" />
                  Skills & Endorsements
                </h2>
                <button type="button"
                  onClick={() => setActiveTab('edit')}
                  className="text-xs font-semibold text-primary-600 hover:underline"
                >
                  Manage Skills
                </button>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {['Full-Stack Development', 'React & TypeScript', 'Spring Boot', 'UI/UX Design', 'API Architecture', 'Marketplace Specialist'].map((skill, i) => (
                  <span
                    key={i}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-surface-muted hover:bg-blue-50 dark:hover:bg-slate-700 hover:text-blue-700 dark:hover:text-blue-400 hover:border-blue-200 dark:hover:border-slate-600 text-fg border border-border-subtle transition-colors cursor-pointer"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>

            {/* Featured Portfolio Case Studies Preview */}
            <div className="bg-surface border border-border-subtle rounded-3xl p-6 sm:p-7 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-border-subtle pb-3">
                <h2 className="text-base font-bold text-fg flex items-center gap-2">
                  <Briefcase size={18} className="text-primary-600" />
                  Portfolio & Case Studies ({myPortfolio.length})
                </h2>
                <div className="flex items-center gap-3">
                  <button type="button"
                    onClick={handleOpenAddPortfolio}
                    className="text-xs font-semibold text-primary-600 hover:text-primary-700 flex items-center gap-1"
                  >
                    <Plus size={13} /> Add
                  </button>
                  <button type="button"
                    onClick={() => setActiveTab('portfolio')}
                    className="text-xs font-semibold text-fg-muted hover:text-fg"
                  >
                    View All
                  </button>
                </div>
              </div>

              {myPortfolio.length === 0 ? (
                <div className="py-6 text-center text-xs text-fg-muted bg-surface-muted rounded-2xl border border-dashed border-border-subtle">
                  <p>No portfolio case studies published yet.</p>
                  <button type="button"
                    onClick={handleOpenAddPortfolio}
                    className="mt-2 text-primary-600 font-bold hover:underline"
                  >
                    + Add your first case study
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {myPortfolio.slice(0, 2).map((item) => (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-border-subtle overflow-hidden bg-surface-muted hover:bg-surface dark:hover:bg-slate-800 hover:shadow-sm transition-all"
                    >
                      <div className="h-32 bg-surface-muted overflow-hidden">
                        {item.thumbnailUrl ? (
                          <img src={item.thumbnailUrl} alt={item.title} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center font-bold text-fg-muted bg-surface-muted">
                            {item.title[0]}
                          </div>
                        )}
                      </div>
                      <div className="p-3.5 space-y-1">
                        <h4 className="text-xs font-bold text-fg truncate">{item.title}</h4>
                        <p className="text-[11px] text-fg-muted line-clamp-2">{item.description}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Verified Skill Badges Preview */}
            {featureFlags.assessmentsEnabled && (
            <div className="bg-surface border border-border-subtle rounded-3xl p-6 sm:p-7 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-border-subtle pb-3">
                <h2 className="text-base font-bold text-fg flex items-center gap-2">
                  <Trophy size={18} className="text-amber-500" />
                  Verified Skill Badges ({myBadges.length})
                </h2>
                <Link
                  to="/assessments"
                  className="text-xs font-semibold text-primary-600 hover:text-primary-700 flex items-center gap-1"
                >
                  <Zap size={13} /> Take Assessment
                </Link>
              </div>

              {myBadges.length === 0 ? (
                <div className="py-6 text-center text-xs text-fg-muted bg-surface-muted rounded-2xl border border-dashed border-border-subtle">
                  <p>Prove your technical skills with our 15-minute proctored tests.</p>
                  <Link to="/assessments" className="mt-2 inline-block text-primary-600 font-bold hover:underline">
                    Take an assessment & get verified
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {myBadges.map((b) => (
                    <div
                      key={b.id}
                      className="p-3 rounded-2xl bg-gradient-to-r from-amber-50/70 to-emerald-50/50 dark:from-amber-950/40 dark:to-emerald-950/30 border border-amber-200/80 dark:border-amber-800/40 flex items-center gap-3"
                    >
                      <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold text-xs flex-shrink-0">
                        <Award size={18} />
                      </div>
                      <div className="space-y-0.5 overflow-hidden">
                        <h4 className="text-xs font-bold text-fg truncate">{b.skillName}</h4>
                        <p className="text-[10px] text-fg-muted">{b.badgeLevel} • {b.score}%</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            )}

            {/* If Buyer: High-Converting Seller Invitation Card */}
            {!isSeller ? (
              <div className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-indigo-900 via-blue-900 to-indigo-950 p-7 text-white shadow-xl">
                <div className="absolute top-0 right-0 -mr-12 -mt-12 w-48 h-48 rounded-full bg-blue-500/20 blur-3xl pointer-events-none" />
                <div className="relative z-10 space-y-4">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-xs font-semibold text-blue-200">
                    <Sparkles size={13} />
                    <span>Become a Freelancer</span>
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="text-xl font-bold tracking-tight">Ready to earn on MarketForge?</h3>
                    <p className="text-xs text-blue-100/80 max-w-lg leading-relaxed">
                      Publish your services, set your own hourly rates, and connect with enterprise clients worldwide with guaranteed escrow payouts.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs text-blue-200">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 size={15} className="text-emerald-400 flex-shrink-0" />
                      <span>0% Intro Fees</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 size={15} className="text-emerald-400 flex-shrink-0" />
                      <span>Instant Escrow Payouts</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 size={15} className="text-emerald-400 flex-shrink-0" />
                      <span>Global Buyer Reach</span>
                    </div>
                  </div>

                  <div className="pt-2">
                    <Link
                      to="/seller-studio"
                      className="px-5 py-2.5 rounded-xl bg-surface text-blue-900 hover:bg-blue-50 dark:hover:bg-slate-800 font-bold text-xs shadow-lg transition-transform active:scale-95 inline-flex items-center gap-1.5 dark:text-blue-300"
                    >
                      <span>Activate Seller Studio</span>
                      <ArrowRight size={14} />
                    </Link>
                  </div>
                </div>
              </div>
            ) : (
              /* If Seller: Published Services */
              <div className="bg-surface border border-border-subtle rounded-3xl p-6 sm:p-7 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-border-subtle pb-3">
                  <h2 className="text-base font-bold text-fg flex items-center gap-2">
                    <Layers size={18} className="text-primary-600" />
                    Published Services ({myListings.length})
                  </h2>
                  <Link
                    to="/seller-studio"
                    className="text-xs font-semibold text-primary-600 hover:underline flex items-center gap-1"
                  >
                    Manage in Studio <ExternalLink size={12} />
                  </Link>
                </div>

                {myListings.length === 0 ? (
                  <p className="text-xs text-fg-muted py-6 text-center">
                    You have not published any service listings yet.
                  </p>
                ) : (
                  <div className="divide-y divide-border-subtle">
                    {myListings.map((listing) => (
                      <Link
                        key={listing.id}
                        to={`/listings/${listing.slug}`}
                        className="py-3 flex items-center justify-between hover:bg-surface-muted dark:hover:bg-slate-800/50 p-2 rounded-xl transition-colors group"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-12 rounded-xl bg-surface-muted flex items-center justify-center font-bold text-primary-600 dark:text-primary-400 border border-border-subtle overflow-hidden">
                            {listing.imageUrls && listing.imageUrls.length > 0 ? (
                              <img src={listing.imageUrls[0]} alt="" className="w-full h-full object-cover" />
                            ) : (
                              listing.title[0]
                            )}
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-fg group-hover:text-primary-600 dark:group-hover:text-primary-400 line-clamp-1">
                              {listing.title}
                            </p>
                            <p className="text-xs text-fg-muted">
                              {listing.deliveryDays}d delivery • {listing.completedOrdersCount || 0} orders
                            </p>
                          </div>
                        </div>

                        <div className="text-right">
                          <span className="text-sm font-bold text-fg">
                            {formatPrice(listing.priceAmount)}
                          </span>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Sidebar Section */}
          <div className="space-y-6">
            {/* Profile Completion Checklist */}
            <div className="bg-surface border border-border-subtle rounded-3xl p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-fg">Profile Checklist</h3>
                <span className="text-xs font-bold text-primary-600 dark:text-primary-400">{profileStrength}% Complete</span>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-800/40 text-emerald-900 dark:text-emerald-300">
                  <span className="flex items-center gap-2 font-medium">
                    <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400" />
                    Account Registered
                  </span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-400">Done</span>
                </div>

                <div className={`flex items-center justify-between p-2.5 rounded-xl border ${
                  profileUser?.authProvider === 'GOOGLE'
                    ? 'bg-emerald-50/50 dark:bg-emerald-950/40 border-emerald-100 dark:border-emerald-800/40 text-emerald-900 dark:text-emerald-300'
                    : 'bg-surface-muted border-border-subtle text-fg'
                }`}>
                  <span className="flex items-center gap-2 font-medium">
                    <CheckCircle2 size={15} className={profileUser?.authProvider === 'GOOGLE' ? 'text-emerald-600 dark:text-emerald-400' : 'text-fg-muted'} />
                    Google Account Linked
                  </span>
                  <span className={`font-bold ${profileUser?.authProvider === 'GOOGLE' ? 'text-emerald-700 dark:text-emerald-400' : 'text-fg-muted'}`}>
                    {profileUser?.authProvider === 'GOOGLE' ? 'Done' : 'Optional'}
                  </span>
                </div>

                <div className={`flex items-center justify-between p-2.5 rounded-xl border ${
                  currentAvatar ? 'bg-emerald-50/50 dark:bg-emerald-950/40 border-emerald-100 dark:border-emerald-800/40 text-emerald-900 dark:text-emerald-300' : 'bg-surface-muted border-border-subtle text-fg'
                }`}>
                  <span className="flex items-center gap-2 font-medium">
                    <CheckCircle2 size={15} className={currentAvatar ? 'text-emerald-600 dark:text-emerald-400' : 'text-fg-muted'} />
                    Profile Picture Added
                  </span>
                  <span className="font-bold text-fg-muted">{currentAvatar ? 'Done' : '+20%'}</span>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab('edit')}
                  className={`w-full text-left flex items-center justify-between p-2.5 rounded-xl border cursor-pointer hover:border-primary-300 transition-colors ${
                    profileUser?.sellerProfile?.bio ? 'bg-emerald-50/50 dark:bg-emerald-950/40 border-emerald-100 dark:border-emerald-800/40 text-emerald-900 dark:text-emerald-300' : 'bg-surface-muted border-border-subtle text-fg'
                  }`}
                >
                  <span className="flex items-center gap-2 font-medium">
                    <CheckCircle2 size={15} className={profileUser?.sellerProfile?.bio ? 'text-emerald-600 dark:text-emerald-400' : 'text-fg-muted'} />
                    Add Professional Bio
                  </span>
                  <span className="font-bold text-primary-600 dark:text-primary-400">{profileUser?.sellerProfile?.bio ? 'Done' : 'Add'}</span>
                </button>
              </div>
            </div>

            {/* Trust & Verification Badges */}
            <div className="bg-surface border border-border-subtle rounded-3xl p-6 shadow-sm space-y-4">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-fg-muted">
                Trust & Security Badges
              </h3>

              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between p-3 rounded-2xl bg-surface-muted border border-border-subtle">
                  <span className="text-fg font-medium flex items-center gap-2">
                    <ShieldCheck size={16} className="text-emerald-600 dark:text-emerald-400" />
                    Identity Status
                  </span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/60 dark:border-emerald-800/40 px-2 py-0.5 rounded-md">Verified</span>
                </div>

                <div className="flex items-center justify-between p-3 rounded-2xl bg-surface-muted border border-border-subtle">
                  <span className="text-fg font-medium flex items-center gap-2">
                    <Mail size={16} className="text-primary-600 dark:text-primary-400" />
                    Email Confirmation
                  </span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/60 dark:border-emerald-800/40 px-2 py-0.5 rounded-md">Active</span>
                </div>

                <div className="flex items-center justify-between p-3 rounded-2xl bg-surface-muted border border-border-subtle">
                  <span className="text-fg font-medium flex items-center gap-2">
                    <Lock size={16} className="text-indigo-600 dark:text-indigo-400" />
                    Escrow Protection
                  </span>
                  <span className="font-bold text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/60 dark:border-indigo-800/40 px-2 py-0.5 rounded-md">100% Guaranteed</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
