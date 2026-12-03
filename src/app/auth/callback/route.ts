import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSafeRedirectUrl } from "@/types/auth";
import { getPostLoginRedirect, isAllowedSessionRole } from "@/lib/auth/sign-in";
import { getSiteOrigin } from "@/server/site-origin";
import { PASSWORD_RESET_CALLBACK_PATH } from "@/lib/auth/password-reset";

export async function GET(request: Request) {
  const url = new URL(request.url);
  let origin: string;
  try {
    origin = getSiteOrigin();
  } catch {
    return NextResponse.json(
      { success: false, error: { code: "AUTH_CALLBACK_UNAVAILABLE", message: "Authentication is temporarily unavailable." } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  const redirect = (target: string) => {
    const response = NextResponse.redirect(new URL(target, origin));
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  };
  if (url.searchParams.get("type") === "recovery") {
    return redirect(`${PASSWORD_RESET_CALLBACK_PATH}${url.search}`);
  }

  const code = url.searchParams.get("code");
  const next = url.searchParams.get("next") || "/";

  if (!code) {
    return redirect("/login?error=invalid_auth_link");
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return redirect("/login?error=expired_auth_link");
    }
    let target = isSafeRedirectUrl(next) ? next : "/";
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (!authError && user) {
      const { data: profile, error: profileError } = await supabase.from("profiles").select("role, is_suspended").eq("id", user.id).maybeSingle();
      const role = !profileError && !profile?.is_suspended && isAllowedSessionRole(profile?.role) ? profile.role : undefined;
      target = getPostLoginRedirect(next, role);
    }
    return redirect(target);
  } catch {
    return redirect("/login?error=auth_callback_failed");
  }
}
