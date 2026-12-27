import React from "react";
import { ArrowRight, CheckCircle2, ExternalLink, Layers, MessageCircle, Sparkles, Store } from "lucide-react";
import { HERO_IMAGE_URL } from "../lib/demoData";

interface LandingPageProps {
  onSignIn: () => void;
  onEnterDemo: () => void;
  onOpenDemoStorefront: () => void;
  authLoading: boolean;
  authError: string | null;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onSignIn,
  onEnterDemo,
  onOpenDemoStorefront,
  authLoading,
  authError,
}) => {
  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0B1F3A] flex flex-col">
      {/* Top Bar: 3-zone contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#inicio"
            className="font-display text-lg font-extrabold tracking-tight text-[#0B1F3A] whitespace-nowrap shrink-0"
          >
            VITRINE LOCAL
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a
              href="#recursos"
              className="hover:text-[#0B1F3A] transition-colors whitespace-nowrap shrink-0"
            >
              Recursos
            </a>
            <a
              href="#estudio"
              className="hover:text-[#0B1F3A] transition-colors whitespace-nowrap shrink-0"
            >
              Estúdio
            </a>
            <button
              type="button"
              onClick={onOpenDemoStorefront}
              className="hover:text-[#0B1F3A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Vitrine Exemplo
            </button>
            <button
              type="button"
              onClick={onEnterDemo}
              className="hover:text-[#0B1F3A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Demonstração
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onSignIn}
              disabled={authLoading}
              className="px-4 py-2 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {authLoading ? "Conectando..." : "Entrar com Google"}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1" id="inicio">
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-semibold text-[#0D9488] tracking-wide mb-3">
                Sua loja. Sua vitrine. Seu marketing.
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-[#0B1F3A] leading-[1.1] text-balance mb-5">
                Catálogo digital, banners e pedidos no WhatsApp para o seu negócio local.
              </h1>
              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl mb-8">
                Crie sua vitrine online com a identidade da sua loja, monte banners promocionais com preços exatos para Instagram e Status e receba pedidos organizados direto no WhatsApp.
              </p>

              {authError && (
                <div className="mb-6 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
                  {authError}
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5">
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={authLoading}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white font-semibold text-base transition-colors cursor-pointer disabled:opacity-60"
                >
                  <span>{authLoading ? "Entrando..." : "Começar agora com Google"}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onEnterDemo}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-white border border-slate-300 hover:border-[#0B1F3A] text-[#0B1F3A] font-semibold text-base transition-colors cursor-pointer"
                >
                  Explorar painel demonstrativo
                </button>
              </div>

              <div className="mt-8 pt-6 border-t border-slate-200 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#0D9488]" />
                  Exportação PNG em alta resolução
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#0D9488]" />
                  Link público para bio e WhatsApp
                </span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[280px] lg:min-h-[440px] rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
                <img
                  src={HERO_IMAGE_URL}
                  alt="Comerciante brasileira organizando pedidos e catálogo digital no balcão da loja"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B1F3A]/80 via-[#0B1F3A]/20 to-transparent flex items-end p-6">
                  <div className="text-white">
                    <p className="text-xs font-medium text-[#5EEAD4] mb-1">
                      Vitrine de exemplo · Padaria & Café Bom Dia
                    </p>
                    <p className="text-base font-semibold">
                      Catálogo pronto para compartilhar no bairro em menos de 5 minutos.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Capabilities */}
        <section id="recursos" className="bg-white border-y border-slate-200 py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mb-12">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A] tracking-tight mb-3">
                Tudo o que o comerciante local precisa em um só painel
              </h2>
              <p className="text-slate-600 text-base">
                Ferramentas diretas para cadastrar produtos, divulgar ofertas sem depender de agência e transformar visitas em pedidos no WhatsApp.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="p-6 rounded-2xl border border-slate-200 bg-[#F8FAFC] flex flex-col justify-between">
                <div>
                  <div className="w-10 h-10 rounded-xl bg-[#0B1F3A] text-white flex items-center justify-center mb-5">
                    <Store className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-lg font-bold text-[#0B1F3A] mb-2">
                    01. Vitrine Digital com WhatsApp
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Página pública personalizada com suas cores, logotipo, horários, busca por categoria e carrinho que envia o pedido formatado direto para o seu WhatsApp.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenDemoStorefront}
                  className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[#0D9488] hover:text-[#0B1F3A] transition-colors cursor-pointer"
                >
                  <span>Ver vitrine demonstrativa</span>
                  <ExternalLink className="w-4 h-4" />
                </button>
              </div>

              <div id="estudio" className="p-6 rounded-2xl border border-slate-200 bg-[#F8FAFC] flex flex-col justify-between">
                <div>
                  <div className="w-10 h-10 rounded-xl bg-[#0D9488] text-white flex items-center justify-center mb-5">
                    <Layers className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-lg font-bold text-[#0B1F3A] mb-2">
                    02. Estúdio de Banners Preciso
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Escolha um produto cadastrado, selecione o modelo e exporte em PNG nos formatos Stories, Instagram Feed ou WhatsApp com preços e textos exatos.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onEnterDemo}
                  className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[#0D9488] hover:text-[#0B1F3A] transition-colors cursor-pointer"
                >
                  <span>Testar estúdio no modo demo</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 rounded-2xl border border-slate-200 bg-[#F8FAFC] flex flex-col justify-between">
                <div>
                  <div className="w-10 h-10 rounded-xl bg-[#EA580C] text-white flex items-center justify-center mb-5">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-lg font-bold text-[#0B1F3A] mb-2">
                    03. Assistente de Marketing
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Gere legendas para Instagram, mensagens de transmissão para WhatsApp e ideias de campanhas locais com inteligência artificial aplicada ao seu catálogo.
                  </p>
                </div>
                <div className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500">
                  <MessageCircle className="w-4 h-4 text-[#0D9488]" />
                  <span>Pronto para copiar e publicar</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-[#0B1F3A] text-slate-300 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm">
          <div>
            <span className="font-display font-bold text-white">VITRINE LOCAL</span>
            <span className="mx-2 text-slate-500">·</span>
            <span>Sua loja. Sua vitrine. Seu marketing.</span>
          </div>
          <div className="text-slate-400">
            Plataforma comercial para pequenos negócios brasileiros
          </div>
        </div>
      </footer>
    </div>
  );
};
