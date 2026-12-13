import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { AiModelSettings } from "@/components/settings/ai-model-settings";

export const metadata = { title: "AI model" };

export default function AiModelPage() {
  return (
    <div className="mx-auto max-w-xl space-y-5">
      <Link
        href="/settings"
        className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-ink-secondary hover:text-ink"
      >
        <ChevronLeft className="h-4 w-4" />
        Settings
      </Link>
      <div>
        <p className="font-mono text-[11px] font-semibold tracking-widest text-teal-dark uppercase">
          Settings
        </p>
        <h1 className="mt-0.5 text-2xl font-extrabold tracking-[-0.02em] text-ink">
          AI model
        </h1>
      </div>
      <AiModelSettings />
    </div>
  );
}
