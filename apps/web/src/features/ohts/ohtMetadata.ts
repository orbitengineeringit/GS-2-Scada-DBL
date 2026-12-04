import { create } from 'zustand';
import {
  CONFIGURED_OHTS,
  OhtMetadataSchema,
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
    const res = await apiFetch('/api/v1/ohts');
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
 * Returns configured project name when distinct from ID (e.g. "OHT N 25 Hanspur", "OHT N03-01 Khimla", "OHT N07 Khetpaliya", "OHT N08-02 Jodmi", "OHT N14-1 Kundaliya"),
 * otherwise returns the canonical OHT ID ("OHT-07" .. "OHT-12").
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
 * Named OHTs display their full name; generic OHTs display "OHT-07 — <siteLabel>".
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
 * "OHT N14-1 Kundaliya" -> "OHT N14-1"),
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
  return trimmedName.length <= 12 ? trimmedName : meta.id;
}

/**
 * Selector / table sub-label showing both ID and name/site cleanly:
 * - Named OHT ("OHT N 25 Hanspur"): "OHT-01 · OHT N 25 Hanspur"
 * - Named OHMBR ("OHMBR-01 Besala"): "OHT-03 · OHMBR-01 Besala"
 * - Named OHT ("OHT N07 Khetpaliya"): "OHT-04 · OHT N07 Khetpaliya"
 * - Named OHT ("OHT N08-02 Jodmi"): "OHT-05 · OHT N08-02 Jodmi"
 * - Named OHT ("OHT N14-1 Kundaliya"): "OHT-06 · OHT N14-1 Kundaliya"
 * - Generic OHT ("OHT-07"): "OHT-07 · <siteLabel>"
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

export type OhtFlowCapabilityInput =
  | (Pick<OhtMetadata, 'id'> & { hasFlowMeter?: boolean })
  | OhtId
  | string
  | null
  | undefined;

/**
 * Whether an overhead tank / MBR station has a physical inlet flow meter (FT-01 / TT-01).
 * Reads `metadata.hasFlowMeter` when provided by contracts/API, falling back cleanly
 * to `id !== 'OHT-03'` (`OHMBR-01 Besala`, which carries LT-01 + CL-01 only).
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
    return metaOrId !== 'OHT-03';
  }
  if (typeof metaOrId.hasFlowMeter === 'boolean') {
    return metaOrId.hasFlowMeter;
  }
  return metaOrId.id !== 'OHT-03';
}
