import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { DEFAULT_FEATURE_FLAGS } from '../hooks/useFeatureFlags';
import WalletPage from '../pages/WalletPage';

vi.mock('@/api', async () => {
  const actual = await vi.importActual<typeof import('@/api')>('@/api');
  return {
    ...actual,
    configApi: {
      getFeatures: vi.fn().mockResolvedValue({
        data: {
          data: {
            ipCertificateEnabled: false,
            assessmentsEnabled: false,
            nonStripePayoutsEnabled: false,
            milestonesEnabled: false,
            blindReviewAutoRevealEnabled: false,
            topRatedAutoPromotionEnabled: false,
            customSplitDisputesEnabled: false,
          },
        },
      }),
    },
    walletApi: {
      getWallet: vi.fn().mockResolvedValue({
        data: {
          data: {
            availableBalance: 50000,
            pendingClearance: 0,
            inEscrow: 0,
            lifetimeEarnings: 50000,
            totalWithdrawn: 0,
            totalSpent: 0,
            currency: 'usd',
            stripeConnected: true,
            stripeAccountId: 'acct_test',
            defaultPayoutMethod: 'STRIPE_CONNECT',
            transactions: [],
            payoutRequests: [],
          },
        },
      }),
    },
  };
});

describe('Phase 3 feature flags default OFF UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('keeps DEFAULT_FEATURE_FLAGS all false', () => {
    Object.values(DEFAULT_FEATURE_FLAGS).forEach((v) => expect(v).toBe(false));
  });

  it('hides Bank Wire and PayPal payout methods in WalletPage when nonStripePayoutsEnabled is false', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <WalletPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const withdrawBtn = await screen.findByRole('button', { name: /withdraw funds/i });
    withdrawBtn.click();

    await waitFor(() => {
      expect(screen.getByText(/Stripe Connect Express/i)).toBeTruthy();
    });
    expect(screen.queryByText(/Direct Bank Wire \/ ACH/i)).toBeNull();
    expect(screen.queryByText(/PayPal Account/i)).toBeNull();
  });
});
