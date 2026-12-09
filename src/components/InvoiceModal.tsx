import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Artwork,
  BidderBillingProfile,
  InvoiceOrganizerSettings,
  InvoiceVatMode,
} from '../types/auction';
import {
  formatDateBelgian,
  formatEuro,
  formatEuroExact,
  normalizeVatNumber,
} from '../utils/format';
import {
  computeInvoiceTotals,
  downloadInvoicePdf,
  GDPR_INVOICE_NOTICE,
  generateSepaQrDataUrl,
  type InvoiceBuyerDetails,
  type InvoiceDocumentData,
  type InvoiceLineItem,
  type InvoicePaymentStatus,
  type InvoicePaymentTerm,
} from '../utils/invoicePdf';

interface InvoiceModalProps {
  open: boolean;
  onClose: () => void;
  bidder: BidderBillingProfile;
  wonArtworks: Artwork[];
  allArtworks: Artwork[];
  allBidders?: BidderBillingProfile[];
  wonLotsByBidder?: Map<string, Artwork[]>;
  organizerSettings: InvoiceOrganizerSettings;
  defaultInvoiceNumber: string;
  onSaveBuyerProfile?: (
    bidderNumber: string,
    payload: Partial<BidderBillingProfile>
  ) => Promise<BidderBillingProfile>;
}

