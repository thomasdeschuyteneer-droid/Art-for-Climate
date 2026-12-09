import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { extractText, getDocumentProxy } from 'unpdf';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const REPO_DATA_DIR = path.resolve(__dirname, 'data');
const PUBLIC_DIR = path.resolve(__dirname, 'public');
const SRC_CATALOG_FILE = path.resolve(__dirname, 'src', 'data', 'official-catalog.json');
const DATA_CATALOG_FILE = path.resolve(REPO_DATA_DIR, 'official-catalog.json');

function resolveWritableDataDir(): string {
  try {
    fs.mkdirSync(REPO_DATA_DIR, { recursive: true });
    const probe = path.join(REPO_DATA_DIR, `.write-test-${process.pid}`);
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return REPO_DATA_DIR;
  } catch {
    const tmpDir = path.join(os.tmpdir(), 'art-for-climate-data');
    fs.mkdirSync(tmpDir, { recursive: true });
    return tmpDir;
  }
}

const DATA_DIR = resolveWritableDataDir();
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const DB_FILE = path.resolve(DATA_DIR, 'auction-db.json');
const CURRENT_SCHEMA_VERSION = 8;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

type LotStatus = 'upcoming' | 'live' | 'sold' | 'passed';
type HammerStage = 'open' | 'going_once' | 'going_twice' | 'hammer_down';

interface OfficialCatalogItem {
  id: string;
  lotNumber: number;
  title: string;
  artist: string;
  category: string;
  medium: string;
  dimensions: string;
  galleryRoom: string;
  plinthCode: string;
  credit?: string;
  description: string;
  imageUrl: string;
  startingBid: number;
}

interface Artwork {
  id: string;
  lotNumber: number;
  title: string;
  artist: string;
  artistLocation: string;
  year: string;
  category: string;
  medium: string;
  dimensions: string;
  galleryRoom: string;
  plinthCode: string;
  provenance: string;
  climateImpact: string;
  description: string;
  imageUrl: string;
  credit?: string;
  estimateLow: number;
  estimateHigh: number;
  startingBid: number;
  currentBid: number;
  highestBidderNumber: string | null;
  bidCount: number;
  status: LotStatus;
  createdAt: string;
  updatedAt: string;
}

interface Bid {
  id: string;
  artworkId: string;
  lotNumber: number;
  artworkTitle: string;
  bidderNumber: string;
  amount: number;
  source: 'qr' | 'floor' | 'visitor' | 'desk';
  createdAt: string;
}

type InvoiceVatMode = 'exempt_charity' | 'vat_6' | 'vat_21';

interface BidderRecord {
  bidderNumber: string;
  name: string;
  companyName: string;
  vatNumber: string;
  email: string;
  phone: string;
  street: string;
  postalCode: string;
  city: string;
  country: string;
  registeredAt: string;
  pinSalt?: string;
  pinHash?: string;
  sessionToken?: string;
}

interface BidderSummary {
  bidderNumber: string;
  city: string;
  registeredAt: string;
}

interface InvoiceOrganizerSettings {
  legalName: string;
  addressLine: string;
  postalCity: string;
  country: string;
  vatNumber: string;
  courtDistrict: string;
  iban: string;
  bic: string;
  email: string;
  vatMode: InvoiceVatMode;
}

interface AuctionState {
  title: string;
  slogan: string;
  organization: string;
  location: string;
  eventDateLabel: string;
  onSiteOnly: boolean;
  activeLotId: string;
  hammerStage: HammerStage;
  isLiveSessionActive: boolean;
  auctionClosed: boolean;
  lotDurationSeconds: number;
  lotTimerEndsAt: string | null;
  lotTimerRemainingSeconds: number;
  announcement: string;
  catalogPdfName: string | null;
  floorplanImageUrl: string | null;
  publicBaseUrl?: string | null;
  updatedAt: string;
}

interface AdminCredentialRecord {
  username: string;
  passwordHash: string;
  salt: string;
  claimedAt: string;
}

interface AuctionDB {
  schemaVersion: number;
  artworks: Artwork[];
  bids: Bid[];
  bidders: BidderRecord[];
  organizerSettings: InvoiceOrganizerSettings;
  auctionState: AuctionState;
  adminCredential?: AdminCredentialRecord | null;
}

function loadOfficialCatalogSeed(): OfficialCatalogItem[] {
  const candidates = [SRC_CATALOG_FILE, DATA_CATALOG_FILE];
  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const raw = fs.readFileSync(filePath, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    } catch {
      // Probeer volgende locatie
    }
  }
  return [];
}

function createInitialSeed(): AuctionDB {
  const now = new Date();
  const nowIso = now.toISOString();
  const officialItems = loadOfficialCatalogSeed();

  const artworks: Artwork[] = officialItems.map((item) => {
    const startBid = Math.max(50, Math.round(item.startingBid || 500));
    return {
      id: item.id,
      lotNumber: item.lotNumber,
      title: item.title,
      artist: item.artist,
      artistLocation: 'Leuven / België',
      year: '2026',
      category: item.category || 'Beeldende kunst',
      medium: item.medium || 'Kunstwerk uit de catalogus',
      dimensions: item.dimensions || 'Zie catalogus',
      galleryRoom: 'M Leuven',
      plinthCode: '',
      provenance: 'Geschonken voor Leuven 2030 — Art for Climate in M Leuven.',
      climateImpact:
        'De opbrengst gaat naar het Leuvens Klimaatfonds om sociale organisaties te helpen hun gebouwen te isoleren en te verduurzamen.',
      description: item.description,
      imageUrl: item.imageUrl,
      credit: item.credit || '',
      estimateLow: startBid,
      estimateHigh: Math.round(startBid * 1.8),
      startingBid: startBid,
      currentBid: 0,
      highestBidderNumber: null,
      bidCount: 0,
      status: 'live',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  });

  const defaultActiveId = artworks[0]?.id ?? '';
  const defaultDuration = 180;

  const auctionState: AuctionState = {
    title: 'Art for Climate',
    slogan: 'Meer kunst, meer toekomst',
    organization: 'Leuven 2030',
    location: 'M Leuven, Leopold Vanderkelenstraat 28',
    eventDateLabel: 'Woensdag 16 december 2026 · 16:00 uur',
    onSiteOnly: true,
    activeLotId: defaultActiveId,
    hammerStage: 'open',
    isLiveSessionActive: true,
    auctionClosed: false,
    lotDurationSeconds: defaultDuration,
    lotTimerEndsAt: null,
    lotTimerRemainingSeconds: defaultDuration,
    announcement:
      'Welkom in M Leuven. Ontdek alle kunstwerken, schrijf je in met jouw naam en breng rechtstreeks een bod uit in de veiling ten voordele van het Leuvens Klimaatfonds.',
    catalogPdfName: 'LEUVEN2030_catalogus_kunstveiling_v12.pdf',
    floorplanImageUrl: null,
    publicBaseUrl:
      (process.env.PUBLIC_SITE_URL || process.env.VITE_PUBLIC_SITE_URL || '').trim().replace(/\/+$/, '') || null,
    updatedAt: nowIso,
  };

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    artworks,
    bids: [],
    bidders: [],
    organizerSettings: {
      legalName: 'Leuven Klimaatneutraal 2030 vzw (Leuven 2030)',
      addressLine: 'Professor Van Overstraetenplein 1',
      postalCity: '3000 Leuven',
      country: 'België',
      vatNumber: 'BE 0544.963.123',
      courtDistrict: 'RPR Leuven',
      iban: '',
      bic: '',
      email: 'info@leuven2030.be',
      vatMode: 'exempt_charity',
    },
    auctionState,
    adminCredential: null,
  };
}

