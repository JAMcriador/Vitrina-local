import "dotenv/config";
import express, { Request, Response } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === "production";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

interface MarketingRequestBody {
  storeName?: string;
  segment?: string;
  productName?: string;
  price?: number;
  promoPrice?: number;
  goal?: string;
  channel?: string;
  tone?: string;
  extraNotes?: string;
}

function formatBrl(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  // Healthcheck
  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // Open Food Facts public API integration (no API keys required)
  // Docs: https://openfoodfacts.github.io/openfoodfacts-server/api/
  // Data license: ODbL | Packaging images license: CC BY-SA 3.0
  const OFF_USER_AGENT = "VitrineLocal/1.0 (https://vitrinelocal.app; contato@vitrinelocal.app)";

  type QuantityMatchStatus = "exact" | "different" | "unknown" | "not_specified";

  interface OpenFoodFactsResult {
    id: string;
    code: string;
    name: string;
    brand: string;
    quantity: string;
    normalizedQuantityGramsOrMl: number | null;
    unitGroup: "mass" | "volume" | null;
    quantityMatch: QuantityMatchStatus;
    imageUrl: string;
    thumbnailUrl: string;
    imageWidth: number | null;
    imageHeight: number | null;
    isHighRes: boolean;
    imageFormat: "JPG" | "JPEG" | "PNG" | "WEBP" | "OUTRO";
    hasImage: boolean;
    isBrazil: boolean;
    provider: "Open Food Facts";
    license: string;
    sourceUrl: string;
  }

  interface ParsedQuantity {
    raw: string;
    value: number;
    unitGroup: "mass" | "volume";
    display: string;
    cleanedText: string;
  }

  // Bounded in-memory caches respecting Open Food Facts rate limits
  interface OffSearchResponse {
    query: string;
    searchMode: "text" | "barcode";
    targetQuantity: string | null;
    provider: string;
    license: string;
    results: OpenFoodFactsResult[];
  }
  interface CacheEntry<T> {
    expiresAt: number;
    value: T;
  }
  const offSearchCache = new Map<string, CacheEntry<OffSearchResponse>>();
  const offBarcodeCache = new Map<string, CacheEntry<OffSearchResponse>>();
  const MAX_CACHE_ENTRIES = 200;

  function getCached<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
    const entry = map.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      map.delete(key);
      return null;
    }
    return entry.value;
  }

  function setCached<T>(map: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number) {
    if (map.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = map.keys().next().value;
      if (oldestKey) map.delete(oldestKey);
    }
    map.set(key, { expiresAt: Date.now() + ttlMs, value });
  }

  // Simple sliding-window outbound rate limiter matching OFF guidelines
  // Product endpoint: <= 80 req/min (limit 100/min) | Search endpoint: <= 10 req/min
  const searchTimestamps: number[] = [];
  const productTimestamps: number[] = [];

  function allowOutboundRequest(bucket: number[], maxPerMinute: number): boolean {
    const now = Date.now();
    const cutoff = now - 60_000;
    while (bucket.length > 0 && bucket[0] < cutoff) {
      bucket.shift();
    }
    if (bucket.length >= maxPerMinute) return false;
    bucket.push(now);
    return true;
  }

  const ALLOWED_IMAGE_HOST_EXACT = new Set([
    "images.openfoodfacts.org",
    "static.openfoodfacts.org",
    "world.openfoodfacts.org",
    "br.openfoodfacts.org",
    "images.openfoodfacts.net",
  ]);

  const ALLOWED_IMAGE_HOST_SUFFIXES = [
    ".openfoodfacts.org",
    ".openfoodfacts.net",
  ];

  function isPrivateOrReservedIp(address: string): boolean {
    const normalized = address.toLowerCase().trim();
    if (normalized.startsWith("::ffff:")) {
      return isPrivateOrReservedIp(normalized.slice(7));
    }
    if (
      normalized === "::1" ||
      normalized === "::" ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd") ||
      normalized.startsWith("fe80:")
    ) {
      return true;
    }
    const parts = normalized.split(".");
    if (parts.length !== 4) return false;
    const nums = parts.map((p) => Number(p));
    if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = nums;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }

  function isAllowedImageHostname(hostname: string): boolean {
    const host = hostname.toLowerCase().trim();
    if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
      return false;
    }
    if (ALLOWED_IMAGE_HOST_EXACT.has(host)) return true;
    return ALLOWED_IMAGE_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
  }

  async function assertSafeImageUrl(rawUrl: string): Promise<URL> {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new Error("URL de imagem inválida.");
    }
    if (parsed.protocol !== "https:") {
      throw new Error("Apenas URLs HTTPS do Open Food Facts são permitidas.");
    }
    if (parsed.username || parsed.password) {
      throw new Error("URLs com credenciais embutidas não são permitidas.");
    }
    if (!isAllowedImageHostname(parsed.hostname)) {
      throw new Error("Origem de imagem não autorizada para importação direta.");
    }
    if (isPrivateOrReservedIp(parsed.hostname)) {
      throw new Error("Endereço de rede não permitido.");
    }
    const { lookup } = await import("dns/promises");
    const records = await lookup(parsed.hostname, { all: true });
    if (!records.length || records.some((r) => isPrivateOrReservedIp(r.address))) {
      throw new Error("Destino de imagem bloqueado por política de segurança.");
    }
    return parsed;
  }

  function sanitizeSearchTerm(value: unknown, maxLen: number): string {
    if (typeof value !== "string") return "";
    return value.replace(/[\r\n\t]+/g, " ").trim().slice(0, maxLen);
  }

  function escapeLuceneTerm(term: string): string {
    // Strip characters that can alter OpenSearch / Lucene boolean queries
    return term.replace(/[+\-=&|><!(){}[\]^"~*?:\\/]/g, " ").replace(/\s+/g, " ").trim();
  }

  function stripDiacritics(term: string): string {
    return term.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  function detectImageFormat(url: string): "JPG" | "JPEG" | "PNG" | "WEBP" | "OUTRO" {
    const clean = url.split("?")[0].toLowerCase();
    if (clean.endsWith(".png")) return "PNG";
    if (clean.endsWith(".webp")) return "WEBP";
    if (clean.endsWith(".jpeg")) return "JPEG";
    if (clean.endsWith(".jpg")) return "JPG";
    return "OUTRO";
  }

  function upgradeOffImageToFull(url: string): string {
    if (!url) return "";
    return url.replace(/\.(100|200|400)\.(jpg|jpeg|png|webp)$/i, ".full.$2");
  }

  function extractOffFrontDimensions(
    raw: Record<string, unknown>
  ): { width: number | null; height: number | null } {
    const images = raw.images as Record<string, unknown> | undefined;
    if (!images || typeof images !== "object") return { width: null, height: null };

    // Search-a-Licious format: images.selected.front.{lang}.sizes.full.{w,h}
    const selected = images.selected as Record<string, unknown> | undefined;
    const selFront = selected?.front as Record<string, Record<string, unknown>> | undefined;
    if (selFront && typeof selFront === "object") {
      const preferredOrder = ["pt", "en", "fr", "es", ...Object.keys(selFront)];
      for (const lang of preferredOrder) {
        const entry = selFront[lang];
        const sizes = entry?.sizes as Record<string, { w?: unknown; h?: unknown }> | undefined;
        const full = sizes?.full;
        const w = Number(full?.w);
        const h = Number(full?.h);
        if (Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0) {
          return { width: Math.round(w), height: Math.round(h) };
        }
      }
    }

    // v2 API format: images.front_pt.sizes.full.{w,h}
    const directKeys = ["front_pt", "front_en", "front", "front_fr", "front_es"];
    for (const key of directKeys) {
      const entry = images[key] as Record<string, unknown> | undefined;
      const sizes = entry?.sizes as Record<string, { w?: unknown; h?: unknown }> | undefined;
      const full = sizes?.full;
      const w = Number(full?.w);
      const h = Number(full?.h);
      if (Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0) {
        return { width: Math.round(w), height: Math.round(h) };
      }
    }

    return { width: null, height: null };
  }

  function parseQuantityFromText(text: string): ParsedQuantity | null {
    // Matches e.g. "3kg", "3 kg", "3000 g", "2L", "2 lt", "1,5 litros", "395gr", "500 ml"
    const regex = /(?:^|\s)(\d+(?:[.,]\d+)?)\s*(kg|quilos?|kilos?|grs?|g|gramas?|mg|litros?|lts?|lt|l|ml|mililitros?)(?=$|\s|[.,;)])/i;
    const match = text.match(regex);
    if (!match) return null;

    const rawNum = Number(match[1].replace(",", "."));
    if (!Number.isFinite(rawNum) || rawNum <= 0) return null;
    const unitRaw = match[2].toLowerCase();

    let value = 0;
    let unitGroup: "mass" | "volume" = "mass";
    let display = "";

    if (unitRaw === "kg" || unitRaw.startsWith("quilo") || unitRaw.startsWith("kilo")) {
      value = Math.round(rawNum * 1000);
      unitGroup = "mass";
      display = `${rawNum % 1 === 0 ? rawNum : String(rawNum).replace(".", ",")} kg`;
    } else if (unitRaw === "mg") {
      value = Math.round(rawNum / 1000);
      unitGroup = "mass";
      display = `${rawNum} mg`;
    } else if (unitRaw === "g" || unitRaw.startsWith("gr")) {
      value = Math.round(rawNum);
      unitGroup = "mass";
      display = `${rawNum} g`;
    } else if (unitRaw === "l" || unitRaw.startsWith("lt") || unitRaw.startsWith("litro")) {
      value = Math.round(rawNum * 1000);
      unitGroup = "volume";
      display = `${rawNum % 1 === 0 ? rawNum : String(rawNum).replace(".", ",")} L`;
    } else if (unitRaw === "ml" || unitRaw.startsWith("mililitro")) {
      value = Math.round(rawNum);
      unitGroup = "volume";
      display = `${rawNum} ml`;
    } else {
      return null;
    }

    const cleanedText = text.replace(match[0], " ").replace(/\s+/g, " ").trim();
    return { raw: match[0].trim(), value, unitGroup, display, cleanedText };
  }

  function cleanBrandsField(brands: unknown): string {
    const rawList: string[] = Array.isArray(brands)
      ? brands.map((b) => String(b || ""))
      : typeof brands === "string"
        ? brands.split(",")
        : [];
    const seen = new Set<string>();
    const cleaned: string[] = [];
    for (const entry of rawList) {
      const stripped = entry.replace(/^[a-z]{2}:/i, "").trim();
      if (!stripped) continue;
      const key = stripped.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      cleaned.push(stripped);
    }
    return cleaned.slice(0, 3).join(", ");
  }

  function normalizeOffProduct(
    raw: Record<string, unknown>,
    targetQty: ParsedQuantity | null
  ): OpenFoodFactsResult | null {
    const code = String(raw.code || "").trim();
    if (!code) return null;

    const namePt = typeof raw.product_name_pt === "string" ? raw.product_name_pt.trim() : "";
    const nameGen = typeof raw.product_name === "string" ? raw.product_name.trim() : "";
    const name = (namePt || nameGen).slice(0, 120);
    const brand = cleanBrandsField(raw.brands);
    const quantityRaw = typeof raw.quantity === "string" ? raw.quantity.trim() : "";

    // Determine numeric quantity and unit group from structured fields or quantity string
    let numericQty: number | null = null;
    let unitGroup: "mass" | "volume" | null = null;

    const parsedFromQtyField = quantityRaw ? parseQuantityFromText(` ${quantityRaw} `) : null;
    const rawProdQty = Number(raw.product_quantity);
    const rawProdUnit = String(raw.product_quantity_unit || "").toLowerCase().trim();

    if (parsedFromQtyField) {
      // Check for multipack strings like "4 x 2L" — never treat a 4x2L pack as a single 2L bottle!
      const isMultiPack = /\d+\s*[x×]\s*\d+/i.test(quantityRaw);
      if (!isMultiPack) {
        numericQty = parsedFromQtyField.value;
        unitGroup = parsedFromQtyField.unitGroup;
      } else if (Number.isFinite(rawProdQty) && rawProdQty > 0) {
        numericQty = Math.round(rawProdQty);
        unitGroup = rawProdUnit.includes("l") ? "volume" : "mass";
      }
    } else if (Number.isFinite(rawProdQty) && rawProdQty > 0) {
      if (rawProdUnit === "kg") {
        numericQty = Math.round(rawProdQty * 1000);
        unitGroup = "mass";
      } else if (rawProdUnit === "l" || rawProdUnit === "lt") {
        numericQty = Math.round(rawProdQty * 1000);
        unitGroup = "volume";
      } else if (rawProdUnit === "ml") {
        numericQty = Math.round(rawProdQty);
        unitGroup = "volume";
      } else if (rawProdUnit === "g" || rawProdUnit === "gr" || rawProdUnit === "") {
        numericQty = Math.round(rawProdQty);
        unitGroup = rawProdUnit === "" ? null : "mass";
      }
    }

    const quantityDisplay =
      quantityRaw ||
      (numericQty
        ? unitGroup === "volume"
          ? numericQty >= 1000 && numericQty % 1000 === 0
            ? `${numericQty / 1000} L`
            : `${numericQty} ml`
          : numericQty >= 1000 && numericQty % 1000 === 0
            ? `${numericQty / 1000} kg`
            : `${numericQty} g`
        : "Não informada");

    // Determine exact vs different quantity match (never present different weights as the same!)
    let quantityMatch: QuantityMatchStatus = "not_specified";
    if (targetQty) {
      const isMultiPack = /\d+\s*[x×]\s*\d+/i.test(quantityRaw);
      if (isMultiPack) {
        quantityMatch = "different";
      } else if (numericQty !== null && (unitGroup === null || unitGroup === targetQty.unitGroup)) {
        const diff = Math.abs(numericQty - targetQty.value);
        // Allow tiny rounding tolerance (e.g. 1% for oz->g conversions)
        const tolerance = Math.max(2, Math.round(targetQty.value * 0.015));
        quantityMatch = diff <= tolerance ? "exact" : "different";
      } else if (numericQty !== null) {
        quantityMatch = "different";
      } else {
        quantityMatch = "unknown";
      }
    }

    const imgFront = typeof raw.image_front_url === "string" ? raw.image_front_url.trim() : "";
    const imgFrontSmall =
      typeof raw.image_front_small_url === "string" ? raw.image_front_small_url.trim() : "";
    const imgFallback = typeof raw.image_url === "string" ? raw.image_url.trim() : "";

    const rawChosen = imgFront || imgFallback || imgFrontSmall;
    const isSafeHttps = rawChosen.startsWith("https://") && isAllowedImageHostname((() => {
      try { return new URL(rawChosen).hostname; } catch { return ""; }
    })());
    // Prefer full-resolution packaging photo (Open Food Facts serves .full.* alongside .400.*)
    const fullCandidate = isSafeHttps ? upgradeOffImageToFull(rawChosen) : "";
    const imageUrl = fullCandidate || (isSafeHttps ? rawChosen : "");
    const thumbnailUrl =
      imgFrontSmall.startsWith("https://") &&
      isAllowedImageHostname((() => {
        try { return new URL(imgFrontSmall).hostname; } catch { return ""; }
      })())
        ? imgFrontSmall
        : isSafeHttps
          ? rawChosen
          : imageUrl;

    const { width: imageWidth, height: imageHeight } = extractOffFrontDimensions(raw);
    const isHighRes = Boolean(
      imageWidth !== null && imageHeight !== null && imageWidth >= 600 && imageHeight >= 600
    );
    const imageFormat = detectImageFormat(imageUrl);

    const countriesTags = Array.isArray(raw.countries_tags)
      ? raw.countries_tags.map((c) => String(c || ""))
      : [];
    const isBrazil =
      code.startsWith("789") ||
      code.startsWith("790") ||
      countriesTags.some((c) => c.toLowerCase().includes("brazil"));

    // Skip completely empty entries with neither name nor photo
    if (!name && !imageUrl) return null;

    return {
      id: `off-${code}`,
      code,
      name: name || (brand ? `${brand} (${code})` : `Produto ${code}`),
      brand: brand || "Marca não informada",
      quantity: quantityDisplay,
      normalizedQuantityGramsOrMl: numericQty,
      unitGroup,
      quantityMatch,
      imageUrl,
      thumbnailUrl,
      imageWidth,
      imageHeight,
      isHighRes,
      imageFormat,
      hasImage: Boolean(imageUrl),
      isBrazil,
      provider: "Open Food Facts",
      license: "ODbL (dados) · CC BY-SA 3.0 (foto)",
      sourceUrl: `https://world.openfoodfacts.org/product/${encodeURIComponent(code)}`,
    };
  }

  function rankOffResults(
    items: OpenFoodFactsResult[],
    brandHint: string,
    targetQty: ParsedQuantity | null
  ): OpenFoodFactsResult[] {
    const brandLower = brandHint.toLowerCase().trim();
    const matchOrder: Record<QuantityMatchStatus, number> = {
      exact: 0,
      unknown: 1,
      not_specified: 1,
      different: 2,
    };

    return [...items].sort((a, b) => {
      // 1. Always prioritize products with real packaging photos
      if (a.hasImage !== b.hasImage) return a.hasImage ? -1 : 1;
      // 2. When a quantity was searched, exact quantity matches strictly come first
      if (targetQty && a.quantityMatch !== b.quantityMatch) {
        return matchOrder[a.quantityMatch] - matchOrder[b.quantityMatch];
      }
      // 3. Brand match hint (accent-insensitive)
      if (brandLower) {
        const normalizedBrandHint = stripDiacritics(brandLower);
        const aBrand =
          stripDiacritics(a.brand.toLowerCase()).includes(normalizedBrandHint) ||
          stripDiacritics(a.name.toLowerCase()).includes(normalizedBrandHint);
        const bBrand =
          stripDiacritics(b.brand.toLowerCase()).includes(normalizedBrandHint) ||
          stripDiacritics(b.name.toLowerCase()).includes(normalizedBrandHint);
        if (aBrand !== bBrand) return aBrand ? -1 : 1;
      }
      // 4. Prefer PNG format first before pixel-level transparent/white classification runs on client
      const aPng = a.imageFormat === "PNG" ? 0 : 1;
      const bPng = b.imageFormat === "PNG" ? 0 : 1;
      if (aPng !== bPng) return aPng - bPng;
      // 5. Prefer high-resolution photos (>= 600x600 px)
      if (a.isHighRes !== b.isHighRes) return a.isHighRes ? -1 : 1;
      // 6. Prefer Brazilian products (789/790 barcodes & Brazil tags)
      if (a.isBrazil !== b.isBrazil) return a.isBrazil ? -1 : 1;
      return 0;
    });
  }

  async function querySearchALicious(
    luceneQuery: string,
    page: number,
    pageSize: number
  ): Promise<Array<Record<string, unknown>>> {
    const url = new URL("https://search.openfoodfacts.org/search");
    url.searchParams.set("q", luceneQuery);
    url.searchParams.set("page", String(page));
    url.searchParams.set("page_size", String(pageSize));
    url.searchParams.set("sort_by", "-unique_scans_n");
    url.searchParams.set(
      "fields",
      "code,product_name,product_name_pt,brands,quantity,product_quantity,product_quantity_unit,image_front_url,image_front_small_url,image_url,images,countries_tags,unique_scans_n"
    );

    const resp = await fetch(url.toString(), {
      headers: { "User-Agent": OFF_USER_AGENT },
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) {
      throw new Error(`Open Food Facts Search HTTP ${resp.status}`);
    }
    const data = (await resp.json()) as { hits?: Array<Record<string, unknown>> };
    return Array.isArray(data.hits) ? data.hits : [];
  }

  app.post("/api/images/search", async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        name?: unknown;
        brand?: unknown;
        size?: unknown;
        barcode?: unknown;
        page?: unknown;
      };

      const name = sanitizeSearchTerm(body.name, 80);
      const brand = sanitizeSearchTerm(body.brand, 50);
      const sizeInput = sanitizeSearchTerm(body.size, 30);
      const rawBarcode = sanitizeSearchTerm(body.barcode, 30).replace(/\D/g, "");
      const rawPage = Number(body.page);
      const page = Number.isInteger(rawPage) && rawPage >= 1 && rawPage <= 5 ? rawPage : 1;

      // 1. Direct barcode search when barcode is provided (EAN-8 / UPC / EAN-13 / GTIN-14)
      if (rawBarcode.length > 0) {
        if (!/^\d{8,14}$/.test(rawBarcode)) {
          res.status(400).json({
            error: "O código de barras deve conter entre 8 e 14 dígitos numéricos.",
          });
          return;
        }

        const cacheKey = `barcode:${rawBarcode}`;
        const cached = getCached(offBarcodeCache, cacheKey);
        if (cached) {
          res.json(cached);
          return;
        }

        if (!allowOutboundRequest(productTimestamps, 80)) {
          res.status(429).json({
            error: "Limite temporário de consultas atingido. Aguarde alguns segundos e tente novamente.",
          });
          return;
        }

        const url = new URL(`https://world.openfoodfacts.org/api/v2/product/${rawBarcode}.json`);
        url.searchParams.set(
          "fields",
          "code,product_name,product_name_pt,brands,quantity,product_quantity,product_quantity_unit,image_front_url,image_front_small_url,image_url,images,countries_tags"
        );

        const resp = await fetch(url.toString(), {
          headers: { "User-Agent": OFF_USER_AGENT },
          signal: AbortSignal.timeout(10000),
        });

        if (resp.status === 404) {
          const payload = {
            query: rawBarcode,
            searchMode: "barcode" as const,
            targetQuantity: null,
            provider: "Open Food Facts",
            license: "ODbL (dados) · CC BY-SA 3.0 (imagens)",
            results: [],
          };
          setCached(offBarcodeCache, cacheKey, payload, 10 * 60_000);
          res.json(payload);
          return;
        }

        if (!resp.ok) {
          throw new Error(`Open Food Facts Barcode HTTP ${resp.status}`);
        }

        const data = (await resp.json()) as {
          status?: number;
          product?: Record<string, unknown>;
        };
        const normalized =
          data.status === 1 && data.product
            ? normalizeOffProduct({ ...data.product, code: data.product.code || rawBarcode }, null)
            : null;

        const payload = {
          query: rawBarcode,
          searchMode: "barcode" as const,
          targetQuantity: null,
          provider: "Open Food Facts",
          license: "ODbL (dados) · CC BY-SA 3.0 (imagens)",
          results: normalized ? [normalized] : [],
        };
        setCached(offBarcodeCache, cacheKey, payload, 30 * 60_000);
        res.json(payload);
        return;
      }

      // 2. Text search by product name, brand, and optional size/quantity
      const combinedRaw = [name, brand, sizeInput].filter(Boolean).join(" ").trim();
      if (combinedRaw.length < 2) {
        res.status(400).json({
          error: "Informe o nome do produto, a marca ou o código de barras para pesquisar.",
        });
        return;
      }

      // Detect quantity from explicit size field first, otherwise from name (e.g. "Nutella 3kg", "Coca-Cola 2L")
      const explicitQty = sizeInput ? parseQuantityFromText(` ${sizeInput} `) : null;
      const embeddedQty = !explicitQty ? parseQuantityFromText(` ${name} `) : null;
      const targetQty = explicitQty || embeddedQty;

      // Build clean search text without the parsed quantity unit token so Search-a-Licious matches reliably
      const baseNameText = embeddedQty ? embeddedQty.cleanedText : name;
      const queryParts = [baseNameText, brand].filter(Boolean).join(" ").trim();
      const safeQuery = escapeLuceneTerm(queryParts);
      if (safeQuery.length < 2) {
        res.status(400).json({
          error: "Informe mais detalhes do produto (ex: Nutella, Coca-Cola ou leite condensado).",
        });
        return;
      }

      const cacheKey = `search:${safeQuery.toLowerCase()}|qty:${targetQty ? `${targetQty.value}${targetQty.unitGroup}` : "any"}|p:${page}`;
      const cached = getCached(offSearchCache, cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }

      if (!allowOutboundRequest(searchTimestamps, 10)) {
        res.status(429).json({
          error: "Limite de consultas ao Open Food Facts atingido (10 buscas por minuto). Aguarde alguns segundos e tente novamente.",
        });
        return;
      }

      let rawHits: Array<Record<string, unknown>> = [];
      if (targetQty) {
        // First query strictly matching product_quantity (e.g., Nutella AND product_quantity:3000)
        const exactHits = await querySearchALicious(
          `(${safeQuery}) AND product_quantity:${targetQty.value}`,
          page,
          24
        );
        rawHits = exactHits;

        // If very few exact hits exist on page 1, fetch general variants so user sees clearly-labeled different weights (never merged!)
        if (page === 1 && exactHits.length < 3 && allowOutboundRequest(searchTimestamps, 10)) {
          try {
            const otherHits = await querySearchALicious(safeQuery, 1, 16);
            const seenCodes = new Set(rawHits.map((h) => String(h.code || "")));
            for (const h of otherHits) {
              const c = String(h.code || "");
              if (c && !seenCodes.has(c)) {
                seenCodes.add(c);
                rawHits.push(h);
              }
            }
          } catch {
            // Keep exact hits if secondary lookup fails
          }
        }
      } else {
        rawHits = await querySearchALicious(safeQuery, page, 24);
        // Accent-insensitive retry (e.g. "Chocolate Nestlé" -> "Chocolate Nestle") to bring more real options
        const unaccented = stripDiacritics(safeQuery);
        if (
          page === 1 &&
          unaccented.toLowerCase() !== safeQuery.toLowerCase() &&
          rawHits.length < 12 &&
          allowOutboundRequest(searchTimestamps, 10)
        ) {
          try {
            const altHits = await querySearchALicious(unaccented, 1, 20);
            const seenCodes = new Set(rawHits.map((h) => String(h.code || "")));
            for (const h of altHits) {
              const c = String(h.code || "");
              if (c && !seenCodes.has(c)) {
                seenCodes.add(c);
                rawHits.push(h);
              }
            }
          } catch {
            // Ignore secondary lookup error
          }
        }
      }

      // Deduplicate strictly by barcode ONLY (never collapse different packaging/gramaturas!)
      const seenCodes = new Set<string>();
      const normalizedList: OpenFoodFactsResult[] = [];
      for (const hit of rawHits) {
        const norm = normalizeOffProduct(hit, targetQty);
        if (!norm || seenCodes.has(norm.code)) continue;
        seenCodes.add(norm.code);
        normalizedList.push(norm);
      }

      const ranked = rankOffResults(normalizedList, brand, targetQty).slice(0, 18);

      const payload = {
        query: combinedRaw,
        searchMode: "text" as const,
        targetQuantity: targetQty ? targetQty.display : null,
        provider: "Open Food Facts",
        license: "ODbL (dados) · CC BY-SA 3.0 (imagens)",
        results: ranked,
      };
      setCached(offSearchCache, cacheKey, payload, 15 * 60_000);
      res.json(payload);
    } catch (err) {
      console.error("Erro no /api/images/search (Open Food Facts):", err);
      res.status(502).json({
        error: "O serviço público do Open Food Facts está temporariamente indisponível. Tente novamente em instantes ou envie uma foto própria.",
      });
    }
  });

  app.post("/api/images/import", async (req: Request, res: Response) => {
    try {
      const rawUrl = typeof req.body?.url === "string" ? req.body.url.trim() : "";
      if (!rawUrl || rawUrl.length > 1000) {
        res.status(400).json({ error: "Informe uma URL de imagem válida." });
        return;
      }

      let currentUrl = await assertSafeImageUrl(rawUrl);
      let resp: globalThis.Response | null = null;
      const MAX_REDIRECTS = 2;

      for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        resp = await fetch(currentUrl.toString(), {
          method: "GET",
          redirect: "manual",
          headers: { "User-Agent": OFF_USER_AGENT },
          signal: AbortSignal.timeout(10000),
        });

        if ([301, 302, 303, 307, 308].includes(resp.status)) {
          const location = resp.headers.get("location");
          if (!location || hop === MAX_REDIRECTS) {
            res.status(400).json({ error: "Redirecionamento de imagem não permitido." });
            return;
          }
          const nextUrl = new URL(location, currentUrl).toString();
          currentUrl = await assertSafeImageUrl(nextUrl);
          continue;
        }
        break;
      }

      if (!resp || !resp.ok) {
        res.status(502).json({ error: "Não foi possível baixar a imagem da embalagem no Open Food Facts." });
        return;
      }

      const contentTypeHeader = (resp.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      if (!["image/jpeg", "image/png", "image/webp"].includes(contentTypeHeader)) {
        res.status(415).json({ error: "Formato de arquivo não suportado. Escolha outra imagem." });
        return;
      }

      const MAX_BYTES = 6 * 1024 * 1024;
      const contentLength = Number(resp.headers.get("content-length") || "0");
      if (contentLength > MAX_BYTES) {
        res.status(413).json({ error: "A imagem selecionada excede o limite de 6 MB." });
        return;
      }

      const reader = resp.body?.getReader();
      if (!reader) {
        res.status(502).json({ error: "Falha ao ler dados da imagem." });
        return;
      }

      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > MAX_BYTES) {
          await reader.cancel();
          res.status(413).json({ error: "A imagem selecionada excede o limite de 6 MB." });
          return;
        }
        chunks.push(value);
      }

      const buffer = Buffer.concat(chunks);
      const dataUrl = `data:${contentTypeHeader};base64,${buffer.toString("base64")}`;
      res.json({ dataUrl, contentType: contentTypeHeader });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao importar imagem.";
      const isSecurityRejection =
        msg.includes("autorizada") ||
        msg.includes("HTTPS") ||
        msg.includes("permitid") ||
        msg.includes("inválida") ||
        msg.includes("bloqueado");
      res.status(isSecurityRejection ? 400 : 502).json({ error: msg });
    }
  });

  // Background removal configuration — open-source local engines need zero API keys
  app.get("/api/images/bg-config", (_req: Request, res: Response) => {
    res.json({
      removeBgConfigured: Boolean(process.env.REMOVE_BG_API_KEY?.trim()),
      removeBgRequired: false,
      provider: "remove.bg",
      localEngineAvailable: true,
      openSourceAiAvailable: true,
      openSourceAiModel: "onnx-community/ormbg-ONNX",
      openSourceAiLicense: "Apache-2.0",
    });
  });

  app.post("/api/images/remove-background", async (req: Request, res: Response) => {
    try {
      const apiKey = process.env.REMOVE_BG_API_KEY?.trim();
      if (!apiKey) {
        res.status(501).json({
          error:
            "Chave REMOVE_BG_API_KEY não configurada (opcional). Use o motor gratuito de IA aberta local (ORMBG · Apache-2.0) ou o recorte rápido no navegador sem nenhuma chave paga.",
        });
        return;
      }

      const rawDataUrl = typeof req.body?.dataUrl === "string" ? req.body.dataUrl.trim() : "";
      const match = rawDataUrl.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
      if (!match) {
        res.status(400).json({
          error: "Envie uma imagem válida (JPG, PNG ou WebP) para remoção de fundo.",
        });
        return;
      }

      const mimeType = `image/${match[1]}`;
      const buffer = Buffer.from(match[2], "base64");
      const MAX_BYTES = 6 * 1024 * 1024;
      if (!buffer.length || buffer.length > MAX_BYTES) {
        res.status(413).json({
          error: "A imagem deve ter no máximo 6 MB para envio ao serviço remove.bg.",
        });
        return;
      }

      const form = new FormData();
      const blob = new Blob([buffer], { type: mimeType });
      form.append("image_file", blob, `produto.${match[1] === "jpeg" ? "jpg" : match[1]}`);
      form.append("size", "auto");
      form.append("format", "png");
      form.append("crop", "true");
      form.append("crop_margin", "4%");

      const resp = await fetch("https://api.remove.bg/v1.0/removebg", {
        method: "POST",
        headers: { "X-Api-Key": apiKey },
        body: form,
        signal: AbortSignal.timeout(25000),
      });

      if (!resp.ok) {
        if (resp.status === 402) {
          res.status(402).json({
            error: "Créditos gratuitos do remove.bg esgotados. Use o recorte local gratuito ou recarregue sua conta no remove.bg.",
          });
          return;
        }
        if (resp.status === 403) {
          res.status(403).json({
            error: "Chave REMOVE_BG_API_KEY inválida ou sem permissão. Verifique Settings > Secrets.",
          });
          return;
        }
        if (resp.status === 429) {
          res.status(429).json({
            error: "Limite temporário do remove.bg atingido. Aguarde alguns segundos e tente novamente.",
          });
          return;
        }
        res.status(502).json({
          error: "Não foi possível concluir a remoção de fundo no serviço remove.bg agora.",
        });
        return;
      }

      const outBuffer = Buffer.from(await resp.arrayBuffer());
      const outDataUrl = `data:image/png;base64,${outBuffer.toString("base64")}`;
      res.json({
        dataUrl: outDataUrl,
        contentType: "image/png",
        engine: "remove.bg",
      });
    } catch (err) {
      console.error("Erro no /api/images/remove-background:", err);
      res.status(502).json({
        error: "Erro ao comunicar com o serviço de remoção de fundo. Você pode usar o recorte local gratuito.",
      });
    }
  });

  // Server-side Gemini Marketing Assistant using Interactions API
  app.post("/api/marketing/generate", async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error: "Chave da API Gemini não configurada no servidor. Verifique Settings > Secrets.",
        });
        return;
      }

      const body = (req.body || {}) as MarketingRequestBody;
      const storeName = String(body.storeName || "").trim().slice(0, 80);
      const segment = String(body.segment || "Comércio Local").trim().slice(0, 50);
      const productName = String(body.productName || "").trim().slice(0, 100);
      const price = typeof body.price === "number" && Number.isFinite(body.price) ? body.price : 0;
      const promoPrice = typeof body.promoPrice === "number" && Number.isFinite(body.promoPrice) ? body.promoPrice : 0;
      const goal = String(body.goal || "Aumentar pedidos pelo WhatsApp").trim().slice(0, 80);
      const channel = String(body.channel || "Instagram e WhatsApp").trim().slice(0, 60);
      const tone = String(body.tone || "Acolhedor e direto").trim().slice(0, 60);
      const extraNotes = String(body.extraNotes || "").trim().slice(0, 240);

      if (!storeName) {
        res.status(400).json({ error: "Informe o nome da loja para gerar a campanha." });
        return;
      }

      const priceContext =
        promoPrice > 0 && price > 0
          ? `Preço normal: ${formatBrl(price)} | Preço promocional: ${formatBrl(promoPrice)}`
          : price > 0
            ? `Preço: ${formatBrl(price)}`
            : "Sem preço específico informado (focar na qualidade e atendimento da loja).";

      const prompt = [
        `Negócio local brasileiro: "${storeName}" (Segmento: ${segment}).`,
        productName ? `Produto/Oferta em destaque: "${productName}".` : "Campanha institucional/geral da loja.",
        priceContext,
        `Objetivo principal: ${goal}.`,
        `Canais prioritários: ${channel}.`,
        `Tom de voz desejado: ${tone}.`,
        extraNotes ? `Observações do lojista: ${extraNotes}.` : "",
        "",
        "Regras obrigatórias:",
        "- Escreva em português do Brasil natural e comercial, adequado para pequenos comerciantes locais.",
        "- Se houver preços informados, mantenha EXATAMENTE os valores fornecidos, sem inventar descontos ou alterar centavos.",
        "- Gere títulos curtos e fortes para banner (bannerHeadline máximo 48 caracteres), subtítulo comercial (bannerSubtitle máximo 95 caracteres) e CTA (bannerCta máximo 28 caracteres).",
        "- Gere legenda pronta para Instagram/Feed, mensagem pronta para WhatsApp, 6 hashtags locais/comerciais e 3 ideias práticas de campanha.",
      ]
        .filter(Boolean)
        .join("\n");

      const marketingModels: Array<{ model: string; thinkingLevel: "minimal" | "low" }> = [
        { model: "gemini-3.5-flash-lite", thinkingLevel: "minimal" },
        { model: "gemini-helium", thinkingLevel: "low" },
      ];

      const requestBase = {
        input: prompt,
        system_instruction:
          "Você é um especialista sênior em marketing digital para pequenos negócios locais no Brasil (padarias, mercadinhos, boutiques, estética, restaurantes e lojas de bairro). Responda sempre em JSON válido seguindo o schema solicitado, com textos práticos, persuasivos e sem clichês exagerados. A mensagem de WhatsApp deve ser sempre escrita PELA LOJA para enviar aos clientes.",
        store: false,
        response_format: {
          type: "text" as const,
          mime_type: "application/json" as const,
          schema: {
            type: "object",
            properties: {
              bannerHeadline: {
                type: "string",
                description: "Título curto de impacto para banner (máximo 48 caracteres).",
              },
              bannerSubtitle: {
                type: "string",
                description: "Subtítulo complementar para o banner (máximo 95 caracteres).",
              },
              bannerCta: {
                type: "string",
                description: "Texto curto do botão de ação do banner (máximo 28 caracteres).",
              },
              instagramCaption: {
                type: "string",
                description: "Legenda completa e persuasiva escrita pela loja para post ou reels no Instagram.",
              },
              whatsappMessage: {
                type: "string",
                description: "Mensagem escrita pela loja para enviar no Status ou lista de transmissão aos clientes no WhatsApp.",
              },
              hashtags: {
                type: "array",
                items: { type: "string" },
                description: "Lista de 6 hashtags começando com # relevantes para comércio local.",
              },
              campaignIdeas: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    title: { type: "string" },
                    action: { type: "string" },
                    tip: { type: "string" },
                  },
                  required: ["title", "action", "tip"],
                },
                description: "3 ideias práticas de campanha local para executar esta semana.",
              },
            },
            required: [
              "bannerHeadline",
              "bannerSubtitle",
              "bannerCta",
              "instagramCaption",
              "whatsappMessage",
              "hashtags",
              "campaignIdeas",
            ],
          },
        },
      };

      let interaction = null;
      let lastError: unknown = null;

      for (const candidate of marketingModels) {
        try {
          interaction = await ai.interactions.create({
            ...requestBase,
            model: candidate.model,
            generation_config: {
              thinking_level: candidate.thinkingLevel,
            },
          });
          if (interaction.output_text?.trim()) {
            break;
          }
          lastError = new Error(`Empty response from ${candidate.model}`);
        } catch (err) {
          lastError = err;
          const status =
            typeof (err as { status?: unknown })?.status === "number"
              ? (err as { status: number }).status
              : 0;
          const msg = err instanceof Error ? err.message : String(err);
          const isAuthError =
            status === 401 ||
            status === 403 ||
            msg.includes("API_KEY_INVALID") ||
            msg.includes("PERMISSION_DENIED");
          if (isAuthError) {
            throw err;
          }
          console.warn(`Fallback de modelo após erro em ${candidate.model} (${status}):`, msg);
        }
      }

      const rawText = interaction?.output_text?.trim();
      if (!rawText) {
        if (lastError) {
          throw lastError;
        }
        res.status(502).json({
          error: "O assistente não retornou conteúdo. Tente novamente em instantes.",
        });
        return;
      }

      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : rawText) as Record<string, unknown>;

      const hashtags = Array.isArray(parsed.hashtags)
        ? parsed.hashtags
            .map((h) => String(h || "").trim().replace(/\s+/g, ""))
            .filter(Boolean)
            .map((h) => (h.startsWith("#") ? h : `#${h}`))
            .slice(0, 8)
        : [];

      const campaignIdeas = Array.isArray(parsed.campaignIdeas)
        ? parsed.campaignIdeas
            .map((item) => {
              const obj = (item || {}) as Record<string, unknown>;
              return {
                title: String(obj.title || "").trim(),
                action: String(obj.action || "").trim(),
                tip: String(obj.tip || "").trim(),
              };
            })
            .filter((item) => item.title && item.action)
            .slice(0, 3)
        : [];

      res.json({
        bannerHeadline: String(parsed.bannerHeadline || "").trim(),
        bannerSubtitle: String(parsed.bannerSubtitle || "").trim(),
        bannerCta: String(parsed.bannerCta || "").trim(),
        instagramCaption: String(parsed.instagramCaption || "").trim(),
        whatsappMessage: String(parsed.whatsappMessage || "").trim(),
        hashtags,
        campaignIdeas,
      });
    } catch (err: unknown) {
      console.error("Erro no /api/marketing/generate:", err);
      const message = err instanceof Error ? err.message : "Erro interno ao gerar campanha.";
      const errStatus =
        typeof (err as { status?: unknown })?.status === "number"
          ? (err as { status: number }).status
          : 0;
      const status =
        errStatus === 429 || message.includes("429") || message.includes("RESOURCE_EXHAUSTED")
          ? 429
          : errStatus === 403 ||
              errStatus === 401 ||
              message.includes("403") ||
              message.includes("PERMISSION_DENIED") ||
              message.includes("API_KEY_INVALID")
            ? 403
            : errStatus === 503 ||
                message.includes("503") ||
                message.includes("service_unavailable") ||
                message.includes("high demand")
              ? 503
              : 500;
      res.status(status).json({
        error:
          status === 429
            ? "Limite temporário de requisições atingido. Aguarde alguns segundos e tente novamente."
            : status === 403
              ? "Chave da API Gemini inválida ou sem permissão. Verifique Settings > Secrets."
              : status === 503
                ? "O serviço de IA está temporariamente com alta demanda. Tente novamente em alguns segundos."
                : "Não foi possível gerar os textos agora. Tente novamente.",
      });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`VITRINE LOCAL server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
