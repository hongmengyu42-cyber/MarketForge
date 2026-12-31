import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { authApi } from '@/api';
import { useAuthStore } from '@/store';
import { Modal } from '@/components/ui';
import { X, ArrowLeft, ShieldCheck, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';

interface AuthModalProps {
  onClose: () => void;
  /** Which tab to show first. "Get Started" CTAs pass 'register'. */
  initialMode?: 'login' | 'register';
}

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: Record<string, unknown>) => void;
          prompt: () => void;
          renderButton: (element: HTMLElement, options: Record<string, unknown>) => void;
        };
      };
    };
  }
}

// Developer-only affordance: paste a Client ID at runtime. Never shown in production builds.
const IS_DEV = import.meta.env.DEV;
// Public OAuth 2.0 Web Client ID fallback (matches backend application.yml default).
// Passing VITE_GOOGLE_CLIENT_ID="" explicitly (e.g. offline Playwright CI) disables the GSI widget.
const DEFAULT_GOOGLE_CLIENT_ID =
  '811314370925-8a6ft9l13fde6q6vooddsvfihadi6csg.apps.googleusercontent.com';
const ENV_CLIENT_ID: string =
  import.meta.env.VITE_GOOGLE_CLIENT_ID ?? DEFAULT_GOOGLE_CLIENT_ID;

// Google Identity Services loads with async/defer, so it may not exist yet when the modal opens.
const GSI_POLL_INTERVAL_MS = 250;
const GSI_MAX_ATTEMPTS = 40; // ~10 seconds

