import { beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  profile: { full_name: "Test User", phone_number: null as string | null, avatar_url: null as string | null },
  update: vi.fn(),
  updateUser: vi.fn(async () => ({ error: null })),
  signIn: vi.fn(async () => ({ data: { user: { id: "user-1" } }, error: null })),
  signOut: vi.fn(async () => ({ error: null })),
  user: { id: "user-1", email: "test@example.invalid", identities: [{ provider: "email" }] } as { id: string; email: string; identities?: { provider: string }[] } | null,
  upload: vi.fn(async () => ({ error: null })),
  remove: vi.fn(async () => ({ error: null })),
  signProfileAvatar: vi.fn(async () => "https://example.test/signed.png"),
  invalidateProfileAvatarCache: vi.fn(),
  createAdminClient: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth: { signInWithPassword: fixture.signIn, signOut: fixture.signOut } }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => fixture.createAdminClient(),
}));
vi.mock("@/lib/profile-avatar", () => ({
  PROFILE_AVATAR_BUCKET: "avatars",
  signProfileAvatar: fixture.signProfileAvatar,
  invalidateProfileAvatarCache: fixture.invalidateProfileAvatarCache,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: fixture.user }, error: null }), updateUser: fixture.updateUser },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { ...fixture.profile }, error: null }) }) }),
      update: (value: typeof fixture.profile) => {
        fixture.update(value);
        return { eq: () => ({ select: () => ({ maybeSingle: async () => {
          fixture.profile = value;
          return { data: { id: "user-1" }, error: null };
        } }) }) };
      },
    }),
  }),
}));

import { revalidatePath } from "next/cache";
import { accountAvatarLimiter, accountPasswordLimiter } from "@/server/api-limiters";
import { removeAccountAvatar, updateAccountAvatar, updateAccountPassword, updateAccountProfile } from "./actions";

const verificationAndSupportDeskPaths = [
  "/verification/dashboard",
  "/verification/queue",
  "/verification/map",
  "/support-desk/dashboard",
  "/support-desk/tickets",
] as const;

function expectVerificationAndSupportDeskPathsRevalidated() {
  for (const path of verificationAndSupportDeskPaths) expect(revalidatePath).toHaveBeenCalledWith(path);
}