function loadDB(): AuctionDB {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    const seeded = createInitialSeed();
    fs.writeFileSync(DB_FILE, JSON.stringify(seeded, null, 2), 'utf-8');
    return seeded;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as AuctionDB;
    if (parsed.schemaVersion !== CURRENT_SCHEMA_VERSION) {
      const seeded = createInitialSeed();
      if (parsed.adminCredential) {
        seeded.adminCredential = parsed.adminCredential;
      }
      if (parsed.organizerSettings) {
        seeded.organizerSettings = parsed.organizerSettings;
      }
      if (parsed.auctionState?.publicBaseUrl) {
        seeded.auctionState.publicBaseUrl = parsed.auctionState.publicBaseUrl;
      }
      if (parsed.auctionState?.floorplanImageUrl) {
        seeded.auctionState.floorplanImageUrl = parsed.auctionState.floorplanImageUrl;
      }
      fs.writeFileSync(DB_FILE, JSON.stringify(seeded, null, 2), 'utf-8');
      return seeded;
    }
    let changed = false;
    if (parsed.auctionState?.slogan === 'Kunst vandaag. Impact morgen.') {
      parsed.auctionState.slogan = 'Meer kunst, meer toekomst';
      changed = true;
    }
    if (Array.isArray(parsed.artworks)) {
      for (const lot of parsed.artworks) {
        if (lot.galleryRoom === 'Forum') {
          const assigned = assignRoomForLot(lot.lotNumber, lot.medium || '');
          lot.galleryRoom = assigned.galleryRoom;
          lot.plinthCode = assigned.plinthCode;
          changed = true;
        }
      }
    }
    if (changed) {
      fs.writeFileSync(DB_FILE, JSON.stringify(parsed, null, 2), 'utf-8');
    }
    return parsed;
  } catch {
    const seeded = createInitialSeed();
    fs.writeFileSync(DB_FILE, JSON.stringify(seeded, null, 2), 'utf-8');
    return seeded;
  }
}

let db: AuctionDB = loadDB();
let activeSessionEpoch = 1;

function getEnvAdminCredentials(): { username: string; password: string } | null {
  const username = process.env.ADMIN_USERNAME?.trim() || '';
  const password = process.env.ADMIN_PASSWORD || '';
  if (username && password) {
    return { username, password };
  }
  return null;
}

function timingSafeCompareText(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) {
    // Vergelijk constante lengte om timingverschillen te vermijden
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function hashBidderPin(salt: string, pin: string): string {
  return crypto.scryptSync(pin, salt, 32).toString('hex');
}

function sanitizeBillingProfile(b: BidderRecord) {
  return {
    bidderNumber: b.bidderNumber,
    name: b.name,
    companyName: b.companyName,
    vatNumber: b.vatNumber,
    email: b.email,
    phone: b.phone,
    street: b.street,
    postalCode: b.postalCode,
    city: b.city,
    country: b.country,
    registeredAt: b.registeredAt,
  };
}

function signAdminToken(username: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      u: username,
      ep: activeSessionEpoch,
      exp: Date.now() + SESSION_TTL_MS,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminFromRequest(req: express.Request): { username: string } | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  if (!timingSafeCompareText(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as {
      u?: string;
      ep?: number;
      exp?: number;
    };
    if (!parsed.u || !parsed.exp || parsed.exp < Date.now()) return null;
    if (parsed.ep !== activeSessionEpoch) return null;
    return { username: parsed.u };
  } catch {
    return null;
  }
}

function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction): void {
  const verified = verifyAdminFromRequest(req);
  if (!verified) {
    res.status(401).json({ error: 'Beheerdersauthenticatie vereist. Meld je aan als beheerder.' });
    return;
  }
  next();
}

function createRateLimiter(windowMs: number, maxRequests: number, errorMessage: string) {
  const hits = new Map<string, number[]>();
  return (req: express.Request, res: express.Response, next: express.NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const recent = (hits.get(ip) ?? []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      res.status(429).json({ error: errorMessage });
      return;
    }
    recent.push(now);
    hits.set(ip, recent);
    next();
  };
}

function persistDB(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tempFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tempFile, DB_FILE);
}

// Publieke weergave zonder persoonsnamen van bieders (GDPR)
function getPublicSnapshot(includeAdminDetails = false) {
  if (includeAdminDetails) {
    const safeBidders: BidderSummary[] = db.bidders.map((b) => ({
      bidderNumber: b.bidderNumber,
      city: b.city,
      registeredAt: b.registeredAt,
    }));
    return {
      artworks: db.artworks,
      bids: db.bids,
      bidders: safeBidders,
      auctionState: db.auctionState,
    };
  }
  return {
    artworks: db.artworks.map((a) => ({ ...a, highestBidderNumber: null })),
    bids: [],
    bidders: [],
    auctionState: db.auctionState,
  };
}

const sseClients = new Set<express.Response>();

function broadcastState(eventType = 'sync'): void {
  const payload = JSON.stringify({
    type: eventType,
    snapshot: getPublicSnapshot(),
    timestamp: new Date().toISOString(),
  });
  for (const client of sseClients) {
    try {
      client.write(`event: ${eventType}\ndata: ${payload}\n\n`);
    } catch {
      sseClients.delete(client);
    }
  }
}

function normalizePersonName(raw: string): string | null {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (cleaned.length < 2 || cleaned.length > 80) return null;
  return cleaned;
}

function normalizeVatNumber(raw: string): string | null {
  const compact = raw
    .trim()
    .toUpperCase()
    .replace(/[\s.\-/]+/g, '');
  if (!compact) return null;
  const withPrefix = /^[01]\d{9}$/.test(compact) ? `BE${compact}` : compact;
  if (/^BE[01]\d{9}$/.test(withPrefix)) {
    const digits = withPrefix.slice(2);
    return `BE ${digits.slice(0, 4)}.${digits.slice(4, 7)}.${digits.slice(7, 10)}`;
  }
  if (/^(AT|BG|CY|CZ|DE|DK|EE|EL|ES|FI|FR|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK|XI)[A-Z0-9]{8,12}$/.test(withPrefix)) {
    return `${withPrefix.slice(0, 2)} ${withPrefix.slice(2)}`;
  }
  return null;
}

function getEffectiveRemainingSeconds(state: AuctionState): number {
  if (!state.lotTimerEndsAt) {
    return Math.max(0, state.lotTimerRemainingSeconds);
  }
  const diff = Math.ceil((new Date(state.lotTimerEndsAt).getTime() - Date.now()) / 1000);
  return Math.max(0, diff);
}

function assignRoomForLot(_lotNumber: number, _medium: string): { galleryRoom: string; plinthCode: string } {
  return { galleryRoom: 'M Leuven', plinthCode: '' };
}

