import * as pdfjsLib from 'pdfjs-dist';

export interface VectorSnapPoint {
  x: number; // 0..1000 normalized width
  y: number; // 0..1000 normalized height
  kind: 'corner' | 'endpoint';
}

export interface VectorSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface PageVectorGeometry {
  isVector: boolean;
  snapPoints: VectorSnapPoint[];
  segments: VectorSegment[];
}

export interface SnapResult {
  x: number;
  y: number;
  kind: 'corner' | 'endpoint' | 'segment';
}

const MAX_SNAP_POINTS = 12_000;
const MAX_SEGMENTS = 12_000;

/**
 * Extracts vector geometry (endpoints, corners, line segments) from a PDF.js
 * page using page.getOperatorList(), transforming all coordinates through the
 * CTM stack + PageViewport.transform into normalized 0..1000 SVG coords.
 * If no meaningful vector paths are present (e.g., raster/scanned PDF),
 * returns isVector = false so UI transitions seamlessly to free-click mode.
 */
const PDF_DRAW_OPS = {
  moveTo: 0,
  lineTo: 1,
  curveTo: 2,
  quadraticCurveTo: 3,
  closePath: 4,
} as const;

export async function extractVectorGeometryFromPage(
  page: pdfjsLib.PDFPageProxy,
  viewport: pdfjsLib.PageViewport
): Promise<PageVectorGeometry> {
  try {
    const opList = await page.getOperatorList();
    const { fnArray, argsArray } = opList;
    const { OPS, Util } = pdfjsLib;

    const ctmStack: number[][] = [];
    let currentCtm: number[] = [1, 0, 0, 1, 0, 0];

    const snapPoints: VectorSnapPoint[] = [];
    const segments: VectorSegment[] = [];
    const seenPointCells = new Set<number>();

    const vpW = Math.max(1, viewport.width);
    const vpH = Math.max(1, viewport.height);
    const vpMatrix = viewport.transform;

    const projectPoint = (px: number, py: number): { x: number; y: number } | null => {
      if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
      const combined = Util.transform(vpMatrix, currentCtm);
      const vx = combined[0] * px + combined[2] * py + combined[4];
      const vy = combined[1] * px + combined[3] * py + combined[5];
      const nx = (vx / vpW) * 1000;
      const ny = (vy / vpH) * 1000;
      if (!Number.isFinite(nx) || !Number.isFinite(ny)) return null;
      if (nx < -25 || nx > 1025 || ny < -25 || ny > 1025) return null;
      return {
        x: Math.max(0, Math.min(1000, Math.round(nx * 10) / 10)),
        y: Math.max(0, Math.min(1000, Math.round(ny * 10) / 10)),
      };
    };

    const addPoint = (pt: { x: number; y: number }, kind: 'corner' | 'endpoint') => {
      if (snapPoints.length >= MAX_SNAP_POINTS) return;
      // Spatial dedup cell (~1.2 normalized units)
      const cx = Math.round(pt.x / 1.2);
      const cy = Math.round(pt.y / 1.2);
      const cellKey = cx * 2048 + cy;
      if (seenPointCells.has(cellKey)) return;
      seenPointCells.add(cellKey);
      snapPoints.push({ x: pt.x, y: pt.y, kind });
    };

    const addSegment = (a: { x: number; y: number }, b: { x: number; y: number }) => {
      if (segments.length >= MAX_SEGMENTS) return;
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      if (dist < 1.5) return;
      segments.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
    };

    const pushRect = (x: number, y: number, w: number, h: number) => {
      const p1 = projectPoint(x, y);
      const p2 = projectPoint(x + w, y);
      const p3 = projectPoint(x + w, y + h);
      const p4 = projectPoint(x, y + h);
      if (p1) addPoint(p1, 'corner');
      if (p2) addPoint(p2, 'corner');
      if (p3) addPoint(p3, 'corner');
      if (p4) addPoint(p4, 'corner');
      if (p1 && p2) addSegment(p1, p2);
      if (p2 && p3) addSegment(p2, p3);
      if (p3 && p4) addSegment(p3, p4);
      if (p4 && p1) addSegment(p4, p1);
    };

    const processDrawOpsData = (data: ArrayLike<number>) => {
      let curX = 0;
      let curY = 0;
      let startX = 0;
      let startY = 0;
      let hasCur = false;

      for (let j = 0, len = data.length; j < len; ) {
        const subOp = data[j++];
        if (subOp === PDF_DRAW_OPS.moveTo) {
          const x = data[j++];
          const y = data[j++];
          curX = x;
          curY = y;
          startX = x;
          startY = y;
          hasCur = true;
          const p = projectPoint(x, y);
          if (p) addPoint(p, 'endpoint');
        } else if (subOp === PDF_DRAW_OPS.lineTo) {
          const x = data[j++];
          const y = data[j++];
          const prevPt = hasCur ? projectPoint(curX, curY) : null;
          const nextPt = projectPoint(x, y);
          if (nextPt) addPoint(nextPt, 'corner');
          if (prevPt && nextPt) addSegment(prevPt, nextPt);
          curX = x;
          curY = y;
          hasCur = true;
        } else if (subOp === PDF_DRAW_OPS.curveTo) {
          j += 4; // skip control points c1x, c1y, c2x, c2y
          const x = data[j++];
          const y = data[j++];
          const prevPt = hasCur ? projectPoint(curX, curY) : null;
          const nextPt = projectPoint(x, y);
          if (nextPt) addPoint(nextPt, 'endpoint');
          if (prevPt && nextPt) addSegment(prevPt, nextPt);
          curX = x;
          curY = y;
          hasCur = true;
        } else if (subOp === PDF_DRAW_OPS.quadraticCurveTo) {
          j += 2; // skip cx, cy
          const x = data[j++];
          const y = data[j++];
          const prevPt = hasCur ? projectPoint(curX, curY) : null;
          const nextPt = projectPoint(x, y);
          if (nextPt) addPoint(nextPt, 'endpoint');
          if (prevPt && nextPt) addSegment(prevPt, nextPt);
          curX = x;
          curY = y;
          hasCur = true;
        } else if (subOp === PDF_DRAW_OPS.closePath) {
          if (hasCur) {
            const pCur = projectPoint(curX, curY);
            const pStart = projectPoint(startX, startY);
            if (pCur && pStart) addSegment(pCur, pStart);
            curX = startX;
            curY = startY;
          }
        } else {
          break;
        }
      }
    };

    let standaloneCur: { x: number; y: number } | null = null;
    let standaloneStart: { x: number; y: number } | null = null;

    for (let i = 0; i < fnArray.length; i++) {
      const fn = fnArray[i];
      const args = argsArray[i];

      if (fn === OPS.save) {
        ctmStack.push([...currentCtm]);
      } else if (fn === OPS.restore) {
        const popped = ctmStack.pop();
        if (popped) currentCtm = popped;
      } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
        currentCtm = Util.transform(currentCtm, args);
      } else if (fn === OPS.constructPath && Array.isArray(args)) {
        // pdfjs-dist v6 format: [op, [Float32Array], minMax]
        if (
          args.length >= 2 &&
          Array.isArray(args[1]) &&
          args[1][0] &&
          typeof args[1][0].length === 'number' &&
          typeof args[0] === 'number'
        ) {
          processDrawOpsData(args[1][0] as ArrayLike<number>);
        } else if (Array.isArray(args[0]) && Array.isArray(args[1])) {
          // Legacy pdfjs format: [opsArray, coordsArray]
          const subOps = args[0] as number[];
          const coords = args[1] as number[];
          let k = 0;
          let cur: { x: number; y: number } | null = null;
          let start: { x: number; y: number } | null = null;
          for (const subOp of subOps) {
            if (subOp === OPS.moveTo) {
              const p = projectPoint(coords[k++], coords[k++]);
              if (p) addPoint(p, 'endpoint');
              cur = p;
              start = p;
            } else if (subOp === OPS.lineTo) {
              const p = projectPoint(coords[k++], coords[k++]);
              if (p) addPoint(p, 'corner');
              if (cur && p) addSegment(cur, p);
              cur = p;
            } else if (subOp === OPS.rectangle) {
              const rx = coords[k++];
              const ry = coords[k++];
              const rw = coords[k++];
              const rh = coords[k++];
              pushRect(rx, ry, rw, rh);
              cur = projectPoint(rx, ry);
              start = cur;
            } else if (subOp === OPS.curveTo) {
              k += 4;
              const p = projectPoint(coords[k++], coords[k++]);
              if (p) addPoint(p, 'endpoint');
              if (cur && p) addSegment(cur, p);
              cur = p;
            } else if (subOp === OPS.curveTo2 || subOp === OPS.curveTo3) {
              k += 2;
              const p = projectPoint(coords[k++], coords[k++]);
              if (p) addPoint(p, 'endpoint');
              if (cur && p) addSegment(cur, p);
              cur = p;
            } else if (subOp === OPS.closePath) {
              if (cur && start) addSegment(cur, start);
              cur = start;
            }
          }
        }
      } else if (fn === OPS.rectangle && Array.isArray(args) && args.length >= 4) {
        pushRect(args[0], args[1], args[2], args[3]);
      } else if (fn === OPS.moveTo && Array.isArray(args) && args.length >= 2) {
        const p = projectPoint(args[0], args[1]);
        if (p) addPoint(p, 'endpoint');
        standaloneCur = p;
        standaloneStart = p;
      } else if (fn === OPS.lineTo && Array.isArray(args) && args.length >= 2) {
        const p = projectPoint(args[0], args[1]);
        if (p) addPoint(p, 'corner');
        if (standaloneCur && p) addSegment(standaloneCur, p);
        standaloneCur = p;
      } else if (fn === OPS.closePath) {
        if (standaloneCur && standaloneStart) {
          addSegment(standaloneCur, standaloneStart);
        }
        standaloneCur = standaloneStart;
      }

      if (snapPoints.length >= MAX_SNAP_POINTS && segments.length >= MAX_SEGMENTS) {
        break;
      }
    }

    const isVector = snapPoints.length >= 12 || segments.length >= 8;
    return { isVector, snapPoints, segments };
  } catch {
    return { isVector: false, snapPoints: [], segments: [] };
  }
}

