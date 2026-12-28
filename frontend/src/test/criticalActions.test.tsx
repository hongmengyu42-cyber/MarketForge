import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import OrderWorkspacePage from '../pages/OrderWorkspacePage';
import OrdersPage from '../pages/OrdersPage';
import WalletPage from '../pages/WalletPage';
import MessagesPage from '../pages/MessagesPage';
import { ordersApi, reviewsApi, disputesApi, walletApi, messagingApi } from '@/api';
import { useAuthStore, useUIStore } from '@/store';

vi.mock('@/api', () => ({
  ordersApi: {
    getById: vi.fn(),
    getAll: vi.fn(),
    deliver: vi.fn(),
    requestRevision: vi.fn(),
    confirm: vi.fn(),
    cancel: vi.fn(),
    submitRequirements: vi.fn(),
    addMilestone: vi.fn(),
    approveMilestone: vi.fn(),
    deliverMilestone: vi.fn(),
    requestMilestoneRevision: vi.fn(),
  },
  reviewsApi: {
    getOrderStatus: vi.fn(),
    create: vi.fn(),
    respond: vi.fn(),
  },
  disputesApi: {
    create: vi.fn(),
  },
  vaultApi: {
    generateToken: vi.fn(),
  },
  walletApi: {
    getWallet: vi.fn(),
    getInvoice: vi.fn(),
    requestPayout: vi.fn(),
    connectStripe: vi.fn(),
  },
  messagingApi: {
    getConversations: vi.fn(),
    getMessages: vi.fn(),
    getCustomOffers: vi.fn(),
    acceptCustomOffer: vi.fn(),
    declineCustomOffer: vi.fn(),
    sendMessage: vi.fn(),
    createCustomOffer: vi.fn(),
    markAsRead: vi.fn(),
  },
  paymentsApi: {
    createPaymentIntent: vi.fn(),
    confirmPayment: vi.fn(),
  },
}));

vi.mock('@/services/websocket', () => ({
  wsService: {
    connect: vi.fn(),
    subscribe: vi.fn(() => vi.fn()),
    isConnected: vi.fn(() => false),
    send: vi.fn(),
  },
}));

vi.mock('react-hot-toast', () => {
  const fn = Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
  });
  return { default: fn };
});

function createClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function makeOrder(overrides: Record<string, unknown> = {}) {
  return {
    id: 42,
    orderNumber: 'MF-10042',
    status: 'in_progress',
    refundStatus: 'NONE',
    amountTotal: 25000,
    platformFeeAmount: 2500,
    sellerPayoutAmount: 22500,
    currency: 'usd',
    createdAt: '2026-12-10T10:00:00Z',
    expectedDeliveryAt: '2026-12-30T10:00:00Z',
    buyer: { id: 10, name: 'Buyer User', email: 'buyer@test.local' },
    seller: { id: 20, name: 'Seller Pro', email: 'seller@test.local' },
    listing: { id: 5, title: 'React Audit Package', slug: 'react-audit-package' },
    deliveries: [],
    milestones: [],
    ...overrides,
  };
}

