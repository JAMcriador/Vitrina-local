import React, { useState } from "react";
import {
  ChevronDown,
  ExternalLink,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Package,
  Palette,
  Plus,
  Sparkles,
  Store as StoreIcon,
  X,
} from "lucide-react";
import { User } from "firebase/auth";
import { AppSection, Store, UserProfile } from "../types";

interface AppShellProps {
  user: User | null;
  profile: UserProfile | null;
  isDemoMode: boolean;
  stores: Store[];
  activeStore: Store | null;
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  onSelectStore: (storeId: string) => void;
  onNewStore: () => void;
  onOpenPublicStorefront: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: AppSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "dashboard", label: "Painel", icon: LayoutDashboard },
  { id: "store", label: "Minha Loja", icon: StoreIcon },
  { id: "products", label: "Produtos", icon: Package },
  { id: "banners", label: "Estúdio de Banners", icon: Palette },
  { id: "storefront", label: "Vitrine Digital", icon: ExternalLink },
  { id: "marketing", label: "Assistente IA", icon: Sparkles },
];

export const AppShell: React.FC<AppShellProps> = ({
  user,
  profile,
  isDemoMode,
  stores,
  activeStore,
  activeSection,
  onSelectSection,
  onSelectStore,
  onNewStore,
  onOpenPublicStorefront,
  onSignIn,
  onSignOut,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const planLabel =
    profile?.planTier === "pro"
      ? "Plano Pro"
      : profile?.planTier === "starter"
        ? "Plano Inicial"
        : "Plano Gratuito";

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0B1F3A] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#0B1F3A] text-white border-r border-[#122E53] z-30">
        <div className="px-6 py-5 border-b border-white/10">
          <button
            type="button"
            onClick={() => onSelectSection("dashboard")}
            className="text-left w-full cursor-pointer"
          >
            <div className="font-display text-lg font-extrabold tracking-tight text-white">
              VITRINE LOCAL
            </div>
            <div className="text-xs text-[#5EEAD4] mt-0.5">
              Sua loja. Sua vitrine. Seu marketing.
            </div>
          </button>
        </div>

        {/* Multi-store Selector */}
        <div className="px-4 py-4 border-b border-white/10">
          <div className="flex items-center justify-between text-xs text-slate-300 mb-2 px-1">
            <span>Estabelecimento ativo</span>
            {!isDemoMode && (
              <button
                type="button"
                onClick={onNewStore}
                className="inline-flex items-center gap-1 text-[#5EEAD4] hover:text-white font-medium cursor-pointer"
                title="Cadastrar outro estabelecimento"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nova loja</span>
              </button>
            )}
          </div>
          {stores.length > 0 ? (
            <div className="relative">
              <select
                aria-label="Selecionar loja"
                value={activeStore?.id || ""}
                onChange={(e) => onSelectStore(e.target.value)}
                className="w-full appearance-none bg-[#122E53] border border-white/15 rounded-xl px-3 py-2.5 pr-8 text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-[#14B8A6] cursor-pointer truncate"
              >
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-slate-300 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          ) : (
            <div className="text-xs text-slate-300 bg-[#122E53] rounded-xl px-3 py-2.5">
              Nenhuma loja cadastrada ainda
            </div>
          )}
        </div>

        {/* Primary Navigation */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? "bg-[#0D9488] text-white"
                    : "text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Bottom Account & Plan Readiness */}
        <div className="p-4 border-t border-white/10 space-y-3">
          {activeStore && (
            <button
              type="button"
              onClick={onOpenPublicStorefront}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Abrir Vitrine Pública</span>
            </button>
          )}

          {isDemoMode ? (
            <button
              type="button"
              onClick={onSignIn}
              className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white text-[#0B1F3A] text-xs font-bold hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Entrar com Google</span>
            </button>
          ) : (
            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">
                  {user?.displayName || profile?.displayName || "Comerciante"}
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {planLabel}
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                title="Sair da conta"
                aria-label="Sair da conta"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Top Bar (compact <= 56px) */}
      <header className="lg:hidden sticky top-0 z-30 h-14 bg-[#0B1F3A] text-white border-b border-white/10 px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center text-white cursor-pointer"
            aria-label="Abrir menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-display text-base font-bold tracking-tight truncate">
            {activeStore?.name || "VITRINE LOCAL"}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeStore && (
            <button
              type="button"
              onClick={onOpenPublicStorefront}
              className="px-3 py-1.5 rounded-lg bg-[#EA580C] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              Ver Loja
            </button>
          )}
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-[#0B1F3A] text-white flex flex-col h-full z-10">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
              <div>
                <div className="font-display text-base font-extrabold">VITRINE LOCAL</div>
                <div className="text-xs text-[#5EEAD4]">Sua loja. Sua vitrine. Seu marketing.</div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
                aria-label="Fechar menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {stores.length > 0 && (
              <div className="px-4 py-3 border-b border-white/10">
                <div className="flex items-center justify-between text-xs text-slate-300 mb-1.5">
                  <span>Estabelecimento</span>
                  {!isDemoMode && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onNewStore();
                      }}
                      className="text-[#5EEAD4] font-medium cursor-pointer"
                    >
                      + Nova loja
                    </button>
                  )}
                </div>
                <select
                  value={activeStore?.id || ""}
                  onChange={(e) => onSelectStore(e.target.value)}
                  className="w-full bg-[#122E53] border border-white/15 rounded-xl px-3 py-2 text-sm text-white"
                >
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium cursor-pointer ${
                      active
                        ? "bg-[#0D9488] text-white"
                        : "text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="p-4 border-t border-white/10">
              {isDemoMode ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onSignIn();
                  }}
                  className="w-full py-3 rounded-xl bg-[#EA580C] text-white text-sm font-semibold cursor-pointer"
                >
                  Entrar com Google
                </button>
              ) : (
                <div className="flex items-center justify-between">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">
                      {user?.displayName || "Comerciante"}
                    </div>
                    <div className="text-xs text-slate-400">{planLabel}</div>
                  </div>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0 pb-20 lg:pb-0">
        {isDemoMode && (
          <div className="bg-[#FFF7ED] border-b border-orange-200 px-4 sm:px-6 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs sm:text-sm text-[#9A3412]">
            <span>
              <strong>Modo Demonstração:</strong> Você está explorando um estabelecimento ilustrativo. Entre com sua conta Google para salvar sua própria loja na nuvem.
            </span>
            <button
              type="button"
              onClick={onSignIn}
              className="self-start sm:self-auto px-3 py-1.5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Criar minha conta grátis
            </button>
          </div>
        )}

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (Thumb-zone navigation) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe">
        <div className="grid grid-cols-5 h-16">
          {[
            { id: "dashboard" as AppSection, label: "Painel", icon: LayoutDashboard },
            { id: "products" as AppSection, label: "Produtos", icon: Package },
            { id: "banners" as AppSection, label: "Banners", icon: Palette },
            { id: "storefront" as AppSection, label: "Vitrine", icon: ExternalLink },
            { id: "marketing" as AppSection, label: "Marketing", icon: Sparkles },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectSection(tab.id)}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] cursor-pointer ${
                  active ? "text-[#0D9488]" : "text-slate-500"
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-semibold tracking-tight">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
