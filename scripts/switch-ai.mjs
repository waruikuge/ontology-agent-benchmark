#!/usr/bin/env node
/**
 * 外部AIプロバイダ・モデル一発切替CLIツール (ontology-agent-benchmark)
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import readline from "node:readline/promises";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, "..");
const ENV_LOCAL_PATH = path.join(PROJECT_ROOT, ".env.local");
const VERCEL_PROJECT_JSON = path.join(PROJECT_ROOT, ".vercel", "project.json");
const DEFAULT_PROD_URL = "https://ontology-agent-benchmark.vercel.app";

const PRESETS = {
  gemini: {
    label: "Gemini（Google GenAI SDK Interactions API Function Calling）",
    defaultModel: "gemini-3.5-flash-lite",
    suggestedModels: [
      "gemini-3.5-flash-lite",
      "gemini-4-hydrogen",
      "gemini-4-neon",
    ],
    defaultBaseUrl: null,
    apiKeyEnvName: "GEMINI_API_KEY",
  },
  sarashina: {
    label: "Sarashina（国産LLM・SB Intuitions / OpenAI互換 Function Calling）",
    defaultModel: "sarashina3-mini",
    suggestedModels: ["sarashina3-mini", "sarashina3-nano"],
    defaultBaseUrl: "https://api.sarashina.ai/v1",
    apiKeyEnvName: "SARASHINA_API_KEY",
  },
  "openai-compatible": {
    label: "その他 OpenAI互換 API（PLaMo・OpenAI・社内vLLM等）",
    defaultModel: "",
    suggestedModels: [],
    defaultBaseUrl: "",
    apiKeyEnvName: "AI_API_KEY",
  },
};

function printHelp() {
  console.log(`
外部AIプロバイダ・モデル一発切替ツール (ontology-agent-benchmark)

使い方:
  npm run switch-ai                                            対話メニューで選択して切替
  npm run switch-ai -- --status                                現在の設定を表示
  npm run switch-ai -- <provider> [オプション]                  1コマンドで切替

<provider>:
  gemini             Google Gemini (既定: gemini-3.5-flash-lite / 推奨上位: gemini-4-hydrogen)
  sarashina          国産LLM Sarashina (既定: sarashina3-mini)
  openai-compatible  汎用 OpenAI互換 API (--base-url と --model を指定)

オプション:
  --model <ID>            モデルID
  --base-url <URL>        OpenAI互換のベースURL
  --api-key-file <PATH>   APIキーファイルから読み込み
  --skip-api-key          既存APIキーを流用
  --local-only            .env.local のみ更新
  --no-deploy             Vercel環境変数のみ更新
  --scope <TEAM>          Vercel チームスコープ
  --help, -h              このヘルプを表示
`);
}

function parseArgs(argv) {
  const opts = {
    provider: null,
    model: null,
    baseUrl: null,
    apiKeyFile: null,
    skipApiKey: false,
    localOnly: false,
    noDeploy: false,
    status: false,
    help: false,
    scope: null,
    prodUrl: DEFAULT_PROD_URL,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--status") opts.status = true;
    else if (arg === "--skip-api-key") opts.skipApiKey = true;
    else if (arg === "--local-only") opts.localOnly = true;
    else if (arg === "--no-deploy") opts.noDeploy = true;
    else if (arg === "--model" && argv[i + 1]) opts.model = argv[++i];
    else if (arg === "--base-url" && argv[i + 1]) opts.baseUrl = argv[++i];
    else if (arg === "--api-key-file" && argv[i + 1]) opts.apiKeyFile = argv[++i];
    else if (arg === "--scope" && argv[i + 1]) opts.scope = argv[++i];
    else if (arg === "--url" && argv[i + 1]) opts.prodUrl = argv[++i];
    else if (!arg.startsWith("-") && !opts.provider) opts.provider = arg.toLowerCase();
    else throw new Error(`不明な引数です: ${arg}`);
  }
  return opts;
}

function readEnvFile(filePath) {
  const map = new Map();
  if (!fs.existsSync(filePath)) return map;
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
    map.set(key, val);
  }
  return map;
}

function upsertEnvFile(filePath, updates, removals = []) {
  const existingLines = fs.existsSync(filePath)
    ? fs.readFileSync(filePath, "utf8").split(/\r?\n/)
    : [];
  const removalSet = new Set(removals);
  const remaining = new Map(Object.entries(updates));
  const out = [];

  for (const line of existingLines) {
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1 || line.trim().startsWith("#")) {
      out.push(line);
      continue;
    }
    const key = line.slice(0, eqIdx).trim();
    if (removalSet.has(key)) continue;
    if (remaining.has(key)) {
      out.push(`${key}=${remaining.get(key)}`);
      remaining.delete(key);
    } else {
      out.push(line);
    }
  }
  for (const [key, val] of remaining.entries()) out.push(`${key}=${val}`);
  fs.writeFileSync(filePath, out.join("\n").replace(/\n+$/, "") + "\n", {
    encoding: "utf8",
    mode: 0o600,
  });
  fs.chmodSync(filePath, 0o600);
}

function detectVercelScope(explicitScope) {
  if (explicitScope) return explicitScope;
  if (fs.existsSync(VERCEL_PROJECT_JSON)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(VERCEL_PROJECT_JSON, "utf8"));
      if (parsed.orgId) return parsed.orgId;
    } catch {
      // ignore
    }
  }
  return "mz-3fee";
}

function runVercel(args, { input, inherit = false } = {}) {
  return spawnSync("vercel", args, {
    cwd: PROJECT_ROOT,
    input,
    encoding: "utf8",
    stdio: inherit ? ["pipe", "inherit", "inherit"] : ["pipe", "pipe", "pipe"],
  });
}

function upsertVercelEnv({ name, value, type, scope }) {
  const res = runVercel(
    [
      "env",
      "add",
      name,
      "--environment",
      "production,preview",
      "--type",
      type,
      "--force",
      "--yes",
      "--scope",
      scope,
      "--cwd",
      PROJECT_ROOT,
    ],
    { input: value },
  );
  if (res.status !== 0) {
    throw new Error(`Vercel 環境変数 ${name} の更新に失敗:\n${res.stderr || res.stdout}`);
  }
}

async function runInteractive(opts, currentEnv) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log("\n=== 外部AIプロバイダ・モデル切替 ===");
    console.log("1) Gemini (gemini-3.5-flash-lite / gemini-4-hydrogen)");
    console.log("2) Sarashina (sarashina3-mini / sarashina3-nano)");
    console.log("3) その他 OpenAI互換 API");
    const choice = (await rl.question("\n番号を選択 [1-3]: ")).trim();
    if (choice === "1") opts.provider = "gemini";
    else if (choice === "2") opts.provider = "sarashina";
    else if (choice === "3") opts.provider = "openai-compatible";
    else throw new Error("1〜3 を選択してください。");

    const preset = PRESETS[opts.provider];
    const entered = (
      await rl.question(`モデルID [既定: ${preset.defaultModel || "必須"}]: `)
    ).trim();
    opts.model = entered || preset.defaultModel;
    if (!opts.model) throw new Error("モデルIDは必須です。");
    if (opts.provider === "openai-compatible") {
      opts.baseUrl = (
        await rl.question(`Base URL [既定: ${currentEnv.get("AI_BASE_URL") || "必須"}]: `)
      ).trim() || currentEnv.get("AI_BASE_URL");
    } else if (opts.provider === "sarashina") {
      opts.baseUrl = preset.defaultBaseUrl;
    }
  } finally {
    rl.close();
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) return printHelp();
  const scope = detectVercelScope(opts.scope);
  const currentEnv = readEnvFile(ENV_LOCAL_PATH);

  if (opts.status) {
    console.log("\n=== ローカル設定 (.env.local) ===");
    console.log(`  AI_PROVIDER       : ${currentEnv.get("AI_PROVIDER") || "gemini (既定)"}`);
    console.log(`  AI_MODEL_ID       : ${currentEnv.get("AI_MODEL_ID") || "gemini-3.5-flash-lite (既定)"}`);
    console.log(`  AI_BASE_URL       : ${currentEnv.get("AI_BASE_URL") || "(プロバイダ既定)"}`);
    console.log(`  GEMINI_API_KEY    : ${currentEnv.get("GEMINI_API_KEY") ? "設定済み" : "未設定"}`);
    console.log(`  SARASHINA_API_KEY : ${currentEnv.get("SARASHINA_API_KEY") ? "設定済み" : "未設定"}`);
    console.log(`  DEMO_PASSWORD     : ${currentEnv.get("DEMO_PASSWORD") ? "設定済み" : "未設定"}`);
    return;
  }

  if (!opts.provider) await runInteractive(opts, currentEnv);
  const preset = PRESETS[opts.provider];
  if (!preset) throw new Error(`未対応のプロバイダ: ${opts.provider}`);
  const modelId = (opts.model || preset.defaultModel || "").trim();
  const baseUrl =
    opts.provider === "gemini"
      ? null
      : (opts.baseUrl || preset.defaultBaseUrl || "").trim().replace(/\/+$/, "");

  let newApiKey = "";
  if (opts.apiKeyFile) {
    newApiKey = fs.readFileSync(path.resolve(opts.apiKeyFile), "utf8").trim();
  }

  const updates = { AI_PROVIDER: opts.provider, AI_MODEL_ID: modelId };
  const removals = [];
  if (baseUrl) updates.AI_BASE_URL = baseUrl;
  else removals.push("AI_BASE_URL");
  if (newApiKey) updates[preset.apiKeyEnvName] = newApiKey;

  upsertEnvFile(ENV_LOCAL_PATH, updates, removals);
  console.log("✓ .env.local を更新しました");

  if (opts.localOnly) return;
  upsertVercelEnv({ name: "AI_PROVIDER", value: opts.provider, type: "config", scope });
  upsertVercelEnv({ name: "AI_MODEL_ID", value: modelId, type: "config", scope });
  if (baseUrl) upsertVercelEnv({ name: "AI_BASE_URL", value: baseUrl, type: "config", scope });
  if (newApiKey) upsertVercelEnv({ name: preset.apiKeyEnvName, value: newApiKey, type: "secret", scope });
  console.log("✓ Vercel 環境変数を更新しました");

  if (opts.noDeploy) return;
  const deployRes = runVercel(["deploy", "--prod", "--yes", "--scope", scope, "--cwd", PROJECT_ROOT], { inherit: true });
  if (deployRes.status !== 0) throw new Error("Vercel デプロイに失敗しました。");
  console.log("✓ 本番再デプロイ完了");
}

main().catch((err) => {
  console.error(`\nエラー: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
