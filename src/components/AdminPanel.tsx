import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Award,
  CheckCircle2,
  Download,
  Edit3,
  FileText,
  FileUp,
  Gavel,
  Globe,
  Lock,
  Megaphone,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Undo2,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { useAuction } from '../context/AuctionContext';
import type {
  Artwork,
  Bid,
  BidderBillingProfile,
  InvoiceVatMode,
  LotStatus,
} from '../types/auction';
import {
  formatEuro,
  formatTimeShort,
  getStatusLabel,
  getSuggestedMinimumBid,
  normalizePersonName,
} from '../utils/format';
import { QrCodeCard } from './QrCodeCard';
import { ArtworkImageFrame } from './ArtworkImageFrame';
import { InvoiceModal, type RecordedInvoiceMeta } from './InvoiceModal';
import { ResetCatalogModal } from './ResetCatalogModal';

const RECORDED_INVOICES_STORAGE_KEY = 'art_for_climate_recorded_invoices_v1';

function loadRecordedInvoices(): Record<string, RecordedInvoiceMeta> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(RECORDED_INVOICES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, RecordedInvoiceMeta>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

type AdminTab = 'biddesk' | 'overview' | 'inventory' | 'billing' | 'import' | 'qrcodes' | 'ledger';

function formatBidSourceLabel(source: Bid['source']): string {
  switch (source) {
    case 'desk':
    case 'floor':
      return 'Bieddesk';
    case 'visitor':
    case 'qr':
    default:
      return 'Bezoeker';
  }
}

const EMPTY_FORM = {
  title: '',
  artist: '',
  artistLocation: 'Leuven / België',
  year: '2026',
  category: 'Schilderkunst',
  medium: '',
  dimensions: '',
  galleryRoom: 'M Leuven',
  plinthCode: '',
  provenance: 'Geschonken voor Leuven 2030 — Art for Climate in M Leuven.',
  climateImpact: '100% van de opbrengst gaat naar het Leuvens Klimaatfonds.',
  description: '',
  imageUrl: '/art-for-climate-banner.png',
  startingBid: '500',
  estimateLow: '500',
  estimateHigh: '900',
  status: 'live' as LotStatus,
};

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Bestand kon niet gelezen worden.'));
    reader.readAsDataURL(file);
  });
}

