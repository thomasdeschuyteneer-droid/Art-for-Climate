import { useEffect, useMemo, useState } from 'react';
import { Lock } from 'lucide-react';
import { AuctionProvider, useAuction } from './context/AuctionContext';
import { HeaderNav, type AppRoute } from './components/HeaderNav';
import { MobileTabBar } from './components/MobileTabBar';
import { HomePage } from './components/HomePage';
import { MyBidsView } from './components/MyBidsView';
import { FavoritesView } from './components/FavoritesView';
import { ArtworkDetail } from './components/ArtworkDetail';
import { AdminPanel } from './components/AdminPanel';
import { AdminAuthGate, AdminLoginModal } from './components/AdminAuthGate';
import { BidderModal } from './components/BidderModal';
import { PrivacyModal } from './components/PrivacyModal';
import { isUserHighestBidder } from './utils/format';

function parseRouteFromLocation(): AppRoute {
  if (typeof window === 'undefined') return { view: 'home' };
  const pathname = window.location.pathname;
  const search = new URLSearchParams(window.location.search);
  const queryLot = search.get('lot');
  if (queryLot) {
    return { view: 'artwork', artworkId: queryLot };
  }
  if (pathname.startsWith('/artwork/')) {
    const id = decodeURIComponent(pathname.replace('/artwork/', '').split('/')[0]);
    if (id) return { view: 'artwork', artworkId: id };
  }
  if (pathname === '/kunstwerken' || pathname === '/gallery' || pathname === '/live') {
    return { view: 'home', scrollToCatalog: true };
  }
  if (pathname === '/mijn-biedingen' || pathname === '/my-bids' || pathname === '/bids') {
    return { view: 'mybids' };
  }
  if (pathname === '/favorieten' || pathname === '/favorites') return { view: 'favorites' };
  if (
    pathname === '/admin' ||
    pathname === '/beheer' ||
    pathname === '/auctioneer' ||
    pathname === '/veilingmeester'
  ) {
    return { view: 'admin' };
  }
  return { view: 'home' };
}

function routeToPath(route: AppRoute): string {
  switch (route.view) {
    case 'home':
      return '/';
    case 'mybids':
      return '/mijn-biedingen';
    case 'favorites':
      return '/favorieten';
    case 'artwork':
      return `/artwork/${encodeURIComponent(route.artworkId)}`;
    case 'admin':
      return '/beheer';
  }
}

