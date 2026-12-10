import { NextResponse, type NextRequest } from "next/server";
import {
  DEMO_AUTH_COOKIE_NAME,
  getConfiguredDemoPassword,
  verifyDemoAuthToken,
} from "@/lib/demoAuth";
import { getAiRuntimeConfig, pingAiProvider } from "@/lib/agentRunner";

async function isAuthorized(request: NextRequest): Promise<boolean> {
  const expected = getConfiguredDemoPassword();
  if (!expected) return true;
  const token = request.cookies.get(DEMO_AUTH_COOKIE_NAME)?.value;
  return verifyDemoAuthToken(token, expected);
}

export async function GET(request: NextRequest) {
  if (!(await isAuthorized(request))) {
    return NextResponse.json(
      { ok: false, error: "閲覧パスワードの認証が必要です。" },
      { status: 401 },
    );
  }
  const config = getAiRuntimeConfig();
  return NextResponse.json({
    ok: true,
    provider: config.provider,
    model: config.modelId,
    configured: config.configured,
  });
}

export async function POST(request: NextRequest) {
  if (!(await isAuthorized(request))) {
    return NextResponse.json(
      { ok: false, error: "閲覧パスワードの認証が必要です。" },
      { status: 401 },
    );
  }
  const config = getAiRuntimeConfig();
  try {
    const res = await pingAiProvider(config);
    return NextResponse.json({
      ok: true,
      provider: config.provider,
      model: config.modelId,
      latencyMs: res.latencyMs,
      reply: res.reply,
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        provider: config.provider,
        model: config.modelId,
        error: err instanceof Error ? err.message : "接続テストに失敗しました。",
      },
      { status: 502 },
    );
  }
}
