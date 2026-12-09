import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { InvoiceOrganizerSettings, InvoiceVatMode } from '../types/auction';
import { formatDateBelgian, formatEuroExact, getVatModeDetails } from './format';

export type InvoicePaymentStatus = 'unpaid' | 'paid';
export type InvoicePaymentTerm = 'op_zicht' | '14_days' | '30_days' | 'custom';

export interface InvoiceLineItem {
  id: string;
  type?: 'item' | 'subtotal';
  artworkId?: string;
  title: string;
  subtitle: string;
  quantity: number;
  unitPrice: number;
  discountPercent?: number;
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
  deliveryDate: string; // YYYY-MM-DD (prestatie-/leveringsdatum)
  dueDate: string; // YYYY-MM-DD
  paymentTerm?: InvoicePaymentTerm;
  paymentStatus: InvoicePaymentStatus;
  vatMode: InvoiceVatMode;
  organizer: InvoiceOrganizerSettings;
  buyer: InvoiceBuyerDetails;
  showEmailOnInvoice: boolean;
  showPhoneOnInvoice: boolean;
  useStructuredReference: boolean;
  structuredMessage: string;
  referenceText: string;
  notes: string;
  items: InvoiceLineItem[];
}

export const GDPR_INVOICE_NOTICE =
  'GDPR / AVG: De persoonsgegevens op deze factuur worden uitsluitend verwerkt door Leuven Klimaatneutraal 2030 vzw voor de financiële afhandeling van de kunstveiling Art for Climate en conform de wettelijke fiscale bewaarplicht (7 jaar). Rechten (inzage/verbetering): info@leuven2030.be.';

/**
 * Genereert een geldige Belgische gestructureerde mededeling (OGM)
 * volgens de Modulo 97-regel: +++XXX/XXXX/XXXXX+++
 */
export function buildBelgianStructuredMessage(seedText: string): string {
  const digitsOnly = seedText.replace(/\D/g, '');
  const base10 = (digitsOnly || '20260001').slice(-10).padStart(10, '0');
  const numericVal = Number.parseInt(base10, 10);
  const mod = Number.isFinite(numericVal) ? numericVal % 97 : 1;
  const check = mod === 0 ? 97 : mod;
  const full12 = `${base10}${String(check).padStart(2, '0')}`;
  return `+++${full12.slice(0, 3)}/${full12.slice(3, 7)}/${full12.slice(7, 12)}+++`;
}

export function computeLineNet(item: InvoiceLineItem): number {
  if (item.type === 'subtotal') return 0;
  const qty = Math.max(0, item.quantity);
  const price = Math.max(0, item.unitPrice);
  const discount = Math.min(100, Math.max(0, item.discountPercent ?? 0));
  const raw = qty * price * (1 - discount / 100);
  return Math.round(raw * 100) / 100;
}

