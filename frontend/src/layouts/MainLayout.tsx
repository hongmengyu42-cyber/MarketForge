import { useState, useRef, useEffect } from 'react';
import { Outlet, Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuthStore, useUIStore, useThemeStore } from '@/store';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { notificationsApi, messagingApi, authApi } from '@/api';
import { useFeatureFlags } from '@/hooks/useFeatureFlags';
import { wsService } from '@/services/websocket';
import toast from 'react-hot-toast';
import ThemeToggle from '@/components/common/ThemeToggle';
import {
  Bell,
  LogOut,
  ShoppingBag,
  Palette,
  Shield,
  User,
  MessageSquare,
  PlusCircle,
  Wallet,
  Award,
  Heart,
  CheckCheck,
  ChevronDown,
  Menu,
  X,
  Sun,
  Moon,
  Laptop
} from 'lucide-react';
import { getInitials, getMediaUrl } from '@/utils';
import type { Notification } from '@/types';

export default function MainLayout() {
  const { isAuthenticated, user, logout, updateUser } = useAuthStore();
  const { openModal } = useUIStore();
  const { theme, setTheme } = useThemeStore();
  const featureFlags = useFeatureFlags();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [notificationTab, setNotificationTab] = useState<'all' | 'unread'>('all');
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [wsConnected, setWsConnected] = useState(() => wsService.isConnected());
  const notifRef = useRef<HTMLDivElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unsubStatus = wsService.onConnectionChange((connected) => {
      setWsConnected(connected);
      if (connected && isAuthenticated) {
        queryClient.invalidateQueries({ queryKey: ['unread-count'] });
        queryClient.invalidateQueries({ queryKey: ['unread-messages-count'] });
      }
    });
    const handleFocus = () => {
      if (document.visibilityState === 'visible' && isAuthenticated) {
        queryClient.invalidateQueries({ queryKey: ['unread-count'] });
        queryClient.invalidateQueries({ queryKey: ['unread-messages-count'] });
      }
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleFocus);
    return () => {
      unsubStatus();
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleFocus);
    };
  }, [isAuthenticated, queryClient]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setIsNotificationsOpen(false);
      }
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setIsProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsNotificationsOpen(false);
        setIsProfileMenuOpen(false);
        setIsMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const { token } = useAuthStore();

  // ⚡ Live WebSocket Handshake & Global Notification Streaming
  useEffect(() => {
    if (isAuthenticated && token) {
      wsService.connect(token);

      // 1. Live Notification Stream
      const unsubNotifs = wsService.subscribe('/user/queue/notifications', (notif: Notification) => {
        queryClient.invalidateQueries({ queryKey: ['notifications'] });
        queryClient.invalidateQueries({ queryKey: ['unread-count'] });

        toast.custom(
          (t) => (
            <div
              onClick={() => {
                toast.dismiss(t.id);
                if (notif.link) navigate(notif.link);
              }}
              className={`${
                t.visible ? 'animate-in fade-in zoom-in-95' : 'animate-out fade-out'
              } max-w-sm w-full bg-surface shadow-2xl rounded-2xl pointer-events-auto flex ring-1 ring-black/5 p-3.5 cursor-pointer border-l-4 border-primary-600 transition-all hover:scale-[1.02] duration-150`}
            >
              <div className="flex items-start gap-3 w-full">
                <div className="w-8 h-8 rounded-xl bg-primary-50 text-primary-600 flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
                  <Bell size={16} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-fg truncate">{notif.title}</p>
                  <p className="text-xs text-fg-muted line-clamp-2 mt-0.5">{notif.message}</p>
                </div>
              </div>
            </div>
          ),
          { duration: 5000, position: 'top-right' }
        );
      });

      // 2. Live Incoming Message & Chat Alert Stream
      const unsubMessages = wsService.subscribe('/user/queue/messages', (msg: any) => {
        queryClient.invalidateQueries({ queryKey: ['unread-messages-count'] });
        queryClient.invalidateQueries({ queryKey: ['conversations'] });

        if (!window.location.pathname.startsWith('/messages')) {
          const senderLabel = msg.senderName || msg.sellerName || msg.sender?.name;
          toast(
            () => (
              <div
                onClick={() => navigate('/messages')}
                className="cursor-pointer flex items-center gap-2"
              >
                <div className="w-6 h-6 rounded-lg bg-primary-100 text-primary-700 flex items-center justify-center shrink-0 font-bold text-xs">
                  💬
                </div>
                <div className="min-w-0 flex-1">
                  <span className="font-bold text-xs text-primary-300 block truncate">
                    {senderLabel ? `Message from ${senderLabel}` : 'New message in chat'}
                  </span>
                  <span className="text-xs text-slate-300 line-clamp-1">
                    {msg.body || 'Proposed a custom offer'}
                  </span>
                </div>
              </div>
            ),
            { duration: 4000, position: 'bottom-right' }
          );
        }
      });

      // 3. Live Unread Count Stream
      const unsubUnread = wsService.subscribe('/user/queue/unread-count', () => {
        queryClient.invalidateQueries({ queryKey: ['unread-count'] });
      });

      return () => {
        unsubNotifs();
        unsubMessages();
        unsubUnread();
      };
    } else {
      wsService.disconnect();
    }
  }, [isAuthenticated, token, navigate, queryClient]);

  // Synchronize fresh user profile and permissions (e.g. isAdmin, isSeller)
  useQuery({
    queryKey: ['auth-me'],
    queryFn: async () => {
      const res = await authApi.me();
      if (res?.data?.data) {
        updateUser(res.data.data);
      }
      return res.data?.data;
    },
    enabled: isAuthenticated,
    staleTime: 30000,
  });

  const { data: unreadData } = useQuery({
    queryKey: ['unread-count'],
    queryFn: () => notificationsApi.getUnreadCount(),
    enabled: isAuthenticated,
    refetchInterval: wsConnected ? false : 30000,
  });
  const unreadCount = unreadData?.data?.data?.count || 0;

  const { data: notificationsData, isLoading: isLoadingNotifications } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => notificationsApi.getAll({ page: 0, size: 20 }),
    enabled: isAuthenticated && isNotificationsOpen,
  });
  const notifications: Notification[] = notificationsData?.data?.data?.content || [];

  const markReadMutation = useMutation({
    mutationFn: (id: number) => notificationsApi.markRead(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['unread-count'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => notificationsApi.markAllRead(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['unread-count'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const handleNotificationClick = (notif: Notification) => {
    if (!notif.readAt) {
      markReadMutation.mutate(notif.id);
    }
    setIsNotificationsOpen(false);
    if (notif.link) {
      navigate(notif.link);
    }
  };

  const formatRelativeTime = (dateStr: string) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    const now = new Date();
    const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);
    if (diffSec < 60) return 'just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDays = Math.floor(diffHr / 24);
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString();
  };

  const getNotificationIcon = (type?: string, title?: string) => {
    const combined = ((type || '') + ' ' + (title || '')).toLowerCase();
    if (combined.includes('order')) return <ShoppingBag size={15} className="text-primary-600" />;
    if (combined.includes('message') || combined.includes('chat')) return <MessageSquare size={15} className="text-blue-600" />;
    if (combined.includes('badge') || combined.includes('assessment')) return <Award size={15} className="text-amber-500" />;
    if (combined.includes('wallet') || combined.includes('payout') || combined.includes('escrow') || combined.includes('payment')) return <Wallet size={15} className="text-emerald-600" />;
    return <Bell size={15} className="text-purple-600" />;
  };

  const filteredNotifications = notifications.filter((n) => {
    if (notificationTab === 'unread') return !n.readAt;
    return true;
  });

  const { data: unreadMessagesData } = useQuery({
    queryKey: ['unread-messages-count'],
    queryFn: () => messagingApi.getUnreadCount(),
    enabled: isAuthenticated,
    refetchInterval: wsConnected ? false : 15000,
  });
  const unreadMessagesCount = unreadMessagesData?.data?.data?.totalUnread || 0;
  const userAvatar = user?.avatarUrl || user?.sellerProfile?.avatarUrl;
  const [avatarError, setAvatarError] = useState(false);
  const [cachedAvatarError, setCachedAvatarError] = useState(false);

  useEffect(() => {
    setAvatarError(false);
    setCachedAvatarError(false);
  }, [userAvatar]);

  // Fallback to locally cached avatar if the backend container disk wiped the uploaded file (e.g. Render redeploy)
  const cachedLocalAvatar = user?.id ? localStorage.getItem(`mf_avatar_${user.id}`) : null;
  const userAvatarToRender = (!avatarError && userAvatar)
    ? userAvatar
    : (!cachedAvatarError && cachedLocalAvatar ? cachedLocalAvatar : null);

  const handleLogout = async () => {
    setIsProfileMenuOpen(false);
    setIsMobileMenuOpen(false);
    try {
      await authApi.logout();
    } catch {
      // Proceed with local teardown even if server logout fails
    }
    wsService.disconnect();
    logout();
    queryClient.clear();
    navigate('/');
  };

  return (
    <div className="min-h-screen flex flex-col bg-surface-muted dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-150">
      {/* Navbar */}
      <header className="sticky top-0 z-40 bg-surface/90 backdrop-blur-md border-b border-border-subtle shadow-sm transition-colors duration-150">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16 gap-1 sm:gap-4">
            {/* Left: Brand Logo */}
            <div className="flex items-center shrink-0 min-w-0">
              <Link to="/" className="flex items-center gap-2.5 group">
                <img
                  src="/logo.webp"
                  alt="MarketForge"
                  width={907}
                  height={180}
                  className="h-6 sm:h-9 w-auto object-contain transition-transform duration-200 group-hover:scale-[1.02] dark:hidden"
                />
                <img
                  src="/logo-dark.webp"
                  alt="MarketForge"
                  width={907}
                  height={180}
                  className="h-6 sm:h-9 w-auto object-contain transition-transform duration-200 group-hover:scale-[1.02] hidden dark:block"
                />
              </Link>
            </div>

            {/* Center: Primary Navigation (Centered & Balanced) */}
            <nav className="hidden lg:flex items-center gap-1 xl:gap-1.5">
              <Link
                to="/"
                className={`px-3.5 py-1.5 rounded-full text-sm font-medium transition-all whitespace-nowrap ${
                  location.pathname === '/' || location.pathname === '/home'
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                Home
              </Link>
              <Link
                to="/services"
                className={`px-3.5 py-1.5 rounded-full text-sm font-medium transition-all whitespace-nowrap ${
                  location.pathname === '/services' || location.pathname === '/explore'
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                Services
              </Link>
              <Link
                to="/jobs"
                className={`px-3.5 py-1.5 rounded-full text-sm font-medium transition-all whitespace-nowrap ${
                  location.pathname.startsWith('/jobs')
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                Job Board
              </Link>
              {featureFlags.assessmentsEnabled && (
                <Link
                  to="/assessments"
                  className={`px-3.5 py-1.5 rounded-full text-sm font-medium transition-all whitespace-nowrap ${
                    location.pathname === '/assessments'
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  Skill Badges
                </Link>
              )}
              <Link
                to="/contact"
                className={`px-3.5 py-1.5 rounded-full text-sm font-medium transition-all whitespace-nowrap ${
                  location.pathname === '/contact'
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                Contact Us
              </Link>
              {isAuthenticated && (
                <Link
                  to="/orders"
                  className={`px-3.5 py-1.5 rounded-full text-sm font-medium transition-all whitespace-nowrap ${
                    location.pathname.startsWith('/orders')
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  Orders
                </Link>
              )}
            </nav>

            {/* Right: Actions, Utilities & Profile */}
            <div className="flex items-center gap-0.5 sm:gap-2 shrink-0">
              {/* Universal Theme Toggle (hidden below sm; available inside mobile drawer) */}
              <ThemeToggle className="hidden sm:block" />

              {isAuthenticated ? (
                <>
                  {/* Seller Studio Pill */}
                  <Link
                    to="/seller-studio"
                    className="hidden xl:flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border-subtle text-xs font-semibold text-fg hover:border-primary-400 hover:text-primary-600 hover:bg-primary-50/50 transition-all whitespace-nowrap shrink-0"
                  >
                    <Palette size={14} className="text-primary-600" />
                    <span>Seller Studio</span>
                  </Link>

                  {/* Wishlist Link (hidden below sm; available inside mobile drawer) */}
                  <Link
                    to="/saved"
                    aria-label="Saved Services & Wishlist"
                    className="hidden sm:inline-flex min-h-[44px] min-w-[44px] items-center justify-center p-2 text-fg-muted hover:text-red-500 transition-colors rounded-xl hover:bg-surface-muted shrink-0"
                    title="Saved Services & Wishlist"
                  >
                    <Heart size={19} aria-hidden="true" />
                  </Link>

                  {/* Messages Link */}
                  <Link
                    to="/messages"
                    aria-label={unreadMessagesCount > 0 ? `Messages (${unreadMessagesCount} unread)` : 'Messages & Chat'}
                    className="relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center p-2 text-fg-muted hover:text-primary-600 transition-colors rounded-xl hover:bg-surface-muted shrink-0"
                    title="Messages & Chat"
                  >
                    <MessageSquare size={19} aria-hidden="true" />
                    {unreadMessagesCount > 0 && (
                      <span className="absolute -top-0.5 -right-0.5 bg-primary-700 text-white text-[10px] font-bold rounded-full w-4 h-4 flex items-center justify-center">
                        {unreadMessagesCount > 9 ? '9+' : unreadMessagesCount}
                      </span>
                    )}
                  </Link>

                  {/* Notification Center Popover */}
                  <div className="relative shrink-0" ref={notifRef}>
                    <button
                      type="button"
                      aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
                      aria-expanded={isNotificationsOpen}
                      aria-haspopup="dialog"
                      onClick={() => setIsNotificationsOpen((prev) => !prev)}
                      className={`relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center p-2 transition-colors rounded-xl ${
                        isNotificationsOpen
                          ? 'bg-primary-50 dark:bg-primary-950/35 text-primary-600 dark:text-primary-300'
                          : 'text-fg-muted hover:text-fg hover:bg-surface-muted'
                      }`}
                      title="Notifications"
                    >
                      <Bell size={19} aria-hidden="true" />
                      {unreadCount > 0 && (
                        <span className="absolute -top-0.5 -right-0.5 bg-red-500 text-white text-[10px] font-bold rounded-full w-4 h-4 flex items-center justify-center animate-pulse">
                          {unreadCount > 9 ? '9+' : unreadCount}
                        </span>
                      )}
                    </button>

                    {isNotificationsOpen && (
                      <div className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96 bg-surface rounded-2xl shadow-2xl border border-border-subtle py-3 z-50 animate-in fade-in zoom-in-95 duration-150">
                        {/* Popover Header */}
                        <div className="flex items-center justify-between px-4 pb-3 border-b border-border-subtle">
                          <div className="flex items-center gap-2">
                            <h3 className="font-bold text-fg text-sm">Notifications</h3>
                            {unreadCount > 0 && (
                              <span className="bg-primary-100 dark:bg-primary-950 text-primary-700 dark:text-primary-300 text-xs px-2 py-0.5 rounded-full font-semibold">
                                {unreadCount} new
                              </span>
                            )}
                          </div>
                          {unreadCount > 0 && (
                            <button type="button"
                              onClick={() => markAllReadMutation.mutate()}
                              disabled={markAllReadMutation.isPending}
                              className="text-xs font-medium text-primary-600 dark:text-primary-400 hover:text-primary-700 dark:hover:text-primary-300 flex items-center gap-1 hover:underline cursor-pointer"
                            >
                              <CheckCheck size={14} /> Mark all read
                            </button>
                          )}
                        </div>

                        {/* Popover Filter Tabs */}
                        <div className="flex items-center gap-2 px-4 py-2 bg-surface-muted border-b border-border-subtle">
                          <button type="button"
                            onClick={() => setNotificationTab('all')}
                            className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                              notificationTab === 'all'
                                ? 'bg-surface text-fg shadow-sm'
                                : 'text-fg-muted hover:text-fg'
                            }`}
                          >
                            All ({notifications.length})
                          </button>
                          <button type="button"
                            onClick={() => setNotificationTab('unread')}
                            className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                              notificationTab === 'unread'
                                ? 'bg-surface text-primary-600 dark:text-primary-400 shadow-sm'
                                : 'text-fg-muted hover:text-fg'
                            }`}
                          >
                            Unread ({unreadCount})
                          </button>
                        </div>

                        {/* Notifications List */}
                        <div className="max-h-80 overflow-y-auto divide-y divide-gray-50 dark:divide-slate-800/80">
                          {isLoadingNotifications ? (
                            <div className="p-4 space-y-3">
                              {[1, 2, 3].map((i) => (
                                <div key={i} className="animate-pulse flex items-start gap-3">
                                  <div className="w-8 h-8 rounded-full bg-surface-muted shrink-0" />
                                  <div className="space-y-1.5 flex-1">
                                    <div className="h-3 bg-surface-muted rounded w-3/4" />
                                    <div className="h-2.5 bg-surface-muted rounded w-1/2" />
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : filteredNotifications.length === 0 ? (
                            <div className="py-8 text-center px-4">
                              <div className="w-10 h-10 rounded-full bg-surface-muted text-fg-muted flex items-center justify-center mx-auto mb-2">
                                <Bell size={18} />
                              </div>
                              <p className="text-sm font-medium text-fg">No notifications</p>
                              <p className="text-xs text-fg-muted mt-0.5">
                                {notificationTab === 'unread'
                                  ? "You're all caught up with unread messages!"
                                  : 'Activity on orders and chats will appear here.'}
                              </p>
                            </div>
                          ) : (
                            filteredNotifications.map((notif) => {
                              const isUnread = !notif.readAt;
                              return (
                                <button
                                  type="button"
                                  key={notif.id}
                                  onClick={() => handleNotificationClick(notif)}
                                  className={`w-full text-left p-3.5 flex items-start gap-3 cursor-pointer transition-colors relative hover:bg-surface-muted focus:outline-none focus:bg-surface-muted ${
                                    isUnread ? 'bg-primary-50/30 dark:bg-primary-950/20' : 'bg-surface'
                                  }`}
                                >
                                  <div className="w-8 h-8 rounded-xl bg-surface-muted flex items-center justify-center shrink-0 mt-0.5 shadow-sm text-fg">
                                    {getNotificationIcon(notif.type, notif.title)}
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center justify-between gap-2">
                                      <p className={`text-xs font-semibold truncate ${isUnread ? 'text-fg' : 'text-fg'}`}>
                                        {notif.title}
                                      </p>
                                      <span className="text-[10px] text-fg-muted shrink-0">
                                        {formatRelativeTime(notif.createdAt)}
                                      </span>
                                    </div>
                                    <p className="text-xs text-fg-muted line-clamp-2 mt-0.5">
                                      {notif.message}
                                    </p>
                                  </div>
                                  {isUnread && (
                                    <div className="w-2 h-2 rounded-full bg-primary-600 shrink-0 mt-1.5" title="Unread" />
                                  )}
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* User Profile Menu (click & keyboard operated, touch-friendly) */}
                  <div className="relative shrink-0" ref={profileMenuRef}>
                    <button
                      type="button"
                      aria-expanded={isProfileMenuOpen}
                      aria-controls="profile-dropdown-menu"
                      onClick={() => setIsProfileMenuOpen((prev) => !prev)}
                      className="flex items-center gap-2 min-h-[44px] min-w-[44px] justify-center p-1 sm:p-1.5 rounded-xl hover:bg-surface-muted transition-colors focus:outline-none focus:ring-2 focus:ring-primary-500"
                    >
                      {userAvatarToRender ? (
                        <img
                          src={getMediaUrl(userAvatarToRender)}
                          alt={user?.name || 'User'}
                          onError={() => {
                            if (userAvatar && !avatarError && cachedLocalAvatar) {
                              setAvatarError(true);
                            } else {
                              setAvatarError(true);
                              setCachedAvatarError(true);
                            }
                          }}
                          className="w-8 h-8 rounded-full object-cover ring-2 ring-primary-100 dark:ring-primary-900/40 shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-primary-100 dark:bg-primary-950 text-primary-700 dark:text-primary-300 font-bold text-xs flex items-center justify-center shrink-0">
                          {getInitials(user?.name || 'U')}
                        </div>
                      )}
                      <span className="hidden sm:inline-block text-xs font-semibold text-fg max-w-[110px] truncate whitespace-nowrap">
                        {user?.name}
                      </span>
                      <ChevronDown size={14} aria-hidden="true" className={`text-fg-muted hidden sm:block shrink-0 transition-transform ${isProfileMenuOpen ? 'rotate-180' : ''}`} />
                    </button>

                    {isProfileMenuOpen && (
                    <div
                      id="profile-dropdown-menu"
                      role="presentation"
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest('a, button')) {
                          setIsProfileMenuOpen(false);
                        }
                      }}
                      className="absolute right-0 mt-1 w-56 bg-surface rounded-2xl shadow-xl border border-border-subtle py-1.5 z-50 animate-in fade-in zoom-in-95 duration-150"
                    >
                      <div className="px-4 py-2.5 border-b border-border-subtle flex items-center gap-2.5">
                        {userAvatarToRender ? (
                          <img
                            src={getMediaUrl(userAvatarToRender)}
                            alt={user?.name || 'User'}
                            onError={() => {
                              setAvatarError(true);
                              setCachedAvatarError(true);
                            }}
                            className="w-9 h-9 rounded-full object-cover ring-1 ring-gray-200 dark:ring-slate-700 shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-primary-100 dark:bg-primary-950 text-primary-700 dark:text-primary-300 font-bold text-xs flex items-center justify-center shrink-0">
                            {getInitials(user?.name || 'U')}
                          </div>
                        )}
                        <div className="overflow-hidden min-w-0">
                          <p className="text-sm font-semibold text-fg truncate">{user?.name}</p>
                          <p className="text-xs text-fg-muted truncate">{user?.email}</p>
                        </div>
                      </div>
                      <Link
                        to="/profile"
                        className="w-full flex items-center gap-2 px-4 py-2 text-sm text-fg hover:bg-surface-muted transition-colors"
                      >
                        <User size={16} /> View Profile
                      </Link>
                      <Link
                        to="/seller-studio"
                        className="w-full flex items-center gap-2 px-4 py-2 text-sm text-fg hover:bg-surface-muted transition-colors"
                      >
                        <Palette size={16} /> Seller Studio
                      </Link>
                      <Link
                        to="/orders"
                        className="w-full flex items-center gap-2 px-4 py-2 text-sm text-fg hover:bg-surface-muted transition-colors"
                      >
                        <ShoppingBag size={16} /> My Orders
                      </Link>
                      <Link
                        to="/saved"
                        className="w-full flex items-center gap-2 px-4 py-2 text-sm text-fg hover:bg-surface-muted transition-colors"
                      >
                        <Heart size={16} /> Saved Services
                      </Link>
                      <Link
                        to="/wallet"
                        className="w-full flex items-center gap-2 px-4 py-2 text-sm text-fg hover:bg-surface-muted transition-colors"
                      >
                        <Wallet size={16} /> Wallet & Escrow
                      </Link>
                      {featureFlags.assessmentsEnabled && (
                        <Link
                          to="/assessments"
                          className="w-full flex items-center gap-2 px-4 py-2 text-sm text-fg hover:bg-surface-muted transition-colors"
                        >
                          <Award size={16} /> Skill Assessments
                        </Link>
                      )}
                      <Link
                        to="/jobs/new"
                        className="w-full flex items-center gap-2 px-4 py-2 text-sm text-primary-600 dark:text-primary-400 font-medium hover:bg-primary-50 dark:hover:bg-primary-950/40 transition-colors"
                      >
                        <PlusCircle size={16} /> Post a Job
                      </Link>
                      <Link
                        to="/messages"
                        className="w-full flex items-center justify-between px-4 py-2 text-sm text-fg hover:bg-surface-muted transition-colors"
                      >
                        <span className="flex items-center gap-2">
                          <MessageSquare size={16} /> Messages & Chat
                        </span>
                        {unreadMessagesCount > 0 && (
                          <span className="bg-primary-100 dark:bg-primary-950 text-primary-700 dark:text-primary-300 text-xs px-2 py-0.5 rounded-full font-bold">
                            {unreadMessagesCount}
                          </span>
                        )}
                      </Link>
                      {user?.isAdmin && (
                        <Link
                          to="/admin"
                          className="w-full flex items-center gap-2 px-4 py-2 text-sm text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors"
                        >
                          <Shield size={16} /> Admin Portal
                        </Link>
                      )}
                      <button type="button" onClick={handleLogout}
                        className="w-full flex items-center gap-2 px-4 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors border-t border-border-subtle">
                        <LogOut size={16} /> Sign Out
                      </button>
                    </div>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => openModal('auth', { mode: 'login' })}
                    className="text-sm font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white px-3.5 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => openModal('auth', { mode: 'register' })}
                    className="text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-primary-700 dark:hover:bg-primary-600 px-4 py-2 rounded-xl transition-all shadow-sm hover:shadow cursor-pointer"
                  >
                    Get Started
                  </button>
                </>
              )}

              {/* Mobile Hamburger Menu Button */}
              <button
                type="button"
                aria-expanded={isMobileMenuOpen}
                onClick={() => setIsMobileMenuOpen((prev) => !prev)}
                className="lg:hidden inline-flex min-h-[44px] min-w-[44px] items-center justify-center p-2 text-fg-muted hover:text-fg rounded-xl hover:bg-surface-muted transition-colors"
                aria-label="Toggle navigation menu"
              >
                {isMobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {isMobileMenuOpen && (
          <div className="lg:hidden border-t border-border-subtle bg-surface px-4 py-3 space-y-1 shadow-lg animate-in slide-in-from-top-2 duration-150">
            <Link
              to="/"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold ${
                location.pathname === '/' ? 'text-primary-600 dark:text-primary-400 bg-primary-50/50 dark:bg-primary-950/40' : 'text-fg hover:bg-surface-muted'
              }`}
            >
              Home
            </Link>
            <Link
              to="/services"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold ${
                location.pathname === '/services' || location.pathname === '/explore' ? 'text-primary-600 dark:text-primary-400 bg-primary-50/50 dark:bg-primary-950/40' : 'text-fg hover:bg-surface-muted'
              }`}
            >
              Services
            </Link>
            <Link
              to="/jobs"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`flex items-center px-3 py-2 rounded-xl text-sm font-semibold ${
                location.pathname.startsWith('/jobs') ? 'text-primary-600 dark:text-primary-400 bg-primary-50/50 dark:bg-primary-950/40' : 'text-fg hover:bg-surface-muted'
              }`}
            >
              Job Board
            </Link>
            {featureFlags.assessmentsEnabled && (
              <Link
                to="/assessments"
                onClick={() => setIsMobileMenuOpen(false)}
                className={`flex items-center px-3 py-2 rounded-xl text-sm font-semibold ${
                  location.pathname === '/assessments' ? 'text-primary-600 dark:text-primary-400 bg-primary-50/50 dark:bg-primary-950/40' : 'text-fg hover:bg-surface-muted'
                }`}
              >
                Skill Badges
              </Link>
            )}
            <Link
              to="/contact"
              onClick={() => setIsMobileMenuOpen(false)}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold ${
                location.pathname === '/contact' ? 'text-primary-600 dark:text-primary-400 bg-primary-50/50 dark:bg-primary-950/40' : 'text-fg hover:bg-surface-muted'
              }`}
            >
              Contact Us
            </Link>
            {isAuthenticated && (
              <>
                <Link
                  to="/orders"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold text-fg hover:bg-surface-muted"
                >
                  <ShoppingBag size={16} /> Orders
                </Link>
                <Link
                  to="/seller-studio"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold text-fg hover:bg-surface-muted"
                >
                  <Palette size={16} /> Seller Studio
                </Link>
                <Link
                  to="/saved"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold text-fg hover:bg-surface-muted"
                >
                  <Heart size={16} /> Saved Services
                </Link>
                <Link
                  to="/wallet"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold text-fg hover:bg-surface-muted"
                >
                  <Wallet size={16} /> Wallet & Escrow
                </Link>
              </>
            )}

            {/* Mobile Theme Appearance Row */}
            <div className="pt-2 mt-2 border-t border-border-subtle flex items-center justify-between px-3 py-1.5 text-xs text-fg-muted">
              <span className="font-semibold">Theme</span>
              <div className="flex items-center gap-1 bg-surface-muted p-1 rounded-xl">
                <button
                  type="button"
                  aria-label="Light mode"
                  aria-pressed={theme === 'light'}
                  onClick={() => setTheme('light')}
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    theme === 'light' ? 'bg-surface dark:bg-slate-700 text-amber-500 shadow-sm' : 'text-fg-muted'
                  }`}
                  title="Light mode"
                >
                  <Sun size={15} />
                </button>
                <button
                  type="button"
                  aria-label="Dark mode"
                  aria-pressed={theme === 'dark'}
                  onClick={() => setTheme('dark')}
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    theme === 'dark' ? 'bg-surface dark:bg-slate-700 text-primary-400 shadow-sm' : 'text-fg-muted'
                  }`}
                  title="Dark mode"
                >
                  <Moon size={15} />
                </button>
                <button
                  type="button"
                  aria-label="System mode"
                  aria-pressed={theme === 'system'}
                  onClick={() => setTheme('system')}
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    theme === 'system' ? 'bg-surface dark:bg-slate-700 text-primary-600 dark:text-primary-400 shadow-sm' : 'text-fg-muted'
                  }`}
                  title="System mode"
                >
                  <Laptop size={15} />
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Main Content with Route Transition Automation */}
      <main className="flex-1">
        <div key={location.pathname} className="animate-page-enter w-full">
          <Outlet />
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-surface border-t border-border-subtle py-8 mt-auto transition-colors duration-150">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-3 text-center sm:text-left">
              <img src="/logo.webp" alt="MarketForge" width={907} height={180} className="h-7 w-auto object-contain opacity-90 dark:hidden" />
              <img src="/logo-dark.webp" alt="MarketForge" width={907} height={180} className="h-7 w-auto object-contain opacity-90 hidden dark:block" />
              <span className="hidden sm:inline text-xs text-slate-300 dark:text-slate-600" aria-hidden="true">|</span>
              <p className="text-xs text-fg-muted">© 2026 MarketForge. All rights reserved.</p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-0">
              <Link to="/about" className="inline-flex min-h-[44px] items-center text-sm font-medium text-fg-muted hover:text-primary-600 dark:hover:text-primary-400 transition-colors">About Us</Link>
              <Link to="/services" className="inline-flex min-h-[44px] items-center text-sm font-medium text-fg-muted hover:text-primary-600 dark:hover:text-primary-400 transition-colors">Services</Link>
              <Link to="/contact" className="inline-flex min-h-[44px] items-center text-sm font-medium text-fg-muted hover:text-primary-600 dark:hover:text-primary-400 transition-colors">Contact</Link>
              <Link to="/about" className="inline-flex min-h-[44px] items-center text-sm font-medium text-fg-muted hover:text-primary-600 dark:hover:text-primary-400 transition-colors">Terms</Link>
              <Link to="/about" className="inline-flex min-h-[44px] items-center text-sm font-medium text-fg-muted hover:text-primary-600 dark:hover:text-primary-400 transition-colors">Privacy</Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
