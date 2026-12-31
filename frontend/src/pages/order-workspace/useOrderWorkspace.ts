import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ordersApi, reviewsApi, disputesApi, vaultApi } from '@/api';
import { useAuthStore } from '@/store';
import { useFeatureFlags } from '@/hooks/useFeatureFlags';
import type { Order, OrderMilestone, OrderReviewStatus, CreateReviewData } from '@/types';
import toast from 'react-hot-toast';

export function useOrderWorkspace() {
  const { id } = useParams<{ id: string }>();
  const orderId = Number(id);
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const featureFlags = useFeatureFlags();
  const queryClient = useQueryClient();

  // Active Tab: 'deliveries' | 'milestones' | 'requirements' | 'activity'
  const [activeTab, setActiveTab] = useState<'deliveries' | 'milestones' | 'requirements' | 'activity'>('deliveries');

  // Modals
  const [isDeliverModalOpen, setIsDeliverModalOpen] = useState(false);
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [deliverySourceUrl, setDeliverySourceUrl] = useState('');
  const [deliveryAttachments, setDeliveryAttachments] = useState<string[]>([]);
  const [attachmentInput, setAttachmentInput] = useState('');

  const [isRevisionModalOpen, setIsRevisionModalOpen] = useState(false);
  const [revisionReason, setRevisionReason] = useState('Missing Requirements');
  const [revisionNotes, setRevisionNotes] = useState('');

  const [isReviewModalOpen, setIsReviewModalOpen] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [qualityRating, setQualityRating] = useState(5);
  const [communicationRating, setCommunicationRating] = useState(5);
  const [deadlineRating, setDeadlineRating] = useState(5);
  const [clarityRating, setClarityRating] = useState(5);
  const [cooperationRating, setCooperationRating] = useState(5);
  const [wouldRecommend, setWouldRecommend] = useState(true);
  const [reviewComment, setReviewComment] = useState('');

  // Seller response inline state
  const [isSellerResponseOpen, setIsSellerResponseOpen] = useState(false);
  const [sellerResponseText, setSellerResponseText] = useState('');

  const [isDisputeModalOpen, setIsDisputeModalOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState('non_delivery');
  const [disputeDescription, setDisputeDescription] = useState('');

  const [isMilestoneModalOpen, setIsMilestoneModalOpen] = useState(false);
  const [milestoneTitle, setMilestoneTitle] = useState('');
  const [milestoneDesc, setMilestoneDesc] = useState('');
  const [milestoneAmount, setMilestoneAmount] = useState<number | ''>(100);

  // Milestone Delivery & Revision Modals
  const [selectedMilestone, setSelectedMilestone] = useState<OrderMilestone | null>(null);
  const [isDeliverMilestoneModalOpen, setIsDeliverMilestoneModalOpen] = useState(false);
  const [milestoneDeliverNotes, setMilestoneDeliverNotes] = useState('');
  const [milestoneDeliverUrl, setMilestoneDeliverUrl] = useState('');
  const [isMilestoneRevisionModalOpen, setIsMilestoneRevisionModalOpen] = useState(false);
  const [milestoneRevisionNotes, setMilestoneRevisionNotes] = useState('');

  // IP Certificate & Security Vault
  const [isIpModalOpen, setIsIpModalOpen] = useState(false);
  const [vaultTokenLink, setVaultTokenLink] = useState('');

  // Requirements form
  const [requirementsInput, setRequirementsInput] = useState('');

  // Copy order number feedback
  const [copied, setCopied] = useState(false);

  // Fetch Order details (stop background polling once order reaches a settled terminal state)
  const {
    data: orderData,
    isLoading,
    isError,
    refetch: refetchOrder,
  } = useQuery({
    queryKey: ['order-workspace', orderId],
    queryFn: () => ordersApi.getById(orderId),
    enabled: !isNaN(orderId),
    refetchInterval: (query) => {
      const ord = query.state.data?.data?.data as Order | undefined;
      if (!ord) return 10000;
      const st = ord.status?.toLowerCase();
      const pendingRefund = ord.refundStatus === 'PENDING_STRIPE_REFUND';
      if (
        !pendingRefund &&
        (st === 'cancelled' || st === 'paid_out' || st === 'released' || st === 'confirmed' || st === 'refunded')
      ) {
        return false;
      }
      return 10000;
    },
  });

  const order: Order | undefined = orderData?.data?.data;
  const isCompletedOrder =
    order?.status === 'confirmed' || order?.status === 'released' || order?.status === 'paid_out';

  // Fetch Double-Blind Review Status (only poll while awaiting mutual reveal on completed orders)
  const { data: reviewStatusData } = useQuery({
    queryKey: ['order-review-status', orderId],
    queryFn: () => reviewsApi.getOrderStatus(orderId),
    enabled: !isNaN(orderId) && Boolean(isCompletedOrder),
    refetchInterval: (query) => {
      const rs = query.state.data?.data?.data as OrderReviewStatus | undefined;
      return rs?.isRevealed ? false : 10000;
    },
  });

  const reviewStatus = reviewStatusData?.data?.data as OrderReviewStatus | undefined;

  // Reset per-order draft/modal state when navigating between /orders/:id routes
  useEffect(() => {
    setRequirementsInput('');
    setTimeRemaining('');
    setIsOverdue(false);
    setVaultTokenLink('');
    setIsDeliverModalOpen(false);
    setIsRevisionModalOpen(false);
    setIsReviewModalOpen(false);
    setIsDisputeModalOpen(false);
    setIsMilestoneModalOpen(false);
    setIsDeliverMilestoneModalOpen(false);
    setIsMilestoneRevisionModalOpen(false);
    setIsIpModalOpen(false);
  }, [orderId]);

  // Initialize requirements input once order is loaded
  useEffect(() => {
    setRequirementsInput(order?.requirements || '');
  }, [order?.id, order?.requirements]);

  // Who is viewing?
  const isBuyer = user?.id === order?.buyer?.id;
  const isSeller = user?.id === order?.seller?.id;

  // Countdown calculations
  const [timeRemaining, setTimeRemaining] = useState<string>('');
  const [isOverdue, setIsOverdue] = useState(false);

  useEffect(() => {
    if (!order?.expectedDeliveryAt) return;

    const calculateTime = () => {
      const target = new Date(order.expectedDeliveryAt!).getTime();
      const now = new Date().getTime();
      const diff = target - now;

      if (diff <= 0) {
        setIsOverdue(true);
        const overdueDays = Math.floor(Math.abs(diff) / (1000 * 60 * 60 * 24));
        const overdueHours = Math.floor((Math.abs(diff) % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
        setTimeRemaining(`${overdueDays}d ${overdueHours}h overdue`);
      } else {
        setIsOverdue(false);
        const days = Math.floor(diff / (1000 * 60 * 60 * 24));
        const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
        const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        setTimeRemaining(`${days}d ${hours}h ${mins}m`);
      }
    };

    calculateTime();
    const interval = setInterval(calculateTime, 60000);
    return () => clearInterval(interval);
  }, [order?.expectedDeliveryAt]);

  // Mutations
  const deliverMutation = useMutation({
    mutationFn: (data: { notes?: string; sourceUrl?: string; attachments?: string[] }) =>
      ordersApi.deliver(orderId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['order-workspace', orderId] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      toast.success('Work delivered successfully! The buyer has been notified.');
      setIsDeliverModalOpen(false);
      setDeliveryNotes('');
      setDeliverySourceUrl('');
      setDeliveryAttachments([]);
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to deliver work';
      toast.error(msg);
    },
  });

  const revisionMutation = useMutation({
    mutationFn: (data: { reason?: string; notes: string }) =>
      ordersApi.requestRevision(orderId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['order-workspace', orderId] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      toast.success('Revision request submitted to the freelancer.');
      setIsRevisionModalOpen(false);
      setRevisionNotes('');
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to request revision';
      toast.error(msg);
    },
  });

  const confirmMutation = useMutation({
    mutationFn: () => ordersApi.confirm(orderId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['order-workspace', orderId] });
      queryClient.invalidateQueries({ queryKey: ['order-review-status', orderId] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      toast.success('Delivery accepted! Escrow funds have been released.');
      setIsReviewModalOpen(true);
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to confirm delivery';
      toast.error(msg);
    },
  });

  const requirementsMutation = useMutation({
    mutationFn: (requirements: string) => ordersApi.submitRequirements(orderId, { requirements }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['order-workspace', orderId] });
      toast.success('Requirements submitted successfully! The freelancer has been notified.');
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to submit requirements';
      toast.error(msg);
    },
  });

  const addMilestoneMutation = useMutation({
    mutationFn: (data: { title: string; description?: string; amount: number }) =>
      ordersApi.addMilestone(orderId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['order-workspace', orderId] });
      toast.success('Milestone added successfully.');
      setIsMilestoneModalOpen(false);
      setMilestoneTitle('');
      setMilestoneDesc('');
      setMilestoneAmount(100);
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to add milestone';
      toast.error(msg);
    },
  });

  const approveMilestoneMutation = useMutation({
    mutationFn: (milestoneId: number) => ordersApi.approveMilestone(orderId, milestoneId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['order-workspace', orderId] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['wallet'] });
      toast.success('Milestone approved! Funds released from escrow.');
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to approve milestone';
      toast.error(msg);
    },
  });

  const deliverMilestoneMutation = useMutation({
    mutationFn: ({ milestoneId, notes, sourceUrl }: { milestoneId: number; notes?: string; sourceUrl?: string }) =>
      ordersApi.deliverMilestone(orderId, milestoneId, { notes, sourceUrl }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['order-workspace', orderId] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      toast.success('Milestone deliverable submitted for client review!');
      setIsDeliverMilestoneModalOpen(false);
      setSelectedMilestone(null);
      setMilestoneDeliverNotes('');
      setMilestoneDeliverUrl('');
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to submit milestone deliverable';
      toast.error(msg);
    },
  });

  const requestMilestoneRevisionMutation = useMutation({
    mutationFn: ({ milestoneId, notes }: { milestoneId: number; notes: string }) =>
      ordersApi.requestMilestoneRevision(orderId, milestoneId, { notes }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['order-workspace', orderId] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      toast.success('Milestone revision request sent to freelancer.');
      setIsMilestoneRevisionModalOpen(false);
      setSelectedMilestone(null);
      setMilestoneRevisionNotes('');
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to request milestone revision';
      toast.error(msg);
    },
  });

  const generateVaultTokenMutation = useMutation({
    mutationFn: (assetUrl?: string) => vaultApi.generateToken({ orderId, assetUrl }),
    onSuccess: (res) => {
      const token = res.data?.data?.token;
      if (token) {
        const link = `${window.location.origin}/api/v1/vault/download/${token}`;
        setVaultTokenLink(link);
        navigator.clipboard?.writeText?.(link).catch(() => {});
        toast.success('Secure 60-minute signed vault link copied to clipboard!');
      }
    },
    onError: () => {
      toast.error('Failed to generate vault token');
    },
  });

  const reviewMutation = useMutation({
    mutationFn: (data: CreateReviewData) => reviewsApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['order-workspace', orderId] });
      queryClient.invalidateQueries({ queryKey: ['order-review-status', orderId] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      toast.success('Your feedback has been securely submitted and sealed in Double-Blind escrow!');
      setIsReviewModalOpen(false);
      setReviewComment('');
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to submit review';
      toast.error(msg);
    },
  });

  const respondMutation = useMutation({
    mutationFn: ({ id, response }: { id: number; response: string }) =>
      reviewsApi.respond(id, response),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['order-workspace', orderId] });
      queryClient.invalidateQueries({ queryKey: ['order-review-status', orderId] });
      toast.success('Response posted successfully!');
      setIsSellerResponseOpen(false);
      setSellerResponseText('');
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to post response';
      toast.error(msg);
    },
  });

  const disputeMutation = useMutation({
    mutationFn: (data: { orderId: number; reason: string; description?: string }) =>
      disputesApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['order-workspace', orderId] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      toast.success('Dispute case opened! Redirecting to Arbitration Room...');
      setIsDisputeModalOpen(false);
      setDisputeDescription('');
      navigate(`/orders/${orderId}/dispute`);
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to open dispute';
      toast.error(msg);
    },
  });

  const handleCopyOrderNumber = () => {
    if (order?.orderNumber) {
      navigator.clipboard?.writeText?.(order.orderNumber).catch(() => {});
      setCopied(true);
      toast.success('Order number copied to clipboard');
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleAddAttachment = () => {
    if (!attachmentInput.trim()) return;
    setDeliveryAttachments([...deliveryAttachments, attachmentInput.trim()]);
    setAttachmentInput('');
  };

  const handleRemoveAttachment = (idx: number) => {
    setDeliveryAttachments(deliveryAttachments.filter((_, i) => i !== idx));
  };

  // Derived state
  const isDelivered = order?.status === 'delivered';
  const isRevisionRequested = order?.status === 'revision_requested';
  const isCompleted = order?.status === 'confirmed' || order?.status === 'released' || order?.status === 'paid_out';
  const isCancelled = order?.status === 'cancelled';

  const deliveries = order?.deliveries || [];
  const milestones = order?.milestones || [];
  const transitions = order?.statusTransitions || [];

  return {
    orderId, order, isLoading, isError, refetchOrder, reviewStatus, user, featureFlags, navigate,
    activeTab, setActiveTab,
    isDeliverModalOpen, setIsDeliverModalOpen,
    deliveryNotes, setDeliveryNotes,
    deliverySourceUrl, setDeliverySourceUrl,
    deliveryAttachments, setDeliveryAttachments,
    attachmentInput, setAttachmentInput,
    isRevisionModalOpen, setIsRevisionModalOpen,
    revisionReason, setRevisionReason,
    revisionNotes, setRevisionNotes,
    isReviewModalOpen, setIsReviewModalOpen,
    reviewRating, setReviewRating,
    qualityRating, setQualityRating,
    communicationRating, setCommunicationRating,
    deadlineRating, setDeadlineRating,
    clarityRating, setClarityRating,
    cooperationRating, setCooperationRating,
    wouldRecommend, setWouldRecommend,
    reviewComment, setReviewComment,
    isSellerResponseOpen, setIsSellerResponseOpen,
    sellerResponseText, setSellerResponseText,
    isDisputeModalOpen, setIsDisputeModalOpen,
    disputeReason, setDisputeReason,
    disputeDescription, setDisputeDescription,
    isMilestoneModalOpen, setIsMilestoneModalOpen,
    milestoneTitle, setMilestoneTitle,
    milestoneDesc, setMilestoneDesc,
    milestoneAmount, setMilestoneAmount,
    selectedMilestone, setSelectedMilestone,
    isDeliverMilestoneModalOpen, setIsDeliverMilestoneModalOpen,
    milestoneDeliverNotes, setMilestoneDeliverNotes,
    milestoneDeliverUrl, setMilestoneDeliverUrl,
    isMilestoneRevisionModalOpen, setIsMilestoneRevisionModalOpen,
    milestoneRevisionNotes, setMilestoneRevisionNotes,
    isIpModalOpen, setIsIpModalOpen,
    vaultTokenLink, setVaultTokenLink,
    requirementsInput, setRequirementsInput,
    copied, timeRemaining, isOverdue,
    isBuyer, isSeller,
    isDelivered, isRevisionRequested, isCompleted, isCancelled,
    deliveries, milestones, transitions,
    deliverMutation, revisionMutation, confirmMutation,
    requirementsMutation, addMilestoneMutation, approveMilestoneMutation,
    deliverMilestoneMutation, requestMilestoneRevisionMutation,
    generateVaultTokenMutation, reviewMutation, respondMutation,
    disputeMutation,
    handleCopyOrderNumber, handleAddAttachment, handleRemoveAttachment,
  };
}

export type OrderWorkspaceContext = ReturnType<typeof useOrderWorkspace>;
