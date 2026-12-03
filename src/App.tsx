import { useCallback, useEffect, useState } from 'react';
import { apiFetch, setAuthToken } from './lib/api';
import { useAviatorSocket } from './hooks/useAviatorSocket';
import type { BetRecord, RoundRecord, UserProfile } from './types';
import { TopBar, type AppView } from './components/TopBar';
import { RoundHistoryBar } from './components/RoundHistoryBar';
import { FlightCanvas } from './components/FlightCanvas';
import { BetControlPanel } from './components/BetControlPanel';
import { LiveBetsSidebar } from './components/LiveBetsSidebar';
import { DepositView } from './components/DepositView';
import { AdminPanel } from './components/AdminPanel';
import { AuthModal } from './components/AuthModal';
import { AuthGatePage } from './components/AuthGatePage';
import { HomeLobby } from './components/HomeLobby';
import { MobileBottomNav } from './components/MobileBottomNav';
import { ProvablyFairModal } from './components/ProvablyFairModal';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'error' | 'success';
}

function isAdminLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.replace(/\/+$/, '');
  const hash = window.location.hash.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  return (
    path === '/admin' ||
    hash === '#/admin' ||
    hash === '#admin' ||
    params.get('admin') === '1' ||
    params.get('page') === 'admin'
  );
}

function getInitialView(): AppView {
  return isAdminLocation() ? 'admin' : 'home';
}