export default function AuthModal({ onClose, initialMode = 'login' }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [loading, setLoading] = useState(false);
  const [resendingVerification, setResendingVerification] = useState(false);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null);
  const [googleReady, setGoogleReady] = useState(false);
  const [showClientIdConfig, setShowClientIdConfig] = useState(false);

  const readInitialClientId = () =>
    (IS_DEV && localStorage.getItem('mf_google_client_id')) || ENV_CLIENT_ID;
  const [clientIdInput, setClientIdInput] = useState(readInitialClientId);
  const [activeClientId, setActiveClientId] = useState(readInitialClientId);

  const { setAuth } = useAuthStore();
  const googleBtnContainerRef = useRef<HTMLDivElement>(null);

  const { register, handleSubmit, formState: { errors }, reset } = useForm();

  const executeGoogleLogin = useCallback(async (payload: { idToken: string }) => {
    setLoading(true);
    try {
      const res = await authApi.googleLogin(payload);
      const { token, user } = res.data.data;
      setAuth(user, token);
      toast.success(`Welcome, ${user.name}! Signed in with Google.`);
      onClose();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Google authentication failed. Please try again or use email and password.';
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [onClose, setAuth]);

  // Initialise Google's official button. Retries until the async GSI script has loaded and
  // the button container has mounted (Radix mounts dialog content one tick after open).
  useEffect(() => {
    if (!activeClientId || showClientIdConfig) return;

    let cancelled = false;
    let attempts = 0;

    const tryInit = (): boolean => {
      if (cancelled) return true;
      const gsi = window.google?.accounts?.id;
      const container = googleBtnContainerRef.current;
      if (!gsi || !container) return false;
      try {
        gsi.initialize({
          client_id: activeClientId,
          callback: async (response: { credential?: string }) => {
            if (response?.credential) {
              await executeGoogleLogin({ idToken: response.credential });
            }
          },
          auto_select: false,
        });
        container.innerHTML = '';
        // Google needs a pixel width; fit the container instead of a fixed 384px (overflows on 375px phones).
        const width = Math.min(384, Math.max(240, Math.floor(container.offsetWidth) || 320));
        gsi.renderButton(container, {
          theme: 'outline',
          size: 'large',
          width,
          text: 'continue_with',
          shape: 'rectangular',
        });
        setGoogleReady(true);
      } catch (err) {
        console.warn('Google Identity initialization notice:', err);
      }
      return true;
    };

    if (tryInit()) return;

    const timer = window.setInterval(() => {
      attempts += 1;
      if (tryInit() || attempts >= GSI_MAX_ATTEMPTS) {
        window.clearInterval(timer);
      }
    }, GSI_POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeClientId, showClientIdConfig, executeGoogleLogin]);

  const handleSaveClientId = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = clientIdInput.trim();
    setGoogleReady(false);
    if (!trimmed) {
      localStorage.removeItem('mf_google_client_id');
      setActiveClientId(ENV_CLIENT_ID);
      toast.success('Google Client ID override cleared');
    } else {
      localStorage.setItem('mf_google_client_id', trimmed);
      setActiveClientId(trimmed);
      toast.success('Google Client ID saved! Official Google popup enabled.');
    }
    setShowClientIdConfig(false);
  };

  const onSubmit = async (data: Record<string, string>) => {
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await authApi.login({ email: data.email, password: data.password })
          : await authApi.register({ name: data.name, email: data.email, password: data.password });

      const payload = res.data?.data;
      const token: string | null | undefined = payload?.token;
      const user = payload?.user;

      if (!token) {
        const targetEmail = user?.email || data.email;
        setPendingVerificationEmail(targetEmail);
        toast.success(
          res.data?.message || 'Account created! Please check your email to verify your account.'
        );
        return;
      }

      setAuth(user, token);
      toast.success(mode === 'login' ? 'Welcome back!' : 'Account created successfully!');
      onClose();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Something went wrong. Please check your credentials.';
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!pendingVerificationEmail || resendingVerification) return;
    setResendingVerification(true);
    try {
      await authApi.resendVerification(pendingVerificationEmail);
      toast.success('Verification email resent! Please check your inbox.');
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Could not resend verification email. Please try again shortly.';
      toast.error(msg);
    } finally {
      setResendingVerification(false);
    }
  };

  const switchMode = () => {
    setPendingVerificationEmail(null);
    setMode(mode === 'login' ? 'register' : 'login');
    reset();
    setShowClientIdConfig(false);
  };

  const headingText = pendingVerificationEmail
    ? 'Verify Your Email Address'
    : showClientIdConfig
    ? 'Configure Google OAuth'
    : mode === 'login'
    ? 'Welcome Back to MarketForge'
    : 'Create your MarketForge Account';

  const descriptionText = pendingVerificationEmail
    ? 'Activate your account before signing in'
    : showClientIdConfig
    ? 'Developer-only: connect Google Cloud Console credentials'
    : mode === 'login'
    ? 'Sign in to access your dashboard and orders'
    : 'Register with your real email to start buying & selling';

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={headingText}
      description={descriptionText}
      hideHeader
      className="max-w-md overflow-hidden"
    >
      {/* Header */}
      <div className="modal-header pb-4 border-b border-border-subtle flex items-center justify-between">
        <div className="flex items-center gap-3">
          {showClientIdConfig ? (
            <button
              type="button"
              aria-label="Back to login"
              onClick={() => setShowClientIdConfig(false)}
              className="p-1 rounded-lg hover:bg-surface-muted text-fg-muted mr-1"
              title="Back to login"
            >
              <ArrowLeft size={18} />
            </button>
          ) : (
            <img src="/logo-icon.webp" alt="MarketForge" width={290} height={290} className="w-9 h-9 object-contain shrink-0 rounded-lg shadow-sm" />
          )}
          <div>
            <p aria-hidden="true" className="text-xl font-bold text-fg">
              {headingText}
            </p>
            <p aria-hidden="true" className="text-xs text-fg-muted mt-0.5">
              {descriptionText}
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Close authentication dialog"
          onClick={onClose}
          className="p-1.5 rounded-lg text-fg-muted hover:text-fg hover:bg-surface-muted transition-colors"
        >
          <X size={20} />
        </button>
      </div>

      {/* Body */}
      <div className="modal-body py-5 space-y-4">
        {pendingVerificationEmail ? (
          <div className="space-y-4 text-center py-2">
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1.5 dark:bg-emerald-950/40 dark:border-emerald-800/40 dark:text-emerald-200">
              <p className="font-bold text-sm">Check your inbox</p>
              <p>
                We sent an activation link to <strong className="font-semibold break-all">{pendingVerificationEmail}</strong>.
                Verify your email address, then return here to sign in.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={resendingVerification}
                onClick={handleResendVerification}
                className="btn-secondary w-full py-2.5 text-xs font-semibold"
              >
                {resendingVerification ? 'Sending...' : 'Resend Verification Email'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingVerificationEmail(null);
                  setMode('login');
                }}
                className="btn-primary w-full py-2.5 text-xs font-semibold"
              >
                Back to Sign In
              </button>
            </div>
          </div>
        ) : showClientIdConfig ? (
          /* Developer-only: configure Google OAuth Client ID */
          <form onSubmit={handleSaveClientId} className="space-y-4">
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs text-blue-900 space-y-1 dark:bg-blue-950/35 dark:text-blue-300 dark:border-blue-800/40">
              <p className="font-semibold flex items-center gap-1.5 text-blue-800 dark:text-blue-300">
                <ShieldCheck size={16} /> Official Google OAuth Setup
              </p>
              <p>
                To enable Google&apos;s real popup dialog for your domain, provide a Web OAuth Client ID from Google Cloud Console.
              </p>
              <p className="text-[11px] text-blue-700 dark:text-blue-300">
                Authorized JavaScript origins must include: <code className="bg-blue-100 px-1 py-0.5 rounded dark:bg-blue-950/35">http://localhost:5173</code>
              </p>
            </div>

            <div>
              <label htmlFor="google-client-id" className="block text-xs font-semibold text-fg mb-1">
                Google Client ID (e.g. *.apps.googleusercontent.com)
              </label>
              <input
                id="google-client-id"
                type="text"
                value={clientIdInput}
                onChange={(e) => setClientIdInput(e.target.value)}
                placeholder="xxxx-xxxxxxxx.apps.googleusercontent.com"
                className="input text-xs font-mono py-2.5 w-full"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowClientIdConfig(false)}
                className="btn-secondary flex-1 py-2 text-xs"
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary flex-1 py-2 text-xs font-semibold">
                Save &amp; Enable Popup
              </button>
            </div>
          </form>
        ) : (
          /* Standard Auth & Google Button below */
          <>
            {/* Email / Password Form */}
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
              {mode === 'register' && (
                <div className="form-group">
                  <label htmlFor="auth-name" className="label text-xs">Full Name</label>
                  <input
                    id="auth-name"
                    {...register('name', {
                      required: 'Name is required',
                      minLength: { value: 2, message: 'Min 2 characters' },
                    })}
                    className={`input text-sm py-2.5 ${errors.name ? 'input-error' : ''}`}
                    placeholder="John Doe"
                  />
                  {errors.name && <p className="field-error">{errors.name.message as string}</p>}
                </div>
              )}

              <div className="form-group">
                <label htmlFor="auth-email" className="label text-xs">Email Address</label>
                <input
                  id="auth-email"
                  {...register('email', {
                    required: 'Email is required',
                    pattern: { value: /^\S+@\S+$/, message: 'Please enter a valid email address' },
                  })}
                  type="email"
                  className={`input text-sm py-2.5 ${errors.email ? 'input-error' : ''}`}
                  placeholder="you@example.com"
                />
                {errors.email && <p className="field-error">{errors.email.message as string}</p>}
              </div>

              <div className="form-group">
                <div className="flex items-center justify-between">
                  <label htmlFor="auth-password" className="label text-xs">Password</label>
                  {mode === 'login' && (
                    <Link
                      to="/forgot-password"
                      onClick={onClose}
                      className="text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline"
                    >
                      Forgot password?
                    </Link>
                  )}
                </div>
                <input
                  id="auth-password"
                  {...register('password', {
                    required: 'Password is required',
                    minLength: { value: 8, message: 'Min 8 characters' },
                  })}
                  type="password"
                  className={`input text-sm py-2.5 ${errors.password ? 'input-error' : ''}`}
                  placeholder="••••••••"
                />
                {errors.password && <p className="field-error">{errors.password.message as string}</p>}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="btn-primary w-full py-2.5 text-sm font-semibold shadow-md active:scale-[0.99] transition-transform"
              >
                {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
              </button>
            </form>

            {/* Google sign-in (only when a Client ID is configured; dev can configure one) */}
            {(activeClientId || IS_DEV) && (
              <>
                <div className="relative flex items-center justify-center my-4">
                  <div className="border-t border-border-subtle w-full"></div>
                  <span className="bg-surface px-3 text-xs uppercase tracking-wider text-fg-muted font-medium absolute">
                    or
                  </span>
                </div>

                {activeClientId ? (
                  <div className="w-full space-y-2">
                    <div className="relative w-full flex justify-center min-h-[44px]">
                      {!googleReady && (
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 rounded-xl bg-surface-muted animate-pulse"
                        />
                      )}
                      <div ref={googleBtnContainerRef} className="relative w-full flex justify-center min-h-[44px]" />
                      {loading && (
                        <div
                          role="status"
                          aria-label="Signing in with Google"
                          className="absolute inset-0 flex items-center justify-center gap-2 rounded-xl bg-surface/85 text-xs font-medium text-fg-muted"
                        >
                          <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Signing in…
                        </div>
                      )}
                    </div>
                    {IS_DEV && (
                      <div className="text-center">
                        <button
                          type="button"
                          onClick={() => setShowClientIdConfig(true)}
                          className="text-[11px] text-fg-muted hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                        >
                          Dev: Google OAuth configured • <span className="underline">Change ID</span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowClientIdConfig(true)}
                    className="w-full flex items-center justify-center gap-3 px-4 py-2.5 rounded-xl border border-dashed border-border bg-surface hover:bg-surface-muted text-fg-muted font-semibold text-sm transition-all"
                  >
                    Dev: set a Google Client ID to enable Google sign-in
                  </button>
                )}
              </>
            )}
          </>
        )}
      </div>

      {/* Footer */}
      <div className="modal-footer justify-center pt-3 border-t border-border-subtle bg-surface-muted">
        <p className="text-xs text-fg-muted">
          {mode === 'login' ? "Don't have an account?" : 'Already have an account?'}{' '}
          <button
            type="button"
            onClick={switchMode}
            className="text-primary-600 dark:text-primary-400 font-semibold hover:underline"
          >
            {mode === 'login' ? 'Sign Up' : 'Sign In'}
          </button>
        </p>
      </div>
    </Modal>
  );
}
