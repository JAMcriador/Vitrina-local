// Constants synchronized verbatim with firebase-blueprint.json & firestore.rules
export const LIMITS = {
  ID_MAX: 128,
  STORE_NAME_MIN: 2,
  STORE_NAME_MAX: 80,
  SLUG_MIN: 2,
  SLUG_MAX: 64,
  SEGMENT_MIN: 2,
  SEGMENT_MAX: 50,
  STORE_DESC_MAX: 500,
  WHATSAPP_MIN: 8,
  WHATSAPP_MAX: 20,
  ADDRESS_MAX: 200,
  HOURS_MAX: 140,
  URL_MAX: 600,
  MEDIA_DATA_URL_MAX: 400000,
  PRODUCT_NAME_MIN: 2,
  PRODUCT_NAME_MAX: 100,
  CATEGORY_MIN: 2,
  CATEGORY_MAX: 50,
  PRODUCT_DESC_MAX: 500,
  PRICE_MAX: 1000000,
  BANNER_TITLE_MIN: 2,
  BANNER_TITLE_MAX: 90,
  BANNER_SUBTITLE_MAX: 140,
  BANNER_CTA_MIN: 1,
  BANNER_CTA_MAX: 45,
  BANNER_BADGE_MAX: 30,
} as const;

export const PATTERNS = {
  ID: /^[a-zA-Z0-9_\-]+$/,
  SLUG: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  WHATSAPP: /^[0-9+()\-\s]{8,20}$/,
  HEX_COLOR: /^#[0-9a-fA-F]{6}$/,
  MEDIA_REF: /^fsmedia:\/\/([a-zA-Z0-9_\-]+)\/([a-zA-Z0-9_\-]+)$/,
  DATA_IMAGE_URL: /^data:image\/(jpeg|png|webp);base64,/,
} as const;

export function sanitizeSlug(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, LIMITS.SLUG_MAX);
}

export function isValidSafeUrl(url: string, allowDataUrl = false): boolean {
  if (!url) return true;
  if (allowDataUrl && PATTERNS.DATA_IMAGE_URL.test(url)) {
    return url.length <= LIMITS.MEDIA_DATA_URL_MAX;
  }
  if (url.length > LIMITS.URL_MAX) return false;
  if (url.startsWith("/src/assets/")) return true;
  if (PATTERNS.MEDIA_REF.test(url)) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function formatBrl(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(Number.isFinite(value) ? value : 0);
}

export function normalizeWhatsappDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("55") && digits.length >= 12) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

export function buildWhatsappUrl(rawPhone: string, message: string): string {
  const digits = normalizeWhatsappDigits(rawPhone);
  if (!digits) return "#";
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function validateStoreForm(
  data: {
    name: string;
    slug: string;
    segment: string;
    whatsapp: string;
    primaryColor: string;
    secondaryColor: string;
    accentColor: string;
    logoUrl: string;
    coverUrl: string;
  },
  options?: { allowDataUrl?: boolean }
): string | null {
  const name = data.name.trim();
  const slug = data.slug.trim();
  const segment = data.segment.trim();
  const whatsapp = data.whatsapp.trim();
  const allowDataUrl = Boolean(options?.allowDataUrl);

  if (name.length < LIMITS.STORE_NAME_MIN || name.length > LIMITS.STORE_NAME_MAX) {
    return `O nome comercial deve ter entre ${LIMITS.STORE_NAME_MIN} e ${LIMITS.STORE_NAME_MAX} caracteres.`;
  }
  if (!PATTERNS.SLUG.test(slug) || slug.length < LIMITS.SLUG_MIN || slug.length > LIMITS.SLUG_MAX) {
    return "O endereço da vitrine (slug) deve conter apenas letras minúsculas, números e hífens.";
  }
  if (segment.length < LIMITS.SEGMENT_MIN || segment.length > LIMITS.SEGMENT_MAX) {
    return `O segmento deve ter entre ${LIMITS.SEGMENT_MIN} e ${LIMITS.SEGMENT_MAX} caracteres.`;
  }
  if (!PATTERNS.WHATSAPP.test(whatsapp)) {
    return "Informe um WhatsApp válido com DDD (ex: (11) 99999-8888).";
  }
  if (
    !PATTERNS.HEX_COLOR.test(data.primaryColor) ||
    !PATTERNS.HEX_COLOR.test(data.secondaryColor) ||
    !PATTERNS.HEX_COLOR.test(data.accentColor)
  ) {
    return "As cores da marca devem estar no formato hexadecimal (#RRGGBB).";
  }
  if (
    !isValidSafeUrl(data.logoUrl, allowDataUrl) ||
    !isValidSafeUrl(data.coverUrl, allowDataUrl)
  ) {
    return "URL de imagem inválida ou muito longa (máximo 600 caracteres).";
  }
  return null;
}

export function validateProductForm(
  data: {
    name: string;
    category: string;
    price: number;
    promoPrice: number;
    imageUrl: string;
    processedImageUrl?: string;
  },
  options?: { allowDataUrl?: boolean }
): string | null {
  const name = data.name.trim();
  const category = data.category.trim();
  const allowDataUrl = Boolean(options?.allowDataUrl);

  if (name.length < LIMITS.PRODUCT_NAME_MIN || name.length > LIMITS.PRODUCT_NAME_MAX) {
    return `O nome do produto deve ter entre ${LIMITS.PRODUCT_NAME_MIN} e ${LIMITS.PRODUCT_NAME_MAX} caracteres.`;
  }
  if (category.length < LIMITS.CATEGORY_MIN || category.length > LIMITS.CATEGORY_MAX) {
    return `A categoria deve ter entre ${LIMITS.CATEGORY_MIN} e ${LIMITS.CATEGORY_MAX} caracteres.`;
  }
  if (!Number.isFinite(data.price) || data.price <= 0 || data.price > LIMITS.PRICE_MAX) {
    return "Informe um preço regular maior que R$ 0,00.";
  }
  if (!Number.isFinite(data.promoPrice) || data.promoPrice < 0 || data.promoPrice >= data.price) {
    return "O preço promocional deve ser maior ou igual a zero e menor que o preço normal.";
  }
  if (!isValidSafeUrl(data.imageUrl, allowDataUrl)) {
    return "URL da foto do produto inválida (use um link http/https ou envie a foto do dispositivo).";
  }
  if (data.processedImageUrl && !isValidSafeUrl(data.processedImageUrl, allowDataUrl)) {
    return "URL da versão tratada da foto inválida.";
  }
  return null;
}
