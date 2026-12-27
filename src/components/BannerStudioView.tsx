import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  ExternalLink,
  Loader2,
  Maximize2,
  Palette,
  RotateCcw,
  Save,
  Scissors,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { FORMAT_DIMENSIONS, renderBannerToCanvas } from "../lib/bannerRenderer";
import { formatBrl, LIMITS } from "../lib/validation";
import {
  BannerFormat,
  BannerInput,
  BannerProductItem,
  BannerRecord,
  BannerTemplateId,
  Product,
  ProductInput,
  Store,
} from "../types";
import { ImagePrepModal } from "./ImagePrepModal";
import { SmartImage } from "./SmartImage";

export interface BannerDraftPrefill {
  productId?: string;
  title?: string;
  subtitle?: string;
  ctaText?: string;
}

interface EditableBannerItem {
  id: string;
  name: string;
  originalImageUrl: string;
  processedImageUrl: string;
  useProcessed: boolean;
  fit: "contain" | "cover";
  scale: number;
  offsetX: number;
  offsetY: number;
  imageProvider?: string;
  imageLicense?: string;
  imageSourceUrl?: string;
  imageAttributionLabel?: string;
  priceInput: string;
  promoPriceInput: string;
}

interface BannerStudioViewProps {
  activeStore: Store | null;
  products: Product[];
  banners: BannerRecord[];
  totalBannerCount?: number;
  hasMoreBanners?: boolean;
  loadingMoreBanners?: boolean;
  onLoadMoreBanners?: () => Promise<void>;
  hasMoreProducts?: boolean;
  loadingMoreProducts?: boolean;
  onLoadMoreProducts?: () => Promise<void>;
  isDemoMode: boolean;
  prefill?: BannerDraftPrefill | null;
  onSaveBanner: (input: BannerInput) => Promise<void>;
  onDeleteBanner: (bannerId: string) => Promise<void>;
  onUpdateProduct: (productId: string, input: ProductInput) => Promise<void>;
  onGoToStoreSetup: () => void;
}

const MAX_BANNER_PRODUCTS = 6;

const TEMPLATES: { id: BannerTemplateId; label: string; desc: string }[] = [
  { id: "oferta-relampago", label: "Oferta Relâmpago", desc: "Fundo marinho com destaque vibrante" },
  { id: "vitrine-elegante", label: "Vitrine Elegante", desc: "Fundo claro editorial e limpo" },
  { id: "destaque-dia", label: "Destaque do Dia", desc: "Visual escuro focado no produto" },
  { id: "combo-especial", label: "Combo Comercial", desc: "Branco limpo com barra da marca" },
];

