import { useMemo } from 'react';
import { ArrowRight, MapPin } from 'lucide-react';
import { useAuction } from '../context/AuctionContext';
import { formatEuro, formatLotNumber } from '../utils/format';
import { ArtworkImageFrame } from './ArtworkImageFrame';
import { FavoriteButton } from './FavoriteButton';
import type { AppRoute } from './HeaderNav';

interface HomePageProps {
  onNavigate: (next: AppRoute) => void;
  onOpenBidderModal: () => void;
}

export function HomePage({ onNavigate, onOpenBidderModal }: HomePageProps) {
  const { artworks, auctionState, currentBidderName } = useAuction();

  const isClosed = Boolean(auctionState?.auctionClosed);

  const highlightedLots = useMemo(() => {
    const preferredOrder = [10, 34, 36, 16, 46, 23];
    const picked: typeof artworks = [];
    for (const num of preferredOrder) {
      const found = artworks.find((a) => a.lotNumber === num);
      if (found) picked.push(found);
    }
    for (const a of artworks) {
      if (picked.length >= 6) break;
      if (!picked.some((p) => p.id === a.id)) picked.push(a);
    }
    return picked.slice(0, 6);
  }, [artworks]);

  return (
    <div className="pb-20 lg:pb-16">
      {/* Heldere Leuven 2030 Hero-sectie */}
      <section className="bg-white border-b border-[#E5E5E5]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 md:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#19706D]">
                  <span>Leuven 2030</span>
                  <span aria-hidden="true">·</span>
                  <span>M Leuven</span>
                  <span aria-hidden="true">·</span>
                  <span>16 december 2026</span>
                </div>

                <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-[#19706D] mt-4 leading-[1.08]">
                  Art for Climate
                </h1>
                <p className="font-display text-xl sm:text-2xl font-bold text-[#363E49] mt-2">
                  Meer kunst, meer toekomst
                </p>

                <p className="mt-5 text-base sm:text-lg text-[#5D6C7B] max-w-2xl leading-relaxed">
                  {artworks.length} kunstwerken ten voordele van het Leuvens Klimaatfonds. Tentoonstelling in Antichambre Deel 1 &amp; 2 met stille veiling: schrijf je eenmalig in en breng rechtstreeks een bod uit bij elk kunstwerk.
                </p>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'gallery' })}
                  className="min-h-[48px] px-7 py-3 rounded-[12px] bg-[#3C7F90] hover:bg-[#19706D] text-white text-sm font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Bekijk kunstwerken &amp; bied</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'floorplan' })}
                  className="min-h-[48px] px-5 py-3 rounded-[12px] border border-[#E5E5E5] bg-white hover:border-[#19706D] text-[#363E49] hover:text-[#19706D] text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <MapPin className="w-4 h-4 text-[#19706D]" aria-hidden="true" />
                  <span>Grondplan M Leuven</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 flex flex-col bg-[#F7F7F7] border border-[#E5E5E5] rounded-2xl overflow-hidden">
              <div className="flex-1 min-h-[240px] lg:min-h-[280px] bg-[#F0F3E1] flex items-center justify-center overflow-hidden">
                <img
                  src="/art-for-climate-banner.png"
                  alt="Art for Climate — Leuven 2030 stille kunstveiling in M Leuven"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-5 bg-white border-t border-[#E5E5E5] flex items-center justify-between gap-4">
                <div>
                  <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#19706D]">
                    {!isClosed && (
                      <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
                      </span>
                    )}
                    <span>
                      {isClosed ? 'Stille veiling afgesloten' : 'Stille veiling geopend'}
                    </span>
                  </p>
                  <p className="font-display text-base font-bold text-[#363E49] mt-0.5">
                    Leopold Vanderkelenstraat 28, Leuven
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenBidderModal}
                  className="min-h-[40px] px-4 py-2 rounded-[12px] bg-[#F0F3E1] text-[#1E5941] hover:bg-[#DEE9EC] text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span className="truncate max-w-[140px]">
                    {currentBidderName || 'Inschrijven'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4-koloms Overzichtsstrook */}
      <section className="bg-[#F7F7F7] border-b border-[#E5E5E5]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E5E5E5]">
            <div className="py-5 pr-4">
              <p className="text-xs font-bold uppercase tracking-widest text-[#5D6C7B]">
                Catalogus
              </p>
              <p className="font-mono text-2xl font-bold text-[#19706D] tabular-nums mt-1">
                {artworks.length} werken
              </p>
            </div>
            <div className="py-5 pl-4 lg:px-6">
              <p className="text-xs font-bold uppercase tracking-widest text-[#5D6C7B]">
                Zalen M Leuven
              </p>
              <p className="font-display text-lg font-bold text-[#1E5941] mt-1">
                Antichambre 1 &amp; 2
              </p>
            </div>
            <div className="py-5 pr-4 lg:px-6">
              <p className="text-xs font-bold uppercase tracking-widest text-[#5D6C7B]">
                Veilingvorm
              </p>
              <p className="font-display text-lg font-bold text-[#363E49] mt-1">
                Stille veiling · 16 dec
              </p>
            </div>
            <div className="py-5 pl-4 lg:pl-6">
              <p className="text-xs font-bold uppercase tracking-widest text-[#5D6C7B]">
                Goede doel
              </p>
              <p className="font-display text-lg font-bold text-[#363E49] mt-1">
                Leuvens Klimaatfonds
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Uitgelichte kunstwerken uit de catalogus */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 md:pt-14">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#E5E5E5]">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-[#19706D]">
              Catalogus
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#19706D] mt-1">
              Een greep uit de collectie
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate({ view: 'gallery' })}
            className="min-h-[42px] px-5 py-2 rounded-[12px] border border-[#3C7F90] text-[#3C7F90] hover:bg-[#3C7F90] hover:text-white text-xs font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Alle {artworks.length} kunstwerken</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
          {highlightedLots.map((artwork) => {
            const hasBid = artwork.currentBid > 0;
            const isLeading =
              Boolean(currentBidderName) &&
              hasBid &&
              (artwork.highestBidderNumber || '').toLowerCase() === currentBidderName!.toLowerCase();

            return (
              <article
                key={artwork.id}
                className="flex flex-col bg-white border border-[#E5E5E5] rounded-2xl overflow-hidden transition-colors hover:border-[#19706D]"
              >
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'artwork', artworkId: artwork.id })}
                  className="aspect-[4/3] w-full overflow-hidden border-b border-[#E5E5E5] cursor-pointer group text-left"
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
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-mono text-xs text-[#5D6C7B] tabular-nums">
                        {formatLotNumber(artwork.lotNumber)} · {artwork.galleryRoom}
                      </p>
                      <FavoriteButton artworkId={artwork.id} lotNumber={artwork.lotNumber} />
                    </div>
                    {artwork.title ? (
                      <>
                        <h3 className="font-display text-xl font-bold text-[#363E49] mt-1.5 leading-snug">
                          {artwork.title}
                        </h3>
                        <p className="text-sm text-[#5D6C7B] mt-1">{artwork.artist}</p>
                      </>
                    ) : (
                      <h3 className="font-display text-xl font-bold text-[#363E49] mt-1.5 leading-snug">
                        {artwork.artist}
                      </h3>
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
                      className="min-h-[40px] px-4 py-2 rounded-[12px] bg-[#3C7F90] hover:bg-[#19706D] text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Bekijk &amp; bied
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Beknopte info Leuvens Klimaatfonds */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 md:pt-14">
        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-bold uppercase tracking-widest text-[#19706D]">
              Leuvens Klimaatfonds
            </p>
            <h2 className="font-display text-2xl font-bold text-[#19706D]">
              Jouw kunst maakt impact in Leuven
            </h2>
            <p className="text-sm text-[#5D6C7B] leading-relaxed">
              De volledige opbrengst helpt sociale organisaties in Leuven om hun gebouwen te isoleren, fossielvrij te verwarmen en te investeren in hernieuwbare energie.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate({ view: 'floorplan' })}
            className="min-h-[44px] px-5 py-2.5 rounded-[12px] bg-[#1E5941] hover:bg-[#19706D] text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Grondplan M Leuven
          </button>
        </div>
      </section>
    </div>
  );
}
