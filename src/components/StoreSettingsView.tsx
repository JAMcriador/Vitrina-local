import React, { useEffect, useState } from "react";
import { AlertCircle, Check, ImagePlus, Loader2, Save, Store as StoreIcon, Upload } from "lucide-react";
import { DEMO_COVER_URL } from "../lib/demoData";
import { compressImageToDataUrl, uploadStoreAsset } from "../lib/storage";
import { LIMITS, PATTERNS, sanitizeSlug, validateStoreForm } from "../lib/validation";
import { checkSlugAvailability } from "../services/firestoreService";
import { Store, StoreInput } from "../types";
import { SmartImage } from "./SmartImage";

interface StoreSettingsViewProps {
  activeStore: Store | null;
  isNewMode: boolean;
  isDemoMode: boolean;
  onSaveStore: (input: StoreInput, createNew: boolean) => Promise<void>;
  onCancelNew?: () => void;
}

const COLOR_PRESETS = [
  {
    name: "Vitrine Clássica",
    primaryColor: "#0B1F3A",
    secondaryColor: "#0D9488",
    accentColor: "#F97316",
  },
  {
    name: "Café & Artesanal",
    primaryColor: "#2C1810",
    secondaryColor: "#B45309",
    accentColor: "#EA580C",
  },
  {
    name: "Boutique Moderna",
    primaryColor: "#1E1B4B",
    secondaryColor: "#0EA5E9",
    accentColor: "#F43F5E",
  },
  {
    name: "Mercado Fresco",
    primaryColor: "#064E3B",
    secondaryColor: "#10B981",
    accentColor: "#F59E0B",
  },
];

const SEGMENT_OPTIONS = [
  "Padaria & Confeitaria",
  "Restaurante & Lanchonete",
  "Moda & Acessórios",
  "Mercado & Hortifruti",
  "Beleza & Cosméticos",
  "Pet Shop",
  "Papelaria & Presentes",
  "Serviços Locais",
];

