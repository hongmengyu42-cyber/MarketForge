import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { sellerApi, messagingApi, portfolioApi, assessmentsApi, reviewsApi } from '@/api';
import { useAuthStore, useUIStore } from '@/store';
import { useFeatureFlags } from '@/hooks/useFeatureFlags';
import { formatPrice, formatDate, getInitials, getMediaUrl, toSafeExternalUrl } from '@/utils';
import {
  Star,
  Clock,
  CheckCircle,
  MessageSquare,
  Shield,
  Layers,
  Send,
  X,
  ArrowLeft,
  Eye,
  Award,
  ExternalLink,
  Briefcase,
  Trophy,
  CheckCircle2,
  Calendar,
  ThumbsUp,
  Lock
} from 'lucide-react';
import toast from 'react-hot-toast';
import type { Listing, PortfolioItem, UserSkillBadge, Review as ReviewType, SellerReputation } from '@/types';
import ProfilePictureViewerModal from '@/components/modals/ProfilePictureViewerModal';

interface PublicSellerData {
  id: number;
  userId?: number;
  name: string;
  displayName: string;
  bio?: string;
  avatarUrl?: string;
  averageRating: number;
  avgQualityRating?: number;
  avgCommunicationRating?: number;
  avgDeadlineRating?: number;
  recommendationRate?: number;
  isTopRated?: boolean;
  reviewCount: number;
  completedOrdersCount: number;
  hourlyRate?: number;
  createdAt?: string;
  listings: Listing[];
}

