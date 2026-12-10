import type { Metadata } from "next";
import { UnlockForm } from "@/components/UnlockForm";

export const metadata: Metadata = {
  title: "認証｜自律AIエージェント実測ベンチマーク・ラボ",
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default function UnlockPage() {
  return <UnlockForm />;
}
