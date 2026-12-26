import { supabase } from "./supabase";

const BUCKET = "product-images";

/** Shrinks the picture in the browser (max 600px JPEG) so storage stays small. */
async function shrink(file: File): Promise<Blob> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 600 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("Could not read this picture."))), "image/jpeg", 0.75));
}

export async function uploadImage(companyId: string, productId: string, file: File, oldPath: string | null): Promise<string | null> {
  const path = `${companyId}/${productId}-${Date.now()}.jpg`;
  const up = await supabase.storage.from(BUCKET).upload(path, await shrink(file), { contentType: "image/jpeg" });
  if (up.error) return up.error.message;
  const saved = await supabase.from("products").update({ image_path: path }).eq("id", productId).select("id").single();
  if (saved.error) return saved.error.message;
  if (oldPath) await supabase.storage.from(BUCKET).remove([oldPath]);
  return null;
}

/** Private bucket: short-lived links for the signed-in user. */
export async function imageUrls(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600);
  return Object.fromEntries((data ?? []).map((d) => [d.path ?? "", d.signedUrl]));
}
