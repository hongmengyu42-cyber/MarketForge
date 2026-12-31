import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { adminApi } from '@/api';
import { useFeatureFlags } from '@/hooks/useFeatureFlags';
import { useDebounce } from '@/hooks/useDebounce';
import toast from 'react-hot-toast';
import type { DashboardStats, Dispute, Listing, User, EmailLog, PayoutRequest } from '@/types';

export function useAdminDashboard() {
  const queryClient = useQueryClient();
  const featureFlags = useFeatureFlags();
  const [activeTab, setActiveTab] = useState<'overview' | 'users' | 'listings' | 'orders' | 'payouts' | 'disputes' | 'emails'>('overview');
  const [payoutFilter, setPayoutFilter] = useState<'ALL' | 'PENDING' | 'COMPLETED' | 'REJECTED'>('ALL');
  const [previewEmail, setPreviewEmail] = useState<EmailLog | null>(null);

  // Users filter state
  const [userSearch, setUserSearch] = useState('');
  const debouncedUserSearch = useDebounce(userSearch, 300);
  const [userRoleFilter, setUserRoleFilter] = useState<string>('all');

  // Dispute resolution state
  const [resolvingDispute, setResolvingDispute] = useState<Dispute | null>(null);
  const [verdict, setVerdict] = useState<string>('refund_buyer');
  const [rulingNotes, setRulingNotes] = useState<string>('');
  const [customBuyerRefund, setCustomBuyerRefund] = useState<number>(0);
  const [customSellerPayout, setCustomSellerPayout] = useState<number>(0);

  // Admin order action modal state (backend requires a non-blank reason)
  const [pendingOrderAction, setPendingOrderAction] = useState<{
    orderId: number;
    orderNumber: string;
    action: 'cancel' | 'complete' | 'force_refund';
  } | null>(null);
  const [orderActionReason, setOrderActionReason] = useState('');
  const [orderActionSubmitting, setOrderActionSubmitting] = useState(false);

  // 1. Dashboard Stats
  const { data: statsData, isLoading: statsLoading } = useQuery({
    queryKey: ['admin-stats'],
    queryFn: () => adminApi.getDashboardStats(),
  });
  const stats: DashboardStats = statsData?.data?.data || {
    totalUsers: 0,
    totalListings: 0,
    activeListings: 0,
    totalOrders: 0,
    activeOrders: 0,
    openDisputes: 0,
    totalRevenue: 0,
    ledgerAccounts: [],
    recentLedgerEntries: [],
    categoriesBreakdown: [],
  };

  // 2. Users Query
  const { data: usersData, isLoading: usersLoading, isError: usersError, refetch: refetchUsers } = useQuery({
    queryKey: ['admin-users', debouncedUserSearch, userRoleFilter],
    queryFn: () =>
      adminApi.getUsers({
        search: debouncedUserSearch.trim() || undefined,
        isAdmin: userRoleFilter === 'admin' ? true : undefined,
      }),
    enabled: activeTab === 'users',
  });
  const users: User[] = usersData?.data?.data?.content || [];

  // 3. Listings Query
  const { data: listingsData, isLoading: listingsLoading, isError: listingsError, refetch: refetchListings } = useQuery({
    queryKey: ['admin-listings'],
    queryFn: () => adminApi.getListings(),
    enabled: activeTab === 'listings',
  });
  const listings: Listing[] = listingsData?.data?.data?.content || [];

  // 4. Disputes Query
  const { data: disputesData, isLoading: disputesLoading, isError: disputesError, refetch: refetchDisputes } = useQuery({
    queryKey: ['admin-disputes'],
    queryFn: () => adminApi.getDisputes(),
    enabled: activeTab === 'disputes',
  });
  const disputes: Dispute[] = disputesData?.data?.data?.content || [];

  // 5. Emails Query (Sprint 5)
  const { data: emailsData, isLoading: emailsLoading, isError: emailsError, refetch: refetchEmails } = useQuery({
    queryKey: ['admin-emails'],
    queryFn: () => adminApi.getEmailLogs(),
    enabled: activeTab === 'emails',
    refetchInterval: 8000,
  });

  const ordersQuery = useQuery({
    queryKey: ['admin-orders'],
    queryFn: async () => {
      const r = await adminApi.getOrders({ size: 50 });
      return r.data?.data?.content ?? [];
    },
    enabled: activeTab === 'orders',
  });

  const payoutsQuery = useQuery({
    queryKey: ['admin-payouts'],
    queryFn: async () => {
      const r = await adminApi.getPayouts();
      return (r.data?.data ?? []) as PayoutRequest[];
    },
    enabled: activeTab === 'payouts',
    refetchInterval: 10000,
  });
  const payouts: PayoutRequest[] = payoutsQuery.data ?? [];

  const payoutActionMutation = useMutation({
    mutationFn: ({ id, action, notes }: { id: number; action: string; notes?: string }) =>
      adminApi.payoutAction(id, action, notes),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-payouts'] });
      queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
      toast.success('Payout action recorded successfully');
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Payout action failed';
      toast.error(msg);
    },
  });

  const analyticsQuery = useQuery({
    queryKey: ['admin-analytics'],
    queryFn: async () => {
      const r = await adminApi.getAnalytics();
      return r.data?.data;
    },
    enabled: activeTab === 'overview',
    refetchInterval: 15000,
  });
  const analytics = analyticsQuery.data;
  const emailLogs: EmailLog[] = emailsData?.data?.data?.content || [];

  // Mutations
  const toggleRoleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: number; role: string }) =>
      adminApi.toggleRole(userId, role),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      toast.success('User privileges updated');
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Update failed';
      toast.error(msg);
    },
  });

  const moderateListingMutation = useMutation({
    mutationFn: ({ id, action }: { id: number; action: string }) =>
      adminApi.moderateListing(id, action),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-listings'] });
      toast.success('Listing moderated');
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Action failed';
      toast.error(msg);
    },
  });

  const resolveDisputeMutation = useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: number;
      data: {
        verdict: string;
        rulingNotes: string;
        customBuyerRefundAmount?: number;
        customSellerPayoutAmount?: number;
      };
    }) => adminApi.resolveDispute(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-disputes'] });
      queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
      toast.success('Dispute resolved & ledger accounts settled');
      setResolvingDispute(null);
      setRulingNotes('');
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Resolution failed';
      toast.error(msg);
    },
  });

  return {
    featureFlags,
    activeTab,
    setActiveTab,
    payoutFilter,
    setPayoutFilter,
    previewEmail,
    setPreviewEmail,
    userSearch,
    setUserSearch,
    userRoleFilter,
    setUserRoleFilter,
    resolvingDispute,
    setResolvingDispute,
    verdict,
    setVerdict,
    rulingNotes,
    setRulingNotes,
    customBuyerRefund,
    setCustomBuyerRefund,
    customSellerPayout,
    setCustomSellerPayout,
    pendingOrderAction,
    setPendingOrderAction,
    orderActionReason,
    setOrderActionReason,
    orderActionSubmitting,
    setOrderActionSubmitting,
    statsLoading,
    stats,
    usersLoading,
    usersError,
    refetchUsers,
    users,
    listingsLoading,
    listingsError,
    refetchListings,
    listings,
    disputesLoading,
    disputesError,
    refetchDisputes,
    disputes,
    emailsLoading,
    emailsError,
    refetchEmails,
    ordersQuery,
    payoutsQuery,
    payouts,
    payoutActionMutation,
    analyticsQuery,
    analytics,
    emailLogs,
    toggleRoleMutation,
    moderateListingMutation,
    resolveDisputeMutation,
  };
}

export type AdminDashboardContext = ReturnType<typeof useAdminDashboard>;
