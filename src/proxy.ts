import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  DEMO_AUTH_COOKIE_NAME,
  getConfiguredDemoPassword,
  verifyDemoAuthToken,
} from "@/lib/demoAuth";

const ROBOTS_HEADER_VALUE = "noindex, nofollow, noarchive, nosnippet";

function withNoIndexHeader(response: NextResponse): NextResponse {
  response.headers.set("X-Robots-Tag", ROBOTS_HEADER_VALUE);
  return response;
}

export async function proxy(request: NextRequest) {
  const expectedPassword = getConfiguredDemoPassword();
  if (!expectedPassword) {
    return withNoIndexHeader(NextResponse.next());
  }

  const { pathname } = request.nextUrl;
  const token = request.cookies.get(DEMO_AUTH_COOKIE_NAME)?.value;
  const isAuthenticated = await verifyDemoAuthToken(token, expectedPassword);

  if (pathname === "/api/unlock") {
    return withNoIndexHeader(NextResponse.next());
  }

  if (pathname === "/unlock") {
    if (isAuthenticated) {
      return withNoIndexHeader(NextResponse.redirect(new URL("/", request.url)));
    }
    return withNoIndexHeader(NextResponse.next());
  }

  if (isAuthenticated) {
    return withNoIndexHeader(NextResponse.next());
  }

  if (pathname.startsWith("/api/")) {
    return withNoIndexHeader(
      NextResponse.json(
        { ok: false, error: "閲覧パスワードの認証が必要です。" },
        { status: 401 },
      ),
    );
  }

  return withNoIndexHeader(
    NextResponse.redirect(new URL("/unlock", request.url)),
  );
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
