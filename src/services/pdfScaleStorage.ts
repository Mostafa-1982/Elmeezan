export interface SavedScaleEntry {
  id: string;
  label: string;
  pageWidthMeters: number;
  knownMeters: number;
  calibrationLine: [[number, number], [number, number]];
  isDetail?: boolean;
  updatedAt: number;
}

export interface PageScaleProfile {
  mainScale: SavedScaleEntry | null;
  detailScales: SavedScaleEntry[];
  activeScaleId: string;
}

const PDF_SCALE_STORAGE_KEY = 'almeezan_pdf_scales_v1';

export function buildPdfPageKey(fileName: string, page: number): string {
  return `${(fileName || 'drawing.pdf').trim()}::${Math.max(1, Math.round(page || 1))}`;
}

function readAllScaleProfiles(): Record<string, PageScaleProfile> {
  try {
    const raw = localStorage.getItem(PDF_SCALE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, PageScaleProfile>;
  } catch {
    return {};
  }
}

function writeAllScaleProfiles(map: Record<string, PageScaleProfile>): void {
  try {
    localStorage.setItem(PDF_SCALE_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota limits
  }
}

export function getPageScaleProfile(
  fileName: string,
  page: number
): PageScaleProfile {
  const all = readAllScaleProfiles();
  const key = buildPdfPageKey(fileName, page);
  const existing = all[key];
  if (!existing || typeof existing !== 'object') {
    return { mainScale: null, detailScales: [], activeScaleId: 'main' };
  }
  return {
    mainScale: existing.mainScale || null,
    detailScales: Array.isArray(existing.detailScales)
      ? existing.detailScales
      : [],
    activeScaleId: existing.activeScaleId || 'main',
  };
}

export function saveMainScaleForPage(
  fileName: string,
  page: number,
  entry: Omit<SavedScaleEntry, 'id' | 'updatedAt' | 'isDetail'>
): PageScaleProfile {
  const all = readAllScaleProfiles();
  const key = buildPdfPageKey(fileName, page);
  const current = getPageScaleProfile(fileName, page);
  const updated: PageScaleProfile = {
    ...current,
    mainScale: {
      ...entry,
      id: 'main',
      isDetail: false,
      updatedAt: Date.now(),
    },
    activeScaleId: 'main',
  };
  all[key] = updated;
  writeAllScaleProfiles(all);
  return updated;
}

export function addDetailScaleForPage(
  fileName: string,
  page: number,
  entry: Omit<SavedScaleEntry, 'id' | 'updatedAt' | 'isDetail'>
): PageScaleProfile {
  const all = readAllScaleProfiles();
  const key = buildPdfPageKey(fileName, page);
  const current = getPageScaleProfile(fileName, page);
  const id = `detail_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
  const nextEntry: SavedScaleEntry = {
    ...entry,
    id,
    isDetail: true,
    updatedAt: Date.now(),
  };
  const updated: PageScaleProfile = {
    ...current,
    detailScales: [...current.detailScales, nextEntry],
    activeScaleId: id,
  };
  all[key] = updated;
  writeAllScaleProfiles(all);
  return updated;
}

export function setActiveScaleIdForPage(
  fileName: string,
  page: number,
  scaleId: string
): PageScaleProfile {
  const all = readAllScaleProfiles();
  const key = buildPdfPageKey(fileName, page);
  const current = getPageScaleProfile(fileName, page);
  const updated: PageScaleProfile = {
    ...current,
    activeScaleId: scaleId,
  };
  all[key] = updated;
  writeAllScaleProfiles(all);
  return updated;
}

export function deleteDetailScaleForPage(
  fileName: string,
  page: number,
  scaleId: string
): PageScaleProfile {
  const all = readAllScaleProfiles();
  const key = buildPdfPageKey(fileName, page);
  const current = getPageScaleProfile(fileName, page);
  const remaining = current.detailScales.filter((d) => d.id !== scaleId);
  const updated: PageScaleProfile = {
    ...current,
    detailScales: remaining,
    activeScaleId:
      current.activeScaleId === scaleId ? 'main' : current.activeScaleId,
  };
  all[key] = updated;
  writeAllScaleProfiles(all);
  return updated;
}

export function resolveActiveScaleEntry(
  profile: PageScaleProfile
): SavedScaleEntry | null {
  if (profile.activeScaleId !== 'main') {
    const detail = profile.detailScales.find(
      (d) => d.id === profile.activeScaleId
    );
    if (detail) return detail;
  }
  return profile.mainScale;
}