/**
 * Finds nearest magnetic corner/endpoint snap target, or falls back to
 * nearest perpendicular segment point within maxDistNorm (0..1000 scale).
 */
export function findNearestSnapTarget(
  pt: { x: number; y: number },
  snapPoints: VectorSnapPoint[],
  segments: VectorSegment[],
  maxDistNorm = 14
): SnapResult | null {
  let bestPoint: SnapResult | null = null;
  let bestDist = maxDistNorm;

  for (let i = 0; i < snapPoints.length; i++) {
    const sp = snapPoints[i];
    const dx = sp.x - pt.x;
    const dy = sp.y - pt.y;
    if (Math.abs(dx) > bestDist || Math.abs(dy) > bestDist) continue;
    const d = Math.hypot(dx, dy);
    if (d <= bestDist) {
      bestDist = d;
      bestPoint = { x: sp.x, y: sp.y, kind: sp.kind };
    }
  }

  if (bestPoint) {
    return bestPoint;
  }

  // Secondary magnetic snap onto vector line segments
  let bestSegDist = maxDistNorm * 0.65;
  let bestSegPt: SnapResult | null = null;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const minX = Math.min(seg.x1, seg.x2) - bestSegDist;
    const maxX = Math.max(seg.x1, seg.x2) + bestSegDist;
    const minY = Math.min(seg.y1, seg.y2) - bestSegDist;
    const maxY = Math.max(seg.y1, seg.y2) + bestSegDist;
    if (pt.x < minX || pt.x > maxX || pt.y < minY || pt.y > maxY) continue;

    const vx = seg.x2 - seg.x1;
    const vy = seg.y2 - seg.y1;
    const lenSq = vx * vx + vy * vy;
    if (lenSq <= 0.0001) continue;
    const t = Math.max(
      0,
      Math.min(1, ((pt.x - seg.x1) * vx + (pt.y - seg.y1) * vy) / lenSq)
    );
    const projX = seg.x1 + t * vx;
    const projY = seg.y1 + t * vy;
    const d = Math.hypot(projX - pt.x, projY - pt.y);
    if (d <= bestSegDist) {
      bestSegDist = d;
      bestSegPt = {
        x: Math.round(projX * 10) / 10,
        y: Math.round(projY * 10) / 10,
        kind: 'segment',
      };
    }
  }

  return bestSegPt;
}

