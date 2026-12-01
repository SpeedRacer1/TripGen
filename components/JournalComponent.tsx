import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { motion, useReducedMotion } from 'motion/react';
import { Journal, JournalEntry, SavedTrip } from '../types';
import { deriveTripRoute, getCityPhotoFallback } from '../utils/iata';
import { EditorialModal } from './ds/EditorialModal';
import { EditorialToastStack, type ToastItem } from './ds/EditorialToastStack';
import {
  ArrowRightIcon,
  CameraIcon,
  CloseIcon,
  LockIcon,
  PinIcon,
  SparkIcon,
  TrashIcon,
} from './ds/EditorialIcons';
import { SPRING_SNAPPY, SPRING_TACTILE } from './ds/motion';

interface JournalComponentProps {
  journals: Journal[];
  savedTrips?: SavedTrip[];
  onCreateJournal: (
    title: string,
    meta?: { tripId?: string; destination?: string }
  ) => Promise<string | void> | string | void;
  onAddEntry: (
    journalId: string,
    entry: JournalEntry,
    imageFile?: File | null
  ) => Promise<void> | void;
  onDeleteJournal: (journalId: string) => void;
  currentUser: any;
  onLoginRequest: () => void;
  initialJournalId?: string | null;
}

interface SuggestedStop {
  label: string;
  lat: number;
  lng: number;
}

interface PlaceSearchResult {
  id: string;
  name: string;
  subtitle: string;
  lat: number;
  lng: number;
}

const MEMORY_VIBES = [
  'Favorite',
  'Food & Drink',
  'Hidden Gem',
  'Scenic',
  'Wander',
] as const;

const BARCODE_WIDTHS = [2, 1, 3, 1, 1, 2, 1, 3, 2, 1, 1, 2, 3, 1, 2, 1];

const MemoryBarcode: React.FC = () => (
  <div className="flex items-stretch gap-[2px] h-4 select-none" aria-hidden="true">
    {BARCODE_WIDTHS.map((w, idx) => (
      <span key={idx} className="bg-ink-900/70 rounded-[0.5px]" style={{ width: `${w}px` }} />
    ))}
  </div>
);

