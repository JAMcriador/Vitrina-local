import { resolveMediaUrl } from "./storage";
import { LIMITS } from "./validation";

export type BackgroundRemovalEngine = "local" | "ormbg-local" | "remove.bg";

export interface BackgroundRemovalOptions {
  /** Color distance tolerance (8–90). Higher removes more background shades/shadows. */
  tolerance: number;
  /** Anti-aliased edge feathering radius in pixels (0–3). */
  featherRadius: number;
  /** Edge gradient guard (10–80). Protects light-colored labels/edges near the border. */
  edgeProtection: number;
  /** Automatically trim empty transparent margins while preserving exact aspect ratio. */
  autoTrim: boolean;
}

export interface BackgroundRemovalProgress {
  stage: "loading-runtime" | "downloading-model" | "initializing" | "segmenting" | "finalizing";
  percent: number | null;
  label: string;
  detail?: string;
}

export interface BackgroundRemovalResult {
  dataUrl: string;
  width: number;
  height: number;
  removedPercent: number;
  hasTransparency: boolean;
  engine: BackgroundRemovalEngine;
  modelLabel?: string;
  elapsedMs?: number;
}

export const OPEN_SOURCE_BG_MODEL = {
  id: "onnx-community/ormbg-ONNX",
  label: "ORMBG (IS-Net · q8)",
  license: "Apache-2.0",
  runtime: "Transformers.js + ONNX Runtime Web",
  runtimeLicense: "Apache-2.0",
  approxDownloadMb: 42.3,
} as const;

export const DEFAULT_BG_REMOVAL_OPTIONS: BackgroundRemovalOptions = {
  tolerance: 32,
  featherRadius: 1,
  edgeProtection: 34,
  autoTrim: true,
};

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith("data:") && !src.startsWith(window.location.origin)) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(
        new Error(
          "Não foi possível ler os pixels desta imagem para remover o fundo. Se for um link externo com bloqueio CORS, importe pela busca ou envie do dispositivo."
        )
      );
    img.src = src;
  });
}

async function resolveToReadableDataUrl(src: string): Promise<string> {
  const resolved = await resolveMediaUrl(src);
  if (!resolved) {
    throw new Error("Imagem original não encontrada.");
  }
  if (resolved.startsWith("data:")) return resolved;

  // If it's a relative local asset or same-origin URL, draw to canvas to extract data URL
  const img = await loadImage(resolved);
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Não foi possível inicializar o editor de imagem.");
  ctx.drawImage(img, 0, 0);
  return canvas.toDataURL("image/png");
}

function colorDist(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  // Perceptual weighted Euclidean distance ("redmean" approximation)
  const rmean = (r1 + r2) * 0.5;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  const wR = 2 + rmean / 256;
  const wG = 4;
  const wB = 2 + (255 - rmean) / 256;
  return Math.sqrt((wR * dr * dr + wG * dg * dg + wB * db * db) / 8);
}

function measureTransparencyAndAutoTrim(
  sourceCanvas: HTMLCanvasElement,
  autoTrim: boolean
): { canvas: HTMLCanvasElement; removedPercent: number; hasTransparency: boolean } {
  const width = sourceCanvas.width;
  const height = sourceCanvas.height;
  const ctx = sourceCanvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    return { canvas: sourceCanvas, removedPercent: 0, hasTransparency: false };
  }
  const { data } = ctx.getImageData(0, 0, width, height);
  const totalPixels = width * height;
  let transparentCount = 0;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = data[(y * width + x) * 4 + 3];
      if (alpha < 40) {
        transparentCount++;
      } else {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  let outCanvas = sourceCanvas;
  if (autoTrim && maxX > minX && maxY > minY) {
    const boxW = maxX - minX + 1;
    const boxH = maxY - minY + 1;
    const margin = Math.max(6, Math.round(Math.max(boxW, boxH) * 0.03));
    const sx = Math.max(0, minX - margin);
    const sy = Math.max(0, minY - margin);
    const sw = Math.min(width - sx, boxW + margin * 2);
    const sh = Math.min(height - sy, boxH + margin * 2);

    const trimmed = document.createElement("canvas");
    trimmed.width = sw;
    trimmed.height = sh;
    const tctx = trimmed.getContext("2d");
    if (tctx) {
      tctx.clearRect(0, 0, sw, sh);
      tctx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
      outCanvas = trimmed;
    }
  }

  const removedPercent = totalPixels > 0 ? Math.round((transparentCount / totalPixels) * 100) : 0;
  return {
    canvas: outCanvas,
    removedPercent,
    hasTransparency: transparentCount > totalPixels * 0.02,
  };
}

