import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { AdminPortalView } from './components/AdminPortalView.tsx';
import { ConversationModal } from './components/ConversationModal.tsx';
import { Footer } from './components/Footer.tsx';
import { Header } from './components/Header.tsx';
import { HomeView } from './components/HomeView.tsx';
import { MessageBoardView } from './components/MessageBoardView.tsx';
import { SendMessageView } from './components/SendMessageView.tsx';
import { TrackMessageView } from './components/TrackMessageView.tsx';
import { auth } from './lib/firebase.ts';
import { fetchCompanySettings, resolveAndSyncAdminUser } from './lib/firestore-data.ts';
import type { AdminUser, AppView, CompanySettings, FeedbackMessage } from './types.ts';

const DEFAULT_SETTINGS: CompanySettings = {
  companyName: 'Speak Freely',
  logoUrl: null,
  updatedAt: new Date().toISOString(),
};

function viewToPath(view: AppView): string {
  switch (view) {
    case 'send':
      return '/send';
    case 'board':
      return '/board';
    case 'track':
      return '/track';
    case 'admin':
      return '/admin';
    default:
      return '/';
  }
}

function readViewFromLocation(): AppView {
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  const hash = window.location.hash.replace(/^#\/?/, '');
  const candidate = pathname !== '/' ? pathname.slice(1) : hash;

  if (candidate === 'send' || candidate === 'board' || candidate === 'track' || candidate === 'admin') {
    return candidate;
  }
  return 'home';
}

export default function App() {
  const [view, setView] = useState<AppView>(readViewFromLocation);
  const [settings, setSettings] = useState<CompanySettings>(DEFAULT_SETTINGS);
  const [openMessage, setOpenMessage] = useState<FeedbackMessage | null>(null);
  const [trackReference, setTrackReference] = useState('');
  const [trackKey, setTrackKey] = useState('');

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [adminCheckLoading, setAdminCheckLoading] = useState(false);

  const loadSettings = useCallback(async () => {
    try {
      const data = await fetchCompanySettings();
      setSettings(data);
    } catch {
      // Keep default branding gracefully
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    let cancelled = false;
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (!user) {
        setAdminUser(null);
        setAdminCheckLoading(false);
        setAuthReady(true);
        return;
      }

      setAdminCheckLoading(true);
      resolveAndSyncAdminUser(user)
        .then((resolved) => {
          if (cancelled) return;
          setAdminUser(resolved);
        })
        .catch(() => {
          if (!cancelled) {
            setAdminUser(null);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setAdminCheckLoading(false);
            setAuthReady(true);
          }
        });
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    document.title =
      view === 'admin'
        ? `Admin Portal — ${settings.companyName}`
        : `${settings.companyName} — Anonymous Employee Communication Platform`;
  }, [settings.companyName, view]);

  useEffect(() => {
    const onPopState = () => {
      setView(readViewFromLocation());
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onPopState);
    };
  }, []);

  const navigate = useCallback((nextView: AppView) => {
    setView(nextView);
    const nextPath = viewToPath(nextView);
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleTrackReference = (referenceNumber: string, trackingKey = '') => {
    setTrackReference(referenceNumber);
    setTrackKey(trackingKey);
    navigate('track');
  };

  if (view === 'admin') {
    return (
      <AdminPortalView
        authReady={authReady}
        adminCheckLoading={adminCheckLoading}
        firebaseUser={firebaseUser}
        adminUser={adminUser}
        onBackToEmployeeHome={() => navigate('home')}
        settings={settings}
        onSettingsUpdated={setSettings}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900">
      <Header
        currentView={view}
        onNavigate={navigate}
        settings={settings}
        isAdminSignedIn={Boolean(adminUser)}
      />

      <main className="flex-1">
        {view === 'home' && <HomeView onNavigate={navigate} />}

        {view === 'send' && (
          <SendMessageView
            onTrackReference={handleTrackReference}
            onViewBoard={() => navigate('board')}
          />
        )}

        {view === 'board' && (
          <MessageBoardView
            onOpenMessage={setOpenMessage}
            onNavigateSend={() => navigate('send')}
          />
        )}

        {view === 'track' && (
          <TrackMessageView
            initialReference={trackReference}
            initialTrackingKey={trackKey}
          />
        )}
      </main>

      <Footer onNavigate={navigate} settings={settings} />

      <ConversationModal message={openMessage} onClose={() => setOpenMessage(null)} />
    </div>
  );
}
