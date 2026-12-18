import * as THREE from 'three';
import { normalizeSnCode } from '../data/referenceCatalog';
import type { BoqItem, BoqSourceBox, BoqZoneKey } from '../types/boq';

export type BimLayerGroup =
  | 'footings'
  | 'neck_columns'
  | 'tie_beams'
  | 'ground_floor'
  | 'columns'
  | 'beams'
  | 'slabs_parapet'
  | 'masonry'
  | 'boundary_gates'
  | 'other';

export interface BimMeshMetadata {
  boqItemId: string;
  categoryId: string;
  code: string;
  nameAr: string;
  nameEn: string;
  unit: string;
  quantity: number;
  lineTotal: number;
  responsibility: 'priced' | 'by_owner';
  phase: number;
  baseColorHex: number;
  baseOpacity: number;
  layerGroup: BimLayerGroup;
  zone: BoqZoneKey;
}

export interface GeneratedBimScene {
  group: THREE.Group;
  interactiveMeshes: THREE.Mesh[];
  dispose: () => void;
}

export const ZONE_BIM_COLORS: Record<BoqZoneKey, number> = {
  mainBuilding: 0x22d3ee,
  annexes: 0xf59b0b,
  boundaryWall: 0x10b981,
};

const ZONE_ACCENT_COLORS: Record<BoqZoneKey, number> = {
  mainBuilding: 0x0ea5e9,
  annexes: 0xd97706,
  boundaryWall: 0x059669,
};

export function resolveSnBimLayerGroup(
  code?: string,
  canonicalKey?: string
): BimLayerGroup {
  const sn = normalizeSnCode(code);
  const key = (canonicalKey || '').toLowerCase();

  if (
    sn === '4.2' ||
    sn === '4.3' ||
    key === '04_pcc_footings' ||
    key === '04_rcc_footings'
  ) {
    return 'footings';
  }
  if (sn === '4.5' || key === '04_neck_columns') {
    return 'neck_columns';
  }
  if (sn === '4.6' || key === '04_tie_beams') {
    return 'tie_beams';
  }
  if (sn === '4.9' || key === '04_brc_ground_floor') {
    return 'ground_floor';
  }
  if (sn === '5.1' || key === '05_columns') {
    return 'columns';
  }
  if (sn === '5.2' || key === '05_beams') {
    return 'beams';
  }
  if (
    sn === '5.3' ||
    sn === '5.4' ||
    key === '05_slabs' ||
    key === '05_parapet_wall'
  ) {
    return 'slabs_parapet';
  }
  if (
    sn === '6.1' ||
    sn === '6.2' ||
    sn === '6.3' ||
    sn === '6.4' ||
    key.startsWith('06_')
  ) {
    return 'masonry';
  }
  if (
    sn === '16.6' ||
    sn === '16.7' ||
    sn === '16.8' ||
    key === '16_compound_boundary_wall' ||
    key === '16_passenger_gate' ||
    key === '16_main_gate' ||
    key === 'shared_boundary_wall'
  ) {
    return 'boundary_gates';
  }

  return 'other';
}

export function getPhaseForCategory(categoryId: string): number {
  switch (categoryId) {
    case '01':
    case '02':
    case '03':
    case '04':
      return 1;
    case '05':
      return 2;
    case '06':
    case '08':
    case '09':
      return 3;
    case '07':
    case '10':
    case '11':
    case '12':
    case '13':
    case '14':
    case '15':
      return 4;
    case '16':
    default:
      return 5;
  }
}

export function getCostColorHex(
  item: BoqItem,
  maxLineTotal: number
): number {
  if (item.responsibility === 'by_owner') {
    return 0x64748b;
  }
  const total = item.quantity * item.unitPrice;
  const ratio = maxLineTotal > 0 ? total / maxLineTotal : 0;
  if (ratio >= 0.45) return 0xc59b4e;
  if (ratio >= 0.15) return 0x38bdf8;
  return 0x2dd4bf;
}

function getZoneQty(item: BoqItem, zone: BoqZoneKey): number {
  const explicit = item.zones?.[zone] ?? 0;
  if (explicit > 0) return explicit;
  const sumExplicit =
    (item.zones?.mainBuilding ?? 0) +
    (item.zones?.annexes ?? 0) +
    (item.zones?.boundaryWall ?? 0);
  if (sumExplicit <= 0 && item.quantity > 0) {
    const sn = normalizeSnCode(item.code);
    if (
      (sn === '16.6' || sn === '16.7' || sn === '16.8') &&
      zone === 'boundaryWall'
    ) {
      return item.quantity;
    }
    if (zone === 'mainBuilding' && sn !== '16.6' && sn !== '16.7' && sn !== '16.8') {
      return item.quantity;
    }
  }
  return 0;
}