describe('Phase 7 critical action flows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: { id: 10, name: 'Buyer User', email: 'buyer@test.local', isAdmin: false } as never,
      isAuthenticated: true,
    });
    useUIStore.setState({ darkMode: false } as never);
    vi.mocked(reviewsApi.getOrderStatus).mockResolvedValue({
      data: { data: { buyerSubmitted: false, sellerSubmitted: false, revealed: false } },
    } as never);
  });

  it('OrderWorkspacePage: seller can deliver work with release notes and URL', async () => {
    useAuthStore.setState({
      user: { id: 20, name: 'Seller Pro', email: 'seller@test.local', isAdmin: false } as never,
      isAuthenticated: true,
    });
    vi.mocked(ordersApi.getById).mockResolvedValue({ data: { data: makeOrder() } } as never);
    vi.mocked(ordersApi.deliver).mockResolvedValue({ data: { data: makeOrder({ status: 'delivered' }) } } as never);

    render(
      <QueryClientProvider client={createClient()}>
        <MemoryRouter initialEntries={['/orders/42']}>
          <Routes>
            <Route path="/orders/:id" element={<OrderWorkspacePage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const openDeliverBtn = await screen.findByRole('button', { name: /Deliver New Version/i });
    await userEvent.click(openDeliverBtn);

    await userEvent.type(
      screen.getByPlaceholderText(/Explain what has been completed/i),
      'Completed audit and PR fixes'
    );
    await userEvent.type(
      screen.getByPlaceholderText(/https:\/\/github\.com\/org\/repo/i),
      'https://github.com/example/audit-pr'
    );
    await userEvent.click(screen.getByRole('button', { name: /Submit Delivery/i }));

    await waitFor(() => {
      expect(ordersApi.deliver).toHaveBeenCalledWith(42, {
        notes: 'Completed audit and PR fixes',
        sourceUrl: 'https://github.com/example/audit-pr',
        attachments: undefined,
      });
    });
  });

  it('OrderWorkspacePage: buyer can approve delivered order and release funds', async () => {
    vi.mocked(ordersApi.getById).mockResolvedValue({
      data: { data: makeOrder({ status: 'delivered' }) },
    } as never);
    vi.mocked(ordersApi.confirm).mockResolvedValue({
      data: { data: makeOrder({ status: 'released' }) },
    } as never);

    render(
      <QueryClientProvider client={createClient()}>
        <MemoryRouter initialEntries={['/orders/42']}>
          <Routes>
            <Route path="/orders/:id" element={<OrderWorkspacePage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const approveBtn = await screen.findByRole('button', { name: /Approve & Release Funds/i });
    await userEvent.click(approveBtn);

    await waitFor(() => {
      expect(ordersApi.confirm).toHaveBeenCalledWith(42);
    });
  });

  it('OrderWorkspacePage: buyer can request a revision on a delivered order', async () => {
    vi.mocked(ordersApi.getById).mockResolvedValue({
      data: { data: makeOrder({ status: 'delivered' }) },
    } as never);
    vi.mocked(ordersApi.requestRevision).mockResolvedValue({
      data: { data: makeOrder({ status: 'revision_requested' }) },
    } as never);

    render(
      <QueryClientProvider client={createClient()}>
        <MemoryRouter initialEntries={['/orders/42']}>
          <Routes>
            <Route path="/orders/:id" element={<OrderWorkspacePage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const revisionBtn = await screen.findByRole('button', { name: /Request Revision/i });
    await userEvent.click(revisionBtn);

    await userEvent.type(
      screen.getByPlaceholderText(/List bullet points of what needs to be changed/i),
      'Please add unit tests for the edge case'
    );
    await userEvent.click(screen.getByRole('button', { name: /Send Revision Request/i }));

    await waitFor(() => {
      expect(ordersApi.requestRevision).toHaveBeenCalledWith(42, {
        reason: 'Missing Requirements',
        notes: 'Please add unit tests for the edge case',
      });
    });
  });

  it('OrderWorkspacePage: buyer can open a formal dispute and navigates to dispute room', async () => {
    vi.mocked(ordersApi.getById).mockResolvedValue({
      data: { data: makeOrder({ status: 'in_progress' }) },
    } as never);
    vi.mocked(disputesApi.create).mockResolvedValue({ data: { data: { id: 7 } } } as never);

    render(
      <QueryClientProvider client={createClient()}>
        <MemoryRouter initialEntries={['/orders/42']}>
          <Routes>
            <Route path="/orders/:id" element={<OrderWorkspacePage />} />
            <Route path="/orders/:id/dispute" element={<div>Dispute Room Loaded</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const openDisputeBtn = await screen.findByRole('button', { name: /Open Project Dispute/i });
    await userEvent.click(openDisputeBtn);

    await userEvent.type(
      screen.getByPlaceholderText(/Describe what occurred/i),
      'Deliverable has not arrived after deadline'
    );
    await userEvent.click(screen.getByRole('button', { name: /Submit Dispute/i }));

    await waitFor(() => {
      expect(disputesApi.create).toHaveBeenCalledWith({
        orderId: 42,
        reason: 'non_delivery',
        description: 'Deliverable has not arrived after deadline',
      });
      expect(screen.getByText('Dispute Room Loaded')).toBeInTheDocument();
    });
  });

  it('OrdersPage: buyer can cancel an eligible order after confirming', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.mocked(ordersApi.getAll).mockResolvedValue({
      data: { data: { content: [makeOrder({ id: 55, orderNumber: 'MF-10055', status: 'pending_payment' })] } },
    } as never);
    vi.mocked(ordersApi.cancel).mockResolvedValue({ data: { data: {} } } as never);

    render(
      <QueryClientProvider client={createClient()}>
        <MemoryRouter initialEntries={['/orders']}>
          <Routes>
            <Route path="/orders" element={<OrdersPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const cancelBtn = await screen.findByRole('button', { name: /Cancel Order/i });
    await userEvent.click(cancelBtn);

    await waitFor(() => {
      expect(confirmSpy).toHaveBeenCalled();
      expect(ordersApi.cancel).toHaveBeenCalledWith(55);
    });
    confirmSpy.mockRestore();
  });

  it('WalletPage: seller can withdraw available funds with strict minor-unit cents', async () => {
    vi.mocked(walletApi.getWallet).mockResolvedValue({
      data: {
        data: {
          availableBalance: 50000,
          pendingClearance: 0,
          inEscrow: 0,
          lifetimeEarnings: 50000,
          totalWithdrawn: 0,
          totalSpent: 0,
          stripeConnected: true,
          stripeAccountId: 'acct_test_123',
          defaultPayoutMethod: 'STRIPE_CONNECT',
          transactions: [],
          payoutRequests: [],
        },
      },
    } as never);
    vi.mocked(walletApi.requestPayout).mockResolvedValue({
      data: { message: 'Withdrawal initiated successfully!' },
    } as never);

    render(
      <QueryClientProvider client={createClient()}>
        <MemoryRouter initialEntries={['/wallet']}>
          <Routes>
            <Route path="/wallet" element={<WalletPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const withdrawBtn = await screen.findByRole('button', { name: /Withdraw Funds/i });
    await userEvent.click(withdrawBtn);

    const amountInput = await screen.findByPlaceholderText('0.00');
    await userEvent.type(amountInput, '125.50');
    await userEvent.click(screen.getByRole('button', { name: /Confirm Withdrawal/i }));

    await waitFor(() => {
      expect(walletApi.requestPayout).toHaveBeenCalledWith({
        amount: 12550,
        payoutMethod: 'STRIPE_CONNECT',
        destinationDetails: 'acct_test_123',
      });
    });
  });

  it('MessagesPage: user can send a message and decline a pending custom offer', async () => {
    vi.mocked(messagingApi.getConversations).mockResolvedValue({
      data: {
        data: [
          {
            id: 77,
            otherUserName: 'Seller Pro',
            otherUserRole: 'Freelancer',
            unreadCount: 0,
          },
        ],
      },
    } as never);
    vi.mocked(messagingApi.getMessages).mockResolvedValue({ data: { data: [] } } as never);
    vi.mocked(messagingApi.getCustomOffers).mockResolvedValue({
      data: {
        data: [
          {
            id: 88,
            conversationId: 77,
            sellerId: 20,
            sellerName: 'Seller Pro',
            buyerId: 10,
            buyerName: 'Buyer User',
            title: 'Optional Addon',
            description: 'Extra audit pass',
            priceAmount: 15000,
            currency: 'usd',
            deliveryDays: 2,
            status: 'pending',
            createdAt: '2026-12-18T10:00:00Z',
          },
        ],
      },
    } as never);
    vi.mocked(messagingApi.sendMessage).mockResolvedValue({ data: { data: {} } } as never);
    vi.mocked(messagingApi.declineCustomOffer).mockResolvedValue({ data: { data: {} } } as never);

    render(
      <QueryClientProvider client={createClient()}>
        <MemoryRouter initialEntries={['/messages?conversationId=77']}>
          <Routes>
            <Route path="/messages" element={<MessagesPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const declineBtn = await screen.findByRole('button', { name: /^Decline$/i });
    await userEvent.click(declineBtn);

    await waitFor(() => {
      expect(messagingApi.declineCustomOffer).toHaveBeenCalledWith(88);
    });

    const msgInput = screen.getByPlaceholderText(/Type your message/i);
    await userEvent.type(msgInput, 'Can we discuss the timeline?');
    await userEvent.click(screen.getByTitle('Send message'));

    await waitFor(() => {
      expect(messagingApi.sendMessage).toHaveBeenCalledWith({
        conversationId: 77,
        body: 'Can we discuss the timeline?',
      });
    });
  });
});
