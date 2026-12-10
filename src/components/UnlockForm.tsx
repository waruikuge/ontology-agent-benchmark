"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, FlaskConical, Loader2, Lock } from "lucide-react";

export function UnlockForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!password.trim() || submitting) return;

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: password.trim() }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "パスワードが正しくありません。");
        setSubmitting(false);
        return;
      }
      router.replace("/");
      router.refresh();
    } catch {
      setError("通信エラーが発生しました。もう一度お試しください。");
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#060b14] text-slate-100 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-700/80 bg-[#0b1322] p-7 sm:p-8 shadow-2xl shadow-black/60 space-y-6">
        <div className="space-y-3 text-center">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-400/50 bg-cyan-500/15 text-cyan-300">
            <Lock className="h-6 w-6" />
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-500/10 px-3 py-0.5 text-xs font-extrabold text-cyan-200">
            <FlaskConical className="h-3.5 w-3.5" />
            自律AIエージェント実測ベンチマーク・ラボ
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
            閲覧パスワードを入力してください
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            本ラボは限定公開です。共有されたパスワードを入力すると実測画面が開きます。
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="demo-password"
              className="block text-xs sm:text-sm font-bold text-slate-200"
            >
              パスワード
            </label>
            <div className="relative">
              <input
                id="demo-password"
                name="password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                autoFocus
                required
                placeholder="パスワードを入力"
                className="w-full rounded-xl border border-slate-600 bg-[#060b14] px-4 py-3 pr-11 text-base text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/30"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "パスワードを隠す" : "パスワードを表示"}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/60 bg-rose-950/50 px-3.5 py-2.5 text-sm font-bold text-rose-200"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !password.trim()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-cyan-300/60 bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-3 text-base font-extrabold text-white shadow-lg hover:from-cyan-400 hover:to-blue-500 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                確認中...
              </>
            ) : (
              "実測ラボを開く"
            )}
          </button>
        </form>
      </div>
    </main>
  );
}
