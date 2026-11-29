import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { logout } from "@/lib/auth/logout";
import { readBoundedBody } from "@/server/bounded-body";

export async function POST(request: Request) {
  const bounded = await readBoundedBody(request, 16 * 1024);
  if (!bounded.ok) {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_REQUEST", message: "Request body is too large." } },
      { status: 413 },
    );
  }

  if (bounded.bytes.byteLength > 0) {
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bounded.bytes);
      if (text.trim().length > 0) {
        const payload = JSON.parse(text);
        if (payload !== null && (typeof payload !== "object" || Array.isArray(payload))) {
          return NextResponse.json(
            { success: false, error: { code: "INVALID_REQUEST", message: "Invalid logout request." } },
            { status: 400 },
          );
        }
      }
    } catch {
      return NextResponse.json(
        { success: false, error: { code: "INVALID_REQUEST", message: "Invalid logout request." } },
        { status: 400 },
      );
    }
  }

  try {
    await logout(await cookies());
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { success: false, error: { code: "LOGOUT_FAILED", message: "Unable to revoke the session. Please try again." } },
      { status: 500 },
    );
  }
}
