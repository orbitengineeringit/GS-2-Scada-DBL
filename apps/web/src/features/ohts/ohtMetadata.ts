import { create } from 'zustand';
import {
  CONFIGURED_OHTS,
  OhtMetadataSchema,
  ohtHasFlowMeter,
  type OhtId,
  type OhtMetadata,
} from '@dbl-scada/contracts';
import { apiFetch } from '../../lib/apiFetch.js';

interface OhtMetadataStore {
  ohts: readonly OhtMetadata[];
  byId: Record<OhtId, OhtMetadata>;
  loadedFromApi: boolean;
  setOhts: (items: OhtMetadata[]) => void;
}

function buildByIdMap(items: readonly OhtMetadata[]): Record<OhtId, OhtMetadata> {
  return Object.fromEntries(items.map((item) => [item.id, item])) as Record<OhtId, OhtMetadata>;
}

const initialOhts = [...CONFIGURED_OHTS].sort((a, b) => a.displayOrder - b.displayOrder);

export const useOhtMetadataStore = create<OhtMetadataStore>((set) => ({
  ohts: initialOhts,
  byId: buildByIdMap(initialOhts),
  loadedFromApi: false,
  setOhts: (items) => {
    const sorted = [...items].sort((a, b) => a.displayOrder - b.displayOrder);
    set({
      ohts: sorted,
      byId: buildByIdMap(sorted),
      loadedFromApi: true,
    });
  },
}));

export async function fetchOhtMetadata(): Promise<void> {
  try {
    const res = await apiFetch('/api/v1/ohts', { cache: 'no-store' });
    if (!res.ok) return;
    const raw = await res.json();
    const parsed = OhtMetadataSchema.array().safeParse(raw);
    if (parsed.success && parsed.data.length > 0) {
      useOhtMetadataStore.getState().setOhts(parsed.data);
    }
  } catch {
    // Keep CONFIGURED_OHTS fallback when offline or unauthenticated
  }
}

export function useOhtMetadataList(): readonly OhtMetadata[] {
  return useOhtMetadataStore((state) => state.ohts);
}

export function useOhtMetadataMap(): Record<OhtId, OhtMetadata> {
  return useOhtMetadataStore((state) => state.byId);
}

export function useOhtMetadata(ohtId: OhtId): OhtMetadata {
  return useOhtMetadataStore((state) => state.byId[ohtId] ?? CONFIGURED_OHTS[0]);
}

/**
 * Primary display name for an OHT:
 * Returns configured project name when distinct from ID (e.g. "OHT N 25 Hanspur", "OHT N03-01 Khimla", "OHT N07 Khetpaliya", "OHT N08-02 Jodmi", "OHT N14-1 Kundaliya", "OHT N18 Amarpura", "OHT N19 Kadikhurd", "OHT N28 Ratanpura", "OHT N03 Besla", "OHT N11 Bhagori", "OHT S24 Vishanya"),
 * otherwise returns the canonical OHT ID ("OHT-01" .. "OHT-N").
 */
export function getOhtPrimaryName(meta: Pick<OhtMetadata, 'id' | 'name'>): string {
  const trimmedName = meta.name?.trim();
  if (trimmedName && trimmedName !== meta.id) {
    return trimmedName;
  }
  return meta.id;
}

/**
 * Full header title for detail views:
 * Named OHTs display their full name; generic OHTs display "OHT-10 — <siteLabel>".
 */
export function getOhtFullTitle(meta: Pick<OhtMetadata, 'id' | 'name' | 'siteLabel'>): string {
  const trimmedName = meta.name?.trim();
  if (trimmedName && trimmedName !== meta.id) {
    return trimmedName;
  }
  const site = meta.siteLabel?.trim().replace('Ward 1-4', 'Ward 1 - 4');
  return site ? `${meta.id} — ${site}` : meta.id;
}

/**
 * Compact tank-wall emblem label inside the 3D process mimic bowl:
 * Strips trailing siteLabel from named OHTs ("OHT N 25 Hanspur" -> "OHT N 25",
 * "OHT N03-01 Khimla" -> "OHT N03-01", "OHMBR-01 Besala" -> "OHMBR-01",
 * "OHT N07 Khetpaliya" -> "OHT N07", "OHT N08-02 Jodmi" -> "OHT N08-02",
 * "OHT N14-1 Kundaliya" -> "OHT N14-1", "OHT N18 Amarpura" -> "OHT N18",
 * "OHT N19 Kadikhurd" -> "OHT N19", "OHT N28 Ratanpura" -> "OHT N28"),
 * falling back to OHT ID.
 */