export default function App() {
  const [activeView, setActiveView] = useState<AppView>(getInitialView);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authToken, setTokenState] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [inspectRound, setInspectRound] = useState<RoundRecord | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const navigateTo = useCallback((view: AppView) => {
    setActiveView(view);
    if (typeof window !== 'undefined') {
      const targetPath = view === 'admin' ? '/admin' : '/';
      if (window.location.pathname !== targetPath || window.location.hash || window.location.search) {
        window.history.pushState(null, '', targetPath);
      }
    }
  }, []);

  useEffect(() => {
    const syncFromLocation = () => {
      setActiveView(isAdminLocation() ? 'admin' : 'home');
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        navigateTo(activeView === 'admin' ? 'home' : 'admin');
      }
    };
    window.addEventListener('popstate', syncFromLocation);
    window.addEventListener('hashchange', syncFromLocation);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('popstate', syncFromLocation);
      window.removeEventListener('hashchange', syncFromLocation);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activeView, navigateTo]);

  const pushToast = useCallback((text: string, tone: 'info' | 'error' | 'success' = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const handleBalanceUpdate = useCallback((newBalance: number) => {
    setUser((prev) => (prev ? { ...prev, balance: newBalance } : prev));
  }, []);

  const handleDepositUpdate = useCallback(
    (notif: { id: number; status: 'approved' | 'rejected'; amount: number; adminNote: string }) => {
      if (notif.status === 'approved') {
        pushToast(`Deposit #${notif.id} (${notif.amount} ETB) approved & credited!`, 'success');
      } else {
        pushToast(`Deposit #${notif.id} rejected: ${notif.adminNote}`, 'error');
      }
    },
    [pushToast]
  );

  const { gameState, setGameState } = useAviatorSocket(
    authToken,
    handleBalanceUpdate,
    handleDepositUpdate
  );

  const handleAuthenticated = (token: string, profile: UserProfile) => {
    setAuthToken(token);
    setTokenState(token);
    setUser(profile);
    if (profile.role === 'user') {
      navigateTo('home');
    }
  };

  const handleLogout = async () => {
    const wasAdmin = user?.role === 'admin';
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless
    }
    setAuthToken(null);
    setTokenState(null);
    setUser(null);
    if (wasAdmin || activeView === 'admin') {
      navigateTo('home');
    } else {
      setActiveView('home');
    }
    pushToast('Signed out securely.', 'info');
  };

  const getActiveBetForPanel = (panelIndex: 1 | 2): BetRecord | undefined => {
    if (!user || user.role !== 'user') return undefined;
    return gameState.bets.find((b) => b.user_id === user.id && b.panel_index === panelIndex);
  };

  const getQueuedBetForPanel = (panelIndex: 1 | 2): BetRecord | undefined => {
    if (!user || user.role !== 'user') return undefined;
    return gameState.queuedBets.find((b) => b.user_id === user.id && b.panel_index === panelIndex);
  };

  const handleBetPlaced = (bet: BetRecord, queued: boolean) => {
    setGameState((prev) => {
      if (queued) {
        return {
          ...prev,
          queuedBets: [...prev.queuedBets.filter((b) => b.panel_index !== bet.panel_index), bet],
        };
      }
      if (prev.bets.some((b) => b.id === bet.id)) return prev;
      return {
        ...prev,
        bets: [bet, ...prev.bets],
      };
    });
  };

  const handleBetCancelled = (panelIndex: 1 | 2) => {
    if (!user) return;
    setGameState((prev) => ({
      ...prev,
      bets: prev.bets.filter((b) => !(b.user_id === user.id && b.panel_index === panelIndex)),
      queuedBets: prev.queuedBets.filter((b) => b.panel_index !== panelIndex),
    }));
  };

  const handleBetCashedOut = (updatedBet: BetRecord) => {
    setGameState((prev) => ({
      ...prev,
      bets: prev.bets.map((b) => (b.id === updatedBet.id ? updatedBet : b)),
    }));
  };

  const showPlayerGate = !user && activeView !== 'admin';

  return (
    <div className="min-h-screen bg-[#F4F7FB] text-slate-900 flex flex-col">
      {!showPlayerGate && (
        <TopBar
          activeView={activeView}
          onNavigate={navigateTo}
          user={user}
          onOpenAuth={() => setAuthModalOpen(true)}
          onLogout={handleLogout}
        />
      )}

      <main className={`flex-1 ${!showPlayerGate ? 'pb-20 md:pb-6' : ''}`}>
        {showPlayerGate && (
          <AuthGatePage
            onAuthenticated={handleAuthenticated}
            onToast={pushToast}
          />
        )}

        {!showPlayerGate && activeView === 'home' && (
          <HomeLobby
            user={user}
            recentRounds={gameState.history}
            onLaunchGame={() => navigateTo('arena')}
            onOpenDeposit={() => navigateTo('deposit')}
          />
        )}

        {!showPlayerGate && activeView === 'arena' && (
          <div className="max-w-[1440px] mx-auto px-4 lg:px-6 py-4 space-y-4">
            {/* Top Spribe Multiplier Strip */}
            <RoundHistoryBar
              history={gameState.history}
              onSelectRound={(r) => setInspectRound(r)}
            />

            {/* Main Spribe 2-Column Arena: Left Live Bets + Right Flight Canvas & Dual Bet Panels */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-4 order-2 lg:order-1">
                <LiveBetsSidebar
                  roundNumber={gameState.roundNumber}
                  liveBets={gameState.bets}
                  user={user}
                />
              </div>

              <div className="lg:col-span-8 order-1 lg:order-2 space-y-4">
                <FlightCanvas
                  phase={gameState.phase}
                  roundNumber={gameState.roundNumber}
                  currentMultiplier={gameState.currentMultiplier}
                  waitingEndsAt={gameState.waitingEndsAt}
                  flightElapsedMs={gameState.flightElapsedMs}
                  serverSeedHash={gameState.serverSeedHash}
                  lastCrashMultiplier={gameState.lastCrashMultiplier}
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <BetControlPanel
                    panelIndex={1}
                    phase={gameState.phase}
                    roundNumber={gameState.roundNumber}
                    currentMultiplier={gameState.currentMultiplier}
                    activeBet={getActiveBetForPanel(1)}
                    queuedBet={getQueuedBetForPanel(1)}
                    user={user}
                    onRequireAuth={() => setAuthModalOpen(true)}
                    onBalanceChange={handleBalanceUpdate}
                    onBetPlaced={handleBetPlaced}
                    onBetCancelled={handleBetCancelled}
                    onBetCashedOut={handleBetCashedOut}
                    onToast={pushToast}
                  />

                  <BetControlPanel
                    panelIndex={2}
                    phase={gameState.phase}
                    roundNumber={gameState.roundNumber}
                    currentMultiplier={gameState.currentMultiplier}
                    activeBet={getActiveBetForPanel(2)}
                    queuedBet={getQueuedBetForPanel(2)}
                    user={user}
                    onRequireAuth={() => setAuthModalOpen(true)}
                    onBalanceChange={handleBalanceUpdate}
                    onBetPlaced={handleBetPlaced}
                    onBetCancelled={handleBetCancelled}
                    onBetCashedOut={handleBetCashedOut}
                    onToast={pushToast}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {!showPlayerGate && activeView === 'deposit' && (
          <DepositView
            user={user}
            onRequireAuth={() => setAuthModalOpen(true)}
            onToast={pushToast}
          />
        )}

        {activeView === 'admin' && (
          <AdminPanel
            user={user}
            onAdminAuthenticated={handleAuthenticated}
            onToast={pushToast}
          />
        )}
      </main>

      {!showPlayerGate && (
        <MobileBottomNav
          activeView={activeView}
          onNavigate={navigateTo}
          user={user}
        />
      )}

      {/* Modals */}
      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
        onToast={pushToast}
      />

      <ProvablyFairModal
        round={inspectRound}
        onClose={() => setInspectRound(null)}
      />

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed bottom-18 md:bottom-4 right-0 md:right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`pointer-events-auto rounded-xl px-4 py-3 text-xs font-medium shadow-lg border backdrop-blur ${
                t.tone === 'success'
                  ? 'bg-emerald-50/95 border-emerald-200 text-emerald-900'
                  : t.tone === 'error'
                  ? 'bg-rose-50/95 border-rose-200 text-rose-900'
                  : 'bg-white/95 border-slate-200 text-slate-900'
              }`}
            >
              {t.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
