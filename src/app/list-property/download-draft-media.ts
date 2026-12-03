import { restoredMediaName } from "./draft-payload";

export async function downloadDraftMedia(id: string, userId: string) {
  const response = await fetch(`/api/property-drafts/media?draftId=${encodeURIComponent(id)}`, { headers: { "x-expected-user-id": userId } });
  if (!response.ok) throw new Error("media load failed");
  const body: unknown = await response.json();
  if (!body || typeof body !== "object" || !("media" in body) || !Array.isArray(body.media)) throw new Error("bad media response");
  let photoCount = 0;
  let permitCount = 0;
  for (const item of body.media) {
    if (!item || typeof item !== "object" || !("kind" in item) || (item.kind !== "photo" && item.kind !== "permit") || !("signedUrl" in item) || typeof item.signedUrl !== "string" || !("sizeBytes" in item) || typeof item.sizeBytes !== "number" || !Number.isSafeInteger(item.sizeBytes) || item.sizeBytes < 1 || item.sizeBytes > 10 * 1024 * 1024 || !("sha256" in item) || typeof item.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(item.sha256)) throw new Error("invalid media entry");
    if (item.kind === "photo") photoCount++;
    else permitCount++;
    if (photoCount > 6 || permitCount > 5) throw new Error("too many saved files");
  }
  const restored = await Promise.all(body.media.map(async (item) => {
    const fileResponse = await fetch(item.signedUrl);
    if (!fileResponse.ok) throw new Error("media download failed");
    const blob = await fileResponse.blob();
    if (blob.size !== item.sizeBytes) throw new Error("media size mismatch");
    const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
    if (Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("") !== item.sha256) throw new Error("media digest mismatch");
    const contentType = String((item as { contentType?: string }).contentType ?? blob.type);
    const name = restoredMediaName(item.sha256, contentType, (item as { originalName?: unknown }).originalName);
    const file = new File([blob], name, { type: contentType });
    return { kind: item.kind, file, meta: { operationId: item.operationId, sha256: item.sha256, kind: item.kind } };
  }));
  // Promise.all preserves input order, so photos/permits keep the saved order.
  const files = restored.filter((entry) => entry.kind === "photo").map((entry) => entry.file);
  const permits = restored.filter((entry) => entry.kind === "permit").map((entry) => entry.file);
  const restoredMeta = restored.map((entry) => entry.meta);
  return { files, permits, restoredMeta };
}
