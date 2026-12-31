import { lazy, Suspense, useEffect, useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore, useUIStore } from '@/store';
import { authApi } from '@/api';
import { useFeatureFlags } from '@/hooks/useFeatureFlags';
import MainLayout from '@/layouts/MainLayout';

// ──── Code-Splitting: Lazy-loaded pages & modals for fast initial bundle load ────
const AuthModal = lazy(() => import('@/components/modals/AuthModal'));
const HomePage = lazy(() => import('@/pages/HomePage'));
const ServicesPage = lazy(() => import('@/pages/ServicesPage'));
const ContactPage = lazy(() => import('@/pages/ContactPage'));
const AboutPage = lazy(() => import('@/pages/AboutPage'));
const ListingDetailPage = lazy(() => import('@/pages/ListingDetailPage'));
const OrdersPage = lazy(() => import('@/pages/OrdersPage'));
const OrderWorkspacePage = lazy(() => import('@/pages/OrderWorkspacePage'));
const SellerStudioPage = lazy(() => import('@/pages/SellerStudioPage'));
const AdminDashboardPage = lazy(() => import('@/pages/AdminDashboardPage'));
const ProfilePage = lazy(() => import('@/pages/ProfilePage'));
const PublicSellerProfilePage = lazy(() => import('@/pages/PublicSellerProfilePage'));
const MessagesPage = lazy(() => import('@/pages/MessagesPage'));
const JobBoardPage = lazy(() => import('@/pages/JobBoardPage'));
const PostJobPage = lazy(() => import('@/pages/PostJobPage'));
const JobDetailPage = lazy(() => import('@/pages/JobDetailPage'));
const WalletPage = lazy(() => import('@/pages/WalletPage'));
const AssessmentsPage = lazy(() => import('@/pages/AssessmentsPage'));
const SavedServicesPage = lazy(() => import('@/pages/SavedServicesPage'));
const DisputeResolutionPage = lazy(() => import('@/pages/DisputeResolutionPage'));
const VerifyEmailPage = lazy(() => import('@/pages/VerifyEmailPage'));
const ForgotPasswordPage = lazy(() => import('@/pages/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('@/pages/ResetPasswordPage'));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'));

function PageLoader() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center p-8 space-y-3">
      <div className="w-9 h-9 border-[3px] border-primary-100 border-t-primary-600 rounded-full animate-spin" />
      <span className="text-xs font-medium text-fg-muted tracking-wide">Loading MarketForge...</span>
    </div>
  );
}

function ProtectedRoute({ children, adminOnly = false }: { children: React.ReactNode; adminOnly?: boolean }) {
  const { isAuthenticated, user } = useAuthStore();
  if (!isAuthenticated) return <Navigate to="/" replace />;
  if (adminOnly && !user?.isAdmin) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function AssessmentsGate() {
  const { assessmentsEnabled } = useFeatureFlags();
  if (!assessmentsEnabled) return <Navigate to="/" replace />;
  return <AssessmentsPage />;
}

export default function App() {
  const { activeModal, modalData, closeModal } = useUIStore();
  const authModalMode: 'login' | 'register' =
    (modalData as { mode?: string } | null)?.mode === 'register' ? 'register' : 'login';
  const { token, user, setAuth, logout } = useAuthStore();
  const [bootstrapping, setBootstrapping] = useState(() => !token && !!user);

  useEffect(() => {
    if (token || !user) {
      setBootstrapping(false);
      return;
    }
    let cancelled = false;
    authApi
      .refresh()
      .then((res) => {
        if (cancelled) return;
        const data = res.data?.data;
        if (data?.token && data?.user) {
          setAuth(data.user, data.token);
        } else {
          logout();
        }
      })
      .catch(() => {
        if (!cancelled) logout();
      })
      .finally(() => {
        if (!cancelled) setBootstrapping(false);
      });
    return () => {
      cancelled = true;
    };
    // Run once on initial mount to restore in-memory access token from HttpOnly refresh cookie
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (bootstrapping) {
    return <PageLoader />;
  }

  return (
    <>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/home" element={<HomePage />} />
            <Route path="/services" element={<ServicesPage />} />
            <Route path="/explore" element={<ServicesPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/jobs" element={<JobBoardPage />} />
            <Route path="/jobs/new" element={
              <ProtectedRoute><PostJobPage /></ProtectedRoute>
            } />
            <Route path="/jobs/:slug" element={<JobDetailPage />} />
            <Route path="/listings/:slug" element={<ListingDetailPage />} />
            <Route path="/sellers/:id" element={<PublicSellerProfilePage />} />
            <Route path="/profile" element={
              <ProtectedRoute><ProfilePage /></ProtectedRoute>
            } />
            <Route path="/messages" element={
              <ProtectedRoute><MessagesPage /></ProtectedRoute>
            } />
            <Route path="/orders" element={
              <ProtectedRoute><OrdersPage /></ProtectedRoute>
            } />
            <Route path="/orders/:id" element={
              <ProtectedRoute><OrderWorkspacePage /></ProtectedRoute>
            } />
            <Route path="/orders/:id/dispute" element={
              <ProtectedRoute><DisputeResolutionPage /></ProtectedRoute>
            } />
            <Route path="/disputes/:id" element={
              <ProtectedRoute><DisputeResolutionPage /></ProtectedRoute>
            } />
            <Route path="/wallet" element={
              <ProtectedRoute><WalletPage /></ProtectedRoute>
            } />
            <Route path="/saved" element={
              <ProtectedRoute><SavedServicesPage /></ProtectedRoute>
            } />
            <Route path="/assessments" element={<AssessmentsGate />} />
            <Route path="/seller-studio" element={
              <ProtectedRoute><SellerStudioPage /></ProtectedRoute>
            } />
            <Route path="/admin" element={
              <ProtectedRoute adminOnly><AdminDashboardPage /></ProtectedRoute>
            } />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
          {/* Auth pages — no main layout wrapper */}
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
        </Routes>
      </Suspense>

      {activeModal === 'auth' && (
        <Suspense fallback={null}>
          <AuthModal onClose={closeModal} initialMode={authModalMode} />
        </Suspense>
      )}
    </>
  );
}
