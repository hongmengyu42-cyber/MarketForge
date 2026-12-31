import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import AdminOverviewTab from '@/pages/admin/AdminOverviewTab';
import AdminOrdersTab from '@/pages/admin/AdminOrdersTab';
import AdminPayoutsTab from '@/pages/admin/AdminPayoutsTab';
import AdminDisputesTab from '@/pages/admin/AdminDisputesTab';
import AdminDisputeResolveModal from '@/pages/admin/AdminDisputeResolveModal';
import DisputeResolutionPage from '@/pages/DisputeResolutionPage';
import WalletPage from '@/pages/WalletPage';
import { disputesApi, walletApi } from '@/api';
import { useAuthStore } from '@/store';

vi.mock('@/api', () => ({
  disputesApi: {
    getById: vi.fn(),
    getByOrderId: vi.fn(),
    postMessage: vi.fn(),
    createSettlementOffer: vi.fn(),
    respondToSettlementOffer: vi.fn(),
  },
  walletApi: {
    getWallet: vi.fn(),
    getInvoice: vi.fn(),
    requestPayout: vi.fn(),
    connectStripe: vi.fn(),
    getStripeConnectLink: vi.fn(),
  },
  configApi: {
    getFeatures: vi.fn().mockResolvedValue({ data: { data: {} } }),
  },
}));

