import type { Metadata } from "next";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource-variable/inter";
import "@fontsource/poppins/600.css";
import "@fontsource/poppins/700.css";
import AppShell from "@/components/AppShell";
import { LanguageProvider } from "@/components/i18n/LanguageProvider";
import { LanguageProvider as D2LanguageProvider } from "@/lib/d2-i18n/LanguageContext";
import { getServerLanguage } from "@/lib/i18n-server";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "ANDIMA HRMS", template: "%s | ANDIMA HRMS" },
  description: "HRMS PT Andima Transportindo.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const language = await getServerLanguage();
  return (
    <html
      lang={language}
      className="h-full antialiased"
    >
      <body className="min-h-full flex flex-col">
        {/* D3 = bahasa utama (cookie). D2 punya provider bahasa sendiri untuk halaman rekrutmen.
            D1 memasang provider bahasanya di app/manajemen-posisi-dan-kompetensi/layout.tsx. */}
        <LanguageProvider initialLanguage={language}>
          <D2LanguageProvider initialLanguage={language}>
            <AppShell>{children}</AppShell>
          </D2LanguageProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
