import { parseUsdInputToCentsStrict } from '@/utils';
import { AlertTriangle, Upload, Star, Layers, Plus, RotateCcw, Lock, ThumbsUp, ThumbsDown } from 'lucide-react';
import toast from 'react-hot-toast';
import IpCertificateModal from '@/components/modals/IpCertificateModal';
import type { OrderWorkspaceContext } from './useOrderWorkspace';

export default function OrderModals({ ws }: { ws: OrderWorkspaceContext }) {
  const {
    orderId,
    order,
    featureFlags,
    isDeliverModalOpen,
    setIsDeliverModalOpen,
    deliveryNotes,
    setDeliveryNotes,
    deliverySourceUrl,
    setDeliverySourceUrl,
    deliveryAttachments,
    attachmentInput,
    setAttachmentInput,
    isRevisionModalOpen,
    setIsRevisionModalOpen,
    revisionReason,
    setRevisionReason,
    revisionNotes,
    setRevisionNotes,
    isReviewModalOpen,
    setIsReviewModalOpen,
    reviewRating,
    setReviewRating,
    qualityRating,
    setQualityRating,
    communicationRating,
    setCommunicationRating,
    deadlineRating,
    setDeadlineRating,
    clarityRating,
    setClarityRating,
    cooperationRating,
    setCooperationRating,
    wouldRecommend,
    setWouldRecommend,
    reviewComment,
    setReviewComment,
    isDisputeModalOpen,
    setIsDisputeModalOpen,
    disputeReason,
    setDisputeReason,
    disputeDescription,
    setDisputeDescription,
    isMilestoneModalOpen,
    setIsMilestoneModalOpen,
    milestoneTitle,
    setMilestoneTitle,
    milestoneDesc,
    setMilestoneDesc,
    milestoneAmount,
    setMilestoneAmount,
    selectedMilestone,
    setSelectedMilestone,
    isDeliverMilestoneModalOpen,
    setIsDeliverMilestoneModalOpen,
    milestoneDeliverNotes,
    setMilestoneDeliverNotes,
    milestoneDeliverUrl,
    setMilestoneDeliverUrl,
    isMilestoneRevisionModalOpen,
    setIsMilestoneRevisionModalOpen,
    milestoneRevisionNotes,
    setMilestoneRevisionNotes,
    isIpModalOpen,
    setIsIpModalOpen,
    isBuyer,
    deliverMutation,
    revisionMutation,
    addMilestoneMutation,
    deliverMilestoneMutation,
    requestMilestoneRevisionMutation,
    reviewMutation,
    disputeMutation,
    handleAddAttachment,
    handleRemoveAttachment,
  } = ws;
  if (!order) return null;

  return (
    <>
      {/* 1. Deliver Work Modal */}
      {isDeliverModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-surface rounded-3xl shadow-2xl max-w-lg w-full p-6 sm:p-8 space-y-5 border border-border-subtle">
            <div>
              <h3 className="text-lg font-bold text-fg flex items-center gap-2">
                <Upload size={20} className="text-primary-600" />
                Deliver Project Work
              </h3>
              <p className="text-xs text-fg-muted mt-1">
                Provide release notes, live URLs, repository links, or download links to your client.
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-fg mb-1">
                  Release Notes / Delivery Description *
                </label>
                <textarea
                  value={deliveryNotes}
                  onChange={(e) => setDeliveryNotes(e.target.value)}
                  rows={4}
                  placeholder="Explain what has been completed, key instructions, credentials, or how to test..."
                  className="input text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-fg mb-1">
                  Deliverable URL (Figma, GitHub, Demo, Drive)
                </label>
                <input
                  type="url"
                  value={deliverySourceUrl}
                  onChange={(e) => setDeliverySourceUrl(e.target.value)}
                  placeholder="https://github.com/org/repo or https://figma.com/..."
                  className="input text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-fg mb-1">
                  Attachment Links
                </label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={attachmentInput}
                    onChange={(e) => setAttachmentInput(e.target.value)}
                    placeholder="Paste download URL or screenshot..."
                    className="input text-sm flex-1"
                  />
                  <button
                    type="button"
                    onClick={handleAddAttachment}
                    className="btn-secondary btn-sm px-3"
                  >
                    Add
                  </button>
                </div>

                {deliveryAttachments.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {deliveryAttachments.map((url, idx) => (
                      <span
                        key={idx}
                        className="bg-surface-muted text-fg text-xs px-2.5 py-1 rounded-lg flex items-center gap-1.5"
                      >
                        <span className="truncate max-w-[200px]">{url}</span>
                        <button
                          type="button"
                          aria-label={`Remove attachment ${idx + 1}`}
                          onClick={() => handleRemoveAttachment(idx)}
                          className="text-red-500 hover:text-red-700 font-bold"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t">
              <button
                type="button"
                onClick={() => setIsDeliverModalOpen(false)}
                className="btn-secondary btn-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() =>
                  deliverMutation.mutate({
                    notes: deliveryNotes,
                    sourceUrl: deliverySourceUrl || undefined,
                    attachments: deliveryAttachments.length > 0 ? deliveryAttachments : undefined,
                  })
                }
                disabled={deliverMutation.isPending || !deliveryNotes.trim()}
                className="btn-primary btn-sm flex items-center gap-1.5"
              >
                <Upload size={14} />
                {deliverMutation.isPending ? 'Delivering...' : 'Submit Delivery'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Request Revision Modal */}
      {isRevisionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-surface rounded-3xl shadow-2xl max-w-lg w-full p-6 sm:p-8 space-y-5 border border-border-subtle">
            <div>
              <h3 className="text-lg font-bold text-fg flex items-center gap-2">
                <RotateCcw size={20} className="text-amber-600" />
                Request Project Revisions
              </h3>
              <p className="text-xs text-fg-muted mt-1">
                Be specific about what needs adjustment so the freelancer can implement your feedback quickly.
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-fg mb-1">
                  Revision Reason
                </label>
                <select
                  value={revisionReason}
                  onChange={(e) => setRevisionReason(e.target.value)}
                  className="input text-sm"
                >
                  <option value="Missing Requirements">Missing Original Requirements</option>
                  <option value="Bug or Execution Error">Bug, Code Error, or Broken Feature</option>
                  <option value="Design Mismatch">Visual / Design / Style Adjustments Needed</option>
                  <option value="Incomplete Deliverable">Deliverable is Incomplete</option>
                  <option value="Other">Other Specific Changes</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-fg mb-1">
                  Specific Revision Notes & Feedback *
                </label>
                <textarea
                  value={revisionNotes}
                  onChange={(e) => setRevisionNotes(e.target.value)}
                  rows={5}
                  placeholder="List bullet points of what needs to be changed or fixed..."
                  className="input text-sm"
                  required
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t">
              <button
                type="button"
                onClick={() => setIsRevisionModalOpen(false)}
                className="btn-secondary btn-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() =>
                  revisionMutation.mutate({
                    reason: revisionReason,
                    notes: revisionNotes,
                  })
                }
                disabled={revisionMutation.isPending || !revisionNotes.trim()}
                className="btn-primary btn-sm bg-amber-600 hover:bg-amber-700 text-white flex items-center gap-1.5"
              >
                <RotateCcw size={14} />
                {revisionMutation.isPending ? 'Submitting...' : 'Send Revision Request'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Double-Blind Multi-Category Review Modal */}
      {isReviewModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in overflow-y-auto">
          <div className="bg-surface rounded-3xl shadow-2xl max-w-xl w-full p-6 sm:p-8 space-y-5 border border-border-subtle my-8">
            <div className="text-center space-y-2">
              <div className="w-14 h-14 bg-amber-100 text-amber-500 rounded-2xl mx-auto flex items-center justify-center shadow-sm dark:bg-amber-950/35">
                <Star size={32} className="fill-amber-500" />
              </div>
              <h3 className="text-xl font-bold text-fg">
                {isBuyer ? `Rate Freelancer ${order.seller?.name || 'Freelancer'}` : `Rate Client ${order.buyer?.name || 'Client'}`}
              </h3>
              <p className="text-xs text-fg-muted max-w-md mx-auto">
                Double-blind feedback ensures fair, unbiased reviews that build long-term reputation.
              </p>
            </div>

            {/* Double-Blind Escrow Notice */}
            <div className="p-3.5 bg-indigo-50/70 border border-indigo-100 rounded-2xl flex items-start gap-3 text-xs text-indigo-900 dark:bg-indigo-950/35 dark:text-indigo-300 dark:border-indigo-800/40">
              <Lock size={16} className="text-indigo-600 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <span className="font-bold">Double-Blind Guarantee:</span> Your review is sealed and encrypted in escrow. {(isBuyer ? order.seller?.name : order.buyer?.name) || 'Your counterparty'} cannot see your ratings or comments until they also submit feedback, preventing retaliatory bias.
              </div>
            </div>

            <div className="space-y-5">
              {/* Overall Star Rating */}
              <div className="bg-surface-muted p-4 rounded-2xl border border-border-subtle text-center space-y-2">
                <label className="block text-xs font-bold text-fg uppercase tracking-wider">
                  Overall Experience Rating
                </label>
                <div className="flex items-center justify-center gap-2 py-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      aria-label={`Overall rating ${star} out of 5 stars`}
                      aria-pressed={reviewRating === star}
                      onClick={() => setReviewRating(star)}
                      className="p-1 hover:scale-115 transition-transform"
                    >
                      <Star
                        size={32}
                        className={
                          star <= reviewRating
                            ? 'text-amber-500 fill-amber-500'
                            : 'text-slate-300 dark:text-slate-600'
                        }
                      />
                    </button>
                  ))}
                </div>
                <span className="text-xs font-bold text-amber-700 dark:text-amber-300">
                  {reviewRating === 5 && 'Outstanding Experience (5 / 5)'}
                  {reviewRating === 4 && 'Very Good Experience (4 / 5)'}
                  {reviewRating === 3 && 'Average Experience (3 / 5)'}
                  {reviewRating === 2 && 'Below Expectations (2 / 5)'}
                  {reviewRating === 1 && 'Unsatisfactory (1 / 5)'}
                </span>
              </div>

              {/* Sub-Category Ratings for Buyer */}
              {isBuyer ? (
                <div className="space-y-3 bg-surface-muted p-4 rounded-2xl border border-border-subtle">
                  <h4 className="text-xs font-bold text-fg uppercase tracking-wider">
                    Detailed Performance Criteria
                  </h4>

                  {/* Quality of Delivery */}
                  <div className="flex items-center justify-between text-xs py-1">
                    <div>
                      <p className="font-semibold text-fg">Quality of Delivery</p>
                      <p className="text-[10px] text-fg-muted">Adherence to project scope & specifications</p>
                    </div>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          aria-label={`Quality of delivery ${star} out of 5 stars`}
                          aria-pressed={qualityRating === star}
                          onClick={() => setQualityRating(star)}
                          className="p-0.5 hover:scale-115 transition-transform"
                        >
                          <Star
                            size={18}
                            className={star <= qualityRating ? 'text-amber-500 fill-amber-500' : 'text-slate-300 dark:text-slate-600'}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Communication & Responsiveness */}
                  <div className="flex items-center justify-between text-xs py-1 border-t border-border-subtle">
                    <div>
                      <p className="font-semibold text-fg">Communication</p>
                      <p className="text-[10px] text-fg-muted">Responsiveness, clarity, and regular updates</p>
                    </div>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          aria-label={`Communication ${star} out of 5 stars`}
                          aria-pressed={communicationRating === star}
                          onClick={() => setCommunicationRating(star)}
                          className="p-0.5 hover:scale-115 transition-transform"
                        >
                          <Star
                            size={18}
                            className={star <= communicationRating ? 'text-amber-500 fill-amber-500' : 'text-slate-300 dark:text-slate-600'}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Deadlines & Punctuality */}
                  <div className="flex items-center justify-between text-xs py-1 border-t border-border-subtle">
                    <div>
                      <p className="font-semibold text-fg">Deadlines & Punctuality</p>
                      <p className="text-[10px] text-fg-muted">Delivered within agreed milestones</p>
                    </div>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          aria-label={`Deadlines and punctuality ${star} out of 5 stars`}
                          aria-pressed={deadlineRating === star}
                          onClick={() => setDeadlineRating(star)}
                          className="p-0.5 hover:scale-115 transition-transform"
                        >
                          <Star
                            size={18}
                            className={star <= deadlineRating ? 'text-amber-500 fill-amber-500' : 'text-slate-300 dark:text-slate-600'}
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                /* Sub-Category Ratings for Seller Reviewing Buyer */
                <div className="space-y-3 bg-surface-muted p-4 rounded-2xl border border-border-subtle">
                  <h4 className="text-xs font-bold text-fg uppercase tracking-wider">
                    Client Collaboration Criteria
                  </h4>

                  {/* Clarity of Requirements */}
                  <div className="flex items-center justify-between text-xs py-1">
                    <div>
                      <p className="font-semibold text-fg">Clarity of Requirements</p>
                      <p className="text-[10px] text-fg-muted">Clear briefs, reasonable scope, and prompt assets</p>
                    </div>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          aria-label={`Clarity of requirements ${star} out of 5 stars`}
                          aria-pressed={clarityRating === star}
                          onClick={() => setClarityRating(star)}
                          className="p-0.5 hover:scale-115 transition-transform"
                        >
                          <Star
                            size={18}
                            className={star <= clarityRating ? 'text-amber-500 fill-amber-500' : 'text-slate-300 dark:text-slate-600'}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Respect & Cooperation */}
                  <div className="flex items-center justify-between text-xs py-1 border-t border-border-subtle">
                    <div>
                      <p className="font-semibold text-fg">Respect & Cooperation</p>
                      <p className="text-[10px] text-fg-muted">Professionalism and prompt milestone approvals</p>
                    </div>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          aria-label={`Respect and cooperation ${star} out of 5 stars`}
                          aria-pressed={cooperationRating === star}
                          onClick={() => setCooperationRating(star)}
                          className="p-0.5 hover:scale-115 transition-transform"
                        >
                          <Star
                            size={18}
                            className={star <= cooperationRating ? 'text-amber-500 fill-amber-500' : 'text-slate-300 dark:text-slate-600'}
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Recommendation Choice */}
              <div className="flex items-center justify-between p-3.5 bg-surface-muted rounded-2xl border border-border-subtle">
                <span className="text-xs font-bold text-fg">
                  {isBuyer ? 'Would you recommend this freelancer?' : 'Would you work with this client again?'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={wouldRecommend}
                    onClick={() => setWouldRecommend(true)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
                      wouldRecommend
                        ? 'bg-emerald-700 text-white shadow-sm'
                        : 'bg-surface text-fg-muted border border-border-subtle hover:bg-surface-muted'
                    }`}
                  >
                    <ThumbsUp size={13} /> Yes
                  </button>
                  <button
                    type="button"
                    aria-pressed={!wouldRecommend}
                    onClick={() => setWouldRecommend(false)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
                      !wouldRecommend
                        ? 'bg-red-600 text-white shadow-sm'
                        : 'bg-surface text-fg-muted border border-border-subtle hover:bg-surface-muted'
                    }`}
                  >
                    <ThumbsDown size={13} /> No
                  </button>
                </div>
              </div>

              {/* Written Feedback Textarea */}
              <div>
                <label className="block text-xs font-bold text-fg mb-1">
                  Written Feedback
                </label>
                <textarea
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  rows={4}
                  placeholder={
                    isBuyer
                      ? "Share specific details about code quality, communication, and overall professionalism..."
                      : "Share specific details about working with this client, brief clarity, and prompt responses..."
                  }
                  className="input text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t">
              <button
                type="button"
                onClick={() => setIsReviewModalOpen(false)}
                className="btn-secondary btn-sm"
              >
                Skip for Now
              </button>
              <button
                type="button"
                onClick={() =>
                  reviewMutation.mutate({
                    orderId,
                    rating: reviewRating,
                    qualityRating: isBuyer ? qualityRating : undefined,
                    communicationRating: isBuyer ? communicationRating : undefined,
                    deadlineRating: isBuyer ? deadlineRating : undefined,
                    clarityRating: !isBuyer ? clarityRating : undefined,
                    cooperationRating: !isBuyer ? cooperationRating : undefined,
                    wouldRecommend,
                    comment: reviewComment.trim() || undefined,
                  })
                }
                disabled={reviewMutation.isPending}
                className="btn-primary btn-sm flex items-center gap-1.5 shadow-md shadow-primary-500/20"
              >
                <Lock size={14} />
                {reviewMutation.isPending ? 'Sealing Review in Escrow...' : 'Submit & Seal Review'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. Dispute Modal */}
      {isDisputeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-surface rounded-3xl shadow-2xl max-w-lg w-full p-6 sm:p-8 space-y-5 border border-border-subtle">
            <div>
              <h3 className="text-lg font-bold text-red-600 flex items-center gap-2">
                <AlertTriangle size={20} />
                Open MarketForge Dispute
              </h3>
              <p className="text-xs text-fg-muted mt-1">
                Disputes freeze the remaining escrow funds while our arbitration team reviews project logs.
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-fg mb-1">
                  Reason for Dispute
                </label>
                <select
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value)}
                  className="input text-sm"
                >
                  <option value="non_delivery">Freelancer Did Not Deliver</option>
                  <option value="poor_quality">Work Quality Severely Deviates From Scope</option>
                  <option value="unresponsive">Counterparty is Unresponsive</option>
                  <option value="fraud">Fraudulent or Malicious Submission</option>
                  <option value="other">Other Unresolved Conflict</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-fg mb-1">
                  Detailed Explanation & Evidence *
                </label>
                <textarea
                  value={disputeDescription}
                  onChange={(e) => setDisputeDescription(e.target.value)}
                  rows={4}
                  placeholder="Describe what occurred, any agreements made, and what resolution you are requesting..."
                  className="input text-sm"
                  required
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t">
              <button
                type="button"
                onClick={() => setIsDisputeModalOpen(false)}
                className="btn-secondary btn-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() =>
                  disputeMutation.mutate({
                    orderId,
                    reason: disputeReason,
                    description: disputeDescription.trim() || undefined,
                  })
                }
                disabled={disputeMutation.isPending || !disputeDescription.trim()}
                className="btn-primary btn-sm bg-red-600 hover:bg-red-700 text-white flex items-center gap-1.5"
              >
                <AlertTriangle size={14} />
                {disputeMutation.isPending ? 'Submitting...' : 'Submit Dispute'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Add Milestone Modal */}
      {isMilestoneModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-surface rounded-3xl shadow-2xl max-w-lg w-full p-6 sm:p-8 space-y-5 border border-border-subtle">
            <div>
              <h3 className="text-lg font-bold text-fg flex items-center gap-2">
                <Layers size={20} className="text-primary-600" />
                Add Project Milestone
              </h3>
              <p className="text-xs text-fg-muted mt-1">
                Define a specific phase, deliverable objective, and allocated escrow amount.
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-fg mb-1">
                  Milestone Title *
                </label>
                <input
                  type="text"
                  value={milestoneTitle}
                  onChange={(e) => setMilestoneTitle(e.target.value)}
                  placeholder="e.g. Phase 1: Wireframes & High-Fidelity UI"
                  className="input text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-fg mb-1">
                  Description & Deliverable Criteria
                </label>
                <textarea
                  value={milestoneDesc}
                  onChange={(e) => setMilestoneDesc(e.target.value)}
                  rows={3}
                  placeholder="What will be provided to mark this milestone complete?"
                  className="input text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-fg mb-1">
                  Allocated Escrow Amount ($) *
                </label>
                <input
                  type="number"
                  min={1}
                  value={milestoneAmount}
                  onChange={(e) => setMilestoneAmount(e.target.value === '' ? '' : Number(e.target.value))}
                  placeholder="100"
                  className="input text-sm"
                  required
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t">
              <button
                type="button"
                onClick={() => setIsMilestoneModalOpen(false)}
                className="btn-secondary btn-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    const cents = parseUsdInputToCentsStrict(milestoneAmount);
                    addMilestoneMutation.mutate({
                      title: milestoneTitle,
                      description: milestoneDesc || undefined,
                      amount: cents,
                    });
                  } catch (err) {
                    toast.error((err as Error).message);
                  }
                }}
                disabled={addMilestoneMutation.isPending || !milestoneTitle.trim() || !milestoneAmount}
                className="btn-primary btn-sm flex items-center gap-1.5"
              >
                <Plus size={14} />
                {addMilestoneMutation.isPending ? 'Creating...' : 'Create Milestone'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. Deliver Milestone Modal */}
      {isDeliverMilestoneModalOpen && selectedMilestone && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in">
          <div className="bg-surface rounded-3xl shadow-2xl max-w-lg w-full p-6 sm:p-8 space-y-5 border border-border-subtle">
            <div>
              <h3 className="text-lg font-bold text-fg flex items-center gap-2">
                <Upload size={20} className="text-primary-600" />
                Submit Deliverable: Phase #{selectedMilestone.milestoneIndex}
              </h3>
              <p className="text-xs text-fg-muted mt-1">
                Deliver files, links, and completion notes for: <strong>{selectedMilestone.title}</strong>
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-fg mb-1">
                  Deliverable Notes & Summary *
                </label>
                <textarea
                  value={milestoneDeliverNotes}
                  onChange={(e) => setMilestoneDeliverNotes(e.target.value)}
                  rows={4}
                  placeholder="Explain what has been completed, access details, and review instructions..."
                  className="input text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-fg mb-1">
                  Deliverable / Asset Link (Optional)
                </label>
                <input
                  type="url"
                  value={milestoneDeliverUrl}
                  onChange={(e) => setMilestoneDeliverUrl(e.target.value)}
                  placeholder="https://github.com/... or Figma / Google Drive link"
                  className="input text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t">
              <button
                type="button"
                onClick={() => {
                  setIsDeliverMilestoneModalOpen(false);
                  setSelectedMilestone(null);
                }}
                className="btn-secondary btn-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() =>
                  deliverMilestoneMutation.mutate({
                    milestoneId: selectedMilestone.id,
                    notes: milestoneDeliverNotes,
                    sourceUrl: milestoneDeliverUrl,
                  })
                }
                disabled={deliverMilestoneMutation.isPending || !milestoneDeliverNotes.trim()}
                className="btn-primary btn-sm flex items-center gap-1.5"
              >
                <Upload size={14} />
                {deliverMilestoneMutation.isPending ? 'Submitting...' : 'Submit Phase Deliverable'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. Request Milestone Revision Modal */}
      {isMilestoneRevisionModalOpen && selectedMilestone && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in">
          <div className="bg-surface rounded-3xl shadow-2xl max-w-lg w-full p-6 sm:p-8 space-y-5 border border-border-subtle">
            <div>
              <h3 className="text-lg font-bold text-fg flex items-center gap-2">
                <RotateCcw size={20} className="text-rose-600" />
                Request Revision: Phase #{selectedMilestone.milestoneIndex}
              </h3>
              <p className="text-xs text-fg-muted mt-1">
                Provide clear, actionable feedback for <strong>{selectedMilestone.title}</strong> so the freelancer can adjust their deliverable.
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-fg mb-1">
                  Specific Revision Notes & Requirements *
                </label>
                <textarea
                  value={milestoneRevisionNotes}
                  onChange={(e) => setMilestoneRevisionNotes(e.target.value)}
                  rows={4}
                  placeholder="Detail the exact adjustments, changes, or missing assets required..."
                  className="input text-sm"
                  required
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t">
              <button
                type="button"
                onClick={() => {
                  setIsMilestoneRevisionModalOpen(false);
                  setSelectedMilestone(null);
                }}
                className="btn-secondary btn-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() =>
                  requestMilestoneRevisionMutation.mutate({
                    milestoneId: selectedMilestone.id,
                    notes: milestoneRevisionNotes,
                  })
                }
                disabled={requestMilestoneRevisionMutation.isPending || !milestoneRevisionNotes.trim()}
                className="btn-primary btn-sm bg-rose-600 hover:bg-rose-700 text-white flex items-center gap-1.5"
              >
                <RotateCcw size={14} />
                {requestMilestoneRevisionMutation.isPending ? 'Submitting...' : 'Send Revision Request'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 8. IP Assignment Certificate Modal */}
      {featureFlags.ipCertificateEnabled && (
        <IpCertificateModal
          isOpen={isIpModalOpen}
          onClose={() => setIsIpModalOpen(false)}
          orderId={orderId}
        />
      )}
    </>
  );
}
