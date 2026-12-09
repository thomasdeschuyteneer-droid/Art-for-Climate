import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { InvoiceOrganizerSettings, InvoiceVatMode } from '../types/auction';
import { formatDateBelgian, formatEuroExact, getVatModeDetails } from './format';

export type InvoicePaymentStatus = 'unpaid' | 'paid';
export type InvoicePaymentTerm = 'op_zicht' | '14_days' | '30_days' | 'custom';

export interface InvoiceLineItem {
  id: string;
  artworkId?: string;
  title: string;
  subtitle: string;
  quantity: number;
  unitPrice: number;
}

export interface InvoiceBuyerDetails {
  bidderNumber: string;
  name: string;
  companyName: string;
  street: string;
  postalCode: string;
  city: string;
  country: string;
  vatNumber: string;
  email: string;
  phone: string;
}

export interface InvoiceDocumentData {
  invoiceNumber: string;
  issueDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  paymentTerm?: InvoicePaymentTerm;
  paymentStatus: InvoicePaymentStatus;
  vatMode: InvoiceVatMode;
  organizer: InvoiceOrganizerSettings;
  buyer: InvoiceBuyerDetails;
  showEmailOnInvoice: boolean;
  showPhoneOnInvoice: boolean;
  referenceText: string;
  notes: string;
  items: InvoiceLineItem[];
}

export const GDPR_INVOICE_NOTICE =
  'GDPR / AVG: De persoonsgegevens op deze factuur worden uitsluitend verwerkt door Leuven Klimaatneutraal 2030 vzw voor de financiële afhandeling van de kunstveiling Art for Climate en conform de wettelijke fiscale bewaarplicht (7 jaar). Rechten (inzage/verbetering): info@leuven2030.be.';

export function computeInvoiceTotals(items: InvoiceLineItem[], vatMode: InvoiceVatMode) {
  const vatInfo = getVatModeDetails(vatMode);
  const subtotal = items.reduce(
    (sum, item) => sum + Math.max(0, item.quantity) * Math.max(0, item.unitPrice),
    0
  );
  const vatAmount = Math.round(subtotal * vatInfo.rate * 100) / 100;
  const totalAmount = Math.round((subtotal + vatAmount) * 100) / 100;
  return {
    vatInfo,
    subtotal,
    vatAmount,
    totalAmount,
  };
}

export function buildSepaQrPayload(
  data: InvoiceDocumentData,
  totalAmount: number
): string | null {
  const cleanIban = (data.organizer.iban || '').replace(/\s+/g, '').toUpperCase();
  if (!cleanIban || cleanIban.length < 12 || totalAmount <= 0 || data.paymentStatus === 'paid') {
    return null;
  }
  const cleanBic = (data.organizer.bic || '').replace(/\s+/g, '').toUpperCase();
  const beneficiary = (data.organizer.legalName || 'Leuven Klimaatneutraal 2030 vzw')
    .trim()
    .slice(0, 70);
  const remittance = (data.referenceText || data.invoiceNumber || 'Art for Climate')
    .trim()
    .slice(0, 140);

  return [
    'BCD',
    '002',
    '1',
    'SCT',
    cleanBic,
    beneficiary,
    cleanIban,
    `EUR${totalAmount.toFixed(2)}`,
    '',
    remittance,
  ].join('\n');
}

export async function generateSepaQrDataUrl(
  data: InvoiceDocumentData,
  totalAmount: number
): Promise<string | null> {
  const payload = buildSepaQrPayload(data, totalAmount);
  if (!payload) return null;
  try {
    return await QRCode.toDataURL(payload, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 240,
      color: {
        dark: '#19706D',
        light: '#FFFFFF',
      },
    });
  } catch {
    return null;
  }
}

async function loadBrandLogoPng(): Promise<{
  dataUrl: string;
  aspectRatio: number;
} | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timeout = window.setTimeout(() => resolve(null), 1500);
    img.onload = () => {
      window.clearTimeout(timeout);
      try {
        const naturalW = img.naturalWidth || 240;
        const naturalH = img.naturalHeight || 72;
        const scale = 3;
        const canvas = document.createElement('canvas');
        canvas.width = naturalW * scale;
        canvas.height = naturalH * scale;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve({
          dataUrl: canvas.toDataURL('image/png'),
          aspectRatio: naturalW / naturalH,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timeout);
      resolve(null);
    };
    img.src = '/leuven2030-logo.svg';
  });
}

