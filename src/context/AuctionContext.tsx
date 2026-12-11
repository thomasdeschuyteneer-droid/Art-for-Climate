import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AdminAuthStatus,
  Artwork,
  AuctionSnapshot,
  AuctionState,
  Bid,
  BidderBillingProfile,
  BidderSummary,
  InvoiceOrganizerSettings,
} from '../types/auction';
import { normalizePersonName, normalizeVatNumber } from '../utils/format';
import { buildInitialSeedSnapshot, DEFAULT_ORGANIZER_SETTINGS } from '../utils/catalogSeed';
import {
  isSupabaseConfigured,
  mapArtworkRow,
  mapAuctionStateRow,
  mapBidRow,
  mapBidderRow,
  mapOrganizerSettingsRow,
  supabase,
  type ArtworkRow,
  type AuctionStateRow,
  type BidRow,
  type BidderRow,
} from '../lib/supabase';

interface AuctionUpdatePayload extends Partial<AuctionState> {
  timerAction?: 'start' | 'pause' | 'reset' | 'add_60';
  durationSeconds?: number;
}

export interface BidderRegistrationInput {
  bidderNumber?: string;
  name: string;
  companyName?: string;
  vatNumber?: string;
  email: string;
  phone: string;
  street: string;
  postalCode: string;
  city: string;
  country: string;
  pin: string;
}

interface AuctionContextValue {
  artworks: Artwork[];
  bids: Bid[];
  bidders: BidderSummary[];
  auctionState: AuctionState | null;
  billingProfiles: BidderBillingProfile[];
  organizerSettings: InvoiceOrganizerSettings;
  authStatus: AdminAuthStatus;
  isAdmin: boolean;
  currentBidderName: string | null;
  hasBidderSession: boolean;
  myBids: Bid[];
  publicBids: Bid[];
  onSiteVerified: boolean;
  setOnSiteVerified: (verified: boolean) => void;
  loading: boolean;
  connected: boolean;
  error: string | null;
  setCurrentBidderName: (name: string | null, sessionToken?: string | null) => void;
  refreshAuthStatus: () => Promise<AdminAuthStatus>;
  loginAdmin: (username: string, password: string) => Promise<void>;
  logoutAdmin: () => Promise<void>;
  registerBidder: (input: BidderRegistrationInput) => Promise<BidderSummary>;
  loginExistingBidder: (name: string, pin: string) => Promise<BidderSummary>;
  refreshMyBids: () => Promise<void>;
  placeBid: (input: {
    artworkId: string;
    amount: number;
    bidderNumber?: string;
    source?: 'qr' | 'floor' | 'visitor' | 'desk';
  }) => Promise<{ bid: Bid; artwork: Artwork }>;
  undoLastBid: (artworkId: string) => Promise<Artwork>;
  awardAllLeadingLots: () => Promise<number>;
  createArtwork: (payload: Partial<Artwork>) => Promise<Artwork>;
  updateArtwork: (id: string, payload: Partial<Artwork>) => Promise<Artwork>;
  deleteArtwork: (id: string) => Promise<void>;
  updateAuctionState: (payload: AuctionUpdatePayload) => Promise<AuctionState>;
  importCatalogPdf: (input: {
    fileName: string;
    base64: string;
    replaceExisting?: boolean;
  }) => Promise<{ importedCount: number; totalPages: number; message: string; rawPreview?: string }>;
  uploadArtworkImage: (input: { fileName: string; dataUrl: string }) => Promise<string>;
  fetchBillingData: () => Promise<void>;
  updateBillingProfile: (
    bidderNumber: string,
    payload: Partial<BidderBillingProfile>
  ) => Promise<BidderBillingProfile>;
  updateOrganizerSettings: (
    payload: Partial<InvoiceOrganizerSettings>
  ) => Promise<InvoiceOrganizerSettings>;
  resetAuction: (code: string) => Promise<void>;
  refreshState: () => Promise<void>;
  favoriteIds: string[];
  isFavorite: (artworkId: string) => boolean;
  toggleFavorite: (artworkId: string) => void;
  clearFavorites: () => void;
}

const AuctionContext = createContext<AuctionContextValue | null>(null);
const BIDDER_STORAGE_KEY = 'art_for_climate_bidder_name';
const BIDDER_TOKEN_STORAGE_KEY = 'art_for_climate_bidder_token';
const LEGACY_BIDDER_EMAIL_KEY = 'art_for_climate_bidder_email';
const MY_BIDS_CACHE_KEY = 'art_for_climate_my_bids_v1';
const ONSITE_STORAGE_KEY = 'art_for_climate_mleuven_onsite';
const FAVORITES_STORAGE_KEY = 'art_for_climate_favorites_v1';
const LOCAL_SNAPSHOT_KEY = 'art_for_climate_static_snapshot_v12c';
const LOCAL_BILLING_KEY = 'art_for_climate_static_billing_v5';
const LOCAL_PIN_KEY = 'art_for_climate_static_pins_v1';
const LOCAL_SETTINGS_KEY = 'art_for_climate_static_settings_v5';
const PUBLIC_ARTWORK_COLUMNS =
  'id, lot_number, title, artist, artist_location, year, category, medium, dimensions, gallery_room, plinth_code, provenance, climate_impact, description, image_url, credit, estimate_low, estimate_high, starting_bid, current_bid, bid_count, status, created_at, updated_at';

interface LocalBidderAuthRecord {
  pinSalt: string;
  pinHash: string;
  sessionToken: string;
}

function loadLocalPinMap(): Record<string, LocalBidderAuthRecord> {
  try {
    const raw = window.localStorage.getItem(LOCAL_PIN_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return parsed as Record<string, LocalBidderAuthRecord>;
      }
    }
  } catch {
    // Negeer
  }
  return {};
}

function saveLocalPinMap(map: Record<string, LocalBidderAuthRecord>): void {
  try {
    window.localStorage.setItem(LOCAL_PIN_KEY, JSON.stringify(map));
  } catch {
    // Negeer
  }
}

function generateLocalHex(bytes = 16): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint8Array(bytes);
    crypto.getRandomValues(buf);
    return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
}

