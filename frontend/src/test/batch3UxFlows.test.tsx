import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import VerifyEmailPage from '@/pages/VerifyEmailPage';
import ListingDetailPage from '@/pages/ListingDetailPage';
import SavedServicesPage from '@/pages/SavedServicesPage';
import MessagesPage from '@/pages/MessagesPage';
import { authApi, listingsApi, reviewsApi, favoritesApi, messagingApi } from '@/api';
import { useAuthStore } from '@/store';

let wsMessageCallback: ((msg: any) => void) | null = null;

vi.mock('@/services/websocket', () => ({
  wsService: {
    connect: vi.fn(),
    disconnect: vi.fn(),
    isConnected: vi.fn(() => true),
    onConnectionChange: vi.fn(() => vi.fn()),
    send: vi.fn(),
    subscribe: vi.fn((dest: string, cb: (msg: any) => void) => {
      if (dest === '/topic/conversations/10') {
        wsMessageCallback = cb;
      }
      return vi.fn();
    }),
  },
}));

vi.mock('@/api', () => ({
  authApi: {
    verifyEmail: vi.fn(),
    resendVerification: vi.fn(),
  },
  listingsApi: {
    getBySlug: vi.fn(),
  },
  reviewsApi: {
    getForListing: vi.fn().mockResolvedValue({ data: { data: { content: [] } } }),
  },
  ordersApi: {
    create: vi.fn(),
  },
  favoritesApi: {
    getAll: vi.fn(),
    remove: vi.fn(),
    toggle: vi.fn(),
  },
  messagingApi: {
    getConversations: vi.fn(),
    getMessages: vi.fn(),
    getCustomOffers: vi.fn().mockResolvedValue({ data: { data: [] } }),
    markAsRead: vi.fn().mockResolvedValue({}),
    sendMessage: vi.fn(),
    createCustomOffer: vi.fn(),
    acceptCustomOffer: vi.fn(),
    declineCustomOffer: vi.fn(),
    startConversation: vi.fn(),
  },
  paymentsApi: {
    createPaymentIntent: vi.fn(),
    confirmPayment: vi.fn(),
  },
  configApi: {
    getFeatures: vi.fn().mockResolvedValue({ data: { data: {} } }),
  },
}));

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));

