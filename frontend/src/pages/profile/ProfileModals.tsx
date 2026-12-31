import { getMediaUrl } from '@/utils';
import { Palette, Save, Check, Camera, UploadCloud, Sparkles, Link2, Trash2, X, RefreshCw, Crop, CheckCircle2, Briefcase } from 'lucide-react';
import toast from 'react-hot-toast';
import AvatarCropper from '@/components/AvatarCropper';
import ProfilePictureViewerModal from '@/components/modals/ProfilePictureViewerModal';
import { COVER_PRESETS, AVATAR_PRESETS } from './profilePresets';
import type { ProfileContext } from './useProfile';

export default function ProfileModals({ ctx }: { ctx: ProfileContext }) {
  const {
    profileUser,
    isSeller,
    isPortfolioModalOpen,
    setIsPortfolioModalOpen,
    editingPortfolioId,
    portfolioTitle,
    setPortfolioTitle,
    portfolioDesc,
    setPortfolioDesc,
    portfolioProjectUrl,
    setPortfolioProjectUrl,
    portfolioThumbUrl,
    setPortfolioThumbUrl,
    portfolioSkills,
    setPortfolioSkills,
    portfolioDate,
    setPortfolioDate,
    currentAvatar,
    isAvatarModalOpen,
    setIsAvatarModalOpen,
    avatarModalTab,
    setAvatarModalTab,
    customUrlInput,
    setCustomUrlInput,
    selectedPreset,
    setSelectedPreset,
    isUploading,
    dragActive,
    isCropping,
    setIsCropping,
    cropImageSrc,
    setCropImageSrc,
    isViewerOpen,
    setIsViewerOpen,
    coverPreset,
    setCoverPreset,
    isCoverModalOpen,
    setIsCoverModalOpen,
    fileInputRef,
    processSelectedFile,
    handleDrag,
    handleDrop,
    handleCropComplete,
    handleApplyPreset,
    handleApplyCustomUrl,
    handleRemoveAvatar,
    savePortfolioMutation,
    handleSavePortfolioSubmit,
  } = ctx;

  return (
    <>
      {/* ──── COVER CUSTOMIZER MODAL ──── */}
      {isCoverModalOpen && (
        <div className="modal-overlay" onClick={() => setIsCoverModalOpen(false)}>
          <div className="modal-content max-w-md" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="text-base font-bold text-fg flex items-center gap-2">
                <Palette size={18} className="text-primary-600" />
                Choose Cover Theme
              </h3>
              <button
                type="button"
                aria-label="Close cover theme modal"
                onClick={() => setIsCoverModalOpen(false)}
                className="p-1 rounded-lg hover:bg-surface-muted text-fg-muted hover:text-fg"
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-body space-y-3 py-4">
              <p className="text-xs text-fg-muted">
                Select a modern banner gradient for your profile page:
              </p>

              <div className="grid grid-cols-1 gap-2.5">
                {COVER_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setCoverPreset(preset.id);
                      try {
                        localStorage.setItem('mf_cover_preset', preset.id);
                      } catch {
                        // ignore storage quota errors
                      }
                      setIsCoverModalOpen(false);
                      toast.success(`Cover theme updated to ${preset.label}!`);
                    }}
                    className={`flex items-center justify-between p-3 rounded-2xl border transition-all text-left ${
                      coverPreset === preset.id
                        ? 'border-primary-600 ring-2 ring-primary-100 bg-primary-50/30'
                        : 'border-border-subtle hover:border-gray-300 hover:bg-surface-muted'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-12 h-8 rounded-lg bg-gradient-to-r ${preset.class} shadow-sm border border-white/20`} />
                      <span className="text-sm font-semibold text-fg">{preset.label}</span>
                    </div>
                    {coverPreset === preset.id && (
                      <CheckCircle2 size={18} className="text-primary-600" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* ──── MODAL: Add / Edit Portfolio Project ──── */}
      {isPortfolioModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in overflow-y-auto">
          <div className="bg-surface rounded-3xl shadow-2xl max-w-lg w-full my-8 overflow-hidden border border-border-subtle">
            <div className="p-6 border-b border-border-subtle flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-primary-50 dark:bg-primary-950/60 text-primary-600 dark:text-primary-400 flex items-center justify-center font-bold">
                  <Briefcase className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-fg text-lg">
                    {editingPortfolioId ? 'Edit Case Study' : 'Add Portfolio Case Study'}
                  </h3>
                  <p className="text-xs text-fg-muted">Share your achievements with potential clients</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close portfolio case study modal"
                onClick={() => setIsPortfolioModalOpen(false)}
                className="p-1 rounded-lg text-fg-muted hover:text-fg dark:hover:text-white hover:bg-surface-muted"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePortfolioSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-fg uppercase tracking-wider mb-1">
                  Project Title *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Next-Gen Mobile Banking Application"
                  value={portfolioTitle}
                  onChange={(e) => setPortfolioTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border-subtle bg-surface text-fg placeholder-gray-400 dark:placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-fg uppercase tracking-wider mb-1">
                  Thumbnail / Screenshot URL
                </label>
                <input
                  type="url"
                  placeholder="https://images.unsplash.com/photo-..."
                  value={portfolioThumbUrl}
                  onChange={(e) => setPortfolioThumbUrl(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border-subtle bg-surface text-fg placeholder-gray-400 dark:placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-fg uppercase tracking-wider mb-1">
                  Live Demo / Demonstration URL
                </label>
                <input
                  type="url"
                  placeholder="https://example.com/demo"
                  value={portfolioProjectUrl}
                  onChange={(e) => setPortfolioProjectUrl(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border-subtle bg-surface text-fg placeholder-gray-400 dark:placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-fg uppercase tracking-wider mb-1">
                    Skills Used (Comma-separated)
                  </label>
                  <input
                    type="text"
                    placeholder="React, TypeScript, AWS"
                    value={portfolioSkills}
                    onChange={(e) => setPortfolioSkills(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-border-subtle bg-surface text-fg placeholder-gray-400 dark:placeholder-slate-500 text-xs focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-fg uppercase tracking-wider mb-1">
                    Completion Date
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. November 2026"
                    value={portfolioDate}
                    onChange={(e) => setPortfolioDate(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-border-subtle bg-surface text-fg placeholder-gray-400 dark:placeholder-slate-500 text-xs focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-fg uppercase tracking-wider mb-1">
                  Case Study: Client Challenge & Delivered Solution
                </label>
                <textarea
                  rows={4}
                  placeholder="Describe the architectural challenges, client business goals, and measurable outcomes..."
                  value={portfolioDesc}
                  onChange={(e) => setPortfolioDesc(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border-subtle bg-surface text-fg placeholder-gray-400 dark:placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 leading-relaxed"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3 border-t border-border-subtle">
                <button
                  type="button"
                  onClick={() => setIsPortfolioModalOpen(false)}
                  className="btn-secondary btn-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savePortfolioMutation.isPending}
                  className="btn-primary btn-sm flex items-center gap-1.5"
                >
                  <Save size={14} />
                  {savePortfolioMutation.isPending ? 'Saving...' : 'Publish Case Study'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Avatar Change Modal */}
      {isAvatarModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-surface rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden border border-border-subtle flex flex-col max-h-[92vh]">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-border-subtle flex items-center justify-between bg-surface-muted">
              <div>
                <h3 className="text-lg font-bold text-fg flex items-center gap-2">
                  {isCropping ? (
                    <>
                      <Crop size={18} className="text-primary-600" />
                      Crop & Edit Profile Picture
                    </>
                  ) : (
                    <>
                      <Camera size={18} className="text-primary-600" />
                      Change Profile Picture
                    </>
                  )}
                </h3>
                <p className="text-xs text-fg-muted mt-0.5">
                  {isCropping
                    ? 'Drag to pan, use slider to zoom, and rotate to fit your frame'
                    : 'Choose how you would like to set your avatar'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close profile picture modal"
                onClick={() => {
                  if (!isUploading) {
                    setIsAvatarModalOpen(false);
                    setIsCropping(false);
                    setCropImageSrc(null);
                  }
                }}
                className="p-1.5 text-fg-muted hover:text-fg hover:bg-surface-muted rounded-full transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            {/* If in Cropping Mode: Show Interactive Cropper directly */}
            {isCropping && cropImageSrc ? (
              <div className="p-6 overflow-y-auto flex-1 flex flex-col items-center">
                <AvatarCropper
                  imageSrc={cropImageSrc}
                  onCropComplete={handleCropComplete}
                  onCancel={() => {
                    setIsCropping(false);
                    setCropImageSrc(null);
                  }}
                  isSaving={isUploading}
                />
              </div>
            ) : (
              <>
                {/* Modal Navigation Tabs */}
                <div className="flex border-b border-border-subtle px-6 bg-surface">
                  <button
                    type="button"
                    onClick={() => setAvatarModalTab('upload')}
                    className={`py-3 text-xs sm:text-sm font-semibold border-b-2 flex items-center gap-1.5 transition-colors ${
                      avatarModalTab === 'upload'
                        ? 'border-primary-600 text-primary-600'
                        : 'border-transparent text-fg-muted hover:text-fg'
                    }`}
                  >
                    <UploadCloud size={15} /> Upload Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => setAvatarModalTab('preset')}
                    className={`py-3 text-xs sm:text-sm font-semibold border-b-2 flex items-center gap-1.5 transition-colors ml-6 ${
                      avatarModalTab === 'preset'
                        ? 'border-primary-600 text-primary-600'
                        : 'border-transparent text-fg-muted hover:text-fg'
                    }`}
                  >
                    <Sparkles size={15} /> Curated Presets
                  </button>
                  <button
                    type="button"
                    onClick={() => setAvatarModalTab('url')}
                    className={`py-3 text-xs sm:text-sm font-semibold border-b-2 flex items-center gap-1.5 transition-colors ml-6 ${
                      avatarModalTab === 'url'
                        ? 'border-primary-600 text-primary-600'
                        : 'border-transparent text-fg-muted hover:text-fg'
                    }`}
                  >
                    <Link2 size={15} /> Web Link (URL)
                  </button>
                </div>

                {/* Modal Tab Content */}
                <div className="p-6 overflow-y-auto flex-1 space-y-4">
                  {/* TAB 1: UPLOAD */}
                  {avatarModalTab === 'upload' && (
                    <div className="space-y-4">
                      <input
                        type="file"
                        ref={fileInputRef}
                        onChange={(e) => {
                          if (e.target.files && e.target.files[0]) {
                            processSelectedFile(e.target.files[0]);
                          }
                        }}
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="hidden"
                      />

                      <button
                        type="button"
                        onDragEnter={handleDrag}
                        onDragOver={handleDrag}
                        onDragLeave={handleDrag}
                        onDrop={handleDrop}
                        onClick={() => fileInputRef.current?.click()}
                        className={`w-full border-2 border-dashed rounded-3xl p-10 text-center cursor-pointer transition-all flex flex-col items-center justify-center gap-3.5 focus:outline-none focus:ring-2 focus:ring-primary-500 ${
                          dragActive
                            ? 'border-primary-500 bg-primary-50/50 dark:bg-primary-950/40 scale-[0.99]'
                            : 'border-border-subtle hover:border-primary-400 dark:hover:border-primary-500 bg-surface-muted hover:bg-surface-muted'
                        }`}
                      >
                        <div className="w-16 h-16 rounded-2xl bg-primary-100 dark:bg-primary-950/60 text-primary-600 dark:text-primary-400 flex items-center justify-center shadow-sm">
                          <UploadCloud size={32} />
                        </div>
                        <div>
                          <p className="text-base font-bold text-fg">
                            Click to upload or drag & drop photo
                          </p>
                          <p className="text-xs text-fg-muted mt-1">
                            JPG, PNG, WEBP, or GIF up to 5MB
                          </p>
                        </div>
                        <span className="btn-secondary btn-sm text-xs mt-1">
                          Select Photo
                        </span>
                      </button>

                      {currentAvatar && (
                        <div className="flex justify-center">
                          <button
                            type="button"
                            onClick={() => {
                              setCropImageSrc(currentAvatar);
                              setIsCropping(true);
                            }}
                            className="btn-secondary btn-sm text-xs flex items-center gap-1.5"
                          >
                            <Crop size={13} /> Crop Current Photo
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 2: CURATED PRESETS */}
                  {avatarModalTab === 'preset' && (
                    <div className="space-y-4">
                      <p className="text-xs text-fg-muted">
                        Select an avatar preset:
                      </p>
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 max-h-72 overflow-y-auto pr-1">
                        {AVATAR_PRESETS.map((preset) => {
                          const isSelected = selectedPreset === preset.url;
                          return (
                            <button
                              type="button"
                              key={preset.id}
                              aria-pressed={isSelected}
                              onClick={() => setSelectedPreset(preset.url)}
                              className={`relative group rounded-2xl overflow-hidden cursor-pointer ring-2 transition-all p-1 text-center focus:outline-none focus:ring-primary-500 ${
                                isSelected
                                  ? 'ring-primary-600 bg-primary-50/50 dark:bg-primary-950/40 shadow-md scale-95'
                                  : 'ring-slate-200 dark:ring-slate-700 hover:ring-primary-300 dark:hover:ring-primary-500 hover:shadow-sm'
                              }`}
                            >
                              <div className="aspect-square rounded-xl overflow-hidden bg-surface-muted">
                                <img
                                  src={preset.url}
                                  alt={preset.label}
                                  className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300"
                                />
                              </div>
                              {isSelected && (
                                <div className="absolute top-2 right-2 w-5 h-5 bg-primary-600 text-white rounded-full flex items-center justify-center shadow">
                                  <Check size={12} strokeWidth={3} />
                                </div>
                              )}
                              <p className="text-[10px] text-fg-muted font-medium text-center mt-1 truncate">
                                {preset.label}
                              </p>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex justify-end gap-2.5 pt-2">
                        <button
                          type="button"
                          disabled={!selectedPreset || isUploading}
                          onClick={() => {
                            if (selectedPreset) {
                              setCropImageSrc(selectedPreset);
                              setIsCropping(true);
                            }
                          }}
                          className="btn-secondary btn-sm flex items-center gap-1.5"
                        >
                          <Crop size={14} /> Crop & Adjust
                        </button>
                        <button
                          type="button"
                          disabled={!selectedPreset || isUploading}
                          onClick={() => selectedPreset && handleApplyPreset(selectedPreset)}
                          className="btn-primary btn-sm flex items-center gap-1.5"
                        >
                          {isUploading ? (
                            <>
                              <RefreshCw size={14} className="animate-spin" /> Applying...
                            </>
                          ) : (
                            <>
                              <Check size={14} /> Apply Avatar
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* TAB 3: CUSTOM URL */}
                  {avatarModalTab === 'url' && (
                    <div className="space-y-4">
                      <div>
                        <label className="text-xs font-semibold text-fg block mb-1">
                          Direct Image Web Address
                        </label>
                        <input
                          value={customUrlInput}
                          onChange={(e) => setCustomUrlInput(e.target.value)}
                          placeholder="https://images.unsplash.com/photo-..."
                          className="input text-sm"
                        />
                        <p className="text-[11px] text-fg-muted mt-1">
                          Make sure the link points directly to an image (.jpg, .png, etc.)
                        </p>
                      </div>

                      {customUrlInput.trim() && (
                        <div className="flex items-center gap-4 p-4 bg-surface-muted rounded-2xl border border-border-subtle">
                          <div className="w-16 h-16 rounded-xl overflow-hidden ring-2 ring-gray-200 dark:ring-slate-700 bg-surface flex-shrink-0">
                            <img
                              src={customUrlInput}
                              alt="URL Preview"
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                (e.target as HTMLElement).setAttribute(
                                  'src',
                                  'https://placehold.co/100x100?text=Invalid+Image'
                                );
                              }}
                            />
                          </div>
                          <div>
                            <p className="text-xs font-bold text-fg">Preview</p>
                            <p className="text-[11px] text-fg-muted">
                              Image loaded from the web URL provided.
                            </p>
                          </div>
                        </div>
                      )}

                      <div className="flex justify-end gap-2.5 pt-2">
                        <button
                          type="button"
                          disabled={!customUrlInput.trim() || isUploading}
                          onClick={() => {
                            if (customUrlInput.trim()) {
                              setCropImageSrc(customUrlInput.trim());
                              setIsCropping(true);
                            }
                          }}
                          className="btn-secondary btn-sm flex items-center gap-1.5"
                        >
                          <Crop size={14} /> Crop & Adjust
                        </button>
                        <button
                          type="button"
                          disabled={!customUrlInput.trim() || isUploading}
                          onClick={handleApplyCustomUrl}
                          className="btn-primary btn-sm flex items-center gap-1.5"
                        >
                          {isUploading ? (
                            <>
                              <RefreshCw size={14} className="animate-spin" /> Saving...
                            </>
                          ) : (
                            <>
                              <Check size={14} /> Apply Directly
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Modal Footer with Remove Avatar option */}
                <div className="px-6 py-3.5 border-t border-border-subtle bg-surface-muted flex items-center justify-between">
                  <div>
                    {currentAvatar ? (
                      <button
                        type="button"
                        disabled={isUploading}
                        onClick={handleRemoveAvatar}
                        className="text-xs font-semibold text-red-600 hover:text-red-700 flex items-center gap-1.5 p-1 rounded hover:bg-red-50 transition-colors"
                      >
                        <Trash2 size={14} /> Remove Current Picture
                      </button>
                    ) : (
                      <span className="text-xs text-fg-muted">Currently using monogram avatar</span>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={isUploading}
                    onClick={() => {
                      setIsAvatarModalOpen(false);
                      setIsCropping(false);
                      setCropImageSrc(null);
                    }}
                    className="btn-secondary btn-sm"
                  >
                    Close
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Profile Picture Fullscreen Viewer Modal */}
      <ProfilePictureViewerModal
        isOpen={isViewerOpen}
        onClose={() => setIsViewerOpen(false)}
        imageUrl={getMediaUrl(currentAvatar)}
        userName={profileUser?.sellerProfile?.displayName || profileUser?.name || 'User'}
        userRole={profileUser?.isAdmin ? 'Admin' : (isSeller ? 'Freelancer' : 'Buyer')}
        isOwnProfile={true}
        onEditAvatar={() => {
          setSelectedPreset(null);
          setIsCropping(false);
          setCropImageSrc(null);
          setIsAvatarModalOpen(true);
        }}
      />
    </>
  );
}
