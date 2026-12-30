import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CheckCircle2, Lock, MessageSquarePlus, Search, Send } from 'lucide-react';
import {
  extractFriendlyError,
  submitEmployeeFollowUp,
  trackMessageByReference,
} from '../lib/firestore-data.ts';
import { formatDateTime, getStatusTextClass } from '../lib/format.ts';
import type { FollowUpItem, MessageTrackingResult, ReplyItem } from '../types.ts';

interface TrackMessageViewProps {
  initialReference: string;
  initialTrackingKey?: string;
}

type PrivateThreadItem =
  | { kind: 'reply'; id: string; timestamp: string; reply: ReplyItem }
  | { kind: 'followUp'; id: string; timestamp: string; followUp: FollowUpItem };

function buildPrivateTimeline(
  privateReplies: ReplyItem[],
  followUps: FollowUpItem[],
): PrivateThreadItem[] {
  const entries: PrivateThreadItem[] = [
    ...privateReplies.map((reply) => ({
      kind: 'reply' as const,
      id: `r-${reply.id}`,
      timestamp: reply.repliedAt,
      reply,
    })),
    ...followUps.map((followUp) => ({
      kind: 'followUp' as const,
      id: `f-${followUp.id}`,
      timestamp: followUp.sentAt,
      followUp,
    })),
  ];
  return entries.sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
  );
}

