import React, { useEffect, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { useAuction } from '../context/AuctionContext';

interface ResetCatalogModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function ResetCatalogModal({
  open,
  onClose,
  onSuccess,
}: ResetCatalogModalProps) {
  const { resetAuction } = useAuction();
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setCode('');
      setError(null);
      setSubmitting(false);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = code.trim();
    if (cleaned !== '3000') {
      setError('Ongeldige code. Vul 3000 in om de catalogus en biedingen te herstellen.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await resetAuction(cleaned);
      onSuccess?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Catalogus herstellen mislukt.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#363E49]/50 backdrop-blur-xs flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-catalog-title"
    >
      <div className="bg-white border border-[#E5E5E5] rounded-2xl w-full max-w-md p-6 shadow-xl">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#E5E5E5]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#923636]/10 text-[#923636] flex items-center justify-center shrink-0">
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
            </div>
            <h2
              id="reset-catalog-title"
              className="font-display text-xl font-bold text-[#363E49]"
            >
              Catalogus herstellen
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Sluit venster"
            className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-[#5D6C7B] hover:text-[#363E49] hover:bg-[#F7F7F7] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <p className="text-sm text-[#5D6C7B] leading-relaxed">
            Alle geregistreerde biedingen worden verwijderd en elk kunstwerk wordt opnieuw op de startprijs gezet.
          </p>

          <div>
            <label
              htmlFor="reset-catalog-code"
              className="block text-xs font-bold text-[#363E49] mb-1.5"
            >
              Bevestigingscode
            </label>
            <input
              id="reset-catalog-code"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              required
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Voer code in"
              className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono rounded-[12px] border border-[#E5E5E5] bg-white text-[#363E49] focus:outline-none focus:border-[#19706D]"
            />
            <p className="text-[11px] text-[#5D6C7B] mt-1.5">
              Voer code <span className="font-mono font-bold text-[#363E49]">3000</span> in om te bevestigen.
            </p>
          </div>

          {error && (
            <p className="text-xs font-semibold text-[#923636] bg-[#923636]/10 border border-[#923636]/30 rounded-xl px-3.5 py-2.5">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-3 pt-2 border-t border-[#E5E5E5]">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[42px] px-4 py-2 rounded-[10px] border border-[#E5E5E5] text-xs font-bold text-[#363E49] hover:bg-[#F7F7F7] cursor-pointer"
            >
              Annuleren
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] px-5 py-2 rounded-[10px] bg-[#923636] hover:opacity-90 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Bezig...' : 'Catalogus herstellen'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
