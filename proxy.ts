import { NextResponse } from "next/server";
import { requireSavedAccess } from "@/lib/saved-auth";

export function proxy(request: Request) {
  return requireSavedAccess(request) ?? NextResponse.next({ headers: { "Cache-Control": "private, no-store", Vary: "Authorization" } });
}

export const config = { matcher: ["/saved-data/:path*", "/api/saved-data/:path*"] };