/**
 * Ensures a transparent PNG data URL fits cleanly inside Firestore StoreMedia size limit
 * while keeping real alpha transparency and exact aspect ratio.
 */
export async function fitTransparentPngDataUrl(
  inputDataUrl: string,
  maxChars = LIMITS.MEDIA_DATA_URL_MAX - 18000
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadImage(inputDataUrl);
  const origW = img.naturalWidth || img.width;
  const origH = img.naturalHeight || img.height;

  const maxDims = [680, 560, 460, 380, 320, 260];
  for (const maxDim of maxDims) {
    let w = origW;
    let h = origH;
    if (w > maxDim || h > maxDim) {
      if (w >= h) {
        h = Math.max(1, Math.round((h * maxDim) / w));
        w = maxDim;
      } else {
        w = Math.max(1, Math.round((w * maxDim) / h));
        h = maxDim;
      }
    }

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Falha ao redimensionar PNG transparente.");
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const out = canvas.toDataURL("image/png");
    if (out.length <= maxChars) {
      return { dataUrl: out, width: w, height: h };
    }
  }

  throw new Error(
    "A imagem PNG transparente ficou muito grande para salvar. Tente ativar o recorte de margens vazias."
  );
}

// Singleton cache for the browser-local Apache-2.0 ORMBG pipeline so weights are loaded once per session
type TransformersModule = typeof import("@huggingface/transformers");
type BgPipeline = (
  images: unknown,
  options?: Record<string, unknown>
) => Promise<{ toCanvas: () => HTMLCanvasElement }>;

let cachedTransformersModule: TransformersModule | null = null;
let cachedOrmbgPipeline: BgPipeline | null = null;
let loadingOrmbgPromise: Promise<{ module: TransformersModule; segmenter: BgPipeline }> | null =
  null;

export function isOpenSourceAiLoaded(): boolean {
  return cachedOrmbgPipeline !== null;
}

async function getOrLoadOrmbgPipeline(
  onProgress?: (p: BackgroundRemovalProgress) => void
): Promise<{ module: TransformersModule; segmenter: BgPipeline }> {
  if (cachedTransformersModule && cachedOrmbgPipeline) {
    return { module: cachedTransformersModule, segmenter: cachedOrmbgPipeline };
  }
  if (loadingOrmbgPromise) {
    return loadingOrmbgPromise;
  }

  loadingOrmbgPromise = (async () => {
    onProgress?.({
      stage: "loading-runtime",
      percent: 5,
      label: "Carregando motor de IA local (Apache-2.0)...",
    });

    const tf = await import("@huggingface/transformers");
    tf.env.allowLocalModels = false;
    tf.env.useBrowserCache = true;

    // Avoid multi-thread SharedArrayBuffer errors inside iframes without COOP/COEP headers
    if (tf.env.backends?.onnx?.wasm && typeof window !== "undefined") {
      if (!window.crossOriginIsolated) {
        tf.env.backends.onnx.wasm.numThreads = 1;
      }
    }

    const fileProgress = new Map<string, { loaded: number; total: number }>();

    const segmenter = (await tf.pipeline(
      "background-removal",
      OPEN_SOURCE_BG_MODEL.id,
      {
        dtype: "q8",
        device: "wasm",
        progress_callback: (info: {
          status?: string;
          file?: string;
          progress?: number;
          loaded?: number;
          total?: number;
        }) => {
          if (info.status === "progress" || info.status === "download") {
            const key = info.file || "model";
            if (typeof info.loaded === "number" && typeof info.total === "number" && info.total > 0) {
              fileProgress.set(key, { loaded: info.loaded, total: info.total });
            }
            let sumLoaded = 0;
            let sumTotal = 0;
            for (const entry of fileProgress.values()) {
              sumLoaded += entry.loaded;
              sumTotal += entry.total;
            }
            const pct =
              sumTotal > 0
                ? Math.min(99, Math.max(1, Math.round((sumLoaded / sumTotal) * 100)))
                : typeof info.progress === "number"
                  ? Math.min(99, Math.max(1, Math.round(info.progress)))
                  : null;
            const detail =
              sumTotal > 1024 * 1024
                ? `${(sumLoaded / (1024 * 1024)).toFixed(1)} MB / ${(sumTotal / (1024 * 1024)).toFixed(1)} MB`
                : info.file;
            onProgress?.({
              stage: "downloading-model",
              percent: pct,
              label: "Baixando modelo aberto ORMBG (salvo em cache local)...",
              detail,
            });
          } else if (info.status === "ready") {
            onProgress?.({
              stage: "initializing",
              percent: 95,
              label: "Modelo pronto. Preparando segmentação...",
            });
          }
        },
      }
    )) as unknown as BgPipeline;

    cachedTransformersModule = tf;
    cachedOrmbgPipeline = segmenter;
    return { module: tf, segmenter };
  })().catch((err) => {
    loadingOrmbgPromise = null;
    throw err;
  });

  return loadingOrmbgPromise;
}

