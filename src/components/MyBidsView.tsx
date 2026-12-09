import { useEffect, useMemo } from 'react';
import { AlertTriangle, ArrowRight, Award, Gavel, RefreshCw, ShieldCheck } from 'lucide-react';
import { useAuction } from '../context/AuctionContext';
import { formatEuro } from '../utils/format';
import { ArtworkImageFrame } from './ArtworkImageFrame';
import { FavoriteButton } from './FavoriteButton';
import type { AppRoute } from './HeaderNav';
import type { Artwork } from '../types/auction';

interface MyBidsViewProps {
  onNavigate: (next: AppRoute) => void;
  onOpenBidderModal: () => void;
}

interface BiddedArtworkSummary {
  artwork: Artwork;
  myHighestBid: number;
  currentHighestBid: number;
  isWinning: boolean;
  myBidCount: number;
  lastBidAt: string;
}

export function MyBidsView({ onNavigate, onOpenBidderModal }: MyBidsViewProps) {
  const {
    artworks,
    myBids,
    auctionState,
    currentBidderName,
    hasBidderSession,
    refreshMyBids,
    loading,
  } = useAuction();

  useEffect(() => {
    if (currentBidderName) {
      void refreshMyBids();
    }
  }, [currentBidderName, refreshMyBids]);

  const isAuctionClosed = Boolean(auctionState?.auctionClosed);

  const biddedItems = useMemo<BiddedArtworkSummary[]>(() => {
    if (!currentBidderName) return [];
    const lowerName = currentBidderName.toLowerCase();

    const grouped = new Map<
      string,
      { myHighestBid: number; myBidCount: number; lastBidAt: string }
    >();

    for (const bid of myBids) {
      const existing = grouped.get(bid.artworkId);
      if (!existing) {
        grouped.set(bid.artworkId, {
          myHighestBid: bid.amount,
          myBidCount: 1,
          lastBidAt: bid.createdAt,
        });
      } else {
        grouped.set(bid.artworkId, {
          myHighestBid: Math.max(existing.myHighestBid, bid.amount),
          myBidCount: existing.myBidCount + 1,
          lastBidAt:
            bid.createdAt > existing.lastBidAt ? bid.createdAt : existing.lastBidAt,
        });
      }
    }

    // Voeg ook kunstwerken toe waar gebruiker op dit moment hoogste bieder is (bv. via Bieddesk)
    for (const artwork of artworks) {
      const isLeadingNow =
        artwork.currentBid > 0 &&
        (artwork.highestBidderNumber || '').toLowerCase() === lowerName;
      if (isLeadingNow) {
        const existing = grouped.get(artwork.id);
        if (!existing) {
          grouped.set(artwork.id, {
            myHighestBid: artwork.currentBid,
            myBidCount: 1,
            lastBidAt: artwork.updatedAt,
          });
        } else if (artwork.currentBid > existing.myHighestBid) {
          grouped.set(artwork.id, {
            ...existing,
            myHighestBid: artwork.currentBid,
          });
        }
      }
    }

    const items: BiddedArtworkSummary[] = [];
    for (const [artworkId, stats] of grouped.entries()) {
      const artwork = artworks.find((a) => a.id === artworkId);
      if (!artwork) continue;
      const isWinning =
        artwork.currentBid > 0 &&
        (artwork.highestBidderNumber || '').toLowerCase() === lowerName;
      items.push({
        artwork,
        myHighestBid: stats.myHighestBid,
        currentHighestBid: artwork.currentBid,
        isWinning,
        myBidCount: stats.myBidCount,
        lastBidAt: stats.lastBidAt,
      });
    }

    return items.sort((a, b) => {
      if (a.isWinning !== b.isWinning) return a.isWinning ? -1 : 1;
      return b.lastBidAt.localeCompare(a.lastBidAt);
    });
  }, [artworks, currentBidderName, myBids]);

  const winningItems = useMemo(
    () => biddedItems.filter((item) => item.isWinning),
    [biddedItems]
  );
  const outbidItems = useMemo(
    () => biddedItems.filter((item) => !item.isWinning),
    [biddedItems]
  );
  const winningTotal = useMemo(
    () => winningItems.reduce((sum, item) => sum + item.currentHighestBid, 0),
    [winningItems]
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 md:py-12 pb-28 lg:pb-16 space-y-8">
      <section className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-[#E5E5E5]">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-[#19706D]">
              Leuven 2030 · Art for Climate
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#19706D] mt-1">
              Mijn biedingen{currentBidderName ? ` (${biddedItems.length})` : ''}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {currentBidderName && (
              <button
                type="button"
                onClick={() => void refreshMyBids()}
                className="min-h-[42px] px-4 py-2 rounded-[12px] border border-[#E5E5E5] bg-white text-xs font-bold text-[#363E49] hover:border-[#19706D] inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Vernieuwen</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate({ view: 'gallery' })}
              className="min-h-[42px] px-4 py-2 rounded-[12px] border border-[#E5E5E5] bg-white text-xs font-bold text-[#363E49] hover:border-[#19706D] inline-flex items-center gap-2 cursor-pointer"
            >
              <span>Alle kunstwerken</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {!currentBidderName ? (
          <div className="py-14 px-6 text-center bg-white border border-[#E5E5E5] rounded-2xl max-w-2xl mx-auto">
            <div className="w-12 h-12 rounded-2xl bg-[#DEE9EC] text-[#19706D] flex items-center justify-center mx-auto mb-4">
              <Gavel className="w-6 h-6" aria-hidden="true" />
            </div>
            <h2 className="font-display text-2xl font-bold text-[#363E49]">
              Meld je aan om jouw biedingen te bekijken
            </h2>
            <p className="text-sm text-[#5D6C7B] mt-2 leading-relaxed max-w-md mx-auto">
              Schrijf je eenmalig in of meld je aan met jouw naam en persoonlijke 4-cijferige code om live te zien waar jij hoogste bieder bent of waar je bent overboden.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onOpenBidderModal}
                className="min-h-[44px] px-6 py-2.5 rounded-[12px] bg-[#19706D] hover:bg-[#1E5941] text-white text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <span>Inschrijven / Aanmelden</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ view: 'gallery' })}
                className="min-h-[44px] px-5 py-2.5 rounded-[12px] border border-[#E5E5E5] bg-white hover:border-[#19706D] text-sm font-bold text-[#363E49] cursor-pointer"
              >
                Bekijk kunstwerken
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Statusoverzicht actieve bieder */}
            <div className="p-5 rounded-2xl bg-white border border-[#E5E5E5] grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
              <div className="flex items-center gap-3 min-w-0">
                <div className="px-3.5 py-1.5 rounded-xl bg-[#1E5941] text-white text-sm font-bold truncate">
                  {currentBidderName}
                </div>
                <button
                  type="button"
                  onClick={onOpenBidderModal}
                  className="text-xs font-bold text-[#19706D] hover:underline shrink-0 cursor-pointer"
                >
                  Account
                </button>
              </div>

              <div className="flex items-center gap-2.5">
                <Award className="w-4 h-4 text-[#1E5941] shrink-0" aria-hidden="true" />
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-[#5D6C7B] font-bold">
                    Hoogste bieder
                  </p>
                  <p className="font-mono text-base font-bold text-[#1E5941] tabular-nums">
                    {winningItems.length}{' '}
                    {winningItems.length === 1 ? 'werk' : 'werken'}
                    {winningTotal > 0 ? ` · ${formatEuro(winningTotal)}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <AlertTriangle
                  className={`w-4 h-4 shrink-0 ${
                    outbidItems.length > 0 ? 'text-[#923636]' : 'text-[#5D6C7B]'
                  }`}
                  aria-hidden="true"
                />
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-[#5D6C7B] font-bold">
                    Overboden
                  </p>
                  <p
                    className={`font-mono text-base font-bold tabular-nums ${
                      outbidItems.length > 0 ? 'text-[#923636]' : 'text-[#363E49]'
                    }`}
                  >
                    {outbidItems.length}{' '}
                    {outbidItems.length === 1 ? 'werk' : 'werken'}
                  </p>
                </div>
              </div>
            </div>

            {!hasBidderSession && (
              <div className="p-4 rounded-2xl bg-[#DEE9EC]/60 border border-[#3C7F90]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs text-[#363E49] leading-relaxed">
                  <ShieldCheck className="w-4 h-4 text-[#19706D] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Bevestig eenmalig jouw 4-cijferige code bij <strong>Al ingeschreven? Aanmelden</strong> om ook eventuele vroegere biedingen vanaf een ander toestel of de Bieddesk op te halen.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onOpenBidderModal}
                  className="min-h-[38px] px-4 py-1.5 rounded-[10px] bg-[#19706D] hover:bg-[#1E5941] text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
                >
                  Code bevestigen
                </button>
              </div>
            )}

            {loading && biddedItems.length === 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-80 bg-white border border-[#E5E5E5] rounded-2xl animate-pulse" />
                ))}
              </div>
            ) : biddedItems.length === 0 ? (
              <div className="py-14 px-6 text-center bg-white border border-[#E5E5E5] rounded-2xl max-w-2xl mx-auto">
                <div className="w-12 h-12 rounded-2xl bg-[#DEE9EC] text-[#19706D] flex items-center justify-center mx-auto mb-4">
                  <Gavel className="w-6 h-6" aria-hidden="true" />
                </div>
                <h2 className="font-display text-2xl font-bold text-[#363E49]">
                  Nog geen biedingen uitgebracht
                </h2>
                <p className="text-sm text-[#5D6C7B] mt-2 leading-relaxed">
                  Je bent aangemeld als <strong>{currentBidderName}</strong>. Zodra je een bod uitbrengt op een kunstwerk, verschijnt het hier met je actuele status.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'gallery' })}
                  className="mt-6 min-h-[44px] px-6 py-2.5 rounded-[12px] bg-[#3C7F90] hover:bg-[#19706D] text-white text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <span>Bekijk kunstwerken &amp; bied</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
                {biddedItems.map((item) => {
                  const { artwork, myHighestBid, currentHighestBid, isWinning } = item;
                  const isLotClosed =
                    isAuctionClosed ||
                    artwork.status === 'sold' ||
                    artwork.status === 'passed';

                  return (
                    <article
                      key={artwork.id}
                      className={`flex flex-col border rounded-2xl bg-white overflow-hidden transition-colors ${
                        isWinning
                          ? 'border-[#B4C232] hover:border-[#1E5941]'
                          : 'border-[#923636]/40 hover:border-[#923636]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onNavigate({ view: 'artwork', artworkId: artwork.id })}
                        className="aspect-[4/3] w-full overflow-hidden border-b border-[#E5E5E5] cursor-pointer group text-left bg-[#F7F7F7]"
                      >
                        <ArtworkImageFrame
                          src={artwork.imageUrl}
                          alt={
                            artwork.title
                              ? `${artwork.title} door ${artwork.artist}`
                              : artwork.artist
                          }
                          className="w-full h-full"
                          imgClassName="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                        />
                      </button>

                      <div className="p-5 flex-1 flex flex-col justify-between">
                        <div>
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-bold uppercase tracking-wider text-[#19706D] truncate">
                              {artwork.category}
                            </span>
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

                          {/* Statusindicator: Jij bent hoogste bieder of Overboden */}
                          <div
                            className={`mt-4 px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 ${
                              isWinning
                                ? 'bg-[#F0F3E1] border-[#B4C232] text-[#1E5941]'
                                : 'bg-[#923636]/10 border-[#923636]/30 text-[#923636]'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1.5">
                              {isWinning ? (
                                <Award className="w-4 h-4 shrink-0" aria-hidden="true" />
                              ) : (
                                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                              )}
                              <span>
                                {isWinning ? 'Jij bent hoogste bieder' : 'Overboden'}
                              </span>
                            </span>
                            {isWinning && (artwork.status === 'sold' || isAuctionClosed) && (
                              <span className="text-[11px] uppercase tracking-wider">
                                Toegewezen
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="mt-5 pt-4 border-t border-[#E5E5E5] space-y-4">
                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <p className="text-[11px] uppercase tracking-wider text-[#5D6C7B]">
                                Mijn hoogste bod
                              </p>
                              <p className="font-mono text-base font-bold text-[#363E49] tabular-nums mt-0.5">
                                {formatEuro(myHighestBid)}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="text-[11px] uppercase tracking-wider text-[#5D6C7B]">
                                Huidige hoogste bod
                              </p>
                              <p
                                className={`font-mono text-base font-bold tabular-nums mt-0.5 ${
                                  isWinning ? 'text-[#1E5941]' : 'text-[#19706D]'
                                }`}
                              >
                                {formatEuro(currentHighestBid)}
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => onNavigate({ view: 'artwork', artworkId: artwork.id })}
                            className={`w-full min-h-[44px] px-4 py-2 rounded-[12px] text-xs font-bold tracking-wide text-white transition-colors inline-flex items-center justify-center gap-2 cursor-pointer ${
                              !isWinning && !isLotClosed
                                ? 'bg-[#19706D] hover:bg-[#1E5941]'
                                : 'bg-[#3C7F90] hover:bg-[#19706D]'
                            }`}
                          >
                            <span>
                              {!isWinning && !isLotClosed
                                ? 'Ga naar kunstwerk & verhoog bod'
                                : 'Ga naar kunstwerk'}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