/**
 * Computes aspect-ratio-invariant pageWidthMeters from a 2-point calibration line.
 * Note: x and y are normalized 0..1000 over canvasDims (w, h).
 */
export function computePageWidthMetersFromCalibration(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  knownMeters: number,
  canvasDims: { w: number; h: number }
): number {
  if (!Number.isFinite(knownMeters) || knownMeters <= 0) return 0;
  const w = Math.max(1, canvasDims.w);
  const h = Math.max(1, canvasDims.h);
  const pixelDx = ((p2.x - p1.x) / 1000) * w;
  const pixelDy = ((p2.y - p1.y) / 1000) * h;
  const pixelLen = Math.hypot(pixelDx, pixelDy);
  if (pixelLen < 2) return 0;
  return (knownMeters / pixelLen) * w;
}

/**
 * Aspect-corrected Euclidean distance in meters along a polyline.
 */
export function computePolylineLengthMeters(
  points: Array<[number, number]>,
  pageWidthMeters: number,
  canvasDims: { w: number; h: number }
): { totalMeters: number; segmentsMeters: number[] } {
  if (points.length < 2 || pageWidthMeters <= 0) {
    return { totalMeters: 0, segmentsMeters: [] };
  }
  const aspect = Math.max(1, canvasDims.h) / Math.max(1, canvasDims.w);
  const segmentsMeters: number[] = [];
  let total = 0;

  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i - 1];
    const [x2, y2] = points[i];
    const dxNorm = (x2 - x1) / 1000;
    const dyNormAspect = ((y2 - y1) / 1000) * aspect;
    const segLen = Math.hypot(dxNorm, dyNormAspect) * pageWidthMeters;
    const rounded = Math.round(segLen * 1000) / 1000;
    segmentsMeters.push(rounded);
    total += segLen;
  }

  return {
    totalMeters: Math.round(total * 1000) / 1000,
    segmentsMeters,
  };
}

