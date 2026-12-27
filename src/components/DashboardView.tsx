import React, { useState } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Eye,
  Package,
  Palette,
  Plus,
  Sparkles,
  Store as StoreIcon,
} from "lucide-react";
import { formatBrl } from "../lib/validation";
import { AppSection, BannerRecord, Product, Store } from "../types";
import { SmartImage } from "./SmartImage";

interface DashboardViewProps {
  userName: string;
  isDemoMode: boolean;
  activeStore: Store | null;
  products: Product[];
  banners: BannerRecord[];
  totalProductCount?: number;
  totalBannerCount?: number;
  visitCount: number;
  loadingData: boolean;
  onNavigate: (section: AppSection) => void;
  onCreateFirstStore: () => void;
  onSeedDemoStore: () => Promise<void>;
  onOpenPublicStorefront: () => void;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  userName,
  isDemoMode,
  activeStore,
  products,
  banners,
  totalProductCount,
  totalBannerCount,
  visitCount,
  loadingData,
  onNavigate,
  onCreateFirstStore,
  onSeedDemoStore,
  onOpenPublicStorefront,
}) => {
  const [copied, setCopied] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const firstName = userName.split(" ")[0] || "Comerciante";
  const displayedProductTotal =
    typeof totalProductCount === "number" ? Math.max(totalProductCount, products.length) : products.length;
  const displayedBannerTotal =
    typeof totalBannerCount === "number" ? Math.max(totalBannerCount, banners.length) : banners.length;
  const availableProducts = products.filter((p) => p.isAvailable).length;

  const publicUrl = activeStore
    ? `${window.location.origin}/loja/${encodeURIComponent(activeStore.slug)}`
    : "";

  const handleCopyUrl = async () => {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      await onSeedDemoStore();
    } finally {
      setSeeding(false);
    }
  };

  if (!loadingData && !activeStore) {
    return (
      <div className="space-y-8">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A] tracking-tight">
            {getGreeting()}, {firstName}
          </h1>
          <p className="text-slate-600 mt-1">
            Configure seu primeiro estabelecimento para liberar catálogo, estúdio de banners e vitrine pública.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-2xl">
          <div className="w-12 h-12 rounded-xl bg-[#0B1F3A] text-white flex items-center justify-center mb-5">
            <StoreIcon className="w-6 h-6" />
          </div>
          <h2 className="font-display text-xl font-bold text-[#0B1F3A] mb-2">
            Sua loja ainda não foi cadastrada
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed mb-6">
            Cadastre os dados do seu negócio em poucos passos ou carregue uma loja demonstrativa com produtos de exemplo para testar todas as ferramentas imediatamente.
          </p>
          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={onCreateFirstStore}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Cadastrar minha loja</span>
            </button>
            <button
              type="button"
              onClick={handleSeedDemo}
              disabled={seeding}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-white border border-slate-300 hover:border-[#0B1F3A] text-[#0B1F3A] text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              <span>
                {seeding ? "Criando loja modelo..." : "Carregar loja modelo (Demonstração)"}
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Greeting & Storefront Link Header */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#0D9488] uppercase tracking-wider mb-1">
            Painel Comercial
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A] tracking-tight">
            {getGreeting()}, {firstName}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {activeStore ? (
              <>
                Gerenciando <strong>{activeStore.name}</strong>
                {activeStore.isDemo && " · Conteúdo demonstrativo"}
              </>
            ) : (
              "Carregando informações do estabelecimento..."
            )}
          </p>
        </div>

        {activeStore && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopyUrl}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 hover:border-slate-300 text-xs font-semibold text-[#0B1F3A] transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-[#0D9488]" /> : <Copy className="w-4 h-4 text-slate-500" />}
              <span>{copied ? "Link copiado" : "Copiar link da vitrine"}</span>
            </button>
            <button
              type="button"
              onClick={onOpenPublicStorefront}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Visualizar Loja</span>
            </button>
          </div>
        )}
      </div>

      {/* KPI Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-medium text-slate-600">Produtos cadastrados</span>
            <Package className="w-5 h-5 text-[#0D9488]" />
          </div>
          {loadingData ? (
            <div className="h-9 w-20 bg-slate-100 rounded-lg animate-pulse" />
          ) : (
            <div className="font-display text-3xl font-bold text-[#0B1F3A] tabular-nums">
              {displayedProductTotal}
            </div>
          )}
          <p className="text-xs text-slate-500 mt-2 tabular-nums">
            {displayedProductTotal > products.length
              ? `${availableProducts} disponíveis nos ${products.length} carregados`
              : `${availableProducts} disponíveis na vitrine`}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-medium text-slate-600">Banners criados</span>
            <Palette className="w-5 h-5 text-[#EA580C]" />
          </div>
          {loadingData ? (
            <div className="h-9 w-20 bg-slate-100 rounded-lg animate-pulse" />
          ) : (
            <div className="font-display text-3xl font-bold text-[#0B1F3A] tabular-nums">
              {displayedBannerTotal}
            </div>
          )}
          <p className="text-xs text-slate-500 mt-2">
            Prontos para Stories, Feed e WhatsApp
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-medium text-slate-600">Acessos à vitrine</span>
            <Eye className="w-5 h-5 text-[#0B1F3A]" />
          </div>
          {loadingData ? (
            <div className="h-9 w-20 bg-slate-100 rounded-lg animate-pulse" />
          ) : (
            <div className="font-display text-3xl font-bold text-[#0B1F3A] tabular-nums">
              {visitCount}
            </div>
          )}
          <p className="text-xs text-slate-500 mt-2">
            {isDemoMode
              ? "Contagem ilustrativa no modo demonstração"
              : "Visitas registradas na página pública"}
          </p>
        </div>
      </div>

      {/* Quick Actions */}
      <section>
        <h2 className="font-display text-lg font-bold text-[#0B1F3A] mb-4">
          Atalhos rápidos
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => onNavigate("banners")}
            className="text-left p-5 rounded-2xl bg-[#0B1F3A] hover:bg-[#122E53] text-white transition-colors cursor-pointer flex flex-col justify-between min-h-[132px]"
          >
            <Palette className="w-6 h-6 text-[#5EEAD4]" />
            <div className="mt-4">
              <div className="font-display font-bold text-base">Criar Banner</div>
              <div className="text-xs text-slate-300 mt-0.5">
                Gerar arte PNG com preço exato
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate("products")}
            className="text-left p-5 rounded-2xl bg-white border border-slate-200 hover:border-[#0D9488] transition-colors cursor-pointer flex flex-col justify-between min-h-[132px]"
          >
            <Plus className="w-6 h-6 text-[#EA580C]" />
            <div className="mt-4">
              <div className="font-display font-bold text-base text-[#0B1F3A]">
                Cadastrar Produto
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Adicionar item e preço ao catálogo
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate("storefront")}
            className="text-left p-5 rounded-2xl bg-white border border-slate-200 hover:border-[#0D9488] transition-colors cursor-pointer flex flex-col justify-between min-h-[132px]"
          >
            <ExternalLink className="w-6 h-6 text-[#0D9488]" />
            <div className="mt-4">
              <div className="font-display font-bold text-base text-[#0B1F3A]">
                Visualizar Loja
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Testar vitrine e pedido no WhatsApp
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate("marketing")}
            className="text-left p-5 rounded-2xl bg-white border border-slate-200 hover:border-[#0D9488] transition-colors cursor-pointer flex flex-col justify-between min-h-[132px]"
          >
            <Sparkles className="w-6 h-6 text-[#0B1F3A]" />
            <div className="mt-4">
              <div className="font-display font-bold text-base text-[#0B1F3A]">
                Gerar Textos com IA
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Legendas e campanhas no Gemini
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* Recent Products & Store Readiness */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-[#0B1F3A]">
              Produtos recentes no catálogo
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("products")}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0D9488] hover:text-[#0B1F3A] cursor-pointer"
            >
              <span>Ver todos</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {products.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-slate-500 mb-4">
                Nenhum produto cadastrado nesta loja ainda.
              </p>
              <button
                type="button"
                onClick={() => onNavigate("products")}
                className="px-4 py-2 rounded-xl bg-[#0D9488] text-white text-xs font-semibold cursor-pointer"
              >
                Adicionar primeiro produto
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {products.slice(0, 4).map((prod) => (
                <div
                  key={prod.id}
                  className="py-3 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                      <SmartImage
                        src={prod.imageUrl}
                        alt={prod.name}
                        className="w-full h-full object-cover"
                        fallback={<Package className="w-5 h-5 text-slate-400" />}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0B1F3A] truncate">
                        {prod.name}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {prod.category} · {prod.isAvailable ? "Disponível" : "Indisponível"}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    {prod.promoPrice > 0 ? (
                      <>
                        <div className="text-sm font-bold text-[#0D9488]">
                          {formatBrl(prod.promoPrice)}
                        </div>
                        <div className="text-xs text-slate-400 line-through">
                          {formatBrl(prod.price)}
                        </div>
                      </>
                    ) : (
                      <div className="text-sm font-bold text-[#0B1F3A]">
                        {formatBrl(prod.price)}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-[#0B1F3A] mb-2">
              Identidade e canais da loja
            </h2>
            <p className="text-xs text-slate-500 mb-5">
              Confira os principais dados exibidos na sua Vitrine Digital e nos banners.
            </p>

            {activeStore && (
              <dl className="space-y-3 text-sm">
                <div className="flex items-center justify-between py-2 border-b border-slate-100">
                  <dt className="text-slate-500">WhatsApp de pedidos</dt>
                  <dd className="font-semibold text-[#0B1F3A] tabular-nums">
                    {activeStore.whatsapp}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-slate-100">
                  <dt className="text-slate-500">Status da vitrine</dt>
                  <dd className="font-semibold text-[#0D9488]">
                    {activeStore.isPublished ? "Publicada" : "Rascunho privado"}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-slate-100">
                  <dt className="text-slate-500">Paleta da marca</dt>
                  <dd className="flex items-center gap-1.5">
                    <span
                      className="w-5 h-5 rounded-md border border-slate-200"
                      style={{ backgroundColor: activeStore.primaryColor }}
                      title={`Primária: ${activeStore.primaryColor}`}
                    />
                    <span
                      className="w-5 h-5 rounded-md border border-slate-200"
                      style={{ backgroundColor: activeStore.secondaryColor }}
                      title={`Secundária: ${activeStore.secondaryColor}`}
                    />
                    <span
                      className="w-5 h-5 rounded-md border border-slate-200"
                      style={{ backgroundColor: activeStore.accentColor }}
                      title={`Destaque: ${activeStore.accentColor}`}
                    />
                  </dd>
                </div>
              </dl>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate("store")}
            className="mt-6 w-full py-2.5 px-4 rounded-xl border border-slate-300 hover:border-[#0B1F3A] text-sm font-semibold text-[#0B1F3A] transition-colors cursor-pointer"
          >
            Editar dados e cores da loja
          </button>
        </div>
      </div>
    </div>
  );
};
