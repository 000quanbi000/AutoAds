import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { cookies } from "next/headers";
import { LanguageProvider, Locale } from "@/components/providers/language-provider";
const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Marketing Admin App",
  description: "Nền tảng quản trị marketing tập trung - Facebook, TikTok, Google Ads",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const locale = (cookieStore.get("NEXT_LOCALE")?.value as Locale) || "vi";

  return (
    <html lang={locale} suppressHydrationWarning>
      <body className={inter.className}>
        <LanguageProvider initialLocale={locale}>
          {children}
        </LanguageProvider>
      </body>
    </html>
  );
}
