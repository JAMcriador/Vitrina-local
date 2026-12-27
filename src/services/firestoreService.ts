import {
  collection,
  deleteDoc,
  doc,
  documentId,
  DocumentData,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  QueryDocumentSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { User } from "firebase/auth";
import { db, handleFirestoreError, OperationType } from "../lib/firebase";
import { DEMO_PRODUCTS, DEMO_STORE } from "../lib/demoData";
import { LIMITS, PATTERNS, sanitizeSlug } from "../lib/validation";
import {
  BannerInput,
  BannerRecord,
  Product,
  ProductInput,
  Store,
  StoreInput,
  UserProfile,
} from "../types";

export const PRODUCTS_PAGE_SIZE = 24;
export const BANNERS_PAGE_SIZE = 18;

export interface PaginatedResult<T> {
  items: T[];
  nextCursor: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}

export class SlugUnavailableError extends Error {
  constructor(slug: string) {
    super(
      `O endereço "${slug}" já está em uso por outra vitrine. Escolha outro identificador exclusivo.`
    );
    this.name = "SlugUnavailableError";
  }
}

export async function checkSlugAvailability(
  rawSlug: string,
  excludeStoreId?: string
): Promise<{ available: boolean; normalized: string }> {
  const normalized = sanitizeSlug(rawSlug);
  if (
    !normalized ||
    normalized.length < LIMITS.SLUG_MIN ||
    normalized.length > LIMITS.SLUG_MAX ||
    !PATTERNS.SLUG.test(normalized)
  ) {
    return { available: false, normalized };
  }

  try {
    const slugSnap = await getDoc(doc(db, "slugs", normalized));
    if (slugSnap.exists()) {
      const data = slugSnap.data() as { storeId?: string };
      return {
        available: Boolean(excludeStoreId && data.storeId === excludeStoreId),
        normalized,
      };
    }

    // Legacy safety check: also verify whether an older published store already uses this slug
    const legacyQ = query(
      collection(db, "stores"),
      where("isPublished", "==", true),
      where("slug", "==", normalized),
      limit(1)
    );
    const legacySnap = await getDocs(legacyQ);
    if (!legacySnap.empty) {
      const legacyId = legacySnap.docs[0].id;
      return {
        available: Boolean(excludeStoreId && legacyId === excludeStoreId),
        normalized,
      };
    }

    return { available: true, normalized };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `slugs/${normalized}`);
  }
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  try {
    const userRef = doc(db, "users", user.uid);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const newProfile: UserProfile = {
      uid: user.uid,
      displayName: (user.displayName || user.email?.split("@")[0] || "Comerciante").slice(0, 100),
      email: (user.email || "").slice(0, 160),
      activeStoreId: "",
      planTier: "free",
      subscriptionStatus: "active",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(userRef, newProfile);
    return newProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateActiveStorePreference(userId: string, storeId: string): Promise<void> {
  const path = `users/${userId}`;
  try {
    await updateDoc(doc(db, "users", userId), {
      activeStoreId: storeId.slice(0, LIMITS.ID_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listOwnerStores(ownerId: string): Promise<Store[]> {
  const path = "stores";
  try {
    const q = query(
      collection(db, "stores"),
      where("ownerId", "==", ownerId),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Store, "id">) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getPublicStoreBySlugOrId(slugOrId: string): Promise<Store | null> {
  const trimmed = slugOrId.trim();
  if (!trimmed) return null;
  const normalizedSlug = trimmed.toLowerCase();

  try {
    // 1. Primary path: resolve via global unique /slugs/{slug} reservation
    if (PATTERNS.SLUG.test(normalizedSlug) && normalizedSlug.length >= LIMITS.SLUG_MIN && normalizedSlug.length <= LIMITS.SLUG_MAX) {
      const slugSnap = await getDoc(doc(db, "slugs", normalizedSlug));
      if (slugSnap.exists()) {
        const reservedStoreId = String(slugSnap.data()?.storeId || "");
        if (reservedStoreId && PATTERNS.ID.test(reservedStoreId)) {
          const storeSnap = await getDoc(doc(db, "stores", reservedStoreId));
          if (storeSnap.exists()) {
            const data = storeSnap.data() as Omit<Store, "id">;
            if (data.isPublished) {
              return { id: storeSnap.id, ...data };
            }
            return null;
          }
        }
      }
    }

    // 2. Direct document ID fallback (unique storeId link)
    if (PATTERNS.ID.test(trimmed) && trimmed.length <= LIMITS.ID_MAX) {
      try {
        const directSnap = await getDoc(doc(db, "stores", trimmed));
        if (directSnap.exists()) {
          const data = directSnap.data() as Omit<Store, "id">;
          if (data.isPublished) {
            return { id: directSnap.id, ...data };
          }
        }
      } catch {
        // Unpublished store direct get returns PERMISSION_DENIED; fall through to slug lookup
      }
    }

    // 3. Legacy fallback for stores created before /slugs/{slug} reservation existed
    const q = query(
      collection(db, "stores"),
      where("isPublished", "==", true),
      where("slug", "==", normalizedSlug),
      limit(1)
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0];
    return { id: d.id, ...(d.data() as Omit<Store, "id">) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `stores/${trimmed}`);
  }
}

export async function createStore(ownerId: string, input: StoreInput): Promise<Store> {
  const newRef = doc(collection(db, "stores"));
  const slug = sanitizeSlug(input.slug || input.name) || `loja-${newRef.id.slice(0, 6).toLowerCase()}`;
  const path = `stores/${newRef.id}`;

  const payload = {
    ownerId,
    name: input.name.trim().slice(0, LIMITS.STORE_NAME_MAX),
    slug,
    segment: input.segment.trim().slice(0, LIMITS.SEGMENT_MAX),
    description: input.description.trim().slice(0, LIMITS.STORE_DESC_MAX),
    whatsapp: input.whatsapp.trim().slice(0, LIMITS.WHATSAPP_MAX),
    address: input.address.trim().slice(0, LIMITS.ADDRESS_MAX),
    openingHours: input.openingHours.trim().slice(0, LIMITS.HOURS_MAX),
    logoUrl: input.logoUrl.trim().slice(0, LIMITS.URL_MAX),
    coverUrl: input.coverUrl.trim().slice(0, LIMITS.URL_MAX),
    primaryColor: input.primaryColor,
    secondaryColor: input.secondaryColor,
    accentColor: input.accentColor,
    isPublished: Boolean(input.isPublished),
    isDemo: Boolean(input.isDemo),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const slugRef = doc(db, "slugs", slug);
    await runTransaction(db, async (tx) => {
      const existingSlug = await tx.get(slugRef);
      if (existingSlug.exists()) {
        throw new SlugUnavailableError(slug);
      }

      tx.set(slugRef, {
        slug,
        storeId: newRef.id,
        ownerId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.set(newRef, payload);
    });

    return { id: newRef.id, ...payload };
  } catch (error) {
    if (error instanceof SlugUnavailableError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateStore(storeId: string, input: StoreInput): Promise<void> {
  const path = `stores/${storeId}`;
  const nextSlug =
    sanitizeSlug(input.slug || input.name) || `loja-${storeId.slice(0, 6).toLowerCase()}`;

  const baseFields = {
    name: input.name.trim().slice(0, LIMITS.STORE_NAME_MAX),
    segment: input.segment.trim().slice(0, LIMITS.SEGMENT_MAX),
    description: input.description.trim().slice(0, LIMITS.STORE_DESC_MAX),
    whatsapp: input.whatsapp.trim().slice(0, LIMITS.WHATSAPP_MAX),
    address: input.address.trim().slice(0, LIMITS.ADDRESS_MAX),
    openingHours: input.openingHours.trim().slice(0, LIMITS.HOURS_MAX),
    logoUrl: input.logoUrl.trim().slice(0, LIMITS.URL_MAX),
    coverUrl: input.coverUrl.trim().slice(0, LIMITS.URL_MAX),
    primaryColor: input.primaryColor,
    secondaryColor: input.secondaryColor,
    accentColor: input.accentColor,
    isPublished: Boolean(input.isPublished),
    isDemo: Boolean(input.isDemo),
    updatedAt: serverTimestamp(),
  };

  try {
    const storeRef = doc(db, "stores", storeId);

    await runTransaction(db, async (tx) => {
      const storeSnap = await tx.get(storeRef);
      if (!storeSnap.exists()) {
        throw new Error("Loja não encontrada.");
      }

      const currentStore = storeSnap.data() as Store;
      const previousSlug = String(currentStore.slug || "");

      if (nextSlug === previousSlug) {
        // Also ensure legacy stores created before /slugs/{slug} lazily claim their own reservation if free
        const currentSlugRef = doc(db, "slugs", nextSlug);
        const currentSlugSnap = await tx.get(currentSlugRef);
        if (!currentSlugSnap.exists()) {
          tx.set(currentSlugRef, {
            slug: nextSlug,
            storeId,
            ownerId: currentStore.ownerId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        tx.update(storeRef, baseFields);
        return;
      }

      const nextSlugRef = doc(db, "slugs", nextSlug);
      const nextSlugSnap = await tx.get(nextSlugRef);
      if (nextSlugSnap.exists() && nextSlugSnap.data()?.storeId !== storeId) {
        throw new SlugUnavailableError(nextSlug);
      }

      const prevSlugRef = previousSlug ? doc(db, "slugs", previousSlug) : null;
      const prevSlugSnap = prevSlugRef ? await tx.get(prevSlugRef) : null;

      if (!nextSlugSnap.exists()) {
        tx.set(nextSlugRef, {
          slug: nextSlug,
          storeId,
          ownerId: currentStore.ownerId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(storeRef, {
        ...baseFields,
        slug: nextSlug,
      });

      if (
        prevSlugRef &&
        prevSlugSnap?.exists() &&
        prevSlugSnap.data()?.storeId === storeId &&
        prevSlugSnap.data()?.ownerId === currentStore.ownerId
      ) {
        tx.delete(prevSlugRef);
      }
    });
  } catch (error) {
    if (error instanceof SlugUnavailableError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listProductsPage(
  storeId: string,
  options?: {
    pageSize?: number;
    cursor?: QueryDocumentSnapshot<DocumentData> | null;
  }
): Promise<PaginatedResult<Product>> {
  const path = `stores/${storeId}/products`;
  const pageSize = Math.max(1, Math.min(100, options?.pageSize ?? PRODUCTS_PAGE_SIZE));
  try {
    const constraints = [
      orderBy("createdAt", "desc"),
      orderBy(documentId(), "desc"),
      ...(options?.cursor ? [startAfter(options.cursor)] : []),
      limit(pageSize + 1),
    ];
    const q = query(collection(db, "stores", storeId, "products"), ...constraints);
    const snap = await getDocs(q);
    const hasMore = snap.docs.length > pageSize;
    const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    return {
      items: pageDocs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, "id">) })),
      nextCursor: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
      hasMore,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getProductCount(storeId: string): Promise<number> {
  const path = `stores/${storeId}/products`;
  try {
    const snap = await getCountFromServer(collection(db, "stores", storeId, "products"));
    return snap.data().count;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createProduct(
  storeId: string,
  ownerId: string,
  input: ProductInput
): Promise<Product> {
  const newRef = doc(collection(db, "stores", storeId, "products"));
  const path = `stores/${storeId}/products/${newRef.id}`;
  try {
    const payload: Record<string, unknown> = {
      storeId,
      ownerId,
      name: input.name.trim().slice(0, LIMITS.PRODUCT_NAME_MAX),
      category: input.category.trim().slice(0, LIMITS.CATEGORY_MAX),
      description: input.description.trim().slice(0, LIMITS.PRODUCT_DESC_MAX),
      price: Number(input.price),
      promoPrice: Number(input.promoPrice || 0),
      imageUrl: input.imageUrl.trim().slice(0, LIMITS.URL_MAX),
      isAvailable: Boolean(input.isAvailable),
      isDemo: Boolean(input.isDemo),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (typeof input.processedImageUrl === "string") {
      payload.processedImageUrl = input.processedImageUrl.trim().slice(0, LIMITS.URL_MAX);
    }
    if (typeof input.useProcessedInBanner === "boolean") {
      payload.useProcessedInBanner = input.useProcessedInBanner;
    }
    if (typeof input.imageProvider === "string") {
      payload.imageProvider = input.imageProvider.trim().slice(0, 60);
    }
    if (typeof input.imageLicense === "string") {
      payload.imageLicense = input.imageLicense.trim().slice(0, 100);
    }
    if (typeof input.imageSourceUrl === "string") {
      payload.imageSourceUrl = input.imageSourceUrl.trim().slice(0, LIMITS.URL_MAX);
    }
    if (typeof input.imageAttributionLabel === "string") {
      payload.imageAttributionLabel = input.imageAttributionLabel.trim().slice(0, 140);
    }
    await setDoc(newRef, payload);
    return { id: newRef.id, ...(payload as Omit<Product, "id">) };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProduct(
  storeId: string,
  productId: string,
  input: ProductInput
): Promise<void> {
  const path = `stores/${storeId}/products/${productId}`;
  try {
    const payload: Record<string, unknown> = {
      name: input.name.trim().slice(0, LIMITS.PRODUCT_NAME_MAX),
      category: input.category.trim().slice(0, LIMITS.CATEGORY_MAX),
      description: input.description.trim().slice(0, LIMITS.PRODUCT_DESC_MAX),
      price: Number(input.price),
      promoPrice: Number(input.promoPrice || 0),
      imageUrl: input.imageUrl.trim().slice(0, LIMITS.URL_MAX),
      isAvailable: Boolean(input.isAvailable),
      isDemo: Boolean(input.isDemo),
      updatedAt: serverTimestamp(),
    };
    if (typeof input.processedImageUrl === "string") {
      payload.processedImageUrl = input.processedImageUrl.trim().slice(0, LIMITS.URL_MAX);
    }
    if (typeof input.useProcessedInBanner === "boolean") {
      payload.useProcessedInBanner = input.useProcessedInBanner;
    }
    if (typeof input.imageProvider === "string") {
      payload.imageProvider = input.imageProvider.trim().slice(0, 60);
    }
    if (typeof input.imageLicense === "string") {
      payload.imageLicense = input.imageLicense.trim().slice(0, 100);
    }
    if (typeof input.imageSourceUrl === "string") {
      payload.imageSourceUrl = input.imageSourceUrl.trim().slice(0, LIMITS.URL_MAX);
    }
    if (typeof input.imageAttributionLabel === "string") {
      payload.imageAttributionLabel = input.imageAttributionLabel.trim().slice(0, 140);
    }
    await updateDoc(doc(db, "stores", storeId, "products", productId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProduct(storeId: string, productId: string): Promise<void> {
  const path = `stores/${storeId}/products/${productId}`;
  try {
    await deleteDoc(doc(db, "stores", storeId, "products", productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listBannersPage(
  storeId: string,
  options?: {
    pageSize?: number;
    cursor?: QueryDocumentSnapshot<DocumentData> | null;
  }
): Promise<PaginatedResult<BannerRecord>> {
  const path = `stores/${storeId}/banners`;
  const pageSize = Math.max(1, Math.min(100, options?.pageSize ?? BANNERS_PAGE_SIZE));
  try {
    const constraints = [
      orderBy("createdAt", "desc"),
      orderBy(documentId(), "desc"),
      ...(options?.cursor ? [startAfter(options.cursor)] : []),
      limit(pageSize + 1),
    ];
    const q = query(collection(db, "stores", storeId, "banners"), ...constraints);
    const snap = await getDocs(q);
    const hasMore = snap.docs.length > pageSize;
    const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    return {
      items: pageDocs.map((d) => ({ id: d.id, ...(d.data() as Omit<BannerRecord, "id">) })),
      nextCursor: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
      hasMore,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getBannerCount(storeId: string): Promise<number> {
  const path = `stores/${storeId}/banners`;
  try {
    const snap = await getCountFromServer(collection(db, "stores", storeId, "banners"));
    return snap.data().count;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createBanner(
  storeId: string,
  ownerId: string,
  input: BannerInput
): Promise<BannerRecord> {
  const newRef = doc(collection(db, "stores", storeId, "banners"));
  const path = `stores/${storeId}/banners/${newRef.id}`;
  try {
    const productCount =
      typeof input.productCount === "number" && Number.isInteger(input.productCount)
        ? Math.min(6, Math.max(1, input.productCount))
        : undefined;
    const itemsJson =
      typeof input.itemsJson === "string" && input.itemsJson.length > 0 && input.itemsJson.length <= 4500
        ? input.itemsJson
        : undefined;

    const payload: Record<string, unknown> = {
      storeId,
      ownerId,
      productId: (input.productId || "").slice(0, LIMITS.ID_MAX),
      title: input.title.trim().slice(0, LIMITS.BANNER_TITLE_MAX),
      subtitle: input.subtitle.trim().slice(0, LIMITS.BANNER_SUBTITLE_MAX),
      ctaText: input.ctaText.trim().slice(0, LIMITS.BANNER_CTA_MAX),
      badgeText: input.badgeText.trim().slice(0, LIMITS.BANNER_BADGE_MAX),
      templateId: input.templateId,
      format: input.format,
      displayPrice: Number(input.displayPrice),
      originalPrice: Number(input.originalPrice),
      productName: input.productName.trim().slice(0, LIMITS.PRODUCT_NAME_MAX),
      productImageUrl: input.productImageUrl.trim().slice(0, LIMITS.URL_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (productCount !== undefined) {
      payload.productCount = productCount;
    }
    if (itemsJson !== undefined) {
      payload.itemsJson = itemsJson;
    }
    await setDoc(newRef, payload);
    return { id: newRef.id, ...(payload as Omit<BannerRecord, "id">) };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteBanner(storeId: string, bannerId: string): Promise<void> {
  const path = `stores/${storeId}/banners/${bannerId}`;
  try {
    await deleteDoc(doc(db, "stores", storeId, "banners", bannerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordStoreVisit(
  storeId: string,
  source: "vitrine" | "link" | "qrcode" = "vitrine"
): Promise<void> {
  const visitRef = doc(collection(db, "stores", storeId, "visits"));
  try {
    await setDoc(visitRef, {
      visitedAt: serverTimestamp(),
      source,
    });
  } catch {
    // Non-blocking analytics failure should not interrupt customer browsing
  }
}

export async function getStoreVisitCount(storeId: string): Promise<number> {
  const path = `stores/${storeId}/visits`;
  try {
    const snap = await getCountFromServer(collection(db, "stores", storeId, "visits"));
    return snap.data().count;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function seedDemoStoreForUser(ownerId: string): Promise<Store> {
  const storeRef = doc(collection(db, "stores"));
  const path = `stores/${storeRef.id}`;
  try {
    const batch = writeBatch(db);
    const shortSuffix = storeRef.id.slice(0, 6).toLowerCase();
    const slug = `padaria-demo-${shortSuffix}`;
    const slugRef = doc(db, "slugs", slug);

    const storeData = {
      ownerId,
      name: DEMO_STORE.name,
      slug,
      segment: DEMO_STORE.segment,
      description: DEMO_STORE.description,
      whatsapp: DEMO_STORE.whatsapp,
      address: DEMO_STORE.address,
      openingHours: DEMO_STORE.openingHours,
      logoUrl: DEMO_STORE.logoUrl,
      coverUrl: DEMO_STORE.coverUrl,
      primaryColor: DEMO_STORE.primaryColor,
      secondaryColor: DEMO_STORE.secondaryColor,
      accentColor: DEMO_STORE.accentColor,
      isPublished: true,
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    batch.set(slugRef, {
      slug,
      storeId: storeRef.id,
      ownerId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(storeRef, storeData);

    for (const prod of DEMO_PRODUCTS) {
      const prodRef = doc(collection(db, "stores", storeRef.id, "products"));
      batch.set(prodRef, {
        storeId: storeRef.id,
        ownerId,
        name: prod.name,
        category: prod.category,
        description: prod.description,
        price: prod.price,
        promoPrice: prod.promoPrice,
        imageUrl: prod.imageUrl,
        isAvailable: prod.isAvailable,
        isDemo: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return { id: storeRef.id, ...storeData };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
