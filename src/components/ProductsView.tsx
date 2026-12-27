import React, { useMemo, useState } from "react";
import {
  Check,
  Edit3,
  Link2,
  Loader2,
  Package,
  Palette,
  Plus,
  Scissors,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { compressImageToDataUrl, uploadStoreAsset } from "../lib/storage";
import { formatBrl, LIMITS, validateProductForm } from "../lib/validation";
import { Product, ProductInput, Store } from "../types";
import { SmartImage } from "./SmartImage";
import { ImageSearchModal, SelectedImageAttribution } from "./ImageSearchModal";
import { ImagePrepModal } from "./ImagePrepModal";

interface ProductsViewProps {
  activeStore: Store | null;
  products: Product[];
  totalProductCount?: number;
  hasMoreProducts?: boolean;
  loadingMoreProducts?: boolean;
  onLoadMoreProducts?: () => Promise<void>;
  isDemoMode: boolean;
  onCreateProduct: (input: ProductInput) => Promise<void>;
  onUpdateProduct: (productId: string, input: ProductInput) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onCreateBannerForProduct: (product: Product) => void;
  onGoToStoreSetup: () => void;
}

const DEFAULT_CATEGORIES = [
  "Destaques",
  "Pães Artesanais",
  "Confeitaria",
  "Bebidas & Cafés",
  "Presentes & Kits",
  "Vestuário",
  "Acessórios",
  "Mercearia",
];

export const ProductsView: React.FC<ProductsViewProps> = ({
  activeStore,
  products,
  totalProductCount,
  hasMoreProducts = false,
  loadingMoreProducts = false,
  onLoadMoreProducts,
  isDemoMode,
  onCreateProduct,
  onUpdateProduct,
  onDeleteProduct,
  onCreateBannerForProduct,
  onGoToStoreSetup,
}) => {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("Todos");
  const [availabilityFilter, setAvailabilityFilter] = useState<"all" | "available" | "unavailable">("all");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Form states
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Destaques");
  const [description, setDescription] = useState("");
  const [priceInput, setPriceInput] = useState("");
  const [promoInput, setPromoInput] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [processedImageUrl, setProcessedImageUrl] = useState("");
  const [useProcessedInBanner, setUseProcessedInBanner] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [manualImageUrl, setManualImageUrl] = useState("");
  const [imageSearchOpen, setImageSearchOpen] = useState(false);
  const [imagePrepOpen, setImagePrepOpen] = useState(false);
  const [imageAttribution, setImageAttribution] = useState<SelectedImageAttribution | null>(null);
  const [isAvailable, setIsAvailable] = useState(true);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>(products.map((p) => p.category).filter(Boolean));
    return ["Todos", ...Array.from(set)];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== "Todos" && p.category !== selectedCategory) return false;
      if (availabilityFilter === "available" && !p.isAvailable) return false;
      if (availabilityFilter === "unavailable" && p.isAvailable) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    });
  }, [products, searchTerm, selectedCategory, availabilityFilter]);

  const openCreateModal = () => {
    setEditingProduct(null);
    setName("");
    setCategory(DEFAULT_CATEGORIES[0]);
    setDescription("");
    setPriceInput("");
    setPromoInput("");
    setImageUrl("");
    setProcessedImageUrl("");
    setUseProcessedInBanner(false);
    setManualImageUrl("");
    setShowUrlInput(false);
    setImageAttribution(null);
    setUploadSuccess(false);
    setIsAvailable(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (prod: Product) => {
    setEditingProduct(prod);
    setName(prod.name);
    setCategory(prod.category);
    setDescription(prod.description);
    setPriceInput(String(prod.price));
    setPromoInput(prod.promoPrice > 0 ? String(prod.promoPrice) : "");
    setImageUrl(prod.imageUrl);
    setProcessedImageUrl(prod.processedImageUrl || "");
    setUseProcessedInBanner(Boolean(prod.useProcessedInBanner && prod.processedImageUrl));
    setManualImageUrl(
      prod.imageUrl.startsWith("http://") || prod.imageUrl.startsWith("https://")
        ? prod.imageUrl
        : ""
    );
    setShowUrlInput(false);
    setImageAttribution(
      prod.imageProvider || prod.imageSourceUrl || prod.imageLicense
        ? {
            provider: prod.imageProvider || "Fonte externa",
            author: "",
            license: prod.imageLicense || "",
            sourceUrl: prod.imageSourceUrl || "",
            productLabel: prod.imageAttributionLabel || "",
          }
        : null
    );
    setUploadSuccess(false);
    setIsAvailable(prod.isAvailable);
    setFormError(null);
    setModalOpen(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeStore) return;
    setFormError(null);
    setUploadSuccess(false);
    setUploadingPhoto(true);

    try {
      if (isDemoMode) {
        const { dataUrl } = await compressImageToDataUrl(file, "products");
        setImageUrl(dataUrl);
        setProcessedImageUrl("");
        setUseProcessedInBanner(false);
        setManualImageUrl("");
        setImageAttribution(null);
        setUploadSuccess(true);
        return;
      }

      const refUrl = await uploadStoreAsset(activeStore.id, "products", file);
      setImageUrl(refUrl);
      setProcessedImageUrl("");
      setUseProcessedInBanner(false);
      setManualImageUrl("");
      setImageAttribution(null);
      setUploadSuccess(true);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "Falha ao enviar a foto do produto. Tente outra imagem ou cole um link público."
      );
    } finally {
      setUploadingPhoto(false);
      e.target.value = "";
    }
  };

  const handleApplyManualUrl = () => {
    const trimmed = manualImageUrl.trim();
    if (!trimmed) {
      setImageUrl("");
      return;
    }
    if (!trimmed.startsWith("https://") && !trimmed.startsWith("http://")) {
      setFormError("O link da imagem deve começar com https:// ou http://.");
      return;
    }
    if (trimmed.length > LIMITS.URL_MAX) {
      setFormError(`O link da imagem deve ter no máximo ${LIMITS.URL_MAX} caracteres.`);
      return;
    }
    setFormError(null);
    setImageUrl(trimmed);
    setProcessedImageUrl("");
    setUseProcessedInBanner(false);
    setImageAttribution(null);
    setUploadSuccess(true);
    setShowUrlInput(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedPrice = Number(priceInput.replace(",", "."));
    const parsedPromo = promoInput.trim() ? Number(promoInput.replace(",", ".")) : 0;

    const payload: ProductInput = {
      name: name.trim(),
      category: category.trim(),
      description: description.trim(),
      price: parsedPrice,
      promoPrice: parsedPromo,
      imageUrl: imageUrl.trim(),
      processedImageUrl: processedImageUrl.trim(),
      useProcessedInBanner: Boolean(processedImageUrl.trim() && useProcessedInBanner),
      imageProvider: imageAttribution?.provider || "",
      imageLicense: imageAttribution?.license || "",
      imageSourceUrl: imageAttribution?.sourceUrl || "",
      imageAttributionLabel: imageAttribution?.productLabel || "",
      isAvailable,
      isDemo: editingProduct ? editingProduct.isDemo : false,
    };

    const validationError = validateProductForm(payload, { allowDataUrl: isDemoMode });
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setSaving(true);
    try {
      if (editingProduct) {
        await onUpdateProduct(editingProduct.id, payload);
      } else {
        await onCreateProduct(payload);
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Não foi possível salvar o produto.");
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggle = async (prod: Product) => {
    await onUpdateProduct(prod.id, {
      name: prod.name,
      category: prod.category,
      description: prod.description,
      price: prod.price,
      promoPrice: prod.promoPrice,
      imageUrl: prod.imageUrl,
      isAvailable: !prod.isAvailable,
      isDemo: prod.isDemo,
    });
  };

  const openDeleteModal = (prod: Product) => {
    setDeleteError(null);
    setDeletingProduct(prod);
  };

  const confirmDelete = async () => {
    if (!deletingProduct) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDeleteProduct(deletingProduct.id);
      if (editingProduct?.id === deletingProduct.id) {
        setModalOpen(false);
        setEditingProduct(null);
      }
      setDeletingProduct(null);
    } catch (err) {
      setDeleteError(
        err instanceof Error
          ? err.message
          : "Não foi possível excluir este produto agora. Tente novamente."
      );
    } finally {
      setDeleting(false);
    }
  };

  if (!activeStore) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-xl mx-auto">
        <Package className="w-10 h-10 text-slate-400 mx-auto mb-3" />
        <h2 className="font-display text-xl font-bold text-[#0B1F3A] mb-2">
          Cadastre uma loja primeiro
        </h2>
        <p className="text-sm text-slate-600 mb-5">
          Para cadastrar produtos no catálogo, configure os dados básicos do seu estabelecimento.
        </p>
        <button
          type="button"
          onClick={onGoToStoreSetup}
          className="px-5 py-2.5 rounded-xl bg-[#EA580C] text-white text-sm font-semibold cursor-pointer"
        >
          Ir para Cadastro da Loja
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A] tracking-tight">
            Produtos do Catálogo
          </h1>
          <p className="text-sm text-slate-600 mt-1 tabular-nums">
            {typeof totalProductCount === "number" && totalProductCount > products.length
              ? `Exibindo ${products.length} de ${totalProductCount} itens cadastrados em ${activeStore.name}`
              : `${products.length} ${products.length === 1 ? "item cadastrado" : "itens cadastrados"} em ${activeStore.name}`}
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-semibold transition-colors cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Novo Produto</span>
        </button>
      </div>

      {/* Search & Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Pesquisar por nome, categoria ou descrição..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start sm:self-auto">
            {(
              [
                { id: "all", label: "Todos" },
                { id: "available", label: "Disponíveis" },
                { id: "unavailable", label: "Indisponíveis" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAvailabilityFilter(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  availabilityFilter === opt.id
                    ? "bg-white text-[#0B1F3A] shadow-xs"
                    : "text-slate-600 hover:text-[#0B1F3A]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {categories.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  selectedCategory === cat
                    ? "bg-[#0B1F3A] text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Product Grid */}
      {filteredProducts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
          <Package className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="font-display text-lg font-bold text-[#0B1F3A] mb-1">
            {products.length === 0
              ? "Seu catálogo ainda está vazio"
              : "Nenhum produto encontrado com esses filtros"}
          </h3>
          <p className="text-sm text-slate-500 mb-5">
            {products.length === 0
              ? "Cadastre seus primeiros produtos para liberar a Vitrine Digital e o Estúdio de Banners."
              : "Tente buscar por outro termo ou limpar os filtros selecionados."}
          </p>
          {products.length === 0 && (
            <button
              type="button"
              onClick={openCreateModal}
              className="px-5 py-2.5 rounded-xl bg-[#EA580C] text-white text-sm font-semibold cursor-pointer"
            >
              Cadastrar primeiro produto
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredProducts.map((prod) => (
            <div
              key={prod.id}
              className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="aspect-[4/3] bg-slate-100 relative overflow-hidden">
                  <SmartImage
                    src={prod.imageUrl}
                    alt={prod.name}
                    className="w-full h-full object-cover"
                    fallback={
                      <div className="w-full h-full flex flex-col items-center justify-center text-slate-400">
                        <Package className="w-10 h-10 mb-1" />
                        <span className="text-xs">Sem foto</span>
                      </div>
                    }
                  />
                </div>

                <div className="p-5">
                  <div className="text-xs text-slate-500 mb-1">
                    {prod.category}
                    <span aria-hidden="true"> · </span>
                    <span className={prod.isAvailable ? "text-[#0D9488] font-medium" : "text-slate-400"}>
                      {prod.isAvailable ? "Disponível" : "Indisponível"}
                    </span>
                    {prod.processedImageUrl && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="text-[#0B1F3A] font-medium">PNG p/ banner</span>
                      </>
                    )}
                    {prod.isDemo && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>Demo</span>
                      </>
                    )}
                  </div>

                  <h3 className="font-display text-base font-bold text-[#0B1F3A] line-clamp-2">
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
                        <span className="font-display text-xl font-bold text-[#0D9488]">
                          {formatBrl(prod.promoPrice)}
                        </span>
                        <span className="text-xs text-slate-400 line-through">
                          {formatBrl(prod.price)}
                        </span>
                      </>
                    ) : (
                      <span className="font-display text-xl font-bold text-[#0B1F3A]">
                        {formatBrl(prod.price)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/70 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditModal(prod)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-[#0B1F3A] text-xs font-semibold text-[#0B1F3A] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Editar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickToggle(prod)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-slate-300 text-xs font-medium text-slate-600 cursor-pointer"
                    >
                      {prod.isAvailable ? "Pausar" : "Ativar"}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onCreateBannerForProduct(prod)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0B1F3A] hover:bg-[#122E53] text-white text-xs font-semibold cursor-pointer"
                    title="Criar banner com este produto"
                  >
                    <Palette className="w-3.5 h-3.5" />
                    <span>Banner</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => openDeleteModal(prod)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-xs font-semibold text-red-600 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Excluir produto</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {hasMoreProducts && onLoadMoreProducts && (
        <div className="flex flex-col items-center gap-2 pt-2">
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
          {typeof totalProductCount === "number" && totalProductCount > products.length && (
            <span className="text-xs text-slate-500 tabular-nums">
              {products.length} de {totalProductCount} produtos carregados
            </span>
          )}
        </div>
      )}

      {/* Create / Edit Product Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white z-10">
              <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                {editingProduct ? "Editar Produto" : "Novo Produto"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Fechar janela"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nome do produto *
                </label>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.PRODUCT_NAME_MAX}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Pão Rústico Integral"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Categoria *
                </label>
                <input
                  type="text"
                  list="product-category-suggestions"
                  required
                  maxLength={LIMITS.CATEGORY_MAX}
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Ex: Pães Artesanais"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                />
                <datalist id="product-category-suggestions">
                  {DEFAULT_CATEGORIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Preço normal (R$) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={priceInput}
                    onChange={(e) => setPriceInput(e.target.value)}
                    placeholder="29.90"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Preço promocional (opcional)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value)}
                    placeholder="24.90"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Descrição
                </label>
                <textarea
                  rows={3}
                  maxLength={LIMITS.PRODUCT_DESC_MAX}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Detalhes, peso, tamanho ou diferenciais do produto"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                />
              </div>

              <div className="space-y-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Foto do produto (original e versão PNG para banner)
                </label>

                <div className="flex flex-wrap items-start gap-3">
                  <div className="space-y-1">
                    <div className="w-24 h-24 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center shrink-0">
                      <SmartImage
                        src={imageUrl}
                        alt="Foto original do produto"
                        className="w-full h-full object-contain p-1"
                        fallback={<Package className="w-6 h-6 text-slate-400" />}
                      />
                    </div>
                    <span className="block text-[10px] font-medium text-slate-500 text-center">
                      Original
                    </span>
                  </div>

                  {processedImageUrl && (
                    <div className="space-y-1">
                      <div className="w-24 h-24 rounded-xl border border-[#0D9488] overflow-hidden flex items-center justify-center p-1 bg-[linear-gradient(45deg,#e2e8f0_25%,transparent_25%),linear-gradient(-45deg,#e2e8f0_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#e2e8f0_75%),linear-gradient(-45deg,transparent_75%,#e2e8f0_75%)] bg-[length:14px_14px] bg-[position:0_0,0_7px,7px_-7px,-7px_0] bg-white shrink-0">
                        <SmartImage
                          src={processedImageUrl}
                          alt="Versão PNG transparente para banner"
                          className="w-full h-full object-contain"
                          fallback={<Scissors className="w-5 h-5 text-[#0D9488]" />}
                        />
                      </div>
                      <span className="block text-[10px] font-semibold text-[#0D9488] text-center">
                        PNG p/ banner
                      </span>
                    </div>
                  )}

                  <div className="flex-1 min-w-[200px] space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setImageSearchOpen(true)}
                        disabled={uploadingPhoto}
                        className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#122E53] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        <Search className="w-3.5 h-3.5" />
                        <span>Buscar imagem</span>
                      </button>

                      {imageUrl && (
                        <button
                          type="button"
                          onClick={() => setImagePrepOpen(true)}
                          disabled={uploadingPhoto}
                          className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                        >
                          <Scissors className="w-3.5 h-3.5" />
                          <span>Preparar imagem para banner</span>
                        </button>
                      )}

                      <label className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-300 hover:border-[#0B1F3A] text-xs font-semibold text-[#0B1F3A] cursor-pointer">
                        {uploadingPhoto ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        <span>{uploadingPhoto ? "Salvando foto..." : "Enviar do dispositivo"}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={handlePhotoUpload}
                          disabled={uploadingPhoto}
                          className="hidden"
                        />
                      </label>

                      <button
                        type="button"
                        onClick={() => setShowUrlInput((prev) => !prev)}
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:border-slate-400 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>Usar link</span>
                      </button>
                    </div>

                    {uploadSuccess && !uploadingPhoto && (
                      <p className="text-xs text-[#0D9488] font-medium flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" />
                        <span>Imagem pronta para salvar no produto.</span>
                      </p>
                    )}

                    {processedImageUrl && (
                      <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={useProcessedInBanner}
                          onChange={(e) => setUseProcessedInBanner(e.target.checked)}
                          className="w-4 h-4 accent-[#0D9488]"
                        />
                        <span>Usar PNG transparente como padrão no Estúdio de Banners</span>
                      </label>
                    )}

                    {imageAttribution && (
                      <p className="text-[11px] text-slate-500">
                        Origem:{" "}
                        {imageAttribution.sourceUrl ? (
                          <a
                            href={imageAttribution.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-[#0D9488] hover:underline"
                          >
                            {imageAttribution.provider}
                          </a>
                        ) : (
                          <span className="font-semibold text-[#0D9488]">{imageAttribution.provider}</span>
                        )}
                        {imageAttribution.productLabel && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="text-slate-700">{imageAttribution.productLabel}</span>
                          </>
                        )}
                        {imageAttribution.license && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>{imageAttribution.license}</span>
                          </>
                        )}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-3">
                      {processedImageUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setProcessedImageUrl("");
                            setUseProcessedInBanner(false);
                          }}
                          className="text-xs text-slate-500 hover:text-amber-700 cursor-pointer"
                        >
                          Remover apenas PNG tratado
                        </button>
                      )}
                      {imageUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setImageUrl("");
                            setProcessedImageUrl("");
                            setUseProcessedInBanner(false);
                            setManualImageUrl("");
                            setImageAttribution(null);
                            setUploadSuccess(false);
                          }}
                          className="text-xs text-slate-500 hover:text-red-600 cursor-pointer"
                        >
                          Remover foto
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {showUrlInput && (
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={manualImageUrl}
                      onChange={(e) => setManualImageUrl(e.target.value)}
                      placeholder="https://exemplo.com/foto-do-produto.jpg"
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                    />
                    <button
                      type="button"
                      onClick={handleApplyManualUrl}
                      className="px-3.5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold cursor-pointer shrink-0"
                    >
                      Aplicar
                    </button>
                  </div>
                )}
              </div>

              <label className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <span className="text-sm font-medium text-[#0B1F3A]">
                  Disponível para pedidos na vitrine
                </span>
                <input
                  type="checkbox"
                  checked={isAvailable}
                  onChange={(e) => setIsAvailable(e.target.checked)}
                  className="w-5 h-5 accent-[#0D9488]"
                />
              </label>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                <div>
                  {editingProduct && (
                    <button
                      type="button"
                      onClick={() => openDeleteModal(editingProduct)}
                      className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Excluir produto</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={saving || uploadingPhoto}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                    <span>{saving ? "Salvando..." : "Salvar Produto"}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingProduct && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-6">
            <h3 className="font-display text-lg font-bold text-[#0B1F3A] mb-2">
              Excluir produto?
            </h3>
            <p className="text-sm text-slate-600 mb-4">
              Tem certeza que deseja remover <strong>{deletingProduct.name}</strong> do catálogo? Esta ação não pode ser desfeita.
            </p>
            {deleteError && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {deleteError}
              </div>
            )}
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeletingProduct(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer disabled:opacity-60"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{deleting ? "Excluindo..." : "Confirmar exclusão"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Image Search Modal */}
      {activeStore && (
        <ImageSearchModal
          open={imageSearchOpen}
          storeId={activeStore.id}
          isDemoMode={isDemoMode}
          initialName={name}
          onClose={() => setImageSearchOpen(false)}
          onSelect={({ imageUrl: selectedUrl, attribution, suggestedName, openPrepAfterSelect }) => {
            setFormError(null);
            setImageUrl(selectedUrl);
            setProcessedImageUrl("");
            setUseProcessedInBanner(false);
            if (!name.trim() && suggestedName) {
              setName(suggestedName.slice(0, LIMITS.PRODUCT_NAME_MAX));
            }
            setManualImageUrl("");
            setImageAttribution(attribution);
            setUploadSuccess(true);
            setShowUrlInput(false);
            if (openPrepAfterSelect) {
              setTimeout(() => setImagePrepOpen(true), 80);
            }
          }}
        />
      )}

      {/* Background Removal & Banner Image Prep Modal */}
      {activeStore && imageUrl && (
        <ImagePrepModal
          open={imagePrepOpen}
          storeId={activeStore.id}
          isDemoMode={isDemoMode}
          originalImageUrl={imageUrl}
          attribution={imageAttribution}
          productName={name}
          onClose={() => setImagePrepOpen(false)}
          onApprove={(newProcessedUrl) => {
            setProcessedImageUrl(newProcessedUrl);
            setUseProcessedInBanner(true);
            setUploadSuccess(true);
          }}
          onKeepOriginal={() => {
            setUseProcessedInBanner(false);
          }}
        />
      )}
    </div>
  );
};
