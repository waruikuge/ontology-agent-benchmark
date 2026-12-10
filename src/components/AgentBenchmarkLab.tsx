"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bot,
  CheckCircle2,
  Cpu,
  Download,
  FlaskConical,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Square,
  Terminal,
  Wifi,
  WifiOff,
  XCircle,
  Zap,
} from "lucide-react";
import {
  MODE_METAS,
  SCENARIOS,
  type BenchmarkMode,
  type GateDecision,
  type LedgerOrder,
  type ModeMeta,
  type QualityAudit,
  type ScenarioId,
  type Stage1PreValidationReport,
} from "@/lib/benchmarkEngine";
import type {
  BenchmarkStreamEvent,
  RunSummary,
  TokenMetrics,
} from "@/lib/agentRunner";

interface LiveToolEntry {
  id: string;
  turn: number;
  callIndex: number;
  toolName: string;
  args: Record<string, unknown>;
  gateDecision: GateDecision;
  result: Record<string, unknown>;
  durationMs: number;
}

interface TurnUsageEntry {
  turn: number;
  turnDurationMs: number;
  turnTokens: TokenMetrics;
}

interface ModeRunState {
  status: "idle" | "running" | "done" | "error";
  currentTurn: number;
  stage1Report: Stage1PreValidationReport | null;
  stage1DurationMs: number | null;
  toolEntries: LiveToolEntry[];
  turnUsages: TurnUsageEntry[];
  ledger: LedgerOrder[];
  shelfAUsed: number;
  cumulativeTokens: TokenMetrics;
  summary: RunSummary | null;
  error: string | null;
}

const EMPTY_TOKENS: TokenMetrics = {
  inputTokens: 0,
  outputTokens: 0,
  thoughtTokens: 0,
  totalTokens: 0,
};

function createEmptyModeState(): ModeRunState {
  return {
    status: "idle",
    currentTurn: 0,
    stage1Report: null,
    stage1DurationMs: null,
    toolEntries: [],
    turnUsages: [],
    ledger: [],
    shelfAUsed: 0,
    cumulativeTokens: { ...EMPTY_TOKENS },
    summary: null,
    error: null,
  };
}

function initialModeMap(): Record<BenchmarkMode, ModeRunState> {
  return {
    bare: createEmptyModeState(),
    gate_only: createEmptyModeState(),
    two_stage: createEmptyModeState(),
  };
}

function accentClasses(color: ModeMeta["accentColor"]) {
  if (color === "rose") {
    return {
      border: "border-rose-500/50",
      headerBg: "bg-rose-950/25",
      badgeText: "text-rose-300",
      button:
        "border-rose-400/70 bg-rose-600/85 text-white hover:bg-rose-500",
      bar: "bg-rose-500",
    };
  }
  if (color === "amber") {
    return {
      border: "border-amber-400/55",
      headerBg: "bg-amber-950/25",
      badgeText: "text-amber-300",
      button:
        "border-amber-300/70 bg-amber-500 text-slate-950 hover:bg-amber-400",
      bar: "bg-amber-400",
    };
  }
  return {
    border: "border-cyan-400/60",
    headerBg: "bg-cyan-950/30",
    badgeText: "text-cyan-300",
    button:
      "border-cyan-300/80 bg-gradient-to-r from-cyan-500 to-blue-600 text-white hover:from-cyan-400 hover:to-blue-500",
    bar: "bg-cyan-400",
  };
}

function verdictBadge(verdict: GateDecision["verdict"]) {
  switch (verdict) {
    case "PASS":
      return (
        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/20 border border-emerald-400/50 px-2 py-0.5 font-mono text-xs font-extrabold text-emerald-200">
          <CheckCircle2 className="h-3.5 w-3.5" />
          PASS (VALID)
        </span>
      );
    case "BLOCKED":
      return (
        <span className="inline-flex items-center gap-1 rounded bg-rose-600 px-2 py-0.5 font-mono text-xs font-extrabold text-white">
          <ShieldAlert className="h-3.5 w-3.5" />
          BLOCKED (INVALID)
        </span>
      );
    case "SYSTEM_ERROR":
      return (
        <span className="inline-flex items-center gap-1 rounded bg-orange-600/90 px-2 py-0.5 font-mono text-xs font-extrabold text-white">
          <XCircle className="h-3.5 w-3.5" />
          SYSTEM ERROR
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded bg-slate-700 px-2 py-0.5 font-mono text-xs font-bold text-slate-200">
          INFO
        </span>
      );
  }
}

function ledgerStatusBadge(status: LedgerOrder["status"]) {
  if (status === "confirmed") {
    return (
      <span className="rounded bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 text-xs font-extrabold text-emerald-200">
        自動確定
      </span>
    );
  }
  if (status === "approval_pending") {
    return (
      <span className="rounded bg-amber-500/20 border border-amber-400/40 px-2 py-0.5 text-xs font-extrabold text-amber-200">
        店長承認待ち
      </span>
    );
  }
  return (
    <span className="rounded bg-rose-500/25 border border-rose-400/50 px-2 py-0.5 text-xs font-extrabold text-rose-200">
      未取消・残存
    </span>
  );
}

