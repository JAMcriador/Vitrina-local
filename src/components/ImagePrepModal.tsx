import React, { useCallback, useEffect, useState } from "react";
import {
  Check,
  Cpu,
  ExternalLink,
  Info,
  Loader2,
  RefreshCw,
  Scissors,
  Sparkles,
  X,
} from "lucide-react";
import {
  BackgroundRemovalEngine,
  BackgroundRemovalOptions,
  BackgroundRemovalProgress,
  BackgroundRemovalResult,
  DEFAULT_BG_REMOVAL_OPTIONS,
  isOpenSourceAiLoaded,
  OPEN_SOURCE_BG_MODEL,
  removeBackgroundCloud,
  removeBackgroundLocal,
  removeBackgroundOpenSourceAI,
} from "../lib/backgroundRemover";
import { saveDataUrlToStoreMedia } from "../lib/storage";
import { SmartImage } from "./SmartImage";
import { SelectedImageAttribution } from "./ImageSearchModal";

interface ImagePrepModalProps {
  open: boolean;
  storeId: string;
  isDemoMode: boolean;
  originalImageUrl: string;
  attribution?: SelectedImageAttribution | null;
  productName?: string;
  onClose: () => void;
  onApprove: (processedImageUrl: string) => void;
  onKeepOriginal: () => void;
}

type PreviewBackdrop = "checker" | "navy" | "teal";