function parseIsoDateLocal(isoDate: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    const [y, m, d] = isoDate.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const parsed = new Date(isoDate);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

export async function downloadInvoicePdf(data: InvoiceDocumentData): Promise<string> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const marginX = 16;
  const contentWidth = pageWidth - marginX * 2; // 178mm

  const TEAL: [number, number, number] = [25, 112, 109];
  const DARK_GREEN: [number, number, number] = [30, 89, 65];
  const SLATE: [number, number, number] = [54, 62, 73];
  const MUTED: [number, number, number] = [93, 108, 123];
  const BORDER: [number, number, number] = [229, 229, 229];
  const SMOKE: [number, number, number] = [247, 247, 247];
  const SAGE_BG: [number, number, number] = [240, 243, 225];
  const AMBER: [number, number, number] = [180, 83, 9];
  const AMBER_BG: [number, number, number] = [254, 243, 199];

  const { vatInfo, subtotal, vatAmount, totalAmount } = computeInvoiceTotals(
    data.items,
    data.vatMode
  );
  const [logoPng, qrDataUrl] = await Promise.all([
    loadBrandLogoPng(),
    generateSepaQrDataUrl(data, totalAmount),
  ]);

  const issueLabel = formatDateBelgian(parseIsoDateLocal(data.issueDate));
  const dueLabel = formatDateBelgian(parseIsoDateLocal(data.dueDate));
  const safeInvoiceNum = (data.invoiceNumber || 'AFC-2026-001').trim();

  // Bovenste merkaccentbalk
  doc.setFillColor(...TEAL);
  doc.rect(0, 0, pageWidth, 3.5, 'F');

  let y = 14;

  // Briefhoofd links: logo + organisatie-info
  if (logoPng) {
    const logoH = 10;
    const logoW = Math.min(36, logoH * logoPng.aspectRatio);
    doc.addImage(logoPng.dataUrl, 'PNG', marginX, y, logoW, logoH);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...TEAL);
    doc.text('Art for Climate', marginX + logoW + 3.5, y + 6.7);
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(...TEAL);
    doc.text('Leuven 2030 · Art for Climate', marginX, y + 6);
  }

  // Briefhoofd rechts: FACTUUR + status + kerngegevens
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(...TEAL);
  doc.text('FACTUUR', pageWidth - marginX, y + 6.5, { align: 'right' });

  const statusText = data.paymentStatus === 'paid' ? 'BETAALD' : 'OPENSTAAND';
  const statusFg = data.paymentStatus === 'paid' ? DARK_GREEN : AMBER;
  const statusBg = data.paymentStatus === 'paid' ? SAGE_BG : AMBER_BG;
  const badgeW = 27;
  const badgeH = 5.5;
  const badgeX = pageWidth - marginX - badgeW;
  const badgeY = y + 9.5;
  doc.setFillColor(...statusBg);
  doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...statusFg);
  doc.text(statusText, badgeX + badgeW / 2, badgeY + 3.8, { align: 'center' });

  // Metadatablok rechts onder status
  const isOnSight =
    data.paymentTerm === 'op_zicht' ||
    (!data.paymentTerm && data.dueDate <= data.issueDate);
  let metaY = badgeY + 10.5;
  const metaRows: Array<[string, string, boolean]> = [
    ['Factuurnummer:', safeInvoiceNum, true],
    ['Factuurdatum:', issueLabel, false],
    ['Betaaltermijn:', isOnSight ? 'Op zicht' : `Tot ${dueLabel}`, isOnSight],
  ];
  for (const [label, val, bold] of metaRows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text(label, pageWidth - marginX - 36, metaY, { align: 'right' });
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setTextColor(...SLATE);
    doc.text(val, pageWidth - marginX, metaY, { align: 'right' });
    metaY += 4.6;
  }

  y = Math.max(y + 28, metaY + 2);

  // Scheidingslijn
  doc.setDrawColor(...TEAL);
  doc.setLineWidth(0.5);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 6;

  // Twee kolommen: VAN (organisator) en FACTUUR AAN (koper)
  const colGap = 6;
  const colW = (contentWidth - colGap) / 2;

  const orgLines = [
    data.organizer.legalName,
    data.organizer.addressLine,
    `${data.organizer.postalCity}, ${data.organizer.country}`,
    `Ondernemingsnr. / BTW: ${data.organizer.vatNumber}`,
    data.organizer.courtDistrict ? `RPR ${data.organizer.courtDistrict}` : '',
    data.organizer.email || '',
  ].filter(Boolean);

  const buyerDisplayName = data.buyer.companyName || data.buyer.name || data.buyer.bidderNumber;
  const buyerCityLine = [data.buyer.postalCode, data.buyer.city].filter(Boolean).join(' ');
  const buyerCountryLine = data.buyer.country ? `, ${data.buyer.country}` : '';
  const buyerLines: string[] = [buyerDisplayName];
  if (data.buyer.companyName && data.buyer.name) {
    buyerLines.push(`T.a.v. ${data.buyer.name}`);
  }
  buyerLines.push(data.buyer.street || 'Adres nog aan te vullen');
  if (buyerCityLine || buyerCountryLine) {
    buyerLines.push(`${buyerCityLine}${buyerCountryLine}`.replace(/^,\s*/, ''));
  }
  if (data.buyer.vatNumber) {
    buyerLines.push(`BTW-nummer: ${data.buyer.vatNumber}`);
  } else {
    buyerLines.push('Particuliere aankoop (geen btw-nummer)');
  }
  if (data.showEmailOnInvoice && data.buyer.email) {
    buyerLines.push(data.buyer.email);
  }
  if (data.showPhoneOnInvoice && data.buyer.phone) {
    buyerLines.push(`Tel: ${data.buyer.phone}`);
  }

  const maxCardLines = Math.max(orgLines.length, buyerLines.length);
  const cardH = 12 + maxCardLines * 4.4 + 3;

  // Kaart links: VAN
  doc.setFillColor(...SMOKE);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, colW, cardH, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...TEAL);
  doc.text('VAN', marginX + 4, y + 5.5);

  let ly = y + 10.5;
  orgLines.forEach((line, idx) => {
    doc.setFont('helvetica', idx === 0 ? 'bold' : 'normal');
    doc.setFontSize(idx === 0 ? 9.5 : 8.2);
    doc.setTextColor(...(idx === 0 ? SLATE : MUTED));
    const wrapped = doc.splitTextToSize(line, colW - 8) as string[];
    doc.text(wrapped[0] || '', marginX + 4, ly);
    ly += 4.4;
  });

  // Kaart rechts: FACTUUR AAN
  const rightX = marginX + colW + colGap;
  doc.setFillColor(...SMOKE);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(rightX, y, colW, cardH, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...TEAL);
  doc.text('FACTUUR AAN', rightX + 4, y + 5.5);

  let ry = y + 10.5;
  buyerLines.forEach((line, idx) => {
    doc.setFont('helvetica', idx === 0 ? 'bold' : 'normal');
    doc.setFontSize(idx === 0 ? 9.5 : 8.2);
    doc.setTextColor(...(idx === 0 ? SLATE : MUTED));
    const wrapped = doc.splitTextToSize(line, colW - 8) as string[];
    doc.text(wrapped[0] || '', rightX + 4, ry);
    ry += 4.4;
  });

  y += cardH + 5;

  // Referentie- en veilingsbalk
  doc.setFillColor(...SAGE_BG);
  doc.setDrawColor(180, 194, 50);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, y, contentWidth, 12.5, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...DARK_GREEN);
  doc.text(
    'Kunstveiling Art for Climate — Leuven 2030 · Ten voordele van het Leuvens Klimaatfonds',
    marginX + 4,
    y + 5.2
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...SLATE);
  doc.text(
    `Veiling & afhaling: M Leuven (16 december 2026) · Referentie: ${data.referenceText || safeInvoiceNum}`,
    marginX + 4,
    y + 9.8
  );
  y += 17;

  // Tabel met factuurlijnen
  const colDescX = marginX + 3;
  const colQtyX = marginX + 108;
  const colUnitX = marginX + 135;
  const colVatX = marginX + 152;
  const colTotalX = pageWidth - marginX - 3;

  const drawTableHeader = (startY: number) => {
    doc.setFillColor(...SMOKE);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.3);
    doc.rect(marginX, startY, contentWidth, 8, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text('OMSCHRIJVING / KUNSTWERK', colDescX, startY + 5.3);
    doc.text('AANTAL', colQtyX, startY + 5.3, { align: 'right' });
    doc.text('MAATSTAF', colUnitX, startY + 5.3, { align: 'right' });
    doc.text('BTW', colVatX, startY + 5.3, { align: 'right' });
    doc.text('BEDRAG', colTotalX, startY + 5.3, { align: 'right' });
    return startY + 8;
  };

  y = drawTableHeader(y);

  const itemsToRender =
    data.items.length > 0
      ? data.items
      : [
          {
            id: 'empty',
            title: 'Geen factuurregels geselecteerd',
            subtitle: '',
            quantity: 1,
            unitPrice: 0,
          },
        ];

  for (let i = 0; i < itemsToRender.length; i++) {
    const item = itemsToRender[i];
    const titleLines = doc.splitTextToSize(item.title || 'Kunstwerk', 88) as string[];
    const subtitleLines = item.subtitle
      ? (doc.splitTextToSize(item.subtitle, 88) as string[])
      : [];
    const rowHeight = Math.max(
      11,
      4 + titleLines.length * 4 + subtitleLines.length * 3.4 + 2.5
    );

    // Nieuwe pagina indien nodig
    if (y + rowHeight > pageHeight - 36) {
      doc.addPage();
      doc.setFillColor(...TEAL);
      doc.rect(0, 0, pageWidth, 2.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(...TEAL);
      doc.text(`FACTUUR ${safeInvoiceNum} (vervolg)`, marginX, 11);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...MUTED);
      doc.text(buyerDisplayName, pageWidth - marginX, 11, { align: 'right' });
      y = drawTableHeader(15);
    }

    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.25);
    doc.line(marginX, y + rowHeight, pageWidth - marginX, y + rowHeight);
    doc.line(marginX, y, marginX, y + rowHeight);
    doc.line(pageWidth - marginX, y, pageWidth - marginX, y + rowHeight);

    let textY = y + 4.8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(...SLATE);
    for (const line of titleLines) {
      doc.text(line, colDescX, textY);
      textY += 4;
    }
    if (subtitleLines.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(...MUTED);
      for (const sLine of subtitleLines) {
        doc.text(sLine, colDescX, textY);
        textY += 3.4;
      }
    }

    const lineSubtotal = Math.max(0, item.quantity) * Math.max(0, item.unitPrice);
    const lineVat = Math.round(lineSubtotal * vatInfo.rate * 100) / 100;
    const lineTotal = lineSubtotal + lineVat;

    const numY = y + 5.2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...SLATE);
    doc.text(String(item.quantity), colQtyX, numY, { align: 'right' });
    doc.text(formatEuroExact(item.unitPrice), colUnitX, numY, { align: 'right' });
    doc.text(`${Math.round(vatInfo.rate * 100)}%`, colVatX, numY, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(formatEuroExact(lineTotal), colTotalX, numY, { align: 'right' });

    y += rowHeight;
  }

  y += 6;

  // Controleer ruimte voor totalen + betaalbox + footer
  const neededBottomHeight = 76 + (data.notes.trim() ? 16 : 0);
  if (y + neededBottomHeight > pageHeight - 12) {
    doc.addPage();
    doc.setFillColor(...TEAL);
    doc.rect(0, 0, pageWidth, 2.5, 'F');
    y = 16;
  }

  // Totalenblok rechts + eventuele opmerking links
  const totalsW = 74;
  const totalsX = pageWidth - marginX - totalsW;

  if (data.notes.trim()) {
    const noteW = contentWidth - totalsW - 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...TEAL);
    doc.text('OPMERKING', marginX, y + 3.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...SLATE);
    const noteLines = doc.splitTextToSize(data.notes.trim(), noteW) as string[];
    doc.text(noteLines.slice(0, 5), marginX, y + 8);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.6);
  doc.setTextColor(...MUTED);
  doc.text('Subtotaal (excl. btw)', totalsX, y + 4);
  doc.setTextColor(...SLATE);
  doc.text(formatEuroExact(subtotal), pageWidth - marginX, y + 4, { align: 'right' });

  doc.setTextColor(...MUTED);
  doc.text(`Btw (${vatInfo.label})`, totalsX, y + 9.5);
  doc.setTextColor(...SLATE);
  doc.text(formatEuroExact(vatAmount), pageWidth - marginX, y + 9.5, { align: 'right' });

  // Prominente totaal-balk
  const totalBoxY = y + 13;
  doc.setFillColor(...TEAL);
  doc.roundedRect(totalsX - 2, totalBoxY, totalsW + 2, 9.5, 1.8, 1.8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text(
    data.paymentStatus === 'paid' ? 'Totaal voldaan' : 'Totaal te betalen',
    totalsX + 2,
    totalBoxY + 6.2
  );
  doc.text(formatEuroExact(totalAmount), pageWidth - marginX - 2, totalBoxY + 6.2, {
    align: 'right',
  });

  y = totalBoxY + 16;

  // Betaalinstructies + optionele SEPA QR
  const payBoxH = qrDataUrl ? 28 : 20;
  doc.setFillColor(...SMOKE);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, contentWidth, payBoxH, 2.5, 2.5, 'FD');

  if (qrDataUrl) {
    doc.addImage(qrDataUrl, 'PNG', marginX + 3.5, y + 2.5, 23, 23);
  }

  const payTextX = qrDataUrl ? marginX + 30 : marginX + 4;
  const payTextW = qrDataUrl ? contentWidth - 34 : contentWidth - 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...TEAL);
  doc.text(
    data.paymentStatus === 'paid' ? 'BETALINGSBEVESTIGING' : 'BETALINGSINSTRUCTIES',
    payTextX,
    y + 5.8
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...SLATE);
  const payParagraph =
    data.paymentStatus === 'paid'
      ? `Deze factuur ten bedrage van ${formatEuroExact(totalAmount)} werd reeds voldaan ten voordele van het Leuvens Klimaatfonds. Hartelijk dank voor uw steun.`
      : (() => {
          const timingPhrase = isOnSight
            ? 'onmiddellijk op zicht over te schrijven'
            : `uiterlijk op ${dueLabel} over te schrijven`;
          return data.organizer.iban
            ? `Betaling ${isOnSight ? 'op zicht' : 'voor vervaldatum'}: gelieve ${formatEuroExact(totalAmount)} ${timingPhrase} op rekening ${data.organizer.iban}${data.organizer.bic ? ` (BIC: ${data.organizer.bic})` : ''} t.n.v. ${data.organizer.legalName} met mededeling "${data.referenceText || safeInvoiceNum}". Scan de QR-code met uw bankapp voor directe betaling.`
            : `Betaling ${isOnSight ? 'op zicht' : 'voor vervaldatum'}: gelieve ${formatEuroExact(totalAmount)} ${timingPhrase} op het rekeningnummer van ${data.organizer.legalName} met mededeling "${data.referenceText || safeInvoiceNum}".`;
        })();

  const payLines = doc.splitTextToSize(payParagraph, payTextW) as string[];
  doc.text(payLines, payTextX, y + 10.5);

  y += payBoxH + 6;

  // Wettelijke clausule + GDPR footer
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.25);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 4.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(...SLATE);
  doc.text('Wettelijke btw-vermelding & voorwaarden:', marginX, y);
  y += 3.6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...MUTED);
  const legalLines = doc.splitTextToSize(
    `${vatInfo.legalNote} Op alle facturen van ${data.organizer.legalName} is het Belgisch recht van toepassing (rechtbanken arrondissement ${data.organizer.courtDistrict || 'Leuven'}).`,
    contentWidth
  ) as string[];
  doc.text(legalLines, marginX, y);
  y += legalLines.length * 3.3 + 2.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...MUTED);
  const gdprLines = doc.splitTextToSize(GDPR_INVOICE_NOTICE, contentWidth) as string[];
  doc.text(gdprLines, marginX, y);

  // Paginanummers als er meerdere pagina's zijn
  const totalPages = doc.getNumberOfPages();
  if (totalPages > 1) {
    for (let p = 1; p <= totalPages; p++) {
      doc.setPage(p);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...MUTED);
      doc.text(`Pagina ${p} / ${totalPages}`, pageWidth - marginX, pageHeight - 8, {
        align: 'right',
      });
    }
  }

  const sanitizedFileNum = safeInvoiceNum.replace(/[^a-zA-Z0-9_-]+/g, '-');
  const fileName = `Factuur-${sanitizedFileNum}.pdf`;
  doc.save(fileName);
  return fileName;
}
