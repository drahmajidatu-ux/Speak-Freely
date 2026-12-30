import { ArrowRight, MessageSquareText, Search } from 'lucide-react';
import type { AppView } from '../types.ts';

const HERO_IMAGE = '/src/assets/images/hero_trust_office_1798522733067.jpg';
const PRIVACY_IMAGE = '/src/assets/images/privacy_dialogue_room_1798522733195.jpg';

interface HomeViewProps {
  onNavigate: (view: AppView) => void;
}

export function HomeView({ onNavigate }: HomeViewProps) {
  return (
    <div className="animate-surface-enter">
      {/* Hero Section */}
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
          <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="flex flex-col justify-center lg:col-span-6">
              <p className="text-sm font-semibold text-accent-600">
                Your voice matters. Your identity stays private.
              </p>

              <h1 className="mt-3 font-display text-[clamp(2.25rem,4vw,3.5rem)] font-bold tracking-tight text-navy-900 leading-[1.08]">
                Your Voice Matters.
              </h1>

              <p className="mt-5 text-lg text-slate-700 leading-relaxed max-w-xl">
                A safe and anonymous space for employees to share their thoughts, raise concerns and communicate directly with management.
              </p>

              <p className="mt-4 text-[15px] text-slate-600 leading-relaxed max-w-xl">
                Your identity is not required when submitting a message. Share your thoughts honestly and respectfully. Management will review submissions and respond through this platform.
              </p>

              <div className="mt-8 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('send')}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-navy-900 px-5 text-sm font-semibold text-white hover:bg-navy-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-600 focus-visible:ring-offset-2"
                >
                  Send an Anonymous Message
                  <ArrowRight className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('board')}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-5 text-sm font-medium text-navy-900 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-600 focus-visible:ring-offset-2"
                >
                  <MessageSquareText className="h-4 w-4 text-slate-500" />
                  View Messages and Replies
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('track')}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-md px-3 text-sm font-medium text-accent-600 hover:text-navy-900 hover:bg-accent-50/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-600 focus-visible:ring-offset-2"
                >
                  <Search className="h-4 w-4" />
                  Track My Message
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[260px] lg:min-h-[420px] w-full overflow-hidden rounded-xl bg-navy-900">
                <img
                  src={HERO_IMAGE}
                  alt="Modern architectural office atrium with frosted privacy glass and deep navy acoustic panels"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-navy-950/65 via-navy-950/15 to-transparent"
                />
                <div className="absolute inset-x-0 bottom-0 p-6 sm:p-8 text-white">
                  <p className="text-sm font-semibold">Direct channel to leadership</p>
                  <p className="mt-1 text-sm text-slate-200 max-w-md leading-relaxed">
                    Every submission receives a unique reference number so you can follow up without creating an account or signing in.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="bg-canvas border-b border-slate-200">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-navy-900">
              How anonymous communication works
            </h2>
            <p className="mt-3 text-[15px] text-slate-600 leading-relaxed">
              No employee account or sign-in required. Send honest feedback and follow official leadership responses directly through this platform.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-3 border-t border-slate-200 pt-8">
            <div>
              <p className="font-mono text-xs font-medium text-accent-600 tabular-nums">01</p>
              <h3 className="mt-2 text-lg font-bold text-navy-900">Write without signing in</h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Choose a category, add an optional subject, and share your message. No name, employee ID, email address, or phone number is asked.
              </p>
            </div>

            <div>
              <p className="font-mono text-xs font-medium text-accent-600 tabular-nums">02</p>
              <h3 className="mt-2 text-lg font-bold text-navy-900">Save your reference number</h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                After submission, you receive a unique code such as SF-2026-XXXXXX. Keep it somewhere private to check your reply status later.
              </p>
            </div>

            <div>
              <p className="font-mono text-xs font-medium text-accent-600 tabular-nums">03</p>
              <h3 className="mt-2 text-lg font-bold text-navy-900">Read published replies together</h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                When management publishes a response, the original anonymous message and official reply automatically appear on the message board.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Privacy & Honest Limits of Anonymity */}
      <section id="anonymity-limits" className="bg-white scroll-mt-20">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-5">
              <div className="overflow-hidden rounded-xl bg-slate-200 aspect-[4/3]">
                <img
                  src={PRIVACY_IMAGE}
                  alt="Minimalist frosted glass partition inside a quiet office room"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>

            <div className="lg:col-span-7">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-navy-900">
                Privacy safeguards and limits of anonymity
              </h2>
              <p className="mt-3 text-[15px] text-slate-600 leading-relaxed">
                Trust depends on being transparent about both what this platform protects and what no web application can completely eliminate.
              </p>

              <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 border-t border-slate-200 pt-6">
                <div>
                  <h3 className="text-sm font-bold text-navy-900">What we do not collect</h3>
                  <ul className="mt-2.5 space-y-2 text-sm text-slate-600 leading-relaxed">
                    <li>No employee accounts, names, IDs, email addresses, or phone numbers are requested or written to message records.</li>
                    <li>Pending or hidden messages are blocked from public lookup by reference number alone; checking status privately requires your random tracking key.</li>
                    <li>Only authorised administrators verified by Firebase Authentication and Firestore security rules can access the management console.</li>
                  </ul>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-navy-900">Practical limits to keep in mind</h3>
                  <ul className="mt-2.5 space-y-2 text-sm text-slate-600 leading-relaxed">
                    <li>Because your browser connects directly to Google Cloud/Firebase services, hosting providers, corporate Wi-Fi, or network proxies may observe technical metadata (such as IP address or request timing) outside this app.</li>
                    <li>Avoid writing names, exact dates, project codes, or phrasing inside your message that could indirectly identify you.</li>
                    <li>Complete anonymity cannot be guaranteed if an administrator is signed in within the same browser session or if identifiable details are included in the message text.</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