export default function PublicSellerProfilePage() {
  const { id } = useParams<{ id: string }>();
  const sellerId = Number(id);
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuthStore();
  const featureFlags = useFeatureFlags();
  const { openModal } = useUIStore();

  const [messageOpen, setMessageOpen] = useState(false);
  const [messageBody, setMessageBody] = useState('');
  const [isAvatarViewerOpen, setIsAvatarViewerOpen] = useState(false);
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const [selectedPortfolio, setSelectedPortfolio] = useState<PortfolioItem | null>(null);

  useEffect(() => {
    setAvatarLoadError(false);
    setSelectedPortfolio(null);
    setMessageOpen(false);
    setMessageBody('');
    setIsAvatarViewerOpen(false);
  }, [sellerId]);

  // Fetch public seller details
  const { data: sellerData, isLoading, isError } = useQuery({
    queryKey: ['public-seller', sellerId],
    queryFn: () => sellerApi.getPublic(sellerId),
    enabled: !isNaN(sellerId),
  });
  const seller: PublicSellerData | undefined = sellerData?.data?.data;
  const targetUserId = seller?.userId || seller?.id;

  // Fetch portfolio items for this seller
  const { data: portfolioResp } = useQuery({
    queryKey: ['seller-portfolio', targetUserId],
    queryFn: () => portfolioApi.getForUser(targetUserId!),
    enabled: targetUserId != null,
  });
  const portfolioItems: PortfolioItem[] = portfolioResp?.data?.data || [];

  // Fetch verified badges for this seller (only when assessments flag is ON)
  const { data: badgesResp } = useQuery({
    queryKey: ['seller-badges', targetUserId],
    queryFn: () => assessmentsApi.getUserBadges(targetUserId!),
    enabled: targetUserId != null && featureFlags.assessmentsEnabled,
  });
  const badges: UserSkillBadge[] = badgesResp?.data?.data || [];

  // Fetch seller double-blind reputation & verified reviews
  const { data: repData } = useQuery({
    queryKey: ['seller-reputation', targetUserId],
    queryFn: () => reviewsApi.getSellerReputation(targetUserId!),
    enabled: targetUserId != null,
  });
  const reputation = repData?.data?.data as SellerReputation | undefined;

  const { data: reviewsData } = useQuery({
    queryKey: ['seller-reviews', targetUserId],
    queryFn: () => reviewsApi.getForSeller(targetUserId!),
    enabled: targetUserId != null,
  });
  const reviewsList = (reviewsData?.data?.data?.content || []) as ReviewType[];

  // Messaging mutation
  const messageMutation = useMutation({
    mutationFn: (body: string) => {
      const firstListingId = seller?.listings && seller.listings.length > 0 ? seller.listings[0].id : undefined;
      return messagingApi.startConversation({
        sellerId: targetUserId,
        listingId: firstListingId,
        body
      });
    },
    onSuccess: (res) => {
      toast.success('Inquiry sent to freelancer!');
      setMessageBody('');
      setMessageOpen(false);
      const convId = res.data?.data?.id;
      if (convId) {
        navigate(`/messages?conversationId=${convId}`);
      } else {
        navigate('/messages');
      }
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to send message';
      toast.error(msg);
    },
  });

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      openModal('auth');
      return;
    }
    if (targetUserId != null && user?.id === targetUserId) {
      toast.error('You cannot message yourself');
      return;
    }
    if (!messageBody.trim()) return;
    messageMutation.mutate(messageBody.trim());
  };

  if (isLoading) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-12 animate-pulse space-y-6">
        <div className="h-48 bg-surface-muted rounded-3xl" />
        <div className="h-8 bg-surface-muted rounded w-1/3" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="h-40 bg-surface-muted rounded-2xl" />
          <div className="h-40 bg-surface-muted rounded-2xl" />
          <div className="h-40 bg-surface-muted rounded-2xl" />
        </div>
      </div>
    );
  }

  if (isError || !seller) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <h2 className="text-2xl font-bold text-fg">Freelancer Profile Not Found</h2>
        <p className="text-sm text-fg-muted">
          The seller profile you are looking for does not exist or may have been deactivated.
        </p>
        <Link to="/services" className="btn-primary inline-flex items-center gap-2">
          <ArrowLeft size={16} /> Back to Marketplace
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Freelancer Hero Card */}
      <div className="relative rounded-3xl overflow-hidden bg-surface border border-border-subtle shadow-sm">
        {/* Banner */}
        <div className="h-44 sm:h-52 bg-gradient-to-r from-primary-700 via-primary-800 to-indigo-900 relative">
          <div className="absolute inset-0 bg-black/10" />
        </div>

        {/* Content */}
        <div className="px-6 sm:px-10 pb-8 relative">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-16 sm:-mt-20 mb-4">
            <div className="relative group">
              <button
                type="button"
                aria-label="View profile picture"
                onClick={() => setIsAvatarViewerOpen(true)}
                className="w-28 h-28 sm:w-32 sm:h-32 rounded-2xl ring-4 ring-white shadow-xl overflow-hidden bg-surface flex items-center justify-center cursor-pointer relative focus:outline-none focus:ring-4 focus:ring-primary-500"
                title="Click to view profile picture"
              >
                {seller.avatarUrl && !avatarLoadError ? (
                  <img
                    src={getMediaUrl(seller.avatarUrl)}
                    alt={seller.displayName}
                    onError={() => setAvatarLoadError(true)}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-primary-600 to-indigo-700 text-white flex items-center justify-center text-3xl font-black">
                    {getInitials(seller.displayName || seller.name)}
                  </div>
                )}
                {/* Hover View Overlay */}
                <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white gap-1 backdrop-blur-[1px]">
                  <Eye size={24} className="drop-shadow" />
                  <span className="text-xs font-semibold drop-shadow">View Photo</span>
                </div>
              </button>
              <div className="absolute bottom-1 right-1 w-5 h-5 bg-green-500 rounded-full ring-2 ring-white" />
            </div>

            <button type="button"
              onClick={() => setMessageOpen(true)}
              className="btn-primary flex items-center gap-2 self-start sm:self-auto py-2.5 px-6 shadow-md"
            >
              <MessageSquare size={16} /> Contact Freelancer
            </button>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-fg">{seller.displayName}</h1>
              {featureFlags.topRatedAutoPromotionEnabled && (reputation?.isTopRated || seller.isTopRated) && (
                <span className="font-bold text-xs px-3 py-1 rounded-full flex items-center gap-1.5 bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-500 text-amber-950 shadow-sm border border-amber-300/80 dark:border-amber-500/60">
                  <Trophy size={13} className="text-amber-950 fill-amber-950" />
                  <span>Top Rated Freelancer</span>
                </span>
              )}
              <span className="badge-blue font-semibold text-xs px-2.5 py-0.5 rounded-full">
                Freelancer Pro
              </span>
              <span className="badge-green font-semibold text-xs px-2.5 py-0.5 rounded-full flex items-center gap-1">
                <CheckCircle size={12} /> ID Verified
              </span>
            </div>

            {/* Quick Metrics */}
            <div className="flex flex-wrap items-center gap-6 text-sm text-fg-muted pt-1">
              <div className="flex items-center gap-1.5">
                <Star size={16} className="rating-star" />
                <span className="font-bold text-fg">
                  {(reputation?.averageRating ?? seller.averageRating)?.toFixed(1) || '5.0'}
                </span>
                <span className="text-fg-muted">({reputation?.reviewCount ?? seller.reviewCount ?? 0} reviews)</span>
              </div>

              {(reputation?.recommendationRate != null || seller.recommendationRate != null) && (
                <div className="flex items-center gap-1 text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-100 font-semibold text-xs dark:bg-emerald-950/35 dark:text-emerald-300 dark:border-emerald-800/40">
                  <ThumbsUp size={12} />
                  <span>{reputation?.recommendationRate ?? seller.recommendationRate}% Recommended</span>
                </div>
              )}

              <div>
                <span className="font-bold text-fg">{seller.completedOrdersCount || 0}</span> orders completed
              </div>

              {seller.hourlyRate != null && (
                <div className="flex items-center gap-1">
                  <span className="text-fg-muted">Rate:</span>
                  <span className="font-bold text-fg">{formatPrice(seller.hourlyRate)}/hr</span>
                </div>
              )}

              {seller.createdAt && (
                <div className="text-xs text-fg-muted flex items-center gap-1">
                  <Clock size={14} /> Member since {formatDate(seller.createdAt)}
                </div>
              )}
            </div>

            {/* Bio */}
            {seller.bio && (
              <div className="pt-2 text-sm text-fg leading-relaxed max-w-3xl whitespace-pre-line">
                {seller.bio}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ──── VERIFIED SKILL BADGES ──── */}
      {badges.length > 0 && (
        <div className="bg-surface rounded-3xl border border-border-subtle p-6 sm:p-8 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold text-fg flex items-center gap-2">
                <Trophy className="text-amber-500 w-5 h-5" />
                Verified Skill Credentials ({badges.length})
              </h2>
              <p className="text-xs text-fg-muted">
                Certified through MarketForge standardized technical examinations.
              </p>
            </div>
            <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-100 flex items-center gap-1 dark:bg-emerald-950/35 dark:text-emerald-300 dark:border-emerald-800/40">
              <CheckCircle2 className="w-3.5 h-3.5" /> 100% Proctored & Tested
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-1">
            {badges.map((b) => (
              <div
                key={b.id}
                className="p-4 rounded-2xl bg-gradient-to-br from-amber-50/60 to-emerald-50/40 dark:from-amber-950/50 dark:to-emerald-950/40 border border-amber-200/80 dark:border-amber-800/50 flex items-center gap-3.5 shadow-sm"
              >
                <div className="w-11 h-11 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold shadow-sm flex-shrink-0">
                  <Award className="w-6 h-6" />
                </div>
                <div className="space-y-0.5 overflow-hidden">
                  <div className="flex items-center gap-2">
                    <h4 className="font-bold text-fg text-sm truncate">{b.skillName}</h4>
                    <span className="text-[10px] font-bold text-amber-900 bg-amber-100 px-2 py-0.2 rounded-full border border-amber-200 dark:bg-amber-950/35 dark:text-amber-300 dark:border-amber-800/40">
                      {b.badgeLevel}
                    </span>
                  </div>
                  <p className="text-xs text-fg-muted">
                    Score: <strong className="text-emerald-700 font-bold dark:text-emerald-300">{b.score}%</strong> • Verified Pro
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ──── FEATURED PORTFOLIO & CASE STUDIES ──── */}
      {portfolioItems.length > 0 && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold text-fg flex items-center gap-2">
                <Briefcase className="text-primary-600 w-5 h-5" />
                Portfolio & Case Studies ({portfolioItems.length})
              </h2>
              <p className="text-xs text-fg-muted">
                Real client work, architecture diagrams, and delivered solutions.
              </p>
            </div>
            <span className="text-xs text-fg-muted font-medium">Click any project to inspect</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {portfolioItems.map((p) => (
              <button
                type="button"
                key={p.id}
                onClick={() => setSelectedPortfolio(p)}
                className="w-full text-left bg-surface rounded-3xl border border-border-subtle overflow-hidden shadow-sm hover:shadow-md transition-all cursor-pointer group flex flex-col justify-between focus:outline-none focus:ring-2 focus:ring-primary-500"
              >
                <div>
                  <div className="h-48 bg-surface-muted overflow-hidden relative">
                    {p.thumbnailUrl ? (
                      <img
                        src={p.thumbnailUrl}
                        alt={p.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full bg-primary-50 dark:bg-primary-950/50 flex items-center justify-center text-primary-300 dark:text-primary-400 font-bold text-3xl">
                        {p.title[0]}
                      </div>
                    )}
                    {p.completionDate && (
                      <div className="absolute top-3 left-3 bg-black/60 backdrop-blur-md text-white text-[10px] font-semibold px-2.5 py-1 rounded-full flex items-center gap-1">
                        <Calendar className="w-3 h-3" /> {p.completionDate}
                      </div>
                    )}
                  </div>

                  <div className="p-5 space-y-2.5">
                    <h3 className="text-base font-bold text-fg group-hover:text-primary-600 transition-colors line-clamp-1">
                      {p.title}
                    </h3>
                    <p className="text-xs text-fg-muted line-clamp-2 leading-relaxed">
                      {p.description}
                    </p>

                    {/* Skills pills */}
                    {p.skills && p.skills.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {p.skills.slice(0, 3).map((s, idx) => (
                          <span
                            key={idx}
                            className="text-[10px] font-semibold bg-surface-muted text-fg px-2 py-0.5 rounded-md"
                          >
                            {s}
                          </span>
                        ))}
                        {p.skills.length > 3 && (
                          <span className="text-[10px] text-fg-muted font-medium">
                            +{p.skills.length - 3} more
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="w-full px-5 py-3 bg-surface-muted border-t border-border-subtle flex items-center justify-between text-xs font-semibold text-primary-600 dark:text-primary-400">
                  <span>View Project Case Study</span>
                  <ExternalLink className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Services Section */}
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-fg flex items-center gap-2">
            <Layers className="text-primary-600" />
            Services by {seller.displayName} ({seller.listings?.length || 0})
          </h2>
          <span className="text-xs text-fg-muted">Fixed-price escrow packages</span>
        </div>

        {seller.listings && seller.listings.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {seller.listings.map((item) => (
              <Link
                key={item.id}
                to={`/listings/${item.slug}`}
                className="card-hover group overflow-hidden border border-border-subtle"
              >
                <div className="h-44 bg-surface-muted overflow-hidden relative">
                  {item.imageUrls && item.imageUrls.length > 0 ? (
                    <img
                      src={item.imageUrls[0]}
                      alt={item.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-3xl font-bold text-primary-300 dark:text-primary-400 bg-primary-50 dark:bg-primary-950/50">
                      {item.title[0]}
                    </div>
                  )}
                </div>

                <div className="p-4 space-y-2">
                  <h3 className="text-sm font-bold text-fg group-hover:text-primary-600 line-clamp-2 transition-colors">
                    {item.title}
                  </h3>

                  <div className="flex items-center gap-1 text-xs text-fg-muted">
                    <Star size={13} className="rating-star" />
                    <span className="font-bold">{item.averageRating?.toFixed(1) || '5.0'}</span>
                    <span className="text-fg-muted">({item.reviewCount || 0})</span>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t text-xs">
                    <span className="text-fg-muted flex items-center gap-1">
                      <Clock size={12} /> {item.deliveryDays}d delivery
                    </span>
                    <span className="text-base font-extrabold text-fg">
                      {formatPrice(item.priceAmount)}
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="card p-12 text-center text-fg-muted">
            This seller does not have any active public listings at this time.
          </div>
        )}
      </div>

      {/* ──── VERIFIED CLIENT REVIEWS & DOUBLE-BLIND REPUTATION SCORECARD ──── */}
      <div className="bg-surface rounded-3xl border border-border-subtle p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border-subtle pb-5">
          <div>
            <h2 className="text-xl font-bold text-fg flex items-center gap-2">
              <Star className="text-amber-500 fill-amber-500 w-5 h-5" />
              Verified Client Reviews & Reputation ({reputation?.reviewCount ?? reviewsList.length})
            </h2>
            <p className="text-xs text-fg-muted">
              Evaluated via MarketForge's Double-Blind Feedback Protocol for authentic ratings without retaliation.
            </p>
          </div>
          <span className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 px-3 py-1 rounded-full border border-indigo-100 flex items-center gap-1.5 self-start sm:self-auto dark:bg-indigo-950/35 dark:text-indigo-300 dark:border-indigo-800/40">
            <Lock size={12} /> Double-Blind Verified
          </span>
        </div>

        {/* Reputation Scorecard Breakdown */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 p-6 rounded-2xl bg-gradient-to-br from-slate-50 to-primary-50/20 dark:from-slate-800/80 dark:to-indigo-950/30 border border-border-subtle">
          {/* Overall Score */}
          <div className="text-center md:border-r border-border-subtle pr-4 flex flex-col items-center justify-center space-y-2">
            <span className="text-4xl font-extrabold text-fg">
              {(reputation?.averageRating ?? seller.averageRating)?.toFixed(1) || '5.0'}
            </span>
            <div className="flex items-center gap-1 text-amber-500">
              {[1, 2, 3, 4, 5].map((star) => (
                <Star
                  key={star}
                  size={18}
                  className={star <= Math.round(reputation?.averageRating ?? seller.averageRating ?? 5) ? 'fill-amber-500' : 'text-slate-300 dark:text-slate-600'}
                />
              ))}
            </div>
            <p className="text-xs text-fg-muted font-medium">
              Based on {reputation?.reviewCount ?? reviewsList.length} completed contracts
            </p>
            {(reputation?.recommendationRate != null || seller.recommendationRate != null) && (
              <span className="text-xs font-bold text-emerald-700 bg-emerald-100/80 px-2.5 py-0.5 rounded-full flex items-center gap-1 dark:bg-emerald-950/35 dark:text-emerald-300">
                <ThumbsUp size={11} /> {reputation?.recommendationRate ?? seller.recommendationRate}% would recommend
              </span>
            )}
          </div>

          {/* Category Dimensions */}
          <div className="space-y-3.5 md:border-r border-border-subtle px-2 flex flex-col justify-center">
            <h4 className="text-xs font-bold text-fg uppercase tracking-wider mb-1">
              Performance Dimensions
            </h4>

            {/* Quality */}
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-fg-muted font-medium">Quality of Delivery</span>
                <span className="font-bold text-fg">{(reputation?.avgQualityRating || 5.0).toFixed(1)} / 5.0</span>
              </div>
              <div className="w-full bg-surface-muted rounded-full h-2">
                <div
                  className="bg-primary-600 h-2 rounded-full"
                  style={{ width: `${((reputation?.avgQualityRating || 5.0) / 5) * 100}%` }}
                />
              </div>
            </div>

            {/* Communication */}
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-fg-muted font-medium">Communication</span>
                <span className="font-bold text-fg">{(reputation?.avgCommunicationRating || 5.0).toFixed(1)} / 5.0</span>
              </div>
              <div className="w-full bg-surface-muted rounded-full h-2">
                <div
                  className="bg-emerald-500 h-2 rounded-full"
                  style={{ width: `${((reputation?.avgCommunicationRating || 5.0) / 5) * 100}%` }}
                />
              </div>
            </div>

            {/* Deadlines */}
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-fg-muted font-medium">On-Time Milestones</span>
                <span className="font-bold text-fg">{(reputation?.avgDeadlineRating || 5.0).toFixed(1)} / 5.0</span>
              </div>
              <div className="w-full bg-surface-muted rounded-full h-2">
                <div
                  className="bg-amber-500 h-2 rounded-full"
                  style={{ width: `${((reputation?.avgDeadlineRating || 5.0) / 5) * 100}%` }}
                />
              </div>
            </div>
          </div>

          {/* Star Distribution */}
          <div className="space-y-2 pl-2 flex flex-col justify-center">
            <h4 className="text-xs font-bold text-fg uppercase tracking-wider mb-1">
              Rating Distribution
            </h4>
            {[5, 4, 3, 2, 1].map((star) => {
              const count = reputation?.ratingDistribution ? reputation.ratingDistribution[star] || 0 : 0;
              const total = reputation?.reviewCount || 1;
              const pct = total > 0 ? (count / total) * 100 : 0;
              return (
                <div key={star} className="flex items-center gap-2 text-xs text-fg-muted">
                  <span className="w-6 font-semibold">{star} ★</span>
                  <div className="flex-1 bg-surface-muted rounded-full h-1.5">
                    <div
                      className="bg-amber-400 h-1.5 rounded-full"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-6 text-right text-[11px] text-fg-muted">{count}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Reviews List */}
        {reviewsList.length === 0 ? (
          <div className="text-center py-8 text-fg-muted text-sm">
            No public reviews yet. Once orders are completed and double-blind feedback is submitted, verified client testimonials will appear here.
          </div>
        ) : (
          <div className="space-y-4 divide-y divide-border-subtle">
            {reviewsList.map((rev) => (
              <div key={rev.id} className="pt-4 first:pt-0 space-y-2.5">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-full bg-primary-100 text-primary-700 dark:bg-primary-950/70 dark:text-primary-300 font-bold flex items-center justify-center text-xs">
                      {getInitials(rev.reviewerName || rev.reviewer?.name || 'Client')}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-fg">
                        {rev.reviewerName || rev.reviewer?.name || 'Verified Client'}
                      </p>
                      {rev.listingTitle && (
                        <p className="text-[10px] text-fg-muted truncate max-w-xs">{rev.listingTitle}</p>
                      )}
                    </div>
                  </div>
                  <span className="text-[11px] text-fg-muted font-medium">
                    {formatDate(rev.revealedAt || rev.createdAt)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        size={14}
                        className={s <= rev.rating ? 'text-amber-500 fill-amber-500' : 'text-slate-300 dark:text-slate-600'}
                      />
                    ))}
                    <span className="text-xs font-bold text-fg ml-1">{rev.rating}.0</span>
                  </div>

                  {rev.qualityRating && (
                    <span className="text-[10px] font-semibold text-fg-muted bg-surface-muted px-2 py-0.5 rounded-md">
                      Quality: {rev.qualityRating}★
                    </span>
                  )}
                  {rev.communicationRating && (
                    <span className="text-[10px] font-semibold text-fg-muted bg-surface-muted px-2 py-0.5 rounded-md">
                      Communication: {rev.communicationRating}★
                    </span>
                  )}
                  {rev.deadlineRating && (
                    <span className="text-[10px] font-semibold text-fg-muted bg-surface-muted px-2 py-0.5 rounded-md">
                      On-Time: {rev.deadlineRating}★
                    </span>
                  )}
                  {rev.wouldRecommend && (
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md flex items-center gap-1 dark:bg-emerald-950/35 dark:text-emerald-300">
                      <ThumbsUp size={10} /> Recommends
                    </span>
                  )}
                </div>

                {rev.comment && (
                  <p className="text-xs text-fg italic bg-surface-muted p-3.5 rounded-xl border border-border-subtle">
                    "{rev.comment}"
                  </p>
                )}

                {rev.sellerResponse && (
                  <div className="bg-primary-50/60 dark:bg-primary-950/40 p-3 rounded-xl border border-primary-100 dark:border-primary-800/50 text-xs ml-4">
                    <span className="font-bold text-primary-900 dark:text-primary-200 block mb-0.5">
                      Response from {seller.displayName}:
                    </span>
                    <p className="text-primary-800 dark:text-primary-300 italic">"{rev.sellerResponse}"</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Trust & Guarantee Banner */}
      <div className="card p-6 bg-surface-muted border-border-subtle flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Shield size={28} className="text-primary-600 flex-shrink-0" />
          <div className="text-xs">
            <p className="font-bold text-fg text-sm">MarketForge Escrow Protection</p>
            <p className="text-fg-muted">Your payments are held in escrow until you approve the delivered work.</p>
          </div>
        </div>

        <button type="button"
          onClick={() => setMessageOpen(true)}
          className="btn-secondary btn-sm flex-shrink-0"
        >
          Message Freelancer
        </button>
      </div>

      {/* Message Modal */}
      {messageOpen && (
        <div className="modal-overlay" onClick={() => setMessageOpen(false)}>
          <div className="modal-content max-w-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="font-bold text-base flex items-center gap-2">
                <MessageSquare size={18} className="text-primary-600" />
                Message {seller.displayName}
              </h3>
              <button type="button" aria-label="Close message modal" onClick={() => setMessageOpen(false)}><X size={18} /></button>
            </div>

            <form onSubmit={handleSendMessage} className="modal-body space-y-4">
              <div>
                <label className="label">Project Scope & Requirements</label>
                <textarea
                  value={messageBody}
                  onChange={(e) => setMessageBody(e.target.value)}
                  rows={4}
                  placeholder="Introduce yourself and describe your project goals, deadlines, and budget..."
                  className="input text-sm"
                  required
                />
              </div>

              <div className="modal-footer px-0 pb-0">
                <button
                  type="button"
                  onClick={() => setMessageOpen(false)}
                  className="btn-secondary btn-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={messageMutation.isPending}
                  className="btn-primary btn-sm flex items-center gap-1.5"
                >
                  <Send size={14} />
                  {messageMutation.isPending ? 'Sending...' : 'Send Message'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ──── Portfolio Project Details Lightbox Modal ──── */}
      {selectedPortfolio && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fade-in overflow-y-auto">
          <div className="bg-surface rounded-3xl shadow-2xl max-w-2xl w-full my-8 overflow-hidden border border-border-subtle flex flex-col">
            <div className="p-5 border-b border-border-subtle flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Briefcase className="w-5 h-5 text-primary-600" />
                <h3 className="font-bold text-fg text-base">{selectedPortfolio.title}</h3>
              </div>
              <button type="button"
                aria-label="Close case study"
                onClick={() => setSelectedPortfolio(null)}
                className="p-1 rounded-lg text-fg-muted hover:text-fg hover:bg-surface-muted"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6 overflow-y-auto max-h-[75vh]">
              {/* Screenshots gallery */}
              {selectedPortfolio.imageUrls && selectedPortfolio.imageUrls.length > 0 ? (
                <div className="space-y-3">
                  <div className="rounded-2xl overflow-hidden border border-border-subtle h-64 sm:h-80 bg-surface-muted">
                    <img
                      src={selectedPortfolio.imageUrls[0]}
                      alt={selectedPortfolio.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  {selectedPortfolio.imageUrls.length > 1 && (
                    <div className="grid grid-cols-3 gap-2">
                      {selectedPortfolio.imageUrls.slice(1).map((img, idx) => (
                        <div key={idx} className="rounded-xl overflow-hidden border border-border-subtle h-24 bg-surface-muted">
                          <img src={img} alt="Screenshot" className="w-full h-full object-cover" />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : selectedPortfolio.thumbnailUrl ? (
                <div className="rounded-2xl overflow-hidden border border-border-subtle h-64 bg-surface-muted">
                  <img
                    src={selectedPortfolio.thumbnailUrl}
                    alt={selectedPortfolio.title}
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : null}

              {/* Case Study Details */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-fg-muted">
                    Completed: {selectedPortfolio.completionDate || 'Recent'}
                  </span>
                  {(() => {
                    const safeProjectUrl = toSafeExternalUrl(selectedPortfolio.projectUrl);
                    return safeProjectUrl ? (
                      <a
                        href={safeProjectUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-primary-600 hover:text-primary-700 bg-primary-50 px-3 py-1.5 rounded-xl border border-primary-100 dark:bg-primary-950/60 dark:text-primary-300 dark:hover:text-primary-200 dark:border-primary-800/50"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Visit Live Demonstration
                      </a>
                    ) : null;
                  })()}
                </div>

                <h4 className="text-sm font-bold text-fg uppercase tracking-wider">Project Challenge & Solution</h4>
                <p className="text-sm text-fg leading-relaxed whitespace-pre-line">
                  {selectedPortfolio.description}
                </p>
              </div>

              {/* Skills utilized */}
              {selectedPortfolio.skills && selectedPortfolio.skills.length > 0 && (
                <div className="pt-2 border-t border-border-subtle space-y-2">
                  <h4 className="text-xs font-bold text-fg-muted uppercase tracking-wider">Technologies & Stack</h4>
                  <div className="flex flex-wrap gap-2">
                    {selectedPortfolio.skills.map((s, idx) => (
                      <span
                        key={idx}
                        className="px-3 py-1 rounded-xl text-xs font-semibold bg-surface-muted text-fg"
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 bg-surface-muted border-t border-border-subtle flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedPortfolio(null)}
                className="btn-secondary btn-sm"
              >
                Close Case Study
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Profile Picture Fullscreen Viewer Modal */}
      <ProfilePictureViewerModal
        isOpen={isAvatarViewerOpen}
        onClose={() => setIsAvatarViewerOpen(false)}
        imageUrl={getMediaUrl(seller?.avatarUrl)}
        userName={seller?.displayName || seller?.name || 'Freelancer'}
        userRole="Freelancer Pro"
        isOwnProfile={user?.id === seller?.id}
      />
    </div>
  );
}
