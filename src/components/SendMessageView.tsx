import { useState, type FormEvent } from 'react';
import { ArrowRight, Check, Copy, Search, Send } from 'lucide-react';
import { extractFriendlyError, submitAnonymousMessage } from '../lib/firestore-data.ts';
import { formatDateTime } from '../lib/format.ts';
import { MESSAGE_CATEGORIES, type MessageCategory } from '../types.ts';

interface SendMessageViewProps {
  onTrackReference: (referenceNumber: string, trackingKey?: string) => void;
  onViewBoard: () => void;
}

interface SubmissionReceipt {
  referenceNumber: string;
  trackingKey: string;
  submittedAt: string;
  category: MessageCategory;
}

export function SendMessageView({
  onTrackReference,
  onViewBoard,
}: SendMessageViewProps) {
  const [category, setCategory] = useState<MessageCategory>('Suggestions');
  const [subject, setSubject] = useState('');
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<SubmissionReceipt | null>(null);
  const [copiedField, setCopiedField] = useState<'ref' | 'key' | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    const trimmedContent = content.trim();
    if (trimmedContent.length < 10) {
      setError('Please write at least 10 characters so management can understand your message.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitAnonymousMessage({
        category,
        subject: subject.trim(),
        content: trimmedContent,
      });
      setReceipt({
        referenceNumber: result.referenceNumber,
        trackingKey: result.trackingKey,
        submittedAt: result.submittedAt,
        category: result.category,
      });
      setSubject('');
      setContent('');
    } catch (err) {
      setError(extractFriendlyError(err, 'Unable to submit your message right now.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async (value: string, field: 'ref' | 'key') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      setCopiedField(null);
    }
  };

  if (receipt) {
    return (
      <section className="animate-surface-enter bg-canvas py-12 sm:py-16 min-h-[calc(100vh-16rem)]">
        <div className="mx-auto max-w-2xl px-4 sm:px-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-10">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              <Check className="h-5 w-5" />
            </div>

            <h1 className="mt-5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-navy-900">
              Your message has been submitted
            </h1>
            <p className="mt-3 text-[15px] text-slate-600 leading-relaxed">
              Thank you for speaking honestly. Save both your reference number and private tracking key below. Pending or hidden messages cannot be looked up using the reference number alone.
            </p>

            <div className="mt-7 space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-5">
              <div>
                <p className="text-xs font-semibold text-slate-500">Your unique reference number</p>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-3">
                  <span className="font-mono text-2xl font-medium tracking-wide text-navy-900 tabular-nums select-all">
                    {receipt.referenceNumber}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy(receipt.referenceNumber, 'ref')}
                    className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-navy-900 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copiedField === 'ref' ? (
                      <Check className="h-4 w-4 text-emerald-700" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                    {copiedField === 'ref' ? 'Copied' : 'Copy reference'}
                  </button>
                </div>
              </div>

              <div className="border-t border-slate-200 pt-4">
                <p className="text-xs font-semibold text-slate-500">Your private tracking key (save privately)</p>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-3">
                  <span className="font-mono text-lg font-medium tracking-wide text-navy-900 tabular-nums select-all">
                    {receipt.trackingKey}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy(receipt.trackingKey, 'key')}
                    className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-navy-900 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copiedField === 'key' ? (
                      <Check className="h-4 w-4 text-emerald-700" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                    {copiedField === 'key' ? 'Copied' : 'Copy key'}
                  </button>
                </div>
                <p className="mt-2 text-xs text-slate-500 leading-relaxed">
                  Only a one-way cryptographic hash of your key is stored in the database. Keep this key safe — it cannot be recovered if lost.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 border-t border-slate-200 pt-3">
                <span>{receipt.category}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{formatDateTime(receipt.submittedAt)}</span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-amber-700">Pending Review · Awaiting Response</span>
              </div>
            </div>

            <div className="mt-8 flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() => onTrackReference(receipt.referenceNumber, receipt.trackingKey)}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-navy-900 px-5 text-sm font-semibold text-white hover:bg-navy-800 cursor-pointer"
              >
                <Search className="h-4 w-4" />
                Track this message
              </button>
              <button
                type="button"
                onClick={() => setReceipt(null)}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-5 text-sm font-medium text-navy-900 hover:bg-slate-50 cursor-pointer"
              >
                Send another message
              </button>
              <button
                type="button"
                onClick={onViewBoard}
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium text-accent-600 hover:text-navy-900 cursor-pointer"
              >
                Message board
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="animate-surface-enter bg-canvas py-10 sm:py-14 min-h-[calc(100vh-16rem)]">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h1 className="font-display text-3xl font-bold tracking-tight text-navy-900">
              Send an anonymous message
            </h1>
            <p className="mt-3 text-[15px] text-slate-600 leading-relaxed">
              Your name, employee ID, email address, and phone number are never required. Share complaints, suggestions, concerns, or questions directly with leadership.
            </p>

            <div className="mt-8 border-t border-slate-200 pt-6 space-y-5 text-sm text-slate-600">
              <div>
                <p className="font-semibold text-navy-900">Before you send</p>
                <p className="mt-1 leading-relaxed">
                  Avoid including personal names, direct email addresses, or details that could indirectly identify you inside the message body.
                </p>
              </div>
              <div>
                <p className="font-semibold text-navy-900">What happens next</p>
                <p className="mt-1 leading-relaxed">
                  You will receive a unique reference number immediately. Once management responds, the conversation is updated under that code and published to the message board when approved.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-8">
            <form
              onSubmit={handleSubmit}
              className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6"
              noValidate
            >
              <div>
                <label
                  htmlFor="message-category"
                  className="block text-sm font-semibold text-navy-900"
                >
                  Category
                </label>
                <p className="mt-1 text-xs text-slate-500">
                  Choose the topic that best describes your message.
                </p>
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5" role="radiogroup" aria-label="Message category">
                  {MESSAGE_CATEGORIES.map((item) => {
                    const selected = category === item;
                    return (
                      <button
                        key={item}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setCategory(item)}
                        className={`flex h-11 items-center justify-between rounded-md border px-3.5 text-left text-sm font-medium transition-colors cursor-pointer ${
                          selected
                            ? 'border-navy-900 bg-navy-900 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <span className="truncate">{item}</span>
                        {selected && <Check className="h-4 w-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="message-subject"
                  className="block text-sm font-semibold text-navy-900"
                >
                  Subject <span className="font-normal text-slate-500">(optional)</span>
                </label>
                <input
                  id="message-subject"
                  type="text"
                  maxLength={160}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Brief summary of your message"
                  className="mt-2 h-11 w-full rounded-md border border-slate-300 bg-white px-3.5 text-sm text-navy-900 placeholder:text-slate-400 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20"
                />
              </div>

              <div>
                <div className="flex items-baseline justify-between gap-4">
                  <label
                    htmlFor="message-content"
                    className="block text-sm font-semibold text-navy-900"
                  >
                    Your message
                  </label>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {content.length} / 4000
                  </span>
                </div>
                <textarea
                  id="message-content"
                  rows={8}
                  maxLength={4000}
                  required
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Write your thoughts honestly and respectfully..."
                  className="mt-2 w-full rounded-md border border-slate-300 bg-white p-3.5 text-[15px] leading-relaxed text-navy-900 placeholder:text-slate-400 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20 resize-y"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
                >
                  {error}
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-t border-slate-200 pt-5">
                <p className="text-xs text-slate-500">
                  No personal contact details are collected.
                </p>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-navy-900 px-6 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                  {submitting ? 'Submitting...' : 'Submit Message'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}
