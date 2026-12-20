import { NextResponse, type NextRequest } from "next/server";
import { ROLE_COOKIE, readRoleToken } from "@/lib/roleToken";

/**
 * Sales logins may use the Billing panel only. The older admin pages (/admin/...) are blocked for
 * them here on the server, before the page loads, so typing the address does not get around it.
 * Admin and staff are not affected.
 */
export function proxy(request: NextRequest) {
  const role = readRoleToken(request.cookies.get(ROLE_COOKIE)?.value);
  if (role === "sales") {
    const url = request.nextUrl.clone();
    url.pathname = "/pos";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*"],
};
