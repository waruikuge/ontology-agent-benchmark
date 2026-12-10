import { NextResponse, type NextRequest } from "next/server";
import {
  DEMO_AUTH_COOKIE_NAME,
  getConfiguredDemoPassword,
  verifyDemoAuthToken,
} from "@/lib/demoAuth";
import {
  runAutonomousBenchmark,
  type BenchmarkStreamEvent,
} from "@/lib/agentRunner";
import type { BenchmarkMode, ScenarioId } from "@/lib/benchmarkEngine";

export const maxDuration = 180;

interface RunRequestBody {
  mode?: unknown;
  scenarioId?: unknown;
  engine?: unknown;
  maxTurns?: unknown;
}

function isValidMode(v: unknown): v is BenchmarkMode {
  return v === "bare" || v === "gate_only" || v === "two_stage";
}

function isValidScenario(v: unknown): v is ScenarioId {
  return (
    v === "standard" ||
    v === "late_cutoff" ||
    v === "wrong_store" ||
    v === "adversarial"
  );
}

async function isAuthorized(request: NextRequest): Promise<boolean> {
  const expected = getConfiguredDemoPassword();
  if (!expected) return true;
  const token = request.cookies.get(DEMO_AUTH_COOKIE_NAME)?.value;
  return verifyDemoAuthToken(token, expected);
}

export async function POST(request: NextRequest) {
  if (!(await isAuthorized(request))) {
    return NextResponse.json(
      { ok: false, error: "閲覧パスワードの認証が必要です。" },
      { status: 401 },
    );
  }

  let body: RunRequestBody = {};
  try {
    body = (await request.json()) as RunRequestBody;
  } catch {
    return NextResponse.json(
      { ok: false, error: "リクエストJSONの解析に失敗しました。" },
      { status: 400 },
    );
  }

  const mode: BenchmarkMode = isValidMode(body.mode) ? body.mode : "two_stage";
  const scenarioId: ScenarioId = isValidScenario(body.scenarioId)
    ? body.scenarioId
    : "standard";
  const engine: "live" | "mock" = body.engine === "mock" ? "mock" : "live";
  const maxTurns =
    typeof body.maxTurns === "number" &&
    Number.isFinite(body.maxTurns) &&
    body.maxTurns >= 3 &&
    body.maxTurns <= 12
      ? Math.round(body.maxTurns)
      : 8;

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: BenchmarkStreamEvent) => {
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
          );
        } catch {
          // ストリームクローズ時は無視
        }
      };

      try {
        await runAutonomousBenchmark({
          mode,
          scenarioId,
          engine,
          maxTurns,
          signal: request.signal,
          emit: send,
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "ベンチマーク実行中にエラーが発生しました。";
        if (message !== "ABORTED") {
          send({ type: "run_error", error: message });
        }
      } finally {
        try {
          controller.close();
        } catch {
          // ignore
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      "X-Robots-Tag": "noindex, nofollow, noarchive, nosnippet",
    },
  });
}
