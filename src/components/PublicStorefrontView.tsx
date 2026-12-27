import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Clock,
  Loader2,
  MapPin,
  MessageCircle,
  Minus,
  Package,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from "lucide-react";
import { recordStoreVisit } from "../services/firestoreService";
import { buildWhatsappUrl, formatBrl } from "../lib/validation";
import { CartItem, Product, Store } from "../types";
import { SmartImage } from "./SmartImage";

interface PublicStorefrontViewProps {
  store: Store;
  products: Product[];
  hasMoreProducts?: boolean;
  loadingMoreProducts?: boolean;
  onLoadMoreProducts?: () => Promise<void>;
  isStandalonePublic?: boolean;
  onBackToDashboard?: () => void;
}

export const PublicStorefrontView: React.FC<PublicStorefrontViewProps> = ({
  store,
  products,
  hasMoreProducts = false,
  loadingMoreProducts = false,
  onLoadMoreProducts,
  isStandalonePublic = false,
  onBackToDashboard,
}) => {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("Todos");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [deliveryNote, setDeliveryNote] = useState("");
  const visitRecordedRef = useRef<string>("");

  // Record storefront visit once per public store view (skip demo placeholder)
  useEffect(() => {
    if (!store.id || store.id.startsWith("demo-")) return;
    if (visitRecordedRef.current === store.id) return;
    visitRecordedRef.current = store.id;
    recordStoreVisit(store.id, isStandalonePublic ? "link" : "vitrine");
  }, [store.id, isStandalonePublic]);

  const availableProducts = useMemo(
    () => products.filter((p) => p.isAvailable),
    [products]
  );

  const categories = useMemo(() => {
    const set = new Set<string>(availableProducts.map((p) => p.category).filter(Boolean));
    return ["Todos", ...Array.from(set)];
  }, [availableProducts]);

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return availableProducts.filter((p) => {
      if (selectedCategory !== "Todos" && p.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    });
  }, [availableProducts, searchTerm, selectedCategory]);

  const addToCart = (product: Product) => {
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.product.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const updateQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.product.id === productId
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const cartCount = useMemo(
    () => cart.reduce((acc, item) => acc + item.quantity, 0),
    [cart]
  );

  const cartTotal = useMemo(
    () =>
      cart.reduce((acc, item) => {
        const unit = item.product.promoPrice > 0 ? item.product.promoPrice : item.product.price;
        return acc + unit * item.quantity;
      }, 0),
    [cart]
  );

  const handleCheckoutWhatsapp = () => {
    if (cart.length === 0) return;
    const lines = [
      `Olá, *${store.name}*! Gostaria de fazer um pedido pela Vitrine Digital:`,
      "",
      ...cart.map((item) => {
        const unit = item.product.promoPrice > 0 ? item.product.promoPrice : item.product.price;
        return `• ${item.quantity}x ${item.product.name} (${formatBrl(unit * item.quantity)})`;
      }),
      "",
      `*Total estimado: ${formatBrl(cartTotal)}*`,
      customerName.trim() ? `Cliente: ${customerName.trim()}` : "",
      deliveryNote.trim() ? `Observações: ${deliveryNote.trim()}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const url = buildWhatsappUrl(store.whatsapp, lines);
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleDirectProductOrder = (prod: Product) => {
    const unit = prod.promoPrice > 0 ? prod.promoPrice : prod.price;
    const msg = `Olá, *${store.name}*! Tenho interesse no produto *${prod.name}* (${formatBrl(unit)}) visto na sua Vitrine Digital.`;
    const url = buildWhatsappUrl(store.whatsapp, msg);
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0B1F3A] flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {onBackToDashboard && (
              <button
                type="button"
                onClick={onBackToDashboard}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:border-[#0B1F3A] text-xs font-semibold text-[#0B1F3A] cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Painel</span>
              </button>
            )}
            <span className="font-display text-base font-bold truncate">
              {store.name}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-white text-xs font-semibold cursor-pointer shrink-0"
            style={{ backgroundColor: store.accentColor }}
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Pedido</span>
            <span className="tabular-nums">({cartCount})</span>
          </button>
        </div>
      </header>

      {store.isDemo && (
        <div className="bg-[#FFF7ED] border-b border-orange-200 px-4 py-2 text-center text-xs text-[#9A3412]">
          Vitrine de demonstração com produtos ilustrativos.
        </div>
      )}

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-8 pb-24">
        {/* Store Hero Banner & Identity */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="relative h-44 sm:h-64 bg-slate-200">
            <SmartImage
              src={store.coverUrl}
              alt={`Capa de ${store.name}`}
              className="w-full h-full object-cover"
            />
            <div
              className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent"
            />
            <div className="absolute bottom-4 left-5 right-5 flex items-end gap-4">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white border-2 border-white shadow-sm overflow-hidden flex items-center justify-center shrink-0">
                <SmartImage
                  src={store.logoUrl}
                  alt={store.name}
                  className="w-full h-full object-cover"
                  fallback={
                    <div
                      className="w-full h-full flex items-center justify-center text-white font-display font-bold text-xl"
                      style={{ backgroundColor: store.primaryColor }}
                    >
                      {store.name.slice(0, 2).toUpperCase()}
                    </div>
                  }
                />
              </div>
              <div className="text-white min-w-0">
                <p className="text-xs font-medium text-white/80">{store.segment}</p>
                <h1 className="font-display text-xl sm:text-3xl font-extrabold truncate">
                  {store.name}
                </h1>
              </div>
            </div>
          </div>

          <div className="p-5 sm:p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-5">
            <div className="space-y-2 max-w-2xl">
              {store.description && (
                <p className="text-sm text-slate-600 leading-relaxed">{store.description}</p>
              )}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500 pt-1">
                {store.address && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" style={{ color: store.secondaryColor }} />
                    <span>{store.address}</span>
                  </span>
                )}
                {store.openingHours && (
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" style={{ color: store.secondaryColor }} />
                    <span>{store.openingHours}</span>
                  </span>
                )}
              </div>
            </div>

            <a
              href={buildWhatsappUrl(
                store.whatsapp,
                `Olá, ${store.name}! Vim pela Vitrine Digital e gostaria de tirar uma dúvida.`
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-white text-sm font-semibold shrink-0 transition-opacity hover:opacity-95"
              style={{ backgroundColor: store.secondaryColor }}
            >
              <MessageCircle className="w-4 h-4" />
              <span>Falar no WhatsApp</span>
            </a>
          </div>
        </section>

        {/* Search & Categories */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar produto na vitrine..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  style={
                    selectedCategory === cat
                      ? { backgroundColor: store.primaryColor, color: "#FFFFFF" }
                      : { backgroundColor: "#FFFFFF", color: "#475569", border: "1px solid #E2E8F0" }
                  }
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Product Catalog Grid */}
          {filteredProducts.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
              <Package className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <h2 className="font-display text-lg font-bold text-[#0B1F3A] mb-1">
                Nenhum produto disponível encontrado
              </h2>
              <p className="text-sm text-slate-500">
                Tente buscar outro termo ou selecione outra categoria.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredProducts.map((prod) => (
                <article
                  key={prod.id}
                  className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col justify-between transition-transform hover:-translate-y-0.5"
                >
                  <div>
                    <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                      <SmartImage
                        src={prod.imageUrl}
                        alt={prod.name}
                        className="w-full h-full object-cover"
                        fallback={
                          <div className="w-full h-full flex items-center justify-center text-slate-400">
                            <Package className="w-10 h-10" />
                          </div>
                        }
                      />
                    </div>

                    <div className="p-5">
                      <div className="text-xs text-slate-500 uppercase tracking-wide mb-1">
                        {prod.category}
                      </div>
                      <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                        {prod.name}
                      </h3>
                      {prod.description && (
                        <p className="text-xs text-slate-600 mt-1.5 line-clamp-2">
                          {prod.description}
                        </p>
                      )}

                      <div className="mt-4 flex items-baseline gap-2.5 tabular-nums">
                        {prod.promoPrice > 0 ? (
                          <>
                            <span
                              className="font-display text-xl font-extrabold"
                              style={{ color: store.secondaryColor }}
                            >
                              {formatBrl(prod.promoPrice)}
                            </span>
                            <span className="text-xs text-slate-400 line-through">
                              {formatBrl(prod.price)}
                            </span>
                          </>
                        ) : (
                          <span className="font-display text-xl font-extrabold text-[#0B1F3A]">
                            {formatBrl(prod.price)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="p-4 pt-0 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => addToCart(prod)}
                      className="flex-1 py-2.5 px-3 rounded-xl text-white text-xs font-semibold cursor-pointer transition-opacity hover:opacity-95"
                      style={{ backgroundColor: store.accentColor }}
                    >
                      Adicionar ao pedido
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDirectProductOrder(prod)}
                      className="p-2.5 rounded-xl border border-slate-200 hover:border-slate-400 text-[#0B1F3A] cursor-pointer"
                      title="Pedir este item no WhatsApp"
                      aria-label="Pedir este item no WhatsApp"
                    >
                      <MessageCircle className="w-4 h-4" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}

          {hasMoreProducts && onLoadMoreProducts && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={loadingMoreProducts}
                onClick={() => onLoadMoreProducts()}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-white border border-slate-300 hover:border-[#0B1F3A] text-sm font-semibold text-[#0B1F3A] transition-colors cursor-pointer disabled:opacity-60"
              >
                {loadingMoreProducts && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {loadingMoreProducts ? "Carregando mais produtos..." : "Carregar mais produtos"}
                </span>
              </button>
            </div>
          )}
        </section>
      </main>

      {/* Sticky Bottom Cart Trigger when items > 0 */}
      {cartCount > 0 && !cartOpen && (
        <div className="fixed bottom-4 left-4 right-4 z-30 max-w-md mx-auto">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="w-full py-3.5 px-5 rounded-2xl text-white font-semibold text-sm shadow-lg flex items-center justify-between cursor-pointer"
            style={{ backgroundColor: store.primaryColor }}
          >
            <span className="inline-flex items-center gap-2">
              <ShoppingBag className="w-4 h-4" />
              <span>Ver pedido ({cartCount} {cartCount === 1 ? "item" : "itens"})</span>
            </span>
            <span className="font-display font-bold tabular-nums">
              {formatBrl(cartTotal)}
            </span>
          </button>
        </div>
      )}

      {/* Cart / WhatsApp Order Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setCartOpen(false)}
          />
          <div className="relative w-full max-w-md bg-white h-full flex flex-col z-10 shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                Seu Pedido ({cartCount})
              </h2>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {cart.length === 0 ? (
                <div className="text-center py-12 text-sm text-slate-500">
                  Adicione produtos da vitrine para montar seu pedido pelo WhatsApp.
                </div>
              ) : (
                <>
                  <div className="divide-y divide-slate-100">
                    {cart.map(({ product, quantity }) => {
                      const unit =
                        product.promoPrice > 0 ? product.promoPrice : product.price;
                      return (
                        <div key={product.id} className="py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-[#0B1F3A] truncate">
                              {product.name}
                            </div>
                            <div className="text-xs text-slate-500 tabular-nums">
                              {formatBrl(unit)} cada
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => updateQty(product.id, -1)}
                              className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 cursor-pointer"
                            >
                              {quantity === 1 ? (
                                <Trash2 className="w-3.5 h-3.5 text-red-500" />
                              ) : (
                                <Minus className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <span className="w-6 text-center text-sm font-bold tabular-nums">
                              {quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateQty(product.id, 1)}
                              className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-4 border-t border-slate-200 space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Seu nome (opcional)
                      </label>
                      <input
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Ex: Ana Paula"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Entrega ou observação (opcional)
                      </label>
                      <textarea
                        rows={2}
                        value={deliveryNote}
                        onChange={(e) => setDeliveryNote(e.target.value)}
                        placeholder="Retirar no balcão / Entregar na Rua..."
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                      />
                    </div>
                  </div>
                </>
              )}
            </div>

            {cart.length > 0 && (
              <div className="p-5 border-t border-slate-200 bg-slate-50 space-y-3">
                <div className="flex items-center justify-between text-base font-bold text-[#0B1F3A] tabular-nums">
                  <span>Total do pedido</span>
                  <span>{formatBrl(cartTotal)}</span>
                </div>
                <button
                  type="button"
                  onClick={handleCheckoutWhatsapp}
                  className="w-full py-3.5 rounded-xl text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                  style={{ backgroundColor: store.secondaryColor }}
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Enviar pedido pelo WhatsApp</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <footer className="bg-white border-t border-slate-200 py-5 px-4 text-center text-xs text-slate-500">
        {store.name} · Vitrine criada com <strong className="text-[#0B1F3A]">VITRINE LOCAL</strong>
      </footer>
    </div>
  );
};
