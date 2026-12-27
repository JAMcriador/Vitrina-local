export type AppSection =
  | "dashboard"
  | "store"
  | "products"
  | "banners"
  | "storefront"
  | "marketing";

export type PlanTier = "free" | "starter" | "pro";
export type SubscriptionStatus = "active" | "trialing" | "past_due" | "canceled";

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  activeStoreId?: string;
  planTier: PlanTier;
  subscriptionStatus: SubscriptionStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Store {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  segment: string;
  description: string;
  whatsapp: string;
  address: string;
  openingHours: string;
  logoUrl: string;
  coverUrl: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  isPublished: boolean;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type StoreInput = Omit<Store, "id" | "ownerId" | "createdAt" | "updatedAt">;

export interface Product {
  id: string;
  storeId: string;
  ownerId: string;
  name: string;
  category: string;
  description: string;
  price: number;
  promoPrice: number;
  imageUrl: string;
  processedImageUrl?: string;
  useProcessedInBanner?: boolean;
  imageProvider?: string;
  imageLicense?: string;
  imageSourceUrl?: string;
  imageAttributionLabel?: string;
  isAvailable: boolean;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ProductInput = Omit<Product, "id" | "storeId" | "ownerId" | "createdAt" | "updatedAt">;

export type BannerTemplateId =
  | "oferta-relampago"
  | "vitrine-elegante"
  | "destaque-dia"
  | "combo-especial";

export type BannerFormat = "stories" | "instagram" | "whatsapp" | "whatsapp-status";

export interface BannerProductItem {
  id: string;
  name: string;
  imageUrl: string;
  price: number;
  promoPrice: number;
  useProcessed?: boolean;
  fit?: "contain" | "cover";
  scale?: number;
  offsetX?: number;
  offsetY?: number;
}

export interface BannerRecord {
  id: string;
  storeId: string;
  ownerId: string;
  productId: string;
  title: string;
  subtitle: string;
  ctaText: string;
  badgeText: string;
  templateId: BannerTemplateId;
  format: BannerFormat;
  displayPrice: number;
  originalPrice: number;
  productName: string;
  productImageUrl: string;
  productCount?: number;
  itemsJson?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type BannerInput = Omit<BannerRecord, "id" | "storeId" | "ownerId" | "createdAt" | "updatedAt">;

export interface MarketingCampaignIdea {
  title: string;
  action: string;
  tip: string;
}

export interface MarketingResult {
  bannerHeadline: string;
  bannerSubtitle: string;
  bannerCta: string;
  instagramCaption: string;
  whatsappMessage: string;
  hashtags: string[];
  campaignIdeas: MarketingCampaignIdea[];
}

export interface CartItem {
  product: Product;
  quantity: number;
}
