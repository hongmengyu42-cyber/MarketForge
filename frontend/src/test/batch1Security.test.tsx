import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import MainLayout from '@/layouts/MainLayout';
import AdminEmailsTab from '@/pages/admin/AdminEmailsTab';
import { authApi } from '@/api';
import { wsService } from '@/services/websocket';
import { useAuthStore } from '@/store';

vi.mock('@/api', () => ({
  authApi: {
    logout: vi.fn().mockResolvedValue({ data: { success: true } }),
    me: vi.fn().mockResolvedValue({
      data: {
        data: {
          id: 42,
          name: 'Alice Buyer',
          email: 'alice@marketforge.dev',
          isAdmin: false,
          isSeller: false,
        },
      },
    }),
  },
  notificationsApi: {
    getUnreadCount: vi.fn().mockResolvedValue({ data: { data: { count: 0 } } }),
    getAll: vi.fn().mockResolvedValue({ data: { data: { content: [] } } }),
    markRead: vi.fn(),
    markAllRead: vi.fn(),
  },
  messagingApi: {
    getUnreadCount: vi.fn().mockResolvedValue({ data: { data: { unreadCount: 0 } } }),
  },
  configApi: {
    getFeatures: vi.fn().mockResolvedValue({ data: { data: {} } }),
  },
}));

describe('Batch 1 Security & Auth Regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('calls POST /auth/logout, disconnects WebSocket, and clears TanStack Query cache on Sign Out', async () => {
    const disconnectSpy = vi.spyOn(wsService, 'disconnect').mockImplementation(() => {});
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(['wallet'], { availableBalance: 99900 });

    useAuthStore.getState().setAuth(
      {
        id: 42,
        name: 'Alice Buyer',
        email: 'alice@marketforge.dev',
        isAdmin: false,
        isSeller: false,
        riskScore: 0,
        isFlaggedForReview: false,
        createdAt: new Date().toISOString(),
      },
      'jwt-access-token'
    );

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/orders']}>
          <Routes>
            <Route element={<MainLayout />}>
              <Route path="/" element={<div>Home</div>} />
              <Route path="/orders" element={<div>Orders</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Open profile menu and click Sign Out
    await userEvent.click(screen.getByRole('button', { name: /Alice Buyer/i }));
    await userEvent.click(screen.getByRole('button', { name: /Sign Out/i }));

    await waitFor(() => {
      expect(authApi.logout).toHaveBeenCalledTimes(1);
      expect(disconnectSpy).toHaveBeenCalled();
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(queryClient.getQueryData(['wallet'])).toBeUndefined();
    });
  });

  it('renders Admin email HTML preview inside a strictly sandboxed iframe (sandbox="")', () => {
    const setPreviewEmail = vi.fn();
    render(
      <AdminEmailsTab
        ctx={
          {
            activeTab: 'emails',
            emailLogs: [],
            emailsLoading: false,
            emailsError: false,
            refetchEmails: vi.fn(),
            previewEmail: {
              id: 1,
              recipientEmail: 'victim@marketforge.dev',
              subject: 'Test',
              templateType: 'ESCROW_FUNDED_SELLER',
              status: 'SENT',
              htmlBody: '<img src=x onerror="alert(1)">',
              sentAt: new Date().toISOString(),
            },
            setPreviewEmail,
            resolvingDispute: null,
            setResolvingDispute: vi.fn(),
            verdict: 'FULL_REFUND_BUYER',
            setVerdict: vi.fn(),
            rulingNotes: '',
            setRulingNotes: vi.fn(),
            customBuyerRefund: 0,
            setCustomBuyerRefund: vi.fn(),
            customSellerPayout: 0,
            setCustomSellerPayout: vi.fn(),
            resolveDisputeMutation: { isPending: false, mutate: vi.fn() },
            featureFlags: { customSplitVerdictsEnabled: false },
          } as never
        }
      />
    );

    const iframe = screen.getByTitle('Email Body Preview');
    expect(iframe).toHaveAttribute('sandbox', '');
  });
});
