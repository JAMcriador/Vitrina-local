import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import {
  deleteObject,
  getBytes,
  listAll,
  ref,
  uploadBytes,
} from "firebase/storage";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PROJECT_ID = "vitrine-local-emulator-test";
const FIRESTORE_RULES = fs.readFileSync(path.resolve(__dirname, "firestore.rules"), "utf8");
const STORAGE_RULES = fs.readFileSync(path.resolve(__dirname, "storage.rules"), "utf8");

const MERCHANT_A = { uid: "merchant_a", email: "alice@padaria.local", email_verified: true };
const MERCHANT_B = { uid: "merchant_b", email: "bruno@mercado.local", email_verified: true };
const UNVERIFIED = { uid: "merchant_unverified", email: "nao@verificado.local", email_verified: false };

const STORE_A_PUB = "store_alpha_pub";
const STORE_A_PRIV = "store_alpha_priv";
const STORE_B_PUB = "store_beta_pub";

function makeStorePayload(ownerId: string, slug: string, isPublished: boolean) {
  return {
    ownerId,
    name: `Loja ${slug}`,
    slug,
    segment: "Padaria & Confeitaria",
    description: "Descrição comercial da loja",
    whatsapp: "(11) 99999-8888",
    address: "Rua das Flores, 100",
    openingHours: "Seg a Sáb: 08h às 19h",
    logoUrl: "",
    coverUrl: "",
    primaryColor: "#0B1F3A",
    secondaryColor: "#0D9488",
    accentColor: "#F97316",
    isPublished,
    isDemo: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function makeProductPayload(storeId: string, ownerId: string, name = "Pão Artesanal") {
  return {
    storeId,
    ownerId,
    name,
    category: "Pães",
    description: "Fermentação natural",
    price: 25.9,
    promoPrice: 19.9,
    imageUrl: "",
    isAvailable: true,
    isDemo: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function makeBannerPayload(storeId: string, ownerId: string) {
  return {
    storeId,
    ownerId,
    productId: "prod_1",
    title: "Oferta Relâmpago",
    subtitle: "Válido somente hoje",
    ctaText: "Pedir no WhatsApp",
    badgeText: "PROMO",
    templateId: "oferta-relampago",
    format: "instagram",
    displayPrice: 19.9,
    originalPrice: 25.9,
    productName: "Pão Artesanal",
    productImageUrl: "",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function makeMediaPayload(storeId: string, ownerId: string) {
  return {
    storeId,
    ownerId,
    folder: "products",
    contentType: "image/png",
    dataUrl:
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    createdAt: serverTimestamp(),
  };
}

async function seedStoreWithSlug(
  db: ReturnType<RulesTestEnvironment["authenticatedContext"]>["firestore"],
  storeId: string,
  ownerId: string,
  slug: string,
  isPublished: boolean
) {
  const batch = writeBatch(db);
  batch.set(doc(db, "slugs", slug), {
    slug,
    storeId,
    ownerId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, "stores", storeId), makeStorePayload(ownerId, slug, isPublished));
  await batch.commit();
}

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

const results: TestResult[] = [];

async function runCase(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    results.push({ name, passed: true });
    console.log(`  PASS  ${name}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    results.push({ name, passed: false, error: message });
    console.error(`  FAIL  ${name}\n        ${message}`);
  }
}

async function main() {
  const testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      host: "127.0.0.1",
      port: 8080,
      rules: FIRESTORE_RULES,
    },
    storage: {
      host: "127.0.0.1",
      port: 9199,
      rules: STORAGE_RULES,
    },
  });

  try {
    await testEnv.clearFirestore();
    await testEnv.clearStorage();

    const ctxA = testEnv.authenticatedContext(MERCHANT_A.uid, {
      email: MERCHANT_A.email,
      email_verified: true,
    });
    const ctxB = testEnv.authenticatedContext(MERCHANT_B.uid, {
      email: MERCHANT_B.email,
      email_verified: true,
    });
    const ctxUnverified = testEnv.authenticatedContext(UNVERIFIED.uid, {
      email: UNVERIFIED.email,
      email_verified: false,
    });
    const ctxAnon = testEnv.unauthenticatedContext();

    const dbA = ctxA.firestore();
    const dbB = ctxB.firestore();
    const dbUnverified = ctxUnverified.firestore();
    const dbAnon = ctxAnon.firestore();

    const storageA = ctxA.storage();
    const storageB = ctxB.storage();
    const storageAnon = ctxAnon.storage();

    console.log("\n=== Suite 1: Perfis de Comerciantes (/users) ===");

    await runCase("Comerciante A cria e lê seu próprio perfil com planTier=free", async () => {
      await assertSucceeds(
        setDoc(doc(dbA, "users", MERCHANT_A.uid), {
          uid: MERCHANT_A.uid,
          displayName: "Alice Padaria",
          email: MERCHANT_A.email,
          activeStoreId: "",
          planTier: "free",
          subscriptionStatus: "active",
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertSucceeds(getDoc(doc(dbA, "users", MERCHANT_A.uid)));
    });

    await runCase("Comerciante B NÃO pode ler, listar nem alterar perfil de A", async () => {
      await assertFails(getDoc(doc(dbB, "users", MERCHANT_A.uid)));
      await assertFails(getDocs(collection(dbB, "users")));
      await assertFails(
        updateDoc(doc(dbB, "users", MERCHANT_A.uid), {
          displayName: "Invadido",
          updatedAt: serverTimestamp(),
        })
      );
    });

    await runCase("Comerciante A NÃO pode auto-elevar planTier para pro", async () => {
      await assertFails(
        updateDoc(doc(dbA, "users", MERCHANT_A.uid), {
          planTier: "pro",
          updatedAt: serverTimestamp(),
        })
      );
    });

    console.log("\n=== Suite 2: Lojas (/stores) e Reserva Única de Slugs (/slugs) ===");

    await runCase("Usuário com e-mail não verificado NÃO pode criar loja", async () => {
      const batch = writeBatch(dbUnverified);
      batch.set(doc(dbUnverified, "slugs", "loja-nao-verificada"), {
        slug: "loja-nao-verificada",
        storeId: "store_unv",
        ownerId: UNVERIFIED.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(
        doc(dbUnverified, "stores", "store_unv"),
        makeStorePayload(UNVERIFIED.uid, "loja-nao-verificada", true)
      );
      await assertFails(batch.commit());
    });

    await runCase("Criar loja SEM reservar /slugs/{slug} na mesma transação é BLOQUEADO", async () => {
      await assertFails(
        setDoc(
          doc(dbA, "stores", "store_sem_slug"),
          makeStorePayload(MERCHANT_A.uid, "sem-reserva", true)
        )
      );
    });

    await runCase("Comerciante A cria loja publicada e loja privada com slugs exclusivos", async () => {
      await assertSucceeds(
        seedStoreWithSlug(dbA, STORE_A_PUB, MERCHANT_A.uid, "padaria-alpha", true)
      );
      await assertSucceeds(
        seedStoreWithSlug(dbA, STORE_A_PRIV, MERCHANT_A.uid, "padaria-rascunho", false)
      );
    });

    await runCase("Comerciante B NÃO pode usar o mesmo slug 'padaria-alpha' já reservado por A", async () => {
      await assertFails(
        seedStoreWithSlug(dbB, "store_b_colisao", MERCHANT_B.uid, "padaria-alpha", true)
      );
    });

    await runCase("Comerciante B NÃO pode excluir ou sobrescrever /slugs/padaria-alpha de A", async () => {
      await assertFails(deleteDoc(doc(dbB, "slugs", "padaria-alpha")));
      await assertFails(
        setDoc(doc(dbB, "slugs", "padaria-alpha"), {
          slug: "padaria-alpha",
          storeId: STORE_B_PUB,
          ownerId: MERCHANT_B.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(getDocs(collection(dbB, "slugs")));
    });

    await runCase("Comerciante B cria sua própria loja com slug exclusivo 'mercado-beta'", async () => {
      await assertSucceeds(
        seedStoreWithSlug(dbB, STORE_B_PUB, MERCHANT_B.uid, "mercado-beta", true)
      );
    });

    await runCase("Comerciante B NÃO pode ler loja privada de A nem editar/excluir loja publicada de A", async () => {
      await assertFails(getDoc(doc(dbB, "stores", STORE_A_PRIV)));
      await assertFails(
        updateDoc(doc(dbB, "stores", STORE_A_PUB), {
          name: "Nome Invadido",
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(deleteDoc(doc(dbB, "stores", STORE_A_PUB)));
    });

    await runCase("Comerciante A NÃO pode transferir ownerId, injetar campo fantasma ou forjar timestamp", async () => {
      await assertFails(
        updateDoc(doc(dbA, "stores", STORE_A_PUB), {
          ownerId: MERCHANT_B.uid,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(dbA, "stores", STORE_A_PUB), {
          isVerifiedPartner: true,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(dbA, "stores", STORE_A_PUB), {
          name: "Timestamp Falso",
          updatedAt: Timestamp.fromDate(new Date("2020-01-01T00:00:00Z")),
        })
      );
    });

    await runCase("Comerciante A pode renomear slug atomicamente e liberar o slug anterior", async () => {
      await assertSucceeds(
        runTransaction(dbA, async (tx) => {
          tx.set(doc(dbA, "slugs", "padaria-alpha-nova"), {
            slug: "padaria-alpha-nova",
            storeId: STORE_A_PUB,
            ownerId: MERCHANT_A.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          tx.update(doc(dbA, "stores", STORE_A_PUB), {
            slug: "padaria-alpha-nova",
            updatedAt: serverTimestamp(),
          });
          tx.delete(doc(dbA, "slugs", "padaria-alpha"));
        })
      );

      // Visitante anônimo resolve o novo slug e abre a loja publicada
      const slugSnap = await assertSucceeds(getDoc(doc(dbAnon, "slugs", "padaria-alpha-nova")));
      assert.equal(slugSnap.exists(), true);
      assert.equal(slugSnap.data()?.storeId, STORE_A_PUB);
      const oldSlugSnap = await assertSucceeds(getDoc(doc(dbAnon, "slugs", "padaria-alpha")));
      assert.equal(oldSlugSnap.exists(), false);
    });

    await runCase("Visitante anônimo lê loja publicada, mas NÃO lê loja privada nem lista todas as lojas", async () => {
      await assertSucceeds(getDoc(doc(dbAnon, "stores", STORE_A_PUB)));
      await assertFails(getDoc(doc(dbAnon, "stores", STORE_A_PRIV)));
      await assertFails(getDocs(collection(dbAnon, "stores")));
      await assertSucceeds(
        getDocs(query(collection(dbAnon, "stores"), where("isPublished", "==", true), limit(5)))
      );
    });

    console.log("\n=== Suite 3: Produtos (/stores/{storeId}/products) e Paginação ===");

    await runCase("Comerciante A cria, edita e lista produtos em suas lojas", async () => {
      await assertSucceeds(
        setDoc(
          doc(dbA, "stores", STORE_A_PUB, "products", "prod_a1"),
          makeProductPayload(STORE_A_PUB, MERCHANT_A.uid, "Pão Sourdough")
        )
      );
      await assertSucceeds(
        setDoc(
          doc(dbA, "stores", STORE_A_PRIV, "products", "prod_priv1"),
          makeProductPayload(STORE_A_PRIV, MERCHANT_A.uid, "Produto Rascunho")
        )
      );
      await assertSucceeds(
        updateDoc(doc(dbA, "stores", STORE_A_PUB, "products", "prod_a1"), {
          price: 29.9,
          promoPrice: 22.9,
          updatedAt: serverTimestamp(),
        })
      );
    });

    await runCase("Comerciante B NÃO pode criar, editar ou excluir produtos da loja de A", async () => {
      await assertFails(
        setDoc(
          doc(dbB, "stores", STORE_A_PUB, "products", "prod_invadido"),
          makeProductPayload(STORE_A_PUB, MERCHANT_B.uid, "Invasão")
        )
      );
      await assertFails(
        updateDoc(doc(dbB, "stores", STORE_A_PUB, "products", "prod_a1"), {
          price: 1.0,
          promoPrice: 0,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(deleteDoc(doc(dbB, "stores", STORE_A_PUB, "products", "prod_a1")));
    });

    await runCase("Comerciante B e anônimo NÃO podem ler produtos de loja privada de A", async () => {
      await assertFails(getDoc(doc(dbB, "stores", STORE_A_PRIV, "products", "prod_priv1")));
      await assertFails(getDocs(collection(dbB, "stores", STORE_A_PRIV, "products")));
      await assertFails(getDoc(doc(dbAnon, "stores", STORE_A_PRIV, "products", "prod_priv1")));
    });

    await runCase("Visitante anônimo lê produtos de loja publicada, mas NÃO pode alterá-los", async () => {
      await assertSucceeds(getDoc(doc(dbAnon, "stores", STORE_A_PUB, "products", "prod_a1")));
      await assertSucceeds(getDocs(collection(dbAnon, "stores", STORE_A_PUB, "products")));
      await assertFails(deleteDoc(doc(dbAnon, "stores", STORE_A_PUB, "products", "prod_a1")));
    });

    await runCase("Validação bloqueia preço negativo, promoPrice >= price e produto órfão", async () => {
      await assertFails(
        setDoc(doc(dbA, "stores", STORE_A_PUB, "products", "prod_neg"), {
          ...makeProductPayload(STORE_A_PUB, MERCHANT_A.uid, "Negativo"),
          price: -10,
          promoPrice: 0,
        })
      );
      await assertFails(
        setDoc(doc(dbA, "stores", STORE_A_PUB, "products", "prod_promo_err"), {
          ...makeProductPayload(STORE_A_PUB, MERCHANT_A.uid, "Promo Inválida"),
          price: 20,
          promoPrice: 25,
        })
      );
      await assertFails(
        setDoc(
          doc(dbA, "stores", "loja_inexistente", "products", "prod_orfao"),
          makeProductPayload("loja_inexistente", MERCHANT_A.uid, "Órfão")
        )
      );
    });

    await runCase("Paginação determinística de produtos (createdAt + documentId) percorre todas as páginas sem duplicar", async () => {
      // Adiciona mais 5 produtos (total 6 em STORE_A_PUB) e pagina em blocos de 2
      for (let i = 2; i <= 6; i++) {
        await setDoc(
          doc(dbA, "stores", STORE_A_PUB, "products", `prod_a${i}`),
          makeProductPayload(STORE_A_PUB, MERCHANT_A.uid, `Produto ${i}`)
        );
      }

      const collectedIds: string[] = [];
      let cursor = null;
      let pages = 0;

      while (true) {
        const constraints = [
          orderBy("createdAt", "desc"),
          orderBy(documentId(), "desc"),
          ...(cursor ? [startAfter(cursor)] : []),
          limit(3), // pageSize 2 + 1 lookahead
        ];
        const snap = await assertSucceeds(
          getDocs(query(collection(dbA, "stores", STORE_A_PUB, "products"), ...constraints))
        );
        const hasMore = snap.docs.length > 2;
        const pageDocs = hasMore ? snap.docs.slice(0, 2) : snap.docs;
        for (const d of pageDocs) collectedIds.push(d.id);
        pages += 1;
        if (!hasMore) break;
        cursor = pageDocs[pageDocs.length - 1];
      }

      assert.equal(pages, 3, "Esperadas 3 páginas de 2 produtos para 6 itens");
      assert.equal(collectedIds.length, 6, "Esperados 6 produtos no total");
      assert.equal(new Set(collectedIds).size, 6, "Nenhum produto duplicado entre páginas");
    });

    console.log("\n=== Suite 4: Banners (/banners), Visitas (/visits) e Mídias (/media) ===");

    await runCase("Comerciante A cria e lê seus banners; Comerciante B e anônimo são BLOQUEADOS mesmo em loja publicada", async () => {
      await assertSucceeds(
        setDoc(
          doc(dbA, "stores", STORE_A_PUB, "banners", "banner_a1"),
          makeBannerPayload(STORE_A_PUB, MERCHANT_A.uid)
        )
      );
      await assertSucceeds(getDoc(doc(dbA, "stores", STORE_A_PUB, "banners", "banner_a1")));

      // Merchant B: read, list, create, update, delete MUST ALL FAIL
      await assertFails(getDoc(doc(dbB, "stores", STORE_A_PUB, "banners", "banner_a1")));
      await assertFails(getDocs(collection(dbB, "stores", STORE_A_PUB, "banners")));
      await assertFails(
        setDoc(
          doc(dbB, "stores", STORE_A_PUB, "banners", "banner_b_invade"),
          makeBannerPayload(STORE_A_PUB, MERCHANT_B.uid)
        )
      );
      await assertFails(
        updateDoc(doc(dbB, "stores", STORE_A_PUB, "banners", "banner_a1"), {
          title: "Invadido",
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(deleteDoc(doc(dbB, "stores", STORE_A_PUB, "banners", "banner_a1")));

      // Anonymous: read/list MUST FAIL
      await assertFails(getDoc(doc(dbAnon, "stores", STORE_A_PUB, "banners", "banner_a1")));
      await assertFails(getDocs(collection(dbAnon, "stores", STORE_A_PUB, "banners")));
    });

    await runCase("Visitas: anônimo registra visita em loja publicada, mas NÃO lê/lista/edita/exclui; B NÃO lê visitas de A", async () => {
      await assertSucceeds(
        setDoc(doc(dbAnon, "stores", STORE_A_PUB, "visits", "visit_1"), {
          visitedAt: serverTimestamp(),
          source: "link",
        })
      );
      await assertFails(
        setDoc(doc(dbAnon, "stores", STORE_A_PRIV, "visits", "visit_priv"), {
          visitedAt: serverTimestamp(),
          source: "link",
        })
      );
      await assertFails(getDocs(collection(dbAnon, "stores", STORE_A_PUB, "visits")));
      await assertFails(getDocs(collection(dbB, "stores", STORE_A_PUB, "visits")));
      await assertFails(deleteDoc(doc(dbB, "stores", STORE_A_PUB, "visits", "visit_1")));
      await assertSucceeds(getDocs(collection(dbA, "stores", STORE_A_PUB, "visits")));
    });

    await runCase("Mídias (/media): dono gerencia; público só lê (get) de loja publicada; B NÃO cria, lista ou exclui mídia de A", async () => {
      await assertSucceeds(
        setDoc(
          doc(dbA, "stores", STORE_A_PUB, "media", "media_pub_1"),
          makeMediaPayload(STORE_A_PUB, MERCHANT_A.uid)
        )
      );
      await assertSucceeds(
        setDoc(
          doc(dbA, "stores", STORE_A_PRIV, "media", "media_priv_1"),
          makeMediaPayload(STORE_A_PRIV, MERCHANT_A.uid)
        )
      );

      // Public get on published store media succeeds, but list fails
      await assertSucceeds(getDoc(doc(dbAnon, "stores", STORE_A_PUB, "media", "media_pub_1")));
      await assertFails(getDocs(collection(dbAnon, "stores", STORE_A_PUB, "media")));

      // Private store media blocked for B & anon
      await assertFails(getDoc(doc(dbB, "stores", STORE_A_PRIV, "media", "media_priv_1")));
      await assertFails(getDoc(doc(dbAnon, "stores", STORE_A_PRIV, "media", "media_priv_1")));

      // Merchant B cannot list, create, or delete media of Store A
      await assertFails(getDocs(collection(dbB, "stores", STORE_A_PUB, "media")));
      await assertFails(
        setDoc(
          doc(dbB, "stores", STORE_A_PUB, "media", "media_invade"),
          makeMediaPayload(STORE_A_PUB, MERCHANT_B.uid)
        )
      );
      await assertFails(deleteDoc(doc(dbB, "stores", STORE_A_PUB, "media", "media_pub_1")));
    });

    console.log("\n=== Suite 5: Firebase Storage Rules (storage.rules) ===");

    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);

    await runCase("Storage: Comerciante A faz upload de imagem válida em sua loja publicada e privada", async () => {
      await assertSucceeds(
        uploadBytes(ref(storageA, `stores/${STORE_A_PUB}/products/item1.png`), pngBytes, {
          contentType: "image/png",
        })
      );
      await assertSucceeds(
        uploadBytes(ref(storageA, `stores/${STORE_A_PRIV}/logo/logo.png`), pngBytes, {
          contentType: "image/png",
        })
      );
    });

    await runCase("Storage: Comerciante B NÃO pode enviar, sobrescrever, listar nem excluir arquivos da loja de A", async () => {
      await assertFails(
        uploadBytes(ref(storageB, `stores/${STORE_A_PUB}/products/hack.png`), pngBytes, {
          contentType: "image/png",
        })
      );
      await assertFails(
        uploadBytes(ref(storageB, `stores/${STORE_A_PUB}/products/item1.png`), pngBytes, {
          contentType: "image/png",
        })
      );
      await assertFails(listAll(ref(storageB, `stores/${STORE_A_PUB}/products`)));
      await assertFails(deleteObject(ref(storageB, `stores/${STORE_A_PUB}/products/item1.png`)));
    });

    await runCase("Storage: Leitura pública permitida apenas em loja publicada; loja privada bloqueada para B e anônimo", async () => {
      await assertSucceeds(getBytes(ref(storageAnon, `stores/${STORE_A_PUB}/products/item1.png`)));
      await assertFails(getBytes(ref(storageAnon, `stores/${STORE_A_PRIV}/logo/logo.png`)));
      await assertFails(getBytes(ref(storageB, `stores/${STORE_A_PRIV}/logo/logo.png`)));
      await assertSucceeds(getBytes(ref(storageA, `stores/${STORE_A_PRIV}/logo/logo.png`)));
    });

    await runCase("Storage: Bloqueia tipo de arquivo não permitido (text/plain) e pasta inválida", async () => {
      await assertFails(
        uploadBytes(
          ref(storageA, `stores/${STORE_A_PUB}/products/script.txt`),
          new Uint8Array([65, 66, 67]),
          { contentType: "text/plain" }
        )
      );
      await assertFails(
        uploadBytes(ref(storageA, `stores/${STORE_A_PUB}/secreto/file.png`), pngBytes, {
          contentType: "image/png",
        })
      );
    });
  } finally {
    await testEnv.cleanup();
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  console.log(`\nResumo da suíte: ${passed} aprovados, ${failed} falharam (total ${results.length}).`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("Erro fatal ao executar testes de regras:", err);
  process.exit(1);
});
