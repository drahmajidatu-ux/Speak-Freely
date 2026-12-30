import type { AppView, CompanySettings } from '../types.ts';

interface FooterProps {
  onNavigate: (view: AppView) => void;
  settings: CompanySettings;
}

export function Footer({ onNavigate, settings }: FooterProps) {
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-slate-200 bg-navy-950 text-slate-300">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
          <div className="md:col-span-5">
            <p className="font-display text-base font-bold text-white tracking-tight">
              {settings.companyName}
            </p>
            <p className="mt-2 text-sm text-slate-300/85 max-w-sm leading-relaxed">
              Your voice matters. Your identity stays private.
            </p>
          </div>

          <div className="md:col-span-4">
            <p className="text-sm font-semibold text-white">Employee Portal</p>
            <ul className="mt-3 space-y-2 text-sm">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('send')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Send an Anonymous Message
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('board')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  View Messages and Replies
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('track')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Track My Message
                </button>
              </li>
            </ul>
          </div>

          <div className="md:col-span-3">
            <p className="text-sm font-semibold text-white">Management</p>
            <ul className="mt-3 space-y-2 text-sm">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Admin Portal
                </button>
              </li>
              <li>
                <a
                  href="#anonymity-limits"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('home');
                    setTimeout(() => {
                      document.getElementById('anonymity-limits')?.scrollIntoView({ behavior: 'smooth' });
                    }, 80);
                  }}
                  className="hover:text-white transition-colors"
                >
                  Privacy &amp; Anonymity Notice
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 border-t border-white/10 pt-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-400">
          <p>&copy; {year} {settings.companyName}. Anonymous communication portal.</p>
          <p>No names, emails, employee IDs, or logins are required to submit messages.</p>
        </div>
      </div>
    </footer>
  );
}
