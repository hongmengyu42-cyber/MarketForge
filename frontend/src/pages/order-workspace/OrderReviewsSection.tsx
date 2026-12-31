import { formatDate, getInitials } from '@/utils';
import { Clock, Star, Lock, Unlock, ThumbsUp, ThumbsDown, MessageCircle } from 'lucide-react';
import type { OrderWorkspaceContext } from './useOrderWorkspace';

export default function OrderReviewsSection({ ws }: { ws: OrderWorkspaceContext }) {
  const {
    order,
    reviewStatus,
    setIsReviewModalOpen,
    isSellerResponseOpen,
    setIsSellerResponseOpen,
    sellerResponseText,
    setSellerResponseText,
    isBuyer,
    isSeller,
    respondMutation,
  } = ws;
  if (!order) return null;

  return (
        <div className="space-y-6">
          {/* 1. Prompt to Review (If current user hasn't reviewed yet) */}
          {reviewStatus?.canReview && (
            <div className="bg-gradient-to-r from-primary-50 via-indigo-50 to-purple-50 dark:from-primary-950/60 dark:via-indigo-950/50 dark:to-purple-950/50 border border-primary-200/80 dark:border-primary-800/50 rounded-3xl p-6 sm:p-8 shadow-sm flex flex-col md:flex-row items-center justify-between gap-6">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-primary-600 text-white flex items-center justify-center shrink-0 shadow-md">
                  <Star size={24} className="fill-white" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider bg-primary-100 text-primary-700 dark:bg-primary-950/70 dark:text-primary-300 px-2 py-0.5 rounded-full">
                      Double-Blind System
                    </span>
                    <span className="text-xs text-fg-muted flex items-center gap-1">
                      <Lock size={12} /> Confidential Escrow
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-fg mt-1">
                    {isBuyer ? `Rate Freelancer ${order.seller?.name || 'Freelancer'}` : `Rate Client ${order.buyer?.name || 'Client'}`}
                  </h3>
                  <p className="text-xs text-fg-muted mt-1 max-w-xl">
                    Leave your honest feedback on {isBuyer ? 'Quality, Communication, and Punctuality' : 'Clarity and Collaboration'}. Feedback remains sealed and hidden until both parties review or 14 days elapse, preventing retaliatory scores.
                  </p>
                </div>
              </div>
              <button type="button"
                onClick={() => setIsReviewModalOpen(true)}
                className="btn-primary py-3 px-6 rounded-2xl text-sm font-semibold flex items-center gap-2 shadow-lg shadow-primary-500/20 shrink-0 hover:scale-[1.02] transition-all"
              >
                <Star size={16} />
                <span>Leave Double-Blind Review</span>
              </button>
            </div>
          )}

          {/* 2. Double-Blind Sealed Vault State (User has reviewed, but counterpart hasn't, or unrevealed) */}
          {reviewStatus?.myReview && !reviewStatus?.isRevealed && (
            <div className="bg-surface border border-amber-200/80 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6 dark:border-amber-800/40">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-subtle">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 dark:bg-amber-950/35 dark:text-amber-300">
                    <Lock size={20} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-fg flex items-center gap-2">
                      <span>Double-Blind Feedback Sealed</span>
                      <span className="badge-yellow text-[10px] px-2 py-0.5 rounded-full">Encrypted in Escrow</span>
                    </h3>
                    <p className="text-xs text-fg-muted">
                      Your feedback is securely recorded. Neither party can view each other's rating until both complete their review.
                    </p>
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <span className="text-xs text-fg-muted block font-medium">Auto-reveal countdown</span>
                  <span className="text-sm font-extrabold text-amber-700 dark:text-amber-300">
                    {reviewStatus.daysLeftToReveal !== undefined && reviewStatus.daysLeftToReveal > 0
                      ? `${reviewStatus.daysLeftToReveal} days remaining`
                      : 'Unlocking soon'}
                  </span>
                </div>
              </div>

              {/* Status Tracker */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center gap-3 dark:bg-emerald-950/35 dark:border-emerald-800/40">
                  <div className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                    ✓
                  </div>
                  <div>
                    <p className="text-xs font-bold text-fg">Your Review</p>
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-300">Submitted & Locked in Escrow</p>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-surface-muted border border-border-subtle flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-surface-muted text-fg-muted flex items-center justify-center shrink-0">
                    <Clock size={16} />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-fg">
                      {isBuyer ? `${order.seller?.name || 'Freelancer'}'s Review` : `${order.buyer?.name || 'Client'}'s Review`}
                    </p>
                    <p className="text-[11px] text-fg-muted">Awaiting submission (or auto-reveal timeout)</p>
                  </div>
                </div>
              </div>

              {/* Preview of User's Own Submitted Review */}
              <div className="bg-surface-muted rounded-2xl p-5 border border-border-subtle space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-fg uppercase tracking-wider">
                    Your Confidential Submission (Visible only to you)
                  </span>
                  <span className="text-xs text-fg-muted font-medium">{formatDate(reviewStatus.myReview.createdAt)}</span>
                </div>

                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        size={16}
                        className={
                          star <= reviewStatus.myReview!.rating
                            ? 'text-amber-500 fill-amber-500'
                            : 'text-slate-300 dark:text-slate-600'
                        }
                      />
                    ))}
                    <span className="text-sm font-bold text-fg ml-1">
                      {reviewStatus.myReview.rating}.0 / 5.0
                    </span>
                  </div>

                  {reviewStatus.myReview.wouldRecommend !== undefined && (
                    reviewStatus.myReview.wouldRecommend ? (
                      <span className="text-xs text-emerald-700 bg-emerald-100 font-medium px-2 py-0.5 rounded-full flex items-center gap-1 dark:bg-emerald-950/35 dark:text-emerald-300">
                        <ThumbsUp size={12} /> Recommended
                      </span>
                    ) : (
                      <span className="text-xs text-rose-700 bg-rose-100 font-medium px-2 py-0.5 rounded-full flex items-center gap-1 dark:bg-rose-950/35 dark:text-rose-300">
                        <ThumbsDown size={12} /> Not Recommended
                      </span>
                    )
                  )}
                </div>

                {reviewStatus.myReview.comment && (
                  <p className="text-xs text-fg italic bg-surface p-3 rounded-xl border border-border-subtle">
                    "{reviewStatus.myReview.comment}"
                  </p>
                )}
              </div>
            </div>
          )}

          {/* 3. Both Reviews Revealed & Unlocked */}
          {reviewStatus?.isRevealed && (
            <div className="bg-surface border border-border-subtle rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
              <div className="flex items-center justify-between border-b pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 dark:bg-emerald-950/35 dark:text-emerald-300">
                    <Unlock size={20} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-fg flex items-center gap-2">
                      <span>Two-Sided Reviews Unlocked & Public</span>
                      <span className="badge-green text-[10px] px-2 py-0.5 rounded-full">Verified Complete</span>
                    </h3>
                    <p className="text-xs text-fg-muted">
                      Both parties have completed feedback. These ratings contribute to platform reputation and badges.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Buyer's Review of Seller */}
                {reviewStatus.hasBuyerReviewed && (
                  <div className="p-5 rounded-2xl bg-surface-muted border border-border-subtle space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-primary-100 text-primary-700 dark:bg-primary-950/70 dark:text-primary-300 font-bold flex items-center justify-center text-xs">
                          {getInitials(order.buyer?.name)}
                        </div>
                        <div>
                          <p className="text-xs font-bold text-fg">{order.buyer?.name || 'Client'} (Client)</p>
                          <p className="text-[10px] text-fg-muted">Reviewed Freelancer</p>
                        </div>
                      </div>
                      <span className="text-[11px] text-fg-muted font-medium">
                        {reviewStatus.counterpartReview?.reviewType === 'BUYER_TO_SELLER'
                          ? formatDate(reviewStatus.counterpartReview.createdAt)
                          : reviewStatus.myReview?.reviewType === 'BUYER_TO_SELLER'
                          ? formatDate(reviewStatus.myReview.createdAt)
                          : ''}
                      </span>
                    </div>

                    {/* Breakdown Badges */}
                    {(() => {
                      const r = reviewStatus.myReview?.reviewType === 'BUYER_TO_SELLER'
                        ? reviewStatus.myReview
                        : reviewStatus.counterpartReview;
                      if (!r) return null;
                      return (
                        <>
                          <div className="flex items-center gap-2">
                            <div className="flex items-center gap-0.5">
                              {[1, 2, 3, 4, 5].map((star) => (
                                <Star
                                  key={star}
                                  size={15}
                                  className={star <= r.rating ? 'text-amber-500 fill-amber-500' : 'text-slate-300 dark:text-slate-600'}
                                />
                              ))}
                            </div>
                            <span className="text-sm font-bold text-fg">{r.rating}.0</span>
                            {r.wouldRecommend && (
                              <span className="ml-auto text-[10px] font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full flex items-center gap-1 dark:bg-emerald-950/35 dark:text-emerald-300">
                                <ThumbsUp size={10} /> Recommends
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-3 gap-2 py-1 text-center">
                            {r.qualityRating && (
                              <div className="bg-surface p-2 rounded-xl border border-border-subtle">
                                <span className="text-[10px] text-fg-muted block">Quality</span>
                                <span className="text-xs font-bold text-fg">{r.qualityRating}.0 ★</span>
                              </div>
                            )}
                            {r.communicationRating && (
                              <div className="bg-surface p-2 rounded-xl border border-border-subtle">
                                <span className="text-[10px] text-fg-muted block">Communication</span>
                                <span className="text-xs font-bold text-fg">{r.communicationRating}.0 ★</span>
                              </div>
                            )}
                            {r.deadlineRating && (
                              <div className="bg-surface p-2 rounded-xl border border-border-subtle">
                                <span className="text-[10px] text-fg-muted block">On-Time</span>
                                <span className="text-xs font-bold text-fg">{r.deadlineRating}.0 ★</span>
                              </div>
                            )}
                          </div>

                          {r.comment && (
                            <p className="text-xs text-fg italic bg-surface p-3 rounded-xl border border-border-subtle">
                              "{r.comment}"
                            </p>
                          )}

                          {/* Seller Response */}
                          {r.sellerResponse ? (
                            <div className="bg-primary-50/70 dark:bg-primary-950/40 p-3 rounded-xl border border-primary-100 dark:border-primary-800/50 text-xs">
                              <span className="font-bold text-primary-900 dark:text-primary-200 block mb-0.5">Response from {order.seller?.name || 'Freelancer'}:</span>
                              <p className="text-primary-800 dark:text-primary-300 italic">"{r.sellerResponse}"</p>
                            </div>
                          ) : isSeller && (
                            <div className="pt-2">
                              {!isSellerResponseOpen ? (
                                <button type="button"
                                  onClick={() => setIsSellerResponseOpen(true)}
                                  className="text-xs text-primary-600 hover:text-primary-700 font-semibold flex items-center gap-1"
                                >
                                  <MessageCircle size={13} /> Respond to this review
                                </button>
                              ) : (
                                <div className="space-y-2 bg-surface p-3 rounded-xl border border-border-subtle">
                                  <textarea
                                    value={sellerResponseText}
                                    onChange={(e) => setSellerResponseText(e.target.value)}
                                    rows={2}
                                    placeholder="Write a professional response to this review..."
                                    className="input text-xs"
                                  />
                                  <div className="flex justify-end gap-2">
                                    <button type="button"
                                      onClick={() => setIsSellerResponseOpen(false)}
                                      className="btn-secondary text-[11px] py-1 px-2.5"
                                    >
                                      Cancel
                                    </button>
                                    <button type="button"
                                      onClick={() => respondMutation.mutate({ id: r.id, response: sellerResponseText.trim() })}
                                      disabled={respondMutation.isPending || !sellerResponseText.trim()}
                                      className="btn-primary text-[11px] py-1 px-2.5"
                                    >
                                      {respondMutation.isPending ? 'Posting...' : 'Post Response'}
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                )}

                {/* Seller's Review of Buyer */}
                {reviewStatus.hasSellerReviewed && (
                  <div className="p-5 rounded-2xl bg-surface-muted border border-border-subtle space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center text-xs dark:bg-indigo-950/35 dark:text-indigo-300">
                          {getInitials(order.seller?.name)}
                        </div>
                        <div>
                          <p className="text-xs font-bold text-fg">{order.seller?.name || 'Freelancer'} (Freelancer)</p>
                          <p className="text-[10px] text-fg-muted">Reviewed Client</p>
                        </div>
                      </div>
                      <span className="text-[11px] text-fg-muted font-medium">
                        {reviewStatus.counterpartReview?.reviewType === 'SELLER_TO_BUYER'
                          ? formatDate(reviewStatus.counterpartReview.createdAt)
                          : reviewStatus.myReview?.reviewType === 'SELLER_TO_BUYER'
                          ? formatDate(reviewStatus.myReview.createdAt)
                          : ''}
                      </span>
                    </div>

                    {/* Breakdown Badges */}
                    {(() => {
                      const r = reviewStatus.myReview?.reviewType === 'SELLER_TO_BUYER'
                        ? reviewStatus.myReview
                        : reviewStatus.counterpartReview;
                      if (!r) return null;
                      return (
                        <>
                          <div className="flex items-center gap-2">
                            <div className="flex items-center gap-0.5">
                              {[1, 2, 3, 4, 5].map((star) => (
                                <Star
                                  key={star}
                                  size={15}
                                  className={star <= r.rating ? 'text-amber-500 fill-amber-500' : 'text-slate-300 dark:text-slate-600'}
                                />
                              ))}
                            </div>
                            <span className="text-sm font-bold text-fg">{r.rating}.0</span>
                            {r.wouldRecommend && (
                              <span className="ml-auto text-[10px] font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full flex items-center gap-1 dark:bg-emerald-950/35 dark:text-emerald-300">
                                <ThumbsUp size={10} /> Recommends Client
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-2 gap-2 py-1 text-center">
                            {r.clarityRating && (
                              <div className="bg-surface p-2 rounded-xl border border-border-subtle">
                                <span className="text-[10px] text-fg-muted block">Brief Clarity</span>
                                <span className="text-xs font-bold text-fg">{r.clarityRating}.0 ★</span>
                              </div>
                            )}
                            {r.cooperationRating && (
                              <div className="bg-surface p-2 rounded-xl border border-border-subtle">
                                <span className="text-[10px] text-fg-muted block">Cooperation</span>
                                <span className="text-xs font-bold text-fg">{r.cooperationRating}.0 ★</span>
                              </div>
                            )}
                          </div>

                          {r.comment && (
                            <p className="text-xs text-fg italic bg-surface p-3 rounded-xl border border-border-subtle">
                              "{r.comment}"
                            </p>
                          )}
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
  );
}