function getLayerElevationSpec(item: BoqItem): {
  baseY: number;
  height: number;
  thickness: number;
  opacity: number;
  roughness: number;
  metalness: number;
} {
  const layer = resolveSnBimLayerGroup(item.code, item.canonicalKey);
  switch (layer) {
    case 'footings':
      return {
        baseY: 0.02,
        height: 0.34,
        thickness: 0.8,
        opacity: 1,
        roughness: 0.88,
        metalness: 0.08,
      };
    case 'neck_columns':
      return {
        baseY: 0.36,
        height: 0.42,
        thickness: 0.35,
        opacity: 1,
        roughness: 0.78,
        metalness: 0.12,
      };
    case 'tie_beams':
      return {
        baseY: 0.56,
        height: 0.32,
        thickness: 0.28,
        opacity: 1,
        roughness: 0.82,
        metalness: 0.1,
      };
    case 'ground_floor':
      return {
        baseY: 0.76,
        height: 0.16,
        thickness: 0.3,
        opacity: 1,
        roughness: 0.86,
        metalness: 0.06,
      };
    case 'columns':
      return {
        baseY: 0.92,
        height: 3.1,
        thickness: 0.34,
        opacity: 1,
        roughness: 0.45,
        metalness: 0.35,
      };
    case 'beams':
      return {
        baseY: 3.68,
        height: 0.34,
        thickness: 0.26,
        opacity: 1,
        roughness: 0.55,
        metalness: 0.25,
      };
    case 'slabs_parapet':
      return normalizeSnCode(item.code) === '5.4'
        ? {
            baseY: 4.24,
            height: 0.85,
            thickness: 0.22,
            opacity: 0.95,
            roughness: 0.72,
            metalness: 0.1,
          }
        : {
            baseY: 4.02,
            height: 0.22,
            thickness: 0.26,
            opacity: 0.88,
            roughness: 0.76,
            metalness: 0.12,
          };
    case 'masonry':
      return {
        baseY: 0.92,
        height: 2.85,
        thickness: 0.22,
        opacity: 0.76,
        roughness: 0.8,
        metalness: 0.04,
      };
    case 'boundary_gates':
      return normalizeSnCode(item.code) === '16.6'
        ? {
            baseY: 0.1,
            height: 2.35,
            thickness: 0.28,
            opacity: 0.92,
            roughness: 0.78,
            metalness: 0.06,
          }
        : {
            baseY: 0.15,
            height: 2.3,
            thickness: 0.16,
            opacity: 1,
            roughness: 0.28,
            metalness: 0.82,
          };
    default:
      if (item.categoryId === '02') {
        return {
          baseY: 0.0,
          height: 0.12,
          thickness: 0.4,
          opacity: 0.65,
          roughness: 0.95,
          metalness: 0.02,
        };
      }
      if (item.categoryId === '08') {
        return {
          baseY: 4.26,
          height: 0.09,
          thickness: 0.24,
          opacity: 0.85,
          roughness: 0.35,
          metalness: 0.2,
        };
      }
      if (item.categoryId === '09' || item.categoryId === '10') {
        return {
          baseY: 1.5,
          height: 1.75,
          thickness: 0.16,
          opacity: 0.62,
          roughness: 0.15,
          metalness: 0.35,
        };
      }
      if (item.categoryId === '07') {
        return {
          baseY: 0.93,
          height: 0.08,
          thickness: 0.2,
          opacity: 0.9,
          roughness: 0.4,
          metalness: 0.1,
        };
      }
      return {
        baseY: 0.05,
        height: 0.65,
        thickness: 0.3,
        opacity: 0.92,
        roughness: 0.5,
        metalness: 0.35,
      };
  }
}

function hasExplicitRenderableShape(sb: BoqSourceBox): boolean {
  if (sb.shapeType === 'polygon' && (sb.points?.length ?? 0) >= 3) return true;
  if (sb.shapeType === 'polyline' && (sb.points?.length ?? 0) >= 2) return true;
  if (sb.shapeType === 'points' && (sb.points?.length ?? 0) >= 1) return true;
  if (sb.box && sb.box.length === 4) {
    const [ymin, xmin, ymax, xmax] = sb.box;
    const h = Math.abs(ymax - ymin);
    const w = Math.abs(xmax - xmin);
    if (w >= 28 && h >= 28 && w <= 860 && h <= 860) {
      return true;
    }
  }
  return false;
}

/**
 * Pure Data-Driven 3D/4D/5D BIM Model Synthesizer (Zero Fixed Templates).
 * - Starts empty when all BOQ quantities === 0.
 * - Never renders items with quantity === 0.
 * - Extrudes real `sourceBoxes` (polygon/polyline/points/footprints) directly when present.
 * - Synthesizes remaining active BOQ items proportionally per active zone
 *   (mainBuilding #22D3EE, annexes #F59E0B, boundaryWall #10B981) without fixed villa/warehouse presets.
 */
