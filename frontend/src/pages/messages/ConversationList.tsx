import { QueryErrorState } from '@/components/ui';
import { getInitials, formatDate, getMediaUrl } from '@/utils';
import { MessageSquare, Search, FileText, RefreshCw } from 'lucide-react';
import type { MessagesContext } from './useMessages';

export default function ConversationList({ ctx }: { ctx: MessagesContext }) {
  const {
    activeConversationId,
    selectConversation,
    searchFilter,
    setSearchFilter,
    activeFilterTab,
    setActiveFilterTab,
    conversations,
    isConversationsLoading,
    isConversationsError,
    refetchConversations,
    filteredConversations,
  } = ctx;

  return (
    <div
      className={`w-full md:w-80 lg:w-96 border-r border-border-subtle flex-col bg-surface-muted flex-shrink-0 ${
        activeConversationId ? 'hidden md:flex' : 'flex'
      }`}
    >
          {/* Header & Search */}
          <div className="p-4 border-b border-border-subtle bg-surface space-y-3">
            <div className="flex items-center justify-between">
              <h1 className="text-xl font-extrabold text-fg flex items-center gap-2">
                <MessageSquare className="text-primary-600 dark:text-primary-400" size={22} />
                Messages
              </h1>
              <span className="text-xs bg-surface-muted text-fg-muted border border-border-subtle px-2.5 py-1 rounded-full font-bold">
                {conversations.length}
              </span>
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-muted" />
              <input
                type="text"
                aria-label="Search conversations"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder="Search conversations..."
                className="input text-xs pl-9 py-2 bg-surface-muted border-border-subtle focus:bg-surface w-full"
              />
            </div>

            {/* Filter Tabs */}
            <div className="flex gap-2">
              <button type="button"
                onClick={() => setActiveFilterTab('all')}
                className={`text-xs px-3 py-1 rounded-lg font-semibold transition-colors ${
                  activeFilterTab === 'all'
                    ? 'bg-primary-600 text-white'
                    : 'text-fg-muted hover:text-fg hover:bg-surface-muted'
                }`}
              >
                All Messages
              </button>
              <button type="button"
                onClick={() => setActiveFilterTab('unread')}
                className={`text-xs px-3 py-1 rounded-lg font-semibold transition-colors flex items-center gap-1.5 ${
                  activeFilterTab === 'unread'
                    ? 'bg-primary-600 text-white'
                    : 'text-fg-muted hover:text-fg hover:bg-surface-muted'
                }`}
              >
                <span>Unread</span>
                {conversations.some((c) => (c.unreadCount || 0) > 0) && (
                  <span className="w-2 h-2 rounded-full bg-red-500" />
                )}
              </button>
            </div>
          </div>

          {/* Conversations Scroll Area */}
          <div className="flex-1 overflow-y-auto divide-y divide-border-subtle">
            {isConversationsLoading ? (
              <div className="p-8 text-center text-xs text-fg-muted flex flex-col items-center gap-2">
                <RefreshCw size={20} className="animate-spin text-primary-500" />
                <span>Loading conversations...</span>
              </div>
            ) : isConversationsError ? (
              <div className="p-4">
                <QueryErrorState
                  title="Could not load messages"
                  description="Please retry to load your conversations."
                  onRetry={() => refetchConversations()}
                />
              </div>
            ) : filteredConversations.length === 0 ? (
              <div className="p-8 text-center text-xs text-fg-muted space-y-2">
                <MessageSquare size={32} className="mx-auto text-slate-300 dark:text-slate-600" />
                <p className="font-medium text-fg-muted">No conversations found</p>
                <p className="text-[11px] text-fg-muted">
                  When clients or freelancers contact you, messages will appear here.
                </p>
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const isActive = conv.id === activeConversationId;
                const hasUnread = (conv.unreadCount || 0) > 0;

                return (
                  <button type="button"
                    key={conv.id}
                    onClick={() => selectConversation(conv.id)}
                    className={`w-full text-left p-3.5 transition-all flex items-start gap-3 relative group ${
                      isActive
                        ? 'bg-surface border-l-4 border-l-primary-600 shadow-sm'
                        : 'hover:bg-surface/80'
                    }`}
                  >
                    {/* User Avatar with status */}
                    <div className="relative flex-shrink-0">
                      {conv.otherUserAvatar ? (
                        <img
                          src={getMediaUrl(conv.otherUserAvatar)}
                          alt={conv.otherUserName}
                          className="w-11 h-11 rounded-full object-cover ring-2 ring-border-subtle"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-full bg-gradient-to-br from-primary-600 to-indigo-700 text-white flex items-center justify-center font-bold text-sm shadow-sm">
                          {getInitials(conv.otherUserName)}
                        </div>
                      )}
                      <span className="w-3 h-3 rounded-full bg-emerald-500 border-2 border-surface absolute bottom-0 right-0" />
                    </div>

                    {/* Details */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <p className={`text-sm truncate ${hasUnread ? 'font-bold text-fg' : 'font-semibold text-fg'}`}>
                          {conv.otherUserName}
                        </p>
                        <span className="text-[10px] text-fg-muted flex-shrink-0">
                          {conv.lastMessageAt ? formatDate(conv.lastMessageAt) : ''}
                        </span>
                      </div>

                      {/* Service / Role Tag */}
                      {conv.listingTitle && (
                        <p className="text-[11px] text-primary-600 dark:text-primary-400 font-medium truncate mb-1 flex items-center gap-1">
                          <FileText size={11} className="flex-shrink-0" />
                          <span className="truncate">{conv.listingTitle}</span>
                        </p>
                      )}

                      {/* Last Message Snippet */}
                      <p
                        className={`text-xs truncate ${
                          hasUnread ? 'text-fg font-semibold' : 'text-fg-muted'
                        }`}
                      >
                        {conv.lastMessage || 'Conversation started'}
                      </p>
                    </div>

                    {/* Unread Pill */}
                    {hasUnread && (
                      <span className="w-5 h-5 rounded-full bg-primary-600 text-white text-[10px] font-bold flex items-center justify-center flex-shrink-0 mt-1 shadow-sm">
                        {conv.unreadCount}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
  );
}