export function getOhtShortWallLabel(meta: Pick<OhtMetadata, 'id' | 'name' | 'siteLabel'>): string {
  const trimmedName = meta.name?.trim();
  if (!trimmedName || trimmedName === meta.id) {
    return meta.id;
  }
  const site = meta.siteLabel?.trim();
  if (site) {
    const suffix = ` ${site}`;
    if (trimmedName.toLowerCase().endsWith(suffix.toLowerCase())) {
      const prefix = trimmedName.slice(0, trimmedName.length - suffix.length).trim();
      if (prefix) return prefix;
    }
  }
  const ohmbrMatch = trimmedName.match(/^(OHMBR-\d+)\b/i);
  if (ohmbrMatch) {
    return ohmbrMatch[1].toUpperCase();
  }
  const ohtMatch = trimmedName.match(/^(OHT\s+N\s*\d+(?:-\d+)?)\b/i);
  if (ohtMatch) {
    return ohtMatch[1].toUpperCase();
  }
  return trimmedName.length <= 12 ? trimmedName : meta.id;
}

/**
 * Selector / table sub-label showing both ID and name/site cleanly:
 * - Named OHT ("OHT N 25 Hanspur"): "OHT-01 · OHT N 25 Hanspur"
 * - Named OHMBR ("OHMBR-01 Besala"): "OHT-03 · OHMBR-01 Besala"
 * - Named OHT ("OHT N07 Khetpaliya"): "OHT-04 · OHT N07 Khetpaliya"
 * - Named OHT ("OHT N08-02 Jodmi"): "OHT-05 · OHT N08-02 Jodmi"
 * - Named OHT ("OHT N14-1 Kundaliya"): "OHT-06 · OHT N14-1 Kundaliya"
 * - Named OHT ("OHT N18 Amarpura"): "OHT-07 · OHT N18 Amarpura"
 * - Named OHT ("OHT N19 Kadikhurd"): "OHT-08 · OHT N19 Kadikhurd"
 * - Named OHT ("OHT N28 Ratanpura"): "OHT-09 · OHT N28 Ratanpura"
 * - Named OHT ("OHT N03 Besla"): "OHT-15 · OHT N03 Besla"
 * - Generic OHT (name === id): "<id> · <siteLabel>"
 */
export function getOhtSelectorLabel(
  meta: Pick<OhtMetadata, 'id' | 'name' | 'siteLabel'>
): string {
  const primary = getOhtPrimaryName(meta);
  if (primary !== meta.id) {
    return `${meta.id} · ${primary}`;
  }
  const site = meta.siteLabel?.trim();
  return site && site !== meta.id ? `${meta.id} · ${site}` : meta.id;
}

/**
 * Secondary descriptive name for selectors/pills when ID is already shown as the badge.
 */
export function getOhtSecondaryLabel(
  meta: Pick<OhtMetadata, 'id' | 'name' | 'siteLabel' | 'zone'>
): string {
  const primary = getOhtPrimaryName(meta);
  if (primary !== meta.id) {
    return primary;
  }
  return meta.siteLabel?.trim() || meta.zone?.trim() || meta.id;
}

/**
 * Formats an OHT's usable capacity in KL when known and positive, otherwise returns `fallback` ("—").
 * Never fabricates a placeholder KL value (e.g. 500 KL) when capacity is pending confirmation (`null`).
 */
export function formatOhtCapacityKl(
  capacityKl: number | null | undefined,
  fallback = '—'
): string {
  if (typeof capacityKl === 'number' && Number.isFinite(capacityKl) && capacityKl > 0) {
    return `${capacityKl} KL`;
  }
  return fallback;
}

export type OhtFlowCapabilityInput =
  | (Pick<OhtMetadata, 'id'> & { hasFlowMeter?: boolean })
  | OhtId
  | string
  | null
  | undefined;

/**
 * Whether an overhead tank / MBR station has a physical inlet flow meter (FT-01 / TT-01).
 * Reads `metadata.hasFlowMeter` when provided by contracts/API, falling back cleanly
 * to `ohtHasFlowMeter` from `@dbl-scada/contracts` (`OHT-03` OHMBR-01 Besala and `OHT-15`
 * OHT N03 Besla carry LT-01 + CL-01 only).
 */
export function isFlowMeterSupported(metaOrId: OhtFlowCapabilityInput): boolean {
  if (!metaOrId) return true;
  if (typeof metaOrId === 'string') {
    const meta = useOhtMetadataStore.getState().byId[metaOrId as OhtId] as
      | (OhtMetadata & { hasFlowMeter?: boolean })
      | undefined;
    if (typeof meta?.hasFlowMeter === 'boolean') {
      return meta.hasFlowMeter;
    }
    return ohtHasFlowMeter(metaOrId as OhtId);
  }
  if (typeof metaOrId.hasFlowMeter === 'boolean') {
    return metaOrId.hasFlowMeter;
  }
  return ohtHasFlowMeter(metaOrId);
}

export interface OhtCoordinates {
  latitude: number;
  longitude: number;
}

export interface OhtLocationInfo extends OhtCoordinates {
  mapsUrl: string;
}

export type OhtLocationInput =
  | (Pick<OhtMetadata, 'id'> & {
      name?: string;
      siteLabel?: string;
      latitude?: number | null;
      longitude?: number | null;
    })
  | OhtId
  | string
  | null
  | undefined;