function toIsoDateInput(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseIsoDateLocal(isoDate: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    const [y, m, d] = isoDate.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const parsed = new Date(isoDate);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function artworkToLineItem(lot: Artwork): InvoiceLineItem {
  const unitPrice = lot.currentBid > 0 ? lot.currentBid : lot.startingBid;
  const artistPart = lot.title ? `${lot.artist} · ` : '';
  const detailParts = [lot.medium, lot.dimensions].filter(Boolean).join(' · ');
  return {
    id: `lot-${lot.id}`,
    artworkId: lot.id,
    title: lot.title || lot.artist,
    subtitle: `${artistPart}${detailParts}`.trim(),
    quantity: 1,
    unitPrice,
  };
}

function profileToBuyer(profile: BidderBillingProfile): InvoiceBuyerDetails {
  return {
    bidderNumber: profile.bidderNumber,
    name: profile.name || profile.bidderNumber,
    companyName: profile.companyName || '',
    street: profile.street || '',
    postalCode: profile.postalCode || '',
    city: profile.city || '',
    country: profile.country || 'België',
    vatNumber: profile.vatNumber || '',
    email: profile.email || '',
    phone: profile.phone || '',
  };
}

export function InvoiceModal({
  open,
  onClose,
  bidder,
  wonArtworks,
  allArtworks,
  allBidders = [],
  wonLotsByBidder,
  organizerSettings,
  defaultInvoiceNumber,
  onSaveBuyerProfile,
}: InvoiceModalProps) {
  const todayIso = useMemo(() => toIsoDateInput(new Date()), []);

  const [invoiceNumber, setInvoiceNumber] = useState(defaultInvoiceNumber);
  const [issueDate, setIssueDate] = useState(todayIso);
  const [dueDate, setDueDate] = useState(todayIso);
  const [paymentTerm, setPaymentTerm] = useState<InvoicePaymentTerm>('op_zicht');
  const [paymentStatus, setPaymentStatus] = useState<InvoicePaymentStatus>('unpaid');
  const [vatMode, setVatMode] = useState<InvoiceVatMode>(organizerSettings.vatMode);
  const [buyer, setBuyer] = useState<InvoiceBuyerDetails>(() => profileToBuyer(bidder));
  const [items, setItems] = useState<InvoiceLineItem[]>(() =>
    wonArtworks.map(artworkToLineItem)
  );
  const [referenceText, setReferenceText] = useState(
    `${defaultInvoiceNumber} · ${bidder.name || bidder.bidderNumber}`
  );
  const [notes, setNotes] = useState(
    'Bedankt voor uw aankoop ten voordele van het Leuvens Klimaatfonds. Afhaling in overleg met Leuven 2030.'
  );
  // GDPR dataminimalisatie: telefoonnummer standaard niet op factuur
  const [showEmailOnInvoice, setShowEmailOnInvoice] = useState(true);
  const [showPhoneOnInvoice, setShowPhoneOnInvoice] = useState(false);

  const [selectedAddArtworkId, setSelectedAddArtworkId] = useState('');
  const [qrPreviewUrl, setQrPreviewUrl] = useState<string | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadSuccessName, setDownloadSuccessName] = useState<string | null>(null);
  const [savingBuyer, setSavingBuyer] = useState(false);
  const [buyerSavedMsg, setBuyerSavedMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setInvoiceNumber(defaultInvoiceNumber);
    setIssueDate(todayIso);
    setDueDate(todayIso);
    setPaymentTerm('op_zicht');
    setPaymentStatus('unpaid');
    setVatMode(organizerSettings.vatMode);
    setBuyer(profileToBuyer(bidder));
    setItems(wonArtworks.map(artworkToLineItem));
    setReferenceText(`${defaultInvoiceNumber} · ${bidder.name || bidder.bidderNumber}`);
    setDownloadSuccessName(null);
    setBuyerSavedMsg(null);
    setActionError(null);
  }, [
    open,
    bidder,
    wonArtworks,
    organizerSettings.vatMode,
    defaultInvoiceNumber,
    todayIso,
  ]);

  const includedArtworkIds = useMemo(
    () => new Set(items.map((item) => item.artworkId).filter(Boolean)),
    [items]
  );

  const availableArtworksToAdd = useMemo(() => {
    return allArtworks
      .filter((lot) => !includedArtworkIds.has(lot.id))
      .sort((a, b) => a.lotNumber - b.lotNumber);
  }, [allArtworks, includedArtworkIds]);

  useEffect(() => {
    if (availableArtworksToAdd.length > 0 && !availableArtworksToAdd.some((a) => a.id === selectedAddArtworkId)) {
      setSelectedAddArtworkId(availableArtworksToAdd[0].id);
    } else if (availableArtworksToAdd.length === 0) {
      setSelectedAddArtworkId('');
    }
  }, [availableArtworksToAdd, selectedAddArtworkId]);

  const { vatInfo, subtotal, vatAmount, totalAmount } = useMemo(
    () => computeInvoiceTotals(items, vatMode),
    [items, vatMode]
  );

  const documentData: InvoiceDocumentData = useMemo(
    () => ({
      invoiceNumber,
      issueDate,
      dueDate,
      paymentTerm,
      paymentStatus,
      vatMode,
      organizer: organizerSettings,
      buyer,
      showEmailOnInvoice,
      showPhoneOnInvoice,
      referenceText,
      notes,
      items,
    }),
    [
      invoiceNumber,
      issueDate,
      dueDate,
      paymentTerm,
      paymentStatus,
      vatMode,
      organizerSettings,
      buyer,
      showEmailOnInvoice,
      showPhoneOnInvoice,
      referenceText,
      notes,
      items,
    ]
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void generateSepaQrDataUrl(documentData, totalAmount).then((url) => {
      if (!cancelled) setQrPreviewUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [open, documentData, totalAmount]);

  if (!open) return null;

  const selectedBidderWonLots =
    wonLotsByBidder?.get(buyer.bidderNumber) ??
    (buyer.bidderNumber === bidder.bidderNumber ? wonArtworks : []);
  const missingWonLots = selectedBidderWonLots.filter(
    (lot) => !includedArtworkIds.has(lot.id)
  );

  const handleSelectBuyerFromDropdown = (bidderNumber: string) => {
    const match = allBidders.find((b) => b.bidderNumber === bidderNumber);
    if (!match) return;
    const nextBuyer = profileToBuyer(match);
    setBuyer(nextBuyer);
    const matchLots = wonLotsByBidder?.get(match.bidderNumber) ?? [];
    if (matchLots.length > 0) {
      setItems(matchLots.map(artworkToLineItem));
    }
    setReferenceText(`${invoiceNumber} · ${nextBuyer.name || nextBuyer.bidderNumber}`);
    setBuyerSavedMsg(null);
    setActionError(null);
  };

  const handleAddArtworkLine = () => {
    if (!selectedAddArtworkId) return;
    const lot = allArtworks.find((a) => a.id === selectedAddArtworkId);
    if (!lot) return;
    setItems((prev) => [...prev, artworkToLineItem(lot)]);
  };

  const handleLoadMissingWonLots = () => {
    if (missingWonLots.length === 0) return;
    setItems((prev) => [...prev, ...missingWonLots.map(artworkToLineItem)]);
  };

  const handleAddCustomLine = () => {
    setItems((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: 'Extra kunstwerk / dienst',
        subtitle: 'Art for Climate — Leuven 2030',
        quantity: 1,
        unitPrice: 100,
      },
    ]);
  };

  const handleUpdateItem = (id: string, patch: Partial<InvoiceLineItem>) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSaveBuyerChanges = async () => {
    if (!onSaveBuyerProfile || !buyer.bidderNumber) return;
    setActionError(null);
    setBuyerSavedMsg(null);
    let normalizedVat = '';
    if (buyer.vatNumber.trim()) {
      const parsed = normalizeVatNumber(buyer.vatNumber);
      if (!parsed) {
        setActionError('Ongeldig btw-nummer (bv. BE 0544.963.123).');
        return;
      }
      normalizedVat = parsed;
    }
    setSavingBuyer(true);
    try {
      const updated = await onSaveBuyerProfile(buyer.bidderNumber, {
        name: buyer.name.trim() || buyer.bidderNumber,
        companyName: buyer.companyName.trim(),
        vatNumber: normalizedVat,
        street: buyer.street.trim(),
        postalCode: buyer.postalCode.trim(),
        city: buyer.city.trim(),
        country: buyer.country.trim() || 'België',
      });
      setBuyer((prev) => ({ ...prev, vatNumber: updated.vatNumber }));
      setBuyerSavedMsg('Kopersgegevens bewaard.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Opslaan mislukt.');
    } finally {
      setSavingBuyer(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (items.length === 0) {
      setActionError('Voeg minstens één kunstwerk of factuurregel toe voordat je de PDF downloadt.');
      return;
    }
    setActionError(null);
    setDownloadSuccessName(null);
    setDownloadingPdf(true);
    try {
      const savedFileName = await downloadInvoicePdf(documentData);
      setDownloadSuccessName(savedFileName);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'PDF aanmaken mislukt.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const issueDateDisplay = formatDateBelgian(parseIsoDateLocal(issueDate));
  const dueDateDisplay = formatDateBelgian(parseIsoDateLocal(dueDate));

  const isOnSight = paymentTerm === 'op_zicht' || dueDate <= issueDate;

  const handleIssueDateChange = (nextIssue: string) => {
    setIssueDate(nextIssue);
    if (paymentTerm === 'op_zicht') {
      setDueDate(nextIssue);
    } else if (paymentTerm === '14_days') {
      const d = parseIsoDateLocal(nextIssue);
      d.setDate(d.getDate() + 14);
      setDueDate(toIsoDateInput(d));
    } else if (paymentTerm === '30_days') {
      const d = parseIsoDateLocal(nextIssue);
      d.setDate(d.getDate() + 30);
      setDueDate(toIsoDateInput(d));
    }
  };

  const handlePaymentTermChange = (nextTerm: InvoicePaymentTerm) => {
    setPaymentTerm(nextTerm);
    const base = parseIsoDateLocal(issueDate);
    if (nextTerm === 'op_zicht') {
      setDueDate(issueDate);
    } else if (nextTerm === '14_days') {
      base.setDate(base.getDate() + 14);
      setDueDate(toIsoDateInput(base));
    } else if (nextTerm === '30_days') {
      base.setDate(base.getDate() + 30);
      setDueDate(toIsoDateInput(base));
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#363E49]/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Factuur ${invoiceNumber}`}
    >
      <div className="w-full max-w-[1360px] h-full sm:h-[94vh] bg-white sm:rounded-2xl border border-[#E5E5E5] shadow-2xl flex flex-col overflow-hidden">
        {/* Top SaaS Bar */}
        <div className="bg-white border-b border-[#E5E5E5] px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#DEE9EC] text-[#19706D] flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-semibold text-[#5D6C7B]">
                <span>Beheer</span>
                <span>/</span>
                <span>Facturatie</span>
                <span>/</span>
                <span className="text-[#19706D] font-bold">Factuur</span>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 mt-0.5">
                <h2 className="font-display text-lg font-bold text-[#363E49] truncate">
                  {invoiceNumber || 'Nieuwe factuur'}
                </h2>
                <span className="font-mono text-sm font-bold text-[#19706D] tabular-nums">
                  {formatEuroExact(totalAmount)}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                    paymentStatus === 'paid'
                      ? 'bg-[#F0F3E1] text-[#1E5941] border border-[#B4C232]/60'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  {paymentStatus === 'paid' ? 'Betaald' : 'Openstaand'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {downloadSuccessName && (
              <span className="hidden md:inline-flex items-center gap-1.5 text-xs font-bold text-[#1E5941] bg-[#F0F3E1] border border-[#B4C232]/60 px-3 py-1.5 rounded-lg">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{downloadSuccessName} gedownload</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={downloadingPdf}
              className="min-h-[42px] px-4 sm:px-5 py-2 rounded-[10px] bg-[#19706D] hover:bg-[#1E5941] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 transition-colors"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>{downloadingPdf ? 'PDF wordt aangemaakt...' : 'Download PDF'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Sluit factuur"
              className="min-h-[42px] min-w-[42px] rounded-[10px] border border-[#E5E5E5] bg-white text-[#5D6C7B] hover:text-[#363E49] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Two-Pane Factuur Workspace */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[430px_minmax(0,1fr)] overflow-hidden">
          {/* LEFT: Factuur Composer */}
          <div className="bg-[#F7F7F7] border-b lg:border-b-0 lg:border-r border-[#E5E5E5] p-4 sm:p-5 overflow-y-auto space-y-5">
            {actionError && (
              <div className="p-3 rounded-xl border border-[#923636]/40 bg-red-50 text-xs font-semibold text-[#923636]">
                {actionError}
              </div>
            )}

            {/* 1. Koper & Factuuradres */}
            <section className="bg-white border border-[#E5E5E5] rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#19706D]">
                  1. Koper &amp; Factuurgegevens
                </h3>
                {onSaveBuyerProfile && buyer.bidderNumber && (
                  <button
                    type="button"
                    onClick={() => void handleSaveBuyerChanges()}
                    disabled={savingBuyer}
                    className="min-h-[30px] px-2.5 py-1 rounded-lg border border-[#E5E5E5] hover:border-[#19706D] text-[11px] font-bold text-[#363E49] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Save className="w-3 h-3" aria-hidden="true" />
                    <span>{savingBuyer ? 'Bewaren...' : 'Bewaar profiel'}</span>
                  </button>
                )}
              </div>

              {buyerSavedMsg && (
                <p className="text-[11px] font-bold text-[#1E5941] bg-[#F0F3E1] px-2.5 py-1.5 rounded-lg">
                  {buyerSavedMsg}
                </p>
              )}

              {allBidders.length > 0 && (
                <div>
                  <label
                    htmlFor="qf-buyer-select"
                    className="block text-[11px] font-bold text-[#5D6C7B] mb-1"
                  >
                    Selecteer ingeschreven bieder / koper
                  </label>
                  <select
                    id="qf-buyer-select"
                    value={buyer.bidderNumber}
                    onChange={(e) => handleSelectBuyerFromDropdown(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 py-1.5 rounded-[8px] border border-[#E5E5E5] bg-white text-xs font-semibold text-[#363E49]"
                  >
                    {allBidders.map((b) => {
                      const count = wonLotsByBidder?.get(b.bidderNumber)?.length ?? 0;
                      return (
                        <option key={b.bidderNumber} value={b.bidderNumber}>
                          {b.companyName ? `${b.companyName} — ${b.name}` : b.name}
                          {count > 0 ? ` (${count} ${count === 1 ? 'werk' : 'werken'})` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-[#5D6C7B] mb-1">
                    Naam koper
                  </label>
                  <input
                    type="text"
                    value={buyer.name}
                    onChange={(e) => setBuyer({ ...buyer, name: e.target.value })}
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-[8px] border border-[#E5E5E5] text-xs text-[#363E49]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#5D6C7B] mb-1">
                    Bedrijfsnaam (optioneel)
                  </label>
                  <input
                    type="text"
                    value={buyer.companyName}
                    onChange={(e) => setBuyer({ ...buyer, companyName: e.target.value })}
                    placeholder="Indien vennootschap / organisatie"
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-[8px] border border-[#E5E5E5] text-xs text-[#363E49]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-[#5D6C7B] mb-1">
                    BTW-nummer (optioneel)
                  </label>
                  <input
                    type="text"
                    value={buyer.vatNumber}
                    onChange={(e) => setBuyer({ ...buyer, vatNumber: e.target.value })}
                    placeholder="BE 0544.963.123"
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-[8px] border border-[#E5E5E5] font-mono text-xs text-[#363E49]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#5D6C7B] mb-1">
                    Straat en huisnummer
                  </label>
                  <input
                    type="text"
                    value={buyer.street}
                    onChange={(e) => setBuyer({ ...buyer, street: e.target.value })}
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-[8px] border border-[#E5E5E5] text-xs text-[#363E49]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-[#5D6C7B] mb-1">
                    Postcode
                  </label>
                  <input
                    type="text"
                    value={buyer.postalCode}
                    onChange={(e) => setBuyer({ ...buyer, postalCode: e.target.value })}
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-[8px] border border-[#E5E5E5] font-mono text-xs text-[#363E49]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#5D6C7B] mb-1">
                    Gemeente
                  </label>
                  <input
                    type="text"
                    value={buyer.city}
                    onChange={(e) => setBuyer({ ...buyer, city: e.target.value })}
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-[8px] border border-[#E5E5E5] text-xs text-[#363E49]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#5D6C7B] mb-1">
                    Land
                  </label>
                  <input
                    type="text"
                    value={buyer.country}
                    onChange={(e) => setBuyer({ ...buyer, country: e.target.value })}
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-[8px] border border-[#E5E5E5] text-xs text-[#363E49]"
                  />
                </div>
              </div>
            </section>

            {/* 2. Factuurparameters */}
            <section className="bg-white border border-[#E5E5E5] rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#19706D]">
                2. Factuurdetails &amp; BTW
              </h3>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="qf-invoice-num" className="block text-[11px] font-bold text-[#5D6C7B] mb-1">
                    Factuurnummer
                  </label>
                  <input
                    id="qf-invoice-num"
                    type="text"
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-[8px] border border-[#E5E5E5] font-mono text-xs font-bold text-[#363E49]"
                  />
                </div>
                <div>
                  <label htmlFor="qf-status" className="block text-[11px] font-bold text-[#5D6C7B] mb-1">
                    Betaalstatus
                  </label>
                  <select
                    id="qf-status"
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value as InvoicePaymentStatus)}
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-[8px] border border-[#E5E5E5] bg-white text-xs font-semibold text-[#363E49]"
                  >
                    <option value="unpaid">Openstaand (te betalen)</option>
                    <option value="paid">Betaald (voldaan)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="qf-issue-date" className="block text-[11px] font-bold text-[#5D6C7B] mb-1">
                    Factuurdatum
                  </label>
                  <input
                    id="qf-issue-date"
                    type="date"
                    value={issueDate}
                    onChange={(e) => handleIssueDateChange(e.target.value)}
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-[8px] border border-[#E5E5E5] font-mono text-xs text-[#363E49]"
                  />
                </div>
                <div>
                  <label htmlFor="qf-payment-term" className="block text-[11px] font-bold text-[#5D6C7B] mb-1">
                    Betaaltermijn
                  </label>
                  <select
                    id="qf-payment-term"
                    value={paymentTerm}
                    onChange={(e) => handlePaymentTermChange(e.target.value as InvoicePaymentTerm)}
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-[8px] border border-[#E5E5E5] bg-white text-xs font-semibold text-[#363E49]"
                  >
                    <option value="op_zicht">Op zicht (direct te betalen)</option>
                    <option value="14_days">Binnen 14 dagen</option>
                    <option value="30_days">Binnen 30 dagen</option>
                    <option value="custom">Aangepaste vervaldatum</option>
                  </select>
                </div>
              </div>

              {paymentTerm !== 'op_zicht' && (
                <div>
                  <label htmlFor="qf-due-date" className="block text-[11px] font-bold text-[#5D6C7B] mb-1">
                    Vervaldatum
                  </label>
                  <input
                    id="qf-due-date"
                    type="date"
                    value={dueDate}
                    onChange={(e) => {
                      setPaymentTerm('custom');
                      setDueDate(e.target.value);
                    }}
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-[8px] border border-[#E5E5E5] font-mono text-xs text-[#363E49]"
                  />
                </div>
              )}

              <div>
                <label htmlFor="qf-vat-mode" className="block text-[11px] font-bold text-[#5D6C7B] mb-1">
                  Belgisch btw-stelsel
                </label>
                <select
                  id="qf-vat-mode"
                  value={vatMode}
                  onChange={(e) => setVatMode(e.target.value as InvoiceVatMode)}
                  className="w-full min-h-[36px] px-2.5 py-1.5 rounded-[8px] border border-[#E5E5E5] bg-white text-xs font-semibold text-[#363E49]"
                >
                  <option value="exempt_charity">Vrijgesteld (art. 44 §2, 12° W.BTW — vzw)</option>
                  <option value="vat_6">6% btw (kunstvoorwerpen KB nr. 20)</option>
                  <option value="vat_21">21% btw (standaardtarief)</option>
                </select>
              </div>
            </section>

            {/* 3. Kunstwerken & Meerdere werken samenvoegen */}
            <section className="bg-white border border-[#E5E5E5] rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#19706D]">
                  3. Kunstwerken &amp; Regels ({items.length})
                </h3>
                {missingWonLots.length > 0 && (
                  <button
                    type="button"
                    onClick={handleLoadMissingWonLots}
                    className="min-h-[28px] px-2.5 py-1 rounded-lg bg-[#F0F3E1] border border-[#B4C232]/70 text-[#1E5941] text-[11px] font-bold cursor-pointer whitespace-nowrap"
                  >
                    + Gewonnen werken ({missingWonLots.length})
                  </button>
                )}
              </div>

              {items.length === 0 ? (
                <p className="text-xs text-[#5D6C7B] bg-[#F7F7F7] rounded-lg p-3">
                  Nog geen kunstwerken geselecteerd. Kies hieronder een werk uit de catalogus om toe te voegen.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {items.map((item) => (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-lg border border-[#E5E5E5] bg-[#F7F7F7]/60 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <input
                          type="text"
                          value={item.title}
                          onChange={(e) => handleUpdateItem(item.id, { title: e.target.value })}
                          aria-label="Titel kunstwerk of regel"
                          className="flex-1 min-h-[32px] px-2 py-1 rounded-md border border-[#E5E5E5] bg-white text-xs font-bold text-[#363E49]"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          aria-label={`Verwijder ${item.title}`}
                          className="min-h-[32px] min-w-[32px] rounded-md border border-[#E5E5E5] bg-white text-[#923636] hover:border-[#923636] flex items-center justify-center cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={item.subtitle}
                        onChange={(e) => handleUpdateItem(item.id, { subtitle: e.target.value })}
                        placeholder="Kunstenaar · techniek · afmetingen"
                        aria-label="Omschrijving detail"
                        className="w-full min-h-[30px] px-2 py-1 rounded-md border border-[#E5E5E5] bg-white text-[11px] text-[#5D6C7B]"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-[#5D6C7B] mb-0.5">
                            Aantal
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={item.quantity}
                            onChange={(e) =>
                              handleUpdateItem(item.id, {
                                quantity: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            className="w-full min-h-[32px] px-2 py-1 rounded-md border border-[#E5E5E5] bg-white font-mono text-xs text-[#363E49] tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#5D6C7B] mb-0.5">
                            Bedrag excl. btw (€)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="1"
                            value={item.unitPrice}
                            onChange={(e) =>
                              handleUpdateItem(item.id, {
                                unitPrice: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full min-h-[32px] px-2 py-1 rounded-md border border-[#E5E5E5] bg-white font-mono text-xs font-bold text-[#363E49] tabular-nums"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Extra kunstwerk uit catalogus toevoegen */}
              <div className="pt-2 border-t border-[#E5E5E5] space-y-2">
                <label htmlFor="qf-add-artwork" className="block text-[11px] font-bold text-[#5D6C7B]">
                  Extra kunstwerk toevoegen aan deze factuur
                </label>
                <div className="flex gap-2">
                  <select
                    id="qf-add-artwork"
                    value={selectedAddArtworkId}
                    onChange={(e) => setSelectedAddArtworkId(e.target.value)}
                    disabled={availableArtworksToAdd.length === 0}
                    className="flex-1 min-w-0 min-h-[36px] px-2.5 py-1.5 rounded-[8px] border border-[#E5E5E5] bg-white text-xs text-[#363E49]"
                  >
                    {availableArtworksToAdd.length === 0 ? (
                      <option value="">Alle werken uit de catalogus toegevoegd</option>
                    ) : (
                      availableArtworksToAdd.map((lot) => {
                        const price = lot.currentBid > 0 ? lot.currentBid : lot.startingBid;
                        return (
                          <option key={lot.id} value={lot.id}>
                            {lot.title || lot.artist}
                            {lot.title ? ` — ${lot.artist}` : ''} ({formatEuro(price)})
                          </option>
                        );
                      })
                    )}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddArtworkLine}
                    disabled={!selectedAddArtworkId}
                    className="min-h-[36px] px-3 py-1.5 rounded-[8px] bg-[#19706D] hover:bg-[#1E5941] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Werk</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleAddCustomLine}
                  className="w-full min-h-[34px] px-3 py-1.5 rounded-[8px] border border-dashed border-[#E5E5E5] hover:border-[#19706D] text-xs font-semibold text-[#5D6C7B] hover:text-[#19706D] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Vrije factuurregel toevoegen</span>
                </button>
              </div>
            </section>

            {/* 4. Mededeling, Opmerking & GDPR-dataminimalisatie */}
            <section className="bg-white border border-[#E5E5E5] rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#19706D]">
                4. Betaling &amp; GDPR-dataminimalisatie
              </h3>

              <div>
                <label htmlFor="qf-reference" className="block text-[11px] font-bold text-[#5D6C7B] mb-1">
                  Betalingsmededeling
                </label>
                <input
                  id="qf-reference"
                  type="text"
                  value={referenceText}
                  onChange={(e) => setReferenceText(e.target.value)}
                  className="w-full min-h-[36px] px-2.5 py-1.5 rounded-[8px] border border-[#E5E5E5] font-mono text-xs text-[#363E49]"
                />
              </div>

              <div>
                <label htmlFor="qf-notes" className="block text-[11px] font-bold text-[#5D6C7B] mb-1">
                  Opmerking op factuur (optioneel)
                </label>
                <textarea
                  id="qf-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-[8px] border border-[#E5E5E5] text-xs text-[#363E49]"
                />
              </div>

              <div className="p-3 rounded-lg bg-[#F0F3E1]/65 border border-[#B4C232]/50 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#1E5941]">
                  <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>GDPR-dataminimalisatie op PDF</span>
                </div>
                <label className="flex items-center gap-2 text-xs text-[#363E49] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showEmailOnInvoice}
                    onChange={(e) => setShowEmailOnInvoice(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#19706D]"
                  />
                  <span>E-mailadres tonen op factuur</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-[#363E49] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showPhoneOnInvoice}
                    onChange={(e) => setShowPhoneOnInvoice(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#19706D]"
                  />
                  <span>Telefoonnummer tonen (standaard verborgen)</span>
                </label>
                <p className="text-[11px] text-[#5D6C7B] leading-snug">
                  De wettelijke GDPR-verwerkingsclausule (7 jaar fiscale bewaarplicht, Leuven 2030 vzw) wordt automatisch in de PDF-voettekst opgenomen.
                </p>
              </div>
            </section>
          </div>

          {/* RIGHT: Live Factuur A4 Preview */}
          <div className="bg-[#EAEEF1] p-4 sm:p-8 overflow-y-auto">
            <div className="max-w-[794px] mx-auto bg-white rounded-xl border border-[#E5E5E5] shadow-md overflow-hidden">
              {/* Top teal strip */}
              <div className="h-2 bg-[#19706D]" />

              <div className="p-6 sm:p-10 text-[#363E49] space-y-7">
                {/* Briefhoofd */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6 border-b-2 border-[#19706D] pb-5">
                  <div className="space-y-2">
                    <div className="flex items-center gap-3">
                      <img
                        src="/leuven2030-logo.svg"
                        alt="Leuven 2030"
                        className="h-9 w-auto"
                      />
                      <span className="font-display text-lg font-bold text-[#19706D]">
                        Art for Climate
                      </span>
                    </div>
                    <p className="text-xs text-[#5D6C7B]">
                      Ten voordele van het Leuvens Klimaatfonds
                    </p>
                  </div>

                  <div className="sm:text-right space-y-1.5">
                    <div className="flex sm:justify-end items-center gap-2.5">
                      <span
                        className={`px-2.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                          paymentStatus === 'paid'
                            ? 'bg-[#F0F3E1] text-[#1E5941]'
                            : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {paymentStatus === 'paid' ? 'Betaald' : 'Openstaand'}
                      </span>
                      <h3 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#19706D] uppercase">
                        Factuur
                      </h3>
                    </div>
                    <dl className="text-xs space-y-1 pt-1">
                      <div className="flex sm:justify-end gap-3">
                        <dt className="text-[#5D6C7B]">Factuurnummer:</dt>
                        <dd className="font-mono font-bold text-[#363E49] tabular-nums">
                          {invoiceNumber || '—'}
                        </dd>
                      </div>
                      <div className="flex sm:justify-end gap-3">
                        <dt className="text-[#5D6C7B]">Factuurdatum:</dt>
                        <dd className="font-mono text-[#363E49] tabular-nums">
                          {issueDateDisplay}
                        </dd>
                      </div>
                      <div className="flex sm:justify-end gap-3">
                        <dt className="text-[#5D6C7B]">Betaaltermijn:</dt>
                        <dd className="font-mono font-bold text-[#363E49] tabular-nums">
                          {isOnSight ? 'Op zicht' : `Tot ${dueDateDisplay}`}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>

                {/* VAN / FACTUUR AAN */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-[#F7F7F7] border border-[#E5E5E5] space-y-0.5 text-xs leading-relaxed">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-[#19706D] mb-1.5">
                      Van
                    </p>
                    <p className="text-sm font-bold text-[#363E49]">
                      {organizerSettings.legalName}
                    </p>
                    <p className="text-[#5D6C7B]">{organizerSettings.addressLine}</p>
                    <p className="text-[#5D6C7B]">
                      {organizerSettings.postalCity}, {organizerSettings.country}
                    </p>
                    <p className="pt-1 font-mono text-[#363E49]">
                      BTW: <span className="font-bold">{organizerSettings.vatNumber}</span>
                    </p>
                    {organizerSettings.courtDistrict && (
                      <p className="text-[#5D6C7B]">RPR {organizerSettings.courtDistrict}</p>
                    )}
                    {organizerSettings.email && (
                      <p className="text-[#5D6C7B]">{organizerSettings.email}</p>
                    )}
                  </div>

                  <div className="p-4 rounded-xl bg-[#F7F7F7] border border-[#E5E5E5] space-y-0.5 text-xs leading-relaxed">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-[#19706D] mb-1.5">
                      Factuur aan
                    </p>
                    <p className="text-sm font-bold text-[#363E49]">
                      {buyer.companyName || buyer.name || buyer.bidderNumber}
                    </p>
                    {buyer.companyName && buyer.name && (
                      <p className="text-[#363E49]">T.a.v. {buyer.name}</p>
                    )}
                    <p className="text-[#5D6C7B]">
                      {buyer.street || 'Adres nog aan te vullen'}
                    </p>
                    <p className="text-[#5D6C7B]">
                      {[buyer.postalCode, buyer.city].filter(Boolean).join(' ')}
                      {buyer.country ? `, ${buyer.country}` : ''}
                    </p>
                    <p className="pt-1 font-mono text-[#363E49]">
                      {buyer.vatNumber ? (
                        <>
                          BTW: <span className="font-bold">{buyer.vatNumber}</span>
                        </>
                      ) : (
                        <span className="font-sans text-[#5D6C7B]">Particuliere aankoop</span>
                      )}
                    </p>
                    {showEmailOnInvoice && buyer.email && (
                      <p className="text-[#5D6C7B]">{buyer.email}</p>
                    )}
                    {showPhoneOnInvoice && buyer.phone && (
                      <p className="text-[#5D6C7B]">Tel: {buyer.phone}</p>
                    )}
                  </div>
                </div>

                {/* Veilingreferentie */}
                <div className="px-4 py-3 rounded-xl bg-[#F0F3E1]/70 border border-[#B4C232]/50 text-xs leading-relaxed">
                  <p className="font-bold text-[#1E5941]">
                    Kunstveiling Art for Climate — Leuven 2030 · Ten voordele van het Leuvens Klimaatfonds
                  </p>
                  <p className="text-[#363E49] mt-0.5">
                    Veiling &amp; afhaling: M Leuven (16 december 2026) · Referentie:{' '}
                    <span className="font-mono font-semibold">{referenceText || invoiceNumber}</span>
                  </p>
                </div>

                {/* Factuurlijnen tabel */}
                <div className="border border-[#E5E5E5] rounded-xl overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F7F7F7] border-b border-[#E5E5E5] text-[10px] uppercase tracking-wider text-[#5D6C7B]">
                        <th className="py-2.5 px-3.5 font-bold">Omschrijving / Kunstwerk</th>
                        <th className="py-2.5 px-3 font-bold text-right">Aantal</th>
                        <th className="py-2.5 px-3 font-bold text-right">Maatstaf</th>
                        <th className="py-2.5 px-3 font-bold text-right">Btw</th>
                        <th className="py-2.5 px-3.5 font-bold text-right">Bedrag</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E5E5]">
                      {items.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 px-4 text-center text-[#5D6C7B]">
                            Voeg links één of meerdere kunstwerken toe aan deze factuur.
                          </td>
                        </tr>
                      ) : (
                        items.map((item) => {
                          const lineSubtotal = Math.max(0, item.quantity) * Math.max(0, item.unitPrice);
                          const lineVat = Math.round(lineSubtotal * vatInfo.rate * 100) / 100;
                          const lineTotal = lineSubtotal + lineVat;
                          return (
                            <tr key={item.id}>
                              <td className="py-3 px-3.5 align-top">
                                <p className="font-bold text-[#363E49]">{item.title || 'Kunstwerk'}</p>
                                {item.subtitle && (
                                  <p className="text-[11px] text-[#5D6C7B] mt-0.5">{item.subtitle}</p>
                                )}
                              </td>
                              <td className="py-3 px-3 font-mono text-right tabular-nums align-top">
                                {item.quantity}
                              </td>
                              <td className="py-3 px-3 font-mono text-right tabular-nums whitespace-nowrap align-top">
                                {formatEuroExact(item.unitPrice)}
                              </td>
                              <td className="py-3 px-3 font-mono text-right tabular-nums whitespace-nowrap align-top">
                                {Math.round(vatInfo.rate * 100)}%
                              </td>
                              <td className="py-3 px-3.5 font-mono font-bold text-right tabular-nums whitespace-nowrap align-top">
                                {formatEuroExact(lineTotal)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Opmerking + Totalen */}
                <div className="flex flex-col sm:flex-row justify-between gap-6 items-start">
                  <div className="flex-1 text-xs text-[#5D6C7B]">
                    {notes.trim() && (
                      <div className="space-y-1">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#19706D]">
                          Opmerking
                        </p>
                        <p className="leading-relaxed text-[#363E49]">{notes.trim()}</p>
                      </div>
                    )}
                  </div>

                  <dl className="w-full sm:w-72 space-y-2 text-xs shrink-0">
                    <div className="flex justify-between text-[#5D6C7B]">
                      <dt>Subtotaal (excl. btw)</dt>
                      <dd className="font-mono text-[#363E49] tabular-nums">
                        {formatEuroExact(subtotal)}
                      </dd>
                    </div>
                    <div className="flex justify-between text-[#5D6C7B]">
                      <dt>Btw ({vatInfo.label})</dt>
                      <dd className="font-mono text-[#363E49] tabular-nums">
                        {formatEuroExact(vatAmount)}
                      </dd>
                    </div>
                    <div className="flex justify-between items-center px-3.5 py-2.5 rounded-lg bg-[#19706D] text-white text-sm font-bold">
                      <dt>{paymentStatus === 'paid' ? 'Totaal voldaan' : 'Totaal te betalen'}</dt>
                      <dd className="font-mono tabular-nums">{formatEuroExact(totalAmount)}</dd>
                    </div>
                  </dl>
                </div>

                {/* Betaalinstructies + Live EPC/SEPA QR */}
                <div className="p-4 rounded-xl bg-[#F7F7F7] border border-[#E5E5E5] flex flex-col sm:flex-row items-start sm:items-center gap-4">
                  {qrPreviewUrl && (
                    <div className="bg-white p-1.5 rounded-lg border border-[#E5E5E5] shrink-0">
                      <img
                        src={qrPreviewUrl}
                        alt="SEPA QR-code om factuur te betalen"
                        className="w-20 h-20 block"
                      />
                    </div>
                  )}
                  <div className="space-y-1 text-xs leading-relaxed">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#19706D]">
                      {paymentStatus === 'paid' ? 'Betalingsbevestiging' : 'Betalingsinstructies'}
                    </p>
                    {paymentStatus === 'paid' ? (
                      <p className="text-[#363E49]">
                        Deze factuur ten bedrage van{' '}
                        <strong className="font-mono">{formatEuroExact(totalAmount)}</strong> werd reeds voldaan ten voordele van het Leuvens Klimaatfonds. Hartelijk dank voor uw steun.
                      </p>
                    ) : (
                      <p className="text-[#363E49]">
                        <strong>{isOnSight ? 'Betaling op zicht:' : 'Betaling voor vervaldatum:'}</strong>{' '}
                        Gelieve <strong className="font-mono">{formatEuroExact(totalAmount)}</strong>{' '}
                        {isOnSight ? (
                          <strong>onmiddellijk op zicht</strong>
                        ) : (
                          <>
                            uiterlijk op <strong className="font-mono">{dueDateDisplay}</strong>
                          </>
                        )}{' '}
                        over te schrijven
                        {organizerSettings.iban ? (
                          <>
                            {' '}op rekening{' '}
                            <strong className="font-mono">{organizerSettings.iban}</strong>
                            {organizerSettings.bic ? ` (BIC: ${organizerSettings.bic})` : ''} t.n.v. {organizerSettings.legalName}
                          </>
                        ) : (
                          ` op het rekeningnummer van ${organizerSettings.legalName}`
                        )}{' '}
                        met mededeling{' '}
                        <strong className="font-mono">
                          {referenceText || invoiceNumber}
                        </strong>
                        {qrPreviewUrl ? '. Scan de QR-code met uw bankapp voor directe betaling.' : '.'}
                      </p>
                    )}
                  </div>
                </div>

                {/* Wettelijke clausule + GDPR footer */}
                <div className="border-t border-[#E5E5E5] pt-4 space-y-2 text-[11px] text-[#5D6C7B] leading-relaxed">
                  <p>
                    <strong className="text-[#363E49]">Wettelijke btw-vermelding &amp; voorwaarden:</strong>{' '}
                    {vatInfo.legalNote} Op alle facturen van {organizerSettings.legalName} is het Belgisch recht van toepassing (rechtbanken arrondissement {organizerSettings.courtDistrict || 'Leuven'}).
                  </p>
                  <p className="text-[#5D6C7B]">{GDPR_INVOICE_NOTICE}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
