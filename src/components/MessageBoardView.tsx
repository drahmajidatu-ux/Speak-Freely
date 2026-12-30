import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, MessageSquareText, RefreshCw, Search } from 'lucide-react';
import {
  extractFriendlyError,
  fetchPublishedMessages,
  filterAndSortMessages,
  subscribePublishedMessages,
} from '../lib/firestore-data.ts';
import { formatDateTime, getStatusTextClass } from '../lib/format.ts';
import { MESSAGE_CATEGORIES, type FeedbackMessage } from '../types.ts';

interface MessageBoardViewProps {
  onOpenMessage: (message: FeedbackMessage) => void;
  onNavigateSend: () => void;
}

export function MessageBoardView({
  onOpenMessage,
  onNavigateSend,
}: MessageBoardViewProps) {
  const [category, setCategory] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');
  const [allMessages, setAllMessages] = useState<FeedbackMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    const unsubscribe = subscribePublishedMessages(
      (items) => {
        setAllMessages(items);
        setLoading(false);
        setRefreshing(false);
      },
      (err) => {
        setError(extractFriendlyError(err, 'Unable to load published messages.'));
        setLoading(false);
        setRefreshing(false);
      },
    );
    return unsubscribe;
  }, []);

  const handleManualRefresh = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const items = await fetchPublishedMessages();
      setAllMessages(items);
    } catch (err) {
      setError(extractFriendlyError(err, 'Unable to refresh published messages.'));
    } finally {
      setRefreshing(false);
    }
  }, []);

  const messages = useMemo(
    () => filterAndSortMessages(allMessages, { category, search, sort }),
    [allMessages, category, search, sort],
  );

  const filterOptions = ['All', ...MESSAGE_CATEGORIES];

  return (
    <section className="animate-surface-enter bg-canvas py-10 sm:py-14 min-h-[calc(100vh-16rem)]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="font-display text-3xl font-bold tracking-tight text-navy-900">
              Messages and replies
            </h1>
            <p className="mt-2 text-[15px] text-slate-600 leading-relaxed">
              Read-only board showing published anonymous messages alongside official public administrator replies. Private replies are never displayed here and appear only to the tracking-key holder.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              disabled={refreshing}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3.5 text-sm font-medium text-navy-900 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={onNavigateSend}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-navy-900 px-4 text-sm font-semibold text-white hover:bg-navy-800 whitespace-nowrap cursor-pointer"
            >
              Send a Message
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Filter & Search Toolbar */}
        <div className="mt-8 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by reference number, subject, or keyword..."
                aria-label="Search messages"
                className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm text-navy-900 placeholder:text-slate-400 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20"
              />
            </div>

            <select
              value={sort}
              onChange={(e) => setSort(e.target.value === 'oldest' ? 'oldest' : 'newest')}
              aria-label="Sort messages by date"
              className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20 sm:w-44"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </div>

          <div
            className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3"
            role="tablist"
            aria-label="Filter by category"
          >
            {filterOptions.map((option) => {
              const active = category === option;
              return (
                <button
                  key={option}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCategory(option)}
                  className={`h-8 rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-navy-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-navy-900'
                  }`}
                >
                  {option}
                </button>
              );
            })}
          </div>
        </div>

        {/* Results */}
        <div className="mt-6">
          {error && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800">
              {error}
            </div>
          )}

          {loading ? (
            <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-200">
              {[1, 2, 3].map((row) => (
                <div key={row} className="p-6 animate-pulse space-y-3">
                  <div className="h-3.5 w-56 rounded bg-slate-200" />
                  <div className="h-5 w-80 max-w-full rounded bg-slate-200" />
                  <div className="h-4 w-full rounded bg-slate-100" />
                </div>
              ))}
            </div>
          ) : messages.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
              <MessageSquareText className="mx-auto h-8 w-8 text-slate-400" />
              <h2 className="mt-4 text-lg font-bold text-navy-900">No published messages match</h2>
              <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto">
                {search || category !== 'All'
                  ? 'Try adjusting your search query or switching to All categories.'
                  : 'Once the administrator publishes a reply, it will appear here automatically.'}
              </p>
              {(search || category !== 'All') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setCategory('All');
                  }}
                  className="mt-5 h-10 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-navy-900 hover:bg-slate-50 cursor-pointer"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              {messages.map((message) => {
                const latestReply =
                  message.replies.length > 0 ? message.replies[message.replies.length - 1] : null;
                return (
                  <article
                    key={message.id}
                    className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
                  >
                    {/* Message Information */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
                        <span className="font-mono font-medium text-navy-900 tabular-nums">
                          {message.referenceNumber}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{message.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          Submitted {formatDateTime(message.submittedAt)}
                        </span>
                        {latestReply && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              Replied {formatDateTime(latestReply.repliedAt)}
                            </span>
                          </>
                        )}
                      </div>
                      <span className={`text-xs ${getStatusTextClass(message.replyStatus)}`}>
                        {message.replyStatus}
                      </span>
                    </div>

                    {/* Original Anonymous Message */}
                    <div>
                      <p className="text-xs font-semibold text-slate-500">Original Anonymous Message</p>
                      <h2 className="mt-1.5 text-lg font-bold text-navy-900 leading-snug">
                        <button
                          type="button"
                          onClick={() => onOpenMessage(message)}
                          className="text-left hover:text-accent-600 transition-colors cursor-pointer"
                        >
                          {message.subject || 'Anonymous message'}
                        </button>
                      </h2>
                      <p className="mt-2 whitespace-pre-wrap text-[15px] text-slate-700 leading-relaxed">
                        {message.content}
                      </p>
                    </div>

                    {/* Administrator's Reply */}
                    {message.replies.length > 0 ? (
                      <div className="space-y-3 border-t border-slate-100 pt-4">
                        <p className="text-xs font-semibold text-slate-500">
                          {message.replies.length === 1
                            ? "Administrator's Reply"
                            : `Administrator's Replies (${message.replies.length})`}
                        </p>
                        {message.replies.map((reply) => (
                          <div
                            key={reply.id}
                            className="rounded-lg bg-accent-50/70 border border-accent-100 px-5 py-4"
                          >
                            <p className="whitespace-pre-wrap text-[15px] text-slate-800 leading-relaxed">
                              {reply.content}
                            </p>
                            <p className="mt-2 text-xs text-slate-500 tabular-nums">
                              Replied {formatDateTime(reply.repliedAt)}
                              {reply.updatedAt ? ` · Edited ${formatDateTime(reply.updatedAt)}` : ''}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="border-t border-slate-100 pt-4 text-xs text-slate-500">
                        Awaiting administrator response.
                      </p>
                    )}

                    <div className="flex items-center justify-end">
                      <button
                        type="button"
                        onClick={() => onOpenMessage(message)}
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent-600 hover:text-navy-900 transition-colors cursor-pointer"
                      >
                        Open conversation view
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
