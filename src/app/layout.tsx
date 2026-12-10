import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title:
    "自律AIエージェント実測ベンチマーク・ラボ｜Function Calling・二段構え統制ゲート実測",
  description:
    "実LLMの自律Function Callingループを3モード（裸／第2段ゲートのみ／二段構え）で並列実行し、ゲート拒否・リトライ・往復回数・トークン消費・所要時間をライブ実測する技術検証ラボ",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja" className="dark h-full antialiased">
      <body className="min-h-full bg-[#060b14] text-slate-100 selection:bg-cyan-500/30 selection:text-cyan-100">
        {children}
      </body>
    </html>
  );
}
