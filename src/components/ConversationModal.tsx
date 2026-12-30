import { useEffect } from 'react';
import { X } from 'lucide-react';
import type { FeedbackMessage } from '../types.ts';
import { formatDateTime, getStatusTextClass } from '../lib/format.ts';

interface ConversationModalProps {
  message: FeedbackMessage | null;
  onClose: () => void;
}

export function ConversationModal({ message, onClose }: ConversationModalProps) {
  useEffect(() => {
    if (!message) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [message, onClose]);

  if (!message) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="conversation-title"
      onClick={onClose}
    >
      <div
        className="animate-surface-enter flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
              <span className="font-mono font-medium text-navy-900 tabular-nums">
                {message.referenceNumber}
              </span>
              <span aria-hidden="true">·</span>
              <span>{message.category}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{formatDateTime(message.submittedAt)}</span>
              <span aria-hidden="true">·</span>
              <span className={getStatusTextClass(message.replyStatus)}>{message.replyStatus}</span>
            </div>
            <h2
              id="conversation-title"
              className="mt-2 text-xl font-bold text-navy-900 leading-snug"
            >
              {message.subject || 'Anonymous message'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close conversation"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-navy-900 cursor-pointer"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-6 space-y-6">
          <section aria-label="Original anonymous message">
            <p className="text-xs font-semibold text-slate-500">Original anonymous message</p>
            <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed text-slate-800">
              {message.content}
            </p>
          </section>

          <div className="border-t border-slate-200 pt-6">
            <p className="text-xs font-semibold text-slate-500">
              {message.replies.length === 0
                ? 'Management response'
                : message.replies.length === 1
                  ? 'Management response (1)'
                  : `Management responses (${message.replies.length})`}
            </p>

            {message.replies.length === 0 ? (
              <p className="mt-3 text-sm text-slate-600 bg-slate-50 rounded-lg border border-slate-200 px-4 py-4">
                This message has not yet received a reply from management. Check back later using reference number{' '}
                <span className="font-mono font-medium text-navy-900">{message.referenceNumber}</span>.
              </p>
            ) : (
              <div className="mt-3 space-y-4">
                {message.replies.map((reply) => (
                  <article
                    key={reply.id}
                    className="rounded-lg bg-accent-50/70 border border-accent-100 px-5 py-4"
                  >
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-600">
                      <span className="font-semibold text-navy-900">Leadership Reply</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatDateTime(reply.repliedAt)}</span>
                      {reply.updatedAt && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Edited {formatDateTime(reply.updatedAt)}</span>
                        </>
                      )}
                    </div>
                    <p className="mt-2.5 whitespace-pre-wrap text-[15px] leading-relaxed text-slate-800">
                      {reply.content}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-navy-900 hover:bg-slate-50 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
