import { Lock, AlertCircle } from 'lucide-react';
import type { ProfileContext } from './useProfile';

export default function ProfileSecurityTab({ ctx }: { ctx: ProfileContext }) {
  const {
    activeTab,
    setActiveTab,
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    confirmPassword,
    setConfirmPassword,
    changePasswordMutation,
    handlePasswordSubmit,
  } = ctx;

  return (
    <>
      {activeTab === 'security' && (
        <div className="card p-6 sm:p-8 space-y-6 max-w-2xl">
          <div className="border-b pb-4">
            <h2 className="text-lg font-bold text-fg flex items-center gap-2">
              <Lock size={20} className="text-primary-600" /> Account Security & Password
            </h2>
            <p className="text-xs text-fg-muted mt-1">
              Keep your marketplace account secure with an updated password.
            </p>
          </div>

          <form onSubmit={handlePasswordSubmit} className="space-y-5">
            <div>
              <label className="label">Current Password</label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="input text-sm"
                placeholder="••••••••"
                required
              />
            </div>

            <div>
              <label className="label">New Password (min 8 characters)</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="input text-sm"
                placeholder="••••••••"
                required
              />
            </div>

            <div>
              <label className="label">Confirm New Password</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="input text-sm"
                placeholder="••••••••"
                required
              />
            </div>

            <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex gap-3 text-xs text-amber-800 dark:bg-amber-950/35 dark:text-amber-300 dark:border-amber-800/40">
              <AlertCircle size={18} className="flex-shrink-0 text-amber-600 mt-0.5" />
              <div>
                <p className="font-semibold">Security Best Practices</p>
                <p className="mt-0.5 text-amber-700 dark:text-amber-300">
                  Use at least 8 characters with a mix of letters, numbers, and symbols. Never share your password with anyone.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t">
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className="btn-secondary btn-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={changePasswordMutation.isPending}
                className="btn-primary btn-sm flex items-center gap-1.5"
              >
                <Lock size={15} />
                {changePasswordMutation.isPending ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
