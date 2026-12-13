import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-6 text-center">
      <p className="font-mono text-xs font-bold tracking-widest text-teal-dark uppercase">
        404 · NOT FOUND
      </p>
      <h1 className="mt-2 text-2xl font-extrabold tracking-[-0.02em] text-ink">
        This slot is empty
      </h1>
      <p className="mt-1.5 max-w-sm text-sm text-ink-secondary">
        The page you&apos;re looking for doesn&apos;t exist or moved.
      </p>
      <Link
        href="/"
        className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-[10px] bg-teal px-5 py-2.5 text-sm font-bold text-on-brand hover:bg-teal-hover"
      >
        Back to Today&apos;s Lapang
      </Link>
    </div>
  );
}