/**
 * Aspect-corrected Shoelace polygon area in square meters.
 */
export function computePolygonAreaSqMeters(
  points: Array<[number, number]>,
  pageWidthMeters: number,
  canvasDims: { w: number; h: number }
): number {
  if (points.length < 3 || pageWidthMeters <= 0) return 0;
  const aspect = Math.max(1, canvasDims.h) / Math.max(1, canvasDims.w);
  let sum = 0;

  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    const sx1 = x1 / 1000;
    const sy1 = (y1 / 1000) * aspect;
    const sx2 = x2 / 1000;
    const sy2 = (y2 / 1000) * aspect;
    sum += sx1 * sy2 - sx2 * sy1;
  }

  const area = Math.abs(sum) * 0.5 * (pageWidthMeters * pageWidthMeters);
  return Math.round(area * 1000) / 1000;
}

/**
 * Bounding box [ymin, xmin, ymax, xmax] padded cleanly for 0..1000 points/shapes.
 */
export function computeBoundingBoxFromPoints(
  points: Array<[number, number]>,
  minPad = 6
): [number, number, number, number] {
  if (points.length === 0) return [0, 0, 20, 20];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const ymin = Math.max(0, Math.round(minY - minPad));
  const xmin = Math.max(0, Math.round(minX - minPad));
  const ymax = Math.min(1000, Math.round(Math.max(ymin + 12, maxY + minPad)));
  const xmax = Math.min(1000, Math.round(Math.max(xmin + 12, maxX + minPad)));
  return [ymin, xmin, ymax, xmax];
}
