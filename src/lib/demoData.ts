import { BannerRecord, Product, Store } from "../types";

export const HERO_IMAGE_URL = "/src/assets/images/hero_vitrine_saas_1797562947636.jpg";
export const DEMO_COVER_URL = "/src/assets/images/demo_store_cover_1797562948455.jpg";

export const DEMO_STORE: Store = {
  id: "demo-padaria-bom-dia",
  ownerId: "demo-owner",
  name: "Padaria & Café Bom Dia (Demonstração)",
  slug: "padaria-bom-dia-demo",
  segment: "Padaria & Confeitaria",
  description:
    "Loja demonstrativa com pães de fermentação natural, bolos artesanais e cafés especiais preparados diariamente para retirada no balcão ou entrega no bairro.",
  whatsapp: "(11) 99999-0000",
  address: "Rua das Flores, 240 — Vila Mariana, São Paulo/SP",
  openingHours: "Seg a Sáb: 07h às 20h · Dom: 07h30 às 13h",
  logoUrl: "",
  coverUrl: DEMO_COVER_URL,
  primaryColor: "#0B1F3A",
  secondaryColor: "#0D9488",
  accentColor: "#F97316",
  isPublished: true,
  isDemo: true,
};

export const DEMO_PRODUCTS: Product[] = [
  {
    id: "demo-prod-1",
    storeId: DEMO_STORE.id,
    ownerId: "demo-owner",
    name: "Pão Rústico de Fermentação Natural (700g)",
    category: "Pães Artesanais",
    description:
      "Fermentação lenta de 24 horas com casca crocante e miolo macio. Ideal para café da manhã ou bruschettas.",
    price: 28.0,
    promoPrice: 22.9,
    imageUrl: "/src/assets/images/demo_prod_pao_artesanal_1797562948007.jpg",
    isAvailable: true,
    isDemo: true,
  },
  {
    id: "demo-prod-2",
    storeId: DEMO_STORE.id,
    ownerId: "demo-owner",
    name: "Bolo Trufado de Chocolate Belga (Fatia)",
    category: "Confeitaria",
    description:
      "Massa úmida de cacau 50% com três camadas de ganache meio amargo e frutas vermelhas frescas.",
    price: 24.5,
    promoPrice: 18.9,
    imageUrl: "/src/assets/images/demo_prod_bolo_chocolate_1797562948507.jpg",
    isAvailable: true,
    isDemo: true,
  },
  {
    id: "demo-prod-3",
    storeId: DEMO_STORE.id,
    ownerId: "demo-owner",
    name: "Café Especial Mogiana Torra Média (250g)",
    category: "Cafés",
    description:
      "Grãos 100% Arábica com notas de caramelo e chocolate. Disponível em grãos ou moído na hora.",
    price: 42.0,
    promoPrice: 0,
    imageUrl: "/src/assets/images/demo_prod_cafe_especial_1797562948836.jpg",
    isAvailable: true,
    isDemo: true,
  },
  {
    id: "demo-prod-4",
    storeId: DEMO_STORE.id,
    ownerId: "demo-owner",
    name: "Cesta Café da Manhã Artesanal",
    category: "Presentes & Kits",
    description:
      "Caixa em madeira com 2 croissants amanteigados, mel puro de florada silvestre, frutas frescas e café moído.",
    price: 159.0,
    promoPrice: 134.9,
    imageUrl: "/src/assets/images/demo_prod_cesta_cafe_1797562948626.jpg",
    isAvailable: true,
    isDemo: true,
  },
];

export const DEMO_BANNERS: BannerRecord[] = [
  {
    id: "demo-banner-1",
    storeId: DEMO_STORE.id,
    ownerId: "demo-owner",
    productId: "demo-prod-1",
    title: "Fornada Quentinha de Sábado",
    subtitle: "Pão Rústico de Fermentação Natural com 24h de maturação",
    ctaText: "Reserve pelo WhatsApp",
    badgeText: "OFERTA DO DIA",
    templateId: "oferta-relampago",
    format: "instagram",
    displayPrice: 22.9,
    originalPrice: 28.0,
    productName: "Pão Rústico de Fermentação Natural (700g)",
    productImageUrl: "/src/assets/images/demo_prod_pao_artesanal_1797562948007.jpg",
  },
  {
    id: "demo-banner-2",
    storeId: DEMO_STORE.id,
    ownerId: "demo-owner",
    productId: "demo-prod-4",
    title: "Presenteie com Sabor Artesanal",
    subtitle: "Encomende sua cesta com entrega programada no bairro",
    ctaText: "Pedir Agora",
    badgeText: "KIT ESPECIAL",
    templateId: "vitrine-elegante",
    format: "stories",
    displayPrice: 134.9,
    originalPrice: 159.0,
    productName: "Cesta Café da Manhã Artesanal",
    productImageUrl: "/src/assets/images/demo_prod_cesta_cafe_1797562948626.jpg",
  },
];