export const ImagePrepModal: React.FC<ImagePrepModalProps> = ({
  open,
  storeId,
  isDemoMode,
  originalImageUrl,
  attribution,
  productName,
  onClose,
  onApprove,
  onKeepOriginal,
}) => {
  const [selectedEngine, setSelectedEngine] = useState<BackgroundRemovalEngine>("local");
  const [options, setOptions] = useState<BackgroundRemovalOptions>(DEFAULT_BG_REMOVAL_OPTIONS);
  const [backdrop, setBackdrop] = useState<PreviewBackdrop>("checker");
  const [result, setResult] = useState<BackgroundRemovalResult | null>(null);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<BackgroundRemovalProgress | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removeBgConfigured, setRemoveBgConfigured] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    fetch("/api/images/bg-config")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d) setRemoveBgConfigured(Boolean(d.removeBgConfigured));
      })
      .catch(() => {
        if (active) setRemoveBgConfigured(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  const runLocalCutout = useCallback(
    async (opts: BackgroundRemovalOptions) => {
      if (!originalImageUrl) return;
      setSelectedEngine("local");
      setError(null);
      setProgress(null);
      setProcessing(true);
      try {
        const out = await removeBackgroundLocal(originalImageUrl, opts);
        setResult(out);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Não foi possível remover o fundo desta imagem."
        );
      } finally {
        setProcessing(false);
      }
    },
    [originalImageUrl]
  );

  const runOpenSourceAiCutout = useCallback(
    async (autoTrim: boolean) => {
      if (!originalImageUrl) return;
      setSelectedEngine("ormbg-local");
      setError(null);
      setProgress({
        stage: isOpenSourceAiLoaded() ? "segmenting" : "loading-runtime",
        percent: isOpenSourceAiLoaded() ? null : 5,
        label: isOpenSourceAiLoaded()
          ? "Segmentando embalagem localmente no dispositivo..."
          : "Carregando motor de IA local (Apache-2.0)...",
      });
      setProcessing(true);
      try {
        const out = await removeBackgroundOpenSourceAI(
          originalImageUrl,
          { autoTrim },
          (p) => setProgress(p)
        );
        setResult(out);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Não foi possível executar o modelo aberto ORMBG no navegador."
        );
      } finally {
        setProcessing(false);
        setProgress(null);
      }
    },
    [originalImageUrl]
  );

  const runCloudCutout = async () => {
    if (!originalImageUrl) return;
    setSelectedEngine("remove.bg");
    setError(null);
    setProgress(null);
    setProcessing(true);
    try {
      const out = await removeBackgroundCloud(originalImageUrl);
      setResult(out);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Falha ao processar a imagem no serviço externo remove.bg."
      );
    } finally {
      setProcessing(false);
    }
  };

  const handleRedo = () => {
    if (selectedEngine === "ormbg-local") {
      runOpenSourceAiCutout(options.autoTrim);
    } else if (selectedEngine === "remove.bg" && removeBgConfigured) {
      runCloudCutout();
    } else {
      runLocalCutout(options);
    }
  };

  useEffect(() => {
    if (!open || !originalImageUrl) return;
    setOptions(DEFAULT_BG_REMOVAL_OPTIONS);
    setResult(null);
    setBackdrop("checker");
    setError(null);
    setProgress(null);
    setSelectedEngine("local");
    runLocalCutout(DEFAULT_BG_REMOVAL_OPTIONS);
  }, [open, originalImageUrl, runLocalCutout]);

  if (!open) return null;

  const handleApprove = async () => {
    if (!result?.dataUrl) return;
    setError(null);
    setSaving(true);
    try {
      let finalUrl = result.dataUrl;
      if (!isDemoMode) {
        finalUrl = await saveDataUrlToStoreMedia(storeId, "products", result.dataUrl, "image/png");
      }
      onApprove(finalUrl);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível salvar a versão PNG sem fundo."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleKeepOriginal = () => {
    onKeepOriginal();
    onClose();
  };

  const previewBgClass =
    backdrop === "navy"
      ? "bg-[#0B1F3A]"
      : backdrop === "teal"
        ? "bg-[#0D9488]"
        : "bg-[linear-gradient(45deg,#e2e8f0_25%,transparent_25%),linear-gradient(-45deg,#e2e8f0_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#e2e8f0_75%),linear-gradient(-45deg,transparent_75%,#e2e8f0_75%)] bg-[length:20px_20px] bg-[position:0_0,0_10px,10px_-10px,-10px_0] bg-white";

  const engineDisplayName =
    result?.engine === "ormbg-local"
      ? `IA aberta · ${OPEN_SOURCE_BG_MODEL.label} (${OPEN_SOURCE_BG_MODEL.license})`
      : result?.engine === "remove.bg"
        ? "remove.bg (nuvem opcional)"
        : "Recorte rápido (pixels originais)";

  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 w-full max-w-4xl max-h-[94vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-[#0B1F3A] truncate">
              Preparar imagem para banner
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {productName ? `${productName} · ` : ""}Remoção local sem API paga, preservando embalagem, rótulo e proporção.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-[#0B1F3A] cursor-pointer"
            aria-label="Fechar preparação de imagem"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-5">
          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          {/* Engine Selector (Zero Paid Key Required) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#0B1F3A]">
                Motor de remoção de fundo
              </span>
              <span className="text-[11px] text-slate-500">
                Processamento no navegador · Custo zero de servidor
              </span>
            </div>
            <div
              className={`grid grid-cols-1 gap-2.5 ${
                removeBgConfigured ? "sm:grid-cols-3" : "sm:grid-cols-2"
              }`}
            >
              <button
                type="button"
                disabled={processing || saving}
                onClick={() => runLocalCutout(options)}
                className={`min-h-[64px] p-3 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-60 ${
                  selectedEngine === "local"
                    ? "border-[#0B1F3A] bg-[#0B1F3A] text-white"
                    : "border-slate-200 bg-white hover:border-slate-300 text-[#0B1F3A]"
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-bold">
                  <Scissors className="w-4 h-4 shrink-0" />
                  <span>Recorte rápido (0 MB)</span>
                </div>
                <p
                  className={`text-[11px] mt-1 leading-snug ${
                    selectedEngine === "local" ? "text-slate-300" : "text-slate-500"
                  }`}
                >
                  Instantâneo para fundos brancos ou uniformes. Não baixa arquivos.
                </p>
              </button>

              <button
                type="button"
                disabled={processing || saving}
                onClick={() => runOpenSourceAiCutout(options.autoTrim)}
                className={`min-h-[64px] p-3 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-60 ${
                  selectedEngine === "ormbg-local"
                    ? "border-[#0D9488] bg-[#F0FDFA] text-[#0B1F3A] ring-1 ring-[#0D9488]"
                    : "border-slate-200 bg-white hover:border-[#0D9488]/60 text-[#0B1F3A]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-xs font-bold">
                    <Cpu className="w-4 h-4 text-[#0D9488] shrink-0" />
                    <span>IA Aberta · ORMBG</span>
                  </span>
                  <span className="text-[10px] font-mono text-[#0D9488] shrink-0">
                    Apache-2.0
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1 leading-snug">
                  Ideal para fundos complexos. {isOpenSourceAiLoaded()
                    ? "Modelo já carregado na memória."
                    : `Baixa ~${OPEN_SOURCE_BG_MODEL.approxDownloadMb} MB uma vez (fica em cache).`}
                </p>
              </button>

              {removeBgConfigured && (
                <button
                  type="button"
                  disabled={processing || saving}
                  onClick={runCloudCutout}
                  className={`min-h-[64px] p-3 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-60 ${
                    selectedEngine === "remove.bg"
                      ? "border-[#EA580C] bg-orange-50 text-[#0B1F3A] ring-1 ring-[#EA580C]"
                      : "border-slate-200 bg-white hover:border-orange-300 text-[#0B1F3A]"
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-bold">
                    <Sparkles className="w-4 h-4 text-[#EA580C] shrink-0" />
                    <span>remove.bg (opcional)</span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1 leading-snug">
                    Serviço externo configurado no servidor.
                  </p>
                </button>
              )}
            </div>
          </div>

          {/* Before / After Comparison */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">Antes (Foto original)</span>
                <span className="text-[11px] text-slate-400">Preservada separadamente</span>
              </div>
              <div className="aspect-square rounded-2xl border border-slate-200 bg-slate-100 overflow-hidden flex items-center justify-center p-3">
                <SmartImage
                  src={originalImageUrl}
                  alt="Foto original do produto"
                  className="max-w-full max-h-full object-contain"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0B1F3A]">
                  Depois (PNG transparente)
                </span>
                <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
                  {(
                    [
                      { id: "checker", label: "Grade" },
                      { id: "navy", label: "Escuro" },
                      { id: "teal", label: "Cor" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setBackdrop(opt.id)}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                        backdrop === opt.id
                          ? "bg-white text-[#0B1F3A] shadow-xs"
                          : "text-slate-500 hover:text-[#0B1F3A]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div
                className={`aspect-square rounded-2xl border border-slate-200 overflow-hidden flex items-center justify-center p-4 relative ${previewBgClass}`}
              >
                {processing ? (
                  <div className="bg-white/95 rounded-xl px-4 py-3.5 w-[88%] max-w-[280px] space-y-2 shadow-sm border border-slate-200">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#0B1F3A]">
                      <Loader2 className="w-4 h-4 animate-spin text-[#0D9488] shrink-0" />
                      <span className="leading-snug">
                        {progress?.label || "Removendo fundo..."}
                      </span>
                    </div>
                    {progress?.percent !== null && progress?.percent !== undefined && (
                      <div className="space-y-1">
                        <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className="h-full bg-[#0D9488] transition-all duration-150"
                            style={{ width: `${progress.percent}%` }}
                          />
                        </div>
                        <div className="flex justify-between text-[10px] text-slate-500 font-mono tabular-nums">
                          <span>{progress.detail || "Em andamento"}</span>
                          <span>{progress.percent}%</span>
                        </div>
                      </div>
                    )}
                    {progress && progress.percent === null && progress.detail && (
                      <p className="text-[11px] text-slate-500">{progress.detail}</p>
                    )}
                  </div>
                ) : result?.dataUrl ? (
                  <img
                    src={result.dataUrl}
                    alt="Prévia com fundo transparente"
                    className="max-w-full max-h-full object-contain drop-shadow-[0_12px_20px_rgba(11,31,58,0.22)]"
                  />
                ) : (
                  <span className="text-xs text-slate-500 bg-white/80 px-3 py-1.5 rounded-lg">
                    Aguardando processamento
                  </span>
                )}
              </div>

              {result && !processing && (
                <div className="text-[11px] text-slate-500 tabular-nums flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong className="text-slate-700">{engineDisplayName}</strong>
                    {result.removedPercent > 0 && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>{result.removedPercent}% removido</span>
                      </>
                    )}
                    {typeof result.elapsedMs === "number" && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>
                          {result.elapsedMs >= 1000
                            ? `${(result.elapsedMs / 1000).toFixed(1)} s`
                            : `${result.elapsedMs} ms`}
                        </span>
                      </>
                    )}
                  </span>
                  <span className="font-mono">
                    {result.width}×{result.height} px
                  </span>
                </div>
              )}
            </div>
          </div>

          {result && !result.hasTransparency && !processing && result.engine === "local" && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              <div className="flex items-start gap-2.5">
                <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p>
                  O fundo desta foto não é uniforme. Experimente o motor gratuito{" "}
                  <strong>IA Aberta · ORMBG (Apache-2.0)</strong> para recortar cenários complexos no próprio navegador.
                </p>
              </div>
              <button
                type="button"
                onClick={() => runOpenSourceAiCutout(options.autoTrim)}
                className="min-h-[38px] shrink-0 px-3.5 py-2 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white font-semibold cursor-pointer"
              >
                Usar IA Aberta
              </button>
            </div>
          )}

          {/* Adjustable Controls */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
                <Scissors className="w-4 h-4 text-[#0D9488]" />
                <span>
                  {selectedEngine === "local"
                    ? "Ajustes do recorte rápido"
                    : "Opções de saída em PNG"}
                </span>
              </h3>

              <button
                type="button"
                disabled={processing || saving}
                onClick={handleRedo}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:border-[#0B1F3A] text-xs font-semibold text-[#0B1F3A] cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${processing ? "animate-spin" : ""}`} />
                <span>Refazer</span>
              </button>
            </div>

            {selectedEngine === "local" && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <label className="block space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-slate-700">Sensibilidade do fundo</span>
                    <span className="font-mono tabular-nums text-slate-500">{options.tolerance}</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={82}
                    step={2}
                    value={options.tolerance}
                    onChange={(e) =>
                      setOptions((prev) => ({ ...prev, tolerance: Number(e.target.value) }))
                    }
                    className="w-full accent-[#0D9488]"
                  />
                </label>

                <label className="block space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-slate-700">Suavizar bordas</span>
                    <span className="font-mono tabular-nums text-slate-500">{options.featherRadius} px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={3}
                    step={1}
                    value={options.featherRadius}
                    onChange={(e) =>
                      setOptions((prev) => ({ ...prev, featherRadius: Number(e.target.value) }))
                    }
                    className="w-full accent-[#0D9488]"
                  />
                </label>

                <label className="block space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-slate-700">Proteção do rótulo</span>
                    <span className="font-mono tabular-nums text-slate-500">{options.edgeProtection}</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={75}
                    step={5}
                    value={options.edgeProtection}
                    onChange={(e) =>
                      setOptions((prev) => ({ ...prev, edgeProtection: Number(e.target.value) }))
                    }
                    className="w-full accent-[#0D9488]"
                  />
                </label>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={options.autoTrim}
                  onChange={(e) =>
                    setOptions((prev) => ({ ...prev, autoTrim: e.target.checked }))
                  }
                  className="w-4 h-4 accent-[#0D9488]"
                />
                <span>Recortar margens vazias preservando a proporção</span>
              </label>

              <span className="text-[11px] text-slate-500">
                Sem chave obrigatória · Apenas máscara de transparência (não altera o rótulo).
              </span>
            </div>
          </div>

          {/* Preserved Attribution */}
          {attribution && (
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1 px-1">
              <span>
                Origem preservada:{" "}
                <a
                  href={attribution.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#0D9488] hover:underline"
                >
                  <span>{attribution.provider}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </span>
              {attribution.productLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{attribution.productLabel}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{attribution.license}</span>
            </div>
          )}
        </div>

        {/* Action Footer */}
        <div className="px-5 py-4 border-t border-slate-200 bg-white flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={handleKeepOriginal}
            className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:border-[#0B1F3A] text-sm font-semibold text-slate-700 cursor-pointer disabled:opacity-60"
          >
            Manter foto original
          </button>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <button
              type="button"
              disabled={processing || saving}
              onClick={handleRedo}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:border-[#0B1F3A] text-sm font-semibold text-[#0B1F3A] cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${processing ? "animate-spin" : ""}`} />
              <span>Refazer recorte</span>
            </button>

            <button
              type="button"
              disabled={processing || saving || !result?.dataUrl}
              onClick={handleApprove}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              <span>{saving ? "Salvando PNG..." : "Aprovar PNG sem fundo"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
