export type ImageBgCategory = "png-transparent" | "white-bg" | "uniform-bg" | "photo";

export interface ImageQualityAnalysis {
  bgCategory: ImageBgCategory;
  bgPriority: 1 | 2 | 3 | 4;
  bgLabel: string;
  hasAlpha: boolean;
  whiteBorderPercent: number;
  uniformBorderPercent: number;
  isHighRes: boolean;
}

const PRIORITY_MAP: Record<ImageBgCategory, { priority: 1 | 2 | 3 | 4; label: string }> = {
  "png-transparent": { priority: 1, label: "PNG transparente" },
  "white-bg": { priority: 2, label: "Fundo branco" },
  "uniform-bg": { priority: 3, label: "Fundo uniforme" },
  photo: { priority: 4, label: "Foto de produto" },
};

function colorDist(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/**
 * Inspects real border pixels of a CORS-enabled image thumbnail to classify background type:
 * 1. PNG/WebP with real alpha transparency along borders
 * 2. White background (ideal for direct use on white banner cards without removal)
 * 3. Uniform solid/studio background
 * 4. Other product photograph
 * Never invents quality flags; returns null if CORS or decoding fails.
 */
export async function analyzeImageBackground(
  thumbnailUrl: string,
  meta: { width?: number | null; height?: number | null; format?: string }
): Promise<ImageQualityAnalysis | null> {
  if (!thumbnailUrl) return null;

  const isHighRes = Boolean(
    typeof meta.width === "number" &&
      typeof meta.height === "number" &&
      meta.width >= 600 &&
      meta.height >= 600
  );

  const img = await new Promise<HTMLImageElement | null>((resolve) => {
    const el = new Image();
    el.crossOrigin = "anonymous";
    const timer = window.setTimeout(() => {
      el.src = "";
      resolve(null);
    }, 5000);
    el.onload = () => {
      window.clearTimeout(timer);
      resolve(el);
    };
    el.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    el.src = thumbnailUrl;
  });

  if (!img) return null;

  const sampleW = Math.min(96, Math.max(16, img.naturalWidth || img.width || 64));
  const sampleH = Math.min(96, Math.max(16, img.naturalHeight || img.height || 64));

  const canvas = document.createElement("canvas");
  canvas.width = sampleW;
  canvas.height = sampleH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  ctx.clearRect(0, 0, sampleW, sampleH);
  ctx.drawImage(img, 0, 0, sampleW, sampleH);

  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, sampleW, sampleH).data;
  } catch {
    return null;
  }

  // Sample 2-pixel ring around the perimeter
  const borderPixels: Array<[number, number, number, number]> = [];
  for (let y = 0; y < sampleH; y++) {
    for (let x = 0; x < sampleW; x++) {
      if (x < 2 || x >= sampleW - 2 || y < 2 || y >= sampleH - 2) {
        const idx = (y * sampleW + x) * 4;
        borderPixels.push([data[idx], data[idx + 1], data[idx + 2], data[idx + 3]]);
      }
    }
  }

  if (borderPixels.length === 0) return null;

  let alphaTransparentCount = 0;
  let whiteCount = 0;
  const opaqueSamples: Array<[number, number, number]> = [];

  for (const [r, g, b, a] of borderPixels) {
    if (a < 200) {
      alphaTransparentCount++;
      continue;
    }
    opaqueSamples.push([r, g, b]);
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC - minC;
    // Near-white with very low saturation (pure studio white or faint off-white)
    if (r >= 228 && g >= 228 && b >= 228 && sat <= 18) {
      whiteCount++;
    }
  }

  const alphaRatio = alphaTransparentCount / borderPixels.length;
  const whiteRatio = whiteCount / borderPixels.length;

  // Dominant border color cluster for uniform background detection
  let maxClusterCount = 0;
  if (opaqueSamples.length > 0) {
    const clusters: Array<{ r: number; g: number; b: number; count: number }> = [];
    for (const [r, g, b] of opaqueSamples) {
      let matched = false;
      for (const c of clusters) {
        if (colorDist(r, g, b, c.r, c.g, c.b) <= 28) {
          c.r = (c.r * c.count + r) / (c.count + 1);
          c.g = (c.g * c.count + g) / (c.count + 1);
          c.b = (c.b * c.count + b) / (c.count + 1);
          c.count++;
          matched = true;
          break;
        }
      }
      if (!matched && clusters.length < 24) {
        clusters.push({ r, g, b, count: 1 });
      }
    }
    for (const c of clusters) {
      if (c.count > maxClusterCount) maxClusterCount = c.count;
    }
  }

  const uniformRatio =
    opaqueSamples.length > 0 ? maxClusterCount / borderPixels.length : 0;

  let bgCategory: ImageBgCategory = "photo";
  const fmt = (meta.format || "").toUpperCase();
  if (alphaRatio >= 0.08 && (fmt === "PNG" || fmt === "WEBP" || alphaRatio >= 0.15)) {
    bgCategory = "png-transparent";
  } else if (whiteRatio >= 0.62) {
    bgCategory = "white-bg";
  } else if (uniformRatio >= 0.62) {
    bgCategory = "uniform-bg";
  } else {
    bgCategory = "photo";
  }

  const info = PRIORITY_MAP[bgCategory];
  return {
    bgCategory,
    bgPriority: info.priority,
    bgLabel: info.label,
    hasAlpha: alphaRatio >= 0.08,
    whiteBorderPercent: Math.round(whiteRatio * 100),
    uniformBorderPercent: Math.round(uniformRatio * 100),
    isHighRes,
  };
}