export function buildDynamicBimModel(
  items: BoqItem[],
  isSoftwareGl: boolean
): GeneratedBimScene {
  const group = new THREE.Group();
  const interactiveMeshes: THREE.Mesh[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const activeItems = items.filter((item) => item.quantity > 0);
  if (activeItems.length === 0) {
    return {
      group,
      interactiveMeshes,
      dispose: () => {},
    };
  }

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  const createTrackedMat = (
    colorHex: number,
    opts: { roughness?: number; metalness?: number; opacity?: number } = {}
  ): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: opts.roughness ?? 0.65,
      metalness: opts.metalness ?? 0.15,
      transparent: opts.opacity !== undefined && opts.opacity < 1,
      opacity: opts.opacity ?? 1,
    });
    materials.push(m);
    return m;
  };

  const registerMesh = (
    mesh: THREE.Mesh,
    item: BoqItem,
    baseColorHex: number,
    zone: BoqZoneKey,
    phaseOverride?: number,
    layerOverride?: BimLayerGroup
  ) => {
    const phase = phaseOverride ?? getPhaseForCategory(item.categoryId);
    const lineTotal =
      item.responsibility === 'by_owner' ? 0 : item.quantity * item.unitPrice;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    const baseOpacity = mat?.opacity ?? 1;
    const layerGroup =
      layerOverride ?? resolveSnBimLayerGroup(item.code, item.canonicalKey);
    const meta: BimMeshMetadata = {
      boqItemId: item.id,
      categoryId: item.categoryId,
      code: item.code,
      nameAr: item.nameAr,
      nameEn: item.nameEn,
      unit: item.unit,
      quantity: item.quantity,
      lineTotal,
      responsibility: item.responsibility,
      phase,
      baseColorHex,
      baseOpacity,
      layerGroup,
      zone,
    };
    mesh.userData = meta;
    mesh.castShadow = !isSoftwareGl;
    mesh.receiveShadow = !isSoftwareGl;
    group.add(mesh);
    interactiveMeshes.push(mesh);
  };

  // Track which item-zone pairs were built from explicit drawing coordinates
  const renderedExplicitKeys = new Set<string>();

  // 1. Collect explicit geometry boxes/polygons across active items
  const explicitEntries: Array<{ item: BoqItem; sb: BoqSourceBox }> = [];
  let minX = 1000;
  let maxX = 0;
  let minY = 1000;
  let maxY = 0;

  for (const item of activeItems) {
    for (const sb of item.sourceBoxes || []) {
      if (!hasExplicitRenderableShape(sb)) continue;
      explicitEntries.push({ item, sb });
      if (sb.points && sb.points.length > 0) {
        for (const [px, py] of sb.points) {
          minX = Math.min(minX, px);
          maxX = Math.max(maxX, px);
          minY = Math.min(minY, py);
          maxY = Math.max(maxY, py);
        }
      } else if (sb.box && sb.box.length === 4) {
        const [ymin, xmin, ymax, xmax] = sb.box;
        minX = Math.min(minX, xmin, xmax);
        maxX = Math.max(maxX, xmin, xmax);
        minY = Math.min(minY, ymin, ymax);
        maxY = Math.max(maxY, ymin, ymax);
      }
    }
  }

  if (explicitEntries.length > 0 && maxX > minX && maxY > minY) {
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const spanNorm = Math.max(maxX - minX, maxY - minY, 220);
    const scaleM = THREE.MathUtils.clamp(24 / spanNorm, 0.018, 0.055);
    const toWorld = (nx: number, ny: number): [number, number] => [
      (nx - cx) * scaleM,
      (ny - cy) * scaleM,
    ];

    for (const { item, sb } of explicitEntries) {
      const zone: BoqZoneKey = sb.zone || 'mainBuilding';
      const spec = getLayerElevationSpec(item);
      const colorHex = ZONE_BIM_COLORS[zone];
      renderedExplicitKeys.add(`${item.id}:${zone}`);

      if (sb.shapeType === 'polygon' && sb.points && sb.points.length >= 3) {
        const worldPts = sb.points.map(([px, py]) => toWorld(px, py));
        const shape = new THREE.Shape();
        worldPts.forEach(([wx, wz], idx) => {
          // Because rotateX(-PI/2) maps 2D shape Y -> -3D Z
          if (idx === 0) shape.moveTo(wx, -wz);
          else shape.lineTo(wx, -wz);
        });
        shape.closePath();

        if (sb.cutouts && sb.cutouts.length > 0) {
          for (const hole of sb.cutouts) {
            if (hole.length < 3) continue;
            const holePath = new THREE.Path();
            hole.forEach(([hx, hy], idx) => {
              const [wx, wz] = toWorld(hx, hy);
              if (idx === 0) holePath.moveTo(wx, -wz);
              else holePath.lineTo(wx, -wz);
            });
            holePath.closePath();
            shape.holes.push(holePath);
          }
        }

        const extrudeDepth = sb.factorMeters && sb.factorMeters > 0
          ? THREE.MathUtils.clamp(sb.factorMeters, 0.14, 4.2)
          : spec.height;
        const geo = trackGeo(
          new THREE.ExtrudeGeometry(shape, {
            depth: extrudeDepth,
            bevelEnabled: false,
          })
        );
        geo.rotateX(-Math.PI / 2);
        geo.computeVertexNormals();
        const mat = createTrackedMat(colorHex, {
          roughness: spec.roughness,
          metalness: spec.metalness,
          opacity: spec.opacity,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(0, spec.baseY, 0);
        registerMesh(mesh, item, colorHex, zone);
      } else if (
        sb.shapeType === 'polyline' &&
        sb.points &&
        sb.points.length >= 2
      ) {
        const segH = sb.factorMeters && sb.factorMeters > 0
          ? THREE.MathUtils.clamp(sb.factorMeters, 0.25, 4.0)
          : spec.height;
        for (let i = 0; i < sb.points.length - 1; i++) {
          const [x1, z1] = toWorld(sb.points[i][0], sb.points[i][1]);
          const [x2, z2] = toWorld(sb.points[i + 1][0], sb.points[i + 1][1]);
          const segLen = Math.hypot(x2 - x1, z2 - z1);
          if (segLen < 0.08) continue;
          const geo = trackGeo(
            new THREE.BoxGeometry(segLen, segH, spec.thickness)
          );
          const mat = createTrackedMat(colorHex, {
            roughness: spec.roughness,
            metalness: spec.metalness,
            opacity: spec.opacity,
          });
          const mesh = new THREE.Mesh(geo, mat);
          mesh.position.set((x1 + x2) / 2, spec.baseY + segH / 2, (z1 + z2) / 2);
          mesh.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
          registerMesh(mesh, item, colorHex, zone);
        }
      } else if (sb.shapeType === 'points' && sb.points && sb.points.length > 0) {
        const ptGeo = trackGeo(
          new THREE.CylinderGeometry(0.28, 0.34, Math.max(spec.height, 0.45), 14)
        );
        for (const [px, py] of sb.points) {
          const [wx, wz] = toWorld(px, py);
          const mat = createTrackedMat(colorHex, {
            roughness: 0.35,
            metalness: 0.55,
          });
          const mesh = new THREE.Mesh(ptGeo, mat);
          mesh.position.set(wx, spec.baseY + Math.max(spec.height, 0.45) / 2, wz);
          registerMesh(mesh, item, colorHex, zone);
        }
      } else if (sb.box && sb.box.length === 4) {
        const [ymin, xmin, ymax, xmax] = sb.box;
        const [wx1, wz1] = toWorld(xmin, ymin);
        const [wx2, wz2] = toWorld(xmax, ymax);
        const wM = Math.max(Math.abs(wx2 - wx1), 0.35);
        const dM = Math.max(Math.abs(wz2 - wz1), 0.35);
        const geo = trackGeo(new THREE.BoxGeometry(wM, spec.height, dM));
        const mat = createTrackedMat(colorHex, {
          roughness: spec.roughness,
          metalness: spec.metalness,
          opacity: spec.opacity,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set((wx1 + wx2) / 2, spec.baseY + spec.height / 2, (wz1 + wz2) / 2);
        registerMesh(mesh, item, colorHex, zone);
      }
    }
  }

  // 2. Helper to resolve active unrendered items per zone
  const getUnrenderedZoneItems = (zone: BoqZoneKey) =>
    activeItems.filter(
      (item) =>
        getZoneQty(item, zone) > 0 && !renderedExplicitKeys.has(`${item.id}:${zone}`)
    );

  const mainItems = getUnrenderedZoneItems('mainBuilding');
  const annexItems = getUnrenderedZoneItems('annexes');
  const boundaryItems = getUnrenderedZoneItems('boundaryWall');

  const pickFromList = (
    list: BoqItem[],
    snList: string[],
    catIds: string[] = [],
    keywords: string[] = []
  ): BoqItem | null => {
    for (const it of list) {
      if (snList.includes(normalizeSnCode(it.code))) return it;
    }
    if (keywords.length > 0) {
      for (const it of list) {
        const txt = `${it.nameEn} ${it.nameAr} ${it.canonicalKey}`.toLowerCase();
        if (keywords.some((kw) => txt.includes(kw))) return it;
      }
    }
    for (const cid of catIds) {
      const match = list.find((it) => it.categoryId === cid);
      if (match) return match;
    }
    return null;
  };

  // Detect whether structural roof in data is RCC Slab (5.3 > 0) vs Steel Truss/Portal
  const rccSlabGlobal = activeItems.find(
    (it) => normalizeSnCode(it.code) === '5.3' && it.quantity > 0
  );
  const hasSteelRoofSignal = activeItems.some((it) => {
    const txt = `${it.nameEn} ${it.nameAr} ${it.dimensionFormula || ''}`.toLowerCase();
    return (
      txt.includes('steel') ||
      txt.includes('portal') ||
      txt.includes('truss') ||
      txt.includes('shed') ||
      txt.includes('metal roof') ||
      txt.includes('جمالون') ||
      txt.includes('هيكل معدني') ||
      txt.includes('صاج')
    );
  });

  // Synthesize an architectural/structural zone block solely from its active items & quantities
  const buildZoneStructure = (
    zone: 'mainBuilding' | 'annexes',
    zoneItems: BoqItem[],
    centerX: number,
    centerZ: number,
    isSecondaryZone: boolean
  ) => {
    if (zoneItems.length === 0) return { halfW: 0, halfD: 0 };

    const zoneColor = ZONE_BIM_COLORS[zone];
    const accentColor = ZONE_ACCENT_COLORS[zone];

    const earthItem = pickFromList(zoneItems, ['2.1', '2.2'], ['02'], ['excavation', 'حفر']);
    const footingsItem = pickFromList(zoneItems, ['4.3', '4.2'], [], ['footing', 'قواعد']);
    const neckColItem = pickFromList(zoneItems, ['4.5'], [], ['neck', 'رقاب']);
    const tieBeamItem = pickFromList(zoneItems, ['4.6'], [], ['tie beam', 'شداد']);
    const groundSlabItem = pickFromList(zoneItems, ['4.9', '4.4'], [], ['brc', 'ground floor']);
    const columnsItem = pickFromList(zoneItems, ['5.1'], [], ['column', 'أعمدة']);
    const beamsItem = pickFromList(zoneItems, ['5.2'], [], ['beam', 'جسور']);
    const slabsItem = pickFromList(zoneItems, ['5.3'], [], ['slab', 'أسقف']);
    const parapetItem = pickFromList(zoneItems, ['5.4'], [], ['parapet', 'دروة']);
    const masonryItem = pickFromList(
      zoneItems,
      ['6.1', '6.2', '6.3', '6.4'],
      ['06'],
      ['block', 'طابوق']
    );
    const waterproofItem = pickFromList(zoneItems, [], ['08'], ['waterproof', 'عزل']);
    const finishesItem = pickFromList(zoneItems, [], ['07'], ['tile', 'marble', 'plaster']);
    const openingsItem = pickFromList(zoneItems, [], ['09', '10'], ['door', 'window', 'aluminum']);
    const hvacItem = pickFromList(zoneItems, [], ['15'], ['hvac', 'ac', 'تكييف']);
    const mepItem = pickFromList(zoneItems, [], ['11', '12', '13', '14'], ['electrical', 'plumbing', 'tank']);

    // Estimate footprint strictly from extracted area/volume quantities
    const areaSignal =
      (groundSlabItem ? getZoneQty(groundSlabItem, zone) : 0) ||
      (earthItem?.extractedAreaSqm ?? 0) ||
      (waterproofItem ? getZoneQty(waterproofItem, zone) : 0) ||
      (slabsItem ? getZoneQty(slabsItem, zone) * 4.5 : 0) ||
      (finishesItem ? getZoneQty(finishesItem, zone) : 0) ||
      (earthItem ? getZoneQty(earthItem, zone) / 1.5 : 0);

    const clampedArea = isSecondaryZone
      ? THREE.MathUtils.clamp(areaSignal || 24, 12, 52)
      : THREE.MathUtils.clamp(areaSignal || 72, 26, 175);

    const aspect = isSecondaryZone ? 1.25 : 1.32;
    const width = Math.sqrt(clampedArea * aspect);
    const depth = clampedArea / width;
    const halfW = width / 2;
    const halfD = depth / 2;

    const slabQty = slabsItem ? getZoneQty(slabsItem, zone) : 0;
    const colQty = columnsItem ? getZoneQty(columnsItem, zone) : 0;
    const masonryQty = masonryItem ? getZoneQty(masonryItem, zone) : 0;
    const hasTwoFloors =
      !isSecondaryZone &&
      ((slabQty > 0 && slabQty * 4.5 > clampedArea * 1.45) ||
        colQty >= 18 ||
        masonryQty >= 280);

    const useSteelRoof = !rccSlabGlobal && hasSteelRoofSignal && !slabsItem;
    const floorH = useSteelRoof ? 5.2 : 3.2;

    const colCols = width >= 9 ? 3 : 2;
    const colRows = depth >= 8 ? 3 : 2;
    const xs = Array.from({ length: colCols }, (_, i) =>
      centerX - halfW + 0.35 + (i / (colCols - 1)) * (width - 0.7)
    );
    const zs = Array.from({ length: colRows }, (_, j) =>
      centerZ - halfD + 0.35 + (j / (colRows - 1)) * (depth - 0.7)
    );

    // 1. Earthworks / Excavation Pad (02)
    if (earthItem) {
      const geo = trackGeo(new THREE.BoxGeometry(width + 0.9, 0.14, depth + 0.9));
      const mat = createTrackedMat(accentColor, {
        roughness: 0.95,
        metalness: 0.02,
        opacity: 0.55,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(centerX, 0.07, centerZ);
      registerMesh(mesh, earthItem, accentColor, zone, 1);
    }

    // 2. Footings Grid (4.2 / 4.3)
    let curY = earthItem ? 0.14 : 0.0;
    if (footingsItem) {
      const padGeo = trackGeo(new THREE.BoxGeometry(1.25, 0.32, 1.25));
      for (const px of xs) {
        for (const pz of zs) {
          const mat = createTrackedMat(zoneColor, { roughness: 0.88, metalness: 0.08 });
          const mesh = new THREE.Mesh(padGeo, mat);
          mesh.position.set(px, curY + 0.16, pz);
          registerMesh(mesh, footingsItem, zoneColor, zone, 1, 'footings');
        }
      }
      curY += 0.32;
    }

    // 3. Neck Columns (4.5)
    if (neckColItem) {
      const ncGeo = trackGeo(new THREE.BoxGeometry(0.36, 0.42, 0.36));
      for (const px of xs) {
        for (const pz of zs) {
          const mat = createTrackedMat(accentColor, { roughness: 0.78, metalness: 0.12 });
          const mesh = new THREE.Mesh(ncGeo, mat);
          mesh.position.set(px, curY + 0.21, pz);
          registerMesh(mesh, neckColItem, accentColor, zone, 1, 'neck_columns');
        }
      }
      curY += 0.42;
    }

    // 4. Tie Beams (4.6)
    if (tieBeamItem) {
      const tbXGeo = trackGeo(new THREE.BoxGeometry(width - 0.35, 0.28, 0.26));
      const tbZGeo = trackGeo(new THREE.BoxGeometry(0.26, 0.28, depth - 0.35));
      for (const pz of zs) {
        const mat = createTrackedMat(zoneColor, { roughness: 0.72, metalness: 0.15 });
        const mesh = new THREE.Mesh(tbXGeo, mat);
        mesh.position.set(centerX, curY + 0.14, pz);
        registerMesh(mesh, tieBeamItem, zoneColor, zone, 1, 'tie_beams');
      }
      for (const px of xs) {
        const mat = createTrackedMat(zoneColor, { roughness: 0.72, metalness: 0.15 });
        const mesh = new THREE.Mesh(tbZGeo, mat);
        mesh.position.set(px, curY + 0.14, centerZ);
        registerMesh(mesh, tieBeamItem, zoneColor, zone, 1, 'tie_beams');
      }
      curY += 0.28;
    }

    // 5. Ground Slab (4.9)
    if (groundSlabItem) {
      const gfGeo = trackGeo(new THREE.BoxGeometry(width + 0.3, 0.16, depth + 0.3));
      const mat = createTrackedMat(accentColor, { roughness: 0.85, metalness: 0.08 });
      const mesh = new THREE.Mesh(gfGeo, mat);
      mesh.position.set(centerX, curY + 0.08, centerZ);
      registerMesh(mesh, groundSlabItem, accentColor, zone, 1, 'ground_floor');
      curY += 0.16;
    }

    const baseElev = Math.max(curY, 0.12);
    const totalColH = hasTwoFloors ? floorH * 2 : floorH;

    // 6. Superstructure Columns or Steel Portal Frames (5.1)
    if (columnsItem) {
      if (useSteelRoof) {
        const ridgeH = floorH + 1.65;
        const shape = new THREE.Shape();
        const hw = halfW;
        const fl = 0.32;
        shape.moveTo(-hw, 0);
        shape.lineTo(-hw, floorH);
        shape.lineTo(0, ridgeH);
        shape.lineTo(hw, floorH);
        shape.lineTo(hw, 0);
        shape.lineTo(hw - fl, 0);
        shape.lineTo(hw - fl, floorH - 0.15);
        shape.lineTo(0, ridgeH - fl * 1.1);
        shape.lineTo(-hw + fl, floorH - 0.15);
        shape.lineTo(-hw + fl, 0);
        shape.closePath();

        const portalGeo = trackGeo(
          new THREE.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: false })
        );
        portalGeo.translate(0, 0, -0.11);
        for (const pz of zs) {
          const mat = createTrackedMat(zoneColor, { roughness: 0.28, metalness: 0.85 });
          const mesh = new THREE.Mesh(portalGeo, mat);
          mesh.position.set(centerX, baseElev, pz);
          registerMesh(mesh, columnsItem, zoneColor, zone, 2, 'columns');
        }
      } else {
        const colGeo = trackGeo(new THREE.BoxGeometry(0.32, totalColH, 0.32));
        for (const px of xs) {
          for (const pz of zs) {
            const mat = createTrackedMat(zoneColor, { roughness: 0.42, metalness: 0.4 });
            const mesh = new THREE.Mesh(colGeo, mat);
            mesh.position.set(px, baseElev + totalColH / 2, pz);
            registerMesh(mesh, columnsItem, zoneColor, zone, 2, 'columns');
          }
        }
      }
    }

    // 7. Superstructure Beams (5.2)
    if (beamsItem) {
      const beamXGeo = trackGeo(new THREE.BoxGeometry(width - 0.25, 0.32, 0.24));
      const beamZGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.32, depth - 0.25));
      const beamLevels = hasTwoFloors
        ? [baseElev + floorH - 0.16, baseElev + floorH * 2 - 0.16]
        : [baseElev + floorH - 0.16];
      for (const by of beamLevels) {
        for (const pz of [centerZ - halfD + 0.35, centerZ + halfD - 0.35]) {
          const mat = createTrackedMat(accentColor, { roughness: 0.58, metalness: 0.22 });
          const mesh = new THREE.Mesh(beamXGeo, mat);
          mesh.position.set(centerX, by, pz);
          registerMesh(mesh, beamsItem, accentColor, zone, 2, 'beams');
        }
        for (const px of [centerX - halfW + 0.35, centerX + halfW - 0.35]) {
          const mat = createTrackedMat(accentColor, { roughness: 0.58, metalness: 0.22 });
          const mesh = new THREE.Mesh(beamZGeo, mat);
          mesh.position.set(px, by, centerZ);
          registerMesh(mesh, beamsItem, accentColor, zone, 2, 'beams');
        }
      }
    }

    // 8. RCC Roof Slab (5.3) ONLY when 5.3 > 0; Steel Purlins ONLY when 5.3 === 0 + steel signal
    let topRoofY = baseElev + totalColH;
    if (slabsItem && slabQty > 0) {
      const slabGeo = trackGeo(new THREE.BoxGeometry(width + 0.25, 0.22, depth + 0.25));
      const mat1 = createTrackedMat(zoneColor, {
        roughness: 0.72,
        metalness: 0.15,
        opacity: 0.86,
      });
      const slab1 = new THREE.Mesh(slabGeo, mat1);
      slab1.position.set(centerX, baseElev + floorH, centerZ);
      registerMesh(slab1, slabsItem, zoneColor, zone, 2, 'slabs_parapet');

      if (hasTwoFloors) {
        const mat2 = createTrackedMat(zoneColor, {
          roughness: 0.72,
          metalness: 0.15,
          opacity: 0.86,
        });
        const slab2 = new THREE.Mesh(slabGeo, mat2);
        slab2.position.set(centerX, baseElev + floorH * 2, centerZ);
        registerMesh(slab2, slabsItem, zoneColor, zone, 2, 'slabs_parapet');
      }
      topRoofY = baseElev + totalColH + 0.11;
    } else if (useSteelRoof && columnsItem) {
      const purlinGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.14, depth + 0.3));
      const ridgeH = floorH + 1.65;
      [-0.65, 0, 0.65].forEach((ratio) => {
        const px = centerX + ratio * halfW;
        const slopeY = baseElev + ridgeH - Math.abs(ratio) * 1.65;
        const pMat = createTrackedMat(accentColor, { roughness: 0.3, metalness: 0.75 });
        const purlin = new THREE.Mesh(purlinGeo, pMat);
        purlin.position.set(px, slopeY + 0.08, centerZ);
        registerMesh(purlin, columnsItem, accentColor, zone, 2, 'beams');
      });
      topRoofY = baseElev + ridgeH + 0.15;
    }

    // 9. Parapet Wall (5.4) ONLY when 5.4 > 0
    if (parapetItem && getZoneQty(parapetItem, zone) > 0) {
      const parH = 0.8;
      const pXGeo = trackGeo(new THREE.BoxGeometry(width + 0.25, parH, 0.2));
      const pZGeo = trackGeo(new THREE.BoxGeometry(0.2, parH, depth + 0.25));
      for (const pz of [centerZ - halfD, centerZ + halfD]) {
        const mat = createTrackedMat(accentColor, { roughness: 0.72, metalness: 0.1 });
        const mesh = new THREE.Mesh(pXGeo, mat);
        mesh.position.set(centerX, topRoofY + parH / 2, pz);
        registerMesh(mesh, parapetItem, accentColor, zone, 2, 'slabs_parapet');
      }
      for (const px of [centerX - halfW, centerX + halfW]) {
        const mat = createTrackedMat(accentColor, { roughness: 0.72, metalness: 0.1 });
        const mesh = new THREE.Mesh(pZGeo, mat);
        mesh.position.set(px, topRoofY + parH / 2, centerZ);
        registerMesh(mesh, parapetItem, accentColor, zone, 2, 'slabs_parapet');
      }
    }

    // 10. Masonry Blockwork (06)
    if (masonryItem) {
      const wallH = floorH - 0.26;
      const levels = hasTwoFloors ? [baseElev, baseElev + floorH + 0.1] : [baseElev];
      const backGeo = trackGeo(new THREE.BoxGeometry(width, wallH, 0.2));
      const sideGeo = trackGeo(new THREE.BoxGeometry(0.2, wallH, depth));

      for (const ly of levels) {
        const bMat = createTrackedMat(zoneColor, {
          roughness: 0.78,
          metalness: 0.04,
          opacity: 0.68,
        });
        const backWall = new THREE.Mesh(backGeo, bMat);
        backWall.position.set(centerX, ly + wallH / 2, centerZ - halfD);
        registerMesh(backWall, masonryItem, zoneColor, zone, 3, 'masonry');

        for (const sx of [centerX - halfW, centerX + halfW]) {
          const sMat = createTrackedMat(zoneColor, {
            roughness: 0.78,
            metalness: 0.04,
            opacity: 0.58,
          });
          const sideWall = new THREE.Mesh(sideGeo, sMat);
          sideWall.position.set(sx, ly + wallH / 2, centerZ);
          registerMesh(sideWall, masonryItem, zoneColor, zone, 3, 'masonry');
        }
      }
    }

    // 11. Waterproofing Roof Membrane (08)
    if (waterproofItem && slabsItem) {
      const wpGeo = trackGeo(new THREE.BoxGeometry(width + 0.08, 0.1, depth + 0.08));
      const mat = createTrackedMat(0x38bdf8, {
        roughness: 0.3,
        metalness: 0.25,
        opacity: 0.85,
      });
      const wp = new THREE.Mesh(wpGeo, mat);
      wp.position.set(centerX, topRoofY + 0.06, centerZ);
      registerMesh(wp, waterproofItem, 0x38bdf8, zone, 3);
    }

    // 12. Interior Finishes (07)
    if (finishesItem) {
      const finGeo = trackGeo(new THREE.BoxGeometry(width - 0.5, 0.08, depth - 0.5));
      const mat = createTrackedMat(accentColor, { roughness: 0.35, metalness: 0.12 });
      const fin = new THREE.Mesh(finGeo, mat);
      fin.position.set(centerX, baseElev + 0.04, centerZ);
      registerMesh(fin, finishesItem, accentColor, zone, 4);
    }

    // 13. Doors & Windows (09 / 10)
    if (openingsItem) {
      const doorGeo = trackGeo(new THREE.BoxGeometry(1.5, 2.25, 0.16));
      const doorMat = createTrackedMat(0xc59b4e, { roughness: 0.28, metalness: 0.78 });
      const door = new THREE.Mesh(doorGeo, doorMat);
      door.position.set(centerX, baseElev + 1.125, centerZ + halfD);
      registerMesh(door, openingsItem, 0xc59b4e, zone, 3);

      const winGeo = trackGeo(new THREE.BoxGeometry(1.8, 1.35, 0.12));
      const winPositions: [number, number][] = [
        [centerX - halfW * 0.55, baseElev + 1.55],
        [centerX + halfW * 0.55, baseElev + 1.55],
      ];
      if (hasTwoFloors) {
        winPositions.push(
          [centerX - halfW * 0.55, baseElev + floorH + 1.55],
          [centerX + halfW * 0.55, baseElev + floorH + 1.55]
        );
      }
      for (const [wx, wy] of winPositions) {
        const wMat = createTrackedMat(0x38bdf8, {
          roughness: 0.12,
          metalness: 0.2,
          opacity: 0.55,
        });
        const win = new THREE.Mesh(winGeo, wMat);
        win.position.set(wx, wy, centerZ + halfD);
        registerMesh(win, openingsItem, 0x38bdf8, zone, 3);
      }
    }

    // 14. HVAC Condensers (15)
    if (hvacItem) {
      const acGeo = trackGeo(new THREE.BoxGeometry(1.15, 0.72, 0.9));
      [-halfW * 0.35, halfW * 0.35].forEach((dx) => {
        const mat = createTrackedMat(zoneColor, { roughness: 0.35, metalness: 0.65 });
        const ac = new THREE.Mesh(acGeo, mat);
        ac.position.set(centerX + dx, topRoofY + 0.42, centerZ - halfD * 0.25);
        registerMesh(ac, hvacItem, zoneColor, zone, 4);
      });
    }

    // 15. MEP Equipment / Pumps / DB Panel (11..14)
    if (mepItem) {
      const mepGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.36, 0.9, 14));
      const mat = createTrackedMat(accentColor, { roughness: 0.4, metalness: 0.5 });
      const unit = new THREE.Mesh(mepGeo, mat);
      unit.position.set(centerX + halfW + 0.55, 0.45, centerZ - halfD * 0.4);
      registerMesh(unit, mepItem, accentColor, zone, 4);
    }

    return { halfW, halfD };
  };

  // Layout active building zones without overlap
  const hasMain = mainItems.length > 0;
  const hasAnnex = annexItems.length > 0;

  let mainExtents = { halfW: 0, halfD: 0 };
  let annexExtents = { halfW: 0, halfD: 0 };

  if (hasMain && hasAnnex) {
    mainExtents = buildZoneStructure('mainBuilding', mainItems, 3.2, 0, false);
    annexExtents = buildZoneStructure(
      'annexes',
      annexItems,
      3.2 - mainExtents.halfW - 4.2,
      -1.2,
      true
    );
  } else if (hasMain) {
    mainExtents = buildZoneStructure('mainBuilding', mainItems, 0, 0, false);
  } else if (hasAnnex) {
    annexExtents = buildZoneStructure('annexes', annexItems, 0, 0, true);
  }

  // 3. Boundary Wall & External Works Zone (16.6 / 16.7 / 16.8 / HASANTAK / Manholes / Paving)
  const wallItem = pickFromList(
    boundaryItems,
    ['16.6'],
    [],
    ['boundary wall', 'compound', 'سور']
  );
  const gateItem = pickFromList(
    boundaryItems,
    ['16.8', '16.7'],
    [],
    ['main gate', 'passenger gate', 'بوابة']
  );
  const wallTieBeamItem = pickFromList(boundaryItems, ['4.6'], [], ['tie beam', 'شداد']);
  const hasantakItem = pickFromList(
    activeItems,
    ['16.5'],
    [],
    ['hasantak', 'حصنتك', 'smoke detector']
  );
  const manholeItem = pickFromList(
    activeItems,
    ['13.4', '13.5'],
    [],
    ['manhole', 'منهول', 'مناهيل']
  );
  const interlockItem = pickFromList(
    activeItems,
    ['16.1', '16.2', '16.3'],
    [],
    ['interlock', 'kerbstone', 'إنترلوك']
  );

  if (wallItem || gateItem || wallTieBeamItem) {
    const wallQty = wallItem ? getZoneQty(wallItem, 'boundaryWall') : 60;
    const targetHalfW = THREE.MathUtils.clamp(
      Math.max(
        wallQty * 0.14,
        hasMain || hasAnnex
          ? Math.max(mainExtents.halfW + 4.5, annexExtents.halfW + 6.5)
          : 9.5
      ),
      7.5,
      16.5
    );
    const targetHalfD = THREE.MathUtils.clamp(
      Math.max(
        wallQty * 0.11,
        hasMain || hasAnnex
          ? Math.max(mainExtents.halfD, annexExtents.halfD) + 4.2
          : 7.5
      ),
      6.5,
      13.5
    );
    const wallColor = ZONE_BIM_COLORS.boundaryWall;
    const wallAccent = ZONE_ACCENT_COLORS.boundaryWall;

    if (wallTieBeamItem) {
      const tbH = 0.32;
      const tbThick = 0.36;
      const xGeo = trackGeo(new THREE.BoxGeometry(targetHalfW * 2 + tbThick, tbH, tbThick));
      const zGeo = trackGeo(new THREE.BoxGeometry(tbThick, tbH, targetHalfD * 2));
      for (const pz of [-targetHalfD, targetHalfD]) {
        const m = createTrackedMat(wallAccent, { roughness: 0.85, metalness: 0.08 });
        const mesh = new THREE.Mesh(xGeo, m);
        mesh.position.set(0, tbH / 2, pz);
        registerMesh(mesh, wallTieBeamItem, wallAccent, 'boundaryWall', 1, 'tie_beams');
      }
      for (const px of [-targetHalfW, targetHalfW]) {
        const m = createTrackedMat(wallAccent, { roughness: 0.85, metalness: 0.08 });
        const mesh = new THREE.Mesh(zGeo, m);
        mesh.position.set(px, tbH / 2, 0);
        registerMesh(mesh, wallTieBeamItem, wallAccent, 'boundaryWall', 1, 'tie_beams');
      }
    }

    if (wallItem) {
      const wallH = 2.35;
      const wallThick = 0.24;
      const baseY = wallTieBeamItem ? 0.32 : 0;
      const gateW = gateItem ? 4.0 : 0;
      const frontSegLen = targetHalfW - gateW / 2;

      const backGeo = trackGeo(
        new THREE.BoxGeometry(targetHalfW * 2 + wallThick, wallH, wallThick)
      );
      const backMesh = new THREE.Mesh(
        backGeo,
        createTrackedMat(wallColor, { roughness: 0.78, metalness: 0.06 })
      );
      backMesh.position.set(0, baseY + wallH / 2, -targetHalfD);
      registerMesh(backMesh, wallItem, wallColor, 'boundaryWall', 5, 'boundary_gates');

      const sideGeo = trackGeo(new THREE.BoxGeometry(wallThick, wallH, targetHalfD * 2));
      for (const px of [-targetHalfW, targetHalfW]) {
        const sMesh = new THREE.Mesh(
          sideGeo,
          createTrackedMat(wallColor, { roughness: 0.78, metalness: 0.06 })
        );
        sMesh.position.set(px, baseY + wallH / 2, 0);
        registerMesh(sMesh, wallItem, wallColor, 'boundaryWall', 5, 'boundary_gates');
      }

      if (frontSegLen > 0.5) {
        const frontGeo = trackGeo(new THREE.BoxGeometry(frontSegLen, wallH, wallThick));
        const leftMesh = new THREE.Mesh(
          frontGeo,
          createTrackedMat(wallColor, { roughness: 0.78, metalness: 0.06 })
        );
        leftMesh.position.set(-targetHalfW + frontSegLen / 2, baseY + wallH / 2, targetHalfD);
        registerMesh(leftMesh, wallItem, wallColor, 'boundaryWall', 5, 'boundary_gates');

        const rightMesh = new THREE.Mesh(
          frontGeo,
          createTrackedMat(wallColor, { roughness: 0.78, metalness: 0.06 })
        );
        rightMesh.position.set(targetHalfW - frontSegLen / 2, baseY + wallH / 2, targetHalfD);
        registerMesh(rightMesh, wallItem, wallColor, 'boundaryWall', 5, 'boundary_gates');
      }

      const pilGeo = trackGeo(new THREE.BoxGeometry(0.48, wallH + 0.3, 0.48));
      const pilCoords: [number, number][] = [
        [-targetHalfW, -targetHalfD],
        [targetHalfW, -targetHalfD],
        [-targetHalfW, targetHalfD],
        [targetHalfW, targetHalfD],
      ];
      if (gateItem) {
        pilCoords.push([-gateW / 2, targetHalfD], [gateW / 2, targetHalfD]);
      }
      for (const [px, pz] of pilCoords) {
        const pil = new THREE.Mesh(
          pilGeo,
          createTrackedMat(wallAccent, { roughness: 0.65, metalness: 0.14 })
        );
        pil.position.set(px, baseY + (wallH + 0.3) / 2, pz);
        registerMesh(pil, wallItem, wallAccent, 'boundaryWall', 5, 'boundary_gates');
      }
    }

    if (gateItem) {
      const gGeo = trackGeo(new THREE.BoxGeometry(3.8, 2.25, 0.12));
      const gMat = createTrackedMat(0xc59b4e, { roughness: 0.28, metalness: 0.82 });
      const gate = new THREE.Mesh(gGeo, gMat);
      gate.position.set(0, 1.25, targetHalfD);
      registerMesh(gate, gateItem, 0xc59b4e, 'boundaryWall', 5, 'boundary_gates');
    }

    if (interlockItem) {
      const pGeo = trackGeo(new THREE.BoxGeometry(4.2, 0.08, 2.6));
      const pMat = createTrackedMat(wallAccent, {
        roughness: 0.88,
        metalness: 0.05,
        opacity: 0.65,
      });
      const paving = new THREE.Mesh(pGeo, pMat);
      paving.position.set(0, 0.04, targetHalfD + 1.5);
      registerMesh(paving, interlockItem, wallAccent, 'boundaryWall', 5);
    }

    if (manholeItem && !renderedExplicitKeys.has(`${manholeItem.id}:boundaryWall`)) {
      const count = THREE.MathUtils.clamp(Math.round(manholeItem.quantity), 2, 10);
      const mhGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.48, 0.22, 14));
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count;
        const mx = -targetHalfW + 1.4 + t * (targetHalfW * 2 - 2.8);
        const mh = new THREE.Mesh(
          mhGeo,
          createTrackedMat(0x38bdf8, { roughness: 0.35, metalness: 0.45 })
        );
        mh.position.set(mx, 0.11, targetHalfD - 1.1);
        registerMesh(mh, manholeItem, 0x38bdf8, 'boundaryWall', 4);
      }
    }

    if (hasantakItem && !renderedExplicitKeys.has(`${hasantakItem.id}:boundaryWall`)) {
      const hGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 0.58, 14));
      const hMesh = new THREE.Mesh(
        hGeo,
        createTrackedMat(0xef4444, { roughness: 0.25, metalness: 0.55 })
      );
      hMesh.position.set(2.3, 2.75, targetHalfD);
      registerMesh(hMesh, hasantakItem, 0xef4444, 'boundaryWall', 5);
    }
  } else {
    // Standalone manholes / HASANTAK / paving without boundary wall
    if (manholeItem && !renderedExplicitKeys.has(`${manholeItem.id}:mainBuilding`)) {
      const count = THREE.MathUtils.clamp(Math.round(manholeItem.quantity), 1, 8);
      const mhGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.48, 0.24, 14));
      for (let i = 0; i < count; i++) {
        const mh = new THREE.Mesh(
          mhGeo,
          createTrackedMat(0x38bdf8, { roughness: 0.35, metalness: 0.45 })
        );
        mh.position.set(-4 + i * 1.6, 0.12, mainExtents.halfD + 1.5);
        registerMesh(mh, manholeItem, 0x38bdf8, 'mainBuilding', 4);
      }
    }
    if (hasantakItem && !renderedExplicitKeys.has(`${hasantakItem.id}:mainBuilding`)) {
      const hGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 0.58, 14));
      const hMesh = new THREE.Mesh(
        hGeo,
        createTrackedMat(0xef4444, { roughness: 0.25, metalness: 0.55 })
      );
      hMesh.position.set(mainExtents.halfW + 0.8, 0.3, mainExtents.halfD);
      registerMesh(hMesh, hasantakItem, 0xef4444, 'mainBuilding', 5);
    }
  }

  return {
    group,
    interactiveMeshes,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
