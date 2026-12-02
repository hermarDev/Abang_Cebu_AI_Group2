import { signProfileAvatars } from "@/lib/profile-avatar";
import { createAdminClient } from "@/lib/supabase/admin";
import { readBoundedJson } from "@/server/bounded-body";
import type { createRateLimiter } from "@/server/rate-limit";
import { signSubmittedPhotos } from "@/server/rentals/public-rentals";
import { checkRateLimit, createRoleGuard, reply } from "@/server/role-access";

export { noStoreHeaders, reply, uuidPattern } from "@/server/role-access";
const DRAFT_MEDIA_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f]{64}\.(?:jpg|png|webp)$/i;
const PROFILE_AVATAR_PATH = /^[0-9a-f-]+\/[\w-]+\.(?:jpg|png|webp)$/i;

const messagingRoles = ["renter", "landlord"] as const;
const requireActiveMessagingRole = createRoleGuard({
  allowedRoles: messagingRoles,
  unauthenticatedMessage: "Sign in to access messages.",
  forbiddenMessage: "Messaging is unavailable for this account.",
});

/** Auth + CSRF-style account binding + profile role check shared by every messaging route. */
export async function requireMessagingUser(request: Request, roles: readonly string[] = messagingRoles) {
  const session = await requireActiveMessagingRole(request);
  if (session.response) return { response: session.response } as const;

  if (!roles.includes(session.role)) {
    return { response: reply({ error: "Only renter accounts can start a listing inquiry." }, 403) } as const;
  }
  return { supabase: session.supabase, user: session.user } as const;
}

export function limited(limiter: ReturnType<typeof createRateLimiter>, request: Request, actor: string) {
  return checkRateLimit(limiter, request, actor, "Too many messages. Please wait before trying again.");
}

