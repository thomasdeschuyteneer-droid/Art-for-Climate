import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Gavel, Maximize2, Minimize2 } from 'lucide-react';
import { useAuction } from '../context/AuctionContext';
import type { HammerStage } from '../types/auction';
import { formatEuro, formatLotNumber } from '../utils/format';
import { ArtworkImageFrame } from './ArtworkImageFrame';
import { CountdownClock } from './CountdownClock';
import { FavoriteButton } from './FavoriteButton';
import type { AppRoute } from './HeaderNav';

interface LiveRoomProps {
  onNavigate: (next: AppRoute) => void;
}

function getLiveStagePresentation(
  stage: HammerStage | undefined,
  currentBid: number,
  auctionClosed: boolean | undefined
): {
  label: string;
  containerClass: string;
  textClass: string;
} {
  if (auctionClosed) {
    return {
      label: 'Veiling afgesloten',
      containerClass: 'bg-[#923636]/10 border-[#923636]/30',
      textClass: 'text-[#923636]',
    };
  }

  switch (stage) {
    case 'going_once':
      return {
        label: 'Eénmaal!',
        containerClass: 'bg-amber-50 border-amber-300',
        textClass: 'text-amber-900',
      };
    case 'going_twice':
      return {
        label: 'Andermaal!',
        containerClass: 'bg-[#923636]/10 border-[#923636]/40',
        textClass: 'text-[#923636]',
      };
    case 'hammer_down':
      return {
        label: currentBid > 0 ? 'Toegewezen!' : 'Lot afgesloten',
        containerClass: 'bg-[#F0F3E1] border-[#1E5941]/40',
        textClass: 'text-[#1E5941]',
      };
    case 'open':
    default:
      return {
        label: 'Biedingen open',
        containerClass: 'bg-[#DEE9EC]/60 border-[#19706D]/25',
        textClass: 'text-[#19706D]',
      };
  }
}