function formatMemoryDate(ts: number): string {
  return new Date(ts).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function formatChapterDate(ts: number): string {
  return new Date(ts).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
}

function getDateChapterKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function formatTimeOfDay(ts: number): string {
  const hour = new Date(ts).getHours();
  if (hour >= 5 && hour < 12) return 'MORNING';
  if (hour >= 12 && hour < 17) return 'AFTERNOON';
  if (hour >= 17 && hour < 21) return 'EVENING';
  return 'LATE NIGHT';
}

function formatShortCoords(lat: number, lng: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(3)}°${latDir} ${Math.abs(lng).toFixed(3)}°${lngDir}`;
}

async function searchPlacesOnMap(
  query: string,
  bias?: { lat: number; lng: number } | null
): Promise<PlaceSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  // Primary: Photon (Komoot) — fast OSM typeahead with native lat/lon bias
  try {
    const params = new URLSearchParams({ q: trimmed, limit: '5', lang: 'en' });
    if (bias && Number.isFinite(bias.lat) && Number.isFinite(bias.lng)) {
      params.set('lat', bias.lat.toFixed(4));
      params.set('lon', bias.lng.toFixed(4));
    }
    const res = await fetch(`https://photon.komoot.io/api/?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      const features = Array.isArray(data?.features) ? data.features : [];
      const mapped: PlaceSearchResult[] = features
        .map((f: any, idx: number) => {
          const coords = f?.geometry?.coordinates;
          const props = f?.properties || {};
          if (!Array.isArray(coords) || coords.length < 2) return null;
          const lng = Number(coords[0]);
          const lat = Number(coords[1]);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
          const name =
            props.name ||
            props.street ||
            props.city ||
            props.country ||
            trimmed;
          const subtitle = [props.district || props.street, props.city || props.state, props.country]
            .filter((part) => part && part !== name)
            .slice(0, 3)
            .join(', ');
          return {
            id: `photon-${props.osm_id || idx}-${lat.toFixed(4)}`,
            name,
            subtitle: subtitle || formatShortCoords(lat, lng),
            lat,
            lng,
          };
        })
        .filter(Boolean) as PlaceSearchResult[];
      const seen = new Set<string>();
      const deduped = mapped.filter((item) => {
        const key = `${item.name.toLowerCase()}|${item.subtitle.toLowerCase()}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      if (deduped.length > 0) return deduped;
    }
  } catch {
    // Fall through to Nominatim
  }

  // Fallback: OpenStreetMap Nominatim
  try {
    const params = new URLSearchParams({
      q: trimmed,
      format: 'json',
      limit: '5',
      addressdetails: '1',
    });
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const items = await res.json();
    if (!Array.isArray(items)) return [];
    return items
      .map((item: any, idx: number) => {
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const parts = String(item.display_name || '')
          .split(',')
          .map((s: string) => s.trim())
          .filter(Boolean);
        const name = item.name || parts[0] || trimmed;
        const subtitle = parts.slice(1, 4).join(', ') || formatShortCoords(lat, lng);
        return {
          id: `nom-${item.place_id || idx}`,
          name,
          subtitle,
          lat,
          lng,
        };
      })
      .filter(Boolean) as PlaceSearchResult[];
  } catch {
    return [];
  }
}

function getSuggestedStopsFromTrip(trip?: SavedTrip): SuggestedStop[] {
  if (!trip) return [];
  const primary = trip.response?.options?.[0];
  if (!primary?.schedule) return [];
  const seen = new Set<string>();
  const stops: SuggestedStop[] = [];
  for (const day of primary.schedule) {
    const all = [
      ...(day.morning || []),
      ...(day.afternoon || []),
      ...(day.evening || []),
    ];
    for (const act of all) {
      if (
        act.coordinates &&
        typeof act.coordinates.lat === 'number' &&
        typeof act.coordinates.lng === 'number' &&
        Number.isFinite(act.coordinates.lat) &&
        Number.isFinite(act.coordinates.lng)
      ) {
        const key = act.title.trim().toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          stops.push({
            label: act.title,
            lat: act.coordinates.lat,
            lng: act.coordinates.lng,
          });
        }
      }
    }
  }
  return stops.slice(0, 8);
}

export const JournalComponent: React.FC<JournalComponentProps> = ({
  journals = [],
  savedTrips = [],
  onCreateJournal,
  onAddEntry,
  onDeleteJournal,
  currentUser,
  onLoginRequest,
  initialJournalId = null,
}) => {
  const prefersReduced = useReducedMotion();
  const [selectedJournalId, setSelectedJournalId] = useState<string | null>(initialJournalId);
  const [newJournalTitle, setNewJournalTitle] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  // Inline Quick Memory Composer state
  const [journalText, setJournalText] = useState('');
  const [journalMood, setJournalMood] = useState<string | null>(null);
  const [journalImagePreview, setJournalImagePreview] = useState<string | null>(null);
  const [journalImageFile, setJournalImageFile] = useState<File | null>(null);
  const [journalLocation, setJournalLocation] = useState<{
    lat: number;
    lng: number;
    label: string;
  } | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [isSavingEntry, setIsSavingEntry] = useState(false);
  const [hoveredEntryId, setHoveredEntryId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Memory Map Place Search state
  const [mapSearchQuery, setMapSearchQuery] = useState('');
  const [mapSearchResults, setMapSearchResults] = useState<PlaceSearchResult[]>([]);
  const [isSearchingPlace, setIsSearchingPlace] = useState(false);
  const [hasSearchedPlace, setHasSearchedPlace] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const composerTextareaRef = useRef<HTMLTextAreaElement>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersByIdRef = useRef<Map<string, L.Marker>>(new Map());
  const draftMarkerRef = useRef<L.Marker | null>(null);

  const selectedJournal = useMemo(
    () => journals.find((j) => j.id === selectedJournalId) || null,
    [journals, selectedJournalId]
  );

  // Match linked saved trip (by tripId or matching destination/title)
  const linkedTrip = useMemo(() => {
    if (!selectedJournal) return undefined;
    if (selectedJournal.tripId) {
      const byId = savedTrips.find((t) => t.id === selectedJournal.tripId);
      if (byId) return byId;
    }
    const lowerTitle = selectedJournal.title.toLowerCase();
    return savedTrips.find((t) =>
      lowerTitle.includes((t.formData.destination || '').toLowerCase())
    );
  }, [selectedJournal, savedTrips]);

  const suggestedStops = useMemo(
    () => getSuggestedStopsFromTrip(linkedTrip),
    [linkedTrip]
  );

  // Saved trips that don't yet have a linked journal
  const unlinkedTrips = useMemo(() => {
    const linkedIds = new Set(journals.map((j) => j.tripId).filter(Boolean));
    const titles = journals.map((j) => j.title.toLowerCase());
    return savedTrips.filter((t) => {
      if (linkedIds.has(t.id)) return false;
      const dest = (t.formData.destination || '').toLowerCase();
      if (dest && titles.some((title) => title.includes(dest))) return false;
      return true;
    });
  }, [journals, savedTrips]);

  const pushToast = (message: string, tone: ToastItem['tone'] = 'info') => {
    const id = String(Date.now());
    setToasts((prev) => [...prev, { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  };

  // Interactive Esri Leaflet Memory Map (with click-to-pin!)
  useEffect(() => {
    if (!selectedJournal || !mapContainerRef.current) return;

    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }
    markersByIdRef.current.clear();

    const map = L.map(mapContainerRef.current, {
      zoomControl: true,
      scrollWheelZoom: false,
    }).setView([35.6762, 139.6503], 5);
    mapInstanceRef.current = map;

    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: '&copy; Esri &copy; OpenStreetMap contributors',
        maxZoom: 19,
      }
    ).addTo(map);

    const pinnedEntries = selectedJournal.entries.filter(
      (e) =>
        e.location &&
        Number.isFinite(e.location.lat) &&
        Number.isFinite(e.location.lng)
    );

    const markers: L.Layer[] = [];
    const latLngs: [number, number][] = [];

    pinnedEntries.forEach((entry, idx) => {
      if (!entry.location) return;
      const pos: [number, number] = [entry.location.lat, entry.location.lng];
      latLngs.push(pos);
      const pinColor = idx % 2 === 0 ? '#166534' : '#FF4B1F';

      const icon = L.divIcon({
        className: 'tripgen-memory-pin',
        html: `<div data-mem-pin="true" style="width:28px;height:28px;border-radius:9999px;background:${pinColor};color:#ffffff;border:2.5px solid #ffffff;display:flex;align-items:center;justify-content:center;font-family:'IBM Plex Mono',ui-monospace,monospace;font-weight:700;font-size:11px;box-shadow:0 3px 10px rgba(16,26,18,0.28);transition:transform 160ms ease;">${idx + 1}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      const marker = L.marker(pos, { icon }).addTo(map);

      const popup = document.createElement('div');
      popup.style.minWidth = '165px';
      popup.style.fontFamily = "'Instrument Sans', system-ui, sans-serif";

      const badge = document.createElement('div');
      badge.textContent = `MEMORY 0${idx + 1} · ${formatMemoryDate(entry.timestamp).toUpperCase()}`;
      badge.style.fontFamily = "'IBM Plex Mono', ui-monospace, monospace";
      badge.style.fontSize = '10px';
      badge.style.fontWeight = '600';
      badge.style.color = pinColor;
      popup.appendChild(badge);

      const loc = document.createElement('div');
      loc.textContent = entry.location.label;
      loc.style.fontWeight = '600';
      loc.style.fontSize = '13px';
      loc.style.color = '#101A12';
      loc.style.marginTop = '2px';
      popup.appendChild(loc);

      if (entry.text) {
        const snippet = document.createElement('div');
        snippet.textContent =
          entry.text.length > 80 ? `${entry.text.slice(0, 79)}…` : entry.text;
        snippet.style.fontSize = '11px';
        snippet.style.color = '#4E6152';
        snippet.style.marginTop = '4px';
        popup.appendChild(snippet);
      }

      marker.bindPopup(popup);
      marker.on('mouseover', () => setHoveredEntryId(entry.id));
      marker.on('mouseout', () =>
        setHoveredEntryId((prev) => (prev === entry.id ? null : prev))
      );
      markersByIdRef.current.set(entry.id, marker);
      markers.push(marker);
    });

    if (latLngs.length >= 2) {
      L.polyline(latLngs, {
        color: '#166534',
        weight: 2.5,
        opacity: 0.65,
        dashArray: '5, 7',
      }).addTo(map);
    }

    if (markers.length > 0) {
      const group = L.featureGroup(markers);
      map.fitBounds(group.getBounds(), { padding: [40, 40], maxZoom: 13 });
    } else if (suggestedStops.length > 0) {
      map.setView([suggestedStops[0].lat, suggestedStops[0].lng], 11);
    }

    // Click anywhere on map to drop a pin directly into the composer
    map.on('click', (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng;
      setJournalLocation({
        lat,
        lng,
        label: `Pinned Spot (${lat.toFixed(3)}°, ${lng.toFixed(3)}°)`,
      });
      pushToast('Pin dropped — add your memory note!', 'success');
    });

    const timer = window.setTimeout(() => map.invalidateSize(), 80);

    return () => {
      window.clearTimeout(timer);
      draftMarkerRef.current = null;
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
      markersByIdRef.current.clear();
    };
  }, [selectedJournal, suggestedStops]);

  // Flicker-free Draft Pin marker layer synced with composer location
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (draftMarkerRef.current) {
      draftMarkerRef.current.remove();
      draftMarkerRef.current = null;
    }

    if (journalLocation && Number.isFinite(journalLocation.lat) && Number.isFinite(journalLocation.lng)) {
      const draftPos: [number, number] = [journalLocation.lat, journalLocation.lng];
      const draftIcon = L.divIcon({
        className: 'tripgen-draft-pin',
        html: `<div style="width:32px;height:32px;border-radius:9999px;background:#FF4B1F;color:#ffffff;border:3px solid #D7F5DF;display:flex;align-items:center;justify-content:center;font-family:'IBM Plex Mono',monospace;font-weight:700;font-size:14px;box-shadow:0 4px 14px rgba(255,75,31,0.45);">+</div>`,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });
      const marker = L.marker(draftPos, { icon: draftIcon, zIndexOffset: 950 }).addTo(map);
      draftMarkerRef.current = marker;
    }
  }, [journalLocation]);

  // Hover sync from memory cards -> map pins
  useEffect(() => {
    markersByIdRef.current.forEach((marker, id) => {
      const isHovered = hoveredEntryId === id;
      marker.setZIndexOffset(isHovered ? 1100 : 100);
      const el = marker.getElement();
      const inner = el?.querySelector('[data-mem-pin="true"]') as HTMLElement | null;
      if (inner) {
        inner.style.transform = isHovered ? 'scale(1.18)' : 'scale(1)';
      }
    });
  }, [hoveredEntryId]);

  const focusPinOnMap = (entry: JournalEntry) => {
    const map = mapInstanceRef.current;
    if (!map || !entry.location) return;
    const { lat, lng } = entry.location;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    map.flyTo([lat, lng], Math.max(map.getZoom(), 14), { duration: prefersReduced ? 0 : 0.7 });
    const marker = markersByIdRef.current.get(entry.id);
    if (marker) {
      marker.openPopup();
    }
  };

  const handleMapPlaceSearch = async () => {
    const query = mapSearchQuery.trim();
    if (!query || isSearchingPlace) return;
    setIsSearchingPlace(true);
    setHasSearchedPlace(true);

    let bias: { lat: number; lng: number } | null = null;
    if (mapInstanceRef.current) {
      const center = mapInstanceRef.current.getCenter();
      bias = { lat: center.lat, lng: center.lng };
    } else if (suggestedStops.length > 0) {
      bias = { lat: suggestedStops[0].lat, lng: suggestedStops[0].lng };
    }

    try {
      const results = await searchPlacesOnMap(query, bias);
      setMapSearchResults(results);
      if (results.length === 0) {
        pushToast(`No places found for "${query}". Try a city or landmark.`, 'error');
      }
    } finally {
      setIsSearchingPlace(false);
    }
  };

  const handleSelectSearchResult = (place: PlaceSearchResult) => {
    setJournalLocation({
      lat: place.lat,
      lng: place.lng,
      label: place.name,
    });
    setMapSearchResults([]);
    setHasSearchedPlace(false);
    setMapSearchQuery(place.name);
    if (mapInstanceRef.current) {
      mapInstanceRef.current.flyTo([place.lat, place.lng], 15, {
        duration: prefersReduced ? 0 : 0.75,
      });
    }
    pushToast(`Pinned "${place.name}" — add your memory note!`, 'success');
    if (!journalText.trim()) {
      composerTextareaRef.current?.focus();
    }
  };

  const handleCreateSubmit = async () => {
    if (!newJournalTitle.trim()) return;
    const createdId = await onCreateJournal(newJournalTitle.trim());
    setNewJournalTitle('');
    setIsCreating(false);
    if (typeof createdId === 'string') {
      setSelectedJournalId(createdId);
    }
  };

  const handleStartFromTrip = async (trip: SavedTrip) => {
    const title = trip.formData.destination || trip.response.options[0]?.tripTitle || 'Trip Journal';
    const createdId = await onCreateJournal(title, {
      tripId: trip.id,
      destination: trip.formData.destination,
    });
    if (typeof createdId === 'string') {
      setSelectedJournalId(createdId);
    }
    pushToast(`Memory folio started for ${title}`, 'success');
  };

  const clearSelectedImage = () => {
    if (journalImagePreview) {
      URL.revokeObjectURL(journalImagePreview);
    }
    setJournalImagePreview(null);
    setJournalImageFile(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (journalImagePreview) URL.revokeObjectURL(journalImagePreview);
      setJournalImageFile(file);
      setJournalImagePreview(URL.createObjectURL(file));
    }
  };

  const handleGetLocation = () => {
    if (!navigator.geolocation) {
      pushToast('Geolocation is not supported by this browser.', 'error');
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        setJournalLocation({
          lat,
          lng,
          label: `${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E`,
        });
        setIsLocating(false);
      },
      () => {
        pushToast('Unable to get GPS. Tap any stop chip or click the map to pin!', 'error');
        setIsLocating(false);
      }
    );
  };

  const handleSaveEntry = async () => {
    if ((!journalText.trim() && !journalImageFile) || !selectedJournal || isSavingEntry) return;

    const newEntry: JournalEntry = {
      id: Date.now().toString(),
      timestamp: Date.now(),
      text: journalText.trim(),
    };

    if (journalMood) {
      newEntry.mood = journalMood;
    }

    if (journalLocation) {
      newEntry.location = journalLocation;
    }

    setIsSavingEntry(true);
    try {
      await onAddEntry(selectedJournal.id, newEntry, journalImageFile);
      setJournalText('');
      setJournalMood(null);
      setMapSearchQuery('');
      clearSelectedImage();
      setJournalLocation(null);
    } catch {
      // App displays toast on failure
    } finally {
      setIsSavingEntry(false);
    }
  };

  // Locked State (Unauthenticated)
  if (!currentUser) {
    return (
      <div className="max-w-lg mx-auto my-8 bg-paper-card rounded-3xl border border-leaf-rule overflow-hidden shadow-[0_14px_34px_-22px_rgba(16,26,18,0.16)] animate-fade-in-up">
        <div className="bg-matcha-deep text-white px-6 py-3.5 flex items-center justify-between">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-acid-mint">
            MEMORY TAGS · ARCHIVE
          </span>
          <span className="font-mono text-[10px] uppercase tracking-wider text-white/80">
            LOCKED
          </span>
        </div>
        <div className="p-8 sm:p-10 text-center">
          <div className="w-14 h-14 bg-acid-mint text-matcha-deep border border-leaf-rule rounded-2xl flex items-center justify-center mx-auto mb-5">
            <LockIcon className="w-6 h-6" />
          </div>
          <h2 className="text-2xl font-sans font-semibold tracking-tight text-ink-900 mb-2">
            Your Travel Journal
          </h2>
          <p className="text-ink-700 text-sm mb-7 leading-relaxed">
            Sign in to link trips with interactive memory maps, pin favorite spots, and keep field notes.
          </p>
          <button
            type="button"
            onClick={onLoginRequest}
            className="min-h-[48px] px-6 py-3 rounded-full bg-persimmon hover:bg-persimmon-hover text-white font-semibold text-sm inline-flex items-center gap-2 shadow-sm transition-colors"
          >
            <span>Sign In or Create Account</span>
            <ArrowRightIcon className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 1: JOURNAL SHELF (1-TAP TRIP LINKING + MEMORY FOLIO TAGS)
  // =========================================================================
  if (!selectedJournal) {
    return (
      <div className="max-w-5xl mx-auto animate-fade-in-up space-y-8">
        <EditorialToastStack
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-leaf-rule pb-5">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-matcha-deep font-semibold">
              MEMORY FOLIOS · FIELD ARCHIVE
            </p>
            <h2 className="text-3xl sm:text-4xl font-sans font-semibold tracking-tight text-ink-900 mt-1">
              Travel Journal
            </h2>
            <p className="text-ink-700 text-sm mt-1">
              Turn any boarding pass into a pinned memory map — notes, photos, and favorite discoveries.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className="min-h-[46px] px-5 py-2.5 rounded-full bg-persimmon hover:bg-persimmon-hover text-white font-semibold text-sm inline-flex items-center gap-1.5 shadow-sm transition-colors self-start sm:self-auto"
          >
            <span>+ New Journal</span>
          </button>
        </div>

        {/* 1-Tap Trip Linking Strip (Zero-burden journal creation from Saved Trips) */}
        {unlinkedTrips.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-persimmon inline-flex items-center gap-1.5">
                <SparkIcon className="w-3.5 h-3.5" />
                Start From Your Saved Trips
              </span>
              <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted hidden sm:inline">
                1-tap pre-linked with itinerary pins
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {unlinkedTrips.slice(0, 4).map((trip) => {
                const route = deriveTripRoute(trip.formData);
                return (
                  <motion.button
                    key={trip.id}
                    type="button"
                    whileHover={prefersReduced ? undefined : { y: -2 }}
                    transition={SPRING_TACTILE}
                    onClick={() => handleStartFromTrip(trip)}
                    className="bg-paper-card border border-dashed border-leaf-rule hover:border-matcha-deep rounded-2xl p-4 text-left flex items-center justify-between gap-3 group transition-colors"
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-matcha-deep">
                        {route.originCode} → {route.destCode}
                      </span>
                      <div className="font-sans font-semibold text-sm text-ink-900 truncate mt-0.5">
                        {trip.formData.destination}
                      </div>
                      <div className="text-xs text-ink-muted truncate">
                        Auto-links stops for 1-tap pinning
                      </div>
                    </div>
                    <span className="min-h-[44px] px-3.5 rounded-full bg-acid-mint text-matcha-deep group-hover:bg-matcha-deep group-hover:text-white font-mono text-[11px] font-semibold uppercase tracking-wider inline-flex items-center gap-1 shrink-0 transition-colors">
                      <span>Link</span>
                      <ArrowRightIcon className="w-3.5 h-3.5" />
                    </span>
                  </motion.button>
                );
              })}
            </div>
          </div>
        )}

        {/* Saved Memory Folio Baggage-Style Tags */}
        {journals.length === 0 ? (
          <div className="bg-paper-card p-10 sm:p-14 rounded-3xl border border-leaf-rule text-center">
            <h3 className="text-xl font-sans font-semibold text-ink-900 mb-2">
              Your first memory folio awaits
            </h3>
            <p className="text-ink-700 text-sm mb-6 max-w-sm mx-auto">
              Link a saved trip above or start a blank journal to pin cafés, viewpoints, and field notes on your map.
            </p>
            <button
              type="button"
              onClick={() => setIsCreating(true)}
              className="min-h-[46px] px-6 py-2.5 rounded-full bg-matcha-deep hover:bg-matcha-hover text-white font-semibold text-sm transition-colors"
            >
              Create First Journal
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {journals.map((j, idx) => {
              const firstPhoto =
                j.entries.find((e) => e.image)?.image ||
                getCityPhotoFallback(j.destination || j.title);
              const pinnedCount = j.entries.filter((e) => e.location).length;
              const isMatcha = idx % 2 === 0;

              return (
                <motion.div
                  key={j.id}
                  onClick={() => setSelectedJournalId(j.id)}
                  whileHover={prefersReduced ? undefined : { y: -3 }}
                  transition={SPRING_TACTILE}
                  className="group bg-paper-card rounded-[1.75rem] border border-leaf-rule hover:border-matcha-deep overflow-hidden cursor-pointer flex flex-col justify-between shadow-[0_14px_34px_-22px_rgba(16,26,18,0.16)] transition-colors"
                >
                  {/* Memory Tag Crown with Reinforced Eyelet */}
                  <div
                    className={`${
                      isMatcha ? 'bg-matcha-deep text-white' : 'bg-persimmon text-white'
                    } px-5 py-3 flex items-center justify-between gap-2`}
                  >
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.15em] text-white/90">
                      MEM 0{idx + 1}
                    </span>
                    <div
                      className="w-4 h-4 rounded-full bg-cream-canvas border-2 border-white/75 ring-4 ring-white/25 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.15em] text-white/90">
                      {j.entries.length} {j.entries.length === 1 ? 'NOTE' : 'NOTES'}
                    </span>
                  </div>

                  {/* Cover Photo Thumbnail */}
                  <div className="relative h-36 bg-matcha-inset overflow-hidden">
                    {firstPhoto ? (
                      <img
                        src={firstPhoto}
                        alt={j.title}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-matcha-deep/35">
                        <CameraIcon className="w-9 h-9" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-ink-900/75 via-transparent to-transparent" />
                    <div className="absolute top-2.5 right-2.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteJournal(j.id);
                        }}
                        aria-label={`Delete ${j.title}`}
                        title="Delete Journal"
                        className="min-w-[44px] min-h-[44px] rounded-full bg-ink-900/60 hover:bg-persimmon text-white flex items-center justify-center transition-colors backdrop-blur-sm"
                      >
                        <TrashIcon className="w-4 h-4" />
                      </button>
                    </div>
                    {pinnedCount > 0 && (
                      <span className="absolute bottom-2.5 left-3 font-mono text-[10px] uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-paper-card/95 text-matcha-deep font-semibold inline-flex items-center gap-1">
                        <PinIcon className="w-3 h-3" />
                        {pinnedCount} {pinnedCount === 1 ? 'pin' : 'pins'}
                      </span>
                    )}
                  </div>

                  {/* Body + Perforated Claim Footer */}
                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <h3 className="font-sans font-semibold text-lg text-ink-900 leading-snug line-clamp-2 group-hover:text-matcha-deep transition-colors">
                        {j.title}
                      </h3>
                      <p className="font-mono text-[11px] text-ink-muted mt-1">
                        Started {formatMemoryDate(j.createdAt)}
                        {j.tripId ? ' · Linked to trip' : ''}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-dashed border-leaf-rule flex items-center justify-between gap-2">
                      <MemoryBarcode />
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-matcha-deep group-hover:text-persimmon transition-colors">
                        Open
                        <ArrowRightIcon className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}

        {/* Create Blank Journal Modal */}
        <EditorialModal
          isOpen={isCreating}
          onClose={() => setIsCreating(false)}
          kicker="NEW MEMORY FOLIO"
          title="Name your journal"
        >
          <div className="space-y-4">
            <input
              type="text"
              placeholder="e.g. Kyoto Autumn Notes, Amalfi Coast..."
              aria-label="Journal title"
              className="w-full min-h-[48px] bg-cream-canvas border border-leaf-rule px-4 py-3 rounded-2xl text-sm text-ink-900 placeholder:text-ink-muted focus:border-matcha-deep focus:bg-paper-card outline-none transition-colors"
              value={newJournalTitle}
              onChange={(e) => setNewJournalTitle(e.target.value)}
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsCreating(false)}
                className="min-h-[44px] px-4 py-2 rounded-full font-mono text-xs uppercase tracking-wider text-ink-muted hover:text-ink-900 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCreateSubmit}
                disabled={!newJournalTitle.trim()}
                className="min-h-[44px] px-5 py-2.5 rounded-full bg-persimmon hover:bg-persimmon-hover disabled:opacity-40 text-white text-sm font-semibold transition-colors"
              >
                Create Folio
              </button>
            </div>
          </div>
        </EditorialModal>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: OPEN MEMORY FOLIO — SPLIT MEMORY STREAM + INTERACTIVE MEMORY MAP
  // =========================================================================
  const pinnedCount = selectedJournal.entries.filter((e) => e.location).length;
  const routeInfo = linkedTrip ? deriveTripRoute(linkedTrip.formData) : null;

  return (
    <div className="max-w-6xl mx-auto animate-fade-in-up space-y-6">
      <EditorialToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />

      {/* Top Matcha Folio Header */}
      <div className="bg-paper-card rounded-3xl border border-leaf-rule overflow-hidden shadow-[0_12px_34px_-20px_rgba(16,26,18,0.14)]">
        <div className="bg-matcha-deep text-white px-4 sm:px-7 py-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setSelectedJournalId(null)}
            className="min-h-[44px] px-3 -ml-1 rounded-full bg-white/12 hover:bg-white hover:text-matcha-deep text-white font-mono text-[11px] font-semibold uppercase tracking-wider inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <span>←</span>
            <span className="sm:hidden">Back</span>
            <span className="hidden sm:inline">All Journals</span>
          </button>

          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-acid-mint whitespace-nowrap shrink-0">
            {routeInfo && (
              <span className="px-2.5 py-1 rounded-full bg-white/15 text-white font-semibold">
                {routeInfo.originCode} → {routeInfo.destCode}
              </span>
            )}
            <span>
              {selectedJournal.entries.length}{' '}
              <span className="hidden sm:inline">
                {selectedJournal.entries.length === 1 ? 'MEMORY' : 'MEMORIES'} ·{' '}
              </span>
              <span className="sm:hidden">· </span>
              {pinnedCount} {pinnedCount === 1 ? 'PIN' : 'PINS'}
            </span>
          </div>
        </div>

        <div className="px-5 sm:px-7 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl sm:text-3xl font-sans font-semibold tracking-tight text-ink-900">
              {selectedJournal.title}
            </h2>
            <p className="font-mono text-xs text-ink-muted mt-1">
              Write quick notes below, tap a trip stop chip, or click anywhere on the map to pin a memory.
            </p>
          </div>
        </div>
      </div>

      {/* Split 7/5 Layout: Quick Composer + Memory Tags (Left) | Live Memory Map (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (7 cols) */}
        <div className="lg:col-span-7 space-y-5 min-w-0">
          {/* Inline Quick Memory Composer */}
          <div className="bg-paper-card rounded-3xl border border-leaf-rule p-5 space-y-3.5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.15em] text-matcha-deep">
                DROP A MEMORY TAG
              </span>
              {journalLocation && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-acid-mint text-matcha-deep font-mono text-[11px] font-semibold max-w-[65%]">
                  <PinIcon className="w-3 h-3 shrink-0" />
                  <span className="truncate">{journalLocation.label}</span>
                  <button
                    type="button"
                    onClick={() => setJournalLocation(null)}
                    aria-label="Remove pinned location"
                    className="ml-0.5 text-matcha-deep hover:text-persimmon"
                  >
                    <CloseIcon className="w-3 h-3" />
                  </button>
                </span>
              )}
            </div>

            <textarea
              ref={composerTextareaRef}
              value={journalText}
              onChange={(e) => setJournalText(e.target.value)}
              rows={3}
              aria-label="Write a travel memory"
              placeholder="What caught your eye? A hidden café, a quiet shrine, a dish you never want to forget..."
              className="w-full bg-cream-canvas border border-leaf-rule focus:border-matcha-deep focus:bg-paper-card rounded-2xl p-3.5 text-sm text-ink-900 placeholder:text-ink-muted outline-none transition-colors"
            />

            {/* Editable Pin Label when a pin is active */}
            {journalLocation && (
              <input
                type="text"
                value={journalLocation.label}
                onChange={(e) =>
                  setJournalLocation({ ...journalLocation, label: e.target.value })
                }
                aria-label="Pinned location name"
                placeholder="Name this pinned spot..."
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-cream-canvas border border-leaf-rule focus:border-matcha-deep text-xs font-mono text-ink-900 outline-none"
              />
            )}

            {/* 1-Tap Linked Trip Stop Chips */}
            {suggestedStops.length > 0 && (
              <div className="space-y-1.5">
                <span className="block font-mono text-[10px] uppercase tracking-[0.13em] text-ink-muted">
                  1-TAP PIN FROM TRIP STOPS
                </span>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {suggestedStops.map((stop) => {
                    const isSelected = journalLocation?.label === stop.label;
                    return (
                      <button
                        key={stop.label}
                        type="button"
                        onClick={() => {
                          setJournalLocation(stop);
                          if (mapInstanceRef.current) {
                            mapInstanceRef.current.flyTo([stop.lat, stop.lng], 14, {
                              duration: prefersReduced ? 0 : 0.7,
                            });
                          }
                        }}
                        className={`shrink-0 min-h-[44px] px-3 py-1.5 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                          isSelected
                            ? 'bg-matcha-deep text-white border-matcha-deep'
                            : 'bg-cream-canvas border-leaf-rule text-ink-900 hover:border-matcha-deep'
                        }`}
                      >
                        <PinIcon className="w-3 h-3 shrink-0" />
                        <span className="max-w-[160px] truncate">{stop.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Optional 1-Tap Moment Vibe Stamp */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <span className="font-mono text-[10px] uppercase tracking-[0.13em] text-ink-muted shrink-0 mr-1">
                VIBE
              </span>
              {MEMORY_VIBES.map((vibe) => {
                const active = journalMood === vibe;
                return (
                  <button
                    key={vibe}
                    type="button"
                    onClick={() => setJournalMood(active ? null : vibe)}
                    className={`shrink-0 min-h-[44px] px-3.5 py-1.5 rounded-full border font-mono text-[11px] transition-colors ${
                      active
                        ? 'bg-persimmon-soft border-persimmon text-persimmon font-semibold'
                        : 'bg-cream-canvas/70 border-leaf-rule text-ink-700 hover:border-matcha-deep'
                    }`}
                  >
                    {vibe}
                  </button>
                );
              })}
            </div>

            {/* Photo Preview */}
            {journalImagePreview && (
              <div className="relative rounded-2xl overflow-hidden border border-leaf-rule h-40 bg-cream-canvas">
                <img
                  src={journalImagePreview}
                  alt="Memory attachment preview"
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={clearSelectedImage}
                  aria-label="Remove photo"
                  className="absolute top-2 right-2 min-w-[44px] min-h-[44px] rounded-full bg-ink-900/70 hover:bg-persimmon text-white flex items-center justify-center transition-colors"
                >
                  <CloseIcon className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Composer Action Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <input
                  type="file"
                  accept="image/*"
                  ref={fileInputRef}
                  className="hidden"
                  onChange={handleFileChange}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] px-3.5 py-2 rounded-full bg-cream-canvas border border-leaf-rule hover:border-matcha-deep text-ink-900 font-mono text-[11px] font-semibold uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors"
                >
                  <CameraIcon className="w-4 h-4 text-matcha-deep" />
                  <span>Photo</span>
                </button>
                <button
                  type="button"
                  onClick={handleGetLocation}
                  disabled={isLocating}
                  className="min-h-[44px] px-3.5 py-2 rounded-full bg-cream-canvas border border-leaf-rule hover:border-matcha-deep text-ink-900 font-mono text-[11px] font-semibold uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <PinIcon className="w-4 h-4 text-persimmon" />
                  <span>{isLocating ? 'Locating...' : 'GPS Pin'}</span>
                </button>
              </div>

              <motion.button
                type="button"
                whileTap={prefersReduced ? undefined : { scale: 0.97 }}
                transition={SPRING_SNAPPY}
                onClick={handleSaveEntry}
                disabled={(!journalText.trim() && !journalImageFile) || isSavingEntry}
                className="min-h-[44px] px-5 py-2 rounded-full bg-persimmon hover:bg-persimmon-hover disabled:opacity-40 text-white font-semibold text-xs inline-flex items-center gap-1.5 transition-colors shadow-sm"
              >
                <span>{isSavingEntry ? 'Saving...' : 'Save Memory'}</span>
              </motion.button>
            </div>
          </div>

          {/* Nostalgic Scrapbook Memory Stream */}
          {selectedJournal.entries.length === 0 ? (
            <div className="bg-paper-card rounded-3xl border border-dashed border-leaf-rule p-10 text-center">
              <p className="font-serif italic text-xl text-ink-900">
                Your travel pages are ready for their first memory.
              </p>
              <p className="text-xs sm:text-sm text-ink-muted mt-1.5">
                Jot down a moment above, search a spot on the map, or tap a stop to drop your first pin.
              </p>
            </div>
          ) : (
            <div className="space-y-7 pt-1">
              {(() => {
                const groups: Array<{
                  key: string;
                  heading: string;
                  items: Array<{ entry: JournalEntry; globalIdx: number }>;
                }> = [];

                selectedJournal.entries.forEach((entry, globalIdx) => {
                  const key = getDateChapterKey(entry.timestamp);
                  let group = groups.find((g) => g.key === key);
                  if (!group) {
                    group = {
                      key,
                      heading: formatChapterDate(entry.timestamp),
                      items: [],
                    };
                    groups.push(group);
                  }
                  group.items.push({ entry, globalIdx });
                });

                return groups.map((group) => (
                  <section key={group.key} className="space-y-4">
                    {/* Editorial Date Chapter Divider */}
                    <div className="flex items-center gap-3 px-1">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-matcha-deep whitespace-nowrap">
                        {group.heading}
                      </span>
                      <span className="flex-1 border-t border-dashed border-leaf-rule" aria-hidden="true" />
                      <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted whitespace-nowrap">
                        {group.items.length} {group.items.length === 1 ? 'MOMENT' : 'MOMENTS'}
                      </span>
                    </div>

                    {/* Stitched Scrapbook Timeline Spine */}
                    <div className="relative pl-6 sm:pl-8 space-y-6 before:content-[''] before:absolute before:left-[11px] sm:before:left-[13px] before:top-4 before:bottom-4 before:border-l-2 before:border-dashed before:border-leaf-rule">
                      {group.items.map(({ entry, globalIdx }) => {
                        const isHovered = hoveredEntryId === entry.id;
                        const accent = globalIdx % 2 === 0 ? 'matcha' : 'persimmon';
                        const tapeTilt = globalIdx % 2 === 0 ? '-rotate-2' : 'rotate-2';
                        const stampTilt = globalIdx % 2 === 0 ? '-rotate-6' : 'rotate-6';
                        const polaroidTilt = globalIdx % 2 === 0 ? '-rotate-1' : 'rotate-1';
                        const numLabel = String(globalIdx + 1).padStart(2, '0');
                        const timeOfDay = formatTimeOfDay(entry.timestamp);
                        const hasPhoto = Boolean(entry.image);

                        return (
                          <div key={entry.id} className="relative">
                            {/* Stamped Timeline Node */}
                            <button
                              type="button"
                              onClick={() => focusPinOnMap(entry)}
                              aria-label={`Focus memory ${numLabel} on map`}
                              className={`absolute -left-6 sm:-left-8 top-6 w-6 h-6 sm:w-7 sm:h-7 rounded-full text-white font-mono text-[10px] font-bold flex items-center justify-center border-2 border-cream-canvas shadow-sm transition-transform z-10 ${
                                accent === 'matcha' ? 'bg-matcha-deep' : 'bg-persimmon'
                              } ${isHovered ? 'scale-[1.15]' : 'hover:scale-110'}`}
                            >
                              {globalIdx + 1}
                            </button>

                            {/* Keepsake Postcard / Polaroid Note */}
                            <motion.article
                              onMouseEnter={() => setHoveredEntryId(entry.id)}
                              onMouseLeave={() =>
                                setHoveredEntryId((prev) => (prev === entry.id ? null : prev))
                              }
                              onClick={() => focusPinOnMap(entry)}
                              whileHover={prefersReduced ? undefined : { y: -2 }}
                              transition={SPRING_TACTILE}
                              className={`group relative rounded-[1.5rem] border transition-all ${
                                entry.location ? 'cursor-pointer' : ''
                              } ${
                                globalIdx % 2 === 0 ? 'bg-paper-card' : 'bg-[#FCFDF9]'
                              } ${
                                isHovered
                                  ? 'border-matcha-deep shadow-[0_18px_36px_-22px_rgba(16,26,18,0.28)]'
                                  : 'border-leaf-rule shadow-[0_10px_28px_-20px_rgba(16,26,18,0.18)]'
                              }`}
                            >
                              {/* Translucent Washi Tape Strip */}
                              <span
                                aria-hidden="true"
                                className={`pointer-events-none absolute -top-2.5 left-7 w-16 h-5 rounded-sm ${tapeTilt} backdrop-blur-[1px] border border-white/50 shadow-sm ${
                                  accent === 'matcha'
                                    ? 'bg-acid-mint/85'
                                    : 'bg-persimmon-soft/90'
                                }`}
                              />

                              {/* Circular Ink Postmark Seal */}
                              <div
                                aria-hidden="true"
                                className={`pointer-events-none absolute top-3 right-3.5 sm:top-3.5 sm:right-4 w-11 h-11 sm:w-14 sm:h-14 rounded-full border border-dashed flex flex-col items-center justify-center select-none ${stampTilt} ${
                                  accent === 'matcha'
                                    ? 'border-matcha-deep/30 text-matcha-deep/65'
                                    : 'border-persimmon/35 text-persimmon/70'
                                }`}
                              >
                                <span className="font-mono text-[7px] sm:text-[8px] tracking-[0.12em] uppercase leading-none">
                                  {formatMemoryDate(entry.timestamp)}
                                </span>
                                <span className="w-5 sm:w-7 border-t border-current/30 my-0.5 sm:my-1" />
                                <span className="font-mono text-[8px] sm:text-[9px] font-bold tracking-[0.12em] leading-none">
                                  NO.{numLabel}
                                </span>
                              </div>

                              <div className="p-5 sm:p-6 pt-6 space-y-4">
                                {/* Top Meta: Time of Day + Optional Vibe Stamp */}
                                <div className="flex flex-wrap items-center gap-2 pr-14 sm:pr-16 min-h-[24px]">
                                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.15em] text-ink-muted">
                                    {timeOfDay}
                                  </span>
                                  {entry.mood && (
                                    <>
                                      <span className="text-leaf-rule" aria-hidden="true">·</span>
                                      <span
                                        className={`font-mono text-[10px] font-semibold uppercase tracking-[0.12em] px-2 py-0.5 rounded-full ${
                                          accent === 'matcha'
                                            ? 'bg-acid-mint/75 text-matcha-deep'
                                            : 'bg-persimmon-soft text-persimmon'
                                        }`}
                                      >
                                        {entry.mood}
                                      </span>
                                    </>
                                  )}
                                </div>

                                {/* Content: Polaroid Print (when photo exists) + Warm Serif Field Note */}
                                <div className="flex flex-col sm:flex-row items-start gap-5">
                                  {hasPhoto && (
                                    <div
                                      className={`w-full sm:w-44 shrink-0 bg-white p-2 pb-5 rounded-xl border border-leaf-rule shadow-[0_10px_24px_-14px_rgba(16,26,18,0.28)] transition-transform duration-300 ${polaroidTilt} group-hover:rotate-0`}
                                    >
                                      <div className="w-full h-44 sm:h-36 rounded-lg overflow-hidden bg-matcha-inset">
                                        <img
                                          src={entry.image}
                                          alt={entry.location?.label || 'Travel memory'}
                                          className="w-full h-full object-cover"
                                          loading="lazy"
                                        />
                                      </div>
                                      <p className="font-serif italic text-[11px] text-ink-muted truncate mt-2 px-1 text-center">
                                        {entry.location?.label || formatMemoryDate(entry.timestamp)}
                                      </p>
                                    </div>
                                  )}

                                  <div
                                    className={`flex-1 min-w-0 ${
                                      !hasPhoto
                                        ? `pl-4 border-l-2 ${
                                            accent === 'matcha'
                                              ? 'border-matcha-deep/30'
                                              : 'border-persimmon/35'
                                          }`
                                        : ''
                                    }`}
                                  >
                                    {entry.text && (
                                      <p className="font-serif text-[17px] sm:text-[18px] leading-[1.6] text-ink-900 whitespace-pre-line pr-4">
                                        “{entry.text}”
                                      </p>
                                    )}
                                  </div>
                                </div>

                                {/* Postcard Footer: Clickable Pin Location + Subtle Coordinates */}
                                {entry.location && (
                                  <div className="pt-3 border-t border-dashed border-leaf-rule/80 flex flex-wrap items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cream-canvas border border-leaf-rule group-hover:border-matcha-deep text-matcha-deep font-mono text-[11px] font-semibold transition-colors max-w-full">
                                      <PinIcon className="w-3 h-3 shrink-0 text-persimmon" />
                                      <span className="truncate">{entry.location.label}</span>
                                    </span>
                                    <span className="font-mono text-[10px] tracking-wider text-ink-muted">
                                      {formatShortCoords(entry.location.lat, entry.location.lng)}
                                    </span>
                                  </div>
                                )}
                              </div>
                            </motion.article>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ));
              })()}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN (5 cols): STICKY INTERACTIVE MEMORY MAP + PLACE SEARCH */}
        <div className="lg:col-span-5 lg:sticky lg:top-20">
          <div className="bg-paper-card border border-leaf-rule rounded-3xl overflow-hidden shadow-[0_12px_36px_-18px_rgba(16,26,18,0.14)] flex flex-col">
            <div className="px-5 py-3.5 border-b border-leaf-rule flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-matcha-deep shrink-0" />
                <span className="font-mono text-xs font-semibold text-ink-900 truncate">
                  Memory Map
                </span>
              </div>
              <span className="font-mono text-[10px] uppercase tracking-wider text-persimmon font-semibold shrink-0">
                Search or click to pin
              </span>
            </div>

            {/* Map Place Search & Pin Bar */}
            <div className="px-4 py-3 bg-cream-canvas/70 border-b border-leaf-rule relative z-20">
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    value={mapSearchQuery}
                    onChange={(e) => {
                      setMapSearchQuery(e.target.value);
                      if (!e.target.value.trim()) {
                        setMapSearchResults([]);
                        setHasSearchedPlace(false);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleMapPlaceSearch();
                      } else if (e.key === 'Escape') {
                        setMapSearchResults([]);
                        setHasSearchedPlace(false);
                      }
                    }}
                    aria-label="Search for a place to pin on the map"
                    placeholder="Search a place to pin (e.g. Shibuya Crossing)..."
                    className="w-full min-h-[44px] pl-3.5 pr-9 py-2 rounded-full bg-paper-card border border-leaf-rule focus:border-matcha-deep text-xs text-ink-900 placeholder:text-ink-muted outline-none transition-colors"
                  />
                  {mapSearchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setMapSearchQuery('');
                        setMapSearchResults([]);
                        setHasSearchedPlace(false);
                      }}
                      aria-label="Clear map search"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[32px] min-h-[32px] rounded-full text-ink-muted hover:text-ink-900 flex items-center justify-center"
                    >
                      <CloseIcon className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleMapPlaceSearch}
                  disabled={!mapSearchQuery.trim() || isSearchingPlace}
                  className="min-h-[44px] px-4 py-2 rounded-full bg-matcha-deep hover:bg-matcha-hover disabled:opacity-40 text-white font-mono text-[11px] font-semibold uppercase tracking-wider shrink-0 transition-colors"
                >
                  {isSearchingPlace ? '...' : 'Find'}
                </button>
              </div>

              {/* Place Search Results Dropdown */}
              {(mapSearchResults.length > 0 || (hasSearchedPlace && !isSearchingPlace)) && (
                <div className="mt-2 bg-paper-card border border-leaf-rule rounded-2xl shadow-lg overflow-hidden divide-y divide-matcha-inset">
                  {mapSearchResults.length === 0 ? (
                    <div className="px-4 py-3 text-xs text-ink-muted">
                      No matching places found. Try a broader neighborhood or landmark.
                    </div>
                  ) : (
                    mapSearchResults.map((place) => (
                      <button
                        key={place.id}
                        type="button"
                        onClick={() => handleSelectSearchResult(place)}
                        className="w-full min-h-[44px] px-3.5 py-2.5 text-left hover:bg-cream-canvas flex items-center justify-between gap-3 transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="font-sans font-semibold text-xs text-ink-900 truncate">
                            {place.name}
                          </p>
                          <p className="font-mono text-[10px] text-ink-muted truncate mt-0.5">
                            {place.subtitle}
                          </p>
                        </div>
                        <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-acid-mint text-matcha-deep font-mono text-[10px] font-semibold uppercase tracking-wider">
                          <PinIcon className="w-3 h-3" />
                          Pin
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            <div className="editorial-map relative w-full h-72 sm:h-80 lg:h-[460px] bg-matcha-inset z-0">
              <div ref={mapContainerRef} className="w-full h-full z-0" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};