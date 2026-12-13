import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Roboto_Mono } from "next/font/google";
import { Toaster } from "sonner";
import { LapangProvider } from "@/components/providers/lapang-provider";
import { ServiceWorkerRegister } from "@/components/pwa/service-worker-register";
import { ThemeController } from "@/components/pwa/theme-controller";
import { THEME_BOOT_SCRIPT, THEME_COLORS } from "@/lib/theme";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

const robotoMono = Roboto_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-roboto-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Lapang — What do I work on next?",
    template: "%s · Lapang",
  },
  description:
    "Schedule-centered university assignment planner PWA. Turn the open gaps between classes into calm, realistic progress.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Lapang",
  },
  icons: {
    icon: "/icon.svg",
    apple: "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLORS.light },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLORS.dark },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plusJakarta.variable} ${robotoMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body
        suppressHydrationWarning
        className="min-h-dvh bg-canvas text-ink antialiased"
      >
        <ThemeController />
        <ServiceWorkerRegister />
        <LapangProvider>
          {children}
          <Toaster
            position="top-center"
            toastOptions={{
              style: {
                background: "var(--bg-surface)",
                color: "var(--ink-primary)",
                border: "1px solid var(--border-line)",
                boxShadow: "none",
                borderRadius: "12px",
              },
            }}
          />
        </LapangProvider>
      </body>
    </html>
  );
}