function parseCatalogPagesToLots(pages: string[]): Array<Partial<Artwork>> {
  const parsedLots: Array<Partial<Artwork>> = [];

  for (const pageText of pages) {
    const lines = pageText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    // Herken officiële Leuven 2030 cataloguspagina's: "10 | CATALOGUS" of "ART FOR CLIMATE | 11"
    const pageNumLine = lines.find(
      (l) => /^(\d+)\s*\|\s*CATALOGUS$/i.test(l) || /^ART FOR CLIMATE\s*\|\s*(\d+)$/i.test(l)
    );
    if (!pageNumLine) continue;

    const numMatch = pageNumLine.match(/(\d+)/);
    if (!numMatch) continue;
    const lotNumber = Number(numMatch[1]);

    const filtered = lines.filter(
      (l) =>
        !/^\d+\s*\|\s*CATALOGUS$/i.test(l) &&
        !/^ART FOR CLIMATE\s*\|\s*\d+$/i.test(l) &&
        !l.startsWith('©') &&
        !l.startsWith('@ ')
    );

    const startIdx = filtered.findIndex((l) => /startbod:\s*€/i.test(l));
    if (startIdx < 1) continue;

    let metaStart = startIdx;
    while (metaStart > 0 && filtered[metaStart - 1].includes('|')) {
      metaStart--;
    }
    const artistIdx = Math.max(1, metaStart - 1);
    const title = filtered.slice(0, artistIdx).join(' ').replace(/\s+/g, ' ').trim();
    const artist = filtered.slice(artistIdx, metaStart).join(' ').replace(/\s+/g, ' ').trim();
    const metaRaw = filtered.slice(metaStart, startIdx + 1).join(' ');
    const startMatch = metaRaw.match(/startbod:\s*€\s*([\d.]+)/i);
    const startingBid = startMatch ? Number(startMatch[1].replace(/\./g, '')) : 500;
    const parts = metaRaw
      .split('|')
      .map((s) => s.trim())
      .filter((s) => s && !/^startbod:/i.test(s) && !/^voorwaarden/i.test(s) && !/^meer werken/i.test(s));

    const dimRegex = /(\d+(?:[.,]\d+)?\s*[x×]\s*\d+|A4|A5|\d+\s*(?:kg|gr|stuks))/i;
    const dimensions = parts.filter((s) => dimRegex.test(s)).join(' · ') || 'Zie catalogus';
    const medium = parts.filter((s) => !dimRegex.test(s)).join(' · ') || 'Kunstwerk uit de catalogus';
    const description = filtered.slice(startIdx + 1).join(' ').replace(/\s+/g, ' ').trim();
    const { galleryRoom, plinthCode } = assignRoomForLot(lotNumber, medium);

    parsedLots.push({
      lotNumber,
      title: title || '',
      artist: artist || 'Deelnemende kunstenaar',
      medium,
      dimensions,
      galleryRoom,
      plinthCode,
      description:
        description === 'Zonder omschrijving.'
          ? 'Uniek werk uit de officiële Art for Climate-catalogus ten voordele van het Leuvens Klimaatfonds.'
          : description,
      startingBid,
      estimateLow: startingBid,
      estimateHigh: Math.round(startingBid * 1.8),
      status: 'live',
    });
  }

  return parsedLots;
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '30mb' }));
  app.use('/uploads', express.static(UPLOADS_DIR));
  if (fs.existsSync(PUBLIC_DIR)) {
    app.use(express.static(PUBLIC_DIR));
  }

  const authLimiter = createRateLimiter(
    15 * 60 * 1000,
    10,
    'Te veel aanmeldpogingen. Wacht even en probeer opnieuw.'
  );
  const bidderRegLimiter = createRateLimiter(
    10 * 60 * 1000,
    15,
    'Te veel inschrijvingen vanaf dit toestel. Probeer later opnieuw.'
  );
  const bidLimiter = createRateLimiter(
    60 * 1000,
    30,
    'Je brengt te snel opeenvolgende biedingen uit. Wacht enkele seconden.'
  );

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, time: new Date().toISOString() });
  });

  app.get('/api/auth/status', (req, res) => {
    const envCreds = getEnvAdminCredentials();
    const verified = verifyAdminFromRequest(req);
    res.json({
      configured: Boolean(envCreds),
      hasEnvCredentials: Boolean(envCreds),
      authenticated: Boolean(verified),
      username: verified?.username ?? null,
    });
  });

  app.post('/api/auth/setup', authLimiter, (_req, res) => {
    res.status(403).json({
      error:
        'Nieuwe beheerdersaccounts aanmaken is uitgeschakeld. Enkel vooraf ingestelde beheerdersgegevens zijn geldig.',
    });
  });

  app.post('/api/auth/login', authLimiter, (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    const envCreds = getEnvAdminCredentials();
    if (!envCreds) {
      res.status(503).json({
        error:
          'Beheerderstoegang is nog niet ingesteld op de server (ADMIN_USERNAME / ADMIN_PASSWORD).',
      });
      return;
    }

    const userOk = timingSafeCompareText(username, envCreds.username);
    const passOk = timingSafeCompareText(password, envCreds.password);
    if (!userOk || !passOk) {
      res.status(401).json({ error: 'Ongeldige gebruikersnaam of wachtwoord.' });
      return;
    }
    const token = signAdminToken(envCreds.username);
    res.json({ token, username: envCreds.username });
  });

  app.post('/api/auth/logout', (_req, res) => {
    activeSessionEpoch += 1;
    res.json({ ok: true });
  });

  app.get('/api/state', (req, res) => {
    const isAdmin = verifyAdminFromRequest(req) !== null;
    res.json(getPublicSnapshot(isAdmin));
  });

  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    sseClients.add(res);
    const initial = JSON.stringify({
      type: 'init',
      snapshot: getPublicSnapshot(),
      timestamp: new Date().toISOString(),
    });
    res.write(`event: init\ndata: ${initial}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(`: keepalive\n\n`);
      } catch {
        clearInterval(keepAlive);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  app.get('/api/bidders/check/:bidderNumber', bidderRegLimiter, (req, res) => {
    const cleanName = (req.params.bidderNumber || '').trim().replace(/\s+/g, ' ');
    const cleanPin = typeof req.query.pin === 'string' ? req.query.pin.trim() : '';
    if (cleanName.length < 2 || !/^\d{4}$/.test(cleanPin)) {
      res.json({ exists: false, reason: 'MISSING_FIELDS' });
      return;
    }
    const lowerName = cleanName.toLowerCase();
    const found = db.bidders.find(
      (b) => b.bidderNumber.toLowerCase() === lowerName || b.name.toLowerCase() === lowerName
    );
    if (!found) {
      res.json({ exists: false, reason: 'NOT_FOUND', bidderNumber: cleanName });
      return;
    }
    if (!found.pinHash || !found.pinSalt) {
      res.json({ exists: false, reason: 'NO_PIN_SET', bidderNumber: found.bidderNumber });
      return;
    }
    const expectedHash = hashBidderPin(found.pinSalt, cleanPin);
    if (!timingSafeCompareText(expectedHash, found.pinHash)) {
      res.json({ exists: false, reason: 'INVALID_PIN', bidderNumber: cleanName });
      return;
    }
    if (!found.sessionToken) {
      found.sessionToken = crypto.randomBytes(24).toString('hex');
      persistDB();
    }
    res.json({
      exists: true,
      bidderNumber: found.bidderNumber,
      name: found.name || found.bidderNumber,
      city: found.city,
      registeredAt: found.registeredAt,
      sessionToken: found.sessionToken,
    });
  });

  app.post('/api/bidders/verify', bidderRegLimiter, (req, res) => {
    const rawName = typeof req.body?.name === 'string' ? req.body.name : '';
    const rawPin = typeof req.body?.pin === 'string' ? req.body.pin : '';
    const cleanName = rawName.trim().replace(/\s+/g, ' ');
    const cleanPin = rawPin.trim();
    if (cleanName.length < 2 || !/^\d{4}$/.test(cleanPin)) {
      res.json({ exists: false, reason: 'MISSING_FIELDS' });
      return;
    }
    const lowerName = cleanName.toLowerCase();
    const found = db.bidders.find(
      (b) => b.bidderNumber.toLowerCase() === lowerName || b.name.toLowerCase() === lowerName
    );
    if (!found) {
      res.json({ exists: false, reason: 'NOT_FOUND', bidderNumber: cleanName });
      return;
    }
    if (!found.pinHash || !found.pinSalt) {
      res.json({ exists: false, reason: 'NO_PIN_SET', bidderNumber: found.bidderNumber });
      return;
    }
    const expectedHash = hashBidderPin(found.pinSalt, cleanPin);
    if (!timingSafeCompareText(expectedHash, found.pinHash)) {
      res.json({ exists: false, reason: 'INVALID_PIN', bidderNumber: cleanName });
      return;
    }
    if (!found.sessionToken) {
      found.sessionToken = crypto.randomBytes(24).toString('hex');
      persistDB();
    }
    res.json({
      exists: true,
      bidderNumber: found.bidderNumber,
      name: found.name || found.bidderNumber,
      city: found.city,
      registeredAt: found.registeredAt,
      sessionToken: found.sessionToken,
    });
  });

  app.post('/api/bidders/my-bids', (req, res) => {
    const rawName = typeof req.body?.name === 'string' ? req.body.name : '';
    const rawToken = typeof req.body?.sessionToken === 'string' ? req.body.sessionToken : '';
    const cleanName = rawName.trim().replace(/\s+/g, ' ');
    const cleanToken = rawToken.trim();
    if (cleanName.length < 2 || !cleanToken) {
      res.json({ bids: [] });
      return;
    }
    const lowerName = cleanName.toLowerCase();
    const found = db.bidders.find(
      (b) => b.bidderNumber.toLowerCase() === lowerName || b.name.toLowerCase() === lowerName
    );
    if (!found || !found.sessionToken || !timingSafeCompareText(cleanToken, found.sessionToken)) {
      res.json({ bids: [] });
      return;
    }
    const matchedBids = db.bids.filter(
      (b) =>
        b.bidderNumber.toLowerCase() === found.bidderNumber.toLowerCase() ||
        b.bidderNumber.toLowerCase() === found.name.toLowerCase()
    );
    res.json({ bids: matchedBids });
  });

  app.post('/api/bidders', bidderRegLimiter, (req, res) => {
    const rawName = typeof req.body?.name === 'string' ? req.body.name : '';
    const rawFallback = typeof req.body?.bidderNumber === 'string' ? req.body.bidderNumber : '';
    const normalizedName = normalizePersonName(rawName || rawFallback);

    if (!normalizedName) {
      res.status(400).json({ error: 'Vul jouw volledige voor- en achternaam in (minstens 2 tekens).' });
      return;
    }

    const companyName = typeof req.body?.companyName === 'string' ? req.body.companyName.trim() : '';
    const rawVat = typeof req.body?.vatNumber === 'string' ? req.body.vatNumber.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const street = typeof req.body?.street === 'string' ? req.body.street.trim() : '';
    const postalCode = typeof req.body?.postalCode === 'string' ? req.body.postalCode.trim() : '';
    const city = typeof req.body?.city === 'string' ? req.body.city.trim() : '';
    const country = typeof req.body?.country === 'string' && req.body.country.trim() ? req.body.country.trim() : 'België';
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';

    let normalizedVat = '';
    if (rawVat) {
      const parsedVat = normalizeVatNumber(rawVat);
      if (!parsedVat) {
        res.status(400).json({
          error:
            'Het opgegeven btw-nummer is ongeldig (bijvoorbeeld BE 0544.963.123). Laat het veld leeg als je zonder btw-nummer inschrijft.',
        });
        return;
      }
      normalizedVat = parsedVat;
    }

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Vul een geldig e-mailadres in.' });
      return;
    }

    if (phone.replace(/[^0-9]/g, '').length < 6) {
      res.status(400).json({ error: 'Vul een geldig telefoonnummer in.' });
      return;
    }

    if (street.length < 2 || postalCode.length < 2 || city.length < 2) {
      res.status(400).json({
        error: 'Vul jouw volledige adres (straat, huisnummer, postcode en gemeente) in.',
      });
      return;
    }

    if (!/^\d{4}$/.test(pin)) {
      res.status(400).json({
        error: 'Kies een persoonlijke 4-cijferige code (precies 4 cijfers).',
      });
      return;
    }

    const existingSameEmail = email
      ? db.bidders.find(
          (b) =>
            b.email &&
            b.email.toLowerCase() === email.toLowerCase() &&
            b.bidderNumber.toLowerCase() !== normalizedName.toLowerCase() &&
            b.name.toLowerCase() !== normalizedName.toLowerCase()
        )
      : undefined;

    if (existingSameEmail) {
      res.status(409).json({
        error:
          'Dit e-mailadres is reeds geregistreerd op een andere naam. Gebruik "Al ingeschreven? Aanmelden" met jouw geregistreerde naam en 4-cijferige code.',
      });
      return;
    }

    if (normalizedVat) {
      const existingVatConflict = db.bidders.find(
        (b) =>
          b.vatNumber &&
          b.vatNumber === normalizedVat &&
          b.bidderNumber.toLowerCase() !== normalizedName.toLowerCase()
      );
      if (existingVatConflict) {
        res.status(409).json({
          error: `Dit btw-nummer is reeds geregistreerd op naam van ${existingVatConflict.bidderNumber}.`,
        });
        return;
      }
    }

    const existingByName = db.bidders.find(
      (b) =>
        b.bidderNumber.toLowerCase() === normalizedName.toLowerCase() ||
        b.name.toLowerCase() === normalizedName.toLowerCase()
    );

    if (existingByName) {
      if (existingByName.pinHash && existingByName.pinSalt) {
        const expectedHash = hashBidderPin(existingByName.pinSalt, pin);
        if (!timingSafeCompareText(expectedHash, existingByName.pinHash)) {
          res.status(409).json({
            error: `De naam "${normalizedName}" is al geregistreerd met een andere 4-cijferige code. Meld je aan via "Al ingeschreven? Aanmelden" of voeg een tweede voornaam toe.`,
          });
          return;
        }
      } else {
        if (
          existingByName.email &&
          email &&
          existingByName.email.toLowerCase() !== email.toLowerCase()
        ) {
          res.status(409).json({
            error: `De naam "${normalizedName}" is al geregistreerd met een ander e-mailadres. Gebruik jouw oorspronkelijke e-mailadres om een 4-cijferige code in te stellen.`,
          });
          return;
        }
        const salt = crypto.randomBytes(16).toString('hex');
        existingByName.pinSalt = salt;
        existingByName.pinHash = hashBidderPin(salt, pin);
      }

      if (!existingByName.sessionToken) {
        existingByName.sessionToken = crypto.randomBytes(24).toString('hex');
      }
      if (!existingByName.name) existingByName.name = normalizedName;
      if (companyName) existingByName.companyName = companyName.slice(0, 120);
      if (normalizedVat) existingByName.vatNumber = normalizedVat;
      if (email) existingByName.email = email.slice(0, 120);
      if (phone) existingByName.phone = phone.slice(0, 40);
      if (street) existingByName.street = street.slice(0, 140);
      if (postalCode) existingByName.postalCode = postalCode.slice(0, 20);
      if (city) existingByName.city = city.slice(0, 60);
      if (country) existingByName.country = country.slice(0, 60);
      persistDB();
      broadcastState('bidder_updated');
      res.json({
        bidder: {
          bidderNumber: existingByName.bidderNumber,
          city: existingByName.city,
          registeredAt: existingByName.registeredAt,
          sessionToken: existingByName.sessionToken,
        },
        existing: true,
      });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const bidder: BidderRecord = {
      bidderNumber: normalizedName,
      name: normalizedName,
      companyName: companyName.slice(0, 120),
      vatNumber: normalizedVat,
      email: email.slice(0, 120),
      phone: phone.slice(0, 40),
      street: street.slice(0, 140),
      postalCode: postalCode.slice(0, 20),
      city: city.slice(0, 60),
      country: country.slice(0, 60),
      registeredAt: new Date().toISOString(),
      pinSalt: salt,
      pinHash: hashBidderPin(salt, pin),
      sessionToken: crypto.randomBytes(24).toString('hex'),
    };

    db.bidders.push(bidder);
    persistDB();
    broadcastState('bidder_registered');
    res.status(201).json({
      bidder: {
        bidderNumber: bidder.bidderNumber,
        city: bidder.city,
        registeredAt: bidder.registeredAt,
        sessionToken: bidder.sessionToken,
      },
      existing: false,
    });
  });

  // Vertrouwelijke facturatie-eindpunten uitsluitend voor aangemelde beheerders
  app.get('/api/admin/billing', requireAdmin, (_req, res) => {
    res.json({
      bidders: db.bidders.map(sanitizeBillingProfile),
      organizerSettings: db.organizerSettings,
    });
  });

  app.patch('/api/admin/bidders/:bidderNumber', requireAdmin, (req, res) => {
    const normalizedName = normalizePersonName(req.params.bidderNumber || '');
    if (!normalizedName) {
      res.status(400).json({ error: 'Ongeldige naam.' });
      return;
    }
    const bidder = db.bidders.find(
      (b) => b.bidderNumber.toLowerCase() === normalizedName.toLowerCase()
    );
    if (!bidder) {
      res.status(404).json({ error: 'Bieder niet gevonden.' });
      return;
    }

    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      bidder.name = req.body.name.trim().slice(0, 80);
    }
    if (typeof req.body?.companyName === 'string') {
      bidder.companyName = req.body.companyName.trim().slice(0, 120);
    }
    if (typeof req.body?.vatNumber === 'string') {
      const trimmedVat = req.body.vatNumber.trim();
      if (!trimmedVat) {
        bidder.vatNumber = '';
      } else {
        const normalizedVat = normalizeVatNumber(trimmedVat);
        if (!normalizedVat) {
          res.status(400).json({ error: 'Ongeldig btw-nummer (bv. BE 0544.963.123).' });
          return;
        }
        bidder.vatNumber = normalizedVat;
      }
    }
    if (typeof req.body?.email === 'string') {
      bidder.email = req.body.email.trim().slice(0, 120);
    }
    if (typeof req.body?.phone === 'string') {
      bidder.phone = req.body.phone.trim().slice(0, 40);
    }
    if (typeof req.body?.street === 'string') {
      bidder.street = req.body.street.trim().slice(0, 140);
    }
    if (typeof req.body?.postalCode === 'string') {
      bidder.postalCode = req.body.postalCode.trim().slice(0, 20);
    }
    if (typeof req.body?.city === 'string' && req.body.city.trim()) {
      bidder.city = req.body.city.trim().slice(0, 60);
    }
    if (typeof req.body?.country === 'string' && req.body.country.trim()) {
      bidder.country = req.body.country.trim().slice(0, 60);
    }

    persistDB();
    broadcastState('bidder_updated');
    res.json({ bidder: sanitizeBillingProfile(bidder) });
  });

  app.patch('/api/admin/invoice-settings', requireAdmin, (req, res) => {
    const s = db.organizerSettings;
    if (typeof req.body?.legalName === 'string' && req.body.legalName.trim()) {
      s.legalName = req.body.legalName.trim().slice(0, 140);
    }
    if (typeof req.body?.addressLine === 'string' && req.body.addressLine.trim()) {
      s.addressLine = req.body.addressLine.trim().slice(0, 140);
    }
    if (typeof req.body?.postalCity === 'string' && req.body.postalCity.trim()) {
      s.postalCity = req.body.postalCity.trim().slice(0, 80);
    }
    if (typeof req.body?.country === 'string' && req.body.country.trim()) {
      s.country = req.body.country.trim().slice(0, 60);
    }
    if (typeof req.body?.vatNumber === 'string' && req.body.vatNumber.trim()) {
      s.vatNumber = req.body.vatNumber.trim().slice(0, 40);
    }
    if (typeof req.body?.courtDistrict === 'string') {
      s.courtDistrict = req.body.courtDistrict.trim().slice(0, 60);
    }
    if (typeof req.body?.iban === 'string') {
      s.iban = req.body.iban.trim().toUpperCase().slice(0, 40);
    }
    if (typeof req.body?.bic === 'string') {
      s.bic = req.body.bic.trim().toUpperCase().slice(0, 20);
    }
    if (typeof req.body?.email === 'string') {
      s.email = req.body.email.trim().slice(0, 120);
    }
    if (
      req.body?.vatMode === 'exempt_charity' ||
      req.body?.vatMode === 'vat_6' ||
      req.body?.vatMode === 'vat_21'
    ) {
      s.vatMode = req.body.vatMode;
    }

    persistDB();
    res.json({ organizerSettings: s });
  });

  app.post('/api/bids', bidLimiter, (req, res) => {
    const artworkId = typeof req.body?.artworkId === 'string' ? req.body.artworkId.trim() : '';
    const rawBidderNumber = typeof req.body?.bidderNumber === 'string' ? req.body.bidderNumber.trim() : '';
    const amount = Number(req.body?.amount);
    const isAdminCaller = verifyAdminFromRequest(req) !== null;
    const rawSource = req.body?.source;
    const isDeskBid = rawSource === 'floor' || rawSource === 'desk';

    if (isDeskBid && !isAdminCaller) {
      res.status(401).json({ error: 'Enkel een aangemelde beheerder kan via de Bieddesk bieden.' });
      return;
    }
    const source: 'qr' | 'floor' | 'visitor' | 'desk' = isDeskBid
      ? rawSource === 'floor'
        ? 'floor'
        : 'desk'
      : rawSource === 'qr'
        ? 'qr'
        : 'visitor';

    if (db.auctionState.auctionClosed) {
      res.status(409).json({
        error: 'De veiling is afgesloten. Er kunnen geen nieuwe biedingen meer worden uitgebracht.',
      });
      return;
    }

    const artwork = db.artworks.find((a) => a.id === artworkId);
    if (!artwork) {
      res.status(404).json({ error: 'Dit kunstwerk werd niet teruggevonden in de catalogus.' });
      return;
    }

    if (artwork.status !== 'live') {
      res.status(409).json({
        error: 'Biedingen zijn momenteel gesloten voor dit kunstwerk.',
      });
      return;
    }

    if (!rawBidderNumber) {
      res.status(400).json({
        error: 'Vul jouw volledige naam in om een bod uit te brengen.',
      });
      return;
    }

    const normalizedName = normalizePersonName(rawBidderNumber);
    if (!normalizedName) {
      res.status(400).json({
        error: 'Geef een geldige naam in (minstens 2 tekens).',
      });
      return;
    }

    let bidder = db.bidders.find(
      (b) =>
        b.bidderNumber.toLowerCase() === normalizedName.toLowerCase() ||
        b.name.toLowerCase() === normalizedName.toLowerCase()
    );
    if (!bidder) {
      bidder = {
        bidderNumber: normalizedName,
        name: normalizedName,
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
      db.bidders.push(bidder);
    }

    if (!Number.isFinite(amount) || amount <= 0 || !Number.isInteger(amount) || amount > 1_000_000) {
      res.status(400).json({ error: 'Het bod moet een geldig geheel bedrag in euro zijn (max. € 1.000.000).' });
      return;
    }

    if (amount <= artwork.currentBid) {
      res.status(409).json({
        error: `Het bod moet strikt hoger zijn dan het huidige hoogste bod van € ${artwork.currentBid.toLocaleString('nl-BE')}.`,
      });
      return;
    }

    if (artwork.bidCount === 0 && amount < artwork.startingBid) {
      res.status(409).json({
        error: `Het openingsbod bedraagt minstens € ${artwork.startingBid.toLocaleString('nl-BE')}.`,
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const newBid: Bid = {
      id: `bid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      artworkId: artwork.id,
      lotNumber: artwork.lotNumber,
      artworkTitle: artwork.title || artwork.artist,
      bidderNumber: bidder.bidderNumber,
      amount,
      source,
      createdAt: nowIso,
    };

    artwork.currentBid = amount;
    artwork.highestBidderNumber = bidder.bidderNumber;
    artwork.bidCount += 1;
    artwork.updatedAt = nowIso;

    db.bids.unshift(newBid);
    persistDB();
    broadcastState('bid_placed');
    res.status(201).json({ bid: newBid, artwork });
  });

  app.post('/api/bids/:artworkId/undo', requireAdmin, (req, res) => {
    const artwork = db.artworks.find((a) => a.id === req.params.artworkId);
    if (!artwork) {
      res.status(404).json({ error: 'Kunstwerk niet gevonden.' });
      return;
    }
    const artworkBids = db.bids
      .filter((b) => b.artworkId === artwork.id)
      .sort((a, b) => b.amount - a.amount || b.createdAt.localeCompare(a.createdAt));

    if (artworkBids.length === 0) {
      res.status(404).json({ error: 'Er zijn geen biedingen om ongedaan te maken.' });
      return;
    }
    const latestBid = artworkBids[0];
    db.bids = db.bids.filter((b) => b.id !== latestBid.id);
    const remaining = artworkBids.slice(1);
    const prevTop = remaining[0] ?? null;

    artwork.currentBid = prevTop ? prevTop.amount : 0;
    artwork.highestBidderNumber = prevTop ? prevTop.bidderNumber : null;
    artwork.bidCount = remaining.length;
    artwork.updatedAt = new Date().toISOString();

    persistDB();
    broadcastState('bid_undone');
    res.json({ deletedBidId: latestBid.id, artwork });
  });

  app.post('/api/artworks/award-leading', requireAdmin, (_req, res) => {
    let awardedCount = 0;
    const nowIso = new Date().toISOString();
    for (const lot of db.artworks) {
      if (lot.status === 'live' && lot.currentBid > 0 && lot.highestBidderNumber) {
        lot.status = 'sold';
        lot.updatedAt = nowIso;
        awardedCount += 1;
      }
    }
    persistDB();
    broadcastState('lots_awarded');
    res.json({ awardedCount });
  });

  app.post('/api/artworks', requireAdmin, (req, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const artist = typeof req.body?.artist === 'string' ? req.body.artist.trim() : '';
    if (!artist) {
      res.status(400).json({ error: 'Naam van de kunstenaar is verplicht.' });
      return;
    }

    const maxLot = db.artworks.reduce((max, a) => (a.lotNumber > max ? a.lotNumber : max), 9);
    const startingBid = Math.max(50, Math.round(Number(req.body?.startingBid) || 500));
    const estimateLow = Math.max(startingBid, Math.round(Number(req.body?.estimateLow) || startingBid));
    const estimateHigh = Math.max(estimateLow, Math.round(Number(req.body?.estimateHigh) || Math.round(startingBid * 1.8)));
    const nowIso = new Date().toISOString();
    const lotNumber = Number(req.body?.lotNumber) > 0 ? Math.round(Number(req.body.lotNumber)) : maxLot + 1;
    const slugId = `lot-${String(lotNumber).padStart(2, '0')}-${Date.now().toString(36).slice(-4)}`;

    const statusInput = req.body?.status;
    const status: LotStatus =
      statusInput === 'live' || statusInput === 'sold' || statusInput === 'passed' || statusInput === 'upcoming'
        ? statusInput
        : 'live';

    const artwork: Artwork = {
      id: slugId,
      lotNumber,
      title: title.slice(0, 140),
      artist: artist.slice(0, 90),
      artistLocation: (typeof req.body?.artistLocation === 'string' ? req.body.artistLocation.trim() : 'Leuven / België').slice(0, 80),
      year: (typeof req.body?.year === 'string' ? req.body.year.trim() : '2026').slice(0, 16),
      category: (typeof req.body?.category === 'string' ? req.body.category.trim() : 'Beeldende kunst').slice(0, 60),
      medium: (typeof req.body?.medium === 'string' ? req.body.medium.trim() : 'Kunstwerk uit de catalogus').slice(0, 160),
      dimensions: (typeof req.body?.dimensions === 'string' ? req.body.dimensions.trim() : 'Zie catalogus').slice(0, 80),
      galleryRoom: (typeof req.body?.galleryRoom === 'string' ? req.body.galleryRoom.trim() : 'M Leuven').slice(0, 60),
      plinthCode: (typeof req.body?.plinthCode === 'string' ? req.body.plinthCode.trim() : '').slice(0, 60),
      provenance: (typeof req.body?.provenance === 'string' ? req.body.provenance.trim() : 'Geschonken voor Leuven 2030 — Art for Climate in M Leuven.').slice(0, 200),
      climateImpact: (typeof req.body?.climateImpact === 'string' ? req.body.climateImpact.trim() : '100% ten voordele van het Leuvens Klimaatfonds.').slice(0, 240),
      description: (typeof req.body?.description === 'string' ? req.body.description.trim() : 'Kunstwerk uit de Art for Climate-catalogus van Leuven 2030.').slice(0, 600),
      imageUrl: typeof req.body?.imageUrl === 'string' && req.body.imageUrl.trim() ? req.body.imageUrl.trim() : '/art-for-climate-banner.png',
      estimateLow,
      estimateHigh,
      startingBid,
      currentBid: 0,
      highestBidderNumber: null,
      bidCount: 0,
      status,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.artworks.push(artwork);
    db.artworks.sort((a, b) => a.lotNumber - b.lotNumber);
    persistDB();
    broadcastState('artwork_created');
    res.status(201).json({ artwork });
  });

  app.patch('/api/artworks/:id', requireAdmin, (req, res) => {
    const artwork = db.artworks.find((a) => a.id === req.params.id);
    if (!artwork) {
      res.status(404).json({ error: 'Kunstwerk niet gevonden.' });
      return;
    }

    const stringFields: Array<keyof Pick<
      Artwork,
      | 'title'
      | 'artist'
      | 'artistLocation'
      | 'year'
      | 'category'
      | 'medium'
      | 'dimensions'
      | 'galleryRoom'
      | 'plinthCode'
      | 'provenance'
      | 'climateImpact'
      | 'description'
      | 'imageUrl'
    >> = [
      'title',
      'artist',
      'artistLocation',
      'year',
      'category',
      'medium',
      'dimensions',
      'galleryRoom',
      'plinthCode',
      'provenance',
      'climateImpact',
      'description',
      'imageUrl',
    ];

    for (const field of stringFields) {
      if (typeof req.body?.[field] === 'string') {
        const trimmedVal = req.body[field].trim();
        if (field === 'title' || trimmedVal) {
          artwork[field] = trimmedVal;
        }
      }
    }

    if (req.body?.lotNumber !== undefined && Number(req.body.lotNumber) > 0) {
      artwork.lotNumber = Math.round(Number(req.body.lotNumber));
    }
    if (req.body?.startingBid !== undefined && Number(req.body.startingBid) > 0) {
      artwork.startingBid = Math.round(Number(req.body.startingBid));
    }
    if (req.body?.estimateLow !== undefined && Number(req.body.estimateLow) > 0) {
      artwork.estimateLow = Math.round(Number(req.body.estimateLow));
    }
    if (req.body?.estimateHigh !== undefined && Number(req.body.estimateHigh) > 0) {
      artwork.estimateHigh = Math.round(Number(req.body.estimateHigh));
    }

    const statusInput = req.body?.status;
    if (statusInput === 'upcoming' || statusInput === 'live' || statusInput === 'sold' || statusInput === 'passed') {
      artwork.status = statusInput;
    }

    artwork.updatedAt = new Date().toISOString();
    db.artworks.sort((a, b) => a.lotNumber - b.lotNumber);
    persistDB();
    broadcastState('artwork_updated');
    res.json({ artwork });
  });

  app.delete('/api/artworks/:id', requireAdmin, (req, res) => {
    const index = db.artworks.findIndex((a) => a.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Kunstwerk niet gevonden.' });
      return;
    }
    const [removed] = db.artworks.splice(index, 1);
    db.bids = db.bids.filter((b) => b.artworkId !== removed.id);
    if (db.auctionState.activeLotId === removed.id && db.artworks.length > 0) {
      db.auctionState.activeLotId = db.artworks[0].id;
    }
    persistDB();
    broadcastState('artwork_deleted');
    res.json({ deletedId: removed.id });
  });

  app.post('/api/import/catalog-pdf', requireAdmin, async (req, res) => {
    try {
      const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName.trim() : 'catalogus.pdf';
      const base64Data = typeof req.body?.base64 === 'string' ? req.body.base64 : '';
      const replaceExisting = Boolean(req.body?.replaceExisting);

      if (!base64Data) {
        res.status(400).json({ error: 'Geen PDF-bestand ontvangen.' });
        return;
      }

      const rawBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
      const buffer = Buffer.from(rawBase64, 'base64');
      const pdf = await getDocumentProxy(new Uint8Array(buffer));
      const { text, totalPages } = await extractText(pdf, { mergePages: false });
      const pages = Array.isArray(text) ? text : [String(text)];

      const parsedLots = parseCatalogPagesToLots(pages);
      const nowIso = new Date().toISOString();

      if (parsedLots.length === 0) {
        db.auctionState.catalogPdfName = fileName;
        db.auctionState.updatedAt = nowIso;
        persistDB();
        broadcastState('auction_updated');
        res.json({
          importedCount: 0,
          totalPages,
          rawPreview: pages.join('\n').slice(0, 1200),
          message: `PDF gelezen (${totalPages} pagina's), maar er werden geen gestructureerde cataloguspagina's gevonden.`,
        });
        return;
      }

      if (replaceExisting) {
        db.artworks = [];
        db.bids = [];
      }

      const seedFallback = loadOfficialCatalogSeed();
      let importedCount = 0;
      for (const item of parsedLots) {
        const lotNumber = item.lotNumber ?? db.artworks.length + 10;
        const existingIndex = db.artworks.findIndex((a) => a.lotNumber === lotNumber);
        const seedMatch = seedFallback.find((s) => s.lotNumber === lotNumber);
        const lotId = `lot-${String(lotNumber).padStart(2, '0')}`;
        const built: Artwork = {
          id: lotId,
          lotNumber,
          title: item.title ?? '',
          artist: item.artist || 'Deelnemende kunstenaar',
          artistLocation: 'Leuven / België',
          year: '2026',
          category: seedMatch?.category || 'Beeldende kunst',
          medium: item.medium || 'Kunstwerk uit de catalogus',
          dimensions: item.dimensions || 'Zie catalogus',
          galleryRoom: 'M Leuven',
          plinthCode: '',
          provenance: `Geïmporteerd uit ${fileName} voor Leuven 2030.`,
          climateImpact: '100% van de opbrengst ondersteunt het Leuvens Klimaatfonds.',
          description: item.description || 'Werk uit de officiële Art for Climate-catalogus.',
          imageUrl: seedMatch?.imageUrl || `/catalog-images/lot-${String(lotNumber).padStart(2, '0')}.png`,
          estimateLow: item.estimateLow || 500,
          estimateHigh: item.estimateHigh || 900,
          startingBid: item.startingBid || 500,
          currentBid: 0,
          highestBidderNumber: null,
          bidCount: 0,
          status: 'live',
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        if (existingIndex >= 0) {
          db.artworks[existingIndex] = {
            ...db.artworks[existingIndex],
            title: built.title,
            artist: built.artist,
            medium: built.medium,
            dimensions: built.dimensions,
            description: built.description,
            startingBid: built.startingBid,
            estimateLow: built.estimateLow,
            estimateHigh: built.estimateHigh,
            updatedAt: nowIso,
          };
        } else {
          db.artworks.push(built);
        }
        importedCount += 1;
      }

      db.artworks.sort((a, b) => a.lotNumber - b.lotNumber);
      if (db.artworks.length > 0 && !db.artworks.some((a) => a.id === db.auctionState.activeLotId)) {
        db.auctionState.activeLotId = db.artworks[0].id;
      }
      db.auctionState.catalogPdfName = fileName;
      db.auctionState.updatedAt = nowIso;
      persistDB();
      broadcastState('catalog_imported');
      res.json({
        importedCount,
        totalPages,
        message: `${importedCount} kunstwerken ingelezen uit ${fileName} (${totalPages} pagina's).`,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'PDF kon niet worden verwerkt.',
      });
    }
  });

  app.post('/api/import/floorplan', requireAdmin, (req, res) => {
    try {
      const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
      const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName : 'grondplan.png';
      const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
      if (!match) {
        res.status(400).json({ error: 'Gelieve een geldige rasterafbeelding (PNG, JPG of WEBP) te kiezen.' });
        return;
      }
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length > 8 * 1024 * 1024) {
        res.status(413).json({ error: 'Afbeelding is te groot (max. 8 MB).' });
        return;
      }
      const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
      const savedName = `grondplan-m-leuven-${Date.now()}.${ext}`;
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      const targetPath = path.resolve(UPLOADS_DIR, savedName);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Ongeldig bestandspad.' });
        return;
      }
      fs.writeFileSync(targetPath, buffer);

      db.auctionState.floorplanImageUrl = `/uploads/${savedName}`;
      db.auctionState.updatedAt = new Date().toISOString();
      persistDB();
      broadcastState('floorplan_updated');
      res.json({ floorplanImageUrl: db.auctionState.floorplanImageUrl, fileName });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Grondplan opladen mislukt.',
      });
    }
  });

  app.post('/api/import/artwork-image', requireAdmin, (req, res) => {
    try {
      const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
      const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
      if (!match) {
        res.status(400).json({ error: 'Ongeldige afbeelding (kies PNG, JPG of WEBP).' });
        return;
      }
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length > 8 * 1024 * 1024) {
        res.status(413).json({ error: 'Afbeelding is te groot (max. 8 MB).' });
        return;
      }
      const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
      const savedName = `kunstwerk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      const targetPath = path.resolve(UPLOADS_DIR, savedName);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Ongeldig bestandspad.' });
        return;
      }
      fs.writeFileSync(targetPath, buffer);
      res.json({ imageUrl: `/uploads/${savedName}` });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Afbeelding opladen mislukt.',
      });
    }
  });

  app.patch('/api/auction', requireAdmin, (req, res) => {
    const {
      activeLotId,
      hammerStage,
      isLiveSessionActive,
      auctionClosed,
      announcement,
      publicBaseUrl,
      timerAction,
      durationSeconds,
    } = req.body ?? {};
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    if (typeof activeLotId === 'string' && db.artworks.some((a) => a.id === activeLotId)) {
      db.auctionState.activeLotId = activeLotId;
      // Reset aftelklok bij wissel naar ander kunstwerk
      db.auctionState.lotTimerEndsAt = null;
      db.auctionState.lotTimerRemainingSeconds = db.auctionState.lotDurationSeconds;
    }

    if (
      hammerStage === 'open' ||
      hammerStage === 'going_once' ||
      hammerStage === 'going_twice' ||
      hammerStage === 'hammer_down'
    ) {
      db.auctionState.hammerStage = hammerStage;
    }

    if (typeof isLiveSessionActive === 'boolean') {
      db.auctionState.isLiveSessionActive = isLiveSessionActive;
    }

    if (typeof auctionClosed === 'boolean') {
      db.auctionState.auctionClosed = auctionClosed;
      if (auctionClosed) {
        db.auctionState.isLiveSessionActive = false;
        db.auctionState.hammerStage = 'hammer_down';
        db.auctionState.lotTimerEndsAt = null;
        db.auctionState.lotTimerRemainingSeconds = 0;
        const activeLot = db.artworks.find((a) => a.id === db.auctionState.activeLotId);
        if (activeLot && activeLot.status === 'live') {
          activeLot.status = activeLot.currentBid > 0 ? 'sold' : 'passed';
          activeLot.updatedAt = nowIso;
        }
      } else {
        db.auctionState.isLiveSessionActive = true;
        db.auctionState.hammerStage = 'open';
        db.auctionState.lotTimerRemainingSeconds = db.auctionState.lotDurationSeconds;
      }
    }

    if (typeof durationSeconds === 'number' && Number.isFinite(durationSeconds) && durationSeconds >= 30) {
      const clamped = Math.min(3600, Math.round(durationSeconds));
      db.auctionState.lotDurationSeconds = clamped;
      if (!db.auctionState.lotTimerEndsAt) {
        db.auctionState.lotTimerRemainingSeconds = clamped;
      }
    }

    if (timerAction === 'start') {
      const rem = getEffectiveRemainingSeconds(db.auctionState) || db.auctionState.lotDurationSeconds;
      db.auctionState.lotTimerRemainingSeconds = rem;
      db.auctionState.lotTimerEndsAt = new Date(nowMs + rem * 1000).toISOString();
    } else if (timerAction === 'pause') {
      db.auctionState.lotTimerRemainingSeconds = getEffectiveRemainingSeconds(db.auctionState);
      db.auctionState.lotTimerEndsAt = null;
    } else if (timerAction === 'reset') {
      db.auctionState.lotTimerEndsAt = null;
      db.auctionState.lotTimerRemainingSeconds = db.auctionState.lotDurationSeconds;
    } else if (timerAction === 'add_60') {
      const rem = getEffectiveRemainingSeconds(db.auctionState) + 60;
      db.auctionState.lotTimerRemainingSeconds = rem;
      if (db.auctionState.lotTimerEndsAt) {
        db.auctionState.lotTimerEndsAt = new Date(nowMs + rem * 1000).toISOString();
      }
    }

    if (typeof announcement === 'string') {
      db.auctionState.announcement = announcement.trim().slice(0, 240);
    }

    if (publicBaseUrl === null || publicBaseUrl === '') {
      db.auctionState.publicBaseUrl = null;
    } else if (typeof publicBaseUrl === 'string') {
      const trimmedUrl = publicBaseUrl.trim().replace(/\/+$/, '');
      if (trimmedUrl.length > 200) {
        res.status(400).json({ error: 'Domein-URL is te lang.' });
        return;
      }
      try {
        const candidate = /^https?:\/\//i.test(trimmedUrl) ? trimmedUrl : `https://${trimmedUrl}`;
        const parsed = new URL(candidate);
        if (
          (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
          (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost') ||
          parsed.username ||
          parsed.password
        ) {
          res.status(400).json({ error: 'Ongeldige domeinnaam. Voorbeeld: https://artforclimate.leuven2030.be' });
          return;
        }
        db.auctionState.publicBaseUrl = parsed.origin;
      } catch {
        res.status(400).json({ error: 'Ongeldige domeinnaam. Voorbeeld: https://artforclimate.leuven2030.be' });
        return;
      }
    }

    db.auctionState.updatedAt = nowIso;
    persistDB();
    broadcastState('auction_updated');
    res.json({ auctionState: db.auctionState });
  });

  app.post('/api/auction/reset', requireAdmin, (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (code !== '3000') {
      res.status(400).json({ error: 'Ongeldige bevestigingscode. Voer 3000 in.' });
      return;
    }
    const preservedAdmin = db.adminCredential ?? null;
    db = createInitialSeed();
    db.adminCredential = preservedAdmin;
    persistDB();
    broadcastState('auction_reset');
    res.json(getPublicSnapshot());
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API-route niet gevonden.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexPath = path.resolve(distDir, 'index.html');
    const runtimeConfig = {
      url: (process.env.VITE_SUPABASE_URL || '').trim(),
      anonKey: (
        process.env.VITE_SUPABASE_ANON_KEY ||
        process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
        ''
      ).trim(),
    };
    const runtimeScript =
      runtimeConfig.anonKey
        ? `<script>window.__SUPABASE_RUNTIME_CONFIG__=${JSON.stringify(runtimeConfig).replace(/</g, '\\u003c')};</script>`
        : '';

    const serveProdIndex = (_req: express.Request, res: express.Response) => {
      try {
        let html = fs.readFileSync(indexPath, 'utf-8');
        if (runtimeScript) {
          html = html.replace('</head>', `${runtimeScript}</head>`);
        }
        res.type('html').send(html);
      } catch {
        res.sendFile(indexPath);
      }
    };

    app.get('/', serveProdIndex);
    app.use(express.static(distDir, { index: false }));
    app.get('*', serveProdIndex);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Art for Climate server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
