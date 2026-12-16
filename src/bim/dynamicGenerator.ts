import * as THREE from 'three';
import { normalizeSnCode } from '../data/referenceCatalog';
import type { BoqItem, ProjectTypology } from '../types/boq';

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
}

export interface GeneratedBimScene {
  group: THREE.Group;
  interactiveMeshes: THREE.Mesh[];
  dispose: () => void;
}

export function resolveSnBimLayerGroup(
  code?: string,
  canonicalKey?: string
): BimLayerGroup {
  const sn = normalizeSnCode(code);
  const key = (canonicalKey || '').toLowerCase();

  // Exact SN mapping requested for Live Dimension Link -> 3D BIM Layer Isolation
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
    return 0x64748b; // Cool slate for By Owner (0.00 AED)
  }
  const total = item.quantity * item.unitPrice;
  const ratio = maxLineTotal > 0 ? total / maxLineTotal : 0;
  if (ratio >= 0.45) return 0xc59b4e; // High cost share: Warm Gold
  if (ratio >= 0.15) return 0x38bdf8; // Medium cost share: Technical Cyan
  return 0x2dd4bf; // Standard cost share: Teal
}

export function buildDynamicBimModel(
  items: BoqItem[],
  typology: ProjectTypology,
  isSoftwareGl: boolean
): GeneratedBimScene {
  const group = new THREE.Group();
  const interactiveMeshes: THREE.Mesh[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  // CRITICAL RULE: Items with quantity === 0 are NEVER drawn in the 3D scene
  const activeItems = items.filter((item) => item.quantity > 0);
  if (activeItems.length === 0) {
    return {
      group,
      interactiveMeshes,
      dispose: () => {},
    };
  }

  const byCategory = new Map<string, BoqItem[]>();
  for (const item of activeItems) {
    const list = byCategory.get(item.categoryId) ?? [];
    list.push(item);
    byCategory.set(item.categoryId, list);
  }

  const pickItem = (...catIds: string[]): BoqItem | null => {
    for (const cid of catIds) {
      const list = byCategory.get(cid);
      if (list && list.length > 0) return list[0];
    }
    return null;
  };

  const findByKeyword = (keywords: string[]): BoqItem | null => {
    for (const item of activeItems) {
      const text = `${item.nameAr} ${item.nameEn} ${item.canonicalKey}`.toLowerCase();
      if (keywords.some((kw) => text.includes(kw))) return item;
    }
    return null;
  };

  const findByLayerOrSn = (
    targetLayer: BimLayerGroup,
    snList: string[],
    keywords: string[],
    fallbackCats: string[]
  ): BoqItem | null => {
    for (const item of activeItems) {
      if (snList.includes(normalizeSnCode(item.code))) return item;
    }
    for (const item of activeItems) {
      if (resolveSnBimLayerGroup(item.code, item.canonicalKey) === targetLayer) {
        return item;
      }
    }
    const kwMatch = findByKeyword(keywords);
    if (kwMatch) return kwMatch;
    return pickItem(...fallbackCats);
  };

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
    };
    mesh.userData = meta;
    mesh.castShadow = !isSoftwareGl;
    mesh.receiveShadow = !isSoftwareGl;
    group.add(mesh);
    interactiveMeshes.push(mesh);
  };

  // Helper to draw perimeter boundary wall + tie-beams + gates + manholes + HASANTAK
  const renderPerimeterBoundary = (
    halfW: number,
    halfD: number,
    wallItem: BoqItem | null,
    tieBeamItem: BoqItem | null,
    gateItem: BoqItem | null,
    manholeItem: BoqItem | null,
    hasantakItem: BoqItem | null,
    lightItem: BoqItem | null
  ) => {
    // 1. Concrete Tie-Beams / Plinths (الشدادات) along perimeter (Phase 1)
    if (tieBeamItem) {
      const tbColor = 0x64748b;
      const tbMat = createTrackedMat(tbColor, { roughness: 0.85, metalness: 0.08 });
      const tbThick = 0.42;
      const tbHeight = 0.35;

      const northGeo = trackGeo(new THREE.BoxGeometry(halfW * 2 + tbThick, tbHeight, tbThick));
      const northBeam = new THREE.Mesh(northGeo, tbMat.clone());
      materials.push(northBeam.material);
      northBeam.position.set(0, tbHeight / 2, -halfD);
      registerMesh(northBeam, tieBeamItem, tbColor, 1, 'tie_beams');

      const southBeam = new THREE.Mesh(northGeo, tbMat.clone());
      materials.push(southBeam.material);
      southBeam.position.set(0, tbHeight / 2, halfD);
      registerMesh(southBeam, tieBeamItem, tbColor, 1, 'tie_beams');

      const sideGeo = trackGeo(new THREE.BoxGeometry(tbThick, tbHeight, halfD * 2));
      const westBeam = new THREE.Mesh(sideGeo, tbMat.clone());
      materials.push(westBeam.material);
      westBeam.position.set(-halfW, tbHeight / 2, 0);
      registerMesh(westBeam, tieBeamItem, tbColor, 1, 'tie_beams');

      const eastBeam = new THREE.Mesh(sideGeo, tbMat.clone());
      materials.push(eastBeam.material);
      eastBeam.position.set(halfW, tbHeight / 2, 0);
      registerMesh(eastBeam, tieBeamItem, tbColor, 1, 'tie_beams');
    }

    // 2. Perimeter Boundary Wall with Gate Opening & Corner Pilasters (Phase 5)
    if (wallItem) {
      const wallColor = 0xcbd5e1;
      const wallH = 2.4;
      const wallThick = 0.25;
      const baseY = tieBeamItem ? 0.35 : 0;
      const gateWidth = gateItem ? 4.2 : 0;
      const frontSegLen = halfW - gateWidth / 2;

      const backGeo = trackGeo(new THREE.BoxGeometry(halfW * 2 + wallThick, wallH, wallThick));
      const backMat = createTrackedMat(wallColor, { roughness: 0.78, metalness: 0.05 });
      const backWall = new THREE.Mesh(backGeo, backMat);
      backWall.position.set(0, baseY + wallH / 2, -halfD);
      registerMesh(backWall, wallItem, wallColor, 5, 'boundary_gates');

      const sideGeo = trackGeo(new THREE.BoxGeometry(wallThick, wallH, halfD * 2));
      const westMat = createTrackedMat(wallColor, { roughness: 0.78, metalness: 0.05 });
      const westWall = new THREE.Mesh(sideGeo, westMat);
      westWall.position.set(-halfW, baseY + wallH / 2, 0);
      registerMesh(westWall, wallItem, wallColor, 5, 'boundary_gates');

      const eastMat = createTrackedMat(wallColor, { roughness: 0.78, metalness: 0.05 });
      const eastWall = new THREE.Mesh(sideGeo, eastMat);
      eastWall.position.set(halfW, baseY + wallH / 2, 0);
      registerMesh(eastWall, wallItem, wallColor, 5, 'boundary_gates');

      if (frontSegLen > 0.5) {
        const frontGeo = trackGeo(new THREE.BoxGeometry(frontSegLen, wallH, wallThick));
        const frontLeftMat = createTrackedMat(wallColor, { roughness: 0.78, metalness: 0.05 });
        const frontLeft = new THREE.Mesh(frontGeo, frontLeftMat);
        frontLeft.position.set(-halfW + frontSegLen / 2, baseY + wallH / 2, halfD);
        registerMesh(frontLeft, wallItem, wallColor, 5, 'boundary_gates');

        const frontRightMat = createTrackedMat(wallColor, { roughness: 0.78, metalness: 0.05 });
        const frontRight = new THREE.Mesh(frontGeo, frontRightMat);
        frontRight.position.set(halfW - frontSegLen / 2, baseY + wallH / 2, halfD);
        registerMesh(frontRight, wallItem, wallColor, 5, 'boundary_gates');
      }

      // Corner & Gate Pilasters
      const pilGeo = trackGeo(new THREE.BoxGeometry(0.55, wallH + 0.35, 0.55));
      const pilColor = 0x94a3b8;
      const pilPositions: [number, number][] = [
        [-halfW, -halfD],
        [halfW, -halfD],
        [-halfW, halfD],
        [halfW, halfD],
      ];
      if (gateItem) {
        pilPositions.push([-gateWidth / 2, halfD], [gateWidth / 2, halfD]);
      }
      pilPositions.forEach(([px, pz]) => {
        const pilMat = createTrackedMat(pilColor, { roughness: 0.65, metalness: 0.12 });
        const pil = new THREE.Mesh(pilGeo, pilMat);
        pil.position.set(px, baseY + (wallH + 0.35) / 2, pz);
        registerMesh(pil, wallItem, pilColor, 5, 'boundary_gates');
      });
    }

    // 3. Main & Passenger Perimeter Gates (البوابات)
    if (gateItem) {
      const gateColor = 0xc59b4e;
      const gateGeo = trackGeo(new THREE.BoxGeometry(3.9, 2.35, 0.12));
      const gateMat = createTrackedMat(gateColor, { roughness: 0.3, metalness: 0.8 });
      const gateMesh = new THREE.Mesh(gateGeo, gateMat);
      gateMesh.position.set(0, 1.35, halfD);
      registerMesh(gateMesh, gateItem, gateColor, 5, 'boundary_gates');
    }

    // 4. Inspection Manholes (المناهيل) along perimeter trench
    if (manholeItem) {
      const mhCount = Math.min(Math.max(Math.round(manholeItem.quantity), 2), 8);
      const mhColor = 0x38bdf8;
      const mhGeo = trackGeo(new THREE.CylinderGeometry(0.45, 0.5, 0.25, 16));
      for (let i = 0; i < mhCount; i++) {
        const t = (i + 0.5) / mhCount;
        const x = -halfW + 1.5 + t * (halfW * 2 - 3);
        const mhMat = createTrackedMat(mhColor, { roughness: 0.4, metalness: 0.4 });
        const mh = new THREE.Mesh(mhGeo, mhMat);
        mh.position.set(x, 0.125, halfD - 1.1);
        registerMesh(mh, manholeItem, mhColor, 1);
      }
    }

    // 5. HASANTAK Fire Alarm / Civil Defense Beacon
    if (hasantakItem) {
      const hColor = 0xef4444;
      const hGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 0.6, 16));
      const hMat = createTrackedMat(hColor, { roughness: 0.25, metalness: 0.5 });
      const beacon = new THREE.Mesh(hGeo, hMat);
      beacon.position.set(2.4, 2.8, halfD);
      registerMesh(beacon, hasantakItem, hColor, 5);
    }

    // 6. Perimeter Lighting Poles
    if (lightItem) {
      const poleColor = 0x38bdf8;
      const poleGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.09, 3.2, 10));
      [-halfW + 1, halfW - 1].forEach((px) => {
        const poleMat = createTrackedMat(poleColor, { roughness: 0.3, metalness: 0.7 });
        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.set(px, 1.6, halfD - 0.6);
        registerMesh(pole, lightItem, poleColor, 4);
      });
    }
  };

  if (typology === 'boundary_only') {
    const wallItem =
      findByLayerOrSn('boundary_gates', ['16.6'], ['سور', 'boundary', 'fence', 'perimeter', 'compound'], ['16', '06']);
    const tieBeamItem =
      findByLayerOrSn('tie_beams', ['4.6'], ['شداد', 'tie beam', 'ground beam', 'أساس', 'خرسانة'], ['04', '02']);
    const gateItem =
      findByLayerOrSn('boundary_gates', ['16.7', '16.8'], ['بواب', 'gate'], ['16', '09', '10']);
    const manholeItem =
      findByKeyword(['منهول', 'مناهيل', 'manhole']) || pickItem('13');
    const hasantakItem =
      findByKeyword(['حصنتك', 'hasantak', 'fire', 'حريق', 'smoke']) || pickItem('16');
    const lightItem = pickItem('11');

    renderPerimeterBoundary(
      11.5,
      8.5,
      wallItem,
      tieBeamItem,
      gateItem,
      manholeItem,
      hasantakItem,
      lightItem
    );

    const annexWall = findByKeyword(['ملحق', 'غرفة حارس', 'annex', 'guard']);
    if (annexWall) {
      const annexColor = 0x94a3b8;
      const annexGeo = trackGeo(new THREE.BoxGeometry(3.4, 2.8, 3.0));
      const annexMat = createTrackedMat(annexColor, { roughness: 0.72, metalness: 0.1 });
      const annex = new THREE.Mesh(annexGeo, annexMat);
      annex.position.set(-9.5, 1.4, -6.7);
      registerMesh(annex, annexWall, annexColor, 3, 'masonry');
    }
  } else if (typology === 'warehouse') {
    const earthItem = pickItem('02', '01', '03');
    const steelOrConcreteItem =
      findByKeyword(['steel', 'portal', 'truss', 'جمالون', 'هيكل معدني']) ||
      findByLayerOrSn('columns', ['5.1'], ['column', 'عمود'], ['05', '04']);
    const concreteSlabItem = findByLayerOrSn('ground_floor', ['4.9'], ['brc', 'ground floor slab', 'أرضية'], ['04', '05', '02']);
    const claddingItem = findByLayerOrSn('masonry', ['6.1', '6.2', '6.3', '6.4'], ['block', 'طابوق'], ['06', '07', '08']);
    const loadingDoorItem =
      findByKeyword(['loading', 'roller', 'شتر', 'تحميل', 'أبواب', 'door']) ||
      pickItem('09', '10');
    const mepItem = pickItem('15', '11', '13', '12', '14');
    const hasantakItem =
      findByKeyword(['حصنتك', 'hasantak', 'fire', 'smoke']) || pickItem('16');
    const wallItem = findByLayerOrSn('boundary_gates', ['16.6'], ['سور', 'boundary', 'fence', 'compound'], []);
    const gateItem = findByLayerOrSn('boundary_gates', ['16.7', '16.8'], ['بواب', 'gate'], []);
    const manholeItem = findByKeyword(['منهول', 'مناهيل', 'manhole']);

    const baySpan = 12;
    const bayCount = 4;
    const baySpacing = 4.2;
    const totalLength = bayCount * baySpacing;
    const eaveHeight = 6.2;
    const ridgeHeight = 8.0;

    // 1. Concrete Industrial Floor Slab (Phase 1/2)
    const slabTarget = concreteSlabItem || earthItem;
    if (slabTarget) {
      const slabColor = 0x475569;
      const slabGeo = trackGeo(
        new THREE.BoxGeometry(baySpan + 0.8, 0.35, totalLength + 0.8)
      );
      const slabMat = createTrackedMat(slabColor, { roughness: 0.85, metalness: 0.1 });
      const slab = new THREE.Mesh(slabGeo, slabMat);
      slab.position.set(0, 0.175, 0);
      registerMesh(slab, slabTarget, slabColor, earthItem ? 1 : 2, 'ground_floor');
    }

    // 2. Wide-Span Steel Portal Frames & Pitched Roof Trusses (Phase 2)
    if (steelOrConcreteItem) {
      const steelColor = 0xc59b4e;
      const frameShape = new THREE.Shape();
      const hw = baySpan / 2;
      const flange = 0.35;
      frameShape.moveTo(-hw, 0.35);
      frameShape.lineTo(-hw, eaveHeight);
      frameShape.lineTo(0, ridgeHeight);
      frameShape.lineTo(hw, eaveHeight);
      frameShape.lineTo(hw, 0.35);
      frameShape.lineTo(hw - flange, 0.35);
      frameShape.lineTo(hw - flange, eaveHeight - 0.15);
      frameShape.lineTo(0, ridgeHeight - flange * 1.1);
      frameShape.lineTo(-hw + flange, eaveHeight - 0.15);
      frameShape.lineTo(-hw + flange, 0.35);
      frameShape.closePath();

      const portalGeo = trackGeo(
        new THREE.ExtrudeGeometry(frameShape, {
          depth: 0.24,
          bevelEnabled: false,
        })
      );
      portalGeo.translate(0, 0, -0.12);

      for (let i = 0; i <= bayCount; i++) {
        const z = -totalLength / 2 + i * baySpacing;
        const mat = createTrackedMat(steelColor, {
          roughness: 0.3,
          metalness: 0.85,
        });
        const frame = new THREE.Mesh(portalGeo, mat);
        frame.position.set(0, 0, z);
        registerMesh(frame, steelOrConcreteItem, steelColor, 2, 'columns');
      }

      const purlinGeo = trackGeo(
        new THREE.BoxGeometry(0.14, 0.14, totalLength + 0.4)
      );
      [-4.2, -2.1, 0, 2.1, 4.2].forEach((px) => {
        const slopeY =
          ridgeHeight - (Math.abs(px) / (baySpan / 2)) * (ridgeHeight - eaveHeight);
        const pMat = createTrackedMat(0x38bdf8, { roughness: 0.35, metalness: 0.7 });
        const purlin = new THREE.Mesh(purlinGeo, pMat);
        purlin.position.set(px, slopeY + 0.08, 0);
        registerMesh(purlin, steelOrConcreteItem, 0x38bdf8, 2, 'beams');
      });
    }

    // 3. Warehouse Side Cladding & Masonry Walls (Phase 3)
    if (claddingItem) {
      const wallColor = 0x334155;
      const sideWallGeo = trackGeo(
        new THREE.BoxGeometry(0.22, eaveHeight - 0.35, totalLength)
      );
      [-baySpan / 2, baySpan / 2].forEach((wx) => {
        const wMat = createTrackedMat(wallColor, {
          roughness: 0.6,
          metalness: 0.35,
          opacity: 0.78,
        });
        const sideWall = new THREE.Mesh(sideWallGeo, wMat);
        sideWall.position.set(wx, 0.35 + (eaveHeight - 0.35) / 2, 0);
        registerMesh(sideWall, claddingItem, wallColor, 3, 'masonry');
      });

      const backWallGeo = trackGeo(
        new THREE.BoxGeometry(baySpan, eaveHeight - 0.35, 0.22)
      );
      const bMat = createTrackedMat(wallColor, {
        roughness: 0.6,
        metalness: 0.35,
        opacity: 0.82,
      });
      const backWall = new THREE.Mesh(backWallGeo, bMat);
      backWall.position.set(0, 0.35 + (eaveHeight - 0.35) / 2, -totalLength / 2);
      registerMesh(backWall, claddingItem, wallColor, 3, 'masonry');
    }

    // 4. High-Bay Loading Doors (Phase 3)
    if (loadingDoorItem) {
      const doorColor = 0x38bdf8;
      const doorGeo = trackGeo(new THREE.BoxGeometry(3.4, 4.2, 0.16));
      [-2.8, 2.8].forEach((dx) => {
        const dMat = createTrackedMat(doorColor, {
          roughness: 0.35,
          metalness: 0.6,
          opacity: 0.85,
        });
        const door = new THREE.Mesh(doorGeo, dMat);
        door.position.set(dx, 2.45, totalLength / 2);
        registerMesh(door, loadingDoorItem, doorColor, 3);
      });
    }

    // 5. Industrial HVAC / High-Bay MEP Units (Phase 4)
    if (mepItem) {
      const mepColor = 0x2dd4bf;
      const unitGeo = trackGeo(new THREE.BoxGeometry(1.4, 0.9, 1.4));
      [-3, 3].forEach((pz) => {
        const uMat = createTrackedMat(mepColor, { roughness: 0.4, metalness: 0.6 });
        const unit = new THREE.Mesh(unitGeo, uMat);
        unit.position.set(0, ridgeHeight + 0.45, pz);
        registerMesh(unit, mepItem, mepColor, 4);
      });
    }

    // 6. Optional Perimeter Fence / HASANTAK / Manholes if in BOQ
    if (wallItem || gateItem || hasantakItem || manholeItem) {
      renderPerimeterBoundary(
        10.5,
        12.5,
        wallItem,
        null,
        gateItem,
        manholeItem,
        hasantakItem,
        null
      );
    }
  } else {
    // VILLA TYPOLOGY: Distinct Structural Layers (4.2/4.3 Footings, 4.5 Neck Columns,
    // 4.6 Tie Beams, 4.9 Ground Slab, 5.1 Columns, 5.2 Beams, 5.3/5.4 Slabs & Parapet,
    // 6.1..6.4 Masonry, 16.6..16.8 Boundary & Gates)
    const footingsItem = findByLayerOrSn(
      'footings',
      ['4.2', '4.3'],
      ['footing', 'قواعد'],
      ['04', '02']
    );
    const neckColumnsItem = findByLayerOrSn(
      'neck_columns',
      ['4.5'],
      ['neck column', 'رقاب الأعمدة'],
      ['04']
    );
    const tieBeamsItem = findByLayerOrSn(
      'tie_beams',
      ['4.6'],
      ['tie beam', 'جسور أرضية', 'شداد'],
      ['04']
    );
    const groundFloorItem = findByLayerOrSn(
      'ground_floor',
      ['4.9'],
      ['brc', 'ground floor', 'أرضية الدور الأرضي'],
      ['04', '02']
    );
    const columnsItem = findByLayerOrSn(
      'columns',
      ['5.1'],
      ['column', 'أعمدة'],
      ['05', '04']
    );
    const beamsItem = findByLayerOrSn(
      'beams',
      ['5.2'],
      ['beam', 'كمر', 'جسور'],
      ['05']
    );
    const slabsParapetItem = findByLayerOrSn(
      'slabs_parapet',
      ['5.3', '5.4'],
      ['slab', 'parapet', 'أسقف', 'دروة'],
      ['05']
    );
    const masonryItem = findByLayerOrSn(
      'masonry',
      ['6.1', '6.2', '6.3', '6.4'],
      ['block', 'lintel', 'طابوق', 'عتب'],
      ['06']
    );
    const waterproofItem = pickItem('08');
    const finishItem = pickItem('07', '10');
    const openingsItem = pickItem('09', '10');
    const mepItem = pickItem('15', '11', '13', '12', '14');
    const elevatorItem = findByKeyword(['elevator', 'lift', 'مصعد']);
    const poolItem = findByKeyword(['pool', 'مسبح', 'interlock', 'إنترلوك']);
    const wallItem = findByLayerOrSn(
      'boundary_gates',
      ['16.6'],
      ['سور', 'boundary', 'fence', 'compound'],
      []
    );
    const gateItem = findByLayerOrSn(
      'boundary_gates',
      ['16.7', '16.8'],
      ['بواب', 'gate'],
      []
    );
    const manholeItem = findByKeyword(['منهول', 'مناهيل', 'manhole']);
    const hasantakItem = findByKeyword(['حصنتك', 'hasantak', 'fire', 'smoke']);

    const villaW = 10.0;
    const villaD = 8.4;
    const floorH = 3.2;
    const hasTwoFloors =
      (columnsItem && columnsItem.quantity >= 30) ||
      (slabsParapetItem && slabsParapetItem.quantity >= 60) ||
      (masonryItem && masonryItem.quantity >= 220) ||
      Boolean(elevatorItem);

    const xs = [-villaW / 2 + 0.35, 0, villaW / 2 - 0.35];
    const zs = [-villaD / 2 + 0.35, 0, villaD / 2 - 0.35];

    // 1. Substructure Footings (4.2 & 4.3)
    if (footingsItem) {
      const fColor = 0x64748b;
      const padGeo = trackGeo(new THREE.BoxGeometry(1.5, 0.32, 1.5));
      xs.forEach((cx) => {
        zs.forEach((cz) => {
          const padMat = createTrackedMat(fColor, {
            roughness: 0.88,
            metalness: 0.08,
          });
          const pad = new THREE.Mesh(padGeo, padMat);
          pad.position.set(cx, 0.16, cz);
          registerMesh(pad, footingsItem, fColor, 1, 'footings');
        });
      });
    }

    // 2. Neck Columns (4.5)
    if (neckColumnsItem) {
      const ncColor = 0x94a3b8;
      const ncGeo = trackGeo(new THREE.BoxGeometry(0.38, 0.42, 0.38));
      xs.forEach((cx) => {
        zs.forEach((cz) => {
          const ncMat = createTrackedMat(ncColor, {
            roughness: 0.72,
            metalness: 0.18,
          });
          const nc = new THREE.Mesh(ncGeo, ncMat);
          nc.position.set(cx, 0.32 + 0.21, cz);
          registerMesh(nc, neckColumnsItem, ncColor, 1, 'neck_columns');
        });
      });
    }

    // 3. Substructure Tie Beams (4.6)
    if (tieBeamsItem) {
      const tbColor = 0x38bdf8;
      const tbXGeo = trackGeo(new THREE.BoxGeometry(villaW - 0.4, 0.28, 0.26));
      const tbZGeo = trackGeo(new THREE.BoxGeometry(0.26, 0.28, villaD - 0.4));
      zs.forEach((cz) => {
        const m = createTrackedMat(tbColor, { roughness: 0.68, metalness: 0.15 });
        const beam = new THREE.Mesh(tbXGeo, m);
        beam.position.set(0, 0.62, cz);
        registerMesh(beam, tieBeamsItem, tbColor, 1, 'tie_beams');
      });
      xs.forEach((cx) => {
        const m = createTrackedMat(tbColor, { roughness: 0.68, metalness: 0.15 });
        const beam = new THREE.Mesh(tbZGeo, m);
        beam.position.set(cx, 0.62, 0);
        registerMesh(beam, tieBeamsItem, tbColor, 1, 'tie_beams');
      });
    }

    // 4. Ground Floor Slab BRC (4.9)
    if (groundFloorItem) {
      const gfColor = 0x475569;
      const gfGeo = trackGeo(new THREE.BoxGeometry(villaW + 0.4, 0.16, villaD + 0.4));
      const gfMat = createTrackedMat(gfColor, { roughness: 0.85, metalness: 0.06 });
      const gf = new THREE.Mesh(gfGeo, gfMat);
      gf.position.set(0, 0.78, 0);
      registerMesh(gf, groundFloorItem, gfColor, 1, 'ground_floor');
    }

    const baseElevation = 0.86;

    // 5. Superstructure Columns (5.1)
    if (columnsItem) {
      const colColor = 0xc59b4e;
      const totalH = hasTwoFloors ? floorH * 2 : floorH;
      const colGeo = trackGeo(new THREE.BoxGeometry(0.32, totalH, 0.32));
      xs.forEach((cx) => {
        zs.forEach((cz) => {
          const cMat = createTrackedMat(colColor, {
            roughness: 0.32,
            metalness: 0.82,
          });
          const col = new THREE.Mesh(colGeo, cMat);
          col.position.set(cx, baseElevation + totalH / 2, cz);
          registerMesh(col, columnsItem, colColor, 2, 'columns');
        });
      });
    }

    // 6. Superstructure Beams (5.2)
    if (beamsItem) {
      const beamColor = 0x94a3b8;
      const beamXGeo = trackGeo(new THREE.BoxGeometry(villaW - 0.3, 0.34, 0.24));
      const beamZGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.34, villaD - 0.3));
      const beamLevels = hasTwoFloors
        ? [baseElevation + floorH - 0.18, baseElevation + floorH * 2 - 0.18]
        : [baseElevation + floorH - 0.18];

      beamLevels.forEach((by) => {
        [-villaD / 2 + 0.35, villaD / 2 - 0.35].forEach((bz) => {
          const bm = createTrackedMat(beamColor, { roughness: 0.55, metalness: 0.25 });
          const mesh = new THREE.Mesh(beamXGeo, bm);
          mesh.position.set(0, by, bz);
          registerMesh(mesh, beamsItem, beamColor, 2, 'beams');
        });
        [-villaW / 2 + 0.35, villaW / 2 - 0.35].forEach((bx) => {
          const bm = createTrackedMat(beamColor, { roughness: 0.55, metalness: 0.25 });
          const mesh = new THREE.Mesh(beamZGeo, bm);
          mesh.position.set(bx, by, 0);
          registerMesh(mesh, beamsItem, beamColor, 2, 'beams');
        });
      });
    }

    // 7. Superstructure Slabs & Parapet (5.3 & 5.4)
    if (slabsParapetItem) {
      const slabGeo = trackGeo(new THREE.BoxGeometry(villaW + 0.3, 0.24, villaD + 0.3));
      const s1Mat = createTrackedMat(0x64748b, { roughness: 0.72, metalness: 0.15 });
      const slab1 = new THREE.Mesh(slabGeo, s1Mat);
      slab1.position.set(0, baseElevation + floorH, 0);
      registerMesh(slab1, slabsParapetItem, 0x64748b, 2, 'slabs_parapet');

      if (hasTwoFloors) {
        const s2Mat = createTrackedMat(0x64748b, { roughness: 0.72, metalness: 0.15 });
        const slab2 = new THREE.Mesh(slabGeo, s2Mat);
        slab2.position.set(0, baseElevation + floorH * 2, 0);
        registerMesh(slab2, slabsParapetItem, 0x64748b, 2, 'slabs_parapet');
      }

      // Roof Parapet Walls (5.4)
      const roofY = baseElevation + (hasTwoFloors ? floorH * 2 : floorH) + 0.12;
      const parapetColor = 0x94a3b8;
      const parH = 0.85;
      const pXGeo = trackGeo(new THREE.BoxGeometry(villaW + 0.3, parH, 0.2));
      const pZGeo = trackGeo(new THREE.BoxGeometry(0.2, parH, villaD + 0.3));

      [-villaD / 2 - 0.05, villaD / 2 + 0.05].forEach((pz) => {
        const pMat = createTrackedMat(parapetColor, { roughness: 0.7, metalness: 0.1 });
        const pMesh = new THREE.Mesh(pXGeo, pMat);
        pMesh.position.set(0, roofY + parH / 2, pz);
        registerMesh(pMesh, slabsParapetItem, parapetColor, 2, 'slabs_parapet');
      });
      [-villaW / 2 - 0.05, villaW / 2 + 0.05].forEach((px) => {
        const pMat = createTrackedMat(parapetColor, { roughness: 0.7, metalness: 0.1 });
        const pMesh = new THREE.Mesh(pZGeo, pMat);
        pMesh.position.set(px, roofY + parH / 2, 0);
        registerMesh(pMesh, slabsParapetItem, parapetColor, 2, 'slabs_parapet');
      });
    }

    // 8. Masonry Perimeter & Interior Room Partitions (6.1..6.4)
    if (masonryItem) {
      const wallColor = 0xcbd5e1;
      const wallH = floorH - 0.24;
      const levels = hasTwoFloors
        ? [baseElevation, baseElevation + floorH + 0.12]
        : [baseElevation];

      levels.forEach((baseY) => {
        const backGeo = trackGeo(new THREE.BoxGeometry(villaW, wallH, 0.22));
        const bMat = createTrackedMat(wallColor, {
          roughness: 0.76,
          metalness: 0.05,
          opacity: 0.82,
        });
        const back = new THREE.Mesh(backGeo, bMat);
        back.position.set(0, baseY + wallH / 2, -villaD / 2);
        registerMesh(back, masonryItem, wallColor, 3, 'masonry');

        const sideGeo = trackGeo(new THREE.BoxGeometry(0.22, wallH, villaD));
        [-villaW / 2, villaW / 2].forEach((sx) => {
          const sMat = createTrackedMat(wallColor, {
            roughness: 0.76,
            metalness: 0.05,
            opacity: 0.72,
          });
          const side = new THREE.Mesh(sideGeo, sMat);
          side.position.set(sx, baseY + wallH / 2, 0);
          registerMesh(side, masonryItem, wallColor, 3, 'masonry');
        });

        const intZGeo = trackGeo(new THREE.BoxGeometry(0.16, wallH, villaD - 0.4));
        const intZMat = createTrackedMat(0x94a3b8, {
          roughness: 0.8,
          metalness: 0.04,
          opacity: 0.75,
        });
        const intZ = new THREE.Mesh(intZGeo, intZMat);
        intZ.position.set(-0.6, baseY + wallH / 2, 0);
        registerMesh(intZ, masonryItem, 0x94a3b8, 3, 'masonry');

        const intXGeo = trackGeo(new THREE.BoxGeometry(villaW - 0.4, wallH, 0.16));
        const intXMat = createTrackedMat(0x94a3b8, {
          roughness: 0.8,
          metalness: 0.04,
          opacity: 0.75,
        });
        const intX = new THREE.Mesh(intXGeo, intXMat);
        intX.position.set(0, baseY + wallH / 2, 0.4);
        registerMesh(intX, masonryItem, 0x94a3b8, 3, 'masonry');
      });
    }

    // 9. Waterproofing Roof Cap (Phase 3)
    if (waterproofItem) {
      const wpColor = 0x0ea5e9;
      const topY = baseElevation + (hasTwoFloors ? floorH * 2 : floorH) + 0.18;
      const wpGeo = trackGeo(new THREE.BoxGeometry(villaW + 0.1, 0.14, villaD + 0.1));
      const wpMat = createTrackedMat(wpColor, { roughness: 0.45, metalness: 0.25 });
      const wp = new THREE.Mesh(wpGeo, wpMat);
      wp.position.set(0, topY, 0);
      registerMesh(wp, waterproofItem, wpColor, 3);
    }

    // 10. Doors & Glazed Windows (Phase 3)
    if (openingsItem) {
      const glassColor = 0x38bdf8;
      const doorGeo = trackGeo(new THREE.BoxGeometry(1.8, 2.4, 0.18));
      const doorMat = createTrackedMat(0xc59b4e, { roughness: 0.3, metalness: 0.75 });
      const mainDoor = new THREE.Mesh(doorGeo, doorMat);
      mainDoor.position.set(0, baseElevation + 1.2, villaD / 2);
      registerMesh(mainDoor, openingsItem, 0xc59b4e, 3);

      const winGeo = trackGeo(new THREE.BoxGeometry(2.1, 1.5, 0.14));
      const winPositions: [number, number][] = [
        [-3.1, baseElevation + 1.6],
        [3.1, baseElevation + 1.6],
      ];
      if (hasTwoFloors) {
        winPositions.push(
          [-3.1, baseElevation + floorH + 1.6],
          [0, baseElevation + floorH + 1.6],
          [3.1, baseElevation + floorH + 1.6]
        );
      }
      winPositions.forEach(([wx, wy]) => {
        const wMat = createTrackedMat(glassColor, {
          roughness: 0.12,
          metalness: 0.2,
          opacity: 0.55,
        });
        const win = new THREE.Mesh(winGeo, wMat);
        win.position.set(wx, wy, villaD / 2);
        registerMesh(win, openingsItem, glassColor, 3);
      });
    }

    // 11. Interior Finishes Floor Finish (Phase 4)
    if (finishItem) {
      const finColor = 0xe2e8f0;
      const finGeo = trackGeo(new THREE.BoxGeometry(villaW - 0.5, 0.08, villaD - 0.5));
      const finMat = createTrackedMat(finColor, { roughness: 0.35, metalness: 0.1 });
      const fin = new THREE.Mesh(finGeo, finMat);
      fin.position.set(0, baseElevation + 0.04, 0);
      registerMesh(fin, finishItem, finColor, 4);
    }

    // 12. Elevator Core (Phase 2)
    if (elevatorItem) {
      const elColor = 0xc59b4e;
      const elH = hasTwoFloors ? floorH * 2 + 1.2 : floorH + 1.0;
      const elGeo = trackGeo(new THREE.BoxGeometry(1.8, elH, 1.8));
      const elMat = createTrackedMat(elColor, {
        roughness: 0.4,
        metalness: 0.65,
        opacity: 0.72,
      });
      const el = new THREE.Mesh(elGeo, elMat);
      el.position.set(2.8, baseElevation + elH / 2, -2.2);
      registerMesh(el, elevatorItem, elColor, 2);
    }

    // 13. Rooftop HVAC / MEP Units (Phase 4)
    if (mepItem) {
      const mepColor = 0x2dd4bf;
      const topY = baseElevation + (hasTwoFloors ? floorH * 2 : floorH) + 0.6;
      const unitGeo = trackGeo(new THREE.BoxGeometry(1.3, 0.75, 1.1));
      [-2.2, 2.2].forEach((ux) => {
        const uMat = createTrackedMat(mepColor, { roughness: 0.35, metalness: 0.6 });
        const unit = new THREE.Mesh(unitGeo, uMat);
        unit.position.set(ux, topY, -1.5);
        registerMesh(unit, mepItem, mepColor, 4);
      });
    }

    // 14. Hardscape / Pool (Phase 5)
    if (poolItem) {
      const poolColor = 0x0ea5e9;
      const poolGeo = trackGeo(new THREE.BoxGeometry(4.4, 0.2, 2.8));
      const poolMat = createTrackedMat(poolColor, {
        roughness: 0.1,
        metalness: 0.1,
        opacity: 0.72,
      });
      const pool = new THREE.Mesh(poolGeo, poolMat);
      pool.position.set(-7.6, 0.1, 2.2);
      registerMesh(pool, poolItem, poolColor, 5);
    }

    // 15. Optional External Boundary Wall & Gates (16.6..16.8)
    if (wallItem || gateItem || manholeItem || hasantakItem) {
      renderPerimeterBoundary(
        11.5,
        9.5,
        wallItem,
        null,
        gateItem,
        manholeItem,
        hasantakItem,
        null
      );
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
