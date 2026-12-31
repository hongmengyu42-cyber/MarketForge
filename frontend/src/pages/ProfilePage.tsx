import { lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { formatDate, getInitials, getMediaUrl } from '@/utils';
import { User as UserIcon, Mail, Phone, Clock, Palette, Lock, Edit3, Camera, Sparkles, Eye, Share2, ShieldCheck, Zap, Award, CheckCircle2, Briefcase } from 'lucide-react';
import { useProfile } from './profile/useProfile';
import ProfileOverviewTab from './profile/ProfileOverviewTab';
import ProfileModals from './profile/ProfileModals';

const ProfileEditTab = lazy(() => import('./profile/ProfileEditTab'));
const ProfileSecurityTab = lazy(() => import('./profile/ProfileSecurityTab'));
const ProfilePortfolioTab = lazy(() => import('./profile/ProfilePortfolioTab'));
const ProfileBadgesTab = lazy(() => import('./profile/ProfileBadgesTab'));

export default function ProfilePage() {
  const ctx = useProfile();
  const {
    featureFlags,
    activeTab,
    setActiveTab,
    profileUser,
    isSeller,
    myPortfolio,
    myBadges,
    currentAvatar,
    avatarLoadError,
    setAvatarLoadError,
    setCachedAvatarLoadError,
    cachedLocalAvatar,
    heroAvatarToRender,
    setIsAvatarModalOpen,
    setSelectedPreset,
    setIsCropping,
    setCropImageSrc,
    setIsViewerOpen,
    setIsCoverModalOpen,
    activeCoverClass,
    handleShareProfile,
    profileStrength,
  } = ctx;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-in fade-in duration-300">
      {/* ──── HERO PROFILE CARD ──── */}
      <div className="relative rounded-3xl overflow-hidden bg-surface border border-border-subtle shadow-xl shadow-gray-200/50 dark:shadow-none">
        {/* Dynamic Cover Banner */}
        <div className={`h-48 sm:h-56 bg-gradient-to-r ${activeCoverClass} relative overflow-hidden transition-all duration-500`}>
          {/* Subtle Ambient Radial Glow */}
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-white/20 via-transparent to-black/25" />
          
          {/* Top-Right Cover Customizer Pill */}
          <div className="absolute top-4 right-4 z-10">
            <button
              type="button"
              onClick={() => setIsCoverModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/30 hover:bg-black/50 text-white text-xs font-medium backdrop-blur-md border border-white/20 transition-all shadow-sm active:scale-95"
            >
              <Palette size={13} />
              <span>Change Cover</span>
            </button>
          </div>
        </div>

        {/* Profile Details Container */}
        <div className="px-6 sm:px-10 pb-8 pt-0 relative">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 -mt-20 sm:-mt-24 mb-6">
            {/* Avatar Section with Pulse Status */}
            <div className="relative group self-center sm:self-auto">
              <button
                type="button"
                aria-label="View profile picture"
                onClick={() => setIsViewerOpen(true)}
                className="w-32 h-32 sm:w-40 sm:h-40 rounded-full ring-4 ring-white dark:ring-slate-900 shadow-2xl overflow-hidden bg-surface flex items-center justify-center cursor-pointer relative focus:outline-none focus:ring-4 focus:ring-primary-500"
                title="Click to view full photo"
              >
                {heroAvatarToRender ? (
                  <img
                    src={getMediaUrl(heroAvatarToRender)}
                    alt={profileUser?.name}
                    onError={() => {
                      if (currentAvatar && !avatarLoadError && cachedLocalAvatar) {
                        setAvatarLoadError(true);
                      } else {
                        setAvatarLoadError(true);
                        setCachedAvatarLoadError(true);
                      }
                    }}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-primary-600 to-indigo-700 text-white flex items-center justify-center text-4xl font-extrabold tracking-tight">
                    {getInitials(profileUser?.name || 'U')}
                  </div>
                )}
                {/* Hover View Overlay */}
                <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white gap-1 backdrop-blur-[2px]">
                  <Eye size={26} className="drop-shadow" />
                  <span className="text-xs font-semibold drop-shadow">View Photo</span>
                </div>
              </button>

              {/* Live Active Online Status Dot */}
              <div
                className="absolute bottom-2 right-2 w-5 h-5 bg-emerald-500 rounded-full border-2 border-white ring-2 ring-emerald-400/40 shadow-sm"
                title="Active now"
              />

              {/* Camera Edit Badge */}
              <button
                type="button"
                aria-label="Change or crop profile picture"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedPreset(null);
                  setIsCropping(false);
                  setCropImageSrc(null);
                  setIsAvatarModalOpen(true);
                }}
                className="absolute top-2 right-0 p-2.5 bg-slate-900/80 hover:bg-black text-white rounded-full ring-2 ring-white shadow-lg backdrop-blur-md transition-all hover:scale-110 flex items-center justify-center"
                title="Change or crop picture"
              >
                <Camera size={15} />
              </button>
            </div>

            {/* Profile Action Buttons */}
            <div className="flex flex-wrap items-center justify-center sm:justify-end gap-3 self-center sm:self-auto pt-2">
              <button
                type="button"
                onClick={handleShareProfile}
                className="px-4 py-2 rounded-xl text-xs font-semibold border border-border-subtle bg-surface hover:bg-surface-muted text-fg shadow-sm transition-all flex items-center gap-1.5 active:scale-95"
              >
                <Share2 size={14} />
                <span>Share Profile</span>
              </button>

              {activeTab !== 'edit' ? (
                <button
                  type="button"
                  onClick={() => setActiveTab('edit')}
                  className="btn-primary py-2 px-4 rounded-xl text-xs font-semibold shadow-md transition-all flex items-center gap-1.5 active:scale-95"
                >
                  <Edit3 size={14} />
                  <span>Edit Profile</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveTab('overview')}
                  className="btn-secondary py-2 px-4 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5"
                >
                  <UserIcon size={14} />
                  <span>View Overview</span>
                </button>
              )}

              {isSeller ? (
                <Link
                  to="/seller-studio"
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-md transition-all flex items-center gap-1.5 active:scale-95"
                >
                  <Palette size={14} />
                  <span>Seller Studio</span>
                </Link>
              ) : (
                <Link
                  to="/seller-studio"
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-md transition-all flex items-center gap-1.5 active:scale-95"
                >
                  <Sparkles size={14} />
                  <span>Start Selling</span>
                </Link>
              )}
            </div>
          </div>

          {/* User Name & Badges */}
          <div className="space-y-3 text-center sm:text-left">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-fg tracking-tight">
                {profileUser?.sellerProfile?.displayName || profileUser?.name}
              </h1>

              {/* Verification & Role Pills */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/40 shadow-sm">
                  <CheckCircle2 size={13} className="text-emerald-600 dark:text-emerald-400" />
                  Verified Identity
                </span>

                {profileUser?.authProvider === 'GOOGLE' && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800/40 shadow-sm">
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24">
                      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.65v3.03h3.88c2.27-2.09 3.665-5.17 3.665-9.12z" />
                      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.03c-1.07.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.26v3.13C3.26 21.36 7.33 24 12 24z" />
                      <path fill="#FBBC05" d="M5.28 14.29c-.25-.72-.38-1.49-.38-2.29s.13-1.57.38-2.29V6.58H1.26C.46 8.18 0 9.99 0 12s.46 3.82 1.26 5.42l4.02-3.13z" />
                      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.26 6.58l4.02 3.13c.95-2.83 3.6-4.96 6.72-4.96z" />
                    </svg>
                    Google Connected
                  </span>
                )}

                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800/40 shadow-sm">
                  {isSeller ? 'Top Freelancer' : 'Client & Buyer'}
                </span>

                {profileUser?.isAdmin && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-400 border border-purple-200 dark:border-purple-800/40 shadow-sm">
                    Admin
                  </span>
                )}
              </div>
            </div>

            {/* Quick Metadata */}
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-4 text-xs text-fg-muted pt-1">
              <span className="flex items-center gap-1.5">
                <Mail size={14} className="text-fg-muted" />
                <span className="font-medium text-fg">{profileUser?.email}</span>
              </span>
              {profileUser?.phone && (
                <span className="flex items-center gap-1.5">
                  <Phone size={14} className="text-fg-muted" />
                  <span className="font-medium text-fg">{profileUser.phone}</span>
                </span>
              )}
              <span className="flex items-center gap-1.5">
                <Clock size={14} className="text-fg-muted" />
                <span>Joined {formatDate(profileUser?.createdAt || new Date().toISOString())}</span>
              </span>
              <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium">
                <ShieldCheck size={14} />
                <span>Protected by MarketForge Escrow</span>
              </span>
            </div>
          </div>
        </div>

        {/* ──── TAB NAVIGATION PILLS ──── */}
        <div className="border-t border-border-subtle px-4 sm:px-10 py-3 bg-surface-muted flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 w-full sm:w-auto overflow-x-auto pb-0.5">
            <button type="button"
              onClick={() => setActiveTab('overview')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap shrink-0 ${
                activeTab === 'overview'
                  ? 'bg-primary-600 text-white shadow-sm'
                  : 'text-fg-muted hover:text-fg hover:bg-surface-muted'
              }`}
            >
              <UserIcon size={14} />
              <span>Overview</span>
            </button>

            <button type="button"
              onClick={() => setActiveTab('edit')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap shrink-0 ${
                activeTab === 'edit'
                  ? 'bg-primary-600 text-white shadow-sm'
                  : 'text-fg-muted hover:text-fg hover:bg-surface-muted'
              }`}
            >
              <Edit3 size={14} />
              <span>Edit Profile</span>
            </button>

            <button type="button"
              onClick={() => setActiveTab('portfolio')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap shrink-0 ${
                activeTab === 'portfolio'
                  ? 'bg-primary-600 text-white shadow-sm'
                  : 'text-fg-muted hover:text-fg hover:bg-surface-muted'
              }`}
            >
              <Briefcase size={14} />
              <span>Portfolio ({myPortfolio.length})</span>
            </button>

            {featureFlags.assessmentsEnabled && (
              <button type="button"
                onClick={() => setActiveTab('badges')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap shrink-0 ${
                  activeTab === 'badges'
                    ? 'bg-primary-600 text-white shadow-sm'
                    : 'text-fg-muted hover:text-fg hover:bg-surface-muted'
                }`}
              >
                <Award size={14} />
                <span>Skill Badges ({myBadges.length})</span>
              </button>
            )}

            <button type="button"
              onClick={() => setActiveTab('security')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap shrink-0 ${
                activeTab === 'security'
                  ? 'bg-primary-600 text-white shadow-sm'
                  : 'text-fg-muted hover:text-fg hover:bg-surface-muted'
              }`}
            >
              <Lock size={14} />
              <span>Security & Password</span>
            </button>
          </div>

          <div className="text-xs text-fg-muted font-medium hidden sm:block">
            MarketForge Account ID: <span className="font-mono text-fg-muted">#MF-{profileUser?.id || '001'}</span>
          </div>
        </div>
      </div>

      {/* ──── KEY METRIC HIGHLIGHT CARDS (Row of 4) ──── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Metric 1 */}
        <div className="bg-surface border border-border-subtle rounded-2xl p-4 shadow-sm hover:shadow-md transition-shadow flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-950/60 flex items-center justify-center text-blue-600 dark:text-blue-400 flex-shrink-0 shadow-sm">
            <UserIcon size={20} />
          </div>
          <div>
            <p className="text-[11px] font-medium text-fg-muted uppercase tracking-wider">Account Role</p>
            <p className="text-sm font-bold text-fg">{isSeller ? 'Top Freelancer' : 'Verified Buyer'}</p>
          </div>
        </div>

        {/* Metric 2 */}
        <div className="bg-surface border border-border-subtle rounded-2xl p-4 shadow-sm hover:shadow-md transition-shadow flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 flex-shrink-0 shadow-sm">
            <CheckCircle2 size={20} />
          </div>
          <div>
            <p className="text-[11px] font-medium text-fg-muted uppercase tracking-wider">Orders Completed</p>
            <p className="text-sm font-bold text-fg">{profileUser?.sellerProfile?.completedOrdersCount || 0} Orders</p>
          </div>
        </div>

        {/* Metric 3 */}
        <div className="bg-surface border border-border-subtle rounded-2xl p-4 shadow-sm hover:shadow-md transition-shadow flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-purple-50 dark:bg-purple-950/60 flex items-center justify-center text-purple-600 dark:text-purple-400 flex-shrink-0 shadow-sm">
            <ShieldCheck size={20} />
          </div>
          <div>
            <p className="text-[11px] font-medium text-fg-muted uppercase tracking-wider">Payment Safety</p>
            <p className="text-sm font-bold text-fg">100% Escrow</p>
          </div>
        </div>

        {/* Metric 4 */}
        <div className="bg-surface border border-border-subtle rounded-2xl p-4 shadow-sm hover:shadow-md transition-shadow flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-amber-50 dark:bg-amber-950/60 flex items-center justify-center text-amber-600 dark:text-amber-400 flex-shrink-0 shadow-sm">
            <Zap size={20} />
          </div>
          <div className="flex-1">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-medium text-fg-muted uppercase tracking-wider">Profile Strength</p>
              <span className="text-xs font-bold text-amber-700 dark:text-amber-400">{profileStrength}%</span>
            </div>
            <div className="w-full bg-surface-muted h-1.5 rounded-full mt-1.5 overflow-hidden">
              <div className="bg-amber-500 h-full rounded-full transition-all duration-500" style={{ width: `${profileStrength}%` }} />
            </div>
          </div>
        </div>
      </div>

      {activeTab === 'overview' && <ProfileOverviewTab ctx={ctx} />}
      {activeTab === 'edit' && (
        <Suspense fallback={<div className="h-64 animate-pulse bg-surface-muted rounded-3xl" />}>
          <ProfileEditTab ctx={ctx} />
        </Suspense>
      )}
      {activeTab === 'security' && (
        <Suspense fallback={<div className="h-48 animate-pulse bg-surface-muted rounded-3xl" />}>
          <ProfileSecurityTab ctx={ctx} />
        </Suspense>
      )}
      {activeTab === 'portfolio' && (
        <Suspense fallback={<div className="h-48 animate-pulse bg-surface-muted rounded-3xl" />}>
          <ProfilePortfolioTab ctx={ctx} />
        </Suspense>
      )}
      {activeTab === 'badges' && (
        <Suspense fallback={<div className="h-48 animate-pulse bg-surface-muted rounded-3xl" />}>
          <ProfileBadgesTab ctx={ctx} />
        </Suspense>
      )}
      <ProfileModals ctx={ctx} />
    </div>
  );
}
