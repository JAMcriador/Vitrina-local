import { resolveMediaUrl } from "./storage";
import { formatBrl } from "./validation";
import { BannerFormat, BannerProductItem, BannerTemplateId, Store } from "../types";

export interface BannerDrawOptions {
  store: Store;
  productName: string;
  productImageUrl: string;
  items?: BannerProductItem[];
  title: string;
  subtitle: string;
  ctaText: string;
  badgeText: string;
  displayPrice: number;
  originalPrice: number;
  templateId: BannerTemplateId;
  format: BannerFormat;
  useStoreColors: boolean;
  customPrimary?: string;
  customSecondary?: string;
  customAccent?: string;
}

export const FORMAT_DIMENSIONS: Record<
  BannerFormat,
  { width: number; height: number; label: string; ratioLabel: string }
> = {
  instagram: {
    width: 1080,
    height: 1080,
    label: "Instagram Feed (1:1)",
    ratioLabel: "1080 × 1080 px",
  },
  stories: {
    width: 1080,
    height: 1920,
    label: "Stories / Reels (9:16)",
    ratioLabel: "1080 × 1920 px",
  },
  "whatsapp-status": {
    width: 1080,
    height: 1920,
    label: "Status WhatsApp (9:16)",
    ratioLabel: "1080 × 1920 px",
  },
  whatsapp: {
    width: 1200,
    height: 628,
    label: "Link WhatsApp (1.91:1)",
    ratioLabel: "1200 × 628 px",
  },
};

function loadCanvasImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    if (!src.startsWith("data:") && !src.startsWith(window.location.origin)) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const imgRatio = img.width / img.height;
  const boxRatio = w / h;
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;

  if (imgRatio > boxRatio) {
    sw = img.height * boxRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / boxRatio;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

/**
 * Draws a product image preserving exact natural aspect ratio (never distorts).
 * Supports contain (ideal for transparent PNG cutouts) and cover, plus scale and X/Y offsets.
 */
function drawFittedProductImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  opts?: {
    fit?: "contain" | "cover";
    scale?: number;
    offsetX?: number;
    offsetY?: number;
    dropShadow?: boolean;
  }
) {
  const fit = opts?.fit || "cover";
  const userScale = Math.max(0.5, Math.min(2, Number(opts?.scale) || 1));
  const ox = Math.max(-0.5, Math.min(0.5, Number(opts?.offsetX) || 0));
  const oy = Math.max(-0.5, Math.min(0.5, Number(opts?.offsetY) || 0));

  const imgW = img.naturalWidth || img.width || 1;
  const imgH = img.naturalHeight || img.height || 1;

  const padRatio = fit === "contain" ? 0.92 : 1;
  const baseScale =
    fit === "contain"
      ? Math.min((w * padRatio) / imgW, (h * padRatio) / imgH)
      : Math.max(w / imgW, h / imgH);

  const finalScale = baseScale * userScale;
  const dw = imgW * finalScale;
  const dh = imgH * finalScale;

  const dx = x + (w - dw) / 2 + ox * w;
  const dy = y + (h - dh) / 2 + oy * h;

  ctx.save();
  if (opts?.dropShadow) {
    ctx.shadowColor = "rgba(11, 31, 58, 0.28)";
    ctx.shadowBlur = Math.max(12, Math.round(Math.min(w, h) * 0.045));
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.max(6, Math.round(Math.min(w, h) * 0.02));
  }
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 3
): number {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return y;
  let line = "";
  let currentY = y;
  let linesDrawn = 0;

  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && line) {
      if (linesDrawn + 1 >= maxLines) {
        let clipped = line;
        while (clipped.length > 1 && ctx.measureText(`${clipped}...`).width > maxWidth) {
          clipped = clipped.slice(0, -1);
        }
        ctx.fillText(`${clipped}...`, x, currentY);
        return currentY + lineHeight;
      }
      ctx.fillText(line, x, currentY);
      line = words[i];
      currentY += lineHeight;
      linesDrawn++;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, currentY);
    currentY += lineHeight;
  }
  return currentY;
}

function drawStruckText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  font: string
) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.font = font;
  ctx.fillText(text, x, y);
  const w = ctx.measureText(text).width;
  const pxMatch = font.match(/(\d+(?:\.\d+)?)px/);
  const fontSize = pxMatch ? Number(pxMatch[1]) : 20;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, fontSize * 0.08);
  ctx.beginPath();
  ctx.moveTo(x, y - fontSize * 0.3);
  ctx.lineTo(x + w, y - fontSize * 0.3);
  ctx.stroke();
  ctx.restore();
}

