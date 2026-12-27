import { useCallback, useEffect, useState } from "react";
import { onAuthStateChanged, signInWithPopup, signOut, User } from "firebase/auth";
import { DocumentData, QueryDocumentSnapshot } from "firebase/firestore";
import { AppShell } from "./components/AppShell";
import { BannerDraftPrefill, BannerStudioView } from "./components/BannerStudioView";
import { DashboardView } from "./components/DashboardView";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { LandingPage } from "./components/LandingPage";
import { MarketingAssistantView } from "./components/MarketingAssistantView";
import { ProductsView } from "./components/ProductsView";
import { PublicStorefrontView } from "./components/PublicStorefrontView";
import { StoreSettingsView } from "./components/StoreSettingsView";
import { DEMO_BANNERS, DEMO_PRODUCTS, DEMO_STORE } from "./lib/demoData";
import { auth, googleProvider } from "./lib/firebase";
import { deleteStoreMediaByRef, saveDataUrlToStoreMedia } from "./lib/storage";
import { PATTERNS } from "./lib/validation";
import {
  BANNERS_PAGE_SIZE,
  createBanner,
  createProduct,
  createStore,
  deleteBanner,
  deleteProduct,
  ensureUserProfile,
  getBannerCount,
  getProductCount,
  getPublicStoreBySlugOrId,
  getStoreVisitCount,
  listBannersPage,
  listOwnerStores,
  listProductsPage,
  PRODUCTS_PAGE_SIZE,
  seedDemoStoreForUser,
  updateActiveStorePreference,
  updateProduct,
  updateStore,
} from "./services/firestoreService";
import {
  AppSection,
  BannerInput,
  BannerRecord,
  Product,
  ProductInput,
  Store,
  StoreInput,
  UserProfile,
} from "./types";

function getPublicSlugFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  const querySlug = params.get("loja") || params.get("vitrine");
  if (querySlug) return querySlug.trim();
  const pathMatch = window.location.pathname.match(/^\/loja\/([^/]+)\/?$/);
  return pathMatch ? decodeURIComponent(pathMatch[1]) : null;
}

function mergeById<T extends { id: string }>(existing: T[], incoming: T[]): T[] {
  const seen = new Set(existing.map((item) => item.id));
  const merged = [...existing];
  for (const item of incoming) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged;
}

