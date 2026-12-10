import { NextResponse } from "next/server";
import {
  createDemoAuthToken,
  DEMO_AUTH_COOKIE_NAME,
  DEMO_AUTH_TTL_SECONDS,
  getConfiguredDemoPassword,
  verifyDemoPassword,
} from "@/lib/demoAuth";

interface UnlockPayload {
  password?: unknown;
}

export async function POST(request: Request) {
  const expectedPassword = getConfiguredDemoPassword();
  if (!expectedPassword) {
    return NextResponse.json({ ok: true });
  }

  let body: UnlockPayload = {};
  try {
    body = (await request.json()) as UnlockPayload;
  } catch {
    return NextResponse.json(
      { ok: false, error: "リクエスト形式が正しくありません。" },
      { status: 400 },
    );
  }

  const inputPassword =
    typeof body.password === "string" ? body.password.trim() : "";
  if (!inputPassword) {
    return NextResponse.json(
      { ok: false, error: "パスワードを入力してください。" },
      { status: 400 },
    );
  }

  const valid = await verifyDemoPassword(inputPassword, expectedPassword);
  if (!valid) {
    return NextResponse.json(
      { ok: false, error: "パスワードが正しくありません。" },
      { status: 401 },
    );
  }

  const token = await createDemoAuthToken(expectedPassword);
  const isHttps =
    request.headers.get("x-forwarded-proto") === "https" ||
    request.url.startsWith("https://");
  const response = NextResponse.json({ ok: true });
  response.cookies.set(DEMO_AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: DEMO_AUTH_TTL_SECONDS,
  });
  return response;
}

export async function DELETE(request: Request) {
  const isHttps =
    request.headers.get("x-forwarded-proto") === "https" ||
    request.url.startsWith("https://");
  const response = NextResponse.json({ ok: true });
  response.cookies.set(DEMO_AUTH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 0,
  });
  return response;
}