/**
 * Sorts product search results by the required priority order:
 * 1) PNG with transparent background
 * 2) High-resolution images with white background
 * 3) Images with uniform background
 * 4) Other product photos as alternative
 * While keeping exact gramatura matches ahead of mismatched gramaturas when a weight was searched.
 */
export function sortResultsByQuality<
  T extends {
    hasImage: boolean;
    quantityMatch: "exact" | "different" | "unknown" | "not_specified";
    isHighRes?: boolean;
    imageWidth?: number | null;
    imageHeight?: number | null;
    imageFormat?: string;
    isBrazil?: boolean;
    quality?: ImageQualityAnalysis | null;
  },
>(items: T[], hasTargetQuantity: boolean): T[] {
  const qtyOrder: Record<string, number> = {
    exact: 0,
    unknown: 1,
    not_specified: 1,
    different: 2,
  };

  return [...items].sort((a, b) => {
    // Always put items with actual photos first
    if (a.hasImage !== b.hasImage) return a.hasImage ? -1 : 1;

    // Never hide an exact weight match behind a different weight
    if (hasTargetQuantity && a.quantityMatch !== b.quantityMatch) {
      return (qtyOrder[a.quantityMatch] ?? 1) - (qtyOrder[b.quantityMatch] ?? 1);
    }

    // Required background priority: transparent PNG > white high-res > uniform > photo
    const pa = a.quality?.bgPriority ?? (a.imageFormat === "PNG" ? 1 : 4);
    const pb = b.quality?.bgPriority ?? (b.imageFormat === "PNG" ? 1 : 4);
    if (pa !== pb) return pa - pb;

    // Prefer high resolution (>= 600x600 px) within the same background tier
    const hiA = a.isHighRes ? 0 : 1;
    const hiB = b.isHighRes ? 0 : 1;
    if (hiA !== hiB) return hiA - hiB;

    // Prefer larger pixel area
    const areaA = (a.imageWidth || 0) * (a.imageHeight || 0);
    const areaB = (b.imageWidth || 0) * (b.imageHeight || 0);
    if (areaA !== areaB) return areaB - areaA;

    // Prefer Brazilian products on ties
    if (Boolean(a.isBrazil) !== Boolean(b.isBrazil)) return a.isBrazil ? -1 : 1;
    return 0;
  });
}