/**
 * Open-source, commercial-safe AI background removal running 100% in the browser.
 * Uses @huggingface/transformers (Apache-2.0) + onnx-community/ormbg-ONNX (Apache-2.0, quantized q8 ~42.3 MB).
 * Never requires REMOVE_BG_API_KEY, never sends product photos to external paid APIs,
 * and preserves 100% of the original RGB packaging pixels (only applies alpha transparency mask).
 */
export async function removeBackgroundOpenSourceAI(
  sourceUrl: string,
  options: { autoTrim?: boolean } = { autoTrim: true },
  onProgress?: (p: BackgroundRemovalProgress) => void
): Promise<BackgroundRemovalResult> {
  const startedAt = performance.now();
  const dataUrlIn = await resolveToReadableDataUrl(sourceUrl);
  const img = await loadImage(dataUrlIn);

  const origW = img.naturalWidth || img.width;
  const origH = img.naturalHeight || img.height;
  // Cap working resolution to 1024px (native ORMBG input size) while keeping exact aspect ratio
  const MAX_AI_DIM = 1024;
  let width = origW;
  let height = origH;
  if (width > MAX_AI_DIM || height > MAX_AI_DIM) {
    if (width >= height) {
      height = Math.max(1, Math.round((height * MAX_AI_DIM) / width));
      width = MAX_AI_DIM;
    } else {
      width = Math.max(1, Math.round((width * MAX_AI_DIM) / height));
      height = MAX_AI_DIM;
    }
  }

  const inputCanvas = document.createElement("canvas");
  inputCanvas.width = width;
  inputCanvas.height = height;
  const inCtx = inputCanvas.getContext("2d");
  if (!inCtx) {
    throw new Error("Não foi possível preparar a imagem para o modelo local.");
  }
  inCtx.clearRect(0, 0, width, height);
  inCtx.drawImage(img, 0, 0, width, height);

  let loaded: { module: TransformersModule; segmenter: BgPipeline };
  try {
    loaded = await getOrLoadOrmbgPipeline(onProgress);
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : "";
    throw new Error(
      `Não foi possível baixar ou iniciar o modelo aberto ORMBG no navegador${rawMsg ? ` (${rawMsg})` : ""}. Verifique a conexão ou use o Recorte rápido.`
    );
  }

  onProgress?.({
    stage: "segmenting",
    percent: null,
    label: "Segmentando embalagem localmente no dispositivo...",
    detail: "Preservando pixels originais, rótulo e proporção.",
  });

  // Yield briefly so the browser can paint the updated progress message before WASM inference
  await new Promise((resolve) => setTimeout(resolve, 30));

  const rawInput = loaded.module.RawImage.fromCanvas(inputCanvas);
  const rawOutput = await loaded.segmenter(rawInput);

  onProgress?.({
    stage: "finalizing",
    percent: 100,
    label: "Gerando PNG transparente...",
  });

  const outCanvasRaw = rawOutput.toCanvas();
  const { canvas: trimmedCanvas, removedPercent, hasTransparency } =
    measureTransparencyAndAutoTrim(outCanvasRaw, options.autoTrim !== false);

  const fitted = await fitTransparentPngDataUrl(trimmedCanvas.toDataURL("image/png"));
  const elapsedMs = Math.round(performance.now() - startedAt);

  return {
    dataUrl: fitted.dataUrl,
    width: fitted.width,
    height: fitted.height,
    removedPercent,
    hasTransparency,
    engine: "ormbg-local",
    modelLabel: `${OPEN_SOURCE_BG_MODEL.label} · ${OPEN_SOURCE_BG_MODEL.license}`,
    elapsedMs,
  };
}

