import React, { useState } from "react";
import {
  Check,
  Copy,
  Loader2,
  MessageCircle,
  Palette,
  Sparkles,
} from "lucide-react";
import { formatBrl } from "../lib/validation";
import { MarketingResult, Product, Store } from "../types";
import { BannerDraftPrefill } from "./BannerStudioView";

interface MarketingAssistantViewProps {
  activeStore: Store | null;
  products: Product[];
  onApplyToBannerStudio: (prefill: BannerDraftPrefill) => void;
  onGoToStoreSetup: () => void;
}

const GOALS = [
  "Aumentar pedidos pelo WhatsApp",
  "Divulgar promoção da semana",
  "Atrair moradores do bairro para a loja",
  "Lançar produto novo no catálogo",
];

const CHANNELS = [
  "Instagram e WhatsApp",
  "Stories e Status do WhatsApp",
  "Lista de Transmissão no WhatsApp",
  "Feed do Instagram",
];

const TONES = [
  "Acolhedor e próximo",
  "Direto e promocional",
  "Sofisticado e artesanal",
  "Urgente (oferta por tempo limitado)",
];

export const MarketingAssistantView: React.FC<MarketingAssistantViewProps> = ({
  activeStore,
  products,
  onApplyToBannerStudio,
  onGoToStoreSetup,
}) => {
  const [selectedProductId, setSelectedProductId] = useState<string>("");
  const [goal, setGoal] = useState(GOALS[0]);
  const [channel, setChannel] = useState(CHANNELS[0]);
  const [tone, setTone] = useState(TONES[0]);
  const [extraNotes, setExtraNotes] = useState("");

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MarketingResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStore) return;
    setError(null);
    setGenerating(true);

    const selectedProd = products.find((p) => p.id === selectedProductId);

    try {
      const response = await fetch("/api/marketing/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeName: activeStore.name,
          segment: activeStore.segment,
          productName: selectedProd?.name || "",
          price: selectedProd?.price || 0,
          promoPrice: selectedProd?.promoPrice || 0,
          goal,
          channel,
          tone,
          extraNotes,
        }),
      });

      const rawBody = await response.text();
      let data: Partial<MarketingResult> & { error?: string } = {};
      try {
        data = rawBody ? JSON.parse(rawBody) : {};
      } catch {
        data = {};
      }
      if (!response.ok) {
        throw new Error(
          data.error ||
            "O servidor demorou para responder ou está indisponível. Tente novamente em instantes."
        );
      }
      setResult({
        bannerHeadline: data.bannerHeadline || "",
        bannerSubtitle: data.bannerSubtitle || "",
        bannerCta: data.bannerCta || "",
        instagramCaption: data.instagramCaption || "",
        whatsappMessage: data.whatsappMessage || "",
        hashtags: Array.isArray(data.hashtags) ? data.hashtags : [],
        campaignIdeas: Array.isArray(data.campaignIdeas) ? data.campaignIdeas : [],
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Erro de comunicação com o Assistente de Marketing."
      );
    } finally {
      setGenerating(false);
    }
  };

  if (!activeStore) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-xl mx-auto">
        <Sparkles className="w-10 h-10 text-slate-400 mx-auto mb-3" />
        <h2 className="font-display text-xl font-bold text-[#0B1F3A] mb-2">
          Cadastre uma loja para usar o Assistente
        </h2>
        <p className="text-sm text-slate-600 mb-5">
          O assistente cria legendas, mensagens e ideias de campanhas personalizadas para o seu segmento e catálogo.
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A] tracking-tight">
          Assistente de Marketing
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Gere textos promocionais, legendas para redes sociais e ideias de campanhas locais com Gemini preservando os preços reais da loja.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Input Form */}
        <form
          onSubmit={handleGenerate}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
        >
          <h2 className="font-display text-base font-bold text-[#0B1F3A]">
            Briefing da campanha
          </h2>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Produto ou foco da divulgação
            </label>
            <select
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
            >
              <option value="">Divulgação geral da loja ({activeStore.name})</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({formatBrl(p.promoPrice > 0 ? p.promoPrice : p.price)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Objetivo
            </label>
            <select
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
            >
              {GOALS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Canal principal
              </label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
              >
                {CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Tom de voz
              </label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
              >
                {TONES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Detalhes extras (opcional)
            </label>
            <textarea
              rows={3}
              maxLength={240}
              value={extraNotes}
              onChange={(e) => setExtraNotes(e.target.value)}
              placeholder="Ex: Entrega grátis no bairro acima de R$ 60 ou oferta válida só hoje até 18h."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
            />
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={generating}
            className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            {generating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>{generating ? "Gerando campanha..." : "Gerar textos e campanha"}</span>
          </button>
        </form>

        {/* Results Panel */}
        <div className="lg:col-span-7 space-y-5">
          {!result && !generating && (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
              <Sparkles className="w-10 h-10 text-[#0D9488] mx-auto mb-3" />
              <h3 className="font-display text-lg font-bold text-[#0B1F3A] mb-1">
                Pronto para criar sua próxima divulgação
              </h3>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Escolha um produto ou campanha institucional ao lado e clique em gerar para receber chamadas de banner, legenda para Instagram, mensagem para WhatsApp e ações práticas.
              </p>
            </div>
          )}

          {generating && (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
              <Loader2 className="w-8 h-8 text-[#0D9488] animate-spin mx-auto" />
              <p className="text-sm font-medium text-[#0B1F3A]">
                Criando textos comerciais personalizados para {activeStore.name}...
              </p>
            </div>
          )}

          {result && !generating && (
            <>
              {/* Banner Copy Card */}
              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                    Chamada pronta para o Estúdio de Banners
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      onApplyToBannerStudio({
                        productId: selectedProductId || undefined,
                        title: result.bannerHeadline,
                        subtitle: result.bannerSubtitle,
                        ctaText: result.bannerCta,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#122E53] text-white text-xs font-semibold cursor-pointer shrink-0"
                  >
                    <Palette className="w-3.5 h-3.5" />
                    <span>Aplicar no Estúdio de Banners</span>
                  </button>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="font-display text-lg font-bold text-[#0B1F3A]">
                    {result.bannerHeadline}
                  </div>
                  <div className="text-sm text-slate-600">{result.bannerSubtitle}</div>
                  <div className="text-xs font-semibold text-[#EA580C] pt-1">
                    Botão: {result.bannerCta}
                  </div>
                </div>
              </div>

              {/* Instagram Caption */}
              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                    Legenda para Instagram
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        "ig",
                        `${result.instagramCaption}\n\n${result.hashtags.join(" ")}`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:border-[#0B1F3A] text-xs font-semibold text-[#0B1F3A] cursor-pointer"
                  >
                    {copiedKey === "ig" ? (
                      <Check className="w-3.5 h-3.5 text-[#0D9488]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedKey === "ig" ? "Copiado" : "Copiar legenda"}</span>
                  </button>
                </div>
                <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                  {result.instagramCaption}
                </p>
                {result.hashtags?.length > 0 && (
                  <p className="text-xs text-[#0D9488] font-medium pt-1">
                    {result.hashtags.join(" · ")}
                  </p>
                )}
              </div>

              {/* WhatsApp Broadcast Message */}
              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold text-[#0B1F3A] inline-flex items-center gap-2">
                    <MessageCircle className="w-4 h-4 text-[#0D9488]" />
                    <span>Mensagem para WhatsApp</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => handleCopy("wa", result.whatsappMessage)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:border-[#0B1F3A] text-xs font-semibold text-[#0B1F3A] cursor-pointer"
                  >
                    {copiedKey === "wa" ? (
                      <Check className="w-3.5 h-3.5 text-[#0D9488]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedKey === "wa" ? "Copiado" : "Copiar mensagem"}</span>
                  </button>
                </div>
                <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed bg-[#F0FDFA] p-4 rounded-xl border border-teal-100">
                  {result.whatsappMessage}
                </p>
              </div>

              {/* Local Campaign Ideas */}
              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                  Ideias de campanha local para esta semana
                </h3>
                <div className="divide-y divide-slate-100">
                  {result.campaignIdeas.map((idea, idx) => (
                    <div key={idx} className="py-3 first:pt-0 last:pb-0">
                      <div className="font-display text-sm font-bold text-[#0B1F3A]">
                        0{idx + 1}. {idea.title}
                      </div>
                      <p className="text-sm text-slate-600 mt-1">{idea.action}</p>
                      <p className="text-xs text-[#0D9488] mt-1 font-medium">
                        Dica prática: {idea.tip}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