export function AdminPanel() {
  const {
    artworks,
    bids,
    bidders,
    billingProfiles,
    organizerSettings,
    auctionState,
    createArtwork,
    updateArtwork,
    deleteArtwork,
    importCatalogPdf,
    uploadArtworkImage,
    fetchBillingData,
    updateBillingProfile,
    updateOrganizerSettings,
    updateAuctionState,
    placeBid,
    undoLastBid,
    awardAllLeadingLots,
  } = useAuction();

  const [activeTab, setActiveTab] = useState<AdminTab>('biddesk');
  const [overviewSearch, setOverviewSearch] = useState('');
  const [overviewFilter, setOverviewFilter] = useState<'all' | 'leading' | 'with_bids'>('all');
  const [selectedDeskLotId, setSelectedDeskLotId] = useState<string>('');
  const [deskBidderInput, setDeskBidderInput] = useState('');
  const [deskBidderEmail, setDeskBidderEmail] = useState('');
  const [deskBidAmount, setDeskBidAmount] = useState('');
  const [deskSearch, setDeskSearch] = useState('');
  const [deskFilter, setDeskFilter] = useState<'all' | 'with_bids' | 'no_bids' | 'sold'>('all');
  const [announcementDraft, setAnnouncementDraft] = useState('');
  const [deskSubmitting, setDeskSubmitting] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingLot, setEditingLot] = useState<Artwork | null>(null);
  const [formState, setFormState] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [importingPdf, setImportingPdf] = useState(false);
  const [replaceOnImport, setReplaceOnImport] = useState(true);
  const [pdfPreviewText, setPdfPreviewText] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [invoiceTarget, setInvoiceTarget] = useState<{
    bidder: BidderBillingProfile;
    lots: Artwork[];
    invoiceNumber: string;
  } | null>(null);
  const [recordedInvoices, setRecordedInvoices] = useState<Record<string, RecordedInvoiceMeta>>(() =>
    loadRecordedInvoices()
  );
  const [editingBilling, setEditingBilling] = useState<BidderBillingProfile | null>(null);
  const [settingsForm, setSettingsForm] = useState(organizerSettings);
  const [publicDomainInput, setPublicDomainInput] = useState(auctionState?.publicBaseUrl || '');

  useEffect(() => {
    setPublicDomainInput(auctionState?.publicBaseUrl || '');
  }, [auctionState?.publicBaseUrl]);

  useEffect(() => {
    setAnnouncementDraft(auctionState?.announcement || '');
  }, [auctionState?.announcement]);

  useEffect(() => {
    if (artworks.length === 0) return;
    if (!selectedDeskLotId || !artworks.some((a) => a.id === selectedDeskLotId)) {
      const firstOpen = artworks.find((a) => a.status === 'live') ?? artworks[0];
      setSelectedDeskLotId(firstOpen.id);
    }
  }, [artworks, selectedDeskLotId]);

  useEffect(() => {
    void fetchBillingData();
  }, [fetchBillingData]);

  useEffect(() => {
    setSettingsForm(organizerSettings);
  }, [organizerSettings]);

  const billingByBidderNumber = useMemo(() => {
    const map = new Map<string, BidderBillingProfile>();
    for (const p of billingProfiles) {
      map.set(p.bidderNumber, p);
    }
    return map;
  }, [billingProfiles]);

  const wonLotsByBidder = useMemo(() => {
    const map = new Map<string, Artwork[]>();
    for (const lot of artworks) {
      if (lot.currentBid > 0 && lot.highestBidderNumber) {
        const list = map.get(lot.highestBidderNumber) ?? [];
        list.push(lot);
        map.set(lot.highestBidderNumber, list);
      }
    }
    return map;
  }, [artworks]);

  const allKnownBidderNumbers = useMemo(() => {
    const set = new Set<string>();
    for (const b of bidders) set.add(b.bidderNumber);
    for (const p of billingProfiles) set.add(p.bidderNumber);
    for (const num of wonLotsByBidder.keys()) set.add(num);
    for (const bid of bids) set.add(bid.bidderNumber);
    return Array.from(set).sort();
  }, [bidders, billingProfiles, bids, wonLotsByBidder]);

  const allBidderBillingList = useMemo<BidderBillingProfile[]>(() => {
    return allKnownBidderNumbers.map(
      (num) =>
        billingByBidderNumber.get(num) ?? {
          bidderNumber: num,
          name: num,
          companyName: '',
          vatNumber: '',
          email: '',
          phone: '',
          street: '',
          postalCode: '',
          city: '',
          country: 'België',
          registeredAt: new Date().toISOString(),
        }
    );
  }, [allKnownBidderNumbers, billingByBidderNumber]);

  const getNextSequentialInvoiceNumber = (bidderNumber?: string) => {
    if (bidderNumber && recordedInvoices[bidderNumber]?.invoiceNumber) {
      return recordedInvoices[bidderNumber].invoiceNumber;
    }
    const currentYear = new Date().getFullYear();
    let maxSeq = 0;
    for (const meta of Object.values(recordedInvoices)) {
      const match = String(meta.invoiceNumber || '').match(/(\d+)$/);
      if (match) {
        const num = Number.parseInt(match[1], 10);
        if (Number.isFinite(num) && num > maxSeq) maxSeq = num;
      }
    }
    return `${currentYear}-${String(maxSeq + 1).padStart(4, '0')}`;
  };

  const handleInvoiceUpdated = (meta: RecordedInvoiceMeta) => {
    setRecordedInvoices((prev) => {
      const next = { ...prev, [meta.bidderNumber]: meta };
      try {
        window.localStorage.setItem(RECORDED_INVOICES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Negeer opslagfout
      }
      return next;
    });
  };

  const openInvoiceModal = (
    targetBidder?: BidderBillingProfile,
    lots?: Artwork[]
  ) => {
    const fallbackBidder: BidderBillingProfile =
      targetBidder ??
      allBidderBillingList[0] ?? {
        bidderNumber: 'Koper',
        name: '',
        companyName: '',
        vatNumber: '',
        email: '',
        phone: '',
        street: '',
        postalCode: '',
        city: '',
        country: 'België',
        registeredAt: new Date().toISOString(),
      };
    const resolvedLots =
      lots ?? (targetBidder ? wonLotsByBidder.get(targetBidder.bidderNumber) ?? [] : []);
    setInvoiceTarget({
      bidder: fallbackBidder,
      lots: resolvedLots,
      invoiceNumber: getNextSequentialInvoiceNumber(fallbackBidder.bidderNumber),
    });
  };

  const artworkById = useMemo(() => {
    const map = new Map<string, Artwork>();
    for (const lot of artworks) {
      map.set(lot.id, lot);
    }
    return map;
  }, [artworks]);

  const bidsByBidder = useMemo(() => {
    const map = new Map<string, typeof bids>();
    for (const bid of bids) {
      const list = map.get(bid.bidderNumber) ?? [];
      list.push(bid);
      map.set(bid.bidderNumber, list);
    }
    return map;
  }, [bids]);

  const lotsWithBids = useMemo(() => {
    return artworks
      .filter((lot) => lot.currentBid > 0 && lot.highestBidderNumber)
      .sort((a, b) => {
        if (a.status === 'sold' && b.status !== 'sold') return -1;
        if (a.status !== 'sold' && b.status === 'sold') return 1;
        return a.lotNumber - b.lotNumber;
      });
  }, [artworks]);

  const totalRealizedAmount = useMemo(() => {
    return lotsWithBids.reduce((sum, lot) => sum + lot.currentBid, 0);
  }, [lotsWithBids]);

  const leadingBiddersCount = wonLotsByBidder.size;

  const normalizedQuery = overviewSearch.trim().toLowerCase();

  const filteredBidderNumbers = useMemo(() => {
    return allKnownBidderNumbers.filter((num) => {
      const profile = billingByBidderNumber.get(num);
      const bidderBids = bidsByBidder.get(num) ?? [];
      const leadingLots = wonLotsByBidder.get(num) ?? [];

      if (overviewFilter === 'leading' && leadingLots.length === 0) return false;
      if (overviewFilter === 'with_bids' && bidderBids.length === 0 && leadingLots.length === 0) return false;

      if (!normalizedQuery) return true;
      const haystack = [
        num,
        profile?.name || '',
        profile?.companyName || '',
        profile?.vatNumber || '',
        profile?.email || '',
        profile?.city || '',
        ...bidderBids.map((b) => b.artworkTitle),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [
    allKnownBidderNumbers,
    billingByBidderNumber,
    bidsByBidder,
    normalizedQuery,
    overviewFilter,
    wonLotsByBidder,
  ]);

  const filteredLotsWithBids = useMemo(() => {
    if (!normalizedQuery) return lotsWithBids;
    return lotsWithBids.filter((lot) => {
      const profile = lot.highestBidderNumber
        ? billingByBidderNumber.get(lot.highestBidderNumber)
        : undefined;
      const haystack = [
        lot.title,
        lot.artist,
        lot.highestBidderNumber || '',
        profile?.name || '',
        profile?.companyName || '',
        profile?.vatNumber || '',
        profile?.city || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [billingByBidderNumber, lotsWithBids, normalizedQuery]);

  const deskLot = useMemo(
    () => artworks.find((a) => a.id === selectedDeskLotId) ?? artworks[0] ?? null,
    [artworks, selectedDeskLotId]
  );

  const deskMinBid = deskLot
    ? getSuggestedMinimumBid(deskLot.currentBid, deskLot.startingBid, deskLot.bidCount)
    : 0;

  useEffect(() => {
    if (!deskLot) return;
    setDeskBidAmount(String(deskMinBid));
  }, [deskLot?.id, deskMinBid]);

  const filteredDeskArtworks = useMemo(() => {
    const q = deskSearch.trim().toLowerCase();
    return artworks.filter((lot) => {
      if (deskFilter === 'with_bids' && lot.currentBid <= 0) return false;
      if (deskFilter === 'no_bids' && lot.currentBid > 0) return false;
      if (deskFilter === 'sold' && lot.status !== 'sold') return false;
      if (!q) return true;
      const profile = lot.highestBidderNumber
        ? billingByBidderNumber.get(lot.highestBidderNumber)
        : undefined;
      return (
        lot.title.toLowerCase().includes(q) ||
        lot.artist.toLowerCase().includes(q) ||
        (lot.highestBidderNumber || '').toLowerCase().includes(q) ||
        (profile?.name || '').toLowerCase().includes(q)
      );
    });
  }, [artworks, billingByBidderNumber, deskFilter, deskSearch]);

  const liveLeadingLotsCount = useMemo(
    () => artworks.filter((a) => a.status === 'live' && a.currentBid > 0 && a.highestBidderNumber).length,
    [artworks]
  );

  const soldLotsCount = useMemo(
    () => artworks.filter((a) => a.status === 'sold').length,
    [artworks]
  );

  const normalizedDeskBidderInput = normalizePersonName(deskBidderInput);
  const matchedKnownBidder = normalizedDeskBidderInput
    ? allKnownBidderNumbers.find(
        (n) => n.toLowerCase() === normalizedDeskBidderInput.toLowerCase()
      )
    : undefined;
  const canonicalDeskBidder = matchedKnownBidder ?? normalizedDeskBidderInput;
  const existingDeskProfile = canonicalDeskBidder
    ? billingByBidderNumber.get(canonicalDeskBidder)
    : undefined;

  const handleDeskSubmitBid = async (amountOverride?: number) => {
    if (!deskLot) return;
    setMessage(null);

    const parsedName = normalizePersonName(deskBidderInput);
    if (!parsedName) {
      setMessage('Vul de naam van de persoon in voor de Bieddesk (bv. Jan Peeters).');
      return;
    }

    const canonicalBidder =
      allKnownBidderNumbers.find((n) => n.toLowerCase() === parsedName.toLowerCase()) ??
      parsedName;

    const numericAmount = amountOverride ?? Number(deskBidAmount);
    if (!Number.isFinite(numericAmount) || numericAmount < deskMinBid) {
      setMessage(`Het minimumbod voor ${deskLot.title || deskLot.artist} bedraagt ${formatEuro(deskMinBid)}.`);
      return;
    }

    setDeskSubmitting(true);
    try {
      await placeBid({
        artworkId: deskLot.id,
        amount: numericAmount,
        bidderNumber: canonicalBidder,
        source: 'desk',
      });

      const trimmedEmail = deskBidderEmail.trim();
      if (trimmedEmail && !existingDeskProfile?.email) {
        try {
          await updateBillingProfile(canonicalBidder, {
            bidderNumber: canonicalBidder,
            name: canonicalBidder,
            email: trimmedEmail,
          });
        } catch {
          // E-mailadres blijft optioneel bij snel bieddesk-gebruik
        }
      }

      setDeskBidderEmail('');
      setMessage(
        `Bod van ${formatEuro(numericAmount)} geregistreerd voor ${deskLot.title || deskLot.artist} op naam van ${canonicalBidder} via de Bieddesk.`
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Bod via Bieddesk registreren mislukt.');
    } finally {
      setDeskSubmitting(false);
    }
  };

  const handleDeskUndoBid = async () => {
    if (!deskLot) return;
    setDeskSubmitting(true);
    setMessage(null);
    try {
      const updated = await undoLastBid(deskLot.id);
      setMessage(
        `Laatste bod op ${deskLot.title || deskLot.artist} ongedaan gemaakt.${
          updated.currentBid > 0
            ? ` Huidig bod opnieuw ${formatEuro(updated.currentBid)} (${updated.highestBidderNumber}).`
            : ' Kunstwerk staat terug op de startprijs.'
        }`
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Laatste bod ongedaan maken mislukt.');
    } finally {
      setDeskSubmitting(false);
    }
  };

  const handleAwardAllLeading = async () => {
    setDeskSubmitting(true);
    setMessage(null);
    try {
      const count = await awardAllLeadingLots();
      setMessage(
        count > 0
          ? `${count} ${count === 1 ? 'kunstwerk' : 'kunstwerken'} met een hoogste bod definitief toegewezen aan de kopers.`
          : 'Er stonden geen open werken met een hoogste bod klaar om toe te wijzen.'
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Toewijzen mislukt.');
    } finally {
      setDeskSubmitting(false);
    }
  };

  const handleToggleAuctionClosed = async () => {
    const nextClosed = !Boolean(auctionState?.auctionClosed);
    setDeskSubmitting(true);
    setMessage(null);
    try {
      await updateAuctionState({
        auctionClosed: nextClosed,
        isLiveSessionActive: !nextClosed,
      });
      setMessage(
        nextClosed
          ? 'Veiling afgesloten. Bezoekers kunnen nu geen nieuwe biedingen meer uitbrengen.'
          : 'Veiling opnieuw geopend voor biedingen van bezoekers.'
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Status wijzigen mislukt.');
    } finally {
      setDeskSubmitting(false);
    }
  };

  const openCreateModal = () => {
    setEditingLot(null);
    setFormState(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEditModal = (lot: Artwork) => {
    setEditingLot(lot);
    setFormState({
      title: lot.title,
      artist: lot.artist,
      artistLocation: lot.artistLocation,
      year: lot.year,
      category: lot.category,
      medium: lot.medium,
      dimensions: lot.dimensions,
      galleryRoom: lot.galleryRoom || 'M Leuven',
      plinthCode: lot.plinthCode || '',
      provenance: lot.provenance,
      climateImpact: lot.climateImpact,
      description: lot.description,
      imageUrl: lot.imageUrl,
      startingBid: String(lot.startingBid),
      estimateLow: String(lot.estimateLow),
      estimateHigh: String(lot.estimateHigh),
      status: lot.status,
    });
    setFormOpen(true);
  };

  const handleSaveLot = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);
    try {
      const payload = {
        ...formState,
        startingBid: Number(formState.startingBid),
        estimateLow: Number(formState.estimateLow),
        estimateHigh: Number(formState.estimateHigh),
      };
      if (editingLot) {
        await updateArtwork(editingLot.id, payload);
        setMessage(`${formState.title || formState.artist} bijgewerkt.`);
      } else {
        const created = await createArtwork(payload);
        setMessage(`${created.title || created.artist} toegevoegd aan de catalogus.`);
      }
      setFormOpen(false);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Opslaan mislukt.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteLot = async (lot: Artwork) => {
    setMessage(null);
    try {
      await deleteArtwork(lot.id);
      setMessage(`${lot.title || lot.artist} verwijderd.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Verwijderen mislukt.');
    }
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportingPdf(true);
    setMessage(null);
    setPdfPreviewText(null);
    try {
      const base64 = await readFileAsBase64(file);
      const result = await importCatalogPdf({
        fileName: file.name,
        base64,
        replaceExisting: replaceOnImport,
      });
      setMessage(result.message);
      if (result.rawPreview) {
        setPdfPreviewText(result.rawPreview);
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'PDF-catalogus inlezen mislukt.');
    } finally {
      setImportingPdf(false);
      e.target.value = '';
    }
  };

  const handleArtworkImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readFileAsBase64(file);
      const url = await uploadArtworkImage({ fileName: file.name, dataUrl });
      setFormState((prev) => ({ ...prev, imageUrl: url }));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Foto opladen mislukt.');
    }
  };

  const handleExportExcel = () => {
    const artworkRows = artworks.map((lot) => ({
      Titel: lot.title,
      Kunstenaar: lot.artist,
      Categorie: lot.category,
      Techniek: lot.medium,
      Afmetingen: lot.dimensions,
      'Startbod (EUR)': lot.startingBid,
      'Hoogste bod (EUR)': lot.currentBid > 0 ? lot.currentBid : 0,
      'Hoogste bieder': lot.highestBidderNumber ?? '—',
      'Aantal biedingen': lot.bidCount,
      Status: getStatusLabel(lot.status),
    }));

    const bidRows = bids.map((b) => ({
      Tijdstip: formatTimeShort(b.createdAt),
      Kunstwerk: b.artworkTitle,
      'Naam bieder': b.bidderNumber,
      'Bedrag (EUR)': b.amount,
      Kanaal: formatBidSourceLabel(b.source),
    }));

    const billingRows = allKnownBidderNumbers.map((num) => {
      const profile = billingByBidderNumber.get(num);
      const won = wonLotsByBidder.get(num) ?? [];
      const total = won.reduce((sum, l) => sum + l.currentBid, 0);
      return {
        'Naam bieder': profile?.name || num,
        'Bedrijfsnaam / Organisatie': profile?.companyName || '—',
        'BTW-nummer': profile?.vatNumber || 'Nog aan te vullen',
        'E-mailadres': profile?.email || '—',
        'Telefoonnummer': profile?.phone || '—',
        Adres: profile?.street || '—',
        Postcode: profile?.postalCode || '—',
        Gemeente: profile?.city || '—',
        Land: profile?.country || 'België',
        'Toegewezen werken': won.map((l) => l.title || l.artist).join(', ') || '—',
        'Te factureren totaal (EUR)': total,
      };
    });

    const buyerRows = lotsWithBids.map((lot) => {
      const profile = lot.highestBidderNumber
        ? billingByBidderNumber.get(lot.highestBidderNumber)
        : undefined;
      return {
        Kunstwerk: lot.title || lot.artist,
        Kunstenaar: lot.artist,
        Status: lot.status === 'sold' ? 'Verkocht / Toegewezen' : 'Huidig hoogste bod',
        Koper: profile?.name || lot.highestBidderNumber || '—',
        'Bedrijf / Organisatie': profile?.companyName || '—',
        'BTW-nummer': profile?.vatNumber || 'Nog aan te vullen',
        'E-mailadres': profile?.email || '—',
        'Telefoonnummer': profile?.phone || '—',
        'Bedrag (EUR)': lot.currentBid,
        'Aantal biedingen': lot.bidCount,
      };
    });

    const wb = XLSX.utils.book_new();
    const wsBuyers = XLSX.utils.json_to_sheet(
      buyerRows.length > 0
        ? buyerRows
        : [{ Melding: 'Nog geen biedingen of kopers geregistreerd.' }]
    );
    const wsArtworks = XLSX.utils.json_to_sheet(artworkRows);
    const wsBids = XLSX.utils.json_to_sheet(
      bidRows.length > 0
        ? bidRows
        : [{ Melding: 'Nog geen biedingen geregistreerd.' }]
    );
    const wsBilling = XLSX.utils.json_to_sheet(
      billingRows.length > 0
        ? billingRows
        : [{ Melding: 'Nog geen bieders ingeschreven.' }]
    );

    XLSX.utils.book_append_sheet(wb, wsBuyers, 'Kopersoverzicht');
    XLSX.utils.book_append_sheet(wb, wsBilling, 'Inschrijvingen & BTW');
    XLSX.utils.book_append_sheet(wb, wsArtworks, 'Kunstwerken');
    XLSX.utils.book_append_sheet(wb, wsBids, 'Biedgeschiedenis');
    XLSX.writeFile(wb, 'Art_for_Climate_Leuven2030_Veiling.xlsx');
    setMessage('Excel-bestand (Art_for_Climate_Leuven2030_Veiling.xlsx) met kopersoverzicht, inschrijvingen en btw-gegevens gedownload.');
  };

  const handleSaveOrganizerSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);
    try {
      await updateOrganizerSettings(settingsForm);
      setMessage('Factuurgegevens van Leuven 2030 vzw bewaard.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Opslaan mislukt.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveBillingProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBilling) return;
    setSubmitting(true);
    setMessage(null);
    try {
      await updateBillingProfile(editingBilling.bidderNumber, editingBilling);
      setMessage(`Facturatiegegevens en btw-nummer voor ${editingBilling.name || editingBilling.bidderNumber} bijgewerkt.`);
      setEditingBilling(null);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Bijwerken mislukt.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="pb-24 md:pb-16">
      <section className="bg-white border-b border-[#E5E5E5] no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <p className="text-xs uppercase tracking-widest text-[#19706D] font-bold">
              Leuven 2030 · Catalogus &amp; Organisatie
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#19706D] mt-1">
              Beheer &amp; Bieddesk
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleExportExcel}
              className="min-h-[44px] px-4 py-2 rounded-[12px] bg-[#1E5941] hover:bg-[#19706D] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Exporteer naar Excel</span>
            </button>

            <button
              type="button"
              onClick={openCreateModal}
              className="min-h-[44px] px-4 py-2 rounded-[12px] bg-[#3C7F90] hover:bg-[#19706D] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Kunstwerk toevoegen</span>
            </button>

            <button
              type="button"
              onClick={() => setResetModalOpen(true)}
              className="min-h-[44px] px-4 py-2 rounded-[12px] border border-[#E5E5E5] bg-white text-[#363E49] hover:border-[#923636] hover:text-[#923636] text-xs font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Catalogus herstellen</span>
            </button>
          </div>
        </div>

        {/* Sub-navigatie */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center gap-6 border-t border-[#E5E5E5] overflow-x-auto">
          {(
            [
              { id: 'biddesk', label: 'Bieddesk' },
              { id: 'overview', label: `Inschrijvingen & Kopers (${allKnownBidderNumbers.length})` },
              { id: 'inventory', label: `Kunstwerken (${artworks.length})` },
              { id: 'billing', label: `Facturatie & BTW` },
              { id: 'import', label: 'Catalogus PDF' },
              { id: 'qrcodes', label: `QR-bordjes (${artworks.length})` },
              { id: 'ledger', label: `Biedgeschiedenis (${bids.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                if (tab.id === 'biddesk' || tab.id === 'billing' || tab.id === 'overview') {
                  void fetchBillingData();
                }
              }}
              className={`min-h-[48px] py-3 text-sm font-bold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? 'border-[#19706D] text-[#19706D]'
                  : 'border-transparent text-[#5D6C7B] hover:text-[#363E49]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        {message && (
          <div className="mb-6 p-4 rounded-xl border border-[#B4C232]/60 bg-[#F0F3E1] text-xs font-bold text-[#1E5941] flex items-center justify-between gap-4 no-print">
            <span>{message}</span>
            <button
              type="button"
              onClick={() => setMessage(null)}
              aria-label="Melding sluiten"
              className="text-[#1E5941] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* TAB 0: BIEDDESK VEILING */}
        {activeTab === 'biddesk' && (
          <div className="space-y-8">
            {/* 4 Live KPI's Veiling */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="border border-[#E5E5E5] bg-white rounded-2xl p-5">
                <p className="text-[11px] font-bold uppercase tracking-widest text-[#5D6C7B]">
                  Status veiling
                </p>
                <p
                  className={`font-display text-2xl font-bold mt-1 ${
                    auctionState?.auctionClosed ? 'text-[#923636]' : 'text-[#1E5941]'
                  }`}
                >
                  {auctionState?.auctionClosed ? 'Afgesloten' : 'Geopend'}
                </p>
                <p className="text-xs text-[#5D6C7B] mt-1">
                  {artworks.filter((a) => a.status === 'live').length} open werken
                </p>
              </div>
              <div className="border border-[#E5E5E5] bg-white rounded-2xl p-5">
                <p className="text-[11px] font-bold uppercase tracking-widest text-[#5D6C7B]">
                  Werken met bod
                </p>
                <p className="font-mono text-3xl font-bold text-[#19706D] tabular-nums mt-1">
                  {lotsWithBids.length}{' '}
                  <span className="text-base font-normal text-[#5D6C7B]">/ {artworks.length}</span>
                </p>
                <p className="text-xs text-[#5D6C7B] mt-1">{bids.length} totale biedingen</p>
              </div>
              <div className="border border-[#E5E5E5] bg-white rounded-2xl p-5">
                <p className="text-[11px] font-bold uppercase tracking-widest text-[#5D6C7B]">
                  Toegewezen werken
                </p>
                <p className="font-mono text-3xl font-bold text-[#363E49] tabular-nums mt-1">
                  {soldLotsCount}
                </p>
                <p className="text-xs text-[#5D6C7B] mt-1">
                  {liveLeadingLotsCount} nog open met hoogste bod
                </p>
              </div>
              <div className="border border-[#B4C232]/60 bg-[#F0F3E1] rounded-2xl p-5">
                <p className="text-[11px] font-bold uppercase tracking-widest text-[#1E5941]">
                  Totale biedopbrengst
                </p>
                <p className="font-mono text-3xl font-bold text-[#1E5941] tabular-nums mt-1">
                  {formatEuro(totalRealizedAmount)}
                </p>
                <p className="text-xs text-[#1E5941]/80 mt-1">Leuvens Klimaatfonds</p>
              </div>
            </div>

            {/* Regiebalk: Openen/Afsluiten, Alle hoogste biedingen toewijzen, Melding */}
            <div className="border border-[#E5E5E5] bg-white rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-[#19706D]">
                    Regie veiling
                  </p>
                  <h2 className="font-display text-xl font-bold text-[#363E49] mt-0.5">
                    Biedingen openen, afsluiten &amp; toewijzen
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={deskSubmitting}
                    onClick={() => void handleToggleAuctionClosed()}
                    className={`min-h-[42px] px-4 py-2 rounded-[12px] text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-60 ${
                      auctionState?.auctionClosed
                        ? 'bg-[#1E5941] hover:bg-[#19706D] text-white'
                        : 'bg-[#923636] hover:bg-[#7A2A2A] text-white'
                    }`}
                  >
                    {auctionState?.auctionClosed ? (
                      <>
                        <Unlock className="w-4 h-4" aria-hidden="true" />
                        <span>Veiling openen</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-4 h-4" aria-hidden="true" />
                        <span>Veiling afsluiten</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={deskSubmitting || liveLeadingLotsCount === 0}
                    onClick={() => void handleAwardAllLeading()}
                    className="min-h-[42px] px-4 py-2 rounded-[12px] bg-[#19706D] hover:bg-[#1E5941] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-40"
                  >
                    <Award className="w-4 h-4" aria-hidden="true" />
                    <span>Alle werken met bod toewijzen ({liveLeadingLotsCount})</span>
                  </button>
                </div>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setDeskSubmitting(true);
                  setMessage(null);
                  try {
                    await updateAuctionState({ announcement: announcementDraft.trim() });
                    setMessage('Aankondigingsbalk voor bezoekers bijgewerkt.');
                  } catch (err) {
                    setMessage(err instanceof Error ? err.message : 'Melding opslaan mislukt.');
                  } finally {
                    setDeskSubmitting(false);
                  }
                }}
                className="pt-4 border-t border-[#E5E5E5] flex flex-col sm:flex-row sm:items-center gap-3"
              >
                <div className="flex items-center gap-2 text-xs font-bold text-[#19706D] shrink-0">
                  <Megaphone className="w-4 h-4" aria-hidden="true" />
                  <span>Melding bovenaan:</span>
                </div>
                <input
                  type="text"
                  value={announcementDraft}
                  onChange={(e) => setAnnouncementDraft(e.target.value)}
                  placeholder="bv. Veiling geopend tot 19:30 in M Leuven"
                  className="flex-1 min-h-[40px] px-3.5 py-2 rounded-[10px] border border-[#E5E5E5] text-sm text-[#363E49] focus:outline-none focus:border-[#19706D]"
                />
                <button
                  type="submit"
                  disabled={deskSubmitting}
                  className="min-h-[40px] px-4 py-2 rounded-[10px] border border-[#3C7F90] text-[#3C7F90] hover:bg-[#3C7F90] hover:text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Melding bewaren
                </button>
              </form>
            </div>

            {/* 2-koloms Bieddesk: Links formulier + Rechts live biedbord */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Bieddesk invoer */}
              <div className="lg:col-span-5 border border-[#E5E5E5] bg-white rounded-2xl p-5 sm:p-6 space-y-5">
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-[#19706D] inline-flex items-center gap-1.5">
                    <Gavel className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Bieddesk · Balie-invoer</span>
                  </p>
                  <h2 className="font-display text-2xl font-bold text-[#363E49] mt-0.5">
                    Bod namens bezoeker registreren
                  </h2>
                </div>

                <div>
                  <label htmlFor="desk-lot-select" className="block text-xs font-bold text-[#363E49] mb-1.5">
                    Kunstwerk selecteren
                  </label>
                  <select
                    id="desk-lot-select"
                    value={deskLot?.id ?? ''}
                    onChange={(e) => setSelectedDeskLotId(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-[12px] border border-[#E5E5E5] bg-white text-sm font-semibold text-[#363E49] focus:outline-none focus:border-[#19706D]"
                  >
                    {artworks.map((lot) => (
                      <option key={lot.id} value={lot.id}>
                        {lot.title ? `${lot.title} — ${lot.artist}` : lot.artist} (
                        {lot.currentBid > 0
                          ? `Bod ${formatEuro(lot.currentBid)}`
                          : `Start ${formatEuro(lot.startingBid)}`}
                        )
                      </option>
                    ))}
                  </select>
                </div>

                {deskLot && (
                  <>
                    <div className="p-4 rounded-xl bg-[#F7F7F7] border border-[#E5E5E5] flex items-center gap-4">
                      <ArtworkImageFrame
                        src={deskLot.imageUrl}
                        alt={deskLot.title || deskLot.artist}
                        className="w-16 h-16 rounded-lg border border-[#E5E5E5] shrink-0 bg-white"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold uppercase tracking-wider text-[#19706D]">
                          {deskLot.category}
                        </p>
                        <p className="font-display text-base font-bold text-[#363E49] truncate">
                          {deskLot.title || deskLot.artist}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
                          <span className="font-mono font-bold text-[#1E5941] tabular-nums">
                            {deskLot.currentBid > 0
                              ? `Huidig bod: ${formatEuro(deskLot.currentBid)}`
                              : `Startprijs: ${formatEuro(deskLot.startingBid)}`}
                          </span>
                          {deskLot.highestBidderNumber && (
                            <span className="font-semibold text-[#363E49]">
                              Hoogste bieder: {deskLot.highestBidderNumber}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Snelle status */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#5D6C7B]">Status:</span>
                      <div className="inline-flex rounded-[10px] border border-[#E5E5E5] bg-[#F7F7F7] p-1 gap-1">
                        {(
                          [
                            { value: 'live', label: 'Open' },
                            { value: 'sold', label: 'Toegewezen' },
                            { value: 'passed', label: 'Afgesloten' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => void updateArtwork(deskLot.id, { status: opt.value })}
                            className={`px-3 py-1 rounded-[8px] text-xs font-bold transition-colors cursor-pointer ${
                              deskLot.status === opt.value
                                ? 'bg-[#19706D] text-white'
                                : 'text-[#5D6C7B] hover:text-[#363E49]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Bieder invoeren */}
                    <div className="space-y-3 pt-2 border-t border-[#E5E5E5]">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="desk-bidder-select" className="block text-xs font-bold text-[#363E49] mb-1">
                            Kies bekende persoon
                          </label>
                          <select
                            id="desk-bidder-select"
                            value={matchedKnownBidder ?? ''}
                            onChange={(e) => {
                              if (e.target.value) setDeskBidderInput(e.target.value);
                            }}
                            className="w-full min-h-[42px] px-3 py-2 rounded-[10px] border border-[#E5E5E5] bg-white text-xs font-semibold text-[#363E49]"
                          >
                            <option value="">Kies uit lijst ({allKnownBidderNumbers.length})</option>
                            {allKnownBidderNumbers.map((num) => {
                              const profile = billingByBidderNumber.get(num);
                              return (
                                <option key={num} value={num}>
                                  {num}
                                  {profile?.companyName ? ` — ${profile.companyName}` : ''}
                                </option>
                              );
                            })}
                          </select>
                        </div>

                        <div>
                          <label htmlFor="desk-bidder-number" className="block text-xs font-bold text-[#363E49] mb-1">
                            Of typ naam van persoon *
                          </label>
                          <input
                            id="desk-bidder-number"
                            type="text"
                            value={deskBidderInput}
                            onChange={(e) => setDeskBidderInput(e.target.value)}
                            placeholder="bv. Jan Peeters"
                            className="w-full min-h-[42px] px-3 py-2 rounded-[10px] border border-[#E5E5E5] text-sm font-bold text-[#19706D] focus:outline-none focus:border-[#19706D]"
                          />
                        </div>
                      </div>

                      {canonicalDeskBidder && !existingDeskProfile?.email && (
                        <div>
                          <label htmlFor="desk-walkup-email" className="block text-xs font-bold text-[#363E49] mb-1">
                            E-mailadres (optioneel, voor opvolging van {canonicalDeskBidder})
                          </label>
                          <input
                            id="desk-walkup-email"
                            type="email"
                            value={deskBidderEmail}
                            onChange={(e) => setDeskBidderEmail(e.target.value)}
                            placeholder="jan@voorbeeld.be"
                            className="w-full min-h-[40px] px-3 py-2 rounded-[10px] border border-[#E5E5E5] text-sm text-[#363E49]"
                          />
                        </div>
                      )}

                      {/* Snelknoppen */}
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#5D6C7B] mb-1.5">
                          Snelbedrag kiezen
                        </p>
                        <div
                          className={`grid grid-cols-2 gap-2 ${
                            deskLot.bidCount === 0 || deskLot.currentBid === 0
                              ? 'sm:grid-cols-3'
                              : 'sm:grid-cols-5'
                          }`}
                        >
                          {(deskLot.bidCount === 0 || deskLot.currentBid === 0
                            ? [
                                { label: 'Start', amount: deskLot.startingBid },
                                { label: '+€10', amount: deskLot.startingBid + 10 },
                                { label: '+€50', amount: deskLot.startingBid + 50 },
                                { label: '+€100', amount: deskLot.startingBid + 100 },
                                { label: '+€150', amount: deskLot.startingBid + 150 },
                                { label: '+€200', amount: deskLot.startingBid + 200 },
                              ]
                            : [
                                { label: '+€10', amount: deskLot.currentBid + 10 },
                                { label: '+€50', amount: deskLot.currentBid + 50 },
                                { label: '+€100', amount: deskLot.currentBid + 100 },
                                { label: '+€150', amount: deskLot.currentBid + 150 },
                                { label: '+€200', amount: deskLot.currentBid + 200 },
                              ]
                          ).map((btn) => (
                            <button
                              key={btn.label}
                              type="button"
                              onClick={() => setDeskBidAmount(String(btn.amount))}
                              className="min-h-[42px] px-2 py-1.5 rounded-[10px] border border-[#E5E5E5] hover:border-[#19706D] hover:bg-[#F0F3E1] text-center cursor-pointer"
                            >
                              <span className="block text-[10px] font-bold text-[#5D6C7B]">{btn.label}</span>
                              <span className="block font-mono text-xs font-bold text-[#19706D] tabular-nums">
                                {formatEuro(btn.amount)}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleDeskSubmitBid();
                        }}
                        className="space-y-3"
                      >
                        <div>
                          <label htmlFor="desk-bid-amount" className="block text-xs font-bold text-[#363E49] mb-1">
                            Bodbedrag (€) — minimum {formatEuro(deskMinBid)}
                          </label>
                          <input
                            id="desk-bid-amount"
                            type="number"
                            min={deskMinBid}
                            step={1}
                            required
                            value={deskBidAmount}
                            onChange={(e) => setDeskBidAmount(e.target.value)}
                            className="w-full min-h-[44px] px-3.5 py-2 rounded-[12px] border border-[#E5E5E5] font-mono text-base font-bold text-[#363E49] focus:outline-none focus:border-[#19706D]"
                          />
                        </div>

                        <div className="flex flex-col sm:flex-row gap-2.5">
                          <button
                            type="submit"
                            disabled={deskSubmitting || deskLot.status !== 'live'}
                            className="flex-1 min-h-[46px] px-4 py-2.5 rounded-[12px] bg-[#19706D] hover:bg-[#1E5941] text-white text-xs font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                          >
                            <Gavel className="w-4 h-4" aria-hidden="true" />
                            <span>{deskSubmitting ? 'Registreren...' : 'Bod registreren via Bieddesk'}</span>
                          </button>

                          <button
                            type="button"
                            disabled={deskSubmitting || deskLot.bidCount === 0}
                            onClick={() => void handleDeskUndoBid()}
                            title="Laatste bod ongedaan maken"
                            className="min-h-[46px] px-3.5 py-2.5 rounded-[12px] border border-[#E5E5E5] text-[#923636] hover:border-[#923636] text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                          >
                            <Undo2 className="w-4 h-4" aria-hidden="true" />
                            <span>Ongedaan maken</span>
                          </button>
                        </div>
                      </form>
                    </div>
                  </>
                )}
              </div>

              {/* Live Biedbord (alle kunstwerken) */}
              <div className="lg:col-span-7 border border-[#E5E5E5] bg-white rounded-2xl overflow-hidden">
                <div className="p-5 border-b border-[#E5E5E5] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-xl font-bold text-[#19706D]">
                      Live Biedbord ({filteredDeskArtworks.length})
                    </h2>
                    <p className="text-xs text-[#5D6C7B] mt-0.5">
                      Klik op een kunstwerk om rechtsreeks aan de Bieddesk een bod in te geven of toe te wijzen.
                    </p>
                  </div>

                  <div className="relative sm:w-56">
                    <Search
                      className="w-4 h-4 text-[#5D6C7B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={deskSearch}
                      onChange={(e) => setDeskSearch(e.target.value)}
                      placeholder="Zoek kunstwerk, kunstenaar of bieder..."
                      className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-[10px] border border-[#E5E5E5] text-xs text-[#363E49] focus:outline-none focus:border-[#19706D]"
                    />
                  </div>
                </div>

                <div className="px-5 py-3 bg-[#F7F7F7] border-b border-[#E5E5E5] flex flex-wrap items-center gap-2">
                  {(
                    [
                      { id: 'all', label: `Alle (${artworks.length})` },
                      { id: 'with_bids', label: `Met bod (${lotsWithBids.length})` },
                      { id: 'no_bids', label: `Zonder bod (${artworks.length - lotsWithBids.length})` },
                      { id: 'sold', label: `Toegewezen (${soldLotsCount})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setDeskFilter(f.id)}
                      className={`min-h-[34px] px-3 py-1 rounded-[8px] text-xs font-bold transition-colors cursor-pointer ${
                        deskFilter === f.id
                          ? 'bg-[#19706D] text-white'
                          : 'bg-white border border-[#E5E5E5] text-[#5D6C7B] hover:text-[#363E49]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="overflow-x-auto max-h-[640px] overflow-y-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead className="sticky top-0 bg-[#F7F7F7] border-b border-[#E5E5E5] text-[11px] uppercase tracking-wider text-[#5D6C7B]">
                      <tr>
                        <th className="py-3 px-4 font-bold">Kunstwerk</th>
                        <th className="py-3 px-4 font-bold text-right">Start</th>
                        <th className="py-3 px-4 font-bold text-right">Huidig bod</th>
                        <th className="py-3 px-4 font-bold">Hoogste bieder</th>
                        <th className="py-3 px-4 font-bold">Status</th>
                        <th className="py-3 px-4 font-bold text-right">Actie</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E5E5]">
                      {filteredDeskArtworks.map((lot) => {
                        const isSelected = deskLot?.id === lot.id;
                        const bidderProfile = lot.highestBidderNumber
                          ? billingByBidderNumber.get(lot.highestBidderNumber)
                          : undefined;
                        return (
                          <tr
                            key={lot.id}
                            onClick={() => setSelectedDeskLotId(lot.id)}
                            className={`transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#DEE9EC]/60'
                                : lot.status === 'sold'
                                  ? 'bg-[#F0F3E1]/40 hover:bg-[#F0F3E1]/70'
                                  : 'hover:bg-[#F7F7F7]'
                            }`}
                          >
                            <td className="py-3 px-4 min-w-[170px]">
                              <p className="font-bold text-[#363E49] truncate max-w-[200px]">
                                {lot.title || lot.artist}
                              </p>
                              {lot.title && (
                                <p className="text-xs text-[#5D6C7B] truncate max-w-[200px]">
                                  {lot.artist}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-xs text-[#5D6C7B] tabular-nums whitespace-nowrap">
                              {formatEuro(lot.startingBid)}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {lot.currentBid > 0 ? (
                                <div>
                                  <span className="font-mono font-bold text-[#1E5941] tabular-nums">
                                    {formatEuro(lot.currentBid)}
                                  </span>
                                  <span className="block text-[10px] font-mono text-[#5D6C7B] tabular-nums">
                                    {lot.bidCount}x
                                  </span>
                                </div>
                              ) : (
                                <span className="font-mono text-xs text-[#5D6C7B]">—</span>
                              )}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              {lot.highestBidderNumber ? (
                                <div>
                                  <span className="text-xs font-bold text-[#19706D]">
                                    {lot.highestBidderNumber}
                                  </span>
                                  {bidderProfile?.companyName && (
                                    <span className="block text-[11px] text-[#5D6C7B] truncate max-w-[130px]">
                                      {bidderProfile.companyName}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-xs text-[#5D6C7B]">—</span>
                              )}
                            </td>
                            <td
                              className="py-3 px-4 whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <select
                                aria-label={`Status voor ${lot.title || lot.artist}`}
                                value={lot.status}
                                onChange={(e) =>
                                  void updateArtwork(lot.id, {
                                    status: e.target.value as LotStatus,
                                  })
                                }
                                className="min-h-[32px] px-2 py-1 rounded-[8px] border border-[#E5E5E5] bg-white text-xs font-semibold text-[#363E49]"
                              >
                                <option value="live">Open</option>
                                <option value="sold">Toegewezen</option>
                                <option value="passed">Afgesloten</option>
                              </select>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedDeskLotId(lot.id);
                                }}
                                className={`min-h-[32px] px-3 py-1 rounded-[8px] text-xs font-bold cursor-pointer ${
                                  isSelected
                                    ? 'bg-[#19706D] text-white'
                                    : 'border border-[#E5E5E5] bg-white text-[#363E49] hover:border-[#19706D]'
                                }`}
                              >
                                {isSelected ? 'Geselecteerd' : 'Selecteer'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Live activiteit: laatste inschrijvingen & laatste biedingen */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="border border-[#E5E5E5] bg-white rounded-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-[#E5E5E5] flex items-center justify-between gap-3">
                  <h3 className="font-display text-lg font-bold text-[#19706D]">
                    Laatste inschrijvingen ({allKnownBidderNumbers.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('overview')}
                    className="text-xs font-bold text-[#3C7F90] hover:text-[#19706D] cursor-pointer"
                  >
                    Alle bekijken
                  </button>
                </div>
                {allKnownBidderNumbers.length === 0 ? (
                  <p className="p-5 text-xs text-[#5D6C7B]">
                    Nog geen bezoekers ingeschreven. Zodra iemand zich aanmeldt verschijnt de naam hier meteen.
                  </p>
                ) : (
                  <div className="divide-y divide-[#E5E5E5]">
                    {allKnownBidderNumbers
                      .map((num) => {
                        const profile = billingByBidderNumber.get(num);
                        const summary = bidders.find(
                          (b) => b.bidderNumber.toLowerCase() === num.toLowerCase()
                        );
                        return {
                          key: num,
                          name: profile?.name || num,
                          email: profile?.email || '',
                          phone: profile?.phone || '',
                          registeredAt:
                            profile?.registeredAt || summary?.registeredAt || '',
                        };
                      })
                      .sort(
                        (a, b) =>
                          new Date(b.registeredAt || 0).getTime() -
                          new Date(a.registeredAt || 0).getTime()
                      )
                      .slice(0, 6)
                      .map((item) => (
                        <div
                          key={item.key}
                          className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-[#363E49] truncate">
                              {item.name}
                            </p>
                            {(item.email || item.phone) && (
                              <p className="text-[#5D6C7B] truncate">
                                {[item.email, item.phone].filter(Boolean).join(' · ')}
                              </p>
                            )}
                          </div>
                          <span className="font-mono text-[11px] text-[#5D6C7B] tabular-nums shrink-0">
                            {item.registeredAt ? formatTimeShort(item.registeredAt) : '—'}
                          </span>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              <div className="border border-[#E5E5E5] bg-white rounded-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-[#E5E5E5] flex items-center justify-between gap-3">
                  <h3 className="font-display text-lg font-bold text-[#19706D]">
                    Laatste biedingen ({bids.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('ledger')}
                    className="text-xs font-bold text-[#3C7F90] hover:text-[#19706D] cursor-pointer"
                  >
                    Alle bekijken
                  </button>
                </div>
                {bids.length === 0 ? (
                  <p className="p-5 text-xs text-[#5D6C7B]">
                    Nog geen biedingen binnengekomen. Elk bod verschijnt hier rechtstreeks.
                  </p>
                ) : (
                  <div className="divide-y divide-[#E5E5E5]">
                    {bids.slice(0, 6).map((bid) => (
                      <div
                        key={bid.id}
                        className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-[#363E49] truncate">
                            {bid.bidderNumber}
                          </p>
                          <p className="text-[#5D6C7B] truncate">
                            {bid.artworkTitle}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-mono font-bold text-[#1E5941] tabular-nums">
                            {formatEuro(bid.amount)}
                          </p>
                          <p className="font-mono text-[10px] text-[#5D6C7B] tabular-nums">
                            {formatTimeShort(bid.createdAt)} · {formatBidSourceLabel(bid.source)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 1: GROOT OVERZICHT INSCHRIJVINGEN & KOPERS VAN DE KUNSTWERKEN */}
        {activeTab === 'overview' && (
          <div className="space-y-10">
            {/* 4 Overzichtsblokken (enkel voor beheerders) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="border border-[#E5E5E5] bg-white rounded-2xl p-5">
                <p className="text-[11px] font-bold uppercase tracking-widest text-[#5D6C7B]">
                  Inschrijvingen
                </p>
                <p className="font-mono text-3xl font-bold text-[#19706D] tabular-nums mt-1">
                  {allKnownBidderNumbers.length}
                </p>
                <p className="text-xs text-[#5D6C7B] mt-1">Geregistreerde personen</p>
              </div>
              <div className="border border-[#E5E5E5] bg-white rounded-2xl p-5">
                <p className="text-[11px] font-bold uppercase tracking-widest text-[#5D6C7B]">
                  Leidende bieders / kopers
                </p>
                <p className="font-mono text-3xl font-bold text-[#1E5941] tabular-nums mt-1">
                  {leadingBiddersCount}
                </p>
                <p className="text-xs text-[#5D6C7B] mt-1">Met minstens 1 hoogste bod</p>
              </div>
              <div className="border border-[#E5E5E5] bg-white rounded-2xl p-5">
                <p className="text-[11px] font-bold uppercase tracking-widest text-[#5D6C7B]">
                  Werken met hoogste bod
                </p>
                <p className="font-mono text-3xl font-bold text-[#363E49] tabular-nums mt-1">
                  {lotsWithBids.length} <span className="text-base font-normal text-[#5D6C7B]">/ {artworks.length}</span>
                </p>
                <p className="text-xs text-[#5D6C7B] mt-1">
                  {lotsWithBids.filter((l) => l.status === 'sold').length} definitief verkocht
                </p>
              </div>
              <div className="border border-[#B4C232]/60 bg-[#F0F3E1] rounded-2xl p-5">
                <p className="text-[11px] font-bold uppercase tracking-widest text-[#1E5941]">
                  Interne veilingopbrengst
                </p>
                <p className="font-mono text-3xl font-bold text-[#1E5941] tabular-nums mt-1">
                  {formatEuro(totalRealizedAmount)}
                </p>
                <p className="text-xs text-[#1E5941]/80 mt-1">Enkel zichtbaar in Beheer</p>
              </div>
            </div>

            {/* Zoekbalk & Snelfilters */}
            <div className="border border-[#E5E5E5] bg-white rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="relative flex-1 max-w-xl">
                <Search
                  className="w-4 h-4 text-[#5D6C7B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={overviewSearch}
                  onChange={(e) => setOverviewSearch(e.target.value)}
                  placeholder="Zoek op naam, bedrijf, e-mail, btw-nummer of titel schilderij..."
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-[12px] border border-[#E5E5E5] text-sm text-[#363E49] focus:outline-none focus:border-[#19706D]"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'all', label: `Alle inschrijvingen (${allKnownBidderNumbers.length})` },
                    { id: 'with_bids', label: 'Met uitgebrachte biedingen' },
                    { id: 'leading', label: `Met hoogste bod (${leadingBiddersCount})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setOverviewFilter(f.id)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-[10px] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      overviewFilter === f.id
                        ? 'bg-[#19706D] text-white'
                        : 'bg-[#F7F7F7] text-[#363E49] hover:bg-[#DEE9EC]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* OVERZICHT 1: ALLE INSCHRIJVINGEN GEKOPPELD AAN PERSOON + BIEDINGEN + HOOGSTE BOD */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E5E5] pb-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-[#19706D] inline-flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Overzicht 1 · Inschrijvingen &amp; Biedingen</span>
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#363E49] mt-0.5">
                    Inschrijvingen gekoppeld aan persoon en biedingen
                  </h2>
                </div>
                <span className="font-mono text-xs font-semibold text-[#5D6C7B] tabular-nums">
                  {filteredBidderNumbers.length} weergegeven
                </span>
              </div>

              {filteredBidderNumbers.length === 0 ? (
                <div className="border border-[#E5E5E5] bg-white rounded-2xl p-8 text-center text-sm text-[#5D6C7B]">
                  Geen inschrijvingen gevonden die overeenkomen met je zoekfilter.
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredBidderNumbers.map((num, idx) => {
                    const profile: BidderBillingProfile = billingByBidderNumber.get(num) ?? {
                      bidderNumber: num,
                      name: num,
                      companyName: '',
                      vatNumber: '',
                      email: '',
                      phone: '',
                      street: '',
                      postalCode: '',
                      city: '',
                      country: 'België',
                      registeredAt: new Date().toISOString(),
                    };
                    const bidderBids = bidsByBidder.get(num) ?? [];
                    const leadingLots = wonLotsByBidder.get(num) ?? [];
                    const leadingTotal = leadingLots.reduce((sum, l) => sum + l.currentBid, 0);
                    const hasSoldLot = leadingLots.some((l) => l.status === 'sold');

                    return (
                      <div
                        key={num}
                        className={`border rounded-2xl bg-white overflow-hidden ${
                          leadingLots.length > 0
                            ? 'border-[#1E5941]/50 shadow-xs'
                            : 'border-[#E5E5E5]'
                        }`}
                      >
                        {/* Bieder kopbalk: Naam persoon + Inschrijfgegevens + Hoogste bod status */}
                        <div className="p-5 sm:p-6 bg-[#F7F7F7]/70 border-b border-[#E5E5E5] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                          <div className="flex flex-wrap items-start sm:items-center gap-4">
                            <div className="px-4 py-2 rounded-xl bg-[#19706D] text-white text-base sm:text-lg font-bold shrink-0">
                              {num}
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="font-display text-lg font-bold text-[#363E49]">
                                  {profile.name}
                                </h3>
                                {profile.companyName && (
                                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-md bg-[#DEE9EC] text-[#19706D]">
                                    {profile.companyName}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-[#5D6C7B] mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                                <span className="font-mono font-semibold text-[#363E49]">
                                  BTW: {profile.vatNumber || 'Ontbreekt'}
                                </span>
                                <span>·</span>
                                <span>{profile.email || 'Geen e-mail'}</span>
                                {profile.phone && (
                                  <>
                                    <span>·</span>
                                    <span>{profile.phone}</span>
                                  </>
                                )}
                                {profile.street && (
                                  <>
                                    <span>·</span>
                                    <span>
                                      {profile.street}, {profile.postalCode} {profile.city}
                                    </span>
                                  </>
                                )}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                            {leadingLots.length > 0 ? (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F0F3E1] border border-[#B4C232] text-[#1E5941] text-xs font-bold">
                                <Award className="w-4 h-4" aria-hidden="true" />
                                <span>
                                  {hasSoldLot ? 'Koper / Hoogste bod' : 'Hoogste bod'} op {leadingLots.length}{' '}
                                  {leadingLots.length === 1 ? 'werk' : 'werken'} ({formatEuro(leadingTotal)})
                                </span>
                              </span>
                            ) : bidderBids.length > 0 ? (
                              <span className="inline-flex items-center px-3 py-1.5 rounded-xl bg-white border border-[#E5E5E5] text-[#5D6C7B] text-xs font-semibold">
                                Overboden · {bidderBids.length}{' '}
                                {bidderBids.length === 1 ? 'bod' : 'biedingen'}
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-3 py-1.5 rounded-xl bg-white border border-[#E5E5E5] text-[#5D6C7B] text-xs font-medium">
                                Ingeschreven · nog geen bod
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={() => setEditingBilling(profile)}
                              className="min-h-[36px] px-3 py-1.5 rounded-[10px] border border-[#E5E5E5] bg-white text-xs font-semibold text-[#363E49] hover:border-[#19706D] cursor-pointer"
                            >
                              Bewerk
                            </button>
                            <button
                              type="button"
                              onClick={() => openInvoiceModal(profile, leadingLots)}
                              className={`min-h-[36px] px-3 py-1.5 rounded-[10px] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                                leadingLots.length > 0
                                  ? 'bg-[#1E5941] hover:bg-[#19706D] text-white'
                                  : 'border border-[#E5E5E5] bg-white text-[#363E49] hover:border-[#19706D]'
                              }`}
                            >
                              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>
                                {leadingLots.length > 0
                                  ? `Factuur (${leadingLots.length})`
                                  : 'Factuur'}
                              </span>
                            </button>
                          </div>
                        </div>

                        {/* Lijst van alle biedingen die deze inschrijving heeft uitgebracht */}
                        <div className="p-4 sm:p-5">
                          {bidderBids.length === 0 && leadingLots.length === 0 ? (
                            <p className="text-xs text-[#5D6C7B] italic">
                              Deze inschrijving heeft nog geen bod uitgebracht op een kunstwerk.
                            </p>
                          ) : (
                            <div className="space-y-2">
                              <p className="text-[11px] font-bold uppercase tracking-wider text-[#5D6C7B]">
                                Uitgebrachte biedingen door {profile.name || num} ({bidderBids.length})
                              </p>
                              <div className="divide-y divide-[#E5E5E5] border border-[#E5E5E5] rounded-xl overflow-hidden">
                                {bidderBids.map((bid) => {
                                  const lot = artworkById.get(bid.artworkId);
                                  const isCurrentHighest =
                                    Boolean(lot) &&
                                    lot?.highestBidderNumber === num &&
                                    lot?.currentBid === bid.amount;
                                  const isSoldWinner = isCurrentHighest && lot?.status === 'sold';

                                  return (
                                    <div
                                      key={bid.id}
                                      className={`px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm ${
                                        isCurrentHighest ? 'bg-[#F0F3E1]/65' : 'bg-white'
                                      }`}
                                    >
                                      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                                        <span className="font-bold text-[#363E49] truncate">
                                          {bid.artworkTitle || lot?.artist || ''}
                                        </span>
                                        {lot && lot.title && (
                                          <span className="text-xs text-[#5D6C7B] truncate">
                                            ({lot.artist})
                                          </span>
                                        )}
                                      </div>

                                      <div className="flex flex-wrap items-center gap-3 shrink-0">
                                        <span className="font-mono text-xs text-[#5D6C7B] tabular-nums">
                                          {formatTimeShort(bid.createdAt)} ·{' '}
                                          {formatBidSourceLabel(bid.source)}
                                        </span>
                                        <span className="font-mono text-sm font-bold text-[#363E49] tabular-nums">
                                          {formatEuro(bid.amount)}
                                        </span>
                                        {isSoldWinner ? (
                                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1E5941] text-white text-[11px] font-bold">
                                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                            <span>KOPER / GEWONNEN</span>
                                          </span>
                                        ) : isCurrentHighest ? (
                                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#19706D] text-white text-[11px] font-bold">
                                            <Award className="w-3.5 h-3.5" aria-hidden="true" />
                                            <span>HOOGSTE BOD</span>
                                          </span>
                                        ) : (
                                          <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#F7F7F7] text-[#5D6C7B] text-[11px] font-semibold">
                                            Overboden{lot && lot.currentBid > 0 ? ` (nu ${formatEuro(lot.currentBid)})` : ''}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* OVERZICHT 2: KOPERS VAN DE SCHILDERIJEN / KUNSTWERKEN */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E5E5] pb-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-[#1E5941] inline-flex items-center gap-1.5">
                    <Award className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Overzicht 2 · Kopers van de kunstwerken</span>
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#363E49] mt-0.5">
                    Overzicht kopers &amp; hoogste bieders per schilderij/werk
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="min-h-[40px] px-4 py-2 rounded-[10px] bg-[#1E5941] text-white hover:bg-[#19706D] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download Kopersoverzicht (.xlsx)</span>
                </button>
              </div>

              {filteredLotsWithBids.length === 0 ? (
                <div className="border border-[#E5E5E5] bg-white rounded-2xl p-8 text-center text-sm text-[#5D6C7B]">
                  Zodra een bezoeker of de Bieddesk een bod uitbrengt op een kunstwerk verschijnt hier het volledige kopersoverzicht met btw-nummer en factuurknop.
                </div>
              ) : (
                <div className="border border-[#E5E5E5] rounded-2xl bg-white overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[#E5E5E5] bg-[#F7F7F7] text-xs uppercase tracking-wider text-[#5D6C7B]">
                        <th className="py-3.5 px-4 font-bold">Kunstwerk</th>
                        <th className="py-3.5 px-4 font-bold">Status</th>
                        <th className="py-3.5 px-4 font-bold">Koper</th>
                        <th className="py-3.5 px-4 font-bold">Naam, Bedrijf &amp; BTW-nummer</th>
                        <th className="py-3.5 px-4 font-bold">Hoogste bod</th>
                        <th className="py-3.5 px-4 font-bold text-right">Facturatie</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E5E5]">
                      {filteredLotsWithBids.map((lot, idx) => {
                        const buyerNum = lot.highestBidderNumber || 'Onbekende bieder';
                        const profile: BidderBillingProfile = billingByBidderNumber.get(buyerNum) ?? {
                          bidderNumber: buyerNum,
                          name: buyerNum,
                          companyName: '',
                          vatNumber: '',
                          email: '',
                          phone: '',
                          street: '',
                          postalCode: '',
                          city: '',
                          country: 'België',
                          registeredAt: new Date().toISOString(),
                        };
                        const isSold = lot.status === 'sold';

                        return (
                          <tr key={lot.id} className={isSold ? 'bg-[#F0F3E1]/40' : 'hover:bg-[#F7F7F7]'}>
                            <td className="py-4 px-4">
                              <div className="flex items-center gap-3">
                                <ArtworkImageFrame
                                  src={lot.imageUrl}
                                  alt={lot.title || lot.artist}
                                  className="w-14 h-14 shrink-0 rounded-lg border border-[#E5E5E5]"
                                />
                                <div className="min-w-0">
                                  <p className="font-bold text-[#363E49] truncate max-w-[230px]">
                                    {lot.title || lot.artist}
                                  </p>
                                  {lot.title && (
                                    <p className="text-xs text-[#5D6C7B] truncate max-w-[230px]">
                                      {lot.artist}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="py-4 px-4 whitespace-nowrap">
                              {isSold ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1E5941] text-white text-xs font-bold">
                                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Verkocht</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#DEE9EC] text-[#19706D] text-xs font-bold">
                                  <Award className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Hoogste bod</span>
                                </span>
                              )}
                            </td>
                            <td className="py-4 px-4 whitespace-nowrap">
                              <span className="inline-flex items-center px-3 py-1 rounded-lg bg-[#19706D] text-white text-xs sm:text-sm font-bold">
                                {buyerNum}
                              </span>
                            </td>
                            <td className="py-4 px-4">
                              <p className="font-bold text-[#363E49]">
                                {profile.companyName ? `${profile.companyName} — ${profile.name}` : profile.name}
                              </p>
                              <p className="text-xs text-[#5D6C7B] mt-0.5">
                                <span className="font-mono font-semibold text-[#363E49]">
                                  {profile.vatNumber || 'BTW ontbreekt'}
                                </span>
                                {profile.email ? ` · ${profile.email}` : ''}
                                {profile.phone ? ` · ${profile.phone}` : ''}
                              </p>
                              {profile.street && (
                                <p className="text-[11px] text-[#5D6C7B]">
                                  {profile.street}, {profile.postalCode} {profile.city}
                                </p>
                              )}
                            </td>
                            <td className="py-4 px-4 whitespace-nowrap">
                              <p className="font-mono text-base font-bold text-[#1E5941] tabular-nums">
                                {formatEuro(lot.currentBid)}
                              </p>
                              <p className="text-[11px] text-[#5D6C7B] tabular-nums">
                                {lot.bidCount} {lot.bidCount === 1 ? 'bod' : 'biedingen'}
                              </p>
                            </td>
                            <td className="py-4 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingBilling(profile)}
                                  className="min-h-[36px] px-3 py-1.5 rounded-[8px] border border-[#E5E5E5] text-xs font-semibold text-[#363E49] hover:border-[#19706D] cursor-pointer"
                                >
                                  Gegevens
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openInvoiceModal(
                                      profile,
                                      wonLotsByBidder.get(buyerNum) ?? [lot]
                                    )
                                  }
                                  className="min-h-[36px] px-3 py-1.5 rounded-[8px] bg-[#19706D] hover:bg-[#1E5941] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                                >
                                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Factuur</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 1: KUNSTWERKEN */}
        {activeTab === 'inventory' && (
          <div className="border border-[#E5E5E5] rounded-2xl bg-white overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E5E5E5] bg-[#F7F7F7] text-xs uppercase tracking-wider text-[#5D6C7B]">
                  <th className="py-3 px-4 font-bold">Kunstwerk</th>
                  <th className="py-3 px-4 font-bold">Categorie</th>
                  <th className="py-3 px-4 font-bold">Startbod</th>
                  <th className="py-3 px-4 font-bold">Hoogste bod</th>
                  <th className="py-3 px-4 font-bold">Bieder</th>
                  <th className="py-3 px-4 font-bold">Status</th>
                  <th className="py-3 px-4 font-bold text-right">Acties</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E5]">
                {artworks.map((lot) => (
                  <tr key={lot.id} className="hover:bg-[#F7F7F7]">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <ArtworkImageFrame
                          src={lot.imageUrl}
                          alt={lot.title || lot.artist}
                          className="w-12 h-12 shrink-0 rounded-lg border border-[#E5E5E5]"
                        />
                        <div className="min-w-0">
                          <p className="font-bold text-[#363E49] truncate max-w-[230px]">
                            {lot.title || lot.artist}
                          </p>
                          {lot.title && (
                            <p className="text-xs text-[#5D6C7B] truncate max-w-[230px]">
                              {lot.artist}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#5D6C7B] whitespace-nowrap">
                      {lot.category}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-[#5D6C7B] tabular-nums whitespace-nowrap">
                      {formatEuro(lot.startingBid)}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-[#363E49] tabular-nums whitespace-nowrap">
                      {lot.currentBid > 0 ? formatEuro(lot.currentBid) : '—'}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-bold text-[#1E5941] whitespace-nowrap">
                      {lot.highestBidderNumber ?? '—'}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#363E49] whitespace-nowrap">
                      {getStatusLabel(lot.status)}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(lot)}
                          aria-label={`Bewerk ${lot.title || lot.artist}`}
                          className="min-h-[36px] min-w-[36px] rounded-[8px] inline-flex items-center justify-center border border-[#E5E5E5] text-[#363E49] hover:border-[#19706D] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteLot(lot)}
                          aria-label={`Verwijder ${lot.title || lot.artist}`}
                          className="min-h-[36px] min-w-[36px] rounded-[8px] inline-flex items-center justify-center border border-[#E5E5E5] text-[#923636] hover:border-[#923636] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 2: FACTURATIE & BTW-NUMMERS */}
        {activeTab === 'billing' && (
          <div className="space-y-6">
            {/* GDPR & Dataminimalisatie waarborgkaart */}
            <div className="border border-[#B4C232]/60 bg-[#F0F3E1]/65 rounded-2xl p-4 sm:p-5 flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-xl bg-white border border-[#B4C232]/50 text-[#1E5941] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="text-xs text-[#363E49] leading-relaxed space-y-1">
                <p className="font-bold text-[#1E5941]">
                  GDPR / AVG &amp; Belgische facturatiewaarborgen actief
                </p>
                <p className="text-[#5D6C7B]">
                  Alleen geauthenticeerde beheerders hebben toegang tot persoons- en btw-gegevens. Op elke factuur zijn enkel de wettelijk vereiste gegevens zichtbaar (telefoonnummer wordt standaard weggelaten) en op elke gedownloade PDF wordt automatisch de GDPR-verwerkingsclausule en de wettelijke fiscale bewaartermijn (7 jaar voor kopers; 30 dagen wissing voor niet-kopers) vermeld.
                </p>
              </div>
            </div>

            <div className="border border-[#E5E5E5] rounded-2xl bg-white overflow-hidden">
              <div className="p-5 sm:p-6 border-b border-[#E5E5E5] flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-bold text-[#19706D]">
                    Facturatie &amp; Btw-overzicht
                  </h2>
                  <p className="text-xs text-[#5D6C7B] mt-0.5">
                    Factureer op basis van de EenvoudigFactureren-werkwijze (nummering 2026-0001, prestatiedatum, betaling op zicht, Belgische OGM-mededeling en directe PDF-download).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => openInvoiceModal()}
                    className="min-h-[40px] px-4 py-2 rounded-[10px] bg-[#19706D] text-white hover:bg-[#1E5941] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Nieuwe factuur</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportExcel}
                    className="min-h-[40px] px-4 py-2 rounded-[10px] border border-[#E5E5E5] bg-white text-[#363E49] hover:border-[#19706D] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Exporteer facturatielijst (.xlsx)</span>
                  </button>
                </div>
              </div>

              {allKnownBidderNumbers.length === 0 ? (
                <p className="p-8 text-sm text-[#5D6C7B] text-center">
                  Er zijn nog geen bieders ingeschreven met facturatiegegevens.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[#E5E5E5] bg-[#F7F7F7] text-xs uppercase tracking-wider text-[#5D6C7B]">
                        <th className="py-3 px-4 font-bold">Naam koper</th>
                        <th className="py-3 px-4 font-bold">Bedrijf / Contactpersoon</th>
                        <th className="py-3 px-4 font-bold">BTW-nummer</th>
                        <th className="py-3 px-4 font-bold">Factuuradres</th>
                        <th className="py-3 px-4 font-bold">Gewonnen werken</th>
                        <th className="py-3 px-4 font-bold">Totaal</th>
                        <th className="py-3 px-4 font-bold">Factuurstatus</th>
                        <th className="py-3 px-4 font-bold text-right">Factuur</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E5E5]">
                      {allKnownBidderNumbers.map((num) => {
                        const profile: BidderBillingProfile = billingByBidderNumber.get(num) ?? {
                          bidderNumber: num,
                          name: num,
                          companyName: '',
                          vatNumber: '',
                          email: '',
                          phone: '',
                          street: '',
                          postalCode: '',
                          city: '',
                          country: 'België',
                          registeredAt: new Date().toISOString(),
                        };
                        const wonLots = wonLotsByBidder.get(num) ?? [];
                        const totalDue = wonLots.reduce((sum, l) => sum + l.currentBid, 0);
                        const recorded = recordedInvoices[num];

                        return (
                          <tr key={num} className="hover:bg-[#F7F7F7]">
                            <td className="py-3.5 px-4 text-xs font-bold text-[#1E5941] whitespace-nowrap">
                              {num}
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="font-bold text-[#363E49]">
                                {profile.companyName || profile.name}
                              </p>
                              <p className="text-xs text-[#5D6C7B]">
                                {profile.companyName ? `${profile.name} · ` : ''}
                                {profile.email || 'Geen e-mail'}
                                {profile.phone ? ` · ${profile.phone}` : ''}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 font-mono text-xs font-bold text-[#363E49] tabular-nums whitespace-nowrap">
                              {profile.vatNumber ? (
                                profile.vatNumber
                              ) : (
                                <span className="text-[#923636]">Ontbreekt</span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-xs text-[#5D6C7B]">
                              {profile.street ? (
                                <>
                                  {profile.street}, {profile.postalCode} {profile.city}
                                </>
                              ) : (
                                'Nog aan te vullen'
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-xs font-medium text-[#19706D]">
                              {wonLots.length > 0
                                ? wonLots.map((l) => l.title || l.artist).join(', ')
                                : '—'}
                            </td>
                            <td className="py-3.5 px-4 font-mono font-bold text-[#363E49] tabular-nums whitespace-nowrap">
                              {totalDue > 0 ? formatEuro(totalDue) : '—'}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              {recorded ? (
                                <div className="space-y-0.5">
                                  <span
                                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold ${
                                      recorded.paymentStatus === 'paid'
                                        ? 'bg-[#E3F1EC] text-[#1E5941]'
                                        : 'bg-[#F0F3E1] text-[#363E49]'
                                    }`}
                                  >
                                    {recorded.invoiceNumber} ·{' '}
                                    {recorded.paymentStatus === 'paid'
                                      ? 'Betaald'
                                      : 'Openstaand · Op zicht'}
                                  </span>
                                  {recorded.structuredMessage && (
                                    <p className="text-[10px] font-mono text-[#5D6C7B]">
                                      {recorded.structuredMessage}
                                    </p>
                                  )}
                                </div>
                              ) : wonLots.length > 0 ? (
                                <span className="text-xs font-medium text-[#5D6C7B]">
                                  Nog op te maken
                                </span>
                              ) : (
                                <span className="text-xs text-[#9CA3AF]">Geen werken</span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingBilling(profile)}
                                  className="min-h-[36px] px-3 py-1.5 rounded-[8px] border border-[#E5E5E5] text-xs font-semibold text-[#363E49] hover:border-[#19706D] cursor-pointer"
                                >
                                  Gegevens
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openInvoiceModal(profile, wonLots)}
                                  className={`min-h-[36px] px-3 py-1.5 rounded-[8px] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                                    wonLots.length > 0 || recorded
                                      ? 'bg-[#19706D] hover:bg-[#1E5941] text-white'
                                      : 'border border-[#E5E5E5] bg-white text-[#363E49] hover:border-[#19706D]'
                                  }`}
                                >
                                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>
                                    {recorded
                                      ? recorded.invoiceNumber
                                      : wonLots.length > 0
                                        ? `Factuur (${wonLots.length})`
                                        : 'Factuur'}
                                  </span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Instellingen organisator (Leuven 2030 vzw) voor op de factuur */}
            <form
              onSubmit={handleSaveOrganizerSettings}
              className="border border-[#E5E5E5] rounded-2xl bg-white p-6 space-y-5"
            >
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-[#19706D]">
                  Wettelijke afzendergegevens op facturen
                </p>
                <h3 className="font-display text-xl font-bold text-[#363E49] mt-1">
                  Factuurgegevens Leuven 2030 vzw
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#363E49] mb-1">
                    Statutaire benaming
                  </label>
                  <input
                    type="text"
                    value={settingsForm.legalName}
                    onChange={(e) => setSettingsForm({ ...settingsForm, legalName: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 rounded-[10px] text-xs border border-[#E5E5E5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#363E49] mb-1">
                    Ondernemingsnummer / BTW-nummer
                  </label>
                  <input
                    type="text"
                    value={settingsForm.vatNumber}
                    onChange={(e) => setSettingsForm({ ...settingsForm, vatNumber: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 rounded-[10px] text-xs font-mono border border-[#E5E5E5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#363E49] mb-1">
                    Belgisch btw-stelsel
                  </label>
                  <select
                    value={settingsForm.vatMode}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        vatMode: e.target.value as InvoiceVatMode,
                      })
                    }
                    className="w-full min-h-[40px] px-3 py-2 rounded-[10px] text-xs border border-[#E5E5E5] bg-white"
                  >
                    <option value="exempt_charity">Vrijgesteld (art. 44 §2, 12° W.BTW — vzw)</option>
                    <option value="vat_6">6% btw (kunstvoorwerpen KB nr. 20)</option>
                    <option value="vat_21">21% btw (standaardtarief)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#363E49] mb-1">
                    Maatschappelijke zetel (straat + nr.)
                  </label>
                  <input
                    type="text"
                    value={settingsForm.addressLine}
                    onChange={(e) => setSettingsForm({ ...settingsForm, addressLine: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 rounded-[10px] text-xs border border-[#E5E5E5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#363E49] mb-1">
                    Postcode en gemeente
                  </label>
                  <input
                    type="text"
                    value={settingsForm.postalCity}
                    onChange={(e) => setSettingsForm({ ...settingsForm, postalCity: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 rounded-[10px] text-xs border border-[#E5E5E5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#363E49] mb-1">
                    IBAN-rekeningnummer voor betaling
                  </label>
                  <input
                    type="text"
                    value={settingsForm.iban}
                    onChange={(e) => setSettingsForm({ ...settingsForm, iban: e.target.value })}
                    placeholder="bv. BE68 0000 0000 0000"
                    className="w-full min-h-[40px] px-3 py-2 rounded-[10px] text-xs font-mono border border-[#E5E5E5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#363E49] mb-1">
                    BIC-code (voor SEPA QR-code op PDF)
                  </label>
                  <input
                    type="text"
                    value={settingsForm.bic}
                    onChange={(e) => setSettingsForm({ ...settingsForm, bic: e.target.value })}
                    placeholder="bv. GEBABEBB"
                    className="w-full min-h-[40px] px-3 py-2 rounded-[10px] text-xs font-mono border border-[#E5E5E5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#363E49] mb-1">
                    Contact e-mailadres op factuur
                  </label>
                  <input
                    type="email"
                    value={settingsForm.email}
                    onChange={(e) => setSettingsForm({ ...settingsForm, email: e.target.value })}
                    placeholder="info@leuven2030.be"
                    className="w-full min-h-[40px] px-3 py-2 rounded-[10px] text-xs border border-[#E5E5E5]"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[42px] px-5 py-2 rounded-[10px] bg-[#3C7F90] hover:bg-[#19706D] text-white text-xs font-bold cursor-pointer"
                >
                  Factuurgegevens opslaan
                </button>
              </div>
            </form>
          </div>
        )}

        {/* TAB 3: CATALOGUS PDF IMPORT */}
        {activeTab === 'import' && (
          <div className="max-w-3xl">
            <div className="border border-[#E5E5E5] rounded-2xl bg-white p-6 space-y-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-[#19706D]">
                  Officiële catalogus inlezen
                </p>
                <h2 className="font-display text-2xl font-bold text-[#363E49] mt-1">
                  LEUVEN2030_catalogus_kunstveiling_v12.pdf
                </h2>
                <p className="text-sm text-[#5D6C7B] mt-2 leading-relaxed">
                  De bijgewerkte officiële catalogus v12 van Leuven 2030 is reeds ingeladen met alle 45 kunstwerken en afbeeldingen. Via onderstaande upload kan je steeds een nieuwere PDF inlezen.
                </p>
              </div>

              <label className="flex items-center gap-2.5 text-xs font-semibold text-[#363E49] cursor-pointer">
                <input
                  type="checkbox"
                  checked={replaceOnImport}
                  onChange={(e) => setReplaceOnImport(e.target.checked)}
                  className="w-4 h-4 accent-[#19706D]"
                />
                <span>Bestaande catalogus vervangen bij importeren</span>
              </label>

              <label className="block border-2 border-dashed border-[#E5E5E5] hover:border-[#19706D] rounded-xl p-8 text-center cursor-pointer transition-colors bg-[#F7F7F7]">
                <FileUp className="w-8 h-8 text-[#19706D] mx-auto mb-3" aria-hidden="true" />
                <span className="block text-sm font-bold text-[#363E49]">
                  {importingPdf
                    ? 'Catalogus PDF wordt verwerkt...'
                    : 'Kies bijgewerkte catalogus (PDF)'}
                </span>
                <span className="block text-xs text-[#5D6C7B] mt-1">
                  Actieve bron: {auctionState?.catalogPdfName ?? 'LEUVEN2030_catalogus_kunstveiling_v12.pdf'}
                </span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  disabled={importingPdf}
                  onChange={(e) => void handlePdfUpload(e)}
                  className="sr-only"
                />
              </label>

              {pdfPreviewText && (
                <div className="p-4 rounded-xl bg-[#F7F7F7] border border-[#E5E5E5] text-xs font-mono text-[#363E49] max-h-48 overflow-y-auto whitespace-pre-wrap">
                  {pdfPreviewText}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: QR-BORDJES */}
        {activeTab === 'qrcodes' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E5E5] pb-4 no-print">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#19706D]">
                  QR-bordjes voor de tentoonstelling
                </h2>
                <p className="text-xs text-[#5D6C7B] mt-0.5">
                  Elke QR-code verwijst bezoekers rechtstreeks naar het juiste kunstwerk (met startprijs en favorietenknop).
                </p>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[44px] px-4 py-2 rounded-[12px] bg-[#19706D] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Printer className="w-4 h-4" aria-hidden="true" />
                <span>Druk alle bordjes af</span>
              </button>
            </div>

            {/* Eigen domeinnaam voor QR-codes */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSubmitting(true);
                setMessage(null);
                try {
                  await updateAuctionState({ publicBaseUrl: publicDomainInput.trim() || null });
                  setMessage(
                    publicDomainInput.trim()
                      ? `Eigen domein (${publicDomainInput.trim()}) opgeslagen. Alle QR-codes gebruiken nu dit adres.`
                      : 'Eigen domein gewist. QR-codes gebruiken het huidige webadres.'
                  );
                } catch (err) {
                  setMessage(err instanceof Error ? err.message : 'Domeinnaam opslaan mislukt.');
                } finally {
                  setSubmitting(false);
                }
              }}
              className="border border-[#E5E5E5] rounded-2xl bg-white p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4 no-print"
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#19706D]">
                  <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Eigen domeinnaam voor QR-codes (zonder .netlify.app)</span>
                </div>
                <p className="text-xs text-[#5D6C7B] mt-1">
                  Vul hier het eigen domein van Leuven 2030 in (bv. <span className="font-mono text-[#363E49]">https://artforclimate.leuven2030.be</span>) nadat je dit in Netlify hebt gekoppeld via <strong>Domain management</strong>.
                </p>
                <input
                  type="text"
                  value={publicDomainInput}
                  onChange={(e) => setPublicDomainInput(e.target.value)}
                  placeholder="https://artforclimate.leuven2030.be"
                  className="mt-3 w-full min-h-[42px] px-3.5 py-2 rounded-[10px] border border-[#E5E5E5] text-sm font-mono text-[#363E49] focus:outline-none focus:border-[#19706D]"
                />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[42px] px-5 py-2 rounded-[10px] bg-[#3C7F90] hover:bg-[#19706D] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  Domein opslaan
                </button>
              </div>
            </form>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {artworks.map((lot) => (
                <QrCodeCard key={lot.id} artwork={lot} />
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: BIEDGESCHIEDENIS & BIEDERS */}
        {activeTab === 'ledger' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-4 border border-[#E5E5E5] rounded-2xl bg-white overflow-hidden">
              <div className="p-5 border-b border-[#E5E5E5] flex items-center justify-between">
                <h2 className="font-display text-xl font-bold text-[#19706D]">
                  Actieve bieders
                </h2>
                <span className="font-mono text-xs text-[#5D6C7B] tabular-nums">
                  {bidders.length} totaal
                </span>
              </div>
              {bidders.length === 0 ? (
                <p className="p-6 text-sm text-[#5D6C7B]">
                  Nog geen bieders ingeschreven.
                </p>
              ) : (
                <div className="divide-y divide-[#E5E5E5]">
                  {bidders.map((b) => (
                    <div key={b.bidderNumber} className="p-4 flex items-center justify-between gap-4">
                      <span className="text-sm font-bold text-[#1E5941]">
                        {b.bidderNumber}
                      </span>
                      <span className="text-xs text-[#5D6C7B]">{b.city}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-8 border border-[#E5E5E5] rounded-2xl bg-white overflow-hidden">
              <div className="p-5 border-b border-[#E5E5E5] flex items-center justify-between gap-4">
                <h2 className="font-display text-xl font-bold text-[#19706D]">
                  Biedgeschiedenis
                </h2>
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="min-h-[40px] px-4 py-2 rounded-[10px] bg-[#1E5941] text-white hover:bg-[#19706D] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Exporteer Excel (.xlsx)</span>
                </button>
              </div>
              {bids.length === 0 ? (
                <p className="p-6 text-sm text-[#5D6C7B]">
                  Nog geen biedingen uitgebracht.
                </p>
              ) : (
                <div className="divide-y divide-[#E5E5E5] max-h-[540px] overflow-y-auto">
                  {bids.map((bid) => (
                    <div key={bid.id} className="p-4 flex items-center justify-between gap-4 text-sm">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#1E5941]">
                          {bid.bidderNumber}
                        </p>
                        <p className="font-bold text-[#363E49] truncate">{bid.artworkTitle}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono font-bold text-[#19706D] tabular-nums">
                          {formatEuro(bid.amount)}
                        </p>
                        <p className="font-mono text-[11px] text-[#5D6C7B] tabular-nums">
                          {formatTimeShort(bid.createdAt)} · {formatBidSourceLabel(bid.source)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Kunstwerk toevoegen / bewerken venster */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#363E49]/40 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingLot ? 'Kunstwerk bewerken' : 'Nieuw kunstwerk toevoegen'}
        >
          <div className="w-full sm:max-w-2xl bg-white border border-[#E5E5E5] rounded-t-2xl sm:rounded-2xl p-6 max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-4">
              <h2 className="font-display text-2xl font-bold text-[#19706D]">
                {editingLot ? 'Kunstwerk bewerken' : 'Nieuw kunstwerk toevoegen'}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Sluit formulier"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#5D6C7B] hover:text-[#363E49] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveLot} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#363E49] mb-1">
                    Titel van het werk (optioneel)
                  </label>
                  <input
                    type="text"
                    value={formState.title}
                    onChange={(e) => setFormState({ ...formState, title: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-[10px] text-sm border border-[#E5E5E5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#363E49] mb-1">
                    Kunstenaar
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.artist}
                    onChange={(e) => setFormState({ ...formState, artist: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-[10px] text-sm border border-[#E5E5E5]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#363E49] mb-1">
                    Techniek
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.medium}
                    onChange={(e) => setFormState({ ...formState, medium: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-[10px] text-sm border border-[#E5E5E5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#363E49] mb-1">
                    Afmetingen
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.dimensions}
                    onChange={(e) => setFormState({ ...formState, dimensions: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-[10px] text-sm border border-[#E5E5E5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#363E49] mb-1">
                    Status
                  </label>
                  <select
                    value={formState.status}
                    onChange={(e) =>
                      setFormState({ ...formState, status: e.target.value as LotStatus })
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-[10px] text-sm border border-[#E5E5E5] bg-white"
                  >
                    <option value="upcoming">Binnenkort</option>
                    <option value="live">Open voor biedingen</option>
                    <option value="sold">Toegewezen</option>
                    <option value="passed">Afgesloten</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#363E49] mb-1">
                    Startbod (€)
                  </label>
                  <input
                    type="number"
                    required
                    min={50}
                    value={formState.startingBid}
                    onChange={(e) =>
                      setFormState({ ...formState, startingBid: e.target.value })
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-[10px] text-sm font-mono border border-[#E5E5E5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#363E49] mb-1">
                    Eigen foto opladen
                  </label>
                  <label className="block min-h-[42px] px-3 py-2 rounded-[10px] text-xs font-bold text-center border border-[#E5E5E5] hover:border-[#19706D] text-[#363E49] cursor-pointer leading-relaxed">
                    Kies afbeelding
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => void handleArtworkImageFile(e)}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#363E49] mb-1">
                  Beschrijving
                </label>
                <textarea
                  rows={3}
                  value={formState.description}
                  onChange={(e) =>
                    setFormState({ ...formState, description: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-[10px] text-sm border border-[#E5E5E5]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#E5E5E5]">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-[10px] border border-[#E5E5E5] text-xs font-bold text-[#363E49] cursor-pointer"
                >
                  Annuleren
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] px-6 py-2 rounded-[10px] bg-[#3C7F90] hover:bg-[#19706D] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Opslaan...' : editingLot ? 'Wijzigingen bewaren' : 'Kunstwerk toevoegen'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Facturatiegegevens aanvullen/bewerken */}
      {editingBilling && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#363E49]/40 backdrop-blur-xs p-0 sm:p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-label={`Facturatiegegevens voor ${editingBilling.name || editingBilling.bidderNumber}`}
        >
          <div className="w-full sm:max-w-lg bg-white border border-[#E5E5E5] rounded-t-2xl sm:rounded-2xl p-6 max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-4">
              <h2 className="font-display text-xl font-bold text-[#19706D]">
                Facturatiegegevens voor {editingBilling.name || editingBilling.bidderNumber}
              </h2>
              <button
                type="button"
                onClick={() => setEditingBilling(null)}
                aria-label="Sluit venster"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#5D6C7B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveBillingProfile} className="mt-5 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#363E49] mb-1">
                    Bedrijfsnaam / Organisatie (optioneel)
                  </label>
                  <input
                    type="text"
                    value={editingBilling.companyName}
                    onChange={(e) =>
                      setEditingBilling({ ...editingBilling, companyName: e.target.value })
                    }
                    className="w-full min-h-[40px] px-3 py-2 rounded-[10px] text-sm border border-[#E5E5E5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#363E49] mb-1">
                    BTW-nummer (optioneel)
                  </label>
                  <input
                    type="text"
                    value={editingBilling.vatNumber}
                    onChange={(e) =>
                      setEditingBilling({ ...editingBilling, vatNumber: e.target.value })
                    }
                    placeholder="BE 0544.963.123"
                    className="w-full min-h-[40px] px-3 py-2 rounded-[10px] text-sm font-mono border border-[#E5E5E5]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#363E49] mb-1">
                    Contactpersoon
                  </label>
                  <input
                    type="text"
                    required
                    value={editingBilling.name}
                    onChange={(e) =>
                      setEditingBilling({ ...editingBilling, name: e.target.value })
                    }
                    className="w-full min-h-[40px] px-3 py-2 rounded-[10px] text-sm border border-[#E5E5E5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#363E49] mb-1">
                    E-mailadres
                  </label>
                  <input
                    type="email"
                    value={editingBilling.email}
                    onChange={(e) =>
                      setEditingBilling({ ...editingBilling, email: e.target.value })
                    }
                    className="w-full min-h-[40px] px-3 py-2 rounded-[10px] text-sm border border-[#E5E5E5]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#363E49] mb-1">
                  Telefoonnummer
                </label>
                <input
                  type="tel"
                  value={editingBilling.phone ?? ''}
                  onChange={(e) =>
                    setEditingBilling({ ...editingBilling, phone: e.target.value })
                  }
                  placeholder="bv. +32 470 12 34 56"
                  className="w-full min-h-[40px] px-3 py-2 rounded-[10px] text-sm border border-[#E5E5E5]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#363E49] mb-1">
                  Straat en huisnummer
                </label>
                <input
                  type="text"
                  value={editingBilling.street}
                  onChange={(e) =>
                    setEditingBilling({ ...editingBilling, street: e.target.value })
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-[10px] text-sm border border-[#E5E5E5]"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#363E49] mb-1">
                    Postcode
                  </label>
                  <input
                    type="text"
                    value={editingBilling.postalCode}
                    onChange={(e) =>
                      setEditingBilling({ ...editingBilling, postalCode: e.target.value })
                    }
                    className="w-full min-h-[40px] px-3 py-2 rounded-[10px] text-sm font-mono border border-[#E5E5E5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#363E49] mb-1">
                    Gemeente
                  </label>
                  <input
                    type="text"
                    value={editingBilling.city}
                    onChange={(e) =>
                      setEditingBilling({ ...editingBilling, city: e.target.value })
                    }
                    className="w-full min-h-[40px] px-3 py-2 rounded-[10px] text-sm border border-[#E5E5E5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#363E49] mb-1">
                    Land
                  </label>
                  <input
                    type="text"
                    value={editingBilling.country}
                    onChange={(e) =>
                      setEditingBilling({ ...editingBilling, country: e.target.value })
                    }
                    className="w-full min-h-[40px] px-3 py-2 rounded-[10px] text-sm border border-[#E5E5E5]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#E5E5E5]">
                <button
                  type="button"
                  onClick={() => setEditingBilling(null)}
                  className="min-h-[42px] px-4 py-2 rounded-[10px] border border-[#E5E5E5] text-xs font-bold cursor-pointer"
                >
                  Annuleren
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[42px] px-5 py-2 rounded-[10px] bg-[#19706D] text-white text-xs font-bold cursor-pointer"
                >
                  Bewaren
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Factuur & Directe PDF-download (EenvoudigFactureren-werkwijze) */}
      {invoiceTarget && (
        <InvoiceModal
          open={Boolean(invoiceTarget)}
          onClose={() => setInvoiceTarget(null)}
          bidder={invoiceTarget.bidder}
          wonArtworks={invoiceTarget.lots}
          allArtworks={artworks}
          allBidders={allBidderBillingList}
          wonLotsByBidder={wonLotsByBidder}
          organizerSettings={organizerSettings}
          defaultInvoiceNumber={invoiceTarget.invoiceNumber}
          initialPaymentStatus={
            recordedInvoices[invoiceTarget.bidder.bidderNumber]?.paymentStatus ?? 'unpaid'
          }
          onSaveBuyerProfile={updateBillingProfile}
          onInvoiceUpdated={handleInvoiceUpdated}
        />
      )}

      <ResetCatalogModal
        open={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        onSuccess={() =>
          setMessage(
            'Catalogus hersteld: alle biedingen zijn gewist en alle werken staan opnieuw op de startprijs.'
          )
        }
      />
    </div>
  );
}
