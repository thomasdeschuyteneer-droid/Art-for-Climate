import { useMemo, useState } from 'react';
import { ArrowRight, Award, Heart, MapPin, Trash2 } from 'lucide-react';
import { useAuction } from '../context/AuctionContext';
import {
  M_LEUVEN_ROOMS,
  formatEuro,
  formatLotNumber,
} from '../utils/format';
import { ArtworkImageFrame } from './ArtworkImageFrame';
import { FavoriteButton } from './FavoriteButton';
import type { AppRoute } from './HeaderNav';

interface FavoritesViewProps {
  onNavigate: (next: AppRoute) => void;
  onOpenBidderModal?: () => void;
}

export function FavoritesView({ onNavigate, onOpenBidderModal }: FavoritesViewProps) {
  const {
    artworks,
    favoriteIds,
    currentBidderName,
    clearFavorites,
  } = useAuction();
  const [roomFilter, setRoomFilter] = useState<string>('Alle zalen');

  const favoriteArtworks = useMemo(() => {
    const idSet = new Set(favoriteIds);
    return artworks.filter((lot) => idSet.has(lot.id));
  }, [artworks, favoriteIds]);

  const leadingArtworks = useMemo(() => {
    if (!currentBidderName) return [];
    const lower = currentBidderName.toLowerCase();
    return artworks.filter(
      (lot) => lot.currentBid > 0 && (lot.highestBidderNumber || '').toLowerCase() === lower
    );
  }, [artworks, currentBidderName]);

  const leadingTotal = useMemo(
    () => leadingArtworks.reduce((sum, lot) => sum + lot.currentBid, 0),
    [leadingArtworks]
  );

  const visibleFavorites = useMemo(() => {
    if (roomFilter === 'Alle zalen') return favoriteArtworks;
    return favoriteArtworks.filter((lot) => lot.galleryRoom === roomFilter);
  }, [favoriteArtworks, roomFilter]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 md:py-12 pb-24 md:pb-16 space-y-8">
      <section className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-[#E5E5E5]">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-[#19706D]">
              M Leuven · Art for Climate
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#19706D] mt-1">
              Mijn favorieten ({favoriteArtworks.length})
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate({ view: 'gallery' })}
              className="min-h-[42px] px-4 py-2 rounded-[12px] border border-[#E5E5E5] bg-white text-xs font-bold text-[#363E49] hover:border-[#19706D] inline-flex items-center gap-2 cursor-pointer"
            >
              <span>Alle kunstwerken</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            {favoriteArtworks.length > 0 && (
              <button
                type="button"
                onClick={clearFavorites}
                className="min-h-[42px] px-4 py-2 rounded-[12px] border border-[#E5E5E5] bg-white text-xs font-semibold text-[#5D6C7B] hover:border-[#923636] hover:text-[#923636] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Lijst wissen</span>
              </button>
            )}
          </div>
        </div>

        {/* Beknopt overzicht van eigen hoogste biedingen indien ingeschreven */}
        {currentBidderName ? (
          <div className="p-4 sm:p-5 rounded-2xl bg-[#F0F3E1]/80 border border-[#B4C232]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3">
              <div className="px-3.5 py-1.5 rounded-xl bg-[#1E5941] text-white text-sm font-bold shrink-0">
                {currentBidderName}
              </div>
              <div>
                <p className="text-xs font-bold text-[#1E5941] flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {leadingArtworks.length === 0
                      ? 'Je hebt nog geen hoogste bod in de stille veiling.'
                      : `Momenteel hoogste bod op ${leadingArtworks.length} ${
                          leadingArtworks.length === 1 ? 'kunstwerk' : 'kunstwerken'
                        } (${formatEuro(leadingTotal)})`}
                  </span>
                </p>
                {leadingArtworks.length > 0 && (
                  <p className="text-xs text-[#363E49] mt-0.5 font-mono">
                    {leadingArtworks.map((l) => formatLotNumber(l.lotNumber)).join(' · ')}
                  </p>
                )}
              </div>
            </div>
            {onOpenBidderModal && (
              <button
                type="button"
                onClick={onOpenBidderModal}
                className="min-h-[38px] px-4 py-1.5 rounded-[10px] bg-white border border-[#E5E5E5] hover:border-[#19706D] text-xs font-bold text-[#19706D] cursor-pointer self-start sm:self-auto"
              >
                Naam wijzigen
              </button>
            )}
          </div>
        ) : null}

        {favoriteArtworks.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter favorieten op zaal">
              {(['Alle zalen', ...M_LEUVEN_ROOMS] as const).map((room) => (
                <button
                  key={room}
                  type="button"
                  onClick={() => setRoomFilter(room)}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-[10px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    roomFilter === room
                      ? 'bg-[#3C7F90] text-white'
                      : 'bg-white border border-[#E5E5E5] text-[#5D6C7B] hover:text-[#363E49]'
                  }`}
                >
                  {room}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onNavigate({ view: 'floorplan' })}
              className="min-h-[38px] px-3.5 py-1.5 rounded-[10px] bg-[#F0F3E1] text-[#1E5941] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#DEE9EC] transition-colors cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Grondplan</span>
            </button>
          </div>
        )}

        {favoriteArtworks.length === 0 ? (
          <div className="py-14 px-6 text-center bg-white border border-[#E5E5E5] rounded-2xl max-w-2xl mx-auto">
            <div className="w-12 h-12 rounded-2xl bg-[#923636]/10 text-[#923636] flex items-center justify-center mx-auto mb-4">
              <Heart className="w-6 h-6" aria-hidden="true" />
            </div>
            <h2 className="font-display text-2xl font-bold text-[#363E49]">
              Nog geen favorieten
            </h2>
            <p className="text-sm text-[#5D6C7B] mt-2 leading-relaxed">
              Tik op het hartje bij een kunstwerk om je persoonlijke selectie te bewaren.
            </p>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'gallery' })}
              className="mt-6 min-h-[44px] px-6 py-2.5 rounded-[12px] bg-[#3C7F90] hover:bg-[#19706D] text-white text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <span>Bekijk collectie</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        ) : visibleFavorites.length === 0 ? (
          <div className="py-12 px-6 text-center bg-white border border-[#E5E5E5] rounded-2xl">
            <p className="font-display text-xl font-bold text-[#363E49]">
              Geen favorieten in {roomFilter}
            </p>
            <button
              type="button"
              onClick={() => setRoomFilter('Alle zalen')}
              className="mt-4 min-h-[42px] px-5 py-2 rounded-[12px] bg-[#3C7F90] text-white text-xs font-bold cursor-pointer"
            >
              Toon alle favorieten ({favoriteArtworks.length})
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
            {visibleFavorites.map((artwork) => {
              const hasBid = artwork.currentBid > 0;
              const isLeading =
                Boolean(currentBidderName) &&
                hasBid &&
                (artwork.highestBidderNumber || '').toLowerCase() === currentBidderName!.toLowerCase();

              return (
                <article
                  key={artwork.id}
                  className="flex flex-col border border-[#E5E5E5] rounded-2xl bg-white overflow-hidden transition-colors hover:border-[#19706D]"
                >
                  <button
                    type="button"
                    onClick={() => onNavigate({ view: 'artwork', artworkId: artwork.id })}
                    className="aspect-[4/3] w-full overflow-hidden border-b border-[#E5E5E5] cursor-pointer group text-left bg-[#F7F7F7]"
                  >
                    <ArtworkImageFrame
                      src={artwork.imageUrl}
                      alt={artwork.title ? `${artwork.title} door ${artwork.artist}` : artwork.artist}
                      className="w-full h-full"
                      imgClassName="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                    />
                  </button>

                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 text-[#5D6C7B] font-mono tabular-nums min-w-0">
                          <span className="font-bold text-[#19706D] shrink-0">
                            {formatLotNumber(artwork.lotNumber)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{artwork.galleryRoom}</span>
                        </div>
                        <FavoriteButton artworkId={artwork.id} lotNumber={artwork.lotNumber} />
                      </div>

                      <button
                        type="button"
                        onClick={() => onNavigate({ view: 'artwork', artworkId: artwork.id })}
                        className="mt-1.5 block text-left cursor-pointer group"
                      >
                        <h2 className="font-display text-xl font-bold text-[#363E49] group-hover:text-[#19706D] transition-colors leading-snug">
                          {artwork.title || artwork.artist}
                        </h2>
                      </button>
                      {artwork.title && (
                        <p className="text-sm font-semibold text-[#5D6C7B] mt-1">
                          {artwork.artist}
                        </p>
                      )}
                    </div>

                    <div className="mt-5 pt-4 border-t border-[#E5E5E5] flex items-center justify-between gap-4">
                      <div>
                        <p className="text-[11px] uppercase tracking-wider text-[#5D6C7B] flex items-center gap-1.5">
                          <span>{hasBid ? 'Huidig bod' : 'Startprijs'}</span>
                          {isLeading && (
                            <span className="font-bold text-[#1E5941]">· Jouw bod</span>
                          )}
                        </p>
                        <p className="font-mono text-lg font-bold text-[#19706D] tabular-nums">
                          {formatEuro(hasBid ? artwork.currentBid : artwork.startingBid)}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => onNavigate({ view: 'artwork', artworkId: artwork.id })}
                        className="min-h-[40px] px-4 py-2 rounded-[12px] text-xs font-bold tracking-wide bg-[#3C7F90] hover:bg-[#19706D] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Bekijk &amp; bied
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
