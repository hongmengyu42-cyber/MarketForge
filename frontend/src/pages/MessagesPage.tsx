import { Link } from 'react-router-dom';
import StripeEscrowCheckoutModal from '@/components/modals/StripeEscrowCheckoutModal';
import { formatPrice, getInitials, formatDate, getMediaUrl } from '@/utils';
import { MessageSquare, Send, Clock, Sparkles, CheckCircle2, FileText, DollarSign, ExternalLink, ArrowLeft } from 'lucide-react';
import { useMessages } from './messages/useMessages';
import ConversationList from './messages/ConversationList';
import CustomOfferModal from './messages/CustomOfferModal';

export default function MessagesPage() {
  const ctx = useMessages();
  const {
    user,
    navigate,
    messageInput,
    setIsOfferModalOpen,
    pendingOfferCheckout,
    setPendingOfferCheckout,
    messagesEndRef,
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
    acceptOfferMutation,
    declineOfferMutation,
  } = ctx;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      {/* Container Card */}
      <div className="bg-surface border border-border-subtle rounded-3xl shadow-xl overflow-hidden flex flex-col md:flex-row h-[calc(100vh-140px)] min-h-[580px]">
        <ConversationList ctx={ctx} />
        {/* ──── RIGHT PANE: ACTIVE CHAT THREAD ──── */}
        {activeConversation ? (
          <div className="flex-1 flex flex-col min-w-0 bg-surface">
            {/* Chat Header */}
            <div className="p-3 sm:p-4 border-b border-border-subtle flex flex-wrap items-center justify-between gap-2 bg-surface z-10 shadow-sm">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                <button
                  type="button"
                  aria-label="Back to conversations"
                  onClick={() => ctx.clearActiveConversation()}
                  className="md:hidden p-2 -ml-1 rounded-xl text-fg-muted hover:text-fg hover:bg-surface-muted shrink-0"
                >
                  <ArrowLeft size={18} />
                </button>
                <div className="relative shrink-0">
                  {activeConversation.otherUserAvatar ? (
                    <img
                      src={getMediaUrl(activeConversation.otherUserAvatar)}
                      alt={activeConversation.otherUserName}
                      className="w-10 h-10 rounded-full object-cover ring-2 ring-border-subtle"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary-600 to-indigo-700 text-white flex items-center justify-center font-bold text-sm">
                      {getInitials(activeConversation.otherUserName)}
                    </div>
                  )}
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-surface absolute bottom-0 right-0" />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <h2 className="text-base font-bold text-fg truncate">
                      {activeConversation.otherUserName}
                    </h2>
                    <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-surface-muted text-fg-muted border border-border-subtle shrink-0">
                      {activeConversation.otherUserRole}
                    </span>
                  </div>

                  {activeConversation.listingTitle ? (
                    <Link
                      to={`/listings/${activeConversation.listingSlug}`}
                      target="_blank"
                      className="text-xs text-primary-600 dark:text-primary-400 hover:underline flex items-center gap-1 font-medium mt-0.5 truncate"
                    >
                      <span className="truncate">Gig: {activeConversation.listingTitle}</span>
                      {activeConversation.listingPrice && (
                        <span className="font-bold shrink-0">({formatPrice(activeConversation.listingPrice)})</span>
                      )}
                      <ExternalLink size={11} className="shrink-0" />
                    </Link>
                  ) : (
                    <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Online now
                    </span>
                  )}
                </div>
              </div>

              {/* Action Buttons in Header (Sellers proposing custom offers to Clients) */}
              {activeConversation.otherUserRole?.toLowerCase() === 'client' && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsOfferModalOpen(true)}
                    className="px-3 sm:px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-bold shadow-sm transition-all flex items-center gap-1.5 active:scale-95"
                  >
                    <Sparkles size={14} />
                    <span>Create Custom Offer</span>
                  </button>
                </div>
              )}
            </div>

            {/* Chat Thread Messages */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 bg-surface-muted dark:bg-slate-950/40">
              {/* Linked Service Card Notice */}
              {activeConversation.listingTitle && (
                <div className="max-w-md mx-auto p-3 rounded-2xl bg-surface border border-border-subtle shadow-sm flex items-center gap-3">
                  {activeConversation.listingImageUrl ? (
                    <img
                      src={activeConversation.listingImageUrl}
                      alt=""
                      className="w-12 h-12 rounded-xl object-cover border border-border-subtle flex-shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-primary-50 dark:bg-primary-950/60 text-primary-600 dark:text-primary-400 flex items-center justify-center font-bold flex-shrink-0">
                      <FileText size={20} />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-fg truncate">
                      {activeConversation.listingTitle}
                    </p>
                    <p className="text-xs text-primary-600 dark:text-primary-400 font-bold">
                      {activeConversation.listingPrice ? formatPrice(activeConversation.listingPrice) : ''}
                    </p>
                  </div>
                  <Link
                    to={`/listings/${activeConversation.listingSlug}`}
                    className="btn-secondary btn-sm text-[11px] py-1 px-2.5 flex-shrink-0"
                  >
                    View Gig
                  </Link>
                </div>
              )}

              {/* Render Custom Offer Cards in conversation */}
              {offers.map((offer) => (
                <div
                  key={offer.id}
                  className="max-w-lg mx-auto bg-gradient-to-br from-indigo-900 to-blue-900 text-white rounded-3xl p-5 shadow-xl border border-blue-800 space-y-4 animate-in fade-in duration-200"
                >
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <div className="flex items-center gap-2">
                      <Sparkles size={18} className="text-amber-400" />
                      <span className="text-xs font-bold uppercase tracking-wider text-blue-200">
                        Custom Project Offer
                      </span>
                    </div>
                    <span
                      className={`text-xs px-2.5 py-0.5 rounded-full font-bold uppercase ${
                        offer.status === 'accepted'
                          ? 'bg-emerald-500 text-white'
                          : offer.status === 'declined'
                          ? 'bg-red-500 text-white'
                          : 'bg-amber-400 text-slate-950'
                      }`}
                    >
                      {offer.status}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-white mb-1">{offer.title}</h3>
                    {offer.description && (
                      <p className="text-xs text-blue-100/90 leading-relaxed whitespace-pre-line">
                        {offer.description}
                      </p>
                    )}
                  </div>

                  {/* Price & Delivery Highlights */}
                  <div className="grid grid-cols-2 gap-3 p-3 rounded-2xl bg-white/10 backdrop-blur-md">
                    <div className="flex items-center gap-2">
                      <DollarSign size={18} className="text-emerald-400" />
                      <div>
                        <p className="text-[10px] text-blue-200 font-medium">Total Price</p>
                        <p className="text-sm font-black text-white">{formatPrice(offer.priceAmount)}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Clock size={18} className="text-amber-400" />
                      <div>
                        <p className="text-[10px] text-blue-200 font-medium">Delivery Time</p>
                        <p className="text-sm font-black text-white">{offer.deliveryDays} Days</p>
                      </div>
                    </div>
                  </div>

                  {/* Accept / Decline Actions for Buyer */}
                  {offer.status === 'pending' && offer.buyerId === user?.id && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => acceptOfferMutation.mutate(offer.id)}
                        disabled={acceptOfferMutation.isPending || declineOfferMutation.isPending}
                        className="btn-primary flex-1 py-2 text-xs font-bold bg-emerald-700 hover:bg-emerald-800 border-none shadow-md flex items-center justify-center gap-1.5"
                      >
                        <CheckCircle2 size={15} />
                        <span>{acceptOfferMutation.isPending ? 'Starting Order...' : 'Accept & Start Project'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => declineOfferMutation.mutate(offer.id)}
                        disabled={declineOfferMutation.isPending || acceptOfferMutation.isPending}
                        className="px-3 py-2 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/20 text-white transition-colors disabled:opacity-50"
                      >
                        Decline
                      </button>
                    </div>
                  )}

                  {offer.status === 'awaiting_payment' && offer.buyerId === user?.id && offer.orderId && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setPendingOfferCheckout({
                            orderId: offer.orderId!,
                            amount: offer.priceAmount,
                            currency: offer.currency || 'usd',
                            title: `Custom Offer: ${offer.title}`,
                          })
                        }
                        className="btn-primary w-full py-2 text-xs font-bold bg-amber-500 hover:bg-amber-600 border-none shadow-md flex items-center justify-center gap-1.5"
                      >
                        <CheckCircle2 size={15} />
                        <span>Complete Escrow Payment</span>
                      </button>
                    </div>
                  )}

                  {offer.status === 'accepted' && offer.orderId && (
                    <div className="text-center pt-1">
                      <Link
                        to={`/orders/${offer.orderId}`}
                        className="text-xs font-bold text-emerald-300 hover:underline inline-flex items-center gap-1"
                      >
                        <span>View Active Order #{offer.orderId}</span>
                        <ExternalLink size={12} />
                      </Link>
                    </div>
                  )}
                </div>
              ))}

              {/* Message Bubbles */}
              {isMessagesLoading ? (
                <div className="text-center py-8 text-xs text-fg-muted">Loading messages...</div>
              ) : messages.length === 0 ? (
                <div className="text-center py-12 text-xs text-fg-muted space-y-2">
                  <MessageSquare size={32} className="mx-auto text-slate-300 dark:text-slate-600" />
                  <p className="font-semibold text-fg-muted">Start the conversation</p>
                  <p className="text-fg-muted">Ask questions, discuss details, or negotiate project terms.</p>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex items-end gap-2.5 ${msg.isMine ? 'justify-end' : 'justify-start'}`}
                  >
                    {!msg.isMine && (
                      <div className="w-8 h-8 rounded-full bg-surface-muted overflow-hidden flex-shrink-0">
                        {msg.senderAvatar ? (
                          <img src={getMediaUrl(msg.senderAvatar)} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full bg-primary-600 text-white flex items-center justify-center text-xs font-bold">
                            {getInitials(msg.senderName)}
                          </div>
                        )}
                      </div>
                    )}

                    <div
                      className={`max-w-[75%] sm:max-w-md rounded-2xl px-4 py-3 shadow-sm space-y-1 ${
                        msg.isMine
                          ? 'bg-primary-600 text-white rounded-br-none'
                          : 'bg-surface text-fg border border-border-subtle rounded-bl-none'
                      }`}
                    >
                      <p className="text-sm leading-relaxed whitespace-pre-wrap font-normal break-words">
                        {msg.body}
                      </p>
                      <div
                        className={`text-[10px] text-right font-medium ${
                          msg.isMine ? 'text-primary-100' : 'text-fg-muted'
                        }`}
                      >
                        {formatDate(msg.createdAt)}
                      </div>
                    </div>
                  </div>
                ))
              )}
              {/* Live Typing Indicator Bubble */}
              {partnerTyping && (
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-muted text-fg-muted text-xs w-fit animate-pulse mb-2 border border-border-subtle shadow-sm">
                  <div className="flex gap-1 items-center">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary-600 animate-bounce" />
                    <span className="w-1.5 h-1.5 rounded-full bg-primary-600 animate-bounce [animation-delay:0.2s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-primary-600 animate-bounce [animation-delay:0.4s]" />
                  </div>
                  <span className="font-medium text-fg">{partnerTyping} is typing...</span>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Bottom Message Input Bar */}
            <form onSubmit={handleSendMessage} className="p-3 sm:p-4 border-t border-border-subtle bg-surface flex items-end gap-2">
              <textarea
                aria-label="Type your message"
                value={messageInput}
                onChange={handleInputChange}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage(e);
                  }
                }}
                placeholder="Type your message... (Enter to send, Shift+Enter for new line)"
                rows={1}
                className="input text-sm py-2.5 px-4 resize-none flex-1 max-h-32 min-h-[42px] focus:ring-primary-500 rounded-2xl"
              />

              <button
                type="submit"
                aria-label="Send message"
                disabled={!messageInput.trim() || sendMessageMutation.isPending}
                className="btn-primary p-2.5 rounded-2xl flex-shrink-0 shadow-md active:scale-95 disabled:opacity-40 transition-transform"
                title="Send message"
              >
                <Send size={18} />
              </button>
            </form>
          </div>
        ) : (
          /* Empty Right Pane when no conversation is selected */
          <div className="flex-1 hidden md:flex flex-col items-center justify-center p-8 text-center bg-surface-muted">
            <div className="w-16 h-16 rounded-3xl bg-blue-50 dark:bg-primary-950/60 text-primary-600 dark:text-primary-400 flex items-center justify-center mb-4 shadow-sm">
              <MessageSquare size={32} />
            </div>
            <h2 className="text-lg font-bold text-fg">Your Messages & Custom Offers</h2>
            <p className="text-xs text-fg-muted max-w-sm mt-1">
              Select a conversation from the sidebar to chat, negotiate project details, or review custom offers.
            </p>
          </div>
        )}
      </div>
      <CustomOfferModal ctx={ctx} />
      {pendingOfferCheckout && (
        <StripeEscrowCheckoutModal
          isOpen={true}
          onClose={() => setPendingOfferCheckout(null)}
          orderId={pendingOfferCheckout.orderId}
          title={pendingOfferCheckout.title}
          amount={pendingOfferCheckout.amount}
          currency={pendingOfferCheckout.currency}
          onSuccess={(paidOrderId) => {
            setPendingOfferCheckout(null);
            refetchOffers();
            refetchMessages();
            navigate(`/orders/${paidOrderId}`);
          }}
        />
      )}
    </div>
  );
}
