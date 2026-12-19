import type { LotCreateRequest } from '../types/shelfzero';

const KEY = 'shelfzero_offline_harvest_drafts';

/** A harvest written down without internet. It waits on this phone until it can be saved. */
export type HarvestDraft = LotCreateRequest & { draft_id: string; created_at: string };

export function readDrafts(farmerId?: string): HarvestDraft[] {
  try {
    const rows = JSON.parse(window.localStorage.getItem(KEY) ?? '[]') as HarvestDraft[];
    return farmerId ? rows.filter((d) => !d.farmer_id || d.farmer_id === farmerId) : rows;
  } catch {
    return [];
  }
}

function write(rows: HarvestDraft[]): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(rows));
    return true;
  } catch {
    return false;
  }
}

export const addDraft = (payload: LotCreateRequest): boolean =>
  write([{ ...payload, draft_id: `DRF-${Date.now().toString(36)}`, created_at: new Date().toISOString() }, ...readDrafts()]);

export const dropDraft = (id: string): boolean => write(readDrafts().filter((d) => d.draft_id !== id));

/** True when the problem is the internet, not the harvest itself. */
export const isOffline = (err: unknown): boolean => !navigator.onLine || err instanceof TypeError;