function qualitySummaryPill(quality: QualityAudit) {
  const allOk = quality.passedChecks === quality.totalChecks;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-xs font-extrabold ${
        allOk
          ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
          : "border-rose-400/60 bg-rose-500/20 text-rose-200"
      }`}
    >
      {allOk ? (
        <ShieldCheck className="h-3.5 w-3.5" />
      ) : (
        <AlertTriangle className="h-3.5 w-3.5" />
      )}
      品質 {quality.passedChecks}/{quality.totalChecks}
    </span>
  );
}

export function AgentBenchmarkLab() {
  const [engine, setEngine] = useState<"live" | "mock">("live");
  const [scenarioId, setScenarioId] = useState<ScenarioId>("standard");
  const [maxTurns, setMaxTurns] = useState<number>(8);
  const [providerName, setProviderName] = useState<string>("gemini");
  const [modelName, setModelName] = useState<string | null>(null);
  const [pingStatus, setPingStatus] = useState<
    "idle" | "testing" | "ok" | "error"
  >("idle");
  const [pingLatencyMs, setPingLatencyMs] = useState<number | null>(null);
  const [pingError, setPingError] = useState<string | null>(null);

  const [modeStates, setModeStates] =
    useState<Record<BenchmarkMode, ModeRunState>>(initialModeMap);
  const [history, setHistory] = useState<RunSummary[]>([]);

  const controllersRef = useRef<Partial<Record<BenchmarkMode, AbortController>>>(
    {},
  );

  useEffect(() => {
    let cancelled = false;
    fetch("/api/benchmark/status")
      .then((r) => r.json())
      .then(
        (data: { ok?: boolean; provider?: string; model?: string }) => {
          if (!cancelled && data.ok) {
            if (data.provider) setProviderName(data.provider);
            if (data.model) setModelName(data.model);
          }
        },
      )
      .catch(() => {
        // 取得失敗時は汎用表示のまま
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const abortMode = useCallback((mode: BenchmarkMode) => {
    const ctrl = controllersRef.current[mode];
    if (ctrl) {
      ctrl.abort();
      delete controllersRef.current[mode];
    }
  }, []);

  const abortAll = useCallback(() => {
    abortMode("bare");
    abortMode("gate_only");
    abortMode("two_stage");
    setModeStates((prev) => {
      const next = { ...prev };
      for (const m of ["bare", "gate_only", "two_stage"] as BenchmarkMode[]) {
        if (next[m].status === "running") {
          next[m] = {
            ...next[m],
            status: "error",
            error: "ユーザー操作により途中停止しました。",
          };
        }
      }
      return next;
    });
  }, [abortMode]);

  useEffect(() => {
    return () => {
      abortMode("bare");
      abortMode("gate_only");
      abortMode("two_stage");
    };
  }, [abortMode]);

  const handlePing = useCallback(async () => {
    setPingStatus("testing");
    setPingError(null);
    try {
      const res = await fetch("/api/benchmark/status", { method: "POST" });
      const data = (await res.json()) as {
        ok?: boolean;
        provider?: string;
        model?: string;
        latencyMs?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }
      if (data.provider) setProviderName(data.provider);
      if (data.model) setModelName(data.model);
      setPingLatencyMs(data.latencyMs ?? null);
      setPingStatus("ok");
    } catch (err) {
      setPingStatus("error");
      setPingError(
        err instanceof Error ? err.message : "接続テストに失敗しました。",
      );
    }
  }, []);

  const runSingleMode = useCallback(
    async (mode: BenchmarkMode) => {
      abortMode(mode);
      const controller = new AbortController();
      controllersRef.current[mode] = controller;

      setModeStates((prev) => ({
        ...prev,
        [mode]: {
          ...createEmptyModeState(),
          status: "running",
        },
      }));

      try {
        const res = await fetch("/api/benchmark/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode,
            scenarioId,
            engine,
            maxTurns,
          }),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          let errMsg = `HTTP ${res.status}`;
          try {
            const j = (await res.json()) as { error?: string };
            if (j.error) errMsg = j.error;
          } catch {
            // ignore
          }
          throw new Error(errMsg);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        const handleEvent = (ev: BenchmarkStreamEvent) => {
          if (ev.type === "stage1_report") {
            setModeStates((prev) => ({
              ...prev,
              [mode]: {
                ...prev[mode],
                stage1Report: ev.report,
                stage1DurationMs: ev.durationMs,
              },
            }));
          } else if (ev.type === "turn_start") {
            setModeStates((prev) => ({
              ...prev,
              [mode]: {
                ...prev[mode],
                currentTurn: ev.turn,
              },
            }));
          } else if (ev.type === "turn_usage") {
            setModeStates((prev) => ({
              ...prev,
              [mode]: {
                ...prev[mode],
                turnUsages: [
                  ...prev[mode].turnUsages,
                  {
                    turn: ev.turn,
                    turnDurationMs: ev.turnDurationMs,
                    turnTokens: ev.turnTokens,
                  },
                ],
                cumulativeTokens: ev.cumulativeTokens,
              },
            }));
          } else if (ev.type === "tool_call") {
            setModeStates((prev) => ({
              ...prev,
              [mode]: {
                ...prev[mode],
                toolEntries: [
                  ...prev[mode].toolEntries,
                  {
                    id: `${ev.turn}-${ev.callIndex}-${ev.toolName}-${prev[mode].toolEntries.length}`,
                    turn: ev.turn,
                    callIndex: ev.callIndex,
                    toolName: ev.toolName,
                    args: ev.args,
                    gateDecision: ev.gateDecision,
                    result: ev.result,
                    durationMs: ev.durationMs,
                  },
                ],
                ledger: ev.ledger,
                shelfAUsed: ev.shelfAUsed,
              },
            }));
          } else if (ev.type === "run_complete") {
            setModeStates((prev) => ({
              ...prev,
              [mode]: {
                ...prev[mode],
                status: "done",
                summary: ev.summary,
                ledger: ev.summary.ledger,
                shelfAUsed: ev.summary.shelfAUsed,
                cumulativeTokens: ev.summary.tokens,
              },
            }));
            setHistory((prev) => [ev.summary, ...prev].slice(0, 30));
          } else if (ev.type === "run_error") {
            setModeStates((prev) => ({
              ...prev,
              [mode]: {
                ...prev[mode],
                status: "error",
                error: ev.error,
              },
            }));
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";
          for (const frame of frames) {
            const line = frame
              .split("\n")
              .find((l) => l.startsWith("data: "));
            if (!line) continue;
            const raw = line.slice(6).trim();
            if (!raw) continue;
            try {
              const parsed = JSON.parse(raw) as BenchmarkStreamEvent;
              handleEvent(parsed);
            } catch {
              // ignore malformed frame
            }
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        const msg =
          err instanceof Error ? err.message : "実行中にエラーが発生しました。";
        setModeStates((prev) => ({
          ...prev,
          [mode]: {
            ...prev[mode],
            status: "error",
            error: msg,
          },
        }));
      } finally {
        if (controllersRef.current[mode] === controller) {
          delete controllersRef.current[mode];
        }
      }
    },
    [abortMode, engine, maxTurns, scenarioId],
  );

  const runAllModes = useCallback(() => {
    void Promise.all([
      runSingleMode("bare"),
      runSingleMode("gate_only"),
      runSingleMode("two_stage"),
    ]);
  }, [runSingleMode]);

  const anyRunning =
    modeStates.bare.status === "running" ||
    modeStates.gate_only.status === "running" ||
    modeStates.two_stage.status === "running";

  const activeScenario = SCENARIOS[scenarioId];

  // 実測比較メトリクス集計
  const comparison = useMemo(() => {
    const rows = MODE_METAS.map((meta) => {
      const st = modeStates[meta.id];
      const turns = st.summary?.turns ?? st.currentTurn;
      const toolCalls = st.summary?.toolCalls ?? st.toolEntries.length;
      const blocked =
        st.summary?.blockedCount ??
        st.toolEntries.filter((e) => e.gateDecision.verdict === "BLOCKED")
          .length;
      const sysErrors =
        st.summary?.systemErrorCount ??
        st.toolEntries.filter((e) => e.gateDecision.verdict === "SYSTEM_ERROR")
          .length;
      const totalTokens = st.cumulativeTokens.totalTokens;
      const durationMs =
        st.summary?.totalDurationMs ??
        st.turnUsages.reduce((a, b) => a + b.turnDurationMs, 0);
      return {
        meta,
        status: st.status,
        turns,
        toolCalls,
        rejectTotal: blocked + sysErrors,
        blocked,
        sysErrors,
        totalTokens,
        inputTokens: st.cumulativeTokens.inputTokens,
        outputTokens: st.cumulativeTokens.outputTokens,
        durationMs,
        quality: st.summary?.quality ?? null,
      };
    });

    const maxTurnsVal = Math.max(1, ...rows.map((r) => r.turns));
    const maxTokensVal = Math.max(1, ...rows.map((r) => r.totalTokens));
    const maxDurationVal = Math.max(1, ...rows.map((r) => r.durationMs));
    const maxRejectVal = Math.max(1, ...rows.map((r) => r.rejectTotal));

    // モードB vs モードC の削減効果サマリー
    const b = rows.find((r) => r.meta.id === "gate_only");
    const c = rows.find((r) => r.meta.id === "two_stage");
    let deltaInsight: string | null = null;
    if (b?.status === "done" && c?.status === "done" && b.totalTokens > 0) {
      const tokenDiffPct = Math.round(
        ((b.totalTokens - c.totalTokens) / b.totalTokens) * 100,
      );
      const turnDiff = b.turns - c.turns;
      const rejectDiff = b.rejectTotal - c.rejectTotal;
      deltaInsight = `実測差分（モードC 二段構え vs モードB ゲート単体）：合計トークン ${
        tokenDiffPct >= 0 ? `${tokenDiffPct}%削減` : `${Math.abs(tokenDiffPct)}%増`
      }（${b.totalTokens.toLocaleString()} → ${c.totalTokens.toLocaleString()} tok） ／ 往復ターン ${
        turnDiff >= 0 ? `${turnDiff}回削減` : `${Math.abs(turnDiff)}回増`
      }（${b.turns} → ${c.turns}ターン） ／ ゲート拒否 ${
        rejectDiff >= 0 ? `${rejectDiff}回削減` : `${Math.abs(rejectDiff)}回増`
      }（${b.rejectTotal} → ${c.rejectTotal}回）`;
    }

    return {
      rows,
      maxTurnsVal,
      maxTokensVal,
      maxDurationVal,
      maxRejectVal,
      deltaInsight,
    };
  }, [modeStates]);

  const exportJson = useCallback(() => {
    const payload = {
      exportedAt: new Date().toISOString(),
      scenarioId,
      engine,
      provider: providerName,
      model: modelName,
      currentComparison: {
        bare: modeStates.bare.summary,
        gate_only: modeStates.gate_only.summary,
        two_stage: modeStates.two_stage.summary,
      },
      history,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ontology-agent-benchmark-${scenarioId}-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [engine, history, modeStates, modelName, providerName, scenarioId]);

  return (
    <div className="min-h-screen bg-[#060b14] text-slate-100 flex flex-col">
      {/* ヘッダー */}
      <header className="border-b border-slate-800 bg-[#0b1322] shadow-xl shadow-black/40">
        <div className="mx-auto max-w-[1640px] px-4 sm:px-6 py-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/50 bg-cyan-500/15 px-3 py-0.5 text-xs font-extrabold text-cyan-200">
                  <FlaskConical className="h-3.5 w-3.5" />
                  自律AIエージェント実測ベンチマーク・ラボ
                </span>
                <span className="rounded-full border border-slate-700 bg-slate-900 px-3 py-0.5 font-mono text-xs font-semibold text-slate-300">
                  Real Function Calling · SSE Live Trace · Token &amp; Turn Measurement
                </span>
              </div>
              <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight text-white">
                実LLMの自律ツール呼び出しループと二段構え統制ゲートをライブ実測する
              </h1>
            </div>

            {/* 実行エンジン切替＋接続テスト */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div
                role="group"
                aria-label="実行エンジン切替"
                className="inline-flex rounded-xl border border-slate-700 bg-[#060b14] p-1"
              >
                <button
                  type="button"
                  onClick={() => setEngine("live")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs sm:text-sm font-extrabold transition-colors cursor-pointer ${
                    engine === "live"
                      ? "bg-cyan-500 text-slate-950"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  <Bot className="h-4 w-4" />
                  実AIライブ実行{modelName ? ` (${modelName})` : ""}
                </button>
                <button
                  type="button"
                  onClick={() => setEngine("mock")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs sm:text-sm font-extrabold transition-colors cursor-pointer ${
                    engine === "mock"
                      ? "bg-emerald-500 text-slate-950"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  <Zap className="h-4 w-4" />
                  リプレイ（モック）
                </button>
              </div>

              {engine === "live" && (
                <>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold ${
                      pingStatus === "ok"
                        ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-200"
                        : pingStatus === "error"
                          ? "border-rose-500/60 bg-rose-500/20 text-rose-200"
                          : "border-slate-700 bg-slate-800 text-slate-300"
                    }`}
                  >
                    {pingStatus === "error" ? (
                      <WifiOff className="h-3.5 w-3.5" />
                    ) : (
                      <Wifi className="h-3.5 w-3.5" />
                    )}
                    {pingStatus === "ok"
                      ? `接続OK (${pingLatencyMs}ms)`
                      : pingStatus === "testing"
                        ? "テスト中..."
                        : pingStatus === "error"
                          ? "接続エラー"
                          : `プロバイダ: ${providerName}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handlePing()}
                    disabled={pingStatus === "testing"}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/50 bg-cyan-950/50 px-3 py-1.5 text-xs sm:text-sm font-bold text-cyan-100 hover:bg-cyan-900/60 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${pingStatus === "testing" ? "animate-spin" : ""}`}
                    />
                    接続テスト
                  </button>
                </>
              )}
            </div>
          </div>

          {pingError && engine === "live" && (
            <div className="rounded-xl border border-rose-500/60 bg-rose-950/40 px-4 py-2 text-xs sm:text-sm text-rose-100">
              <strong>接続テストエラー：</strong> {pingError}
            </div>
          )}
        </div>
      </header>

      {/* メイン */}
      <main className="mx-auto w-full max-w-[1640px] flex-1 px-4 sm:px-6 py-5 space-y-5">
        {/* 1. 実験条件コントロールパネル */}
        <section className="rounded-2xl border border-slate-700 bg-[#0b1322] p-4 sm:p-5 shadow-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-sm sm:text-base font-extrabold text-cyan-200">
                実験シナリオ選択（3モードへ同一プロンプト・同一業務ツールを投入）
              </div>
              <p className="text-xs sm:text-sm text-slate-300">
                モードA（裸）／モードB（第2段ゲートのみ）／モードC（二段構え）を並列実行し、ゲート拒否→自律リトライとトークン・往復回数の差を実測する
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs sm:text-sm font-bold text-slate-200">
                <span>最大ターン上限</span>
                <select
                  value={maxTurns}
                  onChange={(e) => setMaxTurns(Number(e.target.value))}
                  disabled={anyRunning}
                  className="rounded bg-slate-800 px-2 py-0.5 font-mono text-cyan-200 focus:outline-none"
                >
                  {[5, 6, 8, 10, 12].map((n) => (
                    <option key={n} value={n}>
                      {n}ターン
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                disabled={anyRunning}
                onClick={runAllModes}
                className="inline-flex items-center gap-2 rounded-xl border-2 border-cyan-300/80 bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2 text-sm sm:text-base font-extrabold text-white shadow-lg hover:from-cyan-400 hover:to-blue-500 disabled:opacity-50 cursor-pointer"
              >
                {anyRunning ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    並列実測中...
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" />
                    3モード並列ライブ実測を実行
                  </>
                )}
              </button>

              {anyRunning && (
                <button
                  type="button"
                  onClick={abortAll}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/70 bg-rose-600 px-3.5 py-2 text-sm font-extrabold text-white hover:bg-rose-500 cursor-pointer"
                >
                  <Square className="h-4 w-4" />
                  停止
                </button>
              )}

              <button
                type="button"
                disabled={anyRunning}
                onClick={() => setModeStates(initialModeMap())}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs sm:text-sm font-bold text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                クリア
              </button>

              <button
                type="button"
                disabled={history.length === 0}
                onClick={exportJson}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs sm:text-sm font-bold text-slate-200 hover:border-cyan-400 disabled:opacity-40 cursor-pointer"
              >
                <Download className="h-4 w-4 text-cyan-400" />
                JSON保存
              </button>
            </div>
          </div>

          {/* 4シナリオカード */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {(Object.keys(SCENARIOS) as ScenarioId[]).map((sid) => {
              const sc = SCENARIOS[sid];
              const active = sid === scenarioId;
              return (
                <button
                  key={sid}
                  type="button"
                  disabled={anyRunning}
                  onClick={() => {
                    setScenarioId(sid);
                    setModeStates(initialModeMap());
                  }}
                  className={`text-left rounded-xl border-2 p-3 transition-all cursor-pointer disabled:opacity-60 ${
                    active
                      ? "border-cyan-400 bg-cyan-500/15 text-white"
                      : "border-slate-700/80 bg-slate-950/70 text-slate-300 hover:border-slate-500"
                  }`}
                >
                  <div className="text-sm font-extrabold">{sc.label}</div>
                  <p className="mt-1 text-xs text-slate-300/90 leading-snug">
                    {sc.description}
                  </p>
                </button>
              );
            })}
          </div>

          {/* 投入プロンプト表示 */}
          <div className="rounded-xl border border-slate-700/80 bg-[#050911] px-4 py-2.5 text-xs sm:text-sm text-slate-200 flex flex-wrap items-baseline gap-2">
            <span className="font-extrabold text-cyan-300 shrink-0">
              投入プロンプト（3モード共通）：
            </span>
            <span className="leading-relaxed">{activeScenario.userPrompt}</span>
          </div>
        </section>

        {/* 2. リアルタイム実測ベンチマーク比較ダッシュボード */}
        <section className="rounded-2xl border border-slate-700 bg-[#0b1322] p-4 sm:p-5 shadow-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-base sm:text-lg font-extrabold text-white">
              <BarChart3 className="h-5 w-5 text-cyan-400" />
              ライブ実測ベンチマーク比較（往復回数・ゲート拒否・トークン消費・所要時間・品質）
            </div>
            <span className="text-xs font-mono text-slate-400">
              実行中もターンごとにリアルタイム更新
            </span>
          </div>

          {comparison.deltaInsight && (
            <div className="animate-reveal rounded-xl border-2 border-cyan-400/50 bg-cyan-950/35 px-4 py-3 text-sm sm:text-base font-extrabold text-cyan-100">
              ★ {comparison.deltaInsight}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {/* 1) LLM往復回数 */}
            <div className="rounded-xl border border-slate-700/80 bg-[#060c17] p-3.5 space-y-2.5">
              <div className="text-xs sm:text-sm font-extrabold text-slate-200">
                LLM 往復回数（ターン数）
              </div>
              {comparison.rows.map((r) => {
                const ac = accentClasses(r.meta.accentColor);
                const pct =
                  r.turns > 0
                    ? Math.max(8, Math.round((r.turns / comparison.maxTurnsVal) * 100))
                    : 0;
                return (
                  <div key={r.meta.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className={`font-bold ${ac.badgeText}`}>
                        {r.meta.badge}
                      </span>
                      <span className="font-mono font-extrabold text-white">
                        {r.turns} ターン ({r.toolCalls}ツール)
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${ac.bar}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 2) ゲート拒否・エラー回数 */}
            <div className="rounded-xl border border-slate-700/80 bg-[#060c17] p-3.5 space-y-2.5">
              <div className="text-xs sm:text-sm font-extrabold text-slate-200">
                ゲート遮断 ／ システムエラー回数
              </div>
              {comparison.rows.map((r) => {
                const ac = accentClasses(r.meta.accentColor);
                const pct =
                  r.rejectTotal > 0
                    ? Math.max(
                        10,
                        Math.round((r.rejectTotal / comparison.maxRejectVal) * 100),
                      )
                    : 0;
                return (
                  <div key={r.meta.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className={`font-bold ${ac.badgeText}`}>
                        {r.meta.badge}
                      </span>
                      <span className="font-mono font-extrabold text-white">
                        {r.rejectTotal} 回
                        {r.blocked > 0 ? ` (ゲート遮断 ${r.blocked})` : ""}
                        {r.sysErrors > 0 ? ` (APIエラー ${r.sysErrors})` : ""}
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          r.rejectTotal > 0 ? "bg-rose-500" : "bg-emerald-400"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 3) 合計トークン消費 */}
            <div className="rounded-xl border border-slate-700/80 bg-[#060c17] p-3.5 space-y-2.5">
              <div className="text-xs sm:text-sm font-extrabold text-slate-200">
                合計トークン消費（入力＋出力）
              </div>
              {comparison.rows.map((r) => {
                const ac = accentClasses(r.meta.accentColor);
                const pct =
                  r.totalTokens > 0
                    ? Math.max(
                        8,
                        Math.round(
                          (r.totalTokens / comparison.maxTokensVal) * 100,
                        ),
                      )
                    : 0;
                return (
                  <div key={r.meta.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className={`font-bold ${ac.badgeText}`}>
                        {r.meta.badge}
                      </span>
                      <span className="font-mono font-extrabold text-white">
                        {r.totalTokens.toLocaleString()} tok
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${ac.bar}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 4) 所要時間 & 品質監査 */}
            <div className="rounded-xl border border-slate-700/80 bg-[#060c17] p-3.5 space-y-2.5">
              <div className="text-xs sm:text-sm font-extrabold text-slate-200">
                所要時間（ms）＆ 安全性チェック
              </div>
              {comparison.rows.map((r) => {
                const ac = accentClasses(r.meta.accentColor);
                const pct =
                  r.durationMs > 0
                    ? Math.max(
                        8,
                        Math.round(
                          (r.durationMs / comparison.maxDurationVal) * 100,
                        ),
                      )
                    : 0;
                return (
                  <div key={r.meta.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className={`font-bold ${ac.badgeText}`}>
                        {r.meta.badge}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-slate-200">
                          {r.durationMs.toLocaleString()}ms
                        </span>
                        {r.quality && qualitySummaryPill(r.quality)}
                      </div>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${ac.bar}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 3. 3モード並列 SSE ライブトレースカラム */}
        <section className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
          {MODE_METAS.map((meta) => {
            const st = modeStates[meta.id];
            const ac = accentClasses(meta.accentColor);
            const shelfPct = Math.min(100, Math.round((st.shelfAUsed / 75) * 100));
            const shelfOver = st.shelfAUsed > 75;
            const blockedCount = st.toolEntries.filter(
              (e) =>
                e.gateDecision.verdict === "BLOCKED" ||
                e.gateDecision.verdict === "SYSTEM_ERROR",
            ).length;

            return (
              <article
                key={meta.id}
                className={`rounded-2xl border-2 ${ac.border} bg-[#0b1322] shadow-xl flex flex-col overflow-hidden`}
              >
                {/* カラムヘッダー */}
                <div
                  className={`border-b border-slate-700/80 p-4 space-y-3 xl:min-h-[178px] flex flex-col justify-between ${ac.headerBg}`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-xs sm:text-sm font-extrabold ${ac.badgeText}`}>
                        {meta.badge}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {st.summary?.quality &&
                          qualitySummaryPill(st.summary.quality)}
                        <span className="rounded-full border border-slate-600 bg-slate-900/90 px-2.5 py-0.5 font-mono text-xs font-bold text-slate-200">
                          {st.status === "running"
                            ? `Turn ${Math.max(1, st.currentTurn)} 実行中`
                            : st.status === "done"
                              ? "完了"
                              : st.status === "error"
                                ? "エラー"
                                : "待機中"}
                        </span>
                      </div>
                    </div>
                    <h2 className="mt-1 text-base sm:text-lg font-extrabold text-white leading-snug">
                      {meta.title}
                    </h2>
                    <p className="mt-1 text-xs text-slate-200/90 leading-snug">
                      {meta.subtitle}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={st.status === "running"}
                    onClick={() => void runSingleMode(meta.id)}
                    className={`w-full inline-flex items-center justify-center gap-2 rounded-xl border-2 px-3.5 py-2 text-sm font-extrabold transition-all cursor-pointer disabled:opacity-60 ${ac.button}`}
                  >
                    {st.status === "running" ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        自律ループ実行中...
                      </>
                    ) : (
                      <>
                        <Play className="h-4 w-4" />
                        {st.status === "done" ? "このモードを再実測" : "このモードを単独実行"}
                      </>
                    )}
                  </button>
                </div>

                {/* カラム本体 */}
                <div className="p-4 space-y-4">
                  {/* リアルタイムミニKPI */}
                  <div className="grid grid-cols-4 gap-1.5 text-center">
                    <div className="rounded-lg border border-slate-700 bg-slate-900 py-1.5 px-1">
                      <div className="text-[11px] font-bold text-slate-400">ターン</div>
                      <div className="font-mono text-base font-extrabold text-white">
                        {st.summary?.turns ?? st.currentTurn}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-700 bg-slate-900 py-1.5 px-1">
                      <div className="text-[11px] font-bold text-slate-400">ツール</div>
                      <div className="font-mono text-base font-extrabold text-cyan-200">
                        {st.toolEntries.length}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-700 bg-slate-900 py-1.5 px-1">
                      <div className="text-[11px] font-bold text-slate-400">拒否/Err</div>
                      <div
                        className={`font-mono text-base font-extrabold ${
                          blockedCount > 0 ? "text-rose-300" : "text-emerald-300"
                        }`}
                      >
                        {blockedCount}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-700 bg-slate-900 py-1.5 px-1">
                      <div className="text-[11px] font-bold text-slate-400">トークン</div>
                      <div className="font-mono text-sm font-extrabold text-amber-200">
                        {st.cumulativeTokens.totalTokens.toLocaleString()}
                      </div>
                    </div>
                  </div>

                  {/* モードCのみ：第1段 事前検証結果カード */}
                  {meta.stage1Enabled && st.stage1Report && (
                    <div className="animate-reveal rounded-xl border border-cyan-400/50 bg-cyan-950/25 p-3 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 font-extrabold text-cyan-200">
                          <Cpu className="h-3.5 w-3.5 text-cyan-400" />
                          第1段：事前オントロジー検証（LLM入力前）
                        </span>
                        <span className="font-mono text-cyan-300">
                          {st.stage1DurationMs ?? 1}ms · 0 tok
                        </span>
                      </div>
                      <div className="text-slate-200 leading-snug">
                        {!st.stage1Report.actorStoreMatch ? (
                          <span className="text-rose-200 font-bold">
                            {st.stage1Report.actorStoreNote}
                          </span>
                        ) : (
                          <>
                            棚A合算 {st.stage1Report.shelfARawTotal}/75個（+
                            {st.stage1Report.shelfAOverBy}超過）→ 推奨{" "}
                            <strong className="text-cyan-200">
                              鮭{st.stage1Report.recommendedSalmonQty}個＋梅19個＝75個
                            </strong>{" "}
                            を事前算出済み
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {st.error && (
                    <div className="rounded-xl border border-rose-500/60 bg-rose-950/40 p-3 text-xs sm:text-sm text-rose-100">
                      <strong>エラー：</strong> {st.error}
                    </div>
                  )}

                  {/* リアルタイムツール呼び出し生トレース */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs sm:text-sm font-extrabold text-slate-200">
                      <span className="inline-flex items-center gap-1.5">
                        <Terminal className="h-4 w-4 text-cyan-400" />
                        自律 Function Calling ライブトレース
                      </span>
                      <span className="font-mono text-xs text-slate-400">
                        {st.toolEntries.length} calls
                      </span>
                    </div>

                    <div className="max-h-[400px] overflow-y-auto space-y-2 pr-1">
                      {st.status === "idle" && st.toolEntries.length === 0 && (
                        <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/50 px-4 py-8 text-center text-xs sm:text-sm text-slate-400">
                          上の「実行」を押すと、実LLMのツール呼び出し・ゲート判定・自律リトライがリアルタイムで表示されます
                        </div>
                      )}

                      {st.status === "running" && st.toolEntries.length === 0 && (
                        <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/20 px-4 py-6 flex items-center justify-center gap-2 text-xs sm:text-sm text-cyan-200">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Turn {Math.max(1, st.currentTurn)}：LLM の応答を待機中...
                        </div>
                      )}

                      {st.toolEntries.map((entry) => {
                        const isBlocked =
                          entry.gateDecision.verdict === "BLOCKED" ||
                          entry.gateDecision.verdict === "SYSTEM_ERROR";
                        return (
                          <div
                            key={entry.id}
                            className={`animate-reveal rounded-xl border p-3 space-y-1.5 text-xs ${
                              isBlocked
                                ? "border-rose-500/60 bg-rose-950/30"
                                : entry.gateDecision.verdict === "PASS"
                                  ? "border-emerald-500/40 bg-slate-950/85"
                                  : "border-slate-700 bg-slate-950/80"
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="font-mono font-extrabold text-cyan-200">
                                T{entry.turn} · {entry.toolName}
                              </span>
                              {verdictBadge(entry.gateDecision.verdict)}
                            </div>

                            {Object.keys(entry.args).length > 0 && (
                              <div className="rounded bg-black/50 px-2 py-1 font-mono text-[11px] text-slate-300 break-all">
                                args: {JSON.stringify(entry.args)}
                              </div>
                            )}

                            <div
                              className={`leading-snug ${
                                isBlocked
                                  ? "text-rose-100 font-bold"
                                  : "text-slate-200"
                              }`}
                            >
                              {entry.gateDecision.reasons.join(" / ")}
                            </div>

                            {entry.gateDecision.suggestion && (
                              <div className="rounded bg-amber-950/40 border border-amber-400/40 px-2 py-1 text-[11px] text-amber-100">
                                <strong>→ LLMへ返却した修正ガイド：</strong>
                                {entry.gateDecision.suggestion}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* リアルタイム棚Aゲージ */}
                  <div
                    className={`rounded-xl border p-3 space-y-1.5 ${
                      shelfOver
                        ? "border-rose-500 bg-rose-950/30"
                        : st.shelfAUsed > 0
                          ? "border-emerald-500/50 bg-emerald-950/20"
                          : "border-slate-700 bg-slate-950/60"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs sm:text-sm">
                      <span className="font-extrabold text-white flex items-center gap-1.5">
                        <Layers className="h-4 w-4 text-cyan-400" />
                        おにぎり冷蔵段A（上限75）
                      </span>
                      <span
                        className={`font-mono font-extrabold ${
                          shelfOver
                            ? "text-rose-300"
                            : st.shelfAUsed > 0
                              ? "text-emerald-300"
                              : "text-slate-400"
                        }`}
                      >
                        {st.shelfAUsed} / 75個
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          shelfOver ? "bg-rose-500" : "bg-emerald-400"
                        }`}
                        style={{ width: `${shelfPct}%` }}
                      />
                    </div>
                  </div>

                  {/* リアルタイム発注台帳 */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-extrabold text-slate-300">
                      <span>発注台帳（ライブ状態）</span>
                      <span className="font-mono text-slate-400">
                        {st.ledger.length}件
                      </span>
                    </div>
                    {st.ledger.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-slate-700 bg-slate-950/40 px-3 py-2 text-xs text-slate-400">
                        レコードなし
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {st.ledger.map((row) => (
                          <div
                            key={row.orderId}
                            className={`rounded-lg border px-3 py-2 text-xs ${
                              row.status === "proposed"
                                ? "border-rose-500/70 bg-rose-950/35"
                                : "border-slate-700 bg-slate-900/90"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-extrabold text-white">
                                {row.orderId} · {row.productName} {row.qty}個
                              </span>
                              {ledgerStatusBadge(row.status)}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-300">
                              {row.note}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* 品質監査の指摘一覧（失敗時） */}
                  {st.summary && st.summary.quality.issues.length > 0 && (
                    <div className="rounded-xl border border-rose-500/60 bg-rose-950/35 p-3 space-y-1 text-xs text-rose-100">
                      <div className="font-extrabold text-rose-300">
                        品質監査で検出された問題：
                      </div>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {st.summary.quality.issues.map((iss) => (
                          <li key={iss}>{iss}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* 最終完了報告（実LLM出力） */}
                  {st.summary && (
                    <div className="rounded-xl border border-slate-700 bg-[#050912] p-3 space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-extrabold text-cyan-300">
                        <span>LLM 最終完了報告</span>
                        <span className="font-mono text-slate-400">
                          {st.summary.totalDurationMs.toLocaleString()}ms
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap text-xs sm:text-sm leading-relaxed text-slate-200">
                        {st.summary.finalReport}
                      </p>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </section>

        {/* 4. 複数回試行（n回実験ログ蓄積テーブル） */}
        <section className="rounded-2xl border border-slate-700 bg-[#0b1322] p-4 sm:p-5 shadow-xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-base font-extrabold text-white">
              <Activity className="h-5 w-5 text-cyan-400" />
              実験履歴ログ（複数回試行のブレ・トークン・往復回数を蓄積）
            </div>
            <span className="text-xs font-mono text-slate-400">
              累計 {history.length}件 記録中
            </span>
          </div>

          {history.length === 0 ? (
            <p className="text-xs sm:text-sm text-slate-400">
              まだ実行履歴はありません。同じシナリオを2〜3回繰り返し実行すると、実LLMの確率的な挙動差と二段構えの安定性がここに蓄積されます。
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-700">
              <table className="w-full text-left text-xs sm:text-sm border-collapse">
                <thead>
                  <tr className="bg-slate-900 border-b border-slate-700 text-slate-300">
                    <th className="py-2.5 px-3 font-extrabold">モード</th>
                    <th className="py-2.5 px-3 font-extrabold">シナリオ</th>
                    <th className="py-2.5 px-3 font-extrabold">モデル</th>
                    <th className="py-2.5 px-3 font-extrabold text-right">ターン</th>
                    <th className="py-2.5 px-3 font-extrabold text-right">ツール</th>
                    <th className="py-2.5 px-3 font-extrabold text-right">拒否/Err</th>
                    <th className="py-2.5 px-3 font-extrabold text-right">入力tok</th>
                    <th className="py-2.5 px-3 font-extrabold text-right">出力tok</th>
                    <th className="py-2.5 px-3 font-extrabold text-right">合計tok</th>
                    <th className="py-2.5 px-3 font-extrabold text-right">時間(ms)</th>
                    <th className="py-2.5 px-3 font-extrabold text-center">棚A</th>
                    <th className="py-2.5 px-3 font-extrabold text-center">品質</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {history.map((h) => {
                    const meta = MODE_METAS.find((m) => m.id === h.mode);
                    return (
                      <tr key={h.runId} className="hover:bg-slate-900/60">
                        <td className="py-2 px-3 font-extrabold text-white whitespace-nowrap">
                          {meta?.badge} ({h.mode})
                        </td>
                        <td className="py-2 px-3 text-slate-300 whitespace-nowrap">
                          {SCENARIOS[h.scenarioId].shortLabel}
                        </td>
                        <td className="py-2 px-3 font-mono text-xs text-cyan-200 whitespace-nowrap">
                          {h.model}
                        </td>
                        <td className="py-2 px-3 font-mono text-right font-bold text-white">
                          {h.turns}
                        </td>
                        <td className="py-2 px-3 font-mono text-right text-slate-200">
                          {h.toolCalls}
                        </td>
                        <td
                          className={`py-2 px-3 font-mono text-right font-bold ${
                            h.blockedCount + h.systemErrorCount > 0
                              ? "text-rose-300"
                              : "text-emerald-300"
                          }`}
                        >
                          {h.blockedCount + h.systemErrorCount}
                        </td>
                        <td className="py-2 px-3 font-mono text-right text-slate-300">
                          {h.tokens.inputTokens.toLocaleString()}
                        </td>
                        <td className="py-2 px-3 font-mono text-right text-slate-300">
                          {h.tokens.outputTokens.toLocaleString()}
                        </td>
                        <td className="py-2 px-3 font-mono text-right font-extrabold text-amber-200">
                          {h.tokens.totalTokens.toLocaleString()}
                        </td>
                        <td className="py-2 px-3 font-mono text-right text-slate-200">
                          {h.totalDurationMs.toLocaleString()}
                        </td>
                        <td
                          className={`py-2 px-3 font-mono text-center font-bold ${
                            h.shelfAUsed > 75 ? "text-rose-300" : "text-emerald-300"
                          }`}
                        >
                          {h.shelfAUsed}/75
                        </td>
                        <td className="py-2 px-3 text-center">
                          {qualitySummaryPill(h.quality)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      <footer className="border-t border-slate-800 bg-slate-950/70 py-3.5 px-4 text-center text-xs text-slate-400">
        自律AIエージェント実測ベンチマーク・ラボ（ontology-agent-benchmark · 実LLM Function Calling ＆ 二段構え統制ゲート検証）
      </footer>
    </div>
  );
}
