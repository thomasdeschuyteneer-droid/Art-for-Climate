import { useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import { useAuction } from '../context/AuctionContext';
import {
  M_LEUVEN_ROOMS,
  formatEuro,
  formatLotNumber,
} from '../utils/format';
import { FavoriteButton } from './FavoriteButton';
import type { AppRoute } from './HeaderNav';

interface FloorplanViewProps {
  onNavigate: (next: AppRoute) => void;
}

export function FloorplanView({ onNavigate }: FloorplanViewProps) {
  const { artworks, auctionState } = useAuction();
  const [selectedRoom, setSelectedRoom] = useState<string>('Alle zalen');

  const isLiveActive = Boolean(
    auctionState?.isLiveSessionActive && !auctionState?.auctionClosed
  );

  const roomCounts = useMemo(() => {
    const counts: Record<string, number> = {
      'Antichambre Deel 1': 0,
      'Antichambre Deel 2': 0,
    };
    for (const lot of artworks) {
      if (lot.galleryRoom in counts) {
        counts[lot.galleryRoom] += 1;
      }
    }
    return counts;
  }, [artworks]);

  const visibleArtworks = useMemo(() => {
    if (selectedRoom === 'Alle zalen') return artworks;
    return artworks.filter((a) => a.galleryRoom === selectedRoom);
  }, [artworks, selectedRoom]);

  const antichambre1Lots = useMemo(
    () => artworks.filter((a) => a.galleryRoom === 'Antichambre Deel 1'),
    [artworks]
  );
  const antichambre2Lots = useMemo(
    () => artworks.filter((a) => a.galleryRoom === 'Antichambre Deel 2'),
    [artworks]
  );

  const renderZoneLots = (lots: typeof artworks) => (
    <div className="mt-3 flex flex-wrap gap-1.5">
      {lots.map((lot) => (
        <button
          key={lot.id}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onNavigate({ view: 'artwork', artworkId: lot.id });
          }}
          title={`${formatLotNumber(lot.lotNumber)} — ${lot.title ? `${lot.title} (${lot.artist})` : lot.artist}`}
          className="min-h-[34px] px-2.5 py-1 rounded-[8px] bg-white border border-[#E5E5E5] hover:border-[#19706D] hover:bg-[#F0F3E1] font-mono text-xs font-bold text-[#363E49] tabular-nums transition-colors cursor-pointer"
        >
          #{lot.lotNumber}
        </button>
      ))}
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 md:py-12 pb-24 md:pb-16 space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-[#E5E5E5] pb-6">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[#19706D]">
            M Leuven
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#19706D] mt-1">
            Grondplan
          </h1>
          <p className="text-sm text-[#5D6C7B] mt-2 max-w-2xl">
            Werken in Antichambre Deel 1 &amp; 2 · Live veiling in het Forum.
          </p>
        </div>

        <div className="text-xs text-[#5D6C7B] flex items-center gap-2 shrink-0">
          <MapPin className="w-4 h-4 text-[#19706D]" aria-hidden="true" />
          <span>Leopold Vanderkelenstraat 28, Leuven</span>
        </div>
      </div>

      {auctionState?.floorplanImageUrl && (
        <div className="border border-[#E5E5E5] rounded-2xl bg-white p-4 sm:p-6">
          <img
            src={auctionState.floorplanImageUrl}
            alt="Grondplan M Leuven voor Art for Climate"
            className="w-full max-h-[520px] object-contain bg-[#F7F7F7] rounded-xl border border-[#E5E5E5]"
          />
        </div>
      )}

      {/* Interactieve L-vormige plattegrond: Antichambre Deel 1 -> Antichambre Deel 2 -> Forum */}
      <div className="border border-[#E5E5E5] rounded-2xl bg-white p-5 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="font-display text-xl font-bold text-[#19706D]">
            Zalenplan
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {(['Alle zalen', ...M_LEUVEN_ROOMS] as const).map((room) => (
              <button
                key={room}
                type="button"
                onClick={() => setSelectedRoom(room)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-[10px] text-xs font-bold transition-colors cursor-pointer ${
                  selectedRoom === room
                    ? 'bg-[#19706D] text-white'
                    : 'bg-[#F7F7F7] border border-[#E5E5E5] text-[#363E49] hover:border-[#19706D]'
                }`}
              >
                {room}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-[#F7F7F7] border border-[#E5E5E5] rounded-2xl p-4 sm:p-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div
              onClick={() =>
                setSelectedRoom(
                  selectedRoom === 'Antichambre Deel 1' ? 'Alle zalen' : 'Antichambre Deel 1'
                )
              }
              className={`lg:col-span-5 rounded-xl border-2 p-5 transition-colors cursor-pointer ${
                selectedRoom === 'Antichambre Deel 1'
                  ? 'border-[#19706D] bg-[#DEE9EC]/60'
                  : 'border-[#3C7F90]/40 bg-white hover:border-[#19706D]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E5E5E5]">
                <h3 className="font-display text-lg font-bold text-[#19706D]">
                  Antichambre Deel 1
                </h3>
                <span className="font-mono text-xs font-bold text-[#5D6C7B] tabular-nums">
                  {roomCounts['Antichambre Deel 1']} werken
                </span>
              </div>
              {renderZoneLots(antichambre1Lots)}
            </div>

            <div className="hidden lg:flex lg:col-span-7 rounded-xl border border-dashed border-[#E5E5E5] bg-[#F7F7F7] items-center justify-center p-6 text-center">
              <p className="text-xs font-bold uppercase tracking-widest text-[#5D6C7B]">
                M Leuven · Tentoonstelling
              </p>
            </div>

            <div
              onClick={() =>
                setSelectedRoom(
                  selectedRoom === 'Antichambre Deel 2' ? 'Alle zalen' : 'Antichambre Deel 2'
                )
              }
              className={`lg:col-span-5 rounded-xl border-2 p-5 transition-colors cursor-pointer ${
                selectedRoom === 'Antichambre Deel 2'
                  ? 'border-[#19706D] bg-[#DEE9EC]/60'
                  : 'border-[#3C7F90]/40 bg-white hover:border-[#19706D]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E5E5E5]">
                <h3 className="font-display text-lg font-bold text-[#19706D]">
                  Antichambre Deel 2
                </h3>
                <span className="font-mono text-xs font-bold text-[#5D6C7B] tabular-nums">
                  {roomCounts['Antichambre Deel 2']} werken
                </span>
              </div>
              {renderZoneLots(antichambre2Lots)}
            </div>

            <div className="lg:col-span-7 rounded-xl border-2 border-[#1E5941]/40 bg-[#F0F3E1]/50 p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1E5941]/20">
                  <h3 className="font-display text-lg font-bold text-[#1E5941] inline-flex items-center gap-2">
                    {isLiveActive && (
                      <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
                      </span>
                    )}
                    <span>Forum · Live veiling</span>
                  </h3>
                  <span className="font-mono text-xs font-bold text-[#1E5941]">
                    16 dec · 16:00
                  </span>
                </div>
                <p className="text-sm text-[#363E49] mt-3 leading-relaxed">
                  Hier vindt uitsluitend de live veiling plaats. Alle kunstwerken zijn vooraf te bezichtigen in Antichambre Deel 1 en 2.
                </p>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'live' })}
                  className="min-h-[40px] px-4 py-2 rounded-[10px] bg-[#1E5941] hover:bg-[#19706D] text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  Ga naar Live veiling
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Gefilterde werkenlijst */}
      <div className="space-y-4">
        <h2 className="font-display text-2xl font-bold text-[#19706D]">
          {selectedRoom} ({visibleArtworks.length})
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {visibleArtworks.map((lot) => (
            <div
              key={lot.id}
              onClick={() => onNavigate({ view: 'artwork', artworkId: lot.id })}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onNavigate({ view: 'artwork', artworkId: lot.id });
                }
              }}
              className="text-left border border-[#E5E5E5] rounded-2xl p-5 bg-white hover:border-[#19706D] transition-colors cursor-pointer flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="font-mono text-xs text-[#19706D] font-bold tabular-nums">
                    {formatLotNumber(lot.lotNumber)} · {lot.galleryRoom}
                  </p>
                  <FavoriteButton artworkId={lot.id} lotNumber={lot.lotNumber} />
                </div>
                <h3 className="font-display text-lg font-bold text-[#363E49] mt-1">
                  {lot.title || lot.artist}
                </h3>
                {lot.title && (
                  <p className="text-sm text-[#5D6C7B] mt-0.5">{lot.artist}</p>
                )}
              </div>
              <div className="mt-4 pt-3 border-t border-[#E5E5E5] flex items-center justify-between text-xs">
                <span className="text-[#5D6C7B] uppercase tracking-wider">Startprijs</span>
                <span className="font-mono font-bold text-[#19706D] tabular-nums">
                  {formatEuro(lot.startingBid)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
