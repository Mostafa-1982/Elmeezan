import type { BoqItem, BoqSourceBox } from '../types/boq';

const MANUAL_BOXES_STORAGE_KEY = 'almeezan_manual_source_boxes_v1';

export function buildManualBoxItemKey(
  item: Pick<BoqItem, 'canonicalKey' | 'code' | 'id'>
): string {
  const key = (item.canonicalKey || '').trim();
  const code = (item.code || '').trim();
  if (key && !key.startsWith('placeholder_section_')) {
    return `${key}::${code}`;
  }
  return item.id;
}

function readAllManualBoxesMap(): Record<string, BoqSourceBox[]> {
  try {
    const raw = localStorage.getItem(MANUAL_BOXES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, BoqSourceBox[]>;
  } catch {
    return {};
  }
}

function writeAllManualBoxesMap(map: Record<string, BoqSourceBox[]>): void {
  try {
    localStorage.setItem(MANUAL_BOXES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export function getManualSourceBoxesForItem(
  item: Pick<BoqItem, 'canonicalKey' | 'code' | 'id'>
): BoqSourceBox[] {
  const map = readAllManualBoxesMap();
  const storageKey = buildManualBoxItemKey(item);
  const list = map[storageKey];
  if (!Array.isArray(list)) return [];
  return list.map((b) => ({ ...b, isManual: true }));
}

export function saveManualSourceBoxForItem(
  item: Pick<BoqItem, 'canonicalKey' | 'code' | 'id'>,
  box: BoqSourceBox
): void {
  const map = readAllManualBoxesMap();
  const storageKey = buildManualBoxItemKey(item);
  const existing = Array.isArray(map[storageKey]) ? map[storageKey] : [];
  const nextBox: BoqSourceBox = {
    ...box,
    id:
      box.id ||
      `manual_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    isManual: true,
  };
  map[storageKey] = [...existing, nextBox];
  writeAllManualBoxesMap(map);
}

export function deleteManualSourceBoxForItem(
  item: Pick<BoqItem, 'canonicalKey' | 'code' | 'id'>,
  boxId: string
): void {
  const map = readAllManualBoxesMap();
  const storageKey = buildManualBoxItemKey(item);
  const existing = Array.isArray(map[storageKey]) ? map[storageKey] : [];
  const filtered = existing.filter((b) => b.id !== boxId);
  if (filtered.length === 0) {
    delete map[storageKey];
  } else {
    map[storageKey] = filtered;
  }
  writeAllManualBoxesMap(map);
}

export function clearAllManualSourceBoxes(): void {
  try {
    localStorage.removeItem(MANUAL_BOXES_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function hydrateManualBoxesIntoItems(items: BoqItem[]): BoqItem[] {
  const map = readAllManualBoxesMap();
  if (Object.keys(map).length === 0) return items;

  return items.map((item) => {
    const manualBoxes = map[buildManualBoxItemKey(item)];
    if (!Array.isArray(manualBoxes) || manualBoxes.length === 0) {
      return item;
    }
    const existingIds = new Set(item.sourceBoxes.map((b) => b.id).filter(Boolean));
    const merged = [...item.sourceBoxes];
    for (const mb of manualBoxes) {
      const normalizedMb: BoqSourceBox = { ...mb, isManual: true };
      if (normalizedMb.id && existingIds.has(normalizedMb.id)) continue;
      merged.push(normalizedMb);
    }
    return {
      ...item,
      sourceBoxes: merged,
    };
  });
}