export async function readJson(request: Request): Promise<Record<string, unknown> | Response> {
  try {
    const parsed = await readBoundedJson(request);
    if (!parsed.ok) {
      return parsed.reason === "too_large" ? reply({ error: "Request body is too large." }, 413) : {};
    }
    const body = parsed.data;
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export const validMessageBody = (body: unknown): body is string =>
  typeof body === "string" && body.trim().length >= 1 && body.trim().length <= 2000;
export const validMessagePayload = (body: unknown, attachments: unknown[] = []) =>
  (typeof body === "string" && body.trim().length >= 1 && body.trim().length <= 2000) ||
  (Array.isArray(attachments) && attachments.length > 0 && (typeof body === "string" ? body.trim().length <= 2000 : body === undefined || body === null));
export const invalidMessage = () => reply({ error: "Enter a message between 1 and 2,000 characters or attach a photo." }, 400);

export async function enrichMessagesWithSignedAttachments(messages: Record<string, unknown>[]) {
  const paths: string[] = [];
  for (const m of messages) {
    if (Array.isArray(m?.attachments)) {
      for (const a of m.attachments as Record<string, unknown>[]) {
        if (typeof a?.storagePath === "string" && a.storagePath.length > 0) {
          paths.push(a.storagePath);
        }
      }
    }
  }
  const uniquePaths = [...new Set(paths)];
  const signed = new Map<string, string>();
  if (uniquePaths.length) {
    try {
      const { data } = await createAdminClient().storage
        .from("rental-message-attachments")
        .createSignedUrls(uniquePaths, 3600);
      for (const item of data ?? []) {
        if (item?.path && item.signedUrl) signed.set(item.path, item.signedUrl);
      }
    } catch {
      // Degrade gracefully if signing fails
    }
  }
  return messages.map((m) => {
    if (!Array.isArray(m?.attachments) || m.attachments.length === 0) return m;
    return {
      ...m,
      attachments: (m.attachments as Record<string, unknown>[]).map((a) => ({
        ...a,
        url: a.storagePath ? signed.get(a.storagePath as string) ?? null : null,
      })),
    };
  });
}

const FRIENDLY_RPC_ERRORS: Record<string, { status: number; message: string }> = {
  "cannot message your own listing": { status: 400, message: "You cannot message your own listing." },
  "you cannot message your own listing": { status: 400, message: "You cannot message your own listing." },
  "only active renters can send inquiries": { status: 403, message: "Only active renters can send inquiries." },
  "listing is not publicly available": { status: 403, message: "This listing is not currently available for inquiries." },
  "landlord account is unavailable": { status: 403, message: "The landlord account is currently unavailable." },
  "conversation is blocked": { status: 403, message: "You cannot message this user." },
  "conversation is closed": { status: 403, message: "This conversation is closed." },
  "listing not found": { status: 404, message: "Listing not found." },
  "operation id already used for a different message": { status: 409, message: "That request was already used. Please try again." },
};

export function rpcFailure(code: string | undefined, map: Record<string, number>, rawMessage?: string) {
  const normalized = rawMessage?.trim().toLowerCase();
  if (normalized && FRIENDLY_RPC_ERRORS[normalized]) {
    const entry = FRIENDLY_RPC_ERRORS[normalized];
    return reply({ error: entry.message }, entry.status);
  }
  const status = (code && map[code]) || 503;
  const error = status === 503 ? "Messaging is temporarily unavailable. Please try again." : status === 403 ? "You can't do that in this conversation." : status === 404 ? "Conversation or listing not found." : status === 409 ? "That request was already used. Please try again." : "That request was not valid.";
  return reply({ error }, status);
}

type ThreadProfile = Record<string, unknown> & { id?: string; avatarUrl?: unknown };
type Thread = Record<string, unknown> & { listingPhotoPath?: unknown; counterpart?: ThreadProfile; listingOwner?: ThreadProfile | null };

function validAvatarStoragePath(profile: ThreadProfile | null | undefined): string | null {
  if (!profile || typeof profile.id !== "string" || typeof profile.avatarUrl !== "string") return null;
  const ref = profile.avatarUrl;
  if (/^https:\/\//i.test(ref)) return null;
  return ref.startsWith(`${profile.id}/`) && PROFILE_AVATAR_PATH.test(ref) ? ref : null;
}

/** Signs listing thumbnails + counterpart avatars; strips raw paths and any contact fields. */
function sanitizeProfile(profile: ThreadProfile | null | undefined, signedAvatars: Map<string, string>) {
  const { email: _e, phone_number: _p, phoneNumber: _n, phone: _ph, avatarUrl, ...safe } = profile ?? {};
  void _e; void _p; void _n; void _ph;
  const rawAvatar = typeof avatarUrl === "string" ? avatarUrl : null;
  let resolvedAvatar: string | null = null;
  if (typeof profile?.id === "string" && rawAvatar) {
    if (/^https:\/\//i.test(rawAvatar)) {
      resolvedAvatar = rawAvatar;
    } else {
      const validPath = validAvatarStoragePath(profile);
      resolvedAvatar = validPath ? (signedAvatars.get(validPath) ?? null) : null;
    }
  }
  return { ...safe, avatarUrl: resolvedAvatar };
}

export async function enrichThreads(threads: Thread[]) {
  const paths = [...new Set(threads.map((t) => t.listingPhotoPath).filter((p): p is string => typeof p === "string" && DRAFT_MEDIA_PATH.test(p)))];
  const avatarEntries = threads.flatMap((t) => [t.counterpart, t.listingOwner])
    .filter((p): p is ThreadProfile & { id: string; avatarUrl: string } => Boolean(p && typeof p.id === "string" && typeof p.avatarUrl === "string"))
    .map((p) => ({ userId: p.id, avatarReference: p.avatarUrl }));

  const [signed, signedAvatars] = await Promise.all([
    paths.length ? signSubmittedPhotos([{ photo_paths: paths }]) : Promise.resolve(new Map<string, string>()),
    avatarEntries.length ? signProfileAvatars(avatarEntries) : Promise.resolve(new Map<string, string>()),
  ]);

  return threads.map((t) => {
    const { listingPhotoPath, counterpart, listingOwner, ...rest } = t;
    const photo = typeof listingPhotoPath === "string" ? listingPhotoPath : null;
    const signedPhoto = photo && /^https:\/\//i.test(photo) ? photo : photo ? (signed.get(photo) ?? null) : null;
    return {
      ...rest,
      listingThumbnailUrl: signedPhoto,
      listingPhotoUrl: signedPhoto,
      counterpart: sanitizeProfile(counterpart, signedAvatars),
      ...(listingOwner === undefined ? {} : { listingOwner: listingOwner === null ? null : sanitizeProfile(listingOwner, signedAvatars) }),
    };
  });
}