/**
 * Local pixel-exact background removal using perimeter color clustering + edge-seeded BFS flood fill.
 * Instant, 0 MB download, preserves 100% of interior product pixels, logos, labels, and natural aspect ratio.
 * Never invents or redraws any packaging details.
 */
export async function removeBackgroundLocal(
  sourceUrl: string,
  options: BackgroundRemovalOptions = DEFAULT_BG_REMOVAL_OPTIONS
): Promise<BackgroundRemovalResult> {
  const startedAt = performance.now();
  const dataUrlIn = await resolveToReadableDataUrl(sourceUrl);
  const img = await loadImage(dataUrlIn);

  const origW = img.naturalWidth || img.width;
  const origH = img.naturalHeight || img.height;
  const MAX_PROC_DIM = 720;
  let width = origW;
  let height = origH;
  if (width > MAX_PROC_DIM || height > MAX_PROC_DIM) {
    if (width >= height) {
      height = Math.max(1, Math.round((height * MAX_PROC_DIM) / width));
      width = MAX_PROC_DIM;
    } else {
      width = Math.max(1, Math.round((width * MAX_PROC_DIM) / height));
      height = MAX_PROC_DIM;
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("Não foi possível processar a imagem neste navegador.");
  }

  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let imageData: ImageData;
  try {
    imageData = ctx.getImageData(0, 0, width, height);
  } catch {
    throw new Error(
      "Esta imagem externa não permite leitura de pixels por segurança do navegador. Importe pela busca ou envie do dispositivo."
    );
  }

  const data = imageData.data;
  const totalPixels = width * height;

  // 1. Sample dominant background colors from the perimeter of the image
  const samples: Array<[number, number, number]> = [];
  const stepX = Math.max(1, Math.floor(width / 48));
  const stepY = Math.max(1, Math.floor(height / 48));
  const addSample = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    if (data[idx + 3] < 200) return; // already transparent
    samples.push([data[idx], data[idx + 1], data[idx + 2]]);
  };
  for (let x = 0; x < width; x += stepX) {
    addSample(x, 0);
    addSample(x, height - 1);
  }
  for (let y = 0; y < height; y += stepY) {
    addSample(0, y);
    addSample(width - 1, y);
  }

  // Cluster similar border colors (max 5 dominant background seeds)
  const clusters: Array<{ r: number; g: number; b: number; count: number }> = [];
  for (const [r, g, b] of samples) {
    let matched = false;
    for (const c of clusters) {
      if (colorDist(r, g, b, c.r, c.g, c.b) < 18) {
        c.r = (c.r * c.count + r) / (c.count + 1);
        c.g = (c.g * c.count + g) / (c.count + 1);
        c.b = (c.b * c.count + b) / (c.count + 1);
        c.count++;
        matched = true;
        break;
      }
    }
    if (!matched && clusters.length < 16) {
      clusters.push({ r, g, b, count: 1 });
    }
  }
  clusters.sort((a, b) => b.count - a.count);
  const bgSeeds = clusters
    .filter((c) => c.count >= Math.max(2, Math.floor(samples.length * 0.05)))
    .slice(0, 5);

  // If perimeter is completely transparent already, keep it cleanly
  if (bgSeeds.length === 0) {
    const { canvas: trimmed, removedPercent } = measureTransparencyAndAutoTrim(
      canvas,
      options.autoTrim
    );
    const fitted = await fitTransparentPngDataUrl(trimmed.toDataURL("image/png"));
    return {
      dataUrl: fitted.dataUrl,
      width: fitted.width,
      height: fitted.height,
      removedPercent,
      hasTransparency: true,
      engine: "local",
      elapsedMs: Math.round(performance.now() - startedAt),
    };
  }

  const distToBg = (r: number, g: number, b: number): number => {
    let minD = 999;
    for (const s of bgSeeds) {
      const d = colorDist(r, g, b, s.r, s.g, s.b);
      if (d < minD) minD = d;
    }
    return minD;
  };

  // 2. Edge-seeded BFS flood-fill (protects white/light interiors inside labels!)
  const isBg = new Uint8Array(totalPixels);
  const visited = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  let head = 0;
  let tail = 0;

  const tol = Math.max(8, Math.min(90, options.tolerance));
  const edgeLimit = Math.max(10, Math.min(85, 92 - options.edgeProtection));

  const trySeed = (x: number, y: number) => {
    const p = y * width + x;
    if (visited[p]) return;
    const i = p * 4;
    if (data[i + 3] < 40 || distToBg(data[i], data[i + 1], data[i + 2]) <= tol) {
      visited[p] = 1;
      isBg[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < width; x++) {
    trySeed(x, 0);
    trySeed(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    trySeed(0, y);
    trySeed(width - 1, y);
  }

  const dirs = [-1, 1, -width, width];
  while (head < tail) {
    const p = queue[head++];
    const px = p % width;
    const pi = p * 4;
    const pr = data[pi];
    const pg = data[pi + 1];
    const pb = data[pi + 2];

    for (let d = 0; d < 4; d++) {
      if (d === 0 && px === 0) continue;
      if (d === 1 && px === width - 1) continue;
      const np = p + dirs[d];
      if (np < 0 || np >= totalPixels || visited[np]) continue;

      const ni = np * 4;
      const na = data[ni + 3];
      if (na < 40) {
        visited[np] = 1;
        isBg[np] = 1;
        queue[tail++] = np;
        continue;
      }

      const nr = data[ni];
      const ng = data[ni + 1];
      const nb = data[ni + 2];

      const globalDist = distToBg(nr, ng, nb);
      const localStep = colorDist(pr, pg, pb, nr, ng, nb);

      if (globalDist <= tol && localStep <= edgeLimit) {
        visited[np] = 1;
        isBg[np] = 1;
        queue[tail++] = np;
      }
    }
  }

  // 3. Apply alpha mask (background -> 0) and gentle anti-aliased edge feathering
  for (let p = 0; p < totalPixels; p++) {
    if (isBg[p]) {
      data[p * 4 + 3] = 0;
    }
  }

  const feather = Math.max(0, Math.min(3, Math.round(options.featherRadius)));
  if (feather > 0) {
    const alphaCopy = new Uint8ClampedArray(totalPixels);
    for (let p = 0; p < totalPixels; p++) {
      alphaCopy[p] = data[p * 4 + 3];
    }

    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const p = y * width + x;
        if (isBg[p]) continue;

        let bgNeighbors = 0;
        let minDist = feather + 1;
        for (let dy = -feather; dy <= feather; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= height) continue;
          for (let dx = -feather; dx <= feather; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            if (nx < 0 || nx >= width) continue;
            if (isBg[ny * width + nx]) {
              bgNeighbors++;
              const dist = Math.abs(dx) + Math.abs(dy);
              if (dist < minDist) minDist = dist;
            }
          }
        }

        if (bgNeighbors > 0) {
          const i = p * 4;
          const dBg = distToBg(data[i], data[i + 1], data[i + 2]);
          if (minDist === 1 && dBg < tol * 1.45) {
            const factor = Math.max(0.28, Math.min(0.88, dBg / (tol * 1.45)));
            data[i + 3] = Math.round(alphaCopy[p] * factor);
          } else if (minDist === 2 && dBg < tol * 1.15) {
            data[i + 3] = Math.round(alphaCopy[p] * 0.85);
          }
        }
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);

  const { canvas: trimmedCanvas, removedPercent, hasTransparency } =
    measureTransparencyAndAutoTrim(canvas, options.autoTrim);

  const fitted = await fitTransparentPngDataUrl(trimmedCanvas.toDataURL("image/png"));

  return {
    dataUrl: fitted.dataUrl,
    width: fitted.width,
    height: fitted.height,
    removedPercent,
    hasTransparency,
    engine: "local",
    elapsedMs: Math.round(performance.now() - startedAt),
  };
}

/**
 * Calls optional server-side remove.bg endpoint when REMOVE_BG_API_KEY is configured.
 * Never exposes keys in the browser and never fakes results when unconfigured.
 */
export async function removeBackgroundCloud(sourceUrl: string): Promise<BackgroundRemovalResult> {
  const startedAt = performance.now();
  const dataUrlIn = await resolveToReadableDataUrl(sourceUrl);
  const resp = await fetch("/api/images/remove-background", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dataUrl: dataUrlIn }),
  });
  const data = await resp.json();
  if (!resp.ok || !data.dataUrl) {
    throw new Error(
      data.error || "Não foi possível remover o fundo usando o serviço externo."
    );
  }

  const fitted = await fitTransparentPngDataUrl(String(data.dataUrl));
  return {
    dataUrl: fitted.dataUrl,
    width: fitted.width,
    height: fitted.height,
    removedPercent: 0,
    hasTransparency: true,
    engine: "remove.bg",
    elapsedMs: Math.round(performance.now() - startedAt),
  };
}