export const StoreSettingsView: React.FC<StoreSettingsViewProps> = ({
  activeStore,
  isNewMode,
  isDemoMode,
  onSaveStore,
  onCancelNew,
}) => {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [segment, setSegment] = useState("Padaria & Confeitaria");
  const [description, setDescription] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [address, setAddress] = useState("");
  const [openingHours, setOpeningHours] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [coverUrl, setCoverUrl] = useState(DEMO_COVER_URL);
  const [primaryColor, setPrimaryColor] = useState("#0B1F3A");
  const [secondaryColor, setSecondaryColor] = useState("#0D9488");
  const [accentColor, setAccentColor] = useState("#F97316");
  const [isPublished, setIsPublished] = useState(true);

  const [uploadingField, setUploadingField] = useState<"logo" | "cover" | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [slugStatus, setSlugStatus] = useState<
    "idle" | "checking" | "available" | "taken" | "invalid"
  >("idle");

  useEffect(() => {
    if (isNewMode || !activeStore) {
      setName("");
      setSlug("");
      setSlugTouched(false);
      setSegment("Padaria & Confeitaria");
      setDescription("");
      setWhatsapp("");
      setAddress("");
      setOpeningHours("Seg a Sáb: 09h às 19h");
      setLogoUrl("");
      setCoverUrl(DEMO_COVER_URL);
      setPrimaryColor("#0B1F3A");
      setSecondaryColor("#0D9488");
      setAccentColor("#F97316");
      setIsPublished(true);
    } else {
      setName(activeStore.name);
      setSlug(activeStore.slug);
      setSlugTouched(true);
      setSegment(activeStore.segment);
      setDescription(activeStore.description);
      setWhatsapp(activeStore.whatsapp);
      setAddress(activeStore.address);
      setOpeningHours(activeStore.openingHours);
      setLogoUrl(activeStore.logoUrl);
      setCoverUrl(activeStore.coverUrl);
      setPrimaryColor(activeStore.primaryColor);
      setSecondaryColor(activeStore.secondaryColor);
      setAccentColor(activeStore.accentColor);
      setIsPublished(activeStore.isPublished);
    }
    setError(null);
    setSavedNotice(false);
    setSlugStatus("idle");
  }, [activeStore, isNewMode]);

  useEffect(() => {
    const normalized = sanitizeSlug(slug);
    if (!normalized) {
      setSlugStatus("idle");
      return;
    }
    if (
      normalized.length < LIMITS.SLUG_MIN ||
      normalized.length > LIMITS.SLUG_MAX ||
      !PATTERNS.SLUG.test(normalized)
    ) {
      setSlugStatus("invalid");
      return;
    }
    if (isDemoMode) {
      setSlugStatus("available");
      return;
    }
    if (!isNewMode && activeStore && normalized === activeStore.slug) {
      setSlugStatus("available");
      return;
    }

    let cancelled = false;
    setSlugStatus("checking");
    const timer = setTimeout(async () => {
      try {
        const result = await checkSlugAvailability(
          normalized,
          isNewMode ? undefined : activeStore?.id
        );
        if (!cancelled) {
          setSlugStatus(result.available ? "available" : "taken");
        }
      } catch {
        if (!cancelled) {
          setSlugStatus("idle");
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [slug, isDemoMode, isNewMode, activeStore]);

  const handleNameChange = (val: string) => {
    setName(val);
    if (!slugTouched) {
      setSlug(sanitizeSlug(val));
    }
  };

  const handleFileUpload = async (
    folder: "logo" | "cover",
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploadingField(folder);

    try {
      // Demo mode or creating a new store (no storeId yet): store compressed data URL until saved
      if (isDemoMode || isNewMode || !activeStore) {
        const { dataUrl } = await compressImageToDataUrl(file, folder);
        if (folder === "logo") setLogoUrl(dataUrl);
        else setCoverUrl(dataUrl);
        return;
      }

      const refUrl = await uploadStoreAsset(activeStore.id, folder, file);
      if (folder === "logo") setLogoUrl(refUrl);
      else setCoverUrl(refUrl);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível enviar a imagem. Você também pode informar uma URL pública."
      );
    } finally {
      setUploadingField(null);
      e.target.value = "";
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(false);

    const payload: StoreInput = {
      name: name.trim(),
      slug: sanitizeSlug(slug || name),
      segment: segment.trim(),
      description: description.trim(),
      whatsapp: whatsapp.trim(),
      address: address.trim(),
      openingHours: openingHours.trim(),
      logoUrl: logoUrl.trim(),
      coverUrl: coverUrl.trim(),
      primaryColor,
      secondaryColor,
      accentColor,
      isPublished,
      isDemo: isNewMode ? false : Boolean(activeStore?.isDemo),
    };

    const validationError = validateStoreForm(payload, {
      allowDataUrl: isDemoMode || isNewMode || !activeStore,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    if (!isDemoMode && slugStatus === "taken") {
      setError(
        `O endereço "${payload.slug}" já está reservado por outra vitrine. Escolha outro identificador.`
      );
      return;
    }

    setSaving(true);
    try {
      await onSaveStore(payload, isNewMode || !activeStore);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar informações da loja.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A] tracking-tight">
            {isNewMode || !activeStore ? "Cadastrar Estabelecimento" : "Dados e Identidade da Loja"}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Personalize nome, logotipo, contato por WhatsApp e cores usadas na sua vitrine e nos banners.
          </p>
        </div>

        {isNewMode && onCancelNew && (
          <button
            type="button"
            onClick={onCancelNew}
            className="self-start px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            Cancelar
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Form Column */}
        <div className="lg:col-span-8 space-y-6">
          {error && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}
          {savedNotice && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center gap-2">
              <Check className="w-4 h-4" />
              <span>Informações da loja atualizadas com sucesso!</span>
            </div>
          )}

          {/* Basic Info */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <h2 className="font-display text-base font-bold text-[#0B1F3A]">
              Informações comerciais
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nome comercial *
                </label>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.STORE_NAME_MAX}
                  value={name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  placeholder="Ex: Empório Sabor da Serra"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Segmento *
                </label>
                <select
                  value={segment}
                  onChange={(e) => setSegment(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                >
                  {SEGMENT_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Identificador da vitrine (link) *
                </label>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.SLUG_MAX}
                  value={slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setSlug(sanitizeSlug(e.target.value));
                  }}
                  placeholder="emporio-sabor-serra"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                />
                <p className="text-[11px] text-slate-500 mt-1 truncate">
                  Link: /loja/{slug || "sua-loja"}
                </p>
                {!isDemoMode && slug && (
                  <div className="mt-1 text-[11px] font-medium flex items-center gap-1.5">
                    {slugStatus === "checking" && (
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        Verificando disponibilidade...
                      </span>
                    )}
                    {slugStatus === "available" && (
                      <span className="inline-flex items-center gap-1 text-[#0D9488]">
                        <Check className="w-3 h-3" />
                        Endereço exclusivo disponível
                      </span>
                    )}
                    {slugStatus === "taken" && (
                      <span className="inline-flex items-center gap-1 text-red-600">
                        <AlertCircle className="w-3 h-3" />
                        Endereço já reservado por outra loja
                      </span>
                    )}
                    {slugStatus === "invalid" && (
                      <span className="inline-flex items-center gap-1 text-amber-700">
                        <AlertCircle className="w-3 h-3" />
                        Use pelo menos 2 caracteres (letras minúsculas, números e hífen)
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  WhatsApp para pedidos *
                </label>
                <input
                  type="tel"
                  required
                  maxLength={LIMITS.WHATSAPP_MAX}
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="(11) 99999-8888"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Descrição da loja
              </label>
              <textarea
                rows={3}
                maxLength={LIMITS.STORE_DESC_MAX}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Conte em poucas linhas o que sua loja oferece e como atende na região."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Endereço completo
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.ADDRESS_MAX}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Rua, número, bairro e cidade"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Horários de atendimento
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.HOURS_MAX}
                  value={openingHours}
                  onChange={(e) => setOpeningHours(e.target.value)}
                  placeholder="Seg a Sáb: 08h às 19h"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                />
              </div>
            </div>
          </section>

          {/* Visual Identity & Media */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <h2 className="font-display text-base font-bold text-[#0B1F3A]">
              Logotipo, capa e cores da marca
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {/* Logo Upload */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">
                  Logotipo da loja
                </label>
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center shrink-0">
                    <SmartImage
                      src={logoUrl}
                      alt="Logotipo"
                      className="w-full h-full object-cover"
                      fallback={<StoreIcon className="w-7 h-7 text-slate-400" />}
                    />
                  </div>
                  <div className="flex-1 space-y-2">
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-300 hover:border-[#0B1F3A] text-xs font-semibold text-[#0B1F3A] cursor-pointer">
                      {uploadingField === "logo" ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>{uploadingField === "logo" ? "Enviando..." : "Enviar logo"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleFileUpload("logo", e)}
                        className="hidden"
                      />
                    </label>
                    {logoUrl && (
                      <button
                        type="button"
                        onClick={() => setLogoUrl("")}
                        className="block text-xs text-slate-500 hover:text-red-600 cursor-pointer"
                      >
                        Remover logotipo
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Cover Upload */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">
                  Banner de capa da vitrine
                </label>
                <div className="flex items-center gap-4">
                  <div className="w-24 h-16 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center shrink-0">
                    <SmartImage
                      src={coverUrl}
                      alt="Capa"
                      className="w-full h-full object-cover"
                      fallback={<ImagePlus className="w-6 h-6 text-slate-400" />}
                    />
                  </div>
                  <div className="flex-1 space-y-2">
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-300 hover:border-[#0B1F3A] text-xs font-semibold text-[#0B1F3A] cursor-pointer">
                      {uploadingField === "cover" ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>{uploadingField === "cover" ? "Enviando..." : "Enviar capa"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleFileUpload("cover", e)}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              </div>
            </div>

            {/* Brand Colors */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <label className="text-xs font-semibold text-slate-700">
                  Paleta de cores da identidade visual
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => {
                        setPrimaryColor(preset.primaryColor);
                        setSecondaryColor(preset.secondaryColor);
                        setAccentColor(preset.accentColor);
                      }}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 hover:border-slate-400 text-[11px] font-medium text-slate-700 bg-slate-50 cursor-pointer"
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-[#0B1F3A]">Cor principal</div>
                    <div className="text-[11px] font-mono text-slate-500">{primaryColor}</div>
                  </div>
                  <input
                    type="color"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="w-9 h-9 rounded-lg border-0 cursor-pointer"
                    aria-label="Cor principal"
                  />
                </div>

                <div className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-[#0B1F3A]">Cor secundária</div>
                    <div className="text-[11px] font-mono text-slate-500">{secondaryColor}</div>
                  </div>
                  <input
                    type="color"
                    value={secondaryColor}
                    onChange={(e) => setSecondaryColor(e.target.value)}
                    className="w-9 h-9 rounded-lg border-0 cursor-pointer"
                    aria-label="Cor secundária"
                  />
                </div>

                <div className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-[#0B1F3A]">Cor de destaque</div>
                    <div className="text-[11px] font-mono text-slate-500">{accentColor}</div>
                  </div>
                  <input
                    type="color"
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                    className="w-9 h-9 rounded-lg border-0 cursor-pointer"
                    aria-label="Cor de destaque"
                  />
                </div>
              </div>
            </div>

            <label className="flex items-center justify-between p-4 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
              <div>
                <div className="text-sm font-semibold text-[#0B1F3A]">
                  Publicar vitrine digital
                </div>
                <div className="text-xs text-slate-500">
                  Quando ativada, clientes com o link podem visualizar seus produtos e fazer pedidos no WhatsApp.
                </div>
              </div>
              <input
                type="checkbox"
                checked={isPublished}
                onChange={(e) => setIsPublished(e.target.checked)}
                className="w-5 h-5 accent-[#0D9488]"
              />
            </label>
          </section>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving || uploadingField !== null}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>
                {saving
                  ? "Salvando..."
                  : isNewMode || !activeStore
                    ? "Criar estabelecimento"
                    : "Salvar alterações"}
              </span>
            </button>
          </div>
        </div>

        {/* Right Live Preview Column */}
        <div className="lg:col-span-4">
          <div className="sticky top-6 bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 text-xs font-semibold text-slate-600">
              Pré-visualização da identidade na vitrine
            </div>

            <div className="relative h-32 bg-slate-200">
              <SmartImage
                src={coverUrl}
                alt="Capa da loja"
                className="w-full h-full object-cover"
              />
              <div
                className="absolute inset-0 opacity-65"
                style={{ backgroundColor: primaryColor }}
              />
            </div>

            <div className="p-5 -mt-8 relative">
              <div className="w-16 h-16 rounded-2xl bg-white border-2 border-white shadow-sm overflow-hidden flex items-center justify-center mb-3">
                <SmartImage
                  src={logoUrl}
                  alt="Logo preview"
                  className="w-full h-full object-cover"
                  fallback={
                    <div
                      className="w-full h-full flex items-center justify-center text-white font-display font-bold text-xl"
                      style={{ backgroundColor: secondaryColor }}
                    >
                      {(name || "VL").slice(0, 2).toUpperCase()}
                    </div>
                  }
                />
              </div>

              <h3 className="font-display text-lg font-bold text-[#0B1F3A]">
                {name || "Nome da sua loja"}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">{segment}</p>
              <p className="text-xs text-slate-600 mt-3 line-clamp-3">
                {description || "A descrição comercial do seu estabelecimento aparecerá aqui para seus clientes."}
              </p>

              <div className="mt-4 pt-4 border-t border-slate-100 space-y-1.5 text-xs text-slate-600">
                <div>WhatsApp: {whatsapp || "(00) 00000-0000"}</div>
                <div>Horário: {openingHours || "Seg a Sáb: 08h às 19h"}</div>
              </div>

              <button
                type="button"
                disabled
                className="mt-4 w-full py-2.5 rounded-xl text-white text-xs font-semibold"
                style={{ backgroundColor: accentColor }}
              >
                Botão de Pedido no WhatsApp
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};
