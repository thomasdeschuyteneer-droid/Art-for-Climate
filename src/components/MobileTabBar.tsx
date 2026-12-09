import { Gavel, Heart, Home, LayoutGrid, Shield } from 'lucide-react';
import type { AppRoute } from './HeaderNav';

interface MobileTabBarProps {
  route: AppRoute;
  onNavigate: (next: AppRoute) => void;
  isAdmin: boolean;
  favoritesCount: number;
  myBidsCount: number;
}

export function MobileTabBar({
  route,
  onNavigate,
  isAdmin,
  favoritesCount,
  myBidsCount,
}: MobileTabBarProps) {
  const publicTabs: Array<{
    label: string;
    view: AppRoute['view'];
    target: AppRoute;
    Icon: typeof LayoutGrid;
  }> = [
    { label: 'Start', view: 'home', target: { view: 'home' }, Icon: Home },
    { label: 'Werken', view: 'gallery', target: { view: 'gallery' }, Icon: LayoutGrid },
    { label: 'Favorieten', view: 'favorites', target: { view: 'favorites' }, Icon: Heart },
    { label: 'Biedingen', view: 'mybids', target: { view: 'mybids' }, Icon: Gavel },
  ];

  const tabs = isAdmin
    ? [
        ...publicTabs,
        { label: 'Beheer', view: 'admin' as const, target: { view: 'admin' as const }, Icon: Shield },
      ]
    : publicTabs;

  return (
    <nav
      aria-label="Mobiele navigatie"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E5E5E5] pb-[env(safe-area-inset-bottom)] no-print"
    >
      <div className={`grid items-center h-14 ${isAdmin ? 'grid-cols-5' : 'grid-cols-4'}`}>
        {tabs.map(({ label, view, target, Icon }) => {
          const isActive =
            route.view === view || (view === 'gallery' && route.view === 'artwork');
          const showFavCount = view === 'favorites' && favoritesCount > 0;
          const showBidsCount = view === 'mybids' && myBidsCount > 0;
          return (
            <button
              key={view}
              type="button"
              onClick={() => onNavigate(target)}
              className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                isActive ? 'text-[#19706D]' : 'text-[#5D6C7B] hover:text-[#363E49]'
              }`}
            >
              <div className="relative">
                <Icon
                  className={`w-4 h-4 ${
                    view === 'favorites' && favoritesCount > 0
                      ? 'fill-[#923636] text-[#923636]'
                      : ''
                  }`}
                  strokeWidth={isActive ? 2.25 : 1.75}
                  aria-hidden="true"
                />
                {showFavCount && (
                  <span className="absolute -top-1.5 -right-2.5 px-1 min-w-[14px] h-[14px] rounded-full bg-[#923636] text-white font-mono text-[9px] font-bold leading-[14px] text-center tabular-nums">
                    {favoritesCount}
                  </span>
                )}
                {showBidsCount && (
                  <span className="absolute -top-1.5 -right-2.5 px-1 min-w-[14px] h-[14px] rounded-full bg-[#19706D] text-white font-mono text-[9px] font-bold leading-[14px] text-center tabular-nums">
                    {myBidsCount}
                  </span>
                )}
              </div>
              <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap shrink-0">
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