export function computeInvoiceTotals(items: InvoiceLineItem[], vatMode: InvoiceVatMode) {
  const vatInfo = getVatModeDetails(vatMode);
  const subtotal = items.reduce((sum, item) => sum + computeLineNet(item), 0);
  const roundedSubtotal = Math.round(subtotal * 100) / 100;
  const vatAmount = Math.round(roundedSubtotal * vatInfo.rate * 100) / 100;
  const totalAmount = Math.round((roundedSubtotal + vatAmount) * 100) / 100;
  return {
    vatInfo,
    subtotal: roundedSubtotal,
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
  const remittance = (
    data.useStructuredReference && data.structuredMessage
      ? data.structuredMessage
      : data.referenceText || data.invoiceNumber || 'Art for Climate'
  )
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
  const BORDER: [number, number, number] = [224, 228, 232];
  const SMOKE: [number, number, number] = [247, 248, 250];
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
  const deliveryLabel = formatDateBelgian(
    parseIsoDateLocal(data.deliveryDate || data.issueDate)
  );
  const dueLabel = formatDateBelgian(parseIsoDateLocal(data.dueDate));
  const safeInvoiceNum = (data.invoiceNumber || '2026-0001').trim();
  const isOnSight =
    data.paymentTerm === 'op_zicht' ||
    (!data.paymentTerm && data.dueDate <= data.issueDate);
  const activePaymentRef =
    data.useStructuredReference && data.structuredMessage
      ? data.structuredMessage
      : data.referenceText || safeInvoiceNum;

  // Bovenste merkaccentlijn
  doc.setFillColor(...TEAL);
  doc.rect(0, 0, pageWidth, 3, 'F');

  // EenvoudigFactureren koptekst: Logo links, Afzendergegevens rechts
  let y = 13;
  if (logoPng) {
    const logoH = 10.5;
    const logoW = Math.min(36, logoH * logoPng.aspectRatio);
    doc.addImage(logoPng.dataUrl, 'PNG', marginX, y, logoW, logoH);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(...TEAL);
    doc.text('Art for Climate', marginX + logoW + 3, y + 7);
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(...TEAL);
    doc.text('Leuven 2030 · Art for Climate', marginX, y + 6);
  }

  // Afzendergegevens rechts bovenaan (typisch EenvoudigFactureren)
  const senderLines = [
    data.organizer.legalName,
    data.organizer.addressLine,
    `${data.organizer.postalCity}, ${data.organizer.country}`,
    `Ondernemingsnr. / BTW: ${data.organizer.vatNumber}`,
    data.organizer.courtDistrict ? `RPR ${data.organizer.courtDistrict}` : '',
    data.organizer.iban
      ? `IBAN: ${data.organizer.iban}${data.organizer.bic ? ` · BIC: ${data.organizer.bic}` : ''}`
      : '',
    data.organizer.email || '',
  ].filter(Boolean);

  let sy = y + 2;
  senderLines.forEach((line, idx) => {
    doc.setFont('helvetica', idx === 0 ? 'bold' : 'normal');
    doc.setFontSize(idx === 0 ? 9.5 : 8);
    doc.setTextColor(...(idx === 0 ? SLATE : MUTED));
    doc.text(line, pageWidth - marginX, sy, { align: 'right' });
    sy += 4.1;
  });

  y = Math.max(y + 22, sy + 3);

  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.35);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 7;

  // Documenttitel & Klantblok ("Aan:") — EenvoudigFactureren 2-koloms indeling
  const leftColW = 86;
  const rightColX = marginX + 94;
  const rightColW = contentWidth - 94;

  // Links: FACTUUR + documentvelden
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(21);
  doc.setTextColor(...TEAL);
  doc.text('FACTUUR', marginX, y + 2);

  // Statusbadge naast FACTUUR
  const statusText = data.paymentStatus === 'paid' ? 'BETAALD' : 'OPENSTAAND';
  const statusFg = data.paymentStatus === 'paid' ? DARK_GREEN : AMBER;
  const statusBg = data.paymentStatus === 'paid' ? SAGE_BG : AMBER_BG;
  doc.setFillColor(...statusBg);
  doc.roundedRect(marginX + 38, y - 4, 25, 5.5, 1.2, 1.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...statusFg);
  doc.text(statusText, marginX + 50.5, y - 0.3, { align: 'center' });

  let docY = y + 9.5;
  const docRows: Array<[string, string, boolean]> = [
    ['Factuurnummer:', safeInvoiceNum, true],
    ['Factuurdatum:', issueLabel, false],
    ['Prestatiedatum:', deliveryLabel, false],
    ['Betaaltermijn:', isOnSight ? 'Op zicht' : `Tot ${dueLabel}`, isOnSight],
  ];
  if (activePaymentRef) {
    docRows.push(['Mededeling:', activePaymentRef, true]);
  }
  for (const [label, val, bold] of docRows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text(label, marginX, docY);
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setTextColor(...SLATE);
    const wrappedVal = doc.splitTextToSize(val, leftColW - 32) as string[];
    doc.text(wrappedVal[0] || '', marginX + 32, docY);
    docY += 4.7;
  }

  // Rechts: Klantblok ("Aan:")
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
    buyerLines.push(`Btw-nr: ${data.buyer.vatNumber}`);
  } else {
    buyerLines.push('Particuliere aankoop');
  }
  if (data.showEmailOnInvoice && data.buyer.email) {
    buyerLines.push(data.buyer.email);
  }
  if (data.showPhoneOnInvoice && data.buyer.phone) {
    buyerLines.push(`Tel: ${data.buyer.phone}`);
  }

  const buyerCardH = 10 + buyerLines.length * 4.5 + 3;
  doc.setFillColor(...SMOKE);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(rightColX, y - 5, rightColW, buyerCardH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...TEAL);
  doc.text('Aan:', rightColX + 4, y + 0.5);

  let ry = y + 5.8;
  buyerLines.forEach((line, idx) => {
    doc.setFont('helvetica', idx === 0 ? 'bold' : 'normal');
    doc.setFontSize(idx === 0 ? 9.5 : 8.4);
    doc.setTextColor(...(idx === 0 ? SLATE : MUTED));
    const wrapped = doc.splitTextToSize(line, rightColW - 8) as string[];
    doc.text(wrapped[0] || '', rightColX + 4, ry);
    ry += 4.5;
  });

  y = Math.max(docY + 2, y - 5 + buyerCardH + 6);

  // Veilingcontextbalk
  doc.setFillColor(...SAGE_BG);
  doc.setDrawColor(180, 194, 50);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, y, contentWidth, 9.5, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...DARK_GREEN);
  doc.text(
    'Kunstveiling Art for Climate — Leuven 2030 · Ten voordele van het Leuvens Klimaatfonds',
    marginX + 4,
    y + 6
  );
  y += 14;

  // EenvoudigFactureren Factuurtabel
  const hasAnyDiscount = data.items.some(
    (it) => it.type !== 'subtotal' && (it.discountPercent ?? 0) > 0
  );

  const colDescX = marginX + 3;
  const colQtyX = hasAnyDiscount ? marginX + 94 : marginX + 106;
  const colUnitX = hasAnyDiscount ? marginX + 120 : marginX + 134;
  const colDiscX = marginX + 136;
  const colVatX = marginX + 151;
  const colTotalX = pageWidth - marginX - 3;

  const drawTableHeader = (startY: number) => {
    doc.setFillColor(...SMOKE);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.3);
    doc.rect(marginX, startY, contentWidth, 8, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text('OMSCHRIJVING', colDescX, startY + 5.2);
    doc.text('AANTAL', colQtyX, startY + 5.2, { align: 'right' });
    doc.text('EENHEIDSPRIJS', colUnitX, startY + 5.2, { align: 'right' });
    if (hasAnyDiscount) {
      doc.text('KORTING', colDiscX, startY + 5.2, { align: 'right' });
    }
    doc.text('BTW', colVatX, startY + 5.2, { align: 'right' });
    doc.text('TOTAAL', colTotalX, startY + 5.2, { align: 'right' });
    return startY + 8;
  };

  y = drawTableHeader(y);

  const itemsToRender =
    data.items.length > 0
      ? data.items
      : [
          {
            id: 'empty',
            title: 'Geen factuurregels toegevoegd',
            subtitle: '',
            quantity: 1,
            unitPrice: 0,
          },
        ];

  let runningSectionSubtotal = 0;

  for (let i = 0; i < itemsToRender.length; i++) {
    const item = itemsToRender[i];

    if (item.type === 'subtotal') {
      const subRowH = 9;
      if (y + subRowH > pageHeight - 36) {
        doc.addPage();
        doc.setFillColor(...TEAL);
        doc.rect(0, 0, pageWidth, 2.5, 'F');
        y = drawTableHeader(15);
      }
      doc.setFillColor(...SMOKE);
      doc.setDrawColor(...BORDER);
      doc.rect(marginX, y, contentWidth, subRowH, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(...SLATE);
      doc.text(item.title || 'Subtotaal', colDescX, y + 5.8);
      doc.text(formatEuroExact(runningSectionSubtotal), colTotalX, y + 5.8, {
        align: 'right',
      });
      y += subRowH;
      runningSectionSubtotal = 0;
      continue;
    }

    const lineNet = computeLineNet(item);
    runningSectionSubtotal += lineNet;

    const descMaxW = hasAnyDiscount ? 76 : 86;
    const titleLines = doc.splitTextToSize(item.title || 'Kunstwerk', descMaxW) as string[];
    const subtitleLines = item.subtitle
      ? (doc.splitTextToSize(item.subtitle, descMaxW) as string[])
      : [];
    const rowHeight = Math.max(
      11,
      4 + titleLines.length * 4 + subtitleLines.length * 3.4 + 2.5
    );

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

    const numY = y + 5.2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...SLATE);
    doc.text(String(item.quantity), colQtyX, numY, { align: 'right' });
    doc.text(formatEuroExact(item.unitPrice), colUnitX, numY, { align: 'right' });
    if (hasAnyDiscount) {
      doc.text(`${item.discountPercent ?? 0}%`, colDiscX, numY, { align: 'right' });
    }
    doc.text(`${Math.round(vatInfo.rate * 100)}%`, colVatX, numY, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(formatEuroExact(lineNet), colTotalX, numY, { align: 'right' });

    y += rowHeight;
  }

  y += 6;

  // Controleer ruimte voor totalen + betaalinstructies + footer
  const neededBottomHeight = 80;
  if (y + neededBottomHeight > pageHeight - 12) {
    doc.addPage();
    doc.setFillColor(...TEAL);
    doc.rect(0, 0, pageWidth, 2.5, 'F');
    y = 16;
  }

  // Totalenblok rechts + Notitie links (EenvoudigFactureren indeling)
  const totalsW = 80;
  const totalsX = pageWidth - marginX - totalsW;

  if (data.notes.trim()) {
    const noteW = contentWidth - totalsW - 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...TEAL);
    doc.text('FACTUURNOTITIE', marginX, y + 3.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.1);
    doc.setTextColor(...SLATE);
    const noteLines = doc.splitTextToSize(data.notes.trim(), noteW) as string[];
    doc.text(noteLines.slice(0, 5), marginX, y + 8);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED);
  doc.text('Subtotaal (excl. btw)', totalsX, y + 4);
  doc.setTextColor(...SLATE);
  doc.text(formatEuroExact(subtotal), pageWidth - marginX, y + 4, { align: 'right' });

  doc.setTextColor(...MUTED);
  doc.text(
    `Btw ${Math.round(vatInfo.rate * 100)}% over ${formatEuroExact(subtotal)}`,
    totalsX,
    y + 9.5
  );
  doc.setTextColor(...SLATE);
  doc.text(formatEuroExact(vatAmount), pageWidth - marginX, y + 9.5, { align: 'right' });

  const totalBoxY = y + 13;
  doc.setFillColor(...TEAL);
  doc.roundedRect(totalsX - 2, totalBoxY, totalsW + 2, 9.5, 1.8, 1.8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text(
    data.paymentStatus === 'paid' ? 'Totaal voldaan (incl. btw)' : 'Totaal te betalen',
    totalsX + 2,
    totalBoxY + 6.2
  );
  doc.text(formatEuroExact(totalAmount), pageWidth - marginX - 2, totalBoxY + 6.2, {
    align: 'right',
  });

  y = totalBoxY + 16;

  // Betaalinstructies + OGM + optionele SEPA QR
  const payBoxH = qrDataUrl ? 28 : 21;
  doc.setFillColor(...SMOKE);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, contentWidth, payBoxH, 2, 2, 'FD');

  if (qrDataUrl) {
    doc.addImage(qrDataUrl, 'PNG', marginX + 3.5, y + 2.5, 23, 23);
  }

  const payTextX = qrDataUrl ? marginX + 30 : marginX + 4;
  const payTextW = qrDataUrl ? contentWidth - 34 : contentWidth - 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...TEAL);
  doc.text(
    data.paymentStatus === 'paid'
      ? 'BETALINGSBEVESTIGING'
      : isOnSight
        ? 'BETALING OP ZICHT'
        : 'BETALINGSINSTRUCTIES',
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
            ? `Gelieve ${formatEuroExact(totalAmount)} ${timingPhrase} op rekening ${data.organizer.iban}${data.organizer.bic ? ` (BIC: ${data.organizer.bic})` : ''} t.n.v. ${data.organizer.legalName} met mededeling ${activePaymentRef}. Scan de QR-code met uw bankapp.`
            : `Gelieve ${formatEuroExact(totalAmount)} ${timingPhrase} op het rekeningnummer van ${data.organizer.legalName} met mededeling ${activePaymentRef}.`;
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

  // Paginanummers bij meerdere pagina's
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
