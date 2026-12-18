import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  detectTitleBlockZoneHint,
  type BoqZoneKey,
} from '../types/boq';
import {
  extractVectorGeometryFromPage,
  type VectorSegment,
} from './pdfVectorGeometry';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ShxTableCropPayload {
  label: string;
  box: [number, number, number, number]; // [ymin, xmin, ymax, xmax] 0..1000
  reason: string;
  mimeType: 'image/png';
  imageBase64: string;
}

export interface PageVectorTextContext {
  vectorTextSummary: string;
  titleBlockHint?: string;
  zoneHint?: BoqZoneKey | null;
  hasShxCorruption: boolean;
  shxTableCrops: ShxTableCropPayload[];
}

interface PositionedTextToken {
  text: string;
  x: number; // 0..1000
  y: number; // 0..1000
  isCorruptedShx: boolean;
}

const SHX_CORRUPTION_REGEX =
  /(?:\b\d+\s*0\s*(?:6|8|10|12|14|16|18|20|22|25|32)\s*(?:\/|@)|(?:^|\s)0(?:6|8|10|12|14|16|18|20|22|25|32)\s*@|\b[TY]\s*0\s*(?:8|10|12|14|16|20|25)\b|[\uFFFD\uE000-\uF8FF])/i;

const SCHEDULE_KEYWORDS_REGEX =
  /\b(?:FOOTING|COLUMN|BEAM|SLAB|TIE\s*BEAM|NECK\s*COLUMN|LINTEL|DOOR|WINDOW|SCHEDULE|REBAR|REINFORCEMENT|STIRRUPS|FOUNDATION|PLINTH|PARAPET)\b/i;

const TITLE_BLOCK_REGEX =
  /(?:DRG\.?\s*TITLE|DRAWING\s*TITLE|PROJECT|SERVICES?\s*BLOCK|GR\.?\s*VILLA|MAIN\s*VILLA|BOUNDARY\s*WALL|PRO\.?\s*GYM|GUARD\s*ROOM|MAID|DRIVER|WAREHOUSE|SHEET\s*NO)/i;

function detectGridClustersFromSegments(
  segments: VectorSegment[]
): Array<[number, number, number, number]> {
  // Filter axis-aligned lines typical of engineering schedule tables
  const axisSegs = segments.filter((s) => {
    const dx = Math.abs(s.x2 - s.x1);
    const dy = Math.abs(s.y2 - s.y1);
    const len = Math.hypot(dx, dy);
    if (len < 12) return false;
    return dx < 2.2 || dy < 2.2;
  });

  if (axisSegs.length < 16) return [];

  // Coarse 50x50 cells (20x20 grid over 0..1000) to find dense rectilinear table blocks
  const GRID = 20;
  const cellCounts = new Int32Array(GRID * GRID);

  for (const seg of axisSegs) {
    const minX = Math.max(0, Math.min(GRID - 1, Math.floor(Math.min(seg.x1, seg.x2) / 50)));
    const maxX = Math.max(0, Math.min(GRID - 1, Math.floor(Math.max(seg.x1, seg.x2) / 50)));
    const minY = Math.max(0, Math.min(GRID - 1, Math.floor(Math.min(seg.y1, seg.y2) / 50)));
    const maxY = Math.max(0, Math.min(GRID - 1, Math.floor(Math.max(seg.y1, seg.y2) / 50)));

    for (let gy = minY; gy <= maxY; gy++) {
      for (let gx = minX; gx <= maxX; gx++) {
        cellCounts[gy * GRID + gx]++;
      }
    }
  }

  // BFS connected components of cells having >= 2 axis lines
  const visited = new Uint8Array(GRID * GRID);
  const boxes: Array<[number, number, number, number]> = [];

  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      const startIdx = gy * GRID + gx;
      if (visited[startIdx] || cellCounts[startIdx] < 2) continue;

      const queue = [startIdx];
      visited[startIdx] = 1;
      let cMinX = gx;
      let cMaxX = gx;
      let cMinY = gy;
      let cMaxY = gy;
      let totalHits = 0;

      while (queue.length > 0) {
        const cur = queue.pop()!;
        totalHits += cellCounts[cur];
        const cx = cur % GRID;
        const cy = Math.floor(cur / GRID);
        if (cx < cMinX) cMinX = cx;
        if (cx > cMaxX) cMaxX = cx;
        if (cy < cMinY) cMinY = cy;
        if (cy > cMaxY) cMaxY = cy;

        const dirs = [
          [cx - 1, cy],
          [cx + 1, cy],
          [cx, cy - 1],
          [cx, cy + 1],
        ];
        for (const [nx, ny] of dirs) {
          if (nx < 0 || nx >= GRID || ny < 0 || ny >= GRID) continue;
          const nIdx = ny * GRID + nx;
          if (!visited[nIdx] && cellCounts[nIdx] >= 2) {
            visited[nIdx] = 1;
            queue.push(nIdx);
          }
        }
      }

      const ymin = Math.max(0, cMinY * 50 - 12);
      const xmin = Math.max(0, cMinX * 50 - 12);
      const ymax = Math.min(1000, (cMaxY + 1) * 50 + 12);
      const xmax = Math.min(1000, (cMaxX + 1) * 50 + 12);
      const bw = xmax - xmin;
      const bh = ymax - ymin;

      // Ignore tiny decorations or full-page architectural plan grids (>72% area)
      if (bw >= 95 && bh >= 65 && bw * bh < 700_000 && totalHits >= 14) {
        boxes.push([ymin, xmin, ymax, xmax]);
      }
    }
  }

  return boxes;
}

