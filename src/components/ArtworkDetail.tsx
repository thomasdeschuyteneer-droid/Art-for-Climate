import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Gavel,
  Maximize2,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuction } from '../context/AuctionContext';
import {
  formatEuro,
  formatLotNumber,
  getSuggestedMinimumBid,
} from '../utils/format';
import { ArtworkImageFrame } from './ArtworkImageFrame';
import { FavoriteButton } from './FavoriteButton';
import type { AppRoute } from './HeaderNav';

interface ArtworkDetailProps {
  artworkId: string;
  onNavigate: (next: AppRoute) => void;
  onOpenBidderModal: () => void;
}

export function ArtworkDetail({
  artworkId,
  onNavigate,
  onOpenBidderModal,
}: ArtworkDetailProps) {
  const {
    artworks,
    auctionState,
    currentBidderName,
    placeBid,
    loading,
  } = useAuction();
  const [zoomed, setZoomed] = useState(false);
  const [bidAmount, setBidAmount] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [bidFeedback, setBidFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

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

  const suggestedMinimum = artwork
    ? getSuggestedMinimumBid(artwork.currentBid, artwork.startingBid, artwork.bidCount)
    : 0;

  useEffect(() => {
    if (!artwork) return;
    setBidAmount(String(suggestedMinimum));
    setBidFeedback(null);
  }, [artwork?.id]);

  useEffect(() => {
    if (!artwork) return;
    const numeric = Number(bidAmount);
    if (!Number.isFinite(numeric) || numeric < suggestedMinimum) {
      setBidAmount(String(suggestedMinimum));
    }
  }, [artwork, suggestedMinimum]);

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

  const isAuctionClosed = Boolean(auctionState?.auctionClosed);
  const isLotClosed = isAuctionClosed || artwork.status === 'sold' || artwork.status === 'passed';
  const isUserLeading =
    Boolean(currentBidderName) &&
    artwork.currentBid > 0 &&
    (artwork.highestBidderNumber || '').toLowerCase() === currentBidderName!.toLowerCase();

  const quickOptions =
    artwork.bidCount === 0 || artwork.currentBid === 0
      ? [
          { label: 'Startprijs', amount: artwork.startingBid },
          { label: '+€50', amount: artwork.startingBid + 50 },
          { label: '+€100', amount: artwork.startingBid + 100 },
          { label: '+€250', amount: artwork.startingBid + 250 },
        ]
      : [
          { label: '+€50', amount: artwork.currentBid + 50 },
          { label: '+€100', amount: artwork.currentBid + 100 },
          { label: '+€250', amount: artwork.currentBid + 250 },
          { label: '+€500', amount: artwork.currentBid + 500 },
        ];

  const submitBidAmount = async (amountValue: number) => {
    setBidFeedback(null);

    if (isLotClosed) {
      setBidFeedback({
        type: 'error',
        text: 'De biedingen voor dit kunstwerk zijn afgesloten.',
      });
      return;
    }

    if (!currentBidderName) {
      setBidAmount(String(amountValue));
      setBidFeedback({
        type: 'info',
        text: `Vul eerst jouw naam in om ${formatEuro(amountValue)} uit te brengen.`,
      });
      onOpenBidderModal();
      return;
    }

    if (!Number.isFinite(amountValue) || amountValue < suggestedMinimum) {
      setBidFeedback({
        type: 'error',
        text: `Het minimumbod bedraagt ${formatEuro(suggestedMinimum)}.`,
      });
      return;
    }

    setSubmitting(true);
    try {
      await placeBid({
        artworkId: artwork.id,
        amount: amountValue,
        bidderNumber: currentBidderName,
        source: 'visitor',
      });
      setBidFeedback({
        type: 'success',
        text: `Bod van ${formatEuro(amountValue)} geregistreerd op naam van ${currentBidderName}.`,
      });
    } catch (err) {
      setBidFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Bod uitbrengen mislukt.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(bidAmount);
    void submitBidAmount(numeric);
  };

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

      {/* Hoofdindeling in 2 kolommen */}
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

        {/* Rechterkolom: Kunstwerkgegevens & Stille Veiling Biedbox */}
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
                {artwork.dimensions.replace(/voorwaarden in catalogus/gi, 'voorwaarden ter plaatse te lezen')}
              </dd>
            </div>
            <div className="py-3.5 grid grid-cols-3 gap-4">
              <dt className="text-[#5D6C7B] font-semibold">Zaal</dt>
              <dd className="col-span-2 text-[#363E49]">
                {artwork.galleryRoom}
              </dd>
            </div>
          </dl>

          {(artwork.medium.toLowerCase().includes('huiskamerconcert') ||
            artwork.category.toLowerCase().includes('huiskamerconcert')) && (
            <div className="p-4 rounded-xl bg-[#F0F3E1]/80 border border-[#B4C232]/60 text-xs text-[#1E5941] font-semibold leading-relaxed">
              Voorwaarden huiskamerconcert: de concrete voorwaarden zijn ter plaatse in het echt te lezen.
            </div>
          )}

          {/* Stille Veiling Biedsectie */}
          <div className="bg-[#DEE9EC]/55 border border-[#3C7F90]/25 rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-[#5D6C7B]">
                  {artwork.currentBid > 0 ? 'Huidig bod' : 'Startprijs'}
                </p>
                <p className="font-mono text-3xl sm:text-4xl font-bold text-[#19706D] tabular-nums mt-1">
                  {formatEuro(artwork.currentBid > 0 ? artwork.currentBid : artwork.startingBid)}
                </p>
                {artwork.currentBid > 0 && (
                  <p className="text-xs text-[#5D6C7B] mt-1 font-mono tabular-nums">
                    Startprijs {formatEuro(artwork.startingBid)} · {artwork.bidCount}{' '}
                    {artwork.bidCount === 1 ? 'bod' : 'biedingen'}
                  </p>
                )}
              </div>

              <div className="text-right">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/90 border border-[#E5E5E5] text-xs font-bold text-[#363E49]">
                  <Gavel className="w-3.5 h-3.5 text-[#19706D]" aria-hidden="true" />
                  <span>Stille veiling</span>
                </span>
              </div>
            </div>

            {isUserLeading && (
              <div className="p-3.5 rounded-xl bg-[#F0F3E1] border border-[#B4C232] text-[#1E5941] text-xs font-bold flex items-center gap-2">
                <Award className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Jouw bod ({currentBidderName}) is momenteel het hoogste op dit kunstwerk.
                </span>
              </div>
            )}

            {isLotClosed ? (
              <div className="pt-4 border-t border-[#3C7F90]/20">
                <div className="p-4 rounded-xl bg-white border border-[#E5E5E5] text-sm text-[#363E49] flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-[#1E5941] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="font-bold text-[#363E49]">
                      {artwork.status === 'sold'
                        ? 'Dit kunstwerk is toegewezen.'
                        : 'De stille veiling is afgesloten.'}
                    </p>
                    <p className="text-xs text-[#5D6C7B] mt-1">
                      Het is niet meer mogelijk om nieuwe biedingen uit te brengen op dit werk.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="pt-4 border-t border-[#3C7F90]/20 space-y-4">
                {/* Actieve biederbalk */}
                <div className="flex flex-wrap items-center justify-between gap-3 bg-white/85 border border-[#E5E5E5] rounded-xl px-4 py-3">
                  {currentBidderName ? (
                    <>
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserCheck className="w-4 h-4 text-[#1E5941] shrink-0" aria-hidden="true" />
                        <span className="text-xs text-[#363E49] truncate">
                          Je biedt op naam van{' '}
                          <span className="font-bold text-[#1E5941]">
                            {currentBidderName}
                          </span>
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={onOpenBidderModal}
                        className="text-xs font-bold text-[#19706D] hover:underline cursor-pointer shrink-0"
                      >
                        Wijzig
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="text-xs text-[#363E49]">
                        Vul eenmalig jouw naam in om een bod uit te brengen.
                      </span>
                      <button
                        type="button"
                        onClick={onOpenBidderModal}
                        className="min-h-[36px] px-3.5 py-1.5 rounded-[10px] bg-[#19706D] hover:bg-[#1E5941] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                      >
                        Inschrijven om te bieden
                      </button>
                    </>
                  )}
                </div>

                {/* Snel bieden */}
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#5D6C7B] mb-2">
                    Snel een bod uitbrengen
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {quickOptions.map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        disabled={submitting}
                        onClick={() => void submitBidAmount(opt.amount)}
                        className="min-h-[46px] px-3 py-2 rounded-[12px] bg-white border border-[#3C7F90]/35 hover:border-[#19706D] hover:bg-[#F0F3E1] text-center transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        <span className="block text-[11px] font-bold text-[#5D6C7B]">
                          {opt.label}
                        </span>
                        <span className="block font-mono text-sm font-bold text-[#19706D] tabular-nums">
                          {formatEuro(opt.amount)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Vrij bod formulier */}
                <form onSubmit={handleFormSubmit} className="space-y-2.5">
                  <label
                    htmlFor="custom-bid-input"
                    className="block text-[11px] font-bold uppercase tracking-wider text-[#5D6C7B]"
                  >
                    Of voer een eigen bedrag in (minimum {formatEuro(suggestedMinimum)})
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <div className="relative flex-1">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono font-bold text-sm text-[#5D6C7B]">
                        €
                      </span>
                      <input
                        id="custom-bid-input"
                        type="number"
                        min={suggestedMinimum}
                        step={10}
                        required
                        value={bidAmount}
                        onChange={(e) => setBidAmount(e.target.value)}
                        className="w-full min-h-[48px] pl-8 pr-4 py-2 rounded-[12px] border border-[#E5E5E5] bg-white font-mono text-base font-bold text-[#363E49] focus:outline-none focus:border-[#19706D]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="min-h-[48px] px-6 py-3 rounded-[12px] bg-[#3C7F90] hover:bg-[#19706D] text-white text-sm font-bold transition-colors disabled:opacity-60 whitespace-nowrap cursor-pointer"
                    >
                      {submitting ? 'Bezig met bieden...' : 'Bod uitbrengen'}
                    </button>
                  </div>
                </form>

                {bidFeedback && (
                  <div
                    role="status"
                    className={`p-3.5 rounded-xl border text-xs font-bold leading-relaxed ${
                      bidFeedback.type === 'success'
                        ? 'bg-[#F0F3E1] border-[#B4C232] text-[#1E5941]'
                        : bidFeedback.type === 'info'
                          ? 'bg-white border-[#3C7F90] text-[#19706D]'
                          : 'bg-[#923636]/10 border-[#923636]/30 text-[#923636]'
                    }`}
                  >
                    {bidFeedback.text}
                  </div>
                )}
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
