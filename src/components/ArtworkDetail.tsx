import { useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  X,
} from 'lucide-react';
import { useAuction } from '../context/AuctionContext';
import {
  formatEuro,
  formatLotNumber,
} from '../utils/format';
import { ArtworkImageFrame } from './ArtworkImageFrame';
import { CountdownClock } from './CountdownClock';
import { FavoriteButton } from './FavoriteButton';
import type { AppRoute } from './HeaderNav';

interface ArtworkDetailProps {
  artworkId: string;
  onNavigate: (next: AppRoute) => void;
}

export function ArtworkDetail({
  artworkId,
  onNavigate,
}: ArtworkDetailProps) {
  const {
    artworks,
    auctionState,
    loading,
  } = useAuction();
  const [zoomed, setZoomed] = useState(false);

  const normalizedLookup = artworkId.trim().toLowerCase();
  const artworkIndex = artworks.findIndex(
    (a) =>
      a.id.toLowerCase() === normalizedLookup ||
      String(a.lotNumber) === normalizedLookup ||
      `lot-${a.lotNumber}` === normalizedLookup
  );
  const artwork = artworkIndex >= 0 ? artworks[artworkIndex] : null;
  const prevLot = artworkIndex > 0 ? artworks[artworkIndex - 1] : null;
  const nextLot =
    artworkIndex >= 0 && artworkIndex < artworks.length - 1
      ? artworks[artworkIndex + 1]
      : null;

  if (!artwork && loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center">
        <p className="font-display text-2xl font-bold text-[#19706D]">
          Kunstwerk wordt geladen...
        </p>
      </div>
    );
  }

  if (!artwork) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center">
        <p className="font-display text-3xl font-bold text-[#363E49]">
          Kunstwerk niet gevonden
        </p>
        <p className="text-sm text-[#5D6C7B] mt-2">
          Dit werk maakt geen deel uit van de actuele catalogus.
        </p>
        <button
          type="button"
          onClick={() => onNavigate({ view: 'gallery' })}
          className="mt-6 min-h-[44px] px-6 py-2.5 rounded-[12px] bg-[#3C7F90] text-white text-sm font-bold cursor-pointer"
        >
          Terug naar kunstwerken
        </button>
      </div>
    );
  }

  const isSpotlightLot =
    auctionState?.activeLotId === artwork.id &&
    Boolean(auctionState?.isLiveSessionActive && !auctionState?.auctionClosed);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-10 pb-24 md:pb-16">
      {/* Navigatiebalk bovenaan */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#E5E5E5]">
        <button
          type="button"
          onClick={() => onNavigate({ view: 'gallery' })}
          className="min-h-[44px] inline-flex items-center gap-2 text-sm font-bold text-[#19706D] hover:text-[#363E49] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Terug naar kunstwerken</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!prevLot}
            onClick={() =>
              prevLot && onNavigate({ view: 'artwork', artworkId: prevLot.id })
            }
            className="min-h-[40px] px-3.5 py-1.5 rounded-[10px] border border-[#E5E5E5] bg-white text-xs font-semibold text-[#363E49] hover:border-[#19706D] disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            <span>Vorig werk</span>
          </button>
          <button
            type="button"
            disabled={!nextLot}
            onClick={() =>
              nextLot && onNavigate({ view: 'artwork', artworkId: nextLot.id })
            }
            className="min-h-[40px] px-3.5 py-1.5 rounded-[10px] border border-[#E5E5E5] bg-white text-xs font-semibold text-[#363E49] hover:border-[#19706D] disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Volgend werk</span>
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Hoofdindeling in 2 kolommen (enkel de essentie) */}
      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Linkerkolom: Afbeelding */}
        <div className="lg:col-span-6 space-y-3">
          <div className="relative border border-[#E5E5E5] rounded-2xl bg-white overflow-hidden">
            <ArtworkImageFrame
              src={artwork.imageUrl}
              alt={artwork.title ? `${artwork.title} door ${artwork.artist}` : artwork.artist}
              className="aspect-[4/5] sm:aspect-square w-full"
              imgClassName="w-full h-full object-contain p-4 sm:p-6"
            />
            <button
              type="button"
              onClick={() => setZoomed(true)}
              aria-label="Vergroot kunstwerk"
              className="absolute bottom-4 right-4 min-h-[40px] px-3.5 py-1.5 rounded-[10px] bg-white border border-[#E5E5E5] text-xs font-bold text-[#363E49] hover:border-[#19706D] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Vergroten</span>
            </button>
          </div>
          {artwork.credit && (
            <p className="text-xs text-[#5D6C7B]">{artwork.credit}</p>
          )}
        </div>

        {/* Rechterkolom: Kunstwerkgegevens & Startprijs */}
        <div className="lg:col-span-6 space-y-6">
          <div>
            <div className="flex items-center justify-between gap-3">
              <p className="font-mono text-xs uppercase tracking-widest text-[#5D6C7B] tabular-nums">
                <span className="font-bold text-[#19706D]">
                  {formatLotNumber(artwork.lotNumber)}
                </span>
                <span className="mx-2" aria-hidden="true">·</span>
                <span>{artwork.galleryRoom}</span>
              </p>

              <FavoriteButton
                artworkId={artwork.id}
                lotNumber={artwork.lotNumber}
                variant="icon"
                className="min-h-[42px] min-w-[42px] border border-[#E5E5E5] bg-white"
              />
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#19706D] mt-2 leading-tight">
              {artwork.title || artwork.artist}
            </h1>
            {artwork.title && (
              <p className="text-lg font-bold text-[#363E49] mt-1.5">
                {artwork.artist}
              </p>
            )}

            {artwork.description && (
              <p className="text-sm sm:text-base text-[#363E49] leading-relaxed mt-4">
                {artwork.description}
              </p>
            )}
          </div>

          {/* Technische fiche */}
          <dl className="bg-white border border-[#E5E5E5] rounded-2xl divide-y divide-[#E5E5E5] text-sm px-5">
            <div className="py-3.5 grid grid-cols-3 gap-4">
              <dt className="text-[#5D6C7B] font-semibold">Techniek</dt>
              <dd className="col-span-2 text-[#363E49]">{artwork.medium}</dd>
            </div>
            <div className="py-3.5 grid grid-cols-3 gap-4">
              <dt className="text-[#5D6C7B] font-semibold">Afmetingen</dt>
              <dd className="col-span-2 font-mono text-xs text-[#363E49] tabular-nums self-center">
                {artwork.dimensions}
              </dd>
            </div>
            <div className="py-3.5 grid grid-cols-3 gap-4">
              <dt className="text-[#5D6C7B] font-semibold">Zaal</dt>
              <dd className="col-span-2 text-[#363E49]">
                M Leuven · {artwork.galleryRoom}
              </dd>
            </div>
          </dl>

          {/* Startprijs */}
          <div className="bg-[#DEE9EC]/60 border border-[#DEE9EC] rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-[#5D6C7B]">
                  Startprijs
                </p>
                <p className="font-mono text-3xl sm:text-4xl font-bold text-[#19706D] tabular-nums mt-1">
                  {formatEuro(artwork.startingBid)}
                </p>
              </div>
              <p className="text-xs text-[#5D6C7B]">
                Live zaalveiling · Forum M Leuven
              </p>
            </div>

            {isSpotlightLot && (
              <div className="pt-4 border-t border-[#3C7F90]/20 flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#19706D]">
                  <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
                  </span>
                  <span>Nu in het Forum</span>
                </span>
                <CountdownClock auctionState={auctionState} compact />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Vergroot beeldvenster */}
      {zoomed && (
        <div
          className="fixed inset-0 z-50 bg-[#363E49]/90 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Vergroot kunstwerk"
        >
          <button
            type="button"
            onClick={() => setZoomed(false)}
            aria-label="Sluit vergroting"
            className="absolute top-4 right-4 min-h-[44px] min-w-[44px] rounded-[12px] bg-white text-[#363E49] flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={artwork.imageUrl}
            alt={artwork.title || artwork.artist}
            referrerPolicy="no-referrer"
            className="max-h-[90vh] max-w-[92vw] object-contain"
          />
        </div>
      )}
    </div>
  );
}