function enhanceHighContrastGrayscaleCrop(
  sourceCanvas: HTMLCanvasElement,
  box: [number, number, number, number]
): string | null {
  const [ymin, xmin, ymax, xmax] = box;
  const sx = Math.max(0, Math.floor((xmin / 1000) * sourceCanvas.width));
  const sy = Math.max(0, Math.floor((ymin / 1000) * sourceCanvas.height));
  const sw = Math.min(
    sourceCanvas.width - sx,
    Math.max(40, Math.ceil(((xmax - xmin) / 1000) * sourceCanvas.width))
  );
  const sh = Math.min(
    sourceCanvas.height - sy,
    Math.max(40, Math.ceil(((ymax - ymin) / 1000) * sourceCanvas.height))
  );

  if (sw < 40 || sh < 40) return null;

  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = sw;
  cropCanvas.height = sh;
  const ctx = cropCanvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, sw, sh);
  ctx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

  // Adaptive grayscale contrast boost to sharpen thin CAD lines, rebar Ø symbols & tiny schedule numbers
  try {
    const imgData = ctx.getImageData(0, 0, sw, sh);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      // Stretch contrast: dark ink (< 165) snaps toward black; paper background (> 218) snaps pure white
      let nextVal: number;
      if (lum <= 145) {
        nextVal = Math.max(0, Math.round(lum * 0.35));
      } else if (lum >= 218) {
        nextVal = 255;
      } else {
        nextVal = Math.round(((lum - 145) / (218 - 145)) * 220);
      }
      d[i] = nextVal;
      d[i + 1] = nextVal;
      d[i + 2] = nextVal;
      d[i + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
  } catch {
    // Keep clean unenhanced crop if pixel access fails
  }

  const dataUrl = cropCanvas.toDataURL('image/png');
  const comma = dataUrl.indexOf(',');
  const base64 = comma !== -1 ? dataUrl.slice(comma + 1) : '';
  // Guard individual crop payload (< 2.2 MB base64)
  if (!base64 || base64.length > 2_900_000) return null;
  return base64;
}

/**
 * Extracts spatial vector PDF text + coordinates via pdfjs-dist,
 * detects Title Block building/zone identity, detects AutoCAD SHX glyph corruption
 * (such as Ø -> 0 or stroked glyphs in schedule tables), and generates focused
 * 250-300 DPI high-contrast grayscale crops of schedule tables when needed.
 */