/**
 * Known field GPS coordinates for commissioned stations (OHT-01..OHT-26);
 * newer stations are read dynamically from CONFIGURED_OHTS / API.
 * Acts as fallback until contracts/API populate `latitude` and `longitude` directly.
 */
const FALLBACK_OHT_COORDINATES: Readonly<Partial<Record<string, OhtCoordinates>>> = {
  'OHT-01': { latitude: 24.447765, longitude: 75.189505 },
  'OHT-02': { latitude: 23.25825, longitude: 75.686362 },
  'OHT-03': { latitude: 24.54385, longitude: 75.477632 },
  'OHT-04': { latitude: 24.495926, longitude: 75.403064 },
  'OHT-05': { latitude: 24.440528, longitude: 75.429021 },
  'OHT-06': { latitude: 24.470427, longitude: 75.334413 },
  'OHT-07': { latitude: 24.485062, longitude: 75.308991 },
  'OHT-08': { latitude: 24.485064, longitude: 75.308989 },
  'OHT-09': { latitude: 24.38261, longitude: 75.24094 },
  'OHT-10': { latitude: 24.4977, longitude: 75.378623 },
  'OHT-11': { latitude: 24.381757, longitude: 75.394026 },
  'OHT-12': { latitude: 24.518598, longitude: 75.451432 },
  'OHT-13': { latitude: 24.375362, longitude: 75.217628 },
  'OHT-14': { latitude: 24.583075, longitude: 75.409798 },
  'OHT-15': { latitude: 24.552636, longitude: 75.452498 },
  'OHT-16': { latitude: 24.437802, longitude: 75.355 },
  'OHT-17': { latitude: 24.389512, longitude: 75.388214 },
  'OHT-18': { latitude: 24.45327, longitude: 75.35654 },
  'OHT-19': { latitude: 24.347082, longitude: 75.05651 },
  'OHT-20': { latitude: 24.461282, longitude: 74.972202 },
  'OHT-21': { latitude: 24.475214, longitude: 74.979919 },
  'OHT-22': { latitude: 24.459778, longitude: 74.94631 },
  'OHT-23': { latitude: 24.4598, longitude: 74.94595 },
  'OHT-24': { latitude: 24.573347, longitude: 75.098884 },
  'OHT-25': { latitude: 24.408064, longitude: 75.327239 },
  'OHT-26': { latitude: 24.407853, longitude: 75.372022 },
};

function isValidCoordinatePair(
  latitude: unknown,
  longitude: unknown
): latitude is number {
  return (
    typeof latitude === 'number' &&
    Number.isFinite(latitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    typeof longitude === 'number' &&
    Number.isFinite(longitude) &&
    longitude >= -180 &&
    longitude <= 180
  );
}

/**
 * Builds the canonical Google Maps search URL for a latitude/longitude pair.
 */
export function buildGoogleMapsLocationUrl(latitude: number, longitude: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
}

/**
 * Resolves GPS coordinates and Google Maps URL for an OHT metadata object or ID.
 * Returns `null` when coordinates are missing or explicitly suppressed.
 */
export function getOhtLocationInfo(metaOrId: OhtLocationInput): OhtLocationInfo | null {
  if (!metaOrId) return null;

  if (typeof metaOrId !== 'string') {
    if (metaOrId.latitude === null || metaOrId.longitude === null) {
      return null;
    }
    if (
      metaOrId.latitude !== undefined &&
      metaOrId.longitude !== undefined &&
      isValidCoordinatePair(metaOrId.latitude, metaOrId.longitude) &&
      typeof metaOrId.longitude === 'number'
    ) {
      return {
        latitude: metaOrId.latitude,
        longitude: metaOrId.longitude,
        mapsUrl: buildGoogleMapsLocationUrl(metaOrId.latitude, metaOrId.longitude),
      };
    }
  }

  const ohtId = (typeof metaOrId === 'string' ? metaOrId : metaOrId.id) as OhtId;
  const storeState = useOhtMetadataStore.getState();
  const storeMeta = storeState.byId[ohtId] as
    | (OhtMetadata & { latitude?: number | null; longitude?: number | null })
    | undefined;

  if (storeMeta) {
    if (
      isValidCoordinatePair(storeMeta.latitude, storeMeta.longitude) &&
      typeof storeMeta.longitude === 'number'
    ) {
      return {
        latitude: storeMeta.latitude,
        longitude: storeMeta.longitude,
        mapsUrl: buildGoogleMapsLocationUrl(storeMeta.latitude, storeMeta.longitude),
      };
    }
    if (
      storeState.loadedFromApi &&
      (storeMeta.latitude === null || storeMeta.longitude === null)
    ) {
      return null;
    }
  }

  const fallback = FALLBACK_OHT_COORDINATES[ohtId];
  if (!fallback) return null;

  return {
    latitude: fallback.latitude,
    longitude: fallback.longitude,
    mapsUrl: buildGoogleMapsLocationUrl(fallback.latitude, fallback.longitude),
  };
}
