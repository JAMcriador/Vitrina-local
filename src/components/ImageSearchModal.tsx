import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Barcode,
  Check,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Package,
  Scissors,
  Search,
  Upload,
  X,
} from "lucide-react";
import { compressImageToDataUrl, saveDataUrlToStoreMedia } from "../lib/storage";
import {
  analyzeImageBackground,
  ImageBgCategory,
  ImageQualityAnalysis,
  sortResultsByQuality,
} from "../lib/imageQuality";

export type QuantityMatchStatus = "exact" | "different" | "unknown" | "not_specified";

export interface OpenFoodFactsProductResult {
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
  imageWidth?: number | null;
  imageHeight?: number | null;
  isHighRes?: boolean;
  imageFormat?: "JPG" | "JPEG" | "PNG" | "WEBP" | "OUTRO";
  hasImage: boolean;
  isBrazil: boolean;
  provider: string;
  license: string;
  sourceUrl: string;
  quality?: ImageQualityAnalysis | null;
}

export interface SelectedImageAttribution {
  provider: string;
  author: string;
  license: string;
  sourceUrl: string;
  productLabel?: string;
}

interface ImageSearchModalProps {
  open: boolean;
  storeId: string;
  isDemoMode: boolean;
  initialName?: string;
  onClose: () => void;
  onSelect: (payload: {
    imageUrl: string;
    attribution: SelectedImageAttribution;
    suggestedName?: string;
    openPrepAfterSelect?: boolean;
    bgCategory?: ImageBgCategory;
  }) => void;
}

async function dataUrlToFile(dataUrl: string, mimeType: string): Promise<File> {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  const ext = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
  return new File([blob], `embalagem-off.${ext}`, {
    type: mimeType || blob.type || "image/jpeg",
  });
}

