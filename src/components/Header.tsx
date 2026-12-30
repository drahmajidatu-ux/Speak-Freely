import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { AppView, CompanySettings } from '../types.ts';
import { BrandMark } from './BrandMark.tsx';

interface HeaderProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  settings: CompanySettings;
  isAdminSignedIn: boolean;
}

const NAV_ITEMS: { view: AppView; label: string }[] = [
  { view: 'home', label: 'Home' },
  { view: 'send', label: 'Send Message' },
  { view: 'board', label: 'Message Board' },
  { view: 'track', label: 'Track Message' },
];

export function Header({
  currentView,
  onNavigate,
  settings,
  isAdminSignedIn,
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  const handleSelect = (view: AppView) => {
    setMenuOpen(false);
    onNavigate(view);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line brand mark + editable company name */}
        <button
          type="button"
          onClick={() => handleSelect('home')}
          className="flex min-w-0 items-center gap-2.5 text-left text-navy-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-600 focus-visible:ring-offset-2 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
        >
          <BrandMark logoUrl={settings.logoUrl} companyName={settings.companyName} size="sm" />
          <span className="font-display text-base font-bold tracking-tight truncate max-w-[180px] sm:max-w-[240px]">
            {settings.companyName}
          </span>
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav aria-label="Primary" className="hidden md:flex items-center gap-7">
          {NAV_ITEMS.map((item) => {
            const active = currentView === item.view;
            return (
              <button
                key={item.view}
                type="button"
                onClick={() => handleSelect(item.view)}
                className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-600 focus-visible:ring-offset-2 rounded-sm ${
                  active ? 'text-navy-900 font-semibold' : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[17px] h-0.5 bg-navy-900"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Admin Portal action button */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => handleSelect('admin')}
            className="hidden sm:inline-flex items-center justify-center rounded-md bg-navy-900 px-4 py-2 text-sm font-medium text-white hover:bg-navy-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-600 focus-visible:ring-offset-2"
          >
            {isAdminSignedIn ? 'Admin Dashboard' : 'Admin Portal'}
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen}
            className="inline-flex md:hidden h-10 w-10 items-center justify-center rounded-md border border-slate-200 text-navy-900 hover:bg-slate-50 cursor-pointer"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {menuOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 pb-5 pt-3">
          <nav aria-label="Mobile" className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const active = currentView === item.view;
              return (
                <button
                  key={item.view}
                  type="button"
                  onClick={() => handleSelect(item.view)}
                  className={`flex h-11 items-center rounded-md px-3 text-left text-sm font-medium transition-colors cursor-pointer ${
                    active ? 'bg-slate-100 text-navy-900 font-semibold' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            <div className="mt-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => handleSelect('admin')}
                className="flex h-11 w-full items-center justify-center rounded-md bg-navy-900 px-4 text-sm font-medium text-white hover:bg-navy-800 cursor-pointer"
              >
                {isAdminSignedIn ? 'Admin Dashboard' : 'Admin Portal'}
              </button>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