function AuctionShell() {
  const {
    isAdmin,
    logoutAdmin,
    favoriteIds,
    artworks,
    myBids,
    currentBidderName,
  } = useAuction();
  const activeFavoritesCount = artworks.filter((a) => favoriteIds.includes(a.id)).length;
  const myBidsCount = useMemo(() => {
    if (!currentBidderName) return 0;
    const ids = new Set<string>(myBids.map((b) => b.artworkId));
    for (const a of artworks) {
      if (isUserHighestBidder(a, currentBidderName, myBids)) {
        ids.add(a.id);
      }
    }
    return ids.size;
  }, [artworks, currentBidderName, myBids]);

  const [route, setRoute] = useState<AppRoute>(() => parseRouteFromLocation());
  const [adminLoginOpen, setAdminLoginOpen] = useState(false);
  const [bidderModalOpen, setBidderModalOpen] = useState(false);
  const [privacyModalOpen, setPrivacyModalOpen] = useState(false);

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseRouteFromLocation());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = (next: AppRoute) => {
    const targetPath = routeToPath(next);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setRoute(next);
    if (next.view === 'home' && next.scrollToCatalog) {
      window.setTimeout(() => {
        const el = document.getElementById('kunstwerken-catalogus');
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleBackToCatalog = () => {
    navigate({ view: 'home', scrollToCatalog: true });
  };

  const handleLogoutAdmin = () => {
    void logoutAdmin().then(() => {
      if (route.view === 'admin') {
        navigate({ view: 'home' });
      }
    });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F7F7] text-[#363E49]">
      <HeaderNav
        route={route}
        onNavigate={navigate}
        isAdmin={isAdmin}
        onLogoutAdmin={handleLogoutAdmin}
        favoritesCount={activeFavoritesCount}
        myBidsCount={myBidsCount}
        currentBidderName={currentBidderName}
        onOpenBidderModal={() => setBidderModalOpen(true)}
      />

      <main className="flex-1">
        {route.view === 'home' && (
          <HomePage
            onNavigate={navigate}
            onOpenBidderModal={() => setBidderModalOpen(true)}
          />
        )}
        {route.view === 'mybids' && (
          <MyBidsView
            onNavigate={navigate}
            onOpenBidderModal={() => setBidderModalOpen(true)}
          />
        )}
        {route.view === 'favorites' && (
          <FavoritesView
            onNavigate={navigate}
            onOpenBidderModal={() => setBidderModalOpen(true)}
          />
        )}
        {route.view === 'artwork' && (
          <ArtworkDetail
            artworkId={route.artworkId}
            onNavigate={navigate}
            onBackToCatalog={handleBackToCatalog}
            onOpenBidderModal={() => setBidderModalOpen(true)}
          />
        )}
        {route.view === 'admin' &&
          (isAdmin ? (
            <AdminPanel />
          ) : (
            <AdminAuthGate
              targetLabel="Beheer & Bieddesk"
              onBack={() => navigate({ view: 'home' })}
            />
          ))}
      </main>

      <footer className="border-t border-[#E5E5E5] bg-white pt-10 pb-28 lg:pb-10 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 text-xs text-[#5D6C7B]">
          <div className="flex items-start sm:items-center gap-4">
            <img
              src="/leuven2030-logo.svg"
              alt="Leuven 2030"
              className="h-9 w-auto shrink-0"
            />
            <div>
              <p className="font-display text-base font-bold text-[#19706D]">
                Art for Climate · Leuven 2030
              </p>
              <p className="mt-0.5 font-semibold text-[#363E49]">
                Meer kunst, meer toekomst · Veiling
              </p>
              <p className="mt-0.5">
                M Leuven, Leopold Vanderkelenstraat 28, 3000 Leuven · Ten voordele van het Leuvens Klimaatfonds
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 sm:gap-5 font-semibold text-[#363E49]">
            <button
              type="button"
              onClick={() => navigate({ view: 'home' })}
              className="min-h-[36px] hover:text-[#19706D] cursor-pointer"
            >
              Startpagina
            </button>
            <button
              type="button"
              onClick={() => navigate({ view: 'favorites' })}
              className="min-h-[36px] hover:text-[#19706D] cursor-pointer"
            >
              Favorieten{activeFavoritesCount > 0 ? ` (${activeFavoritesCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => navigate({ view: 'mybids' })}
              className="min-h-[36px] hover:text-[#19706D] cursor-pointer"
            >
              Mijn biedingen{myBidsCount > 0 ? ` (${myBidsCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setPrivacyModalOpen(true)}
              className="min-h-[36px] text-[#5D6C7B] hover:text-[#19706D] cursor-pointer"
            >
              Privacyverklaring (GDPR)
            </button>
            {isAdmin ? (
              <>
                <button
                  type="button"
                  onClick={() => navigate({ view: 'admin' })}
                  className="min-h-[36px] hover:text-[#19706D] cursor-pointer"
                >
                  Beheer &amp; Bieddesk
                </button>
                <button
                  type="button"
                  onClick={handleLogoutAdmin}
                  className="min-h-[36px] text-[#5D6C7B] hover:text-[#923636] cursor-pointer"
                >
                  Afmelden
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setAdminLoginOpen(true)}
                className="min-h-[36px] inline-flex items-center gap-1.5 text-[#5D6C7B] hover:text-[#19706D] font-semibold cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Beheerder inloggen</span>
              </button>
            )}
          </div>
        </div>
      </footer>

      <MobileTabBar
        route={route}
        onNavigate={navigate}
        isAdmin={isAdmin}
        favoritesCount={activeFavoritesCount}
        myBidsCount={myBidsCount}
      />
      <BidderModal
        open={bidderModalOpen}
        onClose={() => setBidderModalOpen(false)}
        onNavigateFavorites={() => {
          setBidderModalOpen(false);
          navigate({ view: 'favorites' });
        }}
        onNavigateMyBids={() => {
          setBidderModalOpen(false);
          navigate({ view: 'mybids' });
        }}
        onOpenPrivacy={() => {
          setPrivacyModalOpen(true);
        }}
      />
      <PrivacyModal
        open={privacyModalOpen}
        onClose={() => setPrivacyModalOpen(false)}
      />
      <AdminLoginModal
        open={adminLoginOpen}
        onClose={() => setAdminLoginOpen(false)}
        onAuthenticated={() => navigate({ view: 'admin' })}
      />
    </div>
  );
}

export default function App() {
  return (
    <AuctionProvider>
      <AuctionShell />
    </AuctionProvider>
  );
}
