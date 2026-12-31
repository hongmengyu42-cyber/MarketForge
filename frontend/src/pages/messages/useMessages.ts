import React, { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { messagingApi } from '@/api';
import { useAuthStore } from '@/store';
import { parseUsdInputToCentsStrict } from '@/utils';
import type { Conversation, Message, CustomOffer } from '@/types';
import { wsService } from '@/services/websocket';
import toast from 'react-hot-toast';

export function useMessages() {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const parseValidConvId = (raw: string | null): number | null => {
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  };

  const [activeConversationId, setActiveConversationId] = useState<number | null>(() =>
    parseValidConvId(searchParams.get('conversationId'))
  );

  const [searchFilter, setSearchFilter] = useState('');
  const [activeFilterTab, setActiveFilterTab] = useState<'all' | 'unread'>('all');
  const [messageInput, setMessageInput] = useState('');
  const [isOfferModalOpen, setIsOfferModalOpen] = useState(false);

  // Custom offer form state
  const [offerTitle, setOfferTitle] = useState('');
  const [offerDescription, setOfferDescription] = useState('');
  const [offerPrice, setOfferPrice] = useState<number | ''>(100);
  const [offerDays, setOfferDays] = useState<number>(3);
  const [pendingOfferCheckout, setPendingOfferCheckout] = useState<{
    orderId: number;
    amount: number;
    currency: string;
    title: string;
  } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [wsConnected, setWsConnected] = useState<boolean>(() => Boolean(wsService.isConnected?.()));

  useEffect(() => {
    if (typeof wsService.onConnectionChange !== 'function') return;
    let wasConnected = Boolean(wsService.isConnected?.());
    const unsub = wsService.onConnectionChange((connected) => {
      setWsConnected(connected);
      if (connected && !wasConnected) {
        queryClient.invalidateQueries({ queryKey: ['conversations'] });
        if (activeConversationId) {
          queryClient.invalidateQueries({ queryKey: ['messages', activeConversationId] });
          queryClient.invalidateQueries({ queryKey: ['custom-offers', activeConversationId] });
        }
      }
      wasConnected = connected;
    });
    return unsub;
  }, [queryClient, activeConversationId]);

  // 1. Fetch Conversations list (fallback poll only when WebSocket is disconnected)
  const {
    data: conversationsData,
    isLoading: isConversationsLoading,
    isError: isConversationsError,
    refetch: refetchConversations,
  } = useQuery({
    queryKey: ['conversations'],
    queryFn: () => messagingApi.getConversations(),
    refetchInterval: wsConnected ? false : 8000,
    refetchOnWindowFocus: true,
  });

  const conversations: Conversation[] = conversationsData?.data?.data || [];

  // Keep activeConversationId synchronized with ?conversationId= query changes and auto-select on desktop
  useEffect(() => {
    const paramId = parseValidConvId(searchParams.get('conversationId'));
    if (paramId && paramId !== activeConversationId) {
      setActiveConversationId(paramId);
      return;
    }
    if (!activeConversationId && conversations.length > 0) {
      const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 768;
      if (!isMobileViewport) {
        setActiveConversationId(conversations[0].id);
      }
    }
  }, [conversations, activeConversationId, searchParams]);

  // Sync activeConversationId with URL param
  const selectConversation = (id: number) => {
    setActiveConversationId(id);
    setSearchParams({ conversationId: String(id) });
  };

  const clearActiveConversation = () => {
    setActiveConversationId(null);
    if (searchParams.has('conversationId')) {
      const next = new URLSearchParams(searchParams);
      next.delete('conversationId');
      setSearchParams(next, { replace: true });
    }
  };

  const activeConversation = conversations.find((c) => c.id === activeConversationId);

  // 2. Fetch Messages for active conversation (streamed via STOMP when connected; fallback poll only when disconnected)
  const {
    data: messagesData,
    isLoading: isMessagesLoading,
    refetch: refetchMessages,
  } = useQuery({
    queryKey: ['messages', activeConversationId],
    queryFn: () => (activeConversationId ? messagingApi.getMessages(activeConversationId) : null),
    enabled: !!activeConversationId,
    refetchInterval: wsConnected ? false : 5000,
    refetchOnWindowFocus: true,
  });

  const messages: Message[] = messagesData?.data?.data || [];

  // 3. Fetch Custom Offers for active conversation
  const { data: offersData, refetch: refetchOffers } = useQuery({
    queryKey: ['custom-offers', activeConversationId],
    queryFn: () => (activeConversationId ? messagingApi.getCustomOffers(activeConversationId) : null),
    enabled: !!activeConversationId,
    refetchInterval: wsConnected ? false : 8000,
    refetchOnWindowFocus: true,
  });

  const offers: CustomOffer[] = offersData?.data?.data || [];

  // Mark conversation as read when active
  useEffect(() => {
    if (activeConversationId && activeConversation?.unreadCount && activeConversation.unreadCount > 0) {
      messagingApi
        .markAsRead(activeConversationId)
        .then(() => {
          queryClient.invalidateQueries({ queryKey: ['unread-messages-count'] });
          queryClient.invalidateQueries({ queryKey: ['conversations'] });
        })
        .catch(() => {});
    }
  }, [activeConversationId, activeConversation?.unreadCount, queryClient]);

  const [partnerTyping, setPartnerTyping] = useState<string | null>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // ⚡ Live WebSocket Subscriptions for 0ms Active Chat Streaming
  useEffect(() => {
    if (!activeConversationId) return;

    // 1. Live Chat Message Inflow
    const unsubMessages = wsService.subscribe(`/topic/conversations/${activeConversationId}`, (newMsg: Message) => {
      const normalizedMsg: Message = {
        ...newMsg,
        isMine: user?.id != null ? newMsg.senderId === user.id : Boolean(newMsg.isMine),
      };
      queryClient.setQueryData(['messages', activeConversationId], (oldData: any) => {
        const currentList: Message[] = oldData?.data?.data || [];
        if (currentList.some((m) => m.id === normalizedMsg.id)) {
          return oldData;
        }
        return {
          ...oldData,
          data: {
            ...oldData?.data,
            data: [...currentList, normalizedMsg],
          },
        };
      });

      queryClient.invalidateQueries({ queryKey: ['conversations'] });

      // Auto mark read if from partner
      if (newMsg.senderId !== user?.id) {
        messagingApi.markAsRead(activeConversationId).catch(() => {});
      }
    });

    // 2. Live Typing Indicator Stream
    const unsubTyping = wsService.subscribe(`/topic/conversations/${activeConversationId}/typing`, (event: any) => {
      if (event.userId !== user?.id) {
        if (event.typing) {
          setPartnerTyping(event.userName || 'Someone');
          if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
          typingTimeoutRef.current = setTimeout(() => {
            setPartnerTyping(null);
          }, 3000);
        } else {
          setPartnerTyping(null);
        }
      }
    });

    // 3. Live Custom Offers Stream
    const unsubOffers = wsService.subscribe(`/topic/conversations/${activeConversationId}/offers`, () => {
      queryClient.invalidateQueries({ queryKey: ['custom-offers', activeConversationId] });
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    });

    return () => {
      unsubMessages();
      unsubTyping();
      unsubOffers();
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    };
  }, [activeConversationId, user?.id, queryClient]);

  // Scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [messages.length, partnerTyping]);

  // 4. Send Message Mutation
  const sendMessageMutation = useMutation({
    mutationFn: (body: string) =>
      messagingApi.sendMessage({ conversationId: activeConversationId!, body }),
    onSuccess: () => {
      setMessageInput('');
      refetchMessages();
      refetchConversations();
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to send message';
      toast.error(msg);
    },
  });

  const lastTypingSentRef = useRef<number>(0);
  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setMessageInput(e.target.value);
    const now = Date.now();
    if (activeConversationId && user && now - lastTypingSentRef.current > 1500) {
      lastTypingSentRef.current = now;
      wsService.send('/app/chat.typing', {
        conversationId: activeConversationId,
        userId: user.id,
        userName: user.name,
        typing: true,
      });
    }
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (sendMessageMutation.isPending) return;
    if (!messageInput.trim() || !activeConversationId) return;
    sendMessageMutation.mutate(messageInput.trim());
  };

  // 5. Create Custom Offer Mutation
  const createOfferMutation = useMutation({
    mutationFn: (data: { title: string; description?: string; priceAmount: number; deliveryDays: number }) =>
      messagingApi.createCustomOffer(activeConversationId!, data),
    onSuccess: () => {
      toast.success('Custom offer proposed in conversation!');
      setIsOfferModalOpen(false);
      setOfferTitle('');
      setOfferDescription('');
      setOfferPrice(100);
      setOfferDays(3);
      refetchOffers();
      refetchMessages();
      refetchConversations();
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to create custom offer';
      toast.error(msg);
    },
  });

  const handleCreateOffer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!offerTitle.trim()) {
      toast.error('Offer title is required');
      return;
    }
    let priceCents: number;
    try {
      priceCents = parseUsdInputToCentsStrict(offerPrice);
    } catch (err) {
      toast.error((err as Error).message);
      return;
    }
    if (priceCents < 1000) {
      toast.error('Minimum offer price is $10.00');
      return;
    }
    if (priceCents > 100000) {
      toast.error('Maximum offer price is $1,000.00');
      return;
    }
    createOfferMutation.mutate({
      title: offerTitle.trim(),
      description: offerDescription.trim() || undefined,
      priceAmount: priceCents,
      deliveryDays: Number(offerDays) || 3,
    });
  };

  // 6. Accept Custom Offer Mutation
  const acceptOfferMutation = useMutation({
    mutationFn: (offerId: number) => messagingApi.acceptCustomOffer(offerId),
    onSuccess: (res) => {
      const offer = res.data?.data as (CustomOffer & { orderStatus?: string }) | undefined;
      refetchOffers();
      refetchMessages();
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      if (offer?.orderId && (offer.status === 'awaiting_payment' || offer.orderStatus === 'pending_payment')) {
        setPendingOfferCheckout({
          orderId: offer.orderId,
          amount: offer.priceAmount,
          currency: offer.currency || 'usd',
          title: `Custom Offer: ${offer.title}`,
        });
        toast.success('Offer accepted! Complete Stripe escrow payment to start the order.');
        return;
      }
      toast.success('Offer accepted! Order created successfully.');
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to accept offer';
      toast.error(msg);
    },
  });

  // 7. Decline Custom Offer Mutation
  const declineOfferMutation = useMutation({
    mutationFn: (offerId: number) => messagingApi.declineCustomOffer(offerId),
    onSuccess: () => {
      toast.success('Offer declined.');
      refetchOffers();
      refetchMessages();
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to decline offer';
      toast.error(msg);
    },
  });

  // Filter conversations
  const filteredConversations = conversations.filter((c) => {
    const matchesSearch =
      c.otherUserName.toLowerCase().includes(searchFilter.toLowerCase()) ||
      (c.listingTitle && c.listingTitle.toLowerCase().includes(searchFilter.toLowerCase())) ||
      (c.lastMessage && c.lastMessage.toLowerCase().includes(searchFilter.toLowerCase()));

    if (activeFilterTab === 'unread') {
      return matchesSearch && (c.unreadCount || 0) > 0;
    }
    return matchesSearch;
  });

  return {
    user,
    navigate,
    activeConversationId,
    selectConversation,
    clearActiveConversation,
    searchFilter,
    setSearchFilter,
    activeFilterTab,
    setActiveFilterTab,
    messageInput,
    isOfferModalOpen,
    setIsOfferModalOpen,
    offerTitle,
    setOfferTitle,
    offerDescription,
    setOfferDescription,
    offerPrice,
    setOfferPrice,
    offerDays,
    setOfferDays,
    pendingOfferCheckout,
    setPendingOfferCheckout,
    messagesEndRef,
    conversations,
    isConversationsLoading,
    isConversationsError,
    refetchConversations,
    activeConversation,
    messages,
    isMessagesLoading,
    refetchMessages,
    offers,
    refetchOffers,
    partnerTyping,
    sendMessageMutation,
    handleInputChange,
    handleSendMessage,
    createOfferMutation,
    handleCreateOffer,
    acceptOfferMutation,
    declineOfferMutation,
    filteredConversations,
  };
}

export type MessagesContext = ReturnType<typeof useMessages>;
