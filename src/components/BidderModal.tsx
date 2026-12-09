import React, { useMemo, useState } from 'react';
import { Award, ShieldCheck, X } from 'lucide-react';
import { useAuction } from '../context/AuctionContext';
import { formatEuro, normalizePersonName, normalizeVatNumber } from '../utils/format';

interface BidderModalProps {
  open: boolean;
  onClose: () => void;
  onNavigateFavorites?: () => void;
  onNavigateMyBids?: () => void;
  onOpenPrivacy?: () => void;
}

export function BidderModal({
  open,
  onClose,
  onNavigateFavorites,
  onNavigateMyBids,
  onOpenPrivacy,
}: BidderModalProps) {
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
  const [pinCode, setPinCode] = useState('');
  const [existingName, setExistingName] = useState('');
  const [existingPin, setExistingPin] = useState('');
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

    const trimmedPin = pinCode.trim();
    if (!/^\d{4}$/.test(trimmedPin)) {
      setError('Kies een persoonlijke 4-cijferige code (precies 4 cijfers, bv. 4821).');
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
        pin: trimmedPin,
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
      setPinCode('');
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

    const normalized = normalizePersonName(existingName);
    const trimmedPin = existingPin.trim();
    if (!normalized) {
      setError('Vul jouw voor- en achternaam in.');
      return;
    }
    if (!/^\d{4}$/.test(trimmedPin)) {
      setError('Vul jouw 4-cijferige code in (precies 4 cijfers).');
      return;
    }

    setSubmitting(true);
    try {
      await loginExistingBidder(normalized, trimmedPin);
      setExistingName('');
      setExistingPin('');
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Aanmelden mislukt.';
      if (msg.startsWith('INVALID_PIN:')) {
        setError(`De opgegeven 4-cijferige code voor "${normalized}" klopt niet. Probeer opnieuw.`);
      } else if (msg.startsWith('NO_PIN_SET:')) {
        const matchedName = msg.slice('NO_PIN_SET:'.length) || normalized;
        setName(matchedName);
        setPinCode(trimmedPin);
        setMode('register');
        setInfoNotice(
          `De naam "${matchedName}" is al gekend (bv. via de Bieddesk), maar er was nog geen 4-cijferige code ingesteld. Vul je contactgegevens en je nieuwe 4-cijferige code in om je account te activeren.`
        );
      } else if (msg.startsWith('NOT_FOUND:')) {
        setName(normalized);
        setPinCode(trimmedPin);
        setMode('register');
        setInfoNotice(
          `We vonden nog geen inschrijving op naam van "${normalized}". Schrijf je hieronder eenmalig in.`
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
      <div className="w-full sm:max-w-xl bg-white border border-[#E5E5E5] rounded-t-2xl sm:rounded-2xl p-6 sm:p-8 pb-[calc(1.5rem+env(safe-area-inset-bottom))] max-h-[92vh] overflow-y-auto shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#E5E5E5] pb-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-[#19706D]">
              Leuven 2030 · Veiling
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
                <div className="flex flex-wrap items-center gap-3">
                  {onNavigateMyBids && (
                    <button
                      type="button"
                      onClick={onNavigateMyBids}
                      className="font-bold underline hover:text-[#19706D] cursor-pointer"
                    >
                      Mijn biedingen
                    </button>
                  )}
                  {onNavigateFavorites && (
                    <button
                      type="button"
                      onClick={onNavigateFavorites}
                      className="font-bold underline hover:text-[#19706D] cursor-pointer"
                    >
                      Favorieten
                    </button>
                  )}
                </div>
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
              <div className="text-xs text-[#363E49] leading-relaxed space-y-1">
                <p>
                  Vul <strong>je voor- en achternaam én jouw persoonlijke 4-cijferige code</strong> in waarmee je je hebt ingeschreven. Zo beschermen we jouw account en haal je al jouw biedingen meteen op.
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="existing-bidder-name" className="block text-xs font-bold text-[#363E49] mb-1.5">
                Voor- en achternaam *
              </label>
              <input
                id="existing-bidder-name"
                type="text"
                required
                autoComplete="name"
                value={existingName}
                onChange={(e) => setExistingName(e.target.value)}
                placeholder="bv. Jan Peeters"
                className="w-full min-h-[46px] px-3.5 py-2 text-base font-semibold rounded-[12px] border border-[#E5E5E5] bg-white text-[#363E49] focus:outline-none focus:border-[#19706D]"
              />
            </div>

            <div>
              <label htmlFor="existing-bidder-pin" className="block text-xs font-bold text-[#363E49] mb-1.5">
                Persoonlijke 4-cijferige code *
              </label>
              <input
                id="existing-bidder-pin"
                type="text"
                inputMode="numeric"
                pattern="\d{4}"
                maxLength={4}
                required
                autoComplete="one-time-code"
                value={existingPin}
                onChange={(e) => setExistingPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                className="w-full min-h-[46px] px-3.5 py-2 text-lg font-mono font-bold tracking-[0.35em] rounded-[12px] border border-[#E5E5E5] bg-white text-[#363E49] focus:outline-none focus:border-[#19706D]"
              />
              <p className="text-[11px] text-[#5D6C7B] mt-1">
                De 4 cijfers die je bij jouw inschrijving hebt gekozen.
              </p>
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
              <div className="text-xs text-[#363E49] leading-relaxed space-y-1">
                <p className="font-bold text-[#19706D]">Hoe werkt aanmelden en bieden?</p>
                <p>
                  1. Schrijf je eenmalig in met je contactgegevens en kies een <strong>4-cijferige code</strong>.
                  <br />
                  2. Je blijft op dit toestel aangemeld en kan bij elk kunstwerk direct een bod bevestigen.
                  <br />
                  3. Op een ander toestel meld je je snel opnieuw aan met jouw naam en 4-cijferige code.
                </p>
              </div>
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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

              <div>
                <label htmlFor="bidder-pin" className="block text-xs font-bold text-[#363E49] mb-1.5">
                  Persoonlijke 4-cijferige code *
                </label>
                <input
                  id="bidder-pin"
                  type="text"
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  required
                  autoComplete="one-time-code"
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="bv. 4821"
                  className="w-full min-h-[44px] px-3.5 py-2 text-base font-mono font-bold tracking-[0.25em] rounded-[12px] border border-[#E5E5E5] bg-white text-[#363E49] focus:outline-none focus:border-[#19706D]"
                />
                <p className="text-[11px] text-[#5D6C7B] mt-1">
                  Om later op een ander toestel opnieuw aan te melden.
                </p>
              </div>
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

            <p className="text-[11px] text-[#5D6C7B] leading-relaxed text-center">
              Jouw gegevens worden uitsluitend gebruikt voor de veiling en facturatie door Leuven 2030.{' '}
              {onOpenPrivacy && (
                <button
                  type="button"
                  onClick={onOpenPrivacy}
                  className="font-bold text-[#19706D] underline hover:text-[#1E5941] cursor-pointer"
                >
                  Lees de privacyverklaring (GDPR)
                </button>
              )}
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