describe('Batch 3 UX, Flows, Messaging & StrictMode Regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    wsMessageCallback = null;
  });

  it('M11: VerifyEmailPage fires verifyEmail only once per token even under React.StrictMode', async () => {
    vi.mocked(authApi.verifyEmail).mockResolvedValue({ data: { success: true } } as never);

    render(
      <React.StrictMode>
        <MemoryRouter initialEntries={['/verify-email?token=single-use-tok-1']}>
          <Routes>
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/" element={<div>Home</div>} />
          </Routes>
        </MemoryRouter>
      </React.StrictMode>
    );

    expect(await screen.findByRole('heading', { name: /Email Verified!/i })).toBeInTheDocument();
    expect(authApi.verifyEmail).toHaveBeenCalledTimes(1);
  });

  it('M3: ListingDetailPage compares user.id against listing.seller.userId (not SellerProfile.id)', async () => {
    // Buyer User.id = 1, Listing SellerProfile.id = 1, Seller User.id = 3 -> Buyer #1 CAN order!
    useAuthStore.getState().setAuth(
      {
        id: 1,
        name: 'Buyer UserOne',
        email: 'b1@marketforge.dev',
        isAdmin: false,
        isSeller: false,
        riskScore: 0,
        isFlaggedForReview: false,
        createdAt: new Date().toISOString(),
      },
      'jwt-1'
    );

    vi.mocked(listingsApi.getBySlug).mockResolvedValueOnce({
      data: {
        data: {
          id: 50,
          title: 'Production Spring Boot Microservice',
          slug: 'prod-spring-microservice',
          description: 'Full production service',
          priceAmount: 15000,
          currency: 'usd',
          deliveryDays: 5,
          revisionsIncluded: 2,
          status: 'active',
          averageRating: 5.0,
          reviewCount: 2,
          completedOrdersCount: 4,
          viewCount: 10,
          category: { id: 1, name: 'Backend', slug: 'backend' },
          seller: {
            id: 1, // SellerProfile.id collides with Buyer User.id = 1!
            userId: 3, // Actual seller User.id = 3
            name: 'Maya Seller',
            displayName: 'Maya Seller',
            avatarUrl: '',
            averageRating: 5.0,
            reviewCount: 2,
            completedOrdersCount: 4,
          },
          imageUrls: [],
          skills: ['Java'],
          createdAt: new Date().toISOString(),
        },
      },
    } as never);
    vi.mocked(reviewsApi.getForListing).mockResolvedValueOnce({ data: { data: { content: [] } } } as never);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/listings/prod-spring-microservice']}>
          <Routes>
            <Route path="/listings/:slug" element={<ListingDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await userEvent.click(await screen.findByRole('button', { name: /Order Now/i }));
    expect(await screen.findByText('Stripe Escrow Checkout')).toBeInTheDocument();
  });

  it('M10: SavedServicesPage calls favoritesApi.remove (not toggle) when removing an item', async () => {
    vi.mocked(favoritesApi.getAll).mockResolvedValueOnce({
      data: {
        data: [
          {
            id: 99,
            title: 'Design System Audit',
            slug: 'design-system-audit',
            priceAmount: 12000,
            currency: 'usd',
            deliveryDays: 3,
            averageRating: 4.9,
            reviewCount: 5,
            seller: { id: 2, name: 'Leo', displayName: 'Leo' },
            imageUrls: [],
          },
        ],
      },
    } as never);
    vi.mocked(favoritesApi.remove).mockResolvedValueOnce({ data: { success: true } } as never);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <SavedServicesPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const removeBtn = await screen.findByRole('button', { name: /Remove from saved services/i });
    await userEvent.click(removeBtn);

    await waitFor(() => {
      expect(favoritesApi.remove).toHaveBeenCalledWith(99);
      expect(favoritesApi.toggle).not.toHaveBeenCalled();
    });
  });

  it('C14 & M6: MessagesPage hides Custom Offer button for buyers and normalizes incoming WS isMine=false', async () => {
    useAuthStore.getState().setAuth(
      {
        id: 10,
        name: 'Buyer Ten',
        email: 'b10@marketforge.dev',
        isAdmin: false,
        isSeller: false,
        riskScore: 0,
        isFlaggedForReview: false,
        createdAt: new Date().toISOString(),
      },
      'jwt-10'
    );

    vi.mocked(messagingApi.getConversations).mockResolvedValue({
      data: {
        data: [
          {
            id: 10,
            otherUserId: 20,
            otherUserName: 'Freelancer Twenty',
            otherUserRole: 'Freelancer',
            unreadCount: 0,
            createdAt: new Date().toISOString(),
          },
        ],
      },
    } as never);
    vi.mocked(messagingApi.getMessages).mockResolvedValue({
      data: { data: [] },
    } as never);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/messages?conversationId=10']}>
          <Routes>
            <Route path="/messages" element={<MessagesPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByRole('heading', { name: 'Freelancer Twenty' })).toBeInTheDocument();
    // Buyer chatting with Freelancer should NOT see seller-only "Create Custom Offer"
    expect(screen.queryByRole('button', { name: /Create Custom Offer/i })).not.toBeInTheDocument();

    // Simulate incoming STOMP frame from senderId=20 carrying sender's raw isMine: true
    expect(wsMessageCallback).not.toBeNull();
    act(() => {
      wsMessageCallback!({
        id: 501,
        conversationId: 10,
        senderId: 20,
        senderName: 'Freelancer Twenty',
        body: 'Hello from freelancer!',
        isMine: true,
        createdAt: new Date().toISOString(),
      });
    });

    expect(await screen.findByText('Hello from freelancer!')).toBeInTheDocument();
    const cached: any = qc.getQueryData(['messages', 10]);
    expect(cached.data.data[0].isMine).toBe(false);
  });
});