export const ImageSearchModal: React.FC<ImageSearchModalProps> = ({
  open,
  storeId,
  isDemoMode,
  initialName = "",
  onClose,
  onSelect,
}) => {
  const [name, setName] = useState(initialName);
  const [brand, setBrand] = useState("");
  const [size, setSize] = useState("");
  const [barcode, setBarcode] = useState("");
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(false);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchMode, setSearchMode] = useState<"text" | "barcode">("text");
  const [targetQuantity, setTargetQuantity] = useState<string | null>(null);
  const [results, setResults] = useState<OpenFoodFactsProductResult[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [qualityFilter, setQualityFilter] = useState<
    "all" | "png-transparent" | "white-bg" | "uniform-bg" | "high-res"
  >("all");

  useEffect(() => {
    if (open) {
      setName(initialName);
      setBrand("");
      setSize("");
      setBarcode("");
      setPage(1);
      setError(null);
      setHasSearched(false);
      setSearchMode("text");
      setTargetQuantity(null);
      setResults([]);
      setAnalyzing(false);
      setQualityFilter("all");
    }
  }, [open, initialName]);

  if (!open) return null;

  const runSearch = async (targetPage: number, append = false) => {
    const trimmedName = name.trim();
    const trimmedBrand = brand.trim();
    const trimmedSize = size.trim();
    const cleanedBarcode = barcode.replace(/\D/g, "");

    if (!cleanedBarcode && [trimmedName, trimmedBrand, trimmedSize].filter(Boolean).join(" ").length < 2) {
      setError("Informe o nome do produto, a marca ou um código de barras para pesquisar.");
      return;
    }
    if (cleanedBarcode && (cleanedBarcode.length < 8 || cleanedBarcode.length > 14)) {
      setError("O código de barras deve ter entre 8 e 14 dígitos numéricos.");
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const resp = await fetch("/api/images/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          brand: trimmedBrand,
          size: trimmedSize,
          barcode: cleanedBarcode,
          page: targetPage,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || "Não foi possível consultar o Open Food Facts agora.");
      }

      const incoming = Array.isArray(data.results)
        ? (data.results as OpenFoodFactsProductResult[])
        : [];
      const nextTargetQty = typeof data.targetQuantity === "string" ? data.targetQuantity : null;
      if (!append) setQualityFilter("all");

      let combinedList: OpenFoodFactsProductResult[] = [];
      setResults((prev) => {
        if (!append) {
          combinedList = incoming;
          return incoming;
        }
        const existingCodes = new Set(prev.map((i) => i.code));
        combinedList = [...prev, ...incoming.filter((i) => !existingCodes.has(i.code))];
        return combinedList;
      });
      setSearchMode(data.searchMode === "barcode" ? "barcode" : "text");
      setTargetQuantity(nextTargetQty);
      setPage(targetPage);
      setHasSearched(true);

      // Real pixel inspection of thumbnails to prioritize PNG transparent > white high-res > uniform > photo
      const toAnalyze = incoming.filter((item) => item.hasImage && item.thumbnailUrl);
      if (toAnalyze.length > 0) {
        setAnalyzing(true);
        Promise.all(
          toAnalyze.map(async (item) => {
            const analysis = await analyzeImageBackground(item.thumbnailUrl, {
              width: item.imageWidth,
              height: item.imageHeight,
              format: item.imageFormat,
            });
            return { id: item.id, analysis };
          })
        )
          .then((entries) => {
            const byId = new Map(entries.map((e) => [e.id, e.analysis]));
            setResults((curr) =>
              sortResultsByQuality(
                curr.map((item) =>
                  byId.has(item.id) ? { ...item, quality: byId.get(item.id) ?? null } : item
                ),
                Boolean(nextTargetQty)
              )
            );
          })
          .finally(() => setAnalyzing(false));
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Erro ao buscar embalagens no Open Food Facts."
      );
      if (!append) setResults([]);
      setHasSearched(true);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch(1, false);
  };

  const handlePickImage = async (
    item: OpenFoodFactsProductResult,
    openPrepAfterSelect = false
  ) => {
    if (!item.hasImage || !item.imageUrl) return;
    setError(null);
    setImportingId(`${item.id}:${openPrepAfterSelect ? "prep" : "orig"}`);
    try {
      // Try full-resolution packaging photo first; fall back to thumbnailUrl if .full. is unavailable
      let importResp = await fetch("/api/images/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: item.imageUrl }),
      });
      if (!importResp.ok && item.thumbnailUrl && item.thumbnailUrl !== item.imageUrl) {
        importResp = await fetch("/api/images/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: item.thumbnailUrl }),
        });
      }
      const importData = await importResp.json();
      if (!importResp.ok || !importData.dataUrl) {
        throw new Error(
          importData.error || "Não foi possível importar esta foto. Escolha outra opção ou envie sua própria foto."
        );
      }

      const rawFile = await dataUrlToFile(
        String(importData.dataUrl),
        String(importData.contentType || "image/jpeg")
      );
      const { dataUrl, contentType } = await compressImageToDataUrl(rawFile, "products");

      let finalUrl = dataUrl;
      if (!isDemoMode) {
        finalUrl = await saveDataUrlToStoreMedia(storeId, "products", dataUrl, contentType);
      }

      const productLabel = [item.brand !== "Marca não informada" ? item.brand : "", item.quantity !== "Não informada" ? item.quantity : ""]
        .filter(Boolean)
        .join(" · ");

      onSelect({
        imageUrl: finalUrl,
        attribution: {
          provider: "Open Food Facts",
          author: item.brand || "Contribuidores Open Food Facts",
          license: "ODbL (dados) · CC BY-SA 3.0 (foto)",
          sourceUrl: item.sourceUrl,
          productLabel,
        },
        suggestedName: item.name,
        openPrepAfterSelect,
        bgCategory: item.quality?.bgCategory,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Falha ao baixar e salvar a imagem escolhida. Escolha outra opção ou envie uma foto própria."
      );
    } finally {
      setImportingId(null);
    }
  };

  const exactMatchesCount = results.filter((r) => r.quantityMatch === "exact").length;
  const hasDifferentWeights = results.some((r) => r.quantityMatch === "different");
  const transparentCount = results.filter((r) => r.quality?.bgCategory === "png-transparent").length;
  const whiteBgCount = results.filter((r) => r.quality?.bgCategory === "white-bg").length;
  const uniformBgCount = results.filter((r) => r.quality?.bgCategory === "uniform-bg").length;
  const highResCount = results.filter((r) => Boolean(r.isHighRes)).length;

  const visibleResults = results.filter((item) => {
    if (qualityFilter === "all") return true;
    if (qualityFilter === "high-res") return Boolean(item.isHighRes);
    return item.quality?.bgCategory === qualityFilter;
  });

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-4 bg-black/55 backdrop-blur-xs">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Sticky Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-[#0B1F3A] truncate">
              Buscar embalagem do produto
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Open Food Facts (ODbL · CC BY-SA 3.0) · Prioriza PNG transparente, fundo branco e alta resolução (JPG, JPEG, PNG e WebP).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-[#0B1F3A] cursor-pointer"
            aria-label="Fechar busca de imagens"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search Form */}
        <form
          onSubmit={handleSubmit}
          className="px-5 py-4 border-b border-slate-100 bg-slate-50/70 space-y-3 shrink-0"
        >
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nome do produto
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Nutella 3kg, Coca-Cola 2L, Leite condensado"
                maxLength={80}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
              />
            </div>

            <div className="sm:col-span-4">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Marca (opcional)
              </label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Ex: Nestlé, Piracanjuba, Ferrero"
                maxLength={50}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Gramatura / Volume
              </label>
              <input
                type="text"
                value={size}
                onChange={(e) => setSize(e.target.value)}
                placeholder="Ex: 3kg, 2L, 395g"
                maxLength={30}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Código de barras EAN/GTIN (prioritário se preenchido)
              </label>
              <div className="relative">
                <Barcode className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  inputMode="numeric"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value.replace(/[^\d\s-]/g, "").slice(0, 20))}
                  placeholder="Ex: 7894900011517"
                  className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || importingId !== null}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#122E53] text-white text-sm font-semibold cursor-pointer disabled:opacity-60 shrink-0"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              <span>{loading ? "Consultando..." : "Buscar no Open Food Facts"}</span>
            </button>
          </div>
        </form>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          {targetQuantity && hasSearched && results.length > 0 && hasDifferentWeights && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <p>
                {exactMatchesCount > 0 ? (
                  <>
                    Exibimos primeiro as embalagens de <strong>{targetQuantity}</strong>. Outras opções abaixo têm <strong>gramatura diferente</strong> e estão identificadas para evitar confusão.
                  </>
                ) : (
                  <>
                    Não encontramos embalagem exata de <strong>{targetQuantity}</strong>. Os itens abaixo possuem <strong>gramaturas diferentes</strong> — confira o peso/volume antes de usar ou envie sua própria foto.
                  </>
                )}
              </p>
            </div>
          )}

          {!hasSearched && !loading && (
            <div className="py-10 text-center space-y-2.5">
              <ImageIcon className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="font-display text-base font-bold text-[#0B1F3A]">
                Busque fotos reais de embalagens
              </p>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Pesquise por nome, marca e peso/volume (ex: <strong>Nutella 3 kg</strong>,{" "}
                <strong>Coca-Cola 2 litros</strong>, <strong>leite condensado 395 g</strong>,{" "}
                <strong>creme de leite 200 g</strong>, <strong>chocolate Nestlé</strong>) ou pelo código de barras.
              </p>
              <p className="text-xs text-slate-400 max-w-lg mx-auto">
                Ordem automática: PNG transparente → fundo branco (alta resolução) → fundo uniforme → outras fotos. Confira embalagem inteira, rótulo legível e ausência de marcas-d&apos;água ou preços antes de aprovar.
              </p>
            </div>
          )}

          {loading && results.length === 0 && (
            <div className="py-12 text-center space-y-3">
              <Loader2 className="w-8 h-8 text-[#0D9488] animate-spin mx-auto" />
              <p className="text-sm text-slate-600">
                Consultando o catálogo público do Open Food Facts...
              </p>
            </div>
          )}

          {hasSearched && !loading && results.length === 0 && !error && (
            <div className="py-10 text-center space-y-3">
              <Package className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="font-display text-base font-bold text-[#0B1F3A]">
                {searchMode === "barcode"
                  ? "Código de barras não encontrado no Open Food Facts"
                  : "Nenhum produto encontrado para esta busca"}
              </p>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                {searchMode === "barcode"
                  ? "Este código ainda não está cadastrado na base pública. Você pode pesquisar pelo nome/marca ou continuar o cadastro enviando uma foto própria."
                  : "Tente um termo mais simples (ex: apenas o nome e a marca) ou continue o cadastro manual enviando uma foto do seu celular."}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:border-[#0B1F3A] text-sm font-semibold text-[#0B1F3A] cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>Continuar manualmente / Enviar foto</span>
              </button>
            </div>
          )}

          {results.length > 0 && (
            <>
              <div className="space-y-3">
                <div className="text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {results.length} {results.length === 1 ? "embalagem encontrada" : "embalagens encontradas"} no Open Food Facts
                    {targetQuantity && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>Filtro: <strong className="text-slate-700">{targetQuantity}</strong></span>
                      </>
                    )}
                    {analyzing && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="inline-flex items-center gap-1 text-[#0D9488] font-medium">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          Analisando fundo e qualidade...
                        </span>
                      </>
                    )}
                  </span>
                  <span>ODbL (dados) · CC BY-SA 3.0 (fotos)</span>
                </div>

                {/* Quality Priority Filter */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: "all", label: `Todas (${results.length})` },
                      { id: "png-transparent", label: `PNG transparente (${transparentCount})` },
                      { id: "white-bg", label: `Fundo branco (${whiteBgCount})` },
                      { id: "uniform-bg", label: `Fundo uniforme (${uniformBgCount})` },
                      { id: "high-res", label: `≥ 600 px (${highResCount})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setQualityFilter(f.id)}
                      className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                        qualityFilter === f.id
                          ? "border-[#0B1F3A] bg-[#0B1F3A] text-white"
                          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {visibleResults.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                  Nenhuma imagem encontrada neste filtro. Selecione <strong>Todas</strong> para ver as opções disponíveis.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                  {visibleResults.map((item) => {
                    const isImportingOrig = importingId === `${item.id}:orig`;
                    const isImportingPrep = importingId === `${item.id}:prep`;
                    const isDifferent = item.quantityMatch === "different";
                    const isExact = item.quantityMatch === "exact";
                    const isWhiteBg = item.quality?.bgCategory === "white-bg";
                    const isPngTransparent = item.quality?.bgCategory === "png-transparent";
                    const isUniformBg = item.quality?.bgCategory === "uniform-bg";
                    const dimLabel =
                      item.imageWidth && item.imageHeight
                        ? `${item.imageWidth}×${item.imageHeight} px`
                        : null;

                    return (
                      <div
                        key={item.id}
                        className={`bg-white border rounded-xl overflow-hidden flex flex-col justify-between ${
                          isExact
                            ? "border-[#0D9488] ring-1 ring-[#0D9488]/20"
                            : isDifferent
                              ? "border-amber-200"
                              : "border-slate-200"
                        }`}
                      >
                        <div>
                          <div
                            className={`aspect-[4/3] overflow-hidden flex items-center justify-center p-2 border-b border-slate-100 ${
                              isPngTransparent
                                ? "bg-[linear-gradient(45deg,#e2e8f0_25%,transparent_25%),linear-gradient(-45deg,#e2e8f0_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#e2e8f0_75%),linear-gradient(-45deg,transparent_75%,#e2e8f0_75%)] bg-[length:16px_16px] bg-[position:0_0,0_8px,8px_-8px,-8px_0] bg-white"
                                : isWhiteBg
                                  ? "bg-white"
                                  : "bg-slate-50"
                            }`}
                          >
                            {item.hasImage ? (
                              <img
                                src={item.thumbnailUrl || item.imageUrl}
                                alt={`${item.name} - ${item.quantity}`}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-contain"
                              />
                            ) : (
                              <div className="text-center text-slate-400">
                                <Package className="w-8 h-8 mx-auto mb-1" />
                                <span className="text-[11px]">Sem foto da embalagem</span>
                              </div>
                            )}
                          </div>

                          <div className="p-3 space-y-1.5">
                            <div className="text-xs font-bold text-[#0B1F3A] line-clamp-2 min-h-[2rem]">
                              {item.name}
                            </div>

                            <div className="text-[11px] text-slate-600 truncate">
                              <span className="font-semibold text-slate-800">{item.brand}</span>
                            </div>

                            <div className="text-[11px] tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span
                                className={`font-bold ${
                                  isExact
                                    ? "text-[#0D9488]"
                                    : isDifferent
                                      ? "text-amber-700"
                                      : "text-[#0B1F3A]"
                                }`}
                              >
                                {item.quantity}
                              </span>
                              {isExact && (
                                <span className="text-[#0D9488] font-medium">· compatível</span>
                              )}
                              {isDifferent && (
                                <span className="text-amber-700 font-medium">· gramatura diferente</span>
                              )}
                            </div>

                            {/* Real quality metadata (zero fake claims) */}
                            {item.hasImage && (
                              <div className="text-[11px] text-slate-600 tabular-nums leading-snug">
                                <span
                                  className={
                                    isPngTransparent || isWhiteBg
                                      ? "font-semibold text-[#0D9488]"
                                      : isUniformBg
                                        ? "font-semibold text-[#0B1F3A]"
                                        : "text-slate-500"
                                  }
                                >
                                  {item.quality
                                    ? item.quality.bgLabel
                                    : analyzing
                                      ? "Analisando fundo..."
                                      : "Foto de produto"}
                                </span>
                                {item.imageFormat && item.imageFormat !== "OUTRO" && (
                                  <>
                                    <span aria-hidden="true"> · </span>
                                    <span className="font-mono">{item.imageFormat}</span>
                                  </>
                                )}
                                {dimLabel && (
                                  <div
                                    className={`text-[10px] font-mono mt-0.5 ${
                                      item.isHighRes ? "text-[#0D9488]" : "text-slate-400"
                                    }`}
                                  >
                                    {dimLabel}
                                    {item.isHighRes ? " · alta resolução" : " · resolução baixa"}
                                  </div>
                                )}
                              </div>
                            )}

                            <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                              EAN: {item.code}
                            </div>

                            <a
                              href={item.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0B1F3A] hover:underline pt-0.5"
                            >
                              <span>Open Food Facts</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        </div>

                        <div className="px-3 pb-3 space-y-2">
                          {isWhiteBg || isPngTransparent ? (
                            <>
                              <button
                                type="button"
                                disabled={!item.hasImage || importingId !== null}
                                onClick={() => handlePickImage(item, false)}
                                className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45"
                              >
                                {isImportingOrig ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" />
                                )}
                                <span className="truncate">
                                  {isImportingOrig
                                    ? "Importando..."
                                    : isPngTransparent
                                      ? "Usar PNG transparente"
                                      : "Usar direto (fundo branco)"}
                                </span>
                              </button>

                              {!isPngTransparent && (
                                <button
                                  type="button"
                                  disabled={importingId !== null}
                                  onClick={() => handlePickImage(item, true)}
                                  className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-[#0B1F3A] text-xs font-semibold text-[#0B1F3A] transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  {isImportingPrep ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Scissors className="w-3.5 h-3.5" />
                                  )}
                                  <span>
                                    {isImportingPrep ? "Abrindo editor..." : "Remover fundo (opcional)"}
                                  </span>
                                </button>
                              )}
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={!item.hasImage || importingId !== null}
                                onClick={() => handlePickImage(item, true)}
                                className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:bg-slate-300 disabled:text-slate-600"
                              >
                                {isImportingPrep ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Scissors className="w-3.5 h-3.5" />
                                )}
                                <span className="truncate">
                                  {!item.hasImage
                                    ? "Sem foto disponível"
                                    : isImportingPrep
                                      ? "Abrindo editor..."
                                      : "Preparar para banner"}
                                </span>
                              </button>

                              {item.hasImage && (
                                <button
                                  type="button"
                                  disabled={importingId !== null}
                                  onClick={() => handlePickImage(item, false)}
                                  className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-[#0B1F3A] text-xs font-semibold text-[#0B1F3A] transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  {isImportingOrig ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Check className="w-3.5 h-3.5" />
                                  )}
                                  <span>{isImportingOrig ? "Importando..." : "Usar original"}</span>
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {searchMode === "text" && page < 5 && results.length >= 12 && (
                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    disabled={loading || importingId !== null}
                    onClick={() => runSearch(page + 1, true)}
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:border-[#0B1F3A] text-sm font-semibold text-[#0B1F3A] cursor-pointer disabled:opacity-60"
                  >
                    {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Carregar mais embalagens</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