export function TrackMessageView({
  initialReference,
  initialTrackingKey = '',
}: TrackMessageViewProps) {
  const [referenceInput, setReferenceInput] = useState(initialReference);
  const [trackingKeyInput, setTrackingKeyInput] = useState(initialTrackingKey);
  const [verifiedRef, setVerifiedRef] = useState('');
  const [verifiedKey, setVerifiedKey] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MessageTrackingResult | null>(null);

  const [followUpDraft, setFollowUpDraft] = useState('');
  const [followUpBusy, setFollowUpBusy] = useState(false);
  const [followUpError, setFollowUpError] = useState<string | null>(null);
  const [followUpSuccess, setFollowUpSuccess] = useState<string | null>(null);

  const performLookup = async (ref: string, key?: string) => {
    const normalized = ref.trim().toUpperCase();
    const trimmedKey = key?.trim() ?? '';
    if (!normalized) {
      setError('Please enter your unique reference number.');
      setResult(null);
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);
    setFollowUpError(null);
    setFollowUpSuccess(null);
    try {
      const outcome = await trackMessageByReference(normalized, trimmedKey);
      setResult(outcome);
      if (outcome.canFollowUp) {
        setVerifiedRef(normalized);
        setVerifiedKey(trimmedKey);
      } else {
        setVerifiedRef('');
        setVerifiedKey('');
      }
    } catch (err) {
      setError(extractFriendlyError(err, 'Unable to locate that reference number.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialReference) {
      setReferenceInput(initialReference);
      setTrackingKeyInput(initialTrackingKey);
      void performLookup(initialReference, initialTrackingKey);
    }
  }, [initialReference, initialTrackingKey]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void performLookup(referenceInput, trackingKeyInput);
  };

  const handleSendFollowUp = async (event: FormEvent) => {
    event.preventDefault();
    if (!result?.canFollowUp || !verifiedRef || !verifiedKey) return;

    const text = followUpDraft.trim();
    if (text.length < 2) {
      setFollowUpError('Please write a follow-up message before sending.');
      return;
    }

    setFollowUpBusy(true);
    setFollowUpError(null);
    setFollowUpSuccess(null);
    try {
      const created = await submitEmployeeFollowUp(verifiedRef, verifiedKey, text);
      setResult((prev) =>
        prev ? { ...prev, followUps: [...prev.followUps, created] } : prev,
      );
      setFollowUpDraft('');
      setFollowUpSuccess(
        'Follow-up sent privately to management. Only administrators and holders of your private tracking key can see it.',
      );
    } catch (err) {
      setFollowUpError(extractFriendlyError(err, 'Unable to send follow-up reply.'));
    } finally {
      setFollowUpBusy(false);
    }
  };

  const privateTimeline = useMemo(() => {
    if (!result) return [];
    return buildPrivateTimeline(result.privateReplies, result.followUps);
  }, [result]);

  const renderPrivateConversation = () => {
    if (!result?.canFollowUp) return null;

    return (
      <div className="border-t border-slate-200 pt-5 space-y-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 text-amber-700" />
            Private conversation — visible only with your tracking key
          </p>
          <p className="text-xs text-slate-500">
            Nothing in this section is ever published on the shared employee message board.
          </p>
        </div>

        {privateTimeline.length > 0 ? (
          <div className="space-y-3">
            {privateTimeline.map((entry) => {
              if (entry.kind === 'reply') {
                const { reply } = entry;
                return (
                  <div
                    key={entry.id}
                    className="rounded-lg border border-amber-200 bg-amber-50/50 px-5 py-4"
                  >
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-600">
                      <span className="font-semibold text-amber-900">
                        Private Management Reply
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatDateTime(reply.repliedAt)}</span>
                      {reply.updatedAt && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Edited {formatDateTime(reply.updatedAt)}</span>
                        </>
                      )}
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed text-slate-800">
                      {reply.content}
                    </p>
                  </div>
                );
              }

              const { followUp } = entry;
              return (
                <div
                  key={entry.id}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-5 py-4"
                >
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-600">
                    <span className="font-semibold text-navy-900">Your Anonymous Follow-Up</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatDateTime(followUp.sentAt)}</span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed text-slate-800">
                    {followUp.content}
                  </p>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 leading-relaxed">
            No private replies or follow-ups yet. You can add more details below anonymously.
          </p>
        )}

        {/* Anonymous Follow-Up Composer */}
        <form
          onSubmit={handleSendFollowUp}
          className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3"
        >
          <div className="flex items-baseline justify-between gap-2">
            <label
              htmlFor="employee-follow-up"
              className="text-sm font-semibold text-navy-900 inline-flex items-center gap-1.5"
            >
              <MessageSquarePlus className="h-4 w-4 text-accent-600" />
              Send an anonymous follow-up
            </label>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {followUpDraft.length} / 4000
            </span>
          </div>

          {followUpError && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
            >
              {followUpError}
            </div>
          )}

          {followUpSuccess && (
            <div
              role="status"
              className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 flex items-center gap-2"
            >
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
              <span>{followUpSuccess}</span>
            </div>
          )}

          <textarea
            id="employee-follow-up"
            rows={3}
            maxLength={4000}
            value={followUpDraft}
            onChange={(e) => setFollowUpDraft(e.target.value)}
            placeholder="Add clarification, answer a question from management, or share an update without revealing your identity..."
            className="w-full rounded-md border border-slate-300 bg-white p-3 text-sm leading-relaxed text-navy-900 placeholder:text-slate-400 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20 resize-y"
          />

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <p className="text-[11px] text-slate-500">
              Follow-ups are immutable once sent and never ask for your name or account.
            </p>
            <button
              type="submit"
              disabled={followUpBusy}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-navy-900 px-4 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              {followUpBusy ? 'Sending...' : 'Send Follow-Up'}
            </button>
          </div>
        </form>
      </div>
    );
  };

  return (
    <section className="animate-surface-enter bg-canvas py-10 sm:py-14 min-h-[calc(100vh-16rem)]">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
        <h1 className="font-display text-3xl font-bold tracking-tight text-navy-900">
          Track my message
        </h1>
        <p className="mt-2 text-[15px] text-slate-600 leading-relaxed">
          Enter your reference number to view a published response, or include your private tracking key to read private replies and send anonymous follow-up messages.
        </p>

        <form
          onSubmit={handleSubmit}
          className="mt-7 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4"
        >
          <div>
            <label
              htmlFor="track-reference"
              className="block text-sm font-semibold text-navy-900"
            >
              Reference number
            </label>
            <input
              id="track-reference"
              type="text"
              value={referenceInput}
              onChange={(e) => setReferenceInput(e.target.value.toUpperCase())}
              placeholder="SF-2026-XXXXXX"
              autoComplete="off"
              className="mt-2 h-11 w-full rounded-md border border-slate-300 bg-white px-3.5 font-mono text-sm uppercase tracking-wide text-navy-900 placeholder:text-slate-400 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20"
            />
          </div>

          <div>
            <label
              htmlFor="track-private-key"
              className="block text-sm font-semibold text-navy-900"
            >
              Private tracking key{' '}
              <span className="font-normal text-slate-500">
                (required for private replies and anonymous follow-ups)
              </span>
            </label>
            <input
              id="track-private-key"
              type="text"
              value={trackingKeyInput}
              onChange={(e) => setTrackingKeyInput(e.target.value.toUpperCase())}
              placeholder="XXXX-XXXX-XXXX-XXXX"
              autoComplete="off"
              className="mt-2 h-11 w-full rounded-md border border-slate-300 bg-white px-3.5 font-mono text-sm uppercase tracking-wide text-navy-900 placeholder:text-slate-400 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
            <p className="text-xs text-slate-500">
              Pending and hidden message contents are never exposed publicly by reference number alone.
            </p>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-navy-900 px-6 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="h-4 w-4" />
              {loading ? 'Checking...' : 'Check Status'}
            </button>
          </div>
        </form>

        {error && (
          <div
            role="alert"
            className="mt-6 rounded-lg border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        {result?.kind === 'status-only' && (
          <article className="animate-surface-enter mt-6 rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-6 py-5 bg-slate-50/70">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                  <span className="font-mono font-medium text-navy-900 tabular-nums">
                    {result.status.referenceNumber}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{result.status.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    Submitted {formatDateTime(result.status.submittedAt)}
                  </span>
                </div>
                <span className={`text-xs ${getStatusTextClass(result.status.replyStatus)}`}>
                  {result.status.replyStatus}
                </span>
              </div>
              <h2 className="mt-2.5 text-lg font-bold text-navy-900 flex items-center gap-2">
                <Lock className="h-4 w-4 text-slate-500" />
                Private status receipt
              </h2>
            </div>

            <div className="px-6 py-6 space-y-5 text-sm text-slate-700">
              <div className="space-y-2">
                <p>
                  <span className="font-semibold text-navy-900">Visibility:</span>{' '}
                  {result.status.publicationStatus === 'Hidden'
                    ? 'Hidden from the public message board by management'
                    : 'Private — awaiting management review before publication'}
                </p>
                <p>
                  <span className="font-semibold text-navy-900">Status:</span>{' '}
                  {result.status.replyStatus}
                  {result.status.latestReplyAt
                    ? ` (last updated ${formatDateTime(result.status.latestReplyAt)})`
                    : ''}
                </p>
              </div>

              {renderPrivateConversation()}
            </div>
          </article>
        )}

        {result?.kind === 'published' && (
          <article className="animate-surface-enter mt-6 rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-6 py-5 bg-slate-50/70">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                  <span className="font-mono font-medium text-navy-900 tabular-nums">
                    {result.message.referenceNumber}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{result.message.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    Submitted {formatDateTime(result.message.submittedAt)}
                  </span>
                </div>
                <span className={`text-xs ${getStatusTextClass(result.message.replyStatus)}`}>
                  {result.message.replyStatus}
                </span>
              </div>

              <h2 className="mt-2.5 text-xl font-bold text-navy-900">
                {result.message.subject || 'Anonymous message'}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Visibility: Published on the public message board
              </p>
            </div>

            <div className="px-6 py-6 space-y-6">
              <div>
                <p className="text-xs font-semibold text-slate-500">Original anonymous message</p>
                <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed text-slate-800">
                  {result.message.content}
                </p>
              </div>

              <div className="border-t border-slate-200 pt-6">
                <p className="text-xs font-semibold text-slate-500">
                  {result.message.replies.length === 0
                    ? 'Public management response'
                    : result.message.replies.length === 1
                      ? 'Public management response (1)'
                      : `Public management responses (${result.message.replies.length})`}
                </p>

                {result.message.replies.length === 0 ? (
                  <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-4 text-sm text-slate-600">
                    Your message has been received and is awaiting a public response from management.
                  </p>
                ) : (
                  <div className="mt-3 space-y-4">
                    {result.message.replies.map((reply) => (
                      <div
                        key={reply.id}
                        className="rounded-lg border border-accent-100 bg-accent-50/70 px-5 py-4"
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
                        <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed text-slate-800">
                          {reply.content}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {result.canFollowUp ? (
                renderPrivateConversation()
              ) : (
                <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                  Are you the author of this message? Enter your private tracking key above to view any private replies or send an anonymous follow-up.
                </p>
              )}
            </div>
          </article>
        )}
      </div>
    </section>
  );
}