describe("account password safety gate", () => {
  beforeEach(() => {
    accountPasswordLimiter.reset();
    fixture.signOut.mockClear();
  });
  it("rejects invalid new passwords before contacting the provider", async () => {
    fixture.updateUser.mockClear();
    const data = new FormData();
    data.set("currentPassword", "Synthetic2!");
    data.set("password", "weak");
    data.set("confirmPassword", "weak");
    const result = await updateAccountPassword(data);
    expect(result.success).toBe(false);
    expect(result.message).toContain("8–72");
    expect(fixture.updateUser).not.toHaveBeenCalled();
  });

  it("rejects mismatched passwords before contacting the provider", async () => {
    const data = new FormData();
    data.set("currentPassword", "Synthetic2!");
    data.set("password", "Synthetic1!");
    data.set("confirmPassword", "Different1!");
    const result = await updateAccountPassword(data);
    expect(result.success).toBe(false);
    expect(result.message).toContain("match");
  });
  it("verifies the current password before updating without a feature flag", async () => {
    vi.stubEnv("ACCOUNT_PASSWORD_UPDATE_VERIFIED", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key");
    fixture.signIn.mockClear();
    fixture.updateUser.mockClear();
    const data = new FormData();
    data.set("password", "Synthetic1!");
    data.set("confirmPassword", "Synthetic1!");
    data.set("currentPassword", "Synthetic2!");
    const result = await updateAccountPassword(data);
    expect(result.success).toBe(true);
    expect(fixture.signIn).toHaveBeenCalledWith({ email: "test@example.invalid", password: "Synthetic2!" });
    expect(fixture.signOut).toHaveBeenCalledTimes(1);
    expect(fixture.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(fixture.updateUser).toHaveBeenCalledWith({ password: "Synthetic1!", current_password: "Synthetic2!" });
    vi.unstubAllEnvs();
  });
  it("never updates if verification returns a different account", async () => {
    vi.stubEnv("ACCOUNT_PASSWORD_UPDATE_VERIFIED", "true");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key");
    fixture.updateUser.mockClear();
    fixture.signIn.mockResolvedValueOnce({ data: { user: { id: "another-user" } }, error: null });
    const data = new FormData();
    data.set("password", "Synthetic1!"); data.set("confirmPassword", "Synthetic1!"); data.set("currentPassword", "Synthetic2!");
    const result = await updateAccountPassword(data);
    expect(result.success).toBe(false);
    expect(result.field).toBeUndefined();
    expect(fixture.updateUser).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });
  it("identifies invalid credentials without updating the password", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key");
    fixture.updateUser.mockClear();
    fixture.signIn.mockResolvedValueOnce({ data: { user: null }, error: { code: "invalid_credentials" } } as never);
    const data = new FormData();
    data.set("password", "Synthetic1!"); data.set("confirmPassword", "Synthetic1!"); data.set("currentPassword", "Synthetic2!");
    expect(await updateAccountPassword(data)).toMatchObject({ success: false, field: "currentPassword" });
    expect(fixture.updateUser).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });
  it("returns generic failure when the password update promise rejects", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key");
    fixture.updateUser.mockRejectedValueOnce(new Error("mock response lost"));
    const data = new FormData();
    data.set("password", "Synthetic1!"); data.set("confirmPassword", "Synthetic1!"); data.set("currentPassword", "Synthetic2!");
    try {
      const result = await updateAccountPassword(data);
      expect(result).toEqual({ success: false, message: "We couldn’t update your password. Please try again." });
      expect(fixture.updateUser).toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("never updates if current-password verification fails", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key");
    fixture.updateUser.mockClear();
    fixture.signIn.mockResolvedValueOnce({ data: { user: null }, error: { code: "service_unavailable" } } as never);
    const data = new FormData();
    data.set("password", "Synthetic1!");
    data.set("confirmPassword", "Synthetic1!");
    data.set("currentPassword", "Synthetic2!");
    const result = await updateAccountPassword(data);
    expect(result.success).toBe(false);
    expect(result.field).toBeUndefined();
    expect(result.message).toBe("Password verification is temporarily unavailable. Please try again later.");
    expect(fixture.updateUser).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });

  it("rate-limits repeated password change attempts per user", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key");
    fixture.signIn.mockClear();
    fixture.updateUser.mockClear();
    const data = new FormData();
    data.set("password", "Synthetic1!");
    data.set("confirmPassword", "Synthetic1!");
    data.set("currentPassword", "Synthetic2!");

    for (let i = 0; i < 5; i++) {
      const ok = await updateAccountPassword(data);
      expect(ok.success).toBe(true);
    }

    const limited = await updateAccountPassword(data);
    expect(limited.success).toBe(false);
    expect(limited.message).toMatch(/too many password change attempts/i);
    expect(fixture.signIn).toHaveBeenCalledTimes(5);
    expect(fixture.updateUser).toHaveBeenCalledTimes(5);
    vi.unstubAllEnvs();
  });
});

function form(phone: string) {
  const data = new FormData();
  data.set("fullName", "Test User");
  data.set("phoneNumber", phone);
  return data;
}

describe("account Philippine mobile number", () => {
  beforeEach(() => { fixture.profile = { full_name: "Test User", phone_number: null, avatar_url: null }; fixture.update.mockClear(); });

  it.each(["09123456789", "9123456789", "+639123456789", "912 345 6789", "639123456789", "+63 (912) 345-6789"])("saves %s in E.164", async (number) => {
    const result = await updateAccountProfile(form(number));
    expect(result.success).toBe(true);
    expect(fixture.profile.phone_number).toBe("+639123456789");
  });

  it("preserves an unchanged international number when updating the name", async () => {
    fixture.profile.phone_number = "+14155552671";
    const data = form("+14155552671");
    data.set("fullName", "Updated User");
    const result = await updateAccountProfile(data);
    expect(result.success).toBe(true);
    expect(fixture.profile).toEqual({ full_name: "Updated User", phone_number: "+14155552671" });
  });

  it("edits and clears the saved number", async () => {
    await updateAccountProfile(form("09123456789"));
    await updateAccountProfile(form("09171234567"));
    expect(fixture.profile.phone_number).toBe("+639171234567");
    await updateAccountProfile(form(""));
    expect(fixture.profile.phone_number).toBeNull();
  });

  it.each(["+141****2671", "0212345678", "12345", "91234567890", "912abc3456789"])("rejects %s without writing", async (number) => {
    const result = await updateAccountProfile(form(number));
    expect(result.success).toBe(false);
    expect(fixture.update).not.toHaveBeenCalled();
  });
});

describe("account profile cache revalidation", () => {
  beforeEach(() => {
    fixture.profile = { full_name: "Test User", phone_number: null, avatar_url: null };
    fixture.update.mockClear();
    vi.mocked(revalidatePath).mockClear();
  });

  it("revalidates verification and support-desk routes after profile updates", async () => {
    const data = form("");
    data.set("fullName", "Updated User");

    const result = await updateAccountProfile(data);

    expect(result.success).toBe(true);
    expectVerificationAndSupportDeskPathsRevalidated();
  });
});

describe("account avatar actions", () => {
  beforeEach(() => {
    accountAvatarLimiter.reset();
    fixture.profile = { full_name: "Test User", phone_number: null, avatar_url: "user-1/old.png" };
    fixture.upload.mockClear();
    fixture.remove.mockClear();
    fixture.signProfileAvatar.mockClear();
    fixture.createAdminClient.mockImplementation(() => ({
      storage: {
        from: () => ({
          upload: fixture.upload,
          remove: fixture.remove,
        }),
      },
    }));
    vi.mocked(revalidatePath).mockClear();
  });

  it("updates avatar and revalidates account, home, landlord, admin, verification, and support-desk routes", async () => {
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], "avatar.png", { type: "image/png" });
    const data = new FormData();
    data.set("avatar", file);

    const result = await updateAccountAvatar(data);
    expect(result.success).toBe(true);
    expect(result.avatarUrl).toBe("https://example.test/signed.png");
    expect(revalidatePath).toHaveBeenCalledWith("/account");
    expect(revalidatePath).toHaveBeenCalledWith("/");
    for (const path of ["/landlord/dashboard", "/landlord/properties", "/landlord/messages", "/admin/dashboard", "/admin/reviews", "/admin/accounts", "/admin/reports", "/admin/audit"]) {
      expect(revalidatePath).toHaveBeenCalledWith(path);
    }
    expectVerificationAndSupportDeskPathsRevalidated();
  });

  it("blocks avatar uploads after exceeding the account rate limit", async () => {
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], "avatar.png", { type: "image/png" });
    const data = new FormData();
    data.set("avatar", file);

    for (let i = 0; i < 10; i++) {
      expect((await updateAccountAvatar(data)).success).toBe(true);
    }

    const blocked = await updateAccountAvatar(data);

    expect(blocked).toMatchObject({ success: false, message: expect.stringMatching(/^Too many photo upload attempts\. Try again in \d+ minute\(s\)\.$/) });
    expect(fixture.upload).toHaveBeenCalledTimes(10);
  });

  it("rejects disguised non-image avatar bytes", async () => {
    const file = new File([new TextEncoder().encode("<html>not an image</html>")], "avatar.jpg", { type: "image/jpeg" });
    const data = new FormData();
    data.set("avatar", file);

    const result = await updateAccountAvatar(data);
    expect(result.success).toBe(false);
    expect(fixture.upload).not.toHaveBeenCalled();
  });

  it("removes avatar and revalidates account, home, landlord, admin, verification, and support-desk routes", async () => {
    const result = await removeAccountAvatar();
    expect(result.success).toBe(true);
    expect(result.avatarUrl).toBeNull();
    expect(revalidatePath).toHaveBeenCalledWith("/account");
    expect(revalidatePath).toHaveBeenCalledWith("/");
    for (const path of ["/landlord/dashboard", "/landlord/properties", "/landlord/messages", "/admin/dashboard", "/admin/reviews", "/admin/accounts", "/admin/reports", "/admin/audit"]) {
      expect(revalidatePath).toHaveBeenCalledWith(path);
    }
    expectVerificationAndSupportDeskPathsRevalidated();
  });

  it("still succeeds when deleting the old avatar from storage throws", async () => {
    fixture.remove.mockRejectedValueOnce(new Error("storage unavailable"));
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], "avatar.png", { type: "image/png" });
    const data = new FormData();
    data.set("avatar", file);
    expect((await updateAccountAvatar(data)).success).toBe(true);

    fixture.remove.mockRejectedValueOnce(new Error("storage unavailable"));
    expect((await removeAccountAvatar()).success).toBe(true);
  });

  it("returns a clean error when createAdminClient throws during avatar upload", async () => {
    fixture.createAdminClient.mockImplementationOnce(() => {
      throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY");
    });
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], "avatar.png", { type: "image/png" });
    const data = new FormData();
    data.set("avatar", file);

    const result = await updateAccountAvatar(data);
    expect(result).toEqual({
      success: false,
      message: "Profile photos aren’t ready yet. Please try again later.",
    });
  });
});
