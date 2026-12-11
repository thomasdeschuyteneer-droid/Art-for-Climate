import { useMemo } from 'react';
import { Award } from 'lucide-react';
import { useAuction } from '../context/AuctionContext';
import { formatEuro, isUserHighestBidder } from '../utils/format';

interface BidderStatusBannerProps {
  onOpenBidderModal?: () => void;
  className?: string;
}

export function BidderStatusBanner({
  onOpenBidderModal,
  className = '',
}: BidderStatusBannerProps) {
  const { artworks, myBids, currentBidderName } = useAuction();

  const leadingArtworks = useMemo(() => {
    if (!currentBidderName) return [];
    return artworks.filter((lot) => isUserHighestBidder(lot, currentBidderName, myBids));
  }, [artworks, currentBidderName, myBids]);

  const leadingTotal = useMemo(
    () => leadingArtworks.reduce((sum, lot) => sum + lot.currentBid, 0),
    [leadingArtworks]
  );

  if (!currentBidderName) return null;

  return (
    <div
      className={`p-4 sm:p-5 rounded-2xl bg-[#F0F3E1]/80 border border-[#B4C232]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${className}`}
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <div className="px-3.5 py-1.5 rounded-xl bg-[#1E5941] text-white text-sm font-bold shrink-0 truncate max-w-[200px]">
          {currentBidderName}
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold text-[#1E5941] flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {leadingArtworks.length === 0
                ? 'Je hebt nog geen hoogste bod in de veiling.'
                : `Momenteel hoogste bod op ${leadingArtworks.length} ${
                    leadingArtworks.length === 1 ? 'kunstwerk' : 'kunstwerken'
                  } (${formatEuro(leadingTotal)})`}
            </span>
          </p>
          {leadingArtworks.length > 0 && (
            <p className="text-xs text-[#363E49] mt-0.5 font-medium truncate">
              {leadingArtworks.map((l) => l.title || l.artist).join(' · ')}
            </p>
          )}
        </div>
      </div>

      {onOpenBidderModal && (
        <button
          type="button"
          onClick={onOpenBidderModal}
          className="min-h-[38px] px-4 py-1.5 rounded-[10px] bg-white border border-[#E5E5E5] hover:border-[#19706D] text-xs font-bold text-[#19706D] cursor-pointer self-start sm:self-auto whitespace-nowrap shrink-0"
        >
          Account wisselen
        </button>
      )}
    </div>
  );
}