const FORMATS: { id: BannerFormat; label: string; sub: string }[] = [
  { id: "instagram", label: "Instagram Feed", sub: "1080 × 1080" },
  { id: "stories", label: "Stories", sub: "1080 × 1920" },
  { id: "whatsapp-status", label: "Status WhatsApp", sub: "1080 × 1920" },
  { id: "whatsapp", label: "Link WhatsApp", sub: "1200 × 628" },
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function productToEditableItem(p: Product): EditableBannerItem {
  const hasProcessed = Boolean(p.processedImageUrl);
  const useProcessed = Boolean(p.useProcessedInBanner && hasProcessed);
  return {
    id: p.id,
    name: p.name,
    originalImageUrl: p.imageUrl,
    processedImageUrl: p.processedImageUrl || "",
    useProcessed,
    fit: "contain",
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    imageProvider: p.imageProvider,
    imageLicense: p.imageLicense,
    imageSourceUrl: p.imageSourceUrl,
    imageAttributionLabel: p.imageAttributionLabel,
    priceInput: p.price > 0 ? p.price.toFixed(2) : "0.00",
    promoPriceInput: p.promoPrice > 0 ? p.promoPrice.toFixed(2) : "",
  };
}

function parsePrice(raw: string): number {
  const num = Number(String(raw).replace(",", "."));
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

function serializeItemsForSave(items: BannerProductItem[]): string | undefined {
  const sanitized = items.slice(0, MAX_BANNER_PRODUCTS).map((item) => ({
    id: item.id.slice(0, 64),
    name: item.name.slice(0, 60),
    // Avoid storing huge inline data URLs inside itemsJson; keep short refs/URLs
    imageUrl:
      item.imageUrl.startsWith("data:") || item.imageUrl.length > 350 ? "" : item.imageUrl,
    price: Number(item.price.toFixed(2)),
    promoPrice: Number(item.promoPrice.toFixed(2)),
    useProcessed: Boolean(item.useProcessed),
    fit: item.fit === "contain" ? "contain" : "cover",
    scale: Number(clamp(item.scale ?? 1, 0.6, 1.8).toFixed(2)),
    offsetX: Number(clamp(item.offsetX ?? 0, -0.45, 0.45).toFixed(2)),
    offsetY: Number(clamp(item.offsetY ?? 0, -0.45, 0.45).toFixed(2)),
  }));
  const raw = JSON.stringify(sanitized);
  return raw.length <= 4500 ? raw : undefined;
}

export const BannerStudioView: React.FC<BannerStudioViewProps> = ({
  activeStore,
  products,
  banners,
  totalBannerCount,
  hasMoreBanners = false,
  loadingMoreBanners = false,
  onLoadMoreBanners,
  hasMoreProducts = false,
  loadingMoreProducts = false,
  onLoadMoreProducts,
  isDemoMode,
  prefill,
  onSaveBanner,
  onDeleteBanner,
  onUpdateProduct,
  onGoToStoreSetup,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderTokenRef = useRef(0);

  const [selectedItems, setSelectedItems] = useState<EditableBannerItem[]>([]);
  const [productQuery, setProductQuery] = useState("");

  const [templateId, setTemplateId] = useState<BannerTemplateId>("oferta-relampago");
  const [format, setFormat] = useState<BannerFormat>("instagram");
  const [badgeText, setBadgeText] = useState("OFERTA DA SEMANA");
  const [title, setTitle] = useState("Promoção Especial na Vitrine");
  const [subtitle, setSubtitle] = useState("Peça agora com atendimento rápido direto pelo WhatsApp");
  const [ctaText, setCtaText] = useState("Pedir pelo WhatsApp");

  // Custom single-product fallback when no catalog product is selected
  const [customProductName, setCustomProductName] = useState("Produto em Destaque");
  const [customPrice, setCustomPrice] = useState("39.90");
  const [customPromoPrice, setCustomPromoPrice] = useState("29.90");

  const [useStoreColors, setUseStoreColors] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [prepTargetId, setPrepTargetId] = useState<string | null>(null);

  const filteredCatalog = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
    );
  }, [products, productQuery]);

  // Apply initial product or prefill from Products/Marketing Assistant
  useEffect(() => {
    if (prefill?.productId) {
      const found = products.find((p) => p.id === prefill.productId);
      if (found) {
        const item = productToEditableItem(found);
        setSelectedItems([item]);
        setTitle(found.name.slice(0, LIMITS.BANNER_TITLE_MAX));
        setSubtitle(
          (
            found.description ||
            `${found.category} disponível na ${activeStore?.name || "loja"}`
          ).slice(0, LIMITS.BANNER_SUBTITLE_MAX)
        );
        setBadgeText(found.promoPrice > 0 ? "OFERTA ESPECIAL" : "DESTAQUE");
      }
    } else if (selectedItems.length === 0 && products.length > 0) {
      const first = products[0];
      setSelectedItems([productToEditableItem(first)]);
      setTitle(first.name.slice(0, LIMITS.BANNER_TITLE_MAX));
      setSubtitle(
        (
          first.description ||
          `${first.category} disponível na ${activeStore?.name || "loja"}`
        ).slice(0, LIMITS.BANNER_SUBTITLE_MAX)
      );
      setBadgeText(first.promoPrice > 0 ? "OFERTA ESPECIAL" : "DESTAQUE");
    }
    if (prefill?.title) setTitle(prefill.title.slice(0, LIMITS.BANNER_TITLE_MAX));
    if (prefill?.subtitle) setSubtitle(prefill.subtitle.slice(0, LIMITS.BANNER_SUBTITLE_MAX));
    if (prefill?.ctaText) setCtaText(prefill.ctaText.slice(0, LIMITS.BANNER_CTA_MAX));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill, products.length]);

  const toggleProduct = (prod: Product) => {
    setSelectedItems((prev) => {
      const exists = prev.some((i) => i.id === prod.id);
      if (exists) {
        return prev.filter((i) => i.id !== prod.id);
      }
      if (prev.length >= MAX_BANNER_PRODUCTS) {
        return prev;
      }
      const next = [...prev, productToEditableItem(prod)];
      if (next.length === 1) {
        setTitle(prod.name.slice(0, LIMITS.BANNER_TITLE_MAX));
        setSubtitle(
          (
            prod.description ||
            `${prod.category} disponível na ${activeStore?.name || "loja"}`
          ).slice(0, LIMITS.BANNER_SUBTITLE_MAX)
        );
        setBadgeText(prod.promoPrice > 0 ? "OFERTA ESPECIAL" : "DESTAQUE");
      } else if (prev.length === 1) {
        setTitle(`Ofertas de ${activeStore?.name || "hoje"}`.slice(0, LIMITS.BANNER_TITLE_MAX));
        setBadgeText("COMBO & OFERTAS");
      }
      return next;
    });
  };

  const updateItemField = <K extends keyof EditableBannerItem>(
    id: string,
    field: K,
    value: EditableBannerItem[K]
  ) => {
    setSelectedItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
  };

  const resetItemFraming = (id: string) => {
    setSelectedItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              scale: 1,
              offsetX: 0,
              offsetY: 0,
              fit: item.useProcessed && item.processedImageUrl ? "contain" : item.fit,
            }
          : item
      )
    );
  };

  const toggleItemVersion = (id: string, useProcessed: boolean) => {
    setSelectedItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const canUse = useProcessed && Boolean(item.processedImageUrl);
        return {
          ...item,
          useProcessed: canUse,
          fit: canUse ? "contain" : "cover",
        };
      })
    );
  };

  const moveItem = (index: number, direction: -1 | 1) => {
    setSelectedItems((prev) => {
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, moved);
      return copy;
    });
  };

  const removeItem = (id: string) => {
    setSelectedItems((prev) => prev.filter((item) => item.id !== id));
  };

  const prepTargetItem = useMemo(
    () => (prepTargetId ? selectedItems.find((i) => i.id === prepTargetId) || null : null),
    [prepTargetId, selectedItems]
  );

  const handleApprovePrep = async (processedImageUrl: string) => {
    if (!prepTargetId) return;
    const targetId = prepTargetId;
    setPrepTargetId(null);
    setSelectedItems((prev) =>
      prev.map((item) =>
        item.id === targetId
          ? {
              ...item,
              processedImageUrl,
              useProcessed: true,
              fit: "contain",
              scale: 1,
              offsetX: 0,
              offsetY: 0,
            }
          : item
      )
    );
    const catalogProd = products.find((p) => p.id === targetId);
    if (catalogProd) {
      try {
        await onUpdateProduct(catalogProd.id, {
          name: catalogProd.name,
          category: catalogProd.category,
          description: catalogProd.description,
          price: catalogProd.price,
          promoPrice: catalogProd.promoPrice,
          imageUrl: catalogProd.imageUrl,
          processedImageUrl,
          useProcessedInBanner: true,
          imageProvider: catalogProd.imageProvider,
          imageLicense: catalogProd.imageLicense,
          imageSourceUrl: catalogProd.imageSourceUrl,
          imageAttributionLabel: catalogProd.imageAttributionLabel,
          isAvailable: catalogProd.isAvailable,
          isDemo: catalogProd.isDemo,
        });
      } catch (err) {
        setSaveError(
          err instanceof Error
            ? `PNG aplicado neste banner, mas não foi salvo no catálogo: ${err.message}`
            : "PNG aplicado neste banner, mas não foi salvo no catálogo."
        );
      }
    }
  };

  const handleKeepOriginalFromPrep = () => {
    if (prepTargetId) {
      toggleItemVersion(prepTargetId, false);
    }
    setPrepTargetId(null);
  };

  // Convert current state to BannerProductItem[]
  const canvasItems: BannerProductItem[] = useMemo(() => {
    if (selectedItems.length > 0) {
      return selectedItems.map((item) => {
        const activeUseProcessed = Boolean(item.useProcessed && item.processedImageUrl);
        return {
          id: item.id,
          name: item.name,
          imageUrl: activeUseProcessed ? item.processedImageUrl : item.originalImageUrl,
          price: parsePrice(item.priceInput),
          promoPrice: parsePrice(item.promoPriceInput),
          useProcessed: activeUseProcessed,
          fit: item.fit,
          scale: item.scale,
          offsetX: item.offsetX,
          offsetY: item.offsetY,
        };
      });
    }
    return [
      {
        id: "custom",
        name: customProductName,
        imageUrl: "",
        price: parsePrice(customPrice),
        promoPrice: parsePrice(customPromoPrice),
        useProcessed: false,
        fit: "contain",
        scale: 1,
        offsetX: 0,
        offsetY: 0,
      },
    ];
  }, [selectedItems, customProductName, customPrice, customPromoPrice]);

  const loadSavedBanner = (b: BannerRecord) => {
    setTemplateId(b.templateId);
    setFormat(b.format);
    setBadgeText(b.badgeText);
    setTitle(b.title);
    setSubtitle(b.subtitle);
    setCtaText(b.ctaText);

    if (b.itemsJson) {
      try {
        const parsed = JSON.parse(b.itemsJson) as BannerProductItem[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setSelectedItems(
            parsed.slice(0, MAX_BANNER_PRODUCTS).map((item) => {
              const catalogMatch = products.find((p) => p.id === item.id);
              const originalUrl = catalogMatch?.imageUrl || item.imageUrl || "";
              const processedUrl =
                catalogMatch?.processedImageUrl ||
                (item.useProcessed && item.imageUrl ? item.imageUrl : "");
              const canUseProcessed = Boolean(item.useProcessed && processedUrl);
              return {
                id: item.id || `item-${Math.random().toString(36).slice(2, 8)}`,
                name: item.name || catalogMatch?.name || "Produto",
                originalImageUrl: originalUrl,
                processedImageUrl: processedUrl,
                useProcessed: canUseProcessed,
                fit: item.fit === "contain" || item.fit === "cover"
                  ? item.fit
                  : canUseProcessed
                  ? "contain"
                  : "cover",
                scale: clamp(typeof item.scale === "number" ? item.scale : 1, 0.6, 1.8),
                offsetX: clamp(typeof item.offsetX === "number" ? item.offsetX : 0, -0.45, 0.45),
                offsetY: clamp(typeof item.offsetY === "number" ? item.offsetY : 0, -0.45, 0.45),
                imageProvider: catalogMatch?.imageProvider,
                imageLicense: catalogMatch?.imageLicense,
                imageSourceUrl: catalogMatch?.imageSourceUrl,
                imageAttributionLabel: catalogMatch?.imageAttributionLabel,
                priceInput: item.price > 0 ? item.price.toFixed(2) : "0.00",
                promoPriceInput: item.promoPrice > 0 ? item.promoPrice.toFixed(2) : "",
              };
            })
          );
          return;
        }
      } catch {
        // Fallback to single item fields below
      }
    }

    const foundProd = b.productId ? products.find((p) => p.id === b.productId) : null;
    if (b.productId || b.productImageUrl) {
      const hasPromo = b.originalPrice > b.displayPrice && b.displayPrice > 0;
      const originalUrl = foundProd?.imageUrl || b.productImageUrl || "";
      const processedUrl = foundProd?.processedImageUrl || "";
      const useProcessed = Boolean(foundProd?.useProcessedInBanner && processedUrl);
      setSelectedItems([
        {
          id: b.productId || `saved-${b.id}`,
          name: b.productName,
          originalImageUrl: originalUrl,
          processedImageUrl: processedUrl,
          useProcessed,
          fit: useProcessed ? "contain" : "cover",
          scale: 1,
          offsetX: 0,
          offsetY: 0,
          imageProvider: foundProd?.imageProvider,
          imageLicense: foundProd?.imageLicense,
          imageSourceUrl: foundProd?.imageSourceUrl,
          imageAttributionLabel: foundProd?.imageAttributionLabel,
          priceInput: (hasPromo ? b.originalPrice : b.displayPrice).toFixed(2),
          promoPriceInput: hasPromo ? b.displayPrice.toFixed(2) : "",
        },
      ]);
    } else {
      setSelectedItems([]);
      setCustomProductName(b.productName);
      const hasPromo = b.originalPrice > b.displayPrice && b.displayPrice > 0;
      setCustomPrice((hasPromo ? b.originalPrice : b.displayPrice).toFixed(2));
      setCustomPromoPrice(hasPromo ? b.displayPrice.toFixed(2) : "");
    }
  };

  // Render live canvas preview
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeStore) return;

    const token = ++renderTokenRef.current;
    const primaryItem = canvasItems[0];
    const displayPrice =
      primaryItem.promoPrice > 0 ? primaryItem.promoPrice : primaryItem.price;
    const originalPrice =
      primaryItem.promoPrice > 0 && primaryItem.price > primaryItem.promoPrice
        ? primaryItem.price
        : 0;

    setRendering(true);
    renderBannerToCanvas(canvas, {
      store: activeStore,
      productName: primaryItem.name,
      productImageUrl: primaryItem.imageUrl,
      items: canvasItems,
      title,
      subtitle,
      ctaText,
      badgeText,
      displayPrice,
      originalPrice,
      templateId,
      format,
      useStoreColors,
    }).finally(() => {
      if (renderTokenRef.current === token) {
        setRendering(false);
      }
    });
  }, [
    activeStore,
    canvasItems,
    title,
    subtitle,
    ctaText,
    badgeText,
    templateId,
    format,
    useStoreColors,
  ]);

  const handleExportPng = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !activeStore) return;
    setExportError(null);
    setExporting(true);
    try {
      // Ensure latest frame is fully rendered before exporting
      const primaryItem = canvasItems[0];
      await renderBannerToCanvas(canvas, {
        store: activeStore,
        productName: primaryItem.name,
        productImageUrl: primaryItem.imageUrl,
        items: canvasItems,
        title,
        subtitle,
        ctaText,
        badgeText,
        displayPrice:
          primaryItem.promoPrice > 0 ? primaryItem.promoPrice : primaryItem.price,
        originalPrice:
          primaryItem.promoPrice > 0 && primaryItem.price > primaryItem.promoPrice
            ? primaryItem.price
            : 0,
        templateId,
        format,
        useStoreColors,
      });

      const fileName = `banner-${activeStore.slug}-${format}-${canvasItems.length}prod.png`;
      await new Promise<void>((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (!blob) {
            reject(new Error("canvas-blob-failed"));
            return;
          }
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.download = fileName;
          link.href = url;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          setTimeout(() => URL.revokeObjectURL(url), 1500);
          resolve();
        }, "image/png");
      });
    } catch {
      try {
        const dataUrl = canvas.toDataURL("image/png");
        const link = document.createElement("a");
        link.download = `banner-${activeStore.slug}-${format}.png`;
        link.href = dataUrl;
        link.click();
      } catch {
        setExportError(
          "Uma imagem externa bloqueou a exportação direta em PNG. Use 'Buscar imagem' ou 'Enviar do dispositivo' no cadastro do produto para exportar sem bloqueios."
        );
      }
    } finally {
      setExporting(false);
    }
  };

  const handleSave = async () => {
    if (!activeStore) return;
    setSaving(true);
    setSavedOk(false);
    setSaveError(null);
    setExportError(null);
    try {
      const primaryItem = canvasItems[0];
      const displayPrice =
        primaryItem.promoPrice > 0 ? primaryItem.promoPrice : primaryItem.price;
      const originalPrice =
        primaryItem.promoPrice > 0 && primaryItem.price > primaryItem.promoPrice
          ? primaryItem.price
          : 0;
      const summaryName =
        canvasItems.length > 1
          ? `${primaryItem.name.slice(0, 60)} (+${canvasItems.length - 1})`
          : primaryItem.name;

      await onSaveBanner({
        productId: selectedItems[0]?.id || "",
        title: title.trim() || summaryName,
        subtitle: subtitle.trim(),
        ctaText: ctaText.trim() || "Pedir pelo WhatsApp",
        badgeText: badgeText.trim(),
        templateId,
        format,
        displayPrice,
        originalPrice,
        productName: summaryName.trim().slice(0, LIMITS.PRODUCT_NAME_MAX) || "Oferta",
        productImageUrl:
          primaryItem.imageUrl.startsWith("data:") || primaryItem.imageUrl.length > LIMITS.URL_MAX
            ? ""
            : primaryItem.imageUrl.trim(),
        productCount: Math.min(MAX_BANNER_PRODUCTS, Math.max(1, canvasItems.length)),
        itemsJson: serializeItemsForSave(canvasItems),
      });
      setSavedOk(true);
      setTimeout(() => setSavedOk(false), 2500);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Não foi possível salvar a arte.");
    } finally {
      setSaving(false);
    }
  };

  if (!activeStore) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-xl mx-auto">
        <Palette className="w-10 h-10 text-slate-400 mx-auto mb-3" />
        <h2 className="font-display text-xl font-bold text-[#0B1F3A] mb-2">
          Cadastre uma loja para usar o Estúdio
        </h2>
        <p className="text-sm text-slate-600 mb-5">
          Os banners utilizam automaticamente o logotipo, WhatsApp e paleta de cores do seu estabelecimento.
        </p>
        <button
          type="button"
          onClick={onGoToStoreSetup}
          className="px-5 py-2.5 rounded-xl bg-[#EA580C] text-white text-sm font-semibold cursor-pointer"
        >
          Configurar Minha Loja
        </button>
      </div>
    );
  }

  const dims = FORMAT_DIMENSIONS[format];

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A] tracking-tight">
            Estúdio de Banners
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Selecione 1 ou até {MAX_BANNER_PRODUCTS} produtos, revise textos e preços e exporte em PNG pronto para publicar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:border-[#0B1F3A] text-sm font-semibold text-[#0B1F3A] cursor-pointer disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : savedOk ? (
              <Check className="w-4 h-4 text-[#0D9488]" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>{savedOk ? "Salvo no painel" : "Salvar arte"}</span>
          </button>

          <button
            type="button"
            onClick={handleExportPng}
            disabled={exporting}
            className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            {exporting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span>{exporting ? "Gerando PNG..." : "Exportar PNG"}</span>
          </button>
        </div>
      </div>

      {(exportError || saveError) && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {exportError || saveError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Live Canvas Preview — shown first on mobile for quick visual feedback */}
        <div className="lg:col-span-7 lg:order-2 bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 lg:sticky lg:top-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="font-display text-sm font-bold text-[#0B1F3A]">
                Pré-visualização em tempo real
              </h2>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {dims.ratioLabel}
                <span aria-hidden="true"> · </span>
                {canvasItems.length} {canvasItems.length === 1 ? "produto" : "produtos"}
              </p>
            </div>
            {rendering && (
              <span className="inline-flex items-center gap-1.5 text-xs text-[#0D9488] font-medium">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Atualizando...
              </span>
            )}
          </div>

          <div className="bg-slate-100 rounded-2xl p-3 sm:p-6 flex items-center justify-center overflow-hidden min-h-[280px] sm:min-h-[380px]">
            <canvas
              ref={canvasRef}
              className="max-w-full max-h-[560px] w-auto h-auto rounded-xl shadow-md border border-slate-200/80"
            />
          </div>
        </div>

        {/* Left Controls */}
        <div className="lg:col-span-5 lg:order-1 space-y-5">
          {/* Multi-product Picker */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold text-[#0B1F3A]">
                Produtos no banner ({selectedItems.length}/{MAX_BANNER_PRODUCTS})
              </h2>
              {selectedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedItems([])}
                  className="text-xs font-semibold text-slate-500 hover:text-red-600 cursor-pointer"
                >
                  Limpar seleção
                </button>
              )}
            </div>

            {products.length === 0 ? (
              <p className="text-xs text-slate-500">
                Você ainda não cadastrou produtos. Preencha os campos personalizados abaixo para montar uma arte rápida.
              </p>
            ) : (
              <>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={productQuery}
                    onChange={(e) => setProductQuery(e.target.value)}
                    placeholder="Filtrar produtos do catálogo..."
                    className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                  />
                </div>

                <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                  {filteredCatalog.map((prod) => {
                    const isSelected = selectedItems.some((i) => i.id === prod.id);
                    const disabled = !isSelected && selectedItems.length >= MAX_BANNER_PRODUCTS;
                    return (
                      <button
                        key={prod.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => toggleProduct(prod)}
                        className={`w-full min-h-[52px] p-2 rounded-xl border flex items-center gap-3 text-left transition-colors cursor-pointer disabled:opacity-50 ${
                          isSelected
                            ? "border-[#0D9488] bg-[#F0FDFA]"
                            : "border-slate-200 hover:border-slate-300 bg-white"
                        }`}
                      >
                        <div className="w-10 h-10 rounded-lg bg-slate-100 overflow-hidden shrink-0">
                          <SmartImage
                            src={prod.imageUrl}
                            alt={prod.name}
                            className="w-full h-full object-cover"
                            fallback={
                              <div className="w-full h-full flex items-center justify-center text-[10px] text-slate-400">
                                Foto
                              </div>
                            }
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-[#0B1F3A] truncate">
                            {prod.name}
                          </div>
                          <div className="text-[11px] text-slate-500 tabular-nums truncate">
                            {prod.promoPrice > 0 ? (
                              <>
                                <span className="font-semibold text-[#0D9488]">
                                  {formatBrl(prod.promoPrice)}
                                </span>
                                <span aria-hidden="true"> · </span>
                                <span className="line-through">{formatBrl(prod.price)}</span>
                              </>
                            ) : (
                              formatBrl(prod.price)
                            )}
                            {prod.processedImageUrl && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span className="text-[#0D9488] font-medium">PNG sem fundo</span>
                              </>
                            )}
                          </div>
                        </div>
                        <div
                          className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 ${
                            isSelected
                              ? "bg-[#0D9488] border-[#0D9488] text-white"
                              : "border-slate-300 bg-white"
                          }`}
                        >
                          {isSelected && <Check className="w-3.5 h-3.5" />}
                        </div>
                      </button>
                    );
                  })}
                  {hasMoreProducts && onLoadMoreProducts && (
                    <button
                      type="button"
                      disabled={loadingMoreProducts}
                      onClick={() => onLoadMoreProducts()}
                      className="w-full py-2 px-3 rounded-xl border border-slate-200 hover:border-[#0B1F3A] bg-slate-50 text-xs font-semibold text-[#0B1F3A] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {loadingMoreProducts && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>
                        {loadingMoreProducts ? "Carregando..." : "Carregar mais produtos"}
                      </span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Formats & Templates */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                Formato de exportação
              </label>
              <div className="grid grid-cols-2 gap-2">
                {FORMATS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFormat(f.id)}
                    className={`min-h-[52px] p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      format === f.id
                        ? "border-[#0D9488] bg-[#F0FDFA] text-[#0B1F3A]"
                        : "border-slate-200 hover:border-slate-300 text-slate-600"
                    }`}
                  >
                    <div className="text-xs font-bold truncate">{f.label}</div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5">{f.sub}</div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                Modelo promocional
              </label>
              <div className="grid grid-cols-2 gap-2">
                {TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setTemplateId(tpl.id)}
                    className={`min-h-[56px] p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      templateId === tpl.id
                        ? "border-[#0B1F3A] bg-[#0B1F3A] text-white"
                        : "border-slate-200 hover:border-slate-300 text-[#0B1F3A]"
                    }`}
                  >
                    <div className="text-xs font-bold">{tpl.label}</div>
                    <div
                      className={`text-[11px] mt-0.5 ${
                        templateId === tpl.id ? "text-slate-300" : "text-slate-500"
                      }`}
                    >
                      {tpl.desc}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between pt-1 text-xs font-medium text-slate-700 cursor-pointer min-h-[36px]">
              <span>Usar cores e logotipo da loja ({activeStore.name})</span>
              <input
                type="checkbox"
                checked={useStoreColors}
                onChange={(e) => setUseStoreColors(e.target.checked)}
                className="w-4 h-4 accent-[#0D9488]"
              />
            </label>
          </div>

          {/* Copy Editor */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
            <h2 className="font-display text-sm font-bold text-[#0B1F3A]">
              Textos da arte
            </h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Selo superior
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.BANNER_BADGE_MAX}
                  value={badgeText}
                  onChange={(e) => setBadgeText(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Chamada do botão
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.BANNER_CTA_MAX}
                  value={ctaText}
                  onChange={(e) => setCtaText(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Título principal *
              </label>
              <input
                type="text"
                maxLength={LIMITS.BANNER_TITLE_MAX}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Subtítulo comercial
              </label>
              <textarea
                rows={2}
                maxLength={LIMITS.BANNER_SUBTITLE_MAX}
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
              />
            </div>
          </div>

          {/* Per-Product Editable Names & Prices */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
            <div>
              <h2 className="font-display text-sm font-bold text-[#0B1F3A]">
                Editar nomes e preços no banner
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Ajustes feitos aqui valem apenas para esta arte e não alteram o catálogo da vitrine.
              </p>
            </div>

            {selectedItems.length === 0 ? (
              <div className="space-y-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nome do produto na arte
                  </label>
                  <input
                    type="text"
                    maxLength={LIMITS.PRODUCT_NAME_MAX}
                    value={customProductName}
                    onChange={(e) => setCustomProductName(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Preço normal (R$)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={customPrice}
                      onChange={(e) => setCustomPrice(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Promocional (R$)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={customPromoPrice}
                      onChange={(e) => setCustomPromoPrice(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {selectedItems.map((item, idx) => {
                  const hasOriginal = Boolean(item.originalImageUrl);
                  const hasProcessed = Boolean(item.processedImageUrl);
                  const activeSrc =
                    item.useProcessed && hasProcessed
                      ? item.processedImageUrl
                      : item.originalImageUrl;
                  return (
                    <div
                      key={item.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-lg overflow-hidden shrink-0 border border-slate-200 flex items-center justify-center ${
                              item.useProcessed && hasProcessed
                                ? "bg-[linear-gradient(45deg,#e2e8f0_25%,transparent_25%),linear-gradient(-45deg,#e2e8f0_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#e2e8f0_75%),linear-gradient(-45deg,transparent_75%,#e2e8f0_75%)] bg-[length:10px_10px] bg-[position:0_0,0_5px,5px_-5px,-5px_0] bg-white"
                                : "bg-white"
                            }`}
                          >
                            <SmartImage
                              src={activeSrc}
                              alt={item.name}
                              className={`w-full h-full ${
                                item.fit === "contain" ? "object-contain p-0.5" : "object-cover"
                              }`}
                              fallback={
                                <span className="text-[9px] text-slate-400">Sem foto</span>
                              }
                            />
                          </div>
                          <div className="min-w-0">
                            <span className="text-xs font-bold text-[#0B1F3A] block truncate">
                              Item {idx + 1}
                            </span>
                            {item.imageProvider && (
                              <span className="text-[10px] text-slate-500 flex items-center gap-1 truncate">
                                <span className="truncate">
                                  {item.imageProvider}
                                  {item.imageLicense ? ` · ${item.imageLicense}` : ""}
                                </span>
                                {item.imageSourceUrl && (
                                  <a
                                    href={item.imageSourceUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[#0D9488] hover:underline shrink-0"
                                    title="Ver origem e licença da foto"
                                  >
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </a>
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveItem(idx, -1)}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-white hover:text-[#0B1F3A] disabled:opacity-30 cursor-pointer"
                            aria-label="Mover produto para cima"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === selectedItems.length - 1}
                            onClick={() => moveItem(idx, 1)}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-white hover:text-[#0B1F3A] disabled:opacity-30 cursor-pointer"
                            aria-label="Mover produto para baixo"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                            aria-label="Remover produto do banner"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <input
                        type="text"
                        maxLength={LIMITS.PRODUCT_NAME_MAX}
                        value={item.name}
                        onChange={(e) => updateItemField(item.id, "name", e.target.value)}
                        placeholder="Nome exibido"
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                      />

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                            Normal (R$)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={item.priceInput}
                            onChange={(e) =>
                              updateItemField(item.id, "priceInput", e.target.value)
                            }
                            className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                            Promo (opcional)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={item.promoPriceInput}
                            onChange={(e) =>
                              updateItemField(item.id, "promoPriceInput", e.target.value)
                            }
                            placeholder="0.00"
                            className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                          />
                        </div>
                      </div>

                      {/* Image cutout & aspect-ratio-safe framing controls */}
                      {hasOriginal && (
                        <div className="pt-2.5 border-t border-slate-200 space-y-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            {hasProcessed && (
                              <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
                                <button
                                  type="button"
                                  onClick={() => toggleItemVersion(item.id, true)}
                                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                                    item.useProcessed
                                      ? "bg-[#0D9488] text-white"
                                      : "text-slate-600 hover:text-[#0B1F3A]"
                                  }`}
                                >
                                  PNG sem fundo
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleItemVersion(item.id, false)}
                                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                                    !item.useProcessed
                                      ? "bg-[#0B1F3A] text-white"
                                      : "text-slate-600 hover:text-[#0B1F3A]"
                                  }`}
                                >
                                  Original
                                </button>
                              </div>
                            )}

                            <button
                              type="button"
                              onClick={() => setPrepTargetId(item.id)}
                              className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#0D9488]/40 bg-white hover:bg-[#F0FDFA] text-[11px] font-semibold text-[#0D9488] cursor-pointer"
                            >
                              <Scissors className="w-3.5 h-3.5" />
                              {hasProcessed ? "Refazer recorte" : "Preparar imagem"}
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                              <Maximize2 className="w-3 h-3" />
                              <span>Enquadramento</span>
                            </div>
                            <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
                              <button
                                type="button"
                                onClick={() => updateItemField(item.id, "fit", "contain")}
                                className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                                  item.fit === "contain"
                                    ? "bg-[#0B1F3A] text-white"
                                    : "text-slate-600 hover:text-[#0B1F3A]"
                                }`}
                              >
                                {item.useProcessed && hasProcessed ? "Inteira" : "Fundo branco"}
                              </button>
                              <button
                                type="button"
                                onClick={() => updateItemField(item.id, "fit", "cover")}
                                className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                                  item.fit === "cover"
                                    ? "bg-[#0B1F3A] text-white"
                                    : "text-slate-600 hover:text-[#0B1F3A]"
                                }`}
                              >
                                Preencher
                              </button>
                            </div>
                          </div>

                          <div className="space-y-2">
                            <label className="block">
                              <span className="flex items-center justify-between text-[11px] font-medium text-slate-600 mb-0.5">
                                <span>Tamanho (proporção travada)</span>
                                <span className="font-mono tabular-nums text-[#0B1F3A]">
                                  {Math.round(item.scale * 100)}%
                                </span>
                              </span>
                              <input
                                type="range"
                                min={0.6}
                                max={1.8}
                                step={0.05}
                                value={item.scale}
                                onChange={(e) =>
                                  updateItemField(item.id, "scale", Number(e.target.value))
                                }
                                className="w-full accent-[#0D9488]"
                              />
                            </label>

                            <div className="grid grid-cols-2 gap-2.5">
                              <label className="block">
                                <span className="flex items-center justify-between text-[11px] font-medium text-slate-600 mb-0.5">
                                  <span>Posição X</span>
                                  <span className="font-mono tabular-nums text-[#0B1F3A]">
                                    {item.offsetX > 0 ? `+${Math.round(item.offsetX * 100)}` : Math.round(item.offsetX * 100)}%
                                  </span>
                                </span>
                                <input
                                  type="range"
                                  min={-0.45}
                                  max={0.45}
                                  step={0.01}
                                  value={item.offsetX}
                                  onChange={(e) =>
                                    updateItemField(item.id, "offsetX", Number(e.target.value))
                                  }
                                  className="w-full accent-[#0D9488]"
                                />
                              </label>

                              <label className="block">
                                <span className="flex items-center justify-between text-[11px] font-medium text-slate-600 mb-0.5">
                                  <span>Posição Y</span>
                                  <span className="font-mono tabular-nums text-[#0B1F3A]">
                                    {item.offsetY > 0 ? `+${Math.round(item.offsetY * 100)}` : Math.round(item.offsetY * 100)}%
                                  </span>
                                </span>
                                <input
                                  type="range"
                                  min={-0.45}
                                  max={0.45}
                                  step={0.01}
                                  value={item.offsetY}
                                  onChange={(e) =>
                                    updateItemField(item.id, "offsetY", Number(e.target.value))
                                  }
                                  className="w-full accent-[#0D9488]"
                                />
                              </label>
                            </div>

                            {(item.scale !== 1 || item.offsetX !== 0 || item.offsetY !== 0) && (
                              <button
                                type="button"
                                onClick={() => resetItemFraming(item.id)}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-[#0B1F3A] cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                Centralizar e restaurar tamanho
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Saved Banners History */}
      {banners.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-[#0B1F3A] tabular-nums">
              {typeof totalBannerCount === "number" && totalBannerCount > banners.length
                ? `Artes salvas neste estabelecimento (${banners.length} de ${totalBannerCount})`
                : `Artes salvas neste estabelecimento (${banners.length})`}
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {banners.map((b) => (
              <div
                key={b.id}
                className="p-4 rounded-xl border border-slate-200 flex items-start justify-between gap-3"
              >
                <button
                  type="button"
                  onClick={() => loadSavedBanner(b)}
                  className="text-left min-w-0 flex-1 cursor-pointer"
                >
                  <div className="text-xs text-[#0D9488] font-semibold">
                    {FORMAT_DIMENSIONS[b.format]?.label || b.format.toUpperCase()}
                    {b.productCount && b.productCount > 1 && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>{b.productCount} produtos</span>
                      </>
                    )}
                  </div>
                  <div className="text-sm font-bold text-[#0B1F3A] truncate mt-0.5">
                    {b.title}
                  </div>
                  <div className="text-xs text-slate-500 tabular-nums mt-1 truncate">
                    {formatBrl(b.displayPrice)}
                    <span aria-hidden="true"> · </span>
                    {b.productName}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteBanner(b.id)}
                  className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                  aria-label="Excluir banner"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          {hasMoreBanners && onLoadMoreBanners && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                disabled={loadingMoreBanners}
                onClick={() => onLoadMoreBanners()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 hover:border-[#0B1F3A] text-xs font-semibold text-[#0B1F3A] transition-colors cursor-pointer disabled:opacity-60"
              >
                {loadingMoreBanners && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {loadingMoreBanners ? "Carregando mais banners..." : "Carregar mais banners"}
                </span>
              </button>
            </div>
          )}
        </section>
      )}

      {prepTargetItem && prepTargetItem.originalImageUrl && (
        <ImagePrepModal
          open={Boolean(prepTargetItem)}
          storeId={activeStore.id}
          isDemoMode={isDemoMode}
          originalImageUrl={prepTargetItem.originalImageUrl}
          productName={prepTargetItem.name}
          attribution={
            prepTargetItem.imageProvider
              ? {
                  provider: prepTargetItem.imageProvider,
                  author:
                    prepTargetItem.imageAttributionLabel || prepTargetItem.imageProvider,
                  license: prepTargetItem.imageLicense || "Licença da origem",
                  sourceUrl: prepTargetItem.imageSourceUrl || "",
                  productLabel: prepTargetItem.name,
                }
              : null
          }
          onClose={() => setPrepTargetId(null)}
          onApprove={handleApprovePrep}
          onKeepOriginal={handleKeepOriginalFromPrep}
        />
      )}
    </div>
  );
};