export async function extractPageTextAndShxTableCrops(
  singlePagePdfBytes: Uint8Array
): Promise<PageVectorTextContext> {
  if (typeof document === 'undefined') {
    return {
      vectorTextSummary: '',
      hasShxCorruption: false,
      shxTableCrops: [],
    };
  }

  let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
  let pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;

  try {
    loadingTask = pdfjsLib.getDocument({ data: singlePagePdfBytes.slice() });
    pdfDoc = await loadingTask.promise;
    const page = await pdfDoc.getPage(1);

    const baseVp = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();
    const tokens: PositionedTextToken[] = [];
    const vpW = Math.max(1, baseVp.width);
    const vpH = Math.max(1, baseVp.height);

    let anyShxCorruption = false;

    for (const rawItem of textContent.items) {
      const item = rawItem as { str?: string; transform?: number[] };
      const str = (item.str || '').trim();
      if (!str) continue;

      let nx = 0;
      let ny = 0;
      if (Array.isArray(item.transform) && item.transform.length >= 6) {
        const combined = pdfjsLib.Util.transform(
          baseVp.transform,
          item.transform
        );
        nx = Math.max(
          0,
          Math.min(1000, Math.round((combined[4] / vpW) * 1000))
        );
        ny = Math.max(
          0,
          Math.min(1000, Math.round((combined[5] / vpH) * 1000))
        );
      }

      const isCorrupted = SHX_CORRUPTION_REGEX.test(str);
      if (isCorrupted) anyShxCorruption = true;

      tokens.push({
        text: str,
        x: nx,
        y: ny,
        isCorruptedShx: isCorrupted,
      });
    }

    // Group tokens into horizontal reading lines
    const rowBuckets = new Map<number, PositionedTextToken[]>();
    for (const tok of tokens) {
      const bucket = Math.round(tok.y / 6);
      const list = rowBuckets.get(bucket) ?? [];
      list.push(tok);
      rowBuckets.set(bucket, list);
    }

    const sortedRows = Array.from(rowBuckets.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, rowTokens]) => {
        rowTokens.sort((a, b) => a.x - b.x);
        const avgY = Math.round(
          rowTokens.reduce((s, t) => s + t.y, 0) / rowTokens.length
        );
        const minX = rowTokens[0]?.x ?? 0;
        const maxX = rowTokens[rowTokens.length - 1]?.x ?? 0;
        const lineText = rowTokens.map((t) => t.text).join(' ');
        const hasCorruption = rowTokens.some((t) => t.isCorruptedShx);
        return { avgY, minX, maxX, lineText, hasCorruption };
      });

    // Identify title-block lines (typically right margin x>=650 or bottom y>=760 or title keywords)
    const titleBlockLines = sortedRows.filter(
      (r) =>
        TITLE_BLOCK_REGEX.test(r.lineText) ||
        (r.minX >= 700 && r.avgY >= 600) ||
        r.avgY >= 860
    );

    const titleBlockHint = titleBlockLines
      .map((r) => r.lineText)
      .join(' | ')
      .slice(0, 450)
      .trim();

    const zoneHint = detectTitleBlockZoneHint(titleBlockHint);

    // Format compact spatial text dump (up to ~9,500 chars)
    const summaryParts: string[] = [];
    if (titleBlockHint) {
      summaryParts.push(
        `[TITLE_BLOCK_CANDIDATES]: ${titleBlockHint}${zoneHint ? ` (Zone Hint: ${zoneHint})` : ''}`
      );
    }

    let charCount = summaryParts.join('\n').length;
    for (const r of sortedRows) {
      const line = `[y=${r.avgY},x=${r.minX}] ${r.lineText}`;
      if (charCount + line.length + 1 > 9500) break;
      summaryParts.push(line);
      charCount += line.length + 1;
    }

    // Detect schedule grid clusters & crop high-contrast grayscale table images if SHX corruption or vectorized tables exist
    const geo = await extractVectorGeometryFromPage(page, baseVp);
    const gridCandidates = detectGridClustersFromSegments(geo.segments);

    const suspectBoxes: Array<{
      box: [number, number, number, number];
      label: string;
      reason: string;
    }> = [];

    for (const box of gridCandidates) {
      const [ymin, xmin, ymax, xmax] = box;
      const tokensInside = tokens.filter(
        (t) => t.x >= xmin && t.x <= xmax && t.y >= ymin && t.y <= ymax
      );
      const boxText = tokensInside.map((t) => t.text).join(' ');
      const corruptedInside = tokensInside.some((t) => t.isCorruptedShx);
      const hasScheduleKw = SCHEDULE_KEYWORDS_REGEX.test(boxText);
      const sparseVectorShxTable =
        geo.isVector && tokensInside.length <= 12;

      if (corruptedInside || hasScheduleKw || sparseVectorShxTable) {
        const label =
          (boxText.match(SCHEDULE_KEYWORDS_REGEX)?.[0] || 'Schedule Table').toUpperCase();
        const reason = corruptedInside
          ? 'AutoCAD SHX character corruption detected (e.g. Ø -> 0); inspect visual digits & Ø diameter separately'
          : sparseVectorShxTable
            ? 'Vectorized/SHX schedule table grid with sparse PDF text; inspect visual crop'
            : 'Engineering schedule table zoom crop at high-contrast grayscale';
        suspectBoxes.push({ box, label, reason });
      }
    }

    // Also, if SHX corruption tokens appeared outside detected grids, create a box around nearby corrupted tokens
    if (suspectBoxes.length === 0 && anyShxCorruption) {
      const corrupted = tokens.filter((t) => t.isCorruptedShx);
      if (corrupted.length > 0) {
        let ymin = 1000;
        let xmin = 1000;
        let ymax = 0;
        let xmax = 0;
        for (const t of corrupted) {
          if (t.y < ymin) ymin = t.y;
          if (t.x < xmin) xmin = t.x;
          if (t.y > ymax) ymax = t.y;
          if (t.x > xmax) xmax = t.x;
        }
        suspectBoxes.push({
          box: [
            Math.max(0, ymin - 80),
            Math.max(0, xmin - 90),
            Math.min(1000, ymax + 100),
            Math.min(1000, xmax + 120),
          ],
          label: 'SHX REBAR SCHEDULE',
          reason:
            'AutoCAD SHX font corruption detected in rebar text; inspect visual Ø symbol & spacing',
        });
      }
    }

    const shxTableCrops: ShxTableCropPayload[] = [];
    if (suspectBoxes.length > 0) {
      const selected = suspectBoxes.slice(0, 3);
      // Render at high contrast 250-300 DPI equivalent (~2400px longest side)
      const longestSide = Math.max(baseVp.width, baseVp.height, 1);
      const cropScale = Math.min(3.2, Math.max(1.8, 2500 / longestSide));
      const hiVp = page.getViewport({ scale: cropScale });

      const fullCanvas = document.createElement('canvas');
      fullCanvas.width = Math.round(hiVp.width);
      fullCanvas.height = Math.round(hiVp.height);
      const ctx = fullCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, fullCanvas.width, fullCanvas.height);
        await page.render({
          canvas: fullCanvas,
          canvasContext: ctx,
          viewport: hiVp,
        }).promise;

        for (const entry of selected) {
          const b64 = enhanceHighContrastGrayscaleCrop(fullCanvas, entry.box);
          if (b64) {
            shxTableCrops.push({
              label: entry.label,
              box: entry.box,
              reason: entry.reason,
              mimeType: 'image/png',
              imageBase64: b64,
            });
          }
        }
      }
    }

    return {
      vectorTextSummary: summaryParts.join('\n'),
      titleBlockHint: titleBlockHint || undefined,
      zoneHint,
      hasShxCorruption: anyShxCorruption || shxTableCrops.length > 0,
      shxTableCrops,
    };
  } catch {
    return {
      vectorTextSummary: '',
      hasShxCorruption: false,
      shxTableCrops: [],
    };
  } finally {
    try {
      await loadingTask?.destroy();
    } catch {
      // ignore destroy cleanup errors
    }
  }
}