function drawProductCard(
  ctx: CanvasRenderingContext2D,
  item: BannerProductItem,
  img: HTMLImageElement | null,
  x: number,
  y: number,
  w: number,
  h: number,
  horizontal: boolean,
  palette: {
    cardBg: string;
    cardBorder: string;
    nameColor: string;
    priceColor: string;
    mutedColor: string;
    accent: string;
    placeholderBg: string;
  }
) {
  const radius = Math.min(22, Math.round(Math.min(w, h) * 0.08));

  // Card container
  ctx.save();
  ctx.fillStyle = palette.cardBg;
  drawRoundedRect(ctx, x, y, w, h, radius);
  ctx.fill();
  ctx.strokeStyle = palette.cardBorder;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  const innerPad = Math.max(12, Math.round(Math.min(w, h) * 0.055));
  const hasPromo = item.price > item.promoPrice && item.promoPrice > 0;
  const finalPrice = item.promoPrice > 0 ? item.promoPrice : item.price;
  const discountPct = hasPromo ? Math.round(((item.price - item.promoPrice) / item.price) * 100) : 0;

  const useContain = item.fit === "contain" || Boolean(item.useProcessed);
  const drawOpts = {
    fit: (item.fit || (item.useProcessed ? "contain" : "cover")) as "contain" | "cover",
    scale: item.scale ?? 1,
    offsetX: item.offsetX ?? 0,
    offsetY: item.offsetY ?? 0,
    dropShadow: Boolean(item.useProcessed),
  };

  if (horizontal) {
    // Photo on left, name + prices on right
    const imgSize = Math.min(h - innerPad * 2, w * 0.42);
    const imgX = x + innerPad;
    const imgY = y + (h - imgSize) / 2;

    ctx.save();
    drawRoundedRect(ctx, imgX, imgY, imgSize, imgSize, Math.max(12, radius - 6));
    ctx.clip();
    if (img) {
      if (useContain) {
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(imgX, imgY, imgSize, imgSize);
      }
      drawFittedProductImage(ctx, img, imgX, imgY, imgSize, imgSize, drawOpts);
    } else {
      ctx.fillStyle = palette.placeholderBg;
      ctx.fillRect(imgX, imgY, imgSize, imgSize);
    }
    ctx.restore();

    if (discountPct >= 5) {
      const tagText = `-${discountPct}%`;
      const tagFontSize = Math.max(14, Math.min(22, Math.round(imgSize * 0.12)));
      ctx.font = `800 ${tagFontSize}px "Plus Jakarta Sans", sans-serif`;
      const tw = ctx.measureText(tagText).width + 18;
      const th = tagFontSize + 14;
      ctx.fillStyle = palette.accent;
      drawRoundedRect(ctx, imgX + 10, imgY + 10, tw, th, 8);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.textBaseline = "middle";
      ctx.fillText(tagText, imgX + 19, imgY + 10 + th / 2);
      ctx.textBaseline = "alphabetic";
    }

    const tx = imgX + imgSize + Math.max(18, Math.round(innerPad * 1.1));
    const tw = x + w - innerPad - tx;
    const nameFontSize = Math.max(18, Math.min(34, Math.round(h * 0.135)));
    const priceFontSize = Math.max(24, Math.min(48, Math.round(h * 0.2)));
    const origFontSize = Math.max(15, Math.min(24, Math.round(h * 0.095)));

    ctx.fillStyle = palette.nameColor;
    ctx.font = `700 ${nameFontSize}px "Plus Jakarta Sans", sans-serif`;
    wrapText(
      ctx,
      item.name || "Produto",
      tx,
      y + innerPad + nameFontSize + 8,
      tw,
      Math.round(nameFontSize * 1.22),
      2
    );

    const priceBottomY = y + h - innerPad - 8;
    if (hasPromo) {
      drawStruckText(
        ctx,
        `De ${formatBrl(item.price)}`,
        tx,
        priceBottomY - priceFontSize - 6,
        palette.mutedColor,
        `600 ${origFontSize}px "JetBrains Mono", monospace`
      );
    }
    if (finalPrice > 0) {
      ctx.fillStyle = palette.priceColor;
      ctx.font = `800 ${priceFontSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(formatBrl(finalPrice), tx, priceBottomY);
    }
  } else {
    // Photo on top, name + prices below
    const textAreaH = Math.max(92, Math.min(168, Math.round(h * 0.36)));
    const imgX = x + innerPad;
    const imgY = y + innerPad;
    const imgW = w - innerPad * 2;
    const imgH = Math.max(60, h - innerPad * 3 - textAreaH);

    ctx.save();
    drawRoundedRect(ctx, imgX, imgY, imgW, imgH, Math.max(10, radius - 6));
    ctx.clip();
    if (img) {
      if (useContain) {
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(imgX, imgY, imgW, imgH);
      }
      drawFittedProductImage(ctx, img, imgX, imgY, imgW, imgH, drawOpts);
    } else {
      ctx.fillStyle = palette.placeholderBg;
      ctx.fillRect(imgX, imgY, imgW, imgH);
    }
    ctx.restore();

    if (discountPct >= 5) {
      const tagText = `-${discountPct}%`;
      const tagFontSize = Math.max(13, Math.min(20, Math.round(w * 0.05)));
      ctx.font = `800 ${tagFontSize}px "Plus Jakarta Sans", sans-serif`;
      const tw = ctx.measureText(tagText).width + 16;
      const th = tagFontSize + 12;
      ctx.fillStyle = palette.accent;
      drawRoundedRect(ctx, imgX + 8, imgY + 8, tw, th, 8);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.textBaseline = "middle";
      ctx.fillText(tagText, imgX + 16, imgY + 8 + th / 2);
      ctx.textBaseline = "alphabetic";
    }

    const tx = x + innerPad + 2;
    const tw = w - innerPad * 2 - 4;
    const nameFontSize = Math.max(15, Math.min(26, Math.round(w * 0.068)));
    const priceFontSize = Math.max(20, Math.min(38, Math.round(w * 0.1)));
    const origFontSize = Math.max(13, Math.min(19, Math.round(w * 0.046)));

    ctx.fillStyle = palette.nameColor;
    ctx.font = `700 ${nameFontSize}px "Plus Jakarta Sans", sans-serif`;
    wrapText(
      ctx,
      item.name || "Produto",
      tx,
      imgY + imgH + innerPad + nameFontSize - 2,
      tw,
      Math.round(nameFontSize * 1.18),
      2
    );

    const priceBottomY = y + h - innerPad - 4;
    if (hasPromo) {
      drawStruckText(
        ctx,
        `De ${formatBrl(item.price)}`,
        tx,
        priceBottomY - priceFontSize - 3,
        palette.mutedColor,
        `600 ${origFontSize}px "JetBrains Mono", monospace`
      );
    }
    if (finalPrice > 0) {
      ctx.fillStyle = palette.priceColor;
      ctx.font = `800 ${priceFontSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(formatBrl(finalPrice), tx, priceBottomY);
    }
  }
}

export async function renderBannerToCanvas(
  canvas: HTMLCanvasElement,
  options: BannerDrawOptions
): Promise<void> {
  const dims = FORMAT_DIMENSIONS[options.format];
  canvas.width = dims.width;
  canvas.height = dims.height;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const primary = options.useStoreColors
    ? options.store.primaryColor
    : options.customPrimary || "#0B1F3A";
  const secondary = options.useStoreColors
    ? options.store.secondaryColor
    : options.customSecondary || "#0D9488";
  const accent = options.useStoreColors
    ? options.store.accentColor
    : options.customAccent || "#F97316";

  const isVertical = options.format === "stories" || options.format === "whatsapp-status";
  const isWhatsappLandscape = options.format === "whatsapp";

  // Normalize items list (1 to 6 products)
  const items: BannerProductItem[] =
    options.items && options.items.length > 0
      ? options.items.slice(0, 6)
      : [
          {
            id: "single",
            name: options.productName || options.title || "Produto em Destaque",
            imageUrl: options.productImageUrl,
            price:
              options.originalPrice > options.displayPrice
                ? options.originalPrice
                : options.displayPrice,
            promoPrice:
              options.originalPrice > options.displayPrice ? options.displayPrice : 0,
          },
        ];

  // Resolve media URLs in parallel
  const [resolvedLogoUrl, ...resolvedItemUrls] = await Promise.all([
    resolveMediaUrl(options.store.logoUrl),
    ...items.map((item) => resolveMediaUrl(item.imageUrl)),
  ]);

  const [logoImg, ...itemImgs] = await Promise.all([
    loadCanvasImage(resolvedLogoUrl),
    ...resolvedItemUrls.map((url) => loadCanvasImage(url)),
  ]);

  const W = dims.width;
  const H = dims.height;
  const isLightTemplate =
    options.templateId === "vitrine-elegante" || options.templateId === "combo-especial";

  // 1. Background Base
  if (options.templateId === "vitrine-elegante") {
    ctx.fillStyle = "#F8FAFC";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = primary;
    ctx.fillRect(0, 0, W, isWhatsappLandscape ? 16 : 28);
  } else if (options.templateId === "combo-especial") {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = secondary;
    ctx.fillRect(
      0,
      H - (isWhatsappLandscape ? 14 : 24),
      W,
      isWhatsappLandscape ? 14 : 24
    );
  } else if (options.templateId === "destaque-dia") {
    ctx.fillStyle = primary;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = secondary;
    ctx.globalAlpha = 0.16;
    ctx.beginPath();
    ctx.arc(W * 0.88, H * 0.15, W * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  } else {
    // oferta-relampago
    ctx.fillStyle = primary;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = accent;
    ctx.beginPath();
    if (isWhatsappLandscape) {
      ctx.moveTo(W * 0.55, 0);
      ctx.lineTo(W, 0);
      ctx.lineTo(W, H);
      ctx.lineTo(W * 0.45, H);
    } else {
      ctx.moveTo(0, H * 0.56);
      ctx.lineTo(W, H * 0.44);
      ctx.lineTo(W, H);
      ctx.lineTo(0, H);
    }
    ctx.closePath();
    ctx.globalAlpha = 0.14;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  const pad = isWhatsappLandscape ? 44 : 64;
  const textPrimary = isLightTemplate ? "#0B1F3A" : "#FFFFFF";
  const textMuted = isLightTemplate ? "#475569" : "#CBD5E1";

/**
 * Fits the complete store commercial name into 1 line or up to 2 balanced lines
 * without ever truncating or cutting characters off. Shrinks font size automatically if needed.
 */
function fitBrandNameLines(
  ctx: CanvasRenderingContext2D,
  rawName: string,
  maxWidth: number,
  baseFontSize: number,
  minFontSize: number
): { lines: string[]; fontSize: number; lineHeight: number } {
  const fullName = rawName.trim().replace(/\s+/g, " ") || "Sua Loja";
  const fontFor = (sz: number) => `800 ${sz}px "Plus Jakarta Sans", sans-serif`;

  // 1. Try single line at full ~150% size first
  ctx.font = fontFor(baseFontSize);
  if (ctx.measureText(fullName).width <= maxWidth) {
    return { lines: [fullName], fontSize: baseFontSize, lineHeight: Math.round(baseFontSize * 1.12) };
  }

  // 2. Try balanced 2-line split, scaling down smoothly until both lines fit completely
  const words = fullName.split(" ").filter(Boolean);
  if (words.length >= 2) {
    for (let sz = baseFontSize; sz >= minFontSize; sz -= 2) {
      ctx.font = fontFor(sz);
      // Try single line again if shrunk enough (feels cleaner for moderately long names)
      if (sz <= baseFontSize - 6 && ctx.measureText(fullName).width <= maxWidth) {
        return { lines: [fullName], fontSize: sz, lineHeight: Math.round(sz * 1.12) };
      }
      // Find the most balanced split index where both lines fit inside maxWidth
      let bestPair: [string, string] | null = null;
      let bestDiff = Infinity;
      for (let split = 1; split < words.length; split++) {
        const line1 = words.slice(0, split).join(" ");
        const line2 = words.slice(split).join(" ");
        const w1 = ctx.measureText(line1).width;
        const w2 = ctx.measureText(line2).width;
        if (w1 <= maxWidth && w2 <= maxWidth) {
          const diff = Math.abs(w1 - w2);
          if (diff < bestDiff) {
            bestDiff = diff;
            bestPair = [line1, line2];
          }
        }
      }
      if (bestPair) {
        return { lines: bestPair, fontSize: sz, lineHeight: Math.round(sz * 1.1) };
      }
    }
  }

  // 3. Fallback for extreme single-word or ultra-long names: keep shrinking without cutting
  let sz = baseFontSize;
  while (sz > 14) {
    ctx.font = fontFor(sz);
    if (ctx.measureText(fullName).width <= maxWidth) break;
    sz -= 1;
  }
  return { lines: [fullName], fontSize: sz, lineHeight: Math.round(sz * 1.12) };
}

  // Ensure webfonts are ready so bold typography renders identically in preview & exported PNG
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 600)),
      ]);
    } catch {
      // Continue cleanly with system sans-serif fallback
    }
  }

  // 2. Top Brand Header (prominent logo + ~50% larger bold store name + WhatsApp + badge)
  const headerY = isWhatsappLandscape ? 24 : isVertical ? 58 : 38;
  const logoSize = isWhatsappLandscape ? 68 : isVertical ? 96 : 88;
  const logoRadius = isWhatsappLandscape ? 16 : 20;

  // Logo frame with crisp contrast shadow & subtle border to elevate visual identity
  ctx.save();
  ctx.shadowColor = isLightTemplate ? "rgba(11,31,58,0.16)" : "rgba(0,0,0,0.34)";
  ctx.shadowBlur = isWhatsappLandscape ? 14 : 20;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = isWhatsappLandscape ? 4 : 6;
  ctx.fillStyle = logoImg ? "#FFFFFF" : secondary;
  drawRoundedRect(ctx, pad, headerY, logoSize, logoSize, logoRadius);
  ctx.fill();
  ctx.restore();

  if (logoImg) {
    ctx.save();
    drawRoundedRect(ctx, pad, headerY, logoSize, logoSize, logoRadius);
    ctx.clip();
    drawCoverImage(ctx, logoImg, pad, headerY, logoSize, logoSize);
    ctx.restore();
    // Crisp thin border around the logo so light logos stand out on white templates and dark ones pop on navy
    ctx.save();
    ctx.strokeStyle = isLightTemplate ? "rgba(11,31,58,0.14)" : "rgba(255,255,255,0.35)";
    ctx.lineWidth = isWhatsappLandscape ? 2 : 3;
    drawRoundedRect(ctx, pad, headerY, logoSize, logoSize, logoRadius);
    ctx.stroke();
    ctx.restore();
  } else {
    ctx.save();
    ctx.fillStyle = secondary;
    drawRoundedRect(ctx, pad, headerY, logoSize, logoSize, logoRadius);
    ctx.fill();
    ctx.strokeStyle = isLightTemplate ? "rgba(11,31,58,0.10)" : "rgba(255,255,255,0.28)";
    ctx.lineWidth = isWhatsappLandscape ? 2 : 3;
    ctx.stroke();
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `800 ${Math.round(logoSize * 0.42)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.fillText(
      (options.store.name || "VL").slice(0, 2).toUpperCase(),
      pad + logoSize / 2,
      headerY + logoSize / 2
    );
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.restore();
  }

  // Reserve badge area on top right (strictly capped so the store name always keeps generous width)
  let badgeReservedW = 0;
  let badgeToDraw: { text: string; fontSize: number; bx: number; by: number; bw: number; bh: number } | null = null;
  if (options.badgeText.trim()) {
    const badge = options.badgeText.trim().toUpperCase();
    let badgeFontSize = isWhatsappLandscape ? 15 : 18;
    const maxBadgeW = Math.round(W * 0.30);
    ctx.font = `800 ${badgeFontSize}px "Plus Jakarta Sans", sans-serif`;
    while (badgeFontSize > 12 && ctx.measureText(badge).width + 30 > maxBadgeW) {
      badgeFontSize -= 1;
      ctx.font = `800 ${badgeFontSize}px "Plus Jakarta Sans", sans-serif`;
    }
    const bw = Math.min(ctx.measureText(badge).width + 30, maxBadgeW);
    const bh = isWhatsappLandscape ? 38 : 46;
    const bx = W - pad - bw;
    const by = headerY + Math.round((logoSize - bh) / 2);
    badgeReservedW = bw + 22;
    badgeToDraw = { text: badge, fontSize: badgeFontSize, bx, by, bw, bh };
  }

  // ~50% larger bold store name (22->33px landscape, 28->42px square, 28->44px vertical) with zero truncation
  const brandX = pad + logoSize + (isWhatsappLandscape ? 18 : 22);
  const maxBrandW = Math.max(180, W - pad - brandX - badgeReservedW);
  const baseBrandFont = isWhatsappLandscape ? 33 : isVertical ? 44 : 42;
  const minBrandFont = isWhatsappLandscape ? 20 : 24;
  const fittedBrand = fitBrandNameLines(ctx, options.store.name, maxBrandW, baseBrandFont, minBrandFont);

  const subText = (options.store.whatsapp || options.store.segment || "").trim();
  const subFontSize = isWhatsappLandscape ? 17 : 21;
  const subGap = subText ? (isWhatsappLandscape ? 5 : 8) : 0;
  const subHeight = subText ? subFontSize : 0;

  const brandLinesH = fittedBrand.lines.length * fittedBrand.lineHeight;
  const totalBrandBlockH = brandLinesH + subGap + subHeight;
  const brandBlockTopY =
    headerY + Math.max(0, Math.round((logoSize - totalBrandBlockH) / 2));

  // High-contrast bold store name (with subtle shadow on dark/colored templates for peak legibility)
  ctx.save();
  ctx.fillStyle = isLightTemplate ? "#0B1F3A" : "#FFFFFF";
  if (!isLightTemplate) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 2;
  }
  ctx.font = `800 ${fittedBrand.fontSize}px "Plus Jakarta Sans", sans-serif`;
  ctx.textBaseline = "top";
  fittedBrand.lines.forEach((line, idx) => {
    ctx.fillText(line, brandX, brandBlockTopY + idx * fittedBrand.lineHeight);
  });
  ctx.restore();

  if (subText) {
    ctx.save();
    ctx.fillStyle = isLightTemplate ? secondary : "#5EEAD4";
    ctx.font = `700 ${subFontSize}px "DM Sans", sans-serif`;
    ctx.textBaseline = "top";
    ctx.fillText(subText, brandX, brandBlockTopY + brandLinesH + subGap);
    ctx.restore();
  }

  // Draw top-right promotional badge
  if (badgeToDraw) {
    ctx.save();
    ctx.fillStyle = accent;
    drawRoundedRect(ctx, badgeToDraw.bx, badgeToDraw.by, badgeToDraw.bw, badgeToDraw.bh, 12);
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `800 ${badgeToDraw.fontSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.fillText(
      badgeToDraw.text,
      badgeToDraw.bx + badgeToDraw.bw / 2,
      badgeToDraw.by + badgeToDraw.bh / 2,
      badgeToDraw.bw - 16
    );
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.restore();
  }

  // Subtle accent divider line framing the store identity header
  const headerBottomY = Math.max(headerY + logoSize, brandBlockTopY + totalBrandBlockH);
  const dividerY = headerBottomY + (isWhatsappLandscape ? 12 : 16);
  ctx.save();
  ctx.fillStyle = isLightTemplate ? "rgba(11, 31, 58, 0.12)" : "rgba(255, 255, 255, 0.18)";
  ctx.fillRect(pad, dividerY, W - pad * 2, isWhatsappLandscape ? 2 : 3);
  // Small brand accent bar on the left under the logo
  ctx.fillStyle = accent;
  ctx.fillRect(pad, dividerY, isWhatsappLandscape ? 78 : 110, isWhatsappLandscape ? 3 : 4);
  ctx.restore();

  // 3A. SINGLE PRODUCT HERO LAYOUT
  if (items.length === 1) {
    const single = items[0];
    const singleImg = itemImgs[0];
    const singleHasPromo = single.price > single.promoPrice && single.promoPrice > 0;
    const singleFinal = single.promoPrice > 0 ? single.promoPrice : single.price;
    const singleDiscount = singleHasPromo
      ? Math.round(((single.price - single.promoPrice) / single.price) * 100)
      : 0;
    const singleFit: "contain" | "cover" = single.fit || (single.useProcessed ? "contain" : "cover");
    const singleDrawOpts = {
      fit: singleFit,
      scale: single.scale ?? 1,
      offsetX: single.offsetX ?? 0,
      offsetY: single.offsetY ?? 0,
      dropShadow: Boolean(single.useProcessed),
    };

    if (isWhatsappLandscape) {
      const imgW = 470;
      const imgX = W - pad - imgW;
      const imgY = Math.max(124, dividerY + 18);
      const imgH = Math.min(440, H - imgY - 46);

      ctx.save();
      drawRoundedRect(ctx, imgX, imgY, imgW, imgH, 24);
      ctx.clip();
      if (singleImg) {
        if (single.useProcessed) {
          const g = ctx.createRadialGradient(
            imgX + imgW / 2,
            imgY + imgH / 2,
            24,
            imgX + imgW / 2,
            imgY + imgH / 2,
            Math.max(imgW, imgH) * 0.65
          );
          g.addColorStop(0, isLightTemplate ? "#FFFFFF" : "rgba(255,255,255,0.22)");
          g.addColorStop(1, isLightTemplate ? "#F1F5F9" : "rgba(255,255,255,0.04)");
          ctx.fillStyle = g;
          ctx.fillRect(imgX, imgY, imgW, imgH);
        } else if (singleFit === "contain") {
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(imgX, imgY, imgW, imgH);
        }
        drawFittedProductImage(ctx, singleImg, imgX, imgY, imgW, imgH, singleDrawOpts);
      } else {
        ctx.fillStyle = isLightTemplate ? "#E2E8F0" : "#122E53";
        ctx.fillRect(imgX, imgY, imgW, imgH);
      }
      ctx.restore();

      if (singleDiscount >= 5) {
        const tag = `-${singleDiscount}%`;
        ctx.font = `800 22px "Plus Jakarta Sans", sans-serif`;
        const tw = ctx.measureText(tag).width + 26;
        ctx.fillStyle = accent;
        drawRoundedRect(ctx, imgX + 18, imgY + 18, tw, 44, 12);
        ctx.fill();
        ctx.fillStyle = "#FFFFFF";
        ctx.textBaseline = "middle";
        ctx.fillText(tag, imgX + 31, imgY + 40);
        ctx.textBaseline = "alphabetic";
      }

      const copyW = imgX - pad - 44;
      let curY = Math.max(168, dividerY + 56);
      ctx.fillStyle = textPrimary;
      ctx.font = `800 44px "Plus Jakarta Sans", sans-serif`;
      curY = wrapText(ctx, options.title || single.name, pad, curY, copyW, 52, 2);

      if (options.subtitle.trim()) {
        ctx.fillStyle = textMuted;
        ctx.font = `500 22px "DM Sans", sans-serif`;
        curY = wrapText(ctx, options.subtitle, pad, curY + 10, copyW, 30, 2);
      }

      const priceY = Math.max(curY + 36, 380);
      if (singleHasPromo) {
        drawStruckText(
          ctx,
          `De ${formatBrl(single.price)}`,
          pad,
          priceY,
          textMuted,
          `600 24px "JetBrains Mono", monospace`
        );
      }
      if (singleFinal > 0) {
        ctx.fillStyle = isLightTemplate ? secondary : "#5EEAD4";
        ctx.font = `800 58px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(formatBrl(singleFinal), pad, priceY + 60);
      }

      const ctaY = H - 96;
      ctx.fillStyle = accent;
      drawRoundedRect(ctx, pad, ctaY, Math.min(copyW, 360), 58, 14);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = `700 22px "Plus Jakarta Sans", sans-serif`;
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      ctx.fillText(
        (options.ctaText || "Pedir pelo WhatsApp").slice(0, 30),
        pad + Math.min(copyW, 360) / 2,
        ctaY + 29
      );
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
    } else {
      const imgX = pad;
      const imgY = isVertical
        ? Math.max(208, dividerY + 30)
        : Math.max(168, dividerY + 24);
      const imgW = W - pad * 2;
      const imgH = isVertical
        ? Math.max(760, 840 - Math.max(0, imgY - 200))
        : Math.max(380, 465 - Math.max(0, imgY - 155));

      ctx.save();
      drawRoundedRect(ctx, imgX, imgY, imgW, imgH, 28);
      ctx.clip();
      if (singleImg) {
        if (single.useProcessed) {
          const g = ctx.createRadialGradient(
            imgX + imgW / 2,
            imgY + imgH / 2,
            40,
            imgX + imgW / 2,
            imgY + imgH / 2,
            Math.max(imgW, imgH) * 0.65
          );
          g.addColorStop(0, isLightTemplate ? "#FFFFFF" : "rgba(255,255,255,0.22)");
          g.addColorStop(1, isLightTemplate ? "#F1F5F9" : "rgba(255,255,255,0.04)");
          ctx.fillStyle = g;
          ctx.fillRect(imgX, imgY, imgW, imgH);
        } else if (singleFit === "contain") {
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(imgX, imgY, imgW, imgH);
        }
        drawFittedProductImage(ctx, singleImg, imgX, imgY, imgW, imgH, singleDrawOpts);
      } else {
        ctx.fillStyle = isLightTemplate ? "#E2E8F0" : "#122E53";
        ctx.fillRect(imgX, imgY, imgW, imgH);
        ctx.fillStyle = textMuted;
        ctx.font = `600 32px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText(single.name || "Produto em Destaque", W / 2, imgY + imgH / 2);
        ctx.textAlign = "left";
      }
      ctx.restore();

      ctx.strokeStyle = isLightTemplate
        ? "rgba(11,31,58,0.08)"
        : "rgba(255,255,255,0.16)";
      ctx.lineWidth = 3;
      drawRoundedRect(ctx, imgX, imgY, imgW, imgH, 28);
      ctx.stroke();

      if (singleDiscount >= 5) {
        const tag = `-${singleDiscount}%`;
        const fs = isVertical ? 32 : 26;
        ctx.font = `800 ${fs}px "Plus Jakarta Sans", sans-serif`;
        const tw = ctx.measureText(tag).width + 36;
        const th = fs + 28;
        ctx.fillStyle = accent;
        drawRoundedRect(ctx, imgX + 24, imgY + 24, tw, th, 14);
        ctx.fill();
        ctx.fillStyle = "#FFFFFF";
        ctx.textBaseline = "middle";
        ctx.fillText(tag, imgX + 42, imgY + 24 + th / 2);
        ctx.textBaseline = "alphabetic";
      }

      let textY = imgY + imgH + (isVertical ? 90 : 62);
      ctx.fillStyle = textPrimary;
      ctx.font = `800 ${isVertical ? 62 : 44}px "Plus Jakarta Sans", sans-serif`;
      textY = wrapText(
        ctx,
        options.title || single.name,
        pad,
        textY,
        W - pad * 2,
        isVertical ? 74 : 52,
        2
      );

      if (options.subtitle.trim()) {
        ctx.fillStyle = textMuted;
        ctx.font = `500 ${isVertical ? 34 : 24}px "DM Sans", sans-serif`;
        textY = wrapText(
          ctx,
          options.subtitle,
          pad,
          textY + (isVertical ? 16 : 8),
          W - pad * 2,
          isVertical ? 44 : 32,
          2
        );
      }

      const bottomAreaY = H - (isVertical ? 285 : 168);
      if (singleHasPromo) {
        drawStruckText(
          ctx,
          `De ${formatBrl(single.price)} por`,
          pad,
          bottomAreaY - (isVertical ? 24 : 16),
          textMuted,
          `600 ${isVertical ? 32 : 24}px "JetBrains Mono", monospace`
        );
      }
      if (singleFinal > 0) {
        ctx.fillStyle = isLightTemplate ? secondary : "#5EEAD4";
        ctx.font = `800 ${isVertical ? 88 : 62}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(
          formatBrl(singleFinal),
          pad,
          bottomAreaY + (isVertical ? 64 : 44)
        );
      }

      const ctaW = isVertical ? W - pad * 2 : 390;
      const ctaH = isVertical ? 96 : 74;
      const ctaX = isVertical ? pad : W - pad - ctaW;
      const ctaY = isVertical ? H - 154 : H - 118;

      ctx.fillStyle = accent;
      drawRoundedRect(ctx, ctaX, ctaY, ctaW, ctaH, 18);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = `800 ${isVertical ? 32 : 24}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        (options.ctaText || "Pedir pelo WhatsApp").slice(0, 32),
        ctaX + ctaW / 2,
        ctaY + ctaH / 2
      );
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
    }
    return;
  }

  // 3B. MULTI-PRODUCT SHOWCASE LAYOUT (2 to 6 products)
  const palette = isLightTemplate
    ? {
        cardBg: "#FFFFFF",
        cardBorder: "rgba(11,31,58,0.12)",
        nameColor: "#0B1F3A",
        priceColor: secondary,
        mutedColor: "#64748B",
        accent,
        placeholderBg: "#E2E8F0",
      }
    : {
        cardBg: "rgba(255,255,255,0.97)",
        cardBorder: "rgba(255,255,255,0.28)",
        nameColor: "#0B1F3A",
        priceColor: secondary,
        mutedColor: "#64748B",
        accent,
        placeholderBg: "#E2E8F0",
      };

  // Headline + optional subtitle strip above product grid
  let cursorY = isWhatsappLandscape
    ? Math.max(146, dividerY + 42)
    : isVertical
      ? Math.max(242, dividerY + 66)
      : Math.max(198, dividerY + 52);
  ctx.fillStyle = textPrimary;
  ctx.font = `800 ${isWhatsappLandscape ? 32 : isVertical ? 54 : 38}px "Plus Jakarta Sans", sans-serif`;
  cursorY = wrapText(
    ctx,
    options.title || "Confira nossas ofertas",
    pad,
    cursorY,
    W - pad * 2,
    isWhatsappLandscape ? 38 : isVertical ? 62 : 44,
    isWhatsappLandscape ? 1 : 2
  );

  if (options.subtitle.trim() && !isWhatsappLandscape) {
    ctx.fillStyle = textMuted;
    ctx.font = `500 ${isVertical ? 28 : 20}px "DM Sans", sans-serif`;
    cursorY = wrapText(
      ctx,
      options.subtitle,
      pad,
      cursorY + 6,
      W - pad * 2,
      isVertical ? 36 : 26,
      1
    );
  }

  const gridTop = cursorY + (isWhatsappLandscape ? 14 : isVertical ? 26 : 18);
  const footerHeight = isWhatsappLandscape ? 82 : isVertical ? 156 : 112;
  const gridBottom = H - footerHeight;
  const gridW = W - pad * 2;
  const gridH = Math.max(160, gridBottom - gridTop);
  const gap = isWhatsappLandscape ? 16 : isVertical ? 24 : 20;
  const count = items.length;

  interface CardSlot {
    x: number;
    y: number;
    w: number;
    h: number;
    horizontal: boolean;
  }

  const slots: CardSlot[] = [];

  if (isWhatsappLandscape) {
    const cols = count <= 3 ? count : count === 4 ? 4 : 3;
    const rows = Math.ceil(count / cols);
    const cellW = (gridW - gap * (cols - 1)) / cols;
    const cellH = (gridH - gap * (rows - 1)) / rows;
    for (let i = 0; i < count; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      slots.push({
        x: pad + c * (cellW + gap),
        y: gridTop + r * (cellH + gap),
        w: cellW,
        h: cellH,
        horizontal: count >= 5,
      });
    }
  } else if (count === 2) {
    if (isVertical) {
      const cellH = (gridH - gap) / 2;
      for (let i = 0; i < 2; i++) {
        slots.push({
          x: pad,
          y: gridTop + i * (cellH + gap),
          w: gridW,
          h: cellH,
          horizontal: true,
        });
      }
    } else {
      const cellW = (gridW - gap) / 2;
      for (let i = 0; i < 2; i++) {
        slots.push({
          x: pad + i * (cellW + gap),
          y: gridTop,
          w: cellW,
          h: gridH,
          horizontal: false,
        });
      }
    }
  } else if (count === 3) {
    if (isVertical) {
      const cellH = (gridH - gap * 2) / 3;
      for (let i = 0; i < 3; i++) {
        slots.push({
          x: pad,
          y: gridTop + i * (cellH + gap),
          w: gridW,
          h: cellH,
          horizontal: true,
        });
      }
    } else {
      // Square 1080x1080: 1 featured wide horizontal card on top + 2 vertical cards below
      const topH = gridH * 0.42;
      const bottomH = gridH - topH - gap;
      const halfW = (gridW - gap) / 2;
      slots.push({ x: pad, y: gridTop, w: gridW, h: topH, horizontal: true });
      slots.push({ x: pad, y: gridTop + topH + gap, w: halfW, h: bottomH, horizontal: false });
      slots.push({
        x: pad + halfW + gap,
        y: gridTop + topH + gap,
        w: halfW,
        h: bottomH,
        horizontal: false,
      });
    }
  } else if (count === 4) {
    const cellW = (gridW - gap) / 2;
    const cellH = (gridH - gap) / 2;
    for (let i = 0; i < 4; i++) {
      const r = Math.floor(i / 2);
      const c = i % 2;
      slots.push({
        x: pad + c * (cellW + gap),
        y: gridTop + r * (cellH + gap),
        w: cellW,
        h: cellH,
        horizontal: false,
      });
    }
  } else {
    // 5 or 6 products: 2 cols x 3 rows on vertical/square (horizontal compact cards on square, vertical on stories)
    const cols = 2;
    const rows = 3;
    const cellW = (gridW - gap) / cols;
    const cellH = (gridH - gap * (rows - 1)) / rows;
    for (let i = 0; i < count; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      // Center last item when count === 5
      const xPos =
        count === 5 && i === 4
          ? pad + (gridW - cellW) / 2
          : pad + c * (cellW + gap);
      slots.push({
        x: xPos,
        y: gridTop + r * (cellH + gap),
        w: cellW,
        h: cellH,
        horizontal: !isVertical,
      });
    }
  }

  for (let i = 0; i < items.length; i++) {
    const slot = slots[i];
    if (!slot) continue;
    drawProductCard(ctx, items[i], itemImgs[i], slot.x, slot.y, slot.w, slot.h, slot.horizontal, palette);
  }

  // Footer CTA bar for multi-product banners
  const ctaH = isWhatsappLandscape ? 54 : isVertical ? 90 : 72;
  const ctaY = H - (isWhatsappLandscape ? 66 : isVertical ? 128 : 94);
  const ctaW = isVertical ? gridW : Math.min(440, gridW * 0.48);
  const ctaX = isVertical ? pad : W - pad - ctaW;

  if (!isVertical) {
    ctx.fillStyle = textPrimary;
    ctx.font = `700 ${isWhatsappLandscape ? 19 : 22}px "Plus Jakarta Sans", sans-serif`;
    ctx.textBaseline = "middle";
    ctx.fillText(
      `Peça na ${options.store.name}`.slice(0, 34),
      pad,
      ctaY + ctaH * 0.36
    );
    if (options.store.whatsapp) {
      ctx.fillStyle = isLightTemplate ? secondary : "#5EEAD4";
      ctx.font = `600 ${isWhatsappLandscape ? 16 : 19}px "DM Sans", sans-serif`;
      ctx.fillText(options.store.whatsapp, pad, ctaY + ctaH * 0.72);
    }
    ctx.textBaseline = "alphabetic";
  }

  ctx.fillStyle = accent;
  drawRoundedRect(ctx, ctaX, ctaY, ctaW, ctaH, 16);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `800 ${isWhatsappLandscape ? 20 : isVertical ? 30 : 23}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(
    (options.ctaText || "Pedir pelo WhatsApp").slice(0, 32),
    ctaX + ctaW / 2,
    ctaY + ctaH / 2
  );
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
}
