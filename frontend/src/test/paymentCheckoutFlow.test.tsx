import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import JobDetailPage from '../pages/JobDetailPage';
import MessagesPage from '../pages/MessagesPage';
import { jobsApi, messagingApi } from '@/api';
import { useAuthStore, useUIStore } from '@/store';

vi.mock('@/api', () => ({
  jobsApi: {
    getByIdOrSlug: vi.fn(),
    getProposals: vi.fn(),
    getMyProposals: vi.fn(),
    hire: vi.fn(),
    submitProposal: vi.fn(),
    updateProposalStatus: vi.fn(),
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

function createQueryWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return client;
}

describe('Pending-payment escrow checkout modal flows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: { id: 10, name: 'Buyer User', email: 'buyer@test.local', isAdmin: false } as never,
      isAuthenticated: true,
    });
    useUIStore.setState({ darkMode: false } as never);
  });

  it('opens StripeEscrowCheckoutModal on JobDetailPage when hire returns pending_payment order', async () => {
    vi.mocked(jobsApi.getByIdOrSlug).mockResolvedValue({
      data: {
        data: {
          id: 5,
          slug: 'spring-security-hardening',
          title: 'Spring Security Hardening',
          description: 'Need backend engineer',
          budgetAmount: 50000,
          currency: 'usd',
          status: 'OPEN',
          proposalsCount: 1,
          client: { id: 10, name: 'Buyer User', email: 'buyer@test.local' },
          skills: ['Java'],
        },
      },
    } as never);
    vi.mocked(jobsApi.getProposals).mockResolvedValue({
      data: {
        data: [
          {
            id: 22,
            bidAmount: 25000,
            currency: 'usd',
            deliveryDays: 5,
            coverLetter: 'Ready to start',
            status: 'SUBMITTED',
            createdAt: '2026-12-18T10:00:00Z',
            freelancer: { id: 20, name: 'Seller Pro' },
          },
        ],
      },
    } as never);
    vi.mocked(jobsApi.hire).mockResolvedValue({
      data: {
        data: {
          id: 901,
          orderNumber: 'MF-901',
          status: 'pending_payment',
          amountTotal: 25000,
          platformFeeAmount: 2500,
          sellerPayoutAmount: 22500,
          currency: 'usd',
        },
      },
    } as never);

    const client = createQueryWrapper();
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/jobs/spring-security-hardening']}>
          <Routes>
            <Route path="/jobs/:slug" element={<JobDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const proposalsTab = await screen.findByRole('button', { name: /Incoming Proposals/i });
    await userEvent.click(proposalsTab);

    const hireBtn = await screen.findByRole('button', { name: /Hire & Fund Escrow/i });
    await userEvent.click(hireBtn);

    await waitFor(() => {
      expect(screen.getByText(/Stripe Escrow Checkout/i)).toBeInTheDocument();
      expect(screen.getByText(/Escrow Checkout: Spring Security Hardening/i)).toBeInTheDocument();
      expect(screen.getAllByText('$250.00').length).toBeGreaterThanOrEqual(1);
    });
  });

  it('opens StripeEscrowCheckoutModal on MessagesPage when acceptCustomOffer returns awaiting_payment offer', async () => {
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
            id: 33,
            conversationId: 77,
            sellerId: 20,
            sellerName: 'Seller Pro',
            buyerId: 10,
            buyerName: 'Buyer User',
            title: 'Custom Security Review',
            description: 'Full audit',
            priceAmount: 18000,
            currency: 'usd',
            deliveryDays: 4,
            status: 'pending',
            createdAt: '2026-12-18T10:00:00Z',
          },
        ],
      },
    } as never);
    vi.mocked(messagingApi.acceptCustomOffer).mockResolvedValue({
      data: {
        data: {
          id: 33,
          title: 'Custom Security Review',
          priceAmount: 18000,
          currency: 'usd',
          status: 'awaiting_payment',
          orderId: 902,
          orderStatus: 'pending_payment',
        },
      },
    } as never);

    const client = createQueryWrapper();
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/messages?conversationId=77']}>
          <Routes>
            <Route path="/messages" element={<MessagesPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const acceptBtn = await screen.findByRole('button', { name: /Accept & Start Project/i });
    await userEvent.click(acceptBtn);

    await waitFor(() => {
      expect(screen.getByText(/Stripe Escrow Checkout/i)).toBeInTheDocument();
      expect(screen.getByText(/Custom Offer: Custom Security Review/i)).toBeInTheDocument();
      expect(screen.getAllByText('$180.00').length).toBeGreaterThanOrEqual(1);
    });
  });
});