export function LiveRoom({ onNavigate }: LiveRoomProps) {
  const { artworks, auctionState } = useAuction();
  const [projectionMode, setProjectionMode] = useState(false);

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

  const activeIndex = useMemo(() => {
    if (!activeLot) return -1;
    return artworks.findIndex((a) => a.id === activeLot.id);
  }, [artworks, activeLot]);

  const nextLot =
    activeIndex >= 0 && activeIndex < artworks.length - 1
      ? artworks[activeIndex + 1]
      : null;

  useEffect(() => {
    if (!projectionMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProjectionMode(false);
        if (document.fullscreenElement) {
          void document.exitFullscreen?.().catch(() => {});
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [projectionMode]);

  const toggleProjectionMode = async () => {
    if (!projectionMode) {
      setProjectionMode(true);
      try {
        await document.documentElement.requestFullscreen?.();
      } catch {
        // Iframe of browser zonder Fullscreen API ondersteuning: overlay blijft actief
      }
    } else {
      setProjectionMode(false);
      if (document.fullscreenElement) {
        try {
          await document.exitFullscreen?.();
        } catch {
          // Negeer
        }
      }
    }
  };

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

  const stagePresentation = getLiveStagePresentation(
    auctionState?.hammerStage,
    activeLot.currentBid,
    auctionState?.auctionClosed
  );
  const hasCurrentBid = activeLot.currentBid > 0;
  const specLine = [activeLot.medium, activeLot.dimensions, activeLot.year]
    .filter((v) => Boolean(v && v.trim() && v !== 'Zie catalogus'))
    .join(' · ');

  if (projectionMode) {
    return (
      <div className="fixed inset-0 z-50 bg-[#F7F7F7] flex flex-col overflow-y-auto">
        {/* Projectie-hoofding */}
        <header className="bg-white border-b border-[#E5E5E5] px-6 lg:px-10 py-3.5 flex flex-wrap items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            {isLiveActive && (
              <span className="relative flex h-3 w-3 shrink-0" aria-hidden="true">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500" />
              </span>
            )}
            <span className="text-xs sm:text-sm font-bold uppercase tracking-widest text-[#19706D]">
              Leuven 2030 · Art for Climate · M Leuven
            </span>
          </div>

          {auctionState?.announcement && (
            <p className="text-sm sm:text-base font-medium text-[#363E49] truncate max-w-2xl">
              {auctionState.announcement}
            </p>
          )}

          <button
            type="button"
            onClick={() => void toggleProjectionMode()}
            className="min-h-[40px] px-4 py-2 rounded-[10px] border border-[#E5E5E5] bg-white hover:border-[#19706D] text-xs font-bold text-[#363E49] inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Minimize2 className="w-4 h-4" aria-hidden="true" />
            <span>Projectie sluiten (Esc)</span>
          </button>
        </header>

        {/* Hoofdpodium voor klanten & zaalscherm */}
        <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 lg:px-10 py-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Linkerzijde: groot en scherp kunstwerkbeeld */}
          <div className="lg:col-span-7 bg-white border border-[#E5E5E5] rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="flex-1 min-h-[320px] sm:min-h-[460px] flex items-center justify-center bg-[#FBF9F5] rounded-xl border border-[#E5E5E5]/80 overflow-hidden">
              <ArtworkImageFrame
                src={activeLot.imageUrl}
                alt={activeLot.title || activeLot.artist}
                className="w-full h-full max-h-[64vh]"
                imgClassName="w-full h-full object-contain p-4 sm:p-6"
              />
            </div>

            {specLine && (
              <p className="text-xs sm:text-sm text-[#5D6C7B] text-center">
                {specLine}
              </p>
            )}
          </div>

          {/* Rechterzijde: maximale leesbaarheid voor lot, bod, hamerfase & klok */}
          <div className="lg:col-span-5 bg-white border border-[#E5E5E5] rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div>
              <div className="flex items-center justify-between gap-3">
                <p className="font-mono text-sm sm:text-base uppercase tracking-widest text-[#19706D] font-bold tabular-nums">
                  {formatLotNumber(activeLot.lotNumber)} · {activeLot.galleryRoom}
                </p>
                <span className="font-mono text-xs text-[#5D6C7B] tabular-nums">
                  {activeIndex + 1} / {artworks.length}
                </span>
              </div>

              <h1 className="font-display text-3xl sm:text-4xl xl:text-5xl font-bold text-[#363E49] mt-3 leading-tight text-balance">
                {activeLot.title || activeLot.artist}
              </h1>
              {activeLot.title && (
                <p className="text-lg sm:text-xl text-[#5D6C7B] mt-2 font-medium">
                  {activeLot.artist}
                </p>
              )}
            </div>

            {/* Prijsblok */}
            <div className="p-6 rounded-2xl bg-[#DEE9EC]/60 border border-[#DEE9EC] space-y-2">
              <p className="text-xs sm:text-sm font-bold uppercase tracking-widest text-[#5D6C7B]">
                {hasCurrentBid ? 'Actueel zaalbod' : 'Startprijs'}
              </p>
              <p className="font-mono text-4xl sm:text-5xl xl:text-6xl font-bold text-[#19706D] tabular-nums">
                {formatEuro(
                  hasCurrentBid ? activeLot.currentBid : activeLot.startingBid
                )}
              </p>
              <p className="text-xs sm:text-sm text-[#5D6C7B] tabular-nums">
                {hasCurrentBid
                  ? `Startprijs: ${formatEuro(activeLot.startingBid)}`
                  : 'Nog geen bod in de zaal uitgebracht'}
              </p>
            </div>

            {/* Hamerfase & aftelklok */}
            <div className="space-y-4">
              <div
                className={`p-4 sm:p-5 rounded-xl border flex items-center gap-3 ${stagePresentation.containerClass}`}
              >
                <Gavel
                  className={`w-6 h-6 shrink-0 ${stagePresentation.textClass}`}
                  aria-hidden="true"
                />
                <span
                  className={`font-display text-2xl sm:text-3xl font-bold ${stagePresentation.textClass}`}
                >
                  {stagePresentation.label}
                </span>
              </div>

              <div className="p-4 sm:p-5 rounded-xl border border-[#E5E5E5] bg-[#F7F7F7] flex items-center justify-between gap-4">
                <CountdownClock auctionState={auctionState} />
              </div>
            </div>
          </div>
        </main>

        {/* Onderbalk: doorkijk naar het volgende lot */}
        <footer className="bg-white border-t border-[#E5E5E5] px-6 lg:px-10 py-3.5 flex flex-wrap items-center justify-between gap-4 shrink-0">
          {nextLot ? (
            <div className="flex items-center gap-3 min-w-0 text-sm">
              <span className="font-mono text-xs uppercase tracking-widest font-bold text-[#19706D] whitespace-nowrap">
                Hierna:
              </span>
              <span className="font-mono font-bold text-[#363E49] tabular-nums whitespace-nowrap">
                {formatLotNumber(nextLot.lotNumber)}
              </span>
              <span className="font-semibold text-[#363E49] truncate">
                {nextLot.title || nextLot.artist}
                {nextLot.title ? ` — ${nextLot.artist}` : ''}
              </span>
              <span className="font-mono text-[#5D6C7B] tabular-nums whitespace-nowrap hidden sm:inline">
                (Startprijs {formatEuro(nextLot.startingBid)})
              </span>
            </div>
          ) : (
            <p className="text-sm font-semibold text-[#5D6C7B]">
              Laatste kunstwerk van deze veiling
            </p>
          )}
          <p className="text-xs text-[#5D6C7B] whitespace-nowrap">
            Bieden gebeurt uitsluitend live in het Forum
          </p>
        </footer>
      </div>
    );
  }

  return (
    <div className="pb-24 md:pb-16">
      {/* Live statusstrook M Leuven */}
      <section className="bg-white border-b border-[#E5E5E5]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4 min-w-0">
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

          <button
            type="button"
            onClick={() => void toggleProjectionMode()}
            className="min-h-[40px] px-4 py-2 rounded-[10px] bg-[#19706D] hover:bg-[#1E5941] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Projectiescherm</span>
          </button>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Actueel kunstwerk op de veilingvloer */}
          <div className="lg:col-span-8 space-y-6">
            <div className="border border-[#E5E5E5] rounded-2xl bg-white overflow-hidden">
              <div className="p-5 sm:p-6 border-b border-[#E5E5E5] flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-mono text-xs uppercase tracking-widest text-[#19706D] font-bold tabular-nums">
                    {formatLotNumber(activeLot.lotNumber)} · {activeLot.galleryRoom} ·{' '}
                    {activeIndex + 1} / {artworks.length}
                  </p>
                  <h1 className="font-display text-2xl sm:text-4xl font-bold text-[#363E49] mt-1.5 text-balance">
                    {activeLot.title || activeLot.artist}
                  </h1>
                  {activeLot.title && (
                    <p className="text-base text-[#5D6C7B] mt-1">{activeLot.artist}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <FavoriteButton
                    artworkId={activeLot.id}
                    lotNumber={activeLot.lotNumber}
                  />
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

              <div className="bg-[#FBF9F5] border-b border-[#E5E5E5]">
                <ArtworkImageFrame
                  src={activeLot.imageUrl}
                  alt={activeLot.title || activeLot.artist}
                  className="aspect-[16/10] w-full"
                  imgClassName="w-full h-full object-contain p-4 sm:p-6"
                />
                {specLine && (
                  <p className="px-5 pb-4 text-xs text-[#5D6C7B] text-center">
                    {specLine}
                  </p>
                )}
              </div>

              {/* Duidelijk bod-, fase- en tijdsoverzicht voor bezoekers */}
              <div className="p-5 sm:p-6 bg-[#DEE9EC]/45 grid grid-cols-1 sm:grid-cols-3 gap-6 items-center">
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-[#5D6C7B]">
                    {hasCurrentBid ? 'Actueel zaalbod' : 'Startprijs'}
                  </p>
                  <p className="font-mono text-3xl sm:text-4xl font-bold text-[#19706D] tabular-nums mt-1">
                    {formatEuro(
                      hasCurrentBid ? activeLot.currentBid : activeLot.startingBid
                    )}
                  </p>
                  <p className="text-xs text-[#5D6C7B] tabular-nums mt-0.5">
                    {hasCurrentBid
                      ? `Startprijs ${formatEuro(activeLot.startingBid)}`
                      : 'Nog geen zaalbod'}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-[#5D6C7B] mb-1.5">
                    Veilingfase
                  </p>
                  <div
                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border ${stagePresentation.containerClass}`}
                  >
                    <Gavel
                      className={`w-4 h-4 shrink-0 ${stagePresentation.textClass}`}
                      aria-hidden="true"
                    />
                    <span
                      className={`text-sm font-bold ${stagePresentation.textClass}`}
                    >
                      {stagePresentation.label}
                    </span>
                  </div>
                </div>

                <div className="sm:text-right">
                  <p className="text-xs font-bold uppercase tracking-widest text-[#5D6C7B] mb-1.5">
                    Tijd
                  </p>
                  <div className="sm:flex sm:justify-end">
                    <CountdownClock auctionState={auctionState} />
                  </div>
                </div>
              </div>
            </div>

            {/* Vooruitblik: volgend kunstwerk */}
            {nextLot && (
              <div
                onClick={() =>
                  onNavigate({ view: 'artwork', artworkId: nextLot.id })
                }
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onNavigate({ view: 'artwork', artworkId: nextLot.id });
                  }
                }}
                className="border border-[#E5E5E5] rounded-2xl bg-white p-4 sm:p-5 flex items-center justify-between gap-4 hover:border-[#19706D] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <ArtworkImageFrame
                    src={nextLot.imageUrl}
                    alt={nextLot.title || nextLot.artist}
                    className="w-16 h-16 rounded-xl border border-[#E5E5E5] shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="font-mono text-[11px] uppercase tracking-widest text-[#19706D] font-bold tabular-nums">
                      Hierna · {formatLotNumber(nextLot.lotNumber)}
                    </p>
                    <p className="font-display text-lg font-bold text-[#363E49] truncate">
                      {nextLot.title || nextLot.artist}
                    </p>
                    {nextLot.title && (
                      <p className="text-xs text-[#5D6C7B] truncate">
                        {nextLot.artist}
                      </p>
                    )}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[11px] uppercase tracking-wider text-[#5D6C7B]">
                    Startprijs
                  </p>
                  <p className="font-mono text-base font-bold text-[#19706D] tabular-nums">
                    {formatEuro(nextLot.startingBid)}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Catalogusvolgorde in het Forum */}
          <div className="lg:col-span-4 border border-[#E5E5E5] rounded-2xl bg-white p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E5E5E5]">
              <h2 className="font-display text-xl font-bold text-[#19706D]">
                Catalogus ({artworks.length})
              </h2>
              <span className="text-xs text-[#5D6C7B]">Volgorde in de zaal</span>
            </div>
            <div className="divide-y divide-[#E5E5E5] max-h-[620px] overflow-y-auto mt-1">
              {artworks.map((lot) => {
                const isSpotlit = lot.id === activeLot.id;
                const displayPrice =
                  lot.currentBid > 0 ? lot.currentBid : lot.startingBid;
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
                        {formatLotNumber(lot.lotNumber)}
                        {isSpotlit ? ' · Nu in de zaal' : ` · ${lot.galleryRoom}`}
                      </p>
                      <p className="text-sm font-bold text-[#363E49] truncate">
                        {lot.title || lot.artist}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <p className="font-mono text-sm font-bold text-[#19706D] tabular-nums">
                          {formatEuro(displayPrice)}
                        </p>
                        {lot.currentBid > 0 && (
                          <p className="text-[10px] text-[#1E5941] font-semibold">
                            Bod
                          </p>
                        )}
                      </div>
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