describe('Batch 2 Money, Admin, Dispute & Wallet Regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('C10: AdminOverviewTab formats minor-unit cents as USD dollars instead of 100x raw numbers', () => {
    render(
      <AdminOverviewTab
        ctx={
          {
            activeTab: 'overview',
            statsLoading: false,
            stats: {
              totalRevenue: 12500, // $125.00
              activeOrders: 2,
              totalOrders: 5,
              activeListings: 8,
              totalListings: 10,
              openDisputes: 0,
              ledgerAccounts: [
                { code: '2005_ESCROW_LIABILITY', name: 'Escrow Liability', type: 'LIABILITY', balance: 25000 },
              ],
              recentLedgerEntries: [
                {
                  id: 91,
                  accountCode: '4010_PLATFORM_REVENUE',
                  entryType: 'CREDIT',
                  amount: 1250,
                  description: 'Platform fee',
                  createdAt: '2026-12-01T10:00:00Z',
                },
              ],
            },
            analytics: null,
          } as never
        }
      />
    );

    expect(screen.getByText('$125.00')).toBeInTheDocument();
    expect(screen.getByText('$250.00')).toBeInTheDocument();
    expect(screen.getByText('$12.50')).toBeInTheDocument();
  });

  it('C9: AdminOrdersTab handles lowercase backend statuses and exposes valid Complete/Refund/Cancel actions', () => {
    const setPendingOrderAction = vi.fn();
    render(
      <AdminOrdersTab
        ctx={
          {
            activeTab: 'orders',
            orderStatusFilter: '',
            setOrderStatusFilter: vi.fn(),
            orderSearch: '',
            setOrderSearch: vi.fn(),
            ordersQuery: {
              isLoading: false,
              isError: false,
              refetch: vi.fn(),
              data: [
                { id: 1, orderNumber: 'MF-DEL', amountTotal: 5000, status: 'delivered', refundStatus: 'NONE' },
                { id: 2, orderNumber: 'MF-REL', amountTotal: 5000, status: 'released', refundStatus: 'NONE' },
              ],
            },
            setOrderActionReason: vi.fn(),
            setPendingOrderAction,
          } as never
        }
      />
    );

    const rows = screen.getAllByRole('row');
    const deliveredRow = rows.find((r) => r.textContent?.includes('#MF-DEL'))!;
    const releasedRow = rows.find((r) => r.textContent?.includes('#MF-REL'))!;

    expect(within(deliveredRow).getByRole('button', { name: 'Complete' })).toBeInTheDocument();
    expect(within(deliveredRow).getByRole('button', { name: 'Refund' })).toBeInTheDocument();
    expect(within(deliveredRow).queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();

    // Terminal released order must not show Cancel, Complete, or Refund
    expect(within(releasedRow).queryByRole('button')).not.toBeInTheDocument();
  });

  it('C11: Clicking Cancel on Admin Payout Rejection prompt aborts the rejection mutation', async () => {
    const mutate = vi.fn();
    vi.spyOn(window, 'prompt').mockReturnValueOnce(null);

    render(
      <AdminPayoutsTab
        ctx={
          {
            activeTab: 'payouts',
            payoutFilter: 'ALL',
            setPayoutFilter: vi.fn(),
            payoutsQuery: { isLoading: false, isError: false, refetch: vi.fn() },
            payouts: [
              {
                id: 77,
                userName: 'Maya Seller',
                userEmail: 'maya@marketforge.dev',
                amount: 10000,
                payoutMethod: 'STRIPE_CONNECT',
                status: 'PENDING',
                createdAt: '2026-12-01T10:00:00Z',
              },
            ],
            payoutActionMutation: { isPending: false, mutate },
          } as never
        }
      />
    );

    await userEvent.click(screen.getByRole('button', { name: 'Reject' }));
    expect(mutate).not.toHaveBeenCalled();
  });

  it('C8: AdminDisputesTab displays flat DisputeResponse fields and opens AdminDisputeResolveModal', async () => {
    let resolving: any = null;
    const dispute = {
      id: 301,
      orderId: 88,
      orderNumber: 'MF-8800',
      orderAmount: 40000,
      currency: 'usd',
      raisedByName: 'Alex Buyer',
      reason: 'Incomplete deliverables',
      status: 'under_review',
    };

    const { rerender } = render(
      <MemoryRouter>
        <AdminDisputesTab
          ctx={
            {
              activeTab: 'disputes',
              disputesLoading: false,
              disputesError: false,
              refetchDisputes: vi.fn(),
              disputes: [dispute],
              setResolvingDispute: (d: any) => {
                resolving = d;
              },
              setCustomBuyerRefund: vi.fn(),
              setCustomSellerPayout: vi.fn(),
            } as never
          }
        />
      </MemoryRouter>
    );

    expect(screen.getByText(/Order #MF-8800/)).toBeInTheDocument();
    expect(screen.getByText('Alex Buyer')).toBeInTheDocument();
    expect(screen.getByText(/Escrow Hold: \$400\.00/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Resolve & Settle Funds/i }));
    expect(resolving).toEqual(dispute);

    rerender(
      <MemoryRouter>
        <AdminDisputeResolveModal
          ctx={
            {
              resolvingDispute: resolving,
              setResolvingDispute: vi.fn(),
              verdict: 'refund_buyer',
              setVerdict: vi.fn(),
              rulingNotes: 'Scope missed',
              setRulingNotes: vi.fn(),
              customBuyerRefund: 200,
              setCustomBuyerRefund: vi.fn(),
              customSellerPayout: 200,
              setCustomSellerPayout: vi.fn(),
              resolveDisputeMutation: { isPending: false, mutate: vi.fn() },
              featureFlags: { customSplitDisputesEnabled: false },
            } as never
          }
        />
      </MemoryRouter>
    );

    expect(screen.getByRole('dialog', { name: /Arbitrate Dispute #301/i })).toBeInTheDocument();
    expect(screen.getByText('$400.00')).toBeInTheDocument();
  });

  it('M4: DisputeResolutionPage calls getByOrderId on /orders/:id/dispute and hides peer Accept/Decline from Admin', async () => {
    useAuthStore.getState().setAuth(
      {
        id: 999,
        name: 'Super Admin',
        email: 'admin@marketforge.dev',
        isAdmin: true,
        isSeller: false,
        riskScore: 0,
        isFlaggedForReview: false,
        createdAt: new Date().toISOString(),
      },
      'admin-jwt'
    );

    vi.mocked(disputesApi.getByOrderId).mockResolvedValueOnce({
      data: {
        data: {
          id: 19,
          orderId: 5,
          orderNumber: 'MF-0005',
          orderAmount: 20000,
          currency: 'usd',
          orderRefundStatus: 'NONE',
          buyerId: 10,
          buyerName: 'Buyer One',
          sellerId: 20,
          sellerName: 'Seller Two',
          raisedById: 10,
          raisedByName: 'Buyer One',
          reason: 'Scope mismatch',
          status: 'open',
          refundAmount: 0,
          releaseAmount: 0,
          createdAt: '2026-12-01T09:00:00Z',
          messages: [],
          settlementOffers: [
            {
              id: 7,
              disputeId: 19,
              proposedById: 10,
              proposedByName: 'Buyer One',
              proposedByRole: 'BUYER',
              refundAmount: 10000,
              releaseAmount: 10000,
              status: 'PENDING',
              createdAt: '2026-12-01T10:00:00Z',
            },
          ],
        },
      },
    } as never);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/orders/5/dispute']}>
          <Routes>
            <Route path="/orders/:id/dispute" element={<DisputeResolutionPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByText(/Active Settlement Offer Proposed by Buyer One/i)).toBeInTheDocument();
    expect(disputesApi.getByOrderId).toHaveBeenCalledWith(5);
    expect(disputesApi.getById).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /Accept Settlement/i })).not.toBeInTheDocument();
  });

  it('M7: WalletPage does not render /orders/undefined for withdrawals and includes HELD_IN_ESCROW rows', async () => {
    vi.mocked(walletApi.getWallet).mockResolvedValueOnce({
      data: {
        data: {
          availableBalance: 20000,
          pendingClearance: 0,
          inEscrow: 15000,
          lifetimeEarnings: 35000,
          totalWithdrawn: 15000,
          totalSpent: 0,
          stripeConnected: true,
          stripeAccountId: 'acct_123',
          defaultPayoutMethod: 'STRIPE_CONNECT',
          transactions: [
            {
              id: 'PAYOUT-1',
              type: 'WITHDRAWAL',
              title: 'Payout Withdrawal (STRIPE CONNECT)',
              amount: -15000,
              status: 'COMPLETED',
              orderNumber: 'tr_payout_ref_001',
              orderId: undefined,
              date: '2026-12-01T10:00:00Z',
            },
            {
              id: 'TXN-MF-77-ESCROW',
              type: 'HELD_IN_ESCROW',
              title: 'Active Escrow: SaaS Dashboard',
              amount: 15000,
              status: 'HELD_IN_ESCROW',
              orderNumber: 'MF-77',
              orderId: 77,
              date: '2026-12-01T11:00:00Z',
            },
          ],
          payoutRequests: [],
        },
      },
    } as never);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <WalletPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByText(/Ref: tr_payout_ref_001/)).toBeInTheDocument();
    const links = screen.queryAllByRole('link');
    expect(links.some((l) => l.getAttribute('href')?.includes('undefined'))).toBe(false);

    await userEvent.click(screen.getByRole('button', { name: 'Escrow Holds' }));
    expect(screen.getByText('Active Escrow: SaaS Dashboard')).toBeInTheDocument();
    expect(screen.getByText('Escrow Hold')).toBeInTheDocument();
  });
});
