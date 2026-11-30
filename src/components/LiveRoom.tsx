import { useMemo } from 'react';
import { ArrowRight } from 'lucide-react';
import { useAuction } from '../context/AuctionContext';
import {
  formatEuro,
  formatLotNumber,
} from '../utils/format';
import { ArtworkImageFrame } from './ArtworkImageFrame';
import { CountdownClock } from './CountdownClock';
import { FavoriteButton } from './FavoriteButton';
import type { AppRoute } from './HeaderNav';

interface LiveRoomProps {
  onNavigate: (next: AppRoute) => void;
}

export function LiveRoom({ onNavigate }: LiveRoomProps) {
  const { artworks, auctionState } = useAuction();

  const isLiveActive = Boolean(
    auctionState?.isLiveSessionActive && !auctionState?.auctionClosed
  );

  const activeLot = useMemo(() => {
    return (
      artworks.find((a) => a.id === auctionState?.activeLotId) ??
      artworks[0] ??
      null
    );
  }, [artworks, auctionState]);

  if (!activeLot) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center">
        <p className="font-display text-3xl font-bold text-[#19706D]">
          Live veilingzaal
        </p>
        <p className="text-sm text-[#5D6C7B] mt-2">
          Er zijn momenteel geen loten in de catalogus geladen.
        </p>
      </div>
    );
  }

  return (
    <div className="pb-24 md:pb-16">
      {/* Live statusstrook M Leuven */}
      <section className="bg-white border-b border-[#E5E5E5]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2.5 text-xs font-bold uppercase tracking-widest text-[#19706D]">
            {isLiveActive && (
              <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
              </span>
            )}
            <span>
              {auctionState?.auctionClosed
                ? 'M Leuven · Forum · Veiling afgesloten'
                : 'M Leuven · Forum · Live veiling'}
            </span>
          </div>
          {auctionState?.announcement && (
            <p className="text-xs sm:text-sm text-[#363E49] max-w-2xl">
              {auctionState.announcement}
            </p>
          )}
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Actueel kunstwerk op de veilingvloer */}
          <div className="lg:col-span-7 border border-[#E5E5E5] rounded-2xl bg-white overflow-hidden">
            <div className="p-5 sm:p-6 border-b border-[#E5E5E5] flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="font-mono text-xs uppercase tracking-widest text-[#19706D] font-bold">
                  {formatLotNumber(activeLot.lotNumber)} · {activeLot.galleryRoom}
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#363E49] mt-1">
                  {activeLot.title || activeLot.artist}
                </h1>
                {activeLot.title && (
                  <p className="text-sm text-[#5D6C7B] mt-0.5">{activeLot.artist}</p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <FavoriteButton artworkId={activeLot.id} lotNumber={activeLot.lotNumber} />
                <button
                  type="button"
                  onClick={() =>
                    onNavigate({ view: 'artwork', artworkId: activeLot.id })
                  }
                  className="min-h-[40px] px-4 py-2 rounded-[10px] border border-[#E5E5E5] text-xs font-bold text-[#363E49] hover:border-[#19706D] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Bekijk</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <ArtworkImageFrame
              src={activeLot.imageUrl}
              alt={activeLot.title || activeLot.artist}
              className="aspect-[16/11] w-full border-b border-[#E5E5E5]"
              imgClassName="w-full h-full object-contain p-4 sm:p-6"
            />

            <div className="p-5 sm:p-6 bg-[#DEE9EC]/50 grid grid-cols-1 sm:grid-cols-3 gap-6 items-center">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-[#5D6C7B]">
                  Startprijs
                </p>
                <p className="font-mono text-3xl font-bold text-[#19706D] tabular-nums mt-1">
                  {formatEuro(activeLot.startingBid)}
                </p>
              </div>

              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-[#5D6C7B]">
                  Tentoonstelling
                </p>
                <p className="text-base font-bold text-[#1E5941] mt-1">
                  {activeLot.galleryRoom}
                </p>
              </div>

              <div className="sm:text-right">
                <p className="text-xs font-bold uppercase tracking-widest text-[#5D6C7B] mb-1">
                  Tijd
                </p>
                <div className="sm:flex sm:justify-end">
                  <CountdownClock auctionState={auctionState} compact />
                </div>
              </div>
            </div>
          </div>

          {/* Catalogusvolgorde in het Forum */}
          <div className="lg:col-span-5 border border-[#E5E5E5] rounded-2xl bg-white p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E5E5E5]">
              <h2 className="font-display text-xl font-bold text-[#19706D]">
                Catalogus ({artworks.length})
              </h2>
              <span className="text-xs text-[#5D6C7B]">Enkel live in het Forum</span>
            </div>
            <div className="divide-y divide-[#E5E5E5] max-h-[520px] overflow-y-auto mt-1">
              {artworks.map((lot) => {
                const isSpotlit = lot.id === activeLot.id;
                return (
                  <div
                    key={lot.id}
                    onClick={() =>
                      onNavigate({ view: 'artwork', artworkId: lot.id })
                    }
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onNavigate({ view: 'artwork', artworkId: lot.id });
                      }
                    }}
                    className={`w-full py-3 px-2.5 text-left rounded-xl flex items-center justify-between gap-3 hover:bg-[#F7F7F7] transition-colors cursor-pointer ${
                      isSpotlit ? 'bg-[#F0F3E1]' : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-[11px] text-[#5D6C7B] tabular-nums">
                        {formatLotNumber(lot.lotNumber)} · {lot.galleryRoom}
                      </p>
                      <p className="text-sm font-bold text-[#363E49] truncate">
                        {lot.title || lot.artist}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <p className="font-mono text-sm font-bold text-[#19706D] tabular-nums">
                        {formatEuro(lot.startingBid)}
                      </p>
                      <FavoriteButton artworkId={lot.id} lotNumber={lot.lotNumber} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
