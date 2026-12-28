import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { walletApi } from '@/api';
import { useFeatureFlags } from '@/hooks/useFeatureFlags';
import { parseUsdInputToCentsStrict } from '@/utils';
import type { WalletData, WalletTransaction, InvoiceData } from '@/types';
import toast from 'react-hot-toast';
import { formatCurrency } from './walletFormatters';

export function useWallet() {
  const queryClient = useQueryClient();
  const featureFlags = useFeatureFlags();
  const [filterType, setFilterType] = useState<'ALL' | 'EARNINGS' | 'ESCROW' | 'WITHDRAWAL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals state
  const [isWithdrawModalOpen, setIsWithdrawModalOpen] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawMethod, setWithdrawMethod] = useState<'STRIPE_CONNECT' | 'BANK_TRANSFER' | 'PAYPAL'>('STRIPE_CONNECT');
  const [destinationDetails, setDestinationDetails] = useState('');

  const [isStripeModalOpen, setIsStripeModalOpen] = useState(false);
  const [customStripeId, setCustomStripeId] = useState('');

  const [activeInvoiceOrder, setActiveInvoiceOrder] = useState<number | null>(null);

  // Fetch wallet data
  const { data: walletResp, isLoading, isError, refetch } = useQuery({
    queryKey: ['wallet'],
    queryFn: () => walletApi.getWallet(),
  });

  const wallet: WalletData = walletResp?.data?.data || {
    availableBalance: 0,
    pendingClearance: 0,
    inEscrow: 0,
    lifetimeEarnings: 0,
    totalWithdrawn: 0,
    totalSpent: 0,
    stripeConnected: false,
    stripeAccountId: undefined,
    defaultPayoutMethod: 'STRIPE_CONNECT',
    transactions: [],
    payoutRequests: [],
  };

  // Fetch invoice details when activeInvoiceOrder is set
  const { data: invoiceResp, isLoading: isInvoiceLoading } = useQuery({
    queryKey: ['invoice', activeInvoiceOrder],
    queryFn: () => walletApi.getInvoice(activeInvoiceOrder!),
    enabled: activeInvoiceOrder != null,
  });
  const invoice: InvoiceData | undefined = invoiceResp?.data?.data;

  // Mutations
  const payoutMutation = useMutation({
    mutationFn: (data: { amount: number; payoutMethod: string; destinationDetails?: string }) =>
      walletApi.requestPayout(data),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['wallet'] });
      toast.success(res?.data?.message || 'Withdrawal initiated successfully!');
      setIsWithdrawModalOpen(false);
      setWithdrawAmount('');
      setDestinationDetails('');
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Withdrawal request failed';
      toast.error(msg);
    },
  });

  const stripeConnectMutation = useMutation({
    mutationFn: (accountId?: string) => walletApi.connectStripe(accountId),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['wallet'] });
      toast.success(res?.data?.message || 'Stripe account linked successfully!');
      setIsStripeModalOpen(false);
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to connect Stripe account';
      toast.error(msg);
    },
  });

  const handleWithdrawSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let amountCents: number;
    try {
      amountCents = parseUsdInputToCentsStrict(withdrawAmount);
    } catch (err) {
      toast.error((err as Error).message);
      return;
    }
    if (amountCents <= 0) {
      toast.error('Please enter a valid amount.');
      return;
    }
    if (amountCents < 1000) {
      toast.error('Minimum withdrawal is $10.00');
      return;
    }
    if (amountCents > wallet.availableBalance) {
      toast.error(`Amount exceeds your available balance of ${formatCurrency(wallet.availableBalance)}`);
      return;
    }
    payoutMutation.mutate({
      amount: amountCents,
      payoutMethod: withdrawMethod,
      destinationDetails: destinationDetails || (withdrawMethod === 'STRIPE_CONNECT' ? wallet.stripeAccountId : undefined),
    });
  };

  const handleSetQuickPercentage = (percent: number) => {
    const calculatedCents = Math.floor((wallet.availableBalance * percent) / 100);
    setWithdrawAmount((calculatedCents / 100).toFixed(2));
  };

  // Filtered transactions
  const filteredTransactions = (wallet.transactions || []).filter((tx: WalletTransaction) => {
    if (filterType === 'EARNINGS' && tx.type !== 'ESCROW_RELEASE' && tx.type !== 'MILESTONE_RELEASE') return false;
    if (filterType === 'ESCROW' && tx.type !== 'ESCROW_CAPTURE') return false;
    if (filterType === 'WITHDRAWAL' && tx.type !== 'WITHDRAWAL') return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchTitle = tx.title?.toLowerCase().includes(q);
      const matchOrder = tx.orderNumber?.toLowerCase().includes(q);
      const matchId = tx.id?.toLowerCase().includes(q);
      return matchTitle || matchOrder || matchId;
    }
    return true;
  });

  return {
    featureFlags,
    filterType,
    setFilterType,
    searchQuery,
    setSearchQuery,
    isWithdrawModalOpen,
    setIsWithdrawModalOpen,
    withdrawAmount,
    setWithdrawAmount,
    withdrawMethod,
    setWithdrawMethod,
    destinationDetails,
    setDestinationDetails,
    isStripeModalOpen,
    setIsStripeModalOpen,
    customStripeId,
    setCustomStripeId,
    activeInvoiceOrder,
    setActiveInvoiceOrder,
    isLoading,
    isError,
    refetch,
    wallet,
    invoice,
    isInvoiceLoading,
    payoutMutation,
    stripeConnectMutation,
    handleWithdrawSubmit,
    handleSetQuickPercentage,
    filteredTransactions,
  };
}

export type WalletContext = ReturnType<typeof useWallet>;
