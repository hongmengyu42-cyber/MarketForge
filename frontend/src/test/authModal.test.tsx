import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import AuthModal from '@/components/modals/AuthModal';
import { authApi } from '@/api';
import { useAuthStore } from '@/store';

vi.mock('@/api', () => ({
  authApi: {
    login: vi.fn(),
    register: vi.fn(),
    googleLogin: vi.fn(),
    resendVerification: vi.fn(),
  },
}));

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));

describe('AuthModal (Batch B UX & accessibility)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.removeItem('mf_google_client_id');
    useAuthStore.getState().logout();
  });

  it('opens in login mode by default with Forgot password link and closes on Escape', async () => {
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <AuthModal onClose={onClose} />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: /Welcome Back to MarketForge/i })).toBeInTheDocument();
    const forgotLink = screen.getByRole('link', { name: /Forgot password\?/i });
    expect(forgotLink).toHaveAttribute('href', '/forgot-password');

    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('opens directly in register mode when initialMode="register" and hides Forgot password link', () => {
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <AuthModal onClose={onClose} initialMode="register" />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: /Create your MarketForge Account/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Full Name/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Forgot password\?/i })).not.toBeInTheDocument();
  });

  it('switches cleanly between login and register modes and closes when clicking Forgot password', async () => {
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <AuthModal onClose={onClose} initialMode="register" />
      </MemoryRouter>
    );

    await userEvent.click(screen.getByRole('button', { name: /^Sign In$/i }));
    expect(screen.getByRole('heading', { name: /Welcome Back to MarketForge/i })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('link', { name: /Forgot password\?/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders the Google Sign-In section by default via configured/fallback Client ID', () => {
    render(
      <MemoryRouter>
        <AuthModal onClose={vi.fn()} />
      </MemoryRouter>
    );

    expect(screen.getByText(/^or$/i)).toBeInTheDocument();
  });

  it('keeps unverified new registrants logged out and shows email verification prompt when token is null', async () => {
    const onClose = vi.fn();
    vi.mocked(authApi.register).mockResolvedValueOnce({
      data: {
        message: 'Please verify your email',
        data: {
          token: null,
          user: { id: 77, name: 'New User', email: 'new@marketforge.dev' },
        },
      },
    } as never);
    vi.mocked(authApi.resendVerification).mockResolvedValueOnce({ data: { success: true } } as never);

    render(
      <MemoryRouter>
        <AuthModal onClose={onClose} initialMode="register" />
      </MemoryRouter>
    );

    await userEvent.type(screen.getByLabelText(/Full Name/i), 'New User');
    await userEvent.type(screen.getByLabelText(/Email Address/i), 'new@marketforge.dev');
    await userEvent.type(screen.getByLabelText(/^Password$/i), 'Password123!');
    await userEvent.click(screen.getByRole('button', { name: /Create Account/i }));

    expect(await screen.findByRole('heading', { name: /Verify Your Email Address/i })).toBeInTheDocument();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().token).toBeNull();
    expect(onClose).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: /Resend Verification Email/i }));
    expect(authApi.resendVerification).toHaveBeenCalledWith('new@marketforge.dev');
  });
});