function MainApp() {
  const [publicSlug, setPublicSlug] = useState<string | null>(() => getPublicSlugFromUrl());
  const [publicStore, setPublicStore] = useState<Store | null>(null);
  const [publicProducts, setPublicProducts] = useState<Product[]>([]);
  const [publicProductsCursor, setPublicProductsCursor] =
    useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMorePublicProducts, setHasMorePublicProducts] = useState(false);
  const [loadingMorePublicProducts, setLoadingMorePublicProducts] = useState(false);
  const [loadingPublic, setLoadingPublic] = useState(false);
  const [publicNotFound, setPublicNotFound] = useState(false);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [isDemoMode, setIsDemoMode] = useState(false);
  const [activeSection, setActiveSection] = useState<AppSection>("dashboard");
  const [newStoreMode, setNewStoreMode] = useState(false);

  const [stores, setStores] = useState<Store[]>([]);
  const [activeStoreId, setActiveStoreId] = useState<string>("");

  const [products, setProducts] = useState<Product[]>([]);
  const [productsCursor, setProductsCursor] =
    useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMoreProducts, setHasMoreProducts] = useState(false);
  const [loadingMoreProducts, setLoadingMoreProducts] = useState(false);
  const [totalProductCount, setTotalProductCount] = useState<number>(0);

  const [banners, setBanners] = useState<BannerRecord[]>([]);
  const [bannersCursor, setBannersCursor] =
    useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMoreBanners, setHasMoreBanners] = useState(false);
  const [loadingMoreBanners, setLoadingMoreBanners] = useState(false);
  const [totalBannerCount, setTotalBannerCount] = useState<number>(0);

  const [visitCount, setVisitCount] = useState<number>(0);
  const [loadingData, setLoadingData] = useState(false);

  const [bannerPrefill, setBannerPrefill] = useState<BannerDraftPrefill | null>(null);

  const activeStore = stores.find((s) => s.id === activeStoreId) || stores[0] || null;

  // Keep publicSlug synchronized with browser back/forward navigation
  useEffect(() => {
    const handlePopState = () => {
      setPublicSlug(getPublicSlugFromUrl());
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Load standalone public storefront when /loja/:slug or ?loja=... is in URL
  useEffect(() => {
    if (!publicSlug) return;
    let cancelled = false;

    async function loadPublic() {
      setLoadingPublic(true);
      setPublicNotFound(false);
      setPublicProductsCursor(null);
      setHasMorePublicProducts(false);
      try {
        if (publicSlug === DEMO_STORE.slug || publicSlug === DEMO_STORE.id) {
          if (!cancelled) {
            setPublicStore(DEMO_STORE);
            setPublicProducts(DEMO_PRODUCTS);
          }
          return;
        }
        const found = await getPublicStoreBySlugOrId(publicSlug!);
        if (!found) {
          if (!cancelled) setPublicNotFound(true);
          return;
        }
        const prodsPage = await listProductsPage(found.id, { pageSize: PRODUCTS_PAGE_SIZE });
        if (!cancelled) {
          setPublicStore(found);
          setPublicProducts(prodsPage.items);
          setPublicProductsCursor(prodsPage.nextCursor);
          setHasMorePublicProducts(prodsPage.hasMore);
        }
      } catch {
        if (!cancelled) setPublicNotFound(true);
      } finally {
        if (!cancelled) setLoadingPublic(false);
      }
    }

    loadPublic();
    return () => {
      cancelled = true;
    };
  }, [publicSlug]);

  const handleLoadMorePublicProducts = useCallback(async () => {
    if (!publicStore || publicStore.id.startsWith("demo-")) return;
    if (!hasMorePublicProducts || loadingMorePublicProducts || !publicProductsCursor) return;
    setLoadingMorePublicProducts(true);
    try {
      const nextPage = await listProductsPage(publicStore.id, {
        pageSize: PRODUCTS_PAGE_SIZE,
        cursor: publicProductsCursor,
      });
      setPublicProducts((prev) => mergeById(prev, nextPage.items));
      setPublicProductsCursor(nextPage.nextCursor);
      setHasMorePublicProducts(nextPage.hasMore);
    } finally {
      setLoadingMorePublicProducts(false);
    }
  }, [publicStore, hasMorePublicProducts, loadingMorePublicProducts, publicProductsCursor]);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        setIsDemoMode(false);
        setLoadingData(true);
        try {
          const userProf = await ensureUserProfile(firebaseUser);
          setProfile(userProf);
          const userStores = await listOwnerStores(firebaseUser.uid);
          setStores(userStores);
          const preferred =
            userStores.find((s) => s.id === userProf.activeStoreId)?.id ||
            userStores[0]?.id ||
            "";
          setActiveStoreId(preferred);
        } finally {
          setLoadingData(false);
        }
      } else {
        setProfile(null);
        setStores([]);
        setActiveStoreId("");
        setProducts([]);
        setProductsCursor(null);
        setHasMoreProducts(false);
        setTotalProductCount(0);
        setBanners([]);
        setBannersCursor(null);
        setHasMoreBanners(false);
        setTotalBannerCount(0);
        setVisitCount(0);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Load first page of store subcollections + server counts when switching activeStoreId
  const loadActiveStoreDetails = useCallback(async (storeId: string) => {
    if (!storeId || storeId.startsWith("demo-")) return;
    setLoadingData(true);
    try {
      const [prodsPage, bannsPage, prodTotal, bannTotal, visits] = await Promise.all([
        listProductsPage(storeId, { pageSize: PRODUCTS_PAGE_SIZE }),
        listBannersPage(storeId, { pageSize: BANNERS_PAGE_SIZE }),
        getProductCount(storeId),
        getBannerCount(storeId),
        getStoreVisitCount(storeId),
      ]);
      setProducts(prodsPage.items);
      setProductsCursor(prodsPage.nextCursor);
      setHasMoreProducts(prodsPage.hasMore);
      setTotalProductCount(prodTotal);

      setBanners(bannsPage.items);
      setBannersCursor(bannsPage.nextCursor);
      setHasMoreBanners(bannsPage.hasMore);
      setTotalBannerCount(bannTotal);

      setVisitCount(visits);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (user && activeStoreId && !isDemoMode) {
      loadActiveStoreDetails(activeStoreId);
    }
  }, [user, activeStoreId, isDemoMode, loadActiveStoreDetails]);

  const handleLoadMoreProducts = useCallback(async () => {
    if (!activeStore || isDemoMode) return;
    if (!hasMoreProducts || loadingMoreProducts || !productsCursor) return;
    setLoadingMoreProducts(true);
    try {
      const nextPage = await listProductsPage(activeStore.id, {
        pageSize: PRODUCTS_PAGE_SIZE,
        cursor: productsCursor,
      });
      setProducts((prev) => mergeById(prev, nextPage.items));
      setProductsCursor(nextPage.nextCursor);
      setHasMoreProducts(nextPage.hasMore);
    } finally {
      setLoadingMoreProducts(false);
    }
  }, [activeStore, isDemoMode, hasMoreProducts, loadingMoreProducts, productsCursor]);

  const handleLoadMoreBanners = useCallback(async () => {
    if (!activeStore || isDemoMode) return;
    if (!hasMoreBanners || loadingMoreBanners || !bannersCursor) return;
    setLoadingMoreBanners(true);
    try {
      const nextPage = await listBannersPage(activeStore.id, {
        pageSize: BANNERS_PAGE_SIZE,
        cursor: bannersCursor,
      });
      setBanners((prev) => mergeById(prev, nextPage.items));
      setBannersCursor(nextPage.nextCursor);
      setHasMoreBanners(nextPage.hasMore);
    } finally {
      setLoadingMoreBanners(false);
    }
  }, [activeStore, isDemoMode, hasMoreBanners, loadingMoreBanners, bannersCursor]);

  const handleSignIn = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      setPublicSlug(null);
      window.history.replaceState({}, "", "/");
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? "Não foi possível concluir o login com Google. Verifique se pop-ups estão permitidos."
          : "Erro ao entrar."
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setIsDemoMode(false);
    setActiveSection("dashboard");
  };

  const enterDemoWorkspace = () => {
    setIsDemoMode(true);
    setStores([DEMO_STORE]);
    setActiveStoreId(DEMO_STORE.id);
    setProducts(DEMO_PRODUCTS);
    setProductsCursor(null);
    setHasMoreProducts(false);
    setTotalProductCount(DEMO_PRODUCTS.length);
    setBanners(DEMO_BANNERS);
    setBannersCursor(null);
    setHasMoreBanners(false);
    setTotalBannerCount(DEMO_BANNERS.length);
    setVisitCount(128);
    setActiveSection("dashboard");
    setNewStoreMode(false);
  };

  const openDemoPublicStorefront = () => {
    setPublicStore(DEMO_STORE);
    setPublicProducts(DEMO_PRODUCTS);
    setHasMorePublicProducts(false);
    setPublicProductsCursor(null);
    setPublicSlug(DEMO_STORE.slug);
    window.history.pushState({}, "", `/loja/${encodeURIComponent(DEMO_STORE.slug)}`);
  };

  const handleSelectStore = async (storeId: string) => {
    setActiveStoreId(storeId);
    setNewStoreMode(false);
    if (user && !isDemoMode) {
      await updateActiveStorePreference(user.uid, storeId);
    }
  };

  const handleSaveStore = async (input: StoreInput, createNew: boolean) => {
    if (isDemoMode) {
      if (createNew) {
        const demoNew: Store = {
          ...input,
          id: `demo-${Date.now()}`,
          ownerId: "demo-owner",
        };
        setStores((prev) => [...prev, demoNew]);
        setActiveStoreId(demoNew.id);
      } else if (activeStore) {
        const updated: Store = { ...activeStore, ...input };
        setStores((prev) => prev.map((s) => (s.id === activeStore.id ? updated : s)));
      }
      setNewStoreMode(false);
      return;
    }

    if (!user) return;
    if (createNew || !activeStore) {
      const stagedLogo = PATTERNS.DATA_IMAGE_URL.test(input.logoUrl) ? input.logoUrl : "";
      const stagedCover = PATTERNS.DATA_IMAGE_URL.test(input.coverUrl) ? input.coverUrl : "";

      const baseInput: StoreInput = {
        ...input,
        logoUrl: stagedLogo ? "" : input.logoUrl,
        coverUrl: stagedCover ? "" : input.coverUrl,
      };
      const created = await createStore(user.uid, baseInput);

      let finalLogo = baseInput.logoUrl;
      let finalCover = baseInput.coverUrl;
      if (stagedLogo) {
        finalLogo = await saveDataUrlToStoreMedia(created.id, "logo", stagedLogo);
      }
      if (stagedCover) {
        finalCover = await saveDataUrlToStoreMedia(created.id, "cover", stagedCover);
      }
      if (stagedLogo || stagedCover) {
        await updateStore(created.id, {
          ...baseInput,
          slug: created.slug,
          logoUrl: finalLogo,
          coverUrl: finalCover,
        });
      }

      const finalStore: Store = { ...created, logoUrl: finalLogo, coverUrl: finalCover };
      setStores((prev) => [...prev, finalStore]);
      setActiveStoreId(finalStore.id);
      await updateActiveStorePreference(user.uid, finalStore.id);
      setProducts([]);
      setProductsCursor(null);
      setHasMoreProducts(false);
      setTotalProductCount(0);
      setBanners([]);
      setBannersCursor(null);
      setHasMoreBanners(false);
      setTotalBannerCount(0);
      setVisitCount(0);
      setNewStoreMode(false);
      setActiveSection("dashboard");
    } else {
      await updateStore(activeStore.id, input);
      setStores((prev) =>
        prev.map((s) => (s.id === activeStore.id ? { ...s, ...input } : s))
      );
    }
  };

  const handleSeedDemoStore = async () => {
    if (!user) return;
    const created = await seedDemoStoreForUser(user.uid);
    setStores((prev) => [...prev, created]);
    setActiveStoreId(created.id);
    await updateActiveStorePreference(user.uid, created.id);
    await loadActiveStoreDetails(created.id);
  };

  const handleCreateProduct = async (input: ProductInput) => {
    if (!activeStore) return;
    if (isDemoMode) {
      const newProd: Product = {
        ...input,
        id: `demo-prod-${Date.now()}`,
        storeId: activeStore.id,
        ownerId: "demo-owner",
      };
      setProducts((prev) => [newProd, ...prev]);
      setTotalProductCount((prev) => prev + 1);
      return;
    }
    if (!user) return;
    const created = await createProduct(activeStore.id, user.uid, input);
    setProducts((prev) => [created, ...prev]);
    setTotalProductCount((prev) => prev + 1);
  };

  const handleUpdateProduct = async (productId: string, input: ProductInput) => {
    if (!activeStore) return;
    if (isDemoMode) {
      setProducts((prev) =>
        prev.map((p) => (p.id === productId ? { ...p, ...input } : p))
      );
      return;
    }
    await updateProduct(activeStore.id, productId, input);
    setProducts((prev) =>
      prev.map((p) => (p.id === productId ? { ...p, ...input } : p))
    );
  };

  const handleDeleteProduct = async (productId: string) => {
    if (!activeStore) return;
    const target = products.find((p) => p.id === productId);
    if (isDemoMode) {
      setProducts((prev) => prev.filter((p) => p.id !== productId));
      setTotalProductCount((prev) => Math.max(0, prev - 1));
      return;
    }
    await deleteProduct(activeStore.id, productId);
    const stillUsedByBanner = (url: string) =>
      banners.some(
        (b) => b.productImageUrl === url || (b.itemsJson && b.itemsJson.includes(url))
      );
    if (target?.imageUrl && !stillUsedByBanner(target.imageUrl)) {
      await deleteStoreMediaByRef(target.imageUrl);
    }
    if (target?.processedImageUrl && !stillUsedByBanner(target.processedImageUrl)) {
      await deleteStoreMediaByRef(target.processedImageUrl);
    }
    setProducts((prev) => prev.filter((p) => p.id !== productId));
    setTotalProductCount((prev) => Math.max(0, prev - 1));
  };

  const handleSaveBanner = async (input: BannerInput) => {
    if (!activeStore) return;
    if (isDemoMode) {
      const newBanner: BannerRecord = {
        ...input,
        id: `demo-banner-${Date.now()}`,
        storeId: activeStore.id,
        ownerId: "demo-owner",
      };
      setBanners((prev) => [newBanner, ...prev]);
      setTotalBannerCount((prev) => prev + 1);
      return;
    }
    if (!user) return;
    const created = await createBanner(activeStore.id, user.uid, input);
    setBanners((prev) => [created, ...prev]);
    setTotalBannerCount((prev) => prev + 1);
  };

  const handleDeleteBanner = async (bannerId: string) => {
    if (!activeStore) return;
    if (isDemoMode) {
      setBanners((prev) => prev.filter((b) => b.id !== bannerId));
      setTotalBannerCount((prev) => Math.max(0, prev - 1));
      return;
    }
    await deleteBanner(activeStore.id, bannerId);
    setBanners((prev) => prev.filter((b) => b.id !== bannerId));
    setTotalBannerCount((prev) => Math.max(0, prev - 1));
  };

  const handleOpenPublicStorefront = () => {
    if (!activeStore) return;
    setActiveSection("storefront");
  };

  // 1. Standalone Public Storefront Route (/loja/:slug or ?loja=...)
  if (publicSlug) {
    if (loadingPublic) {
      return (
        <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6 text-sm text-slate-600">
          Carregando vitrine digital...
        </div>
      );
    }
    if (publicNotFound || !publicStore) {
      return (
        <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-md w-full text-center">
            <h1 className="font-display text-xl font-bold text-[#0B1F3A] mb-2">
              Vitrine não encontrada
            </h1>
            <p className="text-sm text-slate-600 mb-6">
              Este estabelecimento não está publicado ou o endereço informado não existe.
            </p>
            <button
              type="button"
              onClick={() => {
                setPublicSlug(null);
                window.history.pushState({}, "", "/");
              }}
              className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold cursor-pointer"
            >
              Ir para VITRINE LOCAL
            </button>
          </div>
        </div>
      );
    }
    return (
      <PublicStorefrontView
        store={publicStore}
        products={publicProducts}
        hasMoreProducts={hasMorePublicProducts}
        loadingMoreProducts={loadingMorePublicProducts}
        onLoadMoreProducts={handleLoadMorePublicProducts}
        isStandalonePublic
        onBackToDashboard={() => {
          setPublicSlug(null);
          window.history.pushState({}, "", "/");
        }}
      />
    );
  }

  // 2. Auth readiness gate
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="font-display text-lg font-extrabold text-[#0B1F3A]">
            VITRINE LOCAL
          </div>
          <div className="text-xs text-slate-500">Carregando sua conta...</div>
        </div>
      </div>
    );
  }

  // 3. Landing Page when unauthenticated and not in Demo Mode
  if (!user && !isDemoMode) {
    return (
      <LandingPage
        onSignIn={handleSignIn}
        onEnterDemo={enterDemoWorkspace}
        onOpenDemoStorefront={openDemoPublicStorefront}
        authLoading={authLoading}
        authError={authError}
      />
    );
  }

  // 4. In-App Public Storefront Preview
  if (activeSection === "storefront" && activeStore) {
    return (
      <PublicStorefrontView
        store={activeStore}
        products={products}
        hasMoreProducts={!isDemoMode && hasMoreProducts}
        loadingMoreProducts={loadingMoreProducts}
        onLoadMoreProducts={handleLoadMoreProducts}
        onBackToDashboard={() => setActiveSection("dashboard")}
      />
    );
  }

  // 5. Authenticated / Demo SaaS Workspace
  return (
    <AppShell
      user={user}
      profile={profile}
      isDemoMode={isDemoMode}
      stores={stores}
      activeStore={activeStore}
      activeSection={activeSection}
      onSelectSection={(section) => {
        setNewStoreMode(false);
        setActiveSection(section);
      }}
      onSelectStore={handleSelectStore}
      onNewStore={() => {
        setNewStoreMode(true);
        setActiveSection("store");
      }}
      onOpenPublicStorefront={handleOpenPublicStorefront}
      onSignIn={handleSignIn}
      onSignOut={handleSignOut}
    >
      {activeSection === "dashboard" && (
        <DashboardView
          userName={user?.displayName || (isDemoMode ? "Visitante" : "Comerciante")}
          isDemoMode={isDemoMode}
          activeStore={activeStore}
          products={products}
          banners={banners}
          totalProductCount={totalProductCount}
          totalBannerCount={totalBannerCount}
          visitCount={visitCount}
          loadingData={loadingData}
          onNavigate={(section) => setActiveSection(section)}
          onCreateFirstStore={() => {
            setNewStoreMode(true);
            setActiveSection("store");
          }}
          onSeedDemoStore={handleSeedDemoStore}
          onOpenPublicStorefront={handleOpenPublicStorefront}
        />
      )}

      {activeSection === "store" && (
        <StoreSettingsView
          activeStore={activeStore}
          isNewMode={newStoreMode}
          isDemoMode={isDemoMode}
          onSaveStore={handleSaveStore}
          onCancelNew={() => {
            setNewStoreMode(false);
            setActiveSection("dashboard");
          }}
        />
      )}

      {activeSection === "products" && (
        <ProductsView
          activeStore={activeStore}
          products={products}
          totalProductCount={totalProductCount}
          hasMoreProducts={!isDemoMode && hasMoreProducts}
          loadingMoreProducts={loadingMoreProducts}
          onLoadMoreProducts={handleLoadMoreProducts}
          isDemoMode={isDemoMode}
          onCreateProduct={handleCreateProduct}
          onUpdateProduct={handleUpdateProduct}
          onDeleteProduct={handleDeleteProduct}
          onCreateBannerForProduct={(prod) => {
            setBannerPrefill({ productId: prod.id });
            setActiveSection("banners");
          }}
          onGoToStoreSetup={() => setActiveSection("store")}
        />
      )}

      {activeSection === "banners" && (
        <BannerStudioView
          activeStore={activeStore}
          products={products}
          banners={banners}
          totalBannerCount={totalBannerCount}
          hasMoreBanners={!isDemoMode && hasMoreBanners}
          loadingMoreBanners={loadingMoreBanners}
          onLoadMoreBanners={handleLoadMoreBanners}
          hasMoreProducts={!isDemoMode && hasMoreProducts}
          loadingMoreProducts={loadingMoreProducts}
          onLoadMoreProducts={handleLoadMoreProducts}
          isDemoMode={isDemoMode}
          prefill={bannerPrefill}
          onSaveBanner={handleSaveBanner}
          onDeleteBanner={handleDeleteBanner}
          onUpdateProduct={handleUpdateProduct}
          onGoToStoreSetup={() => setActiveSection("store")}
        />
      )}

      {activeSection === "marketing" && (
        <MarketingAssistantView
          activeStore={activeStore}
          products={products}
          onApplyToBannerStudio={(prefill) => {
            setBannerPrefill(prefill);
            setActiveSection("banners");
          }}
          onGoToStoreSetup={() => setActiveSection("store")}
        />
      )}

      {activeSection === "storefront" && !activeStore && (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-xl mx-auto">
          <h2 className="font-display text-xl font-bold text-[#0B1F3A] mb-2">
            Nenhuma loja selecionada
          </h2>
          <p className="text-sm text-slate-600 mb-5">
            Cadastre sua loja para visualizar a página pública da Vitrine Digital.
          </p>
          <button
            type="button"
            onClick={() => setActiveSection("store")}
            className="px-5 py-2.5 rounded-xl bg-[#EA580C] text-white text-sm font-semibold cursor-pointer"
          >
            Cadastrar Minha Loja
          </button>
        </div>
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
