import { Link } from 'react-router-dom';
import { getInitials, getMediaUrl } from '@/utils';
import { Save, UploadCloud, Sparkles, Trash2, Crop, Eye } from 'lucide-react';
import type { ProfileContext } from './useProfile';

export default function ProfileEditTab({ ctx }: { ctx: ProfileContext }) {
  const {
    isSeller,
    activeTab,
    setActiveTab,
    name,
    setName,
    displayName,
    setDisplayName,
    phone,
    setPhone,
    bio,
    setBio,
    hourlyRate,
    setHourlyRate,
    avatarUrl,
    setAvatarUrl,
    editAvatarLoadError,
    setEditAvatarLoadError,
    setCachedEditAvatarLoadError,
    cachedLocalAvatar,
    editAvatarToRender,
    setIsAvatarModalOpen,
    setAvatarModalTab,
    setIsCropping,
    setCropImageSrc,
    setIsViewerOpen,
    updateProfileMutation,
    handleProfileSubmit,
  } = ctx;

  return (
    <>
      {activeTab === 'edit' && (
        <div className="card p-6 sm:p-8 space-y-6">
          <div className="border-b pb-4">
            <h2 className="text-lg font-bold text-fg">Edit Profile Information</h2>
            <p className="text-xs text-fg-muted mt-1">
              Update your public freelancer persona, contact details, and hourly compensation.
            </p>
          </div>

          <form onSubmit={handleProfileSubmit} className="space-y-6">
            {!isSeller && (
              <div className="p-3.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200/70 dark:border-indigo-800/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-indigo-900 dark:text-indigo-200">
                <span>
                  Public Display Name, Hourly Rate, and Freelancer Bio apply to Seller accounts.
                </span>
                <Link
                  to="/seller-studio"
                  className="font-bold text-primary-600 dark:text-primary-400 hover:underline shrink-0"
                >
                  Activate Seller Studio &rarr;
                </Link>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label className="label">Full Legal Name</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="input text-sm"
                  placeholder="e.g. Alex Morgan"
                  required
                />
              </div>

              <div>
                <label className="label">Public Display Name</label>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  disabled={!isSeller}
                  className="input text-sm disabled:opacity-60 disabled:cursor-not-allowed"
                  placeholder={isSeller ? 'e.g. Alex Morgan (Fullstack Pro)' : 'Activate Seller Studio to set display name'}
                />
                <p className="text-[11px] text-fg-muted mt-1">Shown to clients on your services and reviews.</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label className="label">Phone Number</label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="input text-sm"
                  placeholder="+1 (555) 000-0000"
                />
              </div>

              <div>
                <label className="label">Hourly Rate ($ USD / hour)</label>
                <input
                  type="number"
                  min={10}
                  max={500}
                  value={hourlyRate}
                  onChange={(e) => setHourlyRate(e.target.value ? Number(e.target.value) : '')}
                  disabled={!isSeller}
                  className="input text-sm disabled:opacity-60 disabled:cursor-not-allowed"
                  placeholder={isSeller ? 'e.g. 75' : 'Seller accounts only'}
                />
              </div>
            </div>

            {/* Enhanced Profile Picture Section */}
            <div className="bg-surface-muted border border-border-subtle rounded-2xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="relative w-16 h-16 rounded-2xl ring-2 ring-primary-100 dark:ring-primary-900/40 overflow-hidden bg-surface flex items-center justify-center flex-shrink-0 shadow-sm">
                    {editAvatarToRender ? (
                      <img
                        src={getMediaUrl(editAvatarToRender)}
                        alt="Avatar"
                        onError={() => {
                          if (avatarUrl && !editAvatarLoadError && cachedLocalAvatar) {
                            setEditAvatarLoadError(true);
                          } else {
                            setEditAvatarLoadError(true);
                            setCachedEditAvatarLoadError(true);
                          }
                        }}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-primary-600 to-indigo-700 text-white flex items-center justify-center text-xl font-bold">
                        {getInitials(name || 'U')}
                      </div>
                    )}
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-fg">Profile Picture</h3>
                    <p className="text-xs text-fg-muted">
                      Upload a photo or choose from our curated presets. Visible to clients across MarketForge.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {avatarUrl && (
                    <button
                      type="button"
                      onClick={() => setIsViewerOpen(true)}
                      className="btn-secondary btn-sm flex items-center gap-1.5"
                      title="View full-size photo"
                    >
                      <Eye size={14} /> View
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setAvatarModalTab('upload');
                      setIsCropping(false);
                      setCropImageSrc(null);
                      setIsAvatarModalOpen(true);
                    }}
                    className="btn-primary btn-sm flex items-center gap-1.5"
                  >
                    <UploadCloud size={14} /> Upload New
                  </button>
                  {avatarUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setCropImageSrc(getMediaUrl(avatarUrl));
                        setIsCropping(true);
                        setIsAvatarModalOpen(true);
                      }}
                      className="btn-secondary btn-sm flex items-center gap-1.5"
                      title="Adjust crop, rotation, or zoom of current picture"
                    >
                      <Crop size={14} /> Crop / Edit
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setAvatarModalTab('preset');
                      setIsCropping(false);
                      setIsAvatarModalOpen(true);
                    }}
                    className="btn-secondary btn-sm flex items-center gap-1.5"
                  >
                    <Sparkles size={14} /> Presets
                  </button>
                  {avatarUrl && (
                    <button
                      type="button"
                      aria-label="Clear profile picture"
                      onClick={() => setAvatarUrl('')}
                      className="p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors border border-transparent hover:border-red-200 dark:hover:border-red-800/40"
                      title="Clear picture"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-border-subtle">
                <label className="text-xs font-semibold text-fg-muted mb-1.5 block">
                  Or use a custom image link (URL)
                </label>
                <div className="flex gap-2">
                  <input
                    value={avatarUrl}
                    onChange={(e) => setAvatarUrl(e.target.value)}
                    className="input text-xs flex-1 bg-surface dark:border-slate-700 dark:text-slate-100"
                    placeholder="https://images.unsplash.com/... or hosted profile picture"
                  />
                  {avatarUrl && (
                    <button
                      type="button"
                      onClick={() => setAvatarUrl('')}
                      className="btn-secondary btn-sm text-xs"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div>
              <label className="label">Professional Bio / About Me</label>
              <textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                disabled={!isSeller}
                rows={5}
                className="input text-sm disabled:opacity-60 disabled:cursor-not-allowed"
                placeholder={
                  isSeller
                    ? 'Highlight your technical background, industry experience, key tools, and communication style...'
                    : 'Activate Seller Studio to publish a public freelancer biography.'
                }
              />
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t">
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className="btn-secondary btn-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={updateProfileMutation.isPending}
                className="btn-primary btn-sm flex items-center gap-1.5"
              >
                <Save size={15} />
                {updateProfileMutation.isPending ? 'Saving...' : 'Save Profile Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
