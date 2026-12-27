import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { auth, db, handleFirestoreError, OperationType } from "./firebase";
import { LIMITS, PATTERNS } from "./validation";

export type MediaFolder = "logo" | "cover" | "products";

const mediaCache = new Map<string, string>();
const inflightRequests = new Map<string, Promise<string>>();

export function isMediaRef(url: string): boolean {
  return PATTERNS.MEDIA_REF.test(url);
}

export function parseMediaRef(url: string): { storeId: string; mediaId: string } | null {
  const match = url.match(PATTERNS.MEDIA_REF);
  if (!match) return null;
  return { storeId: match[1], mediaId: match[2] };
}

export async function compressImageToDataUrl(
  file: File,
  folder: MediaFolder
): Promise<{ dataUrl: string; contentType: "image/jpeg" | "image/png" | "image/webp" }> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Selecione apenas arquivos de imagem (PNG, JPG ou WebP).");
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("A imagem deve ter no máximo 10 MB.");
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);

      const initialMax = folder === "logo" ? 420 : folder === "cover" ? 960 : 760;
      const keepPng = folder === "logo" && file.type === "image/png";
      const targetMime: "image/jpeg" | "image/png" | "image/webp" = keepPng
        ? "image/png"
        : "image/jpeg";

      const maxChars = LIMITS.MEDIA_DATA_URL_MAX - 20000;
      const dimensionSteps = [initialMax, Math.round(initialMax * 0.75), Math.round(initialMax * 0.55)];
      const qualitySteps = [0.78, 0.65, 0.52, 0.4];

      for (const maxDim of dimensionSteps) {
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.max(1, Math.round((height * maxDim) / width));
            width = maxDim;
          } else {
            width = Math.max(1, Math.round((width * maxDim) / height));
            height = maxDim;
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Não foi possível preparar a imagem para envio."));
          return;
        }

        if (targetMime === "image/jpeg") {
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(0, 0, width, height);
        }
        ctx.drawImage(img, 0, 0, width, height);

        if (targetMime === "image/png") {
          const pngUrl = canvas.toDataURL("image/png");
          if (pngUrl.length <= maxChars) {
            resolve({ dataUrl: pngUrl, contentType: "image/png" });
            return;
          }
          // Fall back to JPEG if transparent PNG is too large
          for (const q of qualitySteps) {
            const jpgUrl = canvas.toDataURL("image/jpeg", q);
            if (jpgUrl.length <= maxChars) {
              resolve({ dataUrl: jpgUrl, contentType: "image/jpeg" });
              return;
            }
          }
        } else {
          for (const q of qualitySteps) {
            const jpgUrl = canvas.toDataURL("image/jpeg", q);
            if (jpgUrl.length <= maxChars) {
              resolve({ dataUrl: jpgUrl, contentType: "image/jpeg" });
              return;
            }
          }
        }
      }

      reject(new Error("A imagem é muito grande mesmo após compactação. Tente outra foto."));
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Não foi possível abrir a imagem selecionada. Tente JPG ou PNG."));
    };

    img.src = objectUrl;
  });
}

export async function saveDataUrlToStoreMedia(
  storeId: string,
  folder: MediaFolder,
  dataUrl: string,
  contentType: "image/jpeg" | "image/png" | "image/webp" = "image/jpeg"
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error("Entre com sua conta Google para salvar imagens na nuvem.");
  }

  const mediaRef = doc(collection(db, "stores", storeId, "media"));
  const path = `stores/${storeId}/media/${mediaRef.id}`;
  try {
    await setDoc(mediaRef, {
      storeId,
      ownerId: uid,
      folder,
      contentType,
      dataUrl,
      createdAt: serverTimestamp(),
    });
    const refUrl = `fsmedia://${storeId}/${mediaRef.id}`;
    mediaCache.set(refUrl, dataUrl);
    return refUrl;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function uploadStoreAsset(
  storeId: string,
  folder: MediaFolder,
  file: File
): Promise<string> {
  const { dataUrl, contentType } = await compressImageToDataUrl(file, folder);
  return saveDataUrlToStoreMedia(storeId, folder, dataUrl, contentType);
}

export async function resolveMediaUrl(src: string): Promise<string> {
  if (!src) return "";
  if (!isMediaRef(src)) return src;

  const cached = mediaCache.get(src);
  if (cached) return cached;

  const inflight = inflightRequests.get(src);
  if (inflight) return inflight;

  const parsed = parseMediaRef(src);
  if (!parsed) return "";

  const request = (async () => {
    try {
      const snap = await getDoc(doc(db, "stores", parsed.storeId, "media", parsed.mediaId));
      if (!snap.exists()) return "";
      const dataUrl = String(snap.data()?.dataUrl || "");
      if (dataUrl) {
        mediaCache.set(src, dataUrl);
      }
      return dataUrl;
    } catch (err) {
      console.warn("Não foi possível carregar mídia:", src, err);
      return "";
    } finally {
      inflightRequests.delete(src);
    }
  })();

  inflightRequests.set(src, request);
  return request;
}

export async function deleteStoreMediaByRef(src: string): Promise<void> {
  const parsed = parseMediaRef(src);
  if (!parsed) return;
  try {
    await deleteDoc(doc(db, "stores", parsed.storeId, "media", parsed.mediaId));
    mediaCache.delete(src);
  } catch {
    // Non-blocking cleanup failure
  }
}