async function hashLocalPin(salt: string, pin: string): Promise<string> {
  const input = `${salt}:${pin}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function loadLocalFallbackSnapshot(): AuctionSnapshot {
  try {
    const raw = window.localStorage.getItem(LOCAL_SNAPSHOT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AuctionSnapshot;
      if (Array.isArray(parsed.artworks) && parsed.artworks.length > 0 && parsed.auctionState) {
        return parsed;
      }
    }
  } catch {
    // Val terug op officiële gebundelde catalogus
  }
  return buildInitialSeedSnapshot();
}

function loadLocalBillingProfiles(): BidderBillingProfile[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_BILLING_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as BidderBillingProfile[];
    }
  } catch {
    // Negeer
  }
  return [];
}

function loadLocalOrganizerSettings(): InvoiceOrganizerSettings {
  try {
    const raw = window.localStorage.getItem(LOCAL_SETTINGS_KEY);
    if (raw) {
      return { ...DEFAULT_ORGANIZER_SETTINGS, ...(JSON.parse(raw) as Partial<InvoiceOrganizerSettings>) };
    }
  } catch {
    // Negeer
  }
  return DEFAULT_ORGANIZER_SETTINGS;
}

function loadStoredFavorites(): string[] {
  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return Array.from(
        new Set(parsed.filter((id): id is string => typeof id === 'string' && id.length > 0))
      );
    }
  } catch {
    // Negeer opslagfout
  }
  return [];
}

function loadCachedMyBids(bidderName: string | null): Bid[] {
  if (!bidderName) return [];
  try {
    const raw = window.localStorage.getItem(MY_BIDS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const lower = bidderName.toLowerCase();
    return (parsed as Bid[]).filter(
      (b) => b && typeof b.artworkId === 'string' && String(b.bidderNumber || '').toLowerCase() === lower
    );
  } catch {
    return [];
  }
}

function saveCachedMyBids(bidsToSave: Bid[]): void {
  try {
    const dedup = Array.from(new Map(bidsToSave.map((b) => [b.id, b])).values()).slice(0, 250);
    window.localStorage.setItem(MY_BIDS_CACHE_KEY, JSON.stringify(dedup));
  } catch {
    // Negeer opslagfout
  }
}

function mergeBidsList(primary: Bid[], secondary: Bid[]): Bid[] {
  const byId = new Map<string, Bid>();
  for (const b of secondary) {
    if (b?.id) byId.set(b.id, b);
  }
  for (const b of primary) {
    if (b?.id) byId.set(b.id, b);
  }
  return Array.from(byId.values()).sort(
    (a, b) => b.createdAt.localeCompare(a.createdAt) || b.amount - a.amount
  );
}

export function AuctionProvider({ children }: { children: React.ReactNode }) {
  const [snapshot, setSnapshot] = useState<AuctionSnapshot>(() => buildInitialSeedSnapshot());
  const [billingProfiles, setBillingProfiles] = useState<BidderBillingProfile[]>([]);
  const [organizerSettings, setOrganizerSettings] = useState<InvoiceOrganizerSettings>(
    DEFAULT_ORGANIZER_SETTINGS
  );

  // Sessietoken blijft uitsluitend in geheugen (nooit in localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const authTokenRef = useRef<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus>({
    configured: true,
    hasEnvCredentials: true,
    authenticated: false,
    username: null,
    serverReachable: true,
    authMode: isSupabaseConfigured ? 'supabase' : 'server',
  });

  const [backendAvailable, setBackendAvailable] = useState<boolean>(true);
  const backendAvailableRef = useRef<boolean>(true);
  const channelRef = useRef<BroadcastChannel | null>(null);

  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [storedBidderName, setStoredBidderName] = useState<string | null>(() => {
    try {
      const saved = window.localStorage.getItem(BIDDER_STORAGE_KEY);
      if (!saved || /^#\d{1,4}$/.test(saved.trim())) return null;
      return normalizePersonName(saved);
    } catch {
      return null;
    }
  });
  const [storedBidderToken, setStoredBidderToken] = useState<string | null>(() => {
    try {
      window.localStorage.removeItem(LEGACY_BIDDER_EMAIL_KEY);
      const saved = window.localStorage.getItem(BIDDER_TOKEN_STORAGE_KEY);
      return saved && saved.trim() ? saved.trim() : null;
    } catch {
      return null;
    }
  });
  const storedBidderNameRef = useRef<string | null>(storedBidderName);
  const storedBidderTokenRef = useRef<string | null>(storedBidderToken);
  storedBidderNameRef.current = storedBidderName;
  storedBidderTokenRef.current = storedBidderToken;
  const [onSiteVerifiedState, setOnSiteVerifiedState] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('zaal') === 'mleuven') {
        window.localStorage.setItem(ONSITE_STORAGE_KEY, '1');
        return true;
      }
      return window.localStorage.getItem(ONSITE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => loadStoredFavorites());

  const setMemoryToken = useCallback((token: string | null) => {
    authTokenRef.current = token;
    setAuthToken(token);
  }, []);

  const persistLocalFallback = useCallback(
    (
      nextSnap: AuctionSnapshot,
      nextBilling?: BidderBillingProfile[],
      nextSettings?: InvoiceOrganizerSettings
    ) => {
      try {
        window.localStorage.setItem(LOCAL_SNAPSHOT_KEY, JSON.stringify(nextSnap));
        if (nextBilling) {
          window.localStorage.setItem(LOCAL_BILLING_KEY, JSON.stringify(nextBilling));
        }
        if (nextSettings) {
          window.localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(nextSettings));
        }
        channelRef.current?.postMessage({
          snapshot: nextSnap,
          billingProfiles: nextBilling,
          organizerSettings: nextSettings,
        });
      } catch {
        // Negeer opslagfout
      }
    },
    []
  );

  const setOnSiteVerified = useCallback((verified: boolean) => {
    setOnSiteVerifiedState(verified);
    try {
      if (verified) {
        window.localStorage.setItem(ONSITE_STORAGE_KEY, '1');
      } else {
        window.localStorage.removeItem(ONSITE_STORAGE_KEY);
      }
    } catch {
      // Negeer opslagfout
    }
  }, []);

  const refreshAuthStatus = useCallback(async (): Promise<AdminAuthStatus> => {
    if (isSupabaseConfigured && supabase) {
      try {
        const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
        const session = sessionData?.session;
        if (!sessionErr && session?.user) {
          const { data: adminRow, error: adminErr } = await supabase
            .from('admin_users')
            .select('email')
            .maybeSingle();
          if (!adminErr && adminRow?.email) {
            await supabase.realtime.setAuth(session.access_token);
            setMemoryToken(session.access_token);
            backendAvailableRef.current = true;
            setBackendAvailable(true);
            const okStatus: AdminAuthStatus = {
              configured: true,
              hasEnvCredentials: true,
              authenticated: true,
              username: session.user.email ?? adminRow.email,
              serverReachable: true,
              authMode: 'supabase',
            };
            setAuthStatus(okStatus);
            return okStatus;
          }
        }
        setMemoryToken(null);
        const unauthStatus: AdminAuthStatus = {
          configured: true,
          hasEnvCredentials: true,
          authenticated: false,
          username: null,
          serverReachable: true,
          authMode: 'supabase',
        };
        setAuthStatus(unauthStatus);
        return unauthStatus;
      } catch {
        setMemoryToken(null);
        const errStatus: AdminAuthStatus = {
          configured: true,
          hasEnvCredentials: true,
          authenticated: false,
          username: null,
          serverReachable: false,
          authMode: 'supabase',
        };
        setAuthStatus(errStatus);
        return errStatus;
      }
    }

    const attemptFetch = async (): Promise<AdminAuthStatus> => {
      const headers: Record<string, string> = {};
      if (authTokenRef.current) {
        headers.Authorization = `Bearer ${authTokenRef.current}`;
      }
      const res = await fetch('/api/auth/status', { headers, cache: 'no-store' });
      const ct = res.headers.get('content-type') || '';
      if ((res.status === 502 || res.status === 503 || res.status === 504) && !ct.includes('application/json')) {
        throw new Error('RETRYABLE_GATEWAY');
      }
      if (!res.ok || !ct.includes('application/json')) {
        throw new Error('NO_BACKEND');
      }
      const data = (await res.json()) as AdminAuthStatus;
      return { ...data, serverReachable: true, authMode: 'server' };
    };

    try {
      let nextStatus: AdminAuthStatus;
      try {
        nextStatus = await attemptFetch();
      } catch (err) {
        if (err instanceof Error && err.message === 'NO_BACKEND') {
          throw err;
        }
        await new Promise((r) => window.setTimeout(r, 700));
        nextStatus = await attemptFetch();
      }
      backendAvailableRef.current = true;
      setBackendAvailable(true);
      setAuthStatus(nextStatus);
      if (!nextStatus.authenticated && authTokenRef.current) {
        setMemoryToken(null);
      }
      return nextStatus;
    } catch {
      const fallback: AdminAuthStatus = {
        configured: false,
        hasEnvCredentials: false,
        authenticated: false,
        username: null,
        serverReachable: false,
        authMode: 'server',
      };
      setMemoryToken(null);
      setAuthStatus(fallback);
      return fallback;
    }
  }, [setMemoryToken]);

  const refreshState = useCallback(async () => {
    if (isSupabaseConfigured && supabase) {
      try {
        const artworkColumns = authTokenRef.current ? '*' : PUBLIC_ARTWORK_COLUMNS;
        const [artworksRes, stateRes] = await Promise.all([
          supabase.from('artworks').select(artworkColumns).order('lot_number', { ascending: true }),
          supabase.from('auction_state').select('*').eq('id', 'main').maybeSingle(),
        ]);

        if (artworksRes.error) throw artworksRes.error;
        if (stateRes.error) throw stateRes.error;

        const seedSnap = buildInitialSeedSnapshot();
        const mappedArtworks =
          artworksRes.data && artworksRes.data.length > 0
            ? (artworksRes.data as unknown as ArtworkRow[]).map((row) => {
                const mapped = mapArtworkRow(row);
                return authTokenRef.current ? mapped : { ...mapped, highestBidderNumber: null };
              })
            : seedSnap.artworks;
        const mappedState = stateRes.data
          ? mapAuctionStateRow(stateRes.data as AuctionStateRow)
          : seedSnap.auctionState;

        let mappedBids: Bid[] = [];
        let mappedBidders: BidderSummary[] = [];
        if (authTokenRef.current) {
          const [bidsRes, biddersRes] = await Promise.all([
            supabase
              .from('bids')
              .select('*')
              .order('created_at', { ascending: false })
              .limit(500),
            supabase.from('bidders').select('bidder_number, name, city, registered_at'),
          ]);
          if (!bidsRes.error && bidsRes.data) {
            mappedBids = (bidsRes.data as BidRow[]).map(mapBidRow);
          }
          if (!biddersRes.error && biddersRes.data) {
            mappedBidders = (biddersRes.data as Array<{
              bidder_number: string;
              name?: string;
              city?: string;
              registered_at?: string;
            }>).map((b) => ({
              bidderNumber: b.name?.trim() || b.bidder_number,
              city: b.city || 'Leuven',
              registeredAt: b.registered_at || new Date().toISOString(),
            }));
          }
        } else {
          let publicRows: Bid[] = [];
          try {
            const { data: pubData, error: pubErr } = await supabase.rpc('get_public_bids');
            if (!pubErr && Array.isArray(pubData)) {
              publicRows = (pubData as BidRow[]).map((r) => ({ ...mapBidRow(r), bidderNumber: '' }));
            }
          } catch {
            // RPC optioneel zolang schema niet opnieuw is uitgevoerd
          }

          let ownRows: Bid[] = [];
          if (storedBidderNameRef.current) {
            const activeName = storedBidderNameRef.current;
            const activeToken = storedBidderTokenRef.current || '';
            const localCached = loadCachedMyBids(activeName);
            if (activeToken) {
              const { data: myBidRows, error: myBidsErr } = await supabase.rpc('get_bidder_bids', {
                p_bidder_number: activeName,
                p_token: activeToken,
              });
              if (!myBidsErr && Array.isArray(myBidRows)) {
                const serverBids = (myBidRows as BidRow[]).map(mapBidRow);
                ownRows = serverBids;
                saveCachedMyBids(serverBids);
              } else {
                ownRows = localCached;
              }
            } else {
              ownRows = localCached;
            }
          }
          mappedBids = mergeBidsList(ownRows, publicRows);
        }

        backendAvailableRef.current = true;
        setBackendAvailable(true);
        setSnapshot({
          artworks: mappedArtworks,
          bids: mappedBids,
          bidders: mappedBidders,
          auctionState: mappedState,
        });
        setError(null);
      } catch {
        // Fallback naar officiële bundel als schema nog niet is uitgevoerd
        backendAvailableRef.current = true;
        setBackendAvailable(true);
        setSnapshot((prev) => (prev.artworks.length > 0 ? prev : buildInitialSeedSnapshot()));
        setError(null);
      } finally {
        setLoading(false);
      }
      return;
    }

    try {
      const headers: Record<string, string> = {};
      if (authTokenRef.current) {
        headers.Authorization = `Bearer ${authTokenRef.current}`;
      }
      const res = await fetch('/api/state', { headers });
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || !ct.includes('application/json')) {
        throw new Error('STATIC_HOSTING');
      }
      const data = (await res.json()) as AuctionSnapshot;
      if (!Array.isArray(data.artworks) || data.artworks.length === 0) {
        throw new Error('STATIC_HOSTING');
      }
      if (!authTokenRef.current && storedBidderNameRef.current) {
        const localCached = loadCachedMyBids(storedBidderNameRef.current);
        let ownBids = localCached;
        if (storedBidderTokenRef.current) {
          try {
            const myRes = await fetch('/api/bidders/my-bids', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                name: storedBidderNameRef.current,
                sessionToken: storedBidderTokenRef.current,
              }),
            });
            if (myRes.ok) {
              const myData = (await myRes.json()) as { bids?: Bid[] };
              if (Array.isArray(myData.bids)) {
                ownBids = myData.bids;
                saveCachedMyBids(myData.bids);
              }
            }
          } catch {
            // Gebruik lokale cache indien offline
          }
        }
        data.bids = mergeBidsList(ownBids, Array.isArray(data.bids) ? data.bids : []);
      }
      backendAvailableRef.current = true;
      setBackendAvailable(true);
      setSnapshot(data);
      setError(null);
    } catch {
      backendAvailableRef.current = false;
      setBackendAvailable(false);
      setConnected(true);
      const localSnap = loadLocalFallbackSnapshot();
      setSnapshot(localSnap);
      setBillingProfiles(loadLocalBillingProfiles());
      setOrganizerSettings(loadLocalOrganizerSettings());
      setError(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const adminFetch = useCallback(
    async (url: string, options: RequestInit = {}) => {
      const headers: Record<string, string> = {
        ...((options.headers as Record<string, string>) || {}),
      };
      if (authTokenRef.current) {
        headers.Authorization = `Bearer ${authTokenRef.current}`;
      }
      const res = await fetch(url, { ...options, headers });
      if (res.status === 401) {
        setMemoryToken(null);
        setBillingProfiles([]);
        setAuthStatus((prev) => ({ ...prev, authenticated: false, username: null }));
      }
      return res;
    },
    [setMemoryToken]
  );

  const fetchBillingData = useCallback(async () => {
    if (!authTokenRef.current) return;
    if (isSupabaseConfigured && supabase) {
      try {
        const [biddersRes, settingsRes] = await Promise.all([
          supabase
            .from('bidders')
            .select(
              'bidder_number, name, company_name, vat_number, email, phone, street, postal_code, city, country, registered_at'
            )
            .order('registered_at', { ascending: true }),
          supabase.from('organizer_settings').select('*').eq('id', 'main').maybeSingle(),
        ]);
        if (!biddersRes.error && biddersRes.data) {
          setBillingProfiles((biddersRes.data as any[]).map(mapBidderRow));
        }
        if (!settingsRes.error && settingsRes.data) {
          setOrganizerSettings(mapOrganizerSettingsRow(settingsRes.data as any));
        }
      } catch {
        // Negeer netwerkfout
      }
      return;
    }
    if (!backendAvailableRef.current) {
      setBillingProfiles(loadLocalBillingProfiles());
      setOrganizerSettings(loadLocalOrganizerSettings());
      return;
    }
    try {
      const res = await adminFetch('/api/admin/billing');
      if (!res.ok) return;
      const data = (await res.json()) as {
        bidders: BidderBillingProfile[];
        organizerSettings: InvoiceOrganizerSettings;
      };
      if (Array.isArray(data.bidders)) setBillingProfiles(data.bidders);
      if (data.organizerSettings) setOrganizerSettings(data.organizerSettings);
    } catch {
      // Negeer netwerkfout
    }
  }, [adminFetch]);

  useEffect(() => {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('art_for_climate_sync');
      channelRef.current = ch;
      ch.onmessage = (ev) => {
        if (Array.isArray(ev.data?.favoriteIds)) {
          setFavoriteIds(ev.data.favoriteIds as string[]);
        }
        if (!isSupabaseConfigured && !backendAvailableRef.current && ev.data?.snapshot) {
          setSnapshot(ev.data.snapshot as AuctionSnapshot);
          if (ev.data.billingProfiles && authTokenRef.current) {
            setBillingProfiles(ev.data.billingProfiles as BidderBillingProfile[]);
          }
          if (ev.data.organizerSettings) {
            setOrganizerSettings(ev.data.organizerSettings as InvoiceOrganizerSettings);
          }
        }
      };
    }

    const onStorage = (ev: StorageEvent) => {
      if (ev.key === FAVORITES_STORAGE_KEY) {
        setFavoriteIds(loadStoredFavorites());
      }
    };
    window.addEventListener('storage', onStorage);

    if (isSupabaseConfigured && supabase) {
      const client = supabase;
      void refreshAuthStatus().then(() => refreshState());

      const realtimeChannel = client
        .channel('art-for-climate-realtime')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'artworks' },
          (payload) => {
            if (payload.eventType === 'DELETE') {
              const oldId = (payload.old as { id?: string } | null)?.id;
              if (!oldId) return;
              setSnapshot((prev) => ({
                ...prev,
                artworks: prev.artworks.filter((a) => a.id !== oldId),
              }));
              return;
            }
            if (payload.new && typeof payload.new === 'object') {
              const rawMapped = mapArtworkRow(payload.new as ArtworkRow);
              const updatedArtwork = authTokenRef.current
                ? rawMapped
                : { ...rawMapped, highestBidderNumber: null };
              setSnapshot((prev) => {
                const exists = prev.artworks.some((a) => a.id === updatedArtwork.id);
                const nextArtworks = exists
                  ? prev.artworks.map((a) => (a.id === updatedArtwork.id ? updatedArtwork : a))
                  : [...prev.artworks, updatedArtwork];
                return {
                  ...prev,
                  artworks: nextArtworks.sort((a, b) => a.lotNumber - b.lotNumber),
                };
              });
              if (!authTokenRef.current) {
                if (storedBidderNameRef.current && storedBidderTokenRef.current) {
                  void refreshMyBidsFor(storedBidderNameRef.current, storedBidderTokenRef.current);
                } else {
                  void client
                    .rpc('get_public_bids')
                    .then(({ data: pubData, error: pubErr }) => {
                      if (!pubErr && Array.isArray(pubData)) {
                        const publicRows = (pubData as BidRow[]).map((r) => ({
                          ...mapBidRow(r),
                          bidderNumber: '',
                        }));
                        setSnapshot((prev) => ({
                          ...prev,
                          bids: mergeBidsList(
                            storedBidderNameRef.current
                              ? loadCachedMyBids(storedBidderNameRef.current)
                              : [],
                            publicRows
                          ),
                        }));
                      }
                    });
                }
              }
            }
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'auction_state' },
          (payload) => {
            if (payload.new && typeof payload.new === 'object') {
              const nextState = mapAuctionStateRow(payload.new as AuctionStateRow);
              setSnapshot((prev) => ({
                ...prev,
                auctionState: nextState,
              }));
            }
          }
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            setConnected(true);
          } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            setConnected(false);
          }
        });

      const {
        data: { subscription: authSubscription },
      } = client.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT' || !session) {
          setMemoryToken(null);
          setBillingProfiles([]);
          setAuthStatus((prev) => ({
            ...prev,
            authenticated: false,
            username: null,
            authMode: 'supabase',
          }));
        } else if (event === 'TOKEN_REFRESHED' && session.access_token) {
          setMemoryToken(session.access_token);
        }
      });

      return () => {
        authSubscription.unsubscribe();
        void client.removeChannel(realtimeChannel);
        channelRef.current?.close();
        window.removeEventListener('storage', onStorage);
      };
    }

    let source: EventSource | null = null;
    let reconnectTimer: number | null = null;

    const connectSSE = () => {
      if (!backendAvailableRef.current) return;
      source = new EventSource('/api/events');

      const handleEvent = (event: MessageEvent) => {
        try {
          const parsed = JSON.parse(event.data) as { snapshot?: AuctionSnapshot };
          if (parsed?.snapshot) {
            const incoming = parsed.snapshot;
            if (!authTokenRef.current && storedBidderNameRef.current) {
              const cachedOwn = loadCachedMyBids(storedBidderNameRef.current);
              incoming.bids = mergeBidsList(
                cachedOwn,
                Array.isArray(incoming.bids) ? incoming.bids : []
              );
            }
            setSnapshot(incoming);
            setLoading(false);
            setError(null);
            if (
              authTokenRef.current &&
              (event.type === 'bidder_registered' ||
                event.type === 'bidder_updated' ||
                event.type === 'bid_placed' ||
                event.type === 'bid_undone' ||
                event.type === 'auction_reset')
            ) {
              void fetchBillingData();
            }
          }
        } catch {
          // Negeer lege keepalive-berichten
        }
      };

      source.onopen = () => {
        setConnected(true);
      };

      const eventNames = [
        'init',
        'sync',
        'bid_placed',
        'bidder_registered',
        'bidder_updated',
        'artwork_created',
        'artwork_updated',
        'artwork_deleted',
        'auction_updated',
        'catalog_imported',
        'floorplan_updated',
        'auction_reset',
      ];
      for (const name of eventNames) {
        source.addEventListener(name, handleEvent);
      }

      source.onerror = () => {
        if (!backendAvailableRef.current) {
          source?.close();
          return;
        }
        setConnected(false);
        source?.close();
        if (reconnectTimer === null) {
          reconnectTimer = window.setTimeout(() => {
            reconnectTimer = null;
            connectSSE();
          }, 3000);
        }
      };
    };

    void refreshState().then(() => {
      void refreshAuthStatus();
      if (backendAvailableRef.current) {
        connectSSE();
      }
    });

    return () => {
      source?.close();
      channelRef.current?.close();
      window.removeEventListener('storage', onStorage);
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
    };
  }, [fetchBillingData, refreshState, refreshAuthStatus, setMemoryToken]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !authToken) return;
    const client = supabase;
    let active = true;
    let adminChannel: ReturnType<typeof client.channel> | null = null;

    const setupAdminRealtime = async () => {
      try {
        await client.realtime.setAuth(authToken);
      } catch {
        // Negeer als socket nog verbindt
      }
      if (!active) return;

      adminChannel = client
        .channel(`art-for-climate-admin-${Date.now()}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'bids' },
          (payload) => {
            if (payload.eventType === 'DELETE') {
              const oldId = (payload.old as { id?: string } | null)?.id;
              if (!oldId) return;
              setSnapshot((prev) => ({
                ...prev,
                bids: prev.bids.filter((b) => b.id !== oldId),
              }));
              return;
            }
            if (payload.new && typeof payload.new === 'object') {
              const nextBid = mapBidRow(payload.new as BidRow);
              setSnapshot((prev) => {
                const withoutDup = prev.bids.filter((b) => b.id !== nextBid.id);
                const nextBids = [nextBid, ...withoutDup]
                  .sort(
                    (a, b) =>
                      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
                  )
                  .slice(0, 500);
                return {
                  ...prev,
                  bids: nextBids,
                };
              });
            }
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'bidders' },
          (payload) => {
            if (payload.eventType === 'DELETE') {
              const oldNum = (payload.old as { bidder_number?: string } | null)?.bidder_number;
              if (!oldNum) return;
              setSnapshot((prev) => ({
                ...prev,
                bidders: prev.bidders.filter(
                  (b) => b.bidderNumber.toLowerCase() !== oldNum.toLowerCase()
                ),
              }));
              setBillingProfiles((prev) =>
                prev.filter((p) => p.bidderNumber.toLowerCase() !== oldNum.toLowerCase())
              );
              return;
            }
            if (payload.new && typeof payload.new === 'object') {
              const row = payload.new as BidderRow;
              const mappedProfile = mapBidderRow(row);
              const displayName = mappedProfile.name.trim() || mappedProfile.bidderNumber;
              const summary: BidderSummary = {
                bidderNumber: displayName,
                city: mappedProfile.city || 'Leuven',
                registeredAt: mappedProfile.registeredAt || new Date().toISOString(),
              };

              setSnapshot((prev) => {
                const withoutDup = prev.bidders.filter(
                  (b) => b.bidderNumber.toLowerCase() !== summary.bidderNumber.toLowerCase()
                );
                return {
                  ...prev,
                  bidders: [...withoutDup, summary],
                };
              });

              setBillingProfiles((prev) => {
                const withoutDup = prev.filter(
                  (p) => p.bidderNumber.toLowerCase() !== mappedProfile.bidderNumber.toLowerCase()
                );
                return [...withoutDup, mappedProfile];
              });
            }
          }
        )
        .subscribe();
    };

    void setupAdminRealtime();

    const syncInterval = window.setInterval(() => {
      void refreshState();
      void fetchBillingData();
    }, 5000);

    return () => {
      active = false;
      window.clearInterval(syncInterval);
      if (adminChannel) {
        void client.removeChannel(adminChannel);
      }
    };
  }, [authToken, fetchBillingData, refreshState]);

  const loginAdmin = useCallback(
    async (username: string, password: string) => {
      const cleanUser = username.trim();

      if (isSupabaseConfigured && supabase) {
        if (!cleanUser.includes('@')) {
          throw new Error(
            'Meld je aan met je Supabase-beheerders-e-mailadres (bv. thomas.deschuyteneer07@gmail.com).'
          );
        }
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email: cleanUser,
          password,
        });
        if (signInError || !data.session) {
          const msg = signInError?.message || '';
          if (/email not confirmed/i.test(msg)) {
            throw new Error(
              'Dit e-mailadres is in Supabase nog niet bevestigd. Bevestig de gebruiker bij Authentication → Users in Supabase.'
            );
          }
          if (/invalid login credentials/i.test(msg)) {
            throw new Error('Ongeldig e-mailadres of wachtwoord.');
          }
          throw new Error(msg ? `Aanmelden mislukt: ${msg}` : 'Ongeldig e-mailadres of wachtwoord.');
        }

        await supabase.realtime.setAuth(data.session.access_token);

        const { data: adminRow, error: adminErr } = await supabase
          .from('admin_users')
          .select('email')
          .maybeSingle();

        if (adminErr) {
          await supabase.auth.signOut();
          setMemoryToken(null);
          const msg = adminErr.message || '';
          if (
            adminErr.code === 'PGRST205' ||
            adminErr.code === '42P01' ||
            /does not exist|schema cache/i.test(msg)
          ) {
            throw new Error(
              'De Supabase-tabellen staan nog niet in de database. Voer eerst het bestand supabase/schema.sql uit in de Supabase SQL Editor.'
            );
          }
          throw new Error(
            `Beheerderscontrole in Supabase mislukt (${msg}). Controleer of supabase/schema.sql volledig is uitgevoerd.`
          );
        }

        if (!adminRow?.email) {
          const signedEmail = (data.user?.email || cleanUser).trim();
          const safeSqlEmail = signedEmail.replace(/'/g, "''");
          await supabase.auth.signOut();
          setMemoryToken(null);
          throw new Error(
            `Het e-mailadres "${signedEmail}" staat nog niet in de beheerderstabel (admin_users) in Supabase. Voer in de Supabase SQL Editor uit: INSERT INTO public.admin_users (email) VALUES ('${safeSqlEmail}') ON CONFLICT DO NOTHING;`
          );
        }

        backendAvailableRef.current = true;
        setBackendAvailable(true);
        setMemoryToken(data.session.access_token);
        await refreshAuthStatus();
        await Promise.all([refreshState(), fetchBillingData()]);
        return;
      }

      const postLogin = () =>
        fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify({ username: cleanUser, password }),
        });

      let res: Response;
      try {
        res = await postLogin();
        const firstCt = res.headers.get('content-type') || '';
        if (
          (res.status === 502 || res.status === 503 || res.status === 504) &&
          !firstCt.includes('application/json')
        ) {
          await new Promise((r) => window.setTimeout(r, 700));
          res = await postLogin();
        }
      } catch {
        try {
          await new Promise((r) => window.setTimeout(r, 700));
          res = await postLogin();
        } catch {
          throw new Error(
            'Kan geen verbinding maken met de server. Herlaad de pagina en probeer opnieuw.'
          );
        }
      }

      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        if (res.status === 502 || res.status === 503 || res.status === 504) {
          throw new Error(
            'De server is nog aan het opstarten. Wacht enkele seconden en probeer opnieuw.'
          );
        }
        const isStaticShare =
          typeof window !== 'undefined' &&
          window.location.hostname.startsWith('ais-pre-');
        throw new Error(
          isStaticShare
            ? 'Op deze statische deellink (ais-pre-...) verbergt AI Studio uit veiligheidsoverwegingen jouw Secrets (zoals VITE_SUPABASE_ANON_KEY). Open de actieve live app-omgeving (ais-dev-...) of publiceer via Netlify.'
            : 'Supabase is nog niet gekoppeld (VITE_SUPABASE_ANON_KEY ontbreekt in Secrets) en op deze URL draait geen live server. Voeg VITE_SUPABASE_ANON_KEY toe bij Secrets.'
        );
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Aanmelden mislukt.');
      }
      backendAvailableRef.current = true;
      setBackendAvailable(true);
      setMemoryToken(data.token as string);
      await refreshState();
      await refreshAuthStatus();
    },
    [fetchBillingData, refreshAuthStatus, refreshState, setMemoryToken]
  );

  const logoutAdmin = useCallback(async () => {
    if (isSupabaseConfigured && supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Negeer
      }
      setMemoryToken(null);
      setBillingProfiles([]);
      setSnapshot((prev) => ({ ...prev, bids: [] }));
      setAuthStatus({
        configured: true,
        hasEnvCredentials: true,
        authenticated: false,
        username: null,
        serverReachable: true,
        authMode: 'supabase',
      });
      return;
    }

    if (backendAvailableRef.current) {
      try {
        await fetch('/api/auth/logout', { method: 'POST' });
      } catch {
        // Negeer
      }
    }
    setMemoryToken(null);
    setBillingProfiles([]);
    setAuthStatus((prev) => ({
      ...prev,
      authenticated: false,
      username: null,
    }));
  }, [setMemoryToken]);

  const currentBidderName = useMemo(() => {
    return storedBidderName ? normalizePersonName(storedBidderName) : null;
  }, [storedBidderName]);

  const hasBidderSession = useMemo(() => {
    return Boolean(storedBidderName && storedBidderToken);
  }, [storedBidderName, storedBidderToken]);

  const refreshMyBidsFor = useCallback(
    async (targetName: string | null, targetToken: string | null) => {
      if (isSupabaseConfigured && supabase) {
        if (authTokenRef.current) {
          return;
        }
        let publicRows: Bid[] = [];
        try {
          const { data: pubData, error: pubErr } = await supabase.rpc('get_public_bids');
          if (!pubErr && Array.isArray(pubData)) {
            publicRows = (pubData as BidRow[]).map((r) => ({ ...mapBidRow(r), bidderNumber: '' }));
          }
        } catch {
          // RPC optioneel
        }

        if (!targetName) {
          if (publicRows.length > 0) {
            setSnapshot((prev) => ({ ...prev, bids: publicRows }));
          }
          return;
        }

        const localCached = loadCachedMyBids(targetName);
        if (targetToken) {
          try {
            const { data: myBidRows, error: myBidsErr } = await supabase.rpc('get_bidder_bids', {
              p_bidder_number: targetName,
              p_token: targetToken,
            });
            if (!myBidsErr && Array.isArray(myBidRows)) {
              const serverBids = (myBidRows as BidRow[]).map(mapBidRow);
              saveCachedMyBids(serverBids);
              setSnapshot((prev) => ({
                ...prev,
                bids: mergeBidsList(serverBids, publicRows.length > 0 ? publicRows : prev.bids),
              }));
              return;
            }
          } catch {
            // Val terug op lokale cache
          }
        }
        setSnapshot((prev) => ({
          ...prev,
          bids: mergeBidsList(localCached, publicRows.length > 0 ? publicRows : prev.bids),
        }));
        return;
      }

      if (backendAvailableRef.current && targetName && targetToken) {
        try {
          const myRes = await fetch('/api/bidders/my-bids', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: targetName, sessionToken: targetToken }),
          });
          if (myRes.ok) {
            const myData = (await myRes.json()) as { bids?: Bid[] };
            if (Array.isArray(myData.bids)) {
              saveCachedMyBids(myData.bids);
              setSnapshot((prev) => ({
                ...prev,
                bids: mergeBidsList(myData.bids!, prev.bids),
              }));
            }
          }
        } catch {
          // Negeer netwerkfout
        }
      }
    },
    []
  );

  const refreshMyBids = useCallback(async () => {
    await refreshMyBidsFor(storedBidderNameRef.current, storedBidderTokenRef.current);
  }, [refreshMyBidsFor]);

  const setCurrentBidderName = useCallback(
    (name: string | null, sessionToken?: string | null) => {
      const normalized = name ? normalizePersonName(name) : null;
      const cleanToken =
        sessionToken !== undefined
          ? sessionToken && sessionToken.trim()
            ? sessionToken.trim()
            : null
          : undefined;
      try {
        window.localStorage.removeItem(LEGACY_BIDDER_EMAIL_KEY);
        if (normalized) {
          window.localStorage.setItem(BIDDER_STORAGE_KEY, normalized);
          storedBidderNameRef.current = normalized;
          setStoredBidderName(normalized);
          if (cleanToken !== undefined) {
            if (cleanToken) {
              window.localStorage.setItem(BIDDER_TOKEN_STORAGE_KEY, cleanToken);
            } else {
              window.localStorage.removeItem(BIDDER_TOKEN_STORAGE_KEY);
            }
            storedBidderTokenRef.current = cleanToken;
            setStoredBidderToken(cleanToken);
          }
        } else {
          window.localStorage.removeItem(BIDDER_STORAGE_KEY);
          window.localStorage.removeItem(BIDDER_TOKEN_STORAGE_KEY);
          storedBidderNameRef.current = null;
          storedBidderTokenRef.current = null;
          setStoredBidderName(null);
          setStoredBidderToken(null);
          if (!authTokenRef.current && isSupabaseConfigured) {
            setSnapshot((prev) => ({
              ...prev,
              bids: prev.bids.map((b) => ({ ...b, bidderNumber: '' })),
            }));
          }
        }
      } catch {
        storedBidderNameRef.current = normalized;
        setStoredBidderName(normalized);
        if (cleanToken !== undefined) {
          storedBidderTokenRef.current = cleanToken;
          setStoredBidderToken(cleanToken);
        }
      }
    },
    []
  );

  const registerBidder = useCallback(
    async (input: BidderRegistrationInput) => {
      const normalizedName = normalizePersonName(input.name || input.bidderNumber || '');
      if (!normalizedName) {
        throw new Error('Vul jouw voor- en achternaam in (minstens 2 tekens).');
      }

      const rawVat = (input.vatNumber ?? '').trim();
      let normalizedVat = '';
      if (rawVat) {
        const parsed = normalizeVatNumber(rawVat);
        if (!parsed) {
          throw new Error('Het opgegeven btw-nummer is ongeldig (bv. BE 0544.963.123).');
        }
        normalizedVat = parsed;
      }

      const cleanEmail = (input.email ?? '').trim();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        throw new Error('Vul een geldig e-mailadres in.');
      }

      const cleanPhone = (input.phone ?? '').trim();
      if (cleanPhone.replace(/[^0-9]/g, '').length < 6) {
        throw new Error('Vul een geldig telefoonnummer in.');
      }

      const cleanStreet = (input.street ?? '').trim();
      const cleanPostal = (input.postalCode ?? '').trim();
      const cleanCity = (input.city ?? '').trim();
      const cleanCountry = (input.country ?? '').trim() || 'België';
      const cleanCompany = (input.companyName ?? '').trim();
      const cleanPin = (input.pin ?? '').trim();

      if (cleanStreet.length < 2 || cleanPostal.length < 2 || cleanCity.length < 2) {
        throw new Error('Vul jouw volledige adres (straat, huisnummer, postcode en gemeente) in.');
      }

      if (!/^\d{4}$/.test(cleanPin)) {
        throw new Error('Kies een persoonlijke 4-cijferige code (precies 4 cijfers).');
      }

      if (isSupabaseConfigured && supabase) {
        const { data, error: rpcErr } = await supabase.rpc('register_silent_bidder', {
          p_bidder_number: normalizedName,
          p_name: normalizedName,
          p_company_name: cleanCompany,
          p_vat_number: normalizedVat,
          p_email: cleanEmail,
          p_phone: cleanPhone,
          p_street: cleanStreet,
          p_postal_code: cleanPostal,
          p_city: cleanCity,
          p_country: cleanCountry,
          p_pin: cleanPin,
        });

        let summary: BidderSummary | null = null;

        if (!rpcErr && data) {
          summary = data as BidderSummary;
        } else {
          const msg = rpcErr?.message || 'Inschrijving als bieder is mislukt.';
          if (/Could not find the function|register_silent_bidder/i.test(msg)) {
            throw new Error(
              'De inschrijfmodule met 4-cijferige code moet nog in Supabase geactiveerd worden (voer supabase/schema.sql uit in de SQL Editor).'
            );
          }
          throw new Error(msg);
        }

        const sessionToken = summary.sessionToken || cleanPin;
        setCurrentBidderName(summary.bidderNumber, summary.sessionToken || null);
        setSnapshot((prev) => ({
          ...prev,
          bidders: prev.bidders.some(
            (b) => b.bidderNumber.toLowerCase() === summary!.bidderNumber.toLowerCase()
          )
            ? prev.bidders
            : [...prev.bidders, summary!],
        }));
        void refreshMyBidsFor(summary.bidderNumber, sessionToken);
        if (authTokenRef.current) {
          void fetchBillingData();
        }
        return summary;
      }

      if (!backendAvailableRef.current) {
        const currentProfiles = loadLocalBillingProfiles();
        const pinMap = loadLocalPinMap();
        const lowerName = normalizedName.toLowerCase();

        const existingSameEmail = cleanEmail
          ? currentProfiles.find(
              (b) =>
                b.email &&
                b.email.toLowerCase() === cleanEmail.toLowerCase() &&
                b.bidderNumber.toLowerCase() !== lowerName &&
                b.name.toLowerCase() !== lowerName
            )
          : undefined;
        if (existingSameEmail) {
          throw new Error(
            'Dit e-mailadres is reeds geregistreerd op een andere naam. Gebruik "Reeds ingeschreven? Aanmelden" met jouw geregistreerde naam en 4-cijferige code.'
          );
        }

        const existingByName = currentProfiles.find(
          (b) =>
            b.bidderNumber.toLowerCase() === lowerName || b.name.toLowerCase() === lowerName
        );
        if (existingByName) {
          throw new Error(
            `De naam "${normalizedName}" is reeds ingeschreven. Twee accounts met dezelfde voor- en achternaam zijn niet toegestaan. Ben jij reeds ingeschreven? Meld je aan via "Reeds ingeschreven? Aanmelden".`
          );
        }

        const pinSalt = generateLocalHex(16);
        const pinHash = await hashLocalPin(pinSalt, cleanPin);
        const sessionToken = generateLocalHex(24);
        pinMap[normalizedName.toLowerCase()] = { pinSalt, pinHash, sessionToken };
        saveLocalPinMap(pinMap);

        const profile: BidderBillingProfile = {
          bidderNumber: normalizedName,
          name: normalizedName,
          companyName: cleanCompany,
          vatNumber: normalizedVat,
          email: cleanEmail,
          phone: cleanPhone,
          street: cleanStreet,
          postalCode: cleanPostal,
          city: cleanCity,
          country: cleanCountry,
          registeredAt: new Date().toISOString(),
        };
        const updatedProfiles = [...currentProfiles, profile];

        const summary: BidderSummary = {
          bidderNumber: profile.bidderNumber,
          city: profile.city,
          registeredAt: profile.registeredAt,
          sessionToken,
        };
        const nextBidders = snapshot.bidders.some(
          (b) => b.bidderNumber.toLowerCase() === summary.bidderNumber.toLowerCase()
        )
          ? snapshot.bidders
          : [...snapshot.bidders, summary];
        const nextSnap: AuctionSnapshot = {
          ...snapshot,
          bidders: nextBidders,
        };
        setSnapshot(nextSnap);
        persistLocalFallback(nextSnap, updatedProfiles);
        setCurrentBidderName(summary.bidderNumber, sessionToken);
        return summary;
      }

      const res = await fetch('/api/bidders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...input,
          name: normalizedName,
          bidderNumber: normalizedName,
          email: cleanEmail,
          phone: cleanPhone,
          street: cleanStreet,
          postalCode: cleanPostal,
          city: cleanCity,
          country: cleanCountry,
          pin: cleanPin,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Inschrijving als bieder is mislukt.');
      }
      const bidder = data.bidder as BidderSummary;
      setCurrentBidderName(bidder.bidderNumber, bidder.sessionToken || null);
      await refreshState();
      return bidder;
    },
    [fetchBillingData, persistLocalFallback, refreshMyBidsFor, refreshState, setCurrentBidderName, snapshot]
  );

  const loginExistingBidder = useCallback(
    async (nameInput: string, pinInput: string): Promise<BidderSummary> => {
      const normalizedName = normalizePersonName(nameInput);
      const cleanPin = (pinInput || '').trim();
      if (!normalizedName) {
        throw new Error('Vul jouw voor- en achternaam in.');
      }
      if (!/^\d{4}$/.test(cleanPin)) {
        throw new Error('Vul jouw 4-cijferige code in (precies 4 cijfers).');
      }

      if (isSupabaseConfigured && supabase) {
        const { data, error: checkErr } = await supabase.rpc('check_bidder_exists', {
          p_bidder_number: normalizedName,
          p_pin: cleanPin,
        });
        if (!checkErr && data) {
          const parsed = data as {
            exists?: boolean;
            reason?: string;
            bidderNumber?: string;
            name?: string;
            city?: string;
            registeredAt?: string;
            sessionToken?: string;
          };
          if (!parsed?.exists || !parsed.bidderNumber) {
            if (parsed?.reason === 'NO_PIN_SET') {
              throw new Error(`NO_PIN_SET:${parsed.bidderNumber || normalizedName}`);
            }
            if (parsed?.reason === 'INVALID_PIN') {
              throw new Error(`INVALID_PIN:${normalizedName}`);
            }
            throw new Error(`NOT_FOUND:${normalizedName}`);
          }
          const displayName = parsed.name?.trim() || parsed.bidderNumber;
          const token = parsed.sessionToken || null;
          const summary: BidderSummary = {
            bidderNumber: displayName,
            city: parsed.city || 'Leuven',
            registeredAt: parsed.registeredAt || new Date().toISOString(),
            sessionToken: token || undefined,
          };
          setCurrentBidderName(summary.bidderNumber, token);
          await refreshMyBidsFor(summary.bidderNumber, token || cleanPin);
          return summary;
        }
        if (checkErr) {
          if (/Could not find the function|check_bidder_exists/i.test(checkErr.message || '')) {
            throw new Error(
              'De aanmeldcontrole op basis van 4-cijferige code moet nog in Supabase bijgewerkt worden (supabase/schema.sql).'
            );
          }
          throw new Error(checkErr.message || 'Controleren van gegevens mislukt.');
        }
      }

      if (!backendAvailableRef.current) {
        const lowerName = normalizedName.toLowerCase();
        const profiles = loadLocalBillingProfiles();
        const pinMap = loadLocalPinMap();
        const profileMatch = profiles.find(
          (p) => p.bidderNumber.toLowerCase() === lowerName || p.name.toLowerCase() === lowerName
        );
        if (!profileMatch) {
          throw new Error(`NOT_FOUND:${normalizedName}`);
        }
        const authRec = pinMap[profileMatch.bidderNumber.toLowerCase()];
        if (!authRec?.pinHash || !authRec.pinSalt) {
          throw new Error(`NO_PIN_SET:${profileMatch.name || profileMatch.bidderNumber}`);
        }
        const candidateHash = await hashLocalPin(authRec.pinSalt, cleanPin);
        if (candidateHash !== authRec.pinHash) {
          throw new Error(`INVALID_PIN:${normalizedName}`);
        }
        const summary: BidderSummary = {
          bidderNumber: profileMatch.name || profileMatch.bidderNumber,
          city: profileMatch.city || 'Leuven',
          registeredAt: profileMatch.registeredAt || new Date().toISOString(),
          sessionToken: authRec.sessionToken,
        };
        setCurrentBidderName(summary.bidderNumber, authRec.sessionToken);
        return summary;
      }

      const res = await fetch('/api/bidders/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: normalizedName, pin: cleanPin }),
      });
      const data = (await res.json()) as {
        exists?: boolean;
        reason?: string;
        bidderNumber?: string;
        name?: string;
        city?: string;
        registeredAt?: string;
        sessionToken?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Controleren van gegevens mislukt.');
      }
      if (!data.exists || !data.bidderNumber) {
        if (data.reason === 'NO_PIN_SET') {
          throw new Error(`NO_PIN_SET:${data.bidderNumber || normalizedName}`);
        }
        if (data.reason === 'INVALID_PIN') {
          throw new Error(`INVALID_PIN:${normalizedName}`);
        }
        throw new Error(`NOT_FOUND:${normalizedName}`);
      }
      const summary: BidderSummary = {
        bidderNumber: data.name?.trim() || data.bidderNumber,
        city: data.city || 'Leuven',
        registeredAt: data.registeredAt || new Date().toISOString(),
        sessionToken: data.sessionToken,
      };
      setCurrentBidderName(summary.bidderNumber, data.sessionToken || null);
      return summary;
    },
    [refreshMyBidsFor, setCurrentBidderName]
  );

  const placeBid = useCallback(
    async (input: {
      artworkId: string;
      amount: number;
      bidderNumber?: string;
      source?: 'qr' | 'floor' | 'visitor' | 'desk';
    }) => {
      const source: 'qr' | 'floor' | 'visitor' | 'desk' = input.source ?? 'visitor';
      const isDeskSource = source === 'floor' || source === 'desk';

      const rawTarget = input.bidderNumber ?? storedBidderName ?? '';
      const targetName = normalizePersonName(rawTarget);
      if (!targetName) {
        throw new Error('Vul jouw volledige naam in om een bod uit te brengen (bv. Jan Peeters).');
      }

      if (isSupabaseConfigured && supabase) {
        if (isDeskSource && !authTokenRef.current) {
          throw new Error('Enkel een aangemelde beheerder kan via de Bieddesk bieden.');
        }

        let rpcData: unknown = null;
        let rpcError: { message?: string } | null = null;

        const silentRes = await supabase.rpc('place_silent_bid', {
          p_artwork_id: input.artworkId,
          p_bidder_number: targetName,
          p_amount: input.amount,
          p_source: source,
        });
        rpcData = silentRes.data;
        rpcError = silentRes.error;

        if (
          rpcError &&
          isDeskSource &&
          /Could not find the function|place_silent_bid/i.test(rpcError.message || '')
        ) {
          const legacyRes = await supabase.rpc('place_floor_bid', {
            p_artwork_id: input.artworkId,
            p_bidder_number: targetName,
            p_amount: input.amount,
          });
          rpcData = legacyRes.data;
          rpcError = legacyRes.error;
        }

        if (rpcError || !rpcData) {
          const errMsg = rpcError?.message || 'Bod werd geweigerd.';
          const isSchemaMismatch =
            /Could not find the function|place_silent_bid|place_floor_bid|bids_source_check|biednummer/i.test(
              errMsg
            );

          // Directe geauthenticeerde RLS-fallback voor de beheerder (Bieddesk & eigen testbod)
          if (authTokenRef.current && isSchemaMismatch) {
            const { data: stateRow } = await supabase
              .from('auction_state')
              .select('auction_closed')
              .eq('id', 'main')
              .maybeSingle();
            if (stateRow?.auction_closed) {
              throw new Error('De veiling is afgesloten.');
            }

            const { data: lotRow, error: lotFetchErr } = await supabase
              .from('artworks')
              .select('*')
              .eq('id', input.artworkId)
              .single();
            if (lotFetchErr || !lotRow) {
              throw new Error(lotFetchErr?.message || 'Kunstwerk niet gevonden.');
            }
            const lot = mapArtworkRow(lotRow as ArtworkRow);
            if (lot.status !== 'live') {
              throw new Error('Biedingen zijn gesloten voor dit kunstwerk.');
            }
            if (!Number.isInteger(input.amount) || input.amount <= lot.currentBid || input.amount > 1_000_000) {
              throw new Error(
                `Het bod moet strikt hoger zijn dan het huidige bod (€ ${lot.currentBid.toLocaleString('nl-BE')}).`
              );
            }
            if (lot.bidCount === 0 && input.amount < lot.startingBid) {
              throw new Error(
                `Het openingsbod bedraagt minstens € ${lot.startingBid.toLocaleString('nl-BE')}.`
              );
            }

            const nowIso = new Date().toISOString();
            const { data: existingBidders } = await supabase
              .from('bidders')
              .select('bidder_number, name');
            const existingBidder = (existingBidders ?? []).find(
              (b: any) =>
                String(b.bidder_number || '').toLowerCase() === targetName.toLowerCase() ||
                String(b.name || '').toLowerCase() === targetName.toLowerCase()
            );
            const matchedKey = (existingBidder?.bidder_number as string) || targetName;

            if (!existingBidder) {
              const { error: insBidderErr } = await supabase.from('bidders').insert({
                bidder_number: matchedKey,
                name: targetName,
                city: 'Leuven',
                postal_code: '3000',
                country: 'België',
                registered_at: nowIso,
              });
              if (insBidderErr) {
                throw new Error(insBidderErr.message || 'Bieder opslaan mislukt.');
              }
            }

            const bidId = `bid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            const baseBidPayload = {
              id: bidId,
              artwork_id: lot.id,
              lot_number: lot.lotNumber,
              artwork_title: lot.title || lot.artist,
              bidder_number: matchedKey,
              amount: input.amount,
              created_at: nowIso,
            };

            let bidInsertRes = await supabase
              .from('bids')
              .insert({ ...baseBidPayload, source })
              .select('*')
              .single();

            if (bidInsertRes.error && /bids_source_check/i.test(bidInsertRes.error.message || '')) {
              bidInsertRes = await supabase
                .from('bids')
                .insert({ ...baseBidPayload, source: 'floor' })
                .select('*')
                .single();
            }

            if (bidInsertRes.error || !bidInsertRes.data) {
              throw new Error(bidInsertRes.error?.message || 'Bod opslaan mislukt.');
            }

            const { data: updLotData, error: updLotErr } = await supabase
              .from('artworks')
              .update({
                current_bid: input.amount,
                highest_bidder_number: matchedKey,
                bid_count: lot.bidCount + 1,
                updated_at: nowIso,
              })
              .eq('id', lot.id)
              .select('*')
              .single();
            if (updLotErr || !updLotData) {
              throw new Error(updLotErr?.message || 'Kunstwerk bijwerken mislukt.');
            }

            const bid = mapBidRow(bidInsertRes.data as BidRow);
            const artwork = mapArtworkRow(updLotData as ArtworkRow);
            setSnapshot((prev) => ({
              ...prev,
              artworks: prev.artworks.map((a) => (a.id === artwork.id ? artwork : a)),
              bids: [bid, ...prev.bids.filter((b) => b.id !== bid.id)].slice(0, 500),
            }));
            void fetchBillingData();
            return { bid, artwork };
          }

          if (isSchemaMismatch) {
            throw new Error(
              'De online biedfunctie op naam moet nog eenmalig geactiveerd worden in Supabase (voer supabase/schema.sql uit in de SQL Editor). Laat intussen jouw bod registreren aan de Bieddesk.'
            );
          }
          throw new Error(errMsg);
        }

        const result = rpcData as { bid: BidRow; artwork: ArtworkRow };
        const bid = mapBidRow(result.bid);
        const mappedArtwork = mapArtworkRow(result.artwork);
        const artwork = authTokenRef.current
          ? mappedArtwork
          : { ...mappedArtwork, highestBidderNumber: null };

        if (
          storedBidderNameRef.current &&
          bid.bidderNumber.toLowerCase() === storedBidderNameRef.current.toLowerCase()
        ) {
          saveCachedMyBids([bid, ...loadCachedMyBids(storedBidderNameRef.current)]);
        }

        setSnapshot((prev) => {
          const withoutDup = prev.bids.filter((b) => b.id !== bid.id);
          return {
            ...prev,
            artworks: prev.artworks.map((a) => (a.id === artwork.id ? artwork : a)),
            bids: [bid, ...withoutDup].slice(0, 500),
          };
        });
        if (authTokenRef.current) {
          void fetchBillingData();
        }
        return { bid, artwork };
      }

      if (!backendAvailableRef.current) {
        if (isDeskSource && !authTokenRef.current) {
          throw new Error('Enkel een aangemelde beheerder kan via de Bieddesk bieden.');
        }
        if (snapshot.auctionState?.auctionClosed) {
          throw new Error('De veiling is afgesloten.');
        }
        const idx = snapshot.artworks.findIndex((a) => a.id === input.artworkId);
        if (idx === -1) throw new Error('Kunstwerk niet gevonden.');
        const artwork = snapshot.artworks[idx];
        if (artwork.status !== 'live') {
          throw new Error('Biedingen zijn gesloten voor dit kunstwerk.');
        }
        if (!Number.isInteger(input.amount) || input.amount <= artwork.currentBid || input.amount > 1_000_000) {
          throw new Error(
            `Het bod moet strikt hoger zijn dan € ${artwork.currentBid.toLocaleString('nl-BE')}.`
          );
        }
        if (artwork.bidCount === 0 && input.amount < artwork.startingBid) {
          throw new Error(
            `Het openingsbod bedraagt minstens € ${artwork.startingBid.toLocaleString('nl-BE')}.`
          );
        }

        const currentProfiles = loadLocalBillingProfiles();
        const existingProfile = currentProfiles.find(
          (b) =>
            b.bidderNumber.toLowerCase() === targetName.toLowerCase() ||
            b.name.toLowerCase() === targetName.toLowerCase()
        );
        const canonicalName = existingProfile?.bidderNumber || targetName;

        const nowIso = new Date().toISOString();
        const bid: Bid = {
          id: `bid-${Date.now()}`,
          artworkId: artwork.id,
          lotNumber: artwork.lotNumber,
          artworkTitle: artwork.title || artwork.artist,
          bidderNumber: canonicalName,
          amount: input.amount,
          source,
          createdAt: nowIso,
        };
        const updatedArtwork: Artwork = {
          ...artwork,
          currentBid: input.amount,
          highestBidderNumber: canonicalName,
          bidCount: artwork.bidCount + 1,
          updatedAt: nowIso,
        };
        const nextArtworks = [...snapshot.artworks];
        nextArtworks[idx] = updatedArtwork;

        let nextBidders = snapshot.bidders;
        if (!existingProfile) {
          currentProfiles.push({
            bidderNumber: canonicalName,
            name: canonicalName,
            companyName: '',
            vatNumber: '',
            email: '',
            street: '',
            postalCode: '3000',
            city: 'Leuven',
            country: 'België',
            registeredAt: nowIso,
          });
        }
        if (!nextBidders.some((b) => b.bidderNumber.toLowerCase() === canonicalName.toLowerCase())) {
          nextBidders = [
            ...nextBidders,
            { bidderNumber: canonicalName, city: 'Leuven', registeredAt: nowIso },
          ];
        }

        const nextSnap: AuctionSnapshot = {
          ...snapshot,
          artworks: nextArtworks,
          bids: [bid, ...snapshot.bids],
          bidders: nextBidders,
        };
        setSnapshot(nextSnap);
        if (authTokenRef.current) setBillingProfiles(currentProfiles);
        persistLocalFallback(nextSnap, currentProfiles);
        return { bid, artwork: updatedArtwork };
      }

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (isDeskSource && authTokenRef.current) {
        headers.Authorization = `Bearer ${authTokenRef.current}`;
      }

      const res = await fetch('/api/bids', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          artworkId: input.artworkId,
          amount: input.amount,
          bidderNumber: targetName,
          source,
          onSiteVerified: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Bod werd geweigerd.');
      }
      const typed = data as { bid: Bid; artwork: Artwork };
      if (
        storedBidderNameRef.current &&
        typed.bid?.bidderNumber?.toLowerCase() === storedBidderNameRef.current.toLowerCase()
      ) {
        saveCachedMyBids([typed.bid, ...loadCachedMyBids(storedBidderNameRef.current)]);
      }
      setSnapshot((prev) => ({
        ...prev,
        artworks: prev.artworks.map((a) =>
          a.id === typed.artwork.id
            ? authTokenRef.current
              ? typed.artwork
              : { ...typed.artwork, highestBidderNumber: null }
            : a
        ),
        bids: [typed.bid, ...prev.bids.filter((b) => b.id !== typed.bid.id)].slice(0, 500),
      }));
      return typed;
    },
    [fetchBillingData, persistLocalFallback, snapshot, storedBidderName]
  );

  const undoLastBid = useCallback(
    async (artworkId: string): Promise<Artwork> => {
      if (isSupabaseConfigured && supabase) {
        const { data, error: undoErr } = await supabase.rpc('cancel_last_bid', {
          p_artwork_id: artworkId,
        });
        if (!undoErr && data) {
          const parsed = data as { deletedBidId: string; artwork: ArtworkRow };
          const updatedArtwork = mapArtworkRow(parsed.artwork);
          setSnapshot((prev) => ({
            ...prev,
            artworks: prev.artworks.map((a) => (a.id === updatedArtwork.id ? updatedArtwork : a)),
            bids: prev.bids.filter((b) => b.id !== parsed.deletedBidId),
          }));
          return updatedArtwork;
        }

        if (
          authTokenRef.current &&
          /Could not find the function|cancel_last_bid/i.test(undoErr?.message || '')
        ) {
          const { data: bidRows, error: listErr } = await supabase
            .from('bids')
            .select('*')
            .eq('artwork_id', artworkId)
            .order('amount', { ascending: false })
            .order('created_at', { ascending: false });
          if (listErr) {
            throw new Error(listErr.message || 'Biedingen ophalen mislukt.');
          }
          const sorted = (bidRows ?? []) as BidRow[];
          if (sorted.length === 0) {
            throw new Error('Er zijn geen biedingen om ongedaan te maken.');
          }
          const latest = sorted[0];
          const prevTop = sorted[1] ?? null;

          const { error: delErr } = await supabase.from('bids').delete().eq('id', latest.id);
          if (delErr) {
            throw new Error(delErr.message || 'Bod verwijderen mislukt.');
          }

          const { data: updLot, error: updErr } = await supabase
            .from('artworks')
            .update({
              current_bid: prevTop ? Number(prevTop.amount) : 0,
              highest_bidder_number: prevTop ? prevTop.bidder_number : null,
              bid_count: Math.max(0, sorted.length - 1),
              updated_at: new Date().toISOString(),
            })
            .eq('id', artworkId)
            .select('*')
            .single();
          if (updErr || !updLot) {
            throw new Error(updErr?.message || 'Kunstwerk bijwerken mislukt.');
          }

          const updatedArtwork = mapArtworkRow(updLot as ArtworkRow);
          setSnapshot((prev) => ({
            ...prev,
            artworks: prev.artworks.map((a) => (a.id === updatedArtwork.id ? updatedArtwork : a)),
            bids: prev.bids.filter((b) => b.id !== latest.id),
          }));
          return updatedArtwork;
        }

        throw new Error(undoErr?.message || 'Laatste bod ongedaan maken mislukt.');
      }

      if (!backendAvailableRef.current) {
        const idx = snapshot.artworks.findIndex((a) => a.id === artworkId);
        if (idx === -1) throw new Error('Kunstwerk niet gevonden.');
        const artworkBids = snapshot.bids
          .filter((b) => b.artworkId === artworkId)
          .sort((a, b) => b.amount - a.amount || b.createdAt.localeCompare(a.createdAt));
        if (artworkBids.length === 0) {
          throw new Error('Er zijn geen biedingen om ongedaan te maken.');
        }
        const [removed, ...remaining] = artworkBids;
        const prevTop = remaining[0] ?? null;
        const updatedArtwork: Artwork = {
          ...snapshot.artworks[idx],
          currentBid: prevTop ? prevTop.amount : 0,
          highestBidderNumber: prevTop ? prevTop.bidderNumber : null,
          bidCount: remaining.length,
          updatedAt: new Date().toISOString(),
        };
        const nextSnap: AuctionSnapshot = {
          ...snapshot,
          artworks: snapshot.artworks.map((a) => (a.id === artworkId ? updatedArtwork : a)),
          bids: snapshot.bids.filter((b) => b.id !== removed.id),
        };
        setSnapshot(nextSnap);
        persistLocalFallback(nextSnap);
        return updatedArtwork;
      }

      const res = await adminFetch(`/api/bids/${encodeURIComponent(artworkId)}/undo`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Laatste bod ongedaan maken mislukt.');
      return data.artwork as Artwork;
    },
    [adminFetch, persistLocalFallback, snapshot]
  );

  const awardAllLeadingLots = useCallback(async (): Promise<number> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error: awardErr } = await supabase.rpc('award_all_leading_lots');
      if (awardErr) {
        // Fallback als RPC nog niet in Supabase staat
        const leadingIds = snapshot.artworks
          .filter((a) => a.status === 'live' && a.currentBid > 0 && a.highestBidderNumber)
          .map((a) => a.id);
        if (leadingIds.length > 0) {
          const { error: updErr } = await supabase
            .from('artworks')
            .update({ status: 'sold', updated_at: new Date().toISOString() })
            .in('id', leadingIds);
          if (updErr) throw new Error(updErr.message);
        }
        await refreshState();
        return leadingIds.length;
      }
      await refreshState();
      return Number(data ?? 0);
    }

    if (!backendAvailableRef.current) {
      const nowIso = new Date().toISOString();
      let count = 0;
      const nextArtworks = snapshot.artworks.map((a) => {
        if (a.status === 'live' && a.currentBid > 0 && a.highestBidderNumber) {
          count += 1;
          return { ...a, status: 'sold' as const, updatedAt: nowIso };
        }
        return a;
      });
      const nextSnap: AuctionSnapshot = { ...snapshot, artworks: nextArtworks };
      setSnapshot(nextSnap);
      persistLocalFallback(nextSnap);
      return count;
    }

    const res = await adminFetch('/api/artworks/award-leading', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Toewijzen mislukt.');
    return Number(data.awardedCount ?? 0);
  }, [adminFetch, persistLocalFallback, refreshState, snapshot]);

  const createArtwork = useCallback(
    async (payload: Partial<Artwork>) => {
      if (isSupabaseConfigured && supabase) {
        const maxLot = snapshot.artworks.reduce((m, a) => (a.lotNumber > m ? a.lotNumber : m), 9);
        const nowIso = new Date().toISOString();
        const lotNumber = Number(payload.lotNumber) || maxLot + 1;
        const row = {
          id: `lot-${String(lotNumber).padStart(2, '0')}-${Date.now().toString(36)}`,
          lot_number: lotNumber,
          title: (payload.title ?? '').trim(),
          artist: (payload.artist || 'Kunstenaar').trim(),
          artist_location: payload.artistLocation || 'Leuven / België',
          year: payload.year || '2026',
          category: payload.category || 'Beeldende kunst',
          medium: payload.medium || 'Kunstwerk',
          dimensions: payload.dimensions || 'Zie catalogus',
          gallery_room: payload.galleryRoom || 'M Leuven',
          plinth_code: payload.plinthCode || '',
          provenance: payload.provenance || 'Leuven 2030 — Art for Climate.',
          climate_impact: payload.climateImpact || 'Ten voordele van het Leuvens Klimaatfonds.',
          description: payload.description || '',
          image_url: payload.imageUrl || '/art-for-climate-banner.png',
          credit: payload.credit ?? '',
          estimate_low: Number(payload.estimateLow) || Number(payload.startingBid) || 500,
          estimate_high: Number(payload.estimateHigh) || 900,
          starting_bid: Number(payload.startingBid) || 500,
          current_bid: 0,
          highest_bidder_number: null,
          bid_count: 0,
          status: payload.status || 'live',
          created_at: nowIso,
          updated_at: nowIso,
        };
        const { data, error: insertErr } = await supabase
          .from('artworks')
          .insert(row)
          .select('*')
          .single();
        if (insertErr || !data) {
          throw new Error(insertErr?.message || 'Kunstwerk toevoegen mislukt.');
        }
        const artwork = mapArtworkRow(data as ArtworkRow);
        setSnapshot((prev) => {
          const withoutDup = prev.artworks.filter((a) => a.id !== artwork.id);
          return {
            ...prev,
            artworks: [...withoutDup, artwork].sort((a, b) => a.lotNumber - b.lotNumber),
          };
        });
        return artwork;
      }

      if (!backendAvailableRef.current) {
        const maxLot = snapshot.artworks.reduce((m, a) => (a.lotNumber > m ? a.lotNumber : m), 9);
        const nowIso = new Date().toISOString();
        const lotNumber = Number(payload.lotNumber) || maxLot + 1;
        const artwork: Artwork = {
          id: `lot-${String(lotNumber).padStart(2, '0')}-${Date.now().toString(36)}`,
          lotNumber,
          title: (payload.title ?? '').trim(),
          artist: payload.artist || 'Kunstenaar',
          artistLocation: payload.artistLocation || 'Leuven / België',
          year: payload.year || '2026',
          category: payload.category || 'Beeldende kunst',
          medium: payload.medium || 'Kunstwerk',
          dimensions: payload.dimensions || 'Zie catalogus',
          galleryRoom: payload.galleryRoom || 'M Leuven',
          plinthCode: payload.plinthCode || '',
          provenance: payload.provenance || 'Leuven 2030 — Art for Climate.',
          climateImpact: payload.climateImpact || 'Ten voordele van het Leuvens Klimaatfonds.',
          description: payload.description || '',
          imageUrl: payload.imageUrl || '/art-for-climate-banner.png',
          estimateLow: Number(payload.estimateLow) || Number(payload.startingBid) || 500,
          estimateHigh: Number(payload.estimateHigh) || 900,
          startingBid: Number(payload.startingBid) || 500,
          currentBid: 0,
          highestBidderNumber: null,
          bidCount: 0,
          status: payload.status || 'live',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        const nextSnap: AuctionSnapshot = {
          ...snapshot,
          artworks: [...snapshot.artworks, artwork].sort((a, b) => a.lotNumber - b.lotNumber),
        };
        setSnapshot(nextSnap);
        persistLocalFallback(nextSnap);
        return artwork;
      }

      const res = await adminFetch('/api/artworks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Kunstwerk toevoegen mislukt.');
      return data.artwork as Artwork;
    },
    [adminFetch, persistLocalFallback, snapshot]
  );

  const updateArtwork = useCallback(
    async (id: string, payload: Partial<Artwork>) => {
      if (isSupabaseConfigured && supabase) {
        const updateRow: Record<string, unknown> = {
          updated_at: new Date().toISOString(),
        };
        if (payload.lotNumber !== undefined) updateRow.lot_number = Number(payload.lotNumber);
        if (payload.title !== undefined) updateRow.title = payload.title;
        if (payload.artist !== undefined) updateRow.artist = payload.artist;
        if (payload.artistLocation !== undefined) updateRow.artist_location = payload.artistLocation;
        if (payload.year !== undefined) updateRow.year = payload.year;
        if (payload.category !== undefined) updateRow.category = payload.category;
        if (payload.medium !== undefined) updateRow.medium = payload.medium;
        if (payload.dimensions !== undefined) updateRow.dimensions = payload.dimensions;
        if (payload.galleryRoom !== undefined) updateRow.gallery_room = payload.galleryRoom;
        if (payload.plinthCode !== undefined) updateRow.plinth_code = payload.plinthCode;
        if (payload.provenance !== undefined) updateRow.provenance = payload.provenance;
        if (payload.climateImpact !== undefined) updateRow.climate_impact = payload.climateImpact;
        if (payload.description !== undefined) updateRow.description = payload.description;
        if (payload.imageUrl !== undefined) updateRow.image_url = payload.imageUrl;
        if (payload.credit !== undefined) updateRow.credit = payload.credit;
        if (payload.estimateLow !== undefined) updateRow.estimate_low = Number(payload.estimateLow);
        if (payload.estimateHigh !== undefined) updateRow.estimate_high = Number(payload.estimateHigh);
        if (payload.startingBid !== undefined) updateRow.starting_bid = Number(payload.startingBid);
        if (payload.currentBid !== undefined) updateRow.current_bid = Number(payload.currentBid);
        if (payload.highestBidderNumber !== undefined) {
          updateRow.highest_bidder_number = payload.highestBidderNumber;
        }
        if (payload.bidCount !== undefined) updateRow.bid_count = Number(payload.bidCount);
        if (payload.status !== undefined) updateRow.status = payload.status;

        const { data, error: updateErr } = await supabase
          .from('artworks')
          .update(updateRow)
          .eq('id', id)
          .select('*')
          .single();
        if (updateErr || !data) {
          throw new Error(updateErr?.message || 'Kunstwerk bijwerken mislukt.');
        }
        const updated = mapArtworkRow(data as ArtworkRow);
        setSnapshot((prev) => ({
          ...prev,
          artworks: prev.artworks
            .map((a) => (a.id === id ? updated : a))
            .sort((a, b) => a.lotNumber - b.lotNumber),
        }));
        return updated;
      }

      if (!backendAvailableRef.current) {
        const nextArtworks = snapshot.artworks.map((a) =>
          a.id === id ? { ...a, ...payload, updatedAt: new Date().toISOString() } : a
        );
        const updated = nextArtworks.find((a) => a.id === id);
        if (!updated) throw new Error('Kunstwerk niet gevonden.');
        const nextSnap: AuctionSnapshot = { ...snapshot, artworks: nextArtworks };
        setSnapshot(nextSnap);
        persistLocalFallback(nextSnap);
        return updated;
      }

      const res = await adminFetch(`/api/artworks/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Kunstwerk bijwerken mislukt.');
      return data.artwork as Artwork;
    },
    [adminFetch, persistLocalFallback, snapshot]
  );

  const deleteArtwork = useCallback(
    async (id: string) => {
      if (isSupabaseConfigured && supabase) {
        const { error: deleteErr } = await supabase.from('artworks').delete().eq('id', id);
        if (deleteErr) {
          throw new Error(deleteErr.message || 'Kunstwerk verwijderen mislukt.');
        }
        setSnapshot((prev) => ({
          ...prev,
          artworks: prev.artworks.filter((a) => a.id !== id),
          bids: prev.bids.filter((b) => b.artworkId !== id),
        }));
        return;
      }

      if (!backendAvailableRef.current) {
        const nextSnap: AuctionSnapshot = {
          ...snapshot,
          artworks: snapshot.artworks.filter((a) => a.id !== id),
          bids: snapshot.bids.filter((b) => b.artworkId !== id),
        };
        setSnapshot(nextSnap);
        persistLocalFallback(nextSnap);
        return;
      }

      const res = await adminFetch(`/api/artworks/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Kunstwerk verwijderen mislukt.');
    },
    [adminFetch, persistLocalFallback, snapshot]
  );

  const updateAuctionState = useCallback(
    async (payload: AuctionUpdatePayload) => {
      if (isSupabaseConfigured && supabase) {
        const nowMs = Date.now();
        const cur = snapshot.auctionState;
        const durationSeconds =
          typeof payload.durationSeconds === 'number' && payload.durationSeconds > 0
            ? Math.round(payload.durationSeconds)
            : typeof payload.lotDurationSeconds === 'number' && payload.lotDurationSeconds > 0
              ? Math.round(payload.lotDurationSeconds)
              : cur.lotDurationSeconds;

        let lotTimerEndsAt =
          payload.lotTimerEndsAt !== undefined ? payload.lotTimerEndsAt : cur.lotTimerEndsAt;
        let lotTimerRemainingSeconds =
          payload.lotTimerRemainingSeconds !== undefined
            ? payload.lotTimerRemainingSeconds
            : cur.lotTimerRemainingSeconds;

        if (payload.timerAction === 'start') {
          const rem = cur.lotTimerRemainingSeconds || durationSeconds;
          lotTimerEndsAt = new Date(nowMs + rem * 1000).toISOString();
          lotTimerRemainingSeconds = rem;
        } else if (payload.timerAction === 'pause') {
          const rem = cur.lotTimerEndsAt
            ? Math.max(0, Math.ceil((new Date(cur.lotTimerEndsAt).getTime() - nowMs) / 1000))
            : cur.lotTimerRemainingSeconds;
          lotTimerRemainingSeconds = rem;
          lotTimerEndsAt = null;
        } else if (payload.timerAction === 'reset') {
          lotTimerEndsAt = null;
          lotTimerRemainingSeconds = durationSeconds;
        } else if (payload.timerAction === 'add_60') {
          const baseRem = cur.lotTimerEndsAt
            ? Math.max(0, Math.ceil((new Date(cur.lotTimerEndsAt).getTime() - nowMs) / 1000))
            : cur.lotTimerRemainingSeconds;
          const rem = baseRem + 60;
          lotTimerRemainingSeconds = rem;
          if (cur.lotTimerEndsAt) {
            lotTimerEndsAt = new Date(nowMs + rem * 1000).toISOString();
          }
        }

        const updateRow: Record<string, unknown> = {
          lot_duration_seconds: durationSeconds,
          lot_timer_ends_at: lotTimerEndsAt,
          lot_timer_remaining_seconds: lotTimerRemainingSeconds,
          updated_at: new Date(nowMs).toISOString(),
        };
        if (payload.title !== undefined) updateRow.title = payload.title;
        if (payload.slogan !== undefined) updateRow.slogan = payload.slogan;
        if (payload.organization !== undefined) updateRow.organization = payload.organization;
        if (payload.location !== undefined) updateRow.location = payload.location;
        if (payload.eventDateLabel !== undefined) updateRow.event_date_label = payload.eventDateLabel;
        if (payload.onSiteOnly !== undefined) updateRow.on_site_only = payload.onSiteOnly;
        if (payload.activeLotId !== undefined) updateRow.active_lot_id = payload.activeLotId;
        if (payload.hammerStage !== undefined) updateRow.hammer_stage = payload.hammerStage;
        if (payload.isLiveSessionActive !== undefined) {
          updateRow.is_live_session_active = payload.isLiveSessionActive;
        }
        if (payload.auctionClosed !== undefined) updateRow.auction_closed = payload.auctionClosed;
        if (payload.announcement !== undefined) updateRow.announcement = payload.announcement;
        if (payload.catalogPdfName !== undefined) updateRow.catalog_pdf_name = payload.catalogPdfName;
        if (payload.floorplanImageUrl !== undefined) {
          updateRow.floorplan_image_url = payload.floorplanImageUrl;
        }
        if (payload.publicBaseUrl !== undefined) updateRow.public_base_url = payload.publicBaseUrl;

        const { data, error: stateErr } = await supabase
          .from('auction_state')
          .update(updateRow)
          .eq('id', 'main')
          .select('*')
          .single();

        if (stateErr || !data) {
          throw new Error(stateErr?.message || 'Veilingstatus bijwerken mislukt.');
        }
        const nextState = mapAuctionStateRow(data as AuctionStateRow);
        setSnapshot((prev) => ({ ...prev, auctionState: nextState }));
        return nextState;
      }

      if (!backendAvailableRef.current) {
        const nowMs = Date.now();
        const cur = snapshot.auctionState;
        const nextState: AuctionState = { ...cur, ...payload, updatedAt: new Date(nowMs).toISOString() };
        if (payload.timerAction === 'start') {
          const rem = cur.lotTimerRemainingSeconds || cur.lotDurationSeconds;
          nextState.lotTimerEndsAt = new Date(nowMs + rem * 1000).toISOString();
        } else if (payload.timerAction === 'pause') {
          const rem = cur.lotTimerEndsAt
            ? Math.max(0, Math.ceil((new Date(cur.lotTimerEndsAt).getTime() - nowMs) / 1000))
            : cur.lotTimerRemainingSeconds;
          nextState.lotTimerRemainingSeconds = rem;
          nextState.lotTimerEndsAt = null;
        } else if (payload.timerAction === 'reset') {
          nextState.lotTimerEndsAt = null;
          nextState.lotTimerRemainingSeconds = cur.lotDurationSeconds;
        } else if (payload.timerAction === 'add_60') {
          const baseRem = cur.lotTimerEndsAt
            ? Math.max(0, Math.ceil((new Date(cur.lotTimerEndsAt).getTime() - nowMs) / 1000))
            : cur.lotTimerRemainingSeconds;
          const rem = baseRem + 60;
          nextState.lotTimerRemainingSeconds = rem;
          if (cur.lotTimerEndsAt) {
            nextState.lotTimerEndsAt = new Date(nowMs + rem * 1000).toISOString();
          }
        }
        const nextSnap: AuctionSnapshot = { ...snapshot, auctionState: nextState };
        setSnapshot(nextSnap);
        persistLocalFallback(nextSnap);
        return nextState;
      }

      const res = await adminFetch('/api/auction', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Veilingstatus bijwerken mislukt.');
      return data.auctionState as AuctionState;
    },
    [adminFetch, persistLocalFallback, snapshot]
  );

  const importCatalogPdf = useCallback(
    async (input: { fileName: string; base64: string; replaceExisting?: boolean }) => {
      if (isSupabaseConfigured && supabase) {
        throw new Error(
          'De 45 officiële cataloguswerken zijn reeds opgeslagen in Supabase. Gebruik "Kunstwerk toevoegen" om extra werken te beheren.'
        );
      }
      if (!backendAvailableRef.current) {
        throw new Error('PDF-verwerking vereist de Node-server; de 45 officiële werken zijn reeds actief.');
      }
      const res = await adminFetch('/api/import/catalog-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'PDF-import mislukt.');
      await refreshState();
      return data as {
        importedCount: number;
        totalPages: number;
        message: string;
        rawPreview?: string;
      };
    },
    [adminFetch, refreshState]
  );

  const uploadArtworkImage = useCallback(
    async (input: { fileName: string; dataUrl: string }) => {
      if (isSupabaseConfigured || !backendAvailableRef.current) {
        return input.dataUrl;
      }
      const res = await adminFetch('/api/import/artwork-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Afbeelding opladen mislukt.');
      return data.imageUrl as string;
    },
    [adminFetch]
  );

  const updateBillingProfile = useCallback(
    async (bidderNumber: string, payload: Partial<BidderBillingProfile>) => {
      if (isSupabaseConfigured && supabase) {
        const normalizedKey = normalizePersonName(bidderNumber);
        if (!normalizedKey) {
          throw new Error('Ongeldige naam.');
        }
        const normalizedVat = payload.vatNumber
          ? normalizeVatNumber(payload.vatNumber)
          : undefined;
        if (payload.vatNumber && !normalizedVat) {
          throw new Error('Ongeldig btw-nummer (bv. BE 0544.963.123).');
        }
        const existing = billingProfiles.find(
          (b) => b.bidderNumber.toLowerCase() === normalizedKey.toLowerCase()
        );
        const keyToSave = existing?.bidderNumber ?? normalizedKey;
        const row = {
          bidder_number: keyToSave,
          name: (payload.name ?? existing?.name ?? keyToSave).trim(),
          company_name: (payload.companyName ?? existing?.companyName ?? '').trim(),
          vat_number: normalizedVat ?? existing?.vatNumber ?? '',
          email: (payload.email ?? existing?.email ?? '').trim(),
          phone: (payload.phone ?? existing?.phone ?? '').trim(),
          street: (payload.street ?? existing?.street ?? '').trim(),
          postal_code: (payload.postalCode ?? existing?.postalCode ?? '').trim(),
          city: (payload.city ?? existing?.city ?? '').trim(),
          country: (payload.country ?? existing?.country ?? 'België').trim(),
          registered_at: existing?.registeredAt ?? new Date().toISOString(),
        };
        const { data, error: upsertErr } = await supabase
          .from('bidders')
          .upsert(row, { onConflict: 'bidder_number' })
          .select('*')
          .single();
        if (upsertErr || !data) {
          throw new Error(upsertErr?.message || 'Facturatiegegevens bijwerken mislukt.');
        }
        const updated = mapBidderRow(data as any);
        setBillingProfiles((prev) =>
          prev.some((b) => b.bidderNumber === updated.bidderNumber)
            ? prev.map((b) => (b.bidderNumber === updated.bidderNumber ? updated : b))
            : [...prev, updated]
        );
        return updated;
      }

      if (!backendAvailableRef.current) {
        const list = loadLocalBillingProfiles();
        const idx = list.findIndex((b) => b.bidderNumber === bidderNumber);
        const normalizedVat = payload.vatNumber
          ? normalizeVatNumber(payload.vatNumber)
          : undefined;
        if (payload.vatNumber && !normalizedVat) {
          throw new Error('Ongeldig btw-nummer (bv. BE 0544.963.123).');
        }
        const updated: BidderBillingProfile = {
          ...(idx >= 0
            ? list[idx]
            : {
                bidderNumber,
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
              }),
          ...payload,
          ...(normalizedVat ? { vatNumber: normalizedVat } : {}),
        };
        if (idx >= 0) list[idx] = updated;
        else list.push(updated);
        setBillingProfiles(list);
        persistLocalFallback(snapshot, list);
        return updated;
      }

      const res = await adminFetch(
        `/api/admin/bidders/${encodeURIComponent(bidderNumber)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Facturatiegegevens bijwerken mislukt.');
      await fetchBillingData();
      return data.bidder as BidderBillingProfile;
    },
    [adminFetch, billingProfiles, fetchBillingData, persistLocalFallback, snapshot]
  );

  const updateOrganizerSettings = useCallback(
    async (payload: Partial<InvoiceOrganizerSettings>) => {
      if (isSupabaseConfigured && supabase) {
        const next = { ...organizerSettings, ...payload };
        const row = {
          id: 'main',
          legal_name: next.legalName,
          address_line: next.addressLine,
          postal_city: next.postalCity,
          country: next.country,
          vat_number: next.vatNumber,
          court_district: next.courtDistrict,
          iban: next.iban,
          bic: next.bic,
          email: next.email,
          vat_mode: next.vatMode,
          updated_at: new Date().toISOString(),
        };
        const { data, error: settingsErr } = await supabase
          .from('organizer_settings')
          .upsert(row, { onConflict: 'id' })
          .select('*')
          .single();
        if (settingsErr || !data) {
          throw new Error(settingsErr?.message || 'Factuurinstellingen bijwerken mislukt.');
        }
        const mapped = mapOrganizerSettingsRow(data as any);
        setOrganizerSettings(mapped);
        return mapped;
      }

      if (!backendAvailableRef.current) {
        const next = { ...organizerSettings, ...payload };
        setOrganizerSettings(next);
        persistLocalFallback(snapshot, undefined, next);
        return next;
      }
      const res = await adminFetch('/api/admin/invoice-settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Factuurinstellingen bijwerken mislukt.');
      setOrganizerSettings(data.organizerSettings as InvoiceOrganizerSettings);
      return data.organizerSettings as InvoiceOrganizerSettings;
    },
    [adminFetch, organizerSettings, persistLocalFallback, snapshot]
  );

  const resetAuction = useCallback(async (code: string) => {
    const cleanCode = code.trim();
    if (cleanCode !== '3000') {
      throw new Error('Ongeldige code. Vul 3000 in om de catalogus te herstellen.');
    }

    if (isSupabaseConfigured && supabase) {
      const { error: resetErr } = await supabase.rpc('reset_auction_live');
      if (resetErr) {
        const nowIso = new Date().toISOString();
        const { error: delBidsErr } = await supabase.from('bids').delete().neq('id', '');
        if (delBidsErr) {
          throw new Error(delBidsErr.message || 'Biedingen wissen mislukt.');
        }

        const { error: delBiddersErr } = await supabase
          .from('bidders')
          .delete()
          .neq('bidder_number', '');
        if (delBiddersErr) {
          throw new Error(delBiddersErr.message || 'Bieders wissen mislukt.');
        }

        const { error: updArtErr } = await supabase
          .from('artworks')
          .update({
            current_bid: 0,
            highest_bidder_number: null,
            bid_count: 0,
            status: 'live',
            updated_at: nowIso,
          })
          .neq('id', '');
        if (updArtErr) {
          throw new Error(updArtErr.message || 'Kunstwerken herstellen mislukt.');
        }

        const { error: updStateErr } = await supabase
          .from('auction_state')
          .update({
            active_lot_id: snapshot.artworks[0]?.id ?? 'lot-10',
            hammer_stage: 'open',
            is_live_session_active: true,
            auction_closed: false,
            lot_timer_ends_at: null,
            lot_timer_remaining_seconds: snapshot.auctionState?.lotDurationSeconds ?? 180,
            updated_at: nowIso,
          })
          .eq('id', 'main');
        if (updStateErr) {
          throw new Error(updStateErr.message || 'Veilingstatus herstellen mislukt.');
        }
      }
      setBillingProfiles([]);
      await refreshState();
      return;
    }

    if (!backendAvailableRef.current) {
      const clean = buildInitialSeedSnapshot();
      setSnapshot(clean);
      setBillingProfiles([]);
      persistLocalFallback(clean, []);
      return;
    }
    const res = await adminFetch('/api/auction/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: cleanCode }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Veiling herstellen mislukt.');
    setSnapshot(data as AuctionSnapshot);
    setBillingProfiles([]);
  }, [
    adminFetch,
    persistLocalFallback,
    refreshState,
    snapshot.artworks,
    snapshot.auctionState?.lotDurationSeconds,
  ]);

  const isAdmin = Boolean(authToken && authStatus.authenticated);

  const myBids = useMemo(() => {
    if (!currentBidderName) return [];
    const lower = currentBidderName.toLowerCase();
    const cached = loadCachedMyBids(currentBidderName);
    const merged = mergeBidsList(snapshot.bids, cached);
    return merged.filter((b) => (b.bidderNumber || '').toLowerCase() === lower);
  }, [currentBidderName, snapshot.bids]);

  const publicBids = useMemo(() => {
    const lower = currentBidderName ? currentBidderName.toLowerCase() : null;
    const merged = mergeBidsList(myBids, snapshot.bids);
    return merged.map((b) => {
      if (isAdmin) return b;
      if (lower && (b.bidderNumber || '').toLowerCase() === lower) return b;
      return { ...b, bidderNumber: '' };
    });
  }, [currentBidderName, isAdmin, myBids, snapshot.bids]);

  const value: AuctionContextValue = {
    artworks: snapshot.artworks,
    bids: snapshot.bids,
    bidders: snapshot.bidders,
    auctionState: snapshot.auctionState ?? null,
    billingProfiles,
    organizerSettings,
    authStatus,
    isAdmin,
    currentBidderName,
    hasBidderSession,
    myBids,
    publicBids,
    onSiteVerified: onSiteVerifiedState,
    setOnSiteVerified,
    loading,
    connected: isSupabaseConfigured ? connected : connected || !backendAvailable,
    error,
    setCurrentBidderName,
    refreshAuthStatus,
    loginAdmin,
    logoutAdmin,
    registerBidder,
    loginExistingBidder,
    refreshMyBids,
    placeBid,
    undoLastBid,
    awardAllLeadingLots,
    createArtwork,
    updateArtwork,
    deleteArtwork,
    updateAuctionState,
    importCatalogPdf,
    uploadArtworkImage,
    fetchBillingData,
    updateBillingProfile,
    updateOrganizerSettings,
    resetAuction,
    refreshState,
    favoriteIds,
    isFavorite: useCallback(
      (artworkId: string) => favoriteIds.includes(artworkId),
      [favoriteIds]
    ),
    toggleFavorite: useCallback((artworkId: string) => {
      setFavoriteIds((prev) => {
        const next = prev.includes(artworkId)
          ? prev.filter((id) => id !== artworkId)
          : [...prev, artworkId];
        try {
          window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
          channelRef.current?.postMessage({ favoriteIds: next });
        } catch {
          // Negeer opslagfout
        }
        return next;
      });
    }, []),
    clearFavorites: useCallback(() => {
      setFavoriteIds([]);
      try {
        window.localStorage.removeItem(FAVORITES_STORAGE_KEY);
        channelRef.current?.postMessage({ favoriteIds: [] });
      } catch {
        // Negeer opslagfout
      }
    }, []),
  };

  return <AuctionContext.Provider value={value}>{children}</AuctionContext.Provider>;
}

export function useAuction(): AuctionContextValue {
  const ctx = useContext(AuctionContext);
  if (!ctx) {
    throw new Error('useAuction moet binnen AuctionProvider gebruikt worden.');
  }
  return ctx;
}
