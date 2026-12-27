import type { Metadata, Viewport } from "next";
import {
  Cormorant_Garamond,
  JetBrains_Mono,
  Plus_Jakarta_Sans,
} from "next/font/google";
import { AmbientBackdrop } from "@/components/layout/AmbientBackdrop";
import { NavDrawerProvider } from "@/components/layout/NavDrawerContext";
import { ServiceWorkerRegistrar } from "@/components/layout/ServiceWorkerRegistrar";
import { TopNav } from "@/components/layout/TopNav";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plus-jakarta-sans",
  display: "swap",
});

const cormorantGaramond = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-cormorant-garamond",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["300", "400"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "MYLOG",
  description: "Private photo memories and focused deep work.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icon.svg",
  },
};

export const viewport: Viewport = {
  themeColor: "#06090f",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${cormorantGaramond.variable} ${jetbrainsMono.variable}`}
    >
      <body className="font-sans antialiased">
        <ServiceWorkerRegistrar />
        <AmbientBackdrop />
        <NavDrawerProvider>
          <div className="relative z-10 flex min-h-dvh flex-col">
            <TopNav />
            <main className="flex flex-1 flex-col">{children}</main>
          </div>
        </NavDrawerProvider>
      </body>
    </html>
  );
}
