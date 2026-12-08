import React, { useMemo, useState } from 'react';
import { Award, ShieldCheck, X } from 'lucide-react';
import { useAuction } from '../context/AuctionContext';
import { formatEuro, normalizePersonName, normalizeVatNumber } from '../utils/format';

interface BidderModalProps {
  open: boolean;
  onClose: () => void;
  onNavigateFavorites?: () => void;
}

export function BidderModal({ open, onClose, onNavigateFavorites }: BidderModalProps) {
  const {
    artworks,
    auctionState,
    currentBidderName,
    registerBidder,
    loginExistingBidder,
    setCurrentBidderName,
  } = useAuction();

  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [showBillingFields, setShowBillingFields] = useState(false);
  const [companyName, setCompanyName] = useState('');
  const [vatNumber, setVatNumber] = useState('');
  const [street, setStreet] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('België');
  const [existingInput, setExistingInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  const activeStats = useMemo(() => {
    if (!currentBidderName) return null;
    const lower = currentBidderName.toLowerCase();
    const matched = artworks.filter(
      (a) => (a.highestBidderNumber || '').toLowerCase() === lower
    );
    const won = matched.filter((a) => a.status === 'sold' || Boolean(auctionState?.auctionClosed));
    const leading = matched.filter((a) => a.status === 'live' && !auctionState?.auctionClosed);
    const total = matched.reduce((sum, a) => sum + a.currentBid, 0);
    return { wonCount: won.length, leadingCount: leading.length, total };
  }, [artworks, auctionState?.auctionClosed, currentBidderName]);

  if (!open) return null;

  const handleSubmitRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoNotice(null);

    const normalizedName = normalizePersonName(name);
    if (!normalizedName) {
      setError('Vul jouw voor- en achternaam in (minstens 2 tekens).');
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Vul een geldig e-mailadres in.');
      return;
    }

    const trimmedPhone = phone.trim();
    if (trimmedPhone.replace(/[^0-9]/g, '').length < 6) {
      setError('Vul een geldig telefoonnummer in.');
      return;
    }

    const trimmedStreet = street.trim();
    const trimmedPostal = postalCode.trim();
    const trimmedCity = city.trim();
    const trimmedCountry = country.trim() || 'België';

    if (trimmedStreet.length < 2 || trimmedPostal.length < 2 || trimmedCity.length < 2) {
      setError('Vul jouw volledige adres (straat, huisnummer, postcode en gemeente) in.');
      return;
    }

    const trimmedVat = vatNumber.trim();
    let normalizedVat = '';
    if (trimmedVat) {
      const parsed = normalizeVatNumber(trimmedVat);
      if (!parsed) {
        setError(
          'Het opgegeven btw-nummer is ongeldig (bv. BE 0544.963.123). Laat het veld leeg als je zonder btw-nummer inschrijft.'
        );
        return;
      }
      normalizedVat = parsed;
    }

    setSubmitting(true);
    try {
      await registerBidder({
        name: normalizedName,
        companyName: companyName.trim(),
        vatNumber: normalizedVat,
        email: trimmedEmail,
        phone: trimmedPhone,
        street: trimmedStreet,
        postalCode: trimmedPostal,
        city: trimmedCity,
        country: trimmedCountry,
      });
      setName('');
      setCompanyName('');
      setVatNumber('');
      setEmail('');
      setPhone('');
      setStreet('');
      setPostalCode('');
      setCity('');
      setCountry('België');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Inschrijving mislukt.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleActivateExisting = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoNotice(null);

    const normalized = normalizePersonName(existingInput);
    if (!normalized) {
      setError('Vul jouw naam of e-mailadres in.');
      return;
    }

    setSubmitting(true);
    try {
      await loginExistingBidder(normalized);
      setExistingInput('');
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Aanmelden mislukt.';
      if (msg.startsWith('NOT_FOUND:')) {
        if (normalized.includes('@')) {
          setEmail(normalized);
        } else {
          setName(normalized);
        }
        setMode('register');
        setInfoNotice(
          `We vonden nog geen inschrijving voor "${normalized}". Vul hieronder jouw gegevens in om rechtstreeks te kunnen bieden.`
        );
      } else {
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#363E49]/40 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bidder-modal-title"
    >
      <div className="w-full sm:max-w-xl bg-white border border-[#E5E5E5] rounded-t-2xl sm:rounded-2xl p-6 sm:p-8 max-h-[92vh] overflow-y-auto shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#E5E5E5] pb-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-[#19706D]">
              Leuven 2030 · Stille veiling
            </p>
            <h2 id="bidder-modal-title" className="font-display text-2xl font-bold text-[#363E49] mt-1">
              Inschrijven om te bieden
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Sluit inschrijvingsvenster"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#5D6C7B] hover:text-[#363E49] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {currentBidderName && (
          <div className="mt-5 p-4 bg-[#F0F3E1] border border-[#B4C232]/50 rounded-xl space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs text-[#1E5941] font-semibold">Ingeschreven als</p>
                <p className="font-display text-xl font-bold text-[#1E5941] truncate mt-0.5">
                  {currentBidderName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCurrentBidderName(null)}
                className="min-h-[40px] px-3.5 py-1.5 text-xs font-semibold rounded-[12px] border border-[#E5E5E5] bg-white text-[#363E49] hover:border-[#19706D] cursor-pointer whitespace-nowrap shrink-0"
              >
                Afmelden
              </button>
            </div>

            {activeStats && (activeStats.wonCount > 0 || activeStats.leadingCount > 0) && (
              <div className="pt-2.5 border-t border-[#B4C232]/40 flex flex-wrap items-center justify-between gap-2 text-xs text-[#1E5941]">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Award className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    {activeStats.wonCount > 0 ? `${activeStats.wonCount} toegewezen · ` : ''}
                    {activeStats.leadingCount > 0 ? `${activeStats.leadingCount} hoogste bod · ` : ''}
                    <span className="font-mono font-bold">{formatEuro(activeStats.total)}</span>
                  </span>
                </span>
                {onNavigateFavorites && (
                  <button
                    type="button"
                    onClick={onNavigateFavorites}
                    className="font-bold underline hover:text-[#19706D] cursor-pointer"
                  >
                    Bekijk bij Favorieten
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Tab-keuze: Nieuwe inschrijving vs. Al ingeschreven */}
        <div className="mt-5 grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#F7F7F7] border border-[#E5E5E5]">
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`min-h-[40px] px-3 py-1.5 rounded-[10px] text-xs font-bold transition-colors cursor-pointer ${
              mode === 'register'
                ? 'bg-white text-[#19706D] shadow-xs border border-[#E5E5E5]'
                : 'text-[#5D6C7B] hover:text-[#363E49]'
            }`}
          >
            Nieuwe bieder inschrijven
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
              setInfoNotice(null);
            }}
            className={`min-h-[40px] px-3 py-1.5 rounded-[10px] text-xs font-bold transition-colors cursor-pointer ${
              mode === 'login'
                ? 'bg-white text-[#19706D] shadow-xs border border-[#E5E5E5]'
                : 'text-[#5D6C7B] hover:text-[#363E49]'
            }`}
          >
            Al ingeschreven? Aanmelden
          </button>
        </div>

        {infoNotice && (
          <div className="mt-4 p-3.5 rounded-xl bg-[#F0F3E1] border border-[#B4C232]/60 text-xs font-semibold text-[#1E5941] leading-relaxed">
            {infoNotice}
          </div>
        )}

        {mode === 'login' ? (
          <form onSubmit={handleActivateExisting} className="mt-5 space-y-4">
            <div className="p-3.5 rounded-xl bg-[#DEE9EC]/50 border border-[#DEE9EC] flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-[#19706D] shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-xs text-[#363E49] leading-relaxed">
                Heb je jezelf al ingeschreven of al een bod laten registreren aan de Bieddesk? Vul jouw naam of e-mailadres in om verder te bieden.
              </p>
            </div>

            <div>
              <label htmlFor="existing-bidder-name" className="block text-xs font-bold text-[#363E49] mb-1.5">
                Naam of e-mailadres *
              </label>
              <input
                id="existing-bidder-name"
                type="text"
                required
                value={existingInput}
                onChange={(e) => setExistingInput(e.target.value)}
                placeholder="bv. Jan Peeters of naam@voorbeeld.be"
                className="w-full min-h-[46px] px-3.5 py-2 text-base font-semibold rounded-[12px] border border-[#E5E5E5] bg-white text-[#363E49] focus:outline-none focus:border-[#19706D]"
              />
            </div>

            {error && (
              <p className="text-xs font-semibold text-[#923636] bg-[#923636]/10 border border-[#923636]/30 rounded-xl px-3.5 py-2.5">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] px-5 py-3 rounded-[12px] bg-[#19706D] text-white hover:bg-[#1E5941] text-sm font-bold cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Controleren...' : 'Aanmelden om te bieden'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSubmitRegistration} className="mt-5 space-y-4">
            <div className="p-3.5 rounded-xl bg-[#DEE9EC]/50 border border-[#DEE9EC] flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-[#19706D] shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-xs text-[#363E49] leading-relaxed">
                Registreer eenmalig op jouw naam om rechtstreeks een bod uit te brengen in de stille veiling.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="bidder-name" className="block text-xs font-bold text-[#363E49] mb-1.5">
                  Naam (voor- en achternaam) *
                </label>
                <input
                  id="bidder-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="bv. Jan Peeters"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm font-semibold rounded-[12px] border border-[#E5E5E5] bg-white text-[#363E49] focus:outline-none focus:border-[#19706D]"
                />
              </div>

              <div>
                <label htmlFor="bidder-email" className="block text-xs font-bold text-[#363E49] mb-1.5">
                  E-mailadres *
                </label>
                <input
                  id="bidder-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="naam@voorbeeld.be"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-[12px] border border-[#E5E5E5] bg-white text-[#363E49] focus:outline-none focus:border-[#19706D]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="bidder-phone" className="block text-xs font-bold text-[#363E49] mb-1.5">
                Telefoonnummer *
              </label>
              <input
                id="bidder-phone"
                type="tel"
                required
                autoComplete="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="bv. +32 470 12 34 56"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-[12px] border border-[#E5E5E5] bg-white text-[#363E49] focus:outline-none focus:border-[#19706D]"
              />
            </div>

            <div className="space-y-4">
              <div>
                <label htmlFor="bidder-street" className="block text-xs font-bold text-[#363E49] mb-1.5">
                  Adres (straat en huisnummer) *
                </label>
                <input
                  id="bidder-street"
                  type="text"
                  required
                  autoComplete="street-address"
                  value={street}
                  onChange={(e) => setStreet(e.target.value)}
                  placeholder="bv. Bondgenotenlaan 120"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-[12px] border border-[#E5E5E5] bg-white text-[#363E49] focus:outline-none focus:border-[#19706D]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="bidder-postal" className="block text-xs font-bold text-[#363E49] mb-1.5">
                    Postcode *
                  </label>
                  <input
                    id="bidder-postal"
                    type="text"
                    required
                    autoComplete="postal-code"
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    placeholder="bv. 3000"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono rounded-[12px] border border-[#E5E5E5] bg-white text-[#363E49] focus:outline-none focus:border-[#19706D]"
                  />
                </div>
                <div>
                  <label htmlFor="bidder-city" className="block text-xs font-bold text-[#363E49] mb-1.5">
                    Gemeente / Stad *
                  </label>
                  <input
                    id="bidder-city"
                    type="text"
                    required
                    autoComplete="address-level2"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="bv. Leuven"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-[12px] border border-[#E5E5E5] bg-white text-[#363E49] focus:outline-none focus:border-[#19706D]"
                  />
                </div>
                <div>
                  <label htmlFor="bidder-country" className="block text-xs font-bold text-[#363E49] mb-1.5">
                    Land *
                  </label>
                  <input
                    id="bidder-country"
                    type="text"
                    required
                    autoComplete="country-name"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="België"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-[12px] border border-[#E5E5E5] bg-white text-[#363E49] focus:outline-none focus:border-[#19706D]"
                  />
                </div>
              </div>
            </div>

            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowBillingFields((v) => !v)}
                className="text-xs font-bold text-[#19706D] hover:underline cursor-pointer"
              >
                {showBillingFields
                  ? '− Verberg bedrijfsgegevens (optioneel)'
                  : '+ Bedrijfsnaam of btw-nummer toevoegen (optioneel)'}
              </button>
            </div>

            {showBillingFields && (
              <div className="space-y-4 p-4 rounded-xl bg-[#F7F7F7] border border-[#E5E5E5]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="bidder-company" className="block text-xs font-bold text-[#363E49] mb-1.5">
                      Bedrijfsnaam / Organisatie
                    </label>
                    <input
                      id="bidder-company"
                      type="text"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="bv. Studio Leuven bv"
                      className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-[12px] border border-[#E5E5E5] bg-white text-[#363E49] focus:outline-none focus:border-[#19706D]"
                    />
                  </div>

                  <div>
                    <label htmlFor="bidder-vat" className="block text-xs font-bold text-[#363E49] mb-1.5">
                      BTW-nummer
                    </label>
                    <input
                      id="bidder-vat"
                      type="text"
                      value={vatNumber}
                      onChange={(e) => setVatNumber(e.target.value)}
                      placeholder="BE 0544.963.123"
                      className="w-full min-h-[42px] px-3.5 py-2 text-sm font-mono font-semibold rounded-[12px] border border-[#E5E5E5] bg-white text-[#363E49] focus:outline-none focus:border-[#19706D]"
                    />
                  </div>
                </div>
              </div>
            )}

            {error && (
              <p className="text-xs font-semibold text-[#923636] bg-[#923636]/10 border border-[#923636]/30 rounded-xl px-3.5 py-2.5">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] px-5 py-3 text-sm font-bold rounded-[12px] bg-[#3C7F90] text-white hover:bg-[#19706D] transition-colors disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Inschrijven...' : 'Inschrijven en bieden'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
