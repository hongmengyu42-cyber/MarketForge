import { QueryErrorState } from '@/components/ui';
import { formatDate, getInitials } from '@/utils';
import { Users } from 'lucide-react';
import type { AdminDashboardContext } from './useAdminDashboard';

export default function AdminUsersTab({ ctx }: { ctx: AdminDashboardContext }) {
  const {
    activeTab,
    userSearch,
    setUserSearch,
    userRoleFilter,
    setUserRoleFilter,
    usersLoading,
    usersError,
    refetchUsers,
    users,
    toggleRoleMutation,
  } = ctx;

  return (
    <>
      {activeTab === 'users' && (
        <div className="card p-6 space-y-6">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-b border-border-subtle pb-4">
            <h2 className="text-lg font-bold text-fg flex items-center gap-2">
              <Users size={20} className="text-primary-600 dark:text-primary-400" /> Platform User Directory
            </h2>

            <div className="flex items-center gap-3 w-full sm:w-auto">
              <input
                aria-label="Search user name or email"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search user name or email..."
                className="input text-xs py-1.5 max-w-xs"
              />
              <select
                aria-label="Filter users by role"
                value={userRoleFilter}
                onChange={(e) => setUserRoleFilter(e.target.value)}
                className="input text-xs py-1.5 w-auto"
              >
                <option value="all">All Roles</option>
                <option value="admin">Admins Only</option>
              </select>
            </div>
          </div>

          {usersLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-12 bg-surface-muted rounded-lg animate-pulse" />
              ))}
            </div>
          ) : usersError ? (
            <QueryErrorState
              title="Unable to load users"
              description="The user directory could not be loaded right now."
              onRetry={() => refetchUsers()}
            />
          ) : users.length === 0 ? (
            <div className="py-12 text-center space-y-1">
              <p className="text-sm font-semibold text-fg">No users found</p>
              <p className="text-xs text-fg-muted">Try adjusting your search or role filter.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border-subtle text-fg-muted font-semibold uppercase tracking-wider">
                    <th className="pb-3">User</th>
                    <th className="pb-3">Email</th>
                    <th className="pb-3">Roles</th>
                    <th className="pb-3">Risk Score</th>
                    <th className="pb-3">Joined</th>
                    <th className="pb-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-surface-muted dark:hover:bg-slate-800/40">
                      <td className="py-3">
                        <div className="flex items-center gap-2">
                          <div className="avatar w-7 h-7 text-[10px]">
                            {getInitials(u.name)}
                          </div>
                          <span className="font-semibold text-fg">{u.name}</span>
                        </div>
                      </td>
                      <td className="py-3 text-fg-muted">{u.email}</td>
                      <td className="py-3">
                        <div className="flex items-center gap-1.5">
                          {u.isAdmin && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200/50 dark:border-purple-800/40">
                              Admin
                            </span>
                          )}
                          {u.isSeller && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/50 dark:border-blue-800/40">
                              Seller
                            </span>
                          )}
                          {!u.isAdmin && !u.isSeller && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-surface-muted text-fg-muted border border-border-subtle">
                              Buyer
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3">
                        <span
                          className={`font-semibold ${
                            u.riskScore > 50 ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-emerald-400'
                          }`}
                        >
                          {u.riskScore || 0}/100
                        </span>
                      </td>
                      <td className="py-3 text-fg-muted">{formatDate(u.createdAt)}</td>
                      <td className="py-3 text-right space-x-2">
                        <button type="button"
                          onClick={() => toggleRoleMutation.mutate({ userId: u.id, role: 'admin' })}
                          className="btn-secondary btn-sm text-[11px] py-1"
                        >
                          {u.isAdmin ? 'Revoke Admin' : 'Make Admin'}
                        </button>
                        <button type="button"
                          onClick={() => toggleRoleMutation.mutate({ userId: u.id, role: 'seller' })}
                          className="btn-secondary btn-sm text-[11px] py-1"
                        >
                          Toggle Seller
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
    </>
  );
}
