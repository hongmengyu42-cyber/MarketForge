import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getInitials } from '@/utils';
import NotFoundPage from '@/pages/NotFoundPage';
import AboutPage from '@/pages/AboutPage';
import ServicesPage from '@/pages/ServicesPage';
import OrderReviewsSection from '@/pages/order-workspace/OrderReviewsSection';
import { useAuthStore } from '@/store';
import { listingsApi, metadataApi, favoritesApi } from '@/api';

vi.mock('@/api', () => ({
  listingsApi: { getAll: vi.fn() },
  metadataApi: { getCategories: vi.fn() },
  favoritesApi: { getIds: vi.fn(), toggle: vi.fn() },
}));

function renderWithProviders(ui: React.ReactElement, initialEntries = ['/']) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Batch 4 Polish & Accessibility Regression Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user: null, token: null, isAuthenticated: false });
  });

  it('M18: getInitials safely handles null, undefined, blank, and multi-space names', () => {
    expect(getInitials(undefined)).toBe('?');
    expect(getInitials(null)).toBe('?');
    expect(getInitials('   ')).toBe('?');
    expect(getInitials('Alice   Smith')).toBe('AS');
    expect(getInitials('Single')).toBe('S');
  });

  it('m1: NotFoundPage renders 404 heading and navigation links back home and to services', () => {
    renderWithProviders(<NotFoundPage />);
    expect(screen.getByRole('heading', { name: /page not found/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to home/i })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: /browse services/i })).toHaveAttribute('href', '/services');
  });

  it('m2: AboutPage hides "Create Free Account" CTA when user is already authenticated', () => {
    const { unmount } = renderWithProviders(<AboutPage />);
    expect(screen.getByRole('button', { name: /create free account/i })).toBeInTheDocument();
    unmount();

    useAuthStore.setState({
      isAuthenticated: true,
      token: 'jwt',
      user: {
        id: 1,
        name: 'Alex',
        email: 'alex@example.com',
        isSeller: false,
        isAdmin: false,
        isFlaggedForReview: false,
        riskScore: 0,
        createdAt: '',
      },
    });
    renderWithProviders(<AboutPage />);
    expect(screen.queryByRole('button', { name: /create free account/i })).not.toBeInTheDocument();
  });

  it('M15: ServicesPage does not nest wishlist <button> inside <Link> (<a>) in grid cards', async () => {
    vi.mocked(metadataApi.getCategories).mockResolvedValue({ data: { data: [] } } as never);
    vi.mocked(listingsApi.getAll).mockResolvedValue({
      data: {
        data: {
          content: [
            {
              id: 77,
              slug: 'spring-boot-audit',
              title: 'Spring Boot Security Audit',
              description: 'Full security audit',
              priceAmount: 25000,
              currency: 'usd',
              deliveryDays: 5,
              revisionsIncluded: 2,
              status: 'active',
              averageRating: 4.9,
              reviewCount: 12,
              seller: { id: 9, name: 'Jordan Lee', displayName: 'Jordan Lee' },
            },
          ],
        },
      },
    } as never);
    vi.mocked(favoritesApi.getIds).mockResolvedValue({ data: { data: [] } } as never);

    const { container } = renderWithProviders(<ServicesPage />, ['/services']);
    const wishlistBtn = await screen.findByRole('button', {
      name: /save spring boot security audit to wishlist/i,
    });
    expect(wishlistBtn).toBeInTheDocument();
    expect(wishlistBtn.closest('a')).toBeNull();
    expect(container.querySelectorAll('a button').length).toBe(0);
  });

  it('m4 & M18: OrderReviewsSection renders rose badge for wouldRecommend=false and tolerates missing counterparty names', () => {
    const mockWs = {
      order: {
        id: 101,
        orderNumber: 'MF-101',
        buyer: {},
        seller: {},
      },
      reviewStatus: {
        canReview: false,
        isRevealed: false,
        daysLeftToReveal: 10,
        myReview: {
          id: 5,
          rating: 2,
          wouldRecommend: false,
          comment: 'Missed milestones',
          createdAt: '2026-12-01T00:00:00Z',
        },
      },
      setIsReviewModalOpen: vi.fn(),
      isSellerResponseOpen: false,
      setIsSellerResponseOpen: vi.fn(),
      sellerResponseText: '',
      setSellerResponseText: vi.fn(),
      isBuyer: true,
      isSeller: false,
      respondMutation: { isPending: false, mutate: vi.fn() },
    };

    renderWithProviders(<OrderReviewsSection ws={mockWs as never} />);
    const notRecBadge = screen.getByText(/not recommended/i);
    expect(notRecBadge).toBeInTheDocument();
    expect(notRecBadge.className).toContain('text-rose-700');
    expect(screen.getByText(/encrypted in escrow/i).className).toContain('badge-yellow');
  });
});
